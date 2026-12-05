/**
 * E-THEME: Light, Dark and System, chosen in the user menu, switch the whole app without a
 * reload, are remembered after a reload with no flash of the wrong mode, and System follows the
 * device's setting (R-SHELL-7, R-SHELL-8, R-SHELL-9, spec §6.2).
 */

import type { Locator, Page } from '@playwright/test'
import { apiCreate, apiGet, expect, test, unique } from './fixtures'

// The spec's colours, as the browser reports them.
const LIGHT = { page: 'rgb(240, 244, 245)', panel: 'rgb(255, 255, 255)', ink: 'rgb(7, 59, 76)' }
const DARK = { page: 'rgb(4, 35, 46)', panel: 'rgb(0, 0, 0)', ink: 'rgb(205, 216, 219)' }
const SEA_MIST = 'rgb(205, 216, 219)'

type Row = { id: number; name: string }
type Choice = 'Light' | 'Dark' | 'System'

const css = (target: Locator, property: string) =>
  target.evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), property)

const theme = (page: Page) => page.evaluate(() => document.documentElement.dataset.theme ?? null)

/** The page, panel and ink colours the page shows now. */
async function colours(page: Page) {
  return {
    page: await css(page.locator('body'), 'background-color'),
    panel: await css(page.locator('header.topbar'), 'background-color'),
    ink: await css(page.locator('body'), 'color'),
  }
}

async function settled(page: Page) {
  await expect(page.locator('.skeleton')).toHaveCount(0)
  await expect(page.locator('main h1').first()).toBeVisible()
}

const menuButton = (page: Page) => page.getByRole('button', { name: /^Account menu/ })
const option = (page: Page, choice: Choice) =>
  page.getByRole('menu').getByRole('menuitemradio', { name: choice })

/** Picks a theme from the user menu with the mouse. */
async function choose(page: Page, choice: Choice) {
  await menuButton(page).click()
  await option(page, choice).click()
  await expect(page.getByRole('menu')).toBeHidden()
}

/** The theme the menu shows as chosen. */
async function checked(page: Page) {
  await menuButton(page).click()
  const chosen = page.getByRole('menu').locator('[role="menuitemradio"][aria-checked="true"]')
  const name = (await chosen.textContent())?.trim()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('menu')).toBeHidden()
  return name
}

test('a first visit is light, and the menu shows Light chosen', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' }) // the device doesn't matter until System
  await page.goto('/')
  await settled(page)
  expect(await theme(page)).not.toBe('dark')
  expect(await colours(page)).toEqual(LIGHT)
  expect(await checked(page)).toBe('Light')
})

test('Dark switches at once, keeps what was typed, and is remembered after a reload', async ({
  page,
}) => {
  // What the page looked like as <body> began, before the app ran: set by index.html's script.
  await page.addInitScript(() => {
    new MutationObserver((_, observer) => {
      if (!document.body) return
      ;(window as unknown as { themeAtBody: string | null }).themeAtBody =
        document.documentElement.dataset.theme ?? null
      observer.disconnect()
    }).observe(document, { childList: true, subtree: true })
  })
  const themeAtBody = () =>
    page.evaluate(() => (window as unknown as { themeAtBody: string | null }).themeAtBody)

  await page.goto('/deals')
  await settled(page)
  expect(await themeAtBody()).toBeNull()

  // No reload: a mark on the window, and the text typed in the filter, survive the switch.
  const filter = page.getByRole('searchbox', { name: 'Search deals' })
  await filter.fill('Typed before the switch')
  await page.evaluate(() => ((window as unknown as { mark: number }).mark = 1))
  await choose(page, 'Dark')
  expect(await theme(page)).toBe('dark')
  expect(await colours(page)).toEqual(DARK)
  await expect(filter).toHaveValue('Typed before the switch')
  expect(await page.evaluate(() => (window as unknown as { mark?: number }).mark)).toBe(1)
  expect(await page.evaluate(() => localStorage.getItem('accountable-theme'))).toBe('dark')

  // After a reload, dark from the first paint.
  await page.reload()
  expect(await themeAtBody()).toBe('dark')
  await settled(page)
  expect(await colours(page)).toEqual(DARK)
  expect(await checked(page)).toBe('Dark')

  // Back to light, and light after a reload.
  await choose(page, 'Light')
  expect(await colours(page)).toEqual(LIGHT)
  await page.reload()
  expect(await themeAtBody()).not.toBe('dark')
  await settled(page)
  expect(await colours(page)).toEqual(LIGHT)
})

test('System follows the device, and its change, without a reload', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('/deals')
  await settled(page)
  await choose(page, 'System')
  expect(await colours(page)).toEqual(LIGHT)
  expect(await page.evaluate(() => localStorage.getItem('accountable-theme'))).toBe('system')

  // The device turns dark while a form is open: the form keeps its text.
  await page.getByRole('banner').getByRole('button', { name: 'New deal' }).click()
  const panel = page.getByRole('dialog', { name: 'New deal' })
  await panel.getByLabel(/^Name/).fill('Typed before the switch')
  await page.emulateMedia({ colorScheme: 'dark' })
  await expect.poll(() => theme(page)).toBe('dark')
  expect(await colours(page)).toEqual(DARK)
  expect(await css(panel, 'background-color')).toBe(DARK.panel)
  await expect(panel.getByLabel(/^Name/)).toHaveValue('Typed before the switch')
  await panel.getByRole('button', { name: 'Cancel' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Discard' }).click()
  await expect(panel).toBeHidden()

  // A reload with the device dark is dark from the first paint, and System is still chosen.
  await page.reload()
  expect(await theme(page)).toBe('dark')
  await settled(page)
  expect(await checked(page)).toBe('System')

  // Back to light with the device.
  await page.emulateMedia({ colorScheme: 'light' })
  await expect.poll(() => theme(page)).toBe('light')
  expect(await colours(page)).toEqual(LIGHT)

  // Choosing Light or Dark stops following the device.
  await choose(page, 'Dark')
  await page.emulateMedia({ colorScheme: 'light' })
  expect(await theme(page)).toBe('dark')
})

test('dark mode stays on every section and record page', async ({ page, request }) => {
  const deals = await apiGet<(Row & { organization_id: number; contact_id: number })[]>(
    request,
    '/api/deals',
  )
  const deal = deals.find((d) => d.organization_id && d.contact_id)!
  await page.goto('/')
  await settled(page)
  await choose(page, 'Dark')
  for (const path of [
    '/pipeline',
    '/deals',
    '/contacts',
    '/organizations',
    `/deals/${deal.id}`,
    `/contacts/${deal.contact_id}`,
    `/organizations/${deal.organization_id}`,
    '/',
  ]) {
    await page.goto(path)
    await settled(page)
    expect(await colours(page), path).toEqual(DARK)
    expect(await css(page.locator('.panel').first(), 'background-color'), path).toBe(DARK.panel)
  }
})

test('the theme can be chosen from the keyboard', async ({ page }) => {
  await page.goto('/deals')
  await settled(page)
  await menuButton(page).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('menu')).toBeVisible()
  // Down to Dark (the first item focused is Light), then choose it.
  await expect(option(page, 'Light')).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(option(page, 'Dark')).toBeFocused()
  await page.keyboard.press('Enter')
  expect(await theme(page)).toBe('dark')
  await expect(page.getByRole('menu')).toBeHidden()
  await expect(menuButton(page)).toBeFocused()

  // Space opens it too, with Dark now chosen; back up to Light.
  await page.keyboard.press('Space')
  await expect(option(page, 'Dark')).toHaveAttribute('aria-checked', 'true')
  await option(page, 'Dark').focus()
  await page.keyboard.press('ArrowUp')
  await expect(option(page, 'Light')).toBeFocused()
  await page.keyboard.press('Space')
  expect(await theme(page)).toBe('light')
})
test('in dark mode, the side panel, the delete dialog and messages are dark too', async ({
  page,
  request,
}) => {
  const name = unique('Dark deal ')
  const deal = await apiCreate<Row>(request, 'deals', { name, value: 1000, stage: 'new' })
  await page.goto('/deals')
  await settled(page)
  await choose(page, 'Dark')

  await page.getByRole('banner').getByRole('button', { name: 'New deal' }).click()
  const panel = page.getByRole('dialog', { name: 'New deal' })
  expect(await css(panel, 'background-color')).toBe(DARK.panel)
  expect(await css(panel, 'color')).toBe(DARK.ink)
  expect(await css(page.locator('.overlay'), 'background-color')).toBe('rgba(0, 0, 0, 0.6)')
  await panel.getByRole('button', { name: 'Cancel' }).click()

  await page.getByRole('searchbox', { name: 'Search deals' }).fill(name)
  await page.getByRole('button', { name: `Delete ${name}` }).click()
  const dialog = page.getByRole('alertdialog', { name: `Delete ${name}?` })
  expect(await css(dialog, 'background-color')).toBe(DARK.panel)
  await dialog.getByRole('button', { name: 'Cancel' }).click()

  await page.goto(`/deals/${deal.id}`)
  await settled(page)
  await page.getByRole('group', { name: 'Stage' }).getByRole('button', { name: 'Proposal' }).click()
  const toast = page.locator('.toast').filter({ hasText: 'moved to Proposal' })
  await expect(toast).toBeVisible()
  expect(await css(toast, 'background-color')).toBe(SEA_MIST)
  expect(await css(toast, 'color')).toBe('rgb(0, 0, 0)')
})

test("in dark mode, the dashboard's charts use the dark colours", async ({ page }) => {
  await page.goto('/')
  await settled(page)
  await choose(page, 'Dark')
  const chart = page.locator('.recharts-surface').first()
  await expect(chart).toBeVisible()
  expect(await css(chart.locator('.recharts-cartesian-grid line').first(), 'stroke')).toBe(
    'rgb(31, 61, 71)',
  )
  expect(await css(chart.locator('.recharts-cartesian-axis-tick-value').first(), 'fill')).toBe(
    'rgb(143, 163, 169)',
  )
  // The Negotiation layer of the funnel turns Sea Mist, where Midnight wouldn't show on black.
  const layers = page.locator('.funnel-chart path[stroke-linejoin="round"]')
  expect(await css(layers.nth(3), 'fill')).toBe(SEA_MIST)
})

test('an unknown stored value means light', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('accountable-theme', 'blue'))
  await page.goto('/')
  await settled(page)
  expect(await colours(page)).toEqual(LIGHT)
  expect(await checked(page)).toBe('Light')
})

test("when the browser won't store the choice, the page starts light and the menu still switches", async ({
  page,
}) => {
  await page.addInitScript(() => {
    // Blocked for the theme only: the session still needs storing, to stay signed in.
    const { getItem, setItem } = Storage.prototype
    Storage.prototype.getItem = function (key: string) {
      if (key === 'accountable-theme') throw new DOMException('Blocked', 'SecurityError')
      return getItem.call(this, key)
    }
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key === 'accountable-theme') throw new DOMException('Blocked', 'SecurityError')
      setItem.call(this, key, value)
    }
  })
  await page.goto('/')
  await settled(page)
  expect(await colours(page)).toEqual(LIGHT)
  await choose(page, 'Dark')
  expect(await colours(page)).toEqual(DARK)
})

test('the menu button keeps its size and place at the narrowest supported width', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 800 })
  await page.goto('/')
  await settled(page)
  const box = async (target: Locator) => (await target.boundingBox())!
  const button = await box(menuButton(page))
  expect(button.width).toBe(36)
  expect(button.height).toBe(36)
  const newDeal = await box(page.getByRole('banner').getByRole('button', { name: 'New deal' }))
  expect(button.x).toBeGreaterThanOrEqual(newDeal.x + newDeal.width)
  const bar = await box(page.locator('header.topbar'))
  expect(button.x + button.width).toBeLessThanOrEqual(bar.x + bar.width)
})
