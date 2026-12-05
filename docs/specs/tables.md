# Spec: Tables

Part of the spec for Accountable. Read [`docs/spec.md`](../spec.md) first: it has the overview, the index of these area files and what's not included. Section numbers (§) and requirement IDs are the same across the whole spec, so a reference like §4 or R-RUN-7 may point to another area file; the index in `docs/spec.md` says which.

Each requirement has an ID so plans and tests can refer to it.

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
