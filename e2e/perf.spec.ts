import type { Page } from '@playwright/test'
import { dragCard, expect, test } from './fixtures'

// E-PERF, against 10x the sample data (project `perf`). Timing comes from the page itself
// (plan risk 10): Chrome's Event Timing API reports how long an interaction took to reach the
// next paint, and page loads are timed from navigation to the first row or card on screen.

const LOAD_BUDGET = 1000
const INTERACTION_BUDGET = 100

/** Milliseconds from navigation until `selector` is on screen. */
async function loadTime(page: Page, path: string, selector: string): Promise<number> {
  await page.goto(path, { waitUntil: 'commit' })
  return page.evaluate(
    (sel) =>
      new Promise<number>((resolve) => {
        const check = () =>
          document.querySelector(sel) ? resolve(performance.now()) : requestAnimationFrame(check)
        check()
      }),
    selector,
  )
}

async function observeEvents(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { __events: { name: string; duration: number; start: number }[] }
    w.__events = []
    new PerformanceObserver((list) => {
      for (const e of list.getEntries())
        w.__events.push({ name: e.name, duration: e.duration, start: e.startTime })
    }).observe({ type: 'event', durationThreshold: 16, buffered: false } as PerformanceObserverInit)
  })
}

/** The longest of these events since `since`, to the next paint. Under 16 ms isn't reported, so counts as 16. */
async function longest(page: Page, names: string[], since: number): Promise<number> {
  await page.waitForTimeout(400) // entries arrive after the paint
  return page.evaluate(
    ({ names, since }) => {
      const w = window as unknown as {
        __events: { name: string; duration: number; start: number }[]
      }
      const durations = w.__events
        .filter((e) => names.includes(e.name) && e.start >= since)
        .map((e) => e.duration)
      return Math.max(16, ...durations)
    },
    { names, since },
  )
}

const now = (page: Page) => page.evaluate(() => performance.now())

test.describe.configure({ mode: 'serial' })

test('pages show their content within 1 second at 10x', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Sales at a glance' })).toBeVisible() // warm Vite's module cache
  await page.goto('/deals')
  await expect(page.locator('tbody tr').first()).toBeVisible()
  await page.goto('/pipeline')
  await expect(page.locator('[data-deal-id]').first()).toBeVisible()

  const timings = {
    dashboard: await loadTime(page, '/', '.hero .figure-value'),
    deals: await loadTime(page, '/deals', 'tbody tr'),
    pipeline: await loadTime(page, '/pipeline', '[data-deal-id]'),
  }
  console.log('load times (ms)', timings)
  for (const [name, ms] of Object.entries(timings)) expect(ms, name).toBeLessThan(LOAD_BUDGET)
})

test('a search keystroke and a sort update the deals table within 100 ms', async ({ page }) => {
  await page.goto('/deals')
  await expect(page.locator('tbody tr').first()).toBeVisible()
  await observeEvents(page)

  const search = page.getByRole('searchbox', { name: 'Search deals' })
  await search.click()
  let since = await now(page)
  await page.keyboard.press('a')
  const keystroke = await longest(
    page,
    ['keydown', 'keypress', 'input', 'keyup', 'beforeinput'],
    since,
  )
  await page.keyboard.press('Backspace')

  since = await now(page)
  await page.getByRole('button', { name: 'Value' }).click()
  const sort = await longest(
    page,
    ['pointerdown', 'pointerup', 'click', 'mousedown', 'mouseup'],
    since,
  )
  await expect(page.locator('th[aria-sort="ascending"]')).toHaveText(/Value/)

  console.log('keystroke (ms)', keystroke, 'sort (ms)', sort)
  expect(keystroke).toBeLessThanOrEqual(INTERACTION_BUDGET)
  expect(sort).toBeLessThanOrEqual(INTERACTION_BUDGET)
})

test('the search box shows its results within 300 ms of typing stopping at 10x', async ({
  page,
}) => {
  await page.goto('/deals')
  await expect(page.locator('tbody tr').first()).toBeVisible()
  const box = page.getByRole('combobox', { name: 'Search organizations, contacts and deals' })

  /** Types `query`, then times from the last key to its results on screen (R-SHELL-5, §8). */
  async function answer(query: string) {
    await box.fill('')
    await box.pressSequentially(query)
    return page.evaluate(
      (q) =>
        new Promise<number>((resolve) => {
          const start = performance.now()
          const check = () => {
            const first = document.querySelector('.search-list .search-label')
            if (first?.textContent?.toLowerCase().includes(q)) resolve(performance.now() - start)
            else requestAnimationFrame(check)
          }
          check()
        }),
      query,
    )
  }

  await answer('bea') // warm the backend's first query
  const timings = {
    beacon: await answer('beacon'),
    isaac: await answer('isaac'),
    an: await answer('an'),
  }
  console.log('search answers (ms)', timings)
  for (const [query, ms] of Object.entries(timings)) expect(ms, query).toBeLessThan(300)
})

test('a card drop between two full columns updates the figures within 100 ms', async ({ page }) => {
  await page.goto('/pipeline')
  const newColumn = page.locator('[data-column="new"]')
  const qualified = page.locator('[data-column="qualified"]')
  await expect(newColumn.locator('[data-deal-id]').first()).toBeVisible()
  const count = await newColumn.locator('[data-deal-id]').count()
  expect(count, 'cards in New at 10x').toBeGreaterThan(250)
  await observeEvents(page)

  const before = await qualified.locator('.column-count').textContent()
  const card = newColumn.locator('[data-deal-id]').nth(1)
  const target = qualified.locator('[data-deal-id]').nth(3)
  const since = await now(page)
  const response = await dragCard(page, card, target, 'above')
  expect(response.ok()).toBeTruthy()
  const drop = await longest(page, ['pointerup'], since)
  await expect(qualified.locator('.column-count')).toHaveText(String(Number(before) + 1))
  console.log('drop to paint (ms)', drop)
  expect(drop).toBeLessThanOrEqual(INTERACTION_BUDGET)
})
