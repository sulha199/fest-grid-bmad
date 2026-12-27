# Decisions for batch s-C17-api (slice C17, pull request 1 of 2: API)

Handed to every child of the batch with `--decisions <this file>`. A child applies what is written
here without asking, and asks about everything else.

Batch `s-C17-api` runs slice C17 (`epic-11-12-execution-slices.md`, Epic 15 wave 3, lane A), branch `claude/s-C17-api` from `master` 99a5a4e. Root session title `root C17 2026-12-26`.
Start condition checked by the root on 2026-12-26: slices C15 and C16 are merged, rows 15.7 to 15.10 on `origin/master` are `backlog`, and Story 12.6 is `done`.

## For every story in this batch

- Scope is the API pull request of slice C17: **the API parts of Stories 15.8, 15.9 and 15.10 only**. Story 15.7 has no API part (`personalizationAvailable` and `refreshDiscoveryBucket` are already in the schema) and is not in this batch. All web work of Stories 15.7 to 15.10 is batch `s-C17-web`, a second pull request, started only after this one is merged and its `deploy-infrastructure` job is green. (slice manifest "API pull request before the web one"; spine AD-69 rule 5; applied by the root)
- The story file holds the whole story. The web tasks stay unchecked for batch `s-C17-web`. (root, applying the split above)
- No web change in this batch except the regenerated, committed GraphQL types file. No new `.graphql` document in `apps/web`. (root, applying the split above)
- `discovery-shared-contracts.md` holds the shared types, signatures, names, file owners and merge notes. Read it before a story file is written and before code. A story may add to a shape there; it may not rename, retype or duplicate one. When it and the spine disagree, the spine wins. (that document, introduction)
- A conflict listed in table 6.3 of `discovery-shared-contracts.md` is resolved without asking; a conflict that is not in the table goes to the owner. (owner, 2026-12-25, section 7)
- The repository is public: no real post URLs, captions, account or event names, keys, tokens or database URLs in any committed file or pull request text. (`CLAUDE.md` section 5)
- The root merges the code pull request of each batch (API first, then web) once every required check is green and no review item is open. A merge to `master` deploys to production. A child never merges, and the script runs without `--merge`. (owner, 2026-12-26, question of the root session)
- A code review that asks how to handle its `patch` findings is answered "Leave as action items": the reviewer never applies patches, the author lane fixes them in the follow-up round. (owner, 2026-12-04, `root-consultant-spec.md` section 11.1; applied by the root)
- Status after dev: in-progress
- Status after review: in-progress

## Shared references

- `_bmad-output/planning-artifacts/discovery-shared-contracts.md`, sections 2.3 to 2.6, 3, 4.5, 5 and 6
- `_bmad-output/planning-artifacts/epics.md`, heading "Epic 15: Personalized Discovery" and the story's own heading
- `_bmad-output/planning-artifacts/festgrid-architecture-spine.md`, headings "AD-64" to "AD-69"
- `_bmad-output/planning-artifacts/epic-readiness/epic-15-readiness.md`
- `_bmad-output/planning-artifacts/prds/festgrid-prd-2026-07-10-2047/prd.md`: grep FR148 to FR156 and read only those sections (the file is about 200 KB)
- `_bmad-output/project-context.md` and the area rule files `_bmad-output/project-rules/backend-database.md`, `security.md` and `testing.md`
- `_bmad-output/implementation-artifacts/deferred-work.md`: the entries that name Story 15.9 (or 15.8, 15.10)

## Story 15.8

- This batch builds the API part only: `setNotInterested(eventId, value)` and what every Discovery read needs so that a marked event stays out, the control arm included. The menu, Undo, the prototype and `frontend-ui.md` are batch `s-C17-web`. (root, applying the split above)

### Gate approval 2026-12-26

- Pre-Coding Approval Gate: approved by the owner on 2026-12-26, as written, with the four points the decider could not cite: the return semantics of the mutation, a repeat mark keeps its `created_at`, no per-user cap on marks, and a marked merge loser and its winner counting twice stays open. (owner, 2026-12-26, question of the root session)

### Relayed answer 2026-12-26 (delegate: decider)

- Question: Story 15.8 API review: the pull request changes apps/web/src/features/events/EventDetailWrapper.test.tsx (the contact-options test handler becomes async with a 300 ms delay, a flake fix unrelated to Not interested). The batch decisions say no web change except the generated types file. What should happen to it?
- Answer: Move it out
- Source: _bmad-output/specs/ritual-session-orchestrator/decisions/s-C17-api.md#For every story in this batch
- Request: 45664bd1-d863-40fb-a3d3-d2c4934a8aea

### Relayed answer 2026-12-26 (delegate: decider)

- Question: How would you like to handle the 3 patch findings for Story 15.8? (1) the race in setNotInterested(true) that can return false for an existing mark: rewrite the CTE to return whether the live event exists; (2) revert the EventDetailWrapper.test.tsx edit (your answer above); (3) keep the story's File List in step.
- Answer: Apply every patch
- Source: _bmad-output/specs/ritual-session-orchestrator/decisions/s-C17-api.md#For every story in this batch
- Request: 427a54a3-fd2e-4f11-81b7-ee6765f96191

## Story 15.9

- This batch builds the API part only: `nextDiscoveryBatch`, the record of `discovered_ids` inside `recordDiscoveryRead`, and the ranking use of it on the next build. The client batch calls are batch `s-C17-web`. (root, applying the split above)
- The label of a signed-in `ids` call is `DATE` when personalization is off, with the access check on every call. This settles the open entry of `deferred-work.md` about `source: OWN` for `ids` calls. (`discovery-shared-contracts.md`, section 2.3)
- The duplicate user-settings read is folded this way: `readDiscoveryPage` returns whether personalization is on for the caller, and `Query.discovery` passes it as one added property in the same `recordDiscoveryRead` call. This changes the line that `discovery-shared-contracts.md` 2.6 says does not change; the contract text is updated to match in the same story. (owner, 2026-12-26, question of the root session)

### Relayed answer 2026-12-26 (owner)

- Question: Story 15.9 must "fold into the settings read" the duplicate user-settings read that `recordDiscoveryRead` repeats after `readDiscoveryPage` (deferred-work entry of the 15.5 review; it gets worse in 15.9, because the new signed-in `ids` label check reads the setting on every call). But `discovery-shared-contracts.md` 2.6 says "the resolver line does not change". How should the story fold it?
- Answer: Pass the result (Recommended)
- Request: d5f03ce7-7f80-4eb4-8cbb-85412f0f0652

### Gate approval 2026-12-26

- Pre-Coding Approval Gate: approved by delegate: decider on 2026-12-26. Source: _bmad-output/specs/ritual-session-orchestrator/decisions/s-C17-api.md#Story 15.9

### Gate points confirmed by the owner 2026-12-26

- The decider approved the gate of Story 15.9 citing this section, which did not cover these points; the owner then accepted them as written: a repeated id moves to the newest end of `discovered_ids`; the next batch excludes the pinned ids before ranking, winners of merged events included; `recordDiscoveryRead` uses two statements; a batch that comes back empty still uses a batch slot. (owner, 2026-12-26, question of the root session)

### Relayed answer 2026-12-26 (owner)

- Question: The second review left patch items. Run one extra follow-up round?
- Answer: Yes, one extra follow-up round and a third review, then stop (owner, --extra-followup).
- Request: extra-followup-15.9

## Story 15.10

- Pre-Coding Approval Gate: approved by the owner on 2026-12-26, with the four points no source settled: `inputs_changed_at` is set only when the value changes; the settings write and the reset work with the server switch off; a reset leaves the personalization setting and the budget columns alone; logs hold no counts. (owner, 2026-12-26, question of the root session)

- A read that finishes just after a reset must not refill the record: the `discovered_ids` write in `record-discovery-read.ts` is skipped, in the same statement, when `reset_at` is later than the read's `now`; one test. (owner, 2026-12-26, question of the root session)

- This batch builds the API part only: the `personalizationEnabled` field on the settings query and input, the delete of the bucket in the same change, `inputs_changed_at`, and `resetPersonalization`. The panel, the translations, the analytics event and the legal and privacy text are batch `s-C17-web`. (root, applying the split above)

### Relayed answer 2026-12-26 (owner)

- Question: Story 15.10 (`resetPersonalization`, API part): `deferred-work.md` (Story 15.9 entry) says a Discovery read that finishes just before a reset can write its returned cards (at most 50 ids) into `user_discovery_state.discovered_ids` just AFTER the reset cleared it, so the user's "discovered" record is not really empty after a reset. The write in `record-discovery-read.ts` has no `reset_at` check today. It compares nothing, while the bucket writer already refuses a build whose inputs were read before `reset_at` (AD-64 rule 4). How should Story 15.10 handle it?
- Answer: Guard the write by reset_at (Recommended)
- Request: ad966715-de7c-4ea9-8233-44aba14746fd

### Relayed answer 2026-12-27 (owner)

- Question: The second review left patch items. Run one extra follow-up round?
- Answer: Yes, one extra follow-up round and a third review, then stop (owner, --extra-followup).
- Request: extra-followup-15.10

## HOLD 2026-12-26: rows of Stories 15.12 and 16.7

- The pipeline held the dev step of Story 15.9 because these two rows went `backlog` to `in-progress`. Checked: they are the claims of other sessions on `origin/master` (pull requests 493 and 492), brought in by the merge of master; both rows equal `origin/master` and this batch did not edit them. Accepted with `--accept-held 15.12,16.7` under the owner's rule of 2026-12-24 (`decisions/s-C6-partb-api.md`; applied by the root).

## Story 15.9: what did not run after the extra round, 2026-12-26

- The extra follow-up round was committed (`8bd0a22`), then the pipeline's test check stopped on one failing test (`profile-lookup-attempts-store.test.ts`, `budgetMs` 24999 instead of 25000; backlog FIND-261226-rh6). On the resume the pipeline treated Story 15.9 as finished: **the third review did not run and the test check was not repeated.** The end-of-slice review and CI on the pull request cover the follow-up commit. (root, a fact of the run, not an owner decision)

- The owner accepted the end-of-slice review and CI as enough for the last fix of Story 15.9; no separate third review. (owner, 2026-12-26, question of the root session)

## Story 15.10: after the third review, 2026-12-27 (owner)

- Fix the three open items of "Review Findings (round 3)" in one small session, with no further review. The end-of-slice review and CI check the result. Story 15.10 stays `in-progress` (its web part is batch `s-C17-web`). (owner, 2026-12-27, question of the root session)

## Slice C17: after the second slice review, 2026-12-27 (owner)

- Add the two missing tests of `slice-ledgers/C17-review-2.md` (Patches 1 and 2) in one small session, with no further review, then open the API pull request. CI checks the result. (owner, 2026-12-27, question of the root session: "do it")

## Slice C17: merge of master into the API branch, 2026-12-27 (owner)

- Resolve the conflicts by keeping both sides, re-count the pinned statement numbers on the merged code, run the tests, open the API pull request and merge it once the checks are green. (owner, 2026-12-27: "do it. i delegate to you. don't ask me again unless it's important decision")
