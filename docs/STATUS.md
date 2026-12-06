# Status

## Done

- **Plan:** interviewed the user and updated `docs/changes/mvp/intent.md` with their answers: deleting unlinks records rather than deleting them, each stage's usual probability, Won and Lost columns on the board, what closing a deal changes, which activities show in which timelines, required fields, the dashboard's time windows, the target user, a larger sample data set, speed and accessibility.

- **Design (spec):** wrote `docs/spec.md` with the requirements (numbered R-…), data model, business rules, API and visual design, following `docs/BRAND.md`. All eleven concerns at the top are answered. The app is online-only, so it loads its fonts from Google Fonts (`docs/changes/mvp/intent.md` updated to match), and money shows as `$12,500` with no "USD".

- **Design (mockups):** made three mockups of the dashboard and pipeline in `docs/mockups/` (A Ledger, B Horizon, C Workbench), each with a screenshot of both screens. `docs/mockups/README.md` compares them.

- **Design (mockup D):** the user liked B's dashboard and C's pipeline, so `docs/mockups/d-final.html` combines them, with the funnel as a vertical pyramid.

- **Build (plan):** wrote `docs/changes/mvp/plan.md` with the files that change, the order of work in nine phases (0 to 8, each a commit point), the risks with a fix for each, and the proof: backend and frontend unit tests, end-to-end tests and the walkthrough by hand. It treats mockup D as chosen, so D's top bar replaces the spec's sidebar. After review, the code layout was simplified to three folders (`backend/`, `frontend/`, `e2e/`) with flat files, and the pipeline board, the riskiest step, moved to straight after the API.

- **Build, Phase 0 (spec matches mockup D):** `docs/spec.md` now records mockup D and why the user chose it, and the plan's eleven choices. The sidebar is replaced by D's top bar with quick-find and "New deal" (R-SHELL-1, 5 and 6), and the dashboard, funnel and pipeline follow D (R-DASH-1 and 4, R-PIPE-1 to 3, 5 and 9, §6.5 and §6.6).

- **Build, Phase 1 (skeleton):** root `package.json` with `npm run dev`, `seed`, `test`, `test:backend`, `test:frontend`, `test:e2e` and `test:perf`; `pyproject.toml`, `uv.lock` and `.python-version` (Python 3.12, Faker pinned to 40.69.0); the Vite React app in `frontend/`; Playwright in `e2e/` with its own servers on ports 8100/5180 (and 8101/5181 for `perf`). Starlette's test client now wants `httpx2`, so the dev dependency is `httpx2` rather than `httpx`.

- **Build, Phase 2 (data, rules and sample data):** the tables, constraints and indexes in `backend/db.py`; the business rules in `backend/logic.py`; `backend/seed.py`, which builds each deal by walking its stage history. A new database is seeded on startup. Tests: B-LOGIC (`test_logic.py`) and B-SEED (`test_seed.py`).

- **Build, Phase 3 (the API):** every route in spec §5 in `backend/app.py`, with per-field 422 messages, 404s and 409s. Tests: B-API and B-SPEED (`test_api.py`). At 10× the sample data, `/api/deals` answers in about 45 ms, `/api/pipeline` in 20 ms and `/api/dashboard` in 10 ms (budget 300 ms).

- **Build, Phase 4 (the pipeline board):** the shell (top bar, quick-find with `/`, "New deal", not-found and server-down screens), the API hooks in `frontend/src/api.ts`, the helpers in `frontend/src/lib.ts`, and the board in `frontend/src/Pipeline.tsx`, with mockup D's cards, column figures and summary. A drop moves the card at once and then saves; a failed save puts it back with an error. Tests: F-LIB (`lib.test.ts`), E-PIPE (`pipeline.spec.ts`, three clean runs in a row) and the drop timing from E-PERF.
  - **Not as planned:** the plan had a `SortableContext` per column. At 10× the sample data (300 cards in New), that re-rendered every card on each drop. Instead, each column is one dnd-kit draggable that the press on a card starts. Where the card will land is worked out from the pointer and the cards' positions on screen, and the lifted card and the drop line are moved directly in the page, with no React updates until the drop. Deals keep the same objects between versions of the board (`shareBoard`), so only the moved card redraws. A drop between two full columns now reaches the screen in about **32 ms** (budget 100 ms). Cards are links that Tab reaches and Enter opens; the keyboard way to change stage is the deal page's stage control (Phase 6), as R-PIPE-10 says.
  - The "+ Add deal" test, and the check that the deals table shows a dragged deal's new stage, wait for the forms and tables in Phase 5.

- **Build, Phase 5 (tables, forms and deleting):** the Organizations, Contacts and Deals tables (search, sorting, 50 a page, the status and stage filters kept in the address), the four forms in the side panel, and deleting from a row with the counts of what happens to linked records. "+ Add deal" on the board, "New deal" and quick-find in the top bar. Tests: F-UI (`ui.test.tsx`), F-FORMS (`forms.test.tsx`), the table, form and delete parts of E-RECORDS (`records.spec.ts`), the rest of E-PIPE, and E-SMOKE without the dashboard. At 10× the sample data, a search keystroke updates the deals table in about 48 ms and a sort in 64 ms (budget 100 ms).
  - Fixed on the way: after a delete, the dialog's counts were fetched again for the record just deleted, which gave a 404. The counts are now fetched only when the dialog opens.

- **Build, Phase 6 (record pages and timeline):** the organization page (facts, summary strip, contacts and deals with "Add contact" and "Add deal"), the contact page (timeline, deals, open follow-ups with Done) and the deal page (facts, the stage control, timeline, main contact and organization). "Log activity", editing and deleting activities, and Done on follow-ups. The stage control uses the same move call as the board. Deleting from a record page goes back to its table. Tests: the record-page parts of E-RECORDS, and E-SMOKE's deleted-record address.
  - Fixed on the way: deleting from a record page made it ask once more for the record just deleted (three 404s). React Router navigates in a transition, so closing the dialog first redrew the page. Now the dialog only navigates.

- **Build, Phase 7 (dashboard):** "Sales at a glance" as in mockup D: the four headline figures beside the revenue line with its dashed 3-month forecast on a pale band, the funnel pyramid (Recharts `FunnelChart` with its own layer shape, labels outside), the won and lost bars, follow-ups with Done, and the latest 10 entries of recent activity. Every chart has a tooltip, a legend and a hidden table for screen readers; skeletons show while loading. Tests: E-DASH (`dashboard.spec.ts`) and the dashboard parts of E-SMOKE. At 10× the sample data, the dashboard, deals table and pipeline show their content in about 620, 600 and 660 ms (budget 1 second).
  - Chart colours are the brand's. The palette checker flags two pairs, and each has a second cue. Lost is slate on purpose (spec §6.2), so it reads as grey; the legend, tooltip and hidden table back it up. The won line and the forecast are close in hue, but the forecast is dashed, covers later months on its own band, and has its own legend key.
  - The sample data has 20 follow-ups due, so a long list scrolls inside its panel rather than stretching the page.

- **Build, Phase 8 (accessibility, speed, a clean run, screenshots, the walkthrough):** the MVP is done.
  - **E-A11Y** (`accessibility.spec.ts`, 5 tests): axe (WCAG 2.0 to 2.2, A and AA, and best practice) finds nothing on every screen, quick-find's results, the side panel (with errors, and with each list open), "Discard changes?", the delete dialog and a toast. With the keyboard alone, a deal is added, found, edited, moved with the stage control, given an activity and deleted. Focus stays inside each dialog and goes back to what opened it, and every Tab stop shows a ring.
  - Fixed for it:
    - The side panel and the dialogs didn't give focus back when they closed. Radix gives it back only to a `Trigger`, and these open from state. They now remember what had focus. A form panel now opens on its first field.
    - Esc in an open search list (Organization, Main contact) closed the whole side panel. Now it closes only the list.
    - Links inside a line of text (the dashboard's follow-ups and recent activity) were told apart only by colour. They are now underlined.
    - The filter chips' counts were 3.9:1 contrast. They are now 5.4:1.
    - Quick-find's box pointed at a list that wasn't in the page. The calendar button in date fields had no focus ring. The Stage and Type lists opened at the end of the page, outside the side panel; they now open inside it.
    - A stage change was timed to the second, but an activity is entered to the minute. So an activity logged straight after a stage change showed below it. Stage changes are now timed to the minute, so entries in the same minute stay in the order they were made (new B-LOGIC test).
  - **E-PERF** at 10× the sample data, all within budget:

    | Measure | Result | Budget |
    |---|---|---|
    | Dashboard shows its content | 662 ms | 1 second |
    | Deals table shows its content | 614 ms | 1 second |
    | Pipeline shows its content | 659 ms | 1 second |
    | A search keystroke updates the table | 40 ms | 100 ms |
    | A sort updates the table | 64 ms | 100 ms |
    | A drop updates the figures | 32 ms | 100 ms |
  - **Split by job (risk 16):** `ui.tsx` had grown past 1,000 lines. The tables (DataTable, row actions, filter chips) moved to `frontend/src/table.tsx`, the form fields to `frontend/src/fields.tsx`, and `cx` to `lib.ts`. `backend/logic.py` is 820 lines; split it by job if it grows.
  - **A clean `npm test`:**
    1. Copied the files git would commit into an empty folder.
    2. Ran `npm ci`, then `npm test`, with nothing else running.

    All 143 backend, 73 frontend and 43 end-to-end tests passed. The end-to-end tests also passed with `--repeat-each 2` (86 runs). The final `npm test`, after the fixes below, passed 143, 73 and 45.
  - **E-SHOTS** (`screenshots.spec.ts`) saves the dashboard and pipeline to `e2e/screenshots/` with the real fonts, so it needs the internet.
    - Changed to match mockup D:
      - the top bar is 62px, not 58px
      - the revenue chart is 380px tall, not 340px
      - the won and lost bars are 15px with 4px gaps
      - the recent-activity time column is narrower
    - Different from D on purpose:
      - links in text are underlined (above)
      - "Open the pipeline" under the funnel is the keyboard way to do what clicking the funnel does
      - columns scroll rather than say "23 more" (R-PIPE-9)
      - the column bar shows each column's share of the open value (R-PIPE-1)
  - **The walkthrough by hand, 5 December 2026:**
    - Setup: in a fresh copy, `npm install`, `uv sync` and `npm run dev`. It printed `http://localhost:5173/`, seeded a new database and opened on the dashboard.
    - Claude drove real Chrome through it, with the real fonts and the tests' console check, and looked at a screenshot of each screen. No person has walked through it yet.
    - Each table: added, searched, sorted, edited and deleted. Contacts filtered by each status, and deals by stage.
    - The pages: each record page and quick-find. A note with an overdue follow-up, and a call with a follow-up.
    - The board: a deal dragged to Won and back, then to Lost and back, with the dashboard's figures checked after each change. A follow-up ticked done on the dashboard.
    - Also checked: the skeletons, empty states, toasts, the side panel, the delete dialog and "Page not found".
    - After stopping and restarting `npm run dev`, every change was still there. `npm run seed` brought back the sample data (50 organizations, 200 contacts, 250 deals).
    - **Findings:**
      - The console had no errors or warnings, and the server log had only the 404 that was asked for.
      - One fix: with a filter and a search, the no-match line said "No contacts match …" when two contacts did match, but not the filter. It now names the filter, as in "No qualified contacts match …" (checked in E-RECORDS).
      - `npm install` warns that `fsevents` has an install script it didn't run. That package only watches files on macOS, and `npm run dev` works without it.

- **`npm test` checked, 5 December 2026:** it runs the backend (pytest), frontend (Vitest) and end-to-end (Playwright `main`) tests in that order, and exits non-zero if any fail. A test made to fail on purpose gave exit code 1 and skipped the end-to-end tests. A full run passed 143 backend, 73 frontend and 45 end-to-end tests. `AGENTS.md` now tells agents to run it.

- **Compared with mockup D again, 5 December 2026:** with `npm run dev` running, Playwright took screenshots of the dashboard and pipeline at 1600px and of each screen in `docs/mockups/d-final.html`, and matching areas were cropped side by side. Fixed to match D:
  - the forecast band behind the revenue chart is pale Cerulean (`--info` at 5%), not grey, with 6px corners
  - the revenue chart's y-axis is 52px wide and January sits on its edge, the month labels sit 8px below the plot, the plot starts 16px down, and the lines are 2.5px with a rounded 5–6 dash for the forecast
  - the funnel pyramid is about 370px wide at the top, not 400px (label columns 138px and 158px)
  - the pipeline's columns were 2px right of the panels above; a −2px margin on the board takes back the room its padding keeps for focus rings
  - All other differences come from the data, or are the deliberate ones listed under Phase 8. The console had no errors or warnings. `npm test` passed 143, 73 and 45 afterwards, and `e2e/screenshots/` has the new screenshots.

- **Review fixes (against `docs/REVIEW.md`):**
  - A table whose last page lost its rows (after a delete or a refetch) showed an empty body with no way out. It now shows the last page that has rows (new F-UI test).
  - On a contact's page, choosing "No deal" when editing an activity didn't unlink its deal. It does now (new F-LIB test). The Deal list also shows the activity's own deal when the deal's main contact has since changed (spec concern 7), rather than "No deal".
  - A failed move no longer undoes later queued moves on screen. The board is put right by the reload.
  - The pipeline showed a skeleton forever on an error other than "server down". It now shows the same "This page didn't load" message as the other pages.
  - Overdue follow-ups on the dashboard show their date as well as how late they are (R-DASH-5).
  - The backend accepts only requests addressed to `localhost` or `127.0.0.1`, so a web page that rebinds its domain to this computer can't reach the data (new B-API test).
  - Ticking Done on a contact's open follow-ups or in a timeline now shows at once, as on the dashboard, and goes back if the save fails.
  - The deal page's stage control and stage badge no longer flick back to the old stage while the page reloads after a move: the saved deal goes straight into the page.
  - A click outside the side panel no longer closes it; Esc and Cancel do, as R-FORM-1 says (new F-UI test).
  - Not changed: the dashed forecast covers the next 3 calendar months, not this one, as R-DASH-2 says. The deal page's "Main contact" and "Organization" panels stay: §6.6 puts the linked records beside the timeline on every record page, and they use the lists quick-find has already loaded.
  - `npm test` passed 144, 75 and 45.

- **Docs reorganized for future changes, 5 December 2026:** `intent.md` and `plan.md` moved to `docs/changes/mvp/`. `docs/spec.md` now describes the whole product as it stands today: it brings in the problem and the target user from the intent, folds the answered concerns and the plan's choices into the requirements, business rules and design, and records what the build settled (such as the host check, `ACCOUNTABLE_DB_PATH`, the side panel's Esc rules and the pipeline's drag approach). Nothing in it defers to the intent any more. `AGENTS.md` says to read the spec first, and that each change has a folder `docs/changes/<branch name>/` with its `intent.md` and `plan.md`, of which only the current change's is read. `docs/REVIEW.md` now flags code the spec doesn't describe. No code changed.
- **Quality checks, 5 December 2026:** `npm run check` runs Prettier and ESLint (TypeScript, React Hooks and accessibility recommended rules) for the frontend, ruff format and ruff check for the backend, a cyclomatic complexity limit of 15 (ESLint `complexity`, ruff `C901`), tsc and ty, gitleaks across the repo (the git-ignored `.env` is allowed, in `.gitleaks.toml`), then `npm test` with at least 80% unit test coverage on each side. `npm run check:quick` skips the end-to-end tests and `npm run format` fixes formatting. Prettier covers `frontend/` and `e2e/`, ruff covers `backend/`. The backend speed tests run in their own pytest pass without coverage, which would slow them past their limit. To pass, `create_app` was split into route groups, the deal, contact and activity forms and `impactSentences` were split into helpers, the pipeline's drag loop no longer refers to itself before it's declared, the search box gets focus by a ref instead of `autoFocus`, the delete dialog keeps its last target in state instead of a ref, and the ty errors were fixed by narrowing types. Coverage is now 99% for both: new Vitest tests cover each page, `api.ts` and `main.tsx`. ESLint still warns that React Compiler skips `table.tsx` because of TanStack Table's `useReactTable`; a warning doesn't fail the check.
- **Hooks, 5 December 2026:** a lefthook pre-commit hook (`lefthook.yml`, installed by `npm install` through the `prepare` script) formats the staged files with Prettier and ruff and restages them, then runs lint, types and gitleaks on the staged changes. It skips the tests to stay quick. Two Claude Code hooks are in `.claude/settings.json`, with their scripts in `.claude/hooks/`. When Claude finishes a turn, `check-on-stop.mjs` runs `npm run check:quick` and sends any failure back to fix; it blocks only once, then lets Claude stop. `protect-env.mjs` refuses edits to `.env` and `.env.*`, except `.env.example`, through the edit tools and through shell commands that write, move or delete it.
- **Subagents, 5 December 2026:** two project subagents in `.claude/agents/`, both on Sonnet. **reviewer** (`reviewer.md`) reviews a branch against `docs/REVIEW.md` and reports findings by severity (Important, Pre-existing, Nits, Not sure), each with `path:line`, the pass, a failing case and the fix in a sentence. It has Read, Grep, Glob and Bash. Claude Code can't limit a subagent's Bash through its tool list, so its file runs a PreToolUse hook, `.claude/hooks/read-only-bash.mjs`. The hook allows only commands that read (git diff, log, show, grep, blame and the like; grep, rg, cat, head, ls, find, `sed -n 'A,Bp'`) and refuses redirects into files, command substitution, and git options or subcommands that write. It reads quotes properly, so patterns like `"a|b"` and `"=>"` still work; it was checked on 49 commands. **ui-check** (`ui-check.md`) opens every page, the side panel, the delete dialog and quick-find in light and dark mode with the Playwright MCP server. It checks each screenshot against the brand skill (or `docs/BRAND.md` while there is no skill) and `docs/spec.md`, and saves them in `.playwright-mcp/`. It has no Bash or edit tools and is told not to save, delete, drag or tick anything. A new `.claude/agents/` folder loads when Claude Code starts, so restart it before using them.
- **CI, 5 December 2026:** `.github/workflows/ci.yml` runs one job, `check`, on every push to any branch, on GitHub's Ubuntu runner. It installs gitleaks (pinned version, checked by SHA-256) and scans every commit first, so a leaked secret fails the run straight away. Then it installs Node 26 and the latest uv, runs `npm ci` and `npm run check:quick`. CI leaves out the end-to-end tests, which took most of each run, so it needs no browser and keeps no Playwright report. `npm run check` still runs them on your computer. It uses no secrets, and its token can only read the repo.
- **Dark mode, plan, 5 December 2026:** wrote `docs/changes/dark-mode/plan.md`: the files that change (frontend and tests only, no backend), the order of work in six phases (0 to 5: a light-mode baseline, every colour as a token with light unchanged, the theme and the toggle, the dark values, charts and dialogs, then proof), eleven risks with what to do about each, and the proof (F-THEME, F-TOKENS and toggle unit tests; E-THEME, dark-mode axe and the four screenshots end to end). No code yet.
- **Dark mode, built, 5 December 2026:** a sun/moon toggle in the top bar, between quick-find and "New deal", switches the whole app between light and dark (R-SHELL-7). The choice is kept in localStorage (`accountable-theme`), and a script in `frontend/index.html` sets it before the first paint, so a reload in dark mode doesn't flash light (R-SHELL-8). `frontend/src/theme.ts` holds the mode; `npm run check` passes (144 backend, 420 frontend at 99% coverage, 60 end-to-end).
  - **Phase 0:** a temporary Playwright spec took 15 light-mode screenshots (every screen, quick-find, the side panel with errors, "Discard changes?", the delete dialog, a toast). They were compared pixel by pixel after Phase 1 and again at the end, with the toggle hidden: no pixel changed. The spec and baseline were then deleted.
  - **Phase 1:** every colour in `styles.css` is now a token. About 30 raw colours (hovers, skeleton, overlay, toasts, Delete button, shadows) moved into tokens with their old values. The charts use `var(--…)` tokens (Chrome applies them in SVG attributes and gradient stops, so no hook was needed). The board and funnel take stage colours from `--stage-*` tokens through `stageColour()` in `lib.ts`, not from `GET /api/meta`'s hex values, which the API still sends.
  - **Phase 3:** the `:root[data-theme='dark']` block has a dark value for every themed token, with `color-scheme: dark` so the date picker and scrollbars go dark.
  - **Not as planned:**
    - Tokens are in three blocks: themed (light), dark, and "the same in both modes" (the wordmark's square, Midnight text on bright fills, white text on dark fills, the Delete fill, the stage aliases, fonts). F-TOKENS checks the dark block has exactly the themed block's tokens.
    - Text on Sea Green, Marigold and Coral, the current-stage segments, the toast's tick, and the ticked checkbox needed their own tokens so they stay readable in dark mode.
    - The focus ring was `--info` in light mode, but spec §6.4 said `--info-ink`, a darker shade. It now has its own `--focus` token (Cerulean in light, as before; `#4CB5D9` in dark), and the spec says so.
    - E-SHOTS saves the four light and dark screenshots to the git-ignored `e2e/screenshots/`, not to `docs/changes/dark-mode/`. Saving there would rewrite the change's record on every run as the dates move. The copies in `docs/changes/dark-mode/` were taken once, at the end.
    - The side panel covers the toggle, so the "typed text is kept" tests switch by the toggle's own click handler from script.
  - **Tests:** F-THEME (`theme.test.ts`), F-TOKENS (`tokens.test.ts`: the spec's values in both modes, dark tints as 20% of the fill on black, no raw colour outside the token blocks or in any component, contrast for 33 text pairs and 5 icon pairs in each mode), the toggle in `main.test.tsx`, token checks for the charts and board, E-THEME (`e2e/theme.spec.ts`, 10 tests), E-A11Y's axe tests in both modes plus the toggle's focus ring, and E-SHOTS in both modes.
  - **Found, not fixed:** the top bar already overflowed at 1024px before this change: its contents need about 1,100px and it has 944px, so "New deal" spills past its right edge. The toggle keeps its size and doesn't overlap its neighbours (E-THEME checks this), but the bar needs a narrower layout to meet the spec's 1024px minimum.
- **Spec split by area, 6 December 2026:** `docs/spec.md` is now a short summary of the whole product (overview, an index, what's not included), and the detail is in one file per area in `docs/specs/` (running, shell, tables, forms, record-pages, deleting, pipeline, dashboard, data-model, business-rules, api, design, sample-data, quality). The text moved word for word, checked line by line against the old file, and the section numbers (§) and requirement IDs stay the same, so the references in code and tests still hold. `AGENTS.md` says to read `docs/spec.md` first, then only the area files a change touches, and to update the affected files in the same change. `docs/REVIEW.md`'s spec passes, and the reviewer and ui-check subagents, cover the area files.
- **Multi-user, built, 6 December 2026 (uncommitted, on `multi-user`):** the plan in `docs/changes/multi-user/plan.md`, phases 0 to 3. A small team signs in with Supabase Auth, the data is in Postgres through `DATABASE_URL` (SQLite when it isn't set), records show who added and last changed them, the search box searches in the backend, and a user menu holds the theme (Light, Dark or System) and Sign out. FastAPI serves the built frontend, and `render.yaml` describes the deploy. `npm run check` passes: 219 backend tests (98% coverage) and 3 speed tests, 508 frontend tests, 90 end-to-end tests; `npm run test:perf` passes its 4.
  - **Phase 0 (spec):** a new area file `docs/specs/accounts.md` (§2.9, R-AUTH-1 to 9), and the running, shell, record-pages, data-model, api, design, sample-data and quality files updated; `docs/spec.md` has the new overview, the §2.9 row and a §9 of what's not included. `docs/TECH_STACK.md` lists Supabase, Alembic, Render, `dev:local` and `start:local`.
  - **Phase 1 (sign-in and the database):** `backend/auth.py` checks Supabase's tokens (ES256 or RS256) against its public keys, fetched once and again for an unknown key id (at most every 30 s). Every `/api` route but `/api/config` needs a token, through one router dependency, so a new route can't be left open. Alembic migrations in `backend/migrations/` (0001 the tables as they were, 0002 `users` plus `created_by` and `updated_by` on the four tables) run when the backend starts; an existing SQLite file from before is stamped at 0001 and upgraded, keeping its data. `npm run seed` refuses a Postgres database without `--force`. The browser signs in through Supabase Auth's REST API with plain `fetch` (`frontend/src/auth.ts`), keeps the session in localStorage, renews it a minute early, follows other tabs, and retries a request once after renewing on a 401. `scripts/fake-auth.mjs` stands in for Supabase for the end-to-end tests and `npm run dev:local`.
  - **Phase 2 (search):** `GET /api/search` finds organizations, contacts and deals by part of a name, in any case, names that start with it first, 8 of each at most; the search box (`frontend/src/search.tsx`) asks it 150 ms after typing stops.
  - **Phase 3 (the user menu):** the initials button (`frontend/src/menu.tsx`, a Radix dropdown) replaces the sun/moon toggle, with the name and email, Light, Dark and System, and Sign out. System follows the device's setting and its changes; `index.html`'s script handles it before the first paint.
  - **Serving and deploying:** FastAPI serves `frontend/dist` with `index.html` for any other path (no-cache), `npm run start:local` builds and runs it alone on `.env`, and `render.yaml` describes one free web service with `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` and `TZ` entered in Render. `.env.example` lists the three settings, empty. ui-check now starts from `npm run dev:local` and checks the sign-in screen, search and the menu.
  - **Tests:** B-AUTH, B-SIGNEDOUT, B-HOSTS, B-STARTUP, B-ENV (`test_auth.py`), B-MIGRATE (`test_migrations.py`), B-SERVE (`test_serve.py`), B-PEOPLE, B-SEARCH and B-SEED's people checks; F-AUTH (`auth.test.ts`), F-PEOPLE, F-SIGNIN, F-SEARCH, F-MENU, and the API, theme and token tests extended; E-AUTH, E-SEARCH, E-MENU and E-PEOPLE (new specs), E-THEME rewritten for the menu, E-A11Y on the sign-in screen and with the menu open. The end-to-end tests sign in once through the sign-in screen (`e2e/auth.setup.ts`) and keep the browser's storage. Every unit test must finish within 1 second (a pytest hook and Vitest's `testTimeout`; relaxed when `CI` is set).
  - **Not as planned:**
    - A third migration, 0003, turns on row-level security on Postgres for the five tables and `alembic_version`, with no policies. The backend connects as the database owner, so it's unaffected, but Supabase's public Data API, which the publishable key can reach, then sees no rows.
    - `README.md` is unchanged: `docs/TECH_STACK.md` says it's the course's own guide and must be left as it is. The settings, `dev:local` and deploying are here and in `.env.example` instead.
    - No temporary sign-out button in Phase 1: the menu was built directly.
    - The search box's classes are `.search`, `.search-field` and the other `.search-*` names, not `.search-box`.
    - The dashboard's monthly and forecast figures are grouped in Python, since SQLite's `strftime` doesn't exist on Postgres.
    - The top bar now fits at 1024px (E-MENU checks 1024, 1280 and 1920px): below 1280px the wordmark shows only its square, the gaps and tabs narrow, and the search box narrows to no less than 160px. The plan expected only "no worse", but E-MENU asks for a fit, so this closes the overflow found during dark mode. `design.md` says so.
    - `frontend/vite.config.ts` changed after all: Vitest's `testTimeout` is 1 second (5 in CI), for the unit test time limit in `quality.md`.
    - The user menu isn't rendered in a portal, so it stays inside the top bar's banner landmark (axe's `region` rule), and the initials button gets its name from screen-reader-only text rather than `aria-label` (axe's `label-content-name-mismatch` rule).
    - Playwright's saved sign-in (`storageState`) and its traces and failure screenshots now go to `accountable-e2e/` in the system's temp folder, not `e2e/.data/`: they hold the stand-in's access tokens, and gitleaks scans every file in the project, git-ignored or not. The tests' dummy publishable key is `none` for the same reason.
    - E-PERF has a fourth test: at 10× the data, the search box shows its results about 170 ms after the last key (budget 300 ms).
    - `npm run dev:local`'s stand-in sign-in service runs on port 8120, not the end-to-end tests' 8110, so both can run at once. It prints the made-up teammates' email and a fresh password each start.
  - **ui-check fixes, 6 December 2026:** ui-check on `npm run dev:local` found five visible problems, four of them already on main (checked side by side). All are fixed, and a second ui-check run confirmed each one:
    - The pipeline's Lost column was cut off at 1440px: the open columns had a 232px minimum, so the board needed about 1,470px. They now share the width down to 160px, so all six fit from 1280px; below that the board scrolls sideways (R-PIPE-9, design.md §6.6).
    - The funnel was about 85px wide at 1024px: below 1280px its label and value columns narrow, and panel titles stay on one line.
    - Every page scrolled 20px: the top bar's margin collapsed through `.app`, which is now `display: flow-root`.
    - Lists cut off at their panel's edge (follow-ups, pipeline columns) gave no sign that they scroll: `useFadeWhenMore` (`ui.tsx`) marks them while more is below, and they fade over their bottom 40px (design.md §6.4).
    - In dark mode, the black menus, search results, select lists, dialogs and side panel blended into black panels: a new `--shadow-float` token adds a faint Sea Mist edge at 16%, drawn by the shadow, not a border. It is a judgement call against the brand's "no outline" (design.md §6.4 says so).
    - The second run also found the contact or deal link in a timeline entry's header wasn't underlined (quality.md §8); it now is.
    - Tests: E-LAYOUT (`e2e/layout.spec.ts`, 10 tests) and a `useFadeWhenMore` test in F-UI.
  - **Review fixes, 6 December 2026:** the reviewer subagent's findings, all fixed:
    - **Sign-ups (important):** only the frontend kept strangers out; with sign-ups on in Supabase, anyone could sign up with the publishable key and get full access. The backend now asks Supabase Auth's `/auth/v1/settings` when it starts and refuses to start if sign-ups are on (R-AUTH-10); unreachable, it warns and starts. The live project already has sign-ups off (checked). The stand-in sign-in service answers `/auth/v1/settings` too.
    - **Keys:** `KeySet` no longer holds a lock that blocks every request while it fetches: a known key id answers at once, only unknown ones wait, and a failed or empty fetch keeps the old keys.
    - **401 race:** a 401 for a token that's no longer the session's no longer signs out the new session; the request is tried again with the current token (`retryRefused` in `frontend/src/api.ts`).
    - **Smaller:** `delete_activity` no longer writes an unused `users` row; R-AUTH-7 says a display name can be changed by its owner, so the email is what identifies them; `npm run seed` reads `.env` (`scripts/seed.mjs`), and R-RUN-4 says it leaves `users` alone and that a shell `DATABASE_URL` wins.
    - **Still open, need a deploy or a real sign-in:** Render's health check against the host check, and the live project's signing key being ES256 or RS256.
  - **Checks by hand still to do (need the real Supabase project and a network, so not done here):** `npm run check` with `.env` holding the real settings, with no `.env`, and with the network off; `npm run start:local` against Supabase (tables created, sample data loaded, a person added in Supabase's dashboard signs in, searches, adds a record that shows their name, changes the theme and signs out); and, on the first Render deploy, that the Python runtime has a recent enough Node for the build, and that Render's health check on `/api/config` is let through by the host check.

## Run, test and reset

| To | Run |
|---|---|
| Install | `npm install` and `uv sync` (needs Node, uv and Google Chrome) |
| Settings | Copy `.env.example` to `.env` and fill in `DATABASE_URL` (Supabase's Session pooler), `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`. Add teammates in Supabase's dashboard (Authentication > Users); a display name there is what the app shows. |
| Start | `npm run dev`, with `.env`, then open `http://localhost:5173`. A new database gets its tables and the sample data the first time. |
| Start offline | `npm run dev:local`: a local SQLite file and a stand-in for Supabase's sign-in, which prints two made-up teammates' email and password. No `.env` or internet needed. |
| Run as Render does | `npm run start:local`: builds the frontend, then runs the backend alone on `.env` at `http://localhost:8000`. |
| Deploy | Render, from `render.yaml`: enter `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` and `TZ` in its dashboard. |
| Check | `npm run check`: every check and test, as `AGENTS.md` describes. `npm run check:quick` skips the end-to-end tests; `npm run format` fixes formatting. |
| Test | `npm test`: the backend, frontend and end-to-end tests. The end-to-end tests start their own servers on other ports and their own database, so they need nothing else running and don't touch your data. `npm run test:perf` runs the speed tests at 10× the sample data. |
| Reset | `npm run seed` puts the sample data back. It deletes everything else in the database. On a Postgres database, which the whole team shares, it needs `--force` (`npm run seed -- --force`). It reads `.env` when there is one (`scripts/seed.mjs`), so `DATABASE_URL` there is honoured; with no `.env` it seeds the local SQLite file. |

With `DATABASE_URL` set, the data is in that Postgres database. Without it, it's in `backend/data/accountable.db`; set `ACCOUNTABLE_DB_PATH` to use another file.

## Next

- Dark mode: merged into main on 6 December 2026 without the Deploy review or `docs/IMPROVE.md` step.
- Multi-user: the checks by hand above, then the Deploy review and `docs/IMPROVE.md` before merging.
- Worth doing: a walkthrough by a person, which may find what a scripted one misses.
