# Spec: Forms

Part of the spec for Accountable. Read [`docs/spec.md`](../spec.md) first: it has the overview, the index of these area files and what's not included. Section numbers (§) and requirement IDs are the same across the whole spec, so a reference like §4 or R-RUN-7 may point to another area file; the index in `docs/spec.md` says which.

Each requirement has an ID so plans and tests can refer to it.

### 2.4 Forms

- **R-FORM-1** Forms open in a panel that slides in from the right, over the page. The panel has a title ("New deal", "Edit deal"), the fields, and Save and Cancel buttons. It opens with focus on its first field. Esc and Cancel close it without saving; a click outside the panel doesn't. Esc inside an open search list (such as Organization or Main contact) closes only the list. If anything has been typed, closing asks "Discard changes?" first.
- **R-FORM-2** Fields:
  - Organization: Name\*, Website, Industry (a list with the option to type a new one), Notes (several lines).
  - Contact: Name\*, Email, Phone, Job title, Organization (a searchable list, optional), Status\* (Lead, Qualified, Customer; default Lead).
  - Deal: Name\*, Organization (searchable, optional), Main contact (searchable, optional; once an organization is chosen, it lists that organization's contacts first), Stage\* (default New, or the column it was added from), Value\*, Probability (%), Close date.
  - Activity: Type\* (Note, Call, Email), Description\*, When\* (date and time, default now), Follow-up date (optional), Done (shown only when there's a follow-up date).
  - Fields marked \* are required.
- **R-FORM-3** A deal's Probability fills in with the stage's usual probability when the stage is chosen. The user can change it before saving. Changing the stage later fills in the new stage's usual probability again.
- **R-FORM-4** Value must be a number of 0 or more, entered in whole dollars and shown as `$12,500`. Probability must be a whole number from 0 to 100.
- **R-FORM-5** Email must look like `name@domain.tld`. Website must look like a web address, and `acme.com` is saved as `https://acme.com`.
- **R-FORM-6** A field that fails shows a short message under it, such as "Enter a name" or "Enter an email like name@company.com". Save doesn't send the form until the errors are fixed, and focus moves to the first field with an error. The backend checks the same rules and rejects bad data with a 422 error, whose message the form shows.
- **R-FORM-7** Every field has a visible label. Required fields are marked, and the mark is announced to screen readers.
