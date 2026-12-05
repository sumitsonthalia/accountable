/**
 * E-AUTH: only people signed in see anything (R-AUTH-1 to 6). Signed out, every page shows the
 * sign-in screen and the API refuses; a wrong password says so; signing in opens the page asked
 * for and lasts through a reload; signing out ends it; a session whose token no longer works is
 * renewed without the user noticing.
 */

import type { Page } from '@playwright/test'
import { apiCreate, DANA, expect, PASSWORD, signInByApi, test, unique } from './fixtures'

const SESSION_KEY = 'accountable-session'

const signInScreen = (page: Page) => page.getByRole('form', { name: 'Sign in to Accountable' })

async function signInThroughScreen(page: Page, password = PASSWORD) {
  await page.getByLabel('Email').fill(DANA.email)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Sign in' }).click()
}

async function settled(page: Page) {
  await expect(page.locator('.skeleton')).toHaveCount(0)
  await expect(page.locator('main h1').first()).toBeVisible()
}

/**
 * Starts the page with a session of its own, signed in through the API, so renewing it doesn't
 * use up the refresh token the other tests share.
 */
async function ownSession(page: Page, change: (session: Record<string, unknown>) => void) {
  const session: Record<string, unknown> = { ...(await signInByApi()) }
  change(session)
  await page.addInitScript(
    ([key, value]) => {
      // Only the first load: a renewed session, stored by the app, must survive a reload.
      if (!sessionStorage.getItem('seeded')) {
        localStorage.setItem(key, value)
        sessionStorage.setItem('seeded', '1')
      }
    },
    [SESSION_KEY, JSON.stringify(session)] as const,
  )
  return session
}

test.describe('signed out', () => {
  test.use({ signedOut: true })

  test('every page shows the sign-in screen, and no data', async ({ page }) => {
    for (const path of ['/', '/pipeline', '/deals', '/contacts', '/organizations', '/deals/1']) {
      await page.goto(path)
      await expect(signInScreen(page), path).toBeVisible()
      await expect(page.getByLabel('Email'), path).toBeFocused()
      await expect(page.getByRole('banner'), path).toHaveCount(0)
      await expect(page.locator('main h1'), path).toHaveText('Sign in to Accountable')
    }
  })

  test('the API refuses a request without a token, or with a made-up one', async ({
    playwright,
    baseURL,
  }) => {
    const anonymous = await playwright.request.newContext({ baseURL })
    for (const path of ['/api/deals', '/api/meta', '/api/search?q=a', '/api/organizations/1']) {
      const response = await anonymous.get(path)
      expect(response.status(), path).toBe(401)
      expect(response.headers()['www-authenticate'], path).toBe('Bearer')
    }
    const forged = await anonymous.get('/api/deals', {
      headers: { Authorization: 'Bearer not-a-real-token' },
    })
    expect(forged.status()).toBe(401)
    // The config the sign-in screen needs is public.
    const config = await anonymous.get('/api/config')
    expect(config.status()).toBe(200)
    expect(Object.keys(await config.json()).sort()).toEqual([
      'supabase_publishable_key',
      'supabase_url',
    ])
    await anonymous.dispose()
  })

  test.describe('with a wrong password', () => {
    test.use({ allowedConsole: [/status of 400/] })

    test('says so, and keeps the email', async ({ page }) => {
      await page.goto('/')
      await signInThroughScreen(page, 'not the password')
      await expect(page.getByRole('alert')).toHaveText('Email or password is wrong')
      await expect(page.getByLabel('Email')).toHaveValue(DANA.email)
      await expect(page.getByLabel('Password')).toHaveValue('')
      await expect(signInScreen(page)).toBeVisible()
    })
  })

  test('signing in opens the page asked for, and a reload stays signed in', async ({ page }) => {
    await page.goto('/contacts')
    await signInThroughScreen(page)
    await expect(page.getByRole('button', { name: 'Account menu, Dana Lee' })).toBeVisible()
    await expect(page).toHaveURL(/\/contacts$/)
    await settled(page)
    await expect(page.locator('main h1').first()).toHaveText('Contacts')

    await page.reload()
    await settled(page)
    await expect(page.locator('main h1').first()).toHaveText('Contacts')
    await expect(signInScreen(page)).toHaveCount(0)
  })

  test('signing out from the menu returns to the sign-in screen, and Back shows no data', async ({
    page,
  }) => {
    await page.goto('/organizations')
    await signInThroughScreen(page)
    await expect(page.getByRole('button', { name: 'Account menu, Dana Lee' })).toBeVisible()
    await settled(page)
    await page.goto('/deals')
    await settled(page)
    await expect(page.locator('main a[href^="/deals/"]').first()).toBeVisible()

    await page.getByRole('button', { name: 'Account menu, Dana Lee' }).click()
    await page.getByRole('menuitem', { name: 'Sign out' }).click()
    await expect(signInScreen(page)).toBeVisible()
    expect(await page.evaluate((key) => localStorage.getItem(key), SESSION_KEY)).toBeNull()

    await page.goBack()
    await expect(page).toHaveURL(/\/organizations$/)
    await expect(signInScreen(page)).toBeVisible()
    await expect(page.locator('main a')).toHaveCount(0)
    await page.reload()
    await expect(signInScreen(page)).toBeVisible()
  })
})

test.describe('renewing the session', () => {
  test.use({ signedOut: true, allowedConsole: [/status of 401/] })

  test('a token the API refuses is renewed, and the page loads as usual', async ({
    page,
    request,
  }) => {
    const deal = await apiCreate<{ id: number; name: string }>(request, 'deals', {
      name: unique('Renewed '),
      stage: 'new',
      value: 100,
    })
    const session = await ownSession(page, (s) => (s.access_token = 'spoiled.access.token'))
    const renewed = page.waitForResponse(/grant_type=refresh_token/)
    await page.goto(`/deals/${deal.id}`)
    expect((await renewed).ok()).toBeTruthy()
    await settled(page)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(deal.name)
    await expect(signInScreen(page)).toHaveCount(0)
    const stored = await page.evaluate((key) => localStorage.getItem(key), SESSION_KEY)
    expect(JSON.parse(stored!).refresh_token).not.toBe(session.refresh_token)
  })

  test('a session past its expiry is renewed before the page asks for data', async ({ page }) => {
    await ownSession(page, (s) => (s.expires_at = Math.floor(Date.now() / 1000) - 60))
    const renewed = page.waitForResponse(/grant_type=refresh_token/)
    await page.goto('/')
    expect((await renewed).ok()).toBeTruthy()
    await settled(page)
    await expect(signInScreen(page)).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Account menu, Dana Lee' })).toBeVisible()
  })
})
