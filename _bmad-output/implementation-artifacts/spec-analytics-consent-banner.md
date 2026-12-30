---
title: 'Ask before analytics and session replay'
type: 'feature'
created: '2026-12-30'
status: 'in-review'
baseline_commit: '7701035'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** PostHog (analytics and session replay) started for every visitor without asking (FIND-261227-9k2).

**Approach:** A banner asks once per browser, for signed-out and signed-in visitors alike; PostHog starts only after "Agree". The owner approved the look from screenshots on 2026-12-30, with one wording for the banner and the Privacy settings page, naming "analytics" and session recording rather than the vendor (the Privacy Policy names PostHog).

## Boundaries & Constraints

**Always:** no `posthog.init` before a yes; refusing or not answering leaves every feature working; the two buttons are equal in weight; the answer can be changed (Privacy settings; "Analytics choice" in the signed-out menu); the banner waits for the consent screen, and the location and install asks wait for the banner.

**Never:** no banner and no analytics in the embeddable widget; no new legal version (the version 2 of the retention change in the same branch is not released yet); no deletion of data already at PostHog.

## I/O & Edge-Case Matrix

| Scenario | Expected |
|----------|----------|
| No answer | banner shown; nothing sent |
| "Decline" | nothing sent; `ph_` storage and cookies of earlier visits removed |
| "Agree" | PostHog starts without a remount; a signed-in account is identified |
| Yes then no | recording and capture stop, stored PostHog data removed, also after a sign-out |
| Answer in another tab | applied here too |
| Storage blocked | the answer holds for this page load |
| No PostHog environment (CI, E2E) | no banner, asks behave as before |
| Widget route | nothing asked, nothing started |

</frozen-after-approval>

## Code Map

- `packages/analytics/src/{analytics-consent,posthog-runtime,posthog-provider,posthog-init-options,reset-identity}.ts`
- `apps/web/src/features/analytics-consent/analytics-consent-banner.tsx`
- `apps/web/src/app/[locale]/settings/privacy/analytics-panel.tsx`
- `apps/web/src/components/layout/AppShellWrapper.tsx`, `providers/auth-session-provider.tsx`
- `packages/ui/src/core/app-shell/{UserMenu,AppShell}.tsx`
- `apps/web/content/legal/privacy.{en,id}.md`, PRD sections 3.14 and 5

## Tasks & Acceptance

**Execution:**
- [x] Consent store and gated PostHog start, with tests
- [x] Banner, Privacy settings switch, menu entry, held-back asks, with tests
- [x] Privacy Policy (EN and ID) and PRD amendments

**Acceptance Criteria:**
- Given a new browser, when a page loads, then no request goes to PostHog until "Agree".
- Given "Decline", then every page works and the question does not come back.
- Given the Privacy settings page, then its switch shows and changes the banner's answer with the banner's sentence.

## Verification

- analytics, ui and web test suites; lint; build; browser run of the banner with a fake PostHog key, counting requests to the PostHog host.
