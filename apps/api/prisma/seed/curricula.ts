import type { Db } from './lib'

// Course codes and suggested semesters from the UIT plans listed in ADR-0025.
// Rows include BM2 courses available in the demo catalog.
const semesterPlans = {
  KTPM: {
    1: 'MA006 MA003 ENG01 IT001 IT001TH',
    2: 'IT002 IT002TH IT003 IT003TH',
    3: 'IT004 IT004TH IT005 IT005TH IT007 IT007TH',
    4: 'SE104 SE104TH',
    5: 'SE100 SE100TH',
    6: 'SS003 SE121',
  },
  KTPM20: {
    1: 'MA006 MA003 ENG01 IT001 IT001TH IT007 IT007TH',
    2: 'IT002 IT002TH IT003 IT003TH',
    3: 'IT004 IT004TH IT005 IT005TH',
    4: 'SE104 SE104TH',
    5: 'SE100 SE100TH',
    6: 'SS003',
  },
  KHMT: {
    1: 'IT001 IT001TH MA006 MA003 ENG01',
    2: 'IT002 IT002TH IT003 IT003TH',
    3: 'IT004 IT004TH IT005 IT005TH IT007 IT007TH',
    6: 'SS003',
  },
  HTTT: {
    1: 'IT001 IT001TH MA006 MA003 ENG01',
    2: 'IT002 IT002TH IT003 IT003TH',
    3: 'IT004 IT004TH IT005 IT005TH',
  },
  TMDT: {
    1: 'IT001 IT001TH MA006 MA003 ENG01',
    2: 'IT002 IT002TH IT003 IT003TH',
    3: 'IT004 IT004TH IT005 IT005TH',
    5: 'SS003',
  },
  TTDPT: {
    1: 'IT001 IT001TH ENG01',
    2: 'IT004 IT004TH',
    4: 'IT002 IT002TH',
    6: 'SS003',
  },
  TTNT: {
    1: 'IT001 IT001TH MA006 MA003 ENG01',
    2: 'IT002 IT002TH IT003 IT003TH',
    3: 'IT004 IT004TH IT007 IT007TH',
    4: 'IT005 IT005TH CS106',
    6: 'SS003',
  },
  CNTT: {
    1: 'MA006 MA003 ENG01 IT001 IT001TH',
    2: 'IT002 IT002TH IT003 IT003TH',
    3: 'IT004 IT004TH IT005 IT005TH',
    4: 'IT007 IT007TH SS003',
  },
  KHDL: {
    1: 'MA006 MA003 ENG01 IT001 IT001TH',
    2: 'IT003 IT003TH',
    3: 'IT004 IT004TH IT005 IT005TH IT002 IT002TH',
    4: 'IT007 IT007TH',
    7: 'SS003',
  },
  KTMT: {
    1: 'MA006 MA003 ENG01 IT001 IT001TH',
    2: 'IT002 IT002TH',
    3: 'IT003 IT003TH IT005 IT005TH CE119 SS003',
    4: 'IT007 IT007TH',
    5: 'IT004 IT004TH',
  },
  TKVM: {
    1: 'MA006 MA003 ENG01 IT001 IT001TH',
    2: 'IT003 IT003TH',
    3: 'CE119',
    4: 'IT007 IT007TH',
    5: 'SS003',
  },
  MMT: {
    1: 'IT001 IT001TH MA006 MA003 ENG01',
    2: 'IT002 IT002TH IT005 IT005TH',
    3: 'IT004 IT004TH IT007 IT007TH IT003 IT003TH',
    5: 'SS003',
  },
  ATTT: {
    1: 'IT001 IT001TH MA006 MA003 ENG01',
    2: 'IT002 IT002TH IT005 IT005TH',
    3: 'IT004 IT004TH IT003 IT003TH',
    4: 'IT007 IT007TH',
    6: 'SS003',
  },
} as const

const programPlans = [
  ['KTPM', 'K19', 'CQUI', semesterPlans.KTPM],
  ['KTPM', 'K20', 'CLC', semesterPlans.KTPM20],
  ['KHMT', 'K19', 'CQUI', semesterPlans.KHMT],
  ['TTDPT', 'K20', 'CQUI', semesterPlans.TTDPT],
  ['TTNT', 'K20', 'CQUI', semesterPlans.TTNT],
  ['HTTT', 'K19', 'CQUI', semesterPlans.HTTT],
  ['TMDT', 'K18', 'CQUI', semesterPlans.TMDT],
  ['KTMT', 'K19', 'CQUI', semesterPlans.KTMT],
  ['TKVM', 'K20', 'CQUI', semesterPlans.TKVM],
  ['MMT', 'K18', 'CQUI', semesterPlans.MMT],
  ['ATTT', 'K19', 'CLC', semesterPlans.ATTT],
  ['CNTT', 'K20', 'CQUI', semesterPlans.CNTT],
  ['KHDL', 'K20', 'CQUI', semesterPlans.KHDL],
  ['KHMT', 'K20', 'CLC', semesterPlans.KHMT],
  ['HTTT', 'K20', 'CLC', semesterPlans.HTTT],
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
