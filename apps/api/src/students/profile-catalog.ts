/** Read-only demo reference data shared by the API and development seed. */
export const profileCatalog = {
  provinces: [
    { code: 'P01', name: 'Tỉnh mẫu 1' },
    { code: 'P02', name: 'Tỉnh mẫu 2' },
  ],
  districts: [
    { code: 'D01', name: 'Huyện mẫu 1', provinceCode: 'P01', isRemote: false },
    { code: 'D02', name: 'Huyện mẫu 2', provinceCode: 'P02', isRemote: true },
  ],
  faculties: [
    { code: 'CNPM', name: 'Công nghệ phần mềm' },
    { code: 'KHMT', name: 'Khoa học máy tính' },
  ],
  majors: [
    { code: 'KTPM', name: 'Kỹ thuật phần mềm', facultyCode: 'CNPM' },
    { code: 'KHMT', name: 'Khoa học máy tính', facultyCode: 'KHMT' },
  ],
}
