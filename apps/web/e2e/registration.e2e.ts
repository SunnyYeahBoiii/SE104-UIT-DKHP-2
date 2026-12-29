import { expect, test, type Page } from '@playwright/test'
import type { FormRow, RegistrationOverview, Section } from '../src/lib/registration'

const PASSWORD = 'Dkhp@2026'
const STUDENT = '24520001'
const NOW = '2027-01-06T03:00:00.000Z'

const choose = (page: Page, code: string) =>
  page.getByRole('button', { name: `Chọn lớp ${code}`, exact: true })
const submit = (page: Page, count: number) =>
  page.getByRole('button', { name: `Đăng ký ${count} lớp`, exact: true })

async function openRegistration(page: Page) {
  await page.goto('/login')
  await page.getByLabel('MSSV hoặc mã cán bộ').fill(STUDENT)
  await page.getByLabel('Mật khẩu', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Đăng nhập' }).click()
  await expect(page).toHaveURL(/\/student$/)
  await page.goto('/student/registration')
  await expect(page.getByRole('heading', { name: 'Đăng ký học phần', exact: true })).toBeVisible()
}

function section(id: number, code: string, overrides: Partial<Section> = {}): Section {
  const courseCode = code.split('.')[0] ?? code
  return {
    id,
    code,
    courseCode,
    courseName: courseCode,
    courseType: 'THEORY',
    credits: 3,
    attemptType: 'FIRST',
    capacity: 40,
    enrolledCount: 0,
    remaining: 40,
    lecturer: null,
    language: null,
    reservedAdmissionYear: null,
    note: null,
    practiceMode: null,
    parentSectionId: null,
    requiresPractice: false,
    pairingIssue: null,
    days: [],
    meetings: [],
    clash: null,
    registered: false,
    prerequisite: { state: 'OK', message: null },
    ...overrides,
  }
}

function overview(sections: Section[]): RegistrationOverview {
  return {
    now: NOW,
    tuitionPreview: null,
    term: { code: '20262', name: 'HK2 2026–2027', phase: 'REGISTRATION' },
    permission: {
      state: 'OPEN',
      phase: 'REGISTRATION',
      message: 'Đang mở đăng ký',
      countdownTo: null,
    },
    student: {
      studentCode: STUDENT,
      fullName: 'Sinh viên kiểm thử',
      cohortCode: 'K19',
      trainingSystemCode: 'CQUI',
      trainingSystemName: 'Chính quy',
      admissionYear: 2024,
    },
    sections,
    form: { id: null, totalCredits: 0, maxCredits: 24, finalizedAt: null, rows: [], cancelled: [] },
  }
}

function enrolled(item: Section): FormRow {
  return {
    id: 100 + item.id,
    sectionId: item.id,
    sectionCode: item.code,
    courseCode: item.courseCode,
    courseName: item.courseName,
    credits: item.credits,
    attemptType: item.attemptType,
    status: 'REGISTERED',
    registeredAt: NOW,
    cancelledAt: null,
    pendingPrerequisite: false,
    cancellationReason: null,
  }
}

test.use({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true })

test('sinh viên: đăng nhập → đăng ký 2 lớp → thấy phiếu → huỷ 1 lớp', async ({ page }) => {
  await openRegistration(page)
  await expect(page.getByTestId('permission-message')).toContainText(
    'Bạn đang trong khung giờ đăng ký',
  )
  await expect(page.getByTestId('section-SE121.P21')).toBeVisible()
  await expect(page.getByTestId('section-CE119.P21.1')).toBeVisible()

  const estimate = page.getByTestId('registration-tuition')
  await expect(estimate).toContainText('118.000 đ')
  await choose(page, 'SE121.P21').click()
  await choose(page, 'CE119.P21.1').click()
  const confirm = submit(page, 2)
  await expect(confirm).toBeVisible()
  const box = await confirm.boundingBox()
  expect(box?.height).toBeGreaterThanOrEqual(44)
  expect(box?.y).toBeLessThan(740 - 64)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
  await confirm.click()

  await expect(estimate).toContainText('209.000 đ')
  await expect(page.getByTestId('active-SE121.P21')).toBeVisible()
  await expect(page.getByTestId('active-CE119.P21.1')).toBeVisible()
  await expect(page.getByText('Đã đăng ký 2 lớp.', { exact: true })).toBeVisible()
  await expect(page.getByRole('dialog', { name: 'Kết quả đăng ký học phần' })).toHaveCount(0)

  await page.getByRole('button', { name: 'Huỷ lớp SE121.P21' }).click()
  const dialog = page.getByRole('dialog', { name: 'Huỷ lớp' })
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Xác nhận huỷ' }).click()

  await expect(page.getByTestId('active-SE121.P21')).toHaveCount(0)
  await expect(estimate).toContainText('155.000 đ')
  await page.getByTestId('cancelled-list').locator('summary').click()
  await expect(page.getByTestId('cancelled-SE121.P21')).toBeVisible()
  await expect(page.getByTestId('active-CE119.P21.1')).toBeVisible()
})

test('sinh viên: lọc Không trùng lịch và in phiếu BM5', async ({ page }) => {
  await openRegistration(page)
  const noClash = page.getByRole('button', { name: 'Không trùng lịch' })
  await noClash.click()
  await expect(noClash).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByTestId('section-SE104.P21')).toBeVisible()
  await expect(page.getByTestId('section-SE121.P21')).toBeVisible()

  await page.getByTestId('print-bm5').click()
  const form = page.getByTestId('bm5-form')
  await expect(form).toBeVisible()
  await expect(page.getByTestId('bm5-student')).toHaveText(STUDENT)
  await expect(page.getByTestId('bm5-row-SE104.P21')).toBeVisible()
  await expect(page.getByTestId('bm5-print')).toBeVisible()
})

test('sinh viên: phải tự chọn nhóm TH duy nhất và chỉ chọn cặp cùng lớp LT P21/P22', async ({
  page,
}) => {
  const p21 = section(21, 'IT002.P21', { practiceMode: 'SCHEDULED', requiresPractice: true })
  const p21Group = section(211, 'IT002.P21.1', {
    courseCode: 'IT002TH',
    courseType: 'PRACTICE',
    parentSectionId: p21.id,
  })
  const p22 = section(22, 'IT002.P22', { practiceMode: 'SCHEDULED', requiresPractice: true })
  const p22Group = section(221, 'IT002.P22.1', {
    courseCode: 'IT002TH',
    courseType: 'PRACTICE',
    parentSectionId: p22.id,
  })
  const p23 = section(23, 'IT002.P23', {
    requiresPractice: true,
    pairingIssue: 'Lớp LT này chưa mở nhóm TH nên chưa đăng ký được.',
  })
  const data = overview([p21, p21Group, p22, p22Group, p23])
  await page.route('**/api/registration', (route) => route.fulfill({ json: data }))
  await page.route('**/api/registration/requests', (route) => {
    data.form = { ...data.form, id: 1, totalCredits: 6, rows: [enrolled(p22), enrolled(p22Group)] }
    return route.fulfill({
      json: {
        results: [p22, p22Group].map(({ id, code }) => ({
          sectionId: id,
          sectionCode: code,
          ok: true,
        })),
        permission: data.permission,
        form: data.form,
      },
    })
  })

  await openRegistration(page)
  await expect(choose(page, p21.code)).toBeEnabled()
  await expect(choose(page, p22.code)).toBeEnabled()
  await expect(choose(page, p21Group.code)).toBeDisabled()
  await expect(choose(page, p22Group.code)).toBeDisabled()
  await expect(choose(page, p23.code)).toBeDisabled()
  await expect(page.getByTestId(`pairing-${p23.code}`)).toHaveText(p23.pairingIssue!)

  await choose(page, p21.code).click()
  await expect(choose(page, p21Group.code)).toHaveAttribute('aria-pressed', 'false')
  await expect(page.getByText(`Chọn nhóm TH cho ${p21.code}.`, { exact: true })).toBeVisible()
  await expect(submit(page, 1)).toBeDisabled()
  await expect(page.getByTestId(`section-${p22.code}`)).toBeHidden()
  await expect(page.getByTestId(`section-${p22Group.code}`)).toBeHidden()

  await choose(page, p21Group.code).click()
  await expect(choose(page, p21Group.code)).toHaveAttribute('aria-pressed', 'true')
  await expect(submit(page, 2)).toBeEnabled()
  await choose(page, p21Group.code).click()
  await expect(choose(page, p21.code)).toHaveAttribute('aria-pressed', 'false')
  await expect(submit(page, 2)).toHaveCount(0)

  await choose(page, p22.code).click()
  await expect(page.getByTestId(`section-${p21Group.code}`)).toBeHidden()
  await expect(submit(page, 1)).toBeDisabled()
  await choose(page, p22Group.code).click()
  const request = page.waitForRequest(
    (req) =>
      new URL(req.url()).pathname === '/api/registration/requests' && req.method() === 'POST',
  )
  await submit(page, 2).click()
  expect((await request).postDataJSON()).toEqual({ sectionIds: [p22.id, p22Group.id] })
  await expect(page.getByTestId(`active-${p22.code}`)).toBeVisible()
  await expect(page.getByTestId(`active-${p22Group.code}`)).toBeVisible()
})

test('sinh viên: đăng ký một phần hiện kết quả từng lớp và giữ lớp thành công', async ({
  page,
}) => {
  const success = section(31, 'SE121.P21')
  const failure = section(32, 'CE119.P21.1', { courseType: 'PRACTICE' })
  const data = overview([success, failure])
  const message = 'Lớp CE119.P21.1 vừa đầy. Chọn lớp khác của môn này còn chỗ.'
  const exit = 'Chọn lớp khác còn chỗ'

  await page.route('**/api/registration', (route) => route.fulfill({ json: data }))
  await page.route('**/api/registration/requests', (route) => {
    data.form = { ...data.form, id: 2, totalCredits: success.credits, rows: [enrolled(success)] }
    data.sections = [
      { ...success, registered: true, remaining: success.remaining - 1, enrolledCount: 1 },
      { ...failure, remaining: 0, enrolledCount: failure.capacity },
    ]
    return route.fulfill({
      json: {
        results: [
          { sectionId: success.id, sectionCode: success.code, ok: true },
          {
            sectionId: failure.id,
            sectionCode: failure.code,
            ok: false,
            code: 'DK-09',
            message,
            exit,
          },
        ],
        permission: data.permission,
        form: data.form,
      },
    })
  })

  await openRegistration(page)
  await choose(page, success.code).click()
  await choose(page, failure.code).click()
  await submit(page, 2).click()

  const dialog = page.getByRole('dialog', { name: 'Kết quả đăng ký học phần' })
  await expect(dialog.getByRole('heading', { name: 'Đăng ký được 1/2 lớp' })).toBeVisible()
  await expect(dialog.getByRole('listitem')).toHaveCount(2)
  await expect(dialog.getByTestId(`result-ok-${success.code}`)).toContainText('Đã đăng ký')
  await expect(page.getByText(/^Đã đăng ký \d+ lớp\.$/)).toHaveCount(0)
  const error = dialog.getByTestId('result-DK-09')
  await expect(error.getByText(failure.code, { exact: true })).toBeVisible()
  await expect(error.getByText(message, { exact: true })).toBeVisible()
  // The message already says what to do next, so `exit` is not repeated below it.
  await expect(error.getByText(exit)).toHaveCount(0)

  await dialog.getByRole('button', { name: 'Đã hiểu' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByTestId(`active-${success.code}`)).toBeVisible()
  await expect(page.getByTestId(`active-${failure.code}`)).toHaveCount(0)
  await expect(page.getByTestId('credit-total')).toHaveText('3/24 tín chỉ')
  await expect(submit(page, 2)).toHaveCount(0)
})
