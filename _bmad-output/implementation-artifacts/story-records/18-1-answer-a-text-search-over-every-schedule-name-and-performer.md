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

### Optimisation, round 2: production copy (slice C27, 2027-01-02)

Data: local database `festgrid_prodcopy`, a dump of the production `events` (8,987, 179 soft-deleted) and `schedules` (13,504) tables, migrations of this branch applied, ANALYZE run. `posts`, `users`, `reports` and `social_media_account_profiles` are empty there, so the joins of the real list query cost less than in production and the outer row estimates differ (the shapes below were compared on the same statement, so the ranking holds, the absolute times do not transfer). Anonymous caller, real list query and count captured from the resolver, Discovery-shaped select from `buildPipelineConditions`. Words picked from the data; no word or row content is written here. Median of 7, `EXPLAIN (ANALYZE, TIMING OFF)`, ms. Three runs of the whole table agreed within about 2 ms.

Words: rare = 10 characters, 2 matching events; common = 4 characters, 1,697 matching events; two-character = 2 characters, 2,391 matching events.

| Shape | rare main / count / discovery | common main / count / discovery | two-char main / count / discovery |
|---|---|---|---|
| Old `or` leaves | 16.3 / 16.3 / 16.1 | 17.3 / 16.1 / 15.9 | 18.5 / 15.7 / 15.8 |
| First built: `IN` + 4-select `UNION` (AC 2 literal) | 0.34 / 0.23 / 0.20 | 13.5 / 12.9 / 12.4 | **294 / 55 / 54** |
| Branch now (3+ chars `= ANY (ARRAY(... UNION ALL ...))`, 1-2 chars `OR` + `EXISTS`) | 0.31 / 0.23 / 0.19 | 14.5 / 12.7 / 13.0 | 25.6 / 23.0 / 22.7 |
| `= ANY (ARRAY(... UNION ALL ...))` for every length | 0.28 / 0.22 / 0.19 | 13.7 / 13.2 / 13.2 | 53.2 / 51.2 / 51.0 |
| `= ANY (ARRAY(4-select UNION))` | 0.30 / 0.27 / 0.29 | 14.4 / 13.5 / 14.1 | 59.7 / 57.2 / 57.7 |
| `OR` + `EXISTS` for every length | 23.2 / 24.2 / 23.8 | 24.1 / 21.8 / 21.3 | 26.5 / 24.6 / 21.9 |
| `IN` + 4-select `UNION ALL` | 0.34 / 0.25 / 0.23 | 6,142 / 6,866 / 5,889 | 79,216 / 59,782 / 59,374 |

Other two-character shapes (main / count / discovery): `IN` + 2-select `UNION` 282 / 49 / 48; `IN` + `UNION` with the schedule selects first 295 / 55 / 55; `IN` + `UNION` in a subselect with `OFFSET 0` 262 / 52 / 50 (common word: 193); `OR` + two separate `EXISTS` 27.4 / 25.7 / 25.1.

Findings:
- Three characters or more: the branch shape is faster than the old leaves for the common word (14.5 vs 17.3) and 50 times for the rare word. The first-built `IN` + `UNION` is as fast here, but it is the shape that flipped to a bad plan on the 30,000-event volume data (550-735 ms) and on this data for two characters, so the `ANY (ARRAY(...))` shape stays (one uncorrelated InitPlan, no dependence on the row estimate of the id set).
- Two characters, AC 2 literal (`events.id IN` a `UNION`): 294 ms main select (11 times the `OR` branch, 16 times the old leaves) because the planner re-evaluates the id set inside a nested loop (2.99 million rows removed by the join filter); count 55 ms and Discovery-shaped 54 ms (2.4 times the `OR` branch, 3.4 times the old leaves). All four selects are sequential scans (no trigram below three characters): about 45 ms of scans to build the set for all 2,391 matches, although only 203 events survive the other list conditions. The `OR` branch tests only those 203 candidates through the correlated `EXISTS`.
- Two characters, `OR` branch against the old leaves: 25.6 vs 18.5 ms main select, 23.0 vs 15.7 count, 22.7 vs 15.8 Discovery-shaped, so about 7 ms slower (1.4 times). Taking the parts apart (count statement): name and location only 16.5 ms, plus the title of every schedule 22.7 ms, plus main-schedule performers by `unnest` (old behaviour) 19.4 ms. The extra time is the title and performers search of every schedule, which the old leaves did not do, so it is the price of AC 1; no shape tried removes it, and no index can (a trigram index answers nothing below three characters). On the 30,000-event volume data the same `OR` branch was equal to the old leaves (415-448 vs 413-449 ms).
- A shape that respects AC 2 for one or two characters costs, against the `OR` branch, 11 times on the main select and 2.4 times on count and Discovery-shaped, on this data. The nearest shapes that respect its spirit (an id set from a `UNION`, inside `= ANY (ARRAY(...))`, not `IN`) cost 2.3 times (60 vs 26 ms main, 57 vs 23 count). The owner decides between the `OR` branch (faster, departs from the wording of AC 2 and AD-77 rule 2 for one or two characters) and a literal shape (slower, 294 ms main select at 9,000 events).

Indexes (production copy, scratch copies of the tables `events_wc` and `schedules_wc` on `festgrid_prodcopy`, dropped afterwards; all bulk, single run per variant, ms):

| | size | build on the full table | insert all rows | update the indexed column | update another column |
|---|---|---|---|---|---|
| events, no search index | - | - | 17 | 28 | 29 |
| events, `event_name` only (before 0121) | 5.1 MB | exists | 137 | 155 | 211 |
| events, `event_name` + `location` (0121) | 6.7 + 6.7 MB | location: 75 | 230 | 258 | 373 |
| events, `location` as GiST | 2.6 MB | 82 | 216 | 270 | - |
| schedules, no search index | - | - | 25 | 45 (title), 47 (performers) | 50 |
| schedules, title + performers GIN (0121) | 8.6 + 5.2 MB | 100 + 47 | 202 | 296 (title), 299 (performers) | 319 |
| schedules, the same as partial indexes (`IS NOT NULL`) | 8.7 + 5.2 MB | - | 180 | 267, 306 | 305 |
| schedules, GiST | 14 + 4.4 MB | 139 + 55 | 229 | 296, 398 | - |

Write cost of the three new GIN indexes: about 13 microseconds a row for `schedules` and 24 for `events` (10 of them for the new `location` index) in a bulk write (0.2 seconds for a full rewrite of the table), and 0.2 second total build time on the production-size tables (a write lock of that length during the migration). Read side with `= ANY (ARRAY(... UNION ALL ...))` for every length (main select, rare / common / two-char): GIN 0.3 / 13.7 / 53; GiST 1.6 / 15.6 / 53; none of the three new indexes 40 / 44 / 49. GiST is slower to read for a rare word (5 times), larger for titles (14 vs 8.6 MB) and not cheaper to write. Partial indexes save nothing. Dropping the indexes costs 130 times on the rare word (40 vs 0.3 ms) and they cost microseconds a row to keep. Decision: no index change; migration 0121 stays as it is (AC 3, 4 and 8 unchanged).

Code change in this round: none. Branch shape kept.
