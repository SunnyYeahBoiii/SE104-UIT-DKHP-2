import { expect, type Locator } from '@playwright/test'

/** Opens a CustomDropdown or SearchableDropdown and picks one option by value, or by label text. */
export async function choose(dropdown: Locator, option: string | { label: string | RegExp }) {
  const page = dropdown.page()
  await dropdown.click()
  const item =
    typeof option === 'string'
      ? page.locator(`[role="option"][data-value="${option}"]:visible`)
      : page.getByRole('option', {
          name: option.label,
          exact: typeof option.label === 'string',
        })
  await item.click()
  // Select keeps a closed popup in the DOM, and hides a closing one from the accessibility tree.
  await expect(page.locator('[role="option"]:visible')).toHaveCount(0)
}
