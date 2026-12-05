/** The contacts table and the contact page, rendered in jsdom with a stubbed server. */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Tooltip } from 'radix-ui'
import type { ReactNode } from 'react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  keys,
  type Activity,
  type Contact,
  type ContactDetail,
  type Deal,
  type Meta,
  type OrganizationRow,
} from './api'
import { ContactPage, ContactsPage } from './Contacts'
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

const organizations: OrganizationRow[] = [
  {
    id: 1,
    name: 'Acme',
    website: null,
    industry: 'Retail',
    notes: null,
    contact_count: 1,
    open_deal_count: 0,
    open_value: 0,
  },
]

function contact(overrides: Partial<Contact> & { id: number; name: string }): Contact {
  return {
    email: null,
    phone: null,
    job_title: null,
    organization_id: null,
    organization_name: null,
    status: 'lead',
    ...overrides,
  }
}

const contacts: Contact[] = [
  contact({
    id: 10,
    name: 'Ana Lima',
    email: 'ana@acme.com',
    phone: '555-0100',
    job_title: 'Buyer',
    organization_id: 1,
    organization_name: 'Acme',
    status: 'lead',
  }),
  contact({ id: 11, name: 'Bo Chen', status: 'customer' }),
  contact({ id: 12, name: 'Cy Diaz', status: 'qualified', job_title: 'CTO' }),
  contact({ id: 13, name: 'Di Evans', status: 'lead' }),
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
  close_date: '2026-12-20',
  position: 0,
  furthest_stage: 'proposal',
  is_late: false,
  expected_revenue: 6000,
}

function followUp(overrides: Partial<Activity> & { id: number; description: string }): Activity {
  return {
    kind: 'call',
    occurred_at: '2026-11-01T10:00:00',
    follow_up_date: '2026-12-10',
    done: false,
    from_stage: null,
    to_stage: null,
    contact_id: 10,
    contact_name: 'Ana Lima',
    deal_id: null,
    deal_name: null,
    organization_name: 'Acme',
    ...overrides,
  }
}

const ana: ContactDetail = {
  created_by: { id: 'u2', name: 'sam@acme.com', email: 'sam@acme.com' },
  ...contacts[0],
  deals: [deal],
  follow_ups: [
    followUp({
      id: 70,
      description: 'Send the quote',
      follow_up_date: '2026-12-01',
      deal_id: 50,
      deal_name: 'Acme renewal',
    }),
    followUp({ id: 71, description: 'Check in', follow_up_date: '2026-12-12' }),
  ],
}

const bare: ContactDetail = {
  ...contact({ id: 11, name: 'Bo Chen', status: 'customer' }),
  deals: [],
  follow_ups: [],
}

type Reply = [status: number, body: unknown]
type Handler = (method: string, path: string) => Reply | undefined

/**
 * Answers every request from `handler`, falling back to an empty timeline and the delete
 * counts, and records the method and path of each.
 */
function serve(handler: Handler = () => undefined) {
  const calls: string[] = []
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const path = String(input).replace(/^\/api/, '')
    const method = init?.method ?? 'GET'
    calls.push(`${method} ${path}`)
    const [status, body] =
      handler(method, path) ??
      (path.includes('/timeline')
        ? [200, { items: [], total: 0 }]
        : path.endsWith('/delete-impact')
          ? [200, { name: 'x', deals: 0, activities_deleted: 0, activities_kept: 0 }]
          : [200, null])
    return new Response(body == null ? '' : JSON.stringify(body), { status })
  })
  return calls
}

afterEach(() => vi.restoreAllMocks())

/** Shows the URL, to check where a filter or a delete took the page. */
function Location() {
  const location = useLocation()
  return <output data-testid="location">{location.pathname + location.search}</output>
}

function renderAt(path: string, ui: ReactNode, seed: (client: QueryClient) => void = () => {}) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  })
  client.setQueryData(keys.meta, meta)
  client.setQueryData(keys.organizations, organizations)
  client.setQueryData(keys.deals, [])
  seed(client)
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Tooltip.Provider>
          <Toasts>
            <Routes>
              <Route path="/contacts" element={ui} />
              <Route path="/contacts/:id" element={ui} />
              <Route path="*" element={<p>Somewhere else</p>} />
            </Routes>
            <Location />
          </Toasts>
        </Tooltip.Provider>
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return client
}

const rowNames = () =>
  screen
    .getAllByRole('row')
    .slice(1)
    .map((row) => within(row).getAllByRole('cell')[0].textContent)

describe('contacts table', () => {
  const renderTable = (path = '/contacts') =>
    renderAt(path, <ContactsPage />, (client) => client.setQueryData(keys.contacts, contacts))

  it('lists every contact by name, with their details and links', () => {
    serve()
    renderTable()
    expect(screen.getByRole('heading', { name: 'Contacts' })).toBeInTheDocument()
    expect(rowNames()).toEqual(['Ana Lima', 'Bo Chen', 'Cy Diaz', 'Di Evans'])

    const row = screen.getAllByRole('row')[1]
    expect(within(row).getByRole('link', { name: 'Ana Lima' })).toHaveAttribute(
      'href',
      '/contacts/10',
    )
    expect(within(row).getByRole('link', { name: 'Acme' })).toHaveAttribute(
      'href',
      '/organizations/1',
    )
    expect(within(row).getByRole('link', { name: 'ana@acme.com' })).toHaveAttribute(
      'href',
      'mailto:ana@acme.com',
    )
    expect(within(row).getByText('555-0100')).toBeInTheDocument()
    expect(within(row).getByText('Buyer')).toBeInTheDocument()
    expect(within(row).getByText('Lead')).toBeInTheDocument()

    // A contact with no organization or email shows neither link.
    const bo = screen.getAllByRole('row')[2]
    expect(within(bo).getAllByRole('link')).toHaveLength(1)
  })

  it('counts each status on its chip and filters to it, keeping the choice in the URL', async () => {
    const user = userEvent.setup()
    serve()
    renderTable()
    const chips = screen.getByRole('group', { name: 'Status' })
    expect(within(chips).getByRole('button', { name: 'All4' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(within(chips).getByRole('button', { name: 'Lead2' })).toBeInTheDocument()
    expect(within(chips).getByRole('button', { name: 'Qualified1' })).toBeInTheDocument()
    expect(within(chips).getByRole('button', { name: 'Customer1' })).toBeInTheDocument()

    await user.click(within(chips).getByRole('button', { name: 'Lead2' }))
    expect(rowNames()).toEqual(['Ana Lima', 'Di Evans'])
    expect(screen.getByTestId('location')).toHaveTextContent('/contacts?status=lead')

    await user.click(within(chips).getByRole('button', { name: 'All4' }))
    expect(rowNames()).toHaveLength(4)
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/contacts$/)
  })

  it('starts filtered when the URL names a status, and says what matched nothing', async () => {
    const user = userEvent.setup()
    serve()
    renderTable('/contacts?status=customer')
    expect(rowNames()).toEqual(['Bo Chen'])
    await user.type(screen.getByLabelText('Search contacts'), 'zzz')
    expect(screen.getByText('No customers match "zzz"')).toBeInTheDocument()
  })

  it('searches by job title', async () => {
    const user = userEvent.setup()
    serve()
    renderTable()
    await user.type(screen.getByLabelText('Search contacts'), 'cto')
    expect(rowNames()).toEqual(['Cy Diaz'])
  })

  it('sorts by status in the pipeline order, not by name', async () => {
    const user = userEvent.setup()
    serve()
    renderTable()
    await user.click(screen.getByRole('button', { name: 'Status' }))
    expect(rowNames()).toEqual(['Ana Lima', 'Di Evans', 'Cy Diaz', 'Bo Chen'])
  })

  it('sorts contacts with no organization, job title or phone last', async () => {
    const user = userEvent.setup()
    serve()
    renderTable()
    await user.click(screen.getByRole('button', { name: 'Organization' }))
    expect(rowNames()[0]).toBe('Ana Lima')
    await user.click(screen.getByRole('button', { name: 'Job title' }))
    expect(rowNames().slice(0, 2)).toEqual(['Ana Lima', 'Cy Diaz'])
    await user.click(screen.getByRole('button', { name: 'Phone' }))
    expect(rowNames()[0]).toBe('Ana Lima')
  })

  it('says there are no contacts yet, and no leads when filtered', () => {
    serve()
    renderAt('/contacts?status=lead', <ContactsPage />, (client) =>
      client.setQueryData(keys.contacts, []),
    )
    expect(screen.getByText('No leads.')).toBeInTheDocument()
  })

  it('shows the empty message for all contacts', () => {
    serve()
    renderAt('/contacts', <ContactsPage />, (client) => client.setQueryData(keys.contacts, []))
    expect(
      screen.getByText('No contacts yet. Add the first with "New contact".'),
    ).toBeInTheDocument()
  })

  it('shows a loading skeleton until the contacts arrive', async () => {
    let answer: (value: Response) => void = () => {}
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      () => new Promise<Response>((resolve) => (answer = resolve)),
    )
    renderAt('/contacts', <ContactsPage />)
    expect(screen.getByLabelText('Loading')).toBeInTheDocument()
    answer(new Response(JSON.stringify(contacts), { status: 200 }))
    expect(await screen.findByRole('link', { name: 'Ana Lima' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Loading')).not.toBeInTheDocument()
  })

  it('says the page did not load, and loads it again on Retry', async () => {
    const user = userEvent.setup()
    let fail = true
    const calls = serve((_method, path) =>
      path === '/contacts'
        ? fail
          ? [400, { detail: 'Bad request' }]
          : [200, contacts]
        : undefined,
    )
    renderAt('/contacts', <ContactsPage />)
    expect(await screen.findByRole('heading', { name: "This page didn't load" })).toBeVisible()
    expect(screen.getByText('Bad request')).toBeInTheDocument()

    fail = false
    await user.click(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByRole('link', { name: 'Ana Lima' })).toBeInTheDocument()
    expect(calls.filter((c) => c === 'GET /contacts')).toHaveLength(2)
  })

  it('opens the new contact form, and the edit form with the contact filled in', async () => {
    const user = userEvent.setup()
    serve()
    renderTable()
    await user.click(screen.getByRole('button', { name: 'New contact' }))
    const adding = screen.getByRole('dialog', { name: 'New contact' })
    expect(within(adding).getByLabelText(/^Name/)).toHaveValue('')
    await user.click(within(adding).getByRole('button', { name: 'Cancel' }))
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'New contact' })).not.toBeInTheDocument(),
    )

    await user.click(screen.getByRole('button', { name: 'Edit Cy Diaz' }))
    const editing = screen.getByRole('dialog', { name: 'Edit contact' })
    expect(within(editing).getByLabelText(/^Name/)).toHaveValue('Cy Diaz')
    await user.click(within(editing).getByRole('button', { name: 'Cancel' }))
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Edit contact' })).not.toBeInTheDocument(),
    )
  })

  it('asks before deleting a contact, then deletes it and stays on the table', async () => {
    const user = userEvent.setup()
    const calls = serve()
    renderTable()
    await user.click(screen.getByRole('button', { name: 'Delete Bo Chen' }))
    const dialog = await screen.findByRole('alertdialog', { name: 'Delete Bo Chen?' })
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }))
    expect(await screen.findByText('Contact deleted')).toBeInTheDocument()
    expect(calls).toContain('DELETE /contacts/11')
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/contacts$/)
  })

  it('closes the delete dialog on Cancel without deleting', async () => {
    const user = userEvent.setup()
    const calls = serve()
    renderTable()
    await user.click(screen.getByRole('button', { name: 'Delete Bo Chen' }))
    const dialog = await screen.findByRole('alertdialog', { name: 'Delete Bo Chen?' })
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(calls.some((c) => c.startsWith('DELETE'))).toBe(false)
  })
})

describe('contact page', () => {
  const renderPage = (detail: ContactDetail) =>
    renderAt(`/contacts/${detail.id}`, <ContactPage id={detail.id} />, (client) => {
      client.setQueryData(keys.contacts, contacts)
      client.setQueryData(keys.contact(detail.id), detail)
    })

  it('shows the contact’s facts, deals and open follow-ups', async () => {
    serve()
    renderPage(ana)
    const head = screen.getByRole('region', { name: 'Contact' })
    expect(within(head).getByRole('heading', { name: 'Ana Lima' })).toBeInTheDocument()
    expect(within(head).getByText('Lead')).toBeInTheDocument()
    expect(within(head).getByText('Buyer')).toBeInTheDocument()
    expect(within(head).getByRole('link', { name: 'Acme' })).toHaveAttribute(
      'href',
      '/organizations/1',
    )
    expect(within(head).getByRole('link', { name: 'ana@acme.com' })).toHaveAttribute(
      'href',
      'mailto:ana@acme.com',
    )
    expect(within(head).getByText('555-0100')).toBeInTheDocument()
    // A person with no display name shows their email once.
    expect(within(head).getByText('Added by').nextElementSibling).toHaveTextContent(
      /^sam@acme\.com$/,
    )

    const deals = screen.getByRole('region', { name: /^Deals/ })
    expect(within(deals).getByText('1')).toBeInTheDocument()
    expect(within(deals).getByRole('link', { name: 'Acme renewal' })).toHaveAttribute(
      'href',
      '/deals/50',
    )

    const followUps = screen.getByRole('region', { name: /^Open follow-ups/ })
    const items = within(followUps).getAllByRole('listitem')
    expect(items).toHaveLength(2)
    // The first is four days late, and names its deal.
    expect(within(items[0]).getByText('Send the quote')).toBeInTheDocument()
    expect(within(items[0]).getByText('1 Dec')).toHaveClass('text-alert')
    expect(within(items[0]).getByText('4 days overdue')).toBeInTheDocument()
    expect(within(items[0]).getByRole('link', { name: 'Acme renewal' })).toHaveAttribute(
      'href',
      '/deals/50',
    )
    // The second isn't due yet.
    expect(within(items[1]).getByText('12 Dec')).not.toHaveClass('text-alert')
    expect(within(items[1]).queryByText(/overdue/)).not.toBeInTheDocument()
    expect(within(items[1]).queryByRole('link')).not.toBeInTheDocument()

    expect(await screen.findByRole('heading', { name: 'Timeline' })).toBeInTheDocument()
  })

  it('says None for missing facts, and when there are no deals or follow-ups', () => {
    serve()
    renderPage(bare)
    const head = screen.getByRole('region', { name: 'Contact' })
    expect(within(head).getAllByText('None')).toHaveLength(4)
    expect(screen.getByText('Not the main contact on any deal.')).toBeInTheDocument()
    expect(screen.getByText('No open follow-ups.')).toBeInTheDocument()
  })

  it('ticks a follow-up done: it leaves the list and a toast says so', async () => {
    const user = userEvent.setup()
    const calls = serve((method) =>
      method === 'PATCH' ? [200, { ...ana.follow_ups[0], done: true }] : undefined,
    )
    renderPage(ana)
    await user.click(screen.getByRole('checkbox', { name: 'Done: Send the quote' }))
    expect(await screen.findByText('Follow-up done')).toBeInTheDocument()
    expect(calls).toContain('PATCH /activities/70/done')
    expect(screen.queryByRole('checkbox', { name: 'Done: Send the quote' })).not.toBeInTheDocument()
  })

  it('puts the follow-up back and says why when Done fails', async () => {
    const user = userEvent.setup()
    serve((method, path) =>
      method === 'PATCH'
        ? [409, { detail: 'That activity has no follow-up.' }]
        : path === '/contacts/10'
          ? [200, ana]
          : undefined,
    )
    renderPage(ana)
    await user.click(screen.getByRole('checkbox', { name: 'Done: Send the quote' }))
    expect(
      await screen.findByText('Not saved. That activity has no follow-up.'),
    ).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Done: Send the quote' })).not.toBeChecked()
  })

  it('opens the edit form filled in with the contact', async () => {
    const user = userEvent.setup()
    serve()
    renderPage(ana)
    await user.click(screen.getByRole('button', { name: 'Edit Ana Lima' }))
    const dialog = screen.getByRole('dialog', { name: 'Edit contact' })
    expect(within(dialog).getByLabelText(/^Name/)).toHaveValue('Ana Lima')
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('deletes the contact and goes back to the contacts table', async () => {
    const user = userEvent.setup()
    const calls = serve((_method, path) => (path === '/contacts' ? [200, contacts] : undefined))
    renderPage(ana)
    await user.click(screen.getByRole('button', { name: 'Delete Ana Lima' }))
    const dialog = await screen.findByRole('alertdialog', { name: 'Delete Ana Lima?' })
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }))
    expect(await screen.findByText('Contact deleted')).toBeInTheDocument()
    expect(calls).toContain('DELETE /contacts/10')
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(/^\/contacts$/))
  })

  it('closes the delete dialog on Cancel and stays on the page', async () => {
    const user = userEvent.setup()
    serve()
    renderPage(ana)
    await user.click(screen.getByRole('button', { name: 'Delete Ana Lima' }))
    const dialog = await screen.findByRole('alertdialog', { name: 'Delete Ana Lima?' })
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(screen.getByTestId('location')).toHaveTextContent('/contacts/10')
  })

  it('says Page not found for a contact that is gone', async () => {
    serve((_method, path) => (path === '/contacts/99' ? [404, { detail: 'Not found' }] : undefined))
    renderAt('/contacts/99', <ContactPage id={99} />)
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument()
  })

  it('loads the contact again on Retry after an error', async () => {
    const user = userEvent.setup()
    let fail = true
    serve((_method, path) =>
      path === '/contacts/11' ? (fail ? [400, { detail: 'Bad request' }] : [200, bare]) : undefined,
    )
    renderAt('/contacts/11', <ContactPage id={11} />)
    expect(await screen.findByRole('heading', { name: "This page didn't load" })).toBeVisible()
    fail = false
    await user.click(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByRole('heading', { name: 'Bo Chen' })).toBeInTheDocument()
  })
})
