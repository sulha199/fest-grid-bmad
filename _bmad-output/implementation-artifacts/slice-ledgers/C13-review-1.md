# Slice review C13 (round 1)

Scope: Story 15.1, `git diff origin/master...HEAD` (31 files, +2452/-3). Layers: Blind Hunter, Edge Case Hunter, Acceptance Auditor (separate subagents).
Rules read: this session `_bmad-output/project-context.md`, `_bmad-output/project-rules/testing.md`; each of the three reviewers reported reading the same two files.
Decisions file `C13_review1.md` read: it holds batch-wide run rules only and answers none of the findings below.
All 11 worked examples have a test with real values; AC 1 to 9 hold; the c8 gate and the badge check pass (auditor). No cross-story contradiction (one story in the slice); caps and demotion logic exist once (`ListFiller`, `selectDemotedIds`); `mergeBuckets` and `accumulateBucket` share `interleave` and `splitDemoted`.

## Patches

1. `packages/domain/src/discovery/signals.ts:47,55-59` (`loweredCategories`): a NaN time (unparseable `at` or `markedAt`) is kept in `markTimes`. `at <= restoredAt` is false for NaN, the sort comparator returns NaN, and `daysBetweenInstants(...) > windowDays` is false, so the loop can `break` on the NaN group and never reach a valid earlier group. Why: the per-story review fixed invalid dates in `isStale` and `postedAt` but not here. Fix: skip NaN signals and NaN marks.
2. `packages/domain/src/discovery/order-by-proximity.ts:18-29`: repeated ids in `items` come out twice, while `buildBucket` (`rankList`) and `accumulateBucket` remove repeats. Why: AC 5 says "no repeats" for the list functions; a first anonymous build that skips `accumulateBucket` would store a card twice. Fix: keep the first occurrence of an id.
3. `packages/domain/src/discovery/order-by-proximity.test.ts:234-240` and `signals.test.ts:156-167`: the test named "exactly 30 km is near" uses 29.9 and 31 km; `isInArea` is tested at 9.9 and 10.5 only. The inclusive `<=` against `radiusKm` and `areaNearKm` is never hit, and 100% branch coverage cannot see `<` against `<=`. Why: AC 4 and the Dev Notes ask for both sides of every boundary. Fix: add exact-boundary tests (a venue placed so the distance equals the limit, or `computeDistanceKm` of the same point pair).
4. `packages/domain/src/discovery/seeded-order.test.ts:102-110`: the "published FNV-1a value" test repeats the same loop and constants, so it cannot fail if they are wrong. Why: it is the direct protection of exploration order. Fix: assert known FNV-1a 32 vectors (for example "a" is `0xe40c292c`, "foobar" is `0xbf9cf968`) against the hash function, or restate the comment.

## Decisions needed

None.

## Deferred

Written to `deferred-work.md` ("Deferred from: slice review C13 (2026-12-24)"), backlog row `FIND-261224-ucc` (check 17 clean).

- `build-bucket.ts:230`, `is-stale.ts:35`: an invalid `now` throws a RangeError in `buildBucket` (`isStale` returns stale for it); an invalid or empty `timeZone` falls back to UTC silently.
- `config.ts:5-7`, `__tests__/golden.ts`: the comment says the golden test forces a version bump; it does not (hand-typed version in the golden file, only the message asks).
- `__tests__/fixtures.ts:50-66`: golden venues at exactly 10 and 30 km depend on last-ulp trigonometry.
- `build-bucket.ts:153-157,181`: `accountId: ''` counts as an account; any neutral category makes a card count to the religion or holiday cap (stricter than signals); undocumented.
- `build-bucket.ts:214-220`, `order-by-proximity.ts:20,28`: fallback chains and tier ordinals are code, not config; `Infinity - Infinity` as an accidental fall-through.
- `build-bucket.test.ts:104-115`: example 5 "A still leads" is pinned at signals level only.

## Dismissed

- Blind 12, `index.ts`: helpers such as `isInArea` not exported. Reason: the story fixes the public functions; no caller needs it yet.
- Blind 8, `signals.ts:118`: lowering applies only when the candidate shares the lowered category. Reason: matches Dev Notes example 5 reading.
- Blind 9 and 10, `pickAllowed` worst case and `|` in the seed key: already deferred in `FIND-261224-h6a`.
- Blind 5, `boundary.test.ts` regex reach: already deferred in `FIND-261224-h6a`.
- Edge 3, `dates.ts` malformed `startDate` (for example `2026-12`): the type and AC 6 promise `yyyy-mm-dd`; the loader of Story 15.4 owns it.
- Edge 6, `signals.ts:54-61` duplicate Not-interested marks: closed earlier (one row per event from the loader).
- Auditor 4, `new Date(Date.now())` and `@festgrid/shared-types` allow-list: `Date.now(` is already forbidden; nothing fails.
- Blind 3 (heavy import of `resolveTodayISO`): intended by the story (do not write a second day function).

Result: patches
