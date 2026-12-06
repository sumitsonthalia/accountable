/** F-API: the fetch wrapper and the query and mutation hooks in api.ts, against a stubbed fetch. */

import {
  QueryClient,
  QueryClientProvider,
  type InfiniteData,
  type UseQueryResult,
} from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import { createElement, type ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ApiError,
  api,
  isServerDown,
  keys,
  refreshAll,
  useContact,
  useContacts,
  useDashboard,
  useDeal,
  useDeals,
  useDelete,
  useDeleteImpact,
  useMeta,
  useMoveDeal,
  useOrganization,
  useOrganizations,
  usePipeline,
  useSave,
  useSetDone,
  useTimeline,
  type Activity,
  type Board,
  type ContactDetail,
  type Dashboard,
  type Deal,
  type Timeline,
} from './api'
import { getSession, resetConfig, setSession } from './auth'
import { TEST_SESSION } from './test-setup'

// ---------------------------------------------------------------- helpers

type Handler = (path: string, init: RequestInit) => Response | Promise<Response>

const json = (data: unknown, status = 200) =>
  new Response(data === undefined ? '' : JSON.stringify(data), { status })

let handler: Handler
const fetchMock = vi.fn((input: string, init: RequestInit) =>
  handler(input.replace(/^\/api/, ''), init),
)

beforeEach(() => {
  handler = () => json(null)
  fetchMock.mockClear()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

function setup() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client }, children)
  return { client, wrapper }
}

const calls = () =>
  fetchMock.mock.calls.map(([url, init]) => `${init?.method ?? 'GET'} ${url as string}`)

function activity(id: number, extra: Partial<Activity> = {}): Activity {
  return {
    id,
    kind: 'call',
    description: `Activity ${id}`,
    occurred_at: '2026-12-01T10:00:00',
    follow_up_date: null,
    done: false,
    from_stage: null,
    to_stage: null,
    contact_id: null,
    contact_name: null,
    deal_id: null,
    deal_name: null,
    organization_name: null,
    ...extra,
  }
}

function deal(id: number, extra: Partial<Deal> = {}): Deal {
  return {
    id,
    name: `Deal ${id}`,
    organization_id: null,
    organization_name: null,
    contact_id: null,
    contact_name: null,
    stage: 'new',
    value: 1000,
    probability: 10,
    close_date: null,
    position: id,
    furthest_stage: 'new',
    is_late: false,
    expected_revenue: 100,
    ...extra,
  }
}

function board(deals: Deal[]): Board {
  return {
    today: '2026-12-05',
    closed_since: '2026-11-05',
    columns: [{ stage: 'new', deals, count: deals.length, value: 0, expected: 0 }],
    totals: { count: deals.length, value: 0, expected: 0, late: 0 },
  }
}

function dashboard(follow_ups: Activity[]): Dashboard {
  return {
    today: '2026-12-05',
    open: { count: 0, value: 0, late: 0 },
    expected_revenue: 0,
    won_this_month: { count: 0, value: 0 },
    won_last_month: { count: 0, value: 0 },
    win_rate: { won: 0, lost: 0, percent: null },
    monthly: [],
    forecast: [],
    funnel: [],
    follow_ups,
    follow_ups_overdue: 2,
    recent_activity: [],
  }
}

// ---------------------------------------------------------------- api()

describe('api', () => {
  it('GETs under /api and returns the parsed JSON', async () => {
    handler = () => json({ hello: 'world' })
    await expect(api('/meta')).resolves.toEqual({ hello: 'world' })
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/meta')
    expect(init).toEqual({
      method: 'GET',
      headers: { Authorization: 'Bearer test-access-token' },
      body: undefined,
    })
  })

  it('sends a JSON body with its content type', async () => {
    handler = () => json({ id: 1 })
    await api('/contacts', { method: 'POST', body: { name: 'Ada' } })
    const [, init] = fetchMock.mock.calls[0]
    expect(init).toEqual({
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-access-token',
      },
      body: '{"name":"Ada"}',
    })
  })

  it('returns null for an empty or unreadable body', async () => {
    handler = () => new Response(null, { status: 204 })
    await expect(api('/deals/1', { method: 'DELETE' })).resolves.toBeNull()
    handler = () => new Response('not json', { status: 200 })
    await expect(api('/x')).resolves.toBeNull()
  })

  it("says the server can't be reached when fetch itself fails", async () => {
    handler = () => {
      throw new TypeError('Failed to fetch')
    }
    const error = await api('/meta').catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ status: 0, message: "Can't reach Accountable's server." })
    expect(isServerDown(error)).toBe(true)
  })

  it("uses the server's detail and field errors when a request is refused", async () => {
    handler = () => json({ detail: 'Fix the fields', errors: { name: 'Enter a name.' } }, 422)
    const error = await api('/contacts', { method: 'POST', body: {} }).catch((e: unknown) => e)
    expect(error).toMatchObject({
      status: 422,
      message: 'Fix the fields',
      errors: { name: 'Enter a name.' },
    })
    expect(isServerDown(error)).toBe(false)
  })

  it('falls back to a generic message with no detail', async () => {
    handler = () => json({ detail: [{ msg: 'bad' }] }, 404)
    await expect(api('/deals/9')).rejects.toMatchObject({
      status: 404,
      message: 'The request failed (404).',
      errors: {},
    })
    handler = () => new Response('oops', { status: 400 })
    await expect(api('/deals/9')).rejects.toMatchObject({
      message: 'The request failed (400).',
    })
  })

  it('treats a 5xx as the server being down when it gives no detail', async () => {
    handler = () => new Response('', { status: 502 })
    const error = await api('/meta').catch((e: unknown) => e)
    expect(error).toMatchObject({ status: 502, message: "Can't reach Accountable's server." })
    expect(isServerDown(error)).toBe(true)
  })

  it('sends no Authorization header when signed out', async () => {
    setSession(null)
    try {
      handler = () => json({})
      await api('/meta').catch(() => {})
      const [, init] = fetchMock.mock.calls[0]
      expect(init.headers).toEqual({})
    } finally {
      setSession(TEST_SESSION)
    }
  })

  it('only counts ApiErrors as the server being down', () => {
    expect(isServerDown(new Error('boom'))).toBe(false)
    expect(isServerDown(new ApiError(409, 'conflict'))).toBe(false)
    expect(new ApiError(400, 'x').errors).toEqual({})
  })
})

// ---------------------------------------------------------------- keys and refreshAll

describe('refreshAll', () => {
  it('refetches everything except meta and the delete-impact counts', async () => {
    const { client } = setup()
    for (const key of [keys.meta, keys.impact('deals', 1), keys.deals, keys.contact(3)])
      client.setQueryData(key, {})
    await refreshAll(client)
    const stale = client
      .getQueryCache()
      .getAll()
      .filter((q) => q.state.isInvalidated)
      .map((q) => q.queryKey)
    expect(stale).toEqual([keys.deals, keys.contact(3)])
  })

  it('builds the query keys', () => {
    expect(keys.organization(4)).toEqual(['organization', 4])
    expect(keys.deal(2)).toEqual(['deal', 2])
    expect(keys.timeline('contact', 5)).toEqual(['timeline', 'contact', 5])
  })
})

// ---------------------------------------------------------------- queries

describe('queries', () => {
  it.each<[string, () => UseQueryResult<unknown>, string]>([
    ['meta', () => useMeta(), '/meta'],
    ['organizations', () => useOrganizations(), '/organizations'],
    ['organization', () => useOrganization(7), '/organizations/7'],
    ['contacts', () => useContacts(), '/contacts'],
    ['contact', () => useContact(8), '/contacts/8'],
    ['deals', () => useDeals(), '/deals'],
    ['deal', () => useDeal(9), '/deals/9'],
    ['dashboard', () => useDashboard(), '/dashboard'],
  ])('%s fetches its endpoint', async (_name, hook, path) => {
    handler = (p) => json({ path: p })
    const { wrapper } = setup()
    const { result } = renderHook(hook, { wrapper })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data).toEqual({ path })
  })

  it('keeps unchanged deals on the pipeline the same objects between fetches', async () => {
    const first = board([deal(1), deal(2)])
    handler = () => json(first)
    const { wrapper } = setup()
    const { result } = renderHook(() => usePipeline(), { wrapper })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    const before = result.current.data!
    handler = () => json(board([deal(1), deal(2, { value: 5000 })]))
    await act(() => result.current.refetch())
    await waitFor(() => expect(result.current.data!.columns[0].deals[1].value).toBe(5000))
    const after = result.current.data!
    expect(after.columns[0].deals[0]).toBe(before.columns[0].deals[0])
    expect(after.columns[0].deals[1]).not.toBe(before.columns[0].deals[1])
  })

  it('pages through a timeline until every item is loaded', async () => {
    handler = (path) => {
      const offset = Number(new URL(path, 'http://x').searchParams.get('offset'))
      const count = offset === 0 ? 20 : 5
      return json({
        items: Array.from({ length: count }, (_, i) => activity(offset + i + 1)),
        total: 25,
      })
    }
    const { wrapper } = setup()
    const { result } = renderHook(() => useTimeline('deal', 3), { wrapper })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(calls()).toEqual(['GET /api/deals/3/timeline?limit=20&offset=0'])
    expect(result.current.hasNextPage).toBe(true)
    await act(() => result.current.fetchNextPage())
    expect(calls()[1]).toBe('GET /api/deals/3/timeline?limit=20&offset=20')
    await waitFor(() => expect(result.current.data!.pages.flatMap((p) => p.items)).toHaveLength(25))
    expect(result.current.hasNextPage).toBe(false)
  })

  it('only fetches the delete impact once a record is chosen', async () => {
    handler = () => json({ name: 'Acme', contacts: 2 })
    const { wrapper } = setup()
    const { result, rerender } = renderHook(
      ({ id }: { id: number | null }) => useDeleteImpact('organizations', id),
      { wrapper, initialProps: { id: null as number | null } },
    )
    expect(result.current.fetchStatus).toBe('idle')
    expect(fetchMock).not.toHaveBeenCalled()
    rerender({ id: 4 })
    await waitFor(() => expect(result.current.data).toEqual({ name: 'Acme', contacts: 2 }))
    expect(calls()).toEqual(['GET /api/organizations/4/delete-impact'])
  })
})

// ---------------------------------------------------------------- mutations

describe('useSave', () => {
  it('POSTs a new record and PUTs an existing one, then refreshes the lists', async () => {
    handler = () => json({ id: 1 })
    const { client, wrapper } = setup()
    client.setQueryData(keys.contacts, [])
    client.setQueryData(keys.meta, {})
    const { result } = renderHook(() => useSave<{ id: number }>('contacts'), { wrapper })
    await act(() => result.current.mutateAsync({ body: { name: 'Ada' } }))
    await act(() => result.current.mutateAsync({ id: 5, body: { name: 'Bea' } }))
    expect(calls()).toEqual(['POST /api/contacts', 'PUT /api/contacts/5'])
    expect(client.getQueryState(keys.contacts)!.isInvalidated).toBe(true)
    expect(client.getQueryState(keys.meta)!.isInvalidated).toBe(false)
  })
})

describe('useDelete', () => {
  it("drops the deleted record's own queries and refreshes the rest", async () => {
    const { client, wrapper } = setup()
    client.setQueryData(keys.contact(3), {})
    client.setQueryData(keys.timeline('contact', 3), {})
    client.setQueryData(keys.contact(4), {})
    const { result } = renderHook(() => useDelete('contacts'), { wrapper })
    await act(() => result.current.mutateAsync(3))
    expect(calls()).toEqual(['DELETE /api/contacts/3'])
    expect(client.getQueryData(keys.contact(3))).toBeUndefined()
    expect(client.getQueryData(keys.timeline('contact', 3))).toBeUndefined()
    expect(client.getQueryState(keys.contact(4))!.isInvalidated).toBe(true)
  })

  it('refreshes without dropping anything for an activity', async () => {
    const { client, wrapper } = setup()
    client.setQueryData(keys.contact(3), {})
    const { result } = renderHook(() => useDelete('activities'), { wrapper })
    await act(() => result.current.mutateAsync(3))
    expect(calls()).toEqual(['DELETE /api/activities/3'])
    expect(client.getQueryData(keys.contact(3))).toEqual({})
    expect(client.getQueryState(keys.contact(3))!.isInvalidated).toBe(true)
  })
})

describe('useSetDone', () => {
  function seed(client: QueryClient) {
    const overdue = activity(1, { follow_up_date: '2026-12-01' })
    const later = activity(2, { follow_up_date: '2026-12-20' })
    const old = activity(3, { follow_up_date: '2026-11-01' })
    client.setQueryData(keys.dashboard, dashboard([overdue, later, old]))
    client.setQueryData<ContactDetail>(keys.contact(7), {
      id: 7,
      name: 'Ada',
      email: null,
      phone: null,
      job_title: null,
      organization_id: null,
      status: 'lead',
      deals: [],
      follow_ups: [overdue, later],
    })
    client.setQueryData<InfiniteData<Timeline>>(keys.timeline('contact', 7), {
      pages: [{ items: [overdue, later], total: 2 }],
      pageParams: [0],
    })
  }

  const timelineItems = (client: QueryClient) =>
    client.getQueryData<InfiniteData<Timeline>>(keys.timeline('contact', 7))!.pages[0].items

  it('drops a ticked follow-up from every list before the server answers', async () => {
    let answer: (r: Response) => void = () => {}
    handler = () => new Promise<Response>((resolve) => (answer = resolve))
    const { client, wrapper } = setup()
    seed(client)
    const { result } = renderHook(() => useSetDone(), { wrapper })
    act(() => result.current.mutate({ id: 1, done: true }))
    await waitFor(() => expect(timelineItems(client)[0].done).toBe(true))
    const dash = client.getQueryData<Dashboard>(keys.dashboard)!
    expect(dash.follow_ups.map((f) => f.id)).toEqual([2, 3])
    expect(dash.follow_ups_overdue).toBe(1)
    expect(
      client.getQueryData<ContactDetail>(keys.contact(7))!.follow_ups.map((f) => f.id),
    ).toEqual([2])
    expect(timelineItems(client)[1].done).toBe(false)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/activities/1/done')
    expect(init).toMatchObject({ method: 'PATCH', body: '{"done":true}' })
    answer(json(activity(1, { done: true })))
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    await waitFor(() => expect(client.getQueryState(keys.dashboard)!.isInvalidated).toBe(true))
  })

  it('unticking only changes the timeline box', async () => {
    const { client, wrapper } = setup()
    seed(client)
    client.setQueryData<InfiniteData<Timeline>>(keys.timeline('contact', 7), {
      pages: [{ items: [activity(1, { done: true })], total: 1 }],
      pageParams: [0],
    })
    const { result } = renderHook(() => useSetDone(), { wrapper })
    await act(() => result.current.mutateAsync({ id: 1, done: false }))
    expect(timelineItems(client)[0].done).toBe(false)
    expect(client.getQueryData<Dashboard>(keys.dashboard)!.follow_ups).toHaveLength(3)
    expect(client.getQueryData<ContactDetail>(keys.contact(7))!.follow_ups).toHaveLength(2)
  })

  it('puts every list back when the server refuses', async () => {
    handler = () => json({ detail: 'Nope' }, 409)
    const { client, wrapper } = setup()
    seed(client)
    const { result } = renderHook(() => useSetDone(), { wrapper })
    await act(() => result.current.mutateAsync({ id: 1, done: true }).catch(() => undefined))
    await waitFor(() => expect(result.current.error).toMatchObject({ message: 'Nope' }))
    expect(client.getQueryData<Dashboard>(keys.dashboard)!.follow_ups).toHaveLength(3)
    expect(client.getQueryData<ContactDetail>(keys.contact(7))!.follow_ups).toHaveLength(2)
    expect(timelineItems(client)[0].done).toBe(false)
  })

  it('copes with nothing cached', async () => {
    const { client, wrapper } = setup()
    const { result } = renderHook(() => useSetDone(), { wrapper })
    await act(() => result.current.mutateAsync({ id: 1, done: true }))
    expect(client.getQueryData(keys.dashboard)).toBeUndefined()
  })
})

describe('useMoveDeal', () => {
  it('sends the move and reports the moved deal', async () => {
    const moved = deal(1, { stage: 'won' })
    handler = () => json(moved)
    const onMoved = vi.fn()
    const onFailed = vi.fn()
    const { client, wrapper } = setup()
    client.setQueryData(keys.deals, [])
    const { result } = renderHook(() => useMoveDeal({ onFailed, onMoved }), { wrapper })
    const vars = { dealId: 1, stage: 'won' as const, beforeId: 2, afterId: null }
    await act(() => result.current.mutateAsync(vars))
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/deals/1/move')
    expect(JSON.parse(init.body as string)).toEqual({ stage: 'won', before_id: 2, after_id: null })
    expect(onMoved).toHaveBeenCalledWith(moved, vars)
    expect(onFailed).not.toHaveBeenCalled()
    expect(client.getQueryState(keys.deals)!.isInvalidated).toBe(true)
  })

  it('works without an onMoved callback', async () => {
    handler = () => json(deal(1))
    const { wrapper } = setup()
    const { result } = renderHook(() => useMoveDeal({ onFailed: vi.fn() }), { wrapper })
    await act(() =>
      result.current.mutateAsync({ dealId: 1, stage: 'new', beforeId: null, afterId: null }),
    )
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
  })

  it('puts the board back to the snapshot when a move fails', async () => {
    handler = () => json({ detail: 'Deal not found' }, 404)
    const onFailed = vi.fn()
    const { client, wrapper } = setup()
    const snapshot = board([deal(1), deal(2)])
    client.setQueryData(keys.pipeline, board([deal(2), deal(1)]))
    const { result } = renderHook(() => useMoveDeal({ onFailed }), { wrapper })
    await act(() =>
      result.current
        .mutateAsync({ dealId: 1, stage: 'new', beforeId: null, afterId: 2, snapshot })
        .catch(() => undefined),
    )
    expect(onFailed).toHaveBeenCalledWith(expect.objectContaining({ message: 'Deal not found' }))
    expect(client.getQueryData(keys.pipeline)).toEqual(snapshot)
    expect(client.getQueryState(keys.pipeline)!.isInvalidated).toBe(true)
  })

  it("doesn't undo later queued moves when an earlier one fails", async () => {
    const answers: ((r: Response) => void)[] = []
    handler = () => new Promise<Response>((resolve) => answers.push(resolve))
    const onFailed = vi.fn()
    const { client, wrapper } = setup()
    const current = board([deal(2), deal(1)])
    client.setQueryData(keys.pipeline, current)
    const { result } = renderHook(() => useMoveDeal({ onFailed }), { wrapper })
    const snapshot = board([deal(1), deal(2)])
    act(() => {
      result.current.mutate({ dealId: 1, stage: 'new', beforeId: null, afterId: 2, snapshot })
      result.current.mutate({ dealId: 2, stage: 'new', beforeId: null, afterId: 1, snapshot })
    })
    await waitFor(() => expect(answers).toHaveLength(1))
    answers[0](json({ detail: 'Gone' }, 404))
    await waitFor(() => expect(onFailed).toHaveBeenCalledTimes(1))
    expect(client.getQueryData(keys.pipeline)).toEqual(current)
    await waitFor(() => expect(answers).toHaveLength(2))
    answers[1](json(deal(2)))
    await waitFor(() => expect(client.isMutating()).toBe(0))
    expect(onFailed).toHaveBeenCalledTimes(1)
  })
})

// ---------------------------------------------------------------- F-API: 401s

describe('a refused session (R-AUTH-5)', () => {
  const SUPABASE = 'https://project.supabase.test'
  const renewed = {
    access_token: 'renewed-access-token',
    refresh_token: 'renewed-refresh-token',
    expires_in: 3600,
    expires_at: 4_102_444_800,
    user: TEST_SESSION.user,
  }

  beforeEach(() => resetConfig())
  afterEach(() => setSession(TEST_SESSION))

  function backend(refresh: () => Response) {
    handler = (path, init) => {
      if (path === '/config') {
        return json({ supabase_url: SUPABASE, supabase_publishable_key: 'pk' })
      }
      if (path.startsWith(`${SUPABASE}/auth/v1/token?grant_type=refresh_token`)) return refresh()
      const auth = (init.headers as Record<string, string>).Authorization
      return auth === 'Bearer renewed-access-token'
        ? json({ ok: true })
        : json({ detail: 'x' }, 401)
    }
  }

  it('renews the session once and tries again', async () => {
    backend(() => json(renewed))
    await expect(api('/meta')).resolves.toEqual({ ok: true })
    expect(calls()).toEqual([
      'GET /api/meta',
      'GET /api/config',
      `POST ${SUPABASE}/auth/v1/token?grant_type=refresh_token`,
      'GET /api/meta',
    ])
    const refresh = fetchMock.mock.calls[2][1]
    expect(JSON.parse(refresh.body as string)).toEqual({ refresh_token: 'test-refresh-token' })
    expect((refresh.headers as Record<string, string>).apikey).toBe('pk')
    expect(getSession()?.access_token).toBe('renewed-access-token')
  })

  it('signs out when the renewed session is refused too', async () => {
    handler = (path) =>
      path === '/config'
        ? json({ supabase_url: SUPABASE, supabase_publishable_key: 'pk' })
        : path.startsWith(SUPABASE)
          ? json(renewed)
          : json({ detail: 'Sign in to continue' }, 401)
    await expect(api('/meta')).rejects.toMatchObject({ status: 401 })
    expect(calls().filter((c) => c === 'GET /api/meta')).toHaveLength(2)
    expect(getSession()).toBeNull()
  })

  it("doesn't sign out a session that changed while a request was on its way", async () => {
    const signedInAgain = { ...TEST_SESSION, access_token: 'new-access-token' }
    handler = (_path, init) => {
      const auth = (init.headers as Record<string, string>).Authorization
      if (auth === 'Bearer new-access-token') return json({ ok: true })
      setSession(signedInAgain) // signed in again before the old token's 401 came back
      return json({ detail: 'Sign in to continue' }, 401)
    }
    await expect(api('/meta')).resolves.toEqual({ ok: true })
    expect(calls()).toEqual(['GET /api/meta', 'GET /api/meta']) // no renewal of the new one
    expect(getSession()?.access_token).toBe('new-access-token')
  })

  it("doesn't sign out when the session changes while the retry is on its way", async () => {
    const signedInAgain = { ...TEST_SESSION, access_token: 'newest-access-token' }
    handler = (path, init) => {
      if (path === '/config') {
        return json({ supabase_url: SUPABASE, supabase_publishable_key: 'pk' })
      }
      if (path.startsWith(SUPABASE)) return json(renewed)
      const auth = (init.headers as Record<string, string>).Authorization
      if (auth === 'Bearer renewed-access-token') setSession(signedInAgain)
      return json({ detail: 'Sign in to continue' }, 401)
    }
    await expect(api('/meta')).rejects.toMatchObject({ status: 401 })
    expect(getSession()?.access_token).toBe('newest-access-token')
  })

  it('signs out when Supabase refuses to renew it', async () => {
    backend(() => json({ error_code: 'refresh_token_not_found' }, 400))
    await expect(api('/meta')).rejects.toMatchObject({ status: 401 })
    expect(getSession()).toBeNull()
  })
})
