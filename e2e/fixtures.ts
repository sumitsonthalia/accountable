import {
  test as base,
  expect,
  type APIRequestContext,
  type Locator,
  type Page,
} from '@playwright/test'

// Every test fails on a console error or warning, or an uncaught page error.
// A test that expects one (a 404 for a deleted record, a forced failed save) lists it in
// `allowedConsole`.
//
// Pages start signed in as Dana Lee (auth.setup.ts saved the browser's storage); `signedOut`
// starts them signed out. `request`, for setting up records through the API, sends Dana's token.

/** The made-up teammates the stand-in sign-in service knows, for this run only. */
export const DANA = { email: 'dana@example.com', name: 'Dana Lee' }
export const SAM = { email: 'sam@example.com' }
export const PASSWORD = process.env.ACCOUNTABLE_E2E_PASSWORD!
const AUTH_URL = process.env.ACCOUNTABLE_E2E_AUTH_URL!

/** Signs in to the stand-in sign-in service, as the browser would, and returns the session. */
export async function signInByApi(email: string = DANA.email) {
  const response = await fetch(`${AUTH_URL}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: 'none', 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: PASSWORD }),
  })
  expect(response.ok, `sign in as ${email}`).toBeTruthy()
  return (await response.json()) as { access_token: string; refresh_token: string }
}

type Fixtures = {
  allowedConsole: RegExp[]
  realFonts: boolean
  signedOut: boolean
}

type WorkerFixtures = { accessToken: string }

export const test = base.extend<Fixtures, WorkerFixtures>({
  allowedConsole: [[], { option: true }],
  realFonts: [false, { option: true }],
  signedOut: [false, { option: true }],
  accessToken: [async ({}, use) => use((await signInByApi()).access_token), { scope: 'worker' }],
  storageState: async ({ signedOut, storageState }, use) => {
    await use(signedOut ? { cookies: [], origins: [] } : storageState)
  },
  request: async ({ playwright, baseURL, accessToken }, use) => {
    const request = await playwright.request.newContext({
      baseURL,
      extraHTTPHeaders: { Authorization: `Bearer ${accessToken}` },
    })
    await use(request)
    await request.dispose()
  },
  page: async ({ page, allowedConsole, realFonts }, use) => {
    const problems: string[] = []
    if (!realFonts) {
      // The tests don't need the internet, and can't fail on a font. axe reads every
      // stylesheet, and warns about an empty one.
      await page.route(/fonts\.(googleapis|gstatic)\.com/, (route) =>
        route.fulfill({
          status: 200,
          contentType: 'text/css',
          body: '/* no fonts in tests */',
          headers: { 'access-control-allow-origin': '*' },
        }),
      )
    }
    page.on('console', (msg) => {
      if (msg.type() !== 'error' && msg.type() !== 'warning') return
      const text = `${msg.type()}: ${msg.text()}`
      if (!allowedConsole.some((re) => re.test(text))) problems.push(text)
    })
    page.on('pageerror', (err) => problems.push(`pageerror: ${err.message}`))
    await use(page)
    expect(problems, 'console errors and warnings').toEqual([])
  },
})

export { expect }

/** A suffix that makes each test's records its own. */
export function unique(label = ''): string {
  return `${label}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
}

/** Creates a record through the API (organizations, contacts, deals or activities). */
export async function apiCreate<T = Record<string, unknown>>(
  request: APIRequestContext,
  kind: 'organizations' | 'contacts' | 'deals' | 'activities',
  body: Record<string, unknown>,
): Promise<T> {
  const response = await request.post(`/api/${kind}`, { data: body })
  expect(response.status(), await response.text()).toBe(201)
  return (await response.json()) as T
}

export async function apiGet<T = Record<string, unknown>>(
  request: APIRequestContext,
  path: string,
): Promise<T> {
  const response = await request.get(path)
  expect(response.ok(), `${path}: ${response.status()}`).toBeTruthy()
  return (await response.json()) as T
}

/**
 * Scrolls a card to the middle of its column, away from the edges where a drag scrolls, and
 * returns its box once it stops moving. Cards off screen are drawn at an estimated height
 * (`content-visibility: auto`), so cards near it can change size for a frame or two after the scroll.
 */
async function centre(locator: Locator) {
  await locator.evaluate((el) => el.scrollIntoView({ block: 'center', inline: 'nearest' }))
  let box = await locator.boundingBox()
  for (let i = 0; i < 10; i++) {
    await locator.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    )
    const next = await locator.boundingBox()
    if (box && next && Math.abs(next.y - box.y) < 0.5 && Math.abs(next.x - box.x) < 0.5) return next
    box = next
  }
  return box
}

/**
 * Drags a pipeline card with the real mouse: down on the card, several steps past dnd-kit's
 * 5px start distance, a pause over the target, then up. `where` places the drop above or
 * below the middle of the target card.
 * Waits for the /move response and returns it, unless `wait` is false.
 */
export async function dragCard(
  page: Page,
  card: Locator,
  target: Locator,
  where: 'above' | 'below' = 'above',
  { wait = true }: { wait?: boolean } = {},
) {
  const from = await centre(card)
  if (!from) throw new Error('card not visible')
  const start = { x: from.x + from.width / 2, y: from.y + Math.min(from.height / 2, 20) }
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move(start.x + 3, start.y + 3, { steps: 2 })
  await page.mouse.move(start.x + 12, start.y + 12, { steps: 4 })
  const to = await centre(target)
  if (!to) throw new Error('target not visible')
  const x = to.x + to.width / 2
  const y =
    where === 'above'
      ? to.y + Math.min(to.height * 0.25, 12)
      : to.y + to.height - Math.min(to.height * 0.25, 12)
  await page.mouse.move(x, y, { steps: 12 })
  await page.mouse.move(x, y + (where === 'above' ? -1 : 1), { steps: 2 })
  await page.waitForTimeout(80)
  if (!wait) {
    await page.mouse.up()
    return null
  }
  const moved = page.waitForResponse((r) => /\/api\/deals\/\d+\/move$/.test(r.url()))
  await page.mouse.up()
  return moved
}
