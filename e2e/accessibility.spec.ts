/**
 * E-A11Y: axe on every screen, the sign-in screen, the search results, the user menu, the side
 * panel and the delete dialog, in light and dark mode; a
 * deal added, edited, moved, given an activity and deleted with the keyboard alone; focus kept
 * inside dialogs and returned when they close; a visible focus ring on everything Tab reaches.
 */

import AxeBuilder from '@axe-core/playwright'
import type { Locator, Page } from '@playwright/test'
import { apiCreate, apiGet, expect, test, unique } from './fixtures'

interface Row {
  id: number
  name: string
}

// ---------------------------------------------------------------- helpers

/**
 * Runs axe on the page as it is now, and lists each problem and where it is. Soft, so one run
 * reports every screen's problems; the test still fails.
 */
async function axe(page: Page, what: string) {
  // Colours are only right once things have finished fading and sliding in.
  await page.waitForFunction(() =>
    document
      .getAnimations()
      .every((a) => a.playState !== 'running' || a.effect?.getTiming().iterations === Infinity),
  )
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze()
  const problems = results.violations.flatMap((v) =>
    v.nodes.map(
      (n) =>
        `${v.id} (${v.impact}): ${n.target.join(' ')}: ${n.failureSummary?.split('\n')[1]?.trim() ?? v.help}`,
    ),
  )
  expect.soft(problems, `axe on ${what}`).toEqual([])
}

/** Waits until nothing on the page is still loading. */
async function settled(page: Page) {
  await expect(page.locator('.skeleton')).toHaveCount(0)
  await expect(page.locator('main h1').first()).toBeVisible()
}

const NOTHING = 'nothing'

/**
 * What shows where focus is: null when the focused element, or the box it sits in, has a
 * ring of at least 2px; otherwise a short description of the element.
 */
function missingRing(page: Page) {
  return page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null
    if (!el || el === document.body) return 'nothing'
    let node: HTMLElement | null = el
    for (let i = 0; node && i < 3; i++, node = node.parentElement) {
      const style = getComputedStyle(node)
      if (style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) >= 2) return null
    }
    const name = el.getAttribute('aria-label') ?? el.textContent?.trim().slice(0, 40)
    return `<${el.tagName.toLowerCase()} class="${el.className}"> ${name}`
  })
}

/** True when `target` has focus. */
const focused = (target: Locator) => target.evaluate((el) => el === document.activeElement)

/**
 * Presses Tab (or Shift+Tab) until `target` has focus, checking the ring on every stop.
 * Past the end of the page focus leaves it for a press, then starts again at the top.
 * Fails if it takes more than `max` presses.
 */
async function tabTo(page: Page, target: Locator, { max = 60, back = false } = {}) {
  await target.waitFor()
  for (let i = 0; i <= max; i++) {
    if (await focused(target)) return
    await page.keyboard.press(back ? 'Shift+Tab' : 'Tab')
    const ring = await missingRing(page)
    if (ring !== NOTHING) expect(ring, 'focus is visible').toBeNull()
  }
  throw new Error(`Tab never reached ${target}`)
}

/** Presses Tab `times` times and checks focus never leaves `dialog`, and always shows. */
async function expectTrapped(page: Page, dialog: Locator, times: number) {
  for (let i = 0; i < times; i++) {
    await page.keyboard.press(i % 3 === 2 ? 'Shift+Tab' : 'Tab')
    expect(
      await dialog.evaluate((el) => el.contains(document.activeElement)),
      `focus inside the dialog after ${i + 1} presses`,
    ).toBe(true)
    expect(await missingRing(page), 'focus is visible').toBeNull()
  }
}

// ---------------------------------------------------------------- axe

// Every screen, dialog and message in both modes, so colour contrast is checked in dark mode too.
for (const mode of ['light', 'dark'] as const) {
  test.describe(`${mode} mode`, () => {
    test.beforeEach(async ({ page }) => {
      await page.addInitScript((theme) => localStorage.setItem('accountable-theme', theme), mode)
    })

    test(`axe finds no problems on any screen, in ${mode} mode`, async ({ page, request }) => {
      const deals = await apiGet<
        (Row & { organization_id: number | null; contact_id: number | null })[]
      >(request, '/api/deals')
      const deal = deals.find((d) => d.organization_id && d.contact_id)!
      const screens = [
        ['/', 'the dashboard'],
        ['/pipeline', 'the pipeline'],
        ['/deals', 'the deals table'],
        ['/deals?stage=late', 'the deals table, late only'],
        ['/contacts', 'the contacts table'],
        ['/organizations', 'the organizations table'],
        [`/deals/${deal.id}`, 'a deal page'],
        [`/contacts/${deal.contact_id}`, 'a contact page'],
        [`/organizations/${deal.organization_id}`, 'an organization page'],
        ['/nowhere', 'page not found'],
      ]
      for (const [path, what] of screens) {
        await page.goto(path)
        await settled(page)
        if (path === '/') await expect(page.locator('.recharts-surface').first()).toBeVisible()
        if (path === '/pipeline') await expect(page.locator('[data-deal-id]').first()).toBeVisible()
        await axe(page, what)
      }

      // The search box with results showing.
      await page.goto('/deals')
      await settled(page)
      await page
        .getByRole('combobox', { name: 'Search organizations, contacts and deals' })
        .fill(deal.name.slice(0, 4))
      await expect(page.locator('.search-item').first()).toBeVisible()
      await axe(page, 'search results')
      await page.keyboard.press('Escape')

      // The user menu, open.
      await page.getByRole('button', { name: 'Account menu, Dana Lee' }).click()
      await expect(page.getByRole('menu')).toBeVisible()
      await axe(page, 'the user menu')
      await page.keyboard.press('Escape')

      // A table with no matches.
      await page.getByRole('searchbox', { name: 'Search deals' }).fill('nothing matches this')
      await expect(page.getByText(/No deals match/)).toBeVisible()
      await axe(page, 'a table with no matches')
    })

    test(`axe finds no problems in the side panels and the delete dialog, in ${mode} mode`, async ({
      page,
      request,
    }) => {
      const name = unique(`Axe deal ${mode} `)
      const deal = await apiCreate<Row>(request, 'deals', { name, value: 1000, stage: 'proposal' })

      // The new deal panel, with its errors showing, then with each list open.
      await page.goto('/deals')
      await settled(page)
      await page.getByRole('button', { name: 'New deal' }).first().click()
      const panel = page.getByRole('dialog', { name: 'New deal' })
      await panel.getByRole('button', { name: 'Save' }).click()
      await expect(panel.getByText('Enter a name')).toBeVisible()
      await axe(page, 'the new deal panel with errors')

      await panel.getByLabel('Organization', { exact: true }).click()
      await expect(page.getByRole('listbox')).toBeVisible()
      await axe(page, 'the organization list in the side panel')
      await page.keyboard.press('Escape')
      await expect(page.getByRole('listbox')).toHaveCount(0)

      await panel.getByLabel(/^Stage/).click()
      await expect(page.getByRole('listbox')).toBeVisible()
      await axe(page, 'the stage list in the side panel')
      await page.keyboard.press('Escape')
      await expect(page.getByRole('listbox')).toHaveCount(0)

      // Discard changes?
      await panel.getByLabel(/^Name/).fill('Typed')
      await page.keyboard.press('Escape')
      await expect(page.getByRole('alertdialog', { name: 'Discard changes?' })).toBeVisible()
      await axe(page, 'the discard dialog')
      await page.getByRole('button', { name: 'Discard' }).click()
      await expect(panel).toHaveCount(0)

      // The delete dialog.
      await page.getByRole('searchbox', { name: 'Search deals' }).fill(name)
      await page.getByRole('button', { name: `Delete ${name}` }).click()
      const dialog = page.getByRole('alertdialog', { name: `Delete ${name}?` })
      await expect(dialog.getByText('The main contact is not changed.')).toBeVisible()
      await axe(page, 'the delete dialog')
      await dialog.getByRole('button', { name: 'Cancel' }).click()

      // The activity panel on the deal page, and a toast.
      await page.goto(`/deals/${deal.id}`)
      await settled(page)
      await page.getByRole('button', { name: 'Log activity' }).click()
      await expect(page.getByRole('dialog', { name: 'Log activity' })).toBeVisible()
      await axe(page, 'the log activity panel')
      await page.keyboard.press('Escape')
      await page
        .getByRole('group', { name: 'Stage' })
        .getByRole('button', { name: 'Negotiation' })
        .click()
      await expect(page.locator('.toast').filter({ hasText: 'moved to Negotiation' })).toBeVisible()
      await axe(page, 'a deal page with a toast')
    })
  })
}

// ---------------------------------------------------------------- the sign-in screen

for (const mode of ['light', 'dark'] as const) {
  test.describe(`signed out, ${mode} mode`, () => {
    // The wrong password's refusal from the sign-in service.
    test.use({ signedOut: true, allowedConsole: [/status of 400/] })

    test(`axe finds no problems on the sign-in screen, in ${mode} mode`, async ({ page }) => {
      await page.addInitScript((theme) => localStorage.setItem('accountable-theme', theme), mode)
      await page.goto('/deals')
      await expect(page.getByRole('heading', { name: 'Sign in to Accountable' })).toBeVisible()
      await expect(page.getByLabel('Email')).toBeFocused()
      await axe(page, 'the sign-in screen')
      await page.getByLabel('Email').fill('nobody@example.com')
      await page.getByLabel('Password').fill('wrong')
      await page.getByRole('button', { name: 'Sign in' }).click()
      await expect(page.getByRole('alert')).toHaveText('Email or password is wrong')
      await axe(page, 'the sign-in screen with its error')
    })
  })
}

// ---------------------------------------------------------------- the user menu

test('the initials button and the menu show their focus ring in both modes', async ({ page }) => {
  await page.goto('/deals')
  await settled(page)
  const ring = (target: Locator) =>
    target.evaluate((el) => {
      const s = getComputedStyle(el)
      return `${s.outlineStyle} ${s.outlineWidth} ${s.outlineColor}`
    })
  const button = page.getByRole('button', { name: 'Account menu, Dana Lee' })
  await page.getByRole('banner').getByRole('button', { name: 'New deal' }).focus()
  await page.keyboard.press('Tab')
  await expect(button).toBeFocused()
  expect(await ring(button)).toBe('solid 2px rgb(17, 138, 178)')
  await page.keyboard.press('Enter')
  await page.getByRole('menuitemradio', { name: 'Dark' }).focus()
  await page.keyboard.press('Enter')
  await expect(button).toBeFocused()
  expect(await ring(button)).toBe('solid 2px rgb(76, 181, 217)')
})

// ---------------------------------------------------------------- the keyboard alone

test('with the keyboard alone: add a deal, edit it, change its stage, log an activity, delete it', async ({
  page,
  request,
}) => {
  const org = await apiCreate<Row>(request, 'organizations', { name: unique('Keys Org ') })
  const name = unique('Keys deal ')
  await page.goto('/deals')
  await settled(page)

  // Add: the top bar's New deal, the name, the organization from its list, the value.
  const newDeal = page.getByRole('banner').getByRole('button', { name: 'New deal' })
  await tabTo(page, newDeal)
  await page.keyboard.press('Enter')
  const panel = page.getByRole('dialog', { name: 'New deal' })
  await expect(panel.getByLabel(/^Name/)).toBeFocused()
  await page.keyboard.type(name)
  await page.keyboard.press('Tab')
  await expect(panel.getByLabel('Organization', { exact: true })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('combobox', { name: 'Organization' })).toBeFocused()
  await page.keyboard.type(org.name)
  await expect(page.getByRole('option', { name: new RegExp(`^${org.name}`) })).toBeVisible()
  await page.keyboard.press('Enter')
  await expect(panel.getByLabel('Organization', { exact: true })).toBeFocused()
  await expect(panel.getByLabel('Organization', { exact: true })).toContainText(org.name)
  await tabTo(page, panel.getByLabel(/^Value/))
  await page.keyboard.type('4200')
  await tabTo(page, panel.getByRole('button', { name: 'Save' }))
  await page.keyboard.press('Enter')
  await expect(panel).toHaveCount(0)
  await expect(newDeal).toBeFocused()
  const created = (
    await apiGet<(Row & { value: number; organization_id: number })[]>(request, '/api/deals')
  ).find((d) => d.name === name)!
  expect(created).toMatchObject({ value: 4200, organization_id: org.id })

  // Find it in the table and open it.
  await tabTo(page, page.getByRole('searchbox', { name: 'Search deals' }))
  await page.keyboard.type(name)
  const link = page.getByRole('link', { name, exact: true })
  await tabTo(page, link)
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(`/deals/${created.id}`)
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible()

  // Edit the value.
  const edit = page.getByRole('button', { name: `Edit ${name}` })
  await tabTo(page, edit)
  await page.keyboard.press('Enter')
  const editPanel = page.getByRole('dialog', { name: 'Edit deal' })
  await tabTo(page, editPanel.getByLabel(/^Value/))
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type('5100')
  await tabTo(page, editPanel.getByRole('button', { name: 'Save' }))
  await page.keyboard.press('Enter')
  await expect(editPanel).toHaveCount(0)
  await expect(edit).toBeFocused()
  await expect(page.locator('.record-facts')).toContainText('$5,100')

  // Move it to Proposal with the stage control.
  const proposal = page
    .getByRole('group', { name: 'Stage' })
    .getByRole('button', { name: 'Proposal' })
  await tabTo(page, proposal)
  await page.keyboard.press('Enter')
  await expect(proposal).toHaveAttribute('aria-current', 'step')
  await expect(
    page.locator('.toast').filter({ hasText: `${name} moved to Proposal` }),
  ).toBeVisible()
  await expect(page.locator('.timeline-list')).toContainText('Moved from New to Proposal')

  // Log a call.
  const log = page.getByRole('button', { name: 'Log activity' })
  await tabTo(page, log)
  await page.keyboard.press('Enter')
  const activity = page.getByRole('dialog', { name: 'Log activity' })
  await expect(activity.getByLabel(/^Type/)).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('option', { name: 'Note' })).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('option', { name: 'Call' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(activity.getByLabel(/^Type/)).toHaveText('Call')
  await expect(activity.getByLabel(/^Type/)).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(activity.getByLabel(/^Description/)).toBeFocused()
  await page.keyboard.type('Talked through the proposal')
  await tabTo(page, activity.getByRole('button', { name: 'Save' }))
  await page.keyboard.press('Enter')
  await expect(activity).toHaveCount(0)
  await expect(log).toBeFocused()
  await expect(page.locator('.timeline-list .entry-text').first()).toHaveText(
    'Talked through the proposal',
  )

  // Delete it: Cancel has focus, so Tab to Delete.
  const remove = page.getByRole('button', { name: `Delete ${name}`, exact: true })
  await tabTo(page, remove, { back: true })
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('alertdialog', { name: `Delete ${name}?` })
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused()
  await expect(dialog.getByRole('button', { name: 'Delete' })).toBeEnabled()
  await tabTo(page, dialog.getByRole('button', { name: 'Delete' }))
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL('/deals')
  expect((await request.get(`/api/deals/${created.id}`)).status()).toBe(404)
})

// ---------------------------------------------------------------- focus in dialogs

test('focus stays inside the side panel and the dialogs, and goes back when they close', async ({
  page,
  request,
}) => {
  const name = unique('Trap deal ')
  await apiCreate(request, 'deals', { name, value: 500, stage: 'new' })
  await page.goto('/deals')
  await settled(page)

  // The side panel: Esc closes it; Cancel closes it.
  const newDeal = page.getByRole('banner').getByRole('button', { name: 'New deal' })
  await tabTo(page, newDeal)
  await page.keyboard.press('Enter')
  const panel = page.getByRole('dialog', { name: 'New deal' })
  await expectTrapped(page, panel, 24)
  await page.keyboard.press('Escape')
  await expect(panel).toHaveCount(0)
  await expect(newDeal).toBeFocused()

  await page.keyboard.press('Enter')
  await tabTo(page, panel.getByRole('button', { name: 'Cancel' }))
  await page.keyboard.press('Enter')
  await expect(panel).toHaveCount(0)
  await expect(newDeal).toBeFocused()

  // Discard changes? sits on top of the panel and keeps focus too.
  await page.keyboard.press('Enter')
  await page.keyboard.type('Something')
  await page.keyboard.press('Escape')
  const discard = page.getByRole('alertdialog', { name: 'Discard changes?' })
  await expect(discard.getByRole('button', { name: 'Keep editing' })).toBeFocused()
  await expectTrapped(page, discard, 5)
  await page.keyboard.press('Escape')
  await expect(discard).toHaveCount(0)
  await expect(panel.getByLabel(/^Name/)).toBeFocused()
  await page.keyboard.press('Escape')
  await tabTo(page, discard.getByRole('button', { name: 'Discard' }))
  await page.keyboard.press('Enter')
  await expect(panel).toHaveCount(0)
  await expect(newDeal).toBeFocused()

  // The delete dialog, opened from a row.
  await tabTo(page, page.getByRole('searchbox', { name: 'Search deals' }))
  await page.keyboard.type(name)
  const remove = page.getByRole('button', { name: `Delete ${name}` })
  await tabTo(page, remove)
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('alertdialog', { name: `Delete ${name}?` })
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused()
  await expect(dialog.getByRole('button', { name: 'Delete' })).toBeEnabled()
  await expectTrapped(page, dialog, 6)
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(remove).toBeFocused()
})

// ---------------------------------------------------------------- focus is visible

test('focus is visible on everything Tab reaches, on every screen', async ({ page, request }) => {
  const deals = await apiGet<
    (Row & { organization_id: number | null; contact_id: number | null })[]
  >(request, '/api/deals')
  const deal = deals.find((d) => d.organization_id && d.contact_id)!
  const screens = [
    '/',
    '/pipeline',
    '/deals',
    '/contacts',
    '/organizations',
    `/deals/${deal.id}`,
    `/contacts/${deal.contact_id}`,
    `/organizations/${deal.organization_id}`,
  ]
  for (const path of screens) {
    await page.goto(path)
    await settled(page)
    // The top bar, then up to 40 stops into the page, or to its end.
    for (let i = 0; i < 48; i++) {
      await page.keyboard.press('Tab')
      const ring = await missingRing(page)
      if (ring === NOTHING && i > 8) break
      expect(ring, `focus is visible on ${path} after ${i + 1} presses`).toBeNull()
    }
  }

  // Pipeline cards are reached with Tab and opened with Enter (R-PIPE-10).
  await page.goto('/pipeline')
  await settled(page)
  const card = page.locator('[data-deal-id]').first().getByRole('link')
  await tabTo(page, card)
  const href = await card.getAttribute('href')
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(href!)
})
