/**
 * F-FORMS (more): the organization form, editing records, the delete dialog and a record's
 * timeline, rendered in jsdom with the backend's answers stubbed.
 */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Tooltip } from 'radix-ui'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  keys,
  type Activity,
  type Contact,
  type Deal,
  type Meta,
  type OrganizationRow,
} from './api'
import {
  ActivityFormPanel,
  ContactFormPanel,
  DealFormPanel,
  DeleteRecordDialog,
  OrganizationFormPanel,
  TimelinePanel,
} from './forms'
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

function organization(id: number, name: string, industry: string | null): OrganizationRow {
  return {
    id,
    name,
    website: null,
    industry,
    notes: null,
    contact_count: 0,
    open_deal_count: 0,
    open_value: 0,
  }
}

const organizations = [
  organization(1, 'Acme', 'Retail'),
  organization(2, 'Beta Labs', 'Health'),
  organization(3, 'Gamma', null),
  organization(4, 'Delta', 'Retail'),
]

function contact(id: number, name: string, organizationId: number | null): Contact {
  return {
    id,
    name,
    email: null,
    phone: null,
    job_title: null,
    organization_id: organizationId,
    organization_name: organizations.find((o) => o.id === organizationId)?.name ?? null,
    status: 'lead',
  }
}

const contacts = [
  contact(10, 'Ana Lima', 1),
  contact(11, 'Bo Chen', 2),
  contact(12, 'Cy Diaz', null),
]

function deal(fields: Partial<Deal> & Pick<Deal, 'id' | 'name'>): Deal {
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
    ...fields,
  }
}

function activity(fields: Partial<Activity> & Pick<Activity, 'id' | 'description'>): Activity {
  return {
    kind: 'call',
    occurred_at: '2026-12-01T15:10:00',
    follow_up_date: null,
    done: false,
    from_stage: null,
    to_stage: null,
    contact_id: 10,
    contact_name: 'Ana Lima',
    deal_id: null,
    deal_name: null,
    organization_name: 'Acme',
    ...fields,
  }
}

function renderForm(ui: ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  })
  client.setQueryData(keys.meta, meta)
  client.setQueryData(keys.organizations, organizations)
  client.setQueryData(keys.contacts, contacts)
  client.setQueryData(keys.deals, [])
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <Tooltip.Provider>
          <Toasts>{ui}</Toasts>
        </Tooltip.Provider>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

type Answer = { status: number; body?: unknown } | 'down'
type Route = (method: string, url: string, body: unknown) => Answer | undefined

/** The lists a form reloads after a save. */
const LISTS: Record<string, unknown> = {
  '/api/meta': meta,
  '/api/organizations': organizations,
  '/api/contacts': contacts,
  '/api/deals': [],
}

/**
 * Answers each request from `route`, then from LISTS, else with a 404, and records what was
 * sent.
 */
function serve(route: Route) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input)
    const method = init?.method ?? 'GET'
    const body = init?.body ? JSON.parse(String(init.body)) : undefined
    const answer = route(method, url, body) ??
      (method === 'GET' && url in LISTS ? { status: 200, body: LISTS[url] } : undefined) ?? {
        status: 404,
        body: { detail: 'Not found' },
      }
    if (answer === 'down') throw new TypeError('Failed to fetch')
    return new Response(answer.body === undefined ? null : JSON.stringify(answer.body), {
      status: answer.status,
    })
  })
}

const sent = (fetch: ReturnType<typeof serve>, method: string, url: string) =>
  fetch.mock.calls
    .filter(([u, init]) => String(u) === url && (init?.method ?? 'GET') === method)
    .map(([, init]) => (init?.body ? JSON.parse(String(init.body)) : undefined))

afterEach(() => vi.restoreAllMocks())

const save = () => screen.getByRole('button', { name: 'Save' })

// ---------------------------------------------------------------- organization

describe('organization form', () => {
  it('draws nothing when closed', () => {
    renderForm(<OrganizationFormPanel open={false} onClose={() => {}} />)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('offers the industries already used, once each, in order', () => {
    renderForm(<OrganizationFormPanel open onClose={() => {}} />)
    expect(screen.getByRole('dialog', { name: 'New organization' })).toBeInTheDocument()
    const industry = screen.getByLabelText('Industry')
    expect(screen.getByText('Choose one or type a new one')).toBeInTheDocument()
    const list = document.getElementById(industry.getAttribute('list')!)!
    expect([...list.querySelectorAll('option')].map((o) => o.value)).toEqual(['Health', 'Retail'])
  })

  it('starts on Name and asks for one before saving', async () => {
    const user = userEvent.setup()
    const fetch = serve(() => ({ status: 201, body: {} }))
    renderForm(<OrganizationFormPanel open onClose={() => {}} />)
    expect(screen.getByLabelText(/^Name/)).toHaveFocus()
    await user.click(save())
    expect(screen.getByText('Enter a name')).toBeInTheDocument()
    expect(fetch).not.toHaveBeenCalled()
  })

  it('creates an organization, says so, and closes', async () => {
    const user = userEvent.setup()
    const saved = { ...organization(9, 'Zeta', 'Energy'), website: 'zeta.io' }
    const fetch = serve((method) => (method === 'POST' ? { status: 201, body: saved } : undefined))
    const onClose = vi.fn()
    const onSaved = vi.fn()
    renderForm(<OrganizationFormPanel open onClose={onClose} onSaved={onSaved} />)
    await user.type(screen.getByLabelText(/^Name/), 'Zeta')
    await user.type(screen.getByLabelText('Website'), 'zeta.io')
    await user.type(screen.getByLabelText('Industry'), 'Energy')
    await user.type(screen.getByLabelText('Notes'), 'Met at a fair')
    await user.click(save())
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(onSaved).toHaveBeenCalledWith(saved)
    expect(await screen.findByText('Organization saved')).toBeInTheDocument()
    expect(sent(fetch, 'POST', '/api/organizations')[0]).toMatchObject({
      name: 'Zeta',
      industry: 'Energy',
      notes: 'Met at a fair',
    })
  })

  it('edits an organization in place', async () => {
    const user = userEvent.setup()
    const acme = { ...organizations[0], website: 'acme.com', notes: 'Big' }
    const fetch = serve((method) => (method === 'PUT' ? { status: 200, body: acme } : undefined))
    const onClose = vi.fn()
    renderForm(<OrganizationFormPanel open organization={acme} onClose={onClose} />)
    expect(screen.getByRole('dialog', { name: 'Edit organization' })).toBeInTheDocument()
    expect(screen.getByLabelText(/^Name/)).toHaveValue('Acme')
    expect(screen.getByLabelText('Website')).toHaveValue('acme.com')
    expect(screen.getByLabelText('Notes')).toHaveValue('Big')
    await user.type(screen.getByLabelText(/^Name/), ' Corp')
    await user.click(save())
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(sent(fetch, 'PUT', '/api/organizations/1')[0]).toMatchObject({ name: 'Acme Corp' })
  })

  it('shows "Saving…" while the save is under way', async () => {
    const user = userEvent.setup()
    let finish: () => void = () => {}
    const answered = new Promise<void>((resolve) => (finish = resolve))
    serve(() => undefined)
    vi.mocked(globalThis.fetch).mockImplementationOnce(async () => {
      await answered
      return new Response(JSON.stringify({ id: 9 }), { status: 201 })
    })
    renderForm(<OrganizationFormPanel open onClose={() => {}} />)
    await user.type(screen.getByLabelText(/^Name/), 'Zeta')
    await user.click(save())
    expect(await screen.findByRole('button', { name: 'Saving…' })).toBeDisabled()
    finish()
    expect(await screen.findByText('Organization saved')).toBeInTheDocument()
  })

  it('shows a 422 about a field the form lacks as a message', async () => {
    const user = userEvent.setup()
    serve(() => ({ status: 422, body: { detail: 'Too many records', errors: { other: 'x' } } }))
    const onClose = vi.fn()
    renderForm(<OrganizationFormPanel open onClose={onClose} />)
    await user.type(screen.getByLabelText(/^Name/), 'Zeta')
    await user.click(save())
    expect(await screen.findByText('Not saved. Too many records')).toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('puts each 422 message under its field, focusing the first, and ignores unknown ones', async () => {
    const user = userEvent.setup()
    serve(() => ({
      status: 422,
      body: {
        detail: 'Some fields need fixing',
        errors: { other: 'Ignored', name: 'Name taken', website: 'Bad website' },
      },
    }))
    renderForm(<OrganizationFormPanel open onClose={() => {}} />)
    await user.type(screen.getByLabelText(/^Name/), 'Acme')
    await user.click(save())
    expect(await screen.findByText('Name taken')).toBeInTheDocument()
    expect(screen.getByText('Bad website')).toBeInTheDocument()
    expect(screen.queryByText('Ignored')).not.toBeInTheDocument()
    expect(screen.getByLabelText(/^Name/)).toHaveFocus()
    expect(screen.getByLabelText('Website')).toHaveAttribute('aria-invalid', 'true')
  })

  it('says the server is down when it can’t be reached', async () => {
    const user = userEvent.setup()
    serve(() => 'down')
    renderForm(<OrganizationFormPanel open onClose={() => {}} />)
    await user.type(screen.getByLabelText(/^Name/), 'Zeta')
    await user.click(save())
    expect(
      await screen.findByText("Not saved. Can't reach Accountable's server."),
    ).toBeInTheDocument()
  })

  it('asks before discarding what was typed', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    renderForm(<OrganizationFormPanel open onClose={onClose} />)
    await user.type(screen.getByLabelText(/^Name/), 'Zeta')
    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.getByRole('alertdialog', { name: 'Discard changes?' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Discard' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})

// ---------------------------------------------------------------- contact

describe('contact form (more)', () => {
  it('draws nothing when closed', () => {
    renderForm(<ContactFormPanel open={false} onClose={() => {}} />)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('starts at the organization it was added from', async () => {
    const user = userEvent.setup()
    const fetch = serve((method) =>
      method === 'POST' ? { status: 201, body: { id: 20 } } : undefined,
    )
    const onClose = vi.fn()
    renderForm(<ContactFormPanel open defaults={{ organization_id: 2 }} onClose={onClose} />)
    expect(screen.getByLabelText('Organization')).toHaveTextContent('Beta Labs')
    await user.type(screen.getByLabelText(/^Name/), 'Eve Fox')
    await user.click(save())
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(sent(fetch, 'POST', '/api/contacts')[0]).toMatchObject({
      name: 'Eve Fox',
      organization_id: 2,
    })
  })

  it('edits a contact, changing status and organization', async () => {
    const user = userEvent.setup()
    const ana = { ...contacts[0], email: 'ana@acme.com', phone: '555', job_title: 'Buyer' }
    const fetch = serve((method) => (method === 'PUT' ? { status: 200, body: ana } : undefined))
    const onSaved = vi.fn()
    const onClose = vi.fn()
    renderForm(<ContactFormPanel open contact={ana} onClose={onClose} onSaved={onSaved} />)
    expect(screen.getByRole('dialog', { name: 'Edit contact' })).toBeInTheDocument()
    expect(screen.getByLabelText('Email')).toHaveValue('ana@acme.com')
    expect(screen.getByLabelText('Phone')).toHaveValue('555')
    expect(screen.getByLabelText('Job title')).toHaveValue('Buyer')
    expect(screen.getByLabelText('Organization')).toHaveTextContent('Acme')

    await user.click(screen.getByLabelText(/^Status/))
    await user.click(await screen.findByRole('option', { name: 'Customer' }))
    await user.click(screen.getByLabelText('Organization'))
    await user.click(screen.getByRole('option', { name: /Beta Labs/ }))
    await user.click(save())
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(onSaved).toHaveBeenCalledWith(ana)
    expect(await screen.findByText('Contact saved')).toBeInTheDocument()
    expect(sent(fetch, 'PUT', '/api/contacts/10')[0]).toMatchObject({
      status: 'customer',
      organization_id: 2,
      job_title: 'Buyer',
    })
  })
})

// ---------------------------------------------------------------- deal

describe('deal form (more)', () => {
  it('draws nothing when closed', () => {
    renderForm(<DealFormPanel open={false} onClose={() => {}} />)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('starts a new deal at New, with no value', () => {
    renderForm(<DealFormPanel open onClose={() => {}} />)
    expect(screen.getByLabelText(/^Stage/)).toHaveTextContent('New')
    expect(screen.getByLabelText(/^Value/)).toHaveValue('')
    expect(screen.getByLabelText('Probability (%)')).toHaveValue('10')
  })

  it('fills in the organization from the main contact chosen first', async () => {
    const user = userEvent.setup()
    const fetch = serve((method) =>
      method === 'POST' ? { status: 201, body: { id: 30 } } : undefined,
    )
    const onClose = vi.fn()
    const onSaved = vi.fn()
    renderForm(<DealFormPanel open onClose={onClose} onSaved={onSaved} />)
    await user.click(screen.getByLabelText('Main contact'))
    await user.click(screen.getByRole('option', { name: /Bo Chen/ }))
    expect(screen.getByLabelText('Organization')).toHaveTextContent('Beta Labs')

    await user.type(screen.getByLabelText(/^Name/), 'Pilot')
    await user.type(screen.getByLabelText(/^Value/), '5000')
    fireEvent.change(screen.getByLabelText('Close date'), { target: { value: '2027-01-31' } })
    await user.click(save())
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(onSaved).toHaveBeenCalledWith({ id: 30 })
    expect(await screen.findByText('Deal saved')).toBeInTheDocument()
    expect(sent(fetch, 'POST', '/api/deals')[0]).toMatchObject({
      name: 'Pilot',
      organization_id: 2,
      contact_id: 11,
      stage: 'new',
      value: 5000,
      probability: 10,
      close_date: '2027-01-31',
    })
  })

  it('keeps the organization when one is already chosen, or the contact has none', async () => {
    const user = userEvent.setup()
    renderForm(<DealFormPanel open defaults={{ organization_id: 1 }} onClose={() => {}} />)
    await user.click(screen.getByLabelText('Main contact'))
    await user.click(screen.getByRole('option', { name: /Bo Chen/ }))
    expect(screen.getByLabelText('Organization')).toHaveTextContent('Acme')

    await user.click(screen.getByLabelText('Organization'))
    await user.click(screen.getByRole('option', { name: 'No organization' }))
    await user.click(screen.getByLabelText('Main contact'))
    await user.click(screen.getByRole('option', { name: /Cy Diaz/ }))
    expect(screen.getByLabelText('Organization')).toHaveTextContent('No organization')
  })

  it('edits a deal with its saved values', async () => {
    const user = userEvent.setup()
    const renewal = deal({
      id: 5,
      name: 'Renewal',
      organization_id: 1,
      contact_id: 10,
      stage: 'proposal',
      value: 2500,
      probability: 40,
      close_date: '2027-02-01',
    })
    const fetch = serve((method) => (method === 'PUT' ? { status: 200, body: renewal } : undefined))
    const onClose = vi.fn()
    renderForm(<DealFormPanel open deal={renewal} onClose={onClose} />)
    expect(screen.getByRole('dialog', { name: 'Edit deal' })).toBeInTheDocument()
    expect(screen.getByLabelText(/^Stage/)).toHaveTextContent('Proposal')
    expect(screen.getByLabelText(/^Value/)).toHaveValue('2500')
    expect(screen.getByLabelText('Probability (%)')).toHaveValue('40')
    expect(screen.getByLabelText('Main contact')).toHaveTextContent('Ana Lima')
    await user.click(save())
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(sent(fetch, 'PUT', '/api/deals/5')[0]).toMatchObject({
      name: 'Renewal',
      value: 2500,
      probability: 40,
      contact_id: 10,
    })
  })

  it('moves an edited deal to a new stage, with that stage’s probability', async () => {
    const user = userEvent.setup()
    const renewal = deal({ id: 5, name: 'Renewal', stage: 'proposal', probability: 40 })
    const fetch = serve((method) => (method === 'PUT' ? { status: 200, body: renewal } : undefined))
    const onClose = vi.fn()
    renderForm(<DealFormPanel open deal={renewal} onClose={onClose} />)
    await user.click(screen.getByLabelText(/^Stage/))
    await user.click(await screen.findByRole('option', { name: 'Lost' }))
    expect(screen.getByLabelText('Probability (%)')).toHaveValue('0')
    await user.click(save())
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(sent(fetch, 'PUT', '/api/deals/5')[0]).toMatchObject({ stage: 'lost', probability: 0 })
  })
})

// ---------------------------------------------------------------- activity

describe('activity form (more)', () => {
  const deals = [deal({ id: 7, name: 'Renewal', value: 1200 }), deal({ id: 8, name: 'Upsell' })]

  it('draws nothing when closed', () => {
    renderForm(
      <ActivityFormPanel
        open={false}
        link={{ contact_id: 10, deal_id: null }}
        onClose={() => {}}
      />,
    )
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('links a new activity to one of the contact’s deals, with a done follow-up', async () => {
    const user = userEvent.setup()
    const fetch = serve((method) =>
      method === 'POST' ? { status: 201, body: { id: 40 } } : undefined,
    )
    const onClose = vi.fn()
    renderForm(
      <ActivityFormPanel
        open
        link={{ contact_id: 10, deal_id: null }}
        deals={deals}
        onClose={onClose}
      />,
    )
    expect(screen.getByLabelText('Deal')).toHaveTextContent('No deal')
    await user.click(screen.getByLabelText(/^Type/))
    await user.click(await screen.findByRole('option', { name: 'Call' }))
    await user.type(screen.getByLabelText(/^Description/), 'Discussed pricing')
    await user.click(screen.getByLabelText('Deal'))
    await user.click(screen.getByRole('option', { name: /Renewal/ }))
    fireEvent.change(screen.getByLabelText('Follow-up date'), { target: { value: '2026-12-10' } })
    await user.click(await screen.findByRole('checkbox', { name: 'Done' }))
    await user.click(save())
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(await screen.findByText('Activity saved')).toBeInTheDocument()
    expect(sent(fetch, 'POST', '/api/activities')[0]).toMatchObject({
      kind: 'call',
      description: 'Discussed pricing',
      contact_id: 10,
      deal_id: 7,
      follow_up_date: '2026-12-10',
      done: true,
    })
  })

  it('edits an activity, offering its own deal even if the contact no longer has it', async () => {
    const user = userEvent.setup()
    const logged = activity({
      id: 3,
      description: 'Sent the quote',
      kind: 'email',
      occurred_at: '2026-12-04T16:30:00',
      follow_up_date: '2026-12-08',
      done: true,
      deal_id: 99,
      deal_name: 'Old deal',
    })
    const fetch = serve((method) => (method === 'PUT' ? { status: 200, body: logged } : undefined))
    const onClose = vi.fn()
    renderForm(
      <ActivityFormPanel
        open
        activity={logged}
        link={{ contact_id: 10, deal_id: 99 }}
        deals={deals}
        onClose={onClose}
      />,
    )
    expect(screen.getByRole('dialog', { name: 'Edit activity' })).toBeInTheDocument()
    expect(screen.getByLabelText(/^Type/)).toHaveTextContent('Email')
    expect(screen.getByLabelText(/^Description/)).toHaveValue('Sent the quote')
    expect(screen.getByLabelText(/^When/)).toHaveValue('2026-12-04T16:30')
    expect(screen.getByLabelText('Deal')).toHaveTextContent('Old deal')
    expect(screen.getByRole('checkbox', { name: 'Done' })).toBeChecked()

    await user.click(screen.getByLabelText('Deal'))
    const options = screen.getAllByRole('option').map((o) => o.textContent)
    expect(options).toEqual([
      'No deal',
      'Old deal',
      expect.stringMatching(/^Renewal/),
      expect.stringMatching(/^Upsell/),
    ])
    await user.keyboard('{Escape}')

    await user.click(save())
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(sent(fetch, 'PUT', '/api/activities/3')[0]).toMatchObject({
      kind: 'email',
      deal_id: 99,
      follow_up_date: '2026-12-08',
      done: true,
    })
  })

  it('names an unnamed missing deal "Deal", and edits a stage change as a note', () => {
    const logged = activity({
      id: 4,
      description: 'Moved on',
      kind: 'stage_change',
      deal_id: 98,
      deal_name: null,
    })
    renderForm(
      <ActivityFormPanel
        open
        activity={logged}
        link={{ contact_id: 10, deal_id: 98 }}
        deals={deals}
        onClose={() => {}}
      />,
    )
    expect(screen.getByLabelText('Deal')).toHaveTextContent('Deal')
    expect(screen.getByLabelText(/^Type/)).toHaveTextContent('Note')
  })
})

// ---------------------------------------------------------------- delete dialog

describe('delete record dialog', () => {
  it('says what will happen, deletes, and closes', async () => {
    const user = userEvent.setup()
    let deleted = false
    const fetch = serve((method, url) => {
      if (url === '/api/organizations/1/delete-impact')
        return { status: 200, body: { name: 'Acme', contacts: 2, deals: 1 } }
      if (method === 'DELETE' && url === '/api/organizations/1') {
        deleted = true
        return { status: 204 }
      }
    })
    const onClose = vi.fn()
    renderForm(
      <DeleteRecordDialog
        kind="organizations"
        target={{ id: 1, name: 'Acme' }}
        onClose={onClose}
      />,
    )
    const dialog = screen.getByRole('alertdialog', { name: 'Delete Acme?' })
    expect(within(dialog).getByRole('button', { name: 'Delete' })).toBeDisabled()
    expect(
      await within(dialog).findByText('2 contacts and 1 deal will stay, with no organization.'),
    ).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(deleted).toBe(true)
    expect(await screen.findByText('Organization deleted')).toBeInTheDocument()
    expect(sent(fetch, 'DELETE', '/api/organizations/1')).toHaveLength(1)
  })

  it('leaves the record’s page instead of closing, when asked to', async () => {
    const user = userEvent.setup()
    serve((method, url) => {
      if (url.endsWith('/delete-impact')) return { status: 200, body: { name: 'Pilot' } }
      if (method === 'DELETE') return { status: 204 }
    })
    const onClose = vi.fn()
    const onDeleted = vi.fn()
    renderForm(
      <DeleteRecordDialog
        kind="deals"
        target={{ id: 5, name: 'Pilot' }}
        onClose={onClose}
        onDeleted={onDeleted}
      />,
    )
    expect(await screen.findByText('The main contact is not changed.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(onDeleted).toHaveBeenCalled())
    expect(onClose).not.toHaveBeenCalled()
    expect(await screen.findByText('Deal deleted')).toBeInTheDocument()
  })

  it('says why when the delete fails, and stays open', async () => {
    const user = userEvent.setup()
    serve((method, url) => {
      if (url.endsWith('/delete-impact')) return { status: 200, body: { name: 'Ana' } }
      if (method === 'DELETE') return { status: 409, body: { detail: 'It is in use' } }
    })
    const onClose = vi.fn()
    renderForm(
      <DeleteRecordDialog
        kind="contacts"
        target={{ id: 10, name: 'Ana Lima' }}
        onClose={onClose}
      />,
    )
    expect(
      await screen.findByText('No deals or activities are linked to them.'),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    expect(await screen.findByText('Not deleted. It is in use')).toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getByRole('alertdialog', { name: 'Delete Ana Lima?' })).toBeInTheDocument()
  })

  it('shows why the counts didn’t load', async () => {
    serve(() => ({ status: 400, body: { detail: 'Could not count' } }))
    renderForm(
      <DeleteRecordDialog kind="deals" target={{ id: 5, name: 'Pilot' }} onClose={() => {}} />,
    )
    expect(await screen.findByText('Could not count')).toBeInTheDocument()
  })

  it('is closed with no target, and keeps the name while closing', async () => {
    serve(() => ({ status: 200, body: { name: 'Acme' } }))
    const { rerender } = renderForm(
      <DeleteRecordDialog kind="organizations" target={null} onClose={() => {}} />,
    )
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    const wrap = (ui: ReactNode) => {
      const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
      return (
        <QueryClientProvider client={client}>
          <MemoryRouter>
            <Toasts>{ui}</Toasts>
          </MemoryRouter>
        </QueryClientProvider>
      )
    }
    rerender(
      wrap(
        <DeleteRecordDialog
          kind="organizations"
          target={{ id: 1, name: 'Acme' }}
          onClose={() => {}}
        />,
      ),
    )
    expect(await screen.findByRole('alertdialog', { name: 'Delete Acme?' })).toBeInTheDocument()
  })
})

// ---------------------------------------------------------------- timeline panel

describe('timeline panel', () => {
  const page = (items: Activity[], total = items.length) => ({
    status: 200,
    body: { items, total },
  })
  const call = activity({
    id: 1,
    description: 'Asked for a quote',
    follow_up_date: '2026-12-02',
  })
  const note = activity({
    id: 2,
    kind: 'note',
    description: 'Met at the fair',
    occurred_at: '2026-11-20T09:00:00',
  })

  it('shows a skeleton, then the entries', async () => {
    serve((_m, url) =>
      url.startsWith('/api/contacts/10/timeline') ? page([call, note]) : undefined,
    )
    renderForm(<TimelinePanel on="contact" id={10} link={{ contact_id: 10, deal_id: null }} />)
    expect(screen.getByRole('heading', { name: 'Timeline' })).toBeInTheDocument()
    expect(screen.getByLabelText('Loading')).toBeInTheDocument()
    expect(await screen.findByText('Asked for a quote')).toBeInTheDocument()
    expect(screen.getByText('Met at the fair')).toBeInTheDocument()
  })

  it('says why the timeline didn’t load', async () => {
    serve(() => ({ status: 400, body: { detail: 'Bad timeline' } }))
    renderForm(<TimelinePanel on="deal" id={5} link={{ contact_id: null, deal_id: 5 }} />)
    expect(await screen.findByText('Bad timeline')).toHaveClass('text-alert')
  })

  it('loads older entries on "Show more"', async () => {
    const user = userEvent.setup()
    const fetch = serve((_m, url) => {
      if (url.endsWith('offset=0')) return page([call], 2)
      if (url.endsWith('offset=1')) return page([note], 2)
    })
    renderForm(<TimelinePanel on="contact" id={10} link={{ contact_id: 10, deal_id: null }} />)
    await user.click(await screen.findByRole('button', { name: /Show more/ }))
    expect(await screen.findByText('Met at the fair')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Show more/ })).not.toBeInTheDocument()
    expect(sent(fetch, 'GET', '/api/contacts/10/timeline?limit=20&offset=1')).toHaveLength(1)
  })

  it('logs an activity on the record', async () => {
    const user = userEvent.setup()
    const fetch = serve((method, url) => {
      if (method === 'POST') return { status: 201, body: { id: 50 } }
      if (url.startsWith('/api/deals/5/timeline')) return page([])
    })
    renderForm(<TimelinePanel on="deal" id={5} link={{ contact_id: null, deal_id: 5 }} />)
    expect(await screen.findByText(/Nothing logged yet/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Log activity' }))
    const dialog = screen.getByRole('dialog', { name: 'Log activity' })
    await user.type(within(dialog).getByLabelText(/^Description/), 'Kick-off call')
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Log activity' })).not.toBeInTheDocument(),
    )
    expect(sent(fetch, 'POST', '/api/activities')[0]).toMatchObject({
      description: 'Kick-off call',
      deal_id: 5,
      contact_id: null,
    })
  })

  it('closes the Log activity form on Cancel', async () => {
    const user = userEvent.setup()
    serve(() => page([]))
    renderForm(<TimelinePanel on="deal" id={5} link={{ contact_id: null, deal_id: 5 }} />)
    await user.click(screen.getByRole('button', { name: 'Log activity' }))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('edits an entry, keeping what it’s linked to', async () => {
    const user = userEvent.setup()
    const onDeal = activity({ id: 6, description: 'Quote sent', deal_id: 7, deal_name: 'Renewal' })
    const fetch = serve((method, url) => {
      if (method === 'PUT') return { status: 200, body: onDeal }
      if (url.startsWith('/api/contacts/10/timeline')) return page([onDeal])
    })
    renderForm(
      <TimelinePanel
        on="contact"
        id={10}
        link={{ contact_id: 10, deal_id: null }}
        deals={[deal({ id: 7, name: 'Renewal' })]}
      />,
    )
    await user.click(await screen.findByRole('button', { name: 'Edit call: Quote sent' }))
    const dialog = screen.getByRole('dialog', { name: 'Edit activity' })
    await user.type(within(dialog).getByLabelText(/^Description/), ' by email')
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(sent(fetch, 'PUT', '/api/activities/6')[0]).toMatchObject({
      description: 'Quote sent by email',
      contact_id: 10,
      deal_id: 7,
    })
  })

  it('deletes an entry after asking, or keeps it on Cancel', async () => {
    const user = userEvent.setup()
    const fetch = serve((method, url) => {
      if (method === 'DELETE') return { status: 204 }
      if (url.startsWith('/api/contacts/10/timeline')) return page([call])
    })
    renderForm(<TimelinePanel on="contact" id={10} link={{ contact_id: 10, deal_id: null }} />)
    await user.click(await screen.findByRole('button', { name: 'Delete call: Asked for a quote' }))
    expect(screen.getByRole('alertdialog', { name: 'Delete this activity?' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(sent(fetch, 'DELETE', '/api/activities/1')).toHaveLength(0)

    await user.click(screen.getByRole('button', { name: 'Delete call: Asked for a quote' }))
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    expect(await screen.findByText('Activity deleted')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(sent(fetch, 'DELETE', '/api/activities/1')).toHaveLength(1)
  })

  it('says why an entry wasn’t deleted', async () => {
    const user = userEvent.setup()
    serve((method, url) => {
      if (method === 'DELETE') return { status: 409, body: { detail: 'Locked' } }
      if (url.startsWith('/api/contacts/10/timeline')) return page([call])
    })
    renderForm(<TimelinePanel on="contact" id={10} link={{ contact_id: 10, deal_id: null }} />)
    await user.click(await screen.findByRole('button', { name: 'Delete call: Asked for a quote' }))
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    expect(await screen.findByText('Not deleted. Locked')).toBeInTheDocument()
    expect(screen.getByRole('alertdialog')).toBeInTheDocument()
  })

  it('ticks and unticks a follow-up, saying so', async () => {
    const user = userEvent.setup()
    let done = false
    const fetch = serve((method, url, body) => {
      if (method === 'PATCH') {
        done = (body as { done: boolean }).done
        return { status: 200, body: { ...call, done } }
      }
      if (url.startsWith('/api/contacts/10/timeline')) return page([{ ...call, done }])
    })
    renderForm(<TimelinePanel on="contact" id={10} link={{ contact_id: 10, deal_id: null }} />)
    await user.click(await screen.findByRole('checkbox', { name: 'Done: Asked for a quote' }))
    expect(await screen.findByText('Follow-up done')).toBeInTheDocument()
    await waitFor(() =>
      expect(screen.getByRole('checkbox', { name: 'Done: Asked for a quote' })).toBeChecked(),
    )
    await user.click(screen.getByRole('checkbox', { name: 'Done: Asked for a quote' }))
    expect(await screen.findByText('Follow-up not done')).toBeInTheDocument()
    expect(sent(fetch, 'PATCH', '/api/activities/1/done')).toEqual([
      { done: true },
      { done: false },
    ])
  })

  it('says why a follow-up wasn’t ticked, and unticks it again', async () => {
    const user = userEvent.setup()
    serve((method, url) => {
      if (method === 'PATCH') return { status: 400, body: { detail: 'No follow-up' } }
      if (url.startsWith('/api/contacts/10/timeline')) return page([call])
    })
    renderForm(<TimelinePanel on="contact" id={10} link={{ contact_id: 10, deal_id: null }} />)
    await user.click(await screen.findByRole('checkbox', { name: 'Done: Asked for a quote' }))
    expect(await screen.findByText('Not saved. No follow-up')).toBeInTheDocument()
    await waitFor(() =>
      expect(screen.getByRole('checkbox', { name: 'Done: Asked for a quote' })).not.toBeChecked(),
    )
  })
})
