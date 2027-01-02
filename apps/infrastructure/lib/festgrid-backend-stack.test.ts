import { test } from 'node:test';
import assert from 'node:assert';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import * as cdk from 'aws-cdk-lib';
import { Template, Match } from 'aws-cdk-lib/assertions';
import { FestgridBackendStack } from './festgrid-backend-stack.js';

test('FestgridBackendStack provisions correct resources', () => {
  const app = new cdk.App();
  const stack = new FestgridBackendStack(app, 'TestStack', {
    stageName: 'dev',
  });

  const template = Template.fromStack(stack);

  // 1. Assert exactly 8 Lambda functions are created (API, Scraper, AIProcessor, Ingestor,
  // Webhook, ApifyWebhook, Notifier, plus CDK's own internal `Custom::S3AutoDeleteObjects`
  // singleton Lambda — an automatic side effect of the post-media bucket's
  // `autoDeleteObjects: true` in non-prod stages (Story 0.33), not an application Lambda).
  template.resourceCountIs('AWS::Lambda::Function', 8);

  // 2. Assert exactly 6 SQS queues exist (3 main + 3 DLQs)
  template.resourceCountIs('AWS::SQS::Queue', 6);

  // 2b. Story 12.8 (AC 6): the data-ingestion DLQ keeps a failed message (which may carry a registration phone number) for 1 day, not the
  // SQS default of 4; the other queues keep the default (no MessageRetentionPeriod set).
  template.hasResourceProperties('AWS::SQS::Queue', {
    QueueName: 'festgrid-data-ingestion-queue-dlq-dev',
    MessageRetentionPeriod: 86400,
  });
  const queues = template.findResources('AWS::SQS::Queue');
  const withRetention = Object.values(queues).filter((q) => (q as { Properties: Record<string, unknown> }).Properties.MessageRetentionPeriod !== undefined);
  assert.strictEqual(withRetention.length, 1, 'only the data-ingestion DLQ sets a retention period');

  // 3. Assert exactly 1 KMS Key exists with key rotation enabled
  template.resourceCountIs('AWS::KMS::Key', 1);
  template.hasResourceProperties('AWS::KMS::Key', {
    EnableKeyRotation: true,
  });

  // 4. Assert exactly 1 API Gateway REST API exists
  template.resourceCountIs('AWS::ApiGateway::RestApi', 1);

  // 5. Assert the EventBridge scheduled rules exist with the correct rates
  // (daily scraper seed run + hourly stale-job sweep + daily notifier sweep + the 5-minute job-engine sweep, Story 10.1a)
  template.resourceCountIs('AWS::Events::Rule', 4);
  template.hasResourceProperties('AWS::Events::Rule', {
    ScheduleExpression: 'rate(1 day)',
  });
  template.hasResourceProperties('AWS::Events::Rule', {
    ScheduleExpression: 'rate(1 hour)',
  });
  // Story 15.11 (AD-67 rule 1): the scraper's daily rule is a fixed 03:15 UTC cron in every stage and targets the Scraper; the Notifier keeps rate(1 day).
  template.hasResourceProperties('AWS::Events::Rule', {
    ScheduleExpression: 'cron(15 3 * * ? *)',
    Targets: Match.arrayWith([
      Match.objectLike({ Arn: { 'Fn::GetAtt': Match.arrayWith([Match.stringLikeRegexp('^ScraperLambda')]) } }),
    ]),
  });
  assert.strictEqual(
    Object.values(template.findResources('AWS::Events::Rule')).filter((r) => (r.Properties as Record<string, unknown>).ScheduleExpression === 'rate(1 day)').length,
    1,
    'exactly one rate(1 day) rule remains (the Notifier daily sweep)'
  );

  // 5b. Assert one of the rate(1 day) rules targets the NotifierLambda specifically
  template.hasResourceProperties('AWS::Events::Rule', {
    ScheduleExpression: 'rate(1 day)',
    Targets: Match.arrayWith([
      Match.objectLike({
        Arn: {
          'Fn::GetAtt': Match.arrayWith([Match.stringLikeRegexp('^NotifierLambda')]),
        },
      }),
    ]),
  });

  // 6. Assert Key Policy exists
  template.hasResource('AWS::KMS::Key', {});

  // 7. Assert exactly 10 Secrets exist in Secrets Manager (the seven populated by hand, plus the three CDK-generated ones: the link-id key of Story 12.4 and the proxy secret and client-IP hash key of Story 0.57)
  template.resourceCountIs('AWS::SecretsManager::Secret', 10);

  // 8. Assert exactly 1 SES Email Identity exists
  template.resourceCountIs('AWS::SES::EmailIdentity', 1);

  // 9. Assert L_API Lambda environment variables are present and secure
  template.hasResourceProperties('AWS::Lambda::Function', {
    Environment: {
      Variables: Match.objectLike({
        STAGE: 'dev',
        BACKEND_PORT: '4000',
        SUPABASE_URL: Match.anyValue(),
        DATABASE_URL: Match.anyValue(),
        GEOAPIFY_API_KEY: Match.anyValue(),
        SYSTEM_GEMINI_API_KEY: Match.anyValue(),
        FIREBASE_PROJECT_ID: Match.anyValue(),
        FIREBASE_CLIENT_EMAIL: Match.anyValue(),
        FIREBASE_PRIVATE_KEY: Match.anyValue(),
        SES_FROM_EMAIL_ADDRESS: Match.anyValue(),
        BYOK_KMS_KEY_ID: Match.anyValue(),
        APIFY_API_TOKEN: Match.anyValue(),
        BRIGHTDATA_API_TOKEN: Match.anyValue(),
        BRIGHTDATA_WEBHOOK_SECRET: Match.anyValue(),
      }),
    },
  });

  // 9b. Assert L_Notifier Lambda environment variables are present (full AC5 var set).
  // Combined with Timeout: 300 to disambiguate from L_API (Timeout 28) and the other
  // batch Lambdas (Scraper/AIProcessor/Ingestor), which don't carry SES_FROM_EMAIL_ADDRESS/
  // WEB_APP_BASE_URL/QUEUE_NOTIFICATION_* in their environment.
  template.hasResourceProperties('AWS::Lambda::Function', {
    Timeout: 300,
    Environment: {
      Variables: Match.objectLike({
        STAGE: 'dev',
        BACKEND_PORT: '4000',
        DATABASE_URL: Match.anyValue(),
        SES_FROM_EMAIL_ADDRESS: Match.anyValue(),
        WEB_APP_BASE_URL: Match.anyValue(),
        QUEUE_NOTIFICATION_THRESHOLD_DAYS: Match.anyValue(),
        QUEUE_NOTIFICATION_THRESHOLD_COUNT: Match.anyValue(),
        QUEUE_NOTIFICATION_COOLDOWN_DAYS: Match.anyValue(),
      }),
    },
  });

  // 9c. Assert L_Scrape Lambda environment variables are present (Timeout: 300 to disambiguate from L_API and others)
  template.hasResourceProperties('AWS::Lambda::Function', {
    Timeout: 300,
    Environment: {
      Variables: Match.objectLike({
        STAGE: 'dev',
        BACKEND_PORT: '4000',
        DATABASE_URL: Match.anyValue(),
        SCRAPING_QUEUE_URL: Match.anyValue(),
        APIFY_API_TOKEN: Match.anyValue(),
        BRIGHTDATA_API_TOKEN: Match.anyValue(),
        BRIGHTDATA_DATASET_ID: Match.anyValue(),
        BYOK_KMS_KEY_ID: Match.anyValue(),
        GEOAPIFY_API_KEY: Match.anyValue(),
        SYSTEM_GEMINI_API_KEY: Match.anyValue(),
        SES_FROM_EMAIL_ADDRESS: Match.anyValue(),
        WEB_APP_BASE_URL: Match.anyValue(),
        SCRAPE_SKIP_RECENT_HOURS: '12',
      }),
    },
  });

  // 10. Assert SES send email grant is present in the Lambda execution role policy
  template.hasResourceProperties('AWS::IAM::Policy', {
    PolicyDocument: {
      Statement: Match.arrayWith([
        Match.objectLike({
          Action: Match.arrayWith(['ses:SendEmail', 'ses:SendRawEmail']),
          Effect: 'Allow',
          Resource: Match.anyValue(),
        }),
      ]),
    },
  });

  // 11. Story 0.33 / Architecture Spine AD-12: exactly 3 private S3 buckets — post-media
  // (public-facing via CloudFront/OAC), the Ops Backfill staging bucket (2026-09-05
  // scraper-audit-trail incident, docs/infrastructure/incidents/2026-09-05-scraper-audit-trail-gap.md)
  // and the DB Backup bucket (nightly pg_dump, .github/workflows/prod-db-backup.yml) —
  // all with public access fully blocked.
  template.resourceCountIs('AWS::S3::Bucket', 3);
  template.hasResourceProperties('AWS::S3::Bucket', {
    PublicAccessBlockConfiguration: {
      BlockPublicAcls: true,
      BlockPublicPolicy: true,
      IgnorePublicAcls: true,
      RestrictPublicBuckets: true,
    },
  });

  // 11b. Ops Backfill Bucket specifically: private, SSE-S3 encrypted, and objects
  // auto-expire after 7 days so stale backfill inputs don't linger indefinitely.
  template.hasResourceProperties('AWS::S3::Bucket', {
    BucketEncryption: {
      ServerSideEncryptionConfiguration: Match.arrayWith([
        Match.objectLike({
          ServerSideEncryptionByDefault: Match.objectLike({ SSEAlgorithm: 'AES256' }),
        }),
      ]),
    },
    LifecycleConfiguration: {
      Rules: Match.arrayWith([
        Match.objectLike({
          Status: 'Enabled',
          ExpirationInDays: 7,
        }),
      ]),
    },
  });

  // 11c. DB Backup Bucket specifically: SSE-S3 encrypted, dumps kept for 30 days, and exposed to the
  // backup workflow through the dbBackupBucketName output.
  template.hasResourceProperties('AWS::S3::Bucket', {
    LifecycleConfiguration: {
      Rules: Match.arrayWith([
        Match.objectLike({
          Status: 'Enabled',
          ExpirationInDays: 30,
        }),
      ]),
    },
  });
  template.hasOutput('dbBackupBucketName', {});

  // 12. Exactly 1 CloudFront distribution and 1 Origin Access Control fronting the bucket.
  template.resourceCountIs('AWS::CloudFront::Distribution', 1);
  template.resourceCountIs('AWS::CloudFront::OriginAccessControl', 1);

  // 13. Assert an IAM policy statement grants s3:PutObject (the AI-extraction Lambda's scoped
  // write permission on the post-media bucket) — no read/list/delete action is asserted here,
  // since grantPut() only ever produces write-adjacent actions.
  template.hasResourceProperties('AWS::IAM::Policy', {
    PolicyDocument: {
      Statement: Match.arrayWith([
        Match.objectLike({
          Action: Match.arrayWith(['s3:PutObject']),
          Effect: 'Allow',
        }),
      ]),
    },
  });

  // 14. Assert L_AI (aiProcessorLambda) environment contains the two new post-media vars.
  // Combined with Timeout: 300 + DATA_INGESTION_QUEUE_URL (already unique to this Lambda's
  // environment) to disambiguate it from the other 300s batch Lambdas (Scraper/Ingestor), which
  // don't carry DATA_INGESTION_QUEUE_URL/POST_MEDIA_* vars.
  template.hasResourceProperties('AWS::Lambda::Function', {
    Timeout: 300,
    Environment: {
      Variables: Match.objectLike({
        DATA_INGESTION_QUEUE_URL: Match.anyValue(),
        POST_MEDIA_BUCKET_NAME: Match.anyValue(),
        POST_MEDIA_CDN_DOMAIN: Match.anyValue(),
        POST_MEDIA_DISTRIBUTION_ID: Match.anyValue(),
      }),
    },
  });

  // 15. Story 0.40 / FIND-034: dev stack with no context -- all 3 target Lambdas' ESM
  // (scraper/aiProcessor/ingestor queues) exist but disabled by default (AC1).
  template.resourceCountIs('AWS::Lambda::EventSourceMapping', 3);
  template.allResourcesProperties('AWS::Lambda::EventSourceMapping', {
    Enabled: false,
  });

  // 16. Story 3.6q / AD-28 Rule 9: PostMediaCacheHeadersPolicy's Cache-Control value is 7-day
  // immutable (not the old 1-year value) now that re-hosted media keys are content-versioned.
  template.hasResourceProperties('AWS::CloudFront::ResponseHeadersPolicy', {
    ResponseHeadersPolicyConfig: Match.objectLike({
      CustomHeadersConfig: {
        Items: Match.arrayWith([
          Match.objectLike({
            Header: 'Cache-Control',
            Override: true,
            Value: 'public, max-age=604800, immutable',
          }),
        ]),
      },
    }),
  });

  // 17. Story 3.6q / AD-28 Rule 9: aiProcessorLambda's IAM role holds a cloudfront:CreateInvalidation
  // grant (via postMediaDistribution.grantCreateInvalidation), needed to invalidate a superseded
  // content-versioned key's cached edge responses after deleting the underlying S3 object.
  template.hasResourceProperties('AWS::IAM::Policy', {
    PolicyDocument: {
      Statement: Match.arrayWith([
        Match.objectLike({
          Action: 'cloudfront:CreateInvalidation',
          Effect: 'Allow',
        }),
      ]),
    },
  });

  // 18. Story 3.6q / AD-28 Rule 9: aiProcessorLambda's IAM role also holds s3:DeleteObject* on the
  // post-media bucket (via postMediaBucket.grantDelete, which synthesizes as a single-string
  // "s3:DeleteObject*" Action, not an array — confirmed against this file's real synthesized
  // output before asserting), alongside the existing s3:PutObject grant (test 13 above) — both
  // needed for the best-effort cleanup of a superseded key.
  template.hasResourceProperties('AWS::IAM::Policy', {
    PolicyDocument: {
      Statement: Match.arrayWith([
        Match.objectLike({
          Action: 's3:DeleteObject*',
          Effect: 'Allow',
        }),
      ]),
    },
  });
});

// FIND-017 Gap 3: generic env-var-to-grant walker — generalizes the old test 13b (previously:
// apiLambda must hold an sqs:SendMessage grant on AIProcessingQueue specifically, a regression
// test for a confirmed prod incident where AI_PROCESSING_QUEUE_URL was wired into apiLambda's
// environment with no matching grantSendMessages() call) to the whole class: for every
// synthesized Lambda's *_QUEUE_URL env var that is a direct `Ref` to a queue defined in this
// template, assert some IAM::Policy attached to that Lambda's role grants an sqs:* action
// scoped to that queue's ARN. Catches both a missing grant on an existing queue var (the
// original incident shape) and a wired-but-ungranted var on any future Lambda — and would have
// caught apiLambda's unused, ungranted DATA_INGESTION_QUEUE_URL (removed in this same diff) had
// it carried an actual code dependency instead of being dead.
//
// Kept as its own top-level test (not appended to the 289-line resource-provisioning test above)
// so a failure here can't silently mask/abort unrelated later assertions in that test.
//
// Scoped to queue env vars only: a secret's `secretValue.unsafeUnwrap()` synthesizes as a
// `{{resolve:secretsmanager:...}}` dynamic-reference *string*, not a `Ref`/`Fn::GetAtt` object,
// so it isn't mechanically walkable the same way — secrets stay covered only by their existing
// per-secret `grantRead` calls. Also scoped to direct in-template `Ref`s: an imported/cross-stack
// queue URL (a hardcoded string, or a `Fn::ImportValue`) is out of this walker's scope, same as
// it was out of scope for the test it replaces.
test('FestgridBackendStack: every Lambda queue-url env var has a matching SQS IAM grant (generalizes 13b / DW-088)', () => {
  const app = new cdk.App();
  const stack = new FestgridBackendStack(app, 'TestStackGrantWalker', {
    stageName: 'dev',
  });

  const template = Template.fromStack(stack);
  const resources = template.toJSON().Resources as Record<string, {
    Type: string;
    Properties?: Record<string, unknown>;
  }>;

  const queueLogicalIds = new Set(
    Object.entries(resources)
      .filter(([, r]) => r.Type === 'AWS::SQS::Queue')
      .map(([id]) => id)
  );

  const lambdaEntries = Object.entries(resources).filter(([, r]) => r.Type === 'AWS::Lambda::Function');
  assert.ok(lambdaEntries.length > 0, 'expected at least one AWS::Lambda::Function in the synthesized template');

  let checkedCount = 0;

  for (const [lambdaId, lambdaResource] of lambdaEntries) {
    const props = lambdaResource.Properties ?? {};
    const roleProp = props.Role as { 'Fn::GetAtt'?: [string, string] } | undefined;
    const roleLogicalId = roleProp?.['Fn::GetAtt']?.[0];
    const envVars = (props.Environment as { Variables?: Record<string, unknown> } | undefined)?.Variables ?? {};

    for (const [envKey, envVal] of Object.entries(envVars)) {
      if (!envKey.endsWith('_QUEUE_URL')) continue;
      const refLogicalId = (envVal as { Ref?: string } | undefined)?.Ref;
      // Only a direct Ref to a queue defined in this template is a walkable case
      // (e.g. a hardcoded/imported URL string is out of this walker's scope).
      if (!refLogicalId || !queueLogicalIds.has(refLogicalId)) continue;

      // A Lambda whose role isn't a direct in-template Fn::GetAtt (e.g. an imported role) can't
      // be walked either — fail loudly naming the real cause, rather than silently matching an
      // unrelated ungated policy statement via an undefined-to-undefined role comparison.
      assert.ok(
        roleLogicalId,
        `Lambda "${lambdaId}" has env var "${envKey}" referencing queue "${refLogicalId}", but its Role could not be resolved to an in-template Fn::GetAtt for grant walking`
      );

      checkedCount += 1;

      const matchingPolicy = Object.values(resources).find((r) => {
        if (r.Type !== 'AWS::IAM::Policy') return false;
        const policyProps = r.Properties ?? {};
        const roles = (policyProps.Roles as Array<{ Ref?: string }> | undefined) ?? [];
        const attachedToRole = roles.some((roleEntry) => roleEntry?.Ref === roleLogicalId);
        if (!attachedToRole) return false;

        const doc = policyProps.PolicyDocument as { Statement?: Array<Record<string, unknown>> } | undefined;
        const statements = doc?.Statement ?? [];
        return statements.some((stmt) => {
          const rawAction = stmt.Action;
          const actions = Array.isArray(rawAction) ? rawAction : [rawAction];
          const isSqsAction = actions.some((a) => typeof a === 'string' && a.startsWith('sqs:'));
          if (!isSqsAction || stmt.Effect !== 'Allow') return false;

          const rawResource = stmt.Resource;
          const resourceEntries = Array.isArray(rawResource) ? rawResource : [rawResource];
          return resourceEntries.some((res) => {
            const getAtt = (res as { 'Fn::GetAtt'?: [string, string] } | undefined)?.['Fn::GetAtt'];
            return getAtt?.[0] === refLogicalId;
          });
        });
      });

      assert.ok(
        matchingPolicy,
        `Lambda "${lambdaId}" has env var "${envKey}" referencing queue "${refLogicalId}" with no matching sqs:* IAM grant on its role`
      );
    }
  }

  // Guards against a future rename of the `_QUEUE_URL` suffix convention silently reducing this
  // walker to zero iterations (a vacuous pass that would still print green).
  assert.ok(checkedCount > 0, 'expected at least one *_QUEUE_URL env var to be walked across all Lambdas');
});

// BUG-074: the Bright Data webhook Lambda classifies a zero-record snapshot against Bright Data's
// progress endpoint and, for a vendor failure, hands the profile to the scraping queue. Both need
// config this Lambda did not have. Without it the progress lookup throws "BRIGHTDATA_API_TOKEN is not
// set", the classifier reads that as inconclusive, and an outage is stored as a success exactly as
// before -- the unit tests cannot see this, they set the token and queue URL themselves.
test('FestgridBackendStack: the Bright Data webhook Lambda can classify a result and re-queue a failed profile (BUG-074)', () => {
  const app = new cdk.App();
  const stack = new FestgridBackendStack(app, 'TestStackWebhookClassification', {
    stageName: 'dev',
  });

  const template = Template.fromStack(stack);
  const resources = template.toJSON().Resources as Record<string, {
    Type: string;
    Properties?: Record<string, unknown>;
  }>;

  const webhookEntry = Object.entries(resources).find(
    ([logicalId, r]) => r.Type === 'AWS::Lambda::Function' && logicalId.startsWith('Webhook')
  );
  assert.ok(webhookEntry, 'expected a "Webhook*" function in the synthesized template');
  const [, webhook] = webhookEntry!;
  const envVars = (webhook.Properties?.Environment as { Variables?: Record<string, unknown> } | undefined)?.Variables ?? {};

  // A secret's `secretValue.unsafeUnwrap()` synthesizes as a dynamic reference, a string or an
  // Fn::Join of one around the secret's logical id, so compare its serialized form.
  const tokenReference = JSON.stringify(envVars.BRIGHTDATA_API_TOKEN ?? '');
  assert.ok(
    tokenReference.includes('secretsmanager') && tokenReference.includes('BrightdataApiTokenSecret'),
    'the webhook Lambda needs BRIGHTDATA_API_TOKEN (the Bright Data token secret) to read the snapshot progress report'
  );

  const queueRef = (envVars.SCRAPING_QUEUE_URL as { Ref?: string } | undefined)?.Ref;
  assert.ok(queueRef && queueRef.startsWith('ScrapingQueue'), 'the webhook Lambda needs SCRAPING_QUEUE_URL (the ScrapingQueue) to re-queue a failed profile');

  const roleLogicalId = (webhook.Properties?.Role as { 'Fn::GetAtt'?: [string, string] } | undefined)?.['Fn::GetAtt']?.[0];
  assert.ok(roleLogicalId, 'the webhook Lambda role should be an in-template Fn::GetAtt');

  const grantsSendOnScrapingQueue = Object.values(resources).some((r) => {
    if (r.Type !== 'AWS::IAM::Policy') return false;
    const roles = (r.Properties?.Roles as Array<{ Ref?: string }> | undefined) ?? [];
    if (!roles.some((role) => role?.Ref === roleLogicalId)) return false;
    const statements = (r.Properties?.PolicyDocument as { Statement?: Array<Record<string, unknown>> } | undefined)?.Statement ?? [];
    return statements.some((stmt) => {
      const actions = Array.isArray(stmt.Action) ? stmt.Action : [stmt.Action];
      const resourcesOfStatement = Array.isArray(stmt.Resource) ? stmt.Resource : [stmt.Resource];
      return (
        stmt.Effect === 'Allow' &&
        actions.includes('sqs:SendMessage') &&
        resourcesOfStatement.some((res) => (res as { 'Fn::GetAtt'?: [string, string] })?.['Fn::GetAtt']?.[0] === queueRef)
      );
    });
  });
  assert.ok(grantsSendOnScrapingQueue, 'the webhook Lambda role needs sqs:SendMessage on the ScrapingQueue');

  const grantsReadOfBrightDataToken = Object.values(resources).some((r) => {
    if (r.Type !== 'AWS::IAM::Policy') return false;
    const roles = (r.Properties?.Roles as Array<{ Ref?: string }> | undefined) ?? [];
    if (!roles.some((role) => role?.Ref === roleLogicalId)) return false;
    const statements = (r.Properties?.PolicyDocument as { Statement?: Array<Record<string, unknown>> } | undefined)?.Statement ?? [];
    return statements.some((stmt) => {
      const actions = Array.isArray(stmt.Action) ? stmt.Action : [stmt.Action];
      const resourcesOfStatement = Array.isArray(stmt.Resource) ? stmt.Resource : [stmt.Resource];
      return (
        stmt.Effect === 'Allow' &&
        actions.includes('secretsmanager:GetSecretValue') &&
        resourcesOfStatement.some((res) => typeof (res as { Ref?: string })?.Ref === 'string' && (res as { Ref: string }).Ref.startsWith('BrightdataApiTokenSecret'))
      );
    });
  });
  assert.ok(grantsReadOfBrightDataToken, 'the webhook Lambda role needs read access to the Bright Data API token secret');
});

// BUG-073: the Lambdas that send mail or push must hold the config and the permissions to do it. The
// Ingestor and the AI processor run `notifyNewEvent` (push) and report failures by e-mail, and the two
// webhooks report audit-trail failures by e-mail; none of them had the Firebase variables, the sender
// address, the alert address or an `ses:SendEmail` grant, so every Firebase initialisation failed (about
// 40 a day in production) and every alert fell back to a log line.
function withEnv<T>(vars: Record<string, string>, fn: () => T): T {
  const saved: Record<string, string | undefined> = {};
  for (const key of Object.keys(vars)) {
    saved[key] = process.env[key];
    process.env[key] = vars[key];
  }
  try {
    return fn();
  } finally {
    for (const key of Object.keys(vars)) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  }
}

type Resource = { Type: string; Properties?: Record<string, unknown> };

function synthResources(id: string, stageName: 'dev' | 'prod' = 'dev'): Record<string, Resource> {
  const app = new cdk.App();
  const stack = new FestgridBackendStack(app, id, { stageName });
  return Template.fromStack(stack).toJSON().Resources as Record<string, Resource>;
}

function lambdaByPrefix(resources: Record<string, Resource>, prefix: string): [string, Resource] {
  const entry = Object.entries(resources).find(([logicalId, r]) => r.Type === 'AWS::Lambda::Function' && logicalId.startsWith(prefix));
  assert.ok(entry, `expected a "${prefix}*" function in the synthesized template`);
  return entry!;
}

function policyStatementsFor(resources: Record<string, Resource>, lambdaResource: Resource): Array<Record<string, unknown>> {
  const roleLogicalId = (lambdaResource.Properties?.Role as { 'Fn::GetAtt'?: [string, string] } | undefined)?.['Fn::GetAtt']?.[0];
  assert.ok(roleLogicalId, 'the Lambda role should be an in-template Fn::GetAtt');
  return Object.values(resources).flatMap((r) => {
    if (r.Type !== 'AWS::IAM::Policy') return [];
    const roles = (r.Properties?.Roles as Array<{ Ref?: string }> | undefined) ?? [];
    if (!roles.some((role) => role?.Ref === roleLogicalId)) return [];
    return ((r.Properties?.PolicyDocument as { Statement?: Array<Record<string, unknown>> } | undefined)?.Statement ?? []);
  });
}

const sendsMail = (statements: Array<Record<string, unknown>>) =>
  statements.some((stmt) => {
    const actions = Array.isArray(stmt.Action) ? stmt.Action : [stmt.Action];
    return stmt.Effect === 'Allow' && actions.includes('ses:SendEmail');
  });

test('FestgridBackendStack: every Lambda given a sender address can send mail, and the mailing Lambdas are all given one (BUG-073)', () => {
  const resources = withEnv({ SES_FROM_EMAIL_ADDRESS: 'alerts@example.test' }, () => synthResources('TestStackMailWalker'));

  // Generic: a wired SES_FROM_EMAIL_ADDRESS with no ses:SendEmail grant is the original incident shape.
  let checked = 0;
  for (const [logicalId, r] of Object.entries(resources)) {
    if (r.Type !== 'AWS::Lambda::Function') continue;
    const env = (r.Properties?.Environment as { Variables?: Record<string, unknown> } | undefined)?.Variables ?? {};
    if (!('SES_FROM_EMAIL_ADDRESS' in env)) continue;
    checked += 1;
    assert.ok(sendsMail(policyStatementsFor(resources, r)), `Lambda "${logicalId}" has SES_FROM_EMAIL_ADDRESS but no ses:SendEmail grant`);
  }
  assert.ok(checked > 0, 'expected the walker to check at least one Lambda');

  // Specific: the Lambdas that report failures by e-mail must be among them. (The AI processor is not:
  // on this code it never reaches the push or mail path, so it is given neither the config nor the grant.)
  for (const prefix of ['IngestorLambda', 'Webhook', 'ApifyWebhook', 'NotifierLambda', 'ScraperLambda']) {
    const [logicalId, lambdaResource] = lambdaByPrefix(resources, prefix);
    const env = (lambdaResource.Properties?.Environment as { Variables?: Record<string, unknown> } | undefined)?.Variables ?? {};
    assert.strictEqual(env.SES_FROM_EMAIL_ADDRESS, 'alerts@example.test', `${logicalId} needs the sender address`);
    assert.ok(typeof env.WEB_APP_BASE_URL === 'string' && env.WEB_APP_BASE_URL.length > 0, `${logicalId} needs WEB_APP_BASE_URL for its e-mail links`);
    assert.ok(sendsMail(policyStatementsFor(resources, lambdaResource)), `${logicalId} needs ses:SendEmail`);
  }
});

test('FestgridBackendStack: the send grant covers the sender address as an identity, so an SES sandbox (a verified address, not a verified domain) can send (BUG-073)', () => {
  const resources = withEnv({ SES_FROM_EMAIL_ADDRESS: 'alerts@example.test' }, () => synthResources('TestStackSandboxSender'));
  const [, notifier] = lambdaByPrefix(resources, 'NotifierLambda');

  const sendStatements = policyStatementsFor(resources, notifier).filter((stmt) => {
    const actions = Array.isArray(stmt.Action) ? stmt.Action : [stmt.Action];
    return actions.includes('ses:SendEmail');
  });

  const serialized = JSON.stringify(sendStatements);
  assert.ok(serialized.includes('identity/alerts@example.test'), 'the grant must name the sender address identity, not only the sending domain');
  assert.ok(serialized.includes('FestgridEmailIdentity'), 'the sending domain identity stays covered');
});

// In the SES sandbox a send to a verified recipient is also authorised against the RECIPIENT's identity
// (production, 2026-12: the Notifier's quota warning was refused on `identity/<recipient>`). Recipients are
// not known at synth time, so the grant reaches every identity, but only for a send from our address.
type Statement = Record<string, unknown>;

const asList = (value: unknown): unknown[] => (Array.isArray(value) ? value : [value]);

/** Anything that can grant SES: an `ses:` action, `*`, or `NotAction`. */
const usesSes = (stmt: Statement) =>
  'NotAction' in stmt || asList(stmt.Action).some((action) => action === '*' || String(action).toLowerCase().startsWith('ses:'));

/** Any wildcard in the resource counts (`identity/*`, `identity*`, `arn:...:ses:*:*:*`, `*`), and so does `NotResource`. */
const reachesEveryIdentity = (stmt: Statement) => 'NotResource' in stmt || JSON.stringify(stmt.Resource).includes('*');

/** Every policy statement in the template, wherever it is declared. */
function allStatements(resources: Record<string, Resource>): Statement[] {
  return Object.values(resources).flatMap((r) => {
    if (!r.Type.startsWith('AWS::IAM::')) return [];
    const inline = (r.Properties?.Policies as Array<{ PolicyDocument?: unknown }> | undefined) ?? [];
    const documents = [r.Properties?.PolicyDocument, ...inline.map((policy) => policy.PolicyDocument)];
    return documents.flatMap((doc) => (doc as { Statement?: Statement[] } | undefined)?.Statement ?? []);
  });
}

test('FestgridBackendStack: every Lambda that sends mail may reach a verified recipient identity, only from the sender address', () => {
  const resources = withEnv({ SES_FROM_EMAIL_ADDRESS: 'alerts@example.test' }, () => synthResources('TestStackRecipientIdentity'));

  const checked: string[] = [];
  for (const [logicalId, r] of Object.entries(resources)) {
    if (r.Type !== 'AWS::Lambda::Function' || !r.Properties?.Role) continue;
    const statements = policyStatementsFor(resources, r);
    if (!sendsMail(statements)) continue;
    checked.push(logicalId);

    const everyIdentity = statements.filter((stmt) => usesSes(stmt) && reachesEveryIdentity(stmt));
    assert.strictEqual(everyIdentity.length, 1, `${logicalId} needs one identity/* statement`);
    const [stmt] = everyIdentity;
    assert.strictEqual(stmt!.Effect, 'Allow');
    assert.deepStrictEqual(stmt!.Action, ['ses:SendEmail', 'ses:SendRawEmail', 'ses:SendTemplatedEmail']);
    assert.deepStrictEqual(stmt!.Condition, { StringEquals: { 'ses:FromAddress': 'alerts@example.test' } });
    // The stack's own region and account, never `arn:...:ses:*:*`.
    assert.deepStrictEqual(stmt!.Resource, {
      'Fn::Join': ['', ['arn:', { Ref: 'AWS::Partition' }, ':ses:', { Ref: 'AWS::Region' }, ':', { Ref: 'AWS::AccountId' }, ':identity/*']],
    });
  }

  for (const prefix of ['ApiLambda', 'NotifierLambda', 'ScraperLambda', 'IngestorLambda', 'Webhook', 'ApifyWebhook']) {
    assert.ok(checked.some((logicalId) => logicalId.startsWith(prefix)), `expected "${prefix}*" among the Lambdas that send mail`);
  }
});

test('FestgridBackendStack: no SES statement reaches every identity without the ses:FromAddress condition, in dev or prod', () => {
  const env = {
    SES_FROM_EMAIL_ADDRESS: 'alerts@example.test',
    SUPABASE_URL: 'https://example.supabase.co',
    FIREBASE_PROJECT_ID: 'test-project',
    FIREBASE_CLIENT_EMAIL: 'test@example.com',
    WEB_APP_BASE_URL: 'https://example.com',
  };
  for (const stageName of ['dev', 'prod'] as const) {
    const resources = withEnv(env, () => synthResources(`TestStackIdentityCondition-${stageName}`, stageName));
    const everyIdentity = allStatements(resources).filter((stmt) => usesSes(stmt) && reachesEveryIdentity(stmt));
    assert.ok(everyIdentity.length > 0, `${stageName}: expected the walker to find the identity/* statements`);
    for (const stmt of everyIdentity) {
      assert.deepStrictEqual(stmt.Condition, { StringEquals: { 'ses:FromAddress': 'alerts@example.test' } }, `${stageName}: ${JSON.stringify(stmt)}`);
    }
  }
});

test('FestgridBackendStack: without a sender address no SES statement reaches every identity', () => {
  // Deleted for this test: a shell or CI job that has the variable set must not turn it into the other case.
  const saved = process.env.SES_FROM_EMAIL_ADDRESS;
  delete process.env.SES_FROM_EMAIL_ADDRESS;
  try {
    const resources = synthResources('TestStackNoSender');
    assert.deepStrictEqual(allStatements(resources).filter((stmt) => usesSes(stmt) && reachesEveryIdentity(stmt)), []);

    const mailing = Object.entries(resources).filter(
      ([, r]) => r.Type === 'AWS::Lambda::Function' && r.Properties?.Role && sendsMail(policyStatementsFor(resources, r)),
    );
    assert.ok(mailing.length >= 6, 'the sending domain grant stays on every Lambda that sends mail');
    for (const [logicalId, r] of mailing) {
      const sends = policyStatementsFor(resources, r).filter(usesSes);
      assert.strictEqual(sends.length, 1, `${logicalId} has the sending domain statement only`);
      assert.ok(JSON.stringify(sends[0]!.Resource).includes('FestgridEmailIdentity'), `${logicalId} keeps the sending domain identity`);
    }
  } finally {
    if (saved !== undefined) process.env.SES_FROM_EMAIL_ADDRESS = saved;
  }
});

test('FestgridBackendStack: the Ingestor and the Scraper can initialise Firebase, the Ingestor reports an alert, and the AI processor holds no Firebase credential (BUG-073, Story 10.13)', () => {
  const resources = withEnv(
    {
      FIREBASE_PROJECT_ID: 'festdaily-test',
      FIREBASE_CLIENT_EMAIL: 'firebase-adminsdk@festdaily-test.iam.gserviceaccount.com',
      SYSTEM_ERROR_ALERT_EMAIL: 'ops@example.test',
      SES_FROM_EMAIL_ADDRESS: 'alerts@example.test',
    },
    () => synthResources('TestStackFirebaseWiring')
  );

  const [aiLogicalId, aiProcessor] = lambdaByPrefix(resources, 'AIProcessorLambda');
  const aiEnv = (aiProcessor.Properties?.Environment as { Variables?: Record<string, unknown> } | undefined)?.Variables ?? {};
  assert.ok(!('FIREBASE_PRIVATE_KEY' in aiEnv), `${aiLogicalId} never sends a push on this code, so it must not hold the Firebase private key`);

  for (const prefix of ['IngestorLambda', 'ScraperLambda']) {
    const [logicalId, lambdaResource] = lambdaByPrefix(resources, prefix);
    const env = (lambdaResource.Properties?.Environment as { Variables?: Record<string, unknown> } | undefined)?.Variables ?? {};

    assert.strictEqual(env.FIREBASE_PROJECT_ID, 'festdaily-test', `${logicalId} needs FIREBASE_PROJECT_ID`);
    assert.strictEqual(env.FIREBASE_CLIENT_EMAIL, 'firebase-adminsdk@festdaily-test.iam.gserviceaccount.com', `${logicalId} needs FIREBASE_CLIENT_EMAIL`);
    const privateKey = JSON.stringify(env.FIREBASE_PRIVATE_KEY ?? '');
    assert.ok(privateKey.includes('secretsmanager') && privateKey.includes('FirebasePrivateKeySecret'), `${logicalId} needs FIREBASE_PRIVATE_KEY from the Firebase private key secret`);
    if (prefix === 'IngestorLambda') {
      assert.strictEqual(env.SYSTEM_ERROR_ALERT_EMAIL, 'ops@example.test', `${logicalId} needs SYSTEM_ERROR_ALERT_EMAIL to report a failure`);
    } else {
      // Story 10.13 (owner decision 2026-11-14): the Scraper Lambda sends the job-finished push but is not given the alert address.
      assert.ok(!('SYSTEM_ERROR_ALERT_EMAIL' in env), `${logicalId} is not given SYSTEM_ERROR_ALERT_EMAIL`);
    }

    const readsFirebaseSecret = policyStatementsFor(resources, lambdaResource).some((stmt) => {
      const actions = Array.isArray(stmt.Action) ? stmt.Action : [stmt.Action];
      return actions.includes('secretsmanager:GetSecretValue') && JSON.stringify(stmt.Resource).includes('FirebasePrivateKeySecret');
    });
    assert.ok(readsFirebaseSecret, `${logicalId} needs read access to the Firebase private key secret`);
  }

  // Story 10.13: the announcer's three settings are on the Scraper Lambda only (it runs the sweep step), with their defaults.
  const [, scraper] = lambdaByPrefix(resources, 'ScraperLambda');
  const scraperEnv = (scraper.Properties?.Environment as { Variables?: Record<string, unknown> } | undefined)?.Variables ?? {};
  assert.strictEqual(scraperEnv.JOB_NOTIFY_WINDOW_MINUTES, '10');
  assert.strictEqual(scraperEnv.JOB_NOTIFY_GRACE_SECONDS, '45');
  assert.strictEqual(scraperEnv.JOB_NOTIFY_MAX_AGE_MINUTES, '60');
  for (const prefix of ['AIProcessorLambda', 'ApiLambda', 'IngestorLambda']) {
    const [, other] = lambdaByPrefix(resources, prefix);
    const otherEnv = (other.Properties?.Environment as { Variables?: Record<string, unknown> } | undefined)?.Variables ?? {};
    assert.ok(!('JOB_NOTIFY_WINDOW_MINUTES' in otherEnv), `${prefix} does not run the announcer`);
  }
});

test('FestgridBackendStack: dev stack with enableNonProdQueuePolling=true context enables the ESM (AC2)', () => {
  const app = new cdk.App({ context: { enableNonProdQueuePolling: 'true' } });
  const stack = new FestgridBackendStack(app, 'TestStackDevPollingEnabled', {
    stageName: 'dev',
  });

  const template = Template.fromStack(stack);

  template.resourceCountIs('AWS::Lambda::EventSourceMapping', 3);
  template.allResourcesProperties('AWS::Lambda::EventSourceMapping', {
    Enabled: true,
  });
});

test('FestgridBackendStack: prod stack replaces the ESM with scheduled poll-and-drain (AC3/AC7/AC8/AC11)', () => {
  const originalEnv = {
    SUPABASE_URL: process.env.SUPABASE_URL,
    FIREBASE_PROJECT_ID: process.env.FIREBASE_PROJECT_ID,
    FIREBASE_CLIENT_EMAIL: process.env.FIREBASE_CLIENT_EMAIL,
    SES_FROM_EMAIL_ADDRESS: process.env.SES_FROM_EMAIL_ADDRESS,
    WEB_APP_BASE_URL: process.env.WEB_APP_BASE_URL,
  };

  try {
    process.env.SUPABASE_URL = 'https://example.supabase.co';
    process.env.FIREBASE_PROJECT_ID = 'test-project';
    process.env.FIREBASE_CLIENT_EMAIL = 'test@example.com';
    process.env.SES_FROM_EMAIL_ADDRESS = 'noreply@example.com';
    process.env.WEB_APP_BASE_URL = 'https://example.com';

    const app = new cdk.App();
    const stack = new FestgridBackendStack(app, 'TestStackProd', {
      stageName: 'prod',
    });

    const template = Template.fromStack(stack);

    // AC3: zero EventSourceMapping resources for the 3 queues in prod.
    template.resourceCountIs('AWS::Lambda::EventSourceMapping', 0);

    // AC3: exactly 3 new rate(5 minutes) rules, each carrying the poll-and-drain marker
    // payload and targeting one of the 3 Lambdas.
    template.resourceCountIs('AWS::Events::Rule', 9); // 1 daily scraper + 1 daily notifier + 1 hourly stale-sweep + 1 five-minute job-engine sweep (Story 10.1a) + 3 new poll-and-drain + 2 discovery rebuild ticks (Story 15.11, 04:30 to 05:55 UTC)
    template.hasResourceProperties('AWS::Events::Rule', {
      ScheduleExpression: 'rate(5 minutes)',
      Targets: Match.arrayWith([
        Match.objectLike({
          Arn: {
            'Fn::GetAtt': Match.arrayWith([Match.stringLikeRegexp('^ScraperLambda')]),
          },
          Input: JSON.stringify({ jobType: 'poll-and-drain' }),
        }),
      ]),
    });
    template.hasResourceProperties('AWS::Events::Rule', {
      ScheduleExpression: 'rate(5 minutes)',
      Targets: Match.arrayWith([
        Match.objectLike({
          Arn: {
            'Fn::GetAtt': Match.arrayWith([Match.stringLikeRegexp('^AIProcessorLambda')]),
          },
          Input: JSON.stringify({ jobType: 'poll-and-drain' }),
        }),
      ]),
    });
    template.hasResourceProperties('AWS::Events::Rule', {
      ScheduleExpression: 'rate(5 minutes)',
      Targets: Match.arrayWith([
        Match.objectLike({
          Arn: {
            'Fn::GetAtt': Match.arrayWith([Match.stringLikeRegexp('^IngestorLambda')]),
          },
          Input: JSON.stringify({ jobType: 'poll-and-drain' }),
        }),
      ]),
    });

    // AC7: aiProcessorLambda/ingestorLambda each gain their own input queue's URL. Scoped by
    // logical ID prefix (not a bare hasResourceProperties match) since aiProcessorLambda
    // already carries DATA_INGESTION_QUEUE_URL as its pre-existing *output*-queue var -- an
    // unscoped match on that property alone would still pass even if ingestorLambda's own
    // addEnvironment call for it were removed, since aiProcessorLambda independently
    // satisfies the same property match (Review Finding, Story 0.40 code review).
    const lambdaFunctions = template.findResources('AWS::Lambda::Function');
    const findLambdaByPrefix = (prefix: string) => {
      const entry = Object.entries(lambdaFunctions).find(([logicalId]) => logicalId.startsWith(prefix));
      assert.ok(entry, `expected a "${prefix}*" function in the synthesized template`);
      return entry![1].Properties.Environment.Variables as Record<string, unknown>;
    };

    const aiProcessorEnvVars = findLambdaByPrefix('AIProcessorLambda');
    assert.ok(
      'AI_PROCESSING_QUEUE_URL' in aiProcessorEnvVars,
      'aiProcessorLambda should have its own new AI_PROCESSING_QUEUE_URL (input queue)'
    );
    assert.ok(
      'DATA_INGESTION_QUEUE_URL' in aiProcessorEnvVars,
      'aiProcessorLambda should retain its pre-existing DATA_INGESTION_QUEUE_URL (output queue)'
    );

    const ingestorEnvVars = findLambdaByPrefix('IngestorLambda');
    assert.ok(
      'DATA_INGESTION_QUEUE_URL' in ingestorEnvVars,
      'ingestorLambda should have its own new DATA_INGESTION_QUEUE_URL (input queue)'
    );

    // AC8: grantConsumeMessages-derived IAM policy statements exist for all 3 queues.
    template.hasResourceProperties('AWS::IAM::Policy', {
      PolicyDocument: {
        Statement: Match.arrayWith([
          Match.objectLike({
            Action: Match.arrayWith(['sqs:ReceiveMessage', 'sqs:DeleteMessage', 'sqs:GetQueueAttributes']),
            Effect: 'Allow',
            Resource: {
              'Fn::GetAtt': Match.arrayWith([Match.stringLikeRegexp('^ScrapingQueue')]),
            },
          }),
        ]),
      },
    });
    template.hasResourceProperties('AWS::IAM::Policy', {
      PolicyDocument: {
        Statement: Match.arrayWith([
          Match.objectLike({
            Action: Match.arrayWith(['sqs:ReceiveMessage', 'sqs:DeleteMessage', 'sqs:GetQueueAttributes']),
            Effect: 'Allow',
            Resource: {
              'Fn::GetAtt': Match.arrayWith([Match.stringLikeRegexp('^AIProcessingQueue')]),
            },
          }),
        ]),
      },
    });
    template.hasResourceProperties('AWS::IAM::Policy', {
      PolicyDocument: {
        Statement: Match.arrayWith([
          Match.objectLike({
            Action: Match.arrayWith(['sqs:ReceiveMessage', 'sqs:DeleteMessage', 'sqs:GetQueueAttributes']),
            Effect: 'Allow',
            Resource: {
              'Fn::GetAtt': Match.arrayWith([Match.stringLikeRegexp('^DataIngestionQueue')]),
            },
          }),
        ]),
      },
    });
  } finally {
    process.env.SUPABASE_URL = originalEnv.SUPABASE_URL;
    process.env.FIREBASE_PROJECT_ID = originalEnv.FIREBASE_PROJECT_ID;
    process.env.FIREBASE_CLIENT_EMAIL = originalEnv.FIREBASE_CLIENT_EMAIL;
    process.env.SES_FROM_EMAIL_ADDRESS = originalEnv.SES_FROM_EMAIL_ADDRESS;
    process.env.WEB_APP_BASE_URL = originalEnv.WEB_APP_BASE_URL;
  }
});

// Story 0.46 (AC1): aiProcessorLambda gets an explicit, measurement-backed MemorySize and
// Architectures (see this story's Dev Notes for the measured peak-RSS numbers behind 2048 MB
// and the Docker-bundling-on-Windows finding behind choosing X86_64). Uses findLambdaByPrefix
// (not a bare hasResourceProperties match) since aiProcessorLambda shares its 300s Timeout with
// other batch Lambdas (Scraper/Ingestor) -- the same false-positive class flagged in the Story
// 0.40 code-review comment above (test "prod stack replaces the ESM...").
test('FestgridBackendStack: aiProcessorLambda has the measurement-backed MemorySize/Architecture (Story 0.46 AC1)', () => {
  const app = new cdk.App();
  const stack = new FestgridBackendStack(app, 'TestStack046Memory', {
    stageName: 'dev',
  });

  const template = Template.fromStack(stack);
  const lambdaFunctions = template.findResources('AWS::Lambda::Function');
  const entry = Object.entries(lambdaFunctions).find(([logicalId]) => logicalId.startsWith('AIProcessorLambda'));
  assert.ok(entry, 'expected an "AIProcessorLambda*" function in the synthesized template');
  const props = entry[1].Properties as Record<string, unknown>;

  assert.strictEqual(props.MemorySize, 2048, 'aiProcessorLambda MemorySize should be the measurement-backed 2048 MB');
  assert.deepStrictEqual(props.Architectures, ['x86_64'], 'aiProcessorLambda Architectures should be x86_64');
  assert.strictEqual(props.Timeout, 300, 'aiProcessorLambda Timeout should remain unchanged at 300s');

  // Regression guard: no OTHER Lambda in the stack gained a MemorySize/Architectures override
  // from this change (AC1: "No other Lambda's configuration changes"). ScraperLambda and ApiLambda
  // are the later, deliberate MemorySize exceptions (see their own tests below).
  // IngestorLambda sets 256 MB (pinned below).
  assert.strictEqual(lambdaFunctions[Object.keys(lambdaFunctions).find((id) => id.startsWith('IngestorLambda'))!]!.Properties?.MemorySize, 256);
  for (const [logicalId, resource] of Object.entries(lambdaFunctions)) {
    if (logicalId.startsWith('AIProcessorLambda')) continue;
    if (logicalId.startsWith('ScraperLambda')) continue;
    if (logicalId.startsWith('ApiLambda')) continue;
    if (logicalId.startsWith('IngestorLambda')) continue;
    // Story 15.11 (AD-67 rule 5): the Notifier runs the daily discovery rebuild and has its own deliberate 1024 MB (pinned in its own test below).
    if (logicalId.startsWith('NotifierLambda')) continue;
    // CDK's own internal Custom::S3AutoDeleteObjects singleton handler (an automatic side
    // effect of postMediaBucket's autoDeleteObjects: true in non-prod stages, Story 0.33) --
    // not an application Lambda this file defines, and CDK bakes its own MemorySize: 128
    // default into it regardless of anything in this stack. Excluded for the same reason the
    // "provisions correct resources" test's Lambda-count comment already excludes it.
    if (logicalId.startsWith('CustomS3AutoDeleteObjectsCustomResourceProviderHandler')) continue;
    const otherProps = resource.Properties as Record<string, unknown>;
    assert.strictEqual(
      otherProps.MemorySize,
      undefined,
      `expected "${logicalId}" to have no explicit MemorySize override (only aiProcessorLambda does, per AC1)`
    );
    assert.strictEqual(
      otherProps.Architectures,
      undefined,
      `expected "${logicalId}" to have no explicit Architectures override (only aiProcessorLambda does, per AC1)`
    );
  }
});

// 2026-10-23: the scraper Lambda sat at the 128 MB default with Max Memory Used 124-128 MB on every
// invocation. Only the memory changes; the architecture stays the default.
test('FestgridBackendStack: scraperLambda has an explicit 512 MB MemorySize and keeps its 300s timeout', () => {
  const app = new cdk.App();
  const stack = new FestgridBackendStack(app, 'TestStackScraperMemory', {
    stageName: 'dev',
  });

  const template = Template.fromStack(stack);
  const entry = Object.entries(template.findResources('AWS::Lambda::Function')).find(([logicalId]) =>
    logicalId.startsWith('ScraperLambda')
  );
  assert.ok(entry, 'expected a "ScraperLambda*" function in the synthesized template');
  const props = entry[1].Properties as Record<string, unknown> & { Environment: { Variables: Record<string, string> } };

  assert.strictEqual(props.MemorySize, 512);
  assert.strictEqual(props.Timeout, 300, 'the 300s poll-and-drain timeout is unchanged');
  assert.strictEqual(props.Architectures, undefined);
  assert.strictEqual(props.Environment.Variables.SCRAPE_TRIGGER_CONCURRENCY, '3');
  assert.strictEqual(props.Environment.Variables.SCRAPE_QUEUE_APIFY_CALL_TIMEOUT_MS, '120000');
});

// Story 0.46 (AC2/AC3/AC6) + Story 3.6n (wires the real detection in, re-measures): the
// synthesized asset for aiProcessorLambda actually contains sharp's native binary package (via
// `bundling.nodeModules`), the REAL @vladmandic/face-api + @tensorflow/tfjs +
// @tensorflow/tfjs-backend-wasm code now inlined directly into index.js (reachable from
// `ai-processor.ts`'s own import graph via `process-ai-job.ts` -> `detect-and-blur-faces.ts`,
// Story 3.6n), with the SSD MobileNetV1 model weights and the tfjs-backend-wasm `.wasm`
// binaries copied alongside it by `bundling.commandHooks.afterBundling` (see
// `bundle-ai-processor-face-detection-assets.cjs` and the `bundling` comment on
// aiProcessorLambda in festgrid-backend-stack.ts for the full history -- an earlier
// `bundling.nodeModules`-only approach measured 321-345 MB unzipped, over Lambda's 250 MB
// limit; Story 0.46 originally proved the esbuild-inlining fix via a separate pass over an
// inert probe module since its own AC7 forbade wiring the real stage in yet -- Story 3.6n's
// real wiring now gets the same effect "for free" from CDK's own primary bundling pass, so
// that separate pass and its probe module were removed). Uses a controlled `outdir` (not the
// default random temp dir) so this test can walk the synthesized asset directories on disk
// after `app.synth()`.
test('FestgridBackendStack: aiProcessorLambda bundle contains sharp native binary, the real inlined face-detection code, SSD MobileNetV1 weights, and .wasm files, all within Lambda zip limits (Story 0.46 AC2/AC3/AC6, re-measured by Story 3.6n)', () => {
  const outdir = fs.mkdtempSync(path.join(os.tmpdir(), 'cdk-story-3-6n-asset-'));
  try {
    const app = new cdk.App({ outdir });
    const stack = new FestgridBackendStack(app, 'TestStack36nAssets', {
      stageName: 'dev',
    });
    // Force bundling to actually run and stage files under outdir.
    app.synth();

    const assetEntries = fs.readdirSync(outdir).filter((name) => name.startsWith('asset.'));
    assert.ok(assetEntries.length > 0, 'expected at least one staged asset directory under the synth outdir');

    // aiProcessorLambda's bundle is identified by the model/ directory copied alongside its
    // index.js (commandHooks.afterBundling) -- no other Lambda in this stack gets that asset.
    const aiProcessorAssetDir = assetEntries
      .map((name) => path.join(outdir, name))
      .find((dir) => fs.existsSync(path.join(dir, 'model', 'ssd_mobilenetv1_model.bin')));
    assert.ok(
      aiProcessorAssetDir,
      'expected a staged asset directory containing model/ssd_mobilenetv1_model.bin (the aiProcessorLambda bundle)'
    );

    // AC2: sharp's platform/arch-specific native binary package is present (name depends on
    // the host that ran this test -- e.g. @img/sharp-win32-x64 on Windows, @img/sharp-linux-x64
    // on CI/Linux; this assertion is intentionally host-agnostic, see Dev Notes for the
    // documented Windows-dev-machine-vs-CI architecture caveat).
    const imgScopeDir = path.join(aiProcessorAssetDir, 'node_modules', '@img');
    assert.ok(fs.existsSync(imgScopeDir), 'expected node_modules/@img (sharp native binary scope) in the bundle');
    const sharpNativePackages = fs.readdirSync(imgScopeDir).filter((name) => name.startsWith('sharp-'));
    assert.ok(
      sharpNativePackages.length > 0,
      'expected at least one @img/sharp-<platform>-<arch> native binary package in the bundle'
    );

    // AC2/AC4 (bundling half) + Story 3.6n: index.js itself (ai-processor.ts's real entry) is
    // now non-trivial in size, proving it actually contains the real, inlined face-api/tfjs
    // code -- not just its own pre-existing handler logic. Pre-3.6n, this same entry measured
    // well under 500KB (confirmed by re-running this assertion against main before this
    // story's changes).
    const indexPath = path.join(aiProcessorAssetDir, 'index.js');
    assert.ok(fs.existsSync(indexPath), 'expected index.js (ai-processor.ts bundle) in the asset');
    const indexBytes = fs.statSync(indexPath).size;
    assert.ok(
      indexBytes > 500_000,
      `expected index.js to be a substantial bundle after inlining the real face-api/tfjs code (>500KB), got ${indexBytes} bytes`
    );

    // AC3: SSD MobileNetV1 weights + manifest present at the documented runtime path (sibling
    // to index.js, i.e. a `model/` dir directly under the Lambda's deployment root --
    // resolvable at runtime via `path.join(process.env.LAMBDA_TASK_ROOT, 'model')`, the
    // convention detect-and-blur-faces.ts's resolveModelDir() uses).
    const modelDir = path.join(aiProcessorAssetDir, 'model');
    assert.ok(
      fs.existsSync(path.join(modelDir, 'ssd_mobilenetv1_model.bin')),
      'expected ssd_mobilenetv1_model.bin in the bundled asset'
    );
    assert.ok(
      fs.existsSync(path.join(modelDir, 'ssd_mobilenetv1_model-weights_manifest.json')),
      'expected the SSD MobileNetV1 weights manifest in the bundled asset'
    );

    // AC4 (bundling half): tfjs-backend-wasm's .wasm binaries present alongside index.js (not
    // nested under node_modules -- its own dist/tf-backend-wasm.node.js resolves them via
    // __dirname-relative fs.readFileSync, verified by inspection, and __dirname for the
    // bundled index.js IS this directory -- no setWasmPaths call needed).
    const wasmFiles = fs.readdirSync(aiProcessorAssetDir).filter((name) => name.endsWith('.wasm'));
    assert.ok(wasmFiles.length > 0, 'expected at least one .wasm file alongside index.js');

    // Story 12.2 (AC 13): the QR decoder's reader `.wasm` sits next to index.js too (decode-qr-codes.ts reads it from LAMBDA_TASK_ROOT), and
    // the decoder code itself is inlined into index.js (no zxing-wasm package under node_modules).
    assert.ok(wasmFiles.includes('zxing_reader.wasm'), 'expected zxing_reader.wasm alongside index.js');
    assert.ok(!fs.existsSync(path.join(aiProcessorAssetDir, 'node_modules', 'zxing-wasm')), 'zxing-wasm is bundled into index.js, not installed');

    // AC6: the real synthesized asset's total on-disk (unzipped) size is comfortably within
    // Lambda's 250 MB unzipped deployment-package limit -- regression guard for the AC6 fix
    // (esbuild-inlining the real packages instead of a raw `nodeModules` install, which
    // measured 321-345 MB and would have failed this same check).
    function dirSizeBytes(dir: string): number {
      let total = 0;
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isSymbolicLink()) continue;
        total += entry.isDirectory() ? dirSizeBytes(full) : fs.statSync(full).size;
      }
      return total;
    }
    const totalBytes = dirSizeBytes(aiProcessorAssetDir);
    const totalMb = totalBytes / 1024 / 1024;
    assert.ok(
      totalMb < 250,
      `expected aiProcessorLambda's synthesized asset to be under Lambda's 250 MB unzipped limit, measured ${totalMb.toFixed(1)} MB`
    );
  } finally {
    fs.rmSync(outdir, { recursive: true, force: true });
  }
});

// Story 3.20 (Task 1.3/1.4, AC1): BLUR_FACES_BEFORE_AI is set explicitly in aiProcessorLambda's
// environment block, and ONLY there -- it is the sole caller of buildGeminiExtractionRequest with
// the image-processing runtime needed to run the pre-AI blur. Scoped by logical ID prefix (not an
// unscoped hasResourceProperties match), matching this file's own established precedent (see the
// AC7 comment above on aiProcessorEnvVars/ingestorEnvVars) for exactly this class of false
// positive.
test('FestgridBackendStack: aiProcessorLambda has BLUR_FACES_BEFORE_AI in its environment, and no other Lambda does (Story 3.20 AC1)', () => {
  const app = new cdk.App();
  const stack = new FestgridBackendStack(app, 'TestStack320BlurEnv', {
    stageName: 'dev',
  });

  const template = Template.fromStack(stack);
  const lambdaFunctions = template.findResources('AWS::Lambda::Function');

  const aiProcessorEntry = Object.entries(lambdaFunctions).find(([logicalId]) => logicalId.startsWith('AIProcessorLambda'));
  assert.ok(aiProcessorEntry, 'expected an "AIProcessorLambda*" function in the synthesized template');
  const aiProcessorEnvVars = (aiProcessorEntry[1].Properties as Record<string, { Variables: Record<string, unknown> }>)
    .Environment.Variables;
  assert.ok('BLUR_FACES_BEFORE_AI' in aiProcessorEnvVars, 'aiProcessorLambda should have BLUR_FACES_BEFORE_AI set');

  for (const [logicalId, resource] of Object.entries(lambdaFunctions)) {
    if (logicalId.startsWith('AIProcessorLambda')) continue;
    const props = resource.Properties as Record<string, { Variables?: Record<string, unknown> } | undefined>;
    const envVars = props.Environment?.Variables;
    if (!envVars) continue;
    assert.ok(
      !('BLUR_FACES_BEFORE_AI' in envVars),
      `expected "${logicalId}" to NOT have BLUR_FACES_BEFORE_AI (only aiProcessorLambda does, per AC1)`
    );
  }
});

// AD-51 Rule 2: stepped extraction is switched on in the AI Lambda only (its sole reader), by default, and the repository
// variable CURSOR_EXTRACTION_ENABLED="false" is the kill switch.
test('FestgridBackendStack: CURSOR_EXTRACTION_ENABLED is on by default in aiProcessorLambda only, and "false" switches it off', () => {
  const original = process.env.CURSOR_EXTRACTION_ENABLED;
  const aiEnv = (stackId: string): Record<string, unknown> => {
    const template = Template.fromStack(new FestgridBackendStack(new cdk.App(), stackId, { stageName: 'dev' }));
    const functions = template.findResources('AWS::Lambda::Function');
    const ai = Object.entries(functions).find(([logicalId]) => logicalId.startsWith('AIProcessorLambda'));
    assert.ok(ai, 'expected an "AIProcessorLambda*" function');
    for (const [logicalId, resource] of Object.entries(functions)) {
      if (logicalId.startsWith('AIProcessorLambda')) continue;
      const vars = (resource.Properties as { Environment?: { Variables?: Record<string, unknown> } }).Environment?.Variables;
      assert.ok(!vars || !('CURSOR_EXTRACTION_ENABLED' in vars), `${logicalId} must not carry CURSOR_EXTRACTION_ENABLED`);
    }
    return (ai[1].Properties as { Environment: { Variables: Record<string, unknown> } }).Environment.Variables;
  };
  try {
    delete process.env.CURSOR_EXTRACTION_ENABLED;
    assert.strictEqual(aiEnv('TestStackCursorDefault').CURSOR_EXTRACTION_ENABLED, 'true');
    process.env.CURSOR_EXTRACTION_ENABLED = '';
    assert.strictEqual(aiEnv('TestStackCursorEmpty').CURSOR_EXTRACTION_ENABLED, 'true', 'an unset repository variable arrives empty and means on');
    process.env.CURSOR_EXTRACTION_ENABLED = 'false';
    assert.strictEqual(aiEnv('TestStackCursorOff').CURSOR_EXTRACTION_ENABLED, 'false');
  } finally {
    if (original === undefined) delete process.env.CURSOR_EXTRACTION_ENABLED;
    else process.env.CURSOR_EXTRACTION_ENABLED = original;
  }
});

// Story 11.4 (AD-58, AC 19): stage writes are off until the owner sets the repository variable STAGE_WRITES_ENABLED to "true" and redeploys.
// The AI-processor Lambda (extraction) and the API Lambda (a correction's new row, the moderator Apply) read it; no other Lambda does.
test('FestgridBackendStack: STAGE_WRITES_ENABLED is on the AI-processor and API Lambdas only, default "false"', () => {
  const original = process.env.STAGE_WRITES_ENABLED;
  const envOf = (stackId: string): Array<[string, Record<string, unknown> | undefined]> => {
    const template = Template.fromStack(new FestgridBackendStack(new cdk.App(), stackId, { stageName: 'dev' }));
    return Object.entries(template.findResources('AWS::Lambda::Function')).map(([logicalId, resource]) => [
      logicalId,
      (resource.Properties as { Environment?: { Variables?: Record<string, unknown> } }).Environment?.Variables,
    ]);
  };
  const check = (stackId: string, expected: string) => {
    const lambdas = envOf(stackId);
    const carrying = lambdas.filter(([, vars]) => vars && 'STAGE_WRITES_ENABLED' in vars);
    for (const [, vars] of carrying) assert.strictEqual(vars!.STAGE_WRITES_ENABLED, expected);
    assert.strictEqual(carrying.length, 2, 'exactly two Lambdas read the switch');
    assert.ok(carrying.some(([id]) => id.startsWith('AIProcessorLambda')) && carrying.some(([id]) => id.startsWith('ApiLambda')));
  };
  try {
    delete process.env.STAGE_WRITES_ENABLED;
    check('TestStackStageDefault', 'false');
    process.env.STAGE_WRITES_ENABLED = '';
    check('TestStackStageEmpty', 'false');
    process.env.STAGE_WRITES_ENABLED = 'true';
    check('TestStackStageOn', 'true');
  } finally {
    if (original === undefined) delete process.env.STAGE_WRITES_ENABLED;
    else process.env.STAGE_WRITES_ENABLED = original;
  }
});

// Story 11.23 (AD-62): the tier merge is shadow-only until the owner sets the repository variable TIER_MERGE_ENABLED to "true" and redeploys.
// Only the AI-processor Lambda (it runs the post-extraction call) reads it.
test('FestgridBackendStack: TIER_MERGE_ENABLED is on the AI-processor Lambda only, default "false"', () => {
  const original = process.env.TIER_MERGE_ENABLED;
  const check = (stackId: string, expected: string) => {
    const template = Template.fromStack(new FestgridBackendStack(new cdk.App(), stackId, { stageName: 'dev' }));
    const carrying = Object.entries(template.findResources('AWS::Lambda::Function')).filter(
      ([, resource]) => 'TIER_MERGE_ENABLED' in ((resource.Properties as { Environment?: { Variables?: Record<string, unknown> } }).Environment?.Variables ?? {}),
    );
    assert.strictEqual(carrying.length, 1, 'exactly one Lambda reads the switch');
    assert.ok(carrying[0][0].startsWith('AIProcessorLambda'));
    const vars = (carrying[0][1].Properties as { Environment: { Variables: Record<string, unknown> } }).Environment.Variables;
    assert.strictEqual(vars.TIER_MERGE_ENABLED, expected);
  };
  try {
    delete process.env.TIER_MERGE_ENABLED;
    check('TestStackTierMergeDefault', 'false');
    process.env.TIER_MERGE_ENABLED = '';
    check('TestStackTierMergeEmpty', 'false');
    process.env.TIER_MERGE_ENABLED = 'true';
    check('TestStackTierMergeOn', 'true');
  } finally {
    if (original === undefined) delete process.env.TIER_MERGE_ENABLED;
    else process.env.TIER_MERGE_ENABLED = original;
  }
});

// Story 12.2 (AD-57 Rule 4): QR decoding is off until the owner sets the repository variable QR_DECODE_ENABLED to "true" and redeploys (also the
// kill switch). Only the AI-processor Lambda reads it, and it is the only Lambda that carries the decoder's `.wasm` next to its code.
test('FestgridBackendStack: QR_DECODE_ENABLED is on the AI-processor Lambda only, default "false"', () => {
  const original = process.env.QR_DECODE_ENABLED;
  const check = (stackId: string, expected: string) => {
    const template = Template.fromStack(new FestgridBackendStack(new cdk.App(), stackId, { stageName: 'dev' }));
    const carrying = Object.entries(template.findResources('AWS::Lambda::Function')).filter(
      ([, resource]) => 'QR_DECODE_ENABLED' in ((resource.Properties as { Environment?: { Variables?: Record<string, unknown> } }).Environment?.Variables ?? {}),
    );
    assert.strictEqual(carrying.length, 1, 'exactly one Lambda reads the switch');
    assert.ok(carrying[0][0].startsWith('AIProcessorLambda'));
    const vars = (carrying[0][1].Properties as { Environment: { Variables: Record<string, unknown> } }).Environment.Variables;
    assert.strictEqual(vars.QR_DECODE_ENABLED, expected);
    const aiProcessor = carrying[0][1].Properties as { MemorySize: number; Timeout: number };
    assert.strictEqual(aiProcessor.MemorySize, 2048, 'the memory size is not raised to pass the gate');
    assert.strictEqual(aiProcessor.Timeout, 300);
  };
  try {
    delete process.env.QR_DECODE_ENABLED;
    check('TestStackQrDecodeDefault', 'false');
    process.env.QR_DECODE_ENABLED = '';
    check('TestStackQrDecodeEmpty', 'false');
    process.env.QR_DECODE_ENABLED = 'true';
    check('TestStackQrDecodeOn', 'true');
  } finally {
    if (original === undefined) delete process.env.QR_DECODE_ENABLED;
    else process.env.QR_DECODE_ENABLED = original;
  }
});

// Story 11.30 (AD-30 Rule 7, planned rule B): the core-name dedup clue is shadow-only until the owner sets the repository variable
// DEDUP_CORE_NAME_CLUE to "true" and redeploys. Every Lambda whose code runs the matcher carries it: the Ingestor (ingestion), the
// AI-processor (the re-extract preview) and the API (the re-extract Apply); no other Lambda does.
test('FestgridBackendStack: DEDUP_CORE_NAME_CLUE is on the Ingestor, AI-processor and API Lambdas only, default "false"', () => {
  const original = process.env.DEDUP_CORE_NAME_CLUE;
  const check = (stackId: string, expected: string) => {
    const template = Template.fromStack(new FestgridBackendStack(new cdk.App(), stackId, { stageName: 'dev' }));
    const carrying = Object.entries(template.findResources('AWS::Lambda::Function')).filter(
      ([, resource]) => 'DEDUP_CORE_NAME_CLUE' in ((resource.Properties as { Environment?: { Variables?: Record<string, unknown> } }).Environment?.Variables ?? {}),
    );
    assert.strictEqual(carrying.length, 3, 'exactly three Lambdas read the switch');
    for (const prefix of ['IngestorLambda', 'AIProcessorLambda', 'ApiLambda']) {
      assert.ok(carrying.some(([id]) => id.startsWith(prefix)), `${prefix} carries the switch`);
    }
    for (const [, resource] of carrying) {
      const vars = (resource.Properties as { Environment: { Variables: Record<string, unknown> } }).Environment.Variables;
      assert.strictEqual(vars.DEDUP_CORE_NAME_CLUE, expected);
    }
  };
  try {
    delete process.env.DEDUP_CORE_NAME_CLUE;
    check('TestStackCoreClueDefault', 'false');
    process.env.DEDUP_CORE_NAME_CLUE = '';
    check('TestStackCoreClueEmpty', 'false');
    process.env.DEDUP_CORE_NAME_CLUE = 'true';
    check('TestStackCoreClueOn', 'true');
  } finally {
    if (original === undefined) delete process.env.DEDUP_CORE_NAME_CLUE;
    else process.env.DEDUP_CORE_NAME_CLUE = original;
  }
});

// Story 11.35 (AD-30 Rule 7, planned rule M): the month-placeholder switch is off until the owner sets the repository variable
// DEDUP_MONTH_PLACEHOLDER to "place" or "all". It is on the same three Lambdas as DEDUP_CORE_NAME_CLUE and no other.
test('FestgridBackendStack: DEDUP_MONTH_PLACEHOLDER is on the Ingestor, AI-processor and API Lambdas only, default "off"', () => {
  const original = process.env.DEDUP_MONTH_PLACEHOLDER;
  const check = (stackId: string, expected: string) => {
    const template = Template.fromStack(new FestgridBackendStack(new cdk.App(), stackId, { stageName: 'dev' }));
    const carrying = Object.entries(template.findResources('AWS::Lambda::Function')).filter(
      ([, resource]) => 'DEDUP_MONTH_PLACEHOLDER' in ((resource.Properties as { Environment?: { Variables?: Record<string, unknown> } }).Environment?.Variables ?? {}),
    );
    assert.strictEqual(carrying.length, 3, 'exactly three Lambdas read the switch');
    for (const prefix of ['IngestorLambda', 'AIProcessorLambda', 'ApiLambda']) {
      assert.ok(carrying.some(([id]) => id.startsWith(prefix)), `${prefix} carries the switch`);
    }
    for (const [, resource] of carrying) {
      const vars = (resource.Properties as { Environment: { Variables: Record<string, unknown> } }).Environment.Variables;
      assert.strictEqual(vars.DEDUP_MONTH_PLACEHOLDER, expected);
    }
  };
  try {
    delete process.env.DEDUP_MONTH_PLACEHOLDER;
    check('TestStackMonthRuleDefault', 'off');
    process.env.DEDUP_MONTH_PLACEHOLDER = '';
    check('TestStackMonthRuleEmpty', 'off');
    process.env.DEDUP_MONTH_PLACEHOLDER = 'place';
    check('TestStackMonthRulePlace', 'place');
    process.env.DEDUP_MONTH_PLACEHOLDER = 'all';
    check('TestStackMonthRuleAll', 'all');
  } finally {
    if (original === undefined) delete process.env.DEDUP_MONTH_PLACEHOLDER;
    else process.env.DEDUP_MONTH_PLACEHOLDER = original;
  }
});

// Story 13.1 part A (AD-63 Rule 5): the four event-group detector switches are off until the owner sets a repository variable to the instant the
// detector is switched on. They are on the Ingestor Lambda only, default '':
// the API Lambda's environment is close to Lambda's 4 KB limit (the deploy of 2026-12-30 failed on it).
test('FestgridBackendStack: the four EVENT_GROUP_DETECTOR_* switches are on the Ingestor Lambda only, default empty', () => {
  const names = [
    'EVENT_GROUP_DETECTOR_ACTIVITY',
    'EVENT_GROUP_DETECTOR_PROGRAMME_TITLE',
    'EVENT_GROUP_DETECTOR_SERIES_SAME_ACCOUNT',
    'EVENT_GROUP_DETECTOR_SERIES_CROSS_ACCOUNT',
  ];
  const original = names.map((name) => [name, process.env[name]] as const);
  const check = (stackId: string, expected: (name: string) => string) => {
    const template = Template.fromStack(new FestgridBackendStack(new cdk.App(), stackId, { stageName: 'dev' }));
    for (const name of names) {
      const carrying = Object.entries(template.findResources('AWS::Lambda::Function')).filter(
        ([, resource]) => name in ((resource.Properties as { Environment?: { Variables?: Record<string, unknown> } }).Environment?.Variables ?? {}),
      );
      assert.strictEqual(carrying.length, 1, `exactly one Lambda reads ${name}`);
      assert.ok(carrying[0][0].startsWith('IngestorLambda'), `the Ingestor carries ${name}`);
      for (const [, resource] of carrying) {
        const vars = (resource.Properties as { Environment: { Variables: Record<string, unknown> } }).Environment.Variables;
        assert.strictEqual(vars[name], expected(name));
      }
    }
  };
  try {
    for (const name of names) delete process.env[name];
    check('TestStackEventGroupsDefault', () => '');
    for (const name of names) process.env[name] = '2026-12-30T08:00:00Z';
    check('TestStackEventGroupsOn', () => '2026-12-30T08:00:00Z');
  } finally {
    for (const [name, value] of original) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});

// Story 16.6 (AD-73 rule 7, contracts 7.2): the Scout filter cap is read by the API Lambda only (it alone creates and restores filters), default '3'.
test('FestgridBackendStack: MAX_SCOUT_FILTERS_FREE_USER is on the API Lambda only, default "3"', () => {
  const original = process.env.MAX_SCOUT_FILTERS_FREE_USER;
  const check = (stackId: string, expected: string) => {
    // The line is not conditional on the stage (a prod synth needs the deploy variables), so the dev stack proves it.
    const template = Template.fromStack(new FestgridBackendStack(new cdk.App(), stackId, { stageName: 'dev' }));
    const carrying = Object.entries(template.findResources('AWS::Lambda::Function')).filter(
      ([, resource]) => 'MAX_SCOUT_FILTERS_FREE_USER' in ((resource.Properties as { Environment?: { Variables?: Record<string, unknown> } }).Environment?.Variables ?? {}),
    );
    assert.strictEqual(carrying.length, 1, 'exactly one Lambda reads the cap');
    assert.ok(carrying[0][0].startsWith('ApiLambda'), 'the API Lambda carries the cap');
    const vars = (carrying[0][1].Properties as { Environment: { Variables: Record<string, unknown> } }).Environment.Variables;
    assert.strictEqual(vars.MAX_SCOUT_FILTERS_FREE_USER, expected);
  };
  try {
    delete process.env.MAX_SCOUT_FILTERS_FREE_USER;
    check('TestStackScoutCapDefault', '3');
    process.env.MAX_SCOUT_FILTERS_FREE_USER = '';
    check('TestStackScoutCapEmpty', '3');
    process.env.MAX_SCOUT_FILTERS_FREE_USER = '5';
    check('TestStackScoutCapSet', '5');
  } finally {
    if (original === undefined) delete process.env.MAX_SCOUT_FILTERS_FREE_USER;
    else process.env.MAX_SCOUT_FILTERS_FREE_USER = original;
  }
});

// Story 15.2 (AD-69 rule 1): Personalized Discovery is off until the owner sets the repository variable DISCOVERY_PERSONALIZATION_ENABLED to
// "true" and redeploys. Only the API Lambda (Query.discovery and its mutations) and the Notifier Lambda (the daily rebuild) carry it.
test('FestgridBackendStack: DISCOVERY_PERSONALIZATION_ENABLED is on the API and Notifier Lambdas only, default "false"', () => {
  const original = process.env.DISCOVERY_PERSONALIZATION_ENABLED;
  const check = (stackId: string, expected: string) => {
    const template = Template.fromStack(new FestgridBackendStack(new cdk.App(), stackId, { stageName: 'dev' }));
    const carrying = Object.entries(template.findResources('AWS::Lambda::Function')).filter(
      ([, resource]) => 'DISCOVERY_PERSONALIZATION_ENABLED' in ((resource.Properties as { Environment?: { Variables?: Record<string, unknown> } }).Environment?.Variables ?? {}),
    );
    assert.strictEqual(carrying.length, 2, 'exactly two Lambdas read the switch');
    for (const prefix of ['ApiLambda', 'NotifierLambda']) {
      assert.ok(carrying.some(([id]) => id.startsWith(prefix)), `${prefix} carries the switch`);
    }
    for (const [, resource] of carrying) {
      const vars = (resource.Properties as { Environment: { Variables: Record<string, unknown> } }).Environment.Variables;
      assert.strictEqual(vars.DISCOVERY_PERSONALIZATION_ENABLED, expected);
    }
  };
  try {
    delete process.env.DISCOVERY_PERSONALIZATION_ENABLED;
    check('TestStackDiscoveryDefault', 'false');
    process.env.DISCOVERY_PERSONALIZATION_ENABLED = '';
    check('TestStackDiscoveryEmpty', 'false');
    process.env.DISCOVERY_PERSONALIZATION_ENABLED = 'true';
    check('TestStackDiscoveryOn', 'true');
  } finally {
    if (original === undefined) delete process.env.DISCOVERY_PERSONALIZATION_ENABLED;
    else process.env.DISCOVERY_PERSONALIZATION_ENABLED = original;
  }
});

// Story 4.2b (AC7): the API Lambda async-invokes the AI Lambda for manual "AI-Assisted
// Correction" extraction. It needs (a) the AI Lambda's function name in its environment, (b) an
// IAM grant for lambda:InvokeFunction scoped to that function, and (c) no automatic async retry
// on the AI Lambda (the job-claim step makes retries pointless and a retry would double-spend a
// Gemini key). Walks the synthesized template by logical ID prefix, per this file's precedent.
test('FestgridBackendStack: apiLambda can async-invoke aiProcessorLambda with retries disabled (Story 4.2b AC7)', () => {
  const app = new cdk.App();
  const stack = new FestgridBackendStack(app, 'TestStack42bInvoke', { stageName: 'dev' });
  const template = Template.fromStack(stack);

  const lambdaFunctions = template.findResources('AWS::Lambda::Function');
  const aiEntry = Object.entries(lambdaFunctions).find(([id]) => id.startsWith('AIProcessorLambda'));
  const apiEntry = Object.entries(lambdaFunctions).find(([id]) => id.startsWith('ApiLambda'));
  assert.ok(aiEntry && apiEntry, 'expected AIProcessorLambda* and ApiLambda* in the template');
  const [aiLogicalId] = aiEntry;

  // (a) env var is a direct Ref to the AI Lambda (its function name)
  const apiEnv = (apiEntry[1].Properties as { Environment: { Variables: Record<string, unknown> } }).Environment.Variables;
  assert.deepStrictEqual(apiEnv.AI_PROCESSOR_FUNCTION_NAME, { Ref: aiLogicalId });

  // (b) a policy on the API Lambda's role grants lambda:InvokeFunction on the AI Lambda's ARN
  const policies = template.findResources('AWS::IAM::Policy');
  const grants = Object.values(policies).flatMap((p) => {
    const statements = (p.Properties as { PolicyDocument: { Statement: any[] } }).PolicyDocument.Statement;
    return statements.filter((st) => {
      const actions = ([] as string[]).concat(st.Action);
      return actions.includes('lambda:InvokeFunction') && JSON.stringify(st.Resource).includes(aiLogicalId);
    });
  });
  assert.ok(grants.length > 0, 'expected an IAM statement granting lambda:InvokeFunction on the AI Lambda');

  // (c) async invoke config: no retries, targeting the AI Lambda
  template.hasResourceProperties('AWS::Lambda::EventInvokeConfig', {
    FunctionName: { Ref: aiLogicalId },
    MaximumRetryAttempts: 0,
  });
});

// Usage-cycle env drift guard: apiLambda reads the per-key AI quota, aiProcessorLambda writes it
// (via callGemini -> recordSuccessfulUsage), and scraperLambda/webhookLambda/apifyWebhookLambda
// gate auto-enqueue on it (fetchCandidateKeys). All must share one API_KEY_USAGE_CYCLE_DAYS --
// an unset var defaults to 30 days, so a Lambda left out silently disagrees with the rest.
// SCRAPER_USAGE_CYCLE_DAYS is the same class of shared value for scraper/usage-store.ts.
test('FestgridBackendStack: every usage-store Lambda gets API_KEY_USAGE_CYCLE_DAYS and SCRAPER_USAGE_CYCLE_DAYS', () => {
  const previous = {
    API_KEY_USAGE_CYCLE_DAYS: process.env.API_KEY_USAGE_CYCLE_DAYS,
    SCRAPER_USAGE_CYCLE_DAYS: process.env.SCRAPER_USAGE_CYCLE_DAYS,
    GEMINI_POSTS_PER_KEY_PER_CYCLE: process.env.GEMINI_POSTS_PER_KEY_PER_CYCLE,
  };
  process.env.API_KEY_USAGE_CYCLE_DAYS = '1';
  process.env.SCRAPER_USAGE_CYCLE_DAYS = '7';
  process.env.GEMINI_POSTS_PER_KEY_PER_CYCLE = '250';

  try {
    const app = new cdk.App();
    const stack = new FestgridBackendStack(app, 'TestStackUsageCycleEnv', { stageName: 'dev' });
    const lambdaFunctions = Template.fromStack(stack).findResources('AWS::Lambda::Function');
    const envOf = (prefix: string) => {
      const entry = Object.entries(lambdaFunctions).find(([logicalId]) => logicalId.startsWith(prefix));
      assert.ok(entry, `expected a "${prefix}*" function in the synthesized template`);
      return entry![1].Properties.Environment.Variables as Record<string, unknown>;
    };

    for (const prefix of ['ApiLambda', 'ScraperLambda', 'AIProcessorLambda', 'Webhook', 'ApifyWebhook']) {
      const env = envOf(prefix);
      assert.strictEqual(env.API_KEY_USAGE_CYCLE_DAYS, '1', `${prefix} should get API_KEY_USAGE_CYCLE_DAYS`);
      assert.strictEqual(env.SCRAPER_USAGE_CYCLE_DAYS, '7', `${prefix} should get SCRAPER_USAGE_CYCLE_DAYS`);
    }

    // The per-key post limit is only read by apiLambda's resolvers.
    assert.strictEqual(envOf('ApiLambda').GEMINI_POSTS_PER_KEY_PER_CYCLE, '250');
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

// IDEA-096: an alert path that does not depend on SES. The metric names and namespace are written by
// apps/backend/src/lib/metrics/emit-metric.ts (its test pins the same strings).
const PROD_ENV = {
  SUPABASE_URL: 'https://example.supabase.co',
  FIREBASE_PROJECT_ID: 'test-project',
  FIREBASE_CLIENT_EMAIL: 'test@example.com',
  SES_FROM_EMAIL_ADDRESS: 'noreply@example.com',
  WEB_APP_BASE_URL: 'https://example.com',
};

function synthProdTemplate(id: string, extraEnv: Record<string, string> = {}): Template {
  return withEnv({ ...PROD_ENV, ...extraEnv }, () => {
    const app = new cdk.App();
    return Template.fromStack(new FestgridBackendStack(app, id, { stageName: 'prod' }));
  });
}

test('FestgridBackendStack: prod has ops alarms that publish to an SNS topic with an e-mail subscription (IDEA-096)', () => {
  const template = synthProdTemplate('TestStackOpsAlerts', { OPS_ALERT_EMAIL: 'owner@example.test' });

  template.resourceCountIs('AWS::SNS::Topic', 1);
  template.hasResourceProperties('AWS::SNS::Subscription', { Protocol: 'email', Endpoint: 'owner@example.test' });
  template.resourceCountIs('AWS::CloudWatch::Alarm', 5);

  const topicActions = [{ Ref: Match.stringLikeRegexp('^OpsAlertsTopic') }];

  template.hasResourceProperties('AWS::CloudWatch::Alarm', {
    AlarmName: 'festgrid-prod-scraper-provider-degraded',
    Namespace: 'FestGrid/Backend',
    MetricName: 'ProviderDegraded',
    Statistic: 'Sum',
    Period: 3600,
    Threshold: 1,
    EvaluationPeriods: 1,
    ComparisonOperator: 'GreaterThanOrEqualToThreshold',
    TreatMissingData: 'notBreaching',
    AlarmActions: topicActions,
  });
  template.hasResourceProperties('AWS::CloudWatch::Alarm', {
    AlarmName: 'festgrid-prod-scraper-provider-recovered',
    Namespace: 'FestGrid/Backend',
    MetricName: 'ProviderRecovered',
    ComparisonOperator: 'GreaterThanOrEqualToThreshold',
    TreatMissingData: 'notBreaching',
    AlarmActions: topicActions,
  });
  // A day with no PostsSaved datapoint at all is the failure, and the OK transition is worth knowing too.
  template.hasResourceProperties('AWS::CloudWatch::Alarm', {
    AlarmName: 'festgrid-prod-no-new-posts-saved-24h',
    Namespace: 'FestGrid/Backend',
    MetricName: 'PostsSaved',
    Statistic: 'Sum',
    Period: 86400,
    Threshold: 1,
    EvaluationPeriods: 1,
    ComparisonOperator: 'LessThanThreshold',
    TreatMissingData: 'breaching',
    AlarmActions: topicActions,
    OKActions: topicActions,
  });
  // Story 15.11 (AD-67 rule 5): one alarm for a daily discovery run that ended with work left.
  template.hasResourceProperties('AWS::CloudWatch::Alarm', {
    AlarmName: 'festgrid-prod-discovery-daily-run-incomplete',
    Namespace: 'FestGrid/Backend',
    MetricName: 'DiscoveryDailyRunIncomplete',
    Statistic: 'Sum',
    Period: 3600,
    Threshold: 1,
    EvaluationPeriods: 1,
    ComparisonOperator: 'GreaterThanOrEqualToThreshold',
    TreatMissingData: 'notBreaching',
    AlarmActions: topicActions,
  });
});

test('FestgridBackendStack: a message in the data-ingestion dead-letter queue alarms the ops topic', () => {
  const template = synthProdTemplate('TestStackIngestionDlqAlarm');
  const [queueId] = Object.keys(
    template.findResources('AWS::SQS::Queue', { Properties: { QueueName: 'festgrid-data-ingestion-queue-dlq-prod' } })
  );
  assert.ok(queueId);

  template.hasResourceProperties('AWS::CloudWatch::Alarm', {
    AlarmName: 'festgrid-prod-data-ingestion-dlq-not-empty',
    Namespace: 'AWS/SQS',
    MetricName: 'ApproximateNumberOfMessagesVisible',
    Dimensions: [{ Name: 'QueueName', Value: { 'Fn::GetAtt': [queueId, 'QueueName'] } }],
    Statistic: 'Maximum',
    Period: 300,
    Threshold: 1,
    EvaluationPeriods: 1,
    ComparisonOperator: 'GreaterThanOrEqualToThreshold',
    TreatMissingData: 'notBreaching',
    AlarmActions: [{ Ref: Match.stringLikeRegexp('^OpsAlertsTopic') }],
  });
});

test('FestgridBackendStack: without OPS_ALERT_EMAIL the prod alarms still exist but nothing is subscribed (IDEA-096)', () => {
  const template = synthProdTemplate('TestStackOpsAlertsNoEmail');

  template.resourceCountIs('AWS::CloudWatch::Alarm', 5);
  template.resourceCountIs('AWS::SNS::Subscription', 0);
});

test('FestgridBackendStack: dev has no ops alarms (IDEA-096)', () => {
  const app = new cdk.App();
  const template = Template.fromStack(new FestgridBackendStack(app, 'TestStackNoOpsAlertsInDev', { stageName: 'dev' }));

  template.resourceCountIs('AWS::CloudWatch::Alarm', 0);
  template.resourceCountIs('AWS::SNS::Topic', 0);
});

// Story 10.1a (AC1, AC3, AC6; AD-53): the job engine's wiring. The API Lambda starts a job on the Scraper Lambda (an invoke
// grant plus its function name), the Scraper Lambda hands a job to the AI-processor Lambda (an invoke grant plus that function
// name; the API Lambda's own grant for a type hosted on the AI-processor already exists, Story 4.2b), both worker Lambdas know
// the run budget and claim TTL, and a 5-minute database-only sweep rule targets the Scraper Lambda in every stage.
test('FestgridBackendStack: the job engine wiring (Story 10.1a)', () => {
  for (const stageName of ['dev', 'prod'] as const) {
    const app = new cdk.App();
    const stack = new FestgridBackendStack(app, `TestStackJobEngine-${stageName}`, { stageName });
    const template = Template.fromStack(stack);

    const lambdaFunctions = template.findResources('AWS::Lambda::Function');
    const find = (prefix: string) => {
      const entry = Object.entries(lambdaFunctions).find(([id]) => id.startsWith(prefix));
      assert.ok(entry, `expected ${prefix}* in the template`);
      return entry!;
    };
    const [scraperId, scraperFn] = find('ScraperLambda');
    const [aiId, aiFn] = find('AIProcessorLambda');
    const [, apiFn] = find('ApiLambda');
    const envOf = (fn: { Properties: unknown }) =>
      (fn.Properties as { Environment: { Variables: Record<string, unknown> } }).Environment.Variables;

    // (a) function names are direct Refs, so a grant without a name (or the reverse) cannot ship
    assert.deepStrictEqual(envOf(apiFn).SCRAPER_FUNCTION_NAME, { Ref: scraperId }, `${stageName}: API -> Scraper name`);
    assert.deepStrictEqual(envOf(scraperFn).AI_PROCESSOR_FUNCTION_NAME, { Ref: aiId }, `${stageName}: Scraper -> AI name`);

    // (b) a policy on the right role grants lambda:InvokeFunction on the target's ARN
    const policies = Object.values(template.findResources('AWS::IAM::Policy')) as Array<{
      Properties: { Roles: unknown; PolicyDocument: { Statement: any[] } };
    }>;
    const grants = (rolePrefix: string, targetId: string) =>
      policies.filter(
        (p) =>
          JSON.stringify(p.Properties.Roles).includes(rolePrefix) &&
          p.Properties.PolicyDocument.Statement.some((st) => {
            const actions = ([] as string[]).concat(st.Action);
            return actions.includes('lambda:InvokeFunction') && JSON.stringify(st.Resource).includes(targetId);
          })
      );
    assert.ok(grants('ApiLambda', scraperId).length > 0, `${stageName}: the API Lambda can invoke the Scraper Lambda`);
    assert.ok(grants('ScraperLambda', aiId).length > 0, `${stageName}: the Scraper Lambda can invoke the AI-processor Lambda`);

    // (c) both worker Lambdas carry the run budget and the claim TTL
    for (const [name, fn] of [['Scraper', scraperFn], ['AIProcessor', aiFn]] as const) {
      assert.equal(envOf(fn).JOB_ATTEMPT_DEADLINE_MS, '150000', `${stageName}: ${name} JOB_ATTEMPT_DEADLINE_MS`);
      assert.equal(envOf(fn).JOB_WORKER_CLAIM_TTL_MINUTES, '5', `${stageName}: ${name} JOB_WORKER_CLAIM_TTL_MINUTES`);
    }

    // (c2) Story 10.3: admission and the subscription cap settings reach the API Lambda and both workers
    for (const [name, fn] of [['API', apiFn], ['Scraper', scraperFn], ['AIProcessor', aiFn]] as const) {
      assert.equal(envOf(fn).MAX_CONCURRENT_JOBS_PER_USER, '3', `${stageName}: ${name} MAX_CONCURRENT_JOBS_PER_USER`);
      assert.equal(envOf(fn).MAX_QUEUED_JOBS_PER_USER, '10', `${stageName}: ${name} MAX_QUEUED_JOBS_PER_USER`);
      assert.equal(envOf(fn).JOB_QUEUE_MAX_WAIT_MINUTES, '30', `${stageName}: ${name} JOB_QUEUE_MAX_WAIT_MINUTES`);
      assert.equal(envOf(fn).MAX_SUBSCRIBED_ACCOUNTS_FREE_USER, '5', `${stageName}: ${name} MAX_SUBSCRIBED_ACCOUNTS_FREE_USER`);
    }
    // (c3) Story 10.4: the Jobs history retention (hide-only) reaches the API Lambda, the only reader of jobs for a client
    assert.equal(envOf(apiFn).JOBS_HISTORY_RETENTION_DAYS, '30', `${stageName}: API JOBS_HISTORY_RETENTION_DAYS`);

    // (c3) Story 10.3: each worker can start a job hosted on itself (resource policy, no Ref cycle) and knows which host it is
    assert.equal(envOf(scraperFn).JOB_HOST_SELF, 'scraper', `${stageName}: Scraper JOB_HOST_SELF`);
    assert.equal(envOf(aiFn).JOB_HOST_SELF, 'ai-processor', `${stageName}: AIProcessor JOB_HOST_SELF`);
    const selfPermissions = Object.values(template.findResources('AWS::Lambda::Permission')) as Array<{
      Properties: { Action: string; FunctionName: { 'Fn::GetAtt': string[] }; Principal: { 'Fn::GetAtt': string[] } };
    }>;
    for (const [targetId, rolePrefix] of [[scraperId, 'ScraperLambda'], [aiId, 'AIProcessorLambda']] as const) {
      assert.ok(
        selfPermissions.some(
          (p) =>
            p.Properties.Action === 'lambda:InvokeFunction' &&
            p.Properties.FunctionName['Fn::GetAtt'][0] === targetId &&
            p.Properties.Principal['Fn::GetAtt'][0].startsWith(rolePrefix) &&
            p.Properties.Principal['Fn::GetAtt'][0].includes('ServiceRole')
        ),
        `${stageName}: the ${rolePrefix} role may invoke its own function`
      );
    }

    // (d) the 5-minute, database-only job sweep targets the Scraper Lambda in every stage
    template.hasResourceProperties('AWS::Events::Rule', {
      ScheduleExpression: 'rate(5 minutes)',
      Targets: Match.arrayWith([
        Match.objectLike({
          Arn: { 'Fn::GetAtt': Match.arrayWith([scraperId]) },
          Input: JSON.stringify({ jobType: 'job-engine-sweep' }),
        }),
      ]),
    });
  }
});

// Story 10.2: the post-scraper provider order reaches the Scraper Lambda (which holds both vendor tokens), and only when set,
// so an unset variable leaves the code default (brightdata,apify, owner decision 2026-11-11, PRD OI-1) in force.
test('FestgridBackendStack: POST_SCRAPER_PROVIDER_ORDER is passed to the Scraper Lambda only when set (Story 10.2)', () => {
  const saved = process.env.POST_SCRAPER_PROVIDER_ORDER;
  const scraperEnv = (value: string | undefined) => {
    if (value === undefined) delete process.env.POST_SCRAPER_PROVIDER_ORDER;
    else process.env.POST_SCRAPER_PROVIDER_ORDER = value;
    const template = Template.fromStack(new FestgridBackendStack(new cdk.App(), `TestStackPostOrder${value ?? 'Unset'}`.replace(/[^A-Za-z0-9]/g, ''), { stageName: 'dev' }));
    const entry = Object.entries(template.findResources('AWS::Lambda::Function')).find(([id]) => id.startsWith('ScraperLambda'));
    assert.ok(entry, 'ScraperLambda in the template');
    return (entry![1] as { Properties: { Environment: { Variables: Record<string, unknown> } } }).Properties.Environment.Variables;
  };
  try {
    assert.equal(scraperEnv('apify,brightdata').POST_SCRAPER_PROVIDER_ORDER, 'apify,brightdata');
    assert.equal('POST_SCRAPER_PROVIDER_ORDER' in scraperEnv(undefined), false);
  } finally {
    if (saved === undefined) delete process.env.POST_SCRAPER_PROVIDER_ORDER;
    else process.env.POST_SCRAPER_PROVIDER_ORDER = saved;
  }
});

// Story 10.6: the re-extract refresh budget reaches the Scraper Lambda (where the refresh phase runs) only when set.
test('FestgridBackendStack: REEXTRACT_REFRESH_BUDGET_MS is passed to the Scraper Lambda only when set (Story 10.6)', () => {
  const saved = process.env.REEXTRACT_REFRESH_BUDGET_MS;
  const scraperEnv = (value: string | undefined) => {
    if (value === undefined) delete process.env.REEXTRACT_REFRESH_BUDGET_MS;
    else process.env.REEXTRACT_REFRESH_BUDGET_MS = value;
    const template = Template.fromStack(new FestgridBackendStack(new cdk.App(), `TestStackReextractBudget${value ?? 'Unset'}`.replace(/[^A-Za-z0-9]/g, ''), { stageName: 'dev' }));
    const entry = Object.entries(template.findResources('AWS::Lambda::Function')).find(([id]) => id.startsWith('ScraperLambda'));
    assert.ok(entry, 'ScraperLambda in the template');
    return (entry![1] as { Properties: { Environment: { Variables: Record<string, unknown> } } }).Properties.Environment.Variables;
  };
  try {
    assert.equal(scraperEnv('90000').REEXTRACT_REFRESH_BUDGET_MS, '90000');
    assert.equal('REEXTRACT_REFRESH_BUDGET_MS' in scraperEnv(undefined), false);
  } finally {
    if (saved === undefined) delete process.env.REEXTRACT_REFRESH_BUDGET_MS;
    else process.env.REEXTRACT_REFRESH_BUDGET_MS = saved;
  }
});

// Story 10.5: the snapshot wait bound reaches the Scraper Lambda only when set (the code default is 480 minutes).
test('FestgridBackendStack: BRIGHTDATA_SNAPSHOT_MAX_WAIT_MINUTES is passed to the Scraper Lambda only when set (Story 10.5)', () => {
  const saved = process.env.BRIGHTDATA_SNAPSHOT_MAX_WAIT_MINUTES;
  const scraperEnv = (value: string | undefined) => {
    if (value === undefined) delete process.env.BRIGHTDATA_SNAPSHOT_MAX_WAIT_MINUTES;
    else process.env.BRIGHTDATA_SNAPSHOT_MAX_WAIT_MINUTES = value;
    const template = Template.fromStack(new FestgridBackendStack(new cdk.App(), `TestStackSnapWait${value ?? 'Unset'}`.replace(/[^A-Za-z0-9]/g, ''), { stageName: 'dev' }));
    const entry = Object.entries(template.findResources('AWS::Lambda::Function')).find(([id]) => id.startsWith('ScraperLambda'));
    assert.ok(entry, 'ScraperLambda in the template');
    return (entry![1] as { Properties: { Environment: { Variables: Record<string, unknown> } } }).Properties.Environment.Variables;
  };
  try {
    assert.equal(scraperEnv('240').BRIGHTDATA_SNAPSHOT_MAX_WAIT_MINUTES, '240');
    assert.equal('BRIGHTDATA_SNAPSHOT_MAX_WAIT_MINUTES' in scraperEnv(undefined), false);
  } finally {
    if (saved === undefined) delete process.env.BRIGHTDATA_SNAPSHOT_MAX_WAIT_MINUTES;
    else process.env.BRIGHTDATA_SNAPSHOT_MAX_WAIT_MINUTES = saved;
  }
});

// Story 10.6 review: the moderator re-extract declares its own per-run cap (`REEXTRACT_POST_ATTEMPT_CAP_MS`, packages/domain). Both host
// Lambdas run a phase of it, so the cap must stay safely under BOTH Lambda timeouts, or a run could be killed by the platform before the
// engine ends it (and the face blur of phase 2 would be told it has time it does not have).
test('FestgridBackendStack: the re-extract job type\'s per-run cap fits under the Scraper and AI-processor Lambda timeouts (Story 10.6)', () => {
  const source = fs.readFileSync(path.resolve(__dirname, '../../../packages/domain/src/jobs/reextract-post.ts'), 'utf8');
  const match = /REEXTRACT_POST_ATTEMPT_CAP_MS\s*=\s*(\d+)\s*\*\s*1000/.exec(source);
  assert.ok(match, 'REEXTRACT_POST_ATTEMPT_CAP_MS is declared in seconds times 1000');
  const capSeconds = Number(match![1]);
  const template = Template.fromStack(new FestgridBackendStack(new cdk.App(), 'TestStackReextractCap', { stageName: 'dev' }));
  const functions = template.findResources('AWS::Lambda::Function');
  for (const prefix of ['ScraperLambda', 'AIProcessorLambda']) {
    const entry = Object.entries(functions).find(([id]) => id.startsWith(prefix));
    assert.ok(entry, `${prefix} in the template`);
    const timeout = (entry![1] as { Properties: { Timeout: number } }).Properties.Timeout;
    assert.ok(timeout >= capSeconds + 20, `${prefix} has a ${timeout} s timeout; the re-extract run cap is ${capSeconds} s and the engine needs 20 s after it for its final writes`);
  }
});

// Story 12.4 (AD-57 Rule 3, owner decision G2): the event-link id key is a CDK-generated secret, read by the API Lambda only.
test('FestgridBackendStack: the link-id HMAC secret is generated by CDK and wired to the API Lambda only (Story 12.4)', () => {
  const resources = synthResources('TestStackLinkIdSecret');

  const secrets = Object.entries(resources).filter(([, r]) => r.Type === 'AWS::SecretsManager::Secret');
  assert.strictEqual(secrets.length, 10);
  const [secretLogicalId, secret] = secrets.find(([logicalId]) => logicalId.startsWith('LinkIdHmacSecret')) ?? [];
  assert.ok(secretLogicalId && secret, 'expected a LinkIdHmacSecret');
  assert.strictEqual(secret.Properties?.Name, 'festgrid-link-id-hmac-dev');
  assert.ok(secret.Properties?.GenerateSecretString, 'the value is generated by Secrets Manager');
  assert.ok(!('SecretString' in (secret.Properties ?? {})), 'no literal value in the template');

  for (const [logicalId, r] of Object.entries(resources)) {
    if (r.Type !== 'AWS::Lambda::Function') continue;
    const env = (r.Properties?.Environment as { Variables?: Record<string, unknown> } | undefined)?.Variables ?? {};
    const readsIt = policyStatementsFor(resources, [logicalId, r][1]).some((stmt) => {
      const actions = Array.isArray(stmt.Action) ? stmt.Action : [stmt.Action];
      return actions.includes('secretsmanager:GetSecretValue') && JSON.stringify(stmt.Resource).includes(secretLogicalId);
    });
    if (logicalId.startsWith('ApiLambda')) {
      const reference = JSON.stringify(env.LINK_ID_HMAC_SECRET ?? '');
      assert.ok(reference.includes('secretsmanager') && reference.includes('LinkIdHmacSecret'), 'the API Lambda reads LINK_ID_HMAC_SECRET from the secret');
      assert.ok(readsIt, 'the API Lambda role can read the secret');
    } else {
      assert.ok(!('LINK_ID_HMAC_SECRET' in env), `${logicalId} must not hold LINK_ID_HMAC_SECRET`);
      assert.ok(!readsIt, `${logicalId} must not be able to read the link-id secret`);
    }
  }
});

// Story 0.57 (AD-7): the proxy secret and the IP-hash key are CDK-generated secrets, read by the API Lambda only.
for (const [prefix, secretName, envVar] of [
  ['GraphqlProxySecret', 'festgrid-graphql-proxy-dev', 'GRAPHQL_PROXY_SECRET'],
  ['ClientIpHmacSecret', 'festgrid-client-ip-hmac-dev', 'CLIENT_IP_HMAC_SECRET'],
] as const) {
  test(`FestgridBackendStack: ${prefix} is generated by CDK and wired to the API Lambda only (Story 0.57)`, () => {
    const resources = synthResources(`TestStack${prefix}`);
    const secrets = Object.entries(resources).filter(([, r]) => r.Type === 'AWS::SecretsManager::Secret');
    const [secretLogicalId, secret] = secrets.find(([logicalId]) => logicalId.startsWith(prefix)) ?? [];
    assert.ok(secretLogicalId && secret, `expected a ${prefix}`);
    assert.strictEqual(secret.Properties?.Name, secretName);
    assert.ok(secret.Properties?.GenerateSecretString, 'the value is generated by Secrets Manager');
    assert.ok(!('SecretString' in (secret.Properties ?? {})), 'no literal value in the template');

    for (const [logicalId, r] of Object.entries(resources)) {
      if (r.Type !== 'AWS::Lambda::Function') continue;
      const env = (r.Properties?.Environment as { Variables?: Record<string, unknown> } | undefined)?.Variables ?? {};
      const readsIt = policyStatementsFor(resources, [logicalId, r][1]).some((stmt) => {
        const actions = Array.isArray(stmt.Action) ? stmt.Action : [stmt.Action];
        return actions.includes('secretsmanager:GetSecretValue') && JSON.stringify(stmt.Resource).includes(secretLogicalId);
      });
      if (logicalId.startsWith('ApiLambda')) {
        const reference = JSON.stringify(env[envVar] ?? '');
        assert.ok(reference.includes('secretsmanager') && reference.includes(prefix), `the API Lambda reads ${envVar} from the secret`);
        assert.ok(readsIt, 'the API Lambda role can read the secret');
      } else {
        assert.ok(!(envVar in env), `${logicalId} must not hold ${envVar}`);
        assert.ok(!readsIt, `${logicalId} must not be able to read ${prefix}`);
      }
    }
  });
}

// 2026-12-04: the API Lambda sat at the 128 MB default (cold REPORT lines: Max Memory Used 128 MB,
// daily median cold total about 4.5-13 s) while valid /go/ links answered 503.
for (const stageName of ['dev', 'prod'] as const) {
  test(`FestgridBackendStack: ${stageName} apiLambda has an explicit 1024 MB MemorySize and keeps its 28s timeout`, () => {
    const id = `TestStackApiMemory-${stageName}`;
    // A prod synth needs the prod env; synthProdTemplate sets and restores it, so this test also passes alone.
    const template =
      stageName === 'prod' ? synthProdTemplate(id) : Template.fromStack(new FestgridBackendStack(new cdk.App(), id, { stageName }));
    const entry = Object.entries(template.findResources('AWS::Lambda::Function')).find(([logicalId]) =>
      logicalId.startsWith('ApiLambda')
    );
    assert.ok(entry, 'expected an "ApiLambda*" function in the synthesized template');
    const props = entry[1].Properties as Record<string, unknown>;

    assert.strictEqual(props.MemorySize, 1024);
    assert.strictEqual(props.Timeout, 28, 'the 28s timeout, under the 29s of API Gateway, is unchanged');
    assert.strictEqual(props.Architectures, undefined);
  });
}

// Story 15.11 (AD-67 rules 1 and 5): the daily discovery rebuild. Cron strings are pinned here because the CDK package cannot import
// `daily-rebuild.ts`; that file's constants (04:30, 05:30, 05:55) pin the same times.
const DISCOVERY_REBUILD_INPUT = JSON.stringify({ jobType: 'discovery-rebuild' });

function discoveryRebuildRules(template: Template): Array<Record<string, any>> {
  return Object.values(template.findResources('AWS::Events::Rule'))
    .map((r) => r.Properties as Record<string, any>)
    .filter((p) => (p.Targets as Array<{ Input?: string }>).some((t) => t.Input === DISCOVERY_REBUILD_INPUT));
}

test('FestgridBackendStack: prod has two discovery rebuild rules for the Notifier, with the exact payload and no retry (Story 15.11 AC 2)', () => {
  const rules = discoveryRebuildRules(synthProdTemplate('TestStackDiscoveryRebuildProd'));
  assert.deepStrictEqual(rules.map((r) => r.ScheduleExpression).sort(), ['cron(0/5 5 * * ? *)', 'cron(30/5 4 * * ? *)']);
  for (const rule of rules) {
    assert.strictEqual(rule.Targets.length, 1);
    const target = rule.Targets[0];
    assert.strictEqual(target.Input, DISCOVERY_REBUILD_INPUT, 'the payload is exactly { jobType } and nothing else');
    assert.ok(String(JSON.stringify(target.Arn)).includes('NotifierLambda'), 'the target is the Notifier');
    assert.deepStrictEqual(target.RetryPolicy, { MaximumRetryAttempts: 0 });
  }
});

for (const stageName of ['dev', 'staging'] as const) {
  test(`FestgridBackendStack: ${stageName} has no discovery rebuild rule and 4 rules in all (Story 15.11 AC 2)`, () => {
    const template = Template.fromStack(new FestgridBackendStack(new cdk.App(), `TestStackDiscoveryRebuild-${stageName}`, { stageName }));
    assert.strictEqual(discoveryRebuildRules(template).length, 0);
    template.resourceCountIs('AWS::Events::Rule', 4);
    template.hasResourceProperties('AWS::Events::Rule', { ScheduleExpression: 'cron(15 3 * * ? *)' });
  });
}

test('FestgridBackendStack: the Notifier has 1024 MB, keeps 300 s, reads the ingestion queue depth only (Story 15.11 AC 9)', () => {
  const template = Template.fromStack(new FestgridBackendStack(new cdk.App(), 'TestStackNotifierDepth', { stageName: 'dev' }));
  const entry = Object.entries(template.findResources('AWS::Lambda::Function')).find(([id]) => id.startsWith('NotifierLambda'));
  assert.ok(entry, 'expected a NotifierLambda');
  const props = entry[1].Properties as { MemorySize?: number; Timeout?: number; Environment: { Variables: Record<string, unknown> } };
  assert.strictEqual(props.MemorySize, 1024);
  assert.strictEqual(props.Timeout, 300);
  const queueUrl = props.Environment.Variables.DATA_INGESTION_QUEUE_URL as { Ref: string };
  assert.ok(queueUrl?.Ref?.startsWith('DataIngestionQueue'), 'DATA_INGESTION_QUEUE_URL is a Ref to the ingestion queue');
  assert.ok('DISCOVERY_PERSONALIZATION_ENABLED' in props.Environment.Variables, 'the switch stays on the Notifier');

  const resources = template.toJSON().Resources as Record<string, { Type: string; Properties?: any }>;
  const roleId = Object.keys(resources).find((id) => /^NotifierLambda.*ServiceRole[0-9A-F]+$/.test(id));
  assert.ok(roleId);
  const actions: string[] = [];
  for (const r of Object.values(resources)) {
    if (r.Type !== 'AWS::IAM::Policy') continue;
    if (!JSON.stringify(r.Properties.Roles).includes(roleId)) continue;
    for (const st of r.Properties.PolicyDocument.Statement) {
      if (!JSON.stringify(st.Resource ?? '').includes('DataIngestionQueue')) continue;
      actions.push(...[st.Action].flat());
    }
  }
  assert.deepStrictEqual(actions, ['sqs:GetQueueAttributes'], 'no receive, delete or send on the queue');
});

// Optional remote execution of the backend ports (PORTS_MODE, PORTS_FN). The function name below is made up.
const PORTS_TEST_FN = 'fictional-worker-prod';
const PORTS_PROD_ENV = {
  SUPABASE_URL: 'https://example.supabase.co',
  FIREBASE_PROJECT_ID: 'test-project',
  FIREBASE_CLIENT_EMAIL: 'test@example.com',
  SES_FROM_EMAIL_ADDRESS: 'noreply@example.com',
  WEB_APP_BASE_URL: 'https://example.com',
};

function synthWithPorts(id: string, vars: { PORTS_MODE?: string; PORTS_FN?: string }, stageName: 'dev' | 'prod' = 'prod'): Record<string, Resource> {
  const wanted: Record<string, string | undefined> = { ...PORTS_PROD_ENV, PORTS_MODE: vars.PORTS_MODE, PORTS_FN: vars.PORTS_FN };
  const saved = Object.fromEntries(Object.keys(wanted).map((key) => [key, process.env[key]]));
  const apply = (values: Record<string, string | undefined>) => {
    for (const [key, value] of Object.entries(values)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  };
  apply(wanted);
  try {
    return synthResources(id, stageName);
  } finally {
    apply(saved);
  }
}

const portsEnv = (resources: Record<string, Resource>, prefix: string) => {
  const variables = (lambdaByPrefix(resources, prefix)[1].Properties?.Environment as { Variables: Record<string, unknown> }).Variables;
  return { mode: variables.PORTS_MODE, fn: variables.PORTS_FN };
};

/** Logical ids of the functions whose role may invoke the named function. */
function portsInvokers(resources: Record<string, Resource>): string[] {
  return Object.entries(resources)
    .filter(([, r]) => r.Type === 'AWS::Lambda::Function')
    .filter(([, r]) => {
      const role = (r.Properties?.Role as { 'Fn::GetAtt'?: [string, string] } | undefined)?.['Fn::GetAtt'];
      return role !== undefined && policyStatementsFor(resources, r).some((stmt) => JSON.stringify(stmt.Resource).includes(PORTS_TEST_FN));
    })
    .map(([logicalId]) => logicalId.replace(/Lambdaprod.*/, ''))
    .sort();
}

for (const mode of ['compare', 'remote']) {
  test(`FestgridBackendStack: PORTS_MODE=${mode} sets both variables on the three port Lambdas and lets only them invoke the function`, () => {
    const resources = synthWithPorts(`TestStackPorts-${mode}`, { PORTS_MODE: mode, PORTS_FN: PORTS_TEST_FN });
    for (const prefix of ['ApiLambda', 'AIProcessorLambda', 'IngestorLambda']) {
      assert.deepStrictEqual(portsEnv(resources, prefix), { mode, fn: PORTS_TEST_FN }, prefix);
      const grants = policyStatementsFor(resources, lambdaByPrefix(resources, prefix)[1]).filter((stmt) =>
        JSON.stringify(stmt.Resource).includes(PORTS_TEST_FN)
      );
      assert.strictEqual(grants.length, 1, prefix);
      assert.strictEqual(grants[0]!.Action, 'lambda:InvokeFunction');
      assert.match(JSON.stringify(grants[0]!.Resource), new RegExp(`:lambda:.*:function:${PORTS_TEST_FN}"`));
      assert.ok(!JSON.stringify(grants[0]!.Resource).includes('*'), 'the one function, no wildcard');
    }
    assert.deepStrictEqual(portsInvokers(resources), ['AIProcessor', 'Api', 'Ingestor']);
    const withVariable = Object.entries(resources).filter(([, r]) => JSON.stringify(r.Properties?.Environment ?? {}).includes('PORTS_'));
    assert.strictEqual(withVariable.length, 3);
  });
}

test('FestgridBackendStack: with PORTS_MODE off or unset no Lambda gets a variable; the grant follows the name', () => {
  for (const [index, mode] of [undefined, '', 'off'].entries()) {
    const named = synthWithPorts(`TestStackPortsOff-${index}`, { PORTS_MODE: mode, PORTS_FN: PORTS_TEST_FN });
    assert.ok(!JSON.stringify(named).includes('PORTS_'));
    assert.deepStrictEqual(portsInvokers(named), ['AIProcessor', 'Api', 'Ingestor']);
  }
  const unnamed = synthWithPorts('TestStackPortsUnnamed', {});
  assert.ok(!JSON.stringify(unnamed).includes('PORTS_'));
  assert.ok(!JSON.stringify(unnamed).includes(PORTS_TEST_FN));
});

test('FestgridBackendStack: outside prod neither the variables nor the grant exist', () => {
  const resources = synthWithPorts('TestStackPortsDev', { PORTS_MODE: 'remote', PORTS_FN: PORTS_TEST_FN }, 'dev');
  assert.ok(!JSON.stringify(resources).includes('PORTS_'));
  assert.ok(!JSON.stringify(resources).includes(PORTS_TEST_FN));
});

test('FestgridBackendStack: an unknown PORTS_MODE, or a mode without a function name, fails synth', () => {
  assert.throws(() => synthWithPorts('TestStackPortsBadMode', { PORTS_MODE: 'on', PORTS_FN: PORTS_TEST_FN }), /PORTS_MODE must be/);
  assert.throws(() => synthWithPorts('TestStackPortsNoName1', { PORTS_MODE: 'compare' }), /needs PORTS_FN/);
  assert.throws(() => synthWithPorts('TestStackPortsNoName2', { PORTS_MODE: 'remote', PORTS_FN: '' }), /needs PORTS_FN/);
});
