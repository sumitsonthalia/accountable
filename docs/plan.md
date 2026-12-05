# Plan: building the Accountable MVP

This plan turns `docs/intent.md` and `docs/spec.md` into an order of work that someone can build from. Requirement IDs (R-…) refer to the spec. The look follows `docs/BRAND.md`, the spec's §6 and the chosen mockup, `docs/mockups/d-final.html`. Where they disagree, the intent wins, then the mockup for layout, then the spec. Phase 0 brings the spec in line with the mockup, so after Phase 0 the spec is the single source again.

**Keep it simple.** The code lives in three folders: `backend/`, `frontend/` and `e2e/` (the tech stack puts the end-to-end tests there). Inside each, files are flat, with no sub-folders for code and no layers of routers, services and models. A file is split only when it does a different job, not to follow a pattern. No code is written for a future that isn't in the intent.

Each phase ends at a **commit point**. At a commit point, `npm test` passes and the app still starts with `npm run dev`.

## 1. Files that change

Nothing exists yet except `docs/`, so almost every file is new. Paths are relative to the repo root.

### Docs

| File | Change |
|---|---|
| `docs/spec.md` | Phase 0: record mockup D and the choices under "Choices this plan makes" (Risks). This replaces the sidebar with D's top bar (R-SHELL-1, §6.5), adds the top bar's quick-find and "New deal" button, and changes the dashboard layout (§6.6) and the funnel (R-DASH-4) to match D |
| `docs/STATUS.md` | How to run, test and reset the app, and what's done, phase by phase |
| `docs/plan.md` | This file |
| `README.md` | **Not changed.** It's the course's guide |

### Root

| File | What it is |
|---|---|
| `package.json` | npm workspaces (`frontend`). Scripts: `dev`, `seed`, `test`, `test:backend`, `test:frontend`, `test:e2e`, `test:perf`. Dev dependencies: `concurrently`, `@playwright/test`, `@axe-core/playwright` |
| `package-lock.json` | Lock file |
| `pyproject.toml`, `uv.lock`, `.python-version` | Python 3.12. Dependencies: `fastapi`, `uvicorn`, `sqlalchemy` 2, `pydantic` 2, `faker` (pinned exactly, so the sample data never changes). Dev: `pytest`, `httpx` |
| `.gitignore` | Add `e2e/.data/` (the test databases) and `e2e/screenshots/` |

### Backend (`backend/`): four code files

| File | What it holds |
|---|---|
| `backend/db.py` | Settings (`ACCOUNTABLE_DB_PATH`, `ACCOUNTABLE_TODAY`), `today()` and `now()`, the engine with `PRAGMA foreign_keys=ON` on every connection, the table definitions with constraints and indexes (spec §3), and `create_if_missing()` |
| `backend/logic.py` | Everything the app does with the data, as plain functions that take a connection: the business rules (spec §4), list, read, create and update for each record, `change_stage()`, `position_for()`, `delete_impact()` and `delete()`, timelines, the pipeline and the dashboard queries |
| `backend/app.py` | The FastAPI app: Pydantic request models with their validation, every route in spec §5 as a short function calling `logic.py`, the 404, 409 and 422 handlers, and seeding on startup when the database is new |
| `backend/seed.py` | The sample data generator and its command line: `python -m backend.seed [--scale N] [--db PATH]` |
| `backend/__init__.py`, `backend/data/.gitkeep` | Package marker. The data folder, whose database file git ignores |
| `backend/tests/conftest.py`, `test_logic.py`, `test_api.py`, `test_seed.py` | The backend tests (Proof) |

### Frontend (`frontend/`): flat `src/`, one file per screen

| File | What it holds |
|---|---|
| `frontend/package.json` | React 19, TypeScript, Vite, React Router, TanStack Query, TanStack Table, `@dnd-kit/core` and `@dnd-kit/sortable`, Recharts 3, React Hook Form, Zod, `@hookform/resolvers`, `radix-ui`, `cmdk`, `lucide-react`. Dev: Vitest, jsdom, Testing Library |
| `frontend/vite.config.ts`, `tsconfig.json` | Port from `PORT` (default 5173); `/api` proxied to `ACCOUNTABLE_API_URL` (default `http://127.0.0.1:8000`); Vitest settings |
| `frontend/index.html` | Loads the three Google Fonts with `display=swap` (R-RUN-2) |
| `frontend/src/main.tsx` | Query client, routes (R-SHELL-2), the top bar from mockup D with quick-find and "New deal", the not-found and server-down screens |
| `frontend/src/api.ts` | The `fetch` wrapper, response types, and the TanStack Query hooks with their query keys |
| `frontend/src/lib.ts` | Pure helpers: formatting money and dates, stage rules, `applyMove()` and `boardTotals()` for the pipeline, and the Zod schemas for the forms |
| `frontend/src/ui.tsx` | Shared pieces: `DataTable`, `FilterChips`, `SidePanel`, `ConfirmDelete`, `Toasts`, badges, skeletons, empty states, the form fields, `Timeline` |
| `frontend/src/forms.tsx` | The organization, contact, deal and activity forms |
| `frontend/src/Organizations.tsx`, `Contacts.tsx`, `Deals.tsx` | Each section's table page and record page. `Deals.tsx` holds the stage control |
| `frontend/src/Pipeline.tsx` | The board |
| `frontend/src/Dashboard.tsx` | The dashboard |
| `frontend/src/styles.css` | Tokens (spec §6.2), type, layout and every screen's styles |
| `frontend/src/test-setup.ts`, `lib.test.ts`, `ui.test.tsx`, `forms.test.tsx` | The frontend tests (Proof) |

### End-to-end (`e2e/`)

| File | What it is |
|---|---|
| `e2e/playwright.config.ts` | The installed Chrome (`channel: 'chrome'`), 1600×1000, one worker. Project `main`: backend on 8100 and Vite on 5180, using `e2e/.data/e2e.db`. Project `perf`: backend on 8101 and Vite on 5181, using `e2e/.data/perf.db` at 10×. Each backend's `webServer` command seeds its database and then starts it, joined with `&&`, which works in `sh` and `cmd`. Both set `ACCOUNTABLE_TODAY` to the day the run started |
| `e2e/fixtures.ts` | Fails a test on any console error, warning or page error; stubs the Google Fonts requests; `dragCard()`; `apiCreate()` |
| `e2e/smoke.spec.ts`, `records.spec.ts`, `pipeline.spec.ts`, `dashboard.spec.ts`, `accessibility.spec.ts`, `perf.spec.ts`, `screenshots.spec.ts` | The end-to-end tests (Proof) |

## 2. Order of work

The backend comes first, because every screen depends on it and it's quick to test. The pipeline board, the riskiest piece, comes straight after the API, before any other screen, so a problem with it is found while it's still cheap to change course.

### Phase 0: Reconcile the documents

1. Update `docs/spec.md` to record mockup D and why the user chose it, and the choices in Risks.
2. Update `docs/STATUS.md`.

**Commit point:** "Build: spec matches mockup D".

### Phase 1: Skeleton and the one command

1. Root `package.json`, `pyproject.toml`, `uv.lock`, `.python-version`.
2. `backend/app.py` with `GET /api/meta` only, and `backend/db.py`.
3. `frontend/` from the Vite React TypeScript template, trimmed to `main.tsx`, `styles.css` and `index.html`: the top bar and five routes that each show their title.
4. `npm run dev`: `concurrently -k -n api,web "uv run uvicorn backend.app:app --host 127.0.0.1 --port 8000 --reload --reload-dir backend" "npm run dev -w frontend"`. It prints `http://localhost:5173`.
5. `npm test`: `npm run test:backend && npm run test:frontend && npm run test:e2e`, so it stops at the first failure.
6. One test of each kind, so the chain works from the start.

**Commit point:** "Build: skeleton, dev and test commands".

### Phase 2: Data, rules and sample data

1. The tables, constraints and indexes in `db.py`, with `today()` and `now()`. When `ACCOUNTABLE_TODAY` is set, `today()` returns it and `now()` returns that date with the current time.
2. The business rules in `logic.py`: stages, usual probabilities, open, late, expected revenue, `furthest_stage`, positions.
3. `seed.py`: organizations, contacts, then deals, each built by walking a stage history (writing `stage_change` entries, moving `furthest_stage`, setting close dates for Won and Lost), then notes, calls, emails and follow-ups, to the targets in spec §7. `--scale N` multiplies every count. Reseeding deletes every row and inserts the new ones in one transaction, so it works while the app is running.
4. `npm run seed` is `uv run python -m backend.seed`. A missing database is seeded on startup by the same function.

**Commit point:** "Build: data, rules and sample data".

### Phase 3: The API

In this order, with tests as each part is written:

1. Organizations, contacts and deals: list, create, read, update, with validation and 404s.
2. `change_stage()` and `position_for()`, then `POST /api/deals/{id}/move`. `PUT /api/deals/{id}` uses the same `change_stage()`.
3. Activities, timelines, `PATCH …/done`, and the 409 for `stage_change` entries.
4. Delete impact and delete.
5. `GET /api/pipeline` and `GET /api/dashboard`.
6. The speed test against a 10× database (B-SPEED).

**Commit point:** "Build: API".

### Phase 4: Pipeline board, the riskiest step first

1. `api.ts` and `lib.ts` with `applyMove()` and `boardTotals()` and their unit tests.
2. `Pipeline.tsx` built to the approach in risk 1: one `DndContext`, a `SortableContext` per column, a `DragOverlay`, memoized cards and `content-visibility: auto` on cards.
3. `dragCard()` in `e2e/fixtures.ts`, and the drag timing test in `perf.spec.ts`, run against the 10× database **before going further**. If it's over 100 ms, apply the fallback in risk 1 now and run it again. Don't start Phase 5 until it passes.
4. The rest of the board: column headers with count, value, expected revenue and the value bar; the summary; cards as in mockup D; Won and Lost for the last 30 days with "See all in Deals"; the toast on Won or Lost; columns that scroll; the board that scrolls sideways (R-PIPE-1 to 7, 9, 10).
5. The optimistic move as described in risk 3.
6. End-to-end tests E-PIPE, except "+ Add deal", which needs the deal form from Phase 5.

**Commit point:** "Build: pipeline board".

### Phase 5: Tables, forms and deleting

1. `ui.tsx`: `DataTable`, `FilterChips`, `SidePanel`, `ConfirmDelete`, `Toasts`, the form fields.
2. `forms.tsx`: the four forms (R-FORM).
3. The three table pages (R-TBL), with deleting from a row (R-DEL).
4. "+ Add deal" in each pipeline column (R-PIPE-8), and "New deal" and quick-find in the top bar.
5. End-to-end tests E-RECORDS (tables, forms, deleting) and the rest of E-PIPE.

**Commit point:** "Build: tables, forms and deleting".

### Phase 6: Record pages, timeline and activities

1. The organization, contact and deal pages (R-REC-1 to 3), and the stage control, which uses the same move call as the board.
2. `Timeline` and "Log activity" (R-REC-4, 5).
3. End-to-end tests E-RECORDS (record pages, timeline).

**Commit point:** "Build: record pages and timeline".

### Phase 7: Dashboard

1. "Sales at a glance" with the date in serif; the hero panel with the four figures beside the revenue line chart and its dashed forecast; the funnel as a vertical pyramid with Recharts' `FunnelChart`; the won and lost bars; follow-ups; recent activity (R-DASH-1 to 6), as in mockup D.
2. Tooltips, legends and hidden data tables (R-DASH-8), and skeletons while loading.
3. End-to-end tests E-DASH.

**Commit point:** "Build: dashboard".

### Phase 8: Quality and the walkthrough

1. Accessibility tests (E-A11Y) and every fix they call for.
2. The whole speed suite at 10× (E-PERF) and every fix it calls for.
3. `npm test` from a clean clone, with nothing else running.
4. Screenshots (E-SHOTS) compared with `docs/mockups/d-final-*.png` by eye, and the differences fixed.
5. The walkthrough by hand (Proof), recorded in `docs/STATUS.md` with how to run, test and reset.

**Commit point:** "Build: the MVP".

## 3. Risks

### Choices this plan makes

These fill gaps in the spec or settle conflicts with mockup D. Phase 0 writes them into the spec.

1. **Navigation is mockup D's top bar, not a sidebar.** The tab order stays Dashboard, Pipeline, Deals, Contacts, Organizations. The sidebar's "date of the last reset" is left out.
2. **The top bar's search is a quick-find over names** of organizations, contacts and deals, using the lists already loaded, and opens the record. It doesn't search activities.
3. **The top bar's "New deal" button** opens the deal form from any page, at stage New.
4. **The dashboard follows D:** "Sales at a glance" with the date in serif, and the four figures in the hero panel beside the revenue chart.
5. **Columns scroll; they don't show "23 more"** as the mockup does, so every card can be reached and dropped beside.
6. **The value bar under each column header** shows that column's share of the open value. Won and Lost have none.
7. **Stage-change entries belong to the deal only,** as spec §4 says. They show on the deal's timeline and in recent activity, not on the contact's.
8. **Changing the stage to Won or Lost in the edit form** sets the close date to today, unless the user changed the close date in the same save.
9. **"Today" comes from the backend.** `GET /api/meta` returns `today`, and the frontend uses it for everything date-based (late, overdue, "Yesterday", the last 30 days). The browser's clock is never used for business rules.
10. **No test-only endpoints in the app.** The test servers seed their own database before they start.
11. **No server-side paging,** as spec §5 says. B-SPEED and E-PERF check it at 10×.

### What could go wrong, and the fix

| # | Risk | The fix | Proved by |
|---|---|---|---|
| 1 | **Dragging lags at 10× data.** About 1,500 open deals, so a column can hold 400 or more cards | **Built in, not bolted on:** each card is `React.memo` with stable props, so a drop re-renders only the cards that moved and the column headers; the dragged card is drawn once in a `DragOverlay`, so the columns don't re-render as the pointer moves; cards have `content-visibility: auto` with a fixed `contain-intrinsic-size`, so the browser skips laying out and painting the ones off screen while dnd-kit can still measure them. **Checked first:** Phase 4 times a drop at 10× before building the rest. **The fallback, decided now:** if a drop is still over 100 ms, columns render only their visible cards with TanStack Virtual. Each `SortableContext` keeps the full list of ids, and dnd-kit's auto-scroll scrolls the column while dragging, so a card can still be dropped anywhere | E-PERF drag timing, in Phase 4 |
| 2 | **A dropped card doesn't stay where it was dropped** | The browser sends the ids of the cards just above and below the drop (`before_id`, `after_id`), never a position number. The backend reads those two cards' stored positions and puts the card halfway between them, or 1 above the first or 1 below the last. If either id is no longer in that stage, it answers 409 and the board reloads. Within a stage, everything sorts by `(position, id)`, so ties can't reorder. Won and Lost positions are among every deal in that stage, including the hidden older ones, which is fine because the neighbours are given by id | B-LOGIC positions, B-API move, E-PIPE top, middle and bottom drops with a refresh |
| 3 | **The board and the database disagree** after quick drags or a failed save | Moves use TanStack Query's mutation `scope` (`{ id: 'move' }`), so they're sent one at a time in the order they were made. Each move applies `applyMove()` to the cached board at once. On a failure, the board goes back to the snapshot taken before that move, an error toast shows, and the board is reloaded from the server, which is always right. When the last move settles, the pipeline, deals and dashboard are reloaded | F-LIB `applyMove`, E-PIPE failed save (forced with `page.route`) and two quick drags |
| 4 | **Dates go wrong:** "today", month edges, the year end, a test that runs over midnight | One source of "today": the backend's `today()` (choice 9). Backend tests fix it to awkward days: the 1st of a month, the 31st, 1 January, and a day in a 28-day February. The end-to-end servers run with `ACCOUNTABLE_TODAY` fixed for the whole run, so midnight can't change the answer partway through. Dates are stored as ISO text, so text order is date order | B-LOGIC dates, B-API dashboard on those days |
| 5 | **Deleting removes or orphans the wrong records.** SQLite ignores foreign keys unless asked | `PRAGMA foreign_keys=ON` is set on every connection in one connect hook. Each delete handles activities explicitly, in one transaction, following R-DEL-2 to 4 | B-LOGIC checks the pragma is on; B-API deletes |
| 6 | **The delete dialog's counts don't match what the delete does** | `delete_impact()` and `delete()` use the same query for each linked set. The dialog shows the counts the delete will act on | B-API compares the counts with the rows that changed |
| 7 | **`npm run dev` or `npm test` fails on Windows** | Every script uses only `node`, `npx` and `uv`, with `concurrently` instead of `&`. Environment variables are set by Playwright's `webServer.env` and read in Vite's config and `db.py`, never in a shell. Paths use `pathlib`. Reseeding deletes rows rather than the file. **What's left:** this plan is built on macOS and can't be run on Windows here. The Day 4 CI workflow should add a Windows runner to close this | Phase 1 review of every script; a Windows run when one is available |
| 8 | **Console errors from fonts or charts** | In end-to-end tests, the fixture answers Google Fonts requests with empty CSS, so the tests don't need the internet and can't fail on a font. E-SHOTS lets the real fonts through, because the look depends on them. Recharts 3, with fixed chart heights so it never renders at zero size | The console fixture on every test |
| 9 | **Drag tests are flaky** | `dragCard()` moves the real mouse: down on the card, several steps past dnd-kit's 5px start distance, a pause over the target, then up. It waits for the `/move` response before asserting, and asserts against the API as well as the screen | E-PIPE, run three times in a row in Phase 4 |
| 10 | **Speed is measured wrongly** | Timing comes from the page, not from Playwright: Chrome's Event Timing API (`PerformanceObserver` of type `event`) reports how long a `pointerup` or keystroke took to reach the next paint, with no code added to the app. Page loads use `performance.getEntriesByType('navigation')` and the time until the first row or card shows | E-PERF |
| 11 | **The sample data misses a target**, such as a month with no deals won | Each deal is generated by walking its history, so its stage changes and dates agree. Seed tests check every target in spec §7. Faker is pinned, so the data is the same for everyone | B-SEED |
| 12 | **Dashboard figures are wrong or slow at 10×** | Each figure is one SQL aggregate using the indexes. Tests compare each figure with the same sum worked out in Python over the rows | B-API dashboard; B-SPEED |
| 13 | **A hand-set probability is lost, or kept when it shouldn't be** | Both the move and the edit go through `change_stage()`. It sets the usual probability, unless the edit form sent a probability, which it keeps (spec §4) | B-LOGIC stage change |
| 14 | **Keyboard or screen-reader gaps** in the board, the funnel, the stage control or the searchable lists | Radix for the dialog, side panel, select, checkbox, toast and tooltip; cmdk for the searchable lists; real buttons for the stage control and card links. Every screen checked with axe and by keyboard alone | E-A11Y |
| 15 | **Tests change the user's data, or depend on each other** | Backend tests use a new temporary file per test. End-to-end tests use `e2e/.data/`. Each end-to-end test makes its own records with a unique suffix, and works out expected totals from the API at its start. One worker | B-API checks the default database isn't touched; E tests run in any order (`--repeat-each 2` once in Phase 8) |
| 16 | **Big files get hard to read.** With few files, `logic.py` and the screen files will grow to several hundred lines | Each file is organized in the same order (types, helpers, then exported functions or components) with a short heading comment per section. If a file passes about 800 lines, split it by job, not by layer | Review at each commit point |

## 4. Proof

`npm test` runs every backend, frontend and end-to-end test except E-PERF, which is `npm run test:perf` because it seeds 10× data and takes longer. E-PERF's drag timing also runs in Phase 4. The intent's criterion 8 is the walkthrough by hand at the end.

### Backend unit tests (pytest, `backend/tests/`)

| ID | File | What it proves |
|---|---|---|
| B-LOGIC | `test_logic.py` | **Rules:** usual probabilities; open; late (open and before today: yes; due today: no; Won with a past date: no; no close date: no); expected revenue; "Moved from Proposal to Negotiation". **Positions:** top, middle, bottom, an empty column; renumbering when neighbours are closer than 1e-6 keeps the order; a new deal goes to the bottom. **Stage change:** new stage, usual probability and one entry; Won or Lost sets the close date to today; reopening keeps the close date and the deal is then late; `furthest_stage` only moves up and never for Lost; moving within a column writes no entry; an edit keeps the probability the user sent; choice 8. **Dates:** `today()` and the month buckets on the 1st, the 31st, 1 January and in February. **Database:** foreign keys on; constraints reject a bad stage, a negative value, a probability of 101 and an activity with neither contact nor deal |
| B-API | `test_api.py` | **Validation:** 422 with a per-field message for every required field, a bad email or website, a negative or fractional value and a probability out of range; `acme.com` saved as `https://acme.com`. **Records:** create, read, update and list for each, with their extra fields; 404 for a missing record; a hand-set probability kept on edit; closing a deal leaves the contact's status alone. **Move:** `before_id` and `after_id` give the right place; a stale neighbour gives 409. **Activities:** a deal's activity is linked to its main contact at the time, and stays with that contact if the deal's contact changes; timelines newest first with `limit` and `offset`; `done`; 409 for `stage_change`. **Deleting:** every case in R-DEL-2 to 4, with the impact counts matching the rows that changed. **Pipeline:** open deals, and Won and Lost closed in the last 30 days (counting today, not day 31); totals that leave out Won and Lost. **Dashboard,** on a small fixed data set with a fixed today: every headline figure, 12 monthly points across a year end, the 3-month forecast, won and lost by month, the funnel (a lost deal counts up to its furthest stage), follow-ups (overdue and the next 7 days, day 8 left out, soonest first), recent activity (10, newest first, stage changes included), and the figures changing after a deal is won or a follow-up added. **Persistence:** a record written by one app is read by a new app on the same file (R-RUN-5); a missing file is created and seeded (R-RUN-3); the default database is never touched |
| B-SEED | `test_seed.py` | Counts near 50, 200, 250 and 1,000; the status mix; every stage; won deals in each of the last 12 months; about 8 late deals; won and lost in the last 30 days; about 8 overdue and 12 upcoming follow-ups; stage-change entries that match each deal's stage and `furthest_stage`; the same seed gives the same records; `--scale 10` gives 10×; reseeding while another connection is open (R-RUN-4) |
| B-SPEED | `test_api.py` (marked `speed`) | At 10×, `/api/deals`, `/api/pipeline` and `/api/dashboard` each answer in under 300 ms |

### Frontend unit tests (Vitest, `frontend/src/`)

| ID | File | What it proves |
|---|---|---|
| F-LIB | `lib.test.ts` | Money (`$12,500`, `$0`), percentages, dates ("Today 10:42", "Yesterday, 16:30", "31 Jan"), "3 days overdue" and "1 day overdue", all from a given today; late and expected revenue (the same cases as B-LOGIC); `applyMove()` across columns and within one, with probability and close date; `boardTotals()` after a move, leaving out Won and Lost; restoring a snapshot; every form schema's required fields, messages and limits |
| F-UI | `ui.test.tsx` | `DataTable`: search across the right fields ignoring case, sorting both ways with the arrow and `aria-sort`, 50 per page with "Showing 1–50 of N", back to page 1 on a new search, the no-match message; `FilterChips`: counts, with search, kept in the URL; `SidePanel`: Esc and Cancel, "Discard changes?" only after typing; `ConfirmDelete`: the impact sentences and Cancel focused; `Timeline`: newest first, no Edit or Delete on stage changes, overdue marked, "Show more"; the server-down screen and Retry |
| F-FORMS | `forms.test.tsx` | The deal form fills in the probability on choosing a stage, and again on a new stage; the contact list puts the chosen organization's contacts first; Save with errors focuses the first bad field; a 422 message shows under its field; Done appears only with a follow-up date |

### End-to-end tests (Playwright with Chrome, `e2e/`)

Every test also fails on a console error or warning, through the fixture.

| ID | File | What it proves | Intent criterion |
|---|---|---|---|
| E-SMOKE | `smoke.spec.ts` | Opens on the dashboard with sample data; every tab opens its page with rows or cards; back, forward and refresh stay on the page; an unknown URL and a deleted record's URL show "Page not found"; quick-find opens a record; "New deal" opens the form | 1, 3 |
| E-RECORDS | `records.spec.ts` | For organizations, contacts (lead, qualified, customer) and deals: add, find by search, sort, edit and delete, and every change survives a refresh; a missing required field blocks Save and says why; bad email and website are refused; the status and stage filters with counts, kept after a refresh; late deals stand out; deleting shows the right counts, Cancel does nothing, and Delete leaves linked records in place; each record page shows its linked records; "Add contact" and "Add deal" on an organization set it; deleting from a record page goes back to the table; logging a note, call and email on a contact and a deal; a deal's activity on its main contact's timeline; newest first; edit and delete an activity; the stage control adds "Moved from … to …" | 2, 3, 5 |
| E-PIPE | `pipeline.spec.ts` | Dragging to another column changes stage and probability, and the deals table shows both; dragging to Won sets the close date to today and shows the toast; drops at the top, middle and bottom of a column, including within its own column, stay after a refresh; column and board figures change as soon as the card lands; a failed save puts the card back with an error; two quick drags both land; "+ Add deal" starts the deal at that stage at the bottom; late cards stand out; Won and Lost show only the last 30 days and link to the filtered table | 4 |
| E-DASH | `dashboard.spec.ts` | The figures match `/api/dashboard` and the deals list; the line, bar and funnel charts show 12 months; winning a deal by dragging changes "Won this month" and the charts; a new follow-up appears, and ticking it Done removes it; recent activity shows the latest 10, stage changes included; clicking the funnel opens the pipeline | 5, 6, 7 |
| E-A11Y | `accessibility.spec.ts` | axe finds no contrast, label or name problems on every screen, the side panel and the delete dialog; with the keyboard alone: add a deal, edit it, change its stage with the stage control, log an activity, delete it; focus stays inside dialogs and returns when they close; focus is visible | 7 |
| E-PERF | `perf.spec.ts` (project `perf`) | At 10×: the dashboard, deals table and pipeline show their content within 1 second of navigation; a search keystroke and a sort update the deals table within 100 ms; a card drop between two full columns updates the figures within 100 ms (risk 10's measurement) | 7 |
| E-SHOTS | `screenshots.spec.ts` | Saves the dashboard and pipeline at 1600px to `e2e/screenshots/`, with the real fonts, to compare with mockup D by eye | 7 |

### By hand (Phase 8)

These match the intent's criterion 8. Passing tests isn't enough on its own.

- From a clean clone: `npm install`, `uv sync`, `npm run dev`, open the address it prints, and land on the dashboard.
- As a salesperson would, in Chrome with DevTools open: add, search, sort, edit and delete in each table; filter contacts; open each record page; log activities and follow-ups; drag deals around the board, including to Won and Lost and back; tick follow-ups done; check the dashboard after each change.
- Check every screen by eye against the brand and mockup D, including empty states, skeletons, toasts, the side panel and the delete dialog.
- Stop and restart `npm run dev` and check every change is still there. Run `npm run seed`, refresh, and check the sample data is back.
- Check the console has no errors.
- Record the date and anything found in `docs/STATUS.md`.
