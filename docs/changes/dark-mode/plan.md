# Plan: dark mode

This plan builds the change in `intent.md`. `docs/spec.md` already describes the product with dark mode (R-SHELL-1, R-SHELL-7, R-SHELL-8, §6.2 to §6.6, §8 and §9), so the spec is the target and this plan is how to get there. There is no backend or API change, and no new dependency: the toggle uses Lucide's `Moon` and `Sun` icons and Radix's tooltip, which the app already has.

## Files that change

### Frontend

| File | Change |
|---|---|
| `frontend/src/styles.css` | Every colour becomes a token on `:root`, with the light values exactly as today. The raw colours outside the tokens block (about 30: hover shades, the skeleton gradient, the overlay, toast colours, the Delete button's fill and hover, white text, the focus glow, link underline) become tokens too. New tokens: `--negotiation`, `--inverse` and `--inverse-ink`, `--danger-fill`, `--overlay`, one per stage (`--stage-new` to `--stage-lost`, pointing at the colour tokens), the chart tokens (grid, axis text, hover shade, the revenue fade), and `color-scheme`. Then a `:root[data-theme='dark']` block with the dark value of every token, from the table in spec §6.2. No other rule in the file changes for dark mode. |
| `frontend/index.html` | A short inline script in `<head>`, before the stylesheet and the app, that reads `accountable-theme` from localStorage and sets `data-theme="dark"` on `<html>` when it says `dark`. It is wrapped so that a browser that blocks storage still loads the page in light mode (R-SHELL-8: no flash of light on reload). |
| `frontend/src/theme.ts` (new) | The theme's one source in the app: read the current theme, set it (writes the `data-theme` attribute and localStorage, and keeps working in memory if storage throws), and a `useTheme()` hook built on `useSyncExternalStore`, so every component that needs the theme gets the same value. |
| `frontend/src/main.tsx` | The toggle in `TopBar`, between `QuickFind` and the "New deal" button: an icon button with a moon in light mode and a sun in dark mode, named "Switch to dark mode" or "Switch to light mode", with the same words as its tooltip (R-SHELL-7). |
| `frontend/src/lib.ts` | A small helper that gives the colour of a stage as its token (`var(--stage-new)` and so on), so the board and the funnel stop using the hex colours from `GET /api/meta`. |
| `frontend/src/Dashboard.tsx` | The chart colour constants (`WON_LINE`, `WON_FILL`, `FORECAST`, `LOST`, `GRID`, `AXIS.fill`) and the bar chart's hover shade come from the tokens. The funnel's layers use the stage helper. |
| `frontend/src/Pipeline.tsx` | Column dots, value bars and card probability bars use the stage helper rather than `meta.stages[].fill`. |
| `frontend/src/ui.tsx`, `frontend/src/table.tsx`, `frontend/src/fields.tsx`, `frontend/src/forms.tsx` | Only if the token sweep finds a colour set in a component. Today none do, so these should not change. |

### Tests

| File | Change |
|---|---|
| `frontend/src/theme.test.ts` (new) | F-THEME, below. |
| `frontend/src/tokens.test.ts` (new) | F-TOKENS, below: reads `styles.css` as text and checks the tokens. |
| `frontend/src/main.test.tsx` | The toggle's tests, added to the existing shell tests. |
| `frontend/src/Dashboard.test.tsx`, `frontend/src/Pipeline.test.tsx` | Any check that looks for a hex colour now looks for the token. |
| `e2e/theme.spec.ts` (new) | E-THEME, below: the toggle works and is remembered after a reload (success criterion 2). |
| `e2e/accessibility.spec.ts` | axe runs on every screen, dialog, side panel and toast in dark mode as well as light. |
| `e2e/screenshots.spec.ts` | Also saves the dashboard and the pipeline in both modes to `docs/changes/dark-mode/` (success criterion 3). |

### Docs

| File | Change |
|---|---|
| `docs/changes/dark-mode/plan.md` | This plan. |
| `docs/changes/dark-mode/dashboard-light.png`, `dashboard-dark.png`, `pipeline-light.png`, `pipeline-dark.png` (new) | The screenshots. |
| `docs/STATUS.md` | A line for each phase as it's done. |
| `docs/spec.md` | Already updated. Change it only if the build finds that the spec is wrong. |

Nothing in `backend/` changes.

## Order of work

Each phase ends with `npm run check:quick` passing and a commit. The last phase ends with `npm run check`.

### Phase 0: a light-mode baseline

Before any code changes, take full-page screenshots in light mode of every screen: the dashboard, the pipeline, the three tables, the three record pages, the side panel, the delete dialog, a toast, the not-found page and the server-down page. Keep them in the scratchpad, not in git. They are what "light mode looks exactly as it does today" is checked against in Phase 1 and Phase 4. Take them and the later ones on the same day, since the sample data's dates move with the day.

### Phase 1: every colour is a token (light mode unchanged)

1. In `styles.css`, move each raw colour outside the tokens block into a named token on `:root`, with the same value. Add the new tokens from the table above.
2. Add the stage helper to `lib.ts`, and use it in `Pipeline.tsx` and the funnel in `Dashboard.tsx`.
3. Replace the chart constants in `Dashboard.tsx` with the tokens.
4. Write F-TOKENS. Its "no raw colour outside the tokens" check fails until steps 1 to 3 are done.
5. Take the Phase 0 screenshots again and compare them pixel by pixel. They must be the same. A difference means a token has the wrong value.

This phase changes nothing anyone can see. It goes first so that dark mode, in Phase 3, is only new values in one block.

### Phase 2: the theme and the toggle

1. Write `theme.ts` and F-THEME.
2. Add the inline script to `index.html`.
3. Add the toggle to `TopBar` in `main.tsx`, with its tests in `main.test.tsx`.
4. With no dark values yet, the toggle flips the attribute and the icon but the colours stay light. That is expected at this point.

### Phase 3: the dark values

1. Add the `:root[data-theme='dark']` block with every token's dark value from spec §6.2. Work out each tint (20% of the fill on black) and each wash, hover and skeleton shade for dark mode, and the deeper black shadow.
2. Set `color-scheme: dark` in that block, so the browser draws the date picker, the scrollbars and the form controls dark too.
3. Extend F-TOKENS with the contrast checks for dark mode.
4. Go through every screen in dark mode by hand and fix what looks wrong by changing token values, never by adding a dark rule to a component.

### Phase 4: charts, dialogs and messages

1. Check each chart in dark mode: the lines, bars, funnel layers and labels, dots, grid, axis text, legend, tooltip, the bar chart's hover shade, and the revenue line's fade and forecast band. Recharts draws SVG, so this is where a colour that skipped the tokens shows up (risk 2).
2. Check the side panel, "Discard changes?", the delete dialog, the quick-find list, the select lists and the toasts in dark mode. They draw in a portal on `<body>`, so they pick up the tokens from `<html>`.
3. Switch modes with a form open and text typed in it, and check nothing is lost and nothing redraws from scratch.
4. Compare the light screenshots with Phase 0 again. Only the top bar may differ, by the new toggle.

### Phase 5: proof, screenshots and status

1. Write E-THEME, add dark mode to E-A11Y, and add the four screenshots to E-SHOTS.
2. Run `npm run check` until it passes.
3. Look at the four screenshots by eye against BRAND.md: page `#04232E`, black panels and cards, Sea Mist ink.
4. Update `docs/STATUS.md`.

## Risks

| # | Risk | What we do about it |
|---|---|---|
| 1 | **Light mode changes by accident** while colours move into tokens. A token with a slightly wrong value is easy to miss. | Phase 1 changes no values, and is checked against the Phase 0 screenshots pixel by pixel. Phase 4 checks again after the dark values are in. |
| 2 | **Charts don't follow the mode.** Recharts sets colours as SVG attributes, and the dashboard has hex constants today. | Pass the tokens as `var(--…)` values, which Chrome applies to SVG attributes. If any attribute doesn't take a variable (a gradient stop, say), read the token's value with `getComputedStyle` in a hook that `useTheme()` re-runs on a switch. F-TOKENS fails on any hex colour left in a `.tsx` file. |
| 3 | **Stage colours come from the API.** `GET /api/meta` returns each stage's light hex colours, and the board and the funnel use them. The intent rules out an API change. | The frontend stops using them and takes stage colours from the tokens. The API stays as it is; dropping the unused field is a later clean-up. |
| 4 | **A flash of light on reload in dark mode.** If React sets the theme, the first paint is light. | The inline script in `index.html` sets the attribute before anything draws. E-THEME checks the attribute is already `dark` when the page's HTML has loaded, before the app starts. |
| 5 | **localStorage is blocked or holds junk.** Some browsers throw on access. | Every read and write is wrapped. A missing or unknown value means light, and a failed write keeps the choice in memory until the page closes (R-SHELL-8). F-THEME tests all three. |
| 6 | **Dark mode fails contrast** on some pairing the table doesn't list, such as muted text on a tint or a toast's error text on Sea Mist. | F-TOKENS checks every "-ink" on the panel and the page, and every badge's ink on its tint, in both modes. axe runs on every screen in dark mode (E-A11Y). The toast's error text gets its own token so it can be dark on Sea Mist. |
| 7 | **Scattered dark overrides creep in,** one component at a time. | All dark values live in the one `:root[data-theme='dark']` block. F-TOKENS fails if any other rule mentions `data-theme`, or if a raw colour appears outside the tokens block. |
| 8 | **Native controls stay light:** the date picker, scrollbars and select arrows. | `color-scheme` is a token: `light` on `:root`, `dark` in the dark block. |
| 9 | **The brand mark changes in dark mode.** Spec §6.5 says it stays a Midnight square with a Sea Green "A" in both modes. | The mark uses its own fixed tokens that the dark block doesn't change. |
| 10 | **The top bar gets crowded** at 1024px with one more button. | The toggle is a 36px icon button. Check the top bar at 1024px in Phase 2 and Phase 4. |
| 11 | **The e2e tests leak a theme** into each other through localStorage. | Playwright gives each test a fresh browser context, so storage starts empty. E-THEME doesn't rely on order. |

## Proof

### Frontend unit tests (Vitest)

**F-THEME** (`theme.test.ts`)

1. With nothing stored, the theme is light and `<html>` has no `data-theme="dark"`.
2. With `dark` stored, the theme is dark.
3. With an unknown value stored (`"blue"`), the theme is light.
4. Setting dark writes `dark` to `accountable-theme` and sets `data-theme="dark"` on `<html>`. Setting light writes `light` and sets the attribute back.
5. When localStorage throws on read and on write, the theme starts light and switching still works in memory.
6. A component using `useTheme()` redraws when the theme changes.

**F-TOKENS** (`tokens.test.ts`, reading `styles.css` as text)

1. Every token on `:root` has a dark value in the `:root[data-theme='dark']` block, and the dark block has no token that `:root` lacks.
2. The dark values in spec §6.2's table are exact: `--page` `#04232E`, `--panel` `#000000`, `--ink` `#CDD8DB`, and the rest of the table.
3. The light values are unchanged from today (the same list, light column).
4. No raw colour (hex, `rgb()`, `rgba()`, named colours other than `transparent` and `currentColor`) appears outside the two tokens blocks, and no rule outside the dark block mentions `data-theme`.
5. No `.tsx` or `.ts` file (tests aside) contains a hex colour.
6. Contrast, in both modes: every "-ink" token is at least 4.5:1 on `--panel` and on `--page`; `--ink-muted` is at least 4.5:1 on both; each badge's ink is at least 4.5:1 on its tint; `--inverse-ink` on `--inverse` is at least 4.5:1; white on `--danger-fill` is at least 4.5:1.

**Toggle** (`main.test.tsx`)

1. The top bar has a button named "Switch to dark mode", placed after the quick-find box and before "New deal".
2. Clicking it switches to dark: the button is now named "Switch to light mode", shows the sun icon, and `<html>` has `data-theme="dark"`. Clicking again switches back.
3. Enter and Space on the focused button switch the mode too.
4. Hovering or focusing it shows a tooltip with the same words as its name.
5. With the "New deal" side panel open and a name typed, switching mode keeps the panel open and the name in the field.

**Charts and board** (`Dashboard.test.tsx`, `Pipeline.test.tsx`)

1. The charts' series and the funnel's layers use the token values, not hex.
2. The board's column dots and probability bars use the stage tokens.

### Backend unit tests (pytest)

None change, since the backend doesn't. They still run in `npm run check`.

### End-to-end tests (Playwright)

**E-THEME** (`e2e/theme.spec.ts`, new)

1. A first visit is light: `<html>` has no `data-theme="dark"`, the page background is `#F0F4F5` and a panel is white.
2. Clicking "Switch to dark mode" turns the page background to `#04232E`, panels to `#000000` and body text to `#CDD8DB`, with no reload. The button is now "Switch to light mode", and localStorage holds `dark`.
3. After a reload, the app is still dark, and the attribute was already `dark` when the HTML finished loading, before the app ran (no flash).
4. Going to each of the five sections and a record page keeps dark mode.
5. Switching back to light and reloading gives light.
6. The toggle works from the keyboard: Tab to it, then Enter, then Space.
7. With the side panel open and text typed, switching mode keeps the text.
8. In dark mode, the side panel, the delete dialog and a toast use the dark tokens (`--panel` black for the panel and dialog, Sea Mist for the toast).
9. In dark mode, the dashboard's charts use the dark tokens: the grid lines are `--line`'s dark value and the axis text is `--ink-muted`'s.
10. With `accountable-theme` set to `"blue"` before the page loads, the app is light.

**E-A11Y** (`e2e/accessibility.spec.ts`, extended)

1. axe finds nothing on every screen, quick-find's results, the side panel, "Discard changes?", the delete dialog and a toast, in dark mode as well as light. This covers colour contrast in dark mode.
2. The toggle has a visible focus ring in both modes.

**E-SHOTS** (`e2e/screenshots.spec.ts`, extended)

1. Saves `dashboard-light.png`, `dashboard-dark.png`, `pipeline-light.png` and `pipeline-dark.png` to `docs/changes/dark-mode/`, at 1600px with the real fonts.

**Existing tests**

E-SMOKE, E-RECORDS, E-PIPE and E-DASH run unchanged in light mode, and must still pass. That shows the toggle and the tokens broke nothing.

### By hand

1. The Phase 0 screenshots match the light-mode screenshots after Phase 1 and after Phase 4, apart from the toggle in the top bar.
2. The four screenshots in `docs/changes/dark-mode/` match BRAND.md's dark surfaces and Sea Mist ink.
3. `npm run check` passes (success criterion 1).
