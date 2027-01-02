# CI pipeline (`.github/workflows/ci.yml`)

The workflow `CI/CD Pipeline` runs on a pull request to `master` and on a push to `master`. A branch push alone does not run it. Only a push to `master` runs `db-migrate` and `deploy-infrastructure`.

## Jobs

| Job id | Check name | What it does |
|---|---|---|
| `changes` | Detect code changes | Decides whether the code jobs run (see "Documentation-only pull requests"). |
| `lint-build` | Lint and Build | The turbo inputs guard (see "Turbo cache"), `pnpm run lint`, `pnpm run build`, and on a pull request the web/API GraphQL skew check. |
| `workspace-tests` | Workspace tests (all but backend) | `turbo run test` for every package except `apps/backend` and `apps/infrastructure`, then the accessibility audit and the domain coverage badge check. The domain package keeps its 100% coverage gate and runs in one process. Own Postgres service. |
| `infrastructure-tests` | Infrastructure tests | `apps/infrastructure` tests (synthesizes the stack and bundles every Lambda, about 9 minutes). No database. |
| `backend-tests` | Backend tests (shard N/4) | `apps/backend` tests in 4 parallel shards, each with its own Postgres, migrated and seeded, running the row-count-ratchet wrapper on its share of the files. |
| `e2e-run` | End-to-End Tests (run N/3) | The Playwright suite in 3 parallel shards, each with its own Postgres and servers. |
| `ci` | **Continuous Integration** | Aggregator. Always runs; passes only if `changes`, `lint-build`, `workspace-tests`, `infrastructure-tests` and `backend-tests` all succeeded. |
| `e2e` | **End-to-End Tests** | Aggregator for `e2e-run`, same rule. |
| `backlog-ids` | Backlog IDs | Standalone, no `needs`, no skip. |
| `db-migrate`, `deploy-infrastructure` | Database Migrations, Deploy Infrastructure to AWS | Master push only. Need every job above, so a failed, cancelled or skipped job blocks deploy. |

The two bold names are the ones Vercel's Deployment Checks and a branch ruleset match by. Keep them. The real work sits in other jobs so a matrix can be added without renaming a required check.

## Backend shards

Before this split the backend tests ran serially in one job and were about 99% of the 27 minute test step. `apps/backend/scripts/run-tests-with-row-count-ratchet.ts` reads `TEST_SHARD=i/4`, asks `scripts/shard-plan.ts` for that shard's files and runs them exactly as before (one `tsx --test` process per file, serial), with the before/after row-count ratchet on that job's own database.

- The plan is deterministic and weighted by measured file times (`HEAVY_FILE_SECONDS`; every other file counts as the median). A runtime self-check fails the shard if the shards together are not every file exactly once, and `apps/infrastructure/lib/ci-wiring.test.ts` checks the same for the real file list.
- Never point two shards at one database: the ratchet counts every table's rows.
- A new slow test file only makes the split less even. If one shard drifts clearly above the others, add the file to `HEAVY_FILE_SECONDS`.
- `TEST_SHARD` unset (local `pnpm --filter backend test`) runs the whole suite as before.
- The slowest single file, `src/lib/scraper/instagram-adapter.test.ts`, waits about 100 s on real timers and bounds how fast a shard can be.

## End-to-end shards

The Playwright suite runs with one worker, so it is split across 3 jobs. Each job sets `E2E_SHARD=i/3`; `apps/web/playwright.config.ts` then runs only the spec files that `apps/web/e2e/shard-plan.ts` puts in that shard.

- The plan is weighted by measured seconds (`HEAVY_SPEC_SECONDS`), not by Playwright's `--shard`, which balances by test count.
- A new spec file is picked up automatically. `apps/web/test-support/e2e-shard-plan.test.ts` checks that the shards together are every spec file exactly once.
- Each shard seeds its own database. A spec must not depend on what another spec left behind.
- `E2E_SHARD` unset (local runs) runs the whole suite.

## Turbo cache

The test and build jobs restore `.turbo` from earlier runs, so a task whose hash is unchanged is replayed, not run. Turbo hashes a task from its own package and its workspace dependencies only. A test or build that reads a file anywhere else (a ratchet that scans `apps/web/src`, the stack tests that bundle `apps/backend`) must name it in that package's `turbo.json`:

```json
{ "extends": ["//"], "tasks": { "test": { "inputs": ["$TURBO_DEFAULT$", "$TURBO_ROOT$/apps/web/src/**"] } } }
```

`scripts/turbo-inputs.test.mjs` runs in `lint-build`, outside turbo, and fails when a path in a package's source leads outside it to a file that `turbo run --dry=json` does not list as an input. It reads path strings and imports; it cannot see a path put together from variables, or what a bundler follows from an entry file (the infrastructure package is handled by name, `BUNDLES`).

## Documentation-only pull requests

`changes` marks a pull request as documentation-only when every changed file is under `docs/` (but not `docs/badges/`, which the badge check reads), a Markdown or YAML file under `_bmad-output/`, or a Markdown file in the repository root. Then the test jobs are skipped and `ci` and `e2e` accept the skip and pass. Anything else, a push to `master`, a non-merge checkout or an error in the detector counts as code and runs everything. `backlog-ids` always runs.

## Changing the workflow

Keep the aggregator names, the `if: github.ref == 'refs/heads/master' && github.event_name == 'push'` guards, `environment: production` and the `concurrency` groups. `apps/infrastructure/lib/ci-wiring.test.ts` reads `ci.yml` as text and pins all of this.
