/** E-SMOKE: the app opens, every section opens, and the address bar, search and "New deal" work. */

import { apiCreate, apiGet, expect, test, unique } from './fixtures'

test('opens on the dashboard, with the sample data', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sales at a glance')
  await expect(page.getByRole('link', { name: 'Dashboard', exact: true })).toHaveClass(/tab-on/)
  await expect(page.locator('.hero .figure-value').first()).toHaveText(/^\$[1-9][\d,]+$/)
  await expect(
    page.getByRole('region', { name: 'Recent activity' }).locator('.activity-row'),
  ).toHaveCount(10)
})

const SECTIONS = [
  { tab: 'Pipeline', path: '/pipeline', content: '[data-deal-id]' },
  { tab: 'Deals', path: '/deals', content: 'tbody tr' },
  { tab: 'Contacts', path: '/contacts', content: 'tbody tr' },
  { tab: 'Organizations', path: '/organizations', content: 'tbody tr' },
]

test('every tab opens its page with rows or cards', async ({ page }) => {
  await page.goto('/')
  for (const section of SECTIONS) {
    await page.getByRole('link', { name: section.tab, exact: true }).click()
    await expect(page).toHaveURL(section.path)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(section.tab)
    await expect(page.getByRole('link', { name: section.tab, exact: true })).toHaveClass(/tab-on/)
    await expect(page.locator(section.content).first()).toBeVisible()
  }
  await page.getByRole('link', { name: 'Dashboard', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sales at a glance')
})

test('back, forward and refresh stay on the page', async ({ page }) => {
  await page.goto('/deals')
  await expect(page.locator('tbody tr').first()).toBeVisible()
  await page.getByRole('link', { name: 'Contacts', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Contacts')
  await page
    .getByRole('group', { name: 'Status' })
    .getByRole('button', { name: /^Customer/ })
    .click()
  await expect(page).toHaveURL('/contacts?status=customer')

  await page.goBack()
  await expect(page).toHaveURL('/deals')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Deals')
  await page.goForward()
  await expect(page).toHaveURL('/contacts?status=customer')
  await page.reload()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Contacts')
  await expect(page.getByRole('button', { name: /^Customer/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
})

test('an unknown address shows "Page not found"', async ({ page }) => {
  for (const path of ['/nowhere', '/deals/not-a-number', '/organizations/12/extra']) {
    await page.goto(path)
    await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible()
  }
  await page.getByRole('link', { name: 'Go to the dashboard' }).click()
  await expect(page).toHaveURL('/')
})

test('the search box opens a record, and "/" puts the cursor in it', async ({ page, request }) => {
  const [organization] = await apiGet<{ id: number; name: string }[]>(request, '/api/organizations')
  await page.goto('/deals')
  await expect(page.locator('tbody tr').first()).toBeVisible()
  await page.keyboard.press('/')
  const box = page.getByRole('combobox', { name: 'Search organizations, contacts and deals' })
  await expect(box).toBeFocused()
  await box.fill(organization.name)
  await page
    .getByRole('option', { name: new RegExp(`^${organization.name}`) })
    .first()
    .click()
  await expect(page).toHaveURL(`/organizations/${organization.id}`)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(organization.name)
})

test.describe('a deleted record', () => {
  test.use({ allowedConsole: [/status of 404/] })

  test('shows "Page not found" at its old address', async ({ page, request }) => {
    const deal = await apiCreate<{ id: number }>(request, 'deals', {
      name: unique('Short-lived '),
      stage: 'new',
      value: 1,
    })
    expect((await request.delete(`/api/deals/${deal.id}`)).ok()).toBeTruthy()
    await page.goto(`/deals/${deal.id}`)
    await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible()
  })
})

test('"New deal" opens the deal form at stage New, from any page', async ({ page }) => {
  await page.goto('/contacts')
  await page.getByRole('banner').getByRole('button', { name: 'New deal' }).click()
  const form = page.getByRole('dialog', { name: 'New deal' })
  await expect(form).toBeVisible()
  await expect(form.getByLabel(/^Stage/)).toHaveText('New')
  await form.getByRole('button', { name: 'Cancel' }).click()
  await expect(form).toBeHidden()
})
