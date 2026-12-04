---
backlog_id: BUG-261204-fxc
title: "Correction form can stay disabled about 16 s, or while offline, as the stored links load"
captured: 2026-12-04
---

# BUG-261204-fxc: correction form stays disabled while the stored links load

## Capture

Found in the local review of pull request 308 (Story 12.4 part B) on 2026-12-04, before the merge. The code arrives on `master`
with that pull request.

`apps/web/src/features/events/use-event-links-for-correction.ts` gives each attempt of the gated links read 8 s, and sets
`retry: 1` with `retryDelay: 300`. The correction dialog keeps the whole form disabled until the read stops fetching.

## Measured

Same query options on `@tanstack/react-query`, outside the dialog:

| Case | Result |
|---|---|
| Request that never answers | 2 calls, error after 16.3 s |
| Offline when the query starts | 0 calls, query paused: no success, no error, until back online |

The offline case was not exercised in the dialog itself. From the code, Cancel stays usable in both cases.

The approval question for part B told the owner the form is disabled for at most 8 s; that was wrong.

## Fix outline

1. `retry: 0`, so the 8 s bound is real (or one overall 8 s deadline across attempts).
2. Update the hook's doc comment and its test.
3. Only if it stays small: treat a paused read as failed (links disabled, the rest of the form usable).

Web only, so its own small pull request. Part C of Story 12.4 is API only; moving this into it would be the owner's call.

## Related

- Follow-up record on branch `claude/p-12-4-partc`: `_bmad-output/specs/ritual-session-orchestrator/decisions/p-12-4-partc.md`.
