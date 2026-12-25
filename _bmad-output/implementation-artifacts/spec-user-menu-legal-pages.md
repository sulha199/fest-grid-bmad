---
title: 'User menu for signed-out visitors, language switch, Terms of Service and Privacy Policy'
type: 'feature'
created: '2026-12-25'
status: 'done'
review_loop_iteration: 0
baseline_commit: '9512bb4d9a665f328a7edc3b740e91126b5106da'
context:
  - '{project-root}/_bmad-output/project-context.md'
  - '{project-root}/_bmad-output/project-rules/frontend-ui.md'
  - '{project-root}/_bmad-output/project-rules/testing.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** A signed-out visitor only gets a Login nav item: no menu, no way to change language, and the app has no Terms of Service or Privacy Policy.

**Approach:** Signed out, the Login item becomes a hamburger "Menu" opening the user menu (Log in, Language, Terms, Privacy). Signed in, the menu keeps working as today and gains Language, Terms and Privacy. Write both legal documents from what the app does today, and add a project rule that keeps them current.

## Boundaries & Constraints

**Always:** en and id for every string and both documents; documents describe only built behavior; the menu keeps its current dismiss and focus behavior; 44 px targets; `/terms` and `/privacy` need no sign-in; menu "Log in" goes to `/login`, as the nav item does today.

**Ask First:** publishing any personal contact address or legal name (the repository is public); changing data collection to make a document statement true.

**Never:** claim self-service account deletion or data export (neither exists); add a consent wall or cookie banner; edit `design-artifacts/`.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| Signed out | press hamburger | Log in, Language, Terms, Privacy; no Log out | N/A |
| Signed in | press avatar | today's entries, then Language, Terms, Privacy, Log out | N/A |
| Switch language | `/en?q=jazz`, press "Bahasa Indonesia" | `/id?q=jazz`, menu closed | N/A |
| Session still loading | page load | hamburger until the session resolves | N/A |
| Direct URL | `/id/privacy`, signed out | Indonesian policy renders | unknown locale: existing 404/redirect |

</frozen-after-approval>

## Code Map

- `packages/ui/src/core/app-shell/AppShell.tsx` -- `renderProfileItem` renders the signed-out `/login` link; owns menu open state
- `packages/ui/src/core/app-shell/UserMenu.tsx` -- hand-rolled menu, signed-in only today
- `apps/web/src/components/layout/AppShellWrapper.tsx` -- labels, auth state, router
- `apps/web/src/features/auth/login-gates.ratchet.test.ts` -- only `AppShell.tsx` may name `/login`
- `apps/web/scripts/vercel-ignore-build.sh` -- skips preview builds for `.md`-only changes
- `CLAUDE.md`, `_bmad-output/project-context.md` -- project rules

## Tasks & Acceptance

**Execution:**
- [x] `apps/web/content/legal/{terms,privacy}.{en,id}.md` -- write the four documents
- [x] `apps/web/src/app/[locale]/{terms,privacy}/page.tsx`, `src/features/legal/` -- static pages rendering the Markdown (`react-markdown`), localized metadata, in `PageContainer`
- [x] `apps/web/scripts/vercel-ignore-build.sh` -- build when `apps/web/content` changes
- [x] `packages/ui/.../UserMenu.tsx` -- signed-out variant; language group (`aria-pressed`, `lang`); legal links; `loginHref` passed in
- [x] `packages/ui/.../AppShell.tsx` -- hamburger trigger with label "Menu" when signed out (tab bar and sidebar)
- [x] `AppShellWrapper.tsx`, `locales/{en,id}.json` -- labels; switch locale keeping path and query
- [x] app-shell unit and a11y suites, wrapper test, affected e2e -- cover the matrix; test that en and id documents have the same section count
- [x] `CLAUDE.md` new section, pointer in `project-context.md` -- legal upkeep rule

**Acceptance Criteria:**
- Given a `bmad-quick-dev` run or a story moving to `review` or `done`, when its diff touches a listed trigger, then the rule requires updating both documents in both languages and their date in the same pull request; otherwise it records "Legal docs: no change".

## Spec Change Log

## Design Notes

Rule triggers: new personal data or column about users, vendor/SDK, cookie or storage key, analytics event carrying user input, retention or deletion change, sign-in method, email or push type, AI use of user data, data source, user-submitted content, payment, or a "planned" feature going live (Epic 15 history/personalization, AI filter).

Facts for the documents: Google sign-in via Supabase (email, name, avatar); timezone, saved locations, favorites, calendar additions, follows, votes, reports, corrections, widgets, AI filter prompts; BYOK Gemini key KMS-encrypted and used to extract public posts of followed accounts, results shared with all users; PostHog (US) with account id, session replay, search text; browser location in memory, sent to the server for the "current location" filter and when used to set a saved or default location (then geocoded, cached and stored); FCM, SES; Geoapify, Vercel, AWS, Instagram embed, Apify and Bright Data (public posts); faces blurred by default; registration contact entries deleted a day after the event; captions of event-linked posts blanked 30 days after it, while raw scraper output, other captions, stored images and logs have no deletion period; DB backups 30 days; soft-deleted rows are kept.

Governing law Indonesia (PDP Law 27/2022, already cited by PRD Section 5); Indonesian text prevails. Contact address approved by the owner at checkpoint 1: festdailyapps@gmail.com. `EXPERIENCE.md` still describes the signed-out `/login` item; this request supersedes it.

## Verification

**Commands:**
- `pnpm --filter @festgrid/ui test` and `lint` -- pass
- `pnpm --filter web test`, `lint`, `build` -- pass

**Manual checks:** screenshots signed out, phone and desktop, en and id.

## Suggested Review Order

**Menu for signed-out visitors**

- Entry point: one trigger for both states; signed out it is "Menu" with a hamburger.
  [`AppShell.tsx:238`](../../packages/ui/src/core/app-shell/AppShell.tsx#L238)

- Signed-out menu lists only anonymous items; account entries stay signed-in.
  [`UserMenu.tsx:114`](../../packages/ui/src/core/app-shell/UserMenu.tsx#L114)

- Current language carries a check mark as well as the fill.
  [`UserMenu.tsx:263`](../../packages/ui/src/core/app-shell/UserMenu.tsx#L263)

**Language switch**

- Full load keeps query and hash, and avoids the `@modal` interception.
  [`switch-locale.ts:10`](../../apps/web/src/lib/switch-locale.ts#L10)

- No switch on `/go/` pages, which have no localized address.
  [`AppShellWrapper.tsx:228`](../../apps/web/src/components/layout/AppShellWrapper.tsx#L228)

**Legal documents and pages (please read the text itself)**

- What is collected, including the gaps with no deletion period.
  [`privacy.en.md:8`](../../apps/web/content/legal/privacy.en.md#L8)

- Indonesian text is the one that prevails.
  [`privacy.id.md:99`](../../apps/web/content/legal/privacy.id.md#L99)

- Terms of Service, same structure in both languages.
  [`terms.en.md:1`](../../apps/web/content/legal/terms.en.md#L1)

- Static page per locale, rendered from the Markdown file.
  [`legal-page.tsx:22`](../../apps/web/src/features/legal/legal-page.tsx#L22)

- Bad frontmatter or an impossible date fails the build.
  [`load-legal-document.ts:29`](../../apps/web/src/features/legal/load-legal-document.ts#L29)

**Upkeep rule**

- When a change must update both documents.
  [`CLAUDE.md:47`](../../CLAUDE.md#L47)

**Peripherals**

- A preview build is no longer skipped when only a legal document changes.
  [`vercel-ignore-build.sh:16`](../../apps/web/scripts/vercel-ignore-build.sh#L16)

- Browser tests find the signed-in trigger by its own test id.
  [`profile-menu.ts:9`](../../apps/web/e2e/helpers/profile-menu.ts#L9)

- Both languages must match heading by heading, paragraph by paragraph.
  [`legal-documents.test.ts:15`](../../apps/web/src/features/legal/legal-documents.test.ts#L15)
