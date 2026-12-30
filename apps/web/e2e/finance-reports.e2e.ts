import { expect, test, type Page } from '@playwright/test'

import { choose } from './dropdown'

const PASSWORD = 'Dkhp@2026'

async function loginAsFinance(page: Page) {
  await page.goto('/login')
  await page.getByLabel('MSSV hoặc mã cán bộ').fill('tv.lan')
  await page.getByLabel('Mật khẩu', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Đăng nhập' }).click()
  await expect(page).toHaveURL(/\/staff$/)
}

test('D.4.1: finance overview shows term stats, daily collections and pending work', async ({
  page,
}) => {
  await loginAsFinance(page)
  await expect(page.getByRole('heading', { name: 'Tổng quan thu học phí' })).toBeVisible()
  await expect(page.getByTestId('stat-Số tiền phải đóng')).toContainText('đ')
  await expect(page.getByTestId('stat-Đã thu')).toContainText('Chuyển khoản')
  await expect(page.getByTestId('stat-Số tiền còn lại')).toContainText('đ')
  await expect(page.getByTestId('stat-Tỉ lệ đã đóng đủ')).toContainText('%')
  await choose(page.getByLabel('Chọn học kỳ tổng quan'), '20261')
  await expect(page.getByTestId('finance-daily-chart')).toBeVisible()
  await expect(page.getByTestId('finance-todos')).toContainText('Giao dịch chưa khớp')
  await expect(page.getByTestId('finance-todos')).toContainText('Sinh viên còn nợ sau hạn đóng')
  await expect(page.getByTestId('finance-todos')).toContainText('thiếu bảng phí')
})

test('D.4.3: ledger covers all ledger types, links receipts and has no write buttons', async ({
  page,
}) => {
  await loginAsFinance(page)
  await page.goto('/staff/debts')
  await page.getByLabel('Mã số sinh viên').fill('24520013')
  await page.getByRole('button', { name: 'Xem công nợ' }).click()

  await expect(page.getByTestId('debt-ledger')).toBeVisible()
  await expect(page.getByTestId('debt-ledger-types').locator('span')).toHaveCount(10)
  await expect(page.getByRole('heading', { name: /24520013/ })).toBeVisible()
  // The seed carries no recalculation since #52; its grouping is covered by the API suites.
  await expect(page.getByTestId('debt-credit')).toContainText('đ')
  await expect(page.getByRole('button', { name: /Sửa|Xoá|Tạo dòng/ })).toHaveCount(0)

  await page.getByLabel('Mã số sinh viên').fill('24520005')
  await page.getByRole('button', { name: 'Xem công nợ' }).click()
  await expect(page.getByRole('heading', { name: /24520005/ })).toBeVisible()
  await choose(page.getByLabel('Học kỳ công nợ'), '20261')
  // A receipt opens on this page, so the student being looked up is not lost.
  const receipt = page.getByTestId('debt-ledger').getByRole('button', { name: /PT-20261-/ })
  const number = (await receipt.textContent()) ?? ''
  await receipt.click()
  await expect(page.getByTestId('receipt-dialog')).toContainText(number)
  await expect(page).toHaveURL(/\/staff\/debts$/)
  await page.getByTestId('receipt-dialog-close').click()
  await expect(page.getByTestId('receipt-dialog')).toHaveCount(0)
  await expect(page.getByRole('heading', { name: /24520005/ })).toBeVisible()
  await expect(
    page.getByTestId('debt-ledger').getByRole('link', { name: /Giao dịch/ }),
  ).toBeVisible()
})

test('D.4.6: receipts filter by term/channel/date and carry the filtered total', async ({
  page,
}) => {
  await loginAsFinance(page)
  await page.goto('/staff/receipts')
  await expect(page.getByTestId('receipt-row-PT-20261-00006')).toBeVisible()
  await expect(page.getByTestId('receipts-total')).toContainText('24 phiếu')

  await choose(page.getByLabel('Lọc theo học kỳ'), '20261')
  await expect(page.getByTestId('receipts-total')).toContainText('24 phiếu')
  await choose(page.getByLabel('Lọc theo kênh thu'), 'BANK_TRANSFER')
  await expect(page.getByTestId('receipt-row-PT-20261-00003')).toBeVisible()
  await expect(page.getByTestId('receipt-row-PT-20261-00006')).toBeVisible()
  await expect(page.getByTestId('receipt-row-PT-20261-00013')).toHaveCount(0)
  await expect(page.getByTestId('receipts-total')).toContainText('18.500.000 đ')

  await choose(page.getByLabel('Lọc theo kênh thu'), '')
  await page.getByLabel('Từ ngày').fill('2026-08-18')
  await page.getByLabel('Đến ngày').fill('2026-08-18')
  await expect(page.getByTestId('receipts-total')).toContainText('24 phiếu')
  await expect(page.getByText('Không có nút huỷ phiếu thu.')).toBeVisible()
})

test('D.4.6: a receipt row opens that receipt in a dialog as a copy', async ({ page }) => {
  await loginAsFinance(page)
  await page.goto('/staff/receipts')
  const dialog = page.getByTestId('receipt-dialog')

  // Anywhere on the row opens it, not only the number.
  await page.getByTestId('receipt-row-PT-20261-00003').getByText('Chuyển khoản').click()
  await expect(dialog.getByTestId('bm6-number')).toContainText('PT-20261-00003')
  await expect(dialog.getByTestId('bm6-copy')).toHaveText('BẢN SAO')
  await expect(dialog.getByTestId('bm6-words')).toContainText('đồng')
  await expect(page).toHaveURL(/\?receipt=PT-20261-00003$/)

  // One sheet: neither the list behind nor the dialog frame adds pages.
  await page.emulateMedia({ media: 'print' })
  await expect(page.getByTestId('receipts-table')).toBeHidden()
  const pdf = (await page.pdf({ preferCSSPageSize: true })).toString('latin1')
  expect(pdf.match(/\/Type\s*\/Page\b/g)).toHaveLength(1)
  await page.emulateMedia({ media: 'screen' })

  await page.getByTestId('receipt-dialog-close').click()
  await expect(dialog).toHaveCount(0)
  await expect(page).toHaveURL(/\/staff\/receipts$/)

  await page.getByRole('button', { name: 'Xem phiếu thu PT-20261-00006' }).press('Enter')
  await expect(dialog.getByTestId('bm6-number')).toContainText('PT-20261-00006')
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)

  // The ledger links here with the receipt in the URL.
  await page.goto('/staff/receipts?receipt=PT-20261-00013')
  await expect(dialog.getByTestId('bm6-number')).toContainText('PT-20261-00013')
})

test('D.4.8/D.5: BM7 lists debtors, totals, exports xlsx and previews A4 landscape print', async ({
  page,
}) => {
  await loginAsFinance(page)
  await page.goto('/staff/bm7?termCode=20261')
  const table = page.getByTestId('bm7-table')
  // Wait for the 20261 debtor. The total row also renders while switching terms.
  const studentCodes = table.locator('td[data-label="MSSV"]')
  await expect(studentCodes).toHaveText(['24520011'])
  await expect(page.getByTestId('bm7-total')).toContainText('TỔNG')
  await expect(page.getByText(/Ba con số luôn tính lại từ sổ cái/)).toBeVisible()

  await choose(page.getByLabel('Lọc theo khoá'), { label: 'K18' })
  await expect(studentCodes).toHaveCount(0)
  await expect(page.getByTestId('bm7-total')).toBeVisible()

  await choose(page.getByLabel('Lọc theo khoá'), '')
  await expect(studentCodes).toHaveText(['24520011'])
  const excel = page.getByRole('link', { name: 'Xuất Excel' })
  await expect(excel).toHaveAttribute('href', /\/api\/finance\/bm7\/export\?termCode=20261/)

  await page.getByRole('button', { name: 'Xem trước bản in' }).click()
  await expect(page.getByTestId('bm7-page-number').first()).toContainText('Trang 1/')
  await expect(
    page.getByRole('heading', { name: 'BÁO CÁO SINH VIÊN CHƯA HOÀN THÀNH HỌC PHÍ' }).first(),
  ).toBeVisible()
  const sheetPage = await page
    .locator('.bm7-sheet')
    .first()
    .evaluate((element) => getComputedStyle(element).page)
  expect(sheetPage).toBe('bm7')
  await expect(page.getByRole('button', { name: 'Xuất PDF' })).toBeVisible()
})
