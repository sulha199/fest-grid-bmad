---
baseline_commit: a37181371fdd56d94ac19caeaa7285866ef5a710
---

# Story 0.56: Check in CI that the web's GraphQL documents work against the API that is live during the deploy

## Story Details

- Epic: 0
- Story ID: 0.56
- Status: done

<!-- Prerequisite created by finding G3-1 of epic-readiness/epic-12-readiness.md (Gate 3, tooling gap). Runs before Story 12.1 (owner answer Q1, 2026-12-01). Owner answered Q-a and Q-b on 2026-12-01 (both Option A), approved the AC 4 rewording and Design Decisions 3 to 5 (Option A), and added the merge-commit rule; all recorded below. Pre-Coding Approval Gate: still PENDING (the owner has not approved the gate itself). The dev agent must not start until it is approved. Nothing in this story merges, touches production, AWS or a secret. -->

## Story

As a developer,
I want CI to fail when a pull request's web queries name a field the deployed API does not serve yet, or when its API change breaks a query the deployed web still sends,
so that the 2.5 to 3 minutes between the web going live (Vercel) and the API going live (AWS) never break a page, as the `timezone` argument of PR #293 did for 2m41s.

## Acceptance Criteria

The ACs are the text of `epics.md` "Story 0.56". AC 4 was reworded on 2026-12-01 with the owner's approval (answer to Q-a); the same wording is now in `epics.md` and here. AC 1, 2, 3 and 5 are unchanged. The dev agent changes neither `epics.md` nor the wording of any AC on its own.

1. **Given** a pull request, **when** CI runs, **then** a job validates every document under `apps/web/src/**/*.graphql` of the pull request against the backend schema (`apps/backend/src/schema/**/*.graphql`) of the base branch, and fails on any unknown field, argument, type or enum input value. That schema is the API that answers the new web while the API deploy is still running.
2. **And** the same job validates every web document of the base branch against the pull request's schema, and fails on a removed field, argument or type, or on a field that became non-null in an input. Those documents are what the deployed web and stale open tabs keep sending after the API deploys.
3. **And** a failure names the document, the field and the fix: put the API addition in an earlier pull request and merge the web change only after that pull request's `deploy-infrastructure` job is green; or stop reading a field in a web pull request before an API pull request removes it.
4. **And** an accepted exception is a named entry with a reason and a source in one file, visible in review; the check itself makes no network call and reads no secret: it reads only the repository's files and local git objects, and the history it needs is provided by the checkout step; it runs in the `ci` job of `.github/workflows/ci.yml`, after codegen.
5. **And** tests: a fixture pair where the web adds a field the base schema lacks fails; a pair where the API removes a field a base document reads fails; an additive API change with an unchanged web passes; a listed exception passes.

**Behaviour the ACs imply and the dev agent owns** (the system must work end to end, not only satisfy the five lines):
- **Owner answers of 2026-12-01 (recorded in `decisions/p-0-56.md`, section "Story 0.56"):**
  - **Q-a = Option A.** The `ci` job's checkout gets `fetch-depth: 2`; on a pull request the checked-out commit is GitHub's merge commit, so `HEAD^1` is the base. The script takes the base as a parameter (`--base-ref`, default `HEAD^1`). The checkout step is what fetches history; the check itself makes no network call and reads no secret (AC 4).
  - **Q-b = Option A.** The step runs only when `github.event_name == 'pull_request'`. The condition is on the step, not on the job; the job names stay. **Accepted risk (owner):** a pull request that was checked against an older base is not rechecked when another pull request merges first.
  - **Merge-commit rule (owner).** In a `pull_request` run, a missing base OR a `HEAD` that is not a merge commit makes the check FAIL. A missing base is already an error (Task 1.3). A non-merge `HEAD` is **not** caught by that: with depth 2 a single-parent commit still has `HEAD^1` (checked locally on 2026-12-01: `HEAD^1` resolves, `HEAD^2` is missing), so `HEAD^1` would be silently taken as a base that is not the base branch. Task 1.4 closes this.
  - **When the merge-commit rule applies (decided here, because V3 must still pass).** It applies if and only if the runner is given `--require-merge-commit`. The CI step passes it; a manual or local run does not, so V3 (master or a local branch, including `--base-ref HEAD`) is not subject to it. The rule checks the head commit (`HEAD`, or `--head-ref` when given) for a second parent, whatever `--base-ref` is. The wiring test pins that the CI step passes the flag (Task 4.3), so the rule cannot be dropped silently.
- "The base branch's schema and documents" come from the git objects of the clone that `fetch-depth: 2` provides; the working tree is the pull request's merged result.
- The check must pass on current master (owner, 2026-12-01): see V3 in the Verification Plan.
- The job names in `ci.yml` stay (`Continuous Integration`, `End-to-End Tests`, `Backlog IDs`): `apps/infrastructure/lib/ci-wiring.test.ts` checks them (owner, 2026-12-01).
- The web-vs-base-schema direction validates the whole set of web documents as one document, as codegen does (`apps/web/codegen.ts`: `documents: 'src/**/*.graphql'`), because fragments may be used across files.

## Tasks / Subtasks

- [x] **Task 1: Load a schema and a document set from a source (AC: 1, 2, 4)**
  - [x] 1.1 Read `apps/backend/src/server.ts` (how the API builds its schema: every `src/schema/*.graphql` file in `readdirSync` order, joined, passed to `createSchema`) and `apps/web/codegen.ts` again; confirm the glob and the merge before writing code.
  - [x] 1.2 A pure function builds a `GraphQLSchema` from an array of `{ path, text }` SDL files with `buildASTSchema` and **merges duplicate `scalar` declarations first** (`scalar JSON` is declared in both `events.graphql` and `unprocessed-payloads.graphql`; graphql-yoga's merge accepts that, `buildASTSchema` throws "There can be only one type named JSON", proven 2026-12-01). The dev agent checks for any other duplicate the real files hold and handles it the way the API's own merge does, never by editing the `.graphql` files.
  - [x] 1.3 A source reader returns `{ schemaFiles, documentFiles }` from either the working tree or a git ref (`git ls-tree -r --name-only <ref> -- <dir>` and `git show <ref>:<path>`), local git only. A missing ref is an error that says which ref and why (a shallow clone is the likely cause), never a silent pass. This task covers a missing base only; it does not catch a non-merge `HEAD` (Task 1.4).
  - [x] 1.4 **Merge-commit check (owner rule, Q-a).** A function `assertHeadIsMergeCommit(ref)` verifies that `<ref>^2` resolves (`git rev-parse --verify -q <ref>^2`), where `<ref>` is `--head-ref` when given and `HEAD` otherwise. When it does not, the run exits non-zero with a message that names the ref, says that on a pull request the `ci` job must check out GitHub's merge commit (not the pull request head, and not a push) and that `fetch-depth: 2` keeps its parents, and says that without a second parent `HEAD^1` is not the base branch. The runner calls it if and only if `--require-merge-commit` is given (Design: "When the merge-commit rule applies" in Dev Notes), before any schema is read, so a non-merge `HEAD` never reaches the validation and never ends in a pass.
- [x] **Task 2: The check (AC: 1, 2, 3, 5)**
  - [x] 2.1 `checkSkew({ base, head, exceptions })`: (A) head documents against base schema, (B) base documents against head schema. Each runs `validate(schema, combinedDocument, rules)` with `specifiedRules` minus `NoUnusedFragmentsRule`; each error becomes a finding with the document path and line (from the error's source and locations), the validator's message (which names the field, argument, type or value), the direction and the fix text of AC 3 for that direction.
  - [x] 2.2 Findings matching an exception are dropped and listed as "accepted" in the output (Task 3).
  - [x] 2.3 The run exits 1 with the findings printed, 0 with a one-line summary (counts of documents, files and accepted exceptions). Output holds no environment value.
- [x] **Task 3: The exceptions file (AC: 4, 5)**
  - [x] 3.1 One JSON file, `apps/web/graphql-skew-exceptions.json` (Design Decision 4), with `[]` at the start. An entry holds `name`, `direction`, `document`, `message` (the validator message, exact), `reason` and `source` (a pull request, story or finding id). The file's validator rejects an entry with a blank `reason` or `source`, an unknown key or an unknown `direction`.
  - [x] 3.2 An entry that matches no finding in this run prints a warning, never a failure (Design Decision 4).
- [x] **Task 4: The runner and the CI step (AC: 1, 2, 4)**
  - [x] 4.1 Thin runner `apps/web/scripts/graphql-skew/run.ts` and a `check:graphql-skew` script in `apps/web/package.json`; `--base-ref <ref>` (default `HEAD^1`), optional `--head-ref <ref>` (default: the working tree; used by the replay in V4) and `--require-merge-commit` (default off; Task 1.4).
  - [x] 4.2 In `.github/workflows/ci.yml`, in the `ci` job only: `fetch-depth: 2` on its checkout (Q-a, Option A), then one step after `Run build`, named for what it checks, running `pnpm --filter web run check:graphql-skew --require-merge-commit` (pnpm passes options after the script name to the script; the dev agent verifies locally that the flag reaches the runner, and that a stray `--` is not forwarded as an argument), with `if: github.event_name == 'pull_request'` on the **step** and no `if:` on the job (Q-b, Option A). No new job, no `needs`, no secret, no job renamed. A comment above the step says why: depth 2 gives `HEAD^1` and `HEAD^2` of the merge commit; a push is not checked because a red `ci` on push would block the API deploy; the accepted risk (a pull request checked against an older base is not rechecked when another merges first).
  - [x] 4.3 Add a wiring test to `apps/infrastructure/lib/ci-wiring.test.ts`: the `ci` job's checkout has `fetch-depth: 2`; the `ci` job holds the step, the step has the condition `github.event_name == 'pull_request'` and its command contains `--require-merge-commit`; the `ci` job block has no job-level `if:`; `db-migrate` / `deploy-infrastructure` still need `ci` and `e2e`. The existing tests stay unchanged.
- [x] **Task 5: Tests (AC: 5)**
  - [x] 5.1 Vitest tests of `checkSkew` with inline SDL and document strings (`// @vitest-environment node`): the four named cases of AC 5, each its own test, plus the cases in Testing Requirements.
  - [x] 5.2 One test of the git source reader in a temporary repository (`git init` in the OS temp directory, two commits), asserting it reads a ref without any network and fails clearly on a missing ref.
- [x] **Task 6: Docs and verification (AC: 3, 4)**
  - [x] 6.1 Add a short "Web and API deploy order" paragraph to `docs/infrastructure/1-frontend.md` (or the shard that already describes the Vercel deploy; the dev agent greps first): the rule of readiness G1-1, what the check does and does not prove (it cannot tell whether the API is deployed), how to add an exception. No diagram change.
  - [x] 6.2 Run V1 to V5 of the Verification Plan and record the output in the Dev Agent Record.

## Dev Notes

### Architecture & UX Gate Findings

- **Gate 1 and Gate 3: already run epic-wide, and this story is the result.** `_bmad-output/planning-artifacts/epic-readiness/epic-12-readiness.md` (`swept: true`, 2026-12-01):
  - **G1-1** gives the deploy order by hand for 12.1, 12.3, 12.4, 12.7 and 12.10: Vercel deploys the web from Git on its own, `deploy-infrastructure` runs only after `ci`, `e2e` and `db-migrate`, so the web is live about 2.5 to 3 minutes before the API; GraphQL rejects a whole document that names an unknown field or argument. An addition: the API pull request merges first and the web pull request waits for its green `deploy-infrastructure`. A removal: the web stops reading the field first.
  - **G3-1** created this story: nothing compares the web's documents with the deployed schema (`apps/web/codegen.ts` checks them only against the schema of the same commit). Consumers: Epic 12 (12.1, 12.3, 12.4, 12.7, 12.10) and Epic 11 (11.7, 11.13; 11.22 had the 2m41s break).
  - **Owner answer Q1 (2026-12-01):** keep this story and run it before 12.1. CI cannot tell whether the API is deployed, so a web pull request that reads a new field still waits for a green `deploy-infrastructure`; this check fails only the pull request that would open the window.
  - **No IaC gap:** no Lambda, queue, host or database object is added.
- **Lightweight guard (no subagent call):** the scope is one pure checker, one runner, one JSON file, one workflow step and tests. No new external service, data entity, migration, GraphQL change or infrastructure. The one thing the sweep did not spell out is the shallow checkout of the `ci` job (depth 1, so the base is not in the clone); the owner settled it on 2026-12-01 (Q-a = `fetch-depth: 2`), so it is a decision, not a missing prerequisite. No fresh Gate 1 or Gate 3.
- **Gate 2 (UI complexity and reusability): not applicable.** No UI, component, hook or copy. No split. No gap found by any gate, so no new prerequisite story and no `epics.md` or `sprint-status.yaml` addition other than this story's own status.

### What the check can and cannot catch

- It uses graphql-js `validate`, so it catches: an unknown field, argument, type or enum literal; a missing required argument; a variable declared nullable and used where the schema now requires non-null (`VariablesInAllowedPosition`); a changed return type that breaks a sub-selection.
- It does **not** catch: a changed response shape that a document still validates against (a field changing from object to list); an enum value sent as a variable value (a runtime value, not in the document); a resolver that now throws; whether the API deploy has finished; **a required (non-null) field added to an input type that a document passes through a variable** (`query($f: Filter) { events(filter: $f) }`): the field is not visible in the document, so AC 2's "a field that became non-null in an input" is delivered only where the document shows the input (a literal that omits the field, an argument that became non-null and a document omits it, a nullable variable used where the argument is now non-null). Running graphql-js `findBreakingChanges` on input types would close it (reasoned, not tried; not in this story's scope). State these limits in the docs paragraph (Task 6.1).
- Stale open tabs keep sending base documents after both deploys; direction B (base documents against the pull request's schema) is the check for them, and readiness G1-1 says a removal is never fully safe for them (return `null` from a nullable field instead, or take an exception with a reason).

### Current code state, what changes, and what must be preserved

- **`.github/workflows/ci.yml` (UPDATE).** Today the `ci` job's checkout is `actions/checkout@v4` with no `with:` (depth 1); the job runs install, lint, build, test-DB migrate and seed, `pnpm run test`, the a11y step and the coverage-badge check. There is no codegen step: the generated file `apps/web/src/generated/graphql.ts` is committed and regenerated by hand (`pnpm --filter web run codegen`). "After codegen" therefore means after `Run build` in the job order. The workflow runs on `push` to master and on `pull_request` to master; `db-migrate` and `deploy-infrastructure` run only on push to master and need `[ci, e2e]` (and `db-migrate`). The `backlog-ids` job already uses `fetch-depth: 0` and documents why; mirror its comment style. **Preserve:** the three job names, `needs`, the `if:` conditions of the two deploy jobs, the Node 24 pin, the turbo cache steps, and the rule that `backlog-ids` has no `needs`, no `if` and no `paths:` filter.
- **`apps/infrastructure/lib/ci-wiring.test.ts` (UPDATE, additive).** `jobBlock(jobId)` returns the text of one job and `needsOf` its needs; the new test reuses `jobBlock('ci')`. Existing assertions (job names, pull-request trigger, `pnpm run lint` and `pnpm run test` in `ci`, `needs` of the two deploy jobs, the `backlog-ids` standalone rule) must keep passing untouched. It runs through `pnpm run test` (`apps/infrastructure` `lib/**/*.test.ts`, node test runner).
- **`apps/web/package.json` (UPDATE).** One script and, if Design Decision 3 picks `tsx`, one devDependency; `graphql` (`^16.8.0`) is already a dependency and is the only library the checker needs. `pnpm-lock.yaml` changes only if a dependency is added (CI installs with `--frozen-lockfile`).
- **Schema assembly the API uses (read, not changed):** `apps/backend/src/server.ts` `buildServer()` reads every `*.graphql` file in `src/schema`, joins them with `\n` and calls graphql-yoga's `createSchema`. `apps/backend/src/explain-events-queries.ts` does the same and reads `apps/web/src/features/events/queries.graphql` through graphql's `parse`: the repository already treats the two folders as one contract.
- **Files read, not changed:** `apps/web/codegen.ts`, `apps/web/fix-codegen.js`, the 27 backend `*.graphql` files, the 30 web `*.graphql` files (counts of 2026-12-01).

### Design Decisions

All five are **answered by the owner on 2026-12-01: Option A in each** (recorded in `decisions/p-0-56.md`, section "Story 0.56"). They are repeated, with the options that were offered, in the Pre-Coding Approval Gate. The gate itself is still PENDING.

- **Q-a (Option A)** how the base reaches a depth-1 checkout, and whether that is compatible with AC 4: `fetch-depth: 2`, `HEAD^1` as the base, the base is a script parameter; AC 4 reworded.
- **Q-b (Option A)** the base on a push to master: no check on push; the step runs only on `pull_request`, with the condition on the step.
- **3 (Option A).** The checker lives in `apps/web/scripts/graphql-skew/` and runs with `tsx`.
- **4 (Option A).** The exceptions file `apps/web/graphql-skew-exceptions.json`; an unmatched entry warns, it does not fail.
- **5 (Option A).** graphql-js `specifiedRules` except `NoUnusedFragmentsRule`, over all web documents combined.

**Accepted risk (owner, Q-b):** a pull request that was checked against an older base is not rechecked when another pull request merges first, and nothing runs on the push. Record this in the docs paragraph (Task 6.1).

**When the merge-commit rule applies.** The rule "a `HEAD` that is not a merge commit fails" applies if and only if the runner gets `--require-merge-commit`, which only the CI step passes (the step itself runs only in a `pull_request` run). Without the flag the runner checks no parent count: V3 (manual, master or a local branch, `--base-ref HEAD`) therefore still passes, and so does any local replay with `--head-ref`. A missing base ref is an error with or without the flag.

### Data Type Compatibility & Migration Requirements

No changes required. The story adds no database column, no GraphQL type, field or argument, no migration and no TypeScript model: it only reads the existing `.graphql` files. The only generated file, `apps/web/src/generated/graphql.ts`, is not read or changed. The JSON exceptions file has its own validator (Task 3.1), so a malformed entry fails the run with a message instead of silently matching nothing. Per the standing rule on schema changes (AD-3): none are made here, so no Drizzle-kit migration is added.

### Package boundaries, state, loaders, i18n, analytics, cloud setup

- **Packages:** the checker is tooling for the web contract and lives in `apps/web/scripts/graphql-skew/` (Design Decision 3). Nothing here is a reusable UI component (`packages/ui`) or a reusable domain function (`packages/domain`): the logic reads files and git, which `packages/domain` must not do. It adds no zod, ajv, firebase, react-query, nuqs or zustand import; it uses `graphql`, already a web dependency.
- **State management:** none (no React). **Loader:** none (no async UI). **i18n:** no user-facing string, no locale key. **Analytics:** no event. **Cloud or external service:** none; no `SETUP_WALKTHROUGH.md` change. Vercel Deployment Checks (SETUP_WALKTHROUGH.md) read the `ci` job by its name, which does not change.
- **Planned changes in flight (Epic 11 and 12):** this story builds the check Epic 12 relies on; it changes no extraction, schedule, list-query, event-card, registration, link or geocoding code.

### Project Structure Notes

- New: `apps/web/scripts/graphql-skew/` (`check-skew.ts`, `sources.ts`, `exceptions.ts`, `run.ts`, tests beside them), `apps/web/graphql-skew-exceptions.json`.
- `apps/web/scripts/` already holds `.mjs` build helpers (`copy-maplibre-worker.mjs`); the new folder is TypeScript and is type-checked with the rest of `apps/web` (`tsconfig` includes `**/*.ts`), so it must compile under `pnpm --filter web exec tsc --noEmit` and `next lint`.
- `apps/web/vitest.config.ts` merges the React test config (jsdom); the new tests opt into `node` with a docblock.

### References

- `_bmad-output/planning-artifacts/epics.md` "Story 0.56" (and its Note), "Deploy order" lines of Stories 12.1, 12.1a, 12.3, 12.4, 12.7, 12.10.
- `_bmad-output/planning-artifacts/epic-readiness/epic-12-readiness.md`, G1-1 and G3-1, owner answer Q1.
- `.github/workflows/ci.yml`, `apps/infrastructure/lib/ci-wiring.test.ts`, `apps/web/codegen.ts`, `apps/backend/src/server.ts`, `apps/backend/src/explain-events-queries.ts`, `SETUP_WALKTHROUGH.md` (Deployment Checks), `_bmad-output/project-rules/testing.md`, `backend-database.md`, `security.md` (read; nothing in them changes).
- PR #293 (merge commit `2fef976`, Story 11.22): the replay case. On 2026-12-01 its base (`2fef976^1`) holds 6 `timezone` lines in `events.graphql` and its merge holds 7; the web `queries.graphql` goes from 10 to 20 `timezone` lines.
- Previous story in the epic, 0.55: format and review lessons. Relevant here: a check that must stay honest needs a test per branch, a refusal must be loud, and nothing may print an environment value.

## Global Rules References

- [x] `_bmad-output/project-context.md` (read; "Planned changes in flight: Epic 11 and Epic 12" block applied, nothing in it is touched)
- [x] Area rules read: `project-rules/testing.md` (testing trophy for `apps/*`; fixed clock rule not triggered, the checker reads no clock), `backend-database.md` and `security.md` (the backend is only read; no secret is involved)
- [x] `_bmad-output/planning-artifacts/story-content-structure.md`
- [x] `_bmad-output/planning-artifacts/story-split-gate.md` and the Epic 12 readiness sweep
- [x] Architecture spine: no decision is changed; AD-2 (one event query endpoint) is untouched
- [x] Infrastructure docs: `docs/infrastructure/` checked. `architecture-diagram.md` and `high-level-overview.md` change only when a service, queue, Lambda, scraper, database, host or major library changes; none does (CLAUDE.md section 4). A short deploy-order paragraph goes into the frontend shard (Task 6.1).
- [x] PRD: no functional requirement changes; tooling story.

## Implementation Plan (Rule-Compliant)

- **File Change Plan** (the dev agent stages these files by name, nothing else)
  - `apps/web/scripts/graphql-skew/check-skew.ts` (new, pure: `buildSchemaFromSdl`, `checkSkew`) + `check-skew.test.ts` (new).
  - `apps/web/scripts/graphql-skew/sources.ts` (new, working tree and git-ref readers) + `sources.test.ts` (new, temporary repository).
  - `apps/web/scripts/graphql-skew/exceptions.ts` (new, load and validate) + `exceptions.test.ts` (new).
  - `apps/web/scripts/graphql-skew/run.ts` (new, thin runner: argument parsing, exit code, output).
  - `apps/web/graphql-skew-exceptions.json` (new, `[]`).
  - `apps/web/package.json` (script `check:graphql-skew`; devDependency `tsx`, Design Decision 3 Option A, chosen by the owner) and `pnpm-lock.yaml` (changes with it; CI installs with `--frozen-lockfile`).
  - `.github/workflows/ci.yml` (`ci` job only: checkout depth, one step).
  - `apps/infrastructure/lib/ci-wiring.test.ts` (one additive test).
  - `docs/infrastructure/1-frontend.md` (or the shard Task 6.1 finds): one paragraph.
  - **Not touched:** `epics.md` (its AC 4 rewording, approved by the owner, is already applied by story creation on 2026-12-01; the dev agent makes no further edit), `backlog.yaml`, any `.graphql` file, `apps/web/src/generated/graphql.ts`, any migration, IaC, `SETUP_WALKTHROUGH.md`, `architecture-diagram.md`, `high-level-overview.md`, the `e2e`, `db-migrate`, `deploy-infrastructure` and `backlog-ids` jobs.
- **Rule Mapping**
  - Validate both directions → AC 1, 2; readiness G1-1.
  - One shared schema build that matches the API's own merge → `server.ts`; Task 1.2.
  - Exceptions visible in review, with reason and source → AC 4; Task 3.
  - No network, no secret in the check → AC 4; Q-a; the runner calls only local `git` and reads files; the history comes from the checkout step.
  - Missing base or non-merge `HEAD` fails the pull request run → owner rule (Q-a); Tasks 1.3, 1.4, 4.2; Testing Requirements.
  - Step on `pull_request` only, condition on the step → Q-b; Tasks 4.2, 4.3.
  - Job names and wiring kept → owner decision; `ci-wiring.test.ts`.
  - Testing trophy: tests beside the code with Vitest; `tsx --test` is not used for `apps/*` → `testing.md`.
  - Must pass on master → owner decision; V3.
  - Nothing merges, no production database, no AWS, no secret → owner decisions for the batch; the dev agent opens no merge, runs nothing against a remote.
- **Verification Plan** (all local)
  - **V1** `pnpm --filter web exec vitest run scripts/graphql-skew` passes (every test of Testing Requirements).
  - **V2** `pnpm --filter web exec tsc --noEmit`, `pnpm --filter web run lint`, `pnpm --filter infrastructure test` (the wiring test) pass.
  - **V3 (current master):** on master, `pnpm --filter web run check:graphql-skew` with the default base (`HEAD^1`) exits 0, and `--base-ref HEAD` (same commit both sides) exits 0. Record both outputs. Neither run passes `--require-merge-commit`, so neither is subject to the merge-commit rule (Dev Notes, "When the merge-commit rule applies"). If it fails on master, the failure is a real skew or a defect of the checker; fix the checker or stop and ask, never add an exception to make it pass.
  - **V3b (the merge-commit rule, by hand):** with `--require-merge-commit`, a run on a single-parent `HEAD` (this branch's tip is one) exits non-zero with the message of Task 1.4, and a run with `--head-ref <a merge commit>` (for example `2fef976`) passes that check. Record both. This is manual proof of the rule; the temporary-repository test is the permanent one.
  - **V4 (replay of PR #293):** `--base-ref 2fef976^1 --head-ref 2fef976` fails and names the `timezone` argument in a web document, or, if the base schema already served it (the line counts above show the schema side changed too), fails in direction B or passes; record which, and say honestly if the replay does not reproduce the break, with the reason. Do not tune the checker to force a failure.
  - **V5 (synthetic proof in the real repository):** in a scratch copy of the working tree (not committed), add a field to a web document that the base schema lacks, then remove a field a base document reads; both runs exit 1 with the fix text. Then revert.
  - **V6 (CI):** the first pull request run of the `ci` job shows the new step green and the job names unchanged. This is checked by the owner in the pull request (the dev agent opens none that merges).
  - **Not run, by design:** anything against production, a secret, AWS, a remote fetch by the script, or a merge.

## Pre-Coding Approval Gate

**Approval state: APPROVED by the owner (typed in the orchestrating session, 2026-12-02, after the story revision of commit 888600a).** The gate was not delegated (owner decisions, batch, 2026-12-01). On 2026-12-01 the owner answered Q-a and Q-b (both Option A), approved the AC 4 rewording and Design Decisions 3 to 5 (Option A), and added the merge-commit rule (relayed answer, request `gate-0.56-1`, recorded in `decisions/p-0-56.md`); the approval itself came on 2026-12-02. Each point below keeps the options that were offered; the chosen option is marked.

- [ ] Scope confirmation (AC 1 to 5; one checker, one runner, one JSON file, one workflow step, tests, one docs paragraph; no `.graphql` change, no migration, no IaC, no secret)
- [ ] Architecture and boundary confirmation (checker in `apps/web/scripts/graphql-skew/`, reads `graphql` already in `apps/web`, runs in the `ci` job, no new job)
- [ ] Testing plan confirmation (Vitest tests with inline SDL, temporary git repository tests including the non-merge `HEAD` case, wiring test, V1 to V5)
- [x] **Q-a answered: Option A** (owner, 2026-12-01): `fetch-depth: 2`, `HEAD^1` as the base, the base is a script parameter; AC 4 reworded and approved (applied in `epics.md` and above).
- [x] **Q-b answered: Option A** (owner, 2026-12-01): step only on `pull_request`, condition on the step, job names unchanged; accepted risk: a pull request checked against an older base is not rechecked when another merges first.
- [x] **Merge-commit rule added** (owner, 2026-12-01): in a `pull_request` run a missing base or a non-merge `HEAD` fails; Tasks 1.4, 4.2, 4.3 and Testing Requirements carry it; it applies only with `--require-merge-commit` so V3 still passes.
- [x] Design Decisions 3, 4 and 5 answered: **Option A** each (owner, 2026-12-01).
- [x] Explicit human approval state: **APPROVED** (owner, 2026-12-02)
- [ ] Gate 1/2/3 prerequisites: none open (Gate 1 and 3: Epic 12 sweep, this story is the prerequisite it created; Gate 2: not applicable, no UI)

### Design decisions (answered 2026-12-01; options kept for the record)

**Q-a. Is the base fetch compatible with AC 4 ("no network, no secrets")?** Today the `ci` job's checkout is depth 1, so the base branch's schema and web documents are not in the clone. The checkout step itself is a network read (with the job's default read-only token); the question was whether that counts.
- **Option A (CHOSEN by the owner, 2026-12-01):** `fetch-depth: 2` on the `ci` job's existing checkout. On a pull request the checked-out commit is GitHub's merge commit, so `HEAD^1` is the base-branch tip the merge was made against and the working tree is the merged result. The check runs only `git ls-tree` and `git show` on objects already in the clone: no `git fetch`, no network, no secret of its own; the checkout step provides the history. The base is a parameter of the script (`--base-ref`, default `HEAD^1`). AC 4 is reworded accordingly (approved). Cost: one extra commit in the clone. **Correction to the first draft:** the draft said that a single-parent commit checked out on a pull request would be caught by Task 1.3 ("missing ref"). That was wrong: with depth 2 a single-parent commit still has `HEAD^1` (verified locally), so nothing is missing and the wrong base would be used silently. The owner's rule closes this: in a `pull_request` run a `HEAD` without a second parent fails the check (Task 1.4, which looks for `HEAD^2`; applies with `--require-merge-commit`, see Dev Notes).
- Option B: keep depth 1 and add a step `git fetch --depth=1 origin <base_ref>` before the check. Same AC 4 reading and rewording, a second network call inside the job, and the base branch name must be passed in. Gives the live tip of the base rather than the merge-time tip.
- Option C: `fetch-depth: 0`, as the `backlog-ids` job does. Simplest to reason about; slows the `ci` job, the longest job, on every run, for a check that needs two commits.
- Option D: keep AC 4 literal. Not possible in the `ci` job without some fetch; it would mean committing a snapshot of the deployed schema, which goes stale and defeats the check.

**Q-b. `ci.yml` also runs on push to master; what is the base there?**
- **Option A (CHOSEN by the owner, 2026-12-01):** the skew step runs only when `github.event_name == 'pull_request'`; the condition is on the step, not on the job; the job, its name and its other steps are unchanged, so `ci-wiring.test.ts` stays green. Accepted risk (owner): a pull request checked against an older base is not rechecked when another pull request merges first. Reason: on a push the web is already live, and `db-migrate` and `deploy-infrastructure` both need `ci`, so a red `ci` on push blocks the very API deploy that closes the skew window and makes the break longer. The pull request run already checked the same pair. Accepted gap, recorded in Dev Notes: two pull requests merged in a race are not rechecked. "Passes on current master" is then true because the step does not run there; V3 still runs it by hand and records the result.
- Option B: run on push too, base `HEAD^1`, blocking. Catches the race. A red run stops the migration and the AWS deploy after the web is live: the worst moment for it.
- Option C: run on push, advisory (`continue-on-error: true`). Catches the race without blocking the deploy; a check nobody has to fix tends to be ignored, and the wiring test then pins an advisory step.

**3. Where the checker lives and how it runs.**
- **Option A (CHOSEN by the owner, 2026-12-01):** `apps/web/scripts/graphql-skew/` in TypeScript, run by `tsx` (added to `apps/web` devDependencies; the backend already uses `tsx ^4.16.2`), tests with Vitest. It checks the web contract and uses only `graphql`, already a web dependency.
- Option B: the same files run with Node's built-in type stripping, no new dependency. CI pins Node 24 and local Node 22.23 strips types unflagged, but every relative import needs a `.ts` extension, which `tsc` in `apps/web` rejects without `allowImportingTsExtensions` (a tsconfig change shared with the Next build). Rejected as the default.
- Option C: a new `packages/` tooling package with `tsx --test` (the `graphql-select` pattern). Rejected: a package, a `turbo` task and a build graph entry for one script that only the web contract needs.

**4. The exceptions file.**
- **Option A (CHOSEN by the owner, 2026-12-01):** `apps/web/graphql-skew-exceptions.json`, entries `{ name, direction, document, message, reason, source }`, matched on direction, document path and the validator's exact message; the file is validated on load; an entry that matches nothing prints a warning, not a failure (a failure would make every pull request after the API deploys fail until the entry is deleted, and the file is visible in review either way).
- Option B: same file, but a stale entry fails the run. Keeps the file clean; blocks unrelated pull requests the moment an API deploy makes an entry stale.
- Option C: match on `Type.field` coordinates instead of messages. Rejected: graphql-js does not give a stable coordinate for every rule (unknown type, variable position), so the matcher would need its own parser.

**5. Which validation rules run.**
- **Option A (CHOSEN by the owner, 2026-12-01):** graphql-js `specifiedRules` except `NoUnusedFragmentsRule`, over all web documents combined into one document (as codegen reads them). An unused fragment is not a skew.
- Option B: only `FieldsOnCorrectTypeRule`, `KnownArgumentNamesRule`, `KnownTypeNamesRule`, `ValuesOfCorrectTypeRule`, `ProvidedRequiredArgumentsRule`, `VariablesInAllowedPositionRule`. Narrower and quieter, but a rule left out (a scalar leaf, a sub-selection) is a silent gap, which is the failure this story exists to prevent.

## Testing Requirements

Vitest in `apps/web` (testing trophy, `testing.md`), `// @vitest-environment node`, no network, no database, no real clock. Each case is its own test.

- **AC 5, the four named cases:** (1) the web adds a field the base schema lacks: fails in direction A, names the document, the field and the "API pull request first" fix. (2) the API removes a field a base document reads: fails in direction B, names the document, the field and the "stop reading it first" fix. (3) an additive API change with an unchanged web passes. (4) a listed exception passes and appears in the output as accepted.
- Unknown argument, unknown type and unknown enum input value each fail (AC 1); a removed argument, a removed type, and an input field that became non-null (a nullable variable used where the argument is now `String!`, and a new required argument) each fail (AC 2).
- A fragment defined in one file and used in another validates (documents are combined); a fragment that nothing uses does not fail.
- The schema builder accepts the duplicate `scalar JSON` of the real schema files and an `extend type Query` split across files; one test builds the **real** `apps/backend/src/schema/*.graphql` and validates the **real** web documents against it (head against head passes: the "passes on master" proof in the suite, not only in V3).
- Exceptions: a blank `reason`, a blank `source`, an unknown key and an unknown `direction` each fail the file's validation; an entry for another document does not hide a finding; a stale entry warns and does not fail.
- Source reader: a temporary git repository with two commits; reading `HEAD^1` returns the first commit's files; a missing ref fails with a message naming the ref; the reader opens no network connection (it runs only `git ls-tree` and `git show`).
- **Merge-commit rule (owner rule, Task 1.4), in a temporary git repository, each its own test:** (1) a repository whose `HEAD` is a **non-merge** commit with one parent (so `HEAD^1` resolves and `HEAD^2` does not): `assertHeadIsMergeCommit` fails, and the runner with `--require-merge-commit` exits non-zero with a message that names the ref and says the `ci` job must check out the merge commit, and it fails **before** any schema is read (no validation output, never a pass). (2) a repository whose `HEAD` is a real merge commit (two branches merged with `--no-ff`): the same call passes and the check then runs with `HEAD^1` as the base. (3) a **root** commit as `HEAD` with `--require-merge-commit`: fails (no parent at all), and without the flag the missing base fails with the missing-ref message. (4) the same non-merge `HEAD` **without** `--require-merge-commit` and with `--base-ref HEAD` (the V3 shape) passes: the rule does not apply to manual runs. (5) `--head-ref` pointing at a merge commit passes the rule while `HEAD` itself is not a merge commit (the V3b shape).
- Output: a failure's text contains the document path, the validator message and the fix; no environment variable value appears.
- Wiring test (Task 4.3) in `apps/infrastructure/lib/ci-wiring.test.ts`: `fetch-depth: 2` on the `ci` checkout, the step's `if: github.event_name == 'pull_request'`, `--require-merge-commit` in the step's command, no job-level `if:` on `ci`, and the job names and `needs` unchanged.
- Definition of Done for Testing (`testing.md`): the happy path (a clean pair) and unhappy paths (each failure above) both exist; coverage does not drop.

## Deliverables Checklist

- [ ] `apps/web/scripts/graphql-skew/` (checker, sources, exceptions, runner) with tests
- [ ] `apps/web/graphql-skew-exceptions.json` (empty list)
- [ ] `check:graphql-skew` script and the `tsx` devDependency with the lockfile (Design Decision 3, Option A, chosen)
- [ ] `.github/workflows/ci.yml`: `fetch-depth: 2` and one step (on `pull_request`, with `--require-merge-commit`) in the `ci` job
- [ ] `apps/infrastructure/lib/ci-wiring.test.ts`: one additive test
- [ ] One paragraph in `docs/infrastructure/` (deploy order, what the check proves and does not, the accepted risk)
- [ ] Dev Agent Record with the V1 to V5 output (and V3b)

## Out of Scope

- Knowing whether the API is deployed (the web pull request still waits for a green `deploy-infrastructure` by hand, readiness G1-1).
- Changing the deploy order, adding a Vercel Deployment Check, or making the web wait for the API.
- Requiring the check in the GitHub ruleset ("Require status checks" is a repository setting no file can assert; the owner decides).
- Response-shape and runtime checks, a mock-server contract test, or comparing the generated TypeScript.
- Changing any `.graphql` file, the generated file, a resolver or a migration.
- The trusted client IP and per-IP limiter (Story 0.57).
- No prerequisite story is added by this story's gates.

## Definition of Done

- All five ACs satisfied, with the owner's answers to Q-a and Q-b applied and recorded.
- All tests of Testing Requirements pass, including the real-schema test and the wiring test; V1 to V5 recorded.
- The new check passes on current master (V3) and the `ci` job names are unchanged.
- Lint and type checks pass for `apps/web` and `apps/infrastructure`.
- `git status` shows only the files of the File Change Plan; no `.env` read, no environment value printed, no network call by the script, nothing merged.

## Completion Status

Status: done (implemented and code-reviewed; the owner reviews and merges pull request #297). The Pre-Coding Approval Gate was approved by the owner on 2026-12-02 after the revision of commit 888600a; Q-a and Q-b (both Option A), the AC 4 rewording, Design Decisions 3 to 5 (Option A) and the merge-commit rule were given by the owner on 2026-12-01 and are applied in this story, in `epics.md` (AC 4) and in `decisions/p-0-56.md`.

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5.5 (`claude-sonnet-5-5`), `bmad-dev-story`, 2026-12-01.

### Debug Log References

- Story creation: on 2026-12-01 a throwaway probe built the real backend schema with `buildASTSchema` and found the duplicate `scalar JSON` error (Task 1.2).
- Gate: approved by the owner on 2026-12-02 (see the gate section); the checkboxes were updated in the review-fix commit of pull request #297.
- Two fixture slips while writing tests (not checker defects): a `replace` hit the wrong `name: String`, and a schema that no longer references `Int` makes `Int` an unknown type (graphql-js only keeps referenced standard scalars, so the real API behaves the same).
- V5 direction B: first attempt deleted only the field line and left its description string, so the schema did not parse (exit 2, "could not run"); redone with both lines removed.
- `run-check --kind build` failed once (web#build, no diagnostic) and passed on the immediate rerun and on a direct `pnpm --filter web build`; not reproduced.

### Implementation Plan

- `check-skew.ts` (pure): `buildSchemaFromSdl` joins the SDL files like the API's `server.ts` and drops a repeated `scalar` declaration only; `checkSkew` validates all head documents against the base schema (direction A) and all base documents against the head schema (direction B), each as one combined document, with `specifiedRules` minus `NoUnusedFragmentsRule`; findings carry document, line, validator message and the direction's fix text; exceptions match on direction, document and exact message.
- `exceptions.ts`: JSON file validator (blank `reason`/`source`, unknown key, unknown direction fail) and loader.
- `sources.ts`: working-tree reader, git-ref reader (`rev-parse`, `ls-tree`, `show` only, no fetch, no env read) and `assertHeadIsMergeCommit` (`<ref>^2`).
- `run.ts`: `main(argv, options)` returns 0 pass, 1 skew, 2 could not run; `--base-ref` (default `HEAD^1`), `--head-ref`, `--require-merge-commit` (checked before any schema is read). Starts only when run directly, so tests import `main`.
- CI: `fetch-depth: 2` on the `ci` checkout and one step after `Run build`, `if: github.event_name == 'pull_request'` on the step, `pnpm --filter web run check:graphql-skew --require-merge-commit`. No job renamed, no job-level `if`, no `needs`, no secret.
- pnpm forwards the flag without `--` (`tsx scripts/graphql-skew/run.ts "--require-merge-commit"`), checked locally; `run.ts` also ignores a stray `--`.

### Completion Notes List

- All 6 tasks and their sub-tasks done. New tests: 46 Vitest tests in 3 files (`check-skew.test.ts` 24, `exceptions.test.ts` 7, `sources.test.ts` 15; at first implementation 43, the review patches added 2 and the review fix of pull request #297 added 1) covering the four AC 5 cases, AC 1 and 2 variants, fragments, the duplicate-scalar and `extend type` schema merge, the real backend schema against the real web documents, the exceptions validator, the git reader in temporary repositories, and the five merge-commit-rule cases; plus one wiring test in `ci-wiring.test.ts`.
- **Verification Plan commands run, results:**
  - V1 `pnpm --filter web exec vitest run scripts/graphql-skew`: 3 files, 46 tests pass (43 at first implementation).
  - V2: `pnpm --filter infrastructure test` wiring test passes (7/7 in `ci-wiring.test.ts`); `pnpm lint` (8/8 tasks, includes `web` lint) passes. `pnpm --filter web exec tsc --noEmit` exits non-zero with 37 errors, all in files this story does not touch (`*.test.tsx`, `e2e/*.spec.ts`, `fake-auth.test.ts`); the same 37 appear with this story's changes stashed, and none is in `graphql-skew`. Flagged as pre-existing, out of scope.
  - V3 (this branch; its history holds the PR 295 merge but HEAD is single-parent): default base `HEAD^1` exit 0 and `--base-ref HEAD` exit 0, both "GraphQL skew check passed: 30 head and 30 base document files, 27 head and 27 base schema files, 0 accepted exception(s)". Neither run passes `--require-merge-commit`.
  - V3b: `--require-merge-commit` on this single-parent HEAD: exit 2, "\"HEAD\" is not a merge commit (it has no second parent). On a pull request the ci job must check out GitHub's merge commit ..."; `--require-merge-commit --head-ref 2fef976 --base-ref 2fef976^1` passes the rule and reaches the validation.
  - V4 (replay of PR #293, `--base-ref 2fef976^1 --head-ref 2fef976`): exit 1, 6 findings in direction A: `Cannot query field "timezone" on type "Me"` (`apps/web/src/features/auth/queries.graphql:6`) and 5 x `Unknown argument "timezone" on field "Query.events"` (`events/queries.graphql` lines 3, 41, 241, 279, 318). The replay reproduces the break; the checker was not tuned.
  - V5 (real repository, edits reverted): adding `syntheticNewField` to the `me` query: exit 1, direction A, "Cannot query field "syntheticNewField" on type "Me"" with the fix text; removing `Me.timezone` from `auth.graphql` (base = HEAD): exit 1, direction B, "Cannot query field "timezone" on type "Me"" with the fix text. `git status` shows neither file changed.
  - V6 (CI run) is the owner's check in the pull request; nothing was pushed or merged.
  - Final gates through `run-check.ts` (unfiltered): lint 8/8 pass; build 8/8 pass (after the one unreproduced failure noted above); `--kind test` exit 1: 11 of 13 tasks pass, the web suite passes, and the only failures are 25 tests in `apps/infrastructure` (`FestgridBackendStack ...` and `invariant sweep`). They are environmental and pre-existing: they need `apps/infrastructure/lib/festgrid-backend-stack.test.ts`'s clean environment, and this sandbox exports deploy-style variables (`SUPABASE_URL`, `FIREBASE_*`, `SES_*`, alert addresses, `GEOAPIFY_API_KEY`, `DATABASE_URL`). With those unset 42 of 43 infrastructure tests pass; the remaining one, "FestgridBackendStack provisions correct resources", and "the job engine wiring (Story 10.1a)" also fail on a clean baseline with every change of this story stashed. This story changes nothing they read. Flagged to the owner; not fixed here.
- The check passes on current master (V3). On a push it does not run (Q-b).
- `epics.md` (AC 4 reworded on the owner's answer) and `backlog.yaml` (row FIND-261202-k0p, by the review) changed; every `.graphql` file, the generated file, IaC, `SETUP_WALKTHROUGH.md` and the architecture diagrams were not touched.

### File List

- `.github/workflows/ci.yml` (modified: `fetch-depth: 2`, one step)
- `apps/infrastructure/lib/ci-wiring.test.ts` (modified: one test)
- `apps/web/package.json` (modified: `check:graphql-skew`, `tsx` devDependency)
- `pnpm-lock.yaml` (modified: `tsx` for `apps/web`)
- `apps/web/graphql-skew-exceptions.json` (new)
- `apps/web/scripts/graphql-skew/check-skew.ts` (new)
- `apps/web/scripts/graphql-skew/check-skew.test.ts` (new)
- `apps/web/scripts/graphql-skew/exceptions.ts` (new)
- `apps/web/scripts/graphql-skew/exceptions.test.ts` (new)
- `apps/web/scripts/graphql-skew/sources.ts` (new)
- `apps/web/scripts/graphql-skew/sources.test.ts` (new)
- `apps/web/scripts/graphql-skew/run.ts` (new)
- `apps/web/scripts/graphql-skew/cli.ts` (new: unconditional entry point of `check:graphql-skew`)
- `docs/infrastructure/1-frontend.md` (modified: "Web and API deploy order")
- `_bmad-output/implementation-artifacts/0-56-check-in-ci-that-the-web-graphql-documents-work-against-the-deployed-api.md` (this story)
- `_bmad-output/implementation-artifacts/sprint-status.yaml` (status)
- `_bmad-output/implementation-artifacts/backlog.yaml` (modified: row FIND-261202-k0p)
- `_bmad-output/implementation-artifacts/deferred-work.md` (modified: the two deferred review findings)
- `_bmad-output/planning-artifacts/epics.md` (modified: AC 4 reworded)
- `_bmad-output/specs/ritual-session-orchestrator/decisions/p-0-56.md` (modified: owner answers, gate approval, delegated review answer)

### Change Log

- 2026-12-01: story created by `bmad-create-story` (status ready-for-dev; Pre-Coding Approval Gate PENDING).
- 2026-12-01: story revised on the owner's relayed answer (request `gate-0.56-1`, "change requested"): Q-a and Q-b recorded (Option A each); AC 4 reworded in the story and in `epics.md`; merge-commit rule added (Task 1.4, Tasks 4.1 to 4.3, Testing Requirements, V3b) with its scope stated (only with `--require-merge-commit`, so V3 still passes); wrong claim that Task 1.3 catches a non-merge `HEAD` corrected; Design Decisions 3 to 5 recorded as Option A; header, gate and Completion Status updated. Gate still PENDING. No other scope change; no code written.
- 2026-12-01: implemented by `bmad-dev-story` (status review): GraphQL skew checker in `apps/web/scripts/graphql-skew/`, `check:graphql-skew` script and `tsx` devDependency, `fetch-depth: 2` and one pull-request-only step in the `ci` job, wiring test, docs paragraph; 43 new Vitest tests; V1 to V5 recorded.

- 2026-12-02: code review by `bmad-code-review` (0 decision-needed, 2 patch applied, 2 defer, 21 dismissed). Owner's review of pull request #297 (2026-12-02) found three should-fix items, fixed in the review-fix commit: unconditional `cli.ts` entry point with a spawn test (the start-up guard in `run.ts` could exit 0 without running); AC 2's limit for required input fields passed through variables documented here and in `docs/infrastructure/1-frontend.md`; record made consistent (gate section, Completion Status, File List, test count, decisions file).

### Review Findings

Code review 2026-12-02 (range a371813..6ec65bd; Blind Hunter, Edge Case Hunter, Acceptance Auditor all returned). No AC is violated. 0 decision-needed, 2 patch, 2 defer, 21 dismissed.

- [x] [Review][Patch] A `.graphql` set that is empty on either side passes silently (renamed `apps/backend/src/schema` or `apps/web/src`, or a ref lacking them): fail with a message naming the dir and ref, so the check can never "pass" while checking nothing [apps/web/scripts/graphql-skew/sources.ts:46-62]
- [x] [Review][Patch] `git ls-tree` without `-z` quotes non-ASCII paths (`core.quotePath`), so such a file fails `endsWith('.graphql')` and is skipped unvalidated: use `-z` and split on NUL [apps/web/scripts/graphql-skew/sources.ts:55-60]
- [x] [Review][Defer] `unprocessed-payloads-hooks.ts` holds inline `gql` documents (four in that file; six in all, see the owner's review of #297) that neither this check nor codegen reads (AC 1 names `apps/web/src/**/*.graphql`) [apps/web/src/app/[locale]/moderator/tools/unprocessed-payloads-hooks.ts:17] — deferred, pre-existing
- [x] [Review][Defer] `--head-ref` without `--base-ref` keeps the base at `HEAD^1` of the checked-out commit, not of the named head (manual runs only; CI never passes `--head-ref`) [apps/web/scripts/graphql-skew/run.ts:25] — deferred, manual-run foot-gun
