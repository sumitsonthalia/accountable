# Spec: Running and data

Part of the spec for Accountable. Read [`docs/spec.md`](../spec.md) first: it has the overview, the index of these area files and what's not included. Section numbers (§) and requirement IDs are the same across the whole spec, so a reference like §4 or R-RUN-7 may point to another area file; the index in `docs/spec.md` says which.

Each requirement has an ID so plans and tests can refer to it.

### 2.1 Running and data

- **R-RUN-1** `npm run dev` starts the backend and the frontend together on Mac, Linux and Windows. It prints the address to open (`http://localhost:5173`). The backend listens on `http://127.0.0.1:8000`, and Vite proxies `/api` to it.
- **R-RUN-2** The app needs an internet connection: it loads its fonts from Google Fonts. Everything else (scripts, styles, icons and images) comes with the app. If the fonts can't load, the page still works, using the system's sans-serif font.
- **R-RUN-3** Data is kept in a SQLite file, `backend/data/accountable.db`, which git ignores. The `ACCOUNTABLE_DB_PATH` environment variable points the backend at another file. If the file is missing when the backend starts, the backend creates it and fills it with the sample data.
- **R-RUN-4** `npm run seed` empties every table and loads the sample data again, in one transaction. It doesn't delete the database file, because Windows won't delete a file the running backend has open, so it works even while the app is running. The app shows the new data on its next load.
- **R-RUN-5** Every change is saved to the database before the screen confirms it. It's still there after a refresh and after a restart.
- **R-RUN-6** `npm test` runs the backend (pytest), frontend (Vitest) and end-to-end (Playwright) tests in that order, stops at the first suite that fails, and exits non-zero. The end-to-end tests start their own servers (ports 8100 and 5180) and seed their own database file before they start, so running them never changes the user's data. The app has no test-only endpoints. `npm run test:perf` runs the speed tests at 10× the sample data, on ports 8101 and 5181.
- **R-RUN-7** The backend accepts only requests addressed to `localhost` or `127.0.0.1`, so a web page that rebinds its domain to this computer can't read or change the data.
