
---

title: "Product Requirements Document: FestDaily"

status: "final"

created: "2026-07-10T20:50:17Z"

updated: "2026-12-30T00:00:00Z"

---

# Product Requirements Document: FestDaily

## 1. Introduction

This document outlines the product requirements for FestDaily, a platform designed to help city residents and families discover, schedule, and enjoy local cultural, entertainment, and hobby events. It aims to solve the problem of missed opportunities due to disorganized information and forgotten plans.

> **Planned changes in flight (added 2026-11-27, backlog CC-261124-vjh, Sprint Change Proposal `sprint-change-proposal-2026-11-24-registration-extraction.md`, approved by the owner 2026-11-27).** Every rule marked **[PLANNED: Epic 11 ...]** or **[PLANNED: Epic 12 ...]** in this document is **planned and not yet built**: the code does not do it yet, and text next to it that describes today's behaviour stays true until the named story ships. Epic 11 (Extraction and honest dates) covers the stage per schedule row and honest card dates, the composed highlight, the extraction facts, the post-extraction call, event tiers and the tier merge, vendor and sponsor registration, online-only and account-default locations, the "next 7 days" time filter and the backfills of active events (FR135 to FR142). Epic 12 (Registration, CTA bar and prices) covers registration options, the action bar and side card, the first-party `/go/` link endpoint, registration phones and QR-decoded links (FR131 to FR134, and the tier display of FR137). When a story ships, its marker is removed in the same change. **(Amended 2026-12-11, owner decisions of 2026-12-10 and 2026-12-11; sources `event-groups-plan-2026-12-10.md`, `epic-11-12-pr-alignment-2026-12-10.md` and the registration-extraction POC `final-prompt-package.md`.)** The planned `PriceTier` is renamed `EventTier` (Section 4.23); a post's variant events are merged into one event with tiers in code (Section 3.7, FR137); vendor and sponsor registration never gives a public card date (FR136); and Event Groups (Section 3.20, FR143 to FR146) are planned. A rule marked **[PLANNED: Epic 11, story set by correct-course; not yet built]** belongs to Epic 11 but has no story yet; **[PLANNED: Epic 13, Event Groups; not yet built]** marks Section 3.20. **(Fifth round, amended 2026-12-12, Sprint Change Proposal `sprint-change-proposal-2026-12-12-epic-11-12-reslice-and-event-groups.md`, approved by the owner.)** Epics 11 and 12 are resliced: the frozen prompts move to production in Story 11.4 with a fingerprint ratchet (FR141); flags, card dates, the highlight and the registration-date rule in Story 11.13; the tier merge in Stories 11.23 (shadow mode) and 11.24 (switch); the event detail page body in Story 11.25; Event Groups are Epic 13. Story markers below name the new stories. **(Second round, amended 2026-12-12, owner decisions of 2026-12-11 and 2026-12-12; source: registration-extraction POC findings 12.21 to 12.23.)** A new per-event `participationMode` from the post-extraction call decides whether a post's variant events are merged (Section 3.7, FR137); age and gender classes inside a run are now tiers; registration dates belong to participants unless a vendor, tenant or sponsor registration date is stated (FR136 item 7); and Event Groups gain a third kind, activity (Section 3.20). **(Third round, amended 2026-12-12, owner answers.)** The tier merge uses a half rule (at least half of a post's events `move` or `spend`; a passing `compete` event joins), promo units without a closed-class token are an accepted gap, and logistics activities are hidden in Discovery behind their same-account main event, as a narrow, switched exception (Section 3.20, FR144). **(Fourth round, amended 2026-12-12, owner answers after the blind gate of the post-extraction call v4.)** Prompt v4 is frozen; the tier merge adds a same-place condition, age and gender class tokens, a contest-word rule and vendor or sponsor events counted as `spend`, and goes on only after a shadow run (Section 3.7, FR141).

## 2. Goals

*   **User Acquisition:** Attract and retain a significant user base of city residents and families.
*   **Engagement:** Increase user interaction with the platform, measured by event discovery, calendar integrations, and social sharing.
*   **Comprehensive Event Coverage:** Provide a diverse and up-to-date listing of cultural, entertainment, and hobby events.
*   **Seamless Event Management:** Offer intuitive tools for scheduling and planning event attendance.

## 3. Features

**Core Discovery & Personal Lists**

### 3.1 Event Discovery

*   **Curated Listings:** Display a curated selection of local events.
*   **Search and Filter (FilterHub):** A free-text search bar will allow users to search by event-name, performers, and location name, using partial matching for performance. Users can also filter events by type and category. This filter bar is referred to elsewhere in this document as "FilterHub." When a search phrase starts with `#`, it matches exactly against a post's hashtags (Section 4.7) instead of event-name/performers/location — e.g. `#jogjaevent` matches the literal hashtag, not a substring. Hashtag search combines with type/category filters the same way normal search does (added 2026-08-28). See Section 3.15 for a free-text, AI prompt-based alternative to operating it manually. **(Planned, 2026-12-30, Section 3.25)** The keyword also matches schedule names (FR172), and the filter bar is replaced by a search mode (FR170, FR171).
*   **Default View:** By default, the event discovery page will only display ongoing and upcoming events.
*   **Personalized Order (FR148) (added 2026-12-24):** **[PLANNED: Epic 15; not yet built]** For a signed-in user with personalization on, the default Discovery list is ordered for that user instead of by date alone (Section 3.21).
*   **Default Order: Nearest Time First (FR162) (added 2026-12-25) [Epic 16: Story 16.2 `done` (date, start time, event id), Story 16.10 (running events first)]:** Every event list and event search that uses the default order sorts by date, then start time, then event id; since Story 16.10 an event that is already running (its chosen row started before the viewer's day and has not ended) comes first, ordered by the end date of that row, soonest first (owner, 2026-12-30; Section 3.23).
*   **Card Highlight (FR135) [Epic 11: BUILT, Stories 11.4 (facts), 11.13 (composer), 11.14 (card) and 11.25 (detail), all `done`]:** Each event has at most one card highlight, composed in code by one shared function from typed facts (performers and speakers, prizes, promos, take-home items, a free flag, a price hook); the AI model never writes the highlight. The card highlight is the first item of the event detail's highlight list, stored whole with **no length limit**; the card ends it with an ellipsis when it does not fit. The event detail shows the full ordered list, composed at read time by the same function, so card and detail cannot disagree. A list item of two or more values reads "<Label> (<count>): <every value>" (for example "Penampil (4): Band A, Band B, Band C, Band D"); a list of one value and single values (price hook, free entry) carry no count; no "+N" suffix. The label is never repeated: a single value that already starts with its label is written as it is, and in a list of two or more a label word at the start of a value is dropped. Owner rules for what may be a highlight: names come before "free" on every event type; a promo needs a cue and a figure; a vague prize is not a prize; academic degrees after the first comma of a name are removed; scope or category labels are not highlights; no highlight when no fact qualifies; a highlight is never a paid slot. When the rules change, a rules version and a recompute step (no LLM) refresh the stored text of **active** events only; past events keep their stored text. **(Amended 2026-12-11) [Epic 11: BUILT, Story 11.13, `done`]** Two more facts are made in code, never by the model: (1) the **tier list**: when an event has two or more tiers of kind `VARIANT` (Section 4.23), their labels form a list item ("<Label> (3): 3K, 5K, 10K") that comes **first** in the event's ladder; tiers of kind `TIME_WINDOW` alone (early bird, presale) never form this list, and `VENDOR` or `SPONSOR` tiers are never part of a highlight; (2) the **programme item names** (decision A, backlog IDEA-261209-pgh): when an event has three or more named schedule items within about 7 days, or two or more with speakers, their names (day and session sequence labels removed) form a list item that comes first in the ladder of that event. Schedule titles feed only this item-name fact. When both facts apply, the tier list comes first.
*   **Honest Card Dates (FR136) [Epic 11: columns BUILT (Story 11.3), stages written by Story 11.4 BUILT, title rule BUILT (Story 11.5), active events BUILT (Story 11.11), flags and card dates BUILT (Stories 11.13 and 11.14)]:** Each schedule carries a `stage` (Section 4.4), and the card date comes only from schedules flagged for display. The flags are computed in code from all schedules of one event: (1) a schedule with stage `event` counts; `other` counts only when every schedule of the event is `other`; (2) a competition with no competition-day schedule shows its `submission` schedule; (3) a registration window with no event day (competition, open call for participants; a call for tenants, vendors or sponsors is not an open call, see item 7) is a dummy date shown at the **end** of registration; (4) a race-pack collection with no main event shows the end of registration, else the pickup date; (5) any other event with no counting schedule flags every non-counting schedule, the list shows the nearest upcoming one labelled by its stage, and the event leaves the list after its last phase; (6) a ticket-sale schedule with one date is the event day, but only when the event has no other `event` schedule; this is resolved when the stage is written (title rule, one pass over the rows of one event), not by the flags. An event with several counting schedules shows the nearest upcoming one and leaves the list after its last. A dummy date (a flagged schedule whose stage is neither `event` nor `other`) always carries a label, so the card never claims an event day: card "Daftar s/d 6 Nov", "Pengumuman 17 Okt", "Ambil kit 13 Nov", "Submit s/d 12 Nov" (EN "Register by 6 Nov", same pattern); detail "Pendaftaran sampai 6 November 2026". A competition `submission` schedule keeps its real dates. **(Amended 2026-12-30, Story 16.10, owner decision)** Sorting and date search use the same schedules as the card date: the event-day schedules. Other stages count only when an event has no event day, and the card then says which date it is. (Today's behaviour, unchanged: the sort and the date search read the display columns of the flagged rows, the registration fallback of Stories 11.3, 11.4 and 11.13 stays.)
    *   **Vendor and Sponsor Registration Gives No Public Card Date (item 7, amended 2026-12-11) [Epic 11: BUILT, Story 11.13 (title rule and card date), Story 11.4 (`registrationAudience`), both `done`]:** A call for vendors, tenants or sponsors (a bazaar's open tenant call, a booth sale, a sponsorship offer) is a registration of the **same** event, never an event of its own (Section 3.7, rule 4). Such a registration schedule never gives a public card date and never makes a dummy date under items 3 and 5. **Who a registration date belongs to (amended 2026-12-12, owner rule):** a registration date belongs to **participants** by default (visitors, runners, contestants) and counts under items 3 and 5 as today; it belongs to vendors, tenants or sponsors **only** when the post explicitly states a tenant, vendor or sponsor registration date. **Mechanism:** (a) a code title rule on each schedule row labels a registration row whose title names a tenant, vendor or sponsor registration (words such as tenant, booth, vendor, sponsor, UMKM); every other registration row stays a participant registration; (b) for an event that is **only** a call for vendors or sponsors, the post-extraction call (Section 3.8, FR137) labels the event `VENDOR` or `SPONSOR` (`EventInfo.registrationAudience`). There is **no** event-level mixed label that drives the card date: a `MIXED` value of `registrationAudience` (visitors and vendors or sponsors both addressed) is kept only as an extraction signal and never decides which schedule gives the card date. The labels of (b) ship only with the post-extraction call that passed the replay gate (FR141); **(round 4)** the v4 gate was accepted by the owner and showed no false vendor or sponsor flag on fresh posts, but vendor recall is **not yet validated** on fresh real posts; without them, an event counts as vendor-only only when every one of its schedules is a registration row labelled by rule (a). Either way the main extraction prompt does not change.
    *   **Vendor-Only Events Stay Hidden (amended 2026-12-11) [Epic 11: BUILT, Story 11.13 `done`]:** An event whose only schedules are vendor or sponsor registration (a tenant-only post with no public dates: labelled `VENDOR` or `SPONSOR`, or every schedule labelled by rule (a) of item 7) is still created, so a later post can be matched to it (Section 3.7, Cross-Post Event Matching), but it is kept out of every public list, search, Public Account Page and the subscribed feed until an event-day schedule arrives through a match or a moderator edit. Moderators can still see it. Such a hidden event **expires**: when its last vendor or sponsor registration schedule has ended and no event-day schedule has arrived, it is no longer kept as an active event (amended 2026-12-12: no separate period; it stops being active under the normal active rule, when its last schedule is past in its own time zone, like any other event).
    *   **Month-Only Dates (FR147) (added 2026-12-23, CC-261223-j4n, `sprint-change-proposal-2026-12-23-month-only-event-dates.md`) [PLANNED: Epic 11, Stories 11.33, 11.35 to 11.37; not yet built]:** A post may give only a month for an event ("May 2027"). Such a schedule is stored as the whole month (first to last day) and marked as a month date (`datePrecision`, Section 4.4); the day is never guessed. The card shows the month and year with "date to be confirmed" (ID "tgl menyusul"), the detail page says the exact date has not been announced, and the schedule has no add-to-calendar. It is listed under Anytime until the month has passed, sorts after the dated events of its month, and is left out of Today, Next 7 days, a week, a weekday filter and the weekly calendar (a date filter that covers the whole month includes it). It sends no notification until a real date is known. When the organizer's post with the real date arrives, the two are suggested to a moderator as one event (a suggestion only in the first stage) and, once merged, the real date and the organizer's post lead; the same holds when a roundup lists the month after the real post. Only a single calendar month counts; a span of months, a quarter or a season is not a readable date. Events already stored as a whole month are not changed by a guess.
*   **Event Status Badge (added 2026-09-04):** Every event card displays a relative-time status badge summarizing where the event stands relative to now: `Ended` (a schedule that has fully passed — relevant to card-reusing surfaces like Archive, not the default ongoing/upcoming Discovery view above), `Happening Now`/similar (started, not ending today), `Ends Today` (started, ends today), `In (n) hour(s)` (starts later today), `Tomorrow`, the weekday name (starts within the same week), `In (n) days` (starts next week), or `Upcoming` (beyond that). Exact wording and the same-week/next-week/next-month boundaries are defined in the implementing story (Story 1.3b).
*   **Nearby Badge (added 2026-09-04):** When the viewer has granted browser location permission, a card for an event within 5km of the viewer's current position shows a "Nearby" badge. No badge is shown when permission is not granted — this badge never itself prompts for location access (distinct from Section 3.3's explicit, user-initiated "nearby events" search, which does prompt).

### 3.2 Personalization Features

*   **3.2.1. Favorite Events:** Users can "favorite" events they are interested in.
*   **3.2.2. Dedicated Favorite Events Page:** A dedicated page will show all favorited events.
*   **3.2.3. Dedicated Added Events Page:** A dedicated page will show all events the user has added to their calendar.
*   **3.2.4. Personalized Discovery (FR148 to FR155):** **[PLANNED: Epic 15; not yet built]** Favorites and calendar additions also shape the default Discovery list (Section 3.21).
*   **3.2.5. Viewed Events History (FR156):** **[PLANNED: Epic 15; not yet built]** A signed-in user can see the events whose detail page they opened (Section 3.22).
*   **3.2.6. Scout (FR157 to FR165):** **[PLANNED: Epic 16; not yet built]** A signed-in user saves filters once and opens one list of every event that matches any of them (Section 3.23).

### 3.3 Saved Location Preferences
*   Users can save multiple named locations (e.g., "Home", "Work").
*   A location can be set by using the user's current location or by picking a point on a map.
*   These saved locations can be used to find "nearby events" within a user-defined radius (stored in meters for processing, e.g., 1000m to 50000m, but displayed in kilometers in the UI).
*   **(Added 2026-12-25, FR159)** **[PLANNED: Epic 16; not yet built]** A Scout filter can also use a place picked only for that filter, without saving it here (Section 3.23).

### 3.4 Event Management

*   **3.3.1. Calendar Integration:**
    *   When adding an event to a calendar, users can select which specific schedules to add.
    *   For MVP, this is a one-way integration (app to calendar).
*   **3.3.2. Event Details Centralization:** Consolidate all relevant event information in one place.
*   **3.3.3. Source Attribution:** The event details view will display attribution for, and links back to, the social media post the event was extracted from: the original-platform post (`Post.originalPostUrl`, when the scraper adapter was able to derive it) and/or the source post actually scraped (`Post.postUrl`, which may be a proxy/mirror site — see Section 3.7). Whichever of the two is unavailable for a given post is simply omitted, not shown broken. These are read-only informational links, not editable/correctable fields (see Section 3.9 for corrections). **(Amended 2026-10-01, FR114)** An event may be linked to more than one post (Section 3.7, Cross-Post Event Matching). When it is, the details view lists a link to **every** linked post (`EventInfo.sourcePosts`, Section 4.1), the primary post first (`EventInfo.postId`), each labelled by its account name and platform icon; an event with a single linked post looks as it does today. The embedded post, poster image and video (Sections 3.3.5, 3.16) always come from the **primary** post only.
*   **3.3.4. Account Attribution:** The event details view will also display the source account's name and platform icon (from `SocialMediaAccountProfile`, Section 4.5). Clicking it navigates to that account's public event page (Section 3.7). This is separate from the source-post attribution links (3.3.3), which point to the original post rather than the account. When an event has several linked posts, the account labels in 3.3.3's list identify each linked post's account.
*   **3.3.5. Video Prioritization:** When the source post (the event's primary post, when it has several) has an associated video (`Post.videoUrl`, e.g. an Instagram Reel/clip), the event details view plays the video in place of the static poster image, autoplaying muted and looped (no manual controls for v1). The poster image (`Post.imageUrl`) remains the skeleton-loader placeholder shown while the video loads, and is also the fallback shown if video playback fails — in that case the view additionally surfaces the existing source-attribution link (Section 3.3.3) so the user can view the video on the original post.

### 3.5 Global View Rules

*   **3.4.1. Default View:** All event discovery pages (main discovery, subscribed events) will by default only show ongoing and upcoming events. **(Amended 2026-12-25)** The Scout page (Section 3.23) follows the same rule.
*   **3.4.2. Personalized Views Past Event Rule:** Events in a user's personal lists ('favorited' or 'added to calendar') will be hidden `N` days after they have passed. `N` is configurable via an environment variable with a default value of 7.

### 3.6 Calendar View Enhancements

*   **3.5.1. Visual Distinction:** "Favorited" and "Added to Calendar" events will have a distinct visual treatment on the calendar.
*   **3.5.2. View Toggles:** The calendar will have toggles to show/hide all "favorited" events and all "added" events.

**Social Media Ingestion & Subscription**

### 3.7 Social Media Account Subscription

This feature allows users to curate their event feed by subscribing to specific social media accounts.

*   **Scraping Approach (Adapter-Specific):** Posts are scraped via a platform-specific scraper adapter (see Architecture Spine's Adapter Pattern rule). Where a platform blocks direct scraping (e.g. Instagram), the adapter scrapes through a proxy/mirror site instead (e.g. `imginn.com`) and persists the URL it actually fetched (`Post.postUrl`). When the adapter can also determine the canonical original-platform URL for that post (e.g. `imginn.com` preserves Instagram's own post ID, letting the original URL be deterministically derived), it persists that too (`Post.originalPostUrl`). This derivation rule is adapter-specific — a future adapter for a different platform/proxy may need to capture the original URL separately rather than derive it, or may not be able to supply one at all.
*   **Account Subscription:** Users can subscribe to desired social media accounts by providing their own Gemini API Key (BYOK). Event data from these subscribed accounts will be processed by an AI agent to extract event details. For accounts subscribed to by multiple users, the system will intelligently utilize any valid API key from contributing users to optimize data extraction and distribute quota usage.
    *   **Moderators Only (amended 2026-12-25, owner decision):** Only a moderator can follow an account, add a Gemini API key, open Account Settings (keys, followed accounts, notification preferences), select posts by hand (Section 3.10) and run the onboarding wizard (Section 3.11). The server refuses a follow, and a new or restored key, from anyone else; removing one's own follow or key stays allowed. **Wherever this document says a "user" follows, subscribes to an account or contributes a key, read "moderator"**; event viewing, favorites, the calendar, saved locations, corrections, reports and votes are unchanged. Until the Feed changes (FR166), a non-moderator's Feed is empty and points to Discovery.
    *   **Subscribe Runs as a Job (added 2026-11-02; FR126; Section 3.18):** Subscribing returns at once. The profile lookup, the account-type classification (Section 3.16) and the first scrape run as one job that the user can follow and leave. While it runs, the account shows in the user's subscriptions as being added, and it already holds a slot against the subscription cap (Section 6, FR122). If the job ends because the account was not found, is private, or no provider could be reached, no subscription remains, the slot is released, the user is told the reason in plain words, and Retry starts the job again (reserving a slot again). A personal or awaiting-approval classification does not remove the subscription: scraping simply does not start, as Section 3.16 says. The job checks that the account is public, which closes the enforcement gap noted in Section 5 (Public-Accounts-Only Scraping Scope) once built.
    *   **Refresh Now Shows Progress (added 2026-11-02; FR128):** The on-demand "scrape this account" action runs as a job (Section 3.18): the user sees its progress and result on the account and on the Jobs page, and asking again while it runs re-attaches to the running job instead of scraping twice.
    *   **Automatic Extraction of New Posts (clarified 2026-10-01; BUG-039):** Extraction of newly scraped posts from subscribed accounts is automatic, not something a user must trigger. After each scrape, every new post is enqueued for extraction under the Tier 1/Tier 2 key-selection and quota rules (Quota Management Algorithm, below), consuming the same one extraction call per post as any other path. Posts that cannot be extracted automatically — older posts that predate the subscription, and posts left unextracted because no key had quota — remain available for the user to select by hand (Section 3.10). **(Amended 2026-12-28)** Posts added in the last 14 days that were left unextracted that way, or gave up on a passing fault, are also queued again automatically once a key is available; older ones still wait for a manual selection. A recent post automatic extraction cannot finish (its answer is cut off even after reruns, its image links expired before it was read, or it holds more events than the per-post limit) is read again by our team with Claude. The Multi-Event Posts rules below apply identically to automatically and manually extracted posts. **(Amended 2026-11-02, FR127; IDEA-009)** The posts a first-scrape job saves for a newly subscribed account are queued for extraction as soon as the job finishes, without waiting for the daily batch. They stay within the Gemini daily request budget and the Tier 1/Tier 2 key rules; posts the budget cannot cover stay Pending for manual selection (Section 3.10).
    *   **Default Location for Subscriptions:** To handle cases where an event's location is implicit (e.g., an event at a mall posted on the mall's social media), users can optionally set a "Default Location" when subscribing to an account. If the AI agent does not find an explicit location in a post, it will use this default location for the event.
        *   **Inheritance Limited to Confirmed Organizer Accounts (FR139) [BUILT, Stories 11.19 and 11.16]:** Built in Story 11.19: a schedule with no location text of its own and no event-level text takes this default location only when the post's publisher account (else the account the post was collected from) is a confirmed organizer, venue or event account (Section 3.16 classification: `ORGANIZER_VENUE_EVENT` with status `CONFIRMED`), and the schedule records that its location came from the account default (resolution `account_default`, Section 4.3). For curator, personal, unclassified and not-yet-confirmed accounts the schedule has no map pin. **(Amended 2026-12-23)** For those accounts the stored default location is not used at all: it is neither a proximity point nor a plausibility filter for a text lookup, and it is not read as a timezone tier (see "Default Location Applies Only to Confirmed Organizer Accounts" in Section 3.16). Active schedules whose pin was never attempted by the current geocoding path are re-geocoded once (built in Story 11.16; the production run is the owner's and is pending, so none is re-geocoded yet); a re-geocode that finds nothing clears the pin (no pin is better than a wrong one). A city check on the picked geocoding candidate was added in Story 11.16 because its investigation verified a cause (a candidate in another city than the keywords name was picked); a keyword step that picks such a candidate moves to the next step. The Section 3.15 Venue Type Source sentence stays true for the inheriting case.
        *   **Shared, Account-Level Setting:** A "Default Location" belongs to the social media account, not to an individual subscriber — because AI extraction runs once per post for accounts with multiple subscribers, a per-subscriber default would be ambiguous about which value applies to the resulting event. Any subscriber may set it if unset.
        *   **Immediate Apply with Moderator Oversight:** Editing a "Default Location" takes effect immediately, with no pre-approval gate — extraction is not blocked waiting on review. When a change is made, moderators are notified by email and can, from Moderator Tools (Section 3.9.3), accept the change or revert the account to its previous default location. This is the default posture for a human edit and for a high-confidence AI inference (see below); a low-confidence AI inference instead requires moderator pre-approval before it applies.
        *   **AI-Assisted Location Inference (added 2026-08-24; confidence gate added 2026-08-28; limited to confirmed organizer accounts 2026-12-23):** If a "Default Location" is still unset when a post is scraped **and the account is a confirmed organizer, venue or event account** (Section 3.16; any other account gets no inference, no geocode and no change request), the system infers one automatically rather than leaving the account without a fallback. The AI agent is given only the post's own scraped metadata (its caption and any location name attached to the post itself) — never a subscriber's saved location preference (Section 3.3), which exists for a different, already-consented purpose (finding nearby events) and must not be repurposed to label an account, per the Location Data Reuse Boundary (Section 5). The agent's inferred place description is then resolved into full location details (coordinates, formatted address) via the standard geolocation lookup. The inference call also returns a confidence score (0.0–1.0, same scale as `EventInfo.confidenceScore`, Section 4.1). When the score meets or exceeds `LOCATION_INFERENCE_CONFIDENCE_THRESHOLD` (default `0.5`, environment-variable configurable), the result is written to "Default Location" immediately, going through the same immediate-apply-with-moderator-oversight flow above. When the score falls below the threshold, the inferred value is **not** applied — it is held as an `AWAITING_APPROVAL` request (Section 4.14) that a moderator must explicitly approve or reject from Moderator Tools (Section 3.9.3) before it ever reaches `SocialMediaAccountProfile.defaultLocation`; the account's Default Location stays unset (or keeps its prior value) in the meantime, so extraction never runs against an unvetted guess. Which of the two produced a given change, and whether it required pre-approval, is recorded (Section 4.14) so moderators can tell them apart.
        *   **Key Used for Inference (added 2026-08-24):** This inference call prefers a contributing subscriber's own BYOK Gemini key (the same fairness/rotation approach as regular extraction, above). Only when no subscriber of the account has a usable key does the system fall back to a platform-funded key, held centrally for this purpose. This system key is used exclusively for default-location inference on accounts with no subscriber-contributed key; it does not extend to general post-extraction processing, which remains BYOK-only until the managed-key-pool phase of the platform's rollout (Section 6).
        *   **Moderator Override (added 2026-08-24):** A moderator reviewing a pending change is not limited to accepting or reverting it as-is — they may also set "Default Location" directly to a corrected value, using the same mechanism a subscriber uses. This closes a gap the AI-inference feature above makes routine: reverting a wrong AI guess only blanks the value (Section 3.9.3), it does not let a moderator supply the value that should have been inferred. A moderator-sourced change requires no further review — the moderator's own edit *is* the review — and is recorded with `changeSource: MODERATOR` (Section 4.14). Setting a new value this way, by a subscriber or a moderator, automatically supersedes any other still-pending `DefaultLocationChangeRequest` for that account, since an earlier pending record's captured before/after values are no longer accurate once a later edit has overtaken it.
*   **Multi-Image (Carousel) Extraction (added 2026-09-03; FR112):** A scraped post may carry multiple images (e.g. an Instagram carousel/Sidecar post) — schedule information for the event(s) being advertised does not always appear on the cover image or in the caption; it may live on a later slide. When a post has additional images, the AI agent is given the cover image plus up to a configurable number of the post's additional images (`Post.additionalImageUrls`) in the **same** extraction call, so it can read schedule details across all provided slides. This is not a separate/repeated extraction pass — see Section 3.8 for how this interacts with quota, and Section 3.10, where the "Selected Posts" quota count is unaffected since a carousel post still costs exactly one extraction call.
*   **Weekday-Narrowed Recurring Schedules (added 2026-09-11):** A caption may state that a schedule recurs only on specific weekdays within a date range (e.g. "Valid only Monday to Wednesday during September 2026"), rather than applying to every day in that range. When the AI agent identifies this pattern, it records the schedule's full span via `eventStartDate`/`eventEndDate` as usual, plus the stated weekdays via `applicableDaysOfWeek` (Section 4.4), so downstream matching and calendar rendering treat only those weekdays as valid occurrences, not the entire span. Extraction may represent a multi-weekday recurrence either as one schedule per weekday (matching how the source names each occurrence) or as a single schedule covering multiple weekdays that share the same title/time/price/location — both are valid under this field; the AI agent is not required to force one shape over the other. In a post that yields several events (Multi-Event Posts, below), this applies per event — each event's schedules carry their own `applicableDaysOfWeek`.
*   **Multi-Event Posts (added 2026-10-01; FR113):** A single post may advertise one event or several distinct ones, so the system does not assume one post is one event. The AI agent decides the grouping within the **same single extraction call** per post — quota and carousel handling (above, and Section 3.8) are unchanged — and the outcome is recorded on the post as `Post.groupingReason` (`single-event`, `program-lineup`, `dependent-stages`, `separate-events`, or `roundup`) and `Post.extractedEventCount` (Section 4.7). Items are grouped by these rules, applied in order:
    1.  **Strong signals — any one makes a separate event:** an item has its own registration/ticket/fee/sign-up, its own organizer handle, or a different venue.
    2.  **Weak signals — two or more make a separate event:** a standalone headliner or title, dates more than about 7 days apart, or a different category.
    3.  Items within about 7 days of each other under one title and venue are **one event** with several schedules (`program-lineup`). **(Amended 2026-12-11, decision A)** Performers or programme items listed under one umbrella stay one event and never become separate events; their names become the event's highlight list (Section 3.1, FR135; **[PLANNED: Epic 11, Story 11.13; not yet built]**). One activity at several places stays one event per place (rule 1, different venue); those events are linked as a series (Section 3.20, **[PLANNED: Epic 13, Event Groups; not yet built]**).
    4.  **Dependent stages** (e.g. online audition → finalists → final) are **one event** (`dependent-stages`). Registration and sign-up windows are schedules of the event they belong to, never separate events. **[PLANNED: Epic 11, Story 11.4, and Epic 12; not yet built]** Each schedule will carry a `stage`; a registration window is a schedule with `stage = registration`. How to register (links, phones) will be held in registration options (Section 3.19); variants of one activity (distance, package, size, time window) and their prices will be the event's tiers (Section 4.23). **(Amended 2026-12-11) [PLANNED: Epic 11, Story 11.13 and Story 11.4; not yet built]** A call for vendors, tenants or sponsors (for example a bazaar's tenant call) is a registration of the same event, never a separate event (Section 3.1, FR136 item 7).
    5.  Anything else is one event.

    *   **Tier Merge after Extraction (FR137, added 2026-12-11, amended 2026-12-12) [Epic 11: Story 11.23 built (shadow mode, switch `TIER_MERGE_ENABLED` off, 2026-12-16); Story 11.24 (switch decision) open]:** A **tier** is the same activity at another distance, package, size or time window (a 3K and a 5K run, Gold and Silver packages, booth sizes, early bird): it is **one event** with a tier list (Section 4.23), shown as the card highlight (FR135). Whether a post's variant events are tiers is decided by **what the people who come do**, the event's participation mode (`EventInfo.participationMode`, returned by the post-extraction call, Section 3.8):
        *   **`compete`** (they compete to win, to be ranked or to be judged): the events stay **separate**. This covers contests (a band, pantomime or dance contest), tournament classes (level, gender, singles or doubles) and gender or age classes inside a competitive tournament. The one exception is a `compete` event inside a `move` or `spend` family that passes the structural test (the half rule under **When**, below). **(Amended 2026-12-12, round 4)** An event whose name contains a contest word never joins a merge (the contest-word rule under **When**); tournament classes stay separate through the mode (a tournament post has no `move` or `spend` half) and through that rule, not through the class tokens, which now include age and gender classes.
        *   **`move`** (they take part by moving or making something together for the experience, not to win: fun runs, rides and walks, including those with a timer, distance categories, prizes, finisher medals or a podium per category) and **`spend`** (they come to buy or use a product or service: promos, packages, shops): the events of one family become **one event** with an `EventTier` list. This covers run and ride distances, **gender and age classes inside a run (amended 2026-12-12: these were separate events in the first round)**, and `spend` families whose variants carry a closed-class token (package words, booth sizes). **(Confirmed by the owner 2026-12-12, round 4)** A multi-distance run in which every category has a podium is read `move` and **may** merge into tiers under the half rule ("3K and 5K are tiers"); it does not stay separate because of its podiums. For the merge only, an event whose `registrationAudience` is `VENDOR` or `SPONSOR` counts as `spend` (a sponsor or booth package can become a tier); `MIXED` never counts as `spend`.
        *   **`enjoy`** (they watch or attend for entertainment), **`learn`** (they attend to learn) and **`other`**: the mode does not merge them.
        *   The frozen main extraction prompt may still return one event per variant (rules 1 and 2); the merge is done in **code, after the post-extraction call**, and never in the main prompt; `participationMode` lives in the post-extraction call, not in the main prompt.
        *   **When (all must hold):** all events to be merged share the same umbrella, the text of the name before " - " or ":"; every remaining variant part carries a closed-class token (a distance, laps, half or full marathon, a package word, a booth size, **an age or gender class**: for example Putra/Putri, Men/Women, Pria/Wanita, U12/U15-style age classes, Junior/Senior, an age range); the main schedule dates are the same; **(round 4)** all events share the **same place**: the same geocoded place of their main schedules (`Schedule.locationDetails`) or, when no event of the post has one, the same normalised location text; an event whose place differs or is missing blocks the merge; **and** at least **half** of the post's events have participation mode `move` or `spend` (a tie merges). A `compete` event among them joins the merge when it passes the same structural test (same umbrella, closed-class token, same main dates, same place); `enjoy`, `learn` and `other` events are never merged, and a post with no `move` or `spend` event never merges. **Contest-word rule (round 4):** an event whose name contains a contest word (lomba, kompetisi, competition, contest, tournament, turnamen, championship, kejuaraan, cup, league; matched as a whole word, ignoring case; the exact list belongs to the architecture) never joins a merge; it stays a separate event but still counts in the post's total for the half rule. "Race" is deliberately not a contest word. This is a code rule applied after the mode; the extraction prompts do not change. Examples (fictional): a post with a "3K Fun Run" (`move`) and a "5K Race" (`compete`) is exactly half and becomes one event with two tiers; a ride post with three `move` events and one `compete` event merges all four; one fun run held in three cities on the same day stays three events (different places). The evidence for the half rule is thin (two posts exercised it, both in the design set and not blind), so the switch stays off until the shadow run below passes. The merge does **not** require the events to share one `coreEventName` (measured: only 2 of 10 tier-family posts did). The token list belongs to the architecture. A wrong merge hides an event, so the rule prefers a miss.
        *   **Result:** one event; every schedule row of the merged events is kept (a variant's own start time is not lost); its tiers are built in code from the merged events, one tier per event, with label = the variant part of its name, price = that event's own priced option or its `ticketPrice` amount, kind `VARIANT`, audience `VENDOR` or `SPONSOR` when that event's `registrationAudience` is so (round 4; such a tier shows only on the detail page, Section 3.19). No extra model request is made.
        *   **Scope and switch:** new extractions only; existing events are not merged. The merge is behind a switch that ships **off**. **(Amended 2026-12-12, round 4)** It is switched on only after a **shadow run** passes: with the switch off, the system logs what it would merge on new multi-event posts (about one new multi-event post per day in production, so this takes weeks); a sample of that log is labelled **before** the log is read; the switch may go on only when the labelled sample shows **zero** wrong merges. The minimum sample size is an open parameter (below). The token list was written after seeing the first data set, which is why the shadow run is required.
        *   **Evidence (amended 2026-12-12, round 4):** on 24 previously seen merge-deciding posts run twice, 157 of 168 events got the expected mode (93%) and 104 of 111 kept the same mode between runs. On the blind gate of the post-extraction call v4 (fresh posts, two runs), mode accuracy was 53 of 60 strict (88%) and 56 to 57 of 60 (93 to 95%) with acceptable alternatives; run-to-run stability was 75 of 78 for the mode. The mode alone does **not** make a wrong merge impossible: on the fresh posts, 1 of 12 competition posts was read `spend` in both runs (its caption promoted the surrounding expo). What protects against a wrong merge is the structural test, the same-place condition, the contest-word rule and the shadow run. On a fictional probe set, one fun run in three cities with a "5K" token in each name merged wrongly in 1 of 14 posts without the same-place condition, and 0 in both runs with it. A fictional sponsor-package post was read `enjoy` in both runs (a safe miss: not merged) while its `registrationAudience` was `SPONSOR` in both, which is why that audience counts as `spend`. Production exposure is small: about 20 tier-like posts of about 6,700 posts with events (0.3%), and about 4 promo-package posts (0.06%).
        *   **Accepted gap: promo units (owner decision 2026-12-12):** a promo post whose slides show one offer for several units of one venue is split per unit name by the frozen main prompt, and the conditions above do **not** merge such units (their names carry no closed-class token and no shared " - " umbrella). No extra merge rule is added for `spend` posts. The correct result would be one event titled with the offer, with the units as its tiers; that is a main-extraction change, noted for the backlog as a possible future main-prompt change, out of scope for Epics 11 and 12 and the Event Groups epic, and subject to the replay gate (FR141) if it is ever made.
        *   **Accepted gap: unpriced variants on single-event posts (owner decision 2026-12-12, round 4):** when a single-event post lists variants (for example distances) but states no prices in its caption, the post-extraction call often returns no `VARIANT` tiers: 3 of 11 run-type posts in the blind set (every post that stated prices produced tiers). Tiers without a price stay allowed (Section 4.23); this is a recall miss of the model, accepted, not a rule.
        *   **Vendor or sponsor packages and FR136 (round 4):** the two rules do not overlap. The vendor-only rule of FR136 (Section 3.1) applies to an event that is **only** a call for vendors or sponsors and has no event-day schedule after extraction and merging; it is hidden. The merge applies to a vendor or sponsor package event inside a post that also has public events of the same family: it becomes a `VENDOR` or `SPONSOR` tier of the merged public event, which keeps its public event-day schedules and is shown normally; the merged event's own `registrationAudience` is taken from its public events, never from the package event. A post whose events are all vendor or sponsor packages may still merge into one event with tiers; that event is then vendor-only and hidden under FR136.
        *   **Open parameters (round 4; amended 2026-12-12):** set: the shadow run labels at least **10** would-merge decisions before reading the log and needs zero wrong merges; hidden vendor-only events have no separate expiry (FR136). Still open: the window of the activity hiding rule (Section 3.20, measured in the pre-step of Story 13.1). For a merged event, `participationMode` holds the majority mode of its source events, a tie resolved to `move` (assumption, not yet decided by the owner).

    *   **Roundup Posts:** A post that lists many events by many organizers (`roundup`) yields an event per item **only when the item has a readable date and a readable location**; every other item is skipped, not guessed. The number of events extracted from one post is capped (default 10, configurable). Events created from a roundup are **stubs** (`detailLevel: 'stub'`) that show the roundup post's cover image and a lighter "details coming" treatment until a post from the event's own organizer is linked (Cross-Post Event Matching, below). Events from a curator/local-guide account (Section 3.16) are likewise stubs. **(Amended 2026-12-23, CC-261223-j4n; the name filter removed 2026-12-25 by the owner after the read-only data check, Story 11.36)** A single calendar month counts as a readable date (a month date, Section 3.1, FR147). Every month-only item is kept, whatever its name. (Owner rule 2026-12-23) A recurring item that is only a repeating pattern with no dates of its own ("every Sunday", a list of regular events) is not stored; an item that lists its own dates or a finite period is.
    *   **Per-Event Handling:** Timezone inference (below), the private-contact guard (Section 4.1, `hasPrivateContact`) and the performer-data guard (Section 4.4, `performers`) run **per event**. The children's-data filter (Section 5, Security) stays **post-level**: one match suppresses the whole post, accepted as the conservative choice.
    *   **Notifications:** Push notifications are sent per event, not per post. An event created from a roundup post sends none at creation; see the first-organizer-post notification under Cross-Post Event Matching.
    *   **No Duplicate Re-Extraction:** Re-running extraction or ingestion for a post never creates a second event for an item it already produced, and an event a moderator has soft-deleted (Section 3.9) is not recreated by a re-run.
*   **Cross-Post Event Matching (added 2026-10-01; FR114):** The same event is often advertised by several posts — the organizer's own, a venue's, an aggregator's roundup. Rather than listing it once per post, the system links them to a single event.
    *   **Matching:** Before creating each extracted event, the system looks for an existing event with overlapping schedule dates (within 2 days) and a similar name, then scores the pair on shared organizer account (the item's organizer handle, captured at extraction time, against the existing event's organizer), a shared registration/ticket link, date and name similarity, and venue. A **high** score links the new post to the existing event automatically, with no moderator step. A **mid** score creates the item as its own event and queues a suggested match for a moderator (Section 3.9.3); approving it merges the two, rejecting it records a dismissal. **(Amended 2026-11-01; Architecture Spine AD-45)** A moderator may also release an AI reviewer to accept a queued mid-score match, only when the pair passes fixed deterministic checks, within per-run and per-day limits; the merge is recorded as AI-assisted and can be undone like any merge within the undo window. The AI reviewer alone never rejects. **(Amended 2026-11-07, FIND-120; Architecture Spine AD-45)** The bridge can also record a moderator's reject in an attended session, but only once the owner switches that on. **(Amended 2026-11-07, FIND-121)** The attended decision loop now offers Reject next to Accept and Skip, only to the moderator in a session who answers its popup; a reject cannot be undone in the app. A pair whose dates differ stays for a moderator unless it shares a registration link (then up to 90 days), and any pair the checks refuse stays for a moderator, except as the next amendment says. **(Amended 2026-11-07, FIND-124; Architecture Spine AD-45)** The bridge can also merge a pair the checks refuse, as a moderator's decision, but only once the owner switches that on separately; the daily and any unattended review never use it. **(Amended 2026-11-11, FIND-125)** The attended decision loop now offers a moderator **Merge regardless of the floor** for a pair the checks refuse, only to the moderator in a session who answers its popup and confirms it, after the confirmation says what is skipped and that the merge can be undone (`undoEventMerge`); it still needs the owner's switch. **(Amended 2026-11-11, decision clues)** Every accept or reject can record why, optionally, as codes from a fixed list of reasons (the same venue, a different organizer, a recurring series that is not the same occurrence, and so on), and a moderator in the moderator screen may add a short private note that is never published or logged; the AI reviewer's accepts record codes only. A **low** score creates a new event. Score thresholds are tuned during implementation. An event absorbs at most one item per post. **(Amended 2026-12-23, CC-261223-ed3) [PLANNED: Epic 11, Stories 11.30 to 11.32; not yet built]** The core event name (the name without activity words such as "registration" or "Day 2", Section 3.8; a matching input, never shown) also counts as a name clue: an existing event is also considered when its core name is similar to the new event's, and the score uses the better of the two name similarities. The core name can lift a pair at most to a suggested match for a moderator (mid), never to an automatic link; it counts only when the core name has at least two words, neither name contradicts the other (different numbers or bracketed qualifiers), both events have the same activity type, the account, a link or the venue also match, and the dates are within the 2-day window. It ships switched off with its decisions logged, and is switched on only after the owner has labelled a sample. Whether a registration or announcement post and its main event are one event (merged) or an activity group (Section 3.20) is decided by a read-only data check before this clue covers such pairs. **(Amended 2026-12-23, CC-261223-j4n) [PLANNED: Epic 11, Stories 11.33, 11.35 and 11.37; not yet built]** A month date (Section 3.1, FR147) is never compared as a day. A new dated event whose date falls in the month of a stored month-date event with the same (core) name, and a month-date item whose month holds a dated event of the same name, are suggested to a moderator (mid), never linked automatically in the first stage, when the names do not contradict, the activity types agree and the places do not conflict; when such a merge is accepted, the dated event survives. It ships switched off with its decisions logged, and is switched on only after the owner has labelled a sample.
    *   **Primary Post:** One linked post is the event's **primary** post (`EventInfo.postId`, Section 4.1); its image, video and embedded post are what the event shows. The primary is chosen in order: (1) a post authored by the event's organizer (the publisher or a coauthor, Section 4.7a — not a curator/local-guide account) beats a roundup, aggregator or curator post; (2) the post whose extraction gave more schedules with a complete date and location; (3) the earlier post; (4) a deterministic tie-break. When a better primary arrives, the event's primary changes to it.
    *   **Enrichment in Place:** A matched post enriches the existing event rather than replacing it. A field that has an approved user correction or a moderator edit (Section 3.9) is never overwritten — the proposed change is queued for a moderator instead. Schedules are matched by date: existing ones are updated, new ones added, and a schedule that a user's calendar entry references is never removed. A stub event gains full detail this way (`detailLevel` becomes `'full'`).
    *   **First-Organizer-Post Notification:** When an event that has not yet notified anyone first gains an organizer-authored primary post, **one** notification is sent for it, and never again for that event (including after a merge).
    *   **Merge and Redirect:** A moderator can merge two events that are duplicates (Section 3.9.3). The merged-away event is soft-deleted and points at the surviving one (`mergedIntoEventId`); favorites, calendar entries and reports move to the survivor with no per-user duplicates, and a user's calendar entries are preserved. A merge can be undone within the moderator undo window. A link to a merged-away or re-slugged event continues to work by redirecting to the surviving event's current address.
    *   **Slug Follows the Primary Post:** An event's URL slug names its primary post (Section 4.1). When the primary changes, the event gets a new slug and the old one permanently redirects to it.
    *   **Post Deletion:** When a post is deleted (including through account or profile erasure), the event's next linked post becomes primary by the rule above; an event left with no linked post stays, keeping its slug, with no image or source link.
    *   **Related Events:** An event's detail view shows the other events that share a linked post with it, grouped by post, each group headed "Events from [post headline/title]" (the AI-extracted post headline; posts without one fall back to "Events from [account]" -- no backfill for already-extracted posts), loaded lazily as they near the viewport and hidden when there are none. Events that have already ended are hidden (same rule as the event list); the rest are ordered happening-now first (earliest end first), then upcoming (earliest start first). Each card shows the "till" tag only when the event has started and ends after today. Each group shows up to 5 events inline, then a "See all N events" link to a **post collection page** listing every event from that post. That page reuses the existing event-list view, filters and Next/Previous detail navigation (Section 3.12), not a separate list implementation. Soft-deleted and merged events are never shown or counted.
*   **Account Profile Backfill from Scraped Posts (added 2026-08-24):** Every scraped post also carries the publishing account's own profile information (its current display name and username). When this differs from what is stored, the system updates the account's stored profile to match — keeping subscriber-facing account details current without requiring a subscriber to notice and re-enter them. **Amended 2026-10-26 (BUG-081):** this applies only to a post the account itself published — a profile scrape also returns collab, repost and curator-feed posts whose owner is someone else, and those never update the profile. A post is the account's own when its owner username equals the handle the profile is keyed by, or (for a profile keyed by the platform's numeric ID) when its owner ID equals that ID. The display name follows the owner's current name; the username is filled in when empty or corrected when only its letter case differs, and is never replaced by a different handle, because scraping addresses the account by it (a profile keyed by a handle is scraped by that handle).
*   **Quota Management & Notifications:**
*   **Email Notifications:** Users will receive email notifications if `X` of their subscribed posts have been queued for `Y` days due to Gemini API quota exhaustion. These notifications will suggest contributing an additional API key. **(Amended 2026-12-28)** Only posts of the last 14 days held by a missing or rejected key or by a request limit (per minute or per day) count, and the mail says no more than that.
*   **In-App Queue Status:** A dedicated section within the user menu will display the real-time queue status of posts pending extraction for each user, providing transparency on API key performance and quota impact.

> **Note:** The thresholds for notifications and event cancellation are configurable via environment variables. The default values are: `X=3` (posts) and `Y=3` (days) for queue notifications; `N=5` (attempts) for invalid API key notifications; 3 users reporting within 7 days for event cancellation; `LOCATION_INFERENCE_CONFIDENCE_THRESHOLD=0.5` (score 0.0–1.0) for gating low-confidence AI-inferred Default Location changes to pre-approval; `MAX_SUBSCRIBED_ACCOUNTS_FREE_USER=5` (Section 6) for a `free_user`'s subscription cap; and `CLAIM_VERIFICATION_WINDOW_HOURS=24` (Section 3.17) for how long an account-claim verification code stays valid.

*   **Quota Management Algorithm:** To maximize the number of processed requests and ensure fairness, the following algorithm will be implemented:
    *   **Internal Quota Tracking:** The system will internally track the usage of each API key to inform the fairness algorithm. This tracking will be reset at the beginning of each billing cycle.
    *   **Tier 1: User-Specific Subscriptions:** Requests for social media accounts subscribed to by only one user will be processed first, using that user's API key(s).
    *   **Tier 2: Shared Subscriptions (Round-Robin with Fairness):** For social-media accounts subscribed to by multiple users, a round-robin approach will be used to cycle through the API keys of the subscribing users. To ensure fairness, the algorithm will prioritize keys from users who have contributed fewer API calls in the current billing cycle.
    *   **Whose subscribers count (added 2026-10-16):** The subscribers of a post are the subscribers of every account the post is associated with — its publisher, any co-author, and the account whose scrape found it (Section 4.7a) — not only of the account that published it. Tier 1 and Tier 2 are decided over that combined set, so a post co-authored by two accounts can be extracted with a key from a subscriber of either.
    *   **Multiple API Keys:** If a user provides multiple API keys, the system will treat them as a pool of resources for that user, cycling through them as needed.
    *   **Key Failure:** If a user's key fails or is rate-limited, it will be temporarily skipped, and the next user's key in the round-robin will be used.
*   **Display Subscribed Events:** Events extracted from a user's social media accounts will be displayed to the user. **(Amended 2026-12-25, FR166)** **[PLANNED: Epic 16; not yet built]** The page that shows them (the Feed) becomes a moderator page and leaves the main navigation (Section 3.23). A user who is not a moderator **no longer has a list of the events of the accounts they follow**, and nothing replaces it (owner, 2026-12-25). Following an account still drives scraping, extraction and notifications, and each account's public page stays. **(Amended 2026-12-25, moderator-only following)** Only moderators follow accounts (above), so only they have followed events.
    *   **Any-Linked-Post Account Matching (added 2026-10-01; FR114):** An event belongs to a subscribed account's feed when **any** post linked to the event (Cross-Post Event Matching, above) belongs to that account — not only the event's primary post. An event first extracted from a roundup account's post therefore stays visible to that account's subscribers after it is promoted to the organizer's own post, and is also visible to the organizer account's subscribers. The same rule applies to the "Subscribed Events" feed, to the filter-by-account control below, to the Public Account Page, and to whether an event is marked as coming from a subscribed account. Once post–account associations are in place (Section 4.7a), "belongs to that account" means the account holds any association role on the linked post.
    *   **View Options:** Users can view these events in a calendar-view (default) or a card-view.
        *   **Calendar View Behavior:**
            *   Each schedule within an `EventInfo` object will be displayed as a separate, clickable item in the calendar, on each date its `eventStartDate`-`eventEndDate` span covers -- narrowed to only the dates matching `applicableDaysOfWeek` when that field is set (Section 4.4), rather than on every date in the span.
            *   The title of the calendar item will be formatted as follows:
                *   If `isMainSchedule` is `true`, the title will be the `eventName`.
                *   If `isMainSchedule` is `false`, the title will be a combination of the event name and the schedule title, in the format: `eventName - schedule.title`.
            *   Clicking on any schedule item in the calendar will open a detail view for the entire event, with all its schedules listed. The selected schedule may be highlighted for context.
*   **Search and Filter:** A free-text search bar will allow users to search events from their subscribed accounts by event name, performers, and location name. Users can also filter events by type, category, and the specific social media account source. As with Section 3.1's search, a `#`-prefixed phrase matches exactly against a post's hashtags (Section 4.7) instead (added 2026-08-28). **(Planned, 2026-12-30)** Schedule names are matched too (FR172), and the header and filters follow Section 3.25.
*   **Public Account Page:** Each social media account has its own public, unauthenticated page at `/{platform-slug}/{accountId}` (e.g. an Instagram account at `/ig/{accountId}`), showing every event sourced from that account (an event counts as sourced from the account when any of its linked posts is, per Any-Linked-Post Account Matching above). This page offers the same card view, calendar view, search, and filtering behavior as the main event discovery page (Section 3.1), reusing its components. Unlike "Display Subscribed Events" above, this page requires no subscription or login — it is a shareable, public view scoped to a single account. `{platform-slug}` is a short, stable slug derived from `SocialMediaAccountProfile.platform` (e.g. `ig` for Instagram); `{accountId}` is `SocialMediaAccountProfile.accountId` (Section 4.5) — the account's platform-native identifier — not the application's internal database id.
*   **Personalized Reminders:** Event data processed from subscribed accounts will be used to generate personalized event reminders.
*   **Timezone Inference:** When an event's timezone is not explicitly provided, the system will infer it using the following strategies, in order of preference:
    *   **Location-based Inference:** The event's location will be used to determine the timezone via a standard geolocation service. To manage API costs and limits, results from the geolocation service will be cached.
    *   **User's Timezone:** If the location is unavailable or ambiguous, the timezone of the user who subscribed to the event source will be used as a fallback.
    *   **Manual Clarification:** If the timezone cannot be determined with high confidence, the event will be flagged for the user to provide clarification.
*   **API Key Validity & Notifications (Reactive):**
    *   **Reactive Validation:** API keys are validated reactively. If an API key encounters an "invalid API key" error during data extraction, the system records this attempt.
    *   **Invalid Key Attempts:** The system tracks consecutive invalid API key attempts. Once a configurable limit (`N`) is reached, an email notification is sent to the user explaining the issue and its impact.
    *   **Key Rollover:** For accounts subscribed to by multiple users, if one user's API key becomes invalid, the system will attempt to use a valid API key from another subscribing user to continue data extraction for that shared account.
    *   **Attempt Reset:** The count of invalid key attempts is reset upon successful data extraction.
    *   **Feature Impact:** Users with an invalid API key will cease to receive push notifications for events from accounts relying on their specific key. However, they will still see available data and data fetched by other users' valid keys for shared subscriptions.

### 3.8 Gemini API Management and Capacity

To ensure reliable and stable operation while adhering to Google Gemini API usage policies, FestDaily will implement comprehensive API management and capacity planning strategies:

*   **Proactive Throttling and Queuing:** All requests to external AI services (like the Gemini API) will be routed through a dedicated **AI Gateway** layer. This layer implements dynamic throttling and intelligent queuing using a decoupled, multi-queue architecture (`ScrapingQueue`, `AIProcessingQueue`, `DataIngestionQueue`). This approach allows for resilience and independent scaling. The gateway will manage the rate of outgoing requests based on rules defined within an **Adapter** for each AI service, preventing rate limit violations and mitigating suspicious activity flags.
*   **Suspicious Activity Mitigation:** The system is designed to proactively mitigate risks associated with "suspicious activity" flags from Google. This includes intelligently distributing API calls across available valid keys, introducing strategic delays, and implementing back-off algorithms to gracefully handle temporary API issues without triggering broader service disruptions.
*   **MVP Capacity Limitations:** For the Minimum Viable Product (MVP), operating with a single backend server instance, there will be a finite capacity for the total number of social media accounts that can be actively subscribed and processed. This limit is dictated by factors such as the available Gemini API quotas (QPM/QPD), the average processing time required per subscribed account, and the overall server resources.
*   **User Notification for Capacity Limits:** When the MVP's capacity limit for new social media account subscriptions is reached, users attempting to add further subscriptions will be gracefully informed via an in-app message that they cannot add more accounts at this time. The message will explain that this is due to current server capacity and that new subscriptions will be enabled once additional backend servers are provisioned or horizontal scaling is implemented.
*   **Multi-Image Extraction Stays Within One Call (added 2026-09-03; FR112):** Section 3.7's multi-image (carousel) extraction sends a post's cover image plus additional slide images as multiple parts of a **single** request, never as separate sequential requests per image — confirmed during design as the quota-efficient choice, since Gemini's free-tier quota is bounded by RPM/RPD (request count) as well as token throughput, and batching avoids multiplying request count for a single post's extraction. A configurable per-post image-count cap (default 5) bounds worst-case token volume and latency regardless of how many images a source post actually has.
*   **Request Budget per Post (FR137) [PLANNED: Epic 11, Story 11.4; not yet built]:** Today a post costs two requests (the extraction call and the location-keywords call). Planned: the second call becomes one best-effort **post-extraction call** that returns location keywords, the event's tiers (Section 4.23) and a core event name (matching only), each part validated separately so a failed part leaves the others. Its inputs are the caption and the per-event `ticketPrice` strings the extraction returned; images are not sent. A one-event post costs **2** requests (extraction, merged call); a post with two or more events costs **3** (extraction, location and core-name call, per-event tier call); the stepped (cursor) path is unchanged and gets no tier call. Average about 2.04 requests per post; the capacity formula below must be re-run with these numbers and the production key's real limit. **(Amended 2026-12-11) [PLANNED: Epic 11, Story 11.4; not yet built]** The tier part returns `EventTier` options (Section 4.23: kind `VARIANT`, `TIME_WINDOW` or `OTHER`; audiences including `VENDOR` and `SPONSOR`; options with no price allowed), and the call also returns a per-event `registrationAudience` (FR136 item 7) and **(amended 2026-12-12)** a per-event `participationMode` (`compete`, `move`, `enjoy`, `learn`, `spend`, `other`; Section 3.7, Tier Merge). **(Amended 2026-12-27, Story 11.39)** The call also returns a required boolean `publicService` (arm S at the top level, arm X per event; the wording of Story 11.38, candidate A): it is a matching input like the others, applied in code to the event's `types` (`true` adds `PUBLIC_SERVICE` and removes no type) and never stored, returned by the API or shown (AD-60). All of these are changes to the post-extraction prompt and schema, so they pass the replay gate (FR141) that this call needs before it ships; the main extraction prompt is unchanged. **(Round 4)** The candidate with `participationMode` (v4) went through a blind gate and was **accepted by the owner** with one failed guard closed by a code rule; prompt v4 is frozen (FR141). The tier merge (Section 3.7) runs in code after this call and adds no request.
*   **Capacity Calculation Formula:** A key architectural requirement is the definition and implementation of a clear, verifiable formula or methodology to calculate the maximum sustainable number of subscribed social media accounts per backend server instance. This formula will be defined in detail during the architectural planning phase. It will quantify the relationship between Gemini API quotas, average data extraction frequency, processing load, and system throughput. It will serve as the basis for capacity planning, informing decisions on when and how to scale the backend infrastructure horizontally.

### 3.9 Manual Event Data Correction and User Reporting

To ensure data quality, allow for human intervention, and empower users to contribute to content accuracy, FestDaily incorporates a comprehensive manual event data correction and user reporting system. This system aims to address cases where automated extraction falls short or where event details change or become invalid.

#### 3.9.1 Manual Correction with Typed Inputs

To ensure data accuracy and streamline the correction process, users can submit corrections through a structured form with typed inputs for each field of the `EventInfo` and `Schedule` interfaces. This approach minimizes ambiguity and reduces the need for complex NLP.

*   **Correction Interface:** A dedicated correction interface will present users with a form that mirrors the structure of the event data. Each field will have the appropriate input type (e.g., text input for `eventName`, date picker for `eventStartDate`, etc.).

*   **Data Inconsistency Checks:** Before submitting a correction, the system will perform the following inconsistency checks:
    *   **Date and Time Logic:** `eventEndDate` must not be earlier than `eventStartDate`. `eventEndTime` must be later than `eventStartTime` if the dates are the same.
    *   **Schedule Consistency:** If a `Schedule` has a specific `location`, it should be verified against the main `location` of the event if provided.

*   **AI-Assisted Correction (Optional):** For users with a BYOK key, an optional feature will allow them to provide a URL to a social media post. The AI agent will then attempt to extract the correct information and pre-fill the correction form, which the user can then review and approve. **(Amended 2026-11-02, FR128; IDEA-047, IDEA-261102-dkk)** The AI-assisted correction and the extract-from-a-post-URL call run as jobs (Section 3.18), so a slow vendor never meets the request time limit, and they appear on the Jobs page with the user's other jobs. When the post's caption or images no longer exist (links expired, caption removed or never kept), the system re-scrapes that one post through the provider chain before extracting. For a post of a curator/local-guide account this narrows the earlier rule that hid AI-assisted correction for every such event: it is offered when the caption or images are missing, the caption is used for that extraction only and is cleared again afterwards, and it is never displayed (Section 3.16). **(Amended 2026-12-25)** Only a moderator can add a key (Section 3.7). Anyone else can use this with the link of a post that is already stored, read with the keys of the moderators who follow that account, and cannot use it with a new link.

*   **Daily limits (Story 17.3, built 2026-12-29):** a user who is not a moderator may start at most 5 extractions from a post URL and submit at most 10 corrections in 24 hours (untested start values; every submission counts, rejected ones too); over the limit the extraction answers `RATE_LIMITED` and starts nothing, the correction is refused with a `RATE_LIMITED` error. Moderators are exempt. The web shows no dedicated message for these refusals yet (backlog `FIND-261229-hh7`).

*   **Context for Corrections:** This feature is particularly valuable in the following scenarios:
    *   **Cron Job Failure / Empty Event Data:** An event, initially processed by an automated cron job, returns with empty event data, and a user subsequently provides a correction that successfully returns event data.
    *   **Inaccurate Event Data from Cron:** An event, initially processed by an automated cron job, returns with event data, but a user identifies it as inaccurate and provides specific correction details.

#### 3.9.2 User Reporting and Event Moderation

A 'Report' button will be available for all events (whether from Social Media Account Subscription or the main event discovery page), accessible from the event's detailed view. Reporting is intentionally not available directly from list/grid cards — a user must open an event's detail view first, ensuring they've reviewed the full event before reporting it. Unauthenticated users will need to log in to access the reporting functionality. Upon clicking, a popup will offer the following options:

*   **Request Event Deletion (Soft Delete):** Users can request the removal of an event by selecting a reason.
    *   **Reason: Event Cancelled:**
        *   The reporting user will immediately no longer see the event.
        *   If at least a configurable number of unique users (default: 3) report the same event as cancelled within a configurable number of days (default: 7), it will be soft-deleted and removed from public view by default.
        *   A moderator is required to explicitly mark the event as *not cancelled* to restore it to public view.
    *   **Reason: Dangerous, Illegal, or Similar Extreme Situation Event:**
        *   The reporting user will immediately no longer see the event.
        *   An admin/moderator will be notified immediately to verify the event's nature.
        *   If the moderator marks the event as safe, subsequent similar reports from the *same* requesting user for that specific event will be ignored, though the event will remain hidden for that user.
    *   **Reason: Personal:**
        *   The reporting user will immediately no longer see the event. This action only affects the individual user's view and does not impact the event's visibility for other users.
        *   This action requires no moderator review — the report is automatically marked resolved at submission and never appears in a moderator's pending queue.

#### 3.9.3 User and Moderator Interfaces

*   **User Reports Page:** Authenticated users will have access to a dedicated 'Reports' page under their user menu, displaying the status and history of their submitted reports.
*   **Moderator Tools:** For users with a 'moderator' access level, a 'Moderator Items' page will be available under the user menu. For the MVP, moderator access levels will be assigned manually via the database. In addition to user reports, this page surfaces pending "Default Location" changes (Section 3.7): post-hoc `PENDING_REVIEW` items to accept or revert, and pre-hoc `AWAITING_APPROVAL` items (low-confidence AI inferences awaiting a decision before they ever apply) to approve or reject, visually distinguished from each other. **(Added 2026-10-01, FR114)** It also surfaces suggested cross-post event matches (Section 3.7) for review, and offers a merge action for duplicate events — with confirmation and an undo window matching the existing soft-delete-with-undo pattern. **(Added 2026-10-15)** It also lists accounts whose type classification is awaiting approval (Section 3.16): a low-confidence or failed AI classification. For each, the moderator sees the account's bio and the AI's proposed type and confidence, or the reason classification failed, and chooses organizer/venue/event, curator/local-guide or personal. The choice is final and the account is then treated as confirmed. Resolving it does not start a scrape on its own; the account is picked up by the next daily scrape or an on-demand one. **(Added 2026-11-01)** The merge journal records whether a moderator or the AI reviewer made each merge.
*   **Moderator Re-extract and Apply (added 2026-10-31; Architecture Spine AD-40; image refresh amended 2026-11-02, FR125):** From an event's source-post panel, or from a post URL in Moderator Tools, a moderator can **preview** what the current extraction and duplicate-matching logic would do with a post: the grouping, every extracted event with its schedules and links, each event's duplicate-match result, and how many of the post's images were read (a shortfall is shown). **(Amended 2026-12-27)** Every re-extract first reads the caption and image links already stored from Apify or Bright Data for the post; a new scrape is made only for slides that stored data cannot give. A moderator can also re-extract through an AI session over GitHub Actions, which reads the images itself and applies the same way. A preview writes no event, schedule, match or audit data and never keeps the post's caption (a post whose caption the 30-day sweep blanked, Story 12.8a, is re-extracted like a post whose caption is not stored: AD-40 Rule 9); its one other write is the fresh image links described next. **(Amended 2026-11-02, FR125; BUG-099)** Re-extract is a job (Section 3.18): clicking it returns at once, and the preview runs after an **image-refresh step**. The refresh runs when the post's stored cover link has expired, the cover is low resolution (640 px or smaller), or the post's slides are missing or unknown (no post type and no slide list were ever stored). It goes through the provider chain (FR118) and, when it returns fresh links, **saves them to the post**: the cover link, the slide links, their expiry and the post type. It never saves the caption, never replaces a non-empty slide list with an empty one, and never replaces a full-size cover with a low-resolution one. These are the original-platform hotlinks the event list already uses (Section 3.16), not durable copies. A post is refreshed at most once every 10 minutes, and the 10 minutes start only when a vendor call actually ran, so a refresh that failed before reaching a vendor does not lock the moderator out. The refresh is refused, with its reason, for a personal or awaiting-classification account (Section 3.16, Account-type filtering). When the refresh cannot finish in its budget (about 150 seconds) or every provider fails, the preview continues on the stored images. The moderator then sees a banner that says in plain words what is missing and why, drawn from this list: the image links expired and the refresh failed; the refresh is still running and a late result will be saved (FR119); the refresh was not tried because the post was refreshed less than 10 minutes ago, with the time it can be tried again; the account type is not scraped; the post is no longer available. The banner says how many of the post's images were read and **names the ones that were not** (the cover, and the slide numbers as ranges, for example "the cover and slides 3 to 5"; for a preview finished before this was recorded, the counts only), and comes with a **Retry** button wherever retrying can help (never for an account that is not scraped or a post that is gone). **(Amended 2026-11-13, FR125; Story 10.6a)** A carousel with more slides than a preview reads gets its own line ("Only the first 10 slides are read in a preview.") with no Retry on its account and no cause sentence; when those slides are the only ones missing, that line is the whole banner, and when a failed refresh and the cap happen together both show. The moderator can also minimize the progress of a Re-extract to a chip beside the post and open it again where it was left, after leaving the page, reloading it or on another device, and from the Jobs page, without the job restarting (FR123). A shortfall does not change Apply: Apply asks the same confirmation as always. For a post that is stored, the moderator can then **apply** the preview, after a confirmation, once and within 30 minutes: the post's grouping is rewritten, each event the post already has that matches an extracted item (by name and date) is kept with the same address, favorites and calendar entries and becomes a roundup stub where this post is its primary post (Section 3.7), and every other item becomes a new stub event linked to the post through normal Cross-Post Event Matching. A kept event whose first post is another post is left as it is and only gains this post's link; a kept event whose first post is this one takes the new extraction's details (an approved user correction is never overwritten) and loses a schedule the new extraction no longer lists unless a user's calendar entry references it. Applying never deletes an event, never recreates an event a moderator deleted or merged away (Section 3.7, No Duplicate Re-Extraction), leaves events it did not match as they are, sends no notification, and cannot be undone from the tool. A moderator's preview reads up to 10 slides of a carousel (configurable, `MAX_REEXTRACT_CAROUSEL_IMAGES`), separately from the per-post cap that bounds automatic extraction (Section 3.8).
*   **Moderator Administrative Jobs (added 2026-11-02; FR128):** A moderator sees on the Jobs page (Section 3.18) the long operations that need a developer with a shell today. Moderator payload reprocessing (the unbuilt BUG-014) is built as a job. For each of the event dedup backlog drain, expiring stale match suggestions, replaying late Bright Data snapshots, and the post-media, thumbnail and legacy-slug backfills, the epic decides case by case whether to move it (a dry run that writes nothing, then an apply after the moderator confirms, as two steps of one job) or to record that it stays a command-line tool, with the reason; none is moved without that decision. A moved operation never hands the moderator's session the database writer credential, which stays with the worker.
*   **Moderator Pending-Item Badge (added 2026-08-28):** For users with moderator access, a numeric badge shows the combined count of items awaiting moderator action — pending reports above, and Default Location changes in `PENDING_REVIEW` or `AWAITING_APPROVAL` status (Section 3.7/4.14) — in two places: next to the "Moderator Items" entry inside the opened user menu, and on the user's avatar in the navbar when the menu is closed. **(Amended 2026-10-02, FR114)** Suggested cross-post event matches awaiting moderator review — the mid-confidence matches queued by Cross-Post Event Matching above (Section 3.7, FR114) for a moderator to approve or reject — also count toward this same combined total. **(Amended 2026-10-15)** Account-type classifications awaiting a moderator's decision also count toward this combined total. The badge shows one combined total, not a per-category breakdown; opening Moderator Items itself provides that detail. The count is kept reasonably current (refreshed periodically or on relevant navigation), not necessarily instantaneous.
*   **Feed in the User Menu (added 2026-12-25, FR166):** **[PLANNED: Epic 16; not yet built]** The Feed page (Section 3.7, Display Subscribed Events) is available to moderators only, from the user menu (Section 3.23).

### 3.10 Manual Post Selection for Event Extraction

To provide users with greater control over their API quota usage and improve the relevance of extracted events, FestDaily will offer a manual post selection feature. This allows users to choose which specific social media posts should be processed by the AI agent.

*   **Relationship to Automatic Extraction (clarified 2026-10-01; BUG-039):** New posts from subscribed accounts are extracted automatically after each scrape, within the Tier 1/Tier 2 key and quota rules (Section 3.7). Manual selection is therefore the path for posts automatic extraction does not cover: older posts that predate the subscription, and posts left unextracted because no key had quota. Both paths cost one extraction call per post, draw on the same quota, and apply the same Multi-Event Posts rules (Section 3.7). Every post stored for an account is listed on the selection screen together with its extraction status (below), so the user can see what happened to it; only a post that is still Pending can be selected, so an extracted post cannot be selected again, whether it yielded zero, one or several events. **(Changed 2026-10-16: 2026-10-15 had hidden extracted posts entirely.)**

*   **User Interface:** A new screen will be introduced, featuring a tab-based layout where each tab corresponds to one of the user's subscribed social media accounts.
    *   **Tab Content:** Each tab, when selected, will display the account's posts, newest first, in a card-based view, each card showing its extraction status. A post appears in the tab of every subscribed account it is associated with — the account that published it, any co-author, and the account whose scrape found it (Section 4.7a) — and it is the same post in each: a co-authored post is not duplicated. The list loads 20 at a time and appends the next page by infinite scroll (Section 5, Infinite Scroll); the status filter is applied server-side so every page is full, and a page boundary never skips or repeats a post.
    *   **Extraction Status (added 2026-10-16):** Each post has exactly one status:
        *   **Pending** — not yet extracted and not in the extraction queue (or its queue slot has expired). Can be selected.
        *   **Queued** — waiting in the extraction queue.
        *   **Extracting** — being processed now.
        *   **Attempt failed** (added 2026-11-10; AD-52) — an extraction attempt failed and nothing is running for the post. The card shows the reason (for example the AI service was unavailable, or the provider blocked the response) and, while retries remain, when the next automatic retry is due; otherwise it says there are no further automatic retries. Can be selected: selecting it starts over and resets its automatic retries.
        *   **Promoted to event** — extraction finished and produced at least one event.
        *   **Not an event** — extraction finished and found no event.
        A post whose extraction fails (for example the AI response cannot be read, or the AI service is unavailable) is recorded as Attempt failed at once and retried automatically, with growing waits (about 5 minutes, 15 minutes, 1 hour, 4 hours; at most 5 attempts within 24 hours), unless the failure cannot be fixed by waiting (the provider blocked the response, the request was invalid), in which case it is not retried. A post whose job dies without recording anything stays Queued or Extracting until its queue slot expires, then returns to Pending so it can be tried again.
    *   **Status Filter (added 2026-10-16):** A multi-select above the list chooses which statuses are shown. By default only Pending is selected. The filter applies to every tab, and changing it never clears the posts the user has already selected.
    *   **Lazy Loading:** The posts within the tabs can be loaded lazily to improve initial page load performance.
*   **Post Selection:**
    *   Users can select multiple posts by clicking a checkbox on each post card.
    *   The selection state is preserved as the user navigates between different tabs.
    *   Only Pending posts have a checkbox; posts in any other status are shown without one.
    *   **Selection is per post, not per tab (added 2026-10-16):** a post that appears in several tabs because of co-authors is selected in all of them at once, counts once against the quota, and is queued once. When a post leaves Pending — queued by this user or by another subscriber — it can no longer be selected in any tab, and a request that includes a post that is no longer Pending does not fail the other posts in the request.
    *   When no post matches the filter, the tab shows an empty state; with the default filter this is the "scrape now to check for new ones" message.
*   **Quota Management:**
    *   A summary bar will display the number of selected posts against the user's remaining API quota (e.g., "Selected Posts: 5 / 50").
    *   The system will prevent users from extracting more posts than their quota allows.
*   **Extraction Runs as a Job (added 2026-11-02; amended 2026-11-11; FR129; Section 3.18):** Confirming a selection starts one job for the whole selection, however many posts or tabs it spans. It returns at once and the screen shows the posts as Queued, as before. The quota check above and the subscription check still run first and refuse the selection before any job exists. A post that was extracted or queued by another path since the user selected it is skipped and counted, not treated as an error; a post that is Attempt failed is started over, as selecting it always does; when no post can start, the selection is refused with the reason. The job reads its progress from the posts' own statuses and shows "N of M finished" with the step it is at (for example "extracting", or "waiting to retry a post at 14:20"); the statuses stay the single source of truth and no second per-post status is kept. A post counts as finished when it is Promoted to event or Not an event (a post flagged as partial, AD-50, is counted separately in the result), or when it is Attempt failed with no automatic retry left. **The job stays open (Waiting) while any of its posts is Queued, Extracting, or Attempt failed with an automatic retry due,** so a retry that succeeds completes the job. It ends **Succeeded** when every post it started is Promoted to event or Not an event, and **Succeeded with limits**, with the reason that some posts were not extracted, when every post is finished but at least one failed for good or went back to Pending. Its bound is `JOB_EXTRACTION_DEADLINE_MINUTES` (default **1560**, 26 hours: the 24-hour retry window of AD-52 plus the first attempt and the last retry); a job still open then ends Succeeded with limits and any retries still due carry on by themselves. **Retry** on the job reselects the posts that were not extracted, which resets their automatic retries. A post's extraction can re-scrape its images once their links have expired (AD-51); that re-scrape belongs to the extraction pipeline and is bounded there. The job takes a running place only while it starts the extraction (claiming and queueing the posts, a matter of seconds); after that it is **Waiting**, shows the posts' progress, and holds no place through the extraction steps and through any automatic retry (FR121). When no place is free at the start the job is Queued, its posts stay Pending but cannot be selected again, and the screen marks them as waiting. Starting an identical selection again re-attaches to its job (FR120). Finishing is announced as FR124 says; the push names the job type and, when every post belongs to one account, its handle, otherwise the number of posts.
*   **Inactive Account Handling:**
    *   A subscribed account is shown as inactive only when it has been scraped successfully and recently (within a configurable period, default 3 days) and still has no post newer than a configurable period (e.g., 30 days). Posts count whether the account published them, co-authored them, or they were found by its scrape. **(Amended 2026-10-16.)**
    *   An account that has never been scraped, is being scraped right now, or has not been scraped successfully within that recent period is not called inactive; its tab shows a neutral state instead (first scrape pending, scrape in progress, or "not checked since <date>").
    *   When shown, the warning displays when the account was last checked and the date of its latest post, and the tab's content offers a button to remove the inactive subscription.
*   **Wizard Integration:**
    *   The manual post selection screen is integrated as a new step in the getting started wizard, appearing after the user adds their subscriptions. **(Amended 2026-11-02, FR127)** Adding a subscription in the wizard starts its first-scrape job (Section 3.18) without making the user wait, and the first posts are extracted automatically (Section 3.7). This step stays for the posts automatic extraction did not take (those still Pending): it shows its empty state when there are none and can be skipped. Completing or skipping the wizard lands on the feed (Section 3.11). **(Amended 2026-12-25, FR166)** **[PLANNED: Epic 16; not yet built]** Users who are not moderators land on Discovery instead. **(Amended 2026-12-25, later decision)** The wizard is now for moderators only (Section 3.7), so no other user reaches it and that exit never applies.
    *   When a user adds a new subscription, it will be marked as `isNewlyAdded`, and the corresponding tab will be automatically activated in the selection screen.
*   **Menu Access:**
    *   Users can also access this feature via an "Extract event from post(s)" item in the user menu. If the user has not yet provided an API key or subscribed to any accounts, they will be guided through the necessary steps of the wizard first. **(Amended 2026-12-25)** This item and the screen behind it are for moderators only (Section 3.7).

**Onboarding & Global UX Patterns**

### 3.11 Getting Started and Onboarding

FestDaily will be accessible as a web application from any browser. Users can sign up for free to immediately begin exploring events. For enhanced features, such as subscribing to social media accounts for event extraction, users have the option to integrate their own Isolated Bring Your Own Key (BYOK) Gemini API key. Users are responsible for the validity and quota management of their BYOK Gemini API keys. We will provide clear, step-by-step guides and direct links to assist users with the setup process, ensuring they can unlock FestDaily's full potential if they choose. **(Amended 2026-12-25)** Following accounts and adding a Gemini key are now for moderators only (Section 3.7); other users sign up to browse and save events.

**(Amended 2026-11-02, FR127; IDEA-009)** The onboarding wizard never waits for a scrape. When a user adds subscriptions, each one starts a job (Section 3.18). When the user completes or skips the last step they land on the feed with the progress of those jobs visible, and the first posts of the newly followed accounts appear there as automatic extraction finishes, without waiting for the daily batch (Section 3.7; it stays within the Gemini daily request budget). A wizard opened from the user menu still returns the user to the page they came from. **(Amended 2026-12-25, FR166)** **[PLANNED: Epic 16; not yet built]** The Feed is for moderators only, so any other user lands on Discovery when the wizard ends; the progress of the jobs stays visible through the Jobs page and its user menu entry (FR123). `[ASSUMPTION: Discovery, not Scout, because a new user has no filter yet]` **(Amended 2026-12-25)** The onboarding wizard is for moderators only, because its steps add a key and follow accounts (Section 3.7), so the Discovery exit for other users described just above never applies. A new user signs in and browses without the wizard.

### 3.12 Global UI & Navigation Patterns

To ensure a high-quality, app-like experience, the following global UI patterns apply across the platform:

*   **Loaders:**
    *   **Blocking:** Critical asynchronous actions (e.g., submitting forms, data extraction, reporting) will use a full-screen semi-transparent overlay with a spinner to prevent user interaction until the process completes. **(Amended 2026-11-02, FR116)** An action that depends on a scraping vendor and can exceed a few seconds is a job (Section 3.18), not a blocking action: it never holds the overlay for the wait and shows the inline job progress instead.
    *   **Non-Blocking:** Initial page data fetching will utilize Skeleton screens that mirror the expected content layout. Fetching subsequent data (e.g., infinite scroll) will use a localized spinner at the bottom of the list.
*   **Infinite Scroll (Autoscroll):** All long lists (e.g., Main Discovery Feed, Favorites, Manual Post Selection, My Calendar) must implement infinite scrolling to seamlessly append data as the user scrolls, rather than requiring traditional pagination clicks. **Exception (2026-11-13):** history lists that page through a cursor with the shared list-pagination controller, such as the Jobs page (FR123) and the moderator lists, page with Previous and Next controls instead (AD-18).
*   **Main Navigation (added 2026-12-25, FR157, FR166):** **[PLANNED: Epic 16; not yet built]** The main navigation holds Discovery, Scout, Favorites and Calendar. Scout takes the place of Feed, which moves to the user menu for moderators.
*   **Coming-Soon Features (added 2026-12-25, FR165):** **[PLANNED: Epic 16; not yet built]** A control for a feature that does not exist yet opens one shared popup that says so and offers a "Tell me when it is ready" switch (Section 3.23).
*   **Time Filter Dropdown (FR140) [BUILT: Epic 11, Story 11.22, 2026-12-01]:** The home, feed, favorites and account pages used to carry a Today / Upcoming / All toggle that resolved "today" from the UTC date (BUG-097); that section is superseded. A dropdown Anytime | Next 7 days | Today (ID Kapan saja | 7 hari ke depan | Hari ini) replaces the toggle. Next 7 days is today to today + 6, excluding schedules that already ended today (as Today does). Dates use the viewer's day, not UTC: `users.timezone` when set, else the browser's IANA time zone, else `Asia/Jakarta`. The `TemporalFilter` enum gains `NEXT_7_DAYS` and keeps `UPCOMING` with its meaning for saved AI filters and the API; an old `?temporal=UPCOMING` link opens as Anytime and the URL is rewritten without a history entry. The AI filter vocabulary is unchanged; the other filter-header changes are out of scope (backlog IDEA-261124-15a). **(Planned change, 2026-12-30, FR171)** On the home, feed, favorites and account pages the dropdown is replaced by time choices in the search panel, and Next 7 days is no longer offered there.
*   **Context-Aware Detail Views:** 
    *   When a user clicks on an item in a list to view its details, the detail view must provide "Next" and "Previous" navigation controls.
    *   This navigation operates within the exact context of the list the user originated from, respecting active search queries, filters, and sort orders.
    *   If a user clicks "Next" and reaches the end of the currently fetched page of data, the system will automatically fetch the next page of results in the background, ensuring uninterrupted navigation.
    *   *Exception:* This context-aware navigation is not required if the detail view is accessed via a direct deep-link URL (i.e., without prior list context).

**Growth & Distribution**

### 3.13 Vote for Social Media Accounts

For users who do not have (or do not wish to provide) a BYOK Gemini API key, FestDaily offers a lightweight way to register demand for a social media account before anyone commits an API key to it. **(Amended 2026-12-25)** Voting is now the way every non-moderator asks for an account, because only moderators follow accounts (Section 3.7).

*   **Casting a Vote:** Any authenticated user can vote for a social media account, whether by selecting an existing entry from the ranked vote list or by entering a new account (platform + handle/URL) that isn't yet in the system. Entering a new account validates it against the scraper adapter registry (Section 3.7) — only platforms FestDaily can actually scrape are votable — and performs a lightweight profile lookup (existence check + public profile metadata, not a post scrape or AI extraction) to populate `SocialMediaAccountProfile.accountId`/`displayName`/`username` (Section 4.5) directly from the platform, so the new record never depends on a placeholder or the entered handle text — the result is the same `SocialMediaAccountProfile` record subscriptions use, fully populated immediately. **(Amended 2026-11-02)** When the lookup outlasts the interactive wait it continues as a job (Section 3.18) instead of failing; what the voter sees in the meantime, and whether the vote then applies by itself, are the open decisions IDEA-261031-nts D1, D3 and D4 (open item OI-2, Section 3.18).
*   **Ranked Vote List:** A single global list ranks voted accounts by vote count. A voter may withdraw their own vote at any time (soft-deleted per `AccountVote.deletedAt`, Section 4.15) — this decrements the account's rank the same way casting a vote increments it.
*   **"Near Me" View:** The vote list can optionally be re-sorted to favor accounts popular among voters near the viewer. This reuses the viewer's own already-saved location preference (Section 4.6) purely as a per-viewer ranking weight at query time — it is never stored against the account and never displayed as a property of the account. To avoid indirectly exposing a single voter's location, any region-level breakdown is bucketed at city/province granularity (never raw coordinates) and suppressed for any region with fewer than 5 distinct voters, falling back to the global rank for that region.
*   **No Category, By Design:** A newly-voted account has no scraped posts yet, so it cannot be assigned an event `type`/`category` (Section 4.1) — those only exist on extracted events. Voted accounts remain uncategorized until a subscription actually scrapes them; FestDaily does not guess or infer a category in the meantime.
*   **Feeding Subscriptions:** When a user sets up a BYOK subscription (Section 3.7), voted accounts appear as ranked autocomplete suggestions — the vote list is a way of telling contributing users what's in demand.
*   **Leaving the Vote List:** Once any contributing user actually subscribes to a voted account (Section 3.7, Tier 1 or Tier 2), it drops out of the vote ranks — it's no longer just a request, it's live. If that subscriber later unsubscribes (a soft-delete, Section 4.9), the account reappears in the vote ranks with its prior vote count intact, not reset to zero.

> **Deferred to implementation:** deduplication of near-identical account submissions (e.g. `@handle` vs. URL vs. casing for the same account), whether new-account submissions need rate-limiting or a moderation gate (Section 3.9 already owns comparable unmoderated-public-write concerns), and whether voters are notified once an account they voted for gets subscribed.

### 3.14 Embeddable Discovery Widget

FestDaily's event discovery can be embedded as a public, unauthenticated iframe widget on third-party sites — a distribution channel that puts FestDaily events wherever a partner site's audience already is, serving the User Acquisition goal (Section 2). It is free and ungated for MVP: a growth channel, not a monetized surface.

*   **Widget as a Persisted Entity:** Unlike a stateless, filters-in-the-URL page, a widget is a saved `Widget` record (Section 4.16) with its own stable `id`, owned by the user who created it. Any registered user, `contributing_user` or `free_user` alike (Section 4.8), can create any number of widgets through an in-app generator, each configured independently with its own filter combination — social media account, event type, category, keyword, and location/coordinates + radius (Sections 3.1, 3.5, 3.7) — display mode (card or calendar, reusing Section 3.7's components as-is), and theme (dark or light, chosen explicitly at generation time, never auto-detected from the host page). The widget's `filters` field now shares the fuller `EventFilterInput` type (Section 4.18) introduced for AI Event Filters (Section 3.15), but the generator UI exposes only the dimensions listed above for MVP — the type's additional fields (date range, day-of-week, venue type, `isFree`) aren't populated by this generator — reserved for future exposure. The widget always renders with a fully transparent background so the embedding site can style around it. Editing a widget's configuration later updates every embed of it automatically — the embedder never has to re-paste anything.
*   **Interaction Scope:** Unlike the full app, clicking an event inside the widget does not open a detail view or navigate away — the only interaction available is adding the event to the viewer's own calendar via one-way `.ics` export (Section 3.3.1, same one-way behavior as the rest of the app). A small "Powered by FestDaily" button is always present and opens the main FestDaily app — not optional branding, but the widget's path back to the product.
*   **Embedding Mechanism:** The generator produces two ways to embed a widget, both ultimately rendering the same public iframe route so the domain-whitelist enforcement below applies identically either way:
    *   **Script + placeholder (recommended):** a small `data-festdaily-widget-id`-tagged `<div>` plus one shared `<script>` tag. The script locates every such `<div>` on the page (supporting multiple different widgets on one page from a single script include), waits for the DOM to be ready, and inserts an iframe into each, wiring up the `postMessage` auto-resize handshake below automatically. This is the primary recommended snippet — shorter to paste, and the only form that gets automatic config updates without re-pasting.
    *   **Raw iframe URL (fallback):** the direct widget iframe URL, for embedding contexts that strip `<script>` tags but allow iframes (some CMS/site-builder content areas).
*   **Dynamic Domain Whitelist, Scoped Per Widget:** Each widget has its own whitelist of permitted embedding domain patterns (`EmbedDomain`, Section 4.17), not a whitelist shared across everything a user creates — one widget can be wide open, another restricted to a single staging subdomain, without either affecting the other. A pattern is either an exact hostname (`app.acmecorp.com`) or an explicit wildcard the registrant typed on purpose (`*.acmecorp.com`); registering the bare domain never implicitly covers its subdomains. Wildcard patterns are validated against a Public Suffix List at registration time and rejected when they'd cover a shared-hosting domain (e.g. `*.vercel.app`, `*.github.io`) — those platforms host unrelated tenants under one domain, so a naive wildcard would whitelist every other tenant's site, not just the registrant's own. `localhost`/local-dev origins are not special-cased — a developer registers `localhost:3000` (port included, since it's part of the origin) as an ordinary pattern like any other. The whitelist is checked per-request (not per-deploy) against the widget route only; it does not relax framing protection anywhere else in the app. A pattern can be deregistered by the widget's owner at any time (soft-deleted per `EmbedDomain.deletedAt`, Section 4.17), immediately revoking that pattern's embedding access for that widget.
*   **Responsive Sizing:** The widget reports its rendered content height to the host page via `postMessage`, so the script (or a manually-wired listener, for the raw-iframe fallback) can auto-size the iframe rather than guessing a fixed height.
*   **MVP Traffic Posture:** No rate limiting is applied to widget traffic for MVP; usage is monitored via PostHog (Section 5, Analytics), and rate limiting/caching is revisited if abuse or cost impact is observed. **(Amended 2026-12-30, FIND-261227-9k2)** Analytics and session replay now run only after the visitor agrees, and the widget asks nothing and records nothing; widget traffic is watched in the server logs.

> **Deferred to implementation:** whether domain *ownership* verification (proving the registrant actually controls a given domain, e.g. via DNS TXT record) is required in addition to the Public Suffix List check above — the PSL check prevents the shared-hosting whitelisting failure mode, but does not by itself confirm the registrant owns the specific domain they typed.

**AI-Powered Filtering**

### 3.15 AI Prompt-Based Custom Event Filter

As a faster alternative to operating FilterHub's manual controls (Section 3.1), a user can describe what they're looking for in a free-text prompt — e.g. "free jazz events in Kota Yogyakarta next week" — and immediately see matching Discovery results, serving the Engagement goal (Section 2) by lowering the effort to reach a precise result. This is an on-demand, single-shot capability: each prompt is extracted and applied independently, with no conversation memory, no follow-up refinement turn, and no chat interface. A recurring digest evaluated against a saved filter is deferred to Post-MVP (Section 8.4).

*   **Access and Funding:** Prompt extraction is a third Gemini-consuming code path alongside event extraction and Default Location inference (both Section 3.7). Like event extraction, it is BYOK-only, drawing on a `contributing_user`'s own saved Gemini API key (Section 3.11). A user with no BYOK key on file — including an unauthenticated Discovery visitor — does not see the AI filter entry point; they use FilterHub's manual controls instead. This intentionally does not extend the narrowly-scoped system-key fallback that exists solely for Default Location inference (Section 3.7). **(Amended 2026-12-25)** Only moderators can add a key (Section 3.7), so while the feature stays BYOK-only it would serve moderators only; the funding rule is to be decided again before the pause is lifted.
*   **Locked Filter Vocabulary:** A prompt can populate any combination of: social media account, event type, category, keyword, date range or day-of-week recurrence, ongoing/upcoming status, admin-area/region text match, venue type, and a "free"/"gratis" exact-text match (`isFree`) — a deliberately narrow exception to the numeric price-threshold filtering deferred to Post-MVP (Section 8.5), not a first step toward it. These map onto the shared `EventFilterInput` shape (Section 4.18) — the same structure FilterHub's manual controls and the Embeddable Widget's filters (Section 3.14) use. `EventFilterInput`'s proximity-radius field (reused unchanged from Section 3.3) is not itself prompt-extracted — a prompt cannot productively set precise coordinates — so it stays populated only via FilterHub's existing manual location control, same as today.
*   **Richer Relative Dates (added 2026-10-15, FR98-FR103):** Beyond a single shifted period, the date grammar also supports rolling spans ("next 7 days", "next 2 weeks", "rest of this month"), multiple weekdays in one recurrence (weekends = Saturday+Sunday, weekdays = Monday-Friday), and the existing ongoing/upcoming status (Section 3.12's `temporalFilter`, now also prompt-extractable). Absolute dates, time of day, and holiday names remain outside the locked vocabulary and still produce a caveat.
*   **Boolean, Nested Expressions (added 2026-10-15, FR98-FR103):** A prompt can combine any locked-vocabulary fields with AND, OR and NOT, grouped up to depth 3 and 12 total nodes (e.g. "jazz or blues in Sleman or Bantul this weekend, not workshops") — a fragment that cannot be expressed this way, or that exceeds the bound, produces a caveat while the rest of the filter still applies; it never discards the whole prompt. `NOT` keeps events that have no value at all for the negated field rather than excluding them (e.g. `NOT venueType=Cafe` still includes events with no venue type recorded). Every filter that predates this upgrade — a flat manual FilterHub selection, a previously-saved AI filter, or an Embeddable Widget's filter — is still a valid, implicit "AND of its fields" expression and returns identical results; nothing is migrated or re-extracted. The Embeddable Widget (Section 3.14) supports the same boolean expressions as Discovery, through the identical shared compiler — there is no second, widget-specific filtering mechanism.
*   **Degrading Gracefully:** A prompt fragment outside the locked vocabulary above — a numeric price threshold, a floor/room-level location detail, a compound date expression that the closed grammar has no single anchor for (e.g. "this weekend"), or off-topic content unrelated to filtering — is never guessed at or silently dropped; it is always surfaced as an explicit caveat in the rendered summary below. This single degrade mechanism was validated against the price, floor, and off-topic cases specifically, and is intended to generalize the same way to any other unsupported fragment.
*   **Venue Type Source:** Venue type is extracted by the existing Gemini AI processing pipeline from the source post itself (Section 3.7), not looked up from the geolocation provider — informal local venue names are not reliably identifiable that way. It is stored on the event's location details (Section 4.3) alongside the new admin-area field, and is included whenever a schedule inherits its account's Default Location (Section 3.7) — a partial inherit would leave venue-type filtering broken specifically for the accounts that rely on that fallback.
*   **Region Matching, a Known Limitation:** Admin-area/region matching (e.g. distinguishing "Kota Yogyakarta" from "Kabupaten Sleman") relies on the existing geolocation provider's administrative-area data (Section 4.3). Because that data is community-sourced (OpenStreetMap), address matching near a city/regency boundary may occasionally be imprecise. This is an accepted v1 limitation, not a blocking defect — true polygon/point-in-polygon geographic filtering was considered and rejected as new infrastructure not justified by current use cases.
*   **Summary Is the Only Transparency Layer:** The resulting filter — whether just-extracted or loaded from a save — is described to the user solely by a deterministic, template-rendered summary sentence built from its current field values and any caveats (never an AI-generated or frozen caption). There is no edit UI for a filter, ever: the only way to change one is to re-prompt. This single mechanism is deliberately the entire trust/transparency layer.
*   **Saving and Reuse:** A user can save a resolved filter from a dedicated "My AI Filters" list page (same pattern as the Favorites and Subscribed Accounts list pages, Sections 3.2 and 3.7). Loading a saved filter into Discovery and then adjusting a FilterHub manual control (Section 3.1) changes only that browsing session's query state — it never mutates the saved filter itself.
*   **FilterHub Entry Point:** The prompt entry point is a small icon-only trigger (no permanent label) that opens the prompt as an overlay, adding no permanent width to FilterHub. While a prompt is being resolved, the overlay uses Section 3.12's existing blocking full-screen-overlay pattern (the same one used for other data-extraction actions), not a lighter-weight spinner. When an AI filter is active, it replaces FilterHub's manual controls with a single collapsed row showing the live summary plus clear/expand actions — the two are never shown stacked together. Expand is offered only when manual controls can represent the filter (a flat filter); a compound OR/NOT filter offers clear only. The search box and the Today/Upcoming toggle stay live beside an active AI filter and narrow it (ANDed). The former toggle is now the time dropdown of Section 3.12 (Story 11.22, built 2026-12-01), which stays live the same way. **Paused (2026-12-24, owner; Story 11.28):** until the follow-up story re-enables it, the trigger shows a "coming soon" message instead of opening the prompt, and the saved-filters page shows the same message while keeping its list. **(2026-12-25, FR165)** This message can move to the shared coming-soon popup of Section 3.23; whether it does is not decided. **(Decided, 2026-12-30, FR173)** It does: the entry is a button in the search panel that opens that popup.

> **Considered and rejected:** a general-purpose, open-dialogue chatbot — this would let a user's own BYOK Gemini API key (Section 3.11) be used as a free chat proxy through the app, an abuse vector the constrained, structured-output-only extraction task above avoids. Also rejected: a dedicated "AI mode" toggle that hides FilterHub entirely — the icon-only trigger above was chosen instead so manual and AI-driven filtering coexist without an app-wide mode switch.

> **Resolved (2026-10-15, FR98-FR103 — supersedes the "deferred to implementation" note this replaces):** the closed date grammar now supports compound-day phrasing — multiple weekdays in one recurrence (weekends, weekdays) and rolling spans ("next 7 days") — exactly the gap this note originally flagged when the grammar was first locked. See "Richer Relative Dates" above.

**Data Governance & Trust**

### 3.16 Scraping & Display Data Minimization

Full rationale and the authoritative rule-by-rule reference lives in `monetization-plans/scraping-extraction-display-rules-2026-09-02.md` (cited here as "the minimization doc"); this section states the resulting product requirements.

*   **Event list (grid/card view):** Renders `Post.imageUrl` (hotlink to the original scraper-source CDN URL) directly — never a re-hosted/durable copy, for any account, by default. Must degrade to a defined placeholder (never a broken-image icon) when the hotlinked URL is expired or fails to load.
*   **Opted-in accounts get a visually distinct, more prominent card** — the image becomes the visual center of interest rather than a small thumbnail. **(Added 2026-09-04; revised 2026-09-30)** The presence of a non-null `durableImageUrl` OR `durableThumbnailUrl` on an event is the frontend's trigger for this prominent treatment (Architecture Spine AD-28 Rule 7) — no separate opt-in flag is exposed to or read by the client. `durableImageUrl` is never populated for a non-opted-in account's post (AD-12 Rule 1) and, when present, is always rendered in preference to `durableThumbnailUrl`. As of 2026-09-30 this is no longer a binary "prominent vs. nothing" incentive: an opted-in account's prominent card shows the sharp, unblurred original (`durableImageUrl`); a non-opted-in account can still get the prominent treatment using a face-blurred thumbnail (`durableThumbnailUrl`, below) whenever one was generated. Opting in remains materially better (sharp vs. blurred) but is no longer the only way to get a prominent card at all. See Story 1.3b for the exact layout.
*   **Face-blurred thumbnails are consent-independent.** **(Added 2026-09-30, Architecture Spine AD-28)** Any face detected in a post's image is blurred in a separate, durably-stored `durableThumbnailUrl` derivative — generated and stored **regardless of the source account's `isImageStorageOptedIn` status**. This is a deliberate, explicit divergence from this section's own default-hotlink/no-persistent-copy-without-opt-in rule above: that rule exists to prevent an unconsented copy of an account's *original* content for copyright/ToS-exposure reasons, while this rule protects an independent concern (an identifiable bystander's privacy) via a blurred derivative. `durableThumbnailUrl` is skipped entirely (never generated or stored) for an event whose schedule(s) end before its source image's own expiry would have made a durable copy relevant in the first place — narrowing the feature's footprint for short-lived events. Detection uses `face-api.js`, chosen to avoid a recurring per-image AWS fee at the accepted cost of lower recall than a managed cloud detector on small/angled/occluded faces — some bystander faces may go unblurred.
*   **Faces are blurred before an image is sent to the AI vendor, unless the post's owner opted in. (FR115, added 2026-10-04, Architecture Spine AD-28 Rule 10)** When the backend setting `BLUR_FACES_BEFORE_AI` is on (the default), every image of a post, including each carousel slide, has detected faces blurred **before** it is sent to the AI vendor for extraction, so an identifiable bystander's face does not leave FestDaily unblurred. The exception is a post whose **owner** (the account that published it, never a co-author) has `isImageStorageOptedIn = true`: its original images are sent unchanged. If the blur cannot be completed for an image, that image is not sent: the post is extracted from its caption text only. Setting `BLUR_FACES_BEFORE_AI` off restores the previous behavior, where the vendor receives the original image. The same detection pass produces the stored blurred thumbnail, so detection runs once per image.
*   **Registration Phones and Contact Scrub (FR133) [Story 12.8 BUILT 2026-12-20: detection, scrub, storage and deletion; the 30-day caption blank is Story 12.8a, BUILT 2026-12-22; the reveal API is Story 12.10 part A, BUILT 2026-12-20, with the tiered budget in part A2; the web actions (contact section, message preview, call page, `/go/` warning step) are part B, BUILT 2026-12-21, in review]:** Today a raw private contact is discarded and never stored (Section 4.1, `hasPrivateContact`), and that stays true for every contact except this one exception (built by Story 12.8): a phone number published by the organizer **for registration** is stored only in its registration option (Section 4.22), only as E.164, never with a person's name; it is hard-deleted at event end + 1 day (the 5-minute job sweep), on a moderator takedown (`restoreEvent(action: DELETE)` only; the `mergeEvents` loser and the cancelled-reports auto soft-delete keep their phone rows until the sweep), on permanent delete, and when a re-extract that read a stored caption no longer finds it (a post with no stored caption leaves its phone options untouched); a number is found and scrubbed also when it is written with a spaced dash (`0812 - 3456 - 7890`, the one padded form: three groups, a padded dash between every group; digits after a sentence break or after ` - 5K` never join a number) or with keycap digits, or glued to a letter, an underscore or a plus (`WA0812...`, `Telp+62812...`), a payment word that is also a name (`Dana`, `Jago`, `Rek`) drops a number only in a payment context, and a payment word that starts the next item after the number does not (a registration number is not lost to a neighbouring `Sponsor:` line); free text the model fills passes a deterministic contact scrub, and `contactInfo` keeps official office landlines but loses every Indonesian mobile number (the registration number and any other the detector dropped), and a link whose URL carries a phone number (`wa.me`, `api.whatsapp.com/send`, or an Indonesian mobile number in its decoded path, query or fragment; every ASCII percent escape is decoded on its own and the text again until it no longer changes (at most 8 passes), so a malformed byte next to valid escapes or a double or triple encoded number does not hide it; a path id of a mobile shape counts as a number) is dropped from `events.links` (this also applies to a link a signed-in user adds through a correction) and link labels are scrubbed, so a new write stores a number only in its registration option (a link stored before this story is not purged); the AI-assisted correction proposal passes the same scrub. **Caption blank (Story 12.8a, BUILT 2026-12-22):** the raw caption (`posts.content`) of a post is set to `null` (never `''`) by a counted step of the 5-minute job sweep once every event linked to the post, live or soft-deleted, is 30 days past its end (the same event-end definition as the phone retention, with a 30-day grace); a post with no linked event, with a linked event that has no schedule row, with a running or paused stepped extraction or not yet extracted, or with an empty caption is left alone, because a blank cannot be undone. A moderator's re-extract of a blanked post is handled like a post whose caption is not stored (the caption is fetched again and held on the job only between the two phases, AD-40 Rule 9). `unprocessed_scraper_payloads` is a separate copy of the caption of an item that failed validation and is still never purged (backlog BUG-261220-zhp, open); curator-account captions are already cleared after extraction. A copy of the number also rides the `DataIngestionQueue` message (dead-letter retention 1 day).** The number is shown only when the user acts (Story 12.10: the read shows a masked number only, the reveal and `/go/` hand the number out only after one slot of the per-IP budget, and the web shows it in an element excluded from analytics capture and session replay). Every other private contact is still discarded.
*   **Online-Only Locations Are Not Geocoded (FR138) [Story 11.9 BUILT; clearing existing pins, Story 11.16, still PLANNED]:** Built in Story 11.9: an online-only location gets no coordinates and no map pin, never falls back to the account's default location, and is marked with the resolution `online` (the event detail shows it as plain text with no map link); a hybrid text is still geocoded. A location whose own keywords are all online words is treated as online-only too (owner decision 2026-11-29). Planned (Story 11.16): the existing wrong pins of active online-only schedules are cleared once; past schedules stay as they are.
*   **Event detail page:** Uses an embedded Instagram post (oEmbed-style), not a raw hotlinked image URL. This is a copyright/retention-footprint improvement, not by itself a personal-data-exposure fix — an embed showing an identifiable individual is still subject to the same display-lifecycle bound as a hotlinked image would be. Requires a defined fallback ("content no longer available" for non-opted-in accounts; `durableImageUrl` is acceptable for opted-in accounts) if the source post becomes unavailable.
*   **`SocialMediaAccountProfile.profileImageUrl` is never stored or displayed on any surface, including via embed, regardless of the account's image-storage opt-in status** (Section 4.5) — this is a stricter, independent rule from the post/poster-image handling above.
*   **Default Location Applies Only to Confirmed Organizer Accounts (owner decision 2026-12-23):** An account's "Default Location" (Section 3.7) is inferred and used only for an account classified as organizer/venue/event with status `CONFIRMED`, the same predicate as the inheritance rule (FR139). A curator/local-guide, personal, unclassified or awaiting-approval account gets no AI inference (no Gemini call, no geocode, no value and no change request), and a default already stored on such an account is not used: not as the proximity point or 300 km plausibility filter of a geocoding lookup (for a post with a verified publisher, the publisher decides, as for inheritance), and not as a timezone tier. Stored data is not edited and the user and moderator edits that set a default are unchanged; clearing existing curator defaults is a separate owner-run production step. Profile name backfill is unaffected and runs for every account.
*   **Account-type filtering:** **(Amended 2026-10-15; Stories 3.4n, 3.4o)** Each subscribed account is classified as an organizer/venue/event, a curator/local-guide, or a personal account. An account is scraped only if it has never been classified (legacy), or its classification is confirmed as organizer/venue/event or curator/local-guide. Personal accounts, and any account whose classification is still awaiting moderator approval, are never scraped. The same rule applies to the daily batch scrape, the on-demand "scrape this account" action and the scrape started when a user first subscribes. Posts from a curator/local-guide account are scraped only to extract events (which are stubs, Section 3.7): their images are not durably stored unless the account is opted in (Section 4.5), and a post's caption is never displayed and is cleared once extraction finishes. When an on-demand scrape is refused because of the account type, the user is told so rather than shown a generic failure. **(Amended 2026-11-02)** The same rule applies to every job that scrapes an account or a post (Section 3.18), including the re-extract image refresh (Section 3.9.3).

### 3.17 Self-Service Account Claim & Ownership Verification (Epic 8, added 2026-09-11)

Today, `SocialMediaAccountProfile.isImageStorageOptedIn` (Section 4.5) can only be set by a moderator (Section 3.16) — there is no way for the person who actually runs a subscribed social media account to prove that and manage their own account's settings themselves. `epics.md`'s "Epic 8: Account Claim & Image-Storage Self-Service Opt-In" existed only as a placeholder pending this pass (backlog `IDEA-006`); this section is that pass, resolving the flow the placeholder deferred.

*   **Claim Entry Point:** An authenticated user starts a claim from that account's Public Account Page (Section 3.7) via a "Claim this account" action. A user may have multiple pending claims open across different accounts, but at most one `AccountClaim` (Section 4.20) per `accountId` may be `VERIFIED` at a time.
*   **Verification Mechanism — Bio-Code Challenge:** FestDaily has no official API partnership with any social platform — it scrapes via platform-specific adapters, through a proxy/mirror site where a platform blocks direct scraping (Section 3.7) — so OAuth-based verification isn't available for MVP, and a DM-based challenge would depend on the claimant monitoring an inbox the system has no access to. Verification instead reuses the existing scraper-adapter infrastructure: the system issues a unique `verificationCode` (`AccountClaim.verificationCode`, Section 4.20) and asks the user to add it to the account's public bio/description on the platform. The user then triggers a check, which re-scrapes the account's public profile — the same lightweight profile-lookup mechanism Section 3.13's new-account voting already uses, not a full post scrape — and looks for the code. A match sets the claim to `VERIFIED`; the user may then remove the code from their bio.
*   **Verification Window & Abandoned Claims:** A `PENDING_VERIFICATION` claim's code expires after `CLAIM_VERIFICATION_WINDOW_HOURS` (default 24, environment-variable configurable — see Section 3.7's threshold Note). An abandoned claim — one whose code is never confirmed within the window — simply moves to `EXPIRED`; the account reverts to unclaimed state and the user may request a fresh code at any time. No moderator involvement is needed for an expiry; it is not a dispute, just a claim nobody finished.
*   **What a Claim Grants:** A `VERIFIED` claim's owner (`SocialMediaAccountProfile.claimedByUserId`, Section 4.5) gains the ability to set `isImageStorageOptedIn` themselves, recorded with `imageStorageOptInSource: 'ACCOUNT_OWNER'` — the exact field/value this flow was always designed to populate (Section 4.5) — closing the gap left by Section 3.16, where only a moderator can do this today. A claim grants no *new* capability over `defaultLocation`, since any subscriber — claimed-owner or not — can already edit it (Section 3.7); claiming doesn't change that. A claim also does **not** exempt the owner's own subscription to their claimed account from the Section 6 subscription cap — see Section 6 for why, and for how the cap's separate moderator exemption relates to this claim mechanism.
*   **Contested Claims:** If a second user disputes an already-`VERIFIED` claim — by attempting their own claim against an already-claimed account, or by raising a dispute through Moderator Tools — it surfaces on the Moderator Pending-Item Badge (Section 3.9.3) alongside Default Location changes and reports. A moderator may `REVOKE` the standing claim (clearing `claimedByUserId` and reverting `isImageStorageOptedIn`/`imageStorageOptInSource` to whatever a moderator had last set, if anything) and, if the disputing user's own claim subsequently verifies, that becomes the account's new `VERIFIED` claim. There is no automated arbitration — a contested claim always requires a moderator decision, the same posture already established for the "Dangerous" report reason (Section 3.9.2).
*   **Not in Scope for MVP:** Multiple simultaneous verified owners on one account (e.g. co-organizers) and any claim-granted capability beyond the image-storage opt-in above are deferred — see `epics.md` Epic 8 for the originating scope note.

> **Deferred to implementation:** whether a claimed account's verified status is surfaced as a visible badge on the Public Account Page (Section 3.7) — plausible, but this pass resolves the ownership/verification/grant mechanics, not the resulting UI treatment.

### 3.18 Background Vendor Jobs and the Jobs Page (Epic 10, added 2026-11-02)

Some actions need a scraping vendor (Apify or Bright Data) and can take longer than a web request is allowed to run: the API's hard limit is 28 seconds, while one vendor call takes from about 10 seconds to, on a bad day, many hours. Run inside the request, such an action freezes the screen, fails with a generic error, or is killed half-way (the 2026-10-19 classification incident and the 2026-10-31 re-extract incident, whose preview said only "0 of 1 images"). This section makes every such action a **job**: the request returns at once with a job, a background worker finishes it, and the user follows it on one page. The evidence, the vendor measurements and the design decisions taken with the product owner are in `background-vendor-jobs-design-notes-2026-11-02.md`; the architecture decision that implements this is written in Epic 10, Story 10.1a.

*   **Job Types:** The engine starts with the two that motivated it, and the same epic carries the rest so they are tracked in one place: the **re-extract image refresh** (Section 3.9.3, FR125); **subscribe**, with its profile lookup, account-type classification and first scrape (Section 3.7, FR126); a **profile lookup that outlasts the interactive wait** (Section 3.13, open item OI-2); **AI-assisted correction** and **extract from a post URL** (Section 3.9.1, FR128); **refresh now** for a subscribed account (Section 3.7, FR128); **moderator administrative operations** (Section 3.9.3, FR128); and **extracting posts the user selected by hand** (Section 3.10, FR129). A new job type is added by registering it with the engine, never through a second private mechanism. Every job that scrapes an account or a post applies the account-type rule of Section 3.16.
*   **One Job Rule (FR116):** A vendor-backed action that can exceed a few seconds runs as a job. Starting it returns the job's identifier in under one second; no blocking full-screen loader holds the screen for the wait (Section 3.12); the user may leave the page and come back to the same job; and the outcome stays available from the job after the user has left.
*   **Who Started a Job (FR130; added 2026-11-11):** Every job is either a **user job**, started by a person from the app, or a **system job**, started by the platform. A user job has an owner; a system job has none. The rules for places and queueing (FR121), reuse (FR120), "job finished" notifications (FR124) and the ordinary user's Jobs page (FR123) apply to user jobs only: a system job does not use or wait for a user's places, tells no user when it ends, is not listed to an ordinary user (a moderator sees it behind a filter), and uses the system's vendor credential (open item OI-3). The record carries the distinction from the start; no system job type exists yet. The platform's daily scrape, automatic extraction of new posts and automatic retries stay outside the engine, and moving any of them in is a separate decision.
*   **Lifecycle, Bounded Time and Reasons (FR117):** A job is **Queued** (accepted, waiting for a free place), **Running** (doing work of its own) or **Waiting** (started, now waiting for something that happens later or elsewhere: a retry scheduled for a later time, a vendor run still in progress, posts still being worked by the extraction queue), and ends in exactly one of: **Succeeded**; **Succeeded with limits** (it finished with what it had, for example a re-extract that continued on the stored images; it always carries a reason); **Failed**; or **Expired** (it ran past its bound). Every job reaches an ending within a bounded time: none stays Running or Waiting forever and none is dropped silently. Every ending other than Succeeded carries a reason in plain words, for example the account was not found, the account is private, no provider could be reached, a provider's quota is used up, the account type is not scraped, the post is no longer available, or it timed out. While a job runs it shows which step it is at.
*   **Provider Chain and Fail-over (FR118):** A job reaches a vendor through an ordered chain of providers for the platform (Apify and Bright Data today). The order is configurable; the default for scraping a post is Bright Data first, then Apify (decided 2026-11-11, OI-1: profile lookup already prefers Apify, so post scraping prefers Bright Data to spare Apify's free plan; the cost is that Bright Data's images are 640 px, below the low-resolution line, so a post scraped there may need a later full-size pass). When a provider throws, returns nothing, runs out of time or is over its quota, the job moves to the next provider. Every provider the job considered is recorded with its outcome, the time it was given and the time it used, so it is clear which ran and why the job switched. A provider whose monthly cap is known to be used up is skipped for the rest of the usage cycle without a refused call (IDEA-101). Which credential a call uses may depend on the job type; whose credential that is, is open item OI-3.
*   **Late Results Are Used (FR119):** A vendor result that arrives after the job's deadline is still collected and processed: the job is marked "completed after deadline", and for an image refresh the fresh links are saved. A vendor run that the vendor still reports as running is waited for, up to a configured bound, before the job falls back to a paid provider or expires with a reason (IDEA-102). A result delivered twice is processed once.
*   **Starting the Same Work Twice (FR120):** Starting work that the same user already has running or waiting in the queue (FR121) re-attaches to that job instead of starting a second one. The same input started by different users shares one vendor call and each user's job completes from it, for a job type whose result is public (each type declares it; the default is no sharing); only that public result is shared, never anything private to the first user.
*   **Admission Control and Waiting (FR121; amended 2026-11-11):** A user may have at most `MAX_CONCURRENT_JOBS_PER_USER` jobs **running** (default **3**, environment-variable configurable). **Only a Running job holds a place.** A job that is Queued (waiting for a free place) or Waiting (FR117) holds none, so a retry scheduled for later, a vendor run still in progress (FR119) or posts still being worked by the extraction queue (FR129) never keep a user from starting other jobs. Every job type counts while it runs, because every one of them can reach a scraping vendor: subscribe, profile lookup, refresh now, the re-extract image refresh, extract from a post URL, a correction that rescrapes, and extracting posts the user selected by hand. A job started over the limit is **not refused**: it is accepted and shown as Queued with its position, and it starts by itself, oldest first, as soon as one of the user's running jobs ends or goes to Waiting. When a Waiting job's time comes and its next step needs the engine's worker, it takes the next free place, queueing like a new start; a job that waits only for a result delivered to it (an extraction finishing, a late vendor result) ends or continues when the result arrives and needs no place. Waiting to start is bounded: a job queued longer than `JOB_QUEUE_MAX_WAIT_MINUTES` (default **30**, counted from when it began to wait for a place) ends as Expired with the reason that it waited too long to start, and at most `MAX_QUEUED_JOBS_PER_USER` (default **10**) may wait at once; a start beyond that is refused, says why and points to the Jobs page. System jobs (FR130) use and wait for none of these places. The limits are enforced on the server, per user account and atomically, so opening other tabs, browsers or devices, or sending requests in parallel, cannot exceed them.
*   **Reserved Subscription Slots (FR122; closes IDEA-008's cap wording):** A subscribe job reserves a slot against the subscription cap (Section 6) in the same step as the cap check, when the job is accepted and even while it waits in the queue (FR121), so a user cannot exceed the cap while jobs are running or waiting. Two simultaneous subscribes by a user holding 4 accounts give exactly one success. The check and the reservation belong to the user account, not to a tab, browser, device or session. The slot is released when the job fails, expires or is cancelled. Section 6 holds the cap wording.
*   **The Jobs Page and Inline Progress (FR123):** A "Jobs" page, reachable from the user menu and usable on a phone, lists the signed-in user's jobs, newest first, paged with Previous and Next controls (the shared list-pagination rule, AD-18; **amended 2026-11-13**, owner-confirmed choice of the Epic 10 UX design: a history list is paged, not scrolled forever). Running jobs sit in an "In progress" section above the paged "Finished" section. Each row shows the type, the status, when the job started and how long it has run or took. A job's detail shows the step it is at, what it produced (a link to the account or to the preview), the reason when it ended with limits, failed or expired, and a **Retry** button where retrying makes sense. Retry starts a new job for the same input and is subject to the reuse (FR120), admission (FR121), cooldown (Section 3.9.3) and slot (FR122) rules. Where an action was started, an inline progress view shows the same steps. **(Amended 2026-11-11)** It can be **minimized** to a small indicator at the place the action was started, and **re-opened** at the job's last progress, either there or from the Jobs page, also after the user navigated away, reloaded the page or opened it on another device. This holds for every job type, the moderator's re-extract included. Minimizing or closing the view never stops the job. Starting the same action again re-attaches to the job (FR120). A moderator additionally sees every user's jobs, and the system jobs (FR130), behind a filter. Vendor names, per-provider attempts and raw vendor errors appear only to a moderator, never in an ordinary user's copy. Finished jobs stay listed for `JOBS_HISTORY_RETENTION_DAYS` (default **30**). All copy exists in English and Indonesian, and status changes are announced to assistive technology. The flow, states and copy are designed through bmad-ux before the build.
*   **Telling the User a Job Has Finished (FR124; closes IDEA-261102-scl):**
    *   **Who is told (a system job has no owner and tells no user, FR130):** the job's owner, when the job ends in any way, including a late result ("completed after deadline"), and the owner was not watching: they left the page, or the job outlasted the inline wait. A user watching the inline progress is not also pushed.
    *   **Channels:** in-app always: the Jobs entry in the user menu shows how many jobs ended since the user last opened the Jobs page. Push in addition, through the existing push channel and the existing per-user push setting (`pushNotificationsEnabled`, default on). There is no new consent screen; a user who turned push off, or has no registered device, is told in-app only. No email is sent to users when a job ends.
    *   **Throttling:** one push per job. When several jobs end within `JOB_NOTIFY_WINDOW_MINUTES` (default **10**), they are merged into one push that links to the Jobs page.
    *   **Content:** the push names the job type and the account handle, and never a vendor, a caption or any post content. It links to the job.
    *   **Moderators:** a moderator who owns a job is also told by one templated, throttled mail through the shared moderator notification helper (Epic 0.i1), addressed to that moderator alone through its single-recipient mode. The mail follows the same grouping as the push and links to the Jobs page.
    *   **As built (Story 10.13, notify when a job finishes; added 2026-11-14, no change of behaviour):** "not watching" means the app did not tell the server it saw the job end: a visible tab that sees a job end says so, and a hidden tab, a closed app or an offline phone never does, so the owner is then pushed. The notice is decided by one step at the end of the five-minute job sweep that reads the job rows (never by the places where a job ends), after a grace of `JOB_NOTIFY_GRACE_SECONDS` (default 45) so a watching owner is not pushed, and an ending older than `JOB_NOTIFY_MAX_AGE_MINUTES` (default 60) is not announced (so the first run after a deploy or an outage stays quiet). A lone ending is sent on its own; further endings inside `JOB_NOTIFY_WINDOW_MINUTES` of the last notice wait and go out as one merged notice that links to the Jobs page, so a job that ends a minute after a notice can wait up to the window (the in-app count shows it at once). A job that a late result brings back after it was announced as expired is announced again once. The owner cancelling their own job is not announced. The push text is in English and Indonesian in one message, because the server stores no user language. The in-app count is kept on the server and clears on every device when the Jobs page is opened.
*   **Open Items (explicit, not decided here):**
    *   **OI-1, default provider order and the Apify plan (FIND-103): DECIDED 2026-11-11.** The default for scraping a post is `brightdata,apify` (owner decision: the profile chain already prefers Apify, so the post chain prefers Bright Data to keep Apify's $5 free plan, whose cycle resets on the 23rd, for profile lookups). Consequence accepted: Bright Data's images are 640 px, below the low-resolution line in Section 3.9.3, so the existing low-resolution rescrape rule still applies to them. The order stays configurable (`POST_SCRAPER_PROVIDER_ORDER`).
    *   **OI-2, the lookup fallback flow for a vote (IDEA-261031-nts D1, D3, D4):** D1 whether lookup requests are kept durably, D3 the budget of the interactive attempt, D4 whether a vote applies by itself when the lookup resolves. D2's channel is answered by FR124. *Owner: product owner, through bmad-ux. Revisit: before Stories 10.4 and 10.7.*
    *   **OI-3, whose vendor credential a job uses (CC-032 cost model; Story 3-4b contributed vendor keys, legally gated):** the standing constraint from Story 3-4b is that a contributed Apify token is never used for a moderator-initiated run. The engine lets the credential depend on the job type, so either outcome plugs in without changing the chain. *Owner: product owner (legal gate). Revisit: when CC-032 is decided.*
    *   **OI-4, whether correction jobs (today `manual_extraction_jobs`) move onto the engine's own table:** the user sees the same result either way, because correction jobs appear on the Jobs page. *Owner: architect. Decided in Story 10.9.*

### 3.19 Event Registration and Call to Action (Epic 12, added 2026-11-27) [Epic 12: storage of registration links and phones BUILT (Stories 12.1 to 12.8); the visitor UI is PLANNED]

> **Partly built.** Registration options (links, Stories 12.1 and 12.1b; phones, Story 12.8) are stored, read (Story 12.3) and deleted as written below, but the visitor UI does not exist yet: the event detail has no registration bar, and the event links of Story 0.37 are rendered as plain links to their full URL. Source: backlog CC-261124-vjh, Sprint Change Proposal `sprint-change-proposal-2026-11-24-registration-extraction.md` (approved 2026-11-27), owner asks 1-8 and decisions D1-D12 of `event-registration-cta-handoff-2026-11-20.md` (D5, D6 and D7 as amended there).

*   **Registration Options (FR131; Stories 12.1, 12.3, 12.5, 12.6):** How to register is stored apart from schedules, as registration options of the event (Section 4.22): links, phones and QR-decoded links. **Storage of links is built (Story 12.1, 2026-12-02);** the public read is built too (Story 12.3, 2026-12-02: `Query.registrationOptions`, safe descriptors only); the moderator's re-extract preview lists the options of each previewed event (Story 12.1a: type, safe label, destination host, masked phone, low-confidence mark; never a URL or a number); phones are stored and deleted by Story 12.8 (built 2026-12-20); the visitor reveal and the WhatsApp and phone actions are Story 12.10 (built 2026-12-21: the "Contact the organizer" section, the message preview, the call page and the `/go/` warning step); the register call to action in the bar (Story 12.5a) and QR are still planned. Events that were live before Story 12.1 get their link options from a one-time backfill script (Story 12.1b, built 2026-12-16; the production run is an operator step that comes before the Register button ships). A moderator or user correction that sets the event's links only removes link options whose URL is gone; it never adds one, because a correction needs only a signed-in user (owner answer, 2026-12-02). A stub repeat (additive enrich) adds no option either. A registration **window** stays a schedule with `stage = registration` (Section 3.7). An option read from an image carries a low-confidence mark set by code, and the moderator opens the original post to check it. A phone attaches to an event only when the post yields exactly one event (D4, Story 12.8); on a post with several events no phone is stored and the number is still removed from free text, and no option names its own event. The read also returns a `destinationKind` per option (Story 12.3a part A, built 2026-12-20: shortener, link hub or direct); the caution mark that uses it is built as a component with EN and ID text (Story 12.3a part B, 2026-12-20) and is shown by Stories 12.5a and 12.6 when they build their readers.
*   **Action Bar and Side Card (FR131; Stories 12.5, 12.6):** Below the `lg` breakpoint the event detail shows a bottom action bar; at `lg` and up a sticky side card; in the `@modal` route a sticky modal footer (D11). The bar carries one primary call to action, up to three icon actions and a kebab menu, chosen by a state table where the first match wins (handoff section 4). Several options open a sheet. The call-to-action label depends on the event type, with the fallback "Register" (D8). Share is in the bar; the detail header loses its heart, calendar and share icons to the bar (D10). A trust line shows the destination host next to each action. **Built (Story 12.5, 2026-12-06):** the bar (in place of the tab bar below `lg`, through the app shell's bottom-bar slot), the 352 px side card, the modal footer, Directions and Add to calendar as the primary action, Share (native sheet, else copy link), the header move, and an ended-event treatment (no bar, a notice, a favorite and share row, the card's ended state). **Still planned:** the Register call to action and the rule that ranks several options (Story 12.5a), the options sheet (12.6), "Join online", "Follow organizer".
*   **Tiers and Prices Beside the Buttons (FR137; Story 12.6, which absorbed 12.7; amended 2026-12-11):** Buttons carry no price. The event's tiers and its "from" price (Section 4.23) are shown beside the buttons; a tier with no price is shown as its label only; an event without tiers shows its `ticketPrice` as today; a low-confidence tier carries the mark. Tiers for vendors or sponsors (audience `VENDOR` or `SPONSOR`) are shown only on the event detail page, with an audience label, never beside the primary call to action, never in the highlight and never in the "from" price.
*   **WhatsApp and Phone (FR133; Stories 12.8, 12.10) [Story 12.10 part A, the API, BUILT 2026-12-20: `Mutation.revealRegistrationContact`, the per-IP budget (per-IP, shared with `/go/`; four tiers by default, 10 per 5 minutes, 30 per hour, 120 per 12 hours and 200 per day, from Story 12.10 part A2), `RATE_LIMITED` with a nullable `retryAfterSeconds`, the server-composed WhatsApp message and its `whatsAppMessage` preview field; part B, the web half, BUILT 2026-12-21 (Story 12.10 part B): the section "Contact the organizer" on the event page, the message preview before WhatsApp opens, a static "try again in N seconds, minutes or hours" notice, one analytics event `registration_contact_revealed` with `{ optionType }` only, and `ph-no-capture` plus an explicit `session_recording.blockClass`; a real replay and a real device check are NOT done]:** A WhatsApp action and a phone action, with a message preview before WhatsApp opens. The number is never in the page: it is returned only when the user acts, with a per-IP rate limit; `tel:` only on touch devices, "Copy number" on desktop (the primary pointer decides: `(pointer: coarse)`). The number is held only in the tile's own state until "Hide number", leaving the event or unmount; it is never in the URL, a log, a cache, storage or analytics.
*   **First-Party Link Endpoint (FR132; Stories 12.4, 12.z):** A destination that comes from organizer or scraped data is never put in the page. The page links to a first-party endpoint (`/go/{opaqueId}`) that checks the destination and redirects; the endpoint accepts only an opaque id, never a URL. The same endpoint serves the event's other organizer links (ticketing, RSVP, link-in-bio: Story 0.37), so every link and call to action of the event detail that comes from organizer or scraped data goes through it, on every event, past ones included (owner, 2026-11-26). The public event read stops returning the full URL of these links; the correction dialog and the moderator re-extract preview read it through a gated query. First-party navigation (calendar, share, map link) is not affected. **[Part A built 2026-12-03, Story 12.4: the API side only (`Query.resolveOutboundLink`, the blocklist and kill-switch table and its moderator operations, the keyed event-link ids, the gated full-URL read). The `/go/` route, the unavailable page and the link list stay PLANNED (parts B and C). Owner decisions of 2026-12-02: a stored `http` link is upgraded to `https` and never redirected as `http`; a destination that carries a phone number is unavailable until Story 12.10.]** **[Story 12.10 part B built 2026-12-21 (web): `/go/{id}` also answers `RATE_LIMITED` with HTTP 429, a calm first-party page with an accurate countdown from the API's `retryAfterSeconds` and a `Retry-After` header (no countdown and no header when the API gives none); a `tel:` answer is shown as a first-party "Call the organizer" page served in place at the `/go/` address (no redirect, no second budget slot); an `https:` link to a site that is not on the allow list gets a first-party warning page in the new tab (the visitor chooses to continue or go back; the address is never in the page URL; the allow list is the owner's seven ticketing hosts, owner answer 14); the message language is the closed `?lang=en|id`; a source scan fails when an event-detail component puts a destination in `href`, `window.open` or `location` other than a `/go/` link.]** **[Part B built 2026-12-04, Story 12.4: the event page links every organizer link as `/go/{id}` (label, or the host when there is no label, plus the host and "opens in a new tab"; the destination URL is no longer in the page), the `/go/[id]` route handler answers 302 or the first-party "link no longer available" page (404 when the link is unavailable, 503 when the check could not be made), `/go/` is disallowed in `robots.txt`, and the correction dialog reads the stored links through the gated query. Part C is built (API only, 2026-12-04): the public `Event.links` read returns descriptors (id, label, host) and `EventLinkDescriptor.url` is nullable and always `null`; a destination reaches a client only through `resolveOutboundLink` and, for a signed-in user, `eventLinksForCorrection`. Removing the field from the schema is a later, optional API-only change.]**
*   **QR-Decoded Links (FR134; Story 12.2, last) [BUILT behind a switch, 2026-12-30: off by default; not built: the `sharedLink` dedup feed and a model-read label (the label is only reused from a model-read link, else null); the memory gate below is not claimed by the build]:** A QR code on the post can become a registration option only from a **decoded** payload; a payment payload is never a Register button; the destination host is always shown. QR decoding ships last in Epic 12, behind a memory gate (the cause of the AI-processor out-of-memory seen since 2026-11-20 understood; replay peak memory with decoding at most 10% above the same replay without it and below 80% of the configured memory). The rest of this section does not wait for it.
*   **Slicing (D3):** slice 1 = registration links, the bar, the sheet and the `/go/` endpoint; slice 2 = phones, WhatsApp and the retention sweep; slice 3 = prices beside the buttons; QR last. "Remind me" before a deadline is its own later epic (D9, backlog IDEA-261124-nta).

### 3.20 Event Groups (added 2026-12-11; FR143 to FR146) [PLANNED: Epic 13, Event Groups; not yet built]

> **Planned, not yet built.** Nothing in this section exists in the code today. Source: owner decisions of 2026-12-10, 2026-12-11 and 2026-12-12 (the third kind, activity), `event-groups-plan-2026-12-10.md` and `epic-11-12-pr-alignment-2026-12-10.md` (section 3a), with the registration-extraction POC findings 12.16. It carries over the Event Groups section of the unmerged PR 87 (there numbered FR132 to FR135, here FR143 to FR146), changed as those decisions say. The detection design is settled; the normalisation function, the thresholds and the windows were measured on 2026-12-28 (AD-63), and the epic number and stories are set by correct-course.

An event group links *different* events that belong together; it is not a merge (Section 3.7, Cross-Post Event Matching), not a schedule, and not the tier merge (Section 3.7), which makes one event out of a post's variants. A *programme* here is a kind of group; it is not the `program-lineup` grouping of one post's items (Section 3.7, rule 3), which stays one event.

*   **Kinds:** a **series** is the same activity at different places, or at one place on different dates (one activity at several branches; a weekly run at three venues). A **programme** is different activities under one named umbrella on the same date and place, each with its own audience; each event of a programme is promoted on its own. **(Amended 2026-12-12: a third kind.)** An **activity** group gathers the side activities of a bigger event (a race-pack collection, a technical meeting, an awarding, a side contest or workshop inside a festival) around that main event; it has its own group page and is not a series. (The first round of 2026-12-11 recorded this as a "part of" link only; the owner reversed that.) A race-pack collection that Cross-Post Event Matching merges into its main event (Section 3.7) is no longer a separate event and joins no group. The main event is the activity group's anchor (`EventGroup.anchorEventId`), not a member through `EventInfo.groupId`, so it can still belong to a series or a programme.
*   **Created Automatically, Never a Gate (FR143):** The system creates groups from the events themselves, with no extra model call, and every group applies immediately; nothing in ingestion, matching or display waits for a moderator. Detection uses the core event name and activity type that the post-extraction call already returns (`EventInfo.coreEventName`, `EventInfo.activityType`, Section 3.8), compared in code:
    *   **Normalised core name:** lower case, without accents, punctuation, the year, episode and edition numbers; a Roman numeral and a number word (one to ten) equal their digit. The venue name stays (owner 2026-12-27).
    *   **"Part of" link:** every word of the shorter normalised core name (at least two words) is in the longer one. A link only shows "part of …"; it never hides an event, with one exception: the hiding of logistics activities below (Activity Groups Hide Logistics in Discovery).
    *   **Kind of a link:** an activity type other than NONE on either event puts the event with that activity type into the **activity** group of the other (main) event; anything else is a series, or a programme by the title form below.
    *   **Titles "Umbrella – Activity":** titles of one account in this form, on the same date and place, make a programme, and this is the only automatic rule for one (amended 2026-12-28, owner): two events of the same date and place whose names merely differ are possible duplicates, and events that only come from one post stay separate. A programme without this form is created by a moderator (`[ASSUMPTION]` the create action is reserved in the architecture, not built).
    *   **Parallel branches:** one activity at several places in one post is one event per place (Section 3.7, rule 1; the main extraction already returns this for new posts) with the same core name, linked as a series.
    *   Moderators can review groups afterwards (Section 3.9.3). The less certain detectors and the nightly list of new cross-account groups go to a group review queue of the moderator skills, not to mail (owner 2026-12-27).
*   **Series Roll, Programmes Are Time-Bound:** a new occurrence joins an open series when its first date falls within a gap of the series' latest date: 120 days within one account, 30 days across accounts (kept after measurement 2026-12-28; the stored data were too short to test 120 days). Otherwise it opens a new series (a new season) and past occurrences stay as the archive. A programme is identified by its name and date window; next year's edition is a new programme.
*   **Across Accounts:** branch events posted by each place's own account can join one series when the core names match (name similarity of at least 0.80, or at least 0.75 with the same organizer; measured 2026-12-28), the places differ and the dates overlap or fall within the gap. A link across accounts shows "part of …" and never collapses events.
*   **Same Country Only:** events whose place countries are both settled and differ are never grouped, and an event whose place country is unsettled joins no group. A missed group is the status quo, while a wrong join hides an event, so a missed group is the accepted cost. This principle holds for every link except the narrow hiding of logistics activities (Activity Groups Hide Logistics in Discovery, below).
*   **Who Can Join (`[ASSUMPTION]`):** a stub from a roundup or curator post (Section 3.7) neither creates nor joins a series until it is promoted by an organizer-authored post. One exception (owner 2026-12-28): the events a split makes from one event are one series from the start.
*   **A Duplicate Is Not a Group Member:** duplicates are merged by Cross-Post Event Matching (Section 3.7), not grouped. Same-post sibling events and series members are not merged as duplicates.
*   **Discovery Shows a Series or a Programme Once (FR144; amended 2026-12-27 and 2026-12-28, owner):** in the default Discovery list a series appears as one card. It stands for the **nearest upcoming** occurrence among those matching the current filters, whatever order the list uses, and no longer waits for a ranked list. The card shows at most three occurrences (the nearest date, the nearest location and the best balance of both) and, on its image, the number of locations, or of dates when they are at one place (UX: "Planned: Epic 13 series card"). It collapses **only** occurrences whose normalised core name is exactly the same and whose link kind is series; looser links show on their own with a "part of …" label. A programme also appears as one card (amended 2026-12-28), with its name and the number of its events; an activity group is not collapsed, but some of its logistics members are hidden by the next rule (amended 2026-12-12); every other event competes on its own relevance and carries a "part of …" label. A group appears when at least one member matches the current filters. Only the Discovery list collapses; the calendar, favorites, the subscribed feed, account pages and the Archive list every event. **(Amended 2026-12-30, owner)** Every result count of the Discovery list is the number of cards, so a collapsed series or programme counts once.
*   **Activity Groups Hide Logistics in Discovery (FR144; added 2026-12-12, owner decision):** an explicit **exception** to "a link never hides an event" and "a missed group is the accepted cost"; every other link keeps that principle. A logistics side event is hidden behind its main event:
    *   **Types that can be hidden:** only activity types `RACE_PACK_COLLECTION`, `TECHNICAL_MEETING`, `AWARDING`, `REGISTRATION` (for example a "registration closing" event) and `ANNOUNCEMENT`. `SIDE_ACTIVITY` and `OTHER` are **never** hidden: they stay visible with the "part of …" label, because side contests and workshops are things people search for, and the `SIDE_ACTIVITY` label moved between prompt versions in a replay.
    *   **Conditions (all required):** the anchor (main) event exists and is active (not past, not hidden, not merged, not deleted); it is posted by the **same** account; and the activity's dates fall between 28 days before the anchor's first day and its last day (measured 2026-12-28). A link across accounts only labels. With no active anchor the event shows normally (fail open), so an event can appear first and disappear once its anchor arrives, because posts arrive in either order.
    *   **Where:** hidden only in the Discovery list and search, and in Scout, whose visibility rules are those of event search (Section 3.23; confirmed by the owner 2026-12-27). The calendar, favorites, the subscribed feed, account pages, the Archive and direct links still list it, as with the series collapse. The main event's detail page and the group page list the activities with their own dates, times and places (an activity can be on another day and at another place than the main event).
    *   **Computed when read, never stored as a decision:** when the link or the anchor changes, the event shows again by itself. The rule lives in one place, the default event visibility conditions, following the existing pattern of the hidden vendor-only events (Section 3.1, FR136). Moderators can see a hidden activity; they undo the hiding by detaching it from the group (owner 2026-12-27).
    *   **Switch and gate:** the switch ships **off** and is turned on only after a blind check shows **zero** wrongly hidden events (the same discipline as the tier merge, Section 3.7); until then the group only labels ("part of …"). The rule depends on the precision of `activityType` for the logistics types, which that blind check measures; the replay gate (FR141) covers the field.
    *   **Exposure:** about 21 of 6,208 live production events (0.3%) carry a logistics-style name; this is a lower bound, because `activity_type` is not filled in production yet.
*   **Group Page (FR144):** an event in a group shows "part of <group>" with the group's other active members (a series by place and date, a programme by activity, an activity group by its main event and the side activities around it, amended 2026-12-12); every member is reachable from there. This is separate from Related Events, which lists events that share a linked post (Section 3.7). Layout and copy belong to the UX step. The group name comes from the core event name, the one place it is shown; a moderator can rename it (owner 2026-12-27). A programme made from "Umbrella – Activity" titles is named by the part before the dash (owner 2026-12-28). A series page can be ordered by date or by nearest place when the user's location is known (owner 2026-12-27; UX: "Planned: Epic 13 group page"). Its header has no search button (owner, 2026-12-30).
*   **Notifications for Grouped Events (FR145; depends on BUG-073):** a grouped event does not notify on its own. One notification is sent per group and source post, after a short due time (`[ASSUMPTION]` 90 seconds) plus up to one run of the scheduled sending job; it counts the events it covers, and a later post that adds members notifies once for those members. A roundup or curator stub never notifies until it is promoted. A user is told at most once per series within 7 days (`[ASSUMPTION]`), however many followed accounts post it; a new season is a new series and notifies again. Programmes are never suppressed: each post that adds events to a programme notifies once. **(Amended 2026-12-12, owner decision)** An activity group notifies like a programme: one notification per group and source post, pointing to the group page. An event split out of another never notifies. Ungrouped events notify per event as today (Section 3.7). Push cannot be sent in the deployed environment today, so none of this is visible before BUG-073 is fixed.
*   **Favorites and Calendar (FR146):** favorites are per event, never per group; calendar additions stay per schedule. When one existing event is split into one event per place, every user's favorite is copied to each resulting event. Where favorites become a ranking signal (planned), a series counts distinct users, not the sum over its occurrences.
*   **Splitting Existing Multi-Place Events:** existing upcoming events are split into one event per place only where their schedules already carry the places, plus a few handled by hand. Differing venues alone do not split an event (stages of one competition stay one event); the split events appear as one series card, so the series card is live before the split; a tour across countries becomes one series per country (owner 2026-12-28). Location is never inherited from a group; account-default inheritance stays as FR139 says (Section 3.7).
*   **Safety Net (`[ASSUMPTION]` mechanisms):** each way of creating groups (each detector) can be switched off on its own, a daily limit of 20 caps the groups created, and a nightly list shows the newly created cross-account groups for the owner to read. Dissolving a group restores every member as an ordinary event; nothing is deleted.
*   **Moderator Actions:** from "review group" a moderator can detach a wrongly linked event, rename the group, correct its kind, dissolve it, or (`[ASSUMPTION]`) create one by hand. These are reversals or additions, never a gate on display.
*   **Prerequisites and Status:** existing events are not grouped until the duplicate sweep has resolved about 80% of reachable pairs (`[ASSUMPTION]` gate); the core event name must be filled for active events by the Epic 11 backfill (Section 5, Data Backfills); notifications wait for BUG-073; labels and layout wait for UX.
*   **Open items (not requirements; amended 2026-12-12):** promo units of one venue with the same place and dates (one offer shown per unit on the slides) are neither grouped nor merged: the tier merge does not cover them, an accepted gap (Section 3.7, Tier Merge); making such a post one event with tiers would be a future main-prompt change, out of scope here and subject to the replay gate (FR141).

### 3.21 Personalized Discovery (added 2026-12-24; FR148 to FR155) **[PLANNED: Epic 15; not yet built]**

Each time a signed-in user opens the app, the default Discovery list shows a selection ordered for them, called the **bucket**. It is built only from what the user does or chooses. Version 1 needs no change to event extraction. Every number in this section is a starting value that has not been tested.

*   **The Bucket (FR148):**
    *   Each signed-in user has one bucket: an ordered selection of events kept on the server, so it is the same on every device.
    *   The title row keeps the event count: all events of the list's time window. It applies to the **default Discovery list**: no search phrase, no filter and no AI filter. The time filter (FR140) keeps it personalized: the bucket holds one ordered list for each of Anytime, Today and Next 7 days, each at most 600 events (a rebuild keeps part of the earlier list, see FR152), all built in the same run, so choosing a time filter computes nothing new. **(Amended 2026-12-30)** The 600 is the limit of a user's list; the shared list (FR154) holds up to 2,000 per list, and one answer carries at most 600 ids. Search and the other filters use the whole catalogue with today's order. The calendar view, the subscribed feed, favorites, account pages, the Archive and the widget are unchanged. **(Planned, 2026-12-30, FR171)** Next 7 days leaves the time choices of this list. Tomorrow, Weekend and a picked date use date order, like other filters.
    *   When a list is nearly used up, the next personalized batch of up to 200 further events is added to it (at most 2 per visit, within the rebuild limits of FR151); after that it continues with the remaining events of the same time window in date order. No event repeats.
    *   Every visibility rule of the Discovery list still applies when the list is shown: ended, deleted and hidden events never appear, a merged event is shown as the event it was merged into, and the series and logistics rules of Section 3.20 and the month-only rule (FR147) hold.
    *   Next and Previous on the detail page follow the bucket order (Section 3.12).
*   **Signals (FR149):**
    *   **Area:** the user's saved locations (Section 3.3), or the browser location for the session when granted. It is compared with where the event is held, not with who the event is for.
    *   **Interest:** the categories and types of the events the user favorited or added to their calendar, or **read on the detail page** (open and in the foreground), at two levels with different scores: at least 5 seconds, and at least 10 seconds, which scores more. Starting scores (untested): favorite or calendar addition 5, read of 10 seconds 2, read of 5 seconds 1. An event counts once, at its highest score. Reads exist for 90 days at most (FR156); favorites and calendar additions have no such limit. A read does not count when the event is marked Not interested, and it takes effect at the next rebuild.
    *   **Time:** the event date and how recently its post was published.
    *   `RELIGION_AND_SPIRITUALITY` and `HOLIDAY` are **neutral**: a favorite or calendar addition never raises other events through these two categories, because neither says which religion and `HOLIDAY` holds both Christmas and Eid. The event's other categories still count; an event with no other category adds no interest at all, its types included. No category is treated as sensitive beyond this, and there is no opt-in. No sub-category per religion is added.
    *   **Subscriptions are not an interest signal** until an account that reveals a sensitive matter (for example a single religious institution) can be detected and left out. The subscribed feed is unchanged.
    *   No age, gender, religion, health or political view of the user is asked or derived.
    *   A user with no favorites, calendar additions or reads gets order by area and date; with no area either, by date.
*   **Composition and Order (FR150):**
    *   Candidates are events still open within the next 60 days (today, and the next 7 days, for the other two lists). The shares and caps below apply to each list.
    *   About 60% match interest and area, 20% start soon, 10% were newly posted and 10% are outside the user's usual interests (exploration). The shares hold **in every run of 10 cards** (6, 2, 1 and 1), mixed rather than shown as blocks, so the first screen already has all four. A group with nothing to offer gives its share to the others.
    *   No single account fills the bucket: at most 2 of any 10 cards and 20 in a list come from one account.
    *   Events in `RELIGION_AND_SPIRITUALITY` or `HOLIDAY` fill at most 20% of the bucket. The 20% and the account cap give way only when no other event can take the place. A themed event without either category is not caught.
*   **Refresh (FR151):**
    *   **Limits:** at most one rebuild per user per 30 minutes and 6 per day, next batches and rebuilds the user waits for included (the daily run is not counted); when refused, the old list or date order is shown; a day change or a change of locations or settings skips the 30 minutes only.
    *   **After the daily scrape:** once the daily scrape and the extraction of its posts have finished, the anonymous bucket (FR154) is rebuilt, and so is the bucket of each **frequent** user with personalization on: one who opened the app on at least 3 different days in the last 7. At most 500 users per run (configurable), the most recently seen first, so the work stays within the AWS free quota. Everyone else gets a bucket when they next open the app. That run has no browser location, so a bucket it built also counts as stale at its owner's next visit.
    *   **On opening the app:** the bucket is also rebuilt when it is stale: built by the daily run, more than 6 hours old, the viewer's day has changed (FR140's day rule), new events arrived since it was built, or the user's locations or personalization settings changed. A new favorite or calendar addition takes effect at the next rebuild, so cards do not move while the user scrolls.
    *   A stale bucket is shown at once and rebuilt in the background. Cards already shown do not move; the pages loaded afterwards come from the new order, and a pull-to-refresh or the next visit shows it from the top. A user with no bucket yet gets one before the list shows. **If the viewer's day has changed, the Today and Next 7 days lists are built before they are shown**, except in the next case.
    *   **Returning user without a fresh bucket:** when the user's bucket is older than the last daily rebuild, the first visit does not wait: it shows the user's old bucket (ended, hidden and Not interested events left out) combined with the fresh anonymous bucket, without repeats; in every 10 cards, 4 from the old bucket and 6 from the anonymous one. The user's bucket is rebuilt in the background.
    *   **Pull-to-refresh** on the Discovery list is part of this feature (it does not exist today): it rebuilds the bucket when it is stale and shows the new order from the top. **(Amended 2026-12-30, owner)** It also rebuilds a bucket that is not stale when every visible event of its Anytime list has been discovered (FR152); the free room is filled with events not yet discovered. This rebuild is within the limits above and does not skip the 30 minutes; when refused, the old list stays. Opening the app does not do this by itself.
*   **Discovered and Not Interested (FR152):**
    *   An event is **discovered** by a signed-in user once the Discovery query has returned it to their app as a card. Events returned by the ordinary event list (search, filters) do not count, and neither does the list of ids that comes with the first answer.
    *   **How a signed-in user's list is rebuilt:** in every 10 cards, **7 from today's ranking** and **3 from the previous list**, both not yet discovered; an event in both appears once, and when one side runs out the other fills. Discovered events go to the bottom. An event that starts within 3 days, or that the user opened, favorited or added to the calendar, does not move down.
    *   The server keeps the discovered ids of each user (the newest 2,000), so this follows the user to every device and the daily rebuild knows them too. **(Amended 2026-12-30)** For the shared list the server keeps no such record; the device keeps its own (FR154).
    *   **(Amended 2026-12-30)** A rebuild fills the free room of a list completely, discovered events counting as room. Beyond the free room, a list takes at most 200 events it does not hold per list and viewer day, counted over all rebuilds of that day; filling free room uses none of the 200, and an event that starts within 3 days is not pushed out.
    *   **Not interested** is a choice a signed-in user can make on the event card and on the detail page. The event leaves the list **at once**, with an **Undo** offered right after; later, only a reset brings it back. It is stored on the server and keeps that event out of the bucket. It differs from a "Personal" report (Section 3.9.2): the event still appears in search, filters and direct links, and is not listed on the Reports page.
    *   **Automatic effect on a category:** when 3 events of one category are marked Not interested within 7 days, that category's interest score is halved for 2 weeks, from the next rebuild; it is never hidden. An event with two categories counts for both. A new favorite or calendar addition in the category restores it at once and resets the count. `RELIGION_AND_SPIRITUALITY` and `HOLIDAY` are never lowered this way. The user is not asked to choose categories, and there is no background job: the effect is worked out when the bucket is built.
*   **Controls and Data (FR153):**
    *   **(Amended 2026-12-27, CC-261227-6ji)** Personalization is **off until the user opts in** (FR168): an optional, unchecked box on the consent screen after sign-in, with a confirmation that the user is 18 or older. **(Amended 2026-12-29, owner)** The box is replaced by a question with two options and nothing preselected, "By my interests" (with the 18+ confirmation) or "By date"; the screen needs an answer, so a no is a real choice. This also amends the "unchecked box" wording of FR168; the Privacy settings page keeps its switch and 18+ box. The user can change it on the Privacy settings page. When it is off, the list uses date order and the user's bucket is deleted. **(Amended 2026-12-30)** When it is off, the list is the shared list of signed-out visitors (FR154), not date order, and the consent option reads "General order".
    *   A reset in Settings deletes the bucket, the "not interested" choices (and so any lowered category) and the discovered record. It does not delete favorites or calendar additions, so these still count afterwards.
    *   The bucket and the "not interested" choices are readable only by their owner, never sent to analytics or logs as a list, and never part of sellable data (Section 5). On account deletion they follow the account's own rule: kept (and unused) while the account is only soft-deleted, deleted when the account is permanently deleted.
*   **Speed (FR148, FR151):** for 95% of requests, reading a bucket takes under 500 ms and building one while the user waits takes under 2 seconds. The daily rebuild must not slow the app's requests down.
*   **Signed-Out Visitors (FR154) (amended 2026-12-30):** one shared **anonymous bucket**, with the same three lists, built without any personal signal (starting soon, newly posted, then date; the account cap and the religion and holiday cap apply). Signed-in users with personalization off read it too. It holds every event of the 60-day window, at most 2,000 per list, and one answer carries at most 600. It is rebuilt after **every** daily scrape and extraction, also while personalization is still switched off for the legal review. Each rebuild **adds to** the lists: events not yet listed go on top and the earlier list stays below (ended and hidden events left out); beyond the free room a list takes at most 200 new events per day, and events that start within 3 days are not pushed out. Nothing is stored per visitor on the server.
    *   **A new selection on every page load:** the device keeps a short id (the first 8 characters) of at most 2,000 events the list has shown it, oldest first, and sends them with the first request only. Events it has not shown come first in list order, then the shown ones, least recently shown first. In every 10 cards, 3 come from events that start in 0 to 3 days and have not started, and 7 from the rest; each group rotates on its own and an empty group is filled by the other. A new order comes only with a new first request (a full page load or pull-to-refresh); coming back from a detail page keeps the order. When the browser blocks storage, the list works without rotation.
    *   When browser location is granted, within each week the events within 30 km of the visitor come first, then the rest of that week, and events not yet shown still come before shown ones; the location is used for that request and not stored.
    *   The account cap and the religion and holiday cap shape the order in which the list is built; they are not applied again after the list is reordered for a visit. The share of events that start soon is mixed in on top of the location order, so a soon event can come before a nearer one.
    *   The shared list has no next personalized batch.
*   **Measurement (FR155):** Card impressions in Discovery are recorded with the list position and whether the card came from the bucket or the date order, so personalized and date order can be compared behind a feature flag. The bucket's list of events and the user's interests are not sent. Measurement ships with the personalized list, not after it.
*   **Not in Version 1:** onboarding interest chips (version 1.1), ordering by the event's target audience area (version 2), and a push or email digest.

### 3.22 Viewed Events History (added 2026-12-24; FR156) **[PLANNED: Epic 15; not yet built]**

*   **What Is Recorded:** when a signed-in user opens an event's detail page, by any route (a list, Next or Previous, or a direct link), the event and the time are saved on the server. There is one entry per event, moved to the top when the event is opened again. A card that only appeared in a list is not recorded here (that is the "discovered" record of FR152, not a view). Nothing is recorded for signed-out visitors.
*   **History Page:** reached from the user menu, for signed-in users only. It lists viewed events, latest view first, with infinite scroll, skeleton loading and the usual detail navigation (Section 3.12). Ended events stay listed. Deleted or hidden events are left out, and a merged event shows as the event it was merged into.
*   **Release:** History starts when it ships; it does not wait for the legal review of personalization, and ships with its privacy text and the 90-day deletion (owner, 2026-12-24).
*   **Keep History Switch:** Settings has a "Keep viewing history" switch, on by default. When it is off, nothing new is recorded, so reads stop adding interest; turning it off asks "Also delete the saved history?"; if the user keeps it, the entries stay until cleared or expired and still count as signals. **(Amended 2026-12-26, owner)** The history and personalization controls are on a Privacy settings page of their own, open to every signed-in user; they are not in Account Settings, which is for moderators only (Section 3.7).
*   **Independent of Personalization:** history is recorded (while its switch is on) whether personalization is on or off, and a personalization reset does not clear it, so its reads still count after a reset. A view of at least 5 seconds is an interest signal for the bucket (FR149); a shorter one is only history. Only the level reached (under 5, 5 or 10 seconds) is saved, not the duration.
*   **Control and Retention:** the user can clear the whole history, which also removes its interest signals. An entry is **deleted 90 days after the event was last opened**, with its read level, so it leaves both the History page and the interest signals (FR149).
*   **Data:** readable only by its owner, never sent to analytics or logs as a list, never part of sellable data (Section 5). The History page is blocked from session replay. On account deletion it follows the account's own rule: kept while the account is only soft-deleted, deleted when the account is permanently deleted.

### 3.23 Scout: Saved Filters in One List (added 2026-12-25; FR157 to FR166) **[PLANNED: Epic 16; not yet built]**

Scout is a page where a signed-in user saves up to three filters once and then opens one list of the events that match any of them, nearest first. Source: owner requests of 2026-12-25 and the UX `ux-designs/ux-festgrid-2026-12-25/EXPERIENCE.md`, whose prototype the owner approved the same day. "Filter" in this section means a Scout filter; it is separate from FilterHub's session filters (Section 3.1) and from saved AI filters (Section 3.15). Items marked `[ASSUMPTION]` were not stated by the owner; where the approved prototype shows one, the marker says so.

*   **The Page (FR157):**
    *   Scout is an entry in the main navigation (Section 3.12). It has a title and a subtitle that explain in one or two sentences what the page does.
    *   A signed-out visitor who opens it is asked to sign in, with the project's shared sign-in popup over the title and subtitle. After sign-in the page loads; closing the popup leads to Discovery.
    *   With no filter saved, the page shows an empty state with one button to create the first filter, never the whole catalogue.
    *   **Phone:** only the filters that exist are listed, with an add button below them. The button carries a PRO mark only once the limit is reached.
    *   **Desktop:** three filter slots are shown, empty ones as placeholders that open a new filter, plus an add button that always carries the PRO mark. **Exception, no filter at all (owner, 2026-12-30, mockup "Kosong"):** on phone and desktop the page shows only the empty-state card with its one button: no "my filters" header, no add button, no slots, no PRO mark. The rules above apply once at least one filter exists.
*   **Filters (FR158):**
    *   A filter has exactly five parts: type, category, keyword, location and time. **An account is not a filter part** (owner, 2026-12-25). **All filled parts must match (AND)**; inside type and category, any one chosen value is enough. The list shows an event when it matches **at least one filter (OR)**; an event that matches several filters appears once.
    *   A part left empty does not limit the filter. A filter with no part filled cannot be saved. Keyword works as the search box does, `#` hashtags included (Section 3.1). **(Planned, 2026-12-30, FR172)** That includes schedule names and the performers of every schedule, so saved filters match more events.
    *   Filters are stored on the server for the account, so they are the same on every device. The user can add, edit and delete them, and each filter shows a short summary of its parts.
*   **Location and Time Parts (FR159):**
    *   **Location:** everywhere; the device's current position; one of the user's saved locations (Section 3.3); or **a place picked for this filter**, by address search or by a point on a map. All except "everywhere" take a radius within the limits of Section 3.3. `[ASSUMPTION, shown in the prototype: this is what the owner's "pick a location, similar to today" means]`
    *   A filter on the device position stores that choice, never the position. When the position is not available (or a saved location was deleted), the filter says so and matches nothing until the user fixes it; it never silently widens to everywhere. The other filters keep working. `[ASSUMPTION]`
    *   **Only a place the user picks by hand is stored** (owner, 2026-12-25): by address search or a point on the map. The picker for it offers no "use my current location" shortcut, and nothing read from the device position is ever saved as a place.
    *   **Time:** Anytime, Today and Next 7 days as in FR140, plus This weekend and This month `[ASSUMPTION, shown in the prototype: the last two are new]`. Relative choices are worked out each time from the viewer's day. **(2026-12-30)** Section 3.25 does not change Scout's time choices; Next 7 days stays here.
*   **Limit of 3 (FR160):** a free user keeps at most **3** filters (`MAX_SCOUT_FILTERS_FREE_USER`, default 3, configurable). The server enforces it, also for two requests at the same time. Trying to add another opens the coming-soon popup (FR165) with the feature id `scout_extra_filter`. `[ASSUMPTION: there is no tier model yet, so, as for the subscription cap (Section 6), the limit applies to every user who is not a moderator]`
*   **The List (FR161):**
    *   Events come in the default order (FR162), under a **day label for each start date**, so events of different days are separated. The label's date is the date the event is sorted by (the card date, FR136). An event still running (started before today, not ended) stands **above today's events** under a label for its **end date**, one label per end date, the soonest ending first ("Still running · ends today", "Still running · ends 5 Jan"; owner, 2026-12-30, which replaces the earlier rule of a label by its past start date). A month-only event (FR147) stands under a label for its month.
    *   **Card line under a day label (Story 16.10, owner 2026-12-30):** a card under a day label shows the start time and the distance, and takes the same schedule row as its label. An event that is already happening and ends on a later day shows "till <end date>" in place of the start time, as in every other list. An event that started on an earlier day and ends **today** shows "till <end time>" in place of the start time (with no end time known, no time), because the old start time would read as a start today; an event that starts today keeps its start time, and an upcoming multi-day event shows no end date (owner, 2026-12-30, third review; the rule sits in the shared card, so it applies to every list). When that row is a dummy date (registration, announcement, pickup or submission: FR136), the card shows its label ("Register by 6 Nov") in place of the start time, so it never claims that the event happens that day.
    *   **Distance on a card (Story 16.10, owner 2026-12-30):** measured from the nearest filter place whose radius contains the event. If no filter place covers it, from the device position; when that is unknown, no distance is shown. A card never asks for the location. A filter on "my location now" has the device position as its place. The app does not work out which filter matched: it only measures against the places of the filters that can run.
    *   Ended events are not shown, whatever the user's setting for past events `[ASSUMPTION]`. The other visibility rules are those of event search (Sections 3.1 and 3.20). Personalization (Section 3.21) does not change this list.
    *   The list loads more while scrolling (no page numbers). Skeletons, and Next and Previous on the detail page, follow Section 3.12.
*   **Default Order of Event Search (FR162):** event search and every event list in the default order sort by the event's date, then by **start time**, then by event id. The date is chosen as today; the start time is that of the schedule that gives the date. An event with no start time comes after the timed events of the same date `[ASSUMPTION]`, and month-only events keep their place after the dated events of their month (FR147). **Running events (owner, 2026-12-30):** an event whose chosen row started before the viewer's day and has not ended comes first, ordered by the end date of that row (soonest first), then by the same keys; a month-only event and an event whose rows have all ended are not running. The same order is used for "date order" in Section 3.21; lists with their own order (the personalized list, History, a single day in the calendar) do not change.
*   **Cached Event Ids (FR163):**
    *   The app keeps the ordered list of matching event ids on the device (up to 1,000 at a time) and loads cards page by page. Opening Scout again, or returning to it, shows the pages **without running the search again**. Only ids are kept, so card contents are always current, and every card read checks the filters again. When a filter uses the device position, the list is kept in memory only, so a full page reload runs the search again (the position is never stored).
    *   The ids are kept with a last-update value; when that value has changed, the cache is cleared and the list is built again. The value must change when an event is added (it may be a **new match**), edited, hidden, deleted, restored or merged, and when any of its **schedules** changes, whichever part of the system or script made the change.
    *   The cache must also not outlive what the user or time changes: an edited filter, an edited saved location, a device position that has moved, a new day for the viewer, or an event that has ended. It belongs to one account and is removed at sign-out.
    *   A change is visible at the latest the next time the user opens or returns to the page. While scrolling, no event is repeated or skipped because the cache was cleared. Checking the value must cost much less than the search.
    *   **There is no refresh button** (Architecture Spine AD-72).
    *   The mechanism is in Architecture Spine AD-71 (one last-update value for the whole catalogue, moved by the database) and AD-72 (when it is checked, how far a device must move, what happens when a check fails).
*   **Notification Bell on Each Filter (FR164):**
    *   Every filter row has a bell to ask for notifications about new events that match **that filter**. The bell is also shown while the filter is open for editing.
    *   The notifications do not exist yet. Tapping a bell that is off opens the coming-soon popup (FR165) with the feature id `scout_filter_notification`; turning its switch on turns that bell on. The on state is saved with the filter and says that notifications are waiting for the feature. Tapping a bell that is on opens the same popup with the switch on; turning it off turns that bell off. Nothing is sent. `[ASSUMPTION: "on" means the user asked for this filter]`
    *   On and off must be easy to tell apart: they differ in shape and fill and the on state has a line of text, not only another colour (Section 5, Accessibility).
    *   **The PRO mark (owner, 2026-12-30):** the bell button of every filter shows a PRO mark, in both states, because notifications are a PRO feature and are not built; the approved mockup shows a plain bell, so this is a recorded addition. The bell's spoken name holds the filter's number and the PRO fact.
*   **Shared Coming-Soon Popup and Two-Stage Tracking (FR165):**
    *   One shared component handles features that are announced but not built. It opens a popup with the feature's name, a short explanation, a PRO mark where it applies, and one **switch, "Tell me when it is ready"**: on saves the request, off withdraws it (owner, 2026-12-25). Every new coming-soon surface uses it.
    *   Interest is tracked in two stages, as two separate events, so they are easy to classify: `coming_soon_opened` when the popup opens, and `coming_soon_subscribed` when the user asks to be told. The second has the higher interest score (starting values 1 and 5, untested). **Withdrawing is tracked too** (owner, 2026-12-25): `coming_soon_unsubscribed` takes the score back (starting value -5), so a user's sum shows the current interest.
    *   **All three events always carry the feature id**, plus the surface and the score. The component cannot be used without a feature id. They never carry a keyword, a filter's contents, a place or a position.
    *   Asking to be told is also stored on the server for the account (Section 4.26), one entry per user and feature, because analytics is not a contact list. The switch shows the saved state whenever the popup opens. `coming_soon_subscribed` and `coming_soon_unsubscribed` follow that entry: sent when it is created and when it is removed. For `scout_filter_notification` the first bell turned on creates it and the last one turned off removes it `[ASSUMPTION]`.
    *   Existing coming-soon messages (the paused AI filter, Section 3.15; the subscription cap, Section 6) may move to it later. The cap's own event names stay. **(2026-12-30, FR173)** The paused AI filter moves to it.
*   **Feed for Moderators Only (FR166):** the Feed page (Section 3.7) leaves the main navigation and becomes an entry in the user menu for moderators. Its contents do not change. A user who is not a moderator has no entry and cannot use the page by its address; an old link leads to Discovery `[ASSUMPTION]`. Nothing in the app sends other users there, the onboarding wizard included (Section 3.11). These users no longer have a list of the events of the accounts they follow, and Scout does not replace it (Section 3.7).
*   **Not in This Version:** a paid tier, more than 3 filters for free users, and sending notifications for a filter (Section 8.7).

### 3.24 Consent at Sign-in and Public Launch (added 2026-12-27; FR167 to FR169) **[BUILT: FR167 and FR168 (Stories 17.1 and 17.1a, 2026-12-28); FR169 (Story 17.2, 2026-12-29); server-side enforcement of the terms stays planned (FIND-261227-s2r)]**

*   **Terms Acceptance (FR167):** a signed-in user accepts the Terms of Service and the Privacy Policy through a required checkbox on a screen after the first sign-in, before using the app. The legal version and time are recorded. A new legal version asks again.
*   **Personalization Opt-in (FR168):** personalized discovery is opt-in, through an optional, unchecked box with an 18+ confirmation, recorded and withdrawable. No birth date is stored.
*   **Analytics Identity (FR169, built, Story 17.2):** signing out resets the analytics identity.

### 3.25 Search and Filter Redesign (added 2026-12-30; FR170 to FR173) **[PLANNED: Epic 18; not yet built]**

The users are not technical: every control says what it does in everyday words, and choosing comes before typing. It applies to the event lists of Discovery, Feed, Favorites and the account page. Scout and the embeddable widget keep their own controls; only the keyword rule (FR172) changes for them. Layout, copy and detailed behaviour are in the UX specification `ux-designs/ux-festgrid-2026-12-30/` (`EXPERIENCE.md`, `DESIGN.md`).

*   **Header and Search Mode (FR170):**
    *   The filter bar under the header and its drawer are removed. On a phone or tablet the header holds the app name, a search button and the column toggle. The search button opens **search mode**, which covers the page and the tab bar: back, keyword field and column toggle, then time, location, event type and topic, and a footer with the AI filter, Reset and "Show N events". On desktop the field is always in the header and the same panel drops below it.
    *   Opening search mode on a phone or tablet focuses no input, so the keyboard stays closed. The field takes focus on its own **on desktop only** (owner).
    *   Every choice applies at once. "Show N events" closes the panel and states the number of results. Reset clears the keyword and every filter and keeps the panel open.
    *   With the panel closed and a keyword or filter set, the header shows back, the field, the column toggle, an edit-filters button and one removable tag per filter. Back from this view clears the keyword and every filter; back from the open panel closes it and keeps the choices. Returning from an event keeps the search.
    *   On a phone the panel behaves as a modal dialog, controls are at least 44 px, and the result count is announced (Section 5, Accessibility).
*   **Filters in the Panel (FR171):**
    *   **Time:** Any (default), Today, Tomorrow, Weekend, or one picked date: one day, never a range, today or later `[ASSUMPTION: no past dates]`. Weekend is the coming Saturday and Sunday; on those days it starts today. Days are the viewer's (FR140). **Next 7 days is no longer offered** on these lists (owner), and an old `?temporal=NEXT_7_DAYS` link opens as Any. The AI filter vocabulary, the `TemporalFilter` values of saved filters and Scout are unchanged.
    *   **Order:** a time choice does not change the default order (FR162), and the list is flat, with no group headings (owner). The default Discovery list (FR148) keeps its own order with Any and Today. Tomorrow, Weekend and a picked date show the date-ordered list, like any other filter. Whether the Next 7 days bucket is still built is for the architecture step.
    *   **Location:** the same choices, distance range and permission rules as today (Section 3.3), with friendlier wording.
    *   **Event type and topic:** several values each. A row with a choice has a button that clears that row. Topics show 8 popular ones first `[ASSUMPTION: a fixed list]` and all of them, grouped, on request. Filter chips carry no category colour.
    *   **Result cards** look the same whatever matched; no text on a card says why it is in the list (owner).
*   **Keyword Search Covers Schedules (FR172):**
    *   A keyword matches the event name, the location, the performers and **the name of any schedule**, and performers are searched on every schedule, not only the main one. The change only adds: everything matched today is still matched (owner). A `#` phrase still matches hashtags only.
    *   It is one shared rule in the event search itself, so every list, Scout filters and the AI filter's keyword widen with it (owner). It does not depend on FR170 or FR171 and can be built first.
*   **AI Filter Entry (FR173):** the AI filter button opens the shared coming-soon popup (FR165) with its PRO mark, its "Tell me when it is ready" switch and its own feature id. A signed-out visitor is asked to sign in first. How an active AI filter is shown once the feature returns (Section 3.15) is settled by the story that re-enables it `[ASSUMPTION: one tag among the filter tags]`.


## 4. Event Data Schema

This section defines the data structure for events extracted and managed by FestDaily.

*Interfaces below are grouped by domain rather than listed in original numeric/authoring order; each keeps its original number (e.g. `4.7`) so every existing "Section 4.N" reference elsewhere in this document stays valid. Run `scripts/md-outline.py outline prd.md --max-depth 4` for the current heading/line-range index.*

**Core Event Data**

### 4.1. EventInfo Interface

```typescript
enum EventType {
  EXHIBITION,         // Art shows, trade shows
  COMPETITION,        // Tournaments, contests
  FESTIVAL,           // Multi-day cultural or music festivals
  PERFORMANCE,        // Concerts, plays, stand-up
  WORKSHOP,           // Classes, hands-on activities
  SEMINAR,            // Talks, lectures, conferences
  MARKET,             // Farmers' markets, bazaars
  GATHERING,          // Community meetups, parties
  PROMOTION,          // Product launches, sales events
  FUNDRAISER,         // Charity events, galas, auctions (New)
  CIVIC,              // Town halls, public forums (New)
  ACTIVITY,           // Participants take part, no ranking of winners: fun runs, fun bikes, mass workouts, hiking, camping, clean-ups
  PUBLIC_SERVICE,     // [BUILT: Story 11.39, 2026-12-27; the second-call fingerprints are recorded after the replay gate] A notice of a public service: SIM service, road closure, vehicle-tax discount, toll opening; code-derived, set from the post-extraction call, may coexist with PROMOTION
  OTHER
}

// Per-value prose definitions live in EVENT_CATEGORY_DEFINITIONS
// (packages/shared-types/src/event-category-definitions.ts) -- the one source both Gemini-facing
// prompts render from (AD-44 Rule 3/4). Do not add per-value prose comments back here.
enum EventCategory {
  MUSIC,
  ARTS_AND_CULTURE,
  FOOD_AND_DRINK,
  SPORTS_AND_FITNESS,
  FAMILY_AND_KIDS,
  HOBBIES_AND_INTERESTS,
  BUSINESS_AND_NETWORKING,
  HEALTH_AND_WELLNESS,
  HOLIDAY,
  CHARITY_AND_CAUSES,
  CIVIC_AND_COMMUNITY,
  RELIGION_AND_SPIRITUALITY,
  TECHNOLOGY,
  TRAVEL_AND_TOURISM,
  EDUCATION,
  CAREER,
  AUTOMOTIVE,
  HOME_AND_LIVING,
  FASHION_AND_BEAUTY,
  FINANCE_AND_INVESTMENT,
  GADGETS_AND_DEVICES,
  SCIENCE_AND_ENGINEERING,
  PARENTING,
  NATURE_AND_ADVENTURE,
  OTHER
}

/**
 * Represents the information extracted from an event poster.
 */
interface EventInfo {
  /**
   * True if the image is an event poster.
   */
  isEvent: boolean;
  /**
   * The name of the event.
   */
  eventName: string;
  /**
   * A list of types for the event.
   */
  types: EventType[];
  /**
   * A list of categories for the event.
   */
  categories: EventCategory[];
  /**
   * A list of schedules for the event.
   */
  schedules: Schedule[];
  /**
   * The general location of the event.
   */
  location: string;
  /**
   * The organizer of the event.
   */
  organizerName?: string;
  /**
   * Contact information for the event. Business/official contact only (e.g.
   * a role-based email, an official venue number) — legal-entity contact is
   * outside PDP Law's personal-data scope (Section 5, Security). A private/
   * individual contact is never written here; see `hasPrivateContact` below.
   */
  contactInfo?: string;
  /**
   * True when AI extraction detected a private/individual contact value
   * (phone number, personal email, a `wa.me/<number>` link — treated
   * identically to a raw phone number, never as a link) in the source post.
   * The raw value itself is discarded immediately after classification and
   * never written to `contactInfo` or persisted anywhere else. When true,
   * the app directs the user to the original source post for the contact
   * detail instead of displaying a stored copy. See Section 5 (Security).
   */
  hasPrivateContact?: boolean;
  /*
   * PLANNED (Epic 11, Stories 11.3, 11.4, 11.13; Epic 12 for contact):
   * NOT YET BUILT. The fields below do not exist in the API today. Corrected
   * 2026-12-12: migration 0106 (Story 11.3) already added the nullable
   * `events` columns `prizes`, `promos`, `inclusions`, `is_free`,
   * `highlight`, `highlight_rules_version`, `core_event_name`,
   * `activity_type` and `price_tiers` (jsonb, holds the event's tiers,
   * Section 4.23; renamed `event_tiers` by Story 11.4's migration); nothing
   * writes or reads them yet. `registrationAudience` and `participationMode`
   * get columns in Story 11.4 (`events.registration_audience`,
   * `events.participation_mode`); `groupId` in Story 13.1; `fromPrice` is
   * derived. `contactInfo`/`hasPrivateContact` above stay as described; the
   * one exception (BUILT by Story 12.8, 2026-12-20) is a registration phone, stored only in a
   * registration option (Section 4.22, Section 3.16, FR133).
   */
  /** PLANNED (Story 11.4). Prizes named in the post (bounded list). */
  prizes?: string[];
  /** PLANNED (Story 11.4). Promos with a cue and a figure (bounded list). */
  promos?: string[];
  /** PLANNED (Story 11.4). Take-home items included in the ticket (bounded list). */
  inclusions?: string[];
  /** PLANNED (Story 11.4). True when the post states free entry in words. */
  isFree?: boolean;
  /**
   * PLANNED (Story 11.13). The card highlight (FR135): the first item of the
   * detail highlight list, stored whole, no length limit, composed in code
   * by the shared composer (never by the model). A list item carries its
   * count in parentheses after the label, as part of the text; there is no
   * count field. The detail list itself is composed at read time.
   */
  highlight?: string;
  /** PLANNED (Story 11.13). Version of the highlight rules that wrote `highlight`. */
  highlightRulesVersion?: number;
  /** PLANNED (Stories 11.4, 12.6). Lowest positive PUBLIC amount of the event's tiers (derived, Section 4.23); VENDOR and SPONSOR tiers and tiers without a price never set it. */
  fromPrice?: number;
  /** PLANNED (Stories 11.4, 11.10). Stand-alone event name without activity words; matching only, never displayed, except as the name of an event group (Section 3.20, amended 2026-12-27). Also an input to Event Groups detection (Section 3.20). Not used as the umbrella of the tier merge (Section 3.7; amended 2026-12-12: the merge must not require one shared core name). */
  coreEventName?: string;
  /**
   * PLANNED (Stories 11.4, 11.10). Activity type: NONE | RACE_PACK_COLLECTION |
   * REGISTRATION | TECHNICAL_MEETING | AWARDING | ANNOUNCEMENT | SIDE_ACTIVITY |
   * OTHER; matching only, never displayed. Also an input to Event Groups
   * detection (Section 3.20).
   */
  activityType?: string;
  /**
   * PLANNED (Epic 11, Story 11.4, column `events.registration_audience`;
   * FR136 item 7). Who the
   * event's registration is for: PUBLIC | VENDOR | SPONSOR | MIXED, from the
   * post-extraction call (FR141 gate v4 accepted 2026-12-12: no false
   * vendor or sponsor flag on fresh posts; vendor recall not yet validated
   * on fresh real posts). For the tier merge only, VENDOR and SPONSOR count
   * as `spend` (Section 3.7). Amended 2026-12-12: only VENDOR and SPONSOR (an event that
   * is only a call for vendors or sponsors) act on the card date; MIXED is
   * kept as an extraction signal and never decides the card date; which
   * registration row is a vendor's is decided per schedule row by a code
   * title rule, and a registration date is a participant's by default.
   */
  registrationAudience?: 'PUBLIC' | 'VENDOR' | 'SPONSOR' | 'MIXED';
  /**
   * PLANNED (Epic 11, Story 11.4, column `events.participation_mode`; FR137,
   * Section 3.7 Tier Merge; added 2026-12-12). What the people who come do: compete | move |
   * enjoy | learn | spend | other, from the post-extraction call (never the
   * main prompt). Decides whether a post's variant events are merged into one
   * event with tiers. Matching only, never displayed. Its FR141 blind gate
   * (v4) was accepted by the owner on 2026-12-12 with one failed guard closed
   * by the contest-word rule; prompt v4 is frozen.
   */
  participationMode?: 'compete' | 'move' | 'enjoy' | 'learn' | 'spend' | 'other';
  /** PLANNED (Epic 13, Event Groups; FR143). The event group this event belongs to (Section 4.24); at most one. */
  groupId?: string;
  /**
   * A description of the event.
   */
  description?: string;
  /**
   * A unique identifier for the event, generated automatically as a UUID by the PostgreSQL database.
   */
  id: string;
  /**
   * A unique, URL-friendly slug. For events sourced from a social media post, generated as
   * `{platform-slug}_{postType}_{platformPostId}` (e.g. `ig_p_Cx9uWttkSN`) -- see the Architecture
   * Spine's AD-16. **(Amended 2026-10-01, AD-16/AD-30)** The slug names the event's **primary**
   * post (`postId`, below). When one post yields several events, every event after the first
   * (extraction ordinal > 0) appends `~{ordinal}` (e.g. `ig_p_Ddi9wU6RCRQ`, `ig_p_Ddi9wU6RCRQ~2`).
   * When the primary post changes, the event is re-slugged and the old slug permanently redirects
   * to the new one. Events with no resolvable source post fall back to a random hex string
   * (`randomBytes(6).toString('hex')`, the same mechanism previously and incorrectly documented
   * here as "Nano ID" -- it was never Nano ID). Supports manual custom modification post-MVP
   * (Section 8.2).
   */
  slug: string;
  /**
   * A score from 0.0 to 1.0 indicating the AI's confidence in the accuracy of the extracted data.
   */
  confidenceScore?: number;
  /**
   * The ID of the SocialMediaAccountProfile that was the source of this event.
   */
  sourceSocialMediaAccountId?: string;
  /**
   * The ID of the event's **primary** `Post` (see the `Post` interface, Section 4.7) — the post it was
   * first extracted from, or the better post it was later promoted to (Section 3.7, Cross-Post Event
   * Matching), if any. **(Amended 2026-10-01, AD-30)** An event may be linked to several posts
   * (`sourcePosts`, below); `postId` is the one whose data the event shows.
   * EventInfo intentionally has no image or video field of its own — an event's image and video are
   * resolved via this relation, from the primary post's `imageUrl`/`videoUrl`. The event details view
   * also uses this relation to surface attribution and links back to the primary post's `postUrl`/
   * `originalPostUrl` (Section 3.3.3).
   */
  postId?: string;
  /**
   * Every `Post` linked to this event, primary post (`postId`) first, then in link order (added
   * 2026-10-01, FR114, AD-30). Always includes the primary when one exists. Requested only by the
   * event details view (source-post links, Section 3.3.3); never part of list/discovery queries.
   * Each entry exposes the post's `postUrl`/`originalPostUrl` and its account (Sections 4.5,
   * 4.7a, including coauthors).
   */
  sourcePosts?: Post[];
  /**
   * `'stub'` for an event created from a roundup or curator/local-guide post, which has little
   * detail and shows the roundup post's cover image until a post from the event's own organizer is
   * linked; `'full'` otherwise (added 2026-10-01, FR113, AD-30). Defaults to `'full'`. Section 3.7.
   */
  detailLevel: 'stub' | 'full';
  /**
   * Set when a moderator merged this event into another as a duplicate (added 2026-10-01, FR114,
   * AD-30); the event is soft-deleted (`deletedAt`) and this is the surviving event's `id`. Links
   * to this event's slug redirect to that event. Absent on every event that has not been merged away.
   */
  mergedIntoEventId?: string;
  /**
   * Indicates if the event has been favorited by the current user.
   * This is a user-contextual field added at runtime.
   */
  isFavorited?: boolean;
  /**
   * Indicates if the event has been added to the current user's calendar.
   * This is a user-contextual field added at runtime.
   */
  isAddedToCalendar?: boolean;
  /**
   * Timestamp of a soft-delete (e.g., an upheld cancellation report, Section 3.9.2).
   * Absent/undefined means the event is active. Soft-deleted events are excluded
   * from all discovery/list views by default.
   */
  deletedAt?: string;
}
```


### 4.2. Coordinates Interface

```typescript
/**
 * Represents geographical coordinates.
 */
interface Coordinates {
  latitude: number;
  longitude: number;
}
```


### 4.3. LocationDetails Interface

```typescript
/**
 * Represents detailed information about a location from a geolocation service.
 */
interface LocationDetails {
  /**
   * The geographical coordinates of the location.
   */
  coordinates: Coordinates;
  /**
   * The name of the place (e.g., "The Grand Mall").
   */
  placeName?: string;
  /**
   * The unique identifier for the place from the geolocation provider (e.g., Google Place ID).
   */
  placeId?: string;
  /**
   * The full, formatted address of the location.
   */
  formattedAddress?: string;
  /**
   * The IANA time zone name for this location (e.g., "Europe/Paris").
   */
  timezone?: string;
  /**
   * The city name from the geolocation provider's response, when present.
   */
  city?: string;
  /**
   * The province/state/administrative-region name from the geolocation
   * provider's response, when present.
   */
  province?: string;
  /**
   * A normalized administrative-area label used for region-mode filtering
   * (Section 3.15) — e.g. distinguishing "Yogyakarta" (city) from "Sleman
   * Regency". Derived from the geolocation provider's most granular reliable
   * admin-area field (falling back to `city` when unavailable). Because the
   * underlying provider data is community-sourced, this occasionally
   * misattributes an address near a city/regency boundary — an accepted
   * limitation (Section 3.15).
   */
  adminArea?: string;
  /**
   * The type of venue (e.g., "Mall", "Concert Hall", "Park"), from a
   * controlled vocabulary maintained by the AI extraction pipeline
   * (Section 3.7) — not sourced from the geolocation provider. Used for
   * venue-type filtering (Section 3.15). When a `Schedule` inherits its
   * account's Default Location (Section 3.7), this field is inherited along
   * with the rest of `LocationDetails`.
   */
  venueType?: string;
  /*
   * Built (Epic 11, Stories 11.9 and 11.19). The location
   * resolution has two values: `online` (an online-only location, no
   * coordinates and no pin, FR138) and `account_default` (the coordinates
   * were inherited from the account's Default Location, allowed only for a
   * confirmed organizer/venue/event account, FR139). Text column, no new
   * field.
   */
}
```


### 4.4. Schedule Interface

```typescript
/**
 * Represents a single schedule for an event.
 */
interface Schedule {
  /**
   * Indicates if this is the main schedule for the event.
   * PLANNED (Epic 11, Story 11.13): derived in code from the stages of all
   * schedules of the event, never taken from the model (FR136).
   */
  isMainSchedule: boolean;
  /**
   * Column BUILT (Story 11.3, migration 0106, NOT NULL default 'event');
   * written by the extraction from Story 11.4 (PLANNED). Required phase
   * of this schedule: 'event' | 'registration' | 'submission' |
   * 'announcement' | 'preparation' | 'other' (FR136).
   */
  stage?: 'event' | 'registration' | 'submission' | 'announcement' | 'preparation' | 'other';
  /**
   * Column BUILT (Story 11.3, default true); computed by Story 11.13
   * (PLANNED). True when this
   * schedule may give the event's card date; derived in code from all
   * schedules of the event (FR136).
   */
  isDisplay?: boolean;
  /**
   * The start date of the event in YYYY-MM-DD format.
   */
  eventStartDate: string;
  /**
   * The title of the schedule.
   */
  title?: string;
  /**
   * The end date of the event in YYYY-MM-DD format.
   */
  eventEndDate?: string;
  /**
   * PLANNED (FR147, Epic 11, Story 11.33; not yet built): 'day' (default) or
   * 'month'. 'month' means the source gave only a month: eventStartDate is
   * the first and eventEndDate the last day of that month, with no times.
   */
  datePrecision?: 'day' | 'month';
  /**
   * Narrows this schedule's occurrences to specific weekdays within its
   * `eventStartDate`-`eventEndDate` span -- e.g. a promo captioned "valid
   * Monday to Wednesday during September" resolves to `eventStartDate`/
   * `eventEndDate` bounding the full promo window, with
   * `applicableDaysOfWeek` set to the stated weekdays, rather than reading
   * as valid on every day in between. Absent or empty means every day
   * within the span applies -- the existing, unchanged behavior for
   * ordinary multi-day events (a festival spanning Fri-Sun) and for
   * schedules extracted before this field existed, which cannot be
   * retroactively narrowed without re-extraction. Reuses the `DayOfWeek`
   * enum defined in Section 4.18.
   */
  applicableDaysOfWeek?: DayOfWeek[];
  /**
   * The start time of the event in HH:MM format.
   */
  eventStartTime?: string;
  /**
   * The end time of the event in HH:MM format.
   */
  eventEndTime?: string;
  /**
   * A list of performers or artists at the event, extracted only as named
   * in that single source post — never cross-referenced or aggregated into
   * a fuller record of an individual across events (Section 5, Security).
   * No performer photo or contact info is ever extracted into this or any
   * other field, even when the source post provides one.
   * PLANNED (Epic 11, Story 11.4): also filled from speaker lines
   * ("Bersama", "Pembicara", "Pemateri"); the performer-contact guard still runs.
   */
  performers?: string[];
  /**
   * The location of the event for this specific schedule.
   */
  location?: string;
  /**
   * The ticket price for this schedule.
   * PLANNED (Epic 11, Story 11.4): stays an extraction output for every
   * schedule, new and old; event tiers are stored beside it on the event
   * (Section 4.23), never instead of it.
   */
  ticketPrice?: string;
  /**
   * Detailed information about the event's location.
   */
  locationDetails?: LocationDetails;
  /**
   * A unique identifier for the schedule within the event, generated automatically as a UUID by the PostgreSQL database.
   */
   id: string;
  /**
   * A unique, URL-friendly slug, generated as a random hex string (`randomBytes(6).toString('hex')`
   * -- previously and incorrectly documented here as "Nano ID"; it was never Nano ID). Unlike
   * `EventInfo.slug` (see above), `Schedule.slug` does not use the platform-prefixed scheme --
   * a schedule has no direct social-media-post identity of its own. Supports manual custom
   * modification post-MVP (Section 8.2).
   */
   slug: string;
  /**
   * The ID of the parent `EventInfo` this schedule belongs to.
   */
   eventId: string;
  }
  ```


**Social Media & Content Source**

### 4.5. SocialMediaAccountProfile Interface

```typescript
/**
 * Represents a normalized profile for a subscribed social media account.
 * This data is stored to allow users to select from existing shared accounts,
 * particularly for the 'free_user' tier feature.
 */
interface SocialMediaAccountProfile {
  /**
   * Unique identifier for the account on its platform (e.g., Twitter User ID, Facebook Page ID).
   * Persisted as `social_media_account_profiles.account_id` (Story 3.1a) — unique per `platform` —
   * and used as the public identifier in account page URLs (Section 3.7). Distinct from the
   * table's internal `id` (uuid primary key), which is never exposed in a URL.
   */
  accountId: string;
  /**
   * The social media platform (e.g., 'Twitter', 'Facebook', 'Instagram').
   */
  platform: string;
  /**
   * The user-friendly display name (e.g., 'The Music Hall').
   */
  displayName: string;
  /**
   * The account's handle or username (e.g., '@musichall').
   */
  username: string;
  /**
   * URL for the profile picture. Never stored or displayed anywhere in the
   * app, including via embed, without the account owner's opt-in — see
   * `isImageStorageOptedIn` below. This is distinct from and stricter than
   * that flag: even an opted-in account's profile photo is never rendered.
   */
  profileImageUrl?: string;
  /**
   * A brief description or bio of the account.
   */
  description?: string;
  /**
   * A flag to indicate if the subscription was just added. Used to auto-activate the tab in the post selection screen.
   * This is a client-side state property.
   */
  isNewlyAdded?: boolean;
  /**
   * The date of the last post from this account. Used to identify inactive accounts.
   */
  lastPostDate?: string;
  /**
   * The default location used to backfill an event's location when a post's
   * location is implicit (Section 3.7). Account-level and shared across every
   * subscriber of this account — not per-user — because AI extraction runs once
   * per post for shared accounts, so a per-subscriber value would be ambiguous
   * about which one applies. Changing it applies immediately; see Section 3.7
   * for the moderator notify/accept/revert flow, and `DefaultLocationChangeRequest`
   * (Section 4.14) for the audit trail. May be set by a human subscriber, by
   * the AI-assisted inference described in Section 3.7 when left unset, or
   * directly by a moderator correcting a value (Section 3.7 Moderator
   * Override) — `DefaultLocationChangeRequest.changeSource` (Section 4.14)
   * records which.
   */
  defaultLocation?: LocationDetails;
  /**
   * Whether this account's owner has consented to FestDaily durably storing
   * a copy of their post/poster images, rather than the default of
   * hotlinking/embedding without a persistent copy (Section 3.16, Section 5
   * Security). Defaults to `false`. Gates the re-hosting step, which image
   * source is served/displayed for this account's posts, and (added
   * 2026-10-04) whether the account's original images may be sent unblurred
   * to the AI vendor (Section 3.16, FR115). An opt-in therefore grants all
   * three permissions, and applies only to posts the account owns as
   * publisher, never to posts where it is only a co-author.
   */
  isImageStorageOptedIn: boolean;
  /**
   * Who set `isImageStorageOptedIn`, mirroring the provenance pattern
   * `DefaultLocationChangeSource` (Section 4.14) already establishes for
   * `defaultLocation`. Populated whenever `isImageStorageOptedIn` is
   * explicitly set (absent while it's still at its default `false`).
   * `ACCOUNT_OWNER` is written by the self-service account-claim flow
   * (Section 3.17, Epic 8) once a claim on this account is `VERIFIED`; until
   * then (and for any account nobody has claimed), only `MODERATOR` is ever
   * written.
   */
  imageStorageOptInSource?: 'MODERATOR' | 'ACCOUNT_OWNER';
  /**
   * The `User` (Section 4.8) whose `AccountClaim` (Section 4.20, Section 3.17)
   * on this account is currently `VERIFIED`. Absent for an unclaimed account.
   * Cleared when a moderator `REVOKE`s a contested claim (Section 3.17).
   * Distinct from `Subscription` (Section 4.9) — claiming verifies ownership
   * and grants self-service `isImageStorageOptedIn` control; it does not by
   * itself add a `Subscription` row, and does not exempt one from the
   * `free_user` subscription cap (Section 6) if the owner also subscribes.
   */
  claimedByUserId?: string;
  /**
   * When this identity was first observed by any scrape/ingestion run, and when it was
   * most recently re-observed (added 2026-09-18, `bmad-correct-course`, FIND-022 CAP-2,
   * Story 3.14). Retained regardless of subscription status.
   */
  firstSeen?: string;
  lastSeen?: string;
  /**
   * Which vendor/run first surfaced this identity — provenance for moderation/analytics
   * (FIND-022 CAP-2, Story 3.14).
   */
  discoverySource?: { vendor: string; runId?: string };
  /**
   * Gates broad account autocomplete/ranked-discovery surfaces (FIND-022 CAP-5, Story
   * 3.17). `false` for a freshly scrape-discovered profile until a subscribe or vote
   * signals intentional demand — never blocks direct/contextual subscription (e.g. from
   * an event/post detail page, Story 3.16). Defaults to `true` for a profile a user
   * subscribed to directly (the pre-existing, non-discovered path).
   */
  isVerifiedForDiscovery: boolean;
  /**
   * What kind of account this is, set by AI classification when the account is first
   * subscribed to (added 2026-10-15, Stories 3.4n/3.4o). Absent for a legacy account that has
   * never been classified. Together with `accountTypeStatus` it decides whether the account
   * is scraped (Section 3.16, Account-type filtering).
   */
  accountType?: 'ORGANIZER_VENUE_EVENT' | 'CURATOR_GUIDE' | 'PERSONAL';
  /**
   * `CONFIRMED` once the type stands (a confident AI classification, or a moderator's decision).
   * `AWAITING_APPROVAL` while a low-confidence or failed classification waits for a moderator
   * (Section 3.9.3); the account is not scraped in that state. Absent while `accountType` is.
   */
  accountTypeStatus?: 'CONFIRMED' | 'AWAITING_APPROVAL';
}
```


### 4.7. Post Interface

```typescript
/**
 * Represents a social media post to be displayed for selection, and — when it yields an
 * extracted event — the source an `EventInfo` links back to via `EventInfo.postId` (Section 4.1),
 * which is how an event's image (`imageUrl`) and source attribution links (`postUrl`/
 * `originalPostUrl`, Section 3.3.3) are resolved. **(Amended 2026-10-01, AD-30)** A post may yield
 * zero, one or several events, and an event may be linked to several posts; `EventInfo.postId`
 * is the event's primary post and `EventInfo.sourcePosts` lists all of them (Section 3.7).
 */
interface Post {
  /**
   * A unique identifier for the post, generated automatically as a UUID by the PostgreSQL database.
   */
  id: string;
  /**
   * The content (text) of the post. **(Amended 2026-10-15, Story 3.4o)** `null` for a post from a
   * curator/local-guide account once extraction has finished: the caption is used for extraction
   * but never displayed or retained (Section 3.16).
   */
  content: string | null;
  /**
   * The URL of the image in the post, if any. Also used as the skeleton-loader placeholder
   * and playback-failure fallback when `videoUrl` is present (Section 3.3.5). For posts that
   * yield an extracted event, the image actually served to clients may transparently switch to
   * a durably-hosted copy once this URL's own lifetime elapses — this field's meaning doesn't
   * change, only what's served over time (Architecture Spine AD-12).
   */
  imageUrl?: string;
  /**
   * URLs of a carousel/Sidecar post's additional slide images beyond the cover (`imageUrl`),
   * in slide order (added 2026-09-03, FR112). Extraction-time input only: used by AI extraction
   * (Section 3.7) to find schedule information that lives on a later slide rather than the cover
   * image or caption. Never displayed in any UI, never durably re-hosted (Architecture Spine
   * AD-12/AD-13 — distinct from `imageUrl`'s re-hosting treatment). Absent/empty for non-carousel
   * posts.
   */
  additionalImageUrls?: string[];
  /**
   * The URL of the video in the post, if any (e.g. an Instagram Reel/clip). When present, the
   * event details view prioritizes video playback over the poster image (Section 3.3.5). Not
   * re-hosted — accepted as ephemeral (Architecture Spine AD-12).
   */
  videoUrl?: string;
  /**
   * The URL the scraper adapter actually fetched this post from. For platforms scraped via a
   * proxy/mirror (e.g. Instagram via `imginn.com`), this is the proxy URL, not the original
   * platform's URL (Section 3.7).
   */
  postUrl: string;
  /**
   * The canonical original-platform URL for this post, when the scraper adapter is able to
   * determine it (e.g. derived from a post ID/shortcode shared with the proxy site). Nullable —
   * not every adapter can supply this for every post (Section 3.7).
   */
  originalPostUrl?: string;
  /**
   * The timestamp the post was published on the platform (added 2026-10-02; documents the
   * pre-existing `posts.published_at` database column). The event-detail source-post entries
   * (Section 3.3.3, FR114) use it to render each linked post's locale-aware posted-at time.
   */
  publishedAt: string;
  /**
   * True if the post has already been processed and an event has been extracted.
   */
  isExtracted?: boolean;
  /**
   * Where the post is in extraction (added 2026-10-16, Section 3.10): `PENDING`, `QUEUED`, `EXTRACTING`,
   * `ATTEMPT_FAILED` (added 2026-11-10; a failed attempt is on record and no job is running),
   * `PROMOTED` (produced at least one event) or `NOT_EVENT`. Derived, never edited: from `isExtracted`,
   * whether the post holds a live queue slot, whether processing has started, whether a failure is on
   * record, and whether it yielded an event. Only `PENDING` and `ATTEMPT_FAILED` posts can be selected.
   */
  extractionStatus: 'PENDING' | 'QUEUED' | 'EXTRACTING' | 'ATTEMPT_FAILED' | 'PROMOTED' | 'NOT_EVENT';
  /** The reason code of the last failed attempt (added 2026-11-10); null when none is on record. */
  extractionFailureReason?: string | null;
  /** When the automatic retry is due (ISO 8601); null when none is scheduled. */
  extractionNextAttemptAt?: string | null;
  /**
   * The ID of the `SocialMediaAccountProfile` (Section 4.5) whose subscription/scrape job
   * triggered this post's ingestion — the *scraping-source* account, which is not always
   * the post's actual publisher (a repost/native-collab post can surface under a different
   * account's feed than the one that authored it; added clarification 2026-09-18,
   * `bmad-correct-course`, FIND-022 — this field's persisted meaning is unchanged, only
   * this comment was corrected). See `PostAccountAssociation` (Section 4.7a) for the
   * verified publisher/coauthor identities, added by Epic 3's FIND-022 stories (3.13-3.19).
   */
  accountId: string;
  /**
   * The hashtags attached to the post, as returned by the scraper adapter
   * (added 2026-08-28). Used for `#`-prefixed hashtag search (Sections 3.1,
   * 3.7); may also inform AI extraction as a secondary location/category
   * signal in a future pass.
   */
  hashtags?: string[];
  /**
   * How AI extraction grouped this post's content into events (added 2026-10-01, FR113, AD-30).
   * `single-event`: one event. `program-lineup`: one event with several schedules.
   * `dependent-stages`: one event whose stages depend on each other (e.g. audition → final).
   * `separate-events`: several distinct events. `roundup`: a list of events by many organizers.
   * Absent until the post has been extracted. The model's free-text rationale for the grouping is
   * never persisted. Grouping rules: Section 3.7, Multi-Event Posts.
   */
  groupingReason?: 'single-event' | 'program-lineup' | 'dependent-stages' | 'separate-events' | 'roundup';
  /**
   * The number of events created from this post by extraction (added 2026-10-01, FR113, AD-30).
   * Absent until the post has been extracted; `0` when extraction found no event (items skipped
   * for a missing date or location do not count).
   */
  extractedEventCount?: number;
}
```

### 4.7a. PostAccountAssociation Interface

```typescript
/**
 * One (post, account) role association — the normalized replacement for treating
 * `Post.accountId` as a post's sole identity (added 2026-09-18, `bmad-correct-course`,
 * FIND-022; see Epic 3 Stories 3.13-3.19). A post may have zero-or-more `COAUTHOR`
 * associations, exactly one `PUBLISHER` (or `PUBLISHER_UNKNOWN` for pre-migration/legacy
 * rows, Story 3.15) association, and exactly one `SCRAPING_SOURCE` association (may equal
 * the publisher). Never inferred from vendor producer-array order — always read from each
 * vendor's explicit role-bearing fields (Story 3.13).
 */
interface PostAccountAssociation {
  id: string;
  postId: string;
  /**
   * The ID of the associated `SocialMediaAccountProfile` (Section 4.5).
   */
  accountId: string;
  role: 'PUBLISHER' | 'COAUTHOR' | 'SCRAPING_SOURCE' | 'PUBLISHER_UNKNOWN';
  /**
   * Which vendor/run surfaced this association — retained for moderation/analytics
   * queries, not just for the account-filtering path (Story 3.18).
   */
  discoverySource?: { vendor: string; runId?: string };
  createdAt: string;
}
```


**User & Personalization**

### 4.6. UserLocationPreference Interface

```typescript
/**
 * Represents a user's saved location preference.
 */
interface UserLocationPreference {
  /**
   * A unique identifier for the location preference, generated automatically as a UUID by the PostgreSQL database.
   */
  id: string;
  /**
   * The ID of the user who owns this preference.
   */
  userId: string;
  /**
   * A human-readable name for the location (e.g., "Home", "Work").
   */
  name: string;
  /**
   * The geographical coordinates of the location.
   */
  coordinates: Coordinates;
  /**
   * The search radius, Stored in meters for processing, displayed in kilometers (e.g., between 1 and 50).
   */
   radius: number; // 
  /**
   * Timestamp of a soft-delete (AD-8). Deleting sets this instead of removing the
   * row, so the Soft Delete with Undo pattern (EXPERIENCE.md) can reverse an
   * already-committed delete within its undo window.
   */
  deletedAt?: string;
}
```


### 4.8. User Interface

```typescript
enum UserTier {
  CONTRIBUTING_USER,  // BYOK, Phase 1 (Section 6)
  FREE_USER,          // managed key pool, Phase 2 (Section 6)
}

enum UserRole {
  USER,
  MODERATOR,          // assigned manually via the database for MVP (Section 3.9.3)
}

/**
 * Represents a platform user. `id` mirrors the Supabase Auth user ID (1:1) —
 * this interface holds the app-domain profile data that Auth itself doesn't own.
 */
interface User {
  id: string;
  email: string;
  displayName?: string;
  tier: UserTier;
  role: UserRole;
  /**
   * Fallback timezone used for event timezone inference when location-based
   * lookup is unavailable or ambiguous (Section 3.7, "User's Timezone").
   */
  timezone?: string;
  /**
   * The user's preferred locale.
   */
  locale?: string; // 'en' | 'id' (Section 5, Internationalization)
  createdAt: string;
}
```


### 4.9. Subscription Interface

```typescript
/**
 * Join entity representing a user's subscription to a `SocialMediaAccountProfile`
 * (Section 4.5). A single account can have many subscribing users (Section 3.7).
 * **(Amended 2026-11-02, FR122)** While a subscribe job (Section 3.18) is still running, the
 * subscription holds a reserved slot that counts toward the cap (Section 6); how the reservation
 * is stored is decided with the job engine (Story 10.3), not here.
 */
interface Subscription {
  id: string;
  /**
   * The ID of the subscribing `User` (Section 4.8).
   */
  userId: string;
  /**
   * The ID of the `SocialMediaAccountProfile` (Section 4.5) being subscribed to.
   */
  accountId: string;
  createdAt: string;
  /**
   * Timestamp of a soft-delete. Unsubscribing sets this instead of removing the row,
   * preserving history for quota/fairness accounting (Section 3.7).
   */
  deletedAt?: string;
}
```


### 4.10. Favorite Interface

```typescript
/**
 * Join entity representing a user's favorited event (Section 3.2.1). Unique per
 * (userId, eventId).
 */
interface Favorite {
  id: string;
  /**
   * The ID of the `User` (Section 4.8) who favorited the event.
   */
  userId: string;
  /**
   * The ID of the favorited `EventInfo` (Section 4.1).
   */
  eventId: string;
  createdAt: string;
  /**
   * Timestamp of a soft-delete. Un-favoriting sets this instead of removing the
   * row; re-favoriting clears it rather than inserting a new row.
   */
  deletedAt?: string;
}
```


### 4.11. CalendarEntry Interface

```typescript
/**
 * Join entity representing a single schedule a user has added to their calendar
 * (Section 3.3.1). One row per schedule, not per event, because users select
 * which specific schedules to add and the calendar view treats each `Schedule`
 * as its own clickable item (Section 3.7). Unique per (userId, scheduleId).
 */
interface CalendarEntry {
  id: string;
  /**
   * The ID of the `User` (Section 4.8) who added the schedule.
   */
  userId: string;
  /**
   * The ID of the parent `EventInfo` (Section 4.1). Denormalized from `scheduleId`
   * to support querying "all added schedules for this event" directly.
   */
  eventId: string;
  /**
   * The ID of the added `Schedule` (Section 4.4).
   */
  scheduleId: string;
  createdAt: string;
  /**
   * Timestamp of a soft-delete. Removing an event from the calendar sets this
   * instead of removing the row.
   */
  deletedAt?: string;
}
```


**Moderation & Corrections**

### 4.12. Report Interface

```typescript
enum ReportReason {
  CANCELLED,
  DANGEROUS,
  PERSONAL,
}

enum ReportStatus {
  PENDING,    // awaiting threshold (cancelled) or moderator action (dangerous)
  UPHELD,     // event soft-deleted / kept hidden
  DISMISSED,  // moderator restored the event / marked it safe
}

/**
 * Represents a user report against an event (Section 3.9.2), and its
 * moderation outcome.
 */
interface Report {
  id: string;
  /**
   * The ID of the reported `EventInfo` (Section 4.1).
   */
  eventId: string;
  /**
   * The ID of the `User` (Section 4.8) who filed the report.
   */
  reportingUserId: string;
  reason: ReportReason;
  status: ReportStatus;
  createdAt: string;
  /**
   * The ID of the moderator `User` (role = MODERATOR) who resolved the report, if any.
   */
  resolvedByModeratorId?: string;
  resolvedAt?: string;
}
```


### 4.14. DefaultLocationChangeRequest Interface

```typescript
enum DefaultLocationChangeStatus {
  AWAITING_APPROVAL, // not yet applied -- a low-confidence AI inference (Section 3.7) sits here until a moderator acts (added 2026-08-28)
  PENDING_REVIEW,
  ACCEPTED,
  REJECTED,    // a moderator rejected an AWAITING_APPROVAL request -- never applied, distinct from REVERTED below (added 2026-08-28)
  REVERTED,    // undoes a change that WAS already applied, restoring previousLocation
  SUPERSEDED,  // a later edit (by anyone) overtook this request before it was reviewed — not actionable (added 2026-08-24)
}

enum DefaultLocationChangeSource {
  USER,          // a subscriber explicitly set or edited the value
  AI_INFERENCE,  // the system inferred it automatically (Section 3.7 AI-Assisted Location Inference) — added 2026-08-24
  MODERATOR,     // a moderator directly corrected the value (Section 3.7 Moderator Override) — requires no further review — added 2026-08-24
}

/**
 * Audit and moderation-queue record for edits to
 * `SocialMediaAccountProfile.defaultLocation` (Section 4.5). For every status
 * except `AWAITING_APPROVAL`, the change has already applied on write; this
 * record is what a moderator reviews after the fact — accepting keeps
 * `newLocation`, reverting restores `previousLocation` (Section 3.7, Section
 * 3.9.3). An `AWAITING_APPROVAL` record is the exception: `newLocation` is only
 * a proposal (a low-confidence AI inference, Section 3.7) until a moderator
 * approves it (→ `ACCEPTED`, applies `newLocation`) or rejects it (→
 * `REJECTED`, never applied). A `MODERATOR`-sourced record is created already
 * resolved, never `PENDING_REVIEW` or `AWAITING_APPROVAL` (the moderator's own
 * edit is the review). Any successful edit — by a subscriber or a moderator —
 * marks every other still-`PENDING_REVIEW` or still-`AWAITING_APPROVAL` record
 * for the same `accountId` as `SUPERSEDED`.
 */
interface DefaultLocationChangeRequest {
  id: string;
  /**
   * The ID of the affected `SocialMediaAccountProfile` (Section 4.5).
   */
  accountId: string;
  /**
   * The ID of the `User` (Section 4.8) who made the change. Absent when
   * `changeSource` is `AI_INFERENCE` — an automated change has no human
   * subscriber to attribute it to. (Field made optional 2026-08-24; was
   * previously required, back when every change was a human edit.)
   */
  changedByUserId?: string;
  /**
   * Whether a subscriber or the system produced this change (added 2026-08-24)
   * — lets Moderator Tools show an AI-inferred value distinctly from a human
   * edit, since the two carry different confidence.
   */
  changeSource: DefaultLocationChangeSource;
  /**
   * The AI's confidence in this inference, 0.0–1.0 (same scale as
   * `EventInfo.confidenceScore`, Section 4.1). Populated only when
   * `changeSource` is `AI_INFERENCE`; determines whether the record starts at
   * `AWAITING_APPROVAL` (below `LOCATION_INFERENCE_CONFIDENCE_THRESHOLD`,
   * Section 3.7) or is applied immediately (added 2026-08-28).
   */
  confidenceScore?: number;
  previousLocation?: LocationDetails;
  newLocation: LocationDetails;
  status: DefaultLocationChangeStatus;
  /**
   * The ID of the moderator `User` (role = MODERATOR) who reviewed the change, if any.
   */
  reviewedByModeratorId?: string;
  reviewedAt?: string;
  createdAt: string;
}
```


**Access & Growth**

### 4.13. ApiKey Interface

```typescript
enum ApiKeyStatus {
  VALID,
  INVALID,
}

/**
 * Represents a user-contributed BYOK API key (Section 3.7, 3.11). `encryptedKey`
 * is KMS ciphertext only — decrypted in memory at call time, never logged or
 * stored in plaintext (see Section 5, Security).
 */
interface ApiKey {
  id: string;
  /**
   * The ID of the owning `User` (Section 4.8).
   */
  userId: string;
  /**
   * The external AI service this key belongs to (e.g. "gemini"). A string rather
   * than an enum so the Adapter pattern (Section 5) can add providers without a
   * schema migration.
   */
  provider: string;
  encryptedKey: string;
  status: ApiKeyStatus;
  /**
   * Consecutive invalid-key attempts. Reset to 0 on successful extraction;
   * triggers a notification at the configurable threshold `N` (default 5, Section 3.7).
   */
  consecutiveInvalidAttempts: number;
  /**
   * Internal usage count for the current billing cycle, feeding the Tier 2
   * round-robin fairness algorithm (Section 3.7).
   */
  usageCountCurrentCycle: number;
  billingCycleResetAt: string;
  createdAt: string;
}
```


### 4.15. AccountVote Interface

```typescript
/**
 * Join entity representing one user's vote for a `SocialMediaAccountProfile`
 * (Section 4.5) they'd like to see subscribed (Section 3.13). Unique per
 * (userId, accountId). A vote is not evidence of extraction — accounts remain
 * unscraped, and therefore uncategorized, until an actual `Subscription`
 * (Section 4.9) exists for them.
 */
interface AccountVote {
  id: string;
  /**
   * The ID of the voting `User` (Section 4.8).
   */
  userId: string;
  /**
   * The ID of the voted `SocialMediaAccountProfile` (Section 4.5).
   */
  accountId: string;
  createdAt: string;
  /**
   * Timestamp of a soft-delete. Withdrawing a vote sets this instead of
   * removing the row, consistent with the project's soft-delete convention
   * (AD-8); re-voting clears it rather than inserting a new row.
   */
  deletedAt?: string;
}
```


### 4.20. AccountClaim Interface (added 2026-09-11, Section 3.17)

```typescript
enum AccountClaimStatus {
  PENDING_VERIFICATION, // verificationCode issued, not yet confirmed present in the account's bio
  VERIFIED,             // code confirmed; claimingUserId is now this account's verified owner
  EXPIRED,              // codeExpiresAt elapsed before the code was confirmed -- an abandoned claim
  REJECTED,             // a moderator determined the claimant does not own the account, before verification
  REVOKED,              // a previously VERIFIED claim was later overturned by a moderator (a contested claim)
}

/**
 * Records one user's attempt to verify ownership of a `SocialMediaAccountProfile`
 * (Section 4.5) via the bio-code challenge described in Section 3.17. At most one
 * `VERIFIED` AccountClaim exists per `accountId` at a time -- a newly `VERIFIED`
 * claim for an already-claimed account first requires the prior claim to be
 * `REVOKED` via moderator review (Section 3.17, Contested Claims).
 */
interface AccountClaim {
  id: string;
  /**
   * The ID of the claimed `SocialMediaAccountProfile` (Section 4.5).
   */
  accountId: string;
  /**
   * The ID of the `User` (Section 4.8) attempting or holding the claim.
   */
  claimingUserId: string;
  /**
   * System-generated, unique per attempt. The claimant adds this to the
   * account's public bio/description on the platform for verification.
   */
  verificationCode: string;
  status: AccountClaimStatus;
  /**
   * End of the `PENDING_VERIFICATION` window, `CLAIM_VERIFICATION_WINDOW_HOURS`
   * (default 24, Section 3.7 Note) after `createdAt`. Reaching this while still
   * `PENDING_VERIFICATION` moves the claim to `EXPIRED`.
   */
  codeExpiresAt: string;
  verifiedAt?: string;
  /**
   * The ID of the moderator `User` (role = MODERATOR) who resolved a
   * `REJECTED` or `REVOKED` claim, if any (Section 3.17, Contested Claims).
   */
  resolvedByModeratorId?: string;
  resolvedAt?: string;
  createdAt: string;
}
```


**Distribution & Filtering**

### 4.16. Widget Interface

```typescript
enum WidgetDisplayMode {
  CARD,
  CALENDAR,
}

enum WidgetTheme {
  DARK,
  LIGHT,
}

/**
 * Represents a saved, embeddable widget configuration (Section 3.14). A widget
 * is a persisted entity with a stable `id` — not filters serialized into a URL —
 * so an embedder's snippet keeps working, and picks up config changes
 * automatically, without ever being re-pasted. `EmbedDomain` (Section 4.17)
 * whitelists are scoped per-widget, not per-owner, so one user's widgets can
 * carry independent embedding restrictions.
 */
interface Widget {
  id: string;
  /**
   * The ID of the `User` (Section 4.8) who owns this widget.
   */
  ownerUserId: string;
  /**
   * The filter combination this widget renders. Uses the shared
   * `EventFilterInput` shape (Section 4.18) — the same typed structure
   * FilterHub's manual controls and AI Event Filters (Section 3.15) use,
   * rather than an untyped, unvalidated bag of fields.
   */
  filters: EventFilterInput;
  displayMode: WidgetDisplayMode;
  theme: WidgetTheme;
  createdAt: string;
  /**
   * Timestamp of a soft-delete (AD-8). A soft-deleted widget's public route
   * stops rendering (existing embeds show an empty/removed state) rather than
   * the row being removed outright, so a moderation/audit trail survives.
   */
  deletedAt?: string;
}
```


### 4.17. EmbedDomain Interface

```typescript
/**
 * A domain pattern registered as permitted to embed a specific `Widget`
 * (Section 3.14, 4.16). Checked per-request against the requesting origin to
 * set `frame-ancestors` dynamically, scoped to the widget route only.
 */
interface EmbedDomain {
  id: string;
  /**
   * The ID of the `Widget` (Section 4.16) this pattern applies to. Ownership
   * for management purposes flows through `Widget.ownerUserId` — this
   * interface does not separately track who registered the pattern.
   */
  widgetId: string;
  /**
   * Either an exact hostname (e.g. "app.acmecorp.com") or an explicit
   * wildcard pattern (e.g. "*.acmecorp.com") the registrant typed on
   * purpose — registering a bare domain never implicitly covers its
   * subdomains. Wildcard patterns are validated against a Public Suffix List
   * at registration time and rejected when they'd cover a shared-hosting
   * domain (e.g. "*.vercel.app"), since that would whitelist every unrelated
   * tenant on that platform, not just the registrant's own site. Matched
   * against the embedding page's Origin (falling back to Referer).
   */
  pattern: string;
  createdAt: string;
  /**
   * Timestamp of a soft-delete. Deregistering a pattern sets this instead of
   * removing the row, consistent with the project's soft-delete convention
   * (AD-8); the widget route's domain check excludes soft-deleted rows.
   */
  deletedAt?: string;
}
```


### 4.18. EventFilterInput Interface

```typescript
enum DateAnchor {
  TODAY,
  THIS_WEEK,
  THIS_MONTH
}

enum DateOffsetUnit {
  DAY,
  WEEK,
  MONTH
}

enum DayOfWeek {
  MON, TUE, WED, THU, FRI, SAT, SUN
}

/**
 * "Happening now" / "upcoming" status (Section 3.12, Architecture Spine AD-20).
 * Pre-existing field, newly also prompt-extractable (Section 3.15, FR98-FR103).
 */
enum TemporalFilter {
  TODAY,
  UPCOMING
  // PLANNED (Epic 11, Story 11.22): NEXT_7_DAYS (today to today + 6, ended
  // schedules excluded, the viewer's day). Not yet built. UPCOMING stays
  // with its meaning for saved AI filters and the API (FR140).
}

/**
 * A closed, composable date-range expression — e.g. {THIS_WEEK, +1, WEEK}
 * for "next week". Resolved fresh against the current date whenever the
 * filter is applied; never stored or matched as a frozen absolute date.
 * `spanAmount`/`spanUnit` optionally widen the resolved window further
 * (added 2026-10-15, FR98-FR103) — e.g. {TODAY, 0, DAY, spanAmount: 7,
 * spanUnit: DAY} for "next 7 days".
 */
interface DateRangeFilter {
  anchor: DateAnchor;
  offsetAmount: number;
  offsetUnit: DateOffsetUnit;
  spanAmount?: number;
  spanUnit?: DateOffsetUnit;
}

/**
 * Either proximity mode (existing coordinates + radius, Section 3.3) or
 * region mode (new admin-area text match, Section 3.15) — not both at once.
 */
interface LocationFilter {
  coordinates?: Coordinates;
  radiusMeters?: number;
  /**
   * Matched against `LocationDetails.adminArea` (Section 4.3).
   */
  adminArea?: string;
}

/**
 * The shared filter shape used by FilterHub's manual controls (Section 3.1),
 * the Embeddable Widget (Section 3.14, 4.16), and AI Event Filters
 * (Section 3.15) alike — replacing what was previously an untyped,
 * per-consumer shape. Every field is optional; an empty `EventFilterInput`
 * matches the default unfiltered view (Section 3.5).
 */
interface EventFilterInput {
  accountId?: string;
  types?: EventType[];
  categories?: EventCategory[];
  keyword?: string;
  /**
   * Composes with `dayOfWeek` below (AND semantics) when both are present —
   * e.g. {THIS_WEEK, +1, WEEK} + FRI for "next week, on Fridays" — unlike
   * `LocationFilter`'s two modes, which are mutually exclusive.
   */
  dateRange?: DateRangeFilter;
  /**
   * One or more weekdays (added 2026-10-15, FR98-FR103 — was a single
   * DayOfWeek before this amendment). "Weekends" = [SAT, SUN]; "weekdays" =
   * [MON, TUE, WED, THU, FRI]. Composes with dateRange above (AND semantics)
   * exactly as a single value already did.
   */
  dayOfWeek?: DayOfWeek[];
  location?: LocationFilter;
  /**
   * Matched against `LocationDetails.venueType` (Section 4.3).
   */
  venueType?: string;
  /**
   * Exact-text match against `Schedule.ticketPrice` for locked-vocabulary
   * "free"/"gratis" phrasing (Section 3.15) — not a numeric price threshold.
   */
  isFree?: boolean;
  /**
   * Ongoing/upcoming status (Section 3.12, AD-20) — newly also
   * prompt-extractable (Section 3.15, FR98-FR103).
   */
  temporalFilter?: TemporalFilter;
}

/**
 * Boolean, nested composition of EventFilterInput's locked fields (Section
 * 3.15, FR98-FR103, added 2026-10-15). Groups compose with AND/OR; NOT wraps
 * a single leaf or group and is null-inclusive (an event with no value for
 * the negated field is kept, not excluded). Bounded to depth 3 and 12 total
 * nodes. Leaves use the same locked field names as EventFilterInput, except
 * location, which splits into two mutually-exclusive leaf kinds —
 * locationProximity / locationAdminArea — since OR can place proximity and
 * admin-area in separate branches, which EventFilterInput's single
 * `location` object cannot express (see filter-vocabulary.md). A flat
 * EventFilterInput is always a valid, implicit AND-of-leaves FilterNode and
 * compiles to identical results — nothing that predates this amendment is
 * migrated or behaves differently.
 */
type FilterNode = FilterGroupNode | FilterNotNode | FilterLeaf;

interface FilterGroupNode {
  op: 'AND' | 'OR';
  children: FilterNode[];
}

interface FilterNotNode {
  op: 'NOT';
  child: FilterNode;
}

/**
 * One leaf per locked field (Section 3.15). `field` is one of: accountId,
 * type, category, keyword, dateRange, dayOfWeek, locationAdminArea,
 * locationProximity, venueType, isFree, temporalFilter — see
 * filter-vocabulary.md for the exact value shape of each.
 */
interface FilterLeaf {
  field: string;
  value: unknown;
}
```

> At the GraphQL layer, `FilterNode` is carried by a generic `op`/`children`/`child`/`field`/`value` input/output pair (the same flat-recursive encoding `EventQueryConditionInput` already uses, since GraphQL has no input-union type) — see `events.graphql`. A saved AI filter or Widget carrying an expression persists as `{version: 2, expression: FilterNode}` in its existing `jsonb` column; a flat-shaped save stores the plain `EventFilterInput` object exactly as before, with no `version` key, so every pre-existing row is unaffected.


### 4.19. AIEventFilter Interface

```typescript
/**
 * A saved AI Event Filter (Section 3.15), reachable from the "My AI Filters"
 * list page. Has no dedicated edit UI — the only way to change one is to
 * re-prompt and save the newly resolved filter over it.
 */
interface AIEventFilter {
  id: string;
  /**
   * The ID of the `User` (Section 4.8) who owns this saved filter.
   */
  ownerUserId: string;
  /**
   * The structured filter this record resolved to.
   */
  resolvedFilter: EventFilterInput;
  /**
   * Human-readable notes for any prompt fragment that fell outside the
   * locked vocabulary (Section 3.15) — e.g. a price threshold, a floor/room
   * detail, or off-topic content — and so could not populate a field on
   * `resolvedFilter` above. Captured at extraction time because this
   * information has no other home once the fragment doesn't map to a field,
   * and is surfaced verbatim every time by the rendered summary (Section
   * 3.15), so a reloaded saved filter still shows what was excluded and why.
   */
  caveats: string[];
  createdAt: string;
  /**
   * Bumped each time the user re-prompts and this record is overwritten with
   * a newly resolved filter and caveats.
   */
  updatedAt: string;
  /**
   * Timestamp of a soft-delete (AD-8).
   */
  deletedAt?: string;
}
```

### 4.21. Job Interface (added 2026-11-02, Section 3.18)

```typescript
/**
 * The product-visible shape of a background vendor job (Section 3.18). It describes what a
 * user, a moderator and the Jobs page can see and rely on; how it is stored, and how it
 * references the vendor-run records, is the architecture decision of Epic 10, Story 10.1a.
 */
enum JobType {
  REEXTRACT_REFRESH, // Section 3.9.3, FR125
  SUBSCRIBE,         // Section 3.7, FR126
  PROFILE_LOOKUP,    // Section 3.13, open item OI-2
  CORRECTION,        // Section 3.9.1, FR128
  EXTRACT_FROM_URL,  // Section 3.9.1, FR128
  ACCOUNT_REFRESH,   // Section 3.7, FR128
  ADMIN_OPERATION,   // Section 3.9.3, FR128
  EXTRACT_SELECTED_POSTS, // Section 3.10, FR129; stays open through automatic retries
}

enum JobStatus {
  QUEUED,                // accepted, waiting for a free place (FR121); holds no place
  RUNNING,               // doing work of its own; the only status that holds a place
  WAITING,               // started; waiting for a later time or for a result from elsewhere; holds no place (FR117)
  SUCCEEDED,
  SUCCEEDED_WITH_LIMITS, // finished with what it had; always carries a reasonCode
  FAILED,
  EXPIRED,
}

/** The plain-words reasons of FR117. Extended by the story that adds a job type. */
enum JobReasonCode {
  ACCOUNT_NOT_FOUND,
  ACCOUNT_PRIVATE,
  NO_PROVIDER_REACHABLE,
  PROVIDER_OVER_QUOTA,
  ACCOUNT_TYPE_NOT_SCRAPED,
  POST_UNAVAILABLE,
  COOLDOWN,
  TIMED_OUT,
  CANCELLED,
  WAITED_TOO_LONG,         // queued past JOB_QUEUE_MAX_WAIT_MINUTES (FR121)
  SOME_POSTS_NOT_EXTRACTED, // Section 3.10, FR129
  // Added by Story 10.6 (the moderator re-extract, Section 3.9.3, FR125). The refresh reasons end a job SUCCEEDED_WITH_LIMITS
  // because the preview continued on the stored images; they also reuse COOLDOWN, NO_PROVIDER_REACHABLE, PROVIDER_OVER_QUOTA,
  // ACCOUNT_TYPE_NOT_SCRAPED, POST_UNAVAILABLE and TIMED_OUT above. When the post has NO stored caption (or is a URL not in the
  // database) a refusal ends the job FAILED instead, with the same reason, because there is nothing to preview from. A fetched caption
  // is held on the job only between the two phases and blanked when the job's preview ends (Section 5, Data Minimization).
  // A post whose stored caption the 30-day sweep blanked (Story 12.8a) is re-extracted exactly like a post with no stored caption.
  REFRESH_IN_PROGRESS,     // another request is fetching the same post right now
  REFRESH_DID_NOT_HEAL_IMAGES, // a provider answered but nothing could be saved and the stored links stay expired
  POST_NOT_FOUND,          // the stored post was deleted while the job waited (FAILED)
  CHAIN_IN_FLIGHT,         // the post's stepped extraction started while the job waited (FAILED)
  QUOTA_EXHAUSTED,         // no Gemini key left for the preview (FAILED)
  EXTRACTION_FAILED,       // the preview could not be extracted or validated (FAILED)
  VENDOR_RUN_FAILED,       // a linked vendor snapshot failed (Story 10.5)
  // Engine-internal endings (Story 10.1a). The Jobs page shows each as a generic failure, never the raw cause:
  HANDLER_ERROR,           // the job's code threw
  HANDLER_NOT_REGISTERED,  // no handler for the type in the Lambda that ran it
  HANDOFF_MISSING,         // reported a hand-off without handing off
  START_FAILED,            // the job could not be started (no function name, invoke refused)
  UNSPECIFIED,             // an ending that carried no reason (never shown as a cause)
}

interface JobAttempt {
  /** Shown to moderators only (FR123). */
  provider: 'APIFY' | 'BRIGHT_DATA';
  outcome: 'SUCCEEDED' | 'FAILED' | 'EMPTY' | 'TIMED_OUT' | 'OVER_QUOTA' | 'SKIPPED';
  budgetMs: number;
  elapsedMs: number;
  reasonCode?: JobReasonCode;
}

interface Job {
  id: string;
  type: JobType;
  /** Who started it (FR130). A user job is listed to its owner; both kinds are listed, behind a filter, to moderators. */
  trigger: 'USER' | 'SYSTEM';
  /** The user who started it. Set for a USER job, absent for a SYSTEM job. */
  ownerUserId?: string;
  /** Normalized identity of the work (a post URL or a handle). The key for reuse (FR120). */
  inputKey: string;
  status: JobStatus;
  /** The step the job is at while it runs (FR117). */
  phase?: string;
  reasonCode?: JobReasonCode;
  createdAt: string;
  finishedAt?: string;
  /** The bound by which the job must have ended (FR117). */
  deadlineAt: string;
  /** True when a vendor result arrived after the deadline and was still used (FR119). */
  completedAfterDeadline: boolean;
  /** One entry per provider considered, in order (FR118). */
  attempts: JobAttempt[];
}
```

### 4.22. RegistrationOption Interface (added 2026-11-27, Section 3.19) [Epic 12; table, `source` and `lowConfidence` BUILT by Story 12.1 (2026-12-02); the public read BUILT by Story 12.3 (2026-12-02); phone BUILT by Story 12.8 (2026-12-20); UI PLANNED]

```typescript
/**
 * BUILT by Story 12.1 (2026-12-02): the table `registration_options`, `type` (`LINK` by Story 12.1; `PHONE` and `WHATSAPP` by Story 12.8), `label`, `url`, `source`, `lowConfidence`.
 * Rules built by Story 12.1: a correction that sets `links` only removes `LINK` options whose URL is gone and never adds one; an additive enrich (stub repeat) adds none;
 * a URL longer than 2000 bytes is not an option (it stays in `events.links`).
 * BUILT (Story 12.3, 2026-12-02): the public read, `Query.registrationOptions(eventId)`, uncached, returning only safe descriptors (opaque id `ro_<uuid>`, type, safe label, destination host, masked phone, `lowConfidence`; never the URL or the number); an option carrying a number is hidden past event end + 1 day. Story 12.3a part A (2026-12-20): the descriptor also carries `destinationKind` (`DIRECT`, `SHORTENER` or `LINK_HUB`, from the destination host at read time, never stored); the visitor's caution mark is built as a component (Story 12.3a part B, 2026-12-20) and its placement is still planned (Stories 12.5a and 12.6).
 * BUILT (Story 12.8, 2026-12-20): `phoneE164` is written for `PHONE` and `WHATSAPP` options (source `CAPTION`, one-event posts), and hard-deleted at event end + 1 day, on a moderator takedown (`restoreEvent(action: DELETE)` only), on permanent delete and when a re-extract that read a stored caption no longer finds it.
 * One way to register for an event (FR131). Held apart from schedules.
 * Carries no price (prices are the event's tiers, `EventTier`, Section 4.23).
 * The public read returns safe descriptors only (opaque id, label, type,
 * destination host, masked phone); never the full URL or the number.
 */
interface RegistrationOption {
  id: string;
  eventId: string;
  type: 'LINK' | 'WHATSAPP' | 'PHONE' | 'FILE' | 'CONTACT';
  label?: string;
  /** Destination (server side only; reached through `/go/{id}`, FR132). */
  url?: string;
  /** Registration phone in E.164, never with a person's name; hard-deleted at event end + 1 day (FR133). */
  phoneE164?: string;
  /** Where the option came from: caption, image or decoded QR (FR134). */
  source: 'CAPTION' | 'IMAGE' | 'QR';
  /** Set by code when the option was read from an image. */
  lowConfidence: boolean;
}
```

### 4.23. EventTier Interface (added 2026-11-27 as `PriceTier`, renamed 2026-12-11; Section 3.19) [Epic 11: storage column BUILT by Story 11.3 (`events.price_tiers`, jsonb, migration 0106; nothing writes or reads it yet; renamed `events.event_tiers` by Story 11.4's migration, owner decision 2026-12-12); writing PLANNED: Story 11.4 (and Story 11.23 for merged events), shown by Epic 12, Story 12.6]

> **Renamed 2026-12-11 (owner decision).** `PriceTier` became `EventTier`: the kind `CATEGORY` became `VARIANT` (the name `EventCategory` is already taken), `price` became optional, tiers are written when an event has two or more tiers (the old rule wrote them only when two distinct amounts existed), and `audience` gained `VENDOR` and `SPONSOR`. Tiers come from the post-extraction call (Section 3.8) or, for a merged event, are built in code by the tier merge (Section 3.7). **(Amended 2026-12-12)** Tiers built by the merge also hold gender and age classes inside a run (participation mode `move`) and `spend` families with a package word or booth size; the classes of a competition that is not part of such a family are never tiers. Promo units without a closed-class token are not merged (accepted gap, Section 3.7). **(Round 4)** The merge can also make `VENDOR` or `SPONSOR` tiers, from vendor or sponsor package events of the same family (Section 3.7).

```typescript
/**
 * PLANNED (Epic 11, Story 11.4; display in Story 12.6): NOT YET WRITTEN.
 * Storage: the jsonb column `events.event_tiers` (added as `price_tiers` by
 * Story 11.3, migration 0106; renamed by Story 11.4).
 * A tier of an event (FR137): the same activity at another distance,
 * package, size or time window. Tiers belong to the event (stored on the
 * event, not in a table of their own), not to a registration option, and
 * are stored beside `Schedule.ticketPrice`, never instead of it. Written
 * when the event has two or more tiers; a single tier stays a plain
 * `ticketPrice`. `EventInfo.fromPrice` = the lowest positive PUBLIC amount
 * (VENDOR and SPONSOR tiers and tiers without a price never set it).
 */
interface EventTier {
  label: string;
  /** VARIANT: differs by what you take part in (distance, package, size); TIME_WINDOW: by when you buy (early bird, presale); OTHER otherwise. */
  kind: 'VARIANT' | 'TIME_WINDOW' | 'OTHER';
  audience: 'PUBLIC' | 'STUDENT' | 'CHILD' | 'MEMBER' | 'LOCAL_RESIDENT' | 'GROUP' | 'VENDOR' | 'SPONSOR' | 'OTHER';
  /** At most 80 characters. */
  conditions?: string;
  /** Absent when the post names the tier without a price (for example booth sizes). */
  price?: number;
  startDate?: string;
  endDate?: string;
  /** Set by code when the amount does not appear in the caption text (it came from the poster through the price string); false when there is no price. */
  lowConfidence: boolean;
}
```

### 4.24. EventGroup Interface (added 2026-12-11, amended 2026-12-12; Section 3.20) [PLANNED: Epic 13, Event Groups; not yet built]

```typescript
/**
 * PLANNED (Section 3.20, FR143 to FR146): NOT YET BUILT.
 * A group of different events that belong together. An event belongs to at
 * most one group (`EventInfo.groupId`); the main event of an ACTIVITY group
 * is its anchor, not a member. A group is not a merge and not a
 * schedule; dissolving it restores every member as an ordinary event.
 */
interface EventGroup {
  id: string;
  name: string;
  /**
   * ACTIVITY added 2026-12-12: the side activities of one main event. Members
   * of the logistics activity types are hidden from the Discovery list and
   * search behind an active same-account anchor (Section 3.20, FR144; computed
   * when read, behind a switch that ships off); SIDE_ACTIVITY and OTHER members
   * are never hidden.
   */
  kind: 'SERIES' | 'PROGRAMME' | 'ACTIVITY';
  /** The event the group was built around, when there is one; for an ACTIVITY group, its main event (required). */
  anchorEventId?: string;
  windowStartDate?: string;
  windowEndDate?: string;
  confidence: number;
  /** Which detector or person created it (core name, title pattern, moderator). */
  source: string;
  status: 'ACTIVE' | 'DISSOLVED';
}
```

### 4.25. ScoutFilter Interface (added 2026-12-25; Section 3.23) [PLANNED: Epic 16; not yet built]

```typescript
/**
 * PLANNED (Section 3.23, FR158 to FR160, FR164): NOT YET BUILT.
 * One saved Scout filter. Filled parts are ANDed; a user's filters are ORed.
 * At least one part is filled. There is no account part, on purpose (FR158).
 * Readable and writable only by its owner.
 */
interface ScoutFilter {
  id: string;
  userId: string;
  /** Order of the rows on the page. */
  position: number;
  types?: EventType[];
  categories?: EventCategory[];
  keyword?: string;
  /** Absent means Anytime. THIS_WEEKEND and THIS_MONTH are an assumption (FR159). */
  time?: 'TODAY' | 'NEXT_7_DAYS' | 'THIS_WEEKEND' | 'THIS_MONTH';
  /** Absent means everywhere. */
  location?: ScoutFilterLocation;
  /** The bell: the user asked for notifications about this filter. Nothing is sent yet. */
  notificationRequested: boolean;
  createdAt: string;
  updatedAt: string;
  /** Timestamp of a soft-delete (AD-8). A deleted filter does not count toward the limit; restoring one does. */
  deletedAt?: string;
}

type ScoutFilterLocation =
  /** The device position is read when the page is used and never stored on the server. */
  | { kind: 'CURRENT_POSITION'; radiusMeters: number }
  /** Follows the saved location (Section 4.6) when the user edits it. */
  | { kind: 'SAVED_LOCATION'; locationPreferenceId: string; radiusMeters: number }
  /** A place picked for this filter only. */
  | { kind: 'PICKED_PLACE'; label: string; coordinates: Coordinates; radiusMeters: number };
```

### 4.26. FeatureInterest Interface (added 2026-12-25; Section 3.23) [PLANNED: Epic 16; not yet built]

```typescript
/**
 * PLANNED (Section 3.23, FR165): NOT YET BUILT.
 * A user's request to be told when a coming-soon feature is built. At most one
 * per user and feature. Readable and writable only by its owner.
 */
interface FeatureInterest {
  userId: string;
  /** Stable id, the same as in the analytics events, e.g. `scout_extra_filter`, `scout_filter_notification`. */
  featureId: string;
  createdAt: string;
}
```

## 5. Non-Functional Requirements

### Performance
*   **Page Load Time (PLT):** Event discovery page should load in under 2 seconds on a standard 4G connection.
*   **Time to Interactive (TTI):** Key interactive elements, like the search bar and filters, should be interactive within 1.5 seconds.
*   **API Response Time:** 95% of API calls should complete in under 500ms.
*   **`Query.events` (`getEvents`) is the highest-traffic endpoint in the system** (added 2026-09-15) — it is the single shared query backing Discovery, Feed, Favorites, and every calendar view, so its per-request cost is multiplied across the whole app rather than isolated to one screen. It **must** be held to a stricter budget than the general 500ms API target above, and any change to it or its field resolvers requires an explicit query-count/cost check (see `project-context.md`'s "Database & Performance" section for the current known N+1 hotspots to fix before this endpoint scales further). **(Amended 2026-12-25, FR162, FR163)** **[PLANNED: Epic 16; not yet built]** The start-time sort key and Scout's OR of up to three filters need that check, and opening Scout with a valid cache must not run the search.

### Accessibility (added 2026-11-27)
*   **Conformance Target:** WCAG 2.2 Level AA for the main navigation bar, the event list (including its filters, buttons and popups) and the event detail (including its "More actions" menu, add-to-calendar dialog, report dialog and correction dialog). Other screens follow in later stories; until a screen is listed here it carries no accessibility commitment.
*   **Personalized Discovery surfaces (added 2026-12-24):** **[PLANNED: Epic 15; not yet built]** the History page, the Settings switches and reset, the "Not interested" control with its Undo, and pull-to-refresh meet the same target with the same three suites. Pull-to-refresh also has a button that does the same, and all new text exists in English and Indonesian.
*   **Scout surfaces (added 2026-12-25, FR157 to FR165):** **[PLANNED: Epic 16; not yet built]** the Scout page, its filter editor and location picker, the bell and the coming-soon popup meet the same target with the same three suites, and all new text exists in English and Indonesian. The bell keeps one spoken name that says which filter it belongs to, and exposes on or off as a pressed state; sighted users can tell the states apart without colour. A place can also be picked without the map (address search). Day labels are headings.
*   **Keyboard:** every function in these surfaces can be used with the keyboard alone, with a visible focus indicator, no keyboard trap, and focus moved into a dialog or menu when it opens and returned to the control that opened it when it closes.
*   **Names, Roles and States:** every control has an accessible name that contains its visible text; a toggle's on or off state, an expanded menu, the current page in the navigation and a loading state are exposed to assistive technology, never by colour or icon fill alone.
*   **Target Size and Contrast:** controls are at least 24 by 24 CSS px, and the project standard for touch controls is 44 px; text and interface colours meet the contrast ratios of WCAG 2.2 AA through the design tokens.
*   **Verification:** three automated suites run in the unit test suite for each listed surface: an axe-core check (WCAG 2.0, 2.1 and 2.2 A and AA rules, no violations), a keyboard suite (Tab order, Enter, Space, arrow keys and Escape, focus moved into and returned from popups) and a virtual screen-reader suite (what would be spoken: names, roles, states, headings). In addition, a real-browser axe run (Playwright, desktop and phone, light and dark theme) judges contrast and target size on the painted pages, a unit test checks the contrast of the design tokens, and lint enforces the `jsx-a11y` rules on the covered surfaces of `packages/ui` and `apps/web`. All of this runs in CI. None of it proves conformance: axe finds only part of the failures, focus order and visible focus are not machine-checked, and the screen reader is a simulation. A person must therefore also do a keyboard-only pass and a pass with a real screen reader (NVDA, JAWS or VoiceOver) before a release that changes these surfaces. FestDaily makes no "WCAG compliant" statement until that manual audit has been done and recorded. Status on 2026-11-27: the automated suites pass on the listed surfaces; the colour-contrast findings were fixed the same day (rule 8 of project-context.md lists the changes) and the browser run reports zero contrast violations; no manual audit has been recorded.

### Scalability (MVP)
*   The system should be able to handle 100 concurrent users with a response time degradation of no more than 15%.
*   The event ingestion pipeline should be able to process 100 events per hour.
*   The architecture should be designed to be horizontally scalable to accommodate future growth.

### Reliability
*   **Uptime:** The service should have 99.9% uptime (max ~43 minutes of downtime per month).
*   **Error Rate:** Server-side error rate should be below 0.5%.

### Background Jobs (added 2026-11-02, Section 3.18)
*   **Start Latency:** starting a job returns its identifier in under one second, however slow the vendor is (FR116).
*   **Bounded Time:** every job attempt runs inside a deadline (about 150 seconds, within the worker's 300-second limit), and a sweep ends every job past its bound, so none stays Running and none is dropped silently (FR117).
*   **Vendor Trouble Is Recorded, Never Raw:** a vendor outage, a quota refusal or a late delivery produces a recorded fail-over or a recorded reason (FR118, FR119), never an unhandled error shown to the user.
*   **Data Minimization:** a job keeps no post caption. (The one bounded exception, owner decision 2026-11-12: a re-extract of a post whose caption is not stored, or of a URL, holds the fetched caption on its job for the minutes between its refresh and its preview, and blanks it when the preview ends, however it ends; a sweep removes any that remain.) A re-extract preview held on a job is cleared once its apply window has passed (Section 3.9.3), and the image links a refresh saves are hotlinks, never durable copies (Section 3.16).
*   **Accessibility and Language:** every job state change is announced to assistive technology, and all job copy exists in English and Indonesian (FR123).

### Usability
*   **Task Completion Rate:** At least 90% of users should be able to add an event to their calendar in their first session without assistance.
*   **System Usability Scale (SUS):** Target a SUS score of 75 or higher.

### External API Management
*   The application relies on external APIs (e.g., Google Gemini, Geoapify) and must manage them responsibly. An Adapter pattern will be used for AI services to allow for future flexibility in swapping models.
    *   **API Key Security:** All API keys must be stored securely in environment variables and must not be committed to the source code repository, especially since the project is open source. Documentation for self-hosting should instruct users to provide their own keys.
    *   **API Key Restriction:** To minimize the impact of a potential key leak, all API keys should be restricted at the provider level wherever supported (e.g. Google Cloud Console API/application restrictions for Gemini; Geoapify's dashboard domain/IP referrer restrictions for the geolocation adapter).
    *   **Quota Management:** To stay within the free tier limits of external APIs like Geoapify, a caching mechanism will be implemented. Lookups for the same location will be served from the cache to minimize redundant API calls.

### AI Extraction Quality
*   All AI-driven event extractions must produce a `confidenceScore` along with the `EventInfo` data. Events with a score below a defined threshold will be automatically flagged for human review to ensure data quality.
*   **Replay Release Gate (FR141) [Epic 11: seam built (Story 11.1); first release gated by the POC gates; fingerprint ratchet Story 11.4; gate tool Story 11.2, built 2026-12-22, no live run yet]:** Every change to the extraction prompt or response schema passes a replay gate before release: interleaved A/B on real posts with images, six or more runs, events and schedules counted against production; a fresh, never-read caption set per release, with labels written before the composer output is read. Pass criteria (owner, 2026-11-26): the new arm loses events or schedules on no gate post more often than the production arm on the same post; first-look composer precision on that release's fresh set is not worse than the previous release on its own fresh set (the first release with the no-limit composer sets a new baseline); zero output-cap hits. Reported each release, not gated: performer and prize variance; ticket prices visible on the images of 40 fresh posts read by eye that the extraction did not return (two or more trigger the images variant of the tier call, backlog IDEA-261124-ofm; a price label on a single product is not a ticket price); events with a missing or extra tier on multi-event posts; the core event name inside the merged call; **(amended 2026-12-11)** the `EventTier` tier part and the `registrationAudience` field of the post-extraction call are gated like any schema change (without a passed `registrationAudience`, vendor-only events are found by the code title rule of FR136 item 7 alone); **(amended 2026-12-12)** so is the per-event `participationMode` field of that call (Section 3.7, Tier Merge). **(Round 4, gate result of the post-extraction call v4)** Accepted by the owner; prompt v4 is **frozen** unchanged (no v5). On a fresh blind set, two runs: the hide-type guard passed (0 of 64 non-logistics posts read as a hideable activity type in both runs; logistics recognised 14 of 14, exact type 14 of 14); the wrong-merge guard passed on the fictional set with the same-place condition (0 wrong merges in both runs); the competition guard **failed** on 1 of 12 (one competition post read `spend`), recorded as failed and closed by the contest-word rule (Section 3.7). Mode accuracy 53 of 60 strict (88%), 56 to 57 of 60 with acceptable alternatives; run-to-run stability: mode 75 of 78, `activityType` 76 of 78, `coreEventName` 75 of 78. Coverage: on 78 fresh real single-event posts, `registrationAudience` was `PUBLIC` in 156 of 156 runs (no false vendor or sponsor flag); the tier list was measured on 11 run-type posts (8 of 11 as expected; the 3 misses had no prices in the caption, an accepted gap). **Not validated on fresh real posts:** vendor recall (no unused vendor-call posts exist; an earlier replay on previously seen posts found 10 of 10) and a vendor or sponsor tier with a stated price (fictional posts only). The residual risk is closed by code rules (same place, age and gender class tokens, contest-word rule, vendor or sponsor counted as `spend`), not by a prompt change, so those rules need no further replay gate as long as the prompt text and schema stay identical. The tier merge (Section 3.7, code only) goes on only after its shadow run shows zero wrong merges in a sample labelled before the log is read; the activity hiding switch (Section 3.20) keeps its own blind check; and, for QR decoding (Story 12.2), the AI-processor peak memory with and without decoding (at most +10% and below 80% of the configured memory). **First release (amended 2026-12-12, owner decision):** the first production release of the main prompt RC and of the post-extraction call v4 with the per-event tier call v3 is gated by the POC gates (findings 12.17 and 12.24); no second gate run is required for it. From that release on, a fingerprint ratchet fails when the system text, the response schema, the model ID or `maxOutputTokens` of any of the four calls differs from the fingerprint recorded by the last passed gate, so any later prompt or schema change fails until the gate is run. The gate tool (Story 11.2) is built (2026-12-22; local, run by the owner) and prints the new fingerprint and the gate reference for the story that changes a prompt.

### Security

*   **Scraped-Content Personal Data (Indonesia PDP Law / GDPR):** Data extracted from third-party social posts must be minimized per Section 3.16 and the field-level rules in Section 4 (`EventInfo.hasPrivateContact`, `Schedule.performers`, `SocialMediaAccountProfile.profileImageUrl`/`isImageStorageOptedIn`). Two rules not yet enforced anywhere in the pipeline, tracked as open build items in epics.md: (1) a children's-data keyword filter that prevents an individual minor's name from ever being written to the database (not merely hidden at display), with a separate, non-self-service exception path for verified schools/studios; (2) vendor confirmation from Apify and Bright Data, in writing, that their Instagram scraping operates logged-out against public data only — the favorable Meta v. Bright Data legal comparison this product currently relies on depends on that being true, not just structurally plausible from the adapter code. **[BUILT by Story 12.8; raw-caption blank BUILT by Story 12.8a]** One bounded exception to discarding private contact: a phone the organizer published for registration is kept in its registration option, as E.164, and hard-deleted at event end + 1 day (Section 3.16, FR133); the raw caption of a post is blanked 30 days after the last linked event ends (Story 12.8a); the unpurged `unprocessed_scraper_payloads` copy stays open (BUG-261220-zhp).
*   **Public-Accounts-Only Scraping Scope (added 2026-10-06):** FestDaily only allows subscribing to **public** social media accounts, so every scrape is intended to target a public account and its publicly visible posts; private accounts are not meant to be subscribed to or scraped. **Enforcement gap:** the subscribe path does not yet check whether an account is private, so today this is product intent backed only by logged-out scraping returning nothing for private accounts (tracked as FIND-079). **(Amended 2026-11-02)** The subscribe job (Section 3.7, FR126) checks that the account is public and ends with that reason when it is not, which closes this gap once it is built (Story 10.7). The data therefore stays the account owner's own public content, and the scraping-method confirmation above (logged-out, public data only) is consistent with product scope rather than an additional restriction on it. The vendor confirmation is a statement about *how* Apify and Bright Data collect (logged-out, public only), not about who owns the data; account-owner and data-subject protections remain the field-level rules in the first bullet above.
*   **AI Vendor Data Use (added 2026-10-04):** Google's Gemini API terms let it use content submitted through *unpaid* keys, including images, to improve its products, with possible human review; paid keys are not used that way. FestDaily's extraction keys include subscribers' own keys whose billing tier is not verified, so a bystander's face must not reach the vendor unblurred by default (Section 3.16, FR115). Whether to verify or require a paid tier at key setup is tracked separately (FIND-066). **Business-model note (2026-10-12):** the BYOK design itself is under legal and business-model review (platform-paid vs user-paid vs hybrid; the business plan currently assumes platform-paid extraction, this PRD is built on BYOK), tracked as CC-032. Apify has indicated user-contributed scraping tokens are acceptable only when used for accounts that user follows (Story 3.4b, reopened, still gated); no Gemini-side confirmation exists. Nothing in this PRD changes until that decision is made.
*   User data and privacy must be protected with industry-standard security measures. When BYOK Gemini API keys are used server-side for event data extraction, they will be securely stored and managed with robust encryption and access controls. Your personal, identifiable data (event preferences, saved locations, calendar and favorite selections, account details) is used solely to personalize your experience within the app; we do not spam your calendar, and we do not sell personal data to third parties. Crucially, our 'add to calendar' feature works one-way, simply adding selected events to your calendar without accessing its existing content. We absolutely do not read your personal calendar content.
*   **Private vs. Sellable Data Boundary:** A distinct, non-identifiable category — aggregated, anonymized usage and interest data (e.g. category/event-type demand trends, regional favorite/calendar-add volume) — is not subject to the "we do not sell personal data" commitment above and may be shared or sold to city tourism boards, venues, and local partners as part of the platform's monetization strategy (Section 6). This is permitted only when the data is reduced to the same k-anonymity standard already established by the vote list's "Near Me" ranking (Section 3.13): bucketed to city/province granularity, never raw coordinates, suppressed entirely for any region with fewer than 5 distinct contributing users, and with no path back to an individual account. Any future sellable-data product must be validated against this standard before launch.
*   **Widget Embedding:** The embeddable widget (Section 3.14) is served from a dedicated route with a dynamically-scoped `frame-ancestors` policy limited to registered domain patterns (Section 4.17), validated against a Public Suffix List at registration time to prevent whitelisting a shared-hosting domain — the rest of the application's framing protection is unaffected. **Built (Story 17.3, 2026-12-29):** every page except the widget route sends `frame-ancestors 'self'` from the Next configuration; the widget route sends none, so it is embeddable anywhere until the per-widget domain list is built, which stays planned (backlog `FIND-261229-v5f`).
*   **First-Party Link Endpoint (FR132, FR133) [Story 12.4 built; Story 12.10 part A (API: the reveal and the budget on `/go/` for number destinations) built 2026-12-20, its web half built 2026-12-21 (Story 12.10 part B); Story 12.10 part A2 (API) adds a nullable `retryAfterSeconds` to the `RATE_LIMITED` answer of `resolveOutboundLink`]:** `/go/{opaqueId}` is not an open redirect: it accepts only an opaque option or event-link id, never a URL; it checks a scheme allow-list (`https`, `wa.me` over https, `tel`), a host blocklist that applies at once to every event (past ones included), and a kill switch per option or link; an unknown, expired or blocked id answers a first-party page, not a redirect. A phone number is revealed only on a user action, through a public POST with a per-IP rate limit.
*   **Location Data Reuse Boundary:** A user's saved/current location (Section 4.6) must never be used to label or infer a social media account's location (Section 3.13), even in aggregate — doing so would repurpose location data collected for a different, already-consented purpose (finding nearby events) and risks re-identifying an individual voter when few people have voted for an account. Location may only be used as a per-viewer ranking weight. It is not persisted, with one exception **(amended 2026-12-24, FR148)**: the personalized order built for a user's own bucket (Section 3.21) may be stored for that user. The bucket holds no coordinates and no location name, the browser location is still never stored, and the bucket is deleted when personalization is turned off or reset. The ban on labelling or inferring an account's location is unchanged. **(Amended 2026-12-25, FR159)** **[PLANNED: Epic 16; not yet built]** A second exception: a place the user picks for a Scout filter is stored with that filter, for its owner only, and is deleted with it: a soft delete first, removed for good 30 days later `[ASSUMPTION]`. It is used only to match that user's events.
*   **Personalization Data (FR149, FR153):** **[PLANNED: Epic 15; not yet built]** Law 27/2022 lists health data as **specific** personal data (Article 4(2)) and religion as **general** personal data (Article 4(3)) (corrected 2026-12-27). Personalized Discovery derives neither; it keeps the religion and holiday categories neutral and leaves subscriptions out (Section 3.21). Compliance has **not** been reviewed by counsel. By owner decision of 2026-12-27 the feature is turned on at launch with explicit opt-in (FR168); the review stays an open item (FIND-261227-skw).
*   **Scout Data (FR158, FR163, FR165):** **[PLANNED: Epic 16; not yet built]** filters can show where a user lives and what they are interested in. Filters and feature requests are readable only by their owner, never part of sellable data, and follow the account's own deletion rule. Filter contents, places and positions never go to analytics, to logs or into a page address, and the filter rows, the editor and the location picker are blocked from session replay and automatic capture.

### Data Backfills (FR142) [PLANNED: Epic 11, Story 11.16 (pins); BUILT: 11.15 (caption re-read, local; the production run is the owner's step), 11.11 (stored data and sweep; the production run is the owner's step) and 11.13 (highlight recompute)]
*   Backfills, re-geocoding and recompute sweeps touch **active** events only (still running or upcoming in the schedule's own time zone; an event is active when at least one of its schedules is). Past events are left as they are, including their pins and their stored card highlight. Moderator edits are never overwritten. Every data-writing backfill has a dry run, an apply step and a rollback copy, and is applied only with the owner's go-ahead and the writer credential.
*   **(Amended 2026-12-11)** The tier merge (Section 3.7) applies to new extractions only; existing events are not merged by a backfill. The `core_event_name` backfill of active events is also a prerequisite of Event Groups (Section 3.20).

### Analytics
*   The platform will use **PostHog** to collect product analytics, track user interaction events, and optionally record session replays. **(Amended 2026-12-30, FIND-261227-9k2)** Both run only after the visitor agrees on a banner (kept per browser, changeable at any time); without a yes nothing is sent, and the embeddable widget uses no analytics. This provides a modern alternative to Google Analytics, tailored for deep product usage insights, while allowing anonymization of user data to measure key performance indicators and improve the service.
*   **Discovery Impressions (FR155):** **[PLANNED: Epic 15; not yet built]** impressions with list position and source (bucket or date order); no bucket contents and no interests (Section 3.21).
*   **Coming-Soon Interest (FR165):** **[PLANNED: Epic 16; not yet built]** `coming_soon_opened`, `coming_soon_subscribed` and `coming_soon_unsubscribed`, each with `{ featureId, surface, interestScore }` and nothing about a filter or a place (Section 3.23).

### User Experience (Capacity Limits)
*   The system must gracefully inform users when they encounter temporary limitations, such as reaching the maximum number of social media account subscriptions due to current backend server capacity. Clear, actionable in-app messages will guide users and manage expectations regarding future scaling.

### Event Status Updates
*   Users are advised to independently verify event status (e.g., cancellations, rescheduling) with official organizers, as real-time tracking from diverse sources presents inherent challenges.

### Internationalization
*   For the MVP, the platform will support Indonesian and English. The layout must be designed to support both Left-to-Right (LTR) and Right-to-Left (RTL) languages to facilitate future expansion.

## 6. Monetization Strategy

FestDaily will launch with a two-phase rollout to manage costs and build a valuable data foundation before scaling. This model defines two primary user roles: `Contributing User` and `Free User`.

*   **Phase 1: Invitation-Only Beta (`contributing_user` Tier):** The initial release will be for `contributing_user`s who operate on a Bring-Your-Own-Key (BYOK) model. These early adopters provide their own API key to subscribe to any public social media account. This strategy allows us to test the core technology while these users help seed the platform with a diverse range of `Shared Public Accounts` at no AI-processing cost to the platform.

*   **Phase 2: Public Launch (`free_user` Tier):** Once a critical mass of shared accounts is established, a `free_user` tier will be introduced. These users can subscribe to a limited number of popular `Shared Public Accounts`. The platform will use a managed pool of API keys to handle processing for these shared accounts, ensuring reliability.
    *   **Subscription Cap (resolved 2026-09-11, was "e.g., 2"):** A `free_user` may hold at most `MAX_SUBSCRIBED_ACCOUNTS_FREE_USER` (default **5**, environment-variable configurable, Section 3.7 Note) active `Subscription` rows (Section 4.9) at once. "e.g., 2" was always an illustrative placeholder, never a decided requirement; **5** is adopted because it is the only value actually arrived at deliberately for this cap — via the ux-rework2 UX-gap audit that produced backlog `IDEA-008` — rather than an example figure picked when this section was first drafted. A `contributing_user` has no equivalent cap: their BYOK key's own quota is the natural limit on what they can usefully subscribe to (Section 3.7's Tier 1/Tier 2 fairness algorithm already governs shared-key contention), so 5 exists solely to bound the platform's own managed-key-pool cost for Phase 2, not to match any other tier's number.
    *   **Who the Cap Applies To (decided 2026-11-11):** Until the product has a tier model, the cap applies to every user who is not a moderator, as `IDEA-008` states; the `free_user` and `contributing_user` wording above takes effect when tiers exist. A user already above the cap keeps every subscription and cannot add another until below it, and subscribing again to an account the user already holds uses no slot. It is enforced wherever a subscription becomes active: subscribing, and restoring a removed subscription. **(Amended 2026-12-25)** While only moderators can follow accounts (Section 3.7) and moderators are exempt, the cap has nobody to apply to. The rule and its code stay for the day following opens to other users again; the two launch phases above are on hold with it.
    *   **Cap Enforcement:** Enforced server-side at subscribe time, counting the `free_user`'s active (non-soft-deleted) `Subscription` rows — not `AccountVote` rows (Section 3.13), which remain uncapped since a vote consumes no processing resources. This includes a `Subscription` to an account the user has claimed under Epic 8 (Section 3.17): claiming verifies ownership of the source account but consumes managed-key-pool extraction capacity identically to subscribing to an unclaimed account, so a claimed account's own `Subscription` row is not exempt.
    *   **Reserved Slots Count (added 2026-11-02; FR122; closes IDEA-008's cap wording):** The cap also counts **reserved slots**. A subscribe that is still running as a job (Sections 3.7 and 3.18) holds a slot from the moment it is requested, so the count is active subscriptions plus in-flight subscribes, and that total never exceeds `MAX_SUBSCRIBED_ACCOUNTS_FREE_USER`. The check and the reservation are one atomic server-side step per user account, so a second tab, another browser, another device or parallel requests cannot get past the cap: two simultaneous subscribes by a user at 4 give exactly one success. The slot is released when the job fails, expires or is cancelled, including when the user removes the account while it is still being added. A refused subscribe tells the user how many accounts are added and how many are being added, and shows the upgrade call to action below. Votes reserve nothing and stay uncapped. The moderator exemption and the absence of a cap for a `contributing_user` are unchanged; both are still bound by the concurrent-jobs limit of FR121.
    *   **Moderator Exemption:** A user with `UserRole.MODERATOR` (Section 4.8) is exempt from the cap regardless of `UserTier` — a role-based exemption covering every account they subscribe to. This is a distinct mechanism from Section 3.17's account-claim grant: a claimed-account owner's grant is scoped to the one account they verified and never touches the subscription cap, while a moderator's exemption is untied to any specific account and touches nothing but the cap.
    *   **Upgrade CTA & Analytics (added 2026-09-11):** When a `free_user` attempts to subscribe to an account that would exceed the cap, the subscribe action is blocked and an "Upgrade" call-to-action is shown in its place, in a defined "coming soon" state — no paid upgrade tier exists yet; the paid/premium features referenced elsewhere in this section remain Post-MVP. Showing the CTA fires a `subscription_cap_upgrade_cta_shown` PostHog event (`{ accountId, currentSubscriptionCount }`); clicking it fires `subscription_cap_upgrade_cta_clicked` — both following this project's existing snake_case PostHog event convention (e.g. `view_switched`, `subscription_default_location_set`). Both events also carry `reservedCount`, `cap` and `surface` (where the refusal was shown: `subscribe_dialog`, `onboarding_wizard`, `event_detail_source`, `event_detail_coauthor`, `restore` or `job_retry`), and `accountId` is sent only when the screen knows the account (never for a typed handle); `currentSubscriptionCount` is the number of subscriptions held, and none of the properties is a handle, a name or a URL (owner-confirmed 2026-11-13, Story 10.3a, show the subscription cap refusal and the upgrade call to action). **(2026-12-25)** If this call to action later moves to the shared coming-soon popup (Section 3.23, FR165), these event names stay.
    *   **Scout Filter Limit (added 2026-12-25, FR160):** **[PLANNED: Epic 16; not yet built]** a `free_user` keeps at most `MAX_SCOUT_FILTERS_FREE_USER` (default **3**) Scout filters (Section 3.23). Who it applies to follows "Who the Cap Applies To" above, the moderator exemption included. More filters, and notifications for a filter, are announced as Pro features; no Pro tier exists yet.

*   **Demand Signal (Both Phases):** The account vote list (Section 3.13) is available to any authenticated user starting in Phase 1, independent of `contributing_user`/`free_user` tier — it lets users without a BYOK key register demand for an account, and gives Phase 1 `contributing_user`s and future Phase 2 tooling a shared, ranked view of which `Shared Public Accounts` are most wanted.

*   **Core Feature Access:** The core event discovery (for non-subscription events) and management features will remain free for all users.

*   **Future Premium Features (for Event Organizers - Post-MVP):** Implement features allowing event organizers to promote their events, such as appearing at the top of event discovery pages. This will function similarly to an advertising schema, enabling organizers to target users based on their interest in event type, category, and user geolocation. To facilitate this, as part of the post-MVP monetization strategy, we will collect and may share or sell aggregated, anonymized user interest and geolocation trend data (type, category, region), governed by the Private vs. Sellable Data Boundary defined in Section 5 (Security) — never raw or re-identifiable personal data. Users will be provided with clear opt-out mechanisms and transparency regarding data usage. This feature is planned for a phase beyond the Minimum Viable Product (MVP) and will not affect the free core experience for end-users.
*   **Localized Advertising:** Non-intrusive, highly relevant advertising based on location and event type, sourced from the same aggregated, anonymized trend data — never third-party behavioral ad networks or a sale of identifiable user profiles.
*   **Partnerships:** Collaborate with city tourism boards and local businesses — including licensing the aggregated, anonymized regional interest/demand trend data (Section 5) as a standalone data product, distinct from event-organizer ad placement above.

## 7. Key Performance Indicators (KPIs)

*   **User Acquisition:** New sign-ups, weekly active users (WAU), monthly active users (MAU).
*   **Engagement:** Average session duration, events added to calendars, social sharing.
*   **Content Growth:** New events added daily/weekly, diversity of events. While aiming for high accuracy, it is important to note that a 100% real-time guarantee against all changes is challenging due to the crowd-sourced and social media-derived nature of the data.
*   **Retention:** User retention rates (7, 30, 90 days).
*   **Operational Efficiency:** System uptime, API response times, bug reports,
    *   **Social Media Image/Caption retrieval Success Rate:** Measures the success rate of obtaining image URLs and captions from social media posts.
    *   **AI Agent Call Success Rate:** Monitors the successful invocation of the AI agent, tracking failures due to issues like exhausted quotas or incorrect API keys.
    *   **Average Queue Time for Scraped Posts (Quota Related):** Measures the average time posts remain in the queue due to Gemini API quota limitations.
    *   **Cron-triggered Event Data Extraction Accuracy (vs. Manual Correction):** Measures the accuracy of event data initially extracted by automated cron jobs by comparing it against data obtained through subsequent user-triggered manual extractions (e.g., if a cron job yielded empty data that was later successfully extracted manually, or if a user marked cron-extracted data as inaccurate).
    *   **User-Initiated Report Volume:** Number of reports submitted by users, broken down by type (correction, cancelled, dangerous, personal).
    *   **Correction Application Rate:** The percentage of user-suggested corrections successfully processed and applied to event data by the AI agent or moderators.
    *   **Moderation Response Time (Dangerous Events):** Average time taken for moderators to review and act on reports of dangerous events.
    *   **Deletion Effectiveness (Cancelled Events):** Percentage of events soft-deleted after receiving 3 unique user reports for cancellation.
*   **Moderator Override Rate:** Frequency with which moderators override automated decisions or user reports (e.g., restoring a soft-deleted event, marking a dangerous event as safe).
*   **Vote-to-Subscription Conversion (Section 3.13):** Votes cast, distinct accounts voted for, and the share of voted accounts that go on to be subscribed — the vote list's core value is as a demand signal, so this measures whether it actually predicts what gets subscribed.
*   **Background Job Outcomes (Section 3.18, added 2026-11-02):** per job type, the share ending Succeeded, Succeeded with limits, Failed and Expired, the time to finish (median and 90th percentile), and the fail-over rate between providers. Counter-metric: vendor calls per job, which shows whether reuse (FR120) and the provider order are keeping vendor spend down rather than hiding failures behind retries.
*   **Widget Reach (Section 3.14):** Active registered embed domains, widget impressions, and "Powered by FestDaily" click-through rate — the widget's stated purpose is acquisition, so click-through back to the main app is the metric that validates it.
*   **Personalized Discovery (Section 3.21):** **[PLANNED: Epic 15; not yet built]** favorite and calendar-add rate per impression, by position, personalized against date order. Starting target: personalized at least 10% better (relative). Counter-metric and target: fewer than 5% of users turn personalization off. Both numbers are first guesses, to be revisited once there are enough users to measure.
*   **Scout (Section 3.23):** **[PLANNED: Epic 16; not yet built]** the share of weekly active users with at least one saved filter, and how many of them return to Scout the next week; for each coming-soon feature, the number of different users who opened the popup, who asked to be told and who withdrew. No targets yet.

## 8. Post-MVP Features

### 8.1 Map View

A map view for event discovery will be implemented after the MVP. This will include performance optimizations such as server-side clustering and a zoom-aware API to handle a large number of events.

### 8.2 Premium UI for Custom Slug

Provide premium users with a user interface to view and modify their autogenerated slug on EventInfo and Schedule resources. A custom slug replaces whichever autogenerated form the resource had (the platform-prefixed scheme for a post-sourced `EventInfo`, or the random-hex fallback for `Schedule`/a sourceless `EventInfo` -- see Section 4.1/4.4 and Architecture Spine AD-16); no fallback logic is needed to keep a resource's slug in the platform-prefixed format once a custom slug is set.

### 8.3 Hexagon-Based Spatial Indexing for Nearby Events

Improve nearby event discovery performance by mapping coordinates into groups of hexagon areas (e.g., using Uber's H3 spatial index system). This avoids heavy runtime trigonometric/spatial coordinate calculations when querying nearby events.

### 8.4 Recurring AI Filter Digests

Recurring daily/weekly notifications evaluated against a user's saved AI Event Filters (Section 3.15), surfacing new matching events without the user needing to reopen the app and re-prompt. Requires a scheduler and quota-aware fan-out across saved filters, distinct from the on-demand, single-shot v1 capability.

### 8.5 Cross-Currency Price-Threshold Filtering

Extend the AI Event Filter's price vocabulary (Section 3.15) beyond v1's exact-match `isFree` field to a general numeric threshold (e.g. "under IDR 200K"), matching across currencies. Requires a `ticketPrice` extraction-schema change to capture a normalized, estimated numeric value plus a cached FX-rate source, since `Schedule.ticketPrice` today remains free-form scraped text (Section 4.4).

### 8.6 Personalized Discovery Follow-ups (added 2026-12-24)
Onboarding interest chips (version 1.1); ordering by the event's target audience area, which needs a new extraction instruction through the replay gate (version 2); subscriptions as an interest signal once sensitive accounts can be detected; a push or email digest from the bucket (Section 3.21).

### 8.7 Scout Pro Features (added 2026-12-25)
More than 3 Scout filters and notifications for new events that match a filter (Section 3.23), once a Pro tier exists. Users who asked to be told (Section 4.26) are told when each one ships. These notifications are separate from the AI filter digests of Section 8.4.
