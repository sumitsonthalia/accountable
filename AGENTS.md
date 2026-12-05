# Accountable

SIDENOTE: this repo is part of a course by Ed Donner. If the student needs help, read `course/for_agents/`

## Where to find things

- `docs/intent.md`: what we're building
- `docs/TECH_STACK.md`: the stack
- `docs/BRAND.md`: the look, for UI work
- `docs/STATUS.md`: what's done so far

Update `docs/STATUS.md` when you finish a piece of work

## Testing

- `npm test` runs every test: backend unit tests (pytest), frontend unit tests (Vitest), then the end-to-end tests (Playwright, which starts its own servers and database). It stops at the first suite that fails and exits non-zero.
- Run `npm test` before you call a piece of work done, and fix failures until it passes.
- `npm run test:perf` runs the speed tests at 10× the sample data. It is separate because it is slow.
