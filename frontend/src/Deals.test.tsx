/** The deals table, the deal list on record pages, and the deal page with its stage control. */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Tooltip } from 'radix-ui'
import type { ReactNode } from 'react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { keys, type Contact, type Deal, type Meta, type OrganizationRow } from './api'
import { DealList, DealPage, DealsPage } from './Deals'
import { Toasts } from './ui'

const TODAY = '2026-12-05'

const meta: Meta = {
  today: TODAY,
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

function deal(overrides: Partial<Deal> & Pick<Deal, 'id' | 'name'>): Deal {
  return {
    organization_id: null,
    organization_name: null,
    contact_id: null,
    contact_name: null,
    stage: 'new',
    value: 1000,
    probability: 10,
    close_date: null,
    position: 0,
    furthest_stage: 'new',
    is_late: false,
    expected_revenue: 100,
    ...overrides,
  }
}

const acme = deal({
  id: 1,
  name: 'Acme renewal',
  created_by: { id: 'u1', name: 'Dana Lee', email: 'dana@acme.com' },
  organization_id: 1,
  organization_name: 'Acme',
  contact_id: 10,
  contact_name: 'Ana Lima',
  stage: 'proposal',
  value: 50000,
  probability: 50,
  close_date: '2026-12-01',
  is_late: true,
})
const beta = deal({ id: 2, name: 'Beta pilot', value: 1000, probability: 10 })
const gamma = deal({
  id: 3,
  name: 'Gamma rollout',
  organization_id: 2,
  organization_name: 'Beta Labs',
  contact_id: 11,
  contact_name: 'Bo Chen',
  stage: 'won',
  value: 20000,
  probability: 100,
  close_date: '2026-11-20',
})
const delta = deal({
  id: 4,
  name: 'Delta trial',
  stage: 'lost',
  value: 300,
  probability: 0,
  close_date: '2025-06-01',
})
const deals = [acme, beta, gamma, delta]

const organizations: OrganizationRow[] = [
  {
    id: 1,
    name: 'Acme',
    website: 'https://acme.example.com',
    industry: 'Retail',
    notes: null,
    contact_count: 1,
    open_deal_count: 1,
    open_value: 50000,
  },
  {
    id: 2,
    name: 'Beta Labs',
    website: null,
    industry: null,
    notes: null,
    contact_count: 1,
    open_deal_count: 3,
    open_value: 7500,
  },
]

const contacts: Contact[] = [
  {
    id: 10,
    name: 'Ana Lima',
    email: 'ana@acme.example.com',
    phone: '+1 555 0100',
    job_title: 'Buyer',
    organization_id: 1,
    organization_name: 'Acme',
    status: 'customer',
  },
  {
    id: 11,
    name: 'Bo Chen',
    email: null,
    phone: null,
    job_title: null,
    organization_id: 2,
    organization_name: 'Beta Labs',
    status: 'lead',
  },
]

type Answer = { status: number; body: unknown } | 'pending'
type Routes_ = Record<string, Answer | ((body: unknown) => Answer)>

/** What a reload after a save asks for, unless a test says otherwise. */
const standing: Routes_ = {
  'GET /contacts': { status: 200, body: contacts },
  'GET /organizations': { status: 200, body: organizations },
}

/**
 * Answers fetches by "METHOD /path" (without /api), recording each call. Anything unlisted gets
 * an empty timeline-shaped 200, which is all the other panels on these pages ask for.
 */
function serve(routes: Routes_) {
  const calls: { method: string; path: string; body: unknown }[] = []
  const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const path = String(input).replace(/^\/api/, '')
    const method = init?.method ?? 'GET'
    const body = init?.body ? JSON.parse(String(init.body)) : undefined
    calls.push({ method, path, body })
    const route = { ...standing, ...routes }[`${method} ${path}`]
    const answer = typeof route === 'function' ? route(body) : route
    if (answer === 'pending') return new Promise<Response>(() => {})
    const { status, body: out } = answer ?? { status: 200, body: { items: [], total: 0 } }
    return new Response(JSON.stringify(out), { status })
  })
  return { spy, calls }
}

afterEach(() => vi.restoreAllMocks())

function Where() {
  const location = useLocation()
  return <output aria-label="Location">{location.pathname + location.search}</output>
}

function renderAt(
  path: string,
  ui: ReactNode,
  seed: (client: QueryClient) => void = () => {},
  routePath = '/deals',
) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  })
  client.setQueryData(keys.meta, meta)
  client.setQueryData(keys.organizations, organizations)
  client.setQueryData(keys.contacts, contacts)
  seed(client)
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Tooltip.Provider>
          <Toasts>
            <Routes>
              <Route path={routePath} element={ui} />
              {routePath !== '/deals' && <Route path="/deals" element={<p>The deals table</p>} />}
            </Routes>
            <Where />
          </Toasts>
        </Tooltip.Provider>
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return client
}

const location = () => screen.getByRole('status', { name: 'Location' })

/** The deal names in the table, top to bottom. */
const names = () =>
  screen
    .getAllByRole('row')
    .slice(1)
    .map((row) => within(row).getAllByRole('cell')[0].textContent)

const chip = (name: RegExp) =>
  within(screen.getByRole('group', { name: 'Stage' })).getByRole('button', { name })

// ---------------------------------------------------------------- the table

describe('deals table', () => {
  const withDeals = (list: Deal[]) => (client: QueryClient) => client.setQueryData(keys.deals, list)

  it('lists every deal, soonest close date first, with no date last', () => {
    serve({})
    renderAt('/deals', <DealsPage />, withDeals(deals))
    expect(screen.getByRole('heading', { name: 'Deals' })).toBeInTheDocument()
    expect(names()).toEqual(['Delta trial', 'Gamma rollout', 'Acme renewal', 'Beta pilot'])

    const row = screen.getByRole('row', { name: /Acme renewal/ })
    expect(row).toHaveClass('row-late')
    const cells = within(row).getAllByRole('cell')
    expect(within(cells[0]).getByRole('link', { name: 'Acme renewal' })).toHaveAttribute(
      'href',
      '/deals/1',
    )
    expect(cells[1]).toHaveTextContent('Proposal')
    expect(within(cells[2]).getByRole('link', { name: 'Acme' })).toHaveAttribute(
      'href',
      '/organizations/1',
    )
    expect(within(cells[3]).getByRole('link', { name: 'Ana Lima' })).toHaveAttribute(
      'href',
      '/contacts/10',
    )
    expect(cells[4]).toHaveTextContent('$50,000')
    expect(cells[5]).toHaveTextContent('50%')
    expect(cells[6]).toHaveTextContent('1 Dec')
    expect(within(cells[6]).getByText('Late')).toBeInTheDocument()

    // A deal with no organization, contact or date leaves those cells blank.
    const bare = within(screen.getByRole('row', { name: /Beta pilot/ })).getAllByRole('cell')
    expect(bare[2]).toBeEmptyDOMElement()
    expect(bare[3]).toBeEmptyDOMElement()
    expect(bare[6]).toBeEmptyDOMElement()
    expect(screen.getByRole('row', { name: /Beta pilot/ })).not.toHaveClass('row-late')

    // A date in another year shows its year.
    expect(screen.getByRole('row', { name: /Delta trial/ })).toHaveTextContent('1 Jun 2025')
    expect(screen.getByText('Showing 1–4 of 4')).toBeInTheDocument()
  })

  it('sorts by each column', async () => {
    const user = userEvent.setup()
    serve({})
    renderAt('/deals', <DealsPage />, withDeals(deals))
    const sortBy = (name: string) => user.click(screen.getByRole('button', { name }))

    await sortBy('Name')
    expect(names()).toEqual(['Acme renewal', 'Beta pilot', 'Delta trial', 'Gamma rollout'])
    await sortBy('Stage')
    expect(names()).toEqual(['Beta pilot', 'Acme renewal', 'Gamma rollout', 'Delta trial'])
    await sortBy('Organization')
    expect(names().slice(0, 2)).toEqual(['Acme renewal', 'Gamma rollout'])
    await sortBy('Main contact')
    expect(names().slice(0, 2)).toEqual(['Acme renewal', 'Gamma rollout'])
    await sortBy('Value')
    expect(names()).toEqual(['Delta trial', 'Beta pilot', 'Gamma rollout', 'Acme renewal'])
    await sortBy('Probability')
    expect(names()).toEqual(['Delta trial', 'Beta pilot', 'Acme renewal', 'Gamma rollout'])
  })

  it('filters by stage, with counts, and keeps the filter in the URL', async () => {
    const user = userEvent.setup()
    serve({})
    renderAt('/deals', <DealsPage />, withDeals(deals))

    expect(chip(/^All/)).toHaveTextContent('All4')
    expect(chip(/^Open/)).toHaveTextContent('Open2')
    expect(chip(/^Late/)).toHaveTextContent('Late1')
    expect(chip(/^New/)).toHaveTextContent('New1')
    expect(chip(/^Qualified/)).toHaveTextContent('Qualified0')
    expect(chip(/^Won/)).toHaveTextContent('Won1')
    expect(chip(/^All/)).toHaveAttribute('aria-pressed', 'true')

    await user.click(chip(/^Open/))
    expect(names()).toEqual(['Acme renewal', 'Beta pilot'])
    expect(location()).toHaveTextContent('/deals?stage=open')

    await user.click(chip(/^Late/))
    expect(names()).toEqual(['Acme renewal'])

    await user.click(chip(/^Won/))
    expect(names()).toEqual(['Gamma rollout'])
    expect(location()).toHaveTextContent('/deals?stage=won')

    await user.click(chip(/^Qualified/))
    expect(screen.getByText('No qualified deals.')).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()

    await user.click(chip(/^All/))
    expect(location()).toHaveTextContent(/^\/deals$/)
    expect(names()).toHaveLength(4)
  })

  it('starts on the filter in the URL', () => {
    serve({})
    renderAt('/deals?stage=late', <DealsPage />, withDeals(deals))
    expect(chip(/^Late/)).toHaveAttribute('aria-pressed', 'true')
    expect(names()).toEqual(['Acme renewal'])
  })

  it('names the filter when a search finds nothing', async () => {
    const user = userEvent.setup()
    serve({})
    renderAt('/deals?stage=open', <DealsPage />, withDeals(deals))
    await user.type(screen.getByRole('searchbox', { name: 'Search deals' }), 'zzz')
    expect(screen.getByText('No open deals match "zzz"')).toBeInTheDocument()

    await user.click(chip(/^Proposal/))
    expect(screen.getByText('No proposal deals match "zzz"')).toBeInTheDocument()

    await user.click(chip(/^All/))
    expect(screen.getByText('No deals match "zzz"')).toBeInTheDocument()

    // The search covers the organization and contact names too.
    await user.clear(screen.getByRole('searchbox', { name: 'Search deals' }))
    await user.type(screen.getByRole('searchbox', { name: 'Search deals' }), 'bo chen')
    expect(names()).toEqual(['Gamma rollout'])
  })

  it('says what to do when there are no deals, or none open or late', async () => {
    const user = userEvent.setup()
    serve({})
    renderAt('/deals', <DealsPage />, withDeals([]))
    expect(screen.getByText('No deals yet. Add the first with "New deal".')).toBeInTheDocument()
    await user.click(chip(/^Open/))
    expect(screen.getByText('No open deals.')).toBeInTheDocument()
    await user.click(chip(/^Late/))
    expect(screen.getByText('No late deals. Every open deal is on time.')).toBeInTheDocument()
  })

  it('shows a placeholder while loading, then the deals', async () => {
    serve({ 'GET /deals': { status: 200, body: [beta] } })
    renderAt('/deals', <DealsPage />)
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    expect(await screen.findByRole('link', { name: 'Beta pilot' })).toBeInTheDocument()
  })

  it('shows the error with a Retry when the deals do not load', async () => {
    const user = userEvent.setup()
    let fail = true
    const { calls } = serve({
      'GET /deals': () =>
        fail ? { status: 400, body: { detail: 'Bad filter' } } : { status: 200, body: [acme] },
    })
    renderAt('/deals', <DealsPage />)
    expect(await screen.findByRole('heading', { name: "This page didn't load" })).toBeVisible()
    expect(screen.getByText('Bad filter')).toBeInTheDocument()

    fail = false
    await user.click(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByRole('link', { name: 'Acme renewal' })).toBeInTheDocument()
    expect(calls.filter((c) => c.path === '/deals')).toHaveLength(2)
  })

  it('opens the new deal form, and the edit form for a row', async () => {
    const user = userEvent.setup()
    serve({})
    renderAt('/deals', <DealsPage />, withDeals(deals))

    await user.click(screen.getByRole('button', { name: 'New deal' }))
    const adding = screen.getByRole('dialog', { name: 'New deal' })
    expect(within(adding).getByLabelText(/^Stage/)).toHaveTextContent('New')
    await user.click(within(adding).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Edit Acme renewal' }))
    const editing = screen.getByRole('dialog', { name: 'Edit deal' })
    expect(within(editing).getByLabelText(/^Name/)).toHaveValue('Acme renewal')
    await user.click(within(editing).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('asks before deleting a row, and deletes it on Delete', async () => {
    const user = userEvent.setup()
    const { calls } = serve({
      'GET /deals/2/delete-impact': { status: 200, body: { name: 'Beta pilot' } },
      'DELETE /deals/2': { status: 200, body: null },
      'GET /deals': { status: 200, body: [acme, gamma, delta] },
    })
    renderAt('/deals', <DealsPage />, withDeals(deals))

    await user.click(screen.getByRole('button', { name: 'Delete Beta pilot' }))
    const dialog = await screen.findByRole('alertdialog', { name: 'Delete Beta pilot?' })
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false)

    await user.click(screen.getByRole('button', { name: 'Delete Beta pilot' }))
    const again = await screen.findByRole('alertdialog', { name: 'Delete Beta pilot?' })
    await user.click(within(again).getByRole('button', { name: 'Delete' }))
    expect(await screen.findByText('Deal deleted')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    await waitFor(() =>
      expect(screen.queryByRole('link', { name: 'Beta pilot' })).not.toBeInTheDocument(),
    )
    expect(calls).toContainEqual({ method: 'DELETE', path: '/deals/2', body: undefined })
  })
})

// ---------------------------------------------------------------- the list on record pages

describe('deal list', () => {
  it('says so when there are no deals', () => {
    renderAt('/deals', <DealList deals={[]} today={TODAY} empty="No deals for Acme." />)
    expect(screen.getByText('No deals for Acme.')).toBeInTheDocument()
    expect(screen.queryAllByRole('listitem')).toHaveLength(0)
  })

  it('shows each deal with its value, stage and when it closes or closed', () => {
    renderAt('/deals', <DealList deals={[acme, beta, gamma]} today={TODAY} empty="None" />)
    const items = screen.getAllByRole('listitem')
    expect(items).toHaveLength(3)

    const [late, undated, won] = items
    expect(within(late).getByRole('link', { name: 'Acme renewal' })).toHaveAttribute(
      'href',
      '/deals/1',
    )
    expect(within(late).getByText('Late')).toBeInTheDocument()
    expect(late).toHaveTextContent('$50,000')
    expect(late).toHaveTextContent('Proposal')
    expect(within(late).getByText(/^Closes/)).toHaveTextContent('Closes 1 Dec')
    expect(within(late).getByText(/^Closes/)).toHaveClass('text-alert')

    expect(within(undated).queryByText('Late')).not.toBeInTheDocument()
    expect(undated).not.toHaveTextContent(/Close/)

    expect(within(won).getByText(/^Closed/)).toHaveTextContent('Closed 20 Nov')
    expect(within(won).getByText(/^Closed/)).not.toHaveClass('text-alert')
  })
})

// ---------------------------------------------------------------- the deal page

describe('deal page', () => {
  const page = (id: number, routes: Routes_ = {}) => {
    const server = serve(routes)
    const client = renderAt(`/deals/${id}`, <DealPage id={id} />, () => {}, '/deals/:id')
    return { ...server, client }
  }

  it('shows a placeholder while the deal loads', () => {
    page(1, { 'GET /deals/1': 'pending' })
    expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument()
    expect(document.querySelector('.skeleton, [aria-busy="true"]')).not.toBeNull()
  })

  it('says the page is not found for a deal that is gone', async () => {
    page(9, { 'GET /deals/9': { status: 404, body: { detail: 'Not found' } } })
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument()
  })

  it('shows the error with a Retry when the deal does not load', async () => {
    const user = userEvent.setup()
    let fail = true
    page(1, {
      'GET /deals/1': () =>
        fail ? { status: 400, body: { detail: 'Bad deal' } } : { status: 200, body: acme },
    })
    expect(await screen.findByText('Bad deal')).toBeInTheDocument()
    fail = false
    await user.click(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByRole('heading', { name: 'Acme renewal' })).toBeInTheDocument()
  })

  it('shows the deal’s facts, people and stage', async () => {
    page(1, { 'GET /deals/1': { status: 200, body: acme } })
    expect(await screen.findByRole('heading', { name: 'Acme renewal' })).toBeInTheDocument()
    const head = screen.getByRole('region', { name: 'Deal' })

    const fact = (label: string) => within(head).getByText(label).nextElementSibling!
    expect(fact('Value')).toHaveTextContent('$50,000')
    expect(fact('Added by')).toHaveTextContent('Dana Lee (dana@acme.com)')
    expect(fact('Probability')).toHaveTextContent('50%')
    expect(fact('Expected revenue')).toHaveTextContent('$25,000')
    expect(fact('Close date')).toHaveTextContent('1 Dec')
    expect(within(fact('Close date') as HTMLElement).getByText('1 Dec')).toHaveClass('late-date')
    expect(within(fact('Organization') as HTMLElement).getByRole('link')).toHaveAttribute(
      'href',
      '/organizations/1',
    )
    expect(within(fact('Main contact') as HTMLElement).getByRole('link')).toHaveAttribute(
      'href',
      '/contacts/10',
    )
    expect(within(head).getByText('Late')).toBeInTheDocument()

    const stages = within(head).getByRole('group', { name: 'Stage' })
    expect(within(stages).getAllByRole('button')).toHaveLength(6)
    expect(within(stages).getByRole('button', { name: 'Proposal' })).toHaveAttribute(
      'aria-current',
      'step',
    )
    expect(within(stages).getByRole('button', { name: 'New' })).not.toHaveAttribute('aria-current')

    const contact = screen.getByRole('region', { name: 'Main contact' })
    expect(within(contact).getByRole('link', { name: 'Ana Lima' })).toHaveAttribute(
      'href',
      '/contacts/10',
    )
    expect(contact).toHaveTextContent('Customer')
    expect(contact).toHaveTextContent('Buyer')
    expect(within(contact).getByRole('link', { name: 'ana@acme.example.com' })).toHaveAttribute(
      'href',
      'mailto:ana@acme.example.com',
    )
    expect(contact).toHaveTextContent('+1 555 0100')

    const organization = screen.getByRole('region', { name: 'Organization' })
    expect(within(organization).getByRole('link', { name: 'Acme' })).toHaveAttribute(
      'href',
      '/organizations/1',
    )
    expect(organization).toHaveTextContent('Retail')
    expect(within(organization).getByRole('link', { name: /acme\.example\.com/ })).toHaveAttribute(
      'href',
      'https://acme.example.com',
    )
    expect(organization).toHaveTextContent('1 open deal · $50,000')

    expect(screen.getByRole('region', { name: 'Timeline' })).toBeInTheDocument()
  })

  it('says None for what a deal does not have', async () => {
    page(2, { 'GET /deals/2': { status: 200, body: beta } })
    const head = await screen.findByRole('region', { name: 'Deal' })
    const fact = (label: string) => within(head).getByText(label).nextElementSibling!
    expect(fact('Close date')).toHaveTextContent('None')
    expect(fact('Organization')).toHaveTextContent('None')
    expect(fact('Main contact')).toHaveTextContent('None')
    expect(within(head).queryByText('Late')).not.toBeInTheDocument()
    expect(screen.getByText('No main contact. Choose one with Edit.')).toBeInTheDocument()
    expect(screen.getByText('No organization. Choose one with Edit.')).toBeInTheDocument()
  })

  it('shows only the people details there are, and counts open deals', async () => {
    page(3, { 'GET /deals/3': { status: 200, body: gamma } })
    const contact = await screen.findByRole('region', { name: 'Main contact' })
    expect(within(contact).getByRole('link', { name: 'Bo Chen' })).toBeInTheDocument()
    expect(within(contact).queryByRole('link', { name: /@/ })).not.toBeInTheDocument()
    const organization = screen.getByRole('region', { name: 'Organization' })
    expect(within(organization).getAllByRole('link')).toHaveLength(1)
    expect(organization).toHaveTextContent('3 open deals · $7,500')
    // A won deal's date isn't late.
    const head = screen.getByRole('region', { name: 'Deal' })
    expect(within(head).getByText('20 Nov')).not.toHaveClass('late-date')
  })

  it('moves the deal when a stage is clicked, and says so', async () => {
    const user = userEvent.setup()
    const moved = { ...acme, stage: 'negotiation' as const, probability: 75 }
    let resolve: (r: Response) => void = () => {}
    const { spy, calls } = page(1, { 'GET /deals/1': { status: 200, body: acme } })
    const original = spy.getMockImplementation()!
    spy.mockImplementation((input, init) =>
      String(input).endsWith('/move')
        ? new Promise<Response>((r) => {
            resolve = r
            calls.push({
              method: 'POST',
              path: '/deals/1/move',
              body: JSON.parse(String(init!.body)),
            })
          })
        : original(input, init),
    )
    const stages = await screen.findByRole('group', { name: 'Stage' })

    // Clicking the current stage does nothing.
    await user.click(within(stages).getByRole('button', { name: 'Proposal' }))
    expect(calls.some((c) => c.path === '/deals/1/move')).toBe(false)

    await user.click(within(stages).getByRole('button', { name: 'Negotiation' }))
    // The control shows the new stage at once, and ignores clicks while it saves.
    expect(within(stages).getByRole('button', { name: 'Negotiation' })).toHaveAttribute(
      'aria-current',
      'step',
    )
    await user.click(within(stages).getByRole('button', { name: 'Won' }))
    expect(calls.filter((c) => c.path === '/deals/1/move')).toEqual([
      {
        method: 'POST',
        path: '/deals/1/move',
        body: { stage: 'negotiation', before_id: null, after_id: null },
      },
    ])

    spy.mockImplementation((input, init) =>
      String(input) === '/api/deals/1'
        ? Promise.resolve(new Response(JSON.stringify(moved), { status: 200 }))
        : original(input, init),
    )
    resolve(new Response(JSON.stringify(moved), { status: 200 }))
    expect(await screen.findByText('Acme renewal moved to Negotiation')).toBeInTheDocument()
    expect(screen.queryByText('Close date set to today')).not.toBeInTheDocument()
    const head = screen.getByRole('region', { name: 'Deal' })
    expect(within(head).getAllByText('Negotiation')[0]).toHaveClass('badge')
  })

  it('says the close date was set when the deal is won', async () => {
    const user = userEvent.setup()
    const won = { ...acme, stage: 'won' as const, close_date: TODAY, is_late: false }
    let saved = acme
    page(1, {
      'GET /deals/1': () => ({ status: 200, body: saved }),
      'POST /deals/1/move': () => {
        saved = won
        return { status: 200, body: won }
      },
    })
    const stages = await screen.findByRole('group', { name: 'Stage' })
    await user.click(within(stages).getByRole('button', { name: 'Won' }))
    expect(await screen.findByText('Acme renewal moved to Won')).toBeInTheDocument()
    expect(screen.getByText('Close date set to today')).toBeInTheDocument()
    await waitFor(() =>
      expect(within(stages).getByRole('button', { name: 'Won' })).toHaveAttribute(
        'aria-current',
        'step',
      ),
    )
  })

  it('says why when the stage could not be changed', async () => {
    const user = userEvent.setup()
    page(1, {
      'GET /deals/1': { status: 200, body: acme },
      'POST /deals/1/move': { status: 409, body: { detail: 'The deal changed.' } },
    })
    const stages = await screen.findByRole('group', { name: 'Stage' })
    await user.click(within(stages).getByRole('button', { name: 'Lost' }))
    expect(
      await screen.findByText("The stage wasn't changed. The deal changed."),
    ).toBeInTheDocument()
    await waitFor(() =>
      expect(within(stages).getByRole('button', { name: 'Proposal' })).toHaveAttribute(
        'aria-current',
        'step',
      ),
    )
  })

  it('opens the edit form from the header', async () => {
    const user = userEvent.setup()
    page(1, { 'GET /deals/1': { status: 200, body: acme } })
    await user.click(await screen.findByRole('button', { name: 'Edit Acme renewal' }))
    const dialog = screen.getByRole('dialog', { name: 'Edit deal' })
    expect(within(dialog).getByLabelText(/^Name/)).toHaveValue('Acme renewal')
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('goes back to the deals table after deleting the deal', async () => {
    const user = userEvent.setup()
    const { calls } = page(1, {
      'GET /deals/1': { status: 200, body: acme },
      'GET /deals/1/delete-impact': { status: 200, body: { name: 'Acme renewal' } },
      'DELETE /deals/1': { status: 200, body: null },
    })
    await user.click(await screen.findByRole('button', { name: 'Delete Acme renewal' }))
    let dialog = await screen.findByRole('alertdialog', { name: 'Delete Acme renewal?' })
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(location()).toHaveTextContent('/deals/1')

    await user.click(screen.getByRole('button', { name: 'Delete Acme renewal' }))
    dialog = await screen.findByRole('alertdialog', { name: 'Delete Acme renewal?' })
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }))
    expect(await screen.findByText('The deals table')).toBeInTheDocument()
    expect(location()).toHaveTextContent(/^\/deals$/)
    expect(calls).toContainEqual({ method: 'DELETE', path: '/deals/1', body: undefined })
  })
})
