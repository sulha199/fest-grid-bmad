# Story 17.1a: Show the consent screen and opt-in on the web

## Story Details

- Epic: 17 (Public Launch Readiness)
- Story ID: 17.1a
- Story key: `17-1a-show-the-consent-screen-and-opt-in-on-the-web`
- Status: review
- Process tier: Full
- Scope: **web and legal text.** The consent screen, the optional 18+ opt-in, the Settings confirmation, the flag rule (`!== "control"`), the sign-in links, and Terms and Privacy (English and Indonesian). No API, database or `packages/domain` change: the API is Story 17.1 (done, deployed; migrations 0117 and 0118 ran).
- Depends on: 17.1 deployed (yes); the web parts of 15.7 to 15.10 merged (yes: web batch `s-C17-web` merged on 2026-12-28, so decision D9 of the Epic 17 readiness report, "build 17.1a without the Settings confirmation and the flag rule", **does not apply**: this story builds all of it).
- Blocks: the public announcement (go or no-go 2026-12-30): without this story there is no acceptance record.
- Decisions file: `_bmad-output/specs/ritual-session-orchestrator/decisions/p-17.1a.md`, sections "For every story in this batch" and "Story 17.1a" (tracked source; the batch's disposable extract is not cited). The owner approved the readiness decisions D1 to D9 of Epic 17 (2026-12-27).
- Working branch: `claude/p-17.1a-preview` (the web renders a new screen, so the owner looks at the Vercel preview before the code pull request is merged; `CLAUDE.md` section 7). Group commits into one push per round: each push to a `-preview` branch costs one deployment. No `--merge`.
- Run beside it: Story 17.2 (edits only the one analytics-after-sign-out sentence of Privacy: leave that sentence as it is) and Story 17.3 (API only).

## Story

As a user,
I want to accept the terms and choose personalization on a clear screen,
so that I know what I agree to.

## Acceptance Criteria

Source: `epics.md` "Story 17.1a" (twelve criteria, spelled out and numbered here, plus the Gate 2 points), AD-76 (rules 1 to 4), AD-68, AD-69 rules 1 and 2 (amended 2026-12-27), PRD 3.21 and 3.24 (FR167, FR168), `epic-17-readiness.md` (G1-8, G1-9, G3-1, G3-2, G3-3, decisions D3, D8), the decisions file, the owner's legal draft (private, gitignored).

### The screen and the gate

1. **The blocking screen.** For a signed-in account whose `myConsentStatus.termsAccepted` is `false`, a screen blocks the app until it is answered. It is a Radix `Dialog` (`modal`, no close button, Escape and an outside click do nothing; focus moves to the heading and is trapped; `aria-labelledby` and `aria-describedby` set). It holds: a **required** checkbox, unchecked, "I accept the Terms of Service and have read the Privacy Policy" (both words link to `/terms` and `/privacy` through the locale-aware link, `target="_blank"`, with a screen-reader cue "(opens in a new tab)"); a "Continue" button, **disabled until the required box is ticked**; and "Sign out". The API decides (AD-76 rule 1): the web only shows what `myConsentStatus` says and never stores "accepted" itself.
2. **Where it does not show.** The screen never covers `/terms`, `/privacy`, `/login`, the widget (`/widget/...`), `/go/...` and the other link pages (`/link-call`, `/link-rate-limited`, `/link-unavailable`, `/link-warning`), with or without the locale prefix. One pure function `isConsentExemptPath(pathname)` (apps/web, no React) holds the list; a test names every route above (positive) and an ordinary page, `/settings/privacy` and `/events/x` (negative; `/settings/privacy` is **not** exempt). The status query is also not run for a signed-out visitor.
3. **The optional box.** The same screen has a second checkbox, **optional**, unchecked, in its own labelled group, visually apart from the required one: "I am 18 or older. Order the Discover list by my activity, including events I save (health events too)", with one line under it saying it can be changed later in Settings. It is shown **only while** `mySettings.personalizationAvailable` is `true` (the server switch) **and** `myConsentStatus.personalizationConsented` is `false` (a user who already consented, then accepts a new legal version, is not asked again: the consent stays active by design of Story 17.1, and `personalization: null` changes nothing). "Continue" does not depend on it. A tick sends `acceptConsent({ legalVersion, personalization: true, adultConfirmed: true })`; **no tick sends `personalization: null`, never `false`** (accepting terms must not write or withdraw a choice). The shown box also needs the settings answer: it waits for `getMySettings` like the Discovery reader does (the screen can draw the required part at once and adds the optional group when the answer arrives; it never moves the required box or "Continue" under the user's finger: reserve the space or add the group below them).
4. **The legal version is echoed.** `acceptConsent` sends the `legalVersion` that `myConsentStatus` returned, never a web constant. A `LEGAL_VERSION_MISMATCH` answer refetches the status and shows the screen again with a short notice ("The terms were updated. Please read and accept them again."); nothing else is shown as an error for it.
5. **Accepting.** "Continue" is a **Blocking** action (`BlockingLoader`, label "Saving..."): the screen's controls are disabled while the call runs; the loader clears on an error. On success: `myConsentStatus` cache is set to the answer, the Discovery client state is reset (`resetDiscoveryClientState`: pinned store `clear()`, then `['discovery']` queries removed, never `['events']`) and `getMySettings` is invalidated and refetched (`MY_SETTINGS_QUERY_KEY`), so that an opt-in shows without a reload (G1-8). Focus goes to the page's `main` landmark (or the document start), never `body` by accident.
6. **An accept that fails.** An inline `role="alert"` message ("Could not save. Try again."), the checkboxes keep their state, "Continue" stays enabled for a retry. `CONSENT_REQUIRED` cannot happen from this screen (a tick sends `adultConfirmed: true`); if it comes anyway it is the same inline message. An `UNAUTHENTICATED` answer is handled by the existing force-logout of `graphql-client.ts` (do not re-handle it).
7. **Sign out.** "Sign out" calls the existing sign-out path (`getSupabaseBrowserClient().auth.signOut()` like the navbar); it is **disabled while the accept call runs** and works while the status is still loading. After it the screen is gone (no session) and the cache is emptied by the existing `SIGNED_OUT` branch of `auth-session-provider.tsx` (do not add a second clearing).
8. **When the status cannot be loaded, the app is not blocked** (owner, 2026-12-27, D8). The query runs once per page load: `retry: false`, `staleTime: Infinity`, no refetch on focus, reconnect or mount. A failed query puts the gate in `failed-open`; it is checked again on the next full page load, not on a timer and not on a route change. No toast, no error text.
9. **The gate state** is one small zustand store (`apps/web/src/lib/state/consent-gate-store.ts`, interface-driven) with the states `idle` (signed out or exempt path: nothing to wait for), `loading`, `pending` (the screen is shown), `answered` and `failed-open`. The screen component writes it; the three waiting consumers (AC 10) read it. The status itself is Server State (React Query); the two boxes are local component state; nothing in URL state. A sign-out resets the store to `idle`.
10. **Three things wait until the screen is answered** (G1-9), and none waits on a failed status: (a) the follow-up of the login prompt: `requestLogin()` of `LoginPromptProvider` resolves `true` only when the gate is `answered`, `failed-open` or `idle` (so the location popup, add-to-calendar dialog and other follow-up dialogs of 15.x open after the screen, never behind it; "Sign out" on the screen resolves it `false`); (b) the view record: `useRecordEventView` sends nothing while the gate is `loading` or `pending`, and starts (level 0 then the one further call) when it ends; (c) the time zone save: `captureTimezone` of `AuthSessionProvider` waits the same way (one call after the gate ends, not one per auth event). While the gate is `loading` for a signed-in user on a non-exempt path, these three wait as well (so a user who must consent never gets a record or a time zone first); the wait is bounded by the query's own failure (AC 8).
11. **Existing accounts see the screen once; a new legal version asks again.** Both follow from `termsAccepted` (the API compares "at least the current version"); the web adds no version logic. Tests cover: an account with `termsAccepted: false` sees the screen; after accepting the status answer `true` hides it; a fresh status with `termsAccepted: false` again (the version was raised) shows it again.
12. **`ph-no-capture`** is on the screen's root (the decision about personalization and age is not sent to session replay, as for the Privacy panel). **No new PostHog event** (AD-5: none is requested by the epic; none carries what a user typed or chose).

### Settings and the flag

13. **Settings: turning personalization on asks for the 18+ confirmation.** In `PersonalizationPanel` (`settings/privacy`), the switch going **on** opens the shared `ConfirmActionDialog` with the same checkbox text as AC 3 (one shared string, one small `AdultConfirmationCheckbox` in `apps/web/src/features/consent/`, used by the screen and the dialog) as its `children`; "Confirm" is **disabled until the box is ticked** (the shared dialog has no disabled-confirm prop today: add a generic optional `confirmDisabled?: boolean` to `ConfirmActionDialogProps` in `packages/ui`, with its test, that disables the confirm button only; nothing else changes). Confirm saves `updateUserSettings({ personalizationEnabled: true, adultConfirmed: true })` through `useSetPersonalizationEnabled` (which gets an optional `adultConfirmed` argument and passes it only for "on"); after the save the existing steps run (Discovery client state reset, `getMySettings` cache set). **Cancel leaves the switch off** and writes nothing; on a save error the switch stays off and the existing "Could not save. Try again." toast shows; focus returns to the switch afterwards. Turning **off** is unchanged (no dialog, no `adultConfirmed`), and still emits the existing `personalization_turned_off` event, nothing new.
14. **The flag rule (AD-69 rule 2, amended).** In `use-discovery-events.ts`, `personalizedNow = flagWanted ? flag.variant === "test" : true` becomes `flag.variant !== "control"`: date order only when the flag answers `control`; a flag that does not load in time (`variant: null`, timeout) leaves an opted-in user on the personal order. The comments in the hook, `frontend-ui.md` (the Discovery list rule) and the tests that pin the old rule change with it; no other behaviour of the arm freeze or the settings wait changes.
15. **The web fallback of `personalizationEnabled` is `false`.** `privacy-content.tsx` line `data?.mySettings?.personalizationEnabled ?? true` becomes `?? false` (AD-68: off by default, also with no answer; the deferred item "reconcile the default" of `deferred-work.md` is closed by this). Search `apps/web/src` for any other `personalizationEnabled` default and for test fixtures that rely on `true`; fix them.

### Sign-in and text

16. **The sign-in surface links both documents.** `LoginContent` (the `/login` page and the shared login prompt dialog, one component) shows, under the Google button, one sentence with links: "By signing in you will be asked to accept our Terms of Service and Privacy Policy." (not "you accept": acceptance happens on the screen). Links open `/terms` and `/privacy` in a new tab with the screen-reader cue; target size 44 px where they are alone on a line, never below 24 px (WCAG 2.5.8).
17. **Terms and Privacy, English and Indonesian** (this story owns the legal text of the launch; `CLAUDE.md` section 8). Start from the owner's draft `private/legal-draft-personalization-2026-12-27.patch` with `private/legal-draft-review-notes-2026-12-27.md` (both gitignored and present in the checkout; **their content never goes into a committed document other than the four legal files themselves, a pull request text or this repo's chat-visible logs**). `git apply --3way` of the patch applies the Terms cleanly and leaves one conflict block in section 1 of both Privacy files; resolve it by keeping `master`'s current text and adding the draft's lines. Changes **to the draft** (the draft still says personalization is on by default):
    1. Opt-in, off by default, 18+: every "(it is on by default)" about the personal order becomes "(it is off until you choose it)"; the "Viewed history" bullet keeps its own "on by default" (history is not under the opt-in).
    2. The legal basis of the personal order is **consent**, withdrawn by turning personalization off (it replaces "legitimate interest"; the sentence "you can object at any time by turning it off" becomes "you can withdraw it at any time by turning it off").
    3. Health: saved health events can raise more health events (health is not a neutral category); the opt-in text says so. The draft's sentence that no health view is inferred is re-read against that and corrected so it does not contradict it.
    4. The consent record: Terms acceptance and the personalization opt-in are stored with the legal version and the time (and a withdrawal time); no birth date or age is stored; kept while the account exists (a permanent account deletion removes them with it); add it to the data collected in section 1 and to the retention list.
    5. "Visitors who are not signed in all get the same order" is replaced by a true sentence: visitors who are not signed in get a general order without personal history, which can put events near a shared location first within a week.
    6. **Terms section 13:** a material change is accepted again (the screen asks again); the sentence "If you keep using the Service after a change, you accept the new terms" is removed; an immaterial change (a typo, a clarification) only changes the date at the top.
    7. The Terms also say that the personal order is for users who are 18 or older and who chose it.
    8. The current location is sent with the request for the Discover list when the browser already allows it, to put nearby events first; it is not stored (draft text kept; check against `Query.discovery`: it is used when a list is built; say so exactly as built).
    9. The sentence about analytics after sign-out is **Story 17.2's: leave it as it is.**
    10. Describe only what is built: the Settings page switch and reset, the confirmation, and the withdrawal by turning off. No "request to delete your consent record", no counsel claim.
    `lastUpdated` in all four files is the date of the change. The same sections exist in both languages; the Indonesian text prevails. `CURRENT_LEGAL_VERSION` **stays `1`**: no user has accepted a version yet (the seeded fixtures use the constant), and every existing account sees the screen once anyway; record this in the Completion Notes. A change to the documents after the first real acceptances must decide the constant again (`CLAUDE.md` section 8).
18. **English and Indonesian strings, every one** (list in "i18n locale keys"); no string in a component; plurals and the sentence with two links use `t.rich` (no HTML in a message).

### Quality

19. **WCAG 2.2 AA with the three suites** (`frontend-ui.md` Accessibility rules 1 to 8): a case for the screen (required box, optional box, links, buttons, error alert, loading state) and for the Settings confirmation in `apps/web/src/a11y/` (axe, keyboard, virtual screen reader). Keyboard: Tab order is heading, required box, links, optional box, "Continue", "Sign out"; Tab never leaves the dialog; Escape does nothing. Screen reader: names, the two groups, the disabled state of "Continue", the alert. 320 px wide and 200% zoom: no clipped text (the Indonesian text is longer), 44 px targets; no animation of the overlay or the loader under `prefers-reduced-motion`.
20. **The optional box is covered by component tests**, because CI leaves the server switch unset (so the end-to-end specs never draw it). The e2e spec uses mocked GraphQL answers (see Testing Requirements).
21. **Every end-to-end spec that signs in still meets no screen**: the two fake-auth accounts carry `TERMS` rows at `CURRENT_LEGAL_VERSION` (Story 17.1). A run proves it (no spec edit is needed except `personalization-settings.spec.ts`, AC 13).
22. **Docs and marks.** `frontend-ui.md` gets one rule "The consent screen and its gate" (route list, the store, the three waits, the failed-open rule, the flag rule, the Settings confirmation); the PRD 3.24 (FR167, FR168) and AD-76 `[PLANNED]` marks change to built (what stays planned: server-side enforcement of the terms, `FIND-261227-s2r`); `epics.md` Story 17.1a note is left alone. `design-artifacts/` is **not** edited here (the next `bmad-ux` run records the screen, as A-11 did): say so in the Completion Notes. `architecture-diagram.md` and `high-level-overview.md` are not changed (no service, queue, Lambda, scraper, host or library is added).

## Tasks / Subtasks

- [x] **Task 1: Documents and generated types (AC 1, 4, 5).** `git fetch origin master` and merge it first (decisions: pull master before the pull request).
  - [x] 1.1 `apps/web/src/features/consent/queries.graphql` (`myConsentStatus { legalVersion termsAccepted personalizationConsented }`) and `mutations.graphql` (`acceptConsent(input: AcceptConsentInput!)` returning the same three fields). No user identifier is selected.
  - [x] 1.2 `pnpm --filter web codegen` twice (no diff after the second); commit `apps/web/src/generated/graphql.ts`; check `apps/web/fix-codegen.js` still removes the duplicate `UpdateUserSettingsInput` (deferred fragility: a new field sorting before `adultConfirmed` would break the match; no field is added here). The CI check "web GraphQL documents against the deployed API schema" must pass (the API is deployed).
- [x] **Task 2: The gate (AC 2, 8, 9, 10, 11).**
  - [x] 2.1 `apps/web/src/features/consent/is-consent-exempt-path.ts` and its test (every route of AC 2, with and without the locale prefix).
  - [x] 2.2 `apps/web/src/lib/state/consent-gate-store.ts` (zustand, five states, `waitUntilSettled(): Promise<boolean>` or a selector and a helper `runWhenConsentSettled(fn)`; reset on sign-out) and its test.
  - [x] 2.3 `useConsentStatus` (React Query over the generated hook, `enabled: !!session && !exempt`, `retry: false`, `staleTime: Infinity`, no refetch on focus, reconnect or mount) and `ConsentGate` (mounted inside `AuthSessionProvider` and `LoginPromptProvider`'s sibling position in `apps/web/src/app/[locale]/layout.tsx`, around `AppShellWrapper`'s children): decides the state, draws the screen or nothing.
  - [x] 2.4 The three waits: `LoginPromptProvider.requestLogin`, `useRecordEventView`, `captureTimezone` (AC 10), each with its test (a pending gate delays it; a failed-open gate does not; sign-out releases `requestLogin` with `false`).
- [x] **Task 3: The screen and the shared checkbox (AC 1, 3, 4, 5, 6, 7, 12, 19).** `apps/web/src/features/consent/consent-screen.tsx` (presentational parts and the accept hook `use-accept-consent.ts`), `adult-confirmation-checkbox.tsx` (shared by Task 5), built on `Checkbox`, `Dialog`, `BlockingLoader` from `@festgrid/ui` / `@/components/ui/dialog`. A link inside a checkbox label must not toggle the box and must keep the box's name clean (check the `Checkbox` markup of `packages/ui/src/core/checkbox.tsx`; if a link in its `label` breaks axe or toggles the box, put the links in the description line instead and keep the label as plain text).
- [x] **Task 4: The sign-in links (AC 16).** `login-content.tsx` sentence with two links; its tests (page and dialog variants).
- [x] **Task 5: The Settings confirmation (AC 13, 15).** `confirmDisabled` in `ConfirmActionDialog` (packages/ui, test), `personalization-panel.tsx`, `use-personalization-controls.ts` (the `adultConfirmed` argument), `privacy-content.tsx` fallback; update `personalization-panel.test.tsx`, `use-personalization-controls` tests and the e2e spec `personalization-settings.spec.ts` (the switch going on now opens the dialog: the spec ticks the box and confirms).
- [x] **Task 6: The flag rule (AC 14).** `use-discovery-events.ts` and the tests that pin `variant === "test"` (the table of `use-discovery-events.test.tsx` near the "personalized %s" cases, the control-arm cases and `home-content.discovery.test.tsx`): a `null` variant with `settled: true` (timeout) now answers `personalized: true`; `control` answers `false`; `test` answers `true`; not settled yet still waits (`ready` unchanged).
- [x] **Task 7: Locale keys (AC 18).** `apps/web/locales/en.json` and `id.json`: namespace `Consent` (new), keys in `Auth` and `PersonalizationSettings` (list below). The locale-parity test must stay green.
- [x] **Task 8: The legal text (AC 17).** Apply the draft with `git apply --3way`, resolve the Privacy conflict block, make the ten changes of AC 17 in both languages, set `lastUpdated` in the four files. Read the final text of both languages side by side before finishing; record `Legal docs: changed (this story owns the text)` and the `CURRENT_LEGAL_VERSION` reasoning in the Completion Notes.
- [x] **Task 9: Tests (AC 19, 20, 21).** Component and hook tests (Testing Requirements), the three accessibility suites, one end-to-end spec `apps/web/e2e/consent-screen.spec.ts`.
- [x] **Task 10: Docs and close-out (AC 22).** `frontend-ui.md` rule, PRD and AD-76 marks, `deferred-work.md` lines, Completion Notes (legal line, infrastructure-docs line, the exact test files and commands that ran, never a bare "tests pass"), one push to the `-preview` branch after `git fetch origin master` and a merge of `origin/master` (merge, never rebase), then read the Vercel preview URL from the status of the pushed commit. (Not pushed by this session: the pipeline pushes the branch after this step; the Vercel URL is read from the pushed commit's status afterwards: see Completion Notes.)

### Review Findings

Code review 2026-12-28 (Blind Hunter, Edge Case Hunter, Acceptance Auditor; diff `origin/master...HEAD` without generated types). Rules read by each layer: project-context, frontend-ui (lines 1-62 or 1-70 only, not the whole file), security, testing.

- [x] [Review][Decision] Analytics (PostHog identify, replay, autocapture) runs for a signed-in user before the Terms are accepted — only timezone, view record and the login follow-up wait (AC 10). Resolved by the owner 2026-12-28: keep as built, no code change. [auth-session-provider.tsx]
- [x] [Review][Patch] A `LEGAL_VERSION_MISMATCH` refetch leaves both boxes ticked, so one click accepts the new version unread; reset both boxes when `legalVersion` changes [consent-screen.tsx, use-accept-consent.ts] — fixed: both boxes reset when `legalVersion` changes and after a mismatch; focus to the required box; test in `consent-gate.test.tsx`
- [x] [Review][Patch] The gate waiters treat "exempt path" as "signed out": a signed-in user going to `/terms` while `loading` or `pending` makes `requestLogin` answer `false` and skips the timezone save; resolve `false` only for a real sign-out [consent-gate-store.ts, consent-gate.tsx] — fixed: `signOuts` counter in the store, `false` only after `reset()`; the gate calls `reset()` for no session only; tests in the store and gate tests
- [x] [Review][Patch] A successful accept followed by a throw in `resetDiscoveryClientState` or `invalidateQueries` shows "Could not save" and keeps the screen; run the client steps in their own try/catch and always set the status cache [use-accept-consent.ts:37] — fixed: client steps in their own try/catch, status cache always set; test with a throwing reset
- [x] [Review][Patch] An accept answer with `termsAccepted: false` leaves the screen with no message; treat it as `version-changed` [use-accept-consent.ts] — fixed: `termsAccepted: false` answer is `version-changed` (notice, status read again); test
- [x] [Review][Patch] Focus is lost when Continue and the boxes are disabled while saving; return focus to Continue after a failed save [consent-screen.tsx] — fixed: focus returns to Continue after a failed save; tests (gate and keyboard suite)
- [x] [Review][Patch] The optional group's `min-h-24` placeholder can move Continue (taller group, or removed when the switch is off); put the group below the buttons' fixed position or reserve the real height (AC 3) [consent-screen.tsx] — fixed: invisible group of real height while settings are pending, Continue waits (3 s bound); tests
- [x] [Review][Patch] No `prefers-reduced-motion` handling for the dialog animation and the loader spinner (AC 19) [consent-screen.tsx, dialog.tsx] — fixed: `motion-reduce:!animate-none` on the shared dialog overlay and content, `motion-reduce:animate-none` on the loader spinner; class tests (jsdom cannot run the media query)
- [x] [Review][Patch] The a11y suites have no case for the error alert, the version notice or the Saving state, and one test title ("... and the alert shown") claims it (AC 19) [consent-screen-wcag-*.test.tsx] — fixed: error alert, version notice and Saving cases in the three suites; test title corrected
- [x] [Review][Patch] "clicking a link does not tick the box" never clicks a link; click it and assert the box stays unticked [consent-gate.test.tsx] — fixed: the test now clicks both links (`fireEvent.click`, the browser default action)
- [x] [Review][Patch] `features/consent/**` and the login content are not in `eslint-a11y-scope.mjs` (frontend-ui Accessibility rule 8) [apps/web/eslint-a11y-scope.mjs] — fixed: consent files and `login-content.tsx` in the a11y lint scope; `lint:a11y` clean
- [x] [Review][Patch] A failed status read is retried when the user goes from an exempt path back to a normal page (`enabled` flips, errored query is stale); add `retryOnMount: false` (AC 8) [use-consent-status.ts] — fixed: `retryOnMount: false` alone does not stop it (the observer stays mounted); a failed read now also turns `enabled` off; test
- [x] [Review][Patch] `readConsentErrorCode` reads only `errors[0]`; use the first error that carries a consent code [consent-error.ts] — fixed: first error with a consent code; new `consent-error.test.ts`
- [x] [Review][Patch] Another account signing in in another tab keeps the gate `answered` from the first account; reset the gate with `discardCache` in `forgetOtherAccount` [auth-session-provider.tsx] — fixed: the gate reset moved into `discardCache`; test in `auth-session-provider.test.tsx`
- [x] [Review][Patch] `handleSignOut` has no `catch` (unhandled rejection) and `focusPageStart` leaves `tabindex="-1"` on `main`; remove it on blur [consent-screen.tsx, consent-gate.tsx] — fixed: `main` loses `tabindex` on blur; `handleSignOut` catches and warns; tests
- [x] [Review][Patch] Unused `dialog` variable in the Settings screen-reader case [consent-screen-wcag-screen-reader.test.tsx] — fixed: unused `dialog` variables removed from the screen-reader suite
- Note (not a finding): Story 17.2 edits the same single-line Usage analytics bullet of both Privacy files; expect a text conflict when the two merge (resolve by keeping both changes).
- Not verified by this review: the factual claims in the legal text about the Discover list build (2,000 events, a week of days, prepared a day ahead, followed accounts unused) are not pinned by this diff; the owner's draft is their source.
- Dismissed (11): control-arm bias of `!== "control"` (the owner's amended AD-69 rule 2, AC 14); status read with no timeout and no retry (AC 8 says so); `BlockingLoader` inside the dialog (recorded deviation, the overlay still blocks); 24 px link targets (AC 16 allows 24 px, 44 px alone on a line); `{}` variant of `getMySettings` (the prefix invalidation covers both); `CURRENT_LEGAL_VERSION` stays 1 (AC 17 decides it); view-record teardown on a raised version, hard-coded locale list, `fix-codegen.js` brittleness, real-clock sleeps in tests, `?? false` default without its own test, mocked e2e answers (all low, no consequence at a real call site).

## Dev Notes

### Planned-changes block and read-before-edit list

- Epics 11 and 12 block of `project-context.md`: this story touches none of extraction, schedules, the list query (`Query.events`), the event card, registration, outbound links or geocoding. (`use-discovery-events.ts` reads `Query.discovery`, not `Query.events`; only its one rule changes.)
- **Read before editing (in full):** `apps/web/src/app/[locale]/layout.tsx`; `components/providers/login-prompt-provider.tsx` and its test; `components/providers/auth-session-provider.tsx` (`captureTimezone`, the `SIGNED_OUT` branch) and its two tests; `app/[locale]/login/login-content.tsx` and its test; `features/history/use-record-event-view.ts` and its test; `features/settings/use-personalization-controls.ts`, `app/[locale]/settings/privacy/personalization-panel.tsx`, `privacy-content.tsx` and their tests; `features/discovery/use-discovery-events.ts` (lines 255 to 320) and its test; `features/discovery/reset-discovery-client-state.ts`; `packages/ui/src/core/checkbox.tsx`, `confirm-action-dialog.tsx` (+ `.types.ts`, tests); `packages/ui/src/core/blocking-loader.tsx`; `apps/web/e2e/personalization-settings.spec.ts` and the helpers it uses; `apps/web/src/a11y/personalization-panel-wcag-automated.test.tsx` and the `*-support.tsx` files (the pattern for a new a11y case); `apps/web/src/lib/state/pwa-install-store.ts` (the shape of a small store); `apps/web/content/legal/*` (all four, in full).

### Current code state, what this story changes, what must be preserved

- **`app/[locale]/layout.tsx`.** Providers: `PostHogProvider > ThemeProvider > QueryProvider > NuqsAdapter > AuthSessionProvider > LoginPromptProvider > ScopedLocaleProvider > ...AppShellWrapper(children, modal)`. **Changes:** mount `ConsentGate` (draws only the screen, renders no wrapper around the page) inside the providers, next to `SoftDeleteToaster`, so it sees the session, the query client, the locale and the theme. **Preserve:** the order of the existing providers, the static rendering (`setRequestLocale`), the widget and `/go/` pages (they live under the same layout: the exemption function is the only guard).
- **`LoginPromptProvider.settle(true)`.** Today it refetches active queries and resolves `true` when the path is unchanged. **Change:** that resolution also waits for the gate (AC 10a). **Preserve:** the shared promise for callers asking while it is open, `false` on close or path change, the focus-return rules, the "session appears in another tab" effect.
- **`AuthSessionProvider.captureTimezone`.** Called on the initial session and on every auth event with a session; a failure only warns. **Change:** it runs once the gate has settled (AC 10c). **Preserve:** `discardCache`, the `SIGNED_OUT` clearing, the PostHog identify and capture calls, `forgetOtherAccount`. Note: the provider sits **above** `ConsentGate`, so it must read the zustand store, not a React context from below.
- **`useRecordEventView`.** Level 0 on open, one further call. **Change:** `enabled` also needs "gate not loading or pending" (AC 10b). **Preserve:** the foreground timing, `enabledRef` behaviour, fire-and-forget.
- **`PersonalizationPanel` and `useSetPersonalizationEnabled`.** The switch saves at once both ways. **Change:** "on" goes through the dialog (AC 13). **Preserve:** the busy lock between switch and reset, focus return by ref, `ph-no-capture`, the reset flow, `personalization_turned_off` only after a saved off.
- **`use-discovery-events.ts`.** The control arm is frozen for the visit; the settings wait ends after 3 s. **Change:** only the one rule (AC 14). **Preserve:** everything else, including `flagWanted` (signed in, settings settled, `personalizationAvailable`).
- **`LoginContent`.** One component for the `/login` page and the dialog. **Change:** the sentence with links. **Preserve:** the popup flow, the error block, the waiting text.
- **Legal files.** Today `lastUpdated: 2026-12-27` in the four files (written by stories after the draft's base: the patch's Privacy hunk for section 1 conflicts).

### Architecture & UX Gate Findings

- **Source of Gates 1 and 3:** `epic-readiness/epic-17-readiness.md` exists and is `swept: true` (2026-12-27), so they were **not** re-run. Cited: **G1-8** (reset discovery queries, pinned list and `getMySettings` after accepting: AC 5), **G1-9** (what waits for the screen: AC 10), **G3-1** (this story owns the launch legal text, 17.2 edits only its sentence: AC 17), **G3-2** (the screen is a new global piece of the app shell needed by this story only; the exempt routes; the status-failure rule: AC 2, 8), **G3-3** (seed rows exist since 17.1; the optional box is covered by component tests: AC 20, 21), decisions **D3**, **D8**, and **D9** (does not apply: the web batch merged). The report lists **no prerequisite story** for 17.1a.
- **Gate 2 (UI complexity and reusability): No gap found** (persona Freya/Sally one-shot analysis, 2026-12-28, with the neobrutalist tokens and the shared primitives as input). Reasons recorded: the only real reuse is the 18+ wording, which is one string and the existing `Checkbox` (so a small app-level `AdultConfirmationCheckbox`, no `packages/ui` component); the consent screen is used once (no reuse case, it stays in `apps/web`); the gate is one query and one boolean in a zustand store, not a complex hook that deserves its own story (it is Task 2, first). The analysis's UX points are acceptance criteria 1, 3 to 7, 13 and 19 (focus, not dismissable, error state, sign-out while saving, links in a new tab, optional box grouped, Settings cancel and error, reduced motion, long Indonesian text).
- **Lightweight guard (anything outside the sweep?):** checked against the real code. No new external service, table, Lambda, queue or library. One generic change outside `apps/web`: the `confirmDisabled` prop of `ConfirmActionDialog` in `packages/ui` (a core primitive, generic and tested). **Result: no gap found; no prerequisite story key was added** to `sprint-status.yaml` or `epics.md`.
- **Infrastructure shard check:** frontend only, nothing in `docs/infrastructure/` changes.

### Design decisions of this story (the gate checks them; not owner answers)

- **The optional box shows only when the account has not consented** (`personalizationConsented: false`) as well as the switch being on. Reason: Story 17.1 kept the `PERSONALIZATION` consent active across a new legal version by design (deferred-work line); asking again would contradict "null changes nothing".
- **A tick sends `personalization: true` with `adultConfirmed: true`; no tick sends `null`.** A decision not to opt in is not recorded as `false`.
- **`acceptConsent(personalization: true)` while the switch is off** (deferred from 17.1, "decide with 17.1a"): the API stays as it is (accepted, nothing is built); the web simply never draws the box then. No API change here.
- **The gate waits while `loading`** (the three side effects), not only while `pending`, so a user who must consent never gets a view record or a time zone first. The price is one request of delay for users who already accepted; the wait ends at the failure of the one query (AC 8).
- **Status fetch: once per page load**, not per route change (D8: "checked again on the next page load").
- **`CURRENT_LEGAL_VERSION` stays 1** (AC 17).
- **`/settings/privacy` is not exempt:** the page is reachable only after the screen; the documents are public pages exempt as listed.

### Data Type Compatibility & Migration Requirements

- **Compatibility finding: no mismatch.** The API contract is in `apps/web/src/generated/graphql.ts` since Story 17.1 (`AcceptConsentInput`, `ConsentStatus`, `UpdateUserSettingsInput.adultConfirmed`); the web adds the two documents.
- **Impacted fields/contracts:** `ConsentStatus { legalVersion: Int!, termsAccepted: Boolean!, personalizationConsented: Boolean! }` -> TypeScript `number`, `boolean`, `boolean`; `AcceptConsentInput { legalVersion: number, personalization?: boolean | null, adultConfirmed?: boolean | null }` (send `null` or omit the field for "no answer": use the same value in code and in tests); error codes `LEGAL_VERSION_MISMATCH` and `CONSENT_REQUIRED` in `extensions.code`, read from the `ClientError` response (as other web code reads `SUBSCRIPTION_CAP_REACHED`: reuse the existing error-code reader pattern, no new one).
- **Required DB migration changes:** none. **Required TypeScript type changes:** the generated file only. **Backward compatibility and rollout:** the API is deployed first and its new fields are optional, so the web can ship at any time after 17.1; with a web older than this one, the Settings "on" switch is refused (`CONSENT_REQUIRED`), which this story fixes. A user already signed in with the page open sees the screen at the next page load.
- **Verification checks:** both codegens clean after a second run; web `tsc --noEmit` (the test-file errors that exist today are not new: record the count before and after); `codegen-consistency` and the CI check of the web documents against the deployed schema.

### State management and async loaders

- **State management:** consent status = **Server State** (React Query); gate phase = **Client Global State** (zustand, ephemeral, read by `AuthSessionProvider` which sits above the screen); checkbox values and the inline error = local component state; **no URL State**. The Discovery client state reset reuses `resetDiscoveryClientState` (pinned zustand store + React Query removal).
- **Async process:** "Continue" (the accept mutation) is a **Blocking** loader (`BlockingLoader`, localized label). The status read is **Non-Blocking** with no skeleton or spinner: nothing is drawn while it is `loading`; the app is not covered. The Settings save of "on" keeps the panel's existing Non-Blocking switch behaviour (disabled while saving); the confirm dialog's own button is disabled while its save runs.
- **Analytics (AD-5):** no event is added; no existing event changes. `personalization_turned_off` stays as it is.

### i18n locale keys (AD-6; `en` and `id`, both written)

- New namespace **`Consent`**: `screenTitle` ("Before you continue" / "Sebelum melanjutkan"), `screenIntro` ("Please accept our terms to use FestDaily." / "Mohon setujui syarat kami untuk memakai FestDaily."), `termsLabel` (rich: "I accept the <terms>Terms of Service</terms> and have read the <privacy>Privacy Policy</privacy>" / "Saya menyetujui <terms>Syarat Layanan</terms> dan telah membaca <privacy>Kebijakan Privasi</privacy>"), `opensInNewTab` (sr-only: "(opens in a new tab)" / "(terbuka di tab baru)"), `optionalGroupLabel` ("Optional: personalization" / "Opsional: personalisasi"), `adultConfirmLabel` ("I am 18 or older. Order the Discover list by my activity, including events I save (health events too)" / "Saya berusia 18 tahun atau lebih. Urutkan daftar Temukan berdasarkan aktivitas saya, termasuk acara yang saya simpan (termasuk acara kesehatan)"; **one key, used by the screen and the Settings dialog**), `optionalHelp` ("You can change this later in Settings." / "Anda dapat mengubahnya nanti di Pengaturan."), `continue` ("Continue" / "Lanjutkan"), `signOut` ("Sign out" / "Keluar"), `saving` ("Saving..." / "Menyimpan..."), `acceptError` ("Could not save. Try again." / "Tidak dapat menyimpan. Coba lagi."), `versionChanged` ("The terms were updated. Please read and accept them again." / "Syarat telah diperbarui. Mohon baca dan setujui kembali.").
- **`Auth`** (existing namespace): `legalNotice` (rich: "By signing in you will be asked to accept our <terms>Terms of Service</terms> and <privacy>Privacy Policy</privacy>." / Indonesian equivalent).
- **`PersonalizationSettings`** (existing): `adultDialogTitle` ("Turn on personalization?" / "Aktifkan personalisasi?"), `adultDialogBody` ("This orders your Discover list by your activity. You can turn it off at any time." / "Ini mengurutkan daftar Temukan berdasarkan aktivitas Anda. Anda dapat mematikannya kapan saja."), `adultDialogConfirm` ("Turn on" / "Aktifkan"), `adultDialogCancel` ("Cancel" / "Batal"). The 18+ checkbox text is `Consent.adultConfirmLabel`.
- Final wording of the Indonesian strings is the dev's to polish; the meaning above is fixed. A key used by two components has one owner namespace.

### Package boundaries

- **`apps/web`:** the gate, store, screen, hooks, strings, documents, tests. State management libraries (react-query, zustand) stay in `apps/web`; zod only in the web; nothing from `firebase-admin`. `packages/ui` has no `next-intl`, React Query or PostHog.
- **`packages/ui`:** one generic prop, `confirmDisabled`, on the existing `ConfirmActionDialog` (no new component). The consent screen and `AdultConfirmationCheckbox` are used in one app and take their texts from `next-intl`, so they stay in `apps/web/src/features/consent/` (Gate 2 confirmed). No reusable function belongs in `packages/domain`: the exempt-path list is web routing, not business logic (`CURRENT_LEGAL_VERSION` and `evaluateConsentStatus` are already there and are not imported by the web: the API decides).
- No cloud or external service: `SETUP_WALKTHROUGH.md` is not touched. No database change: no Drizzle migration. Event collection rule (AD-1/AD-2): nothing here returns events.
- **Security (`security.md`):** the screen reads and writes only through the existing authenticated `graphqlClient`; no user id is sent or logged; no consent value goes to analytics or the console; the force-logout on `UNAUTHENTICATED` stays the only handler.

### Previous story intelligence

- **Story 17.1 (done):** "Names decided here" are the contract (`Query.myConsentStatus`, `Mutation.acceptConsent`, `ConsentStatus`, `AcceptConsentInput`, `UpdateUserSettingsInput.adultConfirmed`, `LEGAL_VERSION_MISMATCH`, `CONSENT_REQUIRED`): use them as they are. The API accepts `personalization: true` only with `adultConfirmed: true` or an existing active consent; an accept of terms only takes no discovery lock; `personalization: null` changes nothing; the fake-auth accounts have `TERMS` rows at the constant. Its Completion Notes record that the web `tsc --noEmit` shows errors in test files and e2e specs it did not touch: record the web baseline before you start. Deferred lines of 17.1 that concern this story: the optional box and the switch-off accept (decided above); `fix-codegen.js` fragility.
- **Stories 15.7 to 15.10 web parts (merged 2026-12-28):** the flag arm freeze and the settings wait in `use-discovery-events.ts`, `resetDiscoveryClientState`, the panel and its a11y case, the `BlockingLoader` and `ConfirmActionDialog` usage. Their review rounds left deferred items (`deferred-work.md` "Deferred from: code review of story-15-10 ... web part, round 2", "slice review C17 (round 2)"): do not fix them here, but do not make them worse; the one that **is** closed here is "reconcile the default of `personalization_enabled`" (AC 15); the other legal item there, "add the Personalization Data text", is AC 17.
- **Story 0.56:** CI rejects web documents that name fields the deployed API schema lacks: it is why this story could only start after 17.1 deployed.

### Git intelligence

Latest commits on `master`: `05b6ac2` (merge of PR 541, Story 17.1), `cc99876`, `798804a` (merge of PR 540, web batch `s-C17-web`), `92a31fe` (this batch's decisions). Commit style: `feat(consent): Story 17.1a, <short description>`; fixes `fix(17.1a): ...`; pipeline commits `pipeline(p-17.1a): ...`. Check `git log --oneline -5 origin/master` before the legal files: Stories 17.2 and 17.3 may land first (17.2 edits one Privacy sentence: merge, never overwrite).

### Latest technical information

No new library or version. Radix `Dialog` (via the project's `@/components/ui/dialog`) is the primitive; for a non-dismissable dialog, `onEscapeKeyDown` and `onInteractOutside` call `preventDefault()` and the content has no close button (check that the shared `DialogContent` draws a close "X" by default and hide it for this screen without editing the shared component for everyone: a prop or a class, decided by what the file offers). `@tanstack/react-query` v5: use `retry: false`, `refetchOnWindowFocus: false`, `refetchOnReconnect: false`, `refetchOnMount: false`, `staleTime: Infinity`. `next-intl` `t.rich` takes tag functions for the two links. The a11y virtual screen reader is `@guidepup/virtual-screen-reader` (already a devDependency).

### Project Structure Notes

- New: `apps/web/src/features/consent/{is-consent-exempt-path,use-consent-status,use-accept-consent,consent-gate,consent-screen,adult-confirmation-checkbox}.ts(x)` with tests, `queries.graphql`, `mutations.graphql`; `apps/web/src/lib/state/consent-gate-store.ts` (+ test); `apps/web/src/a11y/consent-screen-*` suites (support file, automated, keyboard, screen reader); `apps/web/e2e/consent-screen.spec.ts`.
- Follow-up round, also touched: `apps/web/src/features/consent/{consent-screen.tsx,use-accept-consent.ts,consent-gate.tsx,consent-error.ts,use-consent-status.ts,consent-gate.test.tsx}`, new `consent-error.test.ts`, `apps/web/src/lib/state/consent-gate-store{.ts,.test.ts}`, `apps/web/src/components/providers/auth-session-provider{.tsx,.test.tsx}`, `apps/web/src/components/ui/dialog.tsx`, `apps/web/eslint-a11y-scope.mjs`, `apps/web/src/a11y/consent-screen-{support.tsx,wcag-automated,wcag-keyboard,wcag-screen-reader}`, `packages/ui/src/core/blocking-loader{.tsx,.test.tsx}`.
Modified: `apps/web/src/app/[locale]/layout.tsx`, `components/providers/login-prompt-provider.tsx`, `auth-session-provider.tsx` (+ their tests), `app/[locale]/login/login-content.tsx`, `features/history/use-record-event-view.ts`, `features/settings/use-personalization-controls.ts`, `settings/privacy/personalization-panel.tsx`, `privacy-content.tsx`, `features/discovery/use-discovery-events.ts` (+ tests), `packages/ui/src/core/confirm-action-dialog.tsx` and `.types.ts` (+ test), `apps/web/locales/{en,id}.json`, `apps/web/src/generated/graphql.ts`, `apps/web/e2e/personalization-settings.spec.ts`, the four `apps/web/content/legal/*` files, `_bmad-output/project-rules/frontend-ui.md`, PRD 3.24, spine AD-76, `deferred-work.md`.
- Not edited, on purpose: `apps/backend`, `packages/database`, `packages/domain`, `packages/analytics`, `design-artifacts/`, the architecture diagram, `Query.events`, the readers of the personalization flag on the server.
- Conflicts or variances: the epic writes "the follow-up dialog of the login prompt" (AC 10a: the follow-ups that open after `requestLogin()` resolves); the epic's box is shown "only while the server switch is on" and this story adds "and not yet consented" (design decisions).

### References

- [Source: `_bmad-output/planning-artifacts/epics.md`, "Epic 17" and "Story 17.1a"]
- [Source: `_bmad-output/planning-artifacts/epic-readiness/epic-17-readiness.md`, Gate 1 (G1-8, G1-9), Gate 3 (G3-1 to G3-3), "Owner decisions"]
- [Source: `_bmad-output/planning-artifacts/festgrid-architecture-spine.md`, AD-76, AD-68, AD-69 rules 1 and 2]
- [Source: PRD `prd.md` 3.21, 3.24 (FR167, FR168), Section 5 "Personalization Data"]
- [Source: `_bmad-output/implementation-artifacts/17-1-require-consent-on-a-screen-after-the-first-sign-in.md`, "Names decided here", "Deferred items"]
- [Source: `_bmad-output/implementation-artifacts/deferred-work.md`, "Deferred from: Story 17.1 (2026-12-27)", "Deferred from: code review of story-15-10 ... web part, round 2 (2026-12-28)", "Deferred from: slice review C17 (round 2) (2026-12-28)"]
- [Source: `_bmad-output/project-rules/frontend-ui.md` (Accessibility, Loaders, Sign-in prompt, The Discovery list is a pinned personal order, The personalization panel), `security.md`, `testing.md`; `_bmad-output/project-context.md`]
- [Source: `_bmad-output/specs/ritual-session-orchestrator/decisions/p-17.1a.md`, "For every story in this batch", "Story 17.1a"]
- [Source: `CLAUDE.md` sections 6, 7, 8]

## Global Rules References

- [x] `_bmad-output/project-context.md` and the area files `frontend-ui.md` (UI, accessibility, state, i18n), `security.md` (the web touches auth and user data), `testing.md` (time in tests, definition of done)
- [x] `_bmad-output/planning-artifacts/story-content-structure.md` (section order, status vocabulary)
- [x] Architecture spine `festgrid-architecture-spine.md`: AD-76, AD-68, AD-69 (AD-5: no analytics event; AD-6: locale keys listed; AD-7: no user id in the web call; AD-1/AD-2: no event query)
- [x] Infrastructure docs: `docs/infrastructure/index.md` (no infrastructure change; the frontend shard is not touched)
- [x] `CLAUDE.md` sections 6 (status moves by the pipeline), 7 (preview branch `claude/p-17.1a-preview`), 8 (legal documents: this story owns the launch text and the `CURRENT_LEGAL_VERSION` reasoning)

## Implementation Plan (Rule-Compliant)

### File Change Plan

- `apps/web/src/features/consent/*` (new), `apps/web/src/lib/state/consent-gate-store.ts` (new): the gate, the screen, the hooks, the shared checkbox, the exempt-path function, the documents.
- `apps/web/src/app/[locale]/layout.tsx`: mounts `ConsentGate`.
- `components/providers/login-prompt-provider.tsx`, `auth-session-provider.tsx`, `features/history/use-record-event-view.ts`: the three waits.
- `app/[locale]/login/login-content.tsx`: the links.
- `packages/ui/src/core/confirm-action-dialog.tsx` + types + test: `confirmDisabled`.
- `settings/privacy/personalization-panel.tsx`, `privacy-content.tsx`, `features/settings/use-personalization-controls.ts`: the confirmation, the fallback.
- `features/discovery/use-discovery-events.ts`: the flag rule.
- `apps/web/locales/en.json`, `id.json`; `apps/web/src/generated/graphql.ts` (regenerated).
- `apps/web/content/legal/{terms,privacy}.{en,id}.md`: the launch text.
- Tests: unit and component tests next to each file; `apps/web/src/a11y/consent-screen-*`; `apps/web/e2e/consent-screen.spec.ts`; `personalization-settings.spec.ts`; the tests that pin the old flag rule.
- Docs: `_bmad-output/project-rules/frontend-ui.md`, PRD 3.24, spine AD-76, `deferred-work.md`.
- Not edited, on purpose: see "Project Structure Notes".

### Rule Mapping

- AD-76 rule 1 (the API decides) -> AC 1, 11; rule 2 (terms required; personalization separate, optional, 18+; no birth date) -> AC 1, 3, 13; rule 3 (on writes consent, off withdraws) -> AC 13 (web sends `adultConfirmed`), the existing off path; rule 4 (terms by the screen only at launch) -> AC 1, 8.
- AD-68 (off by default also with no answer) -> AC 15; AD-69 rule 2 (control only on `control`) -> AC 14.
- `frontend-ui.md` Loaders (Blocking for "Continue", Non-Blocking for the status read) -> AC 5; Accessibility 1 to 8 -> AC 19; State management (Server / Client Global / local) -> AC 9; i18n -> AC 18; Overlays on Radix primitives -> AC 1, 13; "Every sign-in gate is the popup" -> AC 10a (the prompt is untouched except the wait).
- `security.md` (force logout on `UNAUTHENTICATED` stays the only handler) -> AC 6.
- `testing.md` (unhappy path for new logic; time in tests) -> Testing Requirements.
- `CLAUDE.md` section 8 -> AC 17; section 7 -> branch and preview; section 6 -> the status moves are the pipeline's.
- Persistent rules: reusable UI in `packages/ui` (one generic prop; the rest is single-use and stays in the app: Gate 2); reusable function in `packages/domain` (none); cloud service (none); analytics events (none); locale keys (listed); state and loader categorized (above); Drizzle migration (none: no schema change).

### Verification Plan

- `pnpm --filter web test` on the touched files (list them in the notes), the three accessibility suites (`pnpm run test:a11y`), `pnpm --filter @festgrid/ui test` for `confirm-action-dialog`, `pnpm --filter web lint` (includes `lint:a11y`), `tsc --noEmit` for web and ui (record the web baseline first), web codegen twice with no diff, `next build` (the layout changes).
- The end-to-end specs `consent-screen.spec.ts` and `personalization-settings.spec.ts` and a smoke of two signed-in specs that must not meet the screen (`E2E_FAKE_AUTH=1`); the axe run of the screen in light and dark, desktop and phone.
- The Vercel preview of the pushed commit: the screen with a real new account if one can be made; the owner decides the merge.

## Pre-Coding Approval Gate

- [x] Scope confirmation (web and legal text only; the design decisions above accepted: optional box only when not yet consented, `null` for no tick, the gate waits while `loading`, `CURRENT_LEGAL_VERSION` stays 1, `confirmDisabled` added to a shared dialog)
- [x] Architecture and boundary confirmation
- [x] Testing plan confirmation
- [x] Explicit human approval state: approved by the owner on 2026-12-28 (decisions file `p-17.1a.md`, "Gate approval 2026-12-28"). (Default: pending approval.) **Not delegated: only the owner answers it.** Already decided by the owner and **not** to be asked again: the readiness decisions D1 to D9; personalization on at launch with an off-by-default opt-in, no counsel review, age asked only in the opt-in; the legal basis is consent; Terms section 13 asks again for a material change; the legal text starts from the owner's draft; the sentence about analytics after sign-out is 17.2's; no `--merge` (the owner looks at the preview).
- [x] Gate 1/2/3 prerequisites confirmed done or gap accepted (Gates 1 and 3 from the swept readiness report: no prerequisite story; Gate 2: no gap found; the lightweight guard found none)

## Testing Requirements

- [x] Unit and component tests (Vitest, Testing Library, next-intl test provider, real zustand stores, mocked `graphqlClient` as the neighbouring tests do):
  - `is-consent-exempt-path`: each exempt route with and without a locale prefix; ordinary pages and `/settings/privacy` not exempt.
  - gate store: every transition (idle, loading, pending, answered, failed-open), reset on sign-out.
  - `ConsentGate` / screen: draws nothing for a signed-out visitor, for an exempt path, for `termsAccepted: true`, while loading; draws for `false`; "Continue" disabled until the box is ticked; links have `href`, `target`, the cue; the optional group is absent when `personalizationAvailable` is false, absent when `personalizationConsented` is true, present otherwise; a tick sends `personalization: true, adultConfirmed: true`, no tick sends `personalization: null`; `legalVersion` is the status' value; success hides the screen, resets the Discovery state and refetches `getMySettings` (assert the calls); `LEGAL_VERSION_MISMATCH` refetches and shows the notice; another failure shows the alert, keeps the boxes and re-enables "Continue" (**unhappy path**); "Sign out" calls the sign-out and is disabled while saving; Escape and an outside click do not close it; a status failure does not block and sets `failed-open` (**unhappy path**); `termsAccepted: false` again after an accept (a raised version) shows it again.
  - The three waits: `requestLogin` resolves only after the gate ends, resolves `false` on sign-out, resolves at once on `failed-open` and when signed in with `answered`; `useRecordEventView` sends nothing while `loading` or `pending` and starts after; `captureTimezone` waits and runs once (the existing provider tests keep passing with an `idle` gate).
  - Settings: "on" opens the dialog, "Confirm" disabled until ticked, sends `adultConfirmed: true`, cancel leaves the switch off and sends nothing, a save error leaves it off with the toast (**unhappy path**), "off" sends no dialog and no `adultConfirmed`; `confirmDisabled` in `ConfirmActionDialog`; `privacy-content` with no settings answer shows the switch off.
  - Flag rule: `control` -> `personalized: false`; `test` -> true; `null` after the timeout -> true; not settled -> waits (replace the cases that pin `"test"`).
  - `LoginContent`: both variants show the sentence and the two links.
  - Locale parity (`en` and `id` have the same keys) stays green; no key is unused or missing.
- [x] Accessibility suites (`apps/web/src/a11y/`): axe, keyboard and virtual screen reader cases for the screen (with and without the optional group, the error state) and the Settings confirm dialog (AC 19).
- [x] E2E (Playwright, `apps/web/e2e/consent-screen.spec.ts`, skipped without the signed-in storage state): with `page.route` mocking `myConsentStatus` (`termsAccepted: false`) and `acceptConsent`, the screen appears on the home page, not on `/terms` or `/privacy`, "Continue" enables on the tick, accepting hides it, a second status answer of `termsAccepted: false` shows it again after a reload, "Sign out" signs out; axe on the screen. `personalization-settings.spec.ts` is updated for the dialog. The happy path and one unhappy path (accept fails) are covered.
- [x] Existing signed-in specs run with the fake-auth accounts and meet no screen (AC 21).

## Deliverables Checklist

- [x] The consent screen, the gate store and the three waits
- [x] The optional 18+ box, the shared checkbox and the Settings confirmation (`confirmDisabled`)
- [x] The sign-in links, the flag rule, the `?? false` fallback
- [x] English and Indonesian strings; regenerated `graphql.ts`
- [x] The four legal files, both languages, `lastUpdated` set
- [x] The tests, the three accessibility suites and the e2e spec
- [x] `frontend-ui.md` rule, PRD and AD-76 marks, `deferred-work.md` lines
- [x] Completion Notes: legal line, infrastructure-docs line, the exact test files and commands that ran, the preview URL

## Out of Scope

- Any change to `apps/backend`, `packages/database` or `packages/domain` (Story 17.1 is done), including refusing `acceptConsent(personalization: true)` while the server switch is off.
- Server-side enforcement of the Terms (refusing other writes of an account that has not accepted): backlog row `FIND-261227-s2r`.
- The analytics identity reset on sign-out and the one Privacy sentence about it: **Story 17.2**.
- The hardening items (17.3), the load test and plan limits (17.4).
- Self-service deletion and export of consent records (`IDEA-261227-pej`); counsel review (`FIND-261227-skw`); consent for analytics of signed-out visitors (`FIND-261227-9k2`).
- Editing `design-artifacts/` (the next `bmad-ux` run records the screen).
- The deferred items of the web batch's reviews (second-tab reset, in-flight saves during a session change, and the rest listed in `deferred-work.md`), except the `personalization_enabled` default reconciliation closed by AC 15.
- No gate found a blocking gap, so there is no prerequisite story key.

### Deferred items (the dev adds these lines to `deferred-work.md` under "Deferred from: Story 17.1a")

- Server-side enforcement of the terms is still the backlog row `FIND-261227-s2r`: a client that skips the screen can still call every other mutation.
- The gate asks once per page load; a user who keeps a tab open across a legal version change sees the screen at the next page load only.
- The screen is not in `design-artifacts/` yet (EXPERIENCE.md, DESIGN.md): the next `bmad-ux` run records it.

## Definition of Done

- [x] AC satisfaction: AC 1 to 22
- [x] Required tests passing (the touched web and ui files, the three accessibility suites, the e2e specs that can run; the whole-suite proof is the CI of the pull request, which the owner merges after the preview)
- [x] Lint and type checks passing for touched packages (`web` including `lint:a11y`, `ui`)
- [x] Accessibility: the screen and the Settings dialog have a case in the three suites under `apps/web/src/a11y/` (axe, keyboard, screen reader; `pnpm run test:a11y`), icon-only controls use `IconButton` (none planned), and `frontend-ui.md` "Accessibility" rules 1 to 8 are met
- [x] Legal documents: both languages of both documents changed together, `lastUpdated` set in four files, the `CURRENT_LEGAL_VERSION` reasoning in the Completion Notes
- [x] Generated file committed; codegen clean on a second run
- [x] The pull request has merged `origin/master` first (merge, never rebase); the Vercel preview URL is read from the status of the pushed commit; no `--merge`

## Completion Status

- [x] Implemented and reviewed once; the follow-up round (15 review patches) is done. Ready for the second review.

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5.5 (`claude-sonnet-5-5`): story creation 2026-12-28.

### Debug Log References

### Completion Notes List

- **Built:** the consent gate (`ConsentGate`, `consent-gate-store`, `useConsentStatus`), the blocking screen (`ConsentScreen`), the shared `AdultConfirmationCheckbox`, the accept hook, the three waits (`requestLogin`, `useRecordEventView`, `captureTimezone`), the Settings 18+ confirmation (`confirmDisabled` in `ConfirmActionDialog`, `adultConfirmed` in `useSetPersonalizationEnabled`), the flag rule (`flag.variant !== "control"`), the `?? false` fallback, the sign-in sentence with both links, locale keys (`Consent`, `Auth.legalNotice`, `PersonalizationSettings.adult*`), the four legal files, and the docs.
- **Deviations and decisions to know:**
  - `captureTimezone` is no longer called inside the auth handlers; they bump a counter and an effect of the same commit calls it, so the gate (a layout effect of that commit) has left `idle` first. The gate store is set in a layout effect for the same reason.
  - `getMySettings` is invalidated by the prefix `['getMySettings']` (AC 5 names `MY_SETTINGS_QUERY_KEY`, which is `['getMySettings', {}]`): the Discovery reader uses the key without variables, and the exact key would miss it.
  - `BlockingLoader` is drawn inside the dialog content (focus-trap safe); it covers the dialog, not the whole viewport, because the content is a transformed box.
  - The optional group is drawn invisibly at its real height while `getMySettings` is pending and "Continue" waits for the answer (at most 3 s) (AC 3's "reserve the space", changed in the follow-up round); recorded in `deferred-work.md`.
  - `fix-codegen.js` got one dedup line for `AcceptConsentInput` (the `acceptConsent` document makes the operations plugin re-declare it); codegen run twice, identical output (md5).
  - `is-consent-exempt-path.ts` keeps bare segment names, not quoted paths, because `login-gates.ratchet.test.ts` forbids a quoted login path outside two files.
  - AC 15 "privacy-content with no settings answer shows the switch off": the panel is drawn only when `personalizationAvailable` is true, which needs an answer, so the fallback is never visible; the change is the one-line `?? false` (no other `personalizationEnabled` default found in `apps/web/src`).
- **Tests that ran (all passed):** `pnpm test` unfiltered through `run-check.ts`: every `web`, `@festgrid/ui`, `domain` and backend task green. The unfiltered run reports 44 failures, all `[infrastructure]` CDK stack tests: they fail on "Missing required environment variables for prod deploy: SUPABASE_URL, FIREBASE_PROJECT_ID, ..." in this sandbox (an environment gap, no infrastructure file is touched by this story); `lib/invariant-sweep.test.ts` alone passes. Touched files run on their own: `is-consent-exempt-path.test.ts`, `consent-gate-store.test.ts`, `consent-gate.test.tsx` (29 cases: exempt paths, signed-out, loading, failed-open, optional box four ways, accept payloads, version mismatch, unhappy paths, sign-out, raised version), `login-content.test.tsx`, `personalization-panel.test.tsx` (dialog, cancel, failed save), `login-prompt-provider.test.tsx`, `auth-session-provider.test.tsx`, `use-record-event-view.test.ts`, `use-discovery-events.test.tsx` (the `null`-after-timeout case now `true`), `privacy/page.test.tsx` (new `lastUpdated`), `confirm-action-dialog.test.tsx` (`confirmDisabled`), and the three suites `src/a11y/consent-screen-wcag-{automated,keyboard,screen-reader}.test.tsx`. `pnpm lint` (incl. `lint:a11y`) and `pnpm build` (`next build`) passed unfiltered, fresh at the end. Web `tsc --noEmit`: 50 errors before and after (all in test files and e2e specs that exist on `master`).
- **Not run here:** the Playwright specs `e2e/consent-screen.spec.ts` and `e2e/personalization-settings.spec.ts` (no browser or stack in this session; they skip without `E2E_AUTH_STORAGE_STATE` and CI/the owner run them), the axe run of the screen in a real browser in light/dark and desktop/phone, 320 px and 200 % zoom checks, and the CI check of the web documents against the deployed schema. The Indonesian wording of the legal text and the strings should get a native read.
- **Legal docs: changed (this story owns the text).** Terms and Privacy, both languages, started from the owner's private draft; `lastUpdated` 2026-12-28 in all four files. `CURRENT_LEGAL_VERSION` stays `1`: no user has accepted a version yet (the seeded fixtures use the constant) and every existing account sees the screen once anyway; a change to the documents after the first real acceptances must decide the constant again (`CLAUDE.md` section 8).
- **Infrastructure docs:** `architecture-diagram.md` and `high-level-overview.md` not changed (no service, queue, Lambda, scraper, host or library added). **`design-artifacts/` is not edited here**: the next `bmad-ux` run records the screen.
- **Docs reconciled:** `frontend-ui.md` (new rule "The consent screen and its gate", flag rule in the Discovery list rule, panel switch-on), PRD 3.24 and AD-76 marked built (server-side enforcement stays planned, `FIND-261227-s2r`), `deferred-work.md` ("Deferred from: Story 17.1a").
- **Preview:** not pushed by this session; the pipeline pushes `claude/p-17.1a-preview` after this step, and the Vercel URL is read from the status of that pushed commit after the push, not guessed. `origin/master` was merged first (already up to date). No `--merge`.

### Follow-up round (2026-12-28): the 15 review patches

- **Order and result:** all 15 `[Review][Patch]` lines are ticked, each with a short note. Only those items and other instances of their causes were touched; no AC, scope or architecture changed. The decision (analytics kept as built) is unchanged, no code touched it.
- **Other instances fixed (same cause):**
  - Patch 2 and 13 (the gate belongs to one account): `reset()` now lives in `discardCache`, so both sign-out and the other-account path use it.
  - Patch 1 (a new text is never accepted unread): the same unticking happens for an accept answer with `termsAccepted: false` (patch 4) and for a changed `legalVersion` however it arrives (derived during render).
  - Patch 3 (a throw after success): `invalidateQueries` has its own `.catch`, so a rejection cannot become an unhandled one.
  - Patch 5 (lost focus): also the version-changed path (focus to the required box).
  - Patch 7 (reduced motion): the shared dialog (so every dialog of the app) and `BlockingLoader`; both files are shared and the change only removes animation under the media query.
  - Patch 8 and 14 (suite hygiene): the unused `dialog` variable also existed in the first screen-reader case; the suites reset the `graphqlClient` mock after each test.
  - Patch 11: the proposed `retryOnMount: false` does not stop the refetch (the observer is not remounted; `enabled` flips). `useConsentStatus` also sets `enabled` false once the cache entry is in error; `retryOnMount: false` stays.
  - Patch 6: the 3 s bound mirrors the Discovery reader's settings wait so a hanging settings read never disables "Continue" for good.
- **Tests that fail without the fix:** `consent-gate.test.tsx` (new "review patches of round 2" block, the mismatch case, the link click case), `consent-gate-store.test.ts`, `consent-error.test.ts`, `auth-session-provider.test.tsx`, the three `src/a11y/consent-screen-*` suites (alert, version notice, Saving, pending group, focus), `blocking-loader.test.tsx`. Patch 10 (lint scope) has no unit test: `pnpm lint:a11y` over the new scope is the check, and it passes. Patch 7's tests check the classes only: jsdom has no `prefers-reduced-motion` layout.
- **Not run in this session:** the Playwright specs and the browser checks (as before); the reduced-motion and no-shift behaviour should be looked at on the Vercel preview.
- **Legal docs: no change** in this round.
- **Commands that ran:** `npx vitest run` on `src/features/consent`, `src/lib/state/consent-gate-store.test.ts`, `src/components/providers`, `src/a11y/consent-screen` (web) and `src/core/blocking-loader` (ui); unfiltered `run-check.ts --kind lint` and `--kind build` passed; the unfiltered `--kind test` hit the runner's 20-minute limit inside `backend:test` (backend untouched by this round; the previous round's unfiltered run was green apart from the sandbox-only CDK env failures), so `--kind test --filter web` and `--filter @festgrid/ui` were run and passed (turbo reused its cache from the full run's web and ui tasks).

### File List

New: `apps/web/src/features/consent/{queries.graphql,mutations.graphql,is-consent-exempt-path.ts(+test),consent-error.ts,use-consent-status.ts,use-accept-consent.ts,adult-confirmation-checkbox.tsx,consent-screen.tsx,consent-gate.tsx,consent-gate.test.tsx}`, `apps/web/src/lib/state/consent-gate-store.ts` (+ test), `apps/web/src/app/[locale]/login/login-content.test.tsx`, `apps/web/src/a11y/consent-screen-{support.tsx,wcag-automated.test.tsx,wcag-keyboard.test.tsx,wcag-screen-reader.test.tsx}`, `apps/web/e2e/consent-screen.spec.ts`.
Modified: `apps/web/src/app/[locale]/layout.tsx`, `login/login-content.tsx`, `settings/privacy/{personalization-panel.tsx,personalization-panel.test.tsx,privacy-content.tsx}`, `app/[locale]/privacy/page.test.tsx`, `components/providers/{auth-session-provider,login-prompt-provider}.tsx` and their tests, `features/history/use-record-event-view.ts` (+ test), `features/settings/use-personalization-controls.ts`, `features/discovery/use-discovery-events.ts` (+ test), `apps/web/src/generated/graphql.ts`, `apps/web/fix-codegen.js`, `apps/web/locales/{en,id}.json`, `apps/web/e2e/personalization-settings.spec.ts`, `apps/web/content/legal/{terms,privacy}.{en,id}.md`, `packages/ui/src/core/confirm-action-dialog{.tsx,.types.ts,.test.tsx}`, `_bmad-output/project-rules/frontend-ui.md`, PRD `prd.md` (3.24), `festgrid-architecture-spine.md` (AD-76), `_bmad-output/implementation-artifacts/deferred-work.md`, this story file, `sprint-status.yaml`.

### Change Log

- 2026-12-28: Addressed code review findings, follow-up round: 15 patch items resolved (`bmad-dev-story`); status `review`.
- 2026-12-28: Story implemented (`bmad-dev-story`): consent screen and gate, 18+ opt-in, Settings confirmation, flag rule, sign-in links, legal text, docs and tests; status `review`.
- 2026-12-28: Story created (`bmad-create-story`) from `epics.md` "Story 17.1a", the Epic 17 readiness report (swept), the owner's decisions file for batch `p-17.1a`, Story 17.1's contract and the owner's private legal draft.
