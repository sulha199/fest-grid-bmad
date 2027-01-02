# Story 18.1 record

EXPLAIN plans (30,012 events): rare word uses idx_events_event_name_trgm, idx_events_location_trgm, idx_schedules_title_trgm, idx_schedules_performers_trgm (Bitmap Index Scans, 0.5 ms execution for the id set). Common word "event": Seq Scan on events (30,009 rows match), other three indexes used. Two-character "ev": Seq Scan on events and events again, title/performers indexes return ~21,000 rows each.
Run-check test: 51 failures, all [infrastructure], error "Missing required environment variables for prod deploy: SUPABASE_URL, FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, SES_FROM_EMAIL_ADDRESS" (environment, not this change).
