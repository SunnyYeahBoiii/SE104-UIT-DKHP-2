import { HttpException, Injectable, NotFoundException } from '@nestjs/common'

import { studentDeadlines } from '../academics/effective-deadline'
import { ReceivingAccountService } from '../finance/receiving-account.service'
import {
  AttemptType,
  LedgerDirection,
  LedgerEntryType,
  Prisma,
  TermPhase,
  TermType,
  type AcademicYear,
  type Term,
} from '../generated/prisma/client'
import { PrismaService } from '../prisma/prisma.service'
import { activeLines, bestPolicy, lockedRates, quote } from './credit-pricing'
import { recalculationReason, recalculationGroupOf, type ProfileFacts } from './recalculation'

type Db = Prisma.TransactionClient | PrismaService

/** The three profile fields HS-14 says can change tuition; all other profile fields are plain edits. */
export type ProfileDraft = {
  cohortId: number
  trainingSystemId: number
  priorityGroupIds: number[]
}

type StudentWithProfile = {
  id: number
  studentCode: string
  cohortId: number
  trainingSystemId: number
  cohort: { code: string }
  trainingSystem: { code: string }
  priorityGroups: { priorityGroupId: number }[]
}

export type BeforeAfterRow = {
  theoryAmount: number
  practiceAmount: number
  discount: number
  netAmount: number
}

export type TuitionPreviewTerm = {
  termCode: string
  termName: string
  phase: TermPhase
  reason: string
  before: BeforeAfterRow
  after: BeforeAfterRow
  waitingBefore: boolean
  waitingAfter: boolean
}

export type TuitionPreview = {
  student: { studentCode: string; fullName: string }
  terms: TuitionPreviewTerm[]
}

export function termName(term: Term & { academicYear?: AcademicYear }): string {
  const kind =
    term.type === TermType.SUMMER ? 'HK hè' : term.type === TermType.FIRST ? 'HK1' : 'HK2'
  const year = term.academicYear?.startYear ?? Number(term.termCode.slice(0, 4))
  return `${kind} ${year}–${year + 1}`
}

export type Bm7 = {
  grossAmount: number
  discountAmount: number
  netAmount: number
  paidAmount: number
  outstandingAmount: number
}

export type LedgerRow = {
  id: number
  date: string
  label: string
  detail: string | null
  /** Signed: debits are positive, credits negative. */
  amount: number
  type: LedgerEntryType
  receiptId: number | null
  receiptNumber: string | null
  group: string | null
}

export type TuitionTermOption = {
  code: string
  name: string
  type: TermType
  tuitionDeadline: string
  outstandingAmount: number
}

export type TuitionOverview = {
  student: {
    studentCode: string
    fullName: string
    email: string | null
    cohortCode: string
    trainingSystemCode: string
  }
  terms: TuitionTermOption[]
  selected: {
    code: string
    name: string
    type: TermType
    phase: string
    tuitionDeadline: string
    preview: {
      theory: number
      practice: number
      theoryRate: number
      practiceRate: number
      grossAmount: number
      discountAmount: number
      netAmount: number
    } | null
    pending: boolean
    paymentCode: string
    bm7: Bm7
    priority: { name: string; rate: number } | null
    ledger: LedgerRow[]
    payment: { gateway: string; accountNumber: string; accountName: string }
  } | null
}

export type LedgerTotals = {
  debits: bigint
  credits: bigint
  charges: bigint
  chargeReversals: bigint
  discountCredits: bigint
  discountReversals: bigint
  carriedOut: bigint
  paid: bigint
}

/** HP-09: the one fold used by the student portal and by the finance office's BM7 report. */
export function ledgerTotals(
  rows: readonly { type: LedgerEntryType; direction: LedgerDirection; amount: bigint }[],
): LedgerTotals {
  const totals: LedgerTotals = {
    debits: 0n,
    credits: 0n,
    charges: 0n,
    chargeReversals: 0n,
    discountCredits: 0n,
    discountReversals: 0n,
    carriedOut: 0n,
    paid: 0n,
  }
  for (const row of rows) {
    if (row.direction === LedgerDirection.DEBIT) {
      totals.debits += row.amount
      if (
        row.type === LedgerEntryType.CREDIT_TUITION ||
        row.type === LedgerEntryType.BASE_TUITION ||
        row.type === LedgerEntryType.SURCHARGE
      )
        totals.charges += row.amount
      if (row.type === LedgerEntryType.DISCOUNT_REVERSAL) totals.discountReversals += row.amount
      if (row.type === LedgerEntryType.BALANCE_CARRY_OUT) totals.carriedOut += row.amount
    } else {
      totals.credits += row.amount
      if (row.type === LedgerEntryType.DISCOUNT) totals.discountCredits += row.amount
      if (
        row.type === LedgerEntryType.BASE_TUITION_REVERSAL ||
        row.type === LedgerEntryType.SURCHARGE_REVERSAL
      )
        totals.chargeReversals += row.amount
      if (row.type === LedgerEntryType.PAYMENT || row.type === LedgerEntryType.BALANCE_CARRY_IN)
        totals.paid += row.amount
    }
  }
  return totals
}

/**
 * HP-09/ADR-0004: append-only reversals cancel their originals, so gross counts charges net of
 * reversals plus any credit balance carried out; discount is net of its reversal; paid is receipts
 * plus carried-in balance. Gross − discount − paid always equals Σdebit − Σcredit.
 */
export function bm7FromTotals(totals: LedgerTotals): Bm7 {
  const gross = totals.charges - totals.chargeReversals + totals.carriedOut
  const discount = totals.discountCredits - totals.discountReversals
  return {
    grossAmount: Number(gross),
    discountAmount: Number(discount),
    netAmount: Number(gross - discount),
    paidAmount: Number(totals.paid),
    outstandingAmount: Number(gross - discount - totals.paid),
  }
}

const ATTEMPT_LABEL: Record<AttemptType, string> = {
  FIRST: 'Lần đầu',
  RETAKE: 'Học lại',
  IMPROVEMENT: 'Cải thiện',
}

/**
 * ADR-0020/0004 + HP-02..06, HP-09, HP-11: the single place that turns registration/profile facts into
 * append-only ledger rows, and turns those rows back into the three BM7 figures. Every write takes the
 * caller's transaction so it commits (or rolls back) with the business event that caused it.
 */
@Injectable()
export class TuitionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accounts: ReceivingAccountService,
  ) {}

  /** HS-02: only the highest-priority group applies; the rate is frozen on the ledger row at posting. */
  async discountFor(db: Db, studentId: number): Promise<{ rate: number; name: string } | null> {
    const links = await db.studentPriorityGroup.findMany({
      where: { studentId },
      include: { priorityGroup: true },
    })
    return bestPolicy(links.map((link) => link.priorityGroup))
  }

  /** HP-05: reversals are new rows; retries never add a second pair. Safe for manual and automatic cancels. */
  async reverseSurcharge(
    db: Db,
    args: {
      enrollmentId: number
      studentId: number
      termId: number
      sectionCode: string
      at: Date
    },
  ): Promise<void> {
    const posted = await db.ledgerEntry.findFirst({
      where: {
        enrollmentId: args.enrollmentId,
        type: LedgerEntryType.SURCHARGE,
        direction: LedgerDirection.DEBIT,
      },
      orderBy: { id: 'asc' },
    })
    if (!posted) return
    const already = await db.ledgerEntry.findFirst({
      where: { enrollmentId: args.enrollmentId, type: LedgerEntryType.SURCHARGE_REVERSAL },
    })
    if (already) return

    await db.ledgerEntry.create({
      data: {
        studentId: args.studentId,
        termId: args.termId,
        type: LedgerEntryType.SURCHARGE_REVERSAL,
        direction: LedgerDirection.CREDIT,
        amount: posted.amount,
        description: `Huỷ ${args.sectionCode} · Đảo phụ thu`,
        enrollmentId: args.enrollmentId,
        relatedEntryId: posted.id,
        createdAt: args.at,
      },
    })
    const discount = await db.ledgerEntry.findFirst({
      where: {
        relatedEntryId: posted.id,
        type: LedgerEntryType.DISCOUNT,
        direction: LedgerDirection.CREDIT,
      },
    })
    if (!discount) return
    const reversed = await db.ledgerEntry.findFirst({
      where: { relatedEntryId: discount.id, type: LedgerEntryType.DISCOUNT_REVERSAL },
    })
    if (reversed) return
    await db.ledgerEntry.create({
      data: {
        studentId: args.studentId,
        termId: args.termId,
        type: LedgerEntryType.DISCOUNT_REVERSAL,
        direction: LedgerDirection.DEBIT,
        amount: discount.amount,
        discountRate: discount.discountRate,
        description: `Huỷ ${args.sectionCode} · Đảo giảm trừ`,
        enrollmentId: args.enrollmentId,
        relatedEntryId: discount.id,
        createdAt: args.at,
      },
    })
  }

  /** HP-11: a negative previous-term balance becomes a DEBIT there and a CREDIT in the new term. */
  async carryBalance(
    db: Db,
    term: Term,
    previous: Term & { academicYear?: AcademicYear },
    studentId: number,
  ): Promise<void> {
    const totals = await this.totals(db, studentId, previous.id)
    const balance = totals.credits - totals.debits
    if (balance <= 0n) return
    const out = await db.ledgerEntry.create({
      data: {
        studentId,
        termId: previous.id,
        type: LedgerEntryType.BALANCE_CARRY_OUT,
        direction: LedgerDirection.DEBIT,
        amount: balance,
        description: `Chuyển số dư có sang ${termName(term)}`,
      },
    })
    await db.ledgerEntry.create({
      data: {
        studentId,
        termId: term.id,
        type: LedgerEntryType.BALANCE_CARRY_IN,
        direction: LedgerDirection.CREDIT,
        amount: balance,
        description: `Số dư có chuyển từ ${termName(previous)}`,
        relatedEntryId: out.id,
      },
    })
  }

  private async totals(db: Db, studentId: number, termId: number): Promise<LedgerTotals> {
    const rows = await db.ledgerEntry.findMany({
      where: { studentId, termId },
      select: { type: true, direction: true, amount: true },
    })
    return ledgerTotals(rows)
  }

  /**
   * HP-09/ADR-0004: figures are derived, never stored. Append-only reversals cancel their originals,
   * so gross counts charges net of reversals plus any credit balance carried out; discount is net of
   * its reversal; paid is receipts plus carried-in balance. Gross − discount − paid always equals
   * Σdebit − Σcredit, which is what carries and overpayments actually move.
   */
  async bm7(db: Db, studentId: number, termId: number): Promise<Bm7> {
    return bm7FromTotals(await this.totals(db, studentId, termId))
  }

  // ── HP-12 / HS-14: recalculation on a profile edit during an open registration window ──

  /** C.4.3: read-only BeforeAfter. Nothing here writes, so the officer can preview and cancel safely. */
  async preview(studentCode: string, draft: ProfileDraft): Promise<TuitionPreview> {
    const student = await this.prisma.student.findUnique({
      where: { studentCode },
      include: {
        cohort: true,
        trainingSystem: true,
        priorityGroups: { include: { priorityGroup: true } },
      },
    })
    if (!student)
      throw new NotFoundException({ code: 'STUDENT_NOT_FOUND', message: 'Không tìm thấy hồ sơ.' })
    const base = {
      student: { studentCode: student.studentCode, fullName: student.fullName },
      terms: [] as TuitionPreviewTerm[],
    }
    const facts = await this.profileFacts(this.prisma, draft)
    const reason = recalculationReason(this.currentFacts(student), facts)
    if (!reason) return base

    const groups = await this.prisma.priorityGroup.findMany({
      where: { id: { in: draft.priorityGroupIds } },
    })
    const terms = await this.prisma.term.findMany({
      where: { phase: { in: ['REGISTRATION', 'ADJUSTMENT'] } },
    })
    for (const term of terms) {
      const form = await this.prisma.registrationForm.findUnique({
        where: { studentId_termId: { studentId: student.id, termId: term.id } },
        include: { enrollments: activeLines },
      })
      if (!form || form.finalizedAt) continue
      const before = await lockedRates(this.prisma, term.id, student)
      const after = await lockedRates(this.prisma, term.id, draft)
      const row = (rates: typeof before, policy: ReturnType<typeof bestPolicy>) => {
        const price = quote(
          form.enrollments,
          rates ?? { theoryCreditRate: 0n, practiceCreditRate: 0n },
          policy?.rate ?? 0,
        )
        return {
          theoryAmount: price.theory * Number(rates?.theoryCreditRate ?? 0),
          practiceAmount: price.practice * Number(rates?.practiceCreditRate ?? 0),
          discount: Number(price.discount),
          netAmount: Number(price.net),
        }
      }
      base.terms.push({
        termCode: term.termCode,
        termName: termName(term),
        phase: term.phase,
        reason,
        before: row(before, bestPolicy(student.priorityGroups.map((link) => link.priorityGroup))),
        after: row(after, bestPolicy(groups)),
        waitingBefore: !before,
        waitingAfter: !after,
      })
    }
    return base
  }

  private currentFacts(student: StudentWithProfile): ProfileFacts {
    return {
      cohortId: student.cohortId,
      trainingSystemId: student.trainingSystemId,
      cohortCode: student.cohort.code,
      trainingSystemCode: student.trainingSystem.code,
      priorityGroupIds: student.priorityGroups.map((link) => link.priorityGroupId),
    }
  }

  private async profileFacts(db: Db, draft: ProfileDraft): Promise<ProfileFacts> {
    const cohort = await db.cohort.findUniqueOrThrow({ where: { id: draft.cohortId } })
    const system = await db.trainingSystem.findUniqueOrThrow({
      where: { id: draft.trainingSystemId },
    })
    return {
      cohortId: cohort.id,
      trainingSystemId: system.id,
      cohortCode: cohort.code,
      trainingSystemCode: system.code,
      priorityGroupIds: [...draft.priorityGroupIds].sort((a, b) => a - b),
    }
  }

  /** B.4.4: newest first, plain-language labels, payment code and deadline for the student portal. */
  async overview(userId: number, termCode?: string): Promise<TuitionOverview> {
    const student = await this.prisma.student.findUnique({
      where: { userId },
      include: {
        cohort: true,
        trainingSystem: true,
        user: { select: { email: true } },
        priorityGroups: { include: { priorityGroup: true } },
      },
    })
    if (!student)
      throw new HttpException(
        { code: 'NO_STUDENT_PROFILE', message: 'Không tìm thấy hồ sơ sinh viên.' },
        403,
      )

    const terms = await this.prisma.term.findMany({
      include: {
        academicYear: true,
        registrationForms: {
          where: {
            studentId: student.id,
            finalizedAt: { not: null },
            billedAt: null,
            billingCohortId: { not: null },
          },
          select: { id: true },
        },
      },
      orderBy: { registrationStartAt: 'desc' },
    })
    const deadlines = await studentDeadlines(this.prisma, student.id)
    const withTotals: { term: (typeof terms)[number]; bm7: Bm7 }[] = []
    for (const term of terms)
      withTotals.push({ term, bm7: await this.bm7(this.prisma, student.id, term.id) })
    const visible = withTotals.filter(
      ({ term, bm7 }) =>
        bm7.outstandingAmount !== 0 ||
        term.registrationForms.length > 0 ||
        ['REGISTRATION', 'ADJUSTMENT', 'IN_PROGRESS'].includes(term.phase),
    )
    const options: TuitionTermOption[] = visible.map(({ term, bm7 }) => ({
      code: term.termCode,
      name: termName(term),
      type: term.type,
      tuitionDeadline: (deadlines.get(term.id) ?? term.tuitionDeadline).toISOString(),
      outstandingAmount: bm7.outstandingAmount,
    }))
    const chosen = termCode
      ? (visible.find(({ term }) => term.termCode === termCode) ?? visible[0])
      : (visible.find(({ bm7 }) => bm7.outstandingAmount > 0) ?? visible[0])
    if (!chosen) {
      return {
        student: {
          studentCode: student.studentCode,
          fullName: student.fullName,
          email: student.user.email,
          cohortCode: student.cohort.code,
          trainingSystemCode: student.trainingSystem.code,
        },
        terms: options,
        selected: null,
      }
    }
    const term = chosen.term
    const entries = await this.prisma.ledgerEntry.findMany({
      where: { studentId: student.id, termId: term.id },
      include: { enrollment: { include: { section: true, course: true } }, receipt: true },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    })
    const form = await this.prisma.registrationForm.findUnique({
      where: { studentId_termId: { studentId: student.id, termId: term.id } },
      include: { enrollments: activeLines },
    })
    const open = term.phase === 'REGISTRATION' || term.phase === 'ADJUSTMENT'
    const rates = open ? await lockedRates(this.prisma, term.id, student) : null
    const pending = open ? !rates : Boolean(term.feeLockedAt && form?.finalizedAt && !form.billedAt)
    const priority = open
      ? bestPolicy(student.priorityGroups.map((link) => link.priorityGroup))
      : form?.billingDiscountRate
        ? { rate: form.billingDiscountRate, name: form.billingDiscountName ?? '' }
        : !term.feeLockedAt && chosen.bm7.discountAmount > 0
          ? bestPolicy(student.priorityGroups.map((link) => link.priorityGroup))
          : null
    const price = rates ? quote(form?.enrollments ?? [], rates, priority?.rate ?? 0) : null
    const preview =
      price && rates
        ? {
            theory: price.theory,
            practice: price.practice,
            theoryRate: Number(rates.theoryCreditRate),
            practiceRate: Number(rates.practiceCreditRate),
            grossAmount: Number(price.gross),
            discountAmount: Number(price.discount),
            netAmount: Number(price.net),
          }
        : null
    const account = await this.accounts.current()

    return {
      student: {
        studentCode: student.studentCode,
        fullName: student.fullName,
        email: student.user.email,
        cohortCode: student.cohort.code,
        trainingSystemCode: student.trainingSystem.code,
      },
      terms: options,
      selected: {
        code: term.termCode,
        name: termName(term),
        type: term.type,
        phase: term.phase,
        tuitionDeadline: (deadlines.get(term.id) ?? term.tuitionDeadline).toISOString(),
        paymentCode: open || pending ? '' : `HP${student.studentCode}${term.termCode}`,
        bm7: chosen.bm7,
        priority,
        preview,
        pending,
        ledger: entries.map((entry): LedgerRow => {
          const course = entry.enrollment?.course
          const section = entry.enrollment?.section
          const description = entry.description ?? ''
          const group = recalculationGroupOf(description)
          const detail =
            entry.type === LedgerEntryType.BASE_TUITION
              ? `Khoá ${student.cohort.code.replace(/^K/, '')} · ${student.trainingSystem.code}`
              : entry.type === LedgerEntryType.SURCHARGE && entry.enrollment
                ? `${ATTEMPT_LABEL[entry.enrollment.attemptType]} · ${entry.enrollment.credits} tín chỉ × ${Number(entry.enrollment.creditRate).toLocaleString('vi-VN')} đ`
                : course && section
                  ? `${course.code} · ${section.code}`
                  : null
          return {
            id: entry.id,
            date: entry.createdAt.toISOString(),
            label: description || this.defaultLabel(entry.type),
            detail,
            amount:
              entry.direction === LedgerDirection.DEBIT
                ? Number(entry.amount)
                : -Number(entry.amount),
            type: entry.type,
            receiptId: entry.receiptId,
            receiptNumber: entry.receipt?.receiptNumber ?? null,
            group,
          }
        }),
        payment: {
          gateway: account.gateway,
          accountNumber: account.accountNumber,
          accountName: account.accountName,
        },
      },
    }
  }

  private defaultLabel(type: LedgerEntryType): string {
    switch (type) {
      case LedgerEntryType.CREDIT_TUITION:
        return 'Học phí tín chỉ'
      case LedgerEntryType.BASE_TUITION:
        return 'Học phí cố định'
      case LedgerEntryType.SURCHARGE:
        return 'Phụ thu'
      case LedgerEntryType.DISCOUNT:
        return 'Giảm trừ'
      case LedgerEntryType.PAYMENT:
        return 'Thanh toán'
      case LedgerEntryType.BALANCE_CARRY_IN:
        return 'Số dư có chuyển sang học kỳ này'
      default:
        return 'Đảo khoản thu'
    }
  }
}
