/** F-DASH: the dashboard page, rendered in jsdom with the figures it shows already loaded. */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { keys, type Activity, type Dashboard as DashboardData, type Meta } from './api'
import Dashboard from './Dashboard'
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
      fill: `#00000${i}`,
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

function activity(fields: Partial<Activity> & { id: number; description: string }): Activity {
  return {
    kind: 'note',
    occurred_at: `${TODAY}T10:42:00`,
    follow_up_date: null,
    done: false,
    from_stage: null,
    to_stage: null,
    contact_id: null,
    contact_name: null,
    deal_id: null,
    deal_name: null,
    organization_name: null,
    ...fields,
  }
}

const followUps: Activity[] = [
  activity({
    id: 1,
    kind: 'call',
    description: 'Chase the contract',
    follow_up_date: '2026-12-02',
    deal_id: 7,
    deal_name: 'Acme renewal',
    organization_name: 'Acme',
  }),
  activity({
    id: 2,
    description: 'Send the deck',
    follow_up_date: TODAY,
    contact_id: 10,
    contact_name: 'Ana Lima',
  }),
  activity({
    id: 3,
    kind: 'email',
    description: 'Check in',
    follow_up_date: '2026-12-07',
    organization_name: 'Beta Labs',
  }),
  activity({ id: 4, description: 'Plan the call', follow_up_date: '2026-12-04' }),
]

const recent: Activity[] = [
  activity({
    id: 20,
    kind: 'stage_change',
    description: 'Moved from Proposal to Negotiation',
    occurred_at: `${TODAY}T09:15:00`,
    deal_id: 7,
    deal_name: 'Acme renewal',
    organization_name: 'Acme',
  }),
  activity({
    id: 21,
    kind: 'stage_change',
    description: 'Moved from Proposal to Somewhere else',
    occurred_at: '2026-12-04T16:30:00',
  }),
  activity({
    id: 22,
    kind: 'email',
    description: 'Sent the quote',
    occurred_at: '2026-12-01T15:10:00',
    contact_id: 10,
    contact_name: 'Ana Lima',
    organization_name: 'Acme',
  }),
]

const dashboard: DashboardData = {
  today: TODAY,
  open: { count: 12, value: 345_000, late: 2 },
  expected_revenue: 123_456,
  won_this_month: { count: 1, value: 40_000 },
  won_last_month: { count: 3, value: 90_000 },
  win_rate: { won: 6, lost: 2, percent: 75.4 },
  monthly: [
    { month: '2026-10', won_value: 50_000, won_count: 2, lost_count: 1 },
    { month: '2026-11', won_value: 90_000, won_count: 3, lost_count: 0 },
    { month: '2026-12', won_value: 40_000, won_count: 1, lost_count: 1 },
  ],
  forecast: [
    { month: '2027-01', expected: 60_000 },
    { month: '2027-02', expected: 30_000 },
  ],
  funnel: [
    { stage: 'new', count: 20, value: 500_000, conversion: null },
    { stage: 'qualified', count: 10, value: 250_000, conversion: 50 },
    { stage: 'won', count: 4, value: 100_000, conversion: 40.4 },
  ],
  follow_ups: followUps,
  follow_ups_overdue: 2,
  recent_activity: recent,
}

/** Gives every element a size, so Recharts draws its charts in jsdom. */
beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    x: 0,
    y: 0,
    top: 0,
    left: 0,
    right: 600,
    bottom: 320,
    width: 600,
    height: 320,
    toJSON: () => ({}),
  })
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(600)
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(320)
})

afterEach(() => vi.restoreAllMocks())

/** Answers every request with `status` and `body`. */
function answerWith(status: number, body: unknown) {
  return vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async () => new Response(JSON.stringify(body), { status }))
}

function renderDashboard(data: DashboardData | null = dashboard) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  })
  client.setQueryData(keys.meta, meta)
  if (data) client.setQueryData(keys.dashboard, data)
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/']}>
        <Toasts>
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/pipeline" element={<h1>Pipeline page</h1>} />
          </Routes>
        </Toasts>
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return client
}

const table = (caption: string) => screen.getByRole('table', { name: caption }) as HTMLTableElement

const rowTexts = (t: HTMLTableElement) =>
  [...t.tBodies[0].rows].map((row) => [...row.cells].map((cell) => cell.textContent))

const figuresBlock = () =>
  screen
    .getByRole('region', { name: 'Headline figures and revenue' })
    .querySelector<HTMLElement>('.figures')!

describe('dashboard page', () => {
  it('shows the title and today, and the headline figures', () => {
    renderDashboard()
    expect(screen.getByRole('heading', { level: 1, name: 'Sales at a glance' })).toBeVisible()
    expect(screen.getByText('Saturday 5 December 2026')).toBeVisible()

    const figures = figuresBlock()
    expect(within(figures).getByText('$345,000')).toBeVisible()
    expect(within(figures).getByText('12 open deals')).toBeVisible()
    expect(within(figures).getByText('2 late')).toBeVisible()
    expect(within(figures).getByText('$123,456')).toBeVisible()
    expect(within(figures).getByText('$40,000')).toBeVisible()
    expect(within(figures).getByText('1 deal · last month $90,000')).toBeVisible()
    expect(within(figures).getByText('75%')).toBeVisible()
    expect(within(figures).getByText('6 won, 2 lost in 12 months')).toBeVisible()
  })

  it('shows no late badge and a dash for the win rate when nothing has closed', () => {
    renderDashboard({
      ...dashboard,
      open: { count: 1, value: 1000, late: 0 },
      win_rate: { won: 0, lost: 0, percent: null },
    })
    const figures = figuresBlock()
    expect(within(figures).getByText('1 open deal')).toBeVisible()
    expect(within(figures).queryByText(/late/)).not.toBeInTheDocument()
    expect(within(figures).getByText('–')).toBeVisible()
    expect(within(figures).getByText('No deals closed in 12 months')).toBeVisible()
  })

  it('shows skeletons while the figures load', () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => new Promise(() => {}))
    renderDashboard(null)
    expect(screen.getByRole('heading', { name: 'Sales at a glance' })).toBeVisible()
    expect(document.querySelector('[aria-busy="true"]')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Sales funnel' })).not.toBeInTheDocument()
  })

  it('shows the error and fetches again on retry', async () => {
    const fetch = answerWith(400, { detail: 'Bad dashboard request' })
    renderDashboard(null)
    expect(await screen.findByText("This page didn't load")).toBeVisible()
    expect(screen.getByText('Bad dashboard request')).toBeVisible()

    fetch.mockImplementation(async () => new Response(JSON.stringify(dashboard), { status: 200 }))
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByRole('heading', { name: 'Sales funnel' })).toBeVisible()
    expect(fetch).toHaveBeenLastCalledWith('/api/dashboard', expect.anything())
  })
})

describe('revenue chart', () => {
  it('lists won and expected revenue by month for screen readers', () => {
    renderDashboard()
    const t = table('Revenue won by month, and expected from open deals')
    expect(rowTexts(t)).toEqual([
      ['Oct 2026', '$50,000', ''],
      ['Nov 2026', '$90,000', ''],
      ['Dec 2026', '$40,000', ''],
      ['Jan 2027', '', '$60,000'],
      ['Feb 2027', '', '$30,000'],
    ])
  })

  it('draws the won line, the dashed expected line and a band behind the forecast', () => {
    renderDashboard()
    const hero = screen.getByRole('region', { name: 'Headline figures and revenue' })
    expect(within(hero).getByText('Revenue won by month')).toBeVisible()
    const svg = hero.querySelector('svg.recharts-surface')!
    expect(svg).toBeInTheDocument()
    // Colours are tokens, so the chart follows light and dark mode (spec §6.6).
    expect(svg.querySelector('.recharts-area-curve')).toHaveAttribute(
      'stroke',
      'var(--primary-ink)',
    )
    expect(svg.querySelector('.recharts-line-curve')).toHaveAttribute('stroke', 'var(--info)')
    expect(svg.querySelector('.recharts-cartesian-grid line')).toHaveAttribute(
      'stroke',
      'var(--line)',
    )
    expect(svg.querySelector('.recharts-cartesian-axis-tick-value')).toHaveAttribute(
      'fill',
      'var(--ink-muted)',
    )
    expect(svg.querySelector('stop')).toHaveAttribute('stop-color', 'var(--primary)')
    expect(svg.innerHTML).not.toMatch(/#[0-9a-f]{3,6}\b/i)
    expect(svg.querySelector('.recharts-line-curve')).toHaveAttribute('stroke-dasharray', '5 6')
    // The pale forecast band.
    expect(svg.querySelector('rect[rx="6"]')).toBeInTheDocument()
  })

  it('shows the won figure, then the expected figure, in the tooltip', async () => {
    renderDashboard()
    const hero = screen.getByRole('region', { name: 'Headline figures and revenue' })
    const svg = hero.querySelector<SVGElement>('svg.recharts-surface')!
    act(() => svg.focus())
    await waitFor(() =>
      expect(hero.querySelector('.chart-tooltip-label')).toHaveTextContent('Oct 2026'),
    )
    expect(hero.querySelector('.chart-tooltip-value')).toHaveTextContent('$50,000 won')

    for (let i = 0; i < 3; i++) fireEvent.keyDown(svg, { key: 'ArrowRight' })
    await waitFor(() =>
      expect(hero.querySelector('.chart-tooltip-label')).toHaveTextContent('Jan 2027'),
    )
    expect(hero.querySelector('.chart-tooltip-value')).toHaveTextContent('$60,000 expected')
  })

  it('draws no forecast band when there is no forecast', () => {
    renderDashboard({ ...dashboard, forecast: [] })
    const hero = screen.getByRole('region', { name: 'Headline figures and revenue' })
    expect(hero.querySelector('svg rect[rx="6"]')).not.toBeInTheDocument()
    expect(rowTexts(table('Revenue won by month, and expected from open deals'))).toHaveLength(3)
  })
})

describe('sales funnel', () => {
  it('shows each stage with its deals, value and share of the stage before', () => {
    renderDashboard()
    const funnel = screen.getByRole('region', { name: 'Sales funnel' })
    expect(rowTexts(table('Sales funnel: value reaching each stage'))).toEqual([
      ['New', '20', '$500,000', 'Every deal'],
      ['Qualified', '10', '$250,000', '50% of previous'],
      ['Won', '4', '$100,000', '40% of previous'],
    ])
    expect(within(funnel).getByText('20 deals')).toBeVisible()
    expect(within(funnel).getAllByText('Every deal').length).toBeGreaterThan(0)
  })

  it("draws a layer per stage in the stage's token, not the API's colour", () => {
    renderDashboard()
    const funnel = screen.getByRole('region', { name: 'Sales funnel' })
    const layers = funnel.querySelectorAll('svg path[stroke-linejoin="round"]')
    expect([...layers].map((p) => p.getAttribute('fill'))).toEqual([
      'var(--stage-new)',
      'var(--stage-qualified)',
      'var(--stage-won)',
    ])
  })

  it('shows a stage in the tooltip', async () => {
    renderDashboard()
    const funnel = screen.getByRole('region', { name: 'Sales funnel' })
    const layer = funnel.querySelectorAll('.recharts-funnel-trapezoid')[1]
    fireEvent.mouseEnter(layer)
    await waitFor(() =>
      expect(funnel.querySelector('.chart-tooltip-label')).toHaveTextContent('Qualified'),
    )
    expect([...funnel.querySelectorAll('.chart-tooltip-value')].map((v) => v.textContent)).toEqual([
      '$250,000 · 10 deals',
      '50% of previous',
    ])
  })

  it('opens the pipeline when the chart is clicked', async () => {
    renderDashboard()
    const funnel = screen.getByRole('region', { name: 'Sales funnel' })
    fireEvent.click(funnel.querySelector('.recharts-wrapper')!)
    expect(await screen.findByRole('heading', { name: 'Pipeline page' })).toBeVisible()
  })

  it('has a link to the pipeline', async () => {
    renderDashboard()
    await userEvent.click(screen.getByRole('link', { name: 'Open the pipeline' }))
    expect(await screen.findByRole('heading', { name: 'Pipeline page' })).toBeVisible()
  })
})

describe('deals won and lost', () => {
  it('lists deals won and lost each month for screen readers', () => {
    renderDashboard()
    expect(rowTexts(table('Deals won and lost each month'))).toEqual([
      ['Oct 2026', '2', '1'],
      ['Nov 2026', '3', '0'],
      ['Dec 2026', '1', '1'],
    ])
  })

  it('draws won bars in Sea Green and lost bars in slate, as tokens', () => {
    renderDashboard()
    const panel = screen.getByRole('region', { name: 'Deals won and lost' })
    const fills = [...panel.querySelectorAll('.recharts-bar-rectangle path')].map((p) =>
      p.getAttribute('fill'),
    )
    expect(new Set(fills)).toEqual(new Set(['var(--primary)', 'var(--neutral)']))
    expect(panel.querySelector('svg')!.innerHTML).not.toMatch(/#[0-9a-f]{3,6}\b/i)
  })

  it('shows the month in the tooltip', async () => {
    renderDashboard()
    const panel = screen.getByRole('region', { name: 'Deals won and lost' })
    const svg = panel.querySelector<SVGElement>('svg.recharts-surface')!
    act(() => svg.focus())
    fireEvent.keyDown(svg, { key: 'ArrowRight' })
    await waitFor(() =>
      expect(panel.querySelector('.chart-tooltip-label')).toHaveTextContent('Nov 2026'),
    )
    expect(panel.querySelector('.chart-tooltip-value')).toHaveTextContent('3 won · 0 lost')
  })
})

describe('follow-ups', () => {
  const panel = () => screen.getByRole('region', { name: 'Follow-ups' })
  const item = (text: string) => within(panel()).getByText(text).closest('li')!

  it('counts overdue and coming follow-ups', () => {
    renderDashboard()
    expect(within(panel()).getByText('2 overdue')).toBeVisible()
    expect(panel().querySelector('.panel-sub')).toHaveTextContent(
      '2 overdue and 2 due in the next 7 days',
    )
  })

  it('shows when each is due, and marks the overdue ones', () => {
    renderDashboard()
    expect(item('Chase the contract')).toHaveClass('follow-up-overdue')
    expect(item('Chase the contract')).toHaveTextContent('Wed 2 Dec · 3 days overdue')
    expect(item('Plan the call')).toHaveTextContent('Fri 4 Dec · 1 day overdue')
    expect(item('Send the deck')).not.toHaveClass('follow-up-overdue')
    expect(item('Send the deck')).toHaveTextContent('Today')
    expect(item('Check in')).toHaveTextContent('Mon 7 Dec')
  })

  it('links each to its deal or contact, then its organization', () => {
    renderDashboard()
    expect(
      within(item('Chase the contract')).getByRole('link', { name: 'Acme renewal' }),
    ).toHaveAttribute('href', '/deals/7')
    expect(item('Chase the contract')).toHaveTextContent('Acme renewal · Acme')
    expect(within(item('Send the deck')).getByRole('link', { name: 'Ana Lima' })).toHaveAttribute(
      'href',
      '/contacts/10',
    )
    expect(within(item('Check in')).queryByRole('link')).not.toBeInTheDocument()
    expect(item('Check in').querySelector('.follow-up-sub')).toHaveTextContent(/^Beta Labs$/)
  })

  it('counts only overdue follow-ups when none are coming', () => {
    renderDashboard({
      ...dashboard,
      follow_ups: [followUps[0]],
      follow_ups_overdue: 1,
    })
    expect(panel().querySelector('.panel-sub')).toHaveTextContent(/^1 overdue$/)
  })

  it('says when nothing is due', () => {
    renderDashboard({ ...dashboard, follow_ups: [], follow_ups_overdue: 0 })
    expect(within(panel()).getByText('0 due in the next 7 days')).toBeVisible()
    expect(within(panel()).getByText('No follow-ups due this week.')).toBeVisible()
  })

  it('marks a follow-up done, drops it and says so', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      const body = String(url).endsWith('/dashboard')
        ? { ...dashboard, follow_ups: followUps.slice(1), follow_ups_overdue: 1 }
        : { ...followUps[0], done: true }
      return new Response(JSON.stringify(body), { status: 200 })
    })
    renderDashboard()
    await userEvent.click(screen.getByRole('checkbox', { name: 'Done: Chase the contract' }))
    expect(await screen.findByText('Follow-up done')).toBeVisible()
    expect(within(panel()).queryByText('Chase the contract')).not.toBeInTheDocument()
    expect(fetch).toHaveBeenCalledWith(
      '/api/activities/1/done',
      expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ done: true }) }),
    )
  })

  it('puts the follow-up back and says why when saving fails', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) =>
      String(url).endsWith('/dashboard')
        ? new Response(JSON.stringify(dashboard), { status: 200 })
        : new Response(JSON.stringify({ detail: 'Already changed' }), { status: 409 }),
    )
    renderDashboard()
    await userEvent.click(screen.getByRole('checkbox', { name: 'Done: Chase the contract' }))
    expect(await screen.findByText('Not saved. Already changed')).toBeVisible()
    expect(within(panel()).getByText('Chase the contract')).toBeVisible()
  })
})

describe('recent activity', () => {
  const panel = () => screen.getByRole('region', { name: 'Recent activity' })

  it('shows each activity with when it happened and what it is about', () => {
    renderDashboard()
    const rows = within(panel()).getAllByRole('listitem')
    expect(rows).toHaveLength(3)

    expect(within(rows[0]).getByText('Today 09:15')).toHaveAttribute(
      'datetime',
      `${TODAY}T09:15:00`,
    )
    expect(within(rows[0]).getByText('Negotiation')).toHaveClass('pill', 'stage-negotiation')
    expect(rows[0]).toHaveTextContent('Moved to Negotiation from Proposal')
    expect(within(rows[0]).getByRole('link', { name: 'Acme renewal' })).toHaveAttribute(
      'href',
      '/deals/7',
    )

    // A stage the app doesn't know is shown as written.
    expect(within(rows[1]).getByText('Yesterday, 16:30')).toBeVisible()
    expect(rows[1]).toHaveTextContent('Stage change: Moved from Proposal to Somewhere else')
    expect(rows[1].querySelector('.pill')).not.toBeInTheDocument()

    expect(within(rows[2]).getByText('1 Dec, 15:10')).toBeVisible()
    expect(rows[2]).toHaveTextContent('Email: Sent the quote')
    expect(rows[2]).toHaveTextContent('Ana Lima · Acme')
  })

  it('says when nothing has been logged', () => {
    renderDashboard({ ...dashboard, recent_activity: [] })
    expect(within(panel()).getByText('Nothing logged yet.')).toBeVisible()
  })
})
