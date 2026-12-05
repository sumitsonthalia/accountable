# Spec: Deleting

Part of the spec for Accountable. Read [`docs/spec.md`](../spec.md) first: it has the overview, the index of these area files and what's not included. Section numbers (§) and requirement IDs are the same across the whole spec, so a reference like §4 or R-RUN-7 may point to another area file; the index in `docs/spec.md` says which.

Each requirement has an ID so plans and tests can refer to it.

### 2.6 Deleting

- **R-DEL-1** Delete always opens a confirmation dialog. Its title names the record ("Delete Acme Corp?"). It lists what will happen to linked records, with counts, and has a red "Delete" button and a "Cancel" button. Cancel has focus when the dialog opens.
- **R-DEL-2** Deleting an organization deletes only the organization. The dialog says, for example, "12 contacts and 5 deals will stay, with no organization."
- **R-DEL-3** Deleting a contact unlinks their deals and deletes the activities that belong only to them. The dialog says, for example, "3 deals will stay, with no main contact. 8 activities linked only to this contact will be deleted. 4 activities also linked to a deal will stay on the deal."
- **R-DEL-4** Deleting a deal deletes its stage-change entries and the activities linked only to it. Activities that also have a contact stay on that contact's timeline. The dialog gives the counts. The main contact is not touched.
- **R-DEL-5** Deleting an activity asks "Delete this activity?" with no linked records to mention.
- **R-DEL-6** After deleting from a record's page, the app goes to that section's table.
