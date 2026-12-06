# Spec: Dashboard

Part of the spec for Accountable. Read [`docs/spec.md`](../spec.md) first: it has the overview, the index of these area files and what's not included. Section numbers (§) and requirement IDs are the same across the whole spec, so a reference like §4 or R-RUN-7 may point to another area file; the index in `docs/spec.md` says which.

Each requirement has an ID so plans and tests can refer to it.

### 2.8 Dashboard

- **R-DASH-1** The dashboard is the landing page. It's titled "Sales at a glance", with today's date under it in serif. A hero panel puts four headline figures, stacked on its left, beside the revenue chart (R-DASH-2):
  - **Open pipeline**: the total value of open deals, with their count and the number of late deals.
  - **Expected revenue**: the sum of value × probability over open deals.
  - **Won this month**: the value of deals won this calendar month, with their count, and last month's total under it for comparison. A percentage change would mislead early in the month, when this month is only a few days old.
  - **Win rate**: deals won ÷ (won + lost), counting deals closed in the last 12 months.
- **R-DASH-2 Revenue won (line chart).** Revenue won per month for the last 12 months, including this one, by close date. A second, dashed line shows the expected revenue of open deals by expected close month for the next 3 months, so the user sees what's coming.
- **R-DASH-3 Deals won and lost (bar chart).** For each of the last 12 months, the number of deals won (Sea Green) and lost (slate), side by side.
- **R-DASH-4 Sales funnel (pipeline visual).** A vertical pyramid with one layer per stage, New at the top and Won at the bottom, each as wide as the value that has *reached* that stage: the value of deals whose furthest stage (`furthest_stage`, §3) is that stage or a later one. So a lost deal counts at every stage up to the furthest one it reached. It covers open deals and deals closed in the last 12 months. Each layer has the stage name and deal count on its left, and the value and the conversion from the stage before ("82% of previous", or "Every deal" for New) on its right. Clicking a layer opens the pipeline, and an "Open the pipeline" link under the funnel does the same from the keyboard.
- **R-DASH-5 Follow-ups.** A list of every follow-up that isn't done and is overdue, then those due in the next 7 days, soonest first. Overdue ones are marked in Raspberry with how late they are ("3 days overdue") as well as their date. Each shows the description, the contact or deal (link) and the date, and has a Done checkbox that removes it from the list right away. A long list scrolls inside its panel, and fades at the bottom while more of it is below (design.md §6.4). When there are none: "No follow-ups due this week."
- **R-DASH-6 Recent activity.** The latest 10 timeline entries across all records, stage changes included, newest first, each with a link to its record.
- **R-DASH-7** Every figure is worked out from the database each time the dashboard loads, so it matches the data. After a deal is won or a follow-up is added, going back to the dashboard shows the change.
- **R-DASH-8** Charts have a tooltip on hover with the exact figure, and a hidden table of the same data for screen readers. Colour is never the only way to tell series apart: each chart has a legend, and the funnel's bars are labelled.
