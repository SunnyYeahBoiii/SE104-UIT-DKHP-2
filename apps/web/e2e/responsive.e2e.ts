import { expect, test, type Page } from '@playwright/test'

/** Locks the three device tiers: mobile < 768, tablet 768-1023, desktop >= 1024. */
const TIERS = [
  { name: 'mobile', width: 360, height: 740 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'desktop', width: 1280, height: 800 },
] as const

async function login(page: Page, username: string, landing: RegExp) {
  await page.goto('/login')
  await page.getByLabel('MSSV hoặc mã cán bộ').fill(username)
  await page.getByLabel('Mật khẩu', { exact: true }).fill('Dkhp@2026')
  await page.getByRole('button', { name: 'Đăng nhập' }).click()
  await expect(page).toHaveURL(landing)
}

const pageOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

for (const tier of TIERS) {
  test(`staff shell and tables follow the ${tier.name} layout`, async ({ page }) => {
    await page.setViewportSize({ width: tier.width, height: tier.height })
    await login(page, 'pdt.hang', /\/staff$/)
    await page.goto('/staff/students')

    const sidebar = page.getByRole('navigation', { name: 'Điều hướng nhân viên' })
    const menuButton = page.getByRole('button', { name: 'Mở menu' })
    if (tier.name === 'mobile') {
      await expect(sidebar).toBeHidden()
      await menuButton.click()
      await expect(page.getByRole('navigation', { name: 'Menu nhân viên' })).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(page.getByRole('navigation', { name: 'Menu nhân viên' })).toBeHidden()
    } else {
      await expect(menuButton).toBeHidden()
      const box = await sidebar.boundingBox()
      if (tier.name === 'tablet') expect(box!.width).toBeLessThan(100)
      else expect(box!.width).toBeGreaterThan(200)
    }

    const row = page.locator('.data-table tbody tr').first()
    await expect(row).toBeVisible()
    await expect(row).toHaveCSS('display', tier.name === 'mobile' ? 'flex' : 'table-row')

    for (const path of ['/staff', '/staff/students', '/staff/registration', '/staff/sections']) {
      await page.goto(path)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      expect(await pageOverflow(page), path).toBeLessThanOrEqual(0)
    }
  })

  test(`student shell follows the ${tier.name} layout`, async ({ page }) => {
    await page.setViewportSize({ width: tier.width, height: tier.height })
    await login(page, '24520001', /\/student$/)
    const nav = page.getByRole('navigation', { name: 'Điều hướng sinh viên' })
    const box = await nav.boundingBox()
    if (tier.name === 'mobile') expect(box!.y).toBeGreaterThan(tier.height / 2)
    else expect(box!.y).toBeLessThan(80)

    for (const path of [
      '/student',
      '/student/registration',
      '/student/schedule',
      '/student/tuition',
    ]) {
      await page.goto(path)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      expect(await pageOverflow(page), path).toBeLessThanOrEqual(0)
    }
  })
}
