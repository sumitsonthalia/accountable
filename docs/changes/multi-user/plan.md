# Plan: sign-in, search and a user menu

This plan builds `intent.md` in this folder. The spec is updated first (Phase 0), so it describes the product as it will be once this change is merged; the code then follows the spec.

Decisions this plan makes, which the phases rely on:

- **The backend checks tokens itself.** Supabase signs each access token with its asymmetric signing key. The backend fetches the public keys from `SUPABASE_URL/auth/v1/.well-known/jwks.json`, keeps them in memory, fetches again when a token names a key it hasn't seen (key rotation), and checks the signature, expiry, issuer (`SUPABASE_URL/auth/v1`) and audience (`authenticated`) on every request. The user (id, email, display name) comes from the token's claims, never from the request body or a header of our own.
- **Tests never reach Supabase, through the same code path.** `scripts/fake-auth.mjs` is a small Node server (no packages) that answers the four Supabase Auth calls the app uses: sign in with a password, refresh, sign out and the public keys. It makes a fresh signing key each time it starts, and its users and passwords come from its environment, so no real password is ever used. The end-to-end tests, `npm run dev:local` and ui-check point `SUPABASE_URL` at it. The backend unit tests make their own key in memory and hand the backend its public key, with no network at all.
- **The browser talks to Supabase Auth's REST API directly** (`/auth/v1/token`, `/auth/v1/logout`) with the publishable key: about a hundred lines in `frontend/src/auth.ts`, so no new npm dependency. It gets the URL and key from `GET /api/config`, so the settings are read in one place, `.env` or Render, and the same build works anywhere.
- **`GET /api/config` is the one API route that answers signed out.** It returns only the two public values the sign-in screen needs. Every other `/api` route answers 401 without a valid token.
- **A `users` table keeps each person's latest email and name,** written from the token's claims inside every write. Records point at it with `created_by` and `updated_by`. The API returns them as `{id, name, email}`, or `null`, which the app shows as System.
- **The default theme stays Light,** as R-SHELL-8 says today. System is a third choice in the menu, not the default.
- **The database URL** comes from `DATABASE_URL`. With none, the backend uses the local SQLite file as today (`ACCOUNTABLE_DB_PATH`), which the tests and `npm run dev:local` use.

### New dependencies, and the case for each

| Dependency | Why it can't be avoided |
|---|---|
| `psycopg[binary]` (Python) | SQLAlchemy needs a driver to reach Postgres; psycopg 3 is the one SQLAlchemy recommends, and the binary build needs no compiler on Render. |
| `alembic` (Python) | The intent asks for migrations when the app starts. Adding columns to tables that already hold data (the local SQLite file, and Supabase in every later change) needs migrations, and SQLAlchemy Core has no way to add a column without raw SQL. Alembic is SQLAlchemy's own migration tool. |
| `PyJWT[crypto]` (Python) | Checking a token's signature (ES256, or RS256) by hand would be unsafe. PyJWT is the standard library for it, and `[crypto]` brings `cryptography` for the key types. |

No new npm packages: the browser's sign-in is plain `fetch`, the menu uses Radix's dropdown menu from the `radix-ui` package already installed, and the search box keeps cmdk.

## Files that change

The files are grouped into parts. Each file belongs to exactly one part, so each part can be built by a different agent without two of them editing the same file. Where one part uses another's code, the contract is stated here, so the parts can be built at the same time.

### Part A: Spec and docs

- `docs/spec.md`: the overview (a small team on the web, signing in), the index (the new area file), and §9 (sign-in and the web are no longer "not included"; roles, sign-up, password reset, other sign-in methods and moving local data are).
- `docs/specs/accounts.md` (new, §2.9, R-AUTH-…): signing in and out, the sign-in screen, who a person is (name rule, System), what happens when a session expires.
- `docs/specs/running.md`: R-RUN-1 (`npm run dev` reads `.env`; `npm run dev:local` runs offline with the fake sign-in), R-RUN-3 (Postgres through `DATABASE_URL`, SQLite when it's not set; migrations at start; a new database gets the sample data), R-RUN-4 (`npm run seed` refuses a Postgres database unless told `--force`), R-RUN-6 (the tests use SQLite and the fake sign-in, and need no internet), R-RUN-7 (allowed hosts: localhost, 127.0.0.1 and Render's own address), and a new R-RUN-8 (Render: one web service, `render.yaml`, `npm run start:local` runs it the same way).
- `docs/specs/shell.md`: R-SHELL-1 (the top bar's right side: search, "New deal", the initials menu), R-SHELL-5 (search in the backend), R-SHELL-7 and R-SHELL-8 (the theme in the menu: Light, Dark, System; System follows the device and changes with it), and a new R-SHELL-9 (the user menu).
- `docs/specs/record-pages.md`: R-REC-1 to R-REC-4 (each record's header and each timeline entry show who added it).
- `docs/specs/data-model.md`: §3 (Postgres or SQLite through SQLAlchemy Core; the `users` table; `created_by` and `updated_by` on the four tables; migrations).
- `docs/specs/api.md`: §5 (every route needs a token; 401; `GET /api/config`; `GET /api/search`; the `created_by` and `updated_by` fields; the allowed hosts).
- `docs/specs/design.md`: §6.5 and §6.6 (the sign-in screen, the search results, the initials button and its menu, the "Added by" line), §6.7 (the new libraries).
- `docs/specs/sample-data.md`: §7 (sample records have no `created_by`, so they show System).
- `docs/specs/quality.md`: §8 (the error when the sign-in service can't be reached; every unit test runs in under a second).
- `docs/TECH_STACK.md`: Postgres on Supabase, Supabase Auth, Alembic, Render.
- `README.md`: the settings in `.env`, adding people in Supabase's dashboard, `npm run dev:local`, deploying to Render.
- `docs/STATUS.md`: at the end of each phase.

### Part B: Backend data

- `backend/db.py`: `database_url()` (`DATABASE_URL`, with `postgres://` and `postgresql://` turned into `postgresql+psycopg://`, else `sqlite:///` the file); `make_engine(target: Path | str | None)` taking a path, as the tests pass today, or a URL; `pool_pre_ping` for Postgres; for SQLite, a `lower()` that uses Python's `str.lower`, so case-insensitive matching treats accented letters the same as Postgres does; the `users` table (`id` text primary key, the Supabase user id; `email`; `name`; timestamps); `created_by` and `updated_by` (nullable, FK → `users.id`) on organizations, contacts, deals and activities.
- `backend/migrations/` (new): `env.py` and `versions/0001_baseline.py` (the tables as they are today) and `versions/0002_people.py` (the `users` table and the new columns). The Alembic configuration is built in code, so there's no `alembic.ini`.
- `backend/migrate.py` (new): `migrate(engine) -> bool` runs the migrations up to the latest and returns True if the database was new. A database that has today's tables but no Alembic version (an existing local file) is first marked as being at the baseline, so it's upgraded, not recreated.
- `backend/logic.py`:
  - `upsert_user(conn, user)`, and a `user: dict | None` parameter on every function that writes (create, update, move, set done, delete), which sets `created_by` and `updated_by`. A change of stage writes its `stage_change` entry with the mover as `created_by`.
  - `created_by` and `updated_by` as `{id, name, email}` or `None` on each record's own GET and on every activity (timelines, dashboard recent activity and follow-ups). The lists stay as they are, so they don't get bigger.
  - `search(conn, q) -> {organizations, contacts, deals}`: the query is trimmed and capped at 100 characters; an empty query gives empty lists. Each list matches any part of the name, ignoring case (`lower(name) LIKE lower(q)` with `%` and `_` escaped), puts names that start with the query first and then sorts by name, and returns at most 8 items. Contacts carry their organization's name, and deals their organization's name and stage.
  - The won-and-lost-by-month query no longer uses SQLite's `strftime`: it reads the close dates and groups them by month in Python, so it works the same on both databases.
- `backend/seed.py`: after it loads the sample data, on Postgres, move each table's id sequence past the highest id it inserted (`setval` through SQLAlchemy `func`, not raw SQL). `main()` refuses a Postgres URL unless `--force` is given, and `--db` keeps working.
- `backend/tests/test_logic.py`: search, people and the portable months.
- `backend/tests/test_seed.py`: sample records have no `created_by`; the Postgres sequence step compiles as expected; the guard against a Postgres URL.
- `backend/tests/test_migrations.py` (new): migrations on an empty database give exactly the tables in `db.metadata`; an existing database at the baseline keeps its rows and gains the new columns.
- `pyproject.toml`, `uv.lock`: the three Python dependencies.

Contract for Part C: `db.make_engine`, `db.database_url`, `migrate.migrate`, `logic.upsert_user`, `logic.search`, the `user` parameter on the write functions, and the `{id, name, email} | None` shape.

### Part C: Backend web (auth, routes, serving the frontend)

- `backend/auth.py` (new): `Settings` (`supabase_url`, `supabase_publishable_key`, read from the environment); `KeySet` (fetches and keeps the public keys; takes a key list instead, for tests); `current_user(request) -> {id, email, name}` (name: `user_metadata.display_name`, else `full_name` or `name`, else the email); a 401 with `WWW-Authenticate: Bearer` for a missing, malformed, expired or wrongly signed token.
- `backend/app.py`:
  - `create_app(db_url=None, settings=None, keys=None)`. The lifespan runs `migrate.migrate`, seeds a new database, and refuses to start, with a plain message naming the missing setting, if `SUPABASE_URL` or `SUPABASE_PUBLISHABLE_KEY` is missing.
  - Every `/api` route except `GET /api/config` depends on `current_user`, and the write routes pass the user to `logic`.
  - `GET /api/config` and `GET /api/search?q=`.
  - Allowed hosts: localhost, 127.0.0.1 and `RENDER_EXTERNAL_HOSTNAME` when Render sets it.
  - When `frontend/dist` exists, the app serves its files, and `index.html` for any other path outside `/api`, so a refresh on `/deals/12` works.
- `backend/tests/conftest.py`: clears `DATABASE_URL`, `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` before the app is imported, so a developer's `.env` or shell can never send a test to Supabase. It makes one test signing key per session, the `client` fixture sends a valid token by default, and an `anonymous_client` fixture sends none.
- `backend/tests/test_api.py`: the existing tests, unchanged apart from running signed in; `created_by` and `updated_by` on each route that returns them; search.
- `backend/tests/test_auth.py` (new): token checks, the name rule, every route refusing signed out, `/api/config` answering signed out, the allowed hosts.
- `backend/tests/test_serve.py` (new): serving a built frontend from a temporary `dist` folder, with the `index.html` fallback, without letting `/api` paths fall through to it.

Contract for Parts D, E and F: `GET /api/config` → `{supabase_url, supabase_publishable_key}`; 401 for no or a bad token; `GET /api/search?q=` → `{organizations: [{id, name, industry}], contacts: [{id, name, organization_name}], deals: [{id, name, organization_name, stage}]}`; `created_by` and `updated_by` as above.

### Part D: Frontend sign-in and shell

- `frontend/src/auth.ts` (new):
  - `loadConfig()`; `signIn(email, password)` (`POST {url}/auth/v1/token?grant_type=password` with the `apikey` header); `signOut()` (`POST /auth/v1/logout`, then clears the session even if that fails).
  - The session (access token, refresh token, expiry, user) kept in localStorage under `accountable-session`, refreshed a minute before it expires and kept in step between tabs through the `storage` event.
  - `getAccessToken()`, `useSession()`, and `currentPerson()` (the signed-in person's id, email and name, using the name rule).
- `frontend/src/SignIn.tsx` (new): the sign-in screen with the wordmark, Email, Password and "Sign in". "Email or password is wrong" for a refused sign-in, and "Can't reach the sign-in service. Check your internet connection." when Supabase can't be reached. No sign-up or reset link.
- `frontend/src/api.ts`: sends `Authorization: Bearer` when there's a session; on a 401 it refreshes once and retries, then signs out. Adds the `Person` type and `created_by` and `updated_by` on `Organization`, `Contact`, `Deal` and `Activity`.
- `frontend/src/main.tsx`: signed out, every URL shows the sign-in screen, and after signing in the same URL opens. Signing out clears the query cache. The top bar loses `QuickFind` and `ThemeToggle` and places `<SearchBox />` (Part E) and `<UserMenu />` (Part G).
- `frontend/src/test-setup.ts`: a signed-in session by default, so the existing page tests keep working as they are.
- Tests: `auth.test.ts` and `SignIn.test.tsx` (new); `api.test.ts` and `main.test.tsx`.

### Part E: Frontend search

- `frontend/src/search.tsx` (new): `export function SearchBox()`. A cmdk box with filtering turned off (the backend does it). It asks `GET /api/search` through `api()` from `api.ts`, 150 ms after typing stops, with TanStack Query. Results are grouped as Organizations, Contacts and Deals, with each item's second line (industry; organization; organization and stage badge). It says "Searching…" and "No matches for "acme"", opens the chosen record, and `/` outside a field puts the cursor in it.
- `frontend/src/search.test.tsx` (new).

### Part F: Frontend "who added it"

- `frontend/src/people.ts` (new): `personLabel(person | null)` ("Dana Lee (dana@acme.com)"; the email once when the name is the email; "System" for null) and `initials(name)` ("DL"; from the email's first letter when there's no name).
- `frontend/src/Organizations.tsx`, `frontend/src/Contacts.tsx`, `frontend/src/Deals.tsx`: an "Added by" fact in each record's header.
- `frontend/src/ui.tsx`: each timeline entry shows "by …" after its date, stage changes included.
- Tests: `people.test.ts` (new); `Organizations.test.tsx`, `Contacts.test.tsx`, `Deals.test.tsx`, `ui.test.tsx`, `ui.more.test.tsx`.

### Part G: Frontend user menu, theme and look

- `frontend/src/menu.tsx` (new): `export function UserMenu()`. A round button with the person's initials (named "Account menu, Dana Lee"), opening a Radix dropdown menu with their name and email, a Theme group (Light, Dark, System, as radio items), and "Sign out". It uses `currentPerson()` and `signOut()` from `auth.ts`, and `initials()` from `people.ts`.
- `frontend/src/theme.ts`: the choice is `'light' | 'dark' | 'system'`, stored under the same key; a missing or unknown value is light. System applies the device's setting (`prefers-color-scheme`) and follows it when it changes, without a reload.
- `frontend/index.html`: the pre-paint script reads `system` too, so a reload never flashes the wrong mode.
- `frontend/src/styles.css`: every new style, with tokens only: the sign-in screen (`.signin`), the search results (`.search-…`), the initials button and menu (`.user-…`), and the "Added by" line (`.added-by`). Remove the toggle's styles. The class names above are the contract with Parts D, E and F.
- Tests: `menu.test.tsx` (new), `theme.test.ts`, `tokens.test.ts` (contrast for the new text pairs).

### Part H: End-to-end tests, local running and the harness

- `scripts/fake-auth.mjs` (new): the fake Supabase Auth described above. Its users come from `FAKE_AUTH_USERS`, one with a display name and one without.
- `e2e/playwright.config.ts`: starts the fake sign-in server too, gives the backend `SUPABASE_URL` (the fake server), `SUPABASE_PUBLISHABLE_KEY` (a dummy value) and `DATABASE_URL` (a SQLite URL), set explicitly so a developer's shell can't leak through, and makes a fresh test password for each run. It adds an `auth.setup.ts` project that signs in once and saves the browser's storage for the other tests.
- `e2e/auth.setup.ts`, `e2e/auth.spec.ts`, `e2e/search.spec.ts`, `e2e/menu.spec.ts`, `e2e/people.spec.ts` (new).
- `e2e/fixtures.ts`: signed-in pages by default, and a `signedOut` option.
- `e2e/theme.spec.ts`: the theme through the menu, System, and no flash.
- `e2e/smoke.spec.ts`, `e2e/accessibility.spec.ts`, `e2e/screenshots.spec.ts`, `e2e/records.spec.ts`, `e2e/pipeline.spec.ts`, `e2e/dashboard.spec.ts`, `e2e/perf.spec.ts`: wherever they use quick-find or the toggle, and accessibility checks for the sign-in screen and the open menu.
- `package.json`: `dev` (reads `.env` through `uv run --env-file`), `dev:local` (fake sign-in, local SQLite, no Supabase), `build`, and `start:local` (builds the frontend, then runs the backend alone the way Render does, on `.env`).
- `.env.example` (new): the three settings, empty.
- `.claude/agents/ui-check.md`: start from `npm run dev:local`, sign in as its fake user, and check the sign-in screen, search and the menu in both modes.

### Part I: Deploy

- `render.yaml` (new): one free web service on the Python runtime. Build: install uv, `uv sync --frozen`, `npm ci`, `npm run build`. Start: `uv run uvicorn backend.app:app --host 0.0.0.0 --port $PORT --proxy-headers`. Health check: `/api/config`. `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` and `TZ` are listed with `sync: false`, so they're entered in Render and never written in the file.

Unchanged: `.github/workflows/ci.yml` (it needs no secrets: the unit tests make their own keys), `frontend/package.json` and `package-lock.json` (no new npm packages), and `frontend/vite.config.ts` (its `/api` proxy already covers `/api/config` and `/api/search`).

## Order of work

Each phase ends with `npm run check` passing and `docs/STATUS.md` updated. Within a phase, the parts named can be built at the same time.

### Phase 0: the spec (Part A)

Update `docs/spec.md` and the area files as listed, keeping every existing section number and requirement ID, and add `docs/specs/accounts.md`. From here on, the spec describes the finished change.

### Phase 1: sign-in and the database (Parts B, C, D, F, H, I; G for styles only)

1. **The database (B).** `DATABASE_URL`, the Postgres driver, the migrations with the baseline and people steps, `users`, `created_by` and `updated_by`, the portable months, and the seed's sequences and guard. Check the existing local database upgrades in place, and the migrations test matches `db.metadata`.
2. **The backend's sign-in (C).** `auth.py`, every route behind it, `/api/config`, the allowed hosts and the startup check. Existing API tests run signed in.
3. **The fake sign-in and the end-to-end setup (H).** `scripts/fake-auth.mjs`, the Playwright config and setup project, `npm run dev:local`, `.env.example`.
4. **The browser's sign-in (D, with G's `.signin` styles).** `auth.ts`, the sign-in screen, the bearer token and 401 handling, the gate in `main.tsx`. Until Phase 3, sign-out is a plain button where the menu will go, so the end-to-end tests can sign out.
5. **Who added it (B, C, F).** The API fields, the "Added by" fact and the timeline's "by …".
6. **Serving and deploying (C, H, I).** FastAPI serves `frontend/dist`, `npm run start:local`, `render.yaml`. Check against the real Supabase project: create the tables, load the sample data, sign in as a person added in the dashboard, add a record, and see it show their name.

### Phase 2: search (Parts B, C, E, H; D and G to wire and style it)

1. `logic.search` and `GET /api/search`, with their tests.
2. `SearchBox` in `search.tsx`, its results styles, and `main.tsx` placing it where quick-find was; quick-find's code and cmdk-on-loaded-lists go.
3. `e2e/search.spec.ts`, and the old quick-find steps in the other specs.

### Phase 3: the user menu (Parts G, D, H, A)

1. `theme.ts` with System, and the pre-paint script in `index.html`.
2. `UserMenu` in `menu.tsx`, with its styles. `main.tsx` replaces the toggle and the temporary sign-out button with it.
3. `e2e/menu.spec.ts` and `e2e/theme.spec.ts`, the accessibility checks, and ui-check's instructions.
4. A final `npm run check`, with and without `.env`, then the same again with the network off. Run ui-check, and check `npm run start:local` against Supabase again.

## Risks

- **Supabase's token signing.** The backend checks tokens with the project's public keys, so the project must use Supabase's asymmetric JWT signing keys, not the legacy shared secret, which would need a fourth setting. Check the project before Phase 1. If it still uses the legacy secret, switch it to signing keys in the dashboard; don't add the secret.
- **Where the display name is.** The plan reads `user_metadata.display_name`, then `full_name` and `name`. Check which key Supabase's dashboard writes when a display name is set, with one real user, before Part F is finished.
- **Render can't reach Supabase's direct connection.** It uses IPv6 only, and Render's free plan uses IPv4. `DATABASE_URL` must be the Session pooler's address. With the Transaction pooler, psycopg's prepared statements fail, so don't use it, or turn them off.
- **Seeding Postgres with fixed ids.** The sample data sets ids, so without the sequence step the first record a person adds would collide with an existing id. The step is tested only as compiled SQL in CI. Phase 1 step 6 proves it on Supabase, by adding records after seeding.
- **Wiping the team's data.** `npm run seed` empties every table. Against Supabase that deletes everyone's work, so it refuses a Postgres URL without `--force`.
- **SQLite and Postgres behaving differently.** Known gaps: `strftime` (removed), `lower()` on accented letters (SQLite gets Python's lower), text lengths (Postgres enforces them; the API already checks them first), and two people moving cards in the same column at once (the last move wins, and positions are renumbered if they get too close). The unit tests run on SQLite only, so Phase 1 step 6 and Phase 3's last check exercise Postgres by hand.
- **"Today" on Render.** The server's clock is UTC, so "today" and "now" (late deals, overdue follow-ups, stage-change times) would be wrong near midnight for the team. `TZ` is a Render setting, entered with the others.
- **The free plan sleeps.** Render's free web service stops after 15 minutes without traffic, and the first request then takes up to a minute while it starts and runs the migrations. The page shows its normal loading state; it's documented in `README.md`, not hidden.
- **Node on Render's Python runtime.** The build needs `npm` for the frontend. If the Python runtime doesn't provide a recent enough Node, the fallback is a `Dockerfile` with both. Check it on the first deploy.
- **A test reaching Supabase by accident.** Settings can leak in from a developer's shell or `.env`. `conftest.py` clears them before the app is imported, Playwright sets them explicitly, and Phase 3 runs the checks with the network off to prove nothing reaches out.
- **The session in localStorage.** A script injected into the page could read the token. That's Supabase's own default, and the app renders no HTML from users. Refresh tokens rotate, so two tabs refreshing at once could sign one out. The tabs share the session through the `storage` event, and Supabase allows a short reuse window.
- **Unit tests under a second each.** Running migrations, making keys and starting the app are the slow steps. Keys are made once per session, migrations run only in `test_migrations.py`, and the other tests create tables directly. A guard in `conftest.py` and Vitest's `testTimeout` fails any unit test over 1 second on this computer, and is off when `CI` is set, since CI is slower.
- **The fake sign-in drifting from Supabase.** It answers only the four calls the app makes, with the response shapes from Supabase's documentation. The checks against the real project in Phase 1 step 6 and Phase 3 step 4 catch any difference.
- **The top bar at 1024px.** It already overflows (`docs/STATUS.md`). The initials button is narrower than the toggle it replaces, and the search box keeps quick-find's width, so this change doesn't make it worse. E-MENU checks the bar at 1024px.

## Proof

### Unit tests

Backend (pytest, SQLite, no network):

- **B-AUTH** (`test_auth.py`): a valid token gives the right user. A missing, malformed, expired, wrongly signed, wrong-issuer or wrong-audience token gets 401 with `WWW-Authenticate`. A user id in a request body is ignored. An unknown key id refetches the keys once. The name rule: display name, then full name or name, then email.
- **B-SIGNEDOUT** (`test_auth.py`): every route in `app.routes` under `/api` except `/api/config` answers 401 signed out. `/api/config` answers signed out with exactly the two public values.
- **B-HOSTS** (`test_auth.py`): localhost and 127.0.0.1 are allowed; another host is refused; Render's host is allowed only when `RENDER_EXTERNAL_HOSTNAME` names it.
- **B-STARTUP** (`test_auth.py`): the app refuses to start without `SUPABASE_URL` or the publishable key, naming the one that's missing.
- **B-PEOPLE** (`test_api.py`, `test_logic.py`): creating a record sets `created_by` and `updated_by` to the signed-in person, and updating one changes only `updated_by`, for all four kinds. A change of stage writes its entry as the mover. The `users` row takes the person's latest name and email. Records with no `created_by` return `null`.
- **B-SEARCH** (`test_logic.py`, `test_api.py`): finds an organization, a contact and a deal by part of a name in any case ("ACM", "acm", "cMe"). Accented names match the same way they would on Postgres. Names that start with the query come first. At most 8 of each come back. `%` and `_` are matched as characters, not wildcards. An empty or blank query gives empty lists. A 101-character query is cut to 100.
- **B-MONTHS** (`test_logic.py`): the dashboard's won and lost by month gives the same figures as before, without `strftime`.
- **B-MIGRATE** (`test_migrations.py`): migrations on an empty database give exactly `db.metadata`'s tables, columns and indexes. A database at the baseline with data keeps every row and gains the new columns. A database with today's tables and no Alembic version is marked as the baseline, then upgraded. Running the migrations twice changes nothing.
- **B-SEED** (`test_seed.py`): the existing targets, plus no `created_by` on sample records, the Postgres sequence statements for each table, and `main()` refusing a Postgres URL without `--force`.
- **B-SERVE** (`test_serve.py`): with a built frontend, `/` and `/deals/12` return `index.html`, assets return their files, and `/api/unknown` still answers 401, not `index.html`.
- **B-API**: every existing API test, run signed in, still passes.
- **B-ENV** (`conftest.py`): with `DATABASE_URL` and `SUPABASE_URL` set to unreachable addresses in the environment, the test session still runs entirely on its own SQLite files and in-memory keys.

Frontend (Vitest, jsdom):

- **F-AUTH** (`auth.test.ts`): sign-in sends the email, password and `apikey` to the configured URL and stores the session. A refused sign-in and an unreachable service give their two messages. The session is refreshed before expiry. Sign-out clears the session even when the logout call fails. A session written by another tab is picked up. The name rule for the signed-in person.
- **F-API** (`api.test.ts`): the bearer header is sent; a 401 refreshes once and retries; a second 401 signs out.
- **F-SIGNIN** (`SignIn.test.tsx`): labels, required fields, focus, the two error messages, and no sign-up or reset link.
- **F-SHELL** (`main.test.tsx`): signed out, every route shows the sign-in screen; after sign-in the same URL opens; signing out clears cached data. The top bar has search, "New deal" and the initials button, and no toggle.
- **F-SEARCH** (`search.test.tsx`): it asks the backend after typing stops, not on every key; it shows groups and second lines, "Searching…" and "No matches"; Enter or a click opens the record; `/` focuses it from outside a field but not from inside one.
- **F-PEOPLE** (`people.test.ts`, and the page and timeline tests): `personLabel` for a name, a name equal to the email, and null (System); `initials`; the "Added by" fact on each record page; "by …" on timeline entries, stage changes included.
- **F-MENU** (`menu.test.tsx`): the button shows the initials and is named with the person's name. The menu has the name, email, the three theme choices with the current one checked, and "Sign out". It works by keyboard.
- **F-THEME** (`theme.test.ts`): light, dark and system are stored and read back; a missing or unknown value is light; System follows `prefers-color-scheme` and its changes; the pre-paint script and `theme.ts` agree for every stored value.
- **F-TOKENS** (`tokens.test.ts`): the new styles use only tokens, and their text passes contrast in both modes.
- **F-SPEED**: no unit test, old or new, takes more than 1 second on this computer (pytest guard and Vitest `testTimeout`, off when `CI` is set).

### End-to-end tests

Playwright, with its own servers, a SQLite database and the fake sign-in; no internet and no Supabase:

- **E-AUTH** (`auth.spec.ts`): signed out, every page shows the sign-in screen, and the API answers 401 to a direct request. A wrong password shows the message. Signing in opens the page that was asked for. A reload stays signed in. Signing out from the menu returns to the sign-in screen, and Back doesn't show any data. An expired session is refreshed without the user noticing.
- **E-PEOPLE** (`people.spec.ts`): a record added by the user with a display name shows "Name (email)". One added by the user without a display name shows the email once. Sample records show System. A timeline entry, and a stage change made by dragging a card, show who made them.
- **E-SEARCH** (`search.spec.ts`): `/` focuses the box. Part of a name in mixed case finds an organization, a contact and a deal, each opening its page. A record added a moment ago is found, so the search is in the backend, not the loaded lists.
- **E-MENU** (`menu.spec.ts`): the initials button opens the menu by mouse and keyboard, with the name, email, theme choices and "Sign out". The top bar fits its contents at 1024px without overlap.
- **E-THEME** (`theme.spec.ts`): Light, Dark and System from the menu switch the whole app without a reload and keep typed form text. The choice survives a reload with no flash. System follows an emulated device setting and its change.
- **E-A11Y** (`accessibility.spec.ts`): axe finds no violations on the sign-in screen, with the search results open, or with the menu open, in light and dark mode.
- **E-SMOKE, E-RECORDS, E-PIPELINE, E-DASH, E-SHOTS**: the existing end-to-end tests, signed in, still pass.
- **E-PERF** (`npm run test:perf`): at 10× the sample data, signed in, the pages still meet §8, and a search answers within 300 ms of typing stopping.

### Checks by hand (success criteria 1 and 6)

- `npm run check` passes three times: with `.env` holding the real settings, with no `.env`, and with the network turned off.
- `npm run start:local`, against the real Supabase project, serves the built app on localhost, like Render does. It creates the tables on a new database and loads the sample data. A person added in Supabase's dashboard signs in, searches, adds a record that shows their name, changes the theme, and signs out.
- ui-check, run on `npm run dev:local`, reports no problems on the sign-in screen, search or the menu, in light or dark mode.
