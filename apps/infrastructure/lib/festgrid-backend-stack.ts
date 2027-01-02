import * as path from 'path';
import { fileURLToPath } from 'url';
import * as cdk from 'aws-cdk-lib';
import * as kms from 'aws-cdk-lib/aws-kms';
import * as sqs from 'aws-cdk-lib/aws-sqs';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as nodejs from 'aws-cdk-lib/aws-lambda-nodejs';
import * as eventSources from 'aws-cdk-lib/aws-lambda-event-sources';
import * as events from 'aws-cdk-lib/aws-events';
import * as targets from 'aws-cdk-lib/aws-events-targets';
import * as apigateway from 'aws-cdk-lib/aws-apigateway';
import * as ses from 'aws-cdk-lib/aws-ses';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as secretsmanager from 'aws-cdk-lib/aws-secretsmanager';
import * as sns from 'aws-cdk-lib/aws-sns';
import * as snsSubscriptions from 'aws-cdk-lib/aws-sns-subscriptions';
import * as cloudwatch from 'aws-cdk-lib/aws-cloudwatch';
import * as cloudwatchActions from 'aws-cdk-lib/aws-cloudwatch-actions';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as origins from 'aws-cdk-lib/aws-cloudfront-origins';
import { Construct } from 'constructs';

export interface FestgridBackendStackProps extends cdk.StackProps {
  stageName: 'dev' | 'staging' | 'prod';
}

// 2026-10-04 prod incident: apiLambda/scraperLambda crashed at cold start with "Could not load
// the sharp module using the linux-x64 runtime" -- their esbuild bundles contained sharp's JS
// wrapper (pulled in by apps/backend/src/lib/ai-processor/detect-and-blur-faces.ts and
// upload-face-blur-thumbnail.ts, reachable at the time via a static import chain) but, unlike
// aiProcessorLambda below, neither Lambda installs sharp's native binary. The backend-side fix
// (making those imports `await import(...)`, confined to branches that never run for apiLambda/
// scraperLambda) only defers WHEN the `require` executes -- esbuild still inlines a dynamically
// imported module's full dependency graph into the bundle unless the package is marked
// `external` (verified directly: a throwaway dynamic-import-behind-an-always-false-branch test
// still showed the target package in esbuild's metafile inputs). Marking these three packages
// external on apiLambda/scraperLambda's bundling is therefore required, not cosmetic: it is both
// the belt to the backend fix's suspenders (a reverted-to-static import would fail loudly with
// "Cannot find module" instead of the current silent-at-cold-start crash) and the thing that lets
// a metafile-based regression test assert these Lambdas never reach sharp/face-api/tfjs.
// aiProcessorLambda's own bundling (below) is deliberately NOT given this list -- it still needs
// sharp (via `nodeModules`) and face-api/tfjs (via esbuild's default bundling) for real.
export const LAMBDA_IMAGE_PROCESSING_EXTERNAL_MODULES = [
  'sharp',
  '@vladmandic/face-api',
  '@tensorflow/tfjs',
  '@tensorflow/tfjs-backend-wasm',
  // Story 12.2: the QR decoder (a WebAssembly module). Only the AI-processor Lambda bundles it; the others never reach it.
  'zxing-wasm',
];

// Lambda enforces a hard 4KB cap on total environment variable bytes. Omitting a key
// whose value would just re-bake apps/backend/src/env.ts's own runtime default is a
// no-op behaviorally (the backend applies the identical fallback when the var is
// absent) but keeps the deployed function under the limit as config keeps growing.
function definedEnv(vars: Record<string, string | undefined>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(vars).filter((entry): entry is [string, string] => entry[1] !== undefined)
  );
}

export class FestgridBackendStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: FestgridBackendStackProps) {
    super(scope, id, props);

    const { stageName } = props;

    // Optional remote execution of the backend ports (apps/backend/src/lib/ports/remote.ts). Both values are repository variables.
    const portsMode = process.env.PORTS_MODE || 'off';
    const portsFunctionName = process.env.PORTS_FN || '';
    if (!['off', 'compare', 'remote'].includes(portsMode)) {
      throw new Error(`PORTS_MODE must be empty, off, compare or remote, not "${portsMode}"`);
    }
    if (portsMode !== 'off' && !portsFunctionName) {
      throw new Error(`PORTS_MODE=${portsMode} needs PORTS_FN`);
    }

    const removalPolicy = stageName === 'prod' ? cdk.RemovalPolicy.RETAIN : cdk.RemovalPolicy.DESTROY;

    // These are baked into the Lambda as literal env values (unlike DATABASE_URL etc.,
    // which resolve from Secrets Manager at runtime), so a missing CI secret here would
    // otherwise silently ship as an empty string and only surface when application code
    // hits the code path that needs it (e.g. an authenticated GraphQL request 500ing).
    // Failing the deploy here catches it before a broken build ever reaches prod.
    if (stageName === 'prod') {
      const required = [
        'SUPABASE_URL',
        'FIREBASE_PROJECT_ID',
        'FIREBASE_CLIENT_EMAIL',
        'SES_FROM_EMAIL_ADDRESS',
        'WEB_APP_BASE_URL',
      ] as const;
      const missing = required.filter((key) => !process.env[key]);
      if (missing.length > 0) {
        throw new Error(
          `Missing required environment variables for prod deploy: ${missing.join(', ')}`
        );
      }
    }

    // 1. KMS Key for BYOK
    const kmsKey = new kms.Key(this, `KmsKey-${stageName}`, {
      enableKeyRotation: true,
      alias: `alias/festgrid-byok-${stageName}`,
      removalPolicy,
    });

    // 2. SQS Queues & DLQs
    const scrapingDlq = new sqs.Queue(this, `ScrapingQueueDlq-${stageName}`, {
      queueName: `festgrid-scraping-queue-dlq-${stageName}`,
      removalPolicy,
    });
    const scrapingQueue = new sqs.Queue(this, `ScrapingQueue-${stageName}`, {
      queueName: `festgrid-scraping-queue-${stageName}`,
      visibilityTimeout: cdk.Duration.seconds(300),
      deadLetterQueue: {
        queue: scrapingDlq,
        maxReceiveCount: 3,
      },
      removalPolicy,
    });

    const aiProcessingDlq = new sqs.Queue(this, `AIProcessingQueueDlq-${stageName}`, {
      queueName: `festgrid-ai-processing-queue-dlq-${stageName}`,
      removalPolicy,
    });
    const aiProcessingQueue = new sqs.Queue(this, `AIProcessingQueue-${stageName}`, {
      queueName: `festgrid-ai-processing-queue-${stageName}`,
      visibilityTimeout: cdk.Duration.seconds(300),
      deadLetterQueue: {
        queue: aiProcessingDlq,
        maxReceiveCount: 3,
      },
      removalPolicy,
    });

    const dataIngestionDlq = new sqs.Queue(this, `DataIngestionQueueDlq-${stageName}`, {
      queueName: `festgrid-data-ingestion-queue-dlq-${stageName}`,
      // Story 12.8 (AC 6, owner 2026-12-20): a message of this queue can carry a registration phone number (E.164, on
      // `ExtractedEventMessage.registrationOptions`), which AD-56 allows only in `registration_options.phone_e164`. A failed message must
      // not keep that copy for the SQS default of 4 days: 1 day. SQS counts the period from the message's ORIGINAL enqueue time, not from
      // its move to the DLQ.
      retentionPeriod: cdk.Duration.days(1),
      removalPolicy,
    });
    const dataIngestionQueue = new sqs.Queue(this, `DataIngestionQueue-${stageName}`, {
      queueName: `festgrid-data-ingestion-queue-${stageName}`,
      visibilityTimeout: cdk.Duration.seconds(300),
      deadLetterQueue: {
        queue: dataIngestionDlq,
        maxReceiveCount: 3,
      },
      removalPolicy,
    });

    // 2.5 Secrets Manager Secrets for Credentials
    const dbUrlSecret = new secretsmanager.Secret(this, `DatabaseUrlSecret-${stageName}`, {
      secretName: `festgrid-database-url-${stageName}`,
      removalPolicy,
    });
    const geoapifyApiKeySecret = new secretsmanager.Secret(this, `GeoapifyApiKeySecret-${stageName}`, {
      secretName: `festgrid-geoapify-api-key-${stageName}`,
      removalPolicy,
    });
    const systemGeminiApiKeySecret = new secretsmanager.Secret(this, `SystemGeminiApiKeySecret-${stageName}`, {
      secretName: `festgrid-system-gemini-api-key-${stageName}`,
      removalPolicy,
    });
    const firebasePrivateKeySecret = new secretsmanager.Secret(this, `FirebasePrivateKeySecret-${stageName}`, {
      secretName: `festgrid-firebase-private-key-${stageName}`,
      removalPolicy,
    });
    const apifyApiTokenSecret = new secretsmanager.Secret(this, `ApifyApiTokenSecret-${stageName}`, {
      secretName: `festgrid-apify-api-token-${stageName}`,
      removalPolicy,
    });
    const brightdataApiTokenSecret = new secretsmanager.Secret(this, `BrightdataApiTokenSecret-${stageName}`, {
      secretName: `festgrid-brightdata-api-token-${stageName}`,
      removalPolicy,
    });
    const brightdataWebhookSecretSecret = new secretsmanager.Secret(this, `BrightdataWebhookSecretSecret-${stageName}`, {
      secretName: `festgrid-brightdata-webhook-secret-${stageName}`,
      removalPolicy,
    });

    // Story 12.4 / AD-57 Rule 3 -- the key of the event-link id hash. Unlike the seven above it is not populated by hand: CDK generates the
    // value (the Secrets Manager default of 32 characters) and nobody creates a secret of this name first (the deploy would fail with
    // "already exists"). Never rename the construct id or `secretName`: a replacement regenerates the value, and rotating it changes every
    // event-link id at the next deploy. Read by the API Lambda only.
    const linkIdHmacSecret = new secretsmanager.Secret(this, `LinkIdHmacSecret-${stageName}`, {
      secretName: `festgrid-link-id-hmac-${stageName}`,
      generateSecretString: { passwordLength: 32, excludePunctuation: true },
      removalPolicy,
    });

    // Story 0.57 / AD-7 -- two more CDK-generated secrets, read by the API Lambda only. Same warning as above: never rename the construct id
    // or `secretName` (a replacement regenerates the value). `GraphqlProxySecret` is what the web proxy sends with the visitor IP (the owner
    // copies the same value to Vercel as GRAPHQL_PROXY_SECRET; `excludePunctuation` keeps it a safe header value). `ClientIpHmacSecret` keys
    // the hash of a stored IP budget key; rotating it only resets every IP budget once.
    const graphqlProxySecret = new secretsmanager.Secret(this, `GraphqlProxySecret-${stageName}`, {
      secretName: `festgrid-graphql-proxy-${stageName}`,
      generateSecretString: { passwordLength: 48, excludePunctuation: true },
      removalPolicy,
    });
    const clientIpHmacSecret = new secretsmanager.Secret(this, `ClientIpHmacSecret-${stageName}`, {
      secretName: `festgrid-client-ip-hmac-${stageName}`,
      generateSecretString: { passwordLength: 48, excludePunctuation: true },
      removalPolicy,
    });

    // 2.7 S3 + CloudFront for durable post-media hosting (Story 0.33, Architecture Spine AD-12)
    // Private bucket (Origin Access Control only, no public S3 access) fronted by a CloudFront
    // distribution. No explicit bucketName: unlike this file's queueName/secretName conventions
    // (only unique per-account), S3 bucket names must be globally unique across ALL AWS accounts,
    // so an explicit literal name risks a hard deploy failure on a collision. CloudFormation
    // auto-generates a collision-safe name instead; postMediaBucket.bucketName below is still the
    // real, resolvable value threaded into the Lambda's environment.
    const postMediaBucket = new s3.Bucket(this, `PostMediaBucket-${stageName}`, {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      removalPolicy,
      autoDeleteObjects: stageName !== 'prod',
    });

    // Cache-Control is enforced centrally at the CDN layer (not left to whatever metadata a
    // future uploader sets on PutObject). Objects are content-versioned keys (AD-28 Rule 9,
    // Story 3.6q) -- a changed or re-blurred image gets a brand-new key/URL rather than
    // overwriting an existing object in place, so `immutable` stays safe to use. The TTL is
    // 7 days (not 1 year) specifically to bound how long a deleted/replaced object can linger
    // in a browser that never revisits the page, since deletion of a superseded key is only
    // best-effort (AD-28 Rule 9).
    const postMediaCacheHeadersPolicy = new cloudfront.ResponseHeadersPolicy(this, `PostMediaCacheHeadersPolicy-${stageName}`, {
      responseHeadersPolicyName: `festgrid-post-media-cache-headers-${stageName}`,
      customHeadersBehavior: {
        customHeaders: [
          { header: 'Cache-Control', value: 'public, max-age=604800, immutable', override: true },
        ],
      },
    });

    const postMediaDistribution = new cloudfront.Distribution(this, `PostMediaDistribution-${stageName}`, {
      comment: `FestGrid post media CDN (${stageName})`,
      defaultBehavior: {
        origin: origins.S3BucketOrigin.withOriginAccessControl(postMediaBucket),
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
        responseHeadersPolicy: postMediaCacheHeadersPolicy,
      },
    });

    // Ops Backfill Bucket: private staging area for one-off ops/backfill input files (e.g. the
    // 2026-09-05 scraper-audit-trail backfill JSON, docs/infrastructure/incidents/2026-09-05-scraper-audit-trail-gap.md).
    // Blocks ALL public access (no CloudFront/OAC in front — this is never meant to be served
    // publicly, only fetched by the GitHub Actions workflow via authenticated AWS credentials).
    // Objects auto-expire after 7 days so stale backfill inputs don't linger indefinitely; no
    // bucket-wide auto-delete-on-destroy since a stray `cdk destroy` shouldn't silently drop
    // ops files still in flight.
    const opsBackfillBucket = new s3.Bucket(this, `OpsBackfillBucket-${stageName}`, {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      removalPolicy,
      lifecycleRules: [
        {
          expiration: cdk.Duration.days(7),
        },
      ],
    });

    // DB Backup Bucket: private home for the nightly pg_dump of the production database, written by
    // the "Production DB Backup" GitHub Actions workflow (.github/workflows/prod-db-backup.yml) with
    // the same AWS credentials the other ops workflows use. The Supabase free plan has no managed
    // backups, and the repo is public, so a GitHub artifact is not an option for this data.
    // Blocks ALL public access and requires TLS. Dumps auto-expire after 30 days; the bucket is
    // retained in prod, so a stray `cdk destroy` can't drop the only backups.
    const dbBackupBucket = new s3.Bucket(this, `DbBackupBucket-${stageName}`, {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      removalPolicy,
      lifecycleRules: [
        {
          expiration: cdk.Duration.days(30),
        },
      ],
    });

    // 2.6 SES Domain Identity for outgoing emails (Reconciled from FestgridEmailStack)
    const domainName = process.env.SES_SENDING_DOMAIN || 'festdaily.app';
    const emailIdentity = new ses.EmailIdentity(this, `FestgridEmailIdentity-${stageName}`, {
      identity: ses.Identity.domain(domainName),
      dkimIdentity: ses.DkimIdentity.easyDkim(
        ses.EasyDkimSigningKeyLength.RSA_1024_BIT
      ),
    });

    // 3. Lambda Functions
    const projectRoot = process.cwd().endsWith(path.join('apps', 'infrastructure'))
      ? path.resolve(process.cwd(), '../..')
      : process.cwd();

    const sharedLambdaProps: Partial<nodejs.NodejsFunctionProps> = {
      // Node.js 22 leaves Lambda support on 2027-05-30 (no updates after 2027-08-31), so every
      // application Lambda runs Node.js 24. This is the ONE place a runtime is chosen: CDK derives
      // the esbuild target from it, and invariant-sweep.test.ts fails if any function in the stack
      // reports another runtime. Keep lambda-sharp-isolation.test.ts's esbuild target in step.
      runtime: lambda.Runtime.NODEJS_24_X,
      depsLockFilePath: path.resolve(projectRoot, 'pnpm-lock.yaml'),
      bundling: {
        format: nodejs.OutputFormat.CJS,
        externalModules: LAMBDA_IMAGE_PROCESSING_EXTERNAL_MODULES,
      },
      // Increased timeout to avoid default 3‑second limit causing failures
      timeout: cdk.Duration.seconds(30),
    };

    // Secrets Manager values are embedded as CloudFormation dynamic references
    // (via unsafeUnwrap() below), which CloudFormation only re-resolves when it
    // detects an actual property diff on the resource. Rotating a secret's value
    // in Secrets Manager doesn't change this template's literal text, so a plain
    // `cdk deploy` (even with --force) would otherwise silently no-op and leave
    // Lambdas running stale secret values. Stamping every secret-consuming
    // Lambda's environment with a fresh synth-time timestamp guarantees a real
    // diff on every deploy, forcing all dynamic references to re-resolve.
    const secretsSyncedAt = new Date().toISOString();

    // Cycle lengths for the two usage trackers (ai-gateway/usage-store.ts for per-key AI quota,
    // scraper/usage-store.ts for scraper provider budget). Every Lambda that reads OR writes
    // either tracker must see the same value: the unset default is 30 days, so a Lambda left
    // out of this block silently disagrees with the others (e.g. apiLambda reading usage with a
    // 1-day window while aiProcessorLambda writes it with a 30-day one, which never rolls
    // usage_cycle_reset_at). Spread this into any new Lambda that imports either usage-store.
    // GEMINI_POSTS_PER_KEY_PER_CYCLE is deliberately NOT here: only apiLambda's resolvers read it.
    const usageCycleEnv = definedEnv({
      API_KEY_USAGE_CYCLE_DAYS: process.env.API_KEY_USAGE_CYCLE_DAYS,
      SCRAPER_USAGE_CYCLE_DAYS: process.env.SCRAPER_USAGE_CYCLE_DAYS,
    });

    // BUG-073 -- one source for what every Lambda that sends a push or an e-mail needs, so a Lambda
    // given one half of it is given the other (an env var wired without its grant, or the reverse, is
    // the incident shape). The Ingestor runs `notifyNewEvent` (Firebase) and reports failures by
    // e-mail; the two webhooks report audit-trail failures to the moderators. Before this, only the
    // Api Lambda held the Firebase variables: every initialisation in the Ingestor failed (about 40 a
    // day in production, 2026-10-07 to 10-16) and every alert fell back to a log line.
    //
    // Story 10.13 (notify when a job finishes): the Scraper Lambda also sends push and mail now: the
    // 5-minute job sweep ends with one step (`announceEndedJobs`) that pushes the job-finished notice
    // and mails a moderator owner, so it holds `firebaseEnv` and the Firebase secret read (owner
    // approved 2026-11-14); its mail variables and the SES grant already existed. It does not hold
    // `systemAlertEnv`: a failed send there is logged only.
    //
    // Least privilege: on this code the AI processor never reaches the push or the mail path (it only
    // imports a type from the module that holds them), so it gets none of this; the jobs it ends are
    // announced by the next sweep tick on the Scraper Lambda. If a later change makes
    // it call `notifyNewEvent` or send mail, give it `firebaseEnv`, `mailEnv`, `systemAlertEnv`,
    // `grantSesSend` and the Firebase secret read in the same change: the walkers in
    // festgrid-backend-stack.test.ts fail for an env var wired without its grant.
    const firebaseEnv = {
      FIREBASE_PROJECT_ID: process.env.FIREBASE_PROJECT_ID || '',
      FIREBASE_CLIENT_EMAIL: process.env.FIREBASE_CLIENT_EMAIL || '',
      FIREBASE_PRIVATE_KEY: firebasePrivateKeySecret.secretValue.unsafeUnwrap(),
    };
    const mailEnv = {
      SES_FROM_EMAIL_ADDRESS: process.env.SES_FROM_EMAIL_ADDRESS || '',
      WEB_APP_BASE_URL: process.env.WEB_APP_BASE_URL || 'http://localhost:3000',
    };
    const systemAlertEnv = definedEnv({
      SYSTEM_ERROR_ALERT_EMAIL: process.env.SYSTEM_ERROR_ALERT_EMAIL,
    });

    // SES authorises a send against the identity of the From address: the address itself when it is
    // verified as one, otherwise its domain. This stack creates only the domain identity, and a domain
    // identity whose DNS verification fails (the production state, BUG-073) cannot send. Covering the
    // From address identity too lets a verified *address* send, which is what the SES sandbox allows
    // (a sandbox account may send only from and to verified identities).
    const sesSendIdentityArns = [
      emailIdentity.emailIdentityArn,
      ...(process.env.SES_FROM_EMAIL_ADDRESS
        ? [
            this.formatArn({
              service: 'ses',
              resource: 'identity',
              resourceName: process.env.SES_FROM_EMAIL_ADDRESS,
              arnFormat: cdk.ArnFormat.SLASH_RESOURCE_NAME,
            }),
          ]
        : []),
    ];
    // In the sandbox a send to a verified recipient is also authorised against the RECIPIENT's identity
    // (seen in production, 2026-12: AccessDenied on `identity/<recipient>`). Recipients are not known at
    // synth time, so a second statement covers every identity of this account and region, for a send from
    // our own From address only. Never grant `identity/*` without that condition.
    const sesFromAddress = process.env.SES_FROM_EMAIL_ADDRESS;
    const sesSendActions = ['ses:SendEmail', 'ses:SendRawEmail', 'ses:SendTemplatedEmail'];
    const grantSesSend = (fn: lambda.IFunction) => {
      fn.addToRolePolicy(
        new iam.PolicyStatement({
          actions: sesSendActions,
          resources: sesSendIdentityArns,
        })
      );
      if (sesFromAddress) {
        fn.addToRolePolicy(
          new iam.PolicyStatement({
            actions: sesSendActions,
            resources: [
              this.formatArn({
                service: 'ses',
                resource: 'identity',
                resourceName: '*',
                arnFormat: cdk.ArnFormat.SLASH_RESOURCE_NAME,
              }),
            ],
            conditions: { StringEquals: { 'ses:FromAddress': sesFromAddress } },
          })
        );
      }
    };

    // L_API
    const apiLambda = new nodejs.NodejsFunction(this, `ApiLambda-${stageName}`, {
      entry: path.resolve(projectRoot, 'apps/backend/src/lambdas/api.ts'),
      handler: 'handler',
      ...sharedLambdaProps,
      // 28s: synchronous Apify profile lookups can take ~22s when Instagram blocks the actor's
      // first requests (prod 2026-10-15). API Gateway's integration timeout is 29s, so this is
      // the most headroom available without moving the lookup off the request path.
      timeout: cdk.Duration.seconds(28),
      // 2026-12-04: at the 128 MB default, cold REPORT lines showed Max Memory Used 128 MB, and
      // cold total (init + duration) over 7 days had a daily median of about 4.5-13 s and a p90 of
      // 7-30 s, and valid /go/ links answered 503 (the web route then waited 5 s). Lambda CPU scales
      // with memory, so this is 8x the CPU share. Whether it is enough is only known after deploy.
      memorySize: 1024,
      bundling: {
        format: nodejs.OutputFormat.CJS,
        externalModules: LAMBDA_IMAGE_PROCESSING_EXTERNAL_MODULES,
        commandHooks: {
          beforeBundling(): string[] {
            return [];
          },
          beforeInstall(): string[] {
            return [];
          },
          // server.ts's createSchema() reads apps/backend/src/schema/*.graphql
          // via readdirSync at runtime; esbuild won't bundle non-JS assets, so
          // copy them into the deployment package alongside the compiled code.
          afterBundling(inputDir: string, outputDir: string): string[] {
            return [
              `node "${path.resolve(projectRoot, 'apps/infrastructure/scripts/copy-graphql-schema.cjs')}" "${inputDir}" "${outputDir}"`,
            ];
          },
        },
      },
      environment: definedEnv({
        STAGE: stageName,
        BACKEND_PORT: '4000',
        SUPABASE_URL: process.env.SUPABASE_URL || '',
        DATABASE_URL: dbUrlSecret.secretValue.unsafeUnwrap(),
        GEOAPIFY_API_KEY: geoapifyApiKeySecret.secretValue.unsafeUnwrap(),
        LINK_ID_HMAC_SECRET: linkIdHmacSecret.secretValue.unsafeUnwrap(),
        GRAPHQL_PROXY_SECRET: graphqlProxySecret.secretValue.unsafeUnwrap(),
        CLIENT_IP_HMAC_SECRET: clientIpHmacSecret.secretValue.unsafeUnwrap(),
        SYSTEM_GEMINI_API_KEY: systemGeminiApiKeySecret.secretValue.unsafeUnwrap(),
        ...firebaseEnv,
        SES_FROM_EMAIL_ADDRESS: process.env.SES_FROM_EMAIL_ADDRESS || '',
        SYSTEM_ERROR_ALERT_EMAIL: process.env.SYSTEM_ERROR_ALERT_EMAIL,
        BYOK_KMS_KEY_ID: kmsKey.keyId,
        GEMINI_MODEL: process.env.GEMINI_MODEL,
        // Story 11.4 (AD-58, AC 19): the stage switch. The API Lambda reads it for a schedule row a correction inserts and for the moderator Apply.
        // Unset or any value but "true" is off; the owner switches stage writes on by setting the repository variable and redeploying.
        STAGE_WRITES_ENABLED: process.env.STAGE_WRITES_ENABLED || 'false',
        // Story 11.30 (AD-30 Rule 7, planned rule B): the core-name dedup clue switch, default off ('false'), on every Lambda that runs the matcher
        // (the Ingestor, the AI-processor's re-extract preview, the API's re-extract Apply). Off: the clue is computed and logged, today's decision is used.
        DEDUP_CORE_NAME_CLUE: process.env.DEDUP_CORE_NAME_CLUE || 'false',
        // Story 11.35 (AD-30 Rule 7, planned rule M): the month-placeholder switch (`off` default, `place`, `all`), on the same three Lambdas.
        DEDUP_MONTH_PLACEHOLDER: process.env.DEDUP_MONTH_PLACEHOLDER || 'off',
        // Story 15.2 (AD-69 rule 1): the Personalized Discovery server switch, default off ('false'), on the API Lambda (serves Query.discovery and its mutations)
        // and the Notifier Lambda (runs the daily rebuild) only. Only the string 'true' turns it on; the owner sets it after the counsel review of AD-69.
        DISCOVERY_PERSONALIZATION_ENABLED: process.env.DISCOVERY_PERSONALIZATION_ENABLED || 'false',
        GEMINI_FILTER_MODEL: process.env.GEMINI_FILTER_MODEL,
        API_KEY_INVALID_ATTEMPTS_THRESHOLD: process.env.API_KEY_INVALID_ATTEMPTS_THRESHOLD,
        GEMINI_POSTS_PER_KEY_PER_CYCLE: process.env.GEMINI_POSTS_PER_KEY_PER_CYCLE,
        ...usageCycleEnv,
        WEB_APP_BASE_URL: process.env.WEB_APP_BASE_URL || 'http://localhost:3000',
        SCRAPING_QUEUE_URL: scrapingQueue.queueUrl,
        SCRAPE_INLINE_FALLBACK_ENABLED: process.env.SCRAPE_INLINE_FALLBACK_ENABLED,
        AI_PROCESSING_QUEUE_URL: aiProcessingQueue.queueUrl,
        AI_PROCESSING_INLINE_FALLBACK_ENABLED: process.env.AI_PROCESSING_INLINE_FALLBACK_ENABLED,
        // Story 3.6z — enqueuePostForProcessing now reads this on every call (both apiLambda's
        // existing selectPostsForExtraction caller and scraperLambda's new auto-enqueue
        // caller); without it here, apiLambda would silently fall back to the hardcoded
        // default with no way to tune it in a deployed environment.
        POST_EXTRACTION_CLAIM_TTL_MINUTES: process.env.POST_EXTRACTION_CLAIM_TTL_MINUTES,
        APIFY_API_TOKEN: apifyApiTokenSecret.secretValue.unsafeUnwrap(),
        SCRAPE_RESULTS_LIMIT: process.env.SCRAPE_RESULTS_LIMIT,
        SCRAPE_INITIAL_LOOKBACK_DAYS: process.env.SCRAPE_INITIAL_LOOKBACK_DAYS,
        SCRAPE_SKIP_RECENT_HOURS: process.env.SCRAPE_SKIP_RECENT_HOURS,
        SCRAPE_BACKOFF_GAP_MULTIPLIER: process.env.SCRAPE_BACKOFF_GAP_MULTIPLIER,
        SCRAPE_BACKOFF_MAX_DAYS: process.env.SCRAPE_BACKOFF_MAX_DAYS,
        SCRAPER_MONTHLY_BUDGET_USD: process.env.SCRAPER_MONTHLY_BUDGET_USD,
        SCRAPER_PRICE_PER_1000_ITEMS_USD: process.env.SCRAPER_PRICE_PER_1000_ITEMS_USD,
        SCRAPER_CAPACITY_THRESHOLD_RATIO: process.env.SCRAPER_CAPACITY_THRESHOLD_RATIO,
        QUEUE_NOTIFICATION_THRESHOLD_DAYS: process.env.QUEUE_NOTIFICATION_THRESHOLD_DAYS,
        QUEUE_NOTIFICATION_THRESHOLD_COUNT: process.env.QUEUE_NOTIFICATION_THRESHOLD_COUNT,
        QUEUE_NOTIFICATION_COOLDOWN_DAYS: process.env.QUEUE_NOTIFICATION_COOLDOWN_DAYS,
        BRIGHTDATA_API_TOKEN: brightdataApiTokenSecret.secretValue.unsafeUnwrap(),
        BRIGHTDATA_DATASET_ID: process.env.BRIGHTDATA_DATASET_ID,
        BRIGHTDATA_PROFILE_DATASET_ID: process.env.BRIGHTDATA_PROFILE_DATASET_ID,
        PROFILE_SCRAPER_PROVIDER_ORDER: process.env.PROFILE_SCRAPER_PROVIDER_ORDER,
        BRIGHTDATA_WEBHOOK_SECRET: brightdataWebhookSecretSecret.secretValue.unsafeUnwrap(),
        BRIGHTDATA_JOB_TIMEOUT_MINUTES: process.env.BRIGHTDATA_JOB_TIMEOUT_MINUTES,
        BRIGHTDATA_PRICE_PER_1000_ITEMS_USD: process.env.BRIGHTDATA_PRICE_PER_1000_ITEMS_USD,
        BRIGHTDATA_MONTHLY_BUDGET_USD: process.env.BRIGHTDATA_MONTHLY_BUDGET_USD,
        BRIGHTDATA_WEBHOOK_DLQ_ARN: process.env.BRIGHTDATA_WEBHOOK_DLQ_ARN,
        APIFY_JOB_TIMEOUT_MINUTES: process.env.APIFY_JOB_TIMEOUT_MINUTES,
        UNPROCESSED_PAYLOAD_RETENTION_DAYS: process.env.UNPROCESSED_PAYLOAD_RETENTION_DAYS,
        SCRAPE_IN_PROGRESS_TIMEOUT_HOURS: process.env.SCRAPE_IN_PROGRESS_TIMEOUT_HOURS,
        SECRETS_SYNCED_AT: secretsSyncedAt,
      }),
    });

    // L_Scrape
    const scraperLambda = new nodejs.NodejsFunction(this, `ScraperLambda-${stageName}`, {
      entry: path.resolve(projectRoot, 'apps/backend/src/lambdas/scraper.ts'),
      handler: 'handler',
      ...sharedLambdaProps,
      timeout: cdk.Duration.seconds(300),
      // 2026-10-23: the 128 MB default showed Max Memory Used at 124-128 MB on every invocation, and
      // two poll-and-drain invocations ran the full 300s. Lambda CPU scales with memory (128 MB is
      // ~7% of a vCPU), and this Lambda does TLS, JSON and Drizzle work per scraped post. 512 MB is
      // 4x the observed ceiling and ~29% of a vCPU: headroom without paying for the 2048 MB the AI
      // Lambda needs. Bill is per GB-second, so a 4x bump is 4x per second of runtime.
      memorySize: 512,
      environment: {
        STAGE: stageName,
        BACKEND_PORT: '4000',
        DATABASE_URL: dbUrlSecret.secretValue.unsafeUnwrap(),
        SCRAPING_QUEUE_URL: scrapingQueue.queueUrl,
        APIFY_API_TOKEN: apifyApiTokenSecret.secretValue.unsafeUnwrap(),
        BRIGHTDATA_API_TOKEN: brightdataApiTokenSecret.secretValue.unsafeUnwrap(),
        BRIGHTDATA_DATASET_ID: process.env.BRIGHTDATA_DATASET_ID || 'gd_lk5ns7kz21pck8jpis',
        BRIGHTDATA_PROFILE_DATASET_ID: process.env.BRIGHTDATA_PROFILE_DATASET_ID,
        PROFILE_SCRAPER_PROVIDER_ORDER: process.env.PROFILE_SCRAPER_PROVIDER_ORDER,
        // Story 10.2: the post-scraper provider order (default brightdata,apify, owner decision 2026-11-11, PRD OI-1). The chain
        // runs in the Scraper Lambda, which holds both vendor tokens.
        POST_SCRAPER_PROVIDER_ORDER: process.env.POST_SCRAPER_PROVIDER_ORDER,
        // Story 10.5: how long the sweep waits for a Bright Data snapshot still running (default 480 minutes in env.ts).
        BRIGHTDATA_SNAPSHOT_MAX_WAIT_MINUTES: process.env.BRIGHTDATA_SNAPSHOT_MAX_WAIT_MINUTES,
        // Story 10.6: the time the moderator re-extract job's image refresh may use (default 120000 ms in env.ts).
        REEXTRACT_REFRESH_BUDGET_MS: process.env.REEXTRACT_REFRESH_BUDGET_MS,
        BYOK_KMS_KEY_ID: kmsKey.keyId,
        GEOAPIFY_API_KEY: geoapifyApiKeySecret.secretValue.unsafeUnwrap(),
        SYSTEM_GEMINI_API_KEY: systemGeminiApiKeySecret.secretValue.unsafeUnwrap(),
        SES_FROM_EMAIL_ADDRESS: process.env.SES_FROM_EMAIL_ADDRESS || '',
        WEB_APP_BASE_URL: process.env.WEB_APP_BASE_URL || 'http://localhost:3000',
        // Story 10.13: the job-finished push leaves from the 5-minute sweep (the same Firebase variables as the Ingestor).
        ...firebaseEnv,
        SCRAPE_SKIP_RECENT_HOURS: process.env.SCRAPE_SKIP_RECENT_HOURS || '12',
        // Posts fetched per account per run (Apify resultsLimit / Bright Data numOfPosts).
        // Kept above the ~1/day posting cadence most accounts see so a missed or delayed
        // cron cycle still catches up on everything posted since the last successful run,
        // instead of silently truncating to the newest N and losing older posts in between.
        SCRAPE_RESULTS_LIMIT: process.env.SCRAPE_RESULTS_LIMIT || '30',
        // Vendor triggers in flight at once in the daily batch: Apify caps the account's concurrent
        // memory and refused 31 of 35 simultaneous triggers on 2026-10-23.
        SCRAPE_TRIGGER_CONCURRENCY: process.env.SCRAPE_TRIGGER_CONCURRENCY || '3',
        // Budget for one synchronous Apify call on the queue path. Must stay well under the 300s
        // Lambda and ScrapingQueue visibility timeouts: poll-and-drain sizes each receive from it.
        SCRAPE_QUEUE_APIFY_CALL_TIMEOUT_MS: process.env.SCRAPE_QUEUE_APIFY_CALL_TIMEOUT_MS || '120000',
        // Story 3.6z — scraperLambda auto-enqueues newly scraped posts onto AIProcessingQueue
        // (subject to a key-availability pre-check), mirroring apiLambda's existing
        // selectPostsForExtraction caller. See the matching aiProcessingQueue.grantSendMessages
        // grant below -- a queue-URL env var with no matching grant fails every call with SQS
        // AccessDenied (confirmed only via CloudWatch, 2026-08-30 incident on apiLambda).
        AI_PROCESSING_QUEUE_URL: aiProcessingQueue.queueUrl,
        AI_PROCESSING_INLINE_FALLBACK_ENABLED: process.env.AI_PROCESSING_INLINE_FALLBACK_ENABLED || 'false',
        POST_EXTRACTION_CLAIM_TTL_MINUTES: process.env.POST_EXTRACTION_CLAIM_TTL_MINUTES || '30',
        ...usageCycleEnv,
        SECRETS_SYNCED_AT: secretsSyncedAt,
      },
    });

    // L_AI
    //
    // Story 0.46 provisioned the image-processing runtime (memory, native-binary/WASM-binary/
    // model-weight bundling) for Story 3.6n's face-blur stage, deliberately leaving it
    // unreachable from `ai-processor.ts`'s real import graph (0.46's own AC7). Story 3.6n then
    // wires the REAL detection module (`detect-and-blur-faces.ts`) directly into
    // `process-ai-job.ts`, which `ai-processor.ts` imports -- so the handler's control flow now
    // does include this stage (see that story's Dev Notes for the re-measured asset size).
    //
    // memorySize/architecture are measurement-backed (see
    // apps/backend/scripts/measure-ai-processor-runtime.cjs and this story's Dev Notes):
    // the local-machine worst-case stage (model load + WASM-backed SSD MobileNetV1 detection
    // + sharp Gaussian blur + resize) peaked at ~903 MB RSS on a 4000x3000 fixture on Node 22.
    // Re-measured 2026-12-02 (same script, same linux/x64 box, 4 CPUs): Node 22.23.5 peaked at
    // ~1002 MB and Node 24.23.0 at ~1163 MB on the two-fixture stage (about 16% more) and ~1186 MB
    // overall in the six-image stage, so against the original ~903 MB the Node 24 peak is about
    // 30% higher. 2048 MB still gives ~1.7x headroom over ~1186 MB, but the fixtures are synthetic
    // (no real faces, `faces=0`) and the script runs from source on a developer box, not the
    // deployed bundle on Lambda, so it shows the stack loads and runs on Node 24, not the memory
    // of a real photo: check the AI-processor's CloudWatch max-memory-used after the first
    // deploy. Stage time was about 1.0-1.5 s on both. Lambda bills CPU proportional to memory,
    // which also buys this already comfortably-fast stage (~1s total, see Dev Notes) more CPU share
    // without materially changing cost math (a handful of seconds of extra compute at a low
    // invocation volume). architecture is X86_64: it must match whatever host builds the
    // asset's `nodeModules` (sharp's native binary is platform/arch-specific, resolved via npm
    // optionalDependencies against the BUILDING host, not the deploying target), and this
    // repo's only real build/deploy path is CI (`.github/workflows/ci.yml`, `runs-on:
    // ubuntu-latest`, i.e. Linux x64) -- X86_64 matches that exactly, with no Docker/QEMU
    // cross-arch emulation required. See the `bundling` note below for why Docker-forced
    // bundling (the originally-considered way to make this host-independent) was tried and
    // reverted.
    const aiProcessorLambdaMemoryMb = 2048;
    const aiProcessorLambdaArchitecture = lambda.Architecture.X86_64;

    const aiProcessorLambda = new nodejs.NodejsFunction(this, `AIProcessorLambda-${stageName}`, {
      entry: path.resolve(projectRoot, 'apps/backend/src/lambdas/ai-processor.ts'),
      handler: 'handler',
      ...sharedLambdaProps,
      timeout: cdk.Duration.seconds(300),
      memorySize: aiProcessorLambdaMemoryMb,
      architecture: aiProcessorLambdaArchitecture,
      bundling: {
        format: nodejs.OutputFormat.CJS,
        // NOT forceDockerBundling. Tried it first (to make the native-binary architecture
        // match host-independent), but this repo's pnpm store lives outside the project
        // directory (`pnpm config get store-dir`, confirmed 2026-10-03 at
        // C:\Users\<user>\.local\share\pnpm\store on this dev machine) -- pnpm's node_modules
        // are symlinks into that store, and Docker's bind mount only covers the project
        // directory, so esbuild running inside the container can't resolve any symlinked
        // workspace dependency (@festgrid/domain, drizzle-orm, ajv, dotenv, ...) and bundling
        // fails outright. Reverted to the default (local esbuild, same as every other Lambda
        // in this file): the `nodeModules` install below then runs on whatever host actually
        // builds the asset. On this repo's real build path (CI, ubuntu-latest / Linux x64,
        // matching `architecture` above) that produces the correct native binary with no
        // Docker needed. The known residual gap: a `cdk synth`/`cdk deploy` run locally from a
        // non-Linux-x64 dev machine (e.g. this Windows box, or a Mac) would bundle a
        // wrong-platform `sharp` binary into a real deploy -- accepted because this project
        // only deploys through CI (see AC2's one-off real-Lambda-runtime check below, which
        // validates the mechanism using a Docker-built Lambda container image directly,
        // sidestepping this exact local-host/Docker mismatch rather than fighting it).
        // `sharp` ONLY in nodeModules: its native .node binary can't be bundled as JS, so
        // this is CDK's real `pnpm install` mechanism (platform/arch-matched -- see the
        // Docker-bundling note above), landing it at node_modules/sharp/... as normal.
        //
        // AC6 finding + fix (Story 0.46): an earlier version of that story also listed
        // `@vladmandic/face-api`, `@tensorflow/tfjs` and `@tensorflow/tfjs-backend-wasm`
        // here, since a real `nodeModules` install preserves their `model/` directory and
        // `.wasm` files "for free." That measured at 321-345 MB unzipped (depending on
        // which model files were pruned) -- over Lambda's 250 MB unzipped limit -- because
        // the INSTALLED package trees carry many unused pre-built variants (browser/esm/
        // cjs/min) and multi-MB sourcemaps per package that a real npm/pnpm install always
        // pulls down, dominated by `@tensorflow/tfjs` alone (141 MB installed, vs. its
        // actual Node entry `dist/tf.node.js` at 1.3 MB). Tried and rejected: swapping
        // `@tensorflow/tfjs` for a hand-written `@tensorflow/tfjs-core`-only shim -- broke
        // at runtime (`TypeError: i.as3D is not a function`; the full `tfjs` package
        // patches ~100 convenience methods onto Tensor.prototype that tfjs-core's own
        // build doesn't carry, confirmed by extracting its real source). The fix that
        // actually works, verified end-to-end: do NOT `nodeModules`-install these three
        // packages at all -- leave them to esbuild's default bundling (same as any other
        // ordinary dependency). esbuild only resolves and inlines the code paths actually
        // `require()`d, dropping every unused variant and all sourcemaps.
        //
        // Story 0.46 initially achieved this via a SEPARATE esbuild pass (over a dedicated,
        // inert probe module never required by `ai-processor.ts`, since that story's own AC7
        // forbade wiring the real stage in yet) into a sibling `face-detection-runtime.js`
        // file. Story 3.6n wires the REAL module (`detect-and-blur-faces.ts`) directly into
        // `process-ai-job.ts` -- reachable from `ai-processor.ts`'s own import graph -- so
        // CDK's PRIMARY esbuild bundling pass (the one producing index.js) now inlines that
        // same code on its own, at the same size class (~2-3 MB), with no separate pass
        // needed. `afterBundling` below now only copies the SSD MobileNetV1 weights and the
        // tfjs-backend-wasm `.wasm` binaries alongside index.js (see that script for the full
        // mechanism, including why no `setWasmPaths` call is needed -- `__dirname`-relative
        // resolution already matches once everything sits in the same directory as index.js).
        nodeModules: ['sharp'],
        commandHooks: {
          beforeBundling(): string[] {
            return [];
          },
          beforeInstall(): string[] {
            return [];
          },
          afterBundling(inputDir: string, outputDir: string): string[] {
            return [
              `node "${path.resolve(projectRoot, 'apps/infrastructure/scripts/bundle-ai-processor-face-detection-assets.cjs')}" "${inputDir}" "${outputDir}"`,
            ];
          },
        },
      },
      environment: {
        STAGE: stageName,
        BACKEND_PORT: '4000',
        BYOK_KMS_KEY_ID: kmsKey.keyId,
        DATABASE_URL: dbUrlSecret.secretValue.unsafeUnwrap(),
        DATA_INGESTION_QUEUE_URL: dataIngestionQueue.queueUrl,
        GEOAPIFY_API_KEY: geoapifyApiKeySecret.secretValue.unsafeUnwrap(),
        POST_MEDIA_BUCKET_NAME: postMediaBucket.bucketName,
        POST_MEDIA_CDN_DOMAIN: postMediaDistribution.distributionDomainName,
        POST_MEDIA_DISTRIBUTION_ID: postMediaDistribution.distributionId,
        ...usageCycleEnv,
        SECRETS_SYNCED_AT: secretsSyncedAt,
        // Story 3.20 (AD-28 Rule 10) -- default-on pre-AI face blur gate. Only this Lambda's
        // environment block gets it: it's the only caller of buildGeminiExtractionRequest with
        // the image-processing runtime (sharp/WASM/model weights) needed to run the blur.
        BLUR_FACES_BEFORE_AI: process.env.BLUR_FACES_BEFORE_AI || 'true',
        // AD-51 Rule 2 -- stepped (cursor) extraction of multi-slide posts (AD-46..AD-51), switched ON on 2026-11-10 after
        // the live replay of a roundup (26 events in 2 requests). This Lambda is the only reader. It is also the kill switch:
        // set the repository variable CURSOR_EXTRACTION_ENABLED to "false" and redeploy (or edit this Lambda's environment
        // in the console for an immediate effect): new posts then take the one-request path, and chains in flight stop at
        // their next step and are flagged partial.
        CURSOR_EXTRACTION_ENABLED: process.env.CURSOR_EXTRACTION_ENABLED || 'true',
        // The requeue pass of this Lambda's 5-minute tick: posts created in the last N days that nothing else would come back to, at most
        // M per tick (0 switches it off). The last value is the output cap of the final rerun of a cut-off answer.
        EXTRACTION_REQUEUE_WINDOW_DAYS: process.env.EXTRACTION_REQUEUE_WINDOW_DAYS || '14',
        EXTRACTION_REQUEUE_BATCH_LIMIT: process.env.EXTRACTION_REQUEUE_BATCH_LIMIT || '5',
        GEMINI_TRUNCATION_RETRY_MAX_OUTPUT_TOKENS: process.env.GEMINI_TRUNCATION_RETRY_MAX_OUTPUT_TOKENS || '32768',
        // Story 11.4 (AD-58, AC 19): the stage switch, default off (see the API Lambda's copy). Without it every new schedule keeps stage `event`.
        STAGE_WRITES_ENABLED: process.env.STAGE_WRITES_ENABLED || 'false',
        // Story 11.23 (AD-62): the tier-merge switch, default off, this Lambda only (it runs the post-extraction call; the API Lambda never merges).
        // Off: the merge is decided and logged per multi-event post (shadow mode) and no event changes. The owner turns it on in Story 11.24.
        TIER_MERGE_ENABLED: process.env.TIER_MERGE_ENABLED || 'false',
        // Story 12.2 (AD-57 Rule 4): the QR decode switch, default off ('false'), this Lambda only (it is the one that fetches the images). It is also
        // the kill switch: set the repository variable QR_DECODE_ENABLED to "false" and redeploy (or edit this Lambda's environment in the console
        // for an immediate effect). The owner turns it on after the memory gate (extraction-accuracy-eval.md, docs/infrastructure/2-backend.md).
        QR_DECODE_ENABLED: process.env.QR_DECODE_ENABLED || 'false',
        // Story 11.30 (AD-30 Rule 7, planned rule B): the core-name dedup clue switch, default off ('false'), on every Lambda that runs the matcher
        // (the Ingestor, the AI-processor's re-extract preview, the API's re-extract Apply). Off: the clue is computed and logged, today's decision is used.
        DEDUP_CORE_NAME_CLUE: process.env.DEDUP_CORE_NAME_CLUE || 'false',
        // Story 11.35 (AD-30 Rule 7, planned rule M): the month-placeholder switch (`off` default, `place`, `all`), on the same three Lambdas.
        DEDUP_MONTH_PLACEHOLDER: process.env.DEDUP_MONTH_PLACEHOLDER || 'off',
      },
    });

    // L_Ingest
    const ingestorLambda = new nodejs.NodejsFunction(this, `IngestorLambda-${stageName}`, {
      entry: path.resolve(projectRoot, 'apps/backend/src/lambdas/ingestor.ts'),
      handler: 'handler',
      ...sharedLambdaProps,
      timeout: cdk.Duration.seconds(300),
      // 128 MB (the default) was nearly used up: a 7-day maximum of 122 MB (2027-01-01).
      memorySize: 256,
      environment: {
        STAGE: stageName,
        BACKEND_PORT: '4000',
        DATABASE_URL: dbUrlSecret.secretValue.unsafeUnwrap(),
        ...firebaseEnv,
        ...mailEnv,
        ...systemAlertEnv,
        // Story 11.30 (AD-30 Rule 7, planned rule B): the core-name dedup clue switch, default off ('false'), on every Lambda that runs the matcher
        // (the Ingestor, the AI-processor's re-extract preview, the API's re-extract Apply). Off: the clue is computed and logged, today's decision is used.
        DEDUP_CORE_NAME_CLUE: process.env.DEDUP_CORE_NAME_CLUE || 'false',
        // Story 11.35 (AD-30 Rule 7, planned rule M): the month-placeholder switch (`off` default, `place`, `all`), on the same three Lambdas.
        DEDUP_MONTH_PLACEHOLDER: process.env.DEDUP_MONTH_PLACEHOLDER || 'off',
        // Story 13.1 part A (AD-63 Rule 5): the four event-group detector switches, default off (''), on the Ingestor only (it runs detection, the
        // only reader). Not on the API Lambda: its environment is close to Lambda's 4 KB limit, and adding them broke the deploy of 2026-12-30
        // (owner, same day). The value is the INSTANT the detector was switched on (ISO 8601, e.g. 2026-12-30T08:00:00Z); empty or unparsable is
        // off. The owner sets the repository variable and redeploys; only events created after that instant become members.
        EVENT_GROUP_DETECTOR_ACTIVITY: process.env.EVENT_GROUP_DETECTOR_ACTIVITY || '',
        EVENT_GROUP_DETECTOR_PROGRAMME_TITLE: process.env.EVENT_GROUP_DETECTOR_PROGRAMME_TITLE || '',
        EVENT_GROUP_DETECTOR_SERIES_SAME_ACCOUNT: process.env.EVENT_GROUP_DETECTOR_SERIES_SAME_ACCOUNT || '',
        EVENT_GROUP_DETECTOR_SERIES_CROSS_ACCOUNT: process.env.EVENT_GROUP_DETECTOR_SERIES_CROSS_ACCOUNT || '',
        SECRETS_SYNCED_AT: secretsSyncedAt,
      },
    });

    // L_Notifier
    const notifierLambda = new nodejs.NodejsFunction(this, `NotifierLambda-${stageName}`, {
      entry: path.resolve(projectRoot, 'apps/backend/src/lambdas/notifier.ts'),
      handler: 'handler',
      ...sharedLambdaProps,
      timeout: cdk.Duration.seconds(300),
      // Story 15.11 (AD-67 rule 5): the daily discovery rebuild runs here; 1024 MB is a start value, to be tuned from the measured Max Memory Used.
      memorySize: 1024,
      environment: {
        // Story 15.2 (AD-69 rule 1): the Personalized Discovery server switch, default off ('false'), on the API Lambda (serves Query.discovery and its mutations)
        // and the Notifier Lambda (runs the daily rebuild) only. Only the string 'true' turns it on; the owner sets it after the counsel review of AD-69.
        DISCOVERY_PERSONALIZATION_ENABLED: process.env.DISCOVERY_PERSONALIZATION_ENABLED || 'false',
        // Story 15.11 (AD-67 rule 2): the wait rule reads the depth of DataIngestionQueue (sqs:GetQueueAttributes only, granted below).
        DATA_INGESTION_QUEUE_URL: dataIngestionQueue.queueUrl,
        // BUG-261220-zhp: the daily sweep runs here (unset means the code's default of 30).
        ...(process.env.UNPROCESSED_PAYLOAD_RETENTION_DAYS ? { UNPROCESSED_PAYLOAD_RETENTION_DAYS: process.env.UNPROCESSED_PAYLOAD_RETENTION_DAYS } : {}),
        STAGE: stageName,
        BACKEND_PORT: '4000',
        DATABASE_URL: dbUrlSecret.secretValue.unsafeUnwrap(),
        SES_FROM_EMAIL_ADDRESS: process.env.SES_FROM_EMAIL_ADDRESS || '',
        WEB_APP_BASE_URL: process.env.WEB_APP_BASE_URL || 'http://localhost:3000',
        QUEUE_NOTIFICATION_THRESHOLD_DAYS: process.env.QUEUE_NOTIFICATION_THRESHOLD_DAYS || '3',
        QUEUE_NOTIFICATION_THRESHOLD_COUNT: process.env.QUEUE_NOTIFICATION_THRESHOLD_COUNT || '3',
        QUEUE_NOTIFICATION_COOLDOWN_DAYS: process.env.QUEUE_NOTIFICATION_COOLDOWN_DAYS || '7',
        // The warning email counts only posts the requeue still works on.
        EXTRACTION_REQUEUE_WINDOW_DAYS: process.env.EXTRACTION_REQUEUE_WINDOW_DAYS || '14',
        SCRAPER_PROVIDER_ALERT_THRESHOLD_DAYS: process.env.SCRAPER_PROVIDER_ALERT_THRESHOLD_DAYS || '2',
        SCRAPER_PROVIDER_ALERT_COOLDOWN_DAYS: process.env.SCRAPER_PROVIDER_ALERT_COOLDOWN_DAYS || '3',
        SECRETS_SYNCED_AT: secretsSyncedAt,
      },
    });

    // 4. Trigger Wiring
    //
    // AWS Free Tier incident (FIND-034, 2026-09-17): the 3 consumer Lambdas' continuous
    // SqsEventSource long-polling burned ~77% of the account's monthly SQS free-tier request
    // quota on empty long-polls against near-idle queues (854,420 of 867,586 September
    // requests, 98.5%, were empty receives). Fix: dev/staging keep the ESM but gated off by
    // default (opt-in via `enableNonProdQueuePolling` context, staging treated the same as
    // dev since neither is CI-deployed today); prod drops the ESM entirely in favor of a
    // 5-minute EventBridge-scheduled poll-and-drain (below), which is exactly one Lambda
    // invocation every 5 minutes regardless of queue depth.
    const enableNonProdQueuePolling =
      stageName === 'prod' || this.node.tryGetContext('enableNonProdQueuePolling') === 'true';

    // ScrapingQueue -> L_Scrape (dev/staging only; prod uses the scheduled poll-and-drain
    // rule below instead of an SqsEventSource).
    if (stageName !== 'prod') {
      scraperLambda.addEventSource(new eventSources.SqsEventSource(scrapingQueue, {
        enabled: enableNonProdQueuePolling,
        // The handler works a batch one record at a time and one record can take up to ~135s (the
        // queue path's 120s Apify budget plus persistence); the default batch of 10 would outlast the
        // Lambda's 300s timeout. Two fit (prod's poll-and-drain sizes its own receives the same way).
        batchSize: 2,
      }));
    }

    // EventBridge Schedule -> L_Scrape (seed run). Story 15.11 (AD-67 rule 1): a fixed 03:15 UTC in every stage (was rate(1 day)), so the
    // daily discovery rebuild (04:30 to 05:55 UTC, prod) has a known scrape to wait for. `festgrid-backend-stack.test.ts` pins this string.
    const scraperScheduleRule = new events.Rule(this, `ScraperScheduleRule-${stageName}`, {
      schedule: events.Schedule.expression('cron(15 3 * * ? *)'),
    });
    scraperScheduleRule.addTarget(new targets.LambdaFunction(scraperLambda));

    // EventBridge Schedule -> L_Notifier (daily quota-exhaustion warning sweep)
    const notifierScheduleRule = new events.Rule(this, `NotifierScheduleRule-${stageName}`, {
      schedule: events.Schedule.rate(cdk.Duration.days(1)),
    });
    notifierScheduleRule.addTarget(new targets.LambdaFunction(notifierLambda));

    // AIProcessingQueue -> L_AI (dev/staging only; see above)
    if (stageName !== 'prod') {
      aiProcessorLambda.addEventSource(new eventSources.SqsEventSource(aiProcessingQueue, {
        enabled: enableNonProdQueuePolling,
        reportBatchItemFailures: true,
      }));
    }

    // DataIngestionQueue -> L_Ingest (dev/staging only; see above)
    if (stageName !== 'prod') {
      ingestorLambda.addEventSource(new eventSources.SqsEventSource(dataIngestionQueue, {
        enabled: enableNonProdQueuePolling,
        reportBatchItemFailures: true,
      }));
    }

    // Unconditional (all stages, not just prod): the poll-and-drain handler branch in each
    // Lambda (scraper.ts/ai-processor.ts/ingestor.ts) is compiled for every stage regardless
    // of which stage's EventBridge rule actually invokes it with { jobType: 'poll-and-drain' }
    // (prod only, below) -- so these env vars must exist everywhere that branch could be
    // reached (e.g. a manual/ops test invocation against dev or staging), not just in prod.
    // Mirrors grantConsumeMessages' own unconditional treatment below for the same reason.
    // The three Lambdas that use the ports may invoke that one function; the two variables are set only when they are read.
    if (stageName === 'prod' && portsFunctionName) {
      const portsFunctionArn = this.formatArn({
        service: 'lambda',
        resource: 'function',
        resourceName: portsFunctionName,
        arnFormat: cdk.ArnFormat.COLON_RESOURCE_NAME,
      });
      for (const fn of [apiLambda, aiProcessorLambda, ingestorLambda]) {
        fn.addToRolePolicy(new iam.PolicyStatement({ actions: ['lambda:InvokeFunction'], resources: [portsFunctionArn] }));
        if (portsMode !== 'off') {
          fn.addEnvironment('PORTS_MODE', portsMode);
          fn.addEnvironment('PORTS_FN', portsFunctionName);
        }
      }
    }

    aiProcessorLambda.addEnvironment('AI_PROCESSING_QUEUE_URL', aiProcessingQueue.queueUrl);
    ingestorLambda.addEnvironment('DATA_INGESTION_QUEUE_URL', dataIngestionQueue.queueUrl);

    // Prod-only: replace the continuous ESM with a 5-minute EventBridge-scheduled
    // poll-and-drain per queue, mirroring staleJobSweepRule's exact Rule+Target+marker-
    // payload shape (already a 3-occurrence pattern before this addition).
    if (stageName === 'prod') {
      const scraperPollAndDrainRule = new events.Rule(this, `ScraperPollAndDrainRule-${stageName}`, {
        schedule: events.Schedule.rate(cdk.Duration.minutes(5)),
      });
      scraperPollAndDrainRule.addTarget(new targets.LambdaFunction(scraperLambda, {
        event: events.RuleTargetInput.fromObject({ jobType: 'poll-and-drain' }),
      }));

      const aiProcessorPollAndDrainRule = new events.Rule(this, `AIProcessorPollAndDrainRule-${stageName}`, {
        schedule: events.Schedule.rate(cdk.Duration.minutes(5)),
      });
      aiProcessorPollAndDrainRule.addTarget(new targets.LambdaFunction(aiProcessorLambda, {
        event: events.RuleTargetInput.fromObject({ jobType: 'poll-and-drain' }),
      }));

      const ingestorPollAndDrainRule = new events.Rule(this, `IngestorPollAndDrainRule-${stageName}`, {
        schedule: events.Schedule.rate(cdk.Duration.minutes(5)),
      });
      ingestorPollAndDrainRule.addTarget(new targets.LambdaFunction(ingestorLambda, {
        event: events.RuleTargetInput.fromObject({ jobType: 'poll-and-drain' }),
      }));

      // Story 15.11 (AD-67 rule 1): the daily discovery rebuild ticks the Notifier every 5 minutes from 04:30 to 05:55 UTC, two rules because one
      // cron expression cannot start at minute 30 of one hour and cover the next. No automatic retry (retryAttempts 0); the branch never throws,
      // so the Lambda's own async retry never runs it twice either. `daily-rebuild.ts` holds the same times as constants.
      for (const [id, expression] of [['A', 'cron(30/5 4 * * ? *)'], ['B', 'cron(0/5 5 * * ? *)']] as const) {
        const rule = new events.Rule(this, `DiscoveryRebuildRule${id}-${stageName}`, {
          schedule: events.Schedule.expression(expression),
        });
        rule.addTarget(new targets.LambdaFunction(notifierLambda, {
          event: events.RuleTargetInput.fromObject({ jobType: 'discovery-rebuild' }),
          retryAttempts: 0,
        }));
      }
    }

    // 5. IAM Permissions

    // Explicit, unconditional (all stages) consume grants for the 3 queues' own Lambdas.
    // Previously these permissions came entirely from addEventSource's implicit CDK-generated
    // grant; removing the ESM for prod (above) would silently drop that grant too and leave
    // prod's ReceiveMessage/DeleteMessage calls failing with AccessDenied. Granting explicitly
    // and unconditionally makes correctness independent of whether a given stage also has an
    // ESM -- a harmless no-op duplicate grant on dev/staging, where the ESM's implicit grant
    // already covers the same actions.
    scrapingQueue.grantConsumeMessages(scraperLambda);
    // Story 15.11: the Notifier reads the ingestion queue's depth, nothing else (no receive, delete or send).
    dataIngestionQueue.grant(notifierLambda, 'sqs:GetQueueAttributes');
    aiProcessingQueue.grantConsumeMessages(aiProcessorLambda);
    // AD-52 Rule 5: the resume pass at the start of each 5-minute tick re-enqueues posts whose failed extraction has a
    // retry due (through enqueuePostForProcessing), so the AI Lambda also sends to its own input queue.
    aiProcessingQueue.grantSendMessages(aiProcessorLambda);
    dataIngestionQueue.grantConsumeMessages(ingestorLambda);
    // Scraper needs to enqueue onto ScrapingQueue (self-enqueue) & API needs to enqueue for on-demand scrape
    scrapingQueue.grantSendMessages(scraperLambda);
    scrapingQueue.grantSendMessages(apiLambda);

    // API needs to enqueue onto AIProcessingQueue when a user selects posts for extraction.
    // Added 2026-08-30 as a prod incident fix: AI_PROCESSING_QUEUE_URL was wired into
    // apiLambda's environment (Story 5.1a) without this matching grant, so every
    // selectPostsForExtraction call failed with SQS AccessDenied (confirmed via CloudWatch).
    // Do not remove without confirming a replacement grant exists.
    aiProcessingQueue.grantSendMessages(apiLambda);

    // Story 4.2b -- manual "AI-Assisted Correction" extraction: the API Lambda async-invokes the AI
    // Lambda directly (InvocationType 'Event') instead of enqueueing on AIProcessingQueue, because
    // prod's AI Lambda only drains that queue every 5 minutes (poll-and-drain), far too slow for a
    // user waiting on a spinner. A scoped exception to the three-queue rule: this job writes no
    // posts/events rows and is not pipeline work. The function name is attached with
    // addEnvironment (not the construct props) so apiLambda's definition order is unaffected.
    aiProcessorLambda.grantInvoke(apiLambda);
    apiLambda.addEnvironment('AI_PROCESSOR_FUNCTION_NAME', aiProcessorLambda.functionName);
    // No automatic retry: processManualExtractionJob claims the job row atomically, and a retry
    // after a mid-run failure would otherwise spend a second Gemini key call for the same job.
    aiProcessorLambda.configureAsyncInvoke({ retryAttempts: 0 });

    // Story 10.1a (AD-53) -- the background-job engine. Every start and hand-off is an async invoke of a host Lambda that
    // carries only `{ jobId }`; the receiving Lambda reloads the job row (AD-41 Rule 2). Names are attached with
    // addEnvironment so no Lambda's construct props change. No new Lambda, queue or secret.
    //  * API -> Scraper: startJob for a job type hosted on the Scraper. (The API's invoke of the AI-processor for a type
    //    hosted there is the Story 4.2b grant above; no further grant is needed.)
    //  * Scraper -> AI-processor: the cross-Lambda phase hand-off of a scrape-then-extract job. No reverse grant: no known
    //    job type needs AI-processor -> Scraper, so the first story that does adds it.
    scraperLambda.grantInvoke(apiLambda);
    apiLambda.addEnvironment('SCRAPER_FUNCTION_NAME', scraperLambda.functionName);
    aiProcessorLambda.grantInvoke(scraperLambda);
    scraperLambda.addEnvironment('AI_PROCESSOR_FUNCTION_NAME', aiProcessorLambda.functionName);
    // Both worker Lambdas run `job-engine-run`, so both need the run budget and the claim TTL (the API Lambda only starts
    // jobs and reads neither).
    for (const worker of [scraperLambda, aiProcessorLambda]) {
      worker.addEnvironment('JOB_ATTEMPT_DEADLINE_MS', process.env.JOB_ATTEMPT_DEADLINE_MS || '150000');
      worker.addEnvironment('JOB_WORKER_CLAIM_TTL_MINUTES', process.env.JOB_WORKER_CLAIM_TTL_MINUTES || '5');
    }
    // Story 10.3 -- a worker that ends a run (or the sweep) promotes the owner's queued jobs and so must be able to start a
    // job hosted on ITSELF. A Ref to its own name or ARN in its own environment or role policy would be a cycle, so: the
    // name comes at runtime from AWS_LAMBDA_FUNCTION_NAME (JOB_HOST_SELF says which host this Lambda is), and the permission
    // is a resource policy on the function (a separate AWS::Lambda::Permission, which depends on the function, not the
    // reverse). The AI-processor has no name for the Scraper (the two names would reference each other), so it cannot start
    // a Scraper-hosted job: the promotion puts that job back in the queue and the 5-minute sweep, which runs on the Scraper,
    // starts it.
    scraperLambda.addEnvironment('JOB_HOST_SELF', 'scraper');
    // Story 10.13 -- the announcer step of the 5-minute sweep (Scraper Lambda only). One notice per owner per window; a just-ended job waits
    // the grace so a watching owner can acknowledge it; a job older than the max age is marked handled with no notice.
    scraperLambda.addEnvironment('JOB_NOTIFY_WINDOW_MINUTES', process.env.JOB_NOTIFY_WINDOW_MINUTES || '10');
    scraperLambda.addEnvironment('JOB_NOTIFY_GRACE_SECONDS', process.env.JOB_NOTIFY_GRACE_SECONDS || '45');
    scraperLambda.addEnvironment('JOB_NOTIFY_MAX_AGE_MINUTES', process.env.JOB_NOTIFY_MAX_AGE_MINUTES || '60');
    aiProcessorLambda.addEnvironment('JOB_HOST_SELF', 'ai-processor');
    scraperLambda.addPermission('SelfInvoke', {
      principal: new iam.ArnPrincipal(scraperLambda.role!.roleArn),
      action: 'lambda:InvokeFunction',
    });
    aiProcessorLambda.addPermission('SelfInvoke', {
      principal: new iam.ArnPrincipal(aiProcessorLambda.role!.roleArn),
      action: 'lambda:InvokeFunction',
    });

    // Story 10.3 -- admission and the subscription cap. Admission runs in the API Lambda (startJob, subscribeToAccount),
    // promotion runs in both workers (at the end of a run) and in the sweep (Scraper), so all three carry the same four
    // settings and the same defaults as env.ts.
    for (const fn of [apiLambda, scraperLambda, aiProcessorLambda]) {
      fn.addEnvironment('MAX_CONCURRENT_JOBS_PER_USER', process.env.MAX_CONCURRENT_JOBS_PER_USER || '3');
      fn.addEnvironment('MAX_QUEUED_JOBS_PER_USER', process.env.MAX_QUEUED_JOBS_PER_USER || '10');
      fn.addEnvironment('JOB_QUEUE_MAX_WAIT_MINUTES', process.env.JOB_QUEUE_MAX_WAIT_MINUTES || '30');
      fn.addEnvironment('MAX_SUBSCRIBED_ACCOUNTS_FREE_USER', process.env.MAX_SUBSCRIBED_ACCOUNTS_FREE_USER || '5');
    }
    // Story 10.4 (FR123) -- how long a finished job stays listed. Only the API Lambda reads jobs for a client, and the rule is hide-only
    // (nothing is deleted; a physical delete is a follow-up for the owner), so no worker carries it.
    apiLambda.addEnvironment('JOBS_HISTORY_RETENTION_DAYS', process.env.JOBS_HISTORY_RETENTION_DAYS || '30');
    // Story 16.6 (AD-73 rule 7, contracts 7.2): the Scout filter cap for a user who is not a moderator, default 3. API Lambda ONLY (it alone creates and
    // restores filters); the web never holds the number, it reads `limit`. The owner changes it with the repository variable and a redeploy.
    apiLambda.addEnvironment('MAX_SCOUT_FILTERS_FREE_USER', process.env.MAX_SCOUT_FILTERS_FREE_USER || '3');

    // Scraper needs to enqueue onto AIProcessingQueue too (Story 3.6z, automatic extraction
    // on scrape) -- same prod-incident lesson as above: a queue-URL env var with no matching
    // grant fails every call with SQS AccessDenied, confirmed only via CloudWatch.
    aiProcessingQueue.grantSendMessages(scraperLambda);

    // AI Processor needs to enqueue onto DataIngestionQueue
    dataIngestionQueue.grantSendMessages(aiProcessorLambda);

    // KMS Encrypt/Decrypt grants only to API Lambda and AI Processor Lambda
    kmsKey.grantEncryptDecrypt(apiLambda);
    kmsKey.grantEncryptDecrypt(aiProcessorLambda);
    kmsKey.grantEncryptDecrypt(scraperLambda);

    // Post Media Bucket: write + delete, scoped exclusively to the AI-extraction Lambda (Story
    // 0.33, Architecture Spine AD-12 Rule 1; delete grant added by Story 3.6q/AD-28 Rule 9 for
    // best-effort cleanup of superseded content-versioned keys). No other Lambda receives any
    // grant on this bucket — the only read path is CloudFront's OAC-backed origin access
    // (auto-wired by S3BucketOrigin.withOriginAccessControl above). The AI-extraction Lambda
    // also receives a CloudFront invalidation grant on the distribution (Story 3.6q) so it can
    // invalidate a superseded key's cached edge responses after deleting the S3 object.
    postMediaBucket.grantPut(aiProcessorLambda);
    postMediaBucket.grantDelete(aiProcessorLambda);
    postMediaDistribution.grantCreateInvalidation(aiProcessorLambda);

    // SES Send Email Identity Grant
    grantSesSend(apiLambda);
    grantSesSend(notifierLambda);
    grantSesSend(scraperLambda);
    grantSesSend(ingestorLambda);

    // Secrets Manager Grants
    dbUrlSecret.grantRead(apiLambda);
    dbUrlSecret.grantRead(scraperLambda);
    dbUrlSecret.grantRead(aiProcessorLambda);
    dbUrlSecret.grantRead(ingestorLambda);
    dbUrlSecret.grantRead(notifierLambda);

    geoapifyApiKeySecret.grantRead(apiLambda);
    geoapifyApiKeySecret.grantRead(aiProcessorLambda);
    geoapifyApiKeySecret.grantRead(scraperLambda);

    systemGeminiApiKeySecret.grantRead(scraperLambda);

    firebasePrivateKeySecret.grantRead(apiLambda);
    // BUG-073: notifyNewEvent runs in the Ingestor, not in the Api Lambda.
    firebasePrivateKeySecret.grantRead(ingestorLambda);
    // Story 10.13: the job-finished push is sent from the Scraper Lambda's 5-minute sweep (same pattern as the Ingestor's BUG-073 line).
    firebasePrivateKeySecret.grantRead(scraperLambda);

    apifyApiTokenSecret.grantRead(apiLambda);
    apifyApiTokenSecret.grantRead(scraperLambda);

    brightdataApiTokenSecret.grantRead(apiLambda);
    brightdataApiTokenSecret.grantRead(scraperLambda);

    brightdataWebhookSecretSecret.grantRead(apiLambda);

    linkIdHmacSecret.grantRead(apiLambda);
    graphqlProxySecret.grantRead(apiLambda);
    clientIpHmacSecret.grantRead(apiLambda);

    // 6. API Gateway Configuration
    const api = new apigateway.RestApi(this, `ApiGateway-${stageName}`, {
      restApiName: `festgrid-api-${stageName}`,
      description: 'API Gateway for FestGrid (FestDaily) backend resolvers',
      defaultCorsPreflightOptions: {
        allowOrigins: apigateway.Cors.ALL_ORIGINS,
        allowMethods: apigateway.Cors.ALL_METHODS,
      },
    });

    const graphqlIntegration = new apigateway.LambdaIntegration(apiLambda, {
      proxy: true,
    });

    // ANY on proxy resource {proxy+}
    const proxyResource = api.root.addResource('{proxy+}');
    proxyResource.addMethod('ANY', graphqlIntegration);

    // ANY on root
    api.root.addMethod('ANY', graphqlIntegration);

    // Usage Plan with Throttling
    const usagePlan = api.addUsagePlan(`UsagePlan-${stageName}`, {
      name: `festgrid-usage-plan-${stageName}`,
      throttle: {
        rateLimit: 50,
        burstLimit: 100,
      },
    });

    usagePlan.addApiStage({
      stage: api.deploymentStage,
    });

    // Webhook Lambdas
    const webhookLambda = new nodejs.NodejsFunction(this, `Webhook-${stageName}`, {
      entry: path.resolve(projectRoot, 'apps/backend/src/lambdas/webhook.ts'),
      handler: 'handler',
      ...sharedLambdaProps,
      environment: {
        STAGE: stageName,
        BACKEND_PORT: '4000',
        DATABASE_URL: dbUrlSecret.secretValue.unsafeUnwrap(),
        // Story 3.6z follow-up -- this webhook auto-enqueues newly persisted posts onto
        // AIProcessingQueue (processBrightDataResult/processApifyAsyncResult), same as
        // scraperLambda. See the matching aiProcessingQueue.grantSendMessages below -- a
        // queue-URL env var with no matching grant fails every call with SQS AccessDenied.
        AI_PROCESSING_QUEUE_URL: aiProcessingQueue.queueUrl,
        AI_PROCESSING_INLINE_FALLBACK_ENABLED: 'false',
        POST_EXTRACTION_CLAIM_TTL_MINUTES: process.env.POST_EXTRACTION_CLAIM_TTL_MINUTES || '30',
        // BUG-074 -- a snapshot delivered with no records is classified against Bright Data's
        // progress endpoint (needs the API token), and a vendor failure hands the profile to the
        // scraping queue (needs its URL and send permission, below). Without both, the lookup
        // throws, is read as inconclusive, and an outage is stored as a success exactly as before.
        BRIGHTDATA_API_TOKEN: brightdataApiTokenSecret.secretValue.unsafeUnwrap(),
        SCRAPING_QUEUE_URL: scrapingQueue.queueUrl,
        ...mailEnv,
        ...usageCycleEnv,
        SECRETS_SYNCED_AT: secretsSyncedAt,
      },
    });

    dbUrlSecret.grantRead(webhookLambda);
    aiProcessingQueue.grantSendMessages(webhookLambda);
    brightdataApiTokenSecret.grantRead(webhookLambda);
    scrapingQueue.grantSendMessages(webhookLambda);
    grantSesSend(webhookLambda);

    const apifyWebhookLambda = new nodejs.NodejsFunction(this, `ApifyWebhook-${stageName}`, {
      entry: path.resolve(projectRoot, 'apps/backend/src/lambdas/apify-webhook.ts'),
      handler: 'handler',
      ...sharedLambdaProps,
      environment: {
        STAGE: stageName,
        BACKEND_PORT: '4000',
        DATABASE_URL: dbUrlSecret.secretValue.unsafeUnwrap(),
        APIFY_API_TOKEN: apifyApiTokenSecret.secretValue.unsafeUnwrap(),
        // Story 3.6z follow-up -- this webhook auto-enqueues newly persisted posts onto
        // AIProcessingQueue (processBrightDataResult/processApifyAsyncResult), same as
        // scraperLambda. See the matching aiProcessingQueue.grantSendMessages below -- a
        // queue-URL env var with no matching grant fails every call with SQS AccessDenied.
        AI_PROCESSING_QUEUE_URL: aiProcessingQueue.queueUrl,
        AI_PROCESSING_INLINE_FALLBACK_ENABLED: 'false',
        POST_EXTRACTION_CLAIM_TTL_MINUTES: process.env.POST_EXTRACTION_CLAIM_TTL_MINUTES || '30',
        ...mailEnv,
        ...usageCycleEnv,
        SECRETS_SYNCED_AT: secretsSyncedAt,
      },
    });

    dbUrlSecret.grantRead(apifyWebhookLambda);
    aiProcessingQueue.grantSendMessages(apifyWebhookLambda);
    apifyApiTokenSecret.grantRead(apifyWebhookLambda);
    grantSesSend(apifyWebhookLambda);

    // Create webhooks resource and add webhook endpoints
    const webhooksResource = api.root.addResource('webhooks');
    webhooksResource.addResource('apify').addMethod('POST', new apigateway.LambdaIntegration(apifyWebhookLambda));
    webhooksResource.addResource('brightdata').addMethod('POST', new apigateway.LambdaIntegration(webhookLambda));

    // Wire webhook URLs to apiLambda and scraperLambda (construct URL to avoid circular deps)
    const webhookBaseUrl = cdk.Fn.sub(
      'https://${ApiId}.execute-api.${AWS::Region}.amazonaws.com/' + stageName,
      { ApiId: api.restApiId }
    );
    apiLambda.addEnvironment('APIFY_WEBHOOK_BASE_URL', webhookBaseUrl + '/webhooks/apify');
    scraperLambda.addEnvironment('APIFY_WEBHOOK_BASE_URL', webhookBaseUrl + '/webhooks/apify');
    apiLambda.addEnvironment('BRIGHTDATA_WEBHOOK_BASE_URL', webhookBaseUrl + '/webhooks/brightdata');
    scraperLambda.addEnvironment('BRIGHTDATA_WEBHOOK_BASE_URL', webhookBaseUrl + '/webhooks/brightdata');

    // Output API Gateway URL
    new cdk.CfnOutput(this, `apiGatewayUrl`, {
      value: api.url,
      description: 'The API Gateway invoke URL',
      exportName: `festgrid-api-url-${stageName}`,
    });

    // Output Ops Backfill Bucket name (referenced by the "Backfill Scraper Audit Trail"
    // GitHub Actions workflow, .github/workflows/ci.yml, to upload/fetch backfill input JSON).
    new cdk.CfnOutput(this, `opsBackfillBucketName`, {
      value: opsBackfillBucket.bucketName,
      description: 'S3 bucket for staging one-off ops/backfill input files',
      exportName: `festgrid-ops-backfill-bucket-${stageName}`,
    });

    // Output DB Backup Bucket name (referenced by the "Production DB Backup" GitHub Actions workflow,
    // .github/workflows/prod-db-backup.yml, to resolve where the nightly pg_dump is uploaded).
    new cdk.CfnOutput(this, `dbBackupBucketName`, {
      value: dbBackupBucket.bucketName,
      description: 'S3 bucket for the nightly production database pg_dump backups',
      exportName: `festgrid-db-backup-bucket-${stageName}`,
    });

    // Outputs for the post-media bucket/CDN/distribution (Story 3.6q), so the
    // "Backfill Post Media Keys" GitHub Actions workflow can resolve them without
    // hardcoding stage-specific values.
    new cdk.CfnOutput(this, `postMediaBucketNameOutput`, {
      value: postMediaBucket.bucketName,
      description: 'S3 bucket for durable post-media hosting (re-hosted images/thumbnails)',
      exportName: `festgrid-post-media-bucket-${stageName}`,
    });
    new cdk.CfnOutput(this, `postMediaCdnDomainOutput`, {
      value: postMediaDistribution.distributionDomainName,
      description: 'CloudFront domain serving durable post-media',
      exportName: `festgrid-post-media-cdn-domain-${stageName}`,
    });
    new cdk.CfnOutput(this, `postMediaDistributionIdOutput`, {
      value: postMediaDistribution.distributionId,
      description: 'CloudFront distribution ID for durable post-media (needed for invalidations)',
      exportName: `festgrid-post-media-distribution-id-${stageName}`,
    });

    // Schedule Stale Job Sweep (hourly) - targets scraper Lambda with jobType payload
    const staleJobSweepRule = new events.Rule(this, `ScraperStaleJobSweepRule-${stageName}`, {
      schedule: events.Schedule.rate(cdk.Duration.hours(1)),
    });
    staleJobSweepRule.addTarget(new targets.LambdaFunction(scraperLambda, {
      event: events.RuleTargetInput.fromObject({ jobType: 'stale-job-sweep' }),
    }));

    // Story 10.1a (AD-53) -- the job engine's sweep, every 5 minutes in every stage. Database only (it makes no vendor or
    // AWS call), which is why it is a separate rule from the hourly vendor sweep above: that one also makes Bright Data and
    // Apify progress calls and must not run more often. It ends admitted jobs past their deadline and enforces
    // manual-extraction caption/preview retention.
    const jobEngineSweepRule = new events.Rule(this, `ScraperJobEngineSweepRule-${stageName}`, {
      schedule: events.Schedule.rate(cdk.Duration.minutes(5)),
    });
    jobEngineSweepRule.addTarget(new targets.LambdaFunction(scraperLambda, {
      event: events.RuleTargetInput.fromObject({ jobType: 'job-engine-sweep' }),
    }));

    // IDEA-096: the alert path that does not depend on SES (BUG-073). The Lambdas write CloudWatch
    // Embedded Metric Format lines (apps/backend/src/lib/metrics/emit-metric.ts, same namespace and metric
    // names), CloudWatch turns them into metrics, and these alarms publish to an SNS topic. An SNS e-mail
    // subscription needs the recipient to click its confirmation link, not an SES identity, so it works
    // while SES is still in the sandbox. Prod only: the other stages have no scheduled scraping to watch.
    if (stageName === 'prod') {
      const opsAlertsTopic = new sns.Topic(this, `OpsAlertsTopic-${stageName}`, {
        displayName: 'FestGrid operations alerts',
      });
      // Optional, like SYSTEM_ERROR_ALERT_EMAIL: without it the topic and alarms still exist and the alarm
      // state is visible in the CloudWatch console, it just reaches nobody.
      if (process.env.OPS_ALERT_EMAIL) {
        opsAlertsTopic.addSubscription(new snsSubscriptions.EmailSubscription(process.env.OPS_ALERT_EMAIL));
      }
      const notifyOps = new cloudwatchActions.SnsAction(opsAlertsTopic);

      const opsMetric = (metricName: string, period: cdk.Duration) =>
        new cloudwatch.Metric({
          namespace: 'FestGrid/Backend',
          metricName,
          statistic: 'Sum',
          period,
        });

      // The daily batch logs the transition once, so one datapoint is the whole story: any value at all is
      // the alarm. The provider is a field of the log line, found with Logs Insights.
      const providerDegradedAlarm = new cloudwatch.Alarm(this, `ProviderDegradedAlarm-${stageName}`, {
        alarmName: `festgrid-${stageName}-scraper-provider-degraded`,
        alarmDescription:
          'A scraper provider (Bright Data or Apify) turned degraded: its recent runs mostly failed or returned no posts, so the batch is sending its profiles to the other provider. Find which in the Scraper Lambda log, "[Provider failover]". Check the other provider\'s plan and budget.',
        metric: opsMetric('ProviderDegraded', cdk.Duration.hours(1)),
        threshold: 1,
        evaluationPeriods: 1,
        comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
        treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
      });
      providerDegradedAlarm.addAlarmAction(notifyOps);

      // The good news, as an alarm only because that is the one thing CloudWatch can send to SNS.
      const providerRecoveredAlarm = new cloudwatch.Alarm(this, `ProviderRecoveredAlarm-${stageName}`, {
        alarmName: `festgrid-${stageName}-scraper-provider-recovered`,
        alarmDescription:
          'Good news, no action needed: a scraper provider that was degraded returned a good result and is back in the chain.',
        metric: opsMetric('ProviderRecovered', cdk.Duration.hours(1)),
        threshold: 1,
        evaluationPeriods: 1,
        comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
        treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
      });
      providerRecoveredAlarm.addAlarmAction(notifyOps);

      // Vendor-agnostic: whichever provider is in use, new posts must keep being saved. A missing metric
      // is a day with nothing saved, so it breaches. Catches the failures the provider health rule cannot
      // see (both providers empty, a webhook or the ingestion path down, a token expired).
      const noPostsSavedAlarm = new cloudwatch.Alarm(this, `NoPostsSavedAlarm-${stageName}`, {
        alarmName: `festgrid-${stageName}-no-new-posts-saved-24h`,
        alarmDescription:
          'No new post was saved in the last 24 hours. Check the scraper provider alarms, scraper_actor_runs (status and item_count) and the Webhook and ApifyWebhook Lambda logs. A quiet day with genuinely nothing new also trips it.',
        metric: opsMetric('PostsSaved', cdk.Duration.hours(24)),
        threshold: 1,
        evaluationPeriods: 1,
        comparisonOperator: cloudwatch.ComparisonOperator.LESS_THAN_THRESHOLD,
        treatMissingData: cloudwatch.TreatMissingData.BREACHING,
      });
      noPostsSavedAlarm.addAlarmAction(notifyOps);
      noPostsSavedAlarm.addOkAction(notifyOps);

      // Story 15.11 (AD-67 rule 5): the last tick of the daily discovery rebuild emits this metric when the anonymous row was still due
      // (or, from Story 15.12, users were left). Quiet days emit nothing, so missing data is fine.
      const discoveryDailyRunIncompleteAlarm = new cloudwatch.Alarm(this, `DiscoveryDailyRunIncompleteAlarm-${stageName}`, {
        alarmName: `festgrid-${stageName}-discovery-daily-run-incomplete`,
        alarmDescription:
          'The last tick of the daily discovery rebuild (05:55 UTC) ended with work left: the anonymous list was not rebuilt today (or users were left). Find the discovery_rebuild_tick and discovery_rebuild_tick_failed lines in the Notifier Lambda log.',
        metric: opsMetric('DiscoveryDailyRunIncomplete', cdk.Duration.hours(1)),
        threshold: 1,
        evaluationPeriods: 1,
        comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
        treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
      });
      discoveryDailyRunIncompleteAlarm.addAlarmAction(notifyOps);

      // A message in the ingestion dead-letter queue is an extracted event that was not saved, and the queue keeps it for at most one
      // day from its first enqueue. Redrive steps: docs/infrastructure/11-ingestion-dlq-redrive.md.
      const ingestionDlqAlarm = new cloudwatch.Alarm(this, `DataIngestionDlqAlarm-${stageName}`, {
        alarmName: `festgrid-${stageName}-data-ingestion-dlq-not-empty`,
        alarmDescription:
          'Messages are in the data-ingestion dead-letter queue: extracted events that were not saved. They are deleted at most 1 day after they were first enqueued. Follow docs/infrastructure/11-ingestion-dlq-redrive.md now.',
        metric: dataIngestionDlq.metricApproximateNumberOfMessagesVisible({ period: cdk.Duration.minutes(5), statistic: 'Maximum' }),
        threshold: 1,
        evaluationPeriods: 1,
        comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
        treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
      });
      ingestionDlqAlarm.addAlarmAction(notifyOps);
    }
  }
}
