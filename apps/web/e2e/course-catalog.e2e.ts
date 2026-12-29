import { expect, test } from '@playwright/test'

test('BM2 supports edits, shows cycle errors and opens term snapshots read-only', async ({
  page,
}, testInfo) => {
  await page.goto('/login')
  await page.getByLabel('MSSV hoặc mã cán bộ').fill('pdt.hang')
  await page.getByLabel('Mật khẩu', { exact: true }).fill('Dkhp@2026')
  await page.getByRole('button', { name: 'Đăng nhập' }).click()
  await expect(page).toHaveURL(/\/staff$/)
  await page.getByRole('link', { name: 'Chương trình học' }).click()
  await expect(page.getByRole('tab', { name: 'Chương trình học' })).toBeDisabled()
  await expect(page.getByRole('tab', { name: 'Danh sách môn học' })).toHaveAttribute(
    'aria-selected',
    'true',
  )

  await page.getByRole('button', { name: 'Thêm môn', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Mã môn', { exact: true }).fill('BM2E2E')
  await dialog.getByLabel('Tên môn', { exact: true }).fill('Môn kiểm thử BM2')
  await dialog.getByLabel('Số tiết').fill('45')
  await dialog.getByRole('button', { name: 'Lưu môn học' }).click()
  await expect(dialog).toBeHidden()
  await page.getByRole('button', { name: 'Sửa BM2E2E', exact: true }).click()
  await dialog.getByLabel('Tên môn', { exact: true }).fill('Môn BM2 đã cập nhật')
  await dialog.getByRole('button', { name: 'Lưu môn học' }).click()
  await expect(page.getByRole('cell', { name: 'Môn BM2 đã cập nhật' })).toBeVisible()

  await page.getByRole('button', { name: 'Sửa SE104', exact: true }).click()
  await dialog.getByRole('button', { name: 'Thêm điều kiện' }).click()
  const option = await dialog
    .getByLabel('Môn điều kiện 1')
    .locator('option')
    .filter({ hasText: /^SE100 ·/ })
    .getAttribute('value')
  await dialog.getByLabel('Môn điều kiện 1').selectOption(option!)
  await dialog.getByRole('button', { name: 'Lưu môn học' }).click()
  await expect(dialog.getByRole('alert')).toContainText('Điều kiện tạo chu kỳ')
  await dialog.getByRole('button', { name: 'Hủy', exact: true }).click()

  await page.getByLabel('Danh mục', { exact: true }).selectOption('20263')
  await page.getByRole('button', { name: 'Chốt danh mục' }).click()
  await page.getByRole('button', { name: 'Xác nhận chốt' }).click()
  await expect(page.getByText(/Đã chốt danh mục kỳ 20263 lúc/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Thêm môn', exact: true })).toHaveCount(0)
  await expect(page.getByRole('cell', { name: 'Môn BM2 đã cập nhật' })).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('bm2-course-catalog.png'), fullPage: true })
})
