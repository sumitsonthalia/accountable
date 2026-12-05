/** F-SHELL: the app shell in main.tsx (routes, top bar, quick-find), mounted on a stubbed API. */

import { act, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Contact, Deal, Meta, OrganizationRow } from './api'

// main.tsx mounts itself on import; keep hold of each root so a test can unmount it after.
const mounted = vi.hoisted(() => [] as Root[])
vi.mock('react-dom/client', async (importOriginal) => {
  const real = await importOriginal<typeof import('react-dom/client')>()
  return {
    ...real,
    createRoot: (...args: Parameters<typeof real.createRoot>) => {
      const root = real.createRoot(...args)
      mounted.push(root)
      return root
    },
  }
})

// ---------------------------------------------------------------- the stubbed API

const meta: Meta = {
  today: '2026-12-05',
  stages: (['new', 'qualified', 'proposal', 'negotiation', 'won', 'lost'] as const).map(
    (key, i) => ({
      key,
      name: key[0].toUpperCase() + key.slice(1),
      probability: [10, 25, 50, 75, 100, 0][i],
      open: i < 4,
      fill: '#000',
      ink: '#000',
      tint: '#fff',
    }),
  ),
  statuses: [
    { key: 'lead', name: 'Lead' },
    { key: 'qualified', name: 'Qualified' },
    { key: 'customer', name: 'Customer' },
  ],
  kinds: [
    { key: 'note', name: 'Note' },
    { key: 'call', name: 'Call' },
    { key: 'email', name: 'Email' },
  ],
}

const organizations: OrganizationRow[] = [
  {
    id: 1,
    name: 'Acme',
    website: null,
    industry: 'Retail',
    notes: null,
    contact_count: 1,
    open_deal_count: 1,
    open_value: 5000,
  },
]

const contacts: Contact[] = [
  {
    id: 2,
    name: 'Ada Lovelace',
    email: null,
    phone: null,
    job_title: null,
    organization_id: 1,
    organization_name: 'Acme',
    status: 'lead',
  },
]

const deals: Deal[] = [
  {
    id: 3,
    name: 'Acme renewal',
    organization_id: 1,
    organization_name: 'Acme',
    contact_id: 2,
    contact_name: 'Ada Lovelace',
    stage: 'new',
    value: 5000,
    probability: 10,
    close_date: null,
    position: 1,
    furthest_stage: 'new',
    is_late: false,
    expected_revenue: 500,
  },
]

const routes: Record<string, unknown> = {
  '/meta': meta,
  '/organizations': organizations,
  '/contacts': contacts,
  '/deals': deals,
  '/deals/3': deals[0],
  '/deals/3/timeline': { items: [], total: 0 },
}

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status })

/**
 * Answers from `routes`; anything else is a 404. `down` makes every request fail, and `gate`
 * holds every answer back until it resolves.
 */
let down = false
let gate: Promise<void> = Promise.resolve()
const fetchMock = vi.fn(async (input: string) => {
  await gate
  if (down) throw new TypeError('Failed to fetch')
  const path = input.replace(/^\/api/, '').split('?')[0]
  return path in routes ? json(routes[path]) : json({ detail: 'Not found' }, 404)
})

beforeEach(() => {
  down = false
  gate = Promise.resolve()
  fetchMock.mockClear()
  vi.stubGlobal('fetch', fetchMock)
  vi.stubGlobal('scrollTo', vi.fn())
})

afterEach(() => {
  localStorage.clear()
  delete document.documentElement.dataset.theme
  vi.unstubAllGlobals()
  act(() => {
    for (const root of mounted.splice(0)) root.unmount()
  })
  document.body.innerHTML = ''
})

/** Mounts the real entry point at `url`, as the browser would. */
async function start(url: string) {
  window.history.replaceState(null, '', url)
  const root = document.createElement('div')
  root.id = 'root'
  document.body.appendChild(root)
  vi.resetModules()
  await import('./main')
}

const tab = (name: string) =>
  within(screen.getByRole('navigation', { name: 'Sections' })).getByRole('link', { name })

// ---------------------------------------------------------------- tests

describe('the app shell', () => {
  it('shows a loading skeleton until the stages arrive, then the page', async () => {
    let open = () => {}
    gate = new Promise((resolve) => (open = resolve))
    await start('/organizations')
    expect(await screen.findByLabelText('Loading')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'New deal' })).toBeDisabled()
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
    open()
    expect(await screen.findByRole('heading', { name: 'Organizations' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'New deal' })).toBeEnabled()
    expect(tab('Organizations')).toHaveClass('tab-on')
    expect(tab('Dashboard')).not.toHaveClass('tab-on')
  })

  it('moves between sections with the tabs', async () => {
    await start('/organizations')
    await screen.findByRole('heading', { name: 'Organizations' })
    await userEvent.click(tab('Deals'))
    expect(await screen.findByRole('heading', { name: 'Deals' })).toBeInTheDocument()
    expect(window.location.pathname).toBe('/deals')
    expect(tab('Deals')).toHaveClass('tab-on')
    expect(window.scrollTo).toHaveBeenCalledWith(0, 0)
  })

  it('opens a record page by its id', async () => {
    await start('/deals/3')
    expect(await screen.findByRole('heading', { name: 'Acme renewal' })).toBeInTheDocument()
  })

  it.each(['/nowhere', '/deals/abc', '/contacts/1x'])('says %s is not found', async (url) => {
    await start(url)
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('link', { name: 'Go to the dashboard' }))
    expect(window.location.pathname).toBe('/')
  })

  it("says the server can't be reached, and tries again on Retry", async () => {
    down = true
    await start('/organizations')
    const alert = await screen.findByRole('alert', {}, { timeout: 3000 })
    expect(within(alert).getByText("Can't reach Accountable's server")).toBeInTheDocument()
    // A dropped connection is retried once before the message shows.
    expect(fetchMock.mock.calls.filter(([url]) => url === '/api/meta')).toHaveLength(2)
    expect(screen.getByRole('button', { name: 'New deal' })).toBeDisabled()
    down = false
    await userEvent.click(within(alert).getByRole('button', { name: 'Retry' }))
    expect(await screen.findByRole('heading', { name: 'Organizations' })).toBeInTheDocument()
  })

  it("doesn't retry a refused request", async () => {
    const saved = routes['/meta']
    delete routes['/meta']
    try {
      await start('/organizations')
      await screen.findByRole('alert')
      expect(fetchMock.mock.calls.filter(([url]) => url === '/api/meta')).toHaveLength(1)
    } finally {
      routes['/meta'] = saved
    }
  })

  it('opens the new deal form from the top bar', async () => {
    await start('/organizations')
    await screen.findByRole('heading', { name: 'Organizations' })
    await userEvent.click(screen.getByRole('button', { name: 'New deal' }))
    expect(await screen.findByRole('dialog', { name: 'New deal' })).toBeInTheDocument()
  })
})

describe('quick-find', () => {
  const box = () => screen.getByRole('combobox', { name: 'Find an organization, contact or deal' })

  it('finds deals, contacts and organizations by name and opens the one picked', async () => {
    await start('/organizations')
    await screen.findByRole('heading', { name: 'Organizations' })
    expect(box()).toHaveAttribute('aria-expanded', 'false')
    await userEvent.type(box(), 'acme')
    const list = await screen.findByRole('listbox')
    await within(list).findByText('Acme renewal')
    expect(box()).toHaveAttribute('aria-expanded', 'true')
    expect(within(list).getByText('Deals')).toBeInTheDocument()
    expect(within(list).getByText('Organizations')).toBeInTheDocument()
    expect(within(list).queryByText('Contacts')).not.toBeInTheDocument()
    expect(within(list).getByText('Retail')).toBeInTheDocument()

    await userEvent.click(within(list).getByText('Acme renewal'))
    expect(window.location.pathname).toBe('/deals/3')
    expect(await screen.findByRole('heading', { name: 'Acme renewal' })).toBeInTheDocument()
    expect(box()).toHaveValue('')
    expect(box()).not.toHaveFocus()
  })

  it('matches contacts too, and says when nothing matches', async () => {
    await start('/organizations')
    await screen.findByRole('heading', { name: 'Organizations' })
    await userEvent.type(box(), 'lovelace')
    const list = await screen.findByRole('listbox')
    expect(await within(list).findByText('Ada Lovelace')).toBeInTheDocument()
    expect(within(list).getByText('Contacts')).toBeInTheDocument()
    await userEvent.clear(box())
    await userEvent.type(box(), 'zzz')
    expect(await within(list).findByText('Nothing called "zzz"')).toBeInTheDocument()
  })

  it('"/" puts the cursor in the search box, except while typing in a field', async () => {
    await start('/organizations')
    await screen.findByRole('heading', { name: 'Organizations' })
    await userEvent.keyboard('/')
    expect(box()).toHaveFocus()
    expect(box()).toHaveValue('')

    await userEvent.type(box(), 'ac')
    await userEvent.keyboard('{Escape}')
    expect(box()).toHaveValue('')
    expect(box()).not.toHaveFocus()

    await userEvent.keyboard('{Control>}/{/Control}')
    expect(box()).not.toHaveFocus()

    await userEvent.click(screen.getByRole('button', { name: 'New deal' }))
    const dialog = await screen.findByRole('dialog', { name: 'New deal' })
    const field = within(dialog).getAllByRole('textbox')[0]
    await userEvent.click(field)
    await userEvent.keyboard('/')
    expect(field).toHaveFocus()
    expect(field).toHaveValue('/')
    // The open dialog hides the rest of the page from assistive tech.
    expect(
      screen.getByRole('combobox', { name: 'Find an organization, contact or deal', hidden: true }),
    ).not.toHaveFocus()
  })
})

describe('the dark mode toggle', () => {
  const html = document.documentElement
  const toggle = (name: string) => screen.getByRole('button', { name })

  it('sits in the top bar between quick-find and "New deal", and starts light', async () => {
    await start('/organizations')
    await screen.findByRole('heading', { name: 'Organizations' })
    const bar = screen.getByRole('banner')
    const buttons = within(bar).getAllByRole('button')
    const find = within(bar).getByRole('combobox', {
      name: 'Find an organization, contact or deal',
    })
    const button = within(bar).getByRole('button', { name: 'Switch to dark mode' })
    expect(find.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(buttons.indexOf(button)).toBe(
      buttons.indexOf(within(bar).getByRole('button', { name: 'New deal' })) - 1,
    )
    expect(html).not.toHaveAttribute('data-theme', 'dark')
  })

  it('switches the whole app to dark and back with a click, showing a sun then a moon', async () => {
    await start('/organizations')
    await screen.findByRole('heading', { name: 'Organizations' })
    expect(toggle('Switch to dark mode').querySelector('.lucide-moon')).toBeInTheDocument()
    const requests = fetchMock.mock.calls.length

    await userEvent.click(toggle('Switch to dark mode'))
    expect(html).toHaveAttribute('data-theme', 'dark')
    expect(localStorage.getItem('accountable-theme')).toBe('dark')
    expect(toggle('Switch to light mode').querySelector('.lucide-sun')).toBeInTheDocument()
    // Nothing reloaded and no data changed: the same page, and no request at all.
    expect(screen.getByRole('heading', { name: 'Organizations' })).toBeInTheDocument()
    expect(fetchMock.mock.calls.length).toBe(requests)

    await userEvent.click(toggle('Switch to light mode'))
    expect(html).toHaveAttribute('data-theme', 'light')
    expect(localStorage.getItem('accountable-theme')).toBe('light')
    expect(toggle('Switch to dark mode')).toBeInTheDocument()
  })

  it('switches with Enter and with Space', async () => {
    await start('/organizations')
    await screen.findByRole('heading', { name: 'Organizations' })
    act(() => toggle('Switch to dark mode').focus())
    await userEvent.keyboard('{Enter}')
    expect(html).toHaveAttribute('data-theme', 'dark')
    expect(toggle('Switch to light mode')).toHaveFocus()
    await userEvent.keyboard(' ')
    expect(html).toHaveAttribute('data-theme', 'light')
    expect(toggle('Switch to dark mode')).toHaveFocus()
  })

  it('has a tooltip with the same words as its name', async () => {
    await start('/organizations')
    await screen.findByRole('heading', { name: 'Organizations' })
    await userEvent.hover(toggle('Switch to dark mode'))
    expect(await screen.findByRole('tooltip')).toHaveTextContent('Switch to dark mode')
  })

  it('starts dark when dark was chosen before', async () => {
    localStorage.setItem('accountable-theme', 'dark')
    await start('/organizations')
    await screen.findByRole('heading', { name: 'Organizations' })
    expect(html).toHaveAttribute('data-theme', 'dark')
    expect(toggle('Switch to light mode')).toBeInTheDocument()
  })

  it('keeps an open form, and what was typed in it, when the mode changes', async () => {
    await start('/organizations')
    await screen.findByRole('heading', { name: 'Organizations' })
    await userEvent.click(screen.getByRole('button', { name: 'New deal' }))
    const dialog = await screen.findByRole('dialog', { name: 'New deal' })
    const name = within(dialog).getAllByRole('textbox')[0]
    await userEvent.type(name, 'Typed before the switch')
    // The open panel covers the toggle (and hides it from screen readers), so switch the way
    // its click does.
    act(() => screen.getByRole('button', { name: 'Switch to dark mode', hidden: true }).click())
    expect(html).toHaveAttribute('data-theme', 'dark')
    expect(screen.getByRole('dialog', { name: 'New deal' })).toBe(dialog)
    expect(name).toHaveValue('Typed before the switch')
    expect(name).toBeInTheDocument()
  })
})
