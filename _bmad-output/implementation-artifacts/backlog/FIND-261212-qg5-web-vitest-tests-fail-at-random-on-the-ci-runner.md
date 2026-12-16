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

## Cause and fix (2026-12-15)

**Cause: CPU starvation on the shared 2-core CI runner, not a logic bug, plus one real ordering gap.** `pnpm run test` runs the web
tests next to the backend, ui and domain tests, so a web test file runs about 5 to 8 times slower than on an idle machine (the
`correction-dialog` file: 3.6 s idle, 14 s in a green CI run, 16 to 22 s in the failed ones; `favorites-content`: 3.5 s idle, 17 s green,
21 to 28 s failed). Three different things ran out of a fixed budget:

1. `correction-dialog.test.tsx`, "handles successful AI extraction...": the first test that calls `findByRole("button", ...)` for the
   trigger. One role query in the open dialog costs about 15 ms idle (jsdom computes the accessible name and visibility of every
   element) and several hundred ms under load, and `findBy*` has a 1000 ms budget that includes that cost. Evidence: the failure is
   the same test, same line (309), in 6 of 6 failed CI logs of 2026-12-05 to 2026-12-12 (the DOM dump shows the dialog rendered); a
   timing probe under a 9-way shared core measured 700 to 850 ms for the one lookup that passes at 63 ms idle.
2. `favorites-content.test.tsx`: heavy list tests (up to 0.45 s idle) passed the 5000 ms default `testTimeout` under load. Evidence:
   the CI run of 2026-12-12 that failed the 5000 ms timeout; the file takes 17 to 28 s in CI against 3.5 s idle.
3. `onboarding-subscribe-step.test.tsx`: the test read the PostHog capture mock right after `findByTestId` resolved on the notice, but the
   `subscription_cap_upgrade_cta_shown` event is captured by a passive `useEffect` in `UpgradeCta`, which can run after the notice is in
   the DOM. This is an ordering gap that load makes visible; the signature (`expected [] to deeply equal [...]` with the notice
   present) matches it. Not reproduced locally (6 of 6 and 6 of 6 green before the change), so this one rests on the code reading.

**Reproduction** (kept out of the repo): the test files pinned to one core (`taskset -c 0`) with 8 busy loops on the same core, 4 to 6
runs per setting. 2 busy loops: 6 of 6 green (not slow enough). 8 busy loops: `correction-dialog` failed 4 of 6, every time with the
trigger-button error; `favorites-content` failed 6 of 6, with "Test timed out in 5000ms" on 2 to 4 tests per run;
`onboarding-subscribe-step` green.

**Fix** (test files only, each narrow and commented with this id; no assertion changed, no skip, no retry):

- `correction-dialog.test.tsx`: Testing Library `asyncUtilTimeout` 4000 ms for this file (kept under the 5000 ms test timeout so a real miss
  still reports the missing element), restored in `afterAll`.
- `favorites-content.test.tsx`: `vi.setConfig({ testTimeout: 20000 })` for this file.
- `onboarding-subscribe-step.test.tsx`: `await waitFor(...)` for the capture before the exact-calls assertion.

**After the fix**, same stress: `correction-dialog` 0 of 6 failed, `favorites-content` and `onboarding-subscribe-step` 0 of 4 failed.

**Open**: a green CI on the fix pull request proves nothing, the flake was rare per run. Watch the `web#test` step of the next several
master runs. Other web test files with a 1000 ms `waitFor` or `findBy*` around a heavy render can fail the same way under load; they have
not failed in CI so far. If one does, apply the same file-level budget, and consider setting `asyncUtilTimeout` for all web tests in
`apps/web/vitest.setup.ts`. Giving the web tests fewer workers than cores was not tried.

## Not verified (before the 2026-12-15 analysis)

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

## Until then (before the fix)

Rerun only the failed job (`gh run rerun <run> --failed`) and check that the failing test is not one the change touched. Do not edit these
tests inside an unrelated pull request.
