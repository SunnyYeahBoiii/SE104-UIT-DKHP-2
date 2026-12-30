import { HttpException, Injectable } from '@nestjs/common'

import { PrismaService } from '../prisma/prisma.service'
import type { Prisma } from '../generated/prisma/client'
import type { Actor } from './academics.service'
import {
  CourseType,
  decodeCatalog,
  lockCatalogTerm,
  lockCourseCatalog,
  PrerequisiteType,
  sortCourses,
  type CatalogCourse,
} from './course-catalog'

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
  const { type, credits } = input
  const companionTheoryCourseId = input.companionTheoryCourseId ?? null
  const equivalentCourseIds =
    input.equivalentCourseIds === undefined ? [] : input.equivalentCourseIds
  if (!code || /\s/.test(code))
    fail('INVALID_COURSE_CODE', 'Nhập mã môn học không chứa khoảng trắng.', 400, 'code')
  if (!name) fail('INVALID_COURSE_NAME', 'Nhập tên môn học.', 400, 'name')
  if (type !== CourseType.THEORY && type !== CourseType.PRACTICE)
    fail('INVALID_COURSE_TYPE', 'Chọn loại môn học LT hoặc TH.', 400, 'type')
  const periodsPerCredit = type === CourseType.THEORY ? 15 : 30
  if (!idIsValid(credits) || !idIsValid(credits * periodsPerCredit))
    fail('INVALID_COURSE_CREDITS', 'Số tín chỉ phải là số nguyên dương.', 400, 'credits')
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
  if (
    !Array.isArray(equivalentCourseIds) ||
    !equivalentCourseIds.every(idIsValid) ||
    new Set(equivalentCourseIds).size !== equivalentCourseIds.length ||
    'equivalenceId' in input ||
    'newEquivalenceName' in input
  )
    fail(
      'INVALID_COURSE_EQUIVALENCE',
      'Chọn mỗi môn tương đương một lần.',
      400,
      'equivalentCourseIds',
    )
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
    totalPeriods: credits * periodsPerCredit,
    credits,
    companionTheoryCourseId,
    equivalentCourseIds,
    prerequisites,
  }
}

/** Match prerequisiteConditions: inherit only the explicitly listed courses' conditions. */
export function assertAcyclic(courses: CatalogCourse[], field: string) {
  const byId = new Map(courses.map((course) => [course.id, course]))
  const graph = new Map<number, Set<number>>()
  for (const course of courses) {
    const edges = new Set<number>()
    for (const id of [course.id, ...course.equivalentCourseIds]) {
      for (const row of byId.get(id)!.prerequisites) edges.add(row.prerequisiteCourseId)
    }
    graph.set(course.id, edges)
  }
  const visiting = new Set<number>()
  const visited = new Set<number>()
  function visit(key: number) {
    if (visited.has(key)) return
    if (visiting.has(key)) {
      const cycle = [...visiting].slice([...visiting].indexOf(key)).concat(key)
      fail(
        'COURSE_PREREQUISITE_CYCLE',
        `Điều kiện tạo chu kỳ: ${cycle.map((id) => byId.get(id)?.code).join(' → ')}.`,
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

  /** The list of one term. Without a code: the next term to open, the one staff are preparing. */
  async list(termCode?: string) {
    const rows = await this.prisma.term.findMany({
      orderBy: { termCode: 'desc' },
      select: {
        id: true,
        termCode: true,
        phase: true,
        registrationStartAt: true,
        catalogSnapshot: { select: { lockedAt: true } },
      },
    })
    const selected = termCode
      ? rows.find((row) => row.termCode === termCode)
      : (rows.findLast((row) => row.phase === 'PREPARATION') ?? rows[0])
    if (termCode && !selected) fail('TERM_NOT_FOUND', 'Không tìm thấy học kỳ.', 404)
    const toTerm = (row: (typeof rows)[number]) => ({
      code: row.termCode,
      phase: row.phase,
      registrationStartAt: row.registrationStartAt,
      lockedAt: row.catalogSnapshot?.lockedAt ?? null,
    })
    const copy = selected
      ? await this.prisma.termCourseCatalog.findUniqueOrThrow({ where: { termId: selected.id } })
      : null
    return {
      courses: copy ? decodeCatalog(copy.snapshot).courses : [],
      term: selected ? toTerm(selected) : null,
      terms: rows.map(toTerm),
    }
  }

  async save(termCode: string, id: number | null, body: unknown, actor: Actor) {
    const { equivalentCourseIds, prerequisites, ...input } = parseCourse(body)
    if (id !== null && !idIsValid(id)) fail('COURSE_NOT_FOUND', 'Không tìm thấy môn học.', 404)
    return this.prisma.$transaction(async (tx) => {
      const { termId, courses } = await this.editableTerm(tx, termCode)
      const current = courses.find((course) => course.id === id)
      if (id !== null && !current) fail('COURSE_NOT_FOUND', 'Không tìm thấy môn học.', 404)
      const companion = courses.find((course) => course.id === input.companionTheoryCourseId)
      const practice =
        current && courses.find((course) => course.companionTheoryCourseId === current.id)
      if (input.companionTheoryCourseId !== null) {
        if (!companion || companion.type !== CourseType.THEORY || companion.id === id)
          fail(
            'INVALID_COURSE_COMPANION',
            'Chọn một môn LT khác còn tồn tại.',
            400,
            'companionTheoryCourseId',
          )
        if (
          courses.some(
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
        courses.some(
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
        courses.some(
          (course) =>
            (course.id !== id && course.code === input.code) ||
            (practiceCode !== null && course.id !== practice?.id && course.code === practiceCode),
        )
      )
        fail('COURSE_CODE_EXISTS', 'Mã môn hoặc mã TH đi kèm đã được sử dụng.', 409, 'code')

      const courseIds = new Set(courses.map((course) => course.id))
      if (prerequisites.some(({ prerequisiteCourseId }) => prerequisiteCourseId === id))
        fail(
          'COURSE_PREREQUISITE_CYCLE',
          `Điều kiện tạo chu kỳ: ${input.code} → ${input.code}.`,
          409,
          'prerequisites',
        )
      if (prerequisites.some(({ prerequisiteCourseId }) => !courseIds.has(prerequisiteCourseId)))
        fail('INVALID_COURSE_PREREQUISITES', 'Môn điều kiện không tồn tại.', 400, 'prerequisites')
      if (equivalentCourseIds.some((target) => target === id || !courseIds.has(target)))
        fail(
          'INVALID_COURSE_EQUIVALENCE',
          'Chọn môn khác có trong danh sách của kỳ này.',
          400,
          'equivalentCourseIds',
        )
      const proposed = { id: id ?? 0, ...input, prerequisites, equivalentCourseIds }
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
      const others = courses
        .filter((course) => course.id !== id)
        .map((course) =>
          practiceCode && course.id === practice?.id ? { ...course, code: practiceCode } : course,
        )
      assertAcyclic(
        [...others, proposed],
        conditionsChanged ? 'prerequisites' : 'equivalentCourseIds',
      )
      const savedId = await this.saveIdentity(tx, courses, current, input)
      if (practice && practiceCode)
        await this.saveIdentity(tx, courses, practice, { code: practiceCode, name: practice.name })
      const saved = { ...proposed, id: savedId }
      await tx.termCourseCatalog.update({
        where: { termId },
        data: { snapshot: { courses: sortCourses([...others, saved]) } },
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
            termCode,
            before: current ?? null,
            after: saved,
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

  /** DT-18: only the term's own state decides, so an open term never blocks preparing the next one. */
  private async editableTerm(tx: Prisma.TransactionClient, termCode: string) {
    await lockCourseCatalog(tx)
    const term = await tx.term.findUnique({
      where: { termCode },
      select: { id: true, phase: true, catalogSnapshot: true },
    })
    if (!term) fail('TERM_NOT_FOUND', 'Không tìm thấy học kỳ.', 404)
    const copy = term.catalogSnapshot!
    if (copy.lockedAt || term.phase !== 'PREPARATION')
      fail(
        'COURSES_LOCKED',
        `Học kỳ ${termCode} đã chốt danh sách môn học nên không sửa được nữa.`,
        409,
      )
    return { termId: term.id, courses: decodeCatalog(copy.snapshot).courses }
  }

  /**
   * The `course` row is one course across all terms: sections, results and curricula point at it. A code
   * that another term already has is therefore the same course, not a new one.
   */
  private async saveIdentity(
    tx: Prisma.TransactionClient,
    courses: CatalogCourse[],
    current: CatalogCourse | undefined,
    { code, name }: { code: string; name: string },
  ): Promise<number> {
    // The code in this term can be older than the one in `course`, so an unchanged code is not written.
    if (current?.code === code) {
      await tx.course.update({ where: { id: current.id }, data: { name } })
      return current.id
    }
    const owner = await tx.course.findUnique({ where: { code }, select: { id: true } })
    if (owner && owner.id !== current?.id) {
      const known = courses.find((course) => course.id === owner.id)
      if (current || known)
        fail(
          'COURSE_CODE_EXISTS',
          known
            ? `Mã ${code} đã dùng cho môn ${known.code} ở học kỳ khác.`
            : `Mã ${code} đã dùng cho một môn khác ở học kỳ khác.`,
          409,
          'code',
        )
    }
    const id = current?.id ?? owner?.id
    const data = { code, name }
    const saved = id
      ? await tx.course.update({ where: { id }, data })
      : await tx.course.create({ data })
    return saved.id
  }

  async lock(code: string, actor: Actor) {
    return this.prisma.$transaction(async (tx) => {
      await lockCourseCatalog(tx)
      const term = await tx.term.findUnique({ where: { termCode: code }, select: { id: true } })
      if (!term) fail('TERM_NOT_FOUND', 'Không tìm thấy học kỳ.', 404)
      await lockCatalogTerm(tx, term.id)
      const { phase } = await tx.term.findUniqueOrThrow({
        where: { id: term.id },
        select: { phase: true },
      })
      const copy = await tx.termCourseCatalog.findUniqueOrThrow({ where: { termId: term.id } })
      if (copy.lockedAt) return { termCode: code, lockedAt: copy.lockedAt }
      if (phase !== 'PREPARATION')
        fail(
          'COURSE_CATALOG_TERM_NOT_PREPARING',
          'Chỉ chốt danh sách môn học cho học kỳ đang chuẩn bị.',
          409,
        )
      const snapshot = decodeCatalog(copy.snapshot)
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
      const lockedAt = new Date()
      await tx.termCourseCatalog.update({ where: { termId: term.id }, data: { lockedAt } })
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
            lockedAt: lockedAt.toISOString(),
          },
        },
      })
      return { termCode: code, lockedAt }
    })
  }
}
