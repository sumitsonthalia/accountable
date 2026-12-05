/** The query client, the routes (R-SHELL-2), the top bar from mockup D, and the not-found and server-down screens. */

import { QueryClient, QueryClientProvider, notifyManager } from '@tanstack/react-query'
import { Command } from 'cmdk'
import { Moon, Plus, Search, Sun } from 'lucide-react'
import { Tooltip } from 'radix-ui'
import { StrictMode, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  BrowserRouter,
  Link,
  NavLink,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useParams,
} from 'react-router'
import { ApiError, useContacts, useDeals, useMeta, useOrganizations } from './api'
import { ContactPage, ContactsPage } from './Contacts'
import Dashboard from './Dashboard'
import { DealPage, DealsPage } from './Deals'
import { DealFormPanel } from './forms'
import { OrganizationPage, OrganizationsPage } from './Organizations'
import Pipeline from './Pipeline'
import './styles.css'
import { applyTheme, readStoredTheme, setTheme, useTheme } from './theme'
import { NotFound, ServerDown, Skeleton, Tip, Toasts } from './ui'

const SECTIONS = [
  { to: '/', label: 'Dashboard' },
  { to: '/pipeline', label: 'Pipeline' },
  { to: '/deals', label: 'Deals' },
  { to: '/contacts', label: 'Contacts' },
  { to: '/organizations', label: 'Organizations' },
]

// ---------------------------------------------------------------- quick-find (R-SHELL-5)

const RESULTS_PER_GROUP = 6

function QuickFindResults({ query, onPick }: { query: string; onPick: (to: string) => void }) {
  const organizations = useOrganizations().data
  const contacts = useContacts().data
  const deals = useDeals().data
  const q = query.trim().toLowerCase()
  const groups = [
    {
      heading: 'Deals',
      items: (deals ?? [])
        .filter((d) => d.name.toLowerCase().includes(q))
        .map((d) => ({ to: `/deals/${d.id}`, label: d.name, hint: d.organization_name })),
    },
    {
      heading: 'Contacts',
      items: (contacts ?? [])
        .filter((c) => c.name.toLowerCase().includes(q))
        .map((c) => ({ to: `/contacts/${c.id}`, label: c.name, hint: c.organization_name })),
    },
    {
      heading: 'Organizations',
      items: (organizations ?? [])
        .filter((o) => o.name.toLowerCase().includes(q))
        .map((o) => ({ to: `/organizations/${o.id}`, label: o.name, hint: o.industry })),
    },
  ]
  if (!organizations || !contacts || !deals) return <Command.Loading>Searching…</Command.Loading>
  return (
    <>
      <Command.Empty className="quickfind-empty">Nothing called "{query.trim()}"</Command.Empty>
      {groups.map((group) =>
        group.items.length ? (
          <Command.Group key={group.heading} heading={group.heading} className="quickfind-group">
            {group.items.slice(0, RESULTS_PER_GROUP).map((item) => (
              <Command.Item
                key={item.to}
                value={item.to}
                onSelect={() => onPick(item.to)}
                className="quickfind-item"
              >
                <span className="quickfind-label">{item.label}</span>
                {item.hint && <span className="quickfind-hint">{item.hint}</span>}
              </Command.Item>
            ))}
          </Command.Group>
        ) : null,
      )}
    </>
  )
}

function QuickFind() {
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

  const showing = open && query.trim() !== ''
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
      className="quickfind"
      shouldFilter={false}
      label="Find an organization, contact or deal"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          setQuery('')
          inputRef.current?.blur()
        }
      }}
    >
      <div className="quickfind-box">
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
          aria-label="Find an organization, contact or deal"
          className="quickfind-input"
        />
        <kbd className="kbd" aria-hidden="true">
          /
        </kbd>
      </div>
      <Command.List
        className="quickfind-list"
        hidden={!showing}
        onMouseDown={(e) => e.preventDefault()}
      >
        {showing && <QuickFindResults query={query} onPick={pick} />}
      </Command.List>
    </Command>
  )
}

// ---------------------------------------------------------------- the dark mode toggle (R-SHELL-7)

function ThemeToggle() {
  const theme = useTheme()
  const next = theme === 'dark' ? 'light' : 'dark'
  const label = `Switch to ${next} mode`
  return (
    <Tip label={label}>
      <button
        type="button"
        className="icon-button theme-toggle"
        aria-label={label}
        onClick={() => setTheme(next)}
      >
        {theme === 'dark' ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
      </button>
    </Tip>
  )
}

// ---------------------------------------------------------------- the top bar (R-SHELL-1)

function TopBar({ ready }: { ready: boolean }) {
  const [adding, setAdding] = useState(false)
  return (
    <header className="topbar">
      <Link className="brand" to="/">
        <span className="brand-mark" aria-hidden="true">
          A
        </span>
        Accountable
      </Link>
      <nav className="tabs" aria-label="Sections">
        {SECTIONS.map((s) => (
          <NavLink
            key={s.to}
            to={s.to}
            end={s.to === '/'}
            className={({ isActive }) => (isActive ? 'tab tab-on' : 'tab')}
          >
            {s.label}
          </NavLink>
        ))}
      </nav>
      {ready && <QuickFind />}
      <ThemeToggle />
      <button
        type="button"
        className="button button-primary"
        onClick={() => setAdding(true)}
        disabled={!ready}
      >
        <Plus aria-hidden="true" />
        New deal
      </button>
      {ready && (
        <DealFormPanel open={adding} defaults={{ stage: 'new' }} onClose={() => setAdding(false)} />
      )}
    </header>
  )
}

// ---------------------------------------------------------------- routes

/** A record page's id from the URL; anything that isn't a number is "Page not found". */
function WithId({ page: Page }: { page: (props: { id: number }) => React.ReactNode }) {
  const { id } = useParams()
  return id && /^\d+$/.test(id) ? <Page key={id} id={Number(id)} /> : <NotFound />
}

function ScrollToTop() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])
  return null
}

function App() {
  const meta = useMeta()
  const ready = meta.isSuccess
  return (
    <div className="app">
      <TopBar ready={ready} />
      <ScrollToTop />
      {meta.isPending ? (
        <main className="page">
          <Skeleton rows={8} height={28} />
        </main>
      ) : meta.isError ? (
        <ServerDown onRetry={() => void meta.refetch()} />
      ) : (
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/pipeline" element={<Pipeline />} />
          <Route path="/deals" element={<DealsPage />} />
          <Route path="/deals/:id" element={<WithId page={DealPage} />} />
          <Route path="/contacts" element={<ContactsPage />} />
          <Route path="/contacts/:id" element={<WithId page={ContactPage} />} />
          <Route path="/organizations" element={<OrganizationsPage />} />
          <Route path="/organizations/:id" element={<WithId page={OrganizationPage} />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      )}
    </div>
  )
}

// Cache changes reach the screen in the same frame as the event that made them, so a dropped
// card's figures update before the next paint (plan risk 1), not one timer later.
notifyManager.setScheduler(queueMicrotask)

const client = new QueryClient({
  defaultOptions: {
    queries: {
      // A missing record or a refused request won't change on a retry; a dropped connection might.
      retry: (count, error) =>
        count < 1 && !(error instanceof ApiError && error.status > 0 && error.status < 500),
    },
  },
})

// index.html's script has set the mode already; this covers a page where it didn't run.
applyTheme(readStoredTheme())

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={client}>
      <Tooltip.Provider>
        <Toasts>
          <BrowserRouter>
            <App />
          </BrowserRouter>
        </Toasts>
      </Tooltip.Provider>
    </QueryClientProvider>
  </StrictMode>,
)
