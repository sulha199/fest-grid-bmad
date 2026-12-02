---
title: 'Migrate all application Lambdas from Node.js 22 to Node.js 24'
type: 'chore'
created: '2026-12-02'
status: 'draft'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/project-rules/backend-database.md'
  - '{project-root}/_bmad-output/project-rules/security.md'
  - '{project-root}/_bmad-output/project-rules/testing.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** AWS Lambda ends Node.js 22 support on 2027-05-30 (no new functions after 2027-07-29, no updates to existing functions after 2027-08-31, which would block even a hotfix deploy). Every application Lambda gets its runtime from one constant, `lambda.Runtime.NODEJS_22_X`.

**Approach:** Move that constant to `NODEJS_24_X`, keep the tests and bundling target in step, add a guard so a future function cannot ship on a different runtime unnoticed, and record the Node 24 re-measurement of the AI-processor memory size.

## Boundaries & Constraints

**Always:** Keep the change in `apps/infrastructure`, its docs, and one comment-only edit in a backend measurement script. The deploy path stays CI-only (`ubuntu-latest`, Linux x64, Node 24 build host, already in `ci.yml`). The AI-processor stays `X86_64` with `nodeModules: ['sharp']`. Docs that name the stack are updated in the same change (CLAUDE.md section 4).

**Ask First:** Raising `engines` in the root `package.json` (or the README's "Node.js 22+") above 22; raising the AI-processor `memorySize`; any change to a CDK-managed singleton Lambda (S3 auto-delete) runtime; touching a Lambda not built by this stack.

**Never:** No change to `apps/web`, `packages/*` `@types/node` pins, handlers, dependencies other than `@types/node` in `apps/infrastructure`, or anything in the Epic 11 and 12 areas. No `forceDockerBundling`. No test skipped or loosened to get green.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Synth, dev and prod | `FestgridBackendStack` built | Every application Lambda (ApiLambda, ScraperLambda, AIProcessorLambda, IngestorLambda, NotifierLambda, Webhook, ApifyWebhook) has `Runtime: nodejs24.x` | N/A |
| Future function on another runtime | A new `NodejsFunction` overrides `runtime` | The new invariant test fails naming the logical id and runtime found | Failure message says to set the runtime on `sharedLambdaProps` |
| CDK singleton Lambda | S3 auto-delete custom resource (dev) | Not checked; CDK owns its runtime | N/A |
| Sharp isolation test | esbuild metafile for `api.ts`, `scraper.ts` | Still passes with target `node24` | N/A |

</frozen-after-approval>

## Code Map

- `apps/infrastructure/lib/festgrid-backend-stack.ts` -- `sharedLambdaProps.runtime` (line 261) feeds all application Lambdas; AI-processor memory comment at lines 504-519
- `apps/infrastructure/lib/lambda-sharp-isolation.test.ts` -- esbuild `target: 'node22'` (line 46) mirrors the deployed runtime
- `apps/infrastructure/lib/invariant-sweep.test.ts` -- home of "holds for every Lambda" checks (security.md rule); `APPLICATION_LAMBDAS` list and `synthesizedLambdas()` already exist
- `apps/infrastructure/package.json` -- `@types/node ^22.0.0`
- `apps/backend/scripts/measure-ai-processor-runtime.cjs` -- header comment names Node 22 as the deployed runtime
- `docs/infrastructure/2-backend.md:11`, `docs/infrastructure/architecture-diagram.md:138` -- say "Node.js" without a version

## Tasks & Acceptance

**Execution:**
- [ ] `apps/infrastructure/lib/festgrid-backend-stack.ts` -- `NODEJS_22_X` to `NODEJS_24_X`; extend the AI-processor memory comment with the Node 24 measurement (see Design Notes) -- one constant drives every function
- [ ] `apps/infrastructure/lib/lambda-sharp-isolation.test.ts` -- esbuild target `node22` to `node24` -- metafile test should match the deployed runtime
- [ ] `apps/infrastructure/lib/invariant-sweep.test.ts` -- add a per-stage test: every function whose logical id starts with an `APPLICATION_LAMBDAS` prefix has `Runtime === 'nodejs24.x'` -- stops drift and a silent fall back to an older runtime
- [ ] `apps/infrastructure/package.json` and `pnpm-lock.yaml` -- `@types/node` `^22.0.0` to `^24.0.0` -- types match the runtime the infra code and bundling target
- [ ] `apps/backend/scripts/measure-ai-processor-runtime.cjs` -- comment-only: say "the deployed Lambda's Node major (24 since Dec 2026)" instead of Node 22 -- avoid a stale claim
- [ ] `docs/infrastructure/2-backend.md`, `docs/infrastructure/architecture-diagram.md` -- name "Node.js 24" -- keep stack docs true

**Acceptance Criteria:**
- Given the synthesized dev and prod stacks, when the invariant sweep runs, then all application Lambdas report `nodejs24.x`.
- Given a function added with `runtime: NODEJS_22_X`, when the sweep runs, then it fails and names that function.
- Given `pnpm --filter infrastructure test`, then every infra test passes unchanged except the edits above.
- Given the measurement script on Node 24.23.0, then peak RSS stays under 2048 MB and per-image latency is not worse than Node 22 by more than the run-to-run noise.

## Design Notes

Measured 2026-12-02 on linux/x64, 4 CPUs, same script and fixtures: worst-case peak RSS 1002 MB on Node 22.23.5 vs 1163 MB (six-image stage 1186 MB) on Node 24.23.0, about +17%; typical stage 920 ms vs 1025 ms, worst case 1540 ms vs 1506 ms. 2048 MB keeps about 1.7x headroom, so memory stays at 2048 (the old comment's ">2x" becomes "about 1.7x on Node 24"). Fixtures are synthetic, so `faces=0`: this proves the WASM detector, tfjs, face-api and sharp load and run on Node 24, not detection accuracy.

## Verification

**Commands:**
- `pnpm --filter infrastructure test` -- expected: all tests pass, including the new runtime check for dev and prod
- `pnpm --filter infrastructure exec tsc --noEmit` -- expected: no type errors with `@types/node` 24
- `pnpm install --frozen-lockfile` -- expected: succeeds after the lockfile update
- `node apps/backend/scripts/measure-ai-processor-runtime.cjs` on Node 24 -- expected: peak RSS below 2048 MB

**Manual checks (if no CLI):**
- After the first deploy, `aws lambda list-functions --function-version ALL --query "Functions[?Runtime=='nodejs22.x'].FunctionArn"` in each Region returns nothing from this stack; exercise the AI-processor once and check its CloudWatch memory-used line.
