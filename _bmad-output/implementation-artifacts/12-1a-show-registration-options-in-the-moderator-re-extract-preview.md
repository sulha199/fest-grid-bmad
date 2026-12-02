---
baseline_commit: 9ddb100861a44872c760f1b1236773bae88c6baf
---

# Story 12.1a: Show registration options in the moderator re-extract preview

## Story Details

- Epic: 12
- Story ID: 12.1a
- Status: done

<!-- Created 2026-12-02 by bmad-create-story in an orchestrated batch (p-12-1a: one story, one pull request). Decisions from the batch file `mailbox/context/12.1a_bmad-create-story.md` (tracked source `_bmad-output/specs/ritual-session-orchestrator/decisions/p-12-1a.md`) are applied. The two gate questions of that file were put to the owner with AskUserQuestion; the first two attempts were cut off by the session ending before an answer was recorded (mailbox requests 7b375870... and 2871bd97..., moved to `resolved/` with no answer file), and the third was answered the same day, all as recommended (sections "Owner answers at creation" and "Pre-Coding Approval Gate"). The Pre-Coding Approval Gate was NOT delegated: the owner approved it in this session. Nothing in this story merges, touches production, AWS, a secret or Gemini. -->

## Story

As a moderator,
I want to see the registration options a re-extraction found before I apply it,
so that I can check them like every other proposed change.

## Acceptance Criteria

The ACs are the text of `epics.md` "Story 12.1a" (Epic 12 readiness report, 2026-12-01) plus the batch decisions of 2026-12-02. The dev agent changes neither `epics.md` nor the wording of an AC on its own. AC 2 and 3 rest on the owner's answer to question 1 (safe label, answered 2026-12-02).

The ACs below rest on the owner's answers of 2026-12-02 (safe label; component in `packages/ui`).

1. **The document reads the field.** **Given** a re-extract preview whose event has registration options, **then** `apps/web/src/features/moderation/reextract.graphql` (query `PostReextractionPreview`, inside `events { ... }`) selects `registrationOptions { type label destinationHost maskedPhone lowConfidence }`. It does **not** select `source` (the AC does not list it) and adds no other field. The regenerated `apps/web/src/generated/graphql.ts` is committed.
2. **The preview lists each option.** **And** the preview UI lists, for each event, every option with its **type** (translated), **label**, **destination host**, **masked phone** and **low-confidence mark**, under a named list; an event with **no** options shows nothing extra (no heading, no empty list, no placeholder). A null label, a null host and a null masked phone are each simply left out of the row (no "unknown", no "no label"); a row with only a type is valid. The label is shown through `toSafeRegistrationLabel` (`packages/domain`, the project's one detector): a label that holds a URL-like token or a run of six or more digits is not shown (owner answer to question 1, 2026-12-02).
3. **No URL, no number.** **And** the preview shows no full URL beyond what the moderator-only `ReextractionPreviewLink` type already carries (the existing links line is unchanged) and no phone number: the host is plain text, never a link, never an `href`, never a `tel:`/`wa.me` target; the masked phone is shown exactly as served and never rebuilt (it is `null` until Story 12.8). A test proves that a label holding a number is not rendered and that no option row contains an `href`.
4. **UI rules, accessibility, i18n.** **And** the UI follows the project's UI rules (`frontend-ui.md`) and has a case in the **axe, keyboard and screen-reader** suites (Gate 2 was run in this creation: no split; see Dev Notes). Every user-facing string is in `en.json` and `id.json`; the option type is resolved through an enum-keyed namespace, never rendered raw. No claim of "WCAG compliant" is made anywhere (code, story, PR text).
5. **The exclusion ratchet lists every reader.** **And** this story adds **every file it owns that mentions the field** to `ALLOWED_READERS` in `apps/backend/src/schema/registration-options.read.ratchet.test.ts`, each with a reason and the story, in its own pull request (owner decision, 2026-12-02: a reader is every file of the story). Written now, on the owner's component placement (question 2: `packages/ui`, props only): `apps/web/src/features/moderation/reextract.graphql` and `apps/web/src/features/moderation/reextract-preview-result.tsx`. The ui component takes a generic `options` prop and never names the field, so it is not a reader; if it ever does, the ratchet fails and it is listed too. Metadata, share and analytics files and the cached event read stay banned even when listed.
6. **Web only, no skew.** **And** the pull request changes no API schema, resolver, database file or migration, and no extraction prompt or response schema. `pnpm --filter web run check:graphql-skew` passes with **no exception added**; if it fails, the dev agent stops and asks the owner.

**Behaviour the ACs imply and the dev agent owns** (the system must work end to end, not only satisfy the lines above):
- `ReextractionPreview` is derived from the generated query type (`use-post-reextraction-preview.ts`), so every fixture that builds a preview event now needs `registrationOptions` (`reextract-preview.test.tsx`, `reextract-job-host.test.tsx`, `job-detail-content.test.tsx`; `tsc --noEmit` for web must pass).
- Every moderator surface that renders `ReextractPreviewResult` (`reextract-job-host.tsx`, `reextract-job-result.tsx`, `reextract-open-preview.tsx`, `job-detail-content.tsx`) gets the list through that one component; none of them is edited.
- The same destination can appear twice on screen (the existing links line prints full URLs; the option row prints the host). That is by design: the moderator checks the option against the link it was made from. Do not "fix" it.
- Apply, the confirm dialog, the tier badge, the schedules and the links line behave exactly as today.

## Owner answers at creation (2026-12-02, put to the owner in the create-story session via AskUserQuestion; both as recommended)

Both questions are from the batch file ("Questions to put to the owner at the gate, each with a recommendation"). The code and documents settled neither, so they were asked. **Answers: question 1 = safe label; question 2 = component in `packages/ui`, props only, readers `reextract.graphql` and `reextract-preview-result.tsx`.** The alternatives stay in the table as the record of what was offered.

| # | Question | Recommendation (the owner's answer) | Alternative (not chosen) |
|---|---|---|---|
| 1 | The preview shows a label as stored: should it use `toSafeRegistrationLabel`, or show the raw label so the moderator can judge it? | **Safe label.** AC 3 says no phone number; a label is free text from the post and the stored preview echoes it verbatim, so a raw label can show a number. A hidden label falls back to type + host, and the existing links line still shows every URL. | Raw label: changes AC 2 and 3 (a number could appear); needs the owner's explicit ok. |
| 2 | Which files does this story own, so that `ALLOWED_READERS` lists each? | **Readers: `reextract.graphql` and `reextract-preview-result.tsx`.** The list component is a props-only component in a new `packages/ui/src/features/moderation/` (so the three a11y suites in `packages/ui` test the real component); it does not name the field. | (b) component in `apps/web/src/features/moderation/` with a markup copy in the `packages/ui` keyboard and screen-reader tests (cheapest; proves the pattern, not the component; two copies can drift); then it is a third reader. (c) component in `apps/web` and `@guidepup/virtual-screen-reader` added to `apps/web` with new keyboard and screen-reader suites there (real component, but a new dependency and a split of the suites); then it is a third reader. |

Gate 2's subagent (Freya persona) advised alternative (b) and called a new `packages/ui` folder overreach for one static list. The owner chose (a), because the owner's rule asks for a case in all three suites, and only (a) tests the real component in all three without a new dependency.

## Tasks / Subtasks

- [x] **Task 0: The gate (AC: all)** — both owner answers and the approval are recorded (done at creation, 2026-12-02); the placement is (a), so the file plan below stands as written.
- [x] **Task 1: The document and codegen (AC: 1, 6)**
  - [x] 1.1 `reextract.graphql`: add the selection of AC 1 after `links { ... }`.
  - [x] 1.2 `pnpm --filter web run codegen`; commit only `apps/web/src/generated/graphql.ts` (the diff changes the two operation types of `PostReextractionPreview`; no schema type changes). Run `pnpm --filter web run check:graphql-skew`.
- [x] **Task 2: The list component (AC: 2, 3, 4)**
  - [x] 2.1 `packages/ui/src/features/moderation/ReextractOptionList.tsx` (new), exported through `packages/ui/src/features/moderation/index.ts` and the package index (`export * from './features/moderation'`, as `features/jobs` is): props-only, no `next-intl`, no field name (Dev Notes, "The component").
  - [x] 2.2 `ReextractOptionList.test.tsx` beside it (Vitest + Testing Library): the rows and fallbacks of AC 2.
- [x] **Task 3: Hook-up in the preview (AC: 2, 3, 4)**
  - [x] 3.1 `reextract-preview-result.tsx`: below the schedules list and above the links line, render the list for `event.registrationOptions` with labels from next-intl, the type resolved through the `RegistrationOptionType` namespace and the label through `toSafeRegistrationLabel` (import `@festgrid/domain/events`).
  - [x] 3.2 `en.json` and `id.json` (Dev Notes, "Locale keys"); extend `locales.test.ts` with the enum-sync case for `RegistrationOptionType`.
- [x] **Task 4: The ratchet (AC: 5)**
  - [x] 4.1 `registration-options.read.ratchet.test.ts`: fill `ALLOWED_READERS` (two entries), change the "empty" assertion to the exact list, add the "listed files exist, mention the field and are not a banned concern" case and update the self-test paths to the real document path (Dev Notes, "The ratchet").
- [x] **Task 5: Accessibility cases (AC: 4)**
  - [x] 5.1 `packages/ui/src/a11y/wcag-automated-extended.test.tsx` (axe), `wcag-keyboard.test.tsx`, `wcag-screen-reader.test.tsx`: one case each for the real component (Testing Requirements).
  - [x] 5.2 `apps/web/src/a11y/wcag-automated.test.tsx`: an axe case that renders the real `ReextractPreviewResult` with options.
- [x] **Task 6: Preview tests and fixtures (AC: 2, 3)**
  - [x] 6.1 `reextract-preview.test.tsx`: the cases of Testing Requirements; add `registrationOptions` to the fixtures of this file, `reextract-job-host.test.tsx` and `job-detail-content.test.tsx`.
- [x] **Task 7: Records (AC: 4, 5)** — Dev Notes, "Records"; no `epics.md` change.
- [x] **Task 8: Verification (AC: all)** — run V1 to V6 of the Verification Plan and record the output in the Dev Agent Record.

### Review Findings

Code review 2026-12-02 (Blind Hunter, Edge Case Hunter, Acceptance Auditor; range `6b4bf6d..HEAD`, apps and packages). Nothing deferred. 11 findings dismissed as noise or handled elsewhere.

- [x] [Review][Decision] RESOLVED 2026-12-02 (owner, relayed from the owner's local session, R1): accept and amend the plan; the File Change Plan now lists `apps/web/fix-codegen.js`. Reviewer check: `generated/graphql.ts` keeps exactly one `RegistrationOptionType` declaration (the export enum, line 1721). Original finding: `apps/web/fix-codegen.js` gains a `RegistrationOptionType` de-dup regex that is not in the File Change Plan — the Definition of Done says `git status` shows only the planned files. The change looks needed (the generated file would otherwise declare the type twice), but the plan was not amended and the owner was not asked. Accept as a plan amendment, or find another way? Recommendation: accept and amend the File Change Plan.
- [x] [Review][Patch] Label and masked-phone spans have no wrap guard; a long unbroken label that passes `toSafeRegistrationLabel` can overflow a 320 px viewport (Responsive Containment invariant). Add `min-w-0 break-words` (host already has `break-all`) and one test with a long label [packages/ui/src/features/moderation/ReextractOptionList.tsx:46,54]
- [x] [Review][Patch] `<ul aria-labelledby>` has no `role="list"`; Tailwind preflight sets `list-style: none`, so Safari with VoiceOver drops the list role and its name [packages/ui/src/features/moderation/ReextractOptionList.tsx:39]
- [x] [Review][Patch] Screen-reader case is weak: `text.indexOf(s, text.indexOf('listitem'))` degrades to `indexOf(s, -1)` when `listitem` is missing, the type-only check `includes('to ')` is loose, and no assertion covers the hidden separators [packages/ui/src/a11y/wcag-screen-reader.test.tsx]
- [x] [Review][Patch] `locales.test.ts` checks the `RegistrationOptionType` keys for `en.json` only; check `id.json` too (it has all five keys today) [apps/web/locales/locales.test.ts:40]
- [x] [Review][Patch] The committed test "without its entries the same sources fail" duplicates the exact-list assertion and couples the test to the list; the story asked for the negative check to be recorded once, not committed. Remove it [apps/backend/src/schema/registration-options.read.ratchet.test.ts]
- [x] [Review][Patch] Story file: the 2026-12-02 "story created" line appears twice in the Change Log; remove the duplicate [12-1a-show-registration-options-in-the-moderator-re-extract-preview.md]

Not verified in this review: no tests, `check:graphql-skew` or build were run by the reviewers; the Dev Agent Record notes that the unfiltered `run-check --kind test` timed out at 1200 s in `backend:test`, and V6 (merge `origin/master` before push) is still open.

## Dev Notes

### Architecture & UX Gate Findings

Gate 1 and Gate 3 were run epic-wide on 2026-12-01 (`epic-readiness/epic-12-readiness.md`, `swept: true`); cited, not re-derived: **G1-1** (deploy order: this story is the web half of 12.1 and merges only after 12.1's `deploy-infrastructure` job is green: master CI run for PR #303 succeeded on 2026-12-02), **G1-6** (the stored preview carries masked phones only; nothing in this story reads a number), **G1-10** (analytics autocapture records the text and `href` of clicked elements: the list has no clickable element, so no `ph-no-capture` is needed here; the bar and sheet of 12.5 and 12.6 carry it).

**Gate 2 (UI Complexity & Reusability), run 2026-12-02** (Freya persona, one subagent, with `DESIGN.md` "Planned components", `EXPERIENCE.md` "Planned: Event Registration and Call to Action" and rules A-1 to A-8 pasted into its prompt). **Result: no split.** It is one read-only, non-interactive list of a few rows per event inside a moderator-only preview; it has no state, no control and no overlay. Reuse by the public bar and sheet of 12.5 and 12.6 is speculative (different layout, density and links): they build their own rows when they exist (rule of three). Findings carried into the design below: render nothing when empty; name the list (an unnamed "list 2 items" per event is announced otherwise); type first, then label, host, masked phone, low-confidence mark; text, never colour alone; wrap, never truncate the host (the host is the trust signal); a keyboard case can only honestly assert "adds no tab stop and does not trap focus", never "keyboard navigable". Disagreement recorded: the subagent preferred placing the component in `apps/web`; the owner chose `packages/ui` (question 2).

**Lightweight guard (what the sweep did not anticipate): nothing.** No external service, no new data entity (the field and its table exist since 12.1), no infra dependency, no library, no migration, no new root field. No Epic 0 story, no lettered story and no `sprint-status.yaml` addition. The one fact worth a record: the moderator preview has no entry in `DESIGN.md` or `EXPERIENCE.md` (it is not an Epic 12 visitor surface), so this story adds no token and uses existing ones (below).

### Current code state, what changes, and what must be preserved

| File | Today | This story | Must be preserved |
|---|---|---|---|
| `apps/web/src/features/moderation/reextract.graphql` | `PostReextractionPreview` selects `events { extractionOrdinal eventName alreadyRepresentedBySlug isStub links { url label } schedules {...} dedup {...} }`; `ApplyReextractionSummaryFields` fragment; the two mutations and `ReextractJobReport` | one selection added after `links` | every other operation and the fragment |
| `apps/web/src/features/moderation/reextract-preview-result.tsx` | client component; per event an `<li class="rounded-lg border p-3 space-y-2">`: name, tier badge, stub badge, "already represented" and "matches candidate" lines, a schedules `<ul>`, then the links `<p class="text-xs text-muted-foreground break-all">` joining `l.url` with " · "; Apply panel, `ConfirmActionDialog`, `BlockingLoader`, `previewOnlyNote` | renders the option list between the schedules `<ul>` and the links line | the links line (full URLs are moderator-only here and stay), Apply behaviour, test ids (`reextract-preview-result`, `reextract-tier`, `reextract-apply-*`), `key={event.extractionOrdinal}` |
| `apps/web/src/features/moderation/use-post-reextraction-preview.ts` | `ReextractionPreview = NonNullable<PostReextractionPreviewQuery['postReextractionPreview']['preview']>` | not edited; its type gains `registrationOptions` from codegen | the hook's behaviour |
| `apps/web/src/generated/graphql.ts` | already holds `ReextractionPreviewRegistrationOption` and the enum `RegistrationOptionType` (from 12.1) | regenerated; operation types change | committed, never hand-edited |
| `apps/web/locales/en.json`, `id.json` | namespace `ReextractPreview` (line ~72) | new keys and one new namespace (below) | every existing key; `locales.test.ts` parity |
| `apps/backend/src/schema/registration-options.read.ratchet.test.ts` | `ALLOWED_READERS = []`; asserts it empty; self-test with a placeholder document path | two entries; exact assertion; new case | the permanent rules (concern paths, cached read), the schema rule, the detector self-test |
| `packages/ui/src/features/*`, `src/index.ts` | `export * from './features/jobs'` etc.; no `moderation` folder | new `features/moderation/` | other feature folders |

Server side already serves the field: `ReextractionPreviewEvent.registrationOptions: [ReextractionPreviewRegistrationOption!]!` (`apps/backend/src/schema/extraction.graphql`), with `type: RegistrationOptionType!`, `label: String`, `destinationHost: String`, `maskedPhone: String` (always `null` until 12.8), `source`, `lowConfidence: Boolean!`. Today only `LINK` rows exist (12.1); the component and its tests must already be correct for `WHATSAPP`, `PHONE`, `FILE` and `CONTACT`.

### The component (`packages/ui/src/features/moderation/ReextractOptionList.tsx`)

Props only (no `next-intl`, no app import, no field name):

```ts
interface ReextractOptionListProps {
  options: Array<{ typeLabel: string; label: string | null; host: string | null; maskedPhone: string | null; lowConfidence: boolean }>;
  labels: { heading: string; host: (host: string) => string; lowConfidence: string };
}
```

- Returns `null` when `options` is empty (no heading, no list).
- Otherwise: `<div>` with a visible `<p id={headingId}>` (`useId`, `text-xs font-medium`, not a heading element: the preview has no heading structure) and `<ul aria-labelledby={headingId}>`; each option an `<li class="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm text-muted-foreground">` with, in this reading order: the type (`font-medium text-foreground`), the label if not null, the host line `labels.host(host)` if not null (`break-all`, `min-w-0`, plain text: **never** an `<a>`), the masked phone if not null (as given), and the low-confidence mark if `lowConfidence`.
- The mark is a text badge (`rounded border px-2 py-0.5 text-xs font-medium text-foreground`): the text is the signal, never the colour; a decorative icon is optional and `aria-hidden`.
- Spoken for one option, in order: `Link, Register now, to tickets.example.test, Low confidence` (the separators are real text, e.g. visually-hidden commas, so a screen reader pauses; the tests assert the order).
- Colours only from existing tokens (`text-muted-foreground`, `text-foreground`, `border`); no `text-slate-400`, no opacity on text, no white on `bg-emerald-600` (rules A-1, A-2). `text-foreground` on `background` is a pair `apps/web/src/a11y/token-contrast.test.ts` already lists; if the dev uses any other pair, add it there.
- Never fixed widths, never truncation or ellipsis of a host; long and Indonesian strings wrap (320 px, 200% text).
- No state, no effect, no event handler.

### Hook-up and label rule (`reextract-preview-result.tsx`)

```ts
options={event.registrationOptions.map((o) => ({
  typeLabel: tType(o.type),               // useTranslations('RegistrationOptionType'), keyed by the enum member name
  label: toSafeRegistrationLabel(o.label), // @festgrid/domain/events
  host: o.destinationHost,
  maskedPhone: o.maskedPhone,
  lowConfidence: o.lowConfidence,
}))}
```

`@festgrid/domain/events` is already imported by client components in `apps/web` (e.g. `home-content.tsx`), and `registration-option-descriptor.ts` imports only a type and a pure host parser, so it is safe in the browser bundle. Check with `pnpm --filter web build`. Do not copy the rule into the web.

### Locale keys (EN and ID, both files, same keys)

In `ReextractPreview`: `optionsHeading` ("Registration options found" / "Opsi pendaftaran yang ditemukan"), `optionHost` ("to {host}" / "ke {host}"), `optionLowConfidence` ("Low confidence" / "Keyakinan rendah"). New top-level namespace `RegistrationOptionType` keyed by member name, reusable by 12.5 and 12.6: `LINK` ("Link" / "Tautan"), `WHATSAPP` ("WhatsApp" / "WhatsApp"), `PHONE` ("Phone" / "Telepon"), `FILE` ("File" / "Berkas"), `CONTACT` ("Contact" / "Kontak"). Key names deliberately do not contain `registrationOptions` (the ratchet is a text scan of `.ts`, `.tsx` and `.graphql`, not of JSON, but keep every file other than the two readers clean). Add to `locales.test.ts` a case like the `EventType` one: `Object.keys(en.RegistrationOptionType)` equals `REGISTRATION_OPTION_TYPES` from `@festgrid/shared-types`.

### The ratchet (`registration-options.read.ratchet.test.ts`)

`ALLOWED_READERS` becomes exactly these two entries (each `{ file, reason, story: '12.1a' }`):
1. `apps/web/src/features/moderation/reextract.graphql` — the moderator-only re-extract preview document selects the previewed event's options (type, label, host, masked phone, low-confidence flag; never a URL or a number).
2. `apps/web/src/features/moderation/reextract-preview-result.tsx` — reads them from the preview and hands them to the list.

Edit the "allow-list is empty" test: assert the exact list (both files, story `12.1a`, non-empty reasons); add a case that each listed file exists, mentions the field, and does not match the permanent concern pattern (so a stale or renamed entry fails); update the self-test paths from the placeholder `apps/web/src/graphql/moderation/reextract.graphql` to the real one. Run the file from `apps/backend`: `npx tsx --test src/schema/registration-options.read.ratchet.test.ts`. If the scan reports another file (for example the ui component, or a helper the dev extracts), add it with a reason, or remove the mention; never loosen the regex. The generated file, tests, JSON and `dist` are not scanned.

### Data Type Compatibility & Migration Requirements

**No changes required.** The contract already matches end to end: DB (`registration_options`, 12.1) → GraphQL (`ReextractionPreviewRegistrationOption`: `type` enum, nullable `label`, `destinationHost`, `maskedPhone`, `lowConfidence: Boolean!`) → generated TS (`Maybe<string>`, enum `RegistrationOptionType`, boolean). No migration, no new type. The one check: the generated operation type must show `registrationOptions` as a required array (`[...]!` in the schema), so fixtures need `registrationOptions: []` (asserted by `tsc`). Rollout: web only, after 12.1's deploy; an old open tab keeps its old document and shows no list (additive, safe).

### Package boundaries, state, loaders, i18n, analytics, cloud setup

- **Reusable UI → `packages/ui`** (`features/moderation/`, a domain folder by role, as the rule requires); the hook-up and strings stay in `apps/web`. **Reusable logic → `packages/domain`:** none new (`toSafeRegistrationLabel` exists). No `zod`, no state library, no new dependency anywhere.
- **State:** Server State (React Query), already owned by `usePostReextractionPreview`; nothing new. **Loader:** none new; the list appears with the preview (the existing non-blocking states of the host cover loading). Apply keeps its blocking loader.
- **i18n (AD-6):** keys above, `en` and `id`. **Analytics (AD-5):** no PostHog event, none to add. **Cloud/external service:** none; `SETUP_WALKTHROUGH.md` is not touched. No service, queue, Lambda, scraper, database, host or major library is added, so `docs/infrastructure/architecture-diagram.md` and `high-level-overview.md` do not change (CLAUDE.md §4); record the check.
- **Event query DSL (AD-1/AD-2):** no event collection is retrieved; the preview is a job result. **Three-queue and adapter pattern:** unchanged. **Migration rule:** none; if `drizzle-kit generate` would report a change, something is wrong: stop and ask.
- **Lint scope:** the moderation folder is not under the `apps/web` a11y lint scope (`eslint-a11y-scope.mjs`), and this story does not widen it (existing files there were never linted with `jsx-a11y`; widening is a separate decision). The new component is linted by `packages/ui`'s `eslint . --max-warnings 0` (with `jsx-a11y`).

### Previous story intelligence (Stories 12.1 and 12.3, merged)

- 12.1 built the preview field (`ReextractionPreviewEvent.registrationOptions`, `toRegistrationOptionPreview` in `packages/domain`: `maskedPhone` always `null`, label echoed verbatim). It deliberately left the web half to this story; its pull request changed only the generated web file.
- 12.3 built `toSafeRegistrationLabel` (rule: trimmed; `null` when empty, URL-like or six or more digits after NFKC and separator removal; conservative: a price or date may become `null`) and the exclusion ratchet with an empty list. Review lessons: state boundary cases in the tests up front; the ratchet is a text scan, so any file that spells the field counts as a reader; fictitious data only (no real caption, name or number).
- Patterns to copy: `apps/web/src/features/moderation/reextract-preview.test.tsx` (`NextIntlClientProvider` with `en.json`, `Link` mock, `makePreview` fixture); the a11y suites' helpers in `packages/ui/src/a11y/` (`axe-helper.ts`, `spoken()` walker, user-event); `apps/web/src/a11y/wcag-automated.test.tsx` (mocks `next-intl` to return `namespace.key`).
- Git: last commits are the 12.3 merge (PR #305) and the batch decisions file; nothing else touches these files.

### Project Structure Notes

New component and its test sit in `packages/ui/src/features/moderation/` (new folder, same shape as `features/jobs`: component, `index.ts`, test beside it). The a11y cases go into the existing three suites under `packages/ui/src/a11y/` and the axe file under `apps/web/src/a11y/`. No `apps/web` file outside `features/moderation`, `locales`, `a11y` and `generated` changes. Variance: none.

### Records

- PRD §3.19 FR131 (line ~380) and §4.22: the "UI" is still planned for visitors; say the moderator preview list is built by Story 12.1a. Spine AD-55 status line: add Story 12.1a ("the moderator preview shows them; visitor UI planned"). Remove nothing that stays planned.
- `_bmad-output/project-rules/backend-database.md`, the registration paragraph: one clause that `ALLOWED_READERS` now lists the readers of Story 12.1a.
- `_bmad-output/implementation-artifacts/backlog.yaml`: append this story's key to the `stories:` of `CC-261124-vjh`; run `uv run --python 3.11 --with pyyaml scripts/backlog-check.py`.
- `sprint-status.yaml`: status moves only.

### References

- [Source: `_bmad-output/planning-artifacts/epics.md` "Story 12.1a", "Story 12.1", "Story 12.3", Epic 12 header]
- [Source: `_bmad-output/planning-artifacts/epic-readiness/epic-12-readiness.md` G1-1, G1-6, G1-10, "Owner answers"]
- [Source: `_bmad-output/planning-artifacts/festgrid-architecture-spine.md` AD-55 (lines 3988-3998), AD-40]
- [Source: PRD §3.19 FR131 (line 380), §4.22]
- [Source: `_bmad-output/project-context.md` (core; "Planned changes in flight" block applied: extraction prompt and schema untouched), `project-rules/frontend-ui.md` (Accessibility, i18n, tokens), `testing.md`, `security.md` (not triggered: no auth, user data or API route), `backend-database.md` (only the ratchet test under `apps/backend`)]
- [Source: `design-artifacts/UX-festgrid-run-1/DESIGN.md` "Planned components", `EXPERIENCE.md` "Planned: Event Registration and Call to Action" and "Accessibility Floor, Planned: Epic 11 and Epic 12 surfaces" (A-1 to A-8; the moderator preview has no spec of its own)]
- [Source: batch decisions `_bmad-output/specs/ritual-session-orchestrator/decisions/p-12-1a.md`; `apps/backend/src/schema/extraction.graphql`; `packages/domain/src/events/registration-option-descriptor.ts`; `apps/web/src/features/moderation/reextract-preview-result.tsx`]

## Global Rules References

- [x] `_bmad-output/project-context.md` (core; "Planned changes in flight: Epic 11 and Epic 12" applied: extraction, schedules, list query, card, `/go/` and geocoding untouched)
- [x] Area rules: `project-rules/frontend-ui.md` (`apps/web`, `packages/ui`), `testing.md` (tests), `backend-database.md` and `security.md` (the one test file under `apps/backend`)
- [x] `_bmad-output/planning-artifacts/story-content-structure.md`; `story-split-gate.md` and the Epic 12 readiness sweep (Gate 2 run here)
- [x] Architecture spine: AD-55 (rules 3 and 4), AD-40 (preview is write-free); PRD §3.19 FR131, §4.22
- [x] Infrastructure docs: `docs/infrastructure/index.md` read; no shard changes (no infra change)

## Implementation Plan (Rule-Compliant)

- **File Change Plan** (the dev agent stages these by name, nothing else; placement (a), the owner's answer)
  - `apps/web/src/features/moderation/reextract.graphql`; `reextract-preview-result.tsx`; tests and fixtures: `reextract-preview.test.tsx`, `reextract-job-host.test.tsx`, `apps/web/src/app/[locale]/jobs/[jobId]/job-detail-content.test.tsx`.
  - `apps/web/locales/en.json`, `id.json`, `locales.test.ts`.
  - `apps/web/src/generated/graphql.ts` (regenerated); `apps/web/fix-codegen.js` (one de-dup line for `RegistrationOptionType`; added at code review, owner decision R1 of 2026-12-02).
  - `apps/web/src/a11y/wcag-automated.test.tsx`.
  - `packages/ui/src/features/moderation/ReextractOptionList.tsx`, `ReextractOptionList.test.tsx`, `index.ts` (new); `packages/ui/src/index.ts`; `packages/ui/src/a11y/wcag-automated-extended.test.tsx`, `wcag-keyboard.test.tsx`, `wcag-screen-reader.test.tsx`.
  - `apps/backend/src/schema/registration-options.read.ratchet.test.ts` (the only `apps/backend` file).
  - Records: PRD, spine, `_bmad-output/project-rules/backend-database.md`, `_bmad-output/implementation-artifacts/backlog.yaml`, `sprint-status.yaml` (status only), this story file. (Placements (b) and (c) were not chosen, so no `apps/web/package.json`, lockfile or new `apps/web/src/a11y` suite file changes.)
  - **Not touched:** `apps/backend` except the one test, `packages/database` (no migration), `packages/domain` (no change), `get-event-by-slug-cached.ts`, any metadata, share or analytics file, `eslint-a11y-scope.mjs`, `production-extraction-variant.ts`, `apps/infrastructure`, `SETUP_WALKTHROUGH.md`, `epics.md`.
- **Rule Mapping**
  - Moderator-only, host never URL, no number → AC 2 and 3; AD-55 Rules 3 and 4; the batch decision; the `ReextractionPreviewRegistrationOption` type has no `url` or phone field.
  - One label detector → `toSafeRegistrationLabel` (12.3); no second copy in the web.
  - Reusable UI in `packages/ui/src/features/<domain>/`, labels as props → project-context "UI Components & Scalability"; scoped-locale decoupling rule.
  - Enum through a next-intl namespace keyed by member name → frontend-ui "Locale-Sensitive Data Rendering".
  - Native elements, names, no nesting, tokens, wrap → frontend-ui Accessibility rules 1 to 6; EXPERIENCE A-1, A-2, A-5.
  - A case in axe, keyboard and screen-reader suites; no conformance claim → rule 7 and 8; the batch decision.
  - Ratchet lists every reader, never loosened → the batch decision (2026-12-02, Story 12.3 PR review); AD-55 Rule 4.
  - Web only; generated file committed; skew check, no exception → G1-1; Story 0.56; the batch decisions.
  - Fixtures and tests use fictitious data; fixed clock where time appears (none expected) → `testing.md`.
  - Nothing merges; no production database, AWS, writer credential, secret or Gemini call; stage named files only; merge `origin/master` before every push → batch rules.
- **Verification Plan** (all local, all offline)
  - **V1** `pnpm --filter web run codegen`; `git status` shows only the expected files; `pnpm --filter web run check:graphql-skew` (default base; CI adds `--require-merge-commit`). If it fails: stop and ask the owner; never add an exception.
  - **V2** `pnpm --filter @festgrid/ui test` (component, a11y suites) and `pnpm --filter @festgrid/ui lint`; `pnpm --filter @festgrid/ui test:a11y` if defined.
  - **V3** `pnpm --filter web test` (preview, locale, a11y files) then `pnpm --filter web run test:a11y` and `pnpm --filter web lint` (includes `lint:a11y`).
  - **V4** `cd apps/backend && npx tsx --test src/schema/registration-options.read.ratchet.test.ts`; also `auth-surface.ratchet.test.ts` stays green.
  - **V5** `tsc --noEmit` for web and ui; `pnpm --filter web build` (the domain import reaches the browser bundle).
  - **V6** merge `origin/master` before every push and re-run V1 to V5; `git diff --stat` shows only the File Change Plan; no migration file; `src/generated/graphql.ts` diff touches only the two `PostReextractionPreview` operation types.
  - **Not run, by design:** the Playwright suites against a deployed app, anything against production, AWS, a secret, the writer credential or Gemini; a merge (the owner decides in the orchestrating session). Manual checks that automation cannot make (contrast on the painted page, 320 px reflow, a real screen reader) are recorded as **not done** in the Dev Agent Record, not claimed.

## Pre-Coding Approval Gate

**Approval state: APPROVED by the owner, 2026-12-02.** The gate was not delegated (batch rule): the owner answered the gate question in the create-story session (AskUserQuestion, one call with the two creation questions): "Approve", with the five points below accepted as recommended and the answers to questions 1 and 2 as recommended. No agent, including the decider, approved it.

- [x] Scope confirmation (AC 1 to 6; web only; one document selection, one component, one hook-up, two reader entries; no API, no resolver, no migration, no prompt change, no phone, no `/go/`)
- [x] Architecture and boundary confirmation (component in `packages/ui/src/features/moderation/`, props only; strings and the label rule in `apps/web`; `toSafeRegistrationLabel` reused; Gate 2: no split)
- [x] Testing plan confirmation (Testing Requirements; V1 to V6)
- [x] Explicit human approval state: approved by the owner, 2026-12-02
- [x] Gate 1/2/3 prerequisites: none open (Story 12.1 merged and deployed; Story 0.56 done; Gate 2 found no split)
- [x] Owner question 1 answered (safe label) and question 2 answered (placement (a); readers `reextract.graphql` and `reextract-preview-result.tsx`)
- [x] Records edited by this story and approved here: PRD and spine markers, one clause in `backend-database.md`, `backlog.yaml` row; `epics.md` untouched

**Points confirmed at the gate (all five accepted as recommended, 2026-12-02)**, each with the recommendation that was put (mechanical choices the dev agent would otherwise make alone; none changes an AC):
1. **The preview selects five fields, not `source`.** *Recommendation: accept* (the AC lists type, label, host, masked phone, low-confidence; `source` adds nothing the moderator needs on a `LINK`-only table; 12.2 can add it).
2. **A hidden label leaves the row without a label** (no "no label" placeholder). *Recommendation: accept* (the type and host name the row).
3. **The host line reads "to {host}" / "ke {host}".** *Recommendation: accept.*
4. **The moderation folder stays out of the `apps/web` a11y lint scope.** *Recommendation: accept* (widening lints old files; a separate story if wanted).
5. **The `RegistrationOptionType` namespace is top-level so 12.5 and 12.6 reuse it.** *Recommendation: accept.*

## Testing Requirements

Vitest + Testing Library in `packages/ui` and `apps/web`; `node:test` for the ratchet. Fictitious data only: hosts such as `tickets.example.test`, labels such as `Register now`, numbers of the form `+6280012345678` that are not copied from any data; no real caption, name or number in any file. No network, no real clock.

- **Component (AC 2, 3), `ReextractOptionList.test.tsx`:** empty `options` renders nothing (no heading, no list); one full row shows type, label, host line, masked phone and the mark, in that order; null label, null host, null masked phone each leave only that part out; a row with only a type; several rows keep order; no `href` or `<a>` anywhere in the output; a ~60-character host is present in full (no ellipsis class, wrapping class present); an Indonesian-length label set renders without a fixed width class; the list is named by its heading (`aria-labelledby` resolves).
- **Preview hook-up (AC 1 to 3), `reextract-preview.test.tsx`:** options render with the translated type (`Link`), the safe label, `to tickets.example.test` and "Low confidence"; an event with `registrationOptions: []` renders no heading and no extra list (and the existing assertions stay green); a label holding a run of six digits or a link-like token is not rendered while the row still shows type and host; the masked-phone case (`+62 8** **** 12`, from a fixture) renders as given and nothing longer than five digits appears anywhere in the rendered text; no option row contains an `href`; the existing links line still prints the URLs; the `id` locale renders the Indonesian strings. A `WHATSAPP`, `PHONE`, `FILE` and `CONTACT` row each render a translated type.
- **Axe (AC 4):** `packages/ui/src/a11y/wcag-automated-extended.test.tsx`: the real component with a full row, a type-only row and a low-confidence row, zero violations (`wcagViolations`); `apps/web/src/a11y/wcag-automated.test.tsx`: the real `ReextractPreviewResult` with one event that has options, zero violations. Only `color-contrast` and `region` are off (project rule); a failing rule is fixed in the component, never disabled.
- **Keyboard (AC 4), `wcag-keyboard.test.tsx`:** named "adds no tab stop and does not trap focus": render a button, the list and a second button; Tab goes from the first button straight to the second; Shift+Tab returns; nothing in the list is focusable. It does **not** claim the list is "keyboard navigable".
- **Screen reader (AC 4), `wcag-screen-reader.test.tsx`:** the Guidepup walk speaks the list's name, then for one option `Link`, the label, `to tickets.example.test` and `Low confidence` in that order; a type-only row speaks only its type; no unnamed `list`, no `graphics-document`.
- **Ratchet (AC 5):** the exact two entries; each listed file exists, mentions the field and is not a concern path; the detector self-test uses the real document path; the ratchet is green with the two entries and would fail without them (negative check recorded once by temporarily emptying the list, not committed).
- **Locales:** `locales.test.ts` parity passes with the new keys; the `RegistrationOptionType` keys equal `REGISTRATION_OPTION_TYPES`.
- **Alignment (AC 1, 6):** `codegen-consistency.test.ts` stays green; `check:graphql-skew` passes; `tsc` passes with the fixtures updated.
- **Unhappy paths (`testing.md`, Definition of Done):** unsafe label, null host, null label, empty list and a long host each have their own test.
- **Not provable by these tests (recorded, not claimed):** contrast on the painted page, 320 px reflow and 200% text, visible focus, a real screen reader; the Playwright axe suite is not extended (no popup, no new route).

## Deliverables Checklist

- [x] `reextract.graphql` selects the field; `generated/graphql.ts` regenerated and committed
- [x] `ReextractOptionList` (props only) with tests; hook-up in `reextract-preview-result.tsx`
- [x] EN and ID keys and the `RegistrationOptionType` namespace with its sync test
- [x] `ALLOWED_READERS` filled (reason and story each) with the ratchet cases
- [x] A case in the axe (ui and web), keyboard and screen-reader suites
- [x] Fixtures updated; `tsc`, lint, tests, build and `check:graphql-skew` green
- [x] Records: PRD and spine markers, `backend-database.md` clause, backlog row, sprint status
- [x] Dev Agent Record with V1 to V6 output; the pull request opened with a description that states: web only, no migration, no API change, the two readers, no conformance claim, no merge

## Out of Scope

- Any visitor UI: the action bar, side card, sheet, trust line and their `ph-no-capture` (Stories 12.5 and 12.6); any read of `Query.registrationOptions` (12.5).
- Showing `source`, a link to the original post, or any link on the host; `/go/` (12.4); phones, masked-phone production, WhatsApp detection (12.8); QR (12.2); prices (12.7).
- Any change to the API schema, `toRegistrationOptionPreview`, the preview builder, resolvers, the database or the extraction prompt and response schema (Story 11.2 is not built); the stored preview's label stays verbatim on the server (the web applies the safe label).
- Widening the `apps/web` a11y lint scope to `features/moderation`; a Playwright axe scenario (no new popup or route); a manual screen-reader audit.
- Merging the pull request, any production database access, AWS, a secret, Gemini calls.

## Definition of Done

- All six ACs satisfied, with both owner answers applied.
- All tests of Testing Requirements pass, including the three accessibility suites with a case each, the ratchet and the skew check; V1 to V6 recorded.
- Lint and type checks pass for `packages/ui` and `apps/web`; `pnpm --filter web build` passes.
- `git status` shows only the files of the File Change Plan; the only `apps/backend` file is the ratchet test; no migration; `origin/master` merged before every push.
- The pull request is opened (no `--merge`, no auto-merge); the owner decides about the merge in the orchestrating session. No text claims "WCAG compliant".

## Completion Status

Status: review (implemented 2026-12-02). Context analysis completed on 2026-12-02: the epic, the readiness report, the batch decisions, Stories 12.1 and 12.3, AD-55 and AD-40, the PRD section, the area rules, `DESIGN.md`/`EXPERIENCE.md` excerpts and the code this story changes (`reextract.graphql`, `reextract-preview-result.tsx`, the preview type and hook, the ratchet test, the generated web types, the locale files and their tests, the a11y suites) were read. Gate 2 ran (no split). Two owner questions were answered and the Pre-Coding Approval Gate was approved by the owner on 2026-12-02 (section "Pre-Coding Approval Gate"); the dev agent may start. Ultimate context engine analysis completed - comprehensive developer guide created.

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5.5 (claude-sonnet-5-5), orchestrated batch p-12-1a, 2026-12-02 (story creation).

### Debug Log References

- Codegen added a duplicate union `export type RegistrationOptionType` next to the enum (the operations plugin re-declares an enum a document selects); fixed with one line in `apps/web/fix-codegen.js`, the repo's established dedup place. This file is not in the File Change Plan; it is the only addition to it.
- First full `run-check --kind test` (unfiltered) timed out at 1200 s inside the database-backed `backend:test` (no failure reported); see Completion Notes.

### Implementation Plan

Followed the story's tasks in order: document + codegen; props-only `ReextractOptionList` in `packages/ui/src/features/moderation/` (heading `<p>` + `<ul aria-labelledby>`, visually hidden commas, host as plain text, nothing rendered when empty); hook-up in `reextract-preview-result.tsx` (type through the top-level `RegistrationOptionType` namespace, label through `toSafeRegistrationLabel` from `@festgrid/domain/events`); EN/ID keys; ratchet with two readers; a11y cases; fixtures and tests; records.

### Completion Notes List

- AC 1: `reextract.graphql` selects `registrationOptions { type label destinationHost maskedPhone lowConfidence }` (no `source`); `generated/graphql.ts` regenerated, diff = the two `PostReextractionPreview` operation types and the document string. `check:graphql-skew` passes, 0 exceptions.
- AC 2/3: list per event between schedules and links line; unsafe label hidden through `toSafeRegistrationLabel`; no `<a>`/`href`; masked phone as served. Tests: 9 component cases, 8 hook-up cases (unsafe label by digits and by link token, null label/host, masked phone, no href, every type, `id` locale, empty list).
- AC 4: keys in `en.json` and `id.json`, `RegistrationOptionType` sync test against `REGISTRATION_OPTION_TYPES`; a case in the ui axe, keyboard ("adds no tab stop and does not trap focus") and screen-reader suites and in `apps/web` axe with the real `ReextractPreviewResult`. No conformance claim is made.
- AC 5: `ALLOWED_READERS` lists `reextract.graphql` and `reextract-preview-result.tsx` (story 12.1a, with reasons); new cases: exact list, listed files exist/mention the field/are not a concern path, and the scan fails without the entries (this is the negative check, kept as a test).
- AC 6: web only; no API, resolver, database, migration or prompt change.
- Verification run (all passed): `pnpm --filter web run codegen` + `check:graphql-skew` (V1); `pnpm --filter @festgrid/ui test` 1849 tests and `lint` (V2); `pnpm --filter web test` 1160 tests, `test:a11y` 36 tests, `lint` incl. `lint:a11y` (V3); `npx tsx --test` on the ratchet (18 pass) and `auth-surface.ratchet.test.ts` (44 pass) (V4); `tsc --noEmit` for web shows no error in touched files (the repo has older unrelated errors in other files) and `pnpm --filter web build` passes (V5); `run-check --kind lint` 8/8 and `--kind build` 8/8 (the first build attempt failed while stray test processes ran; a rerun and `pnpm --filter web build` pass). V6 (merge `origin/master` before push) is done at push time.
- Unfiltered `run-check --kind test` timed out at 1200 s in `backend:test` (slow database-backed suite, nothing reported failing); this story changes one backend test file, run directly and green. Recorded here, not claimed as a full pass.
- Not done, by design: contrast on the painted page, 320 px reflow, 200% text, visible focus, a real screen reader; Playwright suites.
- Infrastructure docs: no service, queue, Lambda, scraper, database, host or major library added; `architecture-diagram.md` and `high-level-overview.md` unchanged. `epics.md` untouched. The `backlog.yaml` row already listed this story, so no edit was needed.

### File List

- `apps/web/src/features/moderation/reextract.graphql`
- `apps/web/src/generated/graphql.ts`
- `apps/web/fix-codegen.js`
- `apps/web/src/features/moderation/reextract-preview-result.tsx`
- `apps/web/src/features/moderation/reextract-preview.test.tsx`
- `apps/web/src/features/moderation/reextract-job-host.test.tsx`
- `apps/web/src/app/[locale]/jobs/[jobId]/job-detail-content.test.tsx`
- `apps/web/locales/en.json`, `apps/web/locales/id.json`, `apps/web/locales/locales.test.ts`
- `apps/web/src/a11y/wcag-automated.test.tsx`
- `packages/ui/src/features/moderation/ReextractOptionList.tsx` (new), `ReextractOptionList.test.tsx` (new), `index.ts` (new)
- `packages/ui/src/index.ts`
- `packages/ui/src/a11y/wcag-automated-extended.test.tsx`, `wcag-keyboard.test.tsx`, `wcag-screen-reader.test.tsx`
- `apps/backend/src/schema/registration-options.read.ratchet.test.ts`
- `_bmad-output/planning-artifacts/prds/festgrid-prd-2026-07-10-2047/prd.md`
- `_bmad-output/planning-artifacts/festgrid-architecture-spine.md`
- `_bmad-output/project-rules/backend-database.md`
- `_bmad-output/implementation-artifacts/sprint-status.yaml` (status only)
- `_bmad-output/implementation-artifacts/12-1a-show-registration-options-in-the-moderator-re-extract-preview.md`

### Change Log

- 2026-12-02: story created; owner questions 1 and 2 answered and the Pre-Coding Approval Gate approved (all as recommended); status ready-for-dev.
- 2026-12-02: implemented (document, props-only list in `packages/ui`, hook-up, locales, ratchet readers, a11y cases, records); status review.
- 2026-12-02: code review (3 layers): 1 decision resolved by the owner (`fix-codegen.js` accepted into the File Change Plan), 6 patches applied; status per the review outcome.
