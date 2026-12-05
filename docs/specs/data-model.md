# Spec: Data model

Part of the spec for Accountable. Read [`docs/spec.md`](../spec.md) first: it has the overview, the index of these area files and what's not included. Section numbers (§) and requirement IDs are the same across the whole spec, so a reference like §4 or R-RUN-7 may point to another area file; the index in `docs/spec.md` says which.

## 3. Data model

SQLite through SQLAlchemy Core, with no raw SQL. Every table has `id` (integer primary key), `created_at` and `updated_at` (UTC timestamps). Money is stored as whole US dollars (integer). Dates are ISO `YYYY-MM-DD`, and an activity's "when" is a local date and time without a time zone, since there's one user on one computer.

**organizations**: `name` (text, required), `website` (text), `industry` (text), `notes` (text).

**contacts**: `name` (required), `email`, `phone`, `job_title`, `organization_id` (nullable FK → organizations, `ON DELETE SET NULL`), `status` (`lead` | `qualified` | `customer`, required).

**deals**: `name` (required), `organization_id` (nullable FK, `SET NULL`), `contact_id` (nullable FK → contacts, `SET NULL`), `stage` (`new` | `qualified` | `proposal` | `negotiation` | `won` | `lost`), `value` (integer ≥ 0), `probability` (integer 0–100), `close_date` (date, nullable; expected while open, actual once Won or Lost), `position` (real; order within its stage column), `furthest_stage` (the furthest of New to Won it has reached, for the funnel).

**activities**: `kind` (`note` | `call` | `email` | `stage_change`), `contact_id` (nullable FK), `deal_id` (nullable FK), `description` (required), `occurred_at` (datetime), `follow_up_date` (date, nullable), `done` (boolean, default false), `from_stage` and `to_stage` (only for `stage_change`). At least one of `contact_id` and `deal_id` is set. Deleting a contact or deal handles activities in the API, inside one transaction, following R-DEL, rather than relying on cascades alone.

Indexes are on every foreign key, `deals(stage, position)`, `activities(occurred_at)` and `activities(follow_up_date, done)`.
