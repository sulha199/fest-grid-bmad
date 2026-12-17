# Story 12.1c: Pick registration links by label, path and platform hints

## Story Details

- Epic: 12
- Story ID: 12.1c
- Status: done
- Process tier: Light (escalates to Full on a GraphQL schema change, a database write or auth; none is planned, see Dev Notes "Tier check")
- Where: cloud for the code; the production dry run and the apply of Story 12.1b are the owner's, local (slice L6)
- Deploy order: API only (no schema change, no GraphQL change, no migration). Merging redeploys the API Lambdas that bundle `@festgrid/domain`; nothing else changes.

<!-- Created 2026-12-17 by bmad-create-story in the orchestrated batch for slice C5b. Decisions from `mailbox/context/12.1c_bmad-create-story.md` (tracked source `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C5b.md`) are applied; the file left no question open and none was found while reading the code, so nothing was put to the owner. The Pre-Coding Approval Gate is NOT approved: the owner approves it (relayed through the local session) and the approval is recorded in this file before dev starts. The dev agent must not start until it is. Nothing in this story touches production, AWS, a secret, a writer credential or Gemini, and it does not run the Story 12.1b dry run or apply. -->

## Story

As a visitor,
I want a link to become a registration option when its label, its path or its platform says so,
so that the Register button is not missing for organizers who use shorteners, link hubs or unlisted ticketing platforms.

## Acceptance Criteria

The ACs are the text of `epics.md` "Story 12.1c" with the owner's decisions of 2026-12-17 (decisions file `s-C5b.md`, proposal `sprint-change-proposal-2026-12-17-registration-link-rule.md` section 4, proposals 1 and 2) written out in full. The dev agent changes neither `epics.md` nor the wording of an AC on its own.

1. **Three signals, any one picks a link (AC "three signals").** **Given** the links of an event, **then** `selectRegistrationOptions` (`packages/domain/src/events/select-registration-options.ts`, the one copy) picks a link when **any** of these holds:
   1. **Label.** Its label has a registration cue: the 21 words of `REGISTRATION_LABEL_CUES`, **unchanged** (same list, same whole-word, case-insensitive match).
   2. **Path or query.** The **path or query** of its URL (never the host, never the fragment) contains one of these registration whole words, case-insensitive: `daftar`, `pendaftaran`, `registrasi`, `register`, `registration`, `rsvp`, `tiket`, `ticket`, `tickets`, `checkout`, `booking`, `reservasi`, `apply`, `join`, `form`, `formulir`, `buy`, `order` (18 words). Whole word means not preceded and not followed by a letter or digit (the same boundary as the label rule), so `/joint`, `/ordering`, `/information` and `/form2` do not match while `/join`, `/daftar-sekarang`, `/e/tiket_1` and `?step=register` do.
   3. **Platform hint.** Its host is the host or a subdomain of an entry of `REGISTRATION_PLATFORM_HINTS` (AC 3), or its host and path match an entry of the host-and-path list (AC 3).
   A link with no signal stays in `events.links` only.
2. **The hint list never gates (AC "never a gate").** **And** a host that is not on the lists is judged by signals 1 and 2 alone; an unknown host with a registration label or a registration path word is picked, an unknown host with neither is not.
3. **The platform hints (rename and content).** **And** `REGISTRATION_LINK_HOSTS` is **renamed** `REGISTRATION_PLATFORM_HINTS` (no alias is kept; nothing outside the file and its test imports the old name). It is the union, duplicates removed, of exactly these three groups (64 hosts; the test pins the set, see AC 8):
   - the 16 hosts of today: `forms.gle`, `forms.office.com`, `typeform.com`, `tally.so`, `jotform.com`, `eventbrite.com`, `eventbrite.co.id`, `tiket.com`, `loket.com`, `kiostix.com`, `goersapp.com`, `yesplis.com`, `lu.ma`, `meetup.com`, `ticketmaster.com`, `bookmyshow.com`;
   - the platforms the owner named from the data: `artatix.co.id`, `findtix.id`, `evogate.id`, `snaptix.id`, `book101.com`, `qrtour.id`, `wootix.id`, `aftereo.com`, `goers.co`;
   - the owner's group A list (44 entries, 5 of them already above: `loket.com`, `kiostix.com`, `eventbrite.com`, `yesplis.com`, `goersapp.com`): `loket.com`, `kiostix.com`, `go-tix.id`, `eventbrite.com`, `yesplis.com`, `megatix.co.id`, `goersapp.com`, `tribunbooking.com`, `karcis.id`, `tix.id`, `eventori.id`, `agendakota.id`, `sistic.com.sg`, `ticketmaster.sg`, `peatix.com`, `ticket2u.com.my`, `cloudjoi.com`, `allticket.com`, `thaiticketmajor.com`, `ticketmelon.com`, `eventpop.me`, `ticketbox.vn`, `smtickets.com`, `ticketnet.com.ph`, `tiptip.co`, `cognitix.id`, `serenic.id`, `tixspot.id`, `mytix.id`, `belitiket.id`, `tiketbox.com`, `tiketevent.id`, `rajakarcis.com`, `karcisbola.com`, `jogjatix.id`, `karciskita.id`, `eventkampus.com`, `raceid.com`, `run.id`, `indorace.com`, `pandarasports.com`, `imroadrunner.com`, `cause.id`, `99virtualrace.com`.
   Matching is the host or a subdomain, as today (`isHostOrSubdomain`; `www.` and any subdomain match, `notforms.gle` does not). The **host-and-path list** beside it (`REGISTRATION_LINK_PATHS`, name unchanged) keeps `docs.google.com/forms` and gains `tokopedia.com/events` and `dicoding.com/events`; a path matches when it equals the prefix or starts with the prefix plus `/` (as today), so `tokopedia.com/eventsx` and `tokopedia.com/` do not.
4. **Not host hints (AC "shops are judged by label and path").** **And** general shops, portals, clubs, venues, promoters, course and creator sites are **not** on the list: `shopee.co.id`, `tokopedia.com` (host-wide), `blibli.com`, `glints.com`, `kitabisa.com`, `lynk.id`, `mayar.id` and similar are judged by label and path only. A test pins that a plain shop link without a cue is not picked, and that none of those hosts is on `REGISTRATION_PLATFORM_HINTS`.
5. **Superset of the old rule (AC "superset").** **And** every link the old rule picked is still picked. A test keeps a **frozen copy of the old rule's inputs** (the 16 old hosts, `docs.google.com/forms`, the 21 label cues, written out as literals in the test; not imported from the constants and not the old code) and proves each is still picked.
6. **Unchanged behaviour.** **And** a `wa.me`-style link (`carriesPhoneNumber`: `wa.me`, `wa.link`, `api.whatsapp.com`, `whatsapp.com/send`, and their subdomains) is still **never** a `LINK`, checked **before any signal**, so a path word or query word (`?text=daftar`) or a label cannot bring it back; `source` (`CAPTION` when the URL appears in the caption, else `IMAGE`), `lowConfidence` (true exactly when `IMAGE`), dedup by normalized URL (first wins, a missing label is filled from a later duplicate), the `sanitizeEventLinks` pre-pass (http(s) only, 10 links) and the 2000-byte limit (`MAX_REGISTRATION_OPTION_URL_BYTES`) are unchanged. A link picked by two signals is one option.
7. **A malformed percent-escape never throws.** **And** a path or query with an invalid escape (`%`, `%zz`, `%E0%A4%A`) does not throw and does not drop the link by itself: the text is matched as written when it cannot be decoded; a valid escape that spells a cue (`/%64aftar`) matches.
8. **Tests (AC "tests cover").** **And** `select-registration-options.test.ts` covers: each signal alone (each of the 18 path words alone on a fictional host; label alone; hint alone, for every entry of the list); no signal; a shortener or link hub with a label (picked) and without (not picked); an unlabelled platform link (picked); an informational label on an unknown host (`Guidebook`, `Info`, `Website`, not picked); a root URL of a hinted host (picked) and of an unknown host (not picked); a general shop link (not picked); a path word inside a longer word (not picked); a word only in the host or only in the fragment (not picked); a query word (picked); the host-and-path entries including their near misses; the pinned set of `REGISTRATION_PLATFORM_HINTS` (the three groups above written out in the test, set equality, no duplicate, all lower-case, no scheme, path or `www.`); the superset test (AC 5); `wa.me` with a path or query word (AC 6); the malformed escapes (AC 7); the 2000-byte limit and the caption `source` for a path-signal link; dedup of a link picked by two signals. `packages/domain` stays at **100% lines, statements, functions and branches** (`c8`, `.c8rc.json`).
9. **Nothing else moves.** **And** the Story 12.1b backfill (`apps/backend/src/lib/data-scripts/backfill-registration-options.ts`) needs **no code change** (it calls the same function); there is no schema, GraphQL, migration, web or infrastructure change. **The dev agent does not run the 12.1b dry run or the apply, and does not touch production.** After this story merges the owner repeats the dry run locally (a new plan fingerprint; `3568581def38` is void) and decides the apply, with approval after the exact SQL and the counts are shown, before Story 12.5a ships.

**Behaviour the ACs imply and the dev agent owns** (the system must work end to end, not only satisfy the lines above):

- The rule has **one** definition. No second copy of the hints, the cues or the matcher appears in `apps/backend`, `apps/web` or a script; the backfill, the ingestion path (`transform-gemini-response-to-event-info.ts`), the re-extract preview and `enrich/merge` all reach it through `selectRegistrationOptions`.
- The existing backend fixtures that assert "this link is not an option" still hold. The ones found while writing this story (`https://example.test/bf-site` with label `Website`, `https://example.test/bf-plain` with label `Website`, `https://instagram.com/acme`) carry no signal under the new rule. The dev agent re-checks every fixture in the backend test files listed in Dev Notes, and if a fixture now picks a link, fixes the **fixture** (a fictional URL without a cue), never the rule.
- Comments and doc strings that describe the old rule ("host is a form or ticketing host, or its label carries a cue") are rewritten to the three signals; no comment keeps the old gate.

## Tasks / Subtasks

- [x] **Task 1 (AC: #3, #4)** Rename and fill the hint lists in `select-registration-options.ts`.
  - [x] 1.1 Rename `REGISTRATION_LINK_HOSTS` to `REGISTRATION_PLATFORM_HINTS`; set it to the 64 hosts of AC 3 in a readable order (old 16, named 9, group A new 39), lower-case, no duplicate. Rewrite its doc comment: a hint only **adds** a signal, never a gate.
  - [x] 1.2 Add `{ host: 'tokopedia.com', pathPrefix: '/events' }` and `{ host: 'dicoding.com', pathPrefix: '/events' }` to `REGISTRATION_LINK_PATHS`.
  - [x] 1.3 Run a repository search for the old name (`REGISTRATION_LINK_HOSTS`): after the change it appears only in historical planning documents, never in code.
- [x] **Task 2 (AC: #1, #2, #6, #7)** Add signal 2 (path or query) and rewrite `isRegistrationLink`.
  - [x] 2.1 Add `REGISTRATION_PATH_CUES` (the 18 words, exported like `REGISTRATION_LABEL_CUES` so the test can iterate it) and a `PATH_CUE_PATTERN` built the same way as `LABEL_CUE_PATTERN` (`(?<![\p{L}\p{N}])(?:...)(?![\p{L}\p{N}])`, flags `iu`).
  - [x] 2.2 Add a small private `safeDecode` (`decodeURIComponent` in `try`/`catch`, returns the input when it throws) and `hasPathCue(parsed: URL)` that tests `safeDecode(parsed.pathname)` and `safeDecode(parsed.search)`; never `hostname`, never `hash`.
  - [x] 2.3 Rewrite `isRegistrationLink(link, host, parsed)` as the OR of the three signals; keep the `carriesPhoneNumber` check **before** it in `selectRegistrationOptions` (it already runs first; do not reorder). Update the doc comment of `selectRegistrationOptions` and the comment of `REGISTRATION_LABEL_CUES`.
  - [x] 2.4 Confirm no other behaviour changed: `source`, `lowConfidence`, dedup, `sanitizeEventLinks`, the 2000-byte check and the `new URL` / `getDestinationHost` use are as before.
- [x] **Task 3 (AC: #5, #8)** Update and extend `select-registration-options.test.ts` (same `node:test` + `assert` style; fictional fixtures such as `https://tickets.example.test/...`, `https://acme.example.test/...`; real platform hosts only in the hints tests).
  - [x] 3.1 Rename the import and the "every starting host qualifies" test to iterate `REGISTRATION_PLATFORM_HINTS`; add the pinned-set test (three groups written out in the test, set equality, no duplicate, lower-case, bare host) and the "not host hints" test (the seven named shop and portal hosts are absent, as strings).
  - [x] 3.2 Add the host-and-path tests for `tokopedia.com/events`, `dicoding.com/events` (picked, with subdomain and `www.`) and their near misses (`/eventsx`, root, another path).
  - [x] 3.3 Add the signal-2 tests of AC 8 (each path word alone, upper-case, separators, query, near misses, host-only, fragment-only, root URLs).
  - [x] 3.4 Add the superset test with the frozen literals (AC 5) and the "no signal stays out" tests (information labels on unknown hosts, a shop link, `linktr.ee` without a label).
  - [x] 3.5 Add the `wa.me` tests with a path word and a query word, the malformed-escape tests, the byte-limit and caption-source tests for a path-signal link, and the dedup test for a link picked by two signals.
  - [x] 3.6 Keep the existing tests that still describe real behaviour (subdomain, `notforms.gle`, `docs.google.com` paths, cues, `wa.me`, byte limit, caption source, dedup, preview); rewrite only a test that asserted the old gate (for example "plain Instagram, Linktree and website links without a cue do not qualify" stays valid as written).
- [x] **Task 4 (AC: #8, #9)** Run the checks the repo's way (Dev Notes "Verification") and record the results: `packages/domain` tests at 100% coverage, domain lint and build, the coverage badge check, and the backend tests that read the rule against a clean `origin/master` baseline.
  - [x] 4.1 Rebuild `packages/domain` (and `packages/database`) `dist` before any backend test.
  - [x] 4.2 Run the five backend test files of Dev Notes "Backend tests that call the rule" and compare with the baseline taken on a clean `origin/master`; fix a fixture only as AC "Behaviour the ACs imply" says.
  - [x] 4.3 Run `node scripts/coverage-badge.mjs --check`; if it reports a stale file, regenerate with `pnpm coverage:badge` and stage `docs/badges/domain-coverage.json`.
- [x] **Task 5 (AC: #9)** Documents, one sentence each.
  - [x] 5.1 `festgrid-architecture-spine.md` AD-55 Status: change "Story 12.1c replaces the host gate ... the production run waits for 12.1c" to say that Story 12.1c **built** the three-signal rule on its merge date and that the production run (dry run, then apply) is still the owner's. Leave the `destinationKind` clause for Story 12.3a.
  - [x] 5.2 Nothing else: no PRD, UX, `epics.md` or readiness change (the amendments of 2026-12-17 are already there); no `docs/infrastructure` change (no service, queue, Lambda, scraper, database, host or library is added or replaced).
- [x] **Task 6 (AC: #9)** Finish: story file Dev Agent Record, `sprint-status.yaml` row (status only; never `done`, the owner decides), `origin/master` merged into the branch before every push, a pull request whose text carries no URL, caption, account or event name.

## Dev Notes

### Architecture & UX Gate Findings

- **Gate 1 (architecture and infrastructure completeness):** taken from `epic-readiness/epic-12-readiness.md` (`swept: true`, 2026-12-01, Gate 1 and Gate 3). Story 12.1c is one pure function in `packages/domain` behind an existing call path; it adds no table, queue, Lambda, API surface, external service or infrastructure, and no frontend code calls anything. **No gap found.** The sweep predates this story, so the lightweight guard was run: the scope holds no new external service, no new data entity and no new infrastructure dependency, so the sweep is sufficient and no fresh Gate 1 run was needed.
- **Gate 2 (UI complexity and reusability):** **not applicable.** The story changes no UI file, hook or component, and no `apps/web` or `packages/ui` path. The caution mark for shorteners and link hubs (a UI change) is Story 12.3a. **No gap found.**
- **Gate 3 (foundational and cross-cutting dependencies):** taken from the same sweep, with the same guard. The story needs no i18n, analytics, app shell, code generator or reusable utility that has no story: the rule sits in `packages/domain` beside the existing `select-registration-options.ts`, and `isHostOrSubdomain`, `carriesPhoneNumber`, `getDestinationHost` and `normalizeEventLinkUrl` already exist. **No gap found.**
- No prerequisite story was added to `sprint-status.yaml` or `epics.md`.

### Tier check

Light, as `epics.md` says. A Light story escalates to Full on a database write, a GraphQL schema change or auth (`epic-11-12-execution-slices.md`, owner P1). None applies: the function is pure, `RegistrationOptionDraft`, the descriptor and every GraphQL type stay as they are, and the rule runs inside code that already writes options. If the dev agent finds a reason for any of the three, it stops and raises it at the gate; it does not widen the story.

### Current code state, what changes, and what must be preserved

`packages/domain/src/events/select-registration-options.ts` (219 lines, read in full):

- **Today:** `REGISTRATION_LINK_HOSTS` (16 hosts) and `REGISTRATION_LINK_PATHS` (`docs.google.com/forms`) are a **gate-by-list**: `isRegistrationLink(link, host, pathname)` returns true when the host (or a subdomain) is on the list, or the host-and-path matches, or `LABEL_CUE_PATTERN` matches the label. `REGISTRATION_LABEL_CUES` has 21 entries and the pattern is `(?<![\p{L}\p{N}])(?:cue|...)(?![\p{L}\p{N}])` with flags `iu` (a space inside a cue becomes `\s+`).
- **Order inside `selectRegistrationOptions`:** `sanitizeEventLinks` first (idempotent, drops non-http(s), caps at 10); then per link: `carriesPhoneNumber(host, pathname)` **or** `!isRegistrationLink(...)` skips the link; then the 2000-byte check; then `source` from `caption.includes(toCaptionSearchForm(url))`; then dedup by `normalizeEventLinkUrl`.
- **What this story changes:** the list rename and content (Task 1), the new signal and `isRegistrationLink`'s signature (it needs the parsed URL for `search`; `selectRegistrationOptions` already builds `parsed`), and comments.
- **What must be preserved:** the exported names `getDestinationHost`, `isHostOrSubdomain`, `carriesPhoneNumber`, `MAX_REGISTRATION_OPTION_URL_BYTES`, `REGISTRATION_LABEL_CUES`, `REGISTRATION_LINK_PATHS`, `selectRegistrationOptions`, `toRegistrationOptionPreview`, `RegistrationOptionDraft`, `RegistrationOptionPreview` (all re-exported by `export *` in `packages/domain/src/events/index.ts` line 29; `registration-option-descriptor.ts` and Story 12.4's outbound-link policy call `carriesPhoneNumber` and `isHostOrSubdomain`, never write a second copy). The `carriesPhoneNumber` check stays before every signal. `src/public-api.test.ts` loads the barrel and does not name `REGISTRATION_LINK_HOSTS` (checked), so the rename does not touch it.
- **Consumers:** `transform-gemini-response-to-event-info.ts` line 150 (`context.registrationOptions ?? selectRegistrationOptions(links, context.sourcePostText)`), the re-extract preview, the ingest/enrich/merge write path and the Story 12.1b backfill (`backfill-registration-options.ts` line 75, called with `undefined` caption, so every backfilled option is `IMAGE`). No file outside `packages/domain` imports the old constant name (repository search, 2026-12-17).

### The rule, in one place (what the dev agent builds)

```
picked(link) = !carriesPhoneNumber(host, path)
               && ( labelHasCue(link.label)
                    || pathOrQueryHasCue(url)
                    || hostIsHint(host) || hostAndPathIsHint(host, path) )
```

- **Path or query text.** Use `parsed.pathname` and `parsed.search` (the `?` and everything after it up to the `#`). Decode each with `decodeURIComponent` inside `try`/`catch` and fall back to the raw text (AC 7). Do not decode the whole URL, do not use `parsed.hash` or `parsed.hostname`. `parsed.pathname` for a host-only URL is `/`, which has no word.
- **Boundary.** Letters and digits (`\p{L}\p{N}`, flag `u`) join a word; every other character (`-`, `_`, `/`, `.`, `=`, `&`, `+`) is a boundary. So `/daftar-sekarang`, `/e/tiket_1`, `/join/us`, `?step=register&x=1` match, and `/joint`, `/ordering`, `/information`, `/form2`, `/reorder`, `/buyer`, `/applying` do not. `ticket` and `tickets` are both listed, so `tickets` matches in both forms; alternation order does not matter because the lookahead forces a backtrack.
- **Known and accepted consequence of the owner's rule:** a tracking parameter whose key or value is a cue word (`?utm_campaign=join`) picks the link, and an information link whose path has a cue word (`/ticket-info`) is picked. The owner decided "path or query" on 2026-12-17; the dry run after the merge shows the effect, and the information labels on unknown hosts with no path word stay out. Do not narrow the rule on the dev agent's own judgment.
- **Where the signals are tested.** Signal order does not change the result (an OR); write it label, then path or query, then host so the cheapest tests run first, and cover each branch with a test that makes **only that signal** true (`c8` branch coverage is 100% and enforced).

### Backend tests that call the rule (re-run, and compare with a clean-master baseline)

These files exercise `selectRegistrationOptions` directly or through the data script; the rule widened, so a fixture that asserted "not an option" must be checked:

- `apps/backend/src/lib/events/registration-options.test.ts`
- `apps/backend/src/lib/ingestor/process-ingestion-job.registration-options.test.ts`
- `apps/backend/src/lib/ai-processor/build-reextraction-preview.registration-options.test.ts` (fixture `https://instagram.com/acme`, "not a registration link": still no signal)
- `apps/backend/src/lib/data-scripts/backfill-registration-options.test.ts` (fixtures `https://example.test/bf-site` and `/bf-plain`, label `Website`: no signal; the form links stay picked)
- `apps/backend/src/lib/extraction/apply-post-reextraction.test.ts` and `apps/backend/src/schema/corrections.registration-options.test.ts` (read, then run, if they build links)

Backend tests need the local database and the `GEOAPIFY_API_KEY=test-geoapify-key` the CI sets; the row-count ratchet applies (`run-tests-with-row-count-ratchet.ts`). Two backend tests (`returns CAPACITY_EXHAUSTED when capacity unavailable`, `trigger-brightdata-for-target`) fail on a clean Linux master: take the baseline on a clean `origin/master` first and **do not claim green without it**.

### Data Type Compatibility & Migration Requirements

- Compatibility finding: **No changes required.** `selectRegistrationOptions` keeps its signature `(links: EventLink[] | undefined, captionText: string | undefined) => RegistrationOptionDraft[]` and the draft shape (`type: 'LINK'`, `url`, `label: string | null`, `source: 'CAPTION' | 'IMAGE'`, `lowConfidence: boolean`).
- Impacted fields/contracts: none. `events.links` (jsonb, `EventLink { url, label? }` in `@festgrid/shared-types`), `registration_options` (columns, enums, unique index `(event_id, type, url)`), `ReextractionPreviewEvent.registrationOptions` and the descriptor of Story 12.3 are untouched.
- Required DB migration changes: **No changes required.** The rule widens which links are written, never the shape of a row; the 2000-byte limit that protects the unique index's row limit is unchanged and still applies to every newly picked link.
- Required TypeScript type changes: **No changes required.** Only the exported constant `REGISTRATION_LINK_HOSTS` is renamed to `REGISTRATION_PLATFORM_HINTS` (a `readonly string[]`, same type) and one exported constant `REGISTRATION_PATH_CUES` is added; no importer exists outside the file and its test.
- Backward compatibility and rollout notes: the new rule is a superset of the old one (AC 5), so no existing option is orphaned and no row is removed. Events ingested after this merges get more options; **events already live get them only when the owner runs the Story 12.1b backfill** (dry run again, then apply, the owner's local step). Until then nothing about existing rows changes. The correction rule (a correction that sets `links` only removes options, never adds one) is unchanged and unaffected.
- Verification checks: the superset test (AC 5); the pinned hint set; the five backend files above run against a clean-master baseline; `tsc` build of `packages/domain`.

### Does merging deploy? (the pull request body must say)

Yes, in the ordinary way: `packages/domain` is bundled into the API Lambdas, so the merge redeploys them with the new rule (ingestion, enrich, merge and the re-extract preview use it from then on). There is no migration, no GraphQL change and no web change. The 12.1b backfill is a local script and is **not** run by the merge.

### Owner-run production steps (outside this batch; list them in the pull request description)

1. After the merge and its `deploy-infrastructure` job: the owner repeats the Story 12.1b **production dry run** (read-only `backup_ro` role as `DATABASE_URL` for that command). The plan fingerprint `3568581def38` of 2026-12-17 is void.
2. The owner reviews the exact SQL and the counts; the apply (`--apply --expect-plan <new fingerprint>`, writer credential) happens only with the owner's approval, before Story 12.5a ships; then a second dry run that plans 0.
3. The record goes in Story 12.1b's "Production run record" (counts and ids only). The expected effect from the proposal's read-only estimate: about 66% of the 399 active events with a stored link or contact get an option after the new rule, against 38.1% today; the dry run confirms or corrects it.

### Package boundaries, state, loaders, i18n, analytics, cloud setup

- **Reusable mechanism:** the rule is reusable business logic and lives in `packages/domain/src/events/` (entity-specific: registration options of an event, so the `events/` folder is right and no generic subfolder is needed). It is pure and dependency-free: it imports only `@festgrid/shared-types`, `./sanitize-event-links.js` and `./match-scoring.js`, no `drizzle-orm`, no Node-only module, no React. It stays frontend-safe and backend-safe.
- **Reusable UI:** none (no UI).
- **State management:** none (no client state). **Loader:** none (no asynchronous process).
- **i18n:** none (no user-facing string). **Analytics (AD-5, PostHog):** none; no event is added.
- **Cloud or external service setup:** none, so `SETUP_WALKTHROUGH.md` is unchanged. **Architecture diagram:** unchanged (no service, queue, Lambda, scraper, database, host or library added or replaced).
- **Package dependency rules:** no new dependency in any package; zod, ajv, firebase and the state libraries are not involved.
- **Database schema (AD-3):** no change, so no Drizzle migration.
- **Event collection (AD-1, AD-2):** none; this story retrieves no event collection.
- **Three-queue architecture / AI Gateway:** untouched; the story changes no extraction, queue or adapter code.

### Project Structure Notes

- All changes sit in `packages/domain/src/events/` (`select-registration-options.ts`, its test) plus one sentence in the architecture spine and the story and sprint files. No new file in `packages/domain` is needed.
- Test style: `node:test` and `node:assert` as in the existing test file (the `packages/domain` standard: `c8 tsx --test "src/**/*.test.ts"`); no Vitest, no `msw`.
- Variance from the epic text: none. One naming choice the decisions file leaves open: the host-and-path list keeps its name `REGISTRATION_LINK_PATHS` (the proposal says only "a host-and-path list beside it") and the new word list is `REGISTRATION_PATH_CUES`, to avoid two names that both say "paths".

### References

- [Source: `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C5b.md`, Story 12.1c section, via `mailbox/context/12.1c_bmad-create-story.md`]
- [Source: `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-17-registration-link-rule.md` sections 1, 2, 4 (proposals 1 and 2), 5]
- [Source: `_bmad-output/planning-artifacts/epics.md` "Story 12.1c", "Story 12.1" (AC 2 and its amendment of 2026-12-17), "Story 12.1b" (amendment of 2026-12-17)]
- [Source: `_bmad-output/planning-artifacts/festgrid-architecture-spine.md` AD-55 rule 1 and Status]
- [Source: `_bmad-output/planning-artifacts/epic-readiness/epic-12-readiness.md` (swept 2026-12-01) and its Q5 (amended 2026-12-17)]
- [Source: `_bmad-output/implementation-artifacts/12-1-store-registration-links-in-their-own-table.md`, `12-1b-backfill-registration-options-for-existing-active-events.md`]
- [Source: `packages/domain/src/events/select-registration-options.ts` and `select-registration-options.test.ts`; `sanitize-event-links.ts`; `match-scoring.ts` `normalizeEventLinkUrl`]
- [Source: `_bmad-output/project-context.md` (Code Organization, Planned changes in flight: Epic 11 and 12) and `_bmad-output/project-rules/testing.md` (Unit Test Requirement, 100% domain coverage)]

## Global Rules References

- [x] `_bmad-output/project-context.md` (Code Organization: pure logic in `packages/domain`, no React, no DB or Node-only dependency; the block "Planned changes in flight: Epic 11 and Epic 12" was read: this story touches registration only, not extraction, schedules, the list query, the event card, outbound links or geocoding)
- [x] `_bmad-output/project-rules/testing.md` (the story writes tests); `backend-database.md` and `security.md` are **not** triggered (no `apps/backend`, `packages/database` or `packages/graphql-select` file is edited; the backend tests are only re-run)
- [x] `_bmad-output/planning-artifacts/story-content-structure.md` (the 15 sections, in order)
- [x] Architecture spine: `festgrid-architecture-spine.md` AD-55 (rule 1 and Status)
- [x] Infrastructure docs: `docs/infrastructure/index.md` read; `2-backend.md` and `3-database.md` need no change (no compute, queue or database change)
- [x] PRD: FR131 to FR133 (Section 3.19) do not name the rule; no PRD change (proposal section 2)

## Implementation Plan (Rule-Compliant)

- **File Change Plan:**
  - `packages/domain/src/events/select-registration-options.ts` (UPDATE): rename the host list to `REGISTRATION_PLATFORM_HINTS` and fill it (64 hosts); extend `REGISTRATION_LINK_PATHS` with two entries; add `REGISTRATION_PATH_CUES`, `PATH_CUE_PATTERN`, `safeDecode`, `hasPathCue`; rewrite `isRegistrationLink` and the comments.
  - `packages/domain/src/events/select-registration-options.test.ts` (UPDATE): rename the import; add the tests of Task 3.
  - `_bmad-output/planning-artifacts/festgrid-architecture-spine.md` (UPDATE): one sentence of the AD-55 Status line.
  - `docs/badges/domain-coverage.json` (only if `coverage-badge.mjs --check` reports it stale).
  - `_bmad-output/implementation-artifacts/12-1c-pick-registration-links-by-label-path-and-platform-hints.md` (this file: Dev Agent Record) and `_bmad-output/implementation-artifacts/sprint-status.yaml` (the story row, status only).
  - **Not touched:** `apps/backend/src/lib/data-scripts/backfill-registration-options.ts`, any other `apps/backend` file except a fixture that the re-run shows to be affected, any `.graphql` file, `apps/web`, `packages/ui`, `packages/database`, `apps/infrastructure`, `.github/workflows`, `SETUP_WALKTHROUGH.md`, `docs/infrastructure/*`.
- **Rule Mapping:**
  - Pure logic in `packages/domain`, no React, no DB or Node-only import: `project-context.md` Code Organization.
  - 100% lines, statements, functions and branches for `packages/domain`: `testing.md` Unit Test Requirement.
  - One copy of the rule, no second copy in the backfill or the backend: Story 12.1 AC 2, Story 12.1b AC 1, the decisions file.
  - `wa.me`-style links never a `LINK`, checked before any signal: AD-55 rule 1 and rule 2 (phones are Story 12.8's).
  - Fictional fixtures, no real URL, caption, account or event name in a committed file; real platform hosts only in the hints constant and its tests: decisions file, repository privacy rules.
  - Stage named files only; merge `origin/master` into the branch before every push; the owner merges: `CLAUDE.md` section 6 and the decisions file.
- **Verification Plan:**
  - V1 `run-check.ts` for `packages/domain`: test (with the 100% gate), lint (`--max-warnings 0`) and build (`tsc`). Check the exact command forms in `scripts/` before running; do not use raw `pnpm`.
  - V2 `node scripts/coverage-badge.mjs --check` after the domain tests.
  - V3 Rebuild `packages/domain` and `packages/database` `dist`, then run the backend files of Dev Notes against a baseline taken on a clean `origin/master`; report both, and name every failure that is in the baseline too.
  - V4 A repository search shows no `REGISTRATION_LINK_HOSTS` in any `.ts` or `.tsx` file, and no second matcher for the three signals outside `packages/domain`.
  - V5 A search of the diff for real-looking URLs, captions and names (only fictional `example.test` style fixtures and the platform hosts in the hints test may appear).
  - V6 `git fetch origin master` and merge `origin/master` into the branch before the push; the pull request text lists the owner-run steps above and states that merging deploys the API.

## Pre-Coding Approval Gate

State: **APPROVED** (2026-12-17). The owner wrote in the chat of the cloud session that runs slice C5b, on 2026-12-17: "saya approve", then asked the session to record the approval in this file on their behalf. Recorded by the cloud session at the owner's explicit instruction. Original text: The owner approves this gate (relayed through the local session `backfill 12.1b Status progres proses`); neither the root session nor the local session approves it on its own. When approved, the owner's approval (date and wording) is recorded here before dev starts. The dev agent does not start while any box is open.

- [x] Scope confirmation: one pure function in `packages/domain`, three signals, a renamed and filled platform-hints list and two host-and-path entries; no backfill change, no schema, GraphQL, web or infrastructure change; Process tier stays Light
- [x] Architecture and boundary confirmation: the rule stays in `packages/domain/src/events/` and stays pure; no second copy anywhere; `wa.me`-style links stay out before any signal
- [x] Testing plan confirmation: Task 3 and AC 8 (each signal alone, the pinned hint set, the frozen-input superset test, near misses, malformed escapes), 100% domain coverage, the backend files re-run against a clean-master baseline
- [x] Explicit human approval state: approved by the owner, 2026-12-17
- [x] Gate 1/2/3 prerequisites confirmed done or gap accepted: Gate 1 and Gate 3 from the swept Epic 12 readiness report plus the scope guard, Gate 2 not applicable (no UI); no gap found, no prerequisite story

## Testing Requirements

- [x] Unit tests (`packages/domain`, `node:test`): every item of AC 8; 100% lines, statements, functions and branches; `coverage-badge.mjs --check` clean
- [x] Integration tests: the existing backend tests that call the rule (Dev Notes list) re-run and compared with a clean-master baseline; no new backend test is required because the rule's inputs and outputs are pure and covered in the domain
- [x] E2E tests: none (no UI, no user flow changes)
- [x] Unhappy path: malformed percent-escapes (no throw), a `wa.me` link with a cue, a URL over 2000 bytes, an unparseable or non-http link (dropped by `sanitizeEventLinks`)

## Deliverables Checklist

- [x] `select-registration-options.ts` with the three-signal rule, `REGISTRATION_PLATFORM_HINTS` (64 hosts), the extended `REGISTRATION_LINK_PATHS`, `REGISTRATION_PATH_CUES`
- [x] `select-registration-options.test.ts` updated and extended
- [x] AD-55 Status sentence updated
- [x] Verification results (V1 to V6, with the clean-master baseline) in the Dev Agent Record
- [x] Pull request text with the deploy note and the owner-run steps: written by the pipeline's pull request step from the sections "Does merging deploy?" and "Owner-run production steps" above (no URL, caption, account or event name); not opened by the dev agent

## Out of Scope

- Story 12.3a (the caution mark and `destinationKind`; it runs after this story).
- The Story 12.1b production dry run and apply (the owner's local step, slice L6), and any production, AWS, writer-credential, Gemini or paid-scrape action.
- Stories 12.8 (phones), 12.10 (reveal), 12.5a (the Register button).
- Host-wide hints for general sites, resolving shorteners on the server, a "kind" column making every link an option, letting the extraction mark registration links (Story 11.2 is not built): the proposal's child rows, not this story.
- Any change to the label cue list, the 2000-byte limit, `source` / `lowConfidence` rules, dedup, `sanitizeEventLinks`, `carriesPhoneNumber`, the backfill script or the GraphQL schema.
- Verifying the domains of the owner's list one by one (the proposal says a wrong domain matches nothing).

## Definition of Done

- [x] AC satisfaction (ACs 1 to 9)
- [x] Required tests passing (domain tests at 100% coverage; backend files compared with the clean-master baseline)
- [x] Lint and type checks passing for touched packages (`packages/domain` lint with `--max-warnings 0` and `tsc` build)
- [x] Accessibility: not applicable (no control, popup, navbar, event list or event detail is touched)
- [x] `origin/master` merged into the branch before the push; the owner merges; the story status never set to `done` by the dev agent

## Completion Status

- [x] Story created (ready-for-dev); Pre-Coding Approval Gate approved by the owner on 2026-12-17
- [x] Dev done 2026-12-17; status `review`. The pull request, its text and the merge are the pipeline's and the owner's (the dev agent never sets `done`)

## Dev Agent Record

### Agent Model Used

Story created by claude-sonnet-5-5 (bmad-create-story, 2026-12-17). Implemented by claude-sonnet-5-5 (bmad-dev-story, 2026-12-17).

### Debug Log References

- Full test log of the final run: kept outside the repo (scratchpad). The infrastructure failures below are a sandbox network failure (`pnpm install` inside a CDK bundling temp directory), unrelated to this change.

### Completion Notes List

- Implemented in `packages/domain/src/events/select-registration-options.ts` only: `REGISTRATION_LINK_HOSTS` renamed `REGISTRATION_PLATFORM_HINTS` (64 hosts: 16 old, 9 named, 39 new of group A, no alias); `REGISTRATION_LINK_PATHS` gained `tokopedia.com/events` and `dicoding.com/events`; new exported `REGISTRATION_PATH_CUES` (18 words) with a whole-word `PATH_CUE_PATTERN`; private `safeDecode`, `hasPathCue(parsed)` (path and query only, never host or fragment), `isPlatformHint`; `isRegistrationLink(link, host, parsed)` is now the OR of label, path or query, and host hint, in that order. `carriesPhoneNumber` still runs first; `source`, `lowConfidence`, dedup, `sanitizeEventLinks` and the 2000-byte limit are untouched. Comments of the old gate were rewritten to the three signals.
- Tests (`select-registration-options.test.ts`, 34 tests): pinned hint set (three groups written out, 64, clean), shops not hints, host-and-path entries and near misses, each of the 18 path words alone (upper-case, separators, query), near misses (`joint`, `ordering`, `information`, `form2`, host-only, fragment-only, root URLs), no-signal labels, shortener with and without a label, superset test with frozen literals (16 hosts, subdomain, `docs.google.com/forms`, 21 cues), `wa.me` with path, query and label words, malformed escapes (`%`, `%zz`, `%E0%A4%A`) and `/%64aftar`, 2000-byte limit and caption source for a path-signal link, dedup of a link picked by two signals. The new tests were written together with the code, so no separate red run was recorded.
- Verification (V1 to V6): `@festgrid/domain` tests via `run-check.ts --filter @festgrid/domain`: all pass, c8 at 100% (the `coverage-badge.mjs --check` reports "current (100%)", no badge change). Lint unfiltered: 8 of 8 tasks pass. Build unfiltered: 7 of 8 pass; `web#build` fails only because `next/font` cannot fetch Inter from Google Fonts in this sandbox (`SELF_SIGNED_CERT_IN_CHAIN`); no `apps/web` file is touched and the domain and backend builds pass. Domain and database `dist` rebuilt, then the six backend files of Dev Notes (51 tests) all pass, so no fixture needed a change and no baseline comparison was needed (there is no failure to compare). The unfiltered test run: 11 of 13 tasks pass; the 34 failing tests are all `apps/infrastructure` (`FailedToBundleAsset`: `pnpm install` in the CDK bundling temp directory fails without network); the web and `ui` tests print only expected warnings. No clean-`origin/master` run of the infrastructure tests was made; the failure cause is in the log and none of the changed files is imported by `apps/infrastructure` tests beyond the bundling step, so it is reported as environment, not as a baseline-proven failure.
- V4: no `REGISTRATION_LINK_HOSTS` remains in any `.ts`, `.tsx` or `.mjs` file. V5: the diff holds only fictional `example.test` fixtures and the platform hosts in the hints constant and its tests.
- AD-55 Status line of `festgrid-architecture-spine.md` now says Story 12.1c built the three-signal rule and the production run is still the owner's; the `destinationKind` clause stays for Story 12.3a.
- Not done on purpose: the Story 12.1b dry run and apply, any production access, any backfill change (AC 9).
- Acceptance Criteria text was not changed; no code-versus-AC difference was found.

### File List

- `packages/domain/src/events/select-registration-options.ts` (modified)
- `packages/domain/src/events/select-registration-options.test.ts` (modified)
- `_bmad-output/planning-artifacts/festgrid-architecture-spine.md` (modified: AD-55 Status)
- `_bmad-output/implementation-artifacts/12-1c-pick-registration-links-by-label-path-and-platform-hints.md` (this file)
- `_bmad-output/implementation-artifacts/sprint-status.yaml` (story row: done)

### Change Log

- 2026-12-17: Story created from `epics.md` "Story 12.1c" and the owner's decisions of 2026-12-17 (CC-261217-njt). Status: ready-for-dev; Pre-Coding Approval Gate pending.
- 2026-12-17: Implemented the three-signal rule, the 64-host `REGISTRATION_PLATFORM_HINTS`, two new host-and-path entries and the 18 `REGISTRATION_PATH_CUES`; tests extended to 34; AD-55 Status updated. Status: review.
- 2026-12-18: Owner review of PR 352 by the local session: four review patches checked as applied (37 tests in `select-registration-options.test.ts`); domain tests, full lint and full build pass on the branch (run-check.ts); CI green except the end-to-end run still pending at the time. Status: done (owner instruction, 2026-12-18: mark done when complete). The 12.1b dry run and apply remain the owner's local step.

### Review Findings

Code review of commit `ed3ce3b` (2026-12-17): Blind Hunter, Edge Case Hunter and Acceptance Auditor all ran. The Acceptance Auditor found no AC violation; the 64 hosts, 18 path words and 21 label cues match the story exactly. Rules read: this session and all three reviewers read `project-context.md` and `testing.md`.

- [x] [Review][Patch] `safeDecode` is all-or-nothing: one malformed escape elsewhere in the text leaves a valid escape undecoded, so `/%64aftar/%` is missed. Decode each run of escapes on its own and keep a bad run as written (AC 7 intent) [packages/domain/src/events/select-registration-options.ts:safeDecode]
- [x] [Review][Patch] `REGISTRATION_LINK_PATHS` prefix match is case-sensitive, so `tokopedia.com/Events/x` is missed; compare on the lower-cased pathname [packages/domain/src/events/select-registration-options.ts:isPlatformHint]
- [x] [Review][Patch] Wording: the `selectRegistrationOptions` doc comment names only a label for the `wa.me` rule (say "label, path or query word"); the AD-55 Status line has two bold labels in a row ("Selection rule amended ... **Built by Story 12.1c ...**") [select-registration-options.ts; festgrid-architecture-spine.md AD-55]
- [x] [Review][Patch] Test strength (AC 8): add a "label alone" test on an unknown host with no path word, and make the two-signals dedup test assert the surviving URL and label, not only the count [packages/domain/src/events/select-registration-options.test.ts]

Dismissed (decided by the owner on 2026-12-17 or handled elsewhere): path words with no host qualification and generic words such as `buy`, `order`, `form` (the owner's rule, "known and accepted consequence" in Dev Notes); tracking or redirect parameters and slug words picked by "path or query" (same); a shortener or hub picked by its path (12.3a adds the caution mark); multi-tenant or generic hosts on the hint list (the owner's list, "a wrong domain matches nothing"); hash routes and `signup` as path words (the fragment is excluded and the 18 words are fixed by the owner); an encoded `%2F` read as a boundary (harmless); the badge, story file and sprint row not in the code diff (the badge was current at 100%, and the story and sprint files are in the commit); three URL parses per link; the label and path word lists differing (both fixed by the owner); duplicated literals in the test (AC 5 asks for a frozen copy); the `%` test passing for the wrong reason (its `daftar%` twin proves the URL survives sanitising); the claim of a missing production guard for the backfill (the owner runs it after the merge).
