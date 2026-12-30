import { HttpException, Injectable } from '@nestjs/common'

import { Clock } from '../academics/clock'
import { lockCourseCatalog } from '../academics/course-catalog'
import type { AuthRequest } from '../auth/auth.guard'
import { Prisma, type TermPhase } from '../generated/prisma/client'
import { PrismaService } from '../prisma/prisma.service'
import type { CohortInput, PriorityGroupInput, PriorityRateInput } from './catalog.validation'

type Actor = { actorId: number; requestId?: string }
type Change = Record<string, number | string | null>

export type PriorityGroupRow = {
  id: number
  code: string
  name: string
  discountRate: number
  studentCount: number
}

export type CohortRow = {
  id: number
  code: string
  admissionYear: number
  studentCount: number
  feeScheduleCount: number
  registrationSlotCount: number
}

export type CatalogTerm = {
  code: string
  phase: TermPhase
  registrationStartAt: Date
  priorityGroupsLockedAt: Date | null
}

export type AcademicCatalogView = {
  /** The term that `priorityGroups` belongs to; null only when there is no term at all. */
  term: CatalogTerm | null
  /** Newest first. */
  terms: CatalogTerm[]
  priorityGroups: PriorityGroupRow[]
  cohorts: CohortRow[]
}

const termNotFound = () =>
  new HttpException({ code: 'TERM_NOT_FOUND', message: 'Không tìm thấy học kỳ.' }, 404)

/** QV-01/ADR-0007: Phòng Đào tạo owns the priority-group and cohort catalogues in the students module. */
@Injectable()
export class AcademicCatalogService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
  ) {}

  actor(req: AuthRequest): Actor {
    return { actorId: req.auth!.session.userId, requestId: req.requestId }
  }

  /** Without `termCode` this shows the next term to open: the only kind whose table can be edited. */
  async list(termCode?: string): Promise<AcademicCatalogView> {
    const [terms, cohorts] = await Promise.all([
      this.prisma.term.findMany({
        orderBy: { termCode: 'desc' },
        select: {
          id: true,
          termCode: true,
          phase: true,
          registrationStartAt: true,
          priorityGroupsLockedAt: true,
        },
      }),
      this.prisma.cohort.findMany({
        include: {
          _count: { select: { students: true, feeSchedules: true, registrationSlots: true } },
        },
        orderBy: [{ admissionYear: 'asc' }, { id: 'asc' }],
      }),
    ])
    const selected = termCode
      ? terms.find((term) => term.termCode === termCode)
      : (terms.findLast((term) => term.phase === 'PREPARATION') ?? terms[0])
    if (termCode && !selected) throw termNotFound()
    const rows = selected
      ? await this.prisma.termPriorityGroup.findMany({
          where: { termId: selected.id },
          include: {
            priorityGroup: { select: { code: true, _count: { select: { students: true } } } },
          },
          orderBy: [{ discountRate: 'desc' }, { priorityGroupId: 'asc' }],
        })
      : []
    const toTerm = ({ termCode: code, phase, ...term }: (typeof terms)[number]): CatalogTerm => ({
      code,
      phase,
      registrationStartAt: term.registrationStartAt,
      priorityGroupsLockedAt: term.priorityGroupsLockedAt,
    })
    return {
      term: selected ? toTerm(selected) : null,
      terms: terms.map(toTerm),
      priorityGroups: rows.map(({ priorityGroupId: id, name, discountRate, priorityGroup }) => ({
        id,
        code: priorityGroup.code,
        name,
        discountRate,
        studentCount: priorityGroup._count.students,
      })),
      cohorts: cohorts.map((cohort) => ({
        id: cohort.id,
        code: cohort.code,
        admissionYear: cohort.admissionYear,
        studentCount: cohort._count.students,
        feeScheduleCount: cohort._count.feeSchedules,
        registrationSlotCount: cohort._count.registrationSlots,
      })),
    }
  }

  /** ADR-0038: a term cannot open until this is done. Repeating it returns the first lock. */
  async lockPriorityGroups(termCode: string, actor: Actor) {
    return this.prisma.$transaction(async (tx) => {
      const term = await this.lockTerm(tx, termCode)
      if (term.priorityGroupsLockedAt) return { termCode, lockedAt: term.priorityGroupsLockedAt }
      if (term.phase !== 'PREPARATION')
        throw new HttpException(
          {
            code: 'PRIORITY_GROUPS_TERM_NOT_PREPARING',
            message: 'Chỉ chốt đối tượng ưu tiên cho học kỳ đang chuẩn bị.',
          },
          409,
        )
      const lockedAt = this.clock.now()
      await tx.term.update({
        where: { id: term.id },
        data: { priorityGroupsLockedAt: lockedAt },
      })
      const rows = await tx.termPriorityGroup.findMany({
        where: { termId: term.id },
        include: { priorityGroup: { select: { code: true } } },
        orderBy: { priorityGroupId: 'asc' },
      })
      const groups = rows.map(({ priorityGroupId: id, name, discountRate, priorityGroup }) => ({
        id,
        code: priorityGroup.code,
        name,
        discountRate,
      }))
      await tx.auditLog.create({
        data: {
          actorId: actor.actorId,
          requestId: actor.requestId,
          action: 'PRIORITY_GROUPS_LOCK',
          entityType: 'Term',
          entityId: termCode,
          payload: { lockedAt: lockedAt.toISOString(), groups },
        },
      })
      return { termCode, lockedAt }
    })
  }

  /** A code names the same group in every term, so one already used by another term is reused. */
  async createPriorityGroup(termCode: string, input: PriorityGroupInput, actor: Actor) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const termId = await this.editableTerm(tx, termCode)
        const { code, name, discountRate } = input
        const { id } = await tx.priorityGroup.upsert({
          where: { code },
          create: { code },
          update: {},
        })
        // The key (term, group) rejects a code that this term already has.
        await tx.termPriorityGroup.create({
          data: { termId, priorityGroupId: id, name, discountRate },
        })
        const created = { id, code, name, discountRate }
        await this.audit(tx, actor, 'PRIORITY_GROUP_CREATE', id, null, { termCode, ...created })
        return created
      })
    } catch (error) {
      this.handleError(error, 'đối tượng ưu tiên')
    }
  }

  /** The code stays: students and the locked tables of other terms refer to the same group. */
  async updatePriorityGroup(termCode: string, id: number, input: PriorityRateInput, actor: Actor) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const termId = await this.editableTerm(tx, termCode)
        const { code, name, discountRate } = await this.termGroup(tx, termId, id)
        await tx.termPriorityGroup.update({
          where: { termId_priorityGroupId: { termId, priorityGroupId: id } },
          data: input,
        })
        const after = { id, code, ...input }
        await this.audit(
          tx,
          actor,
          'PRIORITY_GROUP_UPDATE',
          id,
          { termCode, id, code, name, discountRate },
          { termCode, ...after },
        )
        return after
      })
    } catch (error) {
      this.handleError(error, 'đối tượng ưu tiên')
    }
  }

  async deletePriorityGroup(termCode: string, id: number, actor: Actor) {
    try {
      await this.prisma.$transaction(async (tx) => {
        const termId = await this.editableTerm(tx, termCode)
        const { code, name, discountRate, studentCount } = await this.termGroup(tx, termId, id)
        // HS-02: a group with students cannot be deleted.
        if (studentCount > 0)
          throw new HttpException(
            {
              code: 'PRIORITY_GROUP_IN_USE',
              message: `Không xoá được đối tượng "${name}": đang có ${studentCount} sinh viên thuộc đối tượng này. Muốn ngừng giảm học phí trong kỳ ${termCode}, đặt tỉ lệ giảm là 0%.`,
              studentCount,
            },
            409,
          )
        await tx.termPriorityGroup.delete({
          where: { termId_priorityGroupId: { termId, priorityGroupId: id } },
        })
        // The group itself goes with its last term.
        await tx.priorityGroup.deleteMany({ where: { id, terms: { none: {} } } })
        await this.audit(
          tx,
          actor,
          'PRIORITY_GROUP_DELETE',
          id,
          { termCode, id, code, name, discountRate },
          null,
        )
      })
      return { ok: true }
    } catch (error) {
      this.handleError(error, 'đối tượng ưu tiên')
    }
  }

  async createCohort(input: CohortInput, actor: Actor) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const created = await tx.cohort.create({ data: input })
        await this.audit(tx, actor, 'COHORT_CREATE', created.id, null, created)
        return created
      })
    } catch (error) {
      this.handleError(error, 'khoá tuyển sinh')
    }
  }

  async updateCohort(id: number, input: CohortInput, actor: Actor) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const before = await tx.cohort.findUnique({ where: { id } })
        if (!before) throw this.notFound('khoá tuyển sinh')
        const after = await tx.cohort.update({ where: { id }, data: input })
        await this.audit(tx, actor, 'COHORT_UPDATE', id, before, after)
        return after
      })
    } catch (error) {
      this.handleError(error, 'khoá tuyển sinh')
    }
  }

  /** The opening of a term takes the same lock, so the phase read here cannot change under us. */
  private async lockTerm(tx: Prisma.TransactionClient, termCode: string) {
    await lockCourseCatalog(tx)
    const term = await tx.term.findUnique({
      where: { termCode },
      select: { id: true, phase: true, priorityGroupsLockedAt: true },
    })
    if (!term) throw termNotFound()
    return term
  }

  /** HS-02/ADR-0038: a table is edited only while its own term is in Chuẩn bị and not locked yet. */
  private async editableTerm(tx: Prisma.TransactionClient, termCode: string): Promise<number> {
    const term = await this.lockTerm(tx, termCode)
    if (term.phase === 'PREPARATION' && !term.priorityGroupsLockedAt) return term.id
    throw new HttpException(
      {
        code: 'PRIORITY_GROUPS_LOCKED',
        message: term.priorityGroupsLockedAt
          ? `Đã chốt đối tượng ưu tiên của học kỳ ${termCode} nên không sửa được nữa.`
          : `Học kỳ ${termCode} đã qua giai đoạn chuẩn bị nên không sửa được đối tượng ưu tiên của kỳ này nữa.`,
        termCode,
      },
      409,
    )
  }

  private async termGroup(tx: Prisma.TransactionClient, termId: number, id: number) {
    const row = await tx.termPriorityGroup.findUnique({
      where: { termId_priorityGroupId: { termId, priorityGroupId: id } },
      include: {
        priorityGroup: { select: { code: true, _count: { select: { students: true } } } },
      },
    })
    if (!row) throw this.notFound('đối tượng ưu tiên')
    return {
      code: row.priorityGroup.code,
      name: row.name,
      discountRate: row.discountRate,
      studentCount: row.priorityGroup._count.students,
    }
  }

  private async audit(
    tx: Prisma.TransactionClient,
    actor: Actor,
    action: string,
    entityId: number,
    before: Change | null,
    after: Change | null,
  ): Promise<void> {
    await tx.auditLog.create({
      data: {
        actorId: actor.actorId,
        action,
        entityType: action.startsWith('COHORT') ? 'Cohort' : 'PriorityGroup',
        entityId: String(entityId),
        payload: { before, after },
        requestId: actor.requestId,
      },
    })
  }

  private notFound(entity: string): HttpException {
    return new HttpException({ code: 'NOT_FOUND', message: `Không tìm thấy ${entity}.` }, 404)
  }

  private handleError(error: unknown, entity: string): never {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === 'P2002')
        throw new HttpException({ code: 'CODE_EXISTS', message: `Mã ${entity} đã tồn tại.` }, 409)
      if (error.code === 'P2003')
        throw new HttpException(
          { code: 'IN_USE', message: `Không xoá được ${entity} đang được sử dụng.` },
          409,
        )
      if (error.code === 'P2025') throw this.notFound(entity)
    }
    throw error instanceof Error ? error : new Error(String(error))
  }
}
