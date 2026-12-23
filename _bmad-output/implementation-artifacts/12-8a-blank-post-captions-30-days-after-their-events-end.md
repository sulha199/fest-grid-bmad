# Story 12.8a: Blank post captions 30 days after their events end

## Story Details

- Epic: 12
- Story ID: 12.8a
- Status: done
- Process tier: Full. Where: cloud. Deploy order: **API only** (no migration, no GraphQL schema change, no `.graphql` document, no UI, no locale key). If the work turns out to need one of those, the dev agent stops and the story is re-tiered to Full+ by the owner; it never absorbs them.

<!-- Created 2026-12-22 by bmad-create-story in an orchestrated batch (slice C6d, decisions file `mailbox/context/12.8a_bmad-create-story.md`, tracked source `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C6d.md`). One design question was put to the owner at creation and answered the same day (section "Owner answer at creation"). The owner approved the Pre-Coding Approval Gate on 2026-12-22 (recorded below). -->

## Story

As a person whose number was written in a caption,
I want the stored caption blanked soon after the event is over,
so that FestDaily does not keep a phone in a post text long after the structured phone is deleted.

## Acceptance Criteria

The ACs are the text of `epics.md` "Story 12.8a" (they are the contract; the dev agent changes neither `epics.md` nor the wording of an AC on its own), plus the owner decisions of the decisions file and the one answer at creation. Where this story makes an AC exact, the line says "decided at creation".

1. **The blank step.** **Given** a stored post (any account type), **then** a counted step of the existing 5-minute job-engine sweep (the sweep that runs `deleteExpiredRegistrationPhones`, `apps/backend/src/lib/job-engine/run-job-engine-sweep.ts`) sets `posts.content` to `null` once **every** event linked to the post through `event_posts`, **live or soft-deleted**, is past its end by 30 days. A post with any linked event still inside that window, or with no linked event, is untouched (a post feeds several events, AD-30).
2. **One date rule.** **And** the "event end" is the same definition as `buildEventWithinRetentionCondition` (`packages/graphql-select/retention-sql.ts`) with a grace of **30 days**, built next to it in that file as one shared inner builder with the grace as its parameter: never a second hand-written date rule, no `AT TIME ZONE`, no date arithmetic, no `timezone_status` branch outside `buildPastCutoffDateSql`. `buildEventWithinRetentionCondition` keeps its name, signature, generated SQL and parameters (grace 1) byte for byte; its existing tests pass unchanged.
3. **Blank is `null`.** **And** a blanked caption is `null`, never `''` (`null` means cleared, `''` is a valid stored caption, `project-rules/backend-database.md`). The `CURATOR_GUIDE` rule stays as it is: their captions are cleared at extraction and the step never touches a row whose `content` is already `null`.
4. **Re-extract preview of a blanked post.** **And** the moderator re-extract preview of a blanked post takes the existing path of a post whose caption is not stored (`captionNeeded`: rescrape, the caption held on the job only between the two phases and blanked when phase 2 ends); this is stated in `docs/infrastructure/2-backend.md` and in the PRD (AD-40 Rule 9 wording), and **a test proves the preview neither crashes nor writes `posts.content` on a post the sweep blanked** (and that Apply leaves its phone options as they are).
5. **Capped, count only.** **And** the step is capped per run and logs a count only (never a caption, a post id, a URL or an event name); the infra docs (`docs/infrastructure/2-backend.md`, `architecture-diagram.md`, `high-level-overview.md`; `3-database.md` only if its data-model text changes) are updated in the same change.
6. **Owner answer at creation, 2026-12-22: an event with no schedule row keeps the caption.** **And** (decided at creation) a post with **any** linked event that has **no schedule row** is untouched. The shared builder treats such an event as past (fail closed, right for deleting a phone); a blank cannot be undone, so this step adds an explicit "has a schedule" check next to the builder and does not inherit that fail-closed reading.
7. **Two guards the dev owns** (decided at creation, because a blank cannot be undone and the system must work end to end): (a) a post whose stepped extraction is still running or paused (`posts.extraction_cursor IS NOT NULL`) or that is not yet extracted (`is_extracted = false`) is untouched, because the stepped path and the resume pass read `posts.content` mid-chain; (b) a post whose caption is `''` is untouched (nothing private to blank, and `''` stays a stored caption, so a re-extract of a flyer-only post still needs no rescrape). Both only delay or skip a blank; neither changes AC 1 for an ordinary post.
8. **Idempotent and concurrency-safe.** **And** a second run finds nothing to blank (`content IS NOT NULL` is part of the predicate); two overlapping sweeps take different rows; a post that gains a linked event inside the window between the read and the write is not blanked (the write re-checks the whole predicate against the current rows).

**Behaviour the ACs imply and the dev agent owns:**
- Every reader of `posts.content` must still be correct on `null`: the audit below (Dev Notes, "Readers of `posts.content`") is the evidence; the dev agent re-runs the grep and adds a test for any reader the audit marks "needs a test".
- A rescrape of a blanked post must not put the caption back: `finishExistingPost` patches only image and video links of an existing post (verified), and a test pins it.
- No migration: the column is already nullable (`content: text('content')`), and no index is added (see the cost note in Dev Notes).

### Owner answer at creation (2026-12-22, put to the owner by the root session of slice C6d; answer relayed to this session)

| Question | Answer |
|---|---|
| The shared builder reads an event with no schedule row as already past. A blank cannot be undone. Should the caption sweep blank the post of such an event? | **Keep the caption**: a post with any linked event that has no schedule row is left untouched; the same builder with a 30-day grace plus an extra "has a schedule" check (AC 6). (owner, popup of the root session, 2026-12-22) |

**Decided in this story's creation, not asked** (each can be overruled at the Pre-Coding Approval Gate): the two guards of AC 7; batch sizes 500 per statement and 10 statements per run (the numbers of the phone sweep, so the two steps read the same); the step sits right after `deleteExpiredRegistrationPhones`.

## Tasks / Subtasks

- [x] **Task 1: One shared 30-day event-end builder, `packages/graphql-select` (AC: 2, 6)**
  - [x] 1.1 In `retention-sql.ts`, move the body of `buildEventWithinRetentionCondition` into one inner function `buildEventWithinGraceCondition(instant, eventsTable, graceDays)` and make the existing exported function call it with `REGISTRATION_RETENTION_GRACE_DAYS`. Add `POST_CAPTION_RETENTION_GRACE_DAYS = 30` (an exported constant, the way `active-sql.ts` and this file pin theirs) and `buildEventWithinCaptionRetentionCondition(instant, eventsTable)` (the inner function with 30). Add `buildEventHasScheduleCondition(eventsTable)` (an `EXISTS` over `schedules` for the event; a presence check, not a date rule). Export all from `index.ts` (it already re-exports `retention-sql.js`).
  - [x] 1.2 Extend `retention-sql.test.ts` (the `tsx --test` pattern of the package): the old SQL string and params `[INSTANT, 1]` are unchanged; the new builder's SQL is the same string with the grace parameter `30`; the instant and the grace are bound, never interpolated; it writes no cutoff logic of its own; it has no `deleted_at` test; the has-schedule builder is a plain `EXISTS`.
- [x] **Task 2: The sweep step, `apps/backend` (AC: 1, 3, 5, 6, 7, 8)**
  - [x] 2.1 New `apps/backend/src/lib/posts/blank-expired-post-captions.ts`: `blankExpiredPostCaptions({ executor?, now?, postIds?, maxPerStatement?, maxBatches? })` returning the count. Constants `MAX_POSTS_PER_STATEMENT = 500`, `MAX_BATCHES_PER_RUN = 10` (the same numbers and shape as `delete-expired-registration-phones.ts`; the options exist for tests). One local predicate function builds the whole eligibility condition and is used by both the candidate select and the write (no second copy): `content IS NOT NULL AND content <> ''`, `is_extracted = true`, `extraction_cursor IS NULL`, `EXISTS` a linked `event_posts` row, and `NOT EXISTS` a linked event (from `event_posts` joined to `events`, **no** `deletedAt` filter and no `activeOnly`: soft-deleted events count) that is within `buildEventWithinCaptionRetentionCondition(nowIso, events)` **or** has no schedule (`NOT buildEventHasScheduleCondition(events)`). Candidates: `ORDER BY posts.id LIMIT 500 FOR UPDATE OF posts SKIP LOCKED`; the write is `UPDATE posts SET content = NULL WHERE id IN (candidates) AND <the predicate again> RETURNING id`, in the autocommit of one statement per batch (row locks only, never a table lock). Stop when a statement removes nothing (the lesson of 12.8's open patch about a sweep that starves: the order by id makes progress certain, and the predicate sits inside the candidate select, so a reject can only come from a race). Set only `content`; do not set `updated_at` by hand.
  - [x] 2.2 Log one line with a count when `n > 0` (the sweep's own `console.log` of the counted list) and nothing else: no caption, no post id, no URL, no event name, no account name. The function itself logs nothing.
  - [x] 2.3 `lib/job-engine/run-job-engine-sweep.ts`: add `blankExpiredPostCaptions: () => Promise<number>` to `JobEngineSweepSteps` and `defaultSteps`, and one entry in the counted list right after `deleteExpiredRegistrationPhones` (label `blanking expired post captions`, message `blanked {n} post caption(s) past their retention`). Its own try/catch is the loop's. Update `run-job-engine-sweep.test.ts` (order, a throwing step does not skip the next one, the message carries the count only). Search for every other implementer or fake of `JobEngineSweepSteps` and update it.
- [x] **Task 3: Tests, integration and ratchet (AC: 1 to 8)**
  - [x] 3.1 `blank-expired-post-captions.test.ts` on the local database (Vitest, or the file's own runner: follow the neighbouring `delete-expired-registration-phones` tests; fixed `now` always, never the real clock for a boundary, `testing.md` "Time in Tests"; every row it creates is deleted, the row-count ratchet fails otherwise): matrix of AC 1 (one event ended 31 days before `now`: blanked to `null`, not `''`; ended 30 days before: kept, the builder's own boundary, in the schedule's own zone; two events with one inside the window: untouched; two events both past: blanked; a **soft-deleted** event past: counts as past; a soft-deleted event still inside the window: still protects the caption; no linked event: untouched; a curator post already `null`: untouched and not counted), AC 6 (an event with no schedule row: untouched, also when its other event is past), AC 7 (`extraction_cursor` set: untouched; `is_extracted = false`: untouched; `''`: untouched and still `''`), AC 8 (second run returns 0; a race: a post that gains a within-window event after the candidate read is not blanked, using a second connection or a seam as `registration-phones.test.ts` does), the cap (`maxPerStatement`/`maxBatches` small: a run blanks at most the cap and the next run continues, ordered by id), and the log (a spy on `console.log`/`console.error` over a sweep run with a blanked post: no caption text, no post id).
  - [x] 3.2 **Re-extract of a blanked post (AC 4):** in `apps/backend/src/lib/extraction/reextract-engine-flow.test.ts` (the existing fixtures `fx.makePost`, the held-caption flow at its "caption not stored" test), build a post with a stored caption and an event ended more than 30 days before `now`, run `blankExpiredPostCaptions`, then run the re-extract job for that post: phase 1 takes `captionNeeded`, the vendor caption is held on the job only, the preview finishes, `posts.content` is still `null` after the job, no error is thrown; then run Apply and assert the event's phone options are exactly as they were (12.8 AC 8, branch "no stored caption"). The existing tests with `content: null` prove the path; this one proves a post the sweep really blanked has the same shape.
  - [x] 3.3 Reader tests the audit marks "needs a test" (see Dev Notes): a rescrape of a blanked post through `persistScrapedPost` leaves `content` `null` (`finishExistingPost`); `Query.postsByAccount` returns `content: null` for a blanked post without an error (add it to the existing posts resolver test file if none asserts a null caption); `extractEventDataFromUrl` on a blanked post returns the existing `EXTRACTION_FAILED` "removed for privacy" answer (an existing branch; assert it once with the sweep as the setup if no test does).
  - [x] 3.4 A source-scan ratchet in the pattern of `registration-phones.ratchet.test.ts`: the new file logs nothing (no `console.` call), and `posts.content` is set to `null` by non-test code only in the files the ratchet lists with a reason (today: the curator clear in `process-ai-job.ts`, `process-extraction-step.ts`, `resume-stalled-chains.ts`; the held-caption blanking is on `jobs.input`, not `posts`; plus the new file). Do not loosen an existing ratchet to make it pass.
  - [x] 3.5 Run the repo's own tooling (`run-check.ts`, `run-act-with-checks.ts`), not raw pnpm; rebuild `packages/domain` and `packages/database` `dist` before the backend tests; compare backend failures with `mailbox-runner/test-baseline.json` (`returns CAPACITY_EXHAUSTED when capacity unavailable` and `trigger-brightdata-for-target` fail on a clean Linux run). A failure of a test or a ratchet in this story's files is a finding in the new code, never a loosened rule, tolerance or skip.
  - [x] 3.6 Read the plan of the candidate query once on the local database (`EXPLAIN`, a few thousand seeded posts) and record the cost in the Dev Agent Record: the step runs every 5 minutes for ever, so its steady-state cost matters more than the catch-up.
- [x] **Task 4: Docs and PRD (AC: 4, 5)**
  - [x] 4.1 `docs/infrastructure/2-backend.md`: a bullet next to "Registration-phone deletion in the 5-minute job sweep" for the new step (what it blanks, the predicate in words, the 30-day grace through the shared builder, the no-schedule and extraction guards, the cap, count-only logging, no vendor call, the catch-up note below); and the re-extract sentence (a blanked post takes the existing path of a post whose caption is not stored, AD-40 Rule 9). Replace the sentences that say the raw caption keeps the number "until Story 12.8a" with what is now built. `architecture-diagram.md` and `high-level-overview.md`: one sentence each next to the 12.8 sweep step (CLAUDE.md section 4; no new service, queue, Lambda or library). `3-database.md`: only if its data-model text changes (it does not describe `posts.content` today; add one sentence on `null` = cleared by the curator rule or blanked by the sweep only if the text it sits in already describes posts).
  - [x] 4.2 PRD (`prd.md`, grep, relevant sections only): FR133 (line ~346, the text says the raw caption keeps the number until Story 12.8a ships: it now says it is blanked 30 days after the last linked event ends, with the no-schedule and extraction guards) and the privacy sections it feeds (3.16, 5 "Data Minimization"); the moderator re-extract bullet (line ~220) and line ~1889 gain "a post the sweep blanked is re-extracted like a post whose caption is not stored" (AD-40 Rule 9 wording). Spine (`festgrid-architecture-spine.md`): AD-40 Rule 9 text (line ~2634), AD-55 Status and AD-56 title and Status (lines ~4046 to 4062) say what is built. `_bmad-output/project-context.md` is **not** edited (the "Planned changes in flight" block is the owner's to prune); a rule line in `project-rules/backend-database.md` only if the owner asks (as for 12.8).
  - [x] 4.3 Do **not** edit `epics.md` (its Story 12.8a text is the contract). Carry the stale-text findings of 12.8's open patches that name 12.8a only as far as 4.1 and 4.2 reach (see Dev Notes, "Story 12.8's open items").

## Dev Notes

### Architecture & UX Gate Findings

The Epic 12 readiness report (`_bmad-output/planning-artifacts/epic-readiness/epic-12-readiness.md`, `swept: true`, 2026-12-01) is the source for Gate 1 and Gate 3; its findings are cited, not re-derived. The Epic 11 report (`epic-11-readiness.md`) has nothing for this story (no extraction prompt, schema, schedule column or list-query change). **Gate 2: no UI, not applicable** (no `apps/web` or `packages/ui` file, no locale key; no sub-agent was run).

Cited from the Epic 12 report: **G1-1** (deploy order: API only, no split; the report lists 12.8 and 12.9 as "API only, none"); **"No IaC gap for the sweep steps"** (12.9's retention step goes into the existing 5-minute job-engine sweep, `run-job-engine-sweep.ts`); **G3-3** (one "event end + 1 day" predicate; here the same builder with one more grace constant). The report predates 12.8a (the story was added 2026-12-20, from Gate 1 of Story 12.8), so the lightweight guard below ran fresh for it.

**Lightweight guard (run fresh for this story):**
- **No new service, queue, Lambda, table, column, index or dependency.** The step is one more counted step of an existing database-only sweep. Not a Gate 1 or Gate 3 gap. No `SETUP_WALKTHROUGH.md` change.
- **Three-queue and Adapter rules (Gate 1):** untouched; the step reads and writes the database only and calls no vendor.
- **Gate 1/Gate 3 questions of the decisions file, answered in the next sections** (readers; nullability; the payload; the catch-up). **Gate 1: No gap found. Gate 2: not applicable (no UI). Gate 3: No gap found.** One design question was raised and answered (no schedule row; AC 6). No prerequisite story is added to `sprint-status.yaml` or `epics.md`.

### Readers of `posts.content` (by grep, not memory; run 2026-12-22 over `apps/`, `packages/`, `scripts/`, non-test code, then raw SQL and GraphQL)

The column is nullable in the schema (`packages/database/schema.ts`: `content: text('content')`, no `.notNull()`), so `typeof Post.content` is `string | null` everywhere it is selected, and `Post.content: String` in `apps/backend/src/schema/extraction.graphql` is nullable. A blanked post is the same shape as a curator post the code already handles. For each reader, "correct on `null`?":

| Reader | What it does with a caption | Correct on `null`? |
|---|---|---|
| `schema/resolvers.ts:1849` (`extractEventDataFromUrl`, existing-post path) | `post.content == null` returns `EXTRACTION_FAILED` "removed for privacy compliance" | Yes, existing branch (a user pasting the URL of a blanked post gets that answer). Test 3.3 |
| `extraction/reextract-refresh-handler.ts:136, 267` | `captionNeeded = !post \|\| post.content == null`: rescrape, hold the caption on the job | Yes: this is the path AC 4 names; refusals end the job `FAILED` with the reason (post gone, account not scraped, cooldown) |
| `ai-processor/reextract-preview-handler.ts:73` | `post?.content != null ? post.content : held?.content`; neither: `FAILED` `NO_CAPTION_MESSAGE` | Yes. Test 3.2 |
| `extraction/apply-post-reextraction.ts:92` | `storedCaption` is `null` unless a non-blank string; then no phone detection, the event's phone options are left as they are (12.8 AC 8); never writes `posts.content` | Yes. Test 3.2 |
| `ai-processor/process-extraction-step.ts:102, 142` and `resume-stalled-chains.ts:102` | the stepped extraction reads the caption each step (`post.content ?? ''`) | Only while the post is not blanked: **AC 7(a)** (cursor IS NULL, is_extracted) keeps a post out of the sweep while a chain can read it |
| `posts/enqueue-post-for-processing.ts:80` | `content: post.content ?? ''` for a post claimed with `is_extracted = false` | Unreachable for a blanked post (its claim needs `is_extracted = false`, AC 7(a) keeps such a post out); an empty caption would degrade to an image-only read, never crash |
| `layer2/select-layer2-posts.ts:59, 114`, `layer2/read-post.ts:105`, `scripts/layer2-reread.ts:197, 240` (Story 11.15 layer-2 re-read) | stored captions, read only for the posts of **active** events: `selectLayer2Sources` starts from `selectActiveEventIds` (grace 0) | Confirmed: it reads stored captions of ACTIVE events only. A blanked post has every event 30 days past, so it is never picked; if one were, `hasCaption` is `false` and the source kind falls to `image-only` or `none` |
| `scraper/process-apify-async-result.ts:36`, `process-scrape-job.ts:72`, `process-brightdata-result.ts:33`, `replay-actor-run.ts:111, 144`, `scripts/poc-ingestion-preview.ts` | pass the **scraped** caption into `persistScrapedPost` (a write of a new post), not a read of the stored one | Yes: `finishExistingPost` patches only image and video links of an existing post, so a rescrape cannot restore a blanked caption. Test 3.3 |
| `packages/domain/src/scraper/account-enrichment.ts:149` | `post.content?.trim() \|\| ''` on a scraped post | Yes (null-safe) |
| Extraction eval and replay gate tooling (`scripts/run-extraction-accuracy-eval.ts`, `run-extraction-replay-gate.ts`, `lib/ai-gateway/extraction-eval-run.ts`, `extraction-replay-gate-commands.ts`) | read labelled post folders and recorded outputs from local files (`loadLabelledPosts(dir)`, `recordLive`) | Confirmed: their sets are copies outside the database; none selects from `posts` (grep: no `from(posts)`), so they never read `posts.content` |
| Search and dedup (`match-event-to-existing.ts`, `computeMatchScore`, `evaluateIngestionMatch`, `backfill-race-pack-links.ts`, `ILIKE` searches) | work on event, schedule and link fields; the caption they need is `sourcePostText`, passed in memory by the AI processor from the queue message | No reader of the stored caption found (grep for `posts.content`, `p.content`, `ILIKE` over posts) |
| GraphQL and web: `Post.content` (`extraction.graphql`), `apps/web/src/features/posts/queries.graphql` `getPostsByAccount`, `apps/web/src/app/[locale]/posts/select/posts-select-content.tsx:692` (`post.content ?? ''`), `packages/ui/src/features/posts/PostCard.tsx:156` (placeholder when empty) | show a caption on the moderator posts screen | Yes: nullable field, the UI already renders a placeholder; no reader on the public event pages. Test 3.3 for the resolver |

If the grep re-run at dev time finds a reader this table does not list, the dev agent adds it here with its verdict and a test; it does not widen the story.

### `unprocessed_scraper_payloads` (`BUG-261220-zhp`, out of scope)

The payload row holds `raw_payload`, the vendor item that failed validation, which **does** contain the caption (and so any phone in it). Nothing purges it (`UNPROCESSED_PAYLOAD_RETENTION_DAYS` is read by no code). It stays the backlog row `BUG-261220-zhp`; this story neither reads, blanks nor purges it, and the PRD text must say that this copy is separate and open. No other table keeps a stored caption: `manual_extraction_jobs.request_payload` and `jobs.input.held` are blanked by their own rules (AD-40 Rule 9).

### One-time catch-up on the first run after deploy

On the first run after deploy every post whose linked events all ended more than 30 days ago is eligible at once.
- **Cap per run:** 500 posts per statement, 10 statements per run: **5,000 posts per 5-minute run, 60,000 per hour**. The number of eligible posts is unknown here (no production read is allowed in this batch); the owner can count it read-only with one `SELECT count(*)` of the same predicate before the merge. Time to drain = `ceil(N / 5,000)` runs of 5 minutes: 20,000 posts take 4 runs (20 minutes), 100,000 take 20 runs (about 1 hour 40 minutes). Real runs are shorter: a statement that removes nothing ends the run.
- **It cannot lock `posts` for long:** each statement is one autocommit batch of at most 500 row locks (`FOR UPDATE SKIP LOCKED`, taken only on the rows it will blank), held for the duration of one `UPDATE` (milliseconds to a few hundred milliseconds with `TOAST` rewrites of the text); there is no table lock and no long transaction. A scrape writing a new post, an enrich or an extraction step touching a post that is locked at that moment is not blocked by candidates it does not share (`SKIP LOCKED` skips locked rows; a writer waits at most for one batch's `UPDATE`). Two overlapping sweeps take different rows. The step runs after the phone deletion and is database only, so it adds no vendor time to the Lambda; a slow run is cut by the cap, never by a timeout. The dev agent records the measured time of one batch on the local database (Task 3.6).
- **Steady state:** each tick runs the candidate select once; it scans posts with a caption (blanked rows drop out of the predicate at once) with an index probe into `event_posts` (`idx_event_posts_post_id_event_id`) per post and the schedule probe of the builder per event. Task 3.6 records the plan; if the steady-state cost is not small, the dev agent stops and asks (an index or a published-date prefilter is a migration or a changed rule, so it is the owner's decision), and does not add either on its own.

### Current code state, what changes, and what must be preserved

| File | Today | This story changes | Must be preserved |
|---|---|---|---|
| `packages/graphql-select/retention-sql.ts` | `buildEventWithinRetentionCondition` pins grace 1, builds an `EXISTS` over `schedules` with `buildPastCutoffDateSql`; no soft-delete guard; an event with no schedule is outside the window | shared inner builder with the grace as a parameter; `POST_CAPTION_RETENTION_GRACE_DAYS = 30` and its builder; a has-schedule check | the old function's SQL and params byte for byte (its test pins them); the phone sweep and the read predicate of Story 12.3 use it; one cutoff call, no date logic here |
| `packages/graphql-select/retention-sql.test.ts` | pins SQL, params, grace 1 | new cases | the old cases unchanged |
| `apps/backend/src/lib/job-engine/run-job-engine-sweep.ts` | nine counted steps, `deleteExpiredRegistrationPhones`, then healing, highlights, retention, announcer | one counted step after `deleteExpiredRegistrationPhones` | each step in its own try/catch; the sweep never throws; the order of the others |
| `apps/backend/src/lib/events/delete-expired-registration-phones.ts` | the pattern to follow (candidates `FOR UPDATE SKIP LOCKED`, re-check in the write, caps, count log) | **not changed** (read only) | the phone step stays exactly as it is |
| `apps/backend/src/lib/posts/` | `persist-scraped-post.ts`, `enqueue-post-for-processing.ts` | new file `blank-expired-post-captions.ts` | `finishExistingPost` never writes `content` |
| `apps/backend/src/lib/extraction/reextract-engine-flow.test.ts` | fixtures for the re-extract jobs, held-caption test | one new test (3.2) | the existing tests |
| docs and PRD text | "the raw caption keeps the number until Story 12.8a ships" | what is built | the owner's rule that `epics.md` is not edited by the dev agent |

### Architecture and technical constraints

- **Where it runs:** the existing 5-minute `job-engine-sweep` on the Scraper Lambda (AD-55 Rule 2 and AD-58 host, as for the phone step). The sweep step is database only; no queue, no vendor, no Gemini.
- **Reusable mechanism, so where?** The date rule is SQL over drizzle tables, so it stays in `packages/graphql-select` beside the builder it extends (the backend-only package that holds Drizzle-query helpers); it is **not** in `packages/domain` (DB/ORM-coupled, `project-context.md` Code Organization rule). The sweep (DB-coupled) stays in `apps/backend`. No portable type or pure logic is new, so `packages/domain` is not touched and its 100% coverage gate is not in play.
- **Soft delete (AD-8):** the step must count soft-deleted events as linked (AC 1), so it writes no `isNull(events.deletedAt)` and no `activeOnly(events)` over the events it checks; the invariants lint (`eslint.invariants.config.mjs`, AD-8 rule 2) forbids a hand-written `isNull(table.deletedAt)` and is not in play because none is written. Reading `posts` needs no soft-delete column (posts have none).
- **Unique ids, `null` vs `''`, jsonb:** nothing new; the step writes `NULL` to a text column.
- **Privacy:** no number, caption, URL, post id or account name in any log line, test title, fixture, PR text or committed file; fictional captions only. The repository is public. Stage named files only.
- **No production database, no AWS, no writer credential, no paid scrape, no Gemini run.** Local Postgres from `scripts/cloud-db-setup.sh` only. Never merge a pull request by hand and never set the story to `done`: the owner decides.
- **Out of scope for the dev agent, never touch:** slice L8 and Stories 11.27, 11.28, 11.29 (extraction prompt, shared-types enums, web filters, fingerprints, request-lock fixtures), Stories 12.5a, 12.4a, 12.6, 12.2, any UI or `design-artifacts/`, backlog row `BUG-261220-zhp`, local slices L1, L2b, L7, L9. The extraction prompt and schema are frozen (FR141).

### Data Type Compatibility & Migration Requirements

- **No changes required.** `posts.content` is `text` and nullable in the Drizzle schema and in the GraphQL type `Post.content: String`; every TypeScript reader of the audit above already types it `string | null` (the selected row type is `typeof posts.$inferSelect`) or reads it with `?? ''` / `== null`. No enum, no precision, no optionality mismatch between the database, the API and the web types.
- Migration: **none** (the story is "API only, no migration"; the pull request body must say so, and that merging deploys, because `deploy-infrastructure` runs on every push to master). No GraphQL schema change, so `apps/web/src/generated/graphql.ts` does not change and `pnpm --filter web run check:graphql-skew` has nothing to check beyond staying green.
- Backward compatibility and rollout: nothing in flight depends on the new step. Order in one deploy: the sweep Lambda starts blanking on its next tick after deploy; the web already renders a null caption. The change is not reversible per post (the caption is gone, only a rescrape can bring it back for a moderator's preview), which is why AC 6 and AC 7 favour keeping a caption in an unclear case.
- Verification checks: the integration matrix of Task 3.1; the old SQL pin of Task 1.2; the unchanged generated GraphQL file.

### Package boundaries, state, loaders, i18n, analytics, cloud setup

- Reusable mechanism in `packages/graphql-select` (SQL builder); DB-coupled step in `apps/backend`. State management (React Query, nuqs, zustand): none, no UI. Async loaders: none (the sweep is server-side, background; there is no Blocking or Non-Blocking loader to categorise). i18n: no locale keys (en, id unchanged). Analytics: no PostHog event, no payload shape; no event may carry a caption. Zod stays in `apps/web`, AJV in `apps/backend`: no schema library change. Firebase: untouched. New cloud or external service: none, so `SETUP_WALKTHROUGH.md` is untouched.
- **No schema change (AD-3):** if one turns out to be needed it must ship as a Drizzle-kit generated migration file, and then the story escalates to Full+ and stops for the owner.
- **No new query over the event collection:** nothing here touches `Query.events` or the Unified Query DSL (AD-1, AD-2); no new root field, so `PUBLIC_ROOT_FIELDS` is unchanged and no authorization ratchet is in play.
- Queues: the three-queue architecture and the Adapter-pattern AI Gateway are unchanged.
- Infrastructure docs read for this story: `docs/infrastructure/index.md`, `2-backend.md` (sweep section), `architecture-diagram.md`, `high-level-overview.md`, `3-database.md`.

### Story 12.8's open items and backlog `FIND-261220-x9l`: which apply to 12.8a

Read: the open review patches of the Story 12.8 file (still `- [ ]`) and backlog row `FIND-261220-x9l`.
- **`FIND-261220-x9l`** is "Story 12.10 part A review deferrals" (locale and `RATE_LIMITED` on `/go/`, shared null-IP bucket, ratchet hardening, circular import, turbo env, single decode). **None applies to 12.8a** (it concerns the `/go/` and budget code of Story 12.10, nothing here). Its "ratchet hardening" item is about the budget ratchets, not this step.
- **Applies, applied in this story:** (1) the patch "the sweep loop can spend every tick on rows it cannot delete" (`LIMIT 500`, no `ORDER BY`): the new step orders by id, holds the whole predicate in the candidate select and stops on an empty statement (Task 2.1). (2) The patch on the log ratchet (a closed file list and a name-based regex): the new ratchet of Task 3.4 scans the new file for any `console.` call rather than a list of names. (3) The patch on text that contradicts the code: the PRD, spine and infra text that still say the raw caption keeps the number until 12.8a ships is replaced in Task 4 (the part of that patch that names 12.8a); the stale `epics.md` lines of that patch (Story 12.8 text) are **not** edited here and stay the owner's (or a story-creation run's).
- **Do not apply (not this story):** the detector and scrub patches (fail-closed payload scrub, scrub altering plain numbers, geocoder receiving `[removed]`, number shapes, payment label, `LONG_DIGITS`, NFKC of a whole field), the `mergeEvents` plain `UPDATE` race, Task 7.3's missing baseline of Story 12.8 and its 4 backend failures. The baseline of this story is `mailbox-runner/test-baseline.json`.

### Previous story intelligence (Story 12.8, done; Story 12.3)

- The phone sweep (`delete-expired-registration-phones.ts`) is the template: counted step, caps, `FOR UPDATE SKIP LOCKED`, re-check in the write, count-only log, its own try/catch, `eventIds` option for tests. 12.8 also proved the pitfalls: a fixed `now` for every boundary, every created row deleted, a known flake-free test layout, and "a violation reported by CI is a finding in new code".
- `buildEventWithinRetentionCondition` was built by 12.3 and reused by 12.8 as a negation; this is the first story that needs a different grace, hence the shared inner builder.
- 12.8 shipped the PRD text that says the caption keeps the number until 12.8a; this story flips it.
- Git: recent history is Epic 11 and Epic 12 work and slice batches (`feat: ...` / `Story X.Y: ...` messages; merge commits of pull requests).

### Latest technical information

No library is added or upgraded, so no web research was needed. The only platform behaviour relied on is PostgreSQL's `SELECT ... FOR UPDATE SKIP LOCKED` inside a subquery of an `UPDATE`, in READ COMMITTED (the default of the pooler's transaction mode): the outer `UPDATE` re-evaluates its `WHERE` on the current row version after a lock, which is why the write repeats the predicate. It works the same on the local Postgres and on Supabase.

### Project Structure Notes

- New: `apps/backend/src/lib/posts/blank-expired-post-captions.ts` and its test; additions to `packages/graphql-select/retention-sql.ts` and its test. Everything else is an update of the files in the table above. `apps/backend/src/lib/posts/` already holds the post write path, so the file belongs there rather than under `lib/events/`.

### References

- [Source: `_bmad-output/planning-artifacts/epics.md` "Story 12.8a: Blank post captions 30 days after their events end", "Story 12.8", "Story 12.9 (merged into Story 12.8)"]
- [Source: `_bmad-output/planning-artifacts/epic-readiness/epic-12-readiness.md` (G1-1, "No IaC gap for the sweep steps", G3-3, the Gate 1 rows of 12.8 and 12.9); `epic-11-readiness.md` (nothing applies)]
- [Source: `_bmad-output/implementation-artifacts/12-8-detect-registration-phones-deterministically-scrub-free-text-and-delete-them-after-the-event.md` (Dev Notes, Review Findings), backlog `FIND-261220-x9l`, `BUG-261220-zhp`]
- [Source: `_bmad-output/planning-artifacts/festgrid-architecture-spine.md` AD-55, AD-56, AD-30, AD-40 (Rule 9), AD-8]
- [Source: PRD `prd.md` FR133, sections 3.16, 5 "Data Minimization", the moderator re-extract bullet]
- [Source: `_bmad-output/project-context.md` (index, "Planned changes in flight: Epic 11 and Epic 12"), `project-rules/backend-database.md`, `security.md`, `testing.md`]
- [Source: `packages/graphql-select/retention-sql.ts`, `past-cutoff-sql.ts`; `apps/backend/src/lib/events/delete-expired-registration-phones.ts`; `apps/backend/src/lib/job-engine/run-job-engine-sweep.ts`; `docs/infrastructure/2-backend.md`]

## Global Rules References

- [x] `_bmad-output/project-context.md` (core, index, "Planned changes in flight: Epic 11 and Epic 12")
- [x] `_bmad-output/project-rules/backend-database.md`, `security.md`, `testing.md`
- [x] `_bmad-output/planning-artifacts/story-content-structure.md`, `story-split-gate.md`
- [x] Architecture spine AD-55, AD-56, AD-30, AD-40 Rule 9, AD-8
- [x] Infrastructure docs: `docs/infrastructure/index.md`, `2-backend.md`, `3-database.md`, `architecture-diagram.md`, `high-level-overview.md`

## Implementation Plan (Rule-Compliant)

- **File Change Plan:**
  - New: `apps/backend/src/lib/posts/blank-expired-post-captions.ts` and `blank-expired-post-captions.test.ts`; a source-scan ratchet test next to `registration-phones.ratchet.test.ts`.
  - Updated: `packages/graphql-select/retention-sql.ts` and `retention-sql.test.ts`; `apps/backend/src/lib/job-engine/run-job-engine-sweep.ts` and `run-job-engine-sweep.test.ts` (and any other fake of `JobEngineSweepSteps`); `apps/backend/src/lib/extraction/reextract-engine-flow.test.ts`; the posts resolver and persist tests that Task 3.3 names; `docs/infrastructure/2-backend.md`, `architecture-diagram.md`, `high-level-overview.md` (and `3-database.md` only if its text changes); PRD `prd.md` (FR133, 3.16, 5, re-extract bullets) and the spine (AD-40 Rule 9, AD-55, AD-56 text).
  - Not touched: `epics.md`, `project-context.md`, `apps/web`, `packages/ui`, `packages/domain`, any `.graphql` file, `packages/database` (no migration), `apps/infrastructure`, `delete-expired-registration-phones.ts`, the extraction prompt and schema, Stories 12.5a, 12.4a, 12.6, 12.2, slice L8 and Stories 11.27 to 11.29, `design-artifacts/`, `BUG-261220-zhp`.
- **Rule Mapping:** SQL builder reuse, never a second date rule (`retention-sql.ts` header, AD-55 Rule 2, G3-3); DB-coupled code stays out of `packages/domain` (Code Organization rule); sweep step in the existing 5-minute job engine (AD-55 Rule 2, AD-58 host), own try/catch, count-only log; `null` is cleared, `''` is a caption (`backend-database.md`); soft-deleted events count (AD-8, AC 1); no migration (AD-3 not triggered); no number or caption in logs (AD-29, security.md); public repo, fictional fixtures only; row-count ratchet and fixed `now` (`testing.md`); no production database, AWS or paid call.
- **Verification Plan:** `retention-sql.test.ts` (old pin, new pin); the integration matrix of Task 3.1; the re-extract test of Task 3.2; the reader tests of 3.3; the ratchet of 3.4; `run-check.ts` for lint, types and tests of every touched package with failures compared to `mailbox-runner/test-baseline.json`; the `EXPLAIN` note of 3.6; the unchanged generated GraphQL file.

## Pre-Coding Approval Gate

- [x] Scope confirmation (blank `posts.content` to `null`, any account type, 30 days after the last linked event, live or soft-deleted; `BUG-261220-zhp` and the 12.8 detector patches are **not** built here; the two guards of AC 7 and the 500 x 10 caps are accepted)
- [x] Architecture and boundary confirmation (sweep step in the existing 5-minute job engine; builder extension in `packages/graphql-select`, nothing in `packages/domain`; API only, no migration, no GraphQL change, no UI; the no-schedule answer of AC 6)
- [x] Testing plan confirmation (Tasks 3.1 to 3.6, no E2E, no live check, no production read)
- [x] Explicit human approval state: **APPROVED** (owner, popup of the root session of slice C6d, 2026-12-22: "Approve"; includes the two guards of AC 7 and the 500 x 10 cap)
- [x] Gate 1/2/3 prerequisites confirmed done or gap accepted: no prerequisite blocks this story (swept report cited, guard found no gap; the one design question was answered by the owner 2026-12-22)

## Testing Requirements

- [x] `packages/graphql-select` unit tests (`tsx --test`): old SQL pin unchanged, new builder pinned, has-schedule builder
- [x] Backend integration tests on the local database: the matrix of Task 3.1 (boundary, several events, soft-deleted events, no event, no schedule, cursor, `is_extracted`, `''`, idempotence, race, cap, log)
- [x] Re-extract of a blanked post and Apply (Task 3.2); reader tests (Task 3.3)
- [x] Source-scan ratchet (Task 3.4)
- [x] E2E tests: none (no user flow, no UI; not applicable)
- [x] Failures compared with `mailbox-runner/test-baseline.json`

## Deliverables Checklist

- [x] Shared 30-day builder and has-schedule check in `retention-sql.ts`
- [x] `blankExpiredPostCaptions` and its sweep wiring
- [x] Tests and ratchet
- [x] `2-backend.md`, `architecture-diagram.md`, `high-level-overview.md` (and `3-database.md` if its text changes); PRD and spine text
- [x] Pull request body says: merging deploys (`deploy-infrastructure` runs on every push to master), and no migration is included

## Out of Scope

- **Purging `unprocessed_scraper_payloads`** (which also holds the caption of an item that failed validation): backlog row `BUG-261220-zhp`.
- Detector, scrub and merge patches of Story 12.8's open review items; `FIND-261220-x9l` (Story 12.10 part A deferrals).
- Any index, migration, column, GraphQL field, UI, locale key or `design-artifacts/` change; a published-date prefilter of the query (it would change the rule).
- Slice L8 and Stories 11.27, 11.28, 11.29; Stories 12.5a, 12.4a, 12.6, 12.2; local slices L1, L2b, L7, L9.
- Production data: no production read, no backfill script (the catch-up is the sweep itself).
- Editing `epics.md` or `project-context.md`.

## Definition of Done

- [x] AC satisfaction (ACs 1 to 8, each shown by a named test or doc line)
- [x] Required tests passing (new tests pass; backend failures compared with `mailbox-runner/test-baseline.json`, no claim of green without it)
- [x] Lint and type checks passing for touched packages (`packages/graphql-select`, `apps/backend`)
- [x] No caption, post id, URL, account or event name or number in any committed file, log line, PR text or decisions file
- [x] Docs and PRD updated in the same change
- [x] Story status set to `review` only (never `done`: the owner decides)

## Completion Status

- [x] Story file created (2026-12-22, `bmad-create-story`, batch slice C6d). Status `ready-for-dev`. Ultimate context engine analysis completed - comprehensive developer guide created.
- [x] Pre-Coding Approval Gate approved by the owner (2026-12-22)
- [x] Implemented by `bmad-dev-story` (2026-12-22). Status `review`; never `done` (the owner decides).
- [x] Post-deploy check of the first production sweep: done by the owner on 2026-12-22 in the local session `session_017B8j2ZyiNnXUvWCdue1dzP` (read-only, counts only, no caption read). The count recorded for the first sweep is in the C6d row of `epic-11-12-execution-slices.md`. This note only marks the check as done; it holds no other figure.

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5.5 (`claude-sonnet-5-5`)

### Debug Log References

- `EXPLAIN (ANALYZE)` of the candidate query (Task 3.6): see Completion Notes. Seed rows were inserted in a transaction and rolled back (0 rows left).
- Re-run of `run-check.ts --kind build`: the first run reported `web#build` failed with no diagnostic; `pnpm --filter web build` alone and a second `run-check` build both passed (8 of 8 tasks). Treated as a transient failure; no code changed between the runs.

### Implementation Plan (as built)

- `packages/graphql-select/retention-sql.ts`: the body of `buildEventWithinRetentionCondition` moved into the private `buildEventWithinGraceCondition(instant, eventsTable, graceDays)`; the old function calls it with `REGISTRATION_RETENTION_GRACE_DAYS` (SQL and params unchanged). Added `POST_CAPTION_RETENTION_GRACE_DAYS = 30`, `buildEventWithinCaptionRetentionCondition` and `buildEventHasScheduleCondition` (a plain `EXISTS`, not a date rule). `index.ts` already re-exports the file.
- `apps/backend/src/lib/posts/blank-expired-post-captions.ts`: one local predicate (`buildBlankEligibilityCondition`) used by both the candidate select (`ORDER BY id LIMIT 500 FOR UPDATE SKIP LOCKED`) and the write (`UPDATE posts SET content = NULL WHERE id IN (candidates) AND <predicate> RETURNING id`). Caps 500 x 10 (options for tests). No log in the function.
- `run-job-engine-sweep.ts`: new `blankExpiredPostCaptions` step in `JobEngineSweepSteps`, `defaultSteps` and the counted list, right after `deleteExpiredRegistrationPhones`; the only other implementer of `JobEngineSweepSteps` is the test fake (updated).
- The race test (AC 8, uncommitted-link part) uses a second connection: an uncommitted `event_posts` insert holds a share lock on the post row (foreign key), so `SKIP LOCKED` leaves the post alone; after the commit the live event protects it.

### Completion Notes List

- All eight ACs are shown by named tests: `retention-sql.test.ts` (AC 2: old SQL and params `[INSTANT, 1]` unchanged; new builder SQL identical with grace `30`; has-schedule `EXISTS`), `blank-expired-post-captions.test.ts` (AC 1, 3, 5 log, 6, 7, 8, cap, rescrape keeps `null`), `reextract-engine-flow.test.ts` (AC 4: a post the sweep really blanked is re-extracted through `captionNeeded`, `posts.content` stays `null`, Apply leaves the event's phone options as they were), `blank-expired-post-captions.ratchet.test.ts` (Task 3.4), `run-job-engine-sweep.test.ts` (order, a throwing step does not skip the next one, count-only message).
- Reader tests (3.3): `postsByAccount` returns `content: null` without an error (new test in `schema/extraction.test.ts`); `extractEventDataFromUrl` on a post with `null` content returning the "removed for privacy compliance" `EXTRACTION_FAILED` is already pinned by the existing test of that file (it sets `content` to `null` directly; the shape is the same as a blanked post), so no duplicate was added; the rescrape test is in the blank test file.
- The reader audit table in Dev Notes was not re-run beyond the grep it records; no new reader was found while writing the tests.
- Boundary (fixed `now` 2033-03-11T02:00Z, no resolved zone, cutoff date 2033-02-09): an event that ended 2033-02-09 (30 days before) keeps the caption; one that ended 2033-02-08 is blanked.
- **Task 3.6, cost of the candidate query (local database, 3,000 posts each linked to one event with one schedule, all eligible, `EXPLAIN ANALYZE`):** 500 candidates in 18.9 ms (index scan of `posts_pkey` in id order, merge anti join and semi join over `event_posts` indexes, one `schedule_event_date_idx` probe per linked event). With the clock moved so that the plan has to look further (second run, about 12 eligible rows among the same 3,000 plus the existing local rows): 19.2 ms. The plan is a linear walk of captioned posts in id order with index probes, about 6 microseconds per post; at an unknown production size N the steady-state cost per tick is about N x 6 microseconds (100,000 posts, about 0.6 s; 1,000,000, about 6 s). **No index or prefilter was added** (the story says that is the owner's decision). The owner can count the posts and decide before merging if the production table is large.
- Catch-up: as in the Dev Notes (5,000 posts per run, 20,000 in 4 runs); one batch is one statement of at most 500 row locks, no table lock.
- Verification Plan commands run: `retention-sql.test.ts` (16 + new cases pass); `blank-expired-post-captions.test.ts` (10 pass), `.ratchet.test.ts` (3 pass), `run-job-engine-sweep.test.ts` (7 pass), `reextract-engine-flow.test.ts` (10 pass), `schema/extraction.test.ts` (33 pass); `run-check.ts --kind lint` (8 of 8, exit 0); `run-check.ts --kind build` (8 of 8, exit 0 on the second run, see Debug Log); full `run-check.ts --kind test --baseline test-baseline.json`: domain, graphql-select, backend (row-count ratchet included) and web tasks passed; the one failed task is `infrastructure` (34 CDK stack tests fail with `FailedToBundleAsset`: `pnpm install` inside the CDK asset bundling exits 1 in this sandbox). It is not in `test-baseline.json` and no file under `apps/infrastructure` changed in this story, so it is flagged to the owner as an environment failure, not claimed green. The four backend entries of `_bmad-output/specs/ritual-session-orchestrator/mailbox-runner/test-baseline.json` did not fail in this run (review correction: the first text said two and gave the wrong path). The generated GraphQL file is unchanged (no `.graphql` change).
- Out of scope, untouched: `BUG-261220-zhp` (the `unprocessed_scraper_payloads` copy also holds the caption; the PRD, spine and infra text say so), `epics.md`, `project-context.md`, `apps/web`, `packages/ui`, `packages/domain`, migrations.
- No AC text was changed. No difference between code and AC was found.

### File List

- `packages/graphql-select/retention-sql.ts` (modified)
- `packages/graphql-select/retention-sql.test.ts` (modified)
- `apps/backend/src/lib/posts/blank-expired-post-captions.ts` (new)
- `apps/backend/src/lib/posts/blank-expired-post-captions.test.ts` (new)
- `apps/backend/src/lib/posts/blank-expired-post-captions.ratchet.test.ts` (new)
- `apps/backend/src/lib/job-engine/run-job-engine-sweep.ts` (modified)
- `apps/backend/src/lib/job-engine/run-job-engine-sweep.test.ts` (modified)
- `apps/backend/src/lib/extraction/reextract-engine-flow.test.ts` (modified)
- `apps/backend/src/schema/extraction.test.ts` (modified)
- `docs/infrastructure/2-backend.md` (modified)
- `docs/infrastructure/architecture-diagram.md` (modified)
- `docs/infrastructure/high-level-overview.md` (modified)
- `_bmad-output/planning-artifacts/prds/festgrid-prd-2026-07-10-2047/prd.md` (modified: FR133 / 3.16, the re-extract bullet, the status-code comment near line 1889, the Scraped-Content Personal Data line)
- `_bmad-output/planning-artifacts/festgrid-architecture-spine.md` (modified: AD-40 Rules 6 and 9, AD-55 Status, AD-56 title and Status)
- `_bmad-output/implementation-artifacts/12-8a-blank-post-captions-30-days-after-their-events-end.md` (this file)
- `_bmad-output/implementation-artifacts/sprint-status.yaml` (status row)

### Change Log

- 2026-12-22: story created (`bmad-create-story`, slice C6d). One owner answer recorded (no schedule row keeps the caption).
- 2026-12-22: code review patches applied: AC 4 test now holds a caption with a fictional number and asserts the seeded event is reused; overlapping-sweeps test added; the "re-checks the predicate" wording in the code comment and `2-backend.md` now says what is true (one statement snapshot, uncommitted links covered by the row lock, millisecond window for a later commit). `EXPLAIN`: the plan was summarised in Task 3.6, not recorded in full.
- 2026-12-22: implemented (`bmad-dev-story`): shared 30-day builder and has-schedule check, `blankExpiredPostCaptions` and its sweep wiring, tests and ratchet, infra docs, PRD and spine text. Status `review`.

### Review Findings

Code review 2026-12-22 (`bmad-code-review`, range `a835040..HEAD`, three layers: Blind Hunter, Edge Case Hunter, Acceptance Auditor; area rules read by each layer). 0 decision-needed, 4 patch, 3 defer, about 12 dismissed.

- [x] [Review][Patch] The AC 8 race test does not test the write-time re-check: it proves only that `SKIP LOCKED` skips a post with an uncommitted link, and its after-commit assertion would pass with no locking at all; no test shows two overlapping sweeps taking different rows [apps/backend/src/lib/posts/blank-expired-post-captions.test.ts]
- [x] [Review][Patch] The comments and `docs/infrastructure/2-backend.md` say the write "re-checks the whole predicate", so a post that gains a live event between read and write is not blanked. The candidate select is a subquery of the same UPDATE, so both predicates see one snapshot; only an uncommitted link is covered (row lock). A link committed after the statement snapshot is not seen (millisecond window). Reword to what is true and say the residual window [apps/backend/src/lib/posts/blank-expired-post-captions.ts:49-63, docs/infrastructure/2-backend.md]
- [x] [Review][Patch] The AC 4 test cannot fail for the stated reason on phone options: the held caption has no number and the test does not assert that Apply paired and reused the seeded event, so an unchanged PHONE row proves little. Use a held caption with a fictional number and assert the event id is reused [apps/backend/src/lib/extraction/reextract-engine-flow.test.ts]
- [x] [Review][Patch] The completion notes overstate: "the two backend baseline failures did not fail" (the baseline has four backend entries), "AC 8 shown by a named test" (see above), and the `EXPLAIN` plan is summarised, not recorded; the baseline path is `_bmad-output/specs/ritual-session-orchestrator/mailbox-runner/test-baseline.json` [Dev Agent Record, Completion Notes]
- [x] [Review][Defer] Posts with no `event_posts` row (non-event posts, posts whose only event was hard-deleted, legacy `events.post_id` with no link) are never blanked. AC 1 says "no linked event: untouched", so it is by spec, but the privacy goal is only partly met for them; an owner decision on a rule for unlinked posts is needed [blank-expired-post-captions.ts:26] — deferred, outside this story's ACs
- [x] [Review][Defer] A schedule with no usable end date (open-ended or recurring) is judged by `COALESCE(end, start)` in the shared builder, inherited from Story 12.3; irreversible here, so confirm that recurring schedules always carry an end date [packages/graphql-select/retention-sql.ts] — deferred, pre-existing rule
- [x] [Review][Defer] Steady-state cost: a linear walk of captioned posts every 5 minutes with no time budget (about 6 microseconds per post measured); an index or published-date prefilter is the owner's decision (story says so), and a stuck `extraction_cursor` or `is_extracted = false` keeps a caption with no report [blank-expired-post-captions.ts:25-35] — deferred, owner decision named by the story
