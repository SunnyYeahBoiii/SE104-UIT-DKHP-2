import { readTermCatalog } from '../academics/course-catalog'
import { HttpException, Injectable, NotFoundException } from '@nestjs/common'
import { randomBytes } from 'node:crypto'

import { PasswordHasher } from '../auth/password.hasher'
import { SessionStore } from '../auth/session.store'
import { profileCatalog } from './profile-catalog'
import { Role } from '../generated/prisma/enums'
import type { Prisma } from '../generated/prisma/client'
import { PrismaService } from '../prisma/prisma.service'
import { recalculationReason } from '../tuition/recalculation'
import { TuitionService, type TuitionPreview } from '../tuition/tuition.service'

export type StudentInput = {
  dateOfBirth?: string
  gender?: 'MALE' | 'FEMALE'
  hometownDistrictCode?: string
  majorCode?: string
  provinceCode?: string
  facultyCode?: string
  studentCode: string
  fullName: string
  email: string | null
  cohortId: number
  trainingSystemId: number
  priorityGroupIds: number[]
}

export type AuditContext = {
  actorId?: number
  requestId?: string
  ip?: string
}

export type StudentQuery = {
  q?: string
  cohortId?: number
  trainingSystemId?: number
  priorityGroupId?: number
}

const PASSWORD_GROUPS = [
  'abcdefghjkmnpqrstuvwxyz',
  'ABCDEFGHJKMNPQRSTUVWXYZ',
  '23456789',
  '!@#$%^&*',
]

/** Meets the password checklist in password.hasher.ts; never stored in plaintext (HS-13). */
function temporaryPassword(): string {
  const bytes = randomBytes(24)
  const alphabet = PASSWORD_GROUPS.join('')
  const chars = PASSWORD_GROUPS.map((group, index) => group[bytes[index]! % group.length]!)
  for (let index = chars.length; index < 18; index++) {
    chars.push(alphabet[bytes[index]! % alphabet.length]!)
  }
  for (let index = chars.length - 1; index > 0; index--) {
    const swap = bytes[index]! % (index + 1)
    ;[chars[index], chars[swap]] = [chars[swap]!, chars[index]!]
  }
  return chars.join('')
}

function termLabel(term: {
  type: string
  termCode: string
  academicYear: { startYear: number }
}): string {
  const label =
    term.type === 'SUMMER'
      ? `HK hè ${term.academicYear.startYear}–${term.academicYear.startYear + 1}`
      : `HK${term.type === 'FIRST' ? 1 : 2} ${term.academicYear.startYear}–${term.academicYear.startYear + 1}`
  return `${label} · ${term.termCode}`
}

/** The calendar date in Vietnam (UTC+7, no daylight saving); the server clock runs in UTC. */
const vietnamToday = () => new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10)

@Injectable()
export class StudentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly hasher: PasswordHasher,
    private readonly sessions: SessionStore,
    private readonly tuition: TuitionService,
  ) {}

  async list(query: StudentQuery) {
    const [students, cohorts, trainingSystems, priorityGroups] = await Promise.all([
      this.prisma.student.findMany({
        where: {
          ...(query.q
            ? {
                OR: [
                  { studentCode: { contains: query.q, mode: 'insensitive' } },
                  { fullName: { contains: query.q, mode: 'insensitive' } },
                ],
              }
            : {}),
          ...(query.cohortId ? { cohortId: query.cohortId } : {}),
          ...(query.trainingSystemId ? { trainingSystemId: query.trainingSystemId } : {}),
          ...(query.priorityGroupId
            ? { priorityGroups: { some: { priorityGroupId: query.priorityGroupId } } }
            : {}),
        },
        include: {
          cohort: true,
          trainingSystem: true,
          priorityGroups: { include: { priorityGroup: true } },
        },
        orderBy: { studentCode: 'asc' },
      }),
      this.prisma.cohort.findMany({ orderBy: { admissionYear: 'desc' } }),
      this.prisma.trainingSystem.findMany({ orderBy: { code: 'asc' } }),
      this.prisma.priorityGroup.findMany({ orderBy: [{ priority: 'desc' }, { code: 'asc' }] }),
    ])
    return {
      ...profileCatalog,
      items: students.map((student) => this.toItem(student)),
      cohorts: cohorts.map(({ id, code, admissionYear }) => ({ id, code, admissionYear })),
      trainingSystems: trainingSystems.map(({ id, code, name }) => ({ id, code, name })),
      priorityGroups: priorityGroups.map((group) => this.toGroup(group)),
    }
  }

  async exists(studentCode: string) {
    const [student, user] = await Promise.all([
      this.prisma.student.findUnique({ where: { studentCode } }),
      this.prisma.user.findUnique({ where: { username: studentCode } }),
    ])
    return { exists: Boolean(student || user) }
  }

  async detail(studentCode: string) {
    const student = await this.prisma.student.findUnique({
      where: { studentCode },
      include: {
        cohort: true,
        trainingSystem: true,
        priorityGroups: { include: { priorityGroup: true } },
        registrationForms: {
          include: {
            term: {
              include: { academicYear: true },
            },
            enrollments: {
              orderBy: { id: 'asc' },
            },
          },
          orderBy: { term: { registrationStartAt: 'desc' } },
        },
      },
    })
    if (!student)
      throw new NotFoundException({ code: 'STUDENT_NOT_FOUND', message: 'Không tìm thấy hồ sơ.' })

    const [cohorts, trainingSystems, priorityGroups] = await Promise.all([
      this.prisma.cohort.findMany({ orderBy: { admissionYear: 'desc' } }),
      this.prisma.trainingSystem.findMany({ orderBy: { code: 'asc' } }),
      this.prisma.priorityGroup.findMany({ orderBy: [{ priority: 'desc' }, { code: 'asc' }] }),
    ])

    const catalogs = await Promise.all(
      student.registrationForms.map((form) => readTermCatalog(this.prisma, form.termId)),
    )

    return {
      ...profileCatalog,
      item: this.toItem(student),
      cohorts: cohorts.map(({ id, code, admissionYear }) => ({ id, code, admissionYear })),
      trainingSystems: trainingSystems.map(({ id, code, name }) => ({ id, code, name })),
      priorityGroups: priorityGroups.map((group) => this.toGroup(group)),
      registrationForms: student.registrationForms.map((form, index) => ({
        id: form.id,
        term: termLabel(form.term),
        totalCredits: form.enrollments
          .filter((line) => line.status !== 'CANCELLED')
          .reduce((sum, line) => sum + line.credits, 0),
        finalizedAt: form.finalizedAt?.toISOString() ?? null,
        enrollments: form.enrollments.map((enrollment) => ({
          id: enrollment.id,
          code: catalogs[index]!.course(enrollment.courseId).code,
          name: catalogs[index]!.course(enrollment.courseId).name,
          status: enrollment.status,
          attemptType: enrollment.attemptType,
          credits: enrollment.credits,
          creditRate: Number(enrollment.creditRate),
          surcharge: Number(enrollment.surcharge),
          cancelledAt: enrollment.cancelledAt?.toISOString() ?? null,
        })),
      })),
    }
  }

  async create(input: StudentInput, audit: AuditContext) {
    const temporary = temporaryPassword()
    const passwordHash = await this.hasher.hash(temporary)
    const created = await this.prisma.$transaction(async (tx) => {
      await this.assertCodeFree(tx, input.studentCode)
      await this.assertReferences(tx, input)
      const user = await tx.user.create({
        data: {
          username: input.studentCode,
          passwordHash,
          fullName: input.fullName,
          email: input.email,
          roles: [Role.STUDENT],
          mustChangePassword: true,
        },
      })
      const student = await tx.student.create({
        data: {
          ...this.profileData(input),
          studentCode: input.studentCode,
          userId: user.id,
          fullName: input.fullName,
          email: input.email,
          cohortId: input.cohortId,
          trainingSystemId: input.trainingSystemId,
          priorityGroups: {
            create: input.priorityGroupIds.map((priorityGroupId) => ({ priorityGroupId })),
          },
        },
        include: {
          cohort: true,
          trainingSystem: true,
          priorityGroups: { include: { priorityGroup: true } },
        },
      })
      await this.writeAudit(tx, 'STUDENT_CREATED', input.studentCode, input, audit)
      return student
    })
    return { item: this.toItem(created), temporaryPassword: temporary }
  }

  /** C.4.3: preview before the officer confirms; reads only, so a rejected edit leaves no trace. */
  async previewTuition(code: string, input: StudentInput): Promise<TuitionPreview> {
    return this.tuition.preview(code, {
      cohortId: input.cohortId,
      trainingSystemId: input.trainingSystemId,
      priorityGroupIds: input.priorityGroupIds,
    })
  }

  async update(code: string, input: StudentInput, audit: AuditContext) {
    return this.prisma.$transaction((tx) => this.applyUpdate(tx, code, input, audit))
  }

  /** HP-12: profile edit, recalculation rows and audit rows share the caller's transaction. */
  async applyUpdate(
    tx: Prisma.TransactionClient,
    code: string,
    input: StudentInput,
    audit: AuditContext,
  ) {
    const student = await tx.student.findUnique({
      where: { studentCode: code },
      include: { cohort: true, trainingSystem: true, priorityGroups: true },
    })
    if (!student)
      throw new NotFoundException({ code: 'STUDENT_NOT_FOUND', message: 'Không tìm thấy hồ sơ.' })
    await this.assertReferences(tx, input)
    const [cohort, system] = await Promise.all([
      tx.cohort.findUniqueOrThrow({ where: { id: input.cohortId } }),
      tx.trainingSystem.findUniqueOrThrow({ where: { id: input.trainingSystemId } }),
    ])
    const reason = recalculationReason(
      {
        cohortId: student.cohortId,
        trainingSystemId: student.trainingSystemId,
        cohortCode: student.cohort.code,
        trainingSystemCode: student.trainingSystem.code,
        priorityGroupIds: student.priorityGroups.map((link) => link.priorityGroupId),
      },
      {
        cohortId: cohort.id,
        trainingSystemId: system.id,
        cohortCode: cohort.code,
        trainingSystemCode: system.code,
        priorityGroupIds: input.priorityGroupIds,
      },
    )
    const plans = reason
      ? await this.tuition.plansForUpdate(
          tx,
          student,
          {
            cohortId: cohort.id,
            trainingSystemId: system.id,
            priorityGroupIds: input.priorityGroupIds,
          },
          reason,
        )
      : []

    await tx.student.update({
      where: { id: student.id },
      data: {
        ...this.profileData(input),
        fullName: input.fullName,
        email: input.email,
        cohortId: input.cohortId,
        trainingSystemId: input.trainingSystemId,
      },
    })
    await tx.studentPriorityGroup.deleteMany({ where: { studentId: student.id } })
    if (input.priorityGroupIds.length > 0) {
      await tx.studentPriorityGroup.createMany({
        data: input.priorityGroupIds.map((priorityGroupId) => ({
          studentId: student.id,
          priorityGroupId,
        })),
      })
    }
    for (const plan of plans) await this.tuition.applyPlan(tx, student, plan, audit)

    const updated = await tx.student.findUniqueOrThrow({
      where: { id: student.id },
      include: {
        cohort: true,
        trainingSystem: true,
        priorityGroups: { include: { priorityGroup: true } },
      },
    })
    await this.writeAudit(tx, 'STUDENT_UPDATED', code, input, audit)
    return { item: this.toItem(updated) }
  }

  async resetPassword(code: string, audit: AuditContext) {
    const temporary = temporaryPassword()
    const passwordHash = await this.hasher.hash(temporary)
    const student = await this.prisma.$transaction(async (tx) => {
      const found = await tx.student.findUnique({ where: { studentCode: code } })
      if (!found)
        throw new NotFoundException({ code: 'STUDENT_NOT_FOUND', message: 'Không tìm thấy hồ sơ.' })
      await tx.user.update({
        where: { id: found.userId },
        data: { passwordHash, mustChangePassword: true },
      })
      await this.writeAudit(tx, 'STUDENT_PASSWORD_RESET', code, { studentCode: code }, audit)
      return found
    })
    await this.sessions.deleteAll(student.userId)
    return { temporaryPassword: temporary }
  }

  private toGroup(group: {
    id: number
    code: string
    name: string
    discountRate: number
    priority: number
  }) {
    return {
      id: group.id,
      code: group.code,
      name: group.name,
      discountRate: group.discountRate,
      priority: group.priority,
    }
  }

  private toItem(student: {
    dateOfBirth: Date | null
    gender: string | null
    hometownDistrictCode: string | null
    majorCode: string | null
    id: number
    studentCode: string
    fullName: string
    email: string | null
    createdAt: Date
    updatedAt: Date
    cohort: { id: number; code: string; admissionYear: number }
    trainingSystem: { id: number; code: string; name: string }
    priorityGroups: {
      priorityGroup: {
        id: number
        code: string
        name: string
        discountRate: number
        priority: number
      }
    }[]
  }) {
    const groups = student.priorityGroups.map((link) => this.toGroup(link.priorityGroup))
    const applied =
      [...groups].sort((a, b) => b.priority - a.priority || b.discountRate - a.discountRate)[0] ??
      null
    return {
      dateOfBirth: student.dateOfBirth?.toISOString().slice(0, 10) ?? null,
      gender: student.gender,
      hometownDistrictCode: student.hometownDistrictCode,
      majorCode: student.majorCode,
      id: student.id,
      studentCode: student.studentCode,
      fullName: student.fullName,
      email: student.email,
      cohort: student.cohort,
      trainingSystem: student.trainingSystem,
      priorityGroups: groups,
      appliedPriorityGroup: applied,
      createdAt: student.createdAt.toISOString(),
      updatedAt: student.updatedAt.toISOString(),
    }
  }

  private async assertCodeFree(tx: Prisma.TransactionClient, studentCode: string) {
    const [student, user] = await Promise.all([
      tx.student.findUnique({ where: { studentCode } }),
      tx.user.findUnique({ where: { username: studentCode } }),
    ])
    if (student || user) {
      throw new HttpException(
        { code: 'STUDENT_CODE_EXISTS', message: `MSSV ${studentCode} đã tồn tại.` },
        409,
      )
    }
  }

  private profileData(input: StudentInput) {
    if (
      input.dateOfBirth !== undefined &&
      (!/^\d{4}-\d{2}-\d{2}$/.test(input.dateOfBirth) ||
        Number.isNaN(Date.parse(input.dateOfBirth)) ||
        new Date(input.dateOfBirth).toISOString().slice(0, 10) !== input.dateOfBirth ||
        input.dateOfBirth > vietnamToday())
    )
      throw new HttpException(
        { code: 'INVALID_DATE_OF_BIRTH', message: 'Ngày sinh không hợp lệ.' },
        400,
      )
    if (input.gender !== undefined && !['MALE', 'FEMALE'].includes(input.gender))
      throw new HttpException({ code: 'INVALID_GENDER', message: 'Giới tính không hợp lệ.' }, 400)
    const district = profileCatalog.districts.find((row) => row.code === input.hometownDistrictCode)
    const major = profileCatalog.majors.find((row) => row.code === input.majorCode)
    if (
      (input.hometownDistrictCode !== undefined && !district) ||
      (input.majorCode !== undefined && !major) ||
      (input.provinceCode !== undefined && district?.provinceCode !== input.provinceCode) ||
      (input.facultyCode !== undefined && major?.facultyCode !== input.facultyCode)
    )
      throw new HttpException(
        { code: 'INVALID_REFERENCE', message: 'Tỉnh, huyện, khoa hoặc ngành không hợp lệ.' },
        400,
      )
    return {
      dateOfBirth: input.dateOfBirth === undefined ? undefined : new Date(input.dateOfBirth),
      gender: input.gender,
      hometownDistrictCode: input.hometownDistrictCode,
      majorCode: input.majorCode,
    }
  }

  private async assertReferences(tx: Prisma.TransactionClient, input: StudentInput) {
    const [cohort, trainingSystem, groups] = await Promise.all([
      tx.cohort.count({ where: { id: input.cohortId } }),
      tx.trainingSystem.count({ where: { id: input.trainingSystemId } }),
      tx.priorityGroup.count({ where: { id: { in: input.priorityGroupIds } } }),
    ])
    if (!cohort || !trainingSystem || groups !== input.priorityGroupIds.length) {
      throw new HttpException(
        {
          code: 'INVALID_REFERENCE',
          message: 'Khoá, hệ đào tạo hoặc đối tượng ưu tiên không hợp lệ.',
        },
        400,
      )
    }
  }

  private async writeAudit(
    tx: Prisma.TransactionClient,
    action: string,
    entityId: string,
    payload: unknown,
    audit: AuditContext,
  ) {
    await tx.auditLog.create({
      data: {
        actorId: audit.actorId ?? null,
        action,
        entityType: 'Student',
        entityId,
        payload: JSON.parse(JSON.stringify(payload)) as Prisma.InputJsonValue,
        requestId: audit.requestId ?? null,
        ip: audit.ip ?? null,
      },
    })
  }
}
