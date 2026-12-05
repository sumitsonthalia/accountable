# Spec: the Accountable MVP

This spec turns `docs/intent.md` into requirements and a design that someone can build from. Where this spec and the intent disagree, the intent wins, and the spec should be corrected. The stack is in `docs/TECH_STACK.md` and the look is in `docs/BRAND.md`.

## Concerns, answered

The user answered every concern on 5 December 2026. Each one records the decision, and the rest of the spec follows it.

1. **There's no brand skill yet.** The repo has `docs/BRAND.md` but no `brand` skill, *Decided:* this spec follows `docs/BRAND.md` directly. If someone makes the skill later, it should hold the same rules, and this spec won't need to change.
2. **Two brand pairings fail the contrast check.** White text on Cerulean `#118AB2` scores 3.96:1, and white text on Raspberry `#EF476F` scores 3.62:1. Small text needs 4.5:1 for the accessibility basics in the intent. *Decided:* white text goes on Cerulean or Raspberry only for large text (19px bold or 24px regular and up, which needs only 3:1). Small labels, such as badges, use a light tint of the colour with dark text in a darker shade of it (see Colour tokens). Sea Green, Marigold and Coral fail as text on white (1.6 to 2.4:1), as the brand already warns, so they get darker shades for text.
3. **The brand has five colours, but there are six stages.** The brand order for series is Sea Green, Marigold, Coral, Cerulean, Raspberry. Following it exactly would make New green, which reads as "won", and would use Raspberry, the alert colour, for a stage. *Decided:* the open stages go cool to warm as a deal moves forward (New Cerulean, Qualified Marigold, Proposal Coral, Negotiation Midnight). Won is Sea Green and Lost is a neutral slate. Raspberry is kept for late deals, overdue follow-ups and deleting. This differs from the brand's series order, and the user agreed to it.
4. **Fonts and the internet.** The brand says the fonts come from Google Fonts. *Decided:* Accountable is an online app, so it loads the three fonts from Google Fonts as the brand says. The intent's constraint is updated to match: the app still runs on the user's computer, but it needs an internet connection.
5. **The pipeline board at ten times the sample data.** At 10× there are about 1,500 open deals, so a column could hold hundreds of cards, and dragging may lag. *Decided:* columns scroll and render every card. An end-to-end check times a drag at 10× the data. If it's over budget, columns switch to rendering only the visible cards (virtual scrolling). That's a known risk for `docs/plan.md`.
6. **Stage-change entries aren't activities you logged.** The intent says activities can be edited and deleted. It also says a stage-change entry appears "by itself". *Decided:* stage-change entries are a fourth, automatic kind of timeline entry, shown in a quieter style. They can't be edited or deleted, but they go when their deal is deleted.
7. **What a deal activity belongs to.** An activity logged on a deal is linked to the deal and to the deal's main contact *at the time it's logged*. If the deal's main contact changes later, old activities stay with the old contact. When a deal is deleted, its activities that also have a contact stay in that contact's timeline, because they don't belong only to the deal.
8. **Reopening a closed deal.** The intent doesn't say what happens when a Won or Lost deal is dragged back to an open stage. *Decided:* the stage, probability and timeline entry work like any other move, and the close date stays as it is. The close date is then in the past, so the deal shows as late until someone edits the date. That's honest, and it prompts the user to set a new date.
9. **Sample dates move with today.** The sample data is generated relative to the day the database is created or reset, so the charts, late deals and overdue follow-ups always look current. The same seed always gives the same records, with only the dates shifting.
10. **What the funnel counts.** "How much value reaches each stage" needs to know how far each deal got, including deals that were later lost. A deal's current stage doesn't say this. *Decided:* each deal records the furthest stage it has reached (`furthest_stage`). The funnel covers open deals plus deals closed in the last 12 months, and a lost deal counts at every stage up to the furthest one it reached.
11. **"$" and "USD".** The brand says money is always shown with its currency. *Decided:* the `$` sign is the currency, since the MVP only uses US dollars. Amounts show as `$12,500`, and "USD" isn't written anywhere in the app.

## Mockup D and the plan's choices

The user compared three mockups (`docs/mockups/`) and chose **mockup D** (`docs/mockups/d-final.html`): B's dashboard and top bar, with the sales funnel drawn as a vertical pyramid, and C's pipeline under the same top bar. They liked B's dashboard for putting the money and the revenue chart together in one hero panel, and C's pipeline for its probability bars and the quieter Won and Lost columns. The sections below have been updated to match D. `docs/plan.md` then made these choices, which fill gaps in this spec or settle conflicts with D:

1. **Navigation is D's top bar, not a sidebar** (R-SHELL-1, §6.5). The tab order stays Dashboard, Pipeline, Deals, Contacts, Organizations. The sidebar's "date of the last reset" is left out.
2. **The top bar's search is a quick-find over names** of organizations, contacts and deals, using the lists already loaded, and opens the record (R-SHELL-5). It doesn't search activities.
3. **The top bar's "New deal" button** opens the deal form from any page, at stage New (R-SHELL-6).
4. **The dashboard follows D:** "Sales at a glance" with the date in serif, and the four figures in the hero panel beside the revenue chart (R-DASH-1, §6.6).
5. **Columns scroll; they don't show "23 more"** as the mockup does, so every card can be reached and dropped beside (R-PIPE-9).
6. **The value bar under each open column's header** shows that column's share of the open value. Won and Lost have none (R-PIPE-1).
7. **Stage-change entries belong to the deal only,** as §4 says. They show on the deal's timeline and in recent activity, not on the contact's.
8. **Changing the stage to Won or Lost in the edit form** sets the close date to today, unless the user changed the close date in the same save.
9. **"Today" comes from the backend.** `GET /api/meta` returns `today`, and the frontend uses it for everything date-based (late, overdue, "Yesterday", the last 30 days). The browser's clock is never used for business rules.
10. **No test-only endpoints in the app.** The test servers seed their own database before they start.
11. **No server-side paging,** as §5 says. The speed tests check it at 10× the sample data.

## 1. Overview

Accountable is a sales CRM for one person, on their own computer. It has five sections: Dashboard, Organizations, Contacts, Deals and Pipeline. It has four kinds of record: organizations, contacts, deals and activities. The user is a founder who sells, has 30 to 100 open deals, wants answers in seconds and isn't a CRM expert. So the app shows what matters first, uses short plain labels, and never makes the user hunt for the next action.

## 2. Requirements

Each requirement has an ID so the plan and the tests can refer to it.

### 2.1 Running and data

- **R-RUN-1** `npm run dev` starts the backend and the frontend together on Mac, Linux and Windows. It prints the address to open (`http://localhost:5173`). The backend listens on `http://127.0.0.1:8000`, and Vite proxies `/api` to it.
- **R-RUN-2** The app needs an internet connection: it loads its fonts from Google Fonts. Everything else (scripts, styles, icons and images) comes with the app. If the fonts can't load, the page still works, using the system's sans-serif font.
- **R-RUN-3** Data is kept in a SQLite file, `backend/data/accountable.db`, which git ignores. If the file is missing when the backend starts, the backend creates it and fills it with the sample data.
- **R-RUN-4** `npm run seed` empties every table and loads the sample data again, in one transaction. It doesn't delete the database file, because Windows won't delete a file the running backend has open, so it works even while the app is running. The app shows the new data on its next load.
- **R-RUN-5** Every change is saved to the database before the screen confirms it. It's still there after a refresh and after a restart.
- **R-RUN-6** The tests use a database file of their own, so running `npm test` never changes the user's data.

### 2.2 App shell

- **R-SHELL-1** A top bar, as in mockup D, runs across the top of every page. It has the Accountable wordmark on the left, then the five sections as tabs in this order: Dashboard, Pipeline, Deals, Contacts, Organizations. This puts them in order of daily use, which differs from the order in the intent. The current tab is filled. On the right are the quick-find box (R-SHELL-5) and the "New deal" button (R-SHELL-6).
- **R-SHELL-2** Each section has its own URL: `/`, `/pipeline`, `/deals`, `/deals/:id`, `/contacts`, `/contacts/:id`, `/organizations` and `/organizations/:id`. Back and forward in the browser work, and a refresh stays on the same page.
- **R-SHELL-3** Any unknown URL shows a plain "Page not found" page with a link to the dashboard. So does a record that doesn't exist, such as a deleted deal.
- **R-SHELL-4** After every save or delete, a short message confirms it in the bottom corner, such as "Deal saved", and fades after 4 seconds. If something fails, a message says what went wrong, stays until it's dismissed, and nothing on screen claims the change was saved.
- **R-SHELL-5** The quick-find box in the top bar finds organizations, contacts and deals by name as you type, using the lists already loaded, and opens the one chosen. Pressing `/` anywhere outside a field puts the cursor in it. It doesn't search activities.
- **R-SHELL-6** The "New deal" button in the top bar opens the deal form from any page, at stage New.

### 2.3 Tables (Organizations, Contacts, Deals)

- **R-TBL-1** Each table has a search box above it. Typing filters the rows as you type, and matches any part of the searched fields, ignoring case:
  - Organizations: name, industry, website.
  - Contacts: name, email, job title, organization name.
  - Deals: name, organization name, main contact name.
- **R-TBL-2** Clicking a column heading sorts by that column, ascending. Clicking again sorts descending. An arrow on the heading shows which column is sorted and in which direction. The default sort is name, ascending, for organizations and contacts, and close date, ascending, for deals.
- **R-TBL-3** Tables show 50 rows a page, with the page controls and "Showing 1–50 of 2,510" below the table. A new search or sort goes back to page 1.
- **R-TBL-4** Clicking a row's name opens the record's page.
- **R-TBL-5** Each row has Edit and Delete buttons at its right end. Edit opens the record's form in a side panel. Delete opens the delete confirmation (R-DEL).
- **R-TBL-6** A primary button above each table adds a record: "New organization", "New contact", "New deal". It opens an empty form in the side panel.
- **R-TBL-7** When nothing matches the search, the table says "No deals match "acme"" with a button to clear the search.
- **R-TBL-8** Columns:
  - Organizations: Name, Industry, Website (a link that opens in a new tab), Contacts (count), Open deals (count), Open value.
  - Contacts: Name, Status (badge), Organization (link), Job title, Email (mailto link), Phone.
  - Deals: Name, Stage (badge), Organization (link), Main contact (link), Value, Probability (%), Close date. A late deal's close date shows in Raspberry dark with a "Late" badge, and the row has a pale Raspberry tint.
- **R-TBL-9** The Contacts table has a status filter above it with four choices: All, Lead, Qualified, Customer. Each choice shows its count, such as "Lead 64". The filter combines with the search, and its choice shows in the URL (`/contacts?status=lead`) so it survives a refresh.
- **R-TBL-10** The Deals table has a stage filter in the same style: All, Open, Late, and each of the six stages, with counts (`/deals?stage=won`). It defaults to All. The pipeline's "See all in Deals" link (R-PIPE-7) uses it. The intent doesn't ask for this filter, but without it there's nowhere to see every Won or Lost deal at once.

### 2.4 Forms

- **R-FORM-1** Forms open in a panel that slides in from the right, over the page. The panel has a title ("New deal", "Edit deal"), the fields, and Save and Cancel buttons. Esc and Cancel close it without saving. If anything has been typed, closing asks "Discard changes?" first.
- **R-FORM-2** Fields:
  - Organization: Name\*, Website, Industry (a list with the option to type a new one), Notes (several lines).
  - Contact: Name\*, Email, Phone, Job title, Organization (a searchable list, optional), Status\* (Lead, Qualified, Customer; default Lead).
  - Deal: Name\*, Organization (searchable, optional), Main contact (searchable, optional; once an organization is chosen, it lists that organization's contacts first), Stage\* (default New, or the column it was added from), Value\*, Probability (%), Close date.
  - Activity: Type\* (Note, Call, Email), Description\*, When\* (date and time, default now), Follow-up date (optional), Done (shown only when there's a follow-up date).
  - Fields marked \* are required.
- **R-FORM-3** A deal's Probability fills in with the stage's usual probability when the stage is chosen. The user can change it before saving. Changing the stage later fills in the new stage's usual probability again.
- **R-FORM-4** Value must be a number of 0 or more, entered in whole dollars and shown as `$12,500`. Probability must be a whole number from 0 to 100.
- **R-FORM-5** Email must look like `name@domain.tld`. Website must look like a web address, and `acme.com` is saved as `https://acme.com`.
- **R-FORM-6** A field that fails shows a short message under it, such as "Enter a name" or "Enter an email like name@company.com". Save doesn't send the form until the errors are fixed, and focus moves to the first field with an error. The backend checks the same rules and rejects bad data with a 422 error, whose message the form shows.
- **R-FORM-7** Every field has a visible label. Required fields are marked, and the mark is announced to screen readers.

### 2.5 Record pages

- **R-REC-1 Organization page.** The header shows the name, industry, website and notes, with Edit and Delete buttons. Below are two panels: *Contacts* (name, status, job title, email) with an "Add contact" button that sets this organization in the form, and *Deals* (name, stage, value, close date, late badge) with an "Add deal" button that does the same. A small summary strip shows open deals, open value and value won.
- **R-REC-2 Contact page.** The header shows the name, status badge, job title, organization (link), email and phone, with Edit and Delete buttons. On the left is the *Timeline*. On the right are the contact's *Deals* (as on the organization page) and their *Open follow-ups*.
- **R-REC-3 Deal page.** The header shows the name, stage badge, value, probability, expected revenue, close date (with a late badge if late), organization (link) and main contact (link), with Edit and Delete buttons. A stage control shows the six stages in a row, with the current one filled. Clicking a stage moves the deal there, just like dragging its card. This is the keyboard way to change stage. Below is the *Timeline*.
- **R-REC-4 Timeline.** It shows the record's activities and stage changes, newest first by their "when". Each entry shows an icon and label for its type, the description, the date and time, and the other record it's linked to (on a contact's timeline, the deal; on a deal's timeline, the contact). An entry with a follow-up shows the follow-up date and a Done checkbox. An overdue follow-up shows in Raspberry dark. Note, call and email entries have Edit and Delete. Stage-change entries ("Moved from Proposal to Negotiation") look quieter and have neither. The timeline shows 20 entries, then a "Show more" button.
- **R-REC-5 Log an activity.** Above the timeline, a "Log activity" button opens the activity form. On a deal, the activity is linked to the deal and its main contact. On a contact, it's linked to the contact, and the form has an optional Deal list with that contact's deals.

### 2.6 Deleting

- **R-DEL-1** Delete always opens a confirmation dialog. Its title names the record ("Delete Acme Corp?"). It lists what will happen to linked records, with counts, and has a red "Delete" button and a "Cancel" button. Cancel has focus when the dialog opens.
- **R-DEL-2** Deleting an organization deletes only the organization. The dialog says, for example, "12 contacts and 5 deals will stay, with no organization."
- **R-DEL-3** Deleting a contact unlinks their deals and deletes the activities that belong only to them. The dialog says, for example, "3 deals will stay, with no main contact. 8 activities linked only to this contact will be deleted. 4 activities also linked to a deal will stay on the deal."
- **R-DEL-4** Deleting a deal deletes its stage-change entries and the activities linked only to it. Activities that also have a contact stay on that contact's timeline. The dialog gives the counts. The main contact is not touched.
- **R-DEL-5** Deleting an activity asks "Delete this activity?" with no linked records to mention.
- **R-DEL-6** After deleting from a record's page, the app goes to that section's table.

### 2.7 Pipeline board

- **R-PIPE-1** The board has six columns, left to right: New, Qualified, Proposal, Negotiation, Won, Lost. Each column header shows the stage name with its colour, the number of deals, the total value and the expected revenue. Under the name, each open column has a thin bar in its stage colour showing its share of the open value. Won and Lost are narrower, have no bar, and say "last 30 days" in place of the expected revenue.
- **R-PIPE-2** Above the board, a summary panel shows the number of open deals, their total value, their expected revenue and the number of late deals (in Raspberry). Won and Lost deals don't count towards these.
- **R-PIPE-3** Each open card shows the deal name, organization, value, a small probability bar in the stage colour with the percentage, and the close date, plus the main contact's initials. A late card has a Raspberry "Late" badge and its close date shows in Raspberry dark. Won and Lost cards are compact: name, value, organization and close date. Clicking a card opens the deal's page.
- **R-PIPE-4** A card can be dragged to any position in any column. A thin line shows where it will land. Dropping it there saves the stage and position, and it stays exactly where it was dropped after a refresh.
- **R-PIPE-5** Moving a card to a different column changes the deal's stage, sets its probability to the new stage's usual one, and adds a stage-change entry. Moving to Won or Lost also sets its close date to today, and a message confirms it, such as "Line 3 maintenance contract moved to Won · close date set to today". Moving a card within its own column changes only its position and adds no entry.
- **R-PIPE-6** The column and board figures update the moment the card drops, before the save finishes (optimistic update). If the save fails, the card goes back and an error message shows.
- **R-PIPE-7** Won and Lost list only deals whose close date is in the last 30 days, counting today. Their figures cover only the deals shown. Below their cards, a line says "Closed in the last 30 days · See all in Deals", linking to the deals table filtered to that stage.
- **R-PIPE-8** Each column has a "+ Add deal" button at its foot. It opens the deal form with that stage set, and the new card goes to the bottom of that column.
- **R-PIPE-9** Columns scroll on their own when they have more cards than fit, and every card is rendered, so any card can be reached and dropped beside (mockup D's "23 more" line is left out). The board scrolls sideways if the window is too narrow for six columns.
- **R-PIPE-10** The keyboard alternative to dragging is the stage control on the deal page (R-REC-3) and the Stage field in the edit form. Cards can be reached with Tab and opened with Enter.

### 2.8 Dashboard

- **R-DASH-1** The dashboard is the landing page. It's titled "Sales at a glance", with today's date under it in serif. A hero panel puts four headline figures, stacked on its left, beside the revenue chart (R-DASH-2):
  - **Open pipeline**: the total value of open deals, with their count and the number of late deals.
  - **Expected revenue**: the sum of value × probability over open deals.
  - **Won this month**: the value of deals won this calendar month, with their count, and last month's total under it for comparison. A percentage change would mislead early in the month, when this month is only a few days old.
  - **Win rate**: deals won ÷ (won + lost), counting deals closed in the last 12 months.
- **R-DASH-2 Revenue won (line chart).** Revenue won per month for the last 12 months, including this one, by close date. A second, dashed line shows the expected revenue of open deals by expected close month for the next 3 months, so the user sees what's coming.
- **R-DASH-3 Deals won and lost (bar chart).** For each of the last 12 months, the number of deals won (Sea Green) and lost (slate), side by side.
- **R-DASH-4 Sales funnel (pipeline visual).** A vertical pyramid with one layer per stage, New at the top and Won at the bottom, each as wide as the value that has *reached* that stage: the value of deals whose furthest stage is that stage or a later one (concern 10). It covers open deals and deals closed in the last 12 months. Each layer has the stage name and deal count on its left, and the value and the conversion from the stage before ("82% of previous", or "Every deal" for New) on its right. Clicking a layer opens the pipeline.
- **R-DASH-5 Follow-ups.** A list of every follow-up that isn't done and is overdue, then those due in the next 7 days, soonest first. Overdue ones are marked in Raspberry with how late they are ("3 days overdue"). Each shows the description, the contact or deal (link) and the date, and has a Done checkbox that removes it from the list right away. When there are none: "No follow-ups due this week."
- **R-DASH-6 Recent activity.** The latest 10 timeline entries across all records, stage changes included, newest first, each with a link to its record.
- **R-DASH-7** Every figure is worked out from the database each time the dashboard loads, so it matches the data. After a deal is won or a follow-up is added, going back to the dashboard shows the change.
- **R-DASH-8** Charts have a tooltip on hover with the exact figure, and a hidden table of the same data for screen readers. Colour is never the only way to tell series apart: each chart has a legend, and the funnel's bars are labelled.

## 3. Data model

SQLite through SQLAlchemy Core, with no raw SQL. Every table has `id` (integer primary key), `created_at` and `updated_at` (UTC timestamps). Money is stored as whole US dollars (integer). Dates are ISO `YYYY-MM-DD`, and an activity's "when" is a local date and time without a time zone, since there's one user on one computer.

**organizations**: `name` (text, required), `website` (text), `industry` (text), `notes` (text).

**contacts**: `name` (required), `email`, `phone`, `job_title`, `organization_id` (nullable FK → organizations, `ON DELETE SET NULL`), `status` (`lead` | `qualified` | `customer`, required).

**deals**: `name` (required), `organization_id` (nullable FK, `SET NULL`), `contact_id` (nullable FK → contacts, `SET NULL`), `stage` (`new` | `qualified` | `proposal` | `negotiation` | `won` | `lost`), `value` (integer ≥ 0), `probability` (integer 0–100), `close_date` (date, nullable; expected while open, actual once Won or Lost), `position` (real; order within its stage column), `furthest_stage` (the furthest of New to Won it has reached, for the funnel).

**activities**: `kind` (`note` | `call` | `email` | `stage_change`), `contact_id` (nullable FK), `deal_id` (nullable FK), `description` (required), `occurred_at` (datetime), `follow_up_date` (date, nullable), `done` (boolean, default false), `from_stage` and `to_stage` (only for `stage_change`). At least one of `contact_id` and `deal_id` is set. Deleting a contact or deal handles activities in the API, inside one transaction, following R-DEL, rather than relying on cascades alone.

Indexes are on every foreign key, `deals(stage, position)`, `activities(occurred_at)` and `activities(follow_up_date, done)`.

## 4. Business rules

- **Usual probabilities:** New 10, Qualified 25, Proposal 50, Negotiation 75, Won 100, Lost 0. They're defined once in the backend, and the frontend gets them from `GET /api/meta`.
- **Open and late:** a deal is open when its stage isn't Won or Lost. It's late when it's open and its close date is before today.
- **Expected revenue** of a deal is `value × probability / 100`, rounded to whole dollars only for display.
- **A change of stage**, from any screen, happens in one backend transaction. It sets the new stage, sets probability to the stage's usual one, writes a `stage_change` activity on the deal ("Moved from Proposal to Negotiation", occurred now), and, when the new stage is Won or Lost, sets `close_date` to today. When the new stage is past `furthest_stage` in the order New to Won, `furthest_stage` moves up to it. Moving to Lost, or back to an earlier stage, never lowers it. In the edit form, a probability the user typed for the new stage is kept, since they chose it with the stage in view (R-FORM-3).
- **A probability set by hand** with no change of stage is kept until the stage changes.
- **Positions:** a dropped card's position is halfway between its new neighbours'. At the top of a column it's the first card's minus 1, and at the bottom the last card's plus 1. If two neighbours get closer than 1e-6, the backend renumbers that column 1, 2, 3 and so on. A new deal goes to the bottom of its column.
- **Contact status** only changes when the user edits it.
- **Months** for the charts are calendar months in local time.

## 5. API

JSON over HTTP under `/api`. FastAPI validates every request with Pydantic models and returns 422 with a per-field message on bad input, and 404 for a missing record.

| Method and path | What it does |
|---|---|
| `GET /api/meta` | Stages, their order, colours and usual probabilities; activity types; contact statuses; and `today`, which the frontend uses for every date rule (choice 9) |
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

Lists return every row, and the tables search, sort and page in the browser. At 10× the sample data that's about 2,500 deals in roughly 1 MB of JSON, which loads and sorts in well under a second. If tests show otherwise, the lists move to server-side paging without changing the screens.

## 6. Design

### 6.1 Principles

- **Answer first.** Every screen leads with the figure or list the user came for. The dashboard opens with money, and a record page opens with what to do next.
- **Calm, with colour where it means something.** White panels on the pale page background. Colour marks stages, status and alerts, not decoration.
- **One way to do each thing,** in the same place on every screen. The primary action is top right, row actions at the right end of each row.
- **Plain words.** Short labels, sentence case, no jargon, no exclamation marks. Money always shows its currency as the `$` sign, such as `$12,500`.

### 6.2 Colour tokens

| Token | Value | Use |
|---|---|---|
| `--page` | `#F0F4F5` | Page background |
| `--panel` | `#FFFFFF` | Panels, cards, table, side panel |
| `--ink` | Midnight `#073B4C` | Body text, headings |
| `--ink-muted` | `#4E6872` (5.2:1 or better on white and on the page) | Secondary text, labels, axis text |
| `--line` | `#E1E8EA` | Table row dividers, chart grid lines |
| `--primary` | Sea Green `#06D6A0` | Primary button fill (Midnight text), Won, active nav marker |
| `--primary-ink` | `#057A5B` | Sea Green text and links on white |
| `--secondary` / `-ink` | Marigold `#FFC145` / `#8A5A00` | Qualified stage; fill / text |
| `--tertiary` / `-ink` | Coral `#F78C6B` / `#B4471F` | Proposal stage; fill / text |
| `--info` / `-ink` | Cerulean `#118AB2` / `#0B6A8A` | New stage, links, focus ring, the expected-revenue series |
| `--alert` / `-ink` | Raspberry `#EF476F` / `#C2234A` | Late, overdue, delete, form errors |
| `--neutral` / `-ink` | `#8FA3A9` / `#4E6872` | Lost stage, the "lost" bars; fill / text |
| Top bar | White panel; tabs on `--page`, current tab white on Midnight (12.6:1) | The top bar (§6.5) |

Every dark "-ink" shade passes 4.5:1 on white. Badges use a 15% tint of the fill colour with the matching "-ink" text, which passes 4.5:1 on its tint for every colour (lowest: Sea Green and Raspberry at 4.8:1). Gradients appear in one place only: a soft fade under the revenue line on the dashboard.

**Stage colours:** New Cerulean, Qualified Marigold, Proposal Coral, Negotiation Midnight, Won Sea Green, Lost slate. **Status colours:** Lead Cerulean, Qualified Marigold, Customer Sea Green.

### 6.3 Type

Fonts load from Google Fonts (concern 4), with `display=swap` so text shows at once in a fallback font.

- **Instrument Sans** for everything by default: body 14px/20px, table text 14px, labels 12px semibold, section titles 20px semibold, page titles 28px semibold.
- **JetBrains Mono** for every number that's compared or scanned: money, percentages, counts, dates in tables and cards. Numbers use tabular figures and are right-aligned in tables.
- **Instrument Serif** once per screen at most, as an accent: the dashboard's date under "Sales at a glance", in 22px italic.

### 6.4 Shape, space and depth

- An 8px spacing grid. Panels have 24px padding, and the page has a 32px margin.
- Panels, cards and the side panel are rounded (12px; cards 10px; buttons and inputs 8px; badges fully rounded) with **no outline**, per the brand. Depth comes from the white-on-pale contrast and one soft shadow (`0 1px 2px rgba(7,59,76,.06), 0 4px 12px rgba(7,59,76,.05)`), which grows a little on hover and while a card is dragged.
- No borders on one edge of a panel, and no rule across the top of the page (brand "Avoid").
- Focus is always visible: a 2px Cerulean ring with a 2px offset on every interactive element.
- Motion is short (150 ms) and is turned off when the system asks for reduced motion.

### 6.5 Layout

- Designed for 1280–1920px wide. The minimum supported width is 1024px.
- **Top bar** (mockup D): a white, rounded panel with a soft shadow, floating at the top of the page. On the left, the wordmark with a Midnight square holding a Sea Green "A". Then the tabs, on a pale `--page` track; the current tab is Midnight with white text. On the right, the quick-find box (pale, with a search icon and a `/` hint) and the "New deal" button (Sea Green, Midnight text).
- **Main area**: below the top bar, the page title and the primary action share the top row; the content sits below on the pale page.

### 6.6 Screens

**Dashboard** (mockup D). Row 1: "Sales at a glance" with today's date under it in serif. Row 2: the hero panel, with the four headline figures stacked in a 300px column on the left (label, the figure in JetBrains Mono, Open pipeline larger than the rest, and a small muted line under each) and the revenue line chart filling the rest, with its soft fade, the dashed forecast for the next 3 months on a pale band, and a legend. Row 3: the sales funnel pyramid (half) beside the won and lost bar chart (half). Row 4: follow-ups (half), with overdue ones on a pale Raspberry tint, beside recent activity (half). The funnel's layers use each stage's colour, with labels outside the layers in Midnight. Charts use Recharts, with thin grid lines in `--line`, no chart borders and muted axis text.

**Pipeline** (mockup D). Under the title, a white summary panel shows Open deals, Open value, Expected revenue and Late in mono, with the hint "Drag a card to change its stage. Totals update as soon as it lands." on the right. The six columns sit on faint lanes on the pale page: the four open ones share the width, and Won and Lost are 236px. Each header has a small coloured dot, the stage name and the count, the value bar (open columns), then the value and expected revenue in mono. Cards are white, rounded and shadowed. While dragging, the card lifts (larger shadow, 2° tilt) and a 2px Cerulean line marks where it will land. Won and Lost show compact cards and the "Closed in the last 30 days · See all in Deals" note. Each column ends with "+ Add deal".

**Tables.** One white panel holds the search box (left), the filter (Contacts only) and the table. Rows are 48px high with a light divider and a pale highlight on hover. Edit and Delete are icon buttons with text labels for screen readers and a tooltip; they're always visible, not only on hover, so they can be found by keyboard and touchpad alike.

**Record pages.** A header panel across the top with the main facts and the Edit and Delete buttons; then a two-column layout of about 60/40: the timeline on the left, and the linked records and follow-ups on the right. The deal page's stage control sits in the header as six joined segments in the stage colours, the current one filled and the others in a light tint.

**Side panel form.** 480px wide, white, sliding in from the right over a dimmed page. Fields stack in one column, with the Save button (Sea Green, Midnight text) and Cancel at the bottom, always in view.

**Delete dialog.** Centred, 440px, white and rounded. A Raspberry warning icon, the title, the list of consequences as short sentences, and the buttons: Cancel (focused) and Delete (Raspberry dark fill, white text, which passes 5.8:1).

**Empty and loading states.** Lists and charts show a pale shaped placeholder while loading (skeleton), never a spinner over the whole page. An empty list says what's missing and offers the action, such as "No contacts yet. Add a contact".

### 6.7 Libraries

These follow the tech stack's "prefer popular, well-supported libraries":

- React Router for the pages, and TanStack Query for fetching, caching and optimistic updates.
- TanStack Table for searching, sorting and paging the tables.
- dnd-kit for the pipeline's drag and drop, with its sortable preset (plus TanStack Virtual only if concern 5 calls for it).
- Recharts for the charts.
- React Hook Form with Zod for the forms.
- Radix UI primitives for the dialog, side panel, select, checkbox and tooltip, for their keyboard and screen-reader support.
- Lucide for icons.
- FastAPI, Pydantic and SQLAlchemy Core in the backend, and Faker, with a fixed seed, for the sample data.

## 7. Sample data

Generated by `npm run seed`, and when the database is new, with a fixed random seed and dates relative to today (concern 9).

- **About 50 organizations** across at least eight industries (software, manufacturing, healthcare, retail, finance, logistics, education, hospitality and so on), with plausible names, websites and a line of notes for about half.
- **About 200 contacts:** about 35% leads, 25% qualified and 40% customers. About 90% belong to an organization; a few leads don't yet.
- **About 250 deals:** about 90 open and spread over the four open stages, more in the early ones; about 110 won and 50 lost over the past 12 months, with some in every month. Values range from $2,000 to $150,000, with most between $5,000 and $40,000. Open deals close over the next 1 to 4 months, and about 8 are late. A few have a probability set by hand. About 6 deals were won and 3 lost in the last 30 days, so those columns aren't empty.
- **About 1,000 activities** spread over the last 12 months: notes, calls and emails, written as believable one-line summaries ("Call with Dana about the renewal terms"). Each closed or advanced deal has stage-change entries that match its history. About 60 have follow-ups: about 8 overdue, about 12 due in the next 7 days, the rest later or done.

A test helper can build 10× the sample data (`npm run seed -- --scale 10`) to check the speed targets.

## 8. Quality

- **Speed:** at 10× the sample data, every page shows its content within 1 second of navigation on a recent laptop. A search keystroke or a sort updates the table within 100 ms. A card drop updates the figures within 100 ms. The end-to-end tests check the dashboard, deals table and pipeline at 10× data.
- **Accessibility basics:** text contrast of at least 4.5:1 (3:1 for large text); a visible focus ring; labels on all fields; every action reachable and usable by keyboard except dragging (R-PIPE-10); dialogs and the side panel trap focus and return it when closed; icons that act as buttons have names for screen readers.
- **No console errors** or warnings in normal use.
- **Errors:** if the backend isn't reachable, the page says "Can't reach Accountable's server. Is `npm run dev` still running?" with a Retry button.

## 9. Not in the MVP

As in the intent: sign-in, user accounts or several users; dark mode or a phone layout; AI features; email, calendar or phone integrations; currencies other than USD; reports beyond the dashboard; tags or custom fields; changing the stages; importing or exporting data. Also not included: undo, bulk edit or delete, and saved filters.

## 10. Success criteria, mapped

| Intent criterion | Covered by |
|---|---|
| 1. One command, land on the dashboard with data | R-RUN-1 to 3, R-DASH-1, §7 |
| 2. Add, search, sort, edit and delete; persistence; delete asks; required fields; reset | R-TBL, R-FORM, R-DEL, R-RUN-4 and 5 |
| 3. Status filter; linked records on each page | R-TBL-9, R-REC-1 to 3 |
| 4. Drag changes stage, probability and close date; order persists; live totals; add in a column; late stands out | R-PIPE-1 to 8, §4 |
| 5. Timeline order; stage entries; deal activity on the contact; follow-ups on the dashboard | R-REC-4 and 5, R-DASH-5 |
| 6. Dashboard matches the data | R-DASH-7, §4 |
| 7. Look, brand, the three charts, accessibility, speed | §6, R-DASH-2 to 4, §8 |
| 8. Used end to end in a real browser, no console errors | §8; checked at the Test stage |
