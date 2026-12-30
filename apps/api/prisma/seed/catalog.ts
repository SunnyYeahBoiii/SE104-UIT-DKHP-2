import {
  type CatalogCourse,
  CourseType,
  PrerequisiteType,
  sortCourses,
} from '../../src/academics/course-catalog'
import { type Db, must } from './lib'
import uit from './uit-courses.json'
import timetable from './uit-timetable.json'

/** HS-09: the catalogue is fixed reference data; only CQUI and CLC appear in the A.7 samples. */
const TRAINING_SYSTEMS: [code: string, name: string][] = [
  ['CQUI', 'Chính quy'],
  ['CTTT', 'Chương trình tiên tiến'],
  ['CLC', 'Chất lượng cao'],
  ['CNTN', 'Cử nhân tài năng'],
  ['BCU', 'Liên kết'],
  ['VB2CQ', 'Văn bằng 2'],
  ['LTĐH', 'Liên thông'],
]

/** A.7: K17 (2022), K18 (2023), K19 (2024), K20 (2025). */
export const COHORTS: [code: string, admissionYear: number][] = [
  ['K17', 2022],
  ['K18', 2023],
  ['K19', 2024],
  ['K20', 2025],
]

/** Keep the A.7 rooms and test fixtures alongside the UIT timetable catalogue. */
const ROOM_CODES = new Set([
  'A1.01',
  'A2.08',
  'B1.14',
  'B3.06',
  'B4.02',
  'B4.04',
  'B4.06',
  'C1.08',
  'C2.12',
  'C3.12',
  'C3.14',
  'E3.1',
  ...timetable.rooms,
])

const PRIORITY_GROUPS = [
  { code: 'LIET_SI', name: 'Con liệt sĩ', discountRate: 80 },
  { code: 'THUONG_BINH', name: 'Con thương binh, bệnh binh', discountRate: 50 },
  { code: 'DTTS_VUNG_SAU', name: 'Dân tộc thiểu số ở vùng sâu, vùng xa', discountRate: 70 },
  { code: 'HO_NGHEO', name: 'Thuộc hộ nghèo', discountRate: 50 },
]

// The source lists combined courses. BM2 stores LT first and links its TH by FK.
const codes = new Set(uit.courses.map((row) => row.code))
const PREREQUISITES: [string, string, PrerequisiteType][] = []
const equivalents: [string, string][] = []
for (const row of uit.courses) {
  const { code, theoryCredits, practiceCredits } = row
  if (
    !code ||
    !row.name ||
    ![theoryCredits, practiceCredits].every((n) => Number.isInteger(n) && n >= 0) ||
    theoryCredits + practiceCredits < 1 ||
    theoryCredits + practiceCredits > 10
  )
    throw new Error(`Invalid UIT course: ${code}`)
  // Resolve references against original codes only. Do not invent retired courses.
  for (const other of row.equivalentCodes) if (codes.has(other)) equivalents.push([code, other])
  for (const other of row.prerequisiteCodes)
    if (codes.has(other)) PREREQUISITES.push([code, other, PrerequisiteType.REQUIRED_PASS])
  for (const other of row.priorCourseCodes)
    if (codes.has(other)) PREREQUISITES.push([code, other, PrerequisiteType.REQUIRED_ATTEMPT])
}

/** Written once per term by `seedTerms`; the seed gives every term the same table. */
export type PriorityGroupInfo = { id: number; name: string; discountRate: number }

export type Catalog = {
  systems: Map<string, number>
  cohorts: Map<string, { id: number; admissionYear: number }>
  priorityGroups: Map<string, PriorityGroupInfo>
  /** The course list every term starts with; `seedTerms` writes it into each of them. */
  courses: Map<string, CatalogCourse>
}

export async function seedCatalog(db: Db): Promise<Catalog> {
  const systems = new Map<string, number>()
  for (const [code, name] of TRAINING_SYSTEMS) {
    const created = await db.trainingSystem.create({ data: { code, name } })
    systems.set(code, created.id)
  }

  const cohorts = new Map<string, { id: number; admissionYear: number }>()
  for (const [code, admissionYear] of COHORTS) {
    const created = await db.cohort.create({ data: { code, admissionYear } })
    cohorts.set(code, { id: created.id, admissionYear })
  }

  await db.room.createMany({ data: Array.from(ROOM_CODES, (code) => ({ code })) })

  const priorityGroups = new Map<string, PriorityGroupInfo>()
  for (const group of PRIORITY_GROUPS) {
    const { id } = await db.priorityGroup.create({ data: { code: group.code } })
    priorityGroups.set(group.code, { ...group, id })
  }

  const rows = [
    ...uit.courses.map(({ code, name, theoryCredits, practiceCredits }) => ({
      code,
      name,
      type: theoryCredits ? CourseType.THEORY : CourseType.PRACTICE,
      credits: theoryCredits || practiceCredits,
      companionOf: null,
    })),
    ...uit.courses
      .filter((row) => row.theoryCredits && row.practiceCredits)
      .map(({ code, name, practiceCredits }) => ({
        code: code + 'TH',
        name: name + ' - Thực hành',
        type: CourseType.PRACTICE,
        credits: practiceCredits,
        companionOf: code,
      })),
  ]
  const created = await db.course.createManyAndReturn({
    data: rows.map(({ code, name }) => ({ code, name })),
    select: { id: true, code: true },
  })
  const ids = new Map(created.map(({ id, code }) => [code, id]))
  const list = sortCourses(
    rows.map(({ companionOf, ...row }) => ({
      ...row,
      id: must(ids, row.code),
      totalPeriods: row.credits * (row.type === CourseType.THEORY ? 15 : 30),
      companionTheoryCourseId: companionOf ? must(ids, companionOf) : null,
      equivalentCourseIds: equivalents
        .filter(([course]) => course === row.code)
        .map(([, equivalent]) => must(ids, equivalent)),
      prerequisites: PREREQUISITES.filter(([course]) => course === row.code).map(
        ([, prerequisite, type]) => ({ prerequisiteCourseId: must(ids, prerequisite), type }),
      ),
    })),
  )
  const courses = new Map(list.map((course) => [course.code, course]))
  return { systems, cohorts, priorityGroups, courses }
}
