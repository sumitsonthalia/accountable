/** F-SHELL: the app shell in main.tsx (sign-in gate, routes, top bar), mounted on a stubbed API. */

import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Contact, Deal, Meta, OrganizationRow } from './api'
import { SESSION_KEY } from './auth'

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

const SUPABASE = 'https://project.supabase.test'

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
  '/config': { supabase_url: SUPABASE, supabase_publishable_key: 'pk' },
  '/search': {
    organizations: [{ id: 1, name: 'Acme', industry: 'Retail' }],
    contacts: [],
    deals: [{ id: 3, name: 'Acme renewal', organization_name: 'Acme', stage: 'new' }],
  },
  '/meta': meta,
  '/organizations': organizations,
  '/contacts': contacts,
  '/deals': deals,
  '/deals/3': deals[0],
  '/deals/3/timeline': { items: [], total: 0 },
}

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status })

/** Supabase's sign-in: the password "right" works. */
function supabase(path: string, init?: RequestInit): Response {
  if (path.includes('grant_type=password')) {
    const { password } = JSON.parse(String(init?.body)) as { password: string }
    return password === 'right'
      ? json({
          access_token: 'fresh',
          refresh_token: 'r',
          expires_at: 4_102_444_800,
          user: { id: 'u1', email: 'sam@acme.com', user_metadata: {} },
        })
      : json({ error_code: 'invalid_credentials' }, 400)
  }
  return new Response(null, { status: 204 })
}

/**
 * Answers from `routes`; anything else is a 404. `down` makes every request fail, and `gate`
 * holds every answer back until it resolves.
 */
let down = false
let gate: Promise<void> = Promise.resolve()
const fetchMock = vi.fn(async (input: string, init?: RequestInit) => {
  await gate
  if (down) throw new TypeError('Failed to fetch')
  if (input.startsWith(SUPABASE)) return supabase(input, init)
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
    // A dropped connection is retried after a second; skip the wait, so the test stays quick.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    await start('/organizations')
    await act(() => vi.advanceTimersByTimeAsync(1_500))
    vi.useRealTimers()
    const alert = await screen.findByRole('alert')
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

describe('the top bar', () => {
  it('has the search box, "New deal" and the initials button, in that order, and no toggle', async () => {
    await start('/organizations')
    await screen.findByRole('heading', { name: 'Organizations' })
    const bar = screen.getByRole('banner')
    const search = within(bar).getByRole('combobox', {
      name: 'Search organizations, contacts and deals',
    })
    const add = within(bar).getByRole('button', { name: 'New deal' })
    const menu = within(bar).getByRole('button', { name: 'Account menu, Dana Lee' })
    expect(menu).toHaveTextContent('DL')
    expect(search.compareDocumentPosition(add) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(add.compareDocumentPosition(menu) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(within(bar).queryByRole('button', { name: /Switch to/ })).not.toBeInTheDocument()
  })

  it('searches in the backend and opens the record picked', async () => {
    await start('/organizations')
    await screen.findByRole('heading', { name: 'Organizations' })
    await userEvent.type(
      screen.getByRole('combobox', { name: 'Search organizations, contacts and deals' }),
      'acme',
    )
    await waitFor(() =>
      expect(fetchMock.mock.calls.map(([url]) => url)).toContain('/api/search?q=acme'),
    )
    const list = await screen.findByRole('listbox')
    await userEvent.click(await within(list).findByText('Acme renewal'))
    expect(window.location.pathname).toBe('/deals/3')
  })

  it('starts dark when dark was chosen before', async () => {
    localStorage.setItem('accountable-theme', 'dark')
    await start('/organizations')
    await screen.findByRole('heading', { name: 'Organizations' })
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark')
  })
})

describe('signing in and out (R-AUTH-2, R-AUTH-6)', () => {
  const signOutFirst = () => localStorage.removeItem(SESSION_KEY)

  it.each(['/', '/deals', '/deals/3', '/organizations/1', '/nowhere'])(
    'shows the sign-in screen at %s while signed out, and asks for no data',
    async (url) => {
      signOutFirst()
      await start(url)
      expect(await screen.findByRole('heading', { name: 'Sign in to Accountable' })).toBeVisible()
      expect(screen.queryByRole('banner')).not.toBeInTheDocument()
      expect(screen.queryByRole('navigation', { name: 'Sections' })).not.toBeInTheDocument()
      expect(fetchMock).not.toHaveBeenCalled()
      expect(window.location.pathname).toBe(url)
    },
  )

  it('opens the page that was asked for after signing in', async () => {
    signOutFirst()
    await start('/deals/3')
    await userEvent.type(await screen.findByLabelText('Email'), 'sam@acme.com')
    await userEvent.type(screen.getByLabelText('Password'), 'right')
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByRole('heading', { name: 'Acme renewal' })).toBeInTheDocument()
    expect(window.location.pathname).toBe('/deals/3')
    expect(screen.getByRole('button', { name: 'Account menu, sam@acme.com' })).toHaveTextContent(
      'S',
    )
  })

  it('says when the password is wrong, and stays on the sign-in screen', async () => {
    signOutFirst()
    await start('/')
    await userEvent.type(await screen.findByLabelText('Email'), 'sam@acme.com')
    await userEvent.type(screen.getByLabelText('Password'), 'wrong')
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByText('Email or password is wrong')).toBeInTheDocument()
    expect(screen.getByLabelText('Email')).toHaveValue('sam@acme.com')
  })

  it('signs out from the menu, forgetting the data it loaded', async () => {
    await start('/organizations')
    await screen.findByRole('heading', { name: 'Organizations' })
    await userEvent.click(screen.getByRole('button', { name: 'Account menu, Dana Lee' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Sign out' }))
    expect(await screen.findByRole('heading', { name: 'Sign in to Accountable' })).toBeVisible()
    expect(localStorage.getItem(SESSION_KEY)).toBeNull()
    expect(fetchMock.mock.calls.some(([url]) => url === `${SUPABASE}/auth/v1/logout`)).toBe(true)

    // Signing in again loads the data afresh: nothing was kept.
    const before = fetchMock.mock.calls.filter(([url]) => url === '/api/organizations').length
    await userEvent.type(screen.getByLabelText('Email'), 'sam@acme.com')
    await userEvent.type(screen.getByLabelText('Password'), 'right')
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    await screen.findByRole('heading', { name: 'Organizations' })
    expect(fetchMock.mock.calls.filter(([url]) => url === '/api/organizations').length).toBe(
      before + 1,
    )
  })

  it('signs out when another tab does', async () => {
    await start('/organizations')
    await screen.findByRole('heading', { name: 'Organizations' })
    localStorage.removeItem(SESSION_KEY)
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: SESSION_KEY, newValue: null }))
    })
    expect(await screen.findByRole('heading', { name: 'Sign in to Accountable' })).toBeVisible()
  })
})
