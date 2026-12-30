import { expect, test, type Page } from '@playwright/test'

import { choose } from './dropdown'

async function loginAsStaff(page: Page) {
  await page.goto('/login')
  await page.getByLabel('MSSV hoặc mã cán bộ').fill('pdt.hang')
  await page.getByLabel('Mật khẩu', { exact: true }).fill('Dkhp@2026')
  await page.getByRole('button', { name: 'Đăng nhập' }).click()
  await expect(page).toHaveURL(/\/staff$/)
}

test('overview shows the term timeline, phase stats and the todo list', async ({ page }) => {
  await loginAsStaff(page)
  await expect(page.getByRole('heading', { name: 'Tổng quan' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Trục thời gian học kỳ' }).first()).toBeVisible()
  await expect(page.getByTestId('stat-Lớp đầy')).toBeVisible()
  await expect(page.getByTestId('staff-todos')).not.toContainText('chưa có bảng phí')
  await expect(page.getByTestId('staff-todos')).toContainText(/lớp đã đầy/i)
})

test('the monitoring table polls, filters and reports a too-small capacity in the cell', async ({
  page,
}) => {
  let polls = 0
  page.on('request', (request) => {
    if (request.url().includes('/api/monitor/20262/sections')) polls += 1
  })
  await loginAsStaff(page)
  await page.goto('/staff/registration')
  const indicator = page.getByTestId('updated-ago')
  await expect(indicator).toHaveText(/Cập nhật \d+ giây trước/)
  await expect.poll(() => polls, { timeout: 12_000, intervals: [500] }).toBeGreaterThan(1)

  await page.getByRole('button', { name: 'Đã đầy' }).click()
  await expect(page.getByRole('row', { name: /CS106\.P21(?!\.)/ })).toBeVisible()
  await expect(page.getByRole('row', { name: /SE104\.P21/ })).toHaveCount(0)
  await choose(page.getByLabel('Lọc theo hệ'), 'CLC')
  await expect(page.getByRole('row', { name: /CS106\.P21(?!\.)/ })).toHaveCount(0)
  await choose(page.getByLabel('Lọc theo hệ'), '')
  await page.getByRole('button', { name: 'Tất cả' }).click()

  const capacity = page.getByLabel('Sĩ số CS106.P21', { exact: true })
  await capacity.fill('0')
  await capacity.press('Tab')
  await expect(page.locator('td [role="alert"]')).toContainText('Không được nhỏ hơn 1')
})

test('LHP-02: a class code opens the class drawer under the rules of the term phase', async ({
  page,
}) => {
  await loginAsStaff(page)
  await page.goto('/staff/registration')
  const code = 'CE119.P21.1'
  const capacity = page.getByLabel(`Sĩ số ${code}`)
  await expect(capacity).toBeVisible()
  const before = Number(await capacity.inputValue())

  const save = async (value: number) => {
    await page.getByRole('button', { name: `Sửa lớp ${code}` }).click()
    const dialog = page.getByRole('dialog', { name: `Sửa lớp ${code}` })
    // The seed keeps 20262 in Đăng ký: only the capacity and what is still empty can change.
    await expect(dialog).toContainText('Từ giai đoạn Đăng ký chỉ sửa được sĩ số')
    await expect(dialog.getByLabel('Mã lớp')).toBeDisabled()
    await expect(dialog.getByRole('button', { name: 'Đóng lớp' })).toBeVisible()
    await dialog.getByLabel('Sĩ số tối đa').fill(String(value))
    await dialog.getByRole('button', { name: 'Lưu lớp học phần' }).click()
    await expect(dialog).toHaveCount(0)
    await expect(page.getByText(`Đã lưu lớp ${code}.`).first()).toBeVisible()
    await expect(capacity).toHaveValue(String(value))
  }
  await save(before + 1)
  await save(before)
})

test('the student list shows the roster and exports an .xlsx file', async ({ page }) => {
  await loginAsStaff(page)
  await page.goto('/staff/sections/SE104.P21?term=20262')
  await expect(page.getByRole('columnheader', { name: 'Hình thức học' })).toBeVisible()
  await expect(page.getByRole('row', { name: /24520001/ })).toContainText('Lần đầu')
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByLabel('Xuất Excel danh sách sinh viên').click(),
  ])
  expect(download.suggestedFilename()).toBe('BB01_SE104.P21.xlsx')
})

test('the post-chốt tab lists students below the minimum credits and exports them', async ({
  page,
}) => {
  await loginAsStaff(page)
  await page.goto('/staff/registration')
  await choose(page.getByLabel('Học kỳ', { exact: true }), '20261')
  await page.getByRole('tab', { name: 'Dưới tín chỉ tối thiểu' }).click()
  await expect(
    page.getByRole('row', { name: /24520003/ }).getByRole('cell', { name: '4', exact: true }),
  ).toBeVisible()
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByLabel('Xuất Excel danh sách dưới tín chỉ tối thiểu').click(),
  ])
  expect(download.suggestedFilename()).toBe('duoi-tin-chi-toi-thieu_20261.xlsx')
})

test('LHP-02: cancelling is not offered while registration is still running', async ({ page }) => {
  await loginAsStaff(page)
  await page.goto('/staff/registration?tab=underfilled')
  await choose(page.getByLabel('Học kỳ', { exact: true }), '20262')
  await expect(page.getByRole('row', { name: /SE104\.P21 / })).toBeVisible()
  await expect(page.getByRole('tab', { name: /Dưới sĩ số tối thiểu/ })).toHaveCount(0)
  await expect(page.getByRole('button', { name: /Huỷ cụm/ })).toHaveCount(0)
})

test('LHP-02/04: staff confirm a cancellation with a reason; the tab goes away at ADJUSTMENT', async ({
  page,
}) => {
  let state: 'OPEN' | 'CLOSED' = 'OPEN'
  let refuse = true
  let sent: unknown
  const cluster = {
    id: 9101,
    code: 'SE104.P21',
    courseCode: 'SE104',
    courseName: 'Nhập môn Công nghệ phần mềm',
    minEnrollment: 20,
    students: 3,
    sections: [
      { id: 9101, code: 'SE104.P21', capacity: 80, enrolledCount: 3 },
      { id: 9102, code: 'SE104.P21.1', capacity: 40, enrolledCount: 3 },
    ],
  }
  await page.route('**/api/monitor/*/underfilled-clusters', (route) => {
    const code = new URL(route.request().url()).pathname.split('/').at(-2)!
    return route.fulfill({
      json: {
        now: '2027-01-10T03:00:00.000Z',
        term: { code, phase: 'REGISTRATION' },
        window: {
          state,
          opensAt: '2027-01-08T10:00:00.000Z',
          closesAt: '2027-01-18T01:00:00.000Z',
        },
        withoutMinimum: state === 'OPEN' ? 2 : 0,
        clusters: state === 'OPEN' && sent === undefined ? [cluster] : [],
      },
    })
  })
  await page.route('**/api/monitor/*/sections/9101/cancel-cluster', (route) => {
    if (refuse) {
      refuse = false
      return route.fulfill({
        status: 409,
        json: { code: 'SEAT_RELEASE_FAILED', message: 'Không trả được chỗ. Vui lòng thử lại.' },
      })
    }
    sent = route.request().postDataJSON()
    return route.fulfill({
      json: {
        code: 'SE104.P21',
        sectionCodes: ['SE104.P21', 'SE104.P21.1'],
        students: 3,
        cancelledEnrollments: 6,
        closedAt: '2027-01-10T03:00:00.000Z',
        reason: 'Chỉ có 3 sinh viên',
      },
    })
  })
  await loginAsStaff(page)
  await page.goto('/staff/registration?tab=underfilled')
  await expect(page.getByRole('tab', { name: 'Dưới sĩ số tối thiểu (1)' })).toHaveAttribute(
    'aria-selected',
    'true',
  )
  await expect(page.getByRole('row', { name: /SE104\.P21/ })).toContainText('3 / 20')
  await expect(page.getByText('2 cụm chưa đặt sĩ số tối thiểu')).toBeVisible()

  await page.getByRole('button', { name: 'Huỷ cụm SE104.P21' }).click()
  const dialog = page.getByRole('alertdialog', { name: 'Huỷ cụm lớp SE104.P21' })
  const confirm = dialog.getByRole('button', { name: 'Xác nhận huỷ cụm' })
  await expect(dialog).toContainText('SE104.P21.1')
  await expect(confirm).toBeDisabled()
  await dialog.getByLabel('Lý do huỷ').fill('   ')
  await expect(confirm).toBeDisabled()
  await dialog.getByLabel('Lý do huỷ').fill(' Chỉ có 3 sinh viên ')
  await confirm.click()
  await expect(dialog).toContainText('Không trả được chỗ. Vui lòng thử lại.')
  await confirm.click()
  await expect(dialog).toHaveCount(0)
  expect(sent).toEqual({ reason: 'Chỉ có 3 sinh viên' })
  await expect(page.getByText('Đã huỷ cụm SE104.P21: 2 lớp, 3 sinh viên.')).toBeVisible()
  await expect(page.getByText('Không có cụm lớp nào dưới sĩ số tối thiểu.')).toBeVisible()

  state = 'CLOSED'
  await expect(page.getByRole('tab', { name: /Dưới sĩ số tối thiểu/ })).toHaveCount(0, {
    timeout: 15_000,
  })
  await expect(page.getByRole('region', { name: 'Bảng theo dõi đăng ký' })).toBeVisible()
})
