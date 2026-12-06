/** F-UI: the shared components in ui.tsx, rendered in jsdom. */

import type { ColumnDef } from '@tanstack/react-table'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Tooltip } from 'radix-ui'
import { useState, type ReactNode } from 'react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import type { Activity } from './api'
import { DataTable, FilterChips, useUrlChoice } from './table'
import {
  ConfirmDelete,
  ServerDown,
  SidePanel,
  Timeline,
  impactSentences,
  useFadeWhenMore,
} from './ui'

function renderUi(ui: ReactNode, url = '/') {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Tooltip.Provider>{ui}</Tooltip.Provider>
    </MemoryRouter>,
  )
}

// ---------------------------------------------------------------- DataTable

interface Company {
  id: number
  name: string
  city: string
  value: number
  secret: string
}

const companies: Company[] = Array.from({ length: 120 }, (_, i) => ({
  id: i + 1,
  name: `Company ${String(i + 1).padStart(3, '0')}`,
  city: i % 2 ? 'Leeds' : 'York',
  value: (i * 37) % 100,
  secret: 'zebra',
}))

const columns: ColumnDef<Company, unknown>[] = [
  { id: 'name', header: 'Name', accessorFn: (c) => c.name },
  { id: 'city', header: 'City', accessorFn: (c) => c.city },
  { id: 'value', header: 'Value', accessorFn: (c) => c.value, meta: { numeric: true } },
]

function CompanyTable({
  data = companies,
  toolbar,
  resetKey,
}: {
  data?: Company[]
  toolbar?: ReactNode
  resetKey?: string
}) {
  return (
    <DataTable
      data={data}
      columns={columns}
      searchText={(c) => [c.name, c.city]}
      searchLabel="Search companies"
      noun="companies"
      defaultSort={[{ id: 'name', desc: false }]}
      toolbar={toolbar}
      resetKey={resetKey}
    />
  )
}

/** The body rows' first cells. */
const names = () =>
  within(screen.getByRole('table'))
    .getAllByRole('row')
    .slice(1)
    .map((row) => within(row).getAllByRole('cell')[0].textContent)

const search = () => screen.getByRole('searchbox', { name: 'Search companies' })

describe('DataTable', () => {
  it('shows 50 rows a page, with the count and page controls', async () => {
    const user = userEvent.setup()
    renderUi(<CompanyTable />)
    expect(names()).toHaveLength(50)
    expect(screen.getByText('Showing 1–50 of 120')).toBeInTheDocument()
    expect(screen.getByText('Page 1 of 3')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByText('Showing 51–100 of 120')).toBeInTheDocument()
    expect(names()[0]).toBe('Company 051')
    await user.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByText('Showing 101–120 of 120')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled()
  })

  it('shows the last page with rows when the rows on its page are deleted', async () => {
    const user = userEvent.setup()
    const { rerender } = renderUi(<CompanyTable data={companies.slice(0, 51)} />)
    await user.click(screen.getByRole('button', { name: 'Next' }))
    expect(names()).toEqual(['Company 051'])
    rerender(
      <MemoryRouter>
        <Tooltip.Provider>
          <CompanyTable data={companies.slice(0, 50)} />
        </Tooltip.Provider>
      </MemoryRouter>,
    )
    expect(names()).toHaveLength(50)
    expect(screen.getByText('Showing 1–50 of 50')).toBeInTheDocument()
  })

  it('searches the chosen fields, ignoring case, and goes back to page 1', async () => {
    const user = userEvent.setup()
    renderUi(<CompanyTable />)
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await user.type(search(), 'LEEDS')
    expect(screen.getByText('Showing 1–50 of 60')).toBeInTheDocument()
    expect(names()[0]).toBe('Company 002')
    await user.clear(search())
    await user.type(search(), 'pany 11')
    expect(names()).toEqual(Array.from({ length: 10 }, (_, i) => `Company ${110 + i}`))
    expect(screen.getByText('Showing 1–10 of 10')).toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'Pages' })).not.toBeInTheDocument()
  })

  it('says when nothing matches, and clears the search', async () => {
    const user = userEvent.setup()
    renderUi(<CompanyTable />)
    // `secret` isn't one of the searched fields.
    await user.type(search(), 'zebra')
    expect(screen.getByText('No companies match "zebra"')).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Clear search' }))
    expect(search()).toHaveValue('')
    expect(screen.getByText('Showing 1–50 of 120')).toBeInTheDocument()
  })

  it('sorts by a heading, ascending then descending, with aria-sort, and goes back to page 1', async () => {
    const user = userEvent.setup()
    renderUi(<CompanyTable />)
    const heading = (name: string) => screen.getByRole('columnheader', { name: new RegExp(name) })
    expect(heading('Name')).toHaveAttribute('aria-sort', 'ascending')
    expect(heading('Value')).not.toHaveAttribute('aria-sort')
    await user.click(screen.getByRole('button', { name: 'Next' }))

    await user.click(screen.getByRole('button', { name: 'Value' }))
    expect(heading('Value')).toHaveAttribute('aria-sort', 'ascending')
    expect(heading('Name')).not.toHaveAttribute('aria-sort')
    expect(screen.getByText('Showing 1–50 of 120')).toBeInTheDocument()
    const firstValue = () =>
      within(within(screen.getByRole('table')).getAllByRole('row')[1]).getAllByRole('cell')[2]
        .textContent
    expect(firstValue()).toBe('0')

    await user.click(screen.getByRole('button', { name: 'Value' }))
    expect(heading('Value')).toHaveAttribute('aria-sort', 'descending')
    expect(firstValue()).toBe('99')

    await user.click(screen.getByRole('button', { name: 'Name' }))
    await user.click(screen.getByRole('button', { name: 'Name' }))
    expect(heading('Name')).toHaveAttribute('aria-sort', 'descending')
    expect(names()[0]).toBe('Company 120')
  })
})

// ---------------------------------------------------------------- FilterChips

function FilteredCompanies() {
  const [city, setCity] = useUrlChoice('city', ['leeds', 'york'])
  const shown = city === 'all' ? companies : companies.filter((c) => c.city.toLowerCase() === city)
  const location = useLocation()
  const chips = [
    { value: 'all', label: 'All', count: companies.length },
    { value: 'leeds', label: 'Leeds', count: companies.filter((c) => c.city === 'Leeds').length },
    { value: 'york', label: 'York', count: companies.filter((c) => c.city === 'York').length },
  ]
  return (
    <>
      <CompanyTable
        data={shown}
        resetKey={city}
        toolbar={<FilterChips label="City" chips={chips} value={city} onChange={setCity} />}
      />
      <output aria-label="Address">{location.pathname + location.search}</output>
    </>
  )
}

function renderFiltered(url: string) {
  return renderUi(
    <Routes>
      <Route path="/companies" element={<FilteredCompanies />} />
    </Routes>,
    url,
  )
}

describe('FilterChips', () => {
  const chip = (name: RegExp) =>
    within(screen.getByRole('group', { name: 'City' })).getByRole('button', { name })

  it('shows each choice with its count, and starts from the address', () => {
    renderFiltered('/companies?city=york')
    expect(chip(/^All/)).toHaveTextContent('All120')
    expect(chip(/^Leeds/)).toHaveTextContent('Leeds60')
    expect(chip(/^York/)).toHaveAttribute('aria-pressed', 'true')
    expect(chip(/^All/)).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByText('Showing 1–50 of 60')).toBeInTheDocument()
    expect(names()[0]).toBe('Company 001')
  })

  it('keeps the choice in the address, and combines it with the search', async () => {
    const user = userEvent.setup()
    renderFiltered('/companies')
    await user.click(chip(/^Leeds/))
    expect(screen.getByRole('status', { name: 'Address' })).toHaveTextContent(
      '/companies?city=leeds',
    )
    await user.type(search(), 'company 00')
    expect(names()).toEqual(['Company 002', 'Company 004', 'Company 006', 'Company 008'])
    await user.click(chip(/^All/))
    expect(screen.getByRole('status', { name: 'Address' })).toHaveTextContent(/^\/companies$/)
    expect(names()).toHaveLength(9)
  })

  it('treats an unknown choice in the address as All', () => {
    renderFiltered('/companies?city=paris')
    expect(chip(/^All/)).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('Showing 1–50 of 120')).toBeInTheDocument()
  })
})

// ---------------------------------------------------------------- SidePanel

function PanelWithField({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState('')
  return (
    <SidePanel
      open
      title="New organization"
      dirty={name !== ''}
      onClose={onClose}
      footer={<button type="submit">Save</button>}
    >
      <label>
        Name
        <input value={name} onChange={(e) => setName(e.target.value)} />
      </label>
    </SidePanel>
  )
}

describe('SidePanel', () => {
  it('closes on Esc and on Cancel when nothing has been typed', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    renderUi(<PanelWithField onClose={onClose} />)
    expect(screen.getByRole('dialog', { name: 'New organization' })).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(1)
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onClose).toHaveBeenCalledTimes(2)
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })

  it("doesn't close on a click outside it", async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    renderUi(<PanelWithField onClose={onClose} />)
    await user.click(document.querySelector('.overlay')!)
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog', { name: 'New organization' })).toBeInTheDocument()
  })

  it('asks "Discard changes?" only after typing', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    renderUi(<PanelWithField onClose={onClose} />)
    await user.type(screen.getByLabelText('Name'), 'Acme')

    await user.keyboard('{Escape}')
    const confirm = screen.getByRole('alertdialog', { name: 'Discard changes?' })
    expect(onClose).not.toHaveBeenCalled()
    await user.click(within(confirm).getByRole('button', { name: 'Keep editing' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Name')).toHaveValue('Acme')

    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await user.click(screen.getByRole('button', { name: 'Discard' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})

// ---------------------------------------------------------------- ConfirmDelete

describe('ConfirmDelete', () => {
  it('names the record, says what happens to linked records, and focuses Cancel', async () => {
    const user = userEvent.setup()
    const onCancel = vi.fn()
    const onConfirm = vi.fn()
    renderUi(
      <ConfirmDelete
        open
        title="Delete Acme Corp?"
        sentences={impactSentences('organizations', { name: 'Acme Corp', contacts: 12, deals: 5 })}
        onCancel={onCancel}
        onConfirm={onConfirm}
      />,
    )
    const dialog = screen.getByRole('alertdialog', { name: 'Delete Acme Corp?' })
    expect(dialog).toHaveTextContent('12 contacts and 5 deals will stay, with no organization.')
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toHaveFocus()
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(onCancel).toHaveBeenCalled()
    expect(onConfirm).not.toHaveBeenCalled()
  })

  it('words each kind of record’s impact', () => {
    expect(impactSentences('organizations', { name: 'A', contacts: 1, deals: 0 })).toEqual([
      '1 contact will stay, with no organization.',
    ])
    expect(impactSentences('organizations', { name: 'A', contacts: 0, deals: 0 })).toEqual([
      'No contacts or deals are linked to it.',
    ])
    expect(
      impactSentences('contacts', {
        name: 'B',
        deals: 3,
        activities_deleted: 8,
        activities_kept: 4,
      }),
    ).toEqual([
      '3 deals will stay, with no main contact.',
      '8 activities linked only to this contact will be deleted.',
      '4 activities also linked to a deal will stay on the deal.',
    ])
    expect(
      impactSentences('deals', {
        name: 'C',
        stage_changes: 2,
        activities_deleted: 1,
        activities_kept: 0,
      }),
    ).toEqual([
      '2 stage changes will be deleted.',
      '1 activity linked only to this deal will be deleted.',
      'The main contact is not changed.',
    ])
    expect(impactSentences('activities')).toEqual([])
  })
})

// ---------------------------------------------------------------- Timeline

const TODAY = '2026-12-05'

function activity(
  fields: Partial<Activity> & Pick<Activity, 'id' | 'kind' | 'description' | 'occurred_at'>,
): Activity {
  return {
    follow_up_date: null,
    done: false,
    contact_id: 1,
    contact_name: 'Ana Lima',
    deal_id: 2,
    deal_name: 'Line 3 maintenance contract',
    organization_name: 'Acme',
    ...fields,
  } as Activity
}

const entries = [
  activity({
    id: 1,
    kind: 'note',
    description: 'Met at the trade show',
    occurred_at: '2026-11-20T09:00:00',
    created_by: { id: 'u1', name: 'Dana Lee', email: 'dana@acme.com' },
  }),
  activity({
    id: 4,
    kind: 'stage_change',
    description: 'Moved from Proposal to Negotiation',
    occurred_at: '2026-12-05T10:42:00',
    created_by: { id: 'u2', name: 'sam@acme.com', email: 'sam@acme.com' },
  }),
  activity({
    id: 2,
    kind: 'call',
    description: 'Asked for a quote',
    occurred_at: '2026-12-01T15:10:00',
    follow_up_date: '2026-12-02',
  }),
  activity({
    id: 3,
    kind: 'email',
    description: 'Sent the quote',
    occurred_at: '2026-12-04T16:30:00',
    follow_up_date: '2026-12-01',
    done: true,
  }),
]

function renderTimeline(props: Partial<Parameters<typeof Timeline>[0]> = {}) {
  const handlers = {
    onShowMore: vi.fn(),
    onEdit: vi.fn(),
    onDelete: vi.fn(),
    onToggleDone: vi.fn(),
  }
  renderUi(
    <Timeline
      items={entries}
      total={4}
      today={TODAY}
      on="contact"
      hasMore={false}
      {...handlers}
      {...props}
    />,
  )
  return handlers
}

describe('Timeline', () => {
  it('lists entries newest first, with when they happened', () => {
    renderTimeline()
    const items = screen.getAllByRole('listitem')
    expect(items.map((li) => li.querySelector('.entry-text')!.textContent)).toEqual([
      'Moved from Proposal to Negotiation',
      'Sent the quote',
      'Asked for a quote',
      'Met at the trade show',
    ])
    expect(items[0]).toHaveTextContent('Today 10:42')
    expect(items[1]).toHaveTextContent('Yesterday, 16:30')
    expect(items[2]).toHaveTextContent('1 Dec, 15:10')
  })

  it('gives stage changes no Edit or Delete, and other entries both', async () => {
    const user = userEvent.setup()
    const { onEdit, onDelete } = renderTimeline()
    const [stage, email] = screen.getAllByRole('listitem')
    expect(within(stage).queryByRole('button', { name: /^(Edit|Delete)/ })).not.toBeInTheDocument()
    expect(stage).toHaveClass('entry-stage')
    await user.click(within(email).getByRole('button', { name: 'Edit email: Sent the quote' }))
    expect(onEdit).toHaveBeenCalledWith(entries[3])
    await user.click(within(email).getByRole('button', { name: 'Delete email: Sent the quote' }))
    expect(onDelete).toHaveBeenCalledWith(entries[3])
  })

  it('marks an overdue follow-up, but not a done one, and ticks Done', async () => {
    const user = userEvent.setup()
    const { onToggleDone } = renderTimeline()
    const [, email, call] = screen.getAllByRole('listitem')
    expect(call).toHaveClass('entry-overdue')
    expect(call).toHaveTextContent('Follow up 2 Dec · 3 days overdue')
    expect(email).not.toHaveClass('entry-overdue')
    expect(within(email).getByRole('checkbox', { name: 'Done: Sent the quote' })).toBeChecked()
    await user.click(within(call).getByRole('checkbox', { name: 'Done: Asked for a quote' }))
    expect(onToggleDone).toHaveBeenCalledWith(entries[2], true)
  })

  it('says who added each entry, stage changes included (R-AUTH-8)', () => {
    renderTimeline()
    const items = screen.getAllByRole('listitem')
    const by = items.map((li) => li.querySelector('.entry-by')!.textContent)
    expect(by).toEqual(['by sam@acme.com', 'by System', 'by System', 'by Dana Lee (dana@acme.com)'])
  })

  it('links each entry to the other record', () => {
    renderTimeline({ on: 'deal' })
    expect(
      within(screen.getAllByRole('listitem')[1]).getByRole('link', { name: 'Ana Lima' }),
    ).toHaveAttribute('href', '/contacts/1')
  })

  it('offers "Show more" when there are older entries', async () => {
    const user = userEvent.setup()
    const { onShowMore } = renderTimeline({ total: 24, hasMore: true })
    await user.click(screen.getByRole('button', { name: /Show more/ }))
    expect(screen.getByRole('button', { name: /Show more/ })).toHaveTextContent('(20 older)')
    expect(onShowMore).toHaveBeenCalled()
  })

  it('says when nothing is logged yet', () => {
    renderTimeline({ items: [], total: 0 })
    expect(screen.getByText(/Nothing logged yet/)).toBeInTheDocument()
  })
})

// ---------------------------------------------------------------- server down

describe('ServerDown', () => {
  it('says what to check, and retries', async () => {
    const user = userEvent.setup()
    const onRetry = vi.fn()
    renderUi(<ServerDown onRetry={onRetry} />)
    expect(
      screen.getByRole('heading', { name: "Can't reach Accountable's server" }),
    ).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('Is npm run dev still running?')
    await user.click(screen.getByRole('button', { name: 'Retry' }))
    expect(onRetry).toHaveBeenCalledTimes(1)
  })
})

// ---------------------------------------------------------------- useFadeWhenMore

describe('useFadeWhenMore', () => {
  function List({ rows }: { rows: number }) {
    const fade = useFadeWhenMore<HTMLUListElement>()
    return (
      <ul ref={fade} aria-label="List">
        {Array.from({ length: rows }, (_, i) => (
          <li key={i}>Row {i}</li>
        ))}
      </ul>
    )
  }

  /** jsdom has no layout: give the list a size, 100px tall showing a 40px-per-row content. */
  function size(list: HTMLElement) {
    Object.defineProperty(list, 'clientHeight', { configurable: true, value: 100 })
    Object.defineProperty(list, 'scrollHeight', {
      configurable: true,
      get: () => list.children.length * 40,
    })
  }

  it('marks the list while more of it is below, as it scrolls and its rows change', async () => {
    const { rerender, unmount } = render(<List rows={2} />)
    const list = screen.getByRole('list', { name: 'List' })
    size(list)
    fireEvent.scroll(list)
    expect(list).not.toHaveAttribute('data-more') // 80px of rows fit in 100px

    rerender(<List rows={5} />)
    await waitFor(() => expect(list).toHaveAttribute('data-more')) // 200px of rows

    list.scrollTop = 100
    fireEvent.scroll(list)
    expect(list).not.toHaveAttribute('data-more') // scrolled to the bottom

    unmount()
    list.scrollTop = 0
    fireEvent.scroll(list)
    expect(list).not.toHaveAttribute('data-more') // no longer listening
  })
})
