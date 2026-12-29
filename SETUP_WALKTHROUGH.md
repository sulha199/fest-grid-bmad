# FestGrid Source Code Setup Walkthrough

This document provides a step-by-step guide to setting up the source code for the different components of the FestGrid application.

## 1. Frontend (Vercel)

The frontend is a React application built with TypeScript and hosted on Vercel.

### Prerequisites

*   Node.js and npm installed.
*   A Vercel account.

### Setup Steps

1.  **Create a new React project:**

    ```bash
    npx create-react-app frontend --template typescript
    cd frontend
    ```

2.  **Install dependencies:**

    ```bash
    npm install
    ```

3.  **Connect to Vercel:**

    *   Install the Vercel CLI: `npm install -g vercel`
    *   Login to your Vercel account: `vercel login`
    *   Link the project: `vercel link`

4.  **Development:**

    *   Run the development server: `npm start`

### Vercel Deployment Setup (Manual Step)

Since Vercel natively integrates with GitHub for Continuous Deployment (CD), you must manually link the GitHub repository to a Vercel project:
1. Go to the [Vercel Dashboard](https://vercel.com/dashboard).
2. Click **Add New...** -> **Project**.
3. Select this GitHub repository (`festgrid`) from your connected Git provider.
4. Select `apps/web` as the **Root Directory**. (Vercel will automatically detect that this is part of a larger monorepo).
5. Set the Framework Preset to **Next.js**.
6. **Important**: Do NOT override the Build Command or Install Command. Leave them as their defaults. Vercel natively understands Turborepo and `pnpm` workspaces; it will automatically install dependencies at the repository root and use turbo to build the project.
7. Click **Deploy**. Future pushes to the `main` branch will automatically trigger a new deployment.

#### Hold production deploys until the tests pass (Deployment Checks)

Vercel deploys from Git on its own, so the `needs:` ordering in `.github/workflows/ci.yml` cannot stop it (it only gates the database migration and the AWS deploy). To keep a commit whose tests fail from reaching the production domain, add Vercel [Deployment Checks](https://vercel.com/docs/deployment-checks):
1. In the Vercel project, open **Settings -> Environments -> Production -> Branch Tracking** and make sure **Auto-assign Custom Production Domains** is on (it is by default). This is what lets a deployment take the production domains once its checks pass; with it off, every production deployment waits for a manual promotion and the checks never matter.
2. Open **Settings -> Build and Deployment -> Deployment Checks** and select **Add Checks**.
3. Choose **GitHub** as the provider and select **Continuous Integration** and **End-to-End Tests** (the job names in `ci.yml`).

Vercel still builds every production deployment, but only assigns the production domains once both checks pass; a red run leaves the previous deployment live (**Force Promote** on the deployment page overrides this). The checks are matched by job name, so renaming either job in `ci.yml` means updating this setting. This guards what is released after a merge. To also stop a red change from being merged at all, require the same two checks in the `master` branch protection rule or ruleset. `apps/infrastructure/lib/ci-wiring.test.ts` fails if either job is renamed or CI stops gating the migration and the deploy, but it cannot see this setting. In the ruleset, add **Require status checks to pass** with `Continuous Integration` and `End-to-End Tests`. A ruleset's bypass list applies to this rule too: the repository admin role bypasses the `protect-master` ruleset inside a pull request, so a required check stops everyone but the owner (and a session using the owner's token) unless the bypass is removed.

## 2. Backend (AWS Serverless)

The backend is built with TypeScript on a serverless architecture using AWS and is provisioned via the AWS Cloud Development Kit (CDK).

### Prerequisites

* An AWS account.
* AWS CLI installed and configured with appropriate IAM permissions.
* The AWS CDK CLI installed globally: `npm install -g aws-cdk`

### Setup Steps

1. **One-Time AWS CDK Bootstrapping:**

   Before you can deploy any CDK stacks to your AWS account/region, you must bootstrap the environment. Run the following command from the repository root:

   ```bash
   pnpm --filter infrastructure exec cdk bootstrap
   ```

2. **Stack Environments:**

   The infrastructure is parameterized by environment stages: `dev`, `staging`, and `prod`. Each stack instance uses the same configuration template, with resource names suffixed to avoid collisions (e.g., `FestgridBackendStack-dev`, `FestgridBackendStack-staging`, `FestgridBackendStack-prod`).

3. **Deploying a Local Development Stack:**

   To deploy your personal development stack for testing, run:

   ```bash
   pnpm --filter infrastructure exec cdk deploy FestgridBackendStack-dev
   ```

4. **CI/CD Configuration (GitHub Actions):**

   On merge/push to the `main` branch, the `deploy-infrastructure` job automatically deploys the `prod` stack (`FestgridBackendStack-prod`).

   To enable this, make sure the following repository secrets are configured in GitHub Actions:
   * `AWS_ACCESS_KEY_ID`: Your AWS access key with deployment permissions.
   * `AWS_SECRET_ACCESS_KEY`: Your AWS secret access key.
   * `DATABASE_URL`: The production Supabase database connection string (injected into `L_API` and `L_Ingest` at deployment time).

5. **SQS Queue Polling (dev/staging vs. prod) — Story 0.40 / FIND-034:**

   The 3 backend SQS consumer Lambdas (`L_Scrape`/`L_AI`/`L_Ingest`) do **not** poll their queues continuously by default outside of `prod`, to avoid burning the AWS Free Tier's SQS request quota on empty long-polls against near-idle queues.

   * **`dev`/`staging`:** each Lambda's `SqsEventSource` is provisioned but disabled (`enabled: false`) by default. To opt into continuous polling for local/staging testing, pass the CDK context flag on deploy:
     ```bash
     pnpm --filter infrastructure exec cdk deploy FestgridBackendStack-dev -c enableNonProdQueuePolling=true
     ```
   * **`prod`:** there is no `SqsEventSource` at all. Instead, each Lambda is invoked every 5 minutes by its own EventBridge-scheduled rule (`*PollAndDrainRule-prod`) with a `{ jobType: 'poll-and-drain' }` payload, and drains its queue via the shared `pollAndDrainQueue()` helper (looping until the queue is empty or a ~270s time budget is reached) rather than processing a single fixed batch per invocation.

### 6. Credentials & Secrets Configuration (AWS Secrets Manager)

To adhere to strict credential security practices and avoid raw strings in IaC/CloudFormation templates, sensitive environment variables are stored in AWS Secrets Manager. 

#### Secrets vs. Plain Variables Classification

The following table summarizes the classification used in our application architecture:

| Environment Variable | Sourcing Mechanism | Rationale / Detail |
|---|---|---|
| `DATABASE_URL` | AWS Secrets Manager | Postgres connection string including user password — a credential. |
| `GEOAPIFY_API_KEY` | AWS Secrets Manager | Third-party geocoding API key — a credential. |
| `SYSTEM_GEMINI_API_KEY` | AWS Secrets Manager | Platform-funded fallback Gemini key for Story 3.4m's default-location inference only (AD-10) — a credential, classified identically to GEOAPIFY_API_KEY. |
| `FIREBASE_PRIVATE_KEY` | AWS Secrets Manager | Firebase Admin service-account PEM private key — a sensitive private key. |
| `APIFY_API_TOKEN` | AWS Secrets Manager | Personal API token for Instagram scraping — a credential. |
| `BRIGHTDATA_API_TOKEN` | AWS Secrets Manager | Personal API token for Bright Data dataset scraping — a credential. |
| `BRIGHTDATA_WEBHOOK_SECRET` | AWS Secrets Manager | Secret used to sign incoming Bright Data webhook requests — a sensitive key. |
| `SUPABASE_URL` | Plain Environment Property | Public database identifier, not a credential. |
| `FIREBASE_CLIENT_EMAIL` | Plain Environment Property | Public service-account email identifier, not a secret by itself. |
| `FIREBASE_PROJECT_ID` | Plain Environment Property | Public project identifier, not a credential. |
| `SES_FROM_EMAIL_ADDRESS` | Plain Environment Property | Configured sender address, not a credential. |
| `SYSTEM_ERROR_ALERT_EMAIL` | GitHub `Production` environment secret | Destination address for alerts. A secret so it stays out of the public Actions logs. |
| `OPS_ALERT_EMAIL` | CDK deploy only (GitHub repository secret) | Optional. Subscribes this address to the prod SNS ops-alerts topic (provider degraded or recovered, no new posts in 24 h). Needs no SES: AWS e-mails a confirmation link that must be clicked once. Not read by any Lambda. |
| `BYOK_KMS_KEY_ID` | Plain Environment Property | Handled via direct KMS Key construct attribute reference (`kmsKey.keyId`). |

#### Feature switches and tunables (GitHub repository variables, not secrets)

Feature switches and tuning numbers are not credentials, so they are **not** in AWS Secrets Manager. The path is the same for all of them:

1. Set a **GitHub repository variable** (Settings -> Secrets and variables -> Actions -> Variables, or `gh variable set NAME --body value`).
2. The `Deploy CDK Stack (Prod)` step of the `deploy-infrastructure` job in `.github/workflows/ci.yml` reads it as `${{ vars.NAME }}` and hands it to `cdk deploy`.
3. `apps/infrastructure/lib/festgrid-backend-stack.ts` writes it into the environment of each Lambda that needs it, as `process.env.NAME || '<default>'`.
4. The code reads it in one place (for the switches below, `apps/backend/src/env.ts`, with `=== 'true'`).

**A variable takes effect only at the next deploy of `master`** (every push to `master` runs the deploy job). Changing the value in the Lambda console works until that next deploy, which writes the repository variable (or the default when it is unset) back. To turn a switch off: set the variable to `false` (or delete it, for a switch whose default is `false`) and deploy.

| Variable | Default when unset | Meaning (story, where it is documented) |
|---|---|---|
| `CURSOR_EXTRACTION_ENABLED` | `'true'` (on) | Kill switch for the stepped (cursor) extraction path; `false` turns it off. AD-51 Rule 2; `docs/infrastructure/2-backend.md`. |
| `STAGE_WRITES_ENABLED` | `'false'` | `true` lets the extraction write the stage of a schedule row. Story 11.4. |
| `TIER_MERGE_ENABLED` | `'false'` | `false` = shadow (the tier merge is only logged); `true` lets it change events. Story 11.23, AD-62. |
| `DEDUP_CORE_NAME_CLUE` | `'false'` | `false` = shadow (the core-name clue is computed and logged, today's decision is used); `true` makes the clue the decision, capped at the `mid` tier. Story 11.30, AD-30 Rule 7; `docs/infrastructure/7-event-dedup.md`. |
| `DEDUP_MONTH_PLACEHOLDER` | `'off'` | `off` = rule M (the month-placeholder match) is computed and logged, today's decision is used; `place` lets only pairs with a place anchor act (at most `mid`); `all` lets the name-only branch act too. Story 11.35, AD-30 Rule 7; `docs/infrastructure/7-event-dedup.md`. Not set by Story 11.35. |
| `EVENT_GROUP_DETECTOR_ACTIVITY` | `''` (off) | Event groups, detector 1 (the side activities of a main event). The value is **the instant the detector was switched on** (ISO 8601 with a time and a zone, for example `2026-12-30T08:00:00Z`); empty or unparsable is off. Only events created at or after the instant become members; the main event may be older. Changing it is a deploy. Set on the Ingestor and API Lambdas only; today only detection in the Ingestor reads it (the API Lambda carries it for the readers of Stories 13.2 and 13.4), in `apps/backend/src/env.ts` (`getEventGroupDetectorInstants`). Story 13.1 part A, AD-63 Rule 5. Not set by Story 13.1. |
| `EVENT_GROUP_DETECTOR_PROGRAMME_TITLE` | `''` (off) | Event groups, detector 2 (a programme made by the title form "Umbrella – Activity"). Same value rule as above. |
| `EVENT_GROUP_DETECTOR_SERIES_SAME_ACCOUNT` | `''` (off) | Event groups, detector 3 (a series within one account). Same value rule as above. |
| `EVENT_GROUP_DETECTOR_SERIES_CROSS_ACCOUNT` | `''` (off) | Event groups, detector 4 (a series across accounts). Same value rule as above. |
| `DISCOVERY_PERSONALIZATION_ENABLED` | `'false'` | `true` turns Personalized Discovery on (the ranked lists, view history, "Not interested"); unset or anything but `true` is off. Read by the API Lambda and the Notifier Lambda only, in `apps/backend/src/env.ts` (`isDiscoveryPersonalizationOn`). Turn it on only after the counsel review of AD-69 (PDP Law). Story 15.2, AD-69. |
| `MAX_SCOUT_FILTERS_FREE_USER` | `'3'` | The most active Scout filters a user who is not a moderator may hold (create and restore are refused above it; moderators have no cap). Owner-controlled: set the repository variable and redeploy, no code change. Read by the API Lambda only, in `apps/backend/src/env.ts` (`maxScoutFiltersFreeUser`); the web reads the number as `limit`. Story 16.6, AD-73 rule 7. |
| `API_KEY_USAGE_CYCLE_DAYS`, `SCRAPER_USAGE_CYCLE_DAYS`, `GEMINI_POSTS_PER_KEY_PER_CYCLE` | the code's own default | Usage-cycle and quota tuning numbers. |
| `WEB_APP_BASE_URL` | `http://localhost:3000` | Base URL used in links the backend builds (email, notifications). |

Only the exact string `true` switches a boolean on. A new switch is added in all three places (`ci.yml`, the stack with its default, `env.ts`) and to this table in the same change.

> **Note:** `L_Notifier` (the daily quota-exhaustion warning Lambda) reuses the exact same `dbUrlSecret` and `emailIdentity` constructs listed above — it introduces no new Secrets Manager entry and no new SES identity.

> **Note (Story 0.33 — post media hosting, Architecture Spine AD-12):** `PostMediaBucket`/`PostMediaDistribution` (a private S3 bucket + Origin Access Control-fronted CloudFront distribution for durably re-hosted post images/video, first S3/CDN resource in the project) are fully CDK-managed — no manual AWS console setup is required, and no new Secrets Manager entry is introduced. Their generated values are wired into `L_AI` (`aiProcessorLambda`) as plain (non-secret) environment variables: `POST_MEDIA_BUCKET_NAME` and `POST_MEDIA_CDN_DOMAIN`.

#### One-Time Manual Secrets Population Steps

Since `FestgridBackendStack` creates the AWS Secrets Manager placeholders during the initial deployment, you must manually populate the actual secret values. For each environment stage (`dev`, `staging`, `prod`), run the following AWS CLI command to set the secret values:

```bash
# Populate Database URL
aws secretsmanager put-secret-value --secret-id festgrid-database-url-<stage> --secret-string "your_database_url"

# Populate Geoapify API Key
aws secretsmanager put-secret-value --secret-id festgrid-geoapify-api-key-<stage> --secret-string "your_geoapify_api_key"

# Populate System Gemini API Key
aws secretsmanager put-secret-value --secret-id festgrid-system-gemini-api-key-<stage> --secret-string "your_system_gemini_api_key"

# Populate Firebase Private Key
aws secretsmanager put-secret-value --secret-id festgrid-firebase-private-key-<stage> --secret-string "your_firebase_private_key"

# Populate Apify API Token
aws secretsmanager put-secret-value --secret-id festgrid-apify-api-token-<stage> --secret-string "your_apify_api_token"

# Populate Bright Data API Token
aws secretsmanager put-secret-value --secret-id festgrid-brightdata-api-token-<stage> --secret-string "your_brightdata_api_token"

# Populate Bright Data Webhook Secret
aws secretsmanager put-secret-value --secret-id festgrid-brightdata-webhook-secret-<stage> --secret-string "your_brightdata_webhook_secret"
```

> **Note (Story 12.4, AD-57 Rule 3, owner decision of 2026-12-02):** the eighth secret, `festgrid-link-id-hmac-<stage>`, is the key of the event-link ids behind `/go/`. It is **not** populated by hand and **not** created first: `FestgridBackendStack` creates it with a generated value (32 characters) and the API Lambda alone reads it as `LINK_ID_HMAC_SECRET`. Do **not** create a secret of that name yourself; the deploy would fail with "already exists". Never rename its construct id or `secretName` (a replacement regenerates the value). Rotating the value changes every event-link id and takes effect at the next deploy; an `el_` kill-switch entry (a LINK block) then stops matching, and so does one after a correction edits the link's stored URL or the event is merged (the id binds the event id and the stored URL), so only a HOST block keeps covering such a link; moderators re-add the entry under the new id. If the secret is missing or shorter than 32 characters the API fails closed: event-link ids are unavailable and `/go/` answers "not available" for them, while option ids keep working.

> **Note (Story 0.57, AD-7, owner decisions of 2026-12-06):** two more secrets are generated the same way as the link-id one (not populated by hand, never created first, never renamed; a replacement regenerates the value; read by the API Lambda only, never the scraper, AI, ingestor or notifier Lambdas): `festgrid-graphql-proxy-<stage>` (the proxy secret, 48 characters, the API reads it as `GRAPHQL_PROXY_SECRET`) and `festgrid-client-ip-hmac-<stage>` (the key of the hash of a stored per-IP budget key, 48 characters, read as `CLIENT_IP_HMAC_SECRET`; never the same value as the proxy secret). A missing or shorter than 32 characters `CLIENT_IP_HMAC_SECRET` makes the per-IP limiter deny every call that has an IP address (one `client_ip_hmac_secret_missing` log line per process); a call with no address uses the shared `unknown` bucket, which needs no secret, so it is still allowed within its budget and logs nothing. Rotating the IP-hash secret resets every IP budget once and never reveals an IP. **Rotating the proxy secret needs the same value in Vercel at the same time**; until then every browser visitor falls back to the API Gateway source IP (a safety net that may be a CloudFront edge address on the default edge-optimized REST API, so direct callers can share a bucket; not verified on the deployed stage, Story 12.10 verifies it on dev, owner 2026-12-11) and the system alert mail fires, which is the designed signal.
>
> **Owner's local steps for the proxy secret (after the story is really built and deployed; the agent never runs these, each is its own request to the owner's local session naming the file or resource, the variable, the command, how to undo it and the reply needed):**
> 1. Do this once per stage (`prod`, `dev`): CDK makes one secret per stage, so the two values differ. Read the value of `festgrid-graphql-proxy-<stage>` (`aws secretsmanager get-secret-value --secret-id festgrid-graphql-proxy-<stage>`), or set one with `put-secret-value`. Undo: put back the previous value (keep a copy until step 2 is verified).
> 2. Set `GRAPHQL_PROXY_SECRET` in Vercel **per environment, each with its own stage's value**: Production gets the value of `festgrid-graphql-proxy-prod`; Preview gets the value of `festgrid-graphql-proxy-dev` and must call the dev API (never give Preview the prod value, and never point Preview at the prod API with the dev value: a wrong secret raises `secret_wrong` on every request and fires the alert). Server-only, never `NEXT_PUBLIC_`. Undo: remove the variable (the API stays silent: an unset secret is logged by the web route only, as one `graphql_proxy_secret_unset` line per process in the Vercel function logs; only a wrong value is logged and alerted by the API). A value with a stray space or newline is trimmed, and one that is shorter than 32 characters (the API's minimum) or is still not a valid header value is treated as unset, so it never breaks the proxy and the web warning names the real problem. The proxy reads the visitor IP only on Vercel (`VERCEL` set), so a local run sends no trust headers.
> 3. Local development: a local web run never sends the trust headers, because the proxy reads the visitor IP headers only when `VERCEL` is set (step 2), so the trusted path is exercised locally only by the `createContext` and route tests, and the API sees no visitor IP (`source: none`). If you really want to exercise it by hand, set `VERCEL=1` and a **made-up** `GRAPHQL_PROXY_SECRET` (never the production one) in `apps/web`, the same made-up secret in `apps/backend`, and send the IP headers yourself; `VERCEL=1` is the guard that makes those headers trusted, so never set it in a shared or deployed environment other than Vercel.

### 7. Legacy Stack Cleanup

Story 0.25 reconciles the old, standalone `FestgridEmailStack` into `FestgridBackendStack`. If you have previously deployed the legacy `FestgridEmailStack` in any of your environments, you must destroy it first to avoid IAM Role resource collisions:

```bash
pnpm --filter infrastructure exec cdk destroy FestgridEmailStack
```

After doing so, proceed to deploy `FestgridBackendStack` normally.

## 3. Database (Drizzle ORM, Local Postgres & Supabase)

The database schemas are managed code-first using Drizzle ORM in the `packages/database` workspace. The project utilizes a dual environment setup:

### Local Development (PostgreSQL)

1.  **Start a Local Postgres Instance:**
    Ensure you have a PostgreSQL database running locally (e.g., via Docker or native installation).
    *Tip: You may need to create the database first using `createdb festgrid` or via your Postgres client.*
2.  **Configure Environment:**
    Set your `DATABASE_URL` in `packages/database/.env` (e.g., `postgresql://postgres:postgres@localhost:5432/festgrid`).
3.  **Generate and Run Migrations:**
    Run `pnpm --filter @festgrid/database generate` to generate migration files.
    Run `pnpm --filter @festgrid/database migrate` to apply migrations to your local database.

### Production (Supabase Cloud)

1.  **Create a new Supabase project:**
    Go to [supabase.com](https://supabase.com/) and create a new project.
2.  **Get Database Credentials:**
    In your Supabase project dashboard, go to `Settings` -> `Database` and find your production connection string.
3.  **Find your Project URL:**
    Go to `Settings` -> `API` -> `Project URL`. Copy this URL and set it as `SUPABASE_URL` in your environment (used for JWT verification). Also use this URL for `NEXT_PUBLIC_SUPABASE_URL` on the frontend.
4.  **Get Project API Keys:**
    Go to `Settings` -> `API` -> `Project API keys` -> `anon public`. Copy this key and set it as `NEXT_PUBLIC_SUPABASE_ANON_KEY` in your frontend environment variables.
5.  **Configure Google OAuth Provider:**
    *   Enable the Google provider in the Supabase Dashboard under `Authentication` -> `Providers` -> `Google`.
    *   Create a Google Cloud Console OAuth Client ID and Client Secret.
    *   Set the Authorized redirect URI in the Google Cloud Console to `{SUPABASE_URL}/auth/v1/callback` (replace `{SUPABASE_URL}` with your actual Supabase Project URL).
    *   Copy the Client ID and Client Secret into the Supabase Google Provider configuration and save.
6.  **Configure CI/CD:**
    Add the Supabase connection string to your CI/CD environment variables as `DATABASE_URL`.
7.  **Deployment:**
    The CI/CD pipeline runs `drizzle-kit` to automatically apply the generated SQL migration files directly to the Supabase Postgres instance upon deployment.

## 4. Push Notifications (Firebase Cloud Messaging)

FCM is used for sending and receiving push notifications securely. It integrates the Firebase Admin SDK on the backend and the Firebase JS client SDK on the web app.

### Setup Steps

1. **Create a Firebase project:**
   * Go to the [Firebase Console](https://console.firebase.google.com/) and create a new project.

2. **Generate Backend Service Account Credentials (Firebase Admin):**
   * Go to **Project Settings** -> **Service Accounts**.
   * Click **Generate new private key**. This downloads a JSON file containing your service account credentials.
   * Map these values to your backend environment variables in `.env`:
     * `FIREBASE_PROJECT_ID`: The `project_id` from the downloaded JSON.
     * `FIREBASE_CLIENT_EMAIL`: The `client_email` from the downloaded JSON.
     * `FIREBASE_PRIVATE_KEY`: The `private_key` from the downloaded JSON. (Make sure newlines are formatted or escaped correctly; the backend code handles unescaping single-line PEM keys).

3. **Get Frontend Client Configuration (Firebase JS SDK):**
   * Go to **Project Settings** -> **General**.
   * Under **Your apps**, click the web icon (`</>`) to register a new Web App.
   * Copy the configuration object and map the values to these variables in `.env`:
     * `NEXT_PUBLIC_FIREBASE_API_KEY`
     * `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`
     * `NEXT_PUBLIC_FIREBASE_PROJECT_ID`
     * `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID`
     * `NEXT_PUBLIC_FIREBASE_APP_ID`

4. **Generate Web Push Certificate Key (VAPID Key):**
   * Go to **Project Settings** -> **Cloud Messaging**.
   * Under the **Web configuration** tab, find **Web Push certificates** and click **Generate key pair**.
   * Copy the generated key pair string and set it as:
     * `NEXT_PUBLIC_FIREBASE_VAPID_KEY`

5. **Client Registration and Permission:**
   * The client registers a service worker (`/firebase-messaging-sw.js`) and requests user permission to receive notifications. Upon permission approval, the client SDK retrieves a unique registration token that can be mapped and saved for push delivery.

## 5. Analytics (PostHog)

PostHog is used for tracking user interactions, page views, and core events across the application.

### Setup Steps

1.  **Create a PostHog project:**
    *   Sign up at [posthog.com](https://posthog.com) and create a new organization/project.
2.  **Get Project API Key and Host:**
    *   In your PostHog dashboard, navigate to **Project Settings**.
    *   Copy your "Project API Key" (starts with `phc_`).
    *   Note your Instance address (e.g., `https://us.i.posthog.com`).
3.  **Configure Local Environment:**
    *   Open the root `.env` file and set the keys:
        ```env
        DATABASE_URL="postgresql://postgres:postgres@localhost:5432/festgrid"
        NEXT_PUBLIC_POSTHOG_KEY="your_api_key"
        NEXT_PUBLIC_POSTHOG_HOST="https://us.i.posthog.com"
        NEXT_PUBLIC_POSTHOG_DEFAULTS="2026-05-30"
        ```
    *   `NEXT_PUBLIC_POSTHOG_DEFAULTS` is required and used directly by PostHog initialization.
    *   Local package-level `.env` files are optional and should only contain overrides for root `.env` values.
    *   *(Note: Local analytics initialization safely skips if these keys are missing to prevent errors during local development).*

## 6. Geolocation Adapter (Geoapify)

Geoapify provides both the backend-only address, place, and coordinate resolution, as well as the frontend interactive map tiles.

### Setup Steps

1.  **Create a Geoapify project:**
    *   Sign up at [Geoapify MyProjects](https://myprojects.geoapify.com/) (no credit card required for the free tier) and create a project.
2.  **Generate Backend API Key:**
    *   Generate a dedicated API key for backend, server-to-server geocoding.
    *   *Note: While the PRD requires API key restriction via domain/IP referrer restrictions in the Geoapify dashboard, neither option meaningfully secures a server-to-server Lambda call today without a static outbound IP (NAT Gateway). For MVP, this key is used unrestricted, and this security-posture trade-off is accepted.*
    *   Add the key to your root `.env` file as `GEOAPIFY_API_KEY`. (It does not get a `NEXT_PUBLIC_` prefix since the key is strictly backend-only).
3.  **Generate Frontend Maps API Key:**
    *   Generate a second, separate API key within the same project for loading MapLibre interactive map tiles.
    *   Under key restrictions in the Geoapify MyProjects dashboard, enable **HTTP Referrer Restrictions** and add your application's allowed domain names (e.g. `http://localhost:3000` for local development, and your production domains). This meaningfully secures the key since it is called directly from users' browsers.
    *   Add this key to your root `.env` and `apps/web/.env` files as `NEXT_PUBLIC_GEOAPIFY_MAPS_API_KEY`.

## 7. Outbound Email Adapter (Amazon SES)

Amazon SES is used for transactional email delivery (quota warnings, moderator alerts, invalid key notifications).

### Setup Steps

1.  **Verify your Sending Domain:**
    *   Log in to the [AWS Management Console](https://console.aws.amazon.com/) and navigate to the **Amazon SES** console.
    *   Under **Verified identities**, click **Create identity** and select **Domain**.
    *   Enter your sending domain (e.g., `festdaily.app` or your sub-domain).
    *   Choose **Easy DKIM** and set the DKIM signing key length to **1024-bit** or **2048-bit** (CDK is configured for SHA256 1024-bit).
    *   Click **Create identity**.
2.  **Add DNS Records:**
    *   Copy the generated DKIM CNAME records shown in the SES console (also outputted by the CDK stack's `EmailIdentityDkimTokens` output).
    *   Log in to your DNS provider (e.g., Route 53, Cloudflare, Namecheap) and add these CNAME records to your domain's DNS settings.
    *   Wait for AWS SES to verify the domain (usually takes a few minutes but can take up to 72 hours).
3.  **Request Production Access (Move out of Sandbox):**
    *   By default, all new SES accounts are in a "sandbox" mode, which restricts sending to only pre-verified recipient addresses.
    *   To send emails to arbitrary users, navigate to the SES dashboard, click **Request production access**, fill out the application detailing your transactional send case, and submit the AWS Support request.
4.  **Configure Environment Variables:**
    *   Add your verified sending email address to your root `.env`:
        ```env
        SES_FROM_EMAIL_ADDRESS="notifications@festdaily.app"
        SYSTEM_ERROR_ALERT_EMAIL="admin@festdaily.app"
        ```
    *   *Note: `SYSTEM_ERROR_ALERT_EMAIL` is the developer/administrator inbox that receives `reportSystemError` alerts. While the SES account remains in sandbox mode, this address must be verified as a recipient in the AWS SES console.*
    *   *Note: Sending in `adapter.ts` is skipped in favor of a console log when `SES_FROM_EMAIL_ADDRESS` is omitted or when `NODE_ENV === 'test'` — this entire section's setup steps are optional for local development.*

## 8. AI Gateway (Google Gemini API)

The AI Gateway wraps all outbound Google Gemini API calls behind a single Adapter interface with rate-limiting, key-management (BYOK), and decryption guarantees.

### Setup Steps

1.  **Obtain a Gemini API Key:**
    *   Sign up at [Google AI Studio](https://aistudio.google.com/) and create a free-tier Gemini API key. This personal test key is used for local testing of the Adapter.
2.  **Configure Environment Variables:**
    *   Set the relevant environment variables in your root `.env`:
        ```env
        BYOK_KMS_KEY_ID="" # Provisioned automatically by Story 0.14's AWS IaC stack
        GEMINI_MODEL="gemini-3.5-flash-lite"
        GEMINI_FILTER_MODEL="gemini-3.5-flash" # AI prompt filter only; lite models mis-fill its schema
        API_KEY_INVALID_ATTEMPTS_THRESHOLD="5"
        GEMINI_POSTS_PER_KEY_PER_CYCLE="300"
        API_KEY_USAGE_CYCLE_DAYS="30"
        ```
    *   *Note: `kms.ts` is lazily initialized and bypassed locally/in test environments (plain base64) if `BYOK_KMS_KEY_ID` is omitted or when `NODE_ENV === 'test'`. When a key id is configured it fails closed: a KMS error throws instead of storing or reading the key as base64. `BYOK_ALLOW_LEGACY_BASE64_FALLBACK=true` (default off) temporarily lets decrypt fall back to base64 for rows an older build stored that way; see `docs/infrastructure/supabase-rls-and-kms-rollout.md`.*

#### Fallback System Key (`SYSTEM_GEMINI_API_KEY`)

To support automated default-location inference when scraping social media accounts, the application requires a platform-owned fallback key (`SYSTEM_GEMINI_API_KEY`) classified identically to `GEOAPIFY_API_KEY`. This key is obtained the same way as the personal test key described above, but is funded by the platform and used exclusively as the final fallback for default-location inference when no subscriber has a valid, unexhausted key. It is structurally isolated and never used for general post extraction.

#### Nightly Golden-Prompt Eval Key (`GEMINI_NIGHTLY_EVAL_API_KEY`)

To support the opt-in nightly drift report for the AI filter's golden-prompt fixture suite
(Story 9.7, `.github/workflows/ai-filter-golden-prompt-nightly-eval.yml`), a third, separate
Gemini API key is required. Obtained the same way as the personal test key described above
(Google AI Studio free-tier key), funded by the platform, and configured as a **GitHub Actions
repository secret** (`GEMINI_NIGHTLY_EVAL_API_KEY`) -- not an AWS Secrets Manager entry, since
this key is consumed only by a CI workflow, never by a deployed Lambda. Structurally isolated
from both BYOK keys and `SYSTEM_GEMINI_API_KEY`: it is never used for post extraction or
default-location inference, only for the nightly eval script's own calls.

*Free-tier quota (windowed runs):* a free-tier flash model allows only ~20 requests/day, far fewer
than the ~90 calls of a full run (49 fixtures + their metamorphic variants). The workflow therefore
sets `GOLDEN_EVAL_DAILY_BUDGET: '20'`: each night evaluates a window of the suite, and every fixture
that did not fit stays pending for the next night. The window is chosen from a small ledger
(`GOLDEN_EVAL_LEDGER_PATH`, kept between nights in the Actions cache): fixtures never evaluated
first, then fixtures that drifted last time (capped at a quarter of the budget), then the stalest.
A full rotation takes ~5 nights with variants on (~3 without -- unset `GOLDEN_EVAL_VARIANTS` to
trade variant coverage for faster base-fixture coverage). If Gemini returns a per-day 429 the run
stops early with a warning (it fails only if nothing was evaluated). Moving to a paid key: delete
`GOLDEN_EVAL_DAILY_BUDGET` (and set `GOLDEN_EVAL_MIN_INTERVAL_MS` to `'0'`) to run the whole suite
every night again. A manual `workflow_dispatch` on the same day spends the same daily quota a
second time, so expect it to stop early.

## 9. Scraper Adapter (Apify)

Apify's `apify/instagram-scraper` actor is the concrete Instagram `ScraperAdapter` implementation (Story 3.4). This is a single, **app-funded** credential the application itself owns and pays for — never a per-user BYOK key, unlike the Gemini setup above.

### Setup Steps

1.  **Obtain an Apify API Token:**
    *   Sign up at [Apify Console](https://console.apify.com/) (no credit card required for the free plan — $5.00/month in prepaid usage credit, resets monthly, does not roll over).
    *   Generate a personal API token under **Settings → Integrations**.
    *   Add it to your root `.env` as `APIFY_API_TOKEN`.
2.  **Configure Environment Variables:**
    *   Set the relevant environment variables in your root `.env`:
        ```env
        APIFY_API_TOKEN=""
        SCRAPE_RESULTS_LIMIT="30"
        SCRAPE_INITIAL_LOOKBACK_DAYS="7"
        SCRAPE_SKIP_RECENT_HOURS="20"
        SCRAPER_MONTHLY_BUDGET_USD="5.00"
        SCRAPER_PRICE_PER_1000_ITEMS_USD="2.70"
        SCRAPER_CAPACITY_THRESHOLD_RATIO="0.9"
        SCRAPER_USAGE_CYCLE_DAYS="30"
        ```
    *   *Note: `SCRAPER_MONTHLY_BUDGET_USD`/`SCRAPER_PRICE_PER_1000_ITEMS_USD` reflect Apify's free-plan pricing as confirmed on 2026-08-08 — revisit these values if Apify changes its pricing. `SCRAPER_CAPACITY_THRESHOLD_RATIO` (default 90%) is the fraction of the free-tier budget the app will actually use before pausing new subscriptions/scrapes (Story 3.4's capacity gate) — intentionally leaves headroom rather than running right up to the vendor's hard limit.*
    *   *Note: If `APIFY_API_TOKEN` is omitted, the adapter's real calls will fail — there is currently no local-dev stub for this adapter (unlike the outbound email adapter, Story 0.15a); local development against real scraping requires a real token.*

### Local Webhook Testing

To test the Apify webhook callback (`POST /webhooks/apify`) locally, you need to expose your local Lambda to the internet:

1. **Use ngrok to create a public tunnel:** The same ngrok setup documented in the [Bright Data webhook runbook](./bright-data-webhook-testing.md) applies here (see that runbook for detailed ngrok instructions).
2. **Set `APIFY_WEBHOOK_BASE_URL`** in your local `.env` to your ngrok tunnel URL: `APIFY_WEBHOOK_BASE_URL="https://YOUR_NGROK_DOMAIN/webhooks/apify"`.
3. **Deploy your stack locally** so the webhook Lambda can receive and process Apify's callbacks.

(Note: `APIFY_WEBHOOK_BASE_URL` is set automatically post-deploy by CDK in staging/prod environments; this local setup is only needed for local testing.)

This walkthrough provides a high-level overview of the setup process. For detailed configuration and implementation, refer to the official documentation of each service.
