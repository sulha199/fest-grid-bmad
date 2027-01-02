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
