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
import { PrismaService } from '../src/prisma/prisma.service'
import { prerequisiteCheck } from '../src/registration/prerequisites'
import { TimetableService } from '../src/timetable/timetable.service'
import { addCoursesToFixtureSnapshot } from './fixtures/course-catalog'

type ApiError = { code: string; message: string; fieldErrors?: Record<string, string> }

const CURRICULA = '/academics/curricula'
const CATALOG = '/academics/course-catalog'
/** The seeded term still in Chuẩn bị. 20262 stays open for the whole suite. */
const PREPARING = '20263'
const coursesOf = (termCode: string) => `/academics/terms/${termCode}/courses`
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
  const yearIds: number[] = []
  let restoreSnapshot: () => Promise<unknown>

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
    termCode = PREPARING,
  ) {
    const response = await send(coursesOf(termCode), 'POST', input)
    expect(response.status).toBe(201)
    const result = (await response.json()) as { id: number; code: string }
    courseIds.push(result.id)
    return result.id
  }

  const edit = (id: number, input: unknown, termCode = PREPARING) =>
    send(`${coursesOf(termCode)}/${id}`, 'PUT', input)
  const lock = (code: string, cookie = staff) =>
    send(`/academics/terms/${code}/course-catalog`, 'PUT', undefined, cookie)
  async function catalog(termCode?: string) {
    const response = await send(termCode ? `${CATALOG}?termCode=${termCode}` : CATALOG)
    expect(response.status).toBe(200)
    return (await response.json()) as CatalogData & {
      term: { code: string; phase: string; lockedAt: string | null }
      terms: { code: string }[]
    }
  }
  const courseIn = async (termCode: string, id: number) =>
    (await catalog(termCode)).courses.find((row) => row.id === id)

  /** Two terms in Chuẩn bị, later than every seeded one. */
  async function createTerms(startYear: number) {
    const academicYearId = (await db.academicYear.create({ data: { startYear } })).id
    yearIds.push(academicYearId)
    const terms = await db.term.createManyAndReturn({
      data: (['FIRST', 'SECOND'] as const).map((type, i) => ({
        academicYearId,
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
    return [
      terms.find((term) => term.type === 'FIRST')!,
      terms.find((term) => term.type === 'SECOND')!,
    ] as const
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile()
    app = moduleRef.createNestApplication()
    app.setGlobalPrefix('api')
    await app.listen(0, '127.0.0.1')
    const { port } = (app.getHttpServer() as { address(): AddressInfo }).address()
    base = `http://127.0.0.1:${port}/api`
    db = app.get(PrismaService)
    const term = await db.term.findUniqueOrThrow({ where: { termCode: PREPARING } })
    restoreSnapshot = await addCoursesToFixtureSnapshot(db, term.id, [])
    staff = await login('pdt.hang')
  })

  afterAll(async () => {
    if (!db) return
    await restoreSnapshot?.()
    await db.courseSection.deleteMany({ where: { offeredCourse: { termId: { in: termIds } } } })
    await db.offeredCourse.deleteMany({ where: { termId: { in: termIds } } })
    await db.term.deleteMany({ where: { id: { in: termIds } } })
    await db.academicYear.deleteMany({ where: { id: { in: yearIds } } })
    await db.curriculumCourse.deleteMany({ where: { curriculumId: { in: curriculumIds } } })
    await db.curriculum.deleteMany({ where: { id: { in: curriculumIds } } })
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

  it('enforces active role, validates credits and has no delete route for courses', async () => {
    const input = draft(`Q${suffix}PER`)
    expect((await send(CATALOG, 'GET', undefined, '')).status).toBe(401)
    for (const username of ['24520001', 'tv.lan']) {
      const cookie = await login(username)
      expect((await send(CURRICULA, 'GET', undefined, cookie)).status).toBe(403)
      expect((await send(CURRICULA, 'POST', {}, cookie)).status).toBe(403)
      expect((await send(CATALOG, 'GET', undefined, cookie)).status).toBe(403)
      expect((await send(coursesOf(PREPARING), 'POST', input, cookie)).status).toBe(403)
      expect((await send(`${CURRICULA}/1`, 'DELETE', undefined, cookie)).status).toBe(403)
      expect((await lock(PREPARING, cookie)).status).toBe(403)
    }
    for (const credits of [0, -1, 1.5, '3', undefined]) {
      const invalid = await send(coursesOf(PREPARING), 'POST', { ...input, credits })
      expect(invalid.status).toBe(400)
      expect(((await invalid.json()) as ApiError).fieldErrors?.credits).toContain('số nguyên dương')
    }
    // Periods follow the credits (QĐ2); a value sent by the client is ignored.
    const id = await create({ ...input, totalPeriods: 999 })
    expect((await send(`${coursesOf(PREPARING)}/${id}`, 'DELETE')).status).toBe(404)
    expect(await courseIn(PREPARING, id)).toMatchObject({ credits: 3, totalPeriods: 45 })
  })

  it('DT-18: a locked term refuses changes while the next one stays editable', async () => {
    const input = draft(`Q${suffix}OPEN`)
    // Without a term, the page opens the one staff are preparing.
    expect((await catalog()).term).toMatchObject({ code: PREPARING, lockedAt: null })
    const open = await catalog('20262')
    expect(open.term).toMatchObject({ code: '20262', phase: 'REGISTRATION' })
    expect(open.term.lockedAt).not.toBeNull()
    const [course] = open.courses
    for (const response of [
      await send(coursesOf('20262'), 'POST', input),
      await edit(course!.id, { ...input, name: 'Tên bị chặn' }, '20262'),
    ]) {
      expect(response.status).toBe(409)
      const error = (await response.json()) as ApiError
      expect(error.code).toBe('COURSES_LOCKED')
      expect(error.message).toContain('Học kỳ 20262 đã chốt danh sách môn học')
    }
    expect((await lock('20262')).status).toBe(200)

    const id = await create(input)
    expect((await edit(id, { ...input, name: 'Tên mới', credits: 4 })).status).toBe(200)
    expect(await courseIn(PREPARING, id)).toMatchObject({ name: 'Tên mới', credits: 4 })
    expect((await catalog('20262')).courses).toEqual(open.courses)
    for (const response of [
      await send(`${CATALOG}?termCode=99999`),
      await send(coursesOf('99999'), 'POST', input),
    ]) {
      expect(response.status).toBe(404)
      expect(((await response.json()) as ApiError).code).toBe('TERM_NOT_FOUND')
    }
  })

  it('ADR-0039: a new term starts from the previous list, then each copy changes alone', async () => {
    const shared = draft(`Q${suffix}SH`)
    const sharedId = await create(shared)
    const [first, second] = await createTerms(8200 + (Date.now() % 700))
    const start = await catalog(PREPARING)
    for (const { termCode } of [first, second]) {
      const copy = await catalog(termCode)
      expect(copy.courses).toEqual(start.courses)
      expect(copy.term.lockedAt).toBeNull()
    }

    expect((await edit(sharedId, { ...shared, credits: 5 }, first.termCode)).status).toBe(200)
    expect(await courseIn(first.termCode, sharedId)).toMatchObject({ credits: 5, totalPeriods: 75 })
    for (const code of [PREPARING, second.termCode])
      expect(await courseIn(code, sharedId)).toMatchObject({ credits: 3, totalPeriods: 45 })

    // The same code in another term is the same course, so results and prerequisites follow it.
    const added = draft(`Q${suffix}NEW`)
    const addedId = await create(added, first.termCode)
    expect(await courseIn(second.termCode, addedId)).toBeUndefined()
    expect(await create({ ...added, credits: 2 }, second.termCode)).toBe(addedId)
    expect(await courseIn(first.termCode, addedId)).toMatchObject({ credits: 3 })
    expect(await courseIn(second.termCode, addedId)).toMatchObject({ credits: 2 })

    // One term renames the course: the old code stays in the other copy and still saves there.
    const renamed = { ...added, code: `${added.code}2` }
    expect((await edit(addedId, renamed, first.termCode)).status).toBe(200)
    expect(await courseIn(second.termCode, addedId)).toMatchObject({ code: added.code })
    expect((await edit(addedId, { ...added, credits: 1 }, second.termCode)).status).toBe(200)
    expect(await db.course.findUnique({ where: { id: addedId } })).toMatchObject({
      code: renamed.code,
    })
    for (const response of [
      await send(coursesOf(second.termCode), 'POST', renamed),
      await edit(sharedId, { ...shared, code: renamed.code }, second.termCode),
    ]) {
      expect(response.status).toBe(409)
      const error = (await response.json()) as ApiError
      expect(error.code).toBe('COURSE_CODE_EXISTS')
      expect(error.fieldErrors?.code).toContain('ở học kỳ khác')
    }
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
    expect(await courseIn(PREPARING, aId)).toMatchObject({
      prerequisites: [],
      equivalentCourseIds: [],
    })
  })

  it('chốt cặp LT–TH và điều kiện cho kỳ hiện tại, đồng thời nhận sửa đổi ở kỳ tương lai', async () => {
    const a = draft(`Q${suffix}LT`)
    const pastCondition = draft(`Q${suffix}REQ`)
    const prerequisiteCourseId = await create(pastCondition)
    const prerequisites = [{ prerequisiteCourseId, type: 'REQUIRED_PASS' }]
    const equivalentId = await create(draft(a.code + 'EQ'))
    const aId = await create({ ...a, prerequisites, equivalentCourseIds: [equivalentId] })
    const practice = { ...draft(`${a.code}TH`), type: 'PRACTICE', credits: 1 }
    const mismatch = await send(coursesOf(PREPARING), 'POST', {
      ...practice,
      code: a.code + 'WRONG',
      companionTheoryCourseId: aId,
    })
    expect(mismatch.status).toBe(400)
    const practiceId = await create({ ...practice, companionTheoryCourseId: aId })
    expect(
      (
        await send(coursesOf(PREPARING), 'POST', {
          ...practice,
          companionTheoryCourseId: aId,
        })
      ).status,
    ).toBe(409)

    // Earlier than the terms of the test above, so these start from the list of 20263.
    const [oldTerm, future] = await createTerms(7200 + (Date.now() % 700))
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
    const { id: otherId } = (await other.json()) as { id: number }
    curriculumIds.push(otherId)
    const removals = [
      await send(`${CURRICULA}/${otherId}`, 'DELETE'),
      await send(`${CURRICULA}/${otherId}`, 'DELETE'),
    ]
    expect(removals.map((response) => response.status)).toEqual([200, 404])
    expect(await db.curriculumCourse.count({ where: { curriculumId: otherId } })).toBe(0)
    expect(
      await db.auditLog.count({
        where: { action: 'curriculum.delete', entityId: String(otherId) },
      }),
    ).toBe(1)
    expect(
      (await send(`${CURRICULA}/${curriculumId}`, 'PUT', { ...curriculum, majorCode: 'KHMT' }))
        .status,
    ).toBe(409)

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

    const next = future.termCode
    const renamed = { ...a, code: a.code + 'M', name: 'Tên mới', credits: 4 }
    expect((await edit(aId, renamed, next)).status).toBe(200)
    expect((await courseIn(next, practiceId))?.code).toBe(renamed.code + 'TH')
    expect((await edit(practiceId, { ...practice, code: renamed.code + 'TH' }, next)).status).toBe(
      400,
    )
    const detached = { ...practice, code: practice.code + 'M', credits: 2 }
    expect((await edit(practiceId, detached, next)).status).toBe(200)
    expect(await courseIn(next, practiceId)).toMatchObject({ credits: 2, totalPeriods: 60 })
    const converted = { ...renamed, type: 'PRACTICE', credits: 2 }
    expect((await edit(aId, converted, next)).status).toBe(200)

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
    expect(currentView.curricula.find((row) => row.id === curriculumId)?.courses[0]).toMatchObject({
      code: renamed.code,
      name: renamed.name,
      semester: 4,
      note: 'Bản đã sửa',
    })
    expect(
      await db.auditLog.count({
        where: { entityType: 'Curriculum', entityId: String(curriculumId) },
      }),
    ).toBe(2)

    // Whichever takes the lock first wins: the edit is in the locked list, or it is refused.
    const late = { ...converted, name: 'Tên đồng thời', credits: 3 }
    const [changed, locked] = await Promise.all([edit(aId, late, next), lock(next)])
    expect([200, 409]).toContain(changed.status)
    expect(locked.status).toBe(200)
    const final = changed.status === 200 ? late : converted
    const old = await catalog(oldTerm.termCode)
    const newer = await catalog(next)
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
    expect(futureCourse).toMatchObject({ name: final.name, credits: final.credits })
    expect(futureCourse.totalPeriods).toBe(final.credits * 30)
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
    ).toBe(final === late ? 3 : 2)
  })
})
