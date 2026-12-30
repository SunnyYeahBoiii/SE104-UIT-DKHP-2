import { HttpException, Injectable, NotFoundException } from '@nestjs/common'

import type { Actor } from '../academics/academics.service'
import { readTermCatalog } from '../academics/course-catalog'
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
 * the first registration and ADJUSTMENT, and cancels a whole cluster by hand. Cancelling closes every
 * class of the cluster (ADR-0035). Nothing here is automatic.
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

    const [roots, counts, catalog] = await Promise.all([
      this.prisma.courseSection.findMany({
        where: { parentSectionId: null, closedAt: null, offeredCourse: { termId: term.id } },
        select: {
          id: true,
          code: true,
          minEnrollment: true,
          capacity: true,
          enrolledCount: true,
          offeredCourse: { select: { courseId: true } },
          practiceSections: {
            where: { closedAt: null },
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
      readTermCatalog(this.prisma, term.id),
    ])
    const students = new Map(counts.map((row) => [row.rootId, row.students]))
    return {
      ...view,
      withoutMinimum: roots.filter((root) => root.minEnrollment === null).length,
      clusters: roots.flatMap((root) => {
        const count = students.get(root.id) ?? 0
        if (root.minEnrollment === null || count >= root.minEnrollment) return []
        const course = catalog.course(root.offeredCourse.courseId)
        return [
          {
            id: root.id,
            code: root.code,
            courseCode: course.code,
            courseName: course.name,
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
        // FOR UPDATE like every other closure (ADR-0035): no registration, phase change or second
        // confirmation can slip in before the commit.
        await tx.$queryRaw`SELECT id FROM term WHERE term_code = ${code} FOR UPDATE`
        const term = await this.term(tx, code)
        const state = clusterCancellationWindow(term, this.clock.now())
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
        const root = await tx.courseSection.findUniqueOrThrow({ where: { id: rootId } })
        if (root.closedAt)
          fail('CLUSTER_ALREADY_CANCELLED', `Cụm lớp ${root.code} đã được đóng trước đó.`, 409)
        if (root.minEnrollment === null)
          fail(
            'MIN_ENROLLMENT_NOT_SET',
            `Cụm lớp ${root.code} chưa đặt sĩ số tối thiểu nên không huỷ được.`,
            409,
          )

        // A group closed on its own earlier keeps its own closing time.
        const sections = await tx.courseSection.findMany({
          where: { closedAt: null, OR: [{ id: rootId }, { parentSectionId: rootId }] },
          orderBy: { code: 'asc' },
        })
        const ids = sections.map((section) => section.id)
        const enrolled = await tx.registrationForm.count({
          where: {
            enrollments: { some: { sectionId: { in: ids }, status: { not: 'CANCELLED' } } },
          },
        })
        if (enrolled >= root.minEnrollment)
          fail(
            'CLUSTER_NOT_UNDERFILLED',
            `Cụm lớp ${root.code} có ${enrolled} sinh viên, đã đủ sĩ số tối thiểu ${root.minEnrollment}.`,
            409,
          )

        const { at, cancelledIds, studentIds } = await this.registration.cancelForClosedSections(
          tx,
          ids,
          `Lớp bị huỷ do không đủ sĩ số: ${reason}`,
        )
        const students = studentIds.length
        await tx.courseSection.updateMany({
          where: { id: { in: ids } },
          data: { closedAt: at, cancellationReason: reason },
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
              enrollmentIds: cancelledIds,
            },
            requestId: actor.requestId,
            ip: actor.ip,
          },
        })
        return {
          code: root.code,
          sectionCodes: sections.map((section) => section.code),
          students,
          cancelledEnrollments: cancelledIds.length,
          closedAt: at.toISOString(),
          reason,
        }
      },
      { timeout: 30_000, maxWait: 15_000 },
    )
  }
}
