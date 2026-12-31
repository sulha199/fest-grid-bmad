# Scout page: experience draft (2026-12-25)

**Status: prototype approved by the owner (2026-12-25).** No epic or story has been made. The PRD step and then the architecture step take this document as input. Screenshots of the approved prototype are in `mockups/` (web fonts are not loaded in them).

**Prototype** (private to the owner): https://claude.ai/artifact/CVKkvbnq7RcZUCU14ZsKuu (phone flow that can be clicked, one frame per state, a desktop layout, the shared coming-soon component).

## Request (owner)

- A new page "Scout" in the main navigation: a list of events matching predefined filters. Signed-out visitors get the sign-in screen.
- The Feed page becomes moderator-only and moves to the user menu.
- A filter is AND over type, category, keyword, location and time. Filters are OR-ed. Free users keep at most 3. Adding past 3, and notifications for a filter, answer "Pro feature, coming soon".
- The location choice gains a "pick a location" option.
- Event search sorts by the nearest time by default.
- The page caches event ids locally per page of results already opened.
- A title and subtitle that explain the page; a UI prototype first.

## Owner feedback, round 2 (2026-12-25), applied to the prototype

- **Bell per filter row**, also shown while the filter is open. It replaces the one page-wide notify button.
- **Phone:** only the filters that exist, with an add button under them. The button carries the PRO mark only at the limit.
- **Desktop:** three filter slots (empty ones are placeholders) and a PRO add button. **Exception (owner, 2026-12-30, mockup "Kosong"):** with no filter at all, phone and desktop show only the empty-state card with its one button: no header, no add button, no slots, no PRO mark. **Layout (frame "Desktop" of `mockups/03-menu-desktop-coming-soon.png`, built 2026-12-30):** the slots are three cards side by side with "or" between them; the add button stands at the top right beside the page title; the phone's "my filters" header and hide/show button are not shown.
- **Day labels** separate the results: by the date the event is sorted by, and an event that is still running sits under a label for its **end date** ("Still running · ends today", "Still running · ends 5 Jan"), above today's.
- **No "Segarkan" button.** The owner asks why it is needed with a good cache; the architecture step confirms that no case needs it.
- **Shared coming-soon component** (popup) with a "tell me when it is built" button, and two-stage tracking.

## Owner feedback, round 3 (2026-12-25)

- **The feature id is sent with `coming_soon_opened`** as well as with the subscribe event.
- **The bell must be easy to read as on or off.**
- Go on to the PRD and the architecture step.

## Owner feedback, round 4 (2026-12-25)

- **Cancelling "Kabari saya" is tracked**, and the button becomes a **toggle**.

## Owner decisions after the readiness sweep (2026-12-25)

- Accepted defaults, which differ from the prototype in two places: the shared sign-in popup text (not the Scout heading), and no bell until a new filter is saved. Also: no cap for moderators; the desktop PRO add button opens the popup even with a free slot.
- Only a place picked by hand is stored, never the current position.

## Bell states

- **Off:** an outline bell on a white tile.
- **On:** the app's "chosen" look: an ink tile with a solid yellow bell that rings twice and then stops (3.2 s in all, so no movement runs for more than 5 seconds; not at all with reduced motion), and the line "Notifikasi menunggu fitur" below the whole filter row (under its bordered box; in the editor, at the top of the sheet body). The two differ in shape and fill, not only in colour.
- **PRO mark (owner, 2026-12-30; a recorded deviation from the approved mockup `04-bell-on-off.png`, which shows a plain bell):** the bell button of every filter shows the PRO mark (a small yellow tag with ink text on the corner of the tile), because notifications are a PRO feature. It is the same in both states, so shape and fill still tell on from off.
- The bell has one fixed spoken name that holds the filter's number and the PRO fact ("Notifications for filter 2, PRO"), the same in both states, and `aria-pressed`. The visual mark is hidden from assistive technology so it is not read twice. The target is at least 44 by 44 px; the ringing stops under reduced motion; in forced-colours mode the on state has a thicker border.
- Assumption: "on" means the user asked to be notified about **that filter**. Nothing is sent until the feature exists. Tapping a bell opens the coming-soon popup; its switch turns that bell on or off.

## Behaviour in the prototype

- Editor (bottom sheet): keyword, time, location, type, category. All filled parts must match; any one choice inside a part is enough. An empty filter cannot be saved.
- Location popup: everywhere, device position, saved places, another location (address search or a point on the map), radius.
- Under a day label the card's mono line shows the start time and the distance. An event already happening that ends on a later day shows "till <end date>" instead of the start time; one that started on an earlier day and ends today shows "till <end time>" (no time when none is known); a dummy-date row shows its label.
- A tweak `paging` switches between scroll loading and numbered pages.
- First visit: an empty state with one button. Signed out: the sign-in popup over the title and subtitle (the project's popup convention, not the `/login` page).

## Shared coming-soon component (proposal)

- A core component in `packages/ui/src/core/`, with tracking passed in as callbacks (as `UpgradeCta` does).
- `featureId` is a required input of the component and is sent in **both** events (owner requirement).
- Stage 1, popup opened: `coming_soon_opened { featureId, surface, interestScore: 1 }`.
- Stage 2, switch on: `coming_soon_subscribed { featureId, surface, interestScore: 5 }`.
- Switch off: `coming_soon_unsubscribed { featureId, surface, interestScore: -5 }`. The score values are placeholders.
- The popup has one switch, "Kabari saya kalau sudah jadi". For the bells, the feature counts as subscribed while any bell is on.
- Feature ids here: `scout_extra_filter`, `scout_filter_notification`. No filter contents and no location in either event.
- To notify people later the subscription must be stored on the server (user, feature id, time; row level security). The analytics event alone is not a contact list.
- Existing "coming soon" surfaces that could move to it: the AI filter popover (Story 11.28) and its settings note, and the subscription cap `UpgradeCta` (its PRD event names stay).

## Findings in the current code

1. **Order:** the default list sorts by the next schedule **date**, then by event id (`buildDefaultEventDateOrder`, `apps/backend/src/lib/events/event-list-conditions.ts`). Start **time** is not a sort key, so events of one day are in no time order. Day labels with times need `date, start time, id`.
2. **Ended events** are hidden by default (`DEFAULT_HIDE_PAST_EVENTS_AFTER_DAYS = 0`). A user who raised that setting would see ended events first; Scout may need to ignore it.
3. **OR of AND:** no backend change is needed for the logic. Discovery and Feed already send a condition tree as `query`; a domain builder can OR one `buildEventsQueryCondition({ filter })` result per filter. The `expression` argument is the wrong route (12-node limit, no `NEXT_7_DAYS`).
4. **New backend work:** storage for the filters per user (table with row level security, read and save operations, the cap of 3 enforced on the server), the feature subscription above, and the time sort key.
5. **Feed move:** the onboarding wizard exits to `/feed` (`apps/web/src/features/wizard/wizard-registry.ts`). The PRD (Section 3.7, "Display Subscribed Events") gives the feed to every subscriber.
6. **Pro and cap:** there is no tier model yet, so, as for the subscription cap, "free" means every user who is not a moderator (assumption).

## Inputs for the architecture step: id cache and revalidation

Owner requirement: ids are cached with a last-update value; a changed value clears the cache, and a schedule change on an event counts as a change. To investigate there:

- **`events` and `schedules` have `updated_at`** (the shared `timestamps` columns), but some writers do not set it, so it cannot drive the cache. An earlier version of this line said the columns did not exist; that was wrong. Decided in the spine, AD-70 to AD-75.
- **New matches:** an event added after the cache was filled is not among the cached ids, so per-id timestamps cannot see it. A catalogue-wide "last changed" value (one cheap read) covers it.
- **Time passing** changes results with no row change (events end, "today" and "weekend" move). The cache key needs the viewer's date.
- **All writers** (extraction, moderation, merges, data scripts, manual SQL) must move the value; a database trigger is more reliable than application code.
- **Viewer side:** edited filters, an edited saved location and a moved device position change the key. Sign-out drops the cache.
- **Refresh button:** confirm it is not needed, including when the revalidation read fails.
- **Prior art:** personalized Discovery stores id lists with `inputs_changed_at` and staleness rules (`discovery_buckets`, `Query.discovery`, Epic 15).

## Assumptions to confirm

- "3" counts saved filters, stored on the server per account.
- "Pilih lokasi / mirip saat ini" means an ad hoc point (search or map) beside the existing choices.
- Time choices "weekend" and "this month" are a proposal; today the app has Today, Next 7 days and Anytime.

## Open questions

**Decided by the owner (2026-12-25):** accounts are **not** a filter part. With the Feed for moderators only, a regular user has no list of the events of followed accounts, and Scout does not replace it.

Settled by the approval, as the prototype shows them:

1. **Running events** sit under a label for their end date, soonest ending first, above today's.
2. **Paging** is scroll loading, the app's list rule.
