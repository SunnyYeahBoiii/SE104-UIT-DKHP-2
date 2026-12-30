import 'reflect-metadata'

process.env.REGISTRATION_REDIS_URL = 'redis://localhost:6379/14'

import { HttpException } from '@nestjs/common'
import { readDraftCatalog } from '../src/academics/course-catalog'
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import Redis from 'ioredis'

import { FinanceService } from '../src/finance/finance.service'
import { assertPaymentReady, paymentReady } from '../src/tuition/credit-pricing'
import { Clock } from '../src/academics/clock'
import { ReceivingAccountService } from '../src/finance/receiving-account.service'
import {
  AttemptType,
  LedgerDirection,
  LedgerEntryType,
  Role,
  TermPhase,
  TermType,
} from '../src/generated/prisma/enums'
import { PrismaService } from '../src/prisma/prisma.service'
import { RegistrationClock, RegistrationService } from '../src/registration/registration.service'
import { RegistrationIdempotency } from '../src/registration/idempotency'
import { TermPhaseService } from '../src/term-phases/term-phase.service'
import { TuitionRegistrationHook } from '../src/tuition/tuition-registration.hook'
import { TuitionService } from '../src/tuition/tuition.service'
import { clearRegistrationRateLimits } from './fixtures/rate-limit'

const vn = (date: string, time = '00:00') => new Date(`${date}T${time}:00+07:00`)
const suffix = randomUUID().slice(0, 6).toUpperCase()
const START_YEAR = 8000 + (Date.now() % 999)
const CODE = (n: number) => `${START_YEAR + n}1`

class MutableClock extends Clock {
  current = vn('2026-08-01', '08:00')
  override now(): Date {
    return this.current
  }
  set(date: Date): void {
    this.current = date
  }
}

class FixtureClock extends RegistrationClock {
  override now(): Date {
    return vn('2026-09-03', '10:00')
  }
}

type Milestone = {
  registrationStartAt: Date
  registrationEndAt: Date
  adjustmentStartAt: Date
  adjustmentEndAt: Date
  tuitionDeadline: Date
  finalExamStartAt: Date
}

const milestones = (
  start: string,
  end: string,
  adjustStart: string,
  adjustEnd: string,
): Milestone => ({
  registrationStartAt: vn(start, '08:00'),
  registrationEndAt: vn(end, '17:00'),
  adjustmentStartAt: vn(adjustStart, '08:00'),
  adjustmentEndAt: vn(adjustEnd, '17:00'),
  tuitionDeadline: vn('2026-11-30', '17:00'),
  finalExamStartAt: vn('2026-12-30', '07:00'),
})

// ── A.7: BM7 is always recomputed from ledger rows, never stored. ──
describe('BM7 from the ledger — A.7 sample students', () => {
  let prisma: PrismaService
  let tuition: TuitionService

  beforeAll(async () => {
    prisma = new PrismaService()
    await prisma.onModuleInit()
    tuition = new TuitionService(prisma, new ReceivingAccountService())
  })

  afterAll(async () => {
    await prisma.onModuleDestroy()
  })

  const cases = [
    { code: '24520001', term: '20262', gross: 0, net: 0, paid: 0, due: 0 },
    { code: '24520002', term: '20261', gross: 15000000, net: 3000000, paid: 3000000, due: 0 },
    { code: '24520004', term: '20261', gross: 15000000, net: 4500000, paid: 4500000, due: 0 },
    { code: '24520005', term: '20262', gross: 0, net: 0, paid: 500000, due: -500000 },
    { code: '24520010', term: '20263', gross: 0, net: 0, paid: 0, due: 0 },
  ]

  for (const testCase of cases) {
    it(`${testCase.code} · ${testCase.term}: gross/discount/net/paid/outstanding`, async () => {
      const student = await prisma.student.findUniqueOrThrow({
        where: { studentCode: testCase.code },
      })
      const term = await prisma.term.findUniqueOrThrow({ where: { termCode: testCase.term } })
      const bm7 = await tuition.bm7(prisma, student.id, term.id)
      expect(bm7.grossAmount).toBe(testCase.gross)
      expect(bm7.netAmount).toBe(testCase.net)
      expect(bm7.paidAmount).toBe(testCase.paid)
      expect(bm7.outstandingAmount).toBe(testCase.due)
      expect(bm7.grossAmount - bm7.discountAmount).toBe(bm7.netAmount)
      expect(bm7.netAmount).toBeLessThanOrEqual(bm7.grossAmount)
    })
  }

  it('previews only active credits and blocks payment before finalization', async () => {
    for (const [studentCode, amount] of [
      ['24520001', 118000],
      ['24520009', 118000],
      ['23520003', 118000],
      ['25520001', null],
    ] as const) {
      const student = await prisma.student.findUniqueOrThrow({ where: { studentCode } })
      const selected = (await tuition.overview(student.userId, '20262')).selected!
      expect(selected.pending).toBe(amount === null)
      expect(selected.preview?.netAmount ?? null).toBe(amount)
      expect(selected.paymentCode).toBe('')
      expect(selected.ledger).toHaveLength(0)
      const term = await prisma.term.findUniqueOrThrow({ where: { termCode: '20262' } })
      expect(
        await assertPaymentReady(prisma, term, student.id).catch((error: unknown) => error),
      ).toBeInstanceOf(HttpException)
    }
  })
})

// ── Write path: one transaction per phase change, frozen rates, append-only reversals. ──
describe('tuition writes (integration: Postgres dkhp_w51, isolated fixtures)', () => {
  let prisma: PrismaService
  let clock: MutableClock
  let service: TermPhaseService
  let hook: TuitionRegistrationHook
  let tuition: TuitionService
  let registration: RegistrationService
  let idempotency: RegistrationIdempotency
  let redis: Redis
  let prevTermId: number
  let mainTermId: number
  let summerTermId: number
  let blockedTermId: number
  const academicYearIds: number[] = []
  let termIds: number[] = []
  const userIds: number[] = []
  const studentIds: number[] = []
  const courseIds: number[] = []
  const offeredIds: number[] = []
  const sectionIds: number[] = []
  const slotIds: number[] = []
  const feeScheduleIds: number[] = []
  let parked: { id: number; phase: TermPhase }[] = []
  let keySequence = 0
  const key = () => `tuition-${suffix}-${++keySequence}`

  const makeStudent = async (code: string, name: string, groupCodes: string[] = []) => {
    const user = await prisma.user.create({
      data: {
        username: `${code}-${suffix}`,
        passwordHash: 'not-used',
        fullName: name,
        roles: [Role.STUDENT],
        mustChangePassword: false,
      },
    })
    userIds.push(user.id)
    const k19 = await prisma.cohort.findUniqueOrThrow({ where: { code: 'K19' } })
    const cqui = await prisma.trainingSystem.findUniqueOrThrow({ where: { code: 'CQUI' } })
    const student = await prisma.student.create({
      data: {
        studentCode: code,
        userId: user.id,
        fullName: name,
        cohortId: k19.id,
        trainingSystemId: cqui.id,
        priorityGroups: {
          create: await Promise.all(
            groupCodes.map(async (groupCode) => ({
              priorityGroupId: (
                await prisma.priorityGroup.findUniqueOrThrow({ where: { code: groupCode } })
              ).id,
            })),
          ),
        },
      },
    })
    studentIds.push(student.id)
    return { user, student }
  }

  beforeAll(async () => {
    prisma = new PrismaService()
    await prisma.onModuleInit()
    clock = new MutableClock()
    tuition = new TuitionService(prisma, new ReceivingAccountService())
    hook = new TuitionRegistrationHook()
    service = new TermPhaseService(prisma, clock, hook)
    idempotency = new RegistrationIdempotency()
    await clearRegistrationRateLimits()
    redis = new Redis('redis://localhost:6379/14', { maxRetriesPerRequest: 1 })
    registration = new RegistrationService(prisma, new FixtureClock(), idempotency, tuition)

    // HK-04: only one window may be open while fixtures walk their own timeline.
    parked = await prisma.term.findMany({
      where: { phase: { in: ['REGISTRATION', 'ADJUSTMENT'] } },
      select: { id: true, phase: true },
    })
    for (const open of parked)
      await prisma.term.update({ where: { id: open.id }, data: { phase: TermPhase.CLOSED } })

    const academicYear = await prisma.academicYear.create({ data: { startYear: START_YEAR } })
    academicYearIds.push(academicYear.id)
    const blockedYear = await prisma.academicYear.create({ data: { startYear: START_YEAR + 1 } })
    academicYearIds.push(blockedYear.id)

    const terms: { code: string; type: TermType; phase: TermPhase; m: Milestone; year: number }[] =
      [
        {
          code: CODE(0),
          type: TermType.FIRST,
          phase: TermPhase.CLOSED,
          m: milestones('2026-08-20', '2026-08-24', '2026-08-25', '2026-08-28'),
          year: academicYear.id,
        },
        {
          code: `${START_YEAR}2`,
          type: TermType.SECOND,
          phase: TermPhase.PREPARATION,
          m: milestones('2026-09-01', '2026-09-05', '2026-09-20', '2026-09-25'),
          year: academicYear.id,
        },
        {
          code: `${START_YEAR}3`,
          type: TermType.SUMMER,
          phase: TermPhase.PREPARATION,
          m: milestones('2026-10-01', '2026-10-05', '2026-10-20', '2026-10-25'),
          year: academicYear.id,
        },
        {
          code: CODE(1),
          type: TermType.SECOND,
          phase: TermPhase.PREPARATION,
          m: milestones('2026-09-01', '2026-09-05', '2026-09-20', '2026-09-25'),
          year: blockedYear.id,
        },
      ]
    const created: number[] = []
    for (const spec of terms) {
      const term = await prisma.term.create({
        data: {
          academicYearId: spec.year,
          termCode: spec.code,
          type: spec.type,
          phase: spec.phase,
          // The fee lock alone decides below which term may open.
          priorityGroupsLockedAt: vn('2026-08-01'),
          startDate: vn('2026-09-07'),
          ...spec.m,
          minCredits: 0,
          maxCredits: 24,
        },
      })
      created.push(term.id)
    }
    ;[prevTermId, mainTermId, summerTermId, blockedTermId] = created as [
      number,
      number,
      number,
      number,
    ]
    termIds = created

    // A student with an unused credit balance in the previous term.
    const carry = await makeStudent(`90${suffix}01`, 'Sinh viên dư tiền')
    await prisma.ledgerEntry.create({
      data: {
        studentId: carry.student.id,
        termId: prevTermId,
        type: LedgerEntryType.BALANCE_CARRY_IN,
        direction: LedgerDirection.CREDIT,
        amount: 500_000n,
        description: 'Số dư có kỳ trước (fixture)',
      },
    })

    // A retake line: the failed attempt makes attemptType RETAKE, and LIET_SI freezes an 80% discount.
    const debt = await makeStudent(`90${suffix}02`, 'Sinh viên học lại', ['LIET_SI'])
    const course = await prisma.course.create({
      data: {
        code: `ZZ${suffix}`,
        name: 'Môn thử nghiệm học phí',
        type: 'THEORY',
        totalPeriods: 45,
        credits: 3,
      },
    })
    courseIds.push(course.id)
    const offered = await prisma.offeredCourse.create({
      data: { termId: mainTermId, courseId: course.id, credits: 3 },
    })
    offeredIds.push(offered.id)
    const section = await prisma.courseSection.create({
      data: {
        offeredCourseId: offered.id,
        trainingSystemId: (
          await prisma.trainingSystem.findUniqueOrThrow({ where: { code: 'CQUI' } })
        ).id,
        code: `${course.code}.P1`,
        capacity: 10,
      },
    })
    sectionIds.push(section.id)
    await prisma.takenCourse.create({
      data: {
        studentId: debt.student.id,
        courseId: course.id,
        termId: prevTermId,
        courseScore: '3.0',
      },
    })
    const slot = await prisma.registrationSlot.create({
      data: {
        termId: mainTermId,
        name: 'Khoá 19',
        startAt: vn('2026-09-01', '08:00'),
        endAt: vn('2026-09-05', '17:00'),
        cohorts: {
          create: {
            cohortId: (await prisma.cohort.findUniqueOrThrow({ where: { code: 'K19' } })).id,
          },
        },
      },
    })
    slotIds.push(slot.id)
    await redis.del(`dkhp:rate:registration:${debt.user.id}`)
    const snapshot = await readDraftCatalog(prisma)
    await prisma.termCourseCatalog.createMany({
      data: created.map((termId) => ({ termId, snapshot })),
    })
  })

  afterAll(async () => {
    await prisma.feeSchedule.deleteMany({ where: { id: { in: feeScheduleIds } } })
    // The seeded append-only trigger blocks DELETE; lift it only for these fixture terms.
    await prisma.$executeRawUnsafe(
      'ALTER TABLE ledger_entry DISABLE TRIGGER ledger_entry_append_only',
    )
    try {
      await prisma.$executeRawUnsafe(
        `UPDATE ledger_entry SET related_entry_id = NULL WHERE term_id IN (${termIds.join(',')}) OR student_id IN (${studentIds.join(',')})`,
      )
      await prisma.ledgerEntry.deleteMany({
        where: { OR: [{ termId: { in: termIds } }, { studentId: { in: studentIds } }] },
      })
    } finally {
      await prisma.$executeRawUnsafe(
        'ALTER TABLE ledger_entry ENABLE TRIGGER ledger_entry_append_only',
      )
    }
    await prisma.enrollment.deleteMany({ where: { sectionId: { in: sectionIds } } })
    await prisma.registrationForm.deleteMany({ where: { studentId: { in: studentIds } } })
    await prisma.takenCourse.deleteMany({ where: { studentId: { in: studentIds } } })
    await prisma.registrationSlotCohort.deleteMany({
      where: { registrationSlotId: { in: slotIds } },
    })
    await prisma.registrationSlot.deleteMany({ where: { id: { in: slotIds } } })
    await prisma.courseSection.deleteMany({ where: { id: { in: sectionIds } } })
    await prisma.offeredCourse.deleteMany({ where: { id: { in: offeredIds } } })
    await prisma.course.deleteMany({ where: { id: { in: courseIds } } })
    await prisma.student.deleteMany({ where: { id: { in: studentIds } } })
    await prisma.user.deleteMany({ where: { id: { in: userIds } } })
    for (const termId of termIds)
      await prisma.term.delete({ where: { id: termId } }).catch(() => undefined)
    for (const year of academicYearIds)
      await prisma.academicYear.delete({ where: { id: year } }).catch(() => undefined)
    for (const open of parked)
      await prisma.term
        .update({ where: { id: open.id }, data: { phase: open.phase } })
        .catch(() => undefined)
    await redis.quit()
    await idempotency.onModuleDestroy()
    await prisma.onModuleDestroy()
  })

  it('requires a lock, tolerates a missing rate and bills once at the end of adjustment', async () => {
    clock.set(vn('2026-09-03', '10:00'))
    expect((await service.advance({ termId: blockedTermId })).transitions).toHaveLength(0)
    const finance = new FinanceService(prisma)
    const actor = {
      actorId: (await prisma.user.findUniqueOrThrow({ where: { username: 'tv.lan' } })).id,
    }
    const missingStudent = await prisma.student.findUniqueOrThrow({
      where: { studentCode: '25520001' },
    })
    const pair = {
      cohortId: missingStudent.cohortId,
      trainingSystemId: missingStudent.trainingSystemId,
    }
    const partial = await finance.saveFeeSchedule(
      { ...pair, theoryCreditRate: 27000, practiceCreditRate: null },
      undefined,
      actor,
    )
    feeScheduleIds.push(partial.id)
    await finance.lockFees(mainTermId, actor)
    expect(
      await finance.lockFees(mainTermId, actor).catch((error: unknown) => error),
    ).toBeInstanceOf(HttpException)
    expect((await service.advance({ termId: mainTermId })).transitions[0]?.to).toBe('REGISTRATION')
    const debt = await prisma.student.findUniqueOrThrow({ where: { studentCode: `90${suffix}02` } })
    const carry = await prisma.student.findUniqueOrThrow({
      where: { studentCode: `90${suffix}01` },
    })
    expect((await tuition.bm7(prisma, carry.id, mainTermId)).outstandingAmount).toBe(-500000)
    const register = () =>
      registration.register(debt.userId, key(), { sectionIds: [sectionIds[0]!] })
    const first = (await register()).results[0]!
    expect(first.attemptType).toBe(AttemptType.RETAKE)
    await registration.cancel(debt.userId, key(), first.enrollmentId!)
    expect(
      (await tuition.overview(debt.userId, `${START_YEAR}2`)).selected?.preview?.grossAmount,
    ).toBe(0)
    expect((await register()).results[0]?.ok).toBe(true)
    const pending = await makeStudent(`90${suffix}03`, 'Chờ giá')
    await prisma.student.update({ where: { id: pending.student.id }, data: pair })
    await prisma.registrationSlotCohort.create({
      data: { registrationSlotId: slotIds[0]!, cohortId: pair.cohortId },
    })
    const extra = await prisma.courseSection.create({
      data: {
        offeredCourseId: offeredIds[0]!,
        trainingSystemId: pair.trainingSystemId,
        code: `ZZ${suffix}.P2`,
        capacity: 10,
      },
    })
    sectionIds.push(extra.id)
    const result = await registration.register(pending.user.id, key(), { sectionIds: [extra.id] })
    expect(result.results[0]?.ok).toBe(true)
    expect((await tuition.overview(pending.user.id, `${START_YEAR}2`)).selected?.pending).toBe(true)
    clock.set(vn('2026-09-21'))
    await service.advance({ termId: mainTermId })
    expect(
      (await tuition.overview(debt.userId, `${START_YEAR}2`)).selected?.preview?.netAmount,
    ).toBe(16200)
    expect(
      await prisma.ledgerEntry.count({ where: { termId: mainTermId, direction: 'DEBIT' } }),
    ).toBe(0)
    clock.set(vn('2026-09-26'))
    await service.advance({ termId: mainTermId })
    await service.advance({ termId: mainTermId })
    const term = await prisma.term.findUniqueOrThrow({ where: { id: mainTermId } })
    expect(await paymentReady(prisma, term, debt.id)).toBe(true)
    expect(await paymentReady(prisma, term, pending.student.id)).toBe(false)
    expect((await tuition.bm7(prisma, pending.student.id, term.id)).grossAmount).toBe(0)
    expect(await tuition.bm7(prisma, debt.id, term.id)).toMatchObject({
      grossAmount: 81000,
      discountAmount: 64800,
      netAmount: 16200,
    })
    await finance.saveFeeSchedule(
      { ...pair, theoryCreditRate: 27000, practiceCreditRate: 37000 },
      partial.id,
      actor,
    )
    await finance.lockFees(term.id, actor)
    expect(await paymentReady(prisma, term, pending.student.id)).toBe(true)
    expect((await tuition.bm7(prisma, pending.student.id, term.id)).grossAmount).toBe(81000)
    await finance.saveFeeSchedule(
      { ...pair, theoryCreditRate: 31000, practiceCreditRate: 40000 },
      partial.id,
      actor,
    )
    expect(await finance.lockFees(term.id, actor).catch((error: unknown) => error)).toBeInstanceOf(
      HttpException,
    )
    expect((await tuition.bm7(prisma, pending.student.id, term.id)).grossAmount).toBe(81000)
    await finance.lockFees(summerTermId, actor)
    clock.set(vn('2026-10-02'))
    await service.advance({ termId: summerTermId })
    const summerOffer = await prisma.offeredCourse.create({
      data: { termId: summerTermId, courseId: courseIds[0]!, credits: 3 },
    })
    offeredIds.push(summerOffer.id)
    const summerSection = await prisma.courseSection.create({
      data: {
        offeredCourseId: summerOffer.id,
        trainingSystemId: pair.trainingSystemId,
        capacity: 10,
        code: `ZZ${suffix}.H1`,
      },
    })
    sectionIds.push(summerSection.id)
    await prisma.registrationForm.create({
      data: {
        termId: summerTermId,
        studentId: pending.student.id,
        enrollments: {
          create: {
            courseId: courseIds[0]!,
            sectionId: summerSection.id,
            credits: 3,
            creditRate: 31000n,
            attemptType: 'IMPROVEMENT',
          },
        },
      },
    })
    await finance.saveFeeSchedule(
      { ...pair, theoryCreditRate: 42000, practiceCreditRate: 43000 },
      partial.id,
      actor,
    )
    clock.set(vn('2026-10-26'))
    await service.advance({ termId: summerTermId })
    expect((await tuition.bm7(prisma, pending.student.id, summerTermId)).grossAmount).toBe(93000)
    expect(
      (await prisma.termFee.findFirstOrThrow({ where: { termId: summerTermId, ...pair } }))
        .theoryCreditRate,
    ).toBe(31000n)
    expect(
      await prisma.auditLog.count({
        where: { entityType: 'TermFee', entityId: String(mainTermId), action: 'TERM_FEES_LOCK' },
      }),
    ).toBeGreaterThan(0)
  })

  it('keeps the credit of an unpriced term until it is billed, then carries the rest', async () => {
    const finance = new FinanceService(prisma)
    const actor = {
      actorId: (await prisma.user.findUniqueOrThrow({ where: { username: 'tv.lan' } })).id,
    }
    const pair = {
      cohortId: (await prisma.cohort.findUniqueOrThrow({ where: { code: 'K18' } })).id,
      trainingSystemId: (await prisma.trainingSystem.findUniqueOrThrow({ where: { code: 'CLC' } }))
        .id,
    }
    const { student } = await makeStudent(`90${suffix}04`, 'Dư tiền, chờ giá')
    await prisma.student.update({ where: { id: student.id }, data: pair })
    await prisma.ledgerEntry.create({
      data: {
        studentId: student.id,
        termId: mainTermId,
        type: LedgerEntryType.BALANCE_CARRY_IN,
        direction: LedgerDirection.CREDIT,
        amount: 100_000n,
      },
    })
    await prisma.registrationForm.create({
      data: {
        termId: mainTermId,
        studentId: student.id,
        finalizedAt: vn('2026-09-26'),
        billingCohortId: pair.cohortId,
        billingSystemId: pair.trainingSystemId,
        billingDiscountRate: 0,
        enrollments: {
          create: {
            courseId: courseIds[0]!,
            sectionId: sectionIds[0]!,
            credits: 3,
            creditRate: 0n,
            attemptType: AttemptType.FIRST,
            status: 'FINALIZED',
            finalizedAt: vn('2026-09-26'),
          },
        },
      },
    })
    const due = async (termId: number) =>
      (await tuition.bm7(prisma, student.id, termId)).outstandingAmount
    const summer = await prisma.term.findUniqueOrThrow({ where: { id: summerTermId } })

    await prisma.$transaction((tx) => hook.onEnterRegistration(tx, summer))
    expect(await due(mainTermId)).toBe(-100_000)
    expect(await due(summerTermId)).toBe(0)

    // The live course changes after the term locked its catalog; the bill keeps the locked type.
    await prisma.course.update({
      where: { id: courseIds[0]! },
      data: { type: 'PRACTICE', totalPeriods: 90 },
    })
    const schedule = await finance.saveFeeSchedule(
      { ...pair, theoryCreditRate: 27000, practiceCreditRate: 37000 },
      undefined,
      actor,
    )
    feeScheduleIds.push(schedule.id)
    await finance.lockFees(mainTermId, actor)
    // 3 theory credits x 27.000 = 81.000 out of the 100.000 credit.
    expect(await due(mainTermId)).toBe(0)
    // The rest ends in the newest opened term (a seeded one here) and nothing is lost on the way.
    expect(await due(summerTermId)).toBe(0)
    const newest = await prisma.term.findFirstOrThrow({
      where: { phase: { not: 'PREPARATION' } },
      orderBy: { registrationStartAt: 'desc' },
    })
    expect(await due(newest.id)).toBe(-19_000)
  })
})
