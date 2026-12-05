/** The organizations table and the organization page, rendered in jsdom with a stubbed server. */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Tooltip } from 'radix-ui'
import type { ReactNode } from 'react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  keys,
  type Contact,
  type Deal,
  type Meta,
  type OrganizationDetail,
  type OrganizationRow,
} from './api'
import { ContactList, OrganizationPage, OrganizationsPage } from './Organizations'
import { Toasts } from './ui'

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

function organization(
  overrides: Partial<OrganizationRow> & { id: number; name: string },
): OrganizationRow {
  return {
    website: null,
    industry: null,
    notes: null,
    contact_count: 0,
    open_deal_count: 0,
    open_value: 0,
    ...overrides,
  }
}

const organizations: OrganizationRow[] = [
  organization({
    id: 1,
    name: 'Acme',
    website: 'https://acme.com/',
    industry: 'Retail',
    contact_count: 3,
    open_deal_count: 2,
    open_value: 45000,
  }),
  organization({ id: 2, name: 'Beta Labs', industry: 'Health', open_value: 1200 }),
  organization({ id: 3, name: 'Cobalt', open_value: 900000 }),
]

const contacts: Contact[] = [
  {
    id: 10,
    name: 'Ana Lima',
    email: 'ana@acme.com',
    phone: null,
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
    organization_id: 1,
    organization_name: 'Acme',
    status: 'lead',
  },
]

const deal: Deal = {
  id: 50,
  name: 'Acme renewal',
  organization_id: 1,
  organization_name: 'Acme',
  contact_id: 10,
  contact_name: 'Ana Lima',
  stage: 'proposal',
  value: 12000,
  probability: 50,
  close_date: null,
  position: 0,
  furthest_stage: 'proposal',
  is_late: false,
  expected_revenue: 6000,
}

const acme: OrganizationDetail = {
  id: 1,
  name: 'Acme',
  website: 'https://acme.com/',
  industry: 'Retail',
  notes: 'Renews every December.',
  created_by: { id: 'u1', name: 'Dana Lee', email: 'dana@acme.com' },
  updated_by: { id: 'u1', name: 'Dana Lee', email: 'dana@acme.com' },
  contacts,
  deals: [deal],
  summary: { open_deals: 1, open_value: 12000, won_value: 30500 },
}

const empty: OrganizationDetail = {
  id: 3,
  name: 'Cobalt',
  website: null,
  industry: null,
  notes: null,
  contacts: [],
  deals: [],
  summary: { open_deals: 0, open_value: 0, won_value: 0 },
}

type Reply = [status: number, body: unknown]
type Handler = (method: string, path: string) => Reply | undefined

/** Answers every request from `handler`, or with the delete counts or nothing, and records each. */
function serve(handler: Handler = () => undefined) {
  const calls: string[] = []
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const path = String(input).replace(/^\/api/, '')
    const method = init?.method ?? 'GET'
    calls.push(`${method} ${path}`)
    const [status, body] =
      handler(method, path) ??
      (path.endsWith('/delete-impact') ? [200, { name: 'x', contacts: 2, deals: 1 }] : [200, null])
    return new Response(body == null ? '' : JSON.stringify(body), { status })
  })
  return calls
}

afterEach(() => vi.restoreAllMocks())

/** Shows the URL, to check where a delete took the page. */
function Location() {
  const location = useLocation()
  return <output data-testid="location">{location.pathname}</output>
}

function renderAt(path: string, ui: ReactNode, seed: (client: QueryClient) => void = () => {}) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  })
  client.setQueryData(keys.meta, meta)
  client.setQueryData(keys.contacts, contacts)
  client.setQueryData(keys.deals, [])
  seed(client)
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Tooltip.Provider>
          <Toasts>
            <Routes>
              <Route path="/organizations" element={ui} />
              <Route path="/organizations/:id" element={ui} />
            </Routes>
            <Location />
          </Toasts>
        </Tooltip.Provider>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

const rowNames = () =>
  screen
    .getAllByRole('row')
    .slice(1)
    .map((row) => within(row).getAllByRole('cell')[0].textContent)

describe('organizations table', () => {
  const renderTable = () =>
    renderAt('/organizations', <OrganizationsPage />, (client) =>
      client.setQueryData(keys.organizations, organizations),
    )

  it('lists each organization with its website, counts and open value', () => {
    serve()
    renderTable()
    expect(screen.getByRole('heading', { name: 'Organizations' })).toBeInTheDocument()
    expect(rowNames()).toEqual(['Acme', 'Beta Labs', 'Cobalt'])

    const row = screen.getAllByRole('row')[1]
    const cells = within(row).getAllByRole('cell')
    expect(within(row).getByRole('link', { name: 'Acme' })).toHaveAttribute(
      'href',
      '/organizations/1',
    )
    expect(cells[1]).toHaveTextContent('Retail')
    const website = within(row).getByRole('link', { name: /acme\.com/ })
    expect(website).toHaveAttribute('href', 'https://acme.com/')
    expect(website).toHaveAttribute('target', '_blank')
    expect(cells[3]).toHaveTextContent('3')
    expect(cells[4]).toHaveTextContent('2')
    expect(cells[5]).toHaveTextContent('$45,000')

    // No website, no link.
    const beta = screen.getAllByRole('row')[2]
    expect(within(beta).getAllByRole('link')).toHaveLength(1)
  })

  it('sorts by open value and by website', async () => {
    const user = userEvent.setup()
    serve()
    renderTable()
    await user.click(screen.getByRole('button', { name: 'Open value' }))
    expect(rowNames()).toEqual(['Beta Labs', 'Acme', 'Cobalt'])
    await user.click(screen.getByRole('button', { name: 'Website' }))
    expect(rowNames()[0]).toBe('Acme')
  })

  it('searches by industry', async () => {
    const user = userEvent.setup()
    serve()
    renderTable()
    await user.type(screen.getByLabelText('Search organizations'), 'health')
    expect(rowNames()).toEqual(['Beta Labs'])
    await user.clear(screen.getByLabelText('Search organizations'))
    await user.type(screen.getByLabelText('Search organizations'), 'nothing')
    expect(screen.getByText('No organizations match "nothing"')).toBeInTheDocument()
  })

  it('says there are no organizations yet', () => {
    serve()
    renderAt('/organizations', <OrganizationsPage />, (client) =>
      client.setQueryData(keys.organizations, []),
    )
    expect(
      screen.getByText('No organizations yet. Add the first with "New organization".'),
    ).toBeInTheDocument()
  })

  it('shows a loading skeleton until the organizations arrive', async () => {
    let answer: (value: Response) => void = () => {}
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      () => new Promise<Response>((resolve) => (answer = resolve)),
    )
    renderAt('/organizations', <OrganizationsPage />)
    expect(screen.getByLabelText('Loading')).toBeInTheDocument()
    answer(new Response(JSON.stringify(organizations), { status: 200 }))
    expect(await screen.findByRole('link', { name: 'Cobalt' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Loading')).not.toBeInTheDocument()
  })

  it('shows the server-down screen, and loads again on Retry', async () => {
    const user = userEvent.setup()
    let fail = true
    const calls = serve((_method, path) =>
      path === '/organizations' ? (fail ? [503, null] : [200, organizations]) : undefined,
    )
    renderAt('/organizations', <OrganizationsPage />)
    expect(
      await screen.findByRole('heading', { name: "Can't reach Accountable's server" }),
    ).toBeVisible()
    fail = false
    await user.click(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByRole('link', { name: 'Cobalt' })).toBeInTheDocument()
    expect(calls.filter((c) => c === 'GET /organizations')).toHaveLength(2)
  })

  it('opens the new organization form, and the edit form filled in', async () => {
    const user = userEvent.setup()
    serve()
    renderTable()
    await user.click(screen.getByRole('button', { name: 'New organization' }))
    const adding = screen.getByRole('dialog', { name: 'New organization' })
    expect(within(adding).getByLabelText(/^Name/)).toHaveValue('')
    await user.click(within(adding).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

    await user.click(screen.getByRole('button', { name: 'Edit Beta Labs' }))
    const editing = screen.getByRole('dialog', { name: 'Edit organization' })
    expect(within(editing).getByLabelText(/^Name/)).toHaveValue('Beta Labs')
    await user.click(within(editing).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('asks before deleting, then deletes and stays on the table', async () => {
    const user = userEvent.setup()
    const calls = serve()
    renderTable()
    await user.click(screen.getByRole('button', { name: 'Delete Beta Labs' }))
    const dialog = await screen.findByRole('alertdialog', { name: 'Delete Beta Labs?' })
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }))
    expect(await screen.findByText('Organization deleted')).toBeInTheDocument()
    expect(calls).toContain('DELETE /organizations/2')
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/organizations$/)
  })

  it('closes the delete dialog on Cancel without deleting', async () => {
    const user = userEvent.setup()
    const calls = serve()
    renderTable()
    await user.click(screen.getByRole('button', { name: 'Delete Acme' }))
    const dialog = await screen.findByRole('alertdialog', { name: 'Delete Acme?' })
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(calls.some((c) => c.startsWith('DELETE'))).toBe(false)
  })
})

describe('contact list', () => {
  it('shows the empty message when there are no contacts', () => {
    render(<ContactList contacts={[]} empty="Nobody here." />)
    expect(screen.getByText('Nobody here.')).toBeInTheDocument()
  })

  it('shows each contact’s status, and job title and email when known', () => {
    render(
      <MemoryRouter>
        <ContactList contacts={contacts} empty="Nobody here." />
      </MemoryRouter>,
    )
    const [ana, bo] = screen.getAllByRole('listitem')
    expect(within(ana).getByRole('link', { name: 'Ana Lima' })).toHaveAttribute(
      'href',
      '/contacts/10',
    )
    expect(within(ana).getByText('Customer')).toBeInTheDocument()
    expect(within(ana).getByText('Buyer')).toBeInTheDocument()
    expect(within(ana).getByRole('link', { name: 'ana@acme.com' })).toHaveAttribute(
      'href',
      'mailto:ana@acme.com',
    )
    expect(within(bo).getByText('Lead')).toBeInTheDocument()
    expect(within(bo).getAllByRole('link')).toHaveLength(1)
  })
})

describe('organization page', () => {
  const renderPage = (detail: OrganizationDetail) =>
    renderAt(`/organizations/${detail.id}`, <OrganizationPage id={detail.id} />, (client) => {
      client.setQueryData(keys.organizations, organizations)
      client.setQueryData(keys.organization(detail.id), detail)
    })

  it('shows the facts, notes, summary, contacts and deals', () => {
    serve()
    renderPage(acme)
    const head = screen.getByRole('region', { name: 'Organization' })
    expect(within(head).getByRole('heading', { name: 'Acme' })).toBeInTheDocument()
    expect(within(head).getByText('Retail')).toBeInTheDocument()
    expect(within(head).getByRole('link', { name: /acme\.com/ })).toHaveAttribute(
      'href',
      'https://acme.com/',
    )
    expect(within(head).getByText('Renews every December.')).toBeInTheDocument()
    expect(within(head).getByText('Added by').nextElementSibling).toHaveTextContent(
      'Dana Lee (dana@acme.com)',
    )

    const summary = screen.getByRole('region', { name: 'Summary' })
    expect(within(summary).getByText('Open deals').nextSibling).toHaveTextContent('1')
    expect(within(summary).getByText('Open value').nextSibling).toHaveTextContent('$12,000')
    expect(within(summary).getByText('Value won').nextSibling).toHaveTextContent('$30,500')

    const people = screen.getByRole('region', { name: /^Contacts/ })
    expect(within(people).getByRole('heading', { name: 'Contacts 2' })).toBeInTheDocument()
    expect(within(people).getByRole('link', { name: 'Ana Lima' })).toBeInTheDocument()
    expect(within(people).getByRole('link', { name: 'Bo Chen' })).toBeInTheDocument()

    const deals = screen.getByRole('region', { name: /^Deals/ })
    expect(within(deals).getByRole('heading', { name: 'Deals 1' })).toBeInTheDocument()
    expect(within(deals).getByRole('link', { name: 'Acme renewal' })).toHaveAttribute(
      'href',
      '/deals/50',
    )
  })

  it('says None for missing facts, and when there are no contacts or deals', () => {
    serve()
    renderPage(empty)
    const head = screen.getByRole('region', { name: 'Organization' })
    expect(within(head).getAllByText('None')).toHaveLength(2)
    expect(screen.getByText('No contacts yet.')).toBeInTheDocument()
    expect(screen.getByText('No deals yet.')).toBeInTheDocument()
    const summary = screen.getByRole('region', { name: 'Summary' })
    expect(within(summary).getAllByText('$0')).toHaveLength(2)
  })

  it('adds a contact at this organization', async () => {
    const user = userEvent.setup()
    serve()
    renderPage(acme)
    await user.click(screen.getByRole('button', { name: 'Add contact' }))
    const dialog = screen.getByRole('dialog', { name: 'New contact' })
    expect(within(dialog).getByLabelText('Organization')).toHaveTextContent('Acme')
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('adds a deal at this organization, starting at New', async () => {
    const user = userEvent.setup()
    serve()
    renderPage(acme)
    await user.click(screen.getByRole('button', { name: 'Add deal' }))
    const dialog = screen.getByRole('dialog', { name: 'New deal' })
    expect(within(dialog).getByLabelText(/^Stage/)).toHaveTextContent('New')
    expect(within(dialog).getByLabelText('Organization')).toHaveTextContent('Acme')
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('opens the edit form filled in with the organization', async () => {
    const user = userEvent.setup()
    serve()
    renderPage(acme)
    await user.click(screen.getByRole('button', { name: 'Edit Acme' }))
    const dialog = screen.getByRole('dialog', { name: 'Edit organization' })
    expect(within(dialog).getByLabelText(/^Name/)).toHaveValue('Acme')
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('deletes the organization and goes back to the table', async () => {
    const user = userEvent.setup()
    const calls = serve((_method, path) =>
      path === '/organizations' ? [200, organizations] : undefined,
    )
    renderPage(acme)
    await user.click(screen.getByRole('button', { name: 'Delete Acme' }))
    const dialog = await screen.findByRole('alertdialog', { name: 'Delete Acme?' })
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }))
    expect(await screen.findByText('Organization deleted')).toBeInTheDocument()
    expect(calls).toContain('DELETE /organizations/1')
    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent(/^\/organizations$/),
    )
  })

  it('closes the delete dialog on Cancel and stays on the page', async () => {
    const user = userEvent.setup()
    serve()
    renderPage(acme)
    await user.click(screen.getByRole('button', { name: 'Delete Acme' }))
    const dialog = await screen.findByRole('alertdialog', { name: 'Delete Acme?' })
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(screen.getByTestId('location')).toHaveTextContent('/organizations/1')
  })

  it('says Page not found for an organization that is gone', async () => {
    serve((_method, path) =>
      path === '/organizations/99' ? [404, { detail: 'Not found' }] : undefined,
    )
    renderAt('/organizations/99', <OrganizationPage id={99} />)
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument()
  })

  it('loads the organization again on Retry after an error', async () => {
    const user = userEvent.setup()
    let fail = true
    serve((_method, path) =>
      path === '/organizations/3'
        ? fail
          ? [400, { detail: 'Bad request' }]
          : [200, empty]
        : undefined,
    )
    renderAt('/organizations/3', <OrganizationPage id={3} />)
    expect(await screen.findByRole('heading', { name: "This page didn't load" })).toBeVisible()
    expect(screen.getByText('Bad request')).toBeInTheDocument()
    fail = false
    await user.click(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByRole('heading', { name: 'Cobalt' })).toBeInTheDocument()
  })
})

describe('who added an organization (R-AUTH-8)', () => {
  it('shows System for a record no one signed in added', () => {
    serve()
    renderAt(`/organizations/${empty.id}`, <OrganizationPage id={empty.id} />, (client) => {
      client.setQueryData(keys.organizations, organizations)
      client.setQueryData(keys.organization(empty.id), { ...empty, created_by: null })
    })
    const head = screen.getByRole('region', { name: 'Organization' })
    expect(within(head).getByText('Added by').nextElementSibling).toHaveTextContent('System')
  })
})
