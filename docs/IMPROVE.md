# Improve the harness

Run this at Deploy, after the review fixes and before the merge.

1. Look at what went wrong on this change: the review's findings, what the person corrected and what the checks caught. Find them in the reviewer's report, the conversation, the change's entry in `docs/STATUS.md` (its "Not as planned" and fixes lists) and the commits on the branch (`git log main..HEAD`). Group them by cause, not by symptom: two findings that look different can share one cause, such as two settings in outside dashboards left at their defaults.
2. For a mistake that has happened twice, add the correction to AGENTS.md or docs/REVIEW.md, or suggest a change to docs/STANDARDS.md for the person to make. If a tool can catch it, add it to the checks instead. If that tool needs something the checks don't have yet, such as a Postgres database, suggest it to the person rather than adding it.
3. Remove anything out of date, starting with the change's entry in `docs/STATUS.md`: whether it's committed, test counts, and checks marked still to do that have since been done.
4. Record what this round changed, and what it only suggested, in the change's entry in `docs/STATUS.md`.
5. Improve this file, so that the next round makes a better change. Keep this as the last step.
