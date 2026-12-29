# Decisions for slice C22, pull request 1 of 2: API (batch s-C22-api)

Handed to every child of the batch with `--decisions <this file>`. A child applies what is written
here without asking, and asks about everything else.

Batch `s-C22-api` runs slice C22 (`epic-11-12-execution-slices.md`, "Stored filters and editor"), branch `claude/s-C22-api` from `master` 120233c. Root session title `root C22 2026-12-29`.
Start condition checked by the root on 2026-12-29: `resolve-slice` accepts C22; Stories 16.1, 16.4, 16.5 and 15.3 are `done`; rows 16.6 and 16.8 are `backlog`.

## For every story in this batch

- Scope is slice C22. This batch is **Story 16.6** only (backend API). **Story 16.8** (web) is a second batch and pull request, started only after this one is merged and its `deploy-infrastructure` job is green. (scope: owner, 2026-12-29, root session command; split: `scout-shared-contracts.md` section 12 "API before web" and 16.8 "Depends on: 16.6 (API deployed)", applied by the root)
- No web change in this batch except the regenerated, committed GraphQL types file. No new `.graphql` document in `apps/web`. The legal documents under `apps/web/content/legal/` are the exception when a trigger of `CLAUDE.md` section 8 applies. (root, applying the split above; `CLAUDE.md` section 8)
- The data structure conventions come first: every shape and name comes from `scout-shared-contracts.md`. (owner, 2026-12-25, `decisions/s-C19.md`)
- The owner accepted the defaults of section 13 of the shared contracts. (owner, 2026-12-25)
- Only a place the user picks by hand is stored, never the current position. (owner, 2026-12-25)
- An account is not a part of a Scout filter. (owner, 2026-12-25)
- A code review that asks how to handle its `patch` findings is answered "Leave as action items". (owner, 2026-12-04, `root-consultant-spec.md` section 11.1)
- The repository is public: no real post URLs, captions, account or event names, keys, tokens or database URLs in any committed file or pull request text. (`CLAUDE.md` section 5)
- A child never merges, and the script runs without `--merge`. A merge to `master` deploys production; the owner approves each merge of a code pull request. (`epic-11-12-execution-slices.md`, "Each slice is one batch and one pull request")

## Shared references

- `_bmad-output/planning-artifacts/scout-shared-contracts.md`, headings "1. Conventions", "2. What exists and is reused", "3.1 `scout_filters`", "4. Shared types", "5. Domain", "7. API", "11. Who owns which file", "12. Order of merging", "13. Defaults, accepted by the owner (2026-12-25)"
- `_bmad-output/planning-artifacts/festgrid-architecture-spine.md`, headings "AD-70" to "AD-75"
- `_bmad-output/planning-artifacts/epic-readiness/epic-16-readiness.md`
- `_bmad-output/project-context.md`; `_bmad-output/project-rules/backend-database.md`, `security.md`, `testing.md`
- `_bmad-output/implementation-artifacts/deferred-work.md`: the entries that name Story 16.6 or `scout_filters` (grep; do not read the whole file)

## Story 16.6

- Also read: `scout-shared-contracts.md`, headings "3. Database", "4. Shared types", "5. Domain" and "7. API"

### Legal documents and legal version, 2026-12-29 (owner)

- The Terms and Privacy documents (both languages) change with **Story 16.8**, the web pull request, not in this API pull request. Story 16.6 records `Legal docs: no change` in its Completion Notes with this reason, and the change is a task for Story 16.8. (owner, 2026-12-29, question of the root session)
- `CURRENT_LEGAL_VERSION` is **not** raised for Scout filters; only the documents' `lastUpdated` changes, in Story 16.8. (owner, 2026-12-29, question of the root session)

### Relayed answer 2026-12-29 (owner)

- Question: Story 16.6 (API half, no screen yet) stores a new kind of data about users: Scout filters, which can hold a place the user picked by hand (label, coordinates, radius), and it deploys before any page can create one. Under CLAUDE.md section 8 this is a trigger for the Terms and Privacy Policy (a new table with data about users, a stored picked place). When should the four legal files (privacy and terms, English and Indonesian) change?
- Answer: With the web pull request, Story 16.8 (Recommended)
- Request: 9d755c9c-3e79-4dba-b728-6c19728867a1#1

### Relayed answer 2026-12-29 (owner)

- Question: Should Story 16.6 or 16.8 raise CURRENT_LEGAL_VERSION (packages/domain/src/consent/legal-version.ts, now 1)? Raising it makes every user accept the Terms again. Section 8 says to raise it only for a material change such as what data is collected. Scout filters store a new kind of data (a hand-picked place and the user's filter choices), but only for users who create a filter.
- Answer: Do not raise it; lastUpdated only (Recommended)
- Request: 9d755c9c-3e79-4dba-b728-6c19728867a1#2

### Gate and error order, 2026-12-29 (owner)

- Pre-Coding Approval Gate of Story 16.6: approved as written. (owner, 2026-12-29, question of the root session)
- On create, when the user is over the cap **and** the saved location is missing, the answer is `SCOUT_FILTER_CAP_REACHED`; the cap check runs before the saved-location check. (owner, 2026-12-29, question of the root session)

### Story 16.6 after the second review, 2026-12-29 (owner)

- Fix every open patch of "Review Findings (round 2)" (3 items) in one fix session, with **no further story review**, then mark Story 16.6 `done` in the story file and `sprint-status.yaml`. The end-of-slice review and CI check the result. (owner, 2026-12-29, question of the root session)

## Run closed, 2026-12-29 (root)
- Pipeline reached DONE: Story 16.6 `done`; slice review round 1 `clean`. Lint and build passed; the full test suite passed (13 of 13 tasks) after the last fix (12b6c91).
- `origin/master` (17 commits) was merged after those checks; tests on the merged tree were not run locally, CI on the pull request runs them.
- Still open in this slice: Story 16.8 (batch `s-C22-web`), after the pull request of this batch is merged and `deploy-infrastructure` is green. It carries the Terms and Privacy change of the owner's answer above.
- Deferred: backlog rows `FIND-261229-2os` and `FIND-261229-rk1`.
- Usage: see the message of the commit that added this section.
