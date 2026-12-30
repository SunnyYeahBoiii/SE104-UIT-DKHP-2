import 'reflect-metadata'

// The auth suite owns Redis DB 7; these catalog tests use the reserved DB 9 (compose.dev.yml).
process.env.REDIS_URL = 'redis://localhost:6379/9'

import { Test } from '@nestjs/testing'
import type { INestApplication } from '@nestjs/common'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import type { AddressInfo } from 'node:net'
import { randomUUID } from 'node:crypto'

import { AppModule } from '../src/app.module'
import { Role, TermPhase } from '../src/generated/prisma/enums'
import { PrismaService } from '../src/prisma/prisma.service'

type PriorityGroupRow = {
  id: number
  code: string
  name: string
  discountRate: number
  studentCount: number
}
type CohortRow = {
  id: number
  code: string
  admissionYear: number
  studentCount: number
  feeScheduleCount: number
  registrationSlotCount: number
}
type CatalogTerm = {
  code: string
  phase: TermPhase
  registrationStartAt: string
  priorityGroupsLockedAt: string | null
}
type Catalog = {
  term: CatalogTerm | null
  terms: CatalogTerm[]
  priorityGroups: PriorityGroupRow[]
  cohorts: CohortRow[]
}
type ApiErrorBody = { code?: string; message?: string; reasons?: string[] }

const PASSWORD = 'Dkhp@2026'
/** The seed keeps 20262 in Đăng ký and 20263 in Chuẩn bị, so both cases exist side by side. */
const OPEN = '20262'
const NEXT = '20263'
const groupsOf = (termCode: string) => `/academic-catalog/terms/${termCode}/priority-groups`
const cookieFrom = (response: Response) =>
  (response.headers.get('set-cookie') ?? '').split(';')[0] ?? ''

describe('academic catalog (integration: Postgres + Redis)', () => {
  let app: INestApplication
  let prisma: PrismaService
  let baseUrl: string
  let cookie: string
  let sequence = 0
  const suffix = randomUUID().slice(0, 8)
  const ids = {
    priorityGroups: [] as number[],
    cohorts: [] as number[],
    students: [] as number[],
    users: [] as number[],
    feeSchedules: [] as number[],
    slots: [] as number[],
  }
  const key = () => `${suffix}${++sequence}`

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile()
    app = moduleRef.createNestApplication()
    app.setGlobalPrefix('api')
    await app.init()
    await app.listen(0)
    const address = (app.getHttpServer() as { address(): AddressInfo | null }).address()
    baseUrl = `http://127.0.0.1:${address?.port ?? 3001}/api`
    prisma = app.get(PrismaService)

    const login = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: 'pdt.hang', password: PASSWORD }),
    })
    expect(login.status).toBe(200)
    cookie = cookieFrom(login)
  })

  afterAll(async () => {
    await prisma.studentPriorityGroup.deleteMany({
      where: { studentId: { in: ids.students } },
    })
    await prisma.registrationSlot.deleteMany({ where: { id: { in: ids.slots } } })
    await prisma.feeSchedule.deleteMany({ where: { id: { in: ids.feeSchedules } } })
    await prisma.student.deleteMany({ where: { id: { in: ids.students } } })
    await prisma.user.deleteMany({ where: { id: { in: ids.users } } })
    await prisma.cohort.deleteMany({ where: { id: { in: ids.cohorts } } })
    await prisma.termPriorityGroup.deleteMany({
      where: { priorityGroupId: { in: ids.priorityGroups } },
    })
    await prisma.priorityGroup.deleteMany({ where: { id: { in: ids.priorityGroups } } })
    await app.close()
  })

  const send = (method: string, path: string, body?: unknown, withCookie = true) =>
    fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        'content-type': 'application/json',
        ...(withCookie ? { cookie } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })

  const read = async (termCode?: string) => {
    const response = await send(
      'GET',
      `/academic-catalog${termCode ? `?termCode=${termCode}` : ''}`,
    )
    expect(response.status).toBe(200)
    return (await response.json()) as Catalog
  }

  const createGroup = async (discountRate = 10) => {
    const response = await send('POST', groupsOf(NEXT), {
      code: `W41PG${key()}`,
      name: `Nhóm thử ${discountRate}%`,
      discountRate,
    })
    expect(response.status).toBe(201)
    const group = (await response.json()) as PriorityGroupRow
    ids.priorityGroups.push(group.id)
    return group
  }

  const createCohortRow = async () => {
    const response = await send('POST', '/academic-catalog/cohorts', {
      code: `W41C${key()}`,
      // admissionYear is unique, so each temporary cohort needs its own year.
      admissionYear: 2100 + sequence,
    })
    expect(response.status).toBe(201)
    const cohort = (await response.json()) as CohortRow
    ids.cohorts.push(cohort.id)
    return cohort
  }

  const makeStudent = async (cohortId: number) => {
    const tag = key()
    const system = await prisma.trainingSystem.findFirstOrThrow({ where: { code: 'CQUI' } })
    const user = await prisma.user.create({
      data: {
        username: `w41u${tag}`,
        passwordHash: 'unused',
        fullName: 'Sinh viên thử W41',
        roles: [Role.STUDENT],
        mustChangePassword: false,
      },
    })
    ids.users.push(user.id)
    const student = await prisma.student.create({
      data: {
        studentCode: `W41S${tag}`,
        userId: user.id,
        fullName: 'Sinh viên thử W41',
        cohortId,
        trainingSystemId: system.id,
      },
    })
    ids.students.push(student.id)
    return student
  }

  it('HS-02/QV-01: integer rate bounds, student count and groups listed from the largest rate', async () => {
    const group = await createGroup(100)
    const student = await makeStudent((await createCohortRow()).id)
    await prisma.studentPriorityGroup.create({
      data: { studentId: student.id, priorityGroupId: group.id },
    })

    const catalog = await read()
    // Without a chosen term the page opens on the next term to open.
    expect(catalog.term).toMatchObject({ code: NEXT, phase: TermPhase.PREPARATION })
    const codes = catalog.terms.map((term) => term.code)
    expect(codes).toEqual([...codes].sort().reverse())
    const row = catalog.priorityGroups.find((item) => item.id === group.id)!
    expect(row.studentCount).toBe(1)
    expect(row.discountRate).toBe(100)
    const rates = catalog.priorityGroups.map((item) => item.discountRate)
    expect(rates).toEqual([...rates].sort((a, b) => b - a))

    const bad = await send('POST', groupsOf(NEXT), {
      code: `W41BAD${key()}`,
      name: 'Sai tỉ lệ',
      discountRate: 100.5,
    })
    expect(bad.status).toBe(400)
    expect(((await bad.json()) as ApiErrorBody).code).toBe('INVALID_DISCOUNT_RATE')
    const zero = await send('POST', groupsOf(NEXT), {
      code: `W41ZERO${key()}`,
      name: 'Giảm 0%',
      discountRate: 0,
    })
    expect(zero.status).toBe(201)
    ids.priorityGroups.push(((await zero.json()) as PriorityGroupRow).id)

    const logs = await prisma.auditLog.findMany({
      where: { entityType: 'PriorityGroup', entityId: String(group.id) },
    })
    expect(logs.some((log) => log.action === 'PRIORITY_GROUP_CREATE')).toBe(true)
  })

  it('HS-02: a group with students cannot be deleted; a rate edit does not rewrite old debt', async () => {
    const group = await createGroup()
    const student = await makeStudent((await createCohortRow()).id)
    await prisma.studentPriorityGroup.create({
      data: { studentId: student.id, priorityGroupId: group.id },
    })

    const blocked = await send('DELETE', `${groupsOf(NEXT)}/${group.id}`)
    expect(blocked.status).toBe(409)
    const error = (await blocked.json()) as ApiErrorBody
    expect(error.code).toBe('PRIORITY_GROUP_IN_USE')
    expect(error.message).toContain('1 sinh viên')

    await prisma.studentPriorityGroup.delete({
      where: { studentId_priorityGroupId: { studentId: student.id, priorityGroupId: group.id } },
    })
    expect((await send('DELETE', `${groupsOf(NEXT)}/${group.id}`)).status).toBe(200)
    expect(
      await prisma.auditLog.findFirst({
        where: {
          entityType: 'PriorityGroup',
          entityId: String(group.id),
          action: 'PRIORITY_GROUP_DELETE',
        },
      }),
    ).not.toBeNull()

    // The group itself goes with its last term.
    expect(await prisma.priorityGroup.count({ where: { id: group.id } })).toBe(0)

    const lietSi = (await read(NEXT)).priorityGroups.find((item) => item.code === 'LIET_SI')!
    const before = await prisma.ledgerEntry.findFirstOrThrow({
      where: { type: 'DISCOUNT', discountRate: 80 },
    })
    const path = `${groupsOf(NEXT)}/${lietSi.id}`
    const edited = await send('PATCH', path, { name: lietSi.name, discountRate: 79 })
    expect(edited.status).toBe(200)
    try {
      const after = await prisma.ledgerEntry.findUniqueOrThrow({ where: { id: before.id } })
      expect(after.discountRate).toBe(80)
      expect(after.amount).toBe(before.amount)
      const log = await prisma.auditLog.findFirstOrThrow({
        where: {
          entityType: 'PriorityGroup',
          entityId: String(lietSi.id),
          action: 'PRIORITY_GROUP_UPDATE',
        },
        orderBy: { id: 'desc' },
      })
      expect(log.payload).toMatchObject({
        before: { termCode: NEXT, discountRate: 80 },
        after: { termCode: NEXT, discountRate: 79 },
      })
    } finally {
      await send('PATCH', path, { name: lietSi.name, discountRate: lietSi.discountRate })
    }
  })

  it('ADR-0038: a change in one term stays in that term', async () => {
    const lietSi = (await read(NEXT)).priorityGroups.find((item) => item.code === 'LIET_SI')!
    const rows = () =>
      prisma.termPriorityGroup.findMany({
        where: { term: { termCode: { not: NEXT } } },
        orderBy: [{ termId: 'asc' }, { priorityGroupId: 'asc' }],
      })
    const others = await rows()
    const path = `${groupsOf(NEXT)}/${lietSi.id}`
    // 20262 is in Đăng ký during this whole test, and does not hold 20263 back.
    expect((await read(OPEN)).term?.phase).toBe(TermPhase.REGISTRATION)
    try {
      const renamed = await send('PATCH', path, {
        code: 'IGNORED',
        name: 'Tên mới',
        discountRate: 75,
      })
      expect(renamed.status).toBe(200)
      expect((await read(NEXT)).priorityGroups.find((item) => item.id === lietSi.id)).toEqual({
        ...lietSi,
        name: 'Tên mới',
        discountRate: 75,
      })
      const added = await createGroup()
      expect(await rows()).toEqual(others)
      expect((await read(OPEN)).priorityGroups.map((item) => item.id)).not.toContain(added.id)
    } finally {
      await send('PATCH', path, { name: lietSi.name, discountRate: lietSi.discountRate })
    }
    expect((await send('GET', '/academic-catalog?termCode=99999')).status).toBe(404)
  })

  it('ADR-0038: a code names one group in every term', async () => {
    const group = await createGroup()
    const again = { code: group.code, name: 'Trùng mã', discountRate: 5 }
    const duplicate = await send('POST', groupsOf(NEXT), again)
    expect(duplicate.status).toBe(409)
    expect(((await duplicate.json()) as ApiErrorBody).code).toBe('CODE_EXISTS')

    // The group lives on in another term, so the same code brings the same group back.
    const open = await prisma.term.findUniqueOrThrow({ where: { termCode: OPEN } })
    await prisma.termPriorityGroup.create({
      data: { termId: open.id, priorityGroupId: group.id, name: group.name, discountRate: 10 },
    })
    expect((await send('DELETE', `${groupsOf(NEXT)}/${group.id}`)).status).toBe(200)
    const back = await send('POST', groupsOf(NEXT), again)
    expect(back.status).toBe(201)
    expect(((await back.json()) as PriorityGroupRow).id).toBe(group.id)
  })

  it('ADR-0038: a new term starts with a copy of the table of the term before it', async () => {
    const group = await createGroup(35)
    const previous = await prisma.term.findUniqueOrThrow({ where: { termCode: NEXT } })
    const { id: _id, termCode: _code, ...milestones } = previous
    const year = await prisma.academicYear.create({ data: { startYear: 7000 } })
    try {
      const created = await prisma.term.create({
        data: { ...milestones, academicYearId: year.id, type: 'FIRST', termCode: '20271' },
      })
      const table = async (termId: number) =>
        (
          await prisma.termPriorityGroup.findMany({
            where: { termId },
            orderBy: { priorityGroupId: 'asc' },
          })
        ).map(({ termId: _termId, ...row }) => row)
      const copied = await table(created.id)
      expect(copied).toContainEqual({
        priorityGroupId: group.id,
        name: group.name,
        discountRate: 35,
      })
      expect(copied).toEqual(await table(previous.id))

      // From here on the two tables are separate.
      const path = `${groupsOf(NEXT)}/${group.id}`
      expect((await send('PATCH', path, { name: group.name, discountRate: 36 })).status).toBe(200)
      expect(await table(created.id)).toEqual(copied)
    } finally {
      await prisma.term.deleteMany({ where: { termCode: '20271' } })
      await prisma.academicYear.delete({ where: { id: year.id } })
    }
  })

  const expectReadOnly = async (termCode: string, group: PriorityGroupRow) => {
    const before = (await read(termCode)).priorityGroups
    const edit = { name: 'Đổi tên', discountRate: 90 }
    const path = `${groupsOf(termCode)}/${group.id}`
    for (const response of [
      await send('POST', groupsOf(termCode), { ...edit, code: `W41L${key()}` }),
      await send('PATCH', path, edit),
      await send('DELETE', path),
    ]) {
      expect(response.status).toBe(409)
      const error = (await response.json()) as ApiErrorBody
      expect(error.code).toBe('PRIORITY_GROUPS_LOCKED')
      expect(error.message).toContain(termCode)
    }
    expect((await read(termCode)).priorityGroups).toEqual(before)
  }

  it('HS-02: the table of a term past Chuẩn bị is read-only', async () => {
    const group = (await read(OPEN)).priorityGroups[0]!
    const term = await prisma.term.findUniqueOrThrow({ where: { termCode: OPEN } })
    try {
      // With and without a lock: terms from before ADR-0038 were never locked.
      for (const priorityGroupsLockedAt of [term.priorityGroupsLockedAt, null]) {
        for (const phase of [
          TermPhase.REGISTRATION,
          TermPhase.ADJUSTMENT,
          TermPhase.IN_PROGRESS,
          TermPhase.CLOSED,
        ]) {
          await prisma.term.update({
            where: { id: term.id },
            data: { phase, priorityGroupsLockedAt },
          })
          await expectReadOnly(OPEN, group)
        }
      }
    } finally {
      await prisma.term.update({
        where: { id: term.id },
        data: { phase: term.phase, priorityGroupsLockedAt: term.priorityGroupsLockedAt },
      })
    }
    // Cohorts carry no discount, so they stay editable while a term is open.
    await createCohortRow()
  })

  it('HS-02/ADR-0038: a lock freezes the table of its own term only', async () => {
    const group = await createGroup()
    const lock = (termCode: string) => send('PUT', `${groupsOf(termCode)}/lock`)
    const startedAt = new Date()
    expect((await read(NEXT)).term?.priorityGroupsLockedAt).toBeNull()

    const started = await prisma.term.findFirstOrThrow({
      where: { phase: TermPhase.IN_PROGRESS, priorityGroupsLockedAt: null },
    })
    const tooLate = await lock(started.termCode)
    expect(tooLate.status).toBe(409)
    expect(((await tooLate.json()) as ApiErrorBody).code).toBe('PRIORITY_GROUPS_TERM_NOT_PREPARING')
    expect((await lock('99999')).status).toBe(404)

    const previous = await prisma.term.findUniqueOrThrow({ where: { termCode: NEXT } })
    const { id: _id, termCode: _code, ...milestones } = previous
    const year = await prisma.academicYear.create({ data: { startYear: 7000 } })
    try {
      // A second term in Chuẩn bị shows that the lock does not reach it.
      await prisma.term.create({
        data: { ...milestones, academicYearId: year.id, type: 'FIRST', termCode: '20271' },
      })
      const responses = await Promise.all([lock(NEXT), lock(NEXT)])
      expect(responses.map((response) => response.status)).toEqual([200, 200])
      const [first, second] = (await Promise.all(responses.map((response) => response.json()))) as {
        termCode: string
        lockedAt: string
      }[]
      expect(first).toEqual(second)
      expect(first!.termCode).toBe(NEXT)

      // The audit log is append-only, so a rerun on the same database still holds older locks.
      const logs = await prisma.auditLog.findMany({
        where: { action: 'PRIORITY_GROUPS_LOCK', entityId: NEXT, createdAt: { gte: startedAt } },
      })
      expect(logs).toHaveLength(1)
      expect((logs[0]!.payload as { groups: unknown[] }).groups).toContainEqual({
        id: group.id,
        code: group.code,
        name: group.name,
        discountRate: group.discountRate,
      })

      expect((await read(NEXT)).term?.priorityGroupsLockedAt).toBe(first!.lockedAt)
      await expectReadOnly(NEXT, group)

      const other = await read('20271')
      expect(other.term?.priorityGroupsLockedAt).toBeNull()
      const path = `${groupsOf('20271')}/${group.id}`
      expect((await send('PATCH', path, { name: 'Riêng 20271', discountRate: 90 })).status).toBe(
        200,
      )
      expect((await read(NEXT)).priorityGroups.find((item) => item.id === group.id)).toMatchObject({
        name: group.name,
        discountRate: group.discountRate,
      })
    } finally {
      await prisma.term.deleteMany({ where: { termCode: '20271' } })
      await prisma.academicYear.delete({ where: { id: year.id } })
      await prisma.term.update({
        where: { termCode: NEXT },
        data: { priorityGroupsLockedAt: null },
      })
    }
  })

  it('HS-15: cohorts can be edited and cannot be deleted', async () => {
    const cohort = await createCohortRow()
    expect(
      (
        await send('PATCH', `/academic-catalog/cohorts/${cohort.id}`, {
          code: `${cohort.code}M`,
          admissionYear: 2027,
        })
      ).status,
    ).toBe(200)
    expect((await send('DELETE', `/academic-catalog/cohorts/${cohort.id}`)).status).toBe(404)
    expect(await prisma.cohort.count({ where: { id: cohort.id } })).toBe(1)
  })

  it('QV-01: a student session cannot change the catalog', async () => {
    const studentLogin = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: '24520001', password: PASSWORD }),
    })
    const studentCookie = cookieFrom(studentLogin)
    const denied = await fetch(`${baseUrl}/academic-catalog/cohorts`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: studentCookie },
      body: JSON.stringify({ code: `W41DENY${key()}`, admissionYear: 2026 }),
    })
    expect(denied.status).toBe(403)
    expect(((await denied.json()) as ApiErrorBody).code).toBe('FORBIDDEN')
    const deniedLock = await fetch(`${baseUrl}${groupsOf(NEXT)}/lock`, {
      method: 'PUT',
      headers: { cookie: studentCookie },
    })
    expect(deniedLock.status).toBe(403)
  })
})
