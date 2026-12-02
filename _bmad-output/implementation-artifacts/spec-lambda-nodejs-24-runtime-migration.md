---
title: 'Migrate all application Lambdas from Node.js 22 to Node.js 24'
type: 'chore'
created: '2026-12-02'
status: 'done'
baseline_commit: 'a346ecf'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/project-rules/backend-database.md'
  - '{project-root}/_bmad-output/project-rules/security.md'
  - '{project-root}/_bmad-output/project-rules/testing.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** AWS Lambda ends Node.js 22 support on 2027-05-30 (no new functions after 2027-07-29, no updates to existing functions after 2027-08-31, which would block even a hotfix deploy). Every application Lambda gets its runtime from one constant, `lambda.Runtime.NODEJS_22_X`.

**Approach:** Move that constant to `NODEJS_24_X`, keep the tests and bundling target in step, add a guard that covers every function in the stack so none can ship on another runtime unnoticed, and record the Node 24 re-measurement of the AI-processor memory size.

## Boundaries & Constraints

**Always:** Keep the change in `apps/infrastructure`, its docs, and one comment-only edit in a backend measurement script. The deploy path stays CI-only (`ubuntu-latest`, Linux x64, Node 24 build host, already in `ci.yml`). The AI-processor stays `X86_64` with `nodeModules: ['sharp']`. Docs that name the stack are updated in the same change (CLAUDE.md section 4).

**Ask First:** Raising `engines` in the root `package.json` (or the README's "Node.js 22+") above 22; pinning the ten `node-version-file: 'package.json'` workflows to Node 24 (separate item, see Design Notes); raising the AI-processor `memorySize`; any change to a CDK-managed singleton Lambda runtime; touching a Lambda not built by this stack.

**Never:** No change to `apps/web`, `packages/*` `@types/node` pins, handlers, dependencies other than `@types/node` in `apps/infrastructure`, or anything in the Epic 11 and 12 areas. No `forceDockerBundling`. No test skipped or loosened to get green.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Synth, dev and prod | `FestgridBackendStack` built | Every `AWS::Lambda::Function` except CDK's S3 auto-delete singleton has `Runtime: nodejs24.x`; the seven application Lambdas are all present | N/A |
| Future function on another runtime | Any new `NodejsFunction` with its own `runtime` or construct id | The invariant test fails with its logical id and the runtime found | Message says to set the runtime on `sharedLambdaProps` |
| CDK singleton Lambda | S3 auto-delete provider (dev only) | Exempt by logical-id prefix; CDK owns its runtime | N/A |
| Sharp isolation test | esbuild metafile for `api.ts`, `scraper.ts` | Still passes with target `node24` | N/A |

</frozen-after-approval>

## Code Map

- `apps/infrastructure/lib/festgrid-backend-stack.ts` -- `sharedLambdaProps.runtime` (line 261) feeds every application Lambda; AI-processor memory comment at lines 504-519
- `apps/infrastructure/lib/lambda-sharp-isolation.test.ts` -- esbuild `target: 'node22'` (line 46) mirrors the deployed runtime
- `apps/infrastructure/lib/invariant-sweep.test.ts` -- home of "holds for every Lambda" checks; `synthesizedLambdas()` and the all-functions loop (line 73) already exist
- `apps/infrastructure/lib/festgrid-backend-stack.test.ts:785` -- precedent for exempting the `CustomS3AutoDeleteObjectsCustomResourceProviderHandler` prefix
- `apps/infrastructure/package.json` -- `@types/node ^22.0.0`
- `apps/backend/scripts/measure-ai-processor-runtime.cjs` -- header comment names Node 22 as the deployed runtime
- `docs/infrastructure/2-backend.md:11`, `docs/infrastructure/architecture-diagram.md:138` -- say "Node.js" without a version

## Tasks & Acceptance

**Execution:**
- [x] `apps/infrastructure/lib/festgrid-backend-stack.ts` -- `NODEJS_22_X` to `NODEJS_24_X`; extend the AI-processor memory comment with the Node 24 numbers and the caveat that the fixtures are synthetic (faces=0) -- one constant drives every function
- [x] `apps/infrastructure/lib/lambda-sharp-isolation.test.ts` -- esbuild target `node22` to `node24`, with a comment pointing to `sharedLambdaProps.runtime` as the value to keep in step
- [x] `apps/infrastructure/lib/invariant-sweep.test.ts` -- add a per-stage test over every `AWS::Lambda::Function`: `Runtime === 'nodejs24.x'`, exempting only the S3 auto-delete provider prefix; keep the "seven application Lambdas present" check; the literal stays on purpose so the next bump is a deliberate edit
- [x] `apps/infrastructure/package.json` and `pnpm-lock.yaml` -- `@types/node` `^22.0.0` to `^24.0.0`; regenerate with `pnpm install` (then confirm with `--frozen-lockfile`); drop the bump if it conflicts with the other packages' `^20`
- [x] `apps/backend/scripts/measure-ai-processor-runtime.cjs` -- comment-only: "the deployed Lambda's Node major (24 since Dec 2026)" instead of Node 22
- [x] `docs/infrastructure/2-backend.md`, `docs/infrastructure/architecture-diagram.md` -- name "Node.js 24"

**Acceptance Criteria:**
- Given the synthesized dev and prod stacks, when the invariant sweep runs, then every function except the S3 auto-delete provider reports `nodejs24.x`.
- Given a function added with another construct id and `NODEJS_22_X`, when the sweep runs, then it fails and names that function.
- Given `pnpm --filter infrastructure test`, then every infra test passes unchanged except the edits above.
- Given the measurement script on Node 24.23.0, then peak RSS stays under 2048 MB and latency is no worse than Node 22 beyond run-to-run noise.
- Given Docker is available, when the synthesized AI-processor asset runs under `public.ecr.aws/lambda/nodejs:24` (x86_64), then sharp and the WASM backend load and one fixture is processed. If Docker is not available, this is covered only by the post-deploy check below, and the story says so.

## Design Notes

Measured 2026-12-02, linux/x64, 4 CPUs, same script and fixtures: worst-case peak RSS 1002 MB (Node 22.23.5) vs 1163 MB (Node 24.23.0; six-image stage 1186 MB), about +17%; worst-case stage 1540 ms vs 1506 ms. 2048 MB leaves about 1.7x headroom, so memory stays. The fixtures are synthetic (`faces=0`): this shows sharp, tfjs WASM and face-api load and run on Node 24, not that detection is accurate or that memory with real faces is the same. The script runs from source, not the deployed esbuild bundle.

CDK derives the esbuild target from the runtime when none is set, so the deployed bundle becomes `node24` automatically.

**Docker check not run:** the sandbox has the Docker CLI but no daemon, so the AI-processor asset was not run under `public.ecr.aws/lambda/nodejs:24`. Until the first prod deploy, that artefact is covered only by the post-deploy invoke below.

**Deferred:** the `node-version-file` workflows are on the board as FIND-261202-csu.

**Rollback:** revert the commit and let CI redeploy. A runtime change is an in-place update (no function replacement; no fixed `functionName`). The stack has no versions, aliases or provisioned concurrency, so `$LATEST` is the only target. CloudFormation reports success even if sharp or WASM then fails to load at cold start (`ci.yml:317` deploys with `--require-approval never`), so the post-deploy check matters.

**Separate follow-up, not in this change:** ten workflows use `node-version-file: 'package.json'` (`engines >=22.0.0`) and so run backend scripts on whatever Node major is newest, not 24 (CI pins 24 because Node 26 breaks `apps/web` tests). Pin them to `'24'` or bound `engines` (`>=22 <27`); `.npmrc` has no `engine-strict`, so a bound would not block local installs. Raising `engines` to `>=24` is not wanted: it forces every developer off Node 22.

## Verification

**Commands:**
- `pnpm --filter infrastructure test` -- expected: all tests pass, including the new runtime check for dev and prod
- `pnpm --filter infrastructure exec tsc --noEmit` -- expected: the same 16 errors as before the change (11 in `festgrid-backend-stack.test.ts`, 5 in `festgrid-backend-stack.ts`), none new. Counted with `@types/node` 22 and with 24: identical. Infra has no `build` script, so CI never type-checks it; not fixed here.
- `pnpm install --frozen-lockfile` -- expected: succeeds after the lockfile update
- `node apps/backend/scripts/measure-ai-processor-runtime.cjs` on Node 24 -- expected: peak RSS below 2048 MB

**Manual checks (after the first prod deploy, region us-east-1):**
- `aws lambda list-functions --region us-east-1 --function-version ALL --query "Functions[?Runtime=='nodejs22.x'].FunctionArn"` returns nothing from this stack.
- Invoke the API (any GraphQL query), the Scraper's `poll-and-drain`, and the AI-processor once; in CloudWatch, search each log group for `Runtime.ImportModuleError` and `Could not load the sharp module` (expected: none) and check the AI-processor's memory-used line.

## Suggested Review Order

**The runtime switch**

- The one constant that moves every application Lambda to Node.js 24; CDK derives the esbuild target from it.
  [`festgrid-backend-stack.ts:265`](../../apps/infrastructure/lib/festgrid-backend-stack.ts#L265)

- AI-processor memory stays 2048 MB: Node 24 peaks about 1.2 GB on synthetic fixtures, with the caveats stated.
  [`festgrid-backend-stack.ts:512`](../../apps/infrastructure/lib/festgrid-backend-stack.ts#L512)

**The guard against drift**

- Expected runtime is a deliberate literal, so the next bump is an explicit edit.
  [`invariant-sweep.test.ts:39`](../../apps/infrastructure/lib/invariant-sweep.test.ts#L39)

- Walks every function in the stack; only CDK's non-prod S3 auto-delete provider is exempt.
  [`invariant-sweep.test.ts:100`](../../apps/infrastructure/lib/invariant-sweep.test.ts#L100)

**Supporting changes**

- esbuild target follows the runtime so the sharp-isolation check bundles like the deploy.
  [`lambda-sharp-isolation.test.ts:48`](../../apps/infrastructure/lib/lambda-sharp-isolation.test.ts#L48)

- Types match the runtime for the infra package only; lockfile gains `@types/node` 24.
  [`package.json:17`](../../apps/infrastructure/package.json#L17)

- Stack docs name Node.js 24.
  [`2-backend.md:11`](../../docs/infrastructure/2-backend.md#L11)
  [`architecture-diagram.md:138`](../../docs/infrastructure/architecture-diagram.md#L138)

- Measurement script header no longer claims Node 22 is the deployed runtime.
  [`measure-ai-processor-runtime.cjs:10`](../../apps/backend/scripts/measure-ai-processor-runtime.cjs#L10)

**Deferred**

- The `node-version-file` workflows are on the board, not fixed here.
  [`backlog.yaml:3488`](backlog.yaml#L3488)
