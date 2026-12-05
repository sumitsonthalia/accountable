/**
 * The query client, the sign-in gate (R-AUTH-2), the routes (R-SHELL-2), the top bar from
 * mockup D, and the not-found and server-down screens.
 */

import {
  QueryClient,
  QueryClientProvider,
  notifyManager,
  useQueryClient,
} from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { Tooltip } from 'radix-ui'
import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Link, NavLink, Route, Routes, useLocation, useParams } from 'react-router'
import { ApiError, useMeta } from './api'
import { useSession } from './auth'
import { ContactPage, ContactsPage } from './Contacts'
import Dashboard from './Dashboard'
import { DealPage, DealsPage } from './Deals'
import { DealFormPanel } from './forms'
import { OrganizationPage, OrganizationsPage } from './Organizations'
import { UserMenu } from './menu'
import Pipeline from './Pipeline'
import { SearchBox } from './search'
import SignIn from './SignIn'
import './styles.css'
import { applyTheme, readStoredTheme } from './theme'
import { NotFound, ServerDown, Skeleton, Toasts } from './ui'

const SECTIONS = [
  { to: '/', label: 'Dashboard' },
  { to: '/pipeline', label: 'Pipeline' },
  { to: '/deals', label: 'Deals' },
  { to: '/contacts', label: 'Contacts' },
  { to: '/organizations', label: 'Organizations' },
]

// ---------------------------------------------------------------- the top bar (R-SHELL-1)

function TopBar({ ready }: { ready: boolean }) {
  const [adding, setAdding] = useState(false)
  return (
    <header className="topbar">
      <Link className="brand" to="/">
        <span className="brand-mark" aria-hidden="true">
          A
        </span>
        <span className="brand-name">Accountable</span>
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
      <div className="topbar-end">
        {ready && <SearchBox />}
        <button
          type="button"
          className="button button-primary"
          onClick={() => setAdding(true)}
          disabled={!ready}
        >
          <Plus aria-hidden="true" />
          New deal
        </button>
        <UserMenu />
      </div>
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

/**
 * Signed out, every URL shows the sign-in screen, and signing in opens the same URL (R-AUTH-2).
 * Signing out forgets every record this browser loaded (R-AUTH-6).
 */
function Gate() {
  const session = useSession()
  const queries = useQueryClient()
  const signedIn = session !== null
  useEffect(() => {
    if (!signedIn) queries.clear()
  }, [signedIn, queries])
  return signedIn ? <App /> : <SignIn />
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
            <Gate />
          </BrowserRouter>
        </Toasts>
      </Tooltip.Provider>
    </QueryClientProvider>
  </StrictMode>,
)
