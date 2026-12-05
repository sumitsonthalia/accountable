/**
 * E-THEME: the dark mode toggle works on every page and is remembered after a reload, with no
 * flash of light (R-SHELL-7, R-SHELL-8, spec §6.2).
 */

import type { Locator, Page } from '@playwright/test'
import { apiCreate, apiGet, expect, test, unique } from './fixtures'

// The spec's colours, as the browser reports them.
const LIGHT = { page: 'rgb(240, 244, 245)', panel: 'rgb(255, 255, 255)', ink: 'rgb(7, 59, 76)' }
const DARK = { page: 'rgb(4, 35, 46)', panel: 'rgb(0, 0, 0)', ink: 'rgb(205, 216, 219)' }
const SEA_MIST = 'rgb(205, 216, 219)'

type Row = { id: number; name: string }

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

const toDark = (page: Page) => page.getByRole('button', { name: 'Switch to dark mode' })
const toLight = (page: Page) => page.getByRole('button', { name: 'Switch to light mode' })

test('a first visit is light', async ({ page }) => {
  await page.goto('/')
  await settled(page)
  expect(await theme(page)).not.toBe('dark')
  expect(await colours(page)).toEqual(LIGHT)
  await expect(toDark(page)).toBeVisible()
})

test('the toggle switches to dark at once, and dark is remembered after a reload', async ({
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

  await page.goto('/pipeline')
  await settled(page)
  expect(await themeAtBody()).toBeNull()

  // No reload: a mark on the window survives the switch.
  await page.evaluate(() => ((window as unknown as { mark: number }).mark = 1))
  await toDark(page).click()
  expect(await theme(page)).toBe('dark')
  expect(await colours(page)).toEqual(DARK)
  await expect(toLight(page)).toBeVisible()
  expect(await page.evaluate(() => (window as unknown as { mark?: number }).mark)).toBe(1)
  expect(await page.evaluate(() => localStorage.getItem('accountable-theme'))).toBe('dark')

  // After a reload, dark from the first paint.
  await page.reload()
  expect(await themeAtBody()).toBe('dark')
  await settled(page)
  expect(await colours(page)).toEqual(DARK)
  await expect(toLight(page)).toBeVisible()

  // Back to light, and light after a reload.
  await toLight(page).click()
  expect(await colours(page)).toEqual(LIGHT)
  await page.reload()
  expect(await themeAtBody()).not.toBe('dark')
  await settled(page)
  expect(await colours(page)).toEqual(LIGHT)
})

test('dark mode stays on every section and record page', async ({ page, request }) => {
  const deals = await apiGet<(Row & { organization_id: number; contact_id: number })[]>(
    request,
    '/api/deals',
  )
  const deal = deals.find((d) => d.organization_id && d.contact_id)!
  await page.goto('/')
  await settled(page)
  await toDark(page).click()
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

test('the toggle works from the keyboard', async ({ page }) => {
  await page.goto('/deals')
  await settled(page)
  // Tab from quick-find reaches the toggle next.
  await page.getByRole('combobox', { name: 'Find an organization, contact or deal' }).focus()
  await page.keyboard.press('Escape')
  await page.getByRole('combobox', { name: 'Find an organization, contact or deal' }).focus()
  await page.keyboard.press('Tab')
  await expect(toDark(page)).toBeFocused()
  await page.keyboard.press('Enter')
  expect(await theme(page)).toBe('dark')
  await expect(toLight(page)).toBeFocused()
  await page.keyboard.press('Space')
  expect(await theme(page)).toBe('light')
  await expect(toDark(page)).toBeFocused()
})

test('switching keeps what was typed in an open form', async ({ page }) => {
  await page.goto('/deals')
  await settled(page)
  await page.getByRole('banner').getByRole('button', { name: 'New deal' }).click()
  const panel = page.getByRole('dialog', { name: 'New deal' })
  await panel.getByLabel(/^Name/).fill('Typed before the switch')
  // The open panel covers the toggle, so switch the way its click does.
  await page.evaluate(() =>
    document.querySelector<HTMLButtonElement>('button[aria-label="Switch to dark mode"]')!.click(),
  )
  expect(await theme(page)).toBe('dark')
  await expect(panel.getByLabel(/^Name/)).toHaveValue('Typed before the switch')
  expect(await css(panel, 'background-color')).toBe(DARK.panel)
})

test('in dark mode, the side panel, the delete dialog and messages are dark too', async ({
  page,
  request,
}) => {
  const name = unique('Dark deal ')
  const deal = await apiCreate<Row>(request, 'deals', { name, value: 1000, stage: 'new' })
  await page.goto('/deals')
  await settled(page)
  await toDark(page).click()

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
  await toDark(page).click()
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
  await expect(toDark(page)).toBeVisible()
})

test("when the browser won't store the choice, the page starts light and the toggle still works", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const blocked = () => {
      throw new DOMException('Blocked', 'SecurityError')
    }
    Storage.prototype.getItem = blocked
    Storage.prototype.setItem = blocked
  })
  await page.goto('/')
  await settled(page)
  expect(await colours(page)).toEqual(LIGHT)
  await toDark(page).click()
  expect(await colours(page)).toEqual(DARK)
})

test('the toggle keeps its size and place at the narrowest supported width', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 800 })
  await page.goto('/')
  await settled(page)
  const box = async (target: Locator) => (await target.boundingBox())!
  const toggle = await box(toDark(page))
  expect(toggle.width).toBe(36)
  expect(toggle.height).toBe(36)
  const find = await box(page.locator('.quickfind'))
  const newDeal = await box(page.getByRole('banner').getByRole('button', { name: 'New deal' }))
  expect(toggle.x).toBeGreaterThanOrEqual(find.x + find.width)
  expect(toggle.x + toggle.width).toBeLessThanOrEqual(newDeal.x)
})
