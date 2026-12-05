/**
 * Signing in and out with Supabase Auth (R-AUTH-1 to 7), through its REST API with plain fetch.
 *
 * The browser gets Supabase's address and publishable key from `GET /api/config`, so the same
 * build works anywhere. The session lives in localStorage under `accountable-session`, so a
 * refresh or a new tab stays signed in; it's renewed a minute before it expires, and tabs keep
 * each other in step through the `storage` event.
 */

import { useSyncExternalStore } from 'react'
import type { Person } from './people'

export const SESSION_KEY = 'accountable-session'
/** Renew this long before the access token expires. */
const RENEW_EARLY_MS = 60_000
/** setTimeout's longest delay; a longer wait is broken into steps. */
const MAX_TIMER_MS = 2 ** 31 - 1

export interface Config {
  supabase_url: string
  supabase_publishable_key: string
}

export interface SessionUser {
  id: string
  email: string
  user_metadata?: Record<string, unknown>
}

export interface Session {
  access_token: string
  refresh_token: string
  /** Seconds since 1970, as Supabase gives it. */
  expires_at: number
  user: SessionUser
}

/** A sign-in that didn't work: refused (wrong email or password), or no answer. */
export class SignInError extends Error {
  kind: 'wrong' | 'unreachable' | 'server'

  constructor(kind: 'wrong' | 'unreachable' | 'server') {
    super(SIGN_IN_MESSAGES[kind])
    this.kind = kind
  }
}

export const SIGN_IN_MESSAGES = {
  wrong: 'Email or password is wrong',
  unreachable: "Can't reach the sign-in service. Check your internet connection.",
  server: "Can't reach Accountable's server.",
} as const

// ---------------------------------------------------------------- the stored session

const listeners = new Set<() => void>()
let session: Session | null = readStored()
let timer: ReturnType<typeof setTimeout> | undefined

function isSession(value: unknown): value is Session {
  const s = value as Session | null
  return (
    !!s &&
    typeof s.access_token === 'string' &&
    typeof s.refresh_token === 'string' &&
    typeof s.expires_at === 'number' &&
    typeof s.user?.id === 'string' &&
    typeof s.user?.email === 'string'
  )
}

function readStored(): Session | null {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null')
    return isSession(parsed) ? parsed : null
  } catch {
    return null
  }
}

function notify() {
  listeners.forEach((listener) => listener())
}

/** Keeps the session (or clears it with null), stores it, and plans its renewal. */
export function setSession(next: Session | null) {
  session = next
  try {
    if (next) localStorage.setItem(SESSION_KEY, JSON.stringify(next))
    else localStorage.removeItem(SESSION_KEY)
  } catch {
    // Not stored: this tab still holds the session until it's closed.
  }
  planRenewal()
  notify()
}

function planRenewal() {
  clearTimeout(timer)
  if (!session) return
  const wait = session.expires_at * 1000 - RENEW_EARLY_MS - Date.now()
  timer = setTimeout(
    () => (wait > MAX_TIMER_MS ? planRenewal() : void refreshSession()),
    Math.max(0, Math.min(wait, MAX_TIMER_MS)),
  )
}

// Another tab signed in, renewed or signed out.
window.addEventListener('storage', (event) => {
  if (event.key !== SESSION_KEY && event.key !== null) return
  session = readStored()
  planRenewal()
  notify()
})
planRenewal()

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** The session now, or null when signed out. */
export const getSession = (): Session | null => session

/** The access token to send with each API request, or null when signed out. */
export const getAccessToken = (): string | null => session?.access_token ?? null

/** The session, redrawing the component when it changes (sign in, renew, sign out). */
export const useSession = (): Session | null => useSyncExternalStore(subscribe, getSession)

/** R-AUTH-7: the display name, else full_name or name, else the email. */
export function nameOf(user: SessionUser): string {
  const metadata = user.user_metadata ?? {}
  for (const key of ['display_name', 'full_name', 'name']) {
    const value = metadata[key]
    if (typeof value === 'string' && value.trim()) return value.trim()
  }
  return user.email
}

/** The signed-in person, or null. */
export function currentPerson(): Person | null {
  if (!session) return null
  return { id: session.user.id, email: session.user.email, name: nameOf(session.user) }
}

// ---------------------------------------------------------------- talking to Supabase

let config: Promise<Config> | null = null

/** Supabase's address and publishable key, from the backend (asked once). */
export function loadConfig(): Promise<Config> {
  config ??= (async () => {
    try {
      const response = await fetch('/api/config')
      if (!response.ok) throw new SignInError('server')
      return (await response.json()) as Config
    } catch {
      config = null // ask again next time
      throw new SignInError('server')
    }
  })()
  return config
}

/** Forgets the config, for tests. */
export function resetConfig() {
  config = null
}

async function authCall(path: string, body: unknown, token?: string): Promise<Response> {
  const { supabase_url, supabase_publishable_key } = await loadConfig()
  try {
    return await fetch(`${supabase_url}/auth/v1/${path}`, {
      method: 'POST',
      headers: {
        apikey: supabase_publishable_key,
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(body),
    })
  } catch {
    throw new SignInError('unreachable')
  }
}

function toSession(data: Session & { expires_in?: number }): Session {
  return {
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    expires_at: data.expires_at ?? Math.floor(Date.now() / 1000) + (data.expires_in ?? 3600),
    user: data.user,
  }
}

/** R-AUTH-2: signs in, or throws a SignInError saying why not. */
export async function signIn(email: string, password: string): Promise<void> {
  const response = await authCall('token?grant_type=password', { email, password })
  if (response.status >= 500) throw new SignInError('unreachable')
  if (!response.ok) throw new SignInError('wrong')
  setSession(toSession(await response.json()))
}

let renewing: Promise<boolean> | null = null

/**
 * R-AUTH-3: renews the session with its refresh token. Returns true if it was renewed. A refused
 * renewal signs out; no answer keeps the session, so a short drop in the connection doesn't.
 * Calls made while one is under way share it, since a refresh token can be used only once.
 */
export function refreshSession(): Promise<boolean> {
  renewing ??= renew().finally(() => {
    renewing = null
  })
  return renewing
}

async function renew(): Promise<boolean> {
  const current = session
  if (!current) return false
  try {
    const response = await authCall('token?grant_type=refresh_token', {
      refresh_token: current.refresh_token,
    })
    if (response.ok) {
      setSession(toSession(await response.json()))
      return true
    }
    if (response.status < 500) {
      // Another tab may have renewed it first, with the refresh token we just used.
      const stored = readStored()
      if (stored && stored.refresh_token !== current.refresh_token) {
        setSession(stored)
        return true
      }
      setSession(null)
    }
    return false
  } catch {
    return false
  }
}

/**
 * R-AUTH-6: ends the session with Supabase, and clears it here even if Supabase can't be reached.
 */
export async function signOut(): Promise<void> {
  const current = session
  setSession(null)
  if (!current) return
  try {
    await authCall('logout', {}, current.access_token)
  } catch {
    // Signed out here anyway.
  }
}
