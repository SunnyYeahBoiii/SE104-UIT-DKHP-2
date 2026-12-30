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

test('DT-18: danh sách môn học bị khoá trong đợt đăng ký', async ({ page }) => {
  await openCatalog(page)
  // The seed keeps 20262 in Đăng ký.
  await expect(page.getByTestId('courses-locked')).toContainText(
    'Học kỳ 20262 đang trong đợt đăng ký học phần.',
  )
  await page.getByPlaceholder('Nhập mã hoặc tên môn').fill('SE104')
  for (const name of ['Thêm môn', 'Sửa SE104']) {
    const button = page.getByRole('button', { name, exact: true })
    await expect(button).toBeDisabled()
    await expect(button).toHaveAttribute('title', /20262/)
  }
})

test('BM2: thêm, sửa môn khi không có học kỳ nào đang mở đăng ký', async ({ page }) => {
  type Course = { id: number; code: string; name: string; credits: number }
  type Catalog = { courses: Course[]; terms: { phase: string }[] }
  const saved: Course[] = []
  // The seeded term is open, so the server would refuse these writes; its rules have their own tests.
  await page.route('**/api/academics/course-catalog**', async (route) => {
    const request = route.request()
    if (request.method() === 'GET') {
      const response = await route.fetch()
      const catalog = (await response.json()) as Catalog
      for (const term of catalog.terms)
        if (term.phase === 'REGISTRATION') term.phase = 'IN_PROGRESS'
      const ids = saved.map((course) => course.id)
      catalog.courses = [...saved, ...catalog.courses.filter((course) => !ids.includes(course.id))]
      return route.fulfill({ response, json: catalog })
    }
    const body = request.postDataJSON() as Course & { prerequisites: unknown[] }
    if (body.prerequisites.length > 0)
      return route.fulfill({
        status: 409,
        json: {
          code: 'COURSE_PREREQUISITE_CYCLE',
          message: 'Điều kiện tạo chu kỳ: SE104 → SE100 → SE104.',
          fieldErrors: { prerequisites: 'Điều kiện tạo chu kỳ: SE104 → SE100 → SE104.' },
        },
      })
    saved.splice(0, 1, { ...body, id: 999_999, totalPeriods: body.credits * 15 } as Course)
    return route.fulfill({ json: { id: 999_999, code: body.code } })
  })
  await openCatalog(page)
  await expect(page.getByTestId('courses-locked')).toHaveCount(0)

  const search = page.getByPlaceholder('Nhập mã hoặc tên môn')
  await search.fill('CE121')
  await expect(page.getByRole('cell', { name: 'CE122, CE125' })).toBeVisible()
  await search.fill('AI001')
  await page.getByText(/CE005, CS005, DS005/).click()
  await expect(page.getByText(/NT015, SE005/)).toBeVisible()
  await search.fill('BM2E2E')
  await page.getByRole('button', { name: 'Thêm môn', exact: true }).click()
  const dialog = page.getByRole('dialog')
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
  await search.fill('SE104')
  await expect(
    page
      .getByRole('row')
      .filter({ has: page.getByRole('button', { name: 'Sửa SE104', exact: true }) })
      .getByRole('cell')
      .nth(6),
  ).toHaveText('—')
  await page.getByRole('button', { name: 'Sửa SE104', exact: true }).click()
  await dialog.getByRole('button', { name: 'Thêm điều kiện' }).click()
  await dialog.getByLabel('Môn điều kiện 3').fill('SE100')
  await page.getByRole('option', { name: /^SE100 ·/ }).click()
  await dialog.getByRole('button', { name: 'Lưu môn học' }).click()
  await expect(dialog.getByRole('alert')).toContainText('Điều kiện tạo chu kỳ')
})

test('BM2 and BM3 preserve the catalog and curriculum captured at lock', async ({
  page,
}, testInfo) => {
  await openCatalog(page)
  const dialog = page.getByRole('dialog')
  await page.getByRole('tab', { name: 'Chương trình học' }).click()
  await page.getByRole('button', { name: 'Thêm chương trình' }).click()
  await choose(dialog.getByLabel('Khoa', { exact: true }), 'CNPM')
  await choose(dialog.getByLabel('Ngành', { exact: true }), 'TTDPT')
  await choose(dialog.getByLabel('Khóa', { exact: true }), { label: 'K19' })
  await choose(dialog.getByLabel('Hệ đào tạo', { exact: true }), { label: /Chính quy/ })
  await dialog.getByRole('button', { name: 'Thêm dòng môn' }).click()
  await dialog.getByLabel('Môn học 1').fill('se104')
  await page.getByRole('option', { name: /^SE104 ·/ }).click()
  await dialog.getByLabel('Ghi chú 1').fill('Ghi chú trước khi chốt')
  await dialog.getByRole('button', { name: 'Lưu chương trình' }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByRole('row').filter({ hasText: 'K19' })).toBeVisible()
  await page.getByRole('tab', { name: 'Danh sách môn học' }).click()

  await page.getByPlaceholder('Nhập mã hoặc tên môn').fill('SE104')
  await choose(page.getByLabel('Danh mục', { exact: true }), '20263')
  await page.getByRole('button', { name: 'Chốt danh mục' }).click()
  await page.getByRole('button', { name: 'Xác nhận chốt' }).click()
  await expect(page.getByText(/Đã chốt danh mục kỳ 20263 lúc/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Thêm môn', exact: true })).toHaveCount(0)
  await expect(page.getByRole('cell', { name: 'SE104', exact: true }).first()).toBeVisible()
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
