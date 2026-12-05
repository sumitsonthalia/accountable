# Status

## Done

- **Plan:** interviewed the user and updated `docs/intent.md` with their answers: deleting unlinks records rather than deleting them, each stage's usual probability, Won and Lost columns on the board, what closing a deal changes, which activities show in which timelines, required fields, the dashboard's time windows, the target user, a larger sample data set, speed and accessibility.

- **Design (spec):** wrote `docs/spec.md` with the requirements (numbered R-…), data model, business rules, API and visual design, following `docs/BRAND.md`. All eleven concerns at the top are answered. The app is online-only, so it loads its fonts from Google Fonts (`docs/intent.md` updated to match), and money shows as `$12,500` with no "USD".

- **Design (mockups):** made three mockups of the dashboard and pipeline in `docs/mockups/` (A Ledger, B Horizon, C Workbench), each with a screenshot of both screens. `docs/mockups/README.md` compares them.

- **Design (mockup D):** the user liked B's dashboard and C's pipeline, so `docs/mockups/d-final.html` combines them, with the funnel as a vertical pyramid.

- **Build (plan):** wrote `docs/plan.md` with the files that change, the order of work in nine phases (0 to 8, each a commit point), the risks with a fix for each, and the proof: backend and frontend unit tests, end-to-end tests and the walkthrough by hand. It treats mockup D as chosen, so D's top bar replaces the spec's sidebar. After review, the code layout was simplified to three folders (`backend/`, `frontend/`, `e2e/`) with flat files, and the pipeline board, the riskiest step, moved to straight after the API.

## Next

- Question the plan and revise it until another engineer could build from it alone.
- Phase 0 of the plan: record mockup D and the plan's choices in `docs/spec.md`.

The app hasn't been built yet, so there's nothing to run.
