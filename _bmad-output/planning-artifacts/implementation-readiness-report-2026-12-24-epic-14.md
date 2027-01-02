---
stepsCompleted: [1, 2, 3, 4, 5, 6]
scope: Epic 14 (Personalized Discovery) only
documentsIncluded:
  - prds/festgrid-prd-2026-07-10-2047/prd.md (3.21, 3.22, Section 5 amendments, KPIs, 8.6)
  - festgrid-architecture-spine.md (AD-64 to AD-69; AD-63 where linked)
  - epics.md (Epic 14)
  - discovery-bucket-plan-2026-12-23.md
  - ux-designs/ux-festgrid-2026-11-13/
  - architecture/architecture-festgrid-2026-12-24-discovery/reviews/ (three reviews)
---

# Implementation Readiness Assessment Report: Epic 14

**Date:** 2026-12-24
**Project:** festgrid
**Verdict:** **NEEDS WORK** (2 critical, 13 major, 18 minor)

How it was run: non-interactively. **Assumption:** the documents listed above, named in the request, are the confirmed set. The large files were read by section. Code claims were checked by reading the code on this branch; no test, deployment or production query was run. Severity: critical blocks at least one story from starting or going live; major leads to rework or lets two stories diverge; minor can be settled when the story is created.

## Document Discovery

| Type | Used | Issue |
| --- | --- | --- |
| PRD | `prd.md`, Sections 3.21 and 3.22 | No duplicate |
| Architecture | AD-64 to AD-69 | Rewritten after the three reviews and not reviewed again until now |
| Epics | `epics.md`, Epic 14, eight stories | No duplicate |
| UX | `ux-designs/ux-festgrid-2026-11-13/` | Covers Epic 10 job screens only; nothing for Epic 14 |

## PRD Analysis

### Functional Requirements

The PRD text is the source. Each FR is split here into requirements that can be traced.

| FR | Requirements |
| --- | --- |
| FR148 | (a) one server-kept bucket per signed-in user; (b) default list plus Today and Next 7 days, 200 each; (c) next batches, at most 2 per visit, then date order, no repeats; (d) visibility rules still apply; (e) Next and Previous follow the order; (f) read under 500 ms for 95% |
| FR149 | (a) area from saved or browser location; (b) interest scores 5, 2, 1, each event once; (c) a read does not count once the event is Not interested; (d) religion and holiday neutral; (e) no subscriptions, no inferred attributes; (f) fallback to area and date, then date |
| FR150 | (a) 6/2/1/1 in every 10 cards, with empty shares given to others; (b) account cap 2 in 10 and 20 per list; (c) religion and holiday at most 20% |
| FR151 | (a) 1 rebuild per 30 minutes and 6 per day, batches included; (b) daily run after scrape and extraction, frequent users, at most 500; (c) staleness; (d) stale shown first; (e) Today and Next 7 built before showing after a day change; (f) 4 old and 6 anonymous for a returning user; (g) pull-to-refresh; (h) build under 2 s for 95% |
| FR152 | (a) seen after 60% for 1 s, ranked below unseen, with exceptions; (b) seen list on the device, 500; (c) Not interested with Undo; (d) category halved for 2 weeks, restored by a favorite or calendar addition |
| FR153 | (a) switch, on by default; (b) reset; (c) owner-only data, never in analytics or logs; (d) account deletion rule |
| FR154 | (a) shared anonymous bucket after every daily scrape; (b) 30 km first within each week; (c) nothing kept per visitor |
| FR155 | (a) impressions with position and source; (b) comparison behind a flag; (c) ships with the list |
| FR156 | (a) record on open; (b) History page; (c) keep-history switch with a deletion question; (d) clear all; (e) deleted after 90 days; (f) blocked from session replay |

Total: 9 FRs, 43 traced requirements.

### Non-Functional Requirements

1. Speed: 500 ms read, 2 s build, for 95% of requests; the daily run must not slow the app.
2. WCAG 2.2 AA with the three suites; a button equivalent to pull-to-refresh.
3. English and Indonesian text.
4. PDP Law: counsel review before the feature is turned on for the public.
5. Location reuse boundary: no coordinates or location name in the bucket; the browser location is never stored.
6. AWS free quota.
7. KPI: favorite and calendar-add rate per impression, by position, against date order (target at least 10% better); fewer than 5% turn personalization off.

### PRD Completeness Assessment

Detailed and mostly testable. Its gaps are the composition rules when caps cannot be met (M6), whether the legal review covers history (C2), and the effect of the rebuild limits on batches (M3).

## Epic Coverage Validation

### Coverage Matrix

| FR | Stories | Status |
| --- | --- | --- |
| FR148 | 14.4, 14.5, 14.6 | Covered; (c) mostly unreachable (M3), (d) misses the time window (M5) |
| FR149 | 14.1, 14.3 | Partial: (c) is in no AD or story (m3) |
| FR150 | 14.1 | Covered, but not testable as written (M6) |
| FR151 | 14.4, 14.5, 14.8 | Covered; (a) conflicts with inline builds (M4), (b) gate incomplete (M13) |
| FR152 | 14.1, 14.6 | Partial: calendar addition missing from (d) (m1); Not interested fails in the control arm (M1) |
| FR153 | 14.2, 14.7 | Covered |
| FR154 | 14.8 | Covered; behaviour before 14.8 undefined (M2), (b) undefined for a list not sorted by date (M6) |
| FR155 | 14.5 | Partial: the KPI cannot be computed (M10) |
| FR156 | 14.3, 14.8 | Partial: (c) has no Settings story (M9), (e) depends on the switch (C2) |

### Coverage Statistics

- PRD FRs in scope: 9. With at least one story: 9 (100%).
- Fully covered by testable criteria: 1 (FR153). The other 8 have a gap named above.
- The `epics.md` coverage map lists FR148 to 14.4 and 14.5 only (14.6 is missing) and FR152 to 14.6 only (14.1 is missing).

## UX Alignment Assessment

### UX Document Status

**Not found for Epic 14.** Missing (needed by):

- **History page** (14.3): entry in the user menu, list, ended and empty states, Clear all with confirmation, the "Also delete the saved history?" dialog including what Cancel does.
- **Settings** (14.3, 14.7): where the two switches and the reset live. `/settings/account` has a notifications tab but no personalization or privacy section.
- **"Not interested"** (14.6): its place on the card and detail page, the Undo pattern and its duration, focus after the card leaves.
- **Pull-to-refresh and its button** (14.5): progress, "nothing new" when the rebuild limit applies, signed-out behaviour. No implementation exists today.
- **Discovery header** (14.5): what replaces the event count (M11).
- **First visit and Today after a day change** (14.4, 14.5): the loading state during a build of up to 2 s.
- **Signed-out location** (14.8): whether the list waits for location, because the order may not change after the first response.
- **English and Indonesian copy**, and the privacy text.

### Alignment Issues

See C1, C2 and M11.

## Epic Quality Review

The epic delivers user value and does not depend on a later epic. Stories 14.1 and 14.2 are enabling stories (m8). Backward dependencies are correctly listed, except the hidden ones in M2 and M9.

| Story | Size | Dependencies | Criteria |
| --- | --- | --- | --- |
| 14.1 | Fits | None | Not determinate (M6) |
| 14.2 | Fits | None | Clear |
| 14.3 | Medium | Retention in 14.8 (C2) | Paging and navigation open (M7) |
| 14.4 | Too large (M8) | Hidden on 14.8 (M2) | Good on limits |
| 14.5 | Large | Clears on off and reset, built in 14.7 | Control arm conflict (M1) |
| 14.6 | Three features (M8) | Fine | Batch limits (M3) |
| 14.7 | Fits | Fine | Privacy text has no home (C2) |
| 14.8 | Too large (M8) | Fine | Gate incomplete (M13) |

### Critical

**C1. No UX exists for any Epic 14 screen.** The epic itself lists it as a prerequisite, and 14.3 is third in the order.
*Fix:* run `bmad-ux` for the list above. Do History and its Settings switch first so that 14.3 is not held up.

**C2. History starts collecting data before the legal, privacy and deletion parts exist.** Story 14.3 records which events each user opened and how long they read, by default, and is outside the server switch. AD-69 says it prevents "profiles built before the legal review", and PDP-relevant topics (health, religion) are readable from this list. The privacy text arrives in 14.7, and no privacy page or text was found in the web app or its messages. The 90-day deletion runs only in the 14.8 tick, which is off while the switch is off, so PRD 3.22's deletion would not happen.
*Fix:* the owner decides whether the counsel review covers history. Then give history its own switch, or hold 14.3's release until the review. Move the history privacy text into 14.3, and run the retention delete there from the existing daily notifier sweep, whatever the switch says.

### Major

**M1. "Not interested" events come back for the control arm.** AD-69 rule 2 has the control arm send no `discovery` input, but AD-64 rule 1 applies the exclusion only to `discovery` reads. FR152 fails on the next load. Open days are also not recorded for these users (AD-67 rule 7).
*Fix:* the control arm sends `discovery` with an explicit date-order option and gets `source: DATE`.

**M2. Story 14.4 needs Story 14.8.** It must satisfy "the contract of AD-65", which includes `MERGED` and `ANONYMOUS`, but the anonymous bucket is built in 14.8. What signed-out visitors get before that is not stated. The switch is also inconsistent: AD-69 returns `DATE` for signed-in users only, while 14.4 says the response is `DATE` without that limit. AD-69 stops the daily run, so visitors have no post-scrape list until the legal review, although their bucket holds no personal data.
*Fix:* limit 14.4 to `OWN` and `DATE`, with signed-out returning `DATE`. Say whether the anonymous bucket is under the switch; proposed: it is not.

**M3. The next personalized batch will rarely be available.** A stale bucket is rebuilt on open, which uses the 30-minute slot. A user who reaches card 180 within 30 minutes is refused, and two batches need a visit of over an hour. "The client asks once" does not say whether it asks again. This follows from the owner's decision that batches keep the 30-minute gap.
*Fix (owner):* exempt batches from the 30 minutes and keep the daily limit of 6, or accept this and drop "2 per visit".

**M4. Inline builds bypass the rebuild limits.** PRD FR151 allows 6 rebuilds a day. AD-66 rule 2 builds inline whenever the row is missing or the day has changed, and rule 6 limits only the mutation (and batches). Off and on, or repeated resets, give unlimited builds; if the budget did apply, a user past the limit would have no bucket. Two tabs can also build at the same time.
*Fix:* every on-demand build, inline included, claims the same budget. When refused, serve the old row, else the date order. State that the daily run does not count.

**M5. A read does not re-apply the Today or Next 7 days window.** AD-64 rule 1 applies the default visibility rules, which only remove ended events. Yesterday's lists are served in `MERGED`, while the anonymous row is being rebuilt, after a failed build, and to viewers outside the Jakarta day. Events outside the window can then show under Today.
*Fix:* add "for `TODAY` and `NEXT_7_DAYS`, apply the time window in the request timezone" to the pipeline and to 14.4's criteria.

**M6. The ranking rules in 14.1 are not determinate enough for 100% tests.** Open points:

- how area and interest combine, and what counts as an area match (saved locations have a radius);
- how exploration events are picked (no seed is defined);
- what "20%" is a share of when a list has 5 events, and whether caps relax or drop events when they cannot be met;
- whether the caps still hold after `mergeBuckets`, `orderByProximity` and read-time filtering;
- how "within each week" works on an anonymous list that is not in date order, and when a week starts.

*Fix:* add a short rule table with worked examples to AD-64, state that caps apply at build time only, and define proximity order as week, then within 30 km, then original position.

**M7. History paging and navigation are undefined.** Opening an event moves it to the top, so offset paging (the existing pattern) repeats and skips rows, and Next and Previous shift as the user moves. AD-65's pinned store covers only Discovery. The nearest existing pattern, favorites, puts ids in the URL; copied here, it would expose the viewing list, against PRD 3.22.
*Fix:* freeze the history order in the client store with `fromList=history`, page by a cursor or a fixed "viewed before" time, and ban ids in the URL.

**M8. Stories 14.8, 14.4 and 14.6 are too large.** 14.8 combines a scraper schedule change, two rules, a completion gate, Lambda memory, an alarm, the anonymous bucket, proximity order, the merged list, frequent users and retention.
*Fix:* split them:

- 14.8 into (a) anonymous bucket and signed-out list, (b) daily run, (c) frequent users and merged list. (a) can come right after 14.4.
- 14.4 into (a) the `discovery` read contract and (b) build, refresh and limits.
- 14.6 into (a) Not interested and (b) seen events and next batch.

**M9. Several required writes have no story.** The "Keep viewing history" switch is used in 14.3 but built nowhere, and 14.7 omits it. `UserSettings` and its input have neither new field. The three saved-location mutations must set `inputs_changed_at`, and the first Discovery call must write `open_days`; no story says so. Without them, location changes never make a bucket stale and there are no frequent users.
*Fix:* history switch and its API field in 14.3; `open_days` and the location writers in 14.4; the personalization field in 14.7.

**M10. The KPI cannot be computed from the planned events.** Impressions carry position and source, but `event_favorited` and the calendar event have no position or source criterion. Turning personalization off has no event. The web app uses no PostHog flag today, so what the first load does before flags arrive is undefined. `MERGED` and `ANONYMOUS` both count as `BUCKET`, which blurs the comparison.
*Fix:* add position and source to the favorite and calendar events from Discovery, add an opt-out event, define the flag-loading default, and define an impression. Consider recording the real source.

**M11. The architecture removes the event count that the UI rules require.** AD-65 rule 3 shows no total count with `discovery`. `frontend-ui.md` records the owner's title row of 2026-12-22, with a count pill fed by `events.totalCount`. No story changes it.
*Fix (owner and UX):* return a separate total of matching events, or approve a header without the count and update the rule in 14.5.

**M12. The epic number 14 is already reserved.** `project-context.md` and a `backlog.yaml` row assign Epic 14 to the AI dedup work of open pull request 315.
*Fix:* choose now, before sprint rows and branches exist: renumber this epic to 15, or move the reservation and update both files.

**M13. The daily gate cannot see a scrape that has not returned.** AD-67 rule 2 checks extraction claims and the ingestion queue. Vendor runs return asynchronously by webhook, so posts of a run still pending are not in the database and the gate passes. The day then counts as done, against "once the daily scrape and the extraction have finished".
*Fix:* also require today's `scraper_batch_runs` row to be complete and no pending `scraper_actor_runs` started since it began (the table has no batch key), with the same 05:30 limit.

### Minor

| # | Finding | Fix |
| --- | --- | --- |
| m1 | 14.1 restores a category on a new favorite only; the PRD also says calendar addition. Re-favoriting changes only `deleted_at`, so its time is not stored. | Add calendar; store a re-added time or accept the limit |
| m2 | 14.8 says 100 users per tick; AD-67 now limits by time left. | Drop the number |
| m3 | "A read does not count when the event is Not interested" is in no AD or story. | Add to 14.1 |
| m4 | `nextDiscoveryBatch` takes no location, so a user with only a browser location loses area ranking; its `excludeIds` limit is not stated. | Add both |
| m5 | A merged list can hold up to 400 ids; with two batches this passes the 600 `excludeIds` limit. | Cap merged lists at 200 |
| m6 | No rule for a missing anonymous row (first deploy, dev) or a missing `user_discovery_state` row to lock. | State insert-if-missing |
| m7 | The timezone for daily user builds is not stated. | Stored timezone, else Asia/Jakarta |
| m8 | 14.1 and 14.2 are enabling stories; 14.2 creates tables that later stories use first. | Accept, or move `event_views` to 14.3 |
| m9 | No process tier per story, no sprint rows, no `epic-14-readiness.md`. | Tiers, sprint planning, `bmad-epic-readiness-check` |
| m10 | Plan Sections 2.2, 2.3 and 2.5 still show old rules (14-day seen shift, old table name, old story list). | Mark them superseded |
| m11 | History does not say whether events the user reported appear, or how a 5 to 10 second read is sent when the user leaves. | State both in 14.3 |
| m12 | Settings and Not interested have no rule for the time the server switch is off. | Hide them, or explain |
| m13 | The favorite update in `home-content.tsx` rewrites every query under the `events` key prefix. | Give the pinned list its own key and test it |
| m14 | "Visit" and "app session" are not defined. | One definition, in AD-65 |
| m15 | AD-64 to AD-69 name no enforcing tests, and no story states API-before-web deployment. | Add ratchets and the deploy order |
| m16 | The stack tests pin 4 and 7 schedule rules; the Notifier has no queue URL or permission to read the queue depth. | List in 14.8 |
| m17 | A user who opens the app once a day, on fewer than 3 days a week and after the run, gets the merged list each time and sees a rebuilt bucket only after a pull. | Owner confirms |
| m18 | A user with "hide past events after N days" above 0 can get ended events in the date continuation; the PRD says ended events never appear. | Force 0 for `discovery` |

## Check of the Three Earlier Reviews

**Closed by the rewrite:** Not interested on read; merge resolution; the daily run skipped by an earlier build; the scraper's floating time; `built_by` and `inputs_changed_at`; day against zone name; the reset and off race; the paging contract; ids out of Discovery URLs; no refetch reorder; the explicit `history: true` argument; input limits; auth and cooldown on the mutation; Lambda memory; failure isolation and alarm; cascades; the server switch; seen and account cap values.

**Still open or partly open:**

| Review finding | State |
| --- | --- |
| Adversarial H7 (history paging) | Visibility fixed; paging and navigation open (M7) |
| Adversarial H8 (public limits) | Input limits added; request throttling not adopted, and no reason recorded |
| Adversarial H9, Reality M3 (completion gate) | Queue check added; pending vendor runs open (M13) |
| Adversarial H6 (shared query prefix) | Open (m13) |
| Adversarial M2 (two inline builds) | Open (M4) |
| Adversarial M4, Rubric M3 (caps after build, determinism) | Open (M6) |
| Adversarial M6 (restore time) | Open (m1) |
| Rubric M2 (time window and build zone) | Open (M5, m7) |
| Rubric H8 (control arm) | Solved differently, which causes M1 |
| Rubric M1 (AD-63 marker and ranked list) | AD-63 questions Q4 and Q6 do not mention the `discovery` input yet |
| Rubric M5 (enforcement), M7 (AD-2 exception) | Open (m15); the AD-2 exception is not written down |

**Later owner decisions:** the seen ranking, the 4 and 6 merge and the deletion question agree across PRD, spine and stories. The next batch agrees in wording, but its limits defeat it (M3).

## Code Claims Checked

| Claim | Result |
| --- | --- |
| `Query.events` can take new inputs and is optional-auth | Confirmed |
| Ended events are always filtered on the normal path, so history needs its own branch | Confirmed |
| Scraper runs on `rate(1 day)`; Notifier has no memory setting and no job branching | Confirmed; 14.8 must change all three |
| `computeDistanceKm` exists in the domain package | Confirmed |
| `ph-no-capture` works for session replay | Confirmed in the PostHog options |
| Pull-to-refresh does not exist | No implementation found |
| A visibility hook can record "seen" | `useVisibleOnce` fires once with no dwell time; a new hook is needed |
| 500 ms, 2 s and 1024 MB | Not verifiable by reading; 14.4 and 14.8 measure them |

## Summary and Recommendations

### Overall Readiness Status

**NEEDS WORK.** The architecture is much stronger than the reviewed version and every FR has a story. The epic should not go to sprint planning as it stands. Story 14.2 can be created once the epic number is settled, and 14.1 once M6 is answered. The UI stories wait for UX.

### Critical Issues Requiring Immediate Action

1. C1: UX for all Epic 14 screens, History first.
2. C2: the owner's decision on history before the legal review, with privacy text and deletion in 14.3.

### Recommended Next Steps

1. Owner answers: history and the legal review (C2), batch limits (M3), anonymous bucket and the switch (M2), event count (M11), epic number (M12), occasional visitors (m17).
2. One architecture update for M1, M4, M5, M6, M7 and M13, with the minor AD points.
3. One epic update for M2, M8, M9 and M10, with the minor story points.
4. Run `bmad-ux`, then `bmad-epic-readiness-check`, then sprint planning.

### Final Note

This assessment found 33 issues (2 critical, 13 major, 18 minor) in coverage, UX, architecture and story quality. Most need a sentence or a criterion, not a redesign.

Assessor: Claude (`bmad-check-implementation-readiness`), 2026-12-24.
