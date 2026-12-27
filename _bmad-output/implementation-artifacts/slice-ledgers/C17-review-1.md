# Slice review C17, round 1

Scope: `git diff origin/master...HEAD`, Stories 15.8, 15.9 and 15.10 (API parts), as one. Layers: Blind Hunter, Edge Case Hunter, Acceptance Auditor (each read the four rule files). Owner decisions applied from `context/C17_review1.md` and the story files; nothing asked.

Rules read: this session: `_bmad-output/project-context.md`, `project-rules/backend-database.md`, `security.md`, `testing.md`. Blind Hunter, Edge Case Hunter, Acceptance Auditor: all four of the same files (each reported the line).

## Patches

1. `docs/infrastructure/2-backend.md:56` (Discovery, "Queries" bullet). The nine statements of a first `OWN` call still end "... stored timezone, the record's personalization check and its one upsert", and the 5-statement continuation text still says "the access read and the discovered upsert" in the same style. Since Story 15.9 (AC 13, contracts 2.6) `recordDiscoveryRead` has no check of its own: the nine are settings, row with state, newest-event check, id filter, items, count, stored timezone, open-days upsert, discovered upsert. Fix the list; the totals stay.
2. `_bmad-output/planning-artifacts/discovery-shared-contracts.md`, table 4.5. No row says that the settings write (`personalizationEnabled`) and `resetPersonalization` work with the server switch off. The rule exists only in the Story 15.10 file and `2-backend.md`, so the web batch (`s-C17-web`) and later readers of 4.5 can miss it. The code and test are right (`personalization-controls.ts` never reads the switch); add the two rows.

## Decisions needed

None.

## Deferred

Written to `deferred-work.md`, section "Deferred from: slice review of C17, round 1 (2026-12-27)"; backlog row `FIND-261227-p1c` (check 17 clean).

1. `not-interested-writers.ts:156-176` against `personalization-controls.ts:~101` (reset). A mark whose insert is in flight when the reset deletes the marks commits after it and survives; `setNotInterested(true)` takes no lock and does not read `reset_at`, and its `created_at` can be earlier than `reset_at`. Same class as `FIND-261226-da0`.
2. `resolvers.ts:~1492` and `personalization-controls.ts:46-52`. Two field-to-column maps for `updateUserSettings` (null handling and `updatedAt` clock differ). A mechanism built twice; the next settings field must be added in both. The per-story review dismissed it as the old path's quirk; as a cross-story point it is now duplicated.
3. `lib/discovery/index.ts:30-36`. `deleteUserBucket`, `deleteAllNotInterested` and `resetDiscoveryState` take a raw `Tx` and are safe only after `lockUserDiscoveryState`, yet the barrel exports them and no ratchet limits their callers.
4. `read-pipeline.ts:~283`. Every signed-in continuation now spends a settings read and a discovered upsert (5 statements, pinned, AC 14); accepted, but not on the board for the highest-traffic path.
5. Tests of one story's view: no mark after setting off or concurrent with a reset (15.8 vs 15.10); no `nextDiscoveryBatch` case after a reset or off then on (15.9 vs 15.10).

## Dismissed

- Request-clock skew and the `reset_at` guard, a read or build that started before the reset commits, a read passing its check just before an off, the bare `UPDATE` of `resetDiscoveryState` (Edge 1, 2, 3, 7, 9; Blind 5, 6, 7): already deferred as `FIND-261226-da0` and in the 15.10 round-2 entries; owner chose the `reset_at` guard on 2026-12-26.
- Marks written while the user's setting is off (Edge 5; Blind 2): decided in Story 15.8 AC 4 and contracts 4.5 ("User setting off: works"); the story test pins it.
- Off keeps `discovered_ids`, marks and history (Edge 9; Blind 3): by design (AC 2 of 15.10); only reset clears them.
- Reset leaves ranking signals (favorites, calendar, history) in `loadUserBuildInputs` (Blind 4): 15.10 AC 5 keeps them on purpose; marks and the discovered record are what FR153 resets.
- No cap on marks per user (Edge 6): deferred by Story 15.8.
- Excluded ids removed after the candidate load, 1,000 limit (Edge 8) and the shared budget making a second batch refused, `[]` meaning "used up" (Blind 8): dismissed in 15.9 rounds 1 and 2 (loader has no limit; AD-66 rules 6 and 8; deferred item).
- Batch does not recheck state before returning (Edge 7, Blind 7): nothing is stored; the slot stays spent by design.
- Settings read failure answered as "off" in `readDiscoveryPage` (Blind 12): 15.9 round 1 patch, by design, logged.
- `ids` label operand order, `ids` after an off (Blind 13): decided by the owner in 15.9.
- CSV cast of returned ids (Blind 14), `badInput` helper copies (Blind 15), test seams exported from the barrel (Blind 16), measure script note (Blind 17), `created_at` restart after a reset (Blind 19): noise or the repo's setter convention; ids come from the database.
- Legal docs (Blind 11): `Legal docs: no change` is recorded in all three story files with the reason (switch off, privacy text belongs to `s-C17-web`); the web batch re-checks against its own diff. Account deletion cascades (15.10 AC 12, migration 0114).
- Generated types (Blind 20): the Acceptance Auditor found the additions in both generated files match the three new `.graphql` fields; `codegen-consistency.test.ts` is the proof.
- Transaction and connection use, upsert SQL ordering and trim, lock serialization: checked by the Edge Case Hunter, no defect.

Result: patches
