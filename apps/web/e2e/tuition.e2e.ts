import { expect, test } from '@playwright/test'

import { choose } from './dropdown'

const PASSWORD = 'Dkhp@2026'

test.use({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true })

async function login(page: import('@playwright/test').Page, code: string): Promise<void> {
  await page.goto('/login')
  await page.getByLabel('MSSV hoặc mã cán bộ').fill(code)
  await page.getByLabel('Mật khẩu', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Đăng nhập' }).click()
  await expect(page).toHaveURL(/\/student$/)
  await page.goto('/student/tuition')
}

test('HP-02: chỉ có dự kiến khi đăng ký, không mở thanh toán', async ({ page }) => {
  await login(page, '24520001')
  await expect(page.getByTestId('tuition-term-select')).toHaveAttribute('data-value', '20262')
  await expect(page.getByRole('heading', { name: /Học phí dự kiến/ })).toBeVisible()
  await expect(page.getByText(/Lý thuyết .*27.000/)).toBeVisible()
  await expect(page.getByText(/Thực hành .*37.000/)).toBeVisible()
  await expect(page.getByTestId('tuition-qr-image')).toHaveCount(0)
  await expect(page.getByTestId('tuition-settled')).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
})

test('thiếu giá vẫn xem được trạng thái chờ', async ({ page }) => {
  await login(page, '25520001')
  await expect(page.getByText(/Chờ bảng phí/)).toBeVisible()
  await expect(page.getByTestId('tuition-qr-card')).toHaveCount(0)
})

test('chỉ tính dòng học lại còn hiệu lực', async ({ page }) => {
  await login(page, '24520009')
  await expect(page.getByText('81.000 đ', { exact: true }).first()).toBeVisible()
  await expect(page.getByTestId('tuition-ledger')).toHaveCount(0)
})

test('số dư có kỳ trước được hiển thị riêng', async ({ page }) => {
  await login(page, '24520005')
  await expect(page.getByText('500.000 đ', { exact: true })).toBeVisible()
})

test('quá hạn còn nợ: banner cảnh báo với hạn đóng của HK1', async ({ page }) => {
  await login(page, '24520011')
  await choose(page.getByTestId('tuition-term-select'), '20261')
  await expect(page.getByTestId('tuition-overdue')).toContainText('quá hạn')
  await expect(page.getByTestId('tuition-overdue')).toContainText('31/10/2026')
})

test('TT-03: đã đóng đủ thì không còn QR', async ({ page }) => {
  await login(page, '24520002')
  await choose(page.getByTestId('tuition-term-select'), '20261')
  await expect(page.getByTestId('tuition-settled')).toBeVisible()
  await expect(page.getByTestId('tuition-bm7')).toContainText('12.000.000 đ')
  await expect(page.getByTestId('tuition-qr-card')).toHaveCount(0)
  await expect(page.getByTestId('tuition-qr-image')).toHaveCount(0)
})

test('B.2 H3: sao chép thì hiện Đang chờ tiền về và tự kiểm tra định kỳ', async ({ page }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await login(page, '24520011')
  await page.getByRole('button', { name: 'Sao chép Nội dung chuyển khoản' }).click()
  await expect(page.getByTestId('tuition-waiting')).toContainText('Đang chờ tiền về')
  await expect(page.getByText('Tôi đã chuyển nhưng chưa thấy ghi nhận')).toBeVisible()
})

test('B.2 H3: lưu ảnh QR rồi tự chuyển cảnh khi tiền về', async ({ page }) => {
  await login(page, '24520011')
  const image = page.getByTestId('tuition-qr-image')
  await expect(image).toBeVisible()
  expect((await image.getAttribute('src'))?.startsWith('data:image/png;base64,')).toBe(true)

  type OverviewResponse = {
    selected?: {
      bm7: { outstandingAmount: number; paidAmount: number; netAmount: number }
    }
  }
  type ReceiptRow = {
    id: number
    number: string
    studentCode: string
    studentName: string
    cohortCode: string
    trainingSystemCode: string
    termCode: string
    termName: string
    channel: string
    amount: number
    amountInWords: string
    paidAt: string
    collector: string | null
    note: string | null
  }
  let paid = false
  await page.route(/\/api\/tuition(?:\?|$)/, async (route) => {
    const response = await route.fetch()
    const json = (await response.json()) as OverviewResponse
    if (paid && json.selected) {
      json.selected.bm7.outstandingAmount = 0
      json.selected.bm7.paidAmount = json.selected.bm7.netAmount
    }
    await route.fulfill({ response, json })
  })
  await page.route('**/api/tuition/receipts', async (route) => {
    const response = await route.fetch()
    const json = (await response.json()) as ReceiptRow[]
    if (paid && !json.some((receipt) => receipt.number === 'PT-20261-00012')) {
      json.unshift({
        id: 999_999,
        number: 'PT-20261-00012',
        studentCode: '24520011',
        studentName: 'Nguyễn Minh An',
        cohortCode: 'K19',
        trainingSystemCode: 'CQUI',
        termCode: '20261',
        termName: 'HK1 2026–2027',
        channel: 'BANK_TRANSFER',
        amount: 5_000_000,
        amountInWords: 'Năm triệu đồng chẵn',
        paidAt: '2027-01-06T02:15:00.000Z',
        collector: null,
        note: null,
      })
    }
    await route.fulfill({ response, json })
  })

  const download = page.waitForEvent('download')
  await page.getByTestId('tuition-qr-save').click()
  expect((await download).suggestedFilename()).toBe('QR-HP2452001120261.png')
  await expect(page.getByTestId('tuition-waiting')).toContainText('Đang chờ tiền về')

  paid = true
  await expect(page.getByTestId('tuition-settled')).toBeVisible({ timeout: 12_000 })
  await expect(page.getByTestId('tuition-qr-card')).toHaveCount(0)
  await expect(page.getByTestId('tuition-arrived')).toContainText('5.000.000 đ')
  await expect(page.getByTestId('tuition-arrived')).toContainText('PT-20261-00012')
  await expect(page.getByRole('button', { name: 'Xem phiếu thu' })).toBeVisible()
})
