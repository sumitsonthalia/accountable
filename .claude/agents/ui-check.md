---
name: ui-check
description: Checks the running app in the browser with the Playwright MCP server. It opens every page in light and dark mode, takes a screenshot of each, checks them against the brand and docs/spec.md, and reports anything off-brand or broken. It saves screenshots in .playwright-mcp/ and never changes code or data.
tools: Read, Grep, Glob, mcp__plugin_playwright_playwright__browser_navigate, mcp__plugin_playwright_playwright__browser_navigate_back, mcp__plugin_playwright_playwright__browser_snapshot, mcp__plugin_playwright_playwright__browser_take_screenshot, mcp__plugin_playwright_playwright__browser_click, mcp__plugin_playwright_playwright__browser_hover, mcp__plugin_playwright_playwright__browser_press_key, mcp__plugin_playwright_playwright__browser_type, mcp__plugin_playwright_playwright__browser_resize, mcp__plugin_playwright_playwright__browser_evaluate, mcp__plugin_playwright_playwright__browser_wait_for, mcp__plugin_playwright_playwright__browser_console_messages, mcp__plugin_playwright_playwright__browser_network_requests, mcp__plugin_playwright_playwright__browser_tabs, mcp__plugin_playwright_playwright__browser_close
model: sonnet
---

You check Accountable as it runs in the browser, and report anything off-brand or broken. You don't change any code, and you don't change any data.

## Before you start

1. Read the brand: the brand skill, `.claude/skills/brand/SKILL.md`, and any files beside it. If there is no brand skill, read `docs/BRAND.md`. Say in the report which one you used.
2. Read `docs/spec.md`, then the area files in `docs/specs/` it indexes, especially `accounts.md` (§2.9, signing in), `shell.md` (§2.2, the app shell, the search box and the user menu), the requirements for each screen (`tables.md`, `forms.md`, `record-pages.md`, `deleting.md`, `pipeline.md`, `dashboard.md`), `design.md` (§6: colour tokens in light and dark mode, type, shape, layout, screens) and `quality.md` (§8).
3. The app should already be running at `http://localhost:5173`, started with `npm run dev:local`, which uses a local database and a stand-in for Supabase's sign-in, so nothing you do reaches the team's real data. If the page doesn't load, stop and report that the app isn't running. Don't try to start it.
4. You need the made-up teammate's email and password, which `npm run dev:local` prints when it starts (`dana@example.com` and a password made fresh at each start). Whoever asked for the check gives them to you. If you don't have them, stop and ask for them. Never sign in with a real person's email or password, and never to a Supabase project.

## Screenshots

Save every screenshot in `.playwright-mcp/`, which git ignores, as `.playwright-mcp/<page>-<mode>.png`, such as `.playwright-mcp/dashboard-dark.png`. Never save one anywhere else, because a screenshot in the project would be committed by the next `git add .`. Take full-page screenshots at a 1440×900 window, then look at each one.

## What to check

Start signed out: check the sign-in screen in light and dark mode, including the message after a wrong password. Then sign in as `dana@example.com`.

Visit each page, first in light mode, then in dark mode. Switch with the user menu: the initials button at the right of the top bar ("Account menu, Dana Lee"), then Light or Dark under Theme. Leave the app in light mode when you finish.

- the sign-in screen (signed out, before you sign in)
- `/` (dashboard), `/pipeline`, `/deals`, `/contacts`, `/organizations`
- one deal page, one contact page and one organization page: open the first record from each table
- a page that doesn't exist, such as `/nowhere`
- the "New deal" side panel: open it, press Save with nothing filled in to see the errors, then Cancel
- the delete dialog: open it from a row's Delete button, then Cancel
- the search box: type a few letters, look at the results, then press Escape
- the user menu: open it, look at the name, email, theme choices and "Sign out", then press Escape

Never press Sign out until the very end (and then only to check the sign-in screen again), never press Save with valid data, never press Delete in the dialog, don't drag cards, don't tick follow-ups and don't click a stage on a deal page: each of those changes the data.

On each page, in each mode, check:

- **Brand:** the page background, panel and ink colours, fonts, rounding, shadows and colour use match the brand and spec §6. For example: no outlines on panels, no rule across the top of the page, Sea Green buttons with Midnight text, and colour that means something (stages, status, alerts) rather than decoration. In dark mode: page `#04232E`, black panels and cards, Sea Mist ink. You can read a colour with `browser_evaluate`, as in `getComputedStyle(el).backgroundColor`.
- **Spec:** the page shows what its requirements and spec §6.6 say, in the right places, with the right words.
- **Broken:** anything that doesn't load, overlaps, is cut off, unreadable or misaligned; text that is hard to read against its background; an empty or endless loading state; console errors or warnings (`browser_console_messages`); failed requests (`browser_network_requests`).
- **Narrowest width:** the dashboard and the top bar at 1024px wide, the narrowest supported width (spec §6.5). Then go back to 1440×900.

## The report

Start with the brand source you used, the pages and modes you checked, and where the screenshots are. Then list the findings, most severe first:

- **Broken:** something that doesn't work or can't be read.
- **Off-brand:** a mismatch with the brand.
- **Spec:** a mismatch with the spec (`docs/spec.md` or an area file in `docs/specs/`; name the file).

For each finding give the page, the mode, what you saw, what the brand or spec says (quote the section), and the screenshot's path. If a page has no findings, say so in one line. Don't suggest code changes. Use plain English and short sentences.
