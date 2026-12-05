/** The deals table with its stage filter (R-TBL, R-TBL-10) and the deal page with its stage control (R-REC-3). */

import type { ColumnDef } from '@tanstack/react-table'
import { useQueryClient } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import {
  keys,
  useContacts,
  useDeal,
  useDeals,
  useMeta,
  useMoveDeal,
  useOrganizations,
  type Deal,
  type StageKey,
} from './api'
import { DealFormPanel, DeleteRecordDialog, TimelinePanel, type DeleteTarget } from './forms'
import { STAGE_NAMES, STAGES, cx, expectedRevenue, formatDate, formatMoney, isOpen } from './lib'
import { personLabel } from './people'
import { DataTable, FilterChips, RowActions, useUrlChoice } from './table'
import {
  EmptyState,
  Fact,
  LateBadge,
  LoadError,
  RecordButtons,
  RecordState,
  Skeleton,
  StageBadge,
  StatusBadge,
  WebsiteLink,
  errorMessage,
  useToast,
} from './ui'

// ---------------------------------------------------------------- the stage filter

const FILTERS = ['all', 'open', 'late', ...STAGES] as const

function matches(deal: Deal, filter: string): boolean {
  if (filter === 'all') return true
  if (filter === 'open') return isOpen(deal.stage)
  if (filter === 'late') return deal.is_late
  return deal.stage === filter
}

const EMPTY: Record<string, string> = {
  all: 'No deals yet. Add the first with "New deal".',
  open: 'No open deals.',
  late: 'No late deals. Every open deal is on time.',
}

// ---------------------------------------------------------------- the table

export function DealsPage() {
  const today = useMeta().data!.today
  const { data, error, refetch } = useDeals()
  const [filter, setFilter] = useUrlChoice('stage', FILTERS)
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<Deal | null>(null)
  const [deleting, setDeleting] = useState<DeleteTarget | null>(null)

  const columns = useMemo<ColumnDef<Deal, unknown>[]>(
    () => [
      {
        id: 'name',
        header: 'Name',
        accessorFn: (d) => d.name,
        cell: ({ row }) => (
          <Link className="record-link" to={`/deals/${row.original.id}`}>
            {row.original.name}
          </Link>
        ),
      },
      {
        id: 'stage',
        header: 'Stage',
        accessorFn: (d) => STAGES.indexOf(d.stage),
        cell: ({ row }) => <StageBadge stage={row.original.stage} />,
      },
      {
        id: 'organization',
        header: 'Organization',
        accessorFn: (d) => d.organization_name ?? undefined,
        sortUndefined: 'last',
        cell: ({ row }) =>
          row.original.organization_id ? (
            <Link to={`/organizations/${row.original.organization_id}`}>
              {row.original.organization_name}
            </Link>
          ) : null,
      },
      {
        id: 'contact',
        header: 'Main contact',
        accessorFn: (d) => d.contact_name ?? undefined,
        sortUndefined: 'last',
        cell: ({ row }) =>
          row.original.contact_id ? (
            <Link to={`/contacts/${row.original.contact_id}`}>{row.original.contact_name}</Link>
          ) : null,
      },
      {
        id: 'value',
        header: 'Value',
        accessorFn: (d) => d.value,
        cell: ({ row }) => formatMoney(row.original.value),
        meta: { numeric: true },
      },
      {
        id: 'probability',
        header: 'Probability',
        accessorFn: (d) => d.probability,
        cell: ({ row }) => `${row.original.probability}%`,
        meta: { numeric: true },
      },
      {
        id: 'close_date',
        header: 'Close date',
        accessorFn: (d) => d.close_date ?? undefined,
        sortingFn: 'basic',
        sortUndefined: 'last',
        cell: ({ row }) =>
          row.original.is_late ? (
            <span className="late-date">
              {formatDate(row.original.close_date, today)}
              <LateBadge />
            </span>
          ) : (
            formatDate(row.original.close_date, today)
          ),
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
    [today],
  )

  const shown = useMemo(
    () => (data && filter !== 'all' ? data.filter((d) => matches(d, filter)) : data),
    [data, filter],
  )
  const chips = useMemo(
    () =>
      FILTERS.map((value) => ({
        value,
        label:
          value === 'all'
            ? 'All'
            : value === 'open'
              ? 'Open'
              : value === 'late'
                ? 'Late'
                : STAGE_NAMES[value as StageKey],
        count: data?.filter((d) => matches(d, value)).length ?? 0,
      })),
    [data],
  )

  if (error && !data) return <LoadError error={error} onRetry={() => void refetch()} />

  return (
    <main className="page">
      <div className="page-head">
        <h1>Deals</h1>
        <button type="button" className="button button-primary" onClick={() => setAdding(true)}>
          <Plus aria-hidden="true" />
          New deal
        </button>
      </div>
      {shown ? (
        <DataTable
          data={shown}
          columns={columns}
          searchText={(d) => [d.name, d.organization_name, d.contact_name]}
          searchLabel="Search deals"
          noun={
            filter === 'all'
              ? 'deals'
              : `${STAGE_NAMES[filter as StageKey]?.toLowerCase() ?? filter} deals`
          }
          defaultSort={[{ id: 'close_date', desc: false }]}
          resetKey={filter}
          rowClassName={(d) => (d.is_late ? 'row-late' : undefined)}
          toolbar={<FilterChips label="Stage" chips={chips} value={filter} onChange={setFilter} />}
          empty={
            <EmptyState>
              {EMPTY[filter] ?? `No ${STAGE_NAMES[filter as StageKey].toLowerCase()} deals.`}
            </EmptyState>
          }
        />
      ) : (
        <div className="panel table-panel">
          <Skeleton rows={10} height={28} />
        </div>
      )}
      <DealFormPanel open={adding} defaults={{ stage: 'new' }} onClose={() => setAdding(false)} />
      <DealFormPanel
        open={editing != null}
        deal={editing ?? undefined}
        onClose={() => setEditing(null)}
      />
      <DeleteRecordDialog kind="deals" target={deleting} onClose={() => setDeleting(null)} />
    </main>
  )
}

// ---------------------------------------------------------------- a list of deals, for other record pages

/** A record's deals: name, late badge, value, stage and close date (R-REC-1, 2). */
export function DealList({ deals, today, empty }: { deals: Deal[]; today: string; empty: string }) {
  if (deals.length === 0) return <p className="muted empty-small">{empty}</p>
  return (
    <ul className="list">
      {deals.map((deal) => (
        <li key={deal.id} className="list-item">
          <div className="list-main">
            <Link to={`/deals/${deal.id}`}>{deal.name}</Link>
            {deal.is_late && <LateBadge />}
          </div>
          <div className="list-end">{formatMoney(deal.value)}</div>
          <div className="list-sub">
            <StageBadge stage={deal.stage} />
            {deal.close_date && (
              <span className={cx('list-date', deal.is_late && 'text-alert')}>
                {isOpen(deal.stage) ? 'Closes' : 'Closed'} {formatDate(deal.close_date, today)}
              </span>
            )}
          </div>
        </li>
      ))}
    </ul>
  )
}

// ---------------------------------------------------------------- the stage control

/**
 * The six stages in a row, the current one filled. Clicking one moves the deal there, to the
 * bottom of that column, with the same call as dragging its card (R-REC-3). This is the
 * keyboard way to change a deal's stage (R-PIPE-10).
 */
function StageControl({ deal }: { deal: Deal }) {
  const toast = useToast()
  const client = useQueryClient()
  const move = useMoveDeal({
    onFailed: (error) =>
      toast(`The stage wasn't changed. ${errorMessage(error)}`, { tone: 'error' }),
    onMoved: (saved, vars) => {
      // The saved deal goes straight into the page, so the header and the control don't show
      // the old stage while everything reloads.
      client.setQueryData(keys.deal(saved.id), saved)
      toast(
        `${saved.name} moved to ${STAGE_NAMES[vars.stage]}`,
        vars.stage === 'won' || vars.stage === 'lost'
          ? { description: 'Close date set to today' }
          : {},
      )
    },
  })
  // Show the chosen stage at once; the page catches up when the save returns.
  const current = (move.isPending && move.variables?.stage) || deal.stage
  return (
    <div className="stage-control" role="group" aria-label="Stage">
      {STAGES.map((stage) => (
        <button
          key={stage}
          type="button"
          className={cx('stage-step', `stage-${stage}`)}
          aria-current={stage === current ? 'step' : undefined}
          onClick={() => {
            if (stage !== current && !move.isPending)
              move.mutate({ dealId: deal.id, stage, beforeId: null, afterId: null })
          }}
        >
          {STAGE_NAMES[stage]}
        </button>
      ))}
    </div>
  )
}

// ---------------------------------------------------------------- the record page

/** Beside the timeline: who the deal is with, from the lists quick-find already loaded. */
function DealPeople({ deal }: { deal: Deal }) {
  const contact = useContacts().data?.find((c) => c.id === deal.contact_id)
  const organization = useOrganizations().data?.find((o) => o.id === deal.organization_id)
  return (
    <div className="record-side">
      <section className="panel" aria-labelledby="deal-contact">
        <div className="panel-head">
          <h2 id="deal-contact">Main contact</h2>
        </div>
        {contact ? (
          <div className="card-like">
            <div className="list-main">
              <Link to={`/contacts/${contact.id}`}>{contact.name}</Link>
              <StatusBadge status={contact.status} />
            </div>
            {contact.job_title && <p className="muted">{contact.job_title}</p>}
            {contact.email && <a href={`mailto:${contact.email}`}>{contact.email}</a>}
            {contact.phone && <p className="mono">{contact.phone}</p>}
          </div>
        ) : (
          <p className="muted empty-small">No main contact. Choose one with Edit.</p>
        )}
      </section>
      <section className="panel" aria-labelledby="deal-organization">
        <div className="panel-head">
          <h2 id="deal-organization">Organization</h2>
        </div>
        {organization ? (
          <div className="card-like">
            <div className="list-main">
              <Link to={`/organizations/${organization.id}`}>{organization.name}</Link>
            </div>
            {organization.industry && <p className="muted">{organization.industry}</p>}
            {organization.website && <WebsiteLink url={organization.website} />}
            <p className="muted">
              {organization.open_deal_count} open{' '}
              {organization.open_deal_count === 1 ? 'deal' : 'deals'} ·{' '}
              <span className="mono">{formatMoney(organization.open_value)}</span>
            </p>
          </div>
        ) : (
          <p className="muted empty-small">No organization. Choose one with Edit.</p>
        )}
      </section>
    </div>
  )
}

export function DealPage({ id }: { id: number }) {
  const today = useMeta().data!.today
  const { data: deal, error, refetch } = useDeal(id)
  const navigate = useNavigate()
  const [editing, setEditing] = useState(false)
  const [deleting, setDeleting] = useState(false)
  if (!deal) return <RecordState error={error} onRetry={() => void refetch()} />

  return (
    <main className="page">
      <section className="panel record-head" aria-label="Deal">
        <div>
          <div className="record-title">
            <h1>{deal.name}</h1>
            <StageBadge stage={deal.stage} />
            {deal.is_late && <LateBadge />}
          </div>
          <dl className="record-facts">
            <Fact label="Value">
              <span className="mono">{formatMoney(deal.value)}</span>
            </Fact>
            <Fact label="Probability">
              <span className="mono">{deal.probability}%</span>
            </Fact>
            <Fact label="Expected revenue">
              <span className="mono">
                {formatMoney(expectedRevenue(deal.value, deal.probability))}
              </span>
            </Fact>
            <Fact label="Close date">
              {deal.close_date ? (
                <span className={cx(deal.is_late && 'late-date')}>
                  {formatDate(deal.close_date, today)}
                </span>
              ) : (
                <span className="muted">None</span>
              )}
            </Fact>
            <Fact label="Organization">
              {deal.organization_id ? (
                <Link to={`/organizations/${deal.organization_id}`}>{deal.organization_name}</Link>
              ) : (
                <span className="muted">None</span>
              )}
            </Fact>
            <Fact label="Main contact">
              {deal.contact_id ? (
                <Link to={`/contacts/${deal.contact_id}`}>{deal.contact_name}</Link>
              ) : (
                <span className="muted">None</span>
              )}
            </Fact>
            <Fact label="Added by">
              <span className="added-by">{personLabel(deal.created_by)}</span>
            </Fact>
          </dl>
          <StageControl deal={deal} />
        </div>
        <RecordButtons
          name={deal.name}
          onEdit={() => setEditing(true)}
          onDelete={() => setDeleting(true)}
        />
      </section>

      <div className="record-grid">
        <TimelinePanel
          on="deal"
          id={deal.id}
          link={{ contact_id: deal.contact_id, deal_id: deal.id }}
        />
        <DealPeople deal={deal} />
      </div>

      <DealFormPanel open={editing} deal={deal} onClose={() => setEditing(false)} />
      <DeleteRecordDialog
        kind="deals"
        target={deleting ? { id: deal.id, name: deal.name } : null}
        onClose={() => setDeleting(false)}
        onDeleted={() => navigate('/deals')}
      />
    </main>
  )
}
