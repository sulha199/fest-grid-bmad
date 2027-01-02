# Story 18.1 record

EXPLAIN plans (30,012 events): rare word uses idx_events_event_name_trgm, idx_events_location_trgm, idx_schedules_title_trgm, idx_schedules_performers_trgm (Bitmap Index Scans, 0.5 ms execution for the id set). Common word "event": Seq Scan on events (30,009 rows match), other three indexes used. Two-character "ev": Seq Scan on events and events again, title/performers indexes return ~21,000 rows each.
Run-check test: 51 failures, all [infrastructure], error "Missing required environment variables for prod deploy: SUPABASE_URL, FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, SES_FROM_EMAIL_ADDRESS" (environment, not this change).

## Code review 2027-01-02, dismissed items

- Negated blank `textSearch` value gives NOT false = all events; non-`contains` operators dropped: spec decision 1 and the `matchCondition` precedent; no client sends either.
- `excludesDeletedEvents` is a caller promise: spec decision 4 (default false is safe). Resolver wiring read: flag true only when `activeOnly` is ANDed (lines 640 to 687).
- No `Query.events` level test for `includeMyArchived`: recorded deviation in Completion Notes; the flag is false-path covered by the DB test (`includeDeleted`).
- `%`/`_` unescaped, short words scan, NUL byte in the word: parity with the old leaves, AD-77 accepted.
- Migration: `SET LOCAL`/`RESET` is the 0065/0106 precedent; `CONCURRENTLY` impossible in a transaction, build time measured (89+44+102 ms); trigger drop/create is in one migration transaction.
- Explain script `'\\s+'`: the `sql` tag uses cooked strings, Postgres receives `\s+`.
- Schedule parts have no display filter: the spec says "any schedule".
- Field-map ratchet regex limits: the field-map test over every input covers the real map.
- `title` in the catalogue trigger bumps the version on any title edit: owner decision 2026-12-31.

## Optimisation (slice C27, 2027-01-02)

Method: the real `Query.events` main select and `count(*)` captured from the GraphQL resolver (`seed:volume`, about 30,000 events, 41,935 schedules), leaf text replaced by each candidate, run as `EXPLAIN (ANALYZE, TIMING OFF)`, median of 7, ms. Scratch scripts deleted.
Cause: for a common or short word the planner estimated 2 rows for the `IN (... UNION ...)` set (real: about 30,000), so it chose nested loops and a Materialize join filter (2.5 million rows removed) plus a `HashAggregate` for the `UNION`.

| Candidate (word: common `event` / short `ev` / rare `cancellation`), main select | common | short | rare |
|---|---|---|---|
| Old `or` leaves (baseline) | 452 | 425 | 219 |
| A: as built (`IN` + `UNION`) | 551-610 | 637-685 | 0.5 |
| E: `IN` + `UNION ALL` | 522 | 607 | 0.6 |
| B: `OR` on the event row + `IN` (schedule ids) | 494 | 641 | 150 |
| C: `OR` on the event row + one `EXISTS` over schedules | 437 | 426 | 259 |
| G/H/I/J: `id = ANY (ARRAY(SELECT ... UNION ALL ...))` | 332-358 | 404-440 | 0.4-0.5 |

`count(*)`: old 185 / 180 / 214; A 191-213 / 276-297 / 0.3; C 163 / 160 / 264; H 164 / 235 / 0.3. H is slower than the old leaves only for the short word (the id array holds about 30,000 ids and the schedule bitmap reads every page of `schedules`); C has no index use, so it loses for the rare word. A trigram index needs 3 characters, so the shape is chosen by word length, with identical rows.
Chosen: 3 characters or more: H (`events.id = ANY (ARRAY(<event name/location select> UNION ALL <schedule title/performers select>))`); fewer than 3: C. Real code, median of 7: main select common 330-336 vs old 414-423; short 415-448 vs 413-449; rare 0.5 vs 213-228; count 163-170 / 167-168 / 0.3 vs old 174-180 / 175-189 / 209-221. Discovery-shaped select (`buildPipelineConditions`): common 137 vs 151 (before), short 124 vs 226, rare 0.3 vs 0.3.
Same rows: 130 comparisons (65 words, including `%`, `_`, 1 to 2 characters, a blank-separated phrase, random tokens of names and titles, both `excludesDeletedEvents` values) against the UNION of build A returned identical id lists; unit tests and a DB test for the short shape added.
