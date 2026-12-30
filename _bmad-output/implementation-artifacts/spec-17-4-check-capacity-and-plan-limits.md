---
title: 'Story 17.4: check capacity and plan limits'
type: 'chore'
created: '2026-12-29'
status: 'done'
baseline_commit: '50aa356ad4b92e2fe56b6c64763476fdf7b7781b'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Before the public announcement the owner does not know at what load or usage the app stops. The production Discovery read was never load tested, a personal build was never timed at production size, and no vendor limit or alert is written down.

**Approach:** Load test the anonymous Discovery read on the production API, time one personal build on a local database filled to production size, and write one capacity page with each vendor's limit, current use and alert path. Numbers only the owner can read become a short fill-in list.

## Boundaries & Constraints

**Always:**
- The repo is public: no API address, account ID, email address or key in a committed file.
- The load test sends only the anonymous read and a `{__typename}` control, only while no deploy runs. It stops climbing when a level has more than 5% errors or a p95 above 10 s.
- The report says where latency was measured from (a cloud container outside Indonesia, through a proxy) and shows the control next to the read, so network time can be told apart.
- Each vendor figure carries its source page and date. A figure not found is written "not checked".

**Ask First:** more than 50 concurrent requests or 1,000 requests in total; any change to infrastructure, a vendor setting or a limit; a test with a signed-in account.

**Never:** no change to app code or infrastructure; no write to production; no budget alarm built here (it goes on the backlog); no key or password requested in chat.

</frozen-after-approval>

## Code Map

- `apps/web/src/features/discovery/get-discovery.graphql` -- the read the web sends; page size 10 (`use-discovery-events.ts`).
- `apps/backend/scripts/measure-discovery-build.ts` -- existing local timing of the build parts and of reads (`--events`, `--reads`); refuses a database that is not local.
- `apps/backend/src/lib/discovery/rebuild-user-bucket.ts` -- production logs `discovery_user_build` with `durationMs` and `parts`.
- `apps/infrastructure/lib/festgrid-backend-stack.ts` -- API Lambda 1024 MB, 28 s; usage plan 50 per second (most likely inert); alarms mail through SNS only when `OPS_ALERT_EMAIL` is set; no budget alarm.
- `docs/infrastructure/index.md` -- table of contents for the new page.

## Tasks & Acceptance

**Execution:**
- [x] `apps/backend/scripts/load-test-discovery.ts` -- new, about 100 lines: URL, levels and request count as arguments; prints p50, p95, max and errors by kind; applies the stop rule -- the owner can rerun it from Indonesia.
- [x] Run it at 1, 20 and 50 concurrent requests, about 100 per level for the read and for the control, the read twice so cold and warm are both seen.
- [x] Run `measure-discovery-build.ts` at `--events 1500` and `3000` on the local database, and count the build's database statements (each costs one network round trip in production).
- [x] `docs/infrastructure/10-capacity-and-plan-limits.md` -- new: results, limits (Vercel, Supabase with pooler connections, AWS Lambda concurrency and API Gateway, PostHog, Geoapify), current use, alert path, owner fill-in list.
- [x] `docs/infrastructure/index.md` -- add the link.
- [x] `_bmad-output/implementation-artifacts/backlog.yaml` -- one row for the missing budget alarm, and one for any budget missed or limit close to current use.

**Acceptance Criteria:**
- Given the production API with no deploy running, when the read runs at 20 and 50 concurrent requests, then p95 and errors per level are recorded against the 500 ms read budget.
- Given a local database with at least as many events as production shows (1,421 in the public read on 2026-12-29), when one personal build runs, then its time and parts are recorded against the 2 s budget, with what a local run leaves out.
- Given each of the five vendors, when the page is read, then it names the limit, the current use or exactly where the owner reads it, and how the owner is alerted.

## Design Notes

This session has no production database or AWS access, so the build is timed on seeded local data. The true production figure is the `discovery_user_build` log line in CloudWatch, which is on the owner's list.

At 50 concurrent requests up to 50 API Lambdas each hold one pooler connection. If the account's Lambda concurrency is low, the test can throttle the live API and the scheduled jobs for its few minutes.

## Spec Change Log

- 2026-12-29, during implementation: `measure-discovery-build.ts` predated the consent of Story 17.1, so its write was refused and its reads timed the date order. It now gives its test user consent, counts statements and stops when the list is not written.

- 2026-12-29, after review: the load script checks the answers' content, refuses unknown arguments, caps a run at 50 in flight and 1,000 requests, stops a failing pass early and exits 1. The local read timing is left out of the page, because it is not the production read.

## Completion Notes

- Legal docs: no change. No new personal data, vendor, cookie, storage key or retention rule: a test script, a timing script and an internal page.

## Launch-day checks (2026-12-30)

- The owner list was read where this machine has access; the figures are on the capacity page under "Read on 2026-12-30". Vercel usage, Supabase plan and egress, PostHog, Geoapify and the Bright Data balance are still the owner's to read.
- Found and fixed the same day (PR #586, spec-fix-push-key-and-end-before-start.md): push had never been sent, and a schedule ending before its start lost the whole post.
- Follow-ups on the board: FIND-261230-hl6, v4g, 2cy, lrh and BUG-261230-0l6.
- Story closed on 2026-12-30: all three acceptance criteria are met.

## Verification

**Commands:**
- `npx tsx src/run-check.ts --kind lint` and `--kind build` (from `mailbox-runner/`) -- expected: pass.
- `git grep -n "execute-api" -- docs/infrastructure/10-capacity-and-plan-limits.md apps/backend/scripts/load-test-discovery.ts` -- expected: no output.

## Suggested Review Order

**What was found**

- Start here: what holds for the launch and what does not.
  [`10-capacity-and-plan-limits.md:5`](../../docs/infrastructure/10-capacity-and-plan-limits.md#L5)

- Load test results, and what was not measured.
  [`10-capacity-and-plan-limits.md:12`](../../docs/infrastructure/10-capacity-and-plan-limits.md#L12)

- Personal build on local data, with what that leaves out.
  [`10-capacity-and-plan-limits.md:28`](../../docs/infrastructure/10-capacity-and-plan-limits.md#L28)

- Each vendor's limit, current use and notice.
  [`10-capacity-and-plan-limits.md:43`](../../docs/infrastructure/10-capacity-and-plan-limits.md#L43)

- Which failures nobody hears about.
  [`10-capacity-and-plan-limits.md:57`](../../docs/infrastructure/10-capacity-and-plan-limits.md#L57)

- What only the owner can read.
  [`10-capacity-and-plan-limits.md:68`](../../docs/infrastructure/10-capacity-and-plan-limits.md#L68)

**Load test script**

- Run limits refuse anything above what was approved.
  [`load-test-discovery.ts:128`](../../apps/backend/scripts/load-test-discovery.ts#L128)

- An answer counts only if it is the anonymous list.
  [`load-test-discovery.ts:36`](../../apps/backend/scripts/load-test-discovery.ts#L36)

- A failing pass stops sending early.
  [`load-test-discovery.ts:95`](../../apps/backend/scripts/load-test-discovery.ts#L95)

- Unknown flags never fall back to a full run.
  [`load-test-discovery.ts:48`](../../apps/backend/scripts/load-test-discovery.ts#L48)

**Timing script fix**

- The test user now consents, as Story 17.1 requires.
  [`measure-discovery-build.ts:69`](../../apps/backend/scripts/measure-discovery-build.ts#L69)

- A refused write stops the run.
  [`measure-discovery-build.ts:83`](../../apps/backend/scripts/measure-discovery-build.ts#L83)

- Every timed read must come from the personal list.
  [`measure-discovery-build.ts:105`](../../apps/backend/scripts/measure-discovery-build.ts#L105)

**Peripherals**

- Link from the infrastructure index.
  [`index.md:20`](../../docs/infrastructure/index.md#L20)

- Two deferred items on the board.
  [`backlog.yaml:5030`](./backlog.yaml#L5030)
