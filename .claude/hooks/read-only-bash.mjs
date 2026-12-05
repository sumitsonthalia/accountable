// PreToolUse hook for the reviewer subagent: lets Bash run only commands that read.
// Claude Code can't limit a subagent's Bash to some commands through its tool list, so the
// reviewer's file runs this hook. Every part of a command (split on |, &&, ||, ; and new
// lines) must start with an allowed command, with no redirect into a file, no command
// substitution and no option that writes. Searching stays open: grep, rg, git grep, git show.
import { readFileSync } from 'node:fs'

const input = JSON.parse(readFileSync(0, 'utf8') || '{}')
const command = input.tool_input?.command

function deny(reason) {
  console.log(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason: `The reviewer only reads. ${reason} Use a command that only reads (git diff, git log, git show, git grep, grep, cat, head, ls) or the Read, Grep and Glob tools.`,
      },
    }),
  )
  process.exit(0)
}

if (input.tool_name !== 'Bash' || typeof command !== 'string') process.exit(0)

// Commands that only read, whatever their arguments (apart from the checks below).
const READERS = new Set([
  'grep', 'egrep', 'fgrep', 'rg', 'cat', 'head', 'tail', 'wc', 'ls', 'tree', 'find', 'sort',
  'uniq', 'cut', 'tr', 'diff', 'cmp', 'file', 'stat', 'pwd', 'echo', 'printf', 'which', 'jq',
  'basename', 'dirname', 'nl', 'column', 'true', 'realpath', 'du',
])

// git subcommands that only read.
const GIT_READERS = new Set([
  'diff', 'log', 'show', 'status', 'grep', 'blame', 'ls-files', 'ls-tree', 'rev-parse',
  'merge-base', 'describe', 'shortlog', 'cat-file', 'name-rev', 'for-each-ref', 'rev-list',
  'diff-tree', 'whatchanged', 'branch', 'tag', 'remote', 'reflog', 'show-ref', 'count-objects',
])

// git branch, tag, remote and reflog only list: listing options, and the commit or pattern
// that follows one of the options that takes a value.
const LISTING = /^(-a|-r|-v|-vv|-l|--list|--all|--remotes|--verbose|--show-current|--sort=.*|--format=.*|--column|--no-column|-n\d*|--contains|--no-contains|--merged|--no-merged|--points-at|--date=.*|--oneline|-\d+)$/
const TAKES_VALUE = /^(--contains|--no-contains|--merged|--no-merged|--points-at|-l|--list)$/
function listsOnly(sub, rest) {
  if (sub === 'remote') return rest.every((a) => a === '-v' || a === '--verbose' || a === 'show' || a === 'get-url') || rest.length === 0
  if (sub === 'reflog') return !rest.some((a) => ['expire', 'delete'].includes(a))
  return rest.every((a, i) => LISTING.test(a) || (i > 0 && TAKES_VALUE.test(rest[i - 1])))
}

/**
 * Splits a command into its simple commands, each a list of words with the quotes taken off.
 * Quoted text stays in its word, so a pattern such as "a|b" or "=>" is not mistaken for a pipe
 * or a redirect. Denies command substitution and any redirect into a file (sending output to
 * /dev/null, or 2>&1, is fine).
 */
function parse(text) {
  const commands = [[]]
  let word = null
  let quote = null
  const words = () => commands[commands.length - 1]
  const endWord = () => {
    if (word !== null) words().push(word)
    word = null
  }
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quote === "'") {
      if (c === "'") quote = null
      else word += c
      continue
    }
    if (c === '`' || (c === '$' && text[i + 1] === '(')) deny('Command substitution is not allowed.')
    if (quote === '"') {
      if (c === '"') quote = null
      else if (c === '\\' && i + 1 < text.length) word += text[++i]
      else word += c
      continue
    }
    if (c === "'" || c === '"') {
      quote = c
      word ??= ''
    } else if (c === '\\' && i + 1 < text.length) {
      word = (word ?? '') + text[++i]
    } else if (c === '>' || (c === '<' && text[i + 1] === '(')) {
      if (text[i + 1] === '(') deny('Process substitution is not allowed.')
      // A file descriptor right before it, as in 2>, belongs to the redirect.
      if (word !== null && /^\d$/.test(word)) word = null
      endWord()
      const target = /^>?\s*(\/dev\/null\b|&[12]\b)/.exec(text.slice(i + 1))
      if (!target) deny('Writing to a file with > is not allowed.')
      i += target[0].length
    } else if (/[|;&\n]/.test(c)) {
      endWord()
      if ((c === '|' || c === '&') && text[i + 1] === c) i++
      commands.push([])
    } else if (/\s/.test(c)) {
      endWord()
    } else {
      word = (word ?? '') + c
    }
  }
  if (quote) deny('The command has an unclosed quote.')
  endWord()
  return commands.filter((words) => words.length)
}

for (const words of parse(command)) {
  // Skip `cd <dir>`: moving around doesn't change anything.
  if (words[0] === 'cd') continue
  const [name, ...args] = words
  if (/^\w+=/.test(name)) deny('Setting variables before a command is not allowed.')

  if (name === 'git') {
    // Global options: only --no-pager and -C <dir>. Others, such as -c, can run programs.
    let i = 0
    while (args[i]?.startsWith('-')) {
      if (args[i] === '--no-pager') i += 1
      else if (args[i] === '-C') i += 2
      else deny(`git ${args[i]} is not allowed.`)
    }
    const sub = args[i]
    const rest = args.slice(i + 1)
    if (!sub || !GIT_READERS.has(sub)) deny(`git ${sub ?? ''} is not a read-only git command.`)
    if (rest.some((a) => /^--(output|ext-diff)\b/.test(a)))
      deny('git --output and --ext-diff write a file or run a program.')
    if (['branch', 'tag', 'remote', 'reflog'].includes(sub) && !listsOnly(sub, rest))
      deny(`git ${sub} ${rest.join(' ')} could change the repository; only listing is allowed.`)
    continue
  }

  if (name === 'sed') {
    // Only printing lines, as in `sed -n '10,40p' file`.
    if (args[0] !== '-n' || !/^(\d+|\$)(,(\d+|\$))?p$/.test(args[1] ?? ''))
      deny("Only `sed -n 'A,Bp' file` is allowed.")
    continue
  }

  if (!READERS.has(name)) deny(`${name} is not on the list of commands that only read.`)
  if (name === 'find' && args.some((a) => /^-(delete|exec|execdir|ok|okdir|fprint|fprintf|fls)$/.test(a)))
    deny('find with -delete, -exec or -fprint is not allowed.')
  if (name === 'sort' && args.some((a) => /^(-o|--output)/.test(a))) deny('sort -o writes a file.')
}

process.exit(0)
