---
title: 'SES send grant covers a verified recipient identity, bound to the sender address'
type: 'bugfix'
created: '2026-12-27'
status: 'done'
review_loop_iteration: 0
baseline_commit: 'e49cc514cd5d91772719d98c8ba93cab3fbac478'
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** In production the Notifier's daily quota-warning e-mail fails with `AccessDeniedException ... not authorized to perform 'ses:SendEmail'` on `arn:aws:ses:us-east-1:<account>:identity/<recipient>` (logs of 2026-12-14 to 2026-12-27). The SES account is in the sandbox and the failing recipient is a verified identity there, so IAM also checks the recipient identity, while `grantSesSend` covers only the sender address identity and the sending-domain identity.

**Approach:** Keep the existing statement as it is and add, in `grantSesSend` and only when `SES_FROM_EMAIL_ADDRESS` is set, a second statement with the same actions on `identity/*` of the stack's region and account, limited by the condition `StringEquals ses:FromAddress = SES_FROM_EMAIL_ADDRESS`.

## Boundaries & Constraints

**Always:**
- The existing statement stays unchanged.
- `identity/*` appears only together with the `ses:FromAddress` condition; its ARN is built with `formatArn` (the stack's region and account).
- No real e-mail address or AWS account id in files, commits or the pull request (the repository is public).

**Ask First:** any change to this design; any file outside the stack, its test, this spec, and `docs/infrastructure/2-backend.md` (only if a section there describes the SES grant); a red check; a merge conflict other than additions to `backlog.yaml` or `deferred-work.md`.

**Never:** an unconditioned `identity/*`; AWS or production access from this session; changes to the e-mail adapter or to the existing BUG-073 tests; saying the production failure is gone before the Notifier log of a run after the deploy was checked.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Sender set | `SES_FROM_EMAIL_ADDRESS` set, `dev` or `prod` | Every Lambda that sends mail (Api, Notifier, Scraper, Ingestor, Webhook, ApifyWebhook) has the old statement plus one `identity/*` statement with the condition | N/A |
| Sender unset | variable absent (`dev`; `prod` synth already refuses) | No `identity/*` anywhere; the domain identity statement only | N/A |
| Any synth | any policy in the template | No `ses:` statement reaches `identity/*` or `*` without the condition | test fails |

</frozen-after-approval>

## Code Map

- `apps/infrastructure/lib/festgrid-backend-stack.ts` -- `sesSendIdentityArns` and `grantSesSend` (about line 359); six callers further down.
- `apps/infrastructure/lib/festgrid-backend-stack.test.ts` -- BUG-073 helpers `withEnv`, `synthResources`, `lambdaByPrefix`, `policyStatementsFor`. The unset case deletes `SES_FROM_EMAIL_ADDRESS` for its own synth, so a shell or CI job that has it set cannot change the case.
- `apps/backend/src/lib/email/adapter.ts` -- read only: sends `FromEmailAddress` as the bare env value, no display name.
- `docs/infrastructure/2-backend.md` -- read only: no section describes the SES grant, so it is not edited.

## Tasks & Acceptance

**Execution:**
- [x] `apps/infrastructure/lib/festgrid-backend-stack.ts` -- in `grantSesSend`, add the conditioned second statement when the sender address is set, and extend the comment above -- lets a send to a verified recipient pass IAM.
- [x] `apps/infrastructure/lib/festgrid-backend-stack.test.ts` -- add tests for the three matrix rows -- pins the condition to the wildcard.

**Acceptance Criteria:**
- Given the sender address is set, when the stack is synthesized, then each of the six mailing Lambdas has an `identity/*` statement with the same actions as the first statement, the stack's region and account, and `StringEquals ses:FromAddress` equal to that address.
- Given the existing BUG-073 tests, when the infrastructure tests run, then they pass without any change to them.

## Spec Change Log

- 2026-12-27, review patches (no loopback): the test guard now counts `Action: "*"`, `NotAction`, any wildcard in the resource and `NotResource`; the unset case checks every mailing Lambda; two wrong statements in this spec were corrected. The stack change was not altered.

## Design Notes

- The owner approved this design and the merge of its pull request in the task prompt (2026-12-27), so checkpoint 1 is taken as approved.
- `ses:FromAddress` is supported for `SendEmail` (AWS Service Authorization Reference, SES v2).
- The recipient identity check is not stated in the AWS documentation that was read; the only evidence is the production log. The fix is unproven until the Notifier run after the deploy is checked (done by the owner's local session).
- A second assumption, also unverified: IAM must supply `ses:FromAddress` when it authorises the recipient identity. If the log still shows `AccessDenied` after the deploy, check this first.
- Only verified recipients are helped: while the account is in the sandbox, SES itself refuses mail to an unverified address, whatever IAM allows.
- The condition matches only a bare sender address, which is what the adapter sends and what the existing sender identity ARN already assumes.
- `docs/infrastructure/architecture-diagram.md` names the two identities of the grant and not this third statement. It is outside the allowed files, so it is left for the owner to decide.
- Legal docs: no change.

## Verification

**Commands:**
- `pnpm --filter infrastructure test` -- expected: all tests pass.
- `pnpm --filter infrastructure exec eslint lib` -- expected: exit 0, no errors; the only warnings added are `turbo/no-undeclared-env-vars`, which both files already carry (the package has no `lint` script).
- `pnpm --filter infrastructure exec tsc --noEmit` -- expected: no new type errors (18 errors exist on the baseline, the same before and after).

## Suggested Review Order

**The grant**

- The wildcard exists only behind the sender-address condition.
  [`festgrid-backend-stack.ts:390`](../../apps/infrastructure/lib/festgrid-backend-stack.ts#L390)

- Why recipients force a wildcard: they are unknown at synth time.
  [`festgrid-backend-stack.ts:377`](../../apps/infrastructure/lib/festgrid-backend-stack.ts#L377)

**Tests**

- Each mailing Lambda: exact actions, resource and condition.
  [`festgrid-backend-stack.test.ts:593`](../../apps/infrastructure/lib/festgrid-backend-stack.test.ts#L593)

- Guard for dev and prod: no wildcard without the condition.
  [`festgrid-backend-stack.test.ts:620`](../../apps/infrastructure/lib/festgrid-backend-stack.test.ts#L620)

- Without a sender address only the domain grant remains.
  [`festgrid-backend-stack.test.ts:638`](../../apps/infrastructure/lib/festgrid-backend-stack.test.ts#L638)

- What the guard counts as SES and as a wildcard.
  [`festgrid-backend-stack.test.ts:577`](../../apps/infrastructure/lib/festgrid-backend-stack.test.ts#L577)
