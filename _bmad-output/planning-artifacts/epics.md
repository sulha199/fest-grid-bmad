---
stepsCompleted: ["step-01-validate-prerequisites", "step-02-design-epics"]
inputDocuments: [
  "_bmad-output/planning-artifacts/prds/festgrid-prd-2026-07-10-2047/prd.md",
  "_bmad-output/planning-artifacts/festgrid-architecture-spine.md",
  "design-artifacts/UX-festgrid-run-1/DESIGN.md",
  "design-artifacts/UX-festgrid-run-1/EXPERIENCE.md",
  "design-artifacts/UX-wizard-page-run-1/DESIGN.md",
  "design-artifacts/UX-wizard-page-run-1/EXPERIENCE.md",
  "_bmad-output/project-context.md",
  "docs/infrastructure/index.md"
]
---
# festgrid - Epic Breakdown

## Overview
This document provides the complete epic and story breakdown for festgrid, decomposing the requirements from the PRD, UX Design if it exists, and Architecture requirements into implementable stories.

## Requirements Inventory

### Functional Requirements
- **FR1:** Display a curated selection of local events.
- **FR2:** Allow users to search by event-name, performers, and location name with partial matching.
- **FR3:** Allow users to filter events by type and category.
- **FR4:** Default event discovery page to show only ongoing and upcoming events.
- **FR5:** Users can "favorite" events.
- **FR6:** A dedicated page will show all favorited events.
- **FR7:** A dedicated page will show all events the user has added to their calendar.
- **FR8:** Users can save multiple named locations (e.g., "Home", "Work").
- **FR9:** A location can be set by using the user's current location or by picking a point on a map.
- **FR10:** Saved locations can be used to find "nearby events" within a user-defined radius (1km-50km).
- **FR11:** When adding an event to a calendar, users can select which specific schedules to add.
- **FR12:** One-way calendar integration (app to calendar) for MVP.
- **FR13:** Consolidate all relevant event information in one place, including attribution/links back to the source social media post the event was extracted from — both the original-platform post (when derivable) and the post as actually scraped, which may be a proxy/mirror site (PRD §3.3.3/§3.7).
- **FR14:** All event discovery pages will by default only show ongoing and upcoming events.
- **FR15:** Events in a user's personal lists ('favorited' or 'added to calendar') will be hidden `N` days after they have passed. `N` is configurable.
- **FR16:** "Favorited" and "Added to Calendar" events will have a distinct visual treatment on the calendar.
- **FR17:** The calendar will have toggles to show/hide all "favorited" events and all "added" events.
- **FR18:** Users can subscribe to social media accounts by providing their own Gemini API Key (BYOK).
- **FR19:** For accounts subscribed to by multiple users, the system will intelligently utilize any valid API key from contributing users.
- **FR20:** Users can optionally set a "Default Location" when subscribing to an account.
- **FR21:** If the AI agent does not find an explicit location in a post, it will use the default location.
- **FR22:** Users will receive email notifications if `X` of their subscribed posts have been queued for `Y` days due to Gemini API quota exhaustion.
- **FR23:** A dedicated section within the user menu will display the real-time queue status of posts pending extraction.
- **FR24:** Implement a quota management algorithm for API keys (Tier 1: User-Specific, Tier 2: Shared with round-robin).
- **FR25:** Events extracted from a user's social media accounts will be displayed to the user.
- **FR26:** Users can view subscribed events in a calendar-view (default) or a card-view.
- **FR27:** Each schedule within an `EventInfo` object will be displayed as a separate, clickable item in the calendar.
- **FR28:** Calendar item title will be `eventName` if `isMainSchedule` is true, otherwise `eventName - schedule.title`.
- **FR29:** Clicking on any schedule item in the calendar will open a detail view for the entire event.
- **FR30:** A free-text search bar will allow users to search events from their subscribed accounts by event name, performers, and location name.
- **FR31:** Users can filter subscribed events by type, category, and the specific social media account source.
- **FR32:** Event data processed from subscribed accounts will be used to generate personalized event reminders.
- **FR33:** Infer timezone from location, or user's timezone, or ask for clarification.
- **FR34:** API keys are validated reactively.
- **FR35:** Track consecutive invalid API key attempts and send email notification after `N` attempts.
- **FR36:** For shared accounts, if one user's API key becomes invalid, use another user's key.
- **FR37:** Users with an invalid API key will cease to receive push notifications for events from accounts relying on their specific key.
- **FR38:** Implement a manual event data correction system with typed inputs.
- **FR39:** Perform data inconsistency checks on corrections.
- **FR40:** Optional AI-assisted correction for users with a BYOK key.
- **FR41:** A 'Report' button will be available for all events.
- **FR42:** Unauthenticated users will need to log in to report.
- **FR43:** Users can request event deletion with a reason.
- **FR44:** If 3 users report an event as cancelled in 7 days, it is soft-deleted.
- **FR45:** A moderator can restore a cancelled event.
- **FR46:** Reports of dangerous events will notify an admin/moderator immediately.
- **FR47:** If a moderator marks an event as safe, subsequent reports from the same user for that event will be ignored for that user.
- **FR48:** Users can report an event for personal reasons, hiding it only for themselves.
- **FR49:** Authenticated users will have a 'Reports' page.
- **FR50:** Moderators will have a 'Moderator Items' page.
- **FR51:** Manual post selection for event extraction.
- **FR52:** A new screen will show the 20 most recent posts from each subscribed account in tabs.
- **FR53:** Lazy loading of posts in tabs.
- **FR54:** Users can select multiple posts to process.
- **FR55:** Selection state is preserved between tabs.
- **FR56:** Processed posts will be visually disabled.
- **FR57:** A summary bar will display the number of selected posts against the user's remaining API quota.
- **FR58:** Prevent users from extracting more posts than their quota allows.
- **FR59:** A warning icon will be displayed on inactive accounts.
- **FR60:** The manual post selection screen is integrated into the getting started wizard.
- **FR61:** When a new subscription is added, its tab will be automatically activated.
- **FR62:** Users can access the manual post selection from the user menu.
- **FR63:** Free signup for the web application.
- **FR64:** Users can optionally integrate their own BYOK Gemini API key.
- **FR65:** Provide guides for setting up BYOK.
- **FR66:** Users can edit an already-subscribed account's "Default Location"; the change applies immediately, with no pre-approval gate.
- **FR67:** Moderators are notified by email when an account's "Default Location" is changed, and can accept or revert the change from Moderator Tools.
- **FR68:** Each social media account has a public, unauthenticated page (`/{platform-slug}/{accountId}`) showing all events sourced from that account, with the same search/filter/view capabilities as the main discovery page.
- **FR69:** Any authenticated user can vote for a social media account, either by selecting an existing entry from the ranked list or submitting a new one.
- **FR70:** A submitted new account is validated against the scraper adapter registry and creates a real `SocialMediaAccountProfile` record.
- **FR71:** A global ranked list displays voted accounts by vote count.
- **FR72:** The vote list can be re-sorted to favor accounts popular among voters near the viewer, using the viewer's saved location as a query-time weight only, never stored on the account.
- **FR73:** Region-level vote breakdowns are bucketed at city/province granularity and suppressed below a 5-distinct-voter threshold.
- **FR74:** Voted accounts remain uncategorized until an actual subscription causes them to be scraped.
- **FR75:** Voted accounts appear as ranked autocomplete suggestions when a user adds a BYOK subscription.
- **FR76:** An account is removed from vote ranks once any user subscribes to it, and reappears with its prior vote count intact if that subscription is later removed.
- **FR77:** A widget is a persisted, independently-editable entity (not filters serialized into a URL) that can be configured with any combination of account, type, category, keyword, and location/radius filters; editing it later updates every existing embed automatically.
- **FR78:** The widget supports calendar and card display modes, reusing existing view components.
- **FR79:** The widget supports an explicit dark/light theme choice and renders with a transparent background.
- **FR80:** Clicking an event in the widget only allows adding it to the viewer's calendar via `.ics` export; no detail view or navigation occurs.
- **FR81:** The widget displays a "Powered by FestDaily" button that opens the main app.
- **FR82:** Users can generate a widget's embed snippet by configuring filters, mode, and theme, and registering permitted embedding domain pattern(s) for that specific widget.
- **FR83:** Embedding is restricted to a dynamically-checked, backend-maintained domain whitelist scoped per-widget and to the widget route only.
- **FR84:** The widget reports its content height to the host page via `postMessage` for auto-sizing.
- **FR85:** Users can withdraw their own vote for an account, decrementing its rank.
- **FR86:** Users can deregister an embed domain pattern they registered, immediately revoking its embedding access for that widget.
- **FR87:** A widget's domain whitelist entries are exact hostnames or explicit wildcard patterns (never implicit subdomain inclusion); wildcard patterns are validated against a Public Suffix List and rejected if they'd cover a shared-hosting domain.
- **FR88:** The embed snippet is a script tag plus a placeholder element (supporting multiple different widgets on one page from a single script include); a raw iframe URL is offered as a fallback for embedding contexts that strip script tags.
- **FR89 (added 2026-08-24):** Every scraped post's embedded account information is used to keep the source account's stored display name/username current when they differ from what is stored.
- **FR90 (added 2026-08-24):** If an account has no "Default Location" set, the system infers one automatically from the post's own scraped metadata (caption, attached location name) — never a subscriber's saved location preference — and resolves it into full location details via the existing geolocation lookup before saving it.
- **FR91 (added 2026-08-24):** The location-inference call prefers a contributing subscriber's own BYOK Gemini key, falling back to a platform-funded system key scoped exclusively to this inference use case when no subscriber key is available.
- **FR92 (added 2026-08-24):** Each `DefaultLocationChangeRequest` records whether a subscriber or the system produced the change, so Moderator Tools can distinguish an AI-inferred value from a human edit.
- **FR93 (added 2026-08-24):** A moderator may directly set an account's "Default Location" to a corrected value via the same mechanism a subscriber uses, rather than being limited to accepting or reverting a pending change as-is; a moderator-sourced change requires no further review and automatically supersedes any other still-pending change request for that account.
- **FR94 (added 2026-08-29):** The AI location-inference call (FR90) also returns a confidence score (0.0–1.0). When the score meets or exceeds a configurable threshold (`LOCATION_INFERENCE_CONFIDENCE_THRESHOLD`, default `0.5`), the inferred value applies immediately per FR90's existing flow; below the threshold it is held as an `AWAITING_APPROVAL` change request instead of being written to the account.
- **FR95 (added 2026-08-29):** From Moderator Tools, a moderator can approve or reject an `AWAITING_APPROVAL` Default Location change request — approving writes it to the account, rejecting discards it without applying — distinct from the existing accept/revert actions for a change that already applied.
- **FR96 (added 2026-08-29):** For users with moderator access, a combined numeric badge (pending reports plus pending Default Location changes) is shown next to "Moderator Items" in the opened user menu and on the navbar avatar when the menu is closed, kept reasonably current via periodic refresh rather than instantaneous.
- **FR97 (added 2026-08-29):** Each scraped post's hashtags are captured and stored. A search phrase beginning with `#` (Discovery per FR2, and the subscribed-events search bar per FR30) matches exactly against a post's hashtags instead of the existing event-name/performers/location substring match, and combines with type/category filters the same way normal search does.
- **FR98 (added 2026-08-29):** `EventFilterInput` is the single shared, typed filter shape used by FilterHub's manual controls (Discovery/Feed), the Embeddable Widget's saved filter combination, and AI Event Filters alike, replacing the Widget's previously untyped `filters: JSON` shape.
- **FR99 (added 2026-08-29):** A user with a saved Gemini API key (BYOK) can describe a filter in a free-text prompt (e.g. "free jazz events in Kota Yogyakarta next week"); it is resolved on-demand, single-shot (no conversation memory, no follow-up turn) into an `EventFilterInput` populated from a locked vocabulary — account, type, category, keyword, date range and/or day-of-week, admin-area/region text match, venue type, and an exact-text `isFree` match — and Discovery results update immediately.
- **FR100 (added 2026-08-29):** A prompt fragment outside the locked vocabulary (e.g. a numeric price threshold, a floor/room-level location detail, an unanchored compound date expression, or off-topic content) is never guessed at or silently dropped — it is always surfaced as an explicit caveat alongside the resolved filter.
- **FR101 (added 2026-08-29):** A resolved AI Event Filter — freshly extracted or reloaded from a save — is described to the user solely by a deterministic, template-rendered summary sentence built from its field values and any caveats; there is no edit UI for a filter, ever, only re-prompting.
- **FR102 (added 2026-08-29):** A user can save a resolved AI Event Filter from a dedicated "My AI Filters" list page and reload it into Discovery later; adjusting a FilterHub manual control after loading a saved filter changes only that browsing session's query state and never mutates the saved filter itself.
- **FR103 (added 2026-08-29):** The AI filter prompt entry point (an icon-only trigger inside FilterHub, opening a prompt overlay that reuses the existing blocking full-screen-overlay pattern while resolving) is not shown at all to a user with no BYOK Gemini key on file, including an unauthenticated Discovery visitor — they see only FilterHub's manual controls.
- **FR112 (added 2026-09-03):** When a scraped post has multiple images (a carousel/Sidecar post), the system persists all of its image URLs and the AI extraction pipeline includes up to a configurable number of the additional images — alongside the cover image, in a single extraction call — so schedule information appearing on a later slide rather than the cover image or caption is not missed.
- **FR113 (added 2026-10-01):** A single post may advertise one event or several distinct ones. The AI extraction pipeline decides the grouping within the same single extraction call per post (quota and carousel handling unchanged) using ordered rules (strong signals, two weak signals, a bounded window, dependent stages), records the outcome as the post's grouping reason and event count, and handles roundup posts with guardrails (readable date and location required, a per-post event cap, no push notifications for roundup-sourced events).
- **FR114 (added 2026-10-01):** The same real-world event advertised by several posts is one event. After extraction and before insert the system matches against existing events (organizer account, shared registration link, overlapping dates, similar name, venue): high confidence auto-links, mid confidence goes to moderator review; the primary post prefers an organizer-authored post over a roundup; enrichment happens in place without overwriting corrected fields or deleting calendar-referenced schedules; a moderator can merge duplicates with redirects; the slug follows the primary post; related events appear on the event detail and a post collection page; account feeds match any linked post's account.
- **FR115 (added 2026-10-04):** Faces are blurred before an image is sent to the AI vendor, unless the post's owner opted in. When the backend setting `BLUR_FACES_BEFORE_AI` is on (the default), every image of a post, including each carousel slide, has detected faces blurred before it is sent to the AI vendor; a post whose owner (the publisher, never a co-author) has `isImageStorageOptedIn = true` sends its originals unchanged. If the blur cannot be completed for an image, that image is not sent (caption-only extraction). The owner's opt-in also grants this permission. See PRD Section 3.16 and Architecture Spine AD-28 Rule 10.
- **FR116 (added 2026-11-02):** A vendor-backed action that can exceed a few seconds runs as a job: starting it returns the job identifier in under one second, no blocking full-screen loader holds the screen for the wait, the user may leave the page and return to the same job, and the outcome stays available from the job afterwards (PRD 3.18).
- **FR117 (added 2026-11-02; amended 2026-11-11):** A job is Queued, Running or Waiting (waiting for a later time or for a result from elsewhere) and ends in exactly one of Succeeded, Succeeded with limits, Failed or Expired; every job reaches an ending within a bounded time, and every ending other than Succeeded carries a reason in plain words (PRD 3.18).
- **FR118 (added 2026-11-02):** A job reaches a vendor through an ordered, configurable chain of providers (Apify and Bright Data today; the default order is open item OI-1); when a provider throws, returns nothing, runs out of time or is over its quota the job moves to the next one, and every provider considered is recorded with its outcome and times (PRD 3.18).
- **FR119 (added 2026-11-02):** A vendor result that arrives after the job deadline is still collected and processed and the job is marked "completed after deadline"; a vendor run still reported as running is waited for up to a configured bound before the job falls back or expires; a result delivered twice is processed once (PRD 3.18; IDEA-102).
- **FR120 (added 2026-11-02):** Starting work that the same user already has running re-attaches to that job; the same input started by different users shares one vendor call and each user job completes from it, sharing only the vendor public result (PRD 3.18).
- **FR121 (added 2026-11-02; amended 2026-11-11):** A user may have at most MAX_CONCURRENT_JOBS_PER_USER jobs running (default 3, environment-configurable); only a Running job holds a place, so a Queued or Waiting job holds none. A job started over the limit is accepted and shown as Queued, starts by itself as a running job ends or goes to Waiting, and expires with a reason if it waits longer than JOB_QUEUE_MAX_WAIT_MINUTES (default 30); at most MAX_QUEUED_JOBS_PER_USER (default 10) may wait, and a start beyond that is refused with its reason. Enforced on the server per user account and atomically (PRD 3.18).
- **FR122 (added 2026-11-02):** A subscribe job reserves a slot against the subscription cap in the same atomic step as the cap check (active plus in-flight, never above the cap), per user account rather than per tab or device, and releases it when the job fails, expires or is cancelled (PRD 3.18 and Section 6; closes the IDEA-008 cap wording).
- **FR123 (added 2026-11-02; amended 2026-11-11):** A Jobs page, reachable from the user menu and usable on a phone, lists the signed-in user jobs newest first, paged with Previous and Next controls (the shared list-pagination rule; amended 2026-11-13, owner-confirmed), and shows type, status and timing; a job detail shows the step it is at, the result link, the reason and a Retry button where retrying makes sense, and the action that started the job shows inline progress that can be minimized to a small indicator and re-opened at the job's last progress, on the same page or from the Jobs page, for every job type (PRD 3.18).
- **FR124 (added 2026-11-02):** When a job ends in any way (including a late result) and its owner was not watching, the owner is told: in-app always, plus push through the existing channel and the pushNotificationsEnabled setting (default on, no new consent screen, no email), one push per job and merged within JOB_NOTIFY_WINDOW_MINUTES (default 10), naming only the job type and the account handle (PRD 3.18; closes IDEA-261102-scl).
- **FR125 (added 2026-11-02):** The moderator re-extract image refresh is a job: clicking Re-extract returns at once, and the preview gives a plain-words reason from a fixed list when images were not refreshed, shows images read of images available, and offers a Retry button; Apply is unchanged (PRD 3.9.3; BUG-099).
- **FR126 (added 2026-11-02):** Subscribing returns at once and the profile lookup, the account-type classification and the first scrape run as one job the user can follow and leave; the account shows as being added and holds a slot; if the job ends because the account was not found, is private or no provider could be reached, no subscription remains and the slot is released (PRD 3.7).
- **FR127 (added 2026-11-02):** The posts a first-scrape job saves for a newly subscribed account are queued for extraction as soon as the job finishes, within the Gemini daily budget and the Tier 1/Tier 2 key rules, and the onboarding wizard never waits for a scrape (PRD 3.7, 3.10, 3.11; IDEA-009).
- **FR128 (added 2026-11-02):** The other long vendor-backed actions run as jobs on the same engine and appear on the Jobs page: AI-assisted correction and extract-from-a-post-URL (re-scraping the one post through the provider chain when its caption or images no longer exist), the scrape-this-account-now action (which re-attaches to a running job), and the moderator administrative jobs such as payload reprocessing and the dedup, snapshot-replay and backfill operations (PRD 3.7, 3.9.1, 3.9.3; IDEA-047, IDEA-261102-dkk).
- **FR129 (added 2026-11-02; amended 2026-11-11):** Extracting the posts a user selected by hand (PRD 3.10) runs as one job per confirmed selection: the quota and subscription checks still refuse first, posts already extracted or in flight are skipped and counted, an Attempt failed post is started over, progress and ending are read from the posts' own statuses, the job is Waiting (holding no place) while a post is Queued, Extracting or waiting for an automatic retry (bounded at 26 hours), and ends Succeeded with limits when a post failed for good (PRD 3.10, 3.18).
- **FR130 (added 2026-11-11):** Every job is a user job (started by a person, with an owner) or a system job (started by the platform, no owner); places, queueing, reuse, finished-notifications and the ordinary user's Jobs page apply to user jobs only, and the record carries the distinction from the start with no system job type built yet (PRD 3.18).
- **FR131 (added 2026-11-27, planned, CC-261124-vjh):** Registration options are stored apart from schedules and shown in a bottom action bar on phones, a sticky side card on desktop and a sheet for several options; buttons carry no price (PRD 3.19).
- **FR132 (added 2026-11-27, planned):** Every organizer or scraped destination of the event detail, including the event links of Story 0.37, goes through a first-party `/go/{opaqueId}` endpoint with a scheme allow-list, a host blocklist and a kill switch, never an open redirect (PRD 3.19, 5 Security).
- **FR133 (added 2026-11-27, planned):** A phone published for registration is stored only in its registration option as E.164, revealed only on a user action with a per-IP rate limit, and hard-deleted at event end + 1 day; free text passes a deterministic contact scrub (PRD 3.16, 3.19).
- **FR134 (added 2026-11-27, planned):** A QR code becomes a registration option only from a decoded payload, never from a payment payload, and decoding ships last behind a memory gate (PRD 3.19).
- **FR135 (added 2026-11-27, planned):** One card highlight per event, composed in code from typed facts, stored whole with no length limit and a rules version; the detail shows the full ordered list from the same function; list items carry their count in parentheses (PRD 3.1).
- **FR136 (added 2026-11-27, planned):** Each schedule carries a stage; the card date comes only from rows flagged by one code function, and a dummy date always carries a label (PRD 3.1, 4.4).
- **FR137 (added 2026-11-27, planned):** One best-effort post-extraction call returns location keywords, the event's price tiers and a core event name; `ticketPrice` stays an extraction output; tiers and the "from" price are shown beside the registration buttons (PRD 3.8, 3.19, 4.23).
- **FR138 (added 2026-11-27, planned):** An online-only location is not geocoded and has no pin; existing wrong pins of active online-only schedules are cleared (PRD 3.16, 4.3).
- **FR139 (added 2026-11-27, planned):** The account default location is inherited only for a confirmed organizer, venue or event account and is marked `account_default`; active never-attempted pins are re-geocoded and a pin nothing confirms is cleared (PRD 3.7, 4.3).
- **FR140 (added 2026-11-27, planned):** The time filter is a dropdown Anytime | Next 7 days | Today on the viewer's day, not UTC; `UPCOMING` stays accepted (PRD 3.12, 4.18).
- **FR141 (added 2026-11-27, planned):** Every extraction prompt or schema change passes a replay release gate (PRD 5 AI Extraction Quality).
- **FR142 (added 2026-11-27, planned):** Backfills, re-geocoding and recompute sweeps touch active events only (PRD 5 Data Backfills).

### NonFunctional Requirements
- **NFR1:** Event discovery page should load in under 2 seconds on a standard 4G connection.
- **NFR2:** Key interactive elements should be interactive within 1.5 seconds.
- **NFR3:** 95% of API calls should complete in under 500ms.
- **NFR4:** The system should be able to handle 100 concurrent users with a response time degradation of no more than 15%.
- **NFR5:** The event ingestion pipeline should be able to process 100 events per hour.
- **NFR6:** The architecture should be designed to be horizontally scalable.
- **NFR7:** The service should have 99.9% uptime.
- **NFR8:** Server-side error rate should be below 0.5%.
- **NFR9:** At least 90% of users should be able to add an event to their calendar in their first session without assistance.
- **NFR10:** Target a SUS score of 75 or higher.
- **NFR11:** Use an Adapter pattern for AI services.
- **NFR12:** All API keys must be stored securely in environment variables.
- **NFR13:** All API keys should be restricted at the provider level wherever supported (e.g. Google Cloud Console for Gemini; Geoapify's dashboard for the geolocation adapter).
- **NFR14:** A caching mechanism will be implemented for the Geolocation service.
- **NFR15:** All AI-driven event extractions must produce a `confidenceScore`.
- **NFR16:** Events with a score below a defined threshold will be flagged for human review.
- **NFR17:** User data and privacy must be protected.
- **NFR18:** BYOK Gemini API keys must be securely stored and managed.
- **NFR19:** The 'add to calendar' feature works one-way.
- **NFR20:** The platform will use a web analytics service.
- **NFR21:** Gracefully inform users about capacity limits.
- **NFR22:** Advise users to independently verify event status.
- **NFR23:** Support Indonesian and English for MVP.
- **NFR24:** The layout must support both LTR and RTL languages.
- **NFR25:** The widget's `frame-ancestors` CSP is dynamically scoped to registered domains only, isolated to its own route.
- **NFR26:** A user's saved/current location must never be used to label or infer a social media account's location, even in aggregate; it may only be used as a non-persisted, per-viewer ranking weight.

### Additional Requirements
- **AR1:** All event queries sent from a client to the backend will conform to a unified JSON-based Domain Specific Language (DSL).
- **AR2:** All event collections must be retrieved through the primary event query endpoint using the Unified Query DSL.
- **AR3:** Database schema will be managed code-first using Drizzle ORM TypeScript schema definitions.
- **AR4:** Migrations will be generated as SQL files using `drizzle-kit` and applied automatically via CI/CD.

### UX Design Requirements
- **UX-DR1:** Implement a light theme with a clean grid of cards for events.
- **UX-DR2:** Implement the "Spark in the Grid" logo concept.
- **UX-DR3:** Use "Inter" font, with "Fest" as bold and "Grid" as light.
- **UX-DR4:** Implement the color palette: primary: "#1E293B", secondary: "#6366F1", accent: "#FF5A5F", neutral: "#FAFAFC", success: "#10B981", error: "#EF4444".
- **UX-DR5:** Use a base corner radius of 0.5rem.
- **UX-DR6:** Use a spacing unit of 0.25rem.
- **UX-DR7:** Implement the following components with the specified styles: Card, Button, Grid, Calendar, Event Card Compact, Modal, Notification, Spark, Input with Label.
- **UX-DR8:** The primary experience is mobile-first, but the application will be a responsive web app.
- **UX-DR9:** Create the following pages/routes: `/`, `/favorites`, `/my-calendar`, `/feed`, `/settings`, `/settings/locations`, `/settings/subscriptions`, `/settings/api-keys`, `/settings/notifications`.
- **UX-DR10:** Implement a Filter Hub at the top of the discovery view for filtering events by `EventType` and `EventCategory` with multi-selection.
- **UX-DR11:** The event grid should update dynamically as filters are applied.
- **UX-DR12:** The weekly calendar should have previous/next week navigation and a "Today" button.
- **UX-DR13:** Each schedule of an event is displayed as a separate compact card in the calendar.
- **UX-DR14:** Clicking on an event card or schedule opens a modal with full event details and updates the URL.
- **UX-DR15:** On mobile, a swipe gesture on a list item reveals a "Delete" button.
- **UX-DR16:** Implement the "Set Default Location" user flow for subscriptions.
- **UX-DR17:** Microcopy should be clear, concise, and helpful, providing immediate feedback.
- **UX-DR18:** All components must meet WCAG 2.1 AA standards.
- **UX-DR19:** Use subtle animations on interactive elements.
- **UX-DR20:** Components should adjust information density based on screen size.
- **UX-DR21:** Implement an in-table add form for managing lists.
- **UX-DR22:** Implement the "Soft Delete with Undo" pattern for all destructive actions.

### FR Coverage Map

- FR1: Epic 1 - Core App and Event Discovery
- FR2: Epic 1 - Core App and Event Discovery
- FR3: Epic 1 - Core App and Event Discovery
- FR4: Epic 1 - Core App and Event Discovery
- FR5: Epic 2 - User Personalization
- FR6: Epic 2 - User Personalization
- FR7: Epic 2 - User Personalization
- FR8: Epic 2 - User Personalization
- FR9: Epic 2 - User Personalization
- FR10: Epic 2 - User Personalization
- FR11: Epic 2 - User Personalization
- FR12: Epic 2 - User Personalization
- FR13: Epic 1 - Core App and Event Discovery
- FR14: Epic 1 - Core App and Event Discovery
- FR15: Epic 2 - User Personalization
- FR16: Epic 2 - User Personalization
- FR17: Epic 2 - User Personalization
- FR18: Epic 3 - Social Media Event Integration
- FR19: Epic 3 - Social Media Event Integration
- FR20: Epic 3 - Social Media Event Integration
- FR21: Epic 3 - Social Media Event Integration
- FR22: Epic 3 - Social Media Event Integration
- FR23: Epic 3 - Social Media Event Integration
- FR24: Epic 3 - Social Media Event Integration
- FR25: Epic 3 - Social Media Event Integration
- FR26: Epic 3 - Social Media Event Integration
- FR27: Epic 3 - Social Media Event Integration
- FR28: Epic 3 - Social Media Event Integration
- FR29: Epic 3 - Social Media Event Integration
- FR30: Epic 3 - Social Media Event Integration
- FR31: Epic 3 - Social Media Event Integration
- FR32: Epic 3 - Social Media Event Integration
- FR33: Epic 3 - Social Media Event Integration
- FR34: Epic 3 - Social Media Event Integration
- FR35: Epic 3 - Social Media Event Integration
- FR36: Epic 3 - Social Media Event Integration
- FR37: Epic 3 - Social Media Event Integration
- FR38: Epic 4 - Data Quality and Moderation
- FR39: Epic 4 - Data Quality and Moderation
- FR40: Epic 4 - Data Quality and Moderation
- FR41: Epic 4 - Data Quality and Moderation
- FR42: Epic 4 - Data Quality and Moderation
- FR43: Epic 4 - Data Quality and Moderation
- FR44: Epic 4 - Data Quality and Moderation
- FR45: Epic 4 - Data Quality and Moderation
- FR46: Epic 4 - Data Quality and Moderation
- FR47: Epic 4 - Data Quality and Moderation
- FR48: Epic 4 - Data Quality and Moderation
- FR49: Epic 4 - Data Quality and Moderation
- FR50: Epic 4 - Data Quality and Moderation
- FR51: Epic 5 - Onboarding and Manual Event Extraction
- FR52: Epic 5 - Onboarding and Manual Event Extraction
- FR53: Epic 5 - Onboarding and Manual Event Extraction
- FR54: Epic 5 - Onboarding and Manual Event Extraction
- FR55: Epic 5 - Onboarding and Manual Event Extraction
- FR56: Epic 5 - Onboarding and Manual Event Extraction
- FR57: Epic 5 - Onboarding and Manual Event Extraction
- FR58: Epic 5 - Onboarding and Manual Event Extraction
- FR59: Epic 5 - Onboarding and Manual Event Extraction
- FR60: Epic 5 - Onboarding and Manual Event Extraction
- FR61: Epic 5 - Onboarding and Manual Event Extraction
- FR62: Epic 5 - Onboarding and Manual Event Extraction
- FR63: Epic 1 - Core App and Event Discovery
- FR64: Epic 5 - Onboarding and Manual Event Extraction
- FR65: Epic 5 - Onboarding and Manual Event Extraction
- FR66: Epic 3 - Social Media Event Integration
- FR67: Epic 4 - Data Quality and Moderation
- FR68: Epic 3 - Social Media Event Integration
- FR69: Epic 6 - Community Voting and Embeddable Distribution
- FR70: Epic 6 - Community Voting and Embeddable Distribution
- FR71: Epic 6 - Community Voting and Embeddable Distribution
- FR72: Epic 6 - Community Voting and Embeddable Distribution
- FR73: Epic 6 - Community Voting and Embeddable Distribution
- FR74: Epic 6 - Community Voting and Embeddable Distribution
- FR75: Epic 6 - Community Voting and Embeddable Distribution
- FR76: Epic 6 - Community Voting and Embeddable Distribution
- FR77: Epic 6 - Community Voting and Embeddable Distribution
- FR78: Epic 6 - Community Voting and Embeddable Distribution
- FR79: Epic 6 - Community Voting and Embeddable Distribution
- FR80: Epic 6 - Community Voting and Embeddable Distribution
- FR81: Epic 6 - Community Voting and Embeddable Distribution
- FR82: Epic 6 - Community Voting and Embeddable Distribution
- FR83: Epic 6 - Community Voting and Embeddable Distribution
- FR84: Epic 6 - Community Voting and Embeddable Distribution
- FR85: Epic 6 - Community Voting and Embeddable Distribution
- FR86: Epic 6 - Community Voting and Embeddable Distribution
- FR87: Epic 6 - Community Voting and Embeddable Distribution
- FR88: Epic 6 - Community Voting and Embeddable Distribution
- FR89: Epic 3 - Social Media Event Integration (Story 3.4m, added 2026-08-24)
- FR90: Epic 3 - Social Media Event Integration (Story 3.4m, added 2026-08-24)
- FR91: Epic 3 - Social Media Event Integration (Story 3.4m, added 2026-08-24)
- FR92: Epic 4 - Data Quality and Moderation (surfaced in Moderator Tools per FR67's precedent, added 2026-08-24)
- FR93: Epic 4 - Data Quality and Moderation (implemented via a Story 3.3b amendment, surfaced in Moderator Tools/Story 4.7 per FR92's precedent, added 2026-08-24)
- FR94: Epic 3 - Social Media Event Integration (extends Story 3.4m's AI-inference flow; implemented directly per sprint-change-proposal-2026-08-28.md Item 1, commit a0fc985, added 2026-08-29)
- FR95: Epic 4 - Data Quality and Moderation (extends Story 4.7's moderator review flow; implemented directly per sprint-change-proposal-2026-08-28.md Item 1, commit a0fc985, added 2026-08-29)
- FR96: Epic 4 - Data Quality and Moderation (surfaced in Story 4.7's Moderator Items entry point; implemented directly per sprint-change-proposal-2026-08-28.md Item 2, commit a0fc985, added 2026-08-29)
- FR97: Epic 1 - Core App and Event Discovery (extends Story 1.4's search per FR2; also covers the Feed search bar, FR30/Epic 3; implemented directly per sprint-change-proposal-2026-08-28.md Item 3, commit a0fc985, added 2026-08-29)
- FR98: Epic 7 - AI Prompt-Based Custom Event Filter (also touches Epic 6's Widget entity — migrates `Widget.filters` off untyped JSON, added 2026-08-29)
- FR99: Epic 7 - AI Prompt-Based Custom Event Filter (added 2026-08-29)
- FR100: Epic 7 - AI Prompt-Based Custom Event Filter (added 2026-08-29)
- FR101: Epic 7 - AI Prompt-Based Custom Event Filter (added 2026-08-29)
- FR102: Epic 7 - AI Prompt-Based Custom Event Filter (added 2026-08-29)
- FR103: Epic 7 - AI Prompt-Based Custom Event Filter (added 2026-08-29)
- FR112: Epic 3 - Social Media Event Integration (Story 3.6l, multi-image carousel extraction; added 2026-09-03 via bmad-correct-course)
- FR113: Epic 3 - Social Media Event Integration (Stories 3.6r schema, 3.6s multi-event extraction, 3.6t multi-event ingestion, 3.6y weekday-narrowed schedules; added 2026-10-01 via bmad-correct-course, CC-024)
- FR114: Epic 3 - Social Media Event Integration (Stories 3.6u source posts and related events, 3.6v matching and enrichment, 3.6w merge, 3.6x post collection page, 3.18 account matching; added 2026-10-01 via bmad-correct-course, CC-024)
- FR115: Epic 3 - Social Media Event Integration (Stories 3.20 blur before the AI call behind `BLUR_FACES_BEFORE_AI`, 3.21 thumbnail reuse and audit; added 2026-10-04 via bmad-correct-course, CC-028)
- FR104: Epic 3 - Social Media Event Integration (Story 3.4n, account-type scraping filter; sprint-change-proposal-2026-09-02.md, added 2026-09-02)
- FR105: Epic 3 - Social Media Event Integration (Story 3.6g, image-storage opt-in flag; sprint-change-proposal-2026-09-02.md, added 2026-09-02)
- FR106: Epic 3 - Social Media Event Integration (Story 3.6h, gates Stories 3.6e/3.6f on the FR105 flag — closes a live consent gap in `master`; sprint-change-proposal-2026-09-02.md, added 2026-09-02)
- FR107: Epic 3 - Social Media Event Integration (Story 3.6i, `hasPrivateContact` classify-and-discard; sprint-change-proposal-2026-09-02.md, added 2026-09-02)
- FR108: Epic 3 - Social Media Event Integration (Story 3.6j, performer-contact/photo leak-guard verification; sprint-change-proposal-2026-09-02.md, added 2026-09-02)
- FR109: Epic 3 - Social Media Event Integration (Story 3.6k, children's-data keyword filter, Tier 1; sprint-change-proposal-2026-09-02.md, added 2026-09-02)
- FR110: Epic 3 - Social Media Event Integration (Story 3.7c, event-list hotlink/graceful-degrade/opted-in prominent card; sprint-change-proposal-2026-09-02.md, added 2026-09-02)
- FR111: Epic 3 - Social Media Event Integration (Story 3.7d, event-detail oEmbed transition with fallback; sprint-change-proposal-2026-09-02.md, added 2026-09-02)
- FR116: Epic 10 - Background vendor jobs (Story 10.1a, the engine core; PRD 3.18, added 2026-11-02)
- FR117: Epic 10 - Background vendor jobs (Story 10.1a, the engine core; PRD 3.18, added 2026-11-02)
- FR118: Epic 10 - Background vendor jobs (Story 10.2, the post-scraper provider chain; PRD 3.18, added 2026-11-02)
- FR119: Epic 10 - Background vendor jobs (Story 10.5, late vendor results; PRD 3.18, added 2026-11-02)
- FR120: Epic 10 - Background vendor jobs (Story 10.3, admission control and slot reservation; PRD 3.18, added 2026-11-02)
- FR121: Epic 10 - Background vendor jobs (Story 10.3, admission control, waiting and slot reservation; PRD 3.18, added 2026-11-02)
- FR122: Epic 10 - Background vendor jobs (Story 10.3 backend, Story 10.3a refusal screen; admission control and slot reservation; PRD 3.18, added 2026-11-02)
- FR123: Epic 10 - Background vendor jobs (Story 10.4, the Jobs page; PRD 3.18, added 2026-11-02)
- FR124: Epic 10 - Background vendor jobs (Story 10.13, job-finished notifications; PRD 3.18, added 2026-11-02)
- FR125: Epic 10 - Background vendor jobs (Story 10.6, re-extract as a job; PRD 3.18, added 2026-11-02)
- FR126: Epic 10 - Background vendor jobs (Story 10.7, subscribe and profile lookup as a job; PRD 3.18, added 2026-11-02)
- FR127: Epic 10 - Background vendor jobs (Story 10.8, first-subscribe automatic extraction; PRD 3.18, added 2026-11-02)
- FR128: Epic 10 - Background vendor jobs (Stories 10.9 to 10.12, AI correction, extract-by-URL, refresh now and the administrative jobs; PRD 3.18, added 2026-11-02)
- FR129: Epic 10 - Background vendor jobs (Story 10.12a, manual post selection as a job; PRD 3.10 and 3.18, added 2026-11-02)
- FR130: Epic 10 - Background vendor jobs (Story 10.1a carries the field; Stories 10.3, 10.4 and 10.13 apply the user-jobs-only rules; PRD 3.18, added 2026-11-11)
- FR131: Epic 12 - Registration, CTA bar and prices (Stories 12.1, 12.3, 12.5, 12.6; PRD 3.19, added 2026-11-27, planned)
- FR132: Epic 12 - Registration, CTA bar and prices (Story 12.4, ratchet 12.11z; PRD 3.19 and 5 Security, added 2026-11-27, planned)
- FR133: Epic 12 - Registration, CTA bar and prices (Stories 12.8, 12.9, 12.10; PRD 3.16 and 3.19, added 2026-11-27, planned)
- FR134: Epic 12 - Registration, CTA bar and prices (Story 12.2, last; PRD 3.19, added 2026-11-27, planned)
- FR135: Epic 11 - Extraction and honest dates (Stories 11.6, 11.7, 11.14, ratchet 11.18z; PRD 3.1, added 2026-11-27, planned)
- FR136: Epic 11 - Extraction and honest dates (Stories 11.3, 11.4, 11.5, 11.10, 11.12, 11.13, 11.14; PRD 3.1 and 4.4, added 2026-11-27, planned)
- FR137: Epic 11 (Story 11.8) and Epic 12 (Story 12.7) (PRD 3.8, 3.19 and 4.23, added 2026-11-27, planned)
- FR138: Epic 11 - Extraction and honest dates (Stories 11.9, 11.16; PRD 3.16 and 4.3, added 2026-11-27, planned)
- FR139: Epic 11 - Extraction and honest dates (Stories 11.19, 11.20, 11.21; PRD 3.7 and 4.3, added 2026-11-27, planned)
- FR140: Epic 11 - Extraction and honest dates (Story 11.22; PRD 3.12 and 4.18, added 2026-11-27, planned)
- FR141: Epic 11 - Extraction and honest dates (Stories 11.1, 11.2; PRD 5, added 2026-11-27, planned)
- FR142: Epic 11 - Extraction and honest dates (Stories 11.7, 11.11, 11.12, 11.15, 11.16, 11.21; PRD 5, added 2026-11-27, planned)

## Epic List

### Epic 0: Project Setup & DevOps

The project is set up with a solid foundation and CI/CD pipeline.
**FRs covered:** N/A (Covers NFRs, ARs, and foundational UX-DRs)

### Story 0.1: Initialize pnpm monorepo

**As a** developer,
**I want** to initialize a pnpm monorepo with a Next.js frontend app and a shared-types package,
**So that** I can start building the FestDaily application with a scalable and maintainable codebase.

**Acceptance Criteria:**

*   **Given** I am in the project's root directory
*   **When** I run `pnpm install`
*   **Then** all dependencies for the frontend app and shared-types package are installed successfully.
*   **And** the Next.js application can be started in development mode without errors.
*   **And** the `shared-types` package can be imported into the Next.js application.

### Story 0.2: Configure TypeScript and ESLint for the monorepo

**As a** developer,
**I want** to have TypeScript and ESLint configured for the monorepo with strict rules, using a global configuration that is inherited by all packages,
**So that** I can ensure code quality and consistency across the project.

**Acceptance Criteria:**

*   **Given** the pnpm monorepo is initialized,
*   **When** I create a new TypeScript file in either the frontend app or the shared-types package,
*   **Then** the code is type-checked and linted according to the project's rules.
*   **And** running the `lint` script in the root of the monorepo checks all packages.
*   **And** the configuration enforces strict TypeScript settings.
*   **And** there is a global `tsconfig.base.json` and `.eslintrc.json` at the root of the monorepo that are extended by the individual packages.

### Story 0.3: Set up Shadcn/UI and configure themes

**As a** developer,
**I want** to set up Shadcn/UI in the Next.js app and configure it with the project's color palette and themes,
**So that** I can use a consistent and accessible component library for building the user interface.

**Acceptance Criteria:**

*   **Given** the Next.js app is initialized,
*   **When** I add a new Shadcn/UI component to the project,
*   **Then** the component is styled with the project's themes (e.g., primary, secondary, accent colors).
*   **And** the application supports both light and dark themes.

### Story 0.4: Set up Drizzle ORM for schema migrations

**As a** developer,
**I want** to set up Drizzle ORM and `drizzle-kit` in the monorepo,
**So that** I can define database schemas in TypeScript and generate SQL migrations from them.

**Acceptance Criteria:**

*   **Given** the pnpm monorepo is initialized,
*   **When** I define a new Drizzle schema for a table (e.g., a simple `users` table),
*   **Then** I can run a `pnpm` script to generate a new SQL migration file.
*   **And** the generated migration can be successfully applied to the database.

### Story 0.5: Set up CI/CD pipeline with GitHub Actions

**As a** developer,
**I want** to have a basic CI/CD pipeline set up with GitHub Actions,
**So that** I can automatically run tests, linting, and build checks on every push to the repository.

**Acceptance Criteria:**

*   **Given** a push is made to any branch in the GitHub repository,
*   **When** the GitHub Actions workflow is triggered,
*   **Then** the workflow installs dependencies, runs linting, and executes tests for all packages.
*   **And** the workflow fails if any of these steps fail.

### Story 0.6: Set up i18n foundation (next-intl)

**As a** developer,
**I want** the Next.js app wired up with `next-intl` for locale routing and message loading before any user-facing page is built,
**So that** i18n is a foundational capability every future story consumes, not something bolted on ad hoc per feature (AR: Core Principle — i18n is foundational, not an afterthought).

**Acceptance Criteria:**

*   **Given** the Next.js app is initialized (Story 0.1) and Shadcn/UI themes are configured (Story 0.3),
*   **When** the app boots,
*   **Then** `next-intl` is configured with locale routing/middleware and a dedicated `locales` directory containing separate JSON message files for `en` and `id` (NFR23).
*   **And** the root layout is wrapped with the i18n provider so any page/component can call `useTranslations` without additional setup.
*   **And** the layout/container structure supports both LTR and RTL rendering (NFR24) even though only LTR locales ship at MVP.
*   **And** at least one existing hardcoded string (e.g. on the placeholder home page) is migrated to a message key, proving the pipeline works end-to-end.

**Note:** This story resolves the i18n gap flagged in `deferred-work.md` (code review of 0-1, 2026-07-22) and Gate 3 (`story-split-gate.md`) — i18n must not be re-introduced ad hoc inside individual feature stories.

### Story 0.7: Build the global app shell & navigation layout

**As a** developer,
**I want** a shared, responsive app shell (header/nav, content region, footer as applicable) established once in `packages/ui`/`apps/web`,
**So that** every route in UX-DR9 (`/`, `/favorites`, `/my-calendar`, `/feed`, `/settings`, etc.) is built on a consistent, mobile-first layout instead of each feature story reinventing page chrome.

**Acceptance Criteria:**

*   **Given** Shadcn/UI themes (Story 0.3) and the i18n provider (Story 0.6) are set up,
*   **When** the root layout renders,
*   **Then** it composes a shared app shell (navigation, content region) that all routes render inside of.
*   **And** the shell is mobile-first and responsive per UX-DR8, and its containers are RTL/LTR-ready per NFR24.
*   **And** the shell exposes clear extension points for feature stories to register nav entries as new routes are added (Epics 1-5), without needing to modify shared layout code for every new page.
*   **And** the shell is where cross-cutting providers (i18n, analytics, theming) are composed, so feature stories only add their page content — they do not re-wire providers.

**Note:** This story exists because of Gate 3 (`story-split-gate.md`) — layout/navigation is shared across every future epic, and must not be defined incidentally while building the Story 1.3 main page.

### Story 0.7a: Build the NavRailItem primitive and its interaction hook

**As a** developer,
**I want** a single `NavRailItem` component (icon/label variant swap, active-indicator, focus ring, 44px hit area) and a paired interaction hook covering hover/focus/touch label-reveal timing, active-route detection, and reduced-motion handling,
**So that** Story 0.7's app shell composes one well-tested nav-item primitive across all three responsive tiers instead of hand-rolling this state machine inline inside the shell.

**Acceptance Criteria:**

*   **Given** the `nav_active_indicator` color token and `components.nav` tokens in `design-artifacts/UX-festgrid-run-1/DESIGN.md`,
*   **When** `NavRailItem` renders at the icon-only tier (768–1279px),
*   **Then** it shows the icon with an `aria-label` matching its full label text, a 44px-minimum hit area, and a tooltip that appears on both `:hover` and `:focus-visible`, stays visible while focused, and dismisses on `Escape` or focus-out.
*   **And** on touch input, a single tap both navigates and flashes the label for at least 2000ms before it fades, never shortened (only extended) under `prefers-reduced-motion`.
*   **And** at the expanded tier (≥1280px) and the mobile bottom-tab tier (<768px), the same component renders icon + visible label without needing the tooltip/flash behavior.
*   **And** the active item (matched via the current route) is indicated by the `nav_active_indicator`-colored leading bar **and** a filled-vs-outline icon-style swap, plus `aria-current="page"`, independent of any visual styling.
*   **And** every item exposes a visible focus ring in a color distinct from the active-indicator, satisfying WCAG 2.4.7.
*   **And** the component and hook stay framework-agnostic per `packages/ui`'s Core Primitives rule — no direct `next-intl` import; the active label text and current-route match are passed in as props (consuming code in `apps/web` resolves them via `useTranslations`/`usePathname`), consistent with the existing `useScopedLocale`/`useScopedTimezone` decoupling pattern.
*   **And** the fade/transition timing respects `prefers-reduced-motion` (instant show/hide fallback).
*   **And** `NavRailItem` supports two variants sharing the same rail-tier chrome (icon sizing, 44px hit area, tooltip, focus ring): a **`link` variant** (`href` + active-route matching, described above — used by the 4 primary nav items) and a **`trigger` variant** (`onActivate` callback + `aria-haspopup`/`aria-expanded` instead of `href`, no active-route matching) — used by the Profile nav item (Story 0.7/2.8), which navigates to `/login` or opens Story 2.8's User Menu rather than being a plain link. The `trigger` variant is excluded from the icon-only rail tier's generic tap-navigates-and-flashes-label behavior — activating it opens/navigates immediately, no flash step (per `EXPERIENCE.md` § Profile item — authentication states).
*   **And** unit/interaction tests cover: hover-only, focus-only, touch-tap-flash, active-state rendering, reduced-motion fallback, and the `trigger` variant's `onActivate`/`aria-haspopup`/`aria-expanded` behavior (testing-trophy approach; Vitest + Testing Library once Story 0.10 lands — see 0.10 sequencing note, same interim-manual-verification precedent as Story 0.7).

**Note:** This story exists because of Gate 2 (`story-split-gate.md`), surfaced while revising Story 0.7's nav pattern against the UX spec in `design-artifacts/UX-festgrid-run-1/EXPERIENCE.md`/`DESIGN.md` (2026-08-05). The nav-item's icon/label-variant + active-indicator + focus-ring + hit-area rendering, combined with a hover/focus/touch-flash timing hook with reduced-motion handling, is non-trivial complex-hook + multi-state-component work per Gate 2's trigger heuristics — not a subtask of 0.7's shell/container work. Story 0.7 depends on this story's output. **Amendment (2026-08-05):** added the `trigger` variant AC after discovering the Profile nav item is an auth-aware trigger (Story 2.8 "User Menu" / Story 1.7 "/login"), not a 5th plain link — it still needs the same rail-tier visual chrome as the other 4 items, just different activation semantics.

**Depends on:** None (pure presentation component + hook, no backend dependency). Story 0.7 depends on this story.

### Story 0.8: Set up GraphQL server scaffold, Code Generator pipeline, and the optimized-select query utility

**As a** developer,
**I want** the GraphQL server foundation, the GraphQL Code Generator pipeline, and the mandated `buildOptimizedDrizzleSelect` utility built once as shared, generic infrastructure,
**So that** every future resolver (events now; schedules, users, locations, subscriptions later) reuses the same query-optimization and type-generation machinery instead of each feature reimplementing it.

**Acceptance Criteria:**

*   **Given** Drizzle ORM and the initial schema exist (Stories 0.4, 1.1),
*   **When** the backend app (`apps/backend`) starts,
*   **Then** a GraphQL server is running with query depth/complexity limits configured to prevent abuse.
*   **And** `GraphQL Code Generator` is configured against the GraphQL schema, generating end-to-end TypeScript types (and typed `graphql-request`/`react-query` hooks) consumed by `apps/web`, so client and server can never silently drift out of sync.
*   **And** a generic, strictly-typed `buildOptimizedDrizzleSelect` function exists in `packages/graphql-select` (a dedicated package, kept separate from `packages/database`'s pure schema/migration/seed concerns so CI jobs like `db-migrate` never need to declare GraphQL dependencies), translating GraphQL resolve-info/AST into an optimized Drizzle `select` that only fetches requested fields.
*   **And** `buildOptimizedDrizzleSelect` is table/schema-agnostic (not events-specific) so any future resolver can import and reuse it, and it has dedicated unit tests proving correct field-selection behavior.
*   **And** the codegen script runs as part of `pnpm build`/CI (Story 0.5) so type drift fails the build.

**Note:** This story exists because of Gate 3 (`story-split-gate.md`) — GraphQL scaffolding, codegen, and `buildOptimizedDrizzleSelect` are named as mandatory in `project-context.md` but had no owning story; Story 1.3a below builds the events-specific resolver on top of this foundation rather than re-deriving it.

### Story 0.9: Set up state management foundation (React Query, nuqs, Zustand)

**As a** developer,
**I want** to configure `@tanstack/react-query`, `nuqs`, and `zustand` strictly within the frontend application (`apps/web`),
**So that** all future features have a clear, type-safe pattern for managing server state, URL state, and client global state without creating unnecessary shared workspace packages.

**Acceptance Criteria:**

*   **Given** the Next.js app is initialized,
*   **When** I load a page,
*   **Then** a `QueryClientProvider` is configured at the root to handle server state fetching and caching.
*   **And** `nuqs` is configured for handling URL search parameters type-safely.
*   **And** a pattern for ephemeral global UI state using `zustand` is established with examples or documentation for future stories to follow.
*   **And** all these state dependencies remain isolated in `apps/web`.

### Story 0.10: Set up testing frameworks foundation (Vitest, MSW, Playwright)

**As a** developer,
**I want** to configure `Vitest`, `MSW` (Mock Service Worker), and `Playwright` in the monorepo,
**So that** all packages and applications have the necessary tools for the "testing trophy" approach.

**Acceptance Criteria:**

*   **Given** the monorepo is initialized,
*   **When** I run `pnpm test`,
*   **Then** a shared testing configuration workspace package (`@festgrid/testing-config`) is established to prevent duplicated setup code.
*   **And** `Vitest` runs unit/integration tests across all packages (`packages/domain`, `packages/ui`, etc.).
*   **And** `MSW` is configured to intercept and mock API calls for integration tests.
*   **And** `Playwright` is set up strictly in `apps/web` (or a dedicated e2e root) for running E2E tests against the Next.js app.

### Story 0.11: Set up runtime schema validation (Zod, AJV)

**As a** developer,
**I want** to establish `Zod` (for frontend) and `AJV` (for backend) validation patterns with strict package dependency isolation,
**So that** all data entering the system is strictly validated at the boundaries without bundle pollution.

**Acceptance Criteria:**

*   **Given** the frontend and backend apps are running,
*   **When** external data is received (e.g., via API request or scraping),
*   **Then** the project uses `AJV` strictly installed in `apps/backend` for fast JSON schema validation on the backend.
*   **And** the project uses `Zod` strictly installed in `apps/web` (or specific UI packages) for form validation and client-side data parsing.
*   **And** there is no shared validation package that mixes these dependencies.

### Story 0.12: Set up Firebase Cloud Messaging (FCM) foundation

**As a** developer,
**I want** to integrate the Firebase Admin SDK exclusively on the backend and the Firebase JS SDK exclusively on the frontend,
**So that** the project has the infrastructure ready for sending and receiving push notifications without leaking Node.js admin libraries into the browser bundle.

**Acceptance Criteria:**

*   **Given** the Firebase project is configured,
*   **When** the backend needs to send a notification,
*   **Then** it successfully interfaces with the `firebase-admin` SDK (installed strictly in `apps/backend`).
*   **And** the frontend is capable of requesting notification permissions and registering device tokens using the `firebase` JS SDK (installed strictly in `apps/web`).

### Story 0.13: Set up the AI Gateway adapter layer for Gemini

**As a** developer,
**I want** a dedicated AI Gateway layer that wraps all outbound Gemini API calls behind a single Adapter interface, with dynamic throttling, intelligent queuing, BYOK API key round-robin selection (Tier 1 user-specific / Tier 2 shared with fairness), and KMS-backed decryption of stored keys,
**So that** every feature that calls an external AI service (event extraction now; AI-assisted correction later) reuses the same rate-limiting, key-management, and modularity guarantees instead of each feature calling Gemini directly.

**Acceptance Criteria:**

*   **Given** a feature needs to extract or correct event data using Gemini,
*   **When** it needs to call the Gemini API,
*   **Then** it does so exclusively through this Adapter's exposed interface — never the raw Gemini SDK/HTTP API.
*   **And** the Adapter manages outgoing request rate (dynamic throttling/queuing) to prevent rate-limit violations and Google "suspicious activity" flags (PRD §3.8).
*   **And** the Adapter selects which user's API key to use per the quota-management algorithm (Tier 1: sole subscriber's key(s); Tier 2: round-robin across subscribers' keys, prioritizing users with fewer calls this billing cycle).
*   **And** the Adapter decrypts a user's BYOK key in memory only when needed, using AWS KMS, and never logs or persists the decrypted value.
*   **And** the Adapter skips a failed/rate-limited/invalid key and falls through to the next available key per the round-robin.
*   **And** internal per-key usage tracking is reset at the start of each billing cycle.

**Note:** This story exists because of Gate 3 (`story-split-gate.md`), surfaced while creating Story 3.6 — the Adapter pattern for external AI services is mandated project-wide (`project-context.md`, NFR11, PRD §3.8) but had no owning story. It is needed by both Epic 3 (Story 3.6, event extraction) and Epic 4 (Story 4.2, AI-assisted correction), so it is placed in Epic 0 rather than scoped to a single epic.

**Depends on:** Story 1.1 (`api_keys` table).

### Story 0.14: Set up AWS IaC for Lambda, SQS, EventBridge, KMS, and SES

**As a** developer,
**I want** infrastructure-as-code provisioning the backend Lambda functions, SQS queues (`ScrapingQueue`, `AIProcessingQueue`, `DataIngestionQueue`), an EventBridge scheduled rule, API Gateway, a KMS key for BYOK key encryption, and AWS SES (Simple Email Service) identity/permissions,
**So that** every backend pipeline story (scraping, queuing, AI processing, ingestion, and email notifications) deploys onto consistently provisioned, version-controlled infrastructure instead of each story inventing its own ad hoc AWS setup.

**Acceptance Criteria:**

*   **Given** the monorepo and CI/CD pipeline exist (Stories 0.1, 0.5),
*   **When** the IaC stack is applied,
*   **Then** the four backend Lambda functions (API, Scraper, AI Processor, Ingestor), the three SQS queues, an EventBridge scheduled rule, API Gateway, a KMS key, and AWS SES configurations/IAM permissions are provisioned and wired together per `docs/infrastructure/high-level-overview.md`.
*   **And** the stack deploys automatically as part of CI/CD (Story 0.5) on merge to the main branch.
*   **And** environment-specific configuration (dev/staging/prod) is supported without duplicating the stack definition.

**Note:** This story exists because of Gate 1 (`story-split-gate.md`), surfaced while creating Story 3.6 — no IaC/deploy story existed for any of the Lambdas/queues/KMS key that the Epic 3 processing pipeline (Stories 3.4-3.6, 3.6b) and the AI Gateway (Story 0.13) depend on.

### Story 0.15: Set up outbound email adapter

**As a** developer,
**I want** a dedicated outbound email adapter that wraps a transactional email provider (e.g. AWS SES) behind a single interface, with templated messages and delivery via the backend only,
**So that** every feature that needs to notify a user or moderator by email (quota-exhaustion warnings, invalid-key-attempt alerts, dangerous-event moderator alerts) reuses the same sending mechanism instead of each feature integrating its own email client.

**Acceptance Criteria:**

*   **Given** the AWS IaC stack (Story 0.14) provisions the backend Lambdas,
*   **When** a backend Lambda needs to notify a user or moderator by email,
*   **Then** it does so exclusively through this adapter's exposed interface — never a raw SMTP/provider SDK call from feature code.
*   **And** the adapter's sending-service resource and IAM permissions are provisioned via IaC (Story 0.14).
*   **And** the adapter supports templated messages so each consumer supplies only a template key and variables, not raw markup.
*   **And** sending credentials/config are stored per the project's credential-management rules (`.env`, never hardcoded).

**Note:** This story exists because of Gate 1/Gate 3 (`story-split-gate.md`), surfaced by the Epic 0 readiness sweep (`bmad-epic-readiness-check`) — Story 3.10 (Epic 3, quota-exhaustion emails) and Story 4.5 (Epic 4, dangerous-event moderator emails) both require outbound email, and FR35's invalid-API-key-attempt email is a third consumer, but no story anywhere provisioned an email-sending service or adapter.

**Depends on:** Story 0.14.

### Story 0.15a: Add a local-dev stub to the outbound email adapter

**As a** developer,
**I want** `sendTemplatedEmail` (Story 0.15's outbound email adapter) to bypass the real Amazon SES call and instead log the rendered email to the console when SES is unconfigured or the code is running under tests,
**So that** I can develop and test any feature that sends email (quota warnings, invalid-key alerts, moderator alerts) fully AWS-free, without provisioning real SES credentials — mirroring the local/test bypass already established for the BYOK KMS adapter (`kms.ts`).

**Acceptance Criteria:**

*   **Given** Story 0.15's `sendTemplatedEmail(templateKey, to, variables)` adapter exists and normally dispatches a `SendEmailCommand` via `getSesClient()`,
*   **When** `SES_FROM_EMAIL_ADDRESS` is unset, **or** `NODE_ENV === 'test'`,
*   **Then** `sendTemplatedEmail` still renders the requested template but does not call `getSesClient()`/SES at all — it logs the recipient, template key, subject, and rendered body to the console and resolves with a locally-generated stub message ID (e.g. `local-dev-<uuid>`), never throwing.
*   **And** when `SES_FROM_EMAIL_ADDRESS` is set and `NODE_ENV !== 'test'`, behavior is unchanged from Story 0.15 — the real `SendEmailCommand` is dispatched via `SESv2Client`.
*   **And** `sendTemplatedEmail`'s exported signature and every existing call site are unchanged — only its internal local/no-credential branch changes.
*   **And** no local SMTP catcher (Mailpit/Maildev) or `nodemailer` dependency is introduced — this is a console/dev-log stub only, per the explicit scope decision recorded in this story's Dev Notes.

**Note:** This story is a developer-experience addendum to the already-`done` Story 0.15, requested directly by the user (not surfaced by a Gate 1/2/3 finding during another story's creation) — Story 0.15's adapter currently has no local bypass, unlike the BYOK KMS adapter (Story 0.13's `kms.ts`), which already no-ops (mocked encrypt/decrypt) when `BYOK_KMS_KEY_ID` is unset or `NODE_ENV === 'test'`. Classified as a single-story split off Story 0.15 (not a new Epic 0 tooling story) since it only touches that one adapter's internals and has exactly one consumer story.

**Depends on:** Story 0.15.

### Story 0.16: Set up Geolocation adapter with caching layer

**As a** developer,
**I want** a dedicated Geolocation adapter that wraps all outbound calls to the Geoapify Geocoding/Places/Reverse-Geocoding API behind a single interface, with a caching layer for repeated lookups and a restricted, backend-only API key,
**So that** every feature that resolves coordinates, addresses, or timezones (map-based location picking, nearby-event search, timezone inference for extracted events) reuses the same client and cache instead of each feature calling the Geoapify API directly and re-incurring cost/quota.

**Acceptance Criteria:**

*   **Given** a feature needs to resolve a location (address, place ID, or coordinates) or infer a timezone,
*   **When** it needs geolocation data,
*   **Then** it does so exclusively through this Adapter's exposed interface — never the raw Geoapify SDK/HTTP API from feature code.
*   **And** the Adapter caches lookups for the same location so repeated queries are served from cache rather than re-calling the external API (NFR14) — Geoapify's terms explicitly permit indefinite storage/caching of returned place data, so the cache has no forced TTL/expiry beyond what NFR14's cost-management goal requires.
*   **And** the Geoapify API key used by the Adapter is restricted in the Geoapify dashboard (domain/IP referrer restrictions) per the PRD's API key security requirements.
*   **And** the Adapter is backend-only — no direct Geoapify API calls are made from `apps/web`.
*   **And** timezone resolution reuses the same Geoapify geocode/reverse-geocode response (Geoapify returns an IANA `timezone.name` field inline) rather than requiring a separate Time-Zone-specific API call, unlike the Google-based design this story originally assumed.

**Note:** This story exists because of Gate 3 (`story-split-gate.md`), surfaced by the Epic 0 readiness sweep (`bmad-epic-readiness-check`) — Story 2.4 (Epic 2, map-based/current-location picking) and FR33 (Epic 3, timezone inference) both depend on a geolocation service, and NFR14 mandates a caching layer, but no story anywhere set up this adapter, mirroring the AI Gateway adapter (Story 0.13) built for Gemini. Provider changed from Google Geolocation/Places to Geoapify per Sprint Change Proposal 2026-08-03 — see that document for rationale (storage/caching ToS compliance, native timezone-in-response, single-key autocomplete+places+geocoding).

### Story 0.17: Set up GraphQL authenticated-context layer

**As a** developer,
**I want** the GraphQL server to verify a caller's Supabase Auth session/JWT on incoming requests and expose the authenticated user's identity and role via resolver context,
**So that** every mutation or query that requires "the current user" (favoriting, saved locations, subscriptions, reports, moderator actions) can enforce ownership/authorization consistently instead of each feature story inventing its own verification.

**Acceptance Criteria:**

*   **Given** the GraphQL server scaffold (Story 0.8) and Supabase Auth-based login (Story 1.7) exist,
*   **When** an authenticated client sends a GraphQL request carrying its Supabase session token,
*   **Then** the server verifies the token and populates resolver context with the caller's `userId` (matching the `users` table, Story 1.1) — never trusting a client-supplied user ID.
*   **And** requests without a valid session expose `context.user` as `null`, and resolvers/mutations that require authentication reject unauthenticated calls with a clear, consistent error.
*   **And** the `users` table (Story 1.1) gains a `role` column (default `user`, supporting a `moderator` value per the PRD's "moderator access levels are assigned manually via the database" MVP scope), so resolver context also exposes the caller's role.
*   **And** a reusable authorization helper (e.g. `requireAuth`/`requireModerator`) is exported for resolvers to import, rather than each resolver hand-rolling its own check.

**Note:** This story exists because of Gate 1/Gate 3 (`story-split-gate.md`), surfaced by the Epic 1 readiness sweep (`bmad-epic-readiness-check`) — Story 1.7 wires Supabase Auth into the frontend for identity/session only; no story defines how the backend GraphQL server verifies that session and exposes the caller's identity/role to resolvers. Story 2.1 (Epic 2, favorite/unfavorite), Story 3.2 (Epic 3, subscriptions), and Stories 4.1/4.3/4.6/4.7 (Epic 4, corrections/reports/moderation) all assume this layer exists. Placed in Epic 0 (despite originating from Epic 1's Story 1.7) following the Story 0.13 precedent — a foundation reusable/needed across ≥2 other epics belongs in Epic 0 even when it forward-depends on a later epic's story.

**Depends on:** Story 0.8, Story 1.1, Story 1.7.

### Story 0.18: Build the reusable Soft-Delete-with-Undo UI primitive

**As a** developer,
**I want** a reusable, generic UI primitive implementing `EXPERIENCE.md`'s "Soft Delete with Undo" state pattern (greyed-out/pending item, a toast with an "Undo" action, deferred commit-on-navigate-away),
**So that** any feature that lets a user reversibly remove/unfavorite/delete an item from a list (Favorites, Saved Locations, API Keys, Subscriptions) can reuse one consistent, tested mechanism instead of each feature story re-implementing the same commit-on-unmount plumbing and introducing its own toast handling ad hoc.

**Acceptance Criteria:**

*   **Given** `EXPERIENCE.md`'s "Soft Delete with Undo" State Pattern (Initial State → Trigger → Intermediate State → Undo Action → Final State/Commit),
*   **When** a consuming feature marks an item as "pending removal" via this primitive (e.g. `useSoftDeleteWithUndo`, `packages/ui/src/hooks/`),
*   **Then** the hook exposes a `pending` boolean/set per item so the consumer applies its own visual treatment (greyed-out card, strikethrough table row, etc.) — the primitive does not dictate item markup, since consumers render different shapes (event cards, table rows, list rows).
*   **And** marking an item pending surfaces a toast notification (introducing a toast library, e.g. `sonner` — none exists in the codebase today) with an "Undo" action.
*   **And** clicking "Undo" (in the toast or an equivalent in-row control the consumer renders) reverts the item to its normal state and cancels the pending removal; no backend call is ever made for that item.
*   **And** if the user navigates away from the page (component unmount) while one or more items are still "pending removal" (never undone), the primitive invokes a consumer-supplied async commit callback exactly once per still-pending item — the primitive itself has no knowledge of GraphQL/mutations; the consumer supplies the commit function.
*   **And** the primitive is exposed as `useSoftDeleteWithUndo` (`packages/ui/src/hooks/`) plus its toast-wiring component (`packages/ui/src/core/`), reusable across features with no feature-specific coupling.
*   **And** it has its own integration test suite (Vitest) covering: mark-pending → visual/toast state, Undo cancels with no commit call, unmount commits all still-pending items exactly once, multiple concurrent pending items are tracked independently.

**Note:** This story exists because of Gate 3 (`story-split-gate.md`), surfaced while creating Story 2.2 — `EXPERIENCE.md`'s "Soft Delete with Undo" pattern (State Patterns section) explicitly names "deleting a saved location, an API key, a subscription, or unfavoriting an event from a list" as its scope, but no story anywhere builds this reusable primitive, and no toast library exists in the codebase (confirmed absent from `packages/ui` and every `package.json`). Story 2.2 (Epic 2, favorites list) is the first concrete consumer; Stories 2.3/2.4 (saved locations) and future API-key/subscription-management stories (Epic 3/4) are anticipated consumers of the same pattern. Placed in Epic 0 as a new sequential story following the Story 0.13/0.17 precedent — a foundation reusable across ≥2 future features belongs in Epic 0 even though its first concrete need surfaces mid-Epic-2.

**Depends on:** Story 0.3, Story 0.9.

### Story 0.19: Build the reusable Swipe-to-Reveal-Action UI primitive

**As a** developer,
**I want** a reusable, generic UI primitive implementing `DESIGN.md`'s mobile swipe gesture (`UX-DR15`) — a swipeable list-item wrapper that reveals a consumer-supplied action button (e.g. "Delete") on horizontal swipe past a reveal threshold, with snap-back if released early,
**So that** any list item across the app (Favorites, Saved Locations, API Keys, Subscriptions) that needs a mobile delete/action affordance can reuse one consistent, tested, accessible gesture mechanism, and the revealed action can trigger any downstream mechanism (e.g. Story 0.18's Soft-Delete-with-Undo) without coupling the gesture itself to what it triggers.

**Acceptance Criteria:**

*   **Given** `DESIGN.md`'s `UX-DR15` ("On mobile, a swipe gesture on a list item reveals a 'Delete' button") and `EXPERIENCE.md`'s "Swipe-to-delete" interaction primitive,
*   **When** a user swipes a list item horizontally on a touch interface past a reveal threshold,
*   **Then** a consumer-supplied action button slides into view within the item's bounds, the item's content shifting to make room — the primitive does not dictate what the revealed button does or looks like beyond a generic action slot, since different consumers trigger different mechanisms (Story 0.18's `markPending`, a direct delete, etc.).
*   **And** releasing the swipe before the reveal threshold snaps the item back to its resting position with no action taken.
*   **And** clicking the revealed action button invokes a consumer-supplied `onAction` callback exactly once — the primitive has no knowledge of Soft-Delete-with-Undo, GraphQL, or any other downstream mechanism.
*   **And** the same action is reachable via an always-visible or hover-revealed control for non-touch (keyboard/mouse) input — never swipe-only — per WCAG 2.1 AA (`project-context.md`).
*   **And** swipe direction mirrors for RTL layouts, per `project-context.md`'s Component Design i18n rule.
*   **And** it is exposed as a reusable component (e.g. `SwipeToReveal`, `packages/ui/src/core/`) accepting the item's normal content as children plus an action slot, reusable across features with no feature-specific coupling.
*   **And** it has its own integration test suite (Vitest + Testing Library, simulated pointer/touch events) covering: swipe past threshold reveals the action, swipe below threshold snaps back, clicking the revealed action invokes `onAction` exactly once, the non-touch equivalent control is present and functional, RTL mirrors direction.

**Note:** This story exists because of Gate 2 (`story-split-gate.md`), surfaced while creating Story 0.18 — `DESIGN.md`'s `UX-DR15` and `EXPERIENCE.md`'s "Swipe-to-delete" primitive are both explicitly named as generic across every list in the app, but no story anywhere builds this reusable gesture mechanism. Story 0.18 deliberately keeps its own hook trigger-agnostic (a button click or a swipe reveal both just call `markPending`) and explicitly excludes the swipe gesture itself from its scope. Placed in Epic 0 as a new sequential story following the Story 0.13/0.17/0.18 precedent — a foundation reusable across ≥2 future features belongs in Epic 0 even though no feature story currently consumes it yet (mirrors the "reserved slot, not implemented" pattern).

**Depends on:** Story 0.3.

### Story 0.20: Create geolocation cache database table

**As a** developer,
**I want** to create a `geolocation_cache` table in the database,
**So that** the Geolocation adapter (Story 0.16) has a persistence layer to cache coordinates, timezones, and address resolutions per NFR14, avoiding repeated external API calls and quota exhaustion.

**Acceptance Criteria:**

*   **Given** the Drizzle ORM migration tool is set up (Story 0.4),
*   **When** I run the migration script,
*   **Then** a `geolocation_cache` table is created with columns mapping to the `LocationDetails` interface (e.g. place ID, coordinates, formatted address, timezone), plus a primary key and created/updated timestamps.
*   **And** the table is optimized for lookups by place ID or address string.
*   **And** no direct GraphQL API is exposed for this table, as it is strictly backend-internal infrastructure for the Geolocation adapter.

**Note:** This story exists because of Gate 1 (`story-split-gate.md`), surfaced by the Epic 0 readiness sweep (`bmad-epic-readiness-check`) — Story 0.16 mandates a caching layer for Geoapify, but no storage infrastructure (table or ElastiCache) was provisioned anywhere to store it. Added to Epic 0 as it is foundational infrastructure.

**Depends on:** Story 0.4.

**SUPERSEDED (2026-08-04):** When Story 0.16 was fully regenerated for the Google→Geoapify provider swap (Sprint Change Proposal 2026-08-03), its regenerated Task 3 absorbed this exact table-creation scope directly (`geolocationQueryTypeEnum` + `geolocationCache` table — `id`, `cache_key` unique/indexed, `query_type`, `result jsonb`, timestamps — via a committed `drizzle-kit generate` migration, with its own cache-store round-trip tests), fully satisfying this story's three ACs. Confirmed with the user during `bmad-create-story 0-20` (2026-08-04) rather than drafting a duplicate story file. No independent implementation of Story 0.20 is needed — its scope is tracked to completion via Story 0.16 Task 3 instead. See `sprint-status.yaml`'s `0-20-*` entry.

### Story 0.21: Set up FCM device token registry

**As a** developer,
**I want** an `fcm_tokens` table and a GraphQL mutation resolver to register/unregister device tokens,
**So that** the backend can reliably map a user to their active devices when sending push notifications (Story 0.12) and clean up inactive tokens.

**Acceptance Criteria:**

*   **Given** the GraphQL server scaffold (Story 0.8) and FCM SDK setup (Story 0.12) exist,
*   **When** the migration script runs,
*   **Then** an `fcm_tokens` table is created (`token` PK, `user_id` FK, `created_at`, `updated_at`).
*   **And** a `registerFcmToken(token: String!)` mutation is exposed, scoped to `context.user` via `requireAuth` (Story 0.17), which upserts the token for the current user.
*   **And** a `unregisterFcmToken(token: String!)` mutation is exposed to allow clients to explicitly remove a token on logout.

**Note:** This story exists because of Gate 1 (`story-split-gate.md`), surfaced by the Epic 0 readiness sweep (`bmad-epic-readiness-check`) — Story 0.12 establishes the FCM SDKs but omits the actual database table and API surface needed to store device tokens, meaning notifications could not actually be routed to users. Added to Epic 0 as it completes the FCM foundation.

**Depends on:** Story 0.8, Story 0.12, Story 0.17.

### Story 0.22: Build the shared active-rows query-filter helper for AD-8

**As a** developer,
**I want** a single shared `activeOnly(table)` Drizzle where-fragment helper (`packages/graphql-select`) that every resolver imports instead of hand-writing `isNull(table.deletedAt)`,
**So that** AD-8 rule 2's "enforced once, never per-resolver" requirement is actually true, rather than the six independent hand-written call sites it is today.

**Acceptance Criteria:**

*   **Given** AD-8 rule 2 (Architecture Spine),
*   **When** a resolver needs to exclude soft-deleted rows,
*   **Then** it imports `activeOnly(table)` from `@festgrid/graphql-select` rather than writing `isNull(table.deletedAt)` inline.
*   **And** the six existing hand-written sites in `apps/backend/src/schema/resolvers.ts` (favorites/calendarAdditions filtering) are retrofitted to use the helper — behavior-preserving, no functional change, pure refactor.
*   **And** `myLocations` (Story 2-3a) uses the helper rather than a one-off inline filter, once sequenced against this story.
*   **And** the helper works both for resolvers going through the Unified Query DSL (`buildDrizzleWhere`/`buildOptimizedDrizzleSelect`, AD-1/AD-2) and hand-written Drizzle queries like `myLocations` that don't — a plain composable where-fragment, not DSL-coupled.

**Note:** This story exists because of the AD-8 extension recorded in `sprint-change-proposal-2026-08-06.md` (soft-delete-with-undo browser-tab-close bug fix) — the Reviewer Gate that vetted that AD-8 extension found rule 2's "enforced once" claim was never actually true in shipped code (six hand-written `isNull()` call sites, no shared enforcement point). Added to Epic 0 as cross-cutting query-layer infrastructure, not specific to any one feature.

**Depends on:** none (self-contained refactor + new helper). Story 2-3a benefits from sequencing after this story lands, but is not blocked by it (can ship its own inline filter now and be retrofitted later if sequencing runs the other way).

### Story 0.23: Build the system error reporting and alerting foundation

**As a** developer,
**I want** a generic, reusable backend mechanism — a `reportSystemError` GraphQL mutation and resolver — for reporting critical client-side errors (Service Worker registration failures, IndexedDB conflicts, or other unrecoverable frontend failures) that dispatches a developer/administrator alert email,
**So that** any current or future feature experiencing an unrecoverable client-side failure notifies the team through one shared, consistently-built pathway instead of each feature inventing its own error-alerting mutation and email template.

**Acceptance Criteria:**

*   **Given** Story 0.15's Outbound Email Adapter and its `EmailTemplateKey` enum (`QUOTA_EXHAUSTION_WARNING`, `INVALID_API_KEY_ALERT`, `DANGEROUS_EVENT_MODERATOR_ALERT`),
*   **When** this story ships,
*   **Then** a 4th key, `SYSTEM_ERROR_ALERT`, is added with its own template (subject/html/text) rendering the error's source, message, and timestamp to the configured developer/administrator email address.
*   **And** a `reportSystemError(input: ReportSystemErrorInput!): Boolean!` mutation is added to the backend GraphQL schema, where `ReportSystemErrorInput` carries `source: String!` (e.g. `"service-worker"`, `"indexeddb"`), `message: String!`, and an optional `context: String` (e.g. serialized error details), each validated with AJV per the project's runtime-schema-validation rule (length-capped to prevent abuse, since this endpoint is reachable by any client regardless of auth state).
*   **And** the resolver maps the validated input to the `SYSTEM_ERROR_ALERT` template and dispatches it exclusively through Story 0.15's Outbound Email Adapter interface — this story never calls a raw SMTP/provider SDK directly.
*   **And** the mutation does not require `requireAuth` (Story 0.17) — unlike billed/quota-limited queries such as `addressAutocomplete`/`reverseGeocodePreview` — since a client can hit a critical Service Worker/IndexedDB failure before or without ever authenticating (e.g. during background FCM token registration), and it is still protected by the project-wide GraphQL depth/complexity limits.
*   **And** a delivery failure inside the adapter (e.g. SES misconfiguration) is caught and logged server-side rather than thrown back to the caller, so a broken alerting path can never itself become a second client-facing failure.
*   **And** no product feature calls this mutation in this story — it is a reserved, ready-to-consume capability, mirroring the "reserved slot" pattern of Stories 0.7/0.8/0.9/0.12/0.13/0.15. Story 2.10 ("Service Worker Lifecycle Updates and Database Self-Healing") is its first consumer.

**Note:** This story exists because of Gate 1 and Gate 3 (`story-split-gate.md`), surfaced while drafting Story 2.10 — Story 2.10's self-healing flow needed to alert developers by email on critical failures, but (a) Story 0.15 (Gate 1: the adapter it would call) is unimplemented and its template registry has no generic system/developer-error concept, and (b) the `reportSystemError` mechanism itself is inherently cross-cutting (Gate 3: any future story with a critical client-side failure would reasonably reuse the same mutation, not each invent its own). Rather than let Story 2.10 build this ad hoc as a byproduct of its push-notification scope, it is split into its own Epic 0 foundation story, numbered sequentially after Story 0.22. See Story 2.10's Architecture & UX Gate Findings for the originating analysis.

**Depends on:** Story 0.15.

### Story 0.24: Build the reusable Wizard page primitive

**As a** developer,
**I want** a generic, reusable `/wizard/[wizardKey]/[stepSlug]` page mechanism — a typed wizard registry keyed by `wizardKey`, a `WizardStepSummary`/`WizardNavigation` chrome, and a `useWizardStep()` hook — driven by a per-wizard step configuration (not a URL-query-param-encoded steps array, so each wizard's step titles/descriptions can be sourced through next-intl and each step page can set its own locale-aware `generateMetadata`),
**So that** any current or future multi-step flow (Story 3.1's onboarding wizard now, Story 5.5's manual-post-selection step later, and the PRD §3.10 "guide the user through the wizard first" gate from the user menu) registers once and reuses the same generic chrome instead of each feature building its own step summary/navigation.

**Acceptance Criteria:**

*   **Given** `design-artifacts/UX-wizard-page-run-1/DESIGN.md`/`EXPERIENCE.md` (status: final), **when** a new wizard flow is needed, **then** it is added as one entry in a typed wizard registry (e.g. `apps/web/src/features/wizard/wizard-registry.ts`) keyed by a `wizardKey` string, each entry defining an ordered array of steps (`slug`, an i18n key path, `canSkipStep?`, and the step's content component) and a `defaultExitPath`.
*   **And** the route `apps/web/src/app/[locale]/wizard/[wizardKey]/[stepSlug]/page.tsx` renders the wizard chrome (Step Summary + Navigation) around the matched step's content component, looked up from the registry; an unknown `wizardKey`/`stepSlug` renders `notFound()`.
*   **And** Step Summary visually distinguishes Completed (checkmark, solid blue background), Current (blue border), and Upcoming (disabled/grayed) states per `DESIGN.md`; Navigation renders `Previous Step` (secondary, disabled on the first step), `Next Step` (primary, disabled unless `isStepCompleted`), `Skip Step` (only when the current step's `canSkipStep` is true), and `Complete` (primary, final step only, disabled unless `isStepCompleted`), matching `DESIGN.md`'s button states.
*   **And** a `useWizardStep()` hook, backed by a `WizardStepProvider` the chrome wraps each step's content in, returns `{ isStepCompleted, setStepCompleted }` per `EXPERIENCE.md`'s contract — the step's own content component calls `setStepCompleted(true)` once its step's action succeeds, which is what enables the Next/Complete button.
*   **And** the page a user should return to after completing the wizard is carried via a `redirect` search param (e.g. `?redirect=/settings/subscriptions`) set by whichever feature redirects the user into the wizard; `Complete` navigates to that value if present, else the wizard's `defaultExitPath`. A redirecting feature that needs to skip an already-satisfied step links directly to that step's `[stepSlug]` segment (e.g. `/wizard/onboarding/subscribe`) rather than a numeric `currentStep` query param.
*   **And** every wizard-chrome string (Previous/Next/Skip/Complete labels) is sourced through a shared `WizardChrome` next-intl namespace, and every step's title/description through a `Wizards.<wizardKey>.steps.<stepSlug>` namespace — both present in `apps/web/locales/en.json` and `apps/web/locales/id.json` — no hardcoded strings.
*   **And** `page.tsx` sets the browser tab title/meta description via `generateMetadata` (next-intl server-side `getTranslations`, via `apps/web/src/lib/metadata.ts`'s `buildPageMetadata`) resolving `Metadata.wizard<WizardKeyPascalCase>Title`/`...Description` — never a client-side title mutation, per `project-context.md`'s Dynamic Page Title & Meta Tags rule.
*   **And** this story registers the chrome/hook/route mechanism only, with zero wizard entries wired to a real consumer yet — the first real registry entry (`onboarding`, its steps, its i18n content) is Story 3.1's scope, mirroring the "reserved slot" pattern already used by Stories 0.7/0.8/0.13/0.23.

**Note:** Classified as a Gate 3 gap surfaced by a lightweight, story-specific guard while drafting Story 3.1 (2026-08-07) — the swept `epic-3-readiness.md` (`swept: true`) did not evaluate this gap since it is UI/design-artifact-shaped rather than backend-architecture-shaped, outside that sweep's scope. `design-artifacts/UX-wizard-page-run-1/EXPERIENCE.md` (status: final) specifies a generic, dynamic `/wizard` page as its own dedicated page pattern, and Story 5.5 ("Integrate manual post selection into the getting started wizard," Epic 5) explicitly extends the *same* wizard instance Story 3.1 creates — confirmed cross-epic reuse, the same bar that promoted Stories 0.13/0.15/0.16/0.17 to Epic 0. A Gate 2 pass (persona Freya) confirmed the wizard chrome is non-trivial UI (three-state Step Summary, four-button Navigation, a stateful hook combining route-derived config with derived completion state) that would otherwise be built ad hoc inside Story 3.1's onboarding-specific scope — the exact failure mode `story-split-gate.md` exists to prevent. Per user decision (`AskUserQuestion`, 2026-08-07), the original `EXPERIENCE.md` design (a single global `/wizard` page configured entirely via a URL-query-param-encoded `steps` JSON array) was revised to a typed, code-defined wizard registry keyed by `wizardKey` instead — the query-param design cannot cleanly support per-step, per-locale `generateMetadata`/i18n (title/description strings would have to be embedded directly in the URL, unable to route through next-intl), which conflicts with `project-context.md`'s mandatory Dynamic Page Title & Meta Tags rule. Positioned as a new sequential Epic 0 story following the Story 0.23 precedent (foundational, reusable across ≥2 future features, reserved-slot until a real consumer registers).

**Depends on:** Story 0.6, Story 0.7.

### Story 0.25: Wire backend environment variables into the deployed API Lambda's IaC configuration

**As a** developer,
**I want** every `apps/backend` runtime environment variable (`DATABASE_URL`, `SES_FROM_EMAIL_ADDRESS`, `GEOAPIFY_API_KEY`, `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`, `BYOK_KMS_KEY_ID`, and `SYSTEM_ERROR_ALERT_EMAIL`) explicitly sourced and wired into the deployed `L_API` Lambda's CDK environment configuration — non-secret values as plain environment properties, secret values via AWS Secrets Manager/SSM `SecureString` references per the project's credential-management rule — with a single reconciled `L_API` execution role (folding Story 0.15's standalone `FestgridEmailStack` into `FestgridBackendStack`, or granting it verified cross-stack access) instead of two independently-deployed roles,
**so that** every backend feature that already reads its config via `apps/backend/src/env.ts`'s local-`.env`-loading convention also works correctly once actually deployed, instead of each story silently assuming "IaC will handle it" with no story ever owning that wiring.

**Acceptance Criteria:**

*   **Given** Story 0.14's CDK stack (`FestgridBackendStack`) defines the `L_API` Lambda, **when** the stack is synthesized, **then** its environment configuration explicitly includes every var currently read by `apps/backend/src/env.ts`'s `BackendEnv` (as of this story's creation: `DATABASE_URL`, `SES_FROM_EMAIL_ADDRESS`, `GEOAPIFY_API_KEY`, `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`, `BYOK_KMS_KEY_ID`, `SYSTEM_ERROR_ALERT_EMAIL`) — re-derive this list from `env.ts` at implementation time rather than trusting this static snapshot, since later Epic-0 stories may add more vars before this one is implemented.
*   **And** non-secret values (e.g. `SES_FROM_EMAIL_ADDRESS`, `SYSTEM_ERROR_ALERT_EMAIL`) are passed as plain CDK Lambda `environment` properties; secret values (`DATABASE_URL`, `FIREBASE_PRIVATE_KEY`, any API key) are sourced from AWS Secrets Manager or SSM `SecureString` parameters and injected via CDK's secret-reference mechanism — never a literal secret value in source or in a plain CDK environment property, per `project-context.md`'s Credential Management rule.
*   **And** this story reconciles Story 0.15's fallback standalone `apps/infrastructure/lib/email-identity-stack.ts` (`FestgridEmailStack`, created because Story 0.14 hadn't landed yet) with `FestgridBackendStack` — folding the SES `EmailIdentity` + IAM grant into the single backend stack (preferred) or explicitly granting `L_API`'s one real execution role verified cross-stack access — so exactly one deployed `L_API` execution role exists with every required grant (SES send, KMS decrypt, DB access), never two independently-deployed roles as today.
*   **And** a CDK assertion test (`aws-cdk-lib/assertions`) proves each declared var is present in `L_API`'s environment configuration or correctly references its Secrets Manager/SSM ARN, and that exactly one `L_API` execution role exists with the SES grant attached.
*   **And** `SETUP_WALKTHROUGH.md` is updated to document which vars are plain-environment vs. secret-sourced, and the one-time step of populating the corresponding Secrets Manager/SSM entries per environment (dev/staging/prod).

**Note:** Added 2026-08-07 via `bmad-create-story` Gate 1 finding while drafting Story 0.23 — Story 0.23's own new `SYSTEM_ERROR_ALERT_EMAIL` env var surfaced that **no** backend env var (not just this new one) is currently wired into a deployed Lambda's environment config, since Story 0.14 (which will define the `L_API` Lambda resource itself) hasn't landed yet; today every var only works via local `.env`/`dotenv.config()`. Presented to the user via `AskUserQuestion` as a real tradeoff (accept as an already-known, Story-0.14-owned forward dependency vs. split into its own story) — user chose to split it off explicitly rather than let it stay an implicit, unowned assumption. Scoped generically across every current backend env var (not just Story 0.23's own addition) since the gap is identical for all of them. See Story 0.23's Architecture & UX Gate Findings for the originating analysis.

**Depends on:** Story 0.14 (the `L_API` Lambda resource must exist before its environment configuration can be wired). Story 0.15 (reconciles its fallback `FestgridEmailStack`).

### Story 0.26: Build the reusable RouteLoader component and wire it into every route Suspense boundary

**As a** developer,
**I want** a shared, generic loading component used as the fallback for every route-page's top-level Suspense boundary,
**So that** navigating to any route (or opening the event-detail modal) shows a consistent, on-brand loading state instead of a blank flash, without each route building its own fallback (project-context.md's "Route-Level Suspense Fallback" rule, PRD §3.12 "Global UI & Navigation Patterns").

**Acceptance Criteria:**

*   **Given** the existing `Logo` component (`packages/ui/src/core/app-shell/Logo.tsx`), **when** this story is implemented, **then** its icon-only 2x2 grid logomark is extracted into a new `LogoMark` component (same package/folder) with no behavior change to `Logo`, which now composes `LogoMark` instead of duplicating its markup.
*   **And** a new `RouteLoader` component is added to `packages/ui/src/core/` that centers a `LogoMark` and fills its containing element (`w-full h-full flex items-center justify-center` sizing, driven by the parent — never `fixed`/viewport-locked), with a "beating" (pulse/scale) CSS animation applied to the mark — implemented as a new Tailwind keyframe (there is currently no custom pulse/heartbeat keyframe in `apps/web/tailwind.config.ts`, only Tailwind's default opacity `animate-pulse`).
*   **And** container-relative sizing is verified in both real usage contexts: (a) full-page routes, where it fills the content area beneath the persistent `AppShellWrapper` nav rail (the shell wraps `{children}` in the root `layout.tsx`, outside each page's own Suspense, so it never unmounts during route loads); and (b) the intercepted modal route (`@modal/(.)events/[slug]/page.tsx`), where the `Dialog`/`DialogContent` (`max-w-3xl max-h-[85vh]`) opens immediately and independent of data — `RouteLoader` must render within that bounded box, not break out to the full viewport.
*   **And** `RouteLoader` respects `prefers-reduced-motion` (renders the static `LogoMark` with no animation when the user's OS/browser signals reduced motion), consistent with the accessibility bar set by `BlockingLoader` (Story 1.7a).
*   **And** it is documented and exported from `packages/ui`'s public entry point for reuse across features.
*   **And** every existing route-page's top-level `<Suspense>` (currently fallback-less) is updated to pass `fallback={<RouteLoader />}`: `apps/web/src/app/[locale]/page.tsx`, `favorites/page.tsx`, `login/page.tsx`, `my-calendar/page.tsx`, `settings/locations/page.tsx`, `settings/notifications/page.tsx`, `events/[slug]/page.tsx`, and the modal-intercepted `@modal/(.)events/[slug]/page.tsx`. (`test-swipe/page.tsx` is a dev-only test harness, not a real route, and is out of scope.)
*   **And** any route-page created by a future story (Epics 3-5) follows the same rule per project-context.md — no further tracking needed here, enforced going forward by the rule itself.

**Note:** Added 2026-08-07 via `bmad-correct-course` (see `sprint-change-proposal-2026-08-07.md`). Positioned in Epic 0 alongside the project's other reusable-UI-primitive stories (0.7, 0.7a, 0.18, 0.19, 1.7a), but — unlike those — this story's own tasks also retrofit 8 already-built/in-review route files across Epics 1 and 2, since the Suspense boundaries it fills already exist in shipped code (Story 1.9). User confirmed via AskUserQuestion: Story 0.26 owns the full retrofit directly rather than reopening each of the 8 consuming stories individually. The container-relative (not viewport-fixed) sizing requirement was surfaced by the user specifically for the modal case and confirmed before finalizing this proposal.

**Depends on:** None (pure presentation component + mechanical wiring; no backend dependency).

### Story 0.27: Provision the notifier Lambda's infrastructure and SES send permission

**As a** developer,
**I want** a new `L_Notifier` Lambda function (a reserved slot, no business logic yet) wired to a daily EventBridge schedule rule, with `DATABASE_URL` environment access and `ses:SendEmail`/`ses:SendRawEmail` IAM permission scoped to the single SES `EmailIdentity` construct Story 0.25 establishes,
**So that** any future scheduled/batch notification story — starting with Story 3.10's quota-exhaustion warning emails — has a ready-to-consume, correctly-permissioned Lambda to implement its logic in, instead of each such story inventing its own IaC wiring or discovering mid-implementation that SES access was never actually granted to it.

**Acceptance Criteria:**

*   **Given** Story 0.14's `FestgridBackendStack` (existing `L_API`/`L_Scrape`/`L_AI`/`L_Ingest` Lambdas, SQS queues, and the `ScraperScheduleRule` EventBridge pattern) and Story 0.25's reconciled single SES `EmailIdentity` + IAM-grant construct,
*   **When** the stack is synthesized,
*   **Then** a new `L_Notifier` Lambda (`apps/backend/src/lambdas/notifier.ts`, a minimal reserved-slot handler that returns successfully with no real logic yet) is provisioned in `festgrid-backend-stack.ts`, mirroring the existing `sharedLambdaProps`/`NodejsFunction` pattern used by `L_Scrape`/`L_AI`/`L_Ingest`.
*   **And** a new EventBridge `events.Rule` (`NotifierScheduleRule-${stageName}`) triggers `L_Notifier` on a daily `events.Schedule.rate(cdk.Duration.days(1))` cadence, mirroring `ScraperScheduleRule`'s exact construct shape.
*   **And** `L_Notifier`'s environment includes `DATABASE_URL`, sourced the same way as the other Lambdas.
*   **And** `L_Notifier`'s execution role is granted `ses:SendEmail`/`ses:SendRawEmail`, scoped to Story 0.25's single `EmailIdentity` construct — not a second, independently-created SES identity.
*   **And** a CDK assertion test (`aws-cdk-lib/assertions`) proves: exactly one `L_Notifier` function exists, its EventBridge rule target is correctly wired to it, and its execution role's IAM policy includes the scoped SES send actions.
*   **And** this story ships zero real notification logic — `notifier.ts`'s handler is a reserved slot; Story 3.10 is its first and only consumer.

**Note:** This story exists because of Gate 1 (`story-split-gate.md`), surfaced while drafting Story 3.10 (Epic 3, quota-exhaustion emails) — that story needs a new scheduled Lambda with real SES send permission, but no story anywhere provisions one: Story 0.14 only provisioned the four Lambdas known at its own authoring time (API, Scraper, AI Processor, Ingestor), and Story 0.25's SES reconciliation is scoped only to `L_API`'s own execution role. Rather than let Story 3.10 silently invent its own ad hoc IaC changes, this is split into its own Epic 0 "reserved slot" foundation story, following the Story 0.13/0.15/0.23 precedent. User confirmed via `AskUserQuestion` during Story 3.10's creation to split this off narrowly (scoped only to the new Lambda's own resource/grant) rather than fold it into Story 3.10's own scope or rely solely on Story 0.25, since 0.25 already independently tracks the broader `L_API`-only SES reconciliation and doesn't anticipate a Lambda that doesn't exist yet.

**Depends on:** Story 0.14, Story 0.25.

### Story 0.28: Set up shadcn/ui component generation for packages/ui

**As a** developer,
**I want** `packages/ui` to have its own shadcn/ui `components.json` and the underlying Radix/date-picker dependencies it needs (`@radix-ui/react-popover`, `react-day-picker`, `date-fns` or equivalent),
**So that** reusable `packages/ui` components (Story 1.3g's `WeekPicker`, Story 1.5's `FilterHub` dropdown popovers) can be built on the shadcn-sanctioned `Button`+`Popover`(+`Calendar`) composition without either duplicating `apps/web`'s own shadcn setup ad hoc or, worse, having `packages/ui` import from `apps/web` (the wrong dependency direction — `packages/ui` is a dependency of `apps/web`, never the reverse).

**Acceptance Criteria:**

*   **Given** `apps/web/components.json` already configures shadcn CLI output into `apps/web/src/components/ui/` (with a `@/lib/utils` → `cn()` helper and a `@/*` → `./src/*` tsconfig path alias it relies on), and `packages/ui` currently has zero shadcn/Radix components, no `components.json`, no `cn()` utility, no `@/*` path alias, and no `@radix-ui/*`/`clsx`/`tailwind-merge`/`class-variance-authority` dependency — while `apps/web/tailwind.config.ts` already scans `packages/ui/src/**/*.{ts,tsx}` for Tailwind classes, so no separate Tailwind config is needed inside `packages/ui` itself,
*   **When** this story adds a `@/*` → `./src/*` path alias to `packages/ui/tsconfig.json` (mirroring `apps/web`'s exact convention) and creates `packages/ui/src/lib/utils.ts` with the same `cn()` helper (`clsx` + `tailwind-merge`) as `apps/web/src/lib/utils.ts`, then adds a new `packages/ui/components.json` targeting `packages/ui/src/core/ui/` as its primitive-output directory (matching `apps/web`'s convention of a dedicated `ui/` subfolder for CLI-generated files, separate from `packages/ui`'s existing hand-authored `core/` components) with `aliases.utils` pointing at `@/lib/utils`,
*   **Then** `packages/ui/src/core/ui/button.tsx`, `popover.tsx`, and `calendar.tsx` are generated via `pnpm --filter @festgrid/ui exec shadcn add button popover calendar` (all three, since AD-9's composition is `Button` (trigger) + `Popover` + `Calendar` — not just the latter two), and `packages/ui/package.json` gains the CLI's resulting dependencies as **direct** dependencies (not devDependencies, since `packages/ui` ships un-bundled — see below): `@radix-ui/react-popover`, `@radix-ui/react-slot`, `class-variance-authority`, `clsx`, `tailwind-merge`, `react-day-picker`, and whatever date-utility dependency the `calendar` component's generated code imports (commonly `date-fns` — confirm against the actual CLI output, do not assume a version ahead of time).
*   **And**, since `packages/ui` has **no separate build/bundle step** (`package.json`'s `main`/`types` point directly at `src/index.ts`; it ships as raw TypeScript source, transpiled by `apps/web`'s own Next.js/Turbopack build — confirmed via `packages/ui/package.json` and the absence of any `tsup`/`rollup`/bundler config), there is no build-config include/exclude pattern to update for the new files — this AC exists to document that fact, not to change a build config that doesn't exist.
*   **And** `packages/ui`'s existing hand-rolled `core/` primitives (`checkbox.tsx`, `multi-select.tsx`, `blocking-loader.tsx`, etc.) are left untouched — this story only adds the new CLI-generated `core/ui/` subfolder and the new `lib/utils.ts` alongside them, it does not migrate/replace any existing component to use the new primitives.
*   **And** `pnpm --filter @festgrid/ui test` and `pnpm --filter web build` (the actual consumer, since `packages/ui` has no build of its own) both pass with the new dependencies and files added.
*   **And** this story ships no consumer of the new primitives itself — Story 1.3g's `WeekPicker.tsx` and Story 1.5's `FilterHub` popover redesign are its first two consumers, built in their own stories.

**Note:** Added 2026-08-15 via `bmad-create-story` while reopening Story 1.3g for AC13 (`sprint-change-proposal-2026-08-13-discovery-detail-calendar-ux.md` Section 4.4, AD-9). AD-9 mandates `packages/ui/src/core/WeekPicker.tsx` wrapping shadcn `Button`+`Popover`+`Calendar`, but no shadcn/Radix setup, `cn()` utility, or `@/*` path alias exists anywhere in `packages/ui` — only `apps/web` has these, and `packages/ui` cannot depend on `apps/web`. The same gap independently blocks Story 1.5's FilterHub popover redesign (Section 4.1 of the same proposal), so this is a tooling/infrastructure gap needed by ≥2 stories, not a single-story concern — split into a new Epic 0 story per `story-split-gate.md`'s numbering rule rather than absorbed into either 1.3g or 1.5. User confirmed via `AskUserQuestion` during Story 1.3g's reopening.

**Depends on:** None.

### Story 0.29: Build the reusable TabbedShell primitive

**As a** developer,
**I want** a generic, reusable `TabbedShell` component (`packages/ui/src/core/tabbed-shell/`) — a tab bar + content panel wrapping a shadcn/Radix `Tabs` primitive, driven entirely by props (`tabs`, `activeKey`, `onTabChange`) with **free navigation** (no completion-gating, unlike Story 0.24's wizard chrome),
**So that** the upcoming Account Settings shell (API Keys/Subscribed Accounts/Posts/Notifications tabs) and Moderator Tools shell (actor-runs/unprocessed-payloads tabs) each register their existing page-content components as tabs once, instead of hand-building their own tab chrome.

**Acceptance Criteria:**

*   **Given** no shadcn/Radix `Tabs` primitive exists yet in `packages/ui/src/core/ui/` (only `button.tsx`/`popover.tsx`/`calendar.tsx`/`badge.tsx` are generated there today, via Story 0.28's scaffold),
*   **When** this story generates `Tabs`/`TabsList`/`TabsTrigger`/`TabsContent` into `packages/ui/src/core/ui/tabs.tsx` via that same scaffold, and builds `TabbedShell` as a presentational wrapper around it (no `next/navigation`/`next-intl`/`nuqs` import — mirrors `WizardNavigation`'s framework-agnostic boundary),
*   **Then** clicking any tab calls `onTabChange(key)` immediately with no gating of any kind (no `useWizardStep()`/`WizardStepProvider` involvement), only the active tab's `Component` is mounted at a time (Radix's default no-`forceMount` behavior — required so inactive tabs' data-fetching hooks don't fire), and the tab bar exposes standard `tablist`/`tab`/`tabpanel` ARIA roles plus roving-tabindex arrow-key navigation via Radix's own defaults.
*   **And** this story ships zero real tab entries and no `apps/web`-level registry file (unlike Story 0.24's `wizardRegistry`) — each future consumer instantiates `<TabbedShell>` directly with its own local tabs array; `?tab=` URL-state wiring (`nuqs`) belongs to each consumer page, not this primitive (`NuqsAdapter` is already wired at `apps/web/src/app/[locale]/layout.tsx`, so no new foundational nuqs story is needed).
*   **And** active/inactive styling uses a 2-state model (not `WizardStepSummary`'s 3-state Completed/Current/Upcoming) since free-navigation tabs have no linear-progress concept.

**Note:** Added 2026-08-24 via `bmad-correct-course` (`sprint-change-proposal-2026-08-24-ux-rework-batch.md` Section 4.2, items #4/#5 settings-IA restructuring), full ACs backfilled 2026-08-25 via `bmad-create-story` (this section did not exist yet despite `sprint-status.yaml` carrying a `0-29` entry since 2026-08-24 — a tracking gap in the same family as Stories 3.3d/3.4m's, now corrected). During story creation, a further real gap was found and flagged (not fixed by this story): `EXPERIENCE.md`/`DESIGN.md`'s two-shell IA rewrite, which the correct-course proposal's own approved log claims was completed 2026-08-24, was never actually applied to either file — both still show the old flat six-route settings menu. See `0-29-build-the-reusable-tabbedshell-primitive.md` Dev Notes for the full finding; the actual rewrite is recommended before/alongside whichever story builds the Account Settings/Moderator Tools shells next.

**Depends on:** Story 0.28.

### Story 0.39: Build an ambient, consent-aware viewer-location capability

**As a** developer,
**I want** a shared, reusable way for a page to obtain the viewer's current geographic coordinate passively (not only inside an explicit "use my location" click), with an explicit, designed policy for permission-prompt timing and caching,
**So that** "nearby" features (starting with the distance badge on `EventCard`/the desktop calendar grid card, Story 1.i1f) can show a real distance when the viewer has no active location filter selected, without every feature re-deciding its own consent/caching approach.

**Acceptance Criteria:**

*   **Given** no global/app-shell "viewer location" context, provider, or persisted state exists anywhere in this codebase today (confirmed: only an imperative, one-shot `useCurrentLocationCapture()` wrapper around `navigator.geolocation.getCurrentPosition`, called exclusively from explicit user-initiated actions — the nearby-filter's own "current location" mode, and two location-picker forms),
*   **When** this story ships,
*   **Then** a new shared mechanism (e.g. a `ViewerLocationProvider`/`useViewerLocation()` pair, exact shape left to the implementation story) exists that a page can consume to obtain "the viewer's current coordinate, if available and permitted" without itself deciding consent timing.
*   **And** the mechanism has an explicit, documented policy for **when** it may prompt for the browser geolocation permission (e.g. only after some existing signal of intent — never an unconditional prompt on first paint of every route) and for **caching/persistence** (e.g. in-memory for the session, or a short-TTL store) so it does not re-prompt or re-fetch on every render/remount.
*   **And** a consumer that receives no coordinate (permission denied, unsupported, not yet granted) degrades to "no viewer coordinate" with no error thrown — callers (e.g. Story 1.i1f's nearby badge) already treat a missing coordinate as "omit the badge," not a failure state.
*   **And** this story does not change the "active filter location" branch of the distance priority rule (Architecture Spine AD-22) at all — that branch is already implemented by Story 1.i1f via `useNearbyFilter`; this story only supplies the "else" branch's coordinate source.

**Note:** Split via Gate 3 (`story-split-gate.md`) while drafting Story 1.i1f (`bmad-create-story`, 2026-09-17, backlog.yaml IDEA-040, parent IDEA-026). Architecture Spine AD-22 states the priority rule ("active filter location if one is selected, else the viewer's current location coordinate") but never designed how the "else" branch sources a coordinate passively — Gate 3 judged this a genuine cross-cutting, consent-sensitive product decision (permission-prompt timing, caching policy) reusable by future "distance from me" features, not a narrow wiring task belonging inside the feature story that first needed it. Until this story ships, any consumer's distance badge simply omits itself when no location filter is active (an accepted, documented interim limitation — see Story 1.i1f's Out of Scope).

### Story 0.41: Wire up packages/ui's standard ESLint configuration

**As a** developer,
**I want** `packages/ui` to have its own `eslint.config.mjs` (extending `@festgrid/eslint-config/react-internal`, matching every sibling package) and a `lint` script in its `package.json`, with the repo's existing `pnpm run lint`/CI pipeline (`turbo run lint`) actually running it,
**So that** `packages/ui` — the package every shared UI primitive in this monorepo lives in — gets the same baseline static-analysis coverage every other workspace package (`database`, `domain`, `graphql-select`, `shared-types`, `apps/backend`, `apps/web`) already has, instead of silently having none at all.

**Acceptance Criteria:**

*   **Given** `packages/ui/package.json` has no `lint` script and no `eslint.config.mjs` exists anywhere in `packages/ui/` today (confirmed by direct read, 2026-09-18 — turbo's `lint` task silently no-ops for any workspace package lacking a `lint` script, so `packages/ui` has never been linted in CI),
*   **When** this story ships,
*   **Then** `packages/ui/eslint.config.mjs` exists, extending `@festgrid/eslint-config/react-internal` (the config purpose-built for "libraries that use React," matching `packages/ui`'s own nature), and `packages/ui/package.json` gains `"lint": "eslint . --max-warnings 0"` plus the `eslint`/`@festgrid/eslint-config` devDependencies every sibling package already carries.
*   **And** `pnpm --filter @festgrid/ui lint` (and therefore `pnpm run lint` / CI's existing `Run lint` step) actually executes and passes with zero warnings against the real, current `packages/ui` source tree — not just an empty/trivial config.
*   **And** any pre-existing violations the newly-enabled ruleset surfaces across `packages/ui`'s real (large, multi-year) source tree are triaged and fixed as part of this story, OR, if the volume is large enough that fixing all of it in one story is impractical, this story ships with a scoped, explicitly-justified, temporary `eslint.config.mjs` override (e.g. specific rules downgraded to `warn` with a tracking comment, never a blanket `ignores` on real source directories) — the choice and its rationale are recorded in this story's own Dev Notes, not silently decided.
*   **And** Story 1.i1k's own narrow, file-scoped `no-dynamic-tailwind-arbitrary-value` custom rule (added directly to `packages/ui/eslint.config.mjs` by that story, ahead of this one) continues to apply unchanged — this story extends that file's config, it does not replace or narrow it.
*   **And** this story adds zero new application/business logic — it is a tooling/config-only change.

**Note:** Split via a Gate 1 finding (`story-split-gate.md`) surfaced while drafting Story 1.i1k (`bmad-create-story`, 2026-09-18, backlog.yaml FIND-036): wiring 1.i1k's own FIND-025-finding-(2) lint guard required giving `packages/ui` its first-ever `lint` script, which revealed the package has never been linted in CI at all. Retroactively enabling `packages/ui`'s full standard ruleset is a real, unbounded-size infrastructure gap (unknown volume of pre-existing violations across the whole package) — a tooling/infrastructure gap reusable/foundational by nature, not a narrow wiring task belonging inside Story 1.i1k's own tightly-scoped restyle-and-guard work. Numbered as a new Epic 0 story per the tooling-gap numbering rule (sequential after Epic 0's then-highest story, 0.39; renumbered from 0.40 to 0.41 when merging with master, which independently landed its own Story 0.40 for FIND-034 first). Not a dependency of Story 1.i1k — 1.i1k's own guard is fully self-contained via its own minimal, narrowly-scoped config addition and does not require this story to land first.

### Story 0.42: Build the shared Ambient Capability Ask banner slot primitive

**As a** developer,
**I want** one shared, app-level "ambient capability ask" mount point and orchestration mechanism — implementing `DESIGN.md`'s `ambient_capability_banner` shared chrome tokens and `EXPERIENCE.md`'s "Ambient Capability Ask: Shared Banner Slot" rules (fixed priority order, exactly one ask visible at a time, dismissing one suppresses the slot for the rest of that session) — that any current or future ambient capability ask plugs into,
**So that** Story 0.38's PWA install banner and Story 0.39's viewer-location consent banner (and any future ambient ask) share one real mechanism instead of each hardcoding its own placement, and never risk literally stacking two banners at once.

**Acceptance Criteria:**

*   **Given** `AppShell.tsx`'s `<main>` renders only `{children}` today, with no ambient-banner mount point anywhere in the codebase,
*   **When** this story ships,
*   **Then** `AppShell.tsx` gains a new optional prop (e.g. `ambientBanner?: ReactNode`) rendered as the **first child inside `<main>`** (immediately before `{children}`, below the global nav, across every route) — a pure, framework-agnostic slot; `AppShell`/`packages/ui` has no knowledge of what capability produced the node, no `next-intl`/`zustand` import, and remains fully usable with the prop omitted (default: nothing renders, matching `AppShell`'s existing "new optional prop defaults to hidden" precedent).
*   **And** a new `apps/web`-only orchestration hook (e.g. `useAmbientCapabilityAskSlot()`) accepts an ordered list of participant descriptors — each `{ id: string; canShow: boolean }` at minimum — and returns the **single** winning participant's `id` (or `null`), applying, in order: (1) **fixed priority** — location consent (Story 0.39) before PWA install (Story 0.38), extensible for a future third participant by list position, never a per-participant configurable priority; (2) among `canShow: true` participants, the highest-priority one wins; (3) if the slot has already been dismissed once this session (any participant, any dismiss action), no participant wins for the rest of that session, even if a higher-priority one later becomes eligible.
*   **And** "session" for rule (3) means the current page/tab lifetime — an in-memory (not `localStorage`-persisted) Client Global State Zustand store (`apps/web/src/lib/state/ambient-capability-ask-slot-store.ts`, AD-4-compliant, mirroring `pwa-install-store.ts`'s interface-driven shape) holds a single `dismissedThisSession: boolean` flag plus a `markDismissedThisSession()` action; a hard reload/new tab starts a fresh session (flag resets), matching EXPERIENCE.md's explicit "the next eligible ask only appears on a later session/page load" rule. **This flag is deliberately separate from each participant's own permanent/cooldown dismissal state** (Story 0.38a's `pwa-install-storage.ts`, Story 0.39's own equivalent) — those stay `localStorage`-persisted and participant-owned; this store only tracks "did the slot show something and get dismissed this session."
*   **And** each participant's own "Not now"/"Remind me in 2 weeks" action is responsible for calling **both** its own persisted dismissal (existing/future per-participant logic) **and** this slot's `markDismissedThisSession()` — this story does not wire either real participant (that is Story 0.38's and Story 0.39's own job, each consuming this story's exports), but ships a minimal test harness / mock-participant test proving the priority + one-at-a-time + session-dismissal contract in isolation.
*   **And** the `ambient_capability_banner` DESIGN.md tokens (`base`, `dismiss_permanent`, `dismiss_cooldown`) are exported as reusable style constants from a new `packages/ui/src/core/` module (e.g. `ambient-capability-banner-tokens.ts`) — a single source of truth for the shared chrome classes, consumed by each participant's own banner component (`PwaInstallBanner`, `AmbientLocationBanner`) rather than each restyling its own bar; this story does not itself render any banner content (icon/copy/primary-action stays participant-owned, per DESIGN.md's own "a capability-specific banner only supplies its own icon, copy, and primary action" note).
*   **And** `AppShellWrapper.tsx` is updated to call the new orchestration hook with whatever participants exist **at the time this story ships** (initially: none real yet, since Stories 0.38/0.39 land after this one) and pass the resolved `ReactNode` (or `undefined`) into `AppShell`'s new `ambientBanner` prop — proving the real end-to-end wiring, not just the isolated hook/store.

**Note:** Split via a Gate 2 finding (`story-split-gate.md`), surfaced during `bmad-create-story`'s Story 0.39 drafting (2026-09-19), confirmed via `AskUserQuestion` (user selected the recommended option). `EXPERIENCE.md`'s "Ambient Capability Ask: Shared Banner Slot" section (added via a `bmad-ux` pass, 2026-09-18 — one day after Story 0.38 was drafted) retroactively generalized the already-planned-but-unimplemented PWA install banner (Story 0.38, `ready-for-dev`) into the first of two participants in one shared mechanism, and `DESIGN.md` was updated the same pass to extract `ambient_capability_banner` as the base token both `pwa_install_banner` and the new `ambient_location_banner` (Story 0.39) now derive from — but neither consuming story's own drafted scope (0.38 predates the slot; 0.39 is being drafted now) builds the actual orchestration mechanism. Genuinely reused by >=2 structurally independent stories (not a single-story split), matching the `0.30-0.32` (`PageContainer`/`GridContainer`/`PageHeader`) reusable-primitive precedent more than the `1.3a/1.3b` single-story-split pattern — numbered as a new sequential Epic 0 story per the tooling/infrastructure numbering rule. **Story 0.38 is retroactively amended** (see its own Dev Notes) to depend on this story and consume its slot instead of mounting `PwaInstallBanner` directly as `AppShell`'s hardcoded child, since 0.38 has not yet been implemented. Story 0.39 depends on this story for its own `ambient_location_banner`'s mount point.

### Story 0.43: Build the visual-fidelity audit engine (packages/visual-audit)

**Depends on: Story 0.44** (`0-44-define-testing-standard-for-meta-testing-tooling-packages`) — `bmad-dev-story` must not start on this story until Story 0.44 reaches `done`. See this story's own Pre-Coding Approval Gate.

**As a** developer,
**I want** a new workspace package, `packages/visual-audit`, implementing Architecture Spine AD-26 — a reusable check engine that compares a live, isolated component render against either a validated design-reference prototype (reference-based mode) or a hand-encoded structural invariant with no golden reference (rule-based mode), plus the manifest file format a story's acceptance criteria can cite by name,
**So that** a future story's AC can automate "does this match its prototype / does this satisfy this structural rule" instead of a developer eyeballing it or improvising a one-off Playwright script — the exact gap this session's own visual-fidelity audit of the event-card/calendar family hit (ad hoc Playwright screenshots + manual `getBoundingClientRect` measurement, no reusable artifact left behind, and a real production bug — `EventCardDateBox`'s day-slot overflow on word/time content, BUG-040 — that no test caught because no prototype ever depicted that content variant).

**Acceptance Criteria:**

1.  **Given** no `packages/visual-audit` package exists today, **When** this story ships, **Then** the package exists at `packages/visual-audit/` with `package.json`/`tsconfig.json` matching this repo's existing small-package boilerplate (`packages/graphql-select`'s pattern: `@festgrid/eslint-config`/`@festgrid/typescript-config` devDependencies, a `lint` script, `NodeNext` module resolution), and is wired into the pnpm workspace.
2.  **Given** AD-26 Rule 1's "two audit modes, one check engine," **When** a manifest entry is authored, **Then** the engine exposes both a **reference-based** check (live render vs. a validated prototype HTML/PNG pair under `design-artifacts/UX-festgrid-run-1/prototypes/**` + `imports/**`) and a **rule-based** check (a hand-encoded expected structural value, no golden reference) — both resolving to the same underlying computed-style/DOM assertion primitives, proven by at least one working example of each mode against a real, already-validated prototype pair (reference-based) and one synthetic hand-authored rule (rule-based, since AD-27's real rule-based consumer is a future story).
3.  **Given** AD-26 Rule 1a, **When** a manifest entry declares its render scope, **Then** the engine supports both **single-instance** (default) and **multi-instance** render, and Rule 5's sibling-dimension clustering (AC5) operates over whichever the manifest actually rendered — never hardcoded to assume single-instance only.
4.  **Given** AD-26 Rule 3, **When** a component/variant/viewport is covered, **Then** exactly one manifest entry exists for that triple (`packages/visual-audit/manifests/<name>.ts`), declaring: its prototype/PNG reference (reference-based only), its fixture props, its target viewport(s), and its rule set — the engine rejects (throws a clear error) a second manifest entry declaring the same component/variant/viewport triple.
5.  **Given** AD-26 Rule 4, **When** a manifest entry does not explicitly opt into live-route mode, **Then** it renders via **isolated-component-render** — Playwright 1.62's native stories/gallery component-testing model (`fixtures.mount()`, already implied by `apps/web`'s pinned `@playwright/test@1.62.0`), with fixture props only: no live Next.js server, no database, no auth. Live-route mode exists only as a documented escape hatch for genuinely route/data-dependent checks and is not exercised by this story's own example manifests.
6.  **Given** AD-26 Rule 2, **When** a reference-based check runs, **Then** the primary signal is computed-style/DOM introspection (bounding rects + `getComputedStyle()` values, compared against resolved DESIGN.md/Tailwind token values) and the secondary/confirmatory signal is a pixel screenshot diff against the source PNG via Playwright's built-in `toHaveScreenshot()` — both signals are reported, and a failure in either fails the check.
7.  **Given** AD-26 Rule 5's **sibling-dimension consistency** class, **When** elements are auto-clustered into rows/columns by bounding-box coordinate overlap (scoped per AC3), **Then** clustered siblings expected to share a dimension are checked at a configurable **absolute tolerance, default ≤2px**, overridable per rule in the manifest.
8.  **Given** AD-26 Rule 5's **intra-box ratio consistency** class, **When** a named element pair is checked against an expected ratio, **Then** the check uses a configurable **relative tolerance, default ±8–10%**, overridable per rule in the manifest, and the expected ratio can be sourced either from an explicit DESIGN.md token or derived once from the referenced prototype's own rendered ratio.
9.  **Given** AD-26 Rule 5's **overflow/clipping** class, **When** a manifest entry names a text/content slot and its backing formatting function, **Then** the engine derives that slot's content-variant catalog via **static analysis of the formatting function's branches** (using `ts-morph` to parse and enumerate the function's conditional/switch branches — a new devDependency, confirmed not already present anywhere in this monorepo), renders each enumerated variant, and flags `scrollWidth > clientWidth` or a bounding rect exceeding its ancestor's for any variant — including variants the source prototype never itself depicted.
10. **Given** AD-26 Rule 6's **color fidelity** class, **When** an element's color is checked, **Then** the primary signal is an exact computed-value match against the element's resolved DESIGN.md/Tailwind token (e.g. `bg-slate-800`'s resolved RGB/OKLCH), and the fallback signal (used only when no token is declared for that element) is a perceptual pixel diff against the source PNG.
11. **Given** this story builds the mechanism, not every manifest entry, **When** this story ships, **Then** it includes example/proof manifest entries for at most 1–2 already-validated prototypes (sufficient to prove AC2/AC6–AC10 end-to-end) — it does NOT retroactively author manifest entries for all 7 existing validated prototypes, does NOT fix BUG-040 (`EventCardDateBox` overflow), and does NOT build AD-27's masonry engine or its manifest entry; those remain separate, not-yet-created stories that consume this engine.
12. **Given** the engine must be usable as a library, **When** a future story's own test file imports it, **Then** `packages/visual-audit` exports a documented, typed public API (at minimum: a function to run a named manifest entry and return a structured pass/fail result per rule class) usable from a `vitest`/`tsx --test` test file in another package the same way `packages/graphql-select`'s utilities are imported today — it is not CLI-only.
13. **Given** the user chose to sequence Story 0.44 (define the testing standard for meta-testing/tooling packages) before this story rather than accept this story's original Escape Hatch (a self-declared scoped DoD, since retracted — see Dev Notes), **When** this story ships, **Then** its own Definition of Done for testing conforms to `project-context.md`'s "Meta-Testing / Tooling Packages" tier as defined by Story 0.44 (unit tests via `tsx --test` for the pure comparison/tolerance/clustering/branch-enumeration logic, no 100%-coverage requirement, and the example manifest entries themselves serving as this story's integration proof for its browser-automation/AST-analysis surfaces) — inheriting that project-wide rule rather than re-declaring its own.

## Tasks / Subtasks

- [ ] Task 1 — Package scaffold (AC1)
  - [ ] Create `packages/visual-audit/package.json`, `tsconfig.json`, `eslint.config.mjs` matching `packages/graphql-select`'s boilerplate; add `@playwright/test` (pinned to `apps/web`'s `1.62.0`) and `ts-morph` as dependencies.
  - [ ] Wire into pnpm workspace; confirm `pnpm install` resolves cleanly.
- [ ] Task 2 — Manifest schema and registry (AC4, AC11, AC12)
  - [ ] Define the manifest entry TypeScript type (component ref, variant, viewport(s), render scope, prototype/PNG reference optional, fixture props, rule set).
  - [ ] Implement a manifest registry that rejects duplicate component/variant/viewport triples.
  - [ ] Export a public `runManifestEntry(name)` (or equivalent) API.
- [ ] Task 3 — Isolated-component-render harness (AC5)
  - [ ] Set up Playwright 1.62's stories/gallery component-testing model (`fixtures.mount()`) inside `packages/visual-audit`, mounting components with fixture props, no server/DB/auth.
  - [ ] Document the live-route-mode escape hatch (not exercised by this story's own examples).
- [ ] Task 4 — Compare engine: computed-style + pixel diff (AC2, AC6)
  - [ ] Implement computed-style/bounding-rect extraction via `page.evaluate()`/`getComputedStyle()`.
  - [ ] Wire Playwright's built-in `toHaveScreenshot()` as the secondary pixel-diff signal.
  - [ ] Implement the rule-based mode (hand-encoded expected value, no golden reference) sharing the same assertion primitives.
- [ ] Task 5 — Sibling-dimension clustering rule (AC3, AC7)
  - [ ] Implement bounding-box coordinate-overlap auto-clustering, scoped to whatever the manifest rendered (single- or multi-instance).
  - [ ] Implement the ≤2px default absolute-tolerance check, overridable per rule.
- [ ] Task 6 — Intra-box ratio rule (AC8)
  - [ ] Implement named-pair ratio comparison with ±8–10% default relative tolerance, overridable per rule; support both DESIGN.md-token-sourced and prototype-derived expected ratios.
- [ ] Task 7 — Overflow/content-variant rule via ts-morph (AC9)
  - [ ] Implement branch enumeration over a named formatting function's source via `ts-morph`.
  - [ ] Render each enumerated variant and assert no overflow/clipping.
- [ ] Task 8 — Color fidelity rule (AC10)
  - [ ] Implement token-exact-match-primary / pixel-diff-fallback color check.
- [ ] Task 9 — Example manifest entries and proof (AC2, AC11)
  - [ ] Author 1–2 example manifest entries against an already-validated `design-artifacts/UX-festgrid-run-1/prototypes/**` pair, exercising both audit modes and all five rule classes end-to-end.
- [ ] Task 10 — Testing (AC13)
  - [ ] Unit-test the pure comparison/tolerance/clustering/branch-enumeration logic (`tsx --test`, mirroring `packages/graphql-select`).
  - [ ] Confirm the example manifest entries themselves pass, serving as this story's own integration proof.
  - [ ] Confirm testing/DoD conforms to Story 0.44's "Meta-Testing / Tooling Packages" tier (inherited, not self-declared).

## Dev Notes

- This is a pure dev-tooling/testing package. It ships zero production UI, zero database/GraphQL surface, and is never bundled into `apps/web`'s production build — it sits in the same category as `packages/graphql-select`/`packages/testing-config`.
- **Package boilerplate precedent:** `packages/graphql-select/package.json` (main/types/exports pointing at `dist/`, `build`/`test`/`lint` scripts, `@festgrid/eslint-config`+`@festgrid/typescript-config` devDependencies) and its `tsconfig.json` (`extends: "@festgrid/typescript-config/base.json"`, `module`/`moduleResolution: "NodeNext"`, `outDir: "dist"`) are the closest existing shape to copy. Its `test: "tsx --test *.test.ts"` script is the pattern this story's own unit tests should follow, since `packages/visual-audit` is not `packages/domain` and not an `apps/*` app.
- **`apps/web/e2e/`** already carries `@playwright/test@1.62.0` as a devDependency and has an established Playwright config/spec-file pattern (`apps/web/e2e/*.spec.ts`, `global-setup.ts`). This story pins the same version in `packages/visual-audit` rather than introducing a second Playwright version or a second browser-automation library.
- **Design-reference source of truth:** `design-artifacts/UX-festgrid-run-1/prototypes/**/*.html` + `imports/**/*.png` (currently 3 prototype families: `event-card-calendar-grid-item/`, `event-card-calendar-row/`, `event-card-masonry/`). `prototypes/validation-log.md` is the existing (informal, not schema-binding) precedent for how a "validated" prototype's own metadata is tracked — Gate 2 (Freya) suggests the manifest format could usefully capture similar fields (validated date, documented deviations, real-dimension check) for consistency, though this is a suggestion, not a hard requirement.
- **Sequencing (per the user's explicit instruction):** this is the first of a 3-story sequence: this tool (Story 0.43) → AD-27's masonry engine story (not yet created, tracked as `IDEA-050`) → BUG-040's `EventCardDateBox` date-box fix story (not yet created, tracked as `BUG-040`). Story `1-3k-render-day-of-week-recurring-schedules-and-repeat-badge` (currently `ready-for-dev`, untouched by this story) shares files (`EventCardMediaPrimitives.tsx`, `EventCard.tsx`, `WeeklyCalendarView.tsx`) with the eventual BUG-040 fix story — the actual `epics.md` dependency amendment to Story 1.3k belongs to the BUG-040 fix story once it exists, not this one.
- **Full decision trail:** `_bmad-output/planning-artifacts/architecture/architecture-festgrid-2026-09-22/.memlog.md` (21 entries) records the rejected alternatives behind every AD-26/AD-27 decision cited above (e.g. manifest-declared selectors vs. auto-clustering for sibling grouping; hand-authored vs. static-analysis content-variant catalogs; native CSS masonry ruled out as Safari-only in 2026).
- **Web-verified technical choices (2026-09-22), cited per this session's own research, not training-data assumption:**
  - **Isolated-component-render mechanism:** Playwright 1.62 (shipped 24 July 2026, patched to 1.62.1) introduced a native "stories and galleries" component-testing model built directly into plain `@playwright/test` — a `fixtures.mount()` fixture navigates to a gallery page and mounts a named story (component + fixture props), returning a `Locator` with `update()`/`unmount()`. This supersedes the older, separate `@playwright/experimental-ct-react` package for a codebase already on `@playwright/test@1.62.0` (as `apps/web` is) and is the mechanism this story should use — it satisfies "Playwright is already a devDependency ... reuse it, don't add a second browser-automation dependency" more literally than the older CT package would, since it's native to the version already pinned. [Source: github.com/microsoft/playwright releases v1.62.0; bug0.com "What's new in Playwright 1.62"]
  - **Computed-style/DOM assertions:** current guidance favors `toHaveCSS()` for simple single-property retrying assertions, and `page.evaluate()`/`locator.evaluate()` wrapped in `expect.poll()` for multi-property `getComputedStyle()`/bounding-rect reads — no dedicated third-party assertion library is needed or commonly recommended over Playwright's own native APIs. [Source: qaskills.sh "How to Assert CSS Computed Style in Playwright Without Brittle Tests"; playwright.dev/docs/handles]
  - **Pixel screenshot diffing:** Playwright's built-in `toHaveScreenshot()` (backed internally by `pixelmatch`) remains the current standard approach — no need for a separate diffing library. 2026 best practice: prefer component-level (not full-page) screenshots, mask dynamic content, disable animations before capture, and set per-component `threshold`/`maxDiffPixelRatio` rather than one global tolerance. [Source: playwright.dev/docs/test-snapshots; bug0.com "Playwright Visual Regression Testing: Built-In Guide 2026"]
  - **Content-variant catalog via static analysis:** `ts-morph` (TypeScript Compiler API wrapper) is a live, actively documented library purpose-built for exactly this — traversing a function's AST (`forEachDescendant`, branch/traversal control) to enumerate its conditional/switch branches programmatically, rather than hand-authoring a fixture list. Confirmed as a sane, current choice for this repo's TS/monorepo context; not previously used anywhere in this codebase (new dependency). [Source: ts-morph.com; github.com/dsherret/ts-morph]

### Architecture & UX Gate Findings

- **Gate 1 (Winston, Architecture/Infrastructure Completeness): No gap found.** This package never enters `apps/web`'s production bundle; Playwright's `mount()`/`getComputedStyle()`/`toHaveScreenshot()` calls are test-time/CI-time tool invocations, not a production frontend-to-external-service call. No DB/ORM/domain reachthrough, no new backend API surface, no auth/secrets in frontend code, and `ts-morph`/Playwright's story-bundling are devDependency-tier additions with no deploy/IaC surface (the tool itself is never deployed anywhere).
- **Gate 2 (Freya, UI Complexity & Reusability): No gap found.** Verified, not assumed: this story ships zero production React components/routes; its only "UI" is CLI/report output. The manifest schema and fixture-mounting helper are correctly scoped as this story's own deliverable (the primitive being built), not a UI primitive masking a missing shared piece. DESIGN.md is a token spec, not a manifest-format spec, so it imposes no binding schema here; `prototypes/validation-log.md` is informal precedent worth drawing on for consistency (see Dev Notes above), not a hard requirement.
- **Gate 3 (Winston, Foundational/Cross-Cutting Dependency Completeness): Gap found.** `project-context.md`'s Testing Rules section is a closed two-tier partition (`packages/domain`: 100% unit coverage; `apps/*`: testing-trophy + E2E DoD) that a meta-testing/tooling package like `packages/visual-audit` fits neither. Since this story is the first of its kind and its own future adopters (AD-27's masonry story, BUG-040's fix story) will inherit whatever precedent it sets, left undecided this becomes an ad-hoc convention set by accident rather than a deliberate, project-wide rule. **Recorded as `FIND-047`, split into Story 0.44** (see `## Out of Scope` below) per the tooling/infrastructure numbering rule (new sequential Epic 0 story, since this is reusable/foundational by nature). Gate 3 also confirmed: zero GraphQL/codegen dependency in this story's scope; a `bmad-dev-story` workflow-wiring note (teaching it to execute a `packages/visual-audit` manifest check) is recorded as a Dev Note for whichever story first cites a manifest entry from its own AC, not a second foundational story; and Playwright's story/gallery bundling (Vite-based) is contained entirely within this package's own test execution, analogous to `apps/web`'s existing Vitest+`vite-tsconfig-paths` test-only bundling — not a second production build pipeline, so not cross-cutting on its own.
  - **UPDATE 2026-09-22 (sequencing amendment):** the Escape Hatch clause originally cited here (proceed under a self-declared scoped DoD, AC13, without waiting for Story 0.44) was **rejected by the user**, who explicitly chose "0.44 first, then 0.43." AC13 now inherits Story 0.44's tier instead of self-declaring; a `Depends on: Story 0.44` note and a corresponding blocking item in the Pre-Coding Approval Gate were added to this story's file. Sprint-status.yaml keeps this story at `ready-for-dev` — the gate is enforced via the Pre-Coding Approval Gate note, checked at `bmad-dev-story` dispatch time, per this repo's convention (see `event-pages-dev-story-tracking.md`).

### Data Type Compatibility & Migration Requirements

- No mismatch found. This story introduces no database schema, no GraphQL types, and no new TypeScript models consumed across a DB/API/frontend boundary — its own manifest/rule-result types are internal to `packages/visual-audit` and its consumers' test files.

### Project Structure Notes

- New package at `packages/visual-audit/`, matching the flat top-level `packages/*` convention (alongside `graphql-select`, `domain`, `ui`, `database`, `shared-types`, `testing-config`).
- No conflicts detected with the existing monorepo structure; no existing file needs to move.

### References

- [Source: _bmad-output/planning-artifacts/festgrid-architecture-spine.md#AD-26] — full rule set this story implements.
- [Source: _bmad-output/planning-artifacts/festgrid-architecture-spine.md#AD-27] — adjacent future consumer; this story must not preclude it (Rule 1a exists for this reason).
- [Source: _bmad-output/planning-artifacts/architecture/architecture-festgrid-2026-09-22/.memlog.md] — full decision trail and rejected alternatives.
- [Source: _bmad-output/implementation-artifacts/backlog.yaml#IDEA-049] — originating backlog row.
- [Source: _bmad-output/implementation-artifacts/backlog.yaml#BUG-040] — the production bug this tool exists to catch (not fixed by this story).
- [Source: packages/graphql-select/package.json, packages/graphql-select/tsconfig.json] — package boilerplate precedent.
- [Source: design-artifacts/UX-festgrid-run-1/prototypes/validation-log.md] — informal prototype-validation metadata precedent.

## Global Rules References

- [x] project-context.md — Code Organization (`packages/*` conventions), Testing Rules (Gate 3 finding applies, see above).
- [x] story-content-structure.md — canonical section order followed.
- [x] architecture spine — AD-26 (this story), AD-27 (adjacent, not in scope).
- [x] infrastructure docs — not applicable (no AWS/infra surface introduced).

## Implementation Plan (Rule-Compliant)

- **File Change Plan:**
  - New: `packages/visual-audit/package.json`, `tsconfig.json`, `eslint.config.mjs`
  - New: `packages/visual-audit/src/index.ts` (public API)
  - New: `packages/visual-audit/src/manifest.ts` (manifest type + registry)
  - New: `packages/visual-audit/src/render.ts` (isolated-component-render harness via Playwright 1.62 stories/gallery)
  - New: `packages/visual-audit/src/compare/computed-style.ts`, `pixel-diff.ts`
  - New: `packages/visual-audit/src/rules/sibling-dimension.ts`, `intra-box-ratio.ts`, `overflow.ts`, `color.ts`
  - New: `packages/visual-audit/src/content-variants.ts` (`ts-morph`-based branch enumeration)
  - New: `packages/visual-audit/manifests/<example>.ts` (1–2 proof entries)
  - New: `packages/visual-audit/*.test.ts` (unit tests, `tsx --test` pattern)
- **Rule Mapping:** AC1→package scaffold; AC2/AC11→two-mode engine + example manifests; AC3→Rule 1a render-scope; AC4→manifest registry/dedup; AC5→isolated-render default; AC6→hybrid compare; AC7→sibling-dimension tolerance; AC8→intra-box ratio tolerance; AC9→ts-morph content-variant catalog; AC10→color fidelity; AC12→public library API; AC13→testing/DoD inherited from Story 0.44 (dependency, see Pre-Coding Approval Gate).
- **Verification Plan:** `pnpm --filter @festgrid/visual-audit test` (unit tests for pure logic) + the example manifest entries themselves passing end-to-end (proving isolated-render, both audit modes, and all five rule classes against a real validated prototype); `pnpm --filter @festgrid/visual-audit lint` clean; `pnpm install` resolves the new `ts-morph`/`@playwright/test` dependencies without version conflicts against `apps/web`'s existing `@playwright/test@1.62.0`.

## Pre-Coding Approval Gate

- [ ] Scope confirmation
- [ ] Architecture and boundary confirmation
- [ ] Testing plan confirmation
- [ ] Explicit human approval state (Default: pending approval)
- [ ] Gate 1/2/3 prerequisites confirmed done or gap accepted — **Gate 3's gap (FIND-047) is BLOCKING per the user's explicit sequencing decision (2026-09-22): Story 0.44 must reach `done` before this story's `bmad-dev-story` starts. The Escape Hatch (AC13's original self-declared scoped DoD) was considered and rejected in favor of proper sequencing. Do not begin implementation until Story 0.44's status is `done` in `sprint-status.yaml`.**

## Testing Requirements

- [ ] Unit tests for pure comparison/tolerance/clustering/branch-enumeration logic (`tsx --test`, `packages/graphql-select` pattern)
- [ ] Integration proof via the example manifest entries themselves (isolated-render + both audit modes + all five rule classes, against a real validated prototype)

## Deliverables Checklist

- [ ] `packages/visual-audit` package scaffolded and wired into the pnpm workspace
- [ ] Manifest schema + registry with duplicate-triple rejection
- [ ] Isolated-component-render harness (Playwright 1.62 stories/gallery)
- [ ] Hybrid compare engine (computed-style primary, pixel diff secondary)
- [ ] All five rule classes implemented with their specified tolerance shapes
- [ ] Public, documented, importable API
- [ ] 1–2 example/proof manifest entries against a real validated prototype
- [ ] Unit tests + testing/DoD conforming to Story 0.44's tier (AC13)

## Out of Scope

- Authoring manifest entries for the remaining validated prototypes (deferred to each adopting story).
- Fixing BUG-040 (`EventCardDateBox` overflow) — a future story, though it should cite this tool's engine for its own AC once created.
- Building AD-27's masonry engine or its manifest entry — a future story (`IDEA-050`).
- **Gate 3 finding (FIND-047):** promoting a permanent testing-standard tier for meta-testing/tooling packages into `project-context.md` — split into **Story 0.44** (see below), not built as a byproduct of this story. **This is now a hard dependency, not a parallel/non-blocking item** — see `Depends on` note and Pre-Coding Approval Gate above.
- Wiring `bmad-dev-story`'s own verification step to automatically execute a `packages/visual-audit` manifest check — deferred to whichever story first cites a manifest entry from its own AC.

## Definition of Done

- [ ] AC satisfaction (AC1–AC13)
- [ ] Required tests passing (unit tests + example manifest entries)
- [ ] Lint and type checks passing for `packages/visual-audit`

## Completion Status

- [ ] Not started

## Dev Agent Record

### Agent Model Used

### Debug Log References

### Completion Notes List

### File List

### Story 0.44: Define the testing standard for meta-testing/tooling packages

**As a** developer,
**I want** `project-context.md`'s Testing Rules section amended with an explicit third tier for a "meta-testing/tooling package" (a package whose job is to help verify *other* code, e.g. `packages/visual-audit`, rather than application logic itself),
**So that** Story 0.43 and its future adopters (the AD-27 masonry engine story, the BUG-040 date-box fix story, and any later package in this same category) share one deliberate, project-wide testing/DoD convention instead of each inventing or silently copying whatever the first one happened to do.

**Acceptance Criteria:**

*   **Given** `project-context.md`'s Testing Rules section today only defines two tiers — `packages/domain` (100% unit coverage, "the *only* place unit tests should be written") and `apps/*` (testing-trophy + E2E DoD) — with no tier for a package like `packages/visual-audit` that is neither,
*   **When** this story ships,
*   **Then** `project-context.md` gains a third, explicitly named tier (e.g. "Meta-Testing / Tooling Packages") stating: what "done" testing looks like for such a package (e.g. unit tests for its pure logic, mirroring the existing non-`domain` small-package pattern such as `packages/graphql-select`'s `tsx --test`), whether the 100%-coverage rule applies (recommended: no, matching `graphql-select`'s own precedent, not `domain`'s), and how a proof/example artifact (e.g. `packages/visual-audit`'s own example manifest entries) counts toward its Definition of Done.
*   **And** Story 0.43's own Dev Notes/Definition of Done (already shipped with a scoped, self-declared decision under this gap's Escape Hatch) are reconciled against the new rule — if they already match, no change needed to Story 0.43; if they diverge, a follow-up correction is noted, not silently ignored.

**Note:** Split via a Gate 3 finding (`story-split-gate.md`, `FIND-047`), surfaced during `bmad-create-story`'s Story 0.43 drafting (2026-09-22, Winston persona): Story 0.43 is the first-of-a-kind dev-tooling/meta-testing package, and its own future adopters will inherit whatever testing convention it sets if this isn't promoted into a project-wide rule now. Numbered as a new sequential Epic 0 story per the tooling/infrastructure numbering rule (Epic 0's then-highest story was 0.43, the gap's own originating story). Not a hard prerequisite for Story 0.43 to be *implemented* — Story 0.43 AC13 requires it to document its own scoped decision in the meantime (Escape Hatch accepted, per its Pre-Coding Approval Gate checklist item).

### Story 0.45: Replace GridContainer's masonry engine with JS shortest-column placement

**As a** developer,
**I want** `GridContainer`'s (`packages/ui/src/core/grid-container.tsx`) masonry consumer path replaced with a real JS shortest-column-placement algorithm (measure each card's rendered height, place each next item into whichever column is currently shortest) instead of its current plain-CSS-Grid implementation, and `EventCard.tsx`'s masonry variant's `max-w-[230px]` cap removed in favor of the card filling its actual column width with its internal elements/font-size scaling responsively,
**So that** the Discovery masonry surface (`EventListView.tsx`) achieves true Pinterest-style independent per-column height flow instead of CSS Grid's row-locked height (Architecture Spine AD-27), and cards stop centering inside wide, mostly-empty grid cells on desktop viewports (user-reported, code-confirmed regression).

**Acceptance Criteria:**

1.  **Given** `GridContainer` today only implements plain CSS Grid, **When** this story ships, **Then** `GridContainer` gains a new `layout?: 'css-grid' | 'masonry'` prop, defaulting to `'css-grid'` — every existing non-masonry consumer is unaffected.
2.  **Given** AD-27 Rule 1 (JS shortest-column placement), **When** `layout="masonry"` is set, **Then** a new hand-rolled hook `useMasonryLayout` (`packages/ui/src/hooks/`) measures each child's rendered height and assigns each item to whichever column currently has the shortest accumulated height — no third-party masonry library is added.
3.  **Given** DESIGN.md's `components.grid.masonry` token documents `GridContainer(baseCols=2, colsStep=1)` as producing 2/3/4/5/6 columns across base/md/lg/xl/2xl, **When** `layout="masonry"` computes its column count, **Then** it derives the count from the same `baseCols`/`colsStep` formula already used by the `css-grid` path — no silent deviation from the validated token.
4.  **Given** AD-27's rejection of CSS Grid's row-locked height and CSS multi-column's reading-order regression, **When** `layout="masonry"` renders, **Then** columns are equal-width flex tracks that vary independently in height, and item placement order approximates left-to-right reading order.
5.  **Given** AD-27 Rule 2's required hydration/layout-shift strategy, **When** the component first renders server-side, **Then** `useMasonryLayout` places items round-robin as an estimated first pass, then reflows into true shortest-column placement post-hydration once `ResizeObserver`-backed measurement completes — also reflowing on breakpoint-driven column-count change and on any later height change of an already-placed item.
6.  **Given** `EventListView.tsx`'s two `GridContainer` call sites (loading skeleton and success grid) both pass `baseCols={2} colsStep={1}`, **When** this story ships, **Then** both call sites add `layout="masonry"`.
7.  **Given** `EventCard.tsx`'s masonry variant caps at `max-w-[230px]` regardless of actual grid-cell width (`EventCard.tsx:239`, plus its skeleton twin at line 146), **When** this story ships, **Then** both occurrences are removed so the card fills its actual column width.
8.  **Given** the user wants the card's internal elements/font-size to scale responsively instead of a hard width cap, **When** column width grows, **Then** this reuses the existing CSS-container-query mechanism already established for the masonry card (`EVENT_CARD_CONTAINER_CLASS`/`EVENT_CARD_BADGE_TEXT_SIZE_CLASS`, Story 1.i1l) — not a second, viewport-breakpoint-based mechanism.
9.  **Given** AD-27 Rule 3 ("verified by AD-26's rule-based audit mode, not a bespoke one-off test"), **When** this story ships, **Then** a new, real manifest entry is added at `packages/visual-audit/manifests/grid-container-masonry.ts`, mounting the real `GridContainer`(`layout="masonry"`)+`EventCard` components (not the existing synthetic proof-of-concept fixture) and encoding both the shared-column-width rule and the left-to-right placement-order rule.
10. **Given** i18n applicability, **When** this story ships, **Then** no new user-facing strings are introduced (purely structural/layout/CSS work).
11. **Given** the column-assignment logic is the most failure-prone part of this story, **When** this story ships, **Then** `useMasonryLayout` has dedicated unit tests, and `grid-container.test.tsx`/`EventCard.test.tsx` are updated for the new masonry path and the removed width cap respectively.

**Note:** Promotes `IDEA-050` (Architecture Spine AD-27), whose 2026-09-25 scope-widening note folds in the user-reported/code-confirmed `EventCard` max-width sizing bug. Drafted via `bmad-create-story`, 2026-09-25 — full ACs, Dev Notes (including the library-vs-hand-rolled and hydration-strategy research decisions AD-27 deferred to this story), and gate findings in `_bmad-output/implementation-artifacts/0-45-replace-grid-containers-masonry-engine-with-shortest-column-placement.md`.

### Story 0.46: Provision the AI Processor Lambda's image-processing runtime (memory, native-binary bundling, model assets)

**As a** developer,
**I want** the AI Processor Lambda (`AIProcessorLambda` in `apps/infrastructure/lib/festgrid-backend-stack.ts`) to be able to run `sharp` image processing and a TensorFlow.js face-detection model from inside its deployed bundle, with the memory, native-binary packaging and model-weight files they need,
**So that** Story 3.6n's detect/blur/resize stage is built against a runtime that actually exists, instead of discovering at deploy time that the Lambda has the 128 MB default memory, no native-module bundling and no way to ship model weights.

**Acceptance Criteria:**

1.  **Given** `AIProcessorLambda` today sets no `memorySize` (CDK default 128 MB) and no `architecture` (x86_64) (verified 2026-10-03; only `timeout: 300s` is set), **When** this story ships, **Then** it declares explicit `memorySize` and `architecture` values chosen from a measurement recorded in Dev Notes: peak memory of a face-detection pass (model load, inference, blur, resize) on at least one typical ~1080px source image and one large worst-case image, with the headroom stated. No other Lambda's configuration changes.
2.  **Given** `sharp` is not a dependency of `apps/backend` (only `packages/visual-audit` uses it) and `AIProcessorLambda`'s `NodejsFunction` bundles with esbuild defaults (no `nodeModules`, no native-module handling), **When** this story ships, **Then** `sharp` is added to `apps/backend` and bundled with the native binary matching the declared Lambda architecture, proven by (a) an infra test asserting the built asset contains that binary and (b) a one-off check in the real Lambda runtime (non-prod stage or the Lambda container image) that `sharp` loads and resizes a fixture, with the result recorded in Dev Notes.
3.  **Given** esbuild copies no non-JavaScript files, **When** this story ships, **Then** the SSD MobileNetV1 weights from `@vladmandic/face-api` (`ssd_mobilenetv1_model.bin` ~5.6 MB plus its manifest) ship inside the bundle (via `bundling.commandHooks` or an equivalent) and are loadable at runtime from a documented path (e.g. under `LAMBDA_TASK_ROOT`); an infra test asserts they are present in the asset.
4.  **Given** `@vladmandic/face-api`'s default Node entry (`dist/face-api.node.js`, v1.7.15) `require`s the native `@tensorflow/tfjs-node`, which contradicts Architecture Spine AD-28 Rule 3's "pure npm, no native binaries", **When** this story ships, **Then** the TensorFlow.js backend is chosen explicitly and recorded: pure-JS CPU (`@tensorflow/tfjs` plus `tfjs-backend-cpu`; no native binary, slowest), WASM (`tfjs-backend-wasm`; the `.wasm` files must be shipped like the weights), or native `tfjs-node` (fastest; needs an AD-28 amendment and its own bundling). Cold start and per-image detection latency are measured on the same fixtures as AC1 for the chosen backend. If the choice departs from AD-28 Rule 3's wording, AD-28 is amended through `bmad-correct-course`/`bmad-architecture` rather than silently diverged from. **Resolved (user decision, 2026-10-03, create-story): the WASM backend.** The `.wasm` files are shipped like the weights, and the story records its reading of AD-28 Rule 3 for a `.wasm` binary (platform-independent, not a compiled Node addon).
5.  **Given** `AIProcessorLambda`'s 300 s timeout equals `AIProcessingQueue`'s 300 s visibility timeout and `maxReceiveCount` is 3, **When** this story ships, **Then** the measured worst-case duration of the face-detection stage is compared against both and the headroom recorded. If the stage can approach either limit, the story states the guard Story 3.6n must adopt (e.g. a remaining-time check via `context.getRemainingTimeInMillis()`, or running the stage after the post is marked extracted) without implementing 3.6n's stage itself.
6.  **Given** Lambda's deployment-package limits (50 MB zipped, 250 MB unzipped), **When** this story ships, **Then** the bundle's zipped and unzipped size with the new dependencies is recorded and within limits, or the story records the alternative taken (Lambda layer or container image) and why.
7.  **Given** this story provisions the runtime only, **When** it ships, **Then** no face-detection stage is wired into `process-ai-job.ts` (that is Story 3.6n), existing `lambdas/ai-processor.ts` behavior is unchanged, and `festgrid-backend-stack.test.ts` gains assertions for the memory, architecture and asset checks above.

**Note:** Gate 1 finding ("depends on infra that has no IaC/deploy story") from the CC-023 batch readiness sweep (`batch-cc-023-face-blur-audit-readiness.md`, 2026-10-03, Winston persona), surfaced while sweeping Story 3.6n. Numbered as a new sequential Epic 0 story per the tooling/infrastructure rule (Epic 0's then-highest story was 0.45), following the precedent of Story 0.27 (notifier Lambda infrastructure) and Story 0.33 (post-media bucket), which also put single-consumer Lambda/infra provisioning in Epic 0. **Hard prerequisite for Story 3.6n.** Not a prerequisite for 3.6m, 3.6o or 3.6p.

### Story 0.47: Build the reusable ConfirmActionDialog primitive

**As a** developer,
**I want** a reusable, generic focus-trapping confirmation dialog primitive (`ConfirmActionDialog`, `packages/ui/src/core/`) implementing `EXPERIENCE.md`'s merge-confirmation contract (opening moves focus into the dialog; Cancel returns focus to the triggering control with no further action; Confirm commits, closes, and returns focus to the triggering control),
**So that** Story 3.6w's "merge two events" confirmation step — and any future destructive moderator/user action that needs an explicit confirm-before-commit step — can reuse one accessible, tested dialog instead of each feature hand-rolling its own focus-trap logic.

**Acceptance Criteria:**

*   **Given** `EXPERIENCE.md`'s CC-024 "Moderator tools" entry's confirmation-step paragraph, **when** a consuming feature renders `<ConfirmActionDialog open title description confirmLabel cancelLabel onConfirm onCancel />`, **then** opening it traps focus inside the dialog, `Escape`/overlay-click behave identically to Cancel, and closing by either path returns focus to the element that had focus immediately before the dialog opened.
*   **And** it is built on `@radix-ui/react-dialog` (already pinned in `apps/web`, `^1.1.21`, added fresh to `packages/ui` at the same version) rather than hand-rolled focus-trap logic.
*   **And** `onConfirm` may return a `Promise`; while pending, Confirm/Cancel/`Escape`/overlay-dismiss are all disabled; on rejection the dialog stays open and re-enables; on resolution the consumer closes it (the primitive does not auto-close on success).
*   **And** it reuses `DESIGN.md`'s existing `components.modal` overlay/dialog tokens and the existing `Button` component's `default`/`destructive`/`outline` variants — no new modal chrome or button styling.
*   **And** it ships its own integration test suite covering focus-trap-in, `Escape`/overlay/Cancel-all-return-focus, the Confirm busy-state resolve/reject paths, and variant rendering.

**Depends on:** None.

**Note:** Gate 2 (UI Complexity & Reusability) finding surfaced while creating Story 3.6w (2026-10-05, `bmad-create-story`) — `EXPERIENCE.md`'s merge-confirmation step specifies true focus-trap/focus-return semantics no existing primitive provides (`packages/ui`'s only "modal," `PwaInstallIosModal`, is non-trapping; `apps/web`'s own Radix-backed `components/ui/dialog.tsx` is real but `apps/web`-local, so Story 3.6w cannot import it without inverting the package-dependency direction). User confirmed via `AskUserQuestion`: split into its own reusable primitive rather than build it inline inside Story 3.6w, matching the Story 0.18/0.19/3.6ua split precedent. Numbered as a new sequential Epic 0 story (Epic 0's then-highest story was 0.46). **Hard prerequisite for Story 3.6w.**

### Story 0.48: Mount-stable masonry engine — eliminate reflow remount + keyboard focus loss (FIND-052)

**As a** developer,
**I want** `GridContainer`'s `layout="masonry"` render path rebuilt on a mount-stable DOM structure — one flat parent with every item keyed `key={itemIndex}` directly under it (never regrouped under a per-column parent), positioned via `position: absolute; transform: translate(x, y)` once real heights are known, with the container's own height sourced from new `columnHeights`/`itemOffsets` fields `useMasonryLayout` exposes — instead of today's per-column `<div>` parents that force React to unmount+remount any item whose column assignment changes,
**So that** a column-count-changing viewport resize or an earlier item's async image-load height change (both routine, frequently-triggered events on Discovery's real masonry surface, not edge cases) stop unmounting/remounting the majority of the list and silently dropping a keyboard user's focus out from under them.

**Acceptance Criteria:**

1. The masonry render path uses one flat parent, every item a direct `key={itemIndex}` child — no per-column wrapper `<div>` — so a column reassignment is always an in-place update, never an unmount+mount.
2. Two-phase render: Phase 1 (`!hasMeasured`, covers SSR output) keeps items in real, in-flow CSS Grid placement (`gridColumn` per item, native auto-row stacking, no explicit container height) so the browser computes a genuine non-zero height with zero JS/measurement dependency — avoiding the Cumulative-Layout-Shift regression a naive always-absolute-position design would introduce. Phase 2 (`hasMeasured`) switches each item to `position: absolute` + `transform: translateY(...)` (keeping `gridColumn` so horizontal position/width is still resolved by native CSS Grid, not JS pixel math) and sets the container's explicit height from `columnHeights`.
3. `useMasonryLayout` exposes two new fields derived from its existing placement loop: `columnHeights: number[]` (final per-column accumulated height) and `itemOffsets: number[]` (each item's own accumulated-height-before-it, for its `translateY`).
4. Native keyboard Tab order changes from column-major (today) to index-major (matching visual/reading order) in both phases — called out as its own explicit, user-visible behavior change, not silently absorbed into the remount fix.
5. The `baseCols`/`colsStep`-derived column-count formula (2/3/4/5/6 across breakpoints) is completely unchanged.
6. Re-running the FIND-052 investigation's four scenarios against the new engine shows zero remounts and full focus-survival among items that change column (previously 4/6 and 3/6 remounted with focus lost in two of the four scenarios).
7. A new regression scenario proves the Phase 1→Phase 2 transition itself causes zero remounts of any already-mounted item.
8. The investigation test (`grid-container.find052.investigation.test.tsx`) is promoted into a permanent, renamed regression suite with its documenting-only assertions rewritten into hard pass/fail proof.
9. All DOM-selector-dependent test/tooling consumers (`grid-container.test.tsx`, `EventListView.test.tsx`, `packages/visual-audit`'s manifest + Playwright proof) are updated for the new per-item column-index attribute and continue passing.
10. The `packages/visual-audit` manifest (the only harness that exercises the real, un-hydrated SSR/Phase-1 render) gains an explicit non-collapsed-height assertion proving AC2's CLS-avoidance holds in real browser layout, not just jsdom.
11. The default `css-grid` layout path is completely unaffected.
12. No new user-facing strings (i18n N/A).
13. DESIGN.md's `components.grid.masonry` token comment is reconciled to describe the new mechanism while preserving documented column-count/equal-width semantics.

**Note:** Promotes backlog row `FIND-052` (deferred from Story 0.45's code review, 2026-09-26; investigated by `bmad-quick-dev` 2026-10-05, see `deferred-work.md`). Drafted via `bmad-create-story`, 2026-10-05 — all three Story Split Gates run fresh (no gap found; Gate 2's two findings incorporated as AC4/AC13). The two-phase render design (AC2) was resolved via `AskUserQuestion`: the investigation's own proposed design (transform-positioned absolute items from the start) left a CLS/SSR-collapse gap it didn't address; the user chose the two-phase mitigation over shipping that gap or a cruder estimated-height fallback. Full ACs, Dev Notes, and gate findings in `_bmad-output/implementation-artifacts/0-48-mount-stable-masonry-engine-fix-reflow-remount-and-focus-loss.md`.

### Story 0.49: Add z-index layering tier tokens and the OVERLAY_MODAL_Z constant

**As a** developer,
**I want** the five z-index layering tiers Architecture Spine AD-33 defines expressed as named `theme.extend.zIndex` tokens in `apps/web/tailwind.config.ts`, mirrored into `packages/visual-audit/vendor/tailwind.config.cjs`'s offline theme, and a single shared `OVERLAY_MODAL_Z` class-name constant exported from `packages/ui`,
**So that** Stories 0.49a–0.49d have one real mechanism to adopt instead of each independently inventing its own tier class.

**Acceptance Criteria:**

1. `apps/web/tailwind.config.ts` gains `theme.extend.zIndex: { chrome: '40', 'overlay-sticky': '45', 'overlay-modal': '50', 'overlay-blocking': '60' }`. Local tier (`z-0`/`z-10`/`z-20`/`z-30`) stays Tailwind's bare scale, no token added.
2. No CSS custom property is added for any of the four values — Tailwind-config-only, per AD-33's "Considered and rejected."
3. A new `packages/ui/src/core/overlay-z.ts` exports `OVERLAY_MODAL_Z = 'z-overlay-modal'`, re-exported from `packages/ui/src/index.ts`.
4. The same four tokens are mirrored into `packages/visual-audit/vendor/tailwind.config.cjs`'s `theme.extend`, and `pnpm --filter @festgrid/visual-audit build:vendor-tailwind` is re-run — a defensive measure; no current visual-audit fixture is affected (confirmed by content-glob audit at story-creation time).
5. No snapshot/screenshot/rendered-output test changes — a pure build-config/constant-definition story.
6. `project-context.md`'s "Layering" rule and `DESIGN.md`'s cross-reference comment (already written by the `bmad-architecture` pass) are not re-edited.

**Note:** Routes IDEA-060 (Architecture Spine AD-33) into code. Drafted via `bmad-create-story`, 2026-10-06. Gate 3 found that `packages/visual-audit`'s vendor Tailwind config is a second, hand-maintained theme that won't automatically inherit AD-33's new tokens; mitigated here with a defensive mirror (AC4), with the general two-config sync-debt recorded as backlog finding `FIND-077` rather than blocking this story (nothing in this epic's scope is currently affected). Full ACs, Dev Notes, and gate findings in `_bmad-output/implementation-artifacts/0-49-add-z-index-layering-tier-tokens-and-the-overlay-modal-z-constant.md`.

### Story 0.49a: Migrate the Radix UI wrappers to the Overlay-modal tier

**As a** developer,
**I want** `dialog.tsx`, `select.tsx`, `sheet.tsx` (`apps/web`) and `popover.tsx` (`packages/ui`) to source their `z-50` stacking class from `OVERLAY_MODAL_Z` instead of each inlining its own literal,
**So that** every dialog/sheet/select/popover is provably on the same named tier, and a future re-tiering is a one-file edit.

**Acceptance Criteria:**

1. `dialog.tsx`'s `DialogOverlay`/`DialogContent` both use `OVERLAY_MODAL_Z` in place of their literal `z-50`.
2. `select.tsx`'s `SelectContent` does the same.
3. `sheet.tsx`'s `SheetOverlay` and `sheetVariants`'s base class do the same.
4. `popover.tsx`'s `PopoverContent` does the same (relative import, not the `@festgrid/ui` barrel, to avoid a self-import cycle).
5. No resolved z-index value changes anywhere (all four stay at 50) — a pure token-name substitution.
6. Every existing test exercising any of the four components passes unmodified.

**Note:** Depends on Story 0.49. Drafted via `bmad-create-story`, 2026-10-06. Full ACs, Dev Notes, and current-code references in `_bmad-output/implementation-artifacts/0-49a-migrate-the-radix-ui-wrappers-to-the-overlay-modal-tier.md`.

### Story 0.49b: Migrate AppShell, UserMenu's backdrop, and the blocking loader to their named tiers

**As a** developer,
**I want** `AppShell.tsx`'s two chrome sites and `UserMenu.tsx`'s mobile backdrop to use `z-chrome`, and `blocking-loader.tsx` to use `z-overlay-blocking`,
**So that** the app's permanent chrome and its one full-screen blocking state are each on their correctly-named tier instead of a raw `z-40`/`z-[60]` literal.

**Acceptance Criteria:**

1. `AppShell.tsx`'s mobile tab bar and desktop sidenav rail both move from `z-40` to `z-chrome`.
2. `UserMenu.tsx`'s mobile backdrop (only) moves from `z-40` to `z-chrome`. Its "Main Menu Container" (`z-50`) is explicitly excluded — Gate 2 found it is a hand-rolled, no-`isolate` menu that belongs on the Overlay-modal tier instead; it migrates in Story 0.49c, alongside `NavRailItem.tsx`'s tooltip (same reclassification).
3. `blocking-loader.tsx` moves from the non-Tailwind-scale `z-[60]` literal to `z-overlay-blocking`.
4. No resolved value changes (40, 40, 60 unchanged) — pure token-name substitutions.
5. Every existing `AppShell`/`UserMenu`/`BlockingLoader` test passes unmodified.

**Note:** Depends on Story 0.49. Drafted via `bmad-create-story`, 2026-10-06. Gate 2 (run against the original draft, which had bundled all of AppShell/NavRailItem/UserMenu into one "chrome" story) found a file-level conversion would wrongly drop UserMenu's menu panel and NavRailItem's tooltip from 50 to 40 — a real stacking regression; AC2 carves that out to Story 0.49c instead. Full ACs and Dev Notes in `_bmad-output/implementation-artifacts/0-49b-migrate-appshell-usermenus-backdrop-and-the-blocking-loader-to-their-tiers.md`.

### Story 0.49c: Migrate the events-feature overlay/menu/tooltip sites and the post-selection summary bar

**As a** developer,
**I want** `CalendarOverflowDialog.tsx`, `AIFilterOverlay.tsx`, `EventDetailView.tsx`'s two overlay sites, `UserMenu.tsx`'s menu panel, and `NavRailItem.tsx`'s tooltip to use `OVERLAY_MODAL_Z`, and `summary-bar.tsx` to move onto `z-overlay-sticky`,
**So that** every hand-rolled overlay is on the provably-correct tier, and the sticky action bar stops tying with true overlays at a shared `z-50`.

**Acceptance Criteria:**

1. `CalendarOverflowDialog.tsx`'s `OVERLAY_CLASS` (the one AD-33 Rule 2 explicitly names as misclassified) moves from `z-40` to `OVERLAY_MODAL_Z` — a real value change (40→50).
2. The same file's `DIALOG_SURFACE_CLASS` moves from its literal `z-50` to `OVERLAY_MODAL_Z` — value unchanged.
3. `AIFilterOverlay.tsx`'s one overlay moves to `OVERLAY_MODAL_Z`.
4. `EventDetailView.tsx`'s kebab dropdown and "Add to Calendar" dialog both move to `OVERLAY_MODAL_Z`.
5. `UserMenu.tsx`'s menu panel and `NavRailItem.tsx`'s tooltip both move to `OVERLAY_MODAL_Z` (reclassified from Chrome by Gate 2; value unchanged at 50).
6. `summary-bar.tsx` moves from `z-50` to `z-overlay-sticky` — a real value change (50→45), fixing IDEA-060's own capture finding (17 things tied at `z-50`, DOM order silently deciding).
7. A manual smoke check confirms both value changes behave correctly — specifically that an open Dialog/Sheet/Select/Popover now always covers the summary bar, which did not reliably hold before.
8. Every existing test for the six touched components passes unmodified.

**Note:** Depends on Story 0.49; shares `UserMenu.tsx` with Story 0.49b (different line — sequencing only, not a logical dependency). Drafted via `bmad-create-story`, 2026-10-06, as the direct result of Gate 2's finding described in Story 0.49b's Note. Full ACs and Dev Notes in `_bmad-output/implementation-artifacts/0-49c-migrate-the-events-feature-overlay-menu-tooltip-sites-and-the-summary-bar.md`.

### Story 0.49d: Migrate the location-picker and subscribe-account suggestion dropdowns to Overlay-modal

**As a** developer,
**I want** the hand-rolled suggestion dropdowns in `LocationPickerField.tsx`, `LocationPickerMapPanel.tsx`, and `subscribe-account-dialog.tsx` to use `OVERLAY_MODAL_Z`,
**So that** every hand-rolled, no-`isolate` overlay — not just the ones AD-33's text names individually — is covered by AD-33 Rule 2's blanket migration scope.

**Acceptance Criteria:**

1. `LocationPickerField.tsx`'s suggestions dropdown moves to `OVERLAY_MODAL_Z`.
2. `LocationPickerMapPanel.tsx`'s suggestions dropdown does the same (its separate `z-10` Search Overlay wrapper is Local tier, untouched).
3. `subscribe-account-dialog.tsx`'s inline suggestions dropdown does the same, importing from the `@festgrid/ui` barrel (this file is in `apps/web`).
4. No resolved value changes (all three stay at 50).
5. Every existing test for the three touched components passes unmodified.

**Note:** Depends on Story 0.49. None of these three sites is individually named in AD-33's text — they surfaced from a full repo grep during story creation and fall under Rule 2's blanket scope. Drafted via `bmad-create-story`, 2026-10-06. Full ACs and Dev Notes in `_bmad-output/implementation-artifacts/0-49d-migrate-the-location-and-subscribe-account-suggestion-dropdowns-to-overlay-modal.md`.

### Story 0.49e: Ratchet — no raw tier-value class, and no inlined Overlay-modal literal

**As a** developer,
**I want** an enforced Vitest test that fails if any file under `packages/ui/src` or `apps/web/src` contains a raw z-40/45/50/60 class instead of its named token, or inlines `'z-overlay-modal'`/`'z-50'` instead of importing `OVERLAY_MODAL_Z`,
**So that** a sixth file cannot reintroduce the defensive-bump/magic-number pattern AD-33 exists to close.

**Acceptance Criteria:**

1. A new Vitest test scans `packages/ui/src` and `apps/web/src` (excluding tests/stories/generated) and fails on any whole-token `z-40`/`z-45`/`z-50`/`z-60`/`z-[40]`/`z-[45]`/`z-[50]`/`z-[60]` match.
2. `packages/ui/src/core/overlay-z.ts` is exempted from the second assertion only (it must contain the literal `'z-overlay-modal'` to define the constant).
3. The test also fails if any other file inlines the literal `'z-overlay-modal'` string instead of importing `OVERLAY_MODAL_Z`.
4. `z-0`/`z-10`/`z-20`/`z-30` (Local tier) are never flagged — no reliable static check for `isolate` correctness exists (AD-33 Rule 4); that stays a code-review convention.
5. The test passes cleanly (0 failures) once run against the tree produced by Stories 0.49-0.49d.
6. Implemented as a plain Vitest source-scan test — no ESLint rule, no new CI job (AD-33 Rule 4's explicit mandate, since `packages/ui`'s only ESLint config doesn't cover `apps/web/src`).

**Note:** Depends on Stories 0.49-0.49d (its own pass/fail check requires their migration to be done); sequenced last. Drafted via `bmad-create-story`, 2026-10-06. Full ACs, test design, and the deliberate regression-probe verification step in `_bmad-output/implementation-artifacts/0-49e-ratchet-no-raw-tier-value-class-or-inlined-overlay-modal-literal.md`.

### Story 0.51: Close backend integration test row leaks and add a permanent row-count ratchet

**As a** developer,
**I want** FestGrid's backend integration test suite (`apps/backend/src/**/*.test.ts`, run via `tsx --test`/node:test) to stop leaving extra rows behind in whichever Postgres database `DATABASE_URL` points at, and a permanent automated check that fails the run the instant any test regresses on this,
**So that** running the backend suite — repeatedly, against a developer's own persistent local dev DB, or against CI's own ephemeral one — never again silently accumulates rows that later break or slow down tests, as happened today (dev DB held 72 `posts` rows vs. the known 35-row fixture-seed baseline) and as happened separately when a 30k-row volume-seed pollution incident failed 12 tests and ran the suite ~7x slower.

**Acceptance Criteria:**

1. Four specific backend test files under `apps/backend/src/lib/posts/` (`persist-post-account-associations.test.ts`, `mark-post-extracted.test.ts`, `enqueue-post-for-processing.test.ts`, `persist-unprocessed-payload.test.ts`) each gain FK-safe, targeted row cleanup matching the explicit `t.after`/`t.afterEach` convention already used by ~95 of their ~99 DB-touching sibling test files — not a new abstraction.
2. `packages/database/index.ts` re-exports the existing `getTablesInDeleteOrder()` FK-safe table helper (`delete-order.ts`), reused by a new permanent guard script rather than a second FK-walk implementation.
3. `apps/backend` gains a new wrapper script that snapshots every table's row count before and after the real test command runs, failing the run (even if every individual test passed) if any table holds more rows afterward — wired in as the new `"test"` npm script.
4. CI (`.github/workflows/ci.yml`, `turbo.json`) needs zero edits — it already delegates to this same per-package `test` script via `turbo run test`, so it inherits the guard automatically.
5. No dedicated test database, schema, per-run template copy, or new environment variable is introduced for test-target selection.

**Note:** Promotes backlog row `FIND-064`, re-scoped via `AskUserQuestion` during `bmad-create-story` drafting (2026-10-06) — the row originally proposed "a dedicated test database or per-test cleanup"; the user rejected the dedicated-database/schema/template-copy direction (parallel sessions already use separate local Postgres instances, so cross-session collision was never the real risk) and re-scoped to exactly this story's AC1-5: fix the specific leaking files found, and add a permanent automated regression guard. All three Story Split Gates run fresh (no gap found — `epic-0-readiness.md`'s sweep only covers Stories 0.1-0.19 and predates this story's subject). Full ACs, Dev Notes (including the full audit evidence table and the rejected-alternatives rationale), and gate findings in `_bmad-output/implementation-artifacts/0-49-close-backend-test-row-leaks-and-add-a-permanent-row-count-ratchet.md`.

### Story 0.55: Add one active-event selector and one data-script harness for backfills and sweeps

**As a** developer,
**I want** one tested definition of an "active" event and schedule, and one harness for data-writing scripts,
**So that** every Epic 11 backfill, re-geocode and recompute touches the same set of events and carries the same `--dry-run`, `--apply` and rollback safety, as the owner's backfill rule (2026-11-26) requires.

**Acceptance Criteria:**

1. **Given** the owner's backfill rule (a schedule is active when its end date, else its start date, is not past in its own time zone; an event is active when one of its schedules is), **then** one selector in `packages/graphql-select` (or `packages/domain` for the pure date rule) builds that condition from the existing BUG-096 cutoff (`buildPastCutoffDateSql`, `packages/graphql-select/past-cutoff-sql.ts`) with `hide_after_days = 0`, and returns active event ids and active schedule ids; it never re-implements the cutoff.
2. **And** tests on fixtures: an event whose last schedule ended yesterday in its own time zone is not active; one ending today is active; a multi-day schedule that started before today is active; a schedule with no end date uses its start date; a schedule in another time zone uses its own day; a null time (PR #268) behaves like today's cutoff.
3. **And** one script harness for `apps/backend/scripts/` gives every data-writing script `--dry-run` (the default, prints counts by outcome and writes nothing), `--apply` (refused without the writer credential), and a rollback copy of every row it changes written before the change (a file or a backup table, named in the output), plus a restore command; unit tests cover the refusal, the dry run writing nothing and the rollback copy round trip on the test database.
4. **And** the selector and harness are used by Stories 11.7 (recompute step), 11.11, 11.12, 11.15, 11.16 and 11.21; this story changes no data and runs nothing against production.

**Note:** Added 2026-11-27 by `bmad-epic-readiness-check` for Epic 11 (Gate 3, tooling gap; report `epic-readiness/epic-11-readiness.md`, finding G3-1). Six Epic 11 stories need the same "active" rule and the same script safety, but no story owns them: the cutoff exists only inside the list query (`past-cutoff-sql.ts`) and the inline `isPastEvent` expression in the resolvers, and the only existing backfill script (`backfill-overnight-end-dates.ts`) has `--apply` but no rollback copy. It adds no decision to CC-261124-vjh; it builds once what the proposal's backfill rule asks of each script. Placement in Epic 0 follows the numbering rule; the owner may move it into Epic 11 (question Q3 of the report). Stories 0.52 to 0.54 have no section in this file (standalone, see `sprint-status.yaml`), hence 0.55.

### Story 0.56: Check in CI that the web's GraphQL documents work against the API that is live during the deploy

**As a** developer,
**I want** CI to fail when a pull request's web queries name a field the deployed API does not serve yet, or when its API change breaks a query the deployed web still sends,
**So that** the 2.5 to 3 minutes between the web going live (Vercel) and the API going live (AWS) never break a page, as the `timezone` argument of PR #293 did for 2m41s.

**Acceptance Criteria:**

1. **Given** a pull request, **when** CI runs, **then** a job validates every document under `apps/web/src/**/*.graphql` of the pull request against the backend schema (`apps/backend/src/schema/**/*.graphql`) of the base branch, and fails on any unknown field, argument, type or enum input value. That schema is the API that answers the new web while the API deploy is still running.
2. **And** the same job validates every web document of the base branch against the pull request's schema, and fails on a removed field, argument or type, or on a field that became non-null in an input. Those documents are what the deployed web and stale open tabs keep sending after the API deploys.
3. **And** a failure names the document, the field and the fix: put the API addition in an earlier pull request and merge the web change only after that pull request's `deploy-infrastructure` job is green; or stop reading a field in a web pull request before an API pull request removes it.
4. **And** an accepted exception is a named entry with a reason and a source in one file, visible in review; the check itself makes no network call and reads no secret: it reads only the repository's files and local git objects, and the history it needs is provided by the checkout step; it runs in the `ci` job of `.github/workflows/ci.yml`, after codegen.
5. **And** tests: a fixture pair where the web adds a field the base schema lacks fails; a pair where the API removes a field a base document reads fails; an additive API change with an unchanged web passes; a listed exception passes.

**Note:** Added 2026-12-01 by `bmad-epic-readiness-check` for Epic 12 (Gate 3, tooling gap; report `epic-readiness/epic-12-readiness.md`, finding G3-1). Five Epic 12 stories (12.1, 12.3, 12.4, 12.7, 12.10) and three Epic 11 stories (11.7, 11.13, and 11.22 as built) change the schema and the web queries together. Vercel deploys the web from Git on its own, before `db-migrate` and `deploy-infrastructure` run, and the web codegen (`apps/web/codegen.ts`) checks documents only against the schema of the same commit, so nothing catches a mismatch. The readiness report gives the split for each Epic 12 story by hand; this story makes CI enforce it. Owner answer Q1 (2026-12-01): keep this story and run it before Story 12.1. CI cannot tell whether the API is deployed, so a web pull request that reads a new field still waits for a green `deploy-infrastructure` job; this check only fails the pull request that would break the window.

### Story 0.57: Pass a trusted client IP to the API and add a per-IP fixed-window rate limit

**As a** developer,
**I want** the API to know the visitor's IP only when it can trust it, and one keyed fixed-window limiter for public operations,
**So that** public operations such as the phone reveal (Story 12.10) can be limited per visitor, as the planned AD-7 amendment requires.

**Acceptance Criteria:**

1. **Given** a browser call through the web proxy (`apps/web/src/app/api/graphql/route.ts`), **then** the proxy forwards the visitor's IP together with a proxy secret header; the backend context (`apps/backend/src/lib/auth/context.ts`) trusts the forwarded IP only when the secret matches, and otherwise uses the API Gateway source IP. A forged forwarding header sent straight to the API Gateway URL is ignored (test). The secret lives in `.env` / AWS and Vercel settings, with no fallback in code; creating it is a local step.
2. **And** one limiter, generalised from `takeAlertEmailBudget` (`alert-email-budget-store.ts`, same compare-and-swap fixed window, same pure rule `evaluatePromptFilterRateLimit`), takes a key and limits; an IP key is stored hashed, never as the raw IP.
3. **And** a prune step for IP keys runs in the job-engine sweep's `retention` step (today's prune matches only `moderator-notify:` keys); the infra docs are updated for the new step.
4. **And** `Mutation.reportSystemError` keeps its global budget unchanged; whether it also gets a per-IP limit is left to a later story.
5. **And** a missing or wrong proxy secret puts all browser visitors in the proxy's IP bucket, so it is logged (no secret value) and alerted through the existing system alert path, rate-limited like other alerts (owner answer Q2, 2026-12-01); `bmad-create-story` names the path.
6. **And** tests: concurrent calls from one IP never exceed the maximum; two IPs have separate budgets; a missing or wrong proxy secret falls back to the source IP and raises the log and the alert.

**Note:** Added 2026-12-01 by `bmad-epic-readiness-check` for Epic 12 (Gate 3, tooling gap; report `epic-readiness/epic-12-readiness.md`, finding G3-2). Today no per-IP limit can work: the browser's GraphQL calls reach the API from the web proxy's addresses, the proxy forwards only `authorization`, and nothing in `apps/backend` reads a client IP. Consumers: Story 12.10 (the reveal, and the per-IP budget on `/go/` for WhatsApp and phone options, finding G1-4) and any later public operation. It changes the shared proxy, the auth context and the rate-limit store, so it is tooling, not one story's task; owner answer Q2 (2026-12-01): it stays in Epic 0.

### Epic 1: Core App and Event Discovery

Users can discover and browse events.
**FRs covered:** FR1, FR2, FR3, FR4, FR13, FR14, FR63
**Architecture & UX compliance:** All event retrieval in this epic must go through the backend GraphQL API using the Unified Query DSL (AD-1/AD-2) — never directly from the database or domain package. Shareable search/filter state must use URL state (AD-4, `nuqs`). `bmad-create-story` must run the Architecture/Infra Completeness, UI Complexity & Reusability, and Foundational/Cross-Cutting Dependency gates from `story-split-gate.md` for every story below; the splits already reflected here (1.3a/1.3b, 1.6a) — and the promotion of shared tooling into Epic 0 Stories 0.6-0.8 — are the result of applying those gates retroactively to this epic.

### Story 1.1: Create initial database tables

**As a** developer,
**I want** to create the initial database tables for Events, Schedules, Users, Locations, and Subscriptions,
**So that** the core features of the application can be built upon a solid data foundation.

**Acceptance Criteria:**

*   **Given** the Drizzle ORM migration tool is set up,
*   **When** I run the migration script,
*   **Then** the `events`, `schedules`, `users`, `user_locations`, `subscriptions`, and `api_keys` tables are created in the database with the correct columns and relationships.

### Story 1.2: Seed database with mock data

**As a** developer,
**I want** to have a script that seeds the database with mock event data,
**So that** I can develop and test the event discovery features with realistic data.

**Acceptance Criteria:**

*   **Given** the database schema is set up,
*   **And** we have a defined set of mock data including locations, Instagram post URLs, image URLs, and SocialMediaAccountProfile data,
*   **And** all foreign key relationships in the mock EventInfo data are populated with corresponding mock data,
*   **When** I run the seed script,
*   **Then** the database is populated with a set of mock events, including names, dates, locations, schedules, performers, and all related nested data.

### Story 1.2a: Create posts table and link seeded events to their source post

**As a** developer,
**I want** a `posts` table (matching the PRD's `Post` interface plus a `subscriptionId` reference and `publishedAt` timestamp — the same shape Story 3.3a specifies for the social-media scraping pipeline) created now, and the `events` table extended with a nullable `postId` foreign key referencing it,
**So that** `EventCard` (Story 1.3b) and the events GraphQL API (Story 1.3a) can resolve an event's real image via its source post — matching the PRD's actual data model, where `EventInfo` (PRD §4.1) has no image field of its own because images travel via `Post.imageUrl` (PRD §4.7) — instead of Epic 3's scraping pipeline being the only story that ever populates this table.

**Acceptance Criteria:**

*   **Given** Story 1.1's tables exist, **when** the migration script runs, **then** a `posts` table is created with `id` (uuid pk), `subscription_id` (FK to `subscriptions`, nullable), `content` (text), `image_url` (text, nullable), `post_url` (text, nullable), `is_extracted` (boolean, default false), `published_at` (timestamp), and standard timestamps — exactly the shape Story 3.3a's original AC specified — indexed on `subscription_id` and `published_at`.
*   **And** the `events` table gains a nullable `post_id` column (FK to `posts.id`), via a new Drizzle-kit-generated migration (AD-3).
*   **And** `packages/shared-types`'s `EventInfo` interface gains an optional `postId?: string`; no direct image field is added to `EventInfo` — the image is a runtime-computed field resolved via the post relationship, mirroring how `isFavorited`/`isAddedToCalendar` are already documented as runtime-computed rather than stored on the base type.
*   **And** `packages/database/seed.ts` is updated to create one `posts` fixture row per existing fixture event (linked to that event's matching subscription, e.g. `FIXTURE_SUBSCRIPTIONS[0].id`), populated with the `image_url` currently embedded as text inside that event's `description` field, and each fixture event's `post_id` is set to reference its corresponding new post row; the `"Poster image: ..."` substring is removed from `description` once the URL lives in its proper structured column.
*   **And** the seed integration test (`packages/database/seed.integration.test.ts`, from Story 1.2) is extended to assert the new `posts` table's row count and that every fixture event's `post_id` resolves to a `posts` row with a non-null `image_url`.
*   **And** this story does not implement any of the actual scraping/persistence logic for real scraped posts (writing newly-scraped posts, updating `is_extracted`) — that remains Story 3.3a's scope, narrowed to build on top of the table this story creates rather than creating it from scratch (see the amendment note on Story 3.3a).

**Note:** This story exists because of a Data Type Compatibility gap surfaced while creating Story 1.3b (`EventCard`) — the PRD's `EventInfo` interface has no image field, because event images are meant to travel via the source `Post.imageUrl`, not a field on the event itself. Story 3.3a already defines the target `posts` table shape but scoped it to Epic 3's scraping pipeline, chronologically after Epic 1. Since Epic 1's `EventCard`/events API need real, non-placeholder images sooner, this story pulls the table-creation portion of Story 3.3a's scope earlier — following the Story 1.1 precedent of scoping originating tables to the epic that first needs them — and narrows Story 3.3a accordingly. Classified as a shared data-ownership gap per `story-split-gate.md`'s numbering rule, positioned immediately after Story 1.2 (which it extends) and before Story 1.3a (its first consumer).

**Amendment (2026-08-01, source-attribution requirement via `bmad-correct-course`):** Add a nullable `original_post_url` column to `posts` (new Drizzle-kit migration — this table is already implemented and this story is `review` status), populated by the scraper adapter when it can derive the canonical original-platform URL for a post (PRD §3.7). The existing `post_url` column keeps its current meaning unchanged (whatever URL the adapter actually scraped from, which may be a proxy/mirror site). `packages/shared-types`'s `Post` interface gains a matching optional `originalPostUrl?: string`. Surfaced while creating Story 1.6 ("View event details"), whose Gate 2 review found the previous draft's source-link requirement ungrounded, prompting a `bmad-correct-course` pass that confirmed it as a real requirement and traced it to this story's table. Consumers: Story 1.6/1.6a (display) and Story 3.4 (Scrape new posts — future story, responsible for populating `original_post_url` per its adapter's own derivation rules when implemented).

**Depends on:** Story 1.1, Story 1.2.

### Story 1.3a: Build the events backend GraphQL API layer

**As a** developer,
**I want** a backend GraphQL API layer that resolves event queries using the Unified Query DSL (AD-1/AD-2) against the database,
**So that** every event discovery feature (list, search, filter, details, and later favorites/calendar views) retrieves data through one consistent, secure API instead of the frontend accessing the database directly.

**Acceptance Criteria:**

*   **Given** the GraphQL server scaffold, Code Generator pipeline, and `buildOptimizedDrizzleSelect` utility exist (Story 0.8), and the initial database tables and mock data exist (Stories 1.1, 1.2),
*   **When** a client sends a Unified Query DSL request (AD-1) to the backend GraphQL API,
*   **Then** the backend resolves it against the database via Drizzle, using `buildOptimizedDrizzleSelect` (Story 0.8) to fetch only requested fields, and returns matching events with pagination support.
*   **And** the API supports filtering by name/performer/location (`contains`), type/category (`in`), and combining conditions with `and`/`or`, per AD-1.
*   **And** the API supports fetching a single event by ID for the detail view.
*   **And** no package outside `apps/backend` imports the database/domain layer directly — `apps/web` only talks to events data through this API (e.g. via generated `graphql-request` types from Story 0.8).
*   **And** the API supports filtering events by `sourceSocialMediaAccountId` scoped to the current authenticated user's subscriptions (Story 0.17), so Epic 3's Feed (Story 3.7) can retrieve only events extracted from the user's subscribed accounts by reusing this resolver rather than a separate one.
*   **And** the returned `Event` GraphQL type exposes a runtime-computed `imageUrl: String` field, resolved by joining `posts` through the `events.postId` FK (Story 1.2a) via `buildOptimizedDrizzleSelect`/a dedicated join — not a stored field on `EventInfo` itself, mirroring how `isFavorited`/`isAddedToCalendar` are already runtime-computed. Consumed directly by Story 1.3b's `EventCard`.

**Note:** Story 4.4a (Epic 4) will later extend this resolver to exclude soft-deleted (`deletedAt IS NOT NULL`) events by default via `activeOnly(events)` (with a moderator-scoped override, backing Story 4.7's moderation view). Not specified as an AC here because Story 1.1 does not create a `deletedAt` column and Story 4.4a — which does — is not built yet; implementation and ownership of that filter live entirely in Story 4.4a's own Acceptance Criteria. **(Added 2026-08-11, Epic 4 readiness re-sweep)** Story 4.8 (Epic 4) will later add an authenticated, owner-scoped opt-in argument to this resolver that bypasses the default visibility rule-list (Story 2.7's past-event rule, 4.3a's personal-hide, 4.4a's soft-delete) for the caller's own favorited/calendar-added/subscribed-sourced events — built as an AC within Story 4.8 itself (matching the precedent set by Story 3.7's `isFromSubscribedAccount` field, added directly to this resolver's fieldMap without a separate prerequisite story since it has a single consumer), not specified here.

**Depends on:** Story 0.8, Story 1.2a (for the `postId`/`imageUrl` resolution AC above)

### Story 1.3b: Build the reusable EventCard component

**As a** developer,
**I want** a reusable `EventCard` component in `packages/ui`,
**So that** the main event list (and future views like favorites/calendar) can display events consistently, including their image and loading/empty/error states.

**Acceptance Criteria:**

*   **Given** an event's data (name, date, main image, and metadata),
*   **When** `EventCard` renders,
*   **Then** it displays the event name, date, and main image.
*   **And** it displays a graceful fallback/placeholder when no image is available.
*   **And** it exposes a loading (skeleton) state and renders correctly with only the fields guaranteed by the API contract.
*   **And** the component is documented/exported from `packages/ui` for reuse across features.

**Amendment (2026-09-07, added via `bmad-help` bug-report session):** Reported as a live bug against the just-implemented AC14 `TILL` badge — merged into this story as **AC19** rather than tracked as a separate story, since it is a narrow follow-on gap in the same masonry date-box element AC14 already amended, not a new component concern. **AC19 — Primary date box shows end date while ongoing:** Given `started === true` (the same condition already gating AC14's `TILL` sub-badge), when the masonry date box (`event_card_date_box`) renders, then its primary content switches from the `startDate`/`startTime`-derived text (`formatShortEventDateTime` on `dateObj`) to the equivalent text for the *effective end* date/time (`endDate`/`endTime`, falling back to `startDate` per AC14's existing "ends same day as start" convention) — so the box and its attached `TILL` sub-badge read together as "till `<end time>`" describing one coherent date, not a start-date box with a contradictory "ends" tag. For a not-yet-started event, the date box is unchanged (start date, as today). For an already-ended event (`endDayDiff < 0`), the date box's behavior is unchanged (out of scope — ended-event display is Story 2.7/4.8's visibility concern, not this box's own text). Scoped to the masonry variant only, matching AC14's own scope (the `standard` variant has no such date-box element to amend) — if a future story adds an equivalent primary-date element to `standard`, it should extend this AC rather than this story inventing new `standard`-variant scope here.

**Depends on:** Story 1.3b (`EventCard`) AC14 (this amendment builds directly on AC14's `started`/`TILL` derivation).

**Note (CC-261124-vjh, approved 2026-11-27; planned, not yet built):** Card layout replaced by Story 11.14 through EVENT-CARD-DESIGN.md.

### Story 1.3c: Build the reusable infinite-scroll hook

**As a** developer,
**I want** a generic, reusable `useInfiniteScroll` hook in `packages/ui/src/hooks/`,
**So that** every long list in the application (Main Discovery Feed, Favorites, My Calendar, Manual Post Selection tabs) fetches and appends subsequent pages the same way, instead of each feature story reimplementing its own IntersectionObserver/fetch/append logic.

**Acceptance Criteria:**

*   **Given** a list of items and a `fetchNextPage`/`hasNextPage` contract (matching the shape React Query's infinite-query APIs expose),
*   **When** the hook's returned sentinel ref enters the viewport (via `IntersectionObserver`),
*   **Then** it invokes the caller-supplied fetch-next-page callback, without replacing already-loaded items — the caller owns appending the new page's results to existing state (e.g. via React Query's `data.pages` accumulation).
*   **And** the hook does not re-trigger a fetch while a fetch is already in flight, and stops observing once `hasNextPage` is `false`.
*   **And** the hook cleans up its `IntersectionObserver` on unmount and on sentinel-ref change, leaving no dangling observers.
*   **And** if the fetch-next-page callback rejects/errors, the hook surfaces that error state (via its return value) rather than silently retrying in a loop; the caller decides how to render the error.
*   **And** the hook is documented and exported from `packages/ui`'s public entry point for reuse across features.

**Note:** This story exists because of Gate 2 (`story-split-gate.md`), surfaced while creating Story 1.3 — `project-context.md`'s Code Organization rule already names `useInfiniteScroll` by name as the canonical example of a hook belonging in `packages/ui/src/hooks/`, but no story owned building it, and PRD §3.12 / `project-context.md`'s "List Navigation" rule mandate infinite scroll for every long list (Main Discovery Feed, Favorites, My Calendar, Manual Post Selection), not just Story 1.3's. Story 2.2 ("View favorited events") and Epic 5's manual post selection screen (Story 5.1/5.1a, FR52/FR53 lazy loading) both silently assume this mechanism exists with no story building it. Classified as a single-story-origin UI split (mirroring the 1.3a/1.3b/1.6a precedent — built once, reused across epics, homed off the first story that needs it rather than Epic 0, matching how Story 1.3b's cross-epic-reusable `EventCard` was scoped) — positioned immediately before Story 1.3, its first consumer.

**Depends on:** None (pure presentation/behavior hook, no backend dependency).

### Story 1.3d: Build the reusable EventListView component

**As a** developer,
**I want** a reusable `EventListView` presentational component in `packages/ui`,
**So that** the Discovery feed (Story 1.3) and Favorites page (Story 2.2) — and any future long event list — render the same loading/error/empty/grid/infinite-scroll shell instead of each page independently duplicating it.

**Acceptance Criteria:**

*   **Given** a `status` of `'loading'`, **when** `EventListView` renders, **then** it shows a skeleton grid of `EventCard`s with `loading={true}` (default 6, matching the existing `grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6` layout used identically by both `home-content.tsx` and `favorites-content.tsx` today).
*   **And** **given** a `status` of `'error'`, **when** it renders, **then** it shows the caller-supplied `errorMessage` (translated) and `errorDetail` (raw technical string, already resolved by the caller from whichever error object is relevant) in the existing `text-destructive`/`<pre>` layout.
*   **And** **given** a `status` of `'success'` with an empty `events` array, **when** it renders, **then** it renders the caller-supplied `emptyState` node verbatim — the shell does not encode empty-state branching logic itself, since Discovery's and Favorites' empty-state conditions differ (single search-vs-default ternary vs. a three-way search/filter/error-combined condition).
*   **And** **given** a `status` of `'success'` with a non-empty `events` array, **when** it renders, **then** it renders a grid of `EventCard`s, deriving each card's `startDate`/`priceFrom` internally from `event.schedules.find(s => s.isMainSchedule) || event.schedules[0]` (the identical derivation both pages duplicate today) and merging in the per-event props returned by a caller-supplied `getCardProps(event)` callback (e.g. `isFavorited`/`isGreyedOut`/`pendingRemoval`/`onFavoriteToggle`/`onClick`/`href` — the props that genuinely diverge between Discovery's immediate-optimistic-mutation pattern and Favorites' deferred soft-delete-with-undo pattern, per Story 2.2).
*   **And** it renders the `useInfiniteScroll` (Story 1.3c) sentinel at the bottom of the grid, showing a localized spinner + caller-supplied `loadingMoreLabel` while `isFetchingNextPage` is true — `EventListView` accepts `sentinelRef`/`isFetchingNextPage` as props (the caller still owns its own `useInfiniteScroll(...)` call and `fetchNextPage`/`hasNextPage` wiring; this component only renders the passthrough result).
*   **And** the component defines its own minimal event-shape type (`id`, `slug`, `eventName`, `imageUrl?`, `location?`, `categories?`, `types?`, `schedules: {isMainSchedule, eventStartDate, ticketPrice?}[]`, generic over `TEvent extends` that shape) — it does **not** import any `apps/web`-generated GraphQL type, matching how `EventCard` already stays decoupled from any specific query shape.
*   **And** all labels (`priceFrom`, `categoryLabels`, `typeLabels`, `favoriteToggle`) are passed in pre-translated via a `cardLabels` prop (mirroring `EventCard`'s existing `labels` prop pattern) — `packages/ui` does not import `next-intl` directly, per `project-context.md`'s framework-agnostic UI rule.
*   **And** `home-content.tsx` is refactored to consume `EventListView`, removing its duplicated skeleton/error/empty/grid/sentinel JSX, with **zero visible behavior change**: the Sign In/Sign Out header, the unauthenticated-favorite-click login modal, and the optimistic-mutation favorite toggle stay in `home-content.tsx`, wired through `getCardProps`.
*   **And** `favorites-content.tsx` is refactored to consume `EventListView` identically, with **zero visible behavior change**: its two-stage (`idSnapshotStatus`/`status`) loading gate is collapsed into the single `status` prop before calling `EventListView`; its three-branch empty-state condition and combined error condition are resolved into the `emptyState`/`errorMessage`/`errorDetail` props; the soft-delete-with-undo grey-out (`isGreyedOut`/`pendingRemoval`) and `?fromList=favorites&favoriteIds=...` click URL stay wired through `getCardProps`.
*   **And** View Toggles (Card/Calendar) and Filter-by-Location — both named in `design-artifacts/D-Design-System/01-event-list-view.md` but not implemented anywhere in the codebase today — are explicitly out of scope for this story (Calendar View is Epic 2 Story 2.6; Location filtering has no story yet). `EventListView` renders Card View only.
*   **And** the component is documented/exported from `packages/ui`'s public entry point (`packages/ui/src/features/events/index.ts`) for reuse across features.

**Note:** This is a retroactive extraction, not the usual "split before the first unbuilt consumer" pattern — both consumers (Story 1.3, Story 2.2) are already implemented and in `review`. Surfaced by the user directly (not a `bmad-create-story` gate finding mid-draft of another story) after noticing `home-content.tsx` and `favorites-content.tsx` duplicate an identical presentational shell below their `SearchBar`/`FilterHub` row. Positioned as a lettered suffix off Story 1.3 (matching the `1.3a`/`1.3b`/`1.3c` family and Story 1.3's status as the component's true first chronological consumer) rather than off Story 2.2, per user decision. Gate 2 (UI Complexity & Reusability, run via `bmad-create-story` against `design-artifacts/D-Design-System/01-event-list-view.md` and the current duplicated implementation) confirmed the split and recommended the prop contract above; Gate 1/Gate 3 were not re-run fresh — `epic-1-readiness.md` (`swept: true`) already covers Epic 1 and found no new architecture/infra/foundational gap applicable to a pure frontend presentational extraction with no new data or infra surface.

**Depends on:** Story 1.3b (`EventCard`), Story 1.3c (`useInfiniteScroll`). Touches (already-implemented) Story 1.3 and Story 2.2's page files as a refactor, not a functional change to either.

### Story 1.3e: Build the reusable EventDiscoveryPanel component

**As a** developer,
**I want** a reusable `EventDiscoveryPanel` presentational component in `packages/ui`,
**So that** the Discovery feed (Story 1.3) and Favorites page (Story 2.2) render the same `SearchBar` + `FilterHub` + result-view row instead of each page independently duplicating it, and future long event lists (Story 5.1's manual post selection, etc.) can compose the same shell.

**Acceptance Criteria:**

*   **Given** a `views` prop of one or more `{ id, content }` entries, **when** `EventDiscoveryPanel` renders, **then** it renders `SearchBar` (wired to `query`/`onSearchSubmit`/`onSearchEnter`/`searchPlaceholder`/`searchClearLabel`) and `FilterHub` (wired to `filterLabels`/`types`/`categories`/`onFilterChange`) inside the identical `<div className="flex flex-col gap-6">` wrapper both pages use today, immediately followed by the active view's `content`.
*   **And** it self-manages the active view via its own `useQueryState('view', ...)` — matching `FilterHub`'s existing internal pattern for `types`/`categories` — no `view` prop is required from the caller.
*   **And** if the URL's `view` param is absent or does not match any `views[].id`, it falls back to `views[0].id` rather than reaching a dead/undefined state, regardless of URL tampering.
*   **And** `SearchBar`'s `onChange` is wired to a no-op internally, matching both pages' existing "internal state only, URL updates on submit" behavior; `EventDiscoveryPanel` exposes no `onSearchChange` prop.
*   **And** `onSearchEnter`/`onFilterChange` are optional — when omitted (as `favorites-content.tsx` does today), no runtime error occurs.
*   **And** DOM tab order flows SearchBar → FilterHub → active view content, with no `tabIndex` override introduced by `EventDiscoveryPanel` itself (composition-level a11y check — each child previously only tested in isolation).
*   **And** `home-content.tsx` is refactored to consume `EventDiscoveryPanel`, passing a single-entry `views` array wrapping its existing `EventListView` invocation, removing its duplicated `SearchBar`/`FilterHub` JSX. `buildEnumLabels`/`typesOptions`/`categoriesOptions`/`filterLabels` construction stays in `home-content.tsx` — `EventDiscoveryPanel` does not absorb label-building. **Zero visible behavior change**: `onSearchEnter`/`onFilterChange` analytics wiring stays intact.
*   **And** `favorites-content.tsx` is refactored identically, passing a single-entry `views` array with no `onSearchEnter`/`onFilterChange` (unchanged). **Zero visible behavior change**.
*   **And** the component is documented/exported from `packages/ui`'s public entry point (`packages/ui/src/features/events/index.ts`).
*   **And** the ViewSwitcher control and any second (calendar) view are explicitly out of scope — no second view exists yet to switch to; see Story 1.3f.

**Note:** Retroactive extraction, same pattern as Story 1.3d — both consumers (Story 1.3, Story 2.2) are already implemented and in `review`. Surfaced by the user directly after Story 1.3d's own dedup left the `SearchBar`/`FilterHub` row above it still duplicated. Positioned as a lettered suffix off Story 1.3d/1.3, keeping the component family grouped. Scope explicitly excludes absorbing `buildEnumLabels`/option-building into the component (per user decision: pure layout wrapper only) and excludes building a visible view-switcher (per user decision, see Story 1.3f). Gate 2 (`wds-agent-freya-ux` lens, run fresh) confirmed the split and recommended two additions folded into the ACs above: (1) explicit fallback-to-`views[0]` behavior so no invalid URL state is reachable, (2) a composition-level tab-order check. Gate 2 also flagged a `aria-live` result-count announcement as a genuine WCAG AA gap in the *composed* search+filter+list unit, but it requires new data flow between the opaque `views[].content` slot and the panel that this pure-layout-wrapper contract doesn't have — deferred rather than forcing a prop-shape compromise into this dedup story (see `## Out of Scope` in the story file). Gate 1/3 sourced from `epic-1-readiness.md` (`swept: true`) for the ordinary architecture/infra check; however, this story's own research surfaced a gap the Epic 1 sweep did not anticipate — see Story 1.3f's Note.

**Depends on:** Story 1.3d (`EventListView`), Story 1.5a (`FilterHub`'s `MultiSelect`). Touches (already-implemented) Story 1.3 and Story 2.2's page files as a refactor, not a functional change to either.

### Story 1.3g: Build the reusable WeeklyCalendarView component

**As a** developer,
**I want** a reusable `WeeklyCalendarView` presentational component in `packages/ui`,
**So that** the Discovery feed's Calendar View (Story 1.3f) and the future "My Calendar" page (Story 2.6) render the same weekly-grid mechanics — navigation, day cells, compact schedule cards, main/sub-schedule formatting, multi-day spanning, per-day overflow capping — instead of each independently rebuilding it, matching `design-artifacts/UX-festgrid-run-1/DESIGN.md`'s `calendar` component tokens, which already define one shared component with `discovery_view`/`personal_view` `max_events_per_day` variants.

**Acceptance Criteria:**

*   **Given** a `weekStart` date and a `schedules` array (each with `isMainSchedule`, `eventStartDate`, `eventEndDate?`, `eventStartTime?`, `eventEndTime?`, plus enough event identity to navigate to it), **when** `WeeklyCalendarView` renders, **then** it shows a 7-column grid (`grid grid-cols-7 divide-x divide-gray-200` per `DESIGN.md`) with locale-aware day headers for the week starting at `weekStart`, and a header row with previous/next-week navigation buttons and a date-range label (`header`/`date_range`/`nav_button` tokens).
*   **And** a "Today" button is always present in the header; activating it calls a caller-supplied `onToday` callback — the component does not compute "today" itself, matching `EventListView`/`EventDiscoveryPanel`'s controlled-component pattern (the caller owns week state).
*   **And** each schedule occurring within the visible week renders in its day cell as a compact card (`event_card_compact` tokens), titled per `DESIGN.md`'s `title_formatting` (bold for a main schedule, normal weight for a sub-schedule).
*   **And** a schedule whose `eventEndDate` differs from `eventStartDate` renders with the `multi_day_event` visual treatment spanning the relevant day cells within the visible week, rather than being duplicated as unrelated per-day entries; a schedule with no `eventEndDate` (or `eventEndDate === eventStartDate`) renders as a single-day compact card.
*   **And** given a `maxEventsPerDay` prop (a positive integer, or `-1` for unlimited — matching `DESIGN.md`'s `discovery_view`/`personal_view` split), if a day cell's schedule count exceeds it, only the first `maxEventsPerDay` are shown plus a "+N more" affordance (`more_link` token); activating it reveals the remaining schedules for that day (e.g. inline expansion or popover), each independently activatable identically to a normally-rendered compact card.
*   **And** each compact schedule card is clickable/activatable, calling a caller-supplied `onScheduleClick(schedule)` callback — `WeeklyCalendarView` owns no navigation/routing logic itself, matching `EventListView`'s `getCardProps`-style caller-owns-navigation pattern.
*   **And** hovering or focusing a compact card shows a tooltip (`hover_tooltip` token) with the schedule's full title and time range; tooltip content is reachable via keyboard focus, not mouse-hover only (WCAG 2.1 AA).
*   **And** the day-cell grid supports roving-tabindex arrow-key navigation between schedule cards (Left/Right moves within a day's cards then into the adjacent day; Up/Down moves a row), with Enter/Space activating the focused card identically to a click.
*   **And** all labels (nav-button aria-labels, "Today" label, "+N more" label, tooltip/day-header copy needing translation) are passed in pre-resolved via a `labels` prop — `packages/ui` does not import `next-intl` directly; day-of-week/date formatting uses `useScopedLocale()`/`useScopedTimezone()` (`packages/ui/src/hooks/useScopedLocale.tsx`) rather than a hardcoded locale, matching `EventCard`'s existing pattern.
*   **And** the component defines its own minimal schedule-shape type (`id`, `eventSlug`, `eventName`, `isMainSchedule`, `eventStartDate`, `eventEndDate?`, `eventStartTime?`, `eventEndTime?`), generic over `TSchedule extends` that shape — it does not import any `apps/web`-generated GraphQL type, matching `EventListView`/`EventDiscoveryPanel`'s existing decoupling pattern.
*   **And** it exposes `loading`/`error` states (a skeleton grid / a caller-supplied error message+detail) for when the caller's data is still being fetched, matching `EventListView`'s `status` prop pattern.
*   **And** the component is documented and exported from `packages/ui`'s public entry point (`packages/ui/src/features/events/index.ts`).

**Note:** This story exists because of a Gate 2 finding (`story-split-gate.md`) surfaced while creating Story 1.3f. `DESIGN.md`'s `calendar` component tokens already define `event_rendering.discovery_view`/`event_rendering.personal_view` as two named variants of one shared component (differing only in `max_events_per_day`), and Story 2.6 ("View and manage events on a calendar", Epic 2, `backlog`) is a confirmed second, independently-scoped consumer — meeting Gate 2's reuse-across-≥2-places bar directly from the authoritative UX artifact rather than speculation. Story 2.6's current AC text does not yet explicitly commit to the weekly-grid/prev-next-nav/Today-button shape (only `DESIGN.md`'s token structure implies it) — this component's contract is derived from `DESIGN.md`/`EXPERIENCE.md` now, and Story 2.6 should confirm/adjust when it is actually drafted rather than assuming zero drift. Classified as a single-story-origin UI split (mirroring the `1.3a`/`1.3b`/`1.3d`/`1.3e` precedent), positioned as a lettered suffix directly off Story 1.3f, its first consumer, and placed immediately before it in this file despite sorting after it alphabetically (`g` > `f`) — split-discovery order, not alphabetical order, determines position, per `story-split-gate.md`'s "insert a new lettered story, never renumber" rule. Confirmed with the user via `AskUserQuestion` (2026-08-05).

**Amendment (2026-08-15, added via `bmad-create-story` while reopening this story for AC13):** Added AC13 (manual week-picker control, `sprint-change-proposal-2026-08-13-discovery-detail-calendar-ux.md` Section 4.4, AD-9) — see the implementation-artifact story file for the full AC text and `WeekPicker.tsx`'s contract. `Depends on` updated to add Story 3.7a (boundary-resolution exports) and Story 0.28 (shadcn/Radix setup for `packages/ui` — new prerequisite, see that story's Note).

**Amendment (2026-08-25):** Added AC14 (favorite count second line on calendar items, `sprint-change-proposal-2026-08-24-ux-rework-batch.md` Section 4.5) — see the implementation-artifact story file for the full AC text.

**Amendment (2026-08-26, added via `bmad-create-story`):** Added AC15 (mobile vertical day-list layout with multi-day-span "Day X of N" badge, `sprint-change-proposal-2026-08-24-ux-rework-batch.md` Section 4.8 item #11) — design fully resolved by a targeted `bmad-ux` pass on 2026-08-24 (`design-artifacts/UX-festgrid-run-1/EXPERIENCE.md` § "Mobile Multi-Day Calendar Spanning", `DESIGN.md`'s `calendar.mobile_day_list.*` tokens), translated into implementable ACs/Tasks in this amendment. No Gate 1/2/3 gap found — see the implementation-artifact story file for the full AC text.

**Depends on:** Story 3.7a, Story 0.28 (added 2026-08-15; originally none).

### Story 1.3h: Extend the events GraphQL API with schedule-level date-range query support

**As a** developer,
**I want** the events GraphQL API's Unified Query DSL (AD-1) to support a schedule-level date-range overlap condition,
**So that** Story 1.3f's Discovery Calendar View (and any future date-bounded event query) can retrieve exactly the events with at least one schedule — main or sub — overlapping a given date range, without expanding the existing main-schedule-only join used for sorting.

**Acceptance Criteria:**

*   **Given** a DSL terminal condition with a new operator (e.g. `overlaps`) and a dedicated field (e.g. `scheduleDateRange`) whose value is `{ from: string; to: string }` (ISO dates), **when** the `events` resolver builds its `WHERE` clause, **then** it returns exactly the events having at least one schedule (main or sub) whose `[eventStartDate, eventEndDate ?? eventStartDate]` interval overlaps `[from, to]` inclusive — evaluated via an `EXISTS` subquery against the full `schedules` table scoped by `event_id` (mirroring the existing `isFavorited`/`isAddedToCalendar` `EXISTS`-subquery `fieldMap` pattern in `apps/backend/src/schema/resolvers.ts`), not the existing `mainSchedulesOnly` join (which only ever exposes one schedule per event and would silently miss sub-schedule-only matches).
*   **And** the overlap check uses Postgres native range support — a `daterange(event_start_date, COALESCE(event_end_date, event_start_date), '[]')` expression compared via the `&&` overlap operator against `daterange($from, $to, '[]')` — rather than two independently-compared inequality columns.
*   **And** a Drizzle-kit-generated SQL migration (checked into the repo per project-context.md's migration rule) adds a GiST index on `schedules` supporting that overlap expression.
*   **And** this new field/operator composes correctly with existing DSL conditions via `and`/`or` grouping (e.g. combined unchanged with the existing `q`/`types`/`categories` condition from `buildEventsQueryCondition`) — verified by an integration test combining a date-range condition with an existing `types`/`categories` condition.
*   **And** existing DSL behavior is unchanged and regression-verified: `eq`/`ne`/`contains`/`in`/`notIn` operators, and the existing `isFavorited`/`isAddedToCalendar`/`performers`/`scheduleLocation` `fieldMap` entries, all continue to behave exactly as before (existing `resolvers`/`drizzle-where` tests pass unmodified).
*   **And** unit tests explicitly cover the overlap boundary cases: schedule fully inside the range; schedule fully spanning/containing the range (starts before `from`, ends after `to`); schedule overlapping only the range's start edge; schedule overlapping only the range's end edge; schedule entirely outside the range (no match); and a schedule with `eventEndDate = null` (single-day, falls back to `eventStartDate`).
*   **And** the GraphQL schema (`events.graphql`) requires no changes — `EventQueryConditionInput.operator: String` already accepts the new operator value with no breaking change.

**Note:** This story exists because of a Gate 1 finding (`story-split-gate.md`) surfaced while creating Story 1.3f, after the user asked for the actual query-execution cost of a "dedicated week-scoped backend query" to be investigated rather than assumed. The `events` resolver's existing `mainSchedulesOnly` join (`apps/backend/src/schema/resolvers.ts`) only ever joins each event's main schedule, so a naive date-range filter on that joined column would silently miss any event whose *sub*-schedule (not main schedule) falls in the requested week — a real correctness gap, not a style preference. Fixing it correctly requires new backend surface area (an `EXISTS`-subquery DSL field, mirroring the existing `isFavorited`/`isAddedToCalendar` pattern, plus a new DSL operator and a GiST index migration) — this is new architecture, not an in-story task, matching Gate 1's "introduces a new API surface... that doesn't yet exist in `apps/backend`" trigger. Classified as a single-story-origin backend split (mirroring the `2.4b`/`2.5a` precedent of a focused backend-capability sub-story), positioned as a lettered suffix directly off Story 1.3f, its only consumer, and placed immediately before it in this file. An alternative (fetching up to the existing 1000-event cap in one request and filtering the date range client-side, avoiding all backend changes) was explicitly considered and rejected by the user in favor of exact per-week query correctness. Confirmed with the user via `AskUserQuestion` (2026-08-05), including a direct correctness review of the overlap-condition logic (interval-overlap AND-of-two-inequalities, verified complete — no OR branch needed) and a performance discussion (Postgres typically rewrites correlated `EXISTS` into a semi-join; `daterange`+GiST is the indexable, purpose-built form of this check; at FestDaily's current MVP scale this is not expected to be a bottleneck either way, but is the correct WHERE-hot-path indexing practice per project-context.md's existing indexing rule).

**Depends on:** None (extends the existing `events` query/resolver; no new schema surface).

### Story 1.3f: Build the Discovery weekly-calendar view and view-switcher

**As a** user,
**I want** to toggle the Discovery feed between a card grid and a weekly calendar, both reflecting my active search/filter,
**So that** I can browse events in whichever format suits me, per `design-artifacts/D-Design-System/01-event-list-view.md`'s "View Toggles" standard interaction.

**Acceptance Criteria:**

*   **Given** the Discovery page, **when** it renders, **then** a view-switcher control offers "Card View" (default) and "Calendar View" — rendered by `EventDiscoveryPanel` itself (its `views[]` contract, Story 1.3e, is extended with an optional `label`/`icon` per entry; `EventDiscoveryPanel` renders the switcher control whenever `views.length > 1`, using the active-view state it already owns) — not a separately state-managed sibling component.
*   **And** selecting "Calendar View" renders `WeeklyCalendarView` (Story 1.3g), populated from a dedicated week-scoped `events` query (Story 1.3h's `scheduleDateRange`/`overlaps` condition, combined via `and` with the page's existing `q`/`types`/`categories` condition), scoped to the currently visible week; `maxEventsPerDay` is `5`, matching `DESIGN.md`'s `discovery_view` token.
*   **And** switching between Card View and Calendar View preserves the active `q`/`types`/`categories` URL state — no lost filter context; the active view itself (`view=card`/`view=calendar`) and the visible week (`weekStart`, or equivalent) are both reflected in the URL via `nuqs` (AD-4), so both are shareable/deep-linkable and survive a page reload.
*   **And** activating a schedule's compact card in Calendar View opens the same event-detail modal as clicking a card in Card View — the existing `/events/[slug]?fromList=true&...` navigation and `@modal/(.)events/[slug]` intercepting route (unchanged) — with the current URL's query string (including `view=calendar` and the week state) carried through, so returning from the modal restores Calendar View at the same week; matching `EXPERIENCE.md`'s Event Discovery interaction. (`useListNavigationForEvent`'s Next/Previous context resolves by `eventId` against the flat `events` list already loaded for `fromList` context, independent of card vs. calendar layout — no change needed there.)
*   **And** switching views announces the change to assistive technology (an `aria-live="polite"` region reporting the newly active view), since the visual grid/layout changes entirely on switch.

**Note:** This story exists because of a Gate 3-shaped finding surfaced while creating Story 1.3e, not the epic-1-readiness sweep (which predates this discovery and does not mention it). Story 1.3d's own Out-of-Scope note (and this file's original Story 1.3d section) assumed "Calendar View is Epic 2 Story 2.6" — that assumption is incorrect; Story 2.6 builds a separate, dedicated `/my-calendar` page for the user's own favorited/added-to-calendar events, not a card/calendar toggle for the Discovery feed's full filtered event list. Two further gates fired while drafting this story itself (not epic-1-readiness, which predates both): **Gate 2** found the weekly-calendar grid mechanics reusable across this story and Story 2.6 (per `DESIGN.md`'s already-encoded `discovery_view`/`personal_view` token split) and split them into new Story 1.3g; **Gate 1** found the existing `events` resolver's main-schedule-only join insufficient for correct week-range filtering and split the fix into new Story 1.3h. This story is now scoped purely to integration: consuming 1.3g's primitive and 1.3h's query capability, extending 1.3e's `EventDiscoveryPanel` contract with switcher rendering, and wiring week/view state into the URL. All three splits were confirmed with the user via `AskUserQuestion` (2026-08-05), including two rounds of follow-up on 1.3h's technical approach (overlap-condition correctness and index performance) before the user chose the dedicated-backend-query path over a simpler client-side-filter alternative.

**Depends on:** Story 1.3e (`EventDiscoveryPanel`'s `views` seam — contract extended by this story), Story 1.3g (`WeeklyCalendarView`), Story 1.3h (schedule-level date-range query support).

### Story 1.3i: Wire the list/masonry view-mode toggle into apps/web

**As a** user,
**I want** a control that switches the event grid between the standard list layout and the denser masonry layout,
**So that** I can actually reach the masonry browsing experience that Stories 1.3b/1.3d already built the rendering for, on every page that lists events.

**Acceptance Criteria:**

*   **Given** the masonry rendering (`EventCard variant="masonry"`, Story 1.3b) and the `EventListView viewMode="masonry"` prop (Story 1.3d, AC15) both already ship, but no page ever calls either, **when** this story is implemented, **then** a new standalone `ViewModeToggle` component (`packages/ui`) offers a compact icon-pair control (not a tab-strip like `EventDiscoveryPanel`'s Card/Calendar switcher — a display-density preference, not a content-type decision) to switch between `'list'` and `'masonry'`.
*   **And** each of the 5 pages rendering `EventListView` (`home-content.tsx`, `[platformSlug]/[accountId]/account-content.tsx`, `archive-content.tsx`, `favorites-content.tsx`, `feed-content.tsx`) owns its own `layout` `nuqs` URL param (AD-4), default `'list'`, and passes `viewMode={layout}` to its `EventListView` — the first real caller of that prop.
*   **And** on the 4 pages using `EventDiscoveryPanel`, the toggle renders only inside the `"card"` view's content, above the grid it controls; on `archive-content.tsx` (no `EventDiscoveryPanel`), it renders directly above `EventListView`.
*   **And** switching layout announces the change via `aria-live="polite"` (mirroring Story 1.3f's Card/Calendar announcement pattern) and fires a `layout_switched` PostHog event (AD-5), matching the existing `view_switched` convention.

**Note:** This story exists because Stories 1.3b/1.3d each deliberately scoped the actual toggle-button UI out ("that's the apps/web call site's job") and no story ever picked it up — confirmed via direct code inspection (a grep across all 5 call sites found zero `viewMode` usage) during a 2026-08-27 `bmad-help` session, not a stale-tracking-note case. Gate 2 (Freya lens, run fresh) recommended the icon-pair visual treatment over reusing the tab-strip idiom, and confirmed the standalone-component boundary over baking the toggle into `EventDiscoveryPanel` (the `archive-content.tsx` exception, which has no `EventDiscoveryPanel` at all, is the tiebreaker). Two product decisions were confirmed with the user via `AskUserQuestion` before drafting: per-page `nuqs` URL state (not a global `zustand`/`localStorage` preference) and a `'list'` default on all 5 pages (masonry stays opt-in).

**Depends on:** Story 1.3b (`EventCard` `variant="masonry"`), Story 1.3d (`EventListView` `viewMode` prop).

### Story 1.3j: Batch computed Event fields and gate totalCount/staleTime on the events query

**As a** developer,
**I want** `Query.events`'s computed fields (`isFavorited`, `favoriteCount`, `isAddedToCalendar`, `schedules`) resolved via one batched select instead of per-row field resolvers, its `totalCount` sub-query gated on actual field selection, and its three list-consumer hooks given a short `staleTime`,
**So that** the app's highest-traffic query (per the PRD's Performance NFR) stops costing `1 + 1 + 3N` DB round trips per page and stops refetching on every remount/refocus.

**Acceptance Criteria:**

*   **Given** AD-17 Rule 1, **when** `apps/backend/src/schema/resolvers.ts`'s `events` resolver builds its `db.select({...})`, **then** `packages/graphql-select/optimized-select.ts`'s `buildOptimizedDrizzleSelect` gains an optional `virtualFields: Record<string, SQL>` parameter, and the resolver passes its existing `fieldMap`'s `isFavorited`/`isAddedToCalendar` `EXISTS` expressions (today wired only into `buildDrizzleWhere`) plus a new `favoriteCount` entry (`(SELECT count(*) FROM favorites WHERE favorites.event_id = events.id AND favorites.deleted_at IS NULL)`) as `virtualFields`, each included only when the corresponding GraphQL field is actually requested per `info` — the same signal `buildOptimizedDrizzleSelect` already uses for `items`.
*   **And** `Event.isFavorited`/`Event.favoriteCount`/`Event.isAddedToCalendar` field resolvers become passthroughs reading the pre-populated parent value, falling back to today's per-row query only when the value is absent (a defensive fallback for a caller that somehow reaches the field resolver without pre-population — never the expected path once this ships).
*   **Given** AD-17 Rule 2, **when** the `events` resolver has fetched its page of parent rows and `schedules` (or a nested `Schedule` field, per AD-17 Rule 3) was requested, **then** it issues one additional `db.select({...buildOptimizedDrizzleSelect(schedules, info, {path: 'schedules', virtualFields: {...}})}).from(schedules).where(inArray(schedules.eventId, ids))` query, groups the results by `eventId` in JS, and attaches them to each parent row as `item.schedules` before returning. `Event.schedules` becomes a passthrough reading `parent.schedules`, falling back to its current per-row query only when absent.
*   **Given** FIND-027, **when** the `events` resolver's `totalCount` second query (`resolvers.ts` ~3165-3170) runs, **then** it is gated on `info`'s field selection actually requesting `totalCount`, the same technique `buildOptimizedDrizzleSelect` already applies to `items`.
*   **Given** BUG-034, **when** the migration for this story runs, **then** a partial index `CREATE INDEX idx_favorites_event_id ON favorites (event_id) WHERE deleted_at IS NULL;` is added via a Drizzle-kit-generated migration, hand-edited to include the `WHERE` clause per AD-8 Rule 3's documented drizzle-kit `WHERE`-clause-dropping limitation (matching `idx_favorites_active`'s existing hand-edit precedent) — this index ships in this story because Rule 1's per-row correlated subqueries are only viable with an `eventId`-leading index; without it they would force a sequential scan of `favorites` once per output row inside a single query execution, which is worse than today's separate per-row queries, not a fix.
*   **Given** FIND-028, **when** `apps/web/src/app/[locale]/home-content.tsx`, `feed/feed-content.tsx`, and `favorites/favorites-content.tsx`'s `getEvents`-consuming query hooks are configured, **then** each is given `staleTime: 30_000` (30s), cutting refetch volume on remount/window-refocus without materially staling Discovery/Feed/Favorites data.
*   **And** existing DSL/resolver behavior is unchanged and regression-verified: `eq`/`ne`/`contains`/`in`/`notIn` operators and the existing `fieldMap` entries continue to behave exactly as before (existing `resolvers`/`drizzle-where` tests pass unmodified).
*   **And** a query-count integration test asserts that fetching a page of N events (N > 1) now costs a small constant number of queries, not `O(N)` — the concrete regression target for the PRD's Performance NFR's "explicit query-count/cost check" requirement.
*   **And** this story does not change the `event(id)`/`eventBySlug` resolvers — those are Story 1.6c's scope, which reuses this story's `virtualFields`/batched-schedules mechanism rather than reimplementing it.

**Note:** This story exists because of a `bmad-agent-architect` performance audit (2026-09-15) of `Query.events`, the app's highest-traffic query per the PRD's Performance NFR (added 2026-09-15, same session). The audit found BUG-030 (the N+1 itself), FIND-027 (an ungated `totalCount` query), BUG-034 (a missing index that blocks BUG-030's own fix from being viable), and FIND-028 (missing `staleTime`) — batched into one story per AD-17 Rule 5's explicit grouping, since all four touch the same resolver/query surface and FIND-027/FIND-028 are "trivial to include, not worth a separate story" in AD-17's own words. The batching mechanism itself (`virtualFields` extending `buildOptimizedDrizzleSelect`, reusing `fieldMap` rather than introducing DataLoader) was decided by a dedicated `bmad-architecture` pass — see Architecture Spine **AD-17**. Positioned as the last lettered suffix in the 1.3 family (after 1.3i), immediately before Story 1.3 — discovered after every other 1.3-family split, following this epic's "discovery order, not alphabetical" placement convention (per Story 1.3g's own note). Registered via `bmad-correct-course` as **CC-020** (`sprint-change-proposal-2026-09-15-getevents-eventbyslug-perf-hardening.md`).

**Depends on:** Story 1.3a (the `events` resolver this story amends), Story 0.8 (`buildOptimizedDrizzleSelect`, extended here).

### Story 1.3k: Render day-of-week recurring schedules and the repeat badge across calendar and card surfaces

**As a** Discovery/Calendar user,
**I want** a schedule that only recurs on specific weekdays within its date span (e.g. "every Monday, Sep 7–28") to render only on those matching days, with a clear visual marker distinguishing it from a genuine one-off event or multi-day span,
**So that** the calendar and card surfaces accurately reflect which days an event actually occurs on, instead of implying it happens every day inside its full date range.

**Acceptance Criteria:**

*   **Given** `packages/domain/src/events/buildEventsQueryCondition.ts`'s module-local `getDays(fromStr, toStr, dow: DayOfWeek | string)`, **when** generalized per Architecture Spine AD-19 Rule 1, **then** it is `export`ed with signature `getDays(fromStr: string, toStr: string, dow: DayOfWeek[]): string[]`, matching any weekday in the array (a union), with the existing `EventFilterInput.dayOfWeek` call site wrapped as a 1-element array and zero behavior change to today's single-weekday filter matching.
*   **And**, per AD-19 Rule 2, an explicit `Record<GqlDayOfWeek, DomainDayOfWeek>` mapping (`apps/web/src/lib/day-of-week-mapping.ts`) converts the GraphQL-generated `DayOfWeek` enum (`apps/web/src/generated/graphql.ts`) into domain's own `DayOfWeek` enum before any shared weekday-matching function is called — never an implicit string-value assumption.
*   **Given** `Schedule.applicableDaysOfWeek?: DayOfWeek[]` is PRD-decided (§4.4, BUG-026) but absent from both the DB schema and the GraphQL schema today, **when** this story ships, **then** `packages/database/schema.ts`'s `schedules` table gains a nullable `applicableDaysOfWeek: text().array()` column (matching the existing `events.types`/`events.categories` convention) via a Drizzle-kit-generated migration, and `Schedule.applicableDaysOfWeek: [DayOfWeek!]` is added to `apps/backend/src/schema/events.graphql`, resolved with zero new resolver code via the existing `buildOptimizedDrizzleSelect` passthrough already used by `Event.schedules` — the same additive-field class as Story 0.37's `Event.links`. AI-extraction population and `buildEventsQueryCondition.ts`'s filter-*matching*-correctness fix remain explicitly out of scope (BUG-026's own still-open items).
*   **Given** `WeeklyCalendarView.tsx`'s `dayBuckets` computation (today: a schedule occupies every day in `[eventStartDate, eventEndDate]`), **when** a schedule's `applicableDaysOfWeek` is set and non-empty, **then** only days whose weekday is in that list count as occurrences (via the shared `getDays` utility); a schedule with the field unset/empty behaves exactly as today.
*   **And** `isFirstSegment`/`isLastSegment` generalize from "equals the schedule's overall start/end" to "the immediately adjacent calendar day (±1), including days outside the visible week, is not also an occurrence" — collapsing calendar-adjacent occurrence days into one run (rendered identically to today's multi-day span, "Day X of N" keyed off the run's own length, never the schedule's overall span) and treating non-adjacent occurrences as isolated single-day segments.
*   **And** a new icon-only `event_card_repeat_badge` (lucide `Repeat`, `DESIGN.md` token) renders wherever a card's schedule has `applicableDaysOfWeek` set and non-empty, across all 3 card families: masonry `EventCard` (`badge_row`, order status → repeat → nearby), and `WeeklyCalendarView`'s `CalendarCard` in both `variant='list'` and `variant='grid'` (leading-icon-then-title row, alongside `isFavorited`/`isAddedToCalendar`) — built as one shared `EventCardRepeatBadge` primitive in `EventCardMediaPrimitives.tsx`, not three duplicates. It always carries an `aria-label` listing the schedule's translated matching weekdays (new `DayOfWeek` next-intl namespace, en/id) and shows the same content in a tooltip triggered by each card's own already-interactive root (never an independently-focusable nested trigger, avoiding the interactive-nesting hazard Stories 1.i1d/1.i1e already had to solve for the favorite badge).
*   **And** existing behavior for schedules without `applicableDaysOfWeek` is unchanged and regression-verified across `buildEventsQueryCondition.test.ts`, `WeeklyCalendarView.test.tsx`, `EventCard.test.tsx`, and `EventListView.test.tsx`.

**Note:** This story implements IDEA-003's extended scope (originally "Mobile calendar multi-day-span rendering," resolved 2026-09-16/17 to cover `Schedule.applicableDaysOfWeek` day-of-week recurrence, per `EXPERIENCE.md`'s "Day-of-Week Recurring Schedules" section and Architecture Spine **AD-19**). Positioned as the next lettered suffix after 1.3j, immediately before Story 1.3, following this epic's established "discovery order, not alphabetical" placement convention. `epic-1-readiness.md`'s sweep (`swept: true`) predates this story's entire subject matter (BUG-026/AD-19 didn't exist until 2026-09-11/09-17), so Gates 1/2/3 were run fresh rather than cited from that report, matching the precedent already set by Stories 1.6e/0.36. Gate 1 found no gap (the DB/GraphQL field addition is the same additive-field class as Story 0.37's `Event.links`). Gate 2 found a real tooltip-trigger nesting hazard, resolved in-story (each card's own interactive root triggers the tooltip; the badge icon itself is never an independent focus stop). Gate 3 found a real gap — this story would otherwise triplicate `CalendarCard`'s existing hand-rolled hover+focus+Escape-dismiss tooltip state machine — resolved in-story via a scoped `useHoverFocusTooltip` hook extraction (not a full `packages/ui/src/core/` Tooltip design-system primitive, and not split into a new prerequisite story, since unlike the `PageContainer`/`GridContainer`/`PageHeader` precedent this story is what would *introduce* the duplication rather than cleaning up an already-systemic one). See the story file's Dev Notes for the full reasoning on all three gates.

**Depends on:** Story 1.3b (`EventCard`), Story 1.3g (`WeeklyCalendarView`), Story 1.i1a-e (the shared `EventCardMediaPrimitives.tsx` primitives this story adds to), Story 1.i1n (amended 2026-09-25 — fixes `EventCardDateBox`'s day-slot overflow bug in the same shared primitive; should land and reach at least `review` before this story's `bmad-dev-story` is dispatched, so this story isn't built blind to a shared-primitive change landing underneath it).

### Story 1.3l: Wire Feed and Favorites to real auth/location state and an AI filter instance

**As a** signed-in user browsing the Feed or Favorites pages,
**I want** the same Type/Category/Location/AI-filter controls that Discovery gives me, actually wired to my real saved locations and AI filter state,
**So that** I get one consistent filtering experience across Discovery, Feed, and Favorites instead of two of the three surfaces silently hiding controls or rendering ones that do nothing (BUG-025).

**Acceptance Criteria:**

*   **Given** `feed-content.tsx` hardcodes `isAuthenticated={false}`/`savedLocations={[]}`/`onSelectLocation={() => {}}` on `EventDiscoveryPanel` today (while already correctly wiring `aiFilter.filterHubProps`), **when** this story ships, **then** `FeedContent` calls the existing `useNearbyFilter()` hook (already consumed by `home-content.tsx`) and passes its values straight through, matching Discovery's wiring exactly.
*   **And** `buildFeedQueryCondition` (`packages/domain`) gains an optional `nearby` parameter, forwarded into `buildEventsQueryCondition` only in the manual-filter branch (never combined with an active AI filter, mirroring `buildEventsQueryCondition`'s existing mutual exclusivity) — so the location filter actually narrows Feed's results instead of rendering a functionally inert control.
*   **And** Feed's `useInfiniteQuery` queryKey/queryFn include the resolved nearby filter so changing it triggers a refetch.
*   **Given** `favorites-content.tsx` has neither `useNearbyFilter()` nor `useAIFilter()` wired at all today, **when** this story ships, **then** `FavoritesContent` calls both hooks and wires `EventDiscoveryPanel`'s location and AI-filter props, renders `<AIFilterOverlay>`/`<BlockingLoader>`, and adds the three missing AI-related `filterLabels` keys (sourced from already-existing translation keys, no new locale strings).
*   **And** Favorites' local `buildFavoritesQueryCondition` helper gains the same `nearby`/`filter` branching as `buildFeedQueryCondition`, always AND-ing its mandatory `isFavorited: true` condition, applied consistently to both the favorited-ID snapshot query and the paginated results query so the two never disagree about which events match.
*   **And** no new PostHog events are introduced — `useNearbyFilter()`'s existing instrumentation simply starts firing on Feed/Favorites the same way it already does on Discovery.
*   **And** existing Feed/Favorites search/type/category/infinite-scroll/favoriting behavior is unchanged — zero visible regression.

**Note:** Fixes BUG-025 (captured 2026-09-11 via `bmad-help`): Story 1.3e's retroactive `EventDiscoveryPanel` extraction carried Feed/Favorites' pre-existing hardcoded `isAuthenticated=false`/`savedLocations=[]` forward unchanged as an explicit "Zero visible behavior change," and Favorites never had `useAIFilter()` wired at all. Positioned as the next lettered suffix after 1.3k, immediately before Story 1.3, following this epic's established "discovery order, not alphabetical" placement convention. Gate 1/3 sourced from `epic-1-readiness.md` (`swept: true`) — this story's scope (reusing already-shipped hooks/components, extending an existing pure domain function) introduced nothing the sweep didn't anticipate. Gate 2 run fresh (`wds-agent-freya-ux` lens): no gap found — every UI element in scope is pre-existing/already-shipped (Stories 1.5/7.4/Discovery), and the query-builder changes are pure parameter-forwarding extensions of an existing pattern, not new reusable surfaces. This story is one of `IDEA-038`'s own two named blocking prerequisites (the other being Feed/Favorites' future `useListPaginationController` adoption, epic-0-i5) — it does not itself adopt that controller.

**Depends on:** Story 1.3e (`EventDiscoveryPanel`, the component being wired correctly here).

### Story 1.3: Display a list of events on the main page

**As a** user,
**I want** to see a list of curated local events on the main page,
**So that** I can discover what's happening around me.

**Acceptance Criteria:**

*   **Given** I am on the main page of the application,
*   **When** the page loads,
*   **Then** I see a grid of `EventCard`s (Story 1.3b).
*   **And** the events displayed are ongoing or upcoming.
*   **And** the event data is fetched via the backend GraphQL API using the Unified Query DSL (Story 1.3a) — not directly from the database.
*   **And** the list implements infinite scrolling, using the shared `useInfiniteScroll` hook (Story 1.3c), seamlessly fetching and appending the next page of results as I scroll near the bottom.
*   **And** a localized non-blocking spinner is displayed at the bottom of the list while fetching subsequent pages.

**Depends on:** Story 0.6, Story 0.7, Story 1.3a, Story 1.3b, Story 1.3c

### Story 1.4: Search for events

**As a** user,
**I want** to be able to search for events by name, performer, and location,
**So that** I can find specific events I am interested in.

**Acceptance Criteria:**

*   **Given** I am on the main page of the application,
*   **When** I type a search query in the search bar and press enter,
*   **Then** the list of events is filtered to show only events that match the search query, via a `contains` condition sent through the Unified Query DSL (Story 1.3a) — not a client-side filter of already-fetched data.
*   **And** the search is performed on the event name, performers, and location name.
*   **And** the search supports partial matching.
*   **And** the active search query is reflected in the URL as shareable/bookmarkable state (AD-4 URL State via `nuqs`).

**Amendment (2026-08-29, FR97, implemented directly per `sprint-change-proposal-2026-08-28.md` Item 3, commit `a0fc985`, epics.md backfill only — not routed through `bmad-create-story`, matching Story 3.4m's precedent):** A search phrase beginning with `#` is routed to an exact array-containment match against `posts.hashtags` (new column + GIN index, migration `0039`) instead of the `contains` condition above, via `buildEventsQueryCondition`'s existing shared code path in `resolvers.ts` — so the same behavior applies to the Feed search bar (FR30, Epic 3) with no separate implementation. Hashtags are captured through the full Instagram/Apify scraper pipeline, lowercased for case-insensitive exact match.

### Story 1.5a: Build the reusable MultiSelect component

**As a** developer,
**I want** a generic, reusable `MultiSelect` faceted-filter component in `packages/ui/src/core/`,
**So that** Story 1.5's Filter Hub (and future filter surfaces, e.g. Epic 3's FR31 filtering of subscribed-account events by type/category) can offer consistent multi-value selection without each feature rebuilding its own popover/toggle/selection-state logic.

**Acceptance Criteria:**

*   **Given** a facet label (e.g. "Type", "Category") and a list of selectable options,
*   **When** `MultiSelect` renders,
*   **Then** it displays the facet label and the currently selected option(s), clearly indicating selection state, matching the authoritative UX interaction described in `EXPERIENCE.md`/the Sarah discovery scenario — tap-to-toggle options with the grid updating on each selection (not a searchable combobox/popover pattern, which is not specified in any authoritative FestDaily UX artifact).
*   **And** selecting or deselecting an option toggles its membership in the component's selected-values set, supporting zero, one, or many simultaneous selections.
*   **And** it exposes a "Clear" action that resets the facet's selection to empty.
*   **And** it is domain-agnostic (accepts options/labels/selection as props — no FestDaily-specific business logic) so it can be reused for any facet, not just `EventType`/`EventCategory`.
*   **And** it meets accessibility requirements for a multi-select control (keyboard operable, selection state exposed to assistive tech).
*   **And** it is documented and exported from `packages/ui`'s public entry point for reuse across features.

**Note:** This story exists because of Gate 2 (`story-split-gate.md`), surfaced while creating Story 1.5 — the draft folded a Shadcn `Popover`+`Command` "faceted filter" combobox pattern (trigger button, badges, search-within-popover, checkmark list, clear footer) into Story 1.5 itself, but that pattern stacks the same category of independent state dimensions (open/close, internal search-filter, multi-toggle selection, keyboard nav, a11y) that triggered the Story 1.3b (`EventCard`)/1.3c (`useInfiniteScroll`) splits, and clears the reuse bar independently since Epic 3's FR31 is a near-certain second consumer beyond Story 1.5's `FilterHub`. Gate 2 also flagged that neither `DESIGN.md`/`EXPERIENCE.md` nor the Sarah discovery scenario (`01.1-event-discovery.md`) describes a searchable popover/combobox — both describe simple tap-to-toggle buttons/tags — so this story's ACs are scoped to that authoritative interaction rather than the richer combobox the draft had assumed. Classified as a single-story-origin UI split (mirroring the 1.3a/1.3b/1.3c/1.6a precedent) — positioned immediately before Story 1.5, its first consumer.

**Depends on:** None (pure presentation component, no backend dependency).

### Story 1.5: Filter events by type and category

**As a** user,
**I want** to be able to filter events by type and category,
**So that** I can narrow down the list of events to my interests.

**Acceptance Criteria:**

*   **Given** I am on the main page of the application,
*   **When** I select one or more event types or categories from the filter controls,
*   **Then** the list of events is filtered via `in` conditions sent through the Unified Query DSL (Story 1.3a) — not a client-side filter of already-fetched data.
*   **And** I can clear the filters to see all events again.
*   **And** the active filters are reflected in the URL as shareable/bookmarkable state (AD-4 URL State via `nuqs`), combinable with the search query from Story 1.4.

**Depends on:** Story 1.3a, Story 1.4, Story 1.5a

### Story 1.6a: Build the reusable event detail view component

**As a** developer,
**I want** a reusable event detail display component in `packages/ui`,
**So that** the event name, description, date/time, location, and performers can be presented consistently wherever event details are shown.

**Acceptance Criteria:**

*   **Given** a fully-loaded event's details,
*   **When** the component renders,
*   **Then** it displays the event name, description, date and time, location, performers, and image, with a graceful fallback for any missing optional field.
*   **And** it exposes loading and error states independent of how it is invoked (modal or full page).
*   **And** when a source-post original-platform URL and/or proxy/scraped-source URL is provided by the caller, it displays attribution link(s) back to the source post; whichever one is absent for a given event is simply omitted, not shown broken (mirrors the existing `mapUrl` decoupling pattern).
*   **And** when the event's source account data is available (Story 3.1a's `SocialMediaAccountProfile`, surfaced via the source post's account relation), it displays the account's platform icon and display name; clicking it navigates to that account's public event page (`/{platformSlug}/{accountId}`, Story 3.11, using `SocialMediaAccountProfile.accountId` — not the internal `id`). This is additive to — and independent of — the source-post attribution link above, which points to the original post rather than the account.

**Amendment (2026-08-02, added via bmad-correct-course):** Added the account name/platform-icon link, driven by new Story 3.11 (public per-account event page, FR68). This is additive to the existing AC — the account link and the source-post attribution link are shown independently, since they point to different destinations (account page vs. original post) and either may be absent (e.g. no source account data available) without affecting the other.

### Story 1.6b: Build the context-aware list navigation hook

**As a** developer,
**I want** a reusable, headless hook that resolves "Next"/"Previous" targets from a list's search/filter/sort context and triggers background pagination when the boundary of the currently loaded page is reached,
**So that** any detail view opened from any list (event discovery, favorites, calendar) can offer consistent context-aware navigation without re-deriving list-position and pagination logic per feature.

**Acceptance Criteria:**

*   **Given** a list's context (current query/filter/sort state and its currently-loaded items or an ID-ordered sequence),
*   **When** the hook is used from a detail view opened from that list,
*   **Then** it returns whether a "Next"/"Previous" target exists, the target's identifier, and loading/disabled state for each direction.
*   **And** when the user is at the last loaded item and requests "Next," it triggers the list's next-page fetch in the background and resolves to the newly-loaded next item once available, without blocking the UI.
*   **And** when the detail view is opened via a direct deep-link without any list context, the hook reports no Next/Previous targets (both hidden/disabled) rather than erroring.
*   **And** it exposes a strictly-typed, headless contract (no rendering) so it can be reused by Story 1.6 (event discovery detail) and future Epic 2 detail views (Favorites, Calendar).

**Note:** This story exists because of Gate 2 (`story-split-gate.md`), surfaced while creating Story 1.6 — the draft folded "Next/Previous navigation that reads list context (search/filter/sort), detects list-boundary, and triggers a background next-page fetch" directly into Story 1.6, but this combines the same independent state dimensions (fetch + derived state + side effects) that triggered the Story 1.3c (`useInfiniteScroll`) split, and clears the reuse bar independently since `project-context.md`'s "Context-Aware Detail Views" invariant explicitly generalizes this across "any list" and Epic 2's Story 2.2 (View favorited events) and Story 2.6 (View and manage events on a calendar) are near-term consumers of the same detail-view navigation pattern. Classified as a single-story-origin UI/mechanism split (mirroring the 1.3c/1.5a/1.6a precedent) — positioned immediately before Story 1.6, its first consumer.

**Depends on:** None (headless hook; consumes whatever list context/pagination state its caller passes in — no direct GraphQL/DSL dependency of its own).

### Story 1.6c: Batch Schedule.isAddedToCalendar, dedupe the eventBySlug double-fetch, and gate the event-detail subscriptions query

**As a** developer,
**I want** the event-detail page's `eventBySlug`/`event` resolver to reuse Story 1.3j's batched-schedules mechanism for `Schedule.isAddedToCalendar`, its server/client double-fetch eliminated via cache hydration, and its subscriptions query gated on actually needing it,
**So that** opening an event's detail page costs one resolver fan-out instead of two, and does not issue a schedule-count-sized number of extra queries or an unconditional subscriptions call.

**Acceptance Criteria:**

*   **Given** AD-17 Rule 3 (BUG-033), **when** `event`/`eventBySlug` resolves `schedules`, **then** it reuses Story 1.3j's Rule 2 batched `IN (...)` query verbatim — the same code path, not a separate implementation — whose `virtualFields` map additionally includes an `isAddedToCalendar` entry (`exists(db.select(...).from(calendarAdditions).where(and(eq(calendarAdditions.userId, userId), eq(calendarAdditions.scheduleId, schedules.id), activeOnly(calendarAdditions))))`, gated on `userId` being known). `Schedule.isAddedToCalendar` becomes a passthrough reading `parent.isAddedToCalendar`, falling back to today's per-schedule query only when absent. This applies identically whether `event`/`eventBySlug` returns one row — an `IN (...)` query over a one-element id array is the same query shape as Story 1.3j's page case, no resolver-arity special-casing needed.
*   **Given** BUG-035, and the confirmed fix direction (HydrationBoundary + `dehydrate` cache seeding — the codebase's first use of this pattern; verified no `React.cache`/`unstable_cache`/`HydrationBoundary` usage exists anywhere in `apps/web/src` today), **when** `apps/web/src/app/[locale]/events/[slug]/page.tsx` and the intercepted `@modal/(.)events/[slug]/page.tsx` run their existing server-side `generateMetadata` fetch (`graphqlClient.request(GetEventBySlugDocument, {slug})`), **then** that same full-document fetch result is dehydrated (`dehydrate(queryClient)`) into a `HydrationBoundary` wrapping `EventDetailWrapper`, keyed to match `useGetEventBySlugQuery`'s own React Query key, so `EventDetailWrapper.tsx`'s client-side query hydrates from that cache on initial render instead of issuing its own network request. `generateMetadata` itself is unchanged in scope (still reads only `eventName`/`description` from the result) — the full document is no longer wasted work once it is reused for hydration.
*   **And** `EventDetailWrapper.tsx:317-326`'s `router.prefetch()` for the adjacent next/prev event is unaffected by this change — out of scope, a separate speculative prefetch, not part of BUG-035's doubled-fetch defect.
*   **And** a regression test confirms that a first page load of `/events/[slug]` (and the intercepted modal route) issues exactly one `GetEventBySlugDocument` network request to the backend, not two — verified via a request-count assertion in an integration/E2E test around the page route.
*   **Given** FIND-030, **when** `EventDetailWrapper.tsx:58-64` calls `useGetMySubscriptionsQuery`, **then** its `enabled` condition is narrowed from `!!session` alone to `!!session && !!event.sourceSocialMediaAccountProfile` — matching FIND-030's own stated fix direction (gate on the event actually having a linked source account) over lifting it to shell level, since — unlike `useMeQuery` — no other route needs this query warmed at shell level, and gating removes the call entirely for the common case of an event with no linked account.
*   **And** existing resolver behavior for `event`/`eventBySlug` is otherwise unchanged and regression-verified: `sourceSocialMediaAccountProfile`, `isFavorited`, `favoriteCount`, `isHiddenForCurrentUser` continue to resolve exactly as before.

**Note:** This story exists because of the same `bmad-agent-architect` audit (2026-09-15) that produced Story 1.3j, scoped to the `eventBySlug`/event-detail-page surface rather than the list surface. AD-17 Rule 5 sequences this story after 1.3j because Rule 3's `isAddedToCalendar` batching reuses Rule 2's mechanism verbatim, and keeps it a separate story because it targets a different route (event-detail vs. the three list views) and bundles a materially different fix category (frontend SSR-hydration caching, not DB-layer batching) that doesn't belong in 1.3j's DB-layer change set. BUG-035's fix direction — left open by AD-17 itself ("not decided by this AD... left for story-drafting to resolve") — was resolved via `bmad-correct-course` in favor of HydrationBoundary + `dehydrate` seeding over the narrower "cheapen `generateMetadata`'s own query" alternative, since it actually eliminates the duplicate fetch rather than only cheapening one side of it; this introduces a new SSR-hydration pattern to `apps/web` with no prior precedent — recommend `project-context.md` documents it as the canonical convention for future SSR+client-fetch pages once this story ships (a follow-up documentation task, not this story's own scope). FIND-030 is folded in as an additional AC rather than a third story — it shares this story's exact page/component (`EventDetailWrapper.tsx`) and is small, but is a different mechanism (a missing gate condition, not DB batching) from BUG-033/BUG-035, so it does not warrant its own story. Positioned as the last lettered suffix in the 1.6 family (after 1.6b), immediately before Story 1.6 — discovered after 1.6a/1.6b, following this epic's discovery-order placement convention. Registered via `bmad-correct-course` as **CC-020** (`sprint-change-proposal-2026-09-15-getevents-eventbyslug-perf-hardening.md`).

**Depends on:** Story 1.3j (reuses its batched-schedules-query mechanism verbatim), Story 1.6 (patches `page.tsx`/`EventDetailWrapper.tsx`, and the `event`/`eventBySlug` resolvers it introduced via Story 1.3a).

### Story 1.6d: Build the reusable LocationLink component

**As a** developer,
**I want** a reusable `LocationLink` component in `packages/ui/src/core/` that renders a pin icon plus a location's name, always opening a map in a new tab, with a confidence-based icon choice reusing the existing location-trustworthiness predicate,
**So that** every place that displays a resolved location (the event-detail schedule, Story 1.6e, and the reusable account element, Story 0.i6e) stops duplicating Google-Maps-URL-building and confidence-gating logic, and a low-confidence match is never presented identically to a confirmed one.

**Acceptance Criteria:**

*   **Given** a `locationDetail` prop shaped `{ name: string; coordinates?: { lat: number; lng: number } | null; confidence?: number | null; matchType?: string | null }`, **when** `LocationLink` renders, **then** it displays a pin-location icon followed by `name` as text, the whole element wrapped in an `<a>` with `target="_blank" rel="noopener noreferrer"` — the entire component is always clickable and always opens a map in a new tab.
*   **And** given `coordinates` is present and `isLocationTrustworthy({ confidence, matchType })` (imported directly from `@festgrid/domain/geolocation` — the exact predicate and `MIN_TRUSTWORTHY_CONFIDENCE`/`TRUSTWORTHY_MATCH_TYPE` threshold `apps/web`'s `mapper.ts` already uses to gate the event-detail map link, per Story 0.i7c) is `true`, **when** `LocationLink` computes its `href`, **then** it links directly to the coordinate (`https://www.google.com/maps/search/?api=1&query=<lat>,<lng>`) and renders a trailing open-in-new-tab icon.
*   **And** given `coordinates` is absent, or present but `isLocationTrustworthy` is `false`, **when** `LocationLink` computes its `href`, **then** it links to a text-query search built from `name` (`https://www.google.com/maps/search/?api=1&query=<encodeURIComponent(name)>`) and renders a trailing search icon instead — never the open-in-new-tab icon.
*   **And** the component is domain-agnostic beyond reusing `isLocationTrustworthy`: no `next-intl` import, no FestGrid-specific business logic; an optional `ariaLabel` prop lets a caller supply localized accessible text.
*   **And** it is documented and exported from `packages/ui`'s public entry point for reuse across features.

**Note:** Homed as `packages/ui/src/core/LocationLink.tsx` — a domain-agnostic `core/` primitive, not `features/events/` — because it has two known consumers from the start spanning two different feature areas (Story 1.6e's event-detail schedule, and Story 0.i6e's `SubscribedAccountCard`), matching this project's established `core/` (domain-agnostic, reused) vs. `features/<domain>/` (single-feature) placement convention (AD-9 Rule 3, `WeekPicker` precedent). Positioned under Epic 1 rather than Epic 0, per the single-story-origin convention already established by Story 1.3c/1.6b: built once, reused across epics, homed off the first story that needs it (IDEA-029's own capture lists the event-detail page/schedule first). Reuses `isLocationTrustworthy` (`packages/domain/src/geolocation/is-location-trustworthy.ts`, built by Epic 0.i7's Stories 0.i7a-0.i7c) rather than introducing a second confidence-gating implementation. Registered via `bmad-correct-course` as **CC-021** (`sprint-change-proposal-2026-09-15-reusable-location-link.md`).

**Depends on:** None directly (pure presentational component consuming `@festgrid/domain/geolocation`'s already-shipped `isLocationTrustworthy`, Story 0.i7a/0.i7c).

### Story 1.6e: Event-detail schedule refinements — smaller name, bigger add-to-calendar action, location link

**As a** user,
**I want** each event-detail schedule item to show a smaller schedule name, a bigger and more visible per-item add-to-calendar action, and its location as a proper map link,
**So that** the schedule list is easier to scan and act on without opening the full add-to-calendar dialog just to add one schedule.

**Acceptance Criteria:**

*   **Given** the schedule item's title element (`EventDetailView.tsx`'s `h3`, ~line 412, `font-semibold text-lg`), **when** it renders, **then** the `text-lg` class is removed so the schedule name scales down alongside the now-smaller event title (IDEA-030 item 6's `text-2xl` change) rather than visually competing with it.
*   **And** given each schedule item, **when** it renders, **then** the decorative `CalendarDays` icon next to its title (`EventDetailView.tsx` ~line 413, purely illustrative today) is replaced by a clickable, larger, more visually prominent `CalendarPlus` action icon (sized and styled to match the top-of-page add-to-calendar button's own prominence before IDEA-030 item 7 removes it) that, when activated, calls the existing `onAddToCalendar([schedule.id])` directly for that one schedule — reusing the exact prop/mutation path the top-of-page dialog already uses, not a new one — and reflects `schedule.isAddedToCalendar` with the same filled/active visual state the top-level button already uses (`fill-primary text-primary` when added).
*   **And** given a schedule's `locationDetails` (already selected by `getEventBySlug`'s query — verified, no query change needed here), **when** the schedule item renders its location line (`EventDetailView.tsx` ~460-473, today a manually-built `<a href={schedule.mapUrl}>`), **then** it renders `LocationLink` (Story 1.6d) instead, passing `{ name: scheduleLocation, coordinates: schedule.locationDetails?.coordinates, confidence: schedule.locationDetails?.confidence, matchType: schedule.locationDetails?.matchType }` — `ScheduleDetail`'s `mapUrl: string | null` field is removed in favor of a `locationDetails` shape, and `apps/web/src/features/events/mapper.ts` stops pre-computing `mapUrl` itself (that computation now lives inside `LocationLink`, removing the duplicate implementation rather than adding a second one alongside it).
*   **And** existing behavior is unchanged for a location that was already trustworthy or already untrustworthy under today's logic — regression tests confirm the rendered `href` for both cases matches what `mapper.ts`'s removed code produced.

**Note:** Covers all three items of IDEA-033 in one story, since they are small, same-file, same-list-item changes to the schedule section rather than independently substantial concerns — matching this project's precedent for batching a small multi-item UI request into one story (e.g. Story 1.3b's TILL-badge amendment). Depends on Story 1.6d for the location-link mechanism. Registered via `bmad-correct-course` as **CC-021** (`sprint-change-proposal-2026-09-15-reusable-location-link.md`).

**Depends on:** Story 1.6d (`LocationLink`), Story 1.6a (`EventDetailView`, amended in place).

### Story 1.6f: Event detail page UI refinements — responsive layout, published date, clickable badges, favorite/title, relocate top add-to-calendar icon into overflow menu

**As a** user,
**I want** the event-detail page to reorder its content on mobile, show when the source post was published, let me tap a category/type badge to see more events like it, see the favorite control next to a slightly smaller title, and have the top-of-page add-to-calendar action tucked into the overflow menu instead of sitting as its own icon,
**So that** the page reads better on small screens and gives me a faster path into related events, while still keeping a working way to add the event to my calendar until Story 1.6e gives me a faster, per-schedule way to do it.

**Acceptance Criteria:**

1.  **Given** `EventDetailView.tsx`'s two-column root grid (media column, `lg:col-span-3`; details/"event-main-content" column, `lg:col-span-2` — title, badges, description, schedules, attribution), **when** the viewport is below the `lg` breakpoint, **then** the details column renders above the media column (via Tailwind `order-*`/`lg:order-*` on the two existing grid children — no DOM reorder, no new components). **And** at `lg` and above, the layout is pixel-for-pixel unchanged from today (media left, details right).
2.  **Given** the event has a linked post (`hasSourceAttribution`: `originalPostUrl` or `sourcePostUrl` present) and the post's `publishedAt` timestamp (new `Event.publishedAt` field, additive to the already-joined `posts` table in the `event`/`eventBySlug` resolvers — same pattern as `sourcePostUrl`/`originalPostUrl`), **when** the Attributions row renders, **then** it is prefixed with `publishedAt` formatted via the existing `formatShortEventDateTime` helper (`packages/ui/src/features/events/format-event-date.ts`, already used elsewhere for the identical "Sep 7"-style short format) followed by a `·` separator, then the existing link — e.g. `Sep 7 · [icon] View Original ↗`. **And** the link's icon switches from today's hardcoded `<Instagram>` icon to the shared `PlatformIcon` component (`packages/ui/src/core/platform-icon.tsx`, built by Story 0.i6f), driven by `sourceSocialMediaAccountProfile?.platform`, falling back to `detectPlatformFromUrl(originalPostUrl || sourcePostUrl)` when no linked account is present. **And** the date string is not shown when `hasSourceAttribution` is false (no post to attribute) or `publishedAt` is absent.
3.  **Given** the event's category/type badges (`EventDetailView.tsx`'s `hasTags` block, today plain, non-interactive `<li>` pills), **when** a user clicks one, **then** the page navigates to Discovery (`/`) with exactly `?categories=<rawEnumValue>` or `?types=<rawEnumValue>` — a clean single-facet reset (no other query params carried over), using the already-built `nuqs` `types`/`categories` array filter Discovery's `home-content.tsx` already reads. **And** this requires the component's `types`/`categories` props to change shape from translated-label-only `string[]` to `{ value: string; label: string }[]` (raw enum value alongside the already-translated display label) — a prop-shape change scoped to this one component and its one caller (`apps/web/src/features/events/mapper.ts`).
4.  **Given** the existing favorite-toggle button (`isFavorited`/`favoriteCount`/`onFavoriteToggle`, unchanged), **when** the page renders, **then** it moves from the separate "header controls" row into the `<header>` block, inline beside the `<h1>` event title (to its right, per the source capture note) — no behavior or prop change, JSX relocation only.
5.  **Given** the `<h1>` event title, **when** it renders, **then** its Tailwind class changes from `text-3xl font-bold` to `text-2xl font-bold` — no other styling change.
6.  **Given** the top-of-page Add-to-Calendar icon/button and the bulk multi-select `AddToCalendarDialog` UI it opens, **when** this story ships, **then** the standalone top-level button is removed, but the bulk dialog itself, its `isDialogOpen`/`triggerRef` state, and its `handleTriggerClick` handler (including its existing unauthenticated shortcut) are all **retained, unchanged** — the trigger is relocated into the existing overflow "more actions" menu as a new "Add to Calendar" entry, gated on `onAddToCalendar` being provided, alongside Correct Data/Report. This keeps a working calendar-add entry point on the page until Story 1.6e's per-schedule icon ships. The underlying `onAddToCalendar(selectedScheduleIds: string[])` prop and `EventDetailWrapper.tsx`'s `handleAddToCalendar` mutation-orchestration function are unaffected either way.
7.  **And** all new/changed user-facing text (the published-date prefix, and the "Event categories and types" `aria-label` on the badge list — today hardcoded English, not sourced from `labels`) is resolved through `next-intl` via the existing `EventDetailViewLabels` prop contract, matching every other string in this component.

**Note:** Covers IDEA-030 items 1, 2, 4, 5, 6, 7 in one story, following this project's precedent for batching several small same-file, same-component UI amendments (Story 1.3b's TILL-badge amendment; Story 1.6e's own three-item batch). **Item 3 (hashtags at the bottom of event-main-content, clicking to Discovery) is explicitly out of scope** — it depends on hashtag-persistence data that does not exist yet (BUG-032, unresolved, in a separate not-yet-started backlog cluster) — carved to a new child backlog row, `IDEA-037` (parent: `IDEA-030`, blocked on `BUG-032`), rather than absorbed or silently dropped. Gates 1/2/3 (`story-split-gate.md`) ran fresh via subagent dispatch — `epic-1-readiness.md` is `swept: true` but its `stories_covered` list predates Stories 1.6b-e and this one, so it was not cited (same reasoning as Story 0.36's fresh-Gate precedent). All three returned **no gap**: Gate 1 confirmed the new `Event.publishedAt` field is the same additive-field-on-an-already-joined-query class as Story 0.37's `Event.links`, not a new API surface; Gate 2 confirmed no item clears the reuse bar for extraction (the clickable-badges behavior is flagged as "watch, not split" — reusable-badge extraction becomes worth revisiting only if a future story adds the same click-through to `EventCard`/`CalendarCard`'s own badge row) and logged, informationally, that neither `DESIGN.md` nor `EXPERIENCE.md` covers event-detail-page layout order, title size, favorite-icon placement, badge interactivity, or the add-to-calendar affordance (matching the zero-coverage precedent already found for Stories 0.37/1.i1e); Gate 3 confirmed every mechanism this story consumes (i18n, `PlatformIcon`, the `nuqs` filter convention, the flat-select resolver pattern) is already built by a prior story. Two genuine design tradeoffs with no DESIGN.md/EXPERIENCE.md answer and no mechanical resolution were raised to the user via `AskUserQuestion`; this session's own in-conversation call reported no answer (a repeat of the intermittent non-response already documented on Stories 0.34/0.37), but per the Story 0.34 precedent that report was independently verified against the primary mailbox record rather than trusted at face value, which confirmed genuine answers: (1) the bulk `AddToCalendarDialog` is relocated into the "more actions" overflow menu (not removed) — keeping a working calendar-add entry point on this page until Story 1.6e ships its per-schedule replacement; (2) badge-click navigation is a clean single-facet param reset (`/?categories=X`), not a merge into whatever params the referring list carried.

**Depends on:** Story 1.6a (`EventDetailView`, amended in place).

### Story 1.6g: Event detail hashtags — display at bottom of event-main-content, click-to-Discovery

**As a** user,
**I want** to see the hashtags from an event's source post at the bottom of the event-detail page, and be able to tap one to find more events with that hashtag,
**So that** I can discover related events through the same tagging the original poster used, without having to type the hashtag myself.

**Acceptance Criteria:**

1.  **Given** the `event`/`eventBySlug` resolvers' already-existing `posts` left-join, **when** `type Event` is extended with an additive `hashtags: [String!]` field (nullable, matching `publishedAt`/`sourcePostUrl`'s existing nullability), **then** both resolvers' flat selects return `posts.hashtags` verbatim — no new join, no new query, no new resolver.
2.  **Given** the event has a linked post whose `posts.hashtags` is a non-empty array, **when** `EventDetailView.tsx`'s "event-main-content" details column renders, **then** a new hashtags block renders immediately after the schedules section and before the Attributions/"View Original" section — above that link regardless of single- or multi-post attribution — displaying each hashtag as `#<hashtag>` reusing the existing category/type badge's pill styling verbatim.
3.  **Given** `hashtags` is `null` or empty, **when** `EventDetailView.tsx` renders, **then** the hashtags block does not render at all.
4.  **Given** a hashtag pill, **when** `onHashtagClick` is provided, **then** it renders as a clickable button calling `onHashtagClick(hashtag)` with the raw, un-prefixed value; **when** not provided, **then** it renders as plain text — the same optional-affordance convention already used for the category/type badges.
5.  **Given** the new `onHashtagClick` handler, **when** a hashtag pill is clicked, **then** the app navigates to Discovery (`/`) with exactly `?q=<url-encoded, #-prefixed hashtag>` — a clean single-facet reset of the `q` param only — which Discovery's pre-existing, unmodified `#`-prefix hashtag-search logic then resolves into an exact match. No new search mechanism is introduced.
6.  **And** no new user-facing text is introduced beyond one new aria-label, resolved through `next-intl`.

**Note:** Promotes `IDEA-037` (child of `IDEA-030`, carved out by Story 1.6f because it had no data to render yet — blocked on `BUG-032`, hashtag persistence, now `done`). Reuses Discovery's existing `#`-prefixed hashtag search (`packages/domain/src/events/buildEventsQueryCondition.ts`) rather than inventing a new one, and mirrors Story 1.6f's `Event.publishedAt` additive-field pattern and its `onCategoryClick`/`onTypeClick` badge-click-to-Discovery navigation pattern exactly. Gates 1/2/3 (`story-split-gate.md`) ran fresh via subagent dispatch — `epic-1-readiness.md` is `swept: true` but its `stories_covered` list predates Stories 1.6b-f and this one, so it was not cited (same reasoning as Stories 0.36/1.6f). All three returned **no gap**: Gate 1 confirmed `Event.hashtags` is the same additive-field-on-an-already-joined-query class as `Event.publishedAt`/`Event.links`; Gate 2 confirmed the hashtag pills reuse — not duplicate as a new shared component — the category/type badges' existing inline styling, logged as "watch, not split" (same precedent as Story 1.6f's own badges), and confirmed neither `DESIGN.md` nor `EXPERIENCE.md` covers hashtags or this component's bottom-of-column content; Gate 3 confirmed every mechanism consumed (the resolver join/select pattern, GraphQL codegen, i18n, Discovery's hashtag search) already exists and nothing new/shared is being introduced. No `AskUserQuestion` was required — every real decision point (single-facet reset, no `EventSourcePost` field, no pill-component extraction, no new analytics event) had a directly-on-point, already-confirmed precedent from Story 1.6f within the same `IDEA-030` family.

**Depends on:** Story 1.6a (`EventDetailView`, amended in place), Story 1.6f (`onCategoryClick`/`onTypeClick` navigation pattern, `Event.publishedAt` precedent).

### Story 1.6: View event details

**As a** user,
**I want** to be able to click on an event to see its full details,
**So that** I can get all the information I need about the event.

**Acceptance Criteria:**

*   **Given** I am on the main page of the application,
*   **When** I click on an event card,
*   **Then** a modal or a new page appears, using the event detail component (Story 1.6a), with the full details of the event.
*   **And** the event details are fetched via the backend GraphQL API (Story 1.3a's layer) — not directly from the database. This is a single-item lookup by slug, not an event collection, so it does not go through the Unified Query DSL (AD-1/AD-2 scope collections only), mirroring the existing non-DSL `event(id)` query precedent.
*   **And** the detail view provides "Next" and "Previous" navigation controls, using the context-aware list navigation hook (Story 1.6b), that respect the search, filter, and sort context of the list I navigated from.
*   **And** if I navigate to the end of the currently loaded page using the "Next" button, the system automatically fetches the next page of results in the background.
*   **And** the event details include attribution/links back to the source social media post — `Post.originalPostUrl` (when derivable) and/or `Post.postUrl` (the post as actually scraped, which may be a proxy/mirror site) — via `EventInfo.postId`, fetched via the backend GraphQL API, when the event has a linked post (PRD §3.3.3/§3.7).
*   **And** (added 2026-08-01, `project-context.md`'s "Dynamic Page Title & Meta Tags" rule) both the full-page route (`/events/[slug]`) and the intercepted modal route set the browser tab title/meta description to the event's own name/description via a route-level `generateMetadata` export built with the shared `apps/web/src/lib/metadata.ts` helper (Story 1.9) and next-intl's server-side `getTranslations()` — never a static export or a client-side `document.title` mutation. Since both routes fetch event data client-side, each route's `page.tsx` follows Story 1.9's established split: a Server Component `page.tsx` (holding `generateMetadata`) rendering the client-fetching logic from a colocated file.

**Depends on:** Story 1.3a, Story 1.6a, Story 1.6b, Story 1.9 (for the `generateMetadata`/`buildPageMetadata` convention)

### Story 1.7a: Build the reusable BlockingLoader component

**As a** developer,
**I want** a reusable, full-screen blocking loader/overlay component in `packages/ui`,
**So that** any critical, in-flight async operation (OAuth redirect processing, submitting a report, saving a location, etc. — PRD §3.12 "Global UI & Navigation Patterns") can present a consistent, accessible overlay that prevents further interaction, instead of each feature story building its own one-off spinner.

**Acceptance Criteria:**

*   **Given** a boolean `active`/`visible` prop, **when** it is `true`, **then** the component renders a full-screen, semi-transparent overlay with a centered spinner that visually blocks the rest of the page.
*   **And** while active, the overlay prevents interaction with underlying page content (e.g. pointer-events disabled beneath it, keyboard focus contained within the overlay) and exposes `aria-busy="true"`/appropriate ARIA live-region semantics so assistive tech announces the busy state.
*   **And** the component accepts an optional label/message node (for localized status text, resolved by the caller via `next-intl` — the component itself hardcodes no FestDaily-specific copy and performs no date/number/enum formatting, so it has no need of `useScopedLocale`/`useScopedTimezone`).
*   **And** it renders nothing (no DOM overlay, no lingering focus trap) when inactive.
*   **And** it is documented and exported from `packages/ui`'s public entry point for reuse across features.

**Note:** This story exists because of Gate 2 (`story-split-gate.md`), surfaced while creating Story 1.7 — `project-context.md`'s UI Patterns & UX Invariants section and PRD §3.12 both mandate a full-screen blocking overlay pattern for all critical mutations (report submission, saving a location, OAuth redirect processing), not just this story's login flow, but no story yet owns building it as the shared, reusable primitive the rule assumes (confirmed not built by Story 0.7's app shell). Classified as a single-story-origin UI split (mirroring the 1.3b/1.3c/1.5a/1.6a precedent) — positioned immediately before Story 1.7, its first consumer. Unrelated to, and unaffected by, the 2026-08-01 "Source Post Attribution" sprint change proposal (scoped to Stories 1.2a/1.6/1.6a/3.4 only).

**Depends on:** None (pure presentation component, no backend dependency).

### Story 1.7: User Signup and Login with Google

**As a** new user,
**I want** to be able to sign up and log in using my Google account,
**So that** I can easily and securely access the application.

**Acceptance Criteria:**

*   **Given** I am on the login page,
*   **When** I click the "Sign in with Google" button,
*   **Then** I am redirected to the Google authentication page.
*   **And** after successful authentication, a new user account is created in the system if it doesn't exist, persisted via the backend API layer — not a direct database write from `apps/web`.
*   **And** I am logged in to the application.
*   **And** I am redirected to the main page.
*   **And** (added 2026-08-01, `project-context.md`'s "Dynamic Page Title & Meta Tags" rule) the `/login` route sets its own browser tab title/meta description via a route-level `generateMetadata` export, built with the shared `apps/web/src/lib/metadata.ts` helper (Story 1.9) and next-intl's server-side `getTranslations()` — not the root layout's generic default. Since the login page's own logic is a Client Component, `apps/web/src/app/[locale]/login/page.tsx` follows Story 1.9's established split: a Server Component `page.tsx` (holding `generateMetadata`) rendering the client login logic from a colocated file.

### Story 1.8: Setup PostHog Analytics

**As a** developer/system administrator,
**I want** to integrate PostHog into the application,
**So that** we can start tracking user interactions, page views, and core events across the whole app.

**Acceptance Criteria:**

*   **Given** I have a PostHog account and project API key,
*   **When** I configure the Next.js application,
*   **Then** a `PostHogProvider` is added to the root layout to initialize PostHog globally.
*   **And** the required environment variables (`NEXT_PUBLIC_POSTHOG_KEY`, `NEXT_PUBLIC_POSTHOG_HOST`) are documented in the setup guide.
*   **And** PostHog automatically captures basic page views and interactions.

### Story 1.9: Dynamic browser title and meta tags on page navigation

**As a** user browsing FestGrid,
**I want** the browser tab title and page meta tags to reflect the page I'm currently on,
**So that** I can tell tabs apart, get an accurate preview when I share a link, and pages are indexable with correct titles/descriptions.

**Acceptance Criteria:**

*   **Given** the root layout currently hardcodes a static, English-only `metadata` object,
*   **When** a user visits any locale route,
*   **Then** the root/default title and description are resolved via `next-intl`'s server-side `getTranslations()` for the active locale.
*   **And** a route that defines its own page content (the Discovery/Home page today) resolves its own distinct title/description via a route-level `generateMetadata` export.
*   **And** client-side navigation between routes correctly re-resolves the destination route's metadata (Next.js App Router per-segment resolution).
*   **And** each route's metadata includes baseline Open Graph tags (`og:title`, `og:description`) mirroring the resolved title/description.
*   **And** a shared helper builds the `Metadata` object consistently across routes, with strings sourced from a new `Metadata` i18n namespace in both `en.json` and `id.json`.

Note: Added 2026-08-01 at user request, scoped to Epic 1 (the only route it can apply to today is the Discovery/Home page). Establishes the `generateMetadata` convention future page stories (e.g. Story 1.6's event detail page) must follow — see `_bmad-output/implementation-artifacts/1-9-dynamic-browser-title-and-meta-tags.md` for the full gate analysis (no Epic 0 split needed; reuses existing next-intl/Next.js foundations).

---

## Epic 1 (Core App and Event Discovery) — improvement epics

### Epic 1.i1: One card primitive for every event-card image slot and badge

**Invariant:** Every card surface renders its image slot, thumbnail and favorite/date badge through the shared `event_card_*` primitive — never a local size, never a local fallback.

### Story 1.i1a: Extend the shared event_card_* primitive to own thumbnail sizing and fallback

**As a** developer,
**I want** the `event_card_*` tokens already specified by the 2026-09-11 `bmad-ux` pass — `event_card_date_box.base_default`, `event_card_masonry.thumbnail_default`/`thumbnail_default_fallback`, `event_card_compact_thumbnail_fallback`, `event_card_favorite_count_badge_large` — implemented as one primitive that owns image-slot dimensions, fallback rendering and badge scale,
**So that** every surface has one thing to adopt instead of re-deciding sizing and fallback locally.

**Acceptance Criteria:**

*   **Given** the shared primitive,
*   **When** it renders an image slot,
*   **Then** the slot's dimensions come from the surrounding chrome (date-box height / row height), never from the image, so nothing shifts when the image fails.
*   **And** the favorite icon's size derives from the date badge's font-size token rather than a fixed class.
*   **And** a missing or hotlink-expired image renders reserved-but-blank space — no placeholder text, no icon.

**Note:** Establishes a new invariant — a new `AD-n` on the architecture spine is written in this story, not deferred to `z` (gate §6).

### Story 1.i1b: Tie the favorite icon's size to the date badge token

**As a** developer,
**I want** `EventCard`'s hardcoded `w-5 h-5` Heart icon replaced by the primitive's badge-scale token,
**So that** the icon and the date badge stop drifting out of proportion (BUG-023).

**Acceptance Criteria:**

*   **Given** `EventCard` at any date-badge font size,
*   **When** the favorite icon renders,
*   **Then** its size is derived from that font size through the shared token, with no fixed pixel class remaining.

**Depends on:** Story 1.i1a.

### Story 1.i1c: Replace the local broken-image placeholder with the shared fallback

**As a** developer,
**I want** `EventCard`'s `!imgError && imageUrl` else-branch — today a muted box reading "No image available" — replaced by the primitive's reserved-but-blank fallback,
**So that** an expired hotlink shows nothing rather than placeholder text (FIND-023).

**Acceptance Criteria:**

*   **Given** an event whose image is absent or whose hotlinked URL has expired,
*   **When** the card renders on masonry or the calendar row,
*   **Then** the image area is blank and correctly sized, with no placeholder text or icon and no reflow.

**Depends on:** Story 1.i1a.

### Story 1.i1d: Adopt the primitive into WeeklyCalendarView's compact row

**As a** developer,
**I want** the calendar row card to render a thumbnail through the primitive, with the enlarged standalone favorite icon when the image is missing,
**So that** the calendar surface stops being the one list view with no image at all (IDEA-016).

**Acceptance Criteria:**

*   **Given** the Weekly Calendar's compact row,
*   **When** it renders,
*   **Then** the thumbnail, fallback and favorite badge come from the primitive.
*   **And** the row's date box shows till/end information, not a repeat of the start date its day header already anchors.

**Depends on:** Stories 1.i1a, 1.i1c.

**Note:** Which `WeeklyCalendarView.tsx` render path this attaches to was deliberately left open pending an architecture call from `bmad-epic-readiness-check` (IDEA-016's note, user-confirmed 2026-09-11). **Resolved 2026-09-13 via the Epic 1.i1 readiness sweep:** `WeeklyCalendarView.tsx` has exactly one per-schedule card component, `CalendarCard`, parameterized by `variant: 'grid' | 'list'`. `variant='list'` is used in exactly one place — the Mobile Vertical Day List (`mobile_day_list`, `data-testid="mobile-calendar-view"`), the grouped per-day compact row. `variant='grid'` drives the desktop grid cells and the "+N more" popover, which is a denser grid cell, not a row/card surface — there is no second, ungrouped compact-row surface anywhere in the file, so "both" is not an option. **This story attaches the primitive to `CalendarCard`'s `variant='list'` render path only.**

### Story 1.i1e: Adopt the primitive into the masonry default state

**As a** developer,
**I want** `prominentPoster=false` to move its date box out of the poster overlay and beside a small thumbnail sized to the date box's own height, with the TILL badge repositioned and recolored,
**So that** an expired image degrades gracefully instead of leaving a broken overlay on an empty poster (IDEA-017).

**Acceptance Criteria:**

*   **Given** `EventCard` with `prominentPoster=false`,
*   **When** it renders,
*   **Then** the date box sits beside a thumbnail sized to the date box's height, both from the primitive.
*   **And** `prominentPoster=true` keeps its shipped full-width-poster treatment unchanged.
*   **And** the TILL badge renders at the date box's top-left corner in the new amber treatment.

**Depends on:** Stories 1.i1a, 1.i1c.

### Story 1.i1f: Shared distance badges and the Calendar Grid Item Card primitive

**As a** developer,
**I want** one shared `computeDistanceKm` utility wired into both `EventCard`'s currently-dead masonry nearby badge and a new `EventCardCalendarGridItem` primitive for the desktop calendar grid,
**So that** "nearby" distance is computed the same way everywhere it's shown, and the desktop calendar grid gains the same thumbnail/badge treatment as its sibling card families (IDEA-026).

**Acceptance Criteria:**

*   **Given** the existing SQL haversine expression already used server-side by `withinRadius` (`packages/graphql-select/drizzle-where.ts`, spherical law of cosines, 6371km radius, clamped),
*   **When** `computeDistanceKm(viewerCoord, targetCoord)` (`packages/domain/src/query/`) is implemented,
*   **Then** it mirrors that exact formula/constants in pure TypeScript, with 100% unit test coverage.
*   **And** `EventCard.tsx`'s nearby-badge gate is corrected from its currently-shipped `distanceKm <= 5` to DESIGN.md's `< 8` threshold, and actually receives a real, non-`undefined` `distanceKm` from the Discovery page (`home-content.tsx`) for the first time — computed from the display schedule's coordinates and the active nearby-filter's resolved coordinate (fixed in this story to also cover a *saved*-location filter, not only the ad-hoc "current location" mode).
*   **And** when no nearby filter is active, the badge is simply omitted (not an error) — the "else, viewer's current location" branch of the priority rule is explicitly out of scope here (Gate 3, Story 0.39).
*   **And** `feed-content.tsx`/`favorites-content.tsx` remain unwired (pre-existing `BUG-025`: no nearby-filter plumbing exists on those pages at all) — not a new gap introduced by this story.
*   **And** `getEventsForCalendar`/`getEventsForMyCalendar` (`apps/web/src/features/events/queries.graphql`) select `locationDetails { coordinates { lat lng } }` on `Schedule`, matching `getEvents`' existing selection, and `WeeklyCalendarViewScheduleShape` gains `distanceKm?: number`, computed by `useWeeklyCalendarController` from that data plus `CalendarView.tsx`'s own nearby-filter coordinate (home page's calendar view only, same non-scope-creep rule as above).
*   **And** a new `EventCardCalendarGridItem` primitive (`packages/ui/src/features/events/`) implements DESIGN.md's `event_card_calendar_grid_item` tokens: a with-image composition (multi-day schedules with a non-errored image only — never a reserved slot — thumbnail, title/venue column with no-truncate title and 2-line-clamp venue, and a right-side stack holding the large favorite control and the nearby badge, `items-center` aligned, no status badge), and a structurally distinct no-image composition (single-day events, or a multi-day event whose image errored — two stacked rows: title+favorite, then venue+nearby badge).
*   **And** this primitive is built and unit/component-tested standalone — it is **not** wired into `WeeklyCalendarView.tsx`'s actual `variant='grid'` render path yet (which keeps rendering today's plain-text `CalendarCard` unchanged); adoption is deferred to Stories 1.i1g/1.i1h, matching this epic's own established build-primitive-then-adopt sequencing (1.i1a → 1.i1c/d/e).

**Depends on:** Story 1.i1a (shared primitives it reuses, e.g. `EventCardFavoriteBadge`).

**Note:** Implements backlog.yaml IDEA-026 (parent IDEA-016) and Architecture Spine AD-22 (Rule 4's mandatory pairing: the shared utility ships wired into both the masonry badge and the new desktop card in the same story — not split). Gate 1: no gap (verified fresh, not cited from `epic-1-i1-readiness.md`, since this story's resolver/query-selection touches directly contradict that sweep's own "no resolver, query, or mutation touched" conclusion — modifying existing selection sets/hooks under AD-1/AD-2 is not a new API surface). Gate 2: split — the primitive's two non-trivial adoption paths (the new multi-day spanning-bar mechanism, and the shared overflow dialog + fair per-day fetch) are pulled into Stories 1.i1g/1.i1h respectively, rather than built here alongside the primitive itself. Gate 3: split — the "viewer's current location" ambient fallback is carved into Story 0.39 (IDEA-040); the small `useNearbyFilter` saved-location-coordinate completion stays inline (a narrow, mechanical fix to a hook this story already touches, not a new mechanism). Full record, including the exact haversine formula and the coordinate-priority wiring, in this story's own Dev Notes. **Addendum (2026-09-17, while drafting Story 1.i1j/IDEA-025):** Story 1.i1i (new, Gate-2-split off 1.i1j, backlog.yaml IDEA-041) also migrates this story's masonry nearby-badge fix onto a new shared component — whichever of 1.i1f/1.i1i ships first should check the other before touching `EventCard.tsx`'s badge gate again (see this story's own Out of Scope addendum).

### Story 1.i1g: Render multi-day schedules as a spanning Calendar Grid Item Card

**As a** developer,
**I want** a multi-day schedule to render as ONE `EventCardCalendarGridItem` (with-image composition) spanning across the day-columns it covers in `grid_weekly`, instead of N independent per-day-cell segments,
**So that** the desktop calendar grid shows multi-day events with the same richer card the mobile/masonry surfaces already have, matching DESIGN.md/EXPERIENCE.md's finalized "Calendar View Cards: Attachment and Composition" spec.

**Acceptance Criteria:**

*   **Given** today's `WeeklyCalendarView.tsx` has no true cross-column spanning mechanism — a multi-day schedule currently renders as N independent `CalendarCard` instances, one per overlapping day, cosmetically joined via `multiDayRoundingClass`'s corner-rounding suppression at touching edges, not one spanning element,
*   **When** this story ships,
*   **Then** a multi-day schedule renders as exactly one `EventCardCalendarGridItem` (with-image composition) positioned to span its `N` day-columns (width `N * day_cell_width`) directly in `grid_weekly`, built via `Story 1.i1f`'s primitive.
*   **And** single-day rendering in `grid_weekly`/`day_cell` is completely unchanged by this story (still today's plain-text `CalendarCard`, still capped at `event_rendering.discovery_view.max_events_per_day` (5)) — single-day adoption of the primitive belongs to Story 1.i1h's overflow-dialog work, not this one.
*   **And** the superseded per-segment "Day X of N" badge and `multiDayRoundingClass`'s edge-suppression logic are removed for the multi-day case now that one spanning element's position already conveys its range (DESIGN.md, revised 2026-09-14).

**Depends on:** Story 1.i1f.

**Note:** Split from Story 1.i1f via Gate 2 (`bmad-create-story`, 2026-09-17) — a genuinely new, non-trivial CSS-grid-column-spanning render path scoped to one component (`WeeklyCalendarView.tsx`'s `grid_weekly`), independently testable from the primitive itself. Implements the multi-day half of backlog.yaml IDEA-026 and EXPERIENCE.md's "Calendar View Cards: Attachment and Composition."

### Story 1.i1h: Shared calendar overflow dialog and fair per-day fetching

**As a** developer,
**I want** one shared, responsive overflow dialog (bottom sheet on mobile, centered dialog on desktop) with real infinite-scroll pagination, backed by a SQL window-function-partitioned week-level fetch that gives every day of the visible week a fair share of the row budget,
**So that** neither calendar surface silently drops events (BUG-036), and "+N more" scales past a handful of events per day instead of rendering everything at once (FIND-026).

**Acceptance Criteria:**

*   **Given** `Query.events`' current flat `ORDER BY (COALESCE next-upcoming-date) ASC LIMIT` week-level fetch can let one popular day consume the whole 1000-row budget and silently starve a later day in the same week,
*   **When** `CalendarView.tsx`'s week-level fetch runs,
*   **Then** the resolver applies a SQL window function partitioned per day (`ROW_NUMBER() OVER (PARTITION BY event_start_date ORDER BY event_start_time ASC NULLS LAST, id ASC) <= N`), guaranteeing every day its own fair slice, with multi-day segments and collapsed day-of-week runs excluded from this windowed set and fetched unconditionally alongside it.
*   **And** `N` is the EXPERIENCE.md-decided practical fallback (a flat 20 single-day/isolated occurrences per day), not a separately-chosen number.
*   **And** a single shared `calendar_overflow_dialog` component (DESIGN.md) replaces desktop's old static `max-h-56` popover entirely and replaces mobile's previous uncapped-always-render day-list rule — both surfaces cap their inline count (desktop: unchanged `max_events_per_day` (5), since single-day events still render via today's plain-text `CalendarCard` in `day_cell`, only the overflow surface's contents change; mobile: the same flat-20 bound) and open the shared dialog when exceeded, showing `Story 1.i1f`'s `EventCardCalendarGridItem` (no-image composition) with real infinite scroll.
*   **And** the dialog's own "load more for this day" pagination reuses `Query.events` unchanged (AD-2) — called with a DSL condition narrowed to that exact date (`scheduleDateRange overlaps {date, date}`) plus `offset`/`limit` continuing from the windowed fetch's per-day `N`.
*   **And** whenever the active DSL condition resolves to a single exact date, the resolver's outer `ORDER BY` applies an explicit secondary tie-break (`event_start_time ASC NULLS LAST, id ASC`) — both for the windowed week-fetch and for this reused pagination endpoint — so offset-based pagination across the two separate calls stays stable (a correctness precondition AD-23's own reviewer gate caught: without it, nothing guarantees a stable order between rows sharing the same computed next-upcoming-date once narrowed to one day).
*   **And** the precise per-render inline-cap measurement technique (e.g. `ResizeObserver`-based dynamic sizing) is explicitly deferred, not built here — EXPERIENCE.md itself sanctions the flat-bound fallback as an acceptable non-corner-cutting choice, not a shortcut around its own spec.

**Depends on:** Story 1.i1f (consumes `EventCardCalendarGridItem`'s no-image composition).

**Note:** Split from Story 1.i1f via Gate 2 (`bmad-create-story`, 2026-09-17) — the shared overflow dialog is a second non-trivial consumer of the primitive, independent of the spanning-bar work in Story 1.i1g. Implements Architecture Spine AD-23 in full (its own sequencing mandate — the window-fetch fix and the overflow dialog ship in the same story — is preserved intact by this split, not violated by it) and resolves backlog.yaml `BUG-036`/`FIND-026`.

### Story 1.i1i: Build the shared event-card status/nearby badge primitive

**As a** developer,
**I want** the event/schedule status badge (`formatEventStatus`'s 8 states, including DESIGN.md's `happeningNow` emerald-accent exception) and the nearby-distance badge (`<8km` gated) extracted into a shared `packages/ui/src/features/events/` component rather than duplicated inline per card family,
**So that** a third and future card surface stop re-implementing the same computation/markup independently, and DESIGN.md's `happeningNow` emerald correction has exactly one place to apply.

**Acceptance Criteria:**

*   **Given** `EventCard.tsx`'s masonry variant today computes `formatEventStatus` and renders both badges as inline JSX (lines ~202-215, ~356-367), gated on `distanceKm <= 5`,
*   **When** this story ships,
*   **Then** a new shared component (e.g. `EventCardStatusBadge`/`EventCardNearbyBadge`, or one combined component — exact naming is this story's own implementation decision) exists in `packages/ui/src/features/events/`, encoding: all 8 `formatEventStatus` states with DESIGN.md's neutral `bg-muted text-muted-foreground` base style, EXCEPT `happeningNow` which renders `bg-emerald-600 text-white`; and the nearby badge (`Navigation` icon + label) gated at `distanceKm < 8` (the corrected threshold, not the shipped `<= 5` bug), omitted entirely when `distanceKm` is null/undefined or `>= 8`.
*   **And** `EventCard.tsx`'s masonry branch is migrated to consume this new shared component instead of its own inline computation/JSX, fixing the `<=5` → `<8` threshold bug and adding the `happeningNow` emerald treatment as a byproduct of the migration — not a separately-scoped bug fix.
*   **And** the component accepts label props with the exact same defaults `EventCard.tsx`'s `defaultLabels` already uses (Ended/Now/Ends Today/In {n} hour(s)/Tomorrow/In {n} days/Upcoming/Nearby) so no visual/text regression occurs for the existing consumer. **AMENDED 2026-09-21 (`bmad-create-story`, while drafting Story 1.i1l):** the `happeningNow` example above read "Happening Now" when this story shipped; Story 1.i1l shortens that default to "Now" across all three sites it lives at, per DESIGN.md `event_card_status_badge`'s 2026-09-14 user-directed label change. This AC's force is the *consistency invariant* between the shared component's defaults and `EventCard.tsx`'s — not the literal string — and changing all three in lockstep preserves it. The quote is updated here so this AC and Story 1.i1l do not read as contradicting each other.
*   **And** this primitive is **not** wired into `WeeklyCalendarView.tsx` or the not-yet-built `EventCardCalendarGridItem` in this story — adoption is deferred to Story 1.i1j (compact row) and Story 1.i1f's `EventCardCalendarGridItem` (once implemented), matching this epic's own build-then-adopt precedent.

**Depends on:** Story 1.i1a (the `EventCardMediaPrimitives` file/pattern this story extends).

**Note:** Split via Gate 2 (`bmad-create-story`, 2026-09-17) while drafting Story 1.i1j (backlog.yaml IDEA-025) — the status/nearby badge markup was about to become a third independent inline duplicate (`EventCard.tsx`'s shipped masonry branch, Story 1.i1f's not-yet-implemented `EventCardCalendarGridItem`, and Story 1.i1j's compact row), the exact drift pattern (BUG-023/FIND-023) that already motivated this epic's own `EventCardMediaPrimitives` extraction (Story 1.i1a). Implements backlog.yaml `IDEA-041` (child of `IDEA-025`). **Coordination flag:** whichever of this story or Story 1.i1f implements first should update the other's own nearby-badge-threshold task — Story 1.i1f's Task 2 ("Change `distanceKm <= 5` to `distanceKm < 8`") targets the exact `EventCard.tsx` line this story migrates away; once one of them ships, the other's task is either already done or needs re-pointing at the new shared component instead of the old inline JSX.

### Story 1.i1j: Add status and nearby-distance badges to WeeklyCalendarView's compact row

**As a** developer,
**I want** the mobile compact-row card (`WeeklyCalendarView.tsx`'s `CalendarCard` `variant='list'`) to show the same computed status badge and nearby-distance badge masonry's `EventCard` already shows, reusing Story 1.i1i's shared badge component as-is,
**So that** the calendar surface stops being the one card family with no status/nearby information at all (IDEA-025), matching DESIGN.md's `event_card_compact.content` token spec.

**Acceptance Criteria:**

*   **Given** `WeeklyCalendarViewScheduleShape` already carries `eventStartDate`/`eventEndDate`/`eventStartTime`/`eventEndTime` (unchanged since Story 1.i1d) and Story 1.i1f adds `distanceKm?: number` to the same shape,
*   **When** `CalendarCard`'s `variant='list'` branch renders,
*   **Then** it computes and shows a status badge (via Story 1.i1i's shared component, `formatEventStatus`-driven, including the `happeningNow` emerald treatment) and a nearby badge (same shared component, gated `distanceKm < 8`, omitted otherwise) inside the row's existing content column, appended as the last child after the multi-day badge line — no new data plumbing, no second inline badge copy.
*   **And** `variant='grid'`'s existing test suite is completely unaffected.
*   **And** new translatable label props are threaded through `WeeklyCalendarViewLabels` with English defaults matching `EventCard.tsx` verbatim, following Story 1.i1d's own established precedent of shipping unwired-to-`next-intl` label props (a pre-existing, cross-cutting i18n gap, not this story's to close).

**Depends on:** Story 1.i1f (`distanceKm` data plumbing), Story 1.i1i (shared badge component).

**Note:** Implements backlog.yaml `IDEA-025` (parent `IDEA-016`) and Architecture Spine AD-22 (Rule 1, status computation). Gate 1/3: no gap (cited from `epic-1-i1-readiness.md`'s sweep — pure `packages/ui` presentational wiring, no resolver/query/mutation, no new foundational dependency). Gate 2: split — the shared badge primitive is carved into prerequisite Story 1.i1i, and an adjacent, previously-orphaned `EventCardDateBox` two-tier chrome gap (DESIGN.md, not this story's own scope) is carved into sibling Story 1.i1k. Full record, including the exact prerequisite dependency chain and the deliberate i18n-gap deferral, in this story's own Dev Notes (`_bmad-output/implementation-artifacts/1-i1j-add-status-and-nearby-badges-to-weeklycalendarviews-compact-row.md`).

### Story 1.i1k: Give EventCardDateBox the two-tier month/day chrome DESIGN.md specifies

**As a** developer,
**I want** the shared `EventCardDateBox` primitive (`packages/ui/src/features/events/EventCardMediaPrimitives.tsx`) restyled from its shipped single-line `text-xs` box into DESIGN.md's two-tier stacked chrome (a small uppercase month/weekday line over a large bold day number) plus an amber `till_label` corner tag reusing `event_card_till_badge`'s classes,
**So that** the masonry card's own date box and the compact row's date box — both consumers of this one shared primitive — finally match the reference screenshots DESIGN.md's 2026-09-14 pass validated against, instead of the pre-2026-09-14 shape neither prior pass's doc correction was ever applied to in code.

**Acceptance Criteria:**

*   **Given** `EventCardMediaPrimitives.tsx`'s `EventCardDateBox` renders a single base/month/day treatment today, unchanged since Story 1.i1a,
*   **When** this story ships,
*   **Then** `EventCardDateBox`'s chrome matches DESIGN.md's `event_card_date_box.base_default` (masonry, `prominentPoster=false`) and `event_card_compact.date_box` (compact row) token blocks: `base` `"relative flex flex-col justify-center gap-0.5 ... bg-slate-800 text-white ... leading-none"`, `month` `"text-lg font-bold uppercase tracking-wide"` (masonry) / `"text-sm font-bold uppercase tracking-wide"` (compact row, slightly smaller), `day` `"text-5xl font-extrabold leading-none"` (masonry) / `"text-3xl font-extrabold leading-none"` (compact row).
*   **And** `EventCardDateBox` exposes a size/variant prop (e.g. `size="default" | "compact"`) so both consumers get their own token-specified sizes from one component, not a second copy.
*   **And** the amber `till_label` corner tag (`absolute -top-1.5 -left-1.5 z-20 ... bg-amber-700 ...`) is added as an optional slot on the compact-row's date box, reusing `event_card_till_badge`'s literal classes per DESIGN.md's own note that this is not a second independently-gated badge instance.
*   **And** `event-card-media-tokens.ts`'s AD-15 icon-scale token (currently calibrated against the old `text-xs` size) is recalibrated to the new month/day text sizes.
*   **And** Story 1.i1a's own `event_card_date_box.base` (`prominentPoster=true`, the overlay variant) is explicitly confirmed unaffected — this story only touches `base_default` (`prominentPoster=false`) and the compact row's `date_box`, per DESIGN.md's own scoping.

**Depends on:** Story 1.i1a.

**Note:** Split via Gate 2 (`bmad-create-story`, 2026-09-17) while drafting Story 1.i1j (backlog.yaml IDEA-025) — DESIGN.md's 2026-09-14 pass documents this gap twice (`event_card_date_box.base_default`'s own comment, and `event_card_compact.date_box`'s comment, which calls it "the same follow-up story"), explicitly deferring it as "doc-only pass, no code changed here... needs a follow-up story." No story anywhere in `epics.md`/`backlog.yaml` owned this before now. Not folded into Story 1.i1j since it changes the shared primitive's own shape (needed by both masonry and the compact row), not a local detail of the compact row's badge content — a shared-primitive fix has its own consumer set, independent of Story 1.i1j's unrelated content-column badge addition. Implements backlog.yaml `IDEA-042` (child of `IDEA-025`).

**Note (CC-261124-vjh, approved 2026-11-27; planned, not yet built):** Card layout replaced by Story 11.14 through EVENT-CARD-DESIGN.md.

### Story 1.i1l: Apply the six unowned 2026-09-14 prototype-fidelity rules

**As a** developer,
**I want** the six prototype-fidelity rules the 2026-09-14 `bmad-png-to-html` pass validated and wrote into `DESIGN.md`/`EXPERIENCE.md` but that no story and no board row ever owned — the masonry card's 230px width cap, the prominent poster's `aspect-square` crop, the `happeningNow` label shortened to "Now", the TILL-conditional date/favorite pill positions, the badge size floor and font/padding harmonization, and the calendar compact row's 2-line title — applied to the code,
**So that** the three card families finally render what the validated prototypes show, and the two amendment notes that recorded this outstanding work (`IDEA-016`'s "3 prototyping corrections" and `IDEA-017`'s "7 prototyping refinements", both saying it was "never folded into a story amendment") are closed out in code rather than carried forward as prose.

**Acceptance Criteria:**

*   **Given** `EventCard.tsx`'s card root and skeleton both carry `w-full max-w-sm` unconditionally — a class that today also sizes the non-masonry `variant='standard'` card — **when** this story ships, **then** both render `max-w-[230px]` only when `variant === 'masonry'`, per DESIGN.md `event_card_masonry.max_width`; the skeleton is included per project-context.md's "Keep Skeletons in Sync With Their Real Component" rule, and `packages/ui/src/features/posts/PostCard.tsx`'s byte-identical literal is explicitly not touched.
*   **And** the masonry prominent-poster branch renders `aspect-square` instead of `aspect-[2/3]`, per DESIGN.md `event_card_masonry.image_prominent`.
*   **And** the `happeningNow` default label reads "Now" at all three sites it lives at today (`EventCard.tsx`, `WeeklyCalendarView.tsx`, and `formatEventStatus`'s own fallback in `format-event-date.ts`), changed in lockstep — noting that because `format-event-date.ts` is re-exported wholesale by the feature's `index.ts`, this is a package-level default, slightly broader than DESIGN.md's own card-family-scoped hedge; accepted, since the only two real consumers in the repo are the two card families this pass covers.
*   **And** the shared TILL-label class becomes a context-keyed helper (`-top-1.5` default, `-top-3` for the `prominentPoster=true` single-line chip) with all three consumers migrated, and the prominent-poster date pill and favorite pill both move `top-2` → `top-5` together when a TILL badge is present, take their spec'd `left-2`/`right-2` horizontal offsets, and the date pill takes uniform `p-1` padding — all gated to `variant === 'masonry'`, leaving the `variant='standard'` overlay unchanged.
*   **And** the 11px badge legibility floor is applied to **every** badge on the three card families, not only the four EXPERIENCE.md names (user decision, 2026-09-21) — bringing the TILL badge and the calendar row's multi-day badge up to it; the TILL and favorite badges take their `text-xs`/`text-sm` pair; the favorite corner pill's padding becomes `px-1.5 py-1` at **both** places the `px-2.5 py-1.5` literal lives (the primitive and the un-migrated inline duplicate in `EventCard.tsx`); and the favorite count text inherits its pill's size rather than pinning its own.
*   **And** the calendar compact row's title wraps to 2 lines — including removing the **parent** span's own `truncate`, without which the change is a visual no-op — with its inline favorited/added-to-calendar icons pinned to the first line, and the `variant='grid'` desktop day-cell pill left untouched.
*   **And** rule 5's two font steps are triggered by **the card's own width via a CSS container query**, not a viewport breakpoint (user decision, 2026-09-21) — because rule 1's 230px cap means the viewport no longer predicts the card's width — verified by asserting the generated CSS actually contains the `@container` rule, since Tailwind silently emits nothing for a class candidate it cannot parse.
*   **And** Story 1.i1i's acceptance criterion below, which quotes "Happening Now" as the verbatim label example, is amended to quote "Now" with a dated supersede note — the AC's force is the consistency invariant between the shared component's defaults and `EventCard.tsx`'s, which changing all three in lockstep preserves.

**Depends on:** Stories 1.i1a, 1.i1i, 1.i1j, 1.i1k (all `review`) — this story edits the chrome those four established.

**Note:** Implements backlog.yaml `IDEA-046` (renumbered from `IDEA-043` on 2026-09-21; parent `CC-019`), rules 1-6 of its seven-residual table. Gates 1/3 cited from `epic-1-i1-readiness.md`'s sweep (pure `packages/ui` presentational work — no resolver, query, mutation or new API surface); the repo's first container query was assessed under the escape-hatch guard and judged not a Gate 1 finding, since `packages/ui` has exactly one consumer and the preferred mechanism adds no dependency. **Gate 2: split** — rule 7 (the calendar row's reserved-slot reversal) is carved into sibling Story 1.i1m below, because it forks a shared primitive's contract, contradicts Story 1.i1z's shipped AC3 and its two live CI ratchet tests, and needs a favorite-badge growth mechanism AD-15 cannot express. Two further residuals found while drafting (the compact row's missing venue line, and its `image_wrapper`/`favorite_badge` stack reversal) are carved to backlog `IDEA-048`, and the `validation-log.md` rounds 5-8 fidelity gap to `FIND-046`. Full record in this story's own Dev Notes (`_bmad-output/implementation-artifacts/1-i1l-apply-the-six-unowned-prototype-fidelity-rules.md`).

### Story 1.i1m: Drop the calendar row's reserved image slot and let its content reflow

**As a** developer,
**I want** the calendar compact row to omit its image element from the DOM entirely when the image is absent or errored — content expanding to fill the freed width, and the favorite control sitting at the row's end with no reserved wrapper, growing into the space it gained —
**So that** the row card stops following masonry's reserved-space convention, which the 2026-09-14 pass explicitly reversed for this card family by direct user direction, and which the row has been rendering against spec ever since Story 1.i1d shipped the pre-reversal version.

**Acceptance Criteria:**

*   **Given** `WeeklyCalendarView.tsx`'s `variant='list'` branch renders `EventCardMediaSlot layout="fixed-square"` unconditionally — always a `w-16 h-16 shrink-0` footprint, blank-but-reserved when there is no image — **when** this story ships, **then** the slot is omitted from the DOM entirely in the no-image/errored case, the content column expands into the freed width, and the favorite control renders at the row's end with no fixed-width wrapper, per DESIGN.md `event_card_compact_thumbnail_fallback` ("no area for image") and EXPERIENCE.md's "Reserved space, not reflow — masonry ONLY as of 2026-09-14".
*   **And** masonry's own reserved-space convention (`event_card_masonry.thumbnail_default_fallback`) is **explicitly unchanged** — the two families diverge deliberately, and `EventCardMediaSlot`'s contract must carry that divergence rather than one family silently inheriting the other's behaviour.
*   **And** the favorite control grows with the space it gains, per the validated prototype (a 36px icon at a 326px row, 56px at 655px) — which `EventCardFavoriteBadge`'s two fixed scales (ratios 2 and 5/3) cannot currently express, so this story owns choosing and justifying the mechanism.
*   **And** the AD-15 inheritance loss is handled explicitly: removing the slot removes the element that declares `--event-card-badge-font-size`, so without a deliberate fix the favorite icon silently falls through to `eventCardBadgeIconSizeStyle`'s inline `0.75rem` fallback and **shrinks** from 28px to 24px.
*   **And** Story 1.i1z's AC3 — which asserts that *every* card surface including the calendar compact row "renders reserved-but-blank on image error with no layout shift" — is **amended**, narrowed to masonry only, with a dated note recording that the 2026-09-14 user-directed reversal superseded it; and its two live ratchet tests in `WeeklyCalendarView.test.tsx` are **replaced with inverted ratchets** (no media slot in the row; content column and favorite control expand) rather than deleted, so the reversal is itself protected in CI.
*   **And** the WCAG 2.4.3 reflow-predictability tradeoff is recorded in the story's Dev Notes as a deliberate, user-directed, accepted cost — EXPERIENCE.md frames it exactly that way, and without the record the next accessibility sweep reads the row as a regression and reverts it.

**Depends on:** nothing hard. Sibling of Story 1.i1l, not a prerequisite either way — doing 1.i1l first is mildly convenient (the badge padding/size work settles before this row's badge starts growing), but neither blocks the other.

**Note:** Split via Gate 2 (`bmad-create-story`, 2026-09-21) while drafting Story 1.i1l — rule 7 of backlog.yaml `IDEA-046`. Carved out rather than absorbed for three independent reasons, any one sufficient: it forks the contract of a shared primitive (`EventCardMediaSlot`, which masonry also depends on); it contradicts a shipped acceptance criterion and two live CI ratchet tests, which is governance work with its own reviewer rather than a line change reviewed alongside six Tailwind swaps; and its growth behaviour is not expressible in AD-15 today. Backlog row `IDEA-048` (the compact row's missing venue line and its `image_wrapper`/`favorite_badge` stack reversal — the with-image counterpart to this story's no-image composition) belongs with this story's restructure, not with 1.i1l's class-level fixes. Not yet drafted via its own `bmad-create-story` pass.

### Story 1.i1n: Fix EventCardDateBox overflow on word/time content

**As a** developer,
**I want** `EventCardDateBox`'s day slot to render word/time content ("Today"/"Tomorrow"/"Yesterday"/a time string) without overflowing or clipping its card,
**So that** the card stops overflowing/clipping in production for the relative-date states — confirmed by this session's own visual-fidelity audit to overflow the entire 175px mobile masonry card by ~107px for "Tomorrow" — a real production bug, not a cosmetic mismatch.

**Acceptance Criteria:**

*   **Given** `EventCardDateBoxProps` today only exposes `size`, with no signal of whether `day`'s content is a short number or a longer word/time string, **when** this story ships, **then** it gains an optional `dayVariant?: 'number' | 'word'` prop (default `'number'`, caller-supplied — the primitive still reimplements no date/locale formatting itself).
*   **And** when `dayVariant === 'word'`, the day slot renders at a smaller, word-safe font-size fitting every real word/time content variant ("Today", "Tomorrow", "Yesterday", a locale-formatted time string) within the date box's real rendered width at the mobile masonry 175px slot and the compact row's width, with no overflow/clipping — verified via an extended `packages/visual-audit` (AD-26) overflow-rule manifest entry, not a manual screenshot.
*   **And** when `dayVariant === 'number'` (default), rendered output is byte-for-byte unchanged from today.
*   **And** both real consumers (`EventCard.tsx`, `WeeklyCalendarView.tsx`) pass `dayVariant` explicitly, computed from the same branch their existing formatter (`formatShortEventDateTimeParts`/`computeCalendarSegmentDateBoxContent`) already takes — no duplicated branch logic.
*   **And** `packages/visual-audit/src/content-variants.ts`'s `ts-morph` branch enumerator is extended to also enumerate a ternary (`ConditionalExpression`) nested inside a branch's return expression — the exact shape `formatShortEventDateTimeParts`'s `hasTime ? ... : ...` uses — so the "time string" content variant is genuinely derived via static analysis, not hand-faked.
*   **And** `festgrid-architecture-spine.md`'s AD-26 Rule 5 gains an "Enforced by" citation for the new manifest entry and the enumerator fix.

**Depends on:** Story 1.i1a (the primitive this story extends), Story 0.43 (`packages/visual-audit`, `done` — this story's own verification mechanism).

**Note:** Formed 2026-09-25 via `bmad-create-story` from backlog `BUG-040`, found by this session's own visual-fidelity audit (the same audit that motivated Story 0.43/AD-26). Not covered by `IDEA-046`/Stories 1.i1l/1.i1m (which fixed seven other prototype-fidelity gaps but never touched the day slot's `dayClasses`). Gates 1/3 cited from `epic-1-i1-readiness.md`'s sweep plus a fresh lightweight guard (no gap); Gate 2 run fresh (Freya persona, subagent) — verdict NO SPLIT (the new prop matches this epic's established explicit-prop pattern, e.g. Story 1.i1k's `size`, 1.i1m's `collapseOnFallback`; the missing DESIGN.md token for this content variant is a genuine void, not a missed-spec gap, since no prototype ever depicted it). Sequencing: Story 1.3k's own `Depends on:` line (below) is amended in this same pass to add this story, per `event-pages-dev-story-tracking.md`'s pre-flagged "Known conflicts" note — this story should reach at least `review` before 1.3k's `bmad-dev-story` is dispatched.

### Story 1.i1o: Wire real next-intl label content into EventCard and WeeklyCalendarView

**As a** user browsing FestDaily on the `/id` locale,
**I want** the event card's TILL tag, 8-state status badge, favorite-toggle control, and nearby-distance badge — and their equivalents on the weekly calendar — to show real Indonesian text instead of the components' hardcoded English `defaultLabels`,
**So that** switching to `/id` doesn't silently ship English microcopy across every page that renders an `EventCard` or `WeeklyCalendarView` (Discovery, Feed, Favorites, Archive, Account, My Calendar) — confirmed live on `/id` as 100% of this label surface today, not a partial gap.

**Acceptance Criteria:**

*   **Given** `home-content.tsx` and its sibling `*-content.tsx` files (`feed-content.tsx`, `favorites-content.tsx`, `archive-content.tsx`, `account-content.tsx`) already call `useTranslations()` for other page text but never build a `cardLabels` object covering `EventCard`'s `tillLabel`/8-state status badge/`favoriteToggle`/`nearbyBadge`, **when** this story ships, **then** each of these files adds a `useTranslations('EventCard')` call and merges its output into the `cardLabels` object literal each already passes to `EventListView`, so `EventCard`'s `defaultLabels` fallback is never reached on a live locale.
*   **And** `CalendarView.tsx` (Discovery's calendar tab), `FeedCalendarView.tsx`, `AccountCalendarView.tsx`, and `my-calendar-content.tsx` each add a `useTranslations('WeeklyCalendarView')` call and merge its output into the `labels` object literal each already passes to `WeeklyCalendarView`, covering `loadingText`, `favoritedBadgeLabel`, `addedToCalendarBadgeLabel`, `favoriteToggleLabel`, `tillLabel`, all 7 named status states (`statusEnded`/`statusHappeningNow`/`statusEndsToday`/`statusInHours`/`statusInDays`/`statusUpcoming`/`tomorrow`), and `nearbyBadge` — the pre-existing `calendarPrevWeekLabel`/`calendarMoreLabel`-style keys these four files already wire from their own page namespace (`DiscoveryPage`/`FeedPage`/`AccountPage`/`MyCalendarPage`) are untouched, since they are already correctly translated.
*   **And** two new shared top-level next-intl namespaces, `EventCard` and `WeeklyCalendarView` (mirroring the existing `EventCategory`/`EventType`/`NearbyFilter`/`FilterHub` shared-namespace precedent rather than the `calendarPrevWeekLabel`-style per-page duplication precedent — a real tradeoff surfaced to and resolved by the user during drafting, see this story's own Dev Notes), are added to both `apps/web/locales/en.json` and `apps/web/locales/id.json`, holding real, natural Indonesian content for every key — not machine-translated-without-review, not placeholder text.
*   **And** `EventCardMediaPrimitives.tsx` gains a new exported, pure, locale-parameterized `formatLocalizedNearbyBadgeDistance(locale: string, distanceKm: number): string` helper (>=2km: 0 fraction digits; <2km: 1 fraction digit, via `Intl.NumberFormat(locale, ...)` per `project-context.md`'s Locale-Sensitive Data Rendering rule for numeric values) — every content/calendar file's `nearbyBadge` closure calls this helper with the page's own `useLocale()` value (the same bare-locale-string pattern `EventDetailWrapper.tsx` already establishes), so `/id` renders comma-decimal distances (e.g. "1,2 km") instead of English's decimal point. The existing English-only `formatNearbyBadgeDistance` (the component's own internal safety-net default when no `labels.nearbyBadge` is supplied at all) is unchanged.
*   **And** `EventCardLabels`/`WeeklyCalendarViewLabels`' `today`/`yesterday` fields are explicitly left untranslated in this pass — their only consumer, `formatRelativeDayOrDate`, has no production call site anywhere in `apps/web`/`packages/ui` (verified by grep; test-only), so translating dead-code label keys is out of scope, matching this epic's own `FIND-053` precedent of not spending effort on unreachable branches.
*   **And** `archive-content.tsx`'s existing `favoriteToggle: ""` placeholder (dead today — Archive never passes `onFavoriteToggle` to `EventListView`'s `getCardProps`, so the aria-label never renders) is replaced with the same `t('favoriteToggle')` every other page now uses, for consistency, with a one-line comment noting it is currently unreachable.
*   **And** no visual, layout, or component-prop change occurs anywhere — every component this story touches (`EventCardStatusBadge`, `EventCardNearbyBadge`, `EventCardDateBox`, `EventCardFavoriteBadge`, `CalendarCard`) is unchanged; only the string values flowing into their already-shipped `labels` props change.

**Depends on:** Stories 1.i1a, 1.i1i, 1.i1j (the shared badge/date-box primitives and the `EventCardLabels`/`WeeklyCalendarViewLabels` prop shapes this story wires real content into), Story 1.i1f (BUG-049's function-shaped `nearbyBadge` label contract).

**Note:** Formed 2026-09-27 via `bmad-create-story` from backlog `BUG-044`, scoped against `event-card-family-consolidated-acs.md` §2.5 (AC-I18N-1). Gate 1/3: no gap — reasoned fresh rather than blindly cited from `epic-1-i1-readiness.md`'s 2026-09-13 sweep, since that sweep's own Gate 3 finding #4 explicitly concluded "no new text strings requiring i18n," which this story's very existence contradicts. Fresh reasoning: no DB/resolver/API surface is touched (pure `packages/ui`/`apps/web` presentational wiring, consistent with the sweep's conclusion for the rest of the epic), and per `story-split-gate.md`'s own Gate 3 definition, "anything beyond adding strings to an existing, already-set-up i18n system" is what triggers a foundational-dependency gap — next-intl (routing, message-file structure, provider wiring) is already fully established project-wide, so this story is squarely the excluded case, not a foundational gap needing its own Epic 0 story. Gate 2: run fresh (Freya persona, subagent) — verdict NO SPLIT: every component rendering these labels was already built and shipped by Stories 1.i1a–1.i1n; this story changes only string content flowing into already-existing `labels` props, with no new component, hook, or non-trivial reusable util (the one new function, `formatLocalizedNearbyBadgeDistance`, is a ~6-line pure locale-aware wrapper around an already-shipped formatting rule, not a new abstraction other components build on). Namespace design (shared `EventCard`/`WeeklyCalendarView` namespaces vs. duplicating into each of the 6 page namespaces, matching the `calendarPrevWeekLabel` precedent) was raised to the user as a real, non-mechanical tradeoff before drafting; the user chose the shared-namespace approach, reasoning that this epic's own consolidation effort (BUG-047/BUG-048/BUG-049) has been about eliminating divergent copies of the same component behavior/text across surfaces, so 6x-duplicating these same strings into every page namespace would directly contradict that effort's point, and that the pre-existing `calendarPrevWeekLabel`-style duplication looks like it predates this consolidation effort rather than being a deliberate pattern worth extending here.

### Story 1.i1p: Remove EventCardMediaSlot's unused internal favorite-badge rendering

**As a** developer,
**I want** `EventCardMediaSlot` to stop owning its own internal favorite-badge rendering (the with-image corner-pill branch and the reserved-blank large-fallback branch), along with the props only those branches use,
**So that** the primitive's contract matches what both production callers actually need — a pure image/fallback slot — instead of carrying a dead, still-tested code path that both callers have unconditionally suppressed since Stories 1.i1e/1.i1m.

**Acceptance Criteria:**

*   **Given** both of `EventCardMediaSlot`'s internal favorite-badge branches (with-image corner pill, reserved-blank large fallback) are gated behind `!hideFavoriteBadge && onFavoriteToggle`, and both real production callers (`EventCard.tsx`, `EventCardCompact.tsx`) already unconditionally suppress them via `hideFavoriteBadge` while composing their own `EventCardFavoriteBadge` externally, **when** this story ships, **then** both branches are deleted — the slot renders only the `<img>` when an image is present, and nothing otherwise, while still mounting its own reserved-footprint root element.
*   **And** `isFavorited`, `favoriteCount`, `onFavoriteToggle`, `labels`, and `hideFavoriteBadge` are removed from `EventCardMediaSlotProps`, with both call sites updated to compile clean and render byte-for-byte identical output — `EventCardFavoriteBadge`'s own prop surface is untouched.
*   **And** every test that mounted the slot's now-removed favorite control (across `EventCardMediaPrimitives.test.tsx`'s AC2/AC3/AC4 blocks, the Story 1.i1e `hideFavoriteBadge` tests, and two Story 1.i1m `collapseOnFallback` sub-tests) is rewritten or removed with no loss of coverage for any invariant that still applies.
*   **And** Stories 1.i1a (AC3/AC4/AC5), 1.i1e (AC4), and 1.i1m (AC4) — whose own full story files describe or name the now-removed capability — are amended with dated, inline annotations, and Architecture Spine AD-15 Rule 4 is reworded to state the "one live favorite control" guarantee is now proven at the consumer level, not the primitive's.
*   **And** Story 1.i1z's ratchet-marked `EventCardMediaSlot fallback - AC3` test block loses only its favorite-badge-dependent sub-assertions (its placeholder-text/reserved-footprint assertions survive unchanged), recorded as a new, dated Change Log entry per that story's own AC5.

**Depends on:** Story 1.i1a (the primitive this story narrows), Story 1.i1e (added the `hideFavoriteBadge` prop this story removes), Story 1.i1m (the other real caller of `hideFavoriteBadge`).

**Note:** Formed 2026-10-06 via `bmad-create-story`, carved out of backlog `IDEA-048`'s 2026-10-05 close-out (that note explicitly flagged this removal as "a separate step," tracked as Step 5 of `planning-artifacts/event-pages-followup-2026-10-05.md`). Backlog row `FIND-076` tracks this item. Gate 1/3: no gap (cited from the swept `epic-1-i1-readiness.md`, plus a fresh lightweight guard — this story's scope is a strict narrowing of what the sweep already covers). Gate 2: run fresh (Freya-persona one-shot analysis) — verdict NO SPLIT, nothing reusable is being introduced, only dead code removed. The amendment scope (which of Stories 1.i1a/1.i1e/1.i1m/1.i1z and Architecture Spine AD-15 needed correcting, and whether to reword AD-15 Rule 4 itself vs. just its citation) was surfaced to the user via `AskUserQuestion` before drafting, per this workflow's Gate 3 requirement; user approved the full amendment scope. Full record in this story's own Dev Notes.

### Story 1.i1z: Ratchet — no card surface sizes or falls back locally

**As a** developer,
**I want** an enforced, CI-wired guarantee that the invariant holds,
**So that** a fifth card surface cannot reintroduce its own image sizing or its own fallback.

**Acceptance Criteria:**

*   **Given** the full codebase,
*   **When** the repo-wide sweep test runs in CI,
*   **Then** it fails if any component under `packages/ui/src/features/events` renders an image slot, thumbnail, favorite icon or date badge with a hardcoded dimension class instead of an `event_card_*` token.
*   **And** it fails if the literal "No image available", or any other placeholder text or icon, appears inside an image-fallback branch anywhere outside the shared primitive.
*   **And** a test asserts every card surface — masonry default, masonry prominent — renders reserved-but-blank on image error with no layout shift. ***Amended 2026-09-21 (Story 1.i1m):*** *narrowed from "every card surface including the calendar compact row" to masonry only. The 2026-09-14 user-directed reversal (DESIGN.md `event_card_compact_thumbnail_fallback`, "no area for image at all") supersedes this AC for the calendar-compact row, which now omits its media element from the DOM entirely on image absence/error instead of rendering reserved-but-blank — the opposite of what this AC originally asserted for that surface. The two ratchet tests this AC cited in `WeeklyCalendarView.test.tsx` were replaced with inverted ratchets protecting the row's own (opposite) behavior, rather than deleted. Masonry's own reserved-but-blank guarantee, and this AC's force for masonry, are unchanged.*

**Depends on:** Stories 1.i1a, 1.i1b, 1.i1c, 1.i1d, 1.i1e.

**Note:** Formed 2026-09-11 via `bmad-form-epics` from BUG-023, FIND-023, IDEA-016, IDEA-017. **Proposed as a feature epic ("Epic 9") and reclassified to the improvement axis at the human checkpoint** — the members are not one journey (masonry shipping without the calendar thumbnail leaves the surfaces *inconsistent*, not the outcome incomplete), and a feature epic carries no mandatory ratchet, which is what "consistently across every surface" most needs. Reasoning in `planning-artifacts/epic-formation/checkpoint-2026-09-11.md` §2.

---

### Epic 2: User Personalization

Users can personalize their experience by saving favorite events and locations.
**FRs covered:** FR5, FR6, FR7, FR8, FR9, FR10, FR15, FR16, FR17

### Story 2.1a: Build the favorites and calendar-additions backend GraphQL API layer

**As a** developer,
**I want** `favorites` and `calendar_additions` tables plus mutation/query resolvers that let a client toggle and read per-user favorite/calendar state on events,
**So that** Stories 2.1, 2.2, 2.6, and 2.7 have a real backend write/read path instead of each quietly inventing its own storage or bypassing the API.

**Acceptance Criteria:**

*   **Given** Story 0.17's auth context, Story 1.1's `events`/`schedules` tables, and Story 1.3a's events resolver exist,
*   **When** the migration script runs,
*   **Then** a `favorites` table (`user_id` FK, `event_id` FK, `created_at`, unique on `user_id`+`event_id`) and a `calendar_additions` table (`user_id` FK, `event_id` FK, `schedule_id` FK nullable, `created_at`, unique on `user_id`+`event_id`) are created.
*   **And** a `toggleFavorite(eventId)` mutation and a `toggleCalendarAddition(eventId, scheduleId)` mutation are exposed, both scoped to `context.user` via `requireAuth` (Story 0.17) — never trusting a client-supplied user ID.
*   **And** the events resolver (Story 1.3a) is extended to accept `isFavorited`/`isAddedToCalendar` `equals` conditions per AD-2, and to return them as per-user computed booleans, joined against the caller's `favorites`/`calendar_additions` rows using `buildOptimizedDrizzleSelect` (Story 0.8).
*   **And** no package outside `apps/backend` writes to these tables directly — `apps/web` only mutates favorite/calendar state through these two mutations.

**Note:** This story exists because of Gate 1 (`story-split-gate.md`), surfaced by the Epic 2 readiness sweep (`bmad-epic-readiness-check`) — Story 1.3a is query-only with no mutations, and no story anywhere creates the favorites/calendar-additions data AD-2 assumes already exists. Classified as a shared data-ownership gap (consumed by Stories 2.1, 2.2, 2.6, and 2.7, all within Epic 2), positioned immediately before Story 2.1, the first consumer — mirroring the Story 1.3/1.3a split.

**Depends on:** Story 0.8, Story 0.17, Story 1.1, Story 1.3a.

### Story 2.1: Favorite an event

**As a** user,
**I want** to be able to favorite an event,
**So that** I can easily find it later.

**Acceptance Criteria:**

*   **Given** I am viewing the details of an event,
*   **When** I click the "Favorite" button,
*   **Then** the event is marked as a favorite.
*   **And** the "Favorite" button changes to an "Unfavorite" button.
*   **And** when I click the "Unfavorite" button, the event is no longer marked as a favorite.

### Story 2.1b: Build the ICS route handler and generator utility

**As a** developer,
**I want** a Next.js Route Handler and a shared ICS generation utility,
**So that** the "Add to Calendar" MVP feature (FR11, FR12) has a backing API surface to generate and deliver standard `.ics` files using event and schedule data, rather than the frontend assembling it ad hoc.

**Acceptance Criteria:**

*   **Given** a client needs to export an event or specific schedules to an external calendar,
*   **When** a request is made to the new ICS Route Handler,
*   **Then** it dynamically builds an `.ics` string using a reusable generation utility (e.g., parsing `EventInfo` and `Schedule` into the standard format).
*   **And** the endpoint returns the data with the `text/calendar` content type so the browser/OS natively handles the file download or calendar opening.
*   **And** the generation utility is built as a portable function decoupled from the HTTP layer, allowing future backend paths (like Epic 3 reminders) to reuse it if needed.

**Note:** This story exists because of Gate 1 / Gate 3 (`story-split-gate.md`), surfaced by the Epic 2 readiness sweep re-run. FR11 and FR12 require one-way calendar integration, but no API surface or utility existed to safely assemble and deliver `.ics` files. Classified as a single-story-family architecture split, positioned before Epic 2's calendar features.

**Depends on:** Story 1.3a.

### Story 2.2: View favorited events

**As a** user,
**I want** to have a dedicated page that shows all my favorited events,
**So that** I can easily keep track of them.

**Acceptance Criteria:**

*   **Given** I am logged in,
*   **When** I navigate to the "Favorites" page,
*   **Then** I see a list of all the events I have favorited.
*   **And** I can unfavorite an event directly from this page.

### Story 2.3a: Build the saved-locations backend GraphQL API layer

**As a** developer,
**I want** GraphQL mutations and a query to create, update, delete, and list a user's saved locations,
**So that** Stories 2.3, 2.4, and 2.5 read and write saved locations through the backend API instead of the frontend calling the database directly.

**Acceptance Criteria:**

*   **Given** Story 0.17's auth context and Story 1.1's `user_locations` table exist,
*   **When** a client sends `createUserLocation(name, address, lat, lng)`, `updateUserLocation(id, ...)`, or `deleteUserLocation(id)` mutations,
*   **Then** the corresponding row is created/updated/deleted scoped to `context.user`'s ID, never trusting a client-supplied user ID.
*   **And** a `myLocations` query returns only the authenticated caller's saved locations.
*   **And** any address-to-coordinate resolution needed to populate `lat`/`lng` is performed backend-side, exclusively through the Geolocation adapter (Story 0.16) — never a direct Geoapify API call from `apps/web`.
*   **And** no package outside `apps/backend` imports the database/domain layer directly for locations data.

**Note:** This story exists because of Gate 1 (`story-split-gate.md`) — Story 1.1 already created the `user_locations` table, but no story exposes it via GraphQL. Classified as a single-story-family architecture split (needed by Stories 2.3, 2.4, and 2.5), positioned immediately before Story 2.3, mirroring the Story 1.3/1.3a split.

**Depends on:** Story 0.16, Story 0.17, Story 1.1.

### Story 2.3b: Extend the Geolocation adapter and saved-locations API with address autocomplete support

**As a** developer,
**I want** the Geolocation adapter and the saved-locations GraphQL API extended with an address-autocomplete/predictions capability and a place-ID-based location input mode,
**So that** Story 2.3's "My Locations" add/edit form can offer a live typeahead search-and-select experience instead of a single blind geocode call on a raw address string.

**Acceptance Criteria:**

*   **Given** Story 0.16's Geolocation adapter exists but exposes no predictions/autocomplete capability,
*   **When** a client needs address suggestions for partial input,
*   **Then** a new adapter method (e.g. `getAddressPredictions(input: string): Promise<AddressPrediction[]>`) wraps Geoapify's Geocoding Autocomplete endpoint (`https://api.geoapify.com/v1/geocode/autocomplete`), returning candidate `{ placeId, description }` pairs, exclusively through this adapter — never a direct Geoapify call from `apps/web`.
*   **And** a new `addressAutocomplete(input: String!): [AddressSuggestion!]!` GraphQL query, `requireAuth`-scoped (this fronts a billed external API, unlike the public `events` query), exposes this capability to the frontend.
*   **And** `CreateUserLocationInput`/`UpdateUserLocationInput` (Story 2.3a) gain an optional `placeId: String` field as a third, mutually-exclusive input mode alongside the existing `address`/`latitude`+`longitude` modes, wired to the Geolocation adapter's already-built but previously-unused `PLACE_ID` `GeolocationQuery` variant (`getPlaceDetails`) — so selecting an autocomplete suggestion resolves to full `LocationDetails` via one Place Details call, not a redundant re-geocode of the suggestion's description text.
*   **And** the query is subject to the same GraphQL depth/complexity limits (Story 0.8) as the rest of the schema, given it fronts a paid, quota-limited external API.

**Note:** This story exists because of Gate 1 (`story-split-gate.md`) — Story 2.3's own creation surfaced a genuine, user-directed decision to build live address-autocomplete/typeahead (rather than a plain single-geocode text field), which needs backend capability neither Story 0.16's adapter nor Story 2.3a's mutations expose (no predictions/autocomplete method, no `placeId` input mode wired to GraphQL). Classified as a single-story architecture split (needed only by Story 2.3 today), positioned immediately after Story 2.3a and before Story 2.3, mirroring the Story 1.3/1.3a/1.3b split.

**Depends on:** Story 0.16, Story 2.3a.

### Story 2.3: Manage saved locations

**As a** user,
**I want** to be able to save and manage a list of named locations,
**So that** I can easily find events near them.

**Acceptance Criteria:**

*   **Given** I am on the "My Locations" page,
*   **When** I add a new location by providing a name and address,
*   **Then** the location is saved to my list of locations.
*   **And** I can see a list of my saved locations.
*   **And** I can delete a location from the list.

### Story 2.4: Set location by current location or map

**As a** user,
**I want** to be able to set a location by using my current location or by picking a point on a map,
**So that** I can easily save locations without having to type in an address.

**Acceptance Criteria:**

*   **Given** I am on the "My Locations" page and adding a new location,
*   **When** I click the "Use my current location" button,
*   **Then** the location fields are pre-filled with my current location.
*   **And when** I click the "Pick on map" button,
*   **Then** a map is displayed, allowing me to select a location by clicking on it.

### Story 2.4a: Set up frontend map integration and reusable Map component

**As a** developer,
**I want** a reusable frontend map component integrated with a tile provider (e.g., MapLibre GL JS with Geoapify tiles) and a restricted frontend API key,
**So that** Story 2.4 has the infrastructure needed to render a map for location picking without directly calling unmanaged external services or exposing the backend API key.

**Acceptance Criteria:**

*   **Given** a feature needs to display an interactive map (e.g., location picking in Story 2.4),
*   **When** the Map component renders,
*   **Then** it successfully loads map tiles using a secure, restricted frontend API key specific to the tile provider (e.g., Geoapify Maps).
*   **And** it supports displaying a marker and emitting the selected coordinates back to its parent form.
*   **And** it is encapsulated in `packages/ui` so the raw mapping library is not leaked into feature pages.
*   **And** this client-side key is stored in `.env` and restricted by HTTP referrer in the provider's dashboard, completely separate from Story 0.16's backend geocoding key.

**Note:** This story exists because of Gate 1 (`story-split-gate.md`), surfaced by the Epic 2 readiness sweep re-run. Story 2.4 requires picking a location on a map, but the Geolocation adapter (Story 0.16) is strictly backend-only. A frontend map tile integration and component must be explicitly set up. Classified as a single-story UI/architecture split, positioned immediately before Story 2.5a.

**Depends on:** Story 0.3.

### Story 2.4b: Extend the Geolocation adapter with a reverse-geocode preview query

**As a** developer,
**I want** a new `previewLocation(latitude: Float!, longitude: Float!): LocationDetails!` GraphQL query that wraps Story 0.16's existing `resolveLocation` in its `{ kind: 'COORDINATES', coordinates }` mode without persisting anything,
**So that** Story 2.4's "Use my current location" and "Pick on map" flows can show the user the actual resolved, human-readable address before they commit to saving it, instead of only raw coordinates.

**Acceptance Criteria:**

*   **Given** Story 0.16's Geolocation adapter's `resolveLocation` already supports reverse-geocoding via a `{ kind: 'COORDINATES', coordinates }` query,
*   **When** a client sends `previewLocation(latitude, longitude)`,
*   **Then** the resolver calls `resolveLocation` with that mode and returns the resulting `LocationDetails` (`formattedAddress`, `placeName`, `coordinates`, `provider`) — a pure read, no database write.
*   **And** the query is `requireAuth`-scoped (Story 0.17), matching `addressAutocomplete`'s (Story 2.3b) treatment as a billed, quota-limited external-API-backed read, not a public query.
*   **And** the query is subject to the same GraphQL depth/complexity limits (Story 0.8) as the rest of the schema.
*   **And** repeated calls with the same coordinates reuse Story 0.16's existing Postgres-backed geolocation cache — no duplicate provider calls for the same coordinate pair within the cache's lifetime.

**Note:** This story exists because of Gate 1 (`story-split-gate.md`), surfaced during Story 2.4's creation (2026-08-04). Story 2.4a's own Out-of-Scope note assigns "reverse-geocoding a clicked point into a human-readable address" to Story 2.4, but no existing GraphQL query exposes reverse-geocoding as a standalone read — only as a side effect of the `createUserLocation`/`updateUserLocation` mutations (Story 2.3a), which persist a row. Story 2.4 needs to preview the resolved address before the user commits to Save, presented to and confirmed by the user as the preferred option over a coordinates-only preview (2026-08-04). Classified as a single-story architecture split (needed only by Story 2.4 today), positioned immediately after Story 2.4a and before Story 2.5a.

**Depends on:** Story 0.16, Story 0.17.

### Story 2.5a: Extend the events GraphQL API with geo-distance query support

**As a** developer,
**I want** a new radius/distance condition type in the Unified Query DSL and matching resolver logic in the events API,
**So that** Story 2.5 can filter events by proximity to a saved location without inventing a parallel, non-conforming query mechanism.

**Acceptance Criteria:**

*   **Given** Story 2.3a's saved locations and Story 1.3a's events resolver exist,
*   **When** a client sends a Unified Query DSL request (AD-1) containing a new `withinRadius` condition referencing a `locationPreferenceId` and a `radiusKm` value,
*   **Then** the backend resolves it by computing distance from that saved location's coordinates against each event's coordinates (e.g. `ST_DWithin`/haversine) and returns only events within the specified radius.
*   **And** the same `withinRadius` operator also accepts an ad-hoc `{ latitude, longitude, radiusKm }` value shape (no `locationPreferenceId`, no ownership check) for filtering directly against supplied coordinates, needed by Story 2.5's "no saved location -> use current browser location" fallback.
*   **And** the formal field/operator list maintained in the API docs (AD-1) is updated to document the `withinRadius` operator and both its value shapes.
*   **And** any indexing needed to keep radius filtering performant (e.g. a spatial index on event coordinates) is added, extending project-context.md's Database Indexing rule (currently silent on geo lookups).

**Note:** This story exists because of Gate 1 (`story-split-gate.md`) — AD-1's DSL as specified has no geo-distance operator, and Story 2.5 cannot be built against it as-is. Classified as a single-story architecture split (needed only by Story 2.5), positioned immediately before it. **Amended 2026-08-06** while drafting Story 2.5: added the ad-hoc-coordinate value shape (AC1a in the story file) since 2.5a had not yet started implementation — the user chose to broaden this story's contract in place rather than split a new prerequisite story or work around it client-side.

**Depends on:** Story 1.3a, Story 2.3a.

### Story 2.5: Find nearby events

**As a** user,
**I want** to be able to find events near my saved locations,
**So that** I can easily discover events happening close to me.

**Acceptance Criteria:**

*   **Given** I have at least one saved location,
*   **When** I am viewing the event list,
*   **Then** I can select one of my saved locations to see nearby events.
*   **And** I can specify a radius (e.g., 1km, 5km, 10km) to define "nearby".
*   **And** the list of events is filtered to show only events within the specified radius of the selected location.

### Story 2.6b: Wire the Add-to-Calendar trigger — schedule-selection dialog, internal bookmark, and native export

**As a** user,
**I want** to tap "Add to Calendar" on an event's detail page, pick which of its schedules to add, and have those schedules bookmarked in the app and downloaded to my phone's calendar,
**So that** they show up on my "My Calendar" page (Story 2.6) and in my native calendar app, per `01.2-event-detail.md`'s "Adding to Calendar" scenario and FR11/FR12's one-way app-to-calendar integration.

**Acceptance Criteria:**

*   **Given** I am viewing an event's detail page with one or more schedules,
*   **When** I tap the existing "Add to Calendar" control,
*   **Then** a dialog opens listing each of the event's schedules as an independently checkable row, pre-checked for any schedule already added.
*   **And** tapping "Confirm" calls `toggleCalendarAddition` (Story 2.1a) once per schedule whose checked-state actually changed, and triggers Story 2.1b's ICS download for any schedule newly checked in this action.
*   **And** a success announcement confirms the action, and the "Add to Calendar" icon reflects an "added" state whenever at least one schedule is currently added.
*   **And** if I am not logged in, tapping "Add to Calendar" redirects me to `/login` instead of opening the dialog.

**Note:** This story exists because of a Gate 2/escape-hatch finding surfaced while creating Story 2.6 (2026-08-06). Story 2.1's Out-of-Scope note, Story 2.1b's Out-of-Scope note, and `epic-2-readiness.md`'s "Anticipated Gate 2 note" all independently flagged that no story builds the actual "Add to Calendar" trigger UI — without it, Story 2.6's My Calendar page would have no non-favorited data to ever display. Classified as a single-story UI/architecture split, lettered `2.6b` (directly off Story 2.6, since `2.6a` is already used by the user-settings story) and positioned immediately before Story 2.6. The user confirmed via `AskUserQuestion` that this should be a separate prerequisite story, and that "Add to Calendar" should implement the full per-schedule dialog from `01.2-event-detail.md` — firing both the internal bookmark mutation (Story 2.1a) and the native ICS export (Story 2.1b) — rather than a simpler single-icon-instant-toggle mirroring the Favorite heart.

**Depends on:** Story 1.6a, Story 2.1a, Story 2.1b.

### Story 2.6: View and manage events on a calendar

**As a** user,
**I want** to see my "favorited" and "added to calendar" events on a dedicated calendar page,
**So that** I can visualize my upcoming event schedule.

**Acceptance Criteria:**

*   **Given** I am on the "My Calendar" page,
*   **When** the page loads,
*   **Then** I see a calendar view with all my "favorited" and "added to calendar" events.
*   **And** "favorited" and "added to calendar" events have a distinct visual treatment.
*   **And** I can toggle the visibility of "favorited" and "added to calendar" events on the calendar.

### Story 2.6a: Create user-settings table and settings query/mutation resolvers

**As a** developer,
**I want** a `user_settings` table (holding at least `hidePastEventsAfterDays` and `pushNotificationsEnabled`, keyed to `users`) with a `mySettings` query and `updateUserSettings` mutation,
**So that** every feature needing a per-user preference — past-event auto-hide (Epic 2), notification toggle (Epic 2), and notification-gated delivery (Epic 3) — reads and writes through one consistent, owned settings store instead of each feature inventing its own.

**Acceptance Criteria:**

*   **Given** Story 1.1's `users` table and Story 0.17's auth context exist,
*   **When** the migration script runs,
*   **Then** a `user_settings` table is created with (at minimum) `user_id` FK (unique), `hide_past_events_after_days` (int, sensible default), and `push_notifications_enabled` (boolean, default per NFR/PRD), plus standard timestamps.
*   **And** an `updateUserSettings(...)` mutation and a `mySettings` query are exposed, scoped to `context.user` via `requireAuth` (Story 0.17) — never trusting a client-supplied user ID.
*   **And** Story 2.7's past-event hiding logic and Story 2.9's notification toggle both read/write through this single table rather than each defining its own storage.
*   **And** Epic 3's Story 3.8 reads `pushNotificationsEnabled` from this same table/query rather than a separate notification-preferences store, per the cross-epic dependency identified in this readiness sweep.

**Note:** This story exists because of Gate 3 (`story-split-gate.md`), surfaced by the Epic 2 readiness sweep (`bmad-epic-readiness-check`) — no story anywhere creates user-settings storage, and it is needed by both Epic 2 (Stories 2.7, 2.9) and Epic 3 (Story 3.8), making it a cross-epic shared-data-ownership gap rather than an Epic-2-only concern. Positioned immediately before Story 2.7, the first Epic 2 consumer, following the Story 1.1/3.3a precedent of scoping originating tables to the epic that first needs them rather than to Epic 0.

**Depends on:** Story 0.17, Story 1.1.

### Story 2.7: Automatically hide past events

**As a** user,
**I want** past events to be automatically hidden after a configurable number of days, everywhere I browse or manage events,
**So that** the main event feed and my personal lists stay clean and relevant.

**Acceptance Criteria:**

*   **Given** an event's schedules have all ended more than `N` days ago (no schedule's end date — or start date, if it has no end date — falls on/after `now - N days`),
*   **When** any event query resolves (Discovery/Feed, Favorites, My Calendar, search/filter results),
*   **Then** the event is excluded by default from the results, via a resolver-level default visibility condition AND'd with the caller's query (reusing Story 1.3h's `scheduleDateRange`/`overlaps` EXISTS mechanism against ALL of the event's schedules, not just the main one) — never a client-side/post-fetch filter.
*   **And** for authenticated users, `N` is read from `mySettings.hidePastEventsAfterDays` (Story 2.6a, default 7); for unauthenticated callers, `N` defaults to the same value (7), since no per-user setting exists.
*   **And** the default visibility condition is structured as an extensible, ordered list of rule-conditions — this story contributes the first entry (the past-event rule) — so that future rules (moderator soft-delete, personal report-hide) can each be added as one more list entry later without restructuring the resolver.
*   **And** past events remain reachable only via the dedicated future "Archive" page (Story 4.8, out of scope here) — this story introduces no bypass/opt-out of the default filter.

**Note:** AC broadened 2026-08-06 during `bmad-create-story`, confirmed with the user via `AskUserQuestion`. The original AC (pre-2026-08-06) scoped hiding to "Favorites"/"My Calendar" only, matching PRD §3.4.2's original personal-lists-only wording. The user redirected scope to a global default (every event view, not just personal lists) with a new dedicated Archive page (Story 4.8) as the escape hatch, and requested the hiding rule be built as a reusable, extensible mechanism so Epic 4's soft-delete/personal-hide rules (Stories 4.3a/4.4a) can plug into the same seam later instead of each inventing separate filtering. Two further implementation tradeoffs were confirmed with the user: (1) the SQL condition reuses Story 1.3h's `overlaps` operator, extended to accept an open-ended `to: null` bound, rather than a new dedicated operator; (2) the default-conditions composition is built as an explicit extensible list now, not a single hardcoded condition.

**Depends on:** Story 2.6a, Story 1.3a, Story 1.3h.

### Story 2.8: User Menu

**As a** logged-in user,
**I want** to have a user menu,
**So that** I can easily navigate to my personalized/account sections of the application without leaving the page I'm on.

**Acceptance Criteria:**

*   **Given** I am not logged in,
*   **When** I look at the Profile slot in the global nav (Story 0.7),
*   **Then** it renders as a "Log In" trigger (icon `LogIn`) that navigates to `/login` (Story 1.7) when activated — not a menu.
*   **Given** I am logged in,
*   **When** I click/tap my avatar in the Profile slot,
*   **Then** a menu opens **anchored to the nav item** — a dropdown at desktop/tablet rail widths (≥768px), a bottom sheet at mobile widths (<768px) — not a full-page navigation and not a blocking modal.
*   **And** the menu is a *disclosure of navigation links*, not an application command menu: the trigger is `aria-haspopup="true"`/`aria-expanded`; contents are a plain list of links (no `role="menu"`/`"menuitem"`); it does **not** trap focus (Tab past the last item closes it and moves on); `Escape`/outside-click close it and return focus to the trigger; activating a link instead moves focus to the destination page per normal route-change behavior. The bottom sheet has an explicit always-reachable Close control, not just outside-tap/Escape.
*   **And** the menu contains, top to bottom: a non-interactive avatar+display-name header; **Profile** (`/settings`); **Locations** (`/settings/locations`); **Subscribed Accounts** (`/settings/subscriptions`); **API Keys** (`/settings/api-keys`); **Notifications** (`/settings/notifications`); **Reports** (`/reports`); a divider; **Moderator Items** (`/moderator/items`), rendered (with its own leading and trailing divider) only when `role === MODERATOR` — otherwise fully absent, not disabled; **Log Out**.
*   **And** the menu is built as a typed, declarative **registry** (mirroring Story 0.7's primary nav-registry pattern), not a hardcoded list — Locations/Subscribed Accounts/API Keys/Notifications are registered by Stories 2.3/3.2/3.9/2.9 respectively, Reports/Moderator Items by Stories 4.6/4.7, so this story does not itself need those destination pages to exist yet — it only needs to define the registry shape and seed it with Profile and Log Out (the two entries this story does own).
*   **And** "Log Out" calls `useAuthSession().signOut()` (Story 1.7's `apps/web/src/components/providers/auth-session-provider.tsx`) and returns the user to the unauthenticated state (Profile slot reverts to the "Log In" trigger); focus returns to the trigger element (deliberate exception to the "focus follows destination" rule above, since the same DOM node persists, now relabeled).
*   **And** the Moderator Items link's visibility check (`role === MODERATOR`) reads from the generated `useMeQuery` (Story 1.7/0.8's GraphQL codegen — `Query.me` already resolves `role`), not from `useAuthSession()`'s context value, which exposes only `session`/`user`/`isLoading`/`signOut` today and has no `role` field.

**Note:** Original AC (pre-2026-08-05) listed "My Favorites", "My Calendar", "My Locations", "Settings" as the menu's links. "My Favorites"/"My Calendar" are removed here as redundant — both became first-class items in the primary 5-item nav via Story 0.7's UX formalization, so keeping them in this menu too would be duplicate navigation to the same destinations. "My Locations"/"Settings" are expanded into the full settings-registry set. This AC was formalized via a UX spec pass + accessibility review (`design-artifacts/UX-festgrid-run-1/EXPERIENCE.md` § Profile item — authentication states, `review-accessibility-profile-menu.md`) run while revising Story 0.7 — moved here on discovering this story already owns the feature (was initially, incorrectly, drafted as if Epic 0/0.7 owned it).

**Depends on:** Story 0.7 (Profile trigger slot in the global nav), Story 1.7 (`/login` route).

### Story 2.9: Manage Push Notification Settings

**As a** user,
**I want** to be able to enable or disable push notifications for new events,
**So that** I have control over the notifications I receive.

**Acceptance Criteria:**

*   **Given** I am on the "Settings" page,
*   **When** I navigate to the "Notifications" section,
*   **Then** I see a toggle to enable or disable push notifications for new events.
*   **And** my choice is saved and respected by the system.

### Story 2.10: Service Worker Lifecycle Updates and Database Self-Healing

**As a** developer,
**I want** the push notification service worker and storage layers to automatically update and self-heal from database conflicts, and proactively report failures to me via email and analytics,
**So that** the notification system remains functional and monitored without manual intervention.

**Acceptance Criteria:**

*   **Given** a new version of `firebase-messaging-sw.js` is deployed,
*   **When** the app registers it,
*   **Then** `skipWaiting` and `clients.claim` are triggered so the new SW takes active control immediately.
*   **Given** any background IndexedDB `VersionError` occurs during FCM registration/token request,
*   **When** caught,
*   **Then** the application programmatically deletes `firebase-messaging-database` to self-heal, triggers a retry, and captures a `push_notifications_sw_error` analytics event in PostHog.
*   **Given** the service worker registers successfully,
*   **When** a registration object is returned,
*   **Then** `.update()` is invoked programmatically to fetch any updated scripts.
*   **Given** a critical client-side Service Worker or IndexedDB error is caught,
*   **When** the self-healing occurs,
*   **Then** the application dispatches the backend `reportSystemError` GraphQL mutation (Story 0.23), which sends an alert email to the configured developer/administrator address via the Outbound Email Adapter (Story 0.15).

**Note:** Backfilled into epics.md on 2026-08-07 via `bmad-create-story` — this story's file and its `ready-for-dev` sprint-status entry already existed, but no corresponding epics.md section did, discovered while running `bmad-create-story 2-10`. Original AC4 ("dispatches a backend `reportSystemError` mutation... using the backend's Outbound Email Adapter (Story 0.15)") is revised here to point at Story 0.23 instead of Story 0.15 directly, reflecting that Gate 1/Gate 3 findings during this same run split the generic `reportSystemError` mutation and its email template into its own foundation story rather than having 2.10 build it ad hoc.

**Depends on:** Story 0.12 (FCM foundation), Story 0.23 (system error reporting foundation).

### Epic 3: Social Media Event Integration

Users can subscribe to social media accounts to import events into their feed.
**FRs covered:** FR18, FR19, FR20, FR21, FR22, FR23, FR24, FR25, FR26, FR27, FR28, FR29, FR30, FR31, FR32, FR33, FR34, FR35, FR36, FR37, FR66, FR112, FR113, FR114, FR115

### Story 3.1a: Create social media account profiles table

**As a** developer,
**I want** a `social_media_account_profiles` table (matching the PRD's `SocialMediaAccountProfile` interface, PRD §4.5) that is shared across every subscriber of an account, with `subscriptions` narrowed to a pure per-user join (`id`, `userId`, `accountId` FK, `createdAt`, `deletedAt` — PRD §4.9) instead of duplicating platform/displayName/username/profileImageUrl/description/lastPostDate on every subscriber's row,
**So that** account-level data — starting with `defaultLocation` (FR66/FR67, Story 3.3/3.3b) — has exactly one row per account instead of being ambiguously duplicated per subscriber.

**Acceptance Criteria:**

*   **Given** Story 1.1's tables exist, **when** the migration script runs, **then** a `social_media_account_profiles` table is created with `id` (uuid pk), `account_id` (text, not null — the platform-native identifier, PRD §4.5's `accountId`, e.g. a Twitter User ID or Instagram account ID, unique per `platform`), `platform`, `username`, `displayName`, `profileImageUrl`, `description`, `lastPostDate`, and `defaultLocation` (jsonb, nullable, PRD §4.5) — the fields currently duplicated on `subscriptions` — plus standard timestamps.
*   **And** the `subscriptions` table is migrated to drop `accountId` (text), `platform`, `displayName`, `username`, `profileImageUrl`, `description`, `lastPostDate`, replacing them with a single `accountId` (uuid, FK to `social_media_account_profiles.id`, not null); `subscriptions` becomes the pure per-user join row described by the amended PRD §4.9. No production user data exists yet (Story 1.2's fixtures are dev/test-only per Story 1.2a's precedent), so this is a destructive schema change, not a backfill migration.
*   **And** `subscriptions.deletedAt` (timestamp, nullable) is added per AD-8 (Soft-Delete Convention) — the first consumer is Story 3.2's `removeSubscription` mutation.
*   **And** subscribing to an account that has no existing `social_media_account_profiles` row (matched by `platform` + `account_id`) creates one; subscribing to an already-profiled account only creates a new `subscriptions` join row — this lookup-or-create logic is exposed for Story 3.1/3.2's mutation to call, not reimplemented per-story.
*   **And** `packages/shared-types`'s `Subscription` and new `SocialMediaAccountProfile` interfaces are added/updated to match (PRD §4.5, §4.9).
*   **And** the `posts` table (Story 1.2a, Epic 1 — already exists by the time this story runs) is migrated: add `account_id` (uuid, FK to `social_media_account_profiles.id`), backfill it from each post's `subscription_id` via `subscriptions.accountId`, then drop `subscription_id` and make `account_id` not null, with an index on `account_id` replacing the old `subscription_id` index. Story 1.2a itself is intentionally left creating `posts.subscription_id` — Epic 1 must stay buildable without this story existing yet, the same reasoning that pulled `posts`'s creation into Epic 1 ahead of Epic 3 in the first place; this story evolves the column once it runs, rather than 1.2a depending forward on it.
*   **And** a new, unauthenticated `socialMediaAccountProfileByAccountId(platform, accountId)` query is exposed, returning the profile (including its internal `id`) — this is the lookup Story 3.11's public account page uses to resolve a URL's `platform`/`accountId` to the profile row, and it is deliberately not behind `requireAuth` (Story 0.17), since the account page itself is public.
*   **And** the lookup-or-create logic's check for an existing subscription join row (to decide "already subscribed" vs. "create new") excludes soft-deleted rows via `activeOnly(table)` (Story 0.22), not a hand-written `isNull(...)` clause.

**Note:** Classified as a shared data-ownership gap by the Epic 3 readiness re-sweep (`bmad-epic-readiness-check`, re-run 2026-08-01 following FR66/FR67 and Story 3.3b) — Gate 3 found `SocialMediaAccountProfile` (PRD §4.5, amended by the 2026-08-01 `defaultLocation` PRD change) has no owning story anywhere, while Story 1.1's `subscriptions` table (done) still duplicates account-profile fields per-subscriber, the exact ambiguity the `defaultLocation` amendment says it's moving away from. Needed by Epic 3 (Stories 3.1-3.3b) and read by Epic 4 (Story 4.7's `DefaultLocationChangeRequest.accountId`) — clears Gate 3's cross-epic reuse bar. Following the precedent of Story 1.1 scoping core tables to their originating epic, this is placed here, before Story 3.1, rather than in Epic 0. The `posts.account_id` migration AC above was added specifically to avoid making Epic 1's already-`ready-for-dev` Story 1.2a depend forward on this Epic 3 story — see that AC's own note.

**Amendment (2026-08-02, added via bmad-correct-course):** Added the `account_id` column, its uniqueness per `platform`, and the `socialMediaAccountProfileByAccountId` query. The PRD's `SocialMediaAccountProfile.accountId` (§4.5) — the platform-native identifier — was documented from the start but never actually persisted by this story's original AC, and the lookup-or-create match key incorrectly used `username` (which can be renamed) instead. Surfaced while adding new Story 3.11 (public per-account event page, FR68), which needs a stable, public-facing identifier to resolve URLs like `/{platformSlug}/{accountId}` to a profile row — `username` doesn't satisfy that, and the internal `id` (uuid) is deliberately kept out of URLs.

**Depends on:** Story 1.1, Story 1.2a (for the `posts` table this story migrates), Story 0.22.

### Story 3.1: Onboarding wizard for API key and subscriptions

**As a** new user,
**I want** to be guided through a wizard to add my Gemini API key and subscribe to my first social media account,
**So that** I can get started with the application easily.

**Acceptance Criteria:**

*   **Given** I am a new user,
*   **When** I first try to access a feature that requires an API key (e.g., "Manage Subscriptions"),
*   **Then** I am redirected to a wizard.
*   **And** the first step of the wizard prompts me to add my Gemini API key.
*   **And** the second step prompts me to subscribe to my first social media account.
*   **And** after completing the wizard, I am redirected back to the page I was trying to access.
*   **And** submitting the Gemini API key persists it by calling the same `createApiKey` mutation Story 3.1b builds and owns (Story 0.8 scaffold, Story 0.17 authenticated context) that encrypts the key using the KMS key (Story 0.14, via Story 0.13's `kms.ts`) before storage — never stored in plaintext and never encrypted client-side. **This wizard step does not reimplement key creation** — see Story 3.1b's Amendment note.
*   **And** subscribing to the first social media account persists the subscription by calling a `subscribeToAccount(input: SubscribeToAccountInput!): SubscribeToAccountResult!` mutation — **built and owned by this story** (Story 0.8 scaffold, Story 0.17 authenticated context) — that wraps Story 3.1a's `subscribeToAccount()` lib function; not a direct database write from `apps/web`. This is the canonical subscribe mutation Story 3.2's own "Subscribe" action reuses (see Story 3.2's Forward note) rather than each independently inventing one.
*   **And** the wizard is built on Story 0.24's generic `/wizard/[wizardKey]/[stepSlug]` primitive, registered as the `onboarding` wizard entry with steps `api-key` and `subscribe`; the triggering feature (e.g. the "Manage Subscriptions" entry point) captures the page the user was trying to reach as the `redirect` search param and links directly to the `api-key` step, or straight to the `subscribe` step if the user already has at least one active API key (skipping an already-satisfied prerequisite).
*   **And** the subscribe step is a simple manual-entry form (a small, hardcoded MVP platform selector — not blocked on Story 3.3c's future platform-slug registry — plus a text input for the account URL/handle used to derive `accountId`/`username`, with `displayName` defaulting to the handle); no live scrape-based account validation is performed at submit time in this story (Story 3.4's scraper is unbuilt/placeholder — see its Forward note) — accepted as an explicit gap, not silently dropped.

**Depends on:** Story 3.1a, Story 3.1b, Story 0.24.

**Amendment (2026-08-07, added via `bmad-create-story` while creating Story 3.1b):** Story 3.1b (originally scoped as view+revoke only) had its scope expanded, at user's request during its own story creation, to also own key *creation* — since the UX scenario doc (`design-artifacts/C-UX-Scenarios/04-alex-manages-keys/04.1-manage-api-keys.md`) shows an "Add New Key" row on the same `/settings/api-keys` page. Story 3.1b is now the sole owner of the `createApiKey` mutation; this wizard step must call that exact mutation rather than building its own. `Depends on` updated accordingly (previously only Story 3.1a).

**Amendment (2026-08-07, added via `bmad-create-story` during this story's own creation):** Three further decisions confirmed with the user via `AskUserQuestion`: (1) the generic `/wizard` mechanism implied by `design-artifacts/UX-wizard-page-run-1` and by `design-artifacts/C-UX-Scenarios/03-alex-discovers-his-feed/03.1.1-entry-points.md`/`03.2-the-api-key-gate.md` (which describe a 3-step wizard shared with Story 5.5's later-added "Extract Events" step) has no owning story — split into new Story 0.24, this story now registers only its own 2 steps, leaving room for Story 5.5 to extend the registry later; (2) this story owns the `subscribeToAccount` mutation rather than Story 3.2 (mirroring, in reverse, the Story 3.1b precedent); (3) the richer subscribe UX described in `03.3-adding-a-subscription.md` (autocomplete for existing shared accounts, a live keyword-scan/API-quota-check confirmation dialog) is not reflected anywhere in this epic's ACs and is treated as a future refinement, not MVP scope — this story's subscribe step is a plain manual-entry form.

### Story 3.1b: Manage, add, and revoke API keys

**As a** user,
**I want** a dedicated page to view my saved Gemini API keys (masked), add a new one, and revoke ones I no longer want to use,
**So that** I can control which of my BYOK keys the system is allowed to use for event extraction, both during and after onboarding.

**Acceptance Criteria:**

*   **Given** I am logged in and navigate to the `/settings/api-keys` page (UX-DR9),
*   **When** the page loads,
*   **Then** I see my saved API keys, each shown masked (last 4 characters only, e.g. `••••1234` — never the decrypted value, never a key prefix), fetched via a `myApiKeys` query, scoped to `context.user` via `requireAuth` (Story 0.17) and filtered to active rows via `activeOnly(table)` (Story 0.22), not a hand-written `isNull(...)` clause.
*   **And** I can click an "Add API Key" action to open a modal (matching this app's established `/settings/*` add-item modal pattern, e.g. `LocationFormDialog`, rather than an inline editable table row) prompting for a provider (a single-option "Gemini" selector at MVP — no other provider is supported) and the raw key value, with a "How to get a Gemini API key?" help link.
*   **And** submitting the add-key form calls a `createApiKey(input: CreateApiKeyInput!): ApiKey!` mutation (Story 0.8 scaffold, Story 0.17 authenticated context) that encrypts the key server-side via AWS KMS (Story 0.13's `kms.ts`, Story 0.14's provisioned `BYOK_KMS_KEY_ID`) before persisting — never stored in plaintext, never encrypted client-side — and returns the new key already masked; a success toast confirms and the new key is prepended to the list. This is the **same** `createApiKey` mutation Story 3.1's onboarding wizard step 1 calls — not a separate/duplicate mutation (see Story 3.1's Amendment note).
*   **And** I can revoke a key, which calls a `deleteApiKey(id: ID!, action: SoftDeleteAction!)` mutation (AD-8 rule 4 — the `SoftDeleteAction` enum is reused from `apps/backend/src/schema/typeDefs.graphql`, never redeclared) that soft-deletes the key (never a hard delete) and returns the updated `ApiKey!`.
*   **And** attempting to revoke an already-revoked key (an invalid state transition) throws a `GraphQLError` with `extensions.code = 'INVALID_STATE_TRANSITION'` rather than silently no-op'ing.
*   **And** a revoked key is immediately excluded from the AI Gateway Adapter's (Story 0.13) key-selection pool for future extraction calls — `fetchCandidateKeys` must filter via `activeOnly(apiKeys)` (Story 0.22), a requirement added to Story 0.13's task list by this story's creation (see Story 0.13's Amendment note).
*   **And** the revoke interaction uses the reusable Soft-Delete-with-Undo primitive (`useSoftDeleteWithUndo`/`SoftDeleteToaster`, Story 0.18 — which explicitly named API Keys as an intended consumer): the `DELETE` mutation commits immediately, the row greys out with an "Undo" toast, clicking Undo calls `deleteApiKey(RESTORE)`, and letting the toast expire leaves the key revoked and splices it from the local list — matching `locations-content.tsx`'s reference implementation.
*   **And** the page is a `/settings/api-keys` route composed inside the app shell (Story 0.7), matching the pattern of the other `/settings/*` pages.

**Note:** Classified as a Gate 3 gap by the Epic 3 readiness re-sweep (`bmad-epic-readiness-check`, re-run 2026-08-07) — `/settings/api-keys` is a named route in UX-DR9, and Architecture Spine AD-8 explicitly anticipates an `ApiKey` delete mutation ("`ApiKey`/`Subscription` delete mutations (Epic 3/4) once built" must use the rule-4 soft-delete shape), but no story anywhere built the list/revoke surface — Story 3.1 only ever creates a key during onboarding, and Story 1.1 only creates the table. A prior sweep (2026-07-31/08-01) had flagged this as an FR-completeness note for the PM rather than an architecture gap; this re-sweep upgrades it because the gap is now also named directly in the Architecture Spine, not just implied by an unbuilt UX-DR9 route. Positioned directly after Story 3.1 (the only existing story that writes to `api_keys`), scoped to Epic 3 rather than Epic 0 since API-key management is a single-epic, user-facing feature with no cross-epic reuse — unlike the Gemini/email/geolocation adapters (Stories 0.13/0.15/0.16), which are genuinely consumed by multiple epics.

**Amendment (2026-08-07, added via `bmad-create-story`):** During this story's own creation, a UX scenario doc (`design-artifacts/C-UX-Scenarios/04-alex-manages-keys/04.1-manage-api-keys.md`, not previously cross-checked against this story's AC) was found to describe an "Add New Key" row on this same page — out of this story's original view+revoke-only scope. A Gate 2 (UI Complexity & Reusability) pass confirmed no new component split was needed either way (the add-flow reuses the existing modal pattern, not a novel primitive). Per user decision (AskUserQuestion during story creation), the add-flow was folded into this story rather than left as a documented gap, since it is the same page and the mutation it needs did not otherwise have an owning story. The UX doc's alternative masking convention ("first 5 characters, key-prefix style") was explicitly **not** adopted — this story keeps the AC's original "last 4 characters" convention as the more conservative, less-leaky default. Story title/User Story updated from "Manage and revoke" to "Manage, add, and revoke" to reflect the expanded scope.

**Depends on:** Story 1.1, Story 0.13, Story 0.14, Story 0.17, Story 0.22.

### Story 3.2: Subscribe to, view, and remove social media account subscriptions

**As a** user,
**I want** to view my list of subscribed accounts on the "My Subscriptions" page, subscribe to a new account, and remove ones I no longer want to monitor,
**So that** I can fully manage which accounts I'm monitoring for events, not just add to them.

**Acceptance Criteria:**

*   **Given** I am on the "My Subscriptions" page (`/settings/subscriptions`),
*   **When** the page loads,
*   **Then** I see a list of my active (non-removed) subscribed accounts, fetched via a `mySubscriptions` query (Story 0.8 scaffold, Story 0.17 authenticated context, `activeOnly(table)` per Story 0.22) — **built and owned by this story** (moved here from Story 5.1a's original scope; see this story's Ownership Note below).
*   **And**, given I have at least one API key, when I enter a social media account URL and click "Subscribe", then the subscription is saved to my account by calling the **same** `subscribeToAccount(input: SubscribeToAccountInput!): SubscribeToAccountResult!` mutation Story 3.1's onboarding wizard already builds and owns (wrapping Story 3.1a's `subscribeToAccount()` lib function) — this story does not add a duplicate mutation.
*   **And** I see the new subscription in my list of subscriptions without a full page reload (optimistic append or refetch).
*   **And** the subscription is created with `isNewlyAdded: true` (PRD §3.10) — consumed by Story 5.1a's extended `mySubscriptions` query/`markSubscriptionViewed` mutation to auto-activate and then clear the corresponding tab in Epic 5's Manual Post Selection screen. `subscriptions.is_newly_added` (`boolean`, default `true`) already exists in the DB (Story 3.1a's actual migration `0013_bizarre_midnight.sql`), even though Story 3.1a's own epics.md AC text never enumerated it — a documentation gap only, not a code gap; no migration is needed from this story.
*   **And** checking whether the user is already subscribed to this account filters via `activeOnly(table)` (Story 0.22), not a hand-written `isNull(...)` clause.
*   **And** I can remove a subscription I no longer want, which calls a `removeSubscription(id: ID!, action: SoftDeleteAction!): Subscription!` mutation — **built and owned by this story** — that soft-deletes the subscription (sets `deletedAt`, AD-8, never a hard delete, preserving history for quota/fairness accounting per PRD §4.9), matching the `deleteApiKey`/`deleteUserLocation` argument shape (AD-8 rule 4) so the existing Soft-Delete-with-Undo primitive (`useSoftDeleteWithUndo`/`SwipeToReveal`, Story 0.18) can drive it the same way `locations-content.tsx` does.
*   **And** attempting to remove an already-removed subscription (an invalid state transition) throws a `GraphQLError` with `extensions.code = 'INVALID_STATE_TRANSITION'` rather than silently no-op'ing, matching Story 3.1b's `deleteApiKey` precedent.

**Ownership Note (2026-08-07, resolved via `bmad-create-story`, `AskUserQuestion`):** The original Forward note left by Story 3.1's creation flagged that no story built `/settings/subscriptions`'s list/remove view, and that Story 5.1a (Epic 5) was slated to own `mySubscriptions`/`removeSubscription` — which would make Epic 3's own subscriptions page depend on Epic 5 existing first, a backward dependency. Confirmed with the user: this story now owns the base `mySubscriptions` query and `removeSubscription` mutation (the `Subscription`/`SocialMediaAccountProfile` tables both originate in this epic, Story 3.1a), matching the established `/settings/*` list+add+remove-in-one-story pattern (`locations-content.tsx`, Story 3.1b). Story 5.1a is narrowed to **extend** this story's `mySubscriptions` query with the `isInactive` field (which needs Story 3.3a's `posts` table, not available yet when this story ships) rather than rebuilding the query from scratch, and reuses this story's `removeSubscription` mutation as-is for Story 5.4's inactive-account removal flow. See Story 5.1a's own Amendment note for the corresponding change on that side.

**Depends on:** Story 3.1a, Story 3.1, Story 0.22.

### Story 3.3d: Build the reusable LocationPickerField component

**As a** developer,
**I want** the address-autocomplete-search, "use my current location", and "pick on map" location-acquisition flow — today implemented once, inline, inside `location-form-dialog.tsx` (Stories 2.3/2.3b/2.4/2.4a/2.4b) — extracted into reusable, presentational `packages/ui` components,
**So that** Story 3.3's "Set Default Location" action can offer the same location-acquisition experience as Saved Locations without duplicating ~250 lines of non-trivial async/stateful UI logic a second time.

**Acceptance Criteria:**

*   **Given** `location-form-dialog.tsx`'s existing address-search/current-location/map-pick logic (excluding the Saved-Locations-specific `name`/`radius` fields),
*   **When** this story extracts it,
*   **Then** a new `LocationPickerField` component exists in `packages/ui` (e.g. `packages/ui/src/features/locations/`): a controlled, presentational component that owns its own local UI state (typed search text, dropdown open/closed) but accepts suggestions/loading/preview data and all async behavior as props/callbacks (`suggestions`, `isSuggestionsLoading`, `onSearchInputChange`, `onSelectSuggestion`, `onUseCurrentLocation`, `onPickOnMap`, `resolvedPreview`, `error`, `labels` — see this story's 2026-08-08 Amendment) — it must not import `react-query` or any generated GraphQL hook directly, per `project-context.md`'s rule restricting Server State (React Query) to `apps/web` only; the consuming page owns all data-fetching and passes results in as props.
*   **And** a reusable map-picker-sheet equivalent (the bottom sheet combining an in-sheet search box with the map) is likewise extracted into `packages/ui`, following the same controlled-props pattern, also taking a `labels` prop (2026-08-08 Amendment).
*   **And** `MapView` (the raw MapLibre primitive, currently at `apps/web/src/components/ui/map.tsx`) is relocated into `packages/ui` — this closes a pre-existing gap in Story 2.4a's own AC ("it is encapsulated in `packages/ui` so the raw mapping library is not leaked into feature pages"), discovered during this story's creation, not new scope invented by this story. It is a forced consequence of extraction: a `packages/ui` component cannot import from `apps/web`.
*   **And** `location-form-dialog.tsx` and `map-picker-sheet.tsx` (Stories 2.3/2.4) are refactored to consume the new `packages/ui` components instead of their inline implementations, with no behavior change — their existing test suites continue to pass (only import/mock paths may need updating).
*   **And** the new components are exported from `packages/ui`'s public entry point, ready for Story 3.3 to consume.

**Note:** Classified as a Gate 2 gap (UI Complexity & Reusability) surfaced by `bmad-create-story` while drafting Story 3.3 — the user confirmed via `AskUserQuestion` that the default-location field should reuse the full autocomplete/current-location/map-pick experience (for consistency with Saved Locations) rather than a simpler plain-text/blind-geocode field, which would have avoided this split. Classified as a single-story architecture/UI split (needed by exactly Story 3.3 today), positioned immediately before it, matching the `1.3a`/`2.4a` precedent.

**Amendment (2026-08-08, added via `bmad-create-story` during this story's own creation):** A fresh Gate 2 pass (Freya) found the AC1/AC2 prop lists as originally written omitted a `labels` prop — every other extracted `packages/ui` component that renders its own copy (`MapView` itself, `EventCard`, `WizardNavigation`, `LocationRadiusFilter`, etc.) takes a `labels`/`labels?` object precisely because `packages/ui` cannot import `next-intl`. Without it, `LocationPickerField`/the map-picker-sheet equivalent would either hardcode English strings or leak `next-intl` into `packages/ui`, silently dropping existing localization for the address-search spinner/empty-state text, the current-location/pick-on-map button labels, and the map sheet's own title/search/footer copy. AC1 and AC2 below are corrected to require a `labels` prop, sourced by the `apps/web` consumer from its existing `SavedLocationsPage` i18n namespace — no new locale keys are introduced by this correction, since all the strings already exist.

**Depends on:** Story 2.3b, Story 2.4, Story 2.4a, Story 2.4b.

### Story 3.3: Set a default location for a subscription

**As a** user,
**I want** to be able to set a default location on an account I'm subscribed to, if it doesn't have one yet,
**So that** the system can use this location if it cannot find an explicit location in a post.

**Acceptance Criteria:**

1.  **Given** I am on `/settings/subscriptions` (Story 3.2) and one of my active subscriptions' account has no `SocialMediaAccountProfile.defaultLocation` set yet, **when** the row renders, **then** I see a "Set Default Location" action in place of a location value.
2.  **And** clicking it opens Story 3.3d's `LocationPickerField`/map-sheet (address-autocomplete search, "use my current location", "pick on map" — matching the Saved Locations experience for consistency), prefilled with nothing.
3.  **And** confirming a location persists it onto that account's `SocialMediaAccountProfile.defaultLocation` (never onto the `Subscription` row) via a new `setAccountDefaultLocation(accountId: ID!, input: SetAccountDefaultLocationInput!): SocialMediaAccountProfile!` mutation — **built and owned by this story**, backend-GraphQL-only (never a direct DB write from `apps/web`), reusing `packages/domain`'s `resolveLocationInputMode`/Story 0.16's Geolocation adapter exactly as `createUserLocation`/`updateUserLocation` already do (`SetAccountDefaultLocationInput` omits the blind-geocode `address` mode those mutations support, since this story's UI — Story 3.3d — always resolves through a selected `placeId` or explicit coordinates, never a raw typed address string).
4.  **And** once set, the AI extraction pipeline (Story 3.6, already implemented as an AC there) uses it as a fallback when a post has no explicit location — no change needed in this story.
5.  **And** if the account's `defaultLocation` is already set (by any previous subscriber, including this story's own prior write), the row shows the existing formatted value read-only instead of the "Set Default Location" action — surfaced via a small extension to Story 3.2's `getMySubscriptions` query, adding `defaultLocation` to its `account { ... }` selection; editing an already-set value is Story 3.3b, not this story.
6.  **And** calling `setAccountDefaultLocation` for an account whose `defaultLocation` is already set is rejected server-side with a `GraphQLError` (`extensions.code = 'INVALID_STATE_TRANSITION'`) — defense in depth, since the UI already hides the action once set; a real edit must go through Story 3.3b's moderation-gated path, not this mutation reused uncontrolled.
7.  **And** `setAccountDefaultLocation` requires the caller to be an active subscriber of the target account (`requireAuth`, Story 0.17, plus an `activeOnly(subscriptions)` check, Story 0.22) — an authenticated user cannot set another account's default location without being subscribed to it.
8.  **And** all user-facing strings (action label, picker labels, success/error toasts) are sourced through next-intl from Story 3.2's existing `SubscriptionsPage` namespace, with new entries added to both `apps/web/locales/en.json` and `apps/web/locales/id.json`.
9.  **And** the save action is wrapped in `BlockingLoader` (a critical, persisted mutation), per `project-context.md`'s Loaders rule.
10. **And** a `subscription_default_location_set` (`{ accountId }`) PostHog analytics event fires on successful save.

**Amendment (2026-08-01):** This story originally scoped `defaultLocation` as per-subscription, set once at signup. Architecture review found that AI extraction runs once per post for accounts with multiple subscribers (PRD §3.7 Tier 2 round-robin), so a per-subscriber default would be ambiguous about which value applies to the shared extracted event. `defaultLocation` moved to `SocialMediaAccountProfile` (PRD §4.5) — account-level, shared across all subscribers. This story is narrowed to the "no default exists yet" path (first subscriber sets it, no moderation needed since there's no prior value to protect); editing an existing default location is out of scope here and covered by the new Story 3.3b, which also adds moderator oversight since that path can silently change what every other subscriber sees.

**Amendment 2 (2026-08-08, added via `bmad-create-story` during this story's own creation):** The original AC's "an optional field... filling out the subscription form" was found to be technically unsatisfiable as written — its own last bullet ("if the account already has a `defaultLocation` set... this field is read-only, showing the existing value") requires knowing the account's pre-existing state *before* the field renders, but Story 3.1's wizard step and Story 3.2's subscribe dialog are both blind add-forms (platform + handle, submit) with no pre-submit account lookup; the account may not even exist as a row yet at that point. Cross-checked against `design-artifacts/UX-festgrid-run-1/EXPERIENCE.md`'s "Default Location for a Subscribed Account" user flow, which independently (and specifically) describes this exact feature as a separate "Set/Edit Default Location" action on each row of the already-subscribed accounts list (`/settings/subscriptions`) — a design that *can* satisfy the read-only-if-set condition, since the row already has the account's current data loaded. Presented to the user as a two-option tradeoff via `AskUserQuestion`; user confirmed relocating the field to the subscriptions-list row action (this rewrite) over extending Story 3.1/3.2's blind forms with a new pre-submission lookup step. A second `AskUserQuestion` confirmed reusing the full Saved-Locations-style autocomplete/current-location/map-pick experience (triggering the Story 3.3d Gate 2 split above) over a simpler plain-text/blind-geocode field. The AC's "via the same backend GraphQL mutation used by Story 3.2" line is superseded — Story 3.2 doesn't own a location-setting mutation; this story now builds and owns `setAccountDefaultLocation` itself, living on Story 3.2's page the same way Story 3.2's own `removeSubscription` lives alongside Story 3.1's reused `subscribeToAccount`.

**Depends on:** Story 3.1a, Story 3.2, Story 3.3d, Story 0.22.

### Story 3.3a: Create posts table and persist scraped posts

**As a** developer,
**I want** a `posts` table (matching the PRD's `Post` interface: `id`, `content`, `imageUrl`, `postUrl`, `isExtracted`, plus an `accountId` reference and `publishedAt` timestamp) and the persistence logic scraped posts are written to,
**So that** the scraping/queuing/extraction pipeline (Stories 3.4-3.6) and the manual post selection screens (Epic 5) share one consistent, queryable record of every scraped post and its extraction status.

**Acceptance Criteria:**

*   **Given** the initial database tables exist (Story 1.1), the `posts` table exists (Story 1.2a, with `subscription_id`), and `social_media_account_profiles` exists with `posts.account_id` migrated in (Story 3.1a),
*   **When** I run the migration script,
*   **Then** the `posts` table (already created by Story 1.2a, already migrated to `account_id` by Story 3.1a) has columns `id`, `account_id` (FK to `social_media_account_profiles`), `content`, `image_url`, `post_url`, `is_extracted` (default false), `published_at`, and standard timestamps — no further schema change is this story's responsibility.
*   **And** the table is indexed on `account_id` and `published_at` to support Epic 5's "20 most recent posts per account" and inactive-account (30-day) queries — index already added by Story 3.1a's migration.
*   **And** a persistence function exists for writing a newly scraped post (used by Story 3.4) and for updating a post's `is_extracted` status (used by Stories 3.6/3.6b).

**Note:** This story exists because of Gate 3 (`story-split-gate.md`), surfaced while creating Story 3.6 — the PRD's `Post` interface implies a persisted entity with an extraction-status flag, but Story 1.1 only created `events`/`schedules`/`users`/`user_locations`/`subscriptions`/`api_keys`. This table is written by Epic 3 (Stories 3.4-3.6) and read by Epic 5 (Stories 5.1-5.4), so — following the precedent of Story 1.1 scoping core data tables to their originating epic rather than Epic 0 — it is placed here, before Story 3.4, rather than in Epic 0.

**Amendment (2026-08-01):** This story's original scope included creating the `posts` table from scratch (first AC below). That table is now created earlier by Story 1.2a, surfaced by a Data Type Compatibility gap found while creating Story 1.3b (`EventCard`) — Epic 1 needs real event images sooner than Epic 3's scraping pipeline would otherwise exist to provide them. This story's remaining scope is narrowed to the actual scraping-persistence write path (Story 3.4's writes into the `posts` table) and the `is_extracted` status-update logic (Stories 3.6/3.6b) against the table Story 1.2a already created — the migration itself is no longer this story's deliverable. The AC below is left as-is to document the full target table shape; only the "who creates it" ownership changed.

**Amendment 2 (2026-08-01, Epic 3 readiness re-sweep):** The AC above was corrected from `subscription_id` to `account_id`. The PRD's amended `Post` interface (§4.7) now defines `Post.accountId` referencing `SocialMediaAccountProfile`, not `Subscription` — a post is published by the account, not by any one subscriber's subscription row, and an account can have multiple subscribers (PRD §3.7 Tier 2 round-robin). Story 1.2a keeps creating `posts.subscription_id` unchanged (Epic 1 must stay buildable without Epic 3 existing yet); Story 3.1a is the one that migrates it to `account_id` once Epic 3 runs. By the time this story (3.3a) executes, that migration has already happened.

**Depends on:** Story 1.1, Story 1.2a, Story 3.1a.

### Story 3.3b: Edit an account's default location

**As a** user,
**I want** to be able to view and edit the default location already set for a social media account I'm subscribed to,
**So that** I can correct or update it if it's wrong or outdated.

**Acceptance Criteria:**

*   **Given** I am subscribed to a social media account that already has a `defaultLocation` set (Story 3.3),
*   **When** I edit its default location and save,
*   **Then** the change is persisted to `SocialMediaAccountProfile.defaultLocation` immediately — there is no pre-approval gate blocking the save (FR66).
*   **And** the edit is performed via a backend GraphQL mutation, guarded by `requireAuth` (Story 0.17) — not a direct database write from `apps/web`.
*   **And** the mutation records a `DefaultLocationChangeRequest` row (PRD §4.14) capturing `accountId`, `changedByUserId`, `previousLocation`, `newLocation`, and `status: PENDING_REVIEW`.
*   **And** saving the change triggers an email notification to moderators, per FR67 — reusing this project's existing email notification infrastructure (Story 3.x quota-notification emails) rather than introducing a new email pathway.
*   **And** every subscriber of this account will see the new `defaultLocation` applied to subsequent extractions, since the field is account-level, not per-subscriber (Story 3.3's amendment).
*   **And** confirming the caller is an active subscriber of this account (to authorize the edit) uses `activeOnly(table)` (Story 0.22), not a hand-written `isNull(...)` clause.

**Depends on:** Story 3.3, Story 0.17, Story 0.22.

### Story 3.3c: Define the scraper adapter interface and platform-slug registry

**As a** developer,
**I want** a generic `ScraperAdapter` interface (given a subscribed account, returns its newest posts with platform-specific `post_url`/`original_post_url` derivation) and a single platform-enum-to-URL-slug registry,
**So that** Story 3.4's per-platform scraping implementations and Story 3.11's public account-page routing both consume one shared abstraction instead of each independently inventing platform identification and slug logic.

**Acceptance Criteria:**

*   **Given** the PRD's requirement (§3.7) that scraping go through "a platform-specific scraper adapter... never a hardcoded, single-platform scraping implementation,"
*   **When** a new platform's scraper is added,
*   **Then** it implements one shared `ScraperAdapter` interface (input: subscribed account identifier; output: scraped posts, each with `post_url` set to whatever URL was actually scraped — which may be a proxy/mirror, e.g. `imginn.com` for Instagram — and `original_post_url` populated when that platform's own derivation rule can determine the canonical original-platform URL).
*   **And** a platform-enum-to-URL-slug registry (e.g. Instagram -> `ig`) is defined exactly once, in the same shared location as the `ScraperAdapter` interface, and is the single source Story 3.11's `/{platformSlug}/{accountId}` routing resolves against — not hardcoded per-component.
*   **And** this story builds the interface/registry scaffold only — the first concrete per-platform scraper implementation(s) remain Story 3.4's scope.
*   **And** the shared interface also exposes `lookupAccountProfile(platform, handleOrUrl): Promise<{ accountId: string; displayName: string; username: string; profileImageUrl?: string } | null>` — a lightweight, on-demand existence-check + public-profile-metadata fetch, distinct from `getNewestPosts` (no posts are scraped, no AI extraction runs). Returns `null` when the platform reports no such account. This story defines the interface method's signature and registry wiring only — the first concrete per-platform implementation(s) remain Story 3.4's scope, consistent with how `getNewestPosts`'s first concrete implementation is also Story 3.4's, not this story's.

**Note:** Classified as a Gate 3 gap by the Epic 3 readiness re-sweep (`bmad-epic-readiness-check`, re-run 2026-08-07) — Story 3.4 requires a "platform-specific scraper adapter" and Story 3.11 requires a "platform-to-slug mapping...defined once in a shared location alongside the platform-specific scraper adapters," but no story built either the adapter interface or the registry; left alone, Story 3.4 would build both ad hoc as a byproduct of its own scraping work — the exact failure mode this gate exists to catch. Kept inside Epic 3 (not promoted to Epic 0) since no other epic currently calls a social-media scraper or consumes the slug registry. Positioned after Story 3.3b and before Story 3.4, the first consumer.

**Amendment (Epic 6 readiness sweep, `bmad-epic-readiness-check`, 2026-08-08):** Added `lookupAccountProfile` to the shared interface. Story 3.4's 2026-08-07 Forward note flagged that Story 3.1/3.2's subscribe forms need a lightweight account-validation capability distinct from the scheduled bulk-scrape, but left open whether it belongs on the interface (this story) or the bulk-scrape story (3.4) itself. The Epic 6 sweep found a second, independent consumer — Story 6.1's vote-for-a-new-account path (PRD §3.13, FR70) needs the identical capability, at the same layer, before Story 6.1 can ship as specified. Two independent consumers across two epics clears Gate 3's cross-epic reuse bar. Placed on the interface (this story) rather than Story 3.4, since it is a synchronous, on-demand, single-account lookup with a different call shape than 3.4's scheduled, bulk, multi-account scrape job. Story 3.1/3.2's own subscribe-form retrofit remains out of scope/deferred as before (their "no live scrape-based validation... accepted gap" language is unchanged) — this amendment only unblocks Story 6.1, which does depend on this interface method plus at least one concrete per-platform implementation from Story 3.4.

**Amendment (2026-08-08, added via `bmad-create-story` while drafting Story 3.4):** `getNewestPosts`'s signature gains an optional second parameter: `getNewestPosts(account, options?: { newerThan?: string })`. This story is already implemented/`review` with the un-amended signature — Story 3.4 carries its own task to apply this small, additive, backward-compatible edit (a new optional parameter breaks no existing caller) rather than reopening this story. Motivation: Story 3.4's chosen scraping vendor (Apify) natively supports an "only posts newer than X" request parameter that avoids paying for posts already known to be stored; the interface needs a generic, vendor-agnostic way for a caller to express that cutoff.

**Amendment (2026-08-15, Sprint Change Proposal, triggered by Story 3.4d's confirmed not-found-detection bug):** Added a contract note, not a signature change — `getPostByUrl` and `lookupAccountProfile` (and any future per-item lookup method added to this interface) **must reliably distinguish "not found" from "found."** Concrete evidence forcing this: Story 3.4d's Task 1b found that Apify's own actors signal a nonexistent post/account as a *truthy* response shaped `{"error": "not_found", ...}`, not an empty/falsy result — the Instagram adapter's `items.length === 0` check alone missed this, and the consequence reached production (Story 6.1a, already `review` status, silently inserted a fabricated `SocialMediaAccountProfile` for an invalid handle). The concrete fix lives in Story 3.4e; this amendment exists so a *future* adapter (Twitter/X's still-unimplemented stub, or any later platform) doesn't have to rediscover the same failure mode independently — the interface's own documentation should say a caller is entitled to a genuine `null`, and an implementer must earn that guarantee, not assume the vendor SDK/API always returns an unambiguous empty result on failure.

**Depends on:** None.

### Story 3.3e: Persist all carousel image URLs for a scraped post

**As a** system,
**I want** to capture every image URL from a multi-image (carousel/Sidecar) Instagram post, not just its cover image,
**So that** Story 3.6l's multi-image AI extraction has access to schedule information that appears on a later slide rather than the cover image or caption.

**Acceptance Criteria:**

*   **Given** a scraped Instagram post is a Sidecar (carousel) post, **when** `instagram-adapter.ts` maps Apify's raw item to a `ScrapedPost`, **then** every slide's image URL beyond the cover (`item.childPosts[].displayUrl`, in slide order) is captured into a new `additionalImageUrls: string[]` field — the existing `imageUrl` field continues to hold only the cover image (`item.displayUrl`), unchanged.
*   **And**, **given** a non-carousel post (`item.type !== 'Sidecar'`, or no `childPosts` present), **when** the same mapping runs, **then** `additionalImageUrls` is omitted/empty — no behavior change for existing single-image posts.
*   **And** the `posts` table (Story 3.3a) gains a nullable `additional_image_urls` (jsonb) column, written by `persistScrapedPost`'s existing write path, with **no cap applied at persistence time** — the full set of scraped slide URLs is stored; Story 3.6l decides how many are actually sent to Gemini.
*   **And** `ProcessingJobMessage` (`packages/domain/src/posts/types.ts`) gains an optional `additionalImageUrls?: string[]` field, populated from the post's persisted column when the message is built for the `AIProcessingQueue`.
*   **And** this field is purely an extraction-time input — never displayed in any UI, never durably re-hosted (Architecture Spine AD-12 is unaffected; see AD-13), and Story 4.2a's existing on-demand correction path is unaffected since it does not populate this new optional field.

**Note (2026-09-03, added via `bmad-correct-course`):** Triggered by a real-world example (a `laridijogja` Instagram post whose per-event schedule details lived on carousel slides 2-6, not the cover image or caption) surfaced in `ai-extraction-improvement.md`. Confirmed via code trace, not assumption: `apps/backend/src/lib/scraper/instagram-adapter.ts:237` only ever reads `item.displayUrl`, and `packages/database/schema.ts`'s `posts` table has no column for additional images — Apify's own `childPosts` array is fetched and silently discarded today. Positioned as a lettered suffix off Story 3.3a (the posts-table/persistence owner) rather than reopening it (status: review) — see the cross-reference note added to Story 3.4 below, whose `instagram-adapter.ts` this story edits.

**Depends on:** Story 3.3a, Story 3.3c.

### Story 3.4: Scrape new posts from subscribed accounts

**As a** system,
**I want** to periodically scrape new posts from the social media accounts that users have subscribed to, plus scrape a brand-new account immediately when someone subscribes to it,
**So that** I can begin the event extraction process without making a first-time subscriber wait up to a full day for any posts to appear.

**Acceptance Criteria:**

1.  **Given** there are active (non-soft-deleted, AD-8) subscriptions to social media accounts, **when** the scraping process is triggered on a recurring **once-daily** EventBridge schedule (replacing Story 0.14's placeholder `rate(6 hours)`), **then** the system determines the batch of accounts to scrape as the **distinct** set of accounts with at least one active subscriber (never once per subscription row — an account with 5 subscribers is scraped once, not 5 times), **excluding** any account whose `SocialMediaAccountProfile.lastScrapedAt` is within a configurable window (default 20 hours, env-configurable) of now — so an account that was just scraped on-demand (AC6) isn't redundantly re-scraped by the same day's batch.
2.  **And** each account in that batch is dispatched as a separate message onto the `ScrapingQueue` (SQS) rather than scraped synchronously in one Lambda invocation — matching the fan-out pattern already wired by Story 0.14 (EventBridge → `L_Scrape` "seed run" → enqueues per-account jobs onto `ScrapingQueue` → `ScrapingQueue` → `L_Scrape` "per-account processing").
3.  **And** each per-account job retrieves that account's newest posts via a platform-specific `ScraperAdapter` (Story 3.3c's registry, `getScraperAdapter(platform).getNewestPosts(account, options)`) — never a hardcoded, single-platform implementation — passing `options.newerThan` as the `MAX(posts.publishedAt)` already stored for that account (or, for an account with no posts stored yet, `now - <configurable lookback, default 7 days>`), and persists each returned post via Story 3.3a's `persistScrapedPost`, with `postUrl`/`originalPostUrl` set per the adapter's own resolution (Story 1.2a's amendment). After the attempt (success, a handled per-account failure, or a capacity-skip per AC5), `SocialMediaAccountProfile.lastScrapedAt` is stamped with the current time.
4.  **And** the concrete Instagram adapter calls **Apify**'s `apify/instagram-scraper` actor via its synchronous `run-sync-get-dataset-items` REST endpoint (one blocking HTTP call, real structured JSON response — not HTML scraping, not a raw third-party mirror site), app-funded (a single `APIFY_API_TOKEN` the application owns, not a per-user BYOK credential), passing `resultsType: "posts"`, a `resultsLimit` safety cap (default 10), and `onlyPostsNewerThan` (Apify's native cutoff-date filter, populated from AC3's `newerThan`) so a call for an account with nothing new returns (and bills) zero items.
5.  **And** every real Apify call increments a shared, provider-keyed usage counter (`SocialMediaAccountProfile`-independent — one row per vendor, reset on a configurable monthly cycle, mirroring Story 0.13's `usageCount`/`usageCycleResetAt` pattern for API keys). Before making a real call (from either the batch path or the on-demand path, AC6), the system checks this counter against a configurable fraction (default 90%) of Apify's known free-tier budget; if exhausted, the call is skipped (logged, `lastScrapedAt` still stamped) rather than silently incurring paid overage.
6.  **And**, distinct from the daily batch (AC1-3), when a user subscribes to an account and that subscription's lookup-or-create logic (Story 3.1a's `subscribeToAccount`) is about to create a **brand-new** `SocialMediaAccountProfile` row (i.e. no prior subscriber had ever subscribed to this account before — never triggered when subscribing to an already-known, already-profiled account), the system first checks AC5's capacity counter: if capacity remains, the new profile is created and an on-demand scrape job for that one account is enqueued onto `ScrapingQueue` **asynchronously** (`subscribeToAccount` enqueues and returns immediately, does not block on the scrape completing; a failure to enqueue, e.g. a transient SQS error, is logged and swallowed rather than failing the mutation); if capacity is exhausted, the subscription itself is rejected with a clear, user-facing error (PRD §3.8's existing "gracefully informed... cannot add more subscriptions at this time" pattern, reused here for scraper-API capacity rather than Gemini capacity) — subscribing to an **already-profiled** account is never blocked by this check, since it triggers no new scrape cost.
7.  **And** a failure processing any single account's job (adapter throw, parse error, etc.) is caught and logged without failing the Lambda invocation for other accounts in the same SQS batch — one broken account/adapter must not block or duplicate-redeliver other accounts' jobs.
8.  **And** the second registered adapter, for Twitter/X, is an explicit **not-yet-implemented stub** (both interface methods throw a clear error) — no vendor/technique was researched or chosen for this platform in this pass; it is registered now so the platform-slug/display-name registry (Story 3.3c) stays fully populated and Story 3.11's routing isn't blocked.

**Note (2026-08-01, added via `bmad-correct-course`):** This story's AC is still high-level/placeholder (Epic 3 has not had its own readiness/create-story pass yet) — the `original_post_url` line above records the requirement so it isn't lost, but the actual per-adapter derivation logic should be specified when this story is properly detailed.

**Forward note (2026-08-07, added via `bmad-create-story` while drafting Story 3.1):** The intended UX for subscribing (per user decision, `AskUserQuestion`) is to perform a lightweight scrape on submit to validate the account exists and warn if it has no recent posts — but no concrete per-platform scraper exists yet (Story 3.3c only builds the adapter *interface*; this story is the first concrete implementation and is still placeholder/undetailed per the note above). Story 3.1 ships without this validation for now (manual entry only, accepted gap, see Story 3.1's Out of Scope). When this story is properly detailed, consider whether it should also expose a lightweight "preview/validate account" capability (distinct from the scheduled bulk-scrape this story's AC currently describes) that Story 3.1/3.2's subscribe forms could then call.

**Amendment (2026-08-08, added via `bmad-create-story` during this story's own creation):** The AC list above supersedes the original 2-bullet placeholder, and itself supersedes an earlier same-day draft of this AC list that had chosen a DIY `cheerio`+`fetch` scrape of the `imginn.com` proxy (researched and explicitly rejected once a managed-vendor alternative was priced out and found viable — see below). Key decisions, made with the user via `AskUserQuestion`/direct research during this story's creation:
- **Cadence:** Story 0.14's `rate(6 hours)` placeholder is replaced with a daily schedule, both to reduce third-party scraping-API usage and because AC6's on-demand path now covers the "don't make a new subscriber wait" case a tighter polling interval would otherwise have been compensating for.
- **Scraping technique/vendor (Instagram):** A managed scraping-API vendor (Apify) was chosen over DIY HTML scraping (`cheerio`+`fetch` against `imginn.com`, the PRD's own named example) after live research during this story's creation found `imginn.com`, `picuki.com`, and `picnob.com` all return `403 Forbidden` to a plain request, and a captured real request to a fourth Instagram-viewer site (`storiesig.info`) returned `422 CAPTCHA_REQUIRED` even when replayed with its original signed payload — confirming that site is deliberately anti-bot-gated (its own Terms of Use explicitly prohibit automated/commercial access, confirmed directly). A headless-browser approach (Playwright + Chromium Lambda layer) was also researched and rejected: `imginn.com`'s flat `403` looks more consistent with IP-reputation/datacenter blocking than a "not a real browser" check, which a headless Chromium running from a Lambda's own AWS IP would not necessarily fix either, for a materially heavier ongoing-maintenance commitment. Apify's `apify/instagram-scraper` actor was chosen over Bright Data specifically because its posts-discovery capability is genuinely synchronous (`run-sync-get-dataset-items`, one blocking call, confirmed via Apify's own API docs), whereas Bright Data's equivalent ("discovery") capability is confirmed async-only (trigger-a-job + webhook/poll) — a materially bigger integration for this story to take on. See Story 3.4a (new, below) for Bright Data's deferred role.
- **BYOK-pooled scraper keys (considered, rejected for now):** Whether individual users could contribute their own scraper-vendor API key (mirroring the Gemini BYOK pool, Story 0.13) was considered and researched. No explicit ToS prohibition was found for either vendor, but real ambiguity was found for both (Apify's anti-sublicensing clause plausibly covers using one user's licensed access to serve data to other users; Bright Data mandates KYC vetting against a user's *declared* individual use case and actively monitors for use-case mismatches) — this is a legal/business question outside what automated ToS research can safely resolve, not an engineering one. Deferred pending the user's own direct confirmation with each vendor; this story uses a single, app-funded Apify account instead.
- **Multi-account/multi-vendor evasion (considered, explicitly rejected):** Using multiple free-tier signups on the same vendor (or spreading such signups across multiple AWS/Lambda setups to obscure them from a vendor's fraud detection) was raised and explicitly rejected as ToS-violating multi-accounting/evasion, not a legitimate architecture choice.
- **`onlyPostsNewerThan` cost optimization (AC3/AC4):** Chosen over both a fixed per-call post-count (e.g. always request the 3-5 most recent posts, regardless of whether anything is actually new) and a naive "probe post-by-post until we find an already-stored one" approach (confirmed via Apify's own input-schema docs that the actor supports **no** pagination/cursor/offset — each call is a fresh scrape from the top, so probing would mean re-paying for the same leading posts on every probe, strictly more expensive than a single bounded call). `onlyPostsNewerThan` is Apify's own native date-cutoff filter and achieves the same goal (don't pay for already-known posts) in one call, with zero waste on a day nothing new was posted.
- **First-time-scrape lookback (AC3):** For an account with no posts stored yet (no `MAX(publishedAt)` to anchor against), defaults to 7 days rather than 30 or 90 — a tighter, cheaper default; user-confirmed.
- **Capacity gating (AC5/AC6), two layers, not one:** (a) a hard backstop inside the actual scrape-calling code path, active for both the batch and on-demand triggers, that skips the real vendor call once the cycle's usage counter nears the free-tier ceiling — this is the actual cost-safety mechanism; (b) a proactive, user-facing gate at subscribe-time (AC6) that blocks a **brand-new** subscription outright when capacity is exhausted, reusing PRD §3.8's already-established "gracefully informed... cannot add more subscriptions" UX pattern (previously specified only for Gemini/AI-processing capacity) rather than silently letting the subscription through and never actually scraping it. Both layers check the same counter — no duplicated logic.
- **On-demand fallback design (informs Story 3.4a, not built in this story):** if Apify is unavailable at subscribe-time (exhausted or erroring), the intended behavior is to fall back to Bright Data's async job rather than fail outright, accepting a slower (non-instant) result — this requires Bright Data's adapter (Story 3.4a) to exist first; this story's on-demand path has no fallback vendor yet, only the capacity-block behavior above.
- **Twitter/X:** Deliberately shipped as a registered-but-stub adapter (AC8) — no vendor/technique researched for this platform in this pass.
- **`lastScrapedAt` skip-optimization (AC1):** New `SocialMediaAccountProfile.lastScrapedAt` column (distinct from the existing, currently-unused-by-any-story `lastPostDate` column) added specifically so the daily batch doesn't immediately re-scrape an account AC6 just scraped on-demand.
- This story also fixes two pre-existing infra gaps found while reading Story 0.14's CDK stack (`apps/infrastructure/lib/festgrid-backend-stack.ts`) during this story's creation: the Scraper Lambda's `environment` block was missing `DATABASE_URL` and a `ScrapingQueue` URL (it cannot run its actual logic without them), and it held a stale `AIProcessingQueue.grantSendMessages` IAM grant left over from before the Epic 3 readiness sweep corrected `docs/infrastructure/high-level-overview.md`'s diagram to remove the (never-actually-used) `L_Scrape → SQS_AI` edge.
- This story also carries a small, additive amendment to Story 3.3c's already-shipped `ScraperAdapter` interface (adding an optional `options?: { newerThan?: string }` parameter to `getNewestPosts`) — see Story 3.3c's own 2026-08-08 amendment note.

**Cross-reference (2026-09-03, added via `bmad-correct-course`):** New Story 3.3e (above) extends this story's already-shipped `instagram-adapter.ts` (`apps/backend/src/lib/scraper/instagram-adapter.ts`) with an additive `additionalImageUrls` capture from Apify's `childPosts[].displayUrl` — no existing field/behavior in this story changes, matching the small-additive-amendment pattern already used for Story 3.3c's `getNewestPosts` above.

**Depends on:** Story 3.3c, Story 3.3a, Story 3.1a, Story 0.14.

---

### Story 3.4a: Add Bright Data as the priority scraping vendor for the scheduled batch, with async job handling

**As a** system,
**I want** the scheduled daily batch scrape (Story 3.4's AC1-3) to prefer Bright Data over Apify — since nothing is synchronously waiting on the batch's results, and Bright Data's per-record cost is cheaper at scale ($1.50/1,000 PAYG vs. Apify's $2.70-$2.30/1,000) — while keeping Apify as an on-demand-path primary and a batch-path fallback,
**So that** total free/cheap scraping headroom across both vendors is maximized before any real overage spend or subscription-capacity limiting (Story 3.4) kicks in.

**Acceptance Criteria (draft — to be fully detailed when this story is created):**

*   **Given** Story 3.4's daily batch dispatch, **when** a batch target is processed, **then** the system attempts Bright Data's async posts-discovery capability first: it triggers a discovery job (an immediate, synchronous "job accepted" response, distinct from the job's eventual async completion) and records a pending-job row correlating Bright Data's job ID to the target's `profileId`.
*   **And** a new webhook endpoint (API Gateway route, e.g. `POST /webhooks/brightdata`) receives Bright Data's completion callback, resolves it against the pending-job row, and performs the same `persistScrapedPost`/`lastScrapedAt`-stamping work Story 3.4's `processScrapeJob` does today for a synchronous adapter result.
*   **And** if Bright Data's job-trigger call itself fails synchronously (auth error, network error, Bright Data-side capacity exhaustion tracked the same way as Story 3.4's Apify counter), the system falls back to Apify for that target immediately, within the same batch pass.
*   **And** a pending Bright Data job that never receives a webhook callback within a configurable timeout (e.g. a few hours) is detected by a periodic sweep and retried via Apify as a fallback, so a lost/dropped webhook doesn't silently leave an account unscraped indefinitely.
*   **And** Story 3.4's on-demand (subscribe-time) path gains Bright Data as its fallback vendor (per Story 3.4's own Amendment): if Apify is unavailable at subscribe-time, the on-demand job is routed to Bright Data instead of being blocked, accepting a slower (non-instant) result via the same webhook mechanism above, rather than Story 3.4's current capacity-block-only behavior.

**Note (2026-08-08, added via `bmad-create-story` while drafting Story 3.4):** Classified as a Gate 1 (Architecture/Infrastructure Completeness) split — making Bright Data the scheduled-batch's *priority* vendor (not just a documented future option) requires a genuinely new architectural layer (an async job-tracking table, a new public webhook endpoint, and a stale-job fallback sweep), not an incremental addition to Story 3.4's adapter code. Per `story-split-gate.md`'s numbering rule, this is a single-story split off Story 3.4 (needed by exactly this scraping pipeline, not reused elsewhere), positioned directly after it. Only this epics.md section and a `sprint-status.yaml` backlog entry are created now; the full `bmad-create-story`-authored story file (Tasks/Dev Notes/Implementation Plan) is deferred to when `bmad-create-story 3-4a` is actually run, per this project's established pattern for gate-split prerequisite stories (e.g. Story 3.3c's own creation history).

**Warning (2026-08-10, added via `bmad-create-story` while updating Story 3.4b), RESOLVED (2026-08-10):** Direct outreach to Bright Data received an initial reply stating *"Bright Data no longer provides the IPs for Social media account management usecase..."*, which risked invalidating this story's entire premise. A sharper follow-up clarified the question was about their Web Scraper/Dataset API product, not raw proxy/IP access, and Bright Data confirmed: *"We can support you collecting Social media data from our Webscraper APIs and Filter APIs. If you have the post URL or Profile URL you can give those as an input and fetch the publicly available data."* This resolves the account-management exclusion as proxy-specific, not a blanket block on this story's premise — **the story is no longer blocked from proceeding to `bmad-create-story 3-4a` on legal/policy grounds.**

**Remaining open question before implementation (not a policy blocker, a capability question):** the confirmation describes providing a post or profile URL and fetching "publicly available data," but does not explicitly confirm whether a **profile URL** returns that account's **recent posts** (what `getNewestPosts`/this story's discovery use case needs) versus only **profile-level metadata** (bio, follower count) or requiring a **specific, already-known post URL** (their separate Posts-by-URL endpoint, confirmed earlier to need an exact URL, not a discovery-by-profile capability). Verify this distinction with a real test call once Bright Data account access exists, before committing to this story's async job-tracking/webhook design — if it turns out only single-post lookup or profile metadata is available (not posts-discovery), the story's actual technical approach may need to change even though the vendor-policy question is now resolved.

**ON HOLD (2026-08-10, added via `bmad-create-story`):** User decision — drop the Bright Data avenue entirely rather than send the clarifying follow-up (see Story 3.4b's own "drafted but not sent" record). Since this story's entire premise is Bright Data as the batch-priority vendor, it has no remaining basis to proceed and is parked on hold, not actively pursued. It is **not** cancelled/removed outright, in case Bright Data becomes worth reconsidering later (e.g. if Apify's own limitations or cost eventually make revisiting Bright Data worthwhile) — but do not run `bmad-create-story 3-4a` without a new, explicit decision to reopen this avenue.

**REOPENED (2026-08-15, added via `bmad-create-story` at the user's explicit confirmation):** This is the new, explicit decision the note above required. User confirmed proceeding with `bmad-create-story 3-4a` now, superseding the ON HOLD note. The stale `sprint-status.yaml` comment (2026-08-10, "Story is UNBLOCKED for bmad-create-story 3-4a") had drifted out of sync with this epics.md ON HOLD note and is what surfaced the conflict — this REOPENED note is the authoritative resolution. The remaining open capability question (does a Bright Data profile-URL input return recent posts/discovery, vs. only profile metadata or a specific already-known post URL) is still unverified and is addressed as part of this story's own creation pass below.

**Depends on:** Story 3.4.

---

### Story 3.4b: BYOK-pooled scraper-vendor keys (legally gated, optional)

**As a** system,
**I want** individual users to optionally contribute their own Apify/Bright Data account's API key — pooled and round-robined the same way Gemini BYOK keys already are (Story 0.13) — as an alternative or supplement to the single app-funded Apify account (Story 3.4),
**So that** total scraping headroom can scale with community contribution instead of being capped by one centrally-funded account's free tier.

**Status: legally gated — not implementation-ready.** This story must not be picked up by `bmad-create-story`/`dev-story` until written confirmation is received from both vendors per the outreach step below. See the full story file (`_bmad-output/implementation-artifacts/3-4b-byok-pooled-scraper-vendor-keys.md`) for the vendor-outreach email drafts and the conditional (post-confirmation) acceptance criteria.

**Note (2026-08-08, added via `bmad-create-story` while drafting Story 3.4):** Raised mid-session as a way to raise scraping capacity beyond a single app-funded account. Direct ToS research during Story 3.4's creation found genuine, unresolved ambiguity for both vendors: Apify's Section 5.2 prohibits sublicensing "to third parties," which plausibly (not explicitly) covers a pattern where one user's licensed access is used to serve data to other app users; Bright Data mandates KYC vetting against each account's individually *declared* use case and states it actively monitors for use-case mismatches, which a multi-tenant pooling pattern may not cleanly satisfy. Neither vendor's terms explicitly permit or explicitly forbid this specific pattern. This is a legal/business risk question, not an engineering one, and was not resolved by automated ToS-page research — the user must obtain explicit written confirmation from each vendor before this story can move to `ready-for-dev`. Positioned as a lettered suffix off Story 3.4 (this feature area's originating story) rather than Epic 0, since it is not yet a confirmed, buildable requirement.

**Amendment (2026-08-10, added via `bmad-create-story` at the user's request):** Refined the outreach to separate two distinct things that had been conflated: the **key's own scope** (a contributed key is only ever invoked for accounts the contributing user has personally subscribed to — never on another user's behalf) versus the **resulting data's sharing scope** (that data may still be shown to other users who independently subscribe to the same public account, since Story 3.1a's data model attaches posts to the account, not to whichever subscriber's key fetched them). Both outreach emails now ask this as an explicit either/or, plus whether a stricter "exclusive use, never shown to anyone but the key's owner" model would be unambiguously fine as a fallback design, and whether each vendor has an existing account/partner model built for many end-users each bringing their own key. Also added: a mutual-benefit point noting this model brings each vendor new individual signups (not just more usage on one existing account), and the app's free-for-users framing. Independent of what either vendor requires, Story 3.4b's AC4 now bakes in a baseline requirement that the contributing user must see explicit disclosure and affirmatively consent (not a pre-checked box) that their key's resulting data may be shown to other subscribers of the same account — this is a product decision, not conditional on vendor mandate.

**Amendment (2026-10-12):** Apify replied to the 2026-08-12 chat: a user-contributed token used only for accounts that user follows does not breach its Section 5.2 (support-level, not legal advice). Story 3.4b is reopened to `backlog`, **Apify only** (Bright Data stays closed), and is still legally gated: re-confirm on paid-product facts, counsel review, and the BYOK-vs-platform-paid business decision (backlog `CC-032`) come first. New AC6 (token only for accounts the owner follows) and proposed AC7 (billing-exposure disclosure) are in the story file. Note the "wont-do (2026-09-07)" closure in `sprint-status.yaml` was never mirrored here until this amendment.

**Depends on:** Story 3.4 (and, if pursued for Bright Data too, Story 3.4a).

---

### Story 3.4c: Explore sanctioned/whitelisted access with Instagram-viewer sites (exploratory, optional)

**As a** system,
**I want** to explore whether any of the Instagram-viewer/proxy sites identified during Story 3.4's research (storiesig.info, mollygram.com, imginn.com) would grant sanctioned API/whitelisted access — offering attribution/backlink exposure in exchange — as a possible lower-cost or higher-quality alternative or supplement to the app-funded Apify adapter (Story 3.4),
**So that** the scraping pipeline has another option evaluated, without committing engineering effort until a concrete offer is on the table.

**Status: closed, no-go (2026-09-12) — will not be built as currently scoped.** Outreach was sent to storiesig.info and imginn.com mid-to-late August 2026; neither ever responded (4+ weeks of silence). A drafted storiesig.info follow-up nudge was never sent — the user chose to record a no-go decision rather than nudge further, mirroring Story 3.4b's own closure. mollygram.com was never contacted (deprioritized — wrong shape, single-item downloader not a per-account feed). See the full story file (`_bmad-output/implementation-artifacts/3-4c-explore-whitelisted-access-with-instagram-viewer-sites.md`) for the outreach email drafts, idea-protection guidance, and the closure record. Reopen only on a new, explicit decision (e.g. an unprompted vendor reply).

**Note (2026-08-09, added via `bmad-create-story` while drafting Story 3.4b):** During Story 3.4's research, `storiesig.info`'s own API FAQ was found to explicitly invite contact for official API access ("To get access or get more information contact us at [email]") — a materially different, lower-risk path than the CAPTCHA-gated unauthorized access already rejected during Story 3.4's creation, since sanctioned access sidesteps that site's own anti-automation Terms of Use rather than violating them. `mollygram.com`'s Terms of Service were also found to contain no explicit scraping/API/commercial-use prohibition, but the site is a single-item story/post downloader, not a persistent per-account post feed — even fully sanctioned access likely doesn't fit this pipeline's actual need (confirmed during Story 3.4's own research). Positioned as a lettered suffix off Story 3.4 (this feature area's originating story), matching Story 3.4b's precedent, since it is exploratory and not yet a confirmed, buildable requirement — and specifically because pursuing it risks revealing the product's AI-extraction concept to a vendor who already sits on the raw data source, a competitive consideration the outreach draft is written to account for (see the story file's "What Not to Disclose" section).

**Amendment (2026-08-09, added via `bmad-create-story` at the user's request):** Added `imginn.com` as a third outreach candidate. A direct fetch during Story 3.4's creation returned `403 Forbidden`, but the user separately retrieved the site's public FAQ/About/Privacy Policy content directly. Findings: `imginn.com` is the correct shape (a per-username profile/post viewer, unlike `mollygram.com`), but has **no advertised developer/partnership channel** (unlike `storiesig.info`) — only a generic Privacy Policy contact address (`imginn.com@gmail.com`) scoped to privacy/content-removal requests. Their own "About" text states they operate by calling "the instagram public API" (Instagram's own unofficial/undocumented API), meaning even sanctioned access from them sits one layer removed from a fully clean source. Outreach to them is accordingly framed as a cold business inquiry with lower expected reply odds than `storiesig.info`'s explicit invitation, not an equally-likely-to-succeed third option.

**Depends on:** Story 3.4.

### Story 3.4d: Per-use-case Apify actor selection and sync-path timeout handling

**As a** system,
**I want** the on-demand (synchronous, user-facing) scraper paths to use whichever actor — official or third-party — gives the best real-world outcome for the current app-funded key, with an explicit bounded timeout, distinct from the batch path's actor choice,
**So that** a slow Apify run can't silently hang a GraphQL mutation or burn budget on a call the user has already given up on, and actor selection is driven by measured cost/reliability results rather than a single fixed choice.

**Note (2026-08-14, added via `bmad-help`/architect analysis of `docs/assets/Apify actor costing and facts.md`; corrected same day):** Two findings drove this story: (1) none of the four actors evaluated (the current `apify/instagram-api-scraper`, plus `apify/instagram-post-scraper`, `instagram-scraper/fast-instagram-post-scraper`, `sones/instagram-posts-scraper-lowcost`) publish a run-duration SLA — Apify's own store page for the current actor states runs can take "a few seconds to a few hours"; (2) two call sites are synchronous/user-facing today (`getPostByUrl` at `resolvers.ts:993`, `lookupAccountProfile` at `resolvers.ts:1429`) and only one has a local timeout (`getPostByUrl`'s hardcoded 20s). Recommendation is to pick the sync-path actor empirically (cost + latency + success rate) and add the missing timeout to `lookupAccountProfile` — the batch path (already async via Story 3.4a) is unaffected. Per user correction 2026-08-14: the app-funded key is the project owner's own account, and the owner is open to third-party/community actors there for the best available outcome, accepting Apify's Actor Terms §4.4 Creator-access exposure on their own account knowingly. This is the **inverse** of Story 3.4b's future BYOK path, which — because contributed keys would belong to individual community members, not the owner — is restricted to Apify-maintained actors only, a stricter default made on other people's behalf. See the full story file (`_bmad-output/implementation-artifacts/3-4d-per-use-case-actor-selection-and-sync-path-timeout.md`) for the cost comparison table and the Actor-Creator data-access research.

**Amendment (2026-08-14, user request):** Scope broadened to also cover `getNewestPosts`'s actor choice, since all three `ScraperAdapter` methods share one `callApifyActor` call today — a sync-path-only swap would silently change the batch path's actor too. Investigating confirmed duplicate posts are already prevented at the DB layer (`persist-scraped-post.ts`'s `onConflictDoNothing` on `postUrl`) regardless of actor, so the real batch-relevant question is cost-efficiency of each actor's newest-posts-only cutoff filter, not data correctness — does a cutoff matching zero new posts actually return/bill zero items (Story 3.4 AC4's requirement), or does the actor bill for filtered-out items like `fast-instagram-post-scraper`'s original sample hinted at? New Task 1c tests this directly across all four actors before `getNewestPosts` gets its own actor constant, decided independently from the sync-path pick.

**Amendment 2 (2026-08-14, real data — all 12 Task 1c runs complete and valid):** Two confirmed, evidence-backed bugs found, both via live Apify test calls against the real `pakuwonmall.jogja` account: (1) `apify/instagram-api-scraper` — the actor currently deployed for `getNewestPosts` in production — leaks all 3 of the account's pinned posts past its own `onlyPostsNewerThan` cutoff at every cutoff tested, including a true live zero-boundary cutoff (1 second after the account's actual newest post); (2) `sones/instagram-posts-scraper-lowcost` doesn't filter server-side at all — it returns items explicitly flagged `"is_newer_than_cutoff": false` in its own JSON regardless of cutoff. Both are disqualified for `getNewestPosts`. **`apify/instagram-post-scraper` passed every scenario cleanly (final confirmed pick)** — no pinned leak, `skipPinnedPosts: true` confirmed working, and its zero-boundary test (re-run after an initial attempt accidentally used the wrong cutoff) returned only genuinely-new posts, correctly billed. `instagram-scraper/fast-instagram-post-scraper` remains a validated fallback for any future re-evaluation — correct on returned data in every scenario, but bills a nonzero "Processing Fee" even when it correctly returns 0 items. Full breakdown in the story file's Dev Notes "Task 1c Conclusions" and the `3-4d-task1c-runs/` directory (one file per run, real pasted Apify output).

**Amendment 3 (2026-08-15, real data — all 8 Task 1b runs complete):** Task 1b was narrowed twice on user direction — first from a 4-actor sweep to the 2 actors actually capable of `getPostByUrl` (`sones`/`fast-instagram-post-scraper` explicitly reject post/reel/story URLs per their own input schemas), then from "3x-repeat the same valid input" to "test valid vs. invalid input" for both `getPostByUrl` and `lookupAccountProfile`. That second change surfaced a major, **actor-agnostic correctness bug**: querying a genuinely invalid post URL or a garbled account handle does not return an empty result from either `apify/instagram-api-scraper` or `apify/instagram-post-scraper` — it returns a truthy 1-item array shaped `{"error": "not_found", "errorDescription": "Post does not exist"}`, identical across both actors and both methods. The adapter's existing `items.length === 0` check never catches this. Traced the consequence directly: `getPostByUrl` silently returns an empty-content "post" instead of failing; `lookupAccountProfile` is worse, fabricating a fully plausible profile (`displayName`/`username` both equal to the invalid handle itself) that causes `castVote` to silently insert a real `SocialMediaAccountProfile` row for a nonexistent Instagram account, with the mutation reporting success. On the (secondary) actor-pick question itself: both actors work correctly on valid input; `apify/instagram-post-scraper` is faster and cheaper per item, consistent with Task 1c's direction. Full breakdown in the story file's Dev Notes "Task 1b Conclusions" and the `3-4d-task1b-runs/` directory.

**Amendment 4 (2026-08-15, Sprint Change Proposal):** Amendment 3's not-found-detection bug is confirmed to already affect production — Story 6.1a ships `review` status with the exact silent-fabrication failure mode (see Story 3.4e). Given its severity (live data-integrity defect) versus the rest of this story's scope (cost/reliability optimization, no urgency), the fix — originally scoped here as AC6/Task 6 — is **split out to a new Story 3.4e** so it can go through `bmad-create-story`/`bmad-dev-story` independently and fast, without waiting on this story's broader actor-selection work. AC6 and Task 6 are removed from this story's active scope; see Story 3.4e for the carried-forward AC/Task content. This story's remaining scope (AC1-5, Tasks 1-5) is unaffected.

**Depends on:** Story 3.4.

### Story 3.4e: Fix not-found detection in the Instagram scraper adapter

**As a** system,
**I want** `getPostByUrl` and `lookupAccountProfile` to correctly detect a nonexistent post/account instead of treating Apify's `{"error": "not_found", ...}` response as valid data,
**So that** `castVote`-by-handle (Story 6.1a) stops silently creating fake `SocialMediaAccountProfile` rows for garbage handles, and manual post-extraction stops passing empty-content posts into the Gemini extraction pipeline.

**Split off Story 3.4d (Sprint Change Proposal, 2026-08-15)** — see that story's Amendment 4. Carries forward 3.4d's AC6 and Task 6 verbatim as this story's own scope, plus Story 3.3c's companion contract-note amendment (same date) as supporting context, not additional scope here.

**Acceptance Criteria:**

1.  **Given** `getPostByUrl` calls the Instagram actor and receives a response, **when** the returned item is shaped `{"error": "...", "errorDescription": "..."}` (confirmed real shape: `{"url": ..., "username": ..., "error": "not_found", "errorDescription": "Post does not exist"}`, `3-4d-task1b-runs/run-02` and `run-04`), **then** the adapter treats this as not-found and returns `null` — in addition to, not instead of, the existing `items.length === 0` check — so [resolvers.ts:994](apps/backend/src/schema/resolvers.ts#L994)'s `if (!scrapedPost) return SCRAPE_FAILED` fires correctly instead of receiving a hollow `ScrapedPost` with empty content.
2.  **And** `lookupAccountProfile` applies the identical `item.error` check, returning `null` — confirmed real shape identical across both methods (`3-4d-task1b-runs/run-06`, `run-08`) — so [resolvers.ts:1434](apps/backend/src/schema/resolvers.ts#L1434)'s `if (!lookupResult) throw 'not found'` fires correctly instead of `castVote` silently inserting a fabricated `SocialMediaAccountProfile` row (`displayName`/`username`/`accountId` all resolving to the invalid handle itself, per the traced fallback-chain bug).
3.  **And**, as a fallback for the case where a future actor signals failure without an explicit `error` field, an item is also treated as not-found when it lacks the fields a real result must have: absence of both `item.caption` and `item.timestamp` for a post; absence of both `item.fullName` and `item.biography` for a profile.
4.  **And** `instagram-adapter.test.ts` gains fixture-based test cases using the exact real error shape captured in `3-4d-task1b-runs/run-02`, `-04`, `-06`, `-08`, asserting both `getPostByUrl` and `lookupAccountProfile` return `null` for this shape — not a truthy garbage result.
5.  **And** this story does not touch the Twitter/X stub adapter (still throws not-implemented) — Story 3.3c's companion amendment documents the expectation for whenever a real Twitter/X adapter is eventually built, this story only fixes the shipped Instagram adapter.

**Priority note:** elevated above normal backlog ordering — this is a confirmed, already-live data-integrity defect (Story 6.1a, `review` status), not a future risk. Small, well-scoped, already fully specified from real test evidence — a strong candidate for `bmad-quick-dev` ahead of, or instead of, the standard `bmad-create-story`/`bmad-dev-story` cycle, at the implementer's discretion.

**Depends on:** Story 3.4 (concrete `instagram-adapter.ts` this story fixes), Story 3.3c (contract-note amendment, informational).

### Story 3.4f: Fix missing Lambda timeouts and extend async job handling to Apify's long-running scrape paths

**As a** system,
**I want** (a) `apiLambda` and `scraperLambda` to have explicit, correctly-sized execution timeouts instead of silently inheriting AWS's 3-second default, and (b) Apify calls behind `getNewestPosts` (the scheduled-batch fallback path, Story 3.4a AC4, and the new-account-subscription backfill path, Story 3.4 AC6) to use the same async job-trigger + webhook + stale-job-sweep pattern Story 3.4a built for Bright Data — rather than blocking a Lambda invocation on a call Apify's own actor page states can take "a few seconds to a few hours",
**So that** neither Lambda is ever silently killed mid-scrape by an unconfigured default timeout, and a long Apify run for the batch-fallback or new-account-backfill role isn't also capped by Lambda's own hard 900-second ceiling.

**Acceptance Criteria (draft — to be fully detailed when this story is created):**

1.  **Given** `apps/infrastructure/lib/festgrid-backend-stack.ts`'s `sharedLambdaProps` (confirmed via direct read to set no `timeout` property, and no individual Lambda definition overrides it either — all four Lambdas, `apiLambda`/`scraperLambda`/`aiProcessorLambda`/`ingestorLambda`, currently inherit AWS Lambda's undocumented-in-CDK 3-second default), **when** this story ships, **then** `apiLambda` and `scraperLambda` each get an explicit, correctly-sized timeout — `apiLambda`'s bounded below API Gateway's own hard 29-second integration ceiling (matching Story 3.4d's already-bounded synchronous `getPostByUrl`/`lookupAccountProfile` timeouts); `scraperLambda`'s sized to comfortably cover its SQS-batch-processing work, up to (but never exceeding) Lambda's absolute 900-second ceiling.
2.  **And** a decision is made and recorded on whether `aiProcessorLambda`/`ingestorLambda`'s identical missing-timeout gap is folded into this story or tracked as a separate immediate fix — same root-cause bug, confirmed via the same direct read, but outside this story's own investigation trigger (the scraper/Apify pipeline).
3.  **And** `getNewestPosts` calls made via the Apify vendor path are triggered as an async Apify actor run with an ad-hoc webhook attached at trigger time (Apify's documented `webhooks` query parameter — a base64-encoded JSON array of `{eventTypes, requestUrl}` — confirmed directly against Apify's own API docs during this story's creation) rather than a single blocking call, mirroring Story 3.4a's Bright Data trigger-then-webhook shape as closely as the two vendors' actual APIs allow.
4.  **And** the existing `L_Webhook` Lambda/API Gateway route (Story 3.4a) gains a second sibling route, `POST /webhooks/apify`, whose handler resolves the incoming run against a pending-job record (schema approach — generalizing Story 3.4a's `brightdata_pending_jobs` table into a vendor-keyed shape vs. a new dedicated table — to be decided during this story's own creation) and, on a valid match, fetches the completed run's dataset (`GET /v2/actor-runs/{runId}` for `defaultDatasetId`, confirmed directly against Apify's API docs, then the existing dataset-items fetch already used elsewhere) and persists via the same shared processing path Story 3.4a's webhook handler uses.
5.  **And** the existing hourly stale-job sweep (Story 3.4a, Task 8) is extended to also recover an Apify job whose webhook was never received — polling `GET /v2/actor-runs/{runId}` directly (status values `READY`/`RUNNING`/`SUCCEEDED`/`FAILED`/`TIMING-OUT`/`TIMED-OUT`/`ABORTING`/`ABORTED`, confirmed via Apify's own API docs) rather than assuming a lost webhook means a lost job — consistent with Story 3.4a's own poll-before-fallback design.
6.  **And** `getPostByUrl` and `lookupAccountProfile` (the vote-check and manual-extraction sync paths, Story 3.4d) remain synchronous and unaffected by this story — the async treatment here applies only to the `getNewestPosts` role, matching the user's explicit scoping: Apify stays synchronous for account-check-at-vote-time and at subscribe-time's initial validation, and only gets "the same long process but different mechanism" treatment for the scheduled-batch/new-account-backfill role.
7.  **And** a failure in the Apify webhook path or sweep-recovery path is caught and logged per-job without failing the Lambda invocation for other jobs in the same run — matching Story 3.4/3.4a's established per-item isolation precedent.

**Note (2026-08-17, added via `bmad-correct-course`, discovered while investigating the user's scheduled-batch-duration question):** Confirmed directly against `apps/infrastructure/lib/festgrid-backend-stack.ts` that `sharedLambdaProps` (and every individual Lambda definition) sets no `timeout` property anywhere in the stack — all four Lambdas silently inherit AWS Lambda's 3-second default, since CDK's `NodejsFunctionProps` supplies no default of its own. This alone would already prevent any real Apify or downstream GraphQL call from completing successfully in production today, independent of the async-job-handling question below — the more urgent half of this story. Separately, confirmed directly against Apify's own API documentation that ad-hoc per-run webhooks are supported via a `webhooks` query parameter at actor-run-trigger time, and that a run's status/dataset can be polled independently via `GET /v2/actor-runs/{runId}` — establishing the same async-job-trigger + webhook + poll-based-sweep-recovery pattern Story 3.4a built for Bright Data is technically available for Apify too. This directly answers the user's question/decision: *"apify -> scheduled batch, check profile when doing vote, and when subscribing an account. for scheduled batch we would have same long process but different mechanism."* Exact Apify webhook payload field names (whether the default `{{resource}}` payload template directly exposes `runId`/`defaultDatasetId` without a custom `payloadTemplate`) were not verified against a live authenticated call during this story's creation — tracked as the same class of residual, accepted-low-risk unknown as Story 3.4a's own "Bright Data API Facts" caveat, to confirm during implementation.

**Depends on:** Story 3.4 (the `getNewestPosts` call site this modifies), Story 3.4a (the webhook Lambda/route, pending-jobs pattern, and stale-job sweep this story extends rather than duplicates), Story 3.4d (the sync-path timeout handling this story leaves unaffected, AC6).

### Story 3.4g: Validate scraped posts from Apify and Bright Data with an AJV schema

**As a** system,
**I want** every `ScrapedPost`-shaped object produced by both vendor paths (Apify's `mapApifyItemToScrapedPost`, and Bright Data's `processBrightDataResult` field-mapping) validated against a shared AJV schema before it reaches `persistScrapedPost`,
**So that** malformed or incomplete scraper output from either vendor is caught and dropped at the boundary instead of silently flowing into persistence and downstream AI extraction.

**Added 2026-08-18 via `bmad-create-story` (user-identified compliance gap, not a Gate 1/2/3 finding):** `project-context.md`'s "Runtime Schema Validation" rule ("All data entering the system from external sources (APIs, scrapers) must be validated at the point of entry with Zod (frontend) or AJV (backend)") is already honored for the Gemini AI-extraction path (`extracted-event.schema.ts`, `process-ai-job.ts`) but was never implemented for either scraper vendor path — `mapApifyItemToScrapedPost` (`instagram-adapter.ts:84-95`) and `processBrightDataResult` (`process-brightdata-result.ts:12-39`, Story 3.4a) both only do defensive `||`-fallback field extraction, no schema check. Originally scoped to Apify only; expanded to Bright Data during story creation once the same gap was confirmed there, alongside two pre-existing bugs on that path (a broken `persistScrapedPost` import in two files, confirmed via `tsc`, and a `Date`-vs-`string` mismatch on `publishedAt`) that this story's validation work directly surfaces and fixes. Full detail in the story file (`_bmad-output/implementation-artifacts/3-4g-validate-scraped-posts-from-apify-and-brightdata-with-ajv-schema.md`).

**Acceptance Criteria:**

1.  A new `apps/backend/src/validation/scraped-post.schema.ts` exports an AJV `JSONSchemaType<ScrapedPost>` schema (`content`/`postUrl`/`publishedAt` required; `imageUrl`/`originalPostUrl` optional `nullable: true`; `additionalProperties: false`), mirroring `extracted-event.schema.ts`'s convention.
2.  `mapApifyItemToScrapedPost` validates its constructed object against this schema before returning, and its return type changes to `ScrapedPost | null`, logging AJV `.errors` on failure.
3.  All three call sites of `mapApifyItemToScrapedPost` (`getPostByUrl`, `getNewestPosts`, and `processApifyAsyncResult`) correctly handle the new `null` outcome — passing it through, filtering it out of a batch, or explicitly skipping it, respectively — without otherwise changing control flow or `recordProviderUsage` semantics.
4.  `processBrightDataResult` validates its constructed candidate object against the same shared schema before calling `persistScrapedPost`, logging and skipping (matching its existing `if (!postUrl)` skip pattern) on failure.
5.  `instagram-adapter.test.ts` and `process-apify-async-result.test.ts` gain valid/invalid-item test cases; a new `process-brightdata-result.test.ts` (none exists today) covers a valid record and an AJV-invalid record.
6.  The broken `persistScrapedPost` relative import (`./persist-scraped-post.js`, which does not exist — confirmed via `tsc`'s `TS2307`) in both `process-apify-async-result.ts` and `process-brightdata-result.ts` is fixed to `../posts/persist-scraped-post.js`, matching `process-scrape-job.ts`'s already-correct import.
7.  `processBrightDataResult`'s `publishedAt` is passed to `persistScrapedPost` as an ISO string (not a `Date` object), matching `PersistScrapedPostParams.publishedAt: string` and the new schema's `publishedAt: string` check.

**Depends on:** Story 3.4 (the `instagram-adapter.ts` this story modifies), Story 3.4a (the Bright Data path this story modifies), Story 3.4f (`processApifyAsyncResult`, the third Apify call site this story updates), Story 0.11 (the `compileValidator`/AJV foundation this story reuses as-is).

### Story 3.4h: Capture and surface data format anomalies from scraper vendors

**As a** platform operator and content moderator,
**I want** AJV validation failures detected by Story 3-4g to be captured, persisted, and surfaced in a daily digest email with full context,
**So that** I can investigate data quality issues from scraper vendors, reprocess failed payloads with historical parser versions, and track data anomalies over time without losing context when validation gates drop invalid data.

**Acceptance Criteria:**

1.  When Story 3-4g's AJV validation fails in any scraper path (Apify, Bright Data, or Gemini extraction), the malformed payload is captured with full context — raw JSON, validation error, scraper vendor, account ID, post URL, timestamp, and parser version — and persisted to a new `unprocessed_scraper_payloads` table before being discarded.
2.  A new `parser_version_registry` table tracks all historical parser versions ever deployed, with semantic version strings, deployment timestamps, and active status flags.
3.  A user-configurable retention TTL (`UNPROCESSED_PAYLOAD_RETENTION_DAYS`, default 30 days) determines when payloads auto-delete via a daily Lambda (02:00 UTC).
4.  A GraphQL query `queryUnprocessedPayloads(filters: {source, vendor, createdAfter, createdBefore}, cursor, limit)` returns paginated, filterable payloads — raw JSON + error + context, untruncated — for Story 3-4i's moderator UI to consume.
5.  A GraphQL mutation `reprocessPayload(payloadId: ID!, parserVersion: String!): ReprocessResult!` enqueues a stored payload to the `AIProcessingQueue` with the selected parser version, returning a tracking ID or status — moderators can choose from any historical parser version available in `parser_version_registry`.
6.  A daily digest email (08:00 UTC) is sent to all moderators summarizing anomalies grouped by source (Apify, Bright Data, Gemini), with sample error messages and a link to the moderator dashboard (Story 3-4i).
7.  A GraphQL mutation `deleteUnprocessedPayload(payloadId: ID!)` allows moderators to manually soft-delete a payload from the retention queue.
8.  All mutations are `requireModerator`-gated; the query is also `requireModerator`-scoped.

**Note (2026-08-18, added via `bmad-create-story` as user-identified follow-up to Story 3-4g):** Story 3-4g detects validation failures and drops invalid payloads; this story captures those failures before they're lost, persists them with parser versioning infrastructure, and enables moderator-driven investigation and recovery. Separated from Story 3-4g to keep validation focused on detection, and from Story 3-4i to keep infrastructure separate from moderator UI. Full detail in the story file (`_bmad-output/implementation-artifacts/3-4h-capture-and-surface-data-format-anomalies.md`).

**Amendment (2026-08-18, user clarification during story creation):** Parser versioning is full-featured — moderators can select *any* historical parser version when re-processing, not just the current one. Re-processing enqueues asynchronously (does not block the moderator action). Retention TTL is user-configurable via environment variable.

**Depends on:** Story 3-4g (validation detection), Story 3.5 (AIProcessingQueue for enqueue), Story 0.15 (email adapter for daily digest), Story 4.7a (moderator auth).

### Story 3.4i: Moderator unprocessed-payload browser and re-processing UI

**As a** content moderator,
**I want** a dedicated page in the moderator tools to browse unprocessed payloads captured by Story 3-4h, filter by anomaly source and date, select a parser version, and trigger re-processing,
**So that** I can investigate data quality issues and recover failed extractions without developer intervention.

**Acceptance Criteria:**

1.  A new route `/moderator/unprocessed-payloads` displays a filterable, paginated list of unprocessed payloads (via the `queryUnprocessedPayloads` query from Story 3-4h).
2.  Filters include: source (Apify / Bright Data / Gemini), vendor (Instagram, etc.), date range (createdAfter/createdBefore), and sort order (newest/oldest).
3.  Each payload item in the list shows: timestamp, source/vendor, account ID, post URL, validation error message (one-line summary), and action buttons.
4.  Clicking an item expands to show the raw JSON payload (untruncated) and full error details in a monospace, read-only display.
5.  A dropdown on each payload allows selecting a parser version from all available historical versions in `parser_version_registry` (fetched via GraphQL).
6.  A "Reprocess" button triggers the `reprocessPayload` mutation (Story 3-4h) with the selected parser version, enqueuing the payload asynchronously and showing a toast confirmation.
7.  A "Delete" button soft-deletes the payload via `deleteUnprocessedPayload` (Story 3-4h).
8.  An empty state message is shown when no payloads exist or all are filtered out.
9.  This page is separate from Story 4.7's moderator-items-page (which owns reports and default-location changes).

**Note (2026-08-18, user decision during story creation):** This story owns the entire moderator page for unprocessed payloads, separate from Story 4.7. It consumes the GraphQL queries and mutations built by Story 3-4h. Positioned as a UI-only story, with no backend changes beyond Story 3-4h's infrastructure.

**Depends on:** Story 3-4h (backend mutations/queries), Story 4.7a (moderator route guard).

### Story 3.4j: Capture scraper actor-run audit trail and enable replay-by-run-ID

**As a** platform operator and content moderator,
**I want** every Apify/Bright Data actor run (sync or async, succeeded or failed) recorded with its raw input and raw output, and a way to replay a specific run by its run ID without re-scraping,
**So that** I can diagnose silent scraping failures (e.g. a run that reports success upstream but persists zero posts) and recover the lost data by re-processing the vendor's already-fetched output, instead of burning scraper quota on a redundant re-scrape.

**Acceptance Criteria:**

1.  Every Apify actor call — synchronous (`callApifyActor`, used by on-demand/batch `getNewestPosts`/`getPostByUrl`/`lookupAccountProfile`) or asynchronous (the webhook-polled tier) — writes a row to a new `scraper_actor_runs` table on completion, capturing vendor, trigger mode, account/profile, run ID, status, raw input, raw output, item count, and error message.
2.  The same capture applies to Bright Data, at both trigger time and result time (webhook and stale-job-sweep resolution).
3.  `rawInput`/`rawOutput` are stored as unconstrained JSONB with no fixed shape, since vendor actor output can change field names across versions outside this app's control — distinct from Story 3-4h's `parserVersionRegistry`, which versions FestGrid's own parsing code, not the vendor's wire format.
4.  Audit-row writes never fail or block the underlying scrape/webhook/sweep operation.
5.  A `requireModerator`-gated GraphQL query `queryActorRuns(filters, first, after): ActorRunConnection!` returns a cursor-paginated, filterable (vendor, status, account, date range) list of runs, reusing Story 3-4h's cursor/edge/pageInfo shape.
6.  A `requireModerator`-gated GraphQL mutation `replayActorRun(actorRunId: ID!): ReplayActorRunResult!` reuses the run's stored output when present (no vendor API call), or fetches it fresh by run ID when the run was recorded but never resolved, then re-persists through the existing (already idempotent) post-persistence pipeline — returning `{ success, postsPersisted, message }` synchronously, not a placeholder queue ID.
7.  Replaying a run twice is safe — persistence is dedup-on-`postUrl`, so a second replay reports `0` new posts rather than erroring.
8.  `scraper_actor_runs` is excluded from the AD-8 soft-delete convention (immutable audit log, same rationale as `Schedule`/`Post`/`GeolocationCache`).

**Note (2026-08-19, added via `bmad-create-story` as user-identified follow-up during investigation of a production scraping bug):** A `/bmad-help` investigation traced a "no posts appearing after a scrape run" report to a confirmed, separate bug (`persist-scraped-post.ts` never sets the NOT NULL `posts.platform` column — tracked outside BMad story ceremony as a `bmad-quick-dev` fix, not this story's deliverable). That investigation also found the codebase has **no record at all** of any scraper actor run's input/output today — neither vendor's sync or async tier persists anything beyond a bare `runId`/`snapshotId` in the narrowly-scoped `apifyPendingJobs`/`brightdataPendingJobs` webhook-coordination tables. This story (and its UI counterpart, 3-4k) closes that gap. A new unified table (rather than extending the two existing pending-job tables) was chosen deliberately: the synchronous Apify tier — the one actually implicated in the reported bug — never creates a row in `apifyPendingJobs` at all, so extending it would leave that tier uncovered; see the story file's Dev Notes for full evidence.

**Depends on:** Story 3.4 (existing scrape pipeline), Story 3-4a (Bright Data async tier), Story 3-4d (async job handling), Story 3-4h (precedent for JSON-payload capture pattern, not a hard dependency).

### Story 3.4k: Moderator actor-run browser and replay UI

**As a** content moderator,
**I want** a dedicated page in the moderator tools to browse every scraper actor run (Apify and Bright Data, sync and async, any status), inspect its raw input/output, and replay a specific run by ID,
**So that** I can investigate scraping failures — including runs that reported success but produced no posts — and recover the data without developer intervention or re-scraping.

**Acceptance Criteria:**

1.  A new route `/moderator/actor-runs` displays a filterable, paginated list of actor runs (via `queryActorRuns` from Story 3-4j), newest-first by default.
2.  Filters: vendor (Apify/Bright Data), status, date range, account/profile.
3.  Each run shows: timestamp, vendor badge, trigger-mode badge, account, run ID, status badge, item count.
4.  Clicking a run expands raw `rawInput`/`rawOutput` JSON in a new shared `RawJsonViewer` component (extracted to `packages/ui` — see Note) plus any error message.
5.  A "Replay" button calls `replayActorRun` (Story 3-4j) with a blocking loader and a success/error toast reporting `postsPersisted`. Available on any run regardless of stored status, since the primary recovery scenario (success reported, zero posts persisted) looks identical to a normal successful run at this table's level.
6.  An empty state is shown when no runs exist or all are filtered out.
7.  Gated by Story 4.7a's `useRequireModerator()`.
8.  A new entry is added to `profileMenuEntries` (`packages/ui`) so the page is reachable from the user menu.
9.  All copy sourced through next-intl (en/id).

**Note (2026-08-19, user decision during story creation):** Split from Story 3-4j following the exact 3-4h/3-4i backend/frontend precedent. A dedicated `RawJsonViewer` component is extracted to `packages/ui` in this story (not left inline as Story 3-4i's own raw-JSON display was) because this is now a second, independent consumer of the identical capability — genuine reuse evidence rather than speculative extraction. Full detail in the story file (`_bmad-output/implementation-artifacts/3-4k-moderator-actor-run-browser-and-replay-ui.md`).

**Depends on:** Story 3-4j (backend contracts), Story 4.7a (moderator route guard).

### Story 3.4n: Filter scraped accounts by type (organizer/venue/event only)

**As a** platform operator,
**I want** scraping to exclude personal attendee accounts and curator/local-guide accounts,
**So that** FestDaily never processes public posts from individuals outside the narrow "official event account" scope the platform's legitimate-interest legal position depends on.

**Acceptance Criteria:**

*   **Given** `getBatchScrapeTargets()` (Story 3.4) selects accounts with ≥1 active subscriber, **when** a `SocialMediaAccountProfile` is newly created (at subscribe time, Story 3.2) or considered for the scheduled batch, **then** it is checked against a new `accountType` classification (`ORGANIZER_VENUE_EVENT | PERSONAL | CURATOR_GUIDE`, new column) and only `ORGANIZER_VENUE_EVENT` accounts are scraped.
*   **And** the classification runs once, at subscribe time (mirroring the existing Default Location AI-inference trigger, Story 3.4m), using a dedicated Gemini prompt against the account's bio/description/recent post captions — not a per-post check.
*   **And** an account classified `PERSONAL` or `CURATOR_GUIDE` is still allowed to exist as a `SocialMediaAccountProfile` row (a user can still subscribe to it in the UI) but is permanently excluded from every scrape trigger (scheduled batch, subscribe-time immediate scrape, on-demand manual trigger, Bright Data recovery sweep) — mirroring Story 5.4's existing "inactive account" warning pattern, a similar "excluded account" indicator should be shown to the subscriber (left to `bmad-create-story` to resolve against that precedent).
*   **And** a low-confidence classification (below a defined threshold) is flagged for moderator review rather than silently defaulting to either inclusion or exclusion — moderator review follows the existing `DefaultLocationChangeRequest`-style `AWAITING_APPROVAL` pattern (Story 3.4m/4.14).

**Note (2026-09-02, added via `bmad-correct-course`, `sprint-change-proposal-2026-09-02.md`):** Surfaced by the minimization doc (`monetization-plans/scraping-extraction-display-rules-2026-09-02.md` §1.3, §2.8) as a direct, unaddressed gap against the legal doc's hybrid-transition-model prerequisite #1. No classification step exists anywhere in the scraping pipeline today (confirmed via code read of `getBatchScrapeTargets()`). Positioned as a lettered suffix off Story 3.4 (the scraping-target-selection story family) since it's a precondition on scrape-target selection, not on extraction.

**Amendment (2026-09-03, added via `bmad-create-story`):** This story's own creation found a real contradiction in the AC text above and resolved it with the user via `AskUserQuestion` — the as-written ACs are superseded by the full story file, not this summary, but in brief: (1) classification runs **before** the first scrape (bio/username/displayName/`businessCategoryName` only — no post captions exist yet at subscribe time, so AC2's "mirror 3.4m's post-metadata trigger" as literally written is structurally incompatible with AC3's "excluded from the subscribe-time immediate scrape"); (2) `CURATOR_GUIDE` is **not** permanently excluded as AC3 originally stated — the user clarified curator accounts should eventually be scraped, just never with durable image storage or displayed/retained captions, a minimization pipeline split into new Story 3.4o since it doesn't exist yet and touches image storage/display code well beyond this story's own scope; until 3.4o ships, `CURATOR_GUIDE` is held back exactly like `PERSONAL`, never scraped without those protections; (3) a low-confidence/`AWAITING_APPROVAL` classification is treated as excluded (same as `PERSONAL`) while pending, never scraped optimistically; (4) legacy `SocialMediaAccountProfile` rows predating this story are explicitly **not** backfill-classified (user's explicit choice, accepted gap — `accountType`/`accountTypeStatus` stay `NULL` and are treated as an implicit allow, unchanged behavior); (5) the moderator review surface for `AWAITING_APPROVAL` accounts also doesn't fit the existing `/moderator/items` (Story 4.7) shape and is split into new Story 4.7c. See `_bmad-output/implementation-artifacts/3-4n-filter-scraped-accounts-by-type-organizer-venue-event-only.md` for the full, authoritative AC/task/Dev Notes detail — this epics.md entry is retained for FR traceability, not as the current spec.

**Depends on:** Story 3.2, Story 3.4, Story 3.4m (AI-inference trigger pattern).

**Amendment (2026-10-01, `bmad-correct-course`, `sprint-change-proposal-2026-10-01-multi-event-posts.md`):** `accountType` also feeds multi-event handling (Story 3.6s/3.6v): an event extracted from a `CURATOR_GUIDE` post is created as `detail_level = 'stub'`, and a `CURATOR_GUIDE` post is demoted in primary-post selection against an `ORGANIZER_VENUE_EVENT` post. No change to this story's own ACs.

### Story 3.4o: Minimize stored/displayed data for curator/guide-sourced posts

**As a** platform operator,
**I want** posts scraped from `CURATOR_GUIDE`-classified accounts to never have their images durably stored or their captions displayed/retained in the app, while still allowing event extraction from them,
**So that** the platform can responsibly scrape curator/local-guide accounts (which republish others' event content, not their own) without over-collecting or over-displaying data that account doesn't have a legitimate-interest basis to have redistributed in the first place.

**Acceptance Criteria:**

*   **Given** a post is scraped from an account classified `accountType = 'CURATOR_GUIDE'` (Story 3.4n), **when** the post reaches Story 3.6e's image re-hosting step, **then** the durable re-host is skipped — `durableImageUrl` stays `null` for that post, exactly as it already does for a post that fails extraction — and the transient, short-lived source CDN URL is what's used until it expires (this story must confirm whether that's an acceptable end-state for `CURATOR_GUIDE`-sourced events, or whether a different, non-durable-but-longer-lived handling is needed — left for this story's own `bmad-create-story` pass to resolve, not decided here).
*   **And** a `CURATOR_GUIDE`-sourced post's caption is used as normal for Gemini event extraction (Story 3.6) but is never displayed anywhere in the app (event detail, manual post selection preview, or any other surface that currently renders raw post `content`) — this story must inventory every such display surface, not assume a single one.
*   **And** once a `CURATOR_GUIDE`-sourced post reaches a terminal extraction state (successfully extracted, or rejected/exhausted retries), its `posts.content` (caption) is cleared/nulled — this story must define the exact trigger point and confirm nothing downstream (moderator tooling, audit trails, re-extraction retry logic) still needs the raw caption after that point.
*   **And** once this story ships, Story 3.4n's scrape-gate for `CURATOR_GUIDE` accounts (currently "excluded, same as `PERSONAL`") is flipped to allow scraping — this story includes that gate flip, not a separate follow-up.
*   **And** this story's design must account for Story 3.6g/3.6h's separate, not-yet-built image-storage opt-in flag (moderator-granted consent for a specific account) — clarify whether `CURATOR_GUIDE` accounts are structurally incapable of that opt-in (never durably stored, full stop) or whether opt-in could someday override the `CURATOR_GUIDE` default; left to this story's own creation to resolve with the user, not assumed here.

**Note (2026-09-03, added via `bmad-create-story` during Story 3.4n's creation):** Story 3.4n's own creation found that "curator accounts can be scraped, just not with durable images or displayed captions" (the user's clarified policy, superseding 3.4n's original all-curator-accounts-excluded draft) requires a minimization mechanism that doesn't exist anywhere in the codebase today, and that spans image re-hosting (Story 3.6e) and multiple post/event display surfaces — well beyond 3.4n's own "which accounts do we scrape" scope. Confirmed via `AskUserQuestion`: `CURATOR_GUIDE` accounts are held back from scraping entirely (same as `PERSONAL`) until this story ships, so there is never a window where one is scraped without these protections. Positioned as a lettered suffix directly off Story 3.4n (`story-split-gate.md`'s "single-story split" numbering rule — 3.4n's own creation is what surfaced this gap).

**Amendment (2026-09-03, added via `bmad-create-story` during this story's own creation):** The AC list above is superseded by the full story file, not this summary — in brief: (1) AC1's "acceptable end-state" question is resolved as **opt-in overrides the default** — a moderator can opt a specific `CURATOR_GUIDE` account into durable image storage via Story 3.6g's `setImageStorageOptIn` mutation, scoped to image storage only (never to caption display/clearing); this makes Story 3.6g a genuine new dependency of this story (added below), not just 3.6e/3.6/3.4n, since `isImageStorageOptedIn` doesn't exist in the schema yet; (2) AC3's terminal-state trigger point is defined as exactly the two existing `markPostExtractedSeam` call sites in `process-ai-job.ts` — a third code path (Gemini response fails validation) never reaches `isExtracted: true` under the pipeline's own pre-existing, deliberate design (confirmed via Story 3.6's own Dev Notes: a non-retryable skip-and-log with no existing re-selection mechanism), so it's an accepted, documented gap, not a blocker; (3) AC2's downstream-caption-consumer audit found a real conflict with the existing "AI-assisted correction" flow (`extractEventDataFromUrl`, reads `posts.content` directly for re-extraction) — resolved as an accepted limitation, enforced by hiding the correction trigger for `CURATOR_GUIDE`-sourced events **and** guarding the resolver itself against a null caption. This story's own Data Type Compatibility audit also found `posts.content`'s `NOT NULL` constraint and `extraction.graphql`'s `Post.content: String!` both need to become nullable — neither was anticipated by the original AC text. All three tradeoffs were resolved with the user via `AskUserQuestion`. See `_bmad-output/implementation-artifacts/3-4o-minimize-stored-displayed-data-for-curator-guide-sourced-posts.md` for full detail.

**Depends on:** Story 3.4n, Story 3.6e, Story 3.6, Story 3.6g (image-storage opt-in flag — added 2026-09-03; AC1/AC5's opt-in override needs its `isImageStorageOptedIn` column, which doesn't exist until 3.6g ships).

**Amendment (2026-10-01, `bmad-correct-course`, `sprint-change-proposal-2026-10-01-multi-event-posts.md`):** Because `posts.content` is nulled after a terminal extraction state for `CURATOR_GUIDE` posts, Story 3.6s must capture each extracted event's `organizerHandle` into the event at extraction time; cross-post matching (Story 3.6v) can never re-read a curator caption. A roundup-sourced stub from a non-opted-in curator account uses the transient hotlinked cover with the existing placeholder fallback (Story 3.7c). `groupingRationale` is never persisted.

### Story 3.4p: Fix daily-batch scrape-scheduling race that silently skips accounts

**As a** platform operator,
**I want** `getBatchScrapeTargets()`'s "already recently scraped" skip check to keep a real safety margin below the daily `ScraperScheduleRule`'s ~24h cadence,
**So that** a subscribed account is never silently skipped for an entire extra day (and its posts left unscraped for up to ~48h) purely because the account's own `lastScrapedAt` completion timestamp happened to land within a few hours of the next day's fixed schedule fire time.

**Acceptance Criteria:**

1.  **Given** `getBatchScrapeTargets()` selects accounts where `lastScrapedAt` is null or `< now - SCRAPE_SKIP_RECENT_HOURS`, **when** the prod `ScraperScheduleRule` (EventBridge, `rate(1 day)`, firing at a fixed wall-clock time each day) runs, **then** an account whose previous scrape completed anywhere up to several hours after the *previous* day's fixed fire time must still be selected by *this* day's fire — not excluded by a razor-thin margin against the rolling skip window.
2.  **And** the fix accounts for `lastScrapedAt` being stamped asynchronously, at webhook-completion time (`process-apify-async-result.ts`, `process-brightdata-result.ts`) — hours after the schedule actually fires, depending on vendor actor-run duration (both vendors' own job-expiry default is 180 minutes/3h, `BRIGHTDATA_JOB_TIMEOUT_MINUTES`/`APIFY_JOB_TIMEOUT_MINUTES`) — not at daily-dispatch time.
3.  **And** the chosen fix is: lower `SCRAPE_SKIP_RECENT_HOURS`'s effective value to a real safety margin well below the ~24h schedule cadence (12h, confirmed with the user) — a config-level change, not a structural redesign of the eligibility check — and pin it as an explicit CDK-wired environment variable on `scraperLambda` (today it's unset in prod, silently relying on `env.ts`'s in-code default) so the value is visible/auditable in infrastructure, not just a code fallback.
4.  **And** a regression test reproduces the exact drift scenario found in prod: an account whose `lastScrapedAt` lands within `[24h − 12h]` of the next scheduled fire time must still be included; an account scraped within the last 12h must still be excluded (no regression toward redundant same-day re-scrapes).

**Note (2026-09-03, added via `bmad-create-story` during a live production incident investigation):** Root-caused directly against prod CloudWatch logs and the production database, not from a planned epics.md draft — a real Instagram post from a subscribed account (`plazaambarrukmo`) sat unscraped for ~2 days because the account's `lastScrapedAt` (`2026-09-01 07:13:37.672 UTC`, stamped when its Apify async job's webhook landed) fell a few hundred milliseconds *after* the cutoff the very next day's batch computed (`2026-09-02 03:13:37 − 20h = 2026-09-01 07:13:37`), silently dropping the account from that day's batch of 5 targets (down from 8 the day before) with no error logged anywhere. Positioned as a lettered suffix directly off Story 3.4 (the batch-scheduling story family), matching the 3.4e/3.4f bug-fix precedent, since this is a defect in already-shipped scheduling logic, not new scope. A structural fix (tracking a per-account "scraped today" calendar-day bucket instead of a rolling hours-ago window, which would eliminate this race class entirely rather than just shrink its probability) was considered and explicitly deferred by the user in favor of the simpler margin-widening fix — see Out of Scope in the story file.

**Priority note:** live production defect causing real, ongoing data loss (missed event posts) — a strong candidate for expedited `bmad-dev-story`/`bmad-quick-dev` ahead of normal backlog ordering.

**Depends on:** Story 3.4 (the batch-scheduling logic this fixes), Story 3.4a/3.4f (the async job-trigger/webhook-completion timing this story's fix must account for).

### Story 3.4q: Fix Bright Data auth failure and alert moderators when a scraper provider goes down

**As a** platform operator,
**I want** a scraper vendor's trigger failures to be surfaced to moderators (not just swallowed to a Lambda console log nobody watches) once they persist for more than a day, and the underlying Bright Data credential fixed,
**So that** a broken vendor integration can't silently degrade 100% of scrape traffic onto a single remaining provider's budget for days without anyone noticing — the way it has been happening in prod.

**Acceptance Criteria:**

1.  **Given** `attemptBrightDataTrigger` (called first, for every Instagram target, ahead of the Apify fallback) catches any error and returns `false`, logging only via `console.error`, **when** Bright Data fails on *every* attempt across an entire day's batch run for `N` consecutive days (`N` configurable, default 2), **then** all users with `role = 'moderator'` are emailed a new templated alert — reusing the existing `send-dangerous-report-moderator-alerts.ts` moderator-query-and-email pattern, not a new alerting mechanism (CloudWatch Alarm/SNS was considered and explicitly rejected by the user in favor of extending this existing pattern).
2.  **And** once sent, the alert respects a cooldown (default 3 days, mirroring `users.lastQuotaWarningEmailSentAt`'s existing cooldown-column precedent from Story 3.10) so a still-down provider doesn't re-page moderators every single day.
3.  **And** the specific root cause already found in prod — `BRIGHTDATA_API_TOKEN` (Secrets Manager: `festgrid-brightdata-api-token-prod`) returning `401 Unauthorized` on 100% of trigger attempts since at least 2026-08-31 — is rotated/fixed as part of this story's own Definition of Done (an external, manual step against Bright Data's own dashboard; not something committed code can verify on its own, only confirm via a real successful trigger in prod afterward).
4.  **And** this story reviews (not necessarily changes) `SCRAPER_MONTHLY_BUDGET_USD`/`BRIGHTDATA_MONTHLY_BUDGET_USD` given that, while Bright Data was down, 100% of scrape volume was silently funneling through Apify's budget alone instead of being split across both providers as originally designed — deliverable is a documented sanity check of current thresholds, not a blind number change.
5.  **And** this story does not remove or weaken the existing silent-fallback-to-Apify behavior itself (a deliberate resiliency feature) — it only adds the missing observability on top of it.

**Note (2026-09-03, added via `bmad-create-story` during the same live production incident investigation as Story 3.4p):** Root-caused directly against prod CloudWatch logs: every single Bright Data trigger attempt on 2026-08-31, 2026-09-01, and 2026-09-02 (every account, every day) failed with `401 Unauthorized`; confirmed via the production database that `brightdata_pending_jobs` has zero rows ever and `scraper_provider_usage` has no `brightdata` row at all — Bright Data has likely never successfully triggered in prod. Positioned as a lettered suffix directly off Story 3.4 (the batch-scheduling story family, alongside sibling Story 3.4p), matching the 3.4e/3.4f bug-fix precedent.

**Priority note:** live production defect with zero alerting — a strong candidate for expedited `bmad-dev-story`/`bmad-quick-dev` ahead of normal backlog ordering.

**Depends on:** Story 3.4a (the `attemptBrightDataTrigger` code path this instruments), Story 3.10 (the cooldown-column pattern this reuses), the existing dangerous-report moderator-alert pattern (`send-dangerous-report-moderator-alerts.ts`).

### Story 3.4r: Fix Apify failure alerting to match Bright Data's outage observability

**As a** platform operator,
**I want** Apify's trigger/call failures to be surfaced to moderators (not just swallowed to a Lambda console log nobody watches) once they persist for more than a day, mirroring Story 3.4q's Bright Data alert,
**So that** an Apify outage — sync-path (vote checks, subscribe-time account validation) or batch-path fallback — can't silently degrade scraping capacity for days without anyone noticing, especially since Apify is the fallback vendor Bright Data's own outage (3.4q) silently pushed 100% of traffic onto.

**Acceptance Criteria:**

1.  **Given** Story 3.4's AC5 (capacity-exhaustion skip) and AC7 (per-account failure catch) both currently handle failure via `console.error`/logging only, **when** every Apify call attempt fails (capacity-exhausted skip, or a real trigger/call error) across an entire day's batch run for `N` consecutive days (`N` configurable, default 2, matching Story 3.4q's default), **then** all users with `role = 'moderator'` are emailed a new templated alert — reusing the exact `send-dangerous-report-moderator-alerts.ts`-pattern mechanism Story 3.4q already built for Bright Data, not a new alerting mechanism.
2.  **And** once sent, the alert respects the same cooldown convention Story 3.4q uses (default 3 days, `users.lastQuotaWarningEmailSentAt`-style cooldown column), scoped per-vendor so an Apify alert and a Bright Data alert can both be active independently without interfering with each other's cooldowns.
3.  **And** this story's failure-tracking must distinguish "capacity-exhausted skip" (AC5, an expected/self-imposed limit) from "real vendor error" (AC7, an actual outage) in the alert's own content/subject, so a moderator receiving the alert knows which condition triggered it — Story 3.4q's Bright Data case only ever had one failure mode (auth error), so this distinction wasn't needed there.
4.  **And** this story does not change Apify's existing silent-fallback/skip behavior itself (a deliberate resiliency feature, per Story 3.4q's own precedent) — it only adds the missing observability on top of it.
5.  **And**, given both Apify and Bright Data can now independently alert, a regression/integration test confirms a simultaneous dual-vendor outage (the exact scenario Story 3.4q's own incident narrowly avoided catching, since Bright Data going down silently routed all load onto Apify) produces two independent moderator alerts, not one that masks the other.

**Note (2026-09-11, added via `bmad-epic-readiness-check` epic-wide Gate 1 sweep):** Story 3.4q closed this exact silent-failure gap for Bright Data only, root-caused from a real production incident where Bright Data's `401` auth failure went unnoticed for 3+ days while Apify absorbed 100% of scrape traffic. The epic-wide sweep found Story 3.4's own AC5/AC7 Apify failure paths use the identical `console.error`-only shape Story 3.4q was written to fix — Apify is both the sync-path primary (vote checks, subscribe-time account validation) and the batch-path fallback, so an Apify outage (especially one coinciding with Bright Data being down, as it recently was) is currently invisible to moderators. Classified as a single-story architecture split (Gate 1) rather than an Epic 0 tooling story, since no other epic calls these scraper vendors — positioned as a lettered suffix directly off Story 3.4q, matching the 3.4e/3.4f/3.4p/3.4q bug-fix-family precedent.

**Depends on:** Story 3.4 (the Apify failure paths this instruments), Story 3.4q (the moderator-alert mechanism/cooldown pattern this reuses).

### Story 3.5: Add new posts to a processing queue

**As a** system,
**I want** to add the scraped posts to a processing queue,
**So that** I can reliably and asynchronously process them for event extraction.

**Acceptance Criteria:**

*   **Given** a new post has been scraped from a subscribed account and persisted (Story 3.3a),
*   **When** a post becomes "ready to be processed" — i.e. a user selects it for extraction via Story 5.1a's `selectPostsForExtraction` mutation (PRD §3.10) — not automatically for every scraped post, since Epic 5's manual selection is the deliberate entry point that lets users stay within their API quota,
*   **Then** the post is added as a message to the `AIProcessingQueue` SQS queue.
*   **And** the message contains all the necessary information about the post (e.g., URL, content, metadata).
*   **And** this story's queue-producer logic is the shared mechanism Story 5.1a's mutation calls into — Story 5.1a does not reimplement queueing.

**Note:** AC corrected by Gate 1 (`story-split-gate.md`), surfaced by the Epic 5 readiness sweep (`bmad-epic-readiness-check`) — the original draft implied posts are queued automatically right after scraping, which conflicts with PRD §3.10 (manual post selection is what "should be processed by the AI agent") and with Story 5.3's quota-enforcement requirement. Queueing is now explicitly tied to user selection.

**Amendment (2026-08-10, added via `bmad-create-story` during this story's own creation):** The AC list above adds AC4 (explicit message shape: `postId`/`accountId`/`content`/`imageUrl`/`postUrl`/`publishedAt`) and AC6 (a duplicate-enqueue guard) beyond the original 5-bullet draft. Two real tradeoffs, not resolvable from the AC text alone, were resolved with the user via `AskUserQuestion`: (1) the shared queue-producer function takes a single `postId` (mirroring Story 3.4's `enqueueScrapeJob`-per-target precedent), not a batch array, even though the future caller (`selectPostsForExtraction(postIds: [ID!])`) is batch-shaped — Story 5.1a will loop when it is built; (2) the producer itself guards against re-enqueueing an already-fully-processed post (`isExtracted: true`, throws `PostAlreadyExtractedError`) rather than deferring that check entirely to Story 5.1a's not-yet-built mutation/UI, to avoid wasting a paid Gemini/quota call on a stray duplicate selection — this does not catch the narrower "already queued, still pending" race, an accepted gap. Additionally, per this codebase's own precedent (Story 3.4 wired `SCRAPING_QUEUE_URL`/`grantSendMessages` onto the API Lambda only alongside its own real caller inside that Lambda), this story deliberately does **not** touch `apps/infrastructure/lib/festgrid-backend-stack.ts` — no caller of `enqueuePostForProcessing` exists inside any Lambda yet, so wiring `AI_PROCESSING_QUEUE_URL`/`aiProcessingQueue.grantSendMessages(apiLambda)` is left as Story 5.1a's responsibility when it adds the real `selectPostsForExtraction` resolver. See the full story file for the shared `send-sqs-message.ts` helper extraction (reused by `enqueue-scrape-job.ts` too) and complete rationale.

**Depends on:** Story 3.3a.

### Story 3.6: Process posts from the queue and extract event information

**As a** system,
**I want** to process posts from the queue, call the Gemini API (through the AI Gateway adapter) to extract event information, and enqueue the validated result for ingestion,
**So that** new events can be reliably added to the application without this Lambda also owning the database write.

**Acceptance Criteria:**

*   **Given** there is a message in the `AIProcessingQueue` containing a post to be processed,
*   **When** the message is consumed by the AI Processor Lambda,
*   **Then** the Lambda calls the Gemini API exclusively through the AI Gateway adapter (Story 0.13) to extract event information from the post content.
*   **And** the extracted information is validated (AJV) and transformed into a structured `EventInfo` object, including a populated `confidenceScore`.
*   **And** if the Gemini response does not include an explicit event location, the transform falls back to the source post's account's `SocialMediaAccountProfile.defaultLocation` (via `posts.accountId`, Story 3.1a/3.3a) when one is set (PRD §3.7); if no `defaultLocation` is set either, `EventInfo.location` is left absent rather than fabricated.
*   **And** the validated `EventInfo` object is enqueued to the `DataIngestionQueue` — this Lambda does not write to the database directly (Story 3.6b handles ingestion).

**Note:** AC corrected by Gate 1 (`story-split-gate.md`) — the original draft had this Lambda both call Gemini and save directly to the database, bypassing the separate Ingestor Lambda shown in `docs/infrastructure/high-level-overview.md`.

**Amendment (2026-08-01, PM pass following Epic 3 readiness re-sweep):** Added the `defaultLocation` fallback AC. PRD §3.7 has required this behavior since before Story 3.3 existed ("If the AI agent does not find an explicit location in a post, it will use this default location for the event"), but no AC in this story ever implemented it — a requirements-coverage gap, not an architecture gap, surfaced while reviewing the 2026-08-01 `defaultLocation`/`SocialMediaAccountProfile` PRD amendment.

**Depends on:** Story 0.13, Story 3.1a, Story 3.3a, Story 3.5.

### Story 3.6a: Infer event timezone from subscriber context and flag ambiguous cases for clarification

**As a** system,
**I want** to complete PRD FR33's timezone-inference strategy beyond location-based inference — falling back to the subscribing user's own timezone when a resolved location has no timezone, and flagging an event for manual clarification when neither is available with high confidence,
**So that** an extracted event's schedule always has the best available timezone information, and ambiguous cases are surfaced rather than silently defaulted.

**Acceptance Criteria:**

*   **Given** an event has been extracted and its schedule's location did not yield a resolvable timezone via Story 3.6's Tier-1 (location-based) inference,
*   **When** the account the event was extracted from has exactly one active subscriber,
*   **Then** that subscriber's own timezone (a concept not yet captured anywhere in the data model — this story must define where a user's timezone is sourced from, e.g. captured at signup/in settings, or inferred from their own location) is used as the schedule's timezone (PRD §3.7 Tier 2).
*   **And**, **given** the account has more than one active subscriber (Tier 2/shared subscription, ambiguous whose timezone should apply) or no user-timezone signal is available either,
*   **When** no timezone can be determined with high confidence,
*   **Then** the event/schedule is flagged for manual clarification — this story must define what that flagged state looks like (a new schema column, a moderator/user-facing surface, or reuse of an existing mechanism) and where it is surfaced, since no such state exists anywhere in the schema or any other story today.

**Note (2026-08-10, added via `bmad-create-story` while drafting Story 3.6):** Story 3.6's own creation found that PRD FR33's full three-tier timezone-inference strategy had no owning story anywhere in Epic 3 — Story 0.16 (Geolocation adapter) explicitly named "timezone inference for extracted events" as an anticipated consumer, but no story ever built the consumption side, and `epic-3-readiness.md`'s Gate 1/3 sweep did not flag the gap either (it evaluated architecture/foundation completeness, not FR-level requirements coverage). User confirmed via `AskUserQuestion`: Story 3.6 absorbs Tier 1 (location-based inference, low incremental cost via the already-built Geolocation adapter) directly into its own AC6; this story absorbs the two genuinely ambiguous, product-decision-requiring tiers (2 and 3) that Story 3.6's own scope should not silently decide. Positioned as a lettered suffix directly off Story 3.6 (the story whose own creation surfaced the gap), per `story-split-gate.md`'s "single-story split" numbering rule.

**Depends on:** Story 3.6.

**Amendment (2026-10-01, `bmad-correct-course`, `sprint-change-proposal-2026-10-01-multi-event-posts.md`):** With `events[]` extraction (Story 3.6s) this story's behavior applies **per extracted event**, not once per payload — an explicit AC in Story 3.6s/3.6t verifies it for a multi-event post.

### Story 3.6b: Ingest processed events into the database

**As a** system,
**I want** to consume a validated `EventInfo` message from the `DataIngestionQueue` and write it to the database,
**So that** the AI Processor Lambda (Story 3.6) stays decoupled from the database per the architecture's queue-based pipeline design.

**Acceptance Criteria:**

*   **Given** there is a message in the `DataIngestionQueue` containing a validated `EventInfo` object,
*   **When** the message is consumed by the Ingestor Lambda,
*   **Then** the `EventInfo` (and its `schedules`) is written to the database via Drizzle.
*   **And** duplicate/already-ingested events are handled gracefully (no duplicate rows for the same source post).

**Note:** This story exists because of Gate 1 (`story-split-gate.md`) — Story 3.6's original draft had the AI Processor Lambda both call Gemini and write to the database, bypassing the separate Ingestor Lambda (`L_Ingest`) shown in `docs/infrastructure/high-level-overview.md`. This story is that Ingestor Lambda.

**Amendment (2026-08-10, added via `bmad-create-story` while drafting Story 3.6a):** This story's DB write must also persist the two new `schedules` columns Story 3.6a adds (`timezone: text`, `timezoneStatus: 'RESOLVED' | 'NEEDS_CLARIFICATION'`), sourced from `ExtractedScheduleMessage`'s corresponding new fields — not just the fields already listed above. Flagged via Gate 1's traceability recommendation during Story 3.6a's creation, so this dependency doesn't stay implicit.

**Depends on:** Story 3.6, Story 3.6a.

### Story 3.6c: Capture and store the subscribing user's timezone

**As a** system,
**I want** to capture and persist each user's IANA timezone,
**So that** PRD FR33 Tier 2 (subscriber-timezone fallback, Story 3.6a) has real data to resolve ambiguous event timezones instead of every case falling through to manual clarification.

**Acceptance Criteria:**

*   **Given** a user is authenticated and using the app,
*   **When** the client resolves the browser's IANA timezone (e.g. via `Intl.DateTimeFormat().resolvedOptions().timeZone`) at an appropriate point in the session (e.g. login, or settings page load),
*   **Then** the resolved timezone string is persisted to `users.timezone` (column added by Story 3.6a, matching PRD §4.8's `User.timezone` field) via a dedicated mutation, only writing when it differs from the currently stored value to avoid needless writes.
*   **And** existing users who have not yet had a session capture their timezone continue to have `users.timezone = NULL` until their next authenticated session captures one — this story does not backfill.

**Note (2026-08-10, added via `bmad-create-story` while drafting Story 3.6a):** Story 3.6a's own creation found that `users.timezone` (needed for PRD FR33 Tier 2) has no capture mechanism anywhere in the codebase — without this story, Tier 2 can structurally never fire (every schedule falls through to Tier 3/flagged). Surfaced by Gate 3 (`story-split-gate.md`); user confirmed via `AskUserQuestion` to split this out as its own story rather than have 3.6a build the capture UI/mutation itself, keeping 3.6a's zero-`apps/web`-surface shape consistent with Story 3.5/3.6's own precedent. Positioned as a lettered suffix directly off Story 3.6, matching the existing 3.6a/3.6b sibling family.

**Depends on:** Story 3.6a.

### Story 3.6d: Surface schedules flagged as needing timezone clarification

**As a** user,
**I want** to see when one of my extracted events has an ambiguous, unresolved schedule timezone and be able to provide the correct one,
**So that** the event's displayed time is trustworthy rather than silently wrong or perpetually unresolved.

**Acceptance Criteria:**

*   **Given** a schedule has `timezoneStatus = 'NEEDS_CLARIFICATION'` (Story 3.6a's schema, written via Story 3.6b's DB ingestion),
*   **When** the user views that event's detail (Story 3.7),
*   **Then** the user sees an indicator that the schedule's timezone could not be automatically determined, with a way to select/provide the correct one.
*   **And** once the user provides a timezone, the schedule's `timezone` column is updated and `timezoneStatus` is set to `RESOLVED`.

**Note (2026-08-10, added via `bmad-create-story` while drafting Story 3.6a):** Story 3.6a's own creation found that `schedules.timezoneStatus = 'NEEDS_CLARIFICATION'` is written by the pipeline but nothing in epics.md today displays or resolves it — flagged rows would otherwise accumulate with no path out. Surfaced by Gate 3 (`story-split-gate.md`); user confirmed via `AskUserQuestion` to defer this rather than have 3.6a build UI against a display layer (Story 3.6b/3.7) that doesn't exist yet. Positioned as a lettered suffix directly off Story 3.6, matching the existing 3.6a/3.6b/3.6c sibling family. Depends on Story 3.6b (DB write) and Story 3.7 (event display) both existing first.

**Depends on:** Story 3.6a, Story 3.6b, Story 3.7.

### Story 3.6e: Re-host extracted-event images to durable storage

**As a** subscriber,
**I want** an extracted event's image to keep working long after Instagram's own signed CDN URL expires,
**So that** I don't see a broken image on an event I favorited or added to my calendar days after it was scraped.

**Acceptance Criteria:**

*   **Given** a scraped post is persisted (Story 3.3a's `persistScrapedPost`),
*   **When** its raw `imageUrl` is written to `posts.image_url`,
*   **Then** the post's new `imageUrlExpiresAt` column is populated by parsing the URL's own embedded expiry (e.g. Instagram's `oe=` hex-Unix-timestamp query parameter) — null if the URL carries no parseable expiry, never assumed valid indefinitely.
*   **And** `posts.imageUrl` itself is never modified or overwritten by this parsing step.
*   **Given** a post reaches successful AI extraction (Story 3.6's pipeline, an `EventInfo` is about to be created),
*   **When** the already-fetched image bytes used for Gemini's vision call are available,
*   **Then** those same bytes (no second fetch) are uploaded to the durable post-media bucket (Story 0.33) and the resulting CloudFront URL is written to the post's new `durableImageUrl` column.
*   **And** if the upload fails, the failure is caught and logged; `durableImageUrl` stays null and extraction/ingestion proceeds unaffected (best-effort, not a hard requirement).
*   **And** posts that do not reach successful extraction (rejected by Gemini, or still awaiting triage in Manual Post Selection) are never re-hosted — `durableImageUrl` stays null for them.

**Note (2026-08-25, added via `bmad-correct-course`):** Surfaced by `sprint-change-proposal-2026-08-25-video-priority-display.md` (Track A) alongside the video-priority-display feature (Track B) — investigating video storage found that `posts.imageUrl` itself is a raw, ~4-day-lived Instagram CDN URL with no re-hosting today, a pre-existing bug independent of video. Architecture Spine AD-12 records the binding design (private S3 bucket + CloudFront, Rule 2, built by Story 0.33; re-hosting trigger/scope, Rules 1/3/4/5, built here). Positioned as a lettered suffix directly off Story 3.6, matching the existing 3.6a-3.6d sibling family, since it extends Story 3.6's own AI-extraction pipeline. This story does **not** build the resolver's original-vs-durable serving logic or the `durableImageUrl` GraphQL field/frontend retry — that is **Story 3.6f**, blocked on this one.

**Depends on:** Story 0.33, Story 3.3a, Story 3.6.

### Story 3.6g: Add image-storage opt-in flag and moderator-only mutation

**As a** moderator,
**I want** to mark a social media account as opted-in to durable image storage,
**So that** the platform can legally re-host and serve that account's post images with consent on record, ahead of a future self-service account-claim flow.

**Acceptance Criteria:**

*   **Given** the `social_media_account_profiles` table, **when** this story's migration runs, **then** it adds `is_image_storage_opted_in boolean not null default false` and `image_storage_opt_in_source text nullable` (`'MODERATOR' | 'ACCOUNT_OWNER'`) columns, matching PRD §4.5.
*   **And** a new `setImageStorageOptIn(accountId: ID!, optedIn: Boolean!)` GraphQL mutation, guarded by `requireModerator(context)` only (no subscriber path — this is not a self-service action yet), sets `isImageStorageOptedIn` and stamps `imageStorageOptInSource: 'MODERATOR'`.
*   **And** setting `optedIn: false` on a previously-opted-in account does not retroactively delete any already-stored `durableImageUrl` values (matches AD-12 Rule 6's existing no-deletion stance) — it only stops future re-hosting (Story 3.6h).
*   **And** the flag is surfaced in Moderator Tools' existing account-management surface (Story 3.11/4.7 family) as a visible toggle, not a hidden admin-only field.

**Note (2026-09-02, added via `bmad-correct-course`, `sprint-change-proposal-2026-09-02.md`):** This is the schema/mutation half of closing the AD-12 consent gap (Architecture Spine AD-12 Rule 7, added by this same proposal). Deliberately scoped to moderator-only per the user's explicit direction during this correct-course session: a full self-service account-claim/ownership-verification flow is a separate, larger epic (not yet spec'd anywhere in epics.md — see Epic 8 placeholder below) and is out of scope here — this story only ensures the flag and its provenance field exist in a shape that flow can write to later without a further migration.

**Depends on:** Story 3.1a (`social_media_account_profiles` table), Story 4.7a (moderator auth pattern).

### Story 3.6h: Gate image re-hosting and serving on account opt-in

**As a** subscriber to a non-opted-in account,
**I want** that account's post images to never be durably copied or served from FestDaily's own storage,
**So that** FestDaily's default behavior matches its stated data-minimization policy instead of silently storing and serving a copy of every account's images regardless of consent.

**Acceptance Criteria:**

*   **Given** a post's account has `isImageStorageOptedIn = false` (the default), **when** Story 3.6e's re-hosting step would otherwise run (on successful AI extraction), **then** the upload is skipped entirely — no bytes uploaded, `durableImageUrl` stays `null` for that post, exactly as if the upload had failed (reuses the existing best-effort skip path).
*   **Given** a post's account has `isImageStorageOptedIn = true`, **when** the same trigger fires, **then** re-hosting proceeds exactly as Story 3.6e already implemented it, unchanged.
*   **Given** the Event resolver (Story 3.6f) is about to serve an event's image, **when** the backing post's `imageUrlExpiresAt` has passed and the account is NOT opted in, **then** the resolver returns `null` for `Event.imageUrl` (never falls back to `durableImageUrl`, which is guaranteed null anyway per the AC above) — the frontend's existing `EventImage` placeholder/fallback state renders, never a broken-image icon and never a silent re-hosted copy.
*   **Given** the same expired-original scenario but the account IS opted in, **when** the resolver serves the image, **then** it falls back to `durableImageUrl` exactly as Story 3.6f already implemented — unchanged.
*   **And** this story includes a data-hygiene note (not a migration): no backfill/purge of already-stored `durableImageUrl` values for currently-non-opted-in accounts is performed — every post re-hosted between Story 3.6e's original merge and this story's own merge stays stored (AD-12 Rule 6's no-deletion stance already covers this; a future dedicated cleanup story could revisit it, out of scope here).

**Note (2026-09-02, added via `bmad-correct-course`, `sprint-change-proposal-2026-09-02.md`):** This is the story that actually closes the live legal gap described in `monetization-plans/scraping-extraction-display-rules-2026-09-02.md` §4 — Story 3.6e (merged `610cd9b`) and Story 3.6f (merged `e872e27`, referenced in Story 3.6e's own note above but never given its own epics.md entry) are both live in `master` today with unconditional, un-gated behavior. Confirmed via `git show`/`git log` during this correct-course session, not just cited from the minimization doc.

**Cross-reference (2026-09-03, added via `bmad-create-story` during Story 3.4o's creation):** Story 3.4o (Gate 3 finding) already ships a narrower, `CURATOR_GUIDE`-specific version of this story's own gate — `apps/backend/src/lib/ai-processor/process-ai-job.ts`'s `rehostPostImageSeam` call skipped when `accountType === 'CURATOR_GUIDE' && !isImageStorageOptedIn`. When this story is created, read Story 3.4o's actual shipped condition (`_bmad-output/implementation-artifacts/3-4o-minimize-stored-displayed-data-for-curator-guide-sourced-posts.md`, Task 3) and generalize/replace it with this story's `isImageStorageOptedIn`-for-all-accounts condition, rather than layering a second, redundant condition beside it at the same call site.

**Depends on:** Story 3.6e, Story 3.6f, Story 3.6g.

### Story 3.6i: Classify-and-discard private contact info during AI extraction

**As a** subscriber,
**I want** the app to never store a private individual's raw contact detail,
**So that** FestDaily doesn't become a searchable directory of personal phone numbers/emails scraped from social posts.

**Acceptance Criteria:**

*   **Given** the AI extraction pipeline (Story 3.6) classifies a source post's contact information, **when** the contact is a business/official contact (a role-based email, an official venue/PT office number), **then** it is extracted and written to `EventInfo.contactInfo` as today.
*   **Given** the contact is a private/individual contact (a personal phone number, personal email, or a `wa.me/<number>` link — treated identically to a raw phone number, never link-minimized), **when** extraction runs, **then** `EventInfo.hasPrivateContact` is set `true`, `contactInfo` is left `null`, and the raw contact value is discarded immediately after classification — never written to any column, never logged, never held beyond the classification step itself.
*   **And** the event-detail UI, when `hasPrivateContact` is true, displays a message directing the user to the original source post for the contact detail (linking `Post.originalPostUrl`) rather than showing a stored value.
*   **And** this classification is verified with unit tests covering: business email, official venue phone, personal phone number, personal email, `wa.me` link, and a post with no contact info at all (`hasPrivateContact` stays `false`, `contactInfo` stays `null`).

**Note (2026-09-02, added via `bmad-correct-course`, `sprint-change-proposal-2026-09-02.md`):** Per the minimization doc (§2.3, §5 item 2), this is "the single highest-priority extraction-side build item" — no `hasPrivateContact` field existed anywhere in the schema or extraction logic before this correct-course pass (confirmed via grep, 2026-09-02). PRD §4.1 (this same proposal) already added the field's interface definition.

**Depends on:** Story 3.6.

**Amendment (2026-10-01, `bmad-correct-course`, `sprint-change-proposal-2026-10-01-multi-event-posts.md`):** With `events[]` extraction (Story 3.6s) this story's behavior applies **per extracted event**, not once per payload — an explicit AC in Story 3.6s/3.6t verifies it for a multi-event post.

**Note (CC-261124-vjh, approved 2026-11-27; planned, not yet built):** Registration phones are kept per D1/D2 by Story 12.8; every other private contact is still discarded.

### Story 3.6j: Verify and guard against performer-contact/photo leakage in extraction

**As a** platform operator,
**I want** the AI extraction prompt to actively exclude a performer's contact info or photo from ever landing in a free-text field,
**So that** the "no performer photo or contact info is ever stored" guarantee is an enforced extraction-time exclusion, not just an absent schema field a naive extraction could still route around.

**Acceptance Criteria:**

*   **Given** a source post's caption includes a performer credit with an attached booking contact (e.g. "book this artist via 0812-xxx"), **when** AI extraction runs, **then** that contact value never appears in `EventInfo.description` or any other free-text field it could naively be copied into.
*   **And** this is verified against the live extraction prompt (not assumed from the absence of a dedicated schema field) — a review/update of the current Gemini prompt in `build-gemini-request.ts` or the AI-processor's prompt-construction logic, adding an explicit negative instruction if none exists today.
*   **And** a regression test fixture (a synthetic post caption containing a performer name + inline contact) confirms the contact does not appear anywhere in the resulting `EventInfo`/`Schedule` output.
*   **And** no performer photo URL is ever written to any field, verified the same way against a synthetic post whose caption references an attached performer image.

**Note (2026-09-02, added via `bmad-correct-course`, `sprint-change-proposal-2026-09-02.md`):** Per the minimization doc (§2.4), this guardrail "is not yet built... not yet verified or shipped" per the legal doc's own language — this story exists specifically to close that verification gap, not to build new suppression logic from scratch (some of it may already incidentally work; this story's job is to confirm and harden it, not assume).

**Depends on:** Story 3.6.

**Amendment (2026-10-01, `bmad-correct-course`, `sprint-change-proposal-2026-10-01-multi-event-posts.md`):** With `events[]` extraction (Story 3.6s) this story's behavior applies **per extracted event**, not once per payload — an explicit AC in Story 3.6s/3.6t verifies it for a multi-event post.

### Story 3.6k: Children's-data keyword filter (Tier 1 pre-ingestion suppression)

**As a** platform operator,
**I want** any scraped or user-submitted event text matching a kids'-event keyword filter to never have individual performer names written to the database,
**So that** FestDaily never stores a searchable record of a minor's name, satisfying the legal doc's "prevent the write, not just hide the display" requirement.

**Acceptance Criteria:**

*   **Given** scraped post text (or a UGC correction submission, Story 4.1/4.2) matches a kids'-event keyword filter (`anak`, `cilik`, `junior`, `TK`, `SD`, `sanggar`, `lomba tari anak`, etc. — an expanding heuristic list, not closed), **when** extraction/correction processing runs, **then** `Schedule.performers` is suppressed entirely for that event (not populated, not populated-then-hidden) while the event's other facts (name, venue, description) are stored normally.
*   **Given** a UGC correction submission matches the same filter, **when** the submission is processed, **then** it is set to an `AWAITING_VERIFICATION` state (names stay suppressed, Tier 1 default) rather than unlocking display — matching the existing moderation-queue pattern (`DefaultLocationChangeRequest`-style status field).
*   **And** UGC corrections already require a verified (logged-in) submitter (existing Story 4.1/4.2 behavior) — this story adds no new anonymous-submission path.
*   **And** a declaration checkbox ("I confirm I have parent/guardian permission if this includes a minor") is added to the correction form as an audit-trail record only — it does not by itself unlock display, since FestDaily cannot verify the submitter is actually the parent.
*   **And** Tier 2 (a school/studio's verified, manually-reviewed exception path) is explicitly out of scope for this story — noted here as a distinct future story, not self-service, requiring moderator-verified organizational identity.

**Note (2026-09-02, added via `bmad-correct-course`, `sprint-change-proposal-2026-09-02.md`):** Per the minimization doc (§2.5, §5 item 4), no keyword filter, Tier 1/Tier 2 distinction, or category-triggered suppression exists in the codebase today (confirmed via grep — no children's-data terms found in `apps/backend/src`). Positioned as a lettered suffix off Story 3.6 since Tier 1 applies to the scraping/extraction pipeline; its UGC-correction half touches Story 4.1/4.2's form and processing path.

**Depends on:** Story 3.6, Story 4.1, Story 4.2.

**Amendment (2026-10-01, `bmad-correct-course`, `sprint-change-proposal-2026-10-01-multi-event-posts.md`):** Stays a **post-level** pre-ingestion filter: one children's-data match suppresses the whole post, including unrelated events in a multi-event or roundup post (conservative; accepted).

### Story 3.6l: Extract events from multi-image carousel posts using a single batched Gemini request

**As a** system,
**I want** to include every additional carousel image (Story 3.3e's `additionalImageUrls`, up to a configurable cap) as extra parts of the same Gemini extraction request Story 3.6 already makes — not a sequence of separate re-trigger calls,
**So that** schedule information living on a later slide is found, without multiplying the number of Gemini requests against the account's RPM/RPD quota.

**Acceptance Criteria:**

*   **Given** a post has one or more `additionalImageUrls` (Story 3.3e), **when** `buildGeminiExtractionRequest` builds the request, **then** it fetches up to `MAX_CAROUSEL_IMAGES` (default 5, env-configurable) of those additional images — in slide order, stopping at the cap — and appends each as its own `inlineData` part in the same `contents` array alongside the existing cover-image part; a fetch failure on any one additional image is caught and that image is skipped (best-effort, matching the existing single-image fallback pattern already in this function) — it does not fail the whole request.
*   **And** the system prompt is amended to instruct the model that when multiple images are provided, they are sequential slides of one social media post (in order), and schedule information may be split across them — extract and merge schedules from all provided images into one combined `schedules` array, rather than treating each image as a separate/competing event.
*   **And** the response schema gains two optional self-reported fields, filled in by the model based on its own reading of the caption plus every provided image: `minScheduleCount` (number — how many distinct schedule/event dates the source content appears to describe, whether or not all were fully extractable) and `expectedScheduleNames` (string[] — names/titles of schedules the model can identify text for, even if other fields of that schedule couldn't be fully extracted).
*   **And**, **when** the returned `schedules.length` is less than the returned `minScheduleCount`, **then** `process-ai-job.ts` logs a structured "incomplete extraction" warning (post ID, `minScheduleCount` vs actual count, `expectedScheduleNames`) for moderator visibility — a logging/flagging signal only in this story; no automatic re-trigger and no additional Gemini call beyond the single batched request above (see this story's Note on why a sequential re-trigger loop was rejected).
*   **And** `rehostPostImageSeam` (Story 3.6e/3.6h) continues to rehost only the cover image's bytes (`message.imageUrl`'s already-returned `imageBytes`/`imageContentType`) — additional carousel images are never rehosted, matching Story 3.3e's "extraction-time-only, never durable" scope.
*   **And** a regression test fixture covering a real multi-slide carousel (schedule info absent from the cover image and caption, present only on a later slide) confirms schedules are extracted from the non-cover image(s).

**Note (2026-09-03, added via `bmad-correct-course`):** Design choice confirmed via research during this correct-course session, not assumed — Gemini's free-tier quota is enforced simultaneously by RPM, RPD, *and* TPM; a sequential "call again on image N+1" loop is the worst pattern against RPM/RPD (each extra image = one more full request), while Gemini's API already accepts multiple `inlineData` parts in a single `contents` array (`build-gemini-request.ts` already sends one). Batching all slides into one request costs the same TPM as separate calls but a fraction of the RPM/RPD, and is faster (one round trip instead of N). `MAX_CAROUSEL_IMAGES` bounds worst-case per-post token/latency cost and keeps the AI Processor Lambda safely inside its existing 300s timeout (`apps/infrastructure/lib/festgrid-backend-stack.ts`) — this exact class of bug (an unbounded async path against a fixed Lambda timeout) already reached production once, in Story 3.4f. `minScheduleCount`/`expectedScheduleNames` are a completeness *signal*, not a re-trigger driver, by deliberate choice — a genuine multi-call re-processing loop was considered and rejected in favor of this cheaper batched-request approach; revisit only if the batched cap itself proves insufficient in practice (e.g. carousels routinely exceeding the cap). This story also resolves an open question raised during this correct-course session about whether Section 3.10's "Selected Posts" quota count needs to change to account per-call rather than per-post: it does not — a carousel post still costs exactly one Gemini call.

**Cross-reference (2026-09-03, added via `bmad-correct-course`):** This story and the in-flight Story 3.6i/Story 3.6j/Story 3.6k all edit `build-gemini-request.ts`'s prompt/response schema. Whichever lands second must rebase on the other's changes rather than silently conflicting.

**Depends on:** Story 3.6, Story 3.3e.

**Cross-reference (2026-09-30, added via `bmad-correct-course`):** This story's `minScheduleCount`/`expectedScheduleNames` fields gain persistence into the new `extraction_audit_logs` table via Story 3.6p, for extraction-quality evaluation — no change to this story's own already-shipped/in-review log-only behavior.

**Amendment (2026-10-01, `bmad-correct-course`, `sprint-change-proposal-2026-10-01-multi-event-posts.md`):** `minScheduleCount`/`expectedScheduleNames` become **per-event** (Story 3.6s); a post-level `minEventCount` is added.

**Note (CC-261124-vjh, approved 2026-11-27; planned, not yet built):** QR decode (12.2) reads the same slides on a downscaled copy; the single-request rule holds for extraction.

### Story 3.6m: Add hasFaceImage/faceImageCount self-reported fields to Gemini extraction schema

**As a** system,
**I want** the Gemini extraction response to self-report whether a post's image contains any
people,
**So that** a later face-detection/blur pass (Story 3.6n) can skip images that plainly have none,
without paying for a separate detection call on every extracted image.

**Acceptance Criteria:**

*   **Given** `geminiExtractionResponseSchema` (`build-gemini-request.ts`) and `extractedEventSchema` (`extracted-event.schema.ts`), **when** this story ships, **then** both gain two new optional fields, added together in the same change (`extractedEventSchema`'s `additionalProperties: false` means a real Gemini response carrying these fields is silently dropped by AJV unless both files change together — the same load-bearing pattern Story 3.6l's `minScheduleCount`/`expectedScheduleNames` already established): `hasFaceImage` (boolean) and `faceImageCount` (number, advisory/logging-only — never trusted as an exact count).
*   **And** the system prompt is amended with an explicit instruction to report both fields based on the same image(s) already provided for event extraction — no second image fetch, no second Gemini call.
*   **And** `processAiJob` **logs** `hasFaceImage`/`faceImageCount` (structured, with `postId`) when an `isEvent === true` payload carries them, mirroring Story 3.6l's log-only handling of `minScheduleCount`/`expectedScheduleNames`. This story does **not** write to any DB table: persistence into `extraction_audit_logs` is Story 3.6p's job (AD-29), which depends on this story and retrofits both 3.6l's and 3.6m's logged fields in one pass. The values are **never** written to `posts`/`EventInfo` and never exposed via GraphQL — offline extraction-quality evaluation only.
*   **And** a regression test fixture covering an image with no people (e.g. a text-only graphic-design flyer) and an image with a clearly visible person confirms `hasFaceImage` reports the expected value and that both values are logged (and that nothing is logged when the fields are absent or `isEvent === false`).

**Note (added via `bmad-correct-course`, Architecture Spine AD-28):** This field rides the extraction call that already runs on every post and already fetches the image bytes — image tokens are billed once regardless of what's asked about the image, so this adds only a handful of schema-definition and output tokens, not a new billable unit. Used exclusively as a pre-filter gate for Story 3.6n's face-detection pass; never itself used to decide whether to blur anything.

**Cross-reference:** This story and Stories 3.6i/3.6j/3.6k/3.6l all edit `build-gemini-request.ts`'s prompt/response schema. Whichever lands last must rebase on the others' changes rather than silently conflicting.

**Depends on:** Story 3.6, Story 3.6l. (Persistence of these fields is Story 3.6p's scope; 3.6p depends on this story, not the reverse.)

### Story 3.6n: Detect and blur faces in extracted post images, generating a consent-independent durable thumbnail

**As a** subscriber,
**I want** any bystander's face visible in an event's photo to be blurred and durably stored,
**So that** FestDaily has a safe, consent-independent copy of the photo to fall back on, regardless of whether the source account has opted into image re-hosting (the read path that actually serves this copy to the card/detail page is Story 3.6n2).

**Acceptance Criteria:**

*   **Given** a post's extraction reports `hasFaceImage = true` (Story 3.6m), **when** this stage runs — inside `process-ai-job.ts`'s existing post-level region (the same step-7.5a area that already best-effort re-hosts the cover image, before the per-event fan-out to `DataIngestionQueue`) — **then** it runs `@vladmandic/face-api` (SSD MobileNetV1 detector, WASM backend per Story 0.46) against the already-fetched original image bytes (no second fetch) to locate face bounding boxes.
*   **And** this stage runs **unconditionally regardless of `isImageStorageOptedIn`** — distinct from the sibling sharp `rehostPostImageSeam` call in the same region, which stays gated on opt-in. It runs exactly **once per post, never per event**: even on a multi-event post (Story 3.6t) it produces one thumbnail, since it operates on the post's single cover image before the per-event loop/fan-out, not inside the per-event ingestor. A queue redelivery re-runs the stage harmlessly — the content-versioned key (below) keeps re-upload idempotent.
*   **And** a Gaussian blur is applied over each detected face's bounding box at the image's original resolution, **before** any resizing or cropping (processing order is correctness-critical — cropping first risks misaligned coordinates for a face partially outside the eventual crop).
*   **And** the blurred image is then resized/cropped via `sharp.resize(480, 480, { fit: 'cover', withoutEnlargement: true })` and re-encoded as JPEG quality 80.
*   **And** the resulting thumbnail is uploaded under the content-versioned key `posts/{postId}/thumb-{hash8}.jpg` (Architecture Spine AD-28 Rule 9, via Story 3.6q's `buildPostMediaKey('thumb', ...)` helper, reusing the S3 client seam `rehost-post-image.ts` already exports rather than a second client) to the same private-S3-bucket-plus-CloudFront-OAC mechanism Architecture Spine AD-12 Rule 2 already established, with the resulting CloudFront URL written to a new `posts.durableThumbnailUrl` column (new migration, this story) — **independent of `isImageStorageOptedIn`** (populated for opted-in and non-opted-in accounts alike; distinct from and never conflated with `durableImageUrl`, which keeps its existing opted-in-only, unblurred, full-resolution behavior completely unchanged).
*   **And** a timeout guard is applied so this stage cannot push the Lambda invocation past its 300s timeout / the `AIProcessingQueue`'s 300s visibility timeout (per Story 0.46 AC5's measurement and guard recommendation) — a remaining-time check (threaded from the Lambda handler's `Context`, e.g. `context.getRemainingTimeInMillis()`) that defensively skips/aborts the stage (logged, `durableThumbnailUrl` stays null) rather than ever letting it run long enough to push the whole extraction attempt into a costly SQS-redelivery re-run.
*   **And** if detection, blur, resize, or upload fails at any step (including the timeout guard tripping), the failure is caught and logged; `durableThumbnailUrl` stays null and extraction/ingestion proceeds unaffected (best-effort, matching Story 3.6e's existing precedent for `durableImageUrl`).
*   **And** a regression test fixture covering a photo with a clearly visible face confirms the stored thumbnail's face region is visibly blurred, and a fixture with `hasFaceImage = false` confirms detection is skipped entirely (no face-api.js invocation).

**Note (added via `bmad-correct-course`, Architecture Spine AD-28):** face-api.js was chosen over AWS Rekognition specifically to avoid a recurring per-image AWS fee, at the accepted cost of lower recall than Rekognition on small/angled/occluded/low-light faces — the profile of real event crowd photos. Some faces may go unblurred; this is a deliberate, recorded trade-off, not an oversight. This story only produces and durably stores the blurred copy — PRD §3.16's "sharp prominent vs. blurred prominent, not prominent vs. nothing" framing, and the `prominentPoster`/served-URL wiring that actually realizes it, is Story 3.6n2's scope.

**Depends on:** Story 3.6m, Story 3.6e (re-hosting/upload mechanism), Story 0.33 (media bucket), Story 3.6q (versioned keys), Story 0.46 (the Lambda's image-processing runtime: memory, `sharp` and model-weight bundling, TensorFlow.js backend), Story 3.6p (`extraction_audit_logs` row + id-returning `writeExtractionAuditLog`, needed for this story's own `actualFaceDetectionCount`/`faceDetectionSkippedReason` backfill — added 2026-10-03, see Correction above).

**Amendment (2026-10-03, `bmad-epic-readiness-check`, `batch-cc-023-face-blur-audit-readiness.md`):** Four corrections identified ahead of create-story (the once-per-post run point and the timeout guard are now folded directly into the ACs above; the other two are resolved by the Correction immediately below):
*   **Where it runs, once per post.** The stage runs in `process-ai-job.ts` at the existing post-level image step (the best-effort re-host step, before the per-event fan-out to `DataIngestionQueue`), never in the per-event ingestor. A multi-event post (Story 3.6t) therefore gets one thumbnail, not one per event. A queue redelivery re-runs the stage; the content-versioned key (`thumb-{hash8}.jpg`) keeps that idempotent.
*   **The read path is part of this story.** `durableThumbnailUrl` must be exposed end to end the same way `durableImageUrl` is: the `Event` GraphQL types in `events.graphql` that declare `durableImageUrl`, every `resolvers.ts` select that projects `posts.durableImageUrl`, the `Event` field resolver, the web mapper (`apps/web/src/features/events/mapper.ts`), codegen and `EventCard` types. Selecting it from the joined `posts` row via `events.post_id` means a thumbnail follows the primary post automatically when Story 3.6v promotes an event. `bmad-create-story`'s size check may split this read path from the pipeline stage.
*   **Served-URL precedence must be stated and tested.** `resolveServedImageUrl` (`packages/domain/src/events/resolveServedImageUrl.ts`; used by `resolvers.ts`, `EventListView.tsx` and `seed.ts`) returns the original image while its expiry is in the future, and `null` for a non-opted-in account once it expires. AD-28 Rule 7 states the card's render preference but not what is served while the unblurred original is still valid. The story must extend this function (or add a sibling) with the precedence among original, `durableImageUrl` and `durableThumbnailUrl`, including that case. Decide the case with the user at create-story: it is a privacy trade-off.
*   **Timeout guard.** Apply the guard Story 0.46 AC5 recommends so the stage cannot push the invocation past its timeout and trigger a full re-extraction.

**Correction (2026-10-03, `bmad-create-story`, size judgment confirmed with the user via `AskUserQuestion`):** This story's size (DB migration, Lambda pipeline stage, GraphQL schema, 6 `resolvers.ts` select sites, a `packages/domain` precedence function with a privacy-sensitive test matrix, `apps/web` mapper, codegen, and `EventListView` wiring) was flagged by the readiness sweep above as a split candidate. **Split, mirroring this project's `1.3a`/`1.3b` backend-layer/UI-layer precedent:** this story (3.6n) keeps the pipeline only (detection/blur/resize/upload, the migration, the once-per-post run point, the timeout guard — all folded into the ACs above). The read path — the GraphQL field, the 6 `resolvers.ts` select sites + `Event` field resolver, `resolveServedImageUrl`'s extended precedence (the served-URL decision, resolved with the user: see Story 3.6n2's AC2), the web mapper/codegen, and `EventListView.tsx`'s `prominentPoster` widening — moves to new **Story 3.6n2**, immediately below. Story 3.6o's and 3.6p's existing "Depends on: Story 3.6n" references are unaffected — both depend only on the pipeline writing `posts.durableThumbnailUrl`/the audit-row backfill fields, never on the read path.

**Correction (2026-10-03, `bmad-create-story` for Story 3.6o, AD-29 backfill-ownership gap closed, confirmed with the user via `AskUserQuestion`):** Neither this story's own "Out of Scope" (below) nor Story 3.6p's as-drafted text assigned a real owner for AD-29's `actualFaceDetectionCount`/`faceDetectionSkippedReason` backfill — each pointed at the other. **Resolved: each story writes only the outcome it itself produces.** This story (3.6n) must ship able to produce a correct, standalone `extraction_audit_logs` row — it does **not** wait on or depend on Story 3.6o, which is a pure optimization layered on top and may not exist yet when 3.6n first ships. Concretely, added to this story's scope:
*   **Depends on** gains **Story 3.6p** (`extraction_audit_logs` table + `writeExtractionAuditLog`, amended below to return the inserted row's `id` so this story can target the exact row) — the plan's build order already sequences 3.6p before 3.6n.
*   `detectAndBlurFaces` (Task 2) returns the detected face count alongside the blurred bytes (`{ buffer: Buffer; faceCount: number }`, not a bare `Buffer`), since AD-29 Rule 2 needs that count as ground truth.
*   A new shared, reusable helper, `apps/backend/src/lib/ai-processor/backfill-face-detection-audit-result.ts` (`backfillFaceDetectionAuditResult(auditLogId: string | null, result: { actualFaceDetectionCount: number | null; faceDetectionSkippedReason: 'no_face_reported' | 'event_relevance_gate' | null }): Promise<void>`, best-effort, never throws) — built here so Story 3.6o (which owns a third outcome using the same shape) reuses it rather than duplicating the update logic (Gate 3 reuse discipline).
*   This stage calls that helper with `faceDetectionSkippedReason: 'no_face_reported'` when `payload.hasFaceImage !== true` (today's existing, unchanged guard — detection was never attempted), and with the real `actualFaceDetectionCount` (`faceDetectionSkippedReason: null`) once `detectAndBlurFaces` returns successfully — even if a later resize/upload step then fails (detection itself still ran; the count is still real ground truth, independent of whether the thumbnail upload succeeded).
*   **Explicitly out of scope (3.6o's own, narrower outcome):** this story adds no relevance/expiry comparison and writes no `'event_relevance_gate'` outcome — see Story 3.6o below, which inserts one additional nested condition into this same call site once it ships, reusing the helper this story creates.
*   **Documented residual gap (not built here or in 3.6o):** the timeout-guard skip path (AC5) and an unexpected top-level failure inside `detectAndBlurFaces` itself (AC6) have no backfill call at all — `faceDetectionSkippedReason`'s enum (3.6p) has no value for either case, so both leave the row's two columns `null`/`null`, matching AD-29 Rule 4's own precedent of recording a known blind spot rather than solving every edge case inline. Revisit only if either path proves non-rare in practice.

**Amendment (2026-10-04, `bmad-correct-course`, `sprint-change-proposal-2026-10-04-blur-faces-before-ai.md`, CC-028):** This stage is the *post-extraction* blur. When `BLUR_FACES_BEFORE_AI` is on (the default) and the post's owner has not opted in, detection and blur run earlier, before the AI call (Story 3.20), and Story 3.21 makes this stage reuse that result instead of detecting again. With the setting off, or for an opted-in owner, this story's behavior is unchanged.

### Story 3.6n2: Expose the face-blurred thumbnail through the read path and widen the prominent-card trigger

**As a** subscriber,
**I want** FestDaily's event cards and detail page to actually use the blurred thumbnail Story 3.6n generates and stores,
**So that** an event sourced from a non-opted-in account still gets a prominent, photo-backed card once its original hotlinked image expires, instead of nothing — closing PRD §3.16's "sharp prominent vs. blurred prominent, not prominent vs. nothing" gap.

**Acceptance Criteria:**

*   **Given** Story 3.6n's `posts.durableThumbnailUrl` column, **when** this story ships, **then** `events.graphql`'s `Event` type gains `durableThumbnailUrl: String`, resolved by a new `Event.durableThumbnailUrl` field resolver mirroring the existing `durableImageUrl` raw-passthrough resolver (`parent.durableThumbnailUrl || null`), and selected (via the existing `events` → `posts` join on `events.post_id`) at every one of the 6 `resolvers.ts` call sites that already select `posts.durableImageUrl` (`Query.event`, `Query.events`'s flat-items branch, `Query.events`'s windowed/`perDayLimit` branch, `Mutation.restoreEvent`, `Query.eventBySlug`, `Report.event`) — so a thumbnail follows its post automatically wherever the primary-post relationship is read, including after a future event promotion (Story 3.6v).
*   **And**, given Architecture Spine AD-28 Rule 7's card-render precedence (`durableImageUrl` sharp > `durableThumbnailUrl` blurred > nothing) and the served-URL decision resolved with the user at this story's creation (`AskUserQuestion`, "thumbnail fills the gap only"), **when** this story ships, **then** `resolveServedImageUrl` (`packages/domain/src/events/resolveServedImageUrl.ts`) gains a `durableThumbnailUrl` input and its precedence becomes: (a) the raw original `imageUrl` while `imageUrlExpiresAt` is in the future — **unchanged**, independent of opt-in; (b) else, if `isImageStorageOptedIn`, `durableImageUrl || imageUrl || null` — **unchanged**; (c) else (not opted in, and the original has expired or has no expiry), `durableThumbnailUrl || null` — **new**, replacing today's unconditional `null` for this one case. Every branch is covered by new cases extending `resolveServedImageUrl.test.ts`'s existing lettered set.
*   **And**, given `EventListView.tsx`'s `prominentPoster` derivation (`!!event.durableImageUrl`, AD-28 Rule 7), **when** this story ships, **then** it widens to `!!(event.durableImageUrl || event.durableThumbnailUrl)`, so a non-opted-in account whose post has a thumbnail also qualifies for the prominent-card treatment (rendering whatever `event.imageUrl` resolved to per AC2 — no new EventCard prop or visual state; `image_prominent`'s existing styling is unchanged).
*   **And**, given `apps/web`'s 5 `durableImageUrl`-selecting GraphQL operations (`queries.graphql`) and `mapper.ts`'s event-detail mapping, **when** this story ships, **then** each operation adds a sibling `durableThumbnailUrl` field (GraphQL Code Generator regenerated), and `mapper.ts`'s `imageFallbackUrl` widens from `event.durableImageUrl` to `event.durableImageUrl || event.durableThumbnailUrl`, so the event-detail page's own BUG-042 retry-on-image-error chain can also fall back to the blurred thumbnail when no sharp durable copy exists.
*   **And** a regression test confirms: `resolveServedImageUrl`'s new precedence (unit, `packages/domain`, all three branches above); at least one `resolvers.ts` integration test confirming `durableThumbnailUrl` is selected and returned; and an `EventListView`/`EventCard`-adjacent test confirming `prominentPoster` becomes `true` when only `durableThumbnailUrl` (not `durableImageUrl`) is present.

**Note:** Split off Story 3.6n at `bmad-create-story` time (2026-10-03) — flagged by the batch readiness sweep (`epic-readiness/batch-cc-023-face-blur-audit-readiness.md`) as a size-driven split candidate (pipeline vs. read path/UI); confirmed with the user via `AskUserQuestion`, mirroring this project's `1.3a`/`1.3b` backend-layer/UI-layer split precedent. The served-URL precedence (AC2) was also a reserved, user-confirmed privacy-trade-off decision at this same create-story session — see Gate 3 Finding 3 in the batch readiness report for the full option comparison this AC's chosen semantics were drawn from.

**Depends on:** Story 3.6n (needs `posts.durableThumbnailUrl` to exist and be populated before this story's read path has anything real to serve).

### Story 3.6o: Skip face-blur processing for events ending before their source image expires

**As a** platform operator,
**I want** to skip Story 3.6n's detection/blur/storage pipeline for events whose relevance window ends before their source image URL would have expired anyway,
**So that** FestDaily doesn't spend compute, storage, and bystander-photo retention on a durable copy that could never actually be needed as a fallback.

**Acceptance Criteria:**

*   **Given** a post's extraction has produced one or more schedules (Story 3.6's pipeline) and `posts.imageUrlExpiresAt` is already populated (Story 3.6e, parsed at scrape time), **when** Story 3.6n's pipeline is about to run, **then** the event's latest schedule end (the max of `schedules[].eventEndDate`/`eventEndTime` across all extracted schedules; falls back to `eventStartDate` when no end is given) is compared against `imageUrlExpiresAt`.
*   **And** if the event's latest schedule end is at or before `imageUrlExpiresAt`, Story 3.6n's detection/blur/resize/upload pipeline is skipped entirely — no face-api.js invocation, no S3 upload, `durableThumbnailUrl` stays null for that post.
*   **And** if the event's latest schedule end is after `imageUrlExpiresAt` (or `imageUrlExpiresAt` is null, treated as "already expired" per AD-12 Rule 3's existing convention), Story 3.6n's pipeline runs exactly as that story implemented it, unchanged.
*   **And** this comparison is explicitly documented (code comment) as distinct from `Event.isExpiredForCurrentUser`/`computePastEventThreshold` (a runtime, grace-period visibility check for an already-viewing user) — this is a one-time, build-time relevance check with no grace period.
*   **And** a regression test fixture covering a short-lived event (ends same day, well before a multi-day image expiry) confirms the pipeline is skipped, and a fixture covering a long-running event (ends after the image's expiry) confirms it runs.

**Note (added via `bmad-correct-course`, Architecture Spine AD-28 Rule 2):** This is a pure optimization layered on top of Story 3.6n, mirroring how Story 3.6h layered the opt-in consent gate on top of Story 3.6e's already-shipped unconditional re-hosting — Story 3.6n may ship and operate correctly without this gate; this story narrows its footprint afterward.

**Depends on:** Story 3.6n.

**Amendment (2026-10-01, `bmad-correct-course`, `sprint-change-proposal-2026-10-01-multi-event-posts.md`):** The relevance gate takes the latest schedule end across **all events** of the post, because the image belongs to the post and several events may share it.

**Clarification (2026-10-03, `bmad-epic-readiness-check`, `batch-cc-023-face-blur-audit-readiness.md`):** "All events" means the events actually kept after `process-ai-job.ts`'s `maxExtractedEventsPerPost` truncation, since only those are ingested. `process-ai-job.ts` does not load `posts.imageUrlExpiresAt` today, so this story adds that one-row read.

**Amendment (2026-10-03, `bmad-create-story`, AD-29 backfill-ownership gap closed, confirmed with the user via `AskUserQuestion`):** This story also owns the `extraction_audit_logs` backfill outcome its own gate produces — `faceDetectionSkippedReason: 'event_relevance_gate'` — by reusing the `backfillFaceDetectionAuditResult` helper Story 3.6n creates (same function signature, same row, targeted by the `auditLogId` Story 3.6p's `writeExtractionAuditLog` now returns). This story does **not** own the `'no_face_reported'` outcome or the real-count outcome when detection actually runs — those are Story 3.6n's own, produced inside its own call site, shipped whether or not this story exists yet (see Story 3.6n's own Correction above). Concretely: this story inserts one additional nested condition into Story 3.6n's existing `if (payload.hasFaceImage === true) { ... }` block, immediately after that check and before 3.6n's timeout-guard check — `if (!isStillRelevant) { backfillFaceDetectionAuditResult(auditLogId, { actualFaceDetectionCount: null, faceDetectionSkippedReason: 'event_relevance_gate' }); } else { /* 3.6n's existing timeout-guard + detection logic, unchanged */ }`.

**Amendment (2026-10-04, `bmad-correct-course`, CC-028):** With `BLUR_FACES_BEFORE_AI` on, detection runs before extraction, when no dates exist, so this gate can no longer skip detection; it still skips the thumbnail's resize, upload and storage (Story 3.21).

### Story 3.6p: Create extraction_audit_logs table and write path for Gemini self-reported extraction signals

**As a** platform operator,
**I want** every extraction's self-reported completeness/face signals stored alongside the ground truth they can be checked against,
**So that** the AI extraction pipeline's accuracy can be evaluated over time instead of self-reported numbers only ever being logged and forgotten.

**Acceptance Criteria:**

*   **Given** the schema defined in Architecture Spine AD-29, **when** this story's migration runs, **then** it creates `extraction_audit_logs` (`postId` FK to `posts.id`, `geminiModel`, `isEvent`, `confidenceScore`, `minScheduleCount`, `expectedScheduleNames` (jsonb), `actualScheduleCount`, `hasFaceImage`, `faceImageCount`, `actualFaceDetectionCount`, `faceDetectionSkippedReason`, `createdAt`), indexed on `postId`.
*   **And** `process-ai-job.ts` writes one row per extraction attempt immediately after Gemini's response is parsed, populating `minScheduleCount`/`expectedScheduleNames`/`hasFaceImage`/`faceImageCount` from the response and `actualScheduleCount` once schedules are persisted.
*   **And** this is a **retrofit onto the already-in-review Story 3.6l and onto Story 3.6m** — `minScheduleCount`/`expectedScheduleNames` (3.6l) and `hasFaceImage`/`faceImageCount` (3.6m) were shipped as log-only fields; this story adds their persistence without changing either story's own extraction/logging behavior.
*   **And** once Story 3.6n/3.6o run, `actualFaceDetectionCount` and `faceDetectionSkippedReason` are back-filled on the same row (`'no_face_reported'` when Story 3.6m's `hasFaceImage = false` skipped detection, `'event_relevance_gate'` when Story 3.6o's expiry check skipped it, `null` with a real count when detection ran).
*   **And** no resolver serving any client-facing GraphQL field ever queries this table (AD-29 Rule 5) — verified by a lint/review check that `extraction_audit_logs` has no import from `apps/backend/src/schema/resolvers.ts`'s hot-path fields.

**Note (added via `bmad-correct-course`, Architecture Spine AD-29):** This table cannot measure `hasFaceImage`'s false-negative rate on its own — rows where it's `false` never get a ground-truth comparison, since Story 3.6n's face-api.js pipeline never runs on them. Closing that gap would require periodically sampling `hasFaceImage = false` rows through face-api.js anyway; left as an explicit future decision, not built here.

**Depends on:** Story 3.6e, Story 3.6l, Story 3.6m (the `hasFaceImage`/`faceImageCount` fields must exist before they can be persisted).

**Amendment (2026-10-01, `bmad-correct-course`, `sprint-change-proposal-2026-10-01-multi-event-posts.md`):** The audit row also records `groupingReason` and the extracted event count. `posts.grouping_reason`/`posts.extracted_event_count` (Story 3.6r) are product-facing and separate from this audit table.

**Corrections (2026-10-03, `bmad-epic-readiness-check`, `batch-cc-023-face-blur-audit-readiness.md`):** The ACs above were written for a flat, one-event extraction and do not fit the as-built multi-event shape (Story 3.6s). Three corrections; the first is mechanical and the other two were design decisions, **both resolved with the user at create-story (2026-10-03): one audit row per extraction attempt with a jsonb array for the per-event data, and `actualScheduleCount` as the extraction-time count written synchronously by `process-ai-job.ts`**. The sweep missed that `confidenceScore` is also per-event since 3.6s; it goes into the same per-event array.
*   **Add `minEventCount`.** Architecture Spine AD-29 Rule 6 says the row records `minEventCount` and `actualEventCount`; the 2026-10-01 amendment above omitted `minEventCount`. `process-ai-job.ts` already reads `payload.minEventCount`. Also add Story 3.6s and Story 3.6r to **Depends on**.
*   **Per-event completeness cannot use scalar columns.** `minScheduleCount` and `expectedScheduleNames` are now per-event fields (`GeminiEventPayload`), so the single `minScheduleCount`/`expectedScheduleNames` columns in the first AC cannot hold a multi-event post's values. The shape is open (AD-29 Rule 6 leaves it to this story): for example a jsonb array with one entry per event, or one audit row per event.
*   **`actualScheduleCount` has no write point in the AI Processor.** The AC says it is populated "once schedules are persisted", but schedules are persisted per event by the ingestor Lambda (`process-ingestion-job.ts`), asynchronously after `process-ai-job.ts` has finished. Either record extraction-time counts in the audit row (simple, but it is the extracted count and not the persisted count AD-29 Rule 2 names) or have the ingestor back-fill the persisted count per event (true ground truth, but a new cross-Lambda write path that also depends on Story 3.6t).

**Correction (2026-10-03, `bmad-create-story` for Story 3.6o, AD-29 backfill-ownership gap closed, confirmed with the user via `AskUserQuestion`):** AC4 above (as originally drafted) said `actualFaceDetectionCount`/`faceDetectionSkippedReason` are "back-filled" by "Story 3.6n/3.6o" without saying which story does which — and this story's own Out of Scope bullet below independently said the same ambiguous thing. Resolved: **each story writes only the outcome it itself produces.** Story 3.6n owns `'no_face_reported'` (its own existing `hasFaceImage !== true` guard) and the real detected count when its pipeline actually runs (`faceDetectionSkippedReason: null`) — both ship with 3.6n alone, independent of whether 3.6o exists yet. Story 3.6o owns only `'event_relevance_gate'`. Neither writes to this table directly in the sense of inserting a row — both call a single new row-targeted update, which requires this story's `writeExtractionAuditLog` (Task 2) to change its return type from `Promise<void>` to `Promise<{ id: string }>` (via Drizzle's `.returning({ id: extractionAuditLogs.id })`), and `process-ai-job.ts`'s success-path call site (Task 3) to capture that `id` into a local variable in scope through the post-level region both 3.6n's and 3.6o's call sites live in. This is a non-breaking addition to this story's own as-drafted write helper (an unused return value is harmless for this story's own Task 4 test assertions, which read the row back from the DB directly rather than from the helper's return value).

### Story 3.6q: Version re-hosted media keys and set a 7-day immutable HTTP cache policy

**As a** subscriber,
**I want** re-hosted event images to be cached efficiently by my browser but stop appearing once they are deleted or replaced,
**So that** pages load fast without a deleted or re-blurred image lingering on my device for a year.

**Acceptance Criteria:**

*   **Given** Architecture Spine AD-28 Rule 9, **when** a post image is re-hosted, **then** the S3 key is content-versioned (`posts/{postId}/full-{hash8}.{ext}`; `hash8` = first 8 hex chars of the SHA-256 of the stored bytes) and `posts.durableImageUrl` holds the resulting CloudFront URL. A shared key-building helper is exported for Story 3.6n's `thumb-{hash8}.jpg` keys.
*   **And** when a post's media is replaced, the previous object is deleted from S3 and its key invalidated in CloudFront (best-effort, failures logged, never failing ingestion).
*   **And** the media CloudFront response-headers policy sends `Cache-Control: public, max-age=604800, immutable` (7 days), replacing the 1-year value; the infra comment is updated to describe versioned keys rather than "write-once" files.
*   **And** a one-time, idempotent backfill migrates existing `posts/{postId}` objects to versioned keys, re-points `posts.durableImageUrl`, then deletes the old objects and invalidates their paths; re-running it is a no-op.
*   **And** no service worker or Cache API image cache is introduced (AD-28 Rule 9).
*   **And** unit tests cover the key helper (stable hash, extension handling) and the rehost write path; infra assertion tests cover the new header value.

**Depends on:** Story 3.6e (re-hosting mechanism), Story 0.33 (media bucket). **Feeds:** Story 3.6n.

### Story 3.6r: Add the event–post link table and multi-event schema

**As a** platform operator,
**I want** an event to be linkable to several posts and a post to yield several events,
**So that** multi-event posts (BUG-051) and cross-post matching (BUG-052) have a data model that does not slow the highest-traffic endpoints.

**Acceptance Criteria:**

*   **Given** Architecture Spine AD-30, **when** the migration runs, **then** `event_posts(event_id, post_id, extraction_ordinal, created_at)` exists (PK `(event_id, post_id)`, index `(post_id, event_id)`, full unique `(post_id, extraction_ordinal)`, both FKs cascade), `events.post_id` is kept as the **primary-post pointer** with its `unique()` dropped, and `events.extraction_ordinal`, `events.detail_level` (`stub|full`), `events.merged_into_event_id`, `events.notified_at` (the single notification marker, AD-30 Rule 10), `posts.grouping_reason`, `posts.extracted_event_count` and `event_slug_aliases` exist. (`schedules.applicable_days_of_week` is **not** added here — it already shipped with Story 1.3k, so this migration must not re-create it.)
*   **And** a unique index on `events (post_id, extraction_ordinal)` (unconditional on `deleted_at`) backs ingestion idempotency; existing rows backfill to ordinal 0 on both tables and get a matching `event_posts` row; a hand-written `CHECK (post_id IS NULL OR extraction_ordinal IS NOT NULL)` prevents a null ordinal from bypassing the unique index.
*   **And** one write helper sets `events.post_id` and inserts the matching `event_posts` row in a single transaction, and a consistency check asserts every non-null `events.post_id` has its `event_posts` row with an equal ordinal; a source-scan test (AD-14 ratchet style) fails if any file other than the helper's module writes `postId` in an `events` insert or update.
*   **And** deleting a post (including profile/account erasure) promotes the next linked post to primary by the primary rule, else sets `events.post_id` null; because `events.post_id` is `ON DELETE SET NULL`, promotion runs in the same transaction **before** the post is deleted, and promoting to a manually linked post (null ordinal) assigns that post's next free ordinal (`max + 1`).
*   **And** `pg_trgm` (`CREATE EXTENSION IF NOT EXISTS`, default schema), a partial trigram GIN index on `events.event_name`, the `CHECK` above and every partial predicate are **hand-written** in the migration SQL (drizzle-kit 0.21 drops `WHERE` predicates; operator-class support is unverified), used for write-path matching only.
*   **And** EXPLAIN plans for `Query.events` and `Query.eventBySlug` on representative seed data show the same join count and no new Seq Scan; `event_post_id_idx` is dropped only if EXPLAIN shows it is not needed beside the composite unique index.

**Depends on:** Story 3.6b, AD-30. Coordinate migrations with Story 3.15.

### Story 3.6s: Extract multiple events per post with grouping rules

**As a** subscriber,
**I want** a post that advertises several distinct events to produce several events, and a single event with several schedules to stay one event,
**So that** events are neither merged nor needlessly split.

**Acceptance Criteria:**

*   **Given** PRD §3.7 "Multi-Event Posts", **when** extraction runs, **then** the Gemini response is `events[]` (each with its own `schedules[]`, `organizerHandle`, per-event `expectedScheduleNames`) plus post-level `groupingReason` (`single-event | program-lineup | dependent-stages | separate-events | roundup`), `minEventCount` and `skippedItems`; `hasFaceImage`/`faceImageCount` stay at the payload root; `groupingRationale` is requested but never persisted.
*   **And** the prompt encodes the ordered grouping rules (strong signals; two weak signals; bounded window; dependent stages and registration windows are schedules) and the roundup rules (event per item only with a readable date **and** location — items missing either go to `skippedItems`; per-post cap, default 10, configurable; reduced confidence for a missing location applies only to non-roundup separate events, AD-30 Rule 5).
*   **And** the per-event schedule schema carries `applicableDaysOfWeek` (BUG-026) and any other schedule field shipped at that time; an output cap is set for the response.
*   **And** timezone inference (3.6a), private-contact classification (3.6i) and performer-leakage guards (3.6j) run **per event**.
*   **And** `poc-ingestion-preview.ts` handles N events, and the four reference posts (`DdV_7Jsk6pw`, `DdT1cgTlJ2k`, `DcntzF0mB7z`, `Ddi9wU6RCRQ`) are regression fixtures: each is run several times and the grouping decision must match on every run.
*   **And** the AJV schema (`extracted-event.schema.ts`) validates the new shape; the extraction call count per post stays exactly one.

**Depends on:** Story 3.6l, Story 3.6r.

**Amendment (2026-10-01, `bmad-correct-course`, CC-024 readiness follow-up):** The extraction call (`callGemini` → `callGeminiGenerateContent`, `apps/backend/src/lib/ai-gateway/`) has no timeout today, and Story 0.i2a/0.i2c (the guarded vendor-call wrapper that would add one) **cannot be created yet**: no Architecture Spine decision for the wrapper exists (AD-1–AD-31 contain none; 0.i2a's own note says it establishes a new AD, and it carries FIND-004's vendor-DPA compliance gate). So this story carries a **minimal inline guard** and does not wait: an `AbortController`-based request timeout on the extraction call and an explicit response-size cap (`maxOutputTokens`), with a timeout surfaced as a retryable job failure, never a hang; a unit test covers both. Story 0.i2c, when it later lands, supersedes this guard by routing the same call through the wrapper — it should delete the inline guard, not stack on it.

**Note (CC-261124-vjh, approved 2026-11-27; planned, not yet built):** Stage per schedule row added by Story 11.4; grouping rule (4) unchanged; `ticketPrice` per event stays in the output.

### Story 3.6t: Ingest multiple events per post, with per-event slugs and notifications

**As a** subscriber,
**I want** each extracted event from a post stored exactly once with a stable URL,
**So that** multi-event posts show up correctly and re-running extraction never duplicates events.

**Acceptance Criteria:**

*   **Given** an `events[]` payload, **when** ingestion runs, **then** one queue message per event is sent carrying `extractionOrdinal`, and `processIngestionJob` first looks up `event_posts(post_id, extraction_ordinal)` and inserts with `onConflictDoNothing` on `(post_id, extraction_ordinal)`, writing the `event_posts` row (with its ordinal) via the Story 3.6r helper. A unique violation on either index or the `event_posts` PK is an idempotent **skip**, never a failure that triggers queue redelivery (AD-30 Rule 3).
*   **And** `ExtractedEventMessage`'s new `extractionOrdinal` field is optional on read: a `DataIngestionQueue` message already enqueued before this story deploys (no `extractionOrdinal` at all — the field does not exist on the producer side yet) is treated as ordinal `0` by `processIngestionJob`, never as a validation failure or a dead-letter. (`ExtractedEventMessage`/`ExtractedScheduleMessage` are plain TypeScript interfaces with no runtime schema validation at the consumer boundary today — verified in `packages/domain/src/events/types.ts` — so this is a behavioral default to implement, not a schema migration.)
*   **And** the slug is `{platformSlug}_{postType}_{platformPostId}` of the primary post plus `~{ordinal}` when ordinal > 0 (AD-16 amendment, Rules 8–9: the separator is `~` because `-` is a valid Instagram shortcode character; e.g. `ig_p_Ddi9wU6RCRQ~2`); `detail_level` is `stub` for roundup-sourced and `CURATOR_GUIDE`-sourced events.
*   **And** schedules (including `applicableDaysOfWeek`) are persisted per event; timezone resolution is per event.
*   **And** notifications are sent per newly inserted event, except for roundup-sourced events (primary post's `grouping_reason = roundup`) and curator-sourced ones, and the send sets `events.notified_at` through the one notify helper (AD-30 Rule 10) — this story defines no marker of its own.
*   **And** re-running ingestion for the same post inserts nothing new.

**Depends on:** Story 3.6r, Story 3.6s, Stories 3.7f and 3.7g (platform post id capture; base platform-prefixed slug).

### Story 3.6ua: Extract EventCardCompact from CalendarCard for cross-context reuse

**As a** developer,
**I want** `WeeklyCalendarView.tsx`'s mobile calendar row card (`{components.event_card_compact}`) extracted into its own standalone, exported `EventCardCompact` component in `packages/ui`,
**So that** Story 3.6u's event-detail Related Events section can render the same mobile compact card the weekly calendar already uses, without either exporting a calendar-internal component with dummy plumbing or duplicating its markup/tokens a second time.

**Acceptance Criteria:**

*   **Given** `WeeklyCalendarView.tsx`'s existing, non-exported `CalendarCard` subcomponent and its `variant === 'list'` rendering path (the actual `{components.event_card_compact}` composition: `EVENT_CARD_COMPACT_CLASS`, `EventCardDateBox size="compact"`, `EventCardMediaSlot size="compact"`, `EventCardStatusBadge`, `EventCardNearbyBadge`, `EventCardRepeatBadge`), **when** this story ships, **then** that rendering is extracted into a new, standalone `EventCardCompact` component in `packages/ui/src/features/events/`, exported from `packages/ui/src/features/events/index.ts`, taking only the props the compact row actually needs (event fields + the badges/date-box/media-slot inputs) — no day-bucket, segment, popover, or `<TSchedule>` generic typing from `CalendarCard`'s own calendar-specific plumbing.
*   **And** `CalendarCard`'s own `variant === 'list'` branch is rewritten to delegate to `EventCardCompact` internally, passing through the same data it already computes today — zero visual or behavioral change to `WeeklyCalendarView.tsx`'s mobile day-list rendering (regression-guarded by its existing test suite, unmodified and green).
*   **And** `EventCardCompact` exposes its own loading/skeleton state matching `{components.event_card_compact}`'s shape (`project-context.md`'s Keep Skeletons in Sync With Their Real Component rule), for Story 3.6u's Related Events section to reuse while its lazy fetch is in flight.
*   **And** `EventCardCompact` is documented/exported for reuse — its own dedicated unit test suite (render, loading-skeleton shape, missing-image fallback per `event_card_compact_thumbnail_fallback`) exists independent of `WeeklyCalendarView.test.tsx`.

**Note:** Split off Story 3.6u's own planned scope at `bmad-create-story` time (2026-10-03) — flagged by a fresh Gate 2 (UI Complexity & Reusability) pass, run via the Freya/UX persona per `story-split-gate.md`: the AC's "mobile calendar compact event card" is not a standalone reusable component today, it is a non-exported subcomponent tightly coupled to `WeeklyCalendarView.tsx`'s own calendar-specific plumbing, and reusing it as-is in a second, unrelated context (event detail) would either require exporting it with dummy calendar props or folding an out-of-AC calendar-module refactor into Story 3.6u itself. Confirmed with the user via `AskUserQuestion`; follows this project's `1.3a`/`1.3b`/`1.6a` single-story-UI-split precedent (lettered suffix directly off the one story that needs it).

**Depends on:** None — pure extraction/refactor of already-shipped code in `packages/ui`; no new backend/schema dependency. Is itself a hard prerequisite for Story 3.6u's Task 3/5 (consumes its exported `EventCardCompact`).

### Story 3.6u: Show all source posts and related events on the event detail page

**As a** subscriber,
**I want** the event detail to link every post an event came from and to show the other events from the same posts,
**So that** I can reach the original posts and discover related events.

**Acceptance Criteria:**

*   **Given** an event with two or more linked posts, **when** I open its detail, **then** the source area lists a link per original post (primary first, then link order) with account name, platform icon, posted-at time and that post's coauthors (unified with Story 0.i6g); the embed and image/video stay on the primary post; a single-post event looks as today.
*   **And** `Event.sourcePosts` returns each linked post with `groupingReason` and `extractedEventCount`, resolved lazily only on the detail page.
*   **And** the related-events section loads lazily when near the viewport in two steps: `Query.relatedEventIds` (an index-driven read of `event_posts` joined to `events`, excluding the current event and any soft-deleted or merged event so "See all N" never counts hidden ones), then `Query.events` with `id in [...]`; it never gates primary content (AD-16 Rule 7).
*   **And** events are grouped by post with labels "Events from [post headline/title]" (account name fallback when the post has no extracted headline); ended events are hidden and the rest sorted happening-now by earliest end, then upcoming by earliest start; each item uses the mobile calendar compact event card; up to **5** per group show inline, then a "See all N events" link opens Story 3.6x's page; the section is hidden when empty; skeletons match the compact card.
*   **And** `Query.events` and `Query.eventBySlug` per-row cost is unchanged (AD-17).

**Depends on:** Story 3.6r, Story 3.6t, Story 1.3j, Story 1.6c, Story 0.i6g (coordinate). Stories 3.7h/3.7i (DB-free embed) are recommended, not required: the existing `Event.instagramEmbed` path already follows `events.post_id`.

**Amendment (2026-10-03, `bmad-create-story`, Gate 2 UI Complexity & Reusability):** Adds Story 3.6ua as a hard prerequisite — the "mobile calendar compact event card" named in this story's own AC is not yet a standalone reusable component; a fresh Gate 2 pass found it is a non-exported subcomponent of `WeeklyCalendarView.tsx`, and recommended (user-confirmed via `AskUserQuestion`) splitting its extraction into new Story 3.6ua rather than absorbing it here. See `3-6u-show-all-source-posts-and-related-events-on-the-event-detail-page.md`'s Dev Notes for the full gate findings.

### Story 3.6v: Match new posts to existing events and enrich them in place

**As a** subscriber,
**I want** the same real-world event advertised by several posts to be one event,
**So that** a thin roundup entry becomes the detailed event when the organizer posts, with my favorites and calendar entries intact (BUG-052).

**Acceptance Criteria:**

*   **Given** an extracted event, **when** ingestion runs, **then** matching runs before insert: candidates by overlapping dates (±2 days) plus trigram name similarity; score by same organizer account (`organizerHandle` or a `PUBLISHER`/`COAUTHOR` association), shared registration/ticket link, date+name similarity and venue; **high** auto-links, **mid** is ingested as its own new event and a suggested-match record is queued for moderator review (approving it is a merge, Story 3.6w; no separate "pending" state), **low** creates a new event. An event absorbs at most one item per post.
*   **And** primary selection (AD-30 Rule 7): organizer-authored (the shared AD-31 Rule 3 predicate, never re-implemented here) over roundup/aggregator/curator, then the post whose extraction has more schedules with a complete date and location, then earlier post, then lower post id.
*   **And** this story ships the shared event-level account-match helper (AD-31 Rule 4) with its `posts.accountId` leg, and the account filter and `isFromSubscribedAccount` use it, so an event promoted from a roundup stays visible to the roundup account's subscribers; Story 3.18 later adds the association leg. A source-scan ratchet fails if either is built without the helper.
*   **And** enrichment is in place: fields with an approved correction or moderator edit are never overwritten (changes queue for moderation); schedules match by date and are updated or added, never deleted while a `calendar_additions` row references them.
*   **And** on promotion the event adopts the matched candidate's `extraction_ordinal`, is re-slugged to name the new primary post, and the old slug is recorded in `event_slug_aliases`; `eventBySlug` resolves aliases only on a miss and returns a permanent redirect to the canonical slug.
*   **And** the redirect is wired into **both** Next.js routes that render `eventBySlug` by slug — `apps/web/src/app/[locale]/events/[slug]/page.tsx` (full page) and `apps/web/src/app/[locale]/@modal/(.)events/[slug]/page.tsx` (intercepted modal) — not only the backend resolver: both call `getEventBySlugCached()` (`apps/web/src/features/events/get-event-by-slug-cached.ts`), which today swallows every failure (including a redirect signal) into a plain `null` return (verified in source); this story must change that helper to distinguish "redirect to canonical slug" from "not found"/"network error" and issue the redirect (e.g. Next's `redirect()`) before `EventDetailWrapper` mounts, so the "no not-found flash" contract (`EXPERIENCE.md` § CC-024 "Redirected slug") holds in both routes, not just one.
*   **And** the first organizer-authored primary post triggers one notification to that account's subscribers when `events.notified_at IS NULL`, setting it via the Story 3.6t notify helper (AD-30 Rule 10).
*   **And** re-running either post creates no duplicate and no extra link.

**Depends on:** Story 3.6t, Stories 3.13–3.15 (roles), Story 3.4n, Stories 3.7g and 3.7h (slug builder and DB-free embed, which a re-slug must keep correct).

**Amendment (2026-10-04, `bmad-create-story`, CC-024 Wave 4B):** The first AC's organizer-account scoring signal is narrowed: `organizerHandle` must be **discounted/ignored** when the new item's source post is roundup-sourced (`posts.grouping_reason = 'roundup'`) or curator-sourced (posting account `accountType = 'CURATOR_GUIDE'`). Story 3.6s's extraction prompt sets `organizerHandle` to the *posting* account when no handle is explicitly tagged on an item (by design, so the handle survives the curator caption being nulled by Story 3.4o) — for a roundup/curator-sourced item that is the curator/aggregator, not the real organizer, and must not be allowed to falsely inflate a match score. Both signals the discount needs (`posts.grouping_reason`, and the curator check underlying `isOrganizerAuthoredPost`) are already computed by `processIngestionJob` (Story 3.6t) and are reused, not re-derived. See `3-6v-match-new-posts-to-existing-events-and-enrich-them-in-place.md` for the full as-built design (candidate query/scoring, the AD-31 Rule 4 helper, promotion/enrichment, and the `eventBySlug`/Next.js redirect wiring).

**Note (CC-261124-vjh, approved 2026-11-27; planned, not yet built):** A new race-pack post is matched into its main event by the dedup scoring first, with `coreEventName` and `activityType` as inputs, never a name key (Story 11.10); registration options and tiers are unioned on enrich; flags recomputed.

### Story 3.6w: Let moderators merge duplicate events, with slug redirects

**As a** moderator,
**I want** to merge two events that turned out to be duplicates,
**So that** users keep their favorites and calendar entries and old links still work.

**Acceptance Criteria:**

*   **Given** two events, **when** a moderator merges B into A with confirmation, **then** B is soft-deleted with `merged_into_event_id = A`, B's favorites and reports are repointed to A (deduplicated per user), B's calendar entries follow schedules (each B schedule maps to the A schedule with the same date, or is copied onto A, and `calendar_additions.schedule_id` is repointed, deduplicated on `(user_id, schedule_id)`), B's slug becomes an alias of A and every alias that targeted B is repointed to A (no chains), and `notified_at` keeps the earlier non-null value. **No `event_posts` row is ever deleted**: links to posts A does not yet link are repointed to A; links to posts A already links stay on soft-deleted B and are excluded from reads (AD-30 Rule 9). The merge journal that makes the undo window work is owned by this story and must preserve those link rows.
*   **And** a suggested-match review list (mid-confidence matches from Story 3.6v) lets a moderator accept or reject; an undo window matches the soft-delete undo pattern.
*   **And** old links redirect to the survivor through Story 3.6v's alias mechanism.

**Depends on:** Story 3.6v, Story 4.7b, Story 0.47 (new — ConfirmActionDialog primitive).

**Amendment (2026-10-05, `bmad-create-story`, CC-024 Wave 5):** Gate 2 surfaced two UI-architecture decisions and one scope question, all resolved with the user via `AskUserQuestion` (recommended option chosen in each case):
1. **IA placement.** `EXPERIENCE.md`'s CC-024 pass calls this "two additions to the Moderator Tools tabbed shell," but that document's earlier Shell B entry listed only two tabs. Resolved: the suggested-match review list and merge action live as a **new fourth tab, "Duplicate Events,"** on the existing `/moderator/tools` `TabbedShell` (after Actor Runs, Unprocessed Payloads, Accounts) — matching the direct precedent already set by Story 3.6g's own "Accounts" tab extension of this same shell. `EXPERIENCE.md`'s Shell B entry is stale and needs a future `bmad-ux` pass to list all four tabs (recorded in this story's own Dev Notes in the meantime).
2. **Confirmation dialog.** The merge confirmation needs true focus-trap/focus-return semantics no existing primitive in this codebase provides. Resolved: split into new prerequisite **Story 0.47** ("Build the reusable ConfirmActionDialog primitive," `packages/ui`), rather than building it inline.
3. **Manual/direct merge flow out of scope.** `EXPERIENCE.md`'s passing mention of a "direct duplicate-cleanup flow" (picking any two arbitrary events to merge, not just approving a matcher-flagged suggestion) is not described by this story's own AC text above and has no UI spec. Resolved: out of scope for this story; tracked forward as backlog idea **IDEA-062**.

Beyond the literal AC text above, this story's creation also added (per this workflow's "leave the system working end-to-end" mandate, not a new user-facing feature): extending `Query.moderatorPendingItemCount` (the Moderator Pending-Item Badge) to also count pending suggested matches — already required by the PRD's own 2026-10-02 FR114 amendment to that badge, but not yet implemented by any story since no suggestion rows existed before Story 3.6v and no moderator-facing read of them existed before this story; and guarding the existing `restoreEvent(action: RESTORE)` mutation against a merged event (it would otherwise "restore" an event with none of its favorites/calendar entries/links, all already repointed to the merge winner, into a reachable but broken active state). See `3-6w-let-moderators-merge-duplicate-events-with-slug-redirects.md` for the full as-designed merge/undo mechanics (the `event_merges` journal table, `mergeEvents`/`undoEventMerge`).

**Note (CC-261124-vjh, approved 2026-11-27; planned, not yet built):** Registration options and tiers are unioned on merge; `computeDisplayFlags` and the composer run on the merged event; moderator edits never overwritten.

### Story 3.6x: Show all events from a post on a post collection page

**As a** subscriber,
**I want** a page listing every event from a post,
**So that** I can browse a roundup or multi-event post's events when there are more than the inline limit.

**Acceptance Criteria:**

*   **Given** the "See all N events" link from Story 3.6u, **when** I open it, **then** a post collection page (route roughly `/posts/{platformSlug}/{postType}/{platformPostId}/events`, finalized in the `bmad-ux` pass) lists the post's events.
*   **And** the page **reuses the existing event-list UI and logic** (`EventListView`, `PageContainer`/`PageHeader`/`GridContainer`, `useListPaginationController`, infinite scroll, context-aware Next/Previous detail navigation) with no parallel list implementation; data comes from `Query.relatedEventIds` (post variant) then `Query.events` with `id in [...]`.
*   **And** the title/meta are set via `generateMetadata` per project rules.

**Depends on:** Story 3.6u.

### Story 3.6y: Respect weekday-narrowed schedules in day-of-week filtering

**As a** subscriber filtering by day of week,
**I want** a schedule that applies only on certain weekdays to match only those weekdays,
**So that** a Monday-only promo does not show up for every Friday inside its span (BUG-026).

**Acceptance Criteria:**

*   **Given** a schedule with `applicableDaysOfWeek`, **when** the day-of-week filter or calendar occurrence logic evaluates it, **then** only the stated weekdays inside its span match; schedules with the field unset behave as today.
*   **And** `buildEventsQueryCondition` and the date-range overlap in `drizzle-where` honor the field; EXPLAIN evidence shows no regression on `Query.events` (AD-17).

**Depends on:** Story 1.3k (the `applicable_days_of_week` column and calendar occurrence logic already ship there), Story 1.3j.

### Story 3.6z: Automatically enqueue new scraped posts for extraction within quota

**As a** subscriber,
**I want** newly scraped posts from my subscribed accounts to be extracted automatically,
**So that** events appear without my selecting each post (BUG-039; PRD §3.4/§3.5).

**Acceptance Criteria:**

*   **Given** a scrape completes, **when** new posts are persisted for a subscribed account, **then** they are enqueued automatically using the existing Tier 1/Tier 2 key round-robin and quota checks; posts without an available key or quota stay for manual selection (PRD §3.10), which remains for older posts.
*   **And** multi-event and roundup rules (Stories 3.6s/3.6t) apply to auto-extracted posts, and `CURATOR_GUIDE` minimization (Story 3.4o) is unchanged.
*   **And** `enqueuePostForProcessing` is idempotent so a post is never enqueued twice.

**Depends on:** Story 3.5, Story 3.6t (and Story 3.6s's inline Gemini timeout guard on the shared extraction call). Soft: FIND-061 diagnosis.


---

### Story 3.7: Display extracted events to the user

**As a** user,
**I want** to see the events that have been extracted from my subscribed social media accounts,
**So that** I can see the results of the event extraction process.

**Acceptance Criteria:**

*   **Given** I have subscribed to at least one social media account,
*   **And** the system has extracted events from that account,
*   **When** I navigate to my "Feed" page,
*   **Then** I see a list of events that have been extracted from my subscribed accounts.
*   **And** I can view the events in a calendar view or a card view.
*   **And** the events are fetched via the backend GraphQL API using the Unified Query DSL (Story 1.3a), scoped to events sourced from the current user's subscribed accounts — not directly from the database.

**Amendment (2026-08-10, added via bmad-create-story during this story's own creation):** The single AC list above is expanded in the full story file with an explicit auth requirement (the /feed page requires a logged-in user, matching the /favorites and /my-calendar precedent - unauthenticated visitors are redirected to /login) and the UX scenario doc's (design-artifacts/C-UX-Scenarios/03-alex-discovers-his-feed/03.1-alex-discovers-his-feed.md) exact zero-events empty-state copy and CTA ("Your feed is empty! Subscribe to social media accounts to see their events here." plus a "Manage Subscriptions" button). Two real design decisions were resolved with the user via AskUserQuestion: (1) the same UX scenario doc's softly-optional "Feed-Specific Filters: filter by specific subscriptions" (03.4-viewing-the-feed.md) is explicitly deferred out of this story's scope - epics.md's AC never required it, and it implies a new reusable subscription-picker component with no second consumer yet; (2) "events from my subscribed accounts" is expressed as a new server-side, auth-scoped Unified Query DSL field, isFromSubscribedAccount, added to the events resolver's fieldMap (apps/backend/src/schema/resolvers.ts:872-909) as an EXISTS subquery correlated on the server-known userId - mirroring the existing isFavorited/isAddedToCalendar pattern exactly - rather than a client-composed sourceSocialMediaAccountId in [...] list. The join is events.postId -> posts.id -> posts.accountId (uuid) -> socialMediaAccountProfiles.id -> subscriptions.accountId / subscriptions.userId (the user-suggested correction during this story's creation), not the fragile events.sourceSocialMediaAccountId (text, platform-native ID) path the initial analysis considered. Gate 2 (story-split-gate.md), run fresh during this story's creation (Epic 3's swept epic-3-readiness.md only covers Gate 1/3), additionally found that this story's planned calendar view would be a third near-duplicate of week-navigation/status-mapping/schedule-flattening logic already copy-pasted between Discovery's CalendarView.tsx and My Calendar's my-calendar-content.tsx - split into prerequisite **Story 3.7a** (see below) rather than landing a third copy.

**Depends on:** Story 3.2, Story 3.6b, Story 1.3a, Story 1.3b, Story 1.3c, Story 1.5, Story 1.5a, Story 2.6, Story 3.7a.

### Story 3.7a: Extract shared weekly-calendar-controller hook

**As a** developer,
**I want** the week-navigation, loading/error status mapping, and schedule-flattening logic that Discovery's calendar view and My Calendar already duplicate to live in a single shared hook,
**So that** Story 3.7's Feed calendar view doesn't become a third copy of the same ~60-80 lines, and future calendar-view consumers have one implementation to depend on.

**Acceptance Criteria:**

*   **Given** apps/web/src/features/events/CalendarView.tsx (Discovery) and apps/web/src/app/[locale]/my-calendar/my-calendar-content.tsx (My Calendar) each independently implement getSunday/getSaturday week-boundary math, weekStart/weekEnd derivation, handlePrevWeek/handleNextWeek/handleToday navigation (including their calendar_week_navigated PostHog events), a status === 'pending' ? 'loading' : status mapping, and schedule-flattening from GetEventsQuery-shaped data into WeeklyCalendarView's schedules prop,
*   **When** this story extracts that shared logic into a single hook (useWeeklyCalendarController) in packages/ui/src/hooks/,
*   **Then** the hook accepts whatever varies per caller (the query-condition builder/fetch function, translation label strings) as parameters, and returns { weekStart, weekEnd, schedules, status, errorMessage/errorDetail, handlePrevWeek, handleNextWeek, handleToday } for the consuming component to pass straight into WeeklyCalendarView.
*   **And** CalendarView.tsx and my-calendar-content.tsx are refactored to use the new hook, with no behavior change (same PostHog events fire, same week math, same rendered output) - verified by their existing tests continuing to pass unmodified in assertions (only setup/mocking may change).
*   **And** the hook itself has unit test coverage for week-boundary math, navigation, and schedule-flattening.

**Note (2026-08-10, added via bmad-create-story while drafting Story 3.7):** Story 3.7's own creation found that its planned calendar view (Feed) would be a third near-byte-for-byte duplicate of week-navigation/status-mapping/schedule-flattening logic already copied between Discovery's CalendarView.tsx and My Calendar's my-calendar-content.tsx (the latter currently in review status). Surfaced by Gate 2 (story-split-gate.md), run fresh via the Freya persona since Epic 3's swept epic-3-readiness.md only covers Gate 1/3. User confirmed via AskUserQuestion to split this out as its own prerequisite story rather than accept a third duplication or fold the two-file refactor into Story 3.7's own scope. Positioned as a lettered suffix directly off Story 3.7, per story-split-gate.md's "single-story split" numbering rule, since the trigger is specifically Story 3.7's addition of a third consumer.

**Depends on:** Story 1.5 (Discovery calendar view), Story 2.6 (My Calendar).

### Story 3.7b: Filter the Feed page by specific subscribed account

**As a** user with multiple social media account subscriptions,
**I want** to narrow my Feed to events from one or a few specific subscribed accounts,
**So that** I can focus on a subset of my subscriptions instead of always seeing everything at once.

**Acceptance Criteria:**

*   **Given** I have more than one active subscription,
*   **When** I open a subscription filter on the Feed page,
*   **Then** I can select one or more of my subscribed accounts to narrow the Feed's card/calendar results to just those accounts' events, combined with the existing search/type/category filters and the base subscribed-accounts-only scope.
*   **And** this uses a new reusable subscription-picker filter component (multi-select), since none exists yet.

**Note (2026-08-10, added via bmad-create-story while drafting Story 3.7):** design-artifacts/C-UX-Scenarios/03-alex-discovers-his-feed/03.4-viewing-the-feed.md softly describes this as a possible "Feed-Specific Filter" ("there may be an option to filter by specific subscriptions"), but epics.md's original Story 3.7 AC never required it. User confirmed via AskUserQuestion during Story 3.7's creation to defer it as its own follow-up story rather than build it now or silently drop it, since it implies a new reusable filter component with no second consumer yet. Positioned as a lettered suffix directly off Story 3.7, matching the 3.7a sibling.

**Depends on:** Story 3.7.

### Story 3.7c: Event-list image display — hotlink-only with graceful degrade and opted-in prominent card

**As a** user browsing the event list/grid,
**I want** a scraped event's image to load reliably or degrade gracefully, and to see visually which accounts have opted into richer image display,
**So that** I never see a broken-image icon, and opting in feels like a real, visible product benefit rather than an invisible backend flag.

**Acceptance Criteria:**

*   **Given** a non-opted-in account's event card, **when** it renders, **then** it hotlinks `Post.imageUrl` directly (no re-hosted source) as a small/secondary visual element, matching PRD §3.16.
*   **Given** `Post.imageUrlExpiresAt` has passed (checked client-side where available, to preempt rather than wait on `onError`) or the hotlinked image fails to load, **when** the card renders, **then** a defined fallback/placeholder state is shown — never a broken-image icon, and never `durableImageUrl` (Story 3.6h guarantees it's null for non-opted-in accounts anyway).
*   **Given** an opted-in account's event card, **when** it renders, **then** it uses a visually distinct, more prominent card variant — the image is the visual center of interest, not a small thumbnail — sourced from `Post.durableImageUrl`.
*   **And** `SocialMediaAccountProfile.profileImageUrl` is never rendered on any card, for any account, opted-in or not (PRD §4.5/§3.16 — unconditional, independent of image-storage opt-in).
*   **And** this story's visual specifications (the prominent-card layout specifically) will be provided as reference card-layout images/mockups by the product owner ahead of implementation, rather than fully specified in text here — `bmad-create-story` or `bmad-ux` should pull those in when this story is actually drafted for development.

**Note (2026-09-02, added via `bmad-correct-course`, `sprint-change-proposal-2026-09-02.md`):** Implements the minimization doc's §3.1/§3.2 display decisions. The "opted-in gets a visually distinct card, sourced from `durableImageUrl`" design was explicitly confirmed during this correct-course session as the resolution that makes Story 3.6g/3.6h's opt-in flag a felt product incentive, not just a legal formality.

**Amendment (2026-09-12, added via `bmad-create-story` while drafting this story):** Found that AC1/AC2 above (hotlink-default-state rendering + graceful-degrade fallback) had already been independently re-specified — via the same reference screenshots this story's own last AC bullet anticipated — as `Epic 1.i1`'s Stories **1.i1a** (shared `event_card_*` primitive owning image-slot sizing/fallback), **1.i1c** (replace the local placeholder with the shared fallback), and **1.i1e** (adopt the primitive into the masonry default state), all formed 2026-09-11 via `bmad-form-epics` from `FIND-023`/`IDEA-017` and still `backlog`, unimplemented. AC3 (opted-in prominent card) is unaffected either way — Story 1.3b's AC17 already ships it, and 1.i1e's own AC explicitly keeps it unchanged. User confirmed via `AskUserQuestion` (offered: narrow-and-depend / keep-self-contained / mark-superseded) to narrow this story rather than duplicate that work: this story's own implementation is now limited to AC4 (the `profileImageUrl`-never-rendered guard, which no story in Epic 1.i1 covers) plus a regression check that AC3's already-shipped path survives 1.i1e's changes intact. See the story file for the full narrowed AC/task list.

**Depends on:** Story 1.3b (EventCard), Story 3.6h, Story 1.i1a, Story 1.i1c, Story 1.i1e (added 2026-09-12).

### Story 3.7d: Event-detail image display — oEmbed transition with fallback

**As a** user viewing an event's detail page,
**I want** the source Instagram post shown as a proper platform embed rather than a bare hotlinked image,
**So that** the display reads as clearly platform-sanctioned rather than presenting the image as FestDaily's own.

**Acceptance Criteria:**

*   **Given** an event's detail page renders its source post's image, **when** this story ships, **then** it uses an embedded Instagram post (oEmbed-style) instead of a raw hotlinked `Post.imageUrl`.
*   **And** this does not change the event-lifecycle display window already planned for personal-data-bearing images (the 7-30 day Discovery→Archive transition referenced in the minimization doc §3.3) — the embed is a retention/copyright improvement, not a personal-data-exposure fix, and remains subject to that same bound whenever it's built.
*   **Given** the source post is deleted, the account is set private, or Instagram's embed API otherwise fails, **when** the detail page renders for a non-opted-in account, **then** a "content no longer available" state is shown — it does NOT silently fall back to a raw hotlinked `Post.imageUrl`.
*   **Given** the same failure for an opted-in account, **when** the detail page renders, **then** it falls back to `Post.durableImageUrl` — acceptable since storage was already consented to.
*   **And** `SocialMediaAccountProfile.profileImageUrl` is never independently rendered here either — the oEmbed's own Instagram-chrome avatar (Instagram's UI, not FestDaily's) is not equivalent to FestDaily displaying the profile photo itself.

**Note (2026-09-02, added via `bmad-correct-course`, `sprint-change-proposal-2026-09-02.md`):** Implements the minimization doc's §3.3/§3.4. The 7-30 day lifecycle-window mechanism itself is explicitly out of scope for this story (not yet designed anywhere) — flagged as a dependency this story's own display logic should account for once that mechanism exists, not built here.

**Amendment (2026-09-04, added via `bmad-create-story` while drafting this story):** Gate 1 (run fresh via `runSubagent`, Winston persona — Epic 3's swept `epic-3-readiness.md` predates this story and Stories 3.7c/3.7d were never covered by it) found this story cannot be implemented frontend-only: AC3/AC4's opt-in-aware failure branching needs a typed success/error signal from Instagram's oEmbed mechanism, which the client-side `embed.js` widget does not provide, and any direct call to Meta's oEmbed API from the browser is additionally blocked outright by Instagram's `Cross-Origin-Resource-Policy: same-origin` response header regardless of credentials. Live research during this story's creation found Meta reversed its 2020 access-token requirement on 2026-06-15 — `GET https://graph.facebook.com/v25.0/instagram_oembed?url=<post_url>` now works tokenless, no App Review, for public posts, returning JSON (`html` on success, a typed error for deleted/private posts), documented at ~1,000 req/hour — so no Meta App credential/IaC is needed, only a backend-proxied call. Split into new prerequisite **Story 3.7e** (adapter + `Event.instagramEmbed` resolver field + rate-limit-safe caching) rather than the frontend calling Instagram directly or absorbing backend logic into this story. User confirmed the single-combined-story split (rather than separately splitting out credential provisioning, moot given the tokenless endpoint) via direct confirmation during this story's creation. Gate 2 (run fresh via `runSubagent`, Freya persona) additionally found the embed itself needs a new dedicated `InstagramEmbed.tsx` component (its own loading/ready/unavailable/fallback state machine) rather than another branch bolted onto `EventImage.tsx`'s existing image/video state machine, plus confirmed no existing `DESIGN.md`/`EXPERIENCE.md` content specifies this embed's visual treatment — both folded directly into this story's own AC/task list below (not a separate story, since both are single-consumer, story-3.7d-only concerns). Gate 3 (run fresh, Winston persona) found no need to generalize this into a shared `EmbedAdapter` interface yet (only one consumer exists; Story 3.7c stays hotlink-only with no embed concept), deferring generalization until a second embed-needing platform story actually appears.

**Depends on:** Story 1.6a (EventDetailView), Story 3.6h, Story 3.7e (new prerequisite, added 2026-09-04).

### Story 3.7e: Instagram oEmbed backend integration — adapter and resolver field

**As a** developer,
**I want** a backend adapter and GraphQL resolver field that proxies Instagram's tokenless oEmbed endpoint and applies the existing image-storage opt-in fallback rule server-side,
**So that** Story 3.7d's event-detail page can render a real platform embed with a reliable, typed "unavailable" vs. "available" signal — something the frontend cannot determine on its own, since Instagram's oEmbed response is only reachable server-side (its `Cross-Origin-Resource-Policy: same-origin` header blocks direct browser calls) and the opt-in-aware fallback rule already lives in the backend (`isImageStorageOptedIn`, Story 3.6h).

**Acceptance Criteria:**

*   **Given** a `Post.originalPostUrl` (or `sourcePostUrl` when it is an Instagram URL) for an event's source post, **when** a new `InstagramOEmbedAdapter` (`apps/backend/src/lib/adapters/instagram-oembed-adapter.ts`, following this project's established external-service adapter pattern) is called with that URL, **then** it calls `GET https://graph.facebook.com/v25.0/instagram_oembed?url=<url>` (no access token required — Meta's 2026-06-15 tokenless reversal) and returns a typed result: `{ status: 'AVAILABLE', html: string }` on a successful JSON response, or `{ status: 'UNAVAILABLE' }` for any non-2xx/error response (deleted post, private account, invalid URL, or any other adapter failure) — mirroring the project's existing best-effort external-call patterns (e.g. `rehostPostImageSeam`'s failure handling, Story 3.6e).
*   **And** the adapter's calls are cached (e.g. keyed by post URL, a bounded TTL) so that repeated requests for the same event within the cache window do not re-call Instagram's endpoint, keeping usage well under Meta's documented ~1,000 requests/hour tokenless budget as event-detail traffic grows.
*   **And** a new `Event.instagramEmbed` GraphQL field (not exposed as a raw pass-through of the adapter — computed by a resolver) returns a typed union/shape the frontend can render directly: on `AVAILABLE`, the embed `html`; on `UNAVAILABLE` for a NON-opted-in account (`isImageStorageOptedIn = false`, joined the same way Story 3.6h's `Event.imageUrl` resolver already joins it), a status indicating no fallback is available (frontend renders "content no longer available", per Story 3.7d AC3); on `UNAVAILABLE` for an OPTED-IN account, a status carrying `Post.durableImageUrl` as the fallback (per Story 3.7d AC4) — reusing the exact opt-in join/flag Story 3.6h's `Event.imageUrl` resolver already established, not a second parallel opt-in check.
*   **And** this field is resolved only when requested (GraphQL field-level resolution — no eager fetch on every `Event` query), since it triggers a real external network call and should not slow down list/grid queries that never render an embed.

**Note (2026-09-04, added via `bmad-create-story` while drafting Story 3.7d, Gate 1/Gate 3 findings):** Split out because Story 3.7d's AC3/AC4 (opt-in-aware failure branching on embed unavailability) cannot be satisfied by a frontend-only implementation — Instagram's oEmbed response is only reliably obtainable server-side (browser calls are blocked by Instagram's own `Cross-Origin-Resource-Policy` header, independent of the credential question), and the opt-in flag/join this story reuses already lives in the backend per Story 3.6h. Scoped as a single combined story (adapter + resolver, no separate credential/IaC story) because Meta's 2026-06-15 tokenless-oEmbed reversal means no Meta App credential is needed at all — confirmed via live research during this story's creation (see Story 3.7d's Amendment note for the citations). Not generalized into a shared `EmbedAdapter` interface (Gate 3) since Story 3.7c (the only sibling image-display story) stays hotlink-only with no embed concept — single consumer today.

**Depends on:** Story 3.6h (opt-in flag + gated `Event.imageUrl` join pattern this story mirrors), Story 3.3a (`posts` table, `originalPostUrl`/`postUrl`).

### Story 3.7f: Capture each post's platform post id and permalink type at scrape time

**As a** developer,
**I want** every scraped post to store its platform post id and its real permalink type (`p`, `reel`, ...),
**So that** event slugs and the DB-free oEmbed lookup (Architecture Spine AD-16) can be built from data captured once, never re-parsed or assumed.

**Acceptance Criteria:**

*   **Given** Architecture Spine AD-16 Rule 2, **when** `persistScrapedPost()` (`apps/backend/src/lib/posts/persist-scraped-post.ts`) persists a post, **then** `posts.platformPostId` and `posts.platformPostType` (new nullable columns) are populated by a new sibling parser next to `parseImageUrlExpiry()` in `@festgrid/domain/scraper`, derived from `postUrl`/`originalPostUrl`, capturing the real `/p/` vs `/reel/` type rather than assuming one.
*   **And** a post whose URL cannot be parsed keeps both columns null (never a guessed value); existing rows are **not** backfilled (fix-going-forward only, AD-12 Rule 5 precedent).
*   **And** the parser is pure, lives in `packages/domain`, and has 100% unit-test coverage including `/p/`, `/reel/`, `/reels/`, trailing slashes, query strings and non-Instagram URLs; platform codes come only from `platform-registry.ts` (`getPlatformSlug()`/`getPlatformByCode()`), never a new mapping.
*   **And** the Drizzle migration is generated and reversible.

**Note (2026-10-01, `bmad-correct-course`, CC-024):** Carved out of IDEA-028 (platform-prefixed event slugs) so the slug and embed work can ship as separate, reviewable stories. Prerequisite of Story 3.6t.

**Depends on:** Story 3.3a (`posts` table, `persistScrapedPost`), Story 3.3c (platform-slug registry).

### Story 3.7g: Build platform-prefixed event slugs at ingestion

**As a** subscriber,
**I want** an event's URL to name the platform post it came from (e.g. `ig_p_Cx9uWttkSN`),
**So that** links are readable and the embed can be resolved from the URL alone.

**Acceptance Criteria:**

*   **Given** Architecture Spine AD-16 Rules 1, 3 and 4, **when** `buildEventInsertValues()` (`packages/domain/src/events/build-event-insert-values.ts`) builds an event whose source post has `platformPostId`/`platformPostType`, **then** `events.slug` is `{platformSlug}_{postType}_{platformPostId}`; slug generation moves out of `schema.ts`'s `$defaultFn`; the function only reads the already-populated columns and performs no parsing.
*   **And** an event with no resolvable platform post keeps the legacy `randomBytes(6).toString('hex')` slug unchanged (unambiguous by shape).
*   **And** existing events keep their hex slugs (no backfill); parsing splits on the first two `_` only.
*   **And** this story builds the **base** slug (ordinal 0). The `-{ordinal}` suffix for further events from one post is added by Story 3.6t, and re-slugging with an alias on a primary-post change by Story 3.6v (AD-16 amendment, AD-30).
*   **And** `prd.md`'s stale "Nano ID" slug description is confirmed corrected (PRD sections 4.1, 4.4, 8.2).

**Depends on:** Story 3.7f, Story 3.6b (ingestion).

### Story 3.7h: Resolve Instagram oEmbed from the event slug without a database lookup

**As a** subscriber,
**I want** the event-detail embed to start loading from the URL alone,
**So that** the detail page does not wait for the event query before the embed round trip begins.

**Acceptance Criteria:**

*   **Given** Architecture Spine AD-16 Rule 6, **when** a new backend query receives an event slug of the form `{platformSlug}_{postType}_{platformPostId}`, **then** it reconstructs the permalink from the slug alone (no `posts` join) and calls the existing `resolveInstagramOEmbed()`/`instagramOembedCache` unchanged; `apps/backend` remains the sole owner of the Meta call, cache and credentials.
*   **And** a legacy hex slug returns a typed "not resolvable from slug" result so the caller can fall back to the existing `Event.instagramEmbed` path (Story 3.7e).
*   **And** the existing opt-in-aware fallback rule (Stories 3.6h/3.7e) still applies to the result.
*   **And** the query stays correct after a primary-post change because the slug always names the primary post (AD-30/AD-16 amendment).

**Depends on:** Story 3.7g, Story 3.7e.

### Story 3.7i: Fetch the event-detail oEmbed in parallel with the event query

**As a** subscriber,
**I want** the event details to render without waiting on Instagram,
**So that** the page is fast even when the embed is slow.

**Acceptance Criteria:**

*   **Given** Architecture Spine AD-16 Rule 7, **when** `EventDetailWrapper.tsx` mounts, **then** `instagramEmbed` is removed from `getEventBySlug.graphql` and a second, independent React Query hook calls Story 3.7h's query; both fire on mount in parallel, and primary content renders off the event query alone.
*   **And** `InstagramEmbed.tsx` keeps its own loading state machine (Story 3.7d) driven by the new hook; the full-page route and the intercepted modal route both use it; no `loading.tsx` is added to the modal route.
*   **And** legacy-slug events fall back to the existing embed behavior.

**Depends on:** Story 3.7h, Story 3.7d, Story 1.6c (`eventBySlug` dedupe).

### Story 3.8: Push notifications for extracted events

**As a** user,
**I want** to receive a push notification when a new event is extracted from one of my subscribed accounts,
**So that** I can be immediately informed about new events.

**Acceptance Criteria:**

*   **Given** I have subscribed to a social media account,
*   **And** I have enabled push notifications in my settings,
*   **When** a new event is successfully extracted from the account,
*   **Then** I receive a push notification on my registered devices.
*   **And** the push notification contains the event name and a short description.

**Depends on:** Story 0.12, Story 2.9.

**Amendment (2026-10-01, `bmad-correct-course`, `sprint-change-proposal-2026-10-01-multi-event-posts.md`):** Notifications are sent **per extracted event**, except events sourced from a `roundup` post (none, since the posting account is not the organizer). One notification is also sent the first time an event gains an organizer-authored primary post (Story 3.6v). Both paths share one marker, `events.notified_at`, owned by AD-30 Rule 10 (set by a single notify helper; a merge can never re-fire it). FIND-061 (no new-event notification has ever been received) is to be diagnosed before relying on this path.

### Story 3.9: Implement API key quota management

**As a** user who has subscribed to a popular account,
**I want** the system to fairly use the API keys from all subscribers,
**So that** event extraction is reliable and not dependent on a single user's quota.

**Acceptance Criteria:**

*   **Given** there are multiple users subscribed to the same social media account,
*   **When** the system needs to process a post from that account,
*   **Then** it uses the AI Gateway Adapter's (Story 0.13) Tier 1/Tier 2 quota-management algorithm to select which user's API key to use — this story does not reimplement key-selection or usage-tracking logic, which already lives in Story 0.13.
*   **And** end-to-end/integration tests confirm the observable behavior across ≥2 real subscribers: when Subscriber A's key is exhausted/invalid, extraction continues using Subscriber B's key, and per-key usage counters visibly reset at the start of a new billing cycle.

**Note:** AC corrected by Gate 1 (`story-split-gate.md`), surfaced by the Epic 3 readiness sweep (`bmad-epic-readiness-check`) — FR24's quota algorithm is already fully implemented by Story 0.13's AC. This story is narrowed from "implement the algorithm" to "verify its observable multi-subscriber behavior end-to-end," avoiding two stories independently owning the same logic.

**Depends on:** Story 0.13.

### Story 3.9a: Display in-app queue status and API key health

**As a** user who has subscribed to social media accounts,
**I want** a dedicated "Queue Status" section in my user menu showing how many of my subscribed posts are still pending extraction and whether my own API keys are healthy,
**So that** I understand extraction progress and can react if one of my keys needs attention.

**Acceptance Criteria:**

*   **Given** I have one or more active subscriptions, **when** I open "Queue Status" from my user menu, **then** I see, for each active subscription, the social media account's display name and the count of that account's posts still pending extraction (`posts.isExtracted = false`, scoped to that `accountId`).
*   **And** I see the status of each of my own API keys (`api_keys.isValid`) as "Active" or "Invalid" — a live "Rate-limited" state is explicitly out of scope for this story, since Story 0.13's adapter treats rate-limiting as a transient, in-request-only condition and persists nothing to `api_keys` for it (only `isValid`/`invalidAttempts` are durable); a future story may add a persisted rate-limit signal if needed.
*   **And** if any of my keys is `Invalid`, a warning is shown with a link to `/settings/api-keys` (Story 3.1b) to resolve it.
*   **And** this page requires authentication and shows only the signed-in user's own subscriptions/keys.

**Note (2026-08-11, added via `bmad-create-story` while drafting Story 3.9):** Surfaced by Gate 2 (`story-split-gate.md`), run fresh via the Freya persona since Story 3.9's own scope (backend verification tests only, per its Gate-1-corrected AC) has no UI. FR23 ("A dedicated section within the user menu will display the real-time queue status of posts pending extraction") is mapped to Epic 3 in the PRD's FR-to-epic table, and Story 0.13's own `Out of Scope` section explicitly anticipated "Story 3.9 (UI-facing aspects)" would own it — but Story 3.9's AC was later narrowed by the Epic 3 readiness sweep's Gate 1 correction to drop all UI, leaving FR23 mapped to Epic 3 with no story anywhere implementing it. Draft (non-authoritative) UX content already exists at `design-artifacts/C-UX-Scenarios/04-alex-extracts-events/04.8-in-app-queue-status.md`, describing this exact screen, but was never promoted into the authoritative `DESIGN.md`/`EXPERIENCE.md`. User confirmed via `AskUserQuestion` during Story 3.9's creation to split this off as its own prerequisite story rather than silently re-absorb it into 3.9 or leave FR23 permanently orphaned. Positioned as a lettered suffix directly off Story 3.9 per `story-split-gate.md`'s "single-story split" numbering rule. (A related but distinct draft page, `04.6-quota-management-display.md` — a quota progress bar on the *manual post selection* screen — belongs to Epic 5's manual-extraction flow, not this story; not in scope here.)

**Depends on:** Story 0.13, Story 3.1a, Story 3.1b, Story 3.3a.

### Story 3.10: Email notifications for queued posts

**As a** user,
**I want** to receive an email notification when my subscribed posts are not being processed due to API quota issues,
**So that** I can take action to resolve the problem.

**Acceptance Criteria:**

*   **Given** a user's subscribed posts have been in the processing queue for a configurable number of days (default: 3),
*   **And** the number of queued posts exceeds a configurable threshold (default: 3),
*   **When** the system checks for long-queued posts,
*   **Then** an email notification is sent to the user.
*   **And** the email suggests contributing an additional API key.

**Amendment (2026-08-11, added via `bmad-create-story` during this story's own creation):** `Depends on` updated to add Story 0.27. Full context-engine analysis found this story needs a new scheduled Lambda with a real SES send grant; the swept `epic-3-readiness.md` didn't anticipate this (its Gate 1/3 sweep predates this story's own creation and only covers already-drafted stories), and neither Story 0.14 (predates this story, only provisioned the Lambdas known at the time) nor Story 0.25 (scoped only to reconciling `L_API`'s own SES grant) covers a brand-new Lambda's grant. Split into new Story 0.27 per `AskUserQuestion` confirmation rather than built ad hoc inside this story. See Story 0.27's Note and this story's own implementation-artifact Dev Notes for the full analysis.

**Depends on:** Story 0.15, Story 0.27, Story 3.1a, Story 3.3a.

### Story 3.11: View events for a social media account

**As a** visitor,
**I want** a dedicated page showing all events sourced from a single social media account,
**So that** I can browse an account's events directly — e.g. via a shared link — without needing to log in or be subscribed to it.

**Acceptance Criteria:**

*   **Given** a `social_media_account_profiles` row exists (Story 3.1a) with at least one associated event,
*   **When** I navigate to `/{locale}/{platformSlug}/{accountId}` (e.g. `/en/ig/17841400000000000`), where `platformSlug` is a short, stable slug derived from `SocialMediaAccountProfile.platform` and `accountId` is `SocialMediaAccountProfile.accountId` (Story 3.1a's platform-native identifier — not the internal database `id`),
*   **Then** I see that account's events rendered with the same card view, calendar view, search, and filter behavior as the main discovery page (Stories 1.3, 1.3b, 1.3c, 1.5, 1.5a, 2.6) — reusing those components rather than re-implementing them.
*   **And** the page first resolves `platformSlug`+`accountId` to the account profile via Story 3.1a's `socialMediaAccountProfileByAccountId(platform, accountId)` query, then fetches events via the events GraphQL API (Story 1.3a) using the Unified Query DSL's existing `socialMediaAccountProfileId equals <profile.id>` condition (AD-1) — the profile's internal `id`, not its public `accountId`, is what the DSL condition takes; no new query mechanism is introduced for events themselves.
*   **And** this page requires no authentication and no subscription to the account — both the profile lookup and the events query are publicly accessible given a valid `platformSlug`/`accountId`.
*   **And** if `platformSlug` matches no known platform, or `socialMediaAccountProfileByAccountId` finds no matching profile, a not-found state is shown rather than an error.
*   **And** the page sets its title/meta description via `generateMetadata`, per the Dynamic Page Title invariant (project-context.md), using the account's `displayName`.
*   **And** the platform-to-slug mapping (e.g. Instagram -> `ig`) is defined once in a shared location alongside the platform-specific scraper adapters (PRD §3.7) and reused for routing — not hardcoded per-component.

**Note:** This story exists because of new user-driven scope (`bmad-correct-course`, 2026-08-02) — the PRD previously only described a logged-in user's personalized feed across their subscriptions (§3.7 "Display Subscribed Events"), not a public per-account page. Architecturally unblocked: AD-1 already names "subscribed account page" as a bound use case and already defines the `socialMediaAccountProfileId` DSL field this story's events query needs; the new `socialMediaAccountProfileByAccountId` query (Story 3.1a amendment) is the only new read path, needed because the DSL field takes the profile's internal `id`, not the public-facing `accountId` this story's URL exposes. Cross-referenced by an amendment to Story 1.6a, which links the event detail view's account attribution to this page. New FR68 covers this capability. Positioned at the end of Epic 3 rather than near Story 3.1a — it has no dependency on the scraping/quota pipeline stories (3.4-3.10) and only needs Story 3.1a's table/query plus already-built Epic 1 components.

**Depends on:** Story 3.1a, Story 1.3a, Story 1.3b, Story 1.3c, Story 1.5a, Story 2.6, Story 3.3c.

### Story 3.12: Consolidate Account Settings into a tabbed shell

**As a** subscriber,
**I want** API Keys, Subscribed Accounts, Posts, and Notifications consolidated into one tabbed "Account Settings" page (`/settings/account`), with the queue-status page's API-key-health banner and pending-extraction counts absorbed into the relevant tabs,
**So that** I manage my account in one place instead of navigating between five separate settings pages.

**Acceptance Criteria:**

*   **Given** the existing `TabbedShell` primitive (`packages/ui/src/core/tabbed-shell/`, Story 0.29 — free navigation, no step-gating),
*   **When** `/settings/account` is built, **then** it renders four tabs — **API Keys**, **Subscribed Accounts**, **Posts**, **Notifications** — each the existing, already-implemented content component (`ApiKeysContent`, `SubscriptionsContent`, `PostsSelectContent`, `NotificationsContent`) remounted as a tab panel, active tab tracked via a `?tab=` URL param (`nuqs`).
*   **And** the four former standalone routes (`/settings/api-keys`, `/settings/subscriptions`, `/settings/notifications`, `/settings/queue-status`) are removed; `/posts/select` stays a separate, un-removed route in parallel with the new Posts tab.
*   **And** `queue-status-content.tsx`'s two pieces are absorbed rather than lost: the API-key-health banner moves into the API Keys tab, the per-subscription pending-extraction count moves into the Subscribed Accounts tab — Story 3.9a is fully dissolved.
*   **And** `TabbedShell` gains one new optional per-tab `keepMounted?: boolean` prop (backward-compatible, default preserves today's unmount-on-switch behavior) to fix two real state-loss hazards: Notifications' FCM-token-registration effect re-firing on every tab-switch-back, and Posts' internal per-account-tab selection resetting on outer-tab switch. Both tabs set `keepMounted: true`; API Keys/Subscribed Accounts stay on the default lazy behavior.
*   **And** the User Menu's registry is updated to point its consolidated Account Settings entry at `/settings/account`, removing the four former separate entries plus Queue Status.

**Note:** Added 2026-08-24 via `bmad-correct-course` (`sprint-change-proposal-2026-08-24-ux-rework-batch.md` Section 4.2, items #4/#5 settings-IA restructuring), full ACs backfilled 2026-08-25 via `bmad-create-story` (this section did not exist yet despite `sprint-status.yaml` carrying a `3-12` entry since 2026-08-24 — a tracking gap in the same family as Stories 3.3d/3.4m/0.29's). A real, non-mechanical tab-switch state-loss tradeoff (not anticipated by the original proposal) was found during this story's creation and resolved directly with the user via `AskUserQuestion` — see the implementation-artifact story file's Dev Notes for the full analysis and the `keepMounted` design. `EXPERIENCE.md`'s two-shell IA rewrite, itself claimed complete by the 2026-08-24 proposal's own approved log but never actually applied, was corrected immediately before this story's creation in the same session (Component Patterns § Account Settings & Moderator Tools Shells is this story's authoritative UX source).

**Depends on:** Story 0.29, Story 3.1b, Story 3.2, Story 3.9a, Story 5.1, Story 2.9, Story 2.8.

### Story 3.13: Normalize Apify vendor coauthor/publisher roles during ingestion

**As a** system,
**I want** the ingestion pipeline to classify each Apify-sourced post's payload identities into the scraping-source, canonical-publisher, and coauthor axes using each vendor's explicit role-bearing fields — never producer-array order or position,
**So that** a repost/native-collab post's actual publisher and coauthors are captured instead of being silently collapsed into the scraping-source account (FIND-022, CAP-1).

**Acceptance Criteria:**

*   **Given** a real `apify/instagram-post-scraper` payload with `ownerId`/`ownerUsername`/`ownerFullName` and a populated `coauthorProducers[]` array (verified evidence: `vendor-role-mapping.md`, runs `run-04`/`run-06`),
*   **When** `mapApifyItemToScrapedPost` (`apps/backend/src/lib/scraper/instagram-adapter.ts`) processes it,
*   **Then** the result carries a role-tagged canonical-publisher identity (from `ownerId`/`ownerUsername`/`ownerFullName`) distinct from each coauthor identity (from `coauthorProducers[]`) and from the triggering subscription/scraping-source account.
*   **And** `taggedUsers[]` is never read as a coauthor source — confirmed a materially different (mentioned/tagged, not co-produced) relationship, per `vendor-role-mapping.md`.
*   **And** a `coauthorProducers[]` entry missing a stable `id` is captured via the existing `persistUnprocessedPayload` mechanism (Story 3.4h) rather than silently dropped or defaulted.
*   **And** Bright Data payloads are explicitly **not** touched by this story — `coauthor_producers`'s exact field shape is unverified (its cited fixture no longer exists on disk, per `vendor-role-mapping.md`); Bright Data-side role normalization is out of scope here and blocked on a fresh real-payload capture (see this story's Note).

**Note:** Added 2026-09-18 via `bmad-correct-course` from FIND-022's spec (`_bmad-output/specs/spec-post-coauthor-attribution/`), CAP-1. Scoped to Apify only, matching the spec's own non-goal ("Verifying or re-deriving Bright Data's exact `coauthor_producers` field shape... Bright Data-side adapter work waits on a fresh real payload capture"). A follow-up Bright Data story should be raised once that capture exists — do not retrofit this story's Apify-derived role logic onto Bright Data's unverified shape by analogy.

**Depends on:** Story 3.3c, Story 3.4d, Story 3.4h.

### Story 3.14: Deduplicated, provenance-tracked subscribable profiles

**As a** system,
**I want** every publisher/coauthor identity with a stable platform account ID to get or reuse exactly one `SocialMediaAccountProfile` row (unique on `platform` + `accountId`), created unsubscribed by default and carrying `firstSeen`/`lastSeen`/`discoverySource` (PRD §4.5), while an identity with no stable accountId is retained only as an internal, non-public, non-subscribable, non-searchable provisional record,
**So that** re-scraping the same coauthor across many posts never creates duplicate profiles, and a malformed/ambiguous identity is observable rather than silently discarded (FIND-022, CAP-2).

**Acceptance Criteria:**

*   **Given** Story 3.13's normalized publisher/coauthor identities for a post,
*   **When** an identity with a stable `accountId` is processed,
*   **Then** it gets-or-creates exactly one `social_media_account_profiles` row (Story 3.1a's lookup-or-create logic, extended) with `lastSeen` advanced to now and `firstSeen` left unchanged if the row already existed, or both set to now if newly created.
*   **And** a newly created profile from this path defaults `isVerifiedForDiscovery: false` (PRD §4.5, wired into Story 3.17) and is unsubscribed by default — no `subscriptions` row is created for anyone.
*   **And** `displayName` is populated via the existing `AccountProfileLookupResult` fallback chain (`item.fullName || item.displayName || item.name || item.username`, `instagram-adapter.ts`'s `lookupAccountProfile`) when Apify's `coauthorProducers` supplies no full name — never a null insert (PRD §4.5's `displayName` is `NOT NULL`).
*   **And** an identity with no stable `accountId` (caption-only mention, or a malformed entry missing `id` per Story 3.13) never creates a public `social_media_account_profiles` row; it is retained only in the existing `persistUnprocessedPayload`/provisional-record path, backfillable into a real profile once a platform ID is later known.
*   **And** `discoverySource` (`{ vendor, runId }`) is recorded on first creation and never overwritten by a later re-observation.

**Note:** Added 2026-09-18 via `bmad-correct-course` from FIND-022's spec, CAP-2 (including the Pass-2 self-validate amendment folding in discovery provenance and observable-malformed-payload handling).

**Depends on:** Story 3.13, Story 3.1a, Story 3.4h.

### Story 3.15: Post-account association table + lossless migration

**As a** system,
**I want** a new `post_account_associations` table recording one row per (post, account) pair with an explicit role (`PUBLISHER`, `COAUTHOR`, `SCRAPING_SOURCE`, `PUBLISHER_UNKNOWN`) and provenance (PRD §4.7a), while `posts.accountId` stays unchanged for backward compatibility,
**So that** a post's full set of verified identities is queryable for filtering (Story 3.18), moderation, and analytics — not collapsed into one column — without rewriting or reinterpreting any existing post's historical ownership (FIND-022, CAP-3).

**Acceptance Criteria:**

*   **Given** the `posts` table (Story 3.3a) and Story 3.14's deduplicated profiles,
*   **When** the migration runs over existing production posts,
*   **Then** it adds exactly one `SCRAPING_SOURCE`- or `PUBLISHER_UNKNOWN`-role association per existing row, derived only from `posts.accountId` — with zero data loss and no ownership rewritten or guessed from unavailable vendor evidence.
*   **And** a newly ingested post (post-migration) gets exactly one `PUBLISHER` association plus N `COAUTHOR` associations matching Story 3.13/3.14's normalized identities, all independently queryable by role.
*   **And** `posts.accountId` continues to be populated for new posts, but only from the verified canonical publisher after role normalization — never from producer-array order (unchanged behavior, now made explicit).
*   **And** writing associations for a re-ingested post (matching `persistScrapedPost`'s existing dedupe-by-`postUrl` behavior) is idempotent — re-processing never appends duplicate role rows for the same (post, account, role).
*   **And** association rows remain queryable independent of Story 3.18's filtering path, supporting moderation/analytics use.

**Architecture note:** The table's exact uniqueness-constraint DDL (`post_id + account_id + role` vs. `post_id + account_id`) was deliberately left open by the spec, pending a `bmad-architecture` pass for this slice before `bmad-create-story` elaborates this story — see this Sprint Change Proposal's Section 5 (Implementation Handoff). Resolved below (Dev Notes).

**Dev Notes:** Resolved via `bmad-architecture` (2026-09-18, Architecture Spine AD-25). Uniqueness is `UNIQUE(post_id, account_id, role)`, not `(post_id, account_id)` — the "`SCRAPING_SOURCE` may equal the publisher" cardinality rule above requires the same account to legitimately hold two rows on one post (`PUBLISHER` + `SCRAPING_SOURCE`); a `(post_id, account_id)` constraint would make that structurally impossible, and `(post_id, account_id, role)` is also exactly what this story's own AC above already names ("duplicate role rows for the same (post, account, role)"). That base constraint alone doesn't enforce "exactly one `PUBLISHER`-or-`PUBLISHER_UNKNOWN`" and "exactly one `SCRAPING_SOURCE`" per post — it's silent on two *different* accounts both claiming the same role — so two partial unique indexes do that work: `UNIQUE(post_id) WHERE role IN ('PUBLISHER','PUBLISHER_UNKNOWN')` and `UNIQUE(post_id) WHERE role = 'SCRAPING_SOURCE'`, the same shape as the existing `schedules.oneMainPerEventIdx` ("exactly one main schedule per event") precedent — including its known gotcha: drizzle-kit 0.21.4 drops the `WHERE` predicate from generated migration SQL, so the migration's actual partial-unique DDL must be hand-added, not trusted to `drizzle-kit generate`. Provenance is `scraperActorRunId: uuid references scraper_actor_runs.id` (nullable) — the same column/FK/graceful-`23503`-fallback pattern `posts.scraperActorRunId`/`persistScrapedPost` already use, not a denormalized `discoverySource` jsonb copy — so `vendor`/`runId` stay single-sourced (one join to `scraper_actor_runs`, itself unique on `vendor, runId`) rather than drifting from the FK-based representation `posts` already has. Story 3.18/CAP-6's feed-filter join is served by a composite `INDEX(account_id, post_id)` (leading column `account_id`, matching the filter's `WHERE account_id = ANY(...)` predicate) — satisfying `Query.events`'s per-row-cost discipline (Architecture Spine AD-17); no separate `post_id`-only index is needed since the base unique constraint's own index already leads on `post_id`, serving moderation/analytics "all associations for a post" lookups. `postId` FK is `onDelete: 'cascade'` (matches `schedules`/`favorites`/`calendarAdditions`); `accountId` FK carries no cascade override (matches `posts.accountId`/`subscriptions.accountId` — `socialMediaAccountProfiles` rows are never deleted). The table is exempt from AD-8's soft-delete convention, same grounds as `posts` itself and the append-only-log tables (`scraperBatchRuns`/`scraperProviderHealth`) — rows are only ever inserted, idempotently, never updated or deleted.
Full resolved shape — columns: `id` (uuid, PK, `defaultRandom`), `postId` (uuid, FK → `posts.id`, `onDelete: 'cascade'`, not null), `accountId` (uuid, FK → `socialMediaAccountProfiles.id`, not null), `role` (new `postAccountRoleEnum`: `PUBLISHER` | `COAUTHOR` | `SCRAPING_SOURCE` | `PUBLISHER_UNKNOWN`, not null), `scraperActorRunId` (uuid, FK → `scraperActorRuns.id`, nullable), `createdAt`/`updatedAt` (standard `...timestamps`). Constraints/indexes: `UNIQUE(post_id, account_id, role)`; `UNIQUE(post_id) WHERE role IN ('PUBLISHER','PUBLISHER_UNKNOWN')`; `UNIQUE(post_id) WHERE role = 'SCRAPING_SOURCE'`; `INDEX(account_id, post_id)`. Note the two partial unique indexes are ceilings (at most one row per post in that slot), not floors — a `UNIQUE` index cannot force a row to exist. AC1's migration deliberately writes only one row per legacy post (either `SCRAPING_SOURCE` or `PUBLISHER_UNKNOWN`, singular — "exactly one... association per existing row"), so every migrated post has exactly one slot filled and the other genuinely empty; that is expected, not a constraint violation. Which single role value the migration backfill should use is a data-migration implementation choice for `bmad-create-story`/`bmad-dev-story` to make, not a DDL question — out of this architecture pass's scope.

**Note:** Added 2026-09-18 via `bmad-correct-course` from FIND-022's spec, CAP-3. DDL resolved 2026-09-18 via `bmad-architecture` (AD-25).

**Depends on:** Story 3.3a, Story 3.14.

**Amendment (2026-10-01, `bmad-correct-course`, `sprint-change-proposal-2026-10-01-multi-event-posts.md`):** This story was already unblocked on 2026-09-18 when AD-25 resolved the table's DDL; the 2026-10-01 `bmad-architecture` session (AD-30 Event↔Post many-to-many, **AD-31** post–account association semantics) adds no DDL, only: the closed role vocabulary (`pgEnum`), and the shared "organizer-authored" predicate that Story 3.15 extends with the association leg while **keeping the `posts.accountId` fallback for legacy posts** that have only `PUBLISHER_UNKNOWN`/`SCRAPING_SOURCE` rows (AD-31 Rule 3). Migration order with Story 3.6r is free (no FK between the tables); each ships its own self-contained migration.

### Story 3.16: Immediate coauthor/publisher subscribability

**As a** user,
**I want** to subscribe to a coauthor or publisher profile with a stable accountId directly from event/post detail (or a direct account-ID lookup), through the existing subscription contract,
**So that** I don't have to wait for someone to separately discover and scrape that account before I can subscribe to it (FIND-022, CAP-4).

**Acceptance Criteria:**

*   **Given** a coauthor profile created via Story 3.14, never itself directly scraped,
*   **When** a user subscribes to it via the existing `subscribeToAccount` mutation (Story 3.1a/3.1),
*   **Then** the subscription succeeds through the unmodified existing contract.
*   **And** that coauthor's own feed begins populating through the existing initial-scrape/classification flow (Stories 3.4/3.4a), triggered the same way a directly-added subscription triggers it today.
*   **And** this story stays cap-agnostic per the spec's constraint — it does not implement or hardcode `MAX_SUBSCRIBED_ACCOUNTS_FREE_USER` (IDEA-008's scope) but does surface IDEA-008's typed cap error, if returned, through the same error-handling path Story 3.2's subscribe action already uses — no new shared-component redesign needed when IDEA-008 ships.

**Note:** Added 2026-09-18 via `bmad-correct-course` from FIND-022's spec, CAP-4.

**Depends on:** Story 3.2, Story 3.14.

**Amendment (2026-10-03, `bmad-create-story`):** Two gaps/decisions surfaced during story creation, resolved with the user via `AskUserQuestion`:
1. **New AC4:** subscribing to a profile whose `isVerifiedForDiscovery` is currently `false` (every Story 3.14-discovered profile) flips it to `true`. Story 3.17's own AC text names "a subscribe (Story 3.16)... event" as the flip trigger but never assigns which story writes it; resolved that 3.16 writes it now rather than deferring entirely to 3.17.
2. **AC2 clarified:** the existing classify-then-maybe-trigger-scrape cascade (today gated on `if (!accountProfile)`, i.e. only a brand-new profile row) must also run for a *pre-existing*, never-classified profile (Story 3.14's discovery path) for AC2 to hold at all — this was always implied by AC2's "triggered the same way... today" wording, not a scope addition. Extending it to pre-existing rows meaningfully raises the odds of two concurrent subscribers double-classifying/double-scraping the same account; closed via a new TTL-reclaimable `classificationClaimedAt` claim column on `social_media_account_profiles`, mirroring Story 3.6z's `posts.queuedForExtractionAt` precedent (a `SELECT ... FOR UPDATE` row-lock was considered first but found to self-deadlock against `classifyAccountType`'s internal, non-transactional writes). See `3-16-immediate-coauthor-publisher-subscribability.md`'s Dev Notes for full detail.

### Story 3.17: Demand-gated discovery for scrape-discovered profiles

**As a** user,
**I want** broad account autocomplete/ranked-discovery surfaces to exclude a verified scrape-discovered profile until a subscribe or vote signals real demand for it,
**So that** discovery surfaces aren't polluted by every coauthor incidentally surfaced by scraping, while that profile stays immediately subscribable in its originating context (FIND-022, CAP-5).

**Acceptance Criteria:**

*   **Given** a freshly created coauthor profile (`isVerifiedForDiscovery: false`, Story 3.14),
*   **When** any broad account autocomplete/ranked-discovery surface queries candidate accounts,
*   **Then** the profile is excluded until at least one subscribe (Story 3.16) or vote event exists for it, at which point `isVerifiedForDiscovery` flips to `true` and it becomes eligible.
*   **And** this exclusion never blocks contextual subscription from the originating event/post detail surface (Story 3.16, Story 0.i6g) — the gate applies only to broad discovery, not direct/contextual access.
*   **And** a profile a user subscribed to directly (the pre-existing, non-discovery-sourced path) defaults `isVerifiedForDiscovery: true` and is unaffected by this gate.

**Note:** Added 2026-09-18 via `bmad-correct-course` from FIND-022's spec, CAP-5. Explicitly not a new moderation system (spec non-goal) — this is a visibility gate, not content review.

**Depends on:** Story 3.14, Story 3.16.

### Story 3.18: Union-of-associations account filtering

**As a** user,
**I want** account-based filtering (e.g. the subscribed-accounts feed filter, Story 3.7b) to match the union of a post's active `PUBLISHER`, `COAUTHOR`, and `SCRAPING_SOURCE` associations, not just the legacy `posts.accountId` column,
**So that** I see a coauthor's posts in my filtered feed even when I'm subscribed only to that coauthor and never to the scraping-source account (FIND-022, CAP-6).

**Acceptance Criteria:**

*   **Given** a user subscribed only to a coauthor account (Story 3.16), never to the post's scraping-source account,
*   **When** that user applies an account filter to their feed (Story 3.7b's existing filter),
*   **Then** the coauthor's co-authored posts appear in the filtered results, matched via the post's `COAUTHOR` association (Story 3.15) rather than `posts.accountId`.
*   **And** existing subscribed-feed behavior for `PUBLISHER`/`SCRAPING_SOURCE`-only posts (today's only case) is unchanged — this is a strict addition, not a behavior change for posts without coauthors.
*   **And** `Query.events`/`getEvents`'s existing per-row-cost discipline (Architecture Spine AD-17, `project-context.md`) is preserved — the association join must not introduce a new unconditional per-row secondary query; batch/join per the `buildOptimizedDrizzleSelect` pattern.

**Note:** Added 2026-09-18 via `bmad-correct-course` from FIND-022's spec, CAP-6.

**Depends on:** Story 3.15, Story 3.7b.

**Amendment (2026-10-01, `bmad-correct-course`, `sprint-change-proposal-2026-10-01-multi-event-posts.md`):** Account filtering and `isFromSubscribedAccount` extend to the **event level**: an event matches when **any** post linked through `event_posts` has a matching association (an `EXISTS`, applied only when an account filter is present; EXPLAIN-gated per AD-30/AD-17). Story 3.6v ships the shared helper (AD-31 Rule 4) with its `posts.accountId` leg; this story switches it to the `post_account_associations` leg (any of the four roles) and owns that switch. **Depends on** Story 3.6r, Story 3.6v.

### Story 3.19: Sanitized subscription-toggle analytics

**As a** system,
**I want** Story 0.i6g's subscribe/unsubscribe toggle to emit PostHog `subscription_toggle_succeeded`/`subscription_toggle_failed` events carrying only `action`, `platform`, `source`, and (on failure) a sanitized backend `errorCode`,
**So that** toggle usage is measurable without ever capturing raw handles, account IDs, captions, or post content (FIND-022, CAP-8).

**Acceptance Criteria:**

*   **Given** a user activates Story 0.i6g's subscribe/unsubscribe toggle,
*   **When** the mutation resolves,
*   **Then** exactly one `subscription_toggle_succeeded` (on success) or `subscription_toggle_failed` (on failure, with a sanitized `errorCode`) PostHog event is emitted.
*   **And** a schema/allowlist test asserts the captured payload for either event name contains only the four allowed fields (`action`, `platform`, `source`, `errorCode`) — no raw handle, account ID, caption, or post content field is present, even accidentally via a spread.

**Note:** Added 2026-09-18 via `bmad-correct-course` from FIND-022's spec, CAP-8.

**Depends on:** Story 0.i6g.

### Story 3.20: Blur faces before images are sent to the AI, behind `BLUR_FACES_BEFORE_AI`

**As a** bystander who appears in a post's photo,
**I want** my face blurred before the image leaves FestDaily for the AI vendor,
**So that** an identifiable face is not exposed to a vendor that may use free-tier content for product improvement (the extraction keys include subscribers' own keys whose billing tier is not verified).

**Acceptance Criteria:**

*   **Given** a new backend setting `BLUR_FACES_BEFORE_AI` (boolean, **on by default**; only an explicit `false` or `0` turns it off; parsed in `apps/backend/src/env.ts` beside `faceBlurMinRemainingTimeMs`; set explicitly per stage in `aiProcessorLambda`'s environment in `festgrid-backend-stack.ts`, with an infra test asserting it), **when** the setting is on and the post's owner has not opted in, **then** every image sent to Gemini — the cover and each carousel slide, up to `MAX_CAROUSEL_IMAGES` — is passed through Story 3.6n's WASM detect-and-blur at original resolution first, **one image at a time**, and the *blurred* bytes replace the original bytes in the request's inline image parts.
*   **And** the **owner opt-in exception** applies: the owner is the account with role `PUBLISHER` on the post (`posts.accountId`, AD-31), never a co-author; if that account has `isImageStorageOptedIn = true` (**any** `imageStorageOptInSource`, moderator-set or owner-set) the original image is sent unchanged and no pre-AI blur runs. A post whose publisher is unverified (`PUBLISHER_UNKNOWN`) counts as not opted in. How the role is read (the post's `post_account_associations` row) is decided in the story.
*   **And** the stage **fails closed**: if detection or blur fails, times out, or the remaining-time budget (`FACE_BLUR_MIN_REMAINING_TIME_MS`) is too low before an image, that image is **not sent** — a failed carousel slide is dropped, a failed cover makes the request caption-text-only (the existing text-only path in `build-gemini-request.ts`) — and the original is never the fallback. Each failure is logged with the post id and image index.
*   **And**, with the setting off or an opted-in owner, the Gemini request is **byte-for-byte what it is today** (regression test), and `imageBytes` returned for Story 3.6e's re-host stays the original.
*   **And** the request builder also returns the blurred cover bytes and the cover's face count so Story 3.21 can reuse them (no second detection).
*   **And** peak memory and total time are re-measured with a **six-image** post (the cover plus five slides: `MAX_CAROUSEL_IMAGES` caps only `additionalImageUrls`, so the worst case is six images) against Story 0.46's 2 GB Lambda and the 300 s limit, and recorded in Dev Notes.
*   **And** an **extraction parity check** runs six real posts through extraction twice, once with the original image and once blurred, and records any difference in event count, grouping, names and dates: the four CC-024 reference posts plus `https://www.instagram.com/suzurunberiman/p/Dd6SHRZzxI8/` and `https://www.instagram.com/merapiperformance/p/DdVwNyFATse/`. The two new posts have no recorded expected result, so their baseline is the extraction of the **original** image, which the user reviews and confirms as correct. The signed image links expire, so each run **re-scrapes the posts fresh** (`poc-ingestion-preview.ts --url <post-url> --force`). **No post image is committed** (they show real people's faces): only extraction outputs and the compared differences are recorded, in a new `cc-028-blur-parity-posts/` folder beside `cc-024-reference-posts/`, following the opt-in live-test pattern of `build-gemini-request.live-cc024-regression.test.ts`. A **material difference stops the dev** and is raised to the user (accept it, or revisit eyes-only redaction, IDEA-058); it is never a silent pass.
*   **And** unit and integration tests cover: setting parsing (default, `true`, `false`, `0`), per-slide blur and the carousel cap, the opted-in-owner skip, a co-author's opt-in being ignored, an unverified publisher being blurred, fail-closed for a slide, for the cover and for the time budget, and that detection never runs on two images at once.

**Note:** Added 2026-10-04 via `bmad-correct-course` (CC-028, `sprint-change-proposal-2026-10-04-blur-faces-before-ai.md`), Architecture Spine AD-28 Rule 10. Gemini's `hasFaceImage` now describes an already-blurred image in this mode; it is still requested and logged but is no longer a gate (AD-28 Rule 1 amendment). Whole-face blur was chosen over eyes-only (IDEA-058) for privacy strength; the parity check measures the extraction cost before that is revisited.

**Depends on:** Story 3.6n, Story 3.6m, Story 3.6l, Story 3.6s, Story 3.15, Story 0.46.

**Amendment (2026-10-04, `bmad-epic-readiness-check`, `batch-cc-028-blur-before-ai-readiness.md`):** Six corrections found by checking the ACs against source. The first two are decisions the story must honor; the rest are mechanical. The image count (six, not five) is already folded into the AC above.
*   **The blur is an opt-in builder option, not builder-wide behavior.** `buildGeminiExtractionRequest(message)` has four callers: `process-ai-job.ts` (the AI Lambda, 2 GB, 300 s, face-detection runtime from Stories 0.46/3.6n) and, outside it, `resolvers.ts` twice (Story 4.2a's `extractEventDataFromUrl`, inside the **API Lambda**: 128 MB, 30 s, no WASM or model bundling) plus `scripts/poc-ingestion-preview.ts`. Put the blur behind a second argument (`options?: { blurFacesBeforeAi?: { isOwnerOptedIn: boolean; getRemainingTimeInMillis?: () => number } }`) that only `processAiJob` passes. Called without it the builder is exactly today's, which also makes "byte-for-byte when off" structural. Wiring the API Lambda would need a runtime it does not have; that residual is **FIND-068** (manual extraction still sends the cover unblurred), a decision reserved for the user at create-story: accept and document, give the API Lambda the runtime, or route manual extraction through the AI Lambda. The story's AC is satisfied for the queue pipeline only unless that decision says otherwise.
*   **Where the owner opt-in is read.** `process-ai-job.ts` already reads `isImageStorageOptedIn` from `posts.accountId` (via `message.accountId`) for the 3.6e rehost gate, but `posts.accountId` is only the PUBLISHER when the vendor owner resolved; otherwise it is the scraping account, which has no PUBLISHER row. So do **not** reuse that read. Add one fresh query in `processAiJob` (a small helper beside `is-organizer-authored-post.ts`, e.g. `resolvePostPublisherOptIn(postId)`): `post_account_associations` where `post_id = $1 AND role = 'PUBLISHER'`, inner-joined to `social_media_account_profiles.is_image_storage_opted_in`; the partial unique index `idx_post_account_associations_one_publisher_per_post` makes it at most one row. No row (legacy `PUBLISHER_UNKNOWN`, a failed association insert) or a query error means not opted in, so the post is blurred. Read it fresh, not from the SQS message, so a revoked opt-in is honored for a message already in flight and the message shape stays unchanged. The builder stays DB-free: it receives the boolean.
*   **Time budget.** `buildGeminiExtractionRequest` has no `Context` today; thread `getRemainingTimeInMillis` from `ProcessAiJobDeps` through the new option and check it before each image, against the existing `FACE_BLUR_MIN_REMAINING_TIME_MS` (default 60 s). The stage runs at the start of the invocation, so the floor trips only on a pathological invocation; the Gemini call keeps its own 120 s timeout. Story 0.46 measured ~1.1 s and ~903 MB peak for one worst-case 4000x3000 image on a dev machine; six sequential images, even at 3x on Lambda, are tens of seconds. The new measurement still has to confirm that the WASM heap does not grow across six detections.
*   **Env var and test defaults.** `env.ts` has no default-on boolean parser today (booleans are `=== 'true'`, default off); add one (`false`/`0`, case-insensitive and trimmed, turns it off). The IaC sets `BLUR_FACES_BEFORE_AI: process.env.BLUR_FACES_BEFORE_AI || 'true'` in `aiProcessorLambda`'s `environment` block **only** (not the API Lambda); no AI-processor tuning variable is set in IaC today, so this is the first. Infra test: mirror `festgrid-backend-stack.test.ts`'s `findLambdaByPrefix('AIProcessorLambda')` assertions. Because the default is on, every existing backend test that drives `processAiJob` with an `imageUrl` and fake image bytes (chiefly `process-ai-job.test.ts` and `process-ai-job.face-blur.test.ts`) would now run real detection and fail closed; the backend test setup must pin `BLUR_FACES_BEFORE_AI=false` for those suites, and this story's own tests opt in explicitly.
*   **Parity check, made measurable.** (1) LLM output varies run to run (post 4's "Vifation collapse"), so run **each arm several times** (default 3, `CC028_LIVE_RUNS`) and call a difference material only when the blurred arm yields a result the original arm never did. (2) Record each post's **face count per image**: a post where no face is detected is unchanged by the blur and proves nothing about degradation. (3) `poc-ingestion-preview.ts` calls the builder directly, so give it a flag for the blurred arm. (4) The scrape cache stays in the gitignored `scripts/.poc-cache/`; commit only extraction outputs and a difference table, **not** the scrape JSON (it carries signed links to the images). The two user-supplied posts need the user's confirmation of the original-image baseline before any comparison. `cc-024-reference-posts` post 3 (5 slides) is the natural six-image memory/time fixture.
*   **Stage placement.** Run the stage inside the builder where the images are already fetched, one at a time (fetch, detect-and-blur, then the next), keeping only the blurred bytes plus the cover's original for the 3.6e rehost. Detection returns the original bytes untouched when no face is found; when a face is found `sharp` re-encodes the image (JPEG at its default quality), which is part of what the parity check measures.

### Story 3.21: Reuse the pre-AI blur for the thumbnail and record what the AI saw

**As a** platform operator,
**I want** the face detection that runs before the AI call to also produce the stored thumbnail, and the audit log to record which image the AI saw,
**So that** detection runs once per image and extraction-quality evaluation knows whether the AI saw a blurred or an original image.

**Acceptance Criteria:**

*   **Given** `BLUR_FACES_BEFORE_AI` is on and Story 3.20 produced a blurred cover, **when** Story 3.6n's thumbnail stage runs, **then** it resizes that already-blurred cover into the `thumb-{hash8}.jpg` upload and writes `posts.durableThumbnailUrl`, **without** running detection again. With the setting off, or for an opted-in owner, the stage behaves exactly as Story 3.6n built it (detection after extraction, gated by `hasFaceImage`).
*   **And** with the setting on, Story 3.6o's relevance gate skips only the resize, upload and storage (detection already ran); `faceDetectionSkippedReason` is not used for that case because the face count is known.
*   **And** a migration adds `extraction_audit_logs.ai_image_input` (`'blurred' | 'original_owner_opted_in' | 'original_mode_off' | 'text_only_fail_closed' | 'no_image_sent'`; existing rows set to `'original_mode_off'`, which is what the AI saw before this change) and `writeExtractionAuditLog` records it for every attempt; with the setting on, `actualFaceDetectionCount` is written at insert instead of being backfilled. No resolver ever reads this table (AD-29 Rule 5).
*   **And** tests cover: thumbnail reuse (one detection for AI input and thumbnail), the unchanged mode-off path, the relevance gate with the setting on, and each `ai_image_input` value.

**Note:** Added 2026-10-04 via `bmad-correct-course` (CC-028), Architecture Spine AD-28 Rule 10 and AD-29 Rule 7. It reworks how the built Stories 3.6n and 3.6o cooperate when the setting is on.

**Depends on:** Story 3.20, Story 3.6n, Story 3.6o, Story 3.6p.

**Amendment (2026-10-04, `bmad-epic-readiness-check`, `batch-cc-028-blur-before-ai-readiness.md`):** Five corrections (the fifth enum value is already folded into the AC above, and into AD-29 Rule 7).
*   **A fifth value, `'no_image_sent'`.** The four values cannot describe a request that carried no image: a post with none, or the existing text-only fallback when the cover fetch fails. Labelling those `'original_mode_off'` or `'text_only_fail_closed'` would be wrong. Precedence: no image part in the request means `'no_image_sent'`, except a drop caused by the fail-closed rule, which is `'text_only_fail_closed'`.
*   **Write path.** `writeExtractionAuditLog` (Story 3.6p) has three call sites in `process-ai-job.ts` (`isEvent: false`, zero events, success), all after the Gemini call, and no row at all on a parse or AJV failure. Add `aiImageInput` to `WriteExtractionAuditLogParams` as a required field and pass it at all three; it comes from the request builder's result. With the setting on, the two non-success sites can also record `actualFaceDetectionCount` at insert (detection already ran for a post that turned out not to be an event), where today those rows never get one. An opted-in owner keeps the old pipeline, so their face count is still the post-extraction backfill.
*   **Count semantics.** With the setting on, `actualFaceDetectionCount` is the **sum across every image sent** (cover and slides). The model's `faceImageCount` covers all slides, while Story 3.6n's backfill counts the cover only; the sum is the only comparable ground truth. State it in the code comment and test it.
*   **Cover failure means no thumbnail, no retry.** If the pre-AI blur of the cover failed, there are no blurred cover bytes, so `durableThumbnailUrl` stays null. The thumbnail stage must **not** re-run detection on the original as a fallback: the same failure would repeat, and a timeout fallback would burn the budget again.
*   **Migration shape.** `ai_image_input` is a new pgEnum (matching `extractionAuditFaceDetectionSkippedReasonEnum`), added with `NOT NULL DEFAULT 'original_mode_off'` so existing rows are filled by the default (metadata-only on PG 11+); inspect the generated migration SQL (drizzle-kit 0.21 is known to drop partial-index predicates; confirm it emits the enum and the default). Local DB per `DATABASE_URL` in `.env`.

### Story 3.22: Backfill legacy event slugs and post identity

**As a** subscriber,
**I want** an event that was ingested before its post's platform identity was correctly captured to get the same readable, platform-prefixed URL as events ingested today,
**So that** I'm not left with an unreadable legacy hex link just because of when the event happened to be scraped — and so that link, if I already bookmarked/shared it, keeps working.

**Acceptance Criteria:**

*   **Given** a `posts` row with null `platformPostId`/`platformPostType` whose `postUrl`/`originalPostUrl` is actually parseable, **when** a one-shot backfill script's identity-healing pass runs with `--apply`, **then** that post's identity columns are derived and persisted — the same derivation `processIngestionJob`'s 2026-10-05 lazy-heal fix already performs inline for a post touched by a *new* extraction job, reaching here every post that will never get one.
*   **And** an event with a legacy hex slug whose primary post now has resolvable identity is re-keyed: its new platform-prefixed slug (via the now-exported `buildPlatformPrefixedSlug()`, Story 3.7g) is written, its old slug becomes a permanent `event_slug_aliases` entry, reusing Story 3.6v's existing re-slug+alias-write logic (extracted into one shared helper, never duplicated) and its existing, unmodified `eventBySlug` alias-fallback/route-redirect mechanism — zero resolver or route changes.
*   **And** an event whose post still has no resolvable identity is left with its hex slug unchanged, forever (AD-16 Rules 4/5/12); an event with no primary post is never touched.
*   **And** the script is idempotent, safe on a live table (small per-row/batch transactions, never one giant transaction), ships a read-only `sizing` dry-run mode plus a `backfill [--apply]` mode (dry-run by default), and is dispatched manually via a dedicated `workflow_dispatch`-only GitHub Actions workflow — matching this codebase's own established backfill-script convention (`backfill-post-media-keys.ts`). No scheduled/cron trickle mechanism.
*   **And** no DDL change — every column/table already exists; a `drizzle-kit generate` no-op proves this before any other work.

**Note:** Promotes backlog row `FIND-071` (deferred from the 2026-10-05 `bmad-quick-dev` session that fixed the forward-path bug in `process-ingestion-job.ts`; see `deferred-work.md`). Drafted via `bmad-create-story`, 2026-10-05 — Gate 1 and Gate 3 run fresh via subagent (no blocking gap; two implementation requirements folded directly into the story's tasks: extract the shared re-slug+alias-write helper rather than duplicate it, and re-read-inside-transaction concurrency handling for the rare race against a live promotion), Gate 2 reasoned directly (no UI surface, no gap — the only user-visible effect is served entirely by Story 3.6v's already-shipped, unmodified redirect mechanism). The healing-mechanism design (a one-shot backfill script vs. a lazy/trickled cron-based re-key) was resolved via `AskUserQuestion`: the user chose the one-shot script, following Gate 1's own recommendation (zero new infrastructure, a clear completion signal, matches this codebase's established precedent). Full ACs, Dev Notes, and gate findings in `_bmad-output/implementation-artifacts/3-22-backfill-legacy-event-slugs-and-post-identity.md`.

**Depends on:** Story 3.7g, Story 3.6v, Story 3.7f (all status `review` — building against `review`-status prerequisites is this codebase's standing rule, no wait required).

### Epic 4: Data Quality and Moderation

Users can contribute to data quality by correcting event details and reporting issues.
**FRs covered:** FR38, FR39, FR40, FR41, FR42, FR43, FR44, FR45, FR46, FR47, FR48, FR49, FR50, FR67

### Story 4.1a: Build the corrections backend GraphQL API layer

**As a** developer,
**I want** a `corrections` table plus a `submitCorrection` mutation,
**So that** Stories 4.1 and 4.2 write event corrections through a real backend path instead of ad hoc storage.

**Acceptance Criteria:**

*   **Given** Story 0.17's auth context and Story 1.1's `events`/`schedules` tables exist,
*   **When** the migration script runs,
*   **Then** a `corrections` table is created (`id`, `event_id` FK, `submitted_by_user_id` FK, `proposed_data` JSONB matching the `EventInfo`/`Schedule` shape, `source` enum [`manual`, `ai_assisted`], `status` enum [`pending`,`applied`,`rejected`], `created_at`, `resolved_at` nullable).
*   **And** a `submitCorrection(eventId, proposedData, source)` mutation is exposed, scoped to `context.user` via `requireAuth` (Story 0.17).
*   **And** the mutation runs the data inconsistency checks server-side via AJV (Story 0.11) as the authoritative gate — any client-side Zod validation (Story 0.11) is a UX convenience only, never the sole check.
*   **And** corrections that pass validation are applied directly to `events`/`schedules` (`status='applied'`); corrections that fail validation are rejected (`status='rejected'`) and returned to the caller with the validation errors.
*   **And** no package outside `apps/backend` writes to `corrections` or `events` directly.

**Note:** This story exists because of Gate 1 (`story-split-gate.md`), surfaced by the Epic 4 readiness sweep (`bmad-epic-readiness-check`) — Stories 4.1 and 4.2 both submit event corrections but no table or backend mutation exists for them anywhere in `epics.md`. Classified as a shared data-ownership gap (consumed by both 4.1 and 4.2), positioned immediately before Story 4.1, the first consumer.

**Correction (2026-08-11, amended via `bmad-create-story` while drafting Story 4.1):** `Correction.validationErrors` is changed from a flat `[String!]` to a structured `[ValidationError!]` (`{ field: String!, message: String! }`), and the resolver's AC3-AC5 error collection is extended to attach a `field` key to every AJV/consistency/ownership error (AJV errors derive it from `error.instancePath`; `validateCorrectionConsistency`'s errors already carry a `field`; the schedule-ownership check attaches `schedules[<index>].id`). Reason: UX scenario 06.5 requires an inline error rendered next to the specific invalid field, which an unstructured string array cannot support without fragile substring-matching on message text. Confirmed via `AskUserQuestion` during Story 4.1's creation — Story 4.1a had not yet been implemented (`ready-for-dev`), so this is a shape correction, not a breaking change to shipped code. See Story 4.1a's Dev Notes for the full amendment detail.

**Depends on:** Story 0.8, Story 0.11, Story 0.17, Story 1.1.

### Story 4.1b: Build the reusable event correction form component

**As a** developer,
**I want** a presentation-only, reusable `CorrectionForm` component in `packages/ui`,
**So that** Stories 4.1 (manual entry) and 4.2 (AI-assisted pre-fill) both render and submit corrections through the same typed-input form instead of duplicating it.

**Acceptance Criteria:**

*   **Given** Story 4.1a's `ProposedEventCorrection`/`ProposedScheduleCorrection` shapes (event-level fields plus a `schedules` array, though this component edits only one schedule at a time — see the MVP scope note below),
*   **When** the component is rendered with an `initialValues` prop,
*   **Then** it displays typed inputs mirroring `EventInfo`'s correctable fields (`eventName`, `types`, `categories`, `location`, `organizerName`, `contactInfo`, `description`) pre-filled from `initialValues`, reusing the existing `MultiSelect` component (Story 1.5a) for `types`/`categories`.
*   **And** it displays typed inputs for exactly one editable `Schedule` (`eventStartDate`, `eventEndDate`, `eventStartTime`, `eventEndTime`, `title`, `performers`, `location`, `ticketPrice`), pre-filled from `initialValues.schedules`' `isMainSchedule: true` entry — full multi-schedule add/remove editing is explicitly out of scope for this story (no UX artifact depicts it; see Story 4.1's own MVP-scope note).
*   **And** it accepts a `validationErrors?: { field: string; message: string }[]` prop (Story 4.1a's amended shape) and renders each error inline next to its matching field, per UX scenario 06.5 — not a generic banner.
*   **And** it exposes an `onSubmit(data: ProposedEventCorrection)` callback (no GraphQL/network code inside the component — the caller owns the mutation, matching `EventDetailView`'s own presentation-only precedent) and an `onCancel` callback, plus an `isSubmitting` prop that disables the form's inputs/submit button (the caller owns any `BlockingLoader`, matching `SetDefaultLocationDialog`'s precedent of the loader living in the page-level wrapper, not the presentational form).
*   **And** it exposes an extension point (`headerActions?: React.ReactNode`, rendered above the form fields) that Story 4.2 will use to inject its "AI-Assisted Correction" URL-extraction trigger (per UX scenario 06.6) without forking this component — Story 4.1b itself implements no AI-assisted logic, only the slot.
*   **And** all microcopy (field labels, button labels, error fallback text) is supplied via a `labels` prop object (no embedded strings), matching `EventDetailViewLabels`/`LocationPickerField`'s i18n-decoupling precedent — the consuming `apps/web` code resolves `labels` via `next-intl`.

**Note:** This story exists because of Gate 2 (`story-split-gate.md`), surfaced while drafting Story 4.1 — the correction form is confirmed-reused by two stories (Story 4.1's manual entry, Story 4.2's AI-assisted pre-fill extending the same form instance per UX scenario 06.6), with non-trivial states (pre-fill, per-field validation-error display, submit/loading, an extension slot for 4.2). Classified as a single-story-shape reusable-component split per `story-split-gate.md`'s numbering rule (needed by exactly Story 4.1/4.2, both within Epic 4), positioned as a lettered suffix immediately after Story 4.1a (which it depends on for the `ProposedEventCorrection` shape) and before Story 4.1, its first consumer. Confirmed via `AskUserQuestion` during Story 4.1's creation.

**Depends on:** Story 4.1a, Story 1.5a.

### Story 4.1: Manually correct event data

**As a** user,
**I want** to be able to manually correct the details of an event,
**So that** I can fix any inaccuracies in the event information.

**Acceptance Criteria:**

*   **Given** I am viewing the details of an event,
*   **When** I click the "Correct Data" action,
*   **Then** a form (Story 4.1b's `CorrectionForm`) is displayed in a dialog with the current event data pre-filled — including `organizerName`/`contactInfo`, which requires extending the `Event` GraphQL type/`eventBySlug` query to expose these two already-existing `events` table columns (see Dev Notes "Data Type Compatibility").
*   **And** I can edit the fields and submit the corrections.
*   **And** the system performs data inconsistency checks before accepting the correction, displayed inline next to the specific invalid field (Story 4.1a's amended structured `validationErrors`).
*   **And** the correction is submitted via the backend `submitCorrection` mutation (Story 4.1a) — not a direct database write from `apps/web` — with `source: manual`.
*   **And** the "Correct Data" trigger is added to `EventDetailView`'s (Story 1.6a) header as an entry in a new "more actions" overflow menu, not a fourth bare icon button alongside Favorite/Add-to-Calendar — introduced now in anticipation of Story 4.3's "Report" action joining the same menu shortly after, per `story-split-gate.md`'s Gate 2 finding and the user's `AskUserQuestion` decision (see Dev Notes "Action Menu Decision").
*   **And**, when the event being corrected has more than one `Schedule`, the form edits only the schedule with `isMainSchedule: true` — matching PRD 3.9.1's singular "Schedule" framing and the only UX scenario (06.5) that depicts the form, which shows exactly one schedule. Editing/adding non-main schedules is out of scope for this story.

**Depends on:** Story 4.1a, Story 4.1b.

**Note (CC-261124-vjh, approved 2026-11-27; planned, not yet built):** Writes a stage and its stage source, then calls `computeDisplayFlags` and the composer (11.13, 11.7).

### Story 4.2a: Build the on-demand AI-assisted correction extraction API layer

**As a** developer,
**I want** a synchronous `extractEventDataFromUrl` mutation that reuses the existing scraper/AI Gateway pipeline instead of the async, queue-driven one,
**So that** Story 4.2 can pre-fill a correction form from a pasted post URL in direct response to the user's own click.

**Acceptance Criteria:**

1.  **Given** an authenticated user (`requireAuth`, Story 0.17) calls `extractEventDataFromUrl(url: String!): ExtractEventDataFromUrlResult!`, **when** the resolver runs, **then** it first looks up `posts` via the same dual-lookup `persistScrapedPost` (Story 3.3a) already uses for dedup — `where(or(eq(posts.postUrl, url), eq(posts.originalPostUrl, url)))` — to decide between the "existing post" and "new post" paths below.
2.  **Given** a matching `posts` row is found (**existing post**), **when** selecting which Gemini API key to use, **then** the resolver first attempts `callGemini` (Story 0.13's AI Gateway adapter) with `subscriberUserIds: [context.user.id]` (`TIER_1_USER_SPECIFIC` — the caller's own key); **and** if that throws `AiGatewayExhaustedError` (caller has no valid key), it retries with `subscriberUserIds` set to every active subscriber of the post's `accountId` (via `getActiveSubscriberUserIds`, Story 3.5's existing helper — `TIER_2_SHARED_ROUND_ROBIN`, fair fallback across the account's subscriber pool); **and** if that also throws `AiGatewayExhaustedError`, the mutation returns `errorCode: QUOTA_EXHAUSTED`.
3.  **And**, for the existing-post path, the request sent to Gemini reuses `buildGeminiExtractionRequest` (Story 3.6, `apps/backend/src/lib/ai-processor/build-gemini-request.ts`) built from the stored `posts.content`/`posts.imageUrl` — no new prompt/response-schema is authored; the response is parsed and AJV-validated with the same `extractedEventSchema` (Story 3.6) already used by the async pipeline.
4.  **Given** no matching `posts` row is found (**new post**), **when** the resolver determines which platform to scrape, **then** it detects the platform from the URL's domain (new `detectPlatformFromUrl` utility, `packages/domain/src/scraper/platform-registry.ts` — e.g. `instagram.com`/`instagr.am` → `instagram`, `twitter.com`/`x.com` → `twitter`); **and** if the domain matches no known platform, the mutation returns `errorCode: UNSUPPORTED_PLATFORM` without attempting extraction.
5.  **And**, for the new-post path, **when** the caller has no valid Gemini API key of their own, **then** the mutation returns `errorCode: NO_API_KEY` (message instructing the user to contribute their own key) **without** falling back to any other subscriber's key — unlike the existing-post path, a brand-new, never-scraped post has no associated account/subscriber pool to fall back to.
6.  **And**, for the new-post path, **when** the caller does have a valid key, **then** the resolver calls a new `ScraperAdapter.getPostByUrl(url: string): Promise<ScrapedPost | null>` method (extending Story 3.3c's interface; implemented for `instagramScraperAdapter` by reusing the existing `callApifyActor` pattern with `directUrls: [url]`, mirroring `lookupAccountProfile`'s exact structure; `twitterScraperAdapter` throws `'Twitter/X scraping is not yet implemented'`, matching its existing stub for `getNewestPosts`/`lookupAccountProfile`) under a hard timeout (20s, leaving headroom under API Gateway's 29s limit alongside the Gemini call itself); **and** if the scrape returns `null`/times out/throws, the mutation returns `errorCode: SCRAPE_FAILED`; **and** if the scrape succeeds, its `content`/`imageUrl` feed the same `buildGeminiExtractionRequest`/`extractedEventSchema` pipeline as AC3, called via `callGemini` with `subscriberUserIds: [context.user.id]` only (`TIER_1_USER_SPECIFIC`, no round-robin fallback per AC5's reasoning).
7.  **And**, once a validated `GeminiExtractionPayload` is obtained (either path), **when** `payload.isEvent === false`, **then** the mutation returns `errorCode: EXTRACTION_FAILED` (message indicating the linked post doesn't appear to describe an event); **and** when `payload.isEvent === true`, the payload is mapped 1:1 by a new pure `packages/domain/src/events/map-extraction-payload-to-proposed-correction.ts` function (`eventName`, `types`, `categories`, `location`, `organizerName`, `contactInfo`, `description`, `schedules` — each schedule carrying no `id`, since this is freshly extracted data with no existing DB row) into `ProposedEventCorrectionData` (a new GraphQL output type mirroring Story 4.1a's `ProposedEventCorrectionInput` shape field-for-field — GraphQL forbids reusing an `input` type as an output type) and returned as `data`.
8.  **And** the newly-scraped "new post" content is **not** persisted into `posts` (no `accountId`/account-profile resolution is attempted here) — a one-off extraction only; see Out of Scope.
9.  **And** no package outside `apps/backend` calls the scraper adapter or the AI Gateway adapter directly.

**Note:** This story exists because of Gate 1 (`story-split-gate.md`), surfaced fresh during Story 4.2's own creation — the swept `epic-readiness/epic-4-readiness.md` confirmed the AI Gateway adapter (Story 0.13) exists but predates the implementation-detail-level discovery (made while drafting Story 4.2 itself) that no synchronous, single-arbitrary-URL, correction-shaped extraction capability exists anywhere: the AI Gateway adapter and `ScraperAdapter` (Story 3.3c) are real, reusable building blocks, but always invoked today only from the async, queue-driven Story 3.6 pipeline (account-centric batch scraping, `accountId`-scoped location/timezone resolution) — a fundamentally different shape than "extract from one pasted URL, synchronously, in response to a click." Confirmed via a Gate 1 subagent review (Winston persona) and four rounds of `AskUserQuestion` with the user during this story's creation: (1) split into this prerequisite story rather than build inline in 4.2, since the new capability spans a new `ScraperAdapter` method + platform detection + a new resolver + a new domain mapping — not the small, mechanical, single-consumer shape Story 4.1's Task 1 precedent covers; (2) detect platform from the URL's domain rather than require explicit user platform selection; (3) run synchronously with a hard timeout rather than build async job+polling infrastructure for a single bounded action; (4) reuse-first design — check `posts` (dual `postUrl`/`originalPostUrl` lookup, mirroring `persistScrapedPost`'s exact existing dedup logic) before ever attempting a live scrape, and only build the new live-scrape capability (AC6) for the not-found path, with the user's own key prioritized first and a round-robin fallback across the post's account subscribers only when a stored post's account is actually known (AC2) — a brand-new post has no such pool (AC5).

**Depends on:** Story 0.13, Story 0.17, Story 3.3a, Story 3.3c, Story 3.5, Story 3.6.

**Amendment (2026-10-04, `bmad-create-story` at Story 3.20, FIND-068):** This story's synchronous, inline-in-the-API-Lambda extraction call is reworked to run through the AI Lambda instead, by Story 4.2b, so Story 3.20's pre-AI face blur covers this path too. See Story 4.2b.

### Story 4.2: AI-assisted event data correction

**As a** user with a BYOK key,
**I want** the system to be able to automatically extract corrected event information from a URL I provide,
**So that** I can more easily correct event data.

**Acceptance Criteria:**

*   **Given** I am correcting the data for an event (Story 4.1's dialog, Story 4.1b's `CorrectionForm`),
*   **When** the dialog opens, **then** an "AI-Assisted Correction" button renders in `CorrectionForm`'s `headerActions` slot (Story 4.1b) — clicking it reveals a URL text input and an "Extract" button, matching UX scenario 06.6's on-page interaction sequence exactly.
*   **And** I have provided my own Gemini API Key (BYOK),
*   **When** I paste a URL to a social media post and click "Extract",
*   **Then** the system calls the `extractEventDataFromUrl` mutation (Story 4.2a) — never a raw Gemini SDK/HTTP call, and never a direct scraper call, from `apps/web` — while a non-blocking, localized loading indicator shows within this panel (mirroring Story 2.4's `previewLocation` "resolving address…" precedent, not a full-screen `BlockingLoader` — this call does not write any data, matching `project-context.md`'s Blocking-loader rule scoping that pattern to critical *mutations*).
*   **And**, on success, the correction form's current field values are overwritten with the extracted `ProposedEventCorrectionData`, **except** the main schedule's `id` (and any other schedule fields absent from the AI response) is preserved from the form's pre-extraction values — so approving the pre-fill still updates the event's existing main schedule row rather than inserting a duplicate one (Story 4.1a's `id`-present-means-update reconciliation).
*   **And**, on failure (`NOT_FOUND`/`UNSUPPORTED_PLATFORM`/`NO_API_KEY`/`SCRAPE_FAILED`/`EXTRACTION_FAILED`/`QUOTA_EXHAUSTED`), an inline error message specific to that `errorCode` is shown within this same panel (not a toast, not blocking the rest of the form) — the user may still edit the form manually and submit without a successful extraction.
*   **And** I review the pre-filled data, make any necessary adjustments, and submit — approving calls the same `submitCorrection` mutation (Story 4.1a) used by Story 4.1, with `source: 'ai_assisted'` — it is not written directly to the database.

**Depends on:** Story 0.13, Story 4.1, Story 4.1a, Story 4.1b, Story 4.2a.

**Amendment (2026-10-04, `bmad-create-story` at Story 3.20, FIND-068):** The synchronous mutation call and its single-await, non-blocking-localized-spinner UX described above are reworked into a poll-based flow by Story 4.2b, so this path runs through the AI Lambda and gets Story 3.20's pre-AI face blur. See Story 4.2b.

### Story 4.2b: Route AI-assisted correction extraction through the AI Lambda, so the pre-AI face blur covers it too

**As a** bystander whose photo is the subject of a post someone manually extracts via Story 4.2's "AI-Assisted Correction" feature,
**I want** that image to go through the same pre-AI face blur as the automated pipeline,
**So that** FestDaily's blur-before-sending-to-Gemini protection (Story 3.20) isn't limited to the account-scraping pipeline while a second, manual path still sends my unblurred face to the AI vendor (FIND-068).

**Acceptance Criteria:**

*   **Given** Story 4.2a's `extractEventDataFromUrl` mutation today builds its Gemini request synchronously inline inside `apiLambda` (128 MB, 30 s, no `sharp`/WASM/model-weight bundling — confirmed by the CC-028 readiness sweep, `epic-readiness/batch-cc-028-blur-before-ai-readiness.md` Finding 1 — which cannot host Story 3.20's detect-and-blur stage), **when** this story ships, **then** the mutation no longer calls `buildGeminiExtractionRequest`/`callGemini` inline; instead it enqueues the job for the AI Lambda (`aiProcessorLambda`, which already hosts Story 3.20's blur stage) and returns immediately with a job reference the caller can poll, rather than the final `ProposedEventCorrectionData` in the same round trip.
*   **And** a new status query (mirroring `scraperActorRuns`'s existing `PENDING`/`SUCCEEDED`/`FAILED` status-polling shape, `packages/database/schema.ts`) lets the frontend poll the job until it resolves, returning on success the same `ProposedEventCorrectionData` shape Story 4.2a's resolver returns today, and on failure one of the same `errorCode` values already defined by Story 4.2a's AC7 (`QUOTA_EXHAUSTED`/`UNSUPPORTED_PLATFORM`/`NO_API_KEY`/`SCRAPE_FAILED`/`EXTRACTION_FAILED`) — the frontend's existing per-`errorCode` inline-message handling (Story 4.2) is not required to change shape.
*   **And** Story 4.2a's existing-post/new-post branch logic (the dual `postUrl`/`originalPostUrl` dedup lookup, the two-tier API-key selection, the new-post platform-detection + `ScraperAdapter.getPostByUrl` call) is preserved unchanged in behavior; only its execution context moves from the synchronous API-Lambda request into the async AI-Lambda job. The exact mechanism — a new `jobType` branch in `ai-processor.ts`'s existing dispatch (alongside its `poll-and-drain` branch), a dedicated handler function, or a new queue — is decided in the story, but must call the same `buildGeminiExtractionRequest` (with Story 3.20's `blurFacesBeforeAi` option populated) rather than duplicating its logic.
*   **And**, because this request has no `posts.accountId` the way the queue pipeline does for an already-scraped post (Story 4.2a's new-post path never persists to `posts`), the owner-opt-in exception's PUBLISHER lookup (Story 3.20) does not apply here — decided in the story whether an unauthenticated requester's manual extraction is always blurred (no opt-in path), or whether the existing-post path's resolved `accountId` can reuse Story 3.20's opt-in read.
*   **And** Story 4.2a's new-post path's existing 20-second scrape timeout (sized to leave headroom under the API Gateway/Lambda 30 s ceiling) is revisited now that this path runs inside the AI Lambda's 300 s timeout and Gemini's own 120 s call timeout instead — decided in the story whether the 20 s figure still applies or can relax.
*   **And** Story 4.2's frontend panel (the "AI-Assisted Correction" button + inline panel in `CorrectionForm`) is reworked from a single awaited mutation call to a poll-based flow, reusing this codebase's existing polling precedent (`apps/web/src/app/[locale]/posts/select/posts-select-content.tsx`'s 3-second `setInterval` + refetch pattern) rather than inventing a new polling mechanism — the panel's existing non-blocking, localized-indicator UX rule (never a full-screen `BlockingLoader`, per `project-context.md`) is preserved, with an added "still processing" affordance for the now-longer wait.
*   **And** this path, once routed through the AI Lambda, is subject to Story 3.20's blur-before-AI stage (including its fail-closed behavior) exactly as the queue pipeline is — no second, separate blur implementation for this path.
*   **And** Story 4.2a's and Story 4.2's existing tests covering the synchronous contract are updated to the new async/poll contract, with no regression in the `errorCode` taxonomy exposed to the frontend.

**Note:** Added 2026-10-04 via `bmad-create-story` at Story 3.20's creation. The CC-028 batch readiness sweep (`epic-readiness/batch-cc-028-blur-before-ai-readiness.md`, Finding 1) found that Story 3.20's blur-before-AI only covers the queue pipeline (`processAiJob`) and flagged Story 4.2a's manual-extraction path as a residual gap (FIND-068), reserving the choice between (a) accepting the gap, (b) giving the API Lambda its own image-processing runtime, or (c) routing manual extraction through the AI Lambda, for the user at Story 3.20's `bmad-create-story` run. The user chose (c). Per `story-split-gate.md`'s Gate 1 ("do not let a story quietly absorb a missing layer") and the readiness report's own sizing ("(b)/(c) are product-sized"), this is split into its own story rather than built inside 3.20 — a single-story architecture/UI split lettered off Story 4.2a, the one story whose execution model it rearchitects (`story-split-gate.md`'s numbering rule). Reopens two already-shipped/reviewed stories (4.2a `done`, 4.2 `review`); see the amendments added to both.

**Depends on:** Story 3.20, Story 4.2a, Story 4.2, Story 0.13, Story 3.3c.

**Decisions (2026-10-04, user, at `bmad-create-story`):** (1) Transport: the API Lambda **async-invokes the AI Lambda directly** and tracks the job in a new `manual_extraction_jobs` table — not `AIProcessingQueue`, because prod's AI Lambda only polls every 5 minutes (EventBridge poll-and-drain). (2) Manual extraction is **always blurred** (no publisher opt-in path), subject to the global `BLUR_FACES_BEFORE_AI` switch. (3) The new-post scrape stays in the **API Lambda** (20 s timeout kept; pre-check errors stay synchronous). (4) Full story: backend + web. See the story file for the resulting ACs.

### Story 4.3a: Build the reports backend GraphQL API layer and personal-visibility filtering

**As a** developer,
**I want** a `reports` table plus mutation/query resolvers, and a per-user "hidden" computed field on the events resolver,
**So that** Stories 4.3, 4.5, 4.6, and 4.7 share one real data path instead of each inventing storage or client-side filtering.

**Acceptance Criteria:**

*   **Given** Story 0.17's auth context and Story 1.3a's events resolver exist,
*   **When** the migration script runs,
*   **Then** a `reports` table is created (`id`, `event_id` FK, `reporter_user_id` FK, `reason` enum [`cancelled`,`dangerous`,`personal`], `details` text nullable, `status` enum [`pending`,`resolved`], `moderator_ignored` boolean default false, `created_at`, `resolved_at` nullable), indexed on `event_id` and `reason` to support Story 4.4's threshold check.
*   **And** a `submitReport(eventId, reason, details)` mutation is exposed, scoped to `context.user` via `requireAuth` (Story 0.17); submission is rejected server-side if the caller already has a `dangerous`-reason report on that event marked `moderator_ignored`.
*   **And** a `myReports` query returns the caller's own reports with the reported event, reason, and status (Story 4.6).
*   **And** a moderator-only `reportedEvents` query and a `resolveReport`/`ignoreSubsequentReports` mutation pair (guarded by `requireModerator`, Story 0.17) support Story 4.7 and Story 4.5's "ignore subsequent reports" action.
*   **And** the events resolver (Story 1.3a) is extended to return a per-user `isHiddenForCurrentUser` computed boolean, true when the caller has an active `personal`-reason report on that event, joined via `buildOptimizedDrizzleSelect` (Story 0.8) — Story 4.3's "immediately hidden from my view" behavior reads this field rather than filtering a client-side list.
*   **And** no package outside `apps/backend` writes to `reports` directly.

**Note:** This story exists because of Gate 1 (`story-split-gate.md`), surfaced by the Epic 4 readiness sweep (`bmad-epic-readiness-check`) — no `reports` table or backend layer exists anywhere in `epics.md`, though Stories 4.3, 4.5, 4.6, and 4.7 all assume one. Classified as a shared data-ownership gap, positioned immediately before Story 4.3, the first consumer.

**Correction (2026-08-11, amended via `bmad-create-story` while drafting this story):** Two shape changes, both confirmed with the user via `AskUserQuestion`: (1) `status` is expanded from a literal `[pending, resolved]` 2-value enum to `[pending, upheld, dismissed]` (3 values), and a `resolved_by_moderator_id` FK (nullable, no cascade) is added — aligning with PRD Section 4.12's `Report`/`ReportStatus` interface (the PRD's declared source of truth for data structures, per `project-context.md`) and mirroring the codebase's existing `defaultLocationChangeRequests.reviewedByModeratorId` moderator-audit-trail precedent, which this AC's original text omitted; `moderator_ignored` remains its own separate boolean (a distinct "suppress future dangerous-report submissions" mechanic, not a status value). (2) `isHiddenForCurrentUser` is broadened from "an active personal-reason report" to **any report the caller has filed on that event, of any reason, regardless of resolution status** — PRD 3.9.2 states "the reporting user will immediately no longer see the event" under all three reasons (Cancelled, Dangerous, Personal), not personal alone, and the Dangerous-reason bullet explicitly requires the event to "remain hidden for that user" even after a moderator dismisses/marks-it-safe (i.e. hiding must survive report resolution, which a status-scoped read would break). Story 4.8's own note is corrected below to match.

**Correction (2026-08-12, via `bmad-correct-course`):** `submitReport`'s insert (`resolvers.ts:1057-1063`) currently sets `status: 'pending'` unconditionally, regardless of `reason`. Per PRD 3.9.2, a `personal`-reason report never requires moderator action — the entire effect of the report (hiding the event from that user) already happens automatically via `isHiddenForCurrentUser`, so leaving it `pending` would incorrectly surface it in Story 4.7's moderator queue and misrepresent its status on Story 4.6's My Reports page. AC revised: `submitReport` sets `status: 'auto_resolved'` (new fourth `ReportStatus` enum value — DB enum migration + `reports.graphql` SDL update required) and `resolvedAt: now()` when `reason === 'personal'`; `resolvedByModeratorId` stays `null` since no moderator acted. `cancelled`/`dangerous` reports are unaffected and still insert as `pending`. Confirmed with the user via `AskUserQuestion` during `bmad-correct-course`: a new distinct status value (over reusing `dismissed`) so "auto-resolved, no review needed" reads unambiguously differently from "a moderator reviewed and dismissed this." See `sprint-change-proposal-2026-08-12.md`.

**Depends on:** Story 0.8, Story 0.17, Story 1.3a.

### Story 4.3: Report an event

**As a** user,
**I want** to be able to report an event for various reasons,
**So that** I can help maintain the quality and accuracy of the event listings.

**Acceptance Criteria:**

*   **Given** I am viewing an event,
*   **When** I click the "Report" button,
*   **Then** if I am not logged in, I am prompted to log in.
*   **And** once logged in, I am presented with a form where I can select a reason for reporting (e.g., "Event Cancelled", "Dangerous Event", "Personal").
*   **And** I can provide additional details in a text field.
*   **And** when I submit the report, it is recorded via the backend `submitReport` mutation (Story 4.3a) — not a direct database write from `apps/web`.
*   **And** the reported event is immediately hidden from my view, implemented by reading the `isHiddenForCurrentUser` field (Story 4.3a) rather than a client-side list filter.

**Depends on:** Story 4.3a.

### Story 4.3b: Add a Report trigger to EventCard (list-view) — CANCELLED

**Cancelled (2026-08-29, via `bmad-correct-course`):** User decision reverses this story's own premise — reporting now requires viewing an event's detail view first, so a card-level report trigger is deliberately not wanted. PRD 3.9.2's "list-view or detailed view" clause (the requirement this story was split off Story 4.3 to satisfy) has been narrowed to detail-view only. No code was written for this story (`ready-for-dev`, unstarted) — nothing to roll back. Story 4.3's existing detail-view report flow, Story 4.3a's backend, and Story 4.3c's server-side list-visibility exclusion are all unaffected. See `sprint-change-proposal-2026-08-29.md`.

**As a** user,
**I want** to report an event directly from a list/grid card (Discovery, Favorites, Feed, My Calendar, etc.),
**So that** I don't have to open an event's full detail view just to report it, matching PRD 3.9.2's literal "list-view or detailed view" requirement.

**Acceptance Criteria:**

*   **Given** `EventCard.tsx` (`packages/ui`) currently exposes only a Favorite toggle and no "more actions" affordance,
*   **When** this story is implemented,
*   **Then** `EventCard` gains a "more actions" trigger (mirroring `EventDetailView`'s existing hand-rolled `MoreVertical` overflow-menu pattern from Story 4.1 Task 3 — same keyboard/focus-trap/outside-click behavior, no new Radix dependency) containing a "Report" item, rendered only when an `onReport` prop is passed.
*   **And** clicking "Report" opens the same reporting flow Story 4.3 built for the detail view (reason selection + optional details, `submitReport` mutation via Story 4.3a) — reusing that dialog/form logic rather than re-implementing it, which likely requires extracting Story 4.3's report-dialog content into a shared component at this point, since it will now have two real consumers (`EventDetailView` and `EventCard`), unlike Story 4.3's own single-consumer scope. Actual extraction shape is this story's own Gate 2 decision to make when created.
*   **And** unauthenticated users clicking "Report" are redirected to `/login`, mirroring Story 4.3/4.1's existing unauthenticated-redirect pattern.
*   **And**, since compact list/grid cards have limited horizontal space, the design must decide overflow-menu placement/sizing appropriate to `EventCard`'s existing layout (distinct from `EventDetailView`'s header-row placement) — a real, story-specific UI design decision, not a copy-paste of the detail-view menu.

**Note:** This story exists because of Gate 2 (`story-split-gate.md`), surfaced while drafting Story 4.3. PRD 3.9.2 explicitly requires the Report trigger in both list-view and detail-view, but `EventCard.tsx` has no existing overflow-menu pattern (unlike `EventDetailView`, which Story 4.1 already built one into) and no UX artifact specifies the card-level design. The user confirmed via `AskUserQuestion` to scope Story 4.3 to detail-view only (mirroring Story 4.1's Correct-Data precedent) and split the list-view trigger off as its own focused design/implementation pass rather than absorb it into Story 4.3. Single-story UI split, lettered suffix directly off Story 4.3, matching the `1.3a`/`1.3b`/`1.6a` numbering precedent.

**Depends on:** Story 4.3, Story 4.3a.

### Story 4.3c: Extend default event-visibility rules to exclude self-reported events from list views

**As a** developer,
**I want** the events list resolver's default-visibility rule chain (Story 2.7) to exclude any event the requesting user has personally reported, of any reason and regardless of resolution status,
**So that** Discovery, Feed, Favorites, My Calendar, and search results stop surfacing events a user has already told the platform they don't want to see — closing the gap where `isHiddenForCurrentUser` (Story 4.3a) is computed correctly but only consumed by the event detail view.

**Acceptance Criteria:**

*   **Given** Story 2.7's `buildDefaultEventVisibilityConditions` (`packages/domain/src/events/buildDefaultEventVisibilityConditions.ts`) already returns an ordered list of rule-conditions AND'd into every plural `events` query (Discovery/Feed/Favorites/My Calendar/search, `resolvers.ts:1355`/`1436-1439`) — the exact extension point its own AC anticipated ("future rules... personal report-hide... can each be added as one more list entry"),
*   **When** the authenticated caller's user ID is known (unauthenticated callers have no reports and are unaffected),
*   **Then** a new rule-condition excludes any event with a `reports` row where `reporter_user_id` equals the caller's ID — any `reason` (cancelled/dangerous/personal), regardless of `status` — mirroring `isHiddenForCurrentUser`'s (Story 4.3a) existing "any report, any status" semantics exactly, implemented as a `NOT EXISTS` condition (new `QueryCondition` field/operator, or an equivalent addition to the Drizzle where-builder that consumes the DSL) rather than a post-fetch filter, consistent with Story 2.7's "never a client-side/post-fetch filter" rule.
*   **And** this rule applies only to the plural `events` list query — the singular `event(id)`/`eventBySlug(slug)` lookups (`resolvers.ts:1532`/`1548`) remain unfiltered by it, so Story 4.3's existing detail-view "you reported this" (`isHiddenForCurrentUser`) messaging keeps working for direct/deep-link access.
*   **And** no frontend change is required: list-view components already render whatever the `events` query returns, so hiding happens transparently once the resolver excludes the row.

**Note:** Added 2026-08-12 via `bmad-correct-course`. Story 2.7 built the extensible default-visibility mechanism explicitly anticipating this rule, and Story 4.3a already computes the correct "any reason, any status" hide condition as a per-event field — but no story ever connected the two for list queries, so a self-reported event kept appearing in every list view except the one page that reads `isHiddenForCurrentUser` directly. User-reported gap via `bmad-correct-course`, 2026-08-12 (see `sprint-change-proposal-2026-08-12.md`).

**Depends on:** Story 2.7, Story 4.3a.

### Story 4.4a: Add soft-delete to the events table and extend the events resolver and moderator mutations

**As a** developer,
**I want** a soft-delete column on `events` plus resolver/mutation support to exclude, restore, and permanently delete soft-deleted events,
**So that** Story 4.4's threshold-triggered removal and Story 4.7's moderator actions have real backend support, and every other epic's event queries stop surfacing removed events by default.

**Acceptance Criteria:**

*   **Given** Story 1.1's `events` table, Story 4.3a's `reports` table and `submitReport` mutation, and Story 0.22's shared `activeOnly(table)` helper exist,
*   **When** the migration script runs,
*   **Then** `events` gains only a `deletedAt: timestamp | null` column (AD-8 rule 1) — no separate `status` enum; `null`/absent means active, matching every other AD-8-bound table (`favorites`, `calendarAdditions`, `userLocations`).
*   **And** Story 1.3a's events resolver filters via `activeOnly(events)` (Story 0.22) by default on every query — not a hand-written `status`/`isNull` check; a moderator-only argument (guarded by `requireModerator`, Story 0.17) allows including soft-deleted rows, backing Story 4.7's list view.
*   **And** `submitReport` (Story 4.3a) is extended so that when a `cancelled`-reason report brings the count of unique reporters for an event to a configurable threshold (default 3) within a configurable window (default 7 days), the mutation sets that event's `deletedAt=now()` synchronously in the same call — no separate scheduled job is introduced, since the per-report check is cheap at write-time.
*   **And** a moderator-only `restoreEvent(id: ID!, action: SoftDeleteAction!): Event!` mutation is exposed per AD-8 rule 4's shared-enum shape (guarded by `requireModerator`, Story 0.17) — only the `RESTORE` direction has a live caller (Story 4.7), matching the `deleteUserLocation` precedent of an asymmetric-but-compliant mutation; the resolver still validates both transitions server-side and throws `INVALID_STATE_TRANSITION` on mismatch.
*   **And** a moderator-only `deleteEventPermanently(id: ID!): Boolean!` mutation is exposed (guarded by `requireModerator`, Story 0.17), backing Story 4.7 — this performs a genuine hard `DELETE` on the `events` row (and cascades to dependent `schedules`/`corrections`/`reports`/`favorites`/`calendarAdditions` rows), which is a **documented, named exception to AD-8's "no hard deletes on bound tables" rule** (see the Architecture Spine's AD-8 amendment, added by this sweep) rather than a soft-delete/restore-cycle mutation — it is irreversible and distinct from `restoreEvent`.

**Note:** This story exists because of Gate 1 and Gate 3 (`story-split-gate.md`), surfaced by the Epic 4 readiness sweep (`bmad-epic-readiness-check`). This is also a Gate 3 cross-epic finding: the new `deletedAt` column redefines what "visible" means for every epic that already reads events through Story 1.3a's resolver (Epic 1's listing/search/filter, Epic 2's favorites via Story 2.1a, Epic 3's feed via Story 3.7) — Story 1.3a carries a forward-reference `Note:` pointing here, since the filter itself can't be implemented until this story's migration exists. Classified as a shared data-ownership gap originating in Epic 4 (matching the Story 1.1/3.3a precedent of scoping originating tables to the epic that first needs them, not Epic 0), positioned immediately before Story 4.4.

**Correction (2026-08-11, Epic 4 readiness re-sweep):** The original AC invented a parallel `status` enum column and a bare-boolean `restoreEvent`/`deleteEventPermanently` pair, diverging from AD-8 rule 1 (single `deletedAt` field) and rule 4 (shared `SoftDeleteAction` enum shape) — re-forking the exact "each resource invents its own bespoke soft-delete mechanism" problem AD-8 rule 2 and Story 0.22's `activeOnly()` helper exist to close. Corrected to use `deletedAt` + `activeOnly(events)` and the rule-4 mutation shape for `restoreEvent`. `deleteEventPermanently` was confirmed (via `AskUserQuestion` with the user) to stay a genuine hard delete, now recorded as an explicit named AD-8 exception rather than an unremarked conflict.

**Depends on:** Story 0.17, Story 1.1, Story 1.3a, Story 4.3a.

### Story 4.4: Handle "Event Cancelled" reports

**As a** user,
**I want** events that are widely reported as "cancelled" to be removed from the public view,
**So that** I don't see inaccurate information.

**Acceptance Criteria:**

*   **Given** an event has been reported as "Cancelled" by a user,
*   **When** the number of unique users reporting the same event as cancelled reaches a configurable threshold (default: 3) within a configurable timeframe (default: 7 days),
*   **Then** the event is soft-deleted and no longer visible to regular users, via the threshold check running synchronously inside the `submitReport` mutation (Stories 4.3a, 4.4a) — no separate scheduled job.
*   **And** a moderator can view the soft-deleted event and has the option to restore it via the `restoreEvent` mutation (Story 4.4a).

**Depends on:** Story 4.3a, Story 4.4a.

### Story 4.5: Handle "Dangerous Event" reports

**As a** user who has reported a dangerous event,
**I want** moderators to be notified immediately,
**So that** they can take swift action to protect the community.

**Acceptance Criteria:**

*   **Given** a user reports an event as "Dangerous",
*   **When** the report is submitted,
*   **Then** an email notification is immediately sent to all moderators, exclusively through the outbound email adapter (Story 0.15) — never a raw SMTP/provider SDK call from feature code.
*   **And** when a moderator marks the event as safe, they have the option to ignore subsequent "Dangerous" reports from the same user for that same event, persisted via Story 4.3a's `ignoreSubsequentReports` mutation.

**Depends on:** Story 0.15, Story 4.3a.

### Story 4.6: User's Reports page

**As a** user,
**I want** to have a dedicated page where I can see the history and status of my submitted reports,
**So that** I can track the outcome of my reports.

**Acceptance Criteria:**

*   **Given** I am logged in,
*   **When** I navigate to the "My Reports" page from the user menu,
*   **Then** I see a list of all the reports I have submitted, fetched via the `myReports` query (Story 4.3a) — not directly from the database.
*   **And** for each report, I can see the reported event, the reason for the report, and the current status (e.g., "Pending", "Resolved").

**Correction (2026-08-12, via `bmad-correct-course`):** `packages/ui/src/core/status-badge.tsx`'s variant union (already extended by this story to `pending`/`upheld`/`dismissed`) must additionally support the new `auto_resolved` `ReportStatus` value (Story 4.3a's 2026-08-12 correction) so a personal report renders a real label (e.g. "Resolved") on the My Reports page instead of falling through to an unstyled/unknown badge. See `sprint-change-proposal-2026-08-12.md`.

**Depends on:** Story 4.3a.

### Story 4.7a: Build the reusable moderator route-guard

**As a** developer,
**I want** a reusable, shared guard that checks the authenticated caller's role before rendering a moderator-only page,
**So that** Story 4.7 (and any future moderator-gated page) enforces access control consistently instead of hand-rolling its own authorization check, and a non-moderator who navigates directly to a moderator URL (bypassing the already-hidden nav item) gets defined, tested behavior instead of an ad-hoc one-off check.

**Acceptance Criteria:**

*   **Given** the existing `Query.me.role` field (Story 0.17, backend) already flows to the frontend via the generated `useMeQuery` hook and is already used to hide the "Moderator Items" nav entry for non-moderators (Story 0.7/2.8), but no page anywhere in the codebase yet handles an *authenticated-but-wrong-role* visitor — every existing personal page (e.g. `/favorites`, `/reports`) only guards on `isAuthenticated`, redirecting unauthenticated visitors to `/login`,
*   **When** a moderator-gated route is visited,
*   **Then** a reusable hook (`useRequireModerator()`, `apps/web/src/features/auth/use-require-moderator.ts`) exposes a `status` of `loading` | `unauthenticated` | `unauthorized` | `authorized`, computed from `useAuthSession()` (`isLoading`, `user`) and `useMeQuery`'s `me.role`.
*   **And** consuming pages redirect on `unauthenticated` to `/login` (existing pattern, unchanged) and on `unauthorized` to `/` (home) — treating direct URL access the same as if the route did not exist for that user, consistent with the nav item already being invisible to them; no error is thrown or logged for the `unauthorized` case, since attempting the URL is not itself a client bug.
*   **And** while `status` is `loading`, `unauthenticated`, or `unauthorized`, the consuming page renders its normal route-level `<RouteLoader />` (Story 0.26) — or nothing — never the page's real content; only `status === 'authorized'` renders real content. (Revised 2026-08-12 via `bmad-create-story` Gate 2 finding: the original text only specified the `loading` render guard, leaving an unspecified render tick — after `status` flips to `unauthenticated`/`unauthorized` but before the hook's redirect effect completes navigation — where a literal `if (loading) return <RouteLoader/>; return <Content/>` consumer would flash real moderator content to a non-moderator, defeating this story's purpose. This is a one-line AC broadening, not new scope.)
*   **And** the hook has its own integration test suite (Vitest) covering all four states, independent of any one consuming page.
*   **And** Story 4.7's `/moderator/items` page is this hook's first consumer, calling it exactly once at the top of its content component. Story 4.7a's own test suite is Vitest-only (hook-level, provider-mocked) — it does **not** include a Playwright E2E, since its only consumer page doesn't exist at this story's creation/implementation time; the real end-to-end "non-moderator/unauthenticated visits `/moderator/items`" scenario is Story 4.7's own E2E scope instead (Correction, 2026-08-12: reverses Story 4.7's original assumption that 4.7a would own this E2E — confirmed via `AskUserQuestion`).
*   **And**, while implementing this story, the pre-existing role-casing bug this hook's logic would otherwise inherit is fixed: `packages/ui/src/core/app-shell/UserMenu.tsx`'s nav-visibility check compares `role === 'MODERATOR'` (uppercase), but the backend's real role values are lowercase (`userRoleEnum = pgEnum('user_role', ['user', 'moderator'])`, `packages/database/schema.ts`; `AuthenticatedUser.role: 'user' | 'moderator'`, `apps/backend/src/lib/auth/context.ts`), flowing unmodified through `Query.me.role` — meaning the "Moderator Items" nav link never actually shows for real moderators today. `UserMenu.test.tsx` masks this by testing with the literal string `'MODERATOR'` rather than a real backend value. Fixed as part of this story: `UserMenu.tsx`'s comparison corrected to lowercase `'moderator'`, and its test's mock role value corrected to match. (Found and confirmed via direct code read while drafting this story, 2026-08-12; user confirmed via `AskUserQuestion` to fix in-story rather than split off or leave noted-only, since it's the identical role-comparison concern this story's own hook implements correctly.)

**Note:** This story exists because of Gate 2 (`story-split-gate.md`), surfaced while drafting Story 4.7 via a fresh Freya-persona subagent review. No existing page in the codebase handles an authenticated-but-wrong-role visitor (only `isAuthenticated`→`/login` exists today), and this is a distinct, stateful piece of logic (loading/unauthenticated/unauthorized/authorized) that Story 4.7 would otherwise have to invent ad hoc as a byproduct of its own page — the exact failure mode this gate exists to catch, per the Story 1.3 retrospective this gate was written from. Presented to the user via `AskUserQuestion` alongside two other real Story 4.7 tradeoffs (2026-08-12): the Gate 2 subagent's own finding noted that, as of this pass, no *second* moderator-gated page exists anywhere in Epic 0-6, meaning the strict "≥2 places" reuse bar is not literally met today — the user was given the choice to build the guard inline in 4.7 instead (matching Story 4.6's precedent of declining a split without a second real consumer) or split it off now. **User chose to split it off**, prioritizing a tested, dedicated state machine for this security-relevant boundary over deferring it, even with only one current consumer. Single-story UI/architecture split, lettered suffix directly off Story 4.7, matching the `1.3a`/`1.3b`/`1.6a` numbering precedent.

**Depends on:** Story 0.17, Story 0.26, Story 2.8.

### Story 4.7: Moderator Items page

**As a** moderator,
**I want** to have a dedicated page where I can see all reported events and take action on them,
**So that** I can effectively moderate the content on the platform.

**Acceptance Criteria:**

*   **Given** I am logged in as a moderator,
*   **When** I navigate to the "Moderator Items" page from the user menu,
*   **Then** I see a list of all reported events that require my attention, fetched via the moderator-only `reportedEvents` query (Story 4.3a) — not directly from the database — and **grouped by event** (revised 2026-08-12 via `AskUserQuestion`; supersedes the query's flat per-`Report` shape for display purposes): each event with at least one `pending` report renders as one row/card, listing every report filed against it (reason, details, reporting user, status).
*   **And** for each reported event, I can see the reason(s) for the report(s) and any additional details.
*   **And** I take exactly one moderator action per event, which resolves every currently-`pending` report on that event at once, rather than resolving reports individually:
    *   **"Mark Safe" / "Restore"** (button label conditional on whether the event is currently soft-deleted) calls a new `resolveReportsForEvent(eventId: ID!): [Report!]!` mutation (guarded by `requireModerator`, this story's own new addition alongside Story 4.3a's existing `reports`-domain mutations) which, in one transaction: clears `events.deletedAt` if the event is currently soft-deleted (no separate call to Story 4.4a's `restoreEvent`), and sets every `pending` report on that event to `status: dismissed` with `resolvedByModeratorId`/`resolvedAt` stamped.
    *   **"Delete Permanently"** calls Story 4.4a's existing `deleteEventPermanently(id)` mutation as-is (unchanged) — its FK cascade (`reports.eventId` → `onDelete: cascade`) already removes all of that event's report rows in the same operation, so no separate report-resolution call is needed or meaningful.
    *   Confirmed 2026-08-12 via `AskUserQuestion`/direct code verification: `posts.isExtracted` (write-once, never reset to `false`) already prevents the deleted event's source post from being re-processed by the extraction pipeline, so `deleteEventPermanently` needs no further change to guard against re-extraction (see Story 5.1a's new Forward note for the one remaining, out-of-scope loose end).
*   **And**, independent of the event-level action above, for each *dangerous*-reason report I can additionally choose **"Ignore future reports from this user"** for that specific reporter (Story 4.3a's `ignoreSubsequentReports(reportId)` mutation) — shown once per distinct reporting user among an event's dangerous reports, since it suppresses future submissions from one user, not the event as a whole, and does not by itself resolve any report.
*   **And** I also see a separate list of pending `DefaultLocationChangeRequest` rows (status `PENDING_REVIEW`, PRD §4.14) awaiting my review, fetched via a moderator-only `pendingDefaultLocationChanges` query, gated by `requireModerator` (Story 0.17) per Architecture Spine AD-7 rule 5. Each entry also exposes the linked account's `displayName`/`platform`/`username`/`profileImageUrl` (via a new `account` field resolver on the returned type, mirroring `Report.event`'s field-resolver pattern) — added 2026-08-12 via `bmad-create-story`/`AskUserQuestion`, since the AC's literal `accountId` alone (an internal UUID) gives a moderator nothing recognizable to act on.
*   **And** for each pending change, I can see the `accountId`, `previousLocation`, and `newLocation`, and either **accept** it (setting `status: ACCEPTED`, leaving `SocialMediaAccountProfile.defaultLocation` as `newLocation`) or **revert** it (setting `status: REVERTED` and writing `SocialMediaAccountProfile.defaultLocation` back to `previousLocation`), via a `resolveDefaultLocationChange(id, action)` mutation guarded by `requireModerator`.
*   **And** the page is gated by Story 4.7a's `useRequireModerator()` guard, not a one-off check local to this page.

**Correction (2026-08-12, amended via `bmad-create-story` while drafting this story):** The reported-events list was initially decided (via `AskUserQuestion`) to render one row per individual `Report`, matching `reportedEvents`' flat per-Report return shape. The user reconsidered and requested event-grouped display instead, where a single moderator action resolves every pending report on that event at once — the AC above reflects this reconsidered, final shape; the flat per-Report decision never shipped.

**Correction (2026-08-12, via `bmad-correct-course`):** The moderator-attention `reportedEvents` query (Story 4.3a) accepts optional `status`/`reason` filters but has no enforced default. AC revised: this page's default (unfiltered-by-the-moderator) view must call `reportedEvents(status: PENDING)` explicitly, so `personal`-reason reports — which Story 4.3a's 2026-08-12 correction now auto-resolves to `auto_resolved` at submission — and any already-`upheld`/`dismissed` report never appear in the "requires my attention" list. A moderator may still explicitly filter by `reason: personal` or any `status` for audit/history purposes; only the default view is scoped. See `sprint-change-proposal-2026-08-12.md`.

**Amendment (2026-08-29, implemented directly per `sprint-change-proposal-2026-08-28.md` Items 1–2, commit `a0fc985`, epics.md backfill only — not routed through `bmad-create-story`, matching Story 3.4m's precedent):** FR94/FR95 — a low-confidence AI-inferred Default Location change (below `LOCATION_INFERENCE_CONFIDENCE_THRESHOLD`, Story 3.4m) now lands as an `AWAITING_APPROVAL` `DefaultLocationChangeRequest` instead of applying immediately; this page's pending-change list shows both post-hoc `PENDING_REVIEW` items (existing accept/revert) and pre-hoc `AWAITING_APPROVAL` items (new approve/reject, via `resolveDefaultLocationChange`'s new `APPROVE`/`REJECT` actions), visually distinguished. FR96 — a combined numeric badge (pending reports + pending/awaiting-approval Default Location changes, via a new `moderatorPendingItemCount` query) is shown next to this page's "Moderator Items" entry in the user menu and on the navbar avatar, polled every 60s (new `CountBadge` primitive, `UserMenu.tsx`/`AppShell.tsx`) — the first polling-interval precedent in this codebase. **Deferred, not skipped:** no email notification for a new `AWAITING_APPROVAL` item (unlike the existing `PENDING_REVIEW` moderator-alert email) — the badge covers ongoing visibility instead; TODO left in `apply-default-location-change.ts`.

**Depends on:** Story 4.3a, Story 4.4a, Story 3.3b, Story 0.17, Story 4.7a.

### Story 4.7b: Moderator Tools tabbed shell

**As a** moderator,
**I want** Actor Runs and Unprocessed Payloads consolidated into one tabbed "Moderator Tools" page (`/moderator/tools`),
**So that** I manage scraper operations in one place instead of navigating between two separate pages.

**Acceptance Criteria:**

*   **Given** the existing `TabbedShell` primitive (`packages/ui/src/core/tabbed-shell/`, Story 0.29),
*   **When** `/moderator/tools` is built, **then** it renders two tabs — **Actor Runs** and **Unprocessed Payloads** — each the existing, already-implemented content component remounted as a tab panel, active tab tracked via a `?tab=` URL param (`nuqs`).
*   **And** both absorbed components keep calling `useRequireModerator()` (Story 4.7a) internally, exactly as they do today — no new shared guard/layout is introduced.
*   **And** the two former standalone routes (`/moderator/actor-runs`, `/moderator/unprocessed-payloads`) are removed. `/moderator/items` (Story 4.7) is **not** touched — it stays a fully separate, standalone page.
*   **And** neither tab uses `TabbedShell`'s `keepMounted` option (added by sibling Story 3.12) — the tab-switch state loss (local filters/pagination/expanded rows) is an accepted, documented tradeoff, confirmed lower-stakes than Story 3.12's Notifications-tab hazard.

**Note:** Added 2026-08-24 via `bmad-correct-course` (`sprint-change-proposal-2026-08-24-ux-rework-batch.md` Section 4.2, items #4/#5 settings-IA restructuring), full ACs backfilled 2026-08-25 via `bmad-create-story` (this section did not exist yet despite `sprint-status.yaml` carrying a `4-7b` entry since 2026-08-24 — the same tracking gap already found and corrected for Stories 3.3d/3.4m/0.29/3.12). Simpler than sibling Story 3.12 — no data absorption, no nested-tabs, no `AskUserQuestion`-worthy tradeoff (Gate 3 confirmed the state-loss risk here doesn't rise to Story 3.12's bar). `EXPERIENCE.md`'s Shell B description (Component Patterns § Account Settings & Moderator Tools Shells), rewritten alongside Shell A in the same session, is this story's authoritative UX source.

**Depends on:** Story 0.29, Story 4.7a, Story 3.12 (for the `TabbedShell.keepMounted` prop's existence, not required to be used here — sequencing only, no hard blocking dependency).

### Story 4.7c: Review queue for pending account-type classifications

**As a** moderator,
**I want** to review and resolve `SocialMediaAccountProfile` rows whose AI classification is `accountTypeStatus = 'AWAITING_APPROVAL'` (low-confidence or a failed classification attempt, Story 3.4n),
**So that** an account that couldn't be automatically classified as `ORGANIZER_VENUE_EVENT`/`PERSONAL`/`CURATOR_GUIDE` doesn't stay permanently excluded from scraping (or, worse, get scraped without ever having been confirmed safe to scrape) with no path to resolution.

**Acceptance Criteria:**

*   **Given** `/moderator/items` (Story 4.7, extended by 4.7b), **when** a moderator opens it, **then** a new list type/tab surfaces every `accountTypeClassificationReviews` row with no `reviewedAt` set — showing the account's username/displayName/bio snippet, the proposed `accountType` and confidence score (if the classification attempt produced one), and the `failureReason` (if it exists because of a hard failure rather than low confidence).
*   **And** the moderator can resolve a pending row by choosing one of the three real `accountType` values (`ORGANIZER_VENUE_EVENT`/`PERSONAL`/`CURATOR_GUIDE`) via a new mutation that sets `socialMediaAccountProfiles.accountType`/`accountTypeStatus = 'CONFIRMED'` directly and stamps the `accountTypeClassificationReviews` row's `resolvedAccountType`/`reviewedByModeratorId`/`reviewedAt`.
*   **And** resolving to `ORGANIZER_VENUE_EVENT` makes the account immediately eligible for the next scrape trigger (batch, on-demand, etc. — Story 3.4n's gate) — this story does not itself trigger an immediate scrape, it only clears the gate for the next natural trigger.
*   **And** this is a genuinely new list/resolve shape, not a reuse of `pendingDefaultLocationChanges`'s query/mutation (different data: a proposed classification/confidence, not a location diff) — Gate 2 (UX) confirmed during Story 3.4n's creation that `/moderator/items` today hard-codes exactly two list types with no generic plug-in mechanism, so this adds a third, following the same page-level pattern rather than generalizing the page itself (out of scope here).

**Note (2026-09-03, added via `bmad-create-story` during Story 3.4n's creation):** Gate 2 (Freya/UX persona, run as part of Story 3.4n's own creation) found that `/moderator/items`'s existing `reportedEvents`/`pendingDefaultLocationChanges` list types are each hard-coded with their own query, mutation, and type-specific fields/actions — there's no existing slot an account-type-classification review can drop into without new work, matching how FR94-96 already had to extend Story 4.7 itself for a second Default-Location sub-case rather than being absorbed into whichever story triggered that need. Positioned as a lettered suffix off **Story 4.7** (the story that owns `/moderator/items`), not off 3.4n, since it extends 4.7's own page/query/mutation pattern, not 3.4n's scrape-gating logic.

**Depends on:** Story 3.4n, Story 4.7, Story 4.7b.

### Story 4.8: View archived (hidden) personal events

**As a** user,
**I want** a dedicated "Archive" page listing my favorited, calendar-added, and subscribed-account events that have been hidden by the platform's default visibility rules (expired past events, moderator soft-deletes, events I've reported for any reason — Story 4.3a's 2026-08-11 correction broadened this from personal-only, Story 4.3c wires it into list views on 2026-08-12),
**So that** I can still find and review events I have a personal connection to, even after they've dropped out of the main Feed, Discovery, Favorites, or My Calendar views.

**Acceptance Criteria:**

*   **Given** I am logged in and navigate to the "Archive" page from the user menu,
*   **When** the page loads,
*   **Then** I see events that are (a) excluded by at least one of the default visibility rules established by Story 2.7 (past-event auto-hide), Story 4.4a (moderator soft-delete), or Story 4.3a (`isHiddenForCurrentUser` — any report I've filed on the event, of any reason, per Story 4.3a's 2026-08-11 Correction) — retrieved via an explicit opt-in that bypasses the default visibility filter, scoped to authenticated owner-only access, never exposed to anonymous callers or usable to view other users' hidden events — **and** (b) are either favorited by me, added to my calendar, or sourced from a social media account I subscribe to (Epic 3).
*   **And** each entry indicates *why* it is hidden (expired / removed by moderation / hidden by me), using data already exposed by the Story 2.7/4.3a/4.4a resolvers — no new hide-reason storage is introduced by this story.
*   **And** the page reuses the existing list/infinite-scroll/card patterns (Stories 1.3b/1.3c/1.3d) rather than inventing new ones.

**Note:** Added 2026-08-06 during Story 2.7's creation, at the user's explicit request. Story 2.7 introduces the platform's first default event-visibility-hiding mechanism (built extensible for Story 4.3a/4.4a's later rules) and broadens "hide past events" from personal-lists-only to a global default across every event view, which makes a dedicated escape hatch necessary so users don't lose access to their own favorited/calendar-added/subscribed events entirely. Positioned as Epic 4's final story — after 4.3a/4.4a, which supply two of this page's three hide-reasons, and after Epic 3 (subscription data) — rather than Epic 2, since it depends on hide-reasons and subscription data neither Epic 2 nor Epic 0 have. Full UX/interaction design (empty state, "why hidden" iconography/copy, whether any unhide/restore action exists) is intentionally left to this story's own future `bmad-create-story` pass, not specified here.

**Depends on:** Story 2.7, Story 3.1a, Story 4.3a, Story 4.3c, Story 4.4a.

### Story 4.9: Moderator accounts-tab card: default location display, edit, and clear

**As a** moderator,
**I want** each account card on the Moderator Tools "Accounts" tab (`/moderator/tools?tab=accounts`) to show the account's current default location (or a "Set Location" prompt when unset), an edit-location action, and a new clear-location action,
**So that** I can review and correct an account's default location directly from the accounts list I already use for scraper/consent settings, instead of only being able to act on it reactively from `/moderator/items` when a change happens to be pending review, and so I can reset a wrong location to empty when no corrected value is known yet.

**Acceptance Criteria:**

*   **Given** the Accounts tab's `queryModeratorAccountProfiles` query is extended to request `defaultLocation` (`formattedAddress`/`placeName`) and `hasPendingDefaultLocationReview`,
*   **When** an account card renders and `defaultLocation` is set, **then** it shows the location text and a `pendingReview` badge when `hasPendingDefaultLocationReview` is true, via the existing shared `AccountLocationField` (`packages/ui`, already used by `/settings/subscriptions` and `/moderator/items`) — not a new bespoke rendering.
*   **And when** `defaultLocation` is unset, **then** the card shows a plain-text "Set Location" trigger instead (matching `subscriptions-content.tsx`'s existing empty-state pattern byte-for-byte), which opens `SetDefaultLocationDialog` in `mode="set"`.
*   **And** clicking the edit (Pencil) icon on a set location opens the existing, already-generic `SetDefaultLocationDialog` in `mode="edit"` with `initialLocation` populated from the account's current `defaultLocation`; both the "Set" and "Edit" paths pass `asModeratorCorrection={true}` (this page is moderator-only route-guarded via `useRequireModerator`, matching `/moderator/items`'s existing wiring, per Architecture Spine AD-11's "additive auth, page decides" precedent) — the write self-resolves immediately via `changeSource: 'MODERATOR'`, no pending-review state is created for the moderator's own edit.
*   **And** `AccountLocationField` gains a new optional `onClear?: () => void` prop and an optional `clearLabel` in its `labels` object (purely additive — both existing consumers, `/settings/subscriptions` and `/moderator/items`, omit it and render byte-for-byte unchanged). When provided, a second icon-button renders beside the existing Pencil button using lucide-react's `MapPinOff` icon, `text-muted-foreground hover:text-destructive` at rest (matching the Pencil button's own hover-reveal convention — not a baseline destructive color, so it doesn't read as "delete this account" the way `Trash2` would, per Gate 2 finding below), `aria-label={labels.clearLabel}`.
*   **And** clicking the clear icon opens the reusable `ConfirmActionDialog` primitive (`packages/ui`, Story 0.47 — the same primitive already used by `duplicate-events-content.tsx` in this exact directory) with `confirmVariant="destructive"` and copy that says "Clear location", not "Delete"/"Remove" (per Gate 2 finding below); only the Accounts-tab card passes `onClear` — `/settings/subscriptions` and `/moderator/items` do not gain a clear affordance by this story.
*   **And** confirming calls a new `clearAccountDefaultLocation(accountId: ID!): SocialMediaAccountProfile!` mutation (`social-media-accounts.graphql`/`resolvers.ts`) that: requires `requireModerator(context)` (no subscriber path — this action has no subscriber-facing equivalent anywhere in the product); throws `NOT_FOUND` if the account profile doesn't exist; throws `INVALID_STATE_TRANSITION` if `defaultLocation` is already null (mirroring `setAccountDefaultLocation`'s existing symmetric check); otherwise, inside one `db.transaction`, sets `defaultLocation = null` and marks every still-open (`PENDING_REVIEW`/`AWAITING_APPROVAL`) `defaultLocationChangeRequests` row for that `accountId` as `SUPERSEDED` (mirroring `applyDefaultLocationChange`'s existing superseding logic and Architecture Spine AD-11 rule 3's "any successful write supersedes stale pending requests," generalized here to the clear action).
*   **And** the clear mutation does **not** call `applyDefaultLocationChange()` and does **not** insert a new `defaultLocationChangeRequests` audit row for the clear itself — `newLocation` on that table is `NOT NULL` and a clear has no new location value to log; this was a user-confirmed simplicity-over-audit-parity tradeoff during story creation (Gate 1 found no architectural issue with it — closed rows are inert history, nothing reads them expecting consistency with current state).
*   **And** `SetDefaultLocationDialog` gains a new optional `onSaved?: () => void` callback, fired only after a successful save (its existing `onClose` fires on cancel/dismiss too, so it can't be reused for this) — purely additive, zero behavior change for its existing callers (`/settings/subscriptions`, `/moderator/items`) — used by the new Accounts-tab call site to fire its own correctly-named PostHog events (`moderator_accounts_tab_default_location_set`/`moderator_accounts_tab_default_location_edited`) instead of relying on the dialog's internal, subscription-scoped `subscription_default_location_set`/`subscription_default_location_edited` events, which would otherwise mislabel a moderator-tools-initiated edit. (The dialog's internal events keep firing unchanged too — this adds a second, accurately-scoped event on top, it does not remove or rename the existing ones, so `/moderator/items`'s pre-existing identical mislabeling is left as-is, out of scope here.)
*   **And** the clear action fires its own `moderator_accounts_tab_default_location_cleared` PostHog event (`{ accountId }` payload) on confirm.
*   **And** both `apps/web/locales/en.json` and `id.json` gain matching new keys under `ModeratorAccountsPage` for: the set/edit/clear labels, the pending-review badge label (or reuse of an existing shared key if one already fits), the clear-confirmation dialog's title/description/confirm/cancel copy, and success/error toasts for set, edit, and clear — added to both locale files together, per this project's locale-parity ratchet (Story 0.50).

**Note:** Carved from `backlog.yaml` row IDEA-034 (itself carved 2026-09-15 from IDEA-032 §6) on 2026-10-06. Gate 1 (architecture/infra), Gate 2 (UI reusability), and Gate 3 (foundational/cross-cutting) were all run fresh for this story specifically (the Epic 4 readiness report, swept 2026-08-11, covers only Stories 4.1a-4.8 and predates this backlog row) — all three reported **no gap**, with two refinements folded into the ACs above: Gate 1 required wrapping the new mutation's two writes in a `db.transaction`; Gate 2 flagged that a resting `Trash2`/`text-destructive` icon would misread as "delete this account" one file over from `subscriptions-content.tsx`'s actual delete-subscription action, recommending `MapPinOff` with a hover-reveal-only destructive color instead, and confirmed the new `onClear`/`onSaved` additions to `AccountLocationField`/`SetDefaultLocationDialog` are small, purely additive changes that don't warrant splitting into a prerequisite foundational story. Two design choices (the mutation's audit-trail scope, and extending `AccountLocationField` vs. bespoke local markup for the clear icon) were confirmed with the user via `AskUserQuestion` during story creation rather than silently decided.

**Depends on:** Story 4.7b (Moderator Tools tabbed shell, done — hosts the Accounts tab), the existing `setAccountDefaultLocation`/`editAccountDefaultLocation` mutations (Story 3.3b/AD-11, done).

### Story 4.10: Add manual link editing to the Correct Data dialog

**As a** user correcting an event's data,
**I want** to add, edit, and remove the event's extra links (tickets, RSVP, merch, etc.) directly in the "Correct Data" dialog, the same way I can already correct the event name, location, or schedule,
**So that** I can fix or supplement an event's links myself instead of only ever seeing whatever AI extraction originally found (or nothing, if extraction found none) with no way to correct it.

**Acceptance Criteria:**

*   **Given** `ProposedEventCorrection` (Story 4.1a's shape), **when** this story ships, **then** it gains a new optional `links?: EventLink[]` field, threaded through the AJV schema (backend), the Zod schema (frontend), a new `EventLinkInput` GraphQL input type on `ProposedEventCorrectionInput`, and the `submitCorrection` resolver's event update — persisting via the already-existing, already-tested `sanitizeEventLinks()` (Story 0.37) as a final defense-in-depth pass.
*   **And** an invalid or non-http(s) link URL is rejected with an inline per-row validation error (field key `links[N].url`, same convention as every other field), not silently dropped — reusing one newly-exported `isAllowedHttpUrl()` helper (from `sanitize-event-links.ts`) as the single source of truth for the check on both the frontend Zod schema and the backend consistency-check function, rather than two independently-maintained protocol checks.
*   **And** `CorrectionForm.tsx` (packages/ui, Story 4.1b) gains a new repeatable "Links" field — an inline row (url input + optional label input + remove button, stacking on mobile) per row, capped at 10 rows with "Add link" disabled at the cap, decisive add/remove focus-management rules, and `fieldset`/`legend` + visible per-row `<label>` text for accessibility — designed fresh via a Gate 2 (Freya) UX pass, since no repeatable/array-of-objects form field exists anywhere in this codebase today. Kept local to `CorrectionForm.tsx`, not extracted as a generic reusable primitive (no second consumer exists yet).
*   **And** `correction-dialog.tsx` seeds the field from the event's existing `links` (already selected by `getEventBySlug`, Story 0.37), submits the full resulting array (or omits it entirely when empty, clearing any previously-set links), and patches the `eventBySlug` query-cache on success exactly like every other field this dialog already patches.
*   **And** the AI-assisted-correction-preview path (Story 4.2a's `mapExtractionPayloadToProposedCorrection`, which has silently dropped `payload.links` since Story 0.37) is fixed to map `links` through too, and `ProposedEventCorrectionData`'s GraphQL type plus `extraction.graphql`'s two client operations are extended to carry it end to end — so the dialog's "AI-Assisted Correction" extract button also pre-fills links, closing both halves of this backlog row's stated scope ("manual user edits and AI-assisted re-extraction correction previews").
*   **And** both `apps/web/locales/en.json` and `id.json` gain matching new keys under the existing `EventCorrectionForm` namespace for the new field's labels/copy, added together per the locale-parity ratchet (Story 0.50).
*   **And** `pnpm --filter backend codegen` and `pnpm --filter web codegen` are both re-run, with diffs limited to the new additions.

**Note:** Carved from `backlog.yaml` row IDEA-036 (itself carved 2026-09-16 from IDEA-012's own capture, after Story 0.37 shipped AI-extraction + read-only display of `links` only) on 2026-10-07. The row explicitly called for a Gate 2 UX pass before story creation, since the repeatable url+label input is a new array-of-objects form-field pattern with no existing precedent in this app — Freya's pass (run fresh this session) produced the inline-row/cap/focus-management design folded into the ACs above. Four real design choices (row layout, cap-enforcement timing, invalid-URL handling, and reusable-primitive-vs-local) were confirmed with the user via `AskUserQuestion` rather than silently decided. Gate 1/3 were deliberately **not** rerun fresh — this story introduces no new external service, data entity, or infra dependency (it threads an already-existing `events.links` column, migration 0058, through an already-existing mutation and component), so the epic-4 readiness sweep's gap in coverage (it predates this row, covering only 4.1a-4.8) is immaterial here. No DB migration — confirmed before writing this story that `events.links` already exists.

**Depends on:** Story 4.1a (`ProposedEventCorrection`/`submitCorrection`), Story 4.1b (`CorrectionForm`), Story 4.2a (the AI-assisted-correction-preview mapper this story also fixes), Story 0.37 (`sanitizeEventLinks`, `events.links`, done).

### Epic 5: Onboarding and Manual Event Extraction

Users are guided through the initial setup and can manually select posts for event extraction.
**FRs covered:** FR51, FR52, FR53, FR54, FR55, FR56, FR57, FR58, FR59, FR60, FR61, FR62, FR64, FR65

### Story 5.1a: Build the manual post selection & extraction GraphQL API layer

**As a** developer,
**I want** GraphQL queries and mutations exposing a user's subscriptions (with inactive status), their subscribed accounts' posts, their remaining extraction quota, and the ability to submit selected posts for processing,
**So that** Stories 5.1-5.5 read and write manual-post-selection data through the backend API instead of the frontend querying the database or the AI Gateway adapter directly.

**Acceptance Criteria:**

*   **Given** Story 0.8's GraphQL scaffold, Story 0.17's auth context, Story 0.13's AI Gateway adapter, Story 3.1a's `social_media_account_profiles`/`subscriptions` tables, Story 3.2's `mySubscriptions` query/`removeSubscription` mutation, and Story 3.3a's `posts` table exist,
*   **When** a client requests `mySubscriptions`,
*   **Then** it returns Story 3.2's already-built active (`deletedAt IS NULL`, AD-8) subscriptions list (each including the `isNewlyAdded` flag, Story 3.2), **extended by this story** with a computed `isInactive` flag (true when no posts have been published within a configurable period, default 30 days, derived from the `posts` table's `published_at` column, Story 3.3a) — this story adds the field to Story 3.2's existing query/resolver, it does not redeclare `mySubscriptions` from scratch.
*   **And** a `postsByAccount(accountId, cursor, limit)` query returns that account's posts ordered by `publishedAt` descending (20 most recent, lazily paginated per FR52/FR53) with each post's `isExtracted` status (Story 3.3a), scoped so a caller can only query accounts they hold an active subscription to (Story 3.1a).
*   **And** a `myExtractionQuota` query returns the authenticated user's remaining extraction quota for the current billing cycle, read from the AI Gateway adapter's per-key usage tracking (Story 0.13) — this story does not reimplement usage tracking.
*   **And** a `selectPostsForExtraction(postIds: [ID!])` mutation validates server-side that the selection does not exceed `myExtractionQuota` (never trusting client-side enforcement alone, FR58), then enqueues the selected posts onto the `AIProcessingQueue` via Story 3.5's queue-producer logic — this mutation is the entry point Story 3.5 expects for manually-selected posts (PRD §3.10).
*   **And** a `markSubscriptionViewed(subscriptionId)` mutation clears that subscription's `isNewlyAdded` flag once its tab has been opened in the Manual Post Selection screen.
*   **And** Story 5.4's "remove this inactive subscription" action calls Story 3.2's already-built `removeSubscription(id, action: SoftDeleteAction!)` mutation directly — this story does not add a second/duplicate removal mutation.
*   **And** no package outside `apps/backend` writes to `subscriptions`, `social_media_account_profiles`, or `posts`, or reads AI Gateway usage-tracking state, directly.

**Note:** This story exists because of Gate 1 (`story-split-gate.md`), surfaced by the Epic 5 readiness sweep (`bmad-epic-readiness-check`) — none of Stories 5.1-5.5 had any backend API layer; each read as a pure frontend screen manipulating subscriptions/posts/quota data directly, and no mutation anywhere exposed a manual extraction-trigger endpoint. Classified as a shared data-ownership gap (consumed by Stories 5.1, 5.2, 5.3, 5.4, and 5.5), positioned immediately before Story 5.1, the first consumer — mirroring the Story 2.1a/2.3a precedent.

**Amendment (2026-08-01, Epic 3 readiness re-sweep):** `postsBySubscription(subscriptionId, ...)` renamed to `postsByAccount(accountId, ...)`. Follows from Story 3.1a: posts now belong to the shared `social_media_account_profiles` row (an account can have multiple subscribers), not to any one subscription.

**Amendment (2026-08-07, added via `bmad-create-story` while drafting Story 3.2):** `mySubscriptions` and `removeSubscription` ownership moved to Story 3.2 (resolved via `AskUserQuestion` during that story's creation) — building `/settings/subscriptions`'s list+remove view made Epic 3 need these regardless, and having Epic 5 own them would have made Epic 3's own page depend on Epic 5 existing first. This story now **extends** Story 3.2's `mySubscriptions` with `isInactive` (needs Story 3.3a's `posts` table, unavailable when Story 3.2 ships) instead of rebuilding the query, and reuses Story 3.2's `removeSubscription` mutation as-is rather than redeclaring it. Previously this story built both from scratch; the `postsBySubscription`→`postsByAccount` rename above and this ownership move are independent amendments from different sweeps.

**Forward note (2026-08-12, added via `bmad-create-story` while drafting Story 4.7):** Confirmed with the user that `posts.isExtracted` (write-once, never reset to `false` anywhere in the codebase — see `markPostExtracted()`) already prevents a permanently-deleted event's source post from ever being re-selected by the automated pipeline, since `enqueuePostForProcessing()` already throws `PostAlreadyExtractedError` server-side when `isExtracted` is true. When this story's `selectPostsForExtraction(postIds)` mutation is actually built, it must apply the identical server-side `isExtracted` guard (not merely rely on the UI disabling already-processed posts, per this AC's existing "visually disabled" language) — mirroring `enqueuePostForProcessing`'s existing precedent — so a client can't bypass the disabled checkbox and resubmit a post whose event a moderator has since permanently deleted (Story 4.7/4.4a's `deleteEventPermanently`). No schema or logic change needed in Story 4.7 itself; this is purely a heads-up for this story's own future `bmad-create-story` pass.

**Depends on:** Story 0.8, Story 0.13, Story 0.17, Story 3.1a, Story 3.2, Story 3.3a, Story 3.5.

### Story 5.1b: Build the reusable PostCard component

**As a** developer,
**I want** a reusable `PostCard` component in `packages/ui`,
**So that** we can render individual social media posts consistently with fallback images, skeletons, and selectable checkboxes across the Manual Post Selection screen and other social media-related pages.

**Acceptance Criteria:**

*   **Given** a post object conforming to the standard `Post` interface (Story 5.1a),
*   **When** the `PostCard` is rendered,
*   **Then** it displays the post's text content, publisher information (profile name/platform), and publication date formatted using the active locale.
*   **And** if a post has an image, it renders the image. If the image fails to load, it falls back to a stylized, brand-aligned visual placeholder using the `onError` image-fallback pattern (matching `EventCard`'s fallback pattern at `packages/ui/src/features/events/EventCard.tsx:155-164`).
*   **And** if no image is present, the layout adapts gracefully without leaving blank space or empty image boxes.
*   **And** the component accepts an `isSelected: boolean` prop and an `onSelectionChange: (selected: boolean) => void` callback. Renders a checkbox at the top-right corner; clicking the checkbox triggers `onSelectionChange`.
*   **And** the component accepts a `disabled` prop. If true, the card is visually greyed out, the checkbox is disabled, and clicking the card is a no-op (used for already-extracted posts, Story 5.3).
*   **And** a companion `PostCardSkeleton` component is provided to represent the loading state of the card, minimizing CLS during lazy load.
*   **And** the component is created inside `packages/ui/src/features/posts/PostCard.tsx` (not `apps/web`), ensuring it contains no React Query or GraphQL-client imports and is fully pure and reusable.

**Note:** This story exists because of Gate 2 (`story-split-gate.md`), surfaced during drafting of Story 5.1 via a fresh Freya/Winston-persona subagent review. Splitting `PostCard` as a reusable component ensures dedicated focus on post rendering, image fallback robust error-handling, skeletons, and selectable checkbox interactions before the main screen is wired. Single-story UI split, lettered suffix off Story 5.1.

**Stale-reference flag (2026-09-13, added via the Epic 1.i1 readiness sweep):** The AC above cites `EventCard.tsx:155-164`'s text-based "No image available" fallback as the pattern to match. Epic 1.i1's Stories 1.i1a/1.i1c replace that exact branch with a reserved-but-blank, no-text/no-icon `event_card_*` primitive fallback. Once those ship (they are upstream and unrelated to Epic 5's own start), this citation will point at code that no longer exists. When this story is actually drafted via `bmad-create-story`, re-derive the current fallback pattern from the shipped primitive instead of trusting this line citation.

**Depends on:** Story 5.1a.

### Story 5.1: Manual post selection screen

**As a** user,
**I want** a screen where I can see the most recent posts from my subscribed accounts,
**So that** I can choose which posts to process for event extraction.

**Acceptance Criteria:**

*   **Given** I am on any page in the application,
*   **When** I navigate to the "Manual Post Selection" screen from the user menu,
*   **Then** if I have not provided an API key or subscribed to any accounts, I am guided through the process of doing so.
*   **And** if I have at least one subscribed account, I see a tab for each of my subscribed accounts, fetched via the `mySubscriptions` query (Story 5.1a) — not directly from the database.
*   **And** each tab displays the 20 most recent posts from that account, fetched via the `postsByAccount(accountId, cursor, limit)` query (Story 5.1a).
*   **And** posts are loaded lazily to improve performance.

**Depends on:** Story 5.1a, Story 5.1b.

### Story 5.2: Select posts for extraction

**As a** user,
**I want** to be able to select multiple posts from different subscribed accounts to be processed for event extraction,
**So that** I can efficiently choose which posts to process.

**Acceptance Criteria:**

*   **Given** I am on the "Manual Post Selection" screen,
*   **When** I click the checkbox on a post card,
*   **Then** the post is marked as selected.
*   **And** I can select multiple posts across different tabs.
*   **And** the selection state is preserved when I switch between tabs.
*   **And** there is a summary bar that shows the total number of selected posts.
*   **And** submitting my selection calls the `selectPostsForExtraction` mutation (Story 5.1a), which enqueues the chosen posts onto the `AIProcessingQueue` (Story 3.5) — not a direct database write or queue call from `apps/web`.

**Depends on:** Story 5.1a.

### Story 5.3: Display and enforce API quota

**As a** user,
**I want** to see how many posts I can select for extraction based on my API quota, and see which posts have already been processed,
**So that** I can manage my API usage effectively and avoid redundant extractions.

**Acceptance Criteria:**

*   **Given** I am on the "Manual Post Selection" screen,
*   **When** I select posts for extraction,
*   **Then** a summary bar displays the number of selected posts against my remaining API quota, read from the `myExtractionQuota` query (Story 5.1a).
*   **And** I am prevented from selecting more posts than my quota allows, enforced both client-side (UX) and authoritatively server-side by the `selectPostsForExtraction` mutation (Story 5.1a) — the client-side check is a convenience only.
*   **And** posts that have already been processed are visually disabled and cannot be selected, using each post's `isExtracted` field from the `postsByAccount` query (Story 5.1a).

**Depends on:** Story 5.1a.

### Story 5.4: Inactive account warning

**As a** user,
**I want** to see a warning for my subscribed accounts that have become inactive,
**So that** I can manage my subscriptions effectively.

**Acceptance Criteria:**

*   **Given** I am on the "Manual Post Selection" screen,
*   **When** a subscribed account has not published any posts within a configurable period (e.g., 30 days), read via the `isInactive` field on `mySubscriptions` (Story 3.2, extended by Story 5.1a),
*   **Then** a warning icon is displayed on the account's tab.
*   **And** the tab's content shows a warning message and a button to remove the inactive subscription, which calls the `removeSubscription` mutation (Story 3.2) — not a direct database write from `apps/web`.

**Depends on:** Story 5.1a.

### Story 5.4a: Distinguish inactive, in-progress, and never-scraped account states

**As a** user,
**I want** the Manual Post Selection screen to tell a genuinely-inactive account apart from one that has never been scraped yet or is being scraped right now,
**So that** I'm never told to remove a subscription that simply hasn't had its first scrape completed, or that is actively being refreshed.

**Acceptance Criteria:**

*   **Given** the `Subscription.isInactive` resolver (Story 5.4/5.1a) currently returns `true` whenever an account has zero posts, regardless of whether a scrape has ever run,
*   **When** the resolver is evaluated for an account whose `SocialMediaAccountProfile.lastScrapedAt` (Story 3.4) is `null` (no scrape has ever completed) or whose `SocialMediaAccountProfile.isScrapeInProgress` (Story 5.6) is `true`,
*   **Then** `isInactive` returns `false` for that account — the existing 30-day-no-post rule only fires once at least one scrape has actually completed and none is currently in flight; no new GraphQL field is added, this is a resolver logic fix.
*   **And** when a subscription's account has `isScrapeInProgress: true`, its tab shows a distinct in-progress badge (a neutral, non-alarming icon distinct from the existing `AlertCircle` "Inactive Account" and `Clock` "Pending Review" icons already used on this same tab bar) with a tooltip conveying a scrape is under way — this takes priority over the never-scraped state below when both would otherwise apply (e.g. right after a first scrape is triggered).
*   **And** when a subscription's account has `lastScrapedAt: null` and is not currently `isScrapeInProgress`, its tab shows a distinct never-scraped badge (a different neutral icon from the in-progress badge and from every existing tab-badge icon) with a tooltip conveying no scrape has run yet.
*   **And** neither the in-progress nor the never-scraped badge is accompanied by the "remove this inactive subscription" banner or CTA — that banner continues to render only when `isInactive` is `true` (unchanged condition, now correctly scoped by the fix above).
*   **And** all new copy (both badge tooltips) is sourced through `next-intl`'s existing `ManualPostSelectionPage` namespace, present in both `en` and `id` — the in-progress badge reuses the existing `scrapeInProgressLabel` string (Story 5.6) rather than adding a duplicate key with identical meaning.

**Note:** Sourced from backlog item `IDEA-010` ("Post Selection: distinguish genuinely-inactive account from scrape-run-in-progress or never-run"), disposed `promote` (standalone, `m` effort) by the 2026-09-11 epic-formation pass (`epic-formation/formation-2026-09-11.md` §2, §5) after being checked against IDEA-009 and found not to share a capability. Lettered `5.4a` (not a new whole-number story) because it is a direct correction/extension of Story 5.4's own `isInactive` computation, reusing Story 5.6's `isScrapeInProgress` mechanism (both already shipped) rather than adding any new backend capability — not a Gate-1/2/3-produced prerequisite; this story's own Gate 1/2/3 pass (run fresh via `bmad-create-story`, since Story 5.6 postdates `epic-5-readiness.md`'s 2026-08-12 sweep) found no gap on any of the three gates and confirmed the UI change builds inline into the existing `posts-select-content.tsx` tab bar, no new `packages/ui` component. The exact visual treatment of the two new badges (icon choice, whether either merits its own banner) was an open UX question with no existing `EXPERIENCE.md` precedent, resolved via `AskUserQuestion` during this story's own creation in favor of a fully distinct badge per state (see the story file's Dev Notes for the resolved design).

**Depends on:** Story 5.1a, Story 5.4, Story 5.6.

### Story 5.5: Integrate manual post selection into the getting started wizard

**As a** new user,
**I want** to be prompted to select posts for extraction immediately after subscribing to new accounts in the getting started wizard,
**So that** I can get events into my feed right away.

**Acceptance Criteria:**

*   **Given** I am in the getting started wizard,
*   **And** I have just added a new subscription,
*   **When** I complete the subscription step,
*   **Then** I am taken to the "Manual Post Selection" screen.
*   **And** the tab for the newly added subscription is automatically activated, using the `isNewlyAdded` flag surfaced by the `mySubscriptions` query (Story 3.2, extended by Story 5.1a); the flag is cleared via `markSubscriptionViewed` (Story 5.1a) once the tab is opened.

**Depends on:** Story 3.2, Story 5.1a.

### Story 5.6: On-demand scraping trigger for manual post selection

**As a** user on the Manual Post Selection screen,
**I want** a "Scrape Posts" button that checks a subscribed account for new posts right now, instead of waiting for the once-daily batch,
**So that** I'm not stuck looking at an empty or stale post list for an account I specifically came here to extract events from.

**Acceptance Criteria:**

*   **Given** I am on the "Manual Post Selection" screen (`/posts/select`) viewing a subscribed account's tab,
*   **When** the active account has zero posts ever scraped,
*   **Then** I see a "Scrape Posts" call-to-action in the empty state, and clicking it triggers the same initial-scrape cascade Story 3.1/3.2's subscribe flow already uses for a brand-new account (Apify async trigger → Bright Data async trigger fallback (Instagram) → SQS enqueue fallback), extracted into a shared `triggerScrapeForAccount` function so it is not duplicated.
*   **And**, when the active account already has posts, a persistent "Scrape Posts" control (near the tab bar) triggers the same cascade, but scoped to only posts newer than that account's most recent scraped post (`MAX(posts.publishedAt)`), not a full re-scrape.
*   **And** both branches are decided and executed server-side by a new `triggerAccountScrape(accountId: ID!): TriggerAccountScrapeResult!` mutation (Story 5.1a's GraphQL layer is extended, not rebuilt) — scoped so a caller can only trigger a scrape for an account they hold an active subscription to, mirroring `postsByAccount`'s existing ownership check.
*   **And** while a triggered scrape is still in flight for that account (a new server-computed `SocialMediaAccountProfile.isScrapeInProgress` field, derived from a new `scrapeTriggeredAt` timestamp vs. the existing `lastScrapedAt`), the "Scrape Posts" control is disabled with a label explaining why, and the mutation itself rejects a redundant trigger server-side (`SCRAPE_ALREADY_IN_PROGRESS`) rather than relying on the disabled button alone.
*   **And** the page polls for completion (bounded, ~60s) and automatically refetches the account's posts as soon as `isScrapeInProgress` clears, rather than requiring a manual page reload; on timeout it stops polling and shows a "still processing" message instead of polling forever.
*   **And** if the shared Apify/Bright Data provider capacity is exhausted, the mutation surfaces the existing `SCRAPER_CAPACITY_EXCEEDED` error code (Story 3.4/3.2's existing pattern) rather than a new error shape.

**Note (2026-08-19, added via `bmad-create-story` at user request):** This story postdates `epic-5-readiness.md`'s 2026-08-12 sweep (`stories_covered: 5.1-5.5` only) and was not anticipated by it — Gate 1/2/3 were run fresh rather than cited from the sweep, per the project's lightweight escape-hatch guard. All three: **no gap** (see the story file's Architecture & UX Gate Findings for the full Winston/Freya verdicts) — this reuses 100% of the scraping infrastructure Stories 3.4/3.4a/3.4d/3.4f already built (no new external service, queue, Lambda, or webhook route), and the UI is a single low-complexity control with no second consumer, built inline rather than split into `packages/ui`. The trigger cascade currently inlined once in `subscribeToAccount` (Story 3.1a) is extracted into a shared `triggerScrapeForAccount` function so this story's mutation and the existing subscribe-time trigger share one implementation instead of duplicating it.

**Depends on:** Story 5.1a, Story 5.1, Story 5.2, Story 3.3a, Story 3.4, Story 3.4a.

### Epic 6: Community Voting and Embeddable Distribution

Users who can't or don't want to provide a BYOK API key can still register demand for a social media account, and any site can embed FestDaily's event discovery as a public widget.
**FRs covered:** FR69, FR70, FR71, FR72, FR73, FR74, FR75, FR76, FR77, FR78, FR79, FR80, FR81, FR82, FR83, FR84, FR85, FR86, FR87, FR88

### Story 6.1a: Build the account-vote backend GraphQL API layer

**As a** developer,
**I want** an `account_votes` table plus GraphQL mutations/queries for casting, withdrawing, ranking, and autocomplete-suggesting voted social media accounts — including the account-creation path for a not-yet-profiled account,
**So that** Stories 6.1-6.4 read and write vote data through the backend API instead of the frontend querying the database or scraper adapters directly.

**Acceptance Criteria:**

*   **Given** Story 0.17's auth context, Story 3.1a's `social_media_account_profiles`/`subscriptions` tables, and Story 3.3c's `ScraperAdapter` interface (amended below to add `lookupAccountProfile`) exist, **when** the migration script runs, **then** an `account_votes` table (PRD §4.15) is created: `id` (uuid pk), `user_id` (FK to users), `account_id` (FK to `social_media_account_profiles`), `created_at`, `deleted_at` (nullable, AD-8), unique on (`user_id`, `account_id`) — re-voting after a withdrawal clears `deleted_at` on the existing row rather than inserting a new one, per PRD §4.15.
*   **And** a `castVote(input: CastVoteInput!): AccountVote!` mutation is exposed, scoped to `context.user` via `requireAuth` (Story 0.17). `CastVoteInput` accepts either an existing `accountId` (uuid) or a `{ platform, handleOrUrl }` pair for a not-yet-profiled account. For the latter path, the resolver: (a) confirms `platform` is scrapeable via Story 3.3c's registry — a local membership check, no adapter call; (b) calls Story 3.3c's (amended) `ScraperAdapter.lookupAccountProfile(platform, handleOrUrl)` to fetch the platform-native `accountId`/`displayName`/`username` (existence-check + public metadata only — never a post scrape or AI extraction, PRD §3.13); (c) passes the result through Story 3.1a's existing lookup-or-create logic to get-or-create the `social_media_account_profiles` row (matched by `platform`+`accountId`, never by handle text); (d) inserts/reactivates the caller's `account_votes` row against that profile's internal `id`. An unscrapeable platform or a failed lookup (account doesn't exist on the platform) returns a `GraphQLError` (`BAD_REQUEST`) rather than creating a placeholder profile.
*   **And** re-casting a vote for an account the caller already actively voted for is a no-op returning the existing `AccountVote` (idempotent), not a duplicate-key error.
*   **And** a `withdrawVote(id: ID!, action: SoftDeleteAction!): AccountVote!` mutation (AD-8 rule 4 shape) soft-deletes the caller's own vote — ownership is verified against `context.user`, never a client-supplied user ID — and an attempt to withdraw an already-withdrawn vote throws `INVALID_STATE_TRANSITION`, matching `removeSubscription`/`deleteApiKey` precedent.
*   **And** a `rankedVoteAccounts(nearMe: Boolean, locationPreferenceId: ID): [RankedAccountVote!]!` query returns every voted account ordered by active (non-soft-deleted) vote count descending, each entry carrying the account's `SocialMediaAccountProfile` fields and its vote count; accounts with at least one active `Subscription` (any tier, `activeOnly(subscriptions)`, Story 0.22) are excluded from the ranking (PRD §3.13 "Leaving the Vote List" / FR76) — this is a **read-time filter** joining `subscriptions`, not a write-time side effect on Story 3.1/3.2's `subscribeToAccount`/`removeSubscription` mutations, which remain unchanged.
*   **And** when `nearMe: true` and `locationPreferenceId` references one of the caller's own active `UserLocationPreference` rows (Story 2.3a, ownership-checked), the ranking is re-weighted to favor accounts with more votes from users whose own saved location is geographically close to the caller's, using the same `ST_DWithin`/haversine distance technique already established for AD-1's `withinRadius` operator (Story 2.5a) — reused directly in this hand-written query, not via the Unified Query DSL, since `AccountVote` is not an event-query resource. No voter's location is ever returned or attributable to a specific account in the response — only the resulting weighted order.
*   **And** a `voteRegionBreakdown(accountId: ID!): [RegionVoteBucket!]!` query returns that account's active voters bucketed by city/province (never raw coordinates), each bucket carrying a `label` and `voterCount`; any bucket with fewer than 5 distinct voters is **omitted from the response entirely** (never returned with a suppressed/zeroed count) rather than filtered client-side, so a small bucket's near-identifiable count never leaves the backend, per NFR26. Bucketing a voter's `UserLocationPreference` into a city/province label is resolved via a new `resolveAdminRegion(coordinates): { city, province }` export added to Story 0.16's Geolocation adapter, which extracts the city/state fields already present in Geoapify's cached geocode response (`geolocation_cache.result`, Story 0.16) rather than issuing a new external API call for a location already resolved once — scoped as an AC here rather than its own story since this story is its only consumer and the change is small/additive on an already-`review`-status adapter, mirroring the size/precedent of Story 2.4b's single-AC extension of the same adapter.
*   **And** a `votedAccountSuggestions(query: String): [RankedAccountVote!]!` query returns active, not-yet-subscribed voted accounts (same exclusion rule as `rankedVoteAccounts`) matching a partial `platform`/`username`/`displayName` search, ordered by vote count — this is the query Story 6.4's subscribe-form autocomplete consumes, `requireAuth`-scoped since it's only reachable from within the authenticated subscribe flow.
*   **And** no package outside `apps/backend` writes to `account_votes` or calls `ScraperAdapter.lookupAccountProfile` directly.

**Note:** Classified as a shared data-ownership gap by the Epic 6 readiness sweep (`bmad-epic-readiness-check`) — Gate 1 found none of Stories 6.1-6.4 had a backend API layer, mirroring the Story 2.1a/3.1a/4.1a/5.1a precedent of splitting a consolidated backend-layer story ahead of an epic's first feature area. Positioned as the first story in Epic 6, before Story 6.1 (first consumer). The `lookupAccountProfile` adapter method it depends on is a Gate 3 cross-epic-reuse finding — see the accompanying Amendment to Story 3.3c and `epic-readiness/epic-6-readiness.md` for the full analysis (the same capability was already flagged as needed-but-unbuilt by Story 3.4's 2026-08-07 Forward note, for Story 3.1/3.2's subscribe forms).

**Depends on:** Story 0.8, Story 0.16, Story 0.17, Story 0.22, Story 2.3a, Story 2.5a, Story 3.1a, Story 3.3c (amended), Story 3.4 (≥1 concrete `lookupAccountProfile` implementation).

### Story 6.1: Vote for a social media account

**As a** user,
**I want** to cast a vote for a social media account I'd like to see subscribed — either an existing entry or one I add myself,
**So that** I can register demand for it even without a BYOK Gemini API key.

**Acceptance Criteria:**

*   **Given** I am authenticated and viewing the ranked vote list (Story 6.2),
*   **When** I vote for an existing account,
*   **Then** my vote is recorded via the `castVote` mutation (Story 6.1a) and the account's rank updates to reflect the new count.
*   **And** when I instead enter a new account not yet in the system (selecting its platform and providing its handle/URL),
*   **Then** `castVote` (Story 6.1a) validates the platform against the scraper adapter registry (Story 3.3c), resolves the account's `accountId`/`displayName`/`username` via the registry's `lookupAccountProfile` method (Story 3.3c amendment, Story 3.4's concrete implementation) — never from placeholder handle text — and creates the `SocialMediaAccountProfile` record my vote is recorded against.
*   **And** if the platform is unsupported or the account can't be found on the platform, I see an error and no vote/profile is created.
*   **And** re-voting for an account I've already actively voted for does not create a duplicate vote or error — it's a no-op.
*   **And** casting a vote does not require or consume any BYOK API key quota.

**Depends on:** Story 6.1a.

### Story 6.2: View the ranked vote list

**As a** user,
**I want** to see social media accounts ranked by vote count, optionally weighted toward accounts popular near me,
**So that** I can see what's currently in demand.

**Acceptance Criteria:**

*   **Given** I navigate to the vote list,
*   **When** the page loads,
*   **Then** I see every voted, not-yet-subscribed account ranked by vote count descending, fetched via `rankedVoteAccounts` (Story 6.1a).
*   **And** I can toggle a "Near Me" view, which re-weights the ranking using one of my saved locations (Story 2.3a), without ever displaying or persisting any voter's individual location (PRD §3.13, NFR26).
*   **And** a per-account region breakdown, when I open it, shows vote counts bucketed by city/province (`voteRegionBreakdown`, Story 6.1a); any region with fewer than 5 distinct voters is simply absent from the results, not shown as a small/zeroed count.
*   **And** an account is not shown in this list once any user has an active subscription to it (Story 3.1/3.2) — it becomes visible again if that subscription is later removed, with its prior vote count intact.

**Depends on:** Story 6.1a.

### Story 6.3: Withdraw a vote

**As a** user,
**I want** to withdraw a vote I previously cast,
**So that** I can change my mind about which accounts I'm registering demand for.

**Acceptance Criteria:**

*   **Given** I have an active vote for an account,
*   **When** I choose to withdraw it,
*   **Then** `withdrawVote` (Story 6.1a) soft-deletes my vote (AD-8) and the account's rank decrements accordingly.
*   **And** attempting to withdraw an already-withdrawn vote returns an `INVALID_STATE_TRANSITION` error rather than silently no-op'ing.
*   **And** I can re-vote for the same account afterward (Story 6.1), which reactivates my existing vote row rather than creating a new one.

**Depends on:** Story 6.1a.

### Story 6.4: Autocomplete voted accounts when subscribing

**As a** user,
**I want** voted accounts to appear as suggestions when I'm adding a BYOK subscription,
**So that** I can easily subscribe to an account that's already in demand.

**Acceptance Criteria:**

*   **Given** I have at least one Gemini API key and am on the subscribe form (Story 3.1/3.2),
*   **When** I start typing a platform/handle/display name,
*   **Then** I see matching, not-yet-subscribed voted accounts as ranked suggestions, fetched via `votedAccountSuggestions` (Story 6.1a).
*   **And** selecting a suggestion pre-fills the subscribe form with that account's known details rather than requiring me to re-enter them.
*   **And** subscribing to a suggested account still goes through the existing `subscribeToAccount` mutation (Story 3.1/3.2) unchanged — this story only adds a suggestion source to an existing form, it does not alter how a subscription is created.

**Note:** This story reopens Story 3.1/3.2's subscribe form UI, which is already `review`/`ready-for-dev` — flagged by the Epic 6 readiness sweep as a real sequencing risk. Confirm Story 3.1/3.2's current status before starting this story.

**Depends on:** Story 6.1a, Story 3.1, Story 3.2.

### Story 6.5a: Build the widget-config backend GraphQL API layer

**As a** developer,
**I want** a `widgets` table plus GraphQL mutations to create/update/delete a widget configuration and a public query to read one for rendering,
**So that** a widget is a persisted, independently-editable entity with a stable id — not filters serialized into a URL — and Story 6.6a's `embed_domains` table has a table to reference instead of hanging a whitelist off the owning user directly.

**Acceptance Criteria:**

*   **Given** Story 0.17's auth context exists, **when** the migration script runs, **then** a `widgets` table (PRD §4.16) is created: `id` (uuid pk), `owner_user_id` (FK to users), `filters` (jsonb — the same filter shape the main discovery page's query params already express, Sections 3.1/3.5/3.7), `display_mode` (enum: `CARD`/`CALENDAR`), `theme` (enum: `DARK`/`LIGHT`), `created_at`, `deleted_at` (nullable, AD-8).
*   **And** a `createWidget(input: CreateWidgetInput!): Widget!` mutation is exposed, scoped to `context.user` via `requireAuth` — `filters` is validated (AJV) against the same filter shape the main discovery Unified Query DSL (AD-1) accepts, rejecting anything that wouldn't also be a valid discovery-page query.
*   **And** an `updateWidget(id: ID!, input: UpdateWidgetInput!): Widget!` mutation lets the owner change `filters`/`displayMode`/`theme` on an existing widget — ownership verified against `context.user` — and the change is reflected the next time the widget route (Story 6.7) is requested, with no action required from any site that already embedded it (PRD §3.14 "Editing a widget's configuration later updates every embed of it automatically").
*   **And** a `deleteWidget(id: ID!, action: SoftDeleteAction!): Widget!` mutation (AD-8 rule 4 shape) soft-deletes a widget the caller owns, with the same `INVALID_STATE_TRANSITION` handling as `removeSubscription`/`deleteApiKey` for an already-deleted widget.
*   **And** a `myWidgets` query returns the caller's active widgets for the generator screen (Story 6.5) and domain-management screen (Story 6.6).
*   **And** a **public, unauthenticated** `widgetById(id: ID!): Widget!` query returns an active widget's `filters`/`displayMode`/`theme` for the widget route (Story 6.7) to render — returns a "not found"-shaped result (not an error leaking existence/ownership details) for a soft-deleted or unknown id.
*   **And** no package outside `apps/backend` writes to `widgets` or reads it to decide what to render — Story 6.7's page reaches this data exclusively through `widgetById`.

**Note:** Added during PRD review (post-Epic-6-readiness-sweep) when the widget model changed from stateless query-param filters to a persisted entity — this is the shared data-ownership gap that decision creates: both Story 6.5 (the generator, writes) and Story 6.6a's `embed_domains` (which now FKs `widgetId` instead of `ownerUserId`) and Story 6.7 (reads for rendering) need a `widgets` table that no story built. Positioned before Story 6.5, the first consumer, mirroring the Story 2.1a/3.1a/4.1a/5.1a/6.1a/6.6a precedent.

**Depends on:** Story 0.8, Story 0.17, Story 0.22.

### Story 6.5: Configure and generate a widget embed

**As a** registered user,
**I want** to create and edit a widget by filters, display mode, and theme, and get a ready-to-use embed snippet,
**So that** I can embed FestDaily's event discovery on another site and update it later without re-embedding anywhere.

**Acceptance Criteria:**

*   **Given** I am on the embed generator screen,
*   **When** I choose any combination of filters (social media account, event type, category, keyword, location/coordinates + radius — Sections 3.1/3.5/3.7 filters), a display mode (card or calendar), and a theme (dark or light), and save,
*   **Then** a `Widget` is created via `createWidget` (Story 6.5a) and I see a live preview of the resulting widget.
*   **And** I can return later and edit any of my widgets (`myWidgets`/`updateWidget`, Story 6.5a) — the change takes effect on every existing embed of it without me having to re-paste anything anywhere.
*   **And** I receive two embed forms for a saved widget: (1) a **script + placeholder snippet** — `<div data-festdaily-widget-id="{id}"></div>` plus one shared `<script async src=".../embed.js"></script>` — presented as the recommended option; and (2) a **raw iframe URL** (`.../widget/{id}`) as a fallback for embedding contexts that strip `<script>` tags but allow iframes.
*   **And** `embed.js` (served as a static asset) waits for the DOM to be ready, then finds every element on the page carrying `data-festdaily-widget-id` (`querySelectorAll`, not a single lookup — supporting multiple different widgets embedded on one page from a single script include) and inserts an iframe pointing at `.../widget/{id}` into each, wiring up the `postMessage` height-reporting handshake (Story 6.7) so the iframe auto-resizes without the embedder writing any listener code themselves.
*   **And** generating a widget and its snippet does not require me to have already registered an embedding domain pattern (Story 6.6) for it — domain registration is enforced at render time (Story 6.7a), not at generation time, so I can build and preview a widget before deciding where to allow it.

**Depends on:** Story 6.5a.

### Story 6.6a: Build the embed-domain backend GraphQL API layer

**As a** developer,
**I want** an `embed_domains` table, scoped per-widget rather than per-owner, plus GraphQL mutations to register/deregister a domain pattern (validated against a Public Suffix List) and a public query to check whether a given widget may be embedded from a given origin,
**So that** Story 6.6's domain-management screen and Story 6.7a's widget CSP middleware both read/write embed-domain data through the backend API instead of the frontend (or Next.js Middleware) touching the database directly, and each widget carries independent embedding restrictions rather than sharing one whitelist across everything an owner creates.

**Acceptance Criteria:**

*   **Given** Story 6.5a's `widgets` table exists, **when** the migration script runs, **then** an `embed_domains` table (PRD §4.17) is created: `id` (uuid pk), `widget_id` (FK to `widgets`), `pattern` (text, not null), `created_at`, `deleted_at` (nullable, AD-8) — no `owner_user_id` column; ownership for management purposes flows through `widgets.owner_user_id` via the `widget_id` FK, matching PRD §4.17.
*   **And** a `registerEmbedDomain(widgetId: ID!, pattern: String!): EmbedDomain!` mutation is exposed, scoped to `context.user` via `requireAuth` — ownership of `widgetId` is verified against `context.user` before any write. `pattern` must be either an exact hostname or a wildcard of the exact shape `*.<hostname>` (rejected otherwise); both forms are normalized (lowercased, scheme/path/trailing-slash stripped) server-side before storage. When `pattern` is a wildcard, its suffix (everything after `*.`) is checked against a Public Suffix List (the `tldts` package — actively maintained, ships PSL data, no external API call per check) and the mutation throws a `GraphQLError` (`BAD_REQUEST`, with a message naming the offending suffix) if the suffix is itself a public suffix or one level above it (e.g. rejects `*.vercel.app`, `*.github.io`, `*.co.uk`) — this is the check that prevents whitelisting every unrelated tenant on a shared-hosting platform. Exact-hostname patterns (including `localhost:<port>` style dev entries) are never subject to the PSL check, since they don't expand to cover anything beyond themselves.
*   **And** a `deregisterEmbedDomain(id: ID!, action: SoftDeleteAction!): EmbedDomain!` mutation (AD-8 rule 4 shape) soft-deletes a pattern belonging to a widget the caller owns — ownership verified against `context.user` via the pattern's `widget_id`, never a client-supplied user ID — with the same `INVALID_STATE_TRANSITION` handling as `removeSubscription`/`deleteApiKey` for an already-deregistered pattern.
*   **And** an `embedDomainsForWidget(widgetId: ID!)` query returns a caller-owned widget's active (`activeOnly(table)`, Story 0.22) registered patterns for Story 6.6's management screen — ownership-scoped, not a global list.
*   **And** a **public, unauthenticated** `isOriginAllowedForWidget(widgetId: ID!, origin: String!): Boolean!` query normalizes `origin` to a bare hostname the same way `registerEmbedDomain` does, then returns whether that hostname matches any of the given widget's active patterns — an exact match against an exact-hostname pattern, or a suffix match (`origin` ends with the pattern's hostname, on a label boundary — i.e. `sub.acmecorp.com` matches `*.acmecorp.com` but `evilacmecorp.com` does not) against a wildcard pattern. This is the sole read Story 6.7a's widget CSP middleware calls; it never returns which patterns are registered or who registered them, only a boolean, since it is reachable by any unauthenticated request.
*   **And** `isOriginAllowedForWidget` carries negligible additional query-cost risk under the project-wide GraphQL depth/complexity limits (Story 0.8) despite being public, since it takes no nested selection.
*   **And** no package outside `apps/backend` writes to `embed_domains`, imports the PSL library, or reads this data to make a framing/security decision — Story 6.7a's middleware reaches it exclusively through `isOriginAllowedForWidget`, never a direct database query from `apps/web`.

**Note:** Classified as a shared data-ownership gap by the Epic 6 readiness sweep — Gate 1 found Story 6.6 (register/manage domains) and Story 6.7 (public widget page, via its CSP enforcement) both need `EmbedDomain` data, but no story builds the table or its API surface. Positioned before Story 6.6, the first consumer, mirroring the Story 2.1a/3.1a/4.1a/5.1a/6.1a precedent — split from Story 6.1a rather than combined with it, since `AccountVote` and `EmbedDomain` are unrelated data domains with disjoint consumer story sets (6.1-6.4 vs. 6.6-6.7) and disjoint technical shapes (authenticated CRUD+ranking vs. a public boolean check consumed from Next.js Middleware, not a React data-fetching hook) — bundling them would repeat the exact "two unrelated concerns forced into one story" failure this gate exists to prevent. Mirrors Epic 4's precedent of splitting backend-layer stories by data domain (4.1a/4.3a/4.4a) rather than one-per-epic.

**Amendment (PRD review, post-sweep):** Rescoped from per-owner (`ownerUserId` on `EmbedDomain` directly) to per-widget (`widgetId` FK into the new Story 6.5a `widgets` table), and domain matching changed from implicit subdomain inclusion to explicit wildcard patterns with Public Suffix List validation — see PRD §3.14/§4.17 for the full rationale (prevents one widget's whitelist bleeding into another's, and prevents whitelisting shared-hosting domains like `*.vercel.app`). `isEmbedDomainAllowed(domain)` renamed `isOriginAllowedForWidget(widgetId, origin)` accordingly — the check is now "may *this* widget render on this origin," not a global per-owner check.

**Depends on:** Story 0.8, Story 0.17, Story 0.22, Story 6.5a.

### Story 6.6: Register and manage embed domains

**As a** registered user,
**I want** to register the domain pattern(s) a specific widget of mine is allowed to be embedded on, and deregister ones I no longer use,
**So that** I control where each of my widgets is allowed to render, independently of any other widget I own.

**Acceptance Criteria:**

*   **Given** I am on a widget's domain management screen (reached from that widget in Story 6.5's generator — this is per-widget, not a single account-wide list),
*   **When** I register a new pattern — either an exact hostname or an explicit `*.hostname` wildcard,
*   **Then** it's saved via `registerEmbedDomain` (Story 6.6a) and appears in this widget's pattern list, normalized to a canonical form.
*   **And** if I submit a wildcard pattern that the backend rejects as covering a shared-hosting/public-suffix domain, I see a clear error naming the problem rather than a generic failure.
*   **And** I can deregister a pattern on this widget, which calls `deregisterEmbedDomain` (Story 6.6a, soft-delete, AD-8) and immediately revokes that pattern's embedding access for this widget only (Story 6.7a reads this on every widget request) — it has no effect on any other widget I own.
*   **And** I only ever see and manage patterns on widgets I own myself (`embedDomainsForWidget`, Story 6.6a, ownership-checked) — never another user's widget.

**Depends on:** Story 6.6a, Story 6.5a.

### Story 6.7a: Build the widget's dynamic frame-ancestors CSP middleware

**As a** developer,
**I want** `apps/web`'s existing Next.js Middleware extended to detect requests to the widget route and set a per-request `Content-Security-Policy: frame-ancestors` header scoped to that request's registered embedding domain, composed alongside (not replacing) the existing next-intl locale-routing middleware,
**So that** Story 6.7's public widget page can actually be embedded only by domains registered via Story 6.6, without any other route in the app inheriting a relaxed or dynamic framing policy.

**Acceptance Criteria:**

*   **Given** `apps/web/middleware.ts` currently runs only `next-intl`'s `createMiddleware(routing)` against a matcher excluding `api`/`_next`/`_vercel`/static-asset paths, **when** this story ships, **then** the matcher/handler is extended (not replaced) so that requests matching the widget route (`/[locale]/widget/[widgetId]`) run an additional, widget-specific step before or after the existing next-intl step, and all other routes' behavior is provably unchanged (existing locale-routing tests continue passing unmodified).
*   **And** for a widget-route request, the middleware extracts `widgetId` from the request path, reads the requesting page's `Origin` header (falling back to parsing `Referer` when `Origin` is absent), and calls the backend's `isOriginAllowedForWidget(widgetId, origin)` query (Story 6.6a) via an edge-compatible `fetch` to the GraphQL endpoint — this is the one sanctioned way this middleware learns which patterns are registered for *this specific widget*; it never queries the database directly (Gate 1) and never bundles/imports `apps/backend`'s Drizzle layer into `apps/web`.
*   **And** when the calling domain is registered and active, the response sets `Content-Security-Policy: frame-ancestors https://<domain>` (or omits/uses `'none'` when no `Origin`/`Referer` is present, e.g. a direct navigation to the widget URL, which is allowed to render standalone but not to be framed by an unlisted origin) — scoped via the response object this middleware step returns, never mutating global response headers applied to non-widget routes.
*   **And** when the calling domain is not registered (or the backend call fails/times out), the response sets `Content-Security-Policy: frame-ancestors 'none'` — a fail-closed default, so a backend outage narrows embedding access rather than silently widening it.
*   **And** every non-widget route's response is verified (integration test) to carry no `frame-ancestors` header from this mechanism at all — this story's change is provably isolated to the widget route, per the PRD's Security NFR ("the rest of the application's framing protection is unaffected").
*   **And** the backend call's failure characteristics are covered by a test asserting the fail-closed behavior under a simulated backend timeout/error.

**Note:** Classified as a Gate 1 finding by the Epic 6 readiness sweep, scoped as a single-story architecture split rather than an Epic 0 foundation — no other route or epic in this codebase has, or is expected to have, a per-request, DB-state-driven dynamic security-header requirement (the rest of the app's framing/CSP posture is static, per PRD §5 Security), so this does not clear Gate 3's ≥2-independent-consumers reuse bar the way Stories 0.13/0.15/0.16/0.17 did — it stays Epic-6-scoped. Still split into its own story (rather than folded into Story 6.7's page-building AC) because it is genuinely new infrastructure for this codebase (`apps/web/middleware.ts` today is a pure, local, zero-network-call locale router) and because Next.js supports exactly one middleware file per app, meaning this change necessarily touches and must compose cleanly with already-shipped next-intl routing logic. Positioned immediately before Story 6.7, its sole consumer.

**Depends on:** Story 6.6a, Story 6.5a.

### Story 6.7: Public widget rendering page

**As a** site visitor,
**I want** to see FestDaily events rendered inside an embedded widget on the site I'm visiting,
**So that** I can discover events without leaving that site.

**Acceptance Criteria:**

*   **Given** a widget embedded via Story 6.5's script+placeholder snippet (or its raw-iframe fallback) is loaded on a domain registered for that widget (Story 6.6, enforced by Story 6.7a's middleware),
*   **When** the `/widget/{widgetId}` route loads,
*   **Then** it fetches the widget's persisted configuration via the public `widgetById` query (Story 6.5a) and renders that filter combination using the existing `EventListView` (card mode, Story 1.3d) or `WeeklyCalendarView` (calendar mode, Story 1.3g) components as-is, in the widget's configured dark/light theme, with a fully transparent background — the page reads its config from `widgetId`, not from its own URL query parameters.
*   **And** an unknown or soft-deleted `widgetId` renders an empty/removed state, not an error page or a leak of whether the id ever existed.
*   **And** clicking an event does not open a detail view or navigate away — the only interaction available is adding it to my own calendar via one-way `.ics` export (Story 2.1b).
*   **And** a small "Powered by FestDaily" button is always visible and opens the main FestDaily app.
*   **And** the page posts its rendered content height to the parent frame via `postMessage` on load and on any subsequent height change — this is the message Story 6.5's `embed.js` listens for to auto-size the iframe it created; a visitor using the raw-iframe fallback snippet must wire this listener themselves.
*   **And** when loaded from a domain not registered for this `widgetId` (or not currently active), the request is refused per Story 6.7a's fail-closed CSP middleware — this page itself performs no separate domain check, since enforcement happens at the HTTP layer before this page's content is ever requested cross-origin.

**Depends on:** Story 6.5a, Story 6.6a, Story 6.7a, Story 1.3d, Story 1.3g, Story 2.1b.

### Epic 7: AI Prompt-Based Custom Event Filter

A user with a saved Gemini API key can describe what they're looking for in a free-text prompt and immediately see matching Discovery results, as a faster alternative to FilterHub's manual controls.
**FRs covered:** FR98, FR99, FR100, FR101, FR102, FR103

### Story 7.1a: Build the shared EventFilterInput query layer

**As a** developer,
**I want** a single typed `EventFilterInput` GraphQL input (Section 4.18) that FilterHub's manual controls, the Embeddable Widget, and AI Event Filters all resolve to, with the events query condition builder extended to translate every field on it,
**So that** Story 7.2a's AI-resolved filters and the Widget's persisted filter combination both apply through the exact same, single query path Discovery already uses — not a second, divergent filter mechanism.

**Acceptance Criteria:**

*   **Given** `events.graphql`'s existing `EventsQueryCondition`/Unified Query DSL and `resolvers.ts`'s `buildEventsQueryCondition`/`fieldMap` (Story 1.3a, extended by Stories 1.5, 2.5a, and the hashtag-search amendment, FR97) already implement most of `EventFilterInput`'s fields (`accountId`→FR30-style account scoping, `types`/`categories`→Story 1.5, `keyword`→FR2/FR97, `location.coordinates`+`radiusMeters`→Story 2.5a's geo-distance condition),
*   **When** the new `EventFilterInput` GraphQL input type (with `DateRangeFilter`, `LocationFilter`, and the `DateAnchor`/`DateOffsetUnit`/`DayOfWeek` enums, Section 4.18) is added,
*   **Then** the query resolver accepts it as a single structured argument (in addition to, not replacing, the existing flat DSL args other callers already depend on) and `buildEventsQueryCondition` gains three genuinely new translations: `dateRange` (an anchor+offset expression, e.g. `{THIS_WEEK, +1, WEEK}`, resolved against the current server date into a concrete start/end range at query time — never stored or matched as a frozen date) composed with `dayOfWeek` via AND when both are present; `location.adminArea` (an exact/normalized match against `LocationDetails.adminArea`, Section 4.3, mutually exclusive with `location.coordinates`/`radiusMeters` — the resolver rejects a request setting both); and `venueType`/`isFree` (exact-match conditions against `LocationDetails.venueType` and `Schedule.ticketPrice` respectively, following the existing exact-match pattern the hashtag-search amendment (FR97) established rather than a new query mechanism).
*   **And** `widgets.graphql`'s `Widget.filters` field (currently untyped `JSON!`, Story 6.5a) is migrated to `EventFilterInput!` — the underlying storage stays JSONB (no new column), but the GraphQL layer now validates and types it, and Story 6.7's public widget page resolves it through this same translation instead of ad hoc JSON access.
*   **And** an `EventFilterInput` with every field omitted resolves to the existing default unfiltered condition (Section 3.5) — no behavior change for a caller that passes none of the new fields.
*   **And** existing Discovery/Feed/Widget query behavior is unchanged for every case already covered by tests today (verified by the existing test suites passing unmodified).

**Note:** Positioned as the prerequisite plumbing for both Story 7.2a (AI-resolved filters) and the Widget migration, per this project's established backend-layer-first story-splitting convention (mirrors Stories 6.1a/6.5a/6.6a). Classified as Epic-7-scoped despite touching Epic 6's `Widget` entity, since `EventFilterInput` itself is defined by and introduced for this epic (PRD §4.18) — the Widget migration is a consumer update, not new Widget capability, matching the cross-epic-amendment precedent already used for Story 3.3c's `lookupAccountProfile` (Epic 6 readiness sweep) and Story 3.4m's location-inference amendments.

**Depends on:** Story 1.3a, Story 1.5, Story 2.5a, Story 6.5a.

### Story 7.2a: Build the AI Event Filter backend GraphQL API layer

**As a** developer,
**I want** a new `ai_event_filters` table plus a synchronous `resolvePromptToEventFilter` mutation and CRUD for saved filters,
**So that** Story 7.4's prompt overlay and Story 7.5's "My AI Filters" page have a real backend to call, reusing the existing AI Gateway adapter rather than a new Gemini integration.

**Acceptance Criteria:**

*   **Given** an authenticated user (`requireAuth`, Story 0.17) with a saved Gemini API key on file (checked via the existing BYOK-key-presence mechanism, `use-has-api-key.ts`'s backend-side equivalent) calls `resolvePromptToEventFilter(prompt: String!): ResolvedAIEventFilterResult!`,
*   **When** the resolver runs, **then** it calls `callGemini` (Story 0.13's AI Gateway adapter) with `subscriberUserIds: [context.user.id]` only (`TIER_1_USER_SPECIFIC`) — **no** tiered fallback to a shared/system key, unlike event extraction (Story 3.6) or Default Location inference's narrow system-key carve-out (FR91) — per PRD §3.15's explicit "Access and Funding" constraint; if the caller has no valid key, the mutation returns `errorCode: NO_API_KEY` without attempting extraction.
*   **And** the Gemini request is a new, dedicated structured-output prompt (its own request-builder, not a reuse of `build-gemini-request.ts`'s event-extraction schema) constrained to the locked vocabulary (Section 3.15) — the response is parsed and AJV-validated into `{ resolvedFilter: EventFilterInput, caveats: string[] }`, where `caveats` captures any prompt fragment the schema has no field for (a price threshold, a floor/room detail, an unanchored compound date phrase, off-topic content) rather than guessing or dropping it silently.
*   **And** `saveAIEventFilter(resolvedFilter: EventFilterInputInput!, caveats: [String!]!): AIEventFilter!` persists a new row (or, per PRD §4.19, is also the mechanism a re-prompt-and-resave overwrites an existing record through — this story exposes the mutation shape; Story 7.5 decides create-vs-overwrite UX), stamping `ownerUserId` from `context.user`.
*   **And** `myAIEventFilters: [AIEventFilter!]!` returns the caller's own non-deleted saved filters only (`requireAuth`-scoped, no cross-user access).
*   **And** `deleteAIEventFilter(id: ID!): AIEventFilter!` soft-deletes (`deletedAt`, AD-8 convention) rather than hard-deleting, matching every other user-owned entity in this codebase (`Favorite`, `CalendarEntry`, `Subscription`, `AccountVote`, `EmbedDomain`).
*   **And** `resolvePromptToEventFilter` itself does **not** persist anything — resolving and saving are two separate calls, so a prompt can be resolved and applied to Discovery (Story 7.4) without ever being saved.

**Note:** Mirrors Story 4.2a's synchronous, direct-response-to-a-click AI Gateway usage (not the async queue-driven pipeline, Story 3.5/3.6) — but deliberately does **not** mirror 4.2a's tiered key-fallback, per PRD §3.15's explicit BYOK-only constraint (narrower than both event extraction and 4.2a). Positioned after Story 7.1a since `resolvedFilter`'s shape is `EventFilterInput`.

**Depends on:** Story 7.1a, Story 0.13, Story 0.17.

### Story 7.3: Build the reusable AI filter summary renderer

**As a** developer,
**I want** a single, pure, deterministic function that renders an `EventFilterInput` + `caveats[]` into a localized summary sentence,
**So that** Story 7.4's live overlay result and Story 7.5's saved-filter list rows describe a filter identically, satisfying PRD §3.15's "summary is the only transparency layer" constraint from one implementation instead of two independently-drifting ones.

**Acceptance Criteria:**

*   **Given** an `EventFilterInput` value and a `caveats: string[]` array,
*   **When** `renderAIFilterSummary(filter, caveats, labels)` is called,
*   **Then** it returns a single human-readable sentence assembling whichever fields are populated (account, type/category, keyword, date range/day-of-week, admin-area or "near me", venue type, "free events only") in a fixed, readable order, using a `labels` prop object for every piece of static text (matching `EventDetailViewLabels`/`CorrectionForm`'s i18n-decoupling precedent — no embedded strings, `apps/web` resolves `labels` via `next-intl`) — never an AI-generated or cached caption, always re-derived live from the current field values.
*   **And** when `caveats` is non-empty, the sentence is followed by a distinct, visually-separable caveat clause listing them verbatim — never merged into or paraphrasing the main summary sentence.
*   **And** an all-fields-empty `EventFilterInput` with no caveats renders a defined "no filter" sentence rather than an empty string.
*   **And** the function is pure (no network call, no React dependency beyond its return type being a plain string or a small serializable structure) so it is trivially unit-testable and usable from both a live-resolution result and a stored `AIEventFilter` row alike.

**Note:** Split out as shared logic per this project's established reusable-component convention (Stories 1.3b/1.3c/4.1b) — confirmed two consumers before either Story 7.4 or 7.5 is built (PRD §3.15's "Summary Is the Only Transparency Layer" bullet explicitly requires the same rendering for a fresh prompt result and a reloaded save). Positioned after Story 7.2a so its input shape (`resolvedFilter`/`caveats`) matches the backend's actual return type.

**Depends on:** Story 7.1a.

### Story 7.4: Add the AI filter prompt entry point to FilterHub

**As a** user with a saved Gemini API key,
**I want** to describe the events I'm looking for in a free-text prompt from Discovery's FilterHub,
**So that** I can reach a precise result faster than operating FilterHub's manual controls one at a time.

**Acceptance Criteria:**

*   **Given** `FilterHub.tsx` (Story 1.5) and the existing BYOK-key-presence check (`use-has-api-key.ts`, already consumed by the onboarding wizard),
*   **When** the calling user has no saved Gemini key, **then** no AI filter entry point renders at all — FilterHub shows only its existing manual controls, unchanged, matching an unauthenticated Discovery visitor's experience today.
*   **And** when the user has a saved key, **then** FilterHub renders a small icon-only trigger (no permanent label, adding no permanent width) that opens the prompt as an overlay.
*   **And** submitting a prompt calls `resolvePromptToEventFilter` (Story 7.2a) synchronously; while awaiting the response, the overlay uses the existing `BlockingLoader` (Story 1.7a) full-screen pattern — the same one Section 3.12's other data-extraction actions already use — not a lighter-weight inline spinner.
*   **And** on a successful resolve, the resolved `EventFilterInput` (Story 7.1a) is applied to Discovery's query state (reusing the existing URL-state mechanism, AD-4/`nuqs`, that FilterHub's manual controls already use) and FilterHub's manual controls are replaced by a single collapsed row showing Story 7.3's rendered summary plus clear/expand actions — the manual controls and the collapsed AI-filter row are never shown stacked together.
*   **And** clicking "clear" on the collapsed row discards the active AI filter and restores FilterHub's manual controls in their prior state (not a full page reset).
*   **And** clicking "expand" (or otherwise adjusting a manual control while an AI filter's collapsed row is showing) changes only the current browsing session's query state — it never mutates a saved `AIEventFilter` record (Story 7.2a), matching PRD §3.15's "Saving and Reuse" bullet.
*   **And** a resolution error (including `NO_API_KEY`, which should be unreachable given the entry point is hidden without a key, but is still handled defensively) surfaces inline in the overlay, not a silent failure or an uncaught rejection.

**Note:** The two rejected alternatives from PRD §3.15 (a general open-dialogue chatbot; a dedicated "AI mode" toggle hiding FilterHub entirely) are explicitly out of scope — this story implements only the icon-trigger-plus-overlay design the PRD already settled on.

**Depends on:** Story 7.1a, Story 7.2a, Story 7.3, Story 1.5, Story 1.7a.

### Story 7.5: "My AI Filters" list page

**As a** user with a saved Gemini API key,
**I want** to save a resolved AI Event Filter and reload it later from a dedicated list page,
**So that** I don't have to re-type the same prompt every time I want the same filtered view.

**Acceptance Criteria:**

*   **Given** I am logged in and navigate to "My AI Filters" from the user menu (same discovery pattern as Favorites, Story 2.2, and Subscribed Accounts, Story 3.2),
*   **When** the page loads, **then** it lists my saved `AIEventFilter` records (`myAIEventFilters`, Story 7.2a), each row rendered via Story 7.3's `renderAIFilterSummary` — no row ever shows raw field data or a different summary than the one Story 7.4's live overlay would have shown for the same filter.
*   **And** from Story 7.4's overlay, after a successful resolve, a "Save this filter" action calls `saveAIEventFilter` (Story 7.2a) and confirms success — this is the only path that creates a new `AIEventFilter` row; this list page itself has no create/prompt UI of its own, matching PRD §3.15's "no edit UI, ever, only re-prompting" constraint.
*   **And** clicking a saved filter's row navigates to Discovery with that filter's `resolvedFilter` applied to the query state (same application mechanism as Story 7.4's live resolve), and FilterHub shows it as the same collapsed summary row Story 7.4 defines — loading a save and resolving a fresh prompt are visually indistinguishable once applied.
*   **And** each row has a delete action calling `deleteAIEventFilter` (Story 7.2a, soft-delete), using the existing `SwipeToReveal`/soft-delete-with-undo pattern (Story 0.18/0.19) already used by Subscribed Accounts and Saved Locations, not a new delete-confirmation mechanism.
*   **And** a zero-saved-filters state renders a defined empty-state message and CTA, matching this codebase's existing empty-state precedent (Story 3.7's Feed empty state) rather than a bare blank list.

**Depends on:** Story 7.2a, Story 7.3.

---

### Epic 8: Account Claim & Image-Storage Self-Service Opt-In (Backlog — placeholder only, not spec'd)

**FRs covered:** None yet — no stories drafted, no FR numbers assigned. This entry exists solely so the future work isn't lost, per explicit user direction during the 2026-09-02 correct-course session that produced Stories 3.6g/3.6h.

Today, `SocialMediaAccountProfile.isImageStorageOptedIn` (PRD §4.5) can only be set by a moderator (Story 3.6g) — there is no way for an account owner to verify they actually own an Instagram account and set the flag themselves. The legal doc (`technical-legal-risks-PLACEHOLDER.md` §0.1 item 4) calls for "one flow [to serve] both the account claim and the image-storage opt-in," implying real ownership verification (e.g. Instagram OAuth, a bio-code challenge, or a DM-based confirmation flow) — none of which is designed anywhere yet. This is a distinct, larger epic from the Epic 3 minimization work (sprint-change-proposal-2026-09-02.md), not a lettered suffix off any existing story, because it introduces new account-facing surface area (an identity-verification UX) rather than extending the scraping/extraction pipeline. When picked up, it should run through `bmad-prd` (to formalize the requirement) and `bmad-create-epics-and-stories` or a direct epics.md append (matching this project's established precedent for Epics 6/7) rather than being drafted inline here.

---

## Epics formed from the backlog (`epic-formation-gate.md`)

The epics below were formed by clustering `backlog.yaml` rows that violate the same invariant, per `planning-artifacts/epic-formation-gate.md`. Unlike Epics 0-8, they did not originate in the PRD — evidence flows code → epic → spec reconciliation (gate §1), not the other way around. Each carries its invariant sentence, a mechanism story (`a`), adoption stories, and a mandatory ratchet (`z`) per gate §§3-4.

**Epic 1.i1 relocated 2026-09-15:** moved to sit directly under Epic 1's own section above (single continuous read of that epic's specs), same heading/story keys/IDs — nothing renamed or renumbered. Every other improvement epic (0.i1-0.i7 below, 2.i1 after them) is still grouped here by formation order.

### Epic 0.i1: Templated, throttled moderator notifications

**Invariant:** Every outbound moderator notification is sent through one templated, throttled helper whose rendering escapes HTML.

### Story 0.i1a: Build the notifyAllModerators helper with escaped, throttled templates

**As a** developer,
**I want** one `notifyAllModerators(templateKey, vars)` helper that does moderator lookup, fan-out, and `moderatorReviewUrl` construction — currently duplicated verbatim across at least two files — and a fix to `render-template.ts` so every template HTML-escapes its interpolated fields, plus a per-template/per-entity throttle,
**So that** no future moderator-notification call site re-implements lookup/fan-out/escaping from scratch, and no template can leak unescaped scraper- or user-influenced content into a moderator's inbox.

**Acceptance Criteria:**

*   **Given** any code path that needs to notify moderators of something,
*   **When** it calls `notifyAllModerators(templateKey, vars)`,
*   **Then** it receives the same moderator lookup, fan-out, and review-URL construction every other call site uses, with no duplicated logic at the call site.
*   **And** `render-template.ts` HTML-escapes every interpolated field for every template, including `DANGEROUS_EVENT_MODERATOR_ALERT` and the new `SCRAPER_AUDIT_TRAIL_FAILURE_ALERT`.
*   **And** two calls for the same `templateKey` + entity within the cooldown window are deduplicated/throttled rather than sent twice.
*   **And** the notification path is DB-backed, matching the decision already made for the sibling alert in Story 3.4q — not an out-of-band CloudWatch+SNS channel.
*   **And (single-recipient mode, added 2026-11-14 by owner decision)** `notifyAllModerators(templateKey, vars, { recipientUserId })` notifies only that user, and only if the user is an active moderator; any other id (a non-moderator, an unknown id, a soft-deleted user) is refused: nothing is sent, no throttle slot is spent, and the result says `refused_not_moderator`. It reuses the same escaping, throttle and template machinery, and the throttle slot is per template, entity and recipient. (Story 10.13's moderator-owner channel is its first caller.)
*   **And (typed result, added 2026-11-14)** the helper never throws and always returns a typed result (`sent`, `failed`, `throttled`, `no_moderators`, `refused_not_moderator`, `error`), so a caller can act on it.

**Note:** Resolves FIND-021 directly — the escaping fix covers all existing templates, so FIND-021 gets no separate adoption story.

### Story 0.i1b: Send the missing AWAITING_APPROVAL location-change notification

**As a** moderator,
**I want** an email when a location change enters `AWAITING_APPROVAL`,
**So that** I don't rely solely on the in-app pending-item badge to notice a change needs review.

**Acceptance Criteria:**

*   **Given** `apply-default-location-change.ts` moves a change to `AWAITING_APPROVAL`,
*   **When** that transition happens,
*   **Then** `notifyAllModerators` is called with the appropriate template, replacing the TODO left in that file (BUG-003).

**Depends on:** Story 0.i1a.

### Story 0.i1c: Route the scraper audit-trail alert through the shared helper

**As a** developer,
**I want** the scraper audit-trail failure alert to call `notifyAllModerators` instead of its own duplicated notify logic, with dedup/throttle applied,
**So that** repeated failures for the same audit-trail issue don't flood moderators (FIND-020).

**Acceptance Criteria:**

*   **Given** a scraper audit-trail failure that would previously trigger its own ad hoc notification,
*   **When** the alert fires,
*   **Then** it is sent via `notifyAllModerators`, deduplicated/throttled the same way every other template is.

**Note:** Residual, not addressed by this story: FIND-020 also notes the audit-trail alert depends on the same DB it may be reporting on — that risk is unresolved and stays on the row.

**Depends on:** Story 0.i1a.

### Story 0.i1z: Ratchet — no moderator notification bypasses the helper

**As a** developer,
**I want** an enforced, CI-wired guarantee that the invariant holds,
**So that** a future notification call site can't reintroduce a duplicated, unescaped, or unthrottled path.

**Acceptance Criteria:**

*   **Given** the full codebase,
*   **When** the repo-wide sweep test runs in CI,
*   **Then** it fails if any file outside `notifyAllModerators`'s own module sends a moderator-facing notification directly.
*   **And** a rendering regression test asserts `render-template.ts` escapes a `<script>`-bearing payload for at least `DANGEROUS_EVENT_MODERATOR_ALERT` and `SCRAPER_AUDIT_TRAIL_FAILURE_ALERT`.
*   **And** a test asserts two calls for the same template+entity within the cooldown window are deduplicated.

**Depends on:** Stories 0.i1a, 0.i1b, 0.i1c.

**Note:** Formed 2026-09-08 via `bmad-form-epics` from BUG-003, FIND-020, FIND-021. Establishes a new architecture-spine invariant (AD-n), written in Story 0.i1a, covering all three member rows — none require a separate PRD amendment.

---

### Epic 0.i2: Guarded outbound vendor calls

**Invariant:** Every outbound call to an AI/scraping vendor (Gemini, Apify, Bright Data) goes through one guarded wrapper enforcing a per-key lock, a request timeout, retry backoff, and a recorded vendor-DPA check.

### Story 0.i2a: Build the guarded vendor-call wrapper

**As a** developer,
**I want** one wrapper around outbound vendor calls that enforces a per-key lock, a request timeout, retry backoff, and a DPA-confirmation gate before the call is made,
**So that** no call site can bypass locking, hang indefinitely, retry without backoff, or fire against a vendor whose DPA was never confirmed.

**Acceptance Criteria:**

*   **Given** any code path that needs to call Gemini, Apify, or Bright Data,
*   **When** it calls through this wrapper,
*   **Then** the call is serialized per key (no concurrent duplicate-billable calls), bounded by a request timeout, retried with backoff on transient failure, and rejected before any network call if that vendor's DPA confirmation is not recorded.

**Note:** Establishes a new architecture-spine invariant (AD-n) — FIND-004 is `impact: compliance`.

### Story 0.i2b: Adopt the wrapper in the Gemini synchronous verification path

**As a** developer,
**I want** `verifyGeminiApiKey`/`createApiKey` to call through the guarded wrapper,
**So that** a hung call no longer blocks the caller indefinitely (BUG-012) and the fail-open error-shape classifier no longer trusts an unverified shape (BUG-011).

**Acceptance Criteria:**

*   **Given** `createApiKey`'s synchronous verification call,
*   **When** the vendor call hangs or errors,
*   **Then** it times out per the wrapper's bound and does not fail open on an unclassified error shape.

**Depends on:** Story 0.i2a.

### Story 0.i2c: Adopt the wrapper in the async inference path

**As a** developer,
**I want** `backfillAccountProfileAndInferDefaultLocation`, `resolvePromptToEventFilter`, and `callGemini` (`apps/backend/src/lib/ai-gateway/adapter.ts`, the AI extraction pipeline's own call path, invoked from `process-ai-job.ts` for every scraped post) to call through the guarded wrapper,
**So that** unlocked duplicate-billable calls, missing retry backoff, and the missing rate limit (BUG-011) are all closed by the same mechanism — including the pipeline's highest-volume and highest-payload-variance call site.

**Acceptance Criteria:**

*   **Given** a background inference call on this path,
*   **When** it is invoked concurrently or repeatedly,
*   **Then** it is serialized per key, retried with backoff on failure, and bounded by the rate limit the wrapper enforces.
*   **Given** `callGemini`'s own call to `callGeminiGenerateContent` (`ai-gateway/gemini-client.ts`), **when** the extraction response is large (e.g. a multi-event/roundup post's `events[]` payload, Story 3.6s) or the call simply hangs, **then** it is bounded by the wrapper's request timeout — it must not block the AI Processor Lambda indefinitely or past its own infrastructure timeout (`apps/infrastructure/lib/festgrid-backend-stack.ts`).

**Note (2026-10-01, added via `bmad-epic-readiness-check`'s CC-024 batch sweep, Gate 3):** Verified against source (`apps/backend/src/lib/ai-gateway/adapter.ts`, `gemini-client.ts`, `process-ai-job.ts`) that this story's original scope named only `backfillAccountProfileAndInferDefaultLocation`/`resolvePromptToEventFilter` — neither is the call path `process-ai-job.ts` actually uses (`callGemini` → `callGeminiGenerateContent`, no request timeout anywhere today). Story 3.6s's own "Prerequisite: BUG-012" note assumed this story already covered the extraction path; it did not, until this correction. Stories 3.6s (multi-event extraction, larger/slower responses) and 3.6z (automatic enqueueing, higher call volume) both increase exposure on this exact call site, raising this from a latent gap to a load-bearing one for CC-024.

**Depends on:** Story 0.i2a.

### Story 0.i2d: Adopt the wrapper in the Apify/Bright Data scraper call sites

**As a** developer,
**I want** `trigger-apify-for-target.ts` (and `instagram-adapter.ts`'s `getApifyClient()` it calls) and `brightdata-client.ts`'s direct `fetch()` calls to Bright Data's HTTP API to go through the guarded wrapper,
**So that** Apify/Bright Data calls get the same per-credential lock, timeout, and retry-backoff Gemini gets via 0.i2b/0.i2c, and FIND-004's DPA-confirmation gate (built generically by Story 0.i2a) actually runs before any Apify/Bright Data network call is made, not just in principle.

**Acceptance Criteria:**

*   **Given** a scrape trigger for an Apify or Bright Data target,
*   **When** the call is made,
*   **Then** it goes through `callVendor`, which checks that vendor's `APIFY_SCRAPING_CONFIRMED`/`BRIGHTDATA_SCRAPING_CONFIRMED` gate first, serializes the call per credential, and retries with backoff on a transient failure per that vendor's own `isTransient` classification.
*   **Given** `trigger-apify-for-target.ts`'s current direct use of `getApifyClient()` (`instagram-adapter.ts`) and `brightdata-client.ts`'s current direct `fetch()` calls to Bright Data's API,
*   **When** this story lands,
*   **Then** neither file (nor any other scraper call site) reaches the Apify or Bright Data SDK/API directly outside of `callVendor`'s own module.

**Note:** Formed 2026-10-06 via `bmad-create-story` (Gate 3 finding while scoping Story 0.i2a/AD-32). AD-32 rule 6 built `callVendor` and the DPA gate generically for all three vendors but explicitly flagged that no `epics.md` story adopts it for Apify/Bright Data, even though Story 0.i2z's own ratchet AC ("fails if any file outside the wrapper module imports the Gemini, Apify, or Bright Data SDK directly") already presumes that adoption exists. This story closes that gap. Depends only on 0.i2a (the wrapper itself); independent of 0.i2b/0.i2c, which are Gemini-only and touch unrelated call sites.

**Depends on:** Story 0.i2a.

**Amendment (2026-10-09, `bmad-create-story`, `AskUserQuestion`):** This story's AC text above ("serializes the call per credential") and its "As a/I want" text (naming only `trigger-apify-for-target.ts` and `brightdata-client.ts`) both undersell the real scope, in two ways surfaced and resolved during this story's drafting. **(1) Lock key:** Apify and Bright Data each have exactly one static, always-valid credential (no multi-key BYOK pool like Gemini's, and no candidate-exclusion retry loop to absorb a busy-lock error) — the user chose **no `lockKey`** for any Apify/Bright Data `callVendor` call, extending AD-32 Rule 3's existing lock-less exception rather than literally serializing all concurrent Apify/Bright Data traffic system-wide. **(2) Call-site scope:** 0.i2z's own ratchet inventory names 4 real Apify bypass files, not 1 (`instagram-adapter.ts`'s `callApifyActor` plus 3 files calling `getApifyClient()` directly) — the user chose to consolidate all 4 through one new shared `callApifyClient` helper in `instagram-adapter.ts`, so the inventory can genuinely be emptied (this story's explicit AC) rather than leaving 3 of 4 Apify bypass sites unresolved. Full reasoning, the exact file list, and the new `DPA_NOT_CONFIRMED` `ScraperTriggerFailureReason` member added along the way are in `_bmad-output/implementation-artifacts/0-i2d-adopt-the-wrapper-in-the-apify-bright-data-scraper-call-sites.md`.

### Story 0.i2z: Ratchet — no vendor call bypasses the wrapper

**As a** developer,
**I want** an enforced, CI-wired guarantee that the invariant holds,
**So that** a future integration can't call a vendor SDK directly and skip locking, timeout, backoff, or the DPA gate.

**Acceptance Criteria:**

*   **Given** the full codebase,
*   **When** the repo-wide sweep test runs in CI,
*   **Then** it fails if any file outside the wrapper module imports the Gemini, Apify, or Bright Data SDK directly.
*   **And** a test simulating a hung vendor call asserts the wrapper times out with a typed error rather than blocking.
*   **And** a test asserts a call attempted without a recorded DPA confirmation for that vendor is rejected before any network call.

**Depends on:** Stories 0.i2a, 0.i2b, 0.i2c for the Gemini-side ratchet (AC1/AC2/AC4/AC5); Story 0.i2d only for emptying the temporary Apify/Bright-Data allowlist (AC3) — see Amendment below.

**Amendment (2026-10-07, `bmad-create-story`, `AskUserQuestion`):** This story's AC as originally written ("fails if any file outside the wrapper module imports the Gemini, Apify, or Bright Data SDK directly") presumes Apify/Bright Data adoption (Story 0.i2d) already happened. It has not — `instagram-adapter.ts` still imports `apify-client` directly and `brightdata-client.ts` still makes raw `fetch()` calls to Bright Data's API, bypassing `callVendor` entirely (AD-32 Rule 6 flagged this exact gap). Asked to choose between blocking this story on 0.i2d versus a narrower near-term enforcement, the user chose: enforce the full two-property ratchet for Gemini now (AC1/AC2, both true today with zero violations — Apify's own SDK-import confinement is included too, since it's already true today with zero violations); track the Apify/Bright-Data *caller* gap as a named, non-empty, staleness-guarded temporary inventory (AC3) that Story 0.i2d is required to empty, rather than blocking this story's creation/implementation on 0.i2d landing first. AC4 (hung-call timeout) and AC5 (DPA-gate rejection) are satisfied by citing Story 0.i2a's already-shipped `guarded-call.test.ts` tests (AD-14 citation-ratchet style), not new tests. Full AC breakdown, the exact temporary-allowlist file list, and the `geoapify-client` false-positive guard this scan must avoid are in `_bmad-output/implementation-artifacts/0-i2z-ratchet-no-vendor-call-bypasses-the-wrapper.md`.

**Note:** Formed 2026-09-08 via `bmad-form-epics` from BUG-011, BUG-012, FIND-004. FIND-017 (capacity-heuristic sub-issue), FIND-018 (quota sub-issue), and IDEA-009 (quota-aware auto-extract trigger) are not members — each is a multi-cause or feature row that would need an "and also" to justify direct membership — but each carries `reprice_on: epic-0-i2` pending this epic's `a` story (see formation report).

---

### Epic 0.i3: CI-enforced infrastructure and build-config checks

**Invariant:** Every Lambda's configuration and the backend's lint strictness are asserted by a CI check, not left to memory.

### Story 0.i3a: Set up the invariant-sweep check suite and restore the lint gate

**As a** developer,
**I want** a CI-wired check suite for cross-cutting infra/build-config assumptions, and `apps/backend`'s lint script restored to `--max-warnings 0`,
**So that** the backend stops silently accumulating lint warnings and there is one place new infra/build-config checks get added (FIND-015's lint-gate sub-issue).

**Acceptance Criteria:**

*   **Given** a PR that introduces a new backend lint warning,
*   **When** CI runs,
*   **Then** the build fails — `--max-warnings 0` is enforced in CI, not just available locally.
*   **And** the invariant-sweep check suite exists as a runnable, CI-wired job that Stories 0.i3b/0.i3c register into.

**Note:** Residual, not addressed here: FIND-015 also names vague local Postgres setup docs and an irreversible `ALTER TYPE ADD VALUE` migration risk — neither is a CI-checkable invariant and both stay on the row.

### Story 0.i3b: Add the Lambda-timeout check

**As a** developer,
**I want** a check asserting every Lambda in the infra stack declares a timeout,
**So that** `aiProcessorLambda` and `ingestorLambda` (BUG-002) can't silently ship without one the way they did after Story 3.4f fixed the same gap elsewhere.

**Acceptance Criteria:**

*   **Given** the infra stack definition,
*   **When** the invariant-sweep suite runs,
*   **Then** it fails if any Lambda, including `aiProcessorLambda` and `ingestorLambda`, has no declared timeout.

**Depends on:** Story 0.i3a.

### Story 0.i3c: Add the IAM-grant check

**As a** developer,
**I want** a check asserting every queue/secret env var a Lambda references has a matching IAM grant,
**So that** the gap FIND-017 names — only one regression test exists, for the exact incident that already shipped — is closed systemically rather than incident-by-incident.

**Acceptance Criteria:**

*   **Given** the infra stack definition,
*   **When** the invariant-sweep suite runs,
*   **Then** it fails if any Lambda references a queue/secret env var with no matching IAM grant.

**Note:** Residual, not addressed here: FIND-017 also names a deliberately-left-open FK `ON DELETE` risk on brightdata/apify pending-job tables, and a capacity heuristic that should use real Apify usage data instead (the latter carries `reprice_on: epic-0-i2`, see that epic's note) — neither is closed by this story.

**Depends on:** Story 0.i3a.

### Story 0.i3z: Ratchet — the invariant-sweep suite runs and blocks merge

**As a** developer,
**I want** the invariant-sweep suite wired into CI as a required check,
**So that** the mechanism itself, not just the individual checks, is enforced.

**Acceptance Criteria:**

*   **Given** a PR,
*   **When** CI runs,
*   **Then** the invariant-sweep suite (Lambda-timeout check, IAM-grant check, and the restored lint gate) is a required check that blocks merge on failure.

**Depends on:** Stories 0.i3a, 0.i3b, 0.i3c.

**Note:** Formed 2026-09-08 via `bmad-form-epics` from BUG-002, FIND-015 (lint-gate sub-scope), FIND-017 (IAM-grant sub-scope). Internal only for all three — no PRD or spine-interface change.

---

### Epic 0.i4: Proposal landing verification

**Invariant:** Every edit a proposal declares — to a planning doc, a story's ACs, or a story's existence — is confirmed present in its target artifact by an automated check, not assumed.

### Story 0.i4a: Build the landing-verification check

**As a** developer,
**I want** `backlog-check.py` (or a script it invokes) to parse a proposal's declared edits and assert their presence in the named target file(s),
**So that** "the proposal says it made this edit" and "the edit actually landed" stop being different facts that nothing reconciles.

**Acceptance Criteria:**

*   **Given** a `promoted` or `done` backlog item whose source document declares a specific edit to a named target file,
*   **When** the check runs,
*   **Then** it fails if that edit is not found in the target file, and passes when it is.
*   **And** the check is exercised against at least one known-good fixture (e.g. the already-`done` BUG-016 case) and one known-bad fixture, proving it actually fires.

### Story 0.i4b: Remediate FIND-001 — sync Story 3.1b/3.4 ACs to shipped behavior

**As a** developer,
**I want** Story 3.1b AC4 and Story 3.4 AC3 updated to state the behavior that already shipped (`DUPLICATE_API_KEY` in `resolvers.ts`, the 3d..30d retry windows in `process-scrape-job.ts`),
**So that** the story files stop being behind their own code.

**Acceptance Criteria:**

*   **Given** the shipped behavior in `resolvers.ts` and `process-scrape-job.ts`,
*   **When** Story 3.1b AC4 and Story 3.4 AC3 are reviewed,
*   **Then** their prose states that behavior.

### Story 0.i4c: Remediate FIND-002 — apply the favoriteCount PRD text

**As a** developer,
**I want** CC-014's drafted `favoriteCount` text applied to `prd.md` §3.2,
**So that** the PRD matches what Story 1.3g and the resolver already implement.

**Acceptance Criteria:**

*   **Given** CC-014's drafted `favoriteCount` text,
*   **When** this story lands,
*   **Then** `prd.md` §3.2 contains it.

### Story 0.i4d: Remediate FIND-003 — verify or create the UX rework items #7/#8/#9 stories

**As a** developer,
**I want** to confirm whether UX rework items #7/#8/#9 (autocomplete and wizard-layout bugs, routed straight to `bmad-create-story`) actually became stories,
**So that** no scope silently vanished when CC-014 carved them out.

**Acceptance Criteria:**

*   **Given** CC-014's carve-out of items #7/#8/#9,
*   **When** this story runs,
*   **Then** it records, per item, either the existing story key or a newly-created one — no item is left with neither.

### Story 0.i4z: Ratchet — the check runs in backlog-check.py and gates its exit code

**As a** developer,
**I want** the landing-verification check registered as a new numbered check in `backlog-check.py`,
**So that** a future proposal's unlanded edit fails the same commit gate checks 1-13 already provide.

**Acceptance Criteria:**

*   **Given** `backlog-check.py`,
*   **When** it runs,
*   **Then** the new check is numbered after check 13, contributes to the exit code the same way, and is documented in `backlog-spec.md` §9.

**Depends on:** Stories 0.i4a, 0.i4b, 0.i4c, 0.i4d.

**Note:** Formed 2026-09-08 via `bmad-form-epics` from FIND-001, FIND-002, FIND-003. Internal only for all three — process tooling, no PRD/spine interface. Evidence this class recurs: BUG-004 and BUG-016 already fixed one instance each, individually, and are `done`.

---

### Epic 0.i5: Shared list-pagination and filter-state controller

**Invariant:** Every list/pagination surface derives its cursor and filter-reset state from one shared controller, not local per-page state.

**Note on scope (Step 4 ruling, 2026-09-08):** "scroll-anchor" was deliberately dropped from the invariant. Infinite scroll and prev/next are two views over the same cursor state, but the three moderator-tools pages (BUG-020) have no scroll anchor to preserve — so *"anything that manages its own scroll-anchor state locally is a bug"* is false for them, and the sentence failed the restate-as-a-rule test (gate §5 criterion 2). Anchor stability across appends remains a **capability** the controller offers (Story 0.i5a) and that the infinite-scroll surface consumes (Story 0.i5b); it is not a property every adopting surface must exhibit. Story 0.i5z's ratchet already scopes itself this way — it asserts only cursor/filter state, which is what makes it the operational definition of this invariant.

### Story 0.i5a: Build the shared pagination/filter controller

**As a** developer,
**I want** one controller/hook owning cursor state, a reset-on-filter-change rule, scroll-anchor stability across appends, and prev/next/total controls — and a settled answer to whether filters apply on change or only on an explicit Apply action (IDEA-011) —
**So that** every list view stops reinventing pagination and filter-reset locally, and the app has one consistent rule for when a filter takes effect.

**Acceptance Criteria:**

*   **Given** any list view using the controller,
*   **When** the user changes a filter,
*   **Then** the controller resets pagination to page 1 before the next fetch (closing BUG-019's failure mode), applying the on-change-vs-Apply rule this story settles.
*   **And** when the list auto-loads its next page, the controller keeps the scroll/intersection anchor stable across the append (closing BUG-018's failure mode).
*   **And** the controller exposes prev/next/total controls for consumers that need them.

**Note:** Settles IDEA-011 directly — establishes a new cross-cutting convention (AD-n), written in this story. IDEA-011 does not get its own adoption story; it is the rule this story implements, not a symptom of it. Once this story's key exists, add it to IDEA-011's `stories` field alongside the bug rows' — IDEA-011 then derives to `promoted` through the ordinary mechanism (`backlog-spec.md` §5) and closes with this epic.

### Story 0.i5b: Adopt the controller in Discovery/event-list surfaces

**As a** developer,
**I want** the Discovery event-list infinite-scroll view to use the shared controller,
**So that** BUG-018 (scroll position) and BUG-019 (filter-change reset) are both closed by construction rather than by two separate point fixes.

**Acceptance Criteria:**

*   **Given** the Discovery event list,
*   **When** it adopts the shared controller,
*   **Then** its local pagination/filter state is removed in favor of the controller's.

**Depends on:** Story 0.i5a.

### Story 0.i5c: Adopt the controller in the moderator-tools pages

**As a** moderator,
**I want** `unprocessed-payloads-content.tsx`, `actor-runs-content.tsx`, and `moderator-accounts-content.tsx` to gain prev-page navigation and totalCount/current-page display,
**So that** I can orient myself in the result set instead of only having a one-way "Load more" button (BUG-020).

**Acceptance Criteria:**

*   **Given** any of the three moderator-tools pages,
*   **When** it adopts the shared controller,
*   **Then** it displays a prev-page control alongside next, plus totalCount and current-page info.

**Depends on:** Story 0.i5a.

### Story 0.i5d: Sweep — add the temporal filter to the FilterHub

**As a** user,
**I want** a Happening now / Upcoming / All temporal filter in the event-list filter row,
**So that** I can narrow the list to what is on right now (IDEA-019).

**Acceptance Criteria:**

*   **Given** the event list filter row,
*   **When** the temporal filter is used,
*   **Then** its state is held by this epic's shared controller, not locally, and resets with the other filters.

**Depends on:** Story 0.i5a.

**Note:** Added 2026-09-11 as a **sweep** story (gate §5) — IDEA-019 shares this epic's FilterHub surface but is not epic-worthy on its own (criterion 5). It is new user-visible behaviour riding the epic's mechanism, not a violation of its invariant; the invariant and the other members are unchanged.

**Note (CC-261124-vjh, approved 2026-11-27; planned, not yet built):** The toggle is replaced by the time dropdown of Story 11.22 (Anytime, Next 7 days, Today); `UPCOMING` stays accepted for old links and stored filters.

### Story 0.i5e: Adopt the controller in Feed/Favorites

**As a** developer,
**I want** the Feed and Favorites event-list card views to use the shared controller,
**So that** they gain the same filter-change-reset behavior Discovery has, `IDEA-038` (extending the Today/Upcoming/All temporal filter to Feed/Favorites) has a controller to attach its committed value to, and the epic's ratchet (Story 0.i5z) can eventually cover every list surface.

**Acceptance Criteria:**

*   **Given** the Feed and Favorites event-list card views,
*   **When** they adopt the shared controller,
*   **Then** their implicit, hand-assembled reset mechanism (relying on every filter field being remembered in the query key) is replaced by the canonical, structurally-guaranteed `resetToken` mechanism from the shared controller, matching the pattern established in Story 0.i5b for Discovery.

**Depends on:** Story 0.i5a. Also depends in practice on Story 1.3l (BUG-025) landing first, since Feed/Favorites' current hardcoded `isAuthenticated=false`/missing location-AI-filter wiring must be fixed before the controller's filter-state plumbing has real `nearby`/`aiFilter` inputs to manage.

**Note:** Surfaced 2026-09-19 via `bmad-create-story` while attempting to create `IDEA-038` (extend the temporal filter to Feed/Favorites) — `IDEA-038`'s own capture doc named "Feed/Favorites adopting `useListPaginationController`" as a blocking prerequisite, but no story in epic-0-i5 covered it (only Discovery `0.i5b` and moderator-tools `0.i5c` were scoped; `0.i5d`'s temporal-filter sweep is Discovery/card-view only). Added as a lettered suffix following the `0.i5b`/`0.i5c` "adopt the controller in X" precedent, positioned after `0.i5d` and before the `0.i5z` ratchet (which now also depends on this story, since its full-codebase sweep can't pass without Feed/Favorites in scope). EXPERIENCE.md's own Temporal Filter section already names `feed-content.tsx`/`favorites-content.tsx` as anticipated future `useListPaginationController` adopters, corroborating the gap.

### Story 0.i5z: Ratchet — no list surface manages pagination/filter state locally

**As a** developer,
**I want** an enforced, CI-wired guarantee that the invariant holds,
**So that** a future list view can't reintroduce local cursor/filter state and the on-change-vs-Apply rule can't silently diverge per surface.

**Acceptance Criteria:**

*   **Given** the full codebase,
*   **When** the repo-wide sweep test runs in CI,
*   **Then** it fails if any list/pagination surface manages `endCursor`/`hasNextPage`/filter state via local `useState` outside the shared controller.
*   **And** a regression test asserts a filter change resets pagination to page 1 (BUG-019's exact case).
*   **And** the on-change-vs-Apply rule is applied identically across every adopting surface, verified by the controller's own test suite rather than by per-surface convention.

**Depends on:** Stories 0.i5a, 0.i5b, 0.i5c, 0.i5d, 0.i5e.

**Note:** Formed 2026-09-08 via `bmad-form-epics` from BUG-018, BUG-019, BUG-020, and IDEA-011 (member — see Story 0.i5a's note on its absorption). This is a mixed-type improvement epic: bugs drive it, so it stays `epic-0-i5` rather than becoming a feature epic — one `proposal`-type member does not flip an epic's kind (gate §2 governs what the epic's kind IS from its driving rows, not a requirement that every member share one type). **Depends-on amended 2026-09-19** to add `0.i5e` (Feed/Favorites adoption) — the ratchet's full-codebase sweep cannot pass while Feed/Favorites still manage pagination state outside the controller.

---

### Epic 0.i6: One SubscribedAccountCard for every subscribed-account display

**Invariant:** Every place that displays a subscribed social-media account renders it through one `SubscribedAccountCard` whose props are fully specified and gracefully degrade on missing input.

### Story 0.i6a: Finish the SubscribedAccountCard/AccountAvatar contract

**As a** developer,
**I want** `SubscribedAccountCard`'s `size="lg"` variant to scale its adjacent text, its unused `postedByLabel` prop dropped, and `AccountAvatar`/`SubscribedAccountCard` to render a defined fallback instead of an all-or-nothing guard on degenerate input (empty `displayName`, missing avatar),
**So that** the card's own contract is complete before any more pages adopt it (FIND-011, BUG-005).

**Acceptance Criteria:**

*   **Given** `SubscribedAccountCard` rendered with `size="lg"`,
*   **When** it renders,
*   **Then** the adjacent text scales proportionally.
*   **And** `postedByLabel` is removed if genuinely unused, or wired to a real caller.
*   **And** `AccountAvatar`/`SubscribedAccountCard` given an empty `displayName` or missing avatar renders a defined fallback, not a blank or crashed render.

**Note:** FIND-011 is a fractional member — its `EventDetailView` unused-prop finding is outside this card's contract and is not addressed here. Flagged as a carve candidate in the formation report; not carved now, the board is frozen for this pass.

**Update 2026-09-15 (bmad-quick-dev, FIND-011):** The `size="lg"` text-scale AC (bullet 2 above) is already implemented in `SubscribedAccountCard.tsx` — done ahead of this story since it was trivial and zero-risk. Remaining scope for this story is BUG-005's degenerate-input fallback only.

### Story 0.i6b: Adopt the card into Post Selection

**As a** developer,
**I want** the Post Selection page's inline account markup replaced with `SubscribedAccountCard`,
**So that** the page stops maintaining its own duplicate rendering of the same data (FIND-012).

**Acceptance Criteria:**

*   **Given** the Post Selection page,
*   **When** it adopts the card,
*   **Then** its inline account markup is removed in favor of the card.

**Depends on:** Story 0.i6a.

### Story 0.i6c: Adopt the card into Subscribed Accounts settings, and settle the detail-surface variant

**As a** developer,
**I want** the Subscribed Accounts settings list to render through `SubscribedAccountCard` while keeping its shipped `SwipeToReveal`+`Trash2` delete affordance, plus a context/variant prop so list context gets the swipe-to-reveal delete and detail context gets the subscribe/unsubscribe toggle,
**So that** the settings list's shipped convention is not disturbed, and the detail-surface convention (a separate, narrower question) is settled by a props decision rather than by picking one convention to win across both surfaces.

**Acceptance Criteria:**

*   **Given** the Subscribed Accounts settings list,
*   **When** it adopts the card,
*   **Then** it keeps the shipped `SwipeToReveal`+`Trash2` delete affordance — this is not in tension with anything and is not replaced.
*   **And** the card exposes a context/variant prop selecting the subscribe/unsubscribe toggle instead of the swipe-to-reveal delete, consumed by Story 0.i6g's event/post-detail attribution surface.

**Update 2026-09-18 (`bmad-correct-course`, FIND-022):** This story's own conditional framing ("if `SubscribedAccountCard` is also the component behind FIND-022's 'shared-account-info' pattern...") is now resolved: it is. `SubscribedAccountCard` is confirmed as the component Story 0.i6g adopts for event/post-detail coauthor attribution — this story's context/variant prop is a direct prerequisite for 0.i6g, not a speculative branch.

**Depends on:** Story 0.i6a.

### Story 0.i6d: Route AccountAvatar's border through the card's tokens

**As a** developer,
**I want** `AccountAvatar`'s hardcoded `border-slate-*` replaced by the shared token the card already defines,
**So that** the avatar stops carrying its own colour decision outside the card contract (FIND-008).

**Acceptance Criteria:**

*   **Given** `AccountAvatar` rendered in any context,
*   **When** it renders its border,
*   **Then** the colour comes from the shared token, with no hardcoded `border-slate-*` class remaining.

**Depends on:** Story 0.i6a.

**Note:** Added 2026-09-11 as an adoption story — FIND-008 violates this epic's existing invariant directly, so it joins rather than forming anything new (gate §5, `adopt`). The epic's membership is otherwise unchanged.

### Story 0.i6e: Replace the card's raw account-identifier line with a location link when confirmed

**As a** developer,
**I want** `SubscribedAccountCard`'s account-identifier fallback line replaced by a location link when the account's own default location is confirmed/good-confidence,
**So that** a user sees where the account is actually based instead of an opaque identifier, on every surface that already renders this card with location data available (IDEA-032).

**Acceptance Criteria:**

*   **Given** `SubscribedAccountCard` receives a new optional `location: { name: string; coordinates?: { lat: number; lng: number } | null; confidence?: number | null; matchType?: string | null } | null` prop, and it is present with `isLocationTrustworthy(location)` (Story 1.6d's same imported predicate) `true`, **when** the card renders, **then** its account-identifier fallback line (`SubscribedAccountCard.tsx:29`, today `@{account.username}` — the identifier this card falls back to displaying beneath the account-page link) is replaced by `LocationLink` (Story 1.6d) rendering `location.name`.
*   **And** given `location` is absent, or present but not trustworthy, **when** the card renders, **then** it falls back to today's `@{account.username}` line unchanged — matching IDEA-032's explicit fallback behavior.
*   **And** `apps/web/src/features/events/mapper.ts`'s account-prop derivation (the block already producing `accountName`/`accountUsername`/`accountPlatform`/`accountId`/`accountHref`, ~lines 113-119) gains an `accountLocation` field derived from `event.sourceSocialMediaAccountProfile?.defaultLocation`, with `name` taken as `placeName || formattedAddress` (first non-empty) — threaded through `EventDetailViewProps` to `SubscribedAccountCard`'s new `location` prop.
*   **And** `apps/web/src/features/events/queries.graphql`'s `getEventBySlug` document's `sourceSocialMediaAccountProfile` selection gains `defaultLocation { coordinates { lat lng } placeName formattedAddress confidence matchType }` (the field already exists on the `SocialMediaAccountProfile` GraphQL type, `social-media-accounts.graphql:12` — this is a query-selection-set gap, not a resolver gap, the same class of gap Story 0.i7c's own amendment note documents for this field family) — codegen is regenerated accordingly.
*   **And** this does not change `SubscribedAccountCard`'s other adoption sites (Post Selection, Story 0.i6b; Subscribed Accounts settings, Story 0.i6c) — they simply omit the new `location` prop, and today's fallback line renders exactly as it does now, unaffected.

**Note:** Homed under Epic 0's `SubscribedAccountCard` improvement epic rather than Epic 1 or Epic 3 — this is an internal-contract change to the card itself, the same class of change Story 0.i6d already set the precedent for joining this epic directly (its own note: "FIND-008 violates this epic's existing invariant directly, so it joins rather than forming anything new"). A deviation from `event-pages-followthrough-plan.md`'s original framing (which asked to confirm Epic 1 vs. Epic 3) — recorded here per `sprint-change-proposal-2026-09-15-reusable-location-link.md`'s Section 2, since direct code inspection found neither epic actually owns this component. Registered via `bmad-correct-course` as **CC-021**.

**Depends on:** Story 1.6d (`LocationLink`), Story 0.i6a (the card's base contract).

### Story 0.i6f: Platform-icon avatar fallback and a functional subscribe/unsubscribe icon toggle

**As a** developer,
**I want** `AccountAvatar`'s fallback to show the account's platform icon instead of a generic silhouette, and `SubscribedAccountCard`'s subscribe control to become a fully functional two-state icon toggle (subscribe when not subscribed, unsubscribe when subscribed) that never flashes the wrong state while the subscription-status query is loading,
**So that** IDEA-031's two requested UI changes ship together with FIND-010's DW-009 loading-flash bug fixed as part of the same subscribe-state rendering work (IDEA-031, FIND-010/DW-009).

**Acceptance Criteria:**

*   **Given** an account with no `profileImageUrl` and a known `platform`, **when** `AccountAvatar` renders its fallback, **then** it shows the platform's icon (colored) instead of today's generic silhouette; **and** given no `platform` is supplied, it renders today's silhouette unchanged.
*   **And** the icon-selection logic is extracted from its current private home in `SubscriptionPicker.tsx` into one shared `packages/ui/src/core/platform-icon.tsx`, consumed by both callers — no duplicated logic.
*   **And** `SubscribedAccountCard`'s subscribe control becomes a single icon toggle: activating it while not subscribed calls `onSubscribe` (unchanged), activating it while subscribed calls a new `onUnsubscribe` (previously impossible from this card).
*   **And** while the subscription-status query is still loading for a logged-in user, the toggle shows a distinct neutral/pending state rather than flashing "not subscribed" (DW-009) — gated so an anonymous user (query deliberately disabled) is never stuck in that pending state.
*   **And** `EventDetailWrapper.tsx` wires the unsubscribe direction to the already-existing `removeSubscription(id, action: SoftDeleteAction!)` mutation (AD-8-compliant, already used by the Settings page), capturing the real `Subscription.id` instead of discarding it.

**Note:** Formed 2026-09-16 via `bmad-create-story` from `IDEA-031` + `FIND-010`'s `DW-009` slice, per `event-pages-remaining-backlog-plan.md`'s "one story" call. Homed under this epic rather than Epic 1/3, deviating from that plan's original "no epic" framing the same way `CC-021`/Story 0.i6e already deviated from `event-pages-followthrough-plan.md`'s framing — both are internal-contract changes to this card, the same class of change Story 0.i6d's own note set precedent for joining directly. Toggle scope (functional, not visual-only) and icon choice (`UserPlus`/`UserCheck`) confirmed with the user via `AskUserQuestion` during story creation. Full detail in `implementation-artifacts/0-i6f-platform-icon-fallback-and-functional-subscribe-unsubscribe-toggle.md`.

**Depends on:** none (no code-level dependency on 0.i6a's narrowed remaining scope).

### Story 0.i6g: Event/post-detail coauthor attribution UI with confirm-then-refetch toggle

**As a** user,
**I want** event/post detail to show the post's posted-at timestamp and render each coauthor below the original-post link as a `SubscribedAccountCard`, with a working subscribe/unsubscribe toggle for verified profiles,
**So that** I can see and act on a post's actual coauthors, not just the account I happened to be subscribed to (FIND-022, CAP-7).

**Acceptance Criteria:**

*   **Given** an event/post detail view for a post with 2+ `COAUTHOR` associations (Story 3.15),
*   **When** the page renders,
*   **Then** it shows the post's posted-at timestamp via the existing locale-aware `Intl.DateTimeFormat` pattern (`project-context.md`'s Locale-Sensitive Data Rendering rule, `EventCard.tsx`'s `formattedDate`) — no new formatter.
*   **And** each coauthor renders as a `SubscribedAccountCard` row below the original-post link, using the detail-context variant Story 0.i6c's context/variant prop provides (subscribe/unsubscribe toggle, not swipe-to-reveal delete).
*   **And** a verified coauthor/publisher profile (Story 3.14) exposes an accessible subscribe/unsubscribe icon toggle that is **confirm-then-refetch**, not optimistic: confirming the mutation, refetching/invalidating authoritative state on success, and restoring prior state on failure — the scoped exception now ratified in `project-context.md`'s UI Patterns section (added by this same course-correction). This deviates deliberately from this app's default optimistic-mutation convention (e.g. `toggleFavorite`'s ±1 pattern, BUG-008/Story 2.i1a) for this toggle only.
*   **And** a provisional identity (no stable accountId, Story 3.14) renders display-only — no toggle at all.
*   **And** subscribing to a coauthor here calls Story 3.16's unmodified `subscribeToAccount` contract, not a duplicate mutation.

**Note:** Added 2026-09-18 via `bmad-correct-course` from FIND-022's spec, CAP-7. Homed under Epic 0.i6 rather than Epic 3 or Epic 1 — this is an adoption of the shared card contract onto a new surface, the same class of change Stories 0.i6b/0.i6c/0.i6d/0.i6e/0.i6f already established as this epic's pattern, and epics.md's own prior note on Story 0.i6a anticipated exactly this landing spot. The confirm-then-refetch-vs-optimistic UI-convention conflict flagged as an open question in the spec is adjudicated by this same Sprint Change Proposal as a scoped exception (see `project-context.md`), not reopened as a broader convention change.

**Depends on:** Story 0.i6c, Story 3.15, Story 3.16.

**Amendment (2026-10-01, `bmad-correct-course`, `sprint-change-proposal-2026-10-01-multi-event-posts.md`):** Unified with Story 3.6u's source-post entries: when an event has several posts, each entry shows that post's original-post link, posted-at time and coauthors, with this story's subscribe toggle per coauthor. The embed stays on the primary post.

### Story 0.i6z: Ratchet — no display surface bypasses the card

**As a** developer,
**I want** an enforced, CI-wired guarantee that the invariant holds,
**So that** a future page can't reintroduce inline account markup instead of the card.

**Acceptance Criteria:**

*   **Given** the full codebase,
*   **When** the repo-wide sweep test runs in CI,
*   **Then** it fails if any file in post-selection, settings/account/subscriptions, subscriptions, or event/post detail renders raw account-avatar+name markup outside `SubscribedAccountCard`.
*   **And** a test asserts the card renders a defined fallback for degenerate input.
*   **And** a test asserts the `size="lg"` variant scales its adjacent text.

**Depends on:** Stories 0.i6a, 0.i6b, 0.i6c, 0.i6d, 0.i6e, 0.i6f, 0.i6g.

**Note:** Formed 2026-09-08 via `bmad-form-epics` from FIND-011 (fractional, see Story 0.i6a), BUG-005, FIND-012. Internal only for all three — UI consistency, no PRD/spine interface change. Story 0.i6f added to this Depends-on list 2026-09-16 upon joining the epic (see its own Note). Story 0.i6g (event/post-detail surface, FIND-022) added to this Depends-on list and to the sweep's covered-surfaces list 2026-09-18 via `bmad-correct-course`.

---

### Epic 0.i7: Confidence-aware Geoapify location resolution

**Invariant:** No consumer uses a Geoapify-resolved location without reading its confidence signal.

### Story 0.i7a: Carry confidence and country bias through every Geoapify response mapper

**As a** developer,
**I want** `confidence`/`matchType` captured into `LocationDetails` by all three `geoapify-client.ts` response mappers, plus a country-code bias on the schedule-geocoding call,
**So that** every consumer downstream has a signal to read instead of trusting Geoapify's top result (BUG-027).

**Acceptance Criteria:**

*   **Given** `geocodeAddress`, `reverseGeocode` and `getPlaceDetails`,
*   **When** each maps a Geoapify response,
*   **Then** the returned `LocationDetails` carries Geoapify's `rank.confidence` and `rank.match_type`.
*   **And** schedule-location geocoding passes the account's own country as a bias, so a same-named venue abroad is not preferred over the local one.
*   **And** `geocodeAddress`'s address-search lookups (the sub-venue/address-search path) request and retain the top 5 Geoapify candidates (matching the existing `getAddressPredictions` autocomplete convention), each carrying its own `confidence`/`matchType`, instead of discarding all but `data.results[0]` — giving Story 0.i7b a real candidate set to re-rank. `getPlaceDetails` and `reverseGeocode` remain single-result lookups; they are not search calls.
*   **And** `LocationDetails` gains a `countryCode` field, populated by all three mappers from Geoapify's response; the schedule-location country bias reads it from the account's own `defaultLocation.countryCode` when present, and applies no bias when absent (covering first-time resolution and accounts whose cached `defaultLocation` predates this field) — an accepted, self-healing degradation, not a blocking gap.
*   **And** existing `GeolocationCache` rows (written before this story) are evicted/replaced (per Architecture Spine AD-8, which already treats this table as evict/replace-only) rather than left to serve pre-`confidence` blobs to `adapter.ts` callers indefinitely.
*   **And** `events.graphql`'s and `geolocation.graphql`'s `LocationDetails` SDL type declares the new `confidence`/`matchType`/`countryCode` fields, so the resolver layer (which already spreads the full object through via `formatLocationDetails`) can expose them once a consumer's query requests them.

**Note:** Establishes a new invariant — a new `AD-n` on the architecture spine is written in this story, not deferred to `z` (gate §6). Amended 2026-09-13 via `bmad-epic-readiness-check` (Gate 1): the original AC assumed a single-candidate fetch could support 0.i7b's re-ranking, an account-level country field that doesn't exist anywhere in the schema, and a cache layer that would silently keep serving pre-`confidence` blobs forever (no TTL/versioning, per `cache-store.ts`). All three are corrected above rather than left to surface mid-implementation. Country-bias degradation accepted by user via AskUserQuestion.

### Story 0.i7b: Re-rank sub-venue matches using the confidence signal

**As a** developer,
**I want** sub-venue lookups ("Grand Atrium, Pakuwon Mall Jogja") re-ranked against the new confidence signal rather than taking Geoapify's first result,
**So that** a low-confidence top hit no longer wins over a correct lower-ranked one (BUG-017).

**Acceptance Criteria:**

*   **Given** a sub-venue query whose top Geoapify result is low-confidence,
*   **When** the location is resolved,
*   **Then** the result is chosen by reading `confidence`/`matchType`, not by position.

**Depends on:** Story 0.i7a.

**Note:** Requires 0.i7a's `geocodeAddress` candidate-retention amendment (top-5 candidates, not just `data.results[0]`) — without it there is no candidate list to re-rank. Surfaced during `epic-0-i7`'s `bmad-epic-readiness-check` (Gate 1).

### Story 0.i7c: Gate the event-detail map link on location confidence

**As a** developer,
**I want** the event-detail Google Maps link to use the coordinate only when the resolved location is trustworthy, and fall back to a text query otherwise,
**So that** a user is never sent to a confidently-wrong pin (IDEA-023).

**Acceptance Criteria:**

*   **Given** an event whose location resolved below the confidence threshold,
*   **When** the event-detail map link renders,
*   **Then** it falls back to a text query rather than linking the coordinate.
*   **And** above the threshold it links the coordinate as today.
*   **And** `apps/web`'s event-detail query selection set requests `locationDetails.confidence`/`matchType` (exposed per 0.i7a's SDL change) and codegen is regenerated, so `mapper.ts` can read a real `confidence` value from the query response, not just from the backend JSONB.

**Depends on:** Story 0.i7a.

**Note:** Amended 2026-09-13 via `bmad-epic-readiness-check` (Gate 1) — the original AC assumed `mapper.ts` could already read `s.locationDetails.confidence`, but the GraphQL SDL/query/codegen chain that would carry it from backend to frontend didn't exist. Added as the final AC rather than a separate story since this story is the one consuming the field.

**Note (CC-261124-vjh, approved 2026-11-27; planned, not yet built):** Also hidden for resolution `online` (11.9).

### Story 0.i7d: Expose confidence/matchType through the remaining Geoapify-consuming mutations and the location-preview query

**As a** developer,
**I want** `setAccountDefaultLocation`, `editAccountDefaultLocation`, `createUserLocation`, `updateUserLocation`, and the `previewLocation` query (all in `apps/backend/src/schema/resolvers.ts`) to expose `confidence`/`matchType` on the `LocationDetails` they return instead of silently discarding it,
**So that** the epic's invariant ("no consumer uses a Geoapify-resolved location without reading its confidence signal") actually holds for every call site into `resolveLocation`, not just the two originally scoped, and Story 0.i7z's ratchet has real behavior to enforce rather than policing consumers that were never built to read the signal.

**Acceptance Criteria:**

*   **Given** `setAccountDefaultLocation`, `editAccountDefaultLocation`, `createUserLocation`, `updateUserLocation`, or `previewLocation` resolves a location via `resolveLocation`,
*   **When** it returns that location through its GraphQL response,
*   **Then** the response type exposes `confidence`/`matchType` (via the same `LocationDetails` SDL fields 0.i7a adds) rather than the caller only ever seeing the coordinate/address fields.
*   **And** no new UX gating/warning behavior is required by this story — these flows are user-supervised (search/autocomplete/map-pin selection, or a moderator's explicit correction), a different trust model from 0.i7b/0.i7c's AI-best-effort matching; exposing the signal (not discarding it) is what closes the Gate 3 gap. A future story may add UI that reacts to a low-confidence result on these flows; that is out of scope here.

**Depends on:** Story 0.i7a.

**Note:** Added 2026-09-13 via `bmad-epic-readiness-check` (Gate 3): the epic's invariant is unqualified ("no consumer..."), but only 2 of 7 known `resolveLocation()` call sites had any story touching their confidence handling. User confirmed via AskUserQuestion to widen coverage to all 7 rather than carve out a subset. This story is the minimal, honest way to make that widened ratchet enforce something real instead of failing CI against consumers no story ever built to read the signal.

### Story 0.i7z: Ratchet — no consumer trusts a Geoapify result without its confidence signal

**As a** developer,
**I want** an enforced, CI-wired guarantee that the invariant holds,
**So that** a future consumer cannot reintroduce blind trust in Geoapify's top result.

**Acceptance Criteria:**

*   **Given** the full codebase,
*   **When** the check runs in CI,
*   **Then** it fails if any of `geocodeAddress`, `reverseGeocode` or `getPlaceDetails` in `geoapify-client.ts` returns a `LocationDetails` that drops `confidence`/`matchType`.
*   **And** it fails if `geocodeAddress`'s address-search path stops choosing among its retained candidates by `confidence`/`matchType` rather than position (Story 0.i7b's re-ranking).
*   **And** it fails if the event-detail map-link builder (`mapper.ts`) renders a coordinate link without first checking `confidence >= 0.5` and `matchType === 'full_match'` (Story 0.i7c's gate).
*   **And** it fails if any of the five GraphQL operations Story 0.i7d instrumented (`setAccountDefaultLocation`, `editAccountDefaultLocation`, `createUserLocation`, `updateUserLocation`, `previewLocation`) stops selecting `confidence`/`matchType` in its `.graphql` operation document — enforced by that story's three AST guard tests remaining present and passing in the normal test suite.

**Depends on:** Stories 0.i7a, 0.i7b, 0.i7c, 0.i7d.

**Note:** AC corrected 2026-09-13 (during this batch's own `bmad-create-story`/`bmad-dev-story` runs for 0.i7c/0.i7d) — the original wording named `resolve-account-and-locations.ts` and, later, five `apps/backend/src/schema/resolvers.ts` functions as places that must "check confidence/matchType," but none of them ever do: `formatLocationDetails()` and `resolve-account-and-locations.ts` both spread/pass the resolved object through unconditionally and never branch on these fields — by design, since the actual blind-trust protection happens upstream (0.i7b's re-ranking, before any consumer sees the result). `resolve-account-and-locations.ts` is dropped from this ratchet entirely (it supplies `countryBias` as an *input* to resolution, per 0.i7a — a different, already-covered concern, not a confidence *check* on the output). The five `resolvers.ts` functions' real obligation was never "read confidence" but "don't let the GraphQL layer discard it," which 0.i7d's `.graphql`-file guard tests already enforce mechanically (they run in the normal test suite) — restated above instead of pointing this ratchet at code that structurally cannot satisfy the original wording. User confirmed via AskUserQuestion (0.i7d's creation) to keep 0.i7d exposure-only rather than add a synthetic backend read to make the original wording literally true.

**Note:** Formed 2026-09-11 via `bmad-form-epics` from BUG-027, BUG-017, IDEA-023. Invariant rewritten at the human checkpoint from an earlier two-clause form whose second half ("prefers a correct match over blindly trusting") was unfalsifiable; these `z` criteria test the replacement directly. See `planning-artifacts/epic-formation/checkpoint-2026-09-11.md` §2. Widened 2026-09-13 via `bmad-epic-readiness-check` (Gate 3): the original AC named only 2 of 7 known `resolveLocation()` call sites, understating what the epic's own unqualified invariant claims to cover. User confirmed via AskUserQuestion to widen to all 7 (new Story 0.i7d provides the 5 additional consumers something real to enforce) rather than carve out a subset as a different trust model.

---

## Epic 2 (User Personalization) — improvement epics

### Epic 2.i1: One mutation-result handler for favorite/calendar toggles

**Invariant:** Every mutation-result handler for a favorite/calendar-toggle null-checks its payload and derives its count/state delta from the response, settling multi-item fan-outs per item.

### Story 2.i1a: Fix EventDetailWrapper's four onSuccess handlers

**As a** developer,
**I want** `EventDetailWrapper.tsx`'s four `onSuccess` handlers to null-check their response payload, derive the favorite-count delta from the response instead of assuming ±1, and settle a multi-schedule `Promise.all` per item instead of failing the whole batch on one error,
**So that** BUG-007 (no partial-failure recovery), BUG-008 (unconditional delta), and BUG-009 (unguarded field reads) are all closed in the one file where they live.

**Acceptance Criteria:**

*   **Given** any of the four `onSuccess` handlers in `EventDetailWrapper.tsx`,
*   **When** the mutation response arrives,
*   **Then** the handler null-checks the payload before reading fields (closing BUG-009).
*   **And** the favorite-count delta is derived from the response, not assumed (closing BUG-008).
*   **And** a multi-schedule `handleAddToCalendar`'s `Promise.all` settles and reports per-item outcomes rather than an all-or-nothing failure (closing BUG-007).

### Story 2.i1b: Adopt the fixed pattern to the other favorite-mutation call sites

**As a** developer,
**I want** the same null-check/derive-from-response pattern applied to the three other favorite-mutation call sites that currently replicate the old ±1 pattern (per BUG-008's and FIND-006's notes),
**So that** the fix isn't confined to `EventDetailWrapper.tsx` while the same defect persists elsewhere.

**Acceptance Criteria:**

*   **Given** each of the three other favorite-mutation call sites,
*   **When** it adopts the pattern from Story 2.i1a,
*   **Then** its `onSuccess` handler null-checks and derives its delta the same way.

**Depends on:** Story 2.i1a.

### Story 2.i1c: Add the missing automated tests for the favorite cache-sync path

**As a** developer,
**I want** automated test coverage for the unfavorite/decrement path across all four patched favorite caches,
**So that** FIND-006's untested-fix gap is closed for the favorite-cache-sync half of that finding.

**Acceptance Criteria:**

*   **Given** the four favorite caches patched by Stories 2.i1a/2.i1b,
*   **When** the test suite runs,
*   **Then** it covers both the favorite and unfavorite (decrement) paths for each.

**Note:** Residual, not addressed here: FIND-006 also names an untested scroll-anchor flicker fix that jsdom cannot exercise via Playwright — that half stays on the row.

**Depends on:** Stories 2.i1a, 2.i1b.

### Story 2.i1z: Ratchet — every favorite/calendar mutation handler follows the pattern

**As a** developer,
**I want** an enforced, CI-wired guarantee that the invariant holds,
**So that** a future favorite/calendar mutation handler can't reintroduce an unguarded read or an assumed delta.

**Acceptance Criteria:**

*   **Given** the full codebase,
*   **When** the test suite runs,
*   **Then** a regression test covers each of BUG-007's, BUG-008's, and BUG-009's exact failure modes and fails if any is reintroduced.

**Depends on:** Stories 2.i1a, 2.i1b, 2.i1c.

**Note:** Formed 2026-09-08 via `bmad-form-epics` from BUG-007, BUG-008, BUG-009, FIND-006 (fractional, see Story 2.i1c). **Open convention conflict, not resolved by this epic:** BUG-008/Story 2.i1a preserves the existing optimistic ±1 pattern; FIND-022 (a separate, unrelated row) mandates no optimistic state change — confirm-then-refetch — for its own new subscribe-toggle mutation. Whichever ships first sets the house convention for the other. Flagged in the formation report; not adjudicated here.

---

## Epic 9 (AI Prompt Filter v1.1) — feature epic formed from the backlog

### Epic 9: Boolean, nested and richer date AI event filters

**Capability:** A user describes events in one prompt using any combination of the supported criteria — including or, not, groups, rolling date spans and several weekdays — and sees exactly the events they meant, with a summary sentence that says how the prompt was understood.
**Spec:** `specs/spec-ai-prompt-event-filter/SPEC.md` (CAP-6, CAP-7). **Plan:** `planning-artifacts/ai-filter-boolean-nested-query-upgrade-plan.md`.
**Limits (spec constraints):** depth 3, 12 nodes; NOT wraps a leaf or group only and keeps events with no value for the negated field; `dayOfWeek` is the one multi-value field; multiple locations only as OR branches; the flat `EventFilterInput` stays valid as an implicit AND; absolute dates, time of day, holidays and numeric price remain caveats (v2).
**FRs covered:** FR98–FR103 (amended — PRD §3.15 and §4.18 amendment carried in Story 9.9z).

### Story 9.1a: Build the filter expression tree types, Zod schema and normalizer

**As a** developer,
**I want** one typed `FilterNode` (AND/OR/NOT over the locked leaf fields) with a shared Zod schema in `packages/domain`,
**So that** the resolvers, the Gemini transform and the compiler all validate and normalize expressions through the same rules.

**Acceptance Criteria:**

*   **Given** a candidate expression, **when** it is validated, **then** depth > 3, more than 12 nodes, a double NOT, an empty group, or a leaf outside the locked vocabulary is rejected with a reason naming the offending node.
*   **And** `normalize()` flattens nested same-operator groups, collapses single-child groups and removes duplicate leaves, and is idempotent.
*   **And** a flat `EventFilterInput` converts to an expression (implicit AND of its leaves) and back without loss.
*   **And** the schema is the only definition of these limits in the repo.

**Depends on:** none (mechanism story).

### Story 9.1b: Extend the relative date grammar with spans, multi-weekday and temporal status

**As a** user,
**I want** "next 7 days", "weekends" and "happening now" to work in a prompt,
**So that** common date phrasings become filters instead of caveats.

**Acceptance Criteria:**

*   **Given** `dateRange` with optional `spanAmount`/`spanUnit`, **when** it resolves, **then** the window widens accordingly ("next 7 days", "next 2 weeks", "rest of this month"); a THIS_MONTH anchor with a DAY/WEEK offset has defined, tested semantics.
*   **And** `dayOfWeek` accepts several values (weekends = SAT+SUN, weekdays = MON–FRI) via the existing array-capable `getDays`, and the Gemini transform extracts `temporalFilter` (TODAY/UPCOMING).
*   **And** date resolution is timezone-aware, the hardcoded 90-day fallback and the epoch-fallback trick are replaced by explicit behavior, and `offsetAmount` is bounded (absorbs FIND-083: DW-074..077).
*   **And** absolute dates, time of day and holiday names still produce a caveat.

**Depends on:** Story 9.1a.

### Story 9.2: Compile filter expressions to query conditions with NOT and null semantics

**As a** developer,
**I want** `FilterNode` compiled to the existing query DSL, with `not` supported end to end,
**So that** Discovery, Feed, Favorites, account pages and Widgets all apply expressions through one path.

**Acceptance Criteria:**

*   **Given** an expression, **when** compiled, **then** AND/OR map to DSL groups, NOT maps to `ne`/`notIn` where native and to a `not` group otherwise, and the SQL translation keeps events with no value for the negated field (NULL ≠ x).
*   **And** a flat filter and its expression form compile to identical conditions (parity test over every existing `buildEventsQueryCondition` case).
*   **And** coordinates plus adminArea in different OR branches are legal; in one leaf they yield a caveat, not an error.
*   **And** `explain-events-queries.ts` covers a wide OR tree and a NOT tree.

**Depends on:** Story 9.1a, Story 9.1b.

### Story 9.3: Expose filter expressions through GraphQL, resolvers and Widgets

**As a** developer,
**I want** expressions accepted and persisted by the events queries, saved AI filters and Widgets,
**So that** every consumer of `EventFilterInput` can carry an expression.

**Acceptance Criteria:**

*   **Given** `events.graphql`, `ai-event-filters.graphql` and `widgets.graphql`, **when** extended with a bounded `FilterNodeInput`/`FilterNode` and `dayOfWeek: [DayOfWeek!]`, **then** the resolvers validate with the Story 9.1a schema and reject invalid input with `BAD_USER_INPUT`.
*   **And** saved filters persist `{version: 2, …}` and v1 rows still load unchanged; Widgets render expressions through the same compiler, and `Widget.filters` is validated at read time instead of an `as any` cast (absorbs FIND-083: DW-078).
*   **And** `buildFeedQueryCondition` and `buildAccountEventsQueryCondition` accept expressions.
*   **And** generated GraphQL types are regenerated and committed.

**Depends on:** Story 9.2.

### Story 9.4: Upgrade Gemini extraction to expression trees with node-level caveats

**As a** user,
**I want** my grouped prompt understood correctly, and any part that cannot be understood called out,
**So that** a partly unsupported prompt still gives useful results.

**Acceptance Criteria:**

*   **Given** the single-shot structured-output prompt, **when** the prompt text contains and/or/not and grouping, **then** the response is an expression tree with few-shot examples for precedence in English and Indonesian.
*   **And** the transform validates the tree with the Story 9.1a schema and degrades node by node: an invalid or over-limit sub-expression is dropped with a caveat while the rest applies; a v1 flat response is still accepted.
*   **And** the `account` leaf reuses the existing accountId resolution (IDEA-065).
*   **And** the prompt stays single-shot with structured output only (no chat).

**Depends on:** Story 9.1a, Story 9.1b, Story 9.3.

### Story 9.4a: Wire the resolved AI-filter expression into Discovery, Feed and Favorites query building

**As a** user,
**I want** a boolean/grouped AI filter to actually apply its full logic to the events I see,
**So that** a prompt like "jazz or blues in Sleman or Bantul this weekend, not workshops" filters correctly instead of silently showing unfiltered results.

**Acceptance Criteria:**

*   **Given** `apps/web/src/features/events/use-ai-filter.ts`, **when** `resolvePromptToEventFilter` or a loaded `AIEventFilter` resolves to a non-flat expression (contains OR/NOT, or is otherwise not representable by the flat `resolvedFilter` projection), **then** the hook stores and exposes that `FilterNode` expression as part of its active-filter state, not just the lossy flat projection.
*   **And** `buildEventsQueryCondition` (`packages/domain`, the Home/Discovery query-building function) gains an optional `expression?: FilterNode` input, mirroring Story 9.3's `buildFeedQueryCondition`/`buildAccountEventsQueryCondition` precedent (compiled via `compileFilterNodeToQueryCondition` and merged identically); Discovery (`home-content.tsx`), Feed (`feed-content.tsx`) and Favorites (`favorites-content.tsx`) all pass the hook's active expression through to their respective query-building call whenever one is present, instead of only ever passing the flat filter.
*   **And** once an active filter's expression is non-flat, the previous silent fallback (an effectively empty/unfiltered flat `{}`) never happens on any of the three screens — the expression path is used end to end instead.
*   **And** no new UI/visual surface is introduced (no new component, no new display, no new copy) — this is query-building wiring only; display/summary rendering stays Story 9.5/9.6's scope.

**Depends on:** Story 9.2, Story 9.3, Story 9.4.

**Note (bmad-create-story, 2026-10-15, Gate 2 finding while drafting Story 9.4, Freya persona via `runSubagent`):** `useAIFilter`'s three consumers (`home-content.tsx`/`feed-content.tsx`/`favorites-content.tsx`) build their events query only from the flat `resolvedFilter` projection, never from an `expression` tree, even though the backend (`Query.events(expression:)`, Story 9.3) and the compiler (`compileFilterNodeToQueryCondition`, Story 9.2) already support one. Story 9.4 is the first story that can make Gemini actually produce a non-flat (OR/NOT) expression — until this story lands, a grouped/boolean prompt resolves correctly server-side but silently applies as an empty/unfiltered flat `{}` on every consuming screen, with no caveat surfacing the loss. Split out per Gate 2 (`story-split-gate.md`) rather than absorbed into Story 9.4, since it is a reusable-hook-plus-three-screens change with its own scope (props/behavior/testing), independent of 9.4's extraction-layer ACs. Lettered off 9.4 (the story whose draft scope surfaced it) per the single-story-split numbering rule, rather than Epic 0 (not a generic cross-epic tooling gap) or a shared-data-ownership slot (no new table).

### Story 9.5: Render expression summaries in English and Indonesian

**As a** user,
**I want** a sentence that shows exactly how my prompt was grouped,
**So that** I can trust the filter without an edit form.

**Acceptance Criteria:**

*   **Given** an expression, **when** the summary renders, **then** it is deterministic template output with locale-safe and/or/not words and explicit grouping, identical for identical input.
*   **And** the new date phrasings (spans, several weekdays, temporal status) render in both locales through `next-intl`.
*   **And** empty caveat strings are not joined (absorbs FIND-083: DW-086).
*   **And** snapshot tests cover `en` and `id`.

**Depends on:** Story 9.1a, Story 9.1b.

### Story 9.6: Show long expression summaries in the AI filter overlay and FilterHub

**As a** user,
**I want** a long summary to stay readable in FilterHub's single collapsed row,
**So that** complex prompts do not break the layout.

**Acceptance Criteria:**

*   **Given** an active AI filter with a long summary, **when** FilterHub renders, **then** it stays one row with truncate and expand, and caveats remain visible.
*   **And** the overlay's example prompts include one grouped example, and an over-limit prompt shows a "too complex" caveat.
*   **And** there is still no UI path that edits a saved filter.

**Depends on:** Story 9.4, Story 9.5.

### Story 9.7: Add golden-prompt evals for the AI filter

**As a** maintainer,
**I want** a fixed prompt set with expected tree shapes and caveats,
**So that** prompt or schema changes cannot silently regress extraction quality.

**Acceptance Criteria:**

*   **Given** at least 40 English and Indonesian prompts covering AND, OR, NOT, nesting, precedence, over-limit, out-of-vocabulary and off-topic, **when** the suite runs against a stub in PR CI, **then** shape and caveat expectations are asserted.
*   **And** a nightly run against Gemini is wired behind a flag and reports drift.
*   **And** this story closes sprint action item `retro-7-1`.

**Depends on:** Story 9.4.

### Story 9.8: Rate-limit prompt resolution

**As a** user paying for my own Gemini key,
**I want** `resolvePromptToEventFilter` to be rate limited,
**So that** bigger prompts and retries cannot burn my quota unnoticed.

**Acceptance Criteria:**

*   **Given** an authenticated user, **when** they exceed the per-user limit on `resolvePromptToEventFilter`, **then** the mutation returns a typed rate-limit error without calling Gemini.
*   **And** the limit is configurable and covered by a test (absorbs BUG-060: DW-082).
*   **And** the per-user counter is persisted in Postgres via Drizzle (a new, narrowly-scoped table + migration — this stack has no Redis/in-memory layer to count against across Lambda invocations), not an in-process counter that resets per cold start.
*   **And** this limiter is a distinct, additional guard layered on top of — never a replacement or reimplementation of — the per-key lock/timeout/backoff `resolvePromptToEventFilter` already inherits today via `callGemini` → `callVendor` (Story 0.i2a/0.i2c, confirmed adopted in `apps/backend/src/lib/ai-gateway/adapter.ts`): that mechanism bounds concurrent/duplicate-billable calls on one Gemini key; this story bounds how often one *user* may call this *mutation* regardless of key contention. The two must not be merged into one check.

**Depends on:** none.

**Note (epic-9-readiness, 2026-10-14, Gate 1 + Gate 3):** Gate 1 flagged that the AC as originally written didn't say where rate-limit state lives, and this stack has no cache/in-memory layer durable across Lambda invocations — corrected above to a Postgres table. Gate 3 checked this against Epic 0.i2 (Guarded outbound vendor calls, `in-progress`/`review`), which already names `resolvePromptToEventFilter`'s underlying `callGemini` call as adopted onto its guarded wrapper (Story 0.i2c) — verified live in `adapter.ts`/`gemini-client.ts`. That wrapper provides a per-key lock, not a per-user request-volume quota, so this is not a duplicate mechanism, but the AC is corrected above to say so explicitly rather than leaving the boundary implicit. No new reusable Epic 0 utility is warranted: resolvePromptToEventFilter is the only consumer of a per-user mutation-rate-limit today, matching this project's own precedent (Story 3.7e's Gate 3 note) of deferring generalization until a second consumer actually appears.

### Story 9.9z: Ratchet — every filter consumer goes through the shared compiler

**As a** maintainer,
**I want** a failing test if any `EventFilterInput` consumer bypasses the Story 9.2 compiler,
**So that** a second filter path cannot reappear.

**Acceptance Criteria:**

*   **Given** a repo-wide sweep test, **when** any consumer of `EventFilterInput` builds a query condition without the shared compiler, **then** the test fails.
*   **And** the flat/expression parity test from Story 9.2 runs in CI.
*   **And** PRD §3.15 and §4.18 and the `filter-vocabulary.md` companion are amended for expressions and the date grammar (FR98–FR103).

**Depends on:** Stories 9.2, 9.3, 9.4.

**Note:** Formed 2026-10-14 via `bmad-form-epics` (scoped pass) from IDEA-069 (driving), FIND-083 (carved from FIND-018) and BUG-060 (carved from BUG-011). Feature epic: the `z` ratchet is optional and was included because the epic's justification is the shared compiler. Remaining FIND-018 scope (DW-083/084/085) and BUG-011 scope (DW-066/067/068) stay on the board.

## Epic 10 (Background vendor jobs) — feature epic formed from the backlog

### Epic 10: Background vendor jobs: one engine, one Jobs page

**Capability:** A user or moderator who starts work that takes longer than a request (re-fetching a post, a profile lookup at subscribe) sees it run in the background and can check its progress and result in one place. It finishes even when a vendor is slow, over quota or fails over, and starting it twice never costs twice.
**Spec:** `bmad-prd` first (`epic-formation-gate.md` §2): the PRD has no section for a Jobs page, so a new capability section plus amendments to §3.7, §3.9.3 and §3.11 land before any story below starts. **Evidence and decisions:** `planning-artifacts/background-vendor-jobs-design-notes-2026-11-02.md`. **Profile-lookup design:** `planning-artifacts/profile-lookup-fallback-and-ux-2026-10-31.md`.
**Decisions already taken:** vendor chain `brightdata,apify` for posts (owner decision 2026-11-11, OI-1; profile lookup keeps Apify first); a rescrape runs when the cover link has expired, the cover is low resolution (`s640x640` or smaller) or slides are missing or unknown; fresh links are saved to `posts` (never the caption); when the budget runs out the job continues on the stored images with a banner and a Retry button; a late vendor result is still collected; the same input re-attaches to the running job; a subscribe job reserves a slot against the subscription cap.
**FRs covered:** FR116 to FR130 (PRD 3.18 and the sections it amends; assigned 2026-11-02).

### Story 10.1a: Build the job engine core: record, lifecycle, runner and sweep

**As a** developer,
**I want** one job record with a typed lifecycle and a worker that runs it off the request path,
**So that** any vendor-backed action returns a job id at once and finishes inside its own budget.

**Acceptance Criteria:**

*   **Given** a job type registered in the engine's registry, **when** `startJob(type, input, owner)` runs in the API Lambda, **then** a job row (type, owner, input key, status, phase, deadline, result, attempts) is written and the job type's host Lambda (scraper or AI-processor, named by the type's definition) is invoked asynchronously through the AD-41 invoke seam; the call returns the job id in under one second.
*   **And** the worker runs the handler inside the job's deadline (about 150 s per attempt within the scraper Lambda's 300 s), records phase changes, and ends the job FAILED with a reason when the handler throws and EXPIRED (reason TIMED_OUT) when the deadline passes; the deadline is the job type's own bound, separate from the per-attempt cap, and a job may go to WAITING (PRD FR117).
*   **And** the new `AD-n` explicitly resolves cross-Lambda phase hand-off: a job whose phases need different Lambda capabilities (a vendor-scrape phase, which needs the Scraper Lambda's vendor tokens and `BRIGHTDATA_DATASET_ID`, versus a Gemini/face-blur extraction phase, which needs the AI-processor Lambda's `sharp`/`face-api` bundle and has no vendor tokens at all) hands off between them via the same async-invoke seam, carrying only the job id and phase across the hop, never a vendor token or a caption. This is not optional scaffolding — Stories 10.6 and 10.9 each describe a refresh-then-extract job that spans exactly this boundary, so the engine core must name the mechanism before either story can be built, not discover it mid-implementation.
*   **And** a database-only sweep, run every 5 minutes by its own rule, ends running jobs past their deadline, releases their locks, and clears retained captions and previews older than the apply window (absorbs FIND-086 finding 1 and FIND-111 finding 1).
*   **And** the job table references `apify_pending_jobs`, `brightdata_pending_jobs`, `scraper_actor_runs` and `vendor_call_locks` rather than replacing them, and `manual_extraction_jobs` is untouched (the decision to migrate it is Story 10.9's).
*   **And** the CDK grants the API Lambda invoke on the scraper Lambda and declares an explicit timeout on any new/modified Lambda configuration and IAM access matching every referenced env var/queue/secret, in the same shape Stories 0-i3b/0-i3c will later enforce automatically — Epic 0.i3's own invariant-sweep suite (0-i3a) is itself still unstarted, so there is no live CI check to "pass" yet; this bullet is satisfied by manual compliance with the pattern, re-verified once 0-i3b/0-i3c land. `docs/infrastructure/architecture-diagram.md` and `high-level-overview.md` show the new table and invoke path.
*   **And** a new `AD-n` records the engine rule (a vendor-backed action that can exceed a few seconds runs as a job) and AD-41 is amended to name the engine as its worker.
*   **And** the job record carries `trigger` (`USER` or `SYSTEM`) and its owner is required for a `USER` job only, enforced in the database; no system job type and no entry point for one is built in this epic (PRD §3.18, FR130).

**Depends on:** none for starting the build (mechanism story; the design decisions this AD needs — worker host, job-table relation to the four existing tables, slot-reservation storage — are already settled by the design notes and by this story's own AC, so no separate architecture-pass prerequisite is needed). Soft ordering only: Epic 0.i3 (Stories 0-i3a/0-i3b/0-i3c, all `backlog`) is not a blocker, but its eventual Lambda-timeout/IAM-grant checks must pass once they exist, so the CDK change should anticipate them now. Readiness-check (this sweep) validated the story as buildable as one story with the AD embedded, not split.

### Story 10.2: Build the post-scraper provider chain with failover and quota skip

**As a** developer,
**I want** a post-scraper chain that mirrors the profile chain and covers Apify and Bright Data,
**So that** a rescrape tries each provider in order and moves on when one fails or is over quota.

**Acceptance Criteria:**

*   **Given** `POST_SCRAPER_PROVIDER_ORDER` (default `brightdata,apify`, owner decision 2026-11-11, OI-1) and a budget, **when** a post URL is fetched, **then** each adapter runs through the guarded vendor call (capacity, degraded-provider and DPA gates, usage recorded), declares `minBudgetMs`, and an adapter that throws, returns nothing or is over quota hands over to the next one; each adapter considered writes one attempt row (outcome, budget, elapsed).
*   **And** the Bright Data adapter fetches one post through `/datasets/v3/scrape` on the posts dataset with `[{url}]` (synchronous, then polling the snapshot inside the budget) and maps it with `mapBrightDataRecordToScrapedPost`; the Apify adapter keeps `getPostByUrl`; both return the cover and the slides, and the slide list never contains the cover (the source fix for BUG-261102-4rm).
*   **And** an exhausted Apify monthly cap is remembered for the rest of the usage cycle, so the chain skips Apify without a refused call (absorbs IDEA-101); an empty or unreadable vendor result throws so the next adapter is tried.
*   **And** the credential used per call depends on the job type (the app-funded key today; a contributed key only for its owner's own subscription, per Story 3-4b AC6), so 3-4b can plug in without changing the chain.
*   **And** the transient-error classifier is shared, not copied a fourth time (FIND-082).

**Depends on:** Story 10.1a (attempt rows).

### Story 10.3: Add reuse and admission control to job start

**As a** user,
**I want** starting the same work twice to join the running job, and starting several at once never to push me past my plan or be turned away,
**So that** I never pay twice, never exceed my subscription cap and never get a refusal for work I am allowed to start.

**Acceptance Criteria:**

*   **Given** a non-terminal job of the same type and input for the same user, **when** it is started again, **then** the existing job id is returned (outcome `REUSED`, no new row, nothing invoked) and two simultaneous starts give one job. A job type may declare `sharedAcrossUsers` (default false; its result is then public by contract): for such a type, a different user's start becomes a `WAITING` follower of the first user's admitted job, holds no place, and ends with the leader's outcome and result (also when the leader is swept as expired). No type is flagged here; fixtures prove it, and Stories 10.6 and 10.7 flip the flag. (`SCRAPE_IN_PROGRESS` is replaced in the adoption stories 10.6 and 10.10, not here.)
*   **And** admission is per user account and atomic (one transaction holding a row lock on the user), and applies to user jobs only (system jobs, FR130, use and wait for no user's places). A job holds a place from its admission until it ends or goes `WAITING`; at most `MAX_CONCURRENT_JOBS_PER_USER` (default 3) places are held, every job type counts, and a `QUEUED` (not admitted) or `WAITING` job holds none (PRD §3.18, FR121).
*   **And** a job started over the limit is accepted as `QUEUED` and promoted oldest first (by `queued_since`) when a place frees: at the end of a worker run, after a failed start, on cancel and in the 5-minute sweep, so a lost wake-up cannot strand it. At most `MAX_QUEUED_JOBS_PER_USER` (default 10) may wait, a start beyond that is refused (`JOB_QUEUE_FULL`), and a job queued longer than `JOB_QUEUE_MAX_WAIT_MINUTES` (default 30) ends `EXPIRED` with `WAITED_TOO_LONG` in the same sweep.
*   **And** a `WAITING` job is re-admitted like a new start (`readmitWaitingJob`: back to the queue, then promotion), called by the sweep when its `resume_at` is due and by event sources; the worker's claim no longer takes a `WAITING` row (it would bypass admission). `cancelJob` ends an owned job `FAILED`/`CANCELLED`, releases its place and slot and promotes the next. (Resolves the Story 10.1a code-review findings 2 and 9b: the resume driver and the single admission function.)
*   **And** the subscription cap is built here (IDEA-008 had not landed; no cap exists in the code): `MAX_SUBSCRIBED_ACCOUNTS_FREE_USER` (default 5) applies to every non-moderator (moderators exempt, still bound by the job limit; no tier model yet), counts active subscriptions plus reserved slots (non-terminal jobs of a type that reserves one), never removes an existing subscription, and uses no slot for an account the user already holds. It is enforced in `subscribeToAccount` (check and insert in one transaction under the user lock, before any classification or scrape starts) and in `removeSubscription` RESTORE. A refusal is typed (`SUBSCRIPTION_CAP_REACHED` with `activeCount`, `reservedCount`, `cap`); the refusal screen is Story 10.3a (PRD §6, FR122).
*   **And** the 10-minute rescrape cooldown starting only when a vendor call ran is already built (PR #184); it must stay green.
*   **And** concurrency tests on real Postgres: six simultaneous starts for one user admit exactly three and queue the rest; five slot-reserving starts for a user holding none give three admitted, two queued and a sixth refused by the cap; two simultaneous starts, and two simultaneous `subscribeToAccount` calls, for a user holding four subscriptions give exactly one success; the same input started twice at once gives one job; a follower settles with its leader's outcome.

**Depends on:** Story 10.1a and its review follow-ups (PR #219).

### Story 10.3a: Show the subscription cap refusal and the upgrade call to action

**As a** user who tried to follow another account while at my limit,
**I want** to be told how many accounts I have added and how many are being added, and to see an Upgrade button marked "coming soon",
**So that** I understand why it did not work and what will change later.

**Acceptance Criteria:**

*   **Given** a subscribe (or restore) refused with `SUBSCRIPTION_CAP_REACHED`, **when** the web app shows the result, **then** it says in plain words how many accounts are added (`activeCount`), how many are being added (`reservedCount`) and the limit (`cap`), instead of a generic error, and the subscribe action is blocked (PRD §6 Reserved Slots, Upgrade CTA).
*   **And** an "Upgrade" call to action is shown in its place in a defined "coming soon" state (no paid tier exists), built as a reusable component in `packages/ui` and rendered from `apps/web`; showing it fires the PostHog event `subscription_cap_upgrade_cta_shown { accountId, currentSubscriptionCount }` and clicking it fires `subscription_cap_upgrade_cta_clicked`, both snake_case like the existing events and sent through `@festgrid/analytics`.
*   **And** all copy exists in English and Indonesian under one `SubscriptionCap` next-intl namespace (title, the added-and-being-added message with counts, the upgrade button, the coming-soon note); the exact keys are fixed in the story. A refusal for a moderator never occurs (exempt), and a votes action is never blocked.
*   **And** the flow, states and copy are designed through `bmad-ux` before the build, and a story-level Gate 2 decides whether the call to action is its own `packages/ui` primitive.

**Depends on:** Story 10.3. Closes the UI half of IDEA-008.

### Story 10.4: Build the Jobs page and the inline job progress component

**As a** user or moderator,
**I want** to see my running and finished jobs in one place and to watch a job where I started it,
**So that** long work never freezes the screen and I can leave and come back.

**Acceptance Criteria:**

*   **Given** the GraphQL `job(id)`, `myJobs` (cursor-paginated) and `activeJobs`, **when** the Jobs page loads, **then** it lists the user's jobs (a moderator also sees all users' jobs and the system jobs behind a filter; an ordinary user sees only their own user jobs (FR130)) with type, status, start time and elapsed time; the detail view shows the phase stepper, the provider, the per-attempt history (which adapter ran and why it switched), the reason a job ended degraded, and a Retry button.
*   **And** the inline component polls a job and shows its stepper in a dialog that can be dismissed; reopening the same action re-attaches to the running job.
*   **And** the inline component can be minimized to a small indicator at the place the action was started and re-opened at the job's last progress (the current step and the steps already done), on that page or from the Jobs page, also after navigating away, reloading or opening another device, because its state comes from the job on the server and never from the browser's memory; minimizing or closing never stops the job; the component is shared, so every job type's start point uses it (PRD §3.18, FR123; added 2026-11-11).
*   **And** a `QUEUED` job shows that it is waiting for a place, with its position and the reason (the user's limit is full), and a `WAITING` job shows what it waits for and until when (for example "next retry at 14:20"), in the list, the detail view and the inline component; changes between queued, running and waiting are announced to assistive technology (PRD §3.18, FR117, FR121; added 2026-11-02, extended 2026-11-11).
*   **And** the list uses the shared list-pagination controller (Epic 0.i5) and account rows use `SubscribedAccountCard` (Epic 0.i6); copy exists in English and Indonesian and status changes are announced to assistive technology.
*   **And** the flow is designed through `bmad-ux` before the build.

**Depends on:** Story 10.1a; Story 0.i5a (shared pagination/filter controller) and Story 0.i6a (`SubscribedAccountCard` base contract) — both `review` status (built, not yet merged), safe to adopt now per this project's standing convention for `review`-status prerequisites. Soft ordering only on Stories 0-i5z and 0-i6z (the ratchets that will CI-enforce this adoption repo-wide): both are still `backlog`, so they cannot yet fail on this story, but the Jobs list and its account rows must comply with the shared controller/card from the start so they are not caught by either ratchet once it lands. Stories 0-i5c, 0-i6b and 0-i6d (adoption of the same mechanisms onto *other*, unrelated surfaces — moderator-tools pages, Post Selection, `AccountAvatar`'s border token) are not dependencies of this story at all.

### Story 10.5: Collect late vendor results and finish the job

**As a** moderator,
**I want** a vendor result that arrives after a job's deadline to still be used,
**So that** a Bright Data snapshot that takes hours heals the post instead of being paid for twice.

**Acceptance Criteria:**

*   **Given** a Bright Data snapshot still running when a job's deadline passes, **when** the job ends, **then** the snapshot id stays linked to the job; when it finishes later (webhook or sweep poll) its records are processed, the job records "completed after deadline", and for a rescrape job the fresh links are saved to `posts`.
*   **And** the sweep waits for a snapshot Bright Data still reports as running instead of sending it to the paid Apify fallback, up to a configured bound after which the job expires with a reason (absorbs IDEA-102). While it waits the job is `WAITING` and holds no place (FR121).
*   **And** a duplicate delivery is a no-op.

**Depends on:** Stories 10.1a, 10.2.

### Story 10.6: Move the moderator re-extract rescrape onto the engine

**As a** moderator,
**I want** Re-extract to fetch fresh image links in the background,
**So that** the preview reads every slide even when the stored links have expired or were never captured.

**Acceptance Criteria:**

*   **Given** a stored post, **when** the moderator clicks Re-extract, **then** a job starts at once and the preview runs after a refresh phase; the refresh runs when the cover link has expired, the cover is low resolution (`s640x640` or smaller in `stp`), or slides are missing or unknown (null post type and null slide list).
*   **And** the job type `reextract-post` is a **two-phase engine job that owns the result** (product owner, 2026-11-11): phase 1 (refresh) runs in the Scraper Lambda; phase 2 (the preview extraction) is handed off to the AI-processor Lambda (AD-53 hand-off); the preview result lives on the engine job (`result_data`), and the existing preview and apply queries and mutations are served from it, so the moderator screen keeps working. This overlaps PRD OI-4 (whether `manual_extraction_jobs` moves onto the engine, Story 10.9): this story moves the RE-EXTRACT PREVIEW only; `manual_extraction_jobs` keeps serving the other callers until 10.9.
*   **And** the refresh uses the post chain (Story 10.2) with **this job type's own order, Apify then Bright Data** (product owner, 2026-11-11: a moderator is waiting; Apify answers in seconds with full-size images, Bright Data needs 90 s and returns 640 px); the default `brightdata,apify` stays for background work. On success the fresh cover link, slides, expiry and post type are saved to `posts` (never the caption, never an empty slide list over a non-empty one, never a 640 px cover over a full-size one), amending AD-12 and AD-40. A Bright Data snapshot that outlives the refresh budget is linked to the job and its late result saves the fresh links through this type's late-result handler (Story 10.5).
*   **And** when the budget runs out or every provider fails, the preview continues on the stored images and the job result reports which images are available and read and what is missing (the banner and Retry button are Story 10.6a).
*   **And** a post whose account is PERSONAL or AWAITING_APPROVAL is refused with its reason (AD-34).
*   **And** BUG-099's cases are tests (a carousel with an expired cover reads all its slides; a cover failure still reads the slides), and on prod `/p/DcntzF0mB7z/` reads 5 images (closes BUG-099).

**Split 2026-11-11 (product owner):** the moderator screen changes (a banner naming what is missing, a Retry button, and the Re-extract progress that can be minimized in the source-post panel and re-opened at its last progress, in the same panel or from the Jobs page, without restarting the job; FR123) are **Story 10.6a**, after Story 10.4.

**Depends on:** Stories 10.1a, 10.2, 10.3, 10.5.

### Story 10.6a: Show the Re-extract progress, the missing-images banner and Retry

**As a** moderator,
**I want** to see what Re-extract is doing, to minimize it and open it again where I left off, and to be told when images were missing,
**So that** a slow refresh never blocks me and I can retry it.

**Acceptance Criteria:**

*   **Given** a Re-extract job (Story 10.6), **when** the moderator minimizes the progress in the source-post panel, **then** it can be re-opened at its last progress, in the same panel or from the Jobs page, without restarting the job (Story 10.4's shared component, FR123).
*   **And** when the refresh failed or ran out of budget and the preview continued on the stored images, a banner names what is missing and a Retry button starts the refresh again.
*   **And** all copy exists in English and Indonesian under one next-intl namespace fixed in the story; the flow, states and copy are designed through `bmad-ux` before the build.

**Depends on:** Stories 10.4 and 10.6.

**Story file (2026-11-13):** `implementation-artifacts/10-6a-show-the-re-extract-progress-the-missing-images-banner-and-retry.md`. The owner-confirmed UX spec (choice 10, naming the missing images) needs a small backend addition that Story 10.6 did not make: the refresh report and a per-image availability list are exposed as a moderator-only `Job.refresh` through the existing job read, with the per-image list written into the job result by the preview phase. No migration, service or queue.

### Story 10.7: Move subscribe and profile lookup onto the engine

**As a** user subscribing to an account,
**I want** the subscribe to return at once and the profile lookup, classification and first scrape to run as a job I can follow,
**So that** a slow vendor never shows me a generic error.

**Acceptance Criteria:**

*   **Given** the AD-41 flow, **when** a user subscribes, **then** the request returns fast and the lookup, classification and first scrape run as one job on the engine, using the profile chain with each adapter's `minBudgetMs`.
*   **And** a lookup that outlasts the interactive budget falls back to the background phase with the UX flow from IDEA-261031-nts (its decisions D1 to D4 settled first).
*   **And** the slot reservation of Story 10.3 applies, and the worker checks that the account is public (absorbs FIND-079).
*   **And** when the job ends because the account was not found, is private, or no provider could be reached, no subscription remains, the slot is released, and the user is told the reason in plain words; Retry starts the job again, reserving a slot again (PRD §3.7, FR126, FR122). **This amends Architecture Spine AD-41 Rule 1** ("the subscription always succeeds"), which predates the job engine and described only the classify-account path; this story is where the amendment lands, since it is the one that changes `subscribeToAccount`'s outcome on these failures. AD-41's text gains a pointer to this story the same way Story 10.1a's AD-n amendment is recorded there.
*   **And** the job appears on the Jobs page.

**Depends on:** Stories 10.1a, 10.2, 10.3, 10.4. Needs `bmad-ux` and the IDEA-261031-nts decisions.

### Story 10.8: Auto-extract the first posts after subscribe and route the wizard to the feed

**As a** new subscriber,
**I want** the first posts of an account I just followed to be extracted without waiting for the daily batch,
**So that** the feed shows events soon after I finish onboarding.

**Acceptance Criteria:**

*   **Given** a successful first-scrape job, **when** new posts are saved, **then** they are queued for extraction within the Gemini daily request budget (rate-limit-aware), and the onboarding wizard routes to the feed with the job's progress visible.
*   **And** PRD §3.11 is amended for the redirect and the auto-extract behavior.

**Depends on:** Story 10.7.

### Story 10.9: Move AI-assisted correction onto the engine and let it re-scrape

**As a** moderator,
**I want** AI-assisted correction to appear with my other jobs and to re-scrape a post whose caption or images no longer exist,
**So that** I can still correct it.

**Acceptance Criteria:**

*   **Given** correction jobs (`manual_extraction_jobs`, CORRECTION mode), **when** the Jobs page lists jobs, **then** they appear through an adapter with no data migration; the decision to migrate the table is recorded here.
*   **And** when a post's caption or images are missing, the moderator can trigger a rescrape through the chain, including the CURATOR_GUIDE carve-out that narrows Story 3.4o's blanket hold (absorbs IDEA-047).

**Depends on:** Stories 10.1a, 10.2, 10.4, 10.6.

### Story 10.10: Run extract-by-URL as a job

**As a** user submitting a post URL,
**I want** the scrape and extraction to run as a job,
**So that** a slow vendor does not hit the 28-second request limit.

**Acceptance Criteria:**

*   **Given** `extractEventDataFromUrl`, **when** a URL is submitted, **then** a job id is returned, the scrape (through the chain) and the Gemini call run in the worker, and the inline component shows progress.
*   **And** the synchronous path is removed (IDEA-261102-dkk).

**Depends on:** Stories 10.1a, 10.2, 10.4.

### Story 10.11: Show progress for a subscribed account's "refresh now"

**As a** subscriber,
**I want** to see progress when I ask for an account's posts to be refreshed,
**So that** I know it is running and when it is done.

**Acceptance Criteria:**

*   **Given** the existing on-demand scrape (`trigger-scrape-for-account.ts`), **when** a user triggers it, **then** a job is linked to the queued run, progress and result show on the account page and the Jobs page, and a second trigger for the same account re-attaches instead of scraping again (IDEA-261102-xrx).

**Depends on:** Stories 10.1a, 10.3, 10.4.

### Story 10.12: Run CLI-only admin batch operations as jobs

**As a** moderator,
**I want** long admin operations to run as jobs I can start and watch,
**So that** I do not need a developer with a shell.

**Acceptance Criteria:**

*   **Given** moderator payload reprocessing, **when** it is triggered, **then** the enqueue, the consumer and the status run through the engine (absorbs BUG-014).
*   **And** for the event dedup drain, expiring stale match suggestions, replaying late Bright Data snapshots and the post-media, thumbnail and legacy-slug backfills, each is either moved (dry run then apply as two phases, writer credentials staying in the worker's secret) or recorded as staying a CLI with its reason; moderators see them on the Jobs page (IDEA-261102-v9l).

**Depends on:** Stories 10.1a, 10.4.

### Story 10.12a: Run manual post selection as a job

**As a** user selecting posts to extract by hand,
**I want** the extraction to show on the Jobs page, to stay open until my posts are settled, and to tell me when it has finished,
**So that** I can leave the selection screen and still know which of my posts were read.

**Acceptance Criteria:**

*   **Given** a user confirms a selection on the post selection screen (PRD §3.10), **when** `selectPostsForExtraction` runs, **then** the Gemini key-quota check and the subscription check run first and refuse as today (`QUOTA_EXHAUSTED`, `FORBIDDEN`) before any job exists; otherwise one `EXTRACT_SELECTED_POSTS` job is created for the whole selection (input key: the sorted post ids), and the mutation still returns the selected posts with their `extractionStatus` and now also the job id. A selected post that is `PENDING` or `ATTEMPT_FAILED` can start; an `ATTEMPT_FAILED` post is started over and its automatic retries reset (AD-52 Rule 6).
*   **And** each post still goes through `enqueuePostForProcessing`'s atomic claim unchanged; a post already extracted or in flight (a non-null cursor counts as in flight, AD-47 Rule 5a) is skipped and counted in the job's result, not treated as an error, and when no post can start the selection is refused with today's `BAD_REQUEST` or `CONFLICT` reasons. Starting an identical selection again returns the same job (Story 10.3 reuse).
*   **And** the job's progress and ending are read from the posts' own `extractionStatus`, `extractionFailureReason` and `extractionNextAttemptAt`, which stay the single source of truth (no second per-post status is stored). It shows "N of M finished" and the step it is at (extracting, or "waiting to retry a post at 14:20"). A post is finished when it is `PROMOTED` or `NOT_EVENT` (one flagged `extraction_partial`, AD-50, is counted separately in the result) or `ATTEMPT_FAILED` with `extractionNextAttemptAt` null (given up, with its plain-words reason). **The job stays open (`WAITING`) while any of its posts is `QUEUED`, `EXTRACTING` or `ATTEMPT_FAILED` with a retry due**, so a retry that succeeds completes the job.
*   **And** the job ends `SUCCEEDED` when every started post is `PROMOTED` or `NOT_EVENT`, and `SUCCEEDED_WITH_LIMITS` with `SOME_POSTS_NOT_EXTRACTED` when every post is finished but one failed for good or went back to `PENDING` (its claim expired). Its bound is `JOB_EXTRACTION_DEADLINE_MINUTES` (default 1560, 26 hours: AD-52's 24-hour window from the first failure plus the first attempt and the last retry; the dev checks it against AD-52's constants); a job still open then ends `SUCCEEDED_WITH_LIMITS` and any retries still due carry on by themselves. Retry on the job reselects the posts that were not extracted, which resets their automatic retries.
*   **And** the job learns that a post settled or failed from every place that writes that outcome: the extraction-finished write, the stepped chain's stop path (a multi-slide post finishes at its last step, AD-47 Rule 5b, not at its first), and the failed-attempt ledger write (AD-52 Rule 4), so "waiting to retry" shows at once; the sweep covers a post whose job died silently. **The link from a post to its open job must survive retries and resume passes**, which re-enqueue from the post and not from the original queue message, so it is looked up from the job's stored list of post ids (an indexed lookup, not a scan) and not carried only on the message.
*   **And** the job takes a running place only while it starts the extraction (claim and enqueue, seconds); after that it is `WAITING` and holds no place through the extraction steps and any automatic retry, because that work is done by the extraction pipeline (a post's re-scrape of expired images, AD-51 Rule 4, is bounded there: at most 2 per post, through the guarded vendor wrapper and the account-type gate, sharing the re-extract cooldown ledger). When no place is free at the start the job is `QUEUED`: its posts stay `PENDING`, the screen marks them as waiting and keeps them unselectable, the quota is checked again when it starts, and posts the quota no longer covers are skipped and counted (PRD §3.10, FR129). Completion is an event (the settle check above), not a re-admission.
*   **And** the job appears on the Jobs page with the number of posts and, when every post belongs to one account, its handle; Story 10.13's notification applies, and the push names the job type and that handle, or the number of posts, never a caption.
*   **And** the selection screen uses Story 10.4's shared inline component: the job's progress can be minimized and re-opened at its last progress, on the screen or from the Jobs page (FR123).
*   **And** the wizard's selection step shows the job's progress after confirm and lets the user continue to the feed (PRD §3.10 Wizard Integration, §3.11, FR127).
*   **And** integration tests cover: quota refusal before any job exists; two identical selections give one job; an overlapping selection skips the claimed posts; a full limit queues the job and a finishing job starts it; a post that fails and then succeeds on its automatic retry completes the job; a post that gives up ends the job `SUCCEEDED_WITH_LIMITS`; a stepped post finishes the job only at its last step.

**Depends on:** Stories 10.1a, 10.3, 10.4. Reads AD-46 to AD-52 (stepped extraction and the retry ledger, merged 2026-11-09 and 2026-11-10) and PRD §3.10's six statuses.

**Note:** Numbered `10.12a` so the already-referenced `10.13` and `10.14z` keep their numbers. Added 2026-11-02 at the product owner's request ("everything into one epic"); backlog row IDEA-261102-tov. Rewritten 2026-11-11 after master's stepped extraction and two product owner decisions: the job stays open through automatic retries, and it counts as a vendor job.

### Story 10.13: Notify when a job finishes

**As a** moderator,
**I want** to be told when a long job finishes,
**So that** I do not have to keep the page open.

**Acceptance Criteria:**

*   **Given** a finished job (including a late result marked "completed after deadline"), **when** its owner was not watching it, **then** the owner is told in-app always (the Jobs entry in the user menu shows the count of jobs ended since last opened) plus push through the existing FCM channel and `pushNotificationsEnabled` setting (default on, no new consent screen, no email); one push per job, merged into one when several end within `JOB_NOTIFY_WINDOW_MINUTES` (default 10); the push names only the job type and the account handle, never a vendor, caption or post content (PRD §3.18, FR124 — this is the main, already-settled FR124 requirement and applies to every job owner, not only moderators; it is **not** gated on Epic 0.i1).
*   **And** a system job has no owner and is announced to no user (PRD §3.18, FR130).
*   **And**, additionally, **when** the job's owner is a moderator, **then** a templated, throttled notification also goes out through Epic 0.i1's shared moderator-notification helper, `notifyAllModerators(templateKey, vars, { recipientUserId, entityKey })` (Story 0.i1a, built; its single-recipient mode addresses only that moderator and refuses anyone who is not an active moderator), with the job owner as the recipient, a job-finished template added to the helper's domain contract, the job id as the throttle entity, and a link to the Jobs page. A non-moderator owner never reaches it and a system job notifies no one. (Amended 2026-11-14: 0.i1a gained the single-recipient mode, so the earlier "extend 0.i1a or build a thin helper" choice is settled; this story only adds its own template key, review path and entity rule.)

**Depends on:** Story 10.1a and Story 0.i1a (built, with its single-recipient mode; it is needed for the moderator channel only — the in-app/push channel above does not depend on Epic 0.i1).

### Story 10.14z: Ratchet: no Lambda reaches a vendor call without registering the adapters

**As a** developer,
**I want** a test that fails when a Lambda entry can call a vendor but never registered the adapters, and when a resolver calls a vendor outside the engine,
**So that** the 2026-10-31 failure (the API Lambda threw "No scraper adapter registered") and a return to synchronous vendor calls in the request path cannot recur.

**Acceptance Criteria:**

*   **Given** every Lambda entry in `apps/infrastructure/lib/festgrid-backend-stack.ts`, **when** a test bundles it with esbuild and reads the metafile (the method of `lambda-sharp-isolation.test.ts`), **then** each entry whose bundle reaches `getScraperAdapter`, `getProfileScraperAdapters` or `fetchScrapedProfile` also reaches `lib/scraper/register-adapters.ts`, and the failure names the entry. The test is written red first against today's `lambdas/api.ts`. **BUG-261102-00r's fix is local-only as of this epic's formation** (branch `fix/bug-100-api-lambda-registers-scraper-adapters`, commit `2fea660e`, not on master); if it merges before this story is built, master's `lambdas/api.ts` will no longer exhibit the bug, so there is nothing live left to go red against. In that case the red-first run is produced either by (a) a committed synthetic fixture entry (a minimal esbuild bundle that reaches a vendor-call function without importing `register-adapters.ts`) that proves the detector's failure path without depending on live repo state, or (b) a one-time local revert of the BUG-261102-00r merge commit to confirm the test fails, then restoring it — recorded in this story's Dev Notes as a manual verification step, not left as a provable commit. Prefer (a): it keeps the ratchet self-verifying.
*   **And** a boundary test (the method of `eslint-enforcement.test.ts`) fails when a file under `apps/backend/src/schema/` imports a vendor client or adapter module (`brightdata-client`, `instagram-adapter`, `*-profile-adapter`) instead of the engine's start function; the allowlist is empty when the epic closes, and every entry it holds before then cites the story that removes it.
*   **And** the engine rejects, at compile or test time, a job type that has no registered handler.
*   **And** the PRD sections added or amended by this epic, AD-12, AD-40, AD-41 and the engine's new AD, `project-context.md` and `docs/infrastructure/architecture-diagram.md` with `high-level-overview.md` describe the shipped behavior, and `backlog-check.py` exits 0.

**Depends on:** all other Epic 10 stories.

**Note:** Formed 2026-11-02 via `bmad-form-epics` from BUG-099, IDEA-261031-nts, IDEA-047, IDEA-008, IDEA-009 and BUG-014, plus IDEA-261102-dkk, IDEA-261102-xrx, IDEA-261102-v9l and IDEA-261102-scl created with the epic; IDEA-101 and IDEA-102 are answered by Stories 10.2 and 10.5. Feature epic: the `z` ratchet is optional and was included because the epic's whole justification is the shared mechanism, which is what stops a second feature forking the first one's helper. In chat the stories were lettered `a` (engine core) to `m`: `a`=10.1a, `b`=10.2, `c`=10.3, `d`=10.4, `e`=10.5, `f`=10.6, `g`=10.7, `h`=10.8, `i`=10.9, `j`=10.10, `k`=10.11, `l`=10.12, `m`=10.13, `z`=10.14z; 10.12a was added later (see its Note). The gate allows one mechanism story; 10.1a is large and 10.2 to 10.5 are mechanism parts, so `bmad-epic-readiness-check` is expected to validate or split them. Independent fixes that shipped ahead of the epic (merged 2026-11-09): BUG-261102-00r (PR 182), FIND-261102-4qm (PR 184) and BUG-261102-4rm (PR 183). What sits outside the epic is tracked in `planning-artifacts/epic-formation/epic-10-outside-the-epic-2026-11-02.md`.

**Readiness swept 2026-11-01** (`bmad-epic-readiness-check`, Gate 1 + Gate 3, `epic-readiness/epic-10-readiness.md`): no story split, no new prerequisite story. 10.1a validated buildable as one story with the AD embedded (worker host, job-table relation to the four existing tables and slot-reservation storage were already settled by the design notes and by the story's own AC before this sweep; the one real gap, cross-Lambda phase hand-off for a job whose phases need different Lambda capabilities, is now its own explicit AC). AD-32's `callVendor` adoption gap for Apify/Bright Data scraper call sites, which the spine flagged as missing (AD-32 Rule 6), is already closed by Story 0.i2d (`done`) and enforced going forward by 0.i2z (`review`); Story 10.2's own AC already routes its new post-chain calls through it — no new story needed. AD-41 Rule 1 ("the subscription always succeeds") is amended, not superseded, by Story 10.7 (AC added). Story 10.13's moderator-notification AC was corrected (0.i1a's drafted contract is all-moderators fan-out with no single-recipient mode) and a missing AC for FR124's main in-app/push channel (every job owner, not just moderators) was added — this was the one FR→AC traceability gap found. Dependencies on Epic 0.i3 (10.1a) and Epic 0.i5/0.i6 (10.4) are soft, not hard: the mechanisms Story 10.4 actually needs (0.i5a, 0.i6a) are already `review`-status and safe to build against; only their ratchets (0-i5z, 0-i6z) are still pending. Story 0.24 (wizard primitive) is marked `ready-for-dev` in `sprint-status.yaml` but is confirmed already implemented in code (`apps/web/src/features/wizard/wizard-registry.ts`, committed) — stale bookkeeping, not a blocker for Story 10.8; flagged for correction outside this sweep's scope. Next: `bmad-create-story` on Story 10.1a first.

**Changed after the sweep, 2026-11-02 and 2026-11-11** (product owner decisions, addendum in `epic-readiness/epic-10-readiness.md`): a job started over its limit is queued instead of refused (FR121; Story 10.3 rewritten, Story 10.1a gains `admitted_at` with no acceptance criterion changed); manual post selection becomes a job type (FR129; new Story 10.12a, backlog row IDEA-261102-tov), which on 2026-11-11 was reworked for master's stepped extraction (AD-46 to AD-52): it stays open through automatic retries (bound 26 hours) as a `WAITING` job that holds no place, and there is no separate extraction limit; a new `WAITING` status means only a `RUNNING` job holds one of the 3 places; every job is a user job or a system job (FR130, data only: nothing is built for system jobs); every job's inline progress can be minimized and re-opened at its last progress (FR123; Stories 10.4 and 10.6). Epic 10 has seventeen stories: Story 10.3 was then narrowed to the backend and its UI half became Story 10.3a (2026-11-11, product owner decision when Story 10.3 was created); the cap, the follower mechanism and the claim change found while creating it are recorded in the Story 10.3 file. Gate 1 and Gate 3 were re-run for the new story only and found no split and no new prerequisite.

## Epics 11 and 12 (Registration, highlight, honest dates and the extraction update) — feature epics from an approved sprint change proposal

**Source:** backlog `CC-261124-vjh`, `planning-artifacts/sprint-change-proposal-2026-11-24-registration-extraction.md` (revision 7, approved by the owner 2026-11-27; sections 5.1 and 5.2 hold the full acceptance criteria and the code facts behind them). **Planned, not yet built:** no story below has a story file or code yet. PRD §3.19 and the `[PLANNED: Epic 11/12]` markers, the UX "Planned" sections and the spine's AD-55 to AD-61 describe the target. Full acceptance criteria come from `bmad-create-story` after `bmad-epic-readiness-check` on each epic; the criteria below are the ones to carry. Applied by direct edit (correct-course follow-up), never by `bmad-create-epics-and-stories`.

**Process rule (owner, 2026-11-24):** every working branch and planning run merges `master` before the first edit, before every push and before a pull request is opened. **Backfill rule (owner, 2026-11-26):** every backfill, re-geocode and recompute touches active events only (a schedule whose end date, else start date, is not past in its own time zone; an event is active when one of its schedules is); past events stay as they are. Data-writing scripts have `--dry-run`, `--apply` and a rollback copy and apply only with the owner's go-ahead and the writer credential.

### Epic 11: Extraction and honest dates

**Capability:** The extraction returns a stage per schedule row and the facts behind one card highlight; code (not the model) derives the main and display flags, the card date and the highlight; a second best-effort call returns location keywords, price tiers and a core event name for matching; online-only and wrong account-default pins stop; the time filter gains "next 7 days" on the viewer's day; active events are backfilled. Every prompt or schema change passes a replay gate.
**Spec:** PRD §3.1 (FR135, FR136), §3.7 (FR139), §3.8 (FR137), §3.12 (FR140), §3.16 (FR138), §5 AI Extraction Quality (FR141) and Data Backfills (FR142); spine AD-58, AD-59, AD-60, AD-61 and the planned amendments to AD-14, AD-17, AD-20, AD-30, AD-46, AD-49, AD-51, AD-52; UX `EVENT-CARD-DESIGN.md` and `EXPERIENCE.md` "Planned" sections.
**FRs covered:** FR135, FR136, FR137 (extraction side), FR138, FR139, FR140, FR141, FR142.
**Order:** (1) 11.9, 11.19, 11.20, then 11.16 and 11.21 (owner go-ahead); 11.22 any time; (2) 11.1 -> 11.2, 11.5 in parallel; (3) 11.3 -> 11.4 -> 11.13 -> 11.6 -> 11.7 -> 11.8 -> 11.10; (4) 11.11 -> 11.12 -> 11.14; (7) 11.15; (8) 11.z. Story 11.17 is reserved and not part of the epic (decision 4: backlog `IDEA-261124-8jo`); the ratchet keeps the key `11-18z`.
**Readiness swept 2026-11-27** (`bmad-epic-readiness-check`, Gate 1 + Gate 3, `epic-readiness/epic-11-readiness.md`): one new prerequisite, Story 0.55 (active-event selector and data-script harness, `backlog`), needed before 11.7, 11.11, 11.12, 11.15, 11.16 and 11.21; no Epic 11 story split and no story order changed. AC corrections for `bmad-create-story` and three owner questions are in the report; applied here only the POC paths (11.5, 11.16) and the missing dependency of 11.11 on 11.8.

### Story 11.1: Add a prompt seam to the extraction request builder

**As a** developer,
**I want** the extraction request builder to take its prompt and response schema through one seam,
**So that** the replay gate can run a candidate prompt against the production prompt on the same posts.

**Acceptance Criteria:**

*   **Given** the extraction request builder, **when** a caller passes a prompt and schema variant, **then** the request is built from that variant and the production path keeps building the current prompt unchanged (no behaviour change in production).
*   **And** the seam is the only place the replay gate (Story 11.2) and later prompt stories (11.4, 11.6, 11.8, 12.2) change the prompt or schema; the Gemini `responseSchema` size limit (project-context, 2026-10-30) is checked for every variant.

**Depends on:** AD-61.

### Story 11.2: Build the replay release gate with a fresh caption set per release

**As a** developer,
**I want** a replay gate that compares a candidate extraction against production on real posts,
**So that** no prompt or schema change ships when it loses events or schedules or lowers composer precision.

**Acceptance Criteria:**

*   **Given** a candidate prompt or schema, **when** the gate runs, **then** it replays interleaved A/B on real posts with images, six or more runs, and counts events and schedules against production.
*   **And** each release uses a fresh, never-read caption set whose labels are written before the composer output is read; output-cap hits must be zero.
*   **And** the pass criteria are A4 (accepted by the owner 2026-11-26): the new arm loses events or schedules on no gate post more often than the production arm; first-look composer precision on the fresh set is not worse than the previous release on its own fresh set. The first release with the no-limit composer (11.7) sets a new composer precision baseline (0.86 was measured with the 40-character rule).
*   **And** every release reports, not gated: (1) ticket prices visible on the images of 40 fresh posts, read by eye (Claude first, doubtful posts to the owner), that the main extraction did not return; two or more trigger option B (`IDEA-261124-ofm`), one is reported and watched, a price label on a single product is not a ticket price (first reading 2026-11-26: 0 of 40); (2) events with a missing or extra tier on multi-event posts; (3) for 11.8, `coreEventName` same-series pairs and `activityType` stability inside the merged call against the separate-call POC figures (88% pairs, precision 1.00, 29 of 30 repeats); (4) for 12.2, peak memory of the replay with and without QR decoding, measured as a pair on the developer machine with the existing measurement harness (`apps/backend/scripts/measure-ai-processor-runtime.cjs`), not on the dev stack, which is stale (owner answer 2026-11-28).

**Depends on:** Story 11.1.

### Story 11.3: Add stage, display flag, display dates, fact, highlight, core-name and tier columns

**As a** developer,
**I want** the columns the new extraction, the display flags and the highlight need, added with defaults that keep today's behaviour,
**So that** readers can switch to the display columns at once with no visible change until stages are written.

**Acceptance Criteria:**

*   **Given** the migration, **then** `schedules.stage` is NOT NULL default `event`; `schedules.stage_source` (`default | model | rule_v2 | moderator`, default `default`); `schedules.is_display boolean NOT NULL DEFAULT true`; generated `display_start_date`, `display_end_date`, `display_is_dummy` as AD-58 defines them (only a flagged `registration` row moves its end date into `display_start_date`; `display_is_dummy` = flagged and stage neither `event` nor `other`).
*   **And** the partial index `schedule_display_date_idx ON schedules (event_id, COALESCE(display_end_date, display_start_date), display_start_date) WHERE is_display` is hand-written SQL (like the 0055 expression index; drizzle-kit cannot express it).
*   **And** on `events`: `prizes`, `promos`, `inclusions`, `is_free`, `highlight` (`text`, no length limit: no `varchar(n)` and no length CHECK), `highlight_rules_version`, `core_event_name`, `activity_type`, and the price tiers with `low_confidence` (`events.price_tiers` jsonb, AD-60).
*   **And** given the migration has run and nothing else, when `Query.events` runs, then every row has `is_display = true` and `display_*` equal the real dates (behaviour identical to today, checked by a test on a fixture with a registration row).

**Depends on:** AD-58, AD-59, AD-60.

### Story 11.4: Require a stage per schedule row and keep the main flag derived in code

**As a** developer,
**I want** the extraction to return a stage for every schedule row and the main flag never to come from the model,
**So that** registration windows and other phases can no longer win the card date.

**Acceptance Criteria:**

*   **Given** an extraction, **then** it writes `stage` and `stage_source = model`; a code guard fills a missing stage; the main flag is never taken from the model; manual correction and merge write their own source.
*   **And** (owner decision 2026-11-30, from Story 11.3) the merge copy of a schedule (`merge-events.ts`), `mergeSchedules` (`set-event-primary-post.ts`) and the correction path carry `stage` and `stage_source` over, never overwriting a moderator-set stage, with a merge test. Story 11.3 adds the columns with defaults and writes no stage; 11.13 only recomputes `is_display` and `is_main_schedule` afterwards.
*   **And** the prompt change passes the replay gate (Story 11.2); grouping rule (4) of AD-30 Rule 5 is unchanged.
*   **And** master note (PR #268, merged 2026-11-26): `buildEventInsertValues` and `mapExtractionPayloadToProposedCorrection` pass extracted times through `normalizeExtractedTime` (unparseable times stored as null and logged by `warnDroppedScheduleTimes`); adding `stage` there keeps that normalization and its tests.

**Depends on:** Stories 11.2, 11.3.

### Story 11.5: Port title rule v2 with its three fixes to the domain package

**As a** developer,
**I want** the POC's title rule v2 as a pure domain function,
**So that** stored rows get a stage by rule and new rows have a fallback.

**Acceptance Criteria:**

*   **Given** `_bmad-output/poc/registration-extraction/stage-classifier-v2.mjs`, **when** it is ported to `packages/domain`, **then** it carries the three fixes: (1) a ticket-sale row with one date is the event day, only when the event has no other `event` row (a pure `classifyEventStages(rowsOfOneEvent)` does this; `classifyStage(row)` keeps such a row `registration`); (2) "collection" or "launch" in a product post is an event, not a phase; (3) a title that mixes an announcement with a presentation or a prize-giving is the final day (counts).
*   **And** it is 100% unit tested, with the POC's cases as fixtures (sample ids only).
*   **Open question (owner, not decided):** with several ticket-sale rows and no `event` row, all of them become `event` and the card shows the nearest date.

**Depends on:** AD-58.

### Story 11.6: Extract prizes, promos, inclusions, free flag and speaker performers

**As a** developer,
**I want** the extraction to return the facts the highlight is composed from,
**So that** the composer has typed input and the model never writes a highlight.

**Acceptance Criteria:**

*   **Given** the extraction payload, **then** it gains `prizes[]`, `promos[]`, `inclusions[]` and `isFree` in bounded shapes, with no `evidence` copy field (decision 9) and a request-level `maxOutputTokens`; the new instructions sit at the end of the prompt; `performers` is also filled from "Bersama / Pembicara / Pemateri" lines.
*   **And** the performer-contact leakage guard (Story 3.6j) still runs on the wider performer rule; `ticketPrice` stays in the extraction output.
*   **And** the prompt change passes the replay gate (Story 11.2) and the facts are stored in the Story 11.3 columns.

**Depends on:** Stories 11.2, 11.3.

### Story 11.7: Port the highlight composer and store the card highlight on every write path

**As a** visitor,
**I want** one highlight per event composed by fixed rules,
**So that** the card and the detail page show the same, honest selling point.

**Acceptance Criteria:**

*   **Given** a fact set, **then** `composeHighlight(facts, 'detail')` returns the ordered list from every ladder rung with content, and `'card'` is its first item, whole. The port removes the POC's length rule (no `MAX = 40`, no skip of a too-long candidate, no buy-get cut at the condition word); academic degrees after the first comma of a name are always removed (owner answer Q1). It also removes the POC's "+N" suffix and its two-names-then-one loop.
*   **And** a list item of two or more values writes every value with the count in parentheses after the label (owner answer Q5), for every list label (performers, speakers, instructors, judges, prizes, take-home items, promos and the like). Tests (placeholder values, no real names): four performers give "Penampil (4): Band A, Band B, Band C, Band D"; one performer gives "Penampil: Band A" (same for one prize, one take-home item, one promo); two values equal after de-duplication or degree removal give one value and no count; a price hook ("Mulai dari Rp50.000") and free entry ("Gratis") never carry a count; one prize "Hadiah Rp5 juta" stays "Hadiah Rp5 juta" with no count, two such values give "Hadiah (2): Rp5 juta, Rp3 juta" (owner answer Q6), and a list where only some values start with the label drops the word only from those; no composed text contains "+" followed by a digit.
*   **And** extraction, manual correction, merge, re-extract apply and the backfill write `events.highlight` and `highlight_rules_version` through it; the re-extract preview shows the same output without writing (AD-40).
*   **And** a recompute step (no LLM, a step of the 5-minute job-engine sweep, AD-59) rewrites every row of an **active** event whose version is older than the code's and logs the count; past events keep their stored text (owner answer Q7), tested on a past fixture event stored with an older version that stays unchanged; it rewrites a row stored in the POC format into the count format.
*   **And** given a fact set, the card highlight equals the first detail item (property test); a first item longer than 40 characters is stored whole.

**Depends on:** Stories 11.3, 11.6; Story 0.55 (the recompute step's active selector).

### Story 11.8: Merge location keywords, tiers and core event name into one post-extraction call

**As a** developer,
**I want** the location-keywords call to also return price tiers and a core event name,
**So that** prices and matching improve without a third request on single-event posts.

**Acceptance Criteria:**

*   **Given** a one-event post, **then** one merged call returns location keywords, priced options, `coreEventName` and `activityType`; for two or more events, the location call returns location keywords and `coreEventName` / `activityType` per event (AD-60, decided 2026-11-27) plus a separate per-event tier call.
*   **And** the tier part reads the caption **and the `ticketPrice` string the main extraction returned for each event**; no images. `ticketPrice` stays in the extraction output and in `schedules.ticket_price`; tier options are stored beside it.
*   **And** tiers only when two distinct amounts exist inside one event; `fromPrice` = lowest positive PUBLIC amount; an option whose amount does not appear in the caption text gets `lowConfidence = true` (code).
*   **And** parts are validated separately; a failed part leaves the others. Not run on the stepped path (decision 6).
*   **And** before release, the gate (Story 11.2) measures the core name inside the merged call against the separate-call POC figures.

**Depends on:** Stories 11.2, 11.3.

### Story 11.9: Skip geocoding for online-only locations

**As a** visitor,
**I want** an online event never to show a map pin,
**So that** I am not sent to a wrong place.

**Acceptance Criteria:**

*   **Given** a schedule whose location text is online-only, **then** it is not geocoded, gets no coordinates and no map pin, never falls back to the account's default location, and is marked with the resolution `online` (new `LocationResolution` member; text column, no migration); a hybrid text is still geocoded.
*   **And** `isOnlineOnlyLocation` lives in `packages/domain` next to `GENERIC_KEYWORDS`, 100% unit tested; the 0.i7c map-link gate also hides on `online`.

**Depends on:** none.

### Story 11.10: Match new race-pack posts into the main event through the dedup scoring

**As a** visitor,
**I want** a race-pack pickup post to join its main race event,
**So that** the list does not show the pickup as a separate event.

**Acceptance Criteria:**

*   **Given** a new event with `activityType = RACE_PACK_COLLECTION`, **then** it is first matched against stored main events through the AD-30 Rule 7 dedup scoring, with `coreEventName` as the name-similarity input and the dates; never an exact key. High tier merges, mid tier queues a suggestion; with no main event it is shown as it is with its dummy date (end of registration, else the pickup date) and label.
*   **And** stored main events without a core name are matched on their raw name until 11.11 and 11.15 fill it.
*   **And** the Rule 7 candidate window (2 days) may miss a pickup several days before the race: the story measures it and proposes a wider window for race-pack candidates only.
*   **And** `coreEventName` is never displayed (test: no UI or GraphQL list field exposes it).

**Depends on:** Stories 11.4, 11.5, 11.8.

### Story 11.11: Backfill active events from stored data (layer 1)

**As a** visitor,
**I want** existing active events to get honest dates, tiers and highlights,
**So that** the change shows on today's list, not only on new posts.

**Acceptance Criteria:**

*   **Given** the backfill, **then** it selects active events (at least one schedule whose end date, else start date, is not past in its own time zone; the BUG-096 per-schedule cutoff gives that day); past events are not read or written, proved by a test with one past and one active fixture event.
*   **And** on the active events it sets `stage` by title rule v2 (11.5), staging the rows of each event together with `classifyEventStages`, not row by row (a row that already has stage `event` from another source also blocks the ticket-sale promotion), with `stage_source = rule_v2` on every row whose source is still `default`; recomputes the flags through `computeDisplayFlags`; splits stored price strings into tiers (leaving `ticket_price` as it is); writes the stored card highlight; fills `core_event_name` and `activity_type` by the code rule (first fill, about 73% on the test set, optimistic) where empty; moderator edits are never overwritten.
*   **And** the core-name / activity-type code rule and the splitter of stored price strings into tiers are `packages/domain` functions with 100% unit tests (AD-60); the story is not split (owner answer 2026-11-28).
*   **And** `--dry-run`, `--apply`, rollback copy; apply only with the owner's go-ahead and the writer credential; the dry run prints the number of active events and rows it would change.
*   **And** its race-pack step feeds the active ones among the 17 stored race-pack events through the 11.10 matcher (suggestions unless high tier).

**Depends on:** Stories 11.5, 11.7, 11.8 (tier schema), 11.9 and 11.13 shipped and Story 0.55 (active selector, script harness); the race-pack step after 11.10.

### Story 11.12: Recompute display flags of active events in the scheduled sweep and report drift

**As a** developer,
**I want** a sweep step that repairs display flags a write path forgot,
**So that** drift is fixed and counted instead of shown to visitors.

**Acceptance Criteria:**

*   **Given** the 5-minute job-engine sweep (AD-58, decided 2026-11-27), **then** a step recomputes the flags of every **active** event with `computeDisplayFlags`, repairs rows that differ and logs the number repaired; past events are never swept, tested on a past fixture event whose stored flags differ from the computed ones and stay unchanged.
*   **And** a read-only mode (script or SQL, for the owner or the CI bridge read path) only counts; after 11.11 has run the count is 0; a non-zero count names the write path to fix.
*   **And** the infra docs (`docs/infrastructure/architecture-diagram.md`, `high-level-overview.md`) are updated for the new sweep step.

**Depends on:** Story 11.13; Story 0.55.

### Story 11.13: Compute display flags on every write path and point the field map at the display columns

**As a** visitor,
**I want** the card date to come only from rows that count,
**So that** a registration window or an announcement never poses as the event day.

**Acceptance Criteria:**

*   **Given** `computeDisplayFlags(rowsOfOneEvent)`, **then** it implements the six rules of C6 and the `other` rule (100% unit tested); rule 6 (a ticket-sale row with one date is the event day) is resolved when the stage is written (`classifyEventStages`, 11.5), so `computeDisplayFlags` does not promote rows; open: an `event` row added later, by merge or correction, does not undo an earlier promotion; it reads `activityType` when present (race-pack rule) and otherwise falls back to rule 5. Every schedule write path calls it: extraction ingestion, manual correction, merge, set primary post, re-extract apply, backfill, admin scripts.
*   **And** the AD-17 field-map descriptor's `startCol` / `endCol` point at `display_start_date` / `display_end_date` with the condition `is_display`; `overlaps`, `notEnded` and the three ORDER BY subqueries keep their shape; `selectDisplaySchedule` uses the same columns. Whether the time columns need display twins is checked against the BUG-096 cutoff (migration 0090, untouched).
*   **And** tests, each on a fixture: (1) two `event` rows on different dates show the nearer upcoming one, then the next, and the event leaves the list after the last; (2) several main schedules stay flagged and the order key picks the nearest upcoming; (3) an `event` row and a registration window show the `event` row, never the window; (4) a competition with only a registration window shows the end of registration as a dummy date; (5) all rows `other` show like `event`; (6) a non-competition event with an announcement and a preparation row shows the nearest upcoming one and leaves the list after the last; (7) the BUG-096 timezone cutoff behaves as before; (8) `EXPLAIN` on the list query uses `schedule_display_date_idx`; (9) `display_is_dummy` is true for flagged `registration`, `submission`, `announcement` and `preparation` rows and false for `event` and `other` rows, and a competition `submission` row keeps its real dates (Q2).
*   **And** master note (PR #268): times reaching `computeDisplayFlags` and the BUG-096 cutoff are normalized `HH:MM:SS` or null; fixtures include a null time from a dropped value.
*   **And** (owner decision 2026-11-30, from Story 11.3's review) the display-column write ratchet of Story 11.3 has an allowlist of read-only files, empty until this story: add the reader files here. `resolvers.ts` both reads and writes `schedules`, so allowlisting it leaves its writes covered only by the ratchet's limited check (it sees `insert(schedules)` / `update(schedules)` with the column named inside `.values()` / `.set()`) and by Postgres.
*   **And** (owner decision 2026-12-01) the date-range filters keep an index after the move: `schedule_date_range_idx` (migration 0008) is built on `event_start_date` / `event_end_date` and no longer matches once `overlaps` reads the display columns, so a new migration adds a partial GiST index on `daterange(display_start_date, COALESCE(display_end_date, display_start_date), '[]') WHERE is_display` (hand-written SQL; the expression matches the `overlaps` SQL and the query states `is_display`). The default visibility filter ("Anytime": every upcoming event plus today's) uses the same index too: its exact lower bound is computed per row (`schedule_past_cutoff_date`) and cannot be searched, so `overlaps` with a `pastCutoff` also states a coarse constant bound, the UTC date of the captured instant minus 1 day minus `hidePastEventsAfterDays` (no IANA zone is more than a day behind UTC). The per-row check stays and alone decides the result; the SQL function is unchanged. Tests: a schedule in a zone far west of UTC, at an instant where its local date is one day behind the UTC date, stays listed, also with `hidePastEventsAfterDays` above 0. `EXPLAIN` on the list query, on a volume-seeded local database, shows all three filters (TODAY, Anytime, and `NEXT_7_DAYS` if 11.22 has landed) using the new index; where the planner prefers another plan at that volume, the story records the plan and its timing instead of forcing it. (Measured 2026-12-01, read-only on production, date part only, old index and columns: the coarse bound returned the same 1,235 schedules, replaced the sequential scan with the date-range index and took about 8 ms instead of 22 ms.) Whether the old index is dropped is decided in this story, after checking that no query still needs it.

**Depends on:** Stories 11.3, 11.4.

### Story 11.14: Redesign the grid card and show the highlight list and dummy-date labels

**As a** visitor,
**I want** a card with one status/date badge, a highlight and a labelled date when the date is not an event day,
**So that** I can judge an event at a glance without being misled.

**Acceptance Criteria:**

*   **Given** `EVENT-CARD-DESIGN.md` ("Planned: grid card redesign"), **then** the card shows the stored card highlight (ellipsis when it does not fit; no character limit in the component; the stored text shown as is, with no count or "+N" added, so "Penampil (4): ..." keeps its count visible) and the short dummy-date label by stage.
*   **And** the detail page shows the ordered highlight list and the full dummy-date sentence; EN + ID copy (locale parity ratchet).
*   **And** the card is changed through `EVENT-CARD-DESIGN.md`, not forked; it supersedes the date box and footer of Stories 1.3b and 1.i1k.
*   **And** the card and detail follow `EXPERIENCE.md` Accessibility Floor, "Planned: Epic 11 and Epic 12 surfaces" (A-1 to A-10): token colours only (no `slate-400` text, no opacity-faded muted text, no white on `emerald-600`); the status/date badge reaches 4.5:1; the card link and the favorite button are not nested; badge and footer text 10px below a 145px card width and 12px otherwise (owner decision 2026-11-28, exception to the 11px badge rule); every changed control has a case in the axe, keyboard and screen-reader suites, and `a11y-baseline.json` stays empty.

**Precondition (owner decision 2026-11-28):** before this story is created with `bmad-create-story`, the grid card prototype `design-artifacts/UX-festgrid-run-1/prototypes/registration-cta/event-card/grid-card-owner-layout.html` is updated to the new tokens and the rules above and approved by the owner. The action bar, sheet and filter prototypes are not updated first; they are translated during `bmad-dev-story` using the same rules.

**Depends on:** Stories 11.7, 11.13; UX; the precondition above.

### Story 11.15: Backfill active events by re-reading captions in a local session (layer 2)

**As a** visitor,
**I want** active events whose facts cannot be derived from stored data to be re-read,
**So that** their highlight, tiers and core name are filled too.

**Acceptance Criteria:**

*   **Given** a local Claude session (not Gemini), same schema and code, **then** it re-reads captions and images for the active events with a caption (414) or only an image (129) as counted 2026-11-24, recounted at run time; an empty caption (stored since PR #269) counts as no caption.
*   **And** images (owner answer 2026-11-28): only an image that can still be fetched at full resolution when the script runs (a re-hosted full copy, or a post image link that has not expired) is read; it is downloaded and face-blurred on the developer machine with the same detector before the Claude session sees it. The stored 480 by 480 square thumbnail is never used to read text. Posts with neither a caption nor such an image get layer 1 only. Run soon after the code ships, because post image links expire within days.
*   **And** the dry run prints a shortlist of posts worth re-scraping: no caption and no full image, no other source post for the event, the event still active at least 30 days after the run date, and no performers and no ticket price. Nothing is re-scraped without the owner picking it, and a picked post is scraped right before it is read.
*   **And** a caption fetched for a curator account is read and not stored again (the Story 3.4o and AD-40 privacy rule).
*   **And** it fills facts, highlight, `core_event_name` and `activity_type` where the code rule left them empty; tier input = caption and the stored price string (noted as possibly from another merged post).
*   **And** same `--dry-run` / `--apply` / rollback and owner go-ahead; past events are not read or written.

**Depends on:** Story 11.11; Story 0.55.

### Story 11.16: Clear the wrong pins of active online-only schedules

**As a** visitor,
**I want** the wrong map pins of online events removed,
**So that** current events do not point to a wrong place.

**Acceptance Criteria:**

*   **Given** Story 11.9 has shipped (decision 1), **then** a script with `--dry-run`, `--apply` and a rollback copy (from `_bmad-output/poc/registration-extraction/online-locations-review.sql`) clears the pins of the **active** online-only schedules; pins of past schedules stay.
*   **And** the dry run reports the active count next to the 72 of 2026-11-24; apply only with the owner's go-ahead and the writer role.

**Depends on:** Story 11.9 shipped (decision 1); Story 0.55.

### Story 11.18z: Ratchet: highlight, main flag and display flag come only from their domain functions

**As a** developer,
**I want** a source scan that fails when the highlight or the flags are written outside their functions,
**So that** a new write path cannot bring the drift back.

**Acceptance Criteria:**

*   **Given** the source tree, **then** a scan fails when a schedule write path does not call `computeDisplayFlags`, when code writes `is_display`, `is_main_schedule` or `events.highlight` outside their domain functions, or when a UI or GraphQL list field exposes `coreEventName`.

**Depends on:** Stories 11.7, 11.13.

**Note:** Proposed as "11.z"; numbered `11.18z` (sprint-status key `11-18z-...`) because 11.17 is reserved for the deferred cover story (`IDEA-261124-8jo`) and the stories added in revision 6 took 11.19 to 11.22 without moving it.

### Story 11.19: Inherit the account default location only for organizer and venue accounts, and mark it

**As a** visitor,
**I want** an event without its own location to take an account's default location only when that account is the organizer or the venue,
**So that** a curator's home city is not pinned on someone else's event.

**Acceptance Criteria:**

*   **Given** a schedule with no own location text and no event-level text, **when** the deciding account (owner answer Q8: the post's `PUBLISHER` account, else `posts.account_id`) has `account_type = ORGANIZER_VENUE_EVENT` and `account_type_status = CONFIRMED`, **then** the schedule takes the default location and `location_resolution = account_default` (new `LocationResolution` member; text column, no migration).
*   **And** given the same schedule and an account that is `CURATOR_GUIDE`, `PERSONAL`, has no account type, or is `ORGANIZER_VENUE_EVENT` with status `AWAITING_APPROVAL`, then the schedule gets no coordinates (no pin; the card's distance slot falls through; the map link is hidden); the default may still bias a text lookup as today (`proximityFor`), never become the pin.
*   **And** a schedule with its own text or event-level text follows the keyword ladder unchanged; an online-only text never inherits (11.9 wins).
*   **And** the same rule on the extraction and the re-extract apply paths (both call `buildExtractedEventMessage`) and the stepped path; unit tests for each account kind and status, 100% coverage of the new decision function.
*   **And** old rows are not rewritten here (active rows: Story 11.21). Scale (production read-only, 2026-11-27, approximate): 167 organizer or venue confirmed (kept), 203 curator confirmed and 59 with no account type (no pin under the rule). Code facts: `resolveAccountAndLocations` (`apps/backend/src/lib/ai-processor/resolve-account-and-locations.ts`) today geocodes any account's default address and records no `location_resolution`; since PR #269 a post can have several `SCRAPING_SOURCE` accounts.

**Depends on:** none (first, next to 11.9).

### Story 11.20: Investigate wrong-city geocoding matches and add a city check if the cause supports it

**As a** developer,
**I want** to find why a geocoding result landed in another city before adding any check,
**So that** a check is added only for a verified cause.

**Acceptance Criteria:**

*   **Given** the Semarang case (keywords naming the venue, the city and the province; the first keyword step returned a point about 120 km from the city), **when** it is reproduced offline (read only) with the stored keywords and a recorded provider response, **then** the story file records whether the provider, `select-best-candidate` or the trust check caused it. Sample ids only.
*   **And** only if the cause is a candidate whose city or province does not match the keywords: a check rejects such a candidate (the ladder moves to its next step) and records why; unit tests with the case as a fixture; the check is measured on a read-only sample of active `kw1` / `kw2` pins (how many it would reject) before release.
*   **And** if the cause is something else, the story closes with the finding written down and no check; it never ships a check without a verified cause.

**Depends on:** none.

### Story 11.21: Re-geocode active schedules never attempted by the current path

**As a** visitor,
**I want** old pins of current events re-checked by today's geocoding,
**So that** a pin from an older, weaker path is replaced or removed.

**Acceptance Criteria:**

*   **Given** a script with `--dry-run`, `--apply` and a rollback copy, **then** it selects active schedules (same rule as 11.11) whose pin was never attempted by the current path (no `location_resolution`); counts on 2026-11-26: 486, 111 of them outside an Indonesia box (approximate), 289 with text (206 distinct texts), 197 without. Past schedules (3,271 never-attempted pins) are not read or written, with a test.
*   **And** with text: the current path (keywords call and ladder, 11.9's online rule, 11.20's check if shipped) runs once per distinct text and the result and its `location_resolution` are written; without text: the 11.19 rule decides (inherit with `account_default`, or no pin); when nothing is found, the pin is cleared (owner answer Q9).
*   **And** moderator-set locations are never overwritten; the dry run prints counts by outcome (replaced, cleared, unchanged, inherited) for the owner before any apply; apply only with the owner's go-ahead and the writer role.

**Depends on:** Stories 11.9 and 11.19 shipped; after 11.20 if it adds a check; Story 0.55.

### Story 11.22: Replace the temporal toggle with a time dropdown with the next 7 days, and use the viewer's date

**As a** visitor,
**I want** to see what happens in the next seven days, counted on my own day,
**So that** "today" is not UTC's yesterday in the early morning in Jakarta.

**Acceptance Criteria:**

*   **Given** the home, feed, favorites and account pages, **then** a dropdown `Kapan saja | 7 hari ke depan | Hari ini` (EN `Anytime | Next 7 days | Today`) replaces the toggle; `Kapan saja` is the null value (today's "Semua"); EN + ID copy through next-intl with the locale parity ratchet; the PostHog `temporal_filter_changed` event carries the new value.
*   **And** `NEXT_7_DAYS` is added to the domain enum, the GraphQL enum, the UI type and the URL parser; `buildTemporalCondition('NEXT_7_DAYS')` = `overlaps` {from: today, to: today + 6} AND `notEnded` (the TODAY pair), no new SQL. Tests: a schedule that ended earlier today is excluded; one on today + 6 is included; one starting on today + 7 is excluded; a multi-day schedule that started before today and runs into the window is included.
*   **And** `UPCOMING` stays accepted: GraphQL, the domain and saved AI filters keep it with its current meaning (tomorrow onward); given an old link `?temporal=UPCOMING`, the page opens without error with "Kapan saja" selected and the URL rewritten without `temporal` and without a new history entry (owner answer Q11, test).
*   **And** BUG-097 is fixed in the same story: "today" for TODAY, NEXT_7_DAYS and UPCOMING, `notEnded` and the `Query.events` next-upcoming sort key come from the viewer's day: `users.timezone` when set, else the browser's IANA time zone, else `Asia/Jakarta` (owner answer Q12); the pages pass a time zone to `resolveTodayISO`; no new SQL beyond what BUG-097 needs, reusing `schedule_past_cutoff_date` (any such SQL is named in the story); the shared ended-cases fixture gains a case at 00:00-07:00 WIB.
*   **And** the filter reads dates through the AD-17 field map, so after 11.13 it uses the display columns with no change of its own; whichever of 11.13 and 11.22 lands second adds a test with a registration-window fixture.
*   **And** (owner decision 2026-12-01) if 11.22 lands after 11.13, this story proves with `EXPLAIN` on the list query, on a volume-seeded local database, that `NEXT_7_DAYS` uses 11.13's display date-range index; where the planner prefers another plan at that volume, the story records the plan and its timing instead of forcing it. If 11.22 lands first, 11.13 proves it.
*   **And** the AI filter vocabulary is unchanged; the other header changes stay in `IDEA-261124-15a`. PR #270 (`BUG-261126-pwb`) changed `resolveDateRangeFilter` in the same file (`buildEventsQueryCondition.ts`); merge `master` first and keep its week-window tests green.

**Depends on:** none.

### Epic 12: Registration, CTA bar and prices

**Capability:** A visitor sees how to register for an event in a bottom bar on phones and a side card on desktop, with several options in a sheet, the event's price tiers and "from" price beside the buttons, and WhatsApp and phone actions that reveal the number only on action. Every organizer or scraped destination, including the event links of Story 0.37, goes through a first-party `/go/` endpoint. QR-decoded links come last, behind a memory gate.
**Spec:** PRD §3.19 (FR131 to FR134), §3.16 and §5 Security, §4.22 and §4.23; spine AD-55, AD-56, AD-57 and the planned amendments to AD-7, AD-8, AD-29, AD-30 Rule 9, AD-33, AD-40; UX `DESIGN.md` "Planned components" and `EXPERIENCE.md` "Planned: Event Registration and Call to Action"; prototypes `prototypes/registration-cta/`.
**FRs covered:** FR131, FR132, FR133, FR134, FR137 (display side).
**Order:** (5) 12.1 -> 12.1a -> 12.1b (a local data step, before 12.5 ships) -> 12.3 -> 12.4 -> 12.5 -> 12.6 -> 12.7, with 12.4a after 12.4 and not blocking 12.5; (6) 12.8 -> 12.9 -> 12.10; (8) 12.z; (9) 12.2 last. Epic 12 needs Epic 11 only for prices (12.7 waits for 11.8) and the replay gate (12.2 waits for 11.2).
**Readiness swept 2026-12-01** (`bmad-epic-readiness-check`, Gate 1 + Gate 3, `epic-readiness/epic-12-readiness.md`; owner answers to Q1 to Q6 applied the same day): two new Epic 0 stories, 0.56 (CI check of web queries against the deployed schema, run before 12.1) and 0.57 (trusted client IP and per-IP limiter, needed by 12.10); two lettered Epic 12 stories, 12.1a (the web half of 12.1, so 12.1 is API only) and 12.4a (moderator page for the blocklist and kill switch). Every story that changes both the schema and the web queries (12.1, 12.3, 12.4, 12.7, 12.10) carries a **Deploy order** line: the web goes live 2.5 to 3 minutes before the API, so an API addition merges and deploys before the web reads it, and the web stops reading a field before the API removes it. 12.7 is blocked on Story 11.2 through 11.8. The other AC corrections for `bmad-create-story` are in the report.

### Story 12.1: Store registration links in their own table

**As a** developer,
**I want** registration options stored apart from schedules,
**So that** links, phones and QR links have one home with their own retention.

**Acceptance Criteria:**

*   **Given** the migration, **then** `registration_options` exists as AD-55 defines it, with RLS and **no price column** (decision 10); an option whose value was read from an image gets `lowConfidence` (decision 9).
*   **And** extraction writes the registration links of an event into it, chosen by one rule in code in `packages/domain` (owner answer Q5, 2026-12-01; this replaces "the caption links": no prompt or schema change, because Story 11.2 is not built): a link in `events.links` (which holds the links from the caption and the links read from the image, production prompt rule 5b) whose host is on a list of form and ticketing hosts, or whose label has a registration cue. The rule does not look only at the caption. Code sets the source: a link whose URL appears in the caption text is `CAPTION`; any other is `IMAGE` with `lowConfidence = true` (decision 9). Other links stay in `events.links`. A `wa.me` link carries a phone number: it is never stored as type `LINK`; Story 12.8 detects it and stores it only as a phone option. Enrich and merge union the options (AD-30 Rule 9); the re-extract preview exposes them through `ReextractionPreviewEvent.registrationOptions` without writing (AD-40).

*   **And** (owner answers, 2026-12-02, at story creation): of the AD-55 Rule 2 deletions this story implements only **permanent delete** (the foreign key from `registration_options.event_id` to `events.id` is `ON DELETE CASCADE`; a test proves it). Takedown, "a re-extract no longer finds it" and "event end + 1 day" belong to Story 12.9, where phones first exist; this story writes no phone and adds no post column. A moderator or user **correction that sets `links`** deletes the `LINK` options (source `CAPTION` or `IMAGE`) whose URL is no longer listed and never adds one (a correction needs only a signed-in user, so its input never reaches the call-to-action bar); a correction that omits `links` changes nothing (Story 4.10). The AI dedup review role `dedup_review_apply` needs `SELECT, UPDATE` on the new table because `mergeEvents` repoints options; the owner runs that grant on production right after the migration, and this story documents it and tests that `mergeEvents` writes only documented tables. Existing events get options through Story 12.1b, not here.

**Depends on:** AD-55, Story 0.56 (run before this story, owner answer Q1).

**Deploy order:** API only (owner answer, 2026-12-01). The table, the write path and `ReextractionPreviewEvent.registrationOptions` (its `source` enum includes `QR` from the start, so 12.2 changes no schema). This pull request changes no `.graphql` document and no UI file under `apps/web`; the only `apps/web` file it may change is the regenerated, committed `apps/web/src/generated/graphql.ts`. `reextract.graphql` and the preview UI belong to Story 12.1a, in a later pull request after this one's `deploy-infrastructure` job is green.

### Story 12.1a: Show registration options in the moderator re-extract preview

**As a** moderator,
**I want** to see the registration options a re-extraction found before I apply it,
**So that** I can check them like every other proposed change.

**Acceptance Criteria:**

*   **Given** a re-extract preview whose event has registration options, **then** `moderation/reextract.graphql` selects `registrationOptions` and the preview UI lists each option with its type, label, destination host, masked phone (never a full number) and low-confidence mark; an event with none shows nothing extra.
*   **And** the preview shows no full URL beyond what the moderator-only `ReextractionPreviewLink` type already carries, and no phone number.
*   **And** the UI follows the project's UI rules and has a case in the axe, keyboard and screen-reader suites (Gate 2, in `bmad-create-story`).
*   **And** this story adds **every file it owns that mentions the field** to `ALLOWED_READERS` in `apps/backend/src/schema/registration-options.read.ratchet.test.ts`, each with a reason and the story, in its own pull request: the `moderation/reextract.graphql` document and the preview component(s) that show the options (owner decision, 2026-12-02: a "reader" is every file of the story, not one file; Story 12.3 leaves the list empty). List the files when the story is created.

**Depends on:** Story 12.1 merged and deployed (its `deploy-infrastructure` job green).

**Deploy order:** web only. The field it reads is already served by the API from Story 12.1.

**Note:** Added 2026-12-01 from the owner's answer to the Epic 12 readiness report: the web half of 12.1 is lettered so that 12.1 is API only.

### Story 12.1b: Backfill registration options for existing active events

**As a** visitor,
**I want** the events that are already live to show their registration options too,
**So that** the action bar is not empty for every event posted before Story 12.1 was deployed.

**Acceptance Criteria:**

*   **Given** the active events (Story 0.55's `buildActiveEventCondition` / `selectActiveEventIds`), **then** a data script reads each event's stored `links`, unwraps the double-encoded jsonb string the way `match-event-to-existing.ts` does (`#>> '{}'`, BUG-063), runs Story 12.1's `selectRegistrationOptions` rule from `packages/domain` (no second copy) and inserts the options that do not exist yet. The caption is no longer stored, so the stored link cannot show where it came from: every backfilled option has source `IMAGE` and `low_confidence = true`.
*   **And** the script is dry run by default and prints counts and ids only (no URL, no caption, no phone); `--apply` needs the writer credential and the reviewed plan fingerprint, writes a rollback file and is insert-only into `registration_options` (it never touches `events.links` or any other table). The Story 0.55 harness is update-only in v1: this story extends it with an insert mode (rollback deletes the inserted ids) or states why it does not, as a decision at its own creation.
*   **And** it is a local step: it runs from the owner's machine after Story 12.1's `deploy-infrastructure` job is green and before Story 12.5 ships. It is never run in a cloud session, and the dry-run output is recorded in the story.

**Depends on:** Story 12.1 merged and deployed; Story 0.55.

**Deploy order:** none (a data script; no API, web or schema change).

**Note:** Added 2026-12-02 from the owner's answer to the Story 12.1 creation question ("Does 12.1 backfill registration options for existing events?": no, a separate story). Gate: this is a single-story split off 12.1, hence the letter.

### Story 12.3: Read registration options through a separate uncached query that returns safe descriptors only

**As a** visitor,
**I want** the registration choices of an event without any number or organizer URL in the page,
**So that** cached pages never carry a phone or a raw destination.

**Acceptance Criteria:**

*   **Given** the registration read, **then** it is a separate **uncached** query (never through `get-event-by-slug-cached.ts`, never part of `Query.events`) that returns only option id (opaque), label, type (`LINK | WHATSAPP | PHONE | FILE | CONTACT`), destination host and masked phone (for example `+62 8** **** 12`); it never returns the full URL or the phone number (test).
*   **And** options are excluded from meta tags, share payloads and analytics events.

*   **And** (owner readiness corrections, 2026-12-02) the descriptor also carries `lowConfidence` (shown by 12.5); the query is a public root field listed in `PUBLIC_ROOT_FIELDS` (`auth-surface.ratchet.test.ts`) with a reason and a source, and nothing reachable from its type carries a user identifier; an option is hidden once past retention by the shared "event end + 1 day" predicate.
*   **And** (owner answers, 2026-12-02, at story creation): **(1)** Story 12.3 creates the shared predicate (`buildEventWithinRetentionCondition`, `packages/graphql-select/retention-sql.ts`); 12.9 reuses it for the sweep and writes no second one. It is judged per schedule in the schedule's own time zone (`schedule_past_cutoff_date`, UTC when unresolved); the event stays inside retention through the whole calendar day after its latest end date; deleted and merged events return nothing. **(2)** Only options that carry a number (`phone_e164`) are hidden by date; `LINK`, `FILE` and `CONTACT` options stay readable on past events. **(3)** A label that contains a URL-like token or a run of six or more digits is returned as `null` (pure rule `toSafeRegistrationLabel`; 12.8 makes it use `scrubContactData`). The opaque id is `ro_<uuid>`, parsed by a domain helper that Story 12.4 uses.

**Depends on:** Story 12.1.

**Deploy order:** API only. No web document reads the new query in this story; its first web reader ships with 12.5, after this story's API is deployed.

### Story 12.4: Add the first-party link endpoint `/go/` with allow-list, blocklist and kill switch, and move the existing event links onto it

**As a** visitor,
**I want** every organizer link of an event to go through a checked first-party link,
**So that** a bad or blocked destination is stopped even on old events.

**Acceptance Criteria:**

*   **Given** the endpoint (AD-57), **then** it accepts only an opaque id, never a URL; checks a scheme allow-list (`https`, `wa.me` over https, `tel`), a host blocklist that applies at once to every event and a kill switch per option; answers 302; an unknown, expired or blocked id answers a first-party page. The descriptor read of 12.3 never carries a full URL or a phone number.
*   **And** event links of Story 0.37 (owner decision, input 14): given an event with `events.links`, when its detail page renders (page and `@modal` route, both cached through `get-event-by-slug-cached.ts`), then each link is `<a href="/go/{opaqueId}" target="_blank" rel="noopener noreferrer">` showing its label and destination host; the full URL is not in the HTML (test on the rendered page).
*   **And** the public `Event.links` read returns descriptors (opaque id, label, host) and no `url`; the correction dialog (`correction-dialog.tsx`) and the moderator re-extract preview get the full URL through a gated read (owner answer Q10).
*   **And** the endpoint applies to event links the same checks as to options (blocklist effective for past events too, kill switch per link, first-party page for an unknown, blocked or removed id); writes still pass `sanitizeEventLinks`.
*   **And** the opaque id of an event link is derived at read time (event id plus a keyed hash of the link URL, AD-57) and resolved from `events.links`; no stored id, no data write; test: a link of a past fixture event redirects through `/go/` with no row written. Where the endpoint runs (web route or API Lambda) is decided in this story (AD-57 Deferred). The decision records whether a `next.config` rewrite or middleware plus rewrite can carry the Story 0.57 proxy secret and the visitor IP to the API on Vercel (readiness G1-3; a plain `next.config` rewrite cannot add a request header). If the chosen route cannot carry them, Story 12.10's per-IP budget on `/go/` does not see the visitor's IP, and the story says so.
*   **And** this story builds the blocklist and kill-switch table and the `requireModerator` mutations that manage it; the moderator page is Story 12.4a (owner answer Q3).
*   **And** Story 4.10's three-state `links` rule is unchanged (owner answer Q6). The correction dialog's links field is disabled until the gated full-URL read has succeeded, then the form remounts with the real seed. Tests: (a) the read fails, the field stays disabled and a submit omits `links`; (b) the data arrives after the form mounted, the form remounts with the seeded links and no submit sends `links: []` unless the user removed every seeded link.
*   **And** ratchet 12.z covers `EventDetailView.tsx`'s link list.

**Depends on:** AD-55, AD-57, Story 12.1 (the event-link part needs only AD-57).

**Deploy order:** never change `Event.links` so that `links { url label }` stops validating, and never remove `url` from the shared `EventLink` type (`ProposedEventCorrectionData.links` uses it, read by `corrections.graphql`). (A, API, additive) a new output type for `Event.links` with `id`, `label`, `host` and `url` still served; `EventLink` stays for corrections; the gated full-URL read for the correction dialog; the blocklist and kill-switch store and its `requireModerator` mutations; the API side of `/go/`; the keyed-hash secret, created locally before A merges. (B, web, merged after A's `deploy-infrastructure` is green) `getEventBySlug` selects `links { id label host }`; `EventDetailView.tsx` renders `/go/` links; the dialog reads the gated query, with its links field disabled until that read succeeds and the form remounted (no server change to Story 4.10's rule); the `/go/` route or rewrite. The API may make `url` nullable and always null in the same pull request as B (order-safe: old documents still validate). Removing the field from the schema is a later API-only pull request. The re-extract preview (`reextract.graphql`) uses its own moderator-only `ReextractionPreviewLink` type and needs no change. Details: readiness report, G1-2.

### Story 12.4a: Add a moderator page for the destination blocklist and kill switch

**As a** moderator,
**I want** to block a host or switch off one link from a page, including on my phone,
**So that** a bad destination is stopped at once without a developer.

**Acceptance Criteria:**

*   **Given** a moderator, **then** a page lists the host blocklist entries and the kill-switch entries, and adds or removes them through the `requireModerator` mutations of Story 12.4; a non-moderator cannot reach the page or the mutations.
*   **And** a new entry takes effect at once on `/go/` (the endpoint is `no-store`), for past events too; the page shows each entry's reason and who added it.
*   **And** the page works at phone width; the UI follows the project's UI rules and has a case in the accessibility suites (Gate 2, in `bmad-create-story`).

**Depends on:** Story 12.4. Does not block Story 12.5.

**Deploy order:** web only. The mutations are already served by the API from Story 12.4.

**Note:** Added 2026-12-01 from the owner's answer Q3 to the Epic 12 readiness report.

### Story 12.5: Show the event action bar on phones and the side card on desktop

**As a** visitor,
**I want** the main way to register always in reach,
**So that** I can act on an event without hunting through the page.

**Acceptance Criteria:**

*   **Given** the event detail, **then** below `lg` a bottom action bar, at `lg` and up a sticky side card, and in the `@modal` route a sticky modal footer (D11), on the `z-overlay-sticky` tier (AD-33); one primary call to action, up to three icons and a kebab, chosen by the handoff's state table (first match wins); the call-to-action label per event type with fallback "Register" (D8); Share in the bar and the header's heart, calendar and share moved to it (D10).
*   **And** every action links through `/go/` (12.4) and shows its destination host (trust line); an option read from an image shows the low-confidence mark with a link to the original post.
*   **And** tokens only, lucide icons, EN + ID copy; the flow follows `EXPERIENCE.md` "Planned: Event Registration and Call to Action"; prototypes are translated, not copied.
*   **And** this story adds **every file it owns that mentions `registrationOptions` or the descriptor type** to `ALLOWED_READERS` in `apps/backend/src/schema/registration-options.read.ratchet.test.ts` (its `.graphql` document and the action bar, side card and modal footer components), each with a reason and the story, in its own pull request; metadata, share and analytics files and the cached event read stay banned even when listed (owner decision, 2026-12-02). List the files when the story is created.

**Depends on:** Stories 12.3, 12.4; UX.

### Story 12.6: Open a sheet when an event has several registration options

**As a** visitor,
**I want** to choose between several ways to register,
**So that** I pick the channel that suits me.

**Acceptance Criteria:**

*   **Given** an event with two or more options, **then** the primary action opens a sheet listing each option with its label and destination host, each a `/go/` link; a multi-event post attaches a phone only when the post yields one event or the option names its event (D4).

**Depends on:** Story 12.5.

### Story 12.7: Show the event's price tiers and the "from" price beside the registration buttons

**As a** visitor,
**I want** the prices next to the registration buttons,
**So that** I know the cost before I click.

**Acceptance Criteria:**

*   **Given** the event's tiers (11.8), **then** buttons carry no price; `fromPrice` and the tiers sit beside the buttons; `ticketPrice` is shown as today where the event has no tiers; low-confidence tiers carry the mark.
*   **And** Story 0.35's displayed `ticketPrice` string stays in force; `fromPrice` is shown beside it only where tiers exist.
*   **And** (Epic 11 readiness G1-1, carried 2026-12-01) the API exposes the tiers and `fromPrice` on `Event` through the AD-17 field map; `coreEventName` is never exposed (11.18z).

**Depends on:** Stories 11.8, 12.6. Blocked on Story 11.2 through 11.8, which changes the extraction and waits for the replay gate.

**Deploy order:** two pull requests. (A, API) `Event` gains the tier fields and `fromPrice`. (B, web) the event queries read them and the UI shows them, merged only after A's `deploy-infrastructure` job is green.

### Story 12.8: Detect registration phones deterministically and scrub free text

**As a** developer,
**I want** registration phones found by code and every other number removed from stored text,
**So that** a phone lives only where its retention is enforced.

**Acceptance Criteria:**

*   **Given** a post, **then** `detectRegistrationPhones` (AD-56, `libphonenumber-js`, mobile only, a registration cue near the number) stores a found number only in `registration_options` as E.164, never with a person's name; every other free-text field passes `scrubContactData`; both 100% unit tested.
*   **And** `contactInfo` is not exempt from the scrub (owner answer Q4, 2026-12-01): official office numbers (Story 3.6i) stay there, and a number detected as a registration phone is removed from it, because FR133 stores it only in its registration option; a test covers both.
*   **And** every other private contact is still discarded (Story 3.6i); the audit log stores no number (AD-29); the PRD privacy amendment (FR133) is in force before this ships.

**Depends on:** AD-56, Story 12.1.

### Story 12.9: Delete registration phones after the event ends (retention sweep)

**As a** person whose number was on a poster,
**I want** the number deleted soon after the event,
**So that** FestDaily does not keep it longer than registration needs.

**Acceptance Criteria:**

*   **Given** a registration phone, **then** a step of the 5-minute job-engine sweep (AD-55, AD-58 host, decided 2026-11-27) hard-deletes it at event end + 1 day; it is also deleted on takedown, on permanent delete and when a re-extract no longer finds it; the read predicate hides it once past retention even before the sweep runs.
*   **And** raw captions are blanked 30 days after expiry (existing rule kept); the infra docs are updated for the new sweep step.
*   **And** (owner answer, 2026-12-02, at the creation of Story 12.3) the "event end + 1 day" predicate already exists: Story 12.3 builds `buildEventWithinRetentionCondition` (`packages/graphql-select/retention-sql.ts`). The sweep uses its negation and never writes a second definition.

**Depends on:** Story 12.8.

### Story 12.10: Add WhatsApp and phone actions with a message preview, revealed on action

**As a** visitor,
**I want** to message or call the organizer from the event,
**So that** I can register by WhatsApp or phone when that is the channel.

**Acceptance Criteria:**

*   **Given** an option of type WHATSAPP or PHONE, **then** the number is returned only when the user acts (POST, per-IP rate limit, declared public under AD-7); "Copy number" on desktop, `tel:` on touch; WhatsApp goes through `/go/`; a message preview is shown before WhatsApp opens.

**Depends on:** Stories 12.4, 12.5, 12.8, 0.57.

**Deploy order:** two pull requests. (A, API, plus the web proxy's IP forwarding from 0.57 if not yet live) the public reveal mutation and the per-IP budget on `/go/` for WhatsApp and phone options. (B, web) the reveal document and the actions, merged only after A's `deploy-infrastructure` job is green.

### Story 12.11z: Ratchet: the event detail renders organizer or scraped destinations only as `/go/` links

**As a** developer,
**I want** a source scan that fails when the event detail puts an organizer URL in the page,
**So that** a new component cannot bypass the link endpoint.

**Acceptance Criteria:**

*   **Given** the event-detail components, **then** a scan fails when one puts a URL from an option, a QR, a contact, a brochure or an event link (`events.links`, Story 0.37) into `href`, `window.open` or `location` other than a `/go/` link; first-party navigation (calendar, share, map link) is exempt by name.

**Depends on:** Stories 12.4, 12.5.

**Note:** Proposed as "12.z"; numbered `12.11z` (sprint-status key `12-11z-...`), the next free number with the `z` suffix, as `10.14z` was.

### Story 12.2: Decode QR codes into registration links (last, behind the memory gate)

**As a** visitor,
**I want** a registration link printed only as a QR code to become a button,
**So that** I can register without scanning the poster.

**Acceptance Criteria:**

*   **Given** every other Epic 12 story has shipped, **then** the gate before merge holds: (1) the cause of the AI-processor Lambda out-of-memory seen since 2026-11-20 is understood and written down; (2) the paired local measurement of 11.2 shows the peak memory with decoding at most 10% above the same replay without it (owner answer Q3), and after release, with decoding behind a switch that can turn it off, the production memory logs confirm the AI-processor Lambda stays below 80% of its configured memory (owner answer 2026-11-28); (3) decoding runs on a downscaled copy of the image. PR #266 (merged) added JS heap, sharp and per-post memory logging to the AI processor; use those logs for (1) and (2).
*   **And** a button needs a decoded payload; a payment payload is never a Register button; the destination host is always shown; a decoded link can feed AD-30 Rule 7 as a `sharedLink` clue.
*   **And** the infra docs are updated in the same change (`zxing-wasm` in the AI-processor bundle; CLAUDE.md section 4). Slice 1 does not wait for it.

**Depends on:** AD-57, Stories 12.1 and 11.2, the memory gate; ships last in Epic 12.
