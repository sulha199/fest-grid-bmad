---
backlog_id: CC-261227-6ji
status: approved
date: 2026-12-27
title: Public launch readiness before 2027-01-01
---

# Sprint Change Proposal: public launch before 2027-01-01

## 1. Issue summary

The owner will announce the app on a developer forum before 2027-01-01. Expected audience: about 100 users (a guess; a forum post has no reliable bound). The app has no payments. So far only internal accounts have signed in (4 user rows, read-only count, 2026-12-27).

Plans assumed that public release was not near. Four gaps follow:

1. Sign-in shows no Terms or Privacy link and records no acceptance.
2. Personalized Discovery is planned **on by default**, and its switch may be turned on only after a counsel review that has not happened (AD-69, PRD 5).
3. Signing out does not reset analytics, so a shared browser stays attributed to the previous account.
4. No load test exists, and several defects matter more with a technical audience.

### Owner decisions (2026-12-27)

| # | Decision |
| --- | --- |
| O1 | Personalization is **on** at launch, with **explicit opt-in**. No counsel review before launch; the owner accepts that risk. |
| O2 | Acceptance of the Terms and the Privacy Policy is a **mandatory checkbox on a screen after the first sign-in**, which must be ticked to continue. |
| O3 | Age (18 or older) is asked **only** in the personalization opt-in. |

## 2. Impact analysis

### Epics and stories

| Item | Change |
| --- | --- |
| **New Epic 17: Public Launch Readiness** | Stories 17.1 to 17.4 below. |
| Epic 15, Stories 15.7 to 15.10 (web) | All must ship before launch, because O1 turns them on. |
| Epic 15, Story 15.2 (done) | The stored default changes from on to off (done inside 17.1, no reopening). |
| Epic 15, Story 15.10 (web, in progress) | Not edited while its pipeline runs; 17.1 adds consent to its switch. |
| Epic 16 (Scout) and open Epic 11 stories | Not needed for launch. No change. |

### Artifacts

| Artifact | Change |
| --- | --- |
| PRD | 3.21 (default, opt-in, age), 5 "Personalization Data", new Section 3.24 with FR167 to FR169. |
| Architecture spine | AD-69 rule 1 amended, AD-68 default, new AD-76 (consent record). |
| UX | A consent dialog (new), a Settings switch that asks for consent. A text mock-up in Story 17.1 replaces a separate UX run. |
| Legal documents | Terms and Privacy, English and Indonesian, updated in Story 17.1. A draft exists, uncommitted, and still says "on by default". |
| Database | New table `user_consents`; `user_settings.personalization_enabled` default false, existing rows set to false. |
| Infrastructure | No new service. `DISCOVERY_PERSONALIZATION_ENABLED` is already `true` (repository variable, set 2026-12-27). |

### Current state that matters

- The server switch variable is already `true`. Once the web batch `s-C17-web` merges, personalization is live **by default** until Story 17.1 merges. Today only internal accounts are affected. **Story 17.1 must be merged before the announcement.**
- The PostHog flag `discovery-personalization` exists. Only the variant `test` gets the personal order.
- Database size is 206 MB of the 500 MB of the Supabase free plan.
- Lambda concurrency in the deploy region (us-east-1) is 1,000. `FIND-261204-xky` records 10 and can be closed for that region.

## 3. Recommended approach

**Direct adjustment**: add Epic 17 and finish the web half of Epic 15. Rollback is not useful (nothing built is wrong). Cutting scope is kept as the fallback.

**Effort:** medium. **Risk:** medium to high, because of the date. Evidence for pace: Story 15.7 took about 3 hours from gate to first review on 2026-12-27.

**Fallback (go or no-go on 2026-12-30):** if Story 17.1 or the web batch is not merged and checked, set `DISCOVERY_PERSONALIZATION_ENABLED=false`, redeploy, and launch without personalization. The Terms acceptance and the analytics reset still ship.

### Sequence (targets, not promises)

| Date | Work |
| --- | --- |
| 12-28 | Merge `s-C17-web`; Story 17.2; start Story 17.1. |
| 12-29 | Merge Story 17.1 with the legal text; Story 17.3. |
| 12-30 | Story 17.4; owner checks; go or no-go. |
| 12-31 | Announce. |

## 4. Detailed change proposals

### 4.1 New Epic 17: Public Launch Readiness

**Story 17.1: Ask for consent at sign-in** (tier: Full)

As a user, I want to accept the terms and choose personalization, so that nothing about me is used without my knowledge.

- Given a signed-in account with no record of the current legal version, a screen after sign-in blocks the app until it is answered. It has:
  - a **required** checkbox, unchecked: "I accept the Terms of Service and have read the Privacy Policy" (both linked), with "Continue";
  - an **optional** checkbox, unchecked and visually separate: "I am 18 or older. Order the Discover list by my activity, including events I save (health events too)";
  - "Sign out" for a user who does not accept.
- Accepting writes one `user_consents` row per kind (`TERMS`, `PERSONALIZATION`) with the legal version and time. No birth date is stored.
- The optional box sets `personalization_enabled`. Unchecked means date order, and none of the personalization records is written.
- The optional box is shown only while the server switch is on.
- In Settings, turning personalization on asks for the same 18+ confirmation and records it; turning it off records the withdrawal.
- Existing accounts see the dialog once. The migration sets their `personalization_enabled` to false.
- The sign-in surface also links both documents.
- A new legal version asks for the required box again; it does not change the personalization answer.
- The personal order is withheld only when the flag answers `control`. A flag that does not load (for example an ad blocker, likely with a developer audience; no PostHog proxy exists in the code) leaves an opted-in user on the personal order.
- Terms and Privacy (English and Indonesian) describe the opt-in, the record, and that the current location is sent with the Discover list request.
- WCAG 2.2 AA with the three suites; English and Indonesian; row level security on the new table.
- **Depends on:** `s-C17-web` merged.

**Story 17.2: Reset analytics on sign-out** (tier: Small)

- On `SIGNED_OUT` (all three sign-out paths), analytics is reset through a helper of `@festgrid/analytics`. Tested.
- The Privacy Policy sentence that says the link remains after sign-out is corrected.

**Story 17.3: Harden what a technical audience will probe** (tier: Light; existing backlog rows)

- `BUG-261204-h1g`: the widget `frame-ancestors` rule is never active.
- `FIND-021`: scraped text is not escaped in moderator emails.
- `FIND-261227-p1c`: a "Not interested" mark can survive a reset.
- Check, then fix if true: whether a non-moderator can start an AI extraction job on a stored post through `extractEventDataFromUrl`, and what bounds its cost.

**Story 17.4: Check capacity and plan limits** (tier: Small)

- Load test the **API** (not the Vercel pages: Vercel's fair use rules forbid load tests without authorization) with the Discovery read at 20 to 50 concurrent requests; record p95 and errors against the 500 ms read and 2 s build budgets. Note that the per-IP limiter applies to a single test machine.
- Measure one personal build on production-size data.
- Record the plan limits and current use (table below) and where the owner is alerted.

| Service | Free limit (read 2026-12-27) |
| --- | --- |
| Vercel Hobby | 100 GB transfer, 1,000,000 function calls a month; **personal or non-commercial use only** |
| Supabase | 500 MB database, 5 GB egress |
| PostHog | 1,000,000 events, 5,000 session replays a month |
| Geoapify | 3,000 credits a day; attribution required |

### 4.2 PRD

Section 3.21:

- OLD: "Personalization is **on by default**, with a clear switch in Settings. When it is off, the list uses date order and the user's bucket is deleted."
- NEW: "Personalization is **off until the user opts in** (FR168): an optional, unchecked box in the sign-in consent dialog, with a confirmation that the user is 18 or older. The user can change it on the Privacy settings page. When it is off, the list uses date order and the user's bucket is deleted."

Section 5, "Personalization Data":

- OLD: "Compliance has **not** been reviewed by counsel; that review is needed before the feature is turned on for the public."
- NEW: "Compliance has **not** been reviewed by counsel. By owner decision of 2026-12-27 the feature is turned on at launch with explicit opt-in; the review stays an open item."
- Also correct: religion is **general** personal data under Law 27/2022 Article 4(3), and health data is **specific** (Article 4(2)). The current sentence calls both specific.

New requirements:

- **FR167:** a signed-in user accepts the Terms and the Privacy Policy through a required checkbox; the version and time are recorded.
- **FR168:** personalization is opt-in, with an 18+ confirmation, recorded and withdrawable.
- **FR169:** signing out resets the analytics identity.

### 4.3 Architecture spine

- **AD-69 rule 1.** OLD: "It is turned on only after the PRD's counsel review." NEW: "The owner turns it on (2026-12-27). A personal build, a personal record and the daily run for a user need that user's recorded opt-in."
- **AD-69 rule 2.** OLD: "If the flag has not loaded in 1 second, the page uses date order." NEW: "Date order is used only when the flag answers `control`. If it has not loaded in 1 second, an opted-in user gets the personal order." Story 15.7 AC 12 is superseded on this point by Story 17.1.
- **AD-68.** `user_settings.personalization_enabled` defaults to **false**, also with no row. `keep_view_history` is unchanged.
- **New AD-76: consent is a recorded fact.** `user_consents` (`user_id`, `kind`, `legal_version`, `accepted_at`, `withdrawn_at`), FK `ON DELETE CASCADE`, owner-only, row level security. The API, not the web, decides whether the current version is accepted.

## 5. Implementation handoff

**Scope: Moderate** (new epic and stories, small PRD and spine edits).

| Who | What |
| --- | --- |
| Developer (pipeline) | 17.1 (create story, dev, review); 17.2 to 17.4. |
| Owner | The checks below; approve the dialog text; the go or no-go on 12-30. |

**Owner checks before the announcement**

- Google OAuth consent screen: publishing status is "In production". In "Testing", only listed test users can sign in.
- PostHog flag `discovery-personalization`: **done**. Enabled, all users, `test` 100% and `control` 0% (owner's screenshot and check, 2026-12-27).
- Vercel Hobby: keep the app without payments. The text "Paid plans ... are not available yet" is shown to moderators only; remove it if Vercel's rule worries you.
- Data collection budget: `FIND-103` (the Apify free plan cannot carry the daily load), so events keep arriving.
- `festdailyapps@gmail.com` is read, because removal and account deletion requests arrive there.

**Success criteria**

- A new account cannot use signed-in features without accepting the terms.
- An account that did not opt in has no bucket, no discovered record and no open days.
- After sign-out, new analytics events are not attributed to the previous account.
- The Discovery read meets its budget in the load test, or the gap is written down and accepted.

**Open after launch (backlog)**

- Counsel review and a data protection impact assessment (Law 27/2022 Article 34). Government Regulation 33/2026 sanctions apply from **2027-01-16** (from a law firm summary, not the official text).
- Analytics and session replay run for signed-out visitors without consent.
- Self-service account deletion and data export.
- Automatic deletion periods (`BUG-261225-kcu`, `BUG-261220-zhp`, `FIND-261227-emq`).
- A comparison group, once there are enough users.

## Change checklist record

| Section | Result |
| --- | --- |
| 1 Trigger | Done: owner's release decision (no triggering story). |
| 2 Epics | Done: new Epic 17; Epic 15 web required. |
| 3 Artifacts | Done: PRD, spine, UX, legal, database. |
| 4 Path | Done: direct adjustment; scope cut as fallback. |
| 5 Proposal | Done. |
| 6 Approval and status updates | Done: approved by the owner 2026-12-27; `epics.md`, PRD, spine, `sprint-status.yaml` and the backlog board updated. |
