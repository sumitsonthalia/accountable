/**
 * E-LAYOUT: the pages fit the window across the designed range and at the narrowest supported
 * width (design.md §6.5, §6.6): the pipeline's six columns fit from 1280px and scroll sideways
 * below it (R-PIPE-9), the funnel keeps its shape at 1024px, a short page doesn't scroll, a list
 * cut off at its panel's edge fades out while more is below, and in dark mode the floating
 * layers show their edge. Links inside a line of text are underlined (quality.md §8).
 */

import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'

test.use({ realFonts: true })

async function settled(page: Page) {
  await expect(page.locator('.skeleton')).toHaveCount(0)
  await expect(page.locator('main h1').first()).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
}

for (const width of [1280, 1440, 1920]) {
  test(`the pipeline's six columns fit at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/pipeline')
    await settled(page)
    const board = page.locator('.board')
    expect(await board.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    const summary = (await page.locator('.summary').boundingBox())!
    const lost = (await page.locator('[data-column="lost"]').boundingBox())!
    expect(lost.x + lost.width).toBeLessThanOrEqual(summary.x + summary.width + 1)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
  })
}

test('below the designed range, the board scrolls sideways and the page does not', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 800 })
  await page.goto('/pipeline')
  await settled(page)
  expect(await page.locator('.board').evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(1024)
})

test('at 1024px the funnel keeps its shape and its title stays on one line', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 800 })
  await page.goto('/')
  await settled(page)
  const pyramid = (await page.locator('.funnel-chart').boundingBox())!
  expect(pyramid.width).toBeGreaterThanOrEqual(150)
  const title = (await page.getByRole('heading', { name: 'Sales funnel' }).boundingBox())!
  expect(title.height).toBeLessThanOrEqual(24)
})

for (const url of ['/nowhere', '/pipeline']) {
  test(`${url} is no taller than the window when its content fits`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(url)
    await expect(page.locator('main h1').first()).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(900)
  })
}

test('a list cut off at its edge fades out while more of it is below', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  await settled(page)
  const list = page.locator('.follow-up-list')
  await expect(list).toHaveAttribute('data-more')
  await list.evaluate((el) => el.scrollTo(0, el.scrollHeight))
  await expect(list).not.toHaveAttribute('data-more')

  await page.goto('/pipeline')
  await settled(page)
  // The sample data has more New deals than fit in the column.
  await expect(page.locator('[data-column="new"] .cards')).toHaveAttribute('data-more')
})

test('in dark mode, the user menu and the delete dialog show their edge', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('accountable-theme', 'dark'))
  await page.goto('/contacts')
  await settled(page)
  const edge = /rgba\(205, 216, 219, 0\.16\) 0px 0px 0px 1px/

  await page.getByRole('button', { name: 'Account menu, Dana Lee' }).click()
  const menu = page.getByRole('menu')
  await expect(menu).toBeVisible()
  expect(await menu.evaluate((el) => getComputedStyle(el).boxShadow)).toMatch(edge)
  await page.keyboard.press('Escape')

  await page
    .getByRole('button', { name: /^Delete / })
    .first()
    .click()
  const dialog = page.getByRole('alertdialog')
  await expect(dialog).toBeVisible()
  expect(await dialog.evaluate((el) => getComputedStyle(el).boxShadow)).toMatch(edge)
  await dialog.getByRole('button', { name: 'Cancel' }).click()
})

test('links inside a line of text are underlined, on the dashboard and in a timeline', async ({
  page,
}) => {
  const underlined = (el: Element) => getComputedStyle(el).textDecorationLine === 'underline'
  await page.goto('/')
  await settled(page)
  expect(await page.locator('.follow-up-sub a').first().evaluate(underlined)).toBe(true)
  expect(await page.locator('.activity-on a').first().evaluate(underlined)).toBe(true)

  await page.goto('/deals')
  await settled(page)
  await page.locator('tbody a').first().click()
  await expect(page.locator('.entry-link').first()).toBeVisible()
  expect(await page.locator('.entry-link').first().evaluate(underlined)).toBe(true)
})
