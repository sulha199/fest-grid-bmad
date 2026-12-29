# Epic 17 Context: Public Launch Readiness

<!-- Compiled from planning artifacts. Edit freely. Regenerate with compile-epic-context if planning docs change. -->

## Goal

The app can be announced to the public before 2027-01-01 (a developer forum, about 100 users, non-commercial): a person accepts the terms and chooses personalization knowingly, signing out leaves no identity behind, and the known weak points are checked. Go or no-go is 2026-12-30.

## Stories

- Story 17.1: Require consent on a screen after the first sign-in (done)
- Story 17.1a: Show the consent screen and opt-in on the web (done)
- Story 17.2: Reset analytics on sign-out (done)
- Story 17.3: Harden what a technical audience will probe (done)
- Story 17.4: Check capacity and plan limits

## Requirements & Constraints

- The owner must know the limits before the announcement, so the app does not stop under the first visitors.
- Performance budgets: the Discovery read answers within 500 ms; a personal build takes at most 2 s.
- The repository is public: no post URL, account name, secret or account-specific address goes into a committed file.
- Infrastructure changes are out of this story; a gap found (for example a missing budget alarm) is written down and put on the backlog.

## Technical Decisions

- The web calls the API through its own `/api/graphql` route on Vercel; the API itself is AWS API Gateway with one Lambda, and each API Lambda holds one pooler connection to Supabase Postgres.
- The anonymous Discovery read serves a stored list; the personal list is built per user (on demand and by a daily run) and is logged with its duration and its parts.
- The Discovery read has no per-IP limiter. The API Gateway usage-plan throttle most likely limits nothing, because no method requires an API key (not tested).
- The infrastructure code has CloudWatch alarms for the scraper and the daily Discovery run, and no budget alarm.

## Cross-Story Dependencies

- None. Story 17.4 depends on no other story.
