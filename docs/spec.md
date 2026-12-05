# Spec: Accountable

This spec describes Accountable as it is today: what it does, how it behaves, and how it looks. It is the source of truth for the product. Code that does something this spec doesn't describe is either a bug or a gap in the spec. The stack is in `docs/TECH_STACK.md` and the brand is in `docs/BRAND.md`.

The spec is in two parts. This file is a short summary of the whole product, with the index of the area files below. The detail is in one file per product area in `docs/specs/`. Together they are the spec: the section numbers (§1 to §9) and requirement IDs (R-…) run across all of them, so a reference such as "spec §6.2" or "R-PIPE-7" means that section or requirement in whichever file holds it.

A change is described in its own folder, `docs/changes/<branch name>/`, by an `intent.md` and a `plan.md`. Before a change is built, the spec is updated to describe the product as it will be once the change is merged: this file, when the summary or the index changes, and every area file the change affects. After the merge, the spec alone says how the product works; the change's folder is a record of how it got there.

## 1. Overview

### The problem

A small business keeps track of its customers and sales in spreadsheets, inboxes and people's heads. Nobody can see at a glance which companies we deal with, who our contacts are, what's in the sales pipeline, what happened last with a customer or what needs doing next.

### The product

Accountable is a business management system: a sales CRM that will grow into a full Business OS, including ERP. Today it is a complete sales CRM for a small team, shared on the web: a private Salesforce that does the everyday CRM essentials really well, and feels sharp, modern and professional. Everyone signs in, works on the same records, and can see who added each one.

It has five sections: Dashboard, Pipeline, Deals, Contacts and Organizations, and a search box in the top bar that finds any organization, contact or deal. It has four kinds of record: organizations, contacts, deals and activities.

- **Organization:** a company we do business with. It has many contacts and many deals.
- **Contact:** a person we deal with, with a status of lead, qualified or customer. A lead is a contact with the lead status, so there's no separate list of leads.
- **Deal:** a potential sale, at one of six stages (New, Qualified, Proposal, Negotiation, Won, Lost), with a value in US dollars, a probability of close and a close date.
- **Activity:** a note, call or email logged on a contact or deal, optionally with a follow-up date. A deal's changes of stage are also recorded, automatically, as timeline entries.

### Who uses it

A small sales team, each on their own computer, every day. Picture a founder who sells, with two or three colleagues: the owner of a small business-to-business services company of 5 to 20 people, with 30 to 100 open deals at a time. Busy, wants answers in seconds, and not a CRM expert. So the app shows what matters first, uses short plain labels, and never makes the user hunt for the next action.

The app runs on the web as one service on Render, with its data in Postgres on Supabase and sign-in through Supabase Auth (§2.9). People are added in Supabase's dashboard; there's no sign-up page. It can also run on one computer for development, with a local SQLite file and a stand-in for the sign-in service. It shows in light mode, dark mode, or the device's own setting (light unless the user picks another), designed for a laptop or desktop screen. It needs an internet connection, for Supabase and the brand's fonts.

## Index

The detail of §2 to §8 is in these files. The requirements (§2) are split into one file per area, and each has an ID so plans and tests can refer to it.

| § | Area file | Requirement IDs | What it covers |
|---|---|---|---|
| §2.1 | [Running and data](specs/running.md) | R-RUN-… | Starting the app, where the data lives, migrations, resetting it, the tests, which hosts the backend answers, deploying to Render |
| §2.2 | [App shell](specs/shell.md) | R-SHELL-… | The top bar, URLs, "Page not found", messages, search, "New deal", the theme, the user menu |
| §2.3 | [Tables](specs/tables.md) | R-TBL-… | The Organizations, Contacts and Deals tables: search, sort, paging, columns, filters |
| §2.4 | [Forms](specs/forms.md) | R-FORM-… | The side panel form, every record's fields, and their checks |
| §2.5 | [Record pages](specs/record-pages.md) | R-REC-… | The organization, contact and deal pages, who added them, the timeline, and logging an activity |
| §2.6 | [Deleting](specs/deleting.md) | R-DEL-… | The delete dialog and what deleting each kind of record does to linked records |
| §2.7 | [Pipeline board](specs/pipeline.md) | R-PIPE-… | The pipeline board: columns, cards, drag and drop, figures |
| §2.8 | [Dashboard](specs/dashboard.md) | R-DASH-… | The dashboard: headline figures, charts, funnel, follow-ups, recent activity |
| §2.9 | [Accounts and sign-in](specs/accounts.md) | R-AUTH-… | Signing in and out, the sign-in screen, sessions, a person's name, who added a record |
| §3 | [Data model](specs/data-model.md) |  | The databases, the tables, their columns and indexes, migrations |
| §4 | [Business rules](specs/business-rules.md) |  | Probabilities, today, open and late, expected revenue, changes of stage, positions, what activities belong to |
| §5 | [API](specs/api.md) |  | Every route under `/api`, the token it needs, and what it returns |
| §6 | [Design](specs/design.md) |  | Principles, colour tokens in both modes, type, shape, layout, each screen's look, libraries |
| §7 | [Sample data](specs/sample-data.md) |  | What `npm run seed` generates |
| §8 | [Quality](specs/quality.md) |  | Speed, accessibility, links, console, error pages |

## 9. Not included

Roles and permissions (everyone can do everything); a sign-up page, password reset, or signing in with Google or magic links; moving the data in a local SQLite file to Supabase; a phone layout; AI features; email, calendar or phone integrations; currencies other than US dollars; reports beyond the dashboard; tags or custom fields; changing the stages; importing or exporting data; undo; bulk edit or delete; saved filters.
