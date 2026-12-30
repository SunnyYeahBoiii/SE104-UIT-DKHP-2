import { expect, test, type Page } from '@playwright/test'

import { choose } from './dropdown'

const PASSWORD = 'Dkhp@2026'

async function openTimetable(page: Page) {
  await page.goto('/login')
  await page.getByLabel('MSSV hoặc mã cán bộ').fill('pdt.hang')
  await page.getByLabel('Mật khẩu', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Đăng nhập' }).click()
  await expect(page).toHaveURL(/\/staff$/)
  await page.goto('/staff/sections')
  await expect(page.getByRole('heading', { name: 'Thời khoá biểu và lớp' })).toBeVisible()
}

test('C.4.6/LHP-01: form lớp đầy đủ, cảnh báo khi đóng lớp và lịch tổng theo phòng', async ({
  page,
}) => {
  await openTimetable(page)

  await expect(page.getByLabel('Học kỳ', { exact: true })).toHaveText('20263 · Chuẩn bị')
  await expect(page.getByText('Đã có 0 môn mở · 0 lớp · 0 buổi học.')).toBeVisible()
  await page.getByRole('button', { name: 'Nhập thời khoá biểu', exact: true }).click()
  await page
    .getByLabel('Chọn tệp Excel thời khoá biểu')
    .setInputFiles('../api/test/fixtures/tkb_hk2_2027.xlsx')
  await page.getByRole('button', { name: 'Nhập', exact: true }).click()
  await page.getByRole('button', { name: 'Xem thời khoá biểu' }).click()

  await expect(page.getByRole('tab', { name: 'Môn mở' })).toHaveCount(0)
  await expect(page.getByRole('tab', { name: /Lớp học phần/ })).toBeVisible()
  await expect(page.getByRole('tab', { name: 'Lịch tổng' })).toBeVisible()

  await page.getByRole('tab', { name: /Lớp học phần/ }).click()
  const code = `ZZ.P${Date.now().toString().slice(-5)}`
  await page.getByRole('button', { name: 'Thêm lớp' }).click()
  const dialog = page.getByRole('dialog', { name: 'Thêm lớp học phần' })
  await expect(dialog).toBeVisible()
  for (const label of [
    'Mã lớp',
    'Môn mở',
    'Hệ đào tạo',
    'Giảng viên',
    'Sĩ số tối đa',
    'Khoá dành cho',
    'Ngôn ngữ',
    'Ghi chú',
  ])
    await expect(dialog.getByLabel(label)).toBeVisible()

  await dialog.getByLabel('Mã lớp').fill(code)
  await dialog.getByLabel('Sĩ số tối đa').fill('25')
  await dialog.getByRole('button', { name: 'Thêm buổi học' }).click()
  await expect(dialog.getByLabel('Thứ buổi 1')).toBeVisible()
  await dialog.getByRole('button', { name: 'Lưu lớp học phần' }).click()
  await expect(dialog).toHaveCount(0)

  const row = page.getByRole('row', { name: new RegExp(code) })
  await expect(row).toBeVisible()
  await expect(row.getByRole('link', { name: `Danh sách sinh viên ${code}` })).toBeVisible()
  await row.getByRole('button', { name: 'Sửa' }).click()
  const editor = page.getByRole('dialog', { name: `Sửa lớp ${code}` })
  await expect(editor).toBeVisible()
  // Escape closes an open dropdown first; a click on the gray area closes the drawer.
  await editor.getByLabel('Hệ đào tạo').click()
  await expect(page.getByRole('option').first()).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('option')).toHaveCount(0)
  await expect(editor).toBeVisible()
  await page.mouse.click(20, 300)
  await expect(editor).toHaveCount(0)
  await row.getByRole('button', { name: 'Sửa' }).click()
  await editor.getByRole('button', { name: 'Đóng lớp' }).click()
  const confirm = page.getByRole('alertdialog', { name: 'Đóng lớp học phần' })
  await expect(confirm).toContainText('Chưa có sinh viên nào đăng ký.')
  await confirm.getByRole('button', { name: 'Đóng lớp' }).click()
  await expect(page.getByText(`Đã đóng lớp ${code}.`)).toBeVisible()
  // The class stays in the list, marked closed and no longer editable.
  await expect(row).toContainText('Đã đóng')
  await expect(row.getByRole('button', { name: 'Sửa' })).toHaveCount(0)
  await expect(row.getByRole('link', { name: `Danh sách sinh viên ${code}` })).toBeVisible()

  await page.getByRole('tab', { name: 'Lịch tổng' }).click()
  await expect(page.getByLabel('Xem lịch tổng theo')).toBeVisible()
  await expect(page.getByRole('columnheader', { name: 'Tiết' })).toBeVisible()
})

test('LHP-02: từ Đăng ký chỉ sửa được sĩ số và điền giảng viên/phòng trống', async ({ page }) => {
  await openTimetable(page)
  await expect(page.getByLabel('Học kỳ', { exact: true })).toHaveText('20263 · Chuẩn bị')
  await choose(page.getByLabel('Học kỳ', { exact: true }), '20262')
  await expect(page.getByLabel('Học kỳ', { exact: true })).toHaveAttribute('data-value', '20262')

  await page.getByRole('tab', { name: /Lớp học phần/ }).click()
  await expect(
    page.getByText(/Từ giai đoạn Đăng ký chỉ sửa được sĩ số và điền giảng viên, phòng còn trống/),
  ).toBeVisible({ timeout: 15_000 })
  await expect(page.getByRole('button', { name: 'Thêm lớp' })).toBeDisabled()
  const row = page.getByRole('row', { name: /CE119\.P21\.1/ })
  await row.getByRole('button', { name: 'Sửa' }).click()
  const dialog = page.getByRole('dialog', { name: 'Sửa lớp CE119.P21.1' })
  await expect(dialog.getByLabel('Mã lớp')).toBeDisabled()
  await expect(dialog.getByLabel('Sĩ số tối đa')).not.toBeDisabled()
  await expect(dialog.getByLabel('Giảng viên')).not.toBeDisabled()
})

test('ADR-0035: đóng lớp ở giai đoạn Đăng ký thì lớp rời khỏi phiếu của sinh viên', async ({
  page,
  browser,
}) => {
  await openTimetable(page)
  await expect(page.getByLabel('Học kỳ', { exact: true })).toHaveText('20263 · Chuẩn bị')
  await choose(page.getByLabel('Học kỳ', { exact: true }), '20262')
  await page.getByRole('tab', { name: /Lớp học phần/ }).click()
  const row = page.getByRole('row', { name: /^SE113\.P21 / })
  const group = page.getByRole('row', { name: /^SE113\.P21\.1 / })
  await row.getByRole('button', { name: 'Sửa' }).click()
  await page
    .getByRole('dialog', { name: 'Sửa lớp SE113.P21' })
    .getByRole('button', { name: 'Đóng lớp' })
    .click()

  const confirm = page.getByRole('alertdialog', { name: 'Đóng lớp học phần' })
  await expect(confirm).toContainText('Các nhóm thực hành cũng bị đóng: SE113.P21.1.')
  await expect(confirm).toContainText('SE113.P21 (2), SE113.P21.1 (2)')
  await confirm.getByRole('button', { name: 'Đóng lớp' }).click()
  await expect(page.getByText(/xoá lớp khỏi danh sách đăng ký của 2 sinh viên/)).toBeVisible()
  for (const closed of [row, group]) {
    await expect(closed).toContainText('Đã đóng')
    await expect(closed.locator('[data-label="Đã đăng ký"]')).toHaveText('0')
  }

  const student = await (await browser.newContext()).newPage()
  await student.goto('/login')
  await student.getByLabel('MSSV hoặc mã cán bộ').fill('24520003')
  await student.getByLabel('Mật khẩu', { exact: true }).fill(PASSWORD)
  await student.getByRole('button', { name: 'Đăng nhập' }).click()
  await expect(student).toHaveURL(/\/student$/)
  await student.goto('/student/registration')
  await student.getByText(/^Đã huỷ \(/).click()
  for (const code of ['SE113.P21', 'SE113.P21.1'])
    await expect(student.getByTestId(`cancel-reason-${code}`)).toHaveText(
      'Phòng Đào tạo đã đóng lớp SE113.P21',
    )
})
