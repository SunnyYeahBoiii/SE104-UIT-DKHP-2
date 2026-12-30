import { expect, test, type Page } from '@playwright/test'

import { choose } from './dropdown'

const PASSWORD = 'Dkhp@2026'

async function loginAsAcademic(page: Page) {
  await page.goto('/login')
  await page.getByLabel('MSSV hoặc mã cán bộ').fill('pdt.hang')
  await page.getByLabel('Mật khẩu', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Đăng nhập' }).click()
  await expect(page).toHaveURL(/\/staff$/)
  await page.goto('/staff/groups')
  await expect(page.getByRole('heading', { name: 'Đối tượng ưu tiên và khoá' })).toBeVisible()
}

const termSelect = (page: Page) => page.getByLabel('Học kỳ', { exact: true })
const lietSiRow = (page: Page) => page.getByRole('row', { name: /LIET_SI/ })

test('C.4.4: hai tab, cột bắt buộc, bảng của kỳ đang đăng ký chỉ để xem', async ({ page }) => {
  await loginAsAcademic(page)

  await expect(page.getByRole('tab', { name: 'Đối tượng ưu tiên' })).toBeVisible()
  await expect(page.getByRole('tab', { name: 'Khoá tuyển sinh' })).toBeVisible()
  for (const column of ['Tên đối tượng', 'Tỉ lệ giảm', 'Số sinh viên đang thuộc']) {
    await expect(page.getByRole('columnheader', { name: column })).toBeVisible()
  }
  // ADR-0037: the percentage alone decides which group applies, so there is no rank to show.
  await expect(page.getByRole('columnheader', { name: 'Độ ưu tiên' })).toHaveCount(0)

  // The page opens on the next term to open; the seed keeps 20262 in Đăng ký.
  await expect(termSelect(page)).toHaveAttribute('data-value', '20263')
  await choose(termSelect(page), '20262')
  await expect(page.getByTestId('priority-groups-locked')).toContainText(
    'Đã chốt đối tượng ưu tiên học kỳ 20262 lúc',
  )
  const lietSi = lietSiRow(page)
  await expect(lietSi).toContainText('80%')
  await expect(page.getByRole('button', { name: 'Thêm đối tượng' })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Chốt đối tượng ưu tiên' })).toHaveCount(0)
  for (const name of ['Sửa Con liệt sĩ', 'Xoá Con liệt sĩ']) {
    await expect(lietSi.getByRole('button', { name })).toBeDisabled()
    await expect(lietSi.getByRole('button', { name })).toHaveAttribute('title', /20262/)
  }
  await choose(termSelect(page), '20261')
  await expect(page.getByTestId('priority-groups-locked')).toContainText(
    'Học kỳ 20261 đã qua giai đoạn chuẩn bị.',
  )

  await page.getByRole('tab', { name: 'Khoá tuyển sinh' }).click()
  await expect(termSelect(page)).toHaveCount(0)
  await expect(page.getByTestId('priority-groups-locked')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Thêm khoá' })).toBeEnabled()
  for (const column of [
    'Tên khoá',
    'Năm nhập học',
    'Số sinh viên',
    'Số bảng phí',
    'Số khung giờ',
  ]) {
    await expect(page.getByRole('columnheader', { name: column })).toBeVisible()
  }
  const k18 = page.getByRole('row', { name: /K18/ })
  await expect(k18.getByRole('button', { name: 'Xoá khoá K18' })).toHaveCount(0)
})

test('ADR-0038: mỗi kỳ một bảng; chốt kỳ nào chỉ khoá kỳ đó', async ({ page }) => {
  await loginAsAcademic(page)
  const lietSi = lietSiRow(page)
  const edit = lietSi.getByRole('button', { name: /^Sửa/ })

  // 20262 is in Đăng ký, and 20263 can still be edited.
  await expect(termSelect(page)).toHaveAttribute('data-value', '20263')
  await expect(
    page.getByText('Kỳ 20263 chờ chốt đối tượng ưu tiên để mở đăng ký.', { exact: false }),
  ).toBeVisible()
  await edit.click()
  const drawer = page.getByRole('dialog')
  await expect(drawer.getByLabel('Mã', { exact: true })).toBeDisabled()
  await drawer.getByLabel('Tỉ lệ giảm', { exact: true }).fill('75')
  await drawer.getByRole('button', { name: 'Lưu' }).click()
  await expect(lietSi).toContainText('75%')
  await choose(termSelect(page), '20262')
  await expect(lietSi).toContainText('80%')
  await expect(edit).toBeDisabled()

  await choose(termSelect(page), '20263')
  await expect(lietSi).toContainText('75%')
  const lock = page.getByRole('button', { name: 'Chốt đối tượng ưu tiên' })
  await lock.click()
  const dialog = page.getByRole('alertdialog')
  await expect(dialog).toContainText('Không thể bỏ chốt. Các kỳ khác không bị ảnh hưởng.')
  await dialog.getByRole('button', { name: 'Huỷ' }).click()
  await expect(dialog).toBeHidden()
  await expect(edit).toBeEnabled()

  await lock.click()
  await dialog.getByRole('button', { name: 'Xác nhận chốt' }).click()
  await expect(page.getByText('Đã chốt đối tượng ưu tiên học kỳ 20263.').first()).toBeVisible()
  await expect(page.getByTestId('priority-groups-locked')).toContainText(
    'Đã chốt đối tượng ưu tiên học kỳ 20263 lúc',
  )
  await expect(lock).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Thêm đối tượng' })).toBeDisabled()
  await expect(edit).toBeDisabled()

  await page.getByRole('tab', { name: 'Khoá tuyển sinh' }).click()
  await expect(page.getByRole('button', { name: 'Thêm khoá' })).toBeEnabled()
})

test('C.4.4: thêm, sửa khoá tuyển sinh; không có nút xoá khoá', async ({ page }) => {
  await loginAsAcademic(page)
  const code = `W41E2E${Date.now().toString().slice(-6)}`

  await page.getByRole('tab', { name: 'Khoá tuyển sinh' }).click()
  await page.getByRole('button', { name: 'Thêm khoá' }).click()
  await page.getByLabel('Mã').fill(code)
  await page.getByLabel('Năm nhập học').fill('2027')
  await page.getByRole('button', { name: 'Lưu' }).click()
  const cohort = page.getByRole('row', { name: new RegExp(code) })
  await expect(cohort).toContainText('2027')

  await cohort.getByRole('button', { name: `Sửa khoá ${code}` }).click()
  await page.getByLabel('Năm nhập học').fill('2028')
  await page.getByRole('button', { name: 'Lưu' }).click()
  await expect(page.getByRole('row', { name: new RegExp(code) })).toContainText('2028')

  await expect(page.getByRole('button', { name: `Xoá khoá ${code}` })).toHaveCount(0)
})
