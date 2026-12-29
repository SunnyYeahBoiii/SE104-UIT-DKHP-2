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

const additionalExamples = [
  ['TTDPT', 'K20', 'CQUI', 'ENG01', 'IT002', 'SE104'],
  ['TTNT', 'K20', 'CQUI', 'MA003', 'IT003', 'CS106'],
  ['HTTT', 'K19', 'CQUI', 'IT001', 'IT004', 'SE104'],
  ['TMDT', 'K18', 'CQUI', 'ENG01', 'IT004', 'SE104'],
  ['KTMT', 'K19', 'CQUI', 'IT001', 'CE119', 'IT007'],
  ['TKVM', 'K20', 'CQUI', 'MA006', 'CE119', 'IT007'],
  ['MMT', 'K18', 'CQUI', 'IT001', 'IT005', 'IT007'],
  ['ATTT', 'K19', 'CLC', 'IT001', 'IT005', 'IT007'],
  ['CNTT', 'K20', 'CQUI', 'IT001', 'IT002', 'IT004'],
  ['KHDL', 'K20', 'CQUI', 'MA003', 'IT004', 'CS106'],
  ['KHMT', 'K20', 'CLC', 'MA006', 'IT003', 'CS106'],
  ['HTTT', 'K20', 'CLC', 'IT001', 'IT004', 'IT005'],
] as const
const additionalPrograms = additionalExamples.map(
  ([majorCode, cohortCode, systemCode, foundation, core, advanced]) => ({
    majorCode,
    cohortCode,
    systemCode,
    courses: [
      [foundation, 1, 'Nền tảng'],
      [core, 2, 'Cơ sở ngành'],
      [advanced, 4, 'Môn tham khảo'],
    ] as const,
  }),
)

/** Demo BM3 programs for exercising filtering, editing and preservation by term. */
export async function seedCurricula(db: Db) {
  for (const example of [...examples, ...additionalPrograms]) {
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
