# Spec: Quality

Part of the spec for Accountable. Read [`docs/spec.md`](../spec.md) first: it has the overview, the index of these area files and what's not included. Section numbers (§) and requirement IDs are the same across the whole spec, so a reference like §4 or R-RUN-7 may point to another area file; the index in `docs/spec.md` says which.

## 8. Quality

- **Speed:** at 10× the sample data, every page shows its content within 1 second of navigation on a recent laptop. A search keystroke or a sort updates the table within 100 ms. The top bar's search shows its results within 300 ms of typing stopping. A card drop updates the figures within 100 ms. The end-to-end tests check the dashboard, deals table and pipeline at 10× data.
- **Accessibility basics:** text contrast of at least 4.5:1 (3:1 for large text), in light mode and in dark mode; a visible focus ring; labels on all fields; every action reachable and usable by keyboard except dragging (R-PIPE-10); dialogs and the side panel trap focus and return it when closed; icons that act as buttons have names for screen readers.
- **Links inside a line of text** (such as the dashboard's follow-ups and recent activity, and the contact or deal in a timeline entry's header) are underlined, so they're not told apart by colour alone.
- **No console errors** or warnings in normal use.
- **Errors:** if the backend isn't reachable, the page says "Can't reach Accountable's server. Is `npm run dev` still running?" with a Retry button. If Supabase's sign-in service can't be reached, the sign-in screen says "Can't reach the sign-in service. Check your internet connection." Any other failure to load a page's data shows "This page didn't load" with a Retry button, never an endless skeleton.
- **Tests:** every unit test, backend and frontend, runs in under a second on a developer's computer, since CI runs on a slower machine. The tests never reach Supabase or the internet (R-RUN-6).
