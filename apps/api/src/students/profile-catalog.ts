import { academicReference } from '../academics/academic-reference'
import { historicalDistricts } from './historical-districts'

// Demo rule from the BM1 source article: a district is marked remote when the article
// lists at least one difficult/remote commune or village inside it.
export const remoteDistrictCodes = new Set([
  '219', // Lục Ngạn
  '653', // Krông Bông
  '648', // Cư M'gar
  '650', // Krông Năng
  '150', // Đà Bắc
  '153', // Kim Bôi
  '157', // Lạc Sơn
  '155', // Tân Lạc
  '156', // Mai Châu
  'D02', // Mường Tè
  '084', // Si Ma Cai
  '082', // Bát Xát
  '089', // Văn Bàn
  '085', // Bắc Hà
  '087', // Bảo Yên
  '083', // Mường Khương
  '422', // Con Cuông
  '415', // Quế Phong
  '421', // Quỳnh Lưu
  '138', // Trấn Yên
])

// Tỉnh/thành theo Nghị quyết 202/2025/QH15.
const provinces = [
  { code: 'P01', name: 'Thành phố Hồ Chí Minh' },
  { code: 'P02', name: 'Lai Châu' },
  { code: 'AG', name: 'An Giang' },
  { code: 'BN', name: 'Bắc Ninh' },
  { code: 'CM', name: 'Cà Mau' },
  { code: 'CT', name: 'Cần Thơ' },
  { code: 'CB', name: 'Cao Bằng' },
  { code: 'DNG', name: 'Đà Nẵng' },
  { code: 'DL', name: 'Đắk Lắk' },
  { code: 'DB', name: 'Điện Biên' },
  { code: 'DNA', name: 'Đồng Nai' },
  { code: 'DT', name: 'Đồng Tháp' },
  { code: 'GL', name: 'Gia Lai' },
  { code: 'HN', name: 'Hà Nội' },
  { code: 'HT', name: 'Hà Tĩnh' },
  { code: 'HP', name: 'Hải Phòng' },
  { code: 'HUE', name: 'Huế' },
  { code: 'HY', name: 'Hưng Yên' },
  { code: 'KH', name: 'Khánh Hòa' },
  { code: 'LD', name: 'Lâm Đồng' },
  { code: 'LS', name: 'Lạng Sơn' },
  { code: 'LC', name: 'Lào Cai' },
  { code: 'NA', name: 'Nghệ An' },
  { code: 'NB', name: 'Ninh Bình' },
  { code: 'PT', name: 'Phú Thọ' },
  { code: 'QNG', name: 'Quảng Ngãi' },
  { code: 'QNI', name: 'Quảng Ninh' },
  { code: 'QT', name: 'Quảng Trị' },
  { code: 'SL', name: 'Sơn La' },
  { code: 'TN', name: 'Tây Ninh' },
  { code: 'TNG', name: 'Thái Nguyên' },
  { code: 'TH', name: 'Thanh Hóa' },
  { code: 'TQ', name: 'Tuyên Quang' },
  { code: 'VL', name: 'Vĩnh Long' },
]

/** Read-only reference data shared by the API and development seed. */
export const profileCatalog = {
  provinces,
  districts: historicalDistricts.map(([provinceCode, code, name]) => ({
    code,
    name,
    provinceCode,
    isRemote: remoteDistrictCodes.has(code),
  })),
  ...academicReference,
}
