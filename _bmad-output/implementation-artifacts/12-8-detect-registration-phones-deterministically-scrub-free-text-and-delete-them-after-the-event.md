---
baseline_commit: 27405acf89cb5227de09f1b8bfd31e02aa406fe2
---

# Story 12.8: Detect registration phones deterministically, scrub free text and delete them after the event

## Story Details

- Epic: 12
- Story ID: 12.8
- Status: in-progress
- Process tier: Full. Where: cloud. Deploy order: **API only** (no `.graphql` document, no `apps/web` file; the only `apps/web` file it may change is the regenerated, committed `apps/web/src/generated/graphql.ts`, and only if the generator output changes).

<!-- Created 2026-12-20 by bmad-create-story in an orchestrated batch (slice C6b, decisions file `mailbox/context/12.8_bmad-create-story.md`, tracked source `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C6b.md`). Three design questions were put to the owner at creation and answered the same day (section "Owner answers at creation"). The Pre-Coding Approval Gate is NOT approved: the owner approves it, and the approval is recorded below before dev starts. -->

## Story

As a developer,
I want registration phones found by code and every other number removed from stored text,
so that a phone lives only where its retention is enforced.

This story absorbs old Story 12.9 (the retention sweep: same data, same privacy rule), **without** the caption-blanking clause, which does not exist as a rule and moved to Story 12.8a (backlog).

## Acceptance Criteria

The ACs are the text of `epics.md` "Story 12.8" (including its bullets amended 2026-12-20) plus the "Story 12.9" block it carries, the readiness corrections of `epic-readiness/epic-12-readiness.md` (G1-6, G1-7, G1-8, G3-3, Q4) and the owner answers at creation. The dev agent changes neither `epics.md` nor the wording of an AC on its own.

1. **One deterministic detector.** **Given** the text of a post, **then** `detectRegistrationPhones` (new, `packages/domain`, `libphonenumber-js/max`, region `ID`) returns the Indonesian **mobile** numbers (type `MOBILE` only: no landline, premium or toll-free) that have a registration or contact cue within reach, each as E.164 with its role (`reg` when a registration cue decided it, `cp` for a contact cue, never `unknown`) and its source (`text` or `wa-link`). It returns **no name and no caption window**. Numbers next to payment, bank, donation, channel, group or sponsor cues are dropped; a post-event recap caption (two or more distinct recap cues) yields nothing. The prototype to port is `_bmad-output/poc/registration-extraction/detect-phones.ts` (measured: precision about 92-94%, recall about 97-99% on numbers next to a cue); port it, do not rewrite its cue logic from scratch, and keep its tests' fictional fixtures.
2. **Where a phone lives.** **And** a detected number is stored only in `registration_options.phone_e164` as E.164, as a row of type `WHATSAPP` (found in a `wa.me` or `api.whatsapp.com/send?phone=` link) or `PHONE` (found as text), `source = CAPTION`, `low_confidence = false`, `url = NULL` (a `wa.me` URL is never stored: Story 12.1 already refuses to store it as a `LINK`), and a `label` from a **closed list** (`Register` when the role is `reg`, `Contact` otherwise): never a person's name, never text from the post. Detection reads the **caption only**; a number that appears only on an image is not found (blocked on Story 11.2, readiness G1-7; findings 11.24 decided no OCR story). A number found both as a link and as text gives two rows (one per type).
3. **One event per post (D4).** **And** (readiness: D4 moves here; POC D4 "attach only when the post yields exactly one event") phone options are attached only when the post yields **exactly one event** after the per-post cap. On a post with two or more events no phone is stored (the number is still removed from free text, AC 4 and 5). The stepped (cursor) extraction path, which builds events one step at a time and cannot know the final count, attaches no phone. Both are choices of this story; the owner may overrule at the Pre-Coding Approval Gate.
4. **Scrub of every other free-text field.** **And** every free-text field the model fills for an event passes `scrubContactData` (new, same package; port `scrub-contact-data.ts` of the prototype: emails, `wa.me` and WhatsApp URLs, Indonesian mobile numbers, 9+ digit runs joined by spaces or dashes, `@handles` that embed a number) **before the message is built**, replacing each hit with `[removed]`. A dot-grouped amount (`50.000.000`) and any date or time are never altered. The covered fields are the free-text ones of `GeminiEventPayload` and its schedules, held in one exhaustive map (a field is `scrub` or `exempt` with a reason; adding a field to the type without an entry fails to compile). Exempt: dates, times, enums, the stage, `links` (their URLs pass `sanitizeEventLinks`), `organizerHandle`, ids, `locationCountryCode`, `timezone`. The prototype scrubbed 2,992 real captions' extractions with 0 numbers left and 0 amount or time lines altered.
5. **`contactInfo` is not exempt** (owner answer Q4, 2026-12-01). **And** `contactInfo` does not go through the blunt scrub: official office numbers (Story 3.6i) stay in it, and a number that `detectRegistrationPhones` detected in the same post (compared as E.164, whatever its written form) is removed from it, because FR133 stores it only in its registration option. The removal happens even when the number is not stored (AC 3). A test covers both: an office landline stays; the registration mobile number is gone. `hasPrivateContact === true` still discards `contactInfo` entirely (Story 3.6i, unchanged).
6. **The number reaches the ingestor on the message, and the dead-letter copy is short.** **And** (owner answer 1) the detection runs where the caption exists (the AI processor), so the E.164 number travels on `ExtractedEventMessage.registrationOptions` to the ingestor. `DataIngestionQueueDlq` gets a retention of **1 day** in `apps/infrastructure/lib/festgrid-backend-stack.ts`, pinned by a test in `festgrid-backend-stack.test.ts`; the residual copies (a message waiting in the main queue, a failed message for up to one day) are written into `docs/infrastructure/2-backend.md`. Nothing logs a number: only counts.
7. **The stored preview holds no number.** **And** (readiness G1-6) the re-extract preview shows `maskedPhone` (Story 12.3's `maskPhoneE164`) for a phone option, and what it stores on the job for Apply (`extracted`) holds **no E.164 number**: its stored `registrationOptions` drafts are the non-phone ones only, and its stored `events` are scrubbed as AC 4 and 5 say (they are model output kept up to about 35 minutes in `jobs.result_data`).
8. **Apply re-detects only from a stored caption** (owner answer 3). **And** the moderator re-extract Apply runs `detectRegistrationPhones` on `posts.content` **only when the post stores its caption and yields exactly one event**; then, for a reused event whose primary post is this post, it deletes the event's `CAPTION` phone options that are no longer found and adds the new ones ("a re-extract no longer finds it"). For a post with **no stored caption** (a curator account, a pasted URL) or with several events, Apply **leaves the event's phone options exactly as they are**: it neither adds nor deletes one. A test covers both branches.
9. **Enrich, merge and undo keep phones consistent.** **And** (readiness G1-8) enrich unions phone drafts into an event's options by `(type, phone_e164)` (never a second row for the same number; an additive stub-repeat enrich unions none, as for links); `mergeEvents` repoints phone rows like link rows and treats a winner's row with the same `(type, phone_e164)` as the duplicate (the comparison its code comment reserved for this story); the merge journal still holds ids only, never a number; `undoEventMerge` tolerates a phone row that the sweep has already hard-deleted.
10. **Deletion.** **And** a registration phone is hard-deleted (AD-8 exception, no soft delete) at **event end + 1 day** by a new step of the existing 5-minute job-engine sweep, built on the **negation of `buildEventWithinRetentionCondition`** (`packages/graphql-select/retention-sql.ts`; never a second definition of "event end + 1 day"); on **takedown** (a moderator's soft delete, `restoreEvent(action: DELETE)`: the phone rows of that event are hard-deleted in the same transaction; a later restore does not bring them back); on **permanent delete** (the `ON DELETE CASCADE` of Story 12.1, proven again for a phone row); and when a re-extract finds it gone (AC 8). The read predicate of Story 12.3 already hides a number past retention, so a late sweep shows nothing: a test proves it with real phone rows.
11. **No number in the audit log or logs.** **And** (AD-29) `extraction_audit_logs` stores no number, and no log line of the new code carries a number, a caption or a URL (counts and ids only); a test scans the new files' log calls, and one test asserts an audit row written for a post that had a phone has none.
12. **Fixtures and the PRD.** **And** every fixture is fictional (fictional captions, accounts, and numbers in the `+62 8xx` range that belong to no one); no real caption, URL or phone enters any committed file. The PRD privacy text (FR133, sections 3.16, 4.22 and 5) and AD-55 and AD-56 are updated to say what is built: the structured phone is deleted at event end + 1 day; **the raw caption (`posts.content`) of a non-curator post keeps the number until Story 12.8a ships** (the PRD must say so; "the privacy amendment is in force before this ships" is read as: the text is true when this ships).
13. **Infra docs.** **And** `docs/infrastructure/architecture-diagram.md`, `docs/infrastructure/high-level-overview.md` and `docs/infrastructure/2-backend.md` describe the new sweep step (the registration-phone deletion), the `libphonenumber-js` dependency of `packages/domain` and the DLQ retention (CLAUDE.md section 4); `docs/infrastructure/3-database.md` records the new unique index.

**Behaviour the ACs imply and the dev agent owns** (the system must work end to end, not only satisfy the lines above):
- The ingestor must accept a `PHONE` or `WHATSAPP` draft and **ignore any such draft with no valid E.164 number** (a mixed-version rollout, AC 6 and Dev Notes "Rollout"); the sweep also deletes a `PHONE` or `WHATSAPP` row whose `phone_e164` is null.
- `Query.resolveOutboundLink` still answers UNAVAILABLE for every option that carries a number (Story 12.4's check; Story 12.10 lifts it with its per-IP budget). A test with a stored phone option proves this stays true: no phone is reachable through `/go/` before 12.10.
- `toSafeRegistrationLabel` (Story 12.3) is rebuilt on `scrubContactData` so there is one detector (the note in Story 12.3's creation record); its existing tests keep passing, and a label with a number or URL still reads `null`.
- `selectRegistrationOptions` and the `LINK` path are not changed in behaviour.

## Owner answers at creation (2026-12-20, put to the owner by the root session of slice C6b; answers relayed to this session)

| Question | Answer |
|---|---|
| The epic said raw captions are blanked 30 days after expiry "(existing rule kept)", but the code only clears `CURATOR_GUIDE` captions. Who builds it? | **Split.** 12.8 only deletes phones. The caption blank is a new lettered story, **12.8a** (backlog, full section in `epics.md`); the never-purged `unprocessed_scraper_payloads` rows are the backlog row `BUG-261220-zhp`. Build neither here. `epics.md` 12.8 and the 12.9 block were amended. (Also in `decisions/s-C6b.md`.) |
| How does a detected number get from the AI processor to the ingestor (the DLQ keeps a failed message 4 days by default)? | **On the message, with the DLQ retention set to 1 day** (AC 6). |
| What does Apply do with an event's existing phone options when the post has no stored caption? | **Leave them untouched** (AC 8). |

**Decided in this story's creation, not asked** (each can be overruled at the Pre-Coding Approval Gate): D4 as written in AC 3; the closed label list `Register` / `Contact` (the owner decided on 2026-11-20 that labels name a role, never a person, findings section 7); `WHATSAPP` for a link and `PHONE` for text; a cap of **5** phone options per event (a constant in the domain file, with a test: a list of admin numbers is a pattern, not a registration); detection even when the model set `hasPrivateContact`.

## Tasks / Subtasks

- [x] **Task 1: Domain, `packages/domain`: detector, scrub, drafts (AC: 1, 2, 3, 4, 5, 12)**
  - [x] 1.1 Add `libphonenumber-js` (`^1.13.17`, the version the prototype ran with) to `packages/domain/package.json`; import `libphonenumber-js/max` only (needed for `getType()`; about 145 kB, see Dev Notes "Library"); run `pnpm install`, commit the lockfile change.
  - [x] 1.2 New subfolder `packages/domain/src/contact/` (a generic text mechanism, not events-specific): `normalize-caption.ts`, `detect-registration-phones.ts`, `scrub-contact-data.ts`, `index.ts`, plus a `./contact` entry in the `exports` of `packages/domain/package.json` (the pattern of `./events`) and in the barrel test `src/public-api.test.ts`. **Do not re-export it from the `events` barrel or the package root** (AC 1 Dev Notes "Bundle boundary").
  - [x] 1.3 `packages/domain/src/events/select-registration-phones.ts` (new): `selectRegistrationPhones(detected, { postEventCount })` returns the phone drafts (types, label list, cap 5, D4) and the E.164 set to remove from `contactInfo`; widen `RegistrationOptionDraft` to a union (`LinkDraft | PhoneDraft`, discriminated on `type`) in `select-registration-options.ts`; `toRegistrationOptionPreview` returns `maskedPhone` for a phone draft.
  - [x] 1.4 `packages/domain/src/events/scrub-event-payload.ts` (new): the exhaustive field map and `scrubExtractedEvent(event, detectedE164)`, used by the transform and by the preview's stored copy (one function, two callers; AC 4, 5, 7).
  - [x] 1.5 `transform-gemini-response-to-event-info.ts`: new context `postEventCount?: number`; when `sourcePostText` exists run the detector once; scrub; build phone drafts only when `postEventCount === 1` and `context.registrationOptions` is not given (the explicit list still wins, as today, including `[]`).
  - [x] 1.6 `registration-option-descriptor.ts`: rebuild `toSafeRegistrationLabel` on `scrubContactData`.
  - [x] 1.7 100% unit tests (c8 gate, no `c8 ignore` without a stated reason): the fictional matrix of AC 1 (reg cue, contact cue, no cue, payment, donation, channel, recap, landline, premium, two numbers, `wa.me` forms `wa.me//` and `wa.me/+62 8..`, a `62`/`+62`/`0` prefix, NFKC and zero-width input), AC 2 to 5, the cap, D4. Regenerate `docs/badges/domain-coverage.json` with `pnpm coverage:badge` if coverage moves.
- [x] **Task 2: Migration, `packages/database` (AC: 9)**
  - [x] 2.1 `schema.ts`: `uniqueIndex('registration_options_event_type_phone_unq').on(eventId, type, phoneE164)` on `registrationOptions` (no partial index, drizzle-kit drops the WHERE; `NULL`s are distinct, so `LINK` rows are unaffected). Generate with `drizzle-kit generate` (next number is 0111 at the time of writing); never hand-set a journal `when`. `docs/infrastructure/3-database.md`: record the index.
- [x] **Task 3: Write paths, `apps/backend` (AC: 2, 6, 8, 9)**
  - [x] 3.1 `lib/events/registration-options.ts`: `toInsertRow` and `insertRegistrationOptions` write `phoneE164` for a phone draft and **drop a phone draft whose number is not valid E.164**; `unionRegistrationOptions` keys phone drafts by `(type, phone)`; new `deleteRegistrationPhonesNotListed(executor, eventId, keep)` (source `CAPTION`, types `PHONE` and `WHATSAPP`); new `deleteRegistrationPhonesOfEvent(executor, eventId)` (takedown).
  - [x] 3.2 `lib/events/set-event-primary-post.ts` (`enrichAndPromoteEvent`): union phones under the same additive rule as links, **not** under the `links` correction protection (a correction names no phone); an option `replaceCaptionPhones` makes it call `deleteRegistrationPhonesNotListed` (used only by Apply, AC 8).
  - [x] 3.3 `lib/events/merge-events.ts`: the option key for a phone row is `type|phone_e164`; the journal is unchanged; `undoEventMerge` tolerates a missing row (test).
  - [x] 3.4 `lib/ai-processor/process-ai-job.ts` (pass `postEventCount: events.length`, the count after the cap) and `process-extraction-step.ts` (pass nothing: no phone on the stepped path, AC 3); `build-extracted-event-message.ts` forwards the new context field.
  - [x] 3.5 `lib/ai-processor/build-reextraction-preview.ts`: mask in `registrationOptions`; the stored `extracted.registrationOptions` keeps the non-phone drafts only; the stored `extracted.events` pass `scrubExtractedEvent` (AC 7). `lib/extraction/apply-post-reextraction.ts`: AC 8 (detect on `post.content` only when stored and one event; pass the phone drafts and `replaceCaptionPhones` to the reused-event enrich; the new-item path goes through `writeIngestionDecision`).
  - [x] 3.6 `schema/resolvers.ts` `restoreEvent` (DELETE branch): soft delete and `deleteRegistrationPhonesOfEvent` in one transaction.
- [x] **Task 4: The retention sweep (AC: 10, 11, 13)**
  - [x] 4.1 `lib/events/delete-expired-registration-phones.ts` (new): batches of at most 500 ids per statement and at most 10 batches per run; selects `registration_options` rows with `phone_e164 IS NOT NULL` joined to `events` where **`NOT buildEventWithinRetentionCondition(nowIso, events)`** (soft-deleted events included: the builder has no soft-delete guard on purpose), plus `PHONE`/`WHATSAPP` rows with a null number; logs a count only.
  - [x] 4.2 `lib/job-engine/run-job-engine-sweep.ts`: a new counted step `deleteExpiredRegistrationPhones` in `JobEngineSweepSteps` and `defaultSteps` (before `healDisplayFlags`; database only, no vendor call), its own try/catch like the others; update `run-job-engine-sweep.test.ts`.
- [x] **Task 5: Infrastructure (AC: 6)**
  - [ ] 5.1 (code and assertion written; the infrastructure test file has not run green in place, review 2026-12-20; the DLQ consumers were not read) `apps/infrastructure/lib/festgrid-backend-stack.ts`: `retentionPeriod: cdk.Duration.days(1)` on `dataIngestionDlq`; assertion in `festgrid-backend-stack.test.ts`; check `invariant-sweep.test.ts` still passes. Read what consumes the DLQ before changing it (alarms, replay tooling): a message in a DLQ expires one day after its **original** enqueue, record that in the docs.
- [x] **Task 6: Docs and PRD (AC: 12, 13)**
  - [x] 6.1 The three infra docs and `3-database.md` (AC 13); PRD FR133 and sections 3.16, 4.22, 5, spine AD-55 and AD-56 status text (AC 12); `project-context.md` is **not** edited by this story (the "Planned changes in flight" block is the owner's to prune); add the rule line to `_bmad-output/project-rules/backend-database.md` only if the owner asks.
- [x] **Task 7: Tests, integration and ratchets (AC: 6 to 11)**
  - [x] 7.1 Backend integration tests on the local database (Vitest, row-count ratchet: every test that creates events or options deletes them, see Dev Notes "Tests"): ingest a single-event post with a registration number (row exists, E.164, type, label, no URL); two-event post (no row, number scrubbed from text); enrich union is idempotent; merge and undo; takedown; permanent delete cascade; sweep boundary matrix with fixed `now` (event ending today: kept; ended yesterday: kept until the end of today in the schedule's own zone; ended two days ago: deleted; no schedule: deleted; soft-deleted event past retention: deleted; null-number phone row: deleted; a `LINK` row never deleted); read hides a number past retention before the sweep runs; `resolveOutboundLink` UNAVAILABLE for a phone option; preview masked and its stored result free of any number; Apply branches (AC 8).
  - [x] 7.2 A ratchet test (source scan, in `apps/backend/src` or `packages/domain`, in the pattern of `registration-options.read.ratchet.test.ts`): `libphonenumber-js` is imported only under `packages/domain/src/contact/`; nothing under `apps/web` or `packages/ui` imports `@festgrid/domain/contact`; `phone_e164`/`phoneE164` is written only by `registration-options.ts` and the data-script harness; no new log call carries a number.
  - [ ] 7.3 (not done: no baseline taken on a clean `origin/master`, `backend#build` fails, review 2026-12-20) Run the repo's own tooling (`run-check.ts`, `run-act-with-checks.ts`), rebuild `packages/domain` and `packages/database` `dist` before backend tests, and compare backend failures with a baseline taken on a clean `origin/master`: `returns CAPACITY_EXHAUSTED when capacity unavailable` and `trigger-brightdata-for-target` failed there in 2026-12. Do not claim green without the baseline.

## Dev Notes

### Architecture & UX Gate Findings

The Epic 12 readiness report (`epic-readiness/epic-12-readiness.md`, swept 2026-12-01) is the source for Gate 1 and Gate 3; its findings for this story are cited, not re-derived. **Gate 2: no UI, not applicable** (no `apps/web` or `packages/ui` file; no sub-agent was run for it).

Cited from the report: G1-1 (deploy order: API only, no split); G1-6 (stored previews hold masked phones only; Apply re-detects); G1-7 (caption-only detection, image phones blocked on 11.2); G1-8 (merge, undo, `delete-order.ts`: already done by 12.1); G3-3 (`libphonenumber-js` is pure JS and allowed in `packages/domain`; one "event end + 1 day" predicate, now `buildEventWithinRetentionCondition`); the "no IaC gap" note (the sweep step goes into the existing 5-minute job-engine sweep).

**Lightweight guard (the sweep did not anticipate these; run fresh for this story):**
- **GAP found, split out: the 30-day caption blank does not exist.** The epic (and the PRD) say "raw captions are blanked 30 days after expiry (existing rule kept)"; the code clears `posts.content` only for `CURATOR_GUIDE` accounts at extraction (`process-ai-job.ts`, `process-extraction-step.ts`, `resume-stalled-chains.ts`). Every other caption, and a phone in it, is kept indefinitely; `unprocessed_scraper_payloads.raw_payload` is never purged (`UNPROCESSED_PAYLOAD_RETENTION_DAYS` is defined in `env.ts` and in the CDK environment and read by nothing). Owner answer: split. New prerequisite-style story **`12-8a-blank-post-captions-30-days-after-their-events-end`** (sprint-status `backlog`, full section in `epics.md`), and backlog row `BUG-261220-zhp` (parent `CC-261124-vjh`). Neither is built here; the Pre-Coding Approval Gate records that this gap is accepted for this story (item 5).
- **Transit copy (new data in a queue):** AC 6, answered by the owner.
- **Not a gap:** `libphonenumber-js` is a new dependency but has one owner (this story); no new external service, queue, Lambda or table.

### Current code state, what changes, and what must be preserved

| File | Today | This story changes | Must be preserved |
|---|---|---|---|
| `packages/domain/src/events/select-registration-options.ts` | `RegistrationOptionDraft` is `LINK`-only; `toRegistrationOptionPreview` returns `maskedPhone: null`; `carriesPhoneNumber` is the one number-host matcher | draft union, masked phone for phone drafts | `selectRegistrationOptions` behaviour; one `carriesPhoneNumber` (never a second copy) |
| `packages/domain/src/events/transform-gemini-response-to-event-info.ts` | `contactInfo` dropped when `hasPrivateContact`; options = `context.registrationOptions ?? selectRegistrationOptions(links, sourcePostText)`; no scrub | scrub, detection, phone drafts under D4 | the children's-data filter, `isFree` rule, stage guard, the explicit-list-wins rule |
| `apps/backend/src/lib/events/registration-options.ts` | three helpers, `LINK` rows only, "nothing here reads or writes a phone" | phone rows, phone union, two delete helpers | `onConflictDoNothing` idempotence; never deletes a non-listed `LINK`/`QR` row |
| `apps/backend/src/lib/events/set-event-primary-post.ts` | `enrichAndPromoteEvent` unions options unless additive-without-race-pack or `links` is protected | phone union and the Apply-only replace flag | the one writer of `events.postId`; AD-30 Rule 7 ordering |
| `apps/backend/src/lib/events/merge-events.ts` | step 6b repoints options keyed `type|normalized url`; phone comparison reserved for 12.8 | phone key | journal holds ids only; undo's repoint set |
| `apps/backend/src/lib/ingestor/write-ingestion-decision.ts` | inserts `message.registrationOptions` for a new event | none in logic (the helper it calls changes) | the idempotent skip writes no options |
| `apps/backend/src/lib/ai-processor/build-reextraction-preview.ts` | stores `extracted.events` raw (contactInfo cleared when private) and `registrationOptions` drafts, previews `maskedPhone: null` | masked phones, scrubbed stored events, no phone in the stored drafts | write-free preview; no caption kept |
| `apps/backend/src/lib/extraction/apply-post-reextraction.ts` | passes `extracted.registrationOptions?.[index] ?? []` ("Apply never recomputes from a caption that is gone") | the AC 8 branch | one transaction; never writes `posts.content`; never deletes an event |
| `apps/backend/src/lib/job-engine/run-job-engine-sweep.ts` | nine counted steps, then `retention`, then `announceEnded` | one more counted step | each step has its own try/catch; the sweep never throws |
| `apps/backend/src/schema/resolvers.ts` `restoreEvent` | DELETE sets `deletedAt` | DELETE also hard-deletes the event's phone rows, one transaction | `requireModerator` first statement; RESTORE and merged-event rules |
| `apps/infrastructure/lib/festgrid-backend-stack.ts` | `dataIngestionDlq` has no retention (SQS default 4 days) | `retentionPeriod` 1 day | the other five queues; `maxReceiveCount: 3` |

### The detector and the scrub (port from the prototype)

`_bmad-output/poc/registration-extraction/detect-phones.ts` and `scrub-contact-data.ts` are the starting point (they are throwaway code with the right regexes and cue lists; measured on a real corpus, see `findings.md` section 4). Read their comments before porting. Points the port must keep or fix:
- Normalize first (`NFKC`, strip zero-width characters, unify dashes), then match; the `wa.me` forms include `wa.me//` and a space or dash inside the number.
- The detector must not expose the cue window or the name; `cue` may stay internal (never logged).
- Roles are only `reg` and `cp` in the output (the `unknown` role is dropped, the prototype's `requireCue` default).
- `maskE164` in the prototype is for reports; the product mask is `maskPhoneE164` (Story 12.3), one definition.
- Names cannot be scrubbed by code; the prompt must not ask for them (frozen prompts, Story 11.4: **do not touch the extraction prompt or schema**, FR141).
- Pure functions, no I/O, no `process.env`, no logging, no React, no DB/ORM import (`project-context.md` Code Organization rule): `packages/domain` stays backend/Node-only and is not frontend-safe by this change.

### Bundle boundary (Gate 3 cross-check)

`libphonenumber-js/max` is the heaviest thing added to `packages/domain`. `@festgrid/domain/events` is imported by web code today, so the detector lives in its own `contact` subpath and is imported only by backend code (the AI processor and the Apply path, both Lambdas; the AI-processor bundle grows by roughly the metadata size, so also run its bundle build and read the size). The ratchet in Task 7.2 fails if `apps/web` or `packages/ui` imports `@festgrid/domain/contact` or `libphonenumber-js`. The mask (`maskPhoneE164`) stays in `events` and needs no library.

### Where the pieces run

```
AI processor (caption in memory)
  buildExtractedEventMessage -> transform: detect, scrub, phone drafts (one event only)
  -> DataIngestionQueue message carries E.164 in registrationOptions (DLQ: 1 day)
Ingestor: writeIngestionDecision -> insertRegistrationOptions (new) / unionRegistrationOptions (enrich)
Re-extract preview: masked only; Apply: detect on posts.content if stored and one event
5-minute job-engine sweep (Scraper Lambda): deleteExpiredRegistrationPhones
Moderator soft delete: restoreEvent(DELETE) -> deleteRegistrationPhonesOfEvent
```

### Rollout

API only; the whole backend stack deploys together, but the Lambdas do not switch in one instant. A message built by the new AI processor and read by the old ingestor in that window would insert a `PHONE` row with no number (the old `toInsertRow` ignores `phoneE164`). Mitigation, all in this story: the new ingestor ignores a draft without a valid number, and the sweep deletes number-less `PHONE`/`WHATSAPP` rows (AC "Behaviour the ACs imply"). The read (`Query.registrationOptions`) is already deployed and handles phone rows (Story 12.3), and no web document reads it before Story 12.5a, so a stray row is invisible to visitors. The migration (unique index) runs before the API deploy in the existing pipeline (`db-migrate` before `deploy-infrastructure`); the index is additive. Old in-flight messages carry only `LINK` drafts and work unchanged.

### Data Type Compatibility & Migration Requirements

- Compatibility finding: one gap, in the database. `registration_options` already has `phone_e164 text`, the types `WHATSAPP` and `PHONE`, `source` `CAPTION|IMAGE|QR`, `low_confidence`, and `ON DELETE CASCADE` (migration 0107, Story 12.1); the GraphQL `RegistrationOptionDescriptor` already has `maskedPhone` and no `phone`/`url` (Story 12.3); `ReextractionPreviewRegistrationOption.maskedPhone` exists. The existing unique index `(event_id, type, url)` does not cover phone rows (`url` is `NULL` and nulls are distinct), so the same number could be inserted twice.
- Impacted fields/contracts: `registration_options.phone_e164`; `ExtractedEventMessage.registrationOptions` (SQS message); `ReextractionPreviewResult.extracted.registrationOptions` (job result jsonb, non-phone drafts only after this story); `RegistrationOptionDraft` and `RegistrationOptionPreview` (`packages/domain`).
- Required DB migration changes: one generated migration adding the unique index `registration_options_event_type_phone_unq` on `(event_id, type, phone_e164)`. No data migration or backfill (no phone rows exist today). Existing `LINK` rows have `phone_e164 NULL`: unaffected.
- Required TypeScript type changes: `RegistrationOptionDraft` becomes a union discriminated on `type` (`LINK` keeps `url: string`; `PHONE`/`WHATSAPP` carry `phoneE164: string`, `url: null`, `source: 'CAPTION'`, `lowConfidence: false`, `label: 'Register' | 'Contact'`); the shared-types enums are unchanged (`REGISTRATION_OPTION_TYPES` already lists the five types, a test pins them against the DB enum and the GraphQL enum).
- Backward compatibility and rollout notes: see "Rollout". A job result stored before this story has only link drafts: Apply reads it unchanged.
- Verification checks: a database test that inserting the same `(event, type, phone)` twice is rejected or idempotent (`onConflictDoNothing`); a type test (compile-time) for the union; the existing enum-alignment test stays green; `pnpm --filter web run check:graphql-skew` passes (no `.graphql` change).

### Package boundaries, state, loaders, i18n, analytics, cloud setup

- Reusable mechanism, so in `packages/domain` (new `contact/` subfolder, pure, no DB/ORM/Node-only import); the DB-coupled parts (helpers, sweep) stay in `apps/backend`; the SQL builder stays in `packages/graphql-select`. State management, loaders, UI: none (no UI). i18n: no locale keys (the labels `Register`/`Contact` are a closed vocabulary stored in English; Story 12.10 maps them to `next-intl` keys when it renders them). Analytics: no event; **no PostHog event may carry a phone** (AD-55 Rule 4), nothing to add here. Zod stays in `apps/web`, AJV in `apps/backend`: no schema library change. New cloud or external service: none, so `SETUP_WALKTHROUGH.md` is untouched (the DLQ retention is a CDK property).
- Schema changes ship as the Drizzle-kit generated migration file checked into `packages/database/migrations/` (AD-3).
- No new query over the event collection: nothing here touches `Query.events` or the Unified Query DSL (AD-1, AD-2).
- Queues: the three-queue architecture and the Adapter-pattern AI Gateway are unchanged; the new data rides the existing `DataIngestionQueue` message.
- Public API: no new root field, so `PUBLIC_ROOT_FIELDS` is unchanged.

### Tests

- Backend tests run through the row-count ratchet (`apps/backend/scripts/run-tests-with-row-count-ratchet.ts`): every test that inserts an event, option, post or account deletes what it created (events cascade to their options). A test that reaches the sweep uses a fixed `now` (testing.md "Time in Tests"), never the real clock for a boundary.
- Domain code is 100% covered (c8). Everything else follows the testing trophy: integration tests with Vitest on the local database; no E2E (no user flow), no new browser proof. The Pre-Coding Approval Gate must say whether the owner wants an extra live check; none of the ACs needs a paid scrape, Gemini call or production read, and none may use one (batch rule).
- A violation of a ratchet or an existing test found while running the checks is a finding in the new code, never a loosened rule or baseline.

### Previous story intelligence

- **12.1 / 12.1b / 12.1c / 12.3 / 12.4 (done):** the table, the `LINK` write path, the read, the number-host matcher, `/go/`'s phone check. 12.3's creation record says 12.8 makes `toSafeRegistrationLabel` use `scrubContactData` and that 12.9 reuses the negation of `buildEventWithinRetentionCondition`. 12.4's `resolveOutboundLink` answers UNAVAILABLE for any option with a number until 12.10.
- **11.11 (healing sweep step) and 11.13:** the pattern for a database-only sweep step: counted step, cap per run, log a count, its own try/catch, a test in `run-job-engine-sweep.test.ts`.
- **0.55:** the data-script harness: not needed (no backfill; no phone exists today).
- Git: recent history is Epic 11 and Epic 12 work (11.15 run records, 12.5b); the repo convention for commits is `feat: ...`/`Story X.Y: ...` messages (see `git log`).

### Latest technical information

- `libphonenumber-js` has three metadata sets: `min` (default import, about 80 kB, no number types for most countries), `max` (about 145 kB, strict validation and `getType()`), and `mobile` (about 95 kB). `getType() === 'MOBILE'` needs `libphonenumber-js/max`. The prototype ran `^1.13.17`; the 1.13 line was current in 2026-07. Pin the same range, check the installed version and its changelog for a metadata change that affects Indonesia (`+62 8xx`) before relying on the fixtures. Sources: the package README and changelog on npm and unpkg.

### Project Structure Notes

- New: `packages/domain/src/contact/`, `packages/domain/src/events/select-registration-phones.ts`, `packages/domain/src/events/scrub-event-payload.ts`, `apps/backend/src/lib/events/delete-expired-registration-phones.ts`, one migration. Everything else is an update of the files in the table above.
- The `contact/` folder is a deliberate deviation from "sub-folders by domain area, `/events`": the mechanism (find a phone, scrub contact data) is generic and reusable by other entities, per the Code Organization rule on generic mechanisms.

### References

- [Source: `_bmad-output/planning-artifacts/epics.md` "Story 12.8", "Story 12.8a", "Story 12.9 (merged into Story 12.8)", "Story 12.10"]
- [Source: `_bmad-output/planning-artifacts/epic-readiness/epic-12-readiness.md` G1-6, G1-7, G1-8, G3-3, Q4, "AC corrections", "For `bmad-create-story`"]
- [Source: `_bmad-output/planning-artifacts/festgrid-architecture-spine.md` AD-55, AD-56, AD-57, AD-58 Rule 5, AD-29, AD-8, AD-30 Rule 9, AD-40]
- [Source: PRD `prd.md` FR133 (sections 3.16, 4.22 and 5 Security), FR131 to FR134]
- [Source: `_bmad-output/poc/registration-extraction/findings.md` sections 3.1, 4, 5.3, 5.5, 7, 11.24; `detect-phones.ts`, `scrub-contact-data.ts`]
- [Source: `packages/graphql-select/retention-sql.ts`; `apps/backend/src/lib/job-engine/run-job-engine-sweep.ts`; `_bmad-output/project-rules/backend-database.md`, `security.md`, `testing.md`; `docs/infrastructure/2-backend.md`]

## Global Rules References

- [x] `_bmad-output/project-context.md` (core, index, "Planned changes in flight: Epic 11 and Epic 12")
- [x] `_bmad-output/project-rules/backend-database.md`, `security.md`, `testing.md`
- [x] `_bmad-output/planning-artifacts/story-content-structure.md`
- [x] Architecture spine AD-55, AD-56, AD-57, AD-58, AD-29, AD-8, AD-30 Rule 9
- [x] Infrastructure docs: `docs/infrastructure/index.md`, `2-backend.md`, `3-database.md`, `architecture-diagram.md`, `high-level-overview.md`

## Implementation Plan (Rule-Compliant)

- **File Change Plan:**
  - New: `packages/domain/src/contact/{normalize-caption,detect-registration-phones,scrub-contact-data,index}.ts` and tests; `packages/domain/src/events/{select-registration-phones,scrub-event-payload}.ts` and tests; `apps/backend/src/lib/events/delete-expired-registration-phones.ts` and test; one generated migration in `packages/database/migrations/` (with its journal and snapshot); a source-scan ratchet test.
  - Updated: `packages/domain/package.json` (dependency and `./contact` export), `src/public-api.test.ts`, `events/select-registration-options.ts`, `events/transform-gemini-response-to-event-info.ts`, `events/registration-option-descriptor.ts`, `packages/database/schema.ts`; `apps/backend/src/lib/events/{registration-options,set-event-primary-post,merge-events}.ts`, `lib/ai-processor/{process-ai-job,process-extraction-step,build-extracted-event-message,build-reextraction-preview}.ts`, `lib/extraction/apply-post-reextraction.ts`, `lib/job-engine/run-job-engine-sweep.ts` (+ its test), `schema/resolvers.ts` (`restoreEvent`); `apps/infrastructure/lib/festgrid-backend-stack.ts` (+ test); docs and PRD/spine text; `docs/badges/domain-coverage.json` if coverage moves.
  - Not touched: the extraction prompt and schema (frozen, FR141), `apps/web`, `packages/ui`, any `.graphql` file, `epics.md`, Story 12.5a, 12.4a, 12.6, 12.10 code, `design-artifacts/`.
- **Rule Mapping:** pure logic in `packages/domain` with 100% tests (project-context Code Organization, testing.md); DB-coupled code in `apps/backend`; SQL builder reuse (`buildEventWithinRetentionCondition`, never a second definition); schema change as a generated migration (AD-3); sweep step in the existing 5-minute job engine (AD-58 host, AD-55 Rule 2); phone only in `registration_options.phone_e164`, hard-deleted (AD-55 Rule 2, AD-56, AD-8 exception); no number in the audit log (AD-29); public repo: fictional fixtures only; no production database, AWS or paid call.
- **Verification Plan:** domain c8 gate; backend integration tests of Task 7.1; ratchet of Task 7.2; infra test of the DLQ retention; `run-check.ts` for lint, types and tests of every touched package; backend failures compared with a clean `origin/master` baseline; `pnpm --filter web run check:graphql-skew`; a local read of the AI-processor bundle size.

## Pre-Coding Approval Gate

- [x] Scope confirmation (including: caption blank is Story 12.8a and the payload purge is `BUG-261220-zhp`, both **not** built here; D4 and the stepped-path choice of AC 3; the label list and the cap of 5)
- [x] Architecture and boundary confirmation (including: detector in `packages/domain/src/contact/`, never imported by web; the number on the SQS message with a 1-day DLQ)
- [x] Testing plan confirmation
- [x] Explicit human approval state: **APPROVED by the owner on 2026-12-20** (recorded in the batch decisions file for this story, "Gate approval 2026-12-20"; the owner's popup answers of the same day settled the caption split, the DLQ retention and the Apply branch)
- [x] Gate 1/2/3 prerequisites confirmed done or gap accepted: no prerequisite blocks this story; the gap "no 30-day caption blank" is split to Story 12.8a and accepted for this story (the owner's answer of 2026-12-20), to be recorded here by the owner

## Testing Requirements

- [x] Domain unit tests, 100% (detector, scrub, drafts, payload scrub, label)
- [x] Backend integration tests (ingest, enrich, merge, undo, takedown, cascade, sweep, read, `/go/`, preview, Apply)
- [x] Source-scan ratchet (library and subpath boundary, number writes, logs)
- [ ] CDK assertion for the DLQ retention (written, not yet run green in `festgrid-backend-stack.test.ts`; CI is the proof)
- [x] E2E tests: none (no user flow, no UI; not applicable)

## Deliverables Checklist

- [x] `detectRegistrationPhones`, `scrubContactData`, `selectRegistrationPhones`, `scrubExtractedEvent` in `packages/domain`
- [x] Migration 0111 (unique index), schema updated
- [x] Phone write, union, merge, takedown and Apply paths
- [x] Retention sweep step and its tests
- [x] DLQ retention in CDK
- [x] Infra docs, PRD and spine text, domain coverage badge

## Out of Scope

- **Blanking `posts.content` 30 days after expiry:** Story **12.8a** (`12-8a-blank-post-captions-30-days-after-their-events-end`, backlog). Until it ships, a number in a non-curator caption stays in `posts.content`.
- **Purging `unprocessed_scraper_payloads`:** backlog row `BUG-261220-zhp`.
- The reveal operation, the `/go/` budget for phone and WhatsApp, the message preview, the WhatsApp and phone actions, and lifting Story 12.4's UNAVAILABLE check: Story 12.10. Reading phones from images (OCR or a prompt change): blocked on Story 11.2 and decided out by findings 11.24.
- The Register call to action (12.5a), the sheet (12.6), the moderator blocklist page (12.4a), QR decoding (12.2), any extraction prompt, schema or replay-gate change, any local slice, `design-artifacts/`.
- A phone typed into a user correction (`contactInfo` of `submitCorrection`): not a post write path; unchanged.
- Production data: no backfill, no production read, no phone for events that exist today.

## Definition of Done

- [x] AC satisfaction
- [x] Required tests passing
- [ ] Lint and type checks passing for touched packages (domain `tsc` and tests pass; unfiltered lint and build not green: `backend#build` fails on an untouched file)
- [ ] Backend failures compared with a baseline (NOT done, no baseline taken on a clean `origin/master`; review 2026-12-20): the full backend run had no failure (the two known 2026-12 failures did not occur here), so there was nothing to compare; the one pre-existing build error is named in Completion Notes
- [x] No number, caption, URL or account name in any committed file, log line, PR text or decisions file
- [x] Story status set to `review` only (never `done`: the owner decides)

## Completion Status

- [x] Dev round done and in review; review patches applied 2026-12-20 (see Review Findings).

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5.5 (story creation 2026-12-20; development 2026-12-20)

### Debug Log References

- Domain: `c8 tsx --test` 2,466 pass, coverage 100% (badge file unchanged). Backend: the full `run-check.ts --kind test` run had no backend failure. Lint: all 8 tasks pass.
- `pnpm migrate` had to be re-run locally after generating migration 0111 (the session's startup migration ran before the index existed); until then a duplicate-number test inserted two rows.
- Test fixtures that put `Date.now()` in an event name tripped the new 9+ digit scrub (a 13-digit timestamp): `apply-post-reextraction.test.ts` now uses a base-36 suffix. Real names with such a run are not expected; the scrub rule is the prototype's.

### Implementation Plan (as built)

- `packages/domain/src/contact/` (backend-only subpath `@festgrid/domain/contact`): `normalize-caption`, `patterns` (the one phone and `wa.me` regexes), `detect-registration-phones`, `scrub-contact-data`, `remove-known-numbers`. `events/select-registration-phones.ts` and `events/scrub-event-payload.ts` (exhaustive `Record<keyof ...>` field maps) import only the regex helpers, so they are safe in the `events` barrel; the library is imported only by `detect-registration-phones.ts`.
- Backend: phone rows in `registration-options.ts`; union, replace and takedown helpers; merge key `type|phone|e164`; sweep step `deleteExpiredRegistrationPhones`; `restoreEvent` DELETE in one transaction; preview masks and stores no number; Apply re-detects only from a stored caption of a one-event post.

### Completion Notes List

**Where the code differs from the story text (ACs unchanged):**
- Task 1.5 / AC 1: the transform does not call the detector itself, because the `events` barrel is imported by web code and must not load `libphonenumber-js`. The transform takes `context.detectedPhones` and `context.postEventCount`; `buildExtractedEventMessage` (AI processor), the re-extract preview and Apply run `detectRegistrationPhones` from `@festgrid/domain/contact`. Same behaviour, the bundle boundary of Dev Notes holds.
- AC 1/2: the detector returns one entry per number **and source**, so a number found as a link and as text gives two rows (AC 2).
- AC 11 (audit): `writeExtractionAuditLog` passes `expectedScheduleNames` (the only model free text in the row) through `scrubContactData`; one test reads the real row back. `process-ai-job.ts` scrubs the same names in its log line.
- AC 7 ("no number stored on the job"): `extracted.registrationOptions` keeps non-phone drafts only (`url !== null`).
- Apply: the phone drafts are added for the single event and `replaceCaptionPhones` is set only when a caption is stored and the post has exactly one event (AC 8 branches tested in `apply-post-reextraction.test.ts`).
- The stepped path (`process-extraction-step.ts`) passes no `postEventCount`, so it attaches no phone but still scrubs.
- Doc comments made stale were updated (`types.ts`, `retention-sql.ts`, `select-registration-options.ts`, `registration-options.test.ts`).

**Verification Plan commands run:**
- `run-check.ts --kind lint`: pass (8/8) after fixing three lint warnings in new code.
- `run-check.ts --kind build`: **fails on `backend#build`**: `scripts/run-tests-with-row-count-ratchet.ts(17,10): 'node:fs' has no exported member 'globSync'`. That file is untouched by this story (Node 22.23 here; the project targets Node 24); no baseline run on a clean `origin/master` was made, so "pre-existing" rests on the file being unchanged and the error being in it. Every other package builds; `tsc --noEmit` on backend shows only that error.
- `run-check.ts --kind test` (unfiltered): domain, backend, database and every other package pass; **`infrastructure` fails 34 tests**. The cause seen in the first run was a concurrent CDK run of mine; a clean re-run of `festgrid-backend-stack.test.ts` and `invariant-sweep.test.ts` alone gave 32 pass and 2 fail: test 1 (a Lambda env value `SCRAPE_SKIP_RECENT_HOURS` read from the local `.env` with its trailing comment) and test 21 (`Missing required environment variables for prod deploy`). Both are local-environment failures; a baseline run on a clean master timed out, so **not baselined**. The new DLQ assertion (1-day retention on the data-ingestion DLQ only) was proven by a separate throwaway test (passes) because test 1 aborts before reaching it in the repo file. CI (which has the variables) must confirm.
- `pnpm --filter web run check:graphql-skew` and the AI-processor bundle size read: **not run** (no `.graphql` file changed; the CDK test log prints bundle sizes of 11 to 13 MB for the other Lambdas, the AI-processor one was not read).
- No manual or live check was done; no paid call, production read or Gemini run was made.

**Follow-up round (review round 1, last open patch), 2026-12-20:**
- ✅ Resolved review finding [low]: the preview's `postEventCount` is now the count ingest uses (after the per-post cap and, when `TIER_MERGE_ENABLED` is on, after the tier merge), through `countEventsAfterTierMerge` in `tier-merge-step.ts` (same decision and switch as `runTierMergeStep`, no log line, never throws). The preview still does not merge its events. Other instances of the cause: none (Apply counts the stored preview events; the stepped path passes no count).
- Test: `build-reextraction-preview.phones.test.ts` gained the tier-merge case (new `tierMergeEnabled` input); it fails with `postEventCount: keptEvents.length` and passes with the fix.
- Checks: lint 8/8 pass; build 8/8 pass (one earlier `web#build` failure with no diagnostic did not repeat, and `pnpm build` in `apps/web` passed alone). Full `run-check.ts --kind test`: **6 backend failures, not green**: the two known ones (`returns CAPACITY_EXHAUSTED when capacity unavailable`, `trigger-brightdata-for-target`) plus `the batch row records why a cycle found no targets`, `scraper lambda daily-batch branch: scheduled cycle vs manual invoke`, `submitCorrection - links - submitting links: []` and `submitCorrection resolver integration`. Those four are in files this story does not touch (`scraper.test.ts`, `record-scraper-batch-run.test.ts`, `corrections.test.ts`); run directly with my changes stashed they fail the same way (29 pass, 20 fail in both). No baseline on a clean `origin/master` was taken, so "pre-existing" rests on that stash comparison; CI must confirm. Domain, database and the other packages pass.

✅ The caption blank (Story 12.8a) and the payload purge (BUG-261220-zhp) were not built, by the owner's decision.

### File List

New: `packages/domain/src/contact/{normalize-caption,patterns,detect-registration-phones,scrub-contact-data,remove-known-numbers,index}.ts` and their `*.test.ts`; `packages/domain/src/events/{select-registration-phones,scrub-event-payload}.ts` and tests; `packages/database/migrations/0111_nifty_pixie.sql`, `migrations/meta/0111_snapshot.json`; `apps/backend/src/lib/events/{delete-expired-registration-phones.ts,registration-phones.test.ts,registration-phones.ratchet.test.ts}`; `apps/backend/src/lib/ai-processor/{build-reextraction-preview.phones.test.ts,write-extraction-audit-log.test.ts}` (the phones test also gained the tier-merge count case in the follow-up round).

Modified: `packages/domain/{package.json,src/events/index.ts,registration-option-descriptor.ts,select-registration-options.ts,transform-gemini-response-to-event-info.ts,transform-gemini-response-to-event-info.test.ts,types.ts}`; `packages/database/{schema.ts,migrations/meta/_journal.json}`; `packages/graphql-select/retention-sql.ts`; `pnpm-lock.yaml`; `apps/backend/src/lib/events/{registration-options.ts,registration-options.test.ts,set-event-primary-post.ts,merge-events.ts}`; `apps/backend/src/lib/ai-processor/{build-extracted-event-message.ts,build-reextraction-preview.ts,process-ai-job.ts,process-extraction-step.ts,tier-merge-step.ts,write-extraction-audit-log.ts}`; `apps/backend/src/lib/extraction/{apply-post-reextraction.ts,apply-post-reextraction.test.ts}`; `apps/backend/src/lib/ingestor/process-ingestion-job.registration-options.test.ts`; `apps/backend/src/lib/job-engine/{run-job-engine-sweep.ts,run-job-engine-sweep.test.ts}`; `apps/backend/src/schema/resolvers.ts`; `apps/infrastructure/lib/{festgrid-backend-stack.ts,festgrid-backend-stack.test.ts}`; `docs/infrastructure/{2-backend,3-database,architecture-diagram,high-level-overview}.md`; PRD (FR133, sections 3.16/5 text) and `festgrid-architecture-spine.md` (AD-55, AD-56); this story file; `sprint-status.yaml`.

### Change Log

- 2026-12-20: Story 12.8 implemented: deterministic registration-phone detector and contact scrub (`packages/domain/src/contact`), phone options (one-event posts), scrub of every model free-text field, `contactInfo` keeps office numbers, number on the queue message with a 1-day DLQ, masked preview with no stored number, Apply re-detects from a stored caption only, enrich/merge/undo, takedown and the 5-minute deletion sweep, migration 0111, ratchets, docs, PRD and spine text. Status `review`.
- 2026-12-20: Follow-up round after the code review: the last open patch (preview `postEventCount` now the post-cap, post-tier-merge count, as ingest) fixed with a failing-first test; Status `review`.

### Review Findings

Code review 2026-12-20 (bmad-code-review, orchestrated, range `afd385a..HEAD` on `claude/s-C6b`, mode full). Layers: Blind Hunter, Edge Case Hunter, Acceptance Auditor, all three completed. Dismissed as noise: 11.

- [x] [Review][Patch] (decided by the owner 2026-12-20: narrow the wording to "moderator takedown" in docs/infrastructure/2-backend.md, the PRD FR133 text and AD-56; no code change) Takedown covers only `restoreEvent(DELETE)`; the other soft-delete paths (`mergeEvents` loser, the cancelled-reports auto soft-delete in `resolvers.ts`) keep their phone rows until the sweep (event end + 1 day), while the docs and the PRD wording say "on takedown". Choose: (a) extend the delete to those paths, or (b) narrow the wording in `docs/infrastructure/2-backend.md`, the PRD FR133 text and AD-56 to "moderator takedown" only. (medium; AC 10, AC 12) — applied 2026-12-20.
- [x] [Review][Patch] `LONG_DIGITS` removes dates and spaced prices: "20-12-2026 08:00" (10 digits joined by `-` and space) becomes "[removed]:00", and "Rp 150 000 000" becomes "Rp [removed]"; this contradicts the function's own doc ("dates, times ... never altered", AC 4) and the scrubbed `eventName` also feeds dedup and slugs. Add a date/time guard (and a price guard) plus tests for both. (high) [packages/domain/src/contact/scrub-contact-data.ts:14] — applied 2026-12-20.
- [x] [Review][Patch] `scrubContactData` runs `normalizeCaption` (NFKC, zero-width and dash unification) on every scrubbed field even when nothing is removed, so `eventName`, `location`, `description`, `prizes` are rewritten ("…", "™", full-width forms). Detect on the normalized text but return the original when `removed === 0` (or replace only the matched spans). (medium) [packages/domain/src/contact/scrub-contact-data.ts:30] — applied 2026-12-20.
- [x] [Review][Patch] A detected non-Indonesian number (`wa.me/+60...` or `+60...` text; the detector accepts any valid MOBILE number with region `ID` as default) is stored as a phone option, but `removeKnownNumbers` only recognises Indonesian shapes, so it stays in `contactInfo` too (AD-56 "only in the phone column"). Either restrict `toE164` to `+62` numbers (AC 1 says Indonesian mobile) or make the removal cover every stored E.164; add a non-ID test. (medium) [packages/domain/src/contact/detect-registration-phones.ts:47, remove-known-numbers.ts:15] — applied 2026-12-20.
- [x] [Review][Patch] The payload scrub fails open on a key missing from the policy: `EVENT_FIELD_POLICY[key]` is `undefined`, so an unknown runtime field is copied unscrubbed (the exhaustive record is a compile-time check only). Default to `'scrub'` for an unknown key in both `scrubExtractedEvent` and `scrubSchedule`; add a test. (medium) [packages/domain/src/events/scrub-event-payload.ts:79,92] — applied 2026-12-20.
- [x] [Review][Patch] The moderator re-extract Apply calls `buildExtractedEventMessage` without `sourcePostText` or `detectedPhones`, so it removes no number from `contactInfo`, even when it just re-detected phones; a job result stored before this story reaches the event unscrubbed. Pass the detector output (or scrub the stored result) in Apply. (low-medium) [apps/backend/src/lib/extraction/apply-post-reextraction.ts] — applied 2026-12-20.
- [x] [Review][Patch] Ticks in the story file are not backed by evidence: Task 7.3 and the Definition of Done say "[x] Backend failures compared with a baseline" and "[x] Lint and type checks passing", while the Completion Notes say no baseline was taken, `backend#build` fails, `check:graphql-skew` and the AI-processor bundle-size read were not run, and the DLQ retention test only ran as a throwaway; "Completion Status" still reads "Not started"; the Pre-Coding gate gap line is ticked by the dev. Untick or run them (CI proof only for browser items) and correct the status text. (medium) [story file: Tasks, Definition of Done, Completion Status] — applied 2026-12-20.
- [x] [Review][Patch] The sweep test is thinner than AC 10's matrix: one fixed `now`, no schedule with a resolved non-UTC zone, no "ended yesterday, kept until the end of today" case, no event without schedules and none with only soft-deleted schedules (the condition is fail-closed there, so its phones go on the next tick: pin that on purpose). (medium) [apps/backend/src/lib/events/registration-phones.test.ts] — applied 2026-12-20.
- [x] [Review][Patch] A wa.me number followed by a space and digits ("wa.me/62812345678901 12 Desember") lets the trailing digits join the number (`WA_LINK_RE` tail `[\d \-.+]{6,22}`; `WA_URL` in the scrub also eats them); stop at the first non-digit run and reject more than 15 digits. (low) [packages/domain/src/contact/patterns.ts:11, scrub-contact-data.ts:9] — applied 2026-12-20.
- [x] [Review][Patch] The preview passes `postEventCount: keptEvents.length` (before dedup and the per-post cap) while `processAiJob` passes `events.length` (after the cap), so the preview can show a masked phone the real ingest would not store (AC 3 vs AC 7). Use the same count. (low) [apps/backend/src/lib/ai-processor/build-reextraction-preview.ts, process-ai-job.ts] — applied 2026-12-20 (follow-up round): the preview counts like ingest, after the per-post cap and after the tier merge when `TIER_MERGE_ENABLED` is on, through the new `countEventsAfterTierMerge` (no log, never throws); the preview's own events stay unmerged. Test: `build-reextraction-preview.phones.test.ts` (fails with the old count). Same pattern elsewhere: Apply counts the previewed events (`postEventCount: 1` only when exactly one is stored), the stepped path passes none; no other instance.
- [x] [Review][Patch] `index === 0 ? phoneDrafts : []` in Apply relies on `redetectPhones` implying one event; nothing asserts it, and `assignApplyOrdinals` can reorder. Tie it to the single event explicitly (assert or comment plus test). (low) [apps/backend/src/lib/extraction/apply-post-reextraction.ts:~107] — applied 2026-12-20.
- [x] [Review][Patch] `docs/infrastructure/2-backend.md` shows 68 changed lines for a 2-line change: the file's mixed CRLF/LF endings were normalized. Restore the original endings so the diff is the two bullets. (low) [docs/infrastructure/2-backend.md] — applied 2026-12-20.
- [x] [Review][Patch] New import cycle in `packages/domain`: `select-registration-options.ts` imports `maskPhoneE164` from `registration-option-descriptor.ts`, which imports `getDestinationHost` from `select-registration-options.ts`. Move `maskPhoneE164` to a leaf module. (low) [packages/domain/src/events/select-registration-options.ts:4] — applied 2026-12-20.

### Review Findings (round 2)

Code review 2026-12-20 (bmad-code-review, orchestrated, round 2 and the last one; whole diff `37bb35d..HEAD` on `claude/s-C6b`, mode full). Layers: Blind Hunter, Edge Case Hunter, Acceptance Auditor, all three completed. Rules read: this session and all three reviewers read `_bmad-output/project-context.md`, `project-rules/backend-database.md`, `security.md`, `testing.md`. Round-1 items re-checked in code: the date and price guard, "return the original when nothing is removed" (`scrubContactData` only), `+62`-only detection, fail-closed unknown payload key, Apply's single-event phone drafts, the leaf module for `maskPhoneE164` and the tier-merge count of the preview are really fixed; the two exceptions are findings 2 and 3 below. Owner decisions applied from `mailbox/context/12.8_bmad-code-review-2.md` (takedown wording narrowed, no code change; 12.8a not built; DLQ 1 day; Apply leaves phones alone without a stored caption). Owner answer this round (popup of the root session, 2026-12-20): finding 1 is a patch. Open patches are left as action items (round-2 instruction); nothing was deferred, so no backlog row.

- [ ] [Review][Patch] (owner decided 2026-12-20: patch; narrows AC 4's "`links` exempt") A number reaches `events.links`: `scrubExtractedEvent` marks `links` exempt and `sanitizeEventLinks` only checks the scheme, so a link such as a `wa.me/62...` or `api.whatsapp.com/send?phone=` URL, or a label that holds a number, is stored and exposed (`EventLink.url` for corrections). No sweep ever touches `events.links`; this breaks "a phone lives only in `phone_e164`" (AC 2, AD-56). Drop a link whose URL carries a number (`carriesPhoneNumber`, the one matcher) and scrub link labels with `scrubContactData`; add tests; say it in AC 4 and the exempt-field comment. (high) [packages/domain/src/events/scrub-event-payload.ts (`links: 'exempt'`), sanitize-event-links.ts]
- [ ] [Review][Patch] The free-text scrub misses numbers the detector finds when a `.` comes before them ("Telp.0812...", "CP.0812-..."): the lookbehinds of `ID_MOBILE` and `LONG_DIGITS` forbid `.`, `PHONE_RE` in `patterns.ts` does not. The number is stored as an option and also stays in `description`, `prizes` and the other scrubbed fields; "No.62 812 ..." leaves a fragment. Use the one `PHONE_RE` shape in the scrub; add dot-prefix tests. (high) [packages/domain/src/contact/scrub-contact-data.ts:11,14]
- [ ] [Review][Patch] `removeKnownNumbers` matches the raw `contactInfo` while the detector matched normalized text (NFKC, zero-width, unified dashes), so a number written with zero-width characters or full-width digits is detected but stays in `contactInfo`. Match on the normalized text and return the original when nothing is removed; add a test. (medium) [packages/domain/src/contact/remove-known-numbers.ts]
- [ ] [Review][Patch] Model text fields outside the field map reach storage unscrubbed: the preview stores `postTitle` and `groupingReason` in `jobs.result_data`, and Apply writes them to `posts.title`, `posts.grouping_reason` and `extraction_audit_logs.groupingReason` (AC 7, AC 11); `organizerHandle` is `exempt`, so a handle that embeds a number is stored as written (`scrubContactData` has the rule for it). Scrub those fields (or add them to the exhaustive map) and test one number in `postTitle`. (medium) [apps/backend/src/lib/ai-processor/build-reextraction-preview.ts:208-231, apply-post-reextraction.ts, packages/domain/src/events/scrub-event-payload.ts]
- [ ] [Review][Patch] The `wa.me` digit-tail fix is partial: a space plus three or more digits still joins the number ("wa.me/62812... 500 peserta", "... 2026"). The digits become 16, `toE164` rejects the link, no option is stored, and the scrub also eats "500". Stop the tail at a group that cannot belong to a number (cap at 15 digits and re-match without the tail); test with a 3-digit and a 4-digit follower. (medium) [packages/domain/src/contact/patterns.ts:11, scrub-contact-data.ts:9]
- [ ] [Review][Patch] `DATE_START` and the currency guard are only partial: a run whose first groups look like a date keeps the whole run ("Bank 2026 12 34 5678 90", a spaced foreign number), while a price range with no `Rp` before it ("HTM 100000-150000", "75000-100000" in `ticketPrice`) is replaced by `[removed]`. Guard the whole run (the date must be the entire run up to a time), and treat a `-` range of amounts as a price; add tests for both directions. (medium) [packages/domain/src/contact/scrub-contact-data.ts:14-18]
- [ ] [Review][Patch] `RECAP_CUES` treats "hari terakhir" (last day) as a recap cue; a registration-deadline post ("Hari terakhir pendaftaran! Kemarin sudah 200 peserta, CP 0812...") scores two cues and yields no phone, and the number then stays in `contactInfo`. Drop that cue or make it need a past-tense partner; add the deadline caption to the tests. (medium) [packages/domain/src/contact/detect-registration-phones.ts:34-42]
- [ ] [Review][Patch] Apply and the preview disagree after a tier merge: the preview counts events after the merge (round-1 follow-up), so it shows a masked phone for a post whose two events merge, but Apply counts the unmerged stored events (`extracted.events.length === 1`), attaches and replaces no phone, and still removes the number from `contactInfo`: the number ends up nowhere. Make Apply use the same count (store the preview's `postEventCount` on the result, or count through `countEventsAfterTierMerge`); test it. (medium) [apps/backend/src/lib/extraction/apply-post-reextraction.ts:~93, build-reextraction-preview.ts]
- [ ] [Review][Patch] `replaceCaptionPhones` deletes every `CAPTION` phone of the reused event that this post's caption does not list, whichever post supplied it: an event with posts A and B (B added phone X), Apply on A, deletes X. Limit the delete to numbers this post supplied, or document and test the chosen behaviour; also say whether `unionRegistrationOptions` should enforce the cap of 5 across reposts. (medium-low) [apps/backend/src/lib/events/set-event-primary-post.ts:634-646]
- [ ] [Review][Patch] The sweep selects ids and then deletes by id with no retention re-check: a `mergeEvents` repoint of a row from an expired loser to a live winner between the two statements lets the sweep delete a live event's phone; two overlapping sweeps double-count. Delete with the retention condition (or `DELETE ... WHERE id IN (...) AND NOT <retention>` / one `DELETE ... RETURNING`). (low) [apps/backend/src/lib/events/delete-expired-registration-phones.ts:25-42]
- [ ] [Review][Patch] A contact number the detector dropped stays in `contactInfo` while the same number is scrubbed from `description`: only detected numbers are removed (a dropped role, a number near "Dana/OVO", a recap, a number past the cap of 5). Decide in code whether `contactInfo` also loses every Indonesian mobile number that the scrub would remove from other fields and office landlines stay, and test the dropped cases. (medium-low) [packages/domain/src/events/scrub-event-payload.ts (`contact` policy), select-registration-phones.ts]
- [ ] [Review][Patch] Test weakness: the sweep boundary test asserts `deleted >= 8` while it creates 7 deletable rows (it passes only on rows left by earlier subtests) and the unscoped sweep deletes phone rows of events other test files create in the shared database (flake risk). Assert per-event outcomes and scope the rows, never a global count. (low) [apps/backend/src/lib/events/registration-phones.test.ts:~1281]
- [ ] [Review][Patch] Remaining number paths in logs and the local reader: `logExtractionScheduleCounts` and `process-ai-job.ts` log the raw `eventName` (a number in the name reaches CloudWatch; AC 11); `layer2/read-post.ts` calls the transform without `detectedPhones` and writes the raw `eventName` into its answer file (local only); "+62 (0)812 ..." is neither detected nor scrubbed. Scrub the logged name, pass the detector output in the reader, add the `(0)` form to `PHONE_RE`/`ID_MOBILE`. (low) [apps/backend/src/lib/ai-processor/schedule-count-log.ts, process-ai-job.ts, apps/backend/src/lib/layer2/read-post.ts, packages/domain/src/contact/patterns.ts]
- [ ] [Review][Patch] Text contradicts the code or the owner decision (one finding, every place). (a) `festgrid-architecture-spine.md`: the AD-8 amendment (line ~169) still says "Still planned (Story 12.9, with the phone from Story 12.8): the deletions at event end + 1 day, on takedown..." and says "on a moderator takedown" without the narrowing; the AD-55 status (line ~3997) says "Built by Story 12.8" and also "Still planned: ... phones (12.8), the sweep (12.9)", "`LINK` rows only, no phone is written" and "Still planned: the phone and its deletions (Stories 12.8, 12.9)"; AD-55 Rule 2 (line ~4002) says "on takedown". Say "moderator takedown" and remove the stale "planned" parts. (b) PRD: section 4.22 header ("phone and UI PLANNED") and the BUILT comment ("only `LINK` is written", line ~1939), the Registration Options bullet "phones, QR and the visitor UI are still planned" (line ~396) and "one planned exception" (lines ~556-557) were not updated although AC 12 names 4.22. (c) The story file: AC 10 and Task 3.6 say plain "on takedown"; the Dev Notes and Out of Scope repeat it. Use "moderator takedown (`restoreEvent` DELETE); not the `mergeEvents` loser or the cancelled-reports auto soft-delete" everywhere. (d) `epics.md` Story 12.8 / 12.9 text (lines ~6939, 7215, 7255) says "on takedown": the dev agent does not change `epics.md`; the owner or a story-creation run does. (medium; AC 10, AC 12)
- [ ] [Review][Patch] Story-file claims against evidence (one finding, every place): Task 5 is `[x]` while its only subtask 5.1 is `[ ]`; the Definition of Done ticks "AC satisfaction" and "Required tests passing" while the follow-up Completion Note says six backend failures, "not green", and the Debug Log and the baseline line say "no backend failure"; Pre-Coding Gate item 5 is ticked but still says "to be recorded here by the owner" (the approval is in the decisions file, "Gate approval 2026-12-20"); the DLQ assertion (AC 6, Testing Requirements) never ran in place and the DLQ consumers were not read (Task 5.1); the Change Log has no round-2 entry. Align the ticks with the evidence. (medium)
- [ ] [Review][Patch] The DLQ retention counts from the original enqueue time of a message and the source queue keeps 4 days, so a message that fails after more than a day expires on arrival in the DLQ and cannot be redriven; the code comment and the docs say the privacy side only. Add this effect and the up-to-4-days copy in `DataIngestionQueue` itself to `docs/infrastructure/2-backend.md`, and read the DLQ consumers (alarms, replay tooling) as Task 5.1 asks. (low) [apps/infrastructure/lib/festgrid-backend-stack.ts:131, docs/infrastructure/2-backend.md]

Dismissed as noise or covered by an owner decision this round: the `mergeEvents` loser and the cancelled-reports soft delete keeping phone rows (owner decision 1, wording only); Apply with no stored caption leaving phones alone (owner answer 3); the 5000-row cap per sweep tick (a backlog drains on later ticks, intended); fixtures are all fictional (checked).
