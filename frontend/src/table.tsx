/** The section tables (R-TBL): DataTable with its row actions, and the filter chips kept in the URL. */

import {
  flexRender,
  getCoreRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState,
} from '@tanstack/react-table'
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Search,
  Trash2,
} from 'lucide-react'
import { useEffect, useId, useMemo, useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router'
import { cx } from './lib'
import { EmptyState, Tip } from './ui'

export interface DataTableProps<T> {
  data: T[]
  columns: ColumnDef<T, unknown>[]
  /** The text each row can be found by (R-TBL-1). */
  searchText: (row: T) => (string | null | undefined)[]
  searchLabel: string
  noun: string
  defaultSort: SortingState
  toolbar?: ReactNode
  rowClassName?: (row: T) => string | undefined
  /** When this changes (a filter), the table goes back to page 1. */
  resetKey?: string
  empty?: ReactNode
}

export const PAGE_SIZE = 50

/** Searching, sorting and 50 rows a page, all in the browser (R-TBL-1 to 3, 7). */
export function DataTable<T>(props: DataTableProps<T>) {
  const {
    data,
    columns,
    searchText,
    searchLabel,
    noun,
    defaultSort,
    toolbar,
    rowClassName,
    resetKey,
    empty,
  } = props
  const [query, setQuery] = useState('')
  const [sorting, setSorting] = useState<SortingState>(defaultSort)
  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: PAGE_SIZE })
  const searchId = useId()

  useEffect(() => {
    setPagination((p) => ({ ...p, pageIndex: 0 }))
  }, [resetKey])

  // One lower-case string per row, built once per data, so each keystroke is a quick scan.
  const index = useMemo(
    () => data.map((row) => searchText(row).filter(Boolean).join('\u0001').toLowerCase()),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data],
  )
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    return q ? data.filter((_, i) => index[i].includes(q)) : data
  }, [data, index, query])

  // A delete or refetch can leave the page past the end: show the last page that has rows.
  const total = rows.length
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const pageIndex = Math.min(pagination.pageIndex, pageCount - 1)

  const table = useReactTable({
    data: rows,
    columns,
    state: { sorting, pagination: { ...pagination, pageIndex } },
    onSortingChange: (updater) => {
      setSorting(updater)
      setPagination((p) => ({ ...p, pageIndex: 0 }))
    },
    onPaginationChange: setPagination,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    enableSortingRemoval: false,
    sortDescFirst: false,
    autoResetPageIndex: false,
  })

  const first = total === 0 ? 0 : pageIndex * PAGE_SIZE + 1
  const last = Math.min(total, (pageIndex + 1) * PAGE_SIZE)

  return (
    <div className="panel table-panel">
      <div className="table-tools">
        <div className="search-box">
          <Search aria-hidden="true" />
          <label htmlFor={searchId} className="sr-only">
            {searchLabel}
          </label>
          <input
            id={searchId}
            type="search"
            placeholder={searchLabel}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setPagination((p) => ({ ...p, pageIndex: 0 }))
            }}
          />
        </div>
        {toolbar}
      </div>
      {data.length === 0 && empty ? (
        empty
      ) : total === 0 ? (
        <EmptyState
          action={
            <button type="button" className="button" onClick={() => setQuery('')}>
              Clear search
            </button>
          }
        >
          No {noun} match "{query}"
        </EmptyState>
      ) : (
        <>
          <div className="table-scroll">
            <table className="table">
              <thead>
                {table.getHeaderGroups().map((group) => (
                  <tr key={group.id}>
                    {group.headers.map((header) => {
                      const sorted = header.column.getIsSorted()
                      const meta = header.column.columnDef.meta as
                        { numeric?: boolean; actions?: boolean } | undefined
                      return (
                        <th
                          key={header.id}
                          className={cx(meta?.numeric && 'numeric', meta?.actions && 'actions')}
                          aria-sort={
                            sorted ? (sorted === 'asc' ? 'ascending' : 'descending') : undefined
                          }
                          scope="col"
                        >
                          {header.column.getCanSort() ? (
                            <button
                              type="button"
                              className="sort-button"
                              onClick={header.column.getToggleSortingHandler()}
                            >
                              {flexRender(header.column.columnDef.header, header.getContext())}
                              {sorted === 'asc' ? (
                                <ArrowUp aria-hidden="true" />
                              ) : sorted === 'desc' ? (
                                <ArrowDown aria-hidden="true" />
                              ) : (
                                <ArrowUpDown aria-hidden="true" className="sort-idle" />
                              )}
                            </button>
                          ) : header.isPlaceholder ? null : (
                            flexRender(header.column.columnDef.header, header.getContext())
                          )}
                        </th>
                      )
                    })}
                  </tr>
                ))}
              </thead>
              <tbody>
                {table.getRowModel().rows.map((row) => (
                  <tr key={row.id} className={rowClassName?.(row.original)}>
                    {row.getVisibleCells().map((cell) => {
                      const meta = cell.column.columnDef.meta as
                        { numeric?: boolean; actions?: boolean } | undefined
                      return (
                        <td
                          key={cell.id}
                          className={cx(meta?.numeric && 'numeric', meta?.actions && 'actions')}
                        >
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="table-foot">
            <p className="table-count">
              Showing {first.toLocaleString('en-US')}–{last.toLocaleString('en-US')} of{' '}
              {total.toLocaleString('en-US')}
            </p>
            {pageCount > 1 && (
              <nav className="pager" aria-label="Pages">
                <button
                  type="button"
                  className="button button-small"
                  onClick={() => setPagination((p) => ({ ...p, pageIndex: pageIndex - 1 }))}
                  disabled={pageIndex === 0}
                >
                  <ChevronLeft aria-hidden="true" />
                  Previous
                </button>
                <span className="pager-text">
                  Page {pageIndex + 1} of {pageCount}
                </span>
                <button
                  type="button"
                  className="button button-small"
                  onClick={() => setPagination((p) => ({ ...p, pageIndex: pageIndex + 1 }))}
                  disabled={pageIndex >= pageCount - 1}
                >
                  Next
                  <ChevronRight aria-hidden="true" />
                </button>
              </nav>
            )}
          </div>
        </>
      )}
    </div>
  )
}

/** Edit and Delete at the end of a row, always visible (R-TBL-5). */
export function RowActions({
  name,
  onEdit,
  onDelete,
}: {
  name: string
  onEdit: () => void
  onDelete: () => void
}) {
  return (
    <div className="row-actions">
      <Tip label="Edit">
        <button type="button" className="icon-button" onClick={onEdit} aria-label={`Edit ${name}`}>
          <Pencil aria-hidden="true" />
        </button>
      </Tip>
      <Tip label="Delete">
        <button
          type="button"
          className="icon-button icon-danger"
          onClick={onDelete}
          aria-label={`Delete ${name}`}
        >
          <Trash2 aria-hidden="true" />
        </button>
      </Tip>
    </div>
  )
}

// ---------------------------------------------------------------- FilterChips

export interface Chip {
  value: string
  label: string
  count: number
}

/**
 * A choice kept in the URL, such as `?status=lead`, so it survives a refresh (R-TBL-9, 10).
 * Anything not in `allowed` reads as `fallback`, which leaves the URL clean.
 */
export function useUrlChoice(
  name: string,
  allowed: readonly string[],
  fallback = 'all',
): [string, (value: string) => void] {
  const [params, setParams] = useSearchParams()
  const raw = params.get(name)
  const value = raw != null && allowed.includes(raw) ? raw : fallback
  const set = (next: string) =>
    setParams(
      (current) => {
        const updated = new URLSearchParams(current)
        if (next === fallback) updated.delete(name)
        else updated.set(name, next)
        return updated
      },
      { replace: true },
    )
  return [value, set]
}

/** A row of choices with counts, such as "Lead 64" (R-TBL-9, 10). The page keeps the choice in the URL. */
export function FilterChips({
  label,
  chips,
  value,
  onChange,
}: {
  label: string
  chips: Chip[]
  value: string
  onChange: (value: string) => void
}) {
  return (
    <div className="chips" role="group" aria-label={label}>
      {chips.map((chip) => (
        <button
          key={chip.value}
          type="button"
          className={cx('chip', chip.value === value && 'chip-on')}
          aria-pressed={chip.value === value}
          onClick={() => onChange(chip.value)}
        >
          {chip.label}
          <span className="chip-count">{chip.count.toLocaleString('en-US')}</span>
        </button>
      ))}
    </div>
  )
}
