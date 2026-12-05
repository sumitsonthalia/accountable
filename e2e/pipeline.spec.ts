/**
 * E-PIPE: the pipeline board. Each test makes its own deals with a unique name, and works out
 * what it expects from the API at its start, so the tests run in any order.
 */

import type { APIRequestContext, Page } from '@playwright/test'
import { apiCreate, apiGet, dragCard, expect, test, unique } from './fixtures'

type Stage = 'new' | 'qualified' | 'proposal' | 'negotiation' | 'won' | 'lost'
interface Deal {
  id: number
  name: string
  stage: Stage
  probability: number
  close_date: string | null
  value: number
}
interface Board {
  today: string
  closed_since: string
  columns: { stage: Stage; deals: Deal[]; count: number; value: number; expected: number }[]
  totals: { count: number; value: number; expected: number; late: number }
}

const money = (n: number) => '$' + Math.round(n).toLocaleString('en-US')

const card = (page: Page, id: number) => page.locator(`[data-deal-id="${id}"]`)
const cardIn = (page: Page, stage: Stage, id: number) =>
  page.locator(`[data-column="${stage}"] [data-deal-id="${id}"]`)
const cardsIn = (page: Page, stage: Stage) =>
  page.locator(`[data-column="${stage}"] [data-deal-id]`)
const column = (page: Page, stage: Stage) => page.locator(`[data-column="${stage}"]`)
const summary = (page: Page, label: string) =>
  page.locator('.summary-figure', { hasText: label }).locator('b')

async function today(request: APIRequestContext) {
  return (await apiGet<{ today: string }>(request, '/api/meta')).today
}

function addDays(iso: string, days: number) {
  const d = new Date(`${iso}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

async function newDeal(request: APIRequestContext, fields: Partial<Deal> & { stage: Stage }) {
  return apiCreate<Deal>(request, 'deals', { name: unique('Pipe '), value: 10000, ...fields })
}

/** A column's deal ids, top to bottom, as the API has them. */
async function apiOrder(request: APIRequestContext, stage: Stage) {
  const board = await apiGet<Board>(request, '/api/pipeline')
  return board.columns.find((c) => c.stage === stage)!.deals.map((d) => d.id)
}

/** A column's deal ids, top to bottom, as the screen shows them. */
async function screenOrder(page: Page, stage: Stage) {
  return cardsIn(page, stage).evaluateAll((els) =>
    els.map((el) => Number((el as HTMLElement).dataset.dealId)),
  )
}

async function openBoard(page: Page) {
  await page.goto('/pipeline')
  await expect(cardsIn(page, 'new').first()).toBeVisible()
}

test('dragging to another column changes the stage and probability, and the deals table shows both', async ({
  page,
  request,
}) => {
  const deal = await newDeal(request, { stage: 'new' })
  await openBoard(page)
  const response = await dragCard(
    page,
    card(page, deal.id),
    cardsIn(page, 'qualified').first(),
    'above',
  )
  expect(response?.status()).toBe(200)

  await expect(cardIn(page, 'qualified', deal.id)).toContainText('25%')
  await expect(cardIn(page, 'new', deal.id)).toHaveCount(0)
  const saved = await apiGet<Deal>(request, `/api/deals/${deal.id}`)
  expect(saved).toMatchObject({ stage: 'qualified', probability: 25 })
  expect((await apiOrder(request, 'qualified'))[0]).toBe(deal.id)

  await page.getByRole('link', { name: 'Deals', exact: true }).click()
  await page.getByRole('searchbox', { name: 'Search deals' }).fill(deal.name)
  const row = page.locator('tbody tr').filter({ hasText: deal.name })
  await expect(row).toHaveCount(1)
  await expect(row).toContainText('Qualified')
  await expect(row).toContainText('25%')
})

test('"+ Add deal" starts the deal at that stage, at the bottom of the column', async ({
  page,
  request,
}) => {
  const name = unique('Added ')
  await openBoard(page)
  await column(page, 'proposal').getByRole('button', { name: 'Add deal to Proposal' }).click()
  const form = page.getByRole('dialog', { name: 'New deal' })
  await expect(form.getByLabel(/^Stage/)).toHaveText('Proposal')
  await expect(form.getByLabel('Probability (%)')).toHaveValue('50')
  await form.getByLabel(/^Name/).fill(name)
  await form.getByLabel(/^Value/).fill('4200')
  await form.getByRole('button', { name: 'Save' }).click()
  await expect(page.locator('.toast').filter({ hasText: 'Deal saved' })).toBeVisible()

  const added = cardsIn(page, 'proposal').filter({ hasText: name })
  await expect(added).toHaveCount(1)
  const order = await apiOrder(request, 'proposal')
  const id = order[order.length - 1]
  expect((await apiGet<Deal>(request, `/api/deals/${id}`)).name).toBe(name)
  expect((await screenOrder(page, 'proposal')).at(-1)).toBe(id)
  await expect(added).toContainText('50%')
})

test('dragging to Won sets the close date to today and says so', async ({ page, request }) => {
  const day = await today(request)
  const deal = await newDeal(request, { stage: 'negotiation', close_date: addDays(day, 20) })
  await openBoard(page)
  await dragCard(page, card(page, deal.id), cardsIn(page, 'won').first(), 'above')

  const toast = page.locator('.toast').filter({ hasText: `${deal.name} moved to Won` })
  await expect(toast).toBeVisible()
  await expect(toast).toContainText('Close date set to today')
  await expect(cardIn(page, 'won', deal.id)).toBeVisible()
  expect(await apiGet<Deal>(request, `/api/deals/${deal.id}`)).toMatchObject({
    stage: 'won',
    probability: 100,
    close_date: day,
  })
})

test('drops at the top, middle and bottom of a column stay after a refresh', async ({
  page,
  request,
}) => {
  const [a, b, c] = [
    await newDeal(request, { stage: 'proposal', name: unique('A ') }),
    await newDeal(request, { stage: 'proposal', name: unique('B ') }),
    await newDeal(request, { stage: 'proposal', name: unique('C ') }),
  ]
  const x = await newDeal(request, { stage: 'new', name: unique('X ') })
  await openBoard(page)
  const others = (await apiOrder(request, 'proposal')).filter(
    (id) => ![a.id, b.id, c.id].includes(id),
  )

  // From another column to the top.
  await dragCard(page, card(page, x.id), cardsIn(page, 'proposal').first(), 'above')
  let expected = [x.id, ...others, a.id, b.id, c.id]
  expect(await apiOrder(request, 'proposal')).toEqual(expected)

  // Within its own column, to the middle: between A and B.
  await dragCard(page, card(page, x.id), card(page, a.id), 'below')
  expected = [...others, a.id, x.id, b.id, c.id]
  expect(await apiOrder(request, 'proposal')).toEqual(expected)

  // Within its own column, to the bottom.
  await dragCard(page, card(page, a.id), card(page, c.id), 'below')
  expected = [...others, x.id, b.id, c.id, a.id]
  expect(await apiOrder(request, 'proposal')).toEqual(expected)

  // Within its own column, to the top.
  await dragCard(page, card(page, c.id), cardsIn(page, 'proposal').first(), 'above')
  expected = [c.id, ...others, x.id, b.id, a.id]
  expect(await apiOrder(request, 'proposal')).toEqual(expected)
  await expect.poll(() => screenOrder(page, 'proposal')).toEqual(expected)

  await page.reload()
  await expect(card(page, c.id)).toBeVisible()
  expect(await screenOrder(page, 'proposal')).toEqual(expected)
})

test('column and board figures change as soon as the card lands', async ({ page, request }) => {
  const deal = await newDeal(request, { stage: 'new', value: 80000 })
  await openBoard(page)
  const before = await apiGet<Board>(request, '/api/pipeline')
  const col = (stage: Stage) => before.columns.find((c) => c.stage === stage)!

  // Hold the save, so what the screen shows can only come from the drop itself.
  let release!: () => void
  const held = new Promise<void>((resolve) => (release = resolve))
  await page.route('**/api/deals/*/move', async (route) => {
    await held
    await route.continue()
  })
  await dragCard(page, card(page, deal.id), cardsIn(page, 'qualified').first(), 'above', {
    wait: false,
  })

  await expect(column(page, 'new').locator('.column-count')).toHaveText(
    String(col('new').count - 1),
  )
  await expect(column(page, 'qualified').locator('.column-count')).toHaveText(
    String(col('qualified').count + 1),
  )
  await expect(column(page, 'new').locator('.column-figures b')).toContainText(
    money(col('new').value - 80000),
  )
  await expect(column(page, 'qualified').locator('.column-figures b')).toContainText(
    money(col('qualified').value + 80000),
  )
  // 10% of $80,000 out of New, 25% into Qualified: $12,000 more expected.
  const shown = Number(
    (await summary(page, 'Expected revenue').textContent())!.replace(/[$,]/g, ''),
  )
  expect(Math.abs(shown - (before.totals.expected + 12000))).toBeLessThanOrEqual(1)
  await expect(summary(page, 'Open deals')).toHaveText(before.totals.count.toLocaleString('en-US'))
  await expect(summary(page, 'Open value')).toHaveText(money(before.totals.value))

  const saved = page.waitForResponse(/\/api\/deals\/\d+\/move$/)
  release()
  expect((await saved).status()).toBe(200)
  await page.unroute('**/api/deals/*/move')
  await expect(column(page, 'qualified').locator('.column-count')).toHaveText(
    String(col('qualified').count + 1),
  )
})

test.describe('when a save fails', () => {
  test.use({ allowedConsole: [/status of 500/] })

  test('the card goes back, with an error', async ({ page, request }) => {
    const deal = await newDeal(request, { stage: 'new' })
    await openBoard(page)
    const order = await screenOrder(page, 'new')
    await page.route('**/api/deals/*/move', (route) =>
      route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ detail: 'Something went wrong. Nothing was saved.' }),
      }),
    )
    const response = await dragCard(
      page,
      card(page, deal.id),
      cardsIn(page, 'proposal').first(),
      'above',
    )
    expect(response?.status()).toBe(500)

    await expect(page.locator('.toast').filter({ hasText: "The move wasn't saved" })).toBeVisible()
    await expect(cardIn(page, 'new', deal.id)).toBeVisible()
    await expect(cardIn(page, 'proposal', deal.id)).toHaveCount(0)
    expect(await screenOrder(page, 'new')).toEqual(order)
    expect(await apiGet<Deal>(request, `/api/deals/${deal.id}`)).toMatchObject({
      stage: 'new',
      probability: 10,
    })
  })
})

test('two quick drags both land', async ({ page, request }) => {
  const one = await newDeal(request, { stage: 'new' })
  const two = await newDeal(request, { stage: 'new' })
  await openBoard(page)
  // Slow every save down, so the second drag happens while the first is still saving.
  await page.route('**/api/deals/*/move', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 400))
    await route.continue()
  })
  const saves: number[] = []
  page.on('response', (r) => {
    if (/\/api\/deals\/\d+\/move$/.test(r.url())) saves.push(r.status())
  })

  await dragCard(page, card(page, one.id), cardsIn(page, 'qualified').first(), 'above', {
    wait: false,
  })
  await dragCard(page, card(page, two.id), cardsIn(page, 'negotiation').first(), 'above', {
    wait: false,
  })
  await expect(cardIn(page, 'qualified', one.id)).toBeVisible()
  await expect(cardIn(page, 'negotiation', two.id)).toBeVisible()

  await expect.poll(() => saves).toEqual([200, 200])
  expect((await apiGet<Deal>(request, `/api/deals/${one.id}`)).stage).toBe('qualified')
  expect((await apiGet<Deal>(request, `/api/deals/${two.id}`)).stage).toBe('negotiation')
  await page.reload()
  await expect(cardIn(page, 'qualified', one.id)).toBeVisible()
  await expect(cardIn(page, 'negotiation', two.id)).toBeVisible()
})

test('late cards stand out', async ({ page, request }) => {
  const day = await today(request)
  const late = await newDeal(request, { stage: 'proposal', close_date: addDays(day, -3) })
  const dueToday = await newDeal(request, { stage: 'proposal', close_date: day })
  await openBoard(page)

  await expect(card(page, late.id)).toHaveClass(/card-late/)
  await expect(card(page, late.id).getByText('Late', { exact: true })).toBeVisible()
  await expect(card(page, dueToday.id)).not.toHaveClass(/card-late/)
  await expect(card(page, dueToday.id).getByText('Late', { exact: true })).toHaveCount(0)
  const board = await apiGet<Board>(request, '/api/pipeline')
  await expect(summary(page, 'Late')).toHaveText(`${board.totals.late} deals`)
})

test('Won and Lost show only the last 30 days, and link to the deals table', async ({
  page,
  request,
}) => {
  const day = await today(request)
  const recent = await newDeal(request, { stage: 'won', close_date: addDays(day, -29) })
  const old = await newDeal(request, { stage: 'won', close_date: addDays(day, -30) })
  const lostRecent = await newDeal(request, { stage: 'lost', close_date: addDays(day, -2) })
  const lostOld = await newDeal(request, { stage: 'lost', close_date: addDays(day, -45) })
  await openBoard(page)

  await expect(cardIn(page, 'won', recent.id)).toBeAttached()
  await expect(cardIn(page, 'lost', lostRecent.id)).toBeAttached()
  await expect(card(page, old.id)).toHaveCount(0)
  await expect(card(page, lostOld.id)).toHaveCount(0)
  await expect(column(page, 'won')).toContainText('last 30 days')

  await expect(
    column(page, 'lost').getByRole('link', { name: 'See all in Deals' }),
  ).toHaveAttribute('href', '/deals?stage=lost')
  await column(page, 'won').getByRole('link', { name: 'See all in Deals' }).click()
  await expect(page).toHaveURL(/\/deals\?stage=won$/)
  await expect(
    page.getByRole('group', { name: 'Stage' }).getByRole('button', { name: /^Won/ }),
  ).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('searchbox', { name: 'Search deals' }).fill(old.name)
  await expect(page.locator('tbody tr').filter({ hasText: old.name })).toContainText('Won')
  const stages = await page.locator('tbody tr td:nth-child(2)').allTextContents()
  expect(new Set(stages)).toEqual(new Set(['Won']))
})
