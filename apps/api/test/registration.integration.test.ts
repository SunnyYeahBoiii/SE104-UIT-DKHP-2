import 'reflect-metadata'

process.env.REGISTRATION_REDIS_URL = 'redis://localhost:6379/14'

import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { Test } from '@nestjs/testing'
import Redis from 'ioredis'
import type { INestApplication } from '@nestjs/common'
import type { AddressInfo } from 'node:net'

import { AppModule } from '../src/app.module'
import { RegistrationClock, RegistrationService } from '../src/registration/registration.service'
import { RegistrationIdempotency } from '../src/registration/idempotency'
import { PrismaService } from '../src/prisma/prisma.service'
import { DEMO_NOW } from '../prisma/seed/scenarios'
import { ReceivingAccountService } from '../src/finance/receiving-account.service'
import { TuitionService } from '../src/tuition/tuition.service'
import { addCoursesToFixtureSnapshot } from './fixtures/course-catalog'
import { clearRegistrationRateLimits } from './fixtures/rate-limit'

const PASSWORD = 'Dkhp@2026'
const scenarios = [
  'batch',
  'first',
  'replay',
  'schedule',
  'overCap',
  'creditRace',
  'clashRace',
] as const
const suffix = randomUUID().slice(0, 6)
const codeBase = 40000000 + (parseInt(suffix, 16) % 1000000)

class FakeClock extends RegistrationClock {
  override now(): Date {
    return DEMO_NOW
  }
}

/** 06/01/2027 18:00: the K19 slot has closed and the K20 slot opens the next morning. */
class BetweenSlotsClock extends RegistrationClock {
  override now(): Date {
    return new Date('2027-01-06T11:00:00.000Z')
  }
}

type FixtureSection = { id: number; code: string }

type Failure = { response?: { code?: string; message?: string } }
const failureOf = async (promise: Promise<unknown>): Promise<Failure> => {
  try {
    await promise
  } catch (error) {
    const response = (error as Failure).response
    if (response) return { response }
  }
  throw new Error('Expected the command to be rejected')
}

const vn = (date: string, time: string) => new Date(`${date}T${time}:00+07:00`)

describe('registration (integration: Postgres dkhp_w46 + Redis 14, demo clock 06/01/2027 10:00)', () => {
  let prisma: PrismaService
  let service: RegistrationService
  let betweenSlots: RegistrationService
  let idempotency: RegistrationIdempotency
  let redis: Redis
  let termId: number
  let restoreSnapshot: (() => Promise<unknown>) | undefined
  let cquiId: number
  let k19Id: number
  let raceSectionId: number
  let batchSectionId: number
  let reservedSectionId: number
  let k19AdmissionYear: number
  let testCourseId: number
  let offeredId: number
  let mainUser: number
  let clcUser: number
  let k20User: number
  let k18User: number
  let clashA: FixtureSection
  let clashB: FixtureSection
  let clashC: FixtureSection
  let clashD: FixtureSection
  let creditX: FixtureSection
  let creditY: FixtureSection
  let clashRaceP: FixtureSection
  let clashRaceQ: FixtureSection
  let overCreditSectionId: number
  const extraCourseIds: number[] = []
  const extraOfferedIds: number[] = []
  const extraSectionIds: number[] = []
  const raceUsers: number[] = []
  const fixture = {} as Record<(typeof scenarios)[number], { id: number; userId: number }>
  const createdUserIds: number[] = []
  const createdStudentIds: number[] = []
  let keySequence = 0
  const key = () => `it-${suffix}-${++keySequence}`
  const section = (term: number, code: string) =>
    prisma.courseSection.findFirstOrThrow({ where: { code, offeredCourse: { termId: term } } })

  beforeAll(async () => {
    prisma = new PrismaService()
    await prisma.onModuleInit()
    idempotency = new RegistrationIdempotency()
    await clearRegistrationRateLimits()
    redis = new Redis('redis://localhost:6379/14', { maxRetriesPerRequest: 1 })
    const tuition = new TuitionService(prisma, new ReceivingAccountService())
    service = new RegistrationService(prisma, new FakeClock(), idempotency, tuition)
    betweenSlots = new RegistrationService(prisma, new BetweenSlotsClock(), idempotency, tuition)
    termId = (await prisma.term.findUniqueOrThrow({ where: { termCode: '20262' } })).id
    cquiId = (await prisma.trainingSystem.findUniqueOrThrow({ where: { code: 'CQUI' } })).id
    const k19 = await prisma.cohort.findUniqueOrThrow({ where: { code: 'K19' } })
    k19Id = k19.id
    k19AdmissionYear = k19.admissionYear

    const course = await prisma.course.create({
      data: {
        code: `ZZ${suffix}`,
        name: 'Môn thử nghiệm đăng ký',
        type: 'THEORY',
        totalPeriods: 45,
        credits: 3,
      },
    })
    testCourseId = course.id
    const offered = await prisma.offeredCourse.create({
      data: { termId, courseId: course.id, credits: 3 },
    })
    offeredId = offered.id
    raceSectionId = (
      await prisma.courseSection.create({
        data: {
          offeredCourseId: offered.id,
          trainingSystemId: cquiId,
          code: `${course.code}.R`,
          capacity: 50,
        },
      })
    ).id
    batchSectionId = (
      await prisma.courseSection.create({
        data: {
          offeredCourseId: offered.id,
          trainingSystemId: cquiId,
          code: `${course.code}.B`,
          capacity: 5,
        },
      })
    ).id
    reservedSectionId = (
      await prisma.courseSection.create({
        data: {
          offeredCourseId: offered.id,
          trainingSystemId: cquiId,
          code: `${course.code}.K`,
          capacity: 3,
          reservedAdmissionYear: k19AdmissionYear,
        },
      })
    ).id

    type MeetingSeed = {
      dayOfWeek: number
      startSlot: number
      endSlot: number
      room: string
      weeks: number
    }
    const weekly = (dayOfWeek: number, startSlot: number, endSlot: number, weeks?: number[]) => ({
      dayOfWeek,
      startSlot,
      endSlot,
      room: 'TEST',
      weeks: weeks ? weeks.reduce((mask, week) => mask | (1 << (week - 1)), 0) : 0b111111111111111,
    })
    // One course per section: DK-04 (same course) must not mask DK-07/DK-08.
    const addSection = async (
      courseCode: string,
      credits: number,
      meetings: MeetingSeed[] = [],
    ): Promise<FixtureSection> => {
      const created = await prisma.course.create({
        data: {
          code: courseCode,
          name: `Môn thử nghiệm ${courseCode}`,
          type: 'THEORY',
          totalPeriods: credits * 15,
          credits,
        },
      })
      extraCourseIds.push(created.id)
      const offering = await prisma.offeredCourse.create({
        data: { termId, courseId: created.id, credits },
      })
      extraOfferedIds.push(offering.id)
      const row = await prisma.courseSection.create({
        data: {
          offeredCourseId: offering.id,
          trainingSystemId: cquiId,
          code: `${courseCode}.1`,
          capacity: 50,
          meetings: { create: meetings },
        },
      })
      extraSectionIds.push(row.id)
      return { id: row.id, code: row.code }
    }
    clashA = await addSection('CLA', 3, [weekly(2, 1, 3, [1, 3, 5])])
    clashB = await addSection('CLB', 3, [weekly(2, 2, 4, [3, 7])])
    clashC = await addSection('CLC', 3, [weekly(2, 1, 3, [2, 4, 6])])
    clashD = await addSection('CLD', 3)
    const overCredit = await addSection('CRH', 25, [weekly(5, 1, 3)])
    creditX = await addSection('RCX', 13, [weekly(6, 1, 3)])
    creditY = await addSection('RCY', 13, [weekly(7, 1, 3)])
    clashRaceP = await addSection('CCP', 3, [weekly(4, 1, 3)])
    clashRaceQ = await addSection('CCQ', 3, [weekly(4, 1, 3)])
    overCreditSectionId = overCredit.id
    restoreSnapshot = await addCoursesToFixtureSnapshot(prisma, termId, [
      testCourseId,
      ...extraCourseIds,
    ])

    const mains = ['24520001', '24520014', '25520010', '23520003']
    for (const studentCode of mains) {
      const student = await prisma.student.findUniqueOrThrow({ where: { studentCode } })
      if (studentCode === '24520001') mainUser = student.userId
      if (studentCode === '24520014') clcUser = student.userId
      if (studentCode === '25520010') k20User = student.userId
      if (studentCode === '23520003') k18User = student.userId
    }
    for (const userId of [mainUser, clcUser, k20User, k18User])
      await redis.del(`dkhp:rate:registration:${userId}`)

    const users = await prisma.user.createManyAndReturn({
      data: Array.from({ length: scenarios.length + 200 }, (_, index) => ({
        username: `w${suffix}${index}`,
        passwordHash: 'not-used',
        fullName: `Thí sinh ${index}`,
        roles: ['STUDENT'],
        mustChangePassword: false,
      })),
    })
    const students = await prisma.student.createManyAndReturn({
      data: users.map((user, index) => ({
        userId: user.id,
        studentCode: String(codeBase + index),
        fullName: user.fullName,
        cohortId: k19Id,
        trainingSystemId: cquiId,
      })),
    })
    // Keep all other scenarios independent of which 50 students win the seat race.
    for (const [index, scenario] of scenarios.entries()) fixture[scenario] = students[index]!
    raceUsers.push(...students.slice(scenarios.length).map((student) => student.userId))
    createdUserIds.push(...users.map((user) => user.id))
    createdStudentIds.push(...students.map((student) => student.id))
    await prisma.takenCourse.create({
      data: {
        studentId: fixture.batch.id,
        courseScore: 8,
        termId: (await prisma.term.findUniqueOrThrow({ where: { termCode: '20251' } })).id,
        courseId: (await prisma.course.findUniqueOrThrow({ where: { code: 'IT003' } })).id,
      },
    })
  })

  afterAll(async () => {
    await restoreSnapshot?.()
    const sectionIds = [raceSectionId, batchSectionId, reservedSectionId, ...extraSectionIds]
    await prisma.enrollment.deleteMany({ where: { sectionId: { in: sectionIds } } })
    await prisma.registrationForm.deleteMany({ where: { studentId: { in: createdStudentIds } } })
    await prisma.courseSection.deleteMany({ where: { id: { in: sectionIds } } })
    await prisma.offeredCourse.deleteMany({ where: { id: { in: extraOfferedIds } } })
    await prisma.offeredCourse.delete({ where: { id: offeredId } })
    await prisma.course.deleteMany({ where: { id: { in: extraCourseIds } } })
    await prisma.course.delete({ where: { id: testCourseId } })
    await prisma.takenCourse.deleteMany({ where: { studentId: { in: createdStudentIds } } })
    await prisma.student.deleteMany({ where: { id: { in: createdStudentIds } } })
    await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } })
    await redis.quit()
    await idempotency.onModuleDestroy()
    await prisma.onModuleDestroy()
  })

  it('DK-02: outside the cohort slot the list is still readable with a countdown, but a write is refused', async () => {
    const view = await betweenSlots.overview(k20User, {})
    expect(view.sections.length).toBeGreaterThan(0)
    expect(view.permission.state).toBe('BEFORE_SLOT')
    expect(view.permission.countdownTo).toBe(vn('2027-01-07', '08:00').toISOString())
    const denied = await betweenSlots.register(k20User, key(), { sectionIds: [batchSectionId] })
    expect(denied.results[0]?.code).toBe('DK-02')
    expect(denied.results[0]?.exit).toBeTruthy()
    const pastSlot = await betweenSlots.overview(k18User, {})
    expect(pastSlot.permission.state).toBe('OUTSIDE_SLOT')
    expect(pastSlot.sections.length).toBeGreaterThan(0)
    const k19 = await service.overview(mainUser, {})
    expect(k19.permission.state).toBe('OPEN')
    expect(k19.permission.message).toContain('17:00')
  })

  it('DK-19/catalogue: only the student system is listed and every filter narrows the list', async () => {
    const all = await service.overview(mainUser, {})
    expect(all.student.trainingSystemCode).toBe('CQUI')
    expect(all.sections.some((item) => ['SE104.P23', 'SE104.P23.1'].includes(item.code))).toBe(
      false,
    )

    const q = await service.overview(mainUser, { q: `ZZ${suffix}` })
    expect(q.sections.length).toBe(3)
    expect(q.sections.every((item) => item.courseCode === `ZZ${suffix}`)).toBe(true)

    const available = await service.overview(mainUser, { available: true })
    expect(available.sections.some((item) => item.code === 'CS106.P21')).toBe(false)

    const day = await service.overview(mainUser, { day: 2 })
    expect(day.sections.some((item) => item.code === 'SE104.P21')).toBe(true)
    expect(day.sections.every((item) => item.days.includes(2))).toBe(true)

    const practice = await service.overview(mainUser, { courseType: 'PRACTICE' })
    expect(practice.sections.length).toBeGreaterThan(0)
    expect(practice.sections.every((item) => item.courseType === 'PRACTICE')).toBe(true)

    const reserved = await service.overview(mainUser, { reserved: true })
    expect(reserved.sections.map((item) => item.id)).toEqual([reservedSectionId])
  })

  it('DK-03/DK-19/DK-04/DK-09: each class returns its first failing rule with a way out', async () => {
    const previousTerm = await prisma.term.findUniqueOrThrow({ where: { termCode: '20261' } })
    const otherTerm = await section(previousTerm.id, 'SE104.P11')
    const otherSystem = await section(termId, 'SE104.P23')
    const duplicate = await section(termId, 'SE104.P21.2')
    const full = await section(termId, 'CS106.P21')
    const practice = await section(termId, 'CS106.P21.1')

    const results = await service.register(mainUser, key(), {
      sectionIds: [otherTerm.id, otherSystem.id, duplicate.id, full.id, practice.id],
    })
    const byCode = new Map(results.results.map((result) => [result.code, result]))
    expect(byCode.get('DK-03')?.exit).toBeTruthy()
    expect(byCode.get('DK-19')?.exit).toBe('Chọn lớp cùng hệ đào tạo')
    expect(byCode.get('DK-04')?.exit).toBe('Mở phiếu để huỷ dòng cũ')
    expect(byCode.get('DK-09')?.exit).toBe('Chọn lớp khác còn chỗ')
    for (const result of results.results) {
      expect(result.ok).toBe(false)
      expect(result.message?.length).toBeGreaterThan(20)
    }
    const clc = await service.register(clcUser, key(), { sectionIds: [full.id] })
    expect(clc.results[0]?.code).toBe('DK-19')
  })

  it('DK-01/DK-18: the form appears on the first success and failing siblings do not roll it back', async () => {
    const before = await prisma.registrationForm.count({
      where: { studentId: fixture.batch.id, termId },
    })
    expect(before).toBe(0)
    const full = await section(termId, 'CS106.P21')
    const practice = await section(termId, 'CS106.P21.1')
    const result = await service.register(fixture.batch.userId, key(), {
      sectionIds: [batchSectionId, full.id, practice.id],
    })
    expect(result.results.map((item) => item.code)).toEqual([undefined, 'DK-09', 'DK-11'])
    expect(result.form.rows).toHaveLength(1)
    expect(result.form.rows[0]?.sectionCode).toContain('.B')
    const enrollmentCount = await prisma.enrollment.count({
      where: { sectionId: batchSectionId, status: 'REGISTERED' },
    })
    expect(enrollmentCount).toBe(1)
  })

  it('NFR-04: replaying a key returns the same result; NFR-05 limits writes per student', async () => {
    const first = await service.register(fixture.first.userId, key(), {
      sectionIds: [batchSectionId],
    })
    const replayKey = key()
    const original = await service.register(fixture.replay.userId, replayKey, {
      sectionIds: [batchSectionId],
    })
    const replay = await service.register(fixture.replay.userId, replayKey, {
      sectionIds: [batchSectionId],
    })
    expect(replay).toEqual(original)
    expect(first.results[0]?.ok).toBe(true)

    await redis.del(`dkhp:rate:registration:${clcUser}`)
    for (let index = 0; index < 20; index++)
      await service.register(clcUser, key(), { sectionIds: [-1] })
    const limited = await failureOf(service.register(clcUser, key(), { sectionIds: [-1] }))
    expect(limited.response?.code).toBe('RATE_LIMITED')
  })

  it('DK-13/DK-14: cancel returns the seat, moves the row to Đã huỷ, and there is no change route', async () => {
    const row = await prisma.enrollment.findFirstOrThrow({
      where: {
        sectionId: batchSectionId,
        status: 'REGISTERED',
        form: { studentId: fixture.batch.id },
      },
    })
    const cancelKey = key()
    const cancelled = await service.cancel(fixture.batch.userId, cancelKey, row.id)
    expect(cancelled.status).toBe('CANCELLED')
    expect(await service.cancel(fixture.batch.userId, cancelKey, row.id)).toEqual(cancelled)
    expect(
      (await failureOf(service.cancel(fixture.batch.userId, key(), row.id))).response?.code,
    ).toBe('ENROLLMENT_NOT_ACTIVE')
    const view = await service.overview(fixture.batch.userId, {})
    expect(view.form.cancelled.some((item) => item.id === row.id)).toBe(true)
    expect(view.form.rows.some((item) => item.id === row.id)).toBe(false)
    const section = await prisma.courseSection.findUniqueOrThrow({ where: { id: batchSectionId } })
    expect(section.enrolledCount).toBe(
      await prisma.enrollment.count({
        where: { sectionId: batchSectionId, status: 'REGISTERED' },
      }),
    )
    const mainEnrollment = await prisma.enrollment.findFirstOrThrow({
      where: {
        form: {
          studentId: (await prisma.student.findUniqueOrThrow({ where: { userId: mainUser } })).id,
          termId,
        },
        status: 'REGISTERED',
      },
    })
    const outOfWindow = await failureOf(betweenSlots.cancel(mainUser, key(), mainEnrollment.id))
    expect(outOfWindow.response?.code).toBe('OUTSIDE_REGISTRATION_WINDOW')
  })

  it('NFR-03: 200 students fight for 50 seats and exactly 50 win', async () => {
    // Measure seat allocation independently of the production pool wait limit on slow CI runners.
    const raceDb = new PrismaService(10_000)
    const tuition = new TuitionService(raceDb, new ReceivingAccountService())
    const race = new RegistrationService(raceDb, new FakeClock(), idempotency, tuition)
    expect(raceUsers).toHaveLength(200)
    const attempts = await Promise.allSettled(
      raceUsers.map((userId, index) =>
        race.register(userId, `race-${suffix}-${index}`, { sectionIds: [raceSectionId] }),
      ),
    ).finally(() => raceDb.onModuleDestroy())
    // Drain all writes before cleanup, then surface the original error. Replays cache failures too.
    const outcomes = attempts.map((attempt) => {
      if (attempt.status === 'rejected') throw attempt.reason
      return attempt.value.results[0]
    })
    const winners = outcomes.filter((result) => result?.ok).length
    expect(winners).toBe(50)
    expect(outcomes.filter((result) => result?.code === 'DK-09')).toHaveLength(150)

    const rows = await prisma.enrollment.count({
      where: { sectionId: raceSectionId, status: 'REGISTERED' },
    })
    const section = await prisma.courseSection.findUniqueOrThrow({ where: { id: raceSectionId } })
    expect(rows).toBe(50)
    expect(section.enrolledCount).toBe(50)
    expect(winners).toBe(rows)
  }, 20_000)

  it('DK-07: clash names the other class with a way out; alternating and unscheduled classes pass', async () => {
    const user = fixture.schedule.userId
    const first = await service.register(user, key(), { sectionIds: [clashA.id] })
    expect(first.results[0]?.ok).toBe(true)
    const aCode = clashA.code

    const clashResult = await service.register(user, key(), { sectionIds: [clashB.id] })
    expect(clashResult.results[0]?.code).toBe('DK-07')
    expect(clashResult.results[0]?.message).toContain(aCode)
    expect(clashResult.results[0]?.exit).toBe(`Huỷ lớp ${aCode}`)

    expect((await service.register(user, key(), { sectionIds: [clashC.id] })).results[0]?.ok).toBe(
      true,
    )
    expect((await service.register(user, key(), { sectionIds: [clashD.id] })).results[0]?.ok).toBe(
      true,
    )
    const view = await service.overview(user, {})
    expect(view.sections.find((item) => item.id === clashB.id)?.clash?.withCode).toBe(aCode)
    expect(view.sections.find((item) => item.id === clashA.id)?.meetings[0]?.weeks).toBeGreaterThan(
      0,
    )
    const filtered = await service.overview(user, { noClash: true })
    expect(filtered.sections.some((item) => item.id === clashB.id)).toBe(false)
    expect(filtered.sections.some((item) => item.id === clashC.id)).toBe(true)
  })

  it('DK-08: a class above the term cap is refused with the remaining credits', async () => {
    const result = await service.register(fixture.overCap.userId, key(), {
      sectionIds: [overCreditSectionId],
    })
    expect(result.results[0]?.code).toBe('DK-08')
    expect(result.results[0]?.message).toContain('24 tín chỉ')
    expect(result.results[0]?.exit).toBe('Mở phiếu để huỷ bớt')
  })

  it('NFR-03: parallel requests from one student break neither the credit cap nor the clash rule', async () => {
    const creditUser = fixture.creditRace.userId
    const credits = await Promise.all([
      service.register(creditUser, key(), { sectionIds: [creditX.id] }),
      service.register(creditUser, key(), { sectionIds: [creditY.id] }),
    ])
    expect(
      credits.map((item) => item.results[0]?.code).filter((code) => code === undefined),
    ).toHaveLength(1)
    expect(credits.map((item) => item.results[0]?.code)).toContain('DK-08')
    const creditView = await service.overview(creditUser, {})
    expect(creditView.form.totalCredits).toBeLessThanOrEqual(creditView.form.maxCredits)

    const clashUser = fixture.clashRace.userId
    const clashes = await Promise.all([
      service.register(clashUser, key(), { sectionIds: [clashRaceP.id] }),
      service.register(clashUser, key(), { sectionIds: [clashRaceQ.id] }),
    ])
    expect(
      clashes.map((item) => item.results[0]?.code).filter((code) => code === undefined),
    ).toHaveLength(1)
    expect(clashes.map((item) => item.results[0]?.code)).toContain('DK-07')
    const rows = await prisma.enrollment.count({
      where: {
        form: { studentId: fixture.clashRace.id },
        sectionId: { in: [clashRaceP.id, clashRaceQ.id] },
      },
    })
    expect(rows).toBe(1)
  })

  it('QĐ05.3/B.4.3: the timetable API returns dated meetings and a separate unscheduled section', async () => {
    const preview = await service.timetable(fixture.schedule.userId, 'registering')
    expect(preview.term?.code).toBe('20262')
    expect(preview.term?.weekCount).toBeGreaterThanOrEqual(5)
    const a = preview.meetings.find((item) => item.sectionCode === clashA.code)
    expect(a?.dates).toHaveLength(3)
    expect(a?.dates[0]).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(a?.dates).not.toContain('2027-01-12')
    expect(preview.unscheduled.map((item) => item.sectionCode)).toContain(clashD.code)

    const inProgressUser = (
      await prisma.student.findUniqueOrThrow({ where: { studentCode: '24520003' } })
    ).userId
    const current = await service.timetable(inProgressUser, 'current')
    expect(current.term?.code).toBe('20261')
    expect(current.meetings.length).toBeGreaterThan(0)
  })

  it('HTTP: a student can read the page, must send an idempotency key, and cannot change a section', async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(RegistrationClock)
      .useValue(new FakeClock())
      .compile()
    const app: INestApplication = moduleRef.createNestApplication()
    app.setGlobalPrefix('api')
    await app.init()
    await app.listen(0)
    const port = (app.getHttpServer() as { address(): AddressInfo | null }).address()?.port
    const base = `http://127.0.0.1:${port}/api`
    try {
      const login = await fetch(`${base}/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username: '24520001', password: PASSWORD }),
      })
      expect(login.status).toBe(200)
      const cookie = (login.headers.get('set-cookie') ?? '').split(/,\s*/)[0]!.split(';')[0]!
      const view = await fetch(`${base}/registration`, { headers: { cookie } })
      expect(view.status).toBe(200)
      const body = (await view.json()) as { permission: { state: string }; sections: unknown[] }
      expect(body.permission.state).toBe('OPEN')
      expect(body.sections.length).toBeGreaterThan(0)

      const withoutKey = await fetch(`${base}/registration/requests`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({ sectionIds: [batchSectionId] }),
      })
      expect(withoutKey.status).toBe(400)
      expect(withoutKey.headers.get('content-type')).toContain('json')

      const change = await fetch(`${base}/registration/enrollments/1/change`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({ sectionId: raceSectionId }),
      })
      expect(change.status).toBe(404)
    } finally {
      await app.close()
    }
  })
})
