# Story 12.5a: Read the registration options and show the Register call to action in the bar

## Story Details

- Epic: 12 (Registration, CTA bar and prices)
- Story ID: 12.5a
- Status: done
- Process tier: Full
- Created: 2026-12-23 (`bmad-create-story`, ritual pipeline batch `s-C6c`, slice C6c, holds this story only)
- Base branch: `claude/s-C6c`, created from the neobrutalism prototype branch (PR 367), which the owner has since **merged into `master`** (merge commit `ca72bfc`, 2026-12-23; the branch `claude/eager-newton-5d9ld6` is gone). The code pull request targets **`master`**. A review of this story's diff compares against this story's own baseline commit (`24be1ee`, the `in-progress` checkpoint) or `origin/master`. Before every push merge `origin/master` into the branch (merge, never rebase) and check the merge. **No pull request is merged by an agent** (not the code pull request, not the status pull request); the owner merges. Never set `done`; the owner decides. (Created text said "not merged, targets `claude/eager-newton-5d9ld6`": superseded by the decisions file, Pre-Coding Gate item 12.)
- Deploy order: web only. No GraphQL schema change, no database change; `pnpm --filter web run check:graphql-skew` passes with no new exception. If a schema change turns out to be needed, stop and escalate.
- Sources of the owner's decisions: `decisions/s-C6c.md` (decisions file of the batch), and the owner's answers at this creation, 2026-12-23 (section "Owner decisions at creation" in Dev Notes).

## Story

As a visitor,
I want the bar to offer the way to register that the organizer posted,
so that I can sign up for an event in one tap and see where the link leads.

## Acceptance Criteria

Numbered so that tasks can cite them. "The bar" means the phone bar **and** the modal's bar (since 2026-12-23 the modal uses the same bar, `EventActionPanel variant="bar"` with `className="lg:flex"`, at every width; the cream `footer` variant is unused by the modal and is **not built for**). "The side card" means the `aside` variant (page route, from `lg`).

1. **Read (epic AC 1).** The bar and the side card read `Query.registrationOptions(eventId)` with a client query after hydration, never in the cached event read and never part of `Query.events` (Story 12.3). It is **one** network request per event and locale, shared with Story 12.10's contact section (see Dev Notes, "The read"). While it is pending, the primary slot of the bar and of the side card is a fixed-size skeleton (`role="status"`, `aria-busy="true"`, a localized label); an error is treated as no options and the bar still works as before; tests cover pending, error and empty. Moving to another event (Next/Previous) never shows the previous event's option: pending skeleton first.
2. **Register is row 1 (epic AC 2, owner deviations 2026-12-04, kept).** Row 1 of the handoff's table applies when at least one **link** option exists (`type = LINK`) and the event has not ended: `resolveEventActions` (`packages/domain`) returns the new primary `REGISTER`, the icons as row 2 (Favorite, Calendar when the event has a schedule, Share), `stickyBar: true`. **Register stays when the registration window has closed** (owner deviation 2026-12-04, kept at this creation, see "Owner decisions at creation", point 3). An ended event has no bar and no Register (unchanged).
3. **Button text (epic AC 2).** The text comes from a local pure map per event type in `packages/domain` with the fallback "Register" (EN) / "Daftar Sekarang" (ID); an option's own label is **never** the button text. Closed key list in Dev Notes, "Locale keys".
4. **Primary option (epic AC 3, owner decision 2026-12-23).** The read's order is not meaningful, so the primary option is chosen by a pure rule in `packages/domain` (`pickPrimaryRegistrationOption`: an option that is not low-confidence first, then one with a safe label, then the host, then the id as a stable tie-break). **Only that primary option is rendered until Story 12.6 adds the sheet.** The other options are **not** rendered anywhere: no bar kebab, no rows in the header "More actions" menu, no new button. This **replaces the epic clause "the others are plain `/go/{id}` link rows ... in the bar's kebab"** (owner, 2026-12-23, "Primary only for now"); the epic text is amended in the same change (Task 9). An event with two or more links shows one for now; all options are still read.
5. **The anchor and the trust lines (epic AC 4).** The Register action is a plain anchor to `/go/{id}` (never an organizer or scraped URL, never `next/link`), `target="_blank"`, `rel="noopener noreferrer"`, with the destination host visible next to it. Its accessible name contains the visible text, the host and "opens in a new tab" (WCAG 2.5.3). An option whose `destinationKind` is `SHORTENER` or `LINK_HUB` shows the caution text of Story 12.3a ("Opens another page via {host}", component `DestinationCaution`) where the host is shown; a `DIRECT` option shows nothing extra. An option read from an image (`lowConfidence`) shows a low-confidence mark (text plus an icon with a name, never colour alone) and a link to the original post (see Dev Notes, "The original-post link", and Pre-Coding Gate item 7).
6. **The bar's layout (owner decision 2026-12-23, "host line in the left block", with conditions).** When Register is the primary, the bar is always the **one-row** layout (status block left, the Register button right at its content width, 40 px tall with the existing 48 px hit area; that ledger entry is reused, not widened). The left block shows, top to bottom: (a) the status lines when there is one: the caption "Status pendaftaran" (12 px, not the prototype's 10 px) over the status text (registration first: "Terbuka s.d. {date}", the pulsing dot as in the prototype; without an open registration window it falls back to the LIVE text of Story 12.5 when the event is LIVE, without the caption; otherwise no line); (b) one host line (12 px): "Membuka {host}" / "Opens {host}", or for a shortener or link hub the caution text, which contains the host; (c) for a low-confidence option one more line: the mark text and the link to the original post. Text in the block is at least 12 px; no 44 px target shrinks. The bar's height is no longer fixed for this layout (a minimum, growing with its lines); measured values are recorded in the parity ledger and in the story's Dev Agent Record (estimates: about 76 px with the registration lines, about 70 px without a status line, 92 px or more with the low-confidence line; **measure them**). The **skeleton stays the 64 px stacked bar**; the shift when the real bar replaces it is an owner-accepted deviation (like the LIVE bar's) and a test pins both classes. The pending state is the stacked 64 px bar with a skeleton button in the primary slot.
7. **The side card (epic AC 1, "side card").** From `lg` the side card shows the same primary, the same host and caution lines, the low-confidence line and the registration status text under or beside the button (room is not a problem; the card keeps its 352 px width, its three labelled secondary buttons and its sticky position). The card's skeleton keeps its height class; a Register card is taller than the skeleton (accepted, same kind as the existing Directions shift; recorded, not hidden).
8. **The registration chip (owner decision 2026-12-23, "Open only").** The title block's badge row (`EventTitleBlock`, `packages/ui`) shows one yellow chip "Pendaftaran dibuka" (EN "Registration open") with the prototype's pulsing coral dot (decorative, `motion-safe`), **only while** a schedule row with stored `stage = registration`, real dates (not `displayIsDummy`) and a started, not ended window is running now (also not a vendor or sponsor call, see Dev Notes, "The registration window"); otherwise **no chip**. No "opens soon" and no "closed" state, and the chip **never** shows just because the Register button shows. It is plain text in the badge row (no live region, no `aria-live`), at least 11 px, in both themes. No other chip is added.
9. **Dead fields and the ratchet (epic AC 5).** `apps/web/src/features/events/queries.graphql` stops selecting the dead `Schedule.ticketUrl` and `Schedule.registrationUrl` (no column, no resolver; `getEventBySlug`). **Every file this story owns that mentions `registrationOptions` or the descriptor type** (its `.graphql` document, the query hook, the pure helper that picks and maps, and the wrapper if it names them) is added to `ALLOWED_READERS` in `apps/backend/src/schema/registration-options.read.ratchet.test.ts`, each with a reason and the story, in this story's own pull request; metadata, share and analytics files and the cached event read stay banned even when listed. The list is in Dev Notes, "ALLOWED_READERS".
10. **Quality gates (epic AC 6).** EN + ID copy for every new word; tokens only (`bg-brand`, `bg-secondary`, `border-ink`, `shadow`, `BUTTON_PRESS_CLASS`, `z-chrome`), no hard-coded hex; text floor 11 px for badges and 12 px for other small text (A-9 and A-11 only where already recorded); dark mode (`.dark`) works; lucide icons (the one-row bar's solid icons come from `SolidIcon` as the existing primary does); cases in the axe, keyboard and screen-reader suites; `pnpm --filter web run check:graphql-skew` passes with no added exception; no new analytics event (AD-55 rule 4) and `ph-no-capture` on every new root.
11. **Prototype parity (owner, 2026-12-23).** Use the `prototype-parity` skill with target frames `detail-mobile` and `detail-desktop`; re-run the registered manifests the classifier lists (`event-action-bar-neobrutalism-prototype-parity.ts`, `event-title-block-prototype-parity.ts`, and any other it names); update the changed ledger entries (accepted or open, pinned to live and reference values); **never widen a tolerance**. The entries this story closes or changes: the "STATUS PENDAFTARAN" caption (now built at 12 px, so a size difference), the registration chip in the badge row (the place chip no longer moves to a second row), the bar's height with the host line.
12. **Evidence.** After each finished visible element: screenshots at 390, 768 and 1280 px, light and dark, page and modal, with **fictional** data. Manual device checks and real-data checks stay "NOT done" unless someone really ran them.

**Where the code differs from the AC text as written (the AC meaning is unchanged; see "Dev Agent Record, Deviations from the story text"):** AC 1 and AC 5 say the option's `destinationKind` is read: the web document does not select that field, it derives the kind from the selected `destinationHost` with `classifyDestinationHost` (the same pure function the API uses, so the two never disagree; selecting the enum made codegen emit `DestinationKind` twice, a new tsc error). AC 6 estimates (about 76 / 70 / 92 px) were replaced by measured values (80 / 74 / 96 / 114 px at 390 px) and its low-confidence line may use two visual lines (the link wraps under the mark text when it does not fit). AC 11 and AC 12: the parity ledger and the page and modal screenshots are NOT done (see Completion Status).

## Tasks / Subtasks

- [x] **Task 1: domain rules, pure (AC: 2, 3, 4)** in `packages/domain/src/events/`, 100% unit coverage, no React, no DB/Node-only import
  - [x] 1.1 `pick-primary-registration-option.ts`: `pickPrimaryRegistrationOption(options)` over `LINK` options only; returns `null` for none; sort key in the exact order of AC 4 (lowConfidence false first; label present before absent; host ascending by code-unit comparison, absent last; id ascending); never mutates the input; works on a structural type (`{ id, type, label, destinationHost, lowConfidence }`).
  - [x] 1.2 `registration-button-label-key.ts`: `getRegisterButtonLabelKey(types)` returning one of the closed keys (Dev Notes, "Locale keys"); the first listed type that has an entry wins, else the default key; an unknown or empty list gives the default.
  - [x] 1.3 `resolve-event-actions.ts`: add `'REGISTER'` to `EventPrimaryAction`, add the input `hasRegisterOption` (optional, default false), row 1 first as in AC 2; update the file's header comment (row 1 is built; row 3 still deferred); cases: ended wins over Register, Register with and without a schedule, and every old row unchanged.
  - [x] 1.4 Export the new functions and `isVendorRegistrationTitle` (today only in its own module) from `packages/domain/src/events/index.ts`; `public-api.test.ts` loads every barrel.
  - [x] 1.5 Run `pnpm --filter @festgrid/domain test` (the c8 100% gate) and regenerate `docs/badges/domain-coverage.json` with `pnpm coverage:badge` if coverage moves.
- [x] **Task 2: the registration window helper, pure (AC: 6, 8)** `packages/ui/src/features/events/registration-window-state.ts` next to `event-action-time-state.ts` (same dependency on the zone-aware `combineDateTime`, which lives in `packages/ui`; see Gate findings for why it is not in `packages/domain`)
  - [x] 2.1 `getOpenRegistrationWindow(schedules, now, viewerTimezone)` returns `{ endDate: string | null } | null` per the rule in Dev Notes, "The registration window"; `now` is passed in (no clock).
  - [x] 2.2 Unit tests (`tsx`/Vitest as the package does): running row, not started, ended, dummy-date row, `isDisplay === false`, vendor title, two rows (latest end), row without an end date, zones across UTC-11 to UTC+14 through the resolved zone, a non-registration stage never counts.
- [x] **Task 3: the read (AC: 1, 9)** `apps/web/src/features/events/`
  - [x] 3.1 Extend `registration-contact.graphql` (`GetRegistrationContactOptions`) with `destinationHost`, `destinationKind`, `lowConfidence` (fields already served by Story 12.3 and 12.3a; no schema change) and update its header comment and its `ALLOWED_READERS` reason. Keep **one** document and **one** request per event and locale.
  - [x] 3.2 `use-registration-contact-options.ts`: expose the raw descriptors through the one query and keep `selectContactOptions` as a selector (contact section unchanged); add the selector for the Register option (`LINK` only, through `pickPrimaryRegistrationOption`). Do not use `placeholderData: keepPreviousData` across **events** in the wrapper (see the trap in Dev Notes); a locale switch for the same event may keep it.
  - [x] 3.3 Run `pnpm --filter web codegen` (committed `apps/web/src/generated/graphql.ts` changes only through it) and `check:graphql-skew`.
  - [x] 3.4 Remove `ticketUrl` and `registrationUrl` from `queries.graphql` (`getEventBySlug`); fix `queries.graphql.test.ts`, `mapper.test.ts` and `EventDetailWrapper.test.tsx` fixtures that name them (they are the only other mentions).
- [x] **Task 4: the panel (AC: 2, 3, 5, 6, 7)** `packages/ui/src/features/events/`
  - [x] 4.1 `EventActionRegisterPrimary.tsx` (props only): the Register anchor (`href={`/go/${optionId}`}` built inside, so the outbound-link ratchet's rule (a) holds), the pending skeleton, the accessible name; extracted from the panel so `EventActionPanel.tsx` (already about 330 lines) only chooses between primaries.
  - [x] 4.2 `RegistrationStatusBlock.tsx` and `.types.ts` (props only, no `next-intl`): the caption, status text with the pulsing dot, host line, `DestinationCaution` line, low-confidence line; variants `bar` and `aside`.
  - [x] 4.3 `EventActionPanel.types.ts` / `EventActionPanel.tsx`: a structured `registration` prop (not an overloaded `statusLine` string; `statusLine` stays for the LIVE text), pending state, the one-row layout for Register, the stacked pending layout, the aside lines; new height classes beside `BAR_HEIGHT_CLASS` (do not reuse `BAR_LIVE_HEIGHT_CLASS`). The caution line on the dark coral bar needs a tone that passes 4.5:1 there: give `DestinationCaution` a `tone` prop (`default` | `onBar`) instead of overriding its classes from outside.
  - [x] 4.4 Wrapping rule at 320 px: the right block `shrink-0 whitespace-nowrap`, the left block `min-w-0 flex-1`, the caption `truncate` and hidden below 360 px, the status text up to two lines, the host line wraps with `[overflow-wrap:anywhere]` (never an ellipsis on the end of a host), the full host stays in the anchor's accessible name; the modal at 1280 px caps the left block (`max-w-[60%]`).
  - [x] 4.5 Tests in `EventActionPanel.test.tsx` and new `RegistrationStatusBlock.test.tsx`, `EventActionRegisterPrimary.test.tsx`: three layouts (plain, caution, low-confidence), pending, ended, the two height classes, `ph-no-capture`.
- [x] **Task 5: the chip (AC: 8)** `EventTitleBlock.tsx` takes `registrationChip?: { label: string } | null` (label required from the caller, no English fallback) and renders it first in the badge row; `EventDetailView` and its types pass it through; the row also renders when the chip is the only badge; `EventDetailSkeleton` is unchanged (the chip is conditional and absent while loading; recorded). Tests in `EventTitleBlock.test.tsx`.
- [x] **Task 6: the wrapper (AC: 1 to 8)** `apps/web/src/features/events/EventDetailWrapper.tsx` (host of the data; mounts the bar, the side card and the modal bar from the same `panelProps`)
  - [x] 6.1 Read the options after hydration for the loaded event id; compute `hasRegisterOption`, the primary option, `buildDestinationCaution` (existing helper), the button label (the domain key then `t`), the status block data and the chip.
  - [x] 6.2 Pending: the primary slot shows the skeleton; error or empty: as before (Directions or Calendar).
  - [x] 6.3 The low-confidence link target (Gate item 7).
  - [x] 6.4 Tests in `EventDetailWrapper.test.tsx`: pending, error, empty, one option, two options (only one rendered), low-confidence, shortener, Next/Previous never carries the old option, an ended event, LIVE with and without a window, modal and page.
- [x] **Task 7: locale keys (AC: 3, 5, 6, 8, 10)** EN and ID in `apps/web/locales/en.json` and `id.json`, namespace `EventDetailsPage`, flat; label types and the key-parity ratchet (`mapper.test.ts`) updated; no hard-coded words in `packages/ui`.
- [x] **Task 8: ratchets and suites (AC: 9, 10)**
  - [x] 8.1 `ALLOWED_READERS` entries (list below) and the pinned list inside the test; `event-detail-outbound-links.ratchet.test.ts` stays green without a new exemption except the one Gate item 7 adds (owner approved 2026-12-23: `RegistrationStatusBlock.tsx`, value `lowConfidence.postHref`, ceiling 10 to 11).
  - [x] 8.2 `apps/web/src/a11y/token-contrast.test.ts`: the new pairs (cta-bar with the 12 px caption, status, host and caution text; the yellow chip), both themes.
  - [x] 8.3 Cases in `packages/ui/src/a11y/wcag-automated*.test.tsx`, `wcag-keyboard.test.tsx`, `wcag-screen-reader.test.tsx`: the Register anchor, the skeleton, the chip, the bar layouts; Playwright a11y and overflow scenarios for page and modal in `apps/web/e2e/registration-cta.spec.ts` (run locally 2026-12-23: 5 passed). The chip is not covered by Playwright (no seeded registration-stage row).
  - [x] 8.4 A test that the chip, status text, host and option fields never reach `generateMetadata`, share payloads or analytics (the existing ratchet already covers files; add the rendered-output case for the share payload builder).
- [x] **Task 9: documents (AC: 4)** `epics.md` Story 12.5a already carries the amending note written at creation (2026-12-23; correct it if the gate changes a decision); `_bmad-output/project-rules/frontend-ui.md`: the action-panel bullet (Register primary, the one-row bar with the host line, the chip, the caption now built) and the "Not in the live" sentences about the caption; `design-artifacts/` is not edited here (next `bmad-ux` run).
- [x] **Task 10: parity and evidence (AC: 11, 12)** done 2026-12-23 by the root session: entry `bar-neobrutalism-mobile-register` added (16 accepted, 0 open), title-block entry now compares the chip (14 accepted, 0 open), Directions entry 8 accepted, 0 open; page and modal screenshots of the real app at 390, 768 and 1280 px, light and dark, plus 320 px cases, fictional data (sent to the owner in chat, not committed). The reference icons were measured with Font Awesome 6.4.0 from npm in place of the blocked CDN link (the frame file was restored).
- [x] **Task 11: verification before each report (owner's list)** `packages/ui` and `apps/web` vitest and eslint; `apps/web` `tsc` (baseline 51 errors, **no new one**); `packages/visual-audit` lint and the manifests; then CI on the pushed commit. Never a loosened rule, tolerance, skip, retry or raised baseline to get green. (Done except "the manifests" in the sandbox and "CI on the pushed commit", which runs after the pipeline pushes: see Completion Status.)

## Dev Notes

### Owner decisions at creation (2026-12-23)

Recorded from the decisions file and from the answers at this creation (the first two answers came from the owner's own reply relayed by the prototype session; they are the owner's, the third and fourth were given on the owner's delegation; each says so).

1. **Chip text: "Open only"** (owner's own answer, 2026-12-23, prototype session chat). Exactly AC 8.
2. **Bar status order: registration first, LIVE as fallback** (prototype session on the owner's delegation; **an assumption, not a recorded owner decision**: it is Pre-Coding Gate item 4 so the owner can reverse it).
3. **Closed rule: Register stays** (prototype session on the owner's delegation; source `epics.md` Story 12.5a, owner deviation 2026-12-04). **Open point for the owner:** the web can now read `schedules.stage` (Stories 11.4, 11.25), which weakens the reason for that deviation ("the web cannot know the window yet"). The build keeps Register; reversing it is a one-line change in `resolveEventActions`' caller plus the window helper and needs the owner.
4. **Other options: "Primary only for now"** (owner's own decision, 2026-12-23, "C" in the prototype session; the root checked the transcript). AC 4.
5. **Host visibility: "host line in the left block"** (prototype session on the owner's delegation, with conditions: text at least 12 px, no 44 px target shrinks, the 40 px button's ledger entry is reused, the skeleton-to-bar height difference is recorded, and "the bar grows from 70 px" is its own Gate item (item 3) so the owner can reject it). AC 6.
6. **The modal footer is the bar** (owner, 2026-12-23): correction of the epic text, AC intro.

### Current code state, what this story changes, what must be preserved

Read in full while creating this story (the UPDATE files):

- **`packages/ui/src/features/events/EventActionPanel.tsx`** (326 lines): props-only panel with the variants `bar`, `aside`, `footer`, `row`; primaries Directions and Add to calendar; `rowMode = isBar && !!statusLine` makes the one-row bar (`BAR_ROW_CLASS`, fixed `BAR_LIVE_HEIGHT_CLASS` 70 px: status `<p>` left (single `truncate` line, comment says the "Registration status" caption belongs to 12.5a), the primary (40 px, `px-5 py-2.5 text-xs`, `after:-inset-y-1` 48 px hit area, solid icon) and the calendar `IconButton` right); the stacked bar (`BAR_CLASS`, `BAR_HEIGHT_CLASS` 64 px + border); the aside card (352 px, sticky, `ASIDE_SKELETON_HEIGHT_CLASS` 134 px); skeleton `EventActionPanelSkeleton`. The Directions primary renders its trust line as sr-only text in the one-row bar. **Preserve:** every existing primary, the fixed-name favorite with `aria-pressed`, `ph-no-capture` on every root, the `lg:hidden` / `lg:flex` pair, the skeleton at 64 px, the `useScrollEndWiggle` ref on the primary.
- **`packages/ui/src/features/events/EventActionPanel.types.ts`**: `EventActionPanelLabels` (parity with `EventDetailsPage` keys, ratchet in `mapper.test.ts`), props with `statusLine?: string | null`.
- **`packages/domain/src/events/resolve-event-actions.ts`**: first match wins, rows 5 (ended), 2 (Directions within 24 h or live with a place), 4 (Add to calendar), none; the header comment says row 1 arrives with this story.
- **`packages/ui/src/features/events/event-action-time-state.ts`**: `getEventActionTimeState`, `getEventActionLiveEnd`; both keep a **TEMPORARY** step (`selectEventStageRows`: only title-rule `event` rows can make LIVE or STARTS_SOON) that exists "until the web can read the stored stage". The web reads the stage now, but **removing that step is out of scope** (it changes 12.5's owner-decided behaviour and needs stored stages proven for every active event). Do not touch it; the new helper reads the stored `stage` directly because the registration chip is new behaviour.
- **`packages/ui/src/features/events/EventTitleBlock.tsx`**: badge row (category tiles, type tiles, place chip), the row renders only when it has tags or a place; the file comment already says the registration chip "joins this row" with this story.
- **`apps/web/src/features/events/EventDetailWrapper.tsx`** (1346 lines): computes `timeState`, `panelActions = resolveEventActions(...)`, `statusLine` (LIVE text), `panelProps`, `isPanelLoading`; mounts the bar in `<BottomBarSlot>` (`barNode`), the aside (`asideNode`, page route only), the modal bar (`<div className="shrink-0"><EventActionPanel variant="bar" ... className="lg:flex" /></div>`, skeleton with `lg:block`), the `row` variant for an ended event, the kebab (Correct data, Report) and `<RegistrationContacts key={eventId}>` (Story 12.10, after hydration). **Preserve:** the page/modal split, the ended-event behaviour, the slot rules of Story 12.5b, the kebab items (unchanged: no registration rows).
- **`apps/web/src/features/events/registration-contact.graphql`, `use-registration-contact-options.ts`, `RegistrationContacts.tsx`**: Story 12.10 part B: the descriptor read for WHATSAPP and PHONE with `maskedPhone` and `whatsAppMessage(locale)`; `selectContactOptions` drops everything else ("`LINK`, `FILE` and `CONTACT` options are left to Stories 12.5a and 12.6"); query key `["registrationContactOptions", { eventId, locale }]`; 8 s timeout, one retry, `throwOnError: false`, `placeholderData: keepPreviousData`.
- **`apps/web/src/features/events/destination-caution.ts`** (+ `DestinationCaution.tsx` in `packages/ui`): `buildDestinationCaution(kind, host, t)` returns `null` for `DIRECT` or no host; `useDestinationCaution()` is "for the readers Story 12.5a and 12.6 will add" (backlog row `FIND-261220-mnl` says the hook is unused, untested and cast past next-intl's key check: if this story uses the hook, add its test and drop the cast; if it uses `buildDestinationCaution` directly, say so in the Dev Agent Record).

### The read (the one request)

Server State (React Query), one document. Two queries on the same field would double the requests per event page, so the 12.10 document is extended instead of adding a second one. `whatsAppMessage(locale)` is already part of it; the locale stays in the key. Keep the 8 s timeout and the one retry. An error is "no options": the bar renders as it did before this story.

**Trap (Next/Previous):** `placeholderData: keepPreviousData` keeps the previous key's data **for the same observer**. `RegistrationContacts` is remounted per event (`key={eventId}`), so it never carries data over; the wrapper is **not** remounted when the event changes, so a hook used there with `keepPreviousData` would show event A's Register link on event B's bar (a wrong-destination bug). In the wrapper use the query without `keepPreviousData` across event ids (key by event id, `isPending` true for a new id, so the skeleton shows); a locale switch for the same event may keep its data. A test covers Next and Previous.

### The registration window (chip and status text)

A schedule counts as an open registration window when **all** hold: `stage === 'registration'`; `displayIsDummy !== true` (a dummy date gives no window); `isDisplay !== false`; `!isVendorRegistrationTitle(title)` (`packages/domain`, a call for vendors, tenants, booths or sponsors is not a visitor's registration; **this narrowing is an addition of this story, Gate item 9**, because the web does not read `registrationAudience`); it has started and has not ended, read in its own RESOLVED zone else the viewer zone (`resolveScheduleTimezone`, `combineDateTime`, `isEventEnded`, the same as `getEventActionLiveEnd`); a date with no time is 00:00 in that zone. The status text date is the end date of the running row that ends last (venue time, formatted like the LIVE text with `Intl.DateTimeFormat` in the UI locale, `timeZone: "UTC"` on a noon-UTC anchor as the wrapper does); no running row has an end date gives "Terbuka" / "Open". The chip and the status text come from the same helper, so they never disagree. `now` and the viewer zone come from the wrapper's existing `nowMs` and `viewerTimezone` (not settled means no chip and no status line, as for `timeState`).

### The panel's data and the ratchets

- The Register anchor builds `/go/${optionId}` **inside** `EventActionRegisterPrimary` (a `/go/` template satisfies rule (a) of `event-detail-outbound-links.ratchet.test.ts`); a prop named `href` carrying that address would be a finding, which is why Story 12.10 needed an exemption for `openHref` and this story does not.
- Keep descriptor field names out of `packages/ui`: the regex of the read ratchet (`registrationOptions|RegistrationOptionDescriptor|RegistrationOptions|destinationKind|DestinationKind`) flags any web, UI or analytics source that contains them. The UI props use `optionId`, `host`, `caution`, `lowConfidence`; the wrapper's pure mapper maps the descriptor to them. A UI file that still matches must be added to `ALLOWED_READERS` with a reason.
- **ALLOWED_READERS (expected list, written at creation; confirm against the final diff):** already listed: `registration-contact.graphql` and `use-registration-contact-options.ts` (12.10 part B; update their reasons to mention this story's use) and `destination-caution.ts` (12.3a). New entries expected: `apps/web/src/features/events/registration-primary.ts` (the pure mapper from the descriptor to the panel's props; reads kind and host only, never a URL or a number) and `apps/web/src/features/events/EventDetailWrapper.tsx` **only if** it contains one of the tokens (prefer to keep them in the mapper and the hook so the wrapper stays out; the wrapper is large and mixes concerns). Test files, `generated/` and non-listed files stay banned. The test also pins the list's `{ file, story }` pairs: update that pinned array.
- **The original-post link (Gate item 7).** The AC wants "a link to the original post". The post address is a non-`/go/` URL; the outbound-link ratchet is default-deny and its exemption list "can only shrink; a new entry needs the owner" (ceiling 10). Default of this story, **needing the owner's approval at the gate**: one new named exemption (file `RegistrationStatusBlock.tsx`, value of the post-link prop, count 1, reason: the link to the source post of an option read from an image, the same address the Sources row already links, moving source links onto `/go/` stays outside this story, as owner answer 21 of Story 12.10). If the owner declines the exemption, the fallback is a button "View original post" (`viewOriginalPostLabel`, EN and ID already exist) that moves focus to the Sources row, which already links the post under existing exemptions; no new exemption then. Do not code either before the gate is approved.

### The bar, heights and the skeleton

| State | Layout | Height |
| --- | --- | --- |
| pending options (event not ended) | stacked, skeleton in the primary slot | 64 px + border (`BAR_HEIGHT_CLASS`) |
| Register, open window | one row, caption + status + host line | about 76 px (measure) |
| Register, LIVE fallback or no status line | one row, host line (+ LIVE line) | about 70 px (measure) |
| Register, low-confidence option | one row, + mark and link line | 92 px or more (measure; cap it at 320 px so it does not run away: one line, the mark text may truncate, never the link) |
| Directions / Calendar (no option) | unchanged | unchanged |

Owner-accepted shifts (record each with its measured number): stacked pending 64 px to the Register bar; and the LIVE bar's existing 26 px. Both height classes of the old bars stay pinned by their existing tests. Keep the skeletons in sync rule: the skeleton class is not changed, so nothing else needs updating; **say so** in the Dev Agent Record.

### Locale keys (EN and ID, `EventDetailsPage`, flat)

Closed list; the English values are proposals for the owner's review at the gate (Gate item 8), the Indonesian ones follow the prototype's wording ("Daftar Sekarang", "Status Pendaftaran", "Terbuka s.d.").

| Key | EN | ID |
| --- | --- | --- |
| `registerButtonLabel` (fallback) | Register | Daftar Sekarang |
| `registerButtonLabelCompetition` | Enter competition | Daftar Lomba |
| `registerButtonLabelWorkshop` | Join workshop | Daftar Workshop |
| `registerButtonLabelSeminar` | Join seminar | Daftar Seminar |
| `registrationStatusCaption` | Registration status | Status pendaftaran |
| `registrationStatusOpenUntil` (`{date}`) | Open until {date} | Terbuka s.d. {date} |
| `registrationStatusOpen` | Open | Terbuka |
| `registrationChipLabel` | Registration open | Pendaftaran dibuka |
| `registerDestinationText` (`{host}`) | Opens {host} | Membuka {host} |
| `registerLowConfidenceMark` | Read from an image, check the post | Dibaca dari gambar, periksa postingannya |
| `registerLoadingLabel` | Loading registration | Memuat pendaftaran |

Reused: `linkOpensNewTabLabel`, `destinationCautionText`, `viewOriginalPostLabel`, `liveStatusUntil`, `liveStatusNow`. The domain function returns the **key name** only; `t(key)` is applied in `apps/web` (no `next-intl` in `packages/domain` or `packages/ui`). The accessible name of the Register anchor is the visible label + " " + the host text + " " + `linkOpensNewTabLabel`.

### Analytics (AD-5)

**No new analytics event.** AD-55 rule 4 excludes registration options from analytics events; `ph-no-capture` stays on every root (the new status block is inside the panel root). The handoff's "log option id only" is not taken up; if the owner wants a click count, that is a new AD-5 Rule 3 entry in its own decision (Gate item 10).

### State, loaders, i18n, packages

- **State:** Server State (React Query) for the read; nothing in `nuqs` or `zustand`. The window state is derived from props at render time (no state).
- **Loader:** Non-Blocking, a Skeleton in the primary slot (the localized `registerLoadingLabel`, `role="status"`, `aria-busy="true"`); no overlay, no spinner.
- **i18n:** every visible word is a required label resolved by the caller; logical spacing classes (`ms-*`, `me-*`); dates through `Intl.DateTimeFormat` with the active locale.
- **Reusable pieces:** UI in `packages/ui/src/features/events/` (`EventActionRegisterPrimary`, `RegistrationStatusBlock`, the chip prop of `EventTitleBlock`); pure logic in `packages/domain/src/events/` (the pick rule, the label-key map, the new row of `resolveEventActions`). The window helper stays in `packages/ui` (it needs `combineDateTime`, see Gate findings). No new dependency; the package rules (React Query and `graphql-request` only in `apps/web`, no `zod` in domain) are unchanged.
- **Cloud and infra:** none. No service is set up, so no `SETUP_WALKTHROUGH.md` change; no infra docs change (CLAUDE.md section 4 does not trigger).

### Architecture & UX Gate Findings

**No blocking gap found** (Gate 1, Gate 2 and Gate 3). Gate 1 and Gate 3 were **not run again**: the Epic 12 readiness report is swept (`epic-12-readiness.md`, `swept: true`). Cited findings that apply: **G1-1** (web only, no split; the field is deployed by Story 12.3, `/go/` by 12.4); **G1-9** (the registration read is already a `PUBLIC_ROOT_FIELDS` entry, nothing new is added); **G1-10** (`ph-no-capture` on the bar). Lightweight guard: nothing in this story is a new external service, data entity or infra dependency that the sweep did not see (no new field, no new table, no new queue); the one addition is a client use of an existing field.

**Gate 2** (UI complexity and reusability, Freya, 2026-12-23) found:
- **OK, absorbed here:** the status block as its own props-only component (`RegistrationStatusBlock`), the chip (one badge, no logic of its own), the window helper (one consumer pair).
- **ADJUST, applied:** the Register primary and its skeleton go in a sibling file (`EventActionRegisterPrimary.tsx`) because the panel is already about 330 lines; a structured `registration` prop instead of overloading the `statusLine` string; a height class for the Register bar, not `BAR_LIVE_HEIGHT_CLASS`; a `tone` for `DestinationCaution` on the dark bar; the contrast pairs recorded; the 320 px wrapping rule; the Register aside card is taller than its skeleton (accepted).
- **SPLIT suggested, not done:** moving `combineDateTime` (today in `packages/ui/src/features/events/format-event-date.ts`) into `packages/domain` so the window helper could live there. Not created as a prerequisite story, because it is not blocking: the existing time-state helpers it sits beside (`getEventActionTimeState`, `getEventActionLiveEnd`) have the same dependency and live in `packages/ui` (precedent), a move touches every consumer of `format-event-date`, and the helper has no second consumer. If a second consumer appears, move both then. Recorded here so the owner can ask for the split instead (Gate item 11); no `sprint-status.yaml` key was added.
- **Conflict flagged, decided at the gate:** the low-confidence "link to the original post" is a non-`/go/` address; see Gate item 7.

### Data Type Compatibility & Migration Requirements

- Compatibility finding: **No mismatch found.** The descriptor fields this story reads (`id`, `type`, `label`, `destinationHost`, `destinationKind`, `lowConfidence`, `maskedPhone`) are already in `registration-options.graphql` (`RegistrationOptionDescriptor`) and in the domain type `RegistrationOptionDescriptor`; nullability: `label`, `destinationHost`, `maskedPhone` are nullable, `destinationKind` and `lowConfidence` are non-null. The schedule fields `stage` (enum `ScheduleStage`, lower-case values `event | registration | ...`), `isDisplay`, `displayIsDummy` are already selected in `getEventBySlug` and in `ScheduleDetail`.
- Impacted fields/contracts: the web document `GetRegistrationContactOptions` (three more fields); the web document `getEventBySlug` (two fewer fields, `ticketUrl` and `registrationUrl`).
- Required DB migration changes: **No changes required** (no table or column is touched).
- Required TypeScript type changes: the generated `apps/web/src/generated/graphql.ts` (through codegen only); `EventPrimaryAction` gains `'REGISTER'`; `EventActionPanelProps` gains `registration`; `EventTitleBlockProps` and the detail view props gain `registrationChip`; the `ScheduleDetail` type is unchanged.
- Backward compatibility and rollout notes: web only. The API already serves every field (Stories 12.3, 12.3a, 12.10). Removing two fields from a web document is safe in any deploy order (the schema keeps them). `Schedule.ticketUrl` and `registrationUrl` stay in the schema (removing them is a later API-only story, if ever).
- Verification checks: `pnpm --filter web codegen` leaves no diff beyond the intended one; `check:graphql-skew` passes with no new exception; `registration-options.read.ratchet.test.ts` green; the `mapper.test.ts` key-parity ratchet green; the domain 100% gate.

### Previous story intelligence

- **Story 12.5** (done, the bar, the side card, the modal bar; file read by sections): the panel is props only and lives outside the carousel; one variant visible per width; the favorite count is CSS-drawn, not DOM text (axe `label-content-name-mismatch`); an owner-accepted skeleton shift exists for the LIVE bar; every layout change there needed the skeleton, the aside and the modal checked together, and a recurring review finding was a surface (modal vs page vs skeleton) missing from a change: this story's tests cover page and modal and the skeleton in every task.
- **Story 12.10 part B** (contact section, hook, ratchets): `RegistrationContacts` is keyed by event id; the outbound-link ratchet needed named exemptions; never log or store a number (this story reads none: `maskedPhone` is not shown here).
- **Story 12.3a**: `DestinationCaution` and `buildDestinationCaution` exist and wait for this story; "nothing calls a link safe": do not word the host line as a safety claim ("Opens {host}", not "Safe link").
- **Story 11.25**: the badge row, the stage labels and `displayIsDummy` sentences; the page body is unchanged by this story.

### Git intelligence

Recent commits on the branch (`git log`): `af78805` modal header and footer are the prototype's header and bar at every width; `1f5a293` the e2e expectation of the modal bar (40 px call to action, status line); `a479000` the page-opened-from-a-list look. The bar and modal files this story edits were just changed by them: re-read `EventDetailWrapper.tsx` at the start of the dev work, do not trust line numbers here.

### Latest technical information

No new library and no version change. Existing: Next.js 15, React 19, `@tanstack/react-query` and `graphql-request` in `apps/web`, `lucide-react` 0.473 (decorative icons need `aria-hidden`, it does not add it), Tailwind with the project tokens. Web research was not needed.

### Project Structure Notes

Files follow the existing layout: pure domain logic in `packages/domain/src/events/`, UI in `packages/ui/src/features/events/`, web data code in `apps/web/src/features/events/`. File ownership of this batch (the prototype session does not touch them): `EventDetailWrapper.tsx` and its test; `EventActionPanel.tsx`, `EventActionPanel.types.ts` and their tests; the title block in `EventDetailView`; `queries.graphql`, the registration hook, locales, `ALLOWED_READERS`, the a11y suites. A change to any other file stays minimal and is **named in the report**.

### References

- [Source: `_bmad-output/planning-artifacts/epics.md` "Story 12.5a"; "Story 12.5"; "Story 12.6"]
- [Source: `_bmad-output/planning-artifacts/sprint-change-proposal-2026-11-24-registration-extraction.md` and `sprint-change-proposal-2026-12-17-registration-link-rule.md`]
- [Source: `_bmad-output/planning-artifacts/event-registration-cta-handoff-2026-11-20.md` section 2 (D1 to D12) and section 4 (state table)]
- [Source: `_bmad-output/planning-artifacts/epic-readiness/epic-12-readiness.md` G1-1, G1-9, G1-10; `epic-11-readiness.md` was not needed]
- [Source: `_bmad-output/project-context.md`, "Planned changes in flight: Epic 11 and Epic 12"; `_bmad-output/project-rules/frontend-ui.md` (action panel, outbound links, contact tile, neobrutalist tokens, accessibility); `testing.md` (prototype parity gate); `security.md` (outbound links)]
- [Source: `_bmad-output/planning-artifacts/festgrid-architecture-spine.md` AD-55 (rules 3 and 4), AD-57 rule 1]
- [Source: `design-artifacts/UX-festgrid-run-1/EXPERIENCE.md` "Planned: Event Registration and Call to Action" and rules A-1 to A-10; `DESIGN.md` "Planned components" and "Neobrutalist theme"; prototype README and frames `detail-mobile.html`, `detail-desktop.html`]
- [Source: `packages/visual-audit/manifests/event-action-bar-neobrutalism-prototype-parity.ts` and `event-title-block-prototype-parity.ts`]

## Global Rules References

- [x] `_bmad-output/project-context.md` (core, index, "Planned changes in flight") and the area files `frontend-ui.md`, `testing.md`, `security.md` (the last for the `/go/` and outbound-link rules)
- [x] `_bmad-output/planning-artifacts/story-content-structure.md` (section order, status vocabulary)
- [x] Architecture spine: AD-55 (read shape, exclusions), AD-57 (links through `/go/`), AD-33 (layering tiers), AD-5 (analytics, none added)
- [x] Infrastructure docs: `docs/infrastructure/index.md` read; no backend compute, queue, API Gateway or database change, so no shard needed

## Implementation Plan (Rule-Compliant)

### File Change Plan

New:
- `packages/domain/src/events/pick-primary-registration-option.ts` (+ test)
- `packages/domain/src/events/registration-button-label-key.ts` (+ test)
- `packages/ui/src/features/events/registration-window-state.ts` (+ test)
- `packages/ui/src/features/events/EventActionRegisterPrimary.tsx` (+ test)
- `packages/ui/src/features/events/RegistrationStatusBlock.tsx`, `RegistrationStatusBlock.types.ts` (+ test)
- `apps/web/src/features/events/registration-primary.ts` (+ test): pure mapper from the descriptor to the panel props

Updated:
- `packages/domain/src/events/resolve-event-actions.ts`, `index.ts` (+ tests, `public-api.test.ts`), `docs/badges/domain-coverage.json` if coverage moves
- `packages/ui/src/features/events/EventActionPanel.tsx`, `EventActionPanel.types.ts`, `DestinationCaution.tsx` (`tone`), `EventTitleBlock.tsx`, `EventDetailView.tsx`, `EventDetailView.types.ts`, the `packages/ui` barrel export, their tests
- `apps/web/src/features/events/EventDetailWrapper.tsx`, `mapper.ts` (labels), `registration-contact.graphql`, `use-registration-contact-options.ts`, `queries.graphql` (+ tests), `apps/web/src/generated/graphql.ts` (codegen only)
- `apps/web/locales/en.json`, `apps/web/locales/id.json`
- `apps/backend/src/schema/registration-options.read.ratchet.test.ts` (`ALLOWED_READERS` and the pinned list)
- `apps/web/src/a11y/token-contrast.test.ts`, `packages/ui/src/a11y/wcag-*.test.tsx`, `apps/web/e2e/` a11y and responsive scenarios
- `packages/visual-audit/manifests/event-action-bar-neobrutalism-prototype-parity.ts`, `event-title-block-prototype-parity.ts` (ledger entries, never a tolerance)
- `_bmad-output/planning-artifacts/epics.md` (Story 12.5a text), `_bmad-output/project-rules/frontend-ui.md` (the action-panel bullet)

Not touched: Story 12.4a, Story 12.6 (the sheet), any local slice, extraction code, `event-action-time-state.ts`'s temporary stage step, the GraphQL schema, the database.

### Rule Mapping

| Decision | Rule |
| --- | --- |
| pick rule, label map, row 1 in `packages/domain` | pure logic in domain, 100% coverage; no React, no DB (project-context, Code Organization) |
| window helper in `packages/ui` | needs `combineDateTime` (UI package); Gate findings; precedent `event-action-time-state.ts` |
| one query for contacts and Register | State Management: Server State (React Query); one request; AD-55 rule 3 uncached read |
| `/go/{id}` anchor built inside the UI file | AD-57 rule 1; the default-deny outbound-link ratchet (rule (a)) |
| no descriptor tokens in `packages/ui` | the read ratchet's regex; `ALLOWED_READERS` lists the rest |
| no analytics event | AD-55 rule 4; AD-5 |
| skeleton in the primary slot, 64 px bar | Non-Blocking loader, skeleton rules (keep skeletons in sync; accepted shift recorded) |
| 12 px host and caption text, tokens, `tone` prop | text floor, A-1 colours from tokens, token-contrast test, dark mode |
| props-only components, labels from the caller | i18n rule (no English fallback in components), RTL logical classes |
| prototype parity ledger | testing.md "Prototype parity gate": pinned values, never a widened tolerance |

### Verification Plan

- Domain: `pnpm --filter @festgrid/domain test` (100% gate), badge file.
- UI and web: `pnpm --filter @festgrid/ui test`, `pnpm --filter web test`, eslint of both (`pnpm --filter web lint` includes `lint:a11y`), `pnpm --filter web exec tsc --noEmit` (baseline 51, no new error), `pnpm run test:a11y`.
- Backend ratchet: `registration-options.read.ratchet.test.ts` (run from `apps/backend`).
- GraphQL: `pnpm --filter web codegen` clean, `pnpm --filter web run check:graphql-skew`.
- Visual: `pnpm --filter @festgrid/visual-audit` lint and the manifests, `scope:classify -- --diff`, `parity:report`; screenshots 390/768/1280, light and dark, page and modal, fictional data.
- CI on the pushed commit. Not done unless run: manual device checks, real-data checks, a real screen reader.

## Pre-Coding Approval Gate

State: **APPROVED by the owner personally (popup of the root session, 2026-12-23)**, recorded in `decisions/s-C6c.md`, with: item 3 accepted (the bar grows from 70 px, about 76 px and about 92 px for a low-confidence option, measure and record; the skeleton stays 64 px); item 4 confirmed (registration first, LIVE only as the fallback); item 7 approved (the one new named exemption, ceiling 10 to 11); item 12 changed (the code pull request targets `master`, PR 367 being merged); all other points as written. Items 2 and 4 stay open points for the owner (the stage is readable now; the order is the prototype session's reading of the frames).

- [x] Scope confirmation: web only; Register primary, the left status block, the chip, the dead-field cleanup, the ratchet entries, the epic text amendment; nothing of 12.4a, 12.6, extraction or the sheet.
- [x] Architecture and boundary confirmation: domain rules in `packages/domain`; UI in `packages/ui`; one shared query; no schema, database or infra change.
- [x] Testing plan confirmation: Tasks 1 to 11 and the verification plan above.
- [x] Explicit human approval state: approved (see above).
- [x] Gate 1/2/3 prerequisites confirmed: Gate 1 and Gate 3 from the swept readiness report; Gate 2 found no blocking gap; no prerequisite story was added to `sprint-status.yaml`.

Points the owner decides at this gate (each with this creation's recommendation):

1. **Only the primary option is shown** (owner's own decision 2026-12-23, recorded): non-primary options appear only with Story 12.6; an organizer with two links shows one. Confirm the epic text amendment.
2. **Register stays when closed** (owner deviation 2026-12-04, kept). Open point: the stage is readable now; reverse it only on the owner's word.
3. **"The bar grows from 70 px"** when Register is the primary (about 76 px, about 92 px for a low-confidence option; the skeleton stays 64 px). Owner-accepted shift or reject? If rejected, the fallback is the stacked bar with the host inside the button, and the registration status moves to the chip only.
4. **Assumption to confirm or reverse:** the bar's left side is registration first (caption and "Terbuka s.d. {date}"), the LIVE text only as a fallback without an open window. This is the prototype session's reading of the frames, not an owner decision.
5. **Chip:** "Pendaftaran dibuka" / "Registration open", only while a running registration-stage row with real dates exists, never from the Register button alone (owner's own answer; recorded).
6. **Caption size:** 12 px, not the prototype's 10 px (text floor); a recorded parity difference.
7. **The low-confidence link to the original post:** one new named exemption in the outbound-link ratchet (`RegistrationStatusBlock.tsx`, count 1; **raises the pinned ceiling of 10 by one: needs the owner**), **or** the fallback button that moves focus to the Sources row (no exemption, but not literally "a link to the original post"). Recommended: the exemption, because it is the AC's text and the address is the one the Sources row already links.
8. **Button copy** (proposed English values, the table in "Locale keys"; the map has three type entries and a fallback): review the words.
9. **Narrowing added by this story:** a registration row whose title names a vendor, tenant, booth or sponsor (and a row with `isDisplay` false) never opens the chip. Confirm.
10. **No new analytics event** (AD-55 rule 4). Confirm, or ask for an AD-5 Rule 3 entry.
11. **`combineDateTime` stays in `packages/ui`** and no prerequisite story to move it was created (Gate 2 suggested it). Confirm, or ask for the split.
12. **Pull request flow:** ~~the code pull request is opened against `claude/eager-newton-5d9ld6` and waits for PR 367~~ **changed by the owner, 2026-12-23: it targets `master` (PR 367 is merged)**; nobody but the owner merges; the status pull request is built from a fresh `origin/master`.

## Owner decisions after the screenshots (2026-12-23)

These replace the matching text of AC 6 and AC 8, gate items 3 and 4, and the measured heights recorded earlier in this file.

1. **Window rule (bug fix, AC 8 changed):** `displayIsDummy` is no longer read. The database column is `is_display AND stage NOT IN ('event','other')`, so it is true for every displayed registration row and the chip and status text could never show in production. Tests and reviews did not see it because their fixtures set it false.
2. **Bar layout (AC 6 changed):** the one-row layout did not fit (128 px at 390 px, 162 px low-confidence, 242 px at 320 px). The Register bar is stacked: full-width button with the label and, 4 px below, the host (or caution text) at **8 px** (new exception A-12, below the 12 px floor, the owner's choice), the calendar control beside it, a low-confidence line above. No registration status and no LIVE line on the bar; the side card keeps the status text.
3. **Found by the real-app runs, fixed:** the two-line button failed axe `label-content-name-mismatch` (a space now joins its two lines); the chip takes the prototype's tilt and letter spacing and its dot loses the border; on the bar the button takes the prototype's 4 px shadow, side padding and 12 px label (14 px from `sm`). Measured bar heights: 72 px on a phone, 76 px from 768 px, 94 px low-confidence at 320 and 390 px.
4. Master (PR #401, place pill) was merged into the branch; two conflicts (title block row condition, visual-audit CSS file list) were resolved as unions on the owner's word.

## Owner fix after the pull request (2026-12-23)

The LIVE status of the one-row bar (Story 12.5, not the Register bar) was truncated on a phone ("Happening now · until Dec…"). On the owner's word the date is a second line below `md`, in this pull request. Measured: 70 px for English at 320 and 390 px and for Indonesian at 375 and 390 px; 110 px for Indonesian at 320 and 360 px, where the status takes its own row above the buttons.

## Done (owner, 2026-12-23)

The owner set the story `done` and asked for the merge of PR #408 ("set done dan merge sekarang"), after being told what stays unverified: manual device checks, a real screen reader, production data (whether the "Registration open" chip appears on real events), the link to the original post in a browser, and that the Vercel daily deployment limit may delay the production web deploy.

## Testing Requirements

- [x] Unit (domain, 100%): pick rule (each tie-break step, no LINK option, input not mutated), label-key map, `resolveEventActions` row 1 and every old row.
- [x] Unit (ui): the window helper (cases in Task 2), `RegistrationStatusBlock`, `EventActionRegisterPrimary`, `EventActionPanel` (three layouts, pending, ended, the two height classes pinned, `ph-no-capture`), `EventTitleBlock` (chip shown, chip alone in the row, no chip).
- [x] Integration (web, Vitest + msw): pending, error and empty read; one option; two options (one rendered, nothing else, kebab unchanged); low-confidence; shortener and link hub; Next/Previous never carries the old option; ended event; LIVE with and without a window; modal and page; the 12.10 contact section still works from the shared request (one request, asserted).
- [x] Accessibility suites: axe, keyboard (Tab order, Enter on the anchor, focus kept on the primary slot when the skeleton is replaced), screen reader (name with host and "opens in a new tab", the status lines, the chip as plain text).
- [x] Ratchets: `registration-options.read.ratchet.test.ts`, `event-detail-outbound-links.ratchet.test.ts`, `queries.graphql.test.ts`, the label-parity ratchet in `mapper.test.ts`, `token-contrast.test.ts`.
- [x] E2E (Playwright): `apps/web/e2e/registration-cta.spec.ts`, phone page light and dark, 320 px, desktop side card, modal from the list; run locally 2026-12-23 with the existing `registration-contact` and `event-details` specs (18 passed, 1 skipped).
- [x] Prototype parity: the two neobrutalism action-bar entries and the title-block entry, 0 unrecorded differences; the older `c1-calendar-primary` entry re-run unchanged (19 accepted, 2 open, both older than this story).

## Deliverables Checklist

- [x] Domain rules and their tests
- [x] Window helper and its tests
- [x] The shared read and the Register option mapper
- [x] `EventActionRegisterPrimary`, `RegistrationStatusBlock`, panel and chip changes
- [x] Wrapper wiring for bar, side card and modal bar
- [x] EN and ID locale keys
- [x] Dead fields removed from `queries.graphql`; `ALLOWED_READERS` updated
- [x] Accessibility, contrast and ratchet cases
- [x] Parity ledger updated; screenshots (fictional data) taken from the real app (not committed).
- [x] `epics.md` and `frontend-ui.md` amended
- [x] Dev Agent Record with the measured heights and the list of files changed outside the owned list

## Out of Scope

- Story 12.4a (moderator blocklist page), Story 12.6 (the sheet, tiers and the "from" price), any local slice, extraction code, the GraphQL schema, the database.
- Showing a non-primary option anywhere (owner, 2026-12-23).
- The registration-closed and opens-soon chips and texts (owner, 2026-12-23).
- Removing the temporary title-rule step of `getEventActionTimeState` (needs stored stages proven; a separate decision).
- Hiding Register when registration has closed (open point for the owner).
- A new analytics event; a bar kebab; the cream `footer` variant (unused by the modal); "Join online" (row 3); "Follow organizer".
- Editing `design-artifacts/` (the next `bmad-ux` run).
- Moving `combineDateTime` into `packages/domain` (Gate item 11).
- Any registration option of type `WHATSAPP`, `PHONE`, `FILE` or `CONTACT` as the Register primary (WhatsApp and phone stay in the 12.10 section).

## Definition of Done

- [ ] AC satisfaction (AC 1 to 12): AC 11 and AC 12 open (parity ledger for the Register state, real-app screenshots, Playwright)
- [x] Required tests passing (unit, integration, ratchets; e2e and parity stated NOT done)
- [x] Lint and type checks passing for touched packages (`apps/web` `tsc`: baseline 51 errors, no new one)
- [x] Accessibility: each new or changed control has a case in the three suites under `packages/ui/src/a11y/` (axe, keyboard, screen reader; `pnpm run test:a11y`), uses `IconButton` / `ToggleIconButton` where it is an icon-only control, and meets `frontend-ui.md` "Accessibility" rules 1 to 8
- [x] `check:graphql-skew` passes with no new exception; no loosened rule, tolerance, skip, retry or raised baseline
- [x] Story status is **not** set to `done` (the owner decides); manual device and real-data checks stay "NOT done" unless really run

## Completion Status

- [x] Story file created, status `ready-for-dev` (2026-12-23). Ultimate context engine analysis completed - comprehensive developer guide created.
- [x] Pre-Coding Approval Gate: approved by the owner (2026-12-23), see the Gate section.
- [x] Implemented and moved to `review` (2026-12-23) by `bmad-dev-story`, Tasks 1 to 9 and 11 done.
- [ ] **NOT done, left for the owner or CI:** CI on the pushed commit until it reports, manual device and real-data checks, a real screen reader.

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5.5 (`claude-sonnet-5-5`): `bmad-create-story` (2026-12-23) and `bmad-dev-story` (2026-12-23, baseline commit `24be1ee`, the `in-progress` checkpoint)

### Debug Log References

- Domain gate: `pnpm --filter @festgrid/domain test` (c8, 100%) passes; `node scripts/coverage-badge.mjs --check`: badge current.
- `apps/web` `tsc --noEmit`: the same 50 errors before and after this change (the story said 51; none new). A first codegen with `destinationKind` selected added two TS2567 errors (`DestinationKind` emitted as enum and as a type alias), which led to the deviation below.
- `check:graphql-skew`: passed, 0 accepted exceptions. `pnpm lint` (8 tasks) and `pnpm build` (8 tasks) via `run-check.ts`: passed.
- `run-check.ts --kind test` (full): all packages passed except `apps/infrastructure` (36 CDK stack tests fail with "Missing required environment variables for prod deploy: SUPABASE_URL, FIREBASE_PROJECT_ID, ..." in this sandbox; no infrastructure file is touched by this story, so this is environmental and not caused by it). The final full run: 11 of 13 turbo test tasks passed; the failures listed are all `apps/infrastructure` (34), and turbo stopped the dependent task. A direct `pnpm --filter backend test` run (the only backend file this story changed is the ratchet test, which passes 20 of 20) hit the 10 minute limit of the sandbox and showed 4 failures in the scraper-lambda daily-batch tests (`not ok 67` to `70`), which no file of this story touches; they were not investigated further here and are listed for the owner and CI.
- Parity: the sandbox's Playwright wanted `chromium_headless_shell-1234`; only 1243 was installed, so a symlink outside the repo (`/opt/pw-browsers/...`) pointed at the installed Chromium. The prototype needs the Font Awesome and Tailwind CDNs, which the egress proxy refuses (HTTP 403), so the reference icon measures 0 px there and the registered entries show differences that do not come from this change (Directions bar: `primary` box x and width, `primary-icon` size; title block: `place` width). Their live side is unchanged (the 5 accepted entries of the bar ledger still match, the stale-ledger remark for `primary.box.x/width` and `primary-icon.box.width` is the missing icon font on the reference side). No ledger value was changed to fit these numbers.

### Implementation Plan

Tasks in order: domain rules (pure, TDD) , window helper, the shared read (one document, two selectors), panel pieces (`EventActionRegisterPrimary`, `RegistrationStatusBlock`, `DestinationCaution tone`), title-block chip, wrapper wiring, locale keys, ratchets and suites, documents. Technical choices:

- **One request, two readers.** `use-registration-contact-options.ts` holds the raw descriptors in one query (`["registrationContactOptions", { eventId, locale }]`) and each reader passes its own `select`: `useRegistrationContactOptions` (contacts, `keepPreviousData`, unchanged behaviour) and `useRegisterPrimaryOption` (bar). The bar's reader uses `placeholderData` that keeps previous data only when the previous query's event id equals the current one (a locale switch keeps it, Next and Previous never carry another event's option); a hook test and a wrapper test cover it. The wrapper test asserts one request for the contact section and Register together.
- **Panel.** A structured `registration` prop and `registrationPending`; while pending (and not ended) the primary slot is `EventActionRegisterSkeleton` in the stacked 64 px bar and in the aside. Register mode is the one-row bar with `BAR_REGISTER_MIN_HEIGHT_CLASS` (a minimum, no fixed height); `BAR_HEIGHT_CLASS` and `BAR_LIVE_HEIGHT_CLASS` are untouched and still pinned. `statusLine` stays the LIVE text for non-Register bars; with Register the wrapper puts the LIVE text into the status block as the fallback (no caption).
- **Status text** is registration first (`getOpenRegistrationWindow`, same helper as the chip), else LIVE without caption. The caption is hidden below 360 px (`max-[359px]:hidden`), the host line wraps with `[overflow-wrap:anywhere]`, the left block is capped at `lg:max-w-[60%]` (modal at 1280 px).
- **Outbound ratchet.** The low-confidence post link is `href={postHref}` in `RegistrationStatusBlock.tsx` (value `lowConfidence.postHref`): the one owner-approved exemption, ceiling 11. The post address is the event's `originalPostUrl` (the address the Sources row already links); without it the mark shows without a link.
- **`ALLOWED_READERS`.** As built, only `apps/web/src/features/events/registration-primary.ts` is new (the wrapper contains none of the tokens); the reasons of `registration-contact.graphql` and `use-registration-contact-options.ts` were extended; the pinned list in the test is updated.
- **Caution helper.** The wrapper calls `buildDestinationCaution` directly (not the unused `useDestinationCaution` hook, backlog row `FIND-261220-mnl` is unchanged; its doc comment now says so).
- **Skeleton sync.** The skeleton classes are unchanged (64 px bar, 134 px card); the shift to the Register bar and card is the owner-accepted one, pinned by tests in `EventActionPanel.register.test.tsx`.

### Deviations from the story text (recorded, no AC meaning changed)

1. **`destinationKind` is not selected** (AC 1, AC 5, Task 3.1): `registration-contact.graphql` adds `destinationHost` and `lowConfidence` only; `registration-primary.ts` derives the kind with `classifyDestinationHost(host)` from `@festgrid/domain/events`, the function the API uses to produce `destinationKind` from the same host, so they cannot disagree. Reason: with the enum selected, `graphql-codegen` emitted `DestinationKind` twice (two new `tsc` errors, against the "no new error" rule). Owner: say so if the field itself must be read.
2. **Measured heights replace the estimates** (AC 6). Measured with a local Chromium on the component harness (fictional data; 1x; includes the 2 px top border), see the table below. The low-confidence line is not strictly one line: when the link does not fit beside the mark text it wraps under it (the mark text can truncate with an ellipsis, the link never), so the bar is 114 px at 390 px and 130 px at 320 px, above the "about 92 px" estimate the owner approved at the gate (the estimate said "92 px or more"). Reason: with a one-line layout at 390 px the mark text shrank to "Rea..." and at 320 px to nothing, which defeats "text plus icon, never colour alone". The owner may prefer the truncating one-line layout (98 px, mark text unreadable on a phone) or a shorter copy of `registerLowConfidenceMark`.
3. **No Playwright e2e scenarios** were written or run (Task 8.3 last clause); the unit, axe, keyboard and screen-reader suites cover the same cases at component level.
4. **Parity (Task 10, AC 11) and the real-app screenshots (AC 12) are NOT done**, for the sandbox reason in the Debug Log. What was done instead: the classifier, a re-run of the two registered manifests, and local screenshots of the component harness at 320, 390, 768 and 1280 px, light and dark, for the bar (all states) and the side card (1280 px). They are not committed (they are in the session's `/tmp`). The harness entry `event-action-panel-entry.ts` now accepts `registration`, `registrationPending`, `variant` and `className`, and `package.json`'s `build:vendor-parity-tailwind` globs now include the three new UI files (without that the render lacked `max-[359px]:hidden`, `line-clamp-2` and friends). A Register-state manifest entry and its pinned ledger belong to a run where the CDNs are reachable.
5. **Classifier verdict:** `scope:classify -- --diff` reports tier 3, "decided by `apps/web/src/generated/graphql.ts` and `EventDetailView.types.ts`" (a generated file and a types file imported widely; this change ships no style in either, and touches no shared primitive or token). The tier-1 and tier-2 files (`RegistrationStatusBlock`, `EventActionRegisterPrimary`, the panel) are the only style changes. Stated for the owner, who decides on tier 3.

### Measured bar heights (px, local Chromium, fictional data, 1x, border included)

| State | 320 | 390 | 768 | 1280 (modal bar) |
| --- | --- | --- | --- | --- |
| Register, open registration window | 96 | 80 | 80 | 80 |
| Register, LIVE fallback | 96 | 80 | 74 | 74 |
| Register, no status line | 74 | 74 | 74 | 74 |
| Register, shortener or link hub (caution) | 144 | 96 | 80 | 80 |
| Register, low-confidence option | 130 | 114 | 98 | 98 |
| Pending skeleton (stacked bar, unchanged) | 66 | 66 | 66 | 66 |
| LIVE Directions row (unchanged) | 70 | 70 | 70 | 70 |

Side card at 1280 px (352 px wide): 198 (window), 182 (LIVE fallback), 164 (no status), 198 (caution), 232 (low-confidence, link on its own line), against its skeleton of 136. The skeleton classes were not changed, so no other skeleton needed an update; the bar and card shifts above are the accepted ones.

### Completion Notes List

- Created from the epic text, the decisions file of batch `s-C6c`, the owner's answers at creation and a read of the UPDATE files (panel, types, domain rules, wrapper, title block, the 12.10 hook and document, the read ratchet, the outbound-link ratchet).
- The epic's note "the registration window is not exposed to the web" is out of date: `schedules.stage` is selected by `getEventBySlug` and mapped into `ScheduleDetail`.
- Gate 2 report summarized in "Architecture & UX Gate Findings".
- **Implemented 2026-12-23 (`bmad-dev-story`):** Register primary (domain row 1, pure pick rule, label-key map), the window helper, the shared read, the Register anchor, status block, skeleton, caution `tone`, the title-block chip, the wrapper for page, side card and modal bar, EN and ID copy (11 keys, closed list of Dev Notes), dead `ticketUrl` and `registrationUrl` removed from `queries.graphql`, ratchets (`ALLOWED_READERS`, outbound exemption and ceiling 11), contrast pairs, axe, keyboard and screen-reader cases, `epics.md` and `frontend-ui.md` amended.
- **Tests added:** domain (pick rule with every tie-break, label map, `resolveEventActions` row 1; the 100% gate passes), `registration-window-state.test.ts` (15), `EventActionPanel.register.test.tsx` (17), `RegistrationStatusBlock.test.tsx`, `EventTitleBlock` chip cases, `registration-primary.test.ts`, hook cases (one shared request, no cross-event data), 15 wrapper cases (pending, error, empty, one and two options, low-confidence, shortener, direct host, Next/Previous, ended, window and chip, dummy date, LIVE fallback, modal, one request, share payload carries none of it), the three a11y suites in `packages/ui` and the contrast pairs in `apps/web`.
- **Verification plan commands run and clean:** `@festgrid/domain test`, `@festgrid/ui` vitest (incl. `src/a11y`), `apps/web` vitest, `lint` and `build` of all 8 tasks, `check:graphql-skew`, `tsc` (no new error), the backend `registration-options.read.ratchet.test.ts` (20 pass). **Not run / NOT done:** CI on the pushed commit (the pipeline pushes), Playwright e2e, the Register-state parity entry, real-app screenshots, manual device and real-data checks, a real screen reader. `apps/infrastructure` tests fail only for missing prod environment variables in the sandbox (see Debug Log).
- **Open points for the owner (not changed here):** Register still shows after the registration window has closed (the web can read the stage now, which weakens the 2026-12-04 reason); the bar's registration-first order is the prototype session's reading, not a recorded owner decision; the low-confidence height (Deviation 2); `combineDateTime` stays in `packages/ui` (Gate item 11).
- **Follow-up round after code review 1 (2026-12-23):** the owner's answer was "apply every patch; the parity ledger and the real-app screenshots only if a browser run works in this sandbox, otherwise leave them open, untick the boxes that claim them and say NOT done". Checked in this round: (1) the prototype reference needs the Tailwind and Font Awesome CDNs; `cdn.tailwindcss.com` and `cdnjs.cloudflare.com` still answer HTTP 403 through the egress proxy, so the reference side cannot be rendered faithfully and a ledger entry pinned to reference values would be invented; (2) `pnpm exec playwright test e2e/registration-contact.spec.ts` (an existing spec) did not get past the `webServer` start (`Timed out waiting 120000ms from config.webServer`: the web dev server plus the backend with its database do not come up in time here), so no real-app screenshot or new Playwright case can be produced or verified. Result: **both patches stay `[ ]` and NOT done**; no code, test or ledger value was changed (no loosened tolerance, no invented number). Class check (same cause: a box or line that claims evidence that does not exist): Task 8.3, Task 10, the Testing Requirements E2E and parity lines, the Deliverables Checklist ledger line, the Definition of Done AC line and the Completion Status line were all re-read and already say NOT done and are unticked; "Where the code differs from the AC text" already records AC 11 and AC 12. Nothing else claims them. No test is possible for this round (documentation state only; no code change). What the owner or CI must still do: run `prototype-parity` where the CDNs are reachable and add the Register-state ledger entries; run the page and modal screenshots and the Playwright a11y and 320 px overflow cases against a working stack.
- **Files outside the owned list that changed** (kept minimal): `packages/ui/src/features/events/DestinationCaution.tsx` (`tone` prop), `EventDetailView.tsx` and `.types.ts` (pass the chip through), `packages/ui/src/features/events/index.ts` (exports), `packages/ui/src/a11y/event-action-support.tsx`, `apps/web/src/features/events/destination-caution.ts` (comment only), `mapper.ts` (one label), `packages/visual-audit/manifests/client-entries/event-action-panel-entry.ts`, `packages/visual-audit/manifests/event-action-bar-neobrutalism-prototype-parity.ts` (a reason text only, no value), `packages/visual-audit/package.json` and `vendor/tailwind.parity.generated.css` (CSS globs and the regenerated file), `packages/domain/src/events/index.ts`.

### File List

- `_bmad-output/implementation-artifacts/12-5a-read-the-registration-options-and-show-the-register-call-to-action-in-the-bar.md`
- `_bmad-output/implementation-artifacts/sprint-status.yaml`
- `_bmad-output/planning-artifacts/epics.md`
- `_bmad-output/project-rules/frontend-ui.md`
- `apps/backend/src/schema/registration-options.read.ratchet.test.ts`
- `apps/web/locales/en.json`
- `apps/web/locales/id.json`
- `apps/web/src/a11y/token-contrast.test.ts`
- `apps/web/src/a11y/wcag-automated.test.tsx`
- `apps/web/src/features/events/EventDetailWrapper.test.tsx`
- `apps/web/src/features/events/EventDetailWrapper.tsx`
- `apps/web/src/features/events/destination-caution.ts`
- `apps/web/src/features/events/event-detail-outbound-links.ratchet.test.ts`
- `apps/web/src/features/events/mapper.test.ts`
- `apps/web/src/features/events/mapper.ts`
- `apps/web/src/features/events/queries.graphql`
- `apps/web/src/features/events/registration-contact.graphql`
- `apps/web/src/features/events/registration-primary.test.ts`
- `apps/web/src/features/events/registration-primary.ts`
- `apps/web/src/features/events/use-registration-contact-options.test.tsx`
- `apps/web/src/features/events/use-registration-contact-options.ts`
- `apps/web/src/generated/graphql.ts`
- `packages/domain/src/events/index.ts`
- `packages/domain/src/events/pick-primary-registration-option.test.ts`
- `packages/domain/src/events/pick-primary-registration-option.ts`
- `packages/domain/src/events/registration-button-label-key.test.ts`
- `packages/domain/src/events/registration-button-label-key.ts`
- `packages/domain/src/events/resolve-event-actions.test.ts`
- `packages/domain/src/events/resolve-event-actions.ts`
- `packages/ui/src/a11y/event-action-support.tsx`
- `packages/ui/src/a11y/wcag-automated.test.tsx`
- `packages/ui/src/a11y/wcag-keyboard.test.tsx`
- `packages/ui/src/a11y/wcag-screen-reader.test.tsx`
- `packages/ui/src/features/events/DestinationCaution.tsx`
- `packages/ui/src/features/events/EventActionPanel.register.test.tsx`
- `packages/ui/src/features/events/EventActionPanel.test.tsx`
- `packages/ui/src/features/events/EventActionPanel.tsx`
- `packages/ui/src/features/events/EventActionPanel.types.ts`
- `packages/ui/src/features/events/EventActionRegisterPrimary.tsx`
- `packages/ui/src/features/events/EventDetailView.tsx`
- `packages/ui/src/features/events/EventDetailView.types.ts`
- `packages/ui/src/features/events/EventTitleBlock.test.tsx`
- `packages/ui/src/features/events/EventTitleBlock.tsx`
- `packages/ui/src/features/events/RegistrationStatusBlock.test.tsx`
- `packages/ui/src/features/events/RegistrationStatusBlock.tsx`
- `packages/ui/src/features/events/RegistrationStatusBlock.types.ts`
- `packages/ui/src/features/events/index.ts`
- `packages/ui/src/features/events/registration-window-state.test.ts`
- `packages/ui/src/features/events/registration-window-state.ts`
- `packages/visual-audit/manifests/client-entries/event-action-panel-entry.ts`
- `packages/visual-audit/manifests/event-action-bar-neobrutalism-prototype-parity.ts`
- `packages/visual-audit/package.json`
- `packages/visual-audit/vendor/tailwind.parity.generated.css`

### Change Log

- 2026-12-23 (follow-up round after code review 1, `bmad-dev-story`): the 2 open patches (parity ledger, real-app screenshots and Playwright cases) could NOT be applied: no browser run of the real app or of the prototype reference works in this sandbox (see Dev Agent Record). Per the owner's answer they stay open, their boxes stay unticked and the story says NOT done; no code changed in this round. Status `in-progress` to `review`.
- 2026-12-23: Story 12.5a implemented by `bmad-dev-story`; status `ready-for-dev` to `in-progress` (checkpoint pull request, `24be1ee`) to `review`. Pre-Coding Approval Gate recorded as approved. Reconciled the Status line, base branch, Gate state, task and DoD checkboxes, Completion Status, and the differences between the AC text and the code (Deviations). Epic text note and `frontend-ui.md` action-panel bullet updated with the as-built behaviour and measured heights.

### Review Findings

Code review 2026-12-23 (`bmad-code-review`, diff `origin/master...HEAD` limited to `apps` and `packages`, 49 files; Blind Hunter, Edge Case Hunter, Acceptance Auditor). 2 decision-needed, 6 patch, 0 defer; 13 dismissed as noise or by design.

- [x] [Review][Decision] Low-confidence bar is 114 px at 390 px (130 px at 320 px), the owner approved about 92 px (gate item 3); the caution case is 96 / 144 px. Already Deviation 2, but the owner has not accepted the numbers. Choose: accept the measured heights and record them, or shorten the layout (for example put the post link on the mark's line, shorten the mark text) to get near 92 px. **Decided: shorten layout. Done: mark and link now flow inline, mark copy shortened ("Read from an image"); real height NOT re-measured (needs a browser), so the 92 px target is unverified.**
- [x] [Review][Decision] While the registration read is pending (up to about 16 s: 8 s timeout, one retry) the primary slot is a skeleton, so Directions and Add to Calendar are not offered, and a LIVE bar loses its status row and then grows from 64 px to 74-130 px. The owner accepted the 64 px skeleton shift, not a 16 s wait. Choose: keep, or cap the skeleton at a short budget (about 2-3 s) and then show the non-Register primary until the read settles. **Decided: keep as built.**
- [x] [Review][Patch] The registration chip is coral, not yellow: `REGISTRATION_CHIP` uses `bg-secondary text-secondary-foreground` and its pulsing dot is `bg-brand`; AC 8 and the prototype want a yellow chip with a coral dot. Use `bg-brand text-brand-foreground` with a coral dot; move the pair in `token-contrast.test.ts` and the pinned class in `EventTitleBlock.test.tsx` [packages/ui/src/features/events/EventTitleBlock.tsx:24] **Fixed.**
- [x] [Review][Patch] AC 11 / Task 10: parity entries for the Register bar and the chip added and pinned (done 2026-12-23 after the follow-up round, by the root session on the owner's word).
- [x] [Review][Patch] AC 12 / Task 8.3: real-app screenshots and Playwright cases done 2026-12-23 (the web and backend start in this sandbox when started by hand with the test Supabase values).
- [x] [Review][Patch] "View original post" link in the low-confidence line is a 12 px text link of about 16 px height with no hit area; the project standard is 44 px (frontend-ui, Accessibility 5). Give it `min-h-11` or an `after:` hit area [packages/ui/src/features/events/RegistrationStatusBlock.tsx:2097] **Fixed (after: hit area, link inline).**
- [x] [Review][Patch] `EventActionPanel` with `primary === 'REGISTER'` and no registration data (not pending) renders no primary at all while the bar still claims the slot; fall back to the Directions / Add to Calendar primary or render the skeleton, and make `registerMode` and the primary branch agree [packages/ui/src/features/events/EventActionPanel.tsx:91,119] **Fixed (skeleton stays in the slot).**
- [x] [Review][Patch] The chip shows on an event whose `timeState` is `ENDED` when a registration row has no end date; an ended event has no Register button, so the chip says "open" with nothing to press. Hide the chip for an ended event [apps/web/src/features/events/EventDetailWrapper.tsx:890] **Fixed.**
