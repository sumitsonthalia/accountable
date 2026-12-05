// `npm run dev:local` (R-RUN-1): the app with no internet and no Supabase. It starts the
// stand-in sign-in service (fake-auth.mjs), the backend on the local SQLite file, and Vite,
// each with its own settings, the same way on Mac, Linux and Windows. The stand-in prints the
// made-up teammates' email and password when it starts.

import { concurrently } from 'concurrently'

const AUTH_PORT = 8120 // not the end-to-end tests' 8110, so both can run at once
const AUTH_URL = `http://127.0.0.1:${AUTH_PORT}`

const { result } = concurrently(
  [
    {
      name: 'auth',
      prefixColor: 'magenta',
      command: 'node scripts/fake-auth.mjs',
      env: { FAKE_AUTH_PORT: String(AUTH_PORT) },
    },
    {
      name: 'api',
      prefixColor: 'cyan',
      command:
        'uv run uvicorn backend.app:app --host 127.0.0.1 --port 8000 --reload --reload-dir backend',
      // Never Supabase, whatever the shell holds: an empty DATABASE_URL means the local SQLite
      // file (backend/data/accountable.db).
      env: {
        DATABASE_URL: '',
        SUPABASE_URL: AUTH_URL,
        SUPABASE_PUBLISHABLE_KEY: 'local-publishable-key',
      },
    },
    { name: 'web', prefixColor: 'green', command: 'npm run dev -w frontend' },
  ],
  { killOthersOn: ['failure', 'success'] },
)

result.catch(() => process.exit(1))
