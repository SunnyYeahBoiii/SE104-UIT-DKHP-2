import { expect, test, type Page } from '@playwright/test'
import { workbook } from '../../api/test/fixtures/extension-workbook'

async function login(page: Page, username: string) {
  await page.goto('/login')
  await page.getByLabel('MSSV hoặc mã cán bộ').fill(username)
  await page.getByLabel('Mật khẩu', { exact: true }).fill('Dkhp@2026')
  await page.getByRole('button', { name: 'Đăng nhập' }).click()
  await expect(page).toHaveURL(/\/staff$/)
}

test('ADR-0022: finance cannot open an extension round', async ({ page }) => {
  await login(page, 'tv.lan')
  const response = await page.request.post('/api/academics/terms/20262/extensions/1/open')
  expect(response.status()).toBe(403)
  expect((await response.json()).code).toBe('FORBIDDEN')
})

test('ADR-0022: confirm deadlines, validate real Excel, replace and lock a roster', async ({
  page,
}) => {
  await login(page, 'pdt.hang')
  await page.goto('/staff/terms')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const dialog = page.getByRole('dialog')
  await page.getByRole('button', { name: /20263/ }).click()
  await page.getByLabel('Số đợt gia hạn').selectOption('1')
  await page.getByLabel('Hạn đợt 1').fill('2027-09-07T17:00')
  await button('Chốt hạn học phí').click()
  await expect(page.getByText('Đã chốt hạn chung và 1 đợt gia hạn.')).toBeVisible()
  await page.getByRole('button', { name: /20262/ }).click()
  await expect(page.getByLabel('Hạn đóng học phí', { exact: true })).toBeDisabled()
  const open = async () => {
    await button('Mở đợt tiếp theo').click()
    await button('Xác nhận mở đợt').click()
  }
  const preview = async (...codes: string[]) => {
    const file = await workbook(...codes)
    await page.getByLabel('Tệp Excel gia hạn').setInputFiles({
      name: file.originalname,
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: file.buffer,
    })
    await button('Xem trước danh sách').click()
    await expect(dialog).toBeVisible()
  }
  await open()
  await expect(button('Mở đợt tiếp theo')).toBeDisabled()
  const a = '24520001',
    b = '24520002',
    c = '24520003'
  await preview(a, b)
  await expect(dialog).toContainText('Thêm (2)')
  await button('Xác nhận áp dụng').click()
  await expect(page.getByText('2 sinh viên · Đang mở')).toBeVisible()
  await preview(a, '99999999', a)
  await expect(dialog).toContainText('Dòng 3')
  await expect(dialog).toContainText('Dòng 4')
  const download = page.waitForEvent('download')
  await button('Tải báo cáo lỗi').click()
  const csv = await (await download).createReadStream()
  let text = ''
  for await (const part of csv) text += String(part)
  expect(text).toContain('99999999')
  expect(text).toContain('bị trùng')
  await dialog.getByRole('button', { name: 'Đóng' }).click()
  await preview(a, c)
  await expect(dialog).toContainText('Thêm (1)')
  await expect(dialog).toContainText('Loại (1)')
  await expect(dialog).toContainText(b)
  await button('Xác nhận áp dụng').click()
  await expect(dialog).toHaveCount(0)
  await open()
  await expect(page.getByText('2 sinh viên · Đã khóa')).toBeVisible()
  await preview(b)
  await expect(dialog).toContainText('chưa thuộc đợt 1')
  await dialog.getByRole('button', { name: 'Đóng' }).click()
  await preview(c)
  await button('Xác nhận áp dụng').click()
  await expect(page.getByText('1 sinh viên · Đang mở')).toBeVisible()
})
