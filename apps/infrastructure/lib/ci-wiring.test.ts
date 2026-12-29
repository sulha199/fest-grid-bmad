import { test } from 'node:test';
import assert from 'node:assert';
import * as fs from 'node:fs';
import * as path from 'node:path';

// Story 0.i3z: the invariant-sweep suite runs in CI, and a red CI run keeps a change from shipping.
//
// What a repository file CAN pin, this test pins:
//   - the two CI check names that Vercel's Deployment Checks and a GitHub ruleset match by
//     (SETUP_WALKTHROUGH.md: "so do not rename it") stay, now on AGGREGATOR jobs (`ci`, `e2e`) that run
//     always and pass only if every job they need succeeded (a skipped one counts only for a
//     documentation-only pull request); a rename silently drops the requirement;
//   - the tests are split over parallel jobs (lint-build, workspace-tests, infrastructure-tests, 4 backend
//     shards, 3 e2e-run shards) and
//     together still cover every package, including this package's tests (the invariant sweep, the
//     Lambda-timeout check, the IAM-grant walker);
//   - the workspace `test` script does not exclude this package;
//   - a pull request to master triggers the workflow, so the checks exist on a PR to be required;
//   - the database migration and the AWS deploy wait for the aggregators AND every test job, and a push to
//     master is never treated as documentation-only;
//   - the backend shard plan covers every backend test file exactly once;
//   - turbo's undeclared-input guard runs outside turbo (scripts/turbo-inputs.test.mjs).
//
// What it cannot pin: whether GitHub refuses to MERGE a pull request while those checks are red.
// That is the `protect-master` ruleset's "Require status checks to pass" rule, a repository setting.
// Today the ruleset requires a pull request and a code owner's approval on protected paths, and blocks
// force pushes and deletion; it does not list status checks (CODEOWNERS, AD-45 Rule 7). The repository
// admin role also bypasses a ruleset inside a pull request, so even a required check does not bind the
// owner's own token.

const repoRoot = path.resolve(__dirname, '../../..');
const workflow = fs.readFileSync(path.join(repoRoot, '.github/workflows/ci.yml'), 'utf8');
const rootPackage = JSON.parse(fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8')) as { scripts: Record<string, string> };
const infraPackage = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../package.json'), 'utf8')) as {
  name: string;
  scripts: Record<string, string>;
};

/** The text of one job: from its `  <id>:` line to the next job (jobs sit at two-space indent). */
function jobBlock(jobId: string): string {
  const lines = workflow.split('\n');
  const start = lines.findIndex((line) => line === `  ${jobId}:`);
  assert.ok(start >= 0, `ci.yml has no job "${jobId}"`);
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    if (/^ {2}[A-Za-z0-9_-]+:\s*$/.test(lines[i])) {
      end = i;
      break;
    }
  }
  return lines.slice(start, end).join('\n');
}

function needsOf(jobId: string): string[] {
  const match = jobBlock(jobId).match(/^ {4}needs:\s*\[([^\]]*)\]/m);
  assert.ok(match, `job "${jobId}" has no \`needs: [...]\``);
  return match[1].split(',').map((entry) => entry.trim()).filter(Boolean);
}

/** Every job a green deploy must have waited for. */
const TEST_JOBS = ['changes', 'lint-build', 'workspace-tests', 'infrastructure-tests', 'backend-tests', 'e2e-run'];

test('CI wiring (Story 0.i3z): the checks keep the names a ruleset and Vercel match by', () => {
  assert.match(jobBlock('ci'), /^ {4}name: Continuous Integration$/m);
  assert.match(jobBlock('e2e'), /^ {4}name: End-to-End Tests$/m);
});

test('CI wiring (Story 0.i3z): a pull request to master triggers the workflow', () => {
  const triggers = workflow.slice(0, workflow.indexOf('\njobs:'));
  assert.match(triggers, /^ {2}pull_request:\s*\n {4}branches:\s*\n {6}- master$/m);
});

test('CI wiring (CI speed-up): the aggregators run always and fail unless every needed job succeeded', () => {
  for (const [jobId, needed] of [
    ['ci', ['changes', 'lint-build', 'workspace-tests', 'infrastructure-tests', 'backend-tests']],
    ['e2e', ['changes', 'e2e-run']],
  ] as const) {
    const job = jobBlock(jobId);
    assert.match(job, /^ {4}if: always\(\)$/m, `${jobId} must run even when a needed job failed or was skipped`);
    assert.match(job, /^ {10}NEEDS: \$\{\{ toJSON\(needs\) \}\}$/m, `${jobId} must read the results of its needs`);
    const needs = needsOf(jobId);
    for (const need of needed) assert.ok(needs.includes(need), `${jobId} must need ${need}, found [${needs.join(', ')}]`);
    assert.match(job, /exit 1/, `${jobId} must exit non-zero on a bad result`);
    // A skipped job may pass only on a documentation-only pull request (`code` false), never in the success-only list.
    assert.match(job, /"success","skipped"|"skipped" \]/, `${jobId} must spell out the one case where skipped is accepted`);
  }
  assert.doesNotMatch(jobBlock('ci'), /run: pnpm/, 'the aggregator runs no tests itself');
});

test('CI wiring (CI speed-up): the test jobs are skipped only through the change detector', () => {
  for (const jobId of ['lint-build', 'workspace-tests', 'infrastructure-tests', 'backend-tests', 'e2e-run']) {
    const job = jobBlock(jobId);
    assert.match(job, /^ {4}needs: \[changes\]$/m, `${jobId} must wait for change detection`);
    assert.match(job, /^ {4}if: needs\.changes\.outputs\.code == 'true'$/m, `${jobId} may be skipped only when change detection says documentation-only`);
  }
  const changes = jobBlock('changes');
  assert.doesNotMatch(changes, /^ {4}needs:/m);
  // Fail closed: only a pull request that is a merge commit can be documentation-only; a push never is.
  assert.match(changes, /\[ "\$EVENT_NAME" = "pull_request" \]/, 'only a pull_request event can be documentation-only');
  assert.match(changes, /^ {10}fetch-depth: 2$/m);
  assert.match(changes, /code=true\n/, 'the default must be code=true');
  // Paths that must never be treated as documentation: docs/badges is read by the badge check.
  assert.match(changes, /grep -E '\^docs\/badges\/'/, 'docs/badges/ must count as code');
  assert.doesNotMatch(changes, /\.github|scripts\/|turbo|package\.json/, 'config and scripts are never documentation');
});

test('CI wiring (CI speed-up): lint, build and the skew check live in the Lint and Build job', () => {
  const job = jobBlock('lint-build');
  assert.match(job, /^ {8}run: pnpm run lint$/m, 'the lint-build job must run `pnpm run lint`');
  assert.match(job, /^ {8}run: pnpm run build$/m, 'the lint-build job must run `pnpm run build`');
});

test('CI wiring (CI speed-up): every package except the backend is tested in two jobs, with the gates kept', () => {
  const job = jobBlock('workspace-tests');
  assert.match(job, /run: pnpm exec turbo run test --filter='!backend' --filter='!infrastructure' --filter='!@festgrid\/ai-dev-orchestrator'$/m);
  // The infrastructure package (about 9 minutes) is excluded here only because its own job runs it.
  const infra = jobBlock('infrastructure-tests');
  assert.match(infra, new RegExp(`^ {8}run: pnpm exec turbo run test --filter=${infraPackage.name}$`, 'm'));
  assert.match(infra, /turbo run build --filter='backend\^\.\.\.'/, 'esbuild bundles the backend, which needs its built dependencies');
  assert.ok(infra.indexOf("turbo run build --filter='backend^...'") < infra.indexOf(`turbo run test --filter=${infraPackage.name}`));
  assert.match(job, /^ {8}run: pnpm run test:a11y$/m, 'the accessibility audit must stay');
  assert.match(job, /^ {8}run: node scripts\/coverage-badge\.mjs --check$/m, 'the coverage badge check must stay');
  assert.match(job, /postgres:16/, 'the workspace job has its own database');
  assert.match(job, /pnpm --filter @festgrid\/database run migrate/);
  assert.match(job, /pnpm --filter @festgrid\/database run seed/);
  assert.ok(
    job.indexOf("turbo run build --filter='@festgrid/database^...' --filter='backend^...'") > 0 &&
      job.indexOf("turbo run build --filter='@festgrid/database^...' --filter='backend^...'") < job.indexOf('run seed'),
    'the seed needs built workspace packages, so they must be built before it',
  );
});

test('CI wiring (CI speed-up): the backend tests run in 4 shards, each with its own database and the ratchet wrapper', () => {
  const job = jobBlock('backend-tests');
  assert.match(job, /^ {8}shard: \[1, 2, 3, 4\]$/m, 'the matrix must be shards 1 to 4');
  assert.match(job, /^ {10}fail-fast: false$|^ {6}fail-fast: false$/m, 'one red shard must not cancel the others');
  assert.match(job, /^ {10}TEST_SHARD: \$\{\{ matrix\.shard \}\}\/4$/m, 'the shard count in TEST_SHARD must equal the matrix size');
  assert.match(job, /^ {8}run: pnpm --filter backend run test$/m, 'a shard runs the backend test script (the ratchet wrapper)');
  assert.match(job, /^ {6}postgres:$/m, 'each shard needs its own Postgres service');
  assert.match(job, /pnpm --filter @festgrid\/database run migrate/);
  assert.match(job, /pnpm --filter @festgrid\/database run seed/);
  assert.match(job, /turbo run build --filter='backend\^\.\.\.'/);
  const script = fs.readFileSync(path.join(repoRoot, 'apps/backend/package.json'), 'utf8');
  assert.match(script, /"test": "cross-env NODE_ENV=test tsx scripts\/run-tests-with-row-count-ratchet\.ts"/);
});

test('CI wiring (Story 0.i3z): the workspace test script reaches the infrastructure tests', () => {
  assert.match(rootPackage.scripts.test, /^turbo run test\b/, 'the root `test` script must run `turbo run test`');
  assert.ok(
    !rootPackage.scripts.test.includes(`!${infraPackage.name}`),
    `the root \`test\` script excludes ${infraPackage.name}, so the invariant sweep would stop running in CI`,
  );
  assert.match(infraPackage.scripts.test, /lib\/\*\*\/\*\.test\.ts/, `${infraPackage.name}'s \`test\` script must glob lib/**/*.test.ts`);
});

// Backlog ID rules (backlog-spec.md §4, check 17). The job must keep running the unit tests and
// `--only 17` with full git history, and must stay standalone: no `needs` and no `paths:` filter, so a
// board typo cannot hold up the migration or deploy and a required check never waits on a skipped run.
test('CI wiring (backlog IDs): the Backlog IDs job runs check 17 with full history and gates nothing else', () => {
  const job = jobBlock('backlog-ids');
  assert.match(job, /^ {4}name: Backlog IDs$/m);
  assert.match(job, /^ {10}fetch-depth: 0$/m, 'the job needs full history for origin/master and the merge-base');
  assert.match(job, /^ {8}run: python -m unittest discover -s scripts\/tests -t scripts -v$/m);
  assert.match(job, /^ {8}run: python scripts\/backlog-check\.py --only 17$/m);
  assert.doesNotMatch(job, /^ {4}needs:/m, 'the job must not wait on another job');
  assert.doesNotMatch(job, /^ {4}if:/m, 'the job must always run, so a required check never hangs pending');
  assert.doesNotMatch(workflow.slice(0, workflow.indexOf('\njobs:')), /\bpaths:/, 'a paths filter would skip the job');
  for (const jobId of ['db-migrate', 'deploy-infrastructure']) {
    assert.ok(!needsOf(jobId).includes('backlog-ids'), `job "${jobId}" must not wait on backlog-ids`);
  }
});

// Story 0.56: the web/API skew check. Depth 2 gives the merge commit's two parents; the step runs on a pull
// request only (the condition sits on the step, never on the job, so the job names and the push run stay as
// they are) and passes --require-merge-commit so that dropping the rule is a red test, not a silent change.
// Since the CI speed-up the step sits in the lint-build job (it needs the build's codegen output).
test('CI wiring (Story 0.56): the lint-build job runs the GraphQL skew check on pull requests with depth 2 and the merge-commit rule', () => {
  const job = jobBlock('lint-build');
  const checkout = job.match(/- name: Checkout Repository\n\s+uses: actions\/checkout@v4\n((?: {8,}[^\n]*\n?)*)/);
  assert.ok(checkout, 'the lint-build job has a checkout step');
  assert.match(checkout[1], /^ {10}fetch-depth: 2$/m, 'the checkout needs fetch-depth: 2 so HEAD^1 and HEAD^2 exist');

  const step = job.match(/^ {6}- name: [^\n]*\n(?: {8}[^\n]*\n?)*?^ {8}run: pnpm --filter web run check:graphql-skew[^\n]*$/m);
  assert.ok(step, 'the lint-build job must run `pnpm --filter web run check:graphql-skew`');
  assert.match(step[0], /^ {8}if: github\.event_name == 'pull_request'$/m, 'the step runs on pull requests only');
  assert.match(step[0], /--require-merge-commit/, 'the step must pass --require-merge-commit');
});

test('CI wiring (Story 0.i3z): a red check stops the database migration and the AWS deploy', () => {
  for (const jobId of ['db-migrate', 'deploy-infrastructure']) {
    const needs = needsOf(jobId);
    for (const need of ['ci', 'e2e', ...TEST_JOBS]) {
      assert.ok(needs.includes(need), `job "${jobId}" must need ${need}, found [${needs.join(', ')}]`);
    }
    // The guard and the environment stay exactly as they were.
    const job = jobBlock(jobId);
    assert.match(job, /^ {4}if: github\.ref == 'refs\/heads\/master' && github\.event_name == 'push'$/m);
    assert.match(job, /^ {4}environment: production$/m);
    assert.match(job, /^ {4}concurrency:$/m);
  }
  assert.match(jobBlock('db-migrate'), /^ {6}group: db-migrate$/m);
  assert.match(jobBlock('deploy-infrastructure'), /^ {6}group: deploy-infrastructure$/m);
});

test('CI wiring (Story 15.2 AC 3): the prod deploy step passes the Personalized Discovery switch to cdk deploy', () => {
  const job = jobBlock('deploy-infrastructure');
  const stepStart = job.indexOf('- name: Deploy CDK Stack (Prod)');
  assert.ok(stepStart >= 0, 'the deploy job has the "Deploy CDK Stack (Prod)" step');
  const step = job.slice(stepStart);
  assert.match(step, /^ {10}DISCOVERY_PERSONALIZATION_ENABLED: \$\{\{ vars\.DISCOVERY_PERSONALIZATION_ENABLED \}\}$/m);
  assert.ok(step.indexOf('DISCOVERY_PERSONALIZATION_ENABLED') < step.indexOf('cdk deploy'), 'the variable is in the env of the step that runs cdk deploy');
});

test('CI wiring (Story 16.6 AC 12): the prod deploy step passes the Scout filter cap to cdk deploy', () => {
  const job = jobBlock('deploy-infrastructure');
  const stepStart = job.indexOf('- name: Deploy CDK Stack (Prod)');
  assert.ok(stepStart >= 0, 'the deploy job has the "Deploy CDK Stack (Prod)" step');
  const step = job.slice(stepStart);
  assert.match(step, /^ {10}MAX_SCOUT_FILTERS_FREE_USER: \$\{\{ vars\.MAX_SCOUT_FILTERS_FREE_USER \}\}$/m);
  assert.ok(step.indexOf('MAX_SCOUT_FILTERS_FREE_USER') < step.indexOf('cdk deploy'), 'the variable is in the env of the step that runs cdk deploy');
});

test('CI wiring (turbo inputs): the undeclared-input guard runs on every code change and never from turbo cache', () => {
  assert.match(jobBlock('lint-build'), /^ {8}run: node --test scripts\/turbo-inputs\.test\.mjs$/m);
});

// ---- Backend shard plan (apps/backend/scripts/shard-plan.ts) ----

interface ShardPlan {
  planShards(files: readonly string[], count: number): string[][];
  filesForShard(files: readonly string[], spec: { index: number; count: number }): string[];
  parseShardSpec(raw: string): { index: number; count: number };
  HEAVY_FILE_SECONDS: Record<string, number>;
}
// eslint-disable-next-line @typescript-eslint/no-require-imports
const shardPlan = require(path.join(repoRoot, 'apps/backend/scripts/shard-plan.ts')) as ShardPlan;

function backendTestFiles(): string[] {
  return fs.globSync('src/**/*.test.ts', { cwd: path.join(repoRoot, 'apps/backend') }).map((file) => file.replace(/\\/g, '/'));
}

test('backend shard plan: every test file runs in exactly one of the 4 shards', () => {
  const files = backendTestFiles();
  assert.ok(files.length > 200, 'the glob must find the backend test files');
  const plan = shardPlan.planShards(files, 4);
  assert.equal(plan.length, 4);
  const all = plan.flat();
  assert.equal(all.length, files.length, 'no file may be dropped or duplicated');
  assert.deepEqual([...all].sort(), [...files].sort());
  for (const shard of plan) assert.ok(shard.length > 0, 'no shard may be empty');
  // filesForShard (the one the runner calls) agrees with the plan.
  for (let index = 1; index <= 4; index++) {
    assert.deepEqual(shardPlan.filesForShard(files, { index, count: 4 }), plan[index - 1]);
  }
});

test('backend shard plan: deterministic, and the slowest file does not share a shard with other heavy files', () => {
  const files = backendTestFiles();
  assert.deepEqual(shardPlan.planShards(files, 4), shardPlan.planShards([...files].reverse(), 4));
  const plan = shardPlan.planShards(files, 4);
  const slowest = Object.entries(shardPlan.HEAVY_FILE_SECONDS).sort((a, b) => b[1] - a[1])[0][0];
  assert.ok(files.includes(slowest), `HEAVY_FILE_SECONDS names ${slowest}, which no longer exists: update the table`);
  const shardOfSlowest = plan.find((shard) => shard.includes(slowest));
  assert.ok(shardOfSlowest);
  const otherHeavy = shardOfSlowest.filter((file) => file !== slowest && (shardPlan.HEAVY_FILE_SECONDS[file] ?? 0) >= 15);
  assert.deepEqual(otherHeavy, [], 'the slowest file should not be packed with other slow files');
});

test('backend shard plan: a bad TEST_SHARD fails loudly instead of running everything or nothing', () => {
  assert.deepEqual(shardPlan.parseShardSpec('2/4'), { index: 2, count: 4 });
  for (const bad of ['', '0/4', '5/4', '2', 'a/b', '2/0', '1/4/4']) {
    assert.throws(() => shardPlan.parseShardSpec(bad), `"${bad}" must be rejected`);
  }
});

// ---- End-to-end matrix. The shard plan itself is checked in apps/web/test-support/e2e-shard-plan.test.ts. ----

test('CI wiring (CI speed-up): the end-to-end run is a matrix of shards, each with its own database and report', () => {
  const job = jobBlock('e2e-run');
  assert.match(job, /^ {8}shard: \[1, 2, 3\]$/m, `the matrix must be shards 1 to 3`);
  assert.match(job, /^ {6}fail-fast: false$/m, 'one red shard must not cancel the others');
  assert.match(job, /^ {10}E2E_SHARD: \$\{\{ matrix\.shard \}\}\/3$/m, 'the shard count in E2E_SHARD must equal the matrix size');
  assert.match(job, /^ {8}run: pnpm --filter web run test:e2e$/m);
  assert.match(job, /^ {6}postgres:$/m, 'each shard needs its own Postgres service');
  assert.match(job, /^ {10}name: playwright-report-\$\{\{ matrix\.shard \}\}$/m, 'two shards must not upload the same artifact name');
});
