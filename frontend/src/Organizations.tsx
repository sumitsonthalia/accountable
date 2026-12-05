/** The organizations table (R-TBL) and the organization page (R-REC-1). */

import type { ColumnDef } from '@tanstack/react-table'
import { Plus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import {
  useMeta,
  useOrganization,
  useOrganizations,
  type Contact,
  type OrganizationRow,
} from './api'
import { DealList } from './Deals'
import {
  ContactFormPanel,
  DealFormPanel,
  DeleteRecordDialog,
  OrganizationFormPanel,
  type DeleteTarget,
} from './forms'
import { formatMoney } from './lib'
import { personLabel } from './people'
import { DataTable, RowActions } from './table'
import {
  EmptyState,
  Fact,
  LoadError,
  RecordButtons,
  RecordState,
  Skeleton,
  StatusBadge,
  WebsiteLink,
  websiteText,
} from './ui'

// ---------------------------------------------------------------- the table

export function OrganizationsPage() {
  const { data, error, refetch } = useOrganizations()
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<OrganizationRow | null>(null)
  const [deleting, setDeleting] = useState<DeleteTarget | null>(null)

  const columns = useMemo<ColumnDef<OrganizationRow, unknown>[]>(
    () => [
      {
        id: 'name',
        header: 'Name',
        accessorFn: (o) => o.name,
        cell: ({ row }) => (
          <Link className="record-link" to={`/organizations/${row.original.id}`}>
            {row.original.name}
          </Link>
        ),
      },
      {
        id: 'industry',
        header: 'Industry',
        accessorFn: (o) => o.industry ?? undefined,
        sortUndefined: 'last',
      },
      {
        id: 'website',
        header: 'Website',
        accessorFn: (o) => (o.website ? websiteText(o.website) : undefined),
        sortUndefined: 'last',
        cell: ({ row }) =>
          row.original.website ? <WebsiteLink url={row.original.website} /> : null,
      },
      {
        id: 'contacts',
        header: 'Contacts',
        accessorFn: (o) => o.contact_count,
        meta: { numeric: true },
      },
      {
        id: 'open_deals',
        header: 'Open deals',
        accessorFn: (o) => o.open_deal_count,
        meta: { numeric: true },
      },
      {
        id: 'open_value',
        header: 'Open value',
        accessorFn: (o) => o.open_value,
        cell: ({ row }) => formatMoney(row.original.open_value),
        meta: { numeric: true },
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

  if (error && !data) return <LoadError error={error} onRetry={() => void refetch()} />

  return (
    <main className="page">
      <div className="page-head">
        <h1>Organizations</h1>
        <button type="button" className="button button-primary" onClick={() => setAdding(true)}>
          <Plus aria-hidden="true" />
          New organization
        </button>
      </div>
      {data ? (
        <DataTable
          data={data}
          columns={columns}
          searchText={(o) => [o.name, o.industry, o.website]}
          searchLabel="Search organizations"
          noun="organizations"
          defaultSort={[{ id: 'name', desc: false }]}
          empty={
            <EmptyState>No organizations yet. Add the first with "New organization".</EmptyState>
          }
        />
      ) : (
        <div className="panel table-panel">
          <Skeleton rows={10} height={28} />
        </div>
      )}
      <OrganizationFormPanel open={adding} onClose={() => setAdding(false)} />
      <OrganizationFormPanel
        open={editing != null}
        organization={editing ?? undefined}
        onClose={() => setEditing(null)}
      />
      <DeleteRecordDialog
        kind="organizations"
        target={deleting}
        onClose={() => setDeleting(null)}
      />
    </main>
  )
}

// ---------------------------------------------------------------- the record page

/** A record's contacts: name, status, job title and email (R-REC-1). */
export function ContactList({ contacts, empty }: { contacts: Contact[]; empty: string }) {
  if (contacts.length === 0) return <p className="muted empty-small">{empty}</p>
  return (
    <ul className="list">
      {contacts.map((contact) => (
        <li key={contact.id} className="list-item">
          <div className="list-main">
            <Link to={`/contacts/${contact.id}`}>{contact.name}</Link>
            <StatusBadge status={contact.status} />
          </div>
          <div className="list-sub">
            {contact.job_title && <span>{contact.job_title}</span>}
            {contact.email && <a href={`mailto:${contact.email}`}>{contact.email}</a>}
          </div>
        </li>
      ))}
    </ul>
  )
}

export function OrganizationPage({ id }: { id: number }) {
  const today = useMeta().data!.today
  const { data: organization, error, refetch } = useOrganization(id)
  const navigate = useNavigate()
  const [editing, setEditing] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [addingContact, setAddingContact] = useState(false)
  const [addingDeal, setAddingDeal] = useState(false)
  if (!organization) return <RecordState error={error} onRetry={() => void refetch()} />
  const { summary } = organization

  return (
    <main className="page">
      <section className="panel record-head" aria-label="Organization">
        <div>
          <div className="record-title">
            <h1>{organization.name}</h1>
          </div>
          <dl className="record-facts">
            <Fact label="Industry">
              {organization.industry ?? <span className="muted">None</span>}
            </Fact>
            <Fact label="Website">
              {organization.website ? (
                <WebsiteLink url={organization.website} />
              ) : (
                <span className="muted">None</span>
              )}
            </Fact>
            <Fact label="Added by">
              <span className="added-by">{personLabel(organization.created_by)}</span>
            </Fact>
          </dl>
          {organization.notes && <p className="record-notes">{organization.notes}</p>}
        </div>
        <RecordButtons
          name={organization.name}
          onEdit={() => setEditing(true)}
          onDelete={() => setDeleting(true)}
        />
      </section>

      <section className="panel strip" aria-label="Summary">
        <div className="summary-figure">
          <span className="summary-label">Open deals</span>
          <b className="mono">{summary.open_deals}</b>
        </div>
        <div className="summary-figure">
          <span className="summary-label">Open value</span>
          <b className="mono">{formatMoney(summary.open_value)}</b>
        </div>
        <div className="summary-figure">
          <span className="summary-label">Value won</span>
          <b className="mono">{formatMoney(summary.won_value)}</b>
        </div>
      </section>

      <div className="record-grid record-grid-even">
        <section className="panel" aria-labelledby="organization-contacts">
          <div className="panel-head">
            <h2 id="organization-contacts">
              Contacts <span className="panel-sub">{organization.contacts.length}</span>
            </h2>
            <button
              type="button"
              className="button button-small"
              onClick={() => setAddingContact(true)}
            >
              <Plus aria-hidden="true" />
              Add contact
            </button>
          </div>
          <ContactList contacts={organization.contacts} empty="No contacts yet." />
        </section>
        <section className="panel" aria-labelledby="organization-deals">
          <div className="panel-head">
            <h2 id="organization-deals">
              Deals <span className="panel-sub">{organization.deals.length}</span>
            </h2>
            <button
              type="button"
              className="button button-small"
              onClick={() => setAddingDeal(true)}
            >
              <Plus aria-hidden="true" />
              Add deal
            </button>
          </div>
          <DealList deals={organization.deals} today={today} empty="No deals yet." />
        </section>
      </div>

      <OrganizationFormPanel
        open={editing}
        organization={organization}
        onClose={() => setEditing(false)}
      />
      <ContactFormPanel
        open={addingContact}
        defaults={{ organization_id: organization.id }}
        onClose={() => setAddingContact(false)}
      />
      <DealFormPanel
        open={addingDeal}
        defaults={{ stage: 'new', organization_id: organization.id }}
        onClose={() => setAddingDeal(false)}
      />
      <DeleteRecordDialog
        kind="organizations"
        target={deleting ? { id: organization.id, name: organization.name } : null}
        onClose={() => setDeleting(false)}
        onDeleted={() => navigate('/organizations')}
      />
    </main>
  )
}
