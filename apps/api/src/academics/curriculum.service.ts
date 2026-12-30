import { HttpException, Injectable } from '@nestjs/common'

import type { Prisma } from '../generated/prisma/client'
import { PrismaService } from '../prisma/prisma.service'
import { academicReference } from './academic-reference'
import type { Actor } from './academics.service'
import { lockCourseCatalog } from './course-catalog'

function fail(code: string, message: string, status = 400, field?: string): never {
  throw new HttpException(
    { code, message, ...(field && { fieldErrors: { [field]: message } }) },
    status,
  )
}

function positiveInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= 2147483647
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

function readLines(value: unknown) {
  if (!Array.isArray(value))
    fail('INVALID_CURRICULUM_COURSES', 'Danh sách môn không hợp lệ.', 400, 'courses')
  const seen = new Set<number>()
  return value.map((entry: unknown) => {
    const { courseId, semester, note } = record(entry)
    if (!positiveInt(courseId) || seen.has(courseId))
      fail('INVALID_CURRICULUM_COURSES', 'Chọn mỗi môn đúng một lần.', 400, 'courses')
    if (!positiveInt(semester))
      fail(
        'INVALID_CURRICULUM_SEMESTER',
        'Học kỳ khuyến nghị phải là số nguyên dương.',
        400,
        'courses',
      )
    if (note !== undefined && note !== null && typeof note !== 'string')
      fail('INVALID_CURRICULUM_NOTE', 'Ghi chú phải là văn bản.', 400, 'courses')
    seen.add(courseId)
    return { courseId, semester, note: typeof note === 'string' ? note.trim() || null : null }
  })
}

const labels = {
  cohort: { select: { id: true, code: true } },
  trainingSystem: { select: { id: true, code: true, name: true } },
  courses: {
    include: { course: { select: { code: true, name: true } } },
    orderBy: [{ semester: 'asc' }, { course: { code: 'asc' } }],
  },
} satisfies Prisma.CurriculumInclude

async function readCurricula(db: Prisma.TransactionClient) {
  const rows = await db.curriculum.findMany({ include: labels, orderBy: { id: 'asc' } })
  return rows.map(({ id, majorCode, cohort, trainingSystem, courses }) => {
    const major = academicReference.majors.find((item) => item.code === majorCode)!
    const faculty = academicReference.faculties.find((item) => item.code === major.facultyCode)!
    return {
      id,
      faculty,
      major,
      cohort,
      trainingSystem,
      courses: courses.map(({ courseId, course, semester, note }) => ({
        courseId,
        ...course,
        semester,
        note,
      })),
    }
  })
}

@Injectable()
export class CurriculumService {
  constructor(private readonly prisma: PrismaService) {}

  async list() {
    const [curricula, cohorts, systems, courses] = await Promise.all([
      readCurricula(this.prisma),
      this.prisma.cohort.findMany({
        select: { id: true, code: true },
        orderBy: { admissionYear: 'desc' },
      }),
      this.prisma.trainingSystem.findMany({
        select: { id: true, code: true, name: true },
        orderBy: { code: 'asc' },
      }),
      this.prisma.course.findMany({
        select: { id: true, code: true, name: true },
        orderBy: { code: 'asc' },
      }),
    ])
    return { curricula, references: { ...academicReference, cohorts, systems, courses } }
  }

  async save(id: number | null, body: unknown, actor: Actor) {
    const input = record(body)
    const courses = readLines(input.courses)
    if (id !== null && !positiveInt(id))
      fail('CURRICULUM_NOT_FOUND', 'Không tìm thấy chương trình.', 404)
    return this.prisma.$transaction(async (tx) => {
      await lockCourseCatalog(tx)
      const current =
        id === null
          ? null
          : await tx.curriculum.findUnique({ where: { id }, include: { courses: true } })
      if (id !== null && !current) fail('CURRICULUM_NOT_FOUND', 'Không tìm thấy chương trình.', 404)
      const { majorCode, cohortId, trainingSystemId } = current ?? input
      if (
        current &&
        ((input.majorCode !== undefined && input.majorCode !== majorCode) ||
          (input.cohortId !== undefined && input.cohortId !== cohortId) ||
          (input.trainingSystemId !== undefined && input.trainingSystemId !== trainingSystemId))
      )
        fail(
          'CURRICULUM_KEY_IMMUTABLE',
          'Ngành, khóa và hệ của chương trình đã tạo được giữ cố định.',
          409,
        )
      const major = academicReference.majors.find((item) => item.code === majorCode)
      if (!major || (input.facultyCode !== undefined && major.facultyCode !== input.facultyCode))
        fail('INVALID_CURRICULUM_MAJOR', 'Chọn ngành thuộc khoa đã chọn.', 400, 'majorCode')
      if (!positiveInt(cohortId) || !(await tx.cohort.findUnique({ where: { id: cohortId } })))
        fail('INVALID_CURRICULUM_COHORT', 'Chọn khóa tuyển sinh hợp lệ.', 400, 'cohortId')
      if (
        !positiveInt(trainingSystemId) ||
        !(await tx.trainingSystem.findUnique({ where: { id: trainingSystemId } }))
      )
        fail('INVALID_CURRICULUM_SYSTEM', 'Chọn hệ đào tạo hợp lệ.', 400, 'trainingSystemId')
      if (
        (await tx.course.count({ where: { id: { in: courses.map((row) => row.courseId) } } })) !==
        courses.length
      )
        fail('INVALID_CURRICULUM_COURSES', 'Chọn môn có trong danh mục BM2.', 400, 'courses')
      const key = { majorCode: major.code, cohortId, trainingSystemId }
      if (
        !current &&
        (await tx.curriculum.findUnique({ where: { majorCode_cohortId_trainingSystemId: key } }))
      )
        fail('CURRICULUM_EXISTS', 'Ngành, khóa và hệ này đã có chương trình học.', 409)
      const saved = current
        ? await tx.curriculum.update({
            where: { id: current.id },
            data: { courses: { deleteMany: {}, create: courses } },
          })
        : await tx.curriculum.create({ data: { ...key, courses: { create: courses } } })
      await tx.auditLog.create({
        data: {
          actorId: actor.userId,
          requestId: actor.requestId,
          ip: actor.ip,
          action: current ? 'curriculum.update' : 'curriculum.create',
          entityType: 'Curriculum',
          entityId: String(saved.id),
          payload: { ...key, before: current?.courses ?? null, after: courses },
        },
      })
      return { id: saved.id }
    })
  }
  /** Nothing points at a curriculum: registration and tuition never read BM3, so any one can go. */
  async remove(id: number, actor: Actor) {
    if (!positiveInt(id)) fail('CURRICULUM_NOT_FOUND', 'Không tìm thấy chương trình.', 404)
    return this.prisma.$transaction(async (tx) => {
      await lockCourseCatalog(tx)
      const current = await tx.curriculum.findUnique({ where: { id }, include: { courses: true } })
      if (!current) fail('CURRICULUM_NOT_FOUND', 'Không tìm thấy chương trình.', 404)
      const { majorCode, cohortId, trainingSystemId, courses } = current
      await tx.curriculumCourse.deleteMany({ where: { curriculumId: id } })
      await tx.curriculum.delete({ where: { id } })
      await tx.auditLog.create({
        data: {
          actorId: actor.userId,
          requestId: actor.requestId,
          ip: actor.ip,
          action: 'curriculum.delete',
          entityType: 'Curriculum',
          entityId: String(id),
          payload: { majorCode, cohortId, trainingSystemId, before: courses, after: null },
        },
      })
      return { id }
    })
  }
}
