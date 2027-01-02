# Story 17.2: Reset analytics on sign-out

## Story Details

- Epic: 17 (Public Launch Readiness)
- Story ID: 17.2
- Story key: `17-2-reset-analytics-on-sign-out`
- Status: done
- Process tier: Small
- Scope: **web and one Privacy sentence.** One new helper in `packages/analytics`, one call from the `SIGNED_OUT` branch of `AuthSessionProvider`, tests, and the one Privacy Policy sentence about the link that remains after sign-out (English and Indonesian). No API, database, `packages/domain`, GraphQL or locale-key change.
- Depends on: none. Stories 17.1 and 17.1a are merged and deployed (build on `master` as it is). Story 17.3 (API only) runs beside it.
- Decisions file: `_bmad-output/specs/ritual-session-orchestrator/decisions/p-17.2.md`, sections "For every story in this batch" and "Story 17.2" (tracked source; the batch's disposable extract is not cited). The owner approved the readiness decisions D1 to D9 of Epic 17 (2026-12-27).
- Working branch: `claude/p-17.2` (no preview branch: nothing the web renders changes, `CLAUDE.md` section 7). No `--merge`: the root session may merge the code pull request once CI is green and the review is clean (owner, 2026-12-27).
- Backlog board: no row is promoted by this story. `CC-261227-6ji` already lists `17-2-reset-analytics-on-sign-out` in `stories`. `BUG-261225-kcu` (4 findings) overlaps its first finding ("PostHog not reset on sign-out"); it is **not** attached here (a wrong attachment marks the wrong item as under way). See the dev task for the note to leave on that row.
- Launch pressure: public launch go or no-go is 2026-12-30. Keep to the acceptance criteria; register anything further on the backlog (owner, 2026-12-29).

## Story

As a user of a shared device,
I want signing out to end the link to my account,
so that later activity is not counted as mine.

## Acceptance Criteria

Source: `epics.md` "Story 17.2" (two criteria, spelled out and numbered here), PRD 3.24 (FR169), `epic-17-readiness.md` (G3-1, G3-4), the decisions file.

1. **The helper.** `@festgrid/analytics` exports `resetPostHogIdentity()` (file `packages/analytics/src/reset-identity.ts`, re-exported from `index.ts`, next to `capturePostHogEvent`). It calls `posthog.reset(true)` (new anonymous distinct id, new session id, **and a new device id**), does nothing on the server (`typeof window === 'undefined'`), and **never throws**: an error from the SDK (including a client that was never initialised because the environment variables are missing) is caught and logged with `console.warn`, like the existing `identify` and `capture` calls of the provider. Tested in the package (see Testing Requirements).
2. **Every sign-out path.** On a `SIGNED_OUT` auth event, `AuthSessionProvider` calls the helper exactly once. The three paths all end at that event and are each covered by a test: (a) the explicit `signOut()` of the navbar menu (the consent screen's "Sign out" button calls the same `auth.signOut()`); (b) the automatic sign-out when the API answers `UNAUTHENTICATED` (`graphql-client.ts`); (c) a sign-out in another tab (the event arrives with no call in this tab).
3. **Only on sign-out.** The helper is **not** called for `SIGNED_IN`, `TOKEN_REFRESHED`, `USER_UPDATED`, or an `INITIAL_SESSION` with no session (a signed-out visitor loading a page must keep one anonymous identity; resetting there would give every page load a new visitor). Tested.
4. **Order and failure.** The reset is called in the `SIGNED_OUT` branch next to the existing `localStorage.removeItem('festgrid_has_session')` and `discardCache` steps. If the helper throws (it must not) or the analytics client is missing, the rest of the sign-out (cache discard, `dropEpoch`, loading flag) still runs. Tested with a helper that throws.
5. **Privacy Policy sentence, English and Indonesian.** The sentence that says the link remains after sign-out (English: "It can stay linked on that browser after you sign out, until you clear the browser's storage."; Indonesian: "Kaitan itu dapat tetap ada di peramban tersebut setelah Anda keluar, sampai Anda menghapus penyimpanan peramban.") is replaced by a sentence that says what is now built: when you sign out, this browser gets a new anonymous identifier and a new session, so later activity is not linked to your account; what was recorded while you were signed in stays linked to it. Suggested text (the dev may polish the wording, not the meaning):
   - EN: "When you sign out, this browser gets a new anonymous identifier and a new session, so what you do afterwards is not linked to your account. What was recorded while you were signed in stays linked to it."
   - ID: "Saat Anda keluar, peramban ini mendapat pengenal anonim baru dan sesi baru, sehingga tindakan Anda setelahnya tidak dikaitkan dengan akun Anda. Data yang terekam saat Anda masuk tetap terkait dengan akun tersebut."
   Only that sentence changes, in `privacy.en.md` and `privacy.id.md` (owner, 2026-12-27). No other sentence, no Terms file, no other section.
6. **Nothing else in the documents or the legal version.** `CURRENT_LEGAL_VERSION` is **not** raised (a correction that unlinks more data than before is not a material change that users must accept again; `CLAUDE.md` section 8). Terms and Privacy `lastUpdated` stays 2026-12-29 if the dev finishes on that date; if the dev finishes on a later date, set `lastUpdated` in the two Privacy files to the date of the change (the Terms files are not edited, so their date stays).
7. **Project rules and PRD say it is built.** `security.md` ("Every sign-out empties the browser's query cache") loses "Open finding: `posthog.reset()` is not called on sign-out" and says that the same `SIGNED_OUT` branch calls `resetPostHogIdentity()`; PRD 3.24 marks FR169 as built (Story 17.2).
8. **No new analytics event, no new locale key, no new storage key, no new user-visible UI.** The sign-out itself is not captured as an event.

## Tasks / Subtasks

- [x] **Task 1: the helper in `packages/analytics`** (AC 1, 8)
  - [x] Add `packages/analytics/src/reset-identity.ts` with `resetPostHogIdentity()`: window guard, `posthog.reset(true)`, `try`/`catch` with `console.warn('PostHog reset failed:', e)`. Import `posthog` from `'posthog-js'` as `capture-event.ts` does.
  - [x] Export it from `packages/analytics/src/index.ts` (`export * from './reset-identity';`).
  - [x] Add `packages/analytics/src/reset-identity.test.ts` (see Testing Requirements).
- [x] **Task 2: call it on sign-out** (AC 2, 3, 4)
  - [x] In `apps/web/src/components/providers/auth-session-provider.tsx`, import `resetPostHogIdentity` from `@festgrid/analytics` (the file already imports `usePostHog` from it) and call it once in the `event === 'SIGNED_OUT'` branch, before `discardCache`. Do not touch the `SIGNED_IN` identify code, `forgetOtherAccount`, the timezone or consent code.
  - [x] Extend `apps/web/src/components/providers/auth-session-provider.signout.test.tsx` (see Testing Requirements).
- [x] **Task 3: the Privacy sentence** (AC 5, 6)
  - [x] Replace the one sentence in the "Usage analytics" bullet of `apps/web/content/legal/privacy.en.md` (line 20) and `privacy.id.md` (line 20). Check `legal-documents.test.ts` still passes. Update `lastUpdated` only if the date of the change is later than 2026-12-29.
- [x] **Task 4: rules, PRD, backlog notes** (AC 7)
  - [x] `_bmad-output/project-rules/security.md`, bullet "Every sign-out empties the browser's query cache": replace the "Open finding" sentence (see AC 7).
  - [x] PRD `prd.md` 3.24: the header marker and the FR169 line say built (Story 17.2). Grep for `FR169` and read only that section.
  - [x] `_bmad-output/implementation-artifacts/deferred-work.md`: under the entry "Deferred from: quick-dev review of user-menu-legal-pages (2026-12-25)", the first item (PostHog never reset) is fixed: add "fixed by Story 17.2 (2026-12-xx)" to it. On the board, add the same sentence to the `note` of `BUG-261225-kcu` in `backlog.yaml` (first of its 4 findings fixed; the row stays open for the other 3), then run `uv run --python 3.11 --with pyyaml scripts/backlog-check.py`.
- [x] **Task 5: deferred lines** (AC: none, owner rule of 2026-12-29)
  - [x] Add the lines of "Deferred items" below to `deferred-work.md` under "Deferred from: Story 17.2".
- [x] **Task 6: checks** (all ACs)
  - [x] `pnpm --filter @festgrid/analytics test`; `pnpm --filter web test -- auth-session-provider` (and the legal and consent test files); `tsc --noEmit` and `lint` for `packages/analytics` and `apps/web` (record the web `tsc` baseline before you start: test files and e2e specs can show errors you did not touch).
  - [x] Write `Legal docs:` in the Completion Notes: the Privacy sentence changed, the legal version not raised, Terms unchanged.

## Dev Notes

### Planned-changes block and read-before-edit list

- The Epic 11 and 12 block of `project-context.md` does not touch this story (no extraction, schedule, list query, card, registration, outbound link or geocoding file).
- Read before editing (all are UPDATE files; each was read in full for this story): `packages/analytics/src/index.ts`, `capture-event.ts` (+ test), `posthog-provider.tsx`, `posthog-init-options.ts`, `apps/web/src/components/providers/auth-session-provider.tsx`, `auth-session-provider.signout.test.tsx`, `apps/web/src/lib/graphql-client.ts`, `apps/web/content/legal/privacy.{en,id}.md`.

### Current code state, what this story changes, what must be preserved

- **`packages/analytics`** (`main: src/index.ts`, `posthog-js` 1.407.3 resolved): exports `PostHogProvider`, `usePostHog` (from `posthog-js/react`), `capturePostHogEvent` (window guard, then `posthog.capture`), `buildPostHogInitOptions` (`person_profiles: 'identified_only'`, `capture_pageview: false`, `session_recording: { blockClass: 'ph-no-capture' }`) and `useFeatureFlagVariant`. **Changes:** adds `reset-identity.ts` and its export. **Preserve:** every existing export and test.
- **`AuthSessionProvider`:** `onAuthStateChange` (inside the one `useEffect`) identifies the user with `posthog.identify(currentSession.user.id)` on `SIGNED_IN` only. Its `else` branch (no session) sets the empty `Authorization` header and, `if (event === 'SIGNED_OUT')`, removes `festgrid_has_session`, clears `lastUserId`, runs `discardCache(queryClient)` and bumps `dropEpoch`. The comment above it says this branch is "the one place all three ways out end". **Changes:** one line in that branch. **Preserve:** the `discardCache` / `resetQueries` split (`security.md`: never `queryClient.clear()`), `forgetOtherAccount`, the consent-gate reset inside `discardCache`, the timezone wait, the `SIGNED_IN` identify and `user_signed_up` / `user_logged_in` captures.
- **Why the three paths need no extra code:** the navbar's `signOut()` and the consent screen's "Sign out" call `getSupabaseBrowserClient().auth.signOut()`; `graphql-client.ts` calls the same on `UNAUTHENTICATED`; another tab's sign-out reaches this tab through Supabase's storage event. Supabase emits `SIGNED_OUT` for each, and the provider's listener is the single place that reacts (`security.md`, "Every sign-out empties the browser's query cache"). Do not add a reset to `graphql-client.ts`, `AppShellWrapper.tsx` or `consent-screen.tsx`: a second call site would reset twice and would miss the other-tab path.
- **Privacy text today:** "Once you sign in, this data is linked to your account identifier. It can stay linked on that browser after you sign out, until you clear the browser's storage." Story 17.1a (done) wrote the rest of the bullet; do not touch the other sentences of the bullet.

### Architecture & UX Gate Findings

The Epic 17 readiness sweep (`epic-17-readiness.md`, `swept: true`, 2026-12-27) covers Gates 1 and 3 for this story; its G3-4 says "the analytics reset helper belongs in `@festgrid/analytics` (17.2)" and finds no other gap. Guard check (does this story hold anything the sweep did not anticipate?): no new service, entity or infra; the helper is one function over the existing `posthog-js` dependency. The sweep stands.

- **Gate 1 (architecture):** no gap. Frontend and package code only: no API, no resolver, no queue, no Lambda, no schema (the three-queue and AI-gateway rules are not in play). AD-5 rule 1 ("features must not call the PostHog SDK directly; use a shared helper in `@festgrid/analytics`") is why the call is a helper and not `posthog.reset()` inside the provider.
- **Gate 2 (UI):** no gap. There is no component, hook, dialog or visible change; the story adds no UI to split out or reuse. The subagent run was not needed for a change with no UI.
- **Gate 3 (cross-cutting):** no gap. The analytics provider, the provider wiring and the legal files exist. The four legal files had four editors (G3-1); 17.1a is done and this story edits one sentence of the two Privacy files.

### Design decisions of this story (the gate checks them; not owner answers)

1. **`reset(true)`, not `reset()`.** `posthog.reset()` already gives a new distinct id and a new session id; the optional argument also gives a new **device id**. The story's purpose is a shared device ("later activity is not counted as mine"), and a kept device id is the one thing that would still tie the next visitor's events to the same browser. The cost is that an anonymous visitor who signs out is counted as a new visitor, which is exactly what the Privacy sentence says. If the owner prefers the default, the change is one argument and the sentence "new anonymous identifier and a new session" stays true.
2. **A guard for "was identified" is not added.** Supabase can emit `SIGNED_OUT` for a browser that had no session (a `signOut()` with nothing to sign out of). The reset then gives a signed-out visitor a new anonymous id: harmless, and the condition would need PostHog's private `_isIdentified()` or a second flag to keep in step with `identify`. Not worth it for the launch.
3. **No `user_signed_out` event.** Not in the acceptance criteria, and it would be one more thing the Privacy text must describe (`CLAUDE.md` section 8).
4. **Session replay and flags after the reset.** The new session id starts a new replay; feature flags are evaluated for the new anonymous id, which is right for a signed-out visitor (the Discovery personalization flag is read for signed-in viewers only).

### Data Type Compatibility & Migration Requirements

No changes required. No database column, GraphQL type, API contract or shared TypeScript type is touched; the helper takes no argument and returns `void`. No Drizzle migration (AD-3 does not apply).

### State management and async loaders

No new state: no Server State, URL State or Client Global State is added (React Query, nuqs and zustand are untouched; the consent-gate store is only reset by the existing `discardCache`). The reset is synchronous and invisible: no loader of either kind (neither Blocking nor Non-Blocking).

### Analytics (AD-5) and locale keys (AD-6)

- Events added to the taxonomy: **none**. The helper is not an event; the `SIGNED_OUT` branch captures nothing. Existing events (`user_signed_up`, `user_logged_in`) are unchanged.
- Locale keys: **none** (`en` and `id` of `next-intl` are untouched). The only text change is in the two legal markdown files, which are not locale keys.

### Package boundaries

- The helper lives in `packages/analytics` (it wraps the browser `posthog-js` singleton, so it is **not** pure logic and does not belong in `packages/domain`; it is not UI, so not in `packages/ui`). `posthog-js` is already a dependency of the package: nothing is added.
- No React Query, nuqs or zustand code in the package; no `zod`, `ajv` or `firebase` import. `apps/web` already depends on `@festgrid/analytics` (`workspace:*`).
- No cloud or external service is set up: `SETUP_WALKTHROUGH.md` is not touched. No Drizzle migration. Event-collection rules (AD-1/AD-2): nothing here returns events. No infrastructure change, so `docs/infrastructure/architecture-diagram.md` and `high-level-overview.md` stay as they are.

### Security notes (`security.md`)

- The reset removes the browser-side link to the account (the stored distinct id, the session id and the device id). It does not delete what PostHog already recorded for the account; the Privacy sentence says so ("stays linked").
- PostHog identify, session replay and autocapture running for a signed-in user before the Terms are accepted **stay as built: not part of this story** (owner, 2026-12-28). Do not add a consent condition to `identify` here. The related backlog row is `FIND-261227-9k2` (signed-out analytics without consent).
- Known edge, left as it is: a different account that signs in through another tab without a `SIGNED_OUT` here (`forgetOtherAccount`) is identified with `posthog.identify(newId)` on `SIGNED_IN` while the old identity is still stored. This is not one of the three paths of the acceptance criteria; it is registered below.

### Previous story intelligence

- **Story 17.1a (done, 2026-12-29):** it already edited `auth-session-provider.tsx` (consent-gate reset inside `discardCache`, `captureTimezone` waiting for the gate) and wrote the legal text of the launch. Its Project Structure Notes say 17.2 edits only the one analytics-after-sign-out sentence of Privacy: merge, never overwrite (`git fetch origin master` and `git log --oneline -5 origin/master` before touching the Privacy files; if `master` moved, re-read line 20 first). Its `lastUpdated` of 2026-12-29 is already on all four legal files. The review rounds of 17.1a show that tests in `auth-session-provider.test.tsx` and `.signout.test.tsx` use the real `graphql-client`, MSW and a mocked Supabase client: reuse that setup, do not build a second one.
- **Story 17.1 (done):** `CURRENT_LEGAL_VERSION` lives in `packages/domain/src/consent/legal-version.ts`; this story does not raise it.
- **Deferred item behind this story:** `deferred-work.md`, "Deferred from: quick-dev review of user-menu-legal-pages (2026-12-25)", first item.

### Git intelligence

Latest commits on `master`: `ac49f54` (merge of PR 549, Story 17.1a), `613dcf1` (PR 548, Story 16.6 status), `0afa18c` (this batch's decisions, on the working branch). The provider's recent history is Stories 17.1a and 15.7 (cache discard, pinned list, consent gate). Commit style: `feat(analytics): Story 17.2, reset analytics on sign-out`; fixes `fix(17.2): ...`; pipeline commits `pipeline(p-17.2): ...`.

### Latest technical information

`posthog-js` is 1.407.3 in the lockfile. `reset(reset_device_id?: boolean): void` clears the session id, super properties, the user identification (new random distinct id) and cached data; with `true` it also generates a new device id. Its own documentation says to call it only on logout (calling it at the wrong time splits sessions): this is why AC 3 pins that nothing else calls it. Dev: confirm with a test against the **real** `posthog-js` module (not initialised) that `reset(true)` does not throw, because the "environment variables missing" case leaves the client uninitialised (`posthog-provider.tsx` only calls `init` when the variables are valid); if it throws, the helper's `try`/`catch` is what keeps the sign-out working, and the test names that.

### Project Structure Notes

- New: `packages/analytics/src/reset-identity.ts`, `packages/analytics/src/reset-identity.test.ts`.
- Modified: `packages/analytics/src/index.ts`; `apps/web/src/components/providers/auth-session-provider.tsx` and `auth-session-provider.signout.test.tsx`; `apps/web/content/legal/privacy.en.md` and `privacy.id.md` (one sentence each); `_bmad-output/project-rules/security.md`; PRD `prd.md` (3.24); `_bmad-output/implementation-artifacts/deferred-work.md`; `backlog.yaml` (note of `BUG-261225-kcu` only); `sprint-status.yaml` (status moves).
- Not edited, on purpose: `apps/backend`, `packages/database`, `packages/domain` (including `CURRENT_LEGAL_VERSION`), `graphql-client.ts`, `AppShellWrapper.tsx`, `consent-screen.tsx`, `posthog-provider.tsx`, `locales/{en,id}.json`, the Terms files, `design-artifacts/`, the architecture diagram.
- No variance between the epic and this story beyond the numbering and the design decisions above.

### References

- [Source: `_bmad-output/planning-artifacts/epics.md`, "Epic 17" and "Story 17.2"]
- [Source: `_bmad-output/planning-artifacts/epic-readiness/epic-17-readiness.md`, Gate 3 (G3-1, G3-4), "Dependencies and parallel work", "Owner decisions"]
- [Source: PRD `prd.md` 3.24 (FR169)]
- [Source: `_bmad-output/planning-artifacts/festgrid-architecture-spine.md`, AD-5 (analytics helper in `@festgrid/analytics`)]
- [Source: `_bmad-output/project-rules/security.md` ("Every sign-out empties the browser's query cache", "Force Logout on Auth Failure"), `frontend-ui.md` (state management, sign-in prompt), `testing.md`; `_bmad-output/project-context.md`]
- [Source: `_bmad-output/implementation-artifacts/17-1a-show-the-consent-screen-and-opt-in-on-the-web.md`, "Project Structure Notes", "Previous story intelligence"]
- [Source: `_bmad-output/implementation-artifacts/deferred-work.md`, "Deferred from: quick-dev review of user-menu-legal-pages (2026-12-25)"]
- [Source: `_bmad-output/specs/ritual-session-orchestrator/decisions/p-17.2.md`, "For every story in this batch", "Story 17.2"]
- [Source: `CLAUDE.md` sections 5 to 8]

## Global Rules References

- [x] `_bmad-output/project-context.md` and the area files `frontend-ui.md` (state management, i18n, sign-in prompt; `apps/web` and `packages/analytics`), `security.md` (the web touches auth and user data), `testing.md` (time in tests, definition of done)
- [x] `_bmad-output/planning-artifacts/story-content-structure.md` (section order, status vocabulary)
- [x] Architecture spine `festgrid-architecture-spine.md`: AD-5 (analytics helper in `@festgrid/analytics`, no new event); AD-6 (no new locale key); AD-7 (no user id sent or logged by the helper)
- [x] Infrastructure docs `docs/infrastructure/index.md` (read: no backend, queue, database or hosting change, so no shard changes)

## Implementation Plan (Rule-Compliant)

### File Change Plan

| File | Change |
| --- | --- |
| `packages/analytics/src/reset-identity.ts` (new) | `resetPostHogIdentity()`: window guard, `posthog.reset(true)`, `try`/`catch` + `console.warn` |
| `packages/analytics/src/reset-identity.test.ts` (new) | Window defined, window undefined, SDK throws, real uninitialised `posthog-js` |
| `packages/analytics/src/index.ts` | `export * from './reset-identity';` |
| `apps/web/src/components/providers/auth-session-provider.tsx` | Call the helper once in the `SIGNED_OUT` branch |
| `apps/web/src/components/providers/auth-session-provider.signout.test.tsx` | Cases for the three paths, the negative events, and a throwing helper |
| `apps/web/content/legal/privacy.en.md`, `privacy.id.md` | One sentence each (line 20) |
| `_bmad-output/project-rules/security.md` | Replace the "Open finding" sentence |
| PRD `prd.md` 3.24 | FR169 built |
| `deferred-work.md`, `backlog.yaml` | Fixed note on the first finding of the user-menu entry and `BUG-261225-kcu`; deferred lines of this story |

### Rule Mapping

| Decision | Rule |
| --- | --- |
| Helper in `@festgrid/analytics`, no direct SDK call in the provider | AD-5 rule 1; `project-context.md` (shared code in workspace packages) |
| One call site, the `SIGNED_OUT` branch | `security.md` "Every sign-out empties the browser's query cache" (the one place all three ways end) |
| Helper not in `packages/domain` | `project-context.md` Code Organization (browser SDK singleton is not pure logic) |
| No event, no key, no state | AD-5 rule 3, AD-6, `frontend-ui.md` state management |
| One Privacy sentence, no legal version raise | `CLAUDE.md` section 8; decisions file (owner, 2026-12-27) |
| Tests: integration through the real provider, unit for the helper | `testing.md` (testing trophy; row-count ratchet and clock rules do not apply) |

### Verification Plan

- `pnpm --filter @festgrid/analytics test` and `tsc --noEmit`: the helper's four cases pass.
- `pnpm --filter web test -- auth-session-provider` (both files), `legal-documents`, and the consent tests: pass; web `tsc --noEmit` and `lint` show no new error against the baseline taken first.
- A search for other callers: `grep -rn "posthog.reset\|resetPostHogIdentity" apps packages` shows exactly one call site outside the package (the provider).
- Reading the two Privacy files back: one changed sentence each, the rest of line 20 unchanged; no other file under `content/legal/` changed (`git diff --stat`).
- `uv run --python 3.11 --with pyyaml scripts/backlog-check.py` exits clean after the note on `BUG-261225-kcu`; `python3 scripts/sprint-status-comment-check.py` is clean.
- Not run (stated plainly in the Completion Notes): a real PostHog project; the check that a sign-out gives a new distinct id on production is an owner step before the announcement (see Deliverables).

## Pre-Coding Approval Gate

Only the owner answers this gate (it is not delegated: decisions file, "For every story in this batch").

- [ ] Scope confirmation: the helper, the one call, the tests and the one Privacy sentence; nothing about identify, replay or autocapture before the Terms are accepted (owner, 2026-12-28).
- [ ] Architecture and boundary confirmation: helper in `packages/analytics`; the only call site is the `SIGNED_OUT` branch; no domain, backend or database change.
- [ ] Design decision confirmation: `reset(true)` (new device id too), no "was identified" guard, no sign-out event.
- [ ] Testing plan confirmation: see Testing Requirements.
- [ ] Gate findings: none open; no prerequisite story was added to `sprint-status.yaml` or `epics.md`.
- [ ] Human approval state: **PENDING** (owner approval required before implementation starts).

## Testing Requirements

Style: the testing trophy (`testing.md`). The helper is unit tested in its package with Vitest (existing `capture-event.test.ts` shows the mock and the `vi.stubGlobal('window', ...)` pattern); the call site is tested through the real `AuthSessionProvider`, as the existing sign-out tests are (real `graphql-client`, MSW, mocked Supabase client). No E2E spec: nothing visible changes, and CI has no PostHog project. No clock is read (the "time in tests" rule does not apply); no backend row is written (the row-count ratchet does not apply).

**`packages/analytics/src/reset-identity.test.ts`**

1. window defined: `posthog.reset` is called once, with `true`.
2. window undefined (`vi.stubGlobal('window', undefined)`): not called.
3. `posthog.reset` throws: the helper does not throw and `console.warn` is called (spy; restore it).
4. against the real `posthog-js` module, not initialised: the helper does not throw (second `describe` with no mock of `posthog-js`, or a separate file, because the other cases mock the module).

**`apps/web/.../auth-session-provider.signout.test.tsx`** (mock `@festgrid/analytics` partly: `vi.mock('@festgrid/analytics', async (importOriginal) => ({ ...(await importOriginal<typeof import('@festgrid/analytics')>()), resetPostHogIdentity: mockReset }))`, with `mockReset` from `vi.hoisted`)

5. SIGNED_OUT from another tab (`authCallback('SIGNED_OUT', null)`): `mockReset` called once.
6. The explicit `signOut()` of the context: called once.
7. The automatic sign-out on `UNAUTHENTICATED`: called once (wait for `mockSignOut`, then for the reset).
8. Not called after mount with a session, for `SIGNED_IN`, `TOKEN_REFRESHED`, and `INITIAL_SESSION` with a `null` session (a signed-out visitor).
9. `mockReset` throws: the cache is still emptied (`client.getQueryData(['guarded-user-list'])` is `undefined`) and `festgrid_has_session` is removed. (Defensive: the real helper cannot throw, but the AC pins that nothing after it is skipped; if you decide the call must sit **after** `discardCache` instead, say so in the Completion Notes and test that order instead.)
10. A second `SIGNED_OUT` after a sign-in again calls it a second time (one call per sign-out, not one per page).

Unhappy path (Definition of Done b): cases 3, 4 and 9. Existing tests of both files stay green; the existing `afterEach` `vi.clearAllMocks()` resets the new mock.

## Deliverables Checklist

- [ ] `resetPostHogIdentity()` exported from `@festgrid/analytics` and tested
- [ ] One call in the `SIGNED_OUT` branch of `AuthSessionProvider`; three paths, the negative cases and the throwing case tested
- [ ] Privacy sentence replaced in English and Indonesian; nothing else in `content/legal/` changed; `CURRENT_LEGAL_VERSION` not raised
- [ ] `security.md` and PRD 3.24 say it is built; `deferred-work.md` and `BUG-261225-kcu` carry the "first finding fixed" note; `backlog-check.py` clean
- [ ] Completion Notes: `Legal docs:` line (changed: Privacy sentence; version not raised), the web `tsc` baseline, what was not run
- [ ] **Owner check before the announcement (not a dev task):** on production, sign in, sign out, and confirm in PostHog that the next events carry a new anonymous distinct id (a one-minute check in the activity view), as part of the 2026-12-30 check with a new account.

## Out of Scope

### Deferred items (the dev adds these lines to `deferred-work.md` under "Deferred from: Story 17.2")

- A different account signing in through another tab without a `SIGNED_OUT` in this tab (`forgetOtherAccount`) is identified with `posthog.identify(newId)` while the old identity is still stored; it needs a reset or an alias decision before `identify`. Not one of the three sign-out paths; register as a finding (`impact: compliance, effort: s`, touches `web:auth`, `pkg:analytics`).
- A "was identified" guard so that a `SIGNED_OUT` for a browser with no session does not rotate an anonymous visitor's id (needs a flag kept in step with `identify`; harmless today).
- Analytics before the Terms are accepted (identify, session replay and autocapture for a signed-in user, and for signed-out visitors): as built, owner decision 2026-12-28; row `FIND-261227-9k2`.
- Deleting what PostHog already recorded for an account on account deletion: not part of this story.

Also not in this story: a `user_signed_out` event, any UI, the other three findings of `BUG-261225-kcu`, the Terms files, server-side enforcement of the terms (`FIND-261227-s2r`).

## Definition of Done

- [ ] Every acceptance criterion satisfied (1 to 8)
- [ ] Required tests pass: the new helper tests, the new provider cases, the existing tests of both files, `legal-documents.test.ts`
- [ ] Lint and type checks pass for `packages/analytics` and `apps/web` with no new error against the baseline
- [ ] `Legal docs:` recorded in the Completion Notes
- [ ] Story file, `sprint-status.yaml` row and File List updated; status moves to `review` in the code pull request

## Completion Status

Implemented 2026-12-29; status `review`. Pre-Coding Approval Gate approved by the owner on 2026-12-29 (decisions file, "Gate approval 2026-12-29"; the gate checkboxes above were not edited because that section is outside the dev's permitted edits). The story file and its `sprint-status.yaml` row reached `master` in the status pull request before any code (`CLAUDE.md` section 6); the code travels in the code pull request.

## Dev Agent Record

### Agent Model Used

Story created by Claude Sonnet 5.5 (`claude-sonnet-5-5`).

### Debug Log References

### Completion Notes List

- Helper `resetPostHogIdentity()` in `packages/analytics/src/reset-identity.ts` (window guard, `posthog.reset(true)`, `try`/`catch` with `console.warn('PostHog reset failed:', e)`), exported from `index.ts`. Tests: `reset-identity.test.ts` (window defined, window undefined, SDK throws) and `reset-identity.uninitialised.test.ts` (real, uninitialised `posthog-js`: does not throw). The real-module case sits in its own file because the other file mocks `posthog-js`.
- `AuthSessionProvider`: one call in the `SIGNED_OUT` branch, placed **before** `discardCache`, wrapped in a local `try`/`catch` + `console.warn`. Deviation from the Task 2 text (which names only the call): the wrapper is what makes AC 4 hold if the helper ever throws (the test's throwing mock otherwise skipped `discardCache`). The three sign-out paths, the negative events (`SIGNED_IN`, `TOKEN_REFRESHED`, `USER_UPDATED`, `INITIAL_SESSION` with no session, a signed-out page load), the throwing helper and a second sign-out are covered by 7 new cases in `auth-session-provider.signout.test.tsx`.
- Privacy: only the one sentence changed in `privacy.en.md` and `privacy.id.md`, with the suggested text of AC 5 unchanged. `lastUpdated` stays 2026-12-29 (date of change). `security.md` and PRD 3.24 (FR169) say it is built; `deferred-work.md` (first item of the user-menu entry marked fixed, new "Deferred from: Story 17.2" section) and the `BUG-261225-kcu` note updated.
- Legal docs: Privacy sentence changed (EN and ID); `CURRENT_LEGAL_VERSION` not raised; Terms unchanged.
- Verification Plan run: `@festgrid/analytics` vitest 7 files / 21 tests pass; `apps/web` `src/components/providers` 3 files / 42 tests pass; `run-check --kind lint` and `--kind build` (unfiltered) pass; web `tsc --noEmit` has 50 errors before and after (baseline, none in files I changed beyond the same test-file `Session` casts already in the signout test); `packages/analytics` `tsc --noEmit` clean; `grep` shows the one call site outside the package (the provider); `sprint-status-comment-check.py` clean.
- Not clean, not caused by this story: `run-check --kind test` (full, unfiltered) reports 44 failures, all `[infrastructure] FestgridBackendStack` / invariant-sweep cases (twice, same 44). The story changes no infrastructure file; the cases I ran alone (`POST_SCRAPER_PROVIDER_ORDER`) pass on my tree and on a clean tree. A clean-tree full run did not finish in time, so the baseline of the other 40 is unconfirmed. `backlog-check.py` exits 22 with 13 `check 14` failures and one `check 5` that are identical with and without my changes (no new row is needed for them here). `legal-documents` test is inside the passing web run.
- Not run: a real PostHog project; the check that a sign-out gives a new distinct id on production is the owner step before the announcement.
- The first deferred line says to register the other-tab account switch as a finding; per Task 5 it is recorded in `deferred-work.md` only (no backlog row added, launch-day scope).

### File List

- packages/analytics/src/reset-identity.ts (new)
- packages/analytics/src/reset-identity.test.ts (new)
- packages/analytics/src/reset-identity.uninitialised.test.ts (new)
- packages/analytics/src/index.ts
- apps/web/src/components/providers/auth-session-provider.tsx
- apps/web/src/components/providers/auth-session-provider.signout.test.tsx
- apps/web/content/legal/privacy.en.md
- apps/web/content/legal/privacy.id.md
- _bmad-output/project-rules/security.md
- _bmad-output/planning-artifacts/prds/festgrid-prd-2026-07-10-2047/prd.md
- _bmad-output/implementation-artifacts/deferred-work.md
- _bmad-output/implementation-artifacts/backlog.yaml
- _bmad-output/implementation-artifacts/17-2-reset-analytics-on-sign-out.md
- _bmad-output/implementation-artifacts/sprint-status.yaml

### Change Log

- 2026-12-29: Story created (`bmad-create-story`), status `ready-for-dev`.
- 2026-12-29: Implemented (`bmad-dev-story`): helper, one call in the `SIGNED_OUT` branch, tests, Privacy sentence (EN and ID), rules, PRD and deferred-work notes. Status `review`.

### Review Findings

Code review 2026-12-29 (Blind Hunter, Edge Case Hunter, Acceptance Auditor; 0 decision-needed, 1 patch, 3 defer, 11 dismissed).

- [x] [Review][Patch] The account-switch finding (and the "Deferred from: Story 17.2" section) has no row on `backlog.yaml`; Deferred item 1 and the owner rule of 2026-12-29 say to register it (`impact: compliance, effort: s`, touches `web:auth`, `pkg:analytics`) [_bmad-output/implementation-artifacts/backlog.yaml]
- [x] [Review][Defer] A different account signing in through another tab (no `SIGNED_OUT` here) is identified while the old PostHog identity is stored [apps/web/src/components/providers/auth-session-provider.tsx:136] — deferred, already Deferred item 1 of this story
- [x] [Review][Defer] A session that expired while the browser was closed arrives as `INITIAL_SESSION` with no session, so the PostHog identity stays linked; the Privacy sentence is scoped to "when you sign out" and does not cover it [apps/web/src/components/providers/auth-session-provider.tsx:167] — deferred, out of the three sign-out paths of AC 2
- [x] [Review][Defer] A `SIGNED_OUT` with no identified user, or in each of N open tabs, rotates the anonymous id again [apps/web/src/components/providers/auth-session-provider.tsx:171] — deferred, already Deferred item 2 of this story
