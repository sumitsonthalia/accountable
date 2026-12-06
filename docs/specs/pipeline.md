# Spec: Pipeline board

Part of the spec for Accountable. Read [`docs/spec.md`](../spec.md) first: it has the overview, the index of these area files and what's not included. Section numbers (§) and requirement IDs are the same across the whole spec, so a reference like §4 or R-RUN-7 may point to another area file; the index in `docs/spec.md` says which.

Each requirement has an ID so plans and tests can refer to it.

### 2.7 Pipeline board

- **R-PIPE-1** The board has six columns, left to right: New, Qualified, Proposal, Negotiation, Won, Lost. Each column header shows the stage name with its colour, the number of deals, the total value and the expected revenue. Under the name, each open column has a thin bar in its stage colour showing its share of the open value. Won and Lost are narrower, have no bar, and say "last 30 days" in place of the expected revenue.
- **R-PIPE-2** Above the board, a summary panel shows the number of open deals, their total value, their expected revenue and the number of late deals (in Raspberry). Won and Lost deals don't count towards these.
- **R-PIPE-3** Each open card shows the deal name, organization, value, a small probability bar in the stage colour with the percentage, and the close date, plus the main contact's initials. A late card has a Raspberry "Late" badge and its close date shows in Raspberry text (`--alert-ink`). Won and Lost cards are compact: name, value, organization and close date. Clicking a card opens the deal's page.
- **R-PIPE-4** A card can be dragged to any position in any column. A thin line shows where it will land. Dropping it there saves the stage and position, and it stays exactly where it was dropped after a refresh.
- **R-PIPE-5** Moving a card to a different column changes the deal's stage, sets its probability to the new stage's usual one, and adds a stage-change entry. Moving to Won or Lost also sets its close date to today, and a message confirms it, such as "Line 3 maintenance contract moved to Won · close date set to today". Moving a card within its own column changes only its position and adds no entry.
- **R-PIPE-6** The column and board figures update the moment the card drops, before the save finishes (optimistic update). If the save fails, an error message shows and the board reloads from the server, which puts the card back. Moves made one after another are saved in order.
- **R-PIPE-7** Won and Lost list only deals whose close date is in the last 30 days, counting today. Their figures cover only the deals shown. Below their cards, a line says "Closed in the last 30 days · See all in Deals", linking to the deals table filtered to that stage.
- **R-PIPE-8** Each column has a "+ Add deal" button at its foot. It opens the deal form with that stage set, and the new card goes to the bottom of that column.
- **R-PIPE-9** Columns scroll on their own when they have more cards than fit, and every card is rendered, so any card can be reached and dropped beside. There is no "N more" line and no virtual scrolling: a drop between two full columns at 10× the sample data updates the screen in about 30 ms. The six columns fit from 1280px wide; below that, the board scrolls sideways and the page doesn't.
- **R-PIPE-10** The keyboard alternative to dragging is the stage control on the deal page (R-REC-3) and the Stage field in the edit form. Cards can be reached with Tab and opened with Enter.
