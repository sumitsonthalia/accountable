/**
 * E-RECORDS: organizations, contacts and deals in their tables, forms and delete dialogs.
 * Each test makes its own records with a unique name, so the tests run in any order.
 */

import type { APIRequestContext, Locator, Page } from '@playwright/test'
import { apiCreate, apiGet, expect, test, unique } from './fixtures'

interface Organization {
  id: number
  name: string
  website: string | null
  industry: string | null
}
interface Contact {
  id: number
  name: string
  email: string | null
  status: string
  organization_id: number | null
}
interface Deal {
  id: number
  name: string
  stage: string
  value: number
  probability: number
  organization_id: number | null
  contact_id: number | null
  is_late: boolean
}

// ---------------------------------------------------------------- helpers

const search = (page: Page, noun: string) => page.getByRole('searchbox', { name: `Search ${noun}` })
const row = (page: Page, name: string) =>
  page.locator('tbody tr').filter({ has: page.getByRole('link', { name, exact: true }) })
const toast = (page: Page, text: string) => page.locator('.toast').filter({ hasText: text })
const panel = (page: Page, title: string) => page.getByRole('dialog', { name: title })
const bodyNames = (page: Page) => page.locator('tbody tr td:first-child').allTextContents()

async function find(page: Page, noun: string, name: string) {
  await search(page, noun).fill(name)
  await expect(row(page, name)).toBeVisible()
  return row(page, name)
}

async function choose(page: Page, scope: Locator, label: RegExp, option: string) {
  await scope.getByLabel(label).click()
  await page.getByRole('option', { name: option, exact: true }).click()
}

async function chooseSearch(page: Page, scope: Locator, label: string, option: string) {
  await scope.getByLabel(label, { exact: true }).click()
  await scope.getByRole('combobox', { name: label, exact: true }).fill(option)
  await scope.getByRole('option', { name: new RegExp(`^${option}`) }).click()
}

async function status(request: APIRequestContext, path: string) {
  return (await request.get(path)).status()
}

// ---------------------------------------------------------------- organizations

test('organizations: add, find, sort, edit and delete, each surviving a refresh', async ({
  page,
  request,
}) => {
  const name = unique('Org ')
  await page.goto('/organizations')
  await page.getByRole('button', { name: 'New organization' }).click()
  const form = panel(page, 'New organization')
  await form.getByLabel(/^Name/).fill(name)
  await form.getByLabel('Website').fill(`${name.slice(4)}.com`)
  await form.getByLabel('Industry').fill('Logistics')
  await form.getByRole('button', { name: 'Save' }).click()
  await expect(toast(page, 'Organization saved')).toBeVisible()
  await expect(form).toBeHidden()

  await page.reload()
  let found = await find(page, 'organizations', name)
  await expect(found).toContainText('Logistics')
  await expect(
    found.getByRole('link', { name: new RegExp(`^${name.slice(4)}\\.com`) }),
  ).toHaveAttribute('href', `https://${name.slice(4)}.com`)

  await found.getByRole('button', { name: `Edit ${name}` }).click()
  const edit = panel(page, 'Edit organization')
  await expect(edit.getByLabel(/^Name/)).toHaveValue(name)
  await edit.getByLabel('Industry').fill('Shipping')
  await edit.getByRole('button', { name: 'Save' }).click()
  await expect(toast(page, 'Organization saved')).toBeVisible()
  await page.reload()
  found = await find(page, 'organizations', name)
  await expect(found).toContainText('Shipping')

  const saved = (await apiGet<Organization[]>(request, '/api/organizations')).find(
    (o) => o.name === name,
  )!
  await found.getByRole('button', { name: `Delete ${name}` }).click()
  const dialog = page.getByRole('alertdialog', { name: `Delete ${name}?` })
  await expect(dialog).toContainText('No contacts or deals are linked to it.')
  await dialog.getByRole('button', { name: 'Delete' }).click()
  await expect(toast(page, 'Organization deleted')).toBeVisible()
  await expect(page.getByText(`No organizations match "${name}"`)).toBeVisible()
  await page.reload()
  await search(page, 'organizations').fill(name)
  await expect(page.getByText(`No organizations match "${name}"`)).toBeVisible()
  expect(await status(request, `/api/organizations/${saved.id}`)).toBe(404)
})

test('organizations sort by a heading, both ways', async ({ page, request }) => {
  const tag = unique('Sorting ')
  for (const word of ['Bravo', 'Charlie', 'Alpha'])
    await apiCreate(request, 'organizations', { name: `${tag} ${word}` })
  await page.goto('/organizations')
  await search(page, 'organizations').fill(tag)
  await expect(page.locator('tbody tr')).toHaveCount(3)
  expect(await bodyNames(page)).toEqual([`${tag} Alpha`, `${tag} Bravo`, `${tag} Charlie`])
  await expect(page.getByRole('columnheader', { name: 'Name' })).toHaveAttribute(
    'aria-sort',
    'ascending',
  )
  await page.getByRole('button', { name: 'Name', exact: true }).click()
  await expect(page.getByRole('columnheader', { name: 'Name' })).toHaveAttribute(
    'aria-sort',
    'descending',
  )
  expect(await bodyNames(page)).toEqual([`${tag} Charlie`, `${tag} Bravo`, `${tag} Alpha`])
})

test('a missing name blocks Save and says why, and a bad website is refused', async ({ page }) => {
  await page.goto('/organizations')
  await page.getByRole('button', { name: 'New organization' }).click()
  const form = panel(page, 'New organization')
  await form.getByLabel('Website').fill('not a website')
  await form.getByRole('button', { name: 'Save' }).click()
  await expect(form.getByText('Enter a name')).toBeVisible()
  await expect(form.getByText('Enter a web address like acme.com')).toBeVisible()
  await expect(form.getByLabel(/^Name/)).toBeFocused()
  await expect(form).toBeVisible()

  // Cancel asks first, because something was typed.
  await form.getByRole('button', { name: 'Cancel' }).click()
  await page
    .getByRole('alertdialog', { name: 'Discard changes?' })
    .getByRole('button', { name: 'Discard' })
    .click()
  await expect(form).toBeHidden()
})

// ---------------------------------------------------------------- contacts

test('contacts: add a lead, a qualified contact and a customer; edit and delete', async ({
  page,
  request,
}) => {
  const org = await apiCreate<Organization>(request, 'organizations', {
    name: unique('Contact org '),
  })
  const names = {
    Lead: unique('Lead '),
    Qualified: unique('Qualified '),
    Customer: unique('Customer '),
  }
  await page.goto('/contacts')
  for (const [statusName, name] of Object.entries(names)) {
    await page.getByRole('button', { name: 'New contact' }).click()
    const form = panel(page, 'New contact')
    await form.getByLabel(/^Name/).fill(name)
    await form.getByLabel('Email').fill(`${name.replace(' ', '.').toLowerCase()}@example.com`)
    await form.getByLabel('Job title').fill('Buyer')
    await chooseSearch(page, form, 'Organization', org.name)
    await choose(page, form, /^Status/, statusName)
    await form.getByRole('button', { name: 'Save' }).click()
    await expect(form).toBeHidden()
  }
  await page.reload()
  for (const [statusName, name] of Object.entries(names)) {
    const found = await find(page, 'contacts', name)
    await expect(found).toContainText(statusName)
    await expect(found.getByRole('link', { name: org.name })).toHaveAttribute(
      'href',
      `/organizations/${org.id}`,
    )
    await expect(found.getByRole('link', { name: /@example\.com$/ })).toHaveAttribute(
      'href',
      /^mailto:/,
    )
  }

  const found = await find(page, 'contacts', names.Lead)
  await found.getByRole('button', { name: `Edit ${names.Lead}` }).click()
  const edit = panel(page, 'Edit contact')
  await choose(page, edit, /^Status/, 'Customer')
  await edit.getByRole('button', { name: 'Save' }).click()
  await expect(toast(page, 'Contact saved')).toBeVisible()
  await page.reload()
  await expect(await find(page, 'contacts', names.Lead)).toContainText('Customer')

  await row(page, names.Lead)
    .getByRole('button', { name: `Delete ${names.Lead}` })
    .click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click()
  await expect(toast(page, 'Contact deleted')).toBeVisible()
  await page.reload()
  await search(page, 'contacts').fill(names.Lead)
  await expect(page.getByText(`No contacts match "${names.Lead}"`)).toBeVisible()
})

test('a bad email is refused, by the form and by the API', async ({ page, request }) => {
  await page.goto('/contacts')
  await page.getByRole('button', { name: 'New contact' }).click()
  const form = panel(page, 'New contact')
  await form.getByLabel(/^Name/).fill(unique('Email '))
  await form.getByLabel('Email').fill('ana@acme')
  await form.getByRole('button', { name: 'Save' }).click()
  await expect(form.getByText('Enter an email like name@company.com')).toBeVisible()
  await expect(form.getByLabel('Email')).toBeFocused()

  const response = await request.post('/api/contacts', {
    data: { name: 'Ana', email: 'ana@acme', status: 'lead' },
  })
  expect(response.status()).toBe(422)
  expect((await response.json()).errors).toEqual({ email: 'Enter an email like name@company.com' })
})

test('the status filter shows counts, and stays after a refresh', async ({ page, request }) => {
  const contacts = await apiGet<Contact[]>(request, '/api/contacts')
  const count = (s: string) => contacts.filter((c) => c.status === s).length
  await page.goto('/contacts')
  const chips = page.getByRole('group', { name: 'Status' })
  await expect(chips.getByRole('button', { name: /^All/ })).toHaveText(`All${contacts.length}`)
  await expect(chips.getByRole('button', { name: /^Lead/ })).toHaveText(`Lead${count('lead')}`)
  await expect(chips.getByRole('button', { name: /^Customer/ })).toHaveText(
    `Customer${count('customer')}`,
  )

  await chips.getByRole('button', { name: /^Qualified/ }).click()
  await expect(page).toHaveURL(/\/contacts\?status=qualified$/)
  await expect(
    page.getByText(`Showing 1–${Math.min(50, count('qualified'))} of ${count('qualified')}`),
  ).toBeVisible()
  await page.reload()
  await expect(chips.getByRole('button', { name: /^Qualified/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  const statuses = await page.locator('tbody tr td:nth-child(2)').allTextContents()
  expect(new Set(statuses)).toEqual(new Set(['Qualified']))

  // A lead's name, searched for under Qualified: the message names the filter.
  const lead = contacts.find((c) => c.status === 'lead')!
  await search(page, 'contacts').fill(lead.name)
  await expect(page.getByText(`No qualified contacts match "${lead.name}"`)).toBeVisible()
})

// ---------------------------------------------------------------- deals

test('deals: add, edit and delete, each surviving a refresh', async ({ page }) => {
  const name = unique('Deal ')
  await page.goto('/deals')
  await page.getByRole('button', { name: 'New deal' }).last().click()
  const form = panel(page, 'New deal')
  await form.getByLabel(/^Name/).fill(name)
  await choose(page, form, /^Stage/, 'Proposal')
  await expect(form.getByLabel('Probability (%)')).toHaveValue('50')
  await form.getByLabel(/^Value/).fill('$12,500')
  await form.getByRole('button', { name: 'Save' }).click()
  await expect(toast(page, 'Deal saved')).toBeVisible()

  await page.reload()
  let found = await find(page, 'deals', name)
  await expect(found).toContainText('Proposal')
  await expect(found).toContainText('$12,500')
  await expect(found).toContainText('50%')

  await found.getByRole('button', { name: `Edit ${name}` }).click()
  const edit = panel(page, 'Edit deal')
  await edit.getByLabel(/^Value/).fill('15000')
  await edit.getByLabel('Probability (%)').fill('60')
  await edit.getByRole('button', { name: 'Save' }).click()
  await expect(toast(page, 'Deal saved')).toBeVisible()
  await page.reload()
  found = await find(page, 'deals', name)
  await expect(found).toContainText('$15,000')
  await expect(found).toContainText('60%')

  await found.getByRole('button', { name: `Delete ${name}` }).click()
  await page
    .getByRole('alertdialog', { name: `Delete ${name}?` })
    .getByRole('button', { name: 'Delete' })
    .click()
  await expect(toast(page, 'Deal deleted')).toBeVisible()
  await page.reload()
  await search(page, 'deals').fill(name)
  await expect(page.getByText(`No deals match "${name}"`)).toBeVisible()
})

test('deals sort by value both ways', async ({ page, request }) => {
  const tag = unique('Valued ')
  for (const value of [300, 100, 200])
    await apiCreate(request, 'deals', { name: `${tag} ${value}`, stage: 'new', value })
  await page.goto('/deals')
  await search(page, 'deals').fill(tag)
  await expect(page.locator('tbody tr')).toHaveCount(3)
  await page.getByRole('button', { name: 'Value', exact: true }).click()
  expect(await bodyNames(page)).toEqual([`${tag} 100`, `${tag} 200`, `${tag} 300`])
  await page.getByRole('button', { name: 'Value', exact: true }).click()
  expect(await bodyNames(page)).toEqual([`${tag} 300`, `${tag} 200`, `${tag} 100`])
})

test('the stage filter shows counts, stays after a refresh, and late deals stand out', async ({
  page,
  request,
}) => {
  const meta = await apiGet<{ today: string }>(request, '/api/meta')
  const yesterday = new Date(Date.parse(`${meta.today}T00:00:00Z`) - 86_400_000)
    .toISOString()
    .slice(0, 10)
  const late = await apiCreate<Deal>(request, 'deals', {
    name: unique('Late '),
    stage: 'negotiation',
    value: 5000,
    close_date: yesterday,
  })
  const deals = await apiGet<Deal[]>(request, '/api/deals')
  const lateCount = deals.filter((d) => d.is_late).length

  await page.goto('/deals')
  const chips = page.getByRole('group', { name: 'Stage' })
  await expect(chips.getByRole('button', { name: /^All/ })).toHaveText(`All${deals.length}`)
  await expect(chips.getByRole('button', { name: /^Open/ })).toHaveText(
    `Open${deals.filter((d) => !['won', 'lost'].includes(d.stage)).length}`,
  )
  await expect(chips.getByRole('button', { name: /^Won/ })).toHaveText(
    `Won${deals.filter((d) => d.stage === 'won').length}`,
  )
  await chips.getByRole('button', { name: /^Late/ }).click()
  await expect(page).toHaveURL(/\/deals\?stage=late$/)
  await expect(page.getByText(`of ${lateCount}`)).toBeVisible()

  await page.reload()
  await expect(chips.getByRole('button', { name: /^Late/ })).toHaveAttribute('aria-pressed', 'true')
  const found = await find(page, 'deals', late.name)
  await expect(found).toHaveClass(/row-late/)
  await expect(found.locator('.late-date')).toContainText('Late')
  await expect(page.locator('tbody tr:not(.row-late)')).toHaveCount(0)
})

// ---------------------------------------------------------------- deleting

test('deleting shows the right counts, Cancel does nothing, and linked records stay', async ({
  page,
  request,
}) => {
  const org = await apiCreate<Organization>(request, 'organizations', {
    name: unique('Linked org '),
  })
  const ana = await apiCreate<Contact>(request, 'contacts', {
    name: unique('Ana '),
    status: 'customer',
    organization_id: org.id,
  })
  const bo = await apiCreate<Contact>(request, 'contacts', {
    name: unique('Bo '),
    status: 'lead',
    organization_id: org.id,
  })
  const deal = await apiCreate<Deal>(request, 'deals', {
    name: unique('Linked deal '),
    stage: 'new',
    value: 9000,
    organization_id: org.id,
    contact_id: ana.id,
  })
  const when = `${(await apiGet<{ today: string }>(request, '/api/meta')).today}T09:00`
  await apiCreate(request, 'activities', {
    kind: 'note',
    description: 'Only about Ana',
    occurred_at: when,
    contact_id: ana.id,
  })
  const call = await apiCreate<{ id: number }>(request, 'activities', {
    kind: 'call',
    description: 'About the deal',
    occurred_at: when,
    deal_id: deal.id,
  })
  expect(
    (
      await request.post(`/api/deals/${deal.id}/move`, {
        data: { stage: 'qualified', before_id: null, after_id: null },
      })
    ).ok(),
  ).toBeTruthy()

  // The organization: Cancel first, then Delete.
  await page.goto('/organizations')
  await (
    await find(page, 'organizations', org.name)
  )
    .getByRole('button', { name: `Delete ${org.name}` })
    .click()
  let dialog = page.getByRole('alertdialog', { name: `Delete ${org.name}?` })
  await expect(dialog).toContainText('2 contacts and 1 deal will stay, with no organization.')
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused()
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toBeHidden()
  await expect(row(page, org.name)).toBeVisible()
  expect(await status(request, `/api/organizations/${org.id}`)).toBe(200)

  await row(page, org.name)
    .getByRole('button', { name: `Delete ${org.name}` })
    .click()
  await dialog.getByRole('button', { name: 'Delete' }).click()
  await expect(toast(page, 'Organization deleted')).toBeVisible()
  expect(await status(request, `/api/organizations/${org.id}`)).toBe(404)
  expect((await apiGet<Contact>(request, `/api/contacts/${ana.id}`)).organization_id).toBeNull()
  expect((await apiGet<Contact>(request, `/api/contacts/${bo.id}`)).organization_id).toBeNull()
  expect((await apiGet<Deal>(request, `/api/deals/${deal.id}`)).organization_id).toBeNull()

  // The contact: their deal stays, their own note goes, the call stays on the deal.
  await page.goto('/contacts')
  await (
    await find(page, 'contacts', ana.name)
  )
    .getByRole('button', { name: `Delete ${ana.name}` })
    .click()
  dialog = page.getByRole('alertdialog', { name: `Delete ${ana.name}?` })
  await expect(dialog).toContainText('1 deal will stay, with no main contact.')
  await expect(dialog).toContainText('1 activity linked only to this contact will be deleted.')
  await expect(dialog).toContainText('1 activity also linked to a deal will stay on the deal.')
  await dialog.getByRole('button', { name: 'Delete' }).click()
  await expect(toast(page, 'Contact deleted')).toBeVisible()
  expect((await apiGet<Deal>(request, `/api/deals/${deal.id}`)).contact_id).toBeNull()
  const timeline = await apiGet<{ items: { id: number }[] }>(
    request,
    `/api/deals/${deal.id}/timeline`,
  )
  expect(timeline.items.map((a) => a.id)).toContain(call.id)

  // The deal: its stage change and the call (now only on the deal) go.
  await page.goto('/deals')
  await (
    await find(page, 'deals', deal.name)
  )
    .getByRole('button', { name: `Delete ${deal.name}` })
    .click()
  dialog = page.getByRole('alertdialog', { name: `Delete ${deal.name}?` })
  await expect(dialog).toContainText('1 stage change will be deleted.')
  await expect(dialog).toContainText('1 activity linked only to this deal will be deleted.')
  await expect(dialog).toContainText('The main contact is not changed.')
  await dialog.getByRole('button', { name: 'Delete' }).click()
  await expect(toast(page, 'Deal deleted')).toBeVisible()
  expect(await status(request, `/api/deals/${deal.id}`)).toBe(404)
  expect(await status(request, `/api/contacts/${bo.id}`)).toBe(200)
})

// ---------------------------------------------------------------- record pages

async function today(request: APIRequestContext) {
  return (await apiGet<{ today: string }>(request, '/api/meta')).today
}

function addDays(iso: string, days: number) {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10)
}

const timeline = (page: Page) => page.locator('.timeline-list .entry-text')

test('each record page shows its linked records, and "Add contact" and "Add deal" set the organization', async ({
  page,
  request,
}) => {
  const org = await apiCreate<Organization>(request, 'organizations', {
    name: unique('Page org '),
    industry: 'Retail',
    website: 'page-org.com',
  })
  const contact = await apiCreate<Contact>(request, 'contacts', {
    name: unique('Page contact '),
    status: 'qualified',
    organization_id: org.id,
  })
  const deal = await apiCreate<Deal>(request, 'deals', {
    name: unique('Page deal '),
    stage: 'proposal',
    value: 30000,
    organization_id: org.id,
    contact_id: contact.id,
  })

  await page.goto(`/organizations/${org.id}`)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(org.name)
  const contactsPanel = page.getByRole('region', { name: /^Contacts/ })
  const dealsPanel = page.getByRole('region', { name: /^Deals/ })
  await expect(contactsPanel.getByRole('link', { name: contact.name })).toHaveAttribute(
    'href',
    `/contacts/${contact.id}`,
  )
  await expect(dealsPanel.getByRole('link', { name: deal.name })).toHaveAttribute(
    'href',
    `/deals/${deal.id}`,
  )
  await expect(page.getByRole('region', { name: 'Summary' })).toContainText('Open deals1')
  await expect(page.getByRole('region', { name: 'Summary' })).toContainText('$30,000')

  const newContact = unique('Added contact ')
  await contactsPanel.getByRole('button', { name: 'Add contact' }).click()
  let form = panel(page, 'New contact')
  await expect(form.getByLabel('Organization', { exact: true })).toHaveText(org.name)
  await form.getByLabel(/^Name/).fill(newContact)
  await form.getByRole('button', { name: 'Save' }).click()
  await expect(contactsPanel.getByRole('link', { name: newContact })).toBeVisible()

  const newDeal = unique('Added deal ')
  await dealsPanel.getByRole('button', { name: 'Add deal' }).click()
  form = panel(page, 'New deal')
  await expect(form.getByLabel('Organization', { exact: true })).toHaveText(org.name)
  await form.getByLabel(/^Name/).fill(newDeal)
  await form.getByLabel(/^Value/).fill('5000')
  await form.getByRole('button', { name: 'Save' }).click()
  await expect(dealsPanel.getByRole('link', { name: newDeal })).toBeVisible()
  const added = (await apiGet<Deal[]>(request, '/api/deals')).find((d) => d.name === newDeal)!
  expect(added).toMatchObject({ organization_id: org.id, stage: 'new', probability: 10 })

  await contactsPanel.getByRole('link', { name: contact.name }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(contact.name)
  await expect(page.getByRole('link', { name: org.name }).first()).toHaveAttribute(
    'href',
    `/organizations/${org.id}`,
  )
  await expect(
    page.getByRole('region', { name: /^Deals/ }).getByRole('link', { name: deal.name }),
  ).toBeVisible()

  await page
    .getByRole('region', { name: /^Deals/ })
    .getByRole('link', { name: deal.name })
    .click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(deal.name)
  const head = page.getByRole('region', { name: 'Deal' })
  await expect(head.getByRole('link', { name: org.name })).toHaveAttribute(
    'href',
    `/organizations/${org.id}`,
  )
  await expect(head.getByRole('link', { name: contact.name })).toHaveAttribute(
    'href',
    `/contacts/${contact.id}`,
  )
  await expect(head).toContainText('$30,000')
  await expect(head).toContainText('$15,000') // expected revenue at 50%
})

test('logging a note, call and email on a deal and a contact, newest first, and on the main contact too', async ({
  page,
  request,
}) => {
  const day = await today(request)
  const contact = await apiCreate<Contact>(request, 'contacts', {
    name: unique('Logger '),
    status: 'lead',
  })
  const deal = await apiCreate<Deal>(request, 'deals', {
    name: unique('Logged deal '),
    stage: 'new',
    value: 1000,
    contact_id: contact.id,
  })

  async function log(kind: string, description: string, when?: string) {
    await page.getByRole('button', { name: 'Log activity' }).click()
    const form = panel(page, 'Log activity')
    await expect(form.getByLabel(/^When/)).toHaveValue(new RegExp(`^${day}T\\d\\d:\\d\\d$`))
    await choose(page, form, /^Type/, kind)
    await form.getByLabel(/^Description/).fill(description)
    if (when) await form.getByLabel(/^When/).fill(when)
    await form.getByRole('button', { name: 'Save' }).click()
    await expect(form).toBeHidden()
    await expect(page.locator('.timeline-list').getByText(description)).toBeVisible()
  }

  await page.goto(`/deals/${deal.id}`)
  await log('Call', 'Call about the deal', `${addDays(day, -1)}T09:00`)
  await log('Email', 'Email about the deal', `${addDays(day, -3)}T09:00`)
  await log('Note', 'Note about the deal', `${day}T00:01`)
  await expect(timeline(page)).toHaveText([
    'Note about the deal',
    'Call about the deal',
    'Email about the deal',
  ])

  await page.goto(`/contacts/${contact.id}`)
  await log('Note', 'Note about the person', `${addDays(day, -2)}T12:00`)
  await expect(timeline(page)).toHaveText([
    'Note about the deal',
    'Call about the deal',
    'Note about the person',
    'Email about the deal',
  ])
  // Each entry on the contact's timeline names the deal it's also on.
  const call = page.locator('.entry').filter({ hasText: 'Call about the deal' })
  await expect(call.getByRole('link', { name: deal.name })).toHaveAttribute(
    'href',
    `/deals/${deal.id}`,
  )
  await expect(call).toContainText('Yesterday, 09:00')

  await page.reload()
  await expect(timeline(page)).toHaveText([
    'Note about the deal',
    'Call about the deal',
    'Note about the person',
    'Email about the deal',
  ])
})

test('a follow-up shows on the contact, and Done clears it', async ({ page, request }) => {
  const day = await today(request)
  const contact = await apiCreate<Contact>(request, 'contacts', {
    name: unique('Follower '),
    status: 'lead',
  })
  await apiCreate(request, 'activities', {
    kind: 'call',
    description: 'Ring back about pricing',
    occurred_at: `${addDays(day, -5)}T10:00`,
    follow_up_date: addDays(day, -2),
    contact_id: contact.id,
  })
  await page.goto(`/contacts/${contact.id}`)
  const followUps = page.getByRole('region', { name: /^Open follow-ups/ })
  await expect(followUps).toContainText('Ring back about pricing')
  await expect(followUps).toContainText('2 days overdue')
  await expect(page.locator('.entry-overdue')).toContainText('2 days overdue')
  await followUps.getByRole('checkbox', { name: 'Done: Ring back about pricing' }).click()
  await expect(followUps).toContainText('No open follow-ups.')
  await expect(page.locator('.entry').filter({ hasText: 'Ring back about pricing' })).toContainText(
    'done',
  )
})

test('editing and deleting an activity', async ({ page, request }) => {
  const day = await today(request)
  const contact = await apiCreate<Contact>(request, 'contacts', {
    name: unique('Editor '),
    status: 'lead',
  })
  await apiCreate(request, 'activities', {
    kind: 'note',
    description: 'First draft',
    occurred_at: `${day}T08:00`,
    contact_id: contact.id,
  })
  await page.goto(`/contacts/${contact.id}`)

  await page.getByRole('button', { name: 'Edit note: First draft' }).click()
  const form = panel(page, 'Edit activity')
  await expect(form.getByLabel(/^Description/)).toHaveValue('First draft')
  await choose(page, form, /^Type/, 'Email')
  await form.getByLabel(/^Description/).fill('Second draft')
  await form.getByRole('button', { name: 'Save' }).click()
  await expect(toast(page, 'Activity saved')).toBeVisible()
  await page.reload()
  await expect(page.locator('.entry').filter({ hasText: 'Second draft' })).toContainText('Email')

  await page.getByRole('button', { name: 'Delete email: Second draft' }).click()
  const dialog = page.getByRole('alertdialog', { name: 'Delete this activity?' })
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused()
  await dialog.getByRole('button', { name: 'Delete' }).click()
  await expect(toast(page, 'Activity deleted')).toBeVisible()
  await expect(page.getByText('Nothing logged yet')).toBeVisible()
  await page.reload()
  await expect(page.getByText('Nothing logged yet')).toBeVisible()
})

test('the stage control moves the deal and adds "Moved from … to …"', async ({ page, request }) => {
  const day = await today(request)
  const deal = await apiCreate<Deal>(request, 'deals', {
    name: unique('Staged '),
    stage: 'new',
    value: 20000,
    close_date: addDays(day, 40),
  })
  await page.goto(`/deals/${deal.id}`)
  const stages = page.getByRole('group', { name: 'Stage' })
  await expect(stages.getByRole('button', { name: 'New' })).toHaveAttribute('aria-current', 'step')

  await stages.getByRole('button', { name: 'Qualified' }).click()
  await expect(toast(page, `${deal.name} moved to Qualified`)).toBeVisible()
  await expect(stages.getByRole('button', { name: 'Qualified' })).toHaveAttribute(
    'aria-current',
    'step',
  )
  const head = page.getByRole('region', { name: 'Deal' })
  await expect(head.locator('.fact').filter({ hasText: 'Probability' })).toContainText('25%')
  await expect(page.locator('.entry').first()).toContainText('Moved from New to Qualified')
  await expect(page.locator('.entry').first().getByRole('button')).toHaveCount(0)

  await stages.getByRole('button', { name: 'Won' }).click()
  await expect(toast(page, `${deal.name} moved to Won`)).toContainText('Close date set to today')
  await expect(page.locator('.entry').first()).toContainText('Moved from Qualified to Won')
  const saved = await apiGet<Deal & { close_date: string }>(request, `/api/deals/${deal.id}`)
  expect(saved).toMatchObject({ stage: 'won', probability: 100, close_date: day })
  await page.reload()
  await expect(stages.getByRole('button', { name: 'Won' })).toHaveAttribute('aria-current', 'step')
})

test('deleting from a record page goes back to its table', async ({ page, request }) => {
  const org = await apiCreate<Organization>(request, 'organizations', { name: unique('Gone org ') })
  const contact = await apiCreate<Contact>(request, 'contacts', {
    name: unique('Gone contact '),
    status: 'lead',
  })
  const deal = await apiCreate<Deal>(request, 'deals', {
    name: unique('Gone deal '),
    stage: 'new',
    value: 100,
  })
  for (const [path, record, noun] of [
    ['organizations', org, 'Organization'],
    ['contacts', contact, 'Contact'],
    ['deals', deal, 'Deal'],
  ] as const) {
    await page.goto(`/${path}/${record.id}`)
    await page.getByRole('button', { name: `Delete ${record.name}` }).click()
    await page
      .getByRole('alertdialog', { name: `Delete ${record.name}?` })
      .getByRole('button', { name: 'Delete' })
      .click()
    await expect(page).toHaveURL(`/${path}`)
    await expect(toast(page, `${noun} deleted`)).toBeVisible()
    expect(await status(request, `/api/${path}/${record.id}`)).toBe(404)
  }
})
