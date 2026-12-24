---
backlog_id: FIND-261224-tm2
title: "CI flakes of 2026-12-17 to 24: triage of the week and the five open causes"
captured: 2026-12-24
status: fixed
resolved: 2026-12-24
---

# FIND-261224-tm2: CI flakes of the week 2026-12-17 to 24

## How it was measured

All 480 workflow runs since 2026-12-17: the logs of every failed job, and the end-to-end logs of the green runs too. Playwright retries twice
in CI, so a flaky end-to-end test leaves the run green and shows only as "N flaky" in the log (274 end-to-end logs read).

## Fixed here

| Cause | What showed it | Fix |
|---|---|---|
| axe read a control during its 150 ms hover transition (`color-contrast`) | the category and type drawer test (phone, dark): 68 flaky and 10 failed runs on 14 branches, also on `master` | `audit()` in `a11y.spec.ts` parks the pointer and waits for every finite transition and animation first. Before: 14 of 60 local runs failed. After: 0 of 120 for this cause |
| A second, hidden copy of the Discovery header while the streamed page is swapped in | `strict mode violation: filter-drawer-toggle resolved to 2 elements`, 9 runs, several specs | `openFilterDrawer` looks at the visible one only |
| A 40 px button measured 39.99993896484375 px | the live-event modal footer test, 4 runs | the height is rounded to 1/100 px before the comparison |
| A 50 ms vendor timeout (100 ms overall) that also had to cover the lease claim in the database | `adapter.test.ts` test 5, `callCount` 0 instead of 1 | the test uses 1 s |
| Focus set by `setTimeout(0)`, which can run before React has rendered the message | `link-blocks-content.test.tsx`, focus left on "Add block" (`master`) | product fix: the add form focuses from an effect. Not reproduced locally; the cause is read from the CI log and the code |

## Already fixed during the week (no change here)

- Jobs menu badge and "reaches Jobs from the profile menu": `81ff59f`.
- Hover motion test and the favorites snapshot test: `6661b3c`.
- 5 s / 1 s web test budgets on a loaded runner: `f3a6533`.
- "labels each group" in `EventDetailWrapper.test.tsx`: it waits inside `waitFor` now.
- Registration contact dialog and contact-section contrast: on the Story 12.6 Part C branch (pull request 429, commit `179c30c`), which adds
  the same settling to the contact scenarios. After it merges, its `settleTransitions` / `auditSettled` repeat what `audit()` does and can go.

## Not flakes

- `lib/festgrid-backend-stack.test.ts` "failing": turbo interrupted it because a web test had failed.
- The other red runs are failures of the branch under development (types, lint, fingerprints, gate tests, coverage).
- Nightly golden-prompt eval of 2026-12-22: Gemini answered 503 (high demand). A vendor outage, left as it is.

## Older flaky-test rows closed with this one

`FIND-261211-f4o`, `FIND-043`, `FIND-261109-lwy`, and the fixed post URLs of `FIND-261102-v0e` (its other two parts stay open).
