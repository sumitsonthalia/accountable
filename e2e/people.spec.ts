/**
 * E-PEOPLE: records show who added them (R-AUTH-7, R-AUTH-8, R-REC "Added by"). A teammate with a
 * display name shows as "Name (email)", one without shows the email once, and the sample records
 * show System. A timeline entry, and a stage change made by dragging a card, show who made them.
 */

import type { Locator, Page } from '@playwright/test'
import {
  apiCreate,
  apiGet,
  DANA,
  dragCard,
  expect,
  SAM,
  signInByApi,
  test,
  unique,
} from './fixtures'

type Row = { id: number; name: string; created_by: { email: string } | null }

const DANA_LABEL = `${DANA.name} (${DANA.email})`

const addedBy = (page: Page) =>
  page
    .locator('.fact')
    .filter({ has: page.locator('dt', { hasText: 'Added by' }) })
    .locator('dd')

const entry = (page: Page, text: string): Locator =>
  page.locator('.timeline .entry').filter({ hasText: text })

test.describe('as two teammates', () => {
  test('each record shows who added it: a name and email, an email alone, or System', async ({
    page,
    request,
    playwright,
    baseURL,
  }) => {
    const dana = await apiCreate<Row>(request, 'organizations', { name: unique('Dana org ') })
    const sam = await playwright.request.newContext({
      baseURL,
      extraHTTPHeaders: { Authorization: `Bearer ${(await signInByApi(SAM.email)).access_token}` },
    })
    const samOrg = await apiCreate<Row>(sam, 'organizations', { name: unique('Sam org ') })
    const samContact = await apiCreate<Row>(sam, 'contacts', {
      name: unique('Sam contact '),
      organization_id: samOrg.id,
    })
    await sam.dispose()
    const sample = (await apiGet<Row[]>(request, '/api/organizations')).find((o) => !o.created_by)!

    await page.goto(`/organizations/${dana.id}`)
    await expect(addedBy(page)).toHaveText(DANA_LABEL)
    await page.goto(`/organizations/${samOrg.id}`)
    await expect(addedBy(page)).toHaveText(SAM.email)
    await page.goto(`/contacts/${samContact.id}`)
    await expect(addedBy(page)).toHaveText(SAM.email)
    await page.goto(`/organizations/${sample.id}`)
    await expect(addedBy(page)).toHaveText('System')
  })
})

test('a timeline entry, and a stage change made by dragging a card, show who made them', async ({
  page,
  request,
}) => {
  const deal = await apiCreate<Row>(request, 'deals', {
    name: unique('People deal '),
    stage: 'new',
    value: 5000,
  })
  const today = (await apiGet<{ today: string }>(request, '/api/meta')).today
  await apiCreate(request, 'activities', {
    kind: 'call',
    description: 'Logged by Dana',
    occurred_at: `${today}T09:00`,
    deal_id: deal.id,
  })

  await page.goto('/pipeline')
  const card = page.locator(`[data-deal-id="${deal.id}"]`)
  await expect(card).toBeVisible()
  const target = page.locator('[data-column="qualified"] [data-deal-id]').first()
  const response = await dragCard(page, card, target, 'above')
  expect(response?.status()).toBe(200)

  await page.goto(`/deals/${deal.id}`)
  await expect(entry(page, 'Logged by Dana').locator('.entry-by')).toHaveText(`by ${DANA_LABEL}`)
  await expect(entry(page, 'Qualified').first().locator('.entry-by')).toHaveText(`by ${DANA_LABEL}`)
  await expect(addedBy(page)).toHaveText(DANA_LABEL)
})
