/** F-FORMS: the forms in forms.tsx, rendered in jsdom with the lists they need already loaded. */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Tooltip } from 'radix-ui'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { keys, type Contact, type Meta, type OrganizationRow } from './api'
import { ActivityFormPanel, ContactFormPanel, DealFormPanel, contactOptions } from './forms'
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
  {
    id: 2,
    name: 'Beta Labs',
    website: null,
    industry: 'Health',
    notes: null,
    contact_count: 2,
    open_deal_count: 0,
    open_value: 0,
  },
]

const contacts: Contact[] = [
  {
    id: 10,
    name: 'Ana Lima',
    email: null,
    phone: null,
    job_title: null,
    organization_id: 1,
    organization_name: 'Acme',
    status: 'lead',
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
  {
    id: 12,
    name: 'Cy Diaz',
    email: null,
    phone: null,
    job_title: null,
    organization_id: null,
    organization_name: null,
    status: 'customer',
  },
  {
    id: 13,
    name: 'Di Evans',
    email: null,
    phone: null,
    job_title: null,
    organization_id: 2,
    organization_name: 'Beta Labs',
    status: 'qualified',
  },
]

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

/** Answers every request with `status` and `body`, and records what was sent. */
function answerWith(status: number, body: unknown) {
  return vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async () => new Response(JSON.stringify(body), { status }))
}

afterEach(() => vi.restoreAllMocks())

async function chooseStage(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click(screen.getByLabelText(/^Stage/))
  await user.click(await screen.findByRole('option', { name }))
}

describe('deal form', () => {
  const probability = () => screen.getByLabelText('Probability (%)')

  it('fills in the probability on choosing a stage, and again on a new stage', async () => {
    const user = userEvent.setup()
    renderForm(<DealFormPanel open defaults={{ stage: 'new' }} onClose={() => {}} />)
    expect(screen.getByRole('dialog', { name: 'New deal' })).toBeInTheDocument()
    expect(probability()).toHaveValue('10')

    await chooseStage(user, 'Proposal')
    expect(probability()).toHaveValue('50')

    // A probability typed by hand is kept until the stage changes again.
    await user.clear(probability())
    await user.type(probability(), '35')
    expect(probability()).toHaveValue('35')
    await chooseStage(user, 'Won')
    expect(probability()).toHaveValue('100')
  })

  it('starts at the stage it was added from', () => {
    renderForm(<DealFormPanel open defaults={{ stage: 'negotiation' }} onClose={() => {}} />)
    expect(screen.getByLabelText(/^Stage/)).toHaveTextContent('Negotiation')
    expect(probability()).toHaveValue('75')
  })

  it('lists the chosen organization’s contacts first', async () => {
    const user = userEvent.setup()
    renderForm(
      <DealFormPanel open defaults={{ stage: 'new', organization_id: 2 }} onClose={() => {}} />,
    )
    await user.click(screen.getByLabelText('Main contact'))
    const list = screen.getByRole('listbox')
    const options = within(list)
      .getAllByRole('option')
      .map((o) => o.textContent)
    expect(options.slice(0, 3)).toEqual([
      'No main contact',
      'Bo ChenBeta Labs',
      'Di EvansBeta Labs',
    ])
    expect(within(list).getByText('At Beta Labs')).toBeInTheDocument()
    expect(within(list).getByText('Everyone else')).toBeInTheDocument()
  })

  it('focuses the first bad field when Save has errors, and says why', async () => {
    const user = userEvent.setup()
    const fetch = answerWith(201, {})
    renderForm(<DealFormPanel open defaults={{ stage: 'new' }} onClose={() => {}} />)
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(screen.getByLabelText(/^Name/)).toHaveFocus()
    expect(screen.getByText('Enter a name')).toBeInTheDocument()
    expect(screen.getByText('Enter a value')).toBeInTheDocument()
    expect(screen.getByLabelText(/^Name/)).toHaveAttribute('aria-invalid', 'true')

    await user.type(screen.getByLabelText(/^Name/), 'Renewal')
    await user.type(screen.getByLabelText(/^Value/), '12.50')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(screen.getByLabelText(/^Value/)).toHaveFocus()
    expect(screen.getByText('Enter a whole number of dollars, 0 or more')).toBeInTheDocument()
    expect(fetch).not.toHaveBeenCalled()
  })
})

describe('contact form', () => {
  it('groups the main contacts: the organization’s first, then everyone else', () => {
    const options = contactOptions(contacts, '1', 'Acme')
    expect(options.map((o) => [o.label, o.group])).toEqual([
      ['Ana Lima', 'At Acme'],
      ['Bo Chen', 'Everyone else'],
      ['Cy Diaz', 'Everyone else'],
      ['Di Evans', 'Everyone else'],
    ])
    expect(contactOptions(contacts, '').every((o) => o.group === undefined)).toBe(true)
  })

  it('shows the backend’s 422 message under its field', async () => {
    const user = userEvent.setup()
    const fetch = answerWith(422, {
      detail: 'Some fields need fixing',
      errors: { email: 'That email is already used by Ana Lima' },
    })
    const onClose = vi.fn()
    renderForm(<ContactFormPanel open onClose={onClose} />)
    await user.type(screen.getByLabelText(/^Name/), 'Ana Lima')
    await user.type(screen.getByLabelText('Email'), 'ana@acme.com')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByText('That email is already used by Ana Lima')).toBeInTheDocument()
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByLabelText('Email')).toHaveFocus()
    expect(onClose).not.toHaveBeenCalled()
    const [url, init] = fetch.mock.calls[0]
    expect(url).toBe('/api/contacts')
    expect(JSON.parse(String(init?.body))).toMatchObject({
      name: 'Ana Lima',
      email: 'ana@acme.com',
      status: 'lead',
      organization_id: null,
    })
  })

  it('says so in a message when a save fails for another reason', async () => {
    const user = userEvent.setup()
    answerWith(500, { detail: 'Something went wrong. Nothing was saved.' })
    const onClose = vi.fn()
    renderForm(<ContactFormPanel open onClose={onClose} />)
    await user.type(screen.getByLabelText(/^Name/), 'Ana Lima')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByText(/Not saved\. Something went wrong/)).toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('refuses a bad email before sending', async () => {
    const user = userEvent.setup()
    const fetch = answerWith(201, {})
    renderForm(<ContactFormPanel open onClose={() => {}} />)
    await user.type(screen.getByLabelText(/^Name/), 'Ana Lima')
    await user.type(screen.getByLabelText('Email'), 'ana@acme')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(screen.getByText('Enter an email like name@company.com')).toBeInTheDocument()
    expect(screen.getByLabelText('Email')).toHaveFocus()
    expect(fetch).not.toHaveBeenCalled()
  })
})

describe('activity form', () => {
  it('shows Done only with a follow-up date', async () => {
    renderForm(
      <ActivityFormPanel open link={{ contact_id: 10, deal_id: null }} onClose={() => {}} />,
    )
    expect(screen.getByRole('dialog', { name: 'Log activity' })).toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: 'Done' })).not.toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Follow-up date'), { target: { value: '2026-12-10' } })
    expect(await screen.findByRole('checkbox', { name: 'Done' })).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Follow-up date'), { target: { value: '' } })
    await waitFor(() =>
      expect(screen.queryByRole('checkbox', { name: 'Done' })).not.toBeInTheDocument(),
    )
  })

  it('starts at today, with the time of day, and sends the link', async () => {
    const user = userEvent.setup()
    const fetch = answerWith(201, { id: 1 })
    const onClose = vi.fn()
    renderForm(
      <ActivityFormPanel open link={{ contact_id: 10, deal_id: null }} onClose={onClose} />,
    )
    expect(String((screen.getByLabelText(/^When/) as HTMLInputElement).value)).toMatch(
      /^2026-12-05T\d\d:\d\d$/,
    )
    await user.type(screen.getByLabelText(/^Description/), 'Called about the renewal')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(JSON.parse(String(fetch.mock.calls[0][1]?.body))).toMatchObject({
      kind: 'note',
      description: 'Called about the renewal',
      contact_id: 10,
      deal_id: null,
      follow_up_date: null,
      done: false,
    })
  })
})
