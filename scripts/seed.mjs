// `npm run seed` (spec §7): runs backend/seed.py with the settings in .env when there is one,
// so DATABASE_URL there is honoured and Supabase is refused without --force. With no .env it
// seeds the local SQLite file. Its arguments pass through: `npm run seed -- --force`.
// Started with `node --env-file-if-exists=.env`, so the environment already holds .env.

import { spawnSync } from 'node:child_process'

const { status, error } = spawnSync(
  'uv',
  ['run', 'python', '-m', 'backend.seed', ...process.argv.slice(2)],
  { stdio: 'inherit' },
)
if (error) {
  console.error(`Couldn't run uv: ${error.message}`)
}
process.exit(status ?? 1)
