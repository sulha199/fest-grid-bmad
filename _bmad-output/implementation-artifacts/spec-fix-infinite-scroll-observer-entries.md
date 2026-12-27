---
title: 'Infinite scroll reads the newest IntersectionObserver entry'
type: 'bugfix'
created: '2026-12-27'
status: 'done'
route: 'one-shot'
---

# Infinite scroll reads the newest IntersectionObserver entry

## Intent

**Problem:** On Discover, infinite scroll can stay on the first 10 events. `useInfiniteScroll` read only the oldest entry of an observer callback; a busy main thread can deliver [out of range, in range] together, and no later callback comes. This is the most likely cause: reproduced in Chrome with a throwaway element, not captured inside the app.

**Approach:** `useInfiniteScroll` reads the newest entry. `useVisibleOnce` treats any intersecting entry in the batch as seen. Regression tests cover both batch orders.

Legal docs: no change.

## Suggested Review Order

- Newest entry decides whether the next page loads.
  [`useInfiniteScroll.ts:62`](../../packages/ui/src/hooks/useInfiniteScroll.ts#L62)

- Any intersecting entry counts for the one-shot hook.
  [`useVisibleOnce.ts:48`](../../packages/ui/src/hooks/useVisibleOnce.ts#L48)

- Batched-callback regression tests.
  [`useInfiniteScroll.test.ts:242`](../../packages/ui/src/hooks/useInfiniteScroll.test.ts#L242)

- Same for the one-shot hook.
  [`useVisibleOnce.test.ts:213`](../../packages/ui/src/hooks/useVisibleOnce.test.ts#L213)
