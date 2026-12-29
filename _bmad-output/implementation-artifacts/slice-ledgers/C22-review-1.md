# Slice review C22, round 1

Scope: the whole slice, `git diff origin/master...HEAD` (31 files, about 2,600 lines). The slice holds one story, 16.6 (Save Scout filters for the account, API half). Per-story review (two rounds) had already run and is not repeated.

Rules read (this session): `project-context.md`, `backend-database.md`, `security.md`, `testing.md`. Reviewers: Blind Hunter, Edge Case Hunter and Acceptance Auditor each report reading the three area files. Decisions file `C22_review1.md` read; the tracked source `decisions/s-C22-api.md` also holds the owner's legal-documents answer (with Story 16.8, `CURRENT_LEGAL_VERSION` not raised), which is applied, not asked.

Cross-story note: with one story there is no shared surface changed by one story and used by another. The shared surfaces (GraphQL schema, resolvers, notifier sweep) were checked against 16.5 and 15.3 (reused `FeatureInterestChange`, `SoftDeleteAction`, last-step sweep pattern): no contradiction, no mechanism built twice.

## Patches

None.

## Decisions needed

None.

## Deferred

Written to `deferred-work.md` ("Deferred from: slice review C22 (round 1) (2026-12-29)") and registered as backlog row `FIND-261229-rk1` (internal, effort s).

- `apps/backend/src/schema/scout.test.ts:277` and neighbours: subtests share state (a later one reads `rowsOf(userA)[0]`, or assumes three active filters left by an earlier one), the unknown-enum assertion `!code?.startsWith?.('SCOUT')` is satisfied by any error code (the `data === undefined` and zero-row checks carry the proof), and the exact statement counts include BEGIN and COMMIT. Why deferred: tests pass and prove the rule; only a single-subtest run or a reorder misleads.
- `apps/backend/src/schema/resolvers.ts` (`scoutFilterNulIssues`): only U+0000 is refused up front; a lone UTF-16 surrogate may reach the driver and answers the generic `INTERNAL_SERVER_ERROR`. Why deferred: nothing is written or leaked; the answer is a fixed sentence.
- `apps/backend/src/lib/scout/delete-expired-scout-filters.ts` (`for (;;)` loop): no time budget; a huge backlog could hit the Lambda timeout and skip the count log. Why deferred: self-healing on the next run; same pattern as `deleteExpiredEventViews`.
- Story file text: the Completion Status line still says "Status review" (header says `done`), and the File List omits `backlog.yaml`, `deferred-work.md`, the ledger and the decisions file. Why deferred: documentation only.

## Dismissed

- `scout-filter-store.ts` (`updateScoutFilter`, `assertOwnActiveLocation` outside a transaction; stale `activeSavedLocationId`; `LOCATION_NOT_FOUND` before `NOT_FOUND`): AC 5 says update takes no lock; the list read maps a gone location to `null`; the location is the caller's own, nothing leaks. Closed in per-story review (round 2).
- `scout-filter-store.ts` (`changeScoutFilterDeletion`): restore of a filter older than 30 days the sweep has not yet removed. Contract 7.2 and AD-73 rule 6 give no rule for it; the sweep repeats its cutoff; closed in per-story review (round 2).
- `resolvers.ts` (`myScoutFilters` `limit` from the session role against the role under the lock): AC 3 says role from the session, no extra statement; display only, create and restore enforce with the locked role.
- `delete-expired-scout-filters.ts` `NaN` batch size: internal argument only.
- Position reuse after the sweep deletes the highest row: contract 7.2 silent, no unique key, ties broken by `id`.
- Soft-deleted users creating filters: `users` has no soft-delete column; `lockUserRow` finds the row or the story's gone-user error applies.
- `MAX_SCOUT_FILTERS_FREE_USER` of 0 or a non-number: already deferred as `FIND-261229-2os` by the story's review.
- Legal documents not changed with this API (Blind Hunter item 13): owner decision 2026-12-29 in `decisions/s-C22-api.md`, change is a task of Story 16.8. The residual window (API deployed before 16.8) is the owner's accepted risk.
- Stack test covers `dev` only (AC 12 variance), untested generic error mapper (AC 9, recorded in the story), brittle indent regex in `ci-wiring.test.ts` (same as neighbours), sweep not asserted against `DISCOVERY_PERSONALIZATION_ENABLED` (structural: the sweep takes no flag), scope additions from review rounds (UUID check, NUL refusal, user-gone mapping): consistent with the contract, no conflict.

Result: clean
