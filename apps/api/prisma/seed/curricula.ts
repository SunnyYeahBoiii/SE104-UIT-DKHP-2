import type { Db } from './lib'

const examples = [
  {
    majorCode: 'KTPM',
    cohortCode: 'K19',
    systemCode: 'CQUI',
    courses: [
      ['IT001', 1, 'Nền tảng lập trình'],
      ['IT002', 2, 'Học sau IT001'],
      ['SE104', 3, 'Nhập môn ngành'],
    ],
  },
  {
    majorCode: 'KTPM',
    cohortCode: 'K20',
    systemCode: 'CLC',
    courses: [
      ['IT001', 1, 'Nền tảng lập trình'],
      ['IT003', 2, 'Cấu trúc dữ liệu'],
      ['SE104', 3, 'Nhập môn ngành'],
    ],
  },
  {
    majorCode: 'KHMT',
    cohortCode: 'K19',
    systemCode: 'CQUI',
    courses: [
      ['MA003', 1, 'Toán nền tảng'],
      ['IT003', 3, 'Cấu trúc dữ liệu'],
      ['CS106', 4, 'Định hướng trí tuệ nhân tạo'],
    ],
  },
] as const

/** Demo BM3 programs for exercising filtering, editing and preservation by term. */
export async function seedCurricula(db: Db) {
  for (const example of examples) {
    const [cohort, system] = await Promise.all([
      db.cohort.findUniqueOrThrow({ where: { code: example.cohortCode } }),
      db.trainingSystem.findUniqueOrThrow({ where: { code: example.systemCode } }),
    ])
    const key = { majorCode: example.majorCode, cohortId: cohort.id, trainingSystemId: system.id }
    if (await db.curriculum.findUnique({ where: { majorCode_cohortId_trainingSystemId: key } }))
      continue
    const courses = await Promise.all(
      example.courses.map(async ([code, semester, note]) => {
        const course = await db.course.findUniqueOrThrow({ where: { code }, select: { id: true } })
        return { courseId: course.id, semester, note }
      }),
    )
    await db.curriculum.create({ data: { ...key, courses: { create: courses } } })
  }
}
