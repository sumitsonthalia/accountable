# Spec: API

Part of the spec for Accountable. Read [`docs/spec.md`](../spec.md) first: it has the overview, the index of these area files and what's not included. Section numbers (§) and requirement IDs are the same across the whole spec, so a reference like §4 or R-RUN-7 may point to another area file; the index in `docs/spec.md` says which.

## 5. API

JSON over HTTP under `/api`, answered only for the hosts in R-RUN-7. Every route except `GET /api/config` needs a valid Supabase access token in an `Authorization: Bearer` header, and answers 401 with `WWW-Authenticate: Bearer` for a missing, malformed, expired or wrongly signed token (R-AUTH-4). The person making a change is taken from the token. FastAPI validates every request with Pydantic models and returns 422 with a per-field message on bad input, and 404 for a missing record.

Each organization, contact and deal that a route returns on its own (GET, POST, PUT and move), and every activity (timelines, follow-ups and recent activity), carries `created_by` and `updated_by`: `{id, name, email}` for the person, or `null` (shown as System). The lists (`GET /api/organizations`, `/api/contacts`, `/api/deals` and the pipeline) leave them out, so they stay small.

| Method and path | What it does |
|---|---|
| `GET /api/config` | Signed out too: `{supabase_url, supabase_publishable_key}`, the two public values the sign-in screen needs |
| `GET /api/search?q=` | `{organizations: [{id, name, industry}], contacts: [{id, name, organization_name}], deals: [{id, name, organization_name, stage}]}`: up to 8 of each whose name contains `q`, ignoring case, those starting with it first, then by name. `q` is trimmed and cut to 100 characters; an empty one gives empty lists |
| `GET /api/meta` | Stages, their order, colours and usual probabilities; activity types; contact statuses; and `today`, which the frontend uses for every date rule (§4) |
| `GET/POST /api/organizations`, `GET/PUT/DELETE /api/organizations/{id}` | List (with contact and open-deal counts and open value), create, read (with its contacts and deals), update, delete |
| `GET /api/organizations/{id}/delete-impact` | Counts for the delete dialog |
| `GET/POST /api/contacts`, `GET/PUT/DELETE /api/contacts/{id}` | As above; the list includes the organization name |
| `GET /api/contacts/{id}/delete-impact` | Counts for the delete dialog |
| `GET /api/contacts/{id}/timeline?limit=&offset=` | The contact's activities, newest first |
| `GET/POST /api/deals`, `GET/PUT/DELETE /api/deals/{id}` | As above; the list includes the organization and contact names, and `is_late` |
| `GET /api/deals/{id}/delete-impact` | Counts for the delete dialog |
| `GET /api/deals/{id}/timeline?limit=&offset=` | The deal's activities, newest first |
| `POST /api/deals/{id}/move` | Body `{stage, before_id, after_id}`; changes stage and position by the rules above; returns the deal |
| `GET /api/pipeline` | Open deals, and Won and Lost deals closed in the last 30 days, ordered by position, with the column and board totals |
| `POST /api/activities`, `PUT/DELETE /api/activities/{id}` | Create, update, delete; `stage_change` entries can't be created, edited or deleted here (409) |
| `PATCH /api/activities/{id}/done` | Mark a follow-up done or not done |
| `GET /api/dashboard` | Headline figures, the monthly series, the funnel, follow-ups and recent activity, all in one response |

Lists return every row, and the tables search, sort and page in the browser. At 10× the sample data that's about 2,500 deals in roughly 1 MB of JSON, which loads and sorts in well under a second. There is no server-side paging; the speed tests (§8) check this at 10× the sample data.
