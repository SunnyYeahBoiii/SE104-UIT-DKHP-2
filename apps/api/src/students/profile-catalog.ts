import { academicReference } from '../academics/academic-reference'

// Tỉnh/thành theo Nghị quyết 202/2025/QH15. BM1 giữ tên quận/huyện cũ làm dữ liệu mẫu
// cho hồ sơ lịch sử, mỗi tỉnh/thành có ít nhất một lựa chọn.
const locations = [
  ['P01', 'Thành phố Hồ Chí Minh', 'D01', 'Quận 1'],
  ['P02', 'Lai Châu', 'D02', 'Huyện Mường Tè'],
  ['AG', 'An Giang', 'AG-CT', 'Huyện Châu Thành'],
  ['BN', 'Bắc Ninh', 'BN-GL', 'Huyện Gia Bình'],
  ['CM', 'Cà Mau', 'CM-TVD', 'Huyện Trần Văn Thời'],
  ['CT', 'Cần Thơ', 'CT-NK', 'Quận Ninh Kiều'],
  ['CB', 'Cao Bằng', 'CB-TL', 'Huyện Trùng Khánh'],
  ['DNG', 'Đà Nẵng', 'DNG-HC', 'Quận Hải Châu'],
  ['DL', 'Đắk Lắk', 'DL-EH', "Huyện Ea H'leo"],
  ['DB', 'Điện Biên', 'DB-TC', 'Huyện Tủa Chùa'],
  ['DNA', 'Đồng Nai', 'DNA-LT', 'Huyện Long Thành'],
  ['DT', 'Đồng Tháp', 'DT-TN', 'Huyện Tam Nông'],
  ['GL', 'Gia Lai', 'GL-DP', 'Huyện Đak Pơ'],
  ['HN', 'Hà Nội', 'HN-HK', 'Quận Hoàn Kiếm'],
  ['HT', 'Hà Tĩnh', 'HT-NX', 'Huyện Nghi Xuân'],
  ['HP', 'Hải Phòng', 'HP-DS', 'Quận Đồ Sơn'],
  ['HUE', 'Huế', 'HUE-PV', 'Huyện Phú Vang'],
  ['HY', 'Hưng Yên', 'HY-KC', 'Huyện Khoái Châu'],
  ['KH', 'Khánh Hòa', 'KH-CL', 'Huyện Cam Lâm'],
  ['LD', 'Lâm Đồng', 'LD-DT', 'Huyện Đức Trọng'],
  ['LS', 'Lạng Sơn', 'LS-HL', 'Huyện Hữu Lũng'],
  ['LC', 'Lào Cai', 'LC-BT', 'Huyện Bảo Thắng'],
  ['NA', 'Nghệ An', 'NA-ND', 'Huyện Nam Đàn'],
  ['NB', 'Ninh Bình', 'NB-GV', 'Huyện Gia Viễn'],
  ['PT', 'Phú Thọ', 'PT-LT', 'Huyện Lâm Thao'],
  ['QNG', 'Quảng Ngãi', 'QNG-BS', 'Huyện Bình Sơn'],
  ['QNI', 'Quảng Ninh', 'QNI-VC', 'Huyện Vân Đồn'],
  ['QT', 'Quảng Trị', 'QT-VL', 'Huyện Vĩnh Linh'],
  ['SL', 'Sơn La', 'SL-MS', 'Huyện Mai Sơn'],
  ['TN', 'Tây Ninh', 'TN-BC', 'Huyện Bến Cầu'],
  ['TNG', 'Thái Nguyên', 'TNG-DT', 'Huyện Đại Từ'],
  ['TH', 'Thanh Hóa', 'TH-HH', 'Huyện Hoằng Hóa'],
  ['TQ', 'Tuyên Quang', 'TQ-SD', 'Huyện Sơn Dương'],
  ['VL', 'Vĩnh Long', 'VL-LH', 'Huyện Long Hồ'],
] as const

/** Read-only demo reference data shared by the API and development seed. */
export const profileCatalog = {
  provinces: locations.map(([code, name]) => ({ code, name })),
  districts: [
    ...locations.map(([provinceCode, , code, name]) => ({
      code,
      name,
      provinceCode,
      isRemote: code === 'D02',
    })),
    { code: 'HCM-CC', name: 'Huyện Củ Chi', provinceCode: 'P01', isRemote: false },
    { code: 'HN-TT', name: 'Huyện Thanh Trì', provinceCode: 'HN', isRemote: false },
  ],
  ...academicReference,
}
