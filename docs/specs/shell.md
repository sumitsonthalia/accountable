# Spec: App shell

Part of the spec for Accountable. Read [`docs/spec.md`](../spec.md) first: it has the overview, the index of these area files and what's not included. Section numbers (§) and requirement IDs are the same across the whole spec, so a reference like §4 or R-RUN-7 may point to another area file; the index in `docs/spec.md` says which.

Each requirement has an ID so plans and tests can refer to it.

### 2.2 App shell

- **R-SHELL-1** A top bar runs across the top of every page. It has the Accountable wordmark on the left, then the five sections as tabs in order of daily use: Dashboard, Pipeline, Deals, Contacts, Organizations. The current tab is filled. There is no sidebar. On the right are the quick-find box (R-SHELL-5), the dark mode toggle (R-SHELL-7) and the "New deal" button (R-SHELL-6).
- **R-SHELL-2** Each section has its own URL: `/`, `/pipeline`, `/deals`, `/deals/:id`, `/contacts`, `/contacts/:id`, `/organizations` and `/organizations/:id`. Back and forward in the browser work, and a refresh stays on the same page.
- **R-SHELL-3** Any unknown URL shows a plain "Page not found" page with a link to the dashboard. So does a record that doesn't exist, such as a deleted deal.
- **R-SHELL-4** After every save or delete, a short message confirms it in the bottom corner, such as "Deal saved", and fades after 4 seconds. If something fails, a message says what went wrong, stays until it's dismissed, and nothing on screen claims the change was saved.
- **R-SHELL-5** The quick-find box in the top bar finds organizations, contacts and deals by name as you type, using the lists already loaded, and opens the one chosen. Pressing `/` anywhere outside a field puts the cursor in it. It doesn't search activities.
- **R-SHELL-6** The "New deal" button in the top bar opens the deal form from any page, at stage New.
- **R-SHELL-7** The dark mode toggle is an icon button in the top bar, between the quick-find box and the "New deal" button. In light mode it shows a moon and is named "Switch to dark mode"; in dark mode it shows a sun and is named "Switch to light mode". The name is its screen-reader label and its tooltip. A click, or Enter or Space, switches the whole app at once, on every page, without a reload and without losing anything typed in an open form. It changes no data.
- **R-SHELL-8** Light mode is the default. The choice is kept in the browser (localStorage, key `accountable-theme`, value `light` or `dark`), so it survives a refresh, a restart and `npm run seed`. It's set before the page first draws, so a reload in dark mode never flashes light. A missing or unknown value means light, and if the browser won't store it, the toggle still works until the page is closed. The app doesn't follow the device's own dark mode setting.
