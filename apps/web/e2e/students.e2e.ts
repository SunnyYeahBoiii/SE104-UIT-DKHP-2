import { expect, test } from '@playwright/test'

const STAFF_PASSWORD = 'Dkhp@2026'

async function loginAsStaff(page: import('@playwright/test').Page) {
  await page.goto('/login')
  await page.getByLabel('MSSV hoặc mã cán bộ').fill('pdt.hang')
  await page.getByLabel('Mật khẩu', { exact: true }).fill(STAFF_PASSWORD)
  await page.getByRole('button', { name: 'Đăng nhập' }).click()
  await expect(page).toHaveURL(/\/staff$/)
}

test('tạo hồ sơ → mật khẩu hiện một lần → sinh viên đăng nhập bằng mật khẩu đó', async ({
  page,
}) => {
  const code = '25520888'
  await loginAsStaff(page)
  await page.goto('/staff/students')
  await page.getByRole('button', { name: 'Thêm sinh viên' }).click()

  await page.getByLabel('MSSV', { exact: true }).fill(code)
  await page.getByLabel('Họ tên', { exact: true }).fill('E2E Sinh viên Mới')
  await page.getByLabel('Ngày sinh', { exact: true }).fill('2007-05-15')
  await page.getByLabel('Giới tính', { exact: true }).selectOption('MALE')
  await page.getByLabel('Tỉnh', { exact: true }).selectOption('P01')
  await page.getByLabel('Huyện', { exact: true }).selectOption('D01')
  await page.getByLabel('Khoa', { exact: true }).selectOption('CNPM')
  await page.getByLabel('Ngành', { exact: true }).selectOption('KTPM')
  await page.getByLabel('Email', { exact: true }).fill(`${code}@gm.uit.edu.vn`)
  await page.getByLabel('Khoá tuyển sinh', { exact: true }).selectOption({ label: 'K20 · 2025' })
  await page.getByLabel('Hệ đào tạo', { exact: true }).selectOption({ label: 'CQUI · Chính quy' })
  await page.getByRole('button', { name: 'Lưu', exact: true }).click()

  const secretDialog = page.getByRole('dialog', { name: 'Mật khẩu ban đầu' })
  await expect(secretDialog).toBeVisible()
  const close = secretDialog.getByRole('button', { name: 'Đóng', exact: true })
  await expect(close).toBeDisabled()
  const temporaryPassword = await secretDialog.getByLabel('Mật khẩu ban đầu').inputValue()
  expect(temporaryPassword).toMatch(/[a-z]/)
  expect(temporaryPassword).toMatch(/[A-Z]/)
  expect(temporaryPassword).toMatch(/[0-9]/)
  await secretDialog.getByLabel('Tôi đã lưu').check()
  await expect(close).toBeEnabled()
  await close.click()

  await expect(page.getByRole('link', { name: code })).toBeVisible()
  await page.getByRole('button', { name: 'Đăng xuất' }).click()
  await expect(page).toHaveURL(/\/login/)

  await page.getByLabel('MSSV hoặc mã cán bộ').fill(code)
  await page.getByLabel('Mật khẩu', { exact: true }).fill(temporaryPassword)
  await page.getByRole('button', { name: 'Đăng nhập' }).click()
  await expect(page).toHaveURL(/\/change-password/)
  await expect(page.getByRole('heading', { name: 'Đặt mật khẩu mới' })).toBeVisible()
})

test('row opens the BM1 profile and registration forms together', async ({ page }) => {
  await loginAsStaff(page)
  await page.goto('/staff/students')
  await page.getByRole('row').filter({ hasText: '24520001' }).getByText('Nguyễn Minh An').click()
  await expect(page).toHaveURL(/\/staff\/students\/24520001$/)
  await expect(page.getByRole('heading', { name: 'Nguyễn Minh An' })).toBeVisible()
  await expect(page.getByText('Kỹ thuật phần mềm', { exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Phiếu đăng ký theo học kỳ' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Xoá hồ sơ' })).toHaveCount(0)
  await expect(page.getByRole('tab', { name: 'Nhật ký' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Sửa hồ sơ', exact: true }).click()
  await expect(page.getByLabel('MSSV', { exact: true })).toBeDisabled()
  const province = page.getByLabel('Tỉnh', { exact: true })
  const faculty = page.getByLabel('Khoa', { exact: true })
  await expect(province.getByRole('option', { name: 'Hà Nội', exact: true })).toHaveCount(1)
  await province.selectOption('P02')
  await faculty.selectOption('HTTT')
  await page.getByLabel('Ngành', { exact: true }).selectOption('TMDT')
  await page.getByLabel('Huyện', { exact: true }).selectOption('D02')
  await page.getByRole('button', { name: 'Lưu', exact: true }).click()
  await expect(page.getByText(/Huyện Mường Tè, Lai Châu/)).toBeVisible()
  await expect(page.getByText('Thương mại điện tử', { exact: true })).toBeVisible()
})
