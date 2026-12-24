---
epic: 15
swept: true
date: 2026-12-24
stories_covered: ["15.1", "15.2", "15.3", "15.4", "15.5", "15.6", "15.7", "15.8", "15.9", "15.10", "15.11", "15.12"]
---

# Epic 15 readiness (Gate 1 and Gate 3)

One pass by Winston (architect). Inputs: `epics.md` Epic 15, spine AD-64 to AD-69, the ranking examples, `project-context.md`, and the code (read only; nothing run against a deployment or production). The settled points of the two implementation readiness reports are not repeated, and no owner decision is reopened.

**Result: no new prerequisite story.** Every gap has an owning story once the AC corrections below are applied. The order 15.1 to 15.12 and the slices C13 to C18 hold.

## Gate 1: Architecture / Infrastructure Completeness

| # | Finding | Stories | Outcome |
| --- | --- | --- | --- |
| G1-1 | The server switch reaches the Lambdas only if the deploy job passes it: CDK reads `process.env`, and `.github/workflows/ci.yml` lists each switch by hand. No story named it. | 15.2 | AC added |
| G1-2 | Nothing builds the anonymous row before Story 15.11, and AD-66 rule 4 covers only a row built for an earlier day. A missing row had no rule for the read in Story 15.6. | 15.6 | AC added |

No other gap. All data access stays behind `Query.events` and the new mutations in `apps/backend`; the two cron rules, the scraper schedule change, the Notifier memory, permission and alarm are all owned by Story 15.11.

For Story 15.11 at creation (inside its scope, no AC change): the Notifier handler runs its two daily sweeps on every invocation today, so the `discovery-rebuild` branch must return first (AD-67 rule 5); the queue depth needs the queue URL in the Notifier environment as well as the permission; `festgrid-backend-stack.test.ts` also asserts the `rate(1 day)` expression, and the comment in `scheduled-cycle-time.ts` names it.

## Gate 3: Foundational / Cross-Cutting Dependency Completeness

| # | Finding | Stories | Outcome |
| --- | --- | --- | --- |
| G3-1 | The visibility rules and date condition that AD-64 rules 1 and 9 reuse are wired through a field map written inline in the `events` resolver (`apps/backend/src/schema/resolvers.ts`). The loader also runs in the Notifier. Without an extraction there would be a second copy. | 15.4, then 15.5, 15.6, 15.11, 15.12; later Epic 13 (13.2, 13.4) | AC added to 15.4 |
| G3-2 | `@festgrid/analytics` has no feature flag reader; AD-69 rule 2 needs one. Only Epic 15 needs it now. | 15.7 | AC added |
| G3-3 | The card visibility observer (60% for 1 s) serves impressions (15.7) and the seen list (15.9). No such hook exists. | 15.7, 15.9 | AC added to 15.7 |

Already present: RLS test over every table, `scraper_batch_runs`, `scraper_actor_runs`, `posts.queued_for_extraction_at`, `users.timezone`, `user_settings`, `schedules.date_precision` and its use in the list query (Story 11.33 done), the grid card (Story 11.14 done), `ph-no-capture`.

Cross-epic: Epic 13 is not started. Its Story 13.4 (series collapse) must go into the shared pipeline of 15.4 (AD-64 rule 1 already says so), and its Story 13.2 reaches Discovery through `buildDefaultEventVisibilityConditions`.

## Parallel slices

| Wave | Collision or order risk | Outcome |
| --- | --- | --- |
| 1: C13 and C14 | Story 15.4 returns `stale`, and `isStale` belongs to 15.1, which 15.4 does not depend on. | 15.4 returns `stale: false`; 15.5 wires it |
| 1: C13 and C14 | The candidate loader (15.4) feeds `buildBucket` (15.1), written at the same time with no shared type. | Same field list in both ACs |
| 2: C15 and C16 | Stories 15.5 and 15.6 both fill the read path of 15.4. | 15.4 gives each its own file |
| 2: C15 and C16 | `resolvers.ts`, generated files and the Notifier handler. | Already in the slice notes: merge C15 first |
| 3: C17 and C18 | `resolvers.ts` and `lib/discovery`; no merge order was written. | Note added to the slices file |

A conflict outside `sprint-status.yaml` still stops a slice run and goes to the owner; the notes above make it less likely, not impossible.

**Outside the board:** C15 and C17 wait for Story 12.6, which is `in-progress`; the board does not check this.

## New prerequisite stories

None. `sprint-status.yaml` and the slice manifest are unchanged.

## AC corrections applied to `epics.md`

- 15.1: export path and the exact `DiscoveryCandidate` fields.
- 15.2: the deploy job passes `DISCOVERY_PERSONALIZATION_ENABLED`.
- 15.4: shared visibility module; the same candidate fields; `stale: false`; one file per bucket kind.
- 15.6: a missing anonymous row is built by the read.

**After the sweep (owner 2026-12-24):** Discovery is read through a new `Query.discovery` instead of an argument of `Query.events` (15.4), and every stored bucket, user and anonymous, accumulates up to 600 (15.1, 15.5, 15.6).
- 15.7: flag helper in `@festgrid/analytics`; one visibility hook.

The slices file got two notes (wave 1 contract, wave 3 merge order). No table row or manifest entry changed.
