// A stand-in for Supabase Auth, for the end-to-end tests, `npm run dev:local` and ui-check, so
// they never reach Supabase or the internet (R-RUN-6). Plain Node, no packages.
//
// It answers only the five calls Accountable makes, with the shapes Supabase documents:
//   POST /auth/v1/token?grant_type=password       sign in with an email and password
//   POST /auth/v1/token?grant_type=refresh_token  renew a session
//   POST /auth/v1/logout                          sign out
//   GET  /auth/v1/.well-known/jwks.json           the public key the backend checks tokens with
//   GET  /auth/v1/settings                        sign-ups are off, as the backend checks at start
//
// It makes a fresh signing key each time it starts. Its users come from FAKE_AUTH_USERS, a JSON
// list of {email, password?, name?}; a user with no password gets FAKE_AUTH_PASSWORD, or a
// random one, printed at the start. Nothing here is anyone's real password.
//
//   FAKE_AUTH_PORT           the port (default 8110)
//   FAKE_AUTH_TOKEN_SECONDS  how long an access token lasts (default 3600)

import { createHash, generateKeyPairSync, randomBytes, randomUUID, sign } from 'node:crypto'
import { createServer } from 'node:http'

const port = Number(process.env.FAKE_AUTH_PORT ?? 8110)
const issuerBase = process.env.FAKE_AUTH_URL ?? `http://127.0.0.1:${port}`
const issuer = `${issuerBase}/auth/v1`
const tokenSeconds = Number(process.env.FAKE_AUTH_TOKEN_SECONDS ?? 3600)
const REFRESH_REUSE_MS = 10_000 // Supabase lets a used refresh token be reused briefly

const DEFAULT_USERS = [
  { email: 'dana@example.com', name: 'Dana Lee' },
  { email: 'sam@example.com' },
]

function loadUsers() {
  const sharedPassword = process.env.FAKE_AUTH_PASSWORD || randomBytes(9).toString('base64url')
  const listed = process.env.FAKE_AUTH_USERS
    ? JSON.parse(process.env.FAKE_AUTH_USERS)
    : DEFAULT_USERS
  return listed.map((user) => ({
    // A stable id for each email, shaped like Supabase's.
    id: uuidFrom(user.email),
    email: user.email.toLowerCase(),
    password: user.password ?? sharedPassword,
    metadata: user.name ? { display_name: user.name } : {},
  }))
}

function uuidFrom(text) {
  const hex = createHash('sha256').update(text.toLowerCase()).digest('hex')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`
}

const users = loadUsers()
const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' })
const keyId = randomUUID()
const jwks = {
  keys: [{ ...publicKey.export({ format: 'jwk' }), kid: keyId, alg: 'ES256', use: 'sig' }],
}

/** refresh token → { user, session, usedAt } */
const refreshTokens = new Map()

const b64 = (value) => Buffer.from(JSON.stringify(value)).toString('base64url')

function accessToken(user, session) {
  const now = Math.floor(Date.now() / 1000)
  const header = { alg: 'ES256', typ: 'JWT', kid: keyId }
  const payload = {
    iss: issuer,
    sub: user.id,
    aud: 'authenticated',
    exp: now + tokenSeconds,
    iat: now,
    email: user.email,
    role: 'authenticated',
    session_id: session,
    user_metadata: user.metadata,
    app_metadata: { provider: 'email', providers: ['email'] },
  }
  const body = `${b64(header)}.${b64(payload)}`
  const signature = sign('sha256', Buffer.from(body), {
    key: privateKey,
    dsaEncoding: 'ieee-p1363',
  })
  return `${body}.${signature.toString('base64url')}`
}

function sessionFor(user, session = randomUUID()) {
  const refresh = randomBytes(24).toString('base64url')
  refreshTokens.set(refresh, { user, session, usedAt: null })
  const now = Math.floor(Date.now() / 1000)
  return {
    access_token: accessToken(user, session),
    token_type: 'bearer',
    expires_in: tokenSeconds,
    expires_at: now + tokenSeconds,
    refresh_token: refresh,
    user: {
      id: user.id,
      aud: 'authenticated',
      role: 'authenticated',
      email: user.email,
      user_metadata: user.metadata,
      app_metadata: { provider: 'email', providers: ['email'] },
    },
  }
}

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': 'apikey, authorization, content-type, x-client-info',
  'access-control-max-age': '600',
}

function send(response, status, body) {
  response.writeHead(status, { ...CORS, 'content-type': 'application/json' })
  response.end(body === undefined ? '' : JSON.stringify(body))
}

const refuse = (response, code, message) =>
  send(response, 400, { code: 400, error_code: code, msg: message })

async function readJson(request) {
  let text = ''
  for await (const chunk of request) text += chunk
  try {
    return JSON.parse(text || '{}')
  } catch {
    return {}
  }
}

function signIn(response, body) {
  const email = String(body.email ?? '').toLowerCase()
  const user = users.find((u) => u.email === email && u.password === body.password)
  if (!user) return refuse(response, 'invalid_credentials', 'Invalid login credentials')
  send(response, 200, sessionFor(user))
}

function refresh(response, body) {
  const entry = refreshTokens.get(String(body.refresh_token ?? ''))
  const now = Date.now()
  if (!entry || (entry.usedAt !== null && now - entry.usedAt > REFRESH_REUSE_MS)) {
    return refuse(
      response,
      'refresh_token_not_found',
      'Invalid Refresh Token: Refresh Token Not Found',
    )
  }
  entry.usedAt ??= now
  send(response, 200, sessionFor(entry.user, entry.session))
}

function logout(request, response) {
  const token = (request.headers.authorization ?? '').replace(/^Bearer /i, '')
  const [, payload] = token.split('.')
  try {
    const { session_id: session } = JSON.parse(Buffer.from(payload, 'base64url').toString())
    for (const [key, entry] of refreshTokens)
      if (entry.session === session) refreshTokens.delete(key)
  } catch {
    // Not one of ours: nothing to end.
  }
  send(response, 204)
}

const server = createServer(async (request, response) => {
  const url = new URL(request.url ?? '/', issuerBase)
  if (request.method === 'OPTIONS') return send(response, 204)
  if (request.method === 'GET' && url.pathname === '/auth/v1/.well-known/jwks.json') {
    return send(response, 200, jwks)
  }
  if (request.method === 'GET' && url.pathname === '/auth/v1/settings') {
    return send(response, 200, { disable_signup: true, external: { email: true } })
  }
  if (
    request.method === 'POST' &&
    (url.pathname === '/auth/v1/token' || url.pathname === '/auth/v1/logout')
  ) {
    if (!request.headers.apikey)
      return send(response, 401, { message: 'No API key found in request' })
    if (url.pathname === '/auth/v1/logout') return logout(request, response)
    const body = await readJson(request)
    const grant = url.searchParams.get('grant_type')
    if (grant === 'password') return signIn(response, body)
    if (grant === 'refresh_token') return refresh(response, body)
    return refuse(response, 'unsupported_grant_type', 'Unsupported grant type')
  }
  send(response, 404, { message: 'Not found' })
})

server.listen(port, '127.0.0.1', () => {
  console.log(`Stand-in sign-in service (not Supabase) on ${issuerBase}. Sign in as:`)
  for (const user of users) {
    const name = user.metadata.display_name ? ` (${user.metadata.display_name})` : ''
    console.log(`  ${user.email}${name}  password: ${user.password}`)
  }
})
