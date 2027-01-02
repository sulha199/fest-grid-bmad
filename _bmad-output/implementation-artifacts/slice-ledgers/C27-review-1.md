# Slice C27 review, round 1

Scope: whole slice (Story 18.1 only), `git diff origin/master...HEAD`. Reviewers: Blind Hunter, Edge Case Hunter, Acceptance Auditor (separate subagents).
Rules read: this session: `_bmad-output/project-context.md`, `project-rules/backend-database.md`, `security.md`, `testing.md`. Each of the three reviewers reported reading those same three area files (backend-database, security, testing).
Owner decisions file (`C27_review1.md`) read: it covers the `schedules.title` Scout-catalogue count (applied, verified in trigger, `CATALOGUE_CHANGE_COLUMNS` and test) and accepting the API/web deploy gap (18.2, not this diff). It does not cover the AC 6 performance figures.
Single-story slice: no cross-story contradiction or duplicated mechanism found. Shared surfaces (migration 0121 + journal, `Query.events` resolver) checked: trigger column list, `CATALOGUE_CHANGE_COLUMNS` and the test agree; every `buildEventFieldMap` caller agrees with its outer `activeOnly`.

## Patches

- [ ] `docs/infrastructure/3-database.md:131`: the "Triggers" bullet lists `trg_schedules_catalogue_update` without `title`. Migration 0121 recreates it with `title`, and the line says a test compares the list with the triggers. Add `title` to the list.
- [ ] `_bmad-output/planning-artifacts/festgrid-architecture-spine.md:4253` (AD-77 rule 6): says the old `NOT (... OR location ILIKE ...)` left out events with no location. The story's finding and the parity test (`event-text-search.db.test.ts`, ~253-259) show `events.location` is NOT NULL, so "no location" is `''` and the old form kept it too. Correct rule 6 (and check the AD-77 "Cost" paragraph and AC 5 wording for the same claim).
- [ ] `packages/graphql-select/drizzle-where.ts:80`: a `containsCondition` field with an operator other than `contains` (`eq`, `ne`, `in`, `notIn`) returns `undefined`, so the leaf is dropped. In an `and` the filter vanishes and results widen; `not[textSearch ne x]` loses all parts and negates nothing. Fail closed (`sql\`false\``) or throw a bad-input error, and add a test.
- [ ] `_bmad-output/implementation-artifacts/18-1-answer-a-text-search-over-every-schedule-name-and-performer.md:203` ("Completion Status"): says "Implemented; in review" while the header and `sprint-status.yaml` say `done`. Align.
- [ ] `apps/backend/src/lib/events/event-list-conditions.ts:76`: the old one-line `/** The field map of the DSL ... */` block is left directly above the new `/** Story 18.1 ... */` block. Merge into one doc block.
- [ ] AC 6 baseline (owner, 2027-01-02: measure first): time the old `or` leaves against the new `textSearch` leaf on the same `seed:volume` data (rare, common and two-character word), record both in the story's Completion Notes, and correct the AD-77 "Cost" paragraph in the spine to the measured numbers. If the new leaf is materially slower than the old one, ask the owner. See the decisions file.

## Decisions needed

Resolved by the owner on 2027-01-02: option (a), carried out by the last patch item above.

- AC 6 performance evidence, `18-1-...md` Completion Notes (AC 6) and AD-77 "Cost" paragraph in the spine. Measured: 704 ms for a common word (Seq Scan on `events`) and 797 ms for a two-character word, at about 30,000 events. No baseline of the old `or` leaves was measured. The spine says a common word costs about what it costs today and a 1-2 character word up to about 3x today (about 200 ms at 20,000 events), so 797 ms is about 4x that figure: the claim is unproven or contradicted. Only the rare word's plan names its indexes. The owner's decisions file does not cover this. Options: (a) run a baseline of the old leaves on `seed:volume` and compare; (b) the owner accepts the measured numbers in writing and the spine Cost paragraph is corrected to them; (c) change the design (for example a minimum word length for the indexed path).

## Deferred

Registered: `deferred-work.md` section "bmad-code-review slice C27, Story 18.1 (2027-01-02)", backlog row `FIND-270102-tab` (one row for the batch; all low, none breaks an AC).

- `apps/backend/src/lib/events/event-text-search.db.test.ts`, `event-text-search.test.ts`: no CI test asserts the planner uses the three new trigram indexes (partial-index predicate match, expression-index match); only the manual `explain-events-queries.ts`. Dropping the predicate would keep every test green and fall back to a seq scan. (Blind Hunter 1, Acceptance Auditor 3)
- `apps/backend/src/lib/events/event-text-search.ts:28`: `%`, `_` and `\` in the word are not escaped; a word of `%` or `_` matches every row and runs four scans on the hottest endpoint. Story records it as parity with the old leaves, out of scope. The word is also not trimmed and has no length cap (`" foo"` misses `"foo bar"`). (Blind Hunter 5, Edge Case Hunter 2, 3)
- `apps/backend/src/lib/events/event-text-search.test.ts:64-86`: the source-scan ratchet matches only `buildDrizzleWhere(x, ident)`; the `noTextSearch` canary tests `buildDrizzleWhere`, not the ratchet. `catalogue-version.columns.test.ts:65` `EXTRA_READ_FIELDS` is a hand-kept list. (Blind Hunter 8, Acceptance Auditor 5, Edge Case Hunter 6)
- `apps/backend/src/lib/events/event-text-search.db.test.ts` (AC 5/7 parity, last lines): proves only that the new leaf is a superset of the old; it cannot fail if the new leaf over-matches. Add exact expected sets. (Blind Hunter 6)
- `packages/database/migrations/0121_keyword_search_indexes.sql:6-14`: `CREATE INDEX` is not CONCURRENTLY (write lock while building, same as 0065); `SET LOCAL` assumes a wrapping transaction and `RESET search_path` resets to the session default; no comment says why the IMMUTABLE wrapper over the STABLE `array_to_string` is safe for `text[]`. (Blind Hunter 2, 3, 4; Edge Case Hunter 4, 5)

## Dismissed

- `apps/backend/src/lib/events/event-text-search.ts:18-20`: replacing a line break with a space goes beyond the AD-77 rule 3 wording; recorded in the story as design decision 5, harmless.
- `apps/backend/src/lib/discovery/read-view-history.ts:79`: default `excludesDeletedEvents=false` is correct (selects by id list); only slower, not a finding.
- NULL handling (`ILIKE` on NULL columns, NULL array elements, empty arrays), `NOT IN` NULL trap (`events.id`, `schedules.event_id` are NOT NULL), schedules of a soft-deleted event (outer `activeOnly(events)` removes them, also under `not`): checked, correct.
- SQL injection: one bound pattern parameter per part, identifiers are literals of the file.
- Trigger column list vs `CATALOGUE_CHANGE_COLUMNS` parity, migration idempotency, journal `when` order: checked, correct.
- Legal docs (`no change` recorded) and architecture-diagram upkeep (no new service, queue, Lambda, scraper, database or library): correct.

Result: patches
