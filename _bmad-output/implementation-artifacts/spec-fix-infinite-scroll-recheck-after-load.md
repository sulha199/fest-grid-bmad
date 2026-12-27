---
title: 'Infinite scroll re-checks the sentinel after a load that added something'
type: 'bugfix'
created: '2026-12-27'
status: 'done'
baseline_commit: '0b9f88afb915ecca64522c44625e99c89760bae7'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** (FIND-261227-h3j) `useInfiniteScroll` loads only when the IntersectionObserver reports a change, so a list stalls while its sentinel stays inside the margin after a load, a local reveal, or an intersection dropped mid-fetch.

**Approach:** Every caller passes a `progressKey` that changes when a load put something new in the list. When it has changed and nothing is in flight, the hook re-observes the sentinel, which makes the observer report its current state once.

## Boundaries & Constraints

**Always:** A failed load never triggers an automatic retry loop, however the failure is reported (resolved `isError` result, rejected promise, `void` return). A load that adds nothing does not repeat. Keep PR #519's newest-entry reading.

**Ask First:** Nothing (unattended run).

**Never:** Change what is rendered; add a timer, polling, or a scroll listener.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Load finished, sentinel in range | key changed, hasNextPage | Next load without scrolling | N/A |
| Intersection dropped mid-fetch | fetch ends, key changed | One load | N/A |
| Sentinel out of range after load | key changed | No load | N/A |
| Failed load | isError result or rejection, key unchanged | No further call until the sentinel leaves and returns | error set on rejection |
| Empty page | key unchanged | No repeat | N/A |
| No more pages | hasNextPage false | Nothing | N/A |

</frozen-after-approval>

## Code Map

- `packages/ui/src/hooks/useInfiniteScroll{.ts,.types.ts,.test.ts}` -- the hook.
- `packages/ui/src/features/events/WeeklyCalendarView.tsx` -- band sentinel and mobile day sentinel; both loaders return `void`.
- `apps/web/src/features/events/CalendarView.tsx` -- day continuations; a failed day keeps `hasNextPage` true (read only).
- `apps/web/src/app/[locale]/**` -- home, feed, favorites, account, archive, history, posts/select, post events.

## Tasks & Acceptance

**Execution:**
- [x] hook tests and calendar tests -- add the matrix cases first and see the stall fail.
- [x] `useInfiniteScroll.ts`, `.types.ts` -- required `progressKey`; re-observe when it changed and nothing is fetching.
- [x] `WeeklyCalendarView.tsx` -- keys from what is rendered and loaded (bands: revealed bands + rows loaded; mobile: day + rows shown + rows loaded).
- [x] the eight web callers -- pass the loaded item count.
- [x] `backlog.yaml` -- mark FIND-261227-h3j done.

**Acceptance Criteria:**
- Given a calendar with hidden local bands or day rows and the sentinel in range, when one is revealed, then the next follows without scrolling.
- Given a day continuation that fails, when fetching ends, then it is not requested again.
- Given any web list, when a page adds items and pushes the sentinel out of range, then only that page is loaded.

## Spec Change Log

## Design Notes

Alternatives rejected: adding `isFetchingNextPage` to the effect dependencies refetches forever after a React Query failure (it resolves, it does not reject). Reading `isError` from the returned value cannot see the calendar's `void` loaders, misses local reveals that never change the fetching flag, and does not stop empty pages. A progress key covers all of these with one rule.

Accepted limits: a page that adds nothing (for example a favorites batch whose events were all deleted) waits for the sentinel to leave and return, as today. On the calendar, if one day fails while another day adds rows or a band reveals, that progress asks the failed day once more; it needs new progress each time, so it cannot loop. A change of the list for another reason (a post deleted on post selection) can likewise retry a failed page once.

Legal docs: no change

## Verification

**Commands:**
- `pnpm --filter @festgrid/ui exec vitest run src/hooks/useInfiniteScroll.test.ts src/features/events/WeeklyCalendarView.test.tsx` -- pass
- `pnpm --filter web exec vitest run` on the touched pages -- pass
- `tsc --noEmit` for packages/ui (compare with master) and apps/web; lint; `pnpm --filter web build`

## Suggested Review Order

**The rule**

- Observe again only when progress changed and nothing is in flight.
  [`useInfiniteScroll.ts:102`](../../packages/ui/src/hooks/useInfiniteScroll.ts#L102)

- The required key: what a failed load must not change.
  [`useInfiniteScroll.types.ts:24`](../../packages/ui/src/hooks/useInfiniteScroll.types.ts#L24)

**Callers**

- Bands: revealed count plus rows loaded before the filter.
  [`WeeklyCalendarView.tsx:789`](../../packages/ui/src/features/events/WeeklyCalendarView.tsx#L789)

- Mobile: rows shown, so a requested-but-failed page does not count.
  [`WeeklyCalendarView.tsx:879`](../../packages/ui/src/features/events/WeeklyCalendarView.tsx#L879)

- Web lists pass the list length; history, deduplicated.
  [`history-content.tsx:140`](../../apps/web/src/app/[locale]/history/history-content.tsx#L140)

**Tests**

- Stall, no-retry and no-more-pages cases.
  [`useInfiniteScroll.test.ts:268`](../../packages/ui/src/hooks/useInfiniteScroll.test.ts#L268)

- Calendar reveals and continuations.
  [`WeeklyCalendarView.test.tsx:2141`](../../packages/ui/src/features/events/WeeklyCalendarView.test.tsx#L2141)
