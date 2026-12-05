/** F-AUTH: signing in and out with Supabase Auth's REST API, and keeping the session (auth.ts). */

import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  SESSION_KEY,
  SIGN_IN_MESSAGES,
  SignInError,
  currentPerson,
  getAccessToken,
  getSession,
  nameOf,
  refreshSession,
  resetConfig,
  setSession,
  signIn,
  signOut,
  useSession,
  type Session,
} from './auth'
import { TEST_SESSION } from './test-setup'

const SUPABASE = 'https://project.supabase.test'
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status })

type Handler = (url: string, init?: RequestInit) => Response | Promise<Response>
let supabase: Handler
const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
  if (url === '/api/config') return json({ supabase_url: SUPABASE, supabase_publishable_key: 'pk' })
  return supabase(url, init)
})

function session(extra: Partial<Session> = {}) {
  return {
    access_token: 'a1',
    refresh_token: 'r1',
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    user: { id: 'u1', email: 'dana@acme.com', user_metadata: { display_name: 'Dana Lee' } },
    ...extra,
  }
}

beforeEach(() => {
  resetConfig()
  supabase = () => json(session())
  fetchMock.mockClear()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  setSession(TEST_SESSION)
})

describe('signing in', () => {
  it('sends the email, password and publishable key to the configured address', async () => {
    setSession(null)
    await signIn('dana@acme.com', 'secret')
    const [url, init] = fetchMock.mock.calls[1]
    expect(url).toBe(`${SUPABASE}/auth/v1/token?grant_type=password`)
    expect(init?.method).toBe('POST')
    expect(init?.headers).toMatchObject({ apikey: 'pk', 'Content-Type': 'application/json' })
    expect(JSON.parse(String(init?.body))).toEqual({ email: 'dana@acme.com', password: 'secret' })
    expect(getAccessToken()).toBe('a1')
    expect(JSON.parse(localStorage.getItem(SESSION_KEY)!)).toMatchObject({
      access_token: 'a1',
      refresh_token: 'r1',
    })
  })

  it('works out the expiry from expires_in when Supabase leaves out expires_at', async () => {
    supabase = () => json({ ...session(), expires_at: undefined })
    await signIn('dana@acme.com', 'secret')
    expect(getSession()!.expires_at).toBeGreaterThan(Date.now() / 1000 + 3500)
  })

  it('says the email or password is wrong when Supabase refuses', async () => {
    setSession(null)
    supabase = () => json({ error_code: 'invalid_credentials' }, 400)
    const error = await signIn('dana@acme.com', 'nope').catch((e: unknown) => e)
    expect(error).toBeInstanceOf(SignInError)
    expect((error as Error).message).toBe('Email or password is wrong')
    expect(getSession()).toBeNull()
  })

  it.each([
    ['no answer', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['a server error', () => json({}, 503)],
  ])("says the sign-in service can't be reached on %s", async (_label, answer) => {
    supabase = answer as Handler
    await expect(signIn('dana@acme.com', 'x')).rejects.toThrow(SIGN_IN_MESSAGES.unreachable)
  })

  it("says Accountable's server can't be reached when the config doesn't load", async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')))
    await expect(signIn('dana@acme.com', 'x')).rejects.toThrow(SIGN_IN_MESSAGES.server)
    vi.stubGlobal('fetch', () => Promise.resolve(json({}, 500)))
    await expect(signIn('dana@acme.com', 'x')).rejects.toThrow(SIGN_IN_MESSAGES.server)
  })
})

describe('keeping the session', () => {
  it('renews it a minute before it expires', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    supabase = () => json(session({ access_token: 'a2', refresh_token: 'r2' }))
    setSession(session({ expires_at: Math.floor(Date.now() / 1000) + 120 }) as Session)
    await vi.advanceTimersByTimeAsync(59_000)
    expect(fetchMock).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(2_000)
    expect(fetchMock.mock.calls.map(([url]) => url)).toContain(
      `${SUPABASE}/auth/v1/token?grant_type=refresh_token`,
    )
    expect(getAccessToken()).toBe('a2')
  })

  it('renews at once when the stored session has already expired', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    setSession(session({ expires_at: Math.floor(Date.now() / 1000) - 10 }) as Session)
    await vi.advanceTimersByTimeAsync(1)
    expect(fetchMock).toHaveBeenCalled()
  })

  it('shares one renewal between calls made at the same time', async () => {
    setSession(session() as Session)
    const [first, second] = await Promise.all([refreshSession(), refreshSession()])
    expect(first && second).toBe(true)
    expect(fetchMock.mock.calls.filter(([url]) => url.includes('refresh_token'))).toHaveLength(1)
  })

  it('keeps the session when Supabase has no answer, and drops it when Supabase refuses', async () => {
    setSession(session() as Session)
    supabase = () => Promise.reject(new TypeError('Failed to fetch'))
    expect(await refreshSession()).toBe(false)
    expect(getSession()).not.toBeNull()
    supabase = () => json({}, 503)
    expect(await refreshSession()).toBe(false)
    expect(getSession()).not.toBeNull()
    supabase = () => json({ error_code: 'refresh_token_not_found' }, 400)
    expect(await refreshSession()).toBe(false)
    expect(getSession()).toBeNull()
    expect(await refreshSession()).toBe(false) // nothing to renew
  })

  it("uses another tab's renewal when its own refresh token was already used", async () => {
    setSession(session() as Session)
    supabase = () => {
      localStorage.setItem(SESSION_KEY, JSON.stringify(session({ refresh_token: 'other-tab' })))
      return json({ error_code: 'refresh_token_already_used' }, 400)
    }
    expect(await refreshSession()).toBe(true)
    expect(getSession()!.refresh_token).toBe('other-tab')
  })

  it('picks up a session another tab wrote, and a sign-out', () => {
    const { result } = renderHook(() => useSession())
    const other = session({ access_token: 'from-another-tab' })
    act(() => {
      localStorage.setItem(SESSION_KEY, JSON.stringify(other))
      window.dispatchEvent(new StorageEvent('storage', { key: SESSION_KEY }))
    })
    expect(result.current?.access_token).toBe('from-another-tab')
    act(() => {
      localStorage.removeItem(SESSION_KEY)
      window.dispatchEvent(new StorageEvent('storage', { key: SESSION_KEY }))
    })
    expect(result.current).toBeNull()
    act(() => {
      localStorage.setItem(SESSION_KEY, '{not json')
      window.dispatchEvent(new StorageEvent('storage', { key: null }))
    })
    expect(result.current).toBeNull()
    act(() => window.dispatchEvent(new StorageEvent('storage', { key: 'something-else' })))
    expect(result.current).toBeNull()
  })

  it("still works when the browser won't store it", async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError')
    })
    await signIn('dana@acme.com', 'secret')
    expect(getAccessToken()).toBe('a1')
    vi.restoreAllMocks()
  })
})

describe('signing out', () => {
  it('ends the session with Supabase and clears it here', async () => {
    setSession(session() as Session)
    await signOut()
    const [url, init] = fetchMock.mock.calls[1]
    expect(url).toBe(`${SUPABASE}/auth/v1/logout`)
    expect(init?.headers).toMatchObject({ apikey: 'pk', Authorization: 'Bearer a1' })
    expect(getSession()).toBeNull()
    expect(localStorage.getItem(SESSION_KEY)).toBeNull()
  })

  it('clears the session even when Supabase can’t be reached', async () => {
    setSession(session() as Session)
    supabase = () => Promise.reject(new TypeError('Failed to fetch'))
    await expect(signOut()).resolves.toBeUndefined()
    expect(getSession()).toBeNull()
  })

  it('does nothing more when already signed out', async () => {
    setSession(null)
    await signOut()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('who is signed in (R-AUTH-7)', () => {
  const user = (user_metadata?: Record<string, unknown>) => ({
    id: 'u',
    email: 'dana@acme.com',
    user_metadata,
  })

  it.each([
    [{ display_name: 'Dana Lee', full_name: 'X', name: 'Y' }, 'Dana Lee'],
    [{ display_name: ' ', full_name: 'Dana Full' }, 'Dana Full'],
    [{ name: 'Dana Name' }, 'Dana Name'],
    [{ display_name: 42 }, 'dana@acme.com'],
    [undefined, 'dana@acme.com'],
  ])('names %j as %s', (metadata, name) => {
    expect(nameOf(user(metadata))).toBe(name)
  })

  it('gives the signed-in person, or null', () => {
    expect(currentPerson()).toEqual({
      id: TEST_SESSION.user.id,
      email: 'dana@acme.com',
      name: 'Dana Lee',
    })
    setSession(null)
    expect(currentPerson()).toBeNull()
  })
})
