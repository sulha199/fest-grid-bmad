# 2. Backend

The backend is built entirely with TypeScript on a serverless architecture using AWS.

*   **API Layer:**
    *   **Service:** **Amazon API Gateway**.
    *   **Description:** This layer exposes the backend logic to the frontend.
    *   **Reasoning:** Amazon API Gateway is a feature-rich, providing crucial capabilities like request validation, authentication, and, most importantly, **native throttling and rate limiting**. These features are essential for fulfilling the requirements in Section 3.8 of the PRD to protect the backend and the Gemini API from abuse. The AWS Free Tier includes 1 million API calls per month for the first 12 months.

*   **Compute Layer (Business Logic, Workers):**
    *   **Service:** **AWS Lambda** (Node.js 24 runtime)
    *   **Description:** All backend logic, from handling API requests to scraping and AI processing, will be implemented as TypeScript functions running on AWS Lambda.
    *   **Reasoning:** Lambda is the core of the serverless architecture. It's highly scalable, cost-effective (with a permanent free tier of 1 million requests per month), and eliminates server management.

*   **Queuing System:**
    *   **Service:** **Amazon SQS (Simple Queue Service)**
    *   **Description:** SQS will manage the `ScrapingQueue`, `AIProcessingQueue`, and `DataIngestionQueue`, decoupling the different parts of the event processing pipeline.
    *   **Reasoning:** SQS is designed for building resilient, distributed systems. It's perfect for managing the flow of tasks between the different Lambda functions in the pipeline and has a generous permanent free tier (1 million requests per month).
    *   **Highlight recompute in the 5-minute job sweep (Story 11.13, AD-59 Rule 4):** the existing `job-engine-sweep` (Scraper Lambda) also rewrites the stored card highlight of active events whose `highlight_rules_version` is older than the code's. Database only, no LLM call, capped at 100 events per run; it runs after the late-result step and before retention, so a slow run can only delay retention and the job notices by one tick.
    *   **Idle-tick gate (poll-and-drain):** In prod the three consumer Lambdas drain their queue on a 5-minute EventBridge tick (`pollAndDrainQueue`). A 20 s SQS long poll on every empty tick was billed Lambda time (about 15,100 GB-s/day idle across the three, about 92% of the roughly 16,500 GB-s/day the account used, which ran the 400,000 GB-s/month free tier out around day 24), so each receive now short-polls first and only long-polls when `GetQueueAttributes` reports visible, delayed or in-flight messages (short polling alone can miss messages on a small queue). The counts are approximate, so any other message sent just before a tick can wait one extra tick; the AI Lambda skips the gate for the receive after it enqueues a chain step or a resumed retry (`longPollHint`), because those are sent seconds earlier and the counts may not show them yet. This supersedes the plain `WaitTimeSeconds: 20` of Story 0.40 AC9 (see `spec-poll-and-drain-empty-tick-gate.md`).

*   **Scheduled Tasks (Cron Jobs):**
    *   **Service:** **Amazon EventBridge**
    *   **Description:** EventBridge will be used to trigger the scraping Lambda function on a recurring schedule.
    *   **Reasoning:** EventBridge is a reliable and flexible service for scheduling events and has a free tier that will cover the project's needs.

*   **Direct Lambda Invoke (scoped exception to the three-queue rule) — manual "AI-Assisted Correction" extraction (Story 4.2b):**
    *   **Service:** **AWS Lambda asynchronous invoke** (`InvocationType: 'Event'`) from the API Lambda to the AI Lambda, tracked in the `manual_extraction_jobs` table (polled via `Query.extractionJob`).
    *   **Description:** After its synchronous pre-checks, `extractEventDataFromUrl` inserts a job row and async-invokes the AI Lambda with `{ jobType: 'manual-extraction', jobId }`. The AI Lambda (the only Lambda bundling the image-processing runtime for the pre-AI face blur, Story 3.20) claims the row atomically, builds the Gemini request with the blur, and writes the result. IaC: `aiProcessorLambda.grantInvoke(apiLambda)`, `AI_PROCESSOR_FUNCTION_NAME` on the API Lambda, and `configureAsyncInvoke({ retryAttempts: 0 })` on the AI Lambda.
    *   **Reasoning:** In prod the AI Lambda has no SQS trigger (only a 5-minute EventBridge poll-and-drain), so routing a user-attended request through `AIProcessingQueue` would mean up to ~5 minutes of waiting (more behind a bulk-scrape backlog). The job writes no `posts`/`events` rows and is not pipeline work, so this is **not** a precedent for pipeline work, which must still go through the queues. A non-terminal job older than 5 minutes is reported `FAILED` lazily when polled; no sweep cron is needed.

*   **Visitor IP and per-IP limit (Story 0.57, AD-7):**
    *   **Trust rule:** the web proxy (`apps/web/src/app/api/graphql/route.ts`) forwards the visitor IP in `x-festgrid-client-ip` and a shared secret in `x-festgrid-proxy-secret` (`GRAPHQL_PROXY_SECRET`, a CDK-generated Secrets Manager secret the owner copies to Vercel). `createContext` (`apps/backend/src/lib/auth/context.ts`) trusts the forwarded IP only when the secret matches in constant time; otherwise `GraphQLContext.clientIp` is the API Gateway source IP (`event.requestContext.identity.sourceIp`). That fallback is a safety net, not a verified visitor IP: on the default edge-optimized REST API `sourceIp` may be a CloudFront edge address, so direct callers can share a bucket. This is not verified on the deployed stage; Story 12.10 verifies it on the dev stage and decides how the fallback is built (owner decision 2026-12-11, option (c)). A forged header sent straight to the API Gateway URL is ignored. IPv6 is keyed by its /64 prefix.
    *   **Limiter:** `takeFixedWindowSlot` (`lib/rate-limit/fixed-window-budget.ts`) is the one keyed compare-and-swap fixed window; `takeAlertEmailBudget` delegates to it and `takeIpBudget` builds `ip-limit:<operation>:<hash>` keys (HMAC with `CLIENT_IP_HMAC_SECRET`, never the raw IP) in the table `alert_email_rate_limits`. The limits are the caller's. No production code calls it until Story 12.10.
    *   **Prune:** the job-engine sweep's `retention` step also deletes `ip-limit:` rows whose window opened more than 2 days ago (`pruneIpRateLimitRows`).
    *   **Misconfiguration alert:** a request that carries a forwarding header but a missing or wrong secret (or an API with no secret) falls back to the source IP, logs one `proxy_trust_problem` JSON line per reason per process and, at most once an hour (budget key `proxy-trust-problem`), mails `SYSTEM_ERROR_ALERT_EMAIL` through `reportErrorSilently`. Neither contains a secret or an IP. A forged header can trigger the same alert; the hourly budget bounds it. A secret unset on the web side is not alerted by the API (the web sends no trust headers, so the call looks direct): the web route `/api/graphql` logs one `graphql_proxy_secret_unset` line per process instead.
