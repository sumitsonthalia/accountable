/** The fetch wrapper, the response types, and the TanStack Query hooks with their keys. */

import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
  type QueryClient,
  type QueryKey,
} from '@tanstack/react-query'
import { getAccessToken, refreshSession, setSession } from './auth'
import { shareBoard } from './lib'
import type { Person } from './people'

export type { Person } from './people'

// ---------------------------------------------------------------- types

export type StageKey = 'new' | 'qualified' | 'proposal' | 'negotiation' | 'won' | 'lost'
export type Status = 'lead' | 'qualified' | 'customer'
export type Kind = 'note' | 'call' | 'email' | 'stage_change'
export type RecordKind = 'organizations' | 'contacts' | 'deals' | 'activities'

export interface StageMeta {
  key: StageKey
  name: string
  probability: number
  open: boolean
  fill: string
  ink: string
  tint: string
}

export interface Meta {
  today: string
  stages: StageMeta[]
  statuses: { key: Status; name: string }[]
  kinds: { key: Exclude<Kind, 'stage_change'>; name: string }[]
}

/** Who added a record and who last changed it (R-AUTH-8): null means System. Each record's own
 * GET carries them, as does every activity; the lists leave them out. */
export interface People {
  created_by?: Person | null
  updated_by?: Person | null
}

export interface Organization extends People {
  id: number
  name: string
  website: string | null
  industry: string | null
  notes: string | null
}

export interface OrganizationRow extends Organization {
  contact_count: number
  open_deal_count: number
  open_value: number
}

export interface Contact extends People {
  id: number
  name: string
  email: string | null
  phone: string | null
  job_title: string | null
  organization_id: number | null
  organization_name?: string | null
  status: Status
}

export interface Deal extends People {
  id: number
  name: string
  organization_id: number | null
  organization_name: string | null
  contact_id: number | null
  contact_name: string | null
  stage: StageKey
  value: number
  probability: number
  close_date: string | null
  position: number
  furthest_stage: StageKey
  is_late: boolean
  expected_revenue: number
}

export interface Activity extends People {
  id: number
  kind: Kind
  description: string
  occurred_at: string
  follow_up_date: string | null
  done: boolean
  from_stage: StageKey | null
  to_stage: StageKey | null
  contact_id: number | null
  contact_name: string | null
  deal_id: number | null
  deal_name: string | null
  organization_name: string | null
}

export interface OrganizationDetail extends Organization {
  contacts: Contact[]
  deals: Deal[]
  summary: { open_deals: number; open_value: number; won_value: number }
}

export interface ContactDetail extends Contact {
  deals: Deal[]
  follow_ups: Activity[]
}

export interface Timeline {
  items: Activity[]
  total: number
}

export interface Column {
  stage: StageKey
  deals: Deal[]
  count: number
  value: number
  expected: number
}

export interface Totals {
  count: number
  value: number
  expected: number
  late: number
}

export interface Board {
  today: string
  closed_since: string
  columns: Column[]
  totals: Totals
}

export interface Dashboard {
  today: string
  open: { count: number; value: number; late: number }
  expected_revenue: number
  won_this_month: { count: number; value: number }
  won_last_month: { count: number; value: number }
  win_rate: { won: number; lost: number; percent: number | null }
  monthly: { month: string; won_value: number; won_count: number; lost_count: number }[]
  forecast: { month: string; expected: number }[]
  funnel: { stage: StageKey; count: number; value: number; conversion: number | null }[]
  follow_ups: Activity[]
  follow_ups_overdue: number
  recent_activity: Activity[]
}

export interface DeleteImpact {
  name: string
  contacts?: number
  deals?: number
  activities_deleted?: number
  activities_kept?: number
  stage_changes?: number
}

// ---------------------------------------------------------------- fetch

export class ApiError extends Error {
  status: number
  errors: Record<string, string>

  constructor(status: number, message: string, errors: Record<string, string> = {}) {
    super(message)
    this.status = status
    this.errors = errors
  }
}

/** True when the backend can't be reached, as opposed to refusing a request. */
export function isServerDown(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 0 || error.status >= 500)
}

async function send(
  path: string,
  method: string,
  body: unknown,
  token: string | null,
): Promise<Response> {
  const headers: Record<string, string> = {}
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (token) headers.Authorization = `Bearer ${token}`
  try {
    return await fetch(`/api${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new ApiError(0, "Can't reach Accountable's server.")
  }
}

/**
 * R-AUTH-5: after a 401, renews the session once and tries again; if that's refused too, signs
 * out, which shows the sign-in screen. A 401 for a token that's no longer the session's
 * (someone signed out, or in again, while the request was on its way) says nothing about the
 * session now: the request is tried again with the current token, and it never signs out a
 * session that wasn't refused.
 */
async function retryRefused(
  path: string,
  method: string,
  body: unknown,
  refused: { response: Response; sentWith: string | null },
): Promise<Response> {
  let { response, sentWith } = refused
  if (getAccessToken() === sentWith) await refreshSession()
  const current = getAccessToken()
  if (current && current !== sentWith) {
    sentWith = current
    response = await send(path, method, body, current)
  }
  if (response.status === 401 && getAccessToken() === sentWith) setSession(null)
  return response
}

/** Calls the backend with the session's access token, handling a refused one (R-AUTH-5). */
export async function api<T>(
  path: string,
  options: { method?: string; body?: unknown } = {},
): Promise<T> {
  const { method = 'GET', body } = options
  const sentWith = getAccessToken()
  let response = await send(path, method, body, sentWith)
  if (response.status === 401) {
    response = await retryRefused(path, method, body, { response, sentWith })
  }
  const text = await response.text()
  let data: unknown = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    data = null
  }
  if (!response.ok) {
    const detail = (data as { detail?: unknown } | null)?.detail
    const errors = (data as { errors?: Record<string, string> } | null)?.errors ?? {}
    const message =
      typeof detail === 'string'
        ? detail
        : response.status >= 500
          ? "Can't reach Accountable's server."
          : `The request failed (${response.status}).`
    throw new ApiError(response.status, message, errors)
  }
  return data as T
}

// ---------------------------------------------------------------- keys

export const keys = {
  meta: ['meta'] as const,
  organizations: ['organizations'] as const,
  organization: (id: number) => ['organization', id] as const,
  contacts: ['contacts'] as const,
  contact: (id: number) => ['contact', id] as const,
  deals: ['deals'] as const,
  deal: (id: number) => ['deal', id] as const,
  timeline: (kind: 'contact' | 'deal', id: number) => ['timeline', kind, id] as const,
  pipeline: ['pipeline'] as const,
  dashboard: ['dashboard'] as const,
  impact: (kind: string, id: number) => ['impact', kind, id] as const,
}

/**
 * After a save or delete, everything is fetched again except the stages and today, and the
 * delete dialog's counts, which are fetched each time it opens (the record may be gone).
 */
export function refreshAll(client: QueryClient) {
  return client.invalidateQueries({
    predicate: (query) => query.queryKey[0] !== 'meta' && query.queryKey[0] !== 'impact',
  })
}

// ---------------------------------------------------------------- queries

export function useMeta() {
  return useQuery({ queryKey: keys.meta, queryFn: () => api<Meta>('/meta'), staleTime: 5 * 60_000 })
}

export const useOrganizations = () =>
  useQuery({
    queryKey: keys.organizations,
    queryFn: () => api<OrganizationRow[]>('/organizations'),
  })

export const useOrganization = (id: number) =>
  useQuery({
    queryKey: keys.organization(id),
    queryFn: () => api<OrganizationDetail>(`/organizations/${id}`),
  })

export const useContacts = () =>
  useQuery({ queryKey: keys.contacts, queryFn: () => api<Contact[]>('/contacts') })

export const useContact = (id: number) =>
  useQuery({ queryKey: keys.contact(id), queryFn: () => api<ContactDetail>(`/contacts/${id}`) })

export const useDeals = () =>
  useQuery({ queryKey: keys.deals, queryFn: () => api<Deal[]>('/deals') })

export const useDeal = (id: number) =>
  useQuery({ queryKey: keys.deal(id), queryFn: () => api<Deal>(`/deals/${id}`) })

export const usePipeline = () =>
  useQuery({
    queryKey: keys.pipeline,
    queryFn: () => api<Board>('/pipeline'),
    structuralSharing: (old, next) => shareBoard(old as Board | undefined, next as Board),
  })

export const useDashboard = () =>
  useQuery({ queryKey: keys.dashboard, queryFn: () => api<Dashboard>('/dashboard') })

export const TIMELINE_PAGE = 20

export function useTimeline(kind: 'contact' | 'deal', id: number) {
  return useInfiniteQuery({
    queryKey: keys.timeline(kind, id),
    queryFn: ({ pageParam }) =>
      api<Timeline>(`/${kind}s/${id}/timeline?limit=${TIMELINE_PAGE}&offset=${pageParam}`),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((sum, page) => sum + page.items.length, 0)
      return loaded < last.total ? loaded : undefined
    },
  })
}

export function useDeleteImpact(kind: 'organizations' | 'contacts' | 'deals', id: number | null) {
  return useQuery({
    queryKey: keys.impact(kind, id ?? 0),
    queryFn: () => api<DeleteImpact>(`/${kind}/${id}/delete-impact`),
    enabled: id != null,
    staleTime: 0,
    gcTime: 0,
  })
}

// ---------------------------------------------------------------- mutations

/** Creates (no id) or updates (with id) a record. */
export function useSave<T>(kind: RecordKind) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ id, body }: { id?: number; body: unknown }) =>
      id
        ? api<T>(`/${kind}/${id}`, { method: 'PUT', body })
        : api<T>(`/${kind}`, { method: 'POST', body }),
    onSuccess: () => refreshAll(client),
  })
}

export function useDelete(kind: RecordKind) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (id: number) => api<unknown>(`/${kind}/${id}`, { method: 'DELETE' }),
    onSuccess: (_data, id) => {
      // The deleted record's own queries would 404, so they're dropped rather than refetched.
      const single = {
        organizations: 'organization',
        contacts: 'contact',
        deals: 'deal',
        activities: '',
      }[kind]
      if (single) {
        client.removeQueries({ queryKey: [single, id] })
        client.removeQueries({ queryKey: ['timeline', single, id] })
      }
      return refreshAll(client)
    },
  })
}

export function useSetDone() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ id, done }: { id: number; done: boolean }) =>
      api<Activity>(`/activities/${id}/done`, { method: 'PATCH', body: { done } }),
    onMutate: async ({ id, done }) => {
      // Every list that shows the follow-up changes the moment it's ticked: the dashboard and
      // a contact's open follow-ups drop it (R-DASH-5), and timelines tick its box.
      const shown = (key: QueryKey) =>
        ['dashboard', 'contact', 'timeline'].includes(key[0] as string)
      await client.cancelQueries({ predicate: (query) => shown(query.queryKey) })
      const before = client.getQueriesData({ predicate: (query) => shown(query.queryKey) })
      const dashboard = client.getQueryData<Dashboard>(keys.dashboard)
      if (dashboard && done) {
        const follow_ups = dashboard.follow_ups.filter((f) => f.id !== id)
        const follow_ups_overdue = follow_ups.filter(
          (f) => f.follow_up_date! < dashboard.today,
        ).length
        client.setQueryData<Dashboard>(keys.dashboard, {
          ...dashboard,
          follow_ups,
          follow_ups_overdue,
        })
      }
      client.setQueriesData<ContactDetail>({ queryKey: ['contact'] }, (contact) =>
        contact && done
          ? { ...contact, follow_ups: contact.follow_ups.filter((f) => f.id !== id) }
          : contact,
      )
      client.setQueriesData<InfiniteData<Timeline>>(
        { queryKey: ['timeline'] },
        (timeline) =>
          timeline && {
            ...timeline,
            pages: timeline.pages.map((page) => ({
              ...page,
              items: page.items.map((a) => (a.id === id ? { ...a, done } : a)),
            })),
          },
      )
      return { before }
    },
    onError: (_error, _vars, context) => {
      for (const [key, data] of context?.before ?? []) client.setQueryData(key, data)
    },
    onSettled: () => refreshAll(client),
  })
}

export interface MoveVars {
  dealId: number
  stage: StageKey
  beforeId: number | null
  afterId: number | null
  /** The board before this move, to go back to if it fails. */
  snapshot?: Board
}

/**
 * Moves a deal (risk 3). The caller applies the move to the cached board first. Moves are sent
 * one at a time, in order (`scope`). On a failure the board goes back to the snapshot (unless
 * later moves are queued) and is reloaded. When the last move settles, everything is reloaded from the server.
 */
export function useMoveDeal({
  onFailed,
  onMoved,
}: {
  onFailed: (error: unknown) => void
  onMoved?: (deal: Deal, vars: MoveVars) => void
}) {
  const client = useQueryClient()
  return useMutation({
    mutationKey: ['move'],
    scope: { id: 'move' },
    mutationFn: (vars: MoveVars) =>
      api<Deal>(`/deals/${vars.dealId}/move`, {
        method: 'POST',
        body: { stage: vars.stage, before_id: vars.beforeId, after_id: vars.afterId },
      }),
    onSuccess: (deal, vars) => onMoved?.(deal, vars),
    onError: (error, vars) => {
      // The snapshot is from before this move. If later moves are queued, it would undo them
      // on screen too, so only the reload below puts the board right.
      const later = client.isMutating({ mutationKey: ['move'] }) > 1
      if (vars.snapshot && !later) client.setQueryData(keys.pipeline, vars.snapshot)
      onFailed(error)
      void client.invalidateQueries({ queryKey: keys.pipeline })
    },
    onSettled: () => {
      // This move still counts as pending here, so 1 means it's the last one.
      if (client.isMutating({ mutationKey: ['move'] }) <= 1) void refreshAll(client)
    },
  })
}
