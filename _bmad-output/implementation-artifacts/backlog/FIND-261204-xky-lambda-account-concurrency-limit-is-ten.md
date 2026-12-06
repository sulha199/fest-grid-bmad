---
backlog_id: FIND-261204-xky
title: "Lambda account concurrency limit is 10, shared by every function, and API requests are throttled"
captured: 2026-12-04
---

# FIND-261204-xky: Lambda account concurrency limit is 10

## Capture

Found on 2026-12-04 while checking production after pull request 310 (API Lambda 1024 MB, `/go/` timeout 15 s).

The AWS account quota "Concurrent executions" (Lambda, `L-B99A9384`) is 10, adjustable, with no increase requested at the time of
the check. All Lambda functions of the account share it.

## Measured (read-only)

CloudWatch `Throttles` of the production API Lambda, per day (UTC):

| Day | Throttles |
|---|---|
| 11-27 | 55 |
| 11-28 | 14 |
| 11-29 | 25 |
| 11-30 to 12-02 | 0 |
| 12-03 | 5 |

After the deploy of pull request 310, 41 of 42 `/go/` requests in test bursts answered 302. The one 503 came after 2.3 s, in the
same minute as one Lambda throttle and one API Gateway 5XX, while the concurrency of the API Lambda reached 9. The burst was 20
parallel requests sent on purpose.

Not checked: which functions held the concurrency on the days with many throttles, and whether visitors saw errors then.

## Impact

A throttled API request fails at once. On `/go/` the visitor sees the "link no longer available" page with status 503; other API
requests fail the same way.

## Fix outline

1. The owner requests a quota increase (AWS Service Quotas, Lambda, "Concurrent executions").
2. Measure throttles again afterwards.
3. Only if throttles remain: consider reserved concurrency for the API Lambda, or one retry of `/go/` on a fast 5xx (that would
   change B-AC3 of Story 12.4, which allows no retry).
