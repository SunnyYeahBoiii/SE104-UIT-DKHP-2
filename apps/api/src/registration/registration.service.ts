import { HttpException, Injectable, Logger } from '@nestjs/common'

import { Clock } from '../academics/clock'
import { readTermCatalog, type CourseCatalog } from '../academics/course-catalog'
import {
  formatVnDateTime,
  termPhase,
  type MilestoneValues,
  type TermPhase,
} from '../academics/term-policy'
import {
  AttemptType,
  CourseType,
  EnrollmentStatus,
  Prisma,
  type AcademicYear,
  type CourseSection,
  type Enrollment,
  type RegistrationForm,
  type RegistrationSlot,
  type RegistrationSlotCohort,
  type Term,
} from '../generated/prisma/client'
import { PrismaService } from '../prisma/prisma.service'
import { lockedRates, quote } from '../tuition/credit-pricing'
import { findScheduleClash, type ScheduleClash } from './clash'
import { TuitionService } from '../tuition/tuition.service'
import { RegistrationIdempotency } from './idempotency'
import { prerequisiteCheck, studentAttempts } from './prerequisites'
import { meetingDates } from './schedule'
import {
  attemptTypeOf,
  effectiveResult,
  remainingCredits,
  ruleExit,
  ruleMessage,
  type RegistrationRule,
} from './policy'
import type { RegisterInput, SectionFilters, TimetableScope } from './validation'

/** Test seam: E2E freezes the demo day instead of depending on the real clock (A.7 "now"). */
@Injectable()
export class RegistrationClock extends Clock {
  override now(): Date {
    const demo = process.env.DKHP_REGISTRATION_NOW
    return demo && process.env.NODE_ENV !== 'production' ? new Date(demo) : super.now()
  }
}

type TermRecord = Term & {
  academicYear: AcademicYear
  registrationSlots: (RegistrationSlot & { cohorts: RegistrationSlotCohort[] })[]
}

type StudentRecord = {
  id: number
  userId: number
  studentCode: string
  fullName: string
  cohort: { id: number; code: string; admissionYear: number }
  trainingSystem: { id: number; code: string; name: string }
}

export type PermissionState = 'OPEN' | 'BEFORE_SLOT' | 'OUTSIDE_SLOT' | 'NO_TERM' | 'FINALIZED'
export type Permission = {
  state: PermissionState
  phase: TermPhase
  message: string
  countdownTo: string | null
}

export type SectionMeetingView = {
  dayOfWeek: number
  startSlot: number
  endSlot: number
  weeks: number
  room: string | null
}

export type SectionView = {
  id: number
  code: string
  courseCode: string
  courseName: string
  courseType: CourseType
  credits: number
  attemptType: AttemptType
  capacity: number
  enrolledCount: number
  remaining: number
  lecturer: string | null
  language: string | null
  reservedAdmissionYear: number | null
  note: string | null
  practiceMode: string | null
  parentSectionId: number | null
  /** DK-11: this LT can only be submitted together with one of its own groups. */
  requiresPractice: boolean
  /** Why the timetable data makes this class impossible to pair, or null when it can be picked. */
  pairingIssue: string | null
  days: number[]
  meetings: SectionMeetingView[]
  clash: ScheduleClash | null
  registered: boolean
  prerequisite: { state: 'OK' | 'MISSING' | 'CONDITIONAL'; message: string | null }
}

/** BB02: meetings of the active rows, with concrete dates derived from the weeks bitmask. */
export type StudentMeetingView = SectionMeetingView & {
  id: number
  sectionId: number
  sectionCode: string
  courseCode: string
  courseName: string
  courseType: CourseType
  lecturer: string | null
  dates: string[]
}

export type UnscheduledSectionView = {
  sectionId: number
  sectionCode: string
  courseCode: string
  courseName: string
  courseType: CourseType
  practiceMode: string | null
  lecturer: string | null
}

export type StudentTimetableView = {
  term: {
    code: string
    name: string
    phase: TermPhase
    startDate: string
    weekCount: number
  } | null
  today: string
  meetings: StudentMeetingView[]
  unscheduled: UnscheduledSectionView[]
}

export type FormRowView = {
  courseType: CourseType
  id: number
  sectionId: number
  sectionCode: string
  courseCode: string
  courseName: string
  credits: number
  attemptType: AttemptType
  status: string
  registeredAt: string
  cancelledAt: string | null
  pendingPrerequisite: boolean
  cancellationReason: string | null
}

export type FormView = {
  id: number | null
  totalCredits: number
  maxCredits: number
  finalizedAt: string | null
  rows: FormRowView[]
  cancelled: FormRowView[]
}

export type RegistrationResult = {
  sectionId: number
  sectionCode: string
  ok: boolean
  enrollmentId?: number
  attemptType?: AttemptType
  code?: RegistrationRule | 'SYSTEM_ERROR'
  message?: string
  exit?: string
}

/** ADR-0035: a closed group no longer counts as one the student could pick. */
const openGroupCount = {
  select: { practiceSections: { where: { closedAt: null } } },
} satisfies Prisma.CourseSectionCountOutputTypeDefaultArgs

const registrationSectionInclude = {
  offeredCourse: true,
  trainingSystem: true,
  meetings: true,
  _count: openGroupCount,
} satisfies Prisma.CourseSectionInclude

type RegistrationSection = Prisma.CourseSectionGetPayload<{
  include: typeof registrationSectionInclude
}>

type PairingSection = {
  parentSectionId: number | null
  offeredCourse: { courseId: number }
  _count: { practiceSections: number }
}

/** DK-11: one definition of "this LT needs a group", shared by the read model and the write path. */
const requiresPractice = (section: PairingSection, catalog: CourseCatalog): boolean =>
  section.parentSectionId === null &&
  (section._count.practiceSections > 0 || catalog.hasPracticeCourse(section.offeredCourse.courseId))

/** A group of a companion TH course that was never linked to an LT class. */
const isUnlinkedPractice = (section: PairingSection, catalog: CourseCatalog): boolean =>
  section.parentSectionId === null &&
  catalog.course(section.offeredCourse.courseId).companionTheoryCourseId !== null

/** A section that passed every rule before DK-09 and is waiting for its seat. */
type CheckedSection = {
  section: RegistrationSection
  attemptType: AttemptType
  conditional: boolean
  rate: bigint
}

function practiceSelectionIssue(
  parentId: number,
  sectionIds: number[],
  sections: Map<number, RegistrationSection>,
  catalog: CourseCatalog,
) {
  const parent = sections.get(parentId)
  if (!parent) return sectionIds[0] === parentId ? undefined : 'missingTheory'
  if (parent.parentSectionId !== null || isUnlinkedPractice(parent, catalog)) return 'missingTheory'
  if (sectionIds.length > 2) return 'multiplePractice'
  if (sectionIds.length === 1) {
    if (!requiresPractice(parent, catalog)) return undefined
    return parent._count.practiceSections > 0 ? 'missingPractice' : 'noPracticeOpened'
  }
  const practice = sections.get(sectionIds[1]!)
  if (practice?.parentSectionId !== parent.id) return 'mismatchedPractice'
  const theoryCourse = catalog.course(parent.offeredCourse.courseId)
  const practiceCourse = catalog.course(practice.offeredCourse.courseId)
  if (
    theoryCourse.type !== CourseType.THEORY ||
    practiceCourse.type !== CourseType.PRACTICE ||
    practiceCourse.companionTheoryCourseId !== theoryCourse.id
  )
    return 'mismatchedPractice'
}

type Context = {
  student: StudentRecord
  term: TermRecord
  permission: Permission
  form: FormView
  formId: number | null
}

const milestonesOf = (term: Term): MilestoneValues => ({
  registrationStartAt: term.registrationStartAt,
  registrationEndAt: term.registrationEndAt,
  adjustmentStartAt: term.adjustmentStartAt,
  adjustmentEndAt: term.adjustmentEndAt,
  tuitionDeadline: term.tuitionDeadline,
})

const termName = (term: TermRecord): string => {
  const kind = term.type === 'SUMMER' ? 'HK hè' : term.type === 'FIRST' ? 'HK1' : 'HK2'
  return `${kind} ${term.academicYear.startYear}–${term.academicYear.startYear + 1}`
}

/** DK-02: one gating decision shared by the read model and both write paths. */
export function slotsFor(term: TermRecord, student: StudentRecord) {
  return term.registrationSlots
    .filter((slot) => slot.cohorts.some((cohort) => cohort.cohortId === student.cohort.id))
    .sort((left, right) => left.startAt.getTime() - right.startAt.getTime())
}

export function permissionFor(
  term: TermRecord | null,
  student: StudentRecord,
  now: Date,
): Permission {
  if (!term)
    return {
      state: 'NO_TERM',
      phase: 'CLOSED',
      message: 'Hiện không có đợt đăng ký nào.',
      countdownTo: null,
    }
  const phase = termPhase(milestonesOf(term), now)
  if (phase === 'ADJUSTMENT')
    return {
      state: 'OPEN',
      phase,
      message: `Giai đoạn Điều chỉnh, mở cho mọi khoá đến ${formatVnDateTime(term.adjustmentEndAt)}.`,
      countdownTo: term.adjustmentEndAt.toISOString(),
    }
  if (phase === 'REGISTRATION') {
    const slots = slotsFor(term, student)
    const active = slots.find((slot) => now >= slot.startAt && now < slot.endAt)
    if (active)
      return {
        state: 'OPEN',
        phase,
        message: `Bạn đang trong khung giờ đăng ký đến ${formatVnDateTime(active.endAt)}.`,
        countdownTo: active.endAt.toISOString(),
      }
    const next = slots.find((slot) => slot.startAt > now)
    return {
      state: next ? 'BEFORE_SLOT' : 'OUTSIDE_SLOT',
      phase,
      message: next
        ? `Chưa tới khung giờ của Khoá ${student.cohort.code.replace(/^K/, '')}. Mở lúc ${formatVnDateTime(next.startAt)}.`
        : `Khoá ${student.cohort.code.replace(/^K/, '')} chưa có khung giờ trong giai đoạn Đăng ký.`,
      countdownTo: next?.startAt.toISOString() ?? null,
    }
  }
  if (phase === 'PREPARATION')
    return {
      state: 'BEFORE_SLOT',
      phase,
      message: `Chưa tới khung giờ của Khoá ${student.cohort.code.replace(/^K/, '')}.`,
      countdownTo: term.registrationStartAt.toISOString(),
    }
  return {
    state: 'NO_TERM',
    phase,
    message: 'Đợt đăng ký đã kết thúc.',
    countdownTo: null,
  }
}

class RuleFailure extends Error {
  constructor(
    readonly rule: RegistrationRule,
    readonly detail: Record<string, string> = {},
  ) {
    super(ruleMessage(rule, detail))
  }

  result(sectionId: number): RegistrationResult {
    return {
      sectionId,
      sectionCode: this.detail.code ?? String(sectionId),
      ok: false,
      code: this.rule,
      message: this.message,
      exit: ruleExit(this.rule, this.detail),
    }
  }
}

@Injectable()
export class RegistrationService {
  private readonly logger = new Logger(RegistrationService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: RegistrationClock,
    private readonly idempotency: RegistrationIdempotency,
    private readonly tuition: TuitionService,
  ) {}

  /** Student home needs only this cohort's dates and totals, never the full section catalogue. */
  async calendar(userId: number) {
    const { student, term, permission, form } = await this.context(userId)
    return {
      now: this.clock.now().toISOString(),
      term: { code: term.termCode, name: termName(term), ...milestonesOf(term) },
      cohortCode: student.cohort.code,
      permission,
      slots: slotsFor(term, student).map(({ startAt, endAt }) => ({ startAt, endAt })),
      credits: form.totalCredits,
      maxCredits: term.maxCredits,
      sectionCount: form.rows.length,
    }
  }

  async overview(userId: number, filters: SectionFilters) {
    const { student, term, permission, form } = await this.context(userId)
    const sections = term ? await this.sections(term, student, form, filters) : []
    let tuitionPreview: { netAmount: number | null } | null = null
    if (
      term &&
      (term.phase === 'REGISTRATION' || term.phase === 'ADJUSTMENT') &&
      !form.finalizedAt
    ) {
      const rates = await lockedRates(this.prisma, term.id, {
        cohortId: student.cohort.id,
        trainingSystemId: student.trainingSystem.id,
      })
      const policy = await this.tuition.discountFor(this.prisma, student.id, term.id)
      const lines = form.rows.map((row) => ({
        course: { type: row.courseType },
        credits: row.credits,
      }))
      tuitionPreview = {
        netAmount: rates ? Number(quote(lines, rates, policy?.rate ?? 0).net) : null,
      }
    }
    return {
      tuitionPreview,
      now: this.clock.now().toISOString(),
      term: term
        ? {
            code: term.termCode,
            name: termName(term),
            phase: termPhase(milestonesOf(term), this.clock.now()),
            registrationStartAt: term.registrationStartAt.toISOString(),
            adjustmentEndAt: term.adjustmentEndAt.toISOString(),
          }
        : null,
      permission,
      student: {
        studentCode: student.studentCode,
        fullName: student.fullName,
        cohortCode: student.cohort.code,
        trainingSystemCode: student.trainingSystem.code,
        trainingSystemName: student.trainingSystem.name,
        admissionYear: student.cohort.admissionYear,
      },
      sections,
      form,
    }
  }

  /** B.4.3: the weekly grid (registering term preview or the term being studied). */
  async timetable(userId: number, scope: TimetableScope): Promise<StudentTimetableView> {
    const student = await this.loadStudent(userId)
    const today = this.clock.now().toISOString().slice(0, 10)
    const term =
      scope === 'registering'
        ? await this.openTerm()
        : await this.prisma.term.findFirst({
            where: { phase: 'IN_PROGRESS' },
            orderBy: { startDate: 'desc' },
            include: {
              academicYear: true,
              registrationSlots: { include: { cohorts: true } },
            },
          })
    if (!term) return { term: null, today, meetings: [], unscheduled: [] }

    const form = await this.prisma.registrationForm.findUnique({
      where: { studentId_termId: { studentId: student.id, termId: term.id } },
      include: {
        enrollments: {
          where: { status: { not: 'CANCELLED' } },
          include: {
            section: { include: { meetings: true, lecturer: { select: { fullName: true } } } },
          },
        },
      },
    })
    const catalog = await readTermCatalog(this.prisma, term.id)
    const rows = form?.enrollments ?? []
    const allMeetings = rows.flatMap((row) => row.section.meetings)
    let weekCount = 1
    for (const meeting of allMeetings)
      for (let bit = 0; bit < 31; bit++)
        if ((meeting.weeks & (1 << bit)) !== 0) weekCount = Math.max(weekCount, bit + 1)

    return {
      term: {
        code: term.termCode,
        name: termName(term),
        phase: term.phase,
        startDate: term.startDate.toISOString().slice(0, 10),
        weekCount,
      },
      today,
      meetings: rows.flatMap((row) =>
        row.section.meetings.map((meeting) => ({
          id: meeting.id,
          sectionId: row.section.id,
          sectionCode: row.section.code,
          courseCode: catalog.course(row.courseId).code,
          courseName: catalog.course(row.courseId).name,
          courseType: catalog.course(row.courseId).type,
          dayOfWeek: meeting.dayOfWeek,
          startSlot: meeting.startSlot,
          endSlot: meeting.endSlot,
          weeks: meeting.weeks,
          room: meeting.room,
          lecturer: row.section.lecturer?.fullName ?? null,
          dates: meetingDates(term.startDate, meeting.dayOfWeek, meeting.weeks),
        })),
      ),
      unscheduled: rows
        .filter((row) => row.section.meetings.length === 0)
        .map((row) => ({
          sectionId: row.section.id,
          sectionCode: row.section.code,
          courseCode: catalog.course(row.courseId).code,
          courseName: catalog.course(row.courseId).name,
          courseType: catalog.course(row.courseId).type,
          practiceMode: row.section.practiceMode,
          lecturer: row.section.lecturer?.fullName ?? null,
        })),
    }
  }

  /** DK-11/DK-18: a linked pair commits together; independent selections each get a transaction. */
  async register(userId: number, idempotencyKey: string, input: RegisterInput) {
    return this.idempotency.run('register', userId, idempotencyKey, async () => {
      await this.idempotency.checkRate(userId)
      const context = await this.context(userId)
      const sectionIds = [...new Set(input.sectionIds)]
      const chosen = await this.prisma.courseSection.findMany({
        where: { id: { in: sectionIds } },
        select: { id: true, code: true, parentSectionId: true },
      })
      const codes = new Map(chosen.map((section) => [section.id, section.code]))
      const parents = new Map(
        chosen.flatMap((section) =>
          section.parentSectionId === null ? [] : [[section.id, section.parentSectionId] as const],
        ),
      )
      const clusters = new Map<number, number[]>()
      for (const id of sectionIds) {
        if (!parents.has(id)) clusters.set(id, [id])
      }
      for (const id of sectionIds) {
        const parentId = parents.get(id)
        if (parentId === undefined) continue
        const cluster = clusters.get(parentId)
        if (cluster) cluster.push(id)
        else clusters.set(parentId, [id])
      }
      const byId = new Map<number, RegistrationResult>()
      const systemErrors: unknown[] = []
      for (const [parentId, ids] of clusters) {
        try {
          for (const result of await this.registerCluster(context, parentId, ids))
            byId.set(result.sectionId, result)
        } catch (error) {
          // DK-18: earlier clusters are already committed, so their results must reach the student.
          systemErrors.push(error)
          this.logger.error(
            `Registration of sections ${ids.join(', ')} failed`,
            error instanceof Error ? error.stack : String(error),
          )
          for (const id of ids)
            byId.set(id, {
              sectionId: id,
              sectionCode: codes.get(id) ?? String(id),
              ok: false,
              code: 'SYSTEM_ERROR',
              message:
                'Hệ thống đang bận nên chưa đăng ký được lớp này. Các lớp khác không bị ảnh hưởng. Đăng ký lại lớp này sau ít phút.',
              exit: 'Đăng ký lại lớp này sau ít phút',
            })
        }
      }
      // Nothing was decided: surface the failure so the same key can be retried.
      if (systemErrors.length === clusters.size) throw systemErrors[0]
      const fresh = await this.context(userId)
      return {
        results: sectionIds.map((id) => byId.get(id)!),
        form: fresh.form,
        permission: fresh.permission,
      }
    })
  }

  async cancel(userId: number, idempotencyKey: string, enrollmentId: number) {
    return this.idempotency.run('cancel', userId, idempotencyKey, async () => {
      await this.idempotency.checkRate(userId)
      return this.prisma.$transaction(async (tx) => {
        const student = await this.loadStudent(userId, tx)
        const termRecord = await this.openTerm(tx)
        const permission = permissionFor(termRecord, student, this.clock.now())
        if (permission.state !== 'OPEN')
          this.fail('OUTSIDE_REGISTRATION_WINDOW', permission.message, 409)
        if (!termRecord) this.fail('OUTSIDE_REGISTRATION_WINDOW', permission.message, 409)
        // Same lock order as registration: form row first, then the section being released.
        const locked = await tx.$queryRaw<{ id: number }[]>`
          SELECT id FROM registration_form
          WHERE student_id = ${student.id} AND term_id = ${termRecord.id} FOR UPDATE`
        if (locked.length === 0)
          this.fail('ENROLLMENT_NOT_ACTIVE', 'Dòng đăng ký này không còn hiệu lực.', 409)

        const enrollment = await tx.enrollment.findUnique({
          where: { id: enrollmentId },
          include: { form: true, section: true },
        })
        if (
          !enrollment ||
          enrollment.form.studentId !== student.id ||
          enrollment.form.termId !== termRecord.id ||
          enrollment.status !== EnrollmentStatus.REGISTERED
        )
          this.fail(
            'ENROLLMENT_NOT_ACTIVE',
            'Dòng đăng ký này không còn hiệu lực trong đợt đăng ký.',
            409,
          )
        if (enrollment.form.finalizedAt)
          this.fail('FORM_FINALIZED', 'Phiếu đã chốt. Không còn huỷ lớp được.', 409)

        return this.cancelActive(tx, enrollment, this.clock.now())
      })
    })
  }

  /**
   * DK-06/DK-11/HP-05: the one cancellation path for the student route and the daily job. Locks the
   * student then the sections in id order (ADR-0005), cancels the companion row both ways, returns
   * seats and reverses any posted surcharge/discount. The status guard makes a retry a no-op.
   */
  async cancelActive(
    tx: Prisma.TransactionClient,
    enrollment: Enrollment & { form: RegistrationForm; section: CourseSection },
    at: Date,
    reason: string | null = null,
  ) {
    await tx.$queryRaw`SELECT id FROM student WHERE id = ${enrollment.form.studentId} FOR UPDATE`
    const companions = enrollment.section.parentSectionId
      ? await tx.enrollment.findMany({
          where: {
            formId: enrollment.formId,
            status: 'REGISTERED',
            id: { not: enrollment.id },
            section: {
              OR: [
                { id: enrollment.section.parentSectionId },
                { parentSectionId: enrollment.sectionId },
              ],
            },
          },
          include: { section: true },
        })
      : await tx.enrollment.findMany({
          where: {
            formId: enrollment.formId,
            status: 'REGISTERED',
            id: { not: enrollment.id },
            section: { parentSectionId: enrollment.sectionId },
          },
          include: { section: true },
        })
    const rows = [enrollment, ...companions]
    const sectionIds = [...new Set(rows.map((row) => row.sectionId))].sort((a, b) => a - b)
    for (const id of sectionIds)
      await tx.$queryRaw`SELECT id FROM course_section WHERE id = ${id} FOR UPDATE`

    const cancelled: number[] = []
    for (const row of rows) {
      const changed = await tx.enrollment.updateMany({
        where: { id: row.id, status: 'REGISTERED' },
        data: { status: 'CANCELLED', cancelledAt: at, cancellationReason: reason },
      })
      if (changed.count !== 1) continue
      cancelled.push(row.id)
      const released = await tx.$executeRaw`
        UPDATE course_section SET enrolled_count = enrolled_count - 1, updated_at = now()
        WHERE id = ${row.sectionId} AND enrolled_count > 0`
      if (released !== 1)
        this.fail('SEAT_RELEASE_FAILED', 'Không trả được chỗ. Vui lòng thử lại.', 409)
      // ADR-0007: the tuition module owns the ledger; one reversal path for route and daily job.
      await this.tuition.reverseSurcharge(tx, {
        enrollmentId: row.id,
        studentId: enrollment.form.studentId,
        termId: enrollment.form.termId,
        sectionCode: row.section.code,
        at,
      })
    }
    const section = await tx.courseSection.findUniqueOrThrow({
      where: { id: enrollment.sectionId },
    })
    return {
      enrollmentId: enrollment.id,
      sectionId: enrollment.sectionId,
      sectionCode: enrollment.section.code,
      cancelledIds: cancelled,
      status: 'CANCELLED',
      remaining: section.capacity - section.enrolledCount,
      cancelledEnrollments: rows
        .filter((row) => cancelled.includes(row.id))
        .map((row) => ({
          enrollmentId: row.id,
          sectionId: row.sectionId,
          sectionCode: row.section.code,
          status: 'CANCELLED',
        })),
    }
  }

  /**
   * ADR-0035: drops every active registration of the classes being closed, companions included. The
   * caller holds the term row FOR UPDATE, so no registration can slip in. All forms, students and
   * sections are locked up front in ADR-0005 order, because one closure spans many students.
   */
  async cancelForClosedSections(
    tx: Prisma.TransactionClient,
    sectionIds: number[],
    reason: string,
  ) {
    const at = this.clock.now()
    const active = {
      sectionId: { in: sectionIds },
      status: EnrollmentStatus.REGISTERED,
    } satisfies Prisma.EnrollmentWhereInput
    const forms = await tx.registrationForm.findMany({
      where: { enrollments: { some: active } },
      select: { id: true, studentId: true },
    })
    const formIds = forms.map((form) => form.id)
    await tx.$queryRaw`
      SELECT id FROM registration_form WHERE id = ANY(${formIds}) ORDER BY id FOR UPDATE`
    await tx.$queryRaw`
      SELECT id FROM student WHERE id = ANY(${forms.map((form) => form.studentId)})
      ORDER BY id FOR UPDATE`
    // The companion LT of a closed group loses a seat too, so it is part of the same lock set.
    await tx.$queryRaw`
      SELECT id FROM course_section
      WHERE id = ANY(${sectionIds})
         OR id IN (SELECT parent_section_id FROM course_section WHERE id = ANY(${sectionIds}))
      ORDER BY id FOR UPDATE`
    // Read after the locks: a student may have cancelled while this transaction was waiting.
    const enrollments = await tx.enrollment.findMany({
      where: active,
      include: { form: true, section: true },
      orderBy: { id: 'asc' },
    })
    const cancelled = new Set<number>()
    const students = new Set<number>()
    for (const enrollment of enrollments) {
      if (cancelled.has(enrollment.id)) continue
      const { cancelledIds } = await this.cancelActive(tx, enrollment, at, reason)
      for (const id of cancelledIds) cancelled.add(id)
      students.add(enrollment.form.studentId)
    }
    return { at, cancelledIds: [...cancelled], studentIds: [...students] }
  }

  private fail(code: string, message: string, status: number): never {
    throw new HttpException({ code, message }, status)
  }

  private async context(userId: number): Promise<Context> {
    const student = await this.loadStudent(userId)
    const term = await this.openTerm()
    if (!term) {
      const upcoming = await this.prisma.term.findFirst({
        where: { phase: 'PREPARATION', registrationStartAt: { gt: this.clock.now() } },
        orderBy: { registrationStartAt: 'asc' },
        include: {
          academicYear: true,
          registrationSlots: { include: { cohorts: true } },
        },
      })
      const fallback =
        upcoming ??
        (await this.prisma.term.findFirst({
          orderBy: { registrationStartAt: 'desc' },
          include: { academicYear: true, registrationSlots: { include: { cohorts: true } } },
        }))
      if (!fallback) this.fail('NO_TERM', 'Chưa có học kỳ nào trong hệ thống.', 404)
      return this.formContext(student, fallback)
    }
    return this.formContext(student, term)
  }

  private async formContext(student: StudentRecord, term: TermRecord): Promise<Context> {
    // Past its milestone but still PREPARATION: staff has not locked the catalog or the fees yet.
    const permission: ReturnType<typeof permissionFor> =
      term.phase === 'PREPARATION' && this.clock.now() >= term.registrationStartAt
        ? {
            state: 'NO_TERM',
            phase: 'PREPARATION',
            countdownTo: null,
            message: 'Học kỳ chưa mở đăng ký.',
          }
        : permissionFor(term, student, this.clock.now())
    const row = await this.prisma.registrationForm.findUnique({
      where: { studentId_termId: { studentId: student.id, termId: term.id } },
      include: {
        enrollments: {
          include: { section: true },
          orderBy: { registeredAt: 'asc' },
        },
      },
    })
    const form = row
      ? this.formView(row, await readTermCatalog(this.prisma, term.id), term.maxCredits)
      : emptyForm(term.maxCredits)
    if (row?.finalizedAt)
      return {
        student,
        term,
        permission: {
          state: 'FINALIZED',
          phase: permission.phase,
          message: `Phiếu đã chốt ngày ${formatVnDateTime(row.finalizedAt)}. Không còn huỷ lớp được.`,
          countdownTo: null,
        },
        form,
        formId: row.id,
      }
    return { student, term, permission, form, formId: row?.id ?? null }
  }

  private async openTerm(db: Prisma.TransactionClient | PrismaService = this.prisma) {
    return db.term.findFirst({
      where: { phase: { in: ['REGISTRATION', 'ADJUSTMENT'] } },
      orderBy: { registrationStartAt: 'asc' },
      include: { academicYear: true, registrationSlots: { include: { cohorts: true } } },
    }) as Promise<TermRecord | null>
  }

  private async loadStudent(
    userId: number,
    db: Prisma.TransactionClient | PrismaService = this.prisma,
  ): Promise<StudentRecord> {
    const student = await db.student.findUnique({
      where: { userId },
      include: { cohort: true, trainingSystem: true },
    })
    if (!student) this.fail('NO_STUDENT_PROFILE', 'Không tìm thấy hồ sơ sinh viên.', 403)
    return student
  }

  private async attemptFor(
    studentId: number,
    groupIds: number[],
    db: Prisma.TransactionClient | PrismaService = this.prisma,
  ): Promise<AttemptType> {
    const attempts = await studentAttempts(db, studentId)
    return attemptTypeOf(effectiveResult(attempts, groupIds))
  }

  private async registerCluster(
    context: Context,
    parentId: number,
    sectionIds: number[],
  ): Promise<RegistrationResult[]> {
    const sections = new Map<number, RegistrationSection>()
    let failedId: number | undefined
    let selectionIssue: ReturnType<typeof practiceSelectionIssue>
    try {
      return await this.prisma.$transaction(async (tx) => {
        const term = await this.openTerm(tx)
        const permission = permissionFor(term, context.student, this.clock.now())
        if (permission.state !== 'OPEN') throw new RuleFailure('DK-02')
        if (!term || term.id !== context.term.id) throw new RuleFailure('DK-02')

        // Serialize first-time form creation with the worker closing the registration window.
        const open = await tx.$queryRaw<
          { id: number }[]
        >`SELECT id FROM term WHERE id = ${term.id} AND phase IN ('REGISTRATION','ADJUSTMENT') FOR SHARE`
        if (!open.length) throw new RuleFailure('DK-02')
        // ADR-0005: the form row is the per-student lock. It must exist first; ON CONFLICT DO
        // NOTHING lets two parallel first registrations share the same row instead of one failing.
        await tx.registrationForm.createMany({
          data: [{ studentId: context.student.id, termId: term.id }],
          skipDuplicates: true,
        })
        const locked = await tx.$queryRaw<{ id: number }[]>`
          SELECT id FROM registration_form
          WHERE student_id = ${context.student.id} AND term_id = ${term.id} FOR UPDATE`
        const formId = locked[0]!.id

        const form = await tx.registrationForm.findUniqueOrThrow({ where: { id: formId } })
        if (form.finalizedAt) throw new RuleFailure('DK-02')

        const rows = await tx.courseSection.findMany({
          where: { id: { in: sectionIds } },
          include: registrationSectionInclude,
        })
        for (const row of rows) sections.set(row.id, row)
        const catalog = await readTermCatalog(tx, term.id)
        selectionIssue = practiceSelectionIssue(parentId, sectionIds, sections, catalog)

        const checked: CheckedSection[] = []
        for (const sectionId of sectionIds) {
          failedId = sectionId
          checked.push(
            await this.checkSection(
              tx,
              context.student,
              term,
              catalog,
              form.id,
              sectionId,
              sections.get(sectionId),
              selectionIssue,
              checked,
            ),
          )
        }
        // DK-09 last (ADR-0005): the conditional UPDATE is the only seat allocator. Both rows of a
        // pair are taken in id order, after every other rule, so a hot row stays locked briefly.
        for (const { section } of [...checked].sort((a, b) => a.section.id - b.section.id)) {
          failedId = section.id
          const won = await tx.$executeRaw`
            UPDATE course_section SET enrolled_count = enrolled_count + 1, updated_at = now()
            WHERE id = ${section.id} AND enrolled_count < capacity`
          if (won !== 1) throw new RuleFailure('DK-09', { code: section.code })
        }
        const results: RegistrationResult[] = []
        for (const item of checked) results.push(await this.enroll(tx, form.id, item))
        return results
      })
    } catch (error) {
      if (!(error instanceof RuleFailure)) throw error
      return sectionIds.map((id) => {
        const code = sections.get(id)?.code ?? String(id)
        if (failedId === undefined || id === failedId)
          return new RuleFailure(error.rule, { ...error.detail, code }).result(id)
        const partnerCode = sections.get(failedId)?.code ?? String(failedId)
        return new RuleFailure('DK-11', {
          code,
          ...(selectionIssue
            ? { selectionIssue }
            : failedId === parentId
              ? { parentFailed: 'true', parentCode: partnerCode }
              : { practiceCode: partnerCode }),
        }).result(id)
      })
    }
  }

  /** Every rule up to DK-08; `pair` holds the other half of the cluster, not yet written. */
  private async checkSection(
    tx: Prisma.TransactionClient,
    student: StudentRecord,
    term: TermRecord,
    catalog: CourseCatalog,
    formId: number,
    sectionId: number,
    section: RegistrationSection | undefined,
    selectionIssue: ReturnType<typeof practiceSelectionIssue>,
    pair: readonly CheckedSection[],
  ): Promise<CheckedSection> {
    const detail = { code: section?.code ?? String(sectionId) }
    if (!section || section.offeredCourse.termId !== term.id) throw new RuleFailure('DK-03', detail)
    if (section.closedAt) throw new RuleFailure('DK-03', { ...detail, closed: 'true' })
    if (section.trainingSystemId !== student.trainingSystem.id)
      throw new RuleFailure('DK-19', {
        ...detail,
        system: section.trainingSystem.code,
        studentSystem: student.trainingSystem.code,
      })

    const course = catalog.course(section.offeredCourse.courseId)
    const groupIds = catalog.conflictingIds(course.id)
    const duplicate = await tx.enrollment.findFirst({
      where: { formId, status: { not: 'CANCELLED' }, courseId: { in: groupIds } },
    })
    if (duplicate || pair.some((item) => groupIds.includes(item.section.offeredCourse.courseId)))
      throw new RuleFailure('DK-04', { ...detail, courseCode: course.code })
    if (selectionIssue)
      throw new RuleFailure('DK-11', {
        ...detail,
        selectionIssue:
          selectionIssue === 'missingTheory' &&
          (await this.holdsTheoryAlone(tx, formId, section.parentSectionId))
            ? 'theoryAlone'
            : selectionIssue,
      })

    const attemptType = await this.attemptFor(student.id, catalog.equivalentIds(course.id), tx)
    // DK-05 after DK-04, before seat allocation: a missing grade allows a conditional line.
    const prerequisite = await prerequisiteCheck(tx, student.id, catalog, course.id)
    if (prerequisite.state === 'MISSING')
      throw new RuleFailure('DK-05', {
        ...detail,
        courseCode: course.code,
        reason: prerequisite.message,
      })

    const active = await tx.enrollment.findMany({
      where: { formId, status: { not: 'CANCELLED' } },
      include: { section: { include: { meetings: true } } },
    })
    const clash = findScheduleClash(
      { code: section.code, meetings: section.meetings },
      [...active, ...pair].map((row) => ({
        code: row.section.code,
        meetings: row.section.meetings,
      })),
    )
    if (clash)
      throw new RuleFailure('DK-07', {
        ...detail,
        clashWith: clash.withCode,
        day: String(clash.dayOfWeek),
        slots: `${clash.startSlot}–${clash.endSlot}`,
      })
    // DK-08: the summer cap lives on the term (12 credits) and is read under the form lock.
    const left = remainingCredits(
      term.maxCredits,
      active.reduce((sum, row) => sum + row.credits, 0) +
        pair.reduce((sum, item) => sum + item.section.offeredCourse.credits, 0),
      section.offeredCourse.credits,
    )
    if (left < 0)
      throw new RuleFailure('DK-08', {
        ...detail,
        remaining: String(Math.max(0, left + section.offeredCourse.credits)),
      })

    const rates = await lockedRates(tx, term.id, {
      cohortId: student.cohort.id,
      trainingSystemId: student.trainingSystem.id,
    })
    const rate =
      course.type === CourseType.THEORY ? rates?.theoryCreditRate : rates?.practiceCreditRate
    return {
      section,
      attemptType,
      conditional: prerequisite.state === 'CONDITIONAL',
      rate: rate ?? 0n,
    }
  }

  /** A form from before ADR-0028 may hold the LT without a group; the way out is a different one. */
  private async holdsTheoryAlone(
    tx: Prisma.TransactionClient,
    formId: number,
    theoryId: number | null,
  ): Promise<boolean> {
    if (theoryId === null) return false
    return (
      (await tx.enrollment.count({
        where: { formId, sectionId: theoryId, status: { not: 'CANCELLED' } },
      })) > 0
    )
  }

  private async enroll(
    tx: Prisma.TransactionClient,
    formId: number,
    { section, attemptType, conditional, rate }: CheckedSection,
  ): Promise<RegistrationResult> {
    const enrollment = await tx.enrollment.create({
      data: {
        formId,
        sectionId: section.id,
        courseId: section.offeredCourse.courseId,
        status: EnrollmentStatus.REGISTERED,
        attemptType,
        pendingPrerequisite: conditional,
        credits: section.offeredCourse.credits,
        creditRate: rate,
      },
    })
    return {
      sectionId: section.id,
      sectionCode: section.code,
      ok: true,
      enrollmentId: enrollment.id,
      attemptType,
    }
  }

  private async sections(
    term: TermRecord,
    student: StudentRecord,
    form: FormView,
    filters: SectionFilters,
  ): Promise<SectionView[]> {
    const rows = await this.prisma.courseSection.findMany({
      where: {
        trainingSystemId: student.trainingSystem.id,
        offeredCourse: { termId: term.id },
        closedAt: null,
      },
      include: {
        lecturer: { select: { fullName: true } },
        meetings: true,
        offeredCourse: true,
        _count: openGroupCount,
      },
      orderBy: { code: 'asc' },
    })
    const catalog = await readTermCatalog(this.prisma, term.id)
    // `rows` is still unfiltered, so this sees every group the student could pick.
    const theoriesWithGroups = new Set(rows.map((row) => row.parentSectionId))
    const registeredCourses = new Set(form.rows.map((row) => row.courseCode))
    const enrolled = form.rows.length
      ? await this.prisma.courseSection.findMany({
          where: { id: { in: form.rows.map((row) => row.sectionId) } },
          select: { code: true, meetings: true },
        })
      : []
    const views: SectionView[] = []
    for (const row of rows) {
      const course = catalog.course(row.offeredCourse.courseId)
      const view: SectionView = {
        id: row.id,
        code: row.code,
        courseCode: course.code,
        courseName: course.name,
        courseType: course.type,
        credits: row.offeredCourse.credits,
        attemptType: AttemptType.FIRST,
        capacity: row.capacity,
        enrolledCount: row.enrolledCount,
        remaining: Math.max(0, row.capacity - row.enrolledCount),
        lecturer: row.lecturer?.fullName ?? null,
        language: row.language,
        reservedAdmissionYear: row.reservedAdmissionYear,
        note: row.note,
        practiceMode: row.practiceMode,
        parentSectionId: row.parentSectionId,
        requiresPractice: requiresPractice(row, catalog),
        pairingIssue: isUnlinkedPractice(row, catalog)
          ? 'Nhóm TH này chưa gắn với lớp LT nên chưa đăng ký được.'
          : requiresPractice(row, catalog) && !theoriesWithGroups.has(row.id)
            ? 'Lớp LT này chưa mở nhóm TH nên chưa đăng ký được.'
            : null,
        days: [...new Set(row.meetings.map((meeting) => meeting.dayOfWeek))].sort(),
        meetings: row.meetings.map((meeting) => ({
          dayOfWeek: meeting.dayOfWeek,
          startSlot: meeting.startSlot,
          endSlot: meeting.endSlot,
          weeks: meeting.weeks,
          room: meeting.room,
        })),
        clash:
          row.meetings.length === 0
            ? null
            : findScheduleClash(
                { code: row.code, meetings: row.meetings },
                enrolled.filter((item) => item.code !== row.code),
              ),
        registered: registeredCourses.has(course.code),
        prerequisite: { state: 'OK', message: null },
      }
      if (filters.q) {
        const needle = filters.q.toLocaleLowerCase('vi')
        const haystack = `${view.courseCode} ${view.courseName} ${view.code}`.toLocaleLowerCase(
          'vi',
        )
        if (!haystack.includes(needle)) continue
      }
      if (filters.available && view.remaining === 0) continue
      if (filters.day && !view.days.includes(filters.day)) continue
      if (filters.courseType && view.courseType !== filters.courseType) continue
      if (filters.reserved && view.reservedAdmissionYear !== student.cohort.admissionYear) continue
      if (filters.noClash && view.clash !== null) continue
      view.attemptType = await this.attemptFor(student.id, catalog.equivalentIds(course.id))
      const prerequisite = await prerequisiteCheck(this.prisma, student.id, catalog, course.id)
      view.prerequisite = {
        state: prerequisite.state,
        message: prerequisite.state === 'OK' ? null : prerequisite.message,
      }
      views.push(view)
    }
    return views
  }

  private formView(
    row: {
      id: number
      finalizedAt: Date | null
      enrollments: (Enrollment & { section: CourseSection })[]
    },
    catalog: CourseCatalog,
    maxCredits = 24,
  ): FormView {
    const map = (enrollment: (typeof row.enrollments)[number]): FormRowView => ({
      id: enrollment.id,
      sectionId: enrollment.sectionId,
      sectionCode: enrollment.section.code,
      courseCode: catalog.course(enrollment.courseId).code,
      courseName: catalog.course(enrollment.courseId).name,
      courseType: catalog.course(enrollment.courseId).type,
      credits: enrollment.credits,
      attemptType: enrollment.attemptType,
      status: enrollment.status,
      registeredAt: enrollment.registeredAt.toISOString(),
      cancelledAt: enrollment.cancelledAt?.toISOString() ?? null,
      pendingPrerequisite: enrollment.pendingPrerequisite,
      cancellationReason: enrollment.cancellationReason,
    })
    const rows = row.enrollments.filter((item) => item.status !== 'CANCELLED').map(map)
    const cancelled = row.enrollments.filter((item) => item.status === 'CANCELLED').map(map)
    return {
      id: row.id,
      totalCredits: rows.reduce((sum, item) => sum + item.credits, 0),
      maxCredits,
      finalizedAt: row.finalizedAt?.toISOString() ?? null,
      rows,
      cancelled,
    }
  }
}

function emptyForm(maxCredits = 24): FormView {
  return {
    id: null,
    totalCredits: 0,
    maxCredits,
    finalizedAt: null,
    rows: [],
    cancelled: [],
  }
}
