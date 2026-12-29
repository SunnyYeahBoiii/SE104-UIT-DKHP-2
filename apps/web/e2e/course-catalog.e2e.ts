import { expect, test } from '@playwright/test'

import { choose } from './dropdown'

test('BM2 and BM3 preserve the catalog and curriculum captured at lock', async ({
  page,
}, testInfo) => {
  await page.goto('/login')
  await page.getByLabel('MSSV hoặc mã cán bộ').fill('pdt.hang')
  await page.getByLabel('Mật khẩu', { exact: true }).fill('Dkhp@2026')
  await page.getByRole('button', { name: 'Đăng nhập' }).click()
  await expect(page).toHaveURL(/\/staff$/)
  await page.getByRole('link', { name: 'Chương trình học' }).click()
  await expect(page.getByRole('tab', { name: 'Chương trình học' })).toBeEnabled()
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
  await dialog.getByLabel('Môn điều kiện 1').fill('SE100')
  await page.getByRole('option', { name: /^SE100 ·/ }).click()
  await dialog.getByRole('button', { name: 'Lưu môn học' }).click()
  await expect(dialog.getByRole('alert')).toContainText('Điều kiện tạo chu kỳ')
  await dialog.getByRole('button', { name: 'Hủy', exact: true }).click()

  await page.getByRole('tab', { name: 'Chương trình học' }).click()
  await page.getByRole('button', { name: 'Thêm chương trình' }).click()
  await choose(dialog.getByLabel('Khoa', { exact: true }), 'CNPM')
  await choose(dialog.getByLabel('Ngành', { exact: true }), 'TTDPT')
  await choose(dialog.getByLabel('Khóa', { exact: true }), { label: 'K19' })
  await choose(dialog.getByLabel('Hệ đào tạo', { exact: true }), { label: /Chính quy/ })
  await dialog.getByRole('button', { name: 'Thêm dòng môn' }).click()
  await dialog.getByLabel('Môn học 1').fill('bm2e2e')
  await page.getByRole('option', { name: /^BM2E2E ·/ }).click()
  await dialog.getByLabel('Ghi chú 1').fill('Ghi chú trước khi chốt')
  await dialog.getByRole('button', { name: 'Lưu chương trình' }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByRole('row').filter({ hasText: 'K19' })).toBeVisible()
  await page.getByRole('tab', { name: 'Danh sách môn học' }).click()

  await choose(page.getByLabel('Danh mục', { exact: true }), '20263')
  await page.getByRole('button', { name: 'Chốt danh mục' }).click()
  await page.getByRole('button', { name: 'Xác nhận chốt' }).click()
  await expect(page.getByText(/Đã chốt danh mục kỳ 20263 lúc/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Thêm môn', exact: true })).toHaveCount(0)
  await expect(page.getByRole('cell', { name: 'Môn BM2 đã cập nhật' })).toBeVisible()
  await page.getByRole('tab', { name: 'Chương trình học' }).click()
  const curriculum = page.getByRole('row').filter({ hasText: 'K19' })
  // Khoa first, then Ngành; nothing is listed before both are chosen.
  await expect(page.getByLabel('Ngành', { exact: true })).toBeDisabled()
  await choose(page.getByLabel('Khoa', { exact: true }), 'CNPM')
  await choose(page.getByLabel('Ngành', { exact: true }), 'TTDPT')
  await curriculum.getByRole('button', { name: 'Sửa', exact: true }).click()
  await expect(dialog.getByLabel('Ngành', { exact: true })).toBeDisabled()
  await dialog.getByLabel('Ghi chú 1').fill('Ghi chú sau khi chốt')
  await dialog.getByRole('button', { name: 'Lưu chương trình' }).click()
  await expect(dialog).toBeHidden()
  await choose(page.getByLabel('Phiên bản chương trình'), '20263')
  await choose(page.getByLabel('Khoa', { exact: true }), 'CNPM')
  await choose(page.getByLabel('Ngành', { exact: true }), 'TTDPT')
  await curriculum.getByRole('button', { name: 'Xem', exact: true }).click()
  await expect(dialog.getByText('Ghi chú trước khi chốt')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Sửa', exact: true })).toHaveCount(0)
  await page.screenshot({ path: testInfo.outputPath('bm2-course-catalog.png'), fullPage: true })
})
