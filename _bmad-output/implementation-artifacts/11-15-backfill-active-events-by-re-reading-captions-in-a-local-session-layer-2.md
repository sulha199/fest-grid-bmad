---
baseline_commit: 585c8869b5c6ba6b0f2b3ad1d4da4ae7d3b8bbd3
---

# Story 11.15: Backfill active events by re-reading captions in a local session (layer 2)

## Story Details

- Epic: 11
- Story ID: 11.15
- Status: review
- Process tier: Full
- Where: local (the whole story, owner 2026-12-17: never a cloud session, never a GitHub Actions workflow; every run on production data, every model call on real posts and every re-scrape is the owner's, after the merge)
- Depends on: Story 11.11 (done, code merged; its production apply is the owner's step and comes first, see "Owner-run production steps") and Story 0.55 (done)
- Deploy order: one pull request. No migration, no GraphQL change, no web change. **Merging deploys** (`deploy-infrastructure`), but only inertly: the new domain exports and the one default-unchanged edit of `post-extraction-call.ts` ship in the AI-processor bundle with no behaviour change (see "Does merging deploy?")

<!-- Created 2026-12-18 by bmad-create-story in the orchestrated batch p-11-15. Decisions from `mailbox/context/11.15_bmad-create-story.md` (tracked source `_bmad-output/specs/ritual-session-orchestrator/decisions/p-11-15.md`) are applied. Three design questions the decisions file left open were put to the owner and answered in this session (section "Owner answers at creation"). The Pre-Coding Approval Gate is NOT delegated: it stays PENDING until the owner approves it with AskUserQuestion in the orchestrating session; the dev agent must not start until it is approved. Nothing in this story merges, or touches production, AWS, a secret, a writer credential, Gemini or a model call on a real post, and no real image is downloaded and nothing is re-scraped in this batch. No real caption, URL, name, phone number or post image is in this file or may be in any output, test name or fixture: counts and ids only, made-up fixtures. -->

## Story

As a visitor,
I want active events whose facts cannot be derived from stored data to be re-read,
so that their highlight, tiers and core name are filled too.

## Acceptance Criteria

The ACs are the text of `epics.md` "Story 11.15" plus the additional ones written there under "Resliced 2026-12-12". They are copied below without rewording (owner, 2026-12-12 reslice). The dev agent changes neither `epics.md` nor the wording of an AC on its own. How an AC is read, where the epic text leaves a choice, is recorded in "Owner answers at creation" and "Dev Notes".

1. **Given** a local Claude session (not Gemini), same schema and code, **then** it re-reads captions and images for the active events with a caption (414) or only an image (129) as counted 2026-11-24, recounted at run time; an empty caption (stored since PR #269) counts as no caption.
2. **And** images (owner answer 2026-11-28): only an image that can still be fetched at full resolution when the script runs (a re-hosted full copy, or a post image link that has not expired) is read; it is downloaded and face-blurred on the developer machine with the same detector before the Claude session sees it. The stored 480 by 480 square thumbnail is never used to read text. Posts with neither a caption nor such an image get layer 1 only. Run soon after the code ships, because post image links expire within days.
3. **And** the dry run prints a shortlist of posts worth re-scraping: no caption and no full image, no other source post for the event, the event still active at least 30 days after the run date, and no performers and no ticket price. Nothing is re-scraped without the owner picking it, and a picked post is scraped right before it is read.
4. **And** a caption fetched for a curator account is read and not stored again (the Story 3.4o and AD-40 privacy rule).
5. **And** it fills facts, highlight, `core_event_name` and `activity_type` where the code rule left them empty; tier input = caption and the stored price string (noted as possibly from another merged post).
6. **And** same `--dry-run` / `--apply` / rollback and owner go-ahead; past events are not read or written.
7. **Additional (reslice):** tiers are written as `EventTier` into `events.event_tiers`.
8. **Additional (reslice):** `registration_audience` and `participation_mode` are not backfilled.
9. **Additional (reslice):** the run reports `core_event_name` coverage after it (Epic 13 prerequisite).

**Behaviour the ACs imply and the dev agent owns** (the system must work end to end, not only satisfy the lines above):

- **"Facts" means what 11.11 left unwritten.** Story 11.11 deliberately never wrote `prizes`, `promos`, `inclusions` and `is_free`; those four are this story's facts. Together with `core_event_name`, `activity_type`, `event_tiers` and (owner answer Q2) the `performers` of schedule rows, every field is written **only where it is empty, never replaced, never united**: a stored value of any of them stays, including a `core_event_name` the 11.11 code rule filled and a stored `NONE`. No tier merge on existing events (FR142, AD-62): an event that has any stored tier is left alone.
- **The stored highlight is reproducible from stored facts.** The highlight and `highlight_rules_version` are planned from the planned state (stored values plus this story's fills) with `composeHighlight`, and the display flags with `computeDisplayFlags`, because a filled `activity_type` can change them. After an apply, `refreshEventDerivedFields` over every changed event writes nothing and the drift count of Story 11.11 (`count-display-flag-drift.ts`) is 0; the sweep's highlight recompute never rewrites a highlight this story stored.
- **Never written:** `ticket_price`, `registration_audience`, `participation_mode`, `stage`, `stage_source`, dates, titles, locations, location keywords, `links`, `contact_info`, `description`. Never read as a source of truth for a write: the model's dates, titles and locations (they pair an extracted event to a stored one, nothing more).
- **A post's caption never lands in a file, a log, a rollback copy or the database by this story.** The answer files hold facts only (no caption, no URL, no image). A caption of a curator account that a re-scrape fetched lives in memory for the length of one read and is never written to `posts.content` or to disk (AC 4). A non-curator caption is read from the stored `posts.content` and not copied anywhere.
- **Only blurred images reach the model, and a failed blur means no image.** Fail closed, exactly as production does; the original bytes are never the fallback and never written to disk.
- **Nothing is scraped, read or written without an explicit step of the owner:** the shortlist is printed, the pick file is the owner's, the reader needs `--model` and a spending cap on the command line, and the harness `--apply` keeps its writer credential and fingerprint.
- **Idempotent and resumable.** A post that already has a valid answer file is not read again unless `--again` is given; two plans over the same answers folder and unchanged data give the same fingerprint (no clock, no random value; `now` is one parameter).
- **No switch is turned on.** `STAGE_WRITES_ENABLED` and `TIER_MERGE_ENABLED` are neither read nor changed.

## Owner answers at creation (2026-12-18, relayed in the create-story session)

| Id | Question | Answer |
|---|---|---|
| Q1 | How does the local Claude session do the reading? | **The script spawns `claude -p`.** A separate local export-and-read script (not the harness) builds each request with the production builder (blurred images), calls the installed Claude CLI once per request and stores each validated answer in an answers folder, resumable per post. The harness definition only READS the answers folder (path from an environment variable), so its plan stays deterministic and the harness is unchanged. Tests use a fake CLI. The owner starts the script in his own logged-in local environment. |
| Q2 | Does layer 2 also write schedule `performers`? | **Yes: fill empty schedule performers.** Each extracted schedule is paired to a stored row by date (and title when several rows share a date), the children's-data keyword filter is applied as in ingestion, a pure domain function owns the pairing, and the writer role gets one more column grant (`UPDATE (performers) ON schedules`). This widens "facts" beyond the four event-level columns, with the owner's approval. |
| Q3 | How does the pick-and-scrape step work? | **Pick file, scraped through the app's post scraper (`fetchScrapedPost`), local database for the bookkeeping.** The dry run prints the shortlist; the owner writes the ids he wants into a pick file; the reader scrapes only those posts. The vendor chain writes usage and lock rows, so the reader reads the production posts through a second, read-only connection (new variable `LAYER2_SOURCE_DATABASE_URL`) and `DATABASE_URL` points at the LOCAL database; the run is refused when both name the same database. The caption and images of a picked post are held in memory (and, for the length of one call, in a temp folder) only. |

## Tasks / Subtasks

- [x] **Task 1: Prove the invocation on made-up data (AC: 1, 2, 4)** - the one model call this story makes before the merge, on a fictional caption and a synthetic image, only if the owner approves it at the gate (a point of the Pre-Coding Approval Gate). Settles, and records in the Dev Agent Record, the facts this story cannot verify offline: (a) how the CLI is called so that no project or user instructions leak into the reading (an empty temporary working directory, `--system-prompt` replacing the default prompt, `--tools`, `--setting-sources`, `--disable-slash-commands`, `--strict-mcp-config`, `--no-session-persistence`); (b) how images reach it (stream-json input with base64 image blocks, or blurred files in a temp folder with the `Read` tool and `--add-dir`; prefer the first because no image touches the disk); (c) whether `--json-schema` accepts the production schema converted to plain JSON Schema (`nullable: true` becomes a `null` type) or the schema goes into the prompt text; (d) the shape of `--output-format json` (result text, error flag, `total_cost_usd`). If the owner refuses the call, the same checks become the first canary of the owner's run (`--canary`, 3 posts) and Task 1 records them as unverified.
- [x] **Task 2: Domain rules (AC: 5, 7, 8)** in `packages/domain/src/events/`, pure, no Drizzle, no Node module, 100% unit tests (the c8 gate):
  - 2.1 `match-extracted-schedules.ts` (new): `matchExtractedSchedulesToRows(storedRows, extractedSchedules)`, the pairing rule of "The fill rules" (same date; several rows on a date are told apart by `nameSimilarity` at or above `PAIRING_MIN_NAME_SIMILARITY` from `pair-post-events.ts`; one-to-one; an ambiguous schedule is skipped and counted, never guessed).
  - 2.2 `decide-layer2-fills.ts` (new): `decideLayer2Fills(stored, answerEvent)`, the "only where empty" decision for each written field, using `readStoredEventTiers`, `readPrizeFacts`, `readPromoFacts` and the existing normalizers; returns the fields to fill and counts of what was left alone and why.
  - 2.3 `index.ts` exports; `src/public-api.test.ts` stays green; `pnpm --filter @festgrid/domain test` and `node scripts/coverage-badge.mjs --check`; commit `docs/badges/domain-coverage.json` if it moves.
- [x] **Task 3: The answer file and the reader seam (AC: 1, 2, 4, 5)** in `apps/backend/src/lib/layer2/` (new folder, Node-only, never imported by a Lambda):
  - 3.1 `layer2-answer.ts`: the answer-file format (`format: 1`; post id, read time, what was read: caption yes or no, images read of available, the children's-data verdict, curator or not; one compact facts record per extracted event; never a caption, URL or image), its AJV validator, the writer (canonical, sorted keys, atomic rename) and the folder reader (sorted by post id, a malformed file is counted and skipped, never read as valid).
  - 3.2 `local-model-reader.ts`: the adapter seam (`LocalModelReader`: one request in, text and cost out) with the `claude -p` implementation (arguments settled by Task 1; the CLI path from `LAYER2_CLAUDE_BIN`, default `claude`; a per-call timeout and `--max-budget-usd`; the temp folder deleted in `finally`; stderr never echoed) and the fake used by every test. No test may start the real CLI (a test fails if the real implementation is reached with the default binary).
  - 3.3 `read-post.ts`: the per-post read: build the main request with `buildGeminiExtractionRequest` (production variant, `blurFacesBeforeAi: { isOwnerOptedIn: false }` always, the stored full-resolution link or re-hosted copy, never `durable_thumbnail_url`), call the reader, parse and validate with the production AJV schema and `stripMalformedLocationKeywords`, pair the extracted events to the post's stored events with `pairPostEventsToItems`, run `runPostExtractionCall` with the reader adapted as its `callGemini` (arm S or X, tier call for two or more events, never the stepped flag), pass each extracted event through `transformGeminiResponseToEventInfo` exactly as the re-extract preview does (`sourcePostText` = the caption, `resolvedScheduleLocations: new Map()`) and keep only the facts. One retry on an answer that fails validation; a post that still fails is recorded `failed` (class only) and writes nothing.
  - 3.4 `apps/backend/src/lib/events/post-extraction-call.ts`: an optional `PostExtractionContext.storedPriceTexts` (one list per event) that, when given, replaces the "Price text stored for this event" line of arm S so the tier input is the STORED price string (AC 5); omitted, the request is byte-identical to today (a test pins it; `post-extraction-call.test.ts` stays green). This is a gate point.
- [x] **Task 4: Sources, shortlist and the reader script (AC: 1, 2, 3, 4, 9)**
  - 4.1 `apps/backend/src/lib/layer2/select-layer2-posts.ts`: with an injected executor, the source posts of the active events (`selectActiveEventIds`, then `events.post_id` and `event_posts`; one read per post, a post feeding several events is read once), each classified from stored data only (no network): caption yes or no (an empty string is no caption), an image candidate yes or no (a re-hosted full copy, or `image_url` whose expiry is not past: `postImagesNeedRefresh` / `classifyUnreadImage`), curator or not (`accountType = 'CURATOR_GUIDE'`), slides beyond the carousel cap (counted, not chained).
  - 4.2 `select-rescrape-shortlist.ts`: the shortlist of AC 3 as one function over those rows (no caption and no image candidate; the event has no other source post; the event has a schedule whose end date, else start date, is at least 30 days after `now`; no stored performers and no stored ticket price on any row). Used by both the dry run and the reader script; no second definition.
  - 4.3 `apps/backend/scripts/layer2-reread.ts` (operator script, not a harness script): `--list` (read only: counts by source kind, the shortlist counts and ids, and `--shortlist-file <path>` writes id, account kind and post URL to a file the owner reads; the file is outside the repository or in a git-ignored folder, never printed), `--read --model <name> --max-total-usd <n>` with `--picks <file>`, `--limit <n>`, `--canary` (3 posts), `--again`, `--answers-dir <dir>`. It reads the posts through `LAYER2_SOURCE_DATABASE_URL` (read only), refuses unless `DATABASE_URL` passes `isLocalDatabaseUrl` and the two variables name different databases, refuses a pick id that is not on the shortlist, scrapes each picked post with `fetchScrapedPost` immediately before reading it (AC 3), stops at the spending cap, prints counts and outcome labels only. `db/client` and the scraper chain are imported lazily, only when a mode that needs them runs, so `--list` and the tests open no connection at import.
- [x] **Task 5: The harness definition (AC: 5, 6, 7, 8, 9)** `apps/backend/src/lib/data-scripts/backfill-active-events-reread.ts` (new): `definition` (`name: 'backfill-active-events-reread'`, `tables: { schedules, events }`), imports nothing that opens a connection at import. `plan(executor, { now })`: the steps of "The plan"; prints the coverage report and the shortlist counts with `console.log` (counts and ids only). The answers folder is `LAYER2_ANSWERS_DIR` (default `apps/backend/.layer2-answers/`, added to `.gitignore`). Prefer extracting the derived-column planning of `backfill-active-events.ts` (flags, highlight, main-row ordering) into one shared helper used by both definitions, with every 11.11 test unchanged and green; if that cannot be done without risk, copy it and add a parity test that both produce the same result on one fixture.
- [x] **Task 6: Tests (AC: all)** are written with each task; the list is in Testing Requirements. Backend tests run on the **local** database only (`assertLocalDatabase()`), use made-up fixtures with a name prefix, never start the real CLI and remove every row and file they create (row-count ratchet).
- [x] **Task 7: Documentation (AC: 3, 6, 9)**
  - 7.1 `docs/infrastructure/3-database.md`, "Write access for data scripts": the third harness script and its grants (below), the reader script, the two variables, the runbook order. `docs/infrastructure/architecture-diagram.md` and `high-level-overview.md`: one line that a local operator tool uses the Claude CLI (an AI provider outside the deployed stack, CLAUDE.md section 4; a gate point). `SETUP_WALKTHROUGH.md` is not touched (no cloud service to set up).
  - 7.2 `_bmad-output/project-context.md` ("Data scripts" line: name the layer-2 script) and `_bmad-output/project-rules/backend-database.md` (one sentence: a stored event's layer-2 facts come from `backfill-active-events-reread.ts` and its answer files, never a second path; the reader is the one place a local model is called).
  - 7.3 `festgrid-architecture-spine.md` AD-60 status line (layer 2 built by Story 11.15); PRD `Data Backfills (FR142)` heading marker (11.15 from PLANNED to BUILT): change only that. `epics.md` Story 11.15: the "Decided at creation (2026-12-18)" paragraph (written at story creation; the dev agent only checks it is there). `.gitignore`: the answers folder.
- [x] **Task 8: Local rehearsal and verification (AC: all)** - V1 to V8 of the Verification Plan, counts only in the Dev Agent Record. The rehearsal drives the real runners against the local database with fictional events, a fake reader and a synthetic writer variable.
- [x] **Task 9: Pull request (AC: 6)** - merge `origin/master` before the push, open the pull request, never merge it. The description says that merging deploys inertly (see below), lists the owner-run steps in order, the two grants and the timing decision.

## Dev Notes

### Architecture & UX Gate Findings

Gate 1 and Gate 3 were run epic-wide on 2026-11-27 (`epic-readiness/epic-11-readiness.md`, `swept: true`); this story is G1-5 there (the local model's images are outside the blur-before-AI path), answered by the owner on 2026-11-28 (Q2: blur applies, the thumbnail is not a source) and written into AC 2; Story 0.55 (G3-1) is done. Cited, not re-derived. Gate 2 (UI) is not applicable: no UI file, locale key or analytics event, so no subagent was run (precedent: Stories 11.11, 12.1b). **No blocking gap found**: no prerequisite story was added to `sprint-status.yaml` or `epics.md`. The sweep's lightweight guard (what it did not anticipate) found these; none needs a new prerequisite story, and each is resolved by an owner answer or goes to the gate:

1. **A new external AI service, local only.** A Claude call is new to the system. Adapter pattern (project rule): `LocalModelReader` interface, one CLI implementation, one fake. The AD-32 ratchets cover the Gemini SDK and the Apify and Bright Data callers, not a process spawn, so the story adds its own guard: no Lambda entry point reaches `lib/layer2/` (V5). Gate point: whether to add a ratchet test for it.
2. **The harness cannot call a model and takes no flags.** Hence owner answer Q1: a separate reader script, an answers folder, a definition that only reads it. The harness is not changed; any change to it is a gate point.
3. **The vendor post adapters are not pure fetchers** (`assertProviderCapacityAvailable` and `recordProviderUsage` write through the app's database client) and `DATABASE_URL` is one variable. Hence owner answer Q3 (two connections, the local one for bookkeeping, refused when both name one database). The vendor token comes from the owner's local environment; the owner's local Apify token is a different account from production's (memory: `project_prod_apify_account_free_plan_cap`), which is acceptable here and is noted in the runbook.
4. **Performers are written (owner Q2).** A new pairing rule (domain), one more grant, the children's-data filter, and a mis-pair risk (a speaker on the wrong day). Mitigation: an ambiguous pairing is skipped and counted; a row is filled only when empty; the harness guard names `eventStartDate` and `title`; the dry run reports pairs filled and skipped.
5. **The tier input.** AC 5 says the stored price string; `runPostExtractionCall` builds its arm-S price line from the model's own schedules. Task 3.4 adds an optional override (a gate point: a default-unchanged edit of a file the AI processor runs).
6. **Frozen prompts stay frozen** (AD-61, FR141). The reader sends the production system text and schema as they are, through the production builder and call; it edits no prompt, no schema, no fingerprint. Only a Claude-specific wrapper (the schema conversion, if Task 1 needs one) is new, outside the frozen files.
7. **The 73% limit.** The 11.11 code rule fills `core_event_name` optimistically; a wrong stored name is never replaced here (the rule "only where empty"). The run's coverage report says how many were filled by which layer; correcting a wrong name is out of scope.
8. **Posts that cannot be read.** A curator account's caption was cleared after extraction (Story 3.4o), so those posts have no caption and, once the link expires, no image: layer 1 only, unless the owner picks the post from the shortlist (a re-scrape). A post with more slides than the carousel cap is read up to the cap (one request, no cursor chain) and counted as partial.
9. **Timing.** Run soon after the 11.11 apply and the merge, because post image links expire within days (AC 2); run it **after** the 11.11 production apply (its stage and flag writes, and its code-rule names, are what this story reads). The visible effect of a filled `activity_type` on the display flags is the same timing question as in 11.11's gate item 6 (Stories 11.14 and 11.25).
10. **Spend.** About 543 events over about 584 source posts, two or three requests per post. The run cannot start without `--model` and `--max-total-usd`; the reader accumulates the CLI's reported cost and stops at the cap.

### Current code state, what changes, and what must be preserved

| File | Today | This story | Must be preserved |
|---|---|---|---|
| `apps/backend/src/lib/ai-processor/build-gemini-request.ts` | the production request builder (image fetch, blur, caption wrapper) | **not changed**; the reader calls it | byte-for-byte request (`request-lock` test); blur fail-closed |
| `apps/backend/src/lib/ai-processor/production-extraction-variant.ts`, `post-extraction-prompts.ts`, `extraction-fingerprints.ts` | the frozen prompts and fingerprints | **not changed** | fingerprints (ratchet) |
| `apps/backend/src/lib/ai-processor/post-extraction-call.ts` | arms S, X and the tier call; the arm-S price line from the model's schedules | optional `storedPriceTexts` (Task 3.4) | every request and log line when the option is omitted |
| `packages/domain/src/events/transform-gemini-response-to-event-info.ts` | the one normalizer of an extracted event (bounded facts, `isFree` gate, children's-data filter) | **not changed**; the reader calls it and keeps the facts | one normalizer, no copy |
| `packages/domain/src/events/pair-post-events.ts` | `pairPostEventsToItems`, `nameSimilarity` | **not changed**; imported by the reader, the plan and the new domain rule | pairing by name and date, never by ordinal |
| `apps/backend/src/lib/data-scripts/backfill-active-events.ts` | the 11.11 definition (stages, flags, highlight, core name, tiers) | only if the shared planning helper is extracted (Task 5) | every 11.11 test unchanged and green; the unique main-row order |
| `apps/backend/src/lib/data-scripts/data-script-harness.ts`, `rollback-file.ts`, `active-selector.ts` | update and insert modes, selector | **not changed** (any change is a gate point) | the fingerprint, exit codes 0, 1, 2, "counts and ids only" |
| `apps/backend/src/lib/events/refresh-event-derived-fields.ts`, `event-derived-fields-input.ts`, `heal-display-flags.ts` | the one writer, the input builders, the sweep step | **not changed** | parity after the apply |
| `apps/backend/src/lib/scraper/post-scraper.ts` | `fetchScrapedPost` (provider chain, usage rows) | **not changed**; called by the reader for picked posts only | no DB write to the source database |
| `apps/backend/src/lib/test-support/assert-local-database.ts` | `isLocalDatabaseUrl`, `assertLocalDatabase` | **not changed**; the reader imports `isLocalDatabaseUrl` | the check itself |
| `packages/database/schema.ts` | all columns exist | **not changed** | no migration |

### The plan (what the harness definition does, in order)

All in `backfill-active-events-reread.ts`, run with `npx tsx scripts/run-data-script.ts src/lib/data-scripts/backfill-active-events-reread.ts` (dry run: `DATABASE_URL` = the `backup_ro` URL for that one command; `LAYER2_ANSWERS_DIR` set or the default folder).

1. `selectActiveEventIds(executor, { now })`: the one definition of "active". Past events are neither read nor written (a test with one past and one active fixture event).
2. Read the answer files (sorted by post id; a malformed file counted and skipped). For each, the stored events of that post (`events.post_id`, `event_posts`; live, not merged) and, per active one, its schedule rows, in batches of at most 200 events.
3. **Pair** the answer's extracted events to the post's stored events with `pairPostEventsToItems` (existing deleted or merged events take part so an item that matches one is `skip`, as the re-extract Apply does). Only a `reuse` pairing to an ACTIVE event is used; `new`, `skip` and orphans are counted and never written.
4. **Fill, per event, across its posts.** An event with several source posts is filled from each post's answer in a fixed order (the primary post first, then by publish time, then id); each field takes the first non-empty value and later answers fill only what is still empty. `decideLayer2Fills` decides each field alone: `core_event_name` (blank), `activity_type` (null; the model's `NONE` is written), `prizes`, `promos`, `inclusions` (null or empty), `is_free` (null; only a `true` that the read already gated on the caption's free cue is ever in the answer), `event_tiers` (no stored tier; two or more tiers only), and per schedule row `performers` (null or empty, paired by `matchExtractedSchedulesToRows`).
5. **Derived columns** on the planned state, with the same pure functions as 11.11 (`computeDisplayFlags` over `buildDisplayFlagInput`, `composeHighlight` over `buildHighlightFacts`, `HIGHLIGHT_RULES_VERSION`). Emit schedule updates (`performers`, `isDisplay`, `isMainSchedule`) with the main-row ordering of 11.11 (rows that stop being main first, the row that becomes main last), then one event update (`coreEventName`, `activityType`, `prizes`, `promos`, `inclusions`, `isFree`, `eventTiers`, `highlight`, `highlightRulesVersion`), only changed columns, `before` and `after` as 11.11, `guard` over every other column the values were computed from (`eventName`, `types`, `registrationAudience`, the unchanged written columns; per row `title`, `eventStartDate`, `eventEndDate`, `stage`, `stageSource`, `ticketPrice`). Outcome labels: schedules `performers-filled`, `flags-only`; events `facts-filled`, `highlight-only`. jsonb guard values are passed in parsed form and both stored forms (BUG-063) give the same plan, as in 11.11; an event holding an unparsable jsonb string gets no event-level update and is counted as unguardable.
6. **Reports** (counts only, printed by the plan): active events scanned; posts by source kind (caption, image only, none); answers read, malformed, stale (a post whose events no longer pair); events by pairing outcome; per field how many events were filled and how many already had a value; schedule pairs filled and ambiguous; `core_event_name` filled **before and after the plan** and left empty, by layer (AC 9); the shortlist (count and the first 50 ids). The harness's own counts follow (planned, would-skip, fingerprint).

### The fill rules

- **Facts** come from `transformGeminiResponseToEventInfo` (bounded: at most 6 entries, the text lengths of `boundExtractedFacts`), read at reading time with the caption in hand and stored in the answer as the finished values. The plan never sees a caption.
- **`is_free`**: `true` only when the model said so and the caption has a free cue (`decideIsFree`); an image-only read therefore never writes it.
- **Tiers**: the answer holds the tiers `decideEventTiers` produced from the tier input (the caption plus, for a one-event post, the stored price string of the paired stored event, which may come from another merged post, as the epic notes); written only when none are stored and there are two or more.
- **Performers**: pairing rule (domain): a stored row pairs with an extracted schedule that has the same `eventStartDate`; when several stored rows share that date, the one whose title is the best `nameSimilarity` match at or above `PAIRING_MIN_NAME_SIMILARITY` and clearly better than the second; otherwise the schedule is skipped and counted `ambiguous`. One extracted schedule fills at most one row and a row is filled by at most one schedule. A read whose caption matched the children's-data keyword filter has no performers in its answer (the filter runs at reading time, like ingestion).
- **Never replaced** is absolute: the fill decision looks at the CURRENT stored value at plan time, so an answer made days ago cannot overwrite a value written since.

### The reader (what `layer2-reread.ts --read` does per post)

1. Skip a post that has a valid answer (unless `--again`) or is outside `--picks` when the source is a shortlist post.
2. For a picked post: scrape it now through `fetchScrapedPost` (platform from the post, a budget in the minutes, the owner's local vendor token); use the scraped caption and fresh image links in memory; a curator caption is never written anywhere (AC 4). For any other post: the stored `posts.content`, and the stored full-resolution image link or re-hosted copy.
3. Build, call, validate, pair, post-extraction call, normalize, write the answer (Task 3.3). Images: fetched at full resolution, blurred in memory with the same detector, sent only if the blur succeeded; the temp files of the file route (if Task 1 chose it) are deleted in `finally`.
4. Per post one line: an index, the post id and an outcome label (`read`, `no-input`, `failed`, `skipped`) and counts. Never a caption, URL, name, phone or image. Stops at `--max-total-usd`.
5. A malformed CLI answer, a timeout or a budget stop never writes a partial answer file.

### Data Type Compatibility & Migration Requirements

- **Compatibility finding: no mismatch, no migration.** Every written column exists: `events.core_event_name`, `activity_type` (text), `prizes`, `promos`, `event_tiers` (jsonb), `inclusions` (text[]), `is_free` (boolean), `highlight` (text), `highlight_rules_version` (integer); `schedules.performers` (text[]), `is_display`, `is_main_schedule` (boolean). All are in the harness's supported set. No timestamp column is written. The generated `display_*` columns are recomputed by PostgreSQL in the same UPDATE.
- **TypeScript:** no change in `packages/shared-types`, `packages/database` or generated files. New domain exports (`matchExtractedSchedulesToRows`, `decideLayer2Fills`); new backend types for the answer file; one optional field on `PostExtractionContext`.
- **The jsonb trap (BUG-063):** `prizes`, `promos` and `event_tiers` are a jsonb string holding the array when written through Drizzle and a real array when written by raw SQL; read through the readers that accept both, guarded through the harness's two-form condition, one test event in each form.
- **Rollout:** nothing changes a stored value until the owner applies.
- **Verification:** the parity test (after the apply, `refreshEventDerivedFields` writes nothing, the drift count is 0, a second plan is empty).

### Does merging deploy? (the pull request body must say)

`.github/workflows/ci.yml` runs `db-migrate` and `deploy-infrastructure` on every push to `master`, so merging **does** deploy, but inertly: no migration; the AI-processor and other Lambda bundles contain the new domain exports and the default-unchanged edit of `post-extraction-call.ts` (the option is passed by no production caller). The reader, the harness definition, the answer-file code and `layer2-reread.ts` are local tools no Lambda imports; the dev agent proves it with a search over the Lambda entry points and records the result (V5). If a handler imports one of them, stop and ask the owner.

### Owner-run production steps (outside this batch; listed in the pull request description)

The pipeline never runs these (owner rule 2026-12-16): each step needs the owner's per-step approval; the writer credential comes only from the Lambda environment after the exact counts are shown.

1. **Precondition:** Story 11.11's production apply is done (its record in the 11.11 story file).
2. **Grants for the harness writer role** (owner-run): `GRANT SELECT ON events, schedules TO <writer>;` `GRANT UPDATE (performers, is_display, is_main_schedule) ON schedules TO <writer>;` `GRANT UPDATE (core_event_name, activity_type, prizes, promos, inclusions, is_free, event_tiers, highlight, highlight_rules_version) ON events TO <writer>;` (the role needs `BYPASSRLS`; the 11.11 grants may already cover some columns). Documented in `3-database.md`.
3. **List and shortlist:** `LAYER2_SOURCE_DATABASE_URL` = the `backup_ro` URL, `DATABASE_URL` = the local database: `npx tsx scripts/layer2-reread.ts --list --shortlist-file <path outside the repository>`. Read the counts; choose picks; write the pick file.
4. **Canary:** `--read --canary --model <name> --max-total-usd <n>`; look at the answers' counts; then the full read (hours; resumable).
5. **Dry run of the definition** (`DATABASE_URL` = `backup_ro`): read the counts, the coverage lines and the fingerprint; record them.
6. **Timing decision (owner)** as in Story 11.11 (Stories 11.14 and 11.25), then **apply** the same day: `... --apply --expect-plan <fingerprint> --rollback-dir <a folder outside the repository>`.
7. **Drift count** `npx tsx scripts/count-display-flag-drift.ts` is 0; **record** each step in "Production run record".

### Package boundaries, state, loaders, i18n, analytics, cloud setup

- **Reusable logic goes in `packages/domain`** (`packages/domain/src/events/`): the schedule pairing and the fill decision are pure and dependency-free, 100% unit tested (the c8 gate). Everything that touches the database, the file system, a process or the model is in `apps/backend` (Node-only by nature). Nothing under `apps/web`, `packages/ui`, `packages/shared-types` or `packages/database`.
- **Package rules:** no `zod`, no state library, no new dependency (the CLI is spawned with `node:child_process`; AJV is the backend validator). The input here is the model's text, so validation at the point of entry is AJV with the production schema.
- **State, loaders, i18n, analytics:** none (no UI): no state category, no loader, no locale key, no PostHog event.
- **Cloud/external service:** none to set up; the Claude CLI is the owner's logged-in local tool. `SETUP_WALKTHROUGH.md` is not touched. `docs/infrastructure/` changes (Task 7.1).
- **AD-7 / AD-2 / AD-3:** no GraphQL change, no event collection endpoint, no schema change, so no drizzle-kit file. **AD-8:** no hand-written `deletedAt` check (the selector does it through `activeOnly`); `lint:invariants` must stay green.
- **Three-queue and adapter rules:** no queue is touched; the adapter rule is met by `LocalModelReader`.
- **Privacy:** AD-40 and Story 3.4o (a curator caption is read, not stored again), the blur-before-AI rule (AD-28 Rule 10) applied on the developer machine, the children's-data filter (performers), the batch rule "no real caption, URL, name, phone or image in any file or output".
- **Epics 11 and 12 "planned changes" block (project-context):** read. The extraction prompt and schema, the list query, the event card, registration, `/go/` and geocoding are not touched. AD-62 / FR142: no tier merge on existing events.

### Previous story intelligence

- **11.11 (done, PR #355):** the model for this story. Its Review Findings are the rules this one must not undo: "only where empty" includes a stored `event_tiers` of malformed entries (skip when a non-empty array is stored); an event with an unparsable jsonb string gets no event-level update and is reported as unguardable, never folded into "left empty"; a skipped row that holds the main flag makes the unique main-row index refuse the swap and the whole apply rolls back (safe and loud: pinned by a test there, repeat it here); a cue word or fill that sounds right is a data-writing risk, so the review runs all three layers and reproduces every finding; the ratchets (`derived-fields-writers`, `schedule-write-paths-refresh`, `schedule-display-columns-write`) are shape-based and a definition that returns plan objects does not match them: run them, add an allowlist entry only if one matches; the backend suite needs `domain` and `database` `dist` rebuilt first; `run-check.ts --kind test` for all packages stops at the first failing package, so run the backend alone with a long timeout (the serial suite took 33 minutes).
- **0.55 (done):** the harness contract is the header of `data-script-harness.ts`; a definition imports no `db/client`; the plan must be deterministic.
- **11.4 (done):** the frozen prompts, the fingerprint ratchet, the stage guard; `transformGeminiResponseToEventInfo` is the one normalizer.
- **10.6 (done, AD-40 Rules 8 and 9):** a held caption lives between two phases and is blanked at the end; the same discipline (in memory, `finally`) applies to a re-scraped curator caption here.

### Git intelligence

Recent commits are the Epic 11/12 slices (11.11 and the batch decisions for this story). Conventions: backend tests in `node:test` with the local database and `assertLocalDatabase()`; domain tests in `tsx --test` under the c8 100% gate; made-up fixtures with a name prefix; stage named files only, never a directory (the owner's untracked one-off scripts in `apps/backend/scripts/` stay untouched and untracked).

### Project Structure Notes

- New domain files in `packages/domain/src/events/` with `.test.ts`, exported through `index.ts`. New backend files: `apps/backend/src/lib/layer2/` (`layer2-answer.ts`, `local-model-reader.ts`, `read-post.ts`, `select-layer2-posts.ts`, `select-rescrape-shortlist.ts`, each with a test), `apps/backend/scripts/layer2-reread.ts` (+ test), `apps/backend/src/lib/data-scripts/backfill-active-events-reread.ts` (+ test).
- The operator commands name the definition by path (`scripts/run-data-script.ts src/lib/data-scripts/backfill-active-events-reread.ts`).

### References

- [Source: `_bmad-output/planning-artifacts/epics.md` "Story 11.15" and "Story 11.11" (what layer 1 already fills)]
- [Source: `_bmad-output/planning-artifacts/epic-readiness/epic-11-readiness.md` G1-5 and the owner answers of 2026-11-28 (Q2)]
- [Source: `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-12-epic-11-12-reslice-and-event-groups.md` ("Story 11.15 (amended)")]
- [Source: `_bmad-output/planning-artifacts/festgrid-architecture-spine.md` AD-58, AD-59, AD-60, AD-61, AD-62; AD-40 and Story 3.4o (curator caption privacy); AD-28 Rule 10 (blur before AI)]
- [Source: `_bmad-output/planning-artifacts/prds/festgrid-prd-2026-07-10-2047/prd.md` "Data Backfills (FR142)", FR136, FR137 (grep only)]
- [Source: `_bmad-output/project-context.md` (block "Planned changes in flight: Epic 11 and Epic 12"); `project-rules/backend-database.md`, `security.md`, `testing.md`; `apps/backend/CLAUDE.md`]
- [Source: `docs/infrastructure/3-database.md` "Write access for data scripts (backfills and sweeps)"; `_bmad-output/planning-artifacts/epic-11-12-execution-slices.md` row L4]
- [Source: `_bmad-output/implementation-artifacts/11-11-backfill-active-events-from-stored-data-with-the-healing-sweep.md` (Dev Notes, Review Findings, File List); `decisions/p-11-15.md`]
- Previous story in the epic: 11.13 (done), 11.11 (done). Next: 11.14 and 11.16 are separate stories, out of scope here.

## Global Rules References

- [x] `_bmad-output/project-context.md` (core; the "Planned changes in flight: Epic 11 and Epic 12" block read: prompt, list query, card, registration, `/go/`, geocoding untouched; the "Data scripts" line to be amended)
- [x] Area rules: `project-rules/backend-database.md`, `security.md` (backend, database), `testing.md` (tests); `apps/backend/CLAUDE.md`
- [x] `_bmad-output/planning-artifacts/story-content-structure.md`
- [x] `_bmad-output/planning-artifacts/story-split-gate.md` and the Epic 11 readiness sweep (Gates 1 and 3 from the sweep, Gate 2 not applicable)
- [x] Architecture spine: AD-58, AD-59, AD-60, AD-61, AD-62, AD-40, AD-8 (no hand-written `deletedAt` check)
- [x] Infrastructure docs: `3-database.md`; `architecture-diagram.md` and `high-level-overview.md` (one line, a gate point; CLAUDE.md section 4)
- [x] PRD: FR142 "Data Backfills", FR136, FR137 (grep only)

## Implementation Plan (Rule-Compliant)

- **File Change Plan** (the dev agent stages these by name, nothing else; never a directory)
  - `packages/domain/src/events/match-extracted-schedules.ts`, `decide-layer2-fills.ts` + tests (new); `packages/domain/src/events/index.ts`; `docs/badges/domain-coverage.json` only if it moves.
  - `apps/backend/src/lib/layer2/layer2-answer.ts`, `local-model-reader.ts`, `read-post.ts`, `select-layer2-posts.ts`, `select-rescrape-shortlist.ts` + tests (new); `apps/backend/scripts/layer2-reread.ts` + test (new).
  - `apps/backend/src/lib/ai-processor/post-extraction-call.ts` + `post-extraction-call.test.ts` (the optional `storedPriceTexts`).
  - `apps/backend/src/lib/data-scripts/backfill-active-events-reread.ts` + test (new); if extracted, one shared planning helper and `backfill-active-events.ts` (changed only by moving code) with its tests unchanged.
  - Docs: `docs/infrastructure/3-database.md`, `architecture-diagram.md`, `high-level-overview.md`; `_bmad-output/project-context.md` (one line), `_bmad-output/project-rules/backend-database.md` (one sentence), `festgrid-architecture-spine.md` (AD-60 status clause), the PRD heading marker; `.gitignore` (the answers folder).
  - Bookkeeping at creation (done by the create-story run): this story file, `sprint-status.yaml`, `epics.md` ("Decided at creation" paragraph), `backlog.yaml` (row `CC-261124-vjh`, `stories`). During development: this file's Dev Agent Record and `sprint-status.yaml` status moves only.
  - **Not touched:** any `.graphql` file, anything under `apps/web`, `packages/ui`, `packages/shared-types`, `packages/database` (no migration), `data-script-harness.ts`, `rollback-file.ts`, `active-selector.ts`, `refresh-event-derived-fields.ts`, `heal-display-flags.ts`, `merge-events.ts`, `match-event-to-existing.ts`, `build-gemini-request.ts`, `production-extraction-variant.ts`, `post-extraction-prompts.ts`, the fingerprints and request-lock fixtures, `apps/infrastructure`, `.github/workflows`, `SETUP_WALKTHROUGH.md`, and the owner's untracked one-off scripts.
- **Rule Mapping**
  - Pure rules in `packages/domain`, 100% tested, no second copy of `computeDisplayFlags`, `composeHighlight`, `transformGeminiResponseToEventInfo`, `pairPostEventsToItems` or the title rule: persistent "reusable mechanism" rule; Tasks 2, 3.
  - Same schema and code as the one-call extraction, frozen prompts untouched: AD-61, FR141; AC 1.
  - Blur before the model, fail closed, no thumbnail, no image on disk: AD-28 Rule 10 and the owner answer of 2026-11-28; AC 2.
  - Curator caption read and not stored again: Story 3.4o, AD-40 Rules 8 and 9; AC 4.
  - Active events only, one `now`, past events untouched: Story 0.55 selector; FR142; AC 6.
  - Dry run default, fingerprint, writer credential, rollback copy, per-row guard, counts and ids only: the 0.55 contract; owner rules 2026-12-16; AC 6.
  - Only where empty, no tier merge, no `registration_audience` or `participation_mode`: FR142, AD-62; AC 5, 7, 8.
  - Derived columns from stored facts through the one set of pure functions: AD-58 Rule 2, AD-59; parity test.
  - Adapter pattern for the model; no Lambda import of local tools: project rule "Adapter Pattern", V5.
  - No migration: AD-3 not triggered; no journal change.
  - Data-writing code: the three-layer review with reproduction (owner memory 2026-11-29); coding on the `all-claude-medium` preset; nothing merges; no production database, AWS, writer credential, secret, model call on a real post, real image download or re-scrape; no real caption, URL, name, phone or image; stage named files only; `origin/master` merged before every push (owner batch rules).
- **Verification Plan** (all local, all offline except the optional Task 1 call on made-up data)
  - **V1** `pnpm --filter @festgrid/domain test` (c8 100% gate) and `node scripts/coverage-badge.mjs --check`.
  - **V2** the new and changed backend test files singly first (`npx tsx --test <file>` in `apps/backend`), then `pnpm --filter backend test` through the row-count ratchet (`GEOAPIFY_API_KEY=test-geoapify-key`), alone with a long timeout. Known pre-existing failures outside this story (the dedup-review-apply text checks, the KMS test, the job-read ratchet; `ci-wiring` on this machine) are compared against a baseline run on `origin/master`, not fixed here. Verify through the ritual tooling (`run-check.ts`), not raw `pnpm`, where the orchestrator provides it.
  - **V3** the local rehearsal with the real runners and a fake reader: fictional active and past events (made-up names, prefix) in the local database; the reader script `--list` (writes nothing), `--read` with the fake CLI (answers written, no network, refused when both URLs name one database, refused without `--model` or `--max-total-usd`, a pick outside the shortlist refused), the definition's dry run (writes nothing; every table's rows equal before and after; no fixture marker in the output), apply with a synthetic writer variable and a rollback folder in the OS temp directory, a second dry run plans 0, restore dry run then restore, the tables are as before. Record counts only.
  - **V4** `pnpm --filter backend run lint` (including `lint:invariants`) and `tsc --noEmit` for backend and domain; the shape-based ratchets (`derived-fields-writers`, `schedule-write-paths-refresh`, `schedule-display-columns-write`, `suggested-match-resolve`, `events-postid-write`, `merge-events-grants`, the vendor-wrapper ratchet) green; an allowlist entry added only when one actually matches.
  - **V5** the import check (recorded): no Lambda entry point reaches `lib/layer2/`, `layer2-reread`, `backfill-active-events-reread` or the harness; `post-extraction-call.ts` is reached by the AI processor as before; `git status` shows only the files of the File Change Plan.
  - **V6** merge `origin/master` into the branch before every push; re-run V1 to V5 after the merge.
  - **V7** the parity proof on fixtures: after the apply, `refreshEventDerivedFields` over every changed event writes nothing, the drift count is 0, a second plan is empty and the sweep's highlight recompute selects none of the changed events.
  - **V8** the privacy proof: no answer file, log line, output or temp file left after a run contains a fixture caption or URL; the temp image folder is gone after a call, also after a failing one.
  - **Not run, by design:** anything against production, AWS, a secret, the writer credential, Gemini, a model call on a real post, a real image download, a re-scrape; the owner-run steps; a merge of the pull request.

## Pre-Coding Approval Gate

**Approval state: APPROVED by the owner on 2026-12-18** (recorded in the batch decisions file `decisions/p-11-15.md`, section "Gate approval 2026-12-18"; the gate is not delegated, the owner approved it). The decisions file names no per-point answers, so the points below were taken at their stated recommendations except point 1 (see the Dev Agent Record: the made-up-data model call of Task 1 was not run).

- [x] Scope confirmation (AC 1 to 9: one read-and-answer script that spawns the local Claude CLI, one data script through the 0.55 harness that reads its answers, two domain functions, one default-unchanged edit of `post-extraction-call.ts`; no migration, no GraphQL, no UI, no prompt change, no switch turned on; the production runs are the owner's, after the merge)
- [x] Architecture and boundary confirmation (pure rules in `packages/domain`; all database, file and process code in `apps/backend`; the model behind `LocalModelReader`; no harness change; no new dependency; no Lambda imports a local tool)
- [x] Testing plan confirmation (Testing Requirements; V1 to V8; local database only; a fake reader in every test)
- [x] Explicit human approval state: approved by the owner, 2026-12-18
- [x] Gate 1/2/3 prerequisites: none open (Stories 0.55, 11.4, 11.5, 11.11 and 11.13 are done; the 11.11 production apply is an owner-run precondition of the production run, not of the code)
- [x] Owner-run production steps acknowledged (grants, list and picks, canary, full read, dry run, timing decision, apply, drift count, run record)

**Points for the owner to confirm at the gate, each with a recommendation** (none changes an AC; the three open design questions are answered above):

1. **Task 1: one model call on made-up data** (a fictional caption and a synthetic image, a few cents) to settle the CLI invocation before any real post. *Recommendation: approve.* If refused, the canary of the owner's run is the first proof and Task 1 records the unknowns.
2. **`storedPriceTexts` in `post-extraction-call.ts`** (Task 3.4), default-unchanged, pinned by a test; the AI processor ships it inertly. *Recommendation: accept.* Alternative: the tier input is the model's own `ticketPrice` of the re-read (no edit of a production file), which departs from AC 5 where the stored string differs.
3. **An event with several source posts** is filled from each post's answer in a fixed order, first non-empty value wins per field. *Recommendation: accept.* Alternative: read only the primary post (fewer calls, less coverage).
4. **Shared planning helper** extracted from `backfill-active-events.ts` (Task 5), with every 11.11 test unchanged. *Recommendation: accept; fall back to a copy plus a parity test if the extraction is risky.*
5. **The pick may only name a shortlist post.** *Recommendation: accept* (a typo cannot spend a scrape on a post the shortlist did not select). Alternative: any post id.
6. **A ratchet test for "no Lambda imports `lib/layer2/`"** instead of a recorded search (V5). *Recommendation: add it* (cheap, and the AD-32 ratchets do not cover a process spawn).
7. **One line in the architecture diagram and the overview** for the local Claude CLI (CLAUDE.md section 4). *Recommendation: accept.*
8. **Reading model and effort** are the owner's per run (`--model` is required, there is no default). *Recommendation: accept;* decide the model after the canary's cost and answer quality.
9. **A wrong `core_event_name` the 11.11 code rule wrote is never corrected here** (only where empty); the coverage lines say how many names came from which layer. *Recommendation: accept; a correction pass would be a new story.*
10. **When the story is `done`.** *Recommendation:* at merge and review, as Stories 11.11 and 12.1b; the "Production run record" is filled by the owner's runs afterwards.

## Testing Requirements

Domain: `tsx --test` under the c8 100% gate (lines, statements, functions, branches); any unreachable branch is deleted or marked `/* c8 ignore */` with a reason. Backend: `node:test` with the real **local** database (`assertLocalDatabase()` first); every test removes the events (cascade) and files it creates (row-count ratchet); no network, no real clock (pass `now`), no real CLI (a fake `LocalModelReader`); fixtures are made up (a name prefix, far-future or fixed dates, hosts that are obviously fictional), never a real caption, URL, name or phone. `testing.md`: a happy path and an unhappy path for each new rule. Whole-table counts are never asserted (fixture rows only).

- **`matchExtractedSchedulesToRows`:** one stored row per date pairs; two rows on a date are told apart by title and an unclear case is skipped as ambiguous; a date with no stored row is skipped; one-to-one both ways; no start date on either side; order of input does not change the result.
- **`decideLayer2Fills`:** each field fills when empty and not otherwise (`core_event_name` blank or whitespace, `activity_type` null versus a stored `NONE`, `prizes`/`promos`/`inclusions` null versus empty versus non-empty, `is_free` null versus stored false, tiers none versus one versus malformed entries only); jsonb in both stored forms; performers filled only on an empty row; counts of what was left alone.
- **Answer file:** round trip; canonical form (the same content gives the same bytes); a malformed, truncated or wrong-version file is skipped and counted; no caption, URL or image key is accepted (validator refuses an unknown key); the writer is atomic (a failure leaves no partial file).
- **Reader (fake reader):** the main request is the production request (the builder is called with the production variant and a forced blur); a valid answer writes one answer file with facts only; an invalid answer is retried once and then recorded `failed` with nothing written; arm S for one event (with the stored price text) and arm X plus the tier call for two or more; the stepped flag is never set; a blur failure sends no image; a post with neither caption nor readable image is `no-input`; the children's-data verdict removes performers; a curator caption obtained by a scrape appears in no file or log (V8); the temp folder is deleted after success and after failure; `--max-total-usd` stops the run; `--again` rereads; a valid answer is skipped otherwise.
- **`post-extraction-call.ts`:** with `storedPriceTexts` omitted, requests and logs are byte-identical to today (every existing test); with it, arm S shows the given price line and arm X is unchanged.
- **Sources and shortlist:** a fixture set covers caption, empty-string caption (counts as none), image candidate (expired and not), curator, several slides, an event with two source posts, an event ending in 10 and in 40 days, an event with performers or a ticket price; the shortlist holds exactly the posts that meet every condition of AC 3 and one past event is never listed.
- **Reader script:** `--list` writes nothing to any database and no caption or URL to stdout (the shortlist file holds ids and URLs and is written only where the owner points it); refused when `DATABASE_URL` is not local, when the two URLs name one database, without `--model` or the cap, for a pick not on the shortlist; imports no connection at module load.
- **Definition (database):** only active events are planned (one past and one active fixture event, AC 6); a `reuse` pairing to an active event fills, `new`, `skip` and orphan pairings write nothing; each field fills only where empty and a stored value of every written field stays, including a stored `NONE`, a 11.11 code-rule name and stored tiers; `registration_audience`, `participation_mode`, `ticket_price`, dates and titles are unchanged after an apply; performers fill only the paired empty row and an ambiguous pair is skipped; the highlight and its version are planned from the filled state; a filled `activity_type` that changes the flags changes them in the plan, with the main-row order that keeps `idx_schedules_one_main_per_event` (a fixture whose main row moves applies without error and restores); an event with several posts is filled in the fixed order; an unparsable jsonb string gives no event update and is counted unguardable; the plan is identical on a second run with the same answers and `now`; jsonb in both forms gives the same plan; a stale answer (events no longer pair) is counted and writes nothing; the report lines are printed with correct counts and no fixture marker.
- **End to end (local, real runners, fake reader):** dry run writes nothing; refused without the writer variable and without `--expect-plan` (before any connection); apply writes exactly the planned columns of the planned rows; a row edited between the plan and the apply is skipped and counted; a second plan is empty; apply then restore returns every fixture row to its start state; **parity (V7).**
- **Source and import hygiene:** the definition and the reader modules import no `db/client` at module load (a test reads the source text); no Lambda entry point reaches `lib/layer2/` or the definition (V5, and the ratchet if the gate adds it); the shape-based ratchets stay green with no stale allowlist entry.
- **Definition of Done for Testing (`testing.md`):** coverage of the touched files does not drop; each new rule has a happy and an unhappy case.

## Deliverables Checklist

- [x] Two domain functions (schedule pairing, fill decision) with 100% unit tests and the regenerated coverage badge if it moves
- [x] The answer file, the reader seam with the Claude CLI implementation and its fake, the per-post reader, the sources and the shortlist, with tests
- [x] `layer2-reread.ts` (list, shortlist file, picks, canary, read) with tests and the optional Task 1 proof recorded
- [x] `backfill-active-events-reread.ts` (definition) with tests and the local end-to-end rehearsal recorded (counts only), including the parity proof
- [x] The optional `storedPriceTexts` edit with its default-unchanged test
- [x] Docs: `3-database.md`, the architecture diagram and overview line, project-context line, backend-database sentence, spine AD-60 clause, PRD heading marker, `.gitignore`
- [x] Import check recorded; the pull request description text is prepared in the Dev Agent Record (merging deploys inertly; the owner-run steps with their order; the grants; the timing decision about Stories 11.14 and 11.25); no merge
- [x] Dev Agent Record with V1 to V8 output (counts only)

## Out of Scope

- Running anything against production: grants, list, picks, canary, full read, dry run, apply, restore (the owner's, per step, after the merge). No writer credential, AWS, secret, Gemini call, model call on a real post, real image download or re-scrape in this batch.
- Story 11.14 (the card redesign), Story 11.16 (pin repair), Story 11.25 (detail page), and turning any switch on (`STAGE_WRITES_ENABLED`, `TIER_MERGE_ENABLED`).
- Backfilling `registration_audience`, `participation_mode` or `ticket_price`; any tier merge of existing events; correcting a wrong stored `core_event_name`, `activity_type` or performer; any change to titles, dates, locations or location keywords; the stored thumbnail as a source; a stepped (cursor) read of a post with more slides than the carousel cap.
- A change to the harness (`data-script-harness.ts`, `rollback-file.ts`, `active-selector.ts`) or to `refreshEventDerivedFields`; a change to the frozen prompts, schemas or fingerprints; a Claude-specific prompt of its own; Event Groups (Epic 13).
- Any GraphQL, web, UI or schema change; a migration.

## Definition of Done

- All nine ACs satisfied, with the creation answers applied.
- All tests of Testing Requirements pass (domain under the 100% gate; backend on the local database); V1 to V8 recorded.
- Lint (`lint` and `lint:invariants`), type checks and build pass for the touched packages (the owner's untracked one-off scripts may break the final build on this machine; the session parks them only with the owner's approval and never touches them).
- The three-layer review of the data-writing code (Blind Hunter, Edge Case Hunter, Acceptance Auditor) ran and every finding was reproduced before it was accepted or dropped.
- `git status` shows only the files of the File Change Plan; `origin/master` was merged before every push.
- The pull request is open and unmerged; its description states that merging deploys inertly, the owner-run steps and their order. The production run record below stays empty until the owner's runs.

## Completion Status

Status: review (code review 2026-12-18: all 13 patches applied in the one follow-up round). All nine ACs are implemented and tested locally; the Pre-Coding Approval Gate was approved by the owner on 2026-12-18. Nothing was run against production, AWS, a writer credential, Gemini or a model call on a real post; no real image was downloaded and nothing was re-scraped. The production steps are the owner's, after the merge (table below, empty).

### Production run record (the owner's runs, after the merge; counts and ids only, never a URL, label, caption, name or phone)

| Step | Date | Result (counts, fingerprint, file paths, not contents) |
|---|---|---|
| Story 11.11 production apply done (precondition) | | |
| Grants for the harness writer role | | |
| `--list`: posts by source kind, shortlist count, picks chosen | | |
| Canary read: posts, outcomes, cost | | |
| Full read: posts read, no-input, failed, total cost | | |
| Definition dry run (`DATABASE_URL` = `backup_ro`): events scanned, fills by field, schedule pairs, would-skip, `core_event_name` coverage before and after, fingerprint | | |
| Timing decision against Stories 11.14 and 11.25 | | |
| Apply (`--apply --expect-plan <fingerprint>`): planned, applied, skipped | | |
| Rollback file and applied-rows file kept at (paths) | | |
| Drift count after the apply | | |

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5.5 (claude-sonnet-5-5), local run on the `all-claude-medium` preset.

### Debug Log References

- Backend test run through `run-check.ts --kind test --filter backend` (2010 s): 29 failures at first. Two were mine (`enqueue-post-for-processing.test.ts`: its ratchet counts `ProcessingJobMessage` literals, and `read-post.ts` had written one as an annotated literal; fixed by writing it with `satisfies`, the form that ratchet lists for non-enqueue sites, and adding the file to that allowlist with its reason). The other 27 are the known failures outside this story: the `dedup-review-apply` workflow text checks, the KMS test and the job-read ratchet (`jobs-read-no-whole-json`); no file of those areas is in this diff. They were checked by cause (re-ran the KMS and job-read files), not against a baseline run on `origin/master`.
- A heredoc in the shell tool turned a double backslash into a single one and a doubled `n` escape into a real newline; three test files were repaired by building the escape with `chr(92)`. No product code was affected.

### Implementation Plan

- Domain (`packages/domain/src/events/`): `matchExtractedSchedulesToRows` (same date; several rows on a date are told apart by `nameSimilarity` at or above `PAIRING_MIN_NAME_SIMILARITY` and a margin of 0.1 over the second best; one-to-one both ways; an unclear case is counted ambiguous, never guessed) and `decideLayer2Fills` (each field alone, only where empty; stored `NONE`, a stored false, any stored tier or an unreadable stored jsonb value stays).
- Backend `lib/layer2/`: `layer2-answer.ts` (format 1, AJV schema with no free-text key for a caption or URL, canonical bytes, atomic write, resumable folder reader), `local-model-reader.ts` (`LocalModelReader` seam, `ClaudeCliReader` spawning `claude -p` in an empty temp folder with images as base64 blocks on stdin, a fake for every test, a guard that the default binary is never started under a test), `read-post.ts` (production request builder with blur forced on, caption wrapper unchanged; only blurred images are sent; one retry on an invalid answer; production post-extraction call with arm S or X and the tier call, the stepped flag never set; the one normalizer; facts only), `select-layer2-posts.ts` and `select-rescrape-shortlist.ts` (stored data only, one shortlist definition).
- `post-extraction-call.ts`: optional `storedPriceTexts`; omitted (every production caller) the request is byte-identical (a test pins it).
- `scripts/layer2-reread.ts`: `--list`, `--read` (`--model`, `--max-total-usd`, `--picks`, `--limit`, `--canary`, `--again`, `--answers-dir`); refuses before any connection unless the source variable is set, `DATABASE_URL` is local and the two name different databases; a pick that is not on the shortlist refuses the whole run before anything is scraped; scrapes a picked post right before reading it; the caption of a scraped post stays in memory.
- Definition `backfill-active-events-reread.ts`: reads the answers folder, pairs with `pairPostEventsToItems` (only a `reuse` to an active event writes), fills from each post of an event in a fixed order (primary post, publish time, id), plans the derived columns on the planned state with the same pure functions as 11.11, main-row move ordered as in 11.11. An event with an unparsable jsonb string gets nothing and is counted unguardable. The planning helper was COPIED, not extracted (gate point 4's stated fallback): the 11.11 file stays untouched; the proof of agreement is the parity test (after the apply `refreshEventDerivedFields` writes nothing).
- Ratchet `layer2-local-only.ratchet.test.ts`: nothing outside `lib/layer2/` and `lib/data-scripts/` imports the layer 2 tools or the harness (gate point 6, V5).

### Completion Notes List

- **Task 1 (the one model call on made-up data) was NOT run.** The decisions file records the gate as approved but names no answer for that point, and this batch forbids model calls except as the gate allows; the story's own fallback applies: the checks stay **unverified** and become the first canary of the owner's run (`--read --canary`, 3 posts). Unverified facts: (a) the exact CLI arguments in `ClaudeCliReader` (`--tools ""`, `--setting-sources ""`, `--disable-slash-commands`, `--strict-mcp-config`, `--no-session-persistence`, `--max-budget-usd`; the flags exist in `claude --help`, version 2.1.346 as checked by the create-story run, but how they behave together was not run); (b) images as base64 blocks in stream-json input; (c) the schema goes into the system text as plain JSON Schema (`nullable` converted), not through `--json-schema`; (d) the result shape (`type: result`, `result`, `total_cost_usd`, `is_error`). If the canary shows a different shape, only `local-model-reader.ts` changes. On Windows a `.cmd` shim cannot be spawned without a shell: the owner sets `LAYER2_CLAUDE_BIN` to the real executable.
- Gate points taken at their recommendations: 2 `storedPriceTexts` (accepted, default unchanged), 3 several source posts (fixed order, first non-empty wins), 4 shared helper (copy instead, see above), 5 a pick may only name a shortlist post, 6 ratchet added, 7 diagram and overview line added, 8 `--model` and the cap are required with no default, 9 a wrong stored name is never corrected, 10 `done` at merge and review.
- **V1:** `pnpm --filter @festgrid/domain test`: 2397 pass, 0 fail, 100% lines, statements, functions and branches; `node scripts/coverage-badge.mjs --check` current (badge file unchanged).
- **V2:** new test files singly: domain 14, `layer2-answer` 6, `local-model-reader` 10, `read-post` 10, `select-rescrape-shortlist` 3, definition (local database) 7, reader script (local database) 8, ratchet 3, `post-extraction-call` 17 (one new); all pass. The whole backend suite: see the Debug Log (only failures outside this story remain; the two of this story were fixed and the file re-run: 20 pass).
- **V3 (rehearsal, counts only):** the definition test drives the real harness runners against the local database with six fictional events and a synthetic writer variable: a dry run writes nothing (table snapshots equal) and prints no fixture marker; the apply writes only the planned columns (`ticket_price`, dates, titles, stages, `registration_audience`, `participation_mode` unchanged); a second plan is `planned: 0`; restore returns every fixture row to its start state. The reader script test runs `--list`, `--read` with a fake reader and a fake scrape, the refusals, the pick check and the cap.
- **V4:** `run-check.ts --kind lint`: all 8 tasks pass (0 errors, including `lint:invariants`); `tsc --noEmit` for domain and backend: no diagnostic in this story's files. The shape ratchets (`derived-fields-writers`, `schedule-write-paths-refresh`, `schedule-display-columns-write`, `suggested-match-resolve`, `events-postid-write`, `merge-events-grants`, the vendor-wrapper ratchet, the fingerprint ratchet and the request lock) pass; no allowlist entry was needed except the `ProcessingJobMessage` one named above.
- **Build:** `run-check.ts --kind build` fails on `backend#build` with 3 diagnostics, all in the owner's untracked one-off scripts (`scripts/ab-collapse-oneoff.ts`, `scripts/reextract-posts-oneoff.ts`), which the batch rule says to park only with the owner's approval and never to touch; every other build task (6 of 8 tasks, web included) succeeded and no diagnostic names a file of this story. **The owner decides whether to park them.**
- **V5 (import check, recorded):** `layer2-local-only.ratchet.test.ts` scans `apps/backend/src` and passes: nothing outside `lib/layer2/` and `lib/data-scripts/` imports `lib/layer2/`, `backfill-active-events-reread` or the harness; the scripts folder is outside `src`. `post-extraction-call.ts` is still reached by the AI processor as before.
- **V7 (parity):** after the apply `refreshEventDerivedFields` writes nothing for the changed events and a second plan is empty (definition test).
- **V8 (privacy):** no answer file, report line or output holds a fixture caption or link (tests assert it, including a scraped curator caption that is never written to `posts.content`); the CLI temp folder is deleted after success and after each failure kind (reader test).
- **Layered review of the data-writing code (Blind Hunter, Edge Case Hunter, Acceptance Auditor):** NOT run by this session (no subagent was started: the spawn rule of this environment); it is the code-review step that follows (`bmad-code-review`, run all three layers and reproduce every finding). Points a reviewer should reproduce first: the schedule pairing margin, the order rule for several source posts, the guard columns of the schedule and event updates, an event with an unparsable jsonb value, and the fail-closed image rule in `read-post.ts`.
- Owner-run production steps (in order, none run): 11.11 apply done; the grants (`3-database.md`); `--list` and pick file; canary then full read; definition dry run (`DATABASE_URL` = `backup_ro`); timing decision against Stories 11.14 and 11.25; apply with `--expect-plan` and a rollback folder; drift count 0; fill the Production run record.
- Pull request text (merging DEPLOYS but inertly): no migration, no GraphQL or web change. The deploy bundles the two new domain exports and the default-unchanged `storedPriceTexts` option in the AI-processor Lambda; no production caller passes it, and the reader, the definition, the answer-file code and the script are local tools no Lambda imports (ratchet). Grants: see the owner-run steps above.
- ✅ Resolved review finding [Patch]: missing definition-level tests. The definition test file gained fixtures `m` (main row moves: preparation row to registration row on a filled race-pack activity type), `g` (two rows on one date, untitled answer schedule: ambiguous), `h` (answer pairs to no event: stale), `j1`/`j2` (empty prizes as a real jsonb array and as its double-encoded text), and cases for each, plus the refusal cases, the row-edited-between-plan-and-apply case, stored tiers after the apply and parity for every changed event. Same-class search: the other test files named in the finding (`layer2-reread.test.ts` and the layer 2 library tests) already carry the earlier part of this patch; no other missing-test instance found. No test could fail "without a fix" because the patch adds missing tests for existing behaviour; each new case asserts a named behaviour of the definition (a wrong order of the main-row updates, a performer on an ambiguous pair, a raw string jsonb or a skipped guard would fail it). The definition test file passes 11 of 11 against the local database; lint passes; full test and build results below.
- **Follow-up round verification (2026-12-18):** lint (`run-check.ts --kind lint`): all 8 tasks pass. Definition test file: 11 of 11 pass on the local database; `tsc --noEmit` for the backend shows no diagnostic outside the owner's untracked one-off scripts. Full `--kind test`: 30 failures, all in CI-wiring and workflow text checks (`infrastructure` CI wiring, the `dedup-review-apply` and export workflow checks, two `web` tests on the stub preload and the cooldown text); no file of those areas is in this story's diff (`git diff origin/master...HEAD -- .github apps/web` is empty); they are the known failures recorded above, checked by cause, not against a baseline run. Full `--kind build`: `backend#build` fails with exactly the three diagnostics in the owner's untracked one-off scripts (`ab-collapse-oneoff.ts`, `reextract-posts-oneoff.ts`), which the batch rule says to park only with the owner's approval; my own test-file type error (a `stage` string) was found by this build and fixed. The build rewrote two generated files (line endings only); they were reverted.

### File List

- `packages/domain/src/events/match-extracted-schedules.ts` (new), `match-extracted-schedules.test.ts` (new)
- `packages/domain/src/events/decide-layer2-fills.ts` (new), `decide-layer2-fills.test.ts` (new)
- `packages/domain/src/events/index.ts` (two exports)
- `apps/backend/src/lib/ai-processor/post-extraction-call.ts`, `post-extraction-call.test.ts` (`storedPriceTexts`)
- `apps/backend/src/lib/layer2/layer2-answer.ts`, `layer2-answer.test.ts` (new)
- `apps/backend/src/lib/layer2/local-model-reader.ts`, `local-model-reader.test.ts` (new)
- `apps/backend/src/lib/layer2/read-post.ts`, `read-post.test.ts` (new)
- `apps/backend/src/lib/layer2/select-layer2-posts.ts`, `select-rescrape-shortlist.ts`, `select-rescrape-shortlist.test.ts` (new)
- `apps/backend/src/lib/layer2/layer2-local-only.ratchet.test.ts` (new)
- `apps/backend/src/lib/data-scripts/backfill-active-events-reread.ts`, `backfill-active-events-reread.test.ts` (new)
- `apps/backend/scripts/layer2-reread.ts`, `layer2-reread.test.ts` (new)
- `apps/backend/src/lib/posts/enqueue-post-for-processing.test.ts` (allowlist entry for the reader's in-memory message)
- `.gitignore` (answers folder)
- `docs/infrastructure/3-database.md`, `docs/infrastructure/architecture-diagram.md`, `docs/infrastructure/high-level-overview.md`
- `_bmad-output/project-context.md`, `_bmad-output/project-rules/backend-database.md`, `_bmad-output/planning-artifacts/festgrid-architecture-spine.md` (AD-60 status), `_bmad-output/planning-artifacts/prds/festgrid-prd-2026-07-10-2047/prd.md` (FR142 heading marker only)
- `_bmad-output/implementation-artifacts/11-15-backfill-active-events-by-re-reading-captions-in-a-local-session-layer-2.md`, `_bmad-output/implementation-artifacts/sprint-status.yaml`

### Change Log

- 2026-12-18: story created (create-story, batch p-11-15); three design answers applied (the reader script spawns `claude -p`, schedule performers are filled, picked posts are scraped through the app's post scraper with the local database for bookkeeping).
- 2026-12-18: implemented (dev-story): two domain functions, the answer file, the `LocalModelReader` seam with the Claude CLI implementation and a fake, the per-post reader, the source and shortlist selection, the `layer2-reread.ts` operator script, the harness definition `backfill-active-events-reread.ts`, the optional `storedPriceTexts` of the post-extraction call, a local-only ratchet, docs. The Task 1 model call was not run (unverified, first canary of the owner's run). Status review.
- 2026-12-18: follow-up round after the code review: the last open patch (data-script definition tests) done in `backfill-active-events-reread.test.ts` (five new fixtures, five new cases, the apply test now checks parity for every changed event); no product code changed.

### Review Findings

Review 2026-12-18 (three layers; every finding below was reproduced by a probe or traced in the code; the model CLI call itself was not run).

- [x] [Review][Patch] (decided by the owner 2026-12-18: keep the stronger answer, log that it was kept) A re-read (`--again`) can overwrite a good answer file with an empty or weaker one — `layer2-reread.ts:524` writes any `read` outcome; a post whose second read finds zero events replaces a first read that had facts. Options: keep the old answer when the new one has fewer events or facts, or keep overwrite as the meaning of `--again`.
- [x] [Review][Dismissed] (owner decided 2026-12-18: accept 640 px; the AC wording on full resolution is relaxed for a picked post scraped through Bright Data; record it in the pull request body) A picked post that falls back to Bright Data is read from a 640 px image — the reader's scrape order is hardcoded `apify, brightdata`; the AC reads only full-resolution images. Options: refuse images not known to be full size, label the answer, or accept it.
- [x] [Review][Patch] The result of `runPostExtractionCall` is ignored, so a failed naming or tier call is saved as a good `read` with a null core name, no activity type and no tiers; resume then skips the post (reproduced twice) [apps/backend/src/lib/layer2/read-post.ts:176]
- [x] [Review][Patch] `--max-total-usd` is not a hard cap: a thrown call (CLI budget stop, timeout, `is_error`) adds 0 to the ledger, and every call gets the whole remaining budget as `--max-budget-usd`, so one post can spend several times the cap [apps/backend/src/lib/layer2/read-post.ts:102, apps/backend/scripts/layer2-reread.ts:517]
- [x] [Review][Patch] Answer-file schema accepts any string for `activityType`, prize/promo `kind`, tier `kind` and `audience`, and has no length caps; the data script casts them into `events` (reproduced with `isLayer2Answer`) — constrain to the domain enums and caps [apps/backend/src/lib/layer2/layer2-answer.ts]
- [x] [Review][Patch] An image-only read of a children's-event poster keeps child names as `performers`: `childrensData` is computed from the caption only (reproduced) [apps/backend/src/lib/layer2/read-post.ts:186]
- [x] [Review][Patch] `--canary` / `--limit` slice the queue by post id after the picks are merged in, so a `--canary --picks` run may contain no picked post and never exercises the scrape path; put picks first [apps/backend/scripts/layer2-reread.ts]
- [x] [Review][Patch] The spawned `claude` process inherits the whole environment (source DB URL, writer variable, vendor tokens; an `ANTHROPIC_API_KEY` would also change billing); pass an allow-list [apps/backend/src/lib/layer2/local-model-reader.ts:2030]
- [x] [Review][Patch] The `--system-prompt` argument is about 30.3k characters against the Windows 32,767 command-line limit; add a length guard with a clear error (or pass the text another way) [apps/backend/src/lib/layer2/local-model-reader.ts]
- [x] [Review][Patch] `--answers-dir` / `LAYER2_ANSWERS_DIR` / a cwd other than `apps/backend` can put answer files (real event and performer names) in an un-ignored repo folder; refuse a path inside the repository, as for the shortlist file [apps/backend/scripts/layer2-reread.ts:448]
- [x] [Review][Patch] `--limit 0.5` passes validation then floors to 0 and reads nothing [apps/backend/scripts/layer2-reread.ts:299]
- [x] [Review][Patch] Blank strings: `durable_image_url = ''` beats a valid `image_url`; performers or inclusions of `['']` count as empty in the shortlist but are never filled [layer2-reread.ts:405, select-layer2-posts.ts, backfill-active-events-reread.ts]
- [x] [Review][Patch] A scrape or caption error is swallowed (`catch { scraped = null }`) with no failure class in the log; a vendor outage, a budget stop and a blocked post look alike [apps/backend/scripts/layer2-reread.ts]
- [x] [Review][Patch] Missing definition-level tests listed in the story's Testing Requirements: jsonb in both stored forms, main-row move applies and restores, ambiguous pair skipped, stale answer counted, row edited between plan and apply skipped, refusal without the writer variable or `--expect-plan`, tiers-already-stored untouched, parity for every changed event; also no test for a post-call failure or an invalid enum in an answer file, and the cap test charges 0.5 per request so it hides the overshoot [apps/backend/src/lib/data-scripts/backfill-active-events-reread.test.ts, layer2-reread.test.ts] — DONE 2026-12-18 (follow-up round): the first part earlier; the data-script definition tests now exist in `backfill-active-events-reread.test.ts` (both jsonb forms give the same plan, main-row move plans and applies without a unique-index error and restores, ambiguous pair writes no performers and is counted, stale answer counted, row edited between plan and apply skipped and not overwritten, refusal without the writer variable and without `--expect-plan` before any connection, stored tiers untouched after the apply, parity for every changed event).
- [x] [Review][Defer] Answer files carry no model, prompt-version or rules-version stamp, so old answers pass after the extraction prompt or `HIGHLIGHT_RULES_VERSION` changes — deferred, design question for a follow-up
- [x] [Review][Defer] `layer2-local-only` ratchet does not scan `apps/backend/scripts/` or CDK entry points, does not assert `child_process` is imported only from `lib/layer2/`, and misses dynamic imports — deferred, low
- [x] [Review][Defer] Source-vs-local database check compares hostname text (`localhost` vs `127.0.0.1`) and the read-only session setting is not verified with `SHOW transaction_read_only` on a pooler URL — deferred, low (source connection is read-only by role)

Dismissed as noise: 3 (arm X `distinctPrices` moved ahead of the arm choice, harmless and tested; Dev Agent Record gaps already disclosed in the story; scrape spend not counted against the cap is covered by the cap patch).
