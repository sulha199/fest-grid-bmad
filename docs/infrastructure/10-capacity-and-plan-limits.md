# 10. Capacity and plan limits

Written for the public announcement (Story 17.4). Figures are from 2026-12-29 and go stale: read the linked vendor page before acting on a limit.

## In short

- For a launch of about 100 people the API has room: 900 test requests gave no HTTP or GraphQL error, at about 45 Discovery reads a second.
- The 500 ms read budget holds for one reader at a time. With 20 warm requests in flight the p95 is 519 ms; with 50 it is 1.2 s. The first requests of a burst took up to 3 s. These are the figures of 29 December, before the Discovery rotation: after it the server's own read time under the same test fell from a p95 of 976 ms to 240 ms (see "After the Discovery rotation"). The measurement from outside Indonesia was not repeated.
- A personal build is far inside its 2 s budget on a local database. In production it took 443 to 691 ms (read on 2026-12-30).
- Nothing tells anyone when AWS costs rise: there is no budget alarm.
- **AWS is on the free plan and its access ends.** Read by the owner on 2026-12-30: USD 97.32 of credits and 53 days left (about 2027-02-21). It is not charged, but access stops when either runs out: upgrade to a paid plan before that.

## Read on 2026-12-30

| What | Reading |
|---|---|
| Personal build, production | 443, 691 and 677 ms (budget 2 s) |
| Discovery read from Indonesia, direct to the API, 1 reader | read p50 1.02 s, p95 1.08 s; control p50 0.73 s; no errors. Over the 500 ms budget, mostly network time |
| AWS Lambda account concurrency | 1,000 |
| API errors | none since 25 December (138 errors and 4 throttles on 23 and 24 December) |
| Alerts | 4 CloudWatch alarms in OK (a fifth, on the ingestion dead-letter queue, was added after this reading); SNS delivered 7 of 7 in 90 days |
| AWS budget | none |
| CloudFront, December | 88,000 requests, 0.37 GB |
| Supabase | database 213 MB of 500; 16 of 60 connections |
| Amazon SES | sandbox (200 a day, verified recipients only); domain identity failed |
| Bright Data | every run of 23 to 30 December succeeded (44 to 46 a day); 4,861 records in December, 5,000 free a month (docs) |
| Apify, Free | USD 0.0004 of 5 used in the cycle from 23 December |

## Load test of the Discovery read

The web's own first request (10 events, anonymous), 100 requests in each pass, with a `{__typename}` request as a control that reads no data. It started at 10:45 UTC (17:45 in Jakarta) with no deploy running. That is not a quiet hour by the clock, but the site had not been announced, so real traffic was probably low (not measured). It went straight to API Gateway; a visitor's browser goes through the web's `/api/graphql` route on Vercel first, which was not tested. Times are from a cloud container outside Indonesia, through a proxy.

| In flight | Read, first pass p50 / p95 | Read, second pass p50 / p95 | Control p50 / p95 | Reads a second (second pass) | Errors |
|---|---|---|---|---|---|
| 1 | 167 / 224 ms | 170 / 192 ms | 88 / 112 ms | 6 | 0 |
| 20 | 323 / 2933 ms | 427 / 519 ms | 63 / 106 ms | 44 | 0 |
| 50 | 574 / 2623 ms | 1058 / 1227 ms | 70 / 110 ms | 45 | 0 |

- **The first pass at 20 and 50 had slow requests of 2.7 to 3.0 s,** which fits new Lambdas starting (and the client opening new connections).
- **Reads stopped speeding up at about 45 a second,** while the control reached 481. The limit is most likely behind the Lambda, in the database: each API Lambda holds one pooler connection, and a Nano project gives the pooler 15 database connections to share. This is inferred, not measured. Each pass lasted a few seconds, so this is a burst rate.
- **The API runs in `us-east-1`.** A visitor in Indonesia adds a long network round trip to each request. It was not measured.

This run counted HTTP and GraphQL errors only. `apps/backend/scripts/load-test-discovery.ts` now also fails an answer that is not the anonymous list; a two-request check with it at 11:01 UTC got that list.

## After the Discovery rotation (30 December 2026)

Measured after PR #588 was deployed (12:23 UTC): the shared list now holds every event of the 60-day window and each read orders it for the device. The same script and levels as above (`load-test-discovery.ts`, 900 requests, 600 of them reads) ran from 12:24 to 12:30 UTC. No request failed, and the API log had no `ERROR` line.

**Server time, from the API Lambda's log.** It does not depend on where the test runs from. The earlier run's reads are in the same log at 10:45 UTC on 29 December.

| Server time | Before | After |
|---|---|---|
| Discovery read (`discovery_read`), p50 / p95 | 299 / 976 ms | 29 / 240 ms |
| Lambda invocation (reads and control), p50 / p95 | 58 / 958 ms | 34 / 145 ms |
| New Lambdas started during the run | 47 | 25 |
| Highest memory used, of 1,024 MB | 273 MB | 282 MB |

The test sends one identical request, so after the change almost every read is answered from the 60 s cache; before it there was no cache. Separate small samples of the other paths, server p50 / p95:

| Read | Requests | Server time |
|---|---|---|
| First visit | 20 | 22 / 75 ms |
| Return visit, 200 seen keys | 20 | 19 / 51 ms |
| Return visit with a location | 20 | 27 / 179 ms |
| With a location, nothing cached | 8 | 167 / 233 ms |

**From Indonesia, direct to the API.** Not comparable with the table above this section, which was measured from another place.

| In flight | Read, first pass p50 / p95 | Read, second pass p50 / p95 | Control p50 / p95 | Reads a second (second pass) | Errors |
|---|---|---|---|---|---|
| 1 | 1222 / 1264 ms | 1217 / 1266 ms | 736 / 759 ms | 0.9 | 0 |
| 20 | 1224 / 3893 ms | 530 / 1258 ms | 278 / 749 ms | 22 | 0 |
| 50 | 1209 / 1339 ms | 806 / 1259 ms | 469 / 755 ms | 42 | 0 |

- **One reader went from 1.02 s to 1.22 s on this path.** The answer now carries 600 ids: 46 KB, of which the ids are 24 KB, and API Gateway does not compress it.
- **Through the web's `/api/graphql` route, which is what a browser uses,** the same answer is 17 KB (Brotli) and took 0.69 to 0.74 s warm, 1.8 s on the first request (three requests).
- **The shared list held 1,165 events after its first build** (today 536, next 7 days 770, 240 starting soon), up from 356. The build took 2.05 s; the request that started it, the first after the deploy, waited 5.8 s.
- **Not measured:** the signed-in personal list and its build (none ran after the deploy), the refresh of a used-up list, and the throughput limit from the same place as on 29 December.

**To measure again after a change,** from `apps/backend`, off-peak and while no deploy runs. The URL and the log group are read from the AWS account and are never committed.

```
npx tsx scripts/load-test-discovery.ts --url <GraphQL URL>
npx tsx scripts/measure-discovery-read.ts --url <GraphQL URL> --log-group <API Lambda log group>
```

The first is the load test (compare its server time with the table above, over the same minutes of the API log). The second times the other read paths one request at a time, prints their server time and checks that the rotation works.

## Personal build

`apps/backend/scripts/measure-discovery-build.ts` on a local database, one user with signals and the personalization consent. Production's public read counted 1,421 events.

| Events | Candidates | Build | Database statements (slot claim included) |
|---|---|---|---|
| 1,500 | 1,036 | 114 to 139 ms | 18 |
| 3,000 | 2,043 | 167 to 230 ms | 18 |

- **Two runs on the same container** gave the low and high figures.
- **The data is simpler than production's:** one schedule an event, no posts or accounts, and no calendar, Not-interested or already-seen rows for the user.
- **A local run has no network and a faster CPU.** Production adds a round trip for each statement (18 round trips of 10 ms are 0.2 s, of 50 ms 0.9 s) and slower Lambda and database processors. There is a wide margin, but the true figure is the `discovery_user_build` line in CloudWatch (`durationMs` and `parts`).

Until this story the script did not give its test user the consent that Story 17.1 requires, so its write was refused and its reads timed the date order.

## Plan limits, current use and alerts

"Current use" that only a dashboard shows is on the owner list below. Free plans are assumed for Vercel, Supabase, PostHog and Geoapify: the owner confirms.

| Service | Limits | Current use | How you hear of it |
|---|---|---|---|
| Vercel, Hobby ([plan](https://vercel.com/docs/plans/hobby)) | Each month: 100 GB transfer, 10 GB origin transfer (every GraphQL call through the web counts), 1,000,000 function invocations, 4 CPU-hours, 360 GB-hours, 1,000,000 CDN requests. 100 deployments a day. Over a limit the team can be paused, usually for 30 days. | 10 deployments in the 24 hours before the test. Rest: owner list. | Web and email "Usage limit reached" ([notifications](https://vercel.com/docs/notifications)). Per-threshold alerts are Pro only. |
| Supabase, Free, Nano ([pricing](https://supabase.com/pricing), [compute](https://supabase.com/docs/guides/platform/compute-and-disk)) | 500 MB database, 5 GB egress, 50,000 monthly users. 200 pooler clients, pool size 15, 60 direct connections. Paused after 1 week without activity. Over quota: notice, then restrictions (read-only, 402 or pause). | Owner list. Each API Lambda in use holds one pooler client, and the scraper, AI and other functions add theirs. | A notice when a quota is exceeded ([billing FAQ](https://supabase.com/docs/guides/platform/billing-faq)). |
| AWS Lambda ([limits](https://docs.aws.amazon.com/lambda/latest/dg/gettingstarted-limits.html), [pricing](https://aws.amazon.com/lambda/pricing/)) | 1,000 concurrent executions by default, lower on new accounts, shared by all functions. Free each month: 1,000,000 requests, 400,000 GB-seconds. | 50 requests in flight ran without errors. The account's figure: owner list. | Nothing. No budget alarm. |
| AWS API Gateway ([limits](https://docs.aws.amazon.com/apigateway/latest/developerguide/limits.html), [pricing](https://aws.amazon.com/api-gateway/pricing/)) | 10,000 requests a second, 5,000 burst by default. 1,000,000 REST calls a month free for 12 months on older accounts; newer accounts get credits. The stack's usage plan (50 a second) most likely limits nothing; this test cannot tell. | Owner list (bill). | Nothing. |
| AWS CloudFront ([pay as you go](https://aws.amazon.com/cloudfront/pricing/pay-as-you-go/)) | Serves the event thumbnails. Always free each month: 1 TB out, 10,000,000 requests. | Owner list. | Nothing. |
| PostHog, Free ([pricing](https://posthog.com/pricing)) | Each month: 1,000,000 analytics events, 5,000 session recordings (the web records sessions), 1,000,000 feature flag requests. Above: charged, or dropped if a billing limit is set. | Owner list. | Email to owners at 80% and 100%. |
| Geoapify, Free ([pricing](https://www.geoapify.com/pricing/), [terms](https://www.geoapify.com/terms-and-conditions/)) | 3,000 credits a day, 5 requests a second. The daily limit is soft: they write first, and may block. "Powered by Geoapify" and OpenStreetMap credit are mandatory; the web map keeps MapLibre's default credit control, which shows the map style's credit (not checked on screen). Used for map tiles, address search and geocoding. | Owner list. | Email from Geoapify. |

## Alert path

| What goes wrong | Who hears |
|---|---|
| Scraper provider degraded, no posts saved, daily Discovery run incomplete, messages in the ingestion dead-letter queue ([runbook](./11-ingestion-dlq-redrive.md)) | CloudWatch alarm, SNS email to `OPS_ALERT_EMAIL` (the subscription must be confirmed) |
| A user reports a system error | Email to `SYSTEM_ERROR_ALERT_EMAIL`, at most 10 in 10 minutes |
| A Vercel, Supabase, PostHog or Geoapify quota | That vendor's notice (table above) |
| AWS cost | Nobody. AWS Budgets notices are free: create one in Billing, Budgets |
| Lambda throttled, or messages in the scraping or AI-processing dead-letter queue | Nobody: no alarm |
| The API is slow, errors, or is down | Nobody: no alarm on API errors or latency, and no uptime check |

## Owner list

Read these once before the announcement.

1. Vercel, Usage: Fast Data Transfer, Fast Origin Transfer, Function Invocations, Active CPU.
2. Supabase: the plan, compute size and region; database size and egress.
3. AWS: Lambda "Account-level concurrency"; this month's bill; create a budget with an email alert; confirm the SNS alert subscription.
4. PostHog, Billing: events and recordings this month.
5. Geoapify: credits used a day. On the site, open the place picker and check that the map shows "Powered by Geoapify".
6. CloudWatch, API Lambda logs, once someone has opted in: `filter @message like /discovery_user_build/`.

## Not covered here

Story 17.4 asked for the five vendors above. Also able to stop a launch, and not checked here: the Google sign-in consent screen (publish it), Amazon SES sending limits, and the Apify, Bright Data and Gemini budgets that keep events coming in.
