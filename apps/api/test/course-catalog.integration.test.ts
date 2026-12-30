import 'reflect-metadata'

process.env.REDIS_URL = 'redis://localhost:6379/9'

import type { INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import type { AddressInfo } from 'node:net'

import uit from '../prisma/seed/uit-courses.json'
import { decodeCatalog, readTermCatalog, type CatalogData } from '../src/academics/course-catalog'
import { AppModule } from '../src/app.module'
import { TermPhase } from '../src/generated/prisma/enums'
import { PrismaService } from '../src/prisma/prisma.service'
import { prerequisiteCheck } from '../src/registration/prerequisites'
import { TimetableService } from '../src/timetable/timetable.service'

type ApiError = { code: string; message: string; fieldErrors?: Record<string, string> }

const CURRICULA = '/academics/curricula'
const CATALOG = '/academics/course-catalog'
const suffix = randomUUID().slice(0, 8).toUpperCase()
const draft = (code: string) => ({
  code,
  name: `Môn ${code}`,
  type: 'THEORY',
  credits: 3,
  prerequisites: [] as { prerequisiteCourseId: number; type: string }[],
})

describe('BM2 catalog (integration: Postgres + Redis)', () => {
  let app: INestApplication
  let db: PrismaService
  let base: string
  let staff: string
  const courseIds: number[] = []
  const termIds: number[] = []
  const curriculumIds: number[] = []
  let yearId: number | undefined
  let parked: { id: number; phase: TermPhase }[] = []

  async function login(username: string) {
    const response = await fetch(`${base}/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username, password: 'Dkhp@2026' }),
    })
    expect(response.status).toBe(200)
    return response.headers.get('set-cookie')?.split(';')[0] ?? ''
  }

  const send = (path: string, method = 'GET', body?: unknown, cookie = staff) =>
    fetch(`${base}${path}`, {
      method,
      headers: { 'content-type': 'application/json', cookie },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })

  async function create(
    input: ReturnType<typeof draft> & {
      totalPeriods?: number
      companionTheoryCourseId?: number
      equivalentCourseIds?: number[]
    },
  ) {
    const response = await send(`${CATALOG}/courses`, 'POST', input)
    expect(response.status).toBe(201)
    const result = (await response.json()) as { id: number; code: string }
    courseIds.push(result.id)
    return result.id
  }

  const edit = (id: number, input: unknown) => send(`${CATALOG}/courses/${id}`, 'PUT', input)
  const lock = (code: string, cookie = staff) =>
    send(`/academics/terms/${code}/course-catalog`, 'PUT', undefined, cookie)
  async function catalog(termCode?: string) {
    const response = await send(termCode ? `${CATALOG}?termCode=${termCode}` : CATALOG)
    expect(response.status).toBe(200)
    return (await response.json()) as CatalogData & { lockedAt: string | null }
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile()
    app = moduleRef.createNestApplication()
    app.setGlobalPrefix('api')
    await app.listen(0, '127.0.0.1')
    const { port } = (app.getHttpServer() as { address(): AddressInfo }).address()
    base = `http://127.0.0.1:${port}/api`
    db = app.get(PrismaService)
    // DT-18: courses are read-only while a term is open, so park the seeded open term.
    parked = await db.term.findMany({
      where: { phase: { in: [TermPhase.REGISTRATION, TermPhase.ADJUSTMENT] } },
      select: { id: true, phase: true },
    })
    for (const open of parked)
      await db.term.update({ where: { id: open.id }, data: { phase: TermPhase.CLOSED } })
    staff = await login('pdt.hang')
  })

  afterAll(async () => {
    if (!db) return
    for (const open of parked)
      await db.term.update({ where: { id: open.id }, data: { phase: open.phase } })
    await db.courseSection.deleteMany({ where: { offeredCourse: { termId: { in: termIds } } } })
    await db.offeredCourse.deleteMany({ where: { termId: { in: termIds } } })
    await db.term.deleteMany({ where: { id: { in: termIds } } })
    if (yearId) await db.academicYear.delete({ where: { id: yearId } })
    await db.curriculumCourse.deleteMany({ where: { curriculumId: { in: curriculumIds } } })
    await db.curriculum.deleteMany({ where: { id: { in: curriculumIds } } })
    await db.prerequisite.deleteMany({ where: { courseId: { in: courseIds } } })
    await db.course.deleteMany({ where: { id: { in: courseIds } } })
    await app.close()
  })

  it('maps each UIT course, direct substitution and prerequisite to its exact BM2 row', async () => {
    const { courses } = await catalog()
    const source = new Set(uit.courses.map((row) => row.code))
    const byCode = new Map(courses.map((row) => [row.code, row]))
    const byId = new Map(courses.map((row) => [row.id, row.code]))
    const active = (codes: string[]) => codes.filter((code) => source.has(code)).sort()
    const paired = uit.courses.filter((row) => row.theoryCredits && row.practiceCredits)
    expect(source.size).toBe(679)
    expect(paired).toHaveLength(389)
    expect(courses).toHaveLength(source.size + paired.length)
    for (const row of uit.courses) {
      const course = byCode.get(row.code)!
      expect(course).toMatchObject({
        name: row.name,
        type: row.theoryCredits ? 'THEORY' : 'PRACTICE',
        credits: row.theoryCredits || row.practiceCredits,
        totalPeriods: row.theoryCredits ? row.theoryCredits * 15 : row.practiceCredits * 30,
        companionTheoryCourseId: null,
      })
      expect(course.equivalentCourseIds.map((id) => byId.get(id)).sort()).toEqual(
        active(row.equivalentCodes),
      )
      for (const type of ['REQUIRED_PASS', 'REQUIRED_ATTEMPT']) {
        const actual = course.prerequisites
          .filter((p) => p.type === type)
          .map((p) => byId.get(p.prerequisiteCourseId))
        expect(actual.sort()).toEqual(
          active(type === 'REQUIRED_PASS' ? row.prerequisiteCodes : row.priorCourseCodes),
        )
      }
      if (row.theoryCredits && row.practiceCredits)
        expect(byCode.get(row.code + 'TH')).toMatchObject({
          type: 'PRACTICE',
          credits: row.practiceCredits,
          totalPeriods: row.practiceCredits * 30,
          companionTheoryCourseId: course.id,
          equivalentCourseIds: [],
          prerequisites: [],
        })
    }
  })

  it('keeps all 38 BM3 plans aligned with the UIT catalog and paired practice semesters', async () => {
    const plans = await db.curriculum.findMany({
      include: {
        cohort: true,
        courses: { include: { course: true } },
      },
    })
    expect(plans).toHaveLength(38)
    const paired = uit.courses.filter((row) => row.theoryCredits && row.practiceCredits)
    for (const plan of plans) {
      const semesters = new Map(plan.courses.map(({ course, semester }) => [course.code, semester]))
      expect(semesters.size).toBeGreaterThan(0)
      for (const { code } of paired) {
        if (semesters.has(code) || semesters.has(code + 'TH'))
          expect(semesters.get(code + 'TH')).toBe(semesters.get(code))
      }
      if (plan.majorCode === 'KHDL' && plan.cohort.code === 'K18')
        expect(semesters.get('DS111')).toBe(5)
      if (plan.majorCode === 'TTDPT' && plan.cohort.code === 'K20')
        expect([...semesters].filter(([, semester]) => semester === 8)).toEqual([['MM304', 8]])
      if (plan.majorCode === 'TTNT') expect(semesters.get('CS106TH')).toBe(4)
    }
  })

  it('reads locked BM2 snapshots created before directed equivalences', () => {
    const { courses } = decodeCatalog({
      equivalences: [{ id: 8, name: 'old' }],
      courses: [
        { id: 1, equivalenceId: 8 },
        { id: 2, equivalenceId: 8 },
        { id: 3, equivalenceId: null },
      ],
    })
    expect(courses.map((course) => course.equivalentCourseIds)).toEqual([[2], [1], []])
  })

  it('enforces active role, validates credits and has no delete route', async () => {
    const input = draft(`Q${suffix}PER`)
    expect((await send(CATALOG, 'GET', undefined, '')).status).toBe(401)
    for (const username of ['24520001', 'tv.lan']) {
      const cookie = await login(username)
      expect((await send(CURRICULA, 'GET', undefined, cookie)).status).toBe(403)
      expect((await send(CURRICULA, 'POST', {}, cookie)).status).toBe(403)
      expect((await send(CATALOG, 'GET', undefined, cookie)).status).toBe(403)
      expect((await send(`${CATALOG}/courses`, 'POST', input, cookie)).status).toBe(403)
      expect((await lock('20263', cookie)).status).toBe(403)
    }
    for (const credits of [0, -1, 1.5, '3', undefined]) {
      const invalid = await send(`${CATALOG}/courses`, 'POST', { ...input, credits })
      expect(invalid.status).toBe(400)
      expect(((await invalid.json()) as ApiError).fieldErrors?.credits).toContain('số nguyên dương')
    }
    // Periods follow the credits (QĐ2); a value sent by the client is ignored.
    const id = await create({ ...input, totalPeriods: 999 })
    expect((await send(`${CATALOG}/courses/${id}`, 'DELETE')).status).toBe(404)
    expect(await db.course.findUnique({ where: { id } })).toMatchObject({
      credits: 3,
      totalPeriods: 45,
    })
  })

  it('DT-18: blocks adding and editing courses in Đăng ký and Điều chỉnh, not the catalog lock', async () => {
    const input = draft(`Q${suffix}OPEN`)
    const id = await create(input)
    const term = await db.term.findUniqueOrThrow({ where: { termCode: '20262' } })
    try {
      for (const phase of [TermPhase.REGISTRATION, TermPhase.ADJUSTMENT]) {
        await db.term.update({ where: { id: term.id }, data: { phase } })
        for (const response of [
          await send(`${CATALOG}/courses`, 'POST', { ...input, code: `${input.code}2` }),
          await edit(id, { ...input, name: 'Tên bị chặn' }),
        ]) {
          expect(response.status).toBe(409)
          const error = (await response.json()) as ApiError
          expect(error.code).toBe('COURSES_LOCKED')
          expect(error.message).toContain('Học kỳ 20262 đang trong đợt đăng ký học phần.')
        }
        // The open term keeps its own snapshot; locking again stays harmless.
        expect((await lock('20262')).status).toBe(200)
      }
      expect(await db.course.findUnique({ where: { id } })).toMatchObject({ name: input.name })
      expect(await db.course.count({ where: { code: `${input.code}2` } })).toBe(0)
    } finally {
      await db.term.update({ where: { id: term.id }, data: { phase: term.phase } })
    }
    expect((await edit(id, { ...input, name: 'Tên mới' })).status).toBe(200)
  })

  it('rejects direct, indirect and equivalence-induced prerequisite cycles', async () => {
    const a = draft(`Q${suffix}A`)
    const b = draft(`Q${suffix}B`)
    const c = draft(`Q${suffix}C`)
    const aId = await create(a)
    const bId = await create({
      ...b,
      prerequisites: [{ prerequisiteCourseId: aId, type: 'REQUIRED_ATTEMPT' }],
    })
    const cId = await create({
      ...c,
      prerequisites: [{ prerequisiteCourseId: bId, type: 'REQUIRED_PASS' }],
    })
    for (const prerequisiteCourseId of [aId, bId, cId]) {
      const response = await edit(aId, {
        ...a,
        prerequisites: [{ prerequisiteCourseId, type: 'REQUIRED_PASS' }],
      })
      expect(response.status).toBe(409)
      const error = (await response.json()) as ApiError
      expect(error.code).toBe('COURSE_PREREQUISITE_CYCLE')
      expect(error.fieldErrors?.prerequisites).toContain(a.code)
    }
    for (const equivalentCourseIds of [[aId], [bId, bId], [2147483647], [0]]) {
      expect((await edit(aId, { ...a, equivalentCourseIds })).status).toBe(400)
    }
    const merge = await edit(aId, { ...a, equivalentCourseIds: [bId] })
    expect(merge.status).toBe(409)
    expect(((await merge.json()) as ApiError).fieldErrors?.equivalentCourseIds).toContain('chu kỳ')
    expect(await db.prerequisite.count({ where: { courseId: aId } })).toBe(0)
  })

  it('chốt cặp LT–TH và điều kiện cho kỳ hiện tại, đồng thời nhận sửa đổi ở kỳ tương lai', async () => {
    const a = draft(`Q${suffix}LT`)
    const pastCondition = draft(`Q${suffix}REQ`)
    const prerequisiteCourseId = await create(pastCondition)
    const prerequisites = [{ prerequisiteCourseId, type: 'REQUIRED_PASS' }]
    const equivalentId = await create(draft(a.code + 'EQ'))
    const aId = await create({ ...a, prerequisites, equivalentCourseIds: [equivalentId] })
    const practice = { ...draft(`${a.code}TH`), type: 'PRACTICE', credits: 1 }
    const mismatch = await send(`${CATALOG}/courses`, 'POST', {
      ...practice,
      code: a.code + 'WRONG',
      companionTheoryCourseId: aId,
    })
    expect(mismatch.status).toBe(400)
    const practiceId = await create({ ...practice, companionTheoryCourseId: aId })
    expect(
      (
        await send(`${CATALOG}/courses`, 'POST', {
          ...practice,
          companionTheoryCourseId: aId,
        })
      ).status,
    ).toBe(409)

    const startYear = 7200 + (Date.now() % 700)
    yearId = (await db.academicYear.create({ data: { startYear } })).id
    const terms = await db.term.createManyAndReturn({
      data: (['FIRST', 'SECOND'] as const).map((type, i) => ({
        academicYearId: yearId!,
        type,
        termCode: `${startYear}${i + 1}`,
        startDate: new Date('2032-09-06'),
        registrationStartAt: new Date('2032-08-01'),
        registrationEndAt: new Date('2032-08-05'),
        adjustmentStartAt: new Date('2032-08-07'),
        adjustmentEndAt: new Date('2032-08-10'),
        tuitionDeadline: new Date('2032-09-01'),
        finalExamStartAt: new Date('2032-12-31'),
        minCredits: 0,
        maxCredits: 24,
      })),
    })
    termIds.push(...terms.map((term) => term.id))
    const oldTerm = terms.find((term) => term.type === 'FIRST')!
    const future = terms.find((term) => term.type === 'SECOND')!
    const system = await db.trainingSystem.findFirstOrThrow()
    const cohort = await db.cohort.findUniqueOrThrow({ where: { code: 'K17' } })
    const curriculum = {
      majorCode: 'TTDPT',
      facultyCode: 'CNPM',
      cohortId: cohort.id,
      trainingSystemId: system.id,
      courses: [{ courseId: aId, semester: 2, note: 'Bản ban đầu' }],
    }
    const invalidSemester = { ...curriculum, courses: [{ courseId: aId, semester: 0 }] }
    expect((await send(CURRICULA, 'POST', invalidSemester)).status).toBe(400)
    expect((await send(CURRICULA, 'POST', { ...curriculum, facultyCode: 'KHMT' })).status).toBe(400)
    const competing = await Promise.all([
      send(CURRICULA, 'POST', curriculum),
      send(CURRICULA, 'POST', curriculum),
    ])
    const winner = competing.find((response) => response.status === 201)!
    expect(competing.map((response) => response.status).sort()).toEqual([201, 409])
    const { id: curriculumId } = (await winner.json()) as { id: number }
    curriculumIds.push(curriculumId)
    const other = await send(CURRICULA, 'POST', {
      ...curriculum,
      majorCode: 'TTNT',
      facultyCode: 'KHMT',
    })
    expect(other.status).toBe(201)
    curriculumIds.push(((await other.json()) as { id: number }).id)
    expect((await send(`${CURRICULA}/${curriculumId}`, 'DELETE')).status).toBe(404)
    expect(
      (await send(`${CURRICULA}/${curriculumId}`, 'PUT', { ...curriculum, majorCode: 'KHMT' }))
        .status,
    ).toBe(409)
    const legacy = await send(`${CURRICULA}?termCode=20251`)
    expect(((await legacy.json()) as { curricula: unknown }).curricula).toBeNull()

    const parent = await db.courseSection.create({
      data: {
        code: `${a.code}.1`,
        capacity: 5,
        trainingSystem: { connect: { id: system.id } },
        offeredCourse: { create: { termId: oldTerm.id, courseId: aId, credits: 4 } },
      },
    })
    const child = await db.courseSection.create({
      data: {
        code: `${a.code}.1.1`,
        capacity: 5,
        trainingSystem: { connect: { id: system.id } },
        offeredCourse: { create: { termId: oldTerm.id, courseId: practiceId, credits: 1 } },
      },
    })
    const invalidLock = await lock(oldTerm.termCode)
    expect(invalidLock.status).toBe(409)
    const conflict = (await invalidLock.json()) as ApiError
    expect(conflict.code).toBe('COURSE_CATALOG_TIMETABLE_CONFLICT')
    expect(conflict.message).toContain(child.code)
    await db.courseSection.update({ where: { id: child.id }, data: { parentSectionId: parent.id } })
    const responses = await Promise.all([lock(oldTerm.termCode), lock(oldTerm.termCode)])
    expect(responses.map((row) => row.status)).toEqual([200, 200])
    const [first, replay] = await Promise.all(
      responses.map(async (response): Promise<unknown> => response.json()),
    )
    expect(replay).toEqual(first)

    const renamed = { ...a, code: a.code + 'M', name: 'Tên mới', credits: 4 }
    expect((await edit(aId, renamed)).status).toBe(200)
    expect((await catalog()).courses.find((row) => row.id === practiceId)?.code).toBe(
      renamed.code + 'TH',
    )
    expect((await edit(practiceId, { ...practice, code: renamed.code + 'TH' })).status).toBe(400)
    const detached = { ...practice, code: practice.code + 'M', credits: 2 }
    expect((await edit(practiceId, detached)).status).toBe(200)
    expect(await db.course.findUnique({ where: { id: practiceId } })).toMatchObject({
      credits: 2,
      totalPeriods: 60,
    })
    const converted = { ...renamed, type: 'PRACTICE', credits: 2 }
    expect((await edit(aId, converted)).status).toBe(200)

    expect(
      (
        await send(`${CURRICULA}/${curriculumId}`, 'PUT', {
          courses: [{ courseId: aId, semester: 4, note: 'Bản đã sửa' }],
        })
      ).status,
    ).toBe(200)
    type CurriculumView = {
      curricula: {
        id: number
        courses: { code: string; name: string; semester: number; note: string }[]
      }[]
    }
    const currentView = (await (await send(CURRICULA)).json()) as CurriculumView
    const historyView = (await (
      await send(`${CURRICULA}?termCode=${oldTerm.termCode}`)
    ).json()) as CurriculumView
    expect(currentView.curricula.find((row) => row.id === curriculumId)?.courses[0]).toMatchObject({
      code: renamed.code,
      name: renamed.name,
      semester: 4,
      note: 'Bản đã sửa',
    })
    expect(historyView.curricula.find((row) => row.id === curriculumId)?.courses[0]).toMatchObject({
      code: a.code,
      name: a.name,
      semester: 2,
      note: 'Bản ban đầu',
    })
    expect(
      await db.auditLog.count({
        where: { entityType: 'Curriculum', entityId: String(curriculumId) },
      }),
    ).toBe(2)

    const next = { ...converted, name: 'Tên đồng thời', credits: 3 }
    const [changed, locked] = await Promise.all([edit(aId, next), lock(future.termCode)])
    expect(changed.status).toBe(200)
    expect(locked.status).toBe(200)
    const old = await catalog(oldTerm.termCode)
    const newer = await catalog(future.termCode)
    expect(old.courses.find((row) => row.id === aId)).toMatchObject({
      ...a,
      credits: 3,
      prerequisites,
    })
    expect(old.courses.find((row) => row.id === practiceId)).toMatchObject({
      code: practice.code,
      companionTheoryCourseId: aId,
    })
    const futureCourse = newer.courses.find((row) => row.id === aId)!
    expect(futureCourse).toMatchObject({ code: renamed.code, type: 'PRACTICE', prerequisites: [] })
    expect([
      [converted.name, converted.credits],
      [next.name, next.credits],
    ]).toContainEqual([futureCourse.name, futureCourse.credits])
    expect(futureCourse.totalPeriods).toBe(futureCourse.credits * 30)
    expect(newer.courses.find((row) => row.id === practiceId)).toMatchObject({
      code: detached.code,
      companionTheoryCourseId: null,
    })
    const timetable = await app.get(TimetableService).overview(oldTerm.termCode)
    expect(timetable.offeredCourses.find((row) => row.code === a.code)).toMatchObject({
      defaultCredits: 3,
      credits: 4,
    })
    const student = await db.student.findUniqueOrThrow({ where: { studentCode: '24520001' } })
    const oldCatalog = await readTermCatalog(db, oldTerm.id)
    const newCatalog = await readTermCatalog(db, future.id)
    expect(oldCatalog.equivalentIds(aId)).toContain(equivalentId)
    expect(oldCatalog.equivalentIds(equivalentId)).toEqual([equivalentId])
    expect(oldCatalog.conflictingIds(equivalentId)).toContain(aId)
    expect(newCatalog.equivalentIds(aId)).toEqual([aId])
    expect((await prerequisiteCheck(db, student.id, oldCatalog, aId)).state).toBe('MISSING')
    expect((await prerequisiteCheck(db, student.id, newCatalog, aId)).state).toBe('OK')
    expect(
      await db.auditLog.count({
        where: { action: 'course_catalog.lock', entityId: oldTerm.termCode },
      }),
    ).toBe(1)
    expect(
      await db.auditLog.count({ where: { action: 'course.update', entityId: String(aId) } }),
    ).toBe(3)
  })
})
