import { expect, test, type Page } from '@playwright/test'

import { choose } from './dropdown'

async function openCatalog(page: Page) {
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
}

const search = (page: Page) => page.getByPlaceholder('Nhập mã hoặc tên môn')
const term = (page: Page) => page.getByLabel('Học kỳ', { exact: true })

test('DT-18: mỗi kỳ một danh sách môn, kỳ đang mở chỉ để xem', async ({ page }) => {
  await openCatalog(page)
  // The seed keeps 20262 in Đăng ký and 20263 in Chuẩn bị; the page starts at the one to prepare.
  await expect(term(page)).toContainText('20263 · Chuẩn bị')
  await expect(page.getByTestId('courses-locked')).toHaveCount(0)
  await search(page).fill('SE104')
  await expect(page.getByRole('button', { name: 'Thêm môn', exact: true })).toBeEnabled()
  await expect(page.getByRole('button', { name: 'Sửa SE104', exact: true })).toBeEnabled()

  await choose(term(page), '20262')
  await expect(page.getByTestId('courses-locked')).toContainText(
    'Đã chốt danh sách môn học kỳ 20262',
  )
  await expect(page.getByRole('row', { name: /^SE104TH / })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Thêm môn', exact: true })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Sửa SE104', exact: true })).toHaveCount(0)
})

test('BM2: xem hết môn tương đương mà bảng không xô lệch', async ({ page }) => {
  await openCatalog(page)
  await search(page).fill('AI00')
  const trigger = page.getByRole('button', { name: /CE005, CS005, DS005/ })
  const table = page.getByRole('table')
  await expect(trigger).toBeVisible()
  const cells = () =>
    table.locator('td').evaluateAll((all) =>
      all.map((cell) => {
        const { x, y, width, height } = cell.getBoundingClientRect()
        return [x, y, width, height]
      }),
    )
  const before = await cells()
  await trigger.click()
  await expect(page.getByRole('dialog', { name: 'Môn tương đương' })).toContainText('NT015, SE005')
  expect(await cells()).toEqual(before)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog', { name: 'Môn tương đương' })).toHaveCount(0)
})

test('BM2: thêm, sửa rồi chốt danh sách của một kỳ', async ({ page }, testInfo) => {
  await openCatalog(page)
  const dialog = page.getByRole('dialog')
  await search(page).fill('CE121')
  await expect(page.getByRole('cell', { name: 'CE122, CE125' })).toBeVisible()
  await search(page).fill('BM2E2E')
  await page.getByRole('button', { name: 'Thêm môn', exact: true }).click()
  await dialog.getByLabel('Mã môn', { exact: true }).fill('BM2E2E')
  await dialog.getByLabel('Tên môn', { exact: true }).fill('Môn kiểm thử BM2')
  await expect(dialog.getByLabel('Số tiết')).toHaveCount(0)
  for (const code of ['CE121', 'CE122']) {
    await dialog.getByLabel('Thêm môn tương đương').fill(code)
    await page.getByRole('option', { name: new RegExp('^' + code + ' ·') }).click()
  }
  await dialog.getByLabel('Số tín chỉ').fill('3')
  await expect(dialog.getByText('Tương ứng 45 tiết')).toBeVisible()
  await dialog.getByRole('button', { name: 'Lưu môn học' }).click()
  await expect(dialog).toBeHidden()
  await page.getByRole('button', { name: 'Sửa BM2E2E', exact: true }).click()
  await dialog.getByLabel('Tên môn', { exact: true }).fill('Môn BM2 đã cập nhật')
  await dialog.getByRole('button', { name: 'Bỏ môn tương đương CE121' }).click()
  await dialog.getByLabel('Số tín chỉ').fill('4')
  await dialog.getByRole('button', { name: 'Lưu môn học' }).click()
  const edited = page.getByRole('row').filter({ hasText: 'Môn BM2 đã cập nhật' })
  await expect(edited.getByRole('cell').nth(3)).toHaveText('60')
  await expect(edited.getByRole('cell').nth(4)).toHaveText('4')
  await expect(edited.getByRole('cell').nth(6)).toHaveText('CE122')

  await search(page).fill('SE104')
  await page.getByRole('button', { name: 'Sửa SE104', exact: true }).click()
  await dialog.getByRole('button', { name: 'Thêm điều kiện' }).click()
  await dialog.getByLabel('Môn điều kiện 3').fill('SE104TH')
  await expect(page.getByRole('option', { name: /^SE104TH ·/ })).toBeVisible()
  await page.keyboard.press('Escape')
  await dialog.getByRole('button', { name: 'Hủy' }).click()

  // The course was added to 20263 only.
  await search(page).fill('BM2E2E')
  await choose(term(page), '20262')
  await expect(page.getByText('Không tìm thấy môn học.')).toBeVisible()
  await choose(term(page), '20263')
  await expect(edited).toBeVisible()

  await page.getByRole('button', { name: 'Chốt danh sách môn' }).click()
  await page.getByRole('button', { name: 'Xác nhận chốt' }).click()
  await expect(page.getByTestId('courses-locked')).toContainText(
    'Đã chốt danh sách môn học kỳ 20263',
  )
  await expect(page.getByRole('button', { name: 'Thêm môn', exact: true })).toBeDisabled()
  await expect(edited).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('bm2-course-list.png'), fullPage: true })
})

test('BM3: thêm, sửa và xoá chương trình học theo khoá', async ({ page }) => {
  await openCatalog(page)
  const dialog = page.getByRole('dialog')
  await page.getByRole('tab', { name: 'Chương trình học' }).click()
  await expect(page.getByLabel('Phiên bản chương trình')).toHaveCount(0)
  // Khoa first, then Ngành; nothing is listed before both are chosen.
  await expect(page.getByLabel('Ngành', { exact: true })).toBeDisabled()
  await page.getByRole('button', { name: 'Thêm chương trình' }).click()
  await choose(dialog.getByLabel('Khoa', { exact: true }), 'CNPM')
  await choose(dialog.getByLabel('Ngành', { exact: true }), 'TTDPT')
  await choose(dialog.getByLabel('Khóa', { exact: true }), { label: 'K19' })
  await choose(dialog.getByLabel('Hệ đào tạo', { exact: true }), { label: /Chính quy/ })
  await dialog.getByRole('button', { name: 'Thêm dòng môn' }).click()
  await dialog.getByLabel('Môn học 1').fill('se104')
  await page.getByRole('option', { name: /^SE104 ·/ }).click()
  await dialog.getByLabel('Ghi chú 1').fill('Ghi chú đầu')
  await dialog.getByRole('button', { name: 'Lưu chương trình' }).click()
  await expect(dialog).toBeHidden()

  const curriculum = page.getByRole('row').filter({ hasText: 'K19' })
  await curriculum.getByRole('button', { name: 'Sửa', exact: true }).click()
  await expect(dialog.getByLabel('Ngành', { exact: true })).toBeDisabled()
  await dialog.getByLabel('Ghi chú 1').fill('Ghi chú đã sửa')
  await dialog.getByRole('button', { name: 'Lưu chương trình' }).click()
  await expect(dialog).toBeHidden()
  await curriculum.getByRole('button', { name: 'Xem', exact: true }).click()
  await expect(dialog.getByText('Ghi chú đã sửa')).toBeVisible()
  await page.keyboard.press('Escape')

  const remove = curriculum.getByRole('button', { name: /^Xoá .* K19 · / })
  await remove.click()
  await page.getByRole('button', { name: 'Huỷ', exact: true }).click()
  await expect(curriculum).toBeVisible()
  await remove.click()
  await page.getByRole('button', { name: 'Xoá chương trình', exact: true }).click()
  await expect(curriculum).toHaveCount(0)
})
