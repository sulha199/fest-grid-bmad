---
baseline_commit: 70b6e40a48f27f6af92976c27e31622d03a57964
---

# Story 12.2: Decode QR codes into registration links (last, behind the memory gate)

## Story Details

- Epic: 12
- Story ID: 12.2
- Status: done
- Process tier: Full. Where: local. Deploy order: **AI processor only** (no `.graphql` document, no schema change, no `apps/web` file; `RegistrationOptionSource` already has `QR`, so `apps/web/src/generated/graphql.ts` and `apps/backend/src/generated/resolvers-types.ts` do not change).

<!-- Created 2026-12-30 by bmad-create-story in an orchestrated batch (slice L2b, decisions file `mailbox/context/12.2_bmad-create-story.md`, tracked source `_bmad-output/specs/ritual-session-orchestrator/decisions/p-12-2.md`). Four design questions were put to the session's question dialog on 2026-12-30 and the recommended option was chosen each time (section "Decisions at creation"). The root session runs this slice on autopilot, so those answers are delegated answers, not owner approvals. The Pre-Coding Approval Gate was approved by the delegate on 2026-12-29 (see the gate section). -->

## Story

As a visitor,
I want a registration link that a poster prints only as a QR code to become a button,
so that I can register without scanning the poster.

## Acceptance Criteria

The ACs are the text of `epics.md` "Story 12.2" (the gate, the decoded-payload rule, the infra docs), AD-57 Rule 4, PRD section 3.20's "QR-Decoded Links (FR134)", the readiness note of `epic-readiness/epic-12-readiness.md` ("12.2's decoder runs inside the existing AI-processor Lambda"; deploy order "AI processor only, none, if 12.1's enum already has `QR`", which it has) and the decisions file of this batch. The dev agent changes neither `epics.md` nor the wording of an AC on its own.

**The memory gate belongs to the owner and is a gate BEFORE MERGE.** This story builds the feature behind a switch and records what the dev environment can measure without a paid call. **It never says the gate passed.** Gate point (2) "after release" is read from the production logs by the root session, never by the dev session.

1. **Gate point 1: the cause is written down, with its limits.** **Given** the owner's gate, **then** a new incident document `docs/infrastructure/incidents/2026-12-30-ai-processor-out-of-memory.md` records what is known about the AI-processor Lambda out-of-memory seen since 2026-11-20, using only the evidence in the decisions file and the repository: `Runtime.OutOfMemory` appears only on 2026-11-20 and 2026-11-23; the weekly peak was 2048 of 2048 MB in the weeks of 2026-11-15 and 2026-11-22 and 1258, 1356, 1312, 1246, 1238 and 1128 MB in the weeks from 2026-11-29 (the limit for 80% is **1638 MB**); PR 264 (face-detection input capped at 1024 px, `FACE_DETECTION_MAX_EDGE`) deployed 2026-11-23; PR 266 added the `face-blur-mem` logging (`face-blur-mem-log.ts`); the local reproduction showed the WebAssembly heap of the face detector as a never-shrinking high-water mark set by the largest decoded image. It says plainly that **the share of the 2048 MB peak this explains is an inference, not a proof**, lists which `face-blur-mem` stages and fields the post-release check reads (`post-start`, `post-end`, `qr-decode-before`, `qr-decode-after`, `maxRssMb`, `arrayBuffersMb`) and states the 80% line (1638 MB). It contains no post URL, account, event name or key. The document is the dev's write-up of evidence the root session already read; the dev session reads no production log and calls no AWS API.
2. **A switch that turns decoding off, off by default.** **And** decoding runs only when `QR_DECODE_ENABLED` is exactly `"true"` (`env.ts`, `qrDecodeEnabled`, the only place the variable is read; unset or anything else is off). The CDK stack passes `QR_DECODE_ENABLED: process.env.QR_DECODE_ENABLED || 'false'` to the **AI-processor Lambda only** (decided at creation; the owner turns it on after the merge, and turning it off again needs no code change, only the repository variable and a redeploy, or the Lambda's environment in the console). A test in `festgrid-backend-stack.test.ts` pins both: the AI processor carries the variable with the default `'false'`, and no other Lambda carries it. With the switch off no decoder module is loaded and the request builder behaves byte for byte as before (AC 9).
3. **Decoding runs on a downscaled copy, one image at a time.** **And** for each image the request builder already fetched (the cover and each slide it inlines, never more, never a second fetch) the decoder makes a **downscaled greyscale copy** with `sharp` (`fit: 'inside'`, longest edge at most `QR_DECODE_MAX_EDGE`, a named exported constant, start value **1024**, the same cap as `FACE_DETECTION_MAX_EDGE`; never enlarged), from the **original fetched bytes** (never the blurred copy, never the base64 string), reads only the QR format, keeps no pixel buffer after the call and runs sequentially (never two images in flight, AD-28 Rule 10). At most `QR_DECODE_MAX_SYMBOLS_PER_IMAGE` symbols (start value 4) are read per image. A bad, huge or unreadable image, a decoder error or a decode that exceeds its time budget is **skipped, never a failure of the extraction** (fail open, the opposite of the face blur, which fails closed): the image is still sent to the model unchanged and the post goes on. Decoding is also skipped when the remaining Lambda time is below `env.faceBlurMinRemainingTimeMs`. The decode is not run on a post the request builder reads text-only.
4. **What a payload may become.** **And** a pure function `classifyQrPayload(payload)` (new, `packages/domain/src/events/`) returns exactly one of `url` (with the sanitised URL), `payment` or `other`:
   - `payment` for a payment or donation payload (merchant-presented payment codes, payment URI schemes, and URLs on a **closed payment and donation host list** kept in one exported constant with tests). A payment payload is counted and **never** becomes an option, whatever any label says;
   - `url` only for a payload that, after trimming, is a single `http:` or `https:` URL with no whitespace or control character, at most `MAX_REGISTRATION_OPTION_URL_BYTES` bytes, that survives `sanitizeEventLinks` (so a link whose host or path carries a phone number, a `wa.me` link and a non-http scheme are dropped, the existing rule of Story 12.8) and is not `payment`;
   - `other` for everything else (a Wi-Fi string, a vCard, `tel:`, `mailto:`, `sms:`, `geo:`, plain text, an over-long payload). It is counted, never stored and never logged.
5. **One option per usable URL, on one-event posts only.** **And** a pure function `selectQrRegistrationOptions(payloads, { postEventCount, links })` (new, `packages/domain/src/events/`) returns drafts of `type: 'LINK'`, `source: 'QR'` and **`lowConfidence: true`** (decided at creation: AD-55 Rule 1 says `low_confidence` is set by code when the option was read from an image, and a `false` value would let an unlabelled QR link rank above a caption link in `orderRegistrationOptions`; the web already marks such an option "Read from an image"). Drafts are returned **only when `postEventCount === 1`** (as phones, Story 12.8 D4; an absent count, the stepped extraction path, attaches none); at most `MAX_QR_REGISTRATION_OPTIONS_PER_EVENT` per event; no duplicates, and a URL that is already among the drafts `selectRegistrationOptions` picked is not added again; the **label** is taken from a model-read link with the same URL when there is one, else `null` (**no prompt, schema or fingerprint change**, decided at creation); the label passes the same sanitising as every link label.
6. **The transform carries them.** **And** `transformGeminiResponseToEventInfo` takes an optional `decodedQrPayloads` in its context and appends `selectQrRegistrationOptions(...)` after the caption links and the phone drafts when no `registrationOptions` override is given (the re-extract Apply keeps its rule: the override wins, including `[]`). `LinkRegistrationOptionDraft.source` becomes `'CAPTION' | 'IMAGE' | 'QR'` and its `lowConfidence` doc says "true exactly when `source` is `IMAGE` or `QR`". `ExtractedEventMessage` keeps its shape (the drafts already travel in `registrationOptions`); an old-shape message stays identical (absent-not-empty).
7. **No network, no redirect following.** **And** nothing in this story fetches a decoded URL, resolves a shortener or opens a socket: the URL is stored as decoded. Redirectors are handled where the link policy already lives: `destinationKind` (`classifyDestinationHost`, Story 12.3a) at read time and `/go/` at click time (scheme allow-list, host blocklist, kill switch, Story 12.4). A test proves the decoder module and the selection function import no network client and call no `fetch`.
8. **The destination host is always shown.** **And** a stored `QR` option reads through `Query.registrationOptions` like any link: `toRegistrationOptionDescriptor` returns its host, `destinationKind` and `lowConfidence: true`, and no URL (a test with a `QR` row). The dev reads the existing option readers (`registration-primary.ts`, `EventDetailWrapper.tsx` rows, the re-extract preview component) and confirms none branches on `source`; if one hides the host for some source, the dev stops and asks (a UI change is outside this story).
9. **The extraction request does not move.** **And** the request the model receives is unchanged: `build-gemini-request.request-lock.test.ts`, `extraction-fingerprint.ratchet.test.ts` and `extraction-fingerprints.ts` pass **without edit**, the decode adds nothing to `contents`, and a new test builds the request twice for the same fixture (decoding on and off) and asserts the two requests are deep-equal. The builder's new option is opt-in, so its other callers are unchanged.
10. **Where it runs, and where it does not.** **And** decoding is wired into exactly: (a) the AI processor's single-request path (`processAiJob` through `buildGeminiExtractionRequest`, the switch read from `env`), and (b) the moderator re-extract preview (`extractEventsWithGemini` with `isPreview`, then `generateReextractionPreview`; the preview's `extracted.registrationOptions` already carries every draft whose `url` is not null, so Apply stores the QR drafts without reading an image). It is **not** wired into the stepped (cursor) extraction path (`processExtractionStep`: it cannot know the final event count, the same reason phones are not attached there) and **not** into the non-preview manual extraction (`process-manual-extraction-job.ts`, a correction proposal that carries no registration options). A test per call site asserts decoding is requested or not.
11. **The write path is the existing one.** **And** a `QR` draft is written by `insertRegistrationOptions` and `unionRegistrationOptions` exactly as a link draft (the unique index `(event_id, type, url)` and `onConflictDoNothing` make a repeat harmless; an existing row for the same normalised URL is never replaced or promoted), `mergeEvents` and `undoEventMerge` repoint it like any option, a correction that sets `links` never deletes it (`removeLinkOptionsNotListed` already ignores `QR`; a test with a `QR` row pins it) and no code adds an option from a correction. There is no migration.
12. **No payload, URL or pixel in a log.** **And** the only log lines of the new code are `face-blur-mem` stages (`qr-decode-before`, `qr-decode-after`, with `postId`) and one counts line per post (`[qr-decode] post=<id> images=<n> decoded=<n> urls=<n> payment=<n> other=<n> skipped=<n>`); a source-scan test over the new files rejects a log call that names a payload, a URL, a caption or image bytes. Fixtures are fictional: QR images are generated by the test (the `zxing-wasm` writer or a fixture made once), never a real poster.
13. **The Lambda still loads and fits.** **And** `zxing-wasm` is pinned to an exact version (published at least two weeks before the dev uses it) in `apps/backend/package.json`; its `.wasm` file is copied next to `index.js` by the existing `afterBundling` script (`apps/infrastructure/scripts/bundle-ai-processor-face-detection-assets.cjs`, extended or a sibling script called from the same hook) and loaded from `LAMBDA_TASK_ROOT` on Lambda and from the installed package locally, the same two-path pattern as `resolveModelDir()` in `detect-and-blur-faces.ts`; `'zxing-wasm'` is added to `LAMBDA_IMAGE_PROCESSING_EXTERNAL_MODULES` so the API and scraper Lambdas never bundle it (the metafile test `apps/infrastructure/lib/lambda-sharp-isolation.test.ts` is extended); the unzipped asset of the AI-processor Lambda stays under Lambda's 250 MB limit (record the size). The Lambda's `memorySize` (2048) and timeout are **not changed** by this story: raising the memory to pass the gate is not allowed.
14. **The local paired memory measurement is made and recorded.** **And** with no paid call the dev measures the peak RSS **with and without** decoding on the same synthetic post set, with the replay gate tool's own memory mode (Story 11.2: `run --no-model --memory-label <label> --repeats N`, then `memory-compare --without <recording> --with <recording> --max-ratio 1.10`), each arm in **its own process** (the WebAssembly heap is a high-water mark per process). The gate tool's request build passes the decode option when `QR_DECODE_ENABLED=true` (a small change to `extraction-replay-gate-run.ts` and its test; arm A and B prompts and the recording format do not change). The set is synthetic, outside the checkout (the tool refuses a path inside it), at **real grid dimensions** (for example 1080 x 1350 slides, a 12 MP photo, a post with 10 slides, QR codes at several sizes, some images with no code) and is made by a committed generator script. The ratio, both peaks, the Node version and platform, the number of repeats and the decode rate on the fixtures go into the story's Completion Notes **as measured**, with the sentence "this is the dev's local measurement; the gate (replay of the owner's set, point 2 after release) is the owner's and is not claimed". A ratio above 1.10 is reported, not hidden, and the dev does not change the downscale constant, the memory size or the switch default to improve it without saying so.
15. **Infra docs in the same change** (`epics.md`, CLAUDE.md section 4). **And** `docs/infrastructure/architecture-diagram.md` (tech-stack table row for the AI processor: `zxing-wasm`), `docs/infrastructure/high-level-overview.md`, `docs/infrastructure/2-backend.md` (the QR decode step, the switch, the memory gate, the resource figures measured) and `docs/infrastructure/extraction-accuracy-eval.md` (the sentence "the QR decoder is not part of this tool" becomes true to the new memory path) say what is built. AD-57 Rule 4 and the PRD paragraph FR134 lose their PLANNED mark **only for what is built** (the decoder behind a switch, off by default) and keep the gate text; no other AD or PRD change (a change beyond lifting the mark: stop and ask).

**Behaviour the ACs imply and the dev agent owns** (the system must work end to end, not only satisfy the lines above):

- A post whose images hold no code, a code of an unusable kind, or a payment code behaves exactly as today (no option, no error).
- A QR link that the model also listed (same normalised URL) is **one** option: the caption or model-read draft (`CAPTION` or `IMAGE`) stays, the QR draft is not added (AC 5), and the label of the model link is what shows.
- An enrich of an existing event never deletes or lowers a `QR` row, and a later re-extract that no longer finds the code leaves the row as it is (the same as an `IMAGE` row today; recorded in Out of Scope).
- The decoder instance is created once per Lambda environment and reused; a failure to load the WebAssembly module on cold start turns decoding off for that environment (counted as `skipped`) and never throws into `processAiJob`.

## Decisions at creation (2026-12-30)

| Question | Answer |
|---|---|
| The epic says a decoded link "can feed AD-30 Rule 7 as a `sharedLink` clue". The matcher reads `hasSharedEventLink` over `events.links` only. | **Not in this story.** The decoded link goes only to `registration_options`. `events.links` and the dedup flow (and its diagram) are untouched. Follow-up proposed in Out of Scope. |
| AD-57 says a code is paired with its nearby label. | **Reuse the label of a model-read link with the same normalised URL, else `null`.** No prompt, schema or fingerprint change. A model-written QR label is a separate gated story. |
| The CDK default of `QR_DECODE_ENABLED`. | **Off (`'false'`)**; the owner turns it on after the merge. |
| Which events get a decoded option. | **Posts that yield exactly one event** (D4, as phones); the stepped path attaches none. |

**Decided in this story's creation, not asked** (each can be overruled at the Pre-Coding Approval Gate): `lowConfidence: true` for every `QR` option (AC 5); QR format only (no other barcode kinds); the closed payment host list and the cap of 3 options per event; the downscale cap of 1024 px; decode on the original bytes, not the blurred copy; fail open on any decoder problem; `source: 'QR'` rows are not promoted or replaced by a later caption link (the unique index keeps the first row).

## Tasks / Subtasks

- [x] **Task 1: The cause document (AC: 1)**
  - [x] 1.1 Write `docs/infrastructure/incidents/2026-12-30-ai-processor-out-of-memory.md` from the evidence in this story's AC 1 and the code (read `face-blur-mem-log.ts`, `detect-and-blur-faces.ts` `FACE_DETECTION_MAX_EDGE` comment, the spine's AD-28 Rule 3 amendment of 2026-11-23). Keep the inference/proof wording. Follow the layout of the older incident files in that folder. No real names, URLs or keys.
- [x] **Task 2: Domain, `packages/domain` (AC: 4, 5, 6, 7, 8)**
  - [x] 2.1 `packages/domain/src/events/classify-qr-payload.ts` (new): `classifyQrPayload`, the payment scheme and host lists as exported constants, `MAX_QR_PAYLOAD_BYTES` (reuse `MAX_REGISTRATION_OPTION_URL_BYTES`), host matching through the existing `isHostOrSubdomain`. Reuse `sanitizeEventLinks`; do not write a second URL validator or a second phone-link check.
  - [x] 2.2 `packages/domain/src/events/select-qr-registration-options.ts` (new): `selectQrRegistrationOptions`, `MAX_QR_REGISTRATION_OPTIONS_PER_EVENT`. Dedup with `normalizeEventLinkUrl`.
  - [x] 2.3 `select-registration-options.ts`: widen `LinkRegistrationOptionDraft.source` to include `QR`, fix its doc comments (the `QR` source "is the decoder's"). `toRegistrationOptionPreview` needs no change.
  - [x] 2.4 `transform-gemini-response-to-event-info.ts`: the optional `decodedQrPayloads` context and the append (AC 6); keep the `context.registrationOptions ??` override as it is.
  - [x] 2.5 Export through the barrels (`packages/domain/src/events/index.ts` or the file the siblings use); `public-api.test.ts` stays green.
  - [x] 2.6 Tests, 100% lines, statements, functions and branches (`packages/domain/.c8rc.json`): every payload kind, the one-event rule, the cap, dedup, the label; the transform with and without `decodedQrPayloads` and with the `registrationOptions` override present. Then `pnpm coverage:badge` and commit `docs/badges/domain-coverage.json` if it moves.
- [x] **Task 3: The decoder and its bundling (AC: 3, 4, 7, 12, 13)**
  - [x] 3.1 Verify the package before using it (read its README for the installed version; the version and API below are **not verified here**): `npm view zxing-wasm version time`, pick the newest version at least two weeks old, pin it exactly in `apps/backend/package.json`, run `pnpm install`. Expected API (3.x): `import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader'`, a `wasmBinary` override for Node, `readBarcodes(imageData, { formats: ['QRCode'], maxNumberOfSymbols })`. Prove the call works under Node 24 on a generated QR before building on it, and again from an esbuild CJS bundle (the CDK mode).
  - [x] 3.2 `apps/backend/src/lib/ai-processor/decode-qr-codes.ts` (new): `QR_DECODE_MAX_EDGE`, `QR_DECODE_MAX_SYMBOLS_PER_IMAGE`, the lazily created decoder (one WebAssembly instance per environment, load failure turns it off), `decodeQrCodes(imageBytes): Promise<{ payloads: string[] }>` that downscales with `sharp` (`rotate()` not applied; `greyscale()`, `raw()`), reads, returns the raw payload strings only, never throws, logs `qr-decode-before` / `qr-decode-after` through `logFaceBlurMem` and nothing else. Sequential; no module-level retention of pixels or payloads.
  - [x] 3.3 A test seam like `detectAndBlurFacesSeam` (`decodeQrCodesSeam`, settable in tests) so the builder tests do not need the WebAssembly module; plus real decode tests on generated QR images (small, medium, near the cap, rotated, inverted, two codes, none, a 12 MP image) and the failure paths (corrupt bytes, a throwing decoder, the module failing to load, the time-budget skip).
  - [x] 3.4 Bundling: extend `bundle-ai-processor-face-detection-assets.cjs` (or add a sibling script run from the same `afterBundling`) to copy the `.wasm` file next to `index.js`; resolve the path from `LAMBDA_TASK_ROOT` on Lambda and from the package locally; add `'zxing-wasm'` to `LAMBDA_IMAGE_PROCESSING_EXTERNAL_MODULES`; extend `lambda-sharp-isolation.test.ts` (API and scraper Lambdas never reach it) and the asset test. Measure the unzipped asset size of the synthesized AI-processor bundle and record it.
  - [x] 3.5 A source-scan test: the new files import no network client and call no `fetch` (AC 7), and log nothing but the allowed lines (AC 12).
- [x] **Task 4: Switch, builder hook and wiring (AC: 2, 9, 10)**
  - [x] 4.1 `env.ts`: `qrDecodeEnabled: process.env.QR_DECODE_ENABLED === 'true'` with the `turbo/no-undeclared-env-vars` comment the neighbours carry; the CDK line (AC 2) beside `TIER_MERGE_ENABLED`; the test in `festgrid-backend-stack.test.ts`.
  - [x] 4.2 `build-gemini-request.ts`: the opt-in option `qrDecode?: { getRemainingTimeInMillis?: () => number }` and the optional result field `decodedQrPayloads` (absent when the option is absent). The decode call sits right after each image is fetched and before the blur, in its own `try`/`catch` (a decode problem never reaches the cover's outer catch, which would drop the cover to text-only, nor a slide's blur catch). `contents`, `request` and every existing result field stay exactly as they are (AC 9). Read the top-of-file comment about the dynamic import of the blur module and follow the same pattern for the decoder, so the cache-hit argument holds.
  - [x] 4.3 `process-ai-job.ts`: pass the option when `env.qrDecodeEnabled` and hand `decodedQrPayloads` through `buildExtractedEventMessage` (new optional `decodedQrPayloads` in its context, forwarded to the transform) next to `postEventCount: events.length`.
  - [x] 4.4 `extract-events-with-gemini.ts` (preview only: `isPreview`) returns `decodedQrPayloads`; `generate-reextraction-preview.ts` and `build-reextraction-preview.ts` pass them to the transform with the same `postEventCount` the phones use. Do not decode for a non-preview call (AC 10). The stored preview holds drafts (URLs), never a payload string that is not an option.
  - [x] 4.5 `process-extraction-step.ts` and `process-manual-extraction-job.ts`: no change; add the two negative tests of AC 10.
- [x] **Task 5: Request, write path and read tests (AC: 8, 9, 11)**
  - [x] 5.1 The request-equality test of AC 9 (decode on, with a stubbed decoder that returns a URL, against off). Run the request-lock and fingerprint tests unedited.
  - [x] 5.2 `registration-options.test.ts` (backend): a `QR` draft is inserted, a repeat is harmless, an existing row for the same normalised URL is not replaced, `removeLinkOptionsNotListed` leaves a `QR` row, enrich and merge repoint it. `registration-options.read.test.ts`: the descriptor of a `QR` row has the host and no URL. Clean up rows (the row-count ratchet).
  - [x] 5.3 An end-to-end test through `processAiJob` with the seams (a fake image URL served locally, a stubbed decoder, a stubbed Gemini): one event, decoding on gives a `QR` option on the message; two events give none; decoding off gives none and the decoder is never loaded.
- [x] **Task 6: The local paired measurement (AC: 14)**
  - [x] 6.1 `apps/backend/scripts/make-qr-memory-fixtures.ts` (new, committed, fictional): writes a gate-shaped set (`<postId>/label.json`, `gate.json`, the images) into a folder given on the command line, refusing a path inside the checkout; QR images made by the `zxing-wasm` writer (or `sharp` plus a pre-generated matrix); sizes as in AC 14.
  - [x] 6.2 `extraction-replay-gate-run.ts`: pass `qrDecode` to the builder when `env.qrDecodeEnabled` (and a `blurFaces` setting as today); a test in `extraction-replay-gate-run.test.ts` that the option is passed only when the switch is on. Read `extraction-replay-gate-commands.ts` first to see whether `freeze` is needed for `--no-model` (the document says `run` refuses without `frozen.json`); follow the tool, never bypass it.
  - [x] 6.3 Run the pair on the dev machine, in two separate processes, with the same `--repeats` (use the repository tooling for checks, `pnpm --filter backend exec tsx scripts/run-extraction-replay-gate.ts ...` for the tool as the doc shows): `QR_DECODE_ENABLED=false ... --memory-label qr-off` and `QR_DECODE_ENABLED=true ... --memory-label qr-on`, then `memory-compare --max-ratio 1.10`. Record the figures (AC 14). Also record the `face-blur-mem` `maxRssMb` and `arrayBuffersMb` lines of the two runs if the tool prints them.
- [x] **Task 7: Docs and planning marks (AC: 15)**
  - [x] 7.1 The four infra docs; AD-57 Rule 4 and the PRD FR134 paragraph (lift the PLANNED mark only for what is built); a line in `project-context.md`'s Epic 11/12 block only if the block says QR is unbuilt (it does not today; check).
  - [x] 7.2 `_bmad-output/project-rules/backend-database.md` (the "Event dedup entry points" bullet holds the registration-options rules): add one short sentence only if a rule a later developer would miss exists (the single decode seam in the request builder, and "never wire it into the stepped path"); otherwise leave the file alone.
- [x] **Task 8: Checks (AC: all)**
  - [x] 8.1 Use the repository tooling (`run-check.ts`, `run-act-with-checks.ts`), not raw pnpm; rebuild `packages/domain` and `packages/database` `dist` before backend tests; compare backend failures with a baseline on a clean `origin/master` before claiming green (the project memory lists known local Windows false failures: CRLF and paths; CI judges). Run `pnpm --filter @festgrid/domain test` (100% gate), `pnpm --filter backend test` (row-count ratchet), the infrastructure tests and `pnpm --filter web build` only if shared-types changed (it does not).
  - [x] 8.2 `Legal docs: no change` in the Completion Notes if the check of CLAUDE.md section 8 still says so at the end (see Dev Notes).

## Dev Notes

### Architecture & UX Gate Findings

Gate 1 and Gate 3 were run epic-wide by `bmad-epic-readiness-check` (`epic-readiness/epic-12-readiness.md`, `swept: true`, 2026-12-01) and are **not re-run**: "12.2's decoder runs inside the existing AI-processor Lambda", "no IaC gap for the sweep steps", deploy order "AI processor only". **Lightweight guard (does this story hold anything the sweep did not anticipate?):** one new npm dependency with a `.wasm` asset (`zxing-wasm`). The sweep named the decoder and the library (`zxing-wasm` in AD-57), so it is anticipated; the bundling script and the external-module list are part of this story's tasks (3.4), not a new story. No new queue, table, Lambda, secret or cloud service (so no `SETUP_WALKTHROUGH.md` change). **Gate 2 (UI):** the story has no UI, no component, no hook and no user-visible text; the existing reader of options shows the host already (AC 8). No gap found. No prerequisite story was added to `sprint-status.yaml`.

The decisions that look like gaps and are not: the label pairing and the `sharedLink` feed are decided at creation (table above); a model-written QR label would change the extraction prompt and needs the Story 11.2 replay gate and a new fingerprint, so it is a separate story (Out of Scope).

### Current code state, what changes, and what must be preserved

| File | Today | This story changes | Must be preserved |
|---|---|---|---|
| `apps/backend/src/lib/ai-processor/build-gemini-request.ts` | fetches the cover and each slide (cap `maxCarouselImages`), blurs through `detectAndBlurFacesSeam` (dynamic import, fail closed), inlines base64, returns `imageBytes` (cover only) and counts | opt-in `qrDecode` option, `decodedQrPayloads` result, one decode call per fetched image in its own `try` | the request (`contents`, schema, instruction) byte for byte; the per-slide `try`/`catch` meaning (only a failed blur is fail closed); `imagesSent`, `imageOutcomes`; the cover's text-only fallback |
| `apps/backend/src/lib/ai-processor/process-ai-job.ts` | builds the request, calls Gemini, loops events through `buildExtractedEventMessage` with `postEventCount: events.length` | passes the option and `decodedQrPayloads` | the `post-start`/`post-end` memory lines; the order of blur, Gemini and thumbnail steps; the cursor path |
| `apps/backend/src/lib/ai-processor/build-extracted-event-message.ts` | context has `registrationOptions`, `detectedPhones`, `postEventCount` | new optional `decodedQrPayloads` forwarded to the transform | `context.registrationOptions` still wins |
| `packages/domain/src/events/transform-gemini-response-to-event-info.ts` | `registrationOptions = context.registrationOptions ?? [...selectRegistrationOptions(links, caption), ...phones.drafts]` | appends the QR drafts | absent-not-empty; the scrub; the override |
| `packages/domain/src/events/select-registration-options.ts` | `LinkRegistrationOptionDraft.source` is `CAPTION` or `IMAGE` | widened | `selectRegistrationOptions` behaviour and its tests unchanged |
| `apps/backend/src/lib/events/registration-options.ts` | writes drafts; `removeLinkOptionsNotListed` ignores `QR` | nothing (tests only) | never deletes or lowers a better option |
| `apps/backend/src/lib/ai-processor/extract-events-with-gemini.ts`, `generate-reextraction-preview.ts`, `build-reextraction-preview.ts` | preview builds drafts from the caption and model links | decode in preview, pass payloads | the preview is write-free; it stores no caption and no phone number |
| `apps/backend/src/lib/ai-gateway/extraction-replay-gate-run.ts` | `--no-model --memory-label` builds each post's request with the production builder | passes the decode option when the switch is on | recording format, arms, fingerprints, refusals |
| `apps/backend/src/env.ts`, `apps/infrastructure/lib/festgrid-backend-stack.ts` (+ test), `apps/infrastructure/scripts/bundle-ai-processor-face-detection-assets.cjs` | switches pattern; AI processor bundling; external list; asset copy | the switch, the env line, the `.wasm` copy, the external entry | `memorySize` 2048, timeout 300, the other Lambdas' bundles |

### Architecture and technical constraints

- **Why the hook is in the request builder.** It is the one place that already holds each fetched image's bytes (the returned `imageBytes` is the cover only, and slides are not kept), and the replay gate tool's memory mode runs the same builder, so one change makes both production and the paired measurement see the decode. Decoding must not hold bytes past its call: the point of the gate is memory.
- **Memory (the reason for the gate).** `sharp` and each WebAssembly module keep their own memory; the WebAssembly linear memory of the face detector grows to the largest raster it has seen and never shrinks (`detect-and-blur-faces.ts`, `FACE_DETECTION_MAX_EDGE` comment). `zxing-wasm` is a second WebAssembly module with the same property, so the **largest raster it is ever given** sets its floor: that is why AC 3 caps the copy (a 1024 px greyscale copy is about 1 MB of pixels) and why the dev measures with a 12 MP image in the set. Never pass the decoder a full-size raster, never decode inside the blur function (it holds the face detector's heap), never run two decodes at once.
- **Order inside the builder.** Fetch, then decode (on the original bytes), then blur for the request (unchanged). The decode never changes the bytes the model sees (AC 9), so the face-blur privacy rule (AD-28: faces are blurred before Gemini; the decoder reads no face data and returns text only) is untouched.
- **Fail open.** The blur fails closed because an unblurred face must not leave; a decode failure leaks nothing, so it is skipped. A skipped decode is counted, not hidden.
- **Payment payloads.** The owner's rule is that a payment payload is never a Register button (AD-57). The classification is code with tests; a payment host the list misses shows its host and caution mark anyway (the host is always shown, AD-57). Add to the list in a one-line change with a test.
- **No second link check.** `sanitizeEventLinks` is the one URL and phone-link validator for stored links (Story 12.8); `normalizeEventLinkUrl` the one normaliser; `getDestinationHost` the one host reader. Do not copy them.
- **Packages.** The two pure functions are in `packages/domain/src/events/` (reusable, no React, no Node-only or DB import, 100% tested). The decoder is Node and `sharp` and WebAssembly coupled, so it lives in `apps/backend/src/lib/ai-processor/`, never in `packages/domain` (project-context Code Organization rule on Node-only dependencies). `zxing-wasm` is a dependency of `apps/backend` only. No React, no state management, no web code.
- **State and loaders.** No client state (nothing in `apps/web`). Async: the decode is a **non-blocking** background step of the extraction job (no UI loader exists for it).
- **Analytics (AD-5), i18n (AD-6):** none. No PostHog event and no locale key.
- **Pins and dedup:** the dedup flow, `events.links` and the diagram `event-dedup-flow.html` are not touched (the `sharedLink` decision). Re-extract Apply, enrich, merge, undo and the correction rule are unchanged code paths with new tests.
- **Cause document.** It is an honest record, not a verdict: write "inference" where the decisions file says inference. The post-release read of production memory is the root session's job and gate point (2); this story only names what to read.
- **Local database for tests:** the temporary one given by `DATABASE_URL`; never a production database, AWS, a writer credential or a paid model call (the batch rule). Tests that write rows clean up after themselves (row-count ratchet).

### Data Type Compatibility & Migration Requirements

- Compatibility finding: **No mismatch found.** `registration_option_source` (Postgres enum, from `REGISTRATION_OPTION_SOURCES` in `packages/shared-types`), the GraphQL enum `RegistrationOptionSource` (`registration-options.graphql`) and the TypeScript type `RegistrationOptionSource` already carry `QR` ("exists from the start so the enum never changes", Story 12.1).
- Impacted fields/contracts: `registration_options.source`, `low_confidence`; `LinkRegistrationOptionDraft.source` (TypeScript only); `ExtractedEventMessage.registrationOptions` (same shape); `ReextractionPreviewRegistrationOption.source` (enum already has `QR`).
- Required DB migration changes: **No changes required** (no table, column, index or enum value; the unique indexes `(event_id, type, url)` and `(event_id, type, phone_e164)` already cover a `QR` link row).
- Required TypeScript type changes: widen `LinkRegistrationOptionDraft.source` to `'CAPTION' | 'IMAGE' | 'QR'`; the new `decodedQrPayloads` context fields; the new env flag. No GraphQL schema change, so no codegen output changes (check `pnpm` codegen leaves `apps/web/src/generated/graphql.ts` and `apps/backend/src/generated/resolvers-types.ts` unchanged).
- Backward compatibility and rollout notes: the switch is off at deploy, so the first deploy changes nothing at run time. A message from a new AI-processor to an old ingestor carries a `QR` option the old ingestor writes like any option (no validation of `source` exists in the ingestor; read for this story: the only non-test files that name `'CAPTION'` are the domain, shared-types and `registration-options.ts`). No web change, so no deploy-order dependency.
- Verification checks: domain tests for the new functions; `process-ingestion-job.registration-options.test.ts` extended with a `QR` draft; the request-equality test (AC 9); `tsc` on `apps/backend` and `packages/domain`; codegen diff is empty.

### Package boundaries, state, loaders, i18n, analytics, cloud setup

- Reusable logic: `classifyQrPayload` and `selectQrRegistrationOptions` in **`packages/domain`** (portable, pure). The decoder in `apps/backend` (Node-coupled).
- Reusable UI: none. State: none (the story has no client state). Loader: non-blocking (a background step). Locale keys: none. PostHog events: none.
- Cloud or external service setup: none new (the decoder is a library inside the existing Lambda), so **no `SETUP_WALKTHROUGH.md` change**; the `docs/infrastructure/` updates of AC 15 are required.
- Drizzle: no schema change (so no `drizzle-kit` migration file in this story).

### Previous story intelligence (Stories 12.8, 12.1c, 12.3a; 11.2)

- **12.8 (phones)** is the pattern to follow: detect where the input exists (the AI processor), attach only when `postEventCount === 1`, the stepped path attaches none, the preview stores drafts for Apply, every free-text copy goes through one function, nothing logs the value, fixtures are fictional, a source-scan test pins the log lines. A phone draft without a valid number is dropped at write; likewise a QR draft whose URL fails sanitising never reaches the write.
- **12.1c** changed how `selectRegistrationOptions` picks links. A QR link is **not** run through that picker (a decoded link is an option because it was decoded, AD-57), but it is run through `sanitizeEventLinks`.
- **12.3a** classifies shorteners and link hubs at read time; a QR very often holds a shortener, which is why no network resolution happens here and the caution mark does the work.
- **11.2 (replay gate)**: `--no-model --memory-label --repeats` records peak RSS and heap around each request build, `memory-compare --max-ratio 1.10` is the 10% rule of the gate. Each arm must be its own process.
- **PR 264 / PR 266 (face detection cap, memory logging):** reuse `logFaceBlurMem` and its snapshot (`rssMb`, `maxRssMb`, `heapUsedMb`, `arrayBuffersMb`, sharp counters). Do not add a second logger.

### Git intelligence summary

Recent commits touching the area: `866e1680e` (face-detection downscale and the `face-blur-mem` log), `81e89faad` (its review patches), `66b3d43ce` (the prompt seam of the request builder, Story 11.1), `0e312a2e2` (11.4 review round 3). Pattern: a measurement or cap lands with its own comment citing the measurement and the date; the request-lock test pins the request.

### Latest technical information

`zxing-wasm` (Sec-ant, a WebAssembly build of ZXing-C++): the package ships a reader-only subpath (`zxing-wasm/reader`, about 1 MiB wasm) and a full build with the writer (`zxing-wasm/full`); in Node the `.wasm` is supplied through `prepareZXingModule({ overrides: { wasmBinary } })` (or `locateFile`); the 2.x and 3.x documentation differ, so follow the README of the installed version. The newest version seen in a search on 2026-12-30 was 3.1.7; **not verified against the registry in this session**. The dev checks the exact version and its publish date. Sources: the package README on npm and the repository `Sec-ant/zxing-wasm`. The package is ESM; the CDK build bundles CommonJS with esbuild, so verify the bundled form (AC 13, Task 3.1).

### Project Structure Notes

- New files: `packages/domain/src/events/classify-qr-payload.ts`, `select-qr-registration-options.ts` (+ tests); `apps/backend/src/lib/ai-processor/decode-qr-codes.ts` (+ tests); `apps/backend/scripts/make-qr-memory-fixtures.ts`; `docs/infrastructure/incidents/2026-12-30-ai-processor-out-of-memory.md`. No variance from the folder rules.

### References

- [Source: `_bmad-output/planning-artifacts/epics.md` "Story 12.2"; `_bmad-output/planning-artifacts/epic-readiness/epic-12-readiness.md` (Gate 1 deploy-order table, "12.2 needs 11.2 and the memory gate")]
- [Source: `_bmad-output/planning-artifacts/festgrid-architecture-spine.md` AD-57 Rule 4, AD-55 Rule 1, AD-28 Rule 3 amendment of 2026-11-23, AD-61]
- [Source: `_bmad-output/planning-artifacts/prds/festgrid-prd-2026-07-10-2047/prd.md` section 3.20, "QR-Decoded Links (FR134)"; interface `RegistrationOption.source`]
- [Source: `_bmad-output/specs/ritual-session-orchestrator/decisions/p-12-2.md` (Story 12.2 section: gate before merge, evidence of 2026-12-30)]
- [Source: `docs/infrastructure/extraction-accuracy-eval.md` "The replay release gate"; `docs/infrastructure/2-backend.md`; `apps/infrastructure/lib/festgrid-backend-stack.ts` (L_AI block)]
- [Source: `_bmad-output/project-rules/backend-database.md`, `security.md`, `testing.md`; `_bmad-output/project-context.md` (Epic 11/12 block)]

### Legal documents check (CLAUDE.md section 8)

Checked at creation against the trigger list: decoding runs in our own AI-processor Lambda on post images that are already fetched for extraction; no new vendor or model receives data; no new personal data, table, column, cookie or analytics event; no retention or deletion change; a decoded string that is not a usable link is discarded unstored. **Expected result: `Legal docs: no change`.** The dev re-checks the final diff and records the line in the Completion Notes; if a trigger turned out to apply, update the four files in `apps/web/content/legal/` as the rule says.

## Global Rules References

- [x] `_bmad-output/project-context.md` and the area files `backend-database.md`, `security.md`, `testing.md` (`apps/backend`, `apps/infrastructure`, `packages/domain` paths)
- [x] `_bmad-output/planning-artifacts/story-content-structure.md`
- [x] Architecture spine: AD-57 Rule 4, AD-55 Rule 1, AD-28 (face blur and memory), AD-56 (no payload in logs), AD-61 (the replay gate)
- [x] Infrastructure docs: `docs/infrastructure/index.md`, `2-backend.md`, `architecture-diagram.md`, `high-level-overview.md`, `extraction-accuracy-eval.md`; root `CLAUDE.md` sections 4, 6, 8

## Implementation Plan (Rule-Compliant)

- **File Change Plan:**
  - `packages/domain/src/events/`: `classify-qr-payload.ts` (+ test), `select-qr-registration-options.ts` (+ test), `select-registration-options.ts`, `transform-gemini-response-to-event-info.ts` (+ test), the events barrel, `public-api.test.ts` if it lists exports; `docs/badges/domain-coverage.json` if coverage moves.
  - `apps/backend/src/lib/ai-processor/`: `decode-qr-codes.ts` (+ tests), `build-gemini-request.ts` (+ tests), `build-extracted-event-message.ts`, `process-ai-job.ts`, `extract-events-with-gemini.ts`, `generate-reextraction-preview.ts`, `build-reextraction-preview.ts` (+ tests).
  - `apps/backend/src/env.ts`; `apps/backend/package.json` and `pnpm-lock.yaml` (`zxing-wasm`); `apps/backend/src/lib/ai-gateway/extraction-replay-gate-run.ts` (+ test); `apps/backend/scripts/make-qr-memory-fixtures.ts`; backend tests for the write and read paths (`registration-options.test.ts`, `registration-options.read.test.ts`, `process-ingestion-job.registration-options.test.ts`).
  - `apps/infrastructure/lib/festgrid-backend-stack.ts` (+ `.test.ts`), `apps/infrastructure/scripts/bundle-ai-processor-face-detection-assets.cjs` (or a sibling).
  - `docs/infrastructure/` (the four docs and the new incident file), the spine's AD-57 Rule 4, the PRD paragraph, this story file, `sprint-status.yaml`.
- **Rule Mapping:** decoding in the AI processor behind the three-queue flow, no new endpoint (spine AD-57, Gate 1 of the readiness); portable rules in `packages/domain`, Node-coupled code in `apps/backend` (project-context Code Organization); no schema change (AD-3 note: no `drizzle-kit` file needed); no secret, no external call (security rules; batch rules on paid calls and production access); 100% domain coverage (testing rules); row-count ratchet cleanup (testing rules); infra docs in the same change (CLAUDE.md section 4); legal check (section 8); the extraction request frozen (project-context, FR141: no edit of a prompt, schema or fingerprint).
- **Verification Plan:** domain unit tests with the coverage gate; decoder tests on generated QR images and failure paths; builder tests (request equality, opt-in, fail open); `processAiJob` and preview wiring tests with seams; write, read and enrich tests on the local database; CDK stack tests (switch on the AI processor only, external module, asset); request-lock and fingerprint tests unchanged and green; the local paired measurement recorded; `Legal docs: no change` line; the checks through `run-check.ts` / `run-act-with-checks.ts`.

## Pre-Coding Approval Gate

- [x] Scope confirmation (the four decisions at creation and the "decided, not asked" items are accepted or changed)
- [x] Architecture and boundary confirmation (domain vs `apps/backend` split; no wiring into the stepped path; no prompt, schema or fingerprint change; CDK default `'false'`)
- [x] Testing plan confirmation (generated QR fixtures; the paired local measurement is recorded, not claimed as the gate)
- [x] Explicit approval state: **approved by delegate: decider, 2026-12-29** (a delegated answer of the root session on autopilot, not an owner approval; source `_bmad-output/specs/ritual-session-orchestrator/decisions/p-12-2.md`, section "Story 12.2 (Decode QR codes into registration links)"). The memory gate itself is still the owner's, before merge.
- [x] Gate 1/2/3 prerequisites: epic-wide sweep covers Gates 1 and 3 (no gap); Gate 2 not applicable (no UI); the story depends on 12.1 and 11.2 (both done) and ships last in Epic 12

## Testing Requirements

- [x] Unit tests (`packages/domain`, 100% coverage): payload classification, option selection, transform context
- [x] Integration tests (Vitest, `apps/backend`): decoder on generated images, request equality, the three call-site wirings, the write, read, enrich and correction paths on the local database
- [x] Infrastructure tests: switch on the AI processor only, external-module and asset tests
- [x] E2E tests: none (no user flow changes; the Register button for a `QR` row is the existing one of Stories 12.5a and 12.6)
- [x] Local paired memory measurement recorded (AC 14)

## Deliverables Checklist

- [x] `classifyQrPayload` and `selectQrRegistrationOptions` with tests
- [x] `decode-qr-codes.ts`, the switch, the builder hook and the wiring (single-request path and preview)
- [x] CDK env line, external-module entry and `.wasm` asset copy, with tests
- [x] The cause document and the four infra docs; AD-57 and PRD marks lifted only for what is built
- [x] The fixture generator and the recorded paired measurement
- [x] `Legal docs: no change` (or the four files updated) in the Completion Notes

## Out of Scope

- **Passing the memory gate.** The gate is the owner's, before merge (point 1 documented here, point 2 read after release by the root session, point 3 built here). No claim that it passed; no change of the Lambda's memory size, of the downscale cap or of the switch default to make a number fit.
- **Feeding decoded links to the `sharedLink` dedup clue** (AD-30 Rule 7): proposed follow-up backlog row "feed decoded QR links to the sharedLink clue" (needs a decision on storing them in `events.links` and the dedup diagram change).
- **A model-written label for a QR** (prompt and schema change, Story 11.2 replay gate, new fingerprint): proposed follow-up row.
- **Decoding in the stepped (cursor) extraction path, on slides beyond the carousel cap, in the non-preview manual extraction and in a backfill of stored events** (no image is re-fetched for old events; a one-off decode backfill would be its own story with its own cost and memory review).
- **Removing a `QR` row when a re-extract no longer finds the code** (same as an `IMAGE` row today).
- **Other barcode kinds, OCR of printed URLs, reading numbers from images** (Story 12.8 reads captions only; findings 11.24 decided no OCR story).
- **Resolving shorteners or fetching a decoded URL**, any UI change, any GraphQL change, any migration.
- **Reading production logs or calling AWS** (root session only).

## Definition of Done

- [x] AC satisfaction (every AC above; AC 14's figures are the dev's local measurement and the sentence that the gate is not claimed is present)
- [x] Required tests passing (domain 100% gate, backend, infrastructure; request-lock and fingerprint tests unedited and green)
- [x] Lint and type checks passing for touched packages (`packages/domain`, `apps/backend`, `apps/infrastructure`)
- [x] Accessibility: not applicable (the story touches no navbar, event list or event detail code and adds no control or popup)
- [x] Docs of AC 15 updated in the same change; legal check recorded

## Completion Status

- [x] Implemented 2026-12-30 and set to `review`. The code, tests, docs and the local paired measurement are done. **The memory gate is not claimed:** it is the owner's, before merge (point 1 written, point 2 read from the production logs after release by the root session, point 3 built here with the local figures below). `QR_DECODE_ENABLED` is `false` in the CDK stack; the owner turns it on after the merge.
- [x] **Done (owner, 2026-12-30).** The owner accepted the pre-merge memory gate (the local paired measurement on the synthetic set), PR 578 was merged, and the owner had `QR_DECODE_ENABLED` set to `true`; the AI-processor Lambda carried it from 2026-12-29T23:53:44Z. **The post-release memory check (gate point 2, below 1638 MB) was NOT read yet when the owner marked the story done:** it is still open for the root session, and the switch goes off if it fails.

## Dev Agent Record

### Agent Model Used

claude-sonnet-5-5 (story creation and implementation, 2026-12-30)

### Debug Log References

- Domain: `run-check --kind test --filter @festgrid/domain` passed (100% lines, statements, functions and branches), `pnpm coverage:badge` wrote 100%.
- `zxing-wasm` 3.1.9 (published 2026-12-11, 19 days before use) was checked against the registry (`npm view zxing-wasm version time`) and proven under Node 22.13 on a generated QR before use; the writer and reader both run offline with a `wasmBinary` override (the library's default fetches the `.wasm` from a CDN, which the code and the tests never rely on). Bundled form: the AI-processor esbuild bundle inlines it (`index.js` 10.1 MB) and the asset test finds `zxing_reader.wasm` next to it.
- Full unfiltered `run-check --kind test --timeout-ms 5400000` (606 s): domain, shared packages, ui and the QR tests passed; **39 failures, none in code this story touched**, all of them the known local Windows false failures (CRLF checkout) or unrelated: 13 `[infrastructure] CI wiring` tests and 22 `[backend]` workflow text tests read `.github/workflows/*.yml` as CRLF (verified: with `ci.yml` stripped of this story's two lines the same 13 still fail; with the HEAD (LF) copy all 18 pass), and 2 `[web]` tests (the locale-formatter banner test fails alone too and `apps/web` is untouched; the consent-gate test passed when rerun alone). CI (Linux, Node 24) judges.
- `run-check --kind lint` (unfiltered): ALL LINT TASKS PASSED (8 of 8).
- `run-check --kind build` (unfiltered): 6 of 8 tasks, the one diagnostic is `scripts/run-tests-with-row-count-ratchet.ts(18,10): Module "node:fs" has no exported member "globSync"`: a file this story did not touch, local Node is 22.13.1 (`globSync` exists from 22.17; CI pins Node 24). `tsc` reports no other error in `apps/backend`. The build's codegen touched four generated or public files, reverted: `apps/backend/src/generated/resolvers-types.ts`, `apps/web/src/generated/graphql.ts`, `apps/web/public/maplibre-gl-shared.mjs`, `maplibre-gl-worker.mjs` (the GraphQL codegen output does not change, as the story requires).
- Infrastructure: the whole suite exceeds `run-check`'s timeout here (it bundles dozens of stacks), so the files and tests this story touches were run directly: `lambda-sharp-isolation.test.ts` 16 of 16, and `festgrid-backend-stack.test.ts` filtered to the new switch test and the asset test, 2 of 2.
- Request lock: `build-gemini-request.request-lock.test.ts`, `extraction-fingerprint.ratchet.test.ts` and `extraction-fingerprints.ts` are unedited and pass in the backend run.

### Completion Notes List

- **What was built.** Domain: `classifyQrPayload` (+ `countQrPayloadKinds`, the payment lists) and `selectQrRegistrationOptions` (`packages/domain/src/events/`), `LinkRegistrationOptionDraft.source` widened to `QR`, `transformGeminiResponseToEventInfo` takes `decodedQrPayloads` and appends the QR drafts after the caption links and phones (the `registrationOptions` override still wins, including `[]`). Backend: `decode-qr-codes.ts` (downscaled greyscale copy, QR only, 4 symbols, sequential, fail open, seam, per-post session with the one counts line), the opt-in `qrDecode` option and `decodedQrPayloads` result of `buildGeminiExtractionRequest` (a dynamic import, decode right after each fetch and before the blur, in its own `try`), `env.qrDecodeEnabled`, wiring into `processAiJob` and the re-extract preview, `QR_DECODE_ENABLED` for the replay gate tool, `make-qr-memory-fixtures.ts`. Infrastructure: the CDK env line (`'false'` default, AI processor only), `zxing-wasm` on the external list, the `.wasm` copy in the afterBundling script, tests, and the `QR_DECODE_ENABLED` variable passed by `ci.yml` beside `TIER_MERGE_ENABLED` (needed so the owner can turn it on through the repository variable; not in the story's file plan).
- **Where the story's text and the code differ (AC wording not changed).** (1) AC 5's input shape: the function takes `links` (the model-read links) and the picked drafts as a third field `existing`. (2) AC 3's "greyscale copy": the reader takes RGBA, so the 1-channel greyscale copy is expanded to a short-lived RGBA buffer (about 4 MB at the 1024 px cap instead of 1 MB). (3) AC 3's "time budget": the WebAssembly read cannot be interrupted, so `QR_DECODE_TIME_BUDGET_MS` (8 s) is checked after the call: an image over it has its result discarded and no further image of that post is decoded. (4) A post that `processAiJob` continues in steps (`CURSOR_EXTRACTION_ENABLED` and slides beyond the cap) is decoded (the builder cannot know yet) but its payloads are not passed on: it attaches none, as AC 10 requires for the stepped path. (5) AC 12's counts line counts `decoded` as the symbols read.
- **Reader check (AC 8).** `registration-primary.ts`, `use-registration-contact-options.ts`, `EventDetailWrapper.tsx` and `reextract-preview-result.tsx` never read `source`; no reader hides the host for any source. A `QR` row reads with host, `destinationKind` and `lowConfidence: true`, no URL (test added).
- **Local paired memory measurement (AC 14), as measured.** Synthetic set of 6 posts, 20 images at real grid sizes (1080 x 1350 slides, two 12 MP photographs, a 10-slide post, codes at several sizes, some images and a post with no code), made by `apps/backend/scripts/make-qr-memory-fixtures.ts` outside the checkout. The tool's own `freeze`, then `run --no-model --allow-identical-arms --repeats 3 --memory-label qr-off|qr-on` (each arm in its own process, face blur on as in production) and `memory-compare --max-ratio 1.10`. Node v22.13.1, win32. Three pairs: peak RSS without / with decoding **503 / 491 MB (ratio 0.975)**, **491 / 512 MB (1.042)**, **504 / 514 MB (1.019)**, all within 1.10; per-post build peaks 447 to 503 MB without and 460 to 491 MB with; `face-blur-mem` `maxRssMb` per run 493 to 521 MB and `arrayBuffersMb` at most 33 without and 29 with. The face detector's heap dominates these peaks, so the pair shows no decoder effect above a few percent of noise on this set; it says nothing about the real photos behind the production peak. **This is the dev's local measurement; the gate (replay of the owner's set, point 2 after release) is the owner's and is not claimed.** The ratio never exceeded 1.10; no constant, memory size or default was tuned. Unzipped size of the AI-processor asset: **37.2 MB** (limit 250 MB), `index.js` 10.1 MB, `zxing_reader.wasm` 936 KB; `memorySize` 2048 and timeout 300 unchanged.
- **Docs and marks.** Cause document `docs/infrastructure/incidents/2026-12-30-ai-processor-out-of-memory.md` (evidence of the decisions file only, "inference, not a proof" kept, post-release fields and the 1638 MB line named); `architecture-diagram.md` (diagram node and a tech-stack row), `high-level-overview.md`, `2-backend.md` (the step, switch, gate and the figures above), `extraction-accuracy-eval.md`; AD-57 Rule 4 and the PRD FR134 paragraph carry a "BUILT behind a switch" mark and keep the gate text; one sentence in `backend-database.md` (the single decode seam, never in the stepped path or correction job). `project-context.md` did not mention QR as unbuilt: unchanged.
- **Verification Plan commands** (the story's own): domain tests with the 100% gate, decoder tests on generated images and failure paths, builder tests (request equality, opt-in, fail open), `processAiJob` and preview wiring tests, write, read and enrich tests on the local database, CDK stack tests, request-lock and fingerprint tests unedited: all run and green as listed in the Debug Log (the infrastructure ones directly, see above). Backend full-suite failures are only the CRLF and environment ones named there.
- **Process notes.** `freeze` was needed before `run --no-model` (the tool refuses otherwise) and `--allow-identical-arms` because the memory pair compares no prompts; both are the tool's own documented steps. Two lockfile hunks of unrelated `nuqs` lines that `pnpm add` rewrote were reverted by hand, so `pnpm-lock.yaml` holds only the `zxing-wasm` entries. The first draft of the fixture script deleted its target folder on an error; it was rewritten before any run to create files only in a new or empty folder.
- **Legal docs: no change.** Re-checked against CLAUDE.md section 8: decoding runs in our own Lambda on images already fetched for extraction; no new vendor, model, personal data, table, column, cookie, analytics event or retention change; a decoded string that is not a usable link is discarded unstored.

### File List

**New**
- `packages/domain/src/events/classify-qr-payload.ts`, `classify-qr-payload.test.ts`
- `packages/domain/src/events/select-qr-registration-options.ts`, `select-qr-registration-options.test.ts`
- `apps/backend/src/lib/ai-processor/decode-qr-codes.ts`, `decode-qr-codes.test.ts`
- `apps/backend/src/lib/ai-processor/build-gemini-request.qr-decode.test.ts`
- `apps/backend/src/lib/ai-processor/process-ai-job.qr-decode.test.ts`
- `apps/backend/src/lib/ai-processor/extract-events-with-gemini.qr-decode.test.ts`
- `apps/backend/src/lib/ai-processor/build-reextraction-preview.qr-decode.test.ts`
- `apps/backend/src/lib/test-support/make-qr-image.ts`
- `apps/backend/scripts/make-qr-memory-fixtures.ts`
- `docs/infrastructure/incidents/2026-12-30-ai-processor-out-of-memory.md`

**Modified**
- `packages/domain/src/events/index.ts`, `select-registration-options.ts`, `transform-gemini-response-to-event-info.ts`, `transform-gemini-response-to-event-info.test.ts`
- `apps/backend/src/env.ts`
- `apps/backend/src/lib/ai-processor/build-gemini-request.ts`, `process-ai-job.ts`, `build-extracted-event-message.ts`, `extract-events-with-gemini.ts`, `generate-reextraction-preview.ts`, `build-reextraction-preview.ts`
- `apps/backend/src/lib/ai-processor/rehost-post-image.test.ts`, `upload-face-blur-thumbnail.test.ts` (the `qrDecodeEnabled` field of their env literals)
- `apps/backend/src/lib/ai-gateway/extraction-replay-gate-run.ts`, `extraction-replay-gate-run.test.ts`
- `apps/backend/src/lib/events/registration-options.test.ts`, `apps/backend/src/lib/ingestor/process-ingestion-job.registration-options.test.ts`, `apps/backend/src/schema/registration-options.read.test.ts`
- `apps/backend/package.json`, `pnpm-lock.yaml` (`zxing-wasm` 3.1.9, exact)
- `apps/infrastructure/lib/festgrid-backend-stack.ts`, `festgrid-backend-stack.test.ts`, `lambda-sharp-isolation.test.ts`, `apps/infrastructure/scripts/bundle-ai-processor-face-detection-assets.cjs`
- `.github/workflows/ci.yml` (the `QR_DECODE_ENABLED` variable passed to the deploy)
- `docs/infrastructure/2-backend.md`, `architecture-diagram.md`, `high-level-overview.md`, `extraction-accuracy-eval.md`
- `_bmad-output/planning-artifacts/festgrid-architecture-spine.md` (AD-57 Rule 4 mark), `_bmad-output/planning-artifacts/prds/festgrid-prd-2026-07-10-2047/prd.md` (FR134 mark), `_bmad-output/project-rules/backend-database.md`
- `_bmad-output/implementation-artifacts/12-2-decode-qr-codes-into-registration-links-behind-the-memory-gate.md`, `_bmad-output/implementation-artifacts/sprint-status.yaml`

### Change Log

- 2026-12-30: Story 12.2 implemented behind `QR_DECODE_ENABLED` (off by default): pure domain rules, the decoder and its bundling, the builder hook, the `processAiJob` and re-extract preview wiring, the replay gate tool's decode option, the fixture generator, the local paired memory measurement (three pairs, ratios 0.975, 1.042, 1.019), the cause document and the infra docs, the AD-57 and FR134 marks. The memory gate is not claimed. Status set to `review`.

### Review Findings

Code review 2026-12-30 (Blind Hunter, Edge Case Hunter, Acceptance Auditor; diff `70b6e40a4..HEAD`). No AC is violated. 0 decision-needed, 3 patch, 0 defer, 17 dismissed as noise or by design (the stepped-path decode that is thrown away is dismissed because the cursor path is off in production; `ci.yml` carries the two-line `QR_DECODE_ENABLED` pass-through, which the owner should know about when merging).

- [x] [Review][Patch] QR decode can eat the time the face blur needs: `createQrDecodeSession.decodeImage` only skips when remaining time is below `faceBlurMinRemainingTimeMs`, but one decode may then take up to `QR_DECODE_TIME_BUDGET_MS` (8 s), after which the blur's own check fails closed and drops slides from the request. Skip the decode when remaining time is below `faceBlurMinRemainingTimeMs + QR_DECODE_TIME_BUDGET_MS`, and add a test. [apps/backend/src/lib/ai-processor/decode-qr-codes.ts:151]
- [x] [Review][Patch] The AD-57 Rule 4 and FR134 "BUILT behind a switch" notes sit in front of unchanged text that still says a decoded link feeds AD-30 Rule 7 as a `sharedLink` clue and that a code is paired with its nearby label. Both are decided as not built here (label reused from a model-read link only, else null). Say so in the note; change nothing else. [_bmad-output/planning-artifacts/festgrid-architecture-spine.md:4145, _bmad-output/planning-artifacts/prds/festgrid-prd-2026-07-10-2047/prd.md:415]
- [x] [Review][Patch] The File List above names `docs/badges/domain-coverage.json` as modified, but the commit does not touch it (coverage stayed at 100%). Remove the entry. [this file, File List]
