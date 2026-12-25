# Slice review 1 of C14 (Stories 15.2 and 15.4)

Diff: `git diff origin/master...HEAD` (49 files). Reviewers: Blind Hunter, Edge Case Hunter, Acceptance Auditor (separate subagents). Rules read (this session): `_bmad-output/project-context.md`, `project-rules/backend-database.md`, `security.md`, `testing.md`. Each of the three reviewers reported the same four files as read. Owner decisions applied from `mailbox/context/C14_review1.md`: nothing in it covers a finding below; it confirms that nothing under `packages/domain/src/discovery` belongs to this batch.

No change to `Query.events` was found: the moved field map, order and visibility text is verbatim and pinned by tests (not compared by a before/after SQL run).

## Patches

1. `apps/backend/src/lib/discovery/read-pipeline.ts:169-170` (`resolveStoredBucket`): the switch check runs before the signed-out branch (`if (personalized === false || !isDiscoveryPersonalizationOn()) return null; if (!userId) return readAnonymousBucket(...)`). AD-69 rule 1 says "The anonymous bucket and view history are not under [the switch]"; FR154 and AD-67 rule 3 build and serve the anonymous bucket while the switch is off, which is the state the product ships in until the counsel review. Why it matters: when Story 15.6 fills `readAnonymousBucket`, a signed-out visitor still gets `DATE` until someone edits this file, which AC 11 said 15.5 and 15.6 would not have to do. Today `readAnonymousBucket` returns `null`, so the reorder changes no behaviour. Fix: test `personalized === false`, then the signed-out branch, then the switch for signed-in users only; add a test with the switch off and a signed-out caller. (Not covered by the story's closed review items.)
2. `apps/backend/src/schema/discovery.test.ts:47-55` (`DISCOVERY_QUERY` selects only `id`, `eventName`): nothing runs the real client selection through `Query.discovery`: `hydrate` (schedules batch with `path: ['items','schedules']`, highlight attach), the `virtualFields` (`isFavorited`, `favoriteCount`, `isAddedToCalendar`) built from `conditions.fieldMap`, and `EVENT_FIELD_DEPENDENCIES` for `fromPrice` and `eventTiers`. A wrong path or a missing dependency reaches production unseen, and the card requests all of them. Fix: one test with the event-card selection for a signed-in user (stored and date source). Also correct the "at most 6 statements" figure in the story plan and `docs/infrastructure/2-backend.md`: schedules and highlight add statements (up to 8 for a card query).
3. `apps/backend/src/schema/discovery.test.ts:180,240` (window-parity tests are signed out only): the signed-in path adds `isReportedByCurrentUser = false` and the stored viewer zone; neither is tested against `Query.events`, and no test shows that a reported event stays out of every Discovery source (AC 6, FR148). Fix: add a signed-in parity case and a reported-event case.

## Decisions needed

None.

## Deferred

Written to `deferred-work.md` under "Deferred from: slice review of C14 (stories 15.2 and 15.4) (2026-12-25)" and registered as `FIND-261225-ov0` (one row, `impact: internal`, `effort: s`; check 17 clean, the row appears only in the board-wide truth-debt list shared by every older row):
- `read-pipeline.ts:168-180,232-249`: `resolveStoredBucket` and the `first` branch are the shared edit point of 15.5 (missing row builds inline, so `null` stops meaning DATE), 15.6 and 15.12 (`StoredDiscoveryBucket.source` cannot express `MERGED`); these will collide.
- `load-candidates.ts:54-60`: no row cap, `venues` not de-duplicated, month rows not candidates of a bounded window, `start_date` of a month row is its first day while the list sorts by its last, lateral pick adds an `s.id` tie-break the list order lacks and the default-order pick is written twice with no comparing test.
- `read-pipeline.ts:124`: a NULL element in a stored `uuid[]` makes `::uuid[]` fail (no NULL CHECK in migration 0113); the 600 cap lives in three places with no tying test.
- `resolvers.ts:108` and `event-list-conditions.ts:17`: `UUID_PATTERN` defined twice; the stored-timezone lookup of `Query.discovery` copies the `Query.events` block; two merge-chain CTEs share one depth cap by convention only.
- `discovery-read-pipeline.ratchet.test.ts:44-48`: the Not interested check is a presence regex on the whole file (the import satisfies it) and the order check is source order; it does not pin that `loadDatePage`, `survivingIds` and the count use `conditions.where` (AD-69 rule 5).

## Dismissed

- `read-pipeline.ts:222-226`, `ids` call ignores `limit` and `offset`, `ids: []` is an empty page, `source` is `OWN` without a settings read: closed by the per-story review (spec, disclosed in the story file).
- `read-pipeline.ts:236-247`, `hasMore` false on a stored first call, `totalCount` counts the whole window, `totalCount` 0 on `ids` and continuation: AC 4 and AC 5, closed by the per-story review.
- `read-pipeline.ts:168-180`, `readDiscoverySettings` and `readAnonymousBucket` outside the try/catch, `stale` always false, `for_day` unread: closed (the spec guards the bucket read only; 15.5 wires staleness).
- `read-pipeline.ts:66-70,228-231`, `excludeIds: []` is a continuation, the 1,000 `excludeIds` cap against 600 stored, `offset` with `excludeIds`: AC 2 and AC 4.
- `auth-surface.ratchet.test.ts`, `Query.discovery` in `PUBLIC_ROOT_FIELDS` instead of `OPTIONAL_AUTH_ROOT_FIELDS`: closed in the 15.4 review (the ratchet requires `requireAuth` in a branch for an OPTIONAL entry); same reason text and AD source, behaviour as approved.
- `env.ts:347,356` comment "Notifier carries no `BACKEND_PORT`": the stack sets `BACKEND_PORT` on several functions, not verified for the Notifier; a comment with no behavioural effect.
- `0113_tricky_umar.sql:66-67` unguarded `ADD COLUMN` and the hand-written `DESC` history index missing in `schema.ts`: drizzle runs a migration in one transaction, and the `schema.ts` comment documents the builder approximation.
- `discovery.test.ts:341-372`, query-count assertions are upper bounds: stated design of the test; exact in-flight concurrency is not asserted, and the pipeline has no `Promise.all`.
- `UserSettings.personalizationAvailable` exposes only the server switch: the per-user flags are read by 15.9 and 15.10.
- 15.2 AC 5 reading the flags only on a first call: reminder for 15.9 and 15.10, no defect in this slice.

Result: patches
