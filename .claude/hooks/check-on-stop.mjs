// Stop hook: when Claude finishes a turn, run `npm run check:quick`.
// If it fails, block the stop once and send the failure back to Claude to fix.
// When Claude stops again after that (stop_hook_active is true), let it stop,
// so the hook can never loop forever.
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const input = JSON.parse(readFileSync(0, 'utf8') || '{}')
if (input.stop_hook_active) process.exit(0)

const result = spawnSync('npm', ['run', 'check:quick'], {
  cwd: input.cwd || process.cwd(),
  encoding: 'utf8',
  shell: process.platform === 'win32',
  maxBuffer: 64 * 1024 * 1024,
})
if (result.status === 0) process.exit(0)

const output = `${result.stdout ?? ''}\n${result.stderr ?? ''}`.trim().split('\n')
const tail = output.slice(-150).join('\n')
console.log(
  JSON.stringify({
    decision: 'block',
    reason:
      '`npm run check:quick` failed. Fix what it found without weakening any rule, ' +
      'then run it again. Last lines of its output:\n\n' +
      tail,
  }),
)
