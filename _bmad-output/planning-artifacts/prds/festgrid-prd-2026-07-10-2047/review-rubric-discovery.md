# PRD Quality Review — FestDaily, Personalized Discovery amendment

Scope: Sections 3.21 and 3.22 (FR148 to FR156) and the amendments to 3.1, 3.2, 5, 7 and 8.6. Stakes: a pre-launch consumer feature that will feed architecture and stories. Rubric: `bmad-prd` validation checklist. **Reviewer: the same session that drafted the text, run inline without subagents, so this is not an independent review.**

## Overall verdict

The behaviour, the privacy choices and what is left out are stated as decisions and hang together. It is not yet precise enough to write stories from: four points would let two correct implementations behave differently or wrongly. No critical finding.

## Findings

### High

- **H1. Stale Today and Next 7 days lists after a day change** (FR151). A stale bucket is shown first, and a day change makes it stale, so the first visit of a day shows yesterday's "Today" list: after filtering it holds little or none of today's events. *Fix:* when the viewer's day has changed, build before showing (or show date order for Today and Next 7 days until built).
- **H2. The 60/20/10/10 mix has no defined order** (FR150). Shares of 200 events do not say what the first 10 cards hold; four blocks and an interleave both satisfy the text. *Fix:* state that the shares hold in every page of 10.
- **H3. "Not interested" is not usable as written** (FR152). No statement of where the control is (card or detail; reporting is detail-only by rule), whether the event leaves at once, or how to undo it (only a full reset removes it). *Fix:* say card and detail, removed at once, with an undo.
- **H4. No speed requirement for building the bucket** (FR151, Section 5). A first-time user waits for the build, and three lists are built per run; `Query.events` has a stricter budget than the 500 ms API target, and nothing says which applies. *Fix:* set a budget for reading a bucket and one for building it.

### Medium

- **M1. Category lowering is undefined** (FR152): by how much, over what period the three marks count, what an event with two categories does, and what "restores" means.
- **M2. "Moves down as if 14 days later"** (FR152) is defined against date order, but the bucket is not ordered by date alone. *Fix:* leave the measure to architecture and state the intent, or define it against position.
- **M3. History can reveal religion more than categories do** (3.22, Section 5): it stores which events a person read. The PDP note covers inference for the bucket, not this store. *Fix:* include History in the counsel review.
- **M4. Session replay** (FR155, 3.22, Section 5 Analytics). "Never sent to analytics" can be broken by PostHog session recording of the History page or the cards. *Fix:* require masking. Whether replay is on today was not checked.
- **M5. Signed-out "near the visitor first"** (FR154) has no distance and no order after the near ones.
- **M6. Accessibility and language** (Section 5 Accessibility): the History page and the new controls are not in the list of surfaces with a conformance target.

### Low

- **L1.** Only "clear all" for History; no removal of one entry.
- **L2.** The per-account cap is still an `[ASSUMPTION]`; the frontmatter says `final`.
- **L3.** FR148 to FR156 are not in the FR inventory of `epics.md`.
- **L4.** FR156 carries the marker "Personalized Discovery" although History works with personalization off.

## Resolution (2026-12-24)

H1 to H4 are fixed in the PRD. H1: the owner added a rebuild of all buckets after the daily scrape and extraction; a day change also builds Today and Next 7 days before showing them. H2: shares hold in every 10 cards. H3: card and detail, removed at once, with Undo. H4: read under 500 ms, build under 2 s (95%, not measured). M1 to M6 are also resolved with the owner. M3: a keep-history switch was chosen; History was not added to the counsel review text. Low findings are open. The verdicts below describe the text before these fixes.

## By dimension

| Dimension | Verdict |
|---|---|
| Decision-readiness | strong |
| Substance over theater | strong |
| Strategic coherence | adequate: the KPI targets are declared first guesses |
| Done-ness clarity | thin: H1 to H4, M1, M2, M5 |
| Scope honesty | strong: version 1 exclusions are listed, one assumption left |
| Downstream usability | adequate: IDs are contiguous; "bucket", "seen" and "read" are used consistently |
| Shape fit | adequate: no user journeys were added, in line with the rest of this capability-style PRD |
