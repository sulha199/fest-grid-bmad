---
backlog_id: FIND-261212-qg5
title: "Web unit tests fail at random on the CI runner: a different test each run, and a rerun of the failed job passes"
captured: 2026-12-12
---

# FIND-261212-qg5: web unit tests flake on the CI runner

## Capture

Found on 2026-12-12 while landing PR 317 (documents and one tooling test; no `apps/` or `packages/` code changed). The
`Continuous Integration` job failed twice on the same code in `web#test`, each time on different tests. After a rerun of only the failed job
(same commit) it passed.

| Run | Test file | Test | Failure |
|---|---|---|---|
| 1 | `apps/web/src/features/events/correction-dialog.test.tsx` | "handles successful AI extraction, overwrites fields except main schedule id, and submits with source: 'ai_assisted'" | `Unable to find role="button"` with the name `AiAssistedCorrection.triggerButtonLabel` |
| 2 | `apps/web/src/features/onboarding/onboarding-subscribe-step.test.tsx` | "subscription cap refusal" > "shows the notice inline in place of the add button..." | `expected [] to deeply equal [...]`: the `subscription_cap_upgrade_cta_shown` event was not captured |
| 2 | `apps/web/src/app/[locale]/favorites/favorites-content.test.tsx` | "finalizes a pendingRemoval favorite immediately when a filter change triggers..." | `Test timed out in 5000ms` |

The other failures printed in those logs (infrastructure, backend) are "Interrupted while running" lines: turbo stops the other tasks
when `web#test` fails, so they are not separate failures.

## Why it looks like a flake and not a regression

- The same code passed on `master` three times (merge commits of PR 316, PR 318 and PR 319).
- The failing test is different in each run, and one of the three is a plain timeout.
- The rerun of the failed job on the same commit passed, with no change.

## Not verified

- The cause. A guess: the runner is slow when the whole suite runs, so a test that waits for an async effect or for the 5 s default
  timeout loses the race. In run 2 the `domain` and `ui` test tasks took about 3 minutes each before `web#test` started. Nobody has
  measured this.
- Whether the same three tests, or others, fail on other branches. Check the `Continuous Integration` runs of the last two weeks for a
  failing `web#test` followed by a green rerun before choosing a fix.

## Fix (direction, not decided)

1. Count the reruns first: list failed `web#test` runs that a rerun turned green, with the test names, so the worst offenders are known.
2. For each repeat offender, wait for the effect with `waitFor` or `findBy*` instead of reading the DOM at once, and give a slow test its
   own timeout. The default `testTimeout` of 5 s is the same for every test today.
3. Only if the offenders are many and spread out: a Vitest `retry: 1` for CI, or a lower worker count in CI. A retry hides real
   flakes, so it comes after step 2 and is logged when it fires.

## Until then

Rerun only the failed job (`gh run rerun <run> --failed`) and check that the failing test is not one the change touched. Do not edit these
tests inside an unrelated pull request.
