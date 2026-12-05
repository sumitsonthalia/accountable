// PreToolUse hook: refuse any edit to .env (or .env.local and the like; .env.example is fine).
// Covers the file tools, and shell commands that write, move or delete the file.
import { readFileSync } from 'node:fs'
import path from 'node:path'

const input = JSON.parse(readFileSync(0, 'utf8') || '{}')
const tool = input.tool_name ?? ''
const args = input.tool_input ?? {}

const isEnvFile = (file) => /^\.env(\..+)?$/.test(file) && file !== '.env.example'

// An .env path as a word in a shell command, e.g. `.env`, `./.env`, `backend/.env.local`.
const ENV = String.raw`(?:^|[\s'"=:/])\.env(?!\.example\b)(?:\.[\w.-]+)?(?=$|[\s'";|&)])`
const WRITES = [
  String.raw`>{1,2}\s*['"]?(?:[^\s;|&'"]*/)?\.env(?!\.example\b)(?:\.[\w.-]+)?(?=$|[\s'";|&)])`, // redirect into it
  String.raw`\b(?:tee|mv|cp|rm|truncate|touch|ln|dd|install|chmod|unlink)\b[^;|&]*` + ENV,
  String.raw`\b(?:sed|perl|ruby)\b[^;|&]*\s-i\b[^;|&]*` + ENV,
  String.raw`\b(?:python3?|node|ruby|perl|uv run python)\b[^;|&]*` + ENV,
]

function deny(reason) {
  console.log(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason: reason,
      },
    }),
  )
  process.exit(0)
}

const file = args.file_path ?? args.notebook_path ?? args.path
const EDIT_TOOLS = ['Edit', 'MultiEdit', 'Write', 'NotebookEdit']
if (EDIT_TOOLS.includes(tool) && file && isEnvFile(path.basename(file))) {
  deny(
    `${path.basename(file)} holds local secrets and is off limits to edits. Ask the user to change it.`,
  )
}
if (tool === 'Bash' && typeof args.command === 'string') {
  if (WRITES.some((re) => new RegExp(re).test(args.command))) {
    deny(
      'This command looks like it writes, moves or deletes .env, which is off limits. Ask the user to change it.',
    )
  }
}
process.exit(0)
