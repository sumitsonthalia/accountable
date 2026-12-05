# Intent: dark mode

## Problem

Accountable only has a light mode, and some people prefer a dark screen.

## Proposed outcome

A dark mode with a toggle on every page, across every section.

The toggle is a sun/moon icon button on the right of the top bar, between the quick-find box and the "New deal" button. It has a label for screen readers and a tooltip.

## Constraints

- Light mode stays the default, and the app remembers the choice. The choice is kept in the browser (localStorage), with no backend or API change.
- Light mode looks exactly as it does today, apart from the toggle.
- Colors stay in one place, as tokens, with no scattered overrides.
- Dark mode follows BRAND.md exactly: page background `#04232E`, pure black `#000000` panels and cards, and Sea Mist `#CDD8DB` ink.
- Text in dark mode meets the same contrast rules as spec.md.
- Charts, dialogs and messages follow the mode too.
- No new dependencies unless the plan makes the case for one.

## Not in this change

- Following the device's own dark mode setting.
- A layout for phones.

## Success criteria

1. npm run check passes.
2. A new end-to-end test proves that the toggle works and is remembered after a reload.
3. Screenshots of the dashboard and the pipeline in both modes are saved in docs/changes/dark-mode/.
