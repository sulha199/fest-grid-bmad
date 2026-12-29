# Decisions for slice C22, pull request 2 of 2: web (batch s-C22-web)

Handed to every child of the batch with `--decisions <this file>`. A child applies what is written
here without asking, and asks about everything else.

Batch `s-C22-web` runs slice C22 (`epic-11-12-execution-slices.md`, "Stored filters and editor"), branch `claude/s-C22-web-preview` from `master` a022dd1. Root session title `root C22 2026-12-29`.
The API half (batch `s-C22-api`, pull request 552, merge feb2cf0) is merged, and its `Deploy Infrastructure to AWS` job passed on 2026-12-29 06:48Z. Its decisions are in `decisions/s-C22-api.md`.
Start condition checked by the root on 2026-12-29: Stories 16.6 and 16.7 are `done`; row 16.8 is `backlog`.

## For every story in this batch

- Scope is **Story 16.8** (web) only. Story 16.6 is done: do not rebuild the API; a change to it is made only where an acceptance criterion of 16.8 cannot be met without it. (`scout-shared-contracts.md`, section 12, "API before web")
- The data structure conventions come first: every shape and name comes from `scout-shared-contracts.md`. (owner, 2026-12-25, `decisions/s-C19.md`)
- The owner accepted the defaults of section 13 of the shared contracts. (owner, 2026-12-25)
- Only a place the user picks by hand is stored, never the current position. (owner, 2026-12-25)
- An account is not a part of a Scout filter. (owner, 2026-12-25)
- Every UI story of Epic 16 follows the UX design `ux-festgrid-2026-12-25`, whose prototype the owner approved. (`epics.md`, Epic 16, "UX")
- A code review that asks how to handle its `patch` findings is answered "Leave as action items". (owner, 2026-12-04, `root-consultant-spec.md` section 11.1)
- The repository is public: no real post URLs, captions, account or event names, keys, tokens or database URLs in any committed file or pull request text. (`CLAUDE.md` section 5)
- A child never merges, and the script runs without `--merge`. A merge to `master` deploys production; the owner approves each merge of a code pull request. (`epic-11-12-execution-slices.md`, "Each slice is one batch and one pull request")
- The branch name ends in `-preview`, so a push costs one Vercel deployment: group commits into one push. (`CLAUDE.md` section 7)

## Shared references

- `_bmad-output/planning-artifacts/scout-shared-contracts.md`, headings "1. Conventions", "2. What exists and is reused", "4.1 `scout.ts`", "5. Domain", "7.1 GraphQL", "8. Web", "9. Analytics", "10. Translations", "11. Who owns which file", "13. Defaults, accepted by the owner (2026-12-25)"
- `_bmad-output/planning-artifacts/epics.md`, heading "Story 16.8: Create and edit a filter"
- `_bmad-output/planning-artifacts/ux-designs/ux-festgrid-2026-12-25/` (`EXPERIENCE.md`, `mockups/`)
- `_bmad-output/planning-artifacts/festgrid-architecture-spine.md`, headings "AD-70" to "AD-75"
- `_bmad-output/planning-artifacts/epic-readiness/epic-16-readiness.md`
- `_bmad-output/project-context.md`; `_bmad-output/project-rules/frontend-ui.md`, `testing.md`, `security.md`
- `_bmad-output/implementation-artifacts/deferred-work.md`: the entries that name Story 16.8 (grep; do not read the whole file)

## Story 16.8

- Also read: `scout-shared-contracts.md`, headings "8.1 Documents and mapping" and "8.4 Component props"

### Legal documents and legal version, 2026-12-29 (owner)

- The Terms and Privacy documents (both languages) change **in this pull request** for Scout filters (a new kind of data about users, including a place picked by hand), and all four files get a new `lastUpdated`. Describe only what is built and reachable. (owner, 2026-12-29, question of the root session; `CLAUDE.md` section 8)
- `CURRENT_LEGAL_VERSION` is **not** raised for Scout filters. (owner, 2026-12-29, question of the root session)

### Deferred items that Story 16.8 takes (from `deferred-work.md`, applied by the root)

- A stored place whose saved-location id is `null` makes the user pick it again, or Save always fails. (deferred from Story 16.1's review)
- The first caller of the coming-soon popup adds the browser-level a11y and popup scenarios, the switch-track contrast pair and the focus-back a11y case listed under "slice review of C20 (Story 16.5 part B)".
- With the first surface of the popup, re-check the Privacy text: the three `coming_soon_*` analytics events in section 2, and the retention line that says the entry goes when the account is deleted while there is no self-service account deletion. (same entries)

### Gate approval, 2026-12-29 (owner)

- Pre-Coding Approval Gate of Story 16.8: approved as written, including: the bell is left out and built in Story 16.11 (contracts 8.4 edited), the `ChoiceChips` core primitive, the optional `footer` of `ResponsiveSheet`, no request on an unchanged edit, an `aria-disabled` Save, and the `test-scout-editor` fixture page. (owner, 2026-12-29, question of the root session)

### Gate approval 2026-12-29

- Pre-Coding Approval Gate: approved by the owner on 2026-12-29.

## HOLD 2026-12-29: row of Story 17.3

- The dev step of Story 16.8 was held because the row of Story 17.3 went `backlog` to `in-progress`. Checked: the row equals `origin/master`; it is another session's claim (pull request 554), brought in by a merge of master, and this batch did not edit it. Accepted with `--accept-held 17.3` under the owner's rule of 2026-12-24 (`decisions/s-C6-partb-api.md`; applied by the root).

### Story 16.8 after the second review, 2026-12-29 (owner)

- Fix every open patch of "Review Findings (round 2)" (11 items) in one fix session, including running the browser tests, with **no further story review**, then mark Story 16.8 `done` in the story file and `sprint-status.yaml`. The end-of-slice review and CI check the result. The two deferred items stay deferred (`FIND-261229-yvn`). (owner, 2026-12-29, question of the root session)

### Merge of master at the end of the run, 2026-12-29 (owner)

- The five conflicts with `origin/master` (Stories 17.2 and 17.3) are resolved as follows: both privacy files keep both changes of the "Usage analytics" paragraph (the new sign-out sentences of 17.2 and the added `coming_soon` sentence of 16.8); `sprint-status.yaml` keeps 16.8 `done` and the later timestamp; `deferred-work.md` keeps both sides; the story file of 16.8 keeps the branch version (`master` holds only its early checkpoint). Lint, build and tests run again on the merged tree. (owner, 2026-12-29, question of the root session)

## Run closed, 2026-12-29 (root)
- Pipeline reached DONE: Story 16.8 `done`; slice review round 1 `patches` (8), all applied in the one fix round and not re-reviewed.
- After the fix round: lint and build passed, and the full test suite passed (13 of 13 tasks) on the tree with `master` merged in (86ffef3). The browser (Playwright) scenarios were not run again after the fix round; CI on the pull request runs them.
- `master` was merged twice more; the second time only `backlog.yaml` conflicted and both sides were kept (owner's rule of 2026-12-24, `decisions/s-C6-partb-api.md`). Tests were not run again after that last merge.
- Not done: the comparison of the editor with mockup 01 by eye. No pull request yet.
- Deferred: backlog rows `FIND-261229-yvn` and `FIND-261229-tvg`.
- Usage: see the message of the commit that added this section.
