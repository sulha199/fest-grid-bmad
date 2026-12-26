---
title: 'Account Settings and following accounts are moderator-only'
type: 'feature'
created: '2026-12-25'
status: 'done'
baseline_commit: '42a7bd3064bf03e0a32bca96d6261bb4ff8f9959'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/project-rules/security.md'
  - '{project-root}/_bmad-output/project-rules/frontend-ui.md'
  - '{project-root}/_bmad-output/project-rules/backend-database.md'
  - '{project-root}/_bmad-output/project-rules/testing.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Every signed-in user can open `/settings/account` and can follow social media accounts. The owner wants both to be for moderators only.

**Approach:** Gate the pages, their menu entries and every follow control by role, enforce the rule in the API, and bring the Terms of Service, Privacy Policy (en, id) and planning documents in line.

**Owner decisions at approval (2026-12-25):** `/posts/select` is moderator-only too. The API key and notification controls close with Account Settings, with no replacement page. No regular user has a key or a followed account, so no data is migrated and the legal documents do not discuss them. Review with subagents. Check whether the PRD and other documents need an update.

## Boundaries & Constraints

**Always:** The server refuses a follow (`subscribeToAccount`, `removeSubscription` RESTORE) and a new or restored API key (`createApiKey`, `deleteApiKey` RESTORE) from a non-moderator with `FORBIDDEN`. Removing your own follow or key stays allowed. A follow button is drawn only for an action the viewer may take. The onboarding wizard is moderator-only. New UI copy exists in `en` and `id`.

**Ask First:** Any migration or script that changes existing rows.

**Never:** No schema change, no data deletion, no change to scraping, quota or notification logic, no removal of the subscription-cap code.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Gated page, moderator | `/settings/account`, `/posts/select`, `/wizard/onboarding/*` | Renders as today | N/A |
| Gated page, user | signed in, role `user` | Redirect to `/`, no page data fetched | N/A |
| Gated page, signed out | no session | Sign-in popup (existing behavior) | N/A |
| Follow or key via API | role `user` | No row written, no vendor call | `FORBIDDEN` |
| Restore via API | role `user`, own deleted row | Row stays deleted | `FORBIDDEN` |
| Unfollow via API | role `user`, own active row | Soft-deleted | N/A |
| Co-author row | user or signed out, not followed | Avatar and name, no button | N/A |
| New post link in AI correction | user without a key | Message that says it is not available, no link | `NO_API_KEY` |

</frozen-after-approval>

## Code Map

- `apps/backend/src/schema/resolvers.ts` -- `subscribeToAccount`, `removeSubscription`, `createApiKey`, `deleteApiKey`; `requireModerator` from `lib/auth/context.ts`
- `packages/ui/src/core/app-shell/profile-menu-entries.ts` -- `account-settings`, `manual-post-selection` entries (`requiresModerator`)
- `apps/web/src/app/[locale]/settings/account/account-settings-content.tsx`, `posts/select/posts-select-content.tsx` -- guard with `features/auth/use-require-moderator.ts`
- `apps/web/src/features/wizard/wizard-registry.ts`, `app/[locale]/wizard/.../wizard-page-content.tsx` -- wizard guard
- `packages/ui/src/features/subscriptions/SubscribedAccountCard.tsx` -- shared account card holding the follow button (`EventSourcePosts.tsx`; `subscriptions-content.tsx` and `jobs/job-row.tsx` draw no button)
- `apps/web/src/features/events/EventDetailWrapper.tsx` -- passes co-author follow handlers; already has `isModerator`
- `apps/web/src/app/[locale]/feed/feed-content.tsx` -- empty state sends users to follow
- `apps/web/src/features/events/correction-dialog.tsx` -- "no API key" link points to the missing route `/settings/api-keys`
- `apps/web/content/legal/{terms,privacy}.{en,id}.md`

## Tasks & Acceptance

**Execution:**
- [x] `resolvers.ts` + backend tests -- moderator checks; tests for the matrix
- [x] `profile-menu-entries.ts` -- `requiresModerator: true` on the two entries
- [x] account settings, posts select, wizard page -- moderator guard
- [x] `SubscribedAccountCard.tsx` -- draw the toggle only when there is a handler for the current state
- [x] `EventDetailWrapper.tsx` -- co-author subscribe handler for moderators only
- [x] `feed-content.tsx` -- users get no "follow accounts" copy or CTA
- [x] `correction-dialog.tsx` -- moderator links to the API keys tab; user gets plain text
- [x] legal documents (4 files) -- following, API keys and these pages are moderator features
- [x] PRD and other planning documents -- dated amendment where the old rule is stated
- [x] unit and e2e tests that assume a `user` reaches a page or a button -- update

**Acceptance Criteria:**
- Given role `user`, when the profile menu opens, then it has no Account Settings or manual post selection entry.
- Given a moderator, when they follow or unfollow from Account Settings or a co-author row, then it works as before.

## Spec Change Log

- 2026-12-25 (implementation): the three pages are gated by one `features/auth/moderator-gate.tsx` around the page content; the whole onboarding wizard is marked `requiresModerator`.
- 2026-12-25 (implementation): two more texts that told a non-moderator about something they cannot have. The Jobs page no longer names "adding accounts". The AI correction dialog says "AI reading is not available for this post" instead of "your API key quota has been exhausted": a user with no key reaches that error when nobody who follows the account has a usable key.
- 2026-12-25 (review, two subagent reviewers, patches): the role hook keeps a moderator on the page when a later `me` refetch fails and redirects with `replace` (Back no longer bounces); `triggerAccountScrape`, `selectPostsForExtraction` and `registerFcmToken` need a moderator, since only the gated pages call them; the unused organizer follow handler is gated like the co-author one; the Feed shows its button only once the role is known; unfollowing on a co-author row without a follow action moves focus to the account; "AI reading is not available" no longer says to try later; three PRD amendments no longer contradict each other. Deferred (see `deferred-work.md`): quota email link, share-link matching, publisher-only key borrowing, clean-up when a moderator is demoted.
- 2026-12-26 (owner, after the pull request): the planned privacy controls of Stories 15.3 and 15.10 (history switch, clear history, personalization) move to a page of their own, `/settings/privacy`, open to every signed-in user. Recorded in the story, epics, PRD, UX and shared contracts; nothing is built here.

## Verification

**Commands:**
- `pnpm --filter backend test`, `pnpm --filter web test`, `pnpm --filter @festgrid/ui test` -- expected: pass
- `pnpm lint`, `pnpm build` -- expected: pass

## Suggested Review Order

**The rule, enforced by the API**

- Following needs a moderator; unfollowing stays open.
  [`resolvers.ts:830`](../../apps/backend/src/schema/resolvers.ts#L830)

- Adding a Gemini key needs a moderator, checked before the key is read.
  [`resolvers.ts:718`](../../apps/backend/src/schema/resolvers.ts#L718)

- Scrape, post selection and push registration serve only gated screens.
  [`resolvers.ts:899`](../../apps/backend/src/schema/resolvers.ts#L899)

**Pages and menu**

- One gate renders a page only for a moderator, so nothing loads first.
  [`moderator-gate.tsx:11`](../../apps/web/src/features/auth/moderator-gate.tsx#L11)

- A failed refetch keeps the role; the redirect replaces history.
  [`use-require-moderator.ts:29`](../../apps/web/src/features/auth/use-require-moderator.ts#L29)

- The whole onboarding wizard is marked moderator-only.
  [`wizard-registry.ts:11`](../../apps/web/src/features/wizard/wizard-registry.ts#L11)

- Menu entries are hidden by a flag, the divider by its own flag.
  [`profile-menu-entries.ts:34`](../../packages/ui/src/core/app-shell/profile-menu-entries.ts#L34)

**Follow controls and texts**

- The shared card draws a toggle only for an action the viewer may take.
  [`SubscribedAccountCard.tsx:44`](../../packages/ui/src/features/subscriptions/SubscribedAccountCard.tsx#L44)

- Co-author rows offer Follow to moderators only.
  [`EventDetailWrapper.tsx:1345`](../../apps/web/src/features/events/EventDetailWrapper.tsx#L1345)

- A user without a key is told what they can still do.
  [`correction-dialog.tsx:183`](../../apps/web/src/features/events/correction-dialog.tsx#L183)

- The empty Feed sends other users to Discovery.
  [`feed-content.tsx:80`](../../apps/web/src/app/%5Blocale%5D/feed/feed-content.tsx#L80)

**Legal documents and tests**

- Terms say which features are for moderators (English and Indonesian).
  [`terms.en.md:23`](../../apps/web/content/legal/terms.en.md#L23)

- Privacy Policy marks the moderator-only data.
  [`privacy.en.md:11`](../../apps/web/content/legal/privacy.en.md#L11)

- Direct API calls by a plain user are refused.
  [`moderator-only-follow-and-keys.test.ts:1`](../../apps/backend/src/schema/moderator-only-follow-and-keys.test.ts#L1)

- Real browser: redirect for a user, access for a moderator.
  [`moderator-only-pages.spec.ts:12`](../../apps/web/e2e/moderator-only-pages.spec.ts#L12)
