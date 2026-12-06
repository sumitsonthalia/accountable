/**
 * Shared pieces: toasts, badges, skeletons and empty states, the server-down and not-found
 * screens, record-page pieces, SidePanel, ConfirmDelete and Timeline. The tables are in
 * table.tsx and the form fields in fields.tsx.
 */

import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  Mail,
  Pencil,
  Phone,
  Trash2,
  TrendingUp,
  X,
  XCircle,
} from 'lucide-react'
import { AlertDialog, Dialog, Toast, Tooltip } from 'radix-ui'
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { Link } from 'react-router'
import {
  ApiError,
  isServerDown,
  type Activity,
  type DeleteImpact,
  type StageKey,
  type Status,
} from './api'
import { Checkbox } from './fields'
import { STAGE_NAMES, cx, formatDate, formatWhen, isOverdue, overdueText, plural } from './lib'
import { personLabel } from './people'

// ---------------------------------------------------------------- toasts

type Tone = 'success' | 'error'
interface ToastItem {
  id: number
  title: string
  description?: string
  tone: Tone
}

const ToastContext = createContext<
  (title: string, options?: { description?: string; tone?: Tone }) => void
>(() => {})

/** Shows a short message in the bottom corner. Errors stay until dismissed (R-SHELL-4). */
export const useToast = () => useContext(ToastContext)

export function Toasts({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])
  const next = useRef(1)
  const show = useCallback((title: string, options: { description?: string; tone?: Tone } = {}) => {
    const item = {
      id: next.current++,
      title,
      description: options.description,
      tone: options.tone ?? 'success',
    }
    setItems((current) => [...current.slice(-3), item])
  }, [])
  const remove = (id: number) => setItems((current) => current.filter((t) => t.id !== id))
  return (
    <ToastContext.Provider value={show}>
      <Toast.Provider swipeDirection="right" label="Notification">
        {children}
        {items.map((t) => (
          <Toast.Root
            key={t.id}
            className={cx('toast', `toast-${t.tone}`)}
            type={t.tone === 'error' ? 'foreground' : 'background'}
            duration={t.tone === 'error' ? Infinity : 4000}
            onOpenChange={(open) => !open && remove(t.id)}
          >
            {t.tone === 'error' ? (
              <XCircle className="toast-icon" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="toast-icon" aria-hidden="true" />
            )}
            <div className="toast-text">
              <Toast.Title className="toast-title">{t.title}</Toast.Title>
              {t.description && (
                <Toast.Description className="toast-description">{t.description}</Toast.Description>
              )}
            </div>
            {t.tone === 'error' && (
              <Toast.Close className="icon-button toast-close" aria-label="Dismiss">
                <X aria-hidden="true" />
              </Toast.Close>
            )}
          </Toast.Root>
        ))}
        <Toast.Viewport className="toast-viewport" />
      </Toast.Provider>
    </ToastContext.Provider>
  )
}

/** The message for a failed request. */
export function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message
  return 'Something went wrong. Nothing was saved.'
}

// ---------------------------------------------------------------- badges and small pieces

export function StageBadge({ stage }: { stage: StageKey }) {
  return <span className={cx('badge', `stage-${stage}`)}>{STAGE_NAMES[stage]}</span>
}

const STATUS_NAMES: Record<Status, string> = {
  lead: 'Lead',
  qualified: 'Qualified',
  customer: 'Customer',
}

export function StatusBadge({ status }: { status: Status }) {
  return <span className={cx('badge', `status-${status}`)}>{STATUS_NAMES[status]}</span>
}

export function LateBadge() {
  return <span className="badge badge-late">Late</span>
}

export const KIND_LABELS: Record<Activity['kind'], string> = {
  note: 'Note',
  call: 'Call',
  email: 'Email',
  stage_change: 'Stage change',
}

export function KindIcon({ kind }: { kind: Activity['kind'] }) {
  const Icon = { note: FileText, call: Phone, email: Mail, stage_change: TrendingUp }[kind]
  return <Icon className="kind-icon" aria-hidden="true" />
}

export function Tip({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Tooltip.Root delayDuration={400}>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content className="tooltip" sideOffset={6}>
          {label}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  )
}

/**
 * A ref for a list that scrolls inside its panel. While more of the list is below what shows,
 * it has `data-more`, which fades its bottom edge (spec §6.3), so a row cut off at the edge
 * reads as "scroll for more". Kept up to date as it scrolls, resizes and its rows change.
 */
export function useFadeWhenMore<T extends HTMLElement>(): (node: T | null) => void {
  const stop = useRef<() => void>(undefined)
  return useCallback((node: T | null) => {
    stop.current?.()
    stop.current = undefined
    if (!node) return
    const update = () =>
      node.toggleAttribute('data-more', node.scrollHeight - node.scrollTop - node.clientHeight > 1)
    update()
    node.addEventListener('scroll', update, { passive: true })
    const rows = new MutationObserver(update)
    rows.observe(node, { childList: true, subtree: true })
    const size = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(update)
    size?.observe(node)
    stop.current = () => {
      node.removeEventListener('scroll', update)
      rows.disconnect()
      size?.disconnect()
    }
  }, [])
}

export function Skeleton({ rows = 6, height = 20 }: { rows?: number; height?: number }) {
  return (
    <div className="skeleton" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <div
          key={i}
          className="skeleton-bar"
          style={{ height, width: `${92 - ((i * 17) % 30)}%` }}
        />
      ))}
    </div>
  )
}

export function EmptyState({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      <p>{children}</p>
      {action}
    </div>
  )
}

export function ServerDown({ onRetry }: { onRetry: () => void }) {
  return (
    <main className="page page-message">
      <div className="panel message-panel" role="alert">
        <AlertTriangle className="message-icon" aria-hidden="true" />
        <h1>Can't reach Accountable's server</h1>
        <p>
          Is <code>npm run dev</code> still running?
        </p>
        <button type="button" className="button button-primary" onClick={onRetry}>
          Retry
        </button>
      </div>
    </main>
  )
}

// ---------------------------------------------------------------- record pages

/** `https://acme.com/` → `acme.com`, for showing a website. */
export const websiteText = (url: string) => url.replace(/^https?:\/\//i, '').replace(/\/$/, '')

/** A website, opening in a new tab (R-TBL-8). */
export function WebsiteLink({ url }: { url: string }) {
  return (
    <a href={url} target="_blank" rel="noopener noreferrer">
      {websiteText(url)}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  )
}

/** One labelled fact in a record page's header. Use inside a `<dl className="record-facts">`. */
export function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="fact">
      <dt className="fact-label">{label}</dt>
      <dd className="fact-value">{children}</dd>
    </div>
  )
}

/** Edit and Delete in a record page's header (R-REC-1 to 3). */
export function RecordButtons({
  name,
  onEdit,
  onDelete,
}: {
  name: string
  onEdit: () => void
  onDelete: () => void
}) {
  return (
    <div className="record-buttons">
      <button type="button" className="button" onClick={onEdit} aria-label={`Edit ${name}`}>
        <Pencil aria-hidden="true" />
        Edit
      </button>
      <button
        type="button"
        className="button button-quiet-danger"
        onClick={onDelete}
        aria-label={`Delete ${name}`}
      >
        <Trash2 aria-hidden="true" />
        Delete
      </button>
    </div>
  )
}

/** A record page that is loading, missing ("Page not found", R-SHELL-3) or failed. */
export function RecordState({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  if (error instanceof ApiError && error.status === 404) return <NotFound />
  if (error) return <LoadError error={error} onRetry={onRetry} />
  return (
    <main className="page">
      <div className="panel">
        <Skeleton rows={3} height={24} />
      </div>
    </main>
  )
}

/** A page whose data didn't load: the server-down screen, or the error with a Retry. */
export function LoadError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  if (isServerDown(error)) return <ServerDown onRetry={onRetry} />
  return (
    <main className="page page-message">
      <div className="panel message-panel" role="alert">
        <AlertTriangle className="message-icon" aria-hidden="true" />
        <h1>This page didn't load</h1>
        <p>{errorMessage(error)}</p>
        <button type="button" className="button button-primary" onClick={onRetry}>
          Retry
        </button>
      </div>
    </main>
  )
}

export function NotFound() {
  return (
    <main className="page page-message">
      <div className="panel message-panel">
        <h1>Page not found</h1>
        <p>There's nothing here. It may have been deleted.</p>
        <Link className="button button-primary" to="/">
          Go to the dashboard
        </Link>
      </div>
    </main>
  )
}

// ---------------------------------------------------------------- SidePanel

/**
 * Radix gives focus back to a dialog's Trigger when it closes. These dialogs open from state,
 * with no Trigger, so they remember what had focus when they opened and give it back (spec §8).
 * `first` says where focus starts; without it, Radix decides.
 */
function useFocusReturn(first?: (content: HTMLElement) => HTMLElement | null) {
  const opener = useRef<HTMLElement | null>(null)
  return {
    onOpenAutoFocus: (event: Event) => {
      opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
      const target = first?.(event.currentTarget as HTMLElement)
      if (target) {
        event.preventDefault()
        target.focus()
      }
    },
    onCloseAutoFocus: (event: Event) => {
      event.preventDefault()
      if (opener.current?.isConnected) opener.current.focus()
      opener.current = null
    },
  }
}

/** A form panel starts on its first field. */
const firstField = (content: HTMLElement) =>
  content.querySelector<HTMLElement>('.side-body :is(input, textarea, button):not([disabled])')

/**
 * The form panel that slides in from the right (R-FORM-1). Esc, Cancel and clicking outside
 * close it, asking "Discard changes?" first if anything has been typed.
 */
export function SidePanel({
  open,
  title,
  dirty,
  onClose,
  children,
  footer,
}: {
  open: boolean
  title: string
  dirty: boolean
  onClose: () => void
  children: ReactNode
  footer: ReactNode
}) {
  const [confirming, setConfirming] = useState(false)
  const requestClose = () => (dirty ? setConfirming(true) : onClose())
  const panelFocus = useFocusReturn(firstField)
  const discardFocus = useFocusReturn()
  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && requestClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content
          className="side-panel"
          aria-describedby={undefined}
          {...panelFocus}
          // R-FORM-1: Esc and Cancel close the panel; a click on the dimmed page doesn't.
          onInteractOutside={(event) => event.preventDefault()}
          onEscapeKeyDown={(event) => {
            // Esc in an open search list closes the list (SearchSelect), not the panel.
            if (event.target instanceof Element && event.target.closest('.search-select-box'))
              event.preventDefault()
          }}
        >
          <header className="side-head">
            <Dialog.Title className="side-title">{title}</Dialog.Title>
            <button type="button" className="icon-button" aria-label="Close" onClick={requestClose}>
              <X aria-hidden="true" />
            </button>
          </header>
          <div className="side-body">{children}</div>
          <footer className="side-foot">
            {footer}
            <button type="button" className="button" onClick={requestClose}>
              Cancel
            </button>
          </footer>
          <AlertDialog.Root open={confirming} onOpenChange={setConfirming}>
            <AlertDialog.Portal>
              <AlertDialog.Overlay className="overlay overlay-top" />
              <AlertDialog.Content className="dialog dialog-small" {...discardFocus}>
                <AlertDialog.Title className="dialog-title">Discard changes?</AlertDialog.Title>
                <AlertDialog.Description className="dialog-text">
                  What you've typed won't be saved.
                </AlertDialog.Description>
                <div className="dialog-buttons">
                  <AlertDialog.Cancel className="button">Keep editing</AlertDialog.Cancel>
                  <AlertDialog.Action
                    className="button button-danger"
                    onClick={() => {
                      setConfirming(false)
                      onClose()
                    }}
                  >
                    Discard
                  </AlertDialog.Action>
                </div>
              </AlertDialog.Content>
            </AlertDialog.Portal>
          </AlertDialog.Root>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

// ---------------------------------------------------------------- ConfirmDelete

type ImpactCount = (key: keyof DeleteImpact) => number

function organizationImpact(n: ImpactCount): string[] {
  const contacts = n('contacts')
  const deals = n('deals')
  if (!contacts && !deals) return ['No contacts or deals are linked to it.']
  const what = [contacts && plural(contacts, 'contact'), deals && plural(deals, 'deal')]
    .filter(Boolean)
    .join(' and ')
  return [`${what} will stay, with no organization.`]
}

function contactImpact(n: ImpactCount): string[] {
  const sentences: string[] = []
  if (n('deals')) sentences.push(`${plural(n('deals'), 'deal')} will stay, with no main contact.`)
  if (n('activities_deleted'))
    sentences.push(
      `${plural(n('activities_deleted'), 'activity', 'activities')} linked only to this contact will be deleted.`,
    )
  if (n('activities_kept'))
    sentences.push(
      `${plural(n('activities_kept'), 'activity', 'activities')} also linked to a deal will stay on the deal.`,
    )
  if (!sentences.length) sentences.push('No deals or activities are linked to them.')
  return sentences
}

function dealImpact(n: ImpactCount): string[] {
  const sentences: string[] = []
  if (n('stage_changes'))
    sentences.push(`${plural(n('stage_changes'), 'stage change')} will be deleted.`)
  if (n('activities_deleted'))
    sentences.push(
      `${plural(n('activities_deleted'), 'activity', 'activities')} linked only to this deal will be deleted.`,
    )
  if (n('activities_kept'))
    sentences.push(
      `${plural(n('activities_kept'), 'activity', 'activities')} also linked to a contact will stay on the contact's timeline.`,
    )
  sentences.push('The main contact is not changed.')
  return sentences
}

/** What deleting will do to linked records, as short sentences (R-DEL-2 to 5). */
export function impactSentences(
  kind: 'organizations' | 'contacts' | 'deals' | 'activities',
  impact?: DeleteImpact,
): string[] {
  if (kind === 'activities' || !impact) return []
  const n: ImpactCount = (key) => Number(impact[key] ?? 0)
  if (kind === 'organizations') return organizationImpact(n)
  if (kind === 'contacts') return contactImpact(n)
  return dealImpact(n)
}

export function ConfirmDelete({
  open,
  title,
  sentences,
  loading,
  busy,
  onCancel,
  onConfirm,
}: {
  open: boolean
  title: string
  sentences: string[]
  loading?: boolean
  busy?: boolean
  onCancel: () => void
  onConfirm: () => void
}) {
  const focus = useFocusReturn()
  return (
    <AlertDialog.Root open={open} onOpenChange={(next) => !next && onCancel()}>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="overlay" />
        <AlertDialog.Content className="dialog" {...focus}>
          <div className="dialog-icon" aria-hidden="true">
            <Trash2 />
          </div>
          <AlertDialog.Title className="dialog-title">{title}</AlertDialog.Title>
          <AlertDialog.Description asChild>
            <div className="dialog-text">
              {loading ? (
                <Skeleton rows={2} height={14} />
              ) : (
                sentences.map((sentence) => <p key={sentence}>{sentence}</p>)
              )}
            </div>
          </AlertDialog.Description>
          <div className="dialog-buttons">
            <AlertDialog.Cancel className="button">Cancel</AlertDialog.Cancel>
            <button
              type="button"
              className="button button-danger"
              onClick={onConfirm}
              disabled={loading || busy}
            >
              Delete
            </button>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )
}

// ---------------------------------------------------------------- Timeline

/**
 * A contact's or deal's timeline, newest first (R-REC-4). Stage changes are quieter and have
 * no Edit or Delete. `on` says which record the page is for, so each entry links the other.
 */
export function Timeline({
  items,
  total,
  today,
  on,
  hasMore,
  loadingMore,
  onShowMore,
  onEdit,
  onDelete,
  onToggleDone,
}: {
  items: Activity[]
  total: number
  today: string
  on: 'contact' | 'deal'
  hasMore: boolean
  loadingMore?: boolean
  onShowMore: () => void
  onEdit: (activity: Activity) => void
  onDelete: (activity: Activity) => void
  onToggleDone: (activity: Activity, done: boolean) => void
}) {
  // Newest first by "when", as the backend sends them; the same rule here keeps pages in order.
  const ordered = useMemo(
    () => [...items].sort((a, b) => b.occurred_at.localeCompare(a.occurred_at) || b.id - a.id),
    [items],
  )
  if (items.length === 0) {
    return (
      <EmptyState>Nothing logged yet. Log a call, email or note to start the timeline.</EmptyState>
    )
  }
  return (
    <div className="timeline">
      <ol className="timeline-list">
        {ordered.map((a) => {
          const stage = a.kind === 'stage_change'
          const overdue = isOverdue(a.follow_up_date, a.done, today)
          const other =
            on === 'contact'
              ? a.deal_id && { to: `/deals/${a.deal_id}`, label: a.deal_name }
              : a.contact_id && { to: `/contacts/${a.contact_id}`, label: a.contact_name }
          return (
            <li
              key={a.id}
              className={cx('entry', stage && 'entry-stage', overdue && 'entry-overdue')}
            >
              <span className={cx('entry-icon', `entry-icon-${a.kind}`)}>
                <KindIcon kind={a.kind} />
              </span>
              <div className="entry-body">
                <div className="entry-head">
                  <span className="entry-kind">{KIND_LABELS[a.kind]}</span>
                  <time className="entry-when mono" dateTime={a.occurred_at}>
                    {formatWhen(a.occurred_at, today)}
                  </time>
                  <span className="entry-by">by {personLabel(a.created_by)}</span>
                  {other && (
                    <Link className="entry-link" to={other.to}>
                      {other.label}
                    </Link>
                  )}
                </div>
                <p className="entry-text">{a.description}</p>
                {a.follow_up_date && (
                  <div className="entry-follow">
                    <Checkbox
                      checked={a.done}
                      onChange={(done) => onToggleDone(a, done)}
                      label={`Done: ${a.description}`}
                    />
                    <span className={cx('mono', overdue && 'text-alert')}>
                      Follow up {formatDate(a.follow_up_date, today)}
                      {overdue && ` · ${overdueText(a.follow_up_date, today)}`}
                      {a.done && ' · done'}
                    </span>
                  </div>
                )}
              </div>
              {!stage && (
                <div className="entry-actions">
                  <Tip label="Edit">
                    <button
                      type="button"
                      className="icon-button"
                      onClick={() => onEdit(a)}
                      aria-label={`Edit ${KIND_LABELS[a.kind].toLowerCase()}: ${a.description}`}
                    >
                      <Pencil aria-hidden="true" />
                    </button>
                  </Tip>
                  <Tip label="Delete">
                    <button
                      type="button"
                      className="icon-button icon-danger"
                      onClick={() => onDelete(a)}
                      aria-label={`Delete ${KIND_LABELS[a.kind].toLowerCase()}: ${a.description}`}
                    >
                      <Trash2 aria-hidden="true" />
                    </button>
                  </Tip>
                </div>
              )}
            </li>
          )
        })}
      </ol>
      {hasMore && (
        <button
          type="button"
          className="button show-more"
          onClick={onShowMore}
          disabled={loadingMore}
        >
          Show more <span className="muted">({total - items.length} older)</span>
        </button>
      )}
    </div>
  )
}
