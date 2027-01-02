_Read before editing `apps/web`, `packages/ui`, `packages/domain` or `packages/shared-types`: UI patterns, state management and i18n rules._

_Each rule here is the short form. The full text (exact sizes, class names, behaviour, edge cases, owner decisions) is in `detail/frontend-ui.md` under the same ID: before you change a component a rule covers, `grep -n '\[FE-19\]'` there and read that line. New or changed rules: the order here in one or two sentences, everything else in the detail file._

## Reference Documents

- [FE-01] to [FE-03] `design-artifacts/UX-festgrid-run-1/`: `DESIGN.md`, `EXPERIENCE.md`, and `EVENT-CARD-DESIGN.md` for any EventCard / WeeklyCalendarView work.
- [FE-04] [FE-05] Wizard page: `design-artifacts/UX-wizard-page-run-1/` `DESIGN.md`, `EXPERIENCE.md`.

## Critical Implementation Rules

### Loading, lists, pages
- [FE-06] Blocking and non-blocking async work are strictly different: [FE-06.1] critical mutations use a full-screen blocking overlay; [FE-06.2] initial load uses a Skeleton shaped like the data; [FE-06.3] **a change to a component's size or shape updates every skeleton and preview that mirrors it**; [FE-06.4] infinite scroll shows a small spinner at the bottom.
- [FE-09] Every route `page.tsx` gives its `<Suspense>` the fallback `<RouteLoader />`. [FE-09.1] Exception: every event-detail loading state renders `<EventDetailLoading />` (`EventDetailSkeleton` is the one source of that shape; change it with `EventDetailView`). [FE-09.2] No `loading.tsx` on a route reached only by in-app navigation (intercepted modal). [FE-09.3] Except the slot-root `app/[locale]/@modal/loading.tsx`, which stays.
- [FE-23] Long lists **must** use infinite scrolling; only cursor lists under `useListPaginationController` use Previous / Next.
- [FE-24] Every page uses `PageContainer`, every card grid `GridContainer`; no local `max-w-* mx-auto` or `grid-cols-*`.
- [FE-25] No page wider than its viewport (320 to 1440 px); every overlay fits and scrolls inside itself (`DialogContent` keeps `grid-cols-[minmax(0,1fr)]`). E2E `responsive-overflow*.spec.ts`, `responsive-popups.spec.ts` stay green; a new overlay gets a popup scenario.
- [FE-30] Page titles use `PageHeader`.
- [FE-29] Every page shows `AppHeader` as the first child of `PageContainer`, in every state, title below it; never a page-local logo row or sticky top bar. Pages with `EventDiscoveryPanel` already have it. [FE-29.1] to [FE-29.4] placement, bottom part, sticky offset `--app-header-h`. [FE-29.5] Exclusions (event detail, `/login`, wizard, widget aside) need an owner decision. [FE-29.6] ratchet `app-header.ratchet.test.ts`, its `PENDING` list stays empty.
- [FE-31] A detail view opened from a list has Next / Previous that keep that list's context and fetch further pages.
- [FE-34] Every route sets title and description with `generateMetadata` (strings from the `Metadata` namespace via `getTranslations()`, built with `lib/metadata.ts`); never a static `metadata` export or `document.title`.

### Feature rules
- [FE-07] `SUBSCRIPTION_CAP_REACHED` is shown only by `SubscriptionCapNotice` / `SubscriptionCapDialog` through `useSubscriptionCapRefusal`; never a toast; votes never use it.
- [FE-08] The coauthor/publisher subscribe toggle is confirm-then-refetch. This exception covers only that toggle; optimistic stays the default.
- [FE-27] Organizer links render only as a plain `<a href="/go/{id}" target="_blank" rel="noopener noreferrer">`, never `next/link`; never request or show the destination `url` publicly; the correction dialog seeds only from `eventLinksForCorrection`. Outbound-link ratchets: exemption lists only shrink.
- [FE-28] Contact numbers: requested only by a press, kept only in row state, shown only in `RevealedNumberBlock` (`ph-no-capture`), never in a URL, attribute, storage, cache, log or analytics. The web never composes or edits the WhatsApp message.
- [FE-32] Calendar changes go only through `setCalendarAdditions` with the **full** intended selection, never one toggle per schedule. Toggle-on only opens `CalendarExportSheet`; nothing is recorded until a choice is pressed. Entry text comes only from `buildCalendarEntry`.
- [FE-33] Filters apply on change, no "Apply"; continuous input debounces with `useDebounce`; a list consuming filters pages with `useListPaginationController` (AD-18).
- [FE-43] **Cursor lists never hold their own cursor or page state**: use `useListPaginationController` with the filters as `filterKey`, `useReportConnectionPageMeta`, `PaginationControls`; the resolver's `ORDER BY` ends in `id`. Empty later page: `EmptyPageNotice`; clearing filters calls `resetToFirstPage()`; a filter handler never calls `refetch()`.
- [FE-46] [FE-47] Sign-in is one popup prompt (`useLoginPrompt().requestLogin()`); only the user menu and auth callback errors go to `/login`. A session page uses `useRequireSession()`; a dialog action reopens after sign-in, a toggle is not run by itself.
- [FE-50] Consent: `ConsentGate` asks once per page load, the API decides, the web never stores "accepted"; exempt paths only via `isConsentExemptPath` (`/settings/privacy` is not exempt); nothing preselected. Anything that follows sign-in or records views waits while the gate is `loading` or `pending`, never on `failed-open`.
- [FE-49] Personalization panel: drawn only while `personalizationAvailable`; turning on needs the 18+ confirmation; only `personalization_turned_off` is sent to PostHog, without properties.

### Discovery list and header
- [FE-16] The default list is a pinned personal order (`apps/web/src/features/discovery/`, `useDiscoveryEvents` is the one reader): keys `['discovery', ...]`, never `['events']`; no automatic refetch; shown cards never move; a card link carries `fromList=discovery` and no id anywhere. Date order only when the flag answers `control`.
- [FE-48] The next batch is called only by `useDiscoveryEvents`, at most 2 per list and visit, with no overlay, spinner or toast; late answers are dropped.
- [FE-14] "Not interested": the three dots are a sibling of the card link (never inside), shown only to a signed-in viewer on the default list; flow only through `useNotInterested`; no analytics event or id.
- [FE-12] [FE-13] [FE-13.1] [FE-13.2] [FE-13.3] [FE-13.4] [FE-13.5] `EventDiscoveryPanel`, filter drawer, title row, column modes (`?cols=1|2`), sticky bars (`--ambient-banner-h`), sidebar and mobile tab bar follow the owner prototype: read the detail before changing any of them. The AI filter entry is paused (`AI_FILTER_ENTRY_AVAILABLE`). Tests open the drawer first (`openFilterDrawer`).
- [FE-15] Empty state: `DiscoveryEmptyState`; reset button only while a filter is active.

### Event card and event detail
- [FE-10] Neobrutalist look comes only from tokens and shared primitives, never a per-screen hex; a new token pair is added to `token-contrast.test.ts`; movement is `motion-safe:`.
- [FE-11] Grid card (`EventCard`): sizes below the 11/12 px floor and the white-on-coral favorite are **owner decisions for this card only**, do not "fix" them; lists request `highlight`, never `highlightItems` / `highlightEntries`; dummy-date and month-date labels come from `EventCardLabels`.
- [FE-44] [FE-45] `EventCardCompact` and `EventDetailSkeleton` follow their parity gates; the skeleton stays byte-identical to the view's loading state.
- [FE-18] A page's bottom bar goes in `<BottomBarSlot>`, never a `fixed bottom-*` bar.
- [FE-19] `EventActionPanel` (variants `bar`, `aside`, `footer`, `row`) is mounted by `EventDetailWrapper`, never inside `EventDetailView`; one variant exposed at a time; the favorite count is not DOM text; primary from `resolveEventActions`; registration option order from `orderRegistrationOptions`; the web never recomputes `fromPrice`; every panel root carries `ph-no-capture`; for the registration window, `isDisplay` false does not mean hidden and `displayIsDummy` is not read.
- [FE-20] Schedule timeline: parity gate `event-schedule-timeline-prototype-parity.ts`; "Remind me" stays visible at every width.
- [FE-21] The event modal is a flex column: scrolling region and footer are siblings (never a sticky footer inside the scroll box); no Close button.
- [FE-22] Event page body is one column in a fixed order (read the detail before moving a block); poster, video and embed render only after the primary source row is expanded; every visible string is a required label, no English fallback; logical spacing (`ms-*`, `me-*`); following an account is for moderators only; change `EventDetailSkeleton`, `EventDetailLoading`, `event-preview-card.tsx` with the view.

### Layering and accessibility
- [FE-17] Only five z tiers: local `z-0` to `z-30` (inside `isolate`), `z-chrome`, `z-overlay-sticky`, `z-overlay-modal` (use `OVERLAY_MODAL_Z` on every Radix portal), `z-overlay-blocking`. A raw `z-40` / `z-50` / `z-[…]` is a regression.
- [FE-26] **WCAG 2.2 AA** on the navbar, event lists with filters, and event detail: native elements first; a toggle has a stable name with `aria-pressed` (or a changing name without it, never both); icon-only controls use `IconButton` / `ToggleIconButton`; overlays on Radix primitives (no new hand-rolled menu); decorative icons `aria-hidden` (lucide does not add it); every loading skeleton is `role="status"`, `aria-busy`, with a localized label; 44 px touch targets and visible focus; contrast from tokens (`text-destructive` goes with `dark:text-red-400`; text inputs use `border-field-border`); every new or changed control gets a case in `packages/ui/src/a11y/` (axe, keyboard, screen reader) or `apps/web/src/a11y/`, and a new web surface joins `eslint-a11y-scope.mjs`. Never switch an axe rule off or add to `a11y-baseline.json`. Text-size floor 11 px badges, 12 px other; exceptions A-12, A-13 and the card sizes are not precedents.

### State management (three scopes, mandatory)
- [FE-35] Server state: `@tanstack/react-query` + `graphql-request` with generated types.
- [FE-36] URL state: `nuqs`. [FE-36.1] Check the specific query keys your feature owns, never `searchParams.size` or "any key".
- [FE-37] `zustand` only for ephemeral global UI state, with typed state and actions.

### Internationalization and locale data
- [FE-38] to [FE-41] i18n from the start with `next-intl` (JSON per locale in `locales`); layouts allow longer text and RTL.
- [FE-42] Never render locale-sensitive data raw. [FE-42.1] Enums through a namespace keyed by the member name. [FE-42.2] Dates with `Intl.DateTimeFormat`. [FE-42.4] Numeric values with `Intl.NumberFormat` (free-text fields like `ticketPrice` excluded).
- [FE-42.3] Schedule date and time are **venue time**: make a `Date` only with `combineDateTime(date, time, timezone)` (schedule zone only when `RESOLVED`; a parent forwards the raw `timezone` prop, never a hook result); never `new Date('YYYY-MM-DD')` or local getters; queries select `timezone` and `timezoneStatus`; never `AT TIME ZONE <column>` in SQL (use `schedule_past_cutoff_date`). Ratchet `schedule-time-construction.ratchet.test.ts`.
- [FE-42.5] to [FE-42.10] `packages/ui` gets locale and zone only from `useScopedLocale()` / `useScopedTimezone()` (no `next-intl` there); explicit props win; an invalid zone or locale string must not make `Intl` throw.
