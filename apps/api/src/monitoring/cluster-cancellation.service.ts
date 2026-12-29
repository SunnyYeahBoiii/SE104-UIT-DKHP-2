import { HttpException, Injectable, NotFoundException } from '@nestjs/common'

import type { Actor } from '../academics/academics.service'
import {
  clusterCancellationWindow,
  formatVnDateTime,
  type ClusterCancellationWindow,
} from '../academics/term-policy'
import type { Prisma, Term } from '../generated/prisma/client'
import { PrismaService } from '../prisma/prisma.service'
import { RegistrationClock, RegistrationService } from '../registration/registration.service'

const MAX_REASON_LENGTH = 500

function fail(
  code: string,
  message: string,
  status: number,
  fieldErrors: Record<string, string> = {},
): never {
  throw new HttpException({ code, message, fieldErrors }, status)
}

function reasonOf(body: unknown): string {
  const value = (body as { reason?: unknown } | null)?.reason
  const reason = typeof value === 'string' ? value.trim() : ''
  if (reason === '')
    fail('REASON_REQUIRED', 'Nhập lý do huỷ lớp.', 400, { reason: 'Lý do là bắt buộc.' })
  if (reason.length > MAX_REASON_LENGTH)
    fail('REASON_TOO_LONG', `Lý do không quá ${MAX_REASON_LENGTH} ký tự.`, 400, {
      reason: `Tối đa ${MAX_REASON_LENGTH} ký tự.`,
    })
  return reason
}

function windowMessage(state: Exclude<ClusterCancellationWindow, 'OPEN'>, term: Term): string {
  return state === 'NOT_YET'
    ? `Chỉ huỷ lớp sau khi kết thúc Đăng ký (${formatVnDateTime(term.registrationEndAt)}).`
    : `Giai đoạn Điều chỉnh đã bắt đầu (${formatVnDateTime(term.adjustmentStartAt)}). Không huỷ lớp được nữa.`
}

/**
 * LHP-02/03/04 and ADR-0027: the academic office reviews LT–TH clusters below their minimum between
 * the first registration and ADJUSTMENT, and cancels a whole cluster by hand. Nothing here is automatic.
 */
@Injectable()
export class ClusterCancellationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: RegistrationClock,
    private readonly registration: RegistrationService,
  ) {}

  private async term(db: Prisma.TransactionClient | PrismaService, code: string): Promise<Term> {
    const term = await db.term.findUnique({ where: { termCode: code } })
    if (!term)
      throw new NotFoundException({ code: 'TERM_NOT_FOUND', message: 'Không tìm thấy học kỳ.' })
    return term
  }

  /** The list exists only while cancelling is possible, so the UI has nothing to act on otherwise. */
  async underfilled(code: string) {
    const term = await this.term(this.prisma, code)
    const now = this.clock.now()
    const state = clusterCancellationWindow(term, now)
    const view = {
      now: now.toISOString(),
      term: { code: term.termCode, phase: term.phase },
      window: {
        state,
        opensAt: term.registrationEndAt.toISOString(),
        closesAt: term.adjustmentStartAt.toISOString(),
      },
    }
    if (state !== 'OPEN') return { ...view, withoutMinimum: 0, clusters: [] }

    const [roots, counts] = await Promise.all([
      this.prisma.courseSection.findMany({
        where: { parentSectionId: null, cancelledAt: null, offeredCourse: { termId: term.id } },
        select: {
          id: true,
          code: true,
          minEnrollment: true,
          capacity: true,
          enrolledCount: true,
          offeredCourse: { select: { course: { select: { code: true, name: true } } } },
          practiceSections: {
            select: { id: true, code: true, capacity: true, enrolledCount: true },
            orderBy: { code: 'asc' },
          },
        },
        orderBy: { code: 'asc' },
      }),
      // LHP-04: a student holding both the LT and a TH group counts once.
      this.prisma.$queryRaw<{ rootId: number; students: number }[]>`
        SELECT COALESCE(s.parent_section_id, s.id) AS "rootId",
               COUNT(DISTINCT f.student_id)::int AS students
        FROM enrollment e
        JOIN course_section s ON s.id = e.section_id
        JOIN registration_form f ON f.id = e.form_id
        WHERE f.term_id = ${term.id} AND e.status <> 'CANCELLED'
        GROUP BY 1`,
    ])
    const students = new Map(counts.map((row) => [row.rootId, row.students]))
    return {
      ...view,
      withoutMinimum: roots.filter((root) => root.minEnrollment === null).length,
      clusters: roots.flatMap((root) => {
        const count = students.get(root.id) ?? 0
        if (root.minEnrollment === null || count >= root.minEnrollment) return []
        return [
          {
            id: root.id,
            code: root.code,
            courseCode: root.offeredCourse.course.code,
            courseName: root.offeredCourse.course.name,
            minEnrollment: root.minEnrollment,
            students: count,
            sections: [root, ...root.practiceSections].map((section) => ({
              id: section.id,
              code: section.code,
              capacity: section.capacity,
              enrolledCount: section.enrolledCount,
            })),
          },
        ]
      }),
    }
  }

  /** LHP-03: any class of the cluster names the whole cluster. All of it commits, or none of it. */
  async cancel(code: string, sectionId: number, body: unknown, actor: Actor) {
    const reason = reasonOf(body)
    return this.prisma.$transaction(
      async (tx) => {
        // Holds back the phase job and milestone edits, so the window cannot move before the commit.
        await tx.$queryRaw`SELECT id FROM term WHERE term_code = ${code} FOR SHARE`
        const term = await this.term(tx, code)
        const at = this.clock.now()
        const state = clusterCancellationWindow(term, at)
        if (state !== 'OPEN') fail('CLUSTER_CANCEL_CLOSED', windowMessage(state, term), 409)

        const target = await tx.courseSection.findFirst({
          where: { id: sectionId, offeredCourse: { termId: term.id } },
          select: { id: true, parentSectionId: true },
        })
        if (!target)
          throw new NotFoundException({
            code: 'SECTION_NOT_FOUND',
            message: 'Không tìm thấy lớp học phần.',
          })
        const rootId = target.parentSectionId ?? target.id
        const inCluster = { OR: [{ id: rootId }, { parentSectionId: rootId }] }

        // Same order as every other registration write (ADR-0005): forms, students, then sections.
        const forms = await tx.$queryRaw<{ id: number; studentId: number }[]>`
          SELECT id, student_id AS "studentId" FROM registration_form
          WHERE id IN (
            SELECT e.form_id FROM enrollment e JOIN course_section s ON s.id = e.section_id
            WHERE e.status = 'REGISTERED' AND (s.id = ${rootId} OR s.parent_section_id = ${rootId})
          )
          ORDER BY id FOR UPDATE`
        await tx.$queryRaw`
          SELECT id FROM student WHERE id = ANY(${forms.map((form) => form.studentId)}::int[])
          ORDER BY id FOR UPDATE`
        await tx.$queryRaw`
          SELECT id FROM course_section WHERE id = ${rootId} OR parent_section_id = ${rootId}
          ORDER BY id FOR UPDATE`

        const sections = await tx.courseSection.findMany({
          where: inCluster,
          orderBy: { code: 'asc' },
        })
        const root = sections.find((section) => section.id === rootId)!
        if (root.cancelledAt)
          fail('CLUSTER_ALREADY_CANCELLED', `Cụm lớp ${root.code} đã được huỷ trước đó.`, 409)
        const enrollments = await tx.enrollment.findMany({
          where: { status: 'REGISTERED', section: inCluster },
          include: { form: true, section: true },
          orderBy: { id: 'asc' },
        })
        const lockedForms = new Set(forms.map((form) => form.id))
        if (enrollments.some((row) => !lockedForms.has(row.formId)))
          fail(
            'CLUSTER_CHANGED',
            'Danh sách đăng ký của cụm vừa thay đổi. Tải lại rồi thử lại.',
            409,
          )

        const students = new Set(enrollments.map((row) => row.form.studentId)).size
        if (root.minEnrollment === null)
          fail(
            'MIN_ENROLLMENT_NOT_SET',
            `Cụm lớp ${root.code} chưa đặt sĩ số tối thiểu nên không huỷ được.`,
            409,
          )
        if (students >= root.minEnrollment)
          fail(
            'CLUSTER_NOT_UNDERFILLED',
            `Cụm lớp ${root.code} có ${students} sinh viên, đã đủ sĩ số tối thiểu ${root.minEnrollment}.`,
            409,
          )

        const cancelled = new Set<number>()
        for (const enrollment of enrollments) {
          // The companion row of an LT–TH pair goes with the first half (DK-11).
          if (cancelled.has(enrollment.id)) continue
          const result = await this.registration.cancelActive(
            tx,
            enrollment,
            at,
            `Lớp bị huỷ do không đủ sĩ số: ${reason}`,
          )
          for (const id of result.cancelledIds) cancelled.add(id)
        }
        await tx.courseSection.updateMany({
          where: inCluster,
          data: { cancelledAt: at, cancellationReason: reason },
        })
        await tx.auditLog.create({
          data: {
            actorId: actor.userId,
            action: 'section.cancel_cluster',
            entityType: 'CourseSection',
            entityId: String(root.id),
            payload: {
              termCode: term.termCode,
              reason,
              minEnrollment: root.minEnrollment,
              students,
              sections: sections.map((section) => ({
                id: section.id,
                code: section.code,
                enrolledCount: section.enrolledCount,
              })),
              enrollmentIds: [...cancelled],
            },
            requestId: actor.requestId,
            ip: actor.ip,
          },
        })
        return {
          code: root.code,
          sectionCodes: sections.map((section) => section.code),
          students,
          cancelledEnrollments: cancelled.size,
          cancelledAt: at.toISOString(),
          reason,
        }
      },
      { timeout: 30_000, maxWait: 15_000 },
    )
  }
}
