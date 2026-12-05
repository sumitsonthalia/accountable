/** F-UI (more): toasts, small pieces, record-page states and the form fields, in jsdom. */

import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Tooltip } from 'radix-ui'
import { useState, type ReactNode } from 'react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { ApiError, type Activity } from './api'
import { Checkbox, Field, SearchSelect, Select, fieldAria, type SearchOption } from './fields'
import {
  ConfirmDelete,
  EmptyState,
  Fact,
  KindIcon,
  LateBadge,
  LoadError,
  NotFound,
  RecordButtons,
  RecordState,
  SidePanel,
  Skeleton,
  StageBadge,
  StatusBadge,
  Timeline,
  Tip,
  Toasts,
  WebsiteLink,
  errorMessage,
  impactSentences,
  useToast,
  websiteText,
} from './ui'

function renderUi(ui: ReactNode) {
  return render(
    <MemoryRouter>
      <Tooltip.Provider>
        <Toasts>{ui}</Toasts>
      </Tooltip.Provider>
    </MemoryRouter>,
  )
}

// ---------------------------------------------------------------- toasts

function ToastButtons() {
  const toast = useToast()
  return (
    <>
      <button type="button" onClick={() => toast('Organization saved')}>
        Success
      </button>
      <button
        type="button"
        onClick={() => toast('Not saved', { tone: 'error', description: 'The server said no.' })}
      >
        Failure
      </button>
    </>
  )
}

describe('Toasts', () => {
  it('shows a success message without a Dismiss button', async () => {
    const user = userEvent.setup()
    renderUi(<ToastButtons />)
    await user.click(screen.getByRole('button', { name: 'Success' }))
    const toast = await screen.findByText('Organization saved')
    expect(toast.closest('.toast')).toHaveClass('toast-success')
    expect(screen.queryByRole('button', { name: 'Dismiss' })).not.toBeInTheDocument()
  })

  it('keeps an error, with its description, until dismissed', async () => {
    const user = userEvent.setup()
    renderUi(<ToastButtons />)
    await user.click(screen.getByRole('button', { name: 'Failure' }))
    expect(await screen.findByText('Not saved')).toBeInTheDocument()
    expect(screen.getByText('The server said no.')).toBeInTheDocument()
    expect(screen.getByText('Not saved').closest('.toast')).toHaveClass('toast-error')
    await user.click(screen.getByRole('button', { name: 'Dismiss' }))
    await waitFor(() => expect(screen.queryByText('Not saved')).not.toBeInTheDocument())
  })

  it('shows at most four at a time, dropping the oldest', async () => {
    const user = userEvent.setup()
    renderUi(<ToastButtons />)
    for (let i = 0; i < 5; i++) await user.click(screen.getByRole('button', { name: 'Failure' }))
    await waitFor(() => expect(screen.getAllByText('Not saved')).toHaveLength(4))
  })

  it('does nothing outside the provider', async () => {
    const user = userEvent.setup()
    render(<ToastButtons />)
    await user.click(screen.getByRole('button', { name: 'Success' }))
    expect(screen.queryByText('Organization saved')).not.toBeInTheDocument()
  })
})

describe('errorMessage', () => {
  it('uses the error’s message, or a general one', () => {
    expect(errorMessage(new Error('Boom'))).toBe('Boom')
    expect(errorMessage(new Error(''))).toBe('Something went wrong. Nothing was saved.')
    expect(errorMessage('nope')).toBe('Something went wrong. Nothing was saved.')
  })
})

// ---------------------------------------------------------------- small pieces

describe('badges and small pieces', () => {
  it('names stages, statuses and late deals', () => {
    renderUi(
      <>
        <StageBadge stage="negotiation" />
        <StatusBadge status="customer" />
        <LateBadge />
      </>,
    )
    expect(screen.getByText('Negotiation')).toHaveClass('badge', 'stage-negotiation')
    expect(screen.getByText('Customer')).toHaveClass('badge', 'status-customer')
    expect(screen.getByText('Late')).toHaveClass('badge-late')
  })

  it('draws a hidden icon for each kind of activity', () => {
    const { container } = renderUi(
      <>
        {(['note', 'call', 'email', 'stage_change'] as const).map((kind) => (
          <KindIcon key={kind} kind={kind} />
        ))}
      </>,
    )
    const icons = container.querySelectorAll('svg.kind-icon')
    expect(icons).toHaveLength(4)
    icons.forEach((icon) => expect(icon).toHaveAttribute('aria-hidden', 'true'))
  })

  it('shows a tooltip on focus', async () => {
    const user = userEvent.setup()
    renderUi(
      <Tip label="Edit this">
        <button type="button">Pencil</button>
      </Tip>,
    )
    await user.tab()
    expect(await screen.findByRole('tooltip')).toHaveTextContent('Edit this')
  })

  it('draws a loading skeleton with the rows asked for', () => {
    renderUi(<Skeleton rows={3} height={10} />)
    const skeleton = screen.getByLabelText('Loading')
    expect(skeleton).toHaveAttribute('aria-busy', 'true')
    expect(skeleton.querySelectorAll('.skeleton-bar')).toHaveLength(3)
  })

  it('draws six rows by default', () => {
    renderUi(<Skeleton />)
    expect(screen.getByLabelText('Loading').querySelectorAll('.skeleton-bar')).toHaveLength(6)
  })

  it('shows an empty state with its action', () => {
    renderUi(<EmptyState action={<button type="button">Add one</button>}>No deals yet.</EmptyState>)
    expect(screen.getByText('No deals yet.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add one' })).toBeInTheDocument()
  })
})

// ---------------------------------------------------------------- record pages

describe('record pages', () => {
  it('shows a website without its scheme or trailing slash', () => {
    expect(websiteText('https://acme.com/')).toBe('acme.com')
    expect(websiteText('HTTP://beta.io/about')).toBe('beta.io/about')
    expect(websiteText('acme.com')).toBe('acme.com')
  })

  it('opens a website in a new tab, and says so', () => {
    renderUi(<WebsiteLink url="https://acme.com/" />)
    const link = screen.getByRole('link', { name: /^acme\.com ?\(opens in a new tab\)$/ })
    expect(link).toHaveAttribute('href', 'https://acme.com/')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
  })

  it('shows a labelled fact', () => {
    renderUi(
      <dl>
        <Fact label="Industry">Retail</Fact>
      </dl>,
    )
    expect(screen.getByRole('term')).toHaveTextContent('Industry')
    expect(screen.getByRole('definition')).toHaveTextContent('Retail')
  })

  it('offers Edit and Delete, named for the record', async () => {
    const user = userEvent.setup()
    const onEdit = vi.fn()
    const onDelete = vi.fn()
    renderUi(<RecordButtons name="Acme" onEdit={onEdit} onDelete={onDelete} />)
    await user.click(screen.getByRole('button', { name: 'Edit Acme' }))
    expect(onEdit).toHaveBeenCalledTimes(1)
    expect(onDelete).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Delete Acme' }))
    expect(onDelete).toHaveBeenCalledTimes(1)
  })

  it('says "Page not found" for a missing record, with a way back', () => {
    renderUi(<RecordState error={new ApiError(404, 'Not found')} onRetry={() => {}} />)
    expect(screen.getByRole('heading', { name: 'Page not found' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Go to the dashboard' })).toHaveAttribute('href', '/')
  })

  it('shows the error with a Retry when a record fails to load', async () => {
    const user = userEvent.setup()
    const onRetry = vi.fn()
    renderUi(<RecordState error={new ApiError(400, 'Bad id')} onRetry={onRetry} />)
    expect(screen.getByRole('heading', { name: "This page didn't load" })).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('Bad id')
    await user.click(screen.getByRole('button', { name: 'Retry' }))
    expect(onRetry).toHaveBeenCalledTimes(1)
  })

  it('shows the server-down screen when the server can’t be reached', () => {
    renderUi(<RecordState error={new ApiError(0, 'Down')} onRetry={() => {}} />)
    expect(
      screen.getByRole('heading', { name: "Can't reach Accountable's server" }),
    ).toBeInTheDocument()
  })

  it('shows a skeleton while loading', () => {
    renderUi(<RecordState error={null} onRetry={() => {}} />)
    expect(screen.getByLabelText('Loading')).toBeInTheDocument()
  })

  it('shows a general message for an error without one', () => {
    renderUi(<LoadError error={{}} onRetry={() => {}} />)
    expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong. Nothing was saved.')
  })

  it('shows the not-found page on its own', () => {
    renderUi(<NotFound />)
    expect(screen.getByText(/It may have been deleted/)).toBeInTheDocument()
  })
})

// ---------------------------------------------------------------- ConfirmDelete

describe('ConfirmDelete (more)', () => {
  it('shows a skeleton and disables Delete while the counts load', () => {
    renderUi(
      <ConfirmDelete
        open
        title="Delete Acme?"
        sentences={['Should not show']}
        loading
        onCancel={() => {}}
        onConfirm={() => {}}
      />,
    )
    const dialog = screen.getByRole('alertdialog', { name: 'Delete Acme?' })
    expect(within(dialog).getByLabelText('Loading')).toBeInTheDocument()
    expect(dialog).not.toHaveTextContent('Should not show')
    expect(within(dialog).getByRole('button', { name: 'Delete' })).toBeDisabled()
  })

  it('disables Delete while deleting, and deletes on click otherwise', async () => {
    const user = userEvent.setup()
    const onConfirm = vi.fn()
    const { rerender } = renderUi(
      <ConfirmDelete
        open
        title="Delete Acme?"
        sentences={[]}
        busy
        onCancel={() => {}}
        onConfirm={onConfirm}
      />,
    )
    expect(screen.getByRole('button', { name: 'Delete' })).toBeDisabled()
    rerender(
      <MemoryRouter>
        <Tooltip.Provider>
          <Toasts>
            <ConfirmDelete
              open
              title="Delete Acme?"
              sentences={[]}
              onCancel={() => {}}
              onConfirm={onConfirm}
            />
          </Toasts>
        </Tooltip.Provider>
      </MemoryRouter>,
    )
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    expect(onConfirm).toHaveBeenCalledTimes(1)
  })

  it('cancels on Esc', async () => {
    const user = userEvent.setup()
    const onCancel = vi.fn()
    renderUi(
      <ConfirmDelete
        open
        title="Delete Acme?"
        sentences={[]}
        onCancel={onCancel}
        onConfirm={() => {}}
      />,
    )
    await user.keyboard('{Escape}')
    expect(onCancel).toHaveBeenCalledTimes(1)
  })

  it('gives focus back to what opened it', async () => {
    const user = userEvent.setup()
    function Opener() {
      const [open, setOpen] = useState(false)
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            Delete Acme
          </button>
          <ConfirmDelete
            open={open}
            title="Delete Acme?"
            sentences={[]}
            onCancel={() => setOpen(false)}
            onConfirm={() => {}}
          />
        </>
      )
    }
    renderUi(<Opener />)
    await user.click(screen.getByRole('button', { name: 'Delete Acme' }))
    expect(screen.getByRole('alertdialog')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'Delete Acme' })).toHaveFocus()
  })
})

describe('impactSentences (more)', () => {
  it('words an organization with only deals', () => {
    expect(impactSentences('organizations', { name: 'A', deals: 2 })).toEqual([
      '2 deals will stay, with no organization.',
    ])
  })

  it('words a contact with nothing linked', () => {
    expect(impactSentences('contacts', { name: 'B' })).toEqual([
      'No deals or activities are linked to them.',
    ])
  })

  it('words a contact with only activities, one of each', () => {
    expect(
      impactSentences('contacts', { name: 'B', activities_deleted: 1, activities_kept: 1 }),
    ).toEqual([
      '1 activity linked only to this contact will be deleted.',
      '1 activity also linked to a deal will stay on the deal.',
    ])
  })

  it('words a deal with one stage change and several activities', () => {
    expect(
      impactSentences('deals', { name: 'C', stage_changes: 1, activities_deleted: 5 }),
    ).toEqual([
      '1 stage change will be deleted.',
      '5 activities linked only to this deal will be deleted.',
      'The main contact is not changed.',
    ])
  })

  it('words a deal with activities kept on the contact, or nothing linked', () => {
    expect(impactSentences('deals', { name: 'C', activities_kept: 3 })).toEqual([
      "3 activities also linked to a contact will stay on the contact's timeline.",
      'The main contact is not changed.',
    ])
    expect(impactSentences('deals', { name: 'C' })).toEqual(['The main contact is not changed.'])
  })

  it('says nothing before the counts arrive', () => {
    expect(impactSentences('contacts')).toEqual([])
  })
})

// ---------------------------------------------------------------- Timeline

function activity(fields: Partial<Activity> & Pick<Activity, 'id' | 'occurred_at'>): Activity {
  return {
    kind: 'note',
    description: `Entry ${fields.id}`,
    follow_up_date: null,
    done: false,
    from_stage: null,
    to_stage: null,
    contact_id: 1,
    contact_name: 'Ana Lima',
    deal_id: null,
    deal_name: null,
    organization_name: null,
    ...fields,
  }
}

// ---------------------------------------------------------------- SidePanel

function PanelWithSearch({ onClose }: { onClose: () => void }) {
  const [value, setValue] = useState('')
  return (
    <SidePanel open title="New contact" dirty={false} onClose={onClose} footer={null}>
      <SearchSelect
        id="org"
        label="Organization"
        value={value}
        onChange={setValue}
        options={[{ value: '1', label: 'Acme' }]}
        placeholder="No organization"
        none="No organization"
      />
    </SidePanel>
  )
}

describe('SidePanel (more)', () => {
  it('starts on its first field, and Esc in an open search list closes only the list', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    renderUi(<PanelWithSearch onClose={onClose} />)
    const trigger = screen.getByRole('button', { name: 'No organization' })
    expect(trigger).toHaveFocus()
    await user.click(trigger)
    expect(screen.getByRole('listbox')).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'New contact' })).toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()
    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('closes from the Close button', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    renderUi(<PanelWithSearch onClose={onClose} />)
    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})

describe('Timeline (more)', () => {
  const handlers = () => ({
    onShowMore: vi.fn(),
    onEdit: vi.fn(),
    onDelete: vi.fn(),
    onToggleDone: vi.fn(),
  })

  it('on a contact’s page, links entries to their deal, and orders ties by newest id', () => {
    renderUi(
      <Timeline
        items={[
          activity({ id: 1, occurred_at: '2026-12-01T09:00:00', deal_id: 7, deal_name: 'Renewal' }),
          activity({ id: 2, occurred_at: '2026-12-01T09:00:00' }),
        ]}
        total={2}
        today="2026-12-05"
        on="contact"
        hasMore={false}
        {...handlers()}
      />,
    )
    const [first, second] = screen.getAllByRole('listitem')
    expect(first).toHaveTextContent('Entry 2')
    expect(within(first).queryByRole('link')).not.toBeInTheDocument()
    expect(within(second).getByRole('link', { name: 'Renewal' })).toHaveAttribute(
      'href',
      '/deals/7',
    )
  })

  it('on a deal’s page, shows no link for an entry without a contact', () => {
    renderUi(
      <Timeline
        items={[activity({ id: 1, occurred_at: '2026-12-01T09:00:00', contact_id: null })]}
        total={1}
        today="2026-12-05"
        on="deal"
        hasMore={false}
        {...handlers()}
      />,
    )
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })

  it('disables "Show more" while the next page loads', () => {
    renderUi(
      <Timeline
        items={[activity({ id: 1, occurred_at: '2026-12-01T09:00:00' })]}
        total={21}
        today="2026-12-05"
        on="contact"
        hasMore
        loadingMore
        {...handlers()}
      />,
    )
    expect(screen.getByRole('button', { name: /Show more/ })).toBeDisabled()
  })

  it('unticks a done follow-up', async () => {
    const user = userEvent.setup()
    const h = handlers()
    const item = activity({
      id: 1,
      occurred_at: '2026-12-01T09:00:00',
      follow_up_date: '2026-12-10',
      done: true,
    })
    renderUi(
      <Timeline items={[item]} total={1} today="2026-12-05" on="contact" hasMore={false} {...h} />,
    )
    expect(screen.getByRole('listitem')).toHaveTextContent('· done')
    await user.click(screen.getByRole('checkbox', { name: 'Done: Entry 1' }))
    expect(h.onToggleDone).toHaveBeenCalledWith(item, false)
  })
})

// ---------------------------------------------------------------- fields

describe('Field', () => {
  it('shows a hint until there is an error, then the error, linked to the input', () => {
    const { rerender } = render(
      <Field id="f" label="Industry" hint="Choose one">
        <input {...fieldAria('f')} />
      </Field>,
    )
    expect(screen.getByText('Choose one')).toBeInTheDocument()
    expect(screen.getByLabelText('Industry')).not.toHaveAttribute('aria-invalid')
    rerender(
      <Field id="f" label="Industry" hint="Choose one" error="Too long" required>
        <input {...fieldAria('f', 'Too long', true)} />
      </Field>,
    )
    expect(screen.queryByText('Choose one')).not.toBeInTheDocument()
    const input = screen.getByLabelText(/^Industry/)
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input).toHaveAttribute('aria-required', 'true')
    expect(input).toHaveAccessibleDescription('Too long')
    expect(screen.getByText('(required)')).toBeInTheDocument()
  })
})

function SelectHarness({ onChange }: { onChange: (value: string) => void }) {
  const [value, setValue] = useState('lead')
  return (
    <Select
      id="status"
      name="status"
      value={value}
      onChange={(next) => {
        setValue(next)
        onChange(next)
      }}
      options={[
        { value: 'lead', label: 'Lead' },
        { value: 'customer', label: 'Customer' },
      ]}
    />
  )
}

describe('Select', () => {
  it('shows the value and changes it from the list', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<SelectHarness onChange={onChange} />)
    const trigger = screen.getByRole('combobox')
    expect(trigger).toHaveTextContent('Lead')
    await user.click(trigger)
    await user.click(await screen.findByRole('option', { name: 'Customer' }))
    expect(onChange).toHaveBeenCalledWith('customer')
    expect(screen.getByRole('combobox')).toHaveTextContent('Customer')
  })
})

function SearchHarness({
  options,
  onChange = () => {},
  initial = '',
}: {
  options: SearchOption[]
  onChange?: (value: string) => void
  initial?: string
}) {
  const [value, setValue] = useState(initial)
  return (
    <>
      <SearchSelect
        id="org"
        label="Organization"
        value={value}
        onChange={(next) => {
          setValue(next)
          onChange(next)
        }}
        options={options}
        placeholder="No organization"
        none="Clear it"
      />
      <button type="button">Elsewhere</button>
    </>
  )
}

const orgs: SearchOption[] = [
  { value: '1', label: 'Acme', hint: 'Retail' },
  { value: '2', label: 'Beta Labs', hint: 'Health' },
  { value: '3', label: 'Gamma', hint: null },
]

describe('SearchSelect', () => {
  const button = () => screen.getByRole('button', { name: /Acme|Beta|Gamma|No organization/ })

  it('shows the placeholder, then the chosen label, and clears with the none choice', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<SearchHarness options={orgs} onChange={onChange} />)
    expect(button()).toHaveTextContent('No organization')
    expect(button()).toHaveAttribute('aria-expanded', 'false')
    await user.click(button())
    expect(button()).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByPlaceholderText('Type to search')).toHaveFocus()
    await user.click(screen.getByRole('option', { name: /Beta Labs/ }))
    expect(onChange).toHaveBeenLastCalledWith('2')
    expect(button()).toHaveTextContent('Beta Labs')
    expect(button()).toHaveFocus()
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()

    await user.click(button())
    await user.click(screen.getByRole('option', { name: 'Clear it' }))
    expect(onChange).toHaveBeenLastCalledWith('')
    expect(button()).toHaveTextContent('No organization')
  })

  it('marks the chosen option', async () => {
    const user = userEvent.setup()
    render(<SearchHarness options={orgs} initial="1" />)
    await user.click(button())
    const acme = screen.getByRole('option', { name: /Acme/ })
    expect(acme.querySelector('.search-select-check')).not.toBeNull()
    expect(
      screen.getByRole('option', { name: /Gamma/ }).querySelector('.search-select-check'),
    ).toBeNull()
  })

  it('searches labels and hints, ignoring case, and says when nothing matches', async () => {
    const user = userEvent.setup()
    render(<SearchHarness options={orgs} />)
    await user.click(button())
    await user.type(screen.getByPlaceholderText('Type to search'), 'HEAL')
    const options = screen.getAllByRole('option')
    expect(options).toHaveLength(1)
    expect(options[0]).toHaveTextContent('Beta Labs')
    expect(screen.queryByRole('option', { name: 'Clear it' })).not.toBeInTheDocument()

    await user.clear(screen.getByPlaceholderText('Type to search'))
    await user.type(screen.getByPlaceholderText('Type to search'), 'zzz')
    expect(screen.queryAllByRole('option')).toHaveLength(0)
    expect(screen.getByText('No matches')).toBeInTheDocument()
  })

  it('lists the first 50 matches and says how many more there are', async () => {
    const user = userEvent.setup()
    const many = Array.from({ length: 53 }, (_, i) => ({ value: String(i), label: `Org ${i}` }))
    render(<SearchHarness options={many} />)
    await user.click(screen.getByRole('button', { name: 'No organization' }))
    // 50 matches, plus the none choice.
    expect(screen.getAllByRole('option')).toHaveLength(51)
    expect(screen.getByText('Keep typing to narrow 3 more matches')).toBeInTheDocument()
  })

  it('closes on Esc, on a second click, and when focus leaves it', async () => {
    const user = userEvent.setup()
    render(<SearchHarness options={orgs} />)
    await user.click(button())
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(button()).toHaveFocus()

    await user.click(button())
    expect(screen.getByRole('listbox')).toBeInTheDocument()
    await user.click(button())
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()

    await user.click(button())
    await user.type(screen.getByPlaceholderText('Type to search'), 'ac')
    await user.click(screen.getByRole('button', { name: 'Elsewhere' }))
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Elsewhere' })).toHaveFocus()
    // The search is cleared for next time.
    await user.click(button())
    expect(screen.getByPlaceholderText('Type to search')).toHaveValue('')
  })

  it('stays open when focus moves inside it', async () => {
    const user = userEvent.setup()
    render(<SearchHarness options={orgs} />)
    await user.click(button())
    act(() => {
      fireEvent.blur(screen.getByPlaceholderText('Type to search'), { relatedTarget: button() })
    })
    expect(screen.getByRole('listbox')).toBeInTheDocument()
  })

  it('hands its button to the form library', () => {
    const buttonRef = vi.fn()
    render(
      <SearchSelect
        id="x"
        label="Org"
        value=""
        onChange={() => {}}
        options={orgs}
        placeholder="None"
        none="None"
        error="Pick one"
        buttonRef={buttonRef}
      />,
    )
    const trigger = screen.getByRole('button', { name: 'None' })
    expect(buttonRef).toHaveBeenCalledWith(trigger)
    expect(trigger).toHaveAttribute('aria-invalid', 'true')
    expect(trigger).toHaveClass('select-placeholder')
  })
})

describe('Checkbox', () => {
  it('reports ticking and unticking, and can be disabled', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    const { rerender } = render(<Checkbox checked={false} onChange={onChange} label="Done" />)
    await user.click(screen.getByRole('checkbox', { name: 'Done' }))
    expect(onChange).toHaveBeenLastCalledWith(true)
    rerender(<Checkbox checked onChange={onChange} label="Done" />)
    await user.click(screen.getByRole('checkbox', { name: 'Done' }))
    expect(onChange).toHaveBeenLastCalledWith(false)
    rerender(<Checkbox checked onChange={onChange} label="Done" disabled />)
    expect(screen.getByRole('checkbox', { name: 'Done' })).toBeDisabled()
  })
})
