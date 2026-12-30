import 'reflect-metadata'

process.env.REGISTRATION_REDIS_URL = 'redis://localhost:6379/15'

import { randomUUID } from 'node:crypto'
import type { AddressInfo } from 'node:net'

import type { INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test'

import { DEMO, DEMO_NOW, DEV_PASSWORD } from '../prisma/seed/scenarios'
import { AppModule } from '../src/app.module'
import { PrismaService } from '../src/prisma/prisma.service'
import { RegistrationClock, RegistrationService } from '../src/registration/registration.service'
import { addCoursesToFixtureSnapshot } from './fixtures/course-catalog'
import { clearRegistrationRateLimits } from './fixtures/rate-limit'

const suffix = randomUUID().slice(0, 6)
const code = `ZK${suffix}`
const numberBase = 43000000 + (parseInt(suffix, 16) % 10000) * 100
const STUDENTS = 14

type Failure = { code: string; message: string; fieldErrors?: Record<string, string> }
type Underfilled = {
  window: { state: string }
  withoutMinimum: number
  clusters: { code: string; minEnrollment: number; students: number; sections: unknown[] }[]
}

class TestClock extends RegistrationClock {
  current = DEMO_NOW
  override now(): Date {
    return this.current
  }
}

describe('LHP-02/03/04: cancelling under-filled LT–TH clusters (integration: Postgres + Redis)', () => {
  const clock = new TestClock()
  let app: INestApplication
  let prisma: PrismaService
  let registration: RegistrationService
  let baseUrl: string
  let office: string
  let termId: number
  let duringRegistration: Date
  let windowOpens: Date
  let adjustmentStarts: Date
  let systemId: number
  let theoryOffered: number
  let practiceOffered: number
  let userIds: number[] = []
  let studentIds: number[] = []
  let nextStudent = 0
  let nextCluster = 0
  let sequence = 0
  let restoreSnapshot: (() => Promise<unknown>) | undefined

  const request = (method: string, path: string, cookie = office, body?: unknown) =>
    fetch(`${baseUrl}${path}`, {
      method,
      headers: { 'content-type': 'application/json', cookie },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
  const login = async (username: string) => {
    const response = await request('POST', '/auth/login', '', { username, password: DEV_PASSWORD })
    expect(response.status).toBe(200)
    return (response.headers.get('set-cookie') ?? '').split(';')[0]!
  }
  const cancel = (sectionId: number, reason: unknown = 'Không đủ sinh viên', cookie = office) =>
    request('POST', `/monitor/20262/sections/${sectionId}/cancel-cluster`, cookie, { reason })
  const listed = async () =>
    (await (await request('GET', '/monitor/20262/underfilled-clusters')).json()) as Underfilled
  const failure = async (response: Response) => (await response.json()) as Failure

  /** One LT with two TH groups; `ids` is [LT, TH.1, TH.2]. */
  async function cluster(minEnrollment: number | null) {
    const name = `${code}.C${++nextCluster}`
    const theory = await prisma.courseSection.create({
      data: {
        offeredCourseId: theoryOffered,
        trainingSystemId: systemId,
        code: name,
        capacity: 30,
        practiceMode: 'SCHEDULED',
        minEnrollment,
      },
    })
    const groups = await prisma.courseSection.createManyAndReturn({
      data: [1, 2].map((group) => ({
        offeredCourseId: practiceOffered,
        trainingSystemId: systemId,
        code: `${name}.${group}`,
        capacity: 15,
        parentSectionId: theory.id,
      })),
    })
    return { name, ids: [theory.id, groups[0]!.id, groups[1]!.id] as [number, number, number] }
  }

  /** Registers the next unused student through the real path, during the first registration. */
  async function enrol(theory: number, group: number) {
    const index = nextStudent++
    const before = clock.current
    clock.current = duringRegistration
    const response = await registration.register(userIds[index]!, `ck-${suffix}-${++sequence}`, {
      sectionIds: [theory, group],
    })
    clock.current = before
    expect(response.results.map((row) => row.ok)).toEqual([true, true])
    return { index, userId: userIds[index]!, studentId: studentIds[index]! }
  }

  const state = async (ids: number[]) => ({
    sections: (
      await prisma.courseSection.findMany({ where: { id: { in: ids } }, orderBy: { id: 'asc' } })
    ).map((row) => ({ seats: row.enrolledCount, closed: row.closedAt !== null })),
    active: await prisma.enrollment.count({
      where: { sectionId: { in: ids }, status: 'REGISTERED' },
    }),
    audits: await prisma.auditLog.count({
      where: { action: 'section.cancel_cluster', entityId: { in: ids.map(String) } },
    }),
  })

  beforeAll(async () => {
    await clearRegistrationRateLimits()
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(RegistrationClock)
      .useValue(clock)
      .compile()
    app = moduleRef.createNestApplication()
    app.setGlobalPrefix('api')
    await app.init()
    await app.listen(0)
    const address = (app.getHttpServer() as { address(): AddressInfo | null }).address()
    baseUrl = `http://127.0.0.1:${address!.port}/api`
    prisma = app.get(PrismaService)
    registration = app.get(RegistrationService)
    office = await login('pdt.hang')

    const term = await prisma.term.findUniqueOrThrow({ where: { termCode: '20262' } })
    termId = term.id
    duringRegistration = DEMO_NOW
    windowOpens = term.registrationEndAt
    adjustmentStarts = term.adjustmentStartAt
    clock.current = windowOpens
    systemId = (await prisma.trainingSystem.findUniqueOrThrow({ where: { code: 'CQUI' } })).id
    const cohortId = (await prisma.cohort.findUniqueOrThrow({ where: { code: 'K19' } })).id
    const users = await prisma.user.createManyAndReturn({
      data: Array.from({ length: STUDENTS }, (_, index) => ({
        username: `ck${suffix}${index}`,
        passwordHash: 'not-used',
        fullName: `Sinh viên huỷ cụm ${index}`,
        roles: ['STUDENT' as const],
        mustChangePassword: false,
      })),
    })
    userIds = users.map((user) => user.id)
    studentIds = (
      await prisma.student.createManyAndReturn({
        data: users.map((user, index) => ({
          userId: user.id,
          studentCode: String(numberBase + index),
          fullName: user.fullName,
          cohortId,
          trainingSystemId: systemId,
        })),
      })
    ).map((student) => student.id)
    const theory = await prisma.course.create({
      data: { code, name: 'LT huỷ cụm', type: 'THEORY', totalPeriods: 45, credits: 3 },
    })
    const practice = await prisma.course.create({
      data: {
        code: `${code}TH`,
        name: 'TH huỷ cụm',
        type: 'PRACTICE',
        totalPeriods: 30,
        credits: 1,
        companionTheoryCourseId: theory.id,
      },
    })
    theoryOffered = (
      await prisma.offeredCourse.create({ data: { termId, courseId: theory.id, credits: 3 } })
    ).id
    practiceOffered = (
      await prisma.offeredCourse.create({ data: { termId, courseId: practice.id, credits: 1 } })
    ).id
    restoreSnapshot = await addCoursesToFixtureSnapshot(prisma, termId, [theory.id, practice.id])
  })

  afterEach(() => {
    clock.current = windowOpens
  })

  afterAll(async () => {
    await restoreSnapshot?.()
    const students = { studentId: { in: studentIds } }
    await prisma.$executeRawUnsafe(
      'ALTER TABLE ledger_entry DISABLE TRIGGER ledger_entry_append_only',
    )
    try {
      await prisma.ledgerEntry.updateMany({ where: students, data: { relatedEntryId: null } })
      await prisma.ledgerEntry.deleteMany({ where: students })
    } finally {
      await prisma.$executeRawUnsafe(
        'ALTER TABLE ledger_entry ENABLE TRIGGER ledger_entry_append_only',
      )
    }
    const mine = { offeredCourseId: { in: [theoryOffered, practiceOffered] } }
    await prisma.enrollment.deleteMany({ where: { section: mine } })
    await prisma.registrationForm.deleteMany({ where: students })
    await prisma.courseSection.deleteMany({ where: { ...mine, parentSectionId: { not: null } } })
    await prisma.courseSection.deleteMany({ where: mine })
    await prisma.offeredCourse.deleteMany({
      where: { id: { in: [theoryOffered, practiceOffered] } },
    })
    await prisma.course.deleteMany({ where: { code: `${code}TH` } })
    await prisma.course.deleteMany({ where: { code } })
    await prisma.student.deleteMany({ where: { id: { in: studentIds } } })
    await prisma.user.deleteMany({ where: { id: { in: userIds } } })
    await app.close()
  })

  it('LHP-04: counts distinct students over the whole cluster, not enrollment rows', async () => {
    const short = await cluster(4)
    const enough = await cluster(3)
    const empty = await cluster(1)
    const unset = await cluster(null)
    for (const target of [short, enough]) {
      const [theory, first, second] = target.ids
      await enrol(theory, first)
      await enrol(theory, first)
      await enrol(theory, second)
    }
    const body = await listed()
    const mine = body.clusters.filter((row) => row.code.startsWith(code))
    // Six rows each, three students: below 4 but not below 3.
    expect(mine.map((row) => [row.code, row.students, row.minEnrollment])).toEqual([
      [short.name, 3, 4],
      [empty.name, 0, 1],
    ])
    expect(mine[0]!.sections).toEqual([
      { id: short.ids[0], code: short.name, capacity: 30, enrolledCount: 3 },
      { id: short.ids[1], code: `${short.name}.1`, capacity: 15, enrolledCount: 2 },
      { id: short.ids[2], code: `${short.name}.2`, capacity: 15, enrolledCount: 1 },
    ])
    expect(body.withoutMinimum).toBeGreaterThan(0)

    const full = await cancel(enough.ids[0])
    expect(full.status).toBe(409)
    expect((await failure(full)).code).toBe('CLUSTER_NOT_UNDERFILLED')
    const missing = await cancel(unset.ids[0])
    expect(missing.status).toBe(409)
    expect((await failure(missing)).code).toBe('MIN_ENROLLMENT_NOT_SET')
    expect((await state(enough.ids)).active).toBe(6)
  })

  it('LHP-02: opens at the end of registration and locks the moment ADJUSTMENT starts', async () => {
    const { ids, name } = await cluster(5)
    await enrol(ids[0], ids[1])
    const untouched = await state(ids)
    const at = async (moment: Date) => {
      clock.current = moment
      const body = await listed()
      return { state: body.window.state, listed: body.clusters.some((row) => row.code === name) }
    }
    for (const [moment, windowState] of [
      [new Date(windowOpens.getTime() - 1), 'NOT_YET'],
      [adjustmentStarts, 'CLOSED'],
    ] as const) {
      expect(await at(moment)).toEqual({ state: windowState, listed: false })
      const refused = await cancel(ids[0])
      expect(refused.status).toBe(409)
      expect((await failure(refused)).code).toBe('CLUSTER_CANCEL_CLOSED')
      expect(await state(ids)).toEqual(untouched)
    }
    expect(await at(windowOpens)).toEqual({ state: 'OPEN', listed: true })
    expect(await at(new Date(adjustmentStarts.getTime() - 1))).toEqual({
      state: 'OPEN',
      listed: true,
    })
    expect((await cancel(ids[0])).status).toBe(200)
  })

  it('only the academic office may list or cancel, and a reason is mandatory', async () => {
    const { ids } = await cluster(2)
    const untouched = await state(ids)
    const others = [await login(DEMO.student), await login('tv.lan')]
    for (const cookie of others) {
      const path = '/monitor/20262/underfilled-clusters'
      expect((await request('GET', path, cookie)).status).toBe(403)
      expect((await cancel(ids[0], 'Thử quyền', cookie)).status).toBe(403)
    }
    expect((await cancel(ids[0], 'Chưa đăng nhập', '')).status).toBe(401)
    for (const reason of [null, '   ', 42, 'x'.repeat(501)]) {
      const response = await cancel(ids[0], reason)
      expect(response.status).toBe(400)
      expect((await failure(response)).fieldErrors?.reason).toBeTruthy()
    }
    expect((await cancel(999_999_999)).status).toBe(404)
    expect(await state(ids)).toEqual(untouched)
  })

  it('LHP-03: a TH group cancels the whole cluster, frees seats, reverses tuition and keeps history', async () => {
    const doomed = await cluster(5)
    const other = await cluster(null)
    const first = await enrol(doomed.ids[0], doomed.ids[1])
    await enrol(doomed.ids[0], doomed.ids[2])
    const charged = await prisma.enrollment.findFirstOrThrow({
      where: { sectionId: doomed.ids[0], form: { studentId: first.studentId } },
    })
    // Only data from before ADR-0021 still carries a surcharge; closing must reverse it (HP-05).
    await prisma.ledgerEntry.create({
      data: {
        studentId: first.studentId,
        termId,
        type: 'SURCHARGE',
        direction: 'DEBIT',
        amount: 243_000n,
        enrollmentId: charged.id,
        description: 'Phụ thu thử nghiệm',
      },
    })

    const response = await cancel(doomed.ids[2], '  Chỉ có 2 sinh viên  ')
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({
      code: doomed.name,
      sectionCodes: [doomed.name, `${doomed.name}.1`, `${doomed.name}.2`],
      students: 2,
      cancelledEnrollments: 4,
      reason: 'Chỉ có 2 sinh viên',
    })
    expect(await state(doomed.ids)).toEqual({
      sections: Array.from({ length: 3 }, () => ({ seats: 0, closed: true })),
      active: 0,
      audits: 1,
    })

    // Nothing owed, and the ledger still shows both movements.
    const ledger = await prisma.ledgerEntry.findMany({ where: { enrollmentId: charged.id } })
    const net = ledger.reduce(
      (sum, row) => (row.direction === 'DEBIT' ? sum + row.amount : sum - row.amount),
      0n,
    )
    expect(ledger.some((row) => row.type === 'SURCHARGE_REVERSAL')).toBe(true)
    expect(net).toBe(0n)

    const rows = await prisma.enrollment.findMany({ where: { sectionId: { in: doomed.ids } } })
    expect(rows).toHaveLength(4)
    for (const row of rows) {
      expect(row.status).toBe('CANCELLED')
      expect(row.cancelledAt).toEqual(windowOpens)
      expect(row.cancellationReason).toBe('Lớp bị huỷ do không đủ sĩ số: Chỉ có 2 sinh viên')
    }
    const audit = await prisma.auditLog.findFirstOrThrow({
      where: { action: 'section.cancel_cluster', entityId: String(doomed.ids[0]) },
      include: { actor: true },
    })
    expect(audit.actor?.username).toBe('pdt.hang')
    expect(audit.payload).toMatchObject({
      termCode: '20262',
      reason: 'Chỉ có 2 sinh viên',
      minEnrollment: 5,
      students: 2,
      enrollmentIds: rows.map((row) => row.id).sort((a, b) => a - b),
    })
    const roster = (await (
      await request('GET', `/monitor/20262/roster/${doomed.name}?includeCancelled=true`)
    ).json()) as { rows: { status: string }[] }
    expect(roster.rows.map((row) => row.status)).toEqual(['CANCELLED', 'CANCELLED'])

    // The class is gone for students, and the same course can be taken in another cluster.
    clock.current = adjustmentStarts
    const page = await registration.register(first.userId, `ck-${suffix}-${++sequence}`, {
      sectionIds: [doomed.ids[0], doomed.ids[1]],
    })
    expect(page.results[0]).toMatchObject({ ok: false, code: 'DK-03' })
    expect((page.results[0] as { message: string }).message).toContain('đã được Phòng Đào tạo đóng')
    const moved = await registration.register(first.userId, `ck-${suffix}-${++sequence}`, {
      sectionIds: [other.ids[0], other.ids[1]],
    })
    expect(moved.results.map((row) => row.ok)).toEqual([true, true])

    const capacity = await request(
      'PATCH',
      `/monitor/20262/sections/${doomed.ids[0]}/capacity`,
      office,
      { capacity: 40 },
    )
    expect(capacity.status).toBe(409)
    expect((await failure(capacity)).code).toBe('SECTION_CLOSED')
  })

  it('ADR-0035: a group closed on its own earlier stays as it was when its cluster is cancelled', async () => {
    const { ids, name } = await cluster(5)
    await enrol(ids[0], ids[1])
    clock.current = duringRegistration
    const close = await request('POST', `/timetable/20262/sections/${ids[2]}/close`)
    expect(close.status).toBeLessThan(300)
    clock.current = windowOpens
    const row = (await listed()).clusters.find((item) => item.code === name)
    expect(row?.sections).toHaveLength(2)

    const response = await cancel(ids[0], 'Chỉ có 1 sinh viên')
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ sectionCodes: [name, `${name}.1`], students: 1 })
    const sections = await prisma.courseSection.findMany({
      where: { id: { in: ids } },
      orderBy: { id: 'asc' },
    })
    expect(sections.map((section) => [section.closedAt, section.cancellationReason])).toEqual([
      [windowOpens, 'Chỉ có 1 sinh viên'],
      [windowOpens, 'Chỉ có 1 sinh viên'],
      [duringRegistration, null],
    ])
  })

  it('rolls everything back when one enrollment cannot be cancelled', async () => {
    const { ids } = await cluster(5)
    await enrol(ids[0], ids[1])
    await enrol(ids[0], ids[2])
    // The second group lost its seat count: releasing it fails after the first pair was cancelled.
    await prisma.courseSection.update({ where: { id: ids[2] }, data: { enrolledCount: 0 } })
    const before = await state(ids)
    const response = await cancel(ids[0])
    expect(response.status).toBe(409)
    expect((await failure(response)).code).toBe('SEAT_RELEASE_FAILED')
    expect(await state(ids)).toEqual(before)
    expect(before).toMatchObject({ active: 4, audits: 0 })
  })

  it('two staff confirming at once cancel the cluster exactly once', async () => {
    const { ids } = await cluster(5)
    await enrol(ids[0], ids[1])
    await enrol(ids[0], ids[2])
    const responses = await Promise.all([cancel(ids[0]), cancel(ids[1])])
    expect(responses.map((response) => response.status).sort()).toEqual([200, 409])
    const loser = responses.find((response) => response.status === 409)!
    expect((await failure(loser)).code).toBe('CLUSTER_ALREADY_CANCELLED')
    expect(await state(ids)).toEqual({
      sections: Array.from({ length: 3 }, () => ({ seats: 0, closed: true })),
      active: 0,
      audits: 1,
    })
  })
})
