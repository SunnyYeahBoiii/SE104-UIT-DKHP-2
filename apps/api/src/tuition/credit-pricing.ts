import { HttpException } from '@nestjs/common'
import { readTermCatalog, type CourseCatalog } from '../academics/course-catalog'
import type { Prisma, Term, TermFee } from '../generated/prisma/client'

type Db = Prisma.TransactionClient
type Pair = { cohortId: number; trainingSystemId: number }
type Policy = { priority: number; discountRate: number; name: string }
type Line = { credits: number; course: { type: string } }
type Rates = Pick<TermFee, 'theoryCreditRate' | 'practiceCreditRate'>

export function bestPolicy(groups: Policy[]) {
  const best = [...groups].sort(
    (a, b) => b.discountRate - a.discountRate || b.priority - a.priority,
  )[0]
  return best && best.discountRate > 0 ? { rate: best.discountRate, name: best.name } : null
}

export function lockedRates(db: Db, termId: number, pair: Pair) {
  return db.termFee.findUnique({
    where: {
      termId_cohortId_trainingSystemId: {
        termId,
        cohortId: pair.cohortId,
        trainingSystemId: pair.trainingSystemId,
      },
    },
  })
}

export const discountOf = (amount: bigint, rate: number) => (amount * BigInt(rate)) / 100n

export function quote(lines: Line[], rates: Rates, discountRate: number) {
  let theory = 0
  let practice = 0
  for (const line of lines) {
    if (line.course.type === 'THEORY') theory += line.credits
    else practice += line.credits
  }
  const gross =
    BigInt(theory) * rates.theoryCreditRate + BigInt(practice) * rates.practiceCreditRate
  const discount = discountOf(gross, discountRate)
  return { theory, practice, gross, discount, net: gross - discount }
}

export const activeLines = {
  where: { status: { not: 'CANCELLED' } },
  select: { id: true, credits: true, courseId: true },
} as const

/** LT/TH comes from the catalog locked for the term; the live course row may have changed since. */
export const pricedLines = <T extends { courseId: number; credits: number }>(
  catalog: CourseCatalog,
  lines: T[],
) => lines.map((line) => ({ ...line, course: { type: catalog.course(line.courseId).type } }))

// Freeze the *profile* even for pending forms. A later price supplement must not
// bill a student using a new training system or a changed priority group.
/** Returns the students whose forms were billed by this call. */
export async function billFinalized(db: Db, termId: number, now: Date): Promise<number[]> {
  const billed: number[] = []
  const fees = await db.termFee.findMany({ where: { termId } })
  const forms = await db.registrationForm.findMany({
    where: { termId, finalizedAt: { not: null }, billedAt: null },
    include: {
      enrollments: activeLines,
      student: {
        select: {
          cohortId: true,
          trainingSystemId: true,
          priorityGroups: { include: { priorityGroup: true } },
        },
      },
    },
  })
  if (!forms.length) return billed
  const catalog = await readTermCatalog(db, termId)
  for (const form of forms) {
    const policy = bestPolicy(form.student.priorityGroups.map((link) => link.priorityGroup))
    const billingCohortId = form.billingCohortId ?? form.student.cohortId
    const billingSystemId = form.billingSystemId ?? form.student.trainingSystemId
    const billingDiscountRate = form.billingDiscountRate ?? policy?.rate ?? 0
    const billingDiscountName =
      form.billingCohortId === null ? (policy?.name ?? null) : form.billingDiscountName
    const fee = fees.find(
      (f) => f.cohortId === billingCohortId && f.trainingSystemId === billingSystemId,
    )
    const claimed = await db.registrationForm.updateMany({
      where: { id: form.id, billedAt: null },
      data: {
        billingCohortId,
        billingSystemId,
        billingDiscountRate,
        billingDiscountName,
        billedAt: fee ? now : null,
      },
    })
    if (!fee || !claimed.count) continue
    billed.push(form.studentId)
    const lines = pricedLines(catalog, form.enrollments)
    const price = quote(lines, fee, billingDiscountRate)
    if (!price.gross) continue
    for (const type of ['THEORY', 'PRACTICE'] as const) {
      const creditRate = type === 'THEORY' ? fee.theoryCreditRate : fee.practiceCreditRate
      await db.enrollment.updateMany({
        where: {
          id: { in: lines.filter((line) => line.course.type === type).map((line) => line.id) },
          creditRate: { not: creditRate },
        },
        data: { creditRate },
      })
    }
    const common = { termId, studentId: form.studentId, createdAt: now }
    const debit = await db.ledgerEntry.create({
      data: {
        ...common,
        type: 'CREDIT_TUITION',
        direction: 'DEBIT',
        amount: price.gross,
        description: `Học phí tín chỉ · ${price.theory} LT × ${fee.theoryCreditRate} đ + ${price.practice} TH × ${fee.practiceCreditRate} đ`,
      },
    })
    if (price.discount > 0n)
      await db.ledgerEntry.create({
        data: {
          ...common,
          type: 'DISCOUNT',
          direction: 'CREDIT',
          amount: price.discount,
          discountRate: billingDiscountRate,
          relatedEntryId: debit.id,
          description: `Giảm ${billingDiscountRate}% · ${billingDiscountName}`,
        },
      })
  }
  return billed
}

export async function paymentReady(db: Db, term: Term, studentId: number) {
  if (term.phase !== 'IN_PROGRESS' && term.phase !== 'CLOSED') return false
  if (!term.feeLockedAt) return true // financial history predating ADR-0020
  const form = await db.registrationForm.findUnique({
    where: { studentId_termId: { studentId, termId: term.id } },
    select: { billedAt: true, finalizedAt: true },
  })
  return Boolean(form?.finalizedAt && form.billedAt)
}

export async function assertPaymentReady(db: Db, term: Term, studentId: number) {
  if (!(await paymentReady(db, term, studentId)))
    throw new HttpException(
      {
        code: 'TUITION_NOT_READY',
        message: 'Chưa thể thanh toán khi phiếu chưa chốt hoặc đang chờ bảng phí.',
      },
      409,
    )
}
