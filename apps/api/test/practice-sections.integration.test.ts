import 'reflect-metadata'

process.env.REGISTRATION_REDIS_URL = 'redis://localhost:6379/15'

import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import Redis from 'ioredis'

import type { Prisma } from '../src/generated/prisma/client'
import { AttemptType } from '../src/generated/prisma/enums'
import { Clock } from '../src/academics/clock'
import { ClusterCancellationService } from '../src/monitoring/cluster-cancellation.service'
import { MonitoringService } from '../src/monitoring/monitoring.service'
import { RegistrationIdempotency } from '../src/registration/idempotency'
import { RegistrationClock, RegistrationService } from '../src/registration/registration.service'
import { PrismaService } from '../src/prisma/prisma.service'
import { DEMO_NOW } from '../prisma/seed/scenarios'
import { ReceivingAccountService } from '../src/finance/receiving-account.service'
import { SectionsService } from '../src/timetable/sections.service'
import { TuitionService } from '../src/tuition/tuition.service'
import { addCoursesToFixtureSnapshot } from './fixtures/course-catalog'
import { clearRegistrationRateLimits } from './fixtures/rate-limit'

class FakeClock extends RegistrationClock {
  override now(): Date {
    return DEMO_NOW
  }
}

const suffix = randomUUID().slice(0, 6)
const code = `ZY${suffix}`
const numberBase = 42000000 + (parseInt(suffix, 16) % 10000) * 100
/** Users 0–9 belong to single-student cases; the next RACERS race for the pair in the last test. */
const RACERS = 40
/** Two students for the closing cases, then five who register while a class closes. */
const CLOSERS = 7

describe('practice sections and retake split (integration: Postgres dkhp_w47 + Redis 15)', () => {
  let prisma: PrismaService
  let service: RegistrationService
  let idempotency: RegistrationIdempotency
  let redis: Redis
  let termId: number
  let restoreSnapshot: (() => Promise<unknown>) | undefined
  let userIds: number[] = []
  let studentIds: number[] = []
  let fullParentId: number
  let fullChildId: number
  let fullChildId2: number
  let freeParentId: number
  let freeChildId: number
  let theoryCourseId: number
  let practiceCourseId: number
  let theoryOfferedId: number
  let practiceOfferedId: number
  let loneTheoryId: number
  let overlapPair: [number, number]
  let race: { theory: number; small: number; large: number }
  let seedSectionIds: number[] = []
  let keySequence = 0
  const key = () => `ps-${suffix}-${++keySequence}`
  const sectionId = async (sectionCode: string) =>
    (
      await prisma.courseSection.findFirstOrThrow({
        where: { code: sectionCode, offeredCourse: { termId } },
      })
    ).id
  const seats = async (id: number) =>
    (await prisma.courseSection.findUniqueOrThrow({ where: { id } })).enrolledCount

  beforeAll(async () => {
    prisma = new PrismaService()
    await prisma.onModuleInit()
    idempotency = new RegistrationIdempotency()
    await clearRegistrationRateLimits()
    redis = new Redis('redis://localhost:6379/15', { maxRetriesPerRequest: 1 })
    service = new RegistrationService(
      prisma,
      new FakeClock(),
      idempotency,
      new TuitionService(prisma, new ReceivingAccountService()),
    )
    termId = (await prisma.term.findUniqueOrThrow({ where: { termCode: '20262' } })).id
    const cqui = await prisma.trainingSystem.findUniqueOrThrow({ where: { code: 'CQUI' } })
    const k19 = await prisma.cohort.findUniqueOrThrow({ where: { code: 'K19' } })

    const users = await prisma.user.createManyAndReturn({
      data: Array.from({ length: 10 + RACERS + CLOSERS }, (_, index) => ({
        username: `ps${suffix}${index}`,
        passwordHash: 'not-used',
        fullName: `Sinh viên thử nghiệm ${index}`,
        roles: ['STUDENT'],
        mustChangePassword: false,
      })),
    })
    userIds = users.map((user) => user.id)
    const students = await prisma.student.createManyAndReturn({
      data: users.map((user, index) => ({
        userId: user.id,
        studentCode: String(numberBase + index),
        fullName: user.fullName,
        cohortId: k19.id,
        trainingSystemId: cqui.id,
      })),
    })
    studentIds = students.map((student) => student.id)

    const theory = await prisma.course.create({
      data: { code, name: 'LT thử nghiệm nhóm', type: 'THEORY', totalPeriods: 45, credits: 3 },
    })
    const practice = await prisma.course.create({
      data: {
        code: `${code}TH`,
        name: 'TH thử nghiệm nhóm',
        type: 'PRACTICE',
        totalPeriods: 30,
        credits: 1,
        companionTheoryCourseId: theory.id,
      },
    })
    theoryCourseId = theory.id
    practiceCourseId = practice.id
    restoreSnapshot = await addCoursesToFixtureSnapshot(prisma, termId, [
      theoryCourseId,
      practiceCourseId,
    ])
    theoryOfferedId = (
      await prisma.offeredCourse.create({ data: { termId, courseId: theory.id, credits: 3 } })
    ).id
    practiceOfferedId = (
      await prisma.offeredCourse.create({ data: { termId, courseId: practice.id, credits: 1 } })
    ).id
    fullParentId = (
      await prisma.courseSection.create({
        data: {
          offeredCourseId: theoryOfferedId,
          trainingSystemId: cqui.id,
          code: `${code}.P`,
          capacity: 1,
          practiceMode: 'SCHEDULED',
        },
      })
    ).id
    fullChildId = (
      await prisma.courseSection.create({
        data: {
          offeredCourseId: practiceOfferedId,
          trainingSystemId: cqui.id,
          code: `${code}.P.1`,
          capacity: 5,
          parentSectionId: fullParentId,
        },
      })
    ).id
    fullChildId2 = (
      await prisma.courseSection.create({
        data: {
          offeredCourseId: practiceOfferedId,
          trainingSystemId: cqui.id,
          code: `${code}.P.2`,
          capacity: 1,
          parentSectionId: fullParentId,
        },
      })
    ).id
    freeParentId = (
      await prisma.courseSection.create({
        data: {
          offeredCourseId: theoryOfferedId,
          trainingSystemId: cqui.id,
          code: `${code}.Q`,
          capacity: 5,
          practiceMode: 'SELF_SCHEDULED',
        },
      })
    ).id
    freeChildId = (
      await prisma.courseSection.create({
        data: {
          offeredCourseId: practiceOfferedId,
          trainingSystemId: cqui.id,
          code: `${code}.Q.1`,
          capacity: 5,
          parentSectionId: freeParentId,
        },
      })
    ).id

    const addSection = async (
      suffixCode: string,
      capacity: number,
      parentSectionId: number | null = null,
      meetings: Prisma.MeetingCreateWithoutSectionInput[] = [],
    ) =>
      (
        await prisma.courseSection.create({
          data: {
            offeredCourseId: parentSectionId === null ? theoryOfferedId : practiceOfferedId,
            trainingSystemId: cqui.id,
            code: `${code}.${suffixCode}`,
            capacity,
            parentSectionId,
            meetings: { create: meetings },
          },
        })
      ).id
    loneTheoryId = await addSection('L', 5)
    const monday = { dayOfWeek: 2, startSlot: 1, endSlot: 3, room: 'TEST', weeks: 0b1111 }
    const overlapTheory = await addSection('C', 5, null, [monday])
    overlapPair = [
      overlapTheory,
      await addSection('C.1', 5, overlapTheory, [{ ...monday, startSlot: 3, endSlot: 5 }]),
    ]
    const raceTheory = await addSection('R', 20)
    race = {
      theory: raceTheory,
      small: await addSection('R.1', 8, raceTheory),
      large: await addSection('R.2', 40, raceTheory),
    }

    const fillerForm = await prisma.registrationForm.create({
      data: { studentId: studentIds[4]!, termId },
    })
    await prisma.enrollment.createMany({
      data: [
        {
          formId: fillerForm.id,
          sectionId: fullParentId,
          courseId: theory.id,
          status: 'REGISTERED',
          attemptType: AttemptType.FIRST,
          credits: 3,
          creditRate: 27000n,
        },
        {
          formId: fillerForm.id,
          sectionId: fullChildId2,
          courseId: practice.id,
          status: 'REGISTERED',
          attemptType: AttemptType.FIRST,
          credits: 1,
          creditRate: 37000n,
        },
      ],
    })
    await prisma.$executeRaw`UPDATE course_section SET enrolled_count = 1 WHERE id IN (${fullParentId}, ${fullChildId2})`

    const past = await prisma.term.findUniqueOrThrow({ where: { termCode: '20251' } })
    const past2 = await prisma.term.findUniqueOrThrow({ where: { termCode: '20252' } })
    const it001 = await prisma.course.findUniqueOrThrow({ where: { code: 'IT001' } })
    const ph002 = await prisma.course.findUniqueOrThrow({ where: { code: 'PH002' } })
    const it013 = await prisma.course.findUniqueOrThrow({ where: { code: 'IT013' } })
    const it002 = await prisma.course.findUniqueOrThrow({ where: { code: 'IT002' } })
    const it002th = await prisma.course.findUniqueOrThrow({ where: { code: 'IT002TH' } })
    await prisma.takenCourse.createMany({
      data: [
        ...studentIds.map((studentId) => ({
          studentId,
          courseId: ph002.id,
          termId: past.id,
          courseScore: 8,
        })),
        ...[1, 2].map((i) => ({
          studentId: studentIds[i]!,
          courseId: it001.id,
          termId: past.id,
          courseScore: 8,
        })),
        { studentId: studentIds[1]!, courseId: it013.id, termId: past.id, courseScore: 8 },
        { studentId: studentIds[2]!, courseId: it002.id, termId: past.id, courseScore: 4 },
        { studentId: studentIds[2]!, courseId: it002th.id, termId: past2.id, courseScore: 8 },
      ],
    })
    seedSectionIds = await Promise.all([
      sectionId('IT003.P21'),
      sectionId('IT003.P21.1'),
      sectionId('IT002.P21'),
      sectionId('IT002.P21.1'),
      sectionId('CE119.P21.1'),
    ])
  })

  afterAll(async () => {
    await restoreSnapshot?.()
    const forms = await prisma.registrationForm.findMany({
      where: { studentId: { in: studentIds } },
      select: { id: true },
    })
    // #51 posts surcharges on register; the ledger is append-only (ADR-0004), so the fixture
    // cleanup lifts the trigger the same way the tuition suite does.
    if (studentIds.length > 0) {
      const ids = studentIds.join(',')
      await prisma.$executeRawUnsafe(
        'ALTER TABLE ledger_entry DISABLE TRIGGER ledger_entry_append_only',
      )
      try {
        await prisma.$executeRawUnsafe(
          `UPDATE ledger_entry SET related_entry_id = NULL WHERE student_id IN (${ids})`,
        )
        await prisma.ledgerEntry.deleteMany({ where: { studentId: { in: studentIds } } })
      } finally {
        await prisma.$executeRawUnsafe(
          'ALTER TABLE ledger_entry ENABLE TRIGGER ledger_entry_append_only',
        )
      }
    }
    await prisma.enrollment.deleteMany({
      where: { formId: { in: forms.map((form) => form.id) } },
    })
    await prisma.enrollment.deleteMany({
      where: { sectionId: { in: [fullParentId, fullChildId2] } },
    })
    await prisma.registrationForm.deleteMany({ where: { studentId: { in: studentIds } } })
    await prisma.takenCourse.deleteMany({ where: { studentId: { in: studentIds } } })
    const ownSections = { offeredCourseId: { in: [theoryOfferedId, practiceOfferedId] } }
    await prisma.meeting.deleteMany({ where: { section: ownSections } })
    await prisma.courseSection.deleteMany({ where: ownSections })
    await prisma.offeredCourse.deleteMany({
      where: { id: { in: [theoryOfferedId, practiceOfferedId] } },
    })
    await prisma.course.deleteMany({ where: { id: { in: [theoryCourseId, practiceCourseId] } } })
    await prisma.student.deleteMany({ where: { id: { in: studentIds } } })
    await prisma.user.deleteMany({ where: { id: { in: userIds } } })
    for (const id of seedSectionIds)
      await prisma.$executeRaw`
        UPDATE course_section SET enrolled_count =
          (SELECT count(*)::int FROM enrollment WHERE section_id = ${id} AND status <> 'CANCELLED')
        WHERE id = ${id}`
    await redis.quit()
    await idempotency.onModuleDestroy()
    await prisma.onModuleDestroy()
  })

  it('DK-11: LT alone is refused even when there is exactly one linked TH', async () => {
    const result = await service.register(userIds[0]!, key(), { sectionIds: [freeParentId] })
    expect(result.results[0]).toMatchObject({ sectionId: freeParentId, ok: false, code: 'DK-11' })
    expect(result.results[0]?.message).toContain('cần đúng một nhóm TH')
    expect(result.form.id).toBeNull()
    expect(await seats(freeParentId)).toBe(0)
    expect(await seats(freeChildId)).toBe(0)
  })

  it('DK-11: a TH cannot be paired with a different LT of the same course', async () => {
    const result = await service.register(userIds[0]!, key(), {
      sectionIds: [freeParentId, fullChildId],
    })
    expect(result.results).toMatchObject([
      { sectionId: freeParentId, ok: false, code: 'DK-11' },
      { sectionId: fullChildId, ok: false, code: 'DK-11' },
    ])
    expect(result.form.id).toBeNull()
    expect(await seats(freeParentId)).toBe(0)
    expect(await seats(fullChildId)).toBe(0)
  })

  it('DK-11: submitting two linked groups rejects the entire cluster before the seat rule', async () => {
    const sectionIds = [fullChildId, fullChildId2, fullParentId]
    const result = await service.register(userIds[0]!, key(), { sectionIds })
    expect(result.results).toMatchObject(
      sectionIds.map((sectionId) => ({ sectionId, ok: false, code: 'DK-11' })),
    )
    for (const row of result.results) expect(row.message).toContain('nhiều nhóm TH')
    expect(result.form.id).toBeNull()
    expect(await Promise.all(sectionIds.map(seats))).toEqual([0, 1, 1])
  })

  it('DK-11: a group without its parent in the request is refused before the full-seat rule', async () => {
    const result = await service.register(userIds[0]!, key(), { sectionIds: [fullChildId] })
    expect(result.results[0]?.code).toBe('DK-11')
    expect(result.results[0]?.exit).toBe('Chọn lớp LT và một nhóm TH cùng lượt')
    expect(result.form.rows).toHaveLength(0)

    const full = await service.register(userIds[0]!, key(), { sectionIds: [fullChildId2] })
    expect(full.results[0]?.code).toBe('DK-11')
    expect(await seats(fullChildId2)).toBe(1)
  })

  it('DK-11/DK-18: a failed theory parent makes its same-batch group fail with the parent reason', async () => {
    const result = await service.register(userIds[0]!, key(), {
      sectionIds: [fullChildId, fullParentId],
    })
    expect(result.results[0]?.code).toBe('DK-11')
    expect(result.results[0]?.message).toContain('Lớp LT cha không đăng ký được')
    expect(result.results[0]?.exit).toBe('Chọn lớp LT và một nhóm TH cùng lượt')
    expect(result.results[1]?.code).toBe('DK-09')
    expect(result.form.rows).toHaveLength(0)
    expect(await seats(fullChildId)).toBe(0)
  })

  it('DK-09/DK-11/DK-18: a full TH rolls back its LT but an independent section commits', async () => {
    const standalone = await sectionId('CE119.P21.1')
    const standaloneBefore = await seats(standalone)
    // Give the LT one spare seat while its chosen TH remains full from the filler form.
    const { capacity } = await prisma.courseSection.findUniqueOrThrow({
      where: { id: fullParentId },
      select: { capacity: true },
    })
    await prisma.courseSection.update({ where: { id: fullParentId }, data: { capacity: 2 } })
    try {
      expect(await Promise.all([fullParentId, fullChildId2].map(seats))).toEqual([1, 1])
      const result = await service.register(userIds[5]!, key(), {
        sectionIds: [fullParentId, fullChildId2, standalone],
      })
      expect(result.results).toMatchObject([
        { sectionId: fullParentId, ok: false, code: 'DK-11' },
        { sectionId: fullChildId2, ok: false, code: 'DK-09' },
        { sectionId: standalone, ok: true },
      ])
      expect(result.results[0]?.message).toContain(`${code}.P.2`)
      expect(result.form.rows.map((row) => row.sectionCode)).toEqual(['CE119.P21.1'])
      expect(
        await prisma.enrollment.findMany({
          where: { form: { studentId: studentIds[5]!, termId } },
          select: { sectionId: true, status: true },
        }),
      ).toEqual([{ sectionId: standalone, status: 'REGISTERED' }])
      expect(await Promise.all([fullParentId, fullChildId2, standalone].map(seats))).toEqual([
        1,
        1,
        standaloneBefore + 1,
      ])
    } finally {
      await prisma.courseSection.update({ where: { id: fullParentId }, data: { capacity } })
    }
  })

  it('DK-11/DK-18: the same-batch group succeeds child-first and takes one seat per row', async () => {
    const result = await service.register(userIds[0]!, key(), {
      sectionIds: [freeChildId, freeParentId],
    })
    expect(result.results.map((item) => item.ok)).toEqual([true, true])
    expect(result.form.rows.map((row) => row.sectionCode)).toEqual([`${code}.Q`, `${code}.Q.1`])
    expect(await seats(freeParentId)).toBe(1)
    expect(await seats(freeChildId)).toBe(1)
  })

  it('DK-14/DK-11: cancelling the group cancels its parent and returns both seats', async () => {
    const form = await prisma.registrationForm.findUniqueOrThrow({
      where: { studentId_termId: { studentId: studentIds[0]!, termId } },
    })
    const child = await prisma.enrollment.findFirstOrThrow({
      where: { formId: form.id, sectionId: freeChildId, status: 'REGISTERED' },
    })
    const result = await service.cancel(userIds[0]!, key(), child.id)
    expect(result.cancelledEnrollments).toHaveLength(2)
    expect(result.cancelledEnrollments.map((row) => row.sectionCode).sort()).toEqual(
      [`${code}.Q`, `${code}.Q.1`].sort(),
    )
    const view = await service.overview(userIds[0]!, {})
    expect(view.form.rows).toHaveLength(0)
    expect(view.form.cancelled).toHaveLength(2)
    expect(await seats(freeParentId)).toBe(0)
    expect(await seats(freeChildId)).toBe(0)
  })

  it('DK-11/DK-14: cancelling the parent cancels its group in the same transaction', async () => {
    const registered = await service.register(userIds[3]!, key(), {
      sectionIds: [freeParentId, freeChildId],
    })
    expect(registered.results.every((item) => item.ok)).toBe(true)
    const parent = await prisma.enrollment.findFirstOrThrow({
      where: { sectionId: freeParentId, status: 'REGISTERED', form: { studentId: studentIds[3]! } },
    })
    const result = await service.cancel(userIds[3]!, key(), parent.id)
    expect(result.cancelledEnrollments).toHaveLength(2)
    expect(await seats(freeParentId)).toBe(0)
    expect(await seats(freeChildId)).toBe(0)
    expect(
      await prisma.enrollment.count({
        where: { sectionId: { in: [freeParentId, freeChildId] }, status: 'REGISTERED' },
      }),
    ).toBe(0)
  })

  it('DK-11/DK-16: a passed equivalent LT still requires pairing, but keeps its improvement type', async () => {
    const theory = await sectionId('IT003.P21')
    const group = await sectionId('IT003.P21.1')
    const groupOnly = await service.register(userIds[1]!, key(), { sectionIds: [group] })
    expect(groupOnly.results).toMatchObject([{ sectionId: group, ok: false, code: 'DK-11' }])
    expect(groupOnly.form.id).toBeNull()

    const pair = await service.register(userIds[1]!, key(), { sectionIds: [theory, group] })
    expect(pair.results).toMatchObject([
      { sectionId: theory, ok: true, attemptType: AttemptType.IMPROVEMENT },
      { sectionId: group, ok: true, attemptType: AttemptType.FIRST },
    ])
    expect(pair.form.rows.map((row) => row.sectionCode)).toEqual(['IT003.P21', 'IT003.P21.1'])
  })

  it('DK-11/DK-16: a passed TH still requires pairing with the retaken LT', async () => {
    const theory = await sectionId('IT002.P21')
    const group = await sectionId('IT002.P21.1')
    const theoryOnly = await service.register(userIds[2]!, key(), { sectionIds: [theory] })
    expect(theoryOnly.results).toMatchObject([{ sectionId: theory, ok: false, code: 'DK-11' }])
    expect(theoryOnly.form.id).toBeNull()

    const pair = await service.register(userIds[2]!, key(), { sectionIds: [theory, group] })
    expect(pair.results).toMatchObject([
      { sectionId: theory, ok: true, attemptType: AttemptType.RETAKE },
      { sectionId: group, ok: true, attemptType: AttemptType.IMPROVEMENT },
    ])
    expect(pair.form.rows.map((row) => row.sectionCode)).toEqual(['IT002.P21', 'IT002.P21.1'])
  })

  it('DK-11: a standalone practice course registers as an ordinary section', async () => {
    const standalone = await sectionId('CE119.P21.1')
    const result = await service.register(userIds[3]!, key(), { sectionIds: [standalone] })
    expect(result.results[0]?.ok).toBe(true)
    expect(result.form.rows.map((row) => row.sectionCode)).toEqual(['CE119.P21.1'])
  })

  it('DK-11: an LT with a companion course but no open group is refused and flagged for the page', async () => {
    const result = await service.register(userIds[6]!, key(), { sectionIds: [loneTheoryId] })
    expect(result.results[0]).toMatchObject({ ok: false, code: 'DK-11' })
    expect(result.results[0]?.message).toContain('chưa mở nhóm TH')
    expect(await seats(loneTheoryId)).toBe(0)

    const view = await service.overview(userIds[6]!, {})
    const flags = (id: number) => {
      const section = view.sections.find((item) => item.id === id)!
      return [section.requiresPractice, section.pairingIssue === null]
    }
    expect(flags(loneTheoryId)).toEqual([true, false])
    expect(flags(freeParentId)).toEqual([true, true])
    expect(flags(freeChildId)).toEqual([false, true])
    expect(flags(await sectionId('CE119.P21.1'))).toEqual([false, true])
    // A display filter must not turn a normal LT into one "without groups".
    const filtered = await service.overview(userIds[6]!, { courseType: 'THEORY' })
    expect(filtered.sections.find((item) => item.id === freeParentId)?.pairingIssue).toBeNull()
  })

  it('DK-07/DK-11: the two halves of a pair are checked against each other before any seat', async () => {
    const result = await service.register(userIds[6]!, key(), { sectionIds: overlapPair })
    expect(result.results).toMatchObject([
      { sectionId: overlapPair[0], ok: false, code: 'DK-11' },
      { sectionId: overlapPair[1], ok: false, code: 'DK-07' },
    ])
    expect(result.results[1]?.message).toContain(`${code}.C`)
    expect(await Promise.all(overlapPair.map(seats))).toEqual([0, 0])
  })

  it('DK-11: a form that already holds the LT alone is told to cancel it first', async () => {
    const form = await prisma.registrationForm.create({
      data: { studentId: studentIds[7]!, termId },
    })
    await prisma.enrollment.create({
      data: {
        formId: form.id,
        sectionId: freeParentId,
        courseId: theoryCourseId,
        status: 'REGISTERED',
        attemptType: AttemptType.FIRST,
        credits: 3,
        creditRate: 27000n,
      },
    })
    await prisma.$executeRaw`UPDATE course_section SET enrolled_count = enrolled_count + 1 WHERE id = ${freeParentId}`
    const alone = await service.register(userIds[7]!, key(), { sectionIds: [freeChildId] })
    expect(alone.results[0]).toMatchObject({ ok: false, code: 'DK-11' })
    expect(alone.results[0]?.exit).toBe('Huỷ lớp LT trong phiếu rồi đăng ký lại cả cặp')

    await service.cancel(userIds[7]!, key(), alone.form.rows[0]!.id)
    const pair = await service.register(userIds[7]!, key(), {
      sectionIds: [freeParentId, freeChildId],
    })
    expect(pair.results.map((item) => item.ok)).toEqual([true, true])
  })

  it('DK-18: a system error in one cluster keeps the results of the others', async () => {
    const standalone = await sectionId('CE119.P21.1')
    const pair = [freeParentId, freeChildId]
    const before = await Promise.all(pair.map(seats))
    // Fail while writing the group, after the LT of the same pair has been written.
    const failing = prisma.$extends({
      query: {
        enrollment: {
          create: ({ args, query }) =>
            args.data.sectionId === freeChildId
              ? Promise.reject(new Error('simulated write outage'))
              : query(args),
        },
      },
    }) as unknown as PrismaService
    const broken = new RegistrationService(
      failing,
      new FakeClock(),
      idempotency,
      new TuitionService(prisma, new ReceivingAccountService()),
    )

    const result = await broken.register(userIds[8]!, key(), { sectionIds: [standalone, ...pair] })
    expect(result.results).toMatchObject([
      { sectionId: standalone, ok: true },
      { sectionId: freeParentId, sectionCode: `${code}.Q`, ok: false, code: 'SYSTEM_ERROR' },
      { sectionId: freeChildId, sectionCode: `${code}.Q.1`, ok: false, code: 'SYSTEM_ERROR' },
    ])
    expect(result.form.rows.map((row) => row.sectionCode)).toEqual(['CE119.P21.1'])
    expect(await Promise.all(pair.map(seats))).toEqual(before)

    // Nothing decided at all: the request fails and the same key works once the outage is over.
    const retryKey = key()
    const failure = await broken
      .register(userIds[8]!, retryKey, { sectionIds: pair })
      .catch((error: unknown) => error)
    expect((failure as Error).message).toBe('simulated write outage')
    const retried = await service.register(userIds[8]!, retryKey, { sectionIds: pair })
    expect(retried.results.map((item) => item.ok)).toEqual([true, true])
  })

  describe('ADR-0035: closing a class', () => {
    const actor = { userId: 1, requestId: `close-${suffix}`, ip: '203.0.113.45' }
    const reason = (closed: string) => `Phòng Đào tạo đã đóng lớp ${code}.${closed}`
    const first = 10 + RACERS
    const second = first + 1
    let sections: SectionsService
    let theory: number
    let groupOne: number
    let groupTwo: number

    const codeOf = async (promise: Promise<unknown>) => {
      try {
        await promise
      } catch (error) {
        return (error as { response?: { code?: string } }).response?.code
      }
      return undefined
    }
    const add = async (name: string, parentSectionId: number | null = null) =>
      (
        await prisma.courseSection.create({
          data: {
            offeredCourseId: parentSectionId === null ? theoryOfferedId : practiceOfferedId,
            trainingSystemId: (
              await prisma.trainingSystem.findUniqueOrThrow({ where: { code: 'CQUI' } })
            ).id,
            code: `${code}.${name}`,
            capacity: 5,
            parentSectionId,
          },
        })
      ).id

    beforeAll(async () => {
      sections = new SectionsService(prisma, service)
      theory = await add('X')
      groupOne = await add('X.1', theory)
      groupTwo = await add('X.2', theory)
      for (const [user, group] of [
        [first, groupOne],
        [second, groupTwo],
      ] as const) {
        const result = await service.register(userIds[user]!, key(), {
          sectionIds: [theory, group],
        })
        expect(result.results.map((row) => row.ok)).toEqual([true, true])
      }
    })

    it('closing one group drops its students from the group and the LT, and leaves the others', async () => {
      const tuition = new TuitionService(prisma, new ReceivingAccountService())
      const preview = async () =>
        (await tuition.overview(userIds[first]!, '20262')).selected?.preview
      expect((await preview())?.netAmount).toBeGreaterThan(0)

      expect(await sections.close('20262', groupOne, actor)).toEqual({
        closed: [`${code}.X.1`],
        students: 1,
      })
      expect(await Promise.all([theory, groupOne, groupTwo].map(seats))).toEqual([1, 0, 1])

      const dropped = await service.overview(userIds[first]!, {})
      expect(dropped.form.rows).toHaveLength(0)
      expect(
        dropped.form.cancelled.map((row) => [row.sectionCode, row.cancellationReason]).sort(),
      ).toEqual([
        [`${code}.X`, reason('X.1')],
        [`${code}.X.1`, reason('X.1')],
      ])
      expect((await preview())?.netAmount ?? 0).toBe(0)
      expect((await service.overview(userIds[second]!, {})).form.rows).toHaveLength(2)

      const listed = dropped.sections.map((row) => row.id)
      expect(listed).toContain(groupTwo)
      expect(listed).not.toContain(groupOne)
    })

    it('a closed class refuses registration, edits, capacity changes and a second closing', async () => {
      const refused = await service.register(userIds[first]!, key(), {
        sectionIds: [theory, groupOne],
      })
      const row = refused.results.find((item) => item.sectionId === groupOne)
      expect(row).toMatchObject({ ok: false, code: 'DK-03', exit: 'Chọn lớp khác của môn này' })
      expect(row?.message).toContain('đã được Phòng Đào tạo đóng')
      expect(await seats(theory)).toBe(1)

      expect(await codeOf(sections.update('20262', groupOne, {}, actor))).toBe('SECTION_CLOSED')
      expect(await codeOf(sections.close('20262', groupOne, actor))).toBe('SECTION_CLOSED')
      const monitoring = new MonitoringService(
        prisma,
        new Clock(),
        new ClusterCancellationService(prisma, new FakeClock(), service),
      )
      expect(await codeOf(monitoring.setCapacity('20262', groupOne, { capacity: 9 }, actor))).toBe(
        'SECTION_CLOSED',
      )

      // The other group is still open to the student who lost the closed one.
      const moved = await service.register(userIds[first]!, key(), {
        sectionIds: [theory, groupTwo],
      })
      expect(moved.results.map((item) => item.ok)).toEqual([true, true])
    })

    it('closing the LT closes its open groups and records who lost the class', async () => {
      expect(await sections.close('20262', theory, actor)).toEqual({
        closed: [`${code}.X`, `${code}.X.2`],
        students: 2,
      })
      expect(await Promise.all([theory, groupOne, groupTwo].map(seats))).toEqual([0, 0, 0])
      for (const user of [first, second]) {
        const view = await service.overview(userIds[user]!, {})
        expect(view.form.rows).toHaveLength(0)
        expect(view.sections.map((row) => row.id)).not.toContain(theory)
        expect(view.form.cancelled.at(-1)?.cancellationReason).toBe(reason('X'))
      }
      const audit = await prisma.auditLog.findFirstOrThrow({
        where: { action: 'section.close', entityId: String(theory) },
      })
      const payload = audit.payload as { codes: string[]; studentIds: number[] }
      expect(payload.codes).toEqual([`${code}.X`, `${code}.X.2`])
      expect([...payload.studentIds].sort((a, b) => a - b)).toEqual([
        studentIds[first]!,
        studentIds[second]!,
      ])
      const editor = await sections.editor('20262')
      expect(editor.sections.find((row) => row.id === theory)?.closedAt).toBeTruthy()
    })

    it('students registering while the class closes never keep a seat in it', async () => {
      const lt = await add('Y')
      const group = await add('Y.1', lt)
      const racers = userIds.slice(first + 2)
      await Promise.all([
        ...racers.map((userId) => service.register(userId, key(), { sectionIds: [lt, group] })),
        sections.close('20262', lt, actor),
      ])
      expect(await Promise.all([lt, group].map(seats))).toEqual([0, 0])
      expect(
        await prisma.enrollment.count({
          where: { sectionId: { in: [lt, group] }, status: 'REGISTERED' },
        }),
      ).toBe(0)
    })
  })

  it('NFR-03/DK-11: students racing for one LT and its groups never keep half a pair', async () => {
    // Same pool setting as the 200-student race: measure allocation, not the pool wait limit.
    const raceDb = new PrismaService(10_000)
    const racing = new RegistrationService(
      raceDb,
      new FakeClock(),
      idempotency,
      new TuitionService(raceDb, new ReceivingAccountService()),
    )
    const racers = userIds.slice(10, 10 + RACERS)
    const sectionIds = [race.theory, race.small, race.large]
    const assertPaired = async () => {
      const rows = await prisma.enrollment.findMany({
        where: { sectionId: { in: sectionIds }, status: 'REGISTERED' },
        select: { formId: true, sectionId: true },
      })
      const taken = sectionIds.map((id) => rows.filter((row) => row.sectionId === id).length)
      expect(await Promise.all(sectionIds.map(seats))).toEqual(taken)
      const theoryForms = rows.filter((row) => row.sectionId === race.theory)
      const groupForms = rows.filter((row) => row.sectionId !== race.theory)
      expect(groupForms.map((row) => row.formId).sort()).toEqual(
        theoryForms.map((row) => row.formId).sort(),
      )
      return taken as [number, number, number]
    }
    try {
      const outcomes = await Promise.all(
        racers.map((userId, index) =>
          racing.register(userId, key(), {
            sectionIds: [race.theory, index % 2 === 0 ? race.small : race.large],
          }),
        ),
      )
      const winners = outcomes.flatMap((outcome, index) =>
        outcome.results.every((item) => item.ok) ? [{ outcome, userId: racers[index]! }] : [],
      )
      const losers = racers.filter((_, index) => !outcomes[index]!.results.every((item) => item.ok))
      for (const outcome of outcomes)
        if (!outcome.results.every((item) => item.ok))
          expect(outcome.results.map((item) => item.code).sort()).toEqual(['DK-09', 'DK-11'])
      expect(winners).toHaveLength(20)
      const [, small] = await assertPaired()
      expect(small).toBeLessThanOrEqual(8)

      // Two-way cancels from either half, while the losers take the released seats: no deadlock.
      const [cancels] = await Promise.all([
        Promise.all(
          winners.map(({ outcome, userId }, index) => {
            const half = outcome.results[index % 2]!.sectionId
            const row = outcome.form.rows.find((item) => item.sectionId === half)!
            return racing.cancel(userId, key(), row.id)
          }),
        ),
        Promise.all(
          losers.map((userId) =>
            racing.register(userId, key(), { sectionIds: [race.theory, race.large] }),
          ),
        ),
      ])
      for (const cancelled of cancels) expect(cancelled.cancelledEnrollments).toHaveLength(2)
      await assertPaired()
    } finally {
      await raceDb.onModuleDestroy()
    }
  }, 30_000)
})
