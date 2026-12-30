import type { Db } from './lib'

import { uitSemesterPlans } from './uit-curricula'

const programPlans = [
  ['ATTT', 'K18', 'CQUI', uitSemesterPlans.ATTT2023],
  ['CNTT', 'K18', 'CQUI', uitSemesterPlans.CNTT2023],
  ['HTTT', 'K18', 'CQUI', uitSemesterPlans.HTTT2023],
  ['HTTT', 'K18', 'CTTT', uitSemesterPlans.HTTTCTTT2023],
  ['KHDL', 'K18', 'CQUI', uitSemesterPlans.KHDL2023],
  ['KHMT', 'K18', 'CQUI', uitSemesterPlans.KHMT2023],
  ['KTMT', 'K18', 'CQUI', uitSemesterPlans.KTMT2023],
  ['KTPM', 'K18', 'CQUI', uitSemesterPlans.KTPM2023],
  ['MMT', 'K18', 'CQUI', uitSemesterPlans.MMT2023],
  ['TMDT', 'K18', 'CQUI', uitSemesterPlans.TMDT2023],
  ['TTNT', 'K18', 'CQUI', uitSemesterPlans.TTNT2023],
  ['ATTT', 'K19', 'CQUI', uitSemesterPlans.ATTT2024],
  ['CNTT', 'K19', 'CQUI', uitSemesterPlans.CNTT2024],
  ['HTTT', 'K19', 'CQUI', uitSemesterPlans.HTTT2024],
  ['KHDL', 'K19', 'CQUI', uitSemesterPlans.KHDL2024],
  ['KHMT', 'K19', 'CQUI', uitSemesterPlans.KHMT2024],
  ['KTMT', 'K19', 'CQUI', uitSemesterPlans.KTMT2024],
  ['KTPM', 'K19', 'CQUI', uitSemesterPlans.KTPM2024],
  ['MMT', 'K19', 'CQUI', uitSemesterPlans.MMT2024],
  ['TKVM', 'K19', 'CQUI', uitSemesterPlans.TKVM2024],
  ['TMDT', 'K19', 'CQUI', uitSemesterPlans.TMDT2024],
  ['TTNT', 'K19', 'CQUI', uitSemesterPlans.TTNT2024],
  ['KTPM', 'K20', 'CQUI', uitSemesterPlans.KTPM2025],
  ['TTDPT', 'K20', 'CQUI', uitSemesterPlans.TTDPT2025],
  ['ATTT', 'K20', 'CQUI', uitSemesterPlans.ATTT2024],
  ['CNTT', 'K20', 'CQUI', uitSemesterPlans.CNTT2024],
  ['HTTT', 'K20', 'CQUI', uitSemesterPlans.HTTT2024],
  ['KHDL', 'K20', 'CQUI', uitSemesterPlans.KHDL2024],
  ['KHMT', 'K20', 'CQUI', uitSemesterPlans.KHMT2024],
  ['KTMT', 'K20', 'CQUI', uitSemesterPlans.KTMT2024],
  ['MMT', 'K20', 'CQUI', uitSemesterPlans.MMT2024],
  ['TKVM', 'K20', 'CQUI', uitSemesterPlans.TKVM2024],
  ['TMDT', 'K20', 'CQUI', uitSemesterPlans.TMDT2024],
  ['TTNT', 'K20', 'CQUI', uitSemesterPlans.TTNT2024],
  ['ATTT', 'K19', 'CLC', uitSemesterPlans.ATTT2024],
  ['KTPM', 'K20', 'CLC', uitSemesterPlans.KTPM2025],
  ['KHMT', 'K20', 'CLC', uitSemesterPlans.KHMT2024],
  ['HTTT', 'K20', 'CLC', uitSemesterPlans.HTTT2024],
] as const

export const curriculumExamples = programPlans.map(
  ([majorCode, cohortCode, systemCode, semesters]) => ({
    majorCode,
    cohortCode,
    systemCode,
    courses: Object.entries(semesters).flatMap(([semester, codes]) =>
      codes.split(' ').map((code) => ({
        code,
        semester: Number(semester),
        note: systemCode === 'CLC' ? 'Tham chiếu CTĐT chính quy' : null,
      })),
    ),
  }),
)

/** Demo BM3 programs for exercising filtering, editing and preservation by term. */
export async function seedCurricula(db: Db) {
  for (const example of curriculumExamples) {
    const [cohort, system] = await Promise.all([
      db.cohort.findUniqueOrThrow({ where: { code: example.cohortCode } }),
      db.trainingSystem.findUniqueOrThrow({ where: { code: example.systemCode } }),
    ])
    const key = { majorCode: example.majorCode, cohortId: cohort.id, trainingSystemId: system.id }
    if (await db.curriculum.findUnique({ where: { majorCode_cohortId_trainingSystemId: key } }))
      continue
    const courses = await Promise.all(
      example.courses.map(async ({ code, semester, note }) => {
        const course = await db.course.findUniqueOrThrow({ where: { code }, select: { id: true } })
        return { courseId: course.id, semester, note }
      }),
    )
    await db.curriculum.create({ data: { ...key, courses: { create: courses } } })
  }
}
