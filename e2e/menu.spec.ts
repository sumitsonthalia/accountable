/**
 * E-MENU: the initials button opens the user menu by mouse and keyboard, with the person's name
 * and email, the theme choices and "Sign out" (R-SHELL-9). The top bar fits its contents at the
 * narrowest supported width, 1024px, and across the designed range (R-SHELL-1, design.md).
 */

import type { Page } from '@playwright/test'
import { DANA, expect, test } from './fixtures'

const menuButton = (page: Page) => page.getByRole('button', { name: 'Account menu, Dana Lee' })

async function settled(page: Page) {
  await expect(page.locator('.skeleton')).toHaveCount(0)
  await expect(page.locator('main h1').first()).toBeVisible()
}

async function expectFullMenu(page: Page) {
  const menu = page.getByRole('menu')
  await expect(menu).toBeVisible()
  await expect(menu).toContainText(DANA.name)
  await expect(menu).toContainText(DANA.email)
  await expect(menu.getByRole('menuitemradio')).toHaveText(['Light', 'Dark', 'System'])
  await expect(menu.getByRole('menuitem', { name: 'Sign out' })).toBeVisible()
}

test('the initials button shows the initials, and opens the menu with the mouse', async ({
  page,
}) => {
  await page.goto('/')
  await settled(page)
  await expect(menuButton(page).locator('[aria-hidden="true"]')).toHaveText('DL')
  await menuButton(page).click()
  await expectFullMenu(page)
  // A click outside closes it, and nothing else happens.
  await page.locator('main h1').first().click()
  await expect(page.getByRole('menu')).toBeHidden()
  await expect(page).toHaveURL(/\/$/)
})

test('the menu works from the keyboard, and Escape returns to the button', async ({ page }) => {
  await page.goto('/deals')
  await settled(page)
  await menuButton(page).focus()
  await page.keyboard.press('Enter')
  await expectFullMenu(page)
  await expect(page.getByRole('menuitemradio', { name: 'Light' })).toBeFocused()
  // Down past the theme choices to Sign out.
  for (const name of ['Dark', 'System']) {
    await page.keyboard.press('ArrowDown')
    await expect(page.getByRole('menuitemradio', { name })).toBeFocused()
  }
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('menuitem', { name: 'Sign out' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('menu')).toBeHidden()
  await expect(menuButton(page)).toBeFocused()

  await page.keyboard.press('ArrowDown')
  await expectFullMenu(page)
  await page.keyboard.press('Escape')
})

for (const width of [1024, 1280, 1920]) {
  test(`the top bar fits its contents at ${width}px, without overlap`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    await page.goto('/')
    await settled(page)
    const bar = (await page.locator('header.topbar').boundingBox())!
    const parts = [
      page.locator('header.topbar .brand'),
      page.getByRole('navigation', { name: 'Sections' }),
      page.getByRole('combobox', { name: 'Search organizations, contacts and deals' }),
      page.getByRole('banner').getByRole('button', { name: 'New deal' }),
      menuButton(page),
    ]
    let right = bar.x
    for (const part of parts) {
      const box = (await part.boundingBox())!
      expect(box.x, String(part)).toBeGreaterThanOrEqual(right)
      expect(box.y).toBeGreaterThanOrEqual(bar.y)
      expect(box.y + box.height).toBeLessThanOrEqual(bar.y + bar.height)
      right = box.x + box.width
    }
    expect(right).toBeLessThanOrEqual(bar.x + bar.width)
    // Nothing scrolls sideways, and every tab's label shows in full.
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    for (const tab of await page.locator('.tab').all()) {
      expect(await tab.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    }
  })
}
