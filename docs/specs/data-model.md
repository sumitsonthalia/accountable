# Spec: Data model

Part of the spec for Accountable. Read [`docs/spec.md`](../spec.md) first: it has the overview, the index of these area files and what's not included. Section numbers (§) and requirement IDs are the same across the whole spec, so a reference like §4 or R-RUN-7 may point to another area file; the index in `docs/spec.md` says which.

## 3. Data model

Postgres on Supabase, or a SQLite file for development and the tests (R-RUN-3), through SQLAlchemy Core with no raw SQL, so the same code runs on both. Every table but `users` has `id` (integer primary key), `created_at` and `updated_at` (UTC timestamps), and `created_by` and `updated_by` (nullable FK → users: who added it and who last changed it; empty for the sample data, which shows as System). Money is stored as whole US dollars (integer). Dates are ISO `YYYY-MM-DD`, and an activity's "when" is a local date and time without a time zone, in the team's time zone (the server's `TZ`).

**users**: `id` (text primary key: the Supabase user's id), `email` (text), `name` (text: the name by R-AUTH-7), `created_at`, `updated_at`. A row is written, or brought up to date from the access token, whenever the person adds or changes a record, since that records them in `created_by` or `updated_by`. Deleting doesn't write one. It's not where people sign in: that's Supabase Auth.

**organizations**: `name` (text, required), `website` (text), `industry` (text), `notes` (text).

**contacts**: `name` (required), `email`, `phone`, `job_title`, `organization_id` (nullable FK → organizations, `ON DELETE SET NULL`), `status` (`lead` | `qualified` | `customer`, required).

**deals**: `name` (required), `organization_id` (nullable FK, `SET NULL`), `contact_id` (nullable FK → contacts, `SET NULL`), `stage` (`new` | `qualified` | `proposal` | `negotiation` | `won` | `lost`), `value` (integer ≥ 0), `probability` (integer 0–100), `close_date` (date, nullable; expected while open, actual once Won or Lost), `position` (real; order within its stage column), `furthest_stage` (the furthest of New to Won it has reached, for the funnel).

**activities**: `kind` (`note` | `call` | `email` | `stage_change`), `contact_id` (nullable FK), `deal_id` (nullable FK), `description` (required), `occurred_at` (datetime), `follow_up_date` (date, nullable), `done` (boolean, default false), `from_stage` and `to_stage` (only for `stage_change`). At least one of `contact_id` and `deal_id` is set. Deleting a contact or deal handles activities in the API, inside one transaction, following R-DEL, rather than relying on cascades alone.

Indexes are on every foreign key except `created_by` and `updated_by`, `deals(stage, position)`, `activities(occurred_at)` and `activities(follow_up_date, done)`.

**Migrations.** The tables are created and changed by Alembic migrations in `backend/migrations/`, which the backend runs to the latest when it starts (R-RUN-3). The first is the baseline (the tables before sign-in); the second adds `users`, `created_by` and `updated_by`. A database that has the baseline's tables but no record of its migrations, such as a local file from before this change, is marked as being at the baseline and then upgraded, so it keeps its data.
