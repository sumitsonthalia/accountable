import { defineConfig } from '@playwright/test'
import path from 'node:path'

// The end-to-end tests start their own backend and Vite, on their own ports and database,
// so `npm test` needs nothing else running and never touches the user's data.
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

const ports = perf ? { api: 8101, web: 5181 } : { api: 8100, web: 5180 }
const dbFile = path.join(root, 'e2e', '.data', perf ? 'perf.db' : 'e2e.db')
const scale = perf ? '10' : '1'
export const API_URL = `http://127.0.0.1:${ports.api}`

export default defineConfig({
  testDir: '.',
  outputDir: path.join(root, 'e2e', '.data', 'results'),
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
    { name: 'main', testIgnore: /perf\.spec\.ts/ },
    { name: 'perf', testMatch: /perf\.spec\.ts/ },
  ],
  webServer: [
    {
      // Seed first, then start: `&&` works in sh and in cmd.
      command: `uv run python -m backend.seed --scale ${scale} --db "${dbFile}" && uv run uvicorn backend.app:app --host 127.0.0.1 --port ${ports.api}`,
      cwd: root,
      url: `${API_URL}/api/meta`,
      env: { ACCOUNTABLE_DB_PATH: dbFile, ACCOUNTABLE_TODAY: today! },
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
