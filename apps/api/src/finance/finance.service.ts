import { HttpException, Injectable } from '@nestjs/common'

import type { AuthRequest } from '../auth/auth.guard'
import { Prisma } from '../generated/prisma/client'
import { PrismaService } from '../prisma/prisma.service'
import { carryAfterLateBilling } from '../tuition/balance-carry'
import { billFinalized } from '../tuition/credit-pricing'
import {
  BANK_ACCOUNT_KEY,
  ReceivingAccountService,
  type ReceivingAccount,
} from './receiving-account.service'
import {
  bankAccountInput,
  creditRateInput,
  feeScheduleInput,
  type BankAccountInput,
  type CreditRateInput,
  type FeeScheduleInput,
} from './finance.validation'

type Actor = { actorId: number; requestId?: string }
type BeforeAfter = Record<string, number | string | null>

export type FeeScheduleRow = {
  id: number
  cohortId: number
  cohortCode: string
  admissionYear: number
  trainingSystemId: number
  trainingSystemCode: string
  trainingSystemName: string
  theoryCreditRate: number | null
  practiceCreditRate: number | null
  studentCount: number
  updatedAt: string
}

export type MissingFeeScheduleRow = {
  cohortId: number
  cohortCode: string
  admissionYear: number
  trainingSystemId: number
  trainingSystemCode: string
  trainingSystemName: string
  studentCount: number
}

export type HistoryRow = {
  id: number
  action: string
  entityType: string
  entityId: string | null
  actorName: string | null
  createdAt: string
  before: BeforeAfter | null
  after: BeforeAfter | null
}

export type FinanceSettings = {
  cohorts: { id: number; code: string }[]
  trainingSystems: { id: number; code: string }[]
  defaults: CreditRateInput
  feeSchedules: FeeScheduleRow[]
  missingFeeSchedules: MissingFeeScheduleRow[]
  receivingAccount: ReceivingAccount
  receivingAccountManaged: boolean
  tuitionDeadlines: {
    phase: string
    feeLockedAt: string | null
    lockedFees: {
      cohortCode: string
      trainingSystemCode: string
      theoryCreditRate: number
      practiceCreditRate: number
    }[]
    waiting: string[]
    canSupplement: boolean
    id: number
    termCode: string
    type: string
    tuitionDeadline: string
  }[]
  history: HistoryRow[]
}

const THEORY_KEY = 'tuition.theoryCreditRate'
const PRACTICE_KEY = 'tuition.practiceCreditRate'
const pairKey = (cohortId: number, trainingSystemId: number) => `${cohortId}:${trainingSystemId}`

@Injectable()
export class FinanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accounts: ReceivingAccountService,
  ) {}

  actor(req: AuthRequest): Actor {
    return { actorId: req.auth!.session.userId, requestId: req.requestId }
  }

  async list(): Promise<FinanceSettings> {
    const [
      parameters,
      schedules,
      studentPairs,
      terms,
      logs,
      receivingAccount,
      cohorts,
      trainingSystems,
    ] = await Promise.all([
      this.prisma.systemParameter.findMany({
        where: { key: { in: [THEORY_KEY, PRACTICE_KEY] } },
      }),
      this.prisma.feeSchedule.findMany({
        include: {
          cohort: true,
          trainingSystem: true,
        },
        orderBy: [{ cohort: { admissionYear: 'asc' } }, { trainingSystem: { code: 'asc' } }],
      }),
      this.prisma.student.groupBy({
        by: ['cohortId', 'trainingSystemId'],
        _count: { _all: true },
      }),
      this.prisma.term.findMany({
        select: {
          id: true,
          termCode: true,
          type: true,
          tuitionDeadline: true,
          phase: true,
          feeLockedAt: true,
          fees: { include: { cohort: true, trainingSystem: true } },
          registrationForms: {
            where: { finalizedAt: { not: null }, billedAt: null, billingCohortId: { not: null } },
            select: { billingCohortId: true, billingSystemId: true },
          },
        },
        orderBy: { termCode: 'asc' },
      }),
      this.prisma.auditLog.findMany({
        where: { entityType: { in: ['FeeSchedule', 'SystemParameter', 'TermFee'] } },
        include: { actor: { select: { fullName: true } } },
        orderBy: { createdAt: 'desc' },
        take: 30,
      }),
      this.accounts.current(),
      this.prisma.cohort.findMany({
        select: { id: true, code: true },
        orderBy: { admissionYear: 'asc' },
      }),
      this.prisma.trainingSystem.findMany({
        select: { id: true, code: true },
        orderBy: { code: 'asc' },
      }),
    ])

    const defaults = {
      theoryCreditRate: Number(parameters.find((item) => item.key === THEORY_KEY)?.value ?? 27000),
      practiceCreditRate: Number(
        parameters.find((item) => item.key === PRACTICE_KEY)?.value ?? 37000,
      ),
    }
    const counts = new Map<string, number>()
    for (const pair of studentPairs)
      counts.set(pairKey(pair.cohortId, pair.trainingSystemId), pair._count._all)

    const feeSchedules: FeeScheduleRow[] = schedules.map((schedule) => ({
      id: schedule.id,
      cohortId: schedule.cohortId,
      cohortCode: schedule.cohort.code,
      admissionYear: schedule.cohort.admissionYear,
      trainingSystemId: schedule.trainingSystemId,
      trainingSystemCode: schedule.trainingSystem.code,
      trainingSystemName: schedule.trainingSystem.name,
      theoryCreditRate:
        schedule.theoryCreditRate === null ? null : Number(schedule.theoryCreditRate),
      practiceCreditRate:
        schedule.practiceCreditRate === null ? null : Number(schedule.practiceCreditRate),
      studentCount: counts.get(pairKey(schedule.cohortId, schedule.trainingSystemId)) ?? 0,
      updatedAt: schedule.updatedAt.toISOString(),
    }))
    const covered = new Set(
      schedules
        .filter((s) => s.theoryCreditRate && s.practiceCreditRate)
        .map((schedule) => pairKey(schedule.cohortId, schedule.trainingSystemId)),
    )
    const missingFeeSchedules: MissingFeeScheduleRow[] = []
    for (const pair of studentPairs) {
      const key = pairKey(pair.cohortId, pair.trainingSystemId)
      if (covered.has(key) || pair._count._all === 0) continue
      const cohort = await this.prisma.cohort.findUniqueOrThrow({ where: { id: pair.cohortId } })
      const system = await this.prisma.trainingSystem.findUniqueOrThrow({
        where: { id: pair.trainingSystemId },
      })
      missingFeeSchedules.push({
        cohortId: cohort.id,
        cohortCode: cohort.code,
        admissionYear: cohort.admissionYear,
        trainingSystemId: system.id,
        trainingSystemCode: system.code,
        trainingSystemName: system.name,
        studentCount: pair._count._all,
      })
    }
    missingFeeSchedules.sort(
      (a, b) =>
        a.admissionYear - b.admissionYear ||
        a.trainingSystemCode.localeCompare(b.trainingSystemCode),
    )

    return {
      defaults,
      cohorts,
      trainingSystems,
      feeSchedules,
      missingFeeSchedules,
      receivingAccount,
      receivingAccountManaged: Boolean(
        process.env.SEPAY_BANK_GATEWAY &&
        process.env.SEPAY_BANK_ACCOUNT_NUMBER &&
        process.env.SEPAY_BANK_ACCOUNT_NAME,
      ),
      tuitionDeadlines: terms.map((term) => {
        const keys = !term.feeLockedAt
          ? covered
          : new Set(term.fees.map((f) => pairKey(f.cohortId, f.trainingSystemId)))
        const waiting = new Set(
          term.phase === 'IN_PROGRESS' || term.phase === 'CLOSED'
            ? term.registrationForms.map((form) =>
                pairKey(form.billingCohortId!, form.billingSystemId!),
              )
            : [...counts.keys()].filter((key) => !keys.has(key)),
        )

        return {
          phase: term.phase,
          feeLockedAt: term.feeLockedAt?.toISOString() ?? null,
          lockedFees: term.fees.map((f) => ({
            cohortCode: f.cohort.code,
            trainingSystemCode: f.trainingSystem.code,
            theoryCreditRate: Number(f.theoryCreditRate),
            practiceCreditRate: Number(f.practiceCreditRate),
          })),
          waiting: [...waiting].map((key) => {
            const [cohortId, systemId] = key.split(':').map(Number)
            const cohort = cohorts.find((c) => c.id === cohortId)
            const system = trainingSystems.find((t) => t.id === systemId)
            return cohort && system ? cohort.code + ' · ' + system.code : key
          }),
          canSupplement: [...covered].some(
            (key) =>
              !keys.has(key) &&
              (waiting.has(key) ||
                term.phase === 'PREPARATION' ||
                term.phase === 'REGISTRATION' ||
                term.phase === 'ADJUSTMENT'),
          ),

          id: term.id,
          termCode: term.termCode,
          type: term.type,
          tuitionDeadline: term.tuitionDeadline.toISOString(),
        }
      }),
      history: logs.map((log) => {
        const payload = log.payload as { before?: BeforeAfter; after?: BeforeAfter } | null
        return {
          id: log.id,
          action: log.action,
          entityType: log.entityType ?? '',
          entityId: log.entityId,
          actorName: log.actor?.fullName ?? null,
          createdAt: log.createdAt.toISOString(),
          before: payload?.before ?? null,
          after: payload?.after ?? null,
        }
      }),
    }
  }

  async updateDefaultRates(body: unknown, actor: Actor): Promise<CreditRateInput> {
    const input = creditRateInput(body)
    try {
      return await this.prisma.$transaction(async (tx) => {
        const before = await this.readDefaults(tx)
        if (
          before.theoryCreditRate === input.theoryCreditRate &&
          before.practiceCreditRate === input.practiceCreditRate
        )
          return before

        await tx.systemParameter.update({
          where: { key: THEORY_KEY },
          data: { value: input.theoryCreditRate, updatedById: actor.actorId },
        })
        await tx.systemParameter.update({
          where: { key: PRACTICE_KEY },
          data: { value: input.practiceCreditRate, updatedById: actor.actorId },
        })
        await this.audit(
          tx,
          actor,
          'DEFAULT_CREDIT_RATE_UPDATE',
          'tuition.creditRates',
          'SystemParameter',
          before,
          input,
        )
        return input
      })
    } catch (error) {
      this.handleError(error)
    }
  }

  /** Serialize with phase transitions. Supplements can only insert missing pairs. */
  async lockFees(id: number, actor: Actor) {
    return this.prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM term WHERE id = ${id} FOR UPDATE`
        const term = await tx.term.findUnique({ where: { id } })
        if (!term) throw this.notFound('học kỳ')
        if (!term.feeLockedAt && term.phase !== 'PREPARATION')
          throw new HttpException(
            { code: 'INVALID_TERM', message: 'Không thể khóa giá cho kỳ cũ.' },
            409,
          )
        const now = new Date()
        const schedules = await tx.feeSchedule.findMany()
        const finalized = term.phase === 'IN_PROGRESS' || term.phase === 'CLOSED'
        const pending = finalized
          ? await tx.registrationForm.findMany({
              where: { termId: id, finalizedAt: { not: null }, billedAt: null },
            })
          : []
        const prices = schedules.flatMap((s) => {
          if (!s.theoryCreditRate || !s.practiceCreditRate) return []
          if (
            finalized &&
            !pending.some(
              (f) => f.billingCohortId === s.cohortId && f.billingSystemId === s.trainingSystemId,
            )
          )
            return []
          return [
            {
              termId: id,
              cohortId: s.cohortId,
              trainingSystemId: s.trainingSystemId,
              theoryCreditRate: s.theoryCreditRate,
              practiceCreditRate: s.practiceCreditRate,
            },
          ]
        })
        const inserted = await tx.termFee.createManyAndReturn({
          data: prices,
          skipDuplicates: true,
        })
        if (term.feeLockedAt && !inserted.length)
          throw new HttpException(
            { code: 'FEES_ALREADY_LOCKED', message: 'Không có cặp đơn giá mới để bổ sung.' },
            409,
          )
        if (!term.feeLockedAt) await tx.term.update({ where: { id }, data: { feeLockedAt: now } })
        if (finalized) await carryAfterLateBilling(tx, term, await billFinalized(tx, id, now))
        await this.audit(
          tx,
          actor,
          term.feeLockedAt ? 'TERM_FEES_SUPPLEMENT' : 'TERM_FEES_LOCK',
          id,
          'TermFee',
          null,
          {
            termCode: term.termCode,
            count: inserted.length,
            pairs: inserted.map((f) => pairKey(f.cohortId, f.trainingSystemId)).join(', '),
          },
        )
        return { termCode: term.termCode, added: inserted.length }
      },
      { timeout: 120_000 },
    )
  }

  async saveFeeSchedule(
    body: unknown,
    id: number | undefined,
    actor: Actor,
  ): Promise<FeeScheduleRow> {
    const input: FeeScheduleInput = feeScheduleInput(body)
    try {
      return await this.prisma.$transaction(async (tx) => {
        await tx.cohort.findUniqueOrThrow({ where: { id: input.cohortId } })
        await tx.trainingSystem.findUniqueOrThrow({ where: { id: input.trainingSystemId } })
        const data = {
          cohortId: input.cohortId,
          trainingSystemId: input.trainingSystemId,
          theoryCreditRate: input.theoryCreditRate === null ? null : BigInt(input.theoryCreditRate),
          practiceCreditRate:
            input.practiceCreditRate === null ? null : BigInt(input.practiceCreditRate),
        }
        const before = id ? await tx.feeSchedule.findUnique({ where: { id } }) : null
        if (id && !before) throw this.notFound('bảng phí')
        const saved = id
          ? await tx.feeSchedule.update({ where: { id }, data })
          : await tx.feeSchedule.create({ data })
        const snapshot = {
          cohortId: saved.cohortId,
          trainingSystemId: saved.trainingSystemId,
          theoryCreditRate: saved.theoryCreditRate === null ? null : Number(saved.theoryCreditRate),
          practiceCreditRate:
            saved.practiceCreditRate === null ? null : Number(saved.practiceCreditRate),
        }
        const previous = before
          ? {
              cohortId: before.cohortId,
              trainingSystemId: before.trainingSystemId,
              theoryCreditRate:
                before.theoryCreditRate === null ? null : Number(before.theoryCreditRate),
              practiceCreditRate:
                before.practiceCreditRate === null ? null : Number(before.practiceCreditRate),
            }
          : null
        await this.audit(
          tx,
          actor,
          id ? 'FEE_SCHEDULE_UPDATE' : 'FEE_SCHEDULE_CREATE',
          saved.id,
          'FeeSchedule',
          previous,
          snapshot,
        )
        return this.feeRow(tx, saved.id)
      })
    } catch (error) {
      this.handleError(error)
    }
  }

  async updateReceivingAccount(body: unknown, actor: Actor): Promise<ReceivingAccount> {
    if (
      process.env.SEPAY_BANK_GATEWAY &&
      process.env.SEPAY_BANK_ACCOUNT_NUMBER &&
      process.env.SEPAY_BANK_ACCOUNT_NAME
    )
      throw new HttpException(
        {
          code: 'RECEIVING_ACCOUNT_ENV_MANAGED',
          message: 'Tài khoản nhận production được quản lý bởi secret môi trường.',
        },
        409,
      )
    const input: BankAccountInput = bankAccountInput(body)
    try {
      return await this.prisma.$transaction(async (tx) => {
        const before = await this.accounts.current(tx)
        if (
          before.gateway === input.gateway &&
          before.accountNumber === input.accountNumber &&
          before.accountName === input.accountName
        )
          return before

        await tx.systemParameter.update({
          where: { key: BANK_ACCOUNT_KEY },
          data: { value: input, updatedById: actor.actorId },
        })
        await this.audit(
          tx,
          actor,
          'RECEIVING_ACCOUNT_UPDATE',
          BANK_ACCOUNT_KEY,
          'SystemParameter',
          before,
          input,
        )
        return input
      })
    } catch (error) {
      this.handleError(error)
    }
  }

  private async readDefaults(tx: Prisma.TransactionClient): Promise<CreditRateInput> {
    const [theory, practice] = await Promise.all([
      tx.systemParameter.findUniqueOrThrow({ where: { key: THEORY_KEY } }),
      tx.systemParameter.findUniqueOrThrow({ where: { key: PRACTICE_KEY } }),
    ])
    return {
      theoryCreditRate: Number(theory.value),
      practiceCreditRate: Number(practice.value),
    }
  }

  private async feeRow(tx: Prisma.TransactionClient, id: number): Promise<FeeScheduleRow> {
    const schedule = await tx.feeSchedule.findUniqueOrThrow({
      where: { id },
      include: { cohort: true, trainingSystem: true },
    })
    const pair = await tx.student.groupBy({
      by: ['cohortId'],
      where: { cohortId: schedule.cohortId, trainingSystemId: schedule.trainingSystemId },
      _count: { _all: true },
    })
    return {
      id: schedule.id,
      cohortId: schedule.cohortId,
      cohortCode: schedule.cohort.code,
      admissionYear: schedule.cohort.admissionYear,
      trainingSystemId: schedule.trainingSystemId,
      trainingSystemCode: schedule.trainingSystem.code,
      trainingSystemName: schedule.trainingSystem.name,
      theoryCreditRate:
        schedule.theoryCreditRate === null ? null : Number(schedule.theoryCreditRate),
      practiceCreditRate:
        schedule.practiceCreditRate === null ? null : Number(schedule.practiceCreditRate),
      studentCount: pair[0]?._count._all ?? 0,
      updatedAt: schedule.updatedAt.toISOString(),
    }
  }

  private async audit(
    tx: Prisma.TransactionClient,
    actor: Actor,
    action: string,
    entityId: string | number,
    entityType: string,
    before: BeforeAfter | null,
    after: BeforeAfter | null,
  ): Promise<void> {
    await tx.auditLog.create({
      data: {
        actorId: actor.actorId,
        action,
        entityType,
        entityId: String(entityId),
        payload: { before, after },
        requestId: actor.requestId,
      },
    })
  }

  private notFound(entity: string): HttpException {
    return new HttpException({ code: 'NOT_FOUND', message: `Không tìm thấy ${entity}.` }, 404)
  }

  private handleError(error: unknown): never {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === 'P2002')
        throw new HttpException(
          {
            code: 'FEE_SCHEDULE_EXISTS',
            message: 'Bảng phí cho cặp (khoá, hệ đào tạo) này đã tồn tại.',
          },
          409,
        )
      if (error.code === 'P2025') throw this.notFound('bảng phí')
    }
    throw error instanceof Error ? error : new Error(String(error))
  }
}
