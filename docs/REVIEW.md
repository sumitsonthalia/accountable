# Review policy

Every change is reviewed against this policy before it merges. The reviewer reports its findings and doesn't change any code.

## Passes

Make a separate pass over every change for each of these:

- **Bugs:** the code does what it's meant to, including when something goes wrong.
- **Security:** no secrets or personal data are exposed, and nobody can do what they shouldn't. That includes settings in Supabase or Render the code relies on, such as Supabase's sign-ups being off: each is a deploy step in the spec, and the code checks it where it can.
- **Matches the spec and plan.md:** the change does what the spec (`docs/spec.md` and the area files in `docs/specs/` for the parts it touches) and the change's `docs/changes/<branch name>/plan.md` say, with nothing missing and nothing extra. If the change alters how the product works, the area files it affects, and `docs/spec.md` when its summary or index changes, are updated in the same change to match, with the section numbers and requirement IDs kept.
- **Follows STANDARDS.md:** the change's Python code follows the coding standards in `docs/STANDARDS.md`.
- **Described by the spec:** flag any code that the spec doesn't describe, whether it's new in this change or already there. Look in the area file in `docs/specs/` for that part of the product, using the index in `docs/spec.md` to find it.

## Important

An Important finding must be fixed before the change merges. A finding is Important if the change breaks behavior that should work, leaks data or breaks a rule in AGENTS.md.

## Nits

A nit is a small point, such as style or naming, that doesn't block the merge. This includes style and naming slips against `docs/STANDARDS.md`: they're nits, not Important, even though `AGENTS.md` points to it. Report at most five per review.