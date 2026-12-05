/** F-SEARCH: the top bar's search box, which asks the backend (R-SHELL-5). */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SEARCH_DELAY_MS, SearchBox, type SearchResults } from './search'

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status })

const ACME: SearchResults = {
  organizations: [{ id: 1, name: 'Acme Corp', industry: 'Retail' }],
  contacts: [{ id: 2, name: 'Dana Acmeson', organization_name: 'Acme Corp' }],
  deals: [{ id: 3, name: 'Acme renewal', organization_name: 'Acme Corp', stage: 'proposal' }],
}
const NOTHING: SearchResults = { organizations: [], contacts: [], deals: [] }

let answer: (q: string) => Response | Promise<Response>
const fetchMock = vi.fn(async (url: string) =>
  answer(new URL(url, 'http://x').searchParams.get('q')!),
)

beforeEach(() => {
  answer = (q) => json(q.toLowerCase().includes('acm') ? ACME : NOTHING)
  fetchMock.mockClear()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>
}

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/']}>
        <SearchBox />
        <input aria-label="Another field" />
        <Routes>
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return screen.getByRole('combobox', { name: 'Search organizations, contacts and deals' })
}

const searches = () => fetchMock.mock.calls.map(([url]) => url)

describe('the search box', () => {
  it('asks the backend once typing stops, not on every key', async () => {
    const box = setup()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    act(() => box.focus())
    for (const typed of ['a', 'ac', 'acm']) {
      fireEvent.change(box, { target: { value: typed } })
      await act(() => vi.advanceTimersByTimeAsync(SEARCH_DELAY_MS - 50))
    }
    expect(searches()).toEqual([])
    expect(screen.getByRole('listbox')).toHaveTextContent('Searching…')
    await act(() => vi.advanceTimersByTimeAsync(50))
    expect(searches()).toEqual(['/api/search?q=acm'])
  })

  it('shows each group with its second line and the deal stage', async () => {
    const box = setup()
    await userEvent.type(box, 'ACM')
    const list = screen.getByRole('listbox')
    await within(list).findByText('Acme renewal')
    const groups = Array.from(list.querySelectorAll<HTMLElement>('[cmdk-group]'))
    const headings = list.querySelectorAll('[cmdk-group-heading]')
    expect(Array.from(headings, (h) => h.textContent)).toEqual([
      'Organizations',
      'Contacts',
      'Deals',
    ])
    expect(within(groups[0]).getByText('Retail')).toBeInTheDocument()
    expect(within(groups[1]).getByText('Acme Corp')).toBeInTheDocument()
    expect(within(groups[2]).getByText('Acme Corp')).toBeInTheDocument()
    expect(within(groups[2]).getByText('Proposal')).toBeInTheDocument()
    expect(box).toHaveAttribute('aria-expanded', 'true')
  })

  it('says when nothing matches', async () => {
    const box = setup()
    await userEvent.type(box, 'zzz')
    expect(await screen.findByText('No matches for "zzz"')).toBeInTheDocument()
  })

  it('opens the record chosen with Enter, and empties the box', async () => {
    const box = setup()
    await userEvent.type(box, 'acme')
    await screen.findByText('Acme renewal')
    await userEvent.keyboard('{ArrowDown}{Enter}')
    expect(screen.getByTestId('where')).toHaveTextContent('/contacts/2')
    expect(box).toHaveValue('')
    expect(box).not.toHaveFocus()
  })

  it('opens the record clicked', async () => {
    const box = setup()
    await userEvent.type(box, 'acme')
    await userEvent.click(await screen.findByText('Acme Corp', { selector: '.search-label' }))
    expect(screen.getByTestId('where')).toHaveTextContent('/organizations/1')
  })

  it('"/" puts the cursor in it from outside a field, but not from inside one', async () => {
    const box = setup()
    await userEvent.keyboard('/')
    expect(box).toHaveFocus()
    await userEvent.type(box, 'ac')
    await userEvent.keyboard('{Escape}')
    expect(box).toHaveValue('')
    expect(box).not.toHaveFocus()
    await userEvent.keyboard('{Control>}/{/Control}')
    expect(box).not.toHaveFocus()
    const other = screen.getByLabelText('Another field')
    await userEvent.click(other)
    await userEvent.keyboard('/')
    expect(other).toHaveFocus()
    expect(other).toHaveValue('/')
  })

  it('hides the list when the box loses focus', async () => {
    const box = setup()
    await userEvent.type(box, 'acme')
    await screen.findByText('Acme renewal')
    await userEvent.click(screen.getByLabelText('Another field'))
    expect(box).toHaveAttribute('aria-expanded', 'false')
  })

  it('keeps the earlier results while the next search is under way', async () => {
    const box = setup()
    await userEvent.type(box, 'acme')
    await screen.findByText('Acme renewal')
    let release = () => {}
    answer = () => new Promise((resolve) => (release = () => resolve(json(NOTHING))))
    await userEvent.type(box, 'x')
    await waitFor(() => expect(searches()).toContain('/api/search?q=acmex'))
    expect(screen.getByText('Acme renewal')).toBeInTheDocument()
    await act(async () => release())
    expect(await screen.findByText('No matches for "acmex"')).toBeInTheDocument()
  })
})
