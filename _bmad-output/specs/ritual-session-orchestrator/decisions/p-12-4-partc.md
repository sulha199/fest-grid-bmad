# Decisions for p-12-4-partc (DRAFT: the batch has not started)

This file is a placeholder that holds a follow-up found during the review of part B, so that it is not lost. It is NOT a handed-over decisions file yet: part C starts only after part B (pull request 308) is merged and its web deploy is done, and then this file is completed (starting state, scope, shared references) before the pipeline is launched.

## For every story in this batch

- Scope of part C, from AC 13 of the story: the API makes `EventLinkDescriptor.url` nullable and always `null` (order-safe: old documents still validate; stale tabs show links without a destination). Removing the field from the schema is a later API-only pull request. Part C is API only (owner, 2026-12-04, from the story's deploy order).

## Story 12.4

- **Follow-up found in the local review of pull request 308 (part B), relayed by the owner's local session on 2026-12-04, at the owner's instruction: the correction form can stay disabled for about 16 s, not 8 s.** `apps/web/src/features/events/use-event-links-for-correction.ts` has an 8 s timeout per attempt, plus `retry: 1` and `retryDelay: 300`; the dialog stays in `linksPhase` "pending" (the whole form disabled) until the read stops fetching. Measured with the same query options on `@tanstack/react-query` against a request that never answers: 2 calls, `isError` after 16.3 s. Also: if the browser is offline when the dialog opens, the query is paused (`isFetching` false, no success, no error), so the form stays disabled until the browser is online again (measured at library level only; from the code, Cancel stays usable). The part B gate popup told the owner the form is disabled for at most 8 s; that statement was wrong.
- Suggested fix (from the local session, not an owner decision): `retry: 0`, so the 8 s bound is real (or one overall 8 s deadline across attempts); update the hook's doc comment and its test to match; optionally treat `fetchStatus` "paused" as failed (links disabled, the rest of the form usable) only if the change stays small.
- **Where it belongs (open, to settle at the gate of part C):** it is a web-only change, so it does not belong in part C (API only) unless the owner says so at that gate. Default: a separate small web-only item (a backlog row created by the owner's local session, which holds the backlog ID scheme, and a line in `deferred-work.md`), done in its own pull request. Do not push it to the branch of pull request 308.
- Also to carry into part C's records: the untested Vercel point of part B (does Vercel ignore a forged `Host` or `X-Forwarded-Host`? the owner's local session tests production after merge and deploy) is still open until that check is done; the local session reviewed pull request 308 and found no blocking item.
