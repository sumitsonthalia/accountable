This project will use the following high level technical stack:

1. Node.js 26, the current LTS (24 or later works) / TypeScript for the frontend, using React and Vite, in `frontend/`
2. Python 3.12 for the backend using uv, with FastAPI, in `backend/`, with `pyproject.toml` and `uv.lock` at the repo root

The frontend gets its data from the backend's JSON API. The backend keeps the data in Postgres on Supabase, using SQLAlchemy Core with no raw SQL (psycopg 3 as the driver), with Alembic migrations that run when it starts, and fills the database with the sample data when it's new. For development and the tests it uses a local SQLite file instead, when `DATABASE_URL` isn't set.

Sign-in is Supabase Auth, with an email and password. The browser calls Supabase Auth's REST API with the publishable key; the backend checks each request's access token itself, against Supabase's public signing keys, with PyJWT. `scripts/fake-auth.mjs` stands in for Supabase Auth in the end-to-end tests and `npm run dev:local`.

Prefer popular, well-supported libraries to custom code, such as for the data tables, the charts and the drag-and-drop pipeline. Don't hand-roll what a mature library does well.

It deploys to Render's free plan as one web service, described by `render.yaml`: FastAPI serves the built frontend and the API. The settings, `DATABASE_URL`, `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`, live in `.env` on your computer and in Render's dashboard, never in git.

Commands are npm scripts in a `package.json` at the repo root, with `frontend/` as an npm workspace, so they work the same on Mac, Linux and Windows:

- `npm run dev` starts the backend and the frontend together, with `.env`
- `npm run dev:local` does the same with no Supabase and no internet: a local SQLite file and the stand-in sign-in
- `npm run start:local` builds the frontend and runs the backend alone, the way Render does, with `.env`
- `npm test` runs all the tests and fails if any test fails
- `npm run seed` resets the database to the sample data
- GitHub Actions runs gitleaks and then `npm run check:quick` on every push, to any branch. It leaves out the end-to-end tests, which run only on your computer, in `npm run check`

`docs/STATUS.md` says how to run the app. `README.md` is the course's own guide, so leave it as it is.

Testing will cover:

1. Unit tests for the frontend, using Vitest
2. Unit tests for the backend, using pytest
3. End-to-end tests of the whole app in a browser, in `e2e/`, using Playwright Test (`@playwright/test`) with the installed Google Chrome. They start the app themselves, so `npm test` needs nothing else running.

The tests use databases of their own and the stand-in sign-in, so running them never changes your data, never reaches Supabase and needs no internet.
