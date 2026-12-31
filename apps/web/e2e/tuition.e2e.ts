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

type OverviewResponse = {
  selected?: {
    bm7: { outstandingAmount: number; paidAmount: number }
  }
}

/** Adds bank transfers on top of the real API responses, so the seeded debt itself never changes. */
async function mockBank(page: import('@playwright/test').Page) {
  const receipts: Record<string, unknown>[] = []
  let received = 0
  let failing = false
  let failures = 0
  let checks = 0
  await page.route(/\/api\/tuition(?:\?|$)/, async (route) => {
    if (failing) {
      failures += 1
      await route.abort()
      return
    }
    checks += 1
    const response = await route.fetch()
    const json = (await response.json()) as OverviewResponse
    if (json.selected) {
      json.selected.bm7.outstandingAmount -= received
      json.selected.bm7.paidAmount += received
    }
    await route.fulfill({ response, json })
  })
  await page.route('**/api/tuition/receipts', async (route) => {
    const response = await route.fetch()
    const json = (await response.json()) as Record<string, unknown>[]
    await route.fulfill({ response, json: [...receipts, ...json] })
  })
  return {
    transfer(amount: number, number: string) {
      received += amount
      // Transfers share one paidAt, so the API may list the older receipt first.
      receipts.push({
        id: 999_000 + receipts.length,
        number,
        studentCode: '24520011',
        studentName: 'Nguyễn Minh An',
        cohortCode: 'K19',
        trainingSystemCode: 'CQUI',
        termCode: '20261',
        termName: 'HK1 2026–2027',
        channel: 'BANK_TRANSFER',
        amount,
        amountInWords: '',
        paidAt: '2027-01-06T02:15:00.000Z',
        collector: null,
        note: null,
      })
    },
    fail(value: boolean) {
      failing = value
    },
    failures: () => failures,
    checks: () => checks,
  }
}

// A background check may still be in flight when a test ends.
test.afterEach(({ page }) => page.unrouteAll({ behavior: 'ignoreErrors' }))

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

  const bank = await mockBank(page)

  const download = page.waitForEvent('download')
  await page.getByTestId('tuition-qr-save').click()
  expect((await download).suggestedFilename()).toBe('QR-HP2452001120261.png')
  await expect(page.getByTestId('tuition-waiting')).toContainText('Đang chờ tiền về')

  bank.transfer(5_000_000, 'PT-20261-00012')
  await expect(page.getByTestId('tuition-settled')).toBeVisible({ timeout: 12_000 })
  await expect(page.getByTestId('tuition-qr-card')).toHaveCount(0)
  await expect(page.getByTestId('tuition-arrived')).toContainText('5.000.000 đ')
  await expect(page.getByTestId('tuition-arrived')).toContainText('PT-20261-00012')
  await expect(page.getByRole('link', { name: 'Xem phiếu thu' })).toHaveAttribute(
    'href',
    '/student/receipts/PT-20261-00012',
  )
})

test('quét thẳng QR trên màn hình: tiền về từng phần vẫn tự hiện, không cần bấm gì', async ({
  page,
}) => {
  const bank = await mockBank(page)
  await login(page, '24520011')
  await expect(page.getByTestId('tuition-qr-image')).toBeVisible()
  await expect(page.getByTestId('tuition-outstanding')).toHaveText('5.000.000 đ')

  bank.transfer(2_000_000, 'PT-20261-00012')
  await expect(page.getByTestId('tuition-arrived')).toContainText('Đã nhận 2.000.000 đ', {
    timeout: 12_000,
  })
  await expect(page.getByTestId('tuition-arrived')).toContainText('PT-20261-00012')
  await expect(page.getByTestId('tuition-outstanding')).toHaveText('3.000.000 đ')
  await expect(page.getByTestId('tuition-qr-image')).toBeVisible()
  await expect(page.getByTestId('tuition-waiting')).toHaveCount(0)

  bank.transfer(3_000_000, 'PT-20261-00013')
  await expect(page.getByTestId('tuition-settled')).toBeVisible({ timeout: 12_000 })
  await expect(page.getByTestId('tuition-arrived')).toContainText('Đã nhận 3.000.000 đ')
  await expect(page.getByTestId('tuition-arrived')).toContainText('PT-20261-00013')
  await expect(page.getByTestId('tuition-qr-card')).toHaveCount(0)
})

test('đang xem QR thì thấy ngay thông báo, nút sao chép không nhảy chỗ', async ({ page }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  const bank = await mockBank(page)
  await login(page, '24520011')
  await expect(page.getByTestId('tuition-qr-image')).toBeVisible()
  await page
    .getByTestId('tuition-qr-image')
    .evaluate((image) => image.scrollIntoView({ block: 'start' }))
  const copy = page.getByRole('button', { name: 'Sao chép Ngân hàng' })
  await copy.scrollIntoViewIfNeeded()
  const before = await copy.boundingBox()

  await copy.click()
  await expect(page.getByTestId('tuition-waiting')).toBeInViewport({ ratio: 1 })
  expect((await copy.boundingBox())?.y).toBe(before?.y)

  bank.transfer(2_000_000, 'PT-20261-00012')
  await expect(page.getByTestId('tuition-arrived')).toBeInViewport({ ratio: 1, timeout: 12_000 })
  const notice = await page.getByTestId('tuition-arrived').boundingBox()
  const tabs = await page.getByRole('navigation', { name: 'Điều hướng sinh viên' }).boundingBox()
  expect(notice!.y + notice!.height).toBeLessThanOrEqual(tabs!.y)
})

test('mất mạng khi đang tự kiểm tra: giữ nguyên trang, có mạng lại thì cập nhật', async ({
  page,
}) => {
  const bank = await mockBank(page)
  await login(page, '24520011')
  await expect(page.getByTestId('tuition-qr-image')).toBeVisible()

  bank.fail(true)
  await expect.poll(bank.failures, { timeout: 12_000 }).toBeGreaterThan(0)
  await expect(page.getByTestId('tuition-qr-image')).toBeVisible()
  await expect(page.getByTestId('tuition-outstanding')).toHaveText('5.000.000 đ')

  bank.transfer(5_000_000, 'PT-20261-00012')
  bank.fail(false)
  await expect(page.getByTestId('tuition-settled')).toBeVisible({ timeout: 12_000 })
})

test('quay lại tab thì kiểm tra tiền về ngay, tab ẩn thì không gọi', async ({ page }) => {
  const bank = await mockBank(page)
  await page.clock.install()
  await login(page, '24520011')
  await expect(page.getByTestId('tuition-qr-image')).toBeVisible()

  const setVisibility = (state: 'hidden' | 'visible') =>
    page.evaluate((value) => {
      Object.defineProperty(document, 'visibilityState', { value, configurable: true })
      document.dispatchEvent(new Event('visibilitychange'))
    }, state)

  await setVisibility('hidden')
  await page.clock.pauseAt(Date.now() + 60_000)
  const before = bank.checks()
  bank.transfer(5_000_000, 'PT-20261-00012')
  await page.clock.runFor(20_000)
  expect(bank.checks()).toBe(before)
  await expect(page.getByTestId('tuition-outstanding')).toHaveText('5.000.000 đ')

  // The clock stays paused, so only the visibility change can trigger this check.
  await setVisibility('visible')
  await expect(page.getByTestId('tuition-settled')).toBeVisible()
})
