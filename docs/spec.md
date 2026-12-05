# Spec: Accountable

This spec describes Accountable as it is today: what it does, how it behaves, and how it looks. It is the source of truth for the product. Code that does something this spec doesn't describe is either a bug or a gap in the spec. The stack is in `docs/TECH_STACK.md` and the brand is in `docs/BRAND.md`.

A change is described in its own folder, `docs/changes/<branch name>/`, by an `intent.md` and a `plan.md`. Before a change is built, this spec is updated to describe the product as it will be once the change is merged. After the merge, this spec alone says how the product works; the change's folder is a record of how it got there.

## 1. Overview

### The problem

A small business keeps track of its customers and sales in spreadsheets, inboxes and people's heads. Nobody can see at a glance which companies we deal with, who our contacts are, what's in the sales pipeline, what happened last with a customer or what needs doing next.

### The product

Accountable is a business management system: a sales CRM that will grow into a full Business OS, including ERP. Today it is a complete sales CRM for one person, running on their own computer: a private Salesforce that does the everyday CRM essentials really well, and feels sharp, modern and professional.

It has five sections: Dashboard, Pipeline, Deals, Contacts and Organizations. It has four kinds of record: organizations, contacts, deals and activities.

- **Organization:** a company we do business with. It has many contacts and many deals.
- **Contact:** a person we deal with, with a status of lead, qualified or customer. A lead is a contact with the lead status, so there's no separate list of leads.
- **Deal:** a potential sale, at one of six stages (New, Qualified, Proposal, Negotiation, Won, Lost), with a value in US dollars, a probability of close and a close date.
- **Activity:** a note, call or email logged on a contact or deal, optionally with a follow-up date. A deal's changes of stage are also recorded, automatically, as timeline entries.

### Who uses it

One salesperson, on their own computer, every day. Picture a founder who sells: the owner of a small business-to-business services company of 5 to 20 people, with 30 to 100 open deals at a time. Busy, wants answers in seconds, and not a CRM expert. So the app shows what matters first, uses short plain labels, and never makes the user hunt for the next action.

No other systems are involved. The app runs locally, in light mode or dark mode (light unless the user picks dark), designed for a laptop or desktop screen. It's an online app: it needs an internet connection to load the brand's fonts.

## 2. Requirements

Each requirement has an ID so plans and tests can refer to it.

### 2.1 Running and data

- **R-RUN-1** `npm run dev` starts the backend and the frontend together on Mac, Linux and Windows. It prints the address to open (`http://localhost:5173`). The backend listens on `http://127.0.0.1:8000`, and Vite proxies `/api` to it.
- **R-RUN-2** The app needs an internet connection: it loads its fonts from Google Fonts. Everything else (scripts, styles, icons and images) comes with the app. If the fonts can't load, the page still works, using the system's sans-serif font.
- **R-RUN-3** Data is kept in a SQLite file, `backend/data/accountable.db`, which git ignores. The `ACCOUNTABLE_DB_PATH` environment variable points the backend at another file. If the file is missing when the backend starts, the backend creates it and fills it with the sample data.
- **R-RUN-4** `npm run seed` empties every table and loads the sample data again, in one transaction. It doesn't delete the database file, because Windows won't delete a file the running backend has open, so it works even while the app is running. The app shows the new data on its next load.
- **R-RUN-5** Every change is saved to the database before the screen confirms it. It's still there after a refresh and after a restart.
- **R-RUN-6** `npm test` runs the backend (pytest), frontend (Vitest) and end-to-end (Playwright) tests in that order, stops at the first suite that fails, and exits non-zero. The end-to-end tests start their own servers (ports 8100 and 5180) and seed their own database file before they start, so running them never changes the user's data. The app has no test-only endpoints. `npm run test:perf` runs the speed tests at 10× the sample data, on ports 8101 and 5181.
- **R-RUN-7** The backend accepts only requests addressed to `localhost` or `127.0.0.1`, so a web page that rebinds its domain to this computer can't read or change the data.

### 2.2 App shell

- **R-SHELL-1** A top bar runs across the top of every page. It has the Accountable wordmark on the left, then the five sections as tabs in order of daily use: Dashboard, Pipeline, Deals, Contacts, Organizations. The current tab is filled. There is no sidebar. On the right are the quick-find box (R-SHELL-5), the dark mode toggle (R-SHELL-7) and the "New deal" button (R-SHELL-6).
- **R-SHELL-2** Each section has its own URL: `/`, `/pipeline`, `/deals`, `/deals/:id`, `/contacts`, `/contacts/:id`, `/organizations` and `/organizations/:id`. Back and forward in the browser work, and a refresh stays on the same page.
- **R-SHELL-3** Any unknown URL shows a plain "Page not found" page with a link to the dashboard. So does a record that doesn't exist, such as a deleted deal.
- **R-SHELL-4** After every save or delete, a short message confirms it in the bottom corner, such as "Deal saved", and fades after 4 seconds. If something fails, a message says what went wrong, stays until it's dismissed, and nothing on screen claims the change was saved.
- **R-SHELL-5** The quick-find box in the top bar finds organizations, contacts and deals by name as you type, using the lists already loaded, and opens the one chosen. Pressing `/` anywhere outside a field puts the cursor in it. It doesn't search activities.
- **R-SHELL-6** The "New deal" button in the top bar opens the deal form from any page, at stage New.
- **R-SHELL-7** The dark mode toggle is an icon button in the top bar, between the quick-find box and the "New deal" button. In light mode it shows a moon and is named "Switch to dark mode"; in dark mode it shows a sun and is named "Switch to light mode". The name is its screen-reader label and its tooltip. A click, or Enter or Space, switches the whole app at once, on every page, without a reload and without losing anything typed in an open form. It changes no data.
- **R-SHELL-8** Light mode is the default. The choice is kept in the browser (localStorage, key `accountable-theme`, value `light` or `dark`), so it survives a refresh, a restart and `npm run seed`. It's set before the page first draws, so a reload in dark mode never flashes light. A missing or unknown value means light, and if the browser won't store it, the toggle still works until the page is closed. The app doesn't follow the device's own dark mode setting.

### 2.3 Tables (Organizations, Contacts, Deals)

- **R-TBL-1** Each table has a search box above it. Typing filters the rows as you type, and matches any part of the searched fields, ignoring case:
  - Organizations: name, industry, website.
  - Contacts: name, email, job title, organization name.
  - Deals: name, organization name, main contact name.
- **R-TBL-2** Clicking a column heading sorts by that column, ascending. Clicking again sorts descending. An arrow on the heading shows which column is sorted and in which direction. The default sort is name, ascending, for organizations and contacts, and close date, ascending, for deals.
- **R-TBL-3** Tables show 50 rows a page, with the page controls and "Showing 1–50 of 2,510" below the table. A new search or sort goes back to page 1. If the current page loses all its rows (after a delete or a reload), the table shows the last page that has rows.
- **R-TBL-4** Clicking a row's name opens the record's page.
- **R-TBL-5** Each row has Edit and Delete buttons at its right end. Edit opens the record's form in a side panel. Delete opens the delete confirmation (R-DEL).
- **R-TBL-6** A primary button above each table adds a record: "New organization", "New contact", "New deal". It opens an empty form in the side panel.
- **R-TBL-7** When nothing matches the search, the table says "No deals match "acme"" with a button to clear the search. With a filter chosen, the line names the filter, as in "No qualified contacts match "acme"".
- **R-TBL-8** Columns:
  - Organizations: Name, Industry, Website (a link that opens in a new tab), Contacts (count), Open deals (count), Open value.
  - Contacts: Name, Status (badge), Organization (link), Job title, Email (mailto link), Phone.
  - Deals: Name, Stage (badge), Organization (link), Main contact (link), Value, Probability (%), Close date. A late deal's close date shows in Raspberry text (`--alert-ink`) with a "Late" badge, and the row has a pale Raspberry tint.
- **R-TBL-9** The Contacts table has a status filter above it with four choices: All, Lead, Qualified, Customer. Each choice shows its count, such as "Lead 64". The filter combines with the search, and its choice shows in the URL (`/contacts?status=lead`) so it survives a refresh.
- **R-TBL-10** The Deals table has a stage filter in the same style: All, Open, Late, and each of the six stages, with counts (`/deals?stage=won`). It defaults to All. The pipeline's "See all in Deals" link (R-PIPE-7) uses it, so every Won or Lost deal can be seen at once.

### 2.4 Forms

- **R-FORM-1** Forms open in a panel that slides in from the right, over the page. The panel has a title ("New deal", "Edit deal"), the fields, and Save and Cancel buttons. It opens with focus on its first field. Esc and Cancel close it without saving; a click outside the panel doesn't. Esc inside an open search list (such as Organization or Main contact) closes only the list. If anything has been typed, closing asks "Discard changes?" first.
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
- **R-REC-4 Timeline.** It shows the record's activities and stage changes, newest first by their "when". Each entry shows an icon and label for its type, the description, the date and time, and the other record it's linked to (on a contact's timeline, the deal; on a deal's timeline, the contact). An entry with a follow-up shows the follow-up date and a Done checkbox, which takes effect on screen at once and goes back if the save fails. An overdue follow-up shows in Raspberry text (`--alert-ink`). Note, call and email entries have Edit and Delete. Stage-change entries ("Moved from Proposal to Negotiation") look quieter and have neither. They belong to the deal only, so they show on the deal's timeline and in recent activity, not on the contact's timeline. The timeline shows 20 entries, then a "Show more" button.
- **R-REC-5 Log an activity.** Above the timeline, a "Log activity" button opens the activity form. On a deal, the activity is linked to the deal and its main contact. On a contact, it's linked to the contact, and the form has an optional Deal list with that contact's deals. Choosing "No deal" unlinks it. When editing, the list also shows the activity's own deal, even if that deal's main contact has since changed.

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
- **R-PIPE-3** Each open card shows the deal name, organization, value, a small probability bar in the stage colour with the percentage, and the close date, plus the main contact's initials. A late card has a Raspberry "Late" badge and its close date shows in Raspberry text (`--alert-ink`). Won and Lost cards are compact: name, value, organization and close date. Clicking a card opens the deal's page.
- **R-PIPE-4** A card can be dragged to any position in any column. A thin line shows where it will land. Dropping it there saves the stage and position, and it stays exactly where it was dropped after a refresh.
- **R-PIPE-5** Moving a card to a different column changes the deal's stage, sets its probability to the new stage's usual one, and adds a stage-change entry. Moving to Won or Lost also sets its close date to today, and a message confirms it, such as "Line 3 maintenance contract moved to Won · close date set to today". Moving a card within its own column changes only its position and adds no entry.
- **R-PIPE-6** The column and board figures update the moment the card drops, before the save finishes (optimistic update). If the save fails, an error message shows and the board reloads from the server, which puts the card back. Moves made one after another are saved in order.
- **R-PIPE-7** Won and Lost list only deals whose close date is in the last 30 days, counting today. Their figures cover only the deals shown. Below their cards, a line says "Closed in the last 30 days · See all in Deals", linking to the deals table filtered to that stage.
- **R-PIPE-8** Each column has a "+ Add deal" button at its foot. It opens the deal form with that stage set, and the new card goes to the bottom of that column.
- **R-PIPE-9** Columns scroll on their own when they have more cards than fit, and every card is rendered, so any card can be reached and dropped beside. There is no "N more" line and no virtual scrolling: a drop between two full columns at 10× the sample data updates the screen in about 30 ms. The board scrolls sideways if the window is too narrow for six columns.
- **R-PIPE-10** The keyboard alternative to dragging is the stage control on the deal page (R-REC-3) and the Stage field in the edit form. Cards can be reached with Tab and opened with Enter.

### 2.8 Dashboard

- **R-DASH-1** The dashboard is the landing page. It's titled "Sales at a glance", with today's date under it in serif. A hero panel puts four headline figures, stacked on its left, beside the revenue chart (R-DASH-2):
  - **Open pipeline**: the total value of open deals, with their count and the number of late deals.
  - **Expected revenue**: the sum of value × probability over open deals.
  - **Won this month**: the value of deals won this calendar month, with their count, and last month's total under it for comparison. A percentage change would mislead early in the month, when this month is only a few days old.
  - **Win rate**: deals won ÷ (won + lost), counting deals closed in the last 12 months.
- **R-DASH-2 Revenue won (line chart).** Revenue won per month for the last 12 months, including this one, by close date. A second, dashed line shows the expected revenue of open deals by expected close month for the next 3 months, so the user sees what's coming.
- **R-DASH-3 Deals won and lost (bar chart).** For each of the last 12 months, the number of deals won (Sea Green) and lost (slate), side by side.
- **R-DASH-4 Sales funnel (pipeline visual).** A vertical pyramid with one layer per stage, New at the top and Won at the bottom, each as wide as the value that has *reached* that stage: the value of deals whose furthest stage (`furthest_stage`, §3) is that stage or a later one. So a lost deal counts at every stage up to the furthest one it reached. It covers open deals and deals closed in the last 12 months. Each layer has the stage name and deal count on its left, and the value and the conversion from the stage before ("82% of previous", or "Every deal" for New) on its right. Clicking a layer opens the pipeline, and an "Open the pipeline" link under the funnel does the same from the keyboard.
- **R-DASH-5 Follow-ups.** A list of every follow-up that isn't done and is overdue, then those due in the next 7 days, soonest first. Overdue ones are marked in Raspberry with how late they are ("3 days overdue") as well as their date. Each shows the description, the contact or deal (link) and the date, and has a Done checkbox that removes it from the list right away. A long list scrolls inside its panel. When there are none: "No follow-ups due this week."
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
- **Today** comes from the backend: `GET /api/meta` returns `today`, and the frontend uses it for everything date-based (late, overdue, "Yesterday", the last 30 days). The browser's clock is never used for business rules.
- **Open and late:** a deal is open when its stage isn't Won or Lost. It's late when it's open and its close date is before today.
- **Expected revenue** of a deal is `value × probability / 100`, rounded to whole dollars only for display.
- **A change of stage**, from any screen, happens in one backend transaction. It sets the new stage, sets probability to the stage's usual one, writes a `stage_change` activity on the deal only ("Moved from Proposal to Negotiation", occurred now, to the minute, so it sorts in the same order as activities entered by hand), and, when the new stage is Won or Lost, sets `close_date` to today. When the new stage is past `furthest_stage` in the order New to Won, `furthest_stage` moves up to it. Moving to Lost, or back to an earlier stage, never lowers it. In the edit form, a probability the user typed for the new stage is kept, since they chose it with the stage in view (R-FORM-3), and a close date the user changed in the same save is kept rather than set to today.
- **Reopening a closed deal:** moving a Won or Lost deal back to an open stage works like any other move, and the close date stays as it is. It's then in the past, so the deal shows as late until someone edits the date, which prompts the user to set a new one.
- **Closing a deal** doesn't change its contact's status.
- **A probability set by hand** with no change of stage is kept until the stage changes.
- **Positions:** a dropped card's position is halfway between its new neighbours'. At the top of a column it's the first card's minus 1, and at the bottom the last card's plus 1. If two neighbours get closer than 1e-6, the backend renumbers that column 1, 2, 3 and so on. A new deal goes to the bottom of its column.
- **Contact status** only changes when the user edits it.
- **Stage-change entries** are an automatic kind of timeline entry. They can't be created, edited or deleted by the user, but they go when their deal is deleted.
- **What a deal's activity belongs to:** an activity logged on a deal is linked to the deal and to the deal's main contact *at the time it's logged*. If the main contact changes later, old activities stay with the old contact. When a deal is deleted, its activities that also have a contact stay on that contact's timeline.
- **Months** for the charts are calendar months in local time.

## 5. API

JSON over HTTP under `/api`, answered only for the hosts `localhost` and `127.0.0.1` (R-RUN-7). FastAPI validates every request with Pydantic models and returns 422 with a per-field message on bad input, and 404 for a missing record.

| Method and path | What it does |
|---|---|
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

## 6. Design

The visual reference for the dashboard, pipeline and top bar is `docs/mockups/d-final.html`. Where it and this section differ, this section describes the app.

### 6.1 Principles

- **Answer first.** Every screen leads with the figure or list the user came for. The dashboard opens with money, and a record page opens with what to do next.
- **Calm, with colour where it means something.** White panels on the pale page background in light mode; black panels on a deep Midnight page in dark mode. Colour marks stages, status and alerts, not decoration.
- **One way to do each thing,** in the same place on every screen. The primary action is top right, row actions at the right end of each row.
- **Plain words.** Short labels, sentence case, no jargon, no exclamation marks. Money always shows its currency as the `$` sign, such as `$12,500`.

### 6.2 Colour tokens

Every colour is a token, defined once in `frontend/src/styles.css`: the light values on `:root`, and the dark values on `:root[data-theme='dark']`, which the app sets on the `<html>` element in dark mode. Components, charts, dialogs and messages use only the tokens, never a colour of their own, so both modes come from this one table and there are no per-component dark overrides.

| Token | Light | Dark | Use |
|---|---|---|---|
| `--page` | `#F0F4F5` | `#04232E` | Page background |
| `--panel` | `#FFFFFF` | `#000000` | Panels, cards, table, side panel, dialogs, top bar |
| `--ink` | Midnight `#073B4C` | Sea Mist `#CDD8DB` | Body text, headings |
| `--ink-muted` | `#4E6872` | `#8FA3A9` | Secondary text, labels, axis text (5.2:1 or better on the panel and the page in both modes) |
| `--line` | `#E1E8EA` | `#1F3D47` | Table row dividers, chart grid lines |
| `--primary` | Sea Green `#06D6A0` | Sea Green `#06D6A0` | Primary button fill (Midnight text), Won, active nav marker |
| `--primary-ink` | `#057A5B` | `#06D6A0` | Sea Green text and links |
| `--secondary` / `-ink` | Marigold `#FFC145` / `#8A5A00` | `#FFC145` / `#FFC145` | Qualified stage; fill / text |
| `--tertiary` / `-ink` | Coral `#F78C6B` / `#B4471F` | `#F78C6B` / `#F78C6B` | Proposal stage; fill / text |
| `--info` / `-ink` | Cerulean `#118AB2` / `#0B6A8A` | `#118AB2` / `#4CB5D9` | New stage, links, the expected-revenue series |
| `--focus` | Cerulean `#118AB2` | `#4CB5D9` | The focus ring |
| `--alert` / `-ink` | Raspberry `#EF476F` / `#C2234A` | `#EF476F` / `#FF7A99` | Late, overdue, delete, form errors |
| `--neutral` / `-ink` | `#8FA3A9` / `#4E6872` | `#8FA3A9` / `#8FA3A9` | Lost stage, the "lost" bars; fill / text |
| `--negotiation` | Midnight `#073B4C` | Sea Mist `#CDD8DB` | Negotiation stage fill |
| `--inverse` / `-ink` | Midnight `#073B4C` / `#FFFFFF` | Sea Mist `#CDD8DB` / `#000000` | Current top-bar tab, messages (R-SHELL-4); fill / text (12.6:1 light, 14.4:1 dark) |
| `--danger-fill` | `#C2234A` | `#C2234A` | The Delete button, white text (5.8:1) |
| `--overlay` | Midnight at 32% | Black at 60% | The dimmed page behind the side panel and dialogs |

The table lists the main tokens. The tints and washes (badge tints, the pale Raspberry tint on late rows and overdue follow-ups, the pale Cerulean forecast band, hover and loading-placeholder shades) and the shadows are tokens too, worked out from the colours above for each mode: tints are 15% of the fill on white in light mode and 20% of the fill on black in dark mode.

**Contrast, in both modes.** Every "-ink" shade passes 4.5:1 on the panel and on the page. Badges use a tint of the fill colour with the matching "-ink" text, which passes 4.5:1 on its tint for every colour (lowest in light: Sea Green and Raspberry at 4.8:1; lowest in dark: Lost at 6.2:1). In light mode, Sea Green, Marigold and Coral are too light for text on white, so text uses their darker "-ink" shades; in dark mode the brand colours are bright enough on black to be their own text colour, and Cerulean and Raspberry use lighter "-ink" shades (8.9:1 and 8.5:1 on black). White text goes on Cerulean or Raspberry only for large text (19px bold or 24px regular and up), since it scores under 4.5:1 (3.96:1 and 3.62:1). Gradients appear in one place only: a soft fade under the revenue line on the dashboard.

**Stage colours:** New Cerulean, Qualified Marigold, Proposal Coral, Negotiation Midnight (Sea Mist in dark mode, where Midnight wouldn't show on black), Won Sea Green, Lost slate. The open stages go cool to warm as a deal moves forward; this departs from the brand's series order so that New doesn't read as "won" and Raspberry stays free for alerts (late, overdue, delete). **Status colours:** Lead Cerulean, Qualified Marigold, Customer Sea Green.

### 6.3 Type

Fonts load from Google Fonts (R-RUN-2), with `display=swap` so text shows at once in a fallback font.

- **Instrument Sans** for everything by default: body 14px/20px, table text 14px, labels 12px semibold, section titles 20px semibold, page titles 28px semibold.
- **JetBrains Mono** for every number that's compared or scanned: money, percentages, counts, dates in tables and cards. Numbers use tabular figures and are right-aligned in tables.
- **Instrument Serif** once per screen at most, as an accent: the dashboard's date under "Sales at a glance", in 22px italic.

### 6.4 Shape, space and depth

- An 8px spacing grid. Panels have 24px padding, and the page has a 32px margin.
- Panels, cards and the side panel are rounded (12px; cards 10px; buttons and inputs 8px; badges fully rounded) with **no outline**, per the brand. Depth comes from the panel-on-page contrast (white on pale in light mode, black on deep Midnight in dark mode) and one soft shadow (`0 1px 2px rgba(7,59,76,.06), 0 4px 12px rgba(7,59,76,.05)` in light mode, a deeper black shadow in dark mode), which grows a little on hover and while a card is dragged.
- No borders on one edge of a panel, and no rule across the top of the page (brand "Avoid").
- Focus is always visible: a 2px ring in `--focus` (Cerulean `#118AB2` in light mode, light Cerulean `#4CB5D9` in dark mode) with a 2px offset on every interactive element.
- Motion is short (150 ms) and is turned off when the system asks for reduced motion. Switching between light and dark is instant, with no colour transition.

### 6.5 Layout

- Designed for 1280–1920px wide. The minimum supported width is 1024px.
- **Top bar:** 62px tall, a rounded `--panel` with a soft shadow, floating at the top of the page. On the left, the wordmark with a Midnight square holding a Sea Green "A", the same in both modes. Then the tabs, on a `--page` track; the current tab is `--inverse` with `--inverse-ink` text (Midnight with white in light mode, Sea Mist with black in dark mode). On the right, the quick-find box (on `--page`, with a search icon and a `/` hint), the dark mode toggle (a quiet icon button, R-SHELL-7) and the "New deal" button (Sea Green, Midnight text).
- **Main area**: below the top bar, the page title and the primary action share the top row; the content sits below on the page.

### 6.6 Screens

**Dashboard.** Row 1: "Sales at a glance" with today's date under it in serif. Row 2: the hero panel, with the four headline figures stacked in a 300px column on the left (label, the figure in JetBrains Mono, Open pipeline larger than the rest, and a small muted line under each) and the revenue line chart (380px tall) filling the rest, with its soft fade, the dashed forecast for the next 3 months on a pale Cerulean band, and a legend. Row 3: the sales funnel pyramid (half) beside the won and lost bar chart (half). Row 4: follow-ups (half), with overdue ones on a pale Raspberry tint, beside recent activity (half). The funnel's layers use each stage's colour, with labels outside the layers in Midnight. Charts use Recharts, with thin grid lines in `--line`, no chart borders and muted axis text. Every chart colour (lines, bars, funnel layers, dots, grid, axis text, tooltip and hover shade) comes from the tokens, so the charts switch with the mode.

**Pipeline.** Under the title, a summary panel shows Open deals, Open value, Expected revenue and Late in mono, with the hint "Drag a card to change its stage. Totals update as soon as it lands." on the right. The six columns sit on faint lanes on the page: the four open ones share the width, and Won and Lost are 236px. Each header has a small coloured dot, the stage name and the count, the value bar (open columns), then the value and expected revenue in mono. Cards are `--panel`, rounded and shadowed. While dragging, the card lifts (larger shadow, 2° tilt) and a 2px Cerulean line marks where it will land. Won and Lost show compact cards and the "Closed in the last 30 days · See all in Deals" note. Each column ends with "+ Add deal".

**Tables.** One panel holds the search box (left), the filter (Contacts only) and the table. Rows are 48px high with a light divider and a pale highlight on hover. Edit and Delete are icon buttons with text labels for screen readers and a tooltip; they're always visible, not only on hover, so they can be found by keyboard and touchpad alike.

**Record pages.** A header panel across the top with the main facts and the Edit and Delete buttons; then a two-column layout of about 60/40: the timeline on the left, and the linked records and follow-ups on the right. The deal page's stage control sits in the header as six joined segments in the stage colours, the current one filled and the others in a light tint.

**Side panel form.** 480px wide, on `--panel`, sliding in from the right over the page dimmed by `--overlay`. Fields stack in one column, with the Save button (Sea Green, Midnight text) and Cancel at the bottom, always in view.

**Delete dialog.** Centred, 440px, on `--panel` and rounded, over the dimmed page. A Raspberry warning icon, the title, the list of consequences as short sentences, and the buttons: Cancel (focused) and Delete (Raspberry dark fill, white text, which passes 5.8:1).

**Messages.** The confirmations and errors of R-SHELL-4 sit on `--inverse` with `--inverse-ink` text, so they stand out from the panels in either mode.

**Empty and loading states.** Lists and charts show a pale shaped placeholder (a dim one in dark mode) while loading (skeleton), never a spinner over the whole page. An empty list says what's missing and offers the action, such as "No contacts yet. Add a contact".

### 6.7 Libraries

These follow the tech stack's "prefer popular, well-supported libraries":

- React Router for the pages, and TanStack Query for fetching, caching and optimistic updates.
- TanStack Table for searching, sorting and paging the tables.
- dnd-kit (`@dnd-kit/core`) for the pipeline's drag and drop. Each column is one draggable that a press on a card starts; where the card will land is worked out from the pointer and the cards' positions, and the lifted card and drop line move directly in the page with no React updates until the drop. Only the moved card redraws.
- cmdk for the top bar's quick-find.
- Recharts for the charts.
- React Hook Form with Zod for the forms.
- Radix UI primitives for the dialog, side panel, select, checkbox and tooltip, for their keyboard and screen-reader support.
- Lucide for icons.
- FastAPI, Pydantic and SQLAlchemy Core in the backend, and Faker, with a fixed seed, for the sample data.

## 7. Sample data

Generated by `npm run seed`, and when the database is new, with a fixed random seed and dates relative to the day the database is created or reset, so the charts, late deals and overdue follow-ups always look current. The same seed always gives the same records, with only the dates shifting. Each deal is built by walking its stage history, so its stage-change entries and `furthest_stage` match.

- **About 50 organizations** across at least eight industries (software, manufacturing, healthcare, retail, finance, logistics, education, hospitality and so on), with plausible names, websites and a line of notes for about half.
- **About 200 contacts:** about 35% leads, 25% qualified and 40% customers. About 90% belong to an organization; a few leads don't yet.
- **About 250 deals:** about 90 open and spread over the four open stages, more in the early ones; about 110 won and 50 lost over the past 12 months, with some in every month. Values range from $2,000 to $150,000, with most between $5,000 and $40,000. Open deals close over the next 1 to 4 months, and about 8 are late. A few have a probability set by hand. About 6 deals were won and 3 lost in the last 30 days, so those columns aren't empty.
- **About 1,000 activities** spread over the last 12 months: notes, calls and emails, written as believable one-line summaries ("Call with Dana about the renewal terms"). Each closed or advanced deal has stage-change entries that match its history. About 60 have follow-ups: about 8 overdue, about 12 due in the next 7 days, the rest later or done.

A test helper can build 10× the sample data (`npm run seed -- --scale 10`) to check the speed targets.

## 8. Quality

- **Speed:** at 10× the sample data, every page shows its content within 1 second of navigation on a recent laptop. A search keystroke or a sort updates the table within 100 ms. A card drop updates the figures within 100 ms. The end-to-end tests check the dashboard, deals table and pipeline at 10× data.
- **Accessibility basics:** text contrast of at least 4.5:1 (3:1 for large text), in light mode and in dark mode; a visible focus ring; labels on all fields; every action reachable and usable by keyboard except dragging (R-PIPE-10); dialogs and the side panel trap focus and return it when closed; icons that act as buttons have names for screen readers.
- **Links inside a line of text** (such as the dashboard's follow-ups and recent activity) are underlined, so they're not told apart by colour alone.
- **No console errors** or warnings in normal use.
- **Errors:** if the backend isn't reachable, the page says "Can't reach Accountable's server. Is `npm run dev` still running?" with a Retry button. Any other failure to load a page's data shows "This page didn't load" with a Retry button, never an endless skeleton.

## 9. Not included

Sign-in, user accounts or several users; following the device's own dark mode setting; a phone layout; AI features; email, calendar or phone integrations; currencies other than US dollars; reports beyond the dashboard; tags or custom fields; changing the stages; importing or exporting data; undo; bulk edit or delete; saved filters. Making Accountable available beyond the computer it runs on is not included either.
