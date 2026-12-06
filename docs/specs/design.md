# Spec: Design

Part of the spec for Accountable. Read [`docs/spec.md`](../spec.md) first: it has the overview, the index of these area files and what's not included. Section numbers (§) and requirement IDs are the same across the whole spec, so a reference like §4 or R-RUN-7 may point to another area file; the index in `docs/spec.md` says which.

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
- Panels, cards and the side panel are rounded (12px; cards 10px; buttons and inputs 8px; badges fully rounded) with **no outline**, per the brand. Depth comes from the panel-on-page contrast (white on pale in light mode, black on deep Midnight in dark mode) and one soft shadow (`0 1px 2px rgba(7,59,76,.06), 0 4px 12px rgba(7,59,76,.05)` in light mode, a deeper black shadow in dark mode), which grows a little on hover and while a card is dragged. Layers that float over the page (menus, the search results, select lists, dialogs and the side panel) take a larger shadow; in dark mode, where a black shadow can't show on black, it adds a faint 1px Sea Mist edge at 16%, made by the shadow rather than a border.
- A list that scrolls inside its panel (the dashboard's follow-ups, a pipeline column) fades out over its bottom 40px while more of it is below, so a row cut off at the edge reads as "more below". Scrolled to the end, the fade goes.
- No borders on one edge of a panel, and no rule across the top of the page (brand "Avoid").
- Focus is always visible: a 2px ring in `--focus` (Cerulean `#118AB2` in light mode, light Cerulean `#4CB5D9` in dark mode) with a 2px offset on every interactive element.
- Motion is short (150 ms) and is turned off when the system asks for reduced motion. Switching between light and dark, from the menu or when the device's setting changes under System, is instant, with no colour transition.

### 6.5 Layout

- Designed for 1280–1920px wide. The minimum supported width is 1024px. A page whose content fits is no taller than the window.
- **Top bar:** 62px tall, a rounded `--panel` with a soft shadow, floating at the top of the page. On the left, the wordmark with a Midnight square holding a Sea Green "A", the same in both modes. Then the tabs, on a `--page` track; the current tab is `--inverse` with `--inverse-ink` text (Midnight with white in light mode, Sea Mist with black in dark mode). On the right, the search box (on `--page`, with a search icon and a `/` hint), the "New deal" button (Sea Green, Midnight text) and the initials button (R-SHELL-9): a 36px circle in `--inverse` with its `--inverse-ink` initials in 13px semibold. Below 1280px the bar tightens so it fits at 1024px: the wordmark shows only its square (the name is still read out by screen readers), the gaps and the tabs' padding narrow, and the search box narrows first, to no less than 160px; its results keep their 360px width.
- **Main area**: below the top bar, the page title and the primary action share the top row; the content sits below on the page.

### 6.6 Screens

**Dashboard.** Row 1: "Sales at a glance" with today's date under it in serif. Row 2: the hero panel, with the four headline figures stacked in a 300px column on the left (label, the figure in JetBrains Mono, Open pipeline larger than the rest, and a small muted line under each) and the revenue line chart (380px tall) filling the rest, with its soft fade, the dashed forecast for the next 3 months on a pale Cerulean band, and a legend. Row 3: the sales funnel pyramid (half) beside the won and lost bar chart (half). Row 4: follow-ups (half), with overdue ones on a pale Raspberry tint, beside recent activity (half). The funnel's layers use each stage's colour, with labels outside the layers in Midnight. Below 1280px the label and value columns narrow, so the pyramid keeps its shape at 1024px, and panel titles stay on one line. Charts use Recharts, with thin grid lines in `--line`, no chart borders and muted axis text. Every chart colour (lines, bars, funnel layers, dots, grid, axis text, tooltip and hover shade) comes from the tokens, so the charts switch with the mode.

**Pipeline.** Under the title, a summary panel shows Open deals, Open value, Expected revenue and Late in mono, with the hint "Drag a card to change its stage. Totals update as soon as it lands." on the right. The six columns sit on faint lanes on the page: the four open ones share the width, no narrower than 160px so all six fit from 1280px wide, and Won and Lost are 236px. Each header has a small coloured dot, the stage name and the count, the value bar (open columns), then the value and expected revenue in mono. Cards are `--panel`, rounded and shadowed. While dragging, the card lifts (larger shadow, 2° tilt) and a 2px Cerulean line marks where it will land. Won and Lost show compact cards and the "Closed in the last 30 days · See all in Deals" note. Each column ends with "+ Add deal".

**Tables.** One panel holds the search box (left), the filter (Contacts only) and the table. Rows are 48px high with a light divider and a pale highlight on hover. Edit and Delete are icon buttons with text labels for screen readers and a tooltip; they're always visible, not only on hover, so they can be found by keyboard and touchpad alike.

**Record pages.** A header panel across the top with the main facts and the Edit and Delete buttons; then a two-column layout of about 60/40: the timeline on the left, and the linked records and follow-ups on the right. The deal page's stage control sits in the header as six joined segments in the stage colours, the current one filled and the others in a light tint.

**Side panel form.** 480px wide, on `--panel`, sliding in from the right over the page dimmed by `--overlay`. Fields stack in one column, with the Save button (Sea Green, Midnight text) and Cancel at the bottom, always in view.

**Delete dialog.** Centred, 440px, on `--panel` and rounded, over the dimmed page. A Raspberry warning icon, the title, the list of consequences as short sentences, and the buttons: Cancel (focused) and Delete (Raspberry dark fill, white text, which passes 5.8:1).

**Sign-in screen.** The page background with one centred `--panel` card, 400px wide, rounded and shadowed like the other panels: the wordmark at the top, "Sign in to Accountable" as a 20px semibold title, the Email and Password fields stacked as in the side panel form, and a full-width "Sign in" button (Sea Green, Midnight text). An error shows above the button in `--alert-ink`, announced to screen readers.

**Search results.** A `--panel` list, rounded and shadowed, drops below the search box, as wide as the box and at least 360px. Each group has a small muted label (Organizations, Contacts, Deals), and each item its name in body text with a muted second line; a deal's stage shows as its stage badge. The chosen item has the pale hover highlight. "Searching…" and "No matches" are muted text in the list.

**User menu.** A Radix dropdown on `--panel`, rounded and shadowed, aligned to the right edge of the initials button, about 240px wide: the name (semibold) and email (muted) at the top, a thin `--line` divider, a small muted "Theme" label over Light, Dark and System (each with an icon and a check on the current one), another divider, then "Sign out". The item under the pointer or keyboard has the pale hover highlight.

**Added by.** On record pages, "Added by" is one more fact in the header, with the same muted label and body-text value as the others. On the timeline, "by Dana Lee (dana@acme.com)" follows the date in the same muted text.

**Messages.** The confirmations and errors of R-SHELL-4 sit on `--inverse` with `--inverse-ink` text, so they stand out from the panels in either mode.

**Empty and loading states.** Lists and charts show a pale shaped placeholder (a dim one in dark mode) while loading (skeleton), never a spinner over the whole page. An empty list says what's missing and offers the action, such as "No contacts yet. Add a contact".

### 6.7 Libraries

These follow the tech stack's "prefer popular, well-supported libraries":

- React Router for the pages, and TanStack Query for fetching, caching and optimistic updates.
- TanStack Table for searching, sorting and paging the tables.
- dnd-kit (`@dnd-kit/core`) for the pipeline's drag and drop. Each column is one draggable that a press on a card starts; where the card will land is worked out from the pointer and the cards' positions, and the lifted card and drop line move directly in the page with no React updates until the drop. Only the moved card redraws.
- cmdk for the top bar's search box, with its own filtering turned off, since the backend searches.
- Recharts for the charts.
- React Hook Form with Zod for the forms.
- Radix UI primitives for the dialog, side panel, select, checkbox, tooltip and the user menu's dropdown, for their keyboard and screen-reader support.
- Lucide for icons.
- FastAPI, Pydantic and SQLAlchemy Core in the backend, with Alembic for migrations, psycopg for Postgres, PyJWT for checking Supabase's tokens, and Faker, with a fixed seed, for the sample data.
- The browser signs in by calling Supabase Auth's REST API with `fetch`, with no Supabase library.
