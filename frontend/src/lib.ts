/**
 * Pure helpers: formatting money and dates, the stage rules, the board's moves and totals,
 * and the Zod schemas for the forms. Every date rule takes `today` (from the backend), never
 * the browser's clock (plan choice 9).
 */

import { z } from 'zod'
import type { Activity, Board, Column, Deal, StageKey, Totals } from './api'

/** Class names joined, skipping the ones that are off. */
export const cx = (...names: (string | false | null | undefined)[]) =>
  names.filter(Boolean).join(' ')

// ---------------------------------------------------------------- stages

export const STAGES: StageKey[] = ['new', 'qualified', 'proposal', 'negotiation', 'won', 'lost']
export const OPEN_STAGES: StageKey[] = ['new', 'qualified', 'proposal', 'negotiation']
export const USUAL_PROBABILITY: Record<StageKey, number> = {
  new: 10,
  qualified: 25,
  proposal: 50,
  negotiation: 75,
  won: 100,
  lost: 0,
}
export const STAGE_NAMES: Record<StageKey, string> = {
  new: 'New',
  qualified: 'Qualified',
  proposal: 'Proposal',
  negotiation: 'Negotiation',
  won: 'Won',
  lost: 'Lost',
}

/** A stage's colour, as its token (spec §6.2), so it follows light and dark mode. */
export const stageColour = (stage: StageKey) => `var(--stage-${stage})`

export const isOpen = (stage: StageKey) => stage !== 'won' && stage !== 'lost'

/** Open, and the expected close date is before today. Due today isn't late. */
export function isLate(stage: StageKey, closeDate: string | null, today: string): boolean {
  return isOpen(stage) && closeDate != null && closeDate < today
}

/** Value × probability, rounded only for display. */
export const expectedRevenue = (value: number, probability: number) => (value * probability) / 100

// ---------------------------------------------------------------- formatting

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const MONTHS_LONG = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

export function formatMoney(value: number): string {
  return '$' + Math.round(value).toLocaleString('en-US')
}

/** $1.24M, $156k, $900: for chart axes. */
export function formatMoneyShort(value: number): string {
  if (value >= 1_000_000) return '$' + (value / 1_000_000).toFixed(2).replace(/\.?0+$/, '') + 'M'
  if (value >= 1000) return '$' + Math.round(value / 1000) + 'k'
  return '$' + Math.round(value)
}

export const formatPercent = (value: number) => `${Math.round(value)}%`

const parts = (iso: string) => iso.slice(0, 10).split('-').map(Number) as [number, number, number]

function dayNumber(iso: string): number {
  const [y, m, d] = parts(iso)
  return Date.UTC(y, m - 1, d) / 86_400_000
}

/** Whole days from `from` to `to` (both YYYY-MM-DD). */
export const daysBetween = (from: string, to: string) => dayNumber(to) - dayNumber(from)

export function addDays(iso: string, days: number): string {
  return new Date((dayNumber(iso) + days) * 86_400_000).toISOString().slice(0, 10)
}

/** "31 Jan", with the year when it isn't today's year. */
export function formatDate(iso: string | null, today: string): string {
  if (!iso) return ''
  const [y, m, d] = parts(iso)
  return `${d} ${MONTHS[m - 1]}${y === parts(today)[0] ? '' : ` ${y}`}`
}

/** "Saturday 5 December 2026" */
export function formatLongDate(iso: string): string {
  const [y, m, d] = parts(iso)
  const weekday = DAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]
  return `${weekday} ${d} ${MONTHS_LONG[m - 1]} ${y}`
}

/** "Mon 7 Dec" */
export function formatDay(iso: string, today: string): string {
  const [y, m, d] = parts(iso)
  const weekday = DAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()].slice(0, 3)
  return `${weekday} ${formatDate(iso, today)}`
}

/** "Today 10:42", "Yesterday, 16:30" or "3 Dec, 15:10". */
export function formatWhen(isoDateTime: string, today: string): string {
  const time = isoDateTime.slice(11, 16)
  const day = isoDateTime.slice(0, 10)
  const ago = daysBetween(day, today)
  if (ago === 0) return `Today ${time}`
  if (ago === 1) return `Yesterday, ${time}`
  return `${formatDate(day, today)}, ${time}`
}

/** "1 day overdue", "3 days overdue". */
export function overdueText(followUp: string, today: string): string {
  const days = daysBetween(followUp, today)
  return `${days} ${days === 1 ? 'day' : 'days'} overdue`
}

export const isOverdue = (followUp: string | null, done: boolean, today: string) =>
  !done && followUp != null && followUp < today

/** "Jan" from "2026-01". */
export const monthLabel = (month: string) => MONTHS[Number(month.slice(5, 7)) - 1]

/** "Oct 2026" from "2026-10". */
export const monthYear = (month: string) => `${monthLabel(month)} ${month.slice(0, 4)}`

export function initials(name: string | null): string {
  if (!name) return ''
  const words = name.trim().split(/\s+/)
  return (words[0][0] + (words.length > 1 ? words[words.length - 1][0] : '')).toUpperCase()
}

export const plural = (count: number, one: string, many = `${one}s`) =>
  `${count.toLocaleString('en-US')} ${count === 1 ? one : many}`

/** The name of what an activity is linked to, for lists: the deal, else the contact. */
export const activityTarget = (a: Activity) => a.deal_name ?? a.contact_name ?? ''

// ---------------------------------------------------------------- the board

export interface Move {
  dealId: number
  stage: StageKey
  beforeId: number | null
  afterId: number | null
}

function columnTotals(deals: Deal[]) {
  return {
    count: deals.length,
    value: deals.reduce((sum, d) => sum + d.value, 0),
    expected: deals.reduce((sum, d) => sum + d.expected_revenue, 0),
  }
}

/** The board's figures: each column's, and the open deals' (Won and Lost left out). */
export function boardTotals(columns: Column[]): { columns: Column[]; totals: Totals } {
  const withTotals = columns.map((c) => ({ ...c, ...columnTotals(c.deals) }))
  const open = withTotals.filter((c) => isOpen(c.stage)).flatMap((c) => c.deals)
  return {
    columns: withTotals,
    totals: { ...columnTotals(open), late: open.filter((d) => d.is_late).length },
  }
}

/** Where a move leaves a deal: stage, probability and close date as the backend will set them. */
export function movedDeal(deal: Deal, stage: StageKey, today: string): Deal {
  if (deal.stage === stage) return deal
  const probability = USUAL_PROBABILITY[stage]
  const close_date = stage === 'won' || stage === 'lost' ? today : deal.close_date
  return {
    ...deal,
    stage,
    probability,
    close_date,
    is_late: isLate(stage, close_date, today),
    expected_revenue: expectedRevenue(deal.value, probability),
  }
}

/**
 * The board after a move: the card leaves its column and lands after `beforeId` (or before
 * `afterId`, or at the bottom). Columns the move doesn't touch keep their arrays, so their
 * cards don't re-render.
 */
export function applyMove(board: Board, move: Move, today: string): Board {
  const from = board.columns.find((c) => c.deals.some((d) => d.id === move.dealId))
  if (!from) return board
  const deal = movedDeal(
    from.deals.find((d) => d.id === move.dealId)!,
    move.stage,
    today,
  )
  const columns = board.columns.map((column) => {
    if (column.stage !== from.stage && column.stage !== move.stage) return column
    const deals = column.deals.filter((d) => d.id !== move.dealId)
    if (column.stage === move.stage) {
      let index = deals.length
      if (move.beforeId != null) {
        const at = deals.findIndex((d) => d.id === move.beforeId)
        if (at >= 0) index = at + 1
      } else if (move.afterId != null) {
        const at = deals.findIndex((d) => d.id === move.afterId)
        if (at >= 0) index = at
      }
      deals.splice(index, 0, deal)
    }
    return { ...column, deals }
  })
  const totals = boardTotals(columns)
  // Keep untouched columns as they were (same object), so memoized columns skip rendering.
  return {
    ...board,
    columns: totals.columns.map((c, i) => (columns[i] === board.columns[i] ? board.columns[i] : c)),
    totals: totals.totals,
  }
}

function sameDeal(a: Deal, b: Deal): boolean {
  for (const key in b) if (a[key as keyof Deal] !== b[key as keyof Deal]) return false
  return true
}

/**
 * Keeps the old board's objects wherever nothing changed, matching deals by id. TanStack
 * Query's default sharing matches array items by index, so one card leaving a column would
 * make every card below it look new, and re-render (plan risk 1).
 */
export function shareBoard(old: Board | undefined, next: Board): Board {
  if (!old) return next
  const known = new Map(old.columns.flatMap((c) => c.deals).map((d) => [d.id, d]))
  const columns = next.columns.map((column, i) => {
    const before = old.columns[i]
    const deals = column.deals.map((d) => {
      const kept = known.get(d.id)
      return kept && sameDeal(kept, d) ? kept : d
    })
    const sameCards =
      before?.stage === column.stage &&
      before.deals.length === deals.length &&
      deals.every((d, j) => d === before.deals[j])
    if (
      sameCards &&
      before.count === column.count &&
      before.value === column.value &&
      before.expected === column.expected
    )
      return before
    return { ...column, deals: sameCards ? before.deals : deals }
  })
  return { ...next, columns }
}

/** The neighbours a card would have at `index` in `stage`'s column, leaving the card itself out. */
export function neighboursAt(board: Board, dealId: number, stage: StageKey, index: number) {
  const deals = board.columns.find((c) => c.stage === stage)!.deals.filter((d) => d.id !== dealId)
  return { beforeId: deals[index - 1]?.id ?? null, afterId: deals[index]?.id ?? null }
}

/** True when the drop would leave the card where it already is. */
export function isSamePlace(board: Board, move: Move): boolean {
  const column = board.columns.find((c) => c.deals.some((d) => d.id === move.dealId))
  if (!column || column.stage !== move.stage) return false
  const index = column.deals.findIndex((d) => d.id === move.dealId)
  const current = neighboursAt(board, move.dealId, move.stage, index)
  return current.beforeId === move.beforeId && current.afterId === move.afterId
}

// ---------------------------------------------------------------- form schemas

const tooLong = (max: number) => `Keep it to ${max.toLocaleString('en-US')} characters or fewer`
const text = (max: number) => z.string().trim().max(max, tooLong(max))
const name = z.string().trim().min(1, 'Enter a name').max(200, tooLong(200))

export const EMAIL = /^[^@\s]+@[^@\s.]+(\.[^@\s.]+)*\.[A-Za-z]{2,}$/
const HOST = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*\.[a-z]{2,}$/

/** `acme.com` → `https://acme.com`; null if it isn't a web address. */
export function normalizeWebsite(value: string): string | null {
  const trimmed = value.trim()
  if (!trimmed || /\s/.test(trimmed)) return null
  const url = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
  try {
    return HOST.test(new URL(url).hostname.toLowerCase()) ? url : null
  } catch {
    return null
  }
}

/** "$12,500", "12500" or "12,500" → 12500; null if it isn't whole dollars. */
export function parseMoney(value: string): number | null {
  const cleaned = value.trim().replace(/^\$\s*/, '')
  if (!/^(\d{1,3}(,\d{3})+|\d+)$/.test(cleaned)) return null
  return Number(cleaned.replace(/,/g, ''))
}

const MAX_VALUE = 1_000_000_000

export const organizationSchema = z.object({
  name,
  website: text(300).refine(
    (v) => v === '' || normalizeWebsite(v) !== null,
    'Enter a web address like acme.com',
  ),
  industry: text(100),
  notes: text(5000),
})

export const contactSchema = z.object({
  name,
  email: text(254).refine((v) => v === '' || EMAIL.test(v), 'Enter an email like name@company.com'),
  phone: text(50),
  job_title: text(200),
  organization_id: z.string(),
  status: z.enum(['lead', 'qualified', 'customer'], 'Choose a status'),
})

export const dealSchema = z.object({
  name,
  organization_id: z.string(),
  contact_id: z.string(),
  stage: z.enum(['new', 'qualified', 'proposal', 'negotiation', 'won', 'lost'], 'Choose a stage'),
  value: z
    .string()
    .trim()
    .min(1, 'Enter a value')
    .refine((v) => v === '' || parseMoney(v) !== null, 'Enter a whole number of dollars, 0 or more')
    .refine((v) => (parseMoney(v) ?? 0) < MAX_VALUE, 'Enter a value under $1,000,000,000'),
  probability: z
    .string()
    .trim()
    .refine(
      (v) => v === '' || (/^\d+$/.test(v) && Number(v) <= 100),
      'Enter a whole number from 0 to 100',
    ),
  close_date: z.string(),
})

export const activitySchema = z.object({
  kind: z.enum(['note', 'call', 'email'], 'Choose a type'),
  description: z.string().trim().min(1, 'Enter a description').max(5000, tooLong(5000)),
  occurred_at: z.string().min(1, 'Enter a date and time'),
  follow_up_date: z.string(),
  done: z.boolean(),
  deal_id: z.string(),
})

export type OrganizationValues = z.infer<typeof organizationSchema>
export type ContactValues = z.infer<typeof contactSchema>
export type DealValues = z.infer<typeof dealSchema>
export type ActivityValues = z.infer<typeof activitySchema>

const idOrNull = (value: string) => (value ? Number(value) : null)
const orNull = (value: string) => (value.trim() ? value.trim() : null)

export function organizationBody(v: OrganizationValues) {
  return {
    name: v.name.trim(),
    website: v.website.trim() ? normalizeWebsite(v.website) : null,
    industry: orNull(v.industry),
    notes: orNull(v.notes),
  }
}

export function contactBody(v: ContactValues) {
  return {
    name: v.name.trim(),
    email: orNull(v.email),
    phone: orNull(v.phone),
    job_title: orNull(v.job_title),
    organization_id: idOrNull(v.organization_id),
    status: v.status,
  }
}

export function dealBody(v: DealValues) {
  return {
    name: v.name.trim(),
    organization_id: idOrNull(v.organization_id),
    contact_id: idOrNull(v.contact_id),
    stage: v.stage,
    value: parseMoney(v.value),
    probability: v.probability.trim() === '' ? null : Number(v.probability),
    close_date: v.close_date || null,
  }
}

/**
 * The activity's links. With a Deal field (on a contact's page), the field decides the deal,
 * so "No deal" unlinks it. Without one (on a deal's page), the deal is the page's.
 */
export function activityBody(
  v: ActivityValues,
  link: { contact_id: number | null; deal_id: number | null },
  hasDealField = false,
) {
  return {
    kind: v.kind,
    description: v.description.trim(),
    occurred_at: v.occurred_at,
    follow_up_date: v.follow_up_date || null,
    done: v.follow_up_date ? v.done : false,
    contact_id: link.contact_id,
    deal_id: v.deal_id ? Number(v.deal_id) : hasDealField ? null : link.deal_id,
  }
}

/** "2026-12-05T10:42": today's date from the backend, with the browser's time of day. */
export function nowOn(today: string, clock: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${today}T${pad(clock.getHours())}:${pad(clock.getMinutes())}`
}
