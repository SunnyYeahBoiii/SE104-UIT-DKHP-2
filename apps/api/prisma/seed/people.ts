import { profileCatalog } from '../../src/students/profile-catalog'
import { Role } from '../../src/generated/prisma/enums'
import type { Catalog } from './catalog'
import { curriculumExamples } from './curricula'
import { addDays, type Db, must } from './lib'
import { DEMO, DEMO_NOW, DEV_PASSWORD } from './scenarios'
import timetable from './uit-timetable.json'

const LECTURERS: [code: string, name: string][] = [
  ['GV001', 'Nguyễn Văn Phúc'],
  ['GV002', 'Trần Thị Thanh Hà'],
  ['GV003', 'Lê Minh Khoa'],
  ['GV004', 'Phạm Ngọc Diệp'],
  ['GV005', 'Huỳnh Quốc Bảo'],
  ['GV006', 'Võ Thị Kim Ngân'],
  ...Object.entries(timetable.lecturers),
  ...Object.entries(timetable.mockLecturers),
]

type StudentSeed = {
  code: string
  name: string
  cohort: string
  system: string
  major?: string
  district?: string
  gender?: 'FEMALE' | 'MALE'
  groups?: string[]
  email?: string
  mustChangePassword?: boolean
}

/** A.7 student table + three fillers so SE104.P23, CS106.P21 and the K20 CLC warning have a subject. */
const STUDENTS: StudentSeed[] = [
  {
    code: DEMO.student,
    name: 'Nguyễn Minh An',
    cohort: 'K19',
    system: 'CQUI',
    email: '24520001@gm.uit.edu.vn',
  },
  {
    code: DEMO.discount80,
    name: 'Trần Thị Mai',
    cohort: 'K19',
    system: 'CQUI',
    groups: ['LIET_SI'],
  },
  { code: DEMO.pendingPrerequisite, name: 'Lê Quốc Khoa', cohort: 'K19', system: 'CQUI' },
  {
    code: DEMO.twoGroups,
    name: 'Hoàng Thị Nhi',
    cohort: 'K19',
    system: 'CQUI',
    groups: ['HO_NGHEO', 'DTTS_VUNG_SAU'],
  },
  { code: DEMO.overpaid, name: 'Phạm Đức Long', cohort: 'K19', system: 'CQUI' },
  { code: DEMO.fullClass, name: 'Trần Văn Hùng', cohort: 'K19', system: 'CQUI' },
  { code: DEMO.retakeReregistered, name: 'Võ Gia Huy', cohort: 'K19', system: 'CQUI' },
  { code: DEMO.summerRetake, name: 'Trịnh Bảo Ngọc', cohort: 'K19', system: 'CQUI' },
  { code: DEMO.overdue, name: 'Đặng Thanh Trang', cohort: 'K19', system: 'CQUI' },
  { code: DEMO.recalculated, name: 'Đinh Hoàng Phúc', cohort: 'K19', system: 'CQUI' },
  { code: DEMO.clcStudent, name: 'Phan Minh Triết', cohort: 'K19', system: 'CLC' },
  { code: DEMO.improvement, name: 'Bùi Ngọc Linh', cohort: 'K18', system: 'CQUI' },
  { code: DEMO.missingFeeSchedule, name: 'Ngô Đức Mạnh', cohort: 'K20', system: 'CLC' },
  {
    code: DEMO.newProfile,
    name: 'Mai Anh Tuấn',
    cohort: 'K20',
    system: 'CQUI',
    mustChangePassword: true,
  },
]

// Profiles covering each non-KTPM major and selected CLC programs.
const curriculumProfiles = [
  ['KHMT', 'K19', 'CQUI', '24520101', 'Nguyễn Hà My', 'HN-HK', 'FEMALE'],
  ['TTDPT', 'K20', 'CQUI', '25520102', 'Trần Minh Châu', 'DNG-HC', 'FEMALE'],
  ['TTNT', 'K20', 'CQUI', '25520103', 'Lê Hoàng Nam', 'HUE-PV', 'MALE'],
  ['HTTT', 'K19', 'CQUI', '24520104', 'Phạm Ngọc Anh', 'CT-NK', 'FEMALE'],
  ['TMDT', 'K18', 'CQUI', '23520105', 'Võ Gia Bảo', 'AG-CT', 'MALE'],
  ['KTMT', 'K19', 'CQUI', '24520106', 'Đặng Quốc Việt', 'DNA-LT', 'MALE'],
  ['TKVM', 'K20', 'CQUI', '25520107', 'Bùi Phương Thảo', 'KH-CL', 'FEMALE'],
  ['MMT', 'K18', 'CQUI', '23520108', 'Hoàng Đức Huy', 'NA-ND', 'MALE'],
  ['ATTT', 'K19', 'CLC', '24520109', 'Đỗ Thanh Tâm', 'TN-BC', 'FEMALE'],
  ['CNTT', 'K20', 'CQUI', '25520110', 'Ngô Minh Quân', 'LD-DT', 'MALE'],
  ['KHDL', 'K20', 'CQUI', '25520111', 'Huỳnh Bảo Trân', 'VL-LH', 'FEMALE'],
  ['KHMT', 'K20', 'CLC', '25520112', 'Vũ Nhật Minh', 'HP-DS', 'MALE'],
  ['HTTT', 'K20', 'CLC', '25520113', 'Phan Thùy Linh', 'QNI-VC', 'FEMALE'],
] as const

for (const [major, cohort, system, code, name, district, gender] of curriculumProfiles) {
  if (
    !curriculumExamples.some(
      (plan) =>
        plan.majorCode === major && plan.cohortCode === cohort && plan.systemCode === system,
    ) ||
    !profileCatalog.districts.some(({ code }) => code === district)
  ) {
    throw new Error(`Invalid curriculum demo profile: ${code}`)
  }
  STUDENTS.push({ major, cohort, system, code, name, district, gender })
}

export type StudentInfo = {
  id: number
  code: string
  userId: number
  cohort: string
  system: string
  /** HS-02: rate of the highest-priority group, 0 when none. */
  discountRate: number
  groups: string[]
}

export type People = {
  /** pdt.hang — Phòng Đào tạo. */
  academic: number
  /** tv.lan — Phòng Tài vụ, thu ngân. */
  cashier: number
  /** tv.viet — both Phòng Tài vụ and Phòng Đào tạo. */
  finance: number
  lecturers: Map<string, number>
  students: Map<string, StudentInfo>
}

export async function seedPeople(db: Db, catalog: Catalog): Promise<People> {
  // Reference rows are persisted so BM1 profile data is protected by foreign keys.
  const provinces = await db.province.createManyAndReturn({ data: profileCatalog.provinces })
  const provinceIds = new Map(provinces.map((province) => [province.code, province.id]))
  const districts = await db.district.createManyAndReturn({
    data: profileCatalog.districts.map((district) => ({
      code: district.code,
      name: district.name,
      provinceId: must(provinceIds, district.provinceCode),
      isRemote: district.isRemote,
    })),
  })
  const districtIds = new Map(districts.map((district) => [district.code, district.id]))

  // Every account shares one password, so hash once: argon2id is deliberately slow (NFR-08).
  const passwordHash = await Bun.password.hash(DEV_PASSWORD, { algorithm: 'argon2id' })
  const account = (username: string, fullName: string, roles: Role[], email: string) => ({
    username,
    fullName,
    roles,
    email,
    passwordHash,
    mustChangePassword: false,
  })

  const [pdtHang, tvLan, tvViet] = await db.user.createManyAndReturn({
    data: [
      account('pdt.hang', 'Đỗ Thu Hằng', [Role.ACADEMIC_OFFICE], 'pdt.hang@uit.edu.vn'),
      account('tv.lan', 'Ngô Thị Lan', [Role.FINANCE_OFFICE], 'tv.lan@uit.edu.vn'),
      account(
        'tv.viet',
        'Trịnh Quốc Việt',
        [Role.FINANCE_OFFICE, Role.ACADEMIC_OFFICE],
        'tv.viet@uit.edu.vn',
      ),
    ],
  })
  if (!pdtHang || !tvLan || !tvViet) throw new Error('staff accounts were not created')

  const staff = await db.lecturer.createManyAndReturn({
    data: LECTURERS.map(([lecturerCode, fullName]) => ({ lecturerCode, fullName })),
    select: { id: true, lecturerCode: true },
  })
  const lecturers = new Map(staff.map(({ lecturerCode, id }) => [lecturerCode, id]))

  const students = new Map<string, StudentInfo>()
  for (const seed of STUDENTS) {
    const email = seed.email ?? `${seed.code}@gm.uit.edu.vn`
    const user = await db.user.create({
      data: {
        ...account(seed.code, seed.name, [Role.STUDENT], email),
        mustChangePassword: seed.mustChangePassword ?? false,
        lastLoginAt: seed.mustChangePassword ? null : addDays(DEMO_NOW, -3),
      },
    })
    const groups = seed.groups ?? []
    const applied = groups.map((code) => must(catalog.priorityGroups, code))
    const best = applied.reduce<(typeof applied)[number] | undefined>(
      (top, group) =>
        !top ||
        group.discountRate > top.discountRate ||
        (group.discountRate === top.discountRate && group.priority > top.priority)
          ? group
          : top,
      undefined,
    )
    const student = await db.student.create({
      data: {
        dateOfBirth: new Date(`${2000 + Number(seed.code.slice(0, 2)) - 18}-05-15`),
        gender:
          seed.gender ??
          ([
            'Trần Thị Mai',
            'Hoàng Thị Nhi',
            'Trịnh Bảo Ngọc',
            'Đặng Thanh Trang',
            'Bùi Ngọc Linh',
          ].includes(seed.name)
            ? 'FEMALE'
            : 'MALE'),
        hometownDistrictId: must(
          districtIds,
          seed.district ?? (groups.includes('DTTS_VUNG_SAU') ? 'D02' : 'D01'),
        ),
        majorCode: seed.major ?? profileCatalog.majors[0]!.code,
        studentCode: seed.code,
        userId: user.id,
        fullName: seed.name,
        email,
        cohortId: must(catalog.cohorts, seed.cohort).id,
        trainingSystemId: must(catalog.systems, seed.system),
        priorityGroups: {
          create: applied.map((group) => ({ priorityGroupId: group.id })),
        },
      },
    })
    students.set(seed.code, {
      id: student.id,
      code: seed.code,
      userId: user.id,
      cohort: seed.cohort,
      system: seed.system,
      discountRate: best?.discountRate ?? 0,
      groups,
    })
  }

  return {
    academic: pdtHang.id,
    cashier: tvLan.id,
    finance: tvViet.id,
    lecturers,
    students,
  }
}
