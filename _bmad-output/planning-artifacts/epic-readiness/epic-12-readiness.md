---
epic: 12
swept: true
date: 2026-12-01
stories_covered: [12.1, 12.1a, 12.3, 12.4, 12.4a, 12.5, 12.6, 12.7, 12.8, 12.9, 12.10, 12.11z, 12.2]
owner_answers: 2026-12-01
---

# Epic 12 readiness: Registration, CTA bar and prices

Gate 1 and Gate 3 from `story-split-gate.md` were run once for the whole epic. One architect subagent (Winston persona) did the evaluation, read only. The orchestrator checked its code claims in the code on master at `2fef976`.

The owner's decisions for this batch are in `_bmad-output/specs/ritual-session-orchestrator/decisions/epic-12-readiness.md`. They are applied here, not reopened.

This sweep does not reopen the decisions, scope or story order of CC-261124-vjh. Any finding that would change them is listed under "Questions for the owner".

Gate 2 (UI) stays per story, in `bmad-create-story`.

**Updated 2026-12-01 with the owner's answers to Q1 to Q6** (section "Owner answers" at the end). Where an answer changed a finding, the finding below is rewritten and says so. The first draft's data-loss finding in G1-2 was wrong and is replaced.

## Owner's built and not-built account, checked against the code

All of it matches the code. Nothing disagrees.

| Item | Owner says | Code |
|---|---|---|
| 11.1 prompt seam | built | `apps/backend/src/lib/ai-processor/production-extraction-variant.ts`, `extraction-variant.ts`, request-lock test |
| 11.3 new columns | built | migration `0106_add_stage_display_columns.sql`; `events.price_tiers jsonb` (`packages/database/schema.ts:531`), highlight, core name, `schedules.stage` / `is_display` / `display_*` |
| 11.5 title rule v2 | built | `packages/domain/src/events/classify-stage.ts` |
| 11.9 online-only skip | built | `isOnlineOnlyPlace` used in `resolve-account-and-locations.ts` |
| 11.19 default location | built | `LocationResolution` gains `account_default` (`packages/shared-types/src/index.ts:75`) |
| 11.22 time dropdown | built | `use-temporal-filter.ts`, `timezone` argument on the list queries |
| 0.55 selector and harness | built | `packages/graphql-select/active-sql.ts` (`buildActiveEventCondition`), `apps/backend/src/lib/data-scripts/active-selector.ts`, `data-script-harness.ts` |
| 11.2 replay gate | not built | no gate script; only references in comments and the measurement script `measure-ai-processor-runtime.cjs` |

Two things the account does not mention, both consistent with `sprint-status.yaml`:
- **11.8 is not built.** Nothing writes `price_tiers`, `fromPrice` or `core_event_name`. 12.7 depends on 11.8, and 11.8 depends on 11.2. Under the owner's rule, **12.7 is blocked on 11.2**. It is not scheduled earlier.
- **No Epic 12 code exists, as expected.** The repo has no `registration_options`, no `/go/`, no `libphonenumber-js`, no `zxing-wasm`, no `scrubContactData`, no `detectRegistrationPhones` and no `isAllowedDestination`. The `z-overlay-sticky` tier exists (`apps/web/tailwind.config.ts:28`).

The "Planned changes in flight" block in `project-context.md` still says none of this is built. The owner knows; no change here.

## Gate 1: architecture and infrastructure completeness

**No IaC gap for the sweep steps.**
- 12.9's retention step goes into the existing 5-minute job-engine sweep (`run-job-engine-sweep.ts`, `steps.retention()`).
- 12.2's decoder runs inside the existing AI-processor Lambda.
- Both stories already require the infra docs update.

### G1-1. Deploy order: how to split every story that changes both the schema and the web queries

Facts:
- Vercel deploys the web from Git on its own.
- `deploy-infrastructure` runs only after `ci`, `e2e` and `db-migrate` (`.github/workflows/ci.yml`). So the web is live about 2.5 to 3 minutes before the API. If the API deploy fails, the web stays ahead of it indefinitely.
- The web codegen (`apps/web/codegen.ts`) checks documents only against the schema of the same commit. Nothing compares them with the schema that is actually deployed.
- GraphQL rejects a whole document that names an unknown field or argument. PR #293 (Story 11.22's `timezone` argument) had a 2m41s window.

Rule for every Epic 12 story:
- **An addition:** the API pull request merges first. The web pull request that reads the new field merges only after that API pull request's `deploy-infrastructure` job is green.
- **A removal:** a web pull request stops reading the field first. A later API pull request removes it.
- Stale open tabs keep sending the old documents after both deploys, so a removal is never safe for them. Return `null` from a nullable field instead, or accept the break and record that.

| Story | Changes schema and web queries? | Split |
|---|---|---|
| 12.1 | schema, and the preview field | **API only** (owner answer, 2026-12-01): table, write path, `ReextractionPreviewEvent.registrationOptions`, with `QR` in the `source` enum from the start. The web half (`reextract.graphql` and the preview UI) is the new lettered Story 12.1a, in a later pull request after 12.1's `deploy-infrastructure` job is green. The 12.1 pull request changes no `.graphql` document and no UI file under `apps/web`; the only `apps/web` file it may change is the regenerated, committed `apps/web/src/generated/graphql.ts`. |
| 12.3 | schema only | API only. Its first web reader ships with 12.5, after 12.3 is deployed. |
| 12.4 | yes, including a removal | see G1-2 |
| 12.5, 12.6 | web only | No split, as long as 12.3 and 12.4-A are deployed. 12.5 also stops selecting the dead `Schedule.ticketUrl` and `registrationUrl` (`queries.graphql:154-155`). They have no column and no resolver, so they are always null. Removing them from the schema is a later API-only pull request, or they stay. |
| 12.7 | yes | (A, API) the tier fields and `fromPrice` on `Event`. (B, web) read and show them. Blocked on 11.2 through 11.8. |
| 12.8, 12.9 | API only | none |
| 12.10 | yes | (A, API) the public reveal mutation and the `/go/` budget for WhatsApp and phone options. The proxy's IP forwarding (0.57) can ride in A, because the web half deploys first and an extra header is ignored by the old API. (B, web) the reveal document and the actions. |
| 12.11z | test only | none |
| 12.2 | AI processor only | none, if 12.1's enum already has `QR` |

The **Deploy order** line was written into `epics.md` for 12.1, 12.1a, 12.3, 12.4, 12.7 and 12.10. Story 0.56 (G3-1) makes CI enforce this rule.

### G1-2. Story 12.4: how to move `Event.links` without breaking a deployed document

Three web documents read `links { url label }`, but on three different types:

| Document | Type it reads | Guard | Affected by 12.4? |
|---|---|---|---|
| `queries.graphql` (`getEventBySlug`) | `Event.links: [EventLink!]` | public | yes: this is the field 12.4 changes |
| `corrections.graphql` (`extractEventDataFromUrl`, `extractionJob`) | `ProposedEventCorrectionData.links: [EventLink!]`, the **same** `EventLink` type | `requireAuth` (`resolvers.ts:1749`, `:3148`) | only if `EventLink` itself is changed |
| `moderation/reextract.graphql` | `ReextractionPreviewLink`, a **separate** type | moderator only | no. It is already a gated read and meets owner answer Q10 as it stands |

So **`url` must never be removed from `EventLink`**. Doing so breaks the URL extraction of the correction flow. `Event.links` gets its own output type instead. No web document names the type (no `on EventLink` fragment), so changing the type behind `Event.links` is invisible to the documents.

**Sequence:**
- **12.4-A (API, additive only):**
  - a new output type for `Event.links` with `id` (opaque), `label`, `host`, and `url` still served;
  - `EventLink` stays as it is for `ProposedEventCorrectionData`;
  - the gated full-URL read for the correction dialog (`requireAuth`);
  - the blocklist and kill-switch store (G1-5);
  - the API side of `/go/` (G1-3);
  - the keyed-hash secret. **Changed by the owner, 2026-12-02 (Story 12.4 creation):** a CDK-created placeholder secret like the existing seven, deployed with A; **no owner step before merge**, and nobody creates it by hand first (a secret of the same name made by hand makes the deploy fail with "already exists"). The first draft said "create it locally before A merges: if CDK points at a secret that does not exist yet, the deploy fails"; that holds only for an imported secret, which the owner did not choose.
- **12.4-B (web), merged after A's `deploy-infrastructure` job is green:**
  - `getEventBySlug` selects `links { id label host }`;
  - `EventDetailView.tsx` renders `<a href="/go/{id}">` with the label and host;
  - the correction dialog prefills from the gated read, with its links field disabled until that read succeeds and the form remounted with the real seed (see the trap below);
  - the dialog's cache patch (`correction-dialog.tsx:258`, `:314`) refetches instead of writing `{url,label}`;
  - the `/go/` route or rewrite;
  - the rendered-page test.
- **Same pull request as B, or later:** the API makes the new type's `url` nullable and always `null`.
  - This is safe in either deploy order: old documents still validate.
  - Stale tabs then show links without a destination, and no URL leaks.
  - This meets the AC "returns descriptors and no `url`".
- **Optional, later, API only:** remove `url` from the type, once breaking stale tabs is accepted.

**Data-loss trap, re-checked against the code on 2026-12-01 (owner answer Q6: Story 4.10's three-state rule stays, no server change).**

The first draft of this report said a correction sent from a stale tab would wipe the event's links. The code does not allow that:
- `EventLinkInput.url` is `String!` (`corrections.graphql:26-29`). A stale tab whose seed has `url: null` sends an input the API rejects before the resolver runs. Nothing is cleared. The user sees a failed submission; that is accepted and recorded here.
- `CorrectionForm.tsx:221-225` omits `links` when the list is empty and the seed was empty, and sends `[]` only when the seed had links and the user emptied them. An empty seed that the user does not touch changes nothing (`resolvers.ts:1686-1689`).

The two paths that do lose data, once the public read has no URLs and the dialog seeds from a gated read:
- **(a) Failed or slow gated read.** The seed is empty, the user adds one link, `links.length > 0`, so the form sends `[that link]`, and the apply path replaces every stored link with it.
- **(b) Gated data arrives after the form mounted, with no remount.** `CorrectionForm` takes `initialValues.links` only as the initial value of `useState` (line 56). The `links` state stays `[]` while `initialValues.links` is now non-empty, so a submit sends `[]` and clears every stored link. The dialog remounts only on `isOpen` or `event` changes (`correction-dialog.tsx:113`), not when the gated read lands.

**Fix, in 12.4-B (web only):** the links field is disabled until the gated read has succeeded; when it succeeds the form remounts (`formKey` + 1) with the real seed. Tests: (a) the read fails, the field stays disabled, and a submit omits `links`; (b) the data arrives after mount, the form remounts with the seeded links, and no submit sends `links: []` unless the user removed every seeded link.

### G1-3. Where `/go/` runs: constraints for both choices (the choice stays with 12.4, AD-57)

For either choice:
- The path is on the web host, so the link is first-party.
- `apps/web/src/middleware.ts:29` must exclude `go`. Today the next-intl matcher would send `/go/...` to a locale redirect.
- Every response sets `Cache-Control: no-store`, so a blocklist entry or a kill switch takes effect at once. `X-Robots-Tag: noindex`, and `/go/` is disallowed in `robots.txt`.
- The links are plain `<a>`, never `next/link`: its prefetch would fire a GET to `/go/`.
- The HMAC secret lives only in the API. The API derives the ids at read time and resolves them.
- Option ids and event-link ids have distinct prefixes.

The two choices:
- **Web route handler:** `apps/web` has no Drizzle and must not reach the database (Gate 1). It calls a public API resolve operation, which needs a `PUBLIC_ROOT_FIELDS` entry.
- **API Lambda route:**
  - a new API Gateway resource (`festgrid-backend-stack.ts` sends `{proxy+}` to Yoga today; a dedicated small handler is cleaner);
  - a Vercel rewrite in `next.config` for the first-party path, because the execute-api host is not first-party;
  - the API pull request deploys before the web pull request that adds the rewrite;
  - the infra docs are updated in the same change (CLAUDE.md §4).

**Can a `next.config` rewrite to the API carry the Story 0.57 proxy secret? (owner request, 2026-12-01)** Checked in the Next 15.5.20 source in this repository; not tested live.
- A rewrite in `next.config.ts` cannot add a request header. `headers()` in that file (line 43) sets response headers only.
- Middleware can. In Next's own router (`next/dist/server/lib/router-utils/resolve-routes.js:378-404`), the request headers a middleware sets with `NextResponse.next` or `NextResponse.rewrite` (`{ request: { headers } }`) overwrite `req.headers`, and `proxy-request.js` forwards those headers to an external rewrite destination (it adds only `x-forwarded-host`). So middleware plus a rewrite can carry the secret and the visitor IP when Next serves the request itself.
- **Not verified:** the web app runs on Vercel, which routes rewrites in its own layer, not in Next's router. Whether Vercel forwards middleware-set request headers to an external destination, and what client IP the API Gateway then sees, cannot be shown from this repository. It needs a test on a Vercel preview, which is a local step. The first thing 12.4 must settle for the Lambda choice.
- A web route handler needs no such check: it can add the secret and the IP like `apps/web/src/app/api/graphql/route.ts` does.
- **Consequence:** if `/go/` runs in the API Lambda behind a rewrite that cannot carry the secret, 12.10's per-IP budget on `/go/` for WhatsApp and phone options does not see the visitor's IP. 12.4's AC now requires this check, and the choice must account for it.

### G1-4. `/go/` would give away the phone number without the reveal

- A WhatsApp option redirects to `wa.me/<number>`. With `tel` on the allow-list, a phone option redirects to `tel:<number>`.
- In both cases a plain GET returns the number in the `Location` header, with no POST and no rate limit.
- Option ids are public: they come from the 12.3 descriptor read. So a script could collect the numbers.

AC corrections:
- **12.10:**
  - `/go/` applies the reveal's per-IP budget (Story 0.57) to WHATSAPP and PHONE options.
  - The server composes the WhatsApp message text. The client never passes text through `/go/`.
- **12.4:** WHATSAPP and PHONE options do not exist before 12.8, so 12.4 only has to leave room for that check.
- **12.11z:** states how the `tel:` action after a reveal is allowed: exempt by name, or sent through `/go/`.

### G1-5. The blocklist and the kill switch have no home

AD-57 asks for two things:
- a host blocklist that applies at once to every event;
- a kill switch per option or per event link, while event-link ids are never stored.

No AC says where these live or who changes them.

AC correction to 12.4:
- One table holds host blocklist entries and kill-switch entries. A kill-switch entry targets an option id or a derived event-link id. Writing an entry is a moderator action, so "no stored id, no write when rendering" still holds.
- `requireModerator` mutations manage the table.
- `isAllowedDestination` in `packages/domain` stays pure: it receives the blocklist as an argument.
- The moderator page is in scope as a lettered story, **12.4a**, after 12.4 and not blocking 12.5 (owner answer Q3). 12.4 builds the table and the mutations only.

### G1-6. Phone numbers would be stored in job result rows

- Re-extract previews and manual extractions keep their result in `jobs.result_data` / `manual_extraction_jobs.result_data` for the Apply window (`reextract-preview-job.ts`, `writePreviewJobResult`).
- From 12.8 on, a preview with phone options would put E.164 numbers there. That breaks AD-56: "the phone column of `registration_options` is the only place a number lives".

AC correction to 12.1 and 12.8:
- The stored preview carries masked phones only.
- Apply runs `detectRegistrationPhones` again on the stored caption.

### G1-7. What the extraction can give without a prompt change

The production prompt (`production-extraction-variant.ts`):
- returns `links` as `{url, label}` "in the caption or visible in the image", with no source field;
- rule 5a: a personal phone or a `wa.me` link sets `hasPrivateContact` and is dropped;
- rule 8: drops performer contacts.

So:
- **12.1:** code sets `source` and `low_confidence`. A link whose URL appears in the caption text is `CAPTION`; otherwise it is `IMAGE`, with `low_confidence = true`. This is the same code-side rule 11.8 uses for tiers, and needs no prompt change. Until 12.4 adds `isAllowedDestination`, 12.1 validates on write with `sanitizeEventLinks`.
- **12.8:** detects phones and `wa.me` links in the caption text only.
- **Reading a phone or a `wa.me` link from the image needs a prompt or schema change, so it is blocked on 11.2.** Not scheduled earlier.
- Which caption links become registration options, as opposed to plain event links, is not something the model marks. Owner answer Q5: one domain rule in code in 12.1 (form and ticketing hosts, label cues; amended 2026-12-17: no host gate, see Q5 below and Story 12.1c), applied to every link in `events.links`, which holds caption links and image links (prompt rule 5b); the source is set as above: `CAPTION` when the URL appears in the caption text, otherwise `IMAGE` with `low_confidence`. This changes 12.1's AC "caption links" (applied in `epics.md`). A `wa.me` link carries a phone number, so it is never stored as type `LINK`; it is detected by 12.8 and stored only as a phone option.

### G1-8. Merge, undo and delete (AD-30 Rule 9, AD-8)

AC corrections:
- **12.1:**
  - Merge moves options to the surviving event and records their ids in the merge journal. Merge undo (`event-merges.graphql`, "full repoint set") restores them, and tolerates a phone row the retention sweep has already hard-deleted. The journal never holds a number.
  - The table is added to `packages/database/delete-order.ts`.
- **11.8 (Epic 11, not applied here):** a Drizzle write stores `price_tiers` as a jsonb **string** (`schedule-display-columns.test.ts:323`). 11.8 should store a real array, or every reader must unwrap it.
- **12.7:** reads tiers through one domain parser that accepts both forms.

### G1-9. Public root fields (AD-7)

These operations are reached without a session:
- the registration read of 12.3;
- the reveal of 12.10;
- the resolve operation of `/go/`, if it is a web route.

Each needs an entry in `PUBLIC_ROOT_FIELDS` (`auth-surface.ratchet.test.ts`) with a reason and a source: the AD-7 amendment and AD-55. Their return types carry no user identifier. 12.3's AC does not say this today; 12.10's does.

### G1-10. Analytics (AD-55 Rule 4)

- `posthog.init` (`packages/analytics/src/posthog-provider.tsx`) leaves autocapture at its default, which is on. Autocapture records the text and `href` of clicked elements.
- **12.5 and 12.6:** mark the action bar and the sheet `ph-no-capture`.
- **12.10:** exclude the element that shows the revealed number from capture, and mask it in session replay.
- Without this, "excluded from analytics events" (12.3) does not hold.

## Gate 3: foundational and cross-cutting dependencies

`epics.md` has no story for a schema-skew check, a client IP, a per-IP limiter, an HMAC secret or `isAllowedDestination`. The only per-IP mentions are FR133 and 12.10.

**G3-1. No CI check compares the web's documents with the deployed schema.** Tooling gap, so a new Epic 0 story.
- Consumers:
  - Epic 12: 12.1, 12.3, 12.4, 12.7, 12.10;
  - Epic 11: 11.7 and 11.13 add fields (Epic 11 G1-1); 11.22 added an argument and had the 2m41s break.
- → **New Story 0.56**, to be run before 12.1 (owner answer Q1). CI cannot tell whether the API is deployed, so a web pull request that reads a new field still waits for a green `deploy-infrastructure`; G1-1 gives the split by hand.

**G3-2. No trusted client IP and no per-IP limiter.** Tooling gap, so a new Epic 0 story.
- Why no per-IP limit works today:
  - the browser's GraphQL calls go through `apps/web/src/app/api/graphql/route.ts`, which forwards only `authorization`;
  - the API reads no IP;
  - the execute-api URL is public, so a forwarded IP header can be trusted only with a proxy secret.
- The fixed-window store (`alert-email-budget-store.ts`) is keyed but has no prune for new key families.
- Consumers: 12.10 (the reveal, and `/go/` for WhatsApp and phone, G1-4). Reuse: any later public operation, for example `Mutation.reportSystemError`, which has only a global budget.
- → **New Story 0.57**, in Epic 0 (owner answer Q2), a dependency of 12.10. A missing or wrong proxy secret puts all browser visitors in the proxy's IP bucket, so it must be logged and alerted (added to its AC).

**G3-3. Single-owner items** (AC corrections, no new stories):
- **12.4:** the HMAC secret and the blocklist store.
- **12.8:** `libphonenumber-js`. It is pure JS, so it is allowed in `packages/domain`. Add it to `docs/infrastructure/architecture-diagram.md` (CLAUDE.md §4).
- **12.9:** one SQL predicate for "event end + 1 day", next to 0.55's `active-sql.ts`. 12.3's read uses the same predicate to hide expired phones. 12.9 runs as a sweep step, not a script, so 0.55's harness applies only if a one-time backfill is needed. **Updated 2026-12-02 (owner answer at the creation of 12.3):** 12.3 ships first, so 12.3 builds the predicate (`buildEventWithinRetentionCondition`, `packages/graphql-select/retention-sql.ts`, `active-sql.ts` untouched) and 12.9 reuses its negation.

**G3-4. Click logging.** No story owns it, and AD-57 allows GET logging "accepted as noisy" or none. Recommendation: build none in Epic 12. Then the click-log POST of the AD-7 amendment is not built, and nothing else is needed.

**Cross-epic checks:**
- 12.7 needs 11.8 (not built, blocked on 11.2) and the GraphQL fields of Epic 11 G1-1. The fields are now in 12.7's AC.
- 12.2 needs 11.2 and the memory gate; nothing new.
- Epic 10 is not affected.

## New prerequisite stories

| Key | Section in `epics.md` | Classification | Why |
|---|---|---|---|
| `0-56-check-in-ci-that-the-web-graphql-documents-work-against-the-deployed-api` (`backlog`) | Story 0.56, after Story 0.55 | tooling | G3-1: CI validates the pull request's web documents against the base branch's schema, and the base branch's documents against the pull request's schema. |
| `0-57-pass-a-trusted-client-ip-to-the-api-and-add-a-per-ip-rate-limit` (`backlog`) | Story 0.57, after Story 0.56 | tooling | G3-2: a trusted client IP through the web proxy, plus one hashed-key fixed-window limiter with a prune step. Needed by 12.10. |

Two lettered Epic 12 stories were added after the owner's answers (2026-12-01):

| Key | Section in `epics.md` | Why |
|---|---|---|
| `12-1a-show-registration-options-in-the-re-extract-preview` (`backlog`) | Story 12.1a, after 12.1 | The web half of 12.1 (`reextract.graphql` and the preview UI), so 12.1 is API only (deploy order A). |
| `12-4a-add-a-moderator-page-for-the-destination-blocklist-and-kill-switch` (`backlog`) | Story 12.4a, after 12.4 | Q3: blocking a bad link from a phone is not practical without a page. Does not block 12.5. |

No other Epic 12 story was split, and the story order is otherwise unchanged.

## AC corrections

**Applied to `epics.md` now:**
- Epic 12 header: the "Readiness swept" line.
- 12.1, 12.3, 12.4, 12.7, 12.10: a **Deploy order** line (G1-1, G1-2), as the owner's decisions file requires.
- 12.7:
  - the API exposes the tiers and `fromPrice`, and never `coreEventName` (carried from Epic 11 G1-1);
  - "blocked on Story 11.2 through 11.8".
- 12.10: Depends now includes Story 0.57.
- After the owner's answers (2026-12-01): 12.1 (rule for registration links replaces "caption links", `wa.me` never a `LINK`, API only, depends on 0.56); new 12.1a; 12.4 (links field disabled until the gated read succeeds, tests (a) and (b), rewrite and secret check, table and mutations only); new 12.4a; 12.8 (`contactInfo` is not exempt); 0.56 (run before 12.1, CI cannot see the deploy); 0.57 (missing or wrong secret is logged and alerted).

**For `bmad-create-story`, to carry when each story is created:**
- **12.1** (API only; the web half is 12.1a):
  - the registration-link rule in code, `wa.me` never stored as `LINK` (Q5, applied to `epics.md`);
  - code sets `source` / `low_confidence` from whether the URL appears in the caption (G1-7);
  - write-time validation with `sanitizeEventLinks`;
  - merge journal and undo, and `delete-order.ts` (G1-8);
  - the stored preview holds masked phones only (G1-6).
- **12.3:**
  - the descriptor also carries `lowConfidence`, which 12.5 shows;
  - `PUBLIC_ROOT_FIELDS` entry (G1-9);
  - hides expired phones with the shared predicate (G3-3).
- **12.4:**
  - the G1-2 sequence and the dialog fix (links disabled until the gated read succeeds, remount, tests (a) and (b)); Story 4.10's rule is unchanged;
  - the rewrite and proxy-secret check (G1-3);
  - the `/go/` constraints (G1-3);
  - the blocklist and kill-switch store (G1-5);
  - the secret is a CDK-created placeholder deployed with 12.4-A (owner decision, 2026-12-02: no owner step before merge).
- **12.5:**
  - stops selecting `Schedule.ticketUrl` / `registrationUrl`;
  - `ph-no-capture` on the bar (G1-10).
- **12.6:**
  - `ph-no-capture` on the sheet;
  - **D4 moves to 12.8.** D4 (which event a phone attaches to on a multi-event post) is a write rule, and phones do not exist before 12.8.
- **12.7:** reads tiers through one parser that accepts the jsonb-string form (G1-8).
- **12.8:**
  - `contactInfo` keeps official office numbers and loses a number detected as a registration phone (Q4, applied to `epics.md`);
  - caption-only detection; a number on the image is blocked on 11.2 (G1-7);
  - D4;
  - masked phones in stored previews;
  - `libphonenumber-js` in the infra docs.
- **12.10:**
  - the per-IP budget on `/go/` for WhatsApp and phone options;
  - the server composes the message (G1-4);
  - the revealed number is excluded from capture and replay (G1-10).
- **12.11z:** names how the post-reveal `tel:` action is allowed (G1-4).
- **11.8 (Epic 11):** store `price_tiers` as a real jsonb array; merge unions tiers and undo restores them.

## Owner answers (2026-12-01)

All six questions were answered by the owner and applied to this report and, where an AC changes, to `epics.md`.

- **Q1 (G3-1).** Keep Story 0.56 and run it before 12.1. CI cannot tell whether the API is deployed, so the web pull request still waits for a green `deploy-infrastructure`. Applied: 0.56's note, 12.1 depends on 0.56.
- **Q2 (G3-2).** Story 0.57 stays in Epic 0. A missing or wrong proxy secret puts all browser visitors in the proxy's IP bucket, so it is logged and alerted. Applied: a new AC in 0.57.
- **Q3 (G1-5).** A lettered story 12.4a for the moderator page; it does not block 12.5. Applied: Story 12.4a.
- **Q4 (12.8).** `contactInfo` is not exempt. Official office numbers stay; a number detected as a registration phone is removed from it (PRD FR133: stored only in its registration option). Applied: 12.8's AC.
- **Q5 (G1-7).** A domain rule in code in 12.1, recorded as an AC change to "caption links". A `wa.me` link carries a phone number and is never stored as `LINK`. Applied: 12.1's AC. **Amended 2026-12-17 (owner, CC-261217-njt):** the host list written for 12.1 was a starting list, not the owner's choice; it is no longer a gate. The rule is label, path and platform hints (Story 12.1c); a `wa.me` link is still never a `LINK`.
- **Q6 (G1-2).** No change to Story 4.10's three-state rule. The data-loss trap was re-checked (see G1-2) and the fix moved into the dialog. Applied: 12.4's AC and Deploy order.
- **Also:** the web half of 12.1 is lettered Story 12.1a, so 12.1 is API only (applied); whether a rewrite can carry the 0.57 proxy secret is answered in G1-3 (middleware yes in Next's own router, Vercel not verified).
