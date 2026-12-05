/**
 * E-SEARCH: the top bar's search box (R-SHELL-5). "/" puts the cursor in it; part of a name, in
 * any case, finds organizations, contacts and deals, each opening its page; and a record added a
 * moment ago is found, so the search is in the backend, not in the lists this browser loaded.
 */

import type { Page } from '@playwright/test'
import { apiCreate, expect, test, unique } from './fixtures'

type Row = { id: number; name: string }

const searchBox = (page: Page) =>
  page.getByRole('combobox', { name: 'Search organizations, contacts and deals' })

async function settled(page: Page) {
  await expect(page.locator('.skeleton')).toHaveCount(0)
  await expect(page.locator('main h1').first()).toBeVisible()
}

test('"/" puts the cursor in the search box, but not while typing in a field', async ({ page }) => {
  await page.goto('/deals')
  await settled(page)
  await page.locator('main h1').first().click()
  await page.keyboard.press('/')
  await expect(searchBox(page)).toBeFocused()
  await expect(searchBox(page)).toHaveValue('')

  const filter = page.getByRole('searchbox', { name: 'Search deals' })
  await filter.click()
  await page.keyboard.type('a/b')
  await expect(filter).toHaveValue('a/b')
  await expect(filter).toBeFocused()
})

test('part of a name, in mixed case, finds an organization, a contact and a deal', async ({
  page,
  request,
}) => {
  // Added through the API after the page loaded nothing: only the backend knows them.
  const tag = unique('Quasar')
  const organization = await apiCreate<Row>(request, 'organizations', {
    name: `${tag} Holdings`,
  })
  const contact = await apiCreate<Row>(request, 'contacts', {
    name: `Ada ${tag}`,
    organization_id: organization.id,
  })
  const deal = await apiCreate<Row>(request, 'deals', {
    name: `${tag} renewal`,
    stage: 'proposal',
    value: 1200,
    organization_id: organization.id,
  })
  // The middle of the name, with its case turned around.
  const query = tag
    .slice(2)
    .split('')
    .map((c) => (c === c.toLowerCase() ? c.toUpperCase() : c.toLowerCase()))
    .join('')

  for (const [heading, record, path] of [
    ['Organizations', organization, `/organizations/${organization.id}`],
    ['Contacts', contact, `/contacts/${contact.id}`],
    ['Deals', deal, `/deals/${deal.id}`],
  ] as const) {
    await page.goto('/')
    await settled(page)
    await searchBox(page).fill(query)
    const results = page.locator('.search-list')
    await expect(results.locator('[cmdk-group-heading]')).toHaveText([
      'Organizations',
      'Contacts',
      'Deals',
    ])
    const group = results.locator('[cmdk-group]').filter({
      has: page.locator('[cmdk-group-heading]', { hasText: heading }),
    })
    await group.getByRole('option', { name: new RegExp(`^${record.name}`) }).click()
    await expect(page).toHaveURL(path)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(record.name)
    await expect(searchBox(page)).toHaveValue('')
  }
})

test('the keyboard picks a result, and a search with no matches says so', async ({
  page,
  request,
}) => {
  const tag = unique('Keyed')
  const organization = await apiCreate<Row>(request, 'organizations', { name: `${tag} Ltd` })
  await page.goto('/pipeline')
  await settled(page)
  await page.keyboard.press('/')
  await page.keyboard.type(tag.toLowerCase())
  await expect(page.getByRole('option', { name: new RegExp(`^${tag} Ltd`) })).toBeVisible()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(`/organizations/${organization.id}`)

  await searchBox(page).fill(`${tag} nothing like this`)
  await expect(page.locator('.search-empty')).toHaveText(
    `No matches for "${tag} nothing like this"`,
  )
  await page.keyboard.press('Escape')
  await expect(searchBox(page)).toHaveValue('')
  await expect(page.locator('.search-list')).toBeHidden()
})
