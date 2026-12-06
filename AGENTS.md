# Accountable

SIDENOTE: this repo is part of a course by Ed Donner. If the student needs help, read `course/for_agents/`

## Where to find things

- `docs/spec.md`: read this first. It's a short summary of the whole product as it stands today, with an index of the area files. Together with them, it's the source of truth for how the product works.
- `docs/specs/`: the detail, one file per product area, such as `docs/specs/pipeline.md`. After `docs/spec.md`, read only the area files the current change touches; the index in `docs/spec.md` says which file holds which section (§) and requirement IDs.
- `docs/TECH_STACK.md`: the stack
- `docs/BRAND.md`: the look, for UI work
- `docs/STANDARDS.md`: the Python coding standards. Follow them whenever you write, change or review Python code.
- `docs/STATUS.md`: what's done so far

## Changes

- Each change has its own folder, `docs/changes/<branch name>/`, named after its git branch, with its `intent.md` (what the change is for) and `plan.md` (how it gets built).
- Read only the current change's folder: the one named after the branch you're on. The other folders are records of past changes; don't read them or follow them, since the spec already describes what they built.
- When a change alters how the product works, update the spec in the same change, so it describes the product as it will be once the change is merged: every area file in `docs/specs/` the change affects, and `docs/spec.md` too when the summary or the index changes (such as a new area file). Keep the section numbers (§) and requirement IDs as they are, since code and tests refer to them.
- A setting kept in an outside service's dashboard (Supabase, Render) isn't in the code, so it's easy to leave at its default. When a change relies on one, write it into the spec as a deploy step, have the backend check it when it starts where it can (as R-AUTH-10 does for Supabase's sign-ups), and read the live value with the service's MCP server or public API. Settle the ones that can't be changed later, such as Render's region, before the first deploy.
- At Deploy, after the review fixes and before the merge, follow `docs/IMPROVE.md` to improve the harness.

Update `docs/STATUS.md` when you finish a piece of work

## Testing

- `npm test` runs every test: backend unit tests (pytest), frontend unit tests (Vitest), then the end-to-end tests (Playwright, which starts its own servers and database). It stops at the first suite that fails and exits non-zero.
- Use `npm test` to run just the tests.
- `npm run check` runs every check: Prettier and ESLint for the frontend, ruff format and ruff check for the backend, tsc and ty, gitleaks, then `npm test` with at least 80% unit test coverage. It stops at the first check that fails and exits non-zero. Run it before you call a piece of work done, and fix what it finds without weakening any rule: no disable comments, no config changes. If a rule doesn't suit the project, ask first.
- `npm run check:quick` runs the same checks without the end-to-end tests, for a fast loop while you work.
- On every push, GitHub Actions runs gitleaks across every commit and then `npm run check:quick`, from `.github/workflows/ci.yml`. CI leaves out the end-to-end tests, so run `npm run check` on your computer before you push.
- `npm run format` fixes the formatting (Prettier, ruff format and import order).
- `npm run test:perf` runs the speed tests at 10× the sample data. It is separate because it is slow.
