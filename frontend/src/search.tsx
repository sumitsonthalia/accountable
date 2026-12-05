/**
 * The top bar's search box (R-SHELL-5). The backend searches (`GET /api/search`), a moment
 * after typing stops, so it finds every record, not only those this browser has loaded.
 */

import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Command } from 'cmdk'
import { Search } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { api, type StageKey } from './api'
import { StageBadge } from './ui'

/** Wait this long after the last key before asking the backend. */
export const SEARCH_DELAY_MS = 150

export interface SearchResults {
  organizations: { id: number; name: string; industry: string | null }[]
  contacts: { id: number; name: string; organization_name: string | null }[]
  deals: { id: number; name: string; organization_name: string | null; stage: StageKey }[]
}

interface Item {
  to: string
  label: string
  hint: string | null
  stage?: StageKey
}

/** `value`, once it has stayed the same for `delay` ms; empty until then. */
function useDebounced(value: string, delay: number): string {
  const [settled, setSettled] = useState('')
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay)
    return () => clearTimeout(timer)
  }, [value, delay])
  return settled
}

function groupsOf(results: SearchResults) {
  return [
    {
      heading: 'Organizations',
      items: results.organizations.map((o): Item => ({
        to: `/organizations/${o.id}`,
        label: o.name,
        hint: o.industry,
      })),
    },
    {
      heading: 'Contacts',
      items: results.contacts.map((c): Item => ({
        to: `/contacts/${c.id}`,
        label: c.name,
        hint: c.organization_name,
      })),
    },
    {
      heading: 'Deals',
      items: results.deals.map((d): Item => ({
        to: `/deals/${d.id}`,
        label: d.name,
        hint: d.organization_name,
        stage: d.stage,
      })),
    },
  ].filter((group) => group.items.length > 0)
}

function SearchResultsList({ query, onPick }: { query: string; onPick: (to: string) => void }) {
  const settled = useDebounced(query, SEARCH_DELAY_MS)
  const results = useQuery({
    queryKey: ['search', settled],
    queryFn: () => api<SearchResults>(`/search?q=${encodeURIComponent(settled)}`),
    enabled: settled !== '',
    placeholderData: keepPreviousData,
  })
  const waiting = settled !== query || results.isFetching
  if (!results.data) return <Command.Loading>Searching…</Command.Loading>
  const groups = groupsOf(results.data)
  if (!groups.length) {
    return (
      <div className="search-empty" role="status">
        {waiting ? 'Searching…' : `No matches for "${query}"`}
      </div>
    )
  }
  return (
    <>
      {groups.map((group) => (
        <Command.Group key={group.heading} heading={group.heading} className="search-group">
          {group.items.map((item) => (
            <Command.Item
              key={item.to}
              value={item.to}
              onSelect={() => onPick(item.to)}
              className="search-item"
            >
              <span className="search-label">{item.label}</span>
              {(item.hint || item.stage) && (
                <span className="search-hint">
                  {item.hint && <span className="search-hint-text">{item.hint}</span>}
                  {item.stage && <StageBadge stage={item.stage} />}
                </span>
              )}
            </Command.Item>
          ))}
        </Command.Group>
      ))}
    </>
  )
}

export function SearchBox() {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const navigate = useNavigate()

  // "/" anywhere outside a field puts the cursor in the search box.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (
        e.key !== '/' ||
        e.metaKey ||
        e.ctrlKey ||
        el.closest('input, textarea, select, [contenteditable="true"], [role="dialog"]')
      )
        return
      e.preventDefault()
      inputRef.current?.focus()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  const trimmed = query.trim()
  const showing = open && trimmed !== ''
  // cmdk always marks its input expanded, and points it at the list; the list is always in the
  // page (hidden when empty) so that holds, and the input says whether it shows.
  useEffect(() => {
    inputRef.current?.setAttribute('aria-expanded', String(showing))
  })

  const pick = (to: string) => {
    navigate(to)
    setQuery('')
    setOpen(false)
    inputRef.current?.blur()
  }

  return (
    <Command
      className="search"
      shouldFilter={false}
      label="Search organizations, contacts and deals"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          setQuery('')
          inputRef.current?.blur()
        }
      }}
    >
      <div className="search-field">
        <Search aria-hidden="true" />
        <Command.Input
          ref={inputRef}
          value={query}
          onValueChange={(value) => {
            setQuery(value)
            setOpen(true)
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          placeholder="Search"
          aria-label="Search organizations, contacts and deals"
          maxLength={100}
          className="search-input"
        />
        <kbd className="kbd" aria-hidden="true">
          /
        </kbd>
      </div>
      <Command.List
        className="search-list"
        hidden={!showing}
        onMouseDown={(e) => e.preventDefault()}
      >
        {showing && <SearchResultsList query={trimmed} onPick={pick} />}
      </Command.List>
    </Command>
  )
}
