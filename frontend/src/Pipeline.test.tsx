/** R-PIPE: the pipeline board, rendered in jsdom with a stubbed server and a stubbed layout. */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Tooltip } from 'radix-ui'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import { keys, type Board, type Deal, type Meta, type StageKey } from './api'
import { applyMove } from './lib'
import Pipeline from './Pipeline'
import { Toasts } from './ui'

const STAGE_KEYS = ['new', 'qualified', 'proposal', 'negotiation', 'won', 'lost'] as const

const meta: Meta = {
  today: '2026-12-05',
  stages: STAGE_KEYS.map((key, i) => ({
    key,
    name: key[0].toUpperCase() + key.slice(1),
    probability: [10, 25, 50, 75, 100, 0][i],
    open: i < 4,
    fill: '#000',
    ink: '#000',
    tint: '#fff',
  })),
  statuses: [{ key: 'lead', name: 'Lead' }],
  kinds: [{ key: 'note', name: 'Note' }],
}

function deal(id: number, name: string, stage: StageKey, extra: Partial<Deal> = {}): Deal {
  return {
    id,
    name,
    organization_id: null,
    organization_name: null,
    contact_id: null,
    contact_name: null,
    stage,
    value: 1000,
    probability: 10,
    close_date: null,
    position: id,
    furthest_stage: stage,
    is_late: false,
    expected_revenue: 100,
    ...extra,
  }
}

function makeBoard(): Board {
  const columns: Record<StageKey, Deal[]> = {
    new: [
      deal(1, 'Alpha rollout', 'new', {
        organization_name: 'Acme',
        contact_name: 'Ana Lima',
        value: 12500,
        probability: 10,
        close_date: '2026-11-30',
        is_late: true,
      }),
      deal(2, 'Beta pilot', 'new', { value: 3000, close_date: '2027-01-15' }),
    ],
    qualified: [deal(3, 'Gamma renewal', 'qualified', { value: 5000, probability: 25 })],
    proposal: [],
    negotiation: [],
    won: [
      deal(4, 'Delta deal', 'won', {
        organization_name: 'Delta Co',
        close_date: '2026-12-01',
        value: 8000,
        probability: 100,
      }),
    ],
    lost: [deal(5, 'Epsilon bid', 'lost', { value: 700, probability: 0 })],
  }
  return {
    today: meta.today,
    closed_since: '2026-11-05',
    columns: STAGE_KEYS.map((stage) => {
      const deals = columns[stage]
      const value = deals.reduce((sum, d) => sum + d.value, 0)
      return { stage, deals, count: deals.length, value, expected: value / 10 }
    }),
    totals: { count: 3, value: 20500, expected: 2050, late: 1 },
  }
}

// ---------------------------------------------------------------- a fake server

type Handler = (path: string, init: RequestInit | undefined) => { status: number; body: unknown }

let handler: Handler
let fetchSpy: MockInstance<typeof fetch>

function serve(next: Handler) {
  handler = next
}

/**
 * Serves `board` for the pipeline. A move answers with `move`'s status; when that's a success,
 * the served board changes the way the real server's would.
 */
function boardServer(board: Board, move: { status: number; body?: unknown } = { status: 200 }) {
  serve((path, init) => {
    if (init?.method === 'POST' && path.endsWith('/move')) {
      if (move.status !== 200) return { status: move.status, body: move.body }
      const dealId = Number(path.split('/')[3])
      const sent = JSON.parse(String(init.body)) as {
        stage: StageKey
        before_id: number | null
        after_id: number | null
      }
      const moved = { dealId, stage: sent.stage, beforeId: sent.before_id, afterId: sent.after_id }
      board = applyMove(board, moved, meta.today)
      const saved = board.columns.flatMap((c) => c.deals).find((d) => d.id === dealId)
      return { status: 200, body: saved }
    }
    if (path === '/api/pipeline') return { status: 200, body: board }
    if (path === '/api/meta') return { status: 200, body: meta }
    return { status: 200, body: [] }
  })
}

const moveCalls = () =>
  fetchSpy.mock.calls
    .filter(([, init]) => init?.method === 'POST')
    .map(([url, init]) => ({ url: String(url), body: JSON.parse(String(init?.body)) as unknown }))

beforeEach(() => {
  boardServer(makeBoard())
  fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const { status, body } = handler(String(input), init)
    return new Response(JSON.stringify(body), { status })
  })
})

afterEach(() => vi.restoreAllMocks())

// ---------------------------------------------------------------- a fake layout

/**
 * jsdom has no layout, so boxes are worked out from the DOM: the board is 1200×800 at the top
 * left, each column is 190 px wide on a 200 px pitch, each list runs from y=100 to y=700, and
 * each card is 80 px tall on a 100 px pitch from the top of its list.
 */
const BOARD = { left: 0, top: 0, width: 1200, height: 800 }
const columnLeft = (stage: StageKey) => STAGE_KEYS.indexOf(stage) * 200
const cardY = (index: number) => 100 + index * 100

function rect(left: number, top: number, width: number, height: number): DOMRect {
  return {
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
    x: left,
    y: top,
    toJSON: () => ({}),
  }
}

function layout(this: Element): DOMRect {
  const el = this as HTMLElement
  const column = el.closest<HTMLElement>('[data-column]')
  const left = column ? columnLeft(column.dataset.column as StageKey) : 0
  if (el.classList.contains('board')) return rect(BOARD.left, BOARD.top, BOARD.width, BOARD.height)
  if (el.dataset.column) return rect(left, 0, 190, 800)
  if (el.classList.contains('cards')) return rect(left, 100, 190, 600)
  if (el.dataset.dealId && el.parentElement) {
    const index = [...el.parentElement.children].indexOf(el)
    return rect(left, cardY(index), 190, 80)
  }
  return rect(0, 0, 0, 0)
}

beforeEach(() => {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(layout)
})

// ---------------------------------------------------------------- rendering

function renderPipeline(board: Board | null = makeBoard()) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  })
  client.setQueryData(keys.meta, meta)
  if (board) client.setQueryData(keys.pipeline, board)
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <Tooltip.Provider>
          <Toasts>
            <Routes>
              <Route path="/" element={<Pipeline />} />
              <Route path="/deals/:id" element={<h1>Deal page</h1>} />
            </Routes>
          </Toasts>
        </Tooltip.Provider>
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return client
}

const column = (name: string) => screen.getByRole('region', { name: new RegExp(`^${name}`) })
const list = (name: string) => screen.getByRole('list', { name: `${name} deals` })
const cardNames = (name: string) =>
  within(list(name))
    .queryAllByRole('link')
    .map((a) => a.textContent)
const card = (name: string) => screen.getByRole('link', { name }).closest('li')!

// ---------------------------------------------------------------- dragging

const press = (el: Element, x: number, y: number) =>
  fireEvent.pointerDown(el, { isPrimary: true, button: 0, clientX: x, clientY: y })
const moveTo = (x: number, y: number) =>
  fireEvent.pointerMove(document, { isPrimary: true, clientX: x, clientY: y })
const release = (x: number, y: number) =>
  fireEvent.pointerUp(document, { isPrimary: true, clientX: x, clientY: y })

/** Picks up the named card, moves it to (x, y) and returns once the lifted copy is shown. */
async function lift(name: string, x: number, y: number) {
  const el = card(name)
  const box = el.getBoundingClientRect()
  press(el, box.left + 20, box.top + 20)
  moveTo(box.left + 40, box.top + 40) // past the 5 px activation distance
  await waitFor(() => expect(document.querySelector('.lifted')).not.toBeNull())
  moveTo(x, y)
}

async function drag(name: string, x: number, y: number) {
  await lift(name, x, y)
  release(x, y)
  await waitFor(() => expect(document.querySelector('.lifted')).toBeNull())
}

describe('pipeline board', () => {
  it('shows the totals, every stage and its deals', () => {
    renderPipeline()

    const summary = screen.getByRole('region', { name: 'Open deals' })
    expect(within(summary).getByText('3')).toBeInTheDocument()
    expect(within(summary).getByText('$20,500')).toBeInTheDocument()
    expect(within(summary).getByText('$2,050')).toBeInTheDocument()
    expect(within(summary).getByText('1 deal')).toBeInTheDocument()

    for (const name of ['New', 'Qualified', 'Proposal', 'Negotiation', 'Won', 'Lost'])
      expect(screen.getByRole('heading', { name: new RegExp(`^${name}`) })).toBeInTheDocument()
    expect(within(column('New')).getByLabelText('2 deals')).toHaveTextContent('2')
    expect(within(column('Proposal')).getByLabelText('0 deals')).toBeInTheDocument()
    expect(within(column('New')).getByText('$15,500')).toBeInTheDocument()
    expect(within(column('New')).getByText('exp.')).toBeInTheDocument()
    expect(within(column('Won')).getByText('last 30 days')).toBeInTheDocument()

    expect(cardNames('New')).toEqual(['Alpha rollout', 'Beta pilot'])
    expect(cardNames('Qualified')).toEqual(['Gamma renewal'])
    expect(cardNames('Proposal')).toEqual([])
  })

  it('shows what an open card knows about its deal', () => {
    renderPipeline()
    const alpha = card('Alpha rollout')
    expect(alpha).toHaveClass('card', 'card-late')
    expect(within(alpha).getByRole('link')).toHaveAttribute('href', '/deals/1')
    expect(within(alpha).getByText('Late')).toBeInTheDocument()
    expect(within(alpha).getByText('Acme')).toBeInTheDocument()
    expect(within(alpha).getByText('$12,500')).toBeInTheDocument()
    expect(within(alpha).getByText('10%')).toBeInTheDocument()
    expect(within(alpha).getByText('30 Nov')).toBeInTheDocument()
    expect(within(alpha).getByTitle('Ana Lima')).toHaveTextContent('AL')

    const beta = card('Beta pilot')
    expect(beta).not.toHaveClass('card-late')
    expect(within(beta).queryByText('Late')).toBeNull()
    expect(within(beta).getByText('15 Jan 2027')).toBeInTheDocument()
    expect(within(beta).queryByTitle(/./)).toBeNull()
  })

  it("colours each column and card with its stage's token, not the API's colour", () => {
    renderPipeline()
    const dot = column('New').querySelector<HTMLElement>('.column-name .dot')!
    expect(dot.style.background).toBe('var(--stage-new)')
    const meter = column('Qualified').querySelector<HTMLElement>('.meter i')!
    expect(meter.style.background).toBe('var(--stage-qualified)')
    const bar = card('Alpha rollout').querySelector<HTMLElement>('.probability-bar i')!
    expect(bar.style.background).toBe('var(--stage-new)')
  })

  it('shows closed deals as small cards with a link to the rest', () => {
    renderPipeline()
    const delta = card('Delta deal')
    expect(delta).toHaveClass('card-mini')
    expect(within(delta).getByText('Delta Co · 1 Dec')).toBeInTheDocument()
    expect(within(delta).getByText('$8,000')).toBeInTheDocument()
    expect(within(card('Epsilon bid')).getByText('$700')).toBeInTheDocument()

    expect(within(column('Won')).getByRole('link', { name: 'See all in Deals' })).toHaveAttribute(
      'href',
      '/deals?stage=won',
    )
    expect(within(column('New')).queryByRole('link', { name: 'See all in Deals' })).toBeNull()
  })

  it('shows placeholders while the board loads', async () => {
    let answer: (value: Response) => void = () => {}
    fetchSpy.mockImplementation(() => new Promise<Response>((resolve) => (answer = resolve)))
    renderPipeline(null)

    expect(screen.getAllByLabelText('Loading')).toHaveLength(1 + STAGE_KEYS.length)
    expect(screen.queryByRole('list', { name: 'New deals' })).toBeNull()

    answer(new Response(JSON.stringify(makeBoard()), { status: 200 }))
    expect(await screen.findByRole('list', { name: 'New deals' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Loading')).toBeNull()
  })

  it("says when the board didn't load, and retries", async () => {
    serve(() => ({ status: 400, body: { detail: 'Bad pipeline' } }))
    renderPipeline(null)

    expect(await screen.findByRole('heading', { name: "This page didn't load" })).toBeVisible()
    expect(screen.getByText('Bad pipeline')).toBeInTheDocument()

    boardServer(makeBoard())
    await userEvent.setup().click(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByRole('list', { name: 'New deals' })).toBeInTheDocument()
  })

  it("says when the server can't be reached", async () => {
    serve(() => ({ status: 500, body: {} }))
    renderPipeline(null)
    expect(
      await screen.findByRole('heading', { name: "Can't reach Accountable's server" }),
    ).toBeVisible()
  })

  it('opens the new deal form in the chosen stage', async () => {
    const user = userEvent.setup()
    renderPipeline()
    expect(screen.queryByRole('dialog')).toBeNull()

    // jsdom's accessible name drops the space before the hidden " to Proposal".
    await user.click(screen.getByRole('button', { name: /^Add deal\s*to Proposal$/ }))
    const dialog = await screen.findByRole('dialog', { name: 'New deal' })
    expect(within(dialog).getByLabelText(/^Stage/)).toHaveTextContent('Proposal')

    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })
})

describe('dragging a card', () => {
  it('moves it to another stage at once and saves the move', async () => {
    renderPipeline()

    // Into Qualified, above Gamma renewal (whose middle is at y=140).
    await drag('Beta pilot', columnLeft('qualified') + 50, 120)

    expect(cardNames('New')).toEqual(['Alpha rollout'])
    expect(cardNames('Qualified')).toEqual(['Beta pilot', 'Gamma renewal'])
    await waitFor(() =>
      expect(moveCalls()).toEqual([
        {
          url: '/api/deals/2/move',
          body: { stage: 'qualified', before_id: null, after_id: 3 },
        },
      ]),
    )
  })

  it('can put it after the last card, or into an empty stage', async () => {
    renderPipeline()

    await drag('Alpha rollout', columnLeft('qualified') + 50, 600)
    await waitFor(() => expect(moveCalls()).toHaveLength(1))
    expect(moveCalls()[0].body).toEqual({ stage: 'qualified', before_id: 3, after_id: null })

    await drag('Gamma renewal', columnLeft('proposal') + 50, 300)
    await waitFor(() => expect(moveCalls()).toHaveLength(2))
    expect(moveCalls()[1].body).toEqual({ stage: 'proposal', before_id: null, after_id: null })
    expect(cardNames('Proposal')).toEqual(['Gamma renewal'])
  })

  it('shows the lifted card and the line where it will land while dragging', async () => {
    renderPipeline()
    await lift('Alpha rollout', columnLeft('qualified') + 50, 690)

    const lifted = document.querySelector<HTMLElement>('.lifted')!
    expect(lifted).toHaveAttribute('aria-hidden', 'true')
    expect(within(lifted).getByText('Alpha rollout')).toHaveAttribute('tabindex', '-1')
    expect(card('Alpha rollout')).toHaveClass('card-ghost')
    const line = document.querySelector<HTMLElement>('.drop-line')!
    // The line moves once per frame, and a frame can run before the pointer reaches
    // Qualified, so wait for where it lands, not just for it to show.
    // Below the last card in Qualified (bottom 180), plus 4 px, minus 1 to centre the line.
    await waitFor(() => {
      expect(line.style.display).toBe('block')
      expect(line.style.transform).toBe(`translate(${columnLeft('qualified') + 4}px, 183px)`)
    })
    expect(line.style.width).toBe('182px')

    // Off the board, there's nowhere to land.
    moveTo(1190, 900)
    await waitFor(() => expect(line.style.display).toBe('none'))
    // Near the top of a list, and near the left edge of the board.
    moveTo(10, 110)
    await waitFor(() => expect(line.style.display).toBe('block'))

    release(10, 110)
    await waitFor(() => expect(document.querySelector('.lifted')).toBeNull())
    expect(card('Alpha rollout')).not.toHaveClass('card-ghost')
    expect(line.style.display).toBe('none')
  })

  it("doesn't save a drop where the card already was", async () => {
    renderPipeline()
    await drag('Alpha rollout', columnLeft('new') + 50, 110)
    expect(cardNames('New')).toEqual(['Alpha rollout', 'Beta pilot'])
    expect(moveCalls()).toEqual([])
  })

  it("doesn't move a card dropped off the board", async () => {
    renderPipeline()
    await drag('Alpha rollout', 600, 1000)
    expect(cardNames('New')).toEqual(['Alpha rollout', 'Beta pilot'])
    expect(moveCalls()).toEqual([])
  })

  it("doesn't move a card when the drag is cancelled", async () => {
    renderPipeline()
    await lift('Alpha rollout', columnLeft('qualified') + 50, 120)
    fireEvent.keyDown(document, { key: 'Escape', code: 'Escape' })
    await waitFor(() => expect(document.querySelector('.lifted')).toBeNull())
    expect(card('Alpha rollout')).not.toHaveClass('card-ghost')
    release(columnLeft('qualified') + 50, 120)
    expect(cardNames('New')).toEqual(['Alpha rollout', 'Beta pilot'])
    expect(moveCalls()).toEqual([])
  })

  it("doesn't start a drag from the list's empty space", async () => {
    renderPipeline()
    const newList = list('New')
    press(newList, 50, 650)
    moveTo(80, 680)
    release(80, 680)
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(document.querySelector('.lifted')).toBeNull()
  })

  it("doesn't open the card's link when the drop ends over it", async () => {
    renderPipeline()
    const x = columnLeft('new') + 50
    await lift('Alpha rollout', x, 110)
    release(x, 110)
    fireEvent.click(screen.getByRole('link', { name: 'Alpha rollout' }))
    expect(screen.queryByRole('heading', { name: 'Deal page' })).toBeNull()

    // Later clicks open it. dnd-kit also swallows clicks for a moment after a drop, and
    // under load that can outlast a single tick, so click until the page opens.
    await waitFor(() => {
      const link = screen.queryByRole('link', { name: 'Alpha rollout' })
      if (link) fireEvent.click(link)
      expect(screen.getByRole('heading', { name: 'Deal page' })).toBeInTheDocument()
    })
  })

  it('says when a deal is closed by a drop', async () => {
    renderPipeline()
    await drag('Beta pilot', columnLeft('won') + 50, 600)
    expect(await screen.findByText('Beta pilot moved to Won')).toBeInTheDocument()
    expect(screen.getByText('Close date set to today')).toBeInTheDocument()
    expect(cardNames('Won')).toEqual(['Delta deal', 'Beta pilot'])
  })

  it("doesn't announce a reorder within a closed stage", async () => {
    const board = makeBoard()
    board.columns[4].deals.push(deal(6, 'Zeta win', 'won'))
    board.columns[4].count = 2
    boardServer(board)
    renderPipeline(board)

    await drag('Zeta win', columnLeft('won') + 50, 110)
    await waitFor(() => expect(moveCalls()).toHaveLength(1))
    expect(moveCalls()[0].body).toEqual({ stage: 'won', before_id: null, after_id: 4 })
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledWith('/api/pipeline', expect.anything()))
    expect(screen.queryByText(/moved to Won/)).toBeNull()
  })

  it('puts the card back and says so when the board had changed', async () => {
    const board = makeBoard()
    boardServer(board, { status: 409, body: { detail: 'Conflict' } })
    renderPipeline(board)

    await drag('Beta pilot', columnLeft('qualified') + 50, 120)
    expect(
      await screen.findByText(
        'The board had changed, so the move was undone and the board reloaded.',
      ),
    ).toBeInTheDocument()
    await waitFor(() => expect(cardNames('New')).toEqual(['Alpha rollout', 'Beta pilot']))
    expect(cardNames('Qualified')).toEqual(['Gamma renewal'])
  })

  it("says when the move wasn't saved", async () => {
    const board = makeBoard()
    boardServer(board, { status: 400, body: { detail: 'That stage is closed.' } })
    renderPipeline(board)

    await drag('Beta pilot', columnLeft('qualified') + 50, 120)
    expect(
      await screen.findByText("The move wasn't saved. That stage is closed."),
    ).toBeInTheDocument()
    await waitFor(() => expect(cardNames('New')).toEqual(['Alpha rollout', 'Beta pilot']))
  })
})
