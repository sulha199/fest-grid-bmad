# 3. Database

*   **Service:** **Supabase** (PostgreSQL)
*   **Description:** A managed PostgreSQL database.
*   **Reasoning:** Supabase provides a generous free tier for its PostgreSQL database, along with other useful features like authentication and storage. It's a more sustainable long-term free option compared to the 12-month free tiers of some cloud providers.

## Connection Pooling

`DATABASE_URL` **must** point at Supabase's **transaction-mode pooler (port `6543`)**, never the session-mode pooler (port `5432`). Session mode holds one pooler slot per connected client for the connection's entire lifetime and caps *total* concurrent clients across all Lambda containers at the project's `pool_size` (15) — a routine burst of concurrent Lambda invocations (e.g. a handful of dashboard queries firing right after login) exceeds that ceiling, and every resolver needing a DB connection at that moment fails with `PostgresError: (EMAXCONNSESSION) max clients reached in session mode`. Transaction mode releases the connection back to the pool between queries instead, so far more concurrent Lambda containers can share the same backend slots.

The `postgres()` client in `apps/backend/src/db/client.ts` **must** be constructed with `prepare: false` whenever pointed at a transaction-mode pooler — prepared statements can't be reused across the backend connections the pooler rotates between queries.

See [incident: connection pool exhaustion, 2026-08-27](./incidents/2026-08-27-connection-pool-exhaustion.md) for the investigation that surfaced this.

## Row Level Security

Every table in the `public` schema has row level security (RLS) enabled (migration `0084_enable_row_level_security.sql`). Supabase publishes `public` through an automatic REST API that the public anon key can call, so RLS is the lock that keeps that API from returning rows. The web app does not use that API for data (all data goes through the GraphQL backend), and the backend connects as the table owner, which bypasses RLS, so the app is unaffected.

- A signed-in user can read their own `users` row, `user_settings`, `user_locations`, `subscriptions` and `calendar_additions`, and read and write their own `favorites` (`users.id` is the Supabase auth uid, so `auth.uid()` compares directly).
- `api_keys`, `fcm_tokens`, `prompt_filter_rate_limits`, `alert_email_rate_limits` and all scraper, moderation and catalog tables have no policy, so they are server-only.
- `apps/backend/src/db/row-level-security.test.ts` fails CI if any table in `public` has RLS disabled. A migration that creates a table must also enable RLS on it.

The manual Supabase and AWS steps for rolling this out are in [supabase-rls-and-kms-rollout.md](./supabase-rls-and-kms-rollout.md).

## Read-only access for the dedup review export

The [Dedup Review Export](../../.github/workflows/dedup-review-export.yml) workflow (`7-event-dedup.md`) reads the moderator queue for the AI reviewer. It reads `DEDUP_REVIEW_READONLY_DATABASE_URL` from the `dedup-review` environment, which must hold the URL of a **read-only role that bypasses RLS**: every table it reads has row level security, so a role without `BYPASSRLS` sees no rows. The export checks for this and refuses such a role instead of reporting an empty queue.

*   **Which role:** `backup_ro` (below) is expected to fit, and `readonly_2` is expected not to since migration 0084; neither has been verified, so the first manual run settles it. `backup_ro`'s URL is the session-mode pooler (port `5432`) one; the role is shared with the nightly backup, so rotating it means updating both secrets. The export runs `SET LOCAL search_path TO public, extensions` in its own transaction, because `pg_trgm` lives in the `extensions` schema and a role other than the app's own does not necessarily have that schema on its path (the first run failed with SQLSTATE 42883 until it did); the role needs USAGE on that schema, which `pg_read_all_data` grants, and functions are executable by default, so the first run after this change is the check.
*   **What that means for privacy:** `backup_ro` can read every table, including `users` and the key and token tables. The export's privacy rests on its code (it reads no account username or caption), not on the role's grants.
*   **Writes:** the script runs in a `REPEATABLE READ, READ ONLY` transaction, so even a write-capable URL in the secret cannot write. Do not put the owner role (the one the migration job uses) in this secret anyway: its name says read-only.

## Write access for the dedup review apply

The [Dedup Review Apply](../../.github/workflows/dedup-review-apply.yml) workflow (`7-event-dedup.md`, architecture decision AD-45) merges the pairs an AI reviewer accepted. Its `validate` mode uses the read-only secret above. Its `apply` mode, a dry run included, reads `DEDUP_REVIEW_APPLY_DATABASE_URL` from the **`dedup-review-live`** environment, which needs a role that can write and bypasses RLS. The script refuses a role that is neither `BYPASSRLS` nor a superuser, even a table owner, so the first approved dry run is also the proof that this role works.

*   **Which role:** `dedup_review_apply`, created on 2026-11-03, not the owner role. It cannot run DDL or drop tables (the owner role can), so a leaked URL is bounded by its grants. The in-code controls (the floor, the caps, the kill switch) still do not limit what a leaked URL can do; the environment's branch rule and required reviewer, a reviewed `master` and the job's supply chain do (see AD-45 Rule 7).
*   **What it has:** `LOGIN`, `BYPASSRLS`, `CONNECTION LIMIT 2`, no superuser and no DDL; `SELECT` on every table in `public` plus `USAGE` on `public` and `extensions` (for `pg_trgm`), and no `pg_read_all_data`, so it cannot read the `auth` schema; it can still read every `public` table, key and token tables included, and narrowing that to the evidence tables is what remains of `FIND-114`; `UPDATE` on `events`, `event_posts`, `event_match_candidates`, `event_merges`, `event_slug_aliases`, `favorites`, `calendar_additions` and `reports`; `INSERT` on `schedules`, `event_slug_aliases` and `event_merges`. No `DELETE` (a merge soft-deletes through `deleted_at`, and the script never undoes a merge) and no sequence grants (every id is a uuid). The write list comes from reading `mergeEvents` and `resolveSuggestedMatch`, checked with `has_table_privilege`. A dry run with an empty decisions list proves only `BYPASSRLS`; the reads and writes are proven by an approved dry run with a real decision, which runs the merge and rolls it back.
*   **One copy:** the value is stored only in `dedup-review-live`. Rotating this role's password means updating that one secret; the owner role's `DATABASE_URL` in `production` is not involved.
*   **Where it must not be:** the write secret is created only in `dedup-review-live`, never in `dedup-review` and never at repository or organization level (those are visible to every job, which would let a `validate` run read it). **It is created only after the actions in the apply workflow are pinned by commit SHA** (owner decision 2026-11-01); they are pinned since 2026-11-03.
*   **Privacy:** the role reads every table, `users` included. The apply script reads no account username, account id, caption or email into its output; the invoker is matched by a hash of the email in SQL.

## Write access for data scripts (backfills and sweeps)

Data scripts (Story 0.55, `apps/backend/src/lib/data-scripts/`) run through one harness. A run is a **dry run unless `--apply` is given**: the plan is read in a `REPEATABLE READ, READ ONLY` transaction, so nothing is written and no rollback file is made. `--apply` reads only `DATA_SCRIPT_WRITER_DATABASE_URL` and never falls back to `DATABASE_URL`; a missing or blank value is refused before any connection. Use a dedicated write-capable role, not the owner role, and keep the value out of the repository and the output. Before the first update an apply writes a rollback file (mode `0600`, default `apps/backend/.data-script-rollback/`, git-ignored, `--rollback-dir` overrides) holding the before and after values of every planned row; `--restore <file>` puts the old values back under the same per-row guard. The output lists counts and row ids only, never a column value. The harness updates existing rows only.

## Backups

The Supabase free plan has **no managed backups** (daily backups and point-in-time recovery need Pro), so the only backup is the nightly `pg_dump` run by the [Production DB Backup](../../.github/workflows/prod-db-backup.yml) GitHub Actions workflow. It also runs on demand (Actions → Production DB Backup → Run workflow).

*   **Schedule:** every night at 18:43 UTC (01:43 WIB), plus manual runs.
*   **What:** a custom-format `pg_dump` of the `public` (the app), `drizzle` (migration journal) and `auth` (Supabase Auth users) schemas. `storage` and `vault` are empty and left out. Roles and their passwords are not part of a `pg_dump`.
*   **Where:** `prod/festgrid-prod-<UTC timestamp>.dump` in `DbBackupBucket-prod` (CDK: `apps/infrastructure/lib/festgrid-backend-stack.ts`, output `dbBackupBucketName`). The bucket is private, SSE-S3 encrypted, TLS-only, retained on stack deletion, and expires every object after **30 days**. It is S3 and not a GitHub artifact because the repository is public.
*   **Credential:** `PROD_BACKUP_DATABASE_URL` in the `production` environment is the **session-mode pooler** URL (port `5432`) of a dedicated `backup_ro` role (`BYPASSRLS` + `pg_read_all_data`, no write grants). `pg_dump` cannot use the transaction pooler the app uses, and `backup_ro` is separate from `readonly_2` (which cannot read `api_keys`, row-level-security tables or other schemas, so a dump with it is incomplete).
*   **Why a runner and not a laptop:** `pg_dump` needs one long, fast connection to the pooler. From a home connection the bulk `COPY` ran at about 15 KB/s and the SSL session dropped mid-dump (2026-10-28). A GitHub runner next to `us-east-1` finishes the ~60 MB database in a minute or two. The dump holds one session-mode slot (of the pool's 15) for that time.
*   **Checks:** the workflow retries a failed dump three times, then fails unless the archive lists its table of contents, is at least 1 MiB, has data entries for `events`, `schedules` and `users`, and the uploaded object has the same size as the local file. A failed scheduled run e-mails whoever last edited the schedule.
*   **Version pin:** `PG_MAJOR` in the workflow (17 today) must be at least the server's major version, or `pg_dump` refuses. Raise it when Supabase upgrades the project.
*   **Restore:** the target must be PostgreSQL 17 or newer, with no `public` schema, with `pg_trgm` installed in a schema named `extensions`, and with the roles `anon` and `authenticated`. The dump has no `CREATE EXTENSION` entries, and `public.events` has a trigram index on `extensions.gin_trgm_ops`, so without that prerequisite exactly that one index fails to build. It also contains the row level security policies (`CREATE POLICY ... TO authenticated`), and `pg_dump` never dumps roles, so without the two roles `pg_restore` stops with `role "authenticated" does not exist` (Supabase provides them in production).
    ```
    psql "$TARGET_URL" -c "DROP SCHEMA public" -c "CREATE SCHEMA extensions" -c "CREATE EXTENSION pg_trgm SCHEMA extensions" -c "CREATE ROLE anon NOLOGIN" -c "CREATE ROLE authenticated NOLOGIN"
    pg_restore --no-owner --no-privileges --exit-on-error --dbname "$TARGET_URL" festgrid-prod-<timestamp>.dump
    ```
    `--no-owner` is needed because the `auth` objects belong to `supabase_admin` and `supabase_auth_admin`, which a plain PostgreSQL does not have.
*   **Restore test:** the [Production DB Restore Test](../../.github/workflows/prod-db-restore-test.yml) workflow runs those two commands after every successful backup (and on demand) in a throwaway `postgres:17` container, then runs [`scripts/compare-restored-db.sh`](../../scripts/compare-restored-db.sh) against production. It fails if a table is missing, a table is empty that is not empty in production, a row count is off by more than max(25 rows, 5%), or an object count (columns, NOT NULL columns, indexes, constraints, sequences, functions) differs. A manual run may name an older dump; production has moved on since then, so the live comparison is skipped for it. It also fails if the newest dump is 36 hours old or more, which catches a nightly backup that silently stopped.
*   **First rehearsal (2026-10-28, PostgreSQL 18.6 on a laptop):** restoring the first dump took 5 seconds. Into a bare empty database it reported exactly two errors, the harmless `schema "public" already exists` and the missing `extensions` schema above. With the prerequisite it restored with zero errors, and all 70 tables (25,457 rows), 125 `public` indexes, the foreign keys, sequences and functions matched production exactly.

