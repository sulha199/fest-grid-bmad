---
baseline_commit: 63a86b42cb5ff37b507049364b496f8af77b8812
---

# Story 11.25: Show the event detail page body: description, highlight list, dummy-date sentence and stage labels

## Story Details

- Epic: 11
- Story ID: 11.25
- Status: in-progress (owner answers RH and RP of 2026-12-17: eight review patches stay open, so the story is not done and not ready for review; earlier: review, dev finished 2026-12-17; the `sprint-status.yaml` row moves to `review` with the code in the package's pull request, CLAUDE.md section 6; created and refreshed by the create step of 2026-12-17)
- Process tier: **Full** (owner-approved package; the epics text said Light, escalating to Full on a schema change: none is expected, but the batch is one pull request with Story 12.5 and is judged at its larger tier)
- Slice and batch: **C6a, step 2 of 2** (step 1 is Story 12.5, task L8); one batch, **one pull request** with Story 12.5, one screenshot review at the end (owner answer K2, 2026-12-16; slice C3b is removed by the root)
- Depends on: Story 12.5 (task L8 builds first and is commit 1 of 3; the top row of L1 is coded), Story 11.13 (done: the fields below exist), Story 12.5b (done: the slot). Does **not** depend on Story 12.5a: the registration status chip is added to this story's title block by 12.5a later.

<!-- Created 2026-12-17 by bmad-create-story (an amendment-driven run of batch p-12-5d, not a pipeline create step): the owner approved the gate for the kebab (L8) and the one package "event page = prototype" as written on 2026-12-17 (`decisions/p-12-5.md`, "Gate approval for the kebab (L8) and the one package"). The text of the criteria PB1 to PB10 is the approved text of Story 12.5's file, section "PROPOSED package", copied here unchanged except for cross-references. The widening of this story's scope was typed by the owner on 2026-12-16 (epics.md, Story 11.25) and its method chosen in answers K1 and K2. The previous statement "this story renders the kebab" is replaced: the kebab and the top row are Story 12.5 (L1, L8). Nothing here merges, touches production, AWS, a secret or Gemini. -->

## Story

As a visitor,
I want the event page to tell me what the event is, what stands out and which date is real,
so that I can decide without opening the source post.

## Acceptance Criteria

The ACs are the text of `epics.md` "Story 11.25" (first criterion) and the criteria PB1 to PB10 that the owner approved as written on 2026-12-17 (numbered 2 to 11 here, each marked with its PB number). The dev agent changes no AC wording on its own. **Where the prototypes differ from these criteria, the criteria win** (`EXPERIENCE.md` A-8: translate layout and structure, never classes, markup or colours). Each part is shown only when it has data. The header row, the kebab, Back, Previous and Next are **Story 12.5** (L1, L8), not this story.

1. **The page tells what the event is, what stands out and which date is real.** **Given** the event detail, **then** the page body shows the description (`events.description`; only in the body, owner Q4: the side card keeps the action buttons), the ordered highlight list (`highlightItems`, with `highlight` as its title line), the full dummy-date sentence and the per-schedule stage labels (from the stored `stage`, which the event query already selects); each section appears only when it has data.
2. **Order and frame (PB1).** On the page route and in the modal the body is one column in this order: header row, ended notice (ended events only), title block, highlight callout, organizer row, "About this event", hashtags (directly after the "About" block), "Information and files", "Schedule and stages", "Sources", related events. Page route: the main column is the `1fr` column beside the 352 px side card at `lg` (as now); the bordered, shadowed page card around the body (`EventDetailWrapper.tsx:1269`) is removed, as the prototype has none. Modal: the five-column media/details grid (`EventDetailView.tsx:186-220`) goes; the same single column fills the dialog; the footer is unchanged. The poster or embed no longer sits above the title (PB8). The loading skeleton (`EventDetailSkeleton`) follows the new order and keeps `role="status"`, `aria-busy`, the localized label and no spinner.
3. **Title block (PB2).** A chip row above the title with the place chip (pin icon decorative, the event's place name, only when the place is filled by the same `isUnfilledValue`/`LOCATION_NOT_SPECIFIED` rule the page already uses; `text-xs`); no status chip (the registration chip is Story 12.5a and appears in this row then); the title `text-2xl font-bold tracking-tight leading-snug break-words`; under it the categories and types as tiles (`rounded-md border bg-card px-2.5 py-1 text-xs font-medium`, one neutral style); where a tile is a filter button today (`onCategoryClick`, `onTypeClick`) it stays one and gets a 44 px hit area without changing its look.
4. **Highlight callout (PB3).** A region named "Highlights" ("Sorotan") shown only when `highlight` or `highlightItems` has content: `highlight` is the title line, `highlightItems` the ordered list under it (if there is no `highlight`, the list stands alone and no item is promoted); a token-coloured callout (`bg-muted`, `text-foreground`, list `text-muted-foreground`; never white on emerald-600), a decorative icon, no label that says what kind of highlight it is (D2, Dev Notes). Its colour pairs are in `token-contrast.test.ts`.
5. **Organizer row (PB4).** Only when the event has an account: an avatar (44 px; profile image, else the initial), the display name (truncates), `@username`, and the follow control as a **labelled** button ("Follow" / "Following"; ID "Ikuti" / "Mengikuti") at least 44 px high with `aria-pressed`, in the row's right end; its accessible name contains its visible text (WCAG 2.5.3). The subscription flow (sign-in redirect, cap dialog, optimistic state, loading and pending states) is unchanged. In the shared `SubscribedAccountCard` only the `detail` variant changes (today an icon-only toggle, `SubscribedAccountCard.tsx:95-112`: a 36 px target with a gray icon); the list and other variants are not touched. The row moves from the top of the details column to below the highlight, with the bottom border of the prototype.
6. **"About this event" (PB5).** A heading ("Tentang acara") and a card holding the description with `whitespace-pre-wrap`, `text-sm text-muted-foreground leading-relaxed`; only with a description. The contact line and the private-contact message move into the "Information and files" block as its first row (nothing is removed).
7. **"Information and files" (PB6).** A heading and a two-column grid of tiles (`min-h-11`, `rounded-xl border bg-card p-3`, one column on the narrowest screens if a label would not fit), one tile per event link, **under the AD-57 rules exactly as shipped**: a plain anchor to `/go/{id}` with `target="_blank"` and `rel="noopener noreferrer"`, the text is the label, else the host, else the generic text, the host stays visible beside a label that differs from it, the "opens in a new tab" text, never a destination URL in an `href`; one generic link icon (D3, Dev Notes); the block only when there is a link or a contact row.
8. **"Schedule and stages" (PB7).** A heading with the event's place at its right when filled; a vertical rail; each schedule is a card (`rounded-xl border bg-card p-4`, the running one with the primary tint) with: a status badge derived from the time (Now, Upcoming, Ended; ID "Sedang berlangsung", "Mendatang", "Selesai") and, from the stored `stage`, the stage label (the main event is "Main event"; ID "Puncak acara"); the title; the date line, which is the **full dummy-date sentence** when `displayIsDummy` is true (11.25 AC 1, AD-59); the existing location, performers, price and timezone-clarification content; and the per-schedule calendar toggle, **unchanged in name ("Add to Calendar") and `aria-pressed`** (AC 7), with a 44 px hit area and no new visible word (D5, Dev Notes). The badge is text, not colour alone. EN and ID keys for the badges and stage labels are listed at the dev step.
9. **"Sources" and the Instagram post (PB8).** A section with the number of posts and one disclosure row per source post: the account name or `@username`, a "Main post" badge when `isPrimary`, the posted date, an external link to the original (existing labels), and, **for the primary post only**, an expand button ("View poster", `aria-expanded`) whose panel holds the Instagram embed or, without one, the event image. **Nothing is fetched or rendered for the embed until the visitor expands it**, and the oEmbed never gates the primary content (AD-16 Rule 7, as today). Non-primary posts show the link only (there is no per-post embed query, D4). With no `sourcePosts`, the existing single-post attribution (account card, original or source link) is the one row. Co-authors keep showing. The poster leaves the top of the page and of the modal.
10. **Related events (PB9).** Behaviour unchanged (lazy, per group, `useVisibleOnce`); heading and card skin follow the prototype's "More from this organizer" block (D-class only).
11. **Tests and proofs (PB10).** Per block: component cases, axe, keyboard and screen-reader cases (A-7), contrast pairs in `token-contrast.test.ts` (callout, tiles, badges, notice), EN and ID keys with the parity test, the specs `responsive-overflow.spec.ts` (no overflow at 320 to 1440 px; the last row reachable), `a11y.spec.ts` (page and modal; live, upcoming and ended; phone and desktop; light and dark; `a11y-baseline.json` still empty), `event-details.spec.ts`; and the screenshot review of the section "Screenshot review table" of Testing Requirements. No "WCAG compliant" claim.
12. **No schema, no API, nothing of Story 12.5a.** **And** no `.graphql` document changes (every field is already in `getEventBySlug`: `description`, `highlight`, `highlightItems`, `location`, `types`, `categories`, the schedules' `stage`, `isDisplay`, `displayStartDate`, `displayEndDate`, `displayIsDummy`, `sourcePosts`, `links`), no API change, no migration, no `ALLOWED_READERS` entry, no registration read, no Register button, no registration status chip, and no file this story changes mentions `registrationOptions`; `pnpm --filter web run check:graphql-skew` passes with no added exception. If a part needs a field that does not exist, that part is cut out and listed, never invented (and the story escalates alone).
13. **i18n.** **And** every new string exists in `en` and `id` under `EventDetailsPage` (keys listed in Dev Notes); existing keys are reused where the text is the same; no hard-coded text; the locale parity test passes.
14. **Records.** **And** `_bmad-output/project-rules/frontend-ui.md` is updated (the page-body order, the menu location from Story 12.5, the labelled follow button, the collapsed Sources row and the embed rule); `design-artifacts/` is not edited (its markers belong to the next `bmad-ux` run); the "PLANNED" lines of `EXPERIENCE.md` and `DESIGN.md` that this story makes true are listed in the Dev Agent Record; `epics.md` and the slice manifest are aligned by the owner's local session and the root.

## Tasks / Subtasks

The batch builds **Story 12.5 task L8 first** (commit 1 of 3, in the Story 12.5 file), then this story in two commits. Commit boundaries are for the dev and review agents; the owner reviews once, at the end, with the screenshot table. **If the package grows, Task 4 (PB8, the Instagram move) is cut out first**, because it carries the only AD-16 risk.

- [x] **Task 1: The single-column frame, the title block and the highlight callout (AC: 2, 3, 4, 11; commit 2)**
  - [x] 1.1 `apps/web/src/features/events/EventDetailWrapper.tsx`: remove the bordered, shadowed page card around the body on the page route (`bg-background border border-gray-100 ... rounded-xl my-6 shadow-sm`, `:1269`); keep `PageContainer`, the `1fr` plus 352 px grid at `lg` (`:1268`) and the side card.
  - [x] 1.2 `packages/ui/src/features/events/EventDetailView.tsx` and `EventDetailView.types.ts`: one column in the order of AC 2; remove the media column, the `lg:grid-cols-5` grid and `stackMediaAboveDetails` (`:186-220`) together with every test and caller that sets it; the poster leaves the top (Task 4 puts it in the Sources row); keep the ended notice and the `underTitle` row.
  - [x] 1.3 Title block (AC 3): the place chip, the title classes, the category and type tiles with a 44 px hit area where they are filter buttons. New small presentational components live in `packages/ui/src/features/events/` (for example `EventTitleBlock.tsx`), not inside the 1183-line view.
  - [x] 1.4 Highlight callout (AC 4): `EventHighlightCallout.tsx` (new, `packages/ui`), a labelled region, tokens only.
  - [x] 1.5 `EventDetailSkeleton.tsx` + test, `EventDetailLoading.tsx` + test, `event-preview-card.tsx` (the swipe peek skeleton): follow the new order and heights (project rule "Keep Skeletons in Sync With Their Real Component"); the `stacked` prop leaves if dead; the existing test that the view's `loading` state and `EventDetailSkeleton` are byte-identical stays.
  - [x] 1.6 `apps/web/locales/en.json` and `id.json`, `apps/web/src/features/events/mapper.ts` + `mapper.test.ts`: the new keys (Dev Notes); `token-contrast.test.ts`: the callout, tile and chip pairs.
- [x] **Task 2: Organizer row, About, Information and files (AC: 5, 6, 7; commit 2)**
  - [x] 2.1 `packages/ui/src/features/subscriptions/SubscribedAccountCard.tsx` + tests: the `detail` variant becomes the labelled follow button of AC 5 (today an icon-only `rounded-full p-2` toggle with a gray 20 px icon, `:95-112`); the `list` and other variants are not touched; `aria-pressed` stays the one state signal; the confirm-then-refetch behaviour of the subscribe toggle (project rule, FIND-022) is unchanged.
  - [x] 2.2 `EventDetailView.tsx`: the organizer row below the highlight (avatar 44 px, name, `@username`, follow button), the About block (AC 6), the hashtags list, the Information block with the contact row first and one tile per `/go/{id}` link (AC 7, AD-57 exactly as shipped, `:347-383` moves into tiles); the hashtags list sits directly after the About block (owner answer RH, 2026-12-17).
  - [x] 2.3 Tests: the `/go/` link cases of Story 12.4 part B stay green; the follow button's name contains its visible text; the subscription flow cases (sign-in redirect, cap dialog, loading, pending) are unchanged; each block is omitted without data.
- [x] **Task 3: Schedule and stages (AC: 8; commit 3)**
  - [x] 3.1 `EventScheduleTimeline.tsx` (new, `packages/ui`) or the same block inside the view: heading with the event's place, rail, cards, status badge, stage label, the dummy-date sentence (`displayIsDummy`, `displayStartDate`, `displayEndDate`), the existing location (`LocationLine`), performers, price and timezone-clarification content, and the per-schedule calendar toggle **unchanged in name and `aria-pressed`** with a 44 px hit area (today `p-1 -m-1` around a 20 px icon = 28 px).
  - [x] 3.2 `EventDetailWrapper.tsx` and `mapper.ts`: pass `stage`, `displayIsDummy` and the display dates (already mapped at `mapper.ts:113` for `displayIsDummy`; check the other fields), the labels; `EventDetailView.types.ts` (`ScheduleDetail.stage`, `displayIsDummy` exist at `:42-46`).
  - [x] 3.3 Tests: badge per state (Now, Upcoming, Ended) in EN and ID, the stage labels, the dummy sentence per stage, a row with no stage label, the toggle's name and `aria-pressed`, the batched calendar flow unchanged ("Add-to-Calendar Writes Are Batched").
- [x] **Task 4: Sources and the Instagram post (AC: 9; commit 3; cut first if the package grows)**
  - [x] 4.1 `EventSourcePosts.tsx` (new, `packages/ui`) or the view: one disclosure row per source post; the expand button and panel for the primary post only (`aria-expanded`, `aria-controls`); the existing single-post attribution and the multi-post list (`EventDetailView.tsx:537-690`) fold into it; co-authors keep showing; the existing label `sourcePostsPrimaryLabel` is the "Main post" badge.
  - [x] 4.2 `EventDetailWrapper.tsx`: the Instagram embed queries (`useGetInstagramEmbedBySlugQuery` at `:135`, which is **unconditional** today, and `useGetInstagramEmbedForEventQuery` at `:144`, enabled when the slug read is not resolvable) get an `enabled` flag that is false until the visitor expands the row; the view reports the expand through a callback; `ResolvedInstagramEmbed` (`mapper.ts:69`) is built only after it. The oEmbed still never gates the primary content (AD-16 Rule 7).
  - [x] 4.3 `InstagramEmbed.tsx` only if its loading state needs a hook for the panel; the embed skeleton inside the panel is non-blocking and localized.
  - [x] 4.4 Tests: no embed query is sent and no embed markup exists before the expand (a spy on the two query hooks); after the expand the embed or, without one, the event image shows; the page renders fully with the embed pending or failed; `event-details-instagram-csp.spec.ts` and `event-details-preconnect-header.spec.ts` stay green (they assert response headers; see Dev Notes, "The Instagram embed").
- [x] **Task 5: Related events skin, skeleton, specs and the screenshot table (AC: 10, 11; commit 3)**
  - [x] 5.1 `EventDetailView.tsx`: heading and card skin of the related block; behaviour (lazy, per group, `useVisibleOnce`) unchanged.
  - [x] 5.2 e2e: `responsive-overflow.spec.ts`, `a11y.spec.ts`, `event-details.spec.ts` (page and modal; live, upcoming, ended; phone and desktop; light and dark; `a11y-baseline.json` still empty), plus the specs that read the old top-of-page poster if any (search at the dev step).
  - [x] 5.3 The screenshot review table (specified in Testing Requirements), filled by a session that can run a browser; **empty and marked so until then**.
- [x] **Task 6: Tests across the package (AC: all)**: unit, component, axe, keyboard and screen-reader cases per changed control (A-7); the locale parity test; V1 to V8.
- [x] **Task 7: Records (AC: 14)**: `frontend-ui.md`; the Dev Agent Record with the PLANNED lines made true; File List; Change Log. The status moves only as the root's pull requests say; the story never goes to `done` before the owner decides.

## Dev Notes

### The package, the batch and the order

One batch, one pull request, with Story 12.5 (owner answers K1 and K2, 2026-12-16; gate approved as written 2026-12-17). Order: **commit 1** = Story 12.5 task L8 (the kebab in the top row, in the Story 12.5 file); **commit 2** = Tasks 1 and 2 of this story (the top half of the body); **commit 3** = Tasks 3, 4 and 5 (timeline, Sources and the Instagram post, related skin, skeleton, specs, screenshot table). Each commit is green on lint, build, unit and a11y tests on its own; CI runs on the last. After this pull request: slice C6b (Story 12.5a, after the local backfill 12.1b) adds the registration status chip to the title block's chip row and everything that reads registration options. The slice manifest, `sprint-status.yaml` and the commit are the root's.

### What stays out, and the decisions on missing data (approved 2026-12-17)

**Owner questions on missing data (each with its default; the default is the choice that removes nothing and invents nothing):** D1 the place chip shows the event's place name (the prototype shows a city, which has no field); D2 the callout has a neutral heading and no "Prize" label; D3 the information tiles share one icon (typed icons need a link kind that no story stores); D4 source rows show no thumbnail, caption snippet or role label (the post `title` is selected by the query, `queries.graphql` sourcePosts block, but is not shown to visitors today and is left out until the owner says so), and only the primary post expands to a poster; D5 the per-schedule calendar toggle keeps its name and gets no "Ingatkan" word.

**The seven deliberate differences from the prototype (owner, 2026-12-17):** no registration status chip, Register button or Registration card (Story 12.5a); the place name instead of a city in the place chip; no "Prize" label on the highlight; one generic icon on the information tiles; no thumbnail, caption snippet or role label in the Sources rows; no "Ingatkan" word on the calendar toggle; no "Follow organizer" kebab item. **Also out, not decided here:** replacing the temporary stage filter of Story 12.5's AC 4 by the stored `stage` (a separate small story; the stored stage is now in the event query), prototype colours, shadows and `/95` blurred fills (A-8, A-3), the registration-open states M1 and D1 to D6, the header row and the kebab (Story 12.5).

### Current code state, what changes, and what must be preserved

Read in full or by the relevant ranges before writing this section (UPDATE files):

- **`packages/ui/src/features/events/EventDetailView.tsx` (1055 lines after Story 12.5's L8 on this branch, presentation only; line numbers refreshed 2026-12-17).** Today: a two-column grid (`:186`), the media column first (`:187-217`: `InstagramEmbed` when `instagramEmbedStatus` is set, else `EventImage`), the details column second (`:220+`): the organizer card alone (`:221-251`; the kebab menu already left the view in L8 and lives in `EventActionsMenu`, mounted by the wrapper in the header row), the ended notice (`:253-258`), the title and the tags as pills (`:260-302`), the description as a bare paragraph (`:304-309`), the contact section (`:311-345`), the links as stacked text anchors (`:347-383`), the schedules as bordered cards (`:385-510`), the hashtags (`:512-535`), the attribution for one post (`:537-606`) and the list for two or more (`:608-690`), and the related events (`:692+`). The highlight props `highlight` and `highlightItems` are passed and **not rendered** (`EventDetailView.types.ts:212-213`). **Preserve:** every handler, the per-schedule calendar toggle contract, the add-to-calendar dialog (controlled from the wrapper), the timezone clarification for moderators, `LocationLine`, the `/go/` link rules, the private-contact message, the related-events lazy loading, `OVERLAY_MODAL_Z` uses, the ended notice and `underTitle`.
- **`apps/web/src/features/events/EventDetailWrapper.tsx`.** Owns the event query, the two embed queries (`:135-151`), the mutations, the side card (`:1268`), the page card (`:1269`), the headers and the dialogs; `mappedProps` is built through `mapper.ts` (a whitelist: `url` is never mapped). **Preserve:** the optimistic favorite, the batched calendar flow, the slot claim, the aside, the hidden and not-found views, the live region, prefetch and swipe.
- **`packages/ui/src/features/subscriptions/SubscribedAccountCard.tsx`:** the `detail` variant's follow control is an icon-only toggle (`:95-112`); other variants use the same file.
- **`EventDetailSkeleton.tsx`, `EventDetailLoading.tsx`, `event-preview-card.tsx`:** mirror the real layout and must follow it.
- **Not touched:** `AppShell`, the slot, `EventActionPanel`, `EventPageHeader` (Story 12.5), `queries.graphql`, `apps/backend`, `apps/infrastructure`, `packages/domain`, `design-artifacts/`.

**After the dev step (2026-12-17), what the code now is** (the paragraphs above describe the code before this story and are kept as the record of what changed): `EventDetailView.tsx` is the one-column body and composes `EventTitleBlock`, `EventHighlightCallout`, `EventScheduleTimeline` and `EventSourcePosts` (all new, `packages/ui/src/features/events/`, props only); the view's `LocationLine` moved into `EventScheduleTimeline.tsx`; `schedule-time-state.ts` holds `getScheduleTimeState`; `stackMediaAboveDetails` and the skeleton's `stacked` prop are gone; the view takes `onExpandPrimarySource`, `now` and `viewerTimezone`; `EventDetailViewLabels` gained optional keys with English defaults (`stageLabels` and `dummyDateSentence` are resolver and map labels wired in `mapper.ts` from `stage*` and `dummyDate*` keys, `sourcesCountLabel` from `sourcesCount`); `EventDetailWrapper.tsx` has no page card, stores the slug whose embed was requested and passes `enabled` to both embed queries, and keys the view by slug.

### The data behind each block (all already selected by `getEventBySlug`)

| Block | Fields | Notes |
|---|---|---|
| Title block | `eventName`, `location`, `types`, `categories` | place only when not unfilled (`isUnfilledValue`, `LOCATION_NOT_SPECIFIED`) |
| Highlight | `highlight`, `highlightItems` | Story 11.13; passed, not rendered today |
| Organizer | `accountId`, `accountName`, `accountPlatform`, `accountUsername`, `accountPlatformIconUrl`, subscription props | unchanged flow |
| About | `description` | only in the body |
| Information | `links` (`{ id, label, host }`), `contactInfo`, `hasPrivateContact` | AD-57: never a destination URL |
| Schedule | `schedules[].stage`, `isDisplay`, `displayStartDate`, `displayEndDate`, `displayIsDummy`, `title`, dates, `location`, `performers`, `ticketPrice`, `timezone*` | 11.13 fields exist; time state per row from `combineDateTime` and `isEventEnded` (same as the card badge) |
| Sources | `sourcePosts[]` (`isPrimary`, `account`, `postedAt`, `originalPostUrl`, `sourcePostUrl`, `coauthors`), `originalPostUrl`, `sourcePostUrl` | the post `title` is selected but not shown (D4) |
| Embed | `instagramEmbedBySlug`, `instagramEmbedForEvent` | fetched only after the expand (AC 9) |

### The dummy-date sentence and the stage labels

A dummy date is a flagged schedule whose stage is neither `event` nor `other` (PRD FR136, `EVENT-CARD-DESIGN.md` decision 5): the date line of its card reads a full sentence instead of a bare date, and the card never claims an event day. The detail form in the design is "Pendaftaran sampai 6 November 2026". Proposed copy by stage (EN and ID; the `Register by` pattern and the ID texts come from `EVENT-CARD-DESIGN.md`; the EN texts other than "Registration until" are drafts, `[ASSUMPTION]`, as that file says, and are checked by the owner at review, not decided here): `registration` "Registration until {date}" / "Pendaftaran sampai {date}"; `submission` "Submission until {date}" / "Pengumpulan karya sampai {date}"; `announcement` "Announcement {date}" / "Pengumuman {date}"; `preparation` (race-pack pickup) "Kit pickup {date}" / "Pengambilan kit {date}". Stage labels on the badge: `event` is shown as "Main event" / "Puncak acara" only for the main schedule; `registration` "Registration" / "Pendaftaran"; `submission` "Submission" / "Pengumpulan karya"; `announcement` "Announcement" / "Pengumuman"; `preparation` "Preparation" / "Persiapan"; `other` has no label. The time-state badge (Now, Upcoming, Ended; ID "Sedang berlangsung", "Mendatang", "Selesai") is computed per row with the same helpers the card badge uses (no second definition of "ended").

### The Instagram embed (AD-16 Rule 7 and the facts that matter)

- **Today** the embed is the first thing on the page, fetched unconditionally: `useGetInstagramEmbedBySlugQuery` runs for every page open (`EventDetailWrapper.tsx:135`), and `useGetInstagramEmbedForEventQuery` runs when the slug read answers `NOT_RESOLVABLE_FROM_SLUG` (`:144-151`). AD-16 Rule 7: "Primary content is never gated on the oEmbed call".
- **After this story** both queries are `enabled` only after the visitor expands the primary source row, and the page never waits for them. Non-primary posts have no per-post embed query, so they show the link only (D4).
- **Finding, not changed here:** every event-detail response carries a `Link` header with `preconnect` and `dns-prefetch` for `https://www.instagram.com` (Story 0.38, AD-21; `event-details-preconnect-header.spec.ts` asserts it). With the embed behind an expand the hint warms a connection most visitors will not use. A preconnect is a connection hint, not a fetch, so AC 9 holds; removing it would change a spec the owner set and is a separate decision.
- **CSP** for the embed (`event-details-instagram-csp.spec.ts`) is unchanged.

### State, loaders, analytics, i18n, cloud, boundaries

- **State categories.** Server State: React Query as today (the embed queries gain `enabled`); URL State: none (the filter buttons keep their current handlers); Client Global State: none. The expand state of the Sources row is **local component state** in the view, reported to the wrapper through one callback so the wrapper can enable the embed queries; it is not zustand.
- **Loaders: Non-Blocking.** The event page keeps the content-shaped `EventDetailSkeleton` (`role="status"`, `aria-busy`, localized label, no spinner, no blocking overlay); the embed inside the expanded row shows its own localized, non-blocking loading state. No blocking loader is added.
- **Analytics (AD-5).** No new event: the follow button keeps its existing events, the expand has none (nothing in an event may carry a URL or host). `ph-no-capture` is not required here (the bar carries it; this body shows no registration data).
- **i18n (AD-6), keys under `EventDetailsPage`, EN / ID** (reused: `sourcePostsPrimaryLabel` for "Main post", `moreActionsButtonLabel` stays with Story 12.5, the related-events keys): `highlightsHeading` "Highlights" / "Sorotan"; `aboutHeading` "About this event" / "Tentang acara"; `informationHeading` "Information and files" / "Informasi & berkas"; `scheduleHeading` "Schedule and stages" / "Jadwal & tahapan"; `sourcesHeading` "Sources" / "Sumber & postingan terkait"; `sourcesCount` "{count, plural, one {# post} other {# posts}}" / "{count} postingan"; `viewPosterButton` "View poster" / "Lihat poster"; `hidePosterButton` "Hide poster" / "Sembunyikan poster"; `followShortLabel` "Follow" / "Ikuti"; `followingShortLabel` "Following" / "Mengikuti"; `scheduleStatusNow` "Now" / "Sedang berlangsung"; `scheduleStatusUpcoming` "Upcoming" / "Mendatang"; `scheduleStatusEnded` "Ended" / "Selesai"; `stageMainEvent`, `stageRegistration`, `stageSubmission`, `stageAnnouncement`, `stagePreparation` and the four `dummyDate*` sentences of the previous section. Final wording is checked against the prototypes' ID text at the dev step; the parity test is the gate.
- **Cloud or external service:** none; no `SETUP_WALKTHROUGH.md` step; the browser APIs used already exist.
- **Package boundaries.** New presentational components in `packages/ui/src/features/events/` (reusable, props only, no `next-intl`, no fetching); fetching, state and handlers in `apps/web`; no zod, ajv, firebase or state library in `packages/ui`; nothing in `packages/domain` (no pure rule is added; the stage and dummy-date logic already lives there, Story 11.13).

### Architecture & UX Gate Findings

Gate 1 and Gate 3: Epic 11 was swept on 2026-11-27 (`epic-readiness/epic-11-readiness.md`, G1-1: Story 11.13 exposes the schedule's `stage`, `isDisplay`, display dates and `displayIsDummy`; it did, and they are in the event query). Nothing here needs a new service, queue, table or foundation. **Gate 2 (UI complexity and reusability): not re-run by a subagent; the owner decided on 2026-12-16 (answer K2) and approved on 2026-12-17 to build the page body and the kebab as one package.** A reviewer would have judged the story large (about 25 to 35 files across the package, the view of 1183 lines restructured); that judgment is recorded as risk below and answered by the three-commit split and the cut-first rule. Reusable pieces go to `packages/ui`.

### Data Type Compatibility & Migration Requirements

- Compatibility finding: no mismatch found.
- Impacted fields/contracts: none; every field is in `getEventBySlug` and in `EventDetailViewProps` or `ScheduleDetail` (`highlight`, `highlightItems`, `stage`, `displayIsDummy` at `EventDetailView.types.ts:42-46, 214-216`); the display start and end dates are checked at the dev step and passed through the mapper if missing from the view's type.
- Required DB migration changes: No changes required.
- Required TypeScript type changes: view prop types gain the display dates and the expand callback; the menu props leave with Story 12.5's L8.
- Backward compatibility and rollout notes: web only; the page route and the modal change together; no deploy order.
- Verification checks: `pnpm --filter web run check:graphql-skew` (no exception), `tsc --noEmit` for ui and web (no new error in a touched file), the mapper whitelist test.

### Risks of a large package and the split

- **Size.** `EventDetailView.tsx` is 1055 lines and is restructured (the media column and the organizer card's place at the top go; blocks are re-ordered); its test file is 1624 lines and the wrapper's 3296 lines; seven test files import the view; five e2e specs open "More actions". Estimate: 25 to 35 changed files. A single diff of that size is hard to review and a regression hides in it.
- **Regression surface.** The Instagram embed move touches the AD-16 Rule 7 behaviour (no fetch before expand) and the `event-details-instagram-csp` and `event-details-preconnect-header` specs; the follow control change touches the shared `SubscribedAccountCard`; the removal of the page card and the media grid touches the skeleton, the loading fallback, the peek card and the swipe carousel's slide height.
- **Browser-only failures.** Sticky inside `<main>`, the menu stacking against the side card, `backdrop-blur`, the modal's scroll and the expand panel can only be proven in a browser; the previous layout fixes needed several CI rounds for this reason (F7, F8).
- **One story in flight.** Story 12.5 is `in-progress` and its F4, F5, Task 5 and Task 7 are open; the package must not tick them.
- **Recommendation: one pull request, three reviewable commits, each green on its own** (lint, build, unit, a11y; CI on the last): **(1) L8**, the kebab component, the header slots, the wrapper wiring, the view losing its menu, the moved tests (small, Story 12.5); **(2) PB1 to PB6**, the single-column frame, title block, highlight, organizer, About, Information and files (the top half; the poster still at the top until commit 3); **(3) PB7 to PB10**, the timeline, the Sources section with the embed move, the related skin, the skeleton, the specs and the screenshot table. The owner reviews once, at the end, with the table; the commit boundaries are for the dev and review agents (the root may review commit by commit). If commit 3 grows, PB8 (the embed move) is the part to cut out first, because it has the only AD-16 risk.

### Prototype against shipped, fact by fact (the starting point; class-based numbers, **not measured in a browser**)

| # | Block | Prototype (`detail-mobile-page.html` unless said) | Shipped | Difference |
|---|---|---|---|---|
| H1 | Header row, page | Kebab at the right of the row (`:75-76`, "Opsi lainnya"), after Back, separator, Previous, Next (`:70-73`) | after L1 (coded) the row is above the page card (`EventDetailWrapper.tsx`, `navigationHeader` `:1134-1165`) with the prototype's classes (`EventPageHeader.tsx`: `sticky h-14 bg-background/85 backdrop-blur-md border-b border-border px-4`); since L8 it has a right slot (`actions`, `EventPageHeader.tsx:29,49`) that holds `EventActionsMenu` (`pageKebab`, `:1125`) | none: **done by Story 12.5 L8** (commit 1 of the package); not this story's work |
| H2 | Header row, modal | Back, separator, Previous, Next left, kebab right, `h-14` row, Close absolute (`detail-desktop-tablet-modal.html:416-424`) | `EventDetailWrapper.tsx:1134-1156`: Previous and Next left, the kebab (`modalKebab`, L8) and Close right, `mb-6 pb-3 border-b border-gray-100` | Kebab done by L8 (not this story); no separator, raw palette; row 40 + 12 + 1 = 53 px against the prototype's 56 px; the modal Back is not copied (AC 17) |
| T1 | Ended notice | `mb-4 rounded-xl border bg-muted p-3 text-sm` (`:189`) | `EventDetailView.tsx:253-258` `rounded-md bg-muted px-3 py-2 text-sm` | one line: 36 px shipped against 46 px (20 + 24 + 2 border); `rounded-md` against `rounded-xl`; ended only |
| T2 | Chip row above the title | `flex flex-wrap gap-2 mb-2.5`: status chip, category chip, place chip, each `px-2.5 py-1 text-xs` = 24 px (`:79-81`) | none above the h1 (`EventDetailView.tsx:260-262`) | **place chip missing**; status chip waits for 12.5a; the live and ended prototype states (bar-states C3, C5 `:313-314`) show category and place chips only |
| T3 | Title | `text-2xl font-bold tracking-tight leading-snug break-words` (`:82`) | `text-2xl font-bold break-words text-gray-900` (`:261`) | `tracking-tight`, `leading-snug` (about 33 px against 32 px per line); raw gray against token |
| T4 | Category and type tiles | `rounded-md border bg-card px-2.5 py-1 text-xs shadow-sm` = 26 px (`:83`) | `rounded-full px-3 py-1 text-sm`, categories `bg-primary/10`, types gray = 28 px (`:264-301`) | shape (md against full), size (12 against 14 px text), two styles against one; shipped tiles are 28 px high (below 44, existing) |
| B1 | Highlight callout | `section.mb-5 rounded-xl border p-3.5 flex gap-3`, icon tile 36 px, label `text-xs`, title `text-base font-bold`, list `text-sm` (`:83-87`) | not rendered; the fields are passed and unused (`EventDetailView.types.ts:212-213`) | **block missing**: adds 28 px padding + label 16 + title 24 + 20 per list line, plus `mb-5`; only when data exists |
| B2 | Organizer row | below the callout, `pb-5 mb-5 border-b`, avatar `w-11 h-11` (44 px) with a 2 px ring, name `text-sm font-semibold`, `@handle text-xs`, `+ Ikuti` `px-3.5 h-9 rounded-lg border text-xs` = 36 px (`:88-90`) | first element of the details column, left of the kebab, `SubscribedAccountCard variant="detail" size="sm"` (`EventDetailView.tsx:221-251`); follow = icon-only `rounded-full p-2` with a 20 px `text-gray-400` icon = 36 px (`SubscribedAccountCard.tsx:95-112`) | position (above the title against below the callout); **icon-only against a labelled button**; the prototype's own 36 px button is not copied (44 px) |
| B3 | About | card `bg-card rounded-xl p-4 border shadow-sm`, heading `text-xs uppercase`, text `text-sm text-muted-foreground leading-relaxed` (`:90-91`) | bare `<p>` `text-gray-700 leading-relaxed` (`EventDetailView.tsx:433-437`) | no heading or card (adds 32 px padding + heading 16 + border); text 16 px against 14 px |
| B4 | Information and files | `grid grid-cols-2 gap-2.5`, tiles `p-3 min-h-11 rounded-xl border bg-card`, `text-xs font-semibold truncate`, 28 px icon tile, typed icons and colours (`:91-92`) | stacked links `text-sm text-gray-600 hover:underline` with a 16 px icon (`:347-383`); contact in its own section (`:311-345`) | list against tile grid; the prototype's "Kontak" tile is the shipped contact line; **typed icons have no data (D3)** |
| B5 | Schedule and stages | heading `text-sm font-bold uppercase` with the place at the right; rail `pl-6 space-y-5 before:w-0.5`; 20 px dot; card `rounded-xl p-4 border shadow-sm`, running card `border-primary/30`; badge `px-2 py-0.5 rounded text-xs font-bold uppercase`; title `text-sm font-bold`; "Ingatkan" `px-2.5 h-10` = 40 px (`:92-112`) | `li p-4 border rounded-lg flex flex-col gap-3`, title row with a 20 px icon toggle `p-1 -m-1` = 28 px, date line `ml-7`, `LocationLine` per schedule, no rail, no badge, no stage label (`EventDetailView.tsx:513-638`) | rail, badges, stage label and the dummy-date sentence missing (11.25 AC 1); the toggle is 28 px (below 44, existing); live row not highlighted; in the live state the prototype highlights the running card |
| B6 | Poster and Instagram | no poster at the top; "Sumber & postingan terkait": `details` rows `p-3`, 48 px thumbnail, "Poster utama" badge, snippet, date, "Lihat poster" `px-2.5 h-10`, external link `w-10 h-10` (`:113-120`) | the embed or `EventImage` is the first thing on the page (stacked above the details on the page route, 3/5 left column in the modal), `EventDetailView.tsx:187-217`; attribution `:537-606`; list for two or more posts only `:608-690` | **the largest change**: the poster leaves the top (an embed is typically several hundred px tall, not measured), the modal loses its left 3/5 column; thumbnail, snippet and role label have no data (D4) |
| B7 | Related events | "Acara lain dari penyelenggara ini": one card `p-3 rounded-xl border`, 56 px date box (`:121-122`) | groups per post, lazy, `border-t pt-4 mt-4`, `EventCardCompact` (`EventDetailView.tsx:820+`) | skin and heading only; behaviour kept |
| F1 | Page frame | body `p-4 pb-36` at 390 px; desktop `max-w-6xl mx-auto px-8 py-6 grid grid-cols-[minmax(0,1fr)_352px] gap-8`, no outer card (`desktop-tablet-modal.html:81`) | `PageContainer` `p-4 sm:p-8` plus the card `bg-background border rounded-xl my-6 shadow-sm` (`EventDetailWrapper.tsx:1248-1251`); the grid `lg:grid-cols-[minmax(0,1fr)_352px] gap-8` matches (`:1268`) | at 390 px the body is 356 px wide against 358 px (border); at `sm` and up the shipped padding is 32 px against the prototype's 16 px; the outer card is extra |
| F2 | Modal frame | dialog `w-[1024px] max-h-[85%] p-6`, one column (`desktop-tablet-modal.html:416`) | `max-w-5xl max-h-[85vh] p-6` (`@modal/layout.tsx`), five-column grid inside the view | same shell; body layout differs; line length at 1024 px is a screenshot check |
| S1 | Bar, side card, modal footer | C3, C5, D-states, footer | after L1 to L5 | only the approved deviations (G2, G12.5, L-decisions, icon footer, opaque fills) and the registration parts (12.5a); not re-opened |

**By state.** Live: the prototype body has no status chip (C3), the running timeline card is highlighted, the bar line and card are L3 (done); shipped: B5's missing highlight and badge matter most. Upcoming: same blocks, no running card, no live line. Ended: notice (T1), no bar, the card's ended state; body blocks as for the others. Phone, desktop page and modal share the blocks; only F1, F2 and H2 differ by surface.

### Previous story intelligence (Story 12.5, the same surface)

- Several defects only showed in CI browsers (the count's axe rule, a footer measured half a pixel short, a hanging animation wait): write the e2e specs against the **live and upcoming fixtures** and never let a case pass by skipping (`responsive-overflow.spec.ts:139` and the old `a11y.spec.ts` footer case did).
- The side card (`lg:top-20`, tier `z-overlay-sticky`) paints over anything drawn inside a row of the same tier; the header row is `sticky z-overlay-sticky` (L1).
- A hand-mirrored a11y harness can pass whatever the real component does; the page-header harness (`apps/web/src/a11y/event-page-header-support.tsx`) is updated by L8, and any new harness must say what it mirrors.
- Never loosen an axe rule, a tolerance or the `a11y-baseline.json` caps to get green; never add retries.
- The owner is on Windows: source-scan tests use forward-slash paths.

### Project Structure Notes

New components under `packages/ui/src/features/events/` with colocated tests, exported from `index.ts`; wrapper, mapper and locales in `apps/web/src/features/events/` and `apps/web/locales/`; e2e specs in `apps/web/e2e/`. No variance from the project structure.

### References

- `_bmad-output/planning-artifacts/epics.md` "Story 11.25", "Story 12.5", "Story 12.5a"; the package text and its approval: `_bmad-output/implementation-artifacts/12-5-show-the-event-action-bar-on-phones-and-the-side-card-on-desktop.md` (section "PROPOSED package", the gate section, Dev Notes "The kebab in the top row") and `decisions/p-12-5.md` ("Owner answers on the kebab and on how the prototype reaches the code, 2026-12-16"; "Gate approval for the kebab (L8) and the one package", 2026-12-17).
- Prototypes: `design-artifacts/UX-festgrid-run-1/prototypes/registration-cta/event-detail/detail-mobile-page.html` (M1 to M4), `detail-desktop-tablet-modal.html`, `bar-states.html`.
- `_bmad-output/project-rules/frontend-ui.md` (loaders and skeleton sync, layering, accessibility rules 1 to 8, event links, state), `testing.md`; `EXPERIENCE.md` rules A-1 to A-8; `EVENT-CARD-DESIGN.md` decision 5 (dummy-date label); PRD FR136; spine AD-16 Rule 7, AD-33, AD-57, AD-59.
- Code: `EventDetailView.tsx`, `EventDetailWrapper.tsx`, `mapper.ts`, `SubscribedAccountCard.tsx`, `InstagramEmbed.tsx`, `EventDetailSkeleton.tsx`, `queries.graphql`.

## Global Rules References

- [x] `_bmad-output/project-context.md` (core; the Epic 11 and 12 block: nothing here touches extraction, schedules' writes, the list query, the event card, registration or geocoding)
- [x] Area rules: `project-rules/frontend-ui.md` (loaders, skeleton sync, layering, accessibility rules 1 to 8, event links, state), `testing.md`; `security.md` not applicable (no auth, user data or API route is touched; the link rules are applied)
- [x] `_bmad-output/planning-artifacts/story-content-structure.md` and `story-split-gate.md` (Gate 2 decision recorded above)
- [x] Architecture spine: AD-16 Rule 7, AD-33, AD-57, AD-5 (no event), AD-6 (keys listed)
- [x] Infrastructure docs: `docs/infrastructure/index.md`; no shard changes (frontend only)
- [x] PRD: FR136 (honest dates); `EXPERIENCE.md` A-1 to A-8; the three prototypes

## Implementation Plan (Rule-Compliant)

- **File Change Plan** (the dev agent stages these by name, nothing else)
  - `packages/ui/src/features/events/EventDetailView.tsx`, `EventDetailView.types.ts`, `EventDetailView.test.tsx`; new: `EventTitleBlock.tsx`, `EventHighlightCallout.tsx`, `EventScheduleTimeline.tsx`, `EventSourcePosts.tsx` (names may change at the dev step) with their tests; `EventDetailSkeleton.tsx` + test; `index.ts`.
  - `packages/ui/src/features/subscriptions/SubscribedAccountCard.tsx` + tests (the `detail` variant); `InstagramEmbed.tsx` only if needed.
  - `apps/web/src/features/events/EventDetailWrapper.tsx` + test, `EventDetailLoading.tsx` + test, `event-preview-card.tsx` + test, `mapper.ts` + `mapper.test.ts`; `apps/web/locales/en.json`, `id.json`.
  - `packages/ui/src/a11y/wcag-automated.test.tsx`, `wcag-keyboard.test.tsx`, `wcag-screen-reader.test.tsx`; `apps/web/src/a11y/wcag-automated.test.tsx`, `token-contrast.test.ts`.
  - e2e: `apps/web/e2e/responsive-overflow.spec.ts`, `a11y.spec.ts`, `event-details.spec.ts`, and any spec that reads the poster at the top (search at the dev step; the two Instagram specs are read-only checks).
  - Docs and records: `_bmad-output/project-rules/frontend-ui.md`, this story file.
  - **Not touched:** any `.graphql` document, `apps/web/src/generated/`, `apps/backend`, `apps/infrastructure`, `AppShell`, the slot, `EventActionPanel`, `EventPageHeader` and the kebab (Story 12.5), `packages/domain`, `design-artifacts/`, `epics.md`, `sprint-status.yaml`, the slice manifest.
- **Rule Mapping**
  - Tokens only, lucide icons, no prototype colours or markup, 44 px touch targets, visible focus ring, no nesting, one state signal per toggle → accessibility rules 1 to 7 and A-1 to A-8.
  - A new component is props-only in `packages/ui` → "UI Components & Scalability".
  - The Instagram move keeps the primary content independent of the oEmbed → AD-16 Rule 7; no embed query before the expand.
  - Links stay `/go/{id}` → AD-57 and the project rule "Event links render only as `/go/` links".
  - Skeleton follows the real layout → "Keep Skeletons in Sync With Their Real Component".
  - `PageContainer` stays the page wrapper; the modal's own layout is untouched → "Page Containers & Grids".
  - Calendar toggle flow untouched → "Add-to-Calendar Writes Are Batched".
  - No clock inside a pure helper; fixed `now` in tests → "Time in Tests".
- **Verification Plan** (all local, all offline)
  - **V1** `pnpm --filter @festgrid/ui test` (including the a11y suites), `pnpm --filter @festgrid/ui lint` (`--max-warnings 0`).
  - **V2** `pnpm --filter web test`, `pnpm --filter web lint` (includes `lint:a11y`), `pnpm test:a11y`.
  - **V3** `pnpm --filter web run check:graphql-skew` (no exception ever added; if it fails, stop and ask), `git diff --stat` shows no `.graphql`, no `generated/` file, no migration.
  - **V4** `tsc --noEmit` for ui and web (no new error in a touched file) and `pnpm --filter web build`.
  - **V5** the browser: `pnpm --filter web exec playwright test e2e/a11y.spec.ts e2e/responsive-overflow.spec.ts e2e/event-details.spec.ts e2e/bottom-bar-slot.spec.ts e2e/event-details-instagram-csp.spec.ts e2e/event-details-preconnect-header.spec.ts` against a local stack with `E2E_FAKE_AUTH=1`; if the browser cannot run, say so plainly and do not claim a pass; the CI end-to-end job is the proof.
  - **V6** merge `origin/master` into the branch before every push; re-run V1 to V4 after the merge.
  - **V7** the screenshot review table (Testing Requirements), filled from a browser session.
  - **Not run, by design:** anything against production, AWS, a secret, the writer credential or Gemini; a merge of the pull request (the owner decides).

## Pre-Coding Approval Gate

**Approval state: APPROVED AS WRITTEN by the owner personally on 2026-12-17**, as part of the package "event page = prototype" (a popup of the root session `root C6a 2026-12-16`, "Setujui sesuai tertulis"; `decisions/p-12-5.md`, "Gate approval for the kebab (L8) and the one package 'event page = prototype', 2026-12-17"). What was approved: the criteria PB1 to PB10 (AC 2 to 11 here), the omissions D1 to D5 and the seven deliberate differences, ids kept (12.5 carries L8, 11.25 the page body), one batch and one pull request, slice C6a extended, tier Full, the three-commit split with the Instagram move cut first. Accepted points to scrutinise: (A) the poster and the Instagram embed leave the top of the page and appear only in the expanded primary source row; (B) the desktop modal becomes one column; (C) the package is large and proven in a browser only later; (D) the parts that show registration are not comparable until Story 12.5a; (E) the screenshot table starts empty and is filled from a browser session (the manual checks at 320 to 1280 px are NOT done); (F) slice C3b is removed and 12.5a waits behind the package. **Not a merge approval.** Dev of this story starts after Story 12.5's task L8 (commit 1) and the root's claim pull request.

- [x] Scope confirmation (AC 1 to 14; web only; no `.graphql`, API or migration; Story 12.5a parts out)
- [x] Architecture and boundary confirmation (components in `packages/ui`, fetching and state in `apps/web`; the embed queries gated by the expand; no `AppShell`, slot, domain or API change)
- [x] Testing plan confirmation (Testing Requirements, V1 to V7)
- [x] Explicit human approval state: **approved as written by the owner, 2026-12-17**
- [x] Gate 1/2/3 prerequisites: none open (Epic 11 swept; 11.13 done; 12.5b done; Gate 2 decided by the owner, answer K2)

## Testing Requirements

Vitest with Testing Library; `msw` only where the wrapper test already uses it; Playwright for the critical flows. Each case is its own test. No network, no real clock for an exact value (a fixed `now`), every mounted tree unmounted. **Fictitious data only:** event names, places and slugs invented; no real caption, URL, account or number in any file.

- **Per block (AC 2 to 9):** the block renders with data and is **omitted without it**; EN and ID text; tokens (a source scan finds no `text-gray-*`, no `emerald-600` with white text, no `z-45`/`z-50` literals); a 44 px target for every control; no nested interactive; `ph-no-capture` not needed.
- **Title block (AC 3):** the place chip only when filled; no status chip; the tiles; filter buttons keep their handlers and gain the 44 px hit area.
- **Highlight (AC 4):** title line plus ordered list; list alone without `highlight`; nothing without both; the region name.
- **Organizer and follow (AC 5):** name contains visible text; `aria-pressed`; the flows (signed-out redirect, cap refusal dialog, loading, pending, confirm-then-refetch); other variants of `SubscribedAccountCard` unchanged.
- **About and Information (AC 6, 7):** the description with line breaks; the contact row first; one tile per link with the AD-57 rules (`/go/{id}`, label else host else generic, host beside a different label, new-tab text, never a destination URL); the private-contact message.
- **Schedule (AC 8):** badge per state, stage labels, the dummy sentence per stage (and a normal date line when not dummy), the toggle's name "Add to Calendar" and `aria-pressed` unchanged, the batched calendar flow unchanged, the timezone clarification block unchanged for moderators.
- **Sources and the embed (AC 9):** one row per post; the badge for the primary; the expand button only on the primary; **no embed query and no embed markup before the expand; the page renders completely with the embed pending, failed or never requested**; with no `sourcePosts` the single-post attribution is the one row; co-authors show.
- **Skeletons (AC 2):** `EventDetailSkeleton`, the view's `loading` state and the loading fallback follow the new order; the byte-identical test stays; `event-preview-card` peek follows.
- **Accessibility suites (A-7):** axe zero violations for the view in its states, the Sources row collapsed and expanded, the organizer row, the tiles; keyboard (Tab order across blocks, Enter and Space on the expand and follow buttons, focus stays on the expand button); screen reader (the order: heading, chips, highlight region, organizer, About, Information, Schedule, Sources; each name once); `token-contrast.test.ts` pairs for the callout, tiles, badges, chips, notice; `a11y-baseline.json` empty. No claim of "WCAG compliant" anywhere.
- **e2e (AC 11):** `responsive-overflow.spec.ts` (no overflow at 320 to 1440 px on page and modal; the last row reachable), `a11y.spec.ts` (page and modal; live, upcoming, ended fixtures; phone and desktop; light and dark), `event-details.spec.ts`; **on the live and upcoming fixtures, never passing by skipping.**
- **Screenshot review table (AC 11).** Rows: header row; ended notice; title block; highlight callout; organizer row; About; Information and files; Schedule and stages; Sources (collapsed and expanded); related events; bar, side card and modal footer (the approved L1 to L5 deviations are listed as "intended", not re-opened). Columns: **live, upcoming, ended** by **phone 390 px page, desktop 1280 px page with the side card, modal 1280 px**; plus 320, 768 and 1024 px for the header, the title block and the bar; each cell has the prototype image (named by its id: M1, M3, M4, C3, C5, the 1440 px page, D-states for the card, the modal at 1440 px) beside the result, light and dark. The cells whose prototype shows a registration state (M1's chip and line, D1 to D6) are marked "not comparable until Story 12.5a" instead of being compared. A last column "intended difference" names each deliberate gap: A-8 colours, 44 px targets, the omissions D1 to D5, the L1 to L5 decisions. Fixtures: live `ongoing-culture-fest-2026-2027-fixed`, upcoming `upcoming-family-workshop-2027-fixed`, ended `past-jazz-night-2025-fixed` (the ended modal has no list card to open it: the table says how it was reached). The images come from a session that can run a browser; **until that session runs, the table is empty and the story says so**.
- **Not measured in a browser at creation:** The numbers in the table "Prototype against shipped" are class-based. A browser run must measure: the sticky row inside `<main>`, the open kebab against the side card, the three-digit favorite count at 320 px (L2), the live bar's 91 px, the modal body width at 1024 px, the first paint of the collapsed Sources section.
- **Unhappy paths:** an event with no description, no highlight, no links, no contact, no schedule, no account, no source posts, an unfilled place, a failed or slow embed, a signed-out follow.
- **Definition of Done for Testing:** a happy and an unhappy path for each new rule; coverage does not drop.

## Deliverables Checklist

- [x] Title block, highlight, organizer, About, Information (Tasks 1 and 2)
- [x] Schedule and stages with badges, stage labels and the dummy-date sentence (Task 3)
- [x] Sources with the Instagram post inside the expanded primary row; the embed queries gated (Task 4)
- [x] Related skin, skeletons in sync, specs (Task 5)
- [x] EN and ID keys, parity green
- [x] axe, keyboard and screen-reader cases; browser scenarios written, **not run in a browser by this session** (see the Dev Agent Record: CI end-to-end job is the proof)
- [x] `check:graphql-skew` green with no exception; no `.graphql`, generated file or migration in the diff
- [x] Records: `frontend-ui.md`, the Dev Agent Record with the PLANNED lines made true
- [x] The screenshot review table: **EMPTY and marked so** (no browser session ran; see the Dev Agent Record)

## Out of Scope

- The header row, Back, Previous, Next and the kebab (Story 12.5: L1, L8); the action bar, side card and modal footer (Story 12.5).
- The registration status chip, the Register button, every read of registration options, prices, phones, WhatsApp, QR (Stories 12.5a, 12.6, 12.8, 12.10, 12.2).
- D1 to D5 and the seven deliberate differences (listed in Dev Notes): a city in the place chip, a "Prize" label, typed icons or colours on the information tiles, a thumbnail, caption snippet or role label in the Sources rows, an "Ingatkan" word on the calendar toggle, "Follow organizer" in the kebab.
- Replacing the temporary stage filter of Story 12.5's AC 4 with the stored stage.
- Removing the Instagram preconnect header (Story 0.38).
- Prototype colours, shadows, `/95` blurred fills and markup (A-8, A-3); the dark-mode prototype M4 values.
- Any GraphQL, API, migration, `AppShell`, domain, extraction, list-query or event-card change; any production database access, AWS, secret or Gemini call; merging the pull request; backlog rows.

## Definition of Done

- All fourteen ACs satisfied, with the approved package text applied.
- All tests of Testing Requirements pass, including the a11y suites and `pnpm test:a11y`; V1 to V7 recorded, with anything that could not run stated plainly.
- Lint (`--max-warnings 0` for `packages/ui`, `lint:a11y` for web) and type checks pass for the touched packages (web `tsc` shows no new error in a touched file).
- `git status` shows only the files of the File Change Plan; no `.graphql`, no generated file, no migration; `origin/master` merged before every push; `check:graphql-skew` green with no exception.
- The story file's status, File List and Change Log are updated before the pull request is opened; the pull request is opened (no `--merge`, no auto-merge); the owner decides about the merge; the manual visual checks at 320 to 1280 px are reported as not done unless the owner did them.

## Completion Status

Status: in-progress (set back by owner answers RH and RP, 2026-12-17; the text below is the dev step as written then). All tasks of the approved package part "page body" are coded on branch `claude/c6a-close-12-5` (commits 2 and 3 of the package; commit 1, Story 12.5's L8, was already there). Unit, component, axe, keyboard and screen-reader suites, lint and build ran green locally; the new Playwright cases were written but **not run in a browser by this session** (CI end-to-end job is the proof). The screenshot review table is **empty and marked so**; the owner's manual checks at 320 to 1280 px are **NOT done**. Not a merge approval; the story never goes to `done` before the owner decides.

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5.5 (claude-sonnet-5-5): create step and dev step, 2026-12-17.

### Debug Log References

- `run-check --kind build` and `--kind lint`: green (final, unfiltered). `--kind test`, unfiltered: the first run passed everything except one timing-sensitive wrapper test (`labels each group from the already-loaded sourcePosts account data`, a `waitFor` of the related-events flow this story does not touch; it passes alone, three times, and with its whole file); a second unfiltered run was killed at the 1200 s limit inside `backend:test` (untouched by this story; the first run finished in 172 s), so no single unfiltered green summary exists. `--filter web` and `--filter @festgrid/ui` reported ALL TESTS PASSED (turbo cache hits, same inputs). The reviewer should re-run the unfiltered test in CI.
- `pnpm --filter web run check:graphql-skew`: passed, 0 accepted exceptions. `git diff --stat` shows no `.graphql`, no `generated/` file and no migration.
- `tsc` for `packages/ui` could not be run on its own (`tsconfig.json` `baseUrl` is deprecated under TypeScript 6, TS5101, a pre-existing setting); the type check ran through `pnpm build` (ui package build and `next build` type check), both green.

### Implementation Plan

See "Implementation Plan (Rule-Compliant)" above.

### Completion Notes List

- Dev step (2026-12-17), commits 2 and 3 of the package (the code is one working-tree change; the owner's pull request holds the commits the root makes): **Task 1** `EventTitleBlock` (place chip, title classes, one-style tiles; filter tiles keep their look and get a 44 px hit area from an `after:` pseudo-element), `EventHighlightCallout` (region "Highlights", title line, ordered list, tokens only), the one-column frame (`EventDetailView` loses the media column, the grid and `stackMediaAboveDetails`; the page card is gone from `EventDetailWrapper`), `EventDetailSkeleton` (no `stacked` prop; same single column), `EventDetailLoading` (no page card), `event-preview-card.tsx` (same six blocks), the keys in `en.json` and `id.json`, the mapper labels, the contrast pairs. **Task 2** the labelled follow button in `SubscribedAccountCard` (`detail` variant, only when both follow labels are passed; `AccountAvatar` gained a `md` size of 44 px), the organizer row, "About this event", "Information and files". **Task 3** `EventScheduleTimeline` and the pure `getScheduleTimeState`. **Task 4** `EventSourcePosts`; the two embed queries are `enabled` only after the first expand, remembered per slug. **Task 5** related skin, e2e specs, screenshot table (empty, marked). **Task 6** unit, component, axe, keyboard and screen-reader cases. **Task 7** `frontend-ui.md`.
- Owner decisions applied from the decisions file (no question asked): the package gate of 2026-12-17 as written; PB1 to PB10 as the ACs; the seven deliberate differences; the three-commit order; PB8 not cut (the package did not grow past what could be built and tested); browser proof only from CI.
- **Deviations and judgment calls, each for the reviewer (no AC meaning changed):**
  1. **Hashtags position (resolved by owner answer RH, 2026-12-17: "Move under About").** The first build put the hashtags after "Schedule and stages"; the follow-up round moved the block directly under "About this event", changed the order test (`EventDetailView.body.test.tsx`, PB1) and corrected AC 2 and Task 2.2 to "after the About block". The page order is now: About, hashtags, Information and files, Schedule and stages, Sources, related events.
  2. **The follow button's name changes with its state.** AC 5 asks for a labelled button "Follow" / "Following" with `aria-pressed`; `frontend-ui.md` accessibility rule 3 says a toggle never has both a changing name and `aria-pressed`. The AC (owner-approved) wins; the old icon toggle already had a changing `aria-label` plus `aria-pressed`. Recorded in `frontend-ui.md`. The accessible name is the visible text (WCAG 2.5.3), also while the status loads (the button is disabled and `aria-busy`, with no pressed state).
  3. **"Main event" label.** Every stored row is still `stage = 'event'`, so a "Main event" badge on every card would say nothing. It is shown for `event` rows only when the same event has a registration, submission, announcement or preparation row. Other stages always show their label; `other` and no stage show none.
  4. **Which date a dummy sentence names.** Registration and submission: the end of the display window; announcement and preparation: the display start (both fall back to the real dates). The EN texts other than "Registration until" are the drafts of `EVENT-CARD-DESIGN.md` and still need the owner's check at review.
  5. **Sources with no link.** With no `sourcePosts` list of two or more and no original or source link, but with an image, a video or a fallback image, the single primary row still appears (so the poster does not vanish from the page); with nothing at all, the section is omitted. The "Main post" badge is shown only when there are two or more posts.
  6. **No per-post embed.** Only the primary row expands (D4). The embed queries are enabled per slug after the first expand and `EventDetailView` is keyed by slug, so Next and Previous start again closed.
  7. **Peek card.** The swipe peek no longer draws the neighbour's image (the page has no poster above the title); it mirrors the six skeleton blocks. Its `imageUrl` and `imageAlt` props stay accepted and ignored so the carousel call sites did not change.
  8. **Decorative icons.** The platform icon in a source link and the avatar's fallback platform icon were spoken as an unnamed "graphics-document"; both are now `aria-hidden` (the screen-reader suite checks it).
  9. **Time badge colours.** "Now" keeps the existing `bg-emerald-700` with white text of the card badge; "Upcoming" and "Ended" use `bg-muted` with token text. The "Ended" notice moved to `rounded-xl border bg-muted p-3` (T1).
  10. **Unchanged on purpose.** The `detail` variant is still used for co-authors; they get no follow labels, so they keep the icon toggle. `InstagramEmbed.tsx` needed no change. The Instagram `preconnect` header stays (finding in Dev Notes).
- **Not run, said plainly:** no Playwright run (no browser stack in this session): `a11y.spec.ts` (new: page body with the Sources row open for live, upcoming and ended fixtures and for the modal), `responsive-overflow.spec.ts` (new: the page body at 320 to 1440 px closed and open, page and modal, last row reachable), `event-details.spec.ts` (new: order and no embed request before the expand) were written and are untested here; **the CI end-to-end job is the proof**. The existing specs `bottom-bar-slot`, `event-details-instagram-csp` and `event-details-preconnect-header` were not changed. The fixtures' primary source row must offer "View poster" (they carry a post); if CI shows otherwise the new cases fail, they never skip.
- **Screenshot review table (V7): EMPTY.** No session ran a browser, so no "prototype versus result" image exists and the table was not started. The owner's manual checks at 320 to 1280 px are **NOT done**. The class-based numbers of "Prototype against shipped" are still not measured in a browser (sticky row inside `<main>`, the open kebab against the side card, the first paint of the collapsed Sources section).
- **PLANNED lines made true** (`design-artifacts/` not edited; the next `bmad-ux` run owns its markers): `EXPERIENCE.md` "Planned: Card Highlight, Detail Highlight List and Dummy-Date Labels", the bullet "Event detail" (the full ordered highlight list; the full dummy-date sentence) is now built for the detail page; the card and no-pin bullets belong to other stories. No `DESIGN.md` "PLANNED" line concerns the page body.
- **Follow-ups for the owner's local session and the root** (not done here, outside the story's allowed files): `epics.md` and the slice manifest alignment (AC 14); the status row of `sprint-status.yaml` and the status pull request (CLAUDE.md section 6); the tab-bar-free layout proof of the empty related-events region in a browser.

- Create step, refresh (2026-12-17): the owner's decisions file for 11.25 was read; its section "Story 11.25" and the gate approval of 2026-12-17 cover this story (the gate is approved as written; no gate is asked again, and no AC is changed). The anchors of the `Current code state` section and the prototype table were re-read and corrected because Story 12.5's L8 landed on the branch; `sprint-status.yaml` row set to `ready-for-dev`.
- Create step (2026-12-17): the story file was written from the approved package text; `epics.md` Story 11.25, Story 12.5 and Story 12.5a were aligned; no code, no test, no migration, no status change, no `sprint-status.yaml` or slice-manifest edit.

### File List

- `_bmad-output/project-rules/frontend-ui.md`
- `apps/web/e2e/a11y.spec.ts`
- `apps/web/e2e/event-details.spec.ts`
- `apps/web/e2e/responsive-overflow.spec.ts`
- `apps/web/locales/en.json`
- `apps/web/locales/id.json`
- `apps/web/src/a11y/token-contrast.test.ts`
- `apps/web/src/features/events/EventDetailLoading.test.tsx`
- `apps/web/src/features/events/EventDetailLoading.tsx`
- `apps/web/src/features/events/EventDetailWrapper.test.tsx`
- `apps/web/src/features/events/EventDetailWrapper.tsx`
- `apps/web/src/features/events/event-preview-card.test.tsx`
- `apps/web/src/features/events/event-preview-card.tsx`
- `apps/web/src/features/events/mapper.test.ts`
- `apps/web/src/features/events/mapper.ts`
- `packages/ui/src/a11y/wcag-automated.test.tsx`
- `packages/ui/src/a11y/wcag-keyboard.test.tsx`
- `packages/ui/src/a11y/wcag-screen-reader.test.tsx`
- `packages/ui/src/core/account-avatar.tsx`
- `packages/ui/src/features/events/EventDetailSkeleton.test.tsx`
- `packages/ui/src/features/events/EventDetailSkeleton.tsx`
- `packages/ui/src/features/events/EventDetailView.test.tsx`
- `packages/ui/src/features/events/EventDetailView.tsx`
- `packages/ui/src/features/events/EventDetailView.types.ts`
- `packages/ui/src/features/events/index.ts`
- `packages/ui/src/features/subscriptions/SubscribedAccountCard.test.tsx`
- `packages/ui/src/features/subscriptions/SubscribedAccountCard.tsx`
- `packages/ui/src/features/subscriptions/SubscribedAccountCard.types.ts`
- `packages/ui/src/features/events/EventDetailView.body.test.tsx` (new)
- `packages/ui/src/features/events/EventHighlightCallout.test.tsx` (new)
- `packages/ui/src/features/events/EventHighlightCallout.tsx` (new)
- `packages/ui/src/features/events/EventScheduleTimeline.test.tsx` (new)
- `packages/ui/src/features/events/EventScheduleTimeline.tsx` (new)
- `packages/ui/src/features/events/EventSourcePosts.test.tsx` (new)
- `packages/ui/src/features/events/EventSourcePosts.tsx` (new)
- `packages/ui/src/features/events/EventTitleBlock.test.tsx` (new)
- `packages/ui/src/features/events/EventTitleBlock.tsx` (new)
- `packages/ui/src/features/events/schedule-time-state.test.ts` (new)
- `packages/ui/src/features/events/schedule-time-state.ts` (new)
- `_bmad-output/implementation-artifacts/11-25-show-the-event-detail-page-body-description-highlight-list-dummy-date-sentence-and-stage-labels.md`

### Change Log

- 2026-12-17 (CI fix round 2): `bottom-bar-slot.spec.ts` scrolls until the page height settles before measuring the last row (lazy related events; tolerance and 91 px unchanged); modal case in `responsive-overflow.spec.ts` waits 15 s for the dialog heading. No product code changed; eight patches still open; status `in-progress`.
- 2026-12-17 (CI fix round 1): running schedule card details use `text-foreground` (axe color-contrast); contrast pair added to `token-contrast.test.ts`; two header e2e cases wait for the loaded row (15 s). Eight patches still open; status `in-progress`.
- 2026-12-17 (follow-up round, by hand): hashtags block moved directly under "About this event" (owner answer RH); PB1 order test updated; AC 2 and Task 2.2 corrected; eight patches left open (owner answer RP); status `in-progress`. Browser proof from CI.
- 2026-12-17 (dev step, `bmad-dev-story`): Story 11.25 built (the page body, PB1 to PB10): one-column frame, title block, highlight callout, labelled follow button, About, Information and files, Schedule and stages (time badge, stored stage, dummy-date sentence), Sources with the poster and the Instagram embed behind an expand (embed queries enabled only after it), related skin, skeleton, loading fallback and peek card in step, EN and ID keys, tests (unit, component, axe, keyboard, screen reader, contrast pairs), Playwright cases written (not run here), `frontend-ui.md`. No `.graphql`, API or migration. Status `review`.

- 2026-12-17 (create step, `bmad-create-story`): code references re-read against the branch after Story 12.5's L8 (`EventDetailView.tsx` 1183 to 1055 lines, kebab gone from the view, `EventPageHeader` has the `actions` slot; every `file:line` anchor, the H1 and H2 rows of the prototype table and the size note updated); status `ready-for-dev`; no AC changed.
- 2026-12-17: Story 11.25 file created (status `backlog`) from the owner-approved package (gate approved as written, 2026-12-17). Tier Full; slice C6a step 2, one batch and one pull request with Story 12.5.

- **Follow-up round (2026-12-17, by hand, decisions file section "Follow-up of the code review of Story 11.25 by hand"):** only RH was done (the hashtags move, its test, AC 2 and Task 2.2). **The eight other review patches below (embed queries after Next/Previous, poster panel pending state, several source posts with no primary, Follow label while loading, filter tile keyboard and screen-reader cases, dummy-date "undefined", hard-coded English and `ml-*`, duplicate React key) are OPEN and UNFIXED by the owner's answer RP ("Leave as action items"); no code was changed for them.** Status set back to `in-progress`; not ready for review, not done. Local checks: the unit tests of the touched view and lint ran (see the Change Log); the browser proof comes from CI, no browser ran here.

- **CI fix round 1 (2026-12-17, head `4612f03d`, decisions file section "Result of the CI end-to-end run on head 4612f03d"):** (a) *Contrast.* Both axe `color-contrast` findings (the location link text in the schedule `address`, the performers line) sit in the **running** schedule card, which is `bg-primary/5`; the details block used `text-muted-foreground`, which is below 4.5:1 on that tint. `EventScheduleTimeline.tsx` now uses the project token `text-foreground` for the details block when the card is running (both themes; the other cards stay `text-muted-foreground` on `bg-card`, already pinned). `token-contrast.test.ts` gained a case: `foreground` on the `primary/5` tint over `background`, light and dark, at least 4.5:1. No axe rule loosened, no allowance, no baseline change. (b) *Flaky header tests.* `responsive-overflow.spec.ts` (the sticky header row case and the kebab row case at 320 px) only waited for any `h1`, which the loading fallback also has, then checked `event-page-header` with the 5 s default; on a cold first attempt the page was still the fallback (its row is `event-page-header-loading`), so the expect timed out and the retry passed on a warm server. Both now wait for the loaded row with `{ timeout: 15_000 }`, the same wait as the neighbouring cases; the retry count is unchanged. (c) *Other failures.* The prompt's list (9 `a11y.spec.ts` cases) names the same two findings for every case; the CI log itself was not available to this session, so I could not read the other first-attempt failures myself and found no different cause in the list given. Local checks: `packages/ui` events unit tests (1460) and `token-contrast.test.ts` (46) pass, eslint has no errors (two existing warnings in the e2e file). **The browser proof comes from CI; no browser ran here.** The eight open review patches are untouched; status stays `in-progress`.

- **CI fix round 2 (2026-12-17, head `2e6beacb`, decisions file section "Result of the CI end-to-end run on head 2e6beacb"):** (1) *`bottom-bar-slot.spec.ts:100`, gap -132 at 390 px.* Read the code, not run in a browser (none here), so the cause is **by reading, not proven**. `last` is `article.lastElementChild`, which is the related-events sentinel `div`. The slot is `sticky bottom-0` and in flow after `<main>` (`AppShell.tsx:295`), so the bar cannot cover the page's end. The sentinel is an empty `div` until the first scroll brings it near the viewport (`useVisibleOnce`); then it shows a skeleton of two compact cards (about 132 px) and then the cards. The test scrolled once, measured at once, and the page grew by about 132 px after that scroll: the gap is -132 because of a measurement taken before the page stopped growing, which is the size of the lazy section. It is a test race, not a page defect (Story 11.25 did not change the lazy section: `relatedEventsSentinelRef` is as before). Fix: a helper `scrollToSettledEnd` scrolls to the end and repeats until the document height is unchanged for 3 readings 300 ms apart, used in the two LIVE-bar "last row clears it" cases of that file (390/320 px and the rail widths). The -1 tolerance and the 91 px assertion are unchanged. The same single-scroll pattern passes in `responsive-overflow.spec.ts` (:233) by timing, and was left as it is; if CI shows the same gap there, the same helper applies. If the CI run after this still shows a negative gap, the cause is something else and this note is wrong. (2) *`responsive-overflow.spec.ts:129`, modal with the Sources row open.* The dialog opens before its event has loaded; the first attempt did not see the dialog's `h1` within the 5 s default. It now waits `{ timeout: 15_000 }` like the card above it. No retry-count change. Checks: eslint on both specs has no errors (two existing warnings); the browser proof comes from CI. The eight open review patches are untouched; status stays `in-progress`.

### Review Findings

Code review of `63a86b42..6e9f272e` (2026-12-17, layers: Blind Hunter, Edge Case Hunter, Acceptance Auditor; none failed). Rules read: `frontend-ui.md`, `testing.md`, `security.md` (this session and all three reviewers). Dismissed as noise: 14.

- [x] [Review][Patch] Move the hashtags block directly under "About this event" (owner chose this at the review decision, 2026-12-17; AC 2 parenthesis and Task 2.2), update the order in AC 2, `frontend-ui.md` and the body tests [packages/ui/src/features/events/EventDetailView.tsx]
- [ ] [Review][Patch] Embed queries fire with the row closed after Next then Previous (A, B, A): `embedRequestedForSlug` still equals A while `key={slug}` remounts the view collapsed; breaks "nothing fetched before the expand" (AD-16 Rule 7). Fix: remount with the expand state remembered per slug, or clear the flag when the view remounts [apps/web/src/features/events/EventDetailWrapper.tsx:135-143,1022,1183]
- [ ] [Review][Patch] No pending state in the expanded panel: while the embed query is in flight the panel shows `EventImage` and then swaps to the embed (layout shift); Task 4.3 asks for a localized non-blocking skeleton [packages/ui/src/features/events/EventSourcePosts.tsx:233-261, apps/web/src/features/events/mapper.ts]
- [ ] [Review][Patch] Several source posts with none flagged `isPrimary` leave the poster and embed unreachable; several flagged primary give duplicate `panelId` and a shared `expanded` flag. Fall back to the first row as primary and expand only one row [packages/ui/src/features/events/EventSourcePosts.tsx:185]
- [ ] [Review][Patch] Labelled Follow button reads "Follow" while the subscription status loads, so a user who already follows hears the wrong name on a disabled button; use the checking label for the visible text while loading [packages/ui/src/features/subscriptions/SubscribedAccountCard.tsx:36,117]
- [ ] [Review][Patch] Accessibility rule 7: no keyboard or screen-reader case for the category and type filter tiles, and the File Change Plan's `apps/web/src/a11y/wcag-automated.test.tsx` case is missing [packages/ui/src/a11y/wcag-keyboard.test.tsx, wcag-screen-reader.test.tsx]
- [ ] [Review][Patch] Dummy-date sentence prints "undefined" when both `displayStartDate` and `eventStartDate` are missing or invalid; guard and fall back to the plain row [packages/ui/src/features/events/EventScheduleTimeline.tsx]
- [ ] [Review][Patch] Hard-coded English fallbacks and physical `ml-*` classes in the new code (RTL rule): use `ms-*` and drop the English literals [packages/ui/src/features/events/EventDetailView.tsx, EventSourcePosts.tsx:174, SubscribedAccountCard.tsx:100,122]
- [ ] [Review][Patch] `key={link.href}` repeats when `originalPostUrl === sourcePostUrl`; key by index plus href [packages/ui/src/features/events/EventSourcePosts.tsx:206]
