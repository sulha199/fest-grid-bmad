---
epic: 13
swept: true
date: 2026-12-23
stories_covered: [13.1, 13.2, 13.3, 13.4, 13.5]
---

# Epic 13 readiness: Event Groups

Gate 1 and Gate 3 from `story-split-gate.md` were run once for the whole epic, read only, against `master` at `4a9a1e65` (branch `claude/e13-prereq`). The evaluation was done in one pass by the planning session in the architect role (no separate subagent), and every code claim below was checked in the files named.

The owner approved Part C of `sprint-change-proposal-2026-12-12-epic-11-12-reslice-and-event-groups.md` (Epic 13). This sweep does not reopen its scope or story order. Findings that would change them are listed under "Questions for the owner". AD-63 was written into the spine on the same day; its nine **OPEN (owner)** items are the questions Q1 to Q9 below.

**No new prerequisite story was written into `epics.md` or `sprint-status.yaml`** (the caller asked for proposals instead of edits). Candidates are listed under "Proposed prerequisite stories".

Gate 2 (UI) stays per story, in `bmad-create-story`.

## What exists today (checked in the code)

| Item | State on master |
|---|---|
| `events.core_event_name`, `events.activity_type` | Columns exist (migration 0106, Story 11.3); written for new posts by the post-extraction call (Story 11.4, done). Partial GIN trigram index `idx_events_core_event_name_trgm` (`WHERE deleted_at IS NULL`). |
| Core name of existing active events | Filled for 100% of active events (Story 11.11 dry run 2026-12-19: 257 before, 1,233 after; Story 11.15 run: 1,311 before and after, 0 filled by layer 2). **The stored names of existing events come from the Story 11.11 code rule** (`deriveCoreEventName`: the readable name minus a cue word, about 73% right on its test set), not from the model; the 12.16 detection figures were measured on model core names. |
| Dedup matcher | `match-event-to-existing.ts` already uses `COALESCE(NULLIF(core_event_name, ''), event_name)` as the name input and the core-name trigram index. `event_match_candidates`, `event_merges`, `events.merged_into_event_id`, `mergeEvents` / `undoEventMerge`, the backlog drain (`drain-event-match-backlog.ts`, `--scan-stubs`), the expiry writer and the AI dedup review export and apply exist. |
| Name helpers | `normalizeEventNameStrict` (lower case, year and punctuation removed, brackets kept) and `venueTextsSamePlace` (IDEA-110) in `packages/domain`. Neither strips venue, episode or edition words nor maps Roman numerals: the AD-63 normaliser is new. No `isSamePlace` and no gazetteer (PR 87's AD-38 is not on master). |
| Country | No country column; `LocationDetails.countryCode` (Geoapify) inside `schedules.location_details`, plus `schedules.location_resolution`. |
| Groups | No `event_groups` table, no `events.group_id`, no GraphQL type, no UI. |
| `relatedEventGroups` (`packages/ui` `EventDetailView`, `apps/web` `EventDetailWrapper`) and GraphQL `RelatedEventGroup` (`Query.relatedEventIds`) | **A name clash only.** They group the events of one source post on the event detail page (Story 3.6u, AD-30 Rule 11). PRD 3.20 says the group page is separate from Related Events. Not reusable as the group model; reusable at most as a list layout. |
| Visibility choke point | `buildDefaultEventVisibilityConditions` (`packages/domain/src/events/`) returns the past cutoff and the "reported by me" condition; `Query.events` applies it to **every** non-archive call (`resolvers.ts`, around line 3973), whatever page asked. `Query.events` has no argument that names the calling page. |
| Exposure ratchet | `apps/backend/src/schema/event-matching-inputs-not-exposed.ratchet.test.ts` fails on `coreEventName`, `core_event_name`, `activityType`, `registrationAudience`, `participationMode` in any `.graphql` type or any `packages/ui` / `apps/web` source. |
| Notifications | `notifyNewEvent` (AD-30 Rule 10) claims `events.notified_at` and sends inline from the Ingestor. No deferred or due-time event notification exists. The Notifier Lambda runs a daily quota sweep only; the 5-minute `job-engine-sweep` hosts database steps. Story 10.13 keeps a per-user merge-window time for job notices (a precedent for per-user notification state). |
| BUG-073 (push has no credentials where it sends) | **Its backlog row and detail file are not on master** (only on the PR 87 branch). Its code half is on master (PR #93, `784455c0`: Firebase env on the Ingestor, claim released when Firebase cannot start); its SES half was the owner's. Whether a push reaches a device in production today is not recorded in the repo. PRD 3.20 still says "Push cannot be sent in the deployed environment today". |
| "The ranked list" (13.4) | **No definition in the master PRD and no story in `epics.md`.** It is defined only in PR 87's PRD ("Discovery Order and Limits"). |
| UX | No design for any Epic 13 surface (see "UX" below). |

**Correction (2026-12-23, `sprint-change-proposal-2026-12-23-dedup-core-name-clue.md`, CC-261223-ed3):** the row "Dedup matcher" overstates the code. `COALESCE(NULLIF(core_event_name, ''), event_name)` and the core-name trigram index are used by the race-pack search (`findRacePackMatch`, Story 11.10) only; the ordinary search (`findMatchingEvent`), the backlog drain, the AI review export and the AI floor read the raw `event_name`. Planned Story 11.30 adds the core name as a clue capped at `mid` (AD-30 Rule 7, planned rule B). Q1 for `REGISTRATION` and `ANNOUNCEMENT` events waits for Story 11.32's read-only data check (AD-63, "Dedup interaction"). The row above is kept as written (dated record).

**Note (2026-12-23, `sprint-change-proposal-2026-12-23-month-only-event-dates.md`, CC-261223-j4n):** planned `schedules.date_precision` (`day | month`, Story 11.33) marks a row whose date is only a month (first to last day). For Epic 13: a month placeholder is a stub (no group until promoted, AD-63 Rule 4); the detectors, the series roll and the ACTIVITY window read `day` rows only (or the whole month as a span); the duplicate-sweep pair query pairs equal precisions only; no effect on Q1. Details in AD-63's "Month-only dates" note.

## Gate 1: architecture and infrastructure completeness

**G1-1. The Discovery-only rules have no way to know the caller (13.2, 13.4).**
- PRD 3.20 hides logistics events and collapses series in the Discovery list and search only; the calendar, favorites, the subscribed feed, account pages and the Archive list every event.
- The epic puts the hiding in `buildDefaultEventVisibilityConditions`, which `Query.events` applies to every page (one shared query, PRD NFR "highest-traffic endpoint"). The vendor-only precedent the PRD cites hides everywhere, which is the opposite of what 13.2 needs.
- *AC correction for 13.2 (first needer; 13.4 reuses it):* add one validated `Query.events` argument that marks a Discovery request (name chosen at creation); the hiding condition lives in `buildDefaultEventVisibilityConditions` and acts only when that argument is set; tests prove the feed, favorites, calendar and account pages still return the hidden event. Web deploys before the API (2.5 to 3 minutes): the argument ships in an API pull request first. → AD-63 Q4.

**G1-2. 13.5 needs a deferred send that does not exist.**
- "One notification per group and source post after a 90-second due time plus up to one run of the scheduled sending job" needs a pending-notification record and a scheduled step; today sends are inline in the Ingestor.
- "At most once per series per user within 7 days" needs per-user, per-group send state; no table holds it.
- *AC correction for 13.5:* host the due-time step in the existing 5-minute `job-engine-sweep` (no new Lambda or schedule; AD-58 healing-step precedent), add the pending and per-user tables in the story's migration with RLS enabled, keep `notified_at` as the one marker of the one helper, and update `docs/infrastructure/architecture-diagram.md` and `high-level-overview.md` (CLAUDE.md Section 4). Related open backlog row: IDEA-054 (throttle push bursts when one post yields several events).

**G1-3. 13.1's nightly cross-account list and "less certain detector" notice have no carrier named.**
- *AC correction for 13.1:* a step of an existing scheduled job, sending through the AD-54 moderator notification helper. SES is in the sandbox, so only verified moderator addresses receive the mail (BUG-073 detail). → AD-63 Q3.

**G1-4. New API surface, owned by the stories but not yet named.**
- 13.1: moderator mutations detach, rename, change kind, dissolve (moderator-only, AD-7) and a moderator read of groups.
- 13.4: `Event.group` (id, name, kind, member count) through the AD-17 extended field map (batched, never a per-row query on `Query.events`), a group page query, and the collapse in the list query, which must keep the BUG-090 unique tie-break, `totalCount` and `perDayLimit` correct.
- *AC correction:* each story names its fields; 13.4 ships API then web (already stated). No GraphQL field may carry the core name or the series key (AD-63 Rule 8).

**G1-5. Merge, delete and RLS plumbing for the new table and column (13.1).**
- `mergeEvents` / `undoEventMerge` and the `event_merges` journal must carry a loser's `group_id` (the Story 12.1 `registration_options` precedent: a journal column with an empty default).
- `events.group_id -> event_groups` and `event_groups.anchor_event_id -> events` form a foreign-key cycle. `getTablesInDeleteOrder` (`packages/database/delete-order.ts`, used by the test cleanup and the row-count ratchet) derives its order from the FK graph, so the story must say how the cycle is handled (for example `ON DELETE SET NULL` on one edge and the helper skipping it, as it does for the `events` self-reference).
- Every `public` table has RLS enabled (migration 0084); `event_groups` follows (`ALTER TABLE ... ENABLE ROW LEVEL SECURITY`, server-only, as `outbound_link_blocks`).
- *AC correction for 13.1.*

**G1-6. 13.3's split writes rows the harness does not write today.**
- A split inserts new events, moves schedules, adds `event_posts` links and slugs, and copies `favorites` rows (a user table under RLS). The Story 0.55 harness allows inserts only of rows with ids the script made itself (since 12.1b), which covers this, but the writer role needs the grants.
- `events` has `unique(post_id, extraction_ordinal)`: each new event of one post needs its own ordinal (AD-48 next-free precedent) or another rule.
- *AC correction for 13.3:* name the grants in the owner-run steps; state the ordinal rule; calendar entries stay with their schedule (PRD FR146).

**No IaC gap otherwise:** groups are database tables; detection runs inside the existing ingestion path and scheduled jobs; no new vendor call (no model call, AD-63 Rule 3).

## Gate 3: foundational and cross-cutting dependencies

**G3-1. "The ranked list" has no owning story and no master definition (13.4).** Gate 3 trigger: a dependency referenced in the PRD and the epic with no story anywhere in `epics.md`. → Question Q6; candidate P2 below.

**G3-2. The duplicate-sweep gate has no owning story and no master query (13.1 or 13.3).** The 80% gate is measured by `recall-classes.sql` (class 4, after AD-38 Rule 6 exclusions), which exists only on the PR 87 branch. → Question Q8; candidate P1 below. Detail under "Duplicate sweep".

**G3-3. The AD-63 normaliser is shared by 13.1, 13.3, 13.4 and 13.5.** It is owned by 13.1 (first needer), a `packages/domain` function with 100% unit tests. No new story; 13.3 to 13.5 import it.

**G3-4. Core names of existing events are code-rule names (13.1 pre-step, 13.3).** The 12.16 precision (35 of 35 series pairs right, no unrelated pair linked) was measured on model core names. Existing events carry the Story 11.11 code-rule name (about 73% right on its test set), and 13.3 groups exactly those events. *AC correction for the 13.1 pre-step:* also measure the normaliser and the detectors on stored code-rule names of active events, read-only.

**G3-5. BUG-073 is not tracked on master.** 13.5 depends on it, but the row lives only on the PR 87 branch. *Proposal:* add the row to master's `backlog.yaml` (code half done, PR #93; open: a production push check). Not added by this sweep.

**G3-6. UX has no owner for any Epic 13 surface.** See "UX". *Proposal:* a UX step before 13.4 is created (and before 13.1's moderator screen).

**Cross-epic checks:**
- Story 11.10 (race pack, done): a merged race-pack event joins no group; an unmerged one is a logistics event and joins its main event's ACTIVITY group (PRD 3.20). The caller's shorthand "race-pack pickups join no group" is too broad; AD-63 Rule 1 states the PRD rule.
- Story 11.13 ratchet: holds; 13.4's moderator or display code must not name `activityType` either, so a moderator "why hidden" view shows the group link, not the type.
- Story 11.27 (in progress) adds `EventType.ACTIVITY`; a third "activity". AD-63 Rule 14 keeps the names apart.
- Story 11.24 (tier merge switch) and AD-62: independent; a tier-merged event is one event and can join a group like any other.
- AD-54 (moderator notifications) and AD-53 (job engine): reused, not changed.

## Proposed prerequisite stories (not written; for the owner)

| # | Proposal | Classification by the numbering rule | Recommendation |
|---|---|---|---|
| P1 | Re-state the reachable-pair measure on master as a read-only script and count it on production. | tooling, but small and used once | **No new story:** add it to the Small local pre-step of Story 13.1 (AC correction below). |
| P2 | Define and build "the ranked list" for Discovery. | outside this epic (feature scope) | Owner decides (Q6). If the collapse must wait for it, a `bmad-correct-course` adds a story; otherwise 13.4 collapses on the next-date order. |
| P3 | Discovery request argument on `Query.events`. | single-story split off 13.2 | **No new story:** AC correction to 13.2 (G1-1). |

## AC corrections (for `bmad-create-story`; none applied to `epics.md`)

- **13.1 pre-step:** add (a) the reachable-pair count, with the query re-stated on master; (b) the normaliser and detector check on stored code-rule names of active events (G3-4); (c) the place-country coverage of active main schedules (how many have a settled `countryCode`), for AD-63 Q2. Results amend AD-63's constants.
- **13.1:** RLS on `event_groups`; journal column for `group_id` in `event_merges`; the FK cycle and the delete-order helper (G1-5); carrier of the nightly list (G1-3); moderator mutations named (G1-4); detector switches default off asserted in tests; the "dissolve restores every member" test; the series-key column added to the exposure ratchet.
- **13.1 "Depends on":** the duplicate sweep moves to 13.3 if the owner accepts Q8.
- **13.2:** the Discovery argument and the per-page tests (G1-1); the moderator undo is the 13.1 detach (Q5).
- **13.3:** grants, ordinal rule, calendar entries stay with the schedule (G1-6); "several places" decided by `venueTextsSamePlace` and the geocoded country unless the owner chooses the AD-38 normaliser (Q9).
- **13.4:** `Event.group` through the AD-17 field map; collapse keeps the BUG-090 tie-break, `totalCount` and `perDayLimit`; UX precondition like Story 11.14's; group name per Q7.
- **13.5:** deferred send in the 5-minute sweep, new tables with RLS, infra docs (G1-2); a recorded production push check first (G3-5).
- **Order:** unchanged (13.1, then 13.2 and 13.3, then 13.4, then 13.5). If Q8 is accepted, 13.1 and 13.2 no longer wait for the sweep; only 13.3 does.

## Duplicate sweep (the "about 80% of reachable pairs" prerequisite)

**What the term means.** PR 87's AD-36 Rule 10 and backlog row IDEA-261019-0i7 (both only on the PR 87 branch): "of the reachable same-name pairs (class 4 of `recall-classes.sql`), at least 80% are merged, dismissed, or have a candidate no older than 7 days, and the legacy class has been swept". Reachable = same account, same normalised name, different posts, created after the matcher's first candidate, dates within 2 days; the 80% is an `[ASSUMPTION]`.

**What the repo documents.**
- 2026-10-19: 178 reachable pairs, 23 with a candidate (12.9%); 2026-10-20: 181 reachable, 25 with a candidate (14%), and 123 pairs (68%) could not reach `mid` until a stub rule existed, so "the gate cannot be met by the sweep alone".
- 2026-10-25: the stub-repeat rule and the scan mode (`--scan-stubs`) were built (AD-30 Rule 7, amended); the mid-to-high promotion was built the same day.
- 2026-10-30: IDEA-110 (one venue spelled two ways) and IDEA-107 (expiring dead suggestions) were built and are `done` on master's board. A recount the same day found 16 groups holding 37 of 663 distinct upcoming events (5.6%) with the same account, strict name and main start date; the IDEA-0i7 detail recommends tracking that number instead of building an exact-repeat predicate.
- The AI dedup review (export, apply workflow, daily skill) is built; its piece C row stays open "until the owner reviews one shadow run".
- 2026-12-19: Story 11.11's race-pack step found 0 race-pack events to act on, before and after Story 11.15.
- Not in the repo: the results of the production drain, scan and expiry runs after 2026-10-30 (the owner's session notes mention applied runs; the repo has no run record).

**What is unknown.** The current reachable-pair coverage; the pending queue size and age; whether the AI review apply runs live; whether the 2026-10-19 query still runs on today's schema (`event_match_candidates` statuses, the expiry state, the merged-into column).

**What the owner would run (read-only, production role):**
1. `recall-classes.sql` from the PR 87 branch (`planning-artifacts/event-insight-poc/results/prod-findings-review-2026-10-19-queries/`), re-checked against today's schema, counting class 4 as merged, dismissed or holding a candidate no older than 7 days. Better: the 13.1 pre-step re-states it on master (P1).
2. `tsx apps/backend/src/drain-event-match-backlog.ts --moderator-id <uuid> --evaluate-only` (pending suggestions that would auto-link today).
3. The same with `--scan-stubs --evaluate-only` (stub repeats left to merge, and the near-miss list).
4. A count of `event_match_candidates` with status `pending`, split by age (7 days or less, older).
5. The 2026-10-30 measure again: distinct upcoming events in a same-account, same strict name, same main start date group.

**Finding:** the sweep's state is unknown on master. The gate is undefined on master, and the last documented measurement is from 2026-10-20 (14%). The tools that move the measure (drain, scan, expiry, AI review) are built. Under PRD 3.20 the gate blocks only the grouping of existing events, which is Story 13.3.

## UX

**What exists.** Nothing for Epic 13 in `design-artifacts/UX-festgrid-run-1/` (EXPERIENCE.md, EVENT-CARD-DESIGN.md, DESIGN.md, prototypes): no "(N locations)" series card, no "part of <group>" label, no group page, no moderator group-review screen. Related designs that a UX step can build on: the Related Events area and the Post Collection Page (EXPERIENCE.md items 2 and 3), the neobrutalist grid card (`prototypes/neobrutalism/event-grid-2-col.html`, `EventCard`, its parity gate) and the event detail timeline (`prototypes/neobrutalism/event-detail-timeline.html`), and the moderator duplicate-events tool in code (`apps/web/src/app/[locale]/moderator/tools/duplicate-events-content.tsx`, no UX document).

**What it blocks.** Story 13.4 entirely (card, label, group page, EN and ID copy, accessibility cases). Story 13.1's moderator screen (detach, rename, change kind, dissolve). Story 13.5's notification text (copy only). Not 13.2 (no new visible surface beyond the moderator view) and not 13.3 (data only).

**How to produce it.** `bmad-ux` (Sally) writes a "Planned: Epic 13 surfaces" section in EXPERIENCE.md (series card states at 320 to 1280 px, label, group page per kind, moderator actions, copy, accessibility floor); then a prototype in the neobrutalism set (HTML), approved by the owner, as for Story 11.14. `bmad-png-to-html` applies only if the owner supplies reference images. `prototype-parity` is used later, at implementation.

**Where it fits.** In parallel with the 13.1 pre-step, finished before 13.4 is created (a precondition like Story 11.14's). The moderator part can either be in the same UX run before 13.1 is created, or 13.1 can ship its moderator screen on the duplicate-events tool pattern with a short UX note (owner's choice). It does not block the epic as a whole.

## Questions for the owner (AD-63 OPEN items)

- **Q1 (Rule 2).** Which group wins when one event qualifies for two? *Recommendation:* an event with an activity type other than `NONE` goes to the ACTIVITY group of its main event only; otherwise the first detector in a fixed order wins and the event is never moved later by a detector (only by a moderator).
- **Q2 (Rule 4).** What is a "settled" country? *Recommendation:* the main schedule's geocoded `countryCode`, with `location_resolution` neither `online` nor `account_default`; anything else is unsettled and joins no group. The 13.1 pre-step counts the coverage.
- **Q3 (Rule 5).** Carrier of the nightly cross-account list and the less-certain notice? *Recommendation:* the AD-54 helper (moderator mail, sandbox-capable), sent by a step of an existing scheduled job.
- **Q4 (Rule 6).** Discovery-only hiding in a choke point every page uses? *Recommendation:* the condition stays in `buildDefaultEventVisibilityConditions` but acts only on requests marked as Discovery by a new `Query.events` argument (G1-1).
- **Q5 (Rule 6).** How does a moderator undo the hiding? *Recommendation:* the 13.1 "detach" action; no stored override, so the rule stays read-time.
- **Q6 (Rule 7).** The collapse waits for an undefined ranked list. *Recommendation:* allow the collapse on today's next-date order (nearest upcoming occurrence is the card) and record "ranked list" as a later improvement; otherwise a correction course must define the ranked list first and 13.4 ships the label and group page only.
- **Q7 (Rule 8).** Where does the group name come from? *Recommendation:* the anchor's or first member's `event_name` (the umbrella text for a title-pattern programme), moderator-editable; never `core_event_name` or the series key.
- **Q8 (Rule 12).** Which stories does the duplicate-sweep gate block, and where is its query? *Recommendation:* only 13.3 (grouping existing events); 13.1 ships with every detector switch off; the 13.1 pre-step re-states the reachable-pair query on master and counts it.
- **Q9 (Rule 13).** Carry PR 87's place normaliser and gazetteer (AD-38)? *Recommendation:* no; decide "several places" with `venueTextsSamePlace` and the geocoded country.

## Contradictions found between PRD, epics and spine

1. PRD 3.20 hides logistics in Discovery only, yet points at the choke point every page uses and at the vendor-only precedent that hides everywhere (Q4).
2. The epic makes 13.1 depend on the duplicate sweep; the PRD gates only the grouping of existing events (Q8).
3. PRD 4.24 gives `EventGroup` a displayed `name` while AD-60 and the Story 11.13 ratchet forbid displaying the core name; nothing says where the name comes from (Q7).
4. 13.2 says moderators can "override" the hiding while the PRD says the rule is "computed when read, never stored as a decision" (Q5).
5. The proposal (Part E) says AD-63 carries AD-38 rules 1 to 6, but no Epic 13 story builds the place normaliser or the gazetteer (Q9).
6. PRD 3.20 says push cannot be sent in production; the BUG-073 code half has been on master since 2026-10-22, and the repo records no production check either way (G3-5).
7. The 12.16 precision is for model core names; existing events hold code-rule names (G3-4).

## Owner answers (2026-12-27)

Answered in chat; AD-63, PRD 3.20 and `epics.md` carry them. The report above stays as written on 2026-12-23.

| Question | Answer |
|---|---|
| Q1 | The main event's ACTIVITY group first; otherwise the first detector, moved later only by a moderator |
| Q2 | Geocoded country, not from an online or account-default location |
| Q3 | A group review queue of the moderator skills, not mail (this differs from the recommendation) |
| Q4 | Discovery list, Discovery search and filters, and Scout |
| Q5 | Detach |
| Q6 | No ranked list is needed: the card stands for the nearest upcoming occurrence (this differs from the recommendation); card design "C2" (EXPERIENCE.md) |
| Q7 | The group name comes from the core name (this differs from the recommendation; AD-60 Rule 5 amended) |
| Q8 | The sweep gates Story 13.3 only |
| Q9 | `venueTextsSamePlace` and the geocoded country; no gazetteer |

**Facts newer than the report.** Story 11.32 is done and printed NOT MATERIAL, so the Q1 recommendation stood. Story 11.36
is done: month-only look-alikes are 7.0% of active events (14.5% with marked rows), above AD-63's 1% note, so the month
rule's switch decision (Story 11.37) comes before the sweep is measured for Story 13.3. `Query.discovery` (Epic 15) is on master; the web
uses it for the default list once Stories 15.7 to 15.10 (in progress on 2026-12-27) merge.

**Local measurements and checks:** `_bmad-output/poc/event-groups/local-poc-runbook.md`.

