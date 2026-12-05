import { defineConfig } from '@playwright/test'
import { randomBytes } from 'node:crypto'
import { tmpdir } from 'node:os'
import path from 'node:path'

// The end-to-end tests start their own backend and Vite, on their own ports and database, and
// a stand-in for Supabase's sign-in (scripts/fake-auth.mjs), so `npm test` needs nothing else
// running, never touches the user's data and never reaches Supabase or the internet.
//
// Project `main` runs against the sample data. Project `perf` runs against 10x the sample
// data. Only the servers for the project asked for are started.

// Playwright loads this file as CommonJS, so __dirname is defined.
const root = path.resolve(__dirname, '..')

function localDate(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

// Fixed for the whole run, so a run that crosses midnight can't change the answers.
// Set here, in the runner, so the workers it starts read the same values.
process.env.ACCOUNTABLE_TODAY ??= localDate(new Date())
if (
  process.argv.some(
    (arg, i, all) => arg === '--project=perf' || (arg === '--project' && all[i + 1] === 'perf'),
  )
) {
  process.env.ACCOUNTABLE_E2E_PROJECT = 'perf'
}
const perf = process.env.ACCOUNTABLE_E2E_PROJECT === 'perf'
const today = process.env.ACCOUNTABLE_TODAY

const ports = perf ? { api: 8101, web: 5181, auth: 8111 } : { api: 8100, web: 5180, auth: 8110 }
const dbFile = path.join(root, 'e2e', '.data', perf ? 'perf.db' : 'e2e.db')
const scale = perf ? '10' : '1'
export const API_URL = `http://127.0.0.1:${ports.api}`
export const AUTH_URL = `http://127.0.0.1:${ports.auth}`

// A fresh made-up password for each run, shared with the workers through the environment.
process.env.ACCOUNTABLE_E2E_PASSWORD ??= randomBytes(12).toString('base64url')
process.env.ACCOUNTABLE_E2E_AUTH_URL = AUTH_URL
// The signed-in browser's storage, outside the project: it holds a (made-up) access token, and
// gitleaks scans every file in the project, git-ignored or not.
export const STORAGE_STATE = path.join(
  tmpdir(),
  'accountable-e2e',
  perf ? 'perf-user.json' : 'user.json',
)

// Set explicitly, so nothing in a developer's shell or settings file can point the tests at
// Supabase.
const backendEnv = {
  ACCOUNTABLE_DB_PATH: dbFile,
  ACCOUNTABLE_TODAY: today!,
  DATABASE_URL: `sqlite:///${dbFile}`,
  SUPABASE_URL: AUTH_URL,
  SUPABASE_PUBLISHABLE_KEY: 'none', // the stand-in takes any key
  RENDER_EXTERNAL_HOSTNAME: '',
}

export default defineConfig({
  testDir: '.',
  // Traces and failure screenshots go outside the project too, since they hold the access token.
  outputDir: path.join(tmpdir(), 'accountable-e2e', perf ? 'perf-results' : 'results'),
  fullyParallel: false,
  workers: 1,
  timeout: perf ? 90_000 : 30_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  use: {
    channel: 'chrome',
    viewport: { width: 1600, height: 1000 },
    baseURL: `http://localhost:${ports.web}`,
    trace: 'retain-on-failure',
  },
  projects: [
    // Signs in once through the sign-in screen and keeps the browser's storage for the rest.
    { name: 'setup', testMatch: /auth\.setup\.ts/ },
    {
      name: 'main',
      testIgnore: /perf\.spec\.ts|auth\.setup\.ts/,
      dependencies: ['setup'],
      use: { storageState: STORAGE_STATE },
    },
    {
      name: 'perf',
      testMatch: /perf\.spec\.ts/,
      dependencies: ['setup'],
      use: { storageState: STORAGE_STATE },
    },
  ],
  webServer: [
    {
      command: 'node scripts/fake-auth.mjs',
      cwd: root,
      url: `${AUTH_URL}/auth/v1/.well-known/jwks.json`,
      env: {
        FAKE_AUTH_PORT: String(ports.auth),
        FAKE_AUTH_USERS: JSON.stringify([
          { email: 'dana@example.com', name: 'Dana Lee' },
          { email: 'sam@example.com' },
        ]),
        FAKE_AUTH_PASSWORD: process.env.ACCOUNTABLE_E2E_PASSWORD,
      },
      reuseExistingServer: false,
      timeout: 30_000,
      stdout: 'ignore',
    },
    {
      // Seed first, then start: `&&` works in sh and in cmd.
      command: `uv run python -m backend.seed --scale ${scale} --db "${dbFile}" && uv run uvicorn backend.app:app --host 127.0.0.1 --port ${ports.api}`,
      cwd: root,
      url: `${API_URL}/api/config`,
      env: backendEnv,
      reuseExistingServer: false,
      timeout: 180_000,
      stdout: 'ignore',
      stderr: 'pipe',
    },
    {
      command: 'npm run dev -w frontend',
      cwd: root,
      url: `http://localhost:${ports.web}`,
      env: { PORT: String(ports.web), ACCOUNTABLE_API_URL: API_URL },
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
})
