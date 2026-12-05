/**
 * E-DASH: the dashboard. Each test reads /api/dashboard and /api/deals at its start, so it
 * holds whatever other tests have added.
 */

import type { APIRequestContext, Page } from '@playwright/test'
import { apiCreate, apiGet, dragCard, expect, test, unique } from './fixtures'

interface Deal {
  id: number
  name: string
  stage: string
  value: number
  close_date: string | null
  is_late: boolean
  expected_revenue: number
}
interface Activity {
  id: number
  kind: string
  description: string
  done: boolean
}
interface Dashboard {
  today: string
  open: { count: number; value: number; late: number }
  expected_revenue: number
  won_this_month: { count: number; value: number }
  won_last_month: { count: number; value: number }
  win_rate: { won: number; lost: number; percent: number | null }
  monthly: { month: string; won_value: number; won_count: number; lost_count: number }[]
  forecast: { month: string; expected: number }[]
  funnel: { stage: string; count: number; value: number }[]
  follow_ups: Activity[]
  recent_activity: Activity[]
}

const money = (n: number) => '$' + Math.round(n).toLocaleString('en-US')
const figure = (page: Page, label: string) =>
  page.locator('.figures > div').filter({ hasText: label })
const hiddenTable = (page: Page, caption: string) =>
  page.locator('table.sr-only').filter({ hasText: caption })
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const monthYear = (month: string) => `${MONTHS[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`

async function openDashboard(page: Page) {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sales at a glance')
  await expect(page.locator('.hero .figure-value').first()).toBeVisible()
}

async function dashboard(request: APIRequestContext) {
  return apiGet<Dashboard>(request, '/api/dashboard')
}

function addDays(iso: string, days: number) {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10)
}

test('the headline figures match the API and the deals list', async ({ page, request }) => {
  const data = await dashboard(request)
  const deals = await apiGet<Deal[]>(request, '/api/deals')
  const open = deals.filter((d) => !['won', 'lost'].includes(d.stage))
  const thisMonth = data.today.slice(0, 7)
  const wonNow = deals.filter((d) => d.stage === 'won' && d.close_date?.startsWith(thisMonth))

  // The API's figures agree with the deals themselves.
  expect(data.open.count).toBe(open.length)
  expect(data.open.value).toBe(open.reduce((sum, d) => sum + d.value, 0))
  expect(data.open.late).toBe(open.filter((d) => d.is_late).length)
  expect(data.expected_revenue).toBeCloseTo(
    open.reduce((sum, d) => sum + d.expected_revenue, 0),
    2,
  )
  expect(data.won_this_month).toEqual({
    count: wonNow.length,
    value: wonNow.reduce((sum, d) => sum + d.value, 0),
  })

  // And the page shows them.
  await openDashboard(page)
  await expect(page.locator('.page-accent')).toHaveText(
    new RegExp(`\\b${Number(data.today.slice(8))} \\w+ ${data.today.slice(0, 4)}$`),
  )
  await expect(figure(page, 'Open pipeline')).toContainText(money(data.open.value))
  await expect(figure(page, 'Open pipeline')).toContainText(`${data.open.count} open deals`)
  await expect(figure(page, 'Open pipeline')).toContainText(`${data.open.late} late`)
  await expect(figure(page, 'Expected revenue')).toContainText(money(data.expected_revenue))
  await expect(figure(page, 'Won this month')).toContainText(money(data.won_this_month.value))
  await expect(figure(page, 'Won this month')).toContainText(
    `last month ${money(data.won_last_month.value)}`,
  )
  await expect(figure(page, 'Win rate')).toContainText(`${Math.round(data.win_rate.percent!)}%`)
  await expect(figure(page, 'Win rate')).toContainText(
    `${data.win_rate.won} won, ${data.win_rate.lost} lost in 12 months`,
  )
})

test('the line, bar and funnel charts show 12 months and five stages', async ({
  page,
  request,
}) => {
  const data = await dashboard(request)
  await openDashboard(page)
  await expect(page.locator('.recharts-area-dots .recharts-dot')).toHaveCount(12)
  await expect(page.locator('.recharts-bar-rectangle')).toHaveCount(24)
  await expect(page.locator('.funnel-chart path[fill]')).toHaveCount(5)

  const revenue = hiddenTable(page, 'Revenue won by month')
  await expect(revenue.locator('tbody tr')).toHaveCount(15)
  await expect(revenue.locator('tbody tr').first()).toContainText(monthYear(data.monthly[0].month))
  await expect(revenue.locator('tbody tr').nth(11)).toContainText(money(data.monthly[11].won_value))
  await expect(revenue.locator('tbody tr').nth(12)).toContainText(money(data.forecast[0].expected))

  const bars = hiddenTable(page, 'Deals won and lost each month')
  await expect(bars.locator('tbody tr')).toHaveCount(12)
  for (const [i, m] of data.monthly.entries()) {
    await expect(bars.locator('tbody tr').nth(i)).toHaveText(
      `${monthYear(m.month)}${m.won_count}${m.lost_count}`,
    )
  }

  const funnel = page.locator('.funnel-values li')
  for (const [i, f] of data.funnel.entries())
    await expect(funnel.nth(i)).toContainText(money(f.value))
  await expect(page.locator('.funnel-labels li')).toHaveText(
    data.funnel.map((f) => new RegExp(`${f.count} deals?$`)),
  )

  // Hovering a point shows its exact figure.
  await page.locator('.recharts-area-dots .recharts-dot').nth(11).hover()
  await expect(page.locator('.chart-tooltip')).toContainText(
    `${money(data.monthly[11].won_value)} won`,
  )
})

test('winning a deal by dragging changes "Won this month", the charts and recent activity', async ({
  page,
  request,
}) => {
  const deal = await apiCreate<Deal>(request, 'deals', {
    name: unique('Big win '),
    stage: 'negotiation',
    value: 7777,
  })
  const before = await dashboard(request)
  const thisMonth = before.monthly.length - 1

  await page.goto('/pipeline')
  await expect(page.locator(`[data-deal-id="${deal.id}"]`)).toBeAttached()
  await dragCard(
    page,
    page.locator(`[data-deal-id="${deal.id}"]`),
    page.locator('[data-column="won"] [data-deal-id]').first(),
  )
  await expect(page.locator(`[data-column="won"] [data-deal-id="${deal.id}"]`)).toBeVisible()

  await page.getByRole('link', { name: 'Dashboard', exact: true }).click()
  await expect(figure(page, 'Won this month')).toContainText(
    money(before.won_this_month.value + 7777),
  )
  await expect(figure(page, 'Won this month')).toContainText(
    `${before.won_this_month.count + 1} deal`,
  )
  await expect(figure(page, 'Open pipeline')).toContainText(money(before.open.value - 7777))
  const bars = hiddenTable(page, 'Deals won and lost each month').locator('tbody tr').nth(thisMonth)
  await expect(bars.locator('td').first()).toHaveText(
    String(before.monthly[thisMonth].won_count + 1),
  )
  const revenue = hiddenTable(page, 'Revenue won by month').locator('tbody tr').nth(thisMonth)
  await expect(revenue.locator('td').first()).toHaveText(
    money(before.monthly[thisMonth].won_value + 7777),
  )

  const first = page
    .getByRole('region', { name: 'Recent activity' })
    .locator('.activity-row')
    .first()
  await expect(first).toContainText('Won from Negotiation')
  await expect(first.getByRole('link', { name: deal.name })).toHaveAttribute(
    'href',
    `/deals/${deal.id}`,
  )
})

test('recent activity shows the latest 10, newest first', async ({ page, request }) => {
  const data = await dashboard(request)
  await openDashboard(page)
  const rows = page.getByRole('region', { name: 'Recent activity' }).locator('.activity-row')
  await expect(rows).toHaveCount(10)
  for (const [i, a] of data.recent_activity.entries()) {
    const text =
      a.kind === 'stage_change'
        ? a.description.replace(/^Moved from (.+) to (.+)$/, '$2 from $1')
        : a.description
    await expect(rows.nth(i)).toContainText(text)
  }
})

test('a new follow-up appears, and ticking it Done removes it', async ({ page, request }) => {
  const today = (await dashboard(request)).today
  const contact = await apiCreate<{ id: number; name: string }>(request, 'contacts', {
    name: unique('Due '),
    status: 'lead',
  })
  const description = unique('Call back about the order ')
  const activity = await apiCreate<Activity>(request, 'activities', {
    kind: 'call',
    description,
    occurred_at: `${today}T08:00`,
    follow_up_date: addDays(today, 2),
    contact_id: contact.id,
  })
  await openDashboard(page)
  const panel = page.getByRole('region', { name: 'Follow-ups' })
  const item = panel.locator('.follow-up').filter({ hasText: description })
  await expect(item).toBeVisible()
  await expect(item.getByRole('link', { name: contact.name })).toHaveAttribute(
    'href',
    `/contacts/${contact.id}`,
  )
  await expect(item).not.toHaveClass(/follow-up-overdue/)

  await item.getByRole('checkbox', { name: `Done: ${description}` }).click()
  await expect(item).toHaveCount(0)
  await expect(page.locator('.toast').filter({ hasText: 'Follow-up done' })).toBeVisible()
  await expect
    .poll(
      async () =>
        (
          await apiGet<{ items: Activity[] }>(request, `/api/contacts/${contact.id}/timeline`)
        ).items.find((a) => a.id === activity.id)?.done,
    )
    .toBe(true)
  await page.reload()
  await expect(panel.locator('.follow-up').filter({ hasText: description })).toHaveCount(0)
})

test('clicking the funnel opens the pipeline', async ({ page }) => {
  await openDashboard(page)
  await page.locator('.funnel-chart path[fill]').nth(1).click()
  await expect(page).toHaveURL('/pipeline')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Pipeline')
})
