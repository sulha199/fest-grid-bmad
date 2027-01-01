---
backlog_id: CC-261223-ed3
---

# Sprint Change Proposal: the core event name as a dedup name clue (capped at mid), and a data check for registration and announcement posts

Date: 2026-12-23. Trigger: owner request of 2026-12-23 ("`core_event_name` should become a STRONG clue in dedup, stronger than the
raw event name"). Mode: batch (the owner was not available during the run; every decision below is the owner's or is listed in
section 9 as an assumption or an OPEN question with a recommendation). Scope classification: **Moderate** (three new stories in Epic 11,
three new slices, an AD-30 Rule 7 amendment marked PLANNED, one PRD sentence marked PLANNED, notes on AD-63 and the Epic 13 readiness
report; no MVP change, no migration, no prompt change).

## 1. Issue summary

The post-extraction call (AD-60, Story 11.4) returns a **core event name** per event (a matching input, never shown). Older events got
one from the code rule of Story 11.11 (`deriveCoreEventName`). The owner reads it as a stronger "is this the same event" clue than the
raw name, which carries the post's framing.

Checked in this run (file references re-verified on `fe18827a`):

1. **The ordinary dedup path reads only the raw `event_name`** (`apps/backend/src/lib/events/match-event-to-existing.ts`,
   `findMatchingEvent`).
2. **The core name is read only on the race-pack path** (Story 11.10): `findRacePackMatch` with `buildRacePackNameCondition` and
   `selectRacePackNameInput` (`packages/domain/src/events/race-pack-match.ts`).
3. **The Epic 13 readiness report states the opposite.** `epic-readiness/epic-13-readiness.md` ("What exists today", row "Dedup
   matcher") says the matcher "already uses `COALESCE(NULLIF(core_event_name, ''), event_name)` as the name input". That holds for the
   race-pack search only. A correction note is added to the report (section 4.6).
4. **Tiers** (`packages/domain/src/events/match-scoring.ts`, `decideMatchTier`): each pair gets `high`, `mid` or `low`.
5. **Effects** (`write-ingestion-decision.ts`): `high` = enrich in place (overwrite and prune, not undoable, no `event_merges` row);
   `mid` = a new event plus one `event_match_candidates` row for a moderator or the AI reviewer (AD-45); `low` = a new event. The
   `event_dedup_decision` line carries numbers only (`build-dedup-decision-log.ts`).
6. **Other readers of the raw name:** the backlog drain and `evaluateBacklogRow` (`apps/backend/src/lib/events/drain-match-backlog.ts`),
   the AI review export (`dedup-review-export.ts`, through `evaluateBacklogRow`), the AI floor (`namesContradictForReview`), and the
   moderator re-extract preview and Apply (`build-reextraction-preview.ts`, `apply-post-reextraction.ts`, through
   `evaluateIngestionMatch` / `findMatchingEvent`).
7. **The index exists:** `idx_events_core_event_name_trgm` (partial GIN trigram, `deleted_at IS NULL`, migration 0106). Admission through
   the core name needs **no migration**.
8. **Real `activity_type` values** (`packages/domain/src/events/extraction-facts.ts`, `ACTIVITY_TYPES`, the frozen post-extraction
   schema): `NONE`, `RACE_PACK_COLLECTION`, `REGISTRATION`, `TECHNICAL_MEETING`, `AWARDING`, `ANNOUNCEMENT`, `SIDE_ACTIVITY`, `OTHER`.
   The column is plain `text` (no CHECK); the Story 11.11 code rule never writes `NONE` and writes `null` when no cue word matched, so
   stored values are `null` (old events without a cue), a code-rule type (old events with a cue), or a model value (new posts).
9. **Coverage** (story files 11.11 and 11.15): of 1,233 active events, 257 had a core name before Story 11.11 and all had one after
   (about 976 from the code rule); layer 2 (11.15) filled 0 (it fills only empty ones; a wrong code-rule core is never corrected). The
   fill rate of the model's core on new posts since 2026-12-16 is **unknown**.
10. **Rule 7 governs every value here:** AD-30 Rule 7's 2026-10-12 amendment says "changing any value below is a spine amendment, not a
    code-only edit". This change needs a spine amendment (section 4.4).

### Owner decisions (2026-12-23, recorded as given)

- **D1: the core-name lift is capped at `mid` in stage 1.** The core name adds recall into the moderator and AI-review queue; it never
  alone lifts a pair to `high` (auto-link, enrich in place, not undoable). Reason: in the POC (findings 12.16) the same core name also
  joined programme siblings that are separate events.
- **D2: a registration or announcement post versus its main event: ideally ONE event (merged), but the data is checked before the rule
  is fixed.** This is the open contradiction between the AD-30 deadline-post rule (BUG-063: a deadline post and a race-day post of one
  event are expected weeks apart and should become one event) and PRD 3.20 / AD-63 (an activity type other than `NONE` puts that event
  in the ACTIVITY group of its main event; `REGISTRATION` and `ANNOUNCEMENT` are hidden behind it in Discovery). Stage 1 does not decide
  it in code: activity-mismatched pairs get no core lift (today's behaviour) until a read-only data check (section 7, Story 11.32) routes
  the decision.

## 2. Impact analysis

### 2.1 Checklist record

| Item | Status | Finding |
|---|---|---|
| 1.1 Trigger | [x] | Owner request 2026-12-23; no single trigger story. |
| 1.2 Problem | [x] | Recall gap: dedup ignores the core name outside the race-pack path; plus the D2 contradiction between AD-30 and AD-63. |
| 1.3 Evidence | [x] | Code read in this run (section 1); POC 12.16 for the cap; counts come from Story 11.32. |
| 2.1 Current epic | [x] | Epic 11 absorbs it as three stories; nothing done is reopened (11.10's race-pack path is untouched). |
| 2.2 Epic changes | [x] | Epic 11 gains 11.30, 11.31, 11.32 and Order step (8). |
| 2.3 Other epics | [!] | Epic 13: AD-63 gains a note (same core = link signal, never a merge on its own; Q1 waits for the D2 check); the readiness report gains a correction. Epic 13's stories are not edited (section 4.6). Epic 12: none. |
| 2.4 New or obsolete epics | [N/A] | None. |
| 2.5 Order | [x] | Independent of L8, C9, L9 and C4; before the duplicate sweep is measured and before or together with Story 13.1 (section 5). |
| 3.1 PRD | [!] | One sentence in Section 3.7 Cross-Post Event Matching, marked PLANNED (section 4.3). Section 3.20 is not edited now; the D2 route says which text changes. |
| 3.2 Architecture | [!] | AD-30 Rule 7 planned amendment "rule B, core-name clue" (section 4.4); AD-63 note (4.5); AD-45: one planned floor clause (OPEN Q-f); AD-60, AD-61: no text change. |
| 3.3 UX | [N/A] | No screen. The moderator queue may grow (measured in shadow). |
| 3.4 Other artifacts | [x] | No migration, no queue, no Lambda added; one environment variable on the Lambdas that run the matcher; `docs/infrastructure/7-event-dedup.md` and the dedup flow diagram (`diagrams/event-dedup-flow.html`, required by `project-rules/backend-database.md`) change in Story 11.30; the architecture diagram does not (CLAUDE.md section 4 is not triggered). |
| 4.1 Direct adjustment | Viable | Effort medium, risk low to medium (shadow first, mid cap). |
| 4.2 Rollback | Not viable | Nothing to roll back. |
| 4.3 MVP review | Not needed | MVP unchanged. |

### 2.2 What the core clue can and cannot change (arithmetic from the code)

The clue mainly changes which existing events are considered for a new event, and rarely the tier of a pair that is already
considered; a lift from `mid` to `high` is exactly what D1 forbids. Much of the possible gain sits in the activity-mismatched class
that stage 1 excludes (D2), so the expected stage-1 benefit is modest until Story 11.32 routes that class; the shadow log
(`coreAdmitted`, `coreGate`) measures it.

### 2.3 Artifact conflicts

- **PRD:** Section 3.7 Matching (one planned sentence). The D2 route may later change Section 3.7 rule 4 or Section 3.20 (section 7).
- **Architecture:** AD-30 Rule 7 (planned amendment); AD-63 (note on Status and Q1); AD-45 Rule 3 (planned floor clause, OPEN Q-f).
- **Readiness report (Epic 13):** one wrong code claim corrected by a dated note.
- **Epics, slices, status, board:** three stories, three slices, three `sprint-status.yaml` rows, board rows (section 8).

## 3. Recommended approach

**Direct adjustment**: one measurement story that can run now, one shadow-mode code story, one labelling and switch story.

| Story | What | Tier | Where | Slice |
|---|---|---|---|---|
| 11.32 | Measure the core names and the registration and announcement pairs read-only; the owner labels a sample before seeing scores; the result routes D2 | Small (read-only; no database write, no schema) | local (production read through the read-only route) | **L11**, needs nothing |
| 11.30 | Score the core event name as a dedup name clue, in shadow mode (switch `DEDUP_CORE_NAME_CLUE`, default off); lockstep in ingestion, drain, AI export; evaluation mode | Full (ingestion write path) | cloud | **C10**, needs nothing |
| 11.31 | Label a sample of core-name lifts before reading the log, decide the switch, then scan old pairs | Full (the scan writes `event_match_candidates` on production) | local | **L10**, needs C10 and L11 |

**Recommended flow:** (1) Story 11.32 now (core content and D2 data; the owner labels); (2) Story 11.30 in parallel (cloud; ships
dark: with the switch off ingestion decides exactly as today); (3) the shadow log accumulates for one to two weeks; (4) Story 11.31:
the owner labels up to 30 lifted pairs plus controls **before** reading tiers or scores; the switch goes on by the owner setting the
repository variable and redeploying, after the pass bar and the owner's go-ahead; then a backlog scan of old pairs (dry run, bounds
approval, per-step go-ahead); (5) the D2 route of Story 11.32 is applied by the documents and story it names (section 7).

**Alternatives weighed and rejected:**

1. *Replace the raw name with the core everywhere.* Loses what the raw name tells apart (programme siblings share a core); POC finding
   11.21 (`poc/registration-extraction/findings.md`) argued against it.
2. *An exact-core auto-merge rule like the stub repeat.* POC finding 11.21 concluded an exact key is not enough; the same core across
   editions of a series or across a programme is a LINK signal for Epic 13, not a duplicate proof. Kept as an optional stage 2 backlog
   idea (`IDEA-261223-roc`) that needs data first.
3. *Decide D2 in code now* (merge or link activity-mismatched pairs). Rejected by the owner (D2): data first.
4. *Fold the measurement into Story 11.31.* Rejected: 11.31 waits weeks for the shadow log, while the D2 answer is needed before Story
   13.1 is created (AD-63 Q1) and costs one read-only run. Hence its own slice L11 (OPEN Q-i).

Effort: medium (one Full cloud story of moderate size, one Small local measurement, one local labelling and scan story). Risk: low to
medium (section 6). Timeline: nothing waits on this change except Story 13.1's creation (for the D2 route) and the duplicate-sweep
measurement (section 5).

## 4. Detailed change proposals

### 4.1 The rule (what Story 11.30 builds; recorded here so the shadow tests exactly this)

One pure helper in `packages/domain` (proposed `decideMatchTierWithCoreName`, in or beside `match-scoring.ts`) takes today's
`MatchDecisionInput` plus the two core names and the two activity types, and returns today's decision (unchanged) and the with-clue
decision (AD-30 Rule 7, planned rule B).

- **Cap (D1):** the with-clue decision never lowers today's tier and the clue can never make, or help make, a `high`, directly or
  through another rule.
- **Switch off = today, byte for byte.** With `DEDUP_CORE_NAME_CLUE` off, today's query and today's `decideMatchTier` call produce the
  decision that is used. The with-clue search runs as a **separate read-only query inside a savepoint** (a failed statement aborts a
  whole Postgres transaction; the savepoint keeps a shadow failure from aborting the ingestion), and any shadow error is caught and
  logged as `coreGate: 'shadow-error'`.
- **Never changes:** the race-pack path (`findRacePackMatch`, which already reads the core) and the same-source-post guard.
- **Log (numbers and codes only, AD-60 Rule 5, AD-30 Rule 7 observability):** the `event_dedup_decision` line gains `shadowTier`
  (`high | mid | low | none`), `shadowCandidateEventId` (an id; set when the clue would pick another candidate), `coreNameSimilarity`
  (number or null), `coreAdmitted` (the candidate was found only through the core name), `coreLift` (the with-clue tier is above the
  used tier, or the candidate differs), `coreGate` (a reason code, `shadow-error` or null), `coreNameClue` (`off | on`). No name, core
  name or account id.

### 4.2 Stories (applied to `epics.md`)

Inserted after Story 11.29, before "### Epic 12". The Epic 11 header gains an "Added 2026-12-23" paragraph and Order step (8). The
text below is what `epics.md` carries.

> ### Story 11.30: Score the core event name as a dedup name clue, in shadow mode
>
> **Added 2026-12-23** (`sprint-change-proposal-2026-12-23-dedup-core-name-clue.md`, backlog `CC-261223-ed3`, owner decision D1).
> **Process tier:** Full (ingestion write path). **Where:** cloud; slice C10.
>
> **As a** visitor, **I want** two posts about one event to be suggested as the same event even when one post frames the name
> differently, **So that** fewer duplicates stay in the list; and the owner wants the clue measured in shadow first, because a wrong
> auto-link cannot be undone.
>
> **Acceptance Criteria:**
>
> 1. **Given** one pure helper in `packages/domain` (proposed `decideMatchTierWithCoreName`), **then** it returns today's
>    `decideMatchTier` decision unchanged and the with-clue decision of the proposal's section 4.1, with the first failing check as a
>    code; the race-pack path is unchanged. [AD-30 Rule 7, planned rule B]
> 2. **Given** `DEDUP_CORE_NAME_CLUE` is off (the default), **when** an event is ingested, **then** the decision used (tier, candidate,
>    score, every signal and the write) is identical to today's: a ratchet test runs the fixture set through today's code path and the
>    new one and compares the used decision field by field; today's candidate query, including its row-based limit, is not edited.
> 3. **And** with the switch off, the with-clue decision is still computed (a separate read-only core-leg query in a savepoint) and
>    logged; a failure there is caught, logged as `coreGate: 'shadow-error'`, and never aborts or changes the ingestion (test: a forced
>    shadow failure leaves the ingestion result and its transaction intact).
> 4. **Given** the switch is on, **then** the candidate query also finds events through the core name (`buildRacePackNameCondition`,
>    moved to a shared name and reused), and the with-clue decision is the one used. A test reads the SQL the query runs and proves it
>    keeps bare indexed columns left of `%`.
> 5. **And** the clue never produces `high`: a property test over generated inputs asserts `final tier ≤ max(todayTier, mid)`; named
>    tests cover the D1 case (programme siblings: `mid`, not `high`) and the indirect case (still `mid`).
> 6. **And** the `event_dedup_decision` line gains `shadowTier`, `shadowCandidateEventId`, `coreNameSimilarity`, `coreAdmitted`,
>    `coreLift`, `coreGate` and `coreNameClue`, numbers, ids and codes only; a test fails if a name, a core name or an account id
>    appears in the line. [AD-60 Rule 5]
> 7. **And** the backlog drain and `evaluateBacklogRow`, the AI review export (through `evaluateBacklogRow`) and the moderator re-extract
>    preview and Apply (through `evaluateIngestionMatch`) call the same helper; no second tier derivation exists (a source-scan test).
>    The export's evidence gains `coreNameSimilarity` and `coreLift` (numbers and a boolean, never the core text, OPEN Q-a), so
>    `evidenceHash` changes once: pending pairs read as `stale-evidence` once, and the skill's reader (`dedup_report.py`) changes in the
>    same pull request (`schemaVersion` stays as `project-rules/backend-database.md` says). The AI floor refuses a pair whose `mid`
>    came only from the clue (`coreLift: true`) until Story 11.31 lifts it (OPEN Q-f). [AD-45 Rule 3, planned clause]
> 8. **And** a read-only evaluation mode on the drain script (proposed `--core-name-shadow --evaluate-only`, SELECT only) re-scores active
>    in-window pairs of existing events as ingestion would with the clue on, and prints counts by `coreGate` and by tier change plus a
>    list of pairs **by event id only**; it refuses a role that cannot bypass row level security (`assertRoleBypassesRls`).
> 9. **And** the switch is read in one place (`apps/backend/src/env.ts`, `=== 'true'`), is set by the stack on every Lambda whose code
>    runs the matcher (the Ingestor and the Lambdas that run the re-extract preview and Apply, found by a search and listed in the
>    story), defaults to `'false'` (`process.env.DEDUP_CORE_NAME_CLUE || 'false'`, the `TIER_MERGE_ENABLED` pattern), and the deploy job
>    passes the repository variable (`ci.yml`); an infrastructure test pins each Lambda's default.
> 10. **And** local-Postgres integration tests with fictional fixtures cover the cases named in the story, including programme siblings
>     (at most `mid`), an activity mismatch (no lift, code `activity-mismatch`) and null and empty cores (identical to today when core
>     equals raw on both sides).
> 11. **And** `packages/domain` stays at 100% coverage; `docs/infrastructure/7-event-dedup.md` (the clue, the switch, the new log fields,
>     a Logs Insights query for `coreLift` and `coreGate` counts, the evaluation mode), `diagrams/event-dedup-flow.html` and its status
>     section, and `project-rules/backend-database.md`'s dedup note are updated; AD-30's `[PLANNED: Story 11.30]` marks become `[BUILT,
>     switch off]`. No prompt, schema or fingerprint changes (AD-61: "a code rule that leaves prompt text and schema identical needs no
>     gate"); no migration (`idx_events_core_event_name_trgm` exists).
>
> **Depends on:** nothing open (Stories 11.4, 11.10, 11.11 done). **Deploy order:** API and Lambdas in one pull request; dark by default.

> ### Story 11.31: Label a sample of core-name lifts before reading the log, decide the switch, then scan old pairs
>
> **Added 2026-12-23** (`CC-261223-ed3`). **Process tier:** Full (the old-pair scan writes `event_match_candidates` on production; the
> labelling is an owner checkpoint, the Story 11.24 pattern). **Where:** local; slice L10.
>
> **Acceptance Criteria:**
>
> 1. **Given** the shadow log of Story 11.30 after one to two weeks and the evaluation-mode list, **then** a sample of pairs with
>    `coreLift: true` plus controls is drawn with a fixed seed and labelled by the owner **before** any tier, score or gate code is read:
>    SAME EVENT, DIFFERENT EVENT, UNSURE. The labels file lives in a gitignored `private/` folder with the post URLs; its sha256 is written
>    in the story file before the scores are opened.
> 2. **And** the switch may go on only when the labelled sample meets the pass bar, no lifted pair reached `high` in the log, the
>    projected added `mid` suggestions stay within the bar, Story 11.32's fill-rate check passed, and the owner gives the go-ahead (OPEN
>    Q-b). The result and the counts (never URLs, captions or names) are recorded in the story file.
> 3. **And** the switch goes on by the owner setting the repository variable `DEDUP_CORE_NAME_CLUE=true` and redeploying (no code change,
>    the `STAGE_WRITES_ENABLED` precedent); a status pull request records it. The AI floor clause of Story 11.30 AC 7 stays until
>    moderators have accepted enough core-lifted pairs (OPEN Q-f).
> 4. **And** after the switch is on, a backlog scan of old pairs (a write mode beside 11.30's evaluation mode) writes one
>    `event_match_candidates` suggestion per newly `mid` pair, never a merge: dry run first, `--apply --expect-plan <fingerprint>` bounds
>    approval, a per-step go-ahead from the owner after the counts are shown, the writer credential from the Lambda environment, a
>    second dry run that plans 0. If the plan is large (more than 50 suggestions), the scan becomes Story 11.31b (OPEN Q-c).
> 5. **And** if Story 11.32 routed the activity-mismatched class to merge (or to a merge class), the gate (c) change that route names is
>    made in the shared helper, with its tests, before the switch goes on, or the switch goes on without it and the change follows
>    (owner's choice).
>
> **Depends on:** Story 11.30 merged and deployed; Story 11.32 done (its fill-rate gate and D2 route); the shadow period.

> ### Story 11.32: Measure core names and registration and announcement pairs read-only, label a sample, route the merge-or-link decision
>
> **Added 2026-12-23** (`CC-261223-ed3`, owner decision D2). **Process tier:** Small (read-only script; no database write, no schema,
> no prompt). **Where:** local (production read through the read-only route); slice L11.
>
> **Acceptance Criteria:**
>
> 1. **Given** a read-only script (proposed `apps/backend/scripts/measure-core-name-dedup.ts`) that runs in `runInReadOnlyTransaction`,
>    refuses a role that cannot bypass row level security (`assertRoleBypassesRls`), selects active events with
>    `buildActiveEventCondition`, and compares names only through the domain functions, **then** it prints the measurements M1 and M2 of
>    the proposal's section 7 as counts only.
> 2. **And** the sample step writes two files outside the repository or in a gitignored `private/` folder: a labels file (index, both
>    post URLs, both event names; no score, relationship or tier) and a scores file (index plus the relationship columns); the owner
>    labels SAME, ACTIVITY, UNRELATED or UNSURE in the labels file first, the story records its sha256, then the scores file is opened.
> 3. **And** the decision rule of section 7 is applied as written; the story records the route (NOT MATERIAL, LEAVE SEPARATE, MERGE, LINK
>    or BOTH with its class), the counts and the fill-rate check, and names the document changes the route requires (section 7); it
>    does not edit them.
> 4. **And** the owner runs the script through the approved read-only route (`backup_ro` through the GitHub runner, or a local read-only
>    role with BYPASSRLS) with a per-step go-ahead; the pipeline session never connects to production. Tests on local Postgres with
>    fictional fixtures cover every count and every relationship class; no file under `apps/` other than the script and its test changes.
>
> **Depends on:** nothing (Stories 11.4 and 11.11 done). Independent of Story 11.30.

### 4.3 PRD Section 3.7, Cross-Post Event Matching (applied, marked PLANNED)

Appended to the end of the **Matching** bullet (after "An event absorbs at most one item per post."):

> **(Amended 2026-12-23, CC-261223-ed3) [PLANNED: Epic 11, Stories 11.30 to 11.32; not yet built]** The core event name (Section 3.8;
> a matching input, never shown) also counts as a name clue. The core name can lift a pair at most to a suggested match for a moderator
> (mid), never to an automatic link. It ships switched off with its decisions logged, and is switched on only after the owner has
> labelled a sample. Whether a registration or announcement post and its main event are one event (merged) or an activity group
> (Section 3.20) is decided by a read-only data check before this clue covers such pairs.

### 4.4 Architecture spine, AD-30 Rule 7 (applied, marked PLANNED)

A new bullet after the CC-261124-vjh planned amendment of AD-30:

> *   **Planned amendment, CC-261223-ed3 (2026-12-23; owner decisions D1 and D2), Epic 11 (Stories 11.30, 11.31, 11.32); NOT YET
>     BUILT. Rule 7, rule B "core-name clue" `[PLANNED: Story 11.30, switch decided by Story 11.31]`:** (1) *Admission and name signal:*
>     with the clue on (or computed in shadow), the pipeline also considers existing events through the core name and uses it in the
>     decision when its checks hold. With the switch off, the query is today's. (2) *Cap (D1):* the clue never makes or helps make a
>     `high`. (3) *Unchanged:* the same-post guard and the race-pack path. (4) *One helper* in `packages/domain` serves ingestion, the drain
>     and `evaluateBacklogRow`, the AI review export and the re-extract preview and Apply. (5) *Switch* `DEDUP_CORE_NAME_CLUE`, default
>     off; off = the decision used is identical to today (ratchet test); the with-clue result is logged as numbers and codes on
>     `event_dedup_decision` (`shadowTier`, `coreNameSimilarity`, `coreAdmitted`, `coreLift`, `coreGate`); on only after Story 11.31's
>     blind sample and the owner's go-ahead. (6) *Activity-mismatched pairs* (a `REGISTRATION` or `ANNOUNCEMENT` event against its main
>     event): no lift until Story 11.32's read-only data check routes them (merge, link, or both by class); that route amends this rule,
>     AD-63 Rules 2 and 6 and PRD Sections 3.7 and 3.20 as the proposal's section 7 says. (7) *A same core name is not a duplicate
>     proof:* across editions, a series or a programme it is a link signal (AD-63), never an automatic merge on its own; an exact-core
>     promotion to `high` is backlog idea IDEA-261223-roc.

### 4.5 AD-63 (applied, a dated note)

A bullet after AD-63's Status:

> *   **Dedup interaction (added 2026-12-23, `sprint-change-proposal-2026-12-23-dedup-core-name-clue.md`, CC-261223-ed3):** today the
>     dedup matcher reads the core name only on the race-pack path (Story 11.10); planned AD-30 Rule 7 rule B (Story 11.30) adds it as a
>     clue capped at `mid`. A same core name is a link signal for groups and at most a moderator suggestion in dedup, never a merge on
>     its own (Rule 1 holds). **Input to Q1:** whether a `REGISTRATION` or `ANNOUNCEMENT` event with a same-account main event is merged
>     into it (and so joins no group, and leaves the Rule 6 hiding list) or joins its ACTIVITY group is routed by Story 11.32's data check;
>     answer Q1 for those two types only after it. Order: rule B and Story 11.32 come before the duplicate sweep is measured (rule B
>     changes which pairs are reachable) and before or together with Story 13.1.

### 4.6 Epic 13 readiness report (applied, a dated correction note)

Under "What exists today", a note after the table:

> **Correction (2026-12-23, CC-261223-ed3):** the row "Dedup matcher" overstates where the core name is read today: only the race-pack
> search (Story 11.10) uses it. Planned Story 11.30 adds the core name to the dedup decision (AD-30 Rule 7). Q1 for `REGISTRATION` and
> `ANNOUNCEMENT` events waits for Story 11.32's data check.

The table row itself is not rewritten (the report is a dated record).

### 4.7 Slices (`epic-11-12-execution-slices.md`, applied; table and manifest in one edit)

Three rows appended at the end of the table and three manifest entries; no existing row or manifest entry changes.

| Slice | Where | Stories | Needs | Note |
|---|---|---|---|---|
| C10 Core-name clue in shadow | cloud | 11.30 | nothing | can start now; no file overlap with C4 (11.14, web card) or L8 (11.27, taxonomy and prompt) |
| L11 Core-name and activity-pair measurement | local | 11.32 | nothing | can start now; read-only; the owner labels the sample |
| L10 Core-name switch decision | local | 11.31 | C10, L11, plus a shadow log of one to two weeks | after C10 is deployed; labelling can share the owner's session with L7 (11.24) |

### 4.8 Status and board (applied)

- `sprint-status.yaml`: three rows at `backlog` after `11-29-...`, with a comment line; `last_updated` moved; no other row changed.
- `backlog.yaml`: the proposal row `CC-261223-ed3` (`status: triaged`) and four child rows (section 8).

## 5. Implementation handoff

| Who | What |
|---|---|
| Owner, local (slice L11) | Story 11.32: create the story, build the read-only script (local session), run it through the read-only route with a per-step go-ahead, label the sample before opening the scores file, record the route. |
| Developer agent, cloud (slice C10) | Story 11.30, any time; one pull request; the owner merges; the switch stays off. |
| Owner, local (slice L10) | Story 11.31 after one to two weeks of shadow log and after L11: label, decide, set the variable, then the scan steps. Can share the labelling session with L7 (Story 11.24). |
| Planning (correct-course or `bmad-architecture`) | Apply the D2 route's document changes (section 7) once Story 11.32 records it; then answer AD-63 Q1 for `REGISTRATION` and `ANNOUNCEMENT`. |
| Whoever creates Story 13.1 | Adds "rule B decided (Story 11.31) and the D2 route recorded (Story 11.32)" to its dependencies, and measures the duplicate sweep only after rule B is decided (the E13 row is not edited by this proposal). |
| Slice status session | Keeps the Status column and the ledgers current. |

**Order and conflicts.** Independent of L8, C9, L9 (the `ACTIVITY` of Story 11.27 is an `EventType`, not `events.activity_type`, AD-63
Rule 14); no prompt or schema change, so no replay gate and no fingerprint change (AD-61). No file overlap with C4 (Story 11.14 is the
web card). C10 and L8 both edit `epics.md` and `sprint-status.yaml` rows of their own only. Must come before the duplicate sweep is
measured and before or together with Story 13.1.

Success criteria: with the switch off, no ingestion decision differs from today (ratchet); the shadow log shows how many pairs the clue
admits or lifts and which gate refused the rest; no pair is ever auto-linked by the clue; the owner's blind sample passes before the
switch; D2 is decided on data, and AD-63 Q1 is answered for registration and announcement events after it.

## 6. Risks

- **R1 Auto-merge of programme siblings (high impact).** Guard: the `mid` cap by formula (D1), the activity gate, the property test.
- **R2 Daily series and morning or evening sessions** (their core names can match). Guard: the cap and the contradiction check.
- **R3 Generic cores flooding the mid queue.** Guard: the rule's checks; volume measured in shadow; the pass bar limits the added
  suggestions.
- **R4 The AI reviewer accepting a core-lifted sibling pair.** Guard: the AI floor refuses `coreLift` pairs at first (OPEN Q-f).
- **R5 Smaller benefit than hoped.** Old cores mostly equal the raw name and a wrong code-rule core is never corrected (section 2.2);
  much of the gain sits in the D2 class. Measured by M1 and the shadow `coreGate` counts; correcting old cores is a separate idea
  (`IDEA-261223-7pt`).
- **R6 Lockstep drift** between ingestion, drain, export, AI floor, re-extract preview and the race-pack path. Guard: one helper, a
  source-scan test, the switch-off ratchet; pending pairs become `stale-evidence` once when `evidenceHash` changes with the reader.
- **R7 A shadow query that breaks ingestion.** Guard: a savepoint and a caught error (AC 3 of Story 11.30); latency watched through the
  log.
- **R8 A merge route that stores a wrong card date.** If D2 routes to merge, `mergeEvents` copies the loser's schedules to the winner
  with their stage; a registration post's own extraction may have staged its deadline as `event`, which would become a card date on the
  main event. The merge route therefore needs a restage rule (section 7) before any such merge is applied.

## 7. The D2 data check (Story 11.32): specification and routing

Read-only, run by the owner through the approved route (`backup_ro` through the GitHub runner, or a local read-only role with
BYPASSRLS; `readonly_2` has returned 0 rows since the RLS migration, and the script refuses a role that cannot bypass RLS so an empty
answer cannot pass for a real one); per-step go-ahead; the pipeline session never connects to production. Column names are those of
`packages/database/schema.ts`: `events.event_name`, `events.core_event_name`, `events.activity_type`, `events.created_at`,
`events.deleted_at`, `events.merged_into_event_id`, `events.links`, `schedules.event_start_date`, `schedules.event_end_date`,
`schedules.stage`, `event_posts`, `event_match_candidates.status` (`pending | accepted | rejected | expired`), `resolved_via`
(`moderator | ai_skill`). "Active" is `buildActiveEventCondition` at the run instant. Every count goes into the story file; ids, URLs and
names go only to the gitignored `private/` files.

### M1. Core-name content (feeds the expected benefit and the fill-rate gate)

The script counts active events, empty cores, cores equal to the raw name, short cores, the fill rate of the model's core on recent
events, the `activity_type` distribution (null, blank, each value, any other value), and the ground-truth volume of
`event_match_candidates` by status and `resolved_via` and of `event_merges` not undone.

**Gate:** a fill-rate check on recently created events (the call is best-effort; AD-60 Rule 4). Below it, Story 11.31 waits for an
explanation (for example the stepped path). Coverage of old events is not a gate.

### M2. Registration and announcement events against their main event

- The script pairs active `REGISTRATION` and `ANNOUNCEMENT` events with candidate main events and prints counts by relationship
  (account, post, date, place, and today's matcher, read only after labelling). Other activity types are counted only.
  `SAME_POST` pairs are an extraction issue, counted and reported, not labelled.
- **Sample:** eligible pairs drawn with a fixed recorded seed, about half `REGISTRATION` and half `ANNOUNCEMENT`.
- **Labelling, before any score:** the labels file holds the index, both post URLs and both event names only. The owner marks each
  pair: **SAME** (the A post only promotes the registration or announcement of M: one event, A's date belongs to M as a schedule);
  **ACTIVITY** (A is an activity of its own that people attend, with its own time, place or programme, belonging to M); **UNRELATED**
  (another edition or another event sharing the core name); **UNSURE**. The sha256 of the saved labels file goes into the story before
  the scores file is opened.

### Decision rule (n = labels without UNSURE; evaluated in this order)

The route is NOT MATERIAL (too few eligible pairs on production: nothing changes; stage 1 keeps the activity gate; AD-63 Q1's
recommendation stands; the counts are recorded in AD-63's Status), LEAVE SEPARATE, MERGE, LINK, or BOTH (split by one observable
column). If no column separates, nothing changes and the owner decides with the table. The rule itself is recorded in Story 11.32.

### How each route amends the documents (and what it means for Story 11.10 and the deadline-post rule)

| Route | AD-30 | AD-63 (and Q1, logistics rule of Story 13.2) | PRD | Follow-up |
|---|---|---|---|---|
| MERGE | Rule 7 rule B gate (c): `REGISTRATION` and `ANNOUNCEMENT` against null or `NONE` become compatible, still capped at `mid` (a moderator merges); the BUG-063 deadline-post note is confirmed and generalised. Rule 9: a merge whose loser has `activity_type` `REGISTRATION` or `ANNOUNCEMENT` restages each copied schedule whose stage is `event` or `other` to `registration` or `announcement` (never over a moderator-set stage; the Story 11.10 `preparation` precedent). | Rule 2 and Q1: a `REGISTRATION` or `ANNOUNCEMENT` event with a same-account main event is dedup material (merged), not an ACTIVITY member; Rule 6 and Story 13.2 drop the two types from the hiding list (left: `RACE_PACK_COLLECTION`, `TECHNICAL_MEETING`, `AWARDING`). | 3.20 "Kinds" and "Types that can be hidden" lose the two types; 3.7 rule 4 ("registration windows are schedules of the event, never separate events") already says this and stands. | One small Full story for the Rule 9 restage, before any such merge is accepted; the gate (c) change in Story 11.31 (its AC 5). Optional later: an 11.10-style additive path for these types (not in stage 1). |
| LINK | Rule 7: a `REGISTRATION` or `ANNOUNCEMENT` event and its main event are not duplicates; rule B never lifts them; the BUG-063 shared-link path still queues them at `mid`, a moderator rejects with a new decision clue code (activity of the main event; a code change in `dedup-decision-clues.ts`), and the AI floor refuses pairs whose activity types differ (AD-45 Rule 3 clause). The deadline-post note is narrowed: a deadline that is a schedule of the main post stays one event; a separate registration *event* is linked. | Q1's recommendation is confirmed for these types (activity type other than `NONE`: the ACTIVITY group of the main event); Rule 6 unchanged. | 3.7 rule 4 gains: "a registration or announcement post that is stored as its own event is linked to its main event as an activity (Section 3.20), not merged"; 3.20 unchanged. | One small story: the clue code and the floor clause. |
| BOTH | As MERGE for the merge class and as LINK for the rest; the class boundary is written with the observable column in Rule 7 and Rule 9. | Rule 2 and Rule 6 name the class boundary. | 3.7 rule 4 and 3.20 name the boundary. | Both follow-ups, limited to their class. |
| LEAVE SEPARATE | No change. | Rule 3 note on the ACTIVITY window. | None. | None. |
| NOT MATERIAL | No change. | Counts in Status; Q1 recommendation stands. | None. | None. |

Story 11.10 (race pack) is not changed by any route: its additive keep-primary link is the working precedent for a merge-like join
that keeps the side event's date as a staged schedule of the main event.

## 8. Board rows (`backlog.yaml`, applied)

- `CC-261223-ed3` (proposal, `triaged`, impact `internal`, effort `m`).
- `IDEA-261223-roc` (backlog, `latent`, `s`): stage 2, promote an exact same core to `high` under extra conditions, only if real
  duplicates stay stuck at `mid` after Story 11.31.
- `IDEA-261223-7pt` (backlog, `latent`, `m`): correct wrong code-rule core names of old events (Story 11.15 fills only empty ones), decided
  after Story 11.32's M1 counts.
- `IDEA-261223-yll` (skipped): replace the raw name with the core name everywhere in dedup (alternative 1).
- `IDEA-261223-7d6` (skipped): an exact-core-name auto-merge rule like the stub repeat (alternative 2; stage 2 is the guarded form).

## 9. Assumptions and OPEN questions for the owner

**Assumptions (each with the reason; say if you disagree):**

1. **Change ID** `CC-261223-ed3`, minted by `scripts/backlog-new-id.py` (the repo's ID tool; it guarantees no clash), not hand-picked.
2. **The cap also blocks the indirect path** (the clue lifts a pair to `mid`, then another rule lifts it further). Changed from the
   analyst's wording for that reason.
3. **Byte identity with the switch off** needs today's query untouched: the per-event limit applies only to the with-clue query, and the
   shadow runs as a separate query in a savepoint. Changed from the analyst's single `OR`-leg query for that reason.
4. **The switch reaches every Lambda that runs the matcher** (the Ingestor, and those that run the re-extract preview and Apply), not
   only the Ingestor, so a moderator preview shows the decision ingestion would take. Turning it on is a repository variable and a
   redeploy (the `STAGE_WRITES_ENABLED` pattern), not a code pull request (changed from "a small PR").
5. **The log fields** of section 4.1, including `coreAdmitted` and `coreGate`, which section 2.2 shows are needed to read the benefit.
6. **The evaluation mode lives on the drain script** (`--core-name-shadow --evaluate-only`); its write mode (the old-pair scan) is
   Story 11.31's, so Story 11.31 is Process tier Full under the tier rule (a database write).
7. **No replay gate:** no prompt text or schema changes (AD-61: "a code rule that leaves prompt text and schema identical needs no
   gate"); no fingerprint changes.
8. **Activity compatibility** treats null, blank and `NONE` as one value and compares the rest after trim and upper case.
9. **Story 11.32 is its own slice (L11)** and runs now; see Q-i.
10. **The measurement script is committed** (queries and counting code only, no data), so the count can be re-run; its outputs with
    URLs and names stay in `private/`.

**OPEN questions (each with a recommendation):**

- **Q-a. Send the core name text into the AI review export?** The export already prints raw names because they are public on the event
  pages; the core name is never displayed (AD-60 Rule 5), and Actions logs are public. *Recommendation:* numbers only
  (`coreNameSimilarity`, `coreLift`).
- **Q-b. The labelling sample and the pass bar of Story 11.31.** *Recommendation:* a sample of lifted pairs plus controls; a pass bar
  on the share of same-event pairs, zero `high` from the clue, and a limit on added `mid` suggestions a day.
- **Q-c. Scan old pairs after the switch is on?** *Recommendation:* yes, dry run, `--expect-plan` bounds approval, per-step go-ahead;
  above 50 suggestions it becomes Story 11.31b.
- **Q-d. Stage 2 (exact core to `high`) now or later?** *Recommendation:* a backlog row only (`IDEA-261223-roc`), revisited with data.
- **Q-e. Order before the duplicate sweep and Story 13.1?** *Recommendation:* yes: the sweep is measured after rule B is decided, and
  Story 13.1 is created after the D2 route is recorded.
- **Q-f. Should the AI floor refuse core-lifted pairs?** *Recommendation:* yes, from Story 11.30 on (dark until the switch is on), until
  moderators have accepted enough core-lifted pairs; then a one-line removal with the owner's go-ahead.
- **Q-g. The D2 decision rule** (section 7). *Recommendation:* approve as written; the sample is small, so the rule is conservative
  toward "no change".
- **Q-h. The fill-rate gate.** *Recommendation:* approve; below it, find the cause before the switch.
- **Q-i. Story 11.32 as its own local slice (L11)** rather than the first task of 11.31. *Recommendation:* own slice: it is one read-only
  run, needed before Story 13.1 is created, while 11.31 waits weeks.
- **Q-j. The merge route's restage rule** (a merged registration or announcement event's copied schedules move from `event` or `other` to
  `registration` or `announcement`). *Recommendation:* if the route is MERGE, build it before any such merge is accepted (risk R8).

**Owner answers (2026-12-23, chat, one reply):** "setuju semua rekomendasi A": Q-a to Q-j are all answered with the recommendation stated above. Q-i is already in effect (slice L11 was started the same day). Q-g (the D2 rule), Q-h (the fill-rate gate) and Q-i are still put to the owner at the Pre-Coding Approval Gate of Story 11.32 as the pipeline requires; this note is their recorded answer. Stories 11.30 and 11.31 take Q-a, Q-b, Q-c, Q-d, Q-f and Q-j as decided.

## 10. Verification of this planning run (2026-12-23)

Recorded in the run report: `mailbox-runner` `npx tsx --test src/resolve-slice.test.ts` and `scripts/backlog-check.py --only 17`
(the CI job "Backlog IDs"). No application code, schema, locale, prompt or generated file was changed; nothing was committed.
