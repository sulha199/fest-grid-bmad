# Scout page: experience draft (2026-12-25)

**Status: draft, not approved.** No PRD, epic or story change has been made yet. Next step after the owner answers the open questions: `bmad-correct-course` (PRD, spine, new epic with the next free numbers).

**Prototype** (private to the owner): https://claude.ai/artifact/CVKkvbnq7RcZUCU14ZsKuu (phone flow that can be clicked, one frame per state, a desktop layout).

## Request (owner)

- A new page "Scout" in the main navigation: a list of events matching predefined filters. Signed-out visitors get the sign-in screen.
- The Feed page becomes moderator-only and moves to the user menu.
- A filter combination is AND over type, category, keyword, location and time. Combinations are OR-ed. Free users keep at most 3. A "add one more" button past 3, and a "notify me about this filter" button, both answer "Pro feature, coming soon".
- The location choice gains a "pick a location" option.
- Event search sorts by the nearest time by default.
- The page caches event ids locally per page of results already opened.
- A title and subtitle that explain the page; a UI prototype first.

## What the prototype shows

- Title "Scout" with a subtitle that states the OR rule and the order.
- "Kombinasi saya n / 3": one row per combination with a summary, "ATAU" between rows, collapsible. A row opens the editor.
- Editor (bottom sheet): keyword, time, location, type, category. The text says all filled parts must match, and any one choice inside a part is enough. An empty combination cannot be saved. Delete is in the same sheet.
- Location popup: everywhere, device position, saved places, **another location** (address search or a point on the map), radius.
- "+ Kombinasi" and "Beri tahu saya" carry a PRO mark and open the "coming soon" dialog.
- Results in the existing card grid, with the line "sorted by nearest time, updated HH.MM" and a "Segarkan" (refresh) button.
- A tweak `paging` switches between scroll loading and numbered pages.
- First visit: an empty state with one button. Signed out: the sign-in popup over the title and subtitle (the project's popup convention, not the `/login` page).

## Findings in the current code

1. **Order:** `Query.events` already sorts by the next schedule date by default (`apps/backend/src/schema/resolvers.ts`, the `COALESCE(...) ASC, events.id ASC` branch). An ongoing event sorts by its **start** date, so a long exhibition that started weeks ago is listed first.
2. **OR of AND:** no backend change is needed for the logic. Discovery and Feed already send a condition tree as `query`; a domain builder can OR one `buildEventsQueryCondition({ filter })` result per combination. The `expression` argument is the wrong route: it allows at most 12 nodes (`FILTER_NODE_MAX_NODES`), three full combinations need about 19 to 22, and it rejects `NEXT_7_DAYS`.
3. **New backend work:** storage for the combinations per user (table with row level security, read and save operations, the cap of 3 enforced on the server).
4. **Id cache:** revisiting a page can ask `Query.events` for `id in (...)`; the default visibility rules still drop ended, hidden and deleted events. Proposed: `localStorage`, keyed by user, a hash of the combinations and the viewer's date; dropped by "Segarkan", by a changed combination and at sign-out.
5. **Feed move:** the onboarding wizard exits to `/feed` (`apps/web/src/features/wizard/wizard-registry.ts`), so that target must change. The PRD (Section 3.7, "Display Subscribed Events") gives the feed to every subscriber.
6. **Pro and cap:** reuse `UpgradeCta`. There is no tier model yet, so, as for the subscription cap, "free" means every user who is not a moderator (assumption).

## Assumptions to confirm

- "3" counts saved combinations, stored on the server per account.
- "Pilih lokasi / mirip saat ini" means an ad hoc point (search or map) beside the existing choices.
- Extra time choices "weekend" and "this month" are a proposal; today the app has Today, Next 7 days and Anytime.

## Open questions

1. **Followed accounts.** With the Feed for moderators only, a regular user who follows accounts has no list of their events. Proposal: a part "from accounts I follow" in a combination.
2. **Ongoing events.** Keep them first (by start date), or sort them as today?
3. **Paging.** Scroll loading (the app's list rule) or numbered pages?
