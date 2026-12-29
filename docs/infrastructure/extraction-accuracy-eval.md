# Extraction accuracy eval

Scores event extraction field by field against hand-labelled posts, over repeated runs, with a baseline and a noise band.
Backlog: IDEA-261111-5cc. Spec: `_bmad-output/implementation-artifacts/spec-extraction-accuracy-eval.md`.

## What it measures

Each labelled post is sent through the production request builder (`buildGeminiExtractionRequest`) and gateway client, N times
(default 3), then through the same post-answer step as the pipeline (JSON parse, `stripMalformedLocationKeywords`, schema
validation). A pure scorer in `packages/domain/src/extraction-eval/` compares each answer with the label:

| Field | Pass when |
|---|---|
| `groupingReason` | equals the label (skipped for a non-event post) |
| `eventCount` | model event count equals the labelled count |
| `eventName` | the normalized name equals the label's, or one is the other's whole words ("Turnamen Contoh" in "Turnamen Contoh Cabang 1", but "Fest" is not in "Festival"); a labelled event the model did not produce counts once as a miss |
| `startDate`, `endDate`, `startTime`, `endTime` | per labelled schedule, matched by start date; only fields the label states are scored |
| `location` | every word of the labelled place appears in the model's location (normalized text, no geocoding) |
| `ticket` | digits of the price match a schedule price; for `free: true`, every schedule is free: a price of 0, an explicit free word ("gratis", "free") or no price at all. Other text without a digit ("TBA", "Info via DM") is not free, and an event with no schedule cannot be free |
| `categoriesPrecision`, `categoriesRecall` | share of model categories that are right, and of labelled ones found |
| `performers` | share of labelled performers found |

Events are matched in three passes, each event used once: the same normalized name **and** earliest start date (so two events
called "Workshop" on different days pair correctly whatever order the model returns them in), then the same name alone, then the
same earliest start date alone (the model renamed the event). Names keep letters and digits of every script. Per-event fields are scored over matched events only, so a
fold of 7 labelled events into 1 reports `count_mismatch` (event count and grouping fail) instead of zero on everything.
Extra model events are reported, not scored. Location keywords are not scored (a separate call fills them).

Scope: the eval scores the **first** extraction call of a post, with every labelled slide sent. It does not replay the pipeline's
stepped extraction (AD-49: an at-risk answer is split in half and retried) or its per-call event cap, so a post the pipeline would
recover through a split shows up here as `truncated` or `count_mismatch`.

Outcomes that are not a wrong answer are reported apart and never lower a pass-rate: `truncated` (finish reason `MAX_TOKENS` or
unparseable/invalid JSON) and `unavailable` (429/503 after the retry cap, a spent daily quota, or a post whose labelled images
could not all be sent: the production builder falls back to a text-only request when an image fetch fails, so the runner makes
no call for that post and says so, instead of booking a harness fault as a wrong extraction).

An answer that fails JSON parsing or schema validation is classed as truncated, so it leaves every field pass-rate. To keep a
change that breaks the output visible, the baseline stores the **truncated rate** (truncated runs as a share of answered runs)
and the report flags a rise beyond the noise floor. A run with no scorable answer at all says "No field had data" instead of
"nothing dropped".

### Image blurring

The eval mirrors production's default (AD-28: faces are blurred before an image goes to the model). It follows the same switch,
`BLUR_FACES_BEFORE_AI` (on unless set to false), and passes `blurFacesBeforeAi` to the request builder exactly as the pipeline
does, so the model reads the same pixels as in production and a labelled photo of a real person is never sent unblurred.

- **Owner opt-in is not simulated.** Production looks it up in the database (`resolvePostPublisherOptIn`); the eval never opens a
  database, so every post is treated like one from an account that has **not** opted in, which is production's default and the
  stricter side.
- **It fails closed.** An image the blur cannot process is not sent. The post then makes no call and is reported `unavailable`
  (the same rule as an unreadable image), never scored on a text-only request.
- The blur runs in-process (a WASM face detector and `sharp`): no database and no AWS are needed.
- **The synthetic set has no faces** (blank placeholder images), so on it the blur finds nothing and changes nothing. It matters
  for the real labelled set (slice B).

## Reading the report

The table gives one pass-rate per field (mean over posts of the mean over answered runs). With a baseline it adds the baseline,
the delta in points, the noise band and a status:

- **noise band** = 2 x the standard deviation of the per-run aggregates (the repeats), never below 15 points and never above
  50. A field is `flagged` only when it fell by more than its band; one flipped run never flags. Flagged fields list the posts
  that changed. The numbers are a **starting value, to tune after the first real baseline**. The floor is the
  `--noise-floor <points>` flag (default 15, from `DEFAULT_NOISE_FLOOR`); the multiplier `NOISE_BAND_SIGMAS` (2) and the cap
  `MAX_NOISE_BAND` (0.5) are constants in `packages/domain/src/extraction-eval/aggregate.ts`. The cap exists because a band
  above 100 points could never be exceeded, so such a field would never be checked.
- **Posts present in both the run and the baseline** are the only ones whose pass-rates are compared. A post added since the
  baseline (reported as "New posts") or dropped from the set ("Posts in the baseline but not in this run") cannot move a field;
  the table's Pass-rate column is the whole run, Baseline and Delta are over the posts in both.
- With **one run per post** the spread is 0, so a drop cannot be told from noise: a field that fell beyond the floor shows as
  `single_run`, not `flagged`, and the report says to use `--runs 3` or more.
- The spread is measured only over posts that answered **every** run, and for a field only over posts that have a score for it
  in every run: a post that dropped out of some runs (truncated, quota)
  would change the mix of posts between runs, and that change would be counted as model noise. Runs are lined up by their real
  run number. With no post complete, the band is the floor.
- `improved`, `ok`, `new` (field or post absent from the baseline), `no_data`.

**Outcomes and count_mismatch detail.** Under "Outcomes" each post with a truncated or unavailable run, a `count_mismatch`, a
labelled event the model never produced, or an extra model event is listed, because the per-field rates alone hide these (a
fold of 7 events into 1 shows `eventName` 14 %, not which six events went missing). The detail lines are:

- `Labelled events missing (runs missed of N)`: the labelled events with no model counterpart, by their position in the label
  (`#2`, `#4`), with the number of answered runs in which each was missed.
- `Extra model events (reported, not scored)`: how many events the model added that match no labelled event.

Event names are left out by default, because the report goes to the job summary of a public repo and the names come from the
private labelled set. Pass `--show-names` on a local run to print them (and to keep them in the `--json` file; without the flag
the JSON shows `(hidden)`).

The eval never fails a merge. Live runs are non-deterministic and use real quota (AD-44 Rule 10).

## Running it

```bash
# Offline: score recorded answers (no network, no key). The synthetic set:
F=apps/backend/scripts/fixtures/extraction-eval-synthetic
pnpm --filter backend exec tsx scripts/run-extraction-accuracy-eval.ts --dir $F --replay $F/recorded.json

# Live (needs a labelled dir and a key): records raw answers, then scores
EXTRACTION_EVAL_DIR=/path/to/labelled EXTRACTION_EVAL_GEMINI_API_KEY=... \
  pnpm --filter backend exec tsx scripts/run-extraction-accuracy-eval.ts --runs 3 --record recorded.json
```

Options: `--only <postId>`, `--baseline <file>` (default `<dir>/baseline.json`), `--write-baseline <file>`, `--json <file>`,
`--interval-ms` (default 5000; a whole number of milliseconds, an empty variable counts as unset), `--runs N` (default 3), `--noise-floor <points>` (default 15), `--show-names`. Exit codes: a score, however low, exits 0. The eval exits **1** when it cannot run, so a typo is never read as a pass, and
writes one "did not run, this is not a pass" line to the job summary: no labelled directory configured, a directory that does not
exist, a directory with no `<postId>/label.json` (a nested bucket prefix, say), an unreadable label (the message names the file
and never quotes it), or a live run in which no call got an answer (quota spent, 429/503 on every call, unreadable images, as in
the golden-prompt eval). A live run with no Gemini key says so and exits 0. Replay of the synthetic set gives, by
hand calculation: groupingReason 83 %, eventCount 88 %, eventName 89 %, startDate/startTime/endTime/categories 100 %,
location 67 %, ticket 83 %, performers 75 %, endDate n/a; 10 scored runs, 1 truncated, 1 unavailable, 1 `count_mismatch`.

## Variables and secrets

| Name | Where | Purpose | Required |
|---|---|---|---|
| `EXTRACTION_EVAL_DIR` | env (runner) | Folder of `<postId>/label.json` posts; the same as `--dir` | One of the two for any run |
| `EXTRACTION_EVAL_GEMINI_API_KEY` | env / workflow secret | Gemini key for the live run | Live only (the replay gate reads this one only, never `SYSTEM_GEMINI_API_KEY`) |
| `SYSTEM_GEMINI_API_KEY` | env | Fallback key when the line above is unset | Optional |
| `EXTRACTION_EVAL_MIN_INTERVAL_MS` | env | Pause between live calls, default 5000 (the system key returns 429 when called quickly) | Optional |
| `GEMINI_MODEL` | env | Model for the live run; default `gemini-3.5-flash-lite` (see below) | Optional |
| `GEMINI_MAX_OUTPUT_TOKENS` | env | Read by the production request builder as the fallback cap, default 8192. The main call's production variant carries its own `maxOutputTokens` of 8192 (Story 11.4) and that value wins, so this variable no longer changes the main call; it still caps any request whose variant names none | Optional |
| `BLUR_FACES_BEFORE_AI` | env | The production switch for blurring faces before the model sees an image; the eval follows it (on unless `false`) | Optional |
| `EXTRACTION_EVAL_S3_URI` | workflow secret | `s3://bucket/prefix` of the private labelled set | Live path in CI only |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION` | workflow secrets | Read access to that store | Live path in CI only |
| `GITHUB_STEP_SUMMARY` | set by GitHub Actions | The runner appends the report there | Automatic |
| `BACKEND_PORT`, `DATABASE_URL` | env (set by the workflow and the runner) | Placeholders: backend modules read them at load; the eval never queries a database | Automatic |

Without the CI secrets the workflow replays the synthetic set and writes the reason into the job summary. Where the labelled
set itself is stored (the private S3 bucket or another store) is still a maintainer decision (slice B); nothing from it may be
committed here.

### Which model is scored

`GEMINI_MODEL` is **not pinned** to a versioned release: `apps/backend/src/env.ts` defaults it to `gemini-3.5-flash-lite`, with
no date or version suffix, so the name may be an alias whose behaviour changes behind the same string. The gateway client does
not return the model version the API reports (the result carries only the text, finish reason, block reason and usage), so the
report and the baseline record the **configured** string. That is why the weekly run exists: it catches drift behind an
unchanged name. When a baseline moves with the same model string and the same prompt hash, suspect the alias first.

## Adding a labelled post

One folder per post, named by its `postId`: `<postId>/label.json` plus the image files it lists (file names only, no folders).
`label.json` is validated at load (`parseLabelledPost`). **For a real labelled set use an opaque `postId`** (`p001`, `p002`),
not a platform shortcode or any id that identifies a real post: post ids appear in the job summary and the log of this public
repo. Keep the mapping from opaque id to real post in the private store.

```json
{
  "postId": "syn-single", "caption": "...", "images": ["cover.png"], "publishedAt": "2026-02-20T08:00:00Z",
  "ownerUsername": "optional", "groupingReason": "single-event",
  "events": [{ "eventName": "...", "location": "optional", "ticketPrice": "75000", "free": false,
               "categories": ["MUSIC"], "performers": ["..."],
               "schedules": [{ "eventStartDate": "2026-03-01", "eventStartTime": "19:00", "eventEndTime": "22:00" }] }]
}
```

Leave a field out to leave it unscored. `ticketPrice` must contain a digit (use `free: true` for a free event; leave it out
when the price is unknown). `events: []` marks a non-event post. Image files should be PNG, JPEG, WebP or GIF; any other
extension is served without an image type and the post is skipped as `unavailable`. Verify the label by hand against the images.

## Reviewing draft labels (slice B)

Slice B needs a labelled set of real posts. A separate session exported 65 real production posts as **draft** labels to a private
S3 bucket: the draft is what production extracted, so it can be wrong, and nothing in it is a label until a person has checked it
against the images. `apps/backend/scripts/review-extraction-drafts.ts` is the local tool for that check. It is for **human eyes
only**: it sends nothing to any AI service (the eval runner blurs faces before the model; this tool shows the real images), it
makes no request except the `aws` CLI calls to the bucket you name, and it never touches production, secrets or workflows.

### Where things are (placeholders; the real bucket name is not in this repo)

| Prefix | What is there | Who reads it |
|---|---|---|
| `s3://<bucket>/extraction-eval-drafts/<postId>/` | `label.json` (UNVERIFIED draft, the runner's `LabelledPost` shape), `draft.json` (provenance: `stratum`, `sourcePostId`, `postUrl`, `extractedEventCount`, `extractionAuditRows`, `imagesAvailable`, `imagesFetched`, `extractedBeforeCursorPath`, `rescrape`, `status`), the images (`cover.*`, `slide-N.*`) | the maintainer, through this tool |
| `s3://<bucket>/extraction-eval/<postId>/` | verified `label.json` and the images **only** | the eval workflow (its reader key cannot see the drafts prefix) |

`draft.json` holds the real post URL and id, so the tool never uploads it.

### Running it

You need the `aws` CLI signed in with your own credentials (`aws sso login`, or `AWS_PROFILE`); the tool never reads them. Those
credentials need: list and read on `extraction-eval-drafts/`, write on `extraction-eval/`, and list on the bucket (without
`s3:ListBucket` a missing key answers 403, which the tool treats as an error, not as "not verified yet").

```bash
pnpm --filter backend exec tsx scripts/review-extraction-drafts.ts --bucket <bucket>
# or: EXTRACTION_EVAL_REVIEW_BUCKET=<bucket> pnpm --filter backend exec tsx scripts/review-extraction-drafts.ts
```

It copies the drafts to a working directory (default `~/.extraction-eval-review`, change with `--work-dir`; it refuses a folder
inside the git checkout), starts a server on `127.0.0.1` and prints an address with a random secret in the path. Open it in a
browser; stop with Ctrl+C. Later runs reuse the local copy and your saved work (a download that was interrupted is repeated, because the copy is only
marked complete when it finished); `--refresh` downloads the drafts again (your edits and progress are kept; an edit is shown over
the new draft, so check a post you had edited). If `progress.json` is damaged or has invalid entries, the tool keeps a
`progress.json.bak-<time>` copy before it writes a new one. `--port N` fixes the port. To rehearse with synthetic data and no AWS, point `--local-bucket <dir>` at a
folder laid out like the bucket.

The working directory holds the draft copies (`drafts/`), your work in progress (`edits/<postId>.json`), what was uploaded
(`verified/<postId>/`) and `progress.json`, the record of which posts are verified, skipped or flagged. It holds real posts:
keep it out of the repository and out of any shared folder.

### The review flow

1. **List.** Every draft with its stratum, image count, event count, status and flags; filter by status, flag or stratum.
   "Open the first pending post" starts the work.
2. **One post at a time.** The caption and every image on the left, the structured draft on the right. Compare each field with
   the images, not only the caption: prices and dates are often only in a slide. You can change the grouping reason, add or remove
   events and schedules, and edit every event and schedule field. An empty optional field means "not stated" and is left unscored.
   The input of the extraction (caption, images, publish date, owner) is fixed: the eval must send the model exactly what
   production saw, so those cannot be edited here.
3. **Save edits** keeps your work on this computer. **Reset to the draft** throws it away (and clears a damaged saved edit).
   **Skip** and **Flag for later** save any unsaved edits first, record the post (with an optional note) and move to the next
   pending one. Leaving a post by any other link asks before discarding unsaved typing. A verified post cannot be skipped or
   flagged; if you save a change to it, it goes back to pending ("edited since it was verified") until you verify it again. The
   label already uploaded stays in the store (and so in CI) until then.
4. **Verify and upload** re-checks the label with `parseLabelledPost` (the runner's own parser) and the production category list,
   writes the verified `label.json` and the images to `extraction-eval/<postId>/`, and marks the post verified. A problem is
   reported by field name and nothing is uploaded. If a verified label for the post already exists in the store, the tool asks
   before overwriting it; a failed check of that (no permission, expired sign-in) is an error, never treated as "not there".
   The images are uploaded first and `label.json` last, so a failed upload never leaves a label without its images. An upload
   never deletes: after an overwrite that dropped an image, the old file stays under the prefix, which is harmless (the runner reads
   only the images the label names).

### Flags

| Flag | Raised when | What to do |
|---|---|---|
| `possible_miss` | 0 events and 6 or more images | A real event may be hidden in a slide: look at every image before accepting "not an event" |
| `chain` | the post had more than one extraction pass (`extractionAuditRows` > 1) | The draft is the result of several calls; see "What the first-call eval cannot score" |
| `before_cursor_path` | `extractedBeforeCursorPath` | The event list was extracted before the chain logic existed and is probably incomplete |
| `many_schedules` | an event with more than 3 schedules | Check the schedule list against the caption; a date list is one schedule per date (prompt rule 4c) |
| `price_missing` | an event with no `ticketPrice` that is not marked `free` | Find the price in the images, mark it free, or leave it unstated on purpose. The drafts never set `free`, so this fires for most events, free ones included: read it as a to-do, not as an error. Mark a free event `free` |

### What the first-call eval cannot score (IDEA-261111-9ch)

The eval scores the **first** extraction call of a post. Production extracts long posts in steps, so these cannot be scored
completely yet, however carefully they are labelled:

- **Cursor chains** (4 posts) and **roundups** (14 posts, most affected): the draft event list is likely incomplete, especially
  where `before_cursor_path` is set. Label the whole post if you can, but expect the first call to return only part of it and
  the event count and per-event scores to read low. Do not tune the prompt against these numbers.
- **Big carousels** (the 15 to 20 image posts in the single-event and separate-events strata) go to the model as one request; a
  weak result there may be the request size, not the prompt.
- **Non-events** (4 posts with 11 to 17 images and no events) are possible misses: check every image before verifying.

Until a whole-chain score exists (IDEA-261111-9ch), read these strata separately from the rest and treat them as a trend, not a
gate. The first baseline is run with `--runs 3` after the labels are verified.

## Where the baseline lives

`--baseline <file>` defaults to `<labelled dir>/baseline.json`. For a real run the labelled dir is the private set, so the real
baseline is a file at the **root of the private set** (next to the `<postId>/` folders), written with `--write-baseline` after a
reviewed run. It is not committed to this repo; only the synthetic set's `baseline.json` is. Without a `baseline.json` in the set
the report has no comparison and says so.

## The public-repo rule

This repository is public. Never commit real images, real captions, or anything with personal contact data (a phone number, a
`wa.me` link, an e-mail, a face). Only the SYNTHETIC set lives here (made-up captions, generated placeholder images, invented
labels). Real labelled sets belong in a private store; the workflow fetches one only when `EXTRACTION_EVAL_S3_URI` and AWS
credentials are configured, keeps it in the runner's temp directory, and never uploads images or captions as artifacts: the
report in the job summary holds scores and post ids only (so use opaque ids for real posts, see "Adding a labelled post"). The recorded raw answers of a real run are likewise kept out of the repo.

A live run rewrites its recording after every answered call. On a hard error (a bad key, a 400) it keeps what was recorded, prints
the file name and exits 1; score the partial file with `--replay`. The default recording `./extraction-eval-recorded.json` is
git-ignored.

## The prompt hash

The report and the baseline carry a hash of the extraction instruction and the response schema. The instruction embeds each
post's own publish date, so the date is masked before hashing: the hash identifies the prompt, not the first post.

The prompt and the response schema come from an **extraction variant** (Story 11.1, AD-61): `recordLive` takes an optional
`variant` (default: the production variant, `PRODUCTION_EXTRACTION_VARIANT` in
`apps/backend/src/lib/ai-processor/production-extraction-variant.ts`). A candidate prompt has a different hash; the production hash
did not change when the seam was introduced (a test compares it with the locked request). Before any call the harness checks the
variant's structure and refuses one whose model-facing schema declares a property its own validator does not; it then logs the
schema size against production's (`variant <id>: schema ... size not proven by a live call`): reported, never refused, because
nothing offline can ask Gemini what it accepts. Score a variant's answers with `parseLikePipeline(text, variant.validationSchema)`.

## The fingerprint ratchet (Story 11.4, AD-61, FR141)

Production now sends four frozen calls: the main extraction (prompt and schema RC, `production-extraction-variant.ts`), the post-extraction call arms S and X and the per-event tier call (`post-extraction-prompts.ts`). Their system text, response schema, model ID and `maxOutputTokens` are pinned by `apps/backend/src/lib/ai-processor/extraction-fingerprint.ratchet.test.ts` against the fingerprints recorded once, with the gate reference, in `extraction-fingerprints.ts` (sha256, first 16 hex, system+schema; the main call hashes the compact `JSON.stringify` of the built request's schema for publish date 2026-12-10 and 10 events; the other calls hash the system text and `JSON.stringify(schema, null, 1)` with the placeholder event names `<event name 1>` and `<event name 2>`). The model ID is read where production reads it (`env.ts`, the `GEMINI_MODEL` default `gemini-3.5-flash-lite`); a value the deploy environment supplies is outside the repository and cannot be seen by the ratchet. **The prompt owner is the gate:** a failing ratchet means the replay gate must run and the new fingerprint be recorded in the same change; never edit a prompt or a schema to make a hash fit. The `maxOutputTokens` check reads the cap the requests really carry: the main request's value, and the S, X and tier requests built by `runPostExtractionCall` against a recording stub (S and X at 3 and at 50 location items, so the `min(8192, ...)` ceiling is covered), compared with the formula recorded in `extraction-fingerprints.ts` (S `min(8192, 2048 + 200 n) + 1500`, X `min(8192, 2048 + 200 n) + 600`, tier 1500); the constants are checked too. The check pins `MAX_EXTRACTED_EVENTS_PER_POST` and `GEMINI_MAX_OUTPUT_TOKENS` to their defaults and finds the repository from the test file, so a local or CI value and the working directory do not change the result. The test carries negative controls (a one-character change to each text and schema, the model default, each output cap constant and each request cap, up and down, must fail it). The POC scripts that produced the texts are `merge-call-v4.ts` and `tier-call-event-v3.ts` under `_bmad-output/poc/registration-extraction/`; their gitignored dumps hold the exact files the fingerprints hash.

## The replay release gate (Story 11.2, AD-61, FR141)

Every change to the extraction prompt or response schema passes this gate before it ships. It runs a candidate against the production prompt **as released**, interleaved, on a fresh set of real posts with images, and counts what the candidate loses. It is a **local tool run by the owner** (it needs the owner's Gemini key); it is not a CI job and no pull request runs it. It edits no repository file: Story 11.27 (and every later prompt story) pastes what it prints into the same pull request as the change.

```
pnpm --filter backend exec tsx scripts/run-extraction-replay-gate.ts <command> --set <gate set folder> [--out <folder>] [--history <file>] ...
```

| Command | What it does |
| --- | --- |
| `freeze` | Writes `<set>/frozen.json` (the freeze id is the hash of every `label.json` and `gate.json`, per-post hashes, the post count and the time). Refuses once a recording exists, and when a post was used by an earlier release (the message gives the count, never the posts). A second `freeze` is refused unless `--refreeze` is passed (a recording under another `--out` would not be seen); use it only when no model output of the set has been read. |
| `plan` | No key, no call. Prints the request ceiling (main calls, plus at most 4 second-call requests per post; with `--second-call-candidate`: one main request per post and run plus up to 4 second-call requests per post and run, see the paragraph below), the requests already recorded, the pre-flight (arm A proven to be the last gate's prompt, the prompt hashes, the schema size line) and whether the production second and tier calls still match the record. |
| `run` | The interleaved replay. Refuses without `frozen.json`, with a changed or stale set, with fewer than six runs (unless `--rehearsal`), without `--max-requests` (no default) or without the key. `--resume` continues the recording. With `--second-call-candidate` the loop is the one of the paragraph below. |
| `score` | Offline, from the recording and the frozen set: the verdict and the reports. |
| `release` | Prints, only for a `PASS` (or an `OWNER DECISION` the owner accepts with `--owner-accepted "<reason>"`), the new main fingerprint (`{ system: '...', schema: '...' }` and `system+schema`) and a ready `EXTRACTION_FINGERPRINT_GATE_REFERENCE` line. `--record --history <file>` appends the set and its result to the history. A rehearsal can never produce release output or append. For `--second-call-candidate` it also prints `secondS` and `secondX` and refuses `--record` unless the verdict is `PASS` or an accepted `OWNER DECISION` (see the paragraph below). |
| `memory-compare` | `--without <recording> --with <recording> [--max-ratio 1.10]`: the ratio of the two recordings' peak RSS and whether it is within the limit (exit 0, or 2 over). |

**The two arms.** Arm A is built from the request-lock fixtures **at a git ref** (`--baseline-ref`, default `origin/master`: `instruction-default.txt`, `instruction-L2.txt`, `response-schema.json`, `request-L1.json`, read with `git show`), never from the working tree: on the branch of a story that changes the prompt the working-tree "production" variant already carries the new text. Its rendered text and compact schema are hashed with the ratchet's own `fingerprintOf` and must equal `EXTRACTION_FINGERPRINTS.main` read at the same ref, or the run stops before any call (`STOP AND ASK`, both values printed). Arm B is the working-tree production variant, or `--candidate-module <file>` exporting `variant: ExtractionVariant`. Two arms with the same prompt hash are refused ("nothing to compare") unless `--allow-identical-arms` (an A/A control run for noise, said in the report). Both arms go through `checkExtractionVariant`, which now also checks that an enum value or a type of the model-facing schema is allowed at the same path of the validation schema (one direction). Both arms see the same fetched and blurred images (one request build per post; arm B's request is the same request with the three fields a variant decides) and use one model string.

**The replay** (for `--second-call-candidate` see the paragraph "Gating a change to the second call" below: one shared main request per post and run, and the second call in every run). Run-major (for run 1 to N, for each post, both arms), the arm that goes first alternating with `(run + post index)`. 429/503 retry as in `recordLive` (one shared paced call), a daily quota stops the run and keeps the recording, `unavailable` cells are retried on `--resume` and never scored as zero events. A `MAX_TOKENS` finish is an output-cap hit; an answer that does not parse or validate under its own arm's schema counts as a lost run; a 400 on arm B after arm A answered the same post in the same run is `rejected` (a gate failure); a 400 or 403 on arm A, or any such error before a first answer (a bad key), aborts and keeps the partial recording. On run 1 only, the production post-extraction call (arm S for one event, arm X then the tier call for several) runs on a copy of each arm's own first-look events, so the composer sees real tiers; the frozen prompts are never edited. `--memory-label <text>` samples process RSS every 20 ms and the heap around each request build and call; `run --no-model --memory-label <text> --repeats N` builds every post's request and records the peaks with no key and no call, into `memory-recording.json` (never the gate recording). Five unanswered calls in a row (429/503) stop the session as `INCOMPLETE`; `--resume` refuses another `--runs`, `--rehearsal`, stage-writes setting or pair of arms (prompt hashes and `maxOutputTokens`), and `score` and `release` refuse arms that differ from the recording's. `release` refuses an A/A control (two identical prompts).

**The set folder** lives outside the checkout (the tool refuses a set, history, recording or output path inside it). No real name appears here: `<postId>/label.json` is the eval's label (an opaque id), plus `<postId>/gate.json`, written **before** any model output is read:

```
{ "events": [ { "highlight": "none" | { "kinds": ["PRIZE", ...], "mustContain": ["..."] },
                "tiers": ["..."],                      // optional
                "ticketPriceInImage": "none" | "single-product" | "<digits of a ticket price visible only on an image>" } ],
  "postUrl": "..." }                                    // optional, private: only the private report prints it
```

`freeze` makes "labels first" checkable; `score` refuses a recording whose first answer is older than `frozenAt`, and an edit after a recording exists needs a new set folder. **Fresh** means never used by an earlier release: the history file (outside the repo) holds, per release, counts and hashes of the post id plus the normalised caption. The first release has no history and sets the baseline.

**The criteria (A4).** Per post, arm B's lost runs must not exceed arm A's (`--per-post-slack`, default 0; the POC's R4 used 1; a non-zero value is printed in the verdict); the same inequality pooled over the set. A run loses when it has fewer events than the label or a matched event has fewer schedules than the label. Arm B must have zero `MAX_TOKENS` finishes and zero rejections. First-look composer precision (run 1 of each arm, derived through the production path with no database: `transformGeminiResponseToEventInfo`, `buildEventInsertValues`, `buildHighlightFacts`, `composeHighlightEntries`; the stage switch set by `--stage-writes on|off` at `run`, recorded) is judged against labels of acceptable kinds plus optional must-contain fragments: **precision** is correct shown cards over shown cards, **recall** is labelled highlights produced correctly over labelled highlights, each with a 95% Wilson interval. Arm B's precision must not be below the previous release's (for `--second-call-candidate` the reference is arm A's precision on the same posts and runs; see "Gating a change to the second call" below): `pass`, `below, within noise` (the previous value lies inside arm B's interval, the owner decides) or `fail` (also when arm B shows no card at all while highlights are labelled); a card shown on a model event that matches no labelled event counts as a shown, wrong card (owner, 2026-12-22); with no earlier release, `baseline set`.

**Verdicts and exit codes.** `PASS` 0, `FAIL` 2, `OWNER DECISION` 3, `INCOMPLETE` 4 (a cell has fewer answered runs than planned, or a post was not sent in full), `STOP AND ASK` 5 (a second-call fingerprint differs, except under `--second-call-candidate`; arm A is not the last gate, labels not frozen or edited, a stale post), `REHEARSAL` 0 ("this is not a gate"), 1 the tool could not run. A pass needs every gated criterion, a frozen and fresh set and at least six runs.

**Gating a change to the second call (Story 11.39a, `--second-call-candidate`).** Without the option the tool gates the main prompt and stops (exit 5) when the second or tier call differs from the record. A change to the post-extraction (second) call is gated with the option, which is never the default and cannot be combined with `--candidate-module`, `--no-model`, `freeze` or `memory-compare`. Arm A is the second call as it stands at `--baseline-ref` (default `origin/master`): its system text and response schema are read from `post-extraction-prompts.ts` at the ref, proven equal to the `secondS`, `secondX` and `tier` fingerprints recorded at the same ref (otherwise exit 5, nothing called); arm B is the working tree. The main call is identical in both arms and is **one shared answer** per post and run (one main request, two cells with the same text); each arm then runs its second call on its own copy of that answer, in every run, in the alternating arm order, and the recording keeps each arm's events per run with their `types`, its second-call requests, output-cap hits and 400s. Only the system text and the response schema come from the ref: the code of `runPostExtractionCall` (the request contents, how an answer is read and applied) is the working tree's for both arms, so a change that only alters how an answer is applied is outside what this option measures and needs its own unit tests. The one refusal the option releases is a difference in `secondS` or `secondX` from the record; a difference in the main or the tier fingerprint, in an output cap, an arm A that is not the last gate, labels not frozen or edited and a stale post still stop the tool, and two equal second calls are refused unless `--allow-identical-arms` (an A/A control, which never releases). The request ceiling of `plan` counts one main request per post and run plus up to four second-call requests per post and run (both arms). Lost events and schedules are judged on the events after the second call, per post and pooled; arm B's output-cap hits and 400s must be zero (a `MAX_TOKENS` finish of the one shared main answer is the same text in both arms: it is a lost run for both and is not held against arm B; owner, 2026-12-29); the composer criterion compares arm B's first-look precision with **arm A's on the same posts and runs** (the same Wilson interval and three states, no previous release), and the labelled public-service precision and recall are not scored by this tool. `release` prints the new `secondS` and `secondX` next to the unchanged main line, with the reference line to record, and `--record` is refused (exit 1, nothing written) unless the verdict is `PASS` or an `OWNER DECISION` accepted with `--owner-accepted`; the history entry it appends carries no composer precision, so the next main-prompt gate still compares with the last main-prompt release. `--baseline-ref` must name a **trusted** ref (the default `origin/master`): the tool evaluates that ref's `post-extraction-prompts.ts` inside this process with `node:vm`, which is not a security sandbox, so a file from an unreviewed branch or fork could reach the Gemini key in the environment.

**The reports** (a declared second-call candidate adds a "Second call (declared second-call candidate)" section with lost events and schedules, output-cap hits, rejections and the requests used per arm, see the paragraph above). `gate-report.md` and `gate-report.json` hold counts only (post numbers `#1..#n`, per-post lost runs for both arms, cap hits, rejections, outcomes, precision and recall with intervals, requests per Pacific day, the model, both prompt hashes, the size line) and are safe to attach to a pull request. `gate-report-private.md` adds the post ids and the URLs from `gate.json` beside each index: never commit or attach it. Reported, not gated: image ticket prices missed (two or more trigger `IDEA-261124-ofm`; a price label on one product is not a ticket price), events with a missing or extra tier on multi-event posts, how many first-look events carry `coreEventName` and `activityType` (the POC figures need repeated second calls and a series labelling this tool does not run), the peak-memory pair, and the variance of performers and prize kinds across the runs.

**Owner-run steps.** (1) Write a fresh set of real posts with images and `label.json` and `gate.json` for each, composer labels included, before any model output is read; keep it outside the repo. (2) `freeze`. (3) A `--rehearsal` run on a few posts to check the plumbing and the request count (`plan` prints the ceiling). (4) `run --runs 6` (or more) with `--max-requests` sized from the ceiling, over one or more Pacific days with `--resume`. (5) `score`. (6) `release`, the owner's verdict, then `release --record`. The peak-memory pair of Story 12.2 uses `--memory-label` and `memory-compare`: since Story 12.2 the request build of this tool decodes QR codes when `QR_DECODE_ENABLED=true` (the option `qrDecode` of `runReplayGate`, default from the switch), so `run --no-model --allow-identical-arms --memory-label <text> --repeats N` with the switch off and then on, each in its own process, measures the peak with and without the decoder on a synthetic set (`apps/backend/scripts/make-qr-memory-fixtures.ts`, outside the checkout). The decoder adds nothing to the requests (the arms, prompts and recording format are unchanged) and the model is not called, so the decoder itself is not scored by this tool: this is the developer's local measurement, and the memory gate (the owner's replay of a real set, and the production logs after release) is not claimed by it.

Offline proof: the synthetic set `apps/backend/scripts/fixtures/extraction-replay-gate-synthetic/` (made-up posts, labels, `gate.json` and two recordings of both arms; its README holds the cell table the pinned numbers of `extraction-replay-gate-commands.test.ts` are calculated from).

**Month-only gate items (Story 11.34).** The gate's own labels carry no precision, so the month figures come from a separate read-only scorer, `apps/backend/scripts/score-month-from-gate-recording.ts` (pure part: `packages/domain/src/extraction-eval/month-recording-score.ts`; the gate tool is not edited). The set holds calendar and roundup posts with month-only items ("early", "mid" and "late in the month" wording included), posts with exact dates only (also ones that look like calendars but give a day for each item), multi-event and single-event posts, and roundup posts with a list of regular events (daily and weekly items beside dated ones). Next to `label.json` and `gate.json`, in the set folder and outside the checkout, the owner writes one private `month-labels.json` **before any model output is read**: per post id a list of items `{ "name": "<the event's name>", "kind": "exact-day" | "month-only" | "recurring-daily-weekly" | "other", "startDate": "YYYY-MM-DD" (optional) }`; the matcher is the eval's own (`matchEvents`). Run it with `--recording <set-or-out>/gate-recording.json --labels <set>/month-labels.json`: it refuses a path inside the checkout or a repeated flag, runs `applyMonthPrecision` over each answered run, and prints counts and `#n` post numbers only. **Gated** (arm B, with the tool's verdict `PASS`): no item labelled with an exact day returned as `month` in a majority of runs (the line `EXACT-DAY ITEM RETURNED AS MONTH IN A MAJORITY OF RUNS: n item(s)` must say 0). Directly under it, `EXACT-DAY ITEM NOT MATCHED IN A MAJORITY OF RUNS: n item(s)` lists the exact-day items that matched no model event in most runs: for those the 0 above says nothing, so read them against the private labels first. The gated line counts `datePrecision: "month"` **as the model returned it** (the raw answer, before `applyMonthPrecision`; owner decision 2026-12-25), so a model that marks an exact-day item `month` is seen even when the code then keeps the row as a day row (weekdays, an end date in a later month, an invalid start); the figure after the code is printed beside it ("reported, after the code") and is not gated. Items are paired with the model's events on the raw answer (the code moves a `month` row to the 1st of its month, which would break a name-plus-date pairing), and the after-code row is read at the same index. A figure is per **event**: an event with a day row and a `month` registration row counts as `month` for its item. A labelled item that matched **no** model event in a run is counted apart (per item "no event matched in n run(s)", and per arm "Exact-day item-runs with NO matched model event"), so a 0 on the gated line can be told from "nothing matched" (a naming mismatch or a wrong labels file): read that count before trusting a 0. **Reported, not gated:** the share of month-only items returned as `month` (by the model, and still `month` after the code), entries moved to `skippedItems`, the five counts of the function (`monthRows`, `monthTimeDropped`, `monthSpanKeptAsDay`, `monthWeekdaysKeptAsDay`, `monthDateInvalid`), daily or weekly items that still come back as events (target 0), and the share of month-only items on posts the model marks as continuing (the stepped path). `month-labels.json` and `gate-report-private.md` are never committed.

## Code map

The logic is in `packages/domain/src/extraction-eval/` (pure: matcher, scorers, aggregation, baseline comparison, report) and
`apps/backend/src/lib/ai-gateway/extraction-eval-run.ts` (loading, the paced live loop, retries, the exit rule). The script
`apps/backend/scripts/run-extraction-accuracy-eval.ts` is argument parsing and the report around them. Both have unit tests; one
domain test loads the committed synthetic labels, recording and baseline and asserts the numbers above, so they cannot drift.

The variant seam (Story 11.1) is in `apps/backend/src/lib/ai-processor/`: `extraction-variant.ts` (the `ExtractionVariant` type and
`buildExtractionRequestParts`), `production-extraction-variant.ts` (the production prompt, response schema and the default
variant), `extraction-variant-checks.ts` (the structure check and the size report). `build-gemini-request.request-lock.test.ts`
locks the whole production request byte for byte against `__fixtures__/extraction-request-lock/`, and
`extraction-prompt-single-place.ratchet.test.ts` fails when the prompt or schema is defined anywhere else.

The replay release gate (Story 11.2) is `packages/domain/src/extraction-eval/gate-*.ts` (pure: the plan, the labels, freshness and the freeze checks, the lost-run rule and the verdict, the composer scoring and the Wilson interval, the reported items, the report builders, the memory comparison) and, in `apps/backend/src/lib/ai-gateway/`, `gate-baseline-variant.ts` (arm A from the lock fixtures at a git ref), `gate-arms.ts` (the candidate module and the pre-flight), `gate-second-call-baseline.ts` (arm A of the second call from the ref's `post-extraction-prompts.ts`, Story 11.39a), `extraction-replay-gate-run.ts` (the replay loop), `gate-highlight.ts` and `extraction-replay-gate-score.ts` (the composer and the scoring), `gate-files.ts` (the set, the freeze, the history) and `extraction-replay-gate-commands.ts` (the commands); `createPacedCaller` in `extraction-eval-run.ts` is the one paced, retried call shared with `recordLive`. The entry point `apps/backend/scripts/run-extraction-replay-gate.ts` is the only file that imports the gateway client.

The draft review tool is `packages/domain/src/extraction-eval/draft-review.ts` (flags, preparing a verified label, the progress
record; pure and fully tested) and `apps/backend/src/lib/extraction-eval-review/` (storage through the `aws` CLI or a local
directory, the working directory, the local server and its single page), started by `apps/backend/scripts/review-extraction-drafts.ts`.
Its tests use the synthetic fixtures only.

## CI

`.github/workflows/extraction-accuracy-eval.yml`: path-filtered `pull_request` (the request builder and everything it interpolates:
`packages/domain/src/posts/**` and `events/**`, the schema, the gateway, the env, shared types, the variant modules
`apps/backend/src/lib/ai-processor/*extraction-variant*.ts` that hold the prompt, and the eval itself), weekly
schedule, `workflow_dispatch`.

**A pull request never gets the live path.** The run executes the runner and the scorer from the PR's own code, and a same-repo
PR can read repository secrets, so a changed runner could print the Gemini key or the private labelled set into the log of a
public repo. The `pull_request` run only replays the synthetic set and says so in the summary; the live eval (fetch from the
private store, paced Gemini calls) runs on `schedule` and `workflow_dispatch` only, and only when the secrets exist. Without them
it replays the synthetic set and says in the summary that no real data was scored. Scorer unit tests run on every PR in the normal domain test job. The workflow has a `concurrency` group, so only one eval runs
at a time (all live runs share one paced Gemini key); a run is never cancelled half way, and a newer run waits.

## First live verification (done 2026-11-11; the steps are kept to repeat)

Slice A was built and reviewed without a Gemini key, an S3 bucket or the merged workflow, so three things were first tested only
against stubs: a live Gemini call, the S3 fetch, and two overlapping workflow runs. **All three were run for real on
2026-11-11**:

- **Live Gemini call:** one call on one synthetic post, then 12 calls (4 posts, 3 runs each, 1m24s): every call answered, no
  truncation and no 429 at the 5 s pacing.
- **Concurrency group:** two dispatches 6 seconds apart. The second run's job was not created until the first had finished (about
  two minutes later); both succeeded and neither was cancelled.
- **S3 fetch:** rehearsed with a copy of the synthetic set, with the repository secrets set. A wrong prefix gave the single
  "fetching the labelled set failed" warning, no file names or object keys in the log, the live step skipped, and **a run that
  still shows green** (the fetch step is `continue-on-error`). With the real prefix restored, all four posts ran and were scored.

Repeat the steps below after changing the workflow, the runner's fetch handling or the bucket setup. Still **not** exercised: the
first run from the weekly schedule (Sunday 20:43 UTC; the first one is on 15 November 2026; manual dispatch is the same code, but
the schedule trigger itself has not fired yet) and the face detector on a real photo with faces (the synthetic images have none;
that happens with the real labelled set, slice B).

When repeating them, keep this order: each is cheap, and none needs real (private) data until step 3 is finished.

| Step | Check | When | Cost |
|---|---|---|---|
| 1 | Live Gemini call | Before the merge, on your machine | 1 call, then 12 |
| 2 | The `concurrency` group | Right after the merge | 0 Gemini calls without the secrets; 4 per dispatch with them (`runs` = 1) |
| 3 | The S3 fetch | After the merge: a rehearsal with the synthetic set first | 0 to 1 calls |

### 1. A live Gemini call (before the merge)

This is the one part of the runner that has not touched the real API. Run one post once, from the repo root, with the model key
(`EXTRACTION_EVAL_GEMINI_API_KEY`, or `SYSTEM_GEMINI_API_KEY` as a fallback). Use absolute paths: `pnpm --filter backend exec`
runs inside `apps/backend`.

```bash
EXTRACTION_EVAL_DIR=$PWD/apps/backend/scripts/fixtures/extraction-eval-synthetic \
EXTRACTION_EVAL_GEMINI_API_KEY=<your key> \
pnpm --filter backend exec tsx scripts/run-extraction-accuracy-eval.ts --only syn-single --runs 1 --record /tmp/extraction-eval-recorded.json
```

- **Good:** a line `syn-single run 1/1: STOP`, then "Recorded raw answers to ...", a report table and exit code 0.
- **The score means nothing here.** The images are blank placeholders; the check is that the request goes through, the answer
  parses and the recording is written.
- **A 401 or 400** is a bad key or request: the run stops, exits 1 and keeps what it recorded. **A 429** is the pacing limit: the
  runner waits and retries by itself. Do not lower `--interval-ms` for these runs: the system key returns 429 when called quickly.

When that works, run all four synthetic posts three times (12 calls, about a minute with the 5 s pacing) to get a real run to
compare with `recorded.json`. Do not commit a baseline from the synthetic set.

### 2. The concurrency group (right after the merge)

The manual trigger appears in the Actions tab only once the workflow file is on master. Then:

1. Actions, "Extraction Accuracy Eval", Run workflow, with `runs` set to 1. Do it again within a few seconds.
2. The second run should wait (pending) while the first runs, and neither should fail. Without secrets this is the replay path,
   so it makes no Gemini calls.
3. With a third dispatch while one run is going and one is waiting, GitHub cancels the waiting one and keeps only the newest
   (its concurrency rule). A weekly run could be dropped that way, but only if someone dispatches at the same moment.

### 3. The S3 fetch (after the merge)

Rehearse with the synthetic set first: it is not secret, so a mistake costs nothing.

1. **Bucket.** A private bucket with a prefix such as `s3://<bucket>/extraction-eval/`. Copy the four synthetic post folders there
   so `syn-single/label.json` sits directly under the prefix, with `baseline.json` at the same level. One folder too many (a
   nested prefix) gives "the labelled directory holds no `<postId>/label.json`".
2. **Access.** An IAM user that can only read that prefix:

   ```json
   {
     "Version": "2012-10-17",
     "Statement": [
       { "Effect": "Allow", "Action": "s3:ListBucket", "Resource": "arn:aws:s3:::<bucket>",
         "Condition": { "StringLike": { "s3:prefix": ["extraction-eval/", "extraction-eval/*"] } } },
       { "Effect": "Allow", "Action": "s3:GetObject", "Resource": "arn:aws:s3:::<bucket>/extraction-eval/*" }
     ]
   }
   ```

3. **Check the layout locally** (no GitHub involved) with the same credentials:

   ```bash
   aws s3 sync s3://<bucket>/extraction-eval/ /tmp/eval-labelled --only-show-errors
   ```

4. **Repository secrets:** `EXTRACTION_EVAL_S3_URI` (the `s3://...` prefix above), `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`,
   `AWS_REGION` and `EXTRACTION_EVAL_GEMINI_API_KEY`.
5. **Dispatch** the workflow with `runs` set to 1. On the run page the job summary should show a report with the `syn-...` post
   ids and no "Live eval skipped" line. This is also the first full live run in CI.
6. **Try the failure path once:** put a wrong prefix in `EXTRACTION_EVAL_S3_URI` and dispatch again. The summary should say
   "fetching the labelled set failed" in one line, and the log should show no file names. **The run itself still shows green**:
   the fetch step is `continue-on-error`, so the signal is the warning annotation and that one summary line, never the run
   status. Put the real prefix back afterwards and dispatch once more to confirm.
7. **Keep the copy in step with the repo.** The rehearsal copy is a plain upload of the synthetic folders. When the synthetic set
   changes (a label or `recorded.json`), re-sync it, or the live run scores against the old labels:

   ```bash
   aws s3 sync apps/backend/scripts/fixtures/extraction-eval-synthetic s3://<bucket>/extraction-eval/ --only-show-errors
   ```

When the rehearsal works, replace the synthetic copy with the real labelled set (slice B). The first real baseline then goes at
the root of that set (see "Where the baseline lives"). Pull requests never take the live path, so steps 2 and 3 can only be
exercised on `workflow_dispatch` or the weekly schedule.
