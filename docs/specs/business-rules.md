# Spec: Business rules

Part of the spec for Accountable. Read [`docs/spec.md`](../spec.md) first: it has the overview, the index of these area files and what's not included. Section numbers (§) and requirement IDs are the same across the whole spec, so a reference like §4 or R-RUN-7 may point to another area file; the index in `docs/spec.md` says which.

## 4. Business rules

- **Usual probabilities:** New 10, Qualified 25, Proposal 50, Negotiation 75, Won 100, Lost 0. They're defined once in the backend, and the frontend gets them from `GET /api/meta`.
- **Today** comes from the backend: `GET /api/meta` returns `today`, and the frontend uses it for everything date-based (late, overdue, "Yesterday", the last 30 days). The browser's clock is never used for business rules.
- **Open and late:** a deal is open when its stage isn't Won or Lost. It's late when it's open and its close date is before today.
- **Expected revenue** of a deal is `value × probability / 100`, rounded to whole dollars only for display.
- **A change of stage**, from any screen, happens in one backend transaction. It sets the new stage, sets probability to the stage's usual one, writes a `stage_change` activity on the deal only ("Moved from Proposal to Negotiation", occurred now, to the minute, so it sorts in the same order as activities entered by hand), and, when the new stage is Won or Lost, sets `close_date` to today. When the new stage is past `furthest_stage` in the order New to Won, `furthest_stage` moves up to it. Moving to Lost, or back to an earlier stage, never lowers it. In the edit form, a probability the user typed for the new stage is kept, since they chose it with the stage in view (R-FORM-3), and a close date the user changed in the same save is kept rather than set to today.
- **Reopening a closed deal:** moving a Won or Lost deal back to an open stage works like any other move, and the close date stays as it is. It's then in the past, so the deal shows as late until someone edits the date, which prompts the user to set a new one.
- **Closing a deal** doesn't change its contact's status.
- **A probability set by hand** with no change of stage is kept until the stage changes.
- **Positions:** a dropped card's position is halfway between its new neighbours'. At the top of a column it's the first card's minus 1, and at the bottom the last card's plus 1. If two neighbours get closer than 1e-6, the backend renumbers that column 1, 2, 3 and so on. A new deal goes to the bottom of its column.
- **Contact status** only changes when the user edits it.
- **Stage-change entries** are an automatic kind of timeline entry. They can't be created, edited or deleted by the user, but they go when their deal is deleted.
- **What a deal's activity belongs to:** an activity logged on a deal is linked to the deal and to the deal's main contact *at the time it's logged*. If the main contact changes later, old activities stay with the old contact. When a deal is deleted, its activities that also have a contact stay on that contact's timeline.
- **Months** for the charts are calendar months in local time.
