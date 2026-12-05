# Review policy

Every change is reviewed against this policy before it merges. The reviewer reports its findings and doesn't change any code.

## Passes

Make a separate pass over every change for each of these:

- **Bugs:** the code does what it's meant to, including when something goes wrong.
- **Security:** no secrets or personal data are exposed, and nobody can do what they shouldn't.
- **Matches spec.md and plan.md:** the change does what `docs/spec.md` and the change's `docs/changes/<branch name>/plan.md` say, with nothing missing and nothing extra.
- **Follows STANDARDS.md:** the change's Python code follows the coding standards in `docs/STANDARDS.md`.
- **Described by spec.md:** flag any code that `docs/spec.md` doesn't describe, whether it's new in this change or already there.

## Important

An Important finding must be fixed before the change merges. A finding is Important if the change breaks behavior that should work, leaks data or breaks a rule in AGENTS.md.

## Nits

A nit is a small point, such as style or naming, that doesn't block the merge. This includes style and naming slips against `docs/STANDARDS.md`: they're nits, not Important, even though `AGENTS.md` points to it. Report at most five per review.