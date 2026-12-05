/** The contacts table with its status filter (R-TBL, R-TBL-9) and the contact page (R-REC-2). */

import type { ColumnDef } from '@tanstack/react-table'
import { Plus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { useContact, useContacts, useMeta, useSetDone, type Activity, type Contact } from './api'
import { DealList } from './Deals'
import { ContactFormPanel, DeleteRecordDialog, TimelinePanel, type DeleteTarget } from './forms'
import { cx, formatDate, isOverdue, overdueText } from './lib'
import { personLabel } from './people'
import { Checkbox } from './fields'
import { DataTable, FilterChips, RowActions, useUrlChoice } from './table'
import {
  EmptyState,
  Fact,
  LoadError,
  RecordButtons,
  RecordState,
  Skeleton,
  StatusBadge,
  errorMessage,
  useToast,
} from './ui'

const STATUS_ORDER = { lead: 0, qualified: 1, customer: 2 }

/** What the table holds with each filter, for "No customers match …". */
const NOUNS: Record<string, string> = {
  all: 'contacts',
  lead: 'leads',
  qualified: 'qualified contacts',
  customer: 'customers',
}

const EMPTY: Record<string, string> = {
  all: 'No contacts yet. Add the first with "New contact".',
  lead: 'No leads.',
  qualified: 'No qualified contacts.',
  customer: 'No customers.',
}

// ---------------------------------------------------------------- the table

export function ContactsPage() {
  const meta = useMeta().data!
  const { data, error, refetch } = useContacts()
  const [status, setStatus] = useUrlChoice('status', ['lead', 'qualified', 'customer'])
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<Contact | null>(null)
  const [deleting, setDeleting] = useState<DeleteTarget | null>(null)

  const columns = useMemo<ColumnDef<Contact, unknown>[]>(
    () => [
      {
        id: 'name',
        header: 'Name',
        accessorFn: (c) => c.name,
        cell: ({ row }) => (
          <Link className="record-link" to={`/contacts/${row.original.id}`}>
            {row.original.name}
          </Link>
        ),
      },
      {
        id: 'status',
        header: 'Status',
        accessorFn: (c) => STATUS_ORDER[c.status],
        cell: ({ row }) => <StatusBadge status={row.original.status} />,
      },
      {
        id: 'organization',
        header: 'Organization',
        accessorFn: (c) => c.organization_name ?? undefined,
        sortUndefined: 'last',
        cell: ({ row }) =>
          row.original.organization_id ? (
            <Link to={`/organizations/${row.original.organization_id}`}>
              {row.original.organization_name}
            </Link>
          ) : null,
      },
      {
        id: 'job_title',
        header: 'Job title',
        accessorFn: (c) => c.job_title ?? undefined,
        sortUndefined: 'last',
      },
      {
        id: 'email',
        header: 'Email',
        accessorFn: (c) => c.email ?? undefined,
        sortUndefined: 'last',
        cell: ({ row }) =>
          row.original.email ? (
            <a href={`mailto:${row.original.email}`}>{row.original.email}</a>
          ) : null,
      },
      {
        id: 'phone',
        header: 'Phone',
        accessorFn: (c) => c.phone ?? undefined,
        sortUndefined: 'last',
        cell: ({ row }) => <span className="nowrap">{row.original.phone}</span>,
      },
      {
        id: 'actions',
        header: () => <span className="sr-only">Actions</span>,
        enableSorting: false,
        meta: { actions: true },
        cell: ({ row }) => (
          <RowActions
            name={row.original.name}
            onEdit={() => setEditing(row.original)}
            onDelete={() => setDeleting({ id: row.original.id, name: row.original.name })}
          />
        ),
      },
    ],
    [],
  )

  const shown = useMemo(
    () => (data && status !== 'all' ? data.filter((c) => c.status === status) : data),
    [data, status],
  )
  const chips = [
    { value: 'all', label: 'All', count: data?.length ?? 0 },
    ...meta.statuses.map((s) => ({
      value: s.key,
      label: s.name,
      count: data?.filter((c) => c.status === s.key).length ?? 0,
    })),
  ]

  if (error && !data) return <LoadError error={error} onRetry={() => void refetch()} />

  return (
    <main className="page">
      <div className="page-head">
        <h1>Contacts</h1>
        <button type="button" className="button button-primary" onClick={() => setAdding(true)}>
          <Plus aria-hidden="true" />
          New contact
        </button>
      </div>
      {shown ? (
        <DataTable
          data={shown}
          columns={columns}
          searchText={(c) => [c.name, c.email, c.job_title, c.organization_name]}
          searchLabel="Search contacts"
          noun={NOUNS[status]}
          defaultSort={[{ id: 'name', desc: false }]}
          resetKey={status}
          toolbar={<FilterChips label="Status" chips={chips} value={status} onChange={setStatus} />}
          empty={<EmptyState>{EMPTY[status]}</EmptyState>}
        />
      ) : (
        <div className="panel table-panel">
          <Skeleton rows={10} height={28} />
        </div>
      )}
      <ContactFormPanel open={adding} onClose={() => setAdding(false)} />
      <ContactFormPanel
        open={editing != null}
        contact={editing ?? undefined}
        onClose={() => setEditing(null)}
      />
      <DeleteRecordDialog kind="contacts" target={deleting} onClose={() => setDeleting(null)} />
    </main>
  )
}

// ---------------------------------------------------------------- the record page

/** The contact's follow-ups that aren't done, soonest first, each with Done (R-REC-2). */
function FollowUps({ items, today }: { items: Activity[]; today: string }) {
  const toast = useToast()
  const setDone = useSetDone()
  if (items.length === 0) return <p className="muted empty-small">No open follow-ups.</p>
  return (
    <ul className="list">
      {items.map((a) => {
        const overdue = isOverdue(a.follow_up_date, a.done, today)
        return (
          <li key={a.id} className="list-item">
            <div className="list-main">
              <Checkbox
                checked={a.done}
                label={`Done: ${a.description}`}
                onChange={(done) =>
                  setDone.mutate(
                    { id: a.id, done },
                    {
                      onSuccess: () => toast('Follow-up done'),
                      onError: (error) =>
                        toast(`Not saved. ${errorMessage(error)}`, { tone: 'error' }),
                    },
                  )
                }
              />
              <span className="follow-up-text">{a.description}</span>
            </div>
            <div className={cx('list-end', overdue && 'text-alert')}>
              {formatDate(a.follow_up_date, today)}
            </div>
            <div className="list-sub">
              {overdue && (
                <span className="text-alert">{overdueText(a.follow_up_date!, today)}</span>
              )}
              {a.deal_id && <Link to={`/deals/${a.deal_id}`}>{a.deal_name}</Link>}
            </div>
          </li>
        )
      })}
    </ul>
  )
}

export function ContactPage({ id }: { id: number }) {
  const today = useMeta().data!.today
  const { data: contact, error, refetch } = useContact(id)
  const navigate = useNavigate()
  const [editing, setEditing] = useState(false)
  const [deleting, setDeleting] = useState(false)
  if (!contact) return <RecordState error={error} onRetry={() => void refetch()} />

  return (
    <main className="page">
      <section className="panel record-head" aria-label="Contact">
        <div>
          <div className="record-title">
            <h1>{contact.name}</h1>
            <StatusBadge status={contact.status} />
          </div>
          <dl className="record-facts">
            <Fact label="Job title">
              {contact.job_title ?? <span className="muted">None</span>}
            </Fact>
            <Fact label="Organization">
              {contact.organization_id ? (
                <Link to={`/organizations/${contact.organization_id}`}>
                  {contact.organization_name}
                </Link>
              ) : (
                <span className="muted">None</span>
              )}
            </Fact>
            <Fact label="Email">
              {contact.email ? (
                <a href={`mailto:${contact.email}`}>{contact.email}</a>
              ) : (
                <span className="muted">None</span>
              )}
            </Fact>
            <Fact label="Phone">
              {contact.phone ? (
                <span className="mono">{contact.phone}</span>
              ) : (
                <span className="muted">None</span>
              )}
            </Fact>
            <Fact label="Added by">
              <span className="added-by">{personLabel(contact.created_by)}</span>
            </Fact>
          </dl>
        </div>
        <RecordButtons
          name={contact.name}
          onEdit={() => setEditing(true)}
          onDelete={() => setDeleting(true)}
        />
      </section>

      <div className="record-grid">
        <TimelinePanel
          on="contact"
          id={contact.id}
          link={{ contact_id: contact.id, deal_id: null }}
          deals={contact.deals}
        />
        <div className="record-side">
          <section className="panel" aria-labelledby="contact-deals">
            <div className="panel-head">
              <h2 id="contact-deals">
                Deals <span className="panel-sub">{contact.deals.length}</span>
              </h2>
            </div>
            <DealList
              deals={contact.deals}
              today={today}
              empty="Not the main contact on any deal."
            />
          </section>
          <section className="panel" aria-labelledby="contact-follow-ups">
            <div className="panel-head">
              <h2 id="contact-follow-ups">
                Open follow-ups <span className="panel-sub">{contact.follow_ups.length}</span>
              </h2>
            </div>
            <FollowUps items={contact.follow_ups} today={today} />
          </section>
        </div>
      </div>

      <ContactFormPanel open={editing} contact={contact} onClose={() => setEditing(false)} />
      <DeleteRecordDialog
        kind="contacts"
        target={deleting ? { id: contact.id, name: contact.name } : null}
        onClose={() => setDeleting(false)}
        onDeleted={() => navigate('/contacts')}
      />
    </main>
  )
}
