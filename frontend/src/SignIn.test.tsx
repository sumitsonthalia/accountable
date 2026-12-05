/** F-SIGNIN: the sign-in screen (R-AUTH-2). */

import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getSession, resetConfig, setSession } from './auth'
import SignIn from './SignIn'
import { TEST_SESSION } from './test-setup'

const SUPABASE = 'https://project.supabase.test'
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status })
let answer: () => Response | Promise<Response>

beforeEach(() => {
  setSession(null)
  resetConfig()
  answer = () =>
    json({
      access_token: 'a',
      refresh_token: 'r',
      expires_at: 4_102_444_800,
      user: { id: 'u', email: 'dana@acme.com' },
    })
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      url === '/api/config'
        ? json({ supabase_url: SUPABASE, supabase_publishable_key: 'pk' })
        : answer(),
    ),
  )
})

afterEach(() => {
  vi.unstubAllGlobals()
  setSession(TEST_SESSION)
})

async function fill(email = 'dana@acme.com', password = 'secret') {
  await userEvent.type(screen.getByLabelText('Email'), email)
  await userEvent.type(screen.getByLabelText('Password'), password)
  await userEvent.click(screen.getByRole('button', { name: 'Sign in' }))
}

describe('the sign-in screen', () => {
  it('has the wordmark, a title, two labelled required fields and a button', () => {
    render(<SignIn />)
    expect(screen.getByText('Accountable')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Sign in to Accountable' })).toBeInTheDocument()
    expect(screen.getByLabelText('Email')).toBeRequired()
    expect(screen.getByLabelText('Email')).toHaveAttribute('type', 'email')
    expect(screen.getByLabelText('Password')).toBeRequired()
    expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'password')
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeEnabled()
    expect(screen.getByRole('form', { name: 'Sign in to Accountable' })).toBeInTheDocument()
  })

  it('starts with the cursor in Email', () => {
    render(<SignIn />)
    expect(screen.getByLabelText('Email')).toHaveFocus()
  })

  it('has no sign-up or password reset link', () => {
    render(<SignIn />)
    expect(screen.queryAllByRole('link')).toEqual([])
    expect(screen.queryByText(/sign up|forgot|reset/i)).not.toBeInTheDocument()
  })

  it('signs in', async () => {
    render(<SignIn />)
    await fill()
    expect(getSession()?.access_token).toBe('a')
  })

  it('says the email or password is wrong, keeping the email', async () => {
    answer = () => json({ error_code: 'invalid_credentials' }, 400)
    render(<SignIn />)
    await fill()
    expect(await screen.findByRole('alert')).toHaveTextContent('Email or password is wrong')
    expect(screen.getByLabelText('Email')).toHaveValue('dana@acme.com')
    expect(screen.getByLabelText('Password')).toHaveValue('')
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeEnabled()
    expect(getSession()).toBeNull()
  })

  it("says the sign-in service can't be reached", async () => {
    answer = () => Promise.reject(new TypeError('Failed to fetch'))
    render(<SignIn />)
    await fill()
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Can't reach the sign-in service. Check your internet connection.",
    )
  })

  it('says it is signing in while it waits', async () => {
    let release = () => {}
    answer = () =>
      new Promise((resolve) => {
        release = () => resolve(json({ error_code: 'invalid_credentials' }, 400))
      })
    render(<SignIn />)
    await fill()
    expect(screen.getByRole('button', { name: 'Signing in…' })).toBeDisabled()
    release()
    expect(await screen.findByRole('button', { name: 'Sign in' })).toBeEnabled()
  })
})
