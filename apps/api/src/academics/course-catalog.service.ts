import { HttpException, Injectable } from '@nestjs/common'

import { PrismaService } from '../prisma/prisma.service'
import { CourseType, PrerequisiteType } from '../generated/prisma/enums'
import type { Actor } from './academics.service'
import {
  decodeCatalog,
  lockCatalogTerm,
  lockCourseCatalog,
  readDraftCatalog,
  type CatalogCourse,
} from './course-catalog'
import { readCurricula } from './curriculum.service'

function fail(code: string, message: string, status = 400, field?: string): never {
  throw new HttpException(
    { code, message, ...(field && { fieldErrors: { [field]: message } }) },
    status,
  )
}

const idIsValid = (id: unknown): id is number =>
  typeof id === 'number' && Number.isInteger(id) && id > 0 && id <= 2147483647

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

function parseCourse(body: unknown) {
  const input = record(body)
  const code = typeof input.code === 'string' ? input.code.trim().toUpperCase() : ''
  const name = typeof input.name === 'string' ? input.name.trim() : ''
  const { type, totalPeriods } = input
  const companionTheoryCourseId = input.companionTheoryCourseId ?? null
  const equivalenceId = input.equivalenceId ?? null
  const newEquivalenceName =
    typeof input.newEquivalenceName === 'string' ? input.newEquivalenceName.trim() : ''
  if (!code || /\s/.test(code))
    fail('INVALID_COURSE_CODE', 'Nhập mã môn học không chứa khoảng trắng.', 400, 'code')
  if (!name) fail('INVALID_COURSE_NAME', 'Nhập tên môn học.', 400, 'name')
  if (type !== CourseType.THEORY && type !== CourseType.PRACTICE)
    fail('INVALID_COURSE_TYPE', 'Chọn loại môn học LT hoặc TH.', 400, 'type')
  const periodsPerCredit = type === CourseType.THEORY ? 15 : 30
  if (!idIsValid(totalPeriods) || totalPeriods % periodsPerCredit !== 0)
    fail(
      'INVALID_COURSE_PERIODS',
      `Số tiết phải là bội số dương của ${periodsPerCredit}.`,
      400,
      'totalPeriods',
    )
  if (
    companionTheoryCourseId !== null &&
    (!idIsValid(companionTheoryCourseId) || type !== CourseType.PRACTICE)
  )
    fail(
      'INVALID_COURSE_COMPANION',
      'Chỉ môn TH được chọn một môn LT đi kèm.',
      400,
      'companionTheoryCourseId',
    )
  if (input.newEquivalenceName !== undefined && !newEquivalenceName)
    fail('INVALID_COURSE_EQUIVALENCE', 'Nhập tên nhóm tương đương.', 400, 'equivalenceId')
  if (
    (equivalenceId !== null && !idIsValid(equivalenceId)) ||
    (equivalenceId !== null && newEquivalenceName)
  )
    fail('INVALID_COURSE_EQUIVALENCE', 'Chọn hoặc tạo một nhóm tương đương.', 400, 'equivalenceId')
  if (!Array.isArray(input.prerequisites))
    fail('INVALID_COURSE_PREREQUISITES', 'Danh sách điều kiện không hợp lệ.', 400, 'prerequisites')
  const seen = new Set<number>()
  const prerequisites = input.prerequisites.map((value: unknown) => {
    const { prerequisiteCourseId, type } = record(value)
    if (
      !idIsValid(prerequisiteCourseId) ||
      seen.has(prerequisiteCourseId) ||
      (type !== PrerequisiteType.REQUIRED_PASS && type !== PrerequisiteType.REQUIRED_ATTEMPT)
    )
      fail(
        'INVALID_COURSE_PREREQUISITES',
        'Chọn mỗi môn điều kiện một lần và chọn loại điều kiện.',
        400,
        'prerequisites',
      )
    seen.add(prerequisiteCourseId)
    return { prerequisiteCourseId, type }
  })
  return {
    code,
    name,
    type,
    totalPeriods,
    credits: totalPeriods / periodsPerCredit,
    companionTheoryCourseId,
    equivalenceId,
    newEquivalenceName,
    prerequisites,
  }
}

/** Equivalence groups are graph vertices because registration inherits all of their conditions. */
function assertAcyclic(courses: CatalogCourse[], field: string) {
  const group = (course: CatalogCourse) =>
    course.equivalenceId === null ? course.id : -course.equivalenceId
  const byId = new Map(courses.map((course) => [course.id, course]))
  const graph = new Map<number, Set<number>>()
  const labels = new Map<number, string>()
  for (const course of courses) {
    const key = group(course)
    labels.set(key, labels.has(key) ? `${labels.get(key)} / ${course.code}` : course.code)
    const edges = graph.get(key) ?? new Set<number>()
    for (const prerequisite of course.prerequisites)
      edges.add(group(byId.get(prerequisite.prerequisiteCourseId)!))
    graph.set(key, edges)
  }
  const visiting = new Set<number>()
  const visited = new Set<number>()
  function visit(key: number) {
    if (visited.has(key)) return
    if (visiting.has(key)) {
      const cycle = [...visiting].slice([...visiting].indexOf(key)).concat(key)
      fail(
        'COURSE_PREREQUISITE_CYCLE',
        `Điều kiện tạo chu kỳ: ${cycle.map((id) => labels.get(id)).join(' → ')}.`,
        409,
        field,
      )
    }
    visiting.add(key)
    for (const edge of graph.get(key)!) visit(edge)
    visiting.delete(key)
    visited.add(key)
  }
  for (const key of graph.keys()) visit(key)
}

@Injectable()
export class CourseCatalogService {
  constructor(private readonly prisma: PrismaService) {}

  async list(termCode?: string) {
    return this.prisma.$transaction(
      async (tx) => {
        const terms = await tx.term.findMany({
          orderBy: { registrationStartAt: 'desc' },
          select: {
            termCode: true,
            phase: true,
            registrationStartAt: true,
            catalogSnapshot: { select: { lockedAt: true } },
          },
        })
        const term = termCode ? terms.find((row) => row.termCode === termCode) : undefined
        if (termCode && !term) fail('TERM_NOT_FOUND', 'Không tìm thấy học kỳ.', 404)
        const locked = term?.catalogSnapshot
          ? await tx.termCourseCatalog.findFirstOrThrow({ where: { term: { termCode } } })
          : null
        return {
          ...(locked ? decodeCatalog(locked.snapshot) : await readDraftCatalog(tx)),
          lockedAt: locked?.lockedAt ?? null,
          terms: terms.map(({ termCode, phase, registrationStartAt, catalogSnapshot }) => ({
            code: termCode,
            phase,
            registrationStartAt,
            lockedAt: catalogSnapshot?.lockedAt ?? null,
          })),
        }
      },
      { isolationLevel: 'RepeatableRead' },
    )
  }

  async save(id: number | null, body: unknown, actor: Actor) {
    const { newEquivalenceName, prerequisites, ...input } = parseCourse(body)
    if (id !== null && !idIsValid(id)) fail('COURSE_NOT_FOUND', 'Không tìm thấy môn học.', 404)
    return this.prisma.$transaction(async (tx) => {
      await lockCourseCatalog(tx)
      const draft = await readDraftCatalog(tx)
      const current = draft.courses.find((course) => course.id === id)
      if (id !== null && !current) fail('COURSE_NOT_FOUND', 'Không tìm thấy môn học.', 404)
      const companion = draft.courses.find((course) => course.id === input.companionTheoryCourseId)
      const practice =
        current && draft.courses.find((course) => course.companionTheoryCourseId === current.id)
      if (input.companionTheoryCourseId !== null) {
        if (!companion || companion.type !== CourseType.THEORY || companion.id === id)
          fail(
            'INVALID_COURSE_COMPANION',
            'Chọn một môn LT khác còn tồn tại.',
            400,
            'companionTheoryCourseId',
          )
        if (
          draft.courses.some(
            (course) => course.companionTheoryCourseId === companion.id && course.id !== id,
          )
        )
          fail(
            'COURSE_COMPANION_ALREADY_PAIRED',
            'Môn LT đã có môn TH đi kèm.',
            409,
            'companionTheoryCourseId',
          )
        if (input.code !== `${companion.code}TH`)
          fail(
            'INVALID_COURSE_COMPANION_CODE',
            `Mã môn TH đi kèm phải là ${companion.code}TH.`,
            400,
            'code',
          )
      }
      if (
        input.type === CourseType.PRACTICE &&
        !companion &&
        draft.courses.some(
          (course) =>
            course.id !== id &&
            course.type === CourseType.THEORY &&
            input.code === `${course.code}TH`,
        )
      )
        fail(
          'INVALID_COURSE_COMPANION_CODE',
          'Môn TH độc lập cần mã riêng, khác mã TH đi kèm.',
          400,
          'code',
        )
      if (practice && input.type !== CourseType.THEORY)
        fail('COURSE_COMPANION_ALREADY_PAIRED', 'Gỡ cặp LT–TH trước khi đổi loại môn.', 409, 'type')
      const practiceCode = practice && current?.code !== input.code ? `${input.code}TH` : null
      if (
        draft.courses.some(
          (course) =>
            (course.id !== id && course.code === input.code) ||
            (practiceCode !== null && course.id !== practice?.id && course.code === practiceCode),
        )
      )
        fail('COURSE_CODE_EXISTS', 'Mã môn hoặc mã TH đi kèm đã được sử dụng.', 409, 'code')

      const courseIds = new Set(draft.courses.map((course) => course.id))
      if (prerequisites.some(({ prerequisiteCourseId }) => prerequisiteCourseId === id))
        fail(
          'COURSE_PREREQUISITE_CYCLE',
          `Điều kiện tạo chu kỳ: ${input.code} → ${input.code}.`,
          409,
          'prerequisites',
        )
      if (prerequisites.some(({ prerequisiteCourseId }) => !courseIds.has(prerequisiteCourseId)))
        fail('INVALID_COURSE_PREREQUISITES', 'Môn điều kiện không tồn tại.', 400, 'prerequisites')
      if (
        input.equivalenceId !== null &&
        !draft.equivalences.some((group) => group.id === input.equivalenceId)
      )
        fail('INVALID_COURSE_EQUIVALENCE', 'Nhóm tương đương không tồn tại.', 400, 'equivalenceId')
      if (
        newEquivalenceName &&
        draft.equivalences.some((group) => group.name === newEquivalenceName)
      )
        fail('COURSE_EQUIVALENCE_EXISTS', 'Nhóm tương đương đã tồn tại.', 409, 'equivalenceId')

      const newGroup = newEquivalenceName
        ? await tx.courseEquivalence.create({ data: { name: newEquivalenceName } })
        : null
      const data = { ...input, equivalenceId: newGroup?.id ?? input.equivalenceId }
      const proposed = { id: id ?? 0, ...data, prerequisites }
      const conditionsChanged =
        !current ||
        current.prerequisites.length !== prerequisites.length ||
        prerequisites.some(
          (entry) =>
            !current.prerequisites.some(
              (prior) =>
                entry.prerequisiteCourseId === prior.prerequisiteCourseId &&
                entry.type === prior.type,
            ),
        )
      assertAcyclic(
        [
          ...draft.courses
            .filter((course) => course.id !== id)
            .map((course) =>
              practiceCode && course.id === practice?.id
                ? { ...course, code: practiceCode }
                : course,
            ),
          proposed,
        ],
        conditionsChanged ? 'prerequisites' : 'equivalenceId',
      )
      const saved =
        id === null
          ? await tx.course.create({ data })
          : await tx.course.update({ where: { id }, data })
      if (practice && practiceCode)
        await tx.course.update({ where: { id: practice.id }, data: { code: practiceCode } })
      if (id !== null) await tx.prerequisite.deleteMany({ where: { courseId: id } })
      if (prerequisites.length > 0)
        await tx.prerequisite.createMany({
          data: prerequisites.map((prerequisite) => ({ courseId: saved.id, ...prerequisite })),
        })
      await tx.auditLog.create({
        data: {
          actorId: actor.userId,
          requestId: actor.requestId,
          ip: actor.ip,
          action: id === null ? 'course.create' : 'course.update',
          entityType: 'Course',
          entityId: String(saved.id),
          payload: {
            before: current ?? null,
            after: { ...proposed, id: saved.id },
            companionRename:
              practice && practiceCode
                ? { id: practice.id, before: practice.code, after: practiceCode }
                : null,
          },
        },
      })
      return { id: saved.id, code: saved.code }
    })
  }

  async lock(code: string, actor: Actor) {
    return this.prisma.$transaction(async (tx) => {
      await lockCourseCatalog(tx)
      const term = await tx.term.findUnique({ where: { termCode: code }, select: { id: true } })
      if (!term) fail('TERM_NOT_FOUND', 'Không tìm thấy học kỳ.', 404)
      await lockCatalogTerm(tx, term.id)
      const { phase, catalogSnapshot } = await tx.term.findUniqueOrThrow({
        where: { id: term.id },
        select: { phase: true, catalogSnapshot: { select: { lockedAt: true } } },
      })
      if (catalogSnapshot) return { termCode: code, lockedAt: catalogSnapshot.lockedAt }
      if (phase !== 'PREPARATION')
        fail(
          'COURSE_CATALOG_TERM_NOT_PREPARING',
          'Chỉ chốt danh mục cho học kỳ đang chuẩn bị.',
          409,
        )
      const snapshot = await readDraftCatalog(tx)
      assertAcyclic(snapshot.courses, 'prerequisites')
      const courses = new Map(snapshot.courses.map((course) => [course.id, course]))
      const sections = await tx.courseSection.findMany({
        where: { offeredCourse: { termId: term.id }, closedAt: null },
        select: {
          code: true,
          offeredCourse: { select: { courseId: true } },
          parentSection: {
            select: { offeredCourse: { select: { courseId: true, termId: true } } },
          },
        },
      })
      const inconsistent = sections.filter((section) => {
        const expectedParent = courses.get(section.offeredCourse.courseId)!.companionTheoryCourseId
        const parent = section.parentSection?.offeredCourse
        return (
          expectedParent !== (parent?.courseId ?? null) || (parent && parent.termId !== term.id)
        )
      })
      if (inconsistent.length > 0)
        fail(
          'COURSE_CATALOG_TIMETABLE_CONFLICT',
          `Sửa thời khoá biểu để khớp cặp LT–TH trước khi chốt: ${inconsistent.map((row) => row.code).join(', ')}.`,
          409,
        )
      const locked = await tx.termCourseCatalog.create({
        data: { termId: term.id, snapshot, curricula: await readCurricula(tx) },
      })
      await tx.auditLog.create({
        data: {
          actorId: actor.userId,
          requestId: actor.requestId,
          ip: actor.ip,
          action: 'course_catalog.lock',
          entityType: 'Term',
          entityId: code,
          payload: {
            courseCount: snapshot.courses.length,
            lockedAt: locked.lockedAt.toISOString(),
          },
        },
      })
      return { termCode: code, lockedAt: locked.lockedAt }
    })
  }
}
