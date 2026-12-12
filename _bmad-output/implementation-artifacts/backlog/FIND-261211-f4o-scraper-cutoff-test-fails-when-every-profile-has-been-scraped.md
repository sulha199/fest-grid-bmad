---
backlog_id: FIND-261211-f4o
title: "Two scraper tests fail when the database holds no never-scraped profile: they ignore the 1 h scheduled margin"
captured: 2026-12-11
---

# FIND-261211-f4o: scraper cutoff test depends on the shared database

## Capture

Found on 2026-12-11 by the Story 0.57 pipeline spike: its test check stopped on two backend failures that no story caused.

- `apps/backend/src/lambdas/scraper.test.ts`: "the batch row records why a cycle found no targets, and only then" and the enclosing
  "scraper lambda daily-batch branch: scheduled cycle vs manual invoke (2026-10-24)".
- When the cycle finds no targets, the test asserts `skipped as scraped since 2000-01-01T00:00:00.000Z`. The code
  (`resolveScrapeDueCutoff`, `SCHEDULED_SCRAPE_DUE_MARGIN_MS` = 1 h) returns `1999-12-31T23:00:00.000Z` for a scheduled cycle.
- The assertion only runs when `batch.targetsFound === 0`. With a never-scraped profile in the shared database the other branch runs and the
  test passes, so the failure comes and goes with the data. It fails when run alone on the Story 0.57 branch, whose scraper, domain and
  database code is identical to master.

## Fix

Expect `scheduledTime - SCHEDULED_SCRAPE_DUE_MARGIN_MS` (import the constant), or compute the expected string from the same helper.

## Until then

Both failures are listed with a note in `_bmad-output/specs/ritual-session-orchestrator/mailbox-runner/test-baseline.json`, so the pipeline's test check
counts only new failures. Remove the two entries when this row is fixed.
