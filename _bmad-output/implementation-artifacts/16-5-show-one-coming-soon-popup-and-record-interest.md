# Story 16.5: Show one coming-soon popup and record interest

## Story Details

- Epic: 16 (Scout)
- Story ID: 16.5
- Story key: `16-5-show-one-coming-soon-popup-and-record-interest`
- Status: done (part A built and reviewed; part B built, reviewed twice and fixed in batch `s-C20-partb`; the last fix session of 2026-12-27 was not reviewed again, by the owner's decision)
- Process tier: Full (database write, GraphQL schema)
- Slice: C20. **Two pull requests, API first** (contracts 12). **Part A** (batch `s-C20-parta`, second of three stories: 16.4, then the API half of this story, then 16.7) builds Tasks 1 to 6. **Part B** (a later batch, started only after the part A pull request is merged and its `deploy-infrastructure` job is green) builds Tasks 7 to 12. In part A the status after dev and after review is `in-progress`, because Tasks 7 to 12 stay unchecked; the story reaches `review` and `done` only with part B. (Source: `decisions/s-C20-parta.md`, section "Story 16.5".)
- Depends on: 16.1 (done: table `feature_interests`, row level security, `COMING_SOON_FEATURES`, `FeatureInterestChange` and friends exist). Waits for nothing else.
- Used by: 16.6 (its `ScoutFilterChange.interestChange` uses the enum `FeatureInterestChange` this story puts in the GraphQL schema, so this API merges first), 16.8 (the popup for `scout_extra_filter` when the cap refuses), 16.10 (the popup for the add button), 16.11 (the bell hands its own `interest` to the web wrapper and calls `setFeatureInterestRow` from `syncScoutNotificationInterest`).

## Story

As a user,
I want to say that I want an announced feature,
so that I am told when it is ready.

## Acceptance Criteria

Source: `epics.md`, "Story 16.5" (AC 1 to 5, kept in meaning); `scout-shared-contracts.md` 3.2, 4.2, 7 (7.1, 7.2), 8.1, 8.4, 9 and 10; AD-74 rules 1 to 6. Where this file and the contracts differ, the contracts win; a change to a shape is made in the contracts first, in the same pull request. AC 1 to 5 are **part A** (API), AC 6 to 10 are **part B** (web; the owner moved the legal documents, AC 6, to part B at the gate on 2026-12-26).

### Part A: the API

1. **Schema.** A new file `apps/backend/src/schema/feature-interests.graphql` holds exactly the block of contracts 7.1: `enum FeatureInterestChange { CREATED REMOVED UNCHANGED }`, `type FeatureInterestResult { featureId: String! interested: Boolean! change: FeatureInterestChange! }`, `extend type Query { myFeatureInterests: [String!]! }` and `extend type Mutation { setFeatureInterest(featureId: String!, interested: Boolean!): FeatureInterestResult! }`. `featureId` is a `String`, not an enum, so an old client and a new list never break each other (contracts 7.1). No field takes a user id.
2. **`setFeatureInterest`, signed in.** Turning on twice gives `CREATED`, then `UNCHANGED`; turning off when the row exists deletes the row **for real** (a hard `DELETE`, no `deleted_at`, outside AD-8) and gives `REMOVED`; turning off when there is no row gives `UNCHANGED`. The result is `{ featureId, interested, change }`, where `interested` is the value now stored (equal to the argument) and `change` is what happened to the **stored entry**, not to the tap (AD-74 rule 3). The write is one statement (`INSERT ... ON CONFLICT DO NOTHING RETURNING`, or `DELETE ... RETURNING`), so two requests of one user at the same moment cannot double-create or error; no `lockUserRow` and no transaction are needed here.
3. **Refusals.** `requireAuth` is the **first statement** of both resolvers (code `UNAUTHENTICATED` when signed out; the auth-surface ratchet checks this). After it, in this order: an `featureId` that is not `isComingSoonFeatureId` (empty, longer than 64, `toString`, `__proto__`, anything unknown) gives `BAD_USER_INPUT`; the id `scout_filter_notification` gives `BAD_USER_INPUT` too, for `interested` true **and** false, because the bells alone own that entry (AD-74 rule 5; the sync is Story 16.11's). Nothing is written in either refusal. A refusal message is a fixed sentence and never repeats the client's string.
4. **`myFeatureInterests`, signed in.** Returns the caller's entries as a list of feature ids, **only known ids** (`isComingSoonFeatureId`; a stored id a newer or older version does not know is skipped), in a fixed order (`created_at`, then `feature_id`), in one `SELECT`. It includes `scout_filter_notification` when the bell entry exists (the later stories read it). **No user sees another user's entry:** the user id comes only from the session, never from an argument, and a test proves it with two users who hold the same feature id.
5. **No new open endpoint, no data in logs.** Neither field is on `PUBLIC_ROOT_FIELDS` or `OPTIONAL_AUTH_ROOT_FIELDS` (the auth-surface ratchet passes with no change to its lists). The row level security of `feature_interests` (on, no policy) is unchanged and its test row is already there. No log line holds a user id with a feature id. `setFeatureInterestRow(executor, { userId, featureId, interested })` in `apps/backend/src/lib/feature-interests/feature-interest-store.ts` is the **only** writer of the table in this story and the one Story 16.11 reuses inside its own transaction (the executor is `typeof db` or a `DbTransaction`).
6. **Legal documents (part B, with the switch; owner, 2026-12-26).** The app records a new kind of data about a user (which announced feature they asked to hear about, and when). `CLAUDE.md` section 8 therefore applies in the part B pull request, which puts the switch on screen: both documents, both languages, the same sections, `lastUpdated` set in all four files (see Dev Notes, "Legal documents"). The text describes only what is stored: the entry, its purpose (to tell the user when the feature is ready), that turning the switch off deletes it, and that deleting the account removes it.

### Part B: the web (a later batch, after the part A pull request is merged and deployed)

7. **`ComingSoonDialog`** in `packages/ui/src/core/coming-soon-dialog.tsx` (+ `coming-soon-dialog.types.ts`, exported from the `packages/ui` index) takes the props of contracts 8.4. **It cannot be used without `featureId`**: leaving it out is a type error, proved by a `// @ts-expect-error` line in its test. It is presentational: labels, state and callbacks come in as props; no data access, no analytics, no `next-intl`. It shows the title, the description, the PRO badge only when `showProBadge` is true, **one switch** that shows the server's state (`interested`), the line `hintOn` or `hintOff`, and a Close button. A failed save (`interestStatus: 'error'`) leaves the switch on the server value and shows `labels.error` in a live region. A failed read of the list (`interestStatus: 'loadError'`, owner's decision 2026-12-27) disables the switch, shows no value word and puts `labels.loadError` in the same live region; the wrapper never writes a partial list into the cache.
8. **Dialog behaviour of the project** (the pattern of `ConfirmActionDialog`, built on `@radix-ui/react-dialog`): focus moves into the dialog on open (the switch, or the Close button while `interestStatus` is `loading` or `loadError`, because the switch is disabled then and Radix focuses the first enabled control), Tab stays inside, Escape and a click on the overlay close it (`onOpenChange(false)`), focus returns to the element that had it before the dialog opened (and, when that element is gone or was the body, to the `main` landmark, which gets a temporary `tabindex="-1"` that is removed again when focus leaves it, or `document.body` when there is none, without an error; the wrapper hands over the element that had focus when the popup was asked for through the optional prop `returnFocusTo`, so a sign-in popup in between does not lose it; when a save started from the switch ends, focus goes back to the switch if the browser dropped it), the overlay and the content use `OVERLAY_MODAL_Z` (AD-33), the title is `Dialog.Title` and the description `Dialog.Description`. Switch semantics: Radix `role="switch"` with `aria-checked`, the visible label tied to it, the hint in `aria-describedby`, the "On/Off" word is not read twice. While `loading` the switch is disabled with `aria-busy` and shows no guessed value; while `saving` it is disabled and keeps showing the server value (no optimistic flip); 44 px touch height for the row and for Close (the label fills the row's height and width, and the switch has an invisible `after:` target of 44 px height, so the whole row height toggles, not only the 24 px track); the box caps its height (`max-h-[calc(100dvh-2rem)]`) and scrolls inside itself; the error text carries `dark:text-red-400`; text 4.5:1 also when disabled; the dialog and the switch honour `prefers-reduced-motion`.
9. **The web wrapper** `<ComingSoon featureId surface open onOpenChange title description showProBadge interest? />` in `apps/web/src/features/coming-soon/`: **without `interest`** it reads `getMyFeatureInterests` (key `['feature-interests']`, `enabled` only with a session) and writes `setFeatureInterest`; **with `interest`** (`{ interested, status, set(next): Promise<FeatureInterestChange> }`, used by the bell in Story 16.11) the switch shows that source and the wrapper does not touch the network. The wrapper alone sends the three events of contracts 9, each with **exactly** `{ featureId, surface, interestScore }` and no other property, the scores from `COMING_SOON_INTEREST_SCORES`: `coming_soon_opened` once per opening (not per re-render and not per status change), `coming_soon_subscribed` only when the answer is `CREATED`, `coming_soon_unsubscribed` only when it is `REMOVED`. An `UNCHANGED` answer, a failed request and a repeated tap send nothing. A save that is still in flight when the dialog closes finishes, updates the cache and shows no error to a dialog nobody looks at. A signed-out caller of the wrapper gets the sign-in popup through `useRequireSession`/`requestLogin` (the project's one gate) and nothing is sent; a session that ends while the popup is open closes it and raises no sign-in popup. The answer of a save is written into the cache after `cancelQueries` and only when the session user is still the one who tapped.
10. **The `Switch` moves** from `apps/web/src/components/ui/switch.tsx` to `packages/ui/src/core/ui/switch.tsx` (exported from the `packages/ui` index), because a core component cannot import from the app. The old path becomes a one-line re-export, and its three users (`notifications-content.tsx`, `votes/page.tsx`, `onboarding-notification-step.tsx`) **do not change**; their existing tests stay green without an edit. `@radix-ui/react-switch` becomes a dependency of `packages/ui` and `pnpm-lock.yaml` is updated; `overlay-single-copy.ratchet.test.ts` (one installed copy of each overlay module) stays green. **No existing coming-soon message moves to the popup in this story** (AD-74 rule 6): the paused AI filter note and the subscription cap `UpgradeCta` stay as they are, and a source-scan test or the review checks that no file of theirs is edited. The `ComingSoon` namespace exists in `en.json` and `id.json` with the keys of "Translations" below; the two files hold the same keys.

## Tasks / Subtasks

### Part A (API, batch `s-C20-parta`)

- [x] **Task 1: Start from a current master** (AC 1 to 5)
  - [x] `git fetch origin master` and merge `origin/master` into the working branch (merge, never rebase). Read `apps/backend/src/schema/resolvers.ts` around the `Mutation:` and `Query:` objects and `apps/backend/src/lib/auth/context.ts` before editing. Story 16.3 and 15.x also own lines of `resolvers.ts`: add only your own lines (contracts 11).
  - [x] Note the baseline of `pnpm --filter backend test` for the files you touch (the full backend suite has known unrelated failures; record which ones, do not fix them).
- [x] **Task 2: The schema** (AC 1)
  - [x] Create `apps/backend/src/schema/feature-interests.graphql` (the block of AC 1, with a header comment naming Story 16.5, AD-74, and "hard delete, outside AD-8").
  - [x] Run `pnpm --filter backend codegen` and `pnpm --filter web codegen`; commit `apps/backend/src/generated/resolvers-types.ts` and `apps/web/src/generated/graphql.ts` as generated (never edited by hand; on a merge conflict take either side and run codegen again). The web file gains the types only: **no `.graphql` document and no client call in `apps/web`** in part A.
  - [x] Check that `schema-consistency` and `codegen-consistency` tests pass.
- [x] **Task 3: The store** (AC 2, 5)
  - [x] `apps/backend/src/lib/feature-interests/feature-interest-store.ts`: `setFeatureInterestRow(executor, { userId, featureId, interested }): Promise<FeatureInterestChange>` (INSERT ... ON CONFLICT DO NOTHING RETURNING -> `CREATED` when a row came back, else `UNCHANGED`; DELETE ... RETURNING -> `REMOVED` when a row came back, else `UNCHANGED`), and `listFeatureInterestIds(executor, userId): Promise<ComingSoonFeatureId[]>` (one SELECT, ordered, known ids only). Import `DbTransaction` from `../subscriptions/subscription-cap.js` (import it, do not move it). The store does not check the id (the resolver does, with `isComingSoonFeatureId`); a comment says so, and that the bell id is refused by the resolver, not here, because Story 16.11 calls the store with it.
  - [x] `feature-interest-store.test.ts` against the real database (Task 5).
- [x] **Task 4: The resolvers** (AC 2 to 5)
  - [x] In `resolvers.ts` add `Query.myFeatureInterests` and `Mutation.setFeatureInterest`, each only a few lines: `requireAuth(context)` first, then the checks of AC 3, then the store call. A small pure helper `assertSettableFeatureId(featureId)` (in `lib/feature-interests/`, throws `GraphQLError` `BAD_USER_INPUT`) keeps the two refusals testable on their own. Use `authUser.userId`; no argument names a user.
- [x] **Task 5: Tests** (AC 2 to 5; see "Testing Requirements")
  - [x] `lib/feature-interests/feature-interest-store.test.ts` and `schema/feature-interests.test.ts` (yoga plus real database, the pattern of `account-votes.test.ts`), written so the backend row-count ratchet stays green (they delete the users they create; the interest rows go with them by `ON DELETE CASCADE`).
- [x] **Task 6: Infrastructure documentation** (part A; the legal documents moved to part B, Task 7)
  - [x] Leave `apps/web/content/legal/` unchanged in part A; write `Legal docs: no change in part A (owner, 2026-12-26: they change in part B, with the switch)` in the Completion Notes.
  - [x] Add one own section "Feature interests API (Story 16.5)" to `docs/infrastructure/2-backend.md` (the two fields, the one-statement write, the refused ids, `setFeatureInterestRow` as the single writer, no lock) and extend the `feature_interests` line of `docs/infrastructure/3-database.md` ("Written by Story 16.5 through `setFeatureInterestRow`"); fix its sentence "no GraphQL field ... ships with them" only if it is now wrong. The architecture diagram and `high-level-overview.md` need no change (no service, queue, Lambda or library is added); state that in the Completion Notes.
  - [x] Verify: `pnpm --filter backend lint`, `pnpm --filter backend build` (`tsc`) and the named tests; `git diff --stat origin/master` lists only this story's files.

### Part B (web, batch `s-C20-partb`)

- [x] **Task 7: Start from a deployed API** (AC 6 to 10)
  - [x] Legal documents (AC 6): update `apps/web/content/legal/{terms,privacy}.{en,id}.md` as in Dev Notes "Legal documents", `lastUpdated` in all four files, in the part B pull request.
  - [x] Merge `origin/master`; confirm the part A pull request is merged and its `deploy-infrastructure` job is green before any call to the fields.
- [x] **Task 8: Move the `Switch`** (AC 10)
  - [x] Create `packages/ui/src/core/ui/switch.tsx` (same classes, `cn` from `../../lib/utils`), export it from `packages/ui/src/index.ts`, add `@radix-ui/react-switch` (the version `apps/web` uses) to `packages/ui/package.json`, run `pnpm install`, commit the lock file; make `apps/web/src/components/ui/switch.tsx` a re-export. Run the tests of the three users unchanged and `overlay-single-copy.ratchet.test.ts`.
- [x] **Task 9: `ComingSoonDialog`** (AC 7, 8)
  - [x] `packages/ui/src/core/coming-soon-dialog.tsx` and `.types.ts` (props of contracts 8.4, plus `className?`), export both from the index; add it to the three accessibility suites (`wcag-automated`, `wcag-keyboard`, `wcag-screen-reader` under `packages/ui/src/a11y`) the way the other dialogs are; `ph-no-capture` on the content.
- [x] **Task 10: Documents and the wrapper** (AC 9)
  - [x] `apps/web/src/features/coming-soon/feature-interests.graphql` (`getMyFeatureInterests`, `setFeatureInterest`), codegen, the wrapper component, a hook for the two calls, the analytics function file (one place that calls `capturePostHogEvent`), the `['feature-interests']` query key, the `interest?` override type.
- [x] **Task 11: Translations** (AC 10)
  - [x] `ComingSoon` in `en.json` and `id.json` (see "Translations").
- [x] **Task 12: Verify** (AC 7 to 10)
  - [x] `pnpm --filter @festgrid/ui test` and `lint`, `pnpm --filter web test`, `lint` and `build`. No `-preview` branch is needed (CLAUDE.md section 7): no page mounts the popup yet, so there is nothing to look at on a Vercel preview; the unit and accessibility tests are the check. Say so in the Completion Notes.

## Dev Notes

### Planned-changes block and read-before-edit list

- Read before editing: `_bmad-output/project-context.md`, `_bmad-output/project-rules/backend-database.md` and `security.md` (part A: `apps/backend`, `packages/database`), `frontend-ui.md` (part B: `apps/web`, `packages/ui`, `packages/analytics`) and `testing.md`.
- The Epic 11 and 12 block is **not** in play: this story touches none of extraction, schedules, the list query, the event card, registration, outbound links or geocoding. `resolvers.ts` is shared: add only the two new resolvers.
- PRD: Section 3.23 (FR164, FR165: "Shared Coming-Soon Popup and Two-Stage Tracking") and 4.26 (`FeatureInterest`). Spine: AD-74 rules 1 to 6, AD-33 (overlay tiers), AD-5 (analytics), AD-6 (i18n). UX: `_bmad-output/planning-artifacts/ux-designs/ux-festgrid-2026-12-25/EXPERIENCE.md`, "Shared coming-soon component", and the mockup `mockups/03-menu-desktop-coming-soon.png` (right frame: PRO badge top left, close X top right, title, one sentence, a bordered row "label ... Mati [switch]", one hint line, a full-width "Tutup" button). That EXPERIENCE.md is a proposal; the PRD and contracts are the rule.
- Decisions (owner, 2026-12-25 and 2026-12-26, `decisions/s-C20-parta.md`): the contracts' conventions come first; the defaults of contracts 13 are accepted; the repository is public (no real post URLs, names, keys or database URLs in any committed file or pull request text; fixtures are fictional). **This batch builds the API half only**: `ComingSoonDialog`, the web wrapper and its analytics events, the `Switch` move, translations and any client call or new `.graphql` document in `apps/web` stay unchecked tasks for part B; the regenerated committed types file is allowed.

### Current code state, what this story changes, what must be preserved

- `packages/database/schema.ts`, `featureInterests` (READ ONLY, Story 16.1): `user_id uuid` (FK `users`, cascade), `feature_id text` (CHECK length 1 to 64), `created_at timestamptz default now()`, primary key `(user_id, feature_id)`; row level security on, no policy, in migration `0115_good_masked_marvel`. **No migration in this story**; a story that thinks it must stops and asks (contracts 3).
- `packages/shared-types/src/coming-soon.ts` (READ ONLY, 16.1): `COMING_SOON_FEATURES`, `isComingSoonFeatureId` (a Set lookup, so `toString` is not an id), `COMING_SOON_SURFACES`, `COMING_SOON_INTEREST_SCORES`, `FEATURE_INTEREST_CHANGES`, `FeatureInterestChange`. Import them; write no second list.
- `apps/backend/src/schema/resolvers.ts` (UPDATE, shared): `Mutation:` starts near line 524 and `Query:` near 3151 (line numbers drift: search for the object). Resolvers use `requireAuth(context)` which returns `{ userId, role }`, throw `GraphQLError` with `extensions.code`, and are checked by `auth-surface.ratchet.test.ts` (guard first, before any `await`, no argument that names the user). **Changes:** two resolvers. **Preserve:** every other resolver and the ratchet's lists.
- `apps/backend/src/lib/subscriptions/subscription-cap.ts` (READ ONLY): exports `DbTransaction`, `lockUserRow`. Not used for locking here; only the type is imported.
- `apps/backend/src/db/row-level-security.test.ts` (READ ONLY): already lists `feature_interests` with a seeded row.
- `apps/backend/src/generated/resolvers-types.ts`, `apps/web/src/generated/graphql.ts` (UPDATE by codegen only).
- `apps/web/content/legal/*.md` (UPDATE), `docs/infrastructure/2-backend.md` and `3-database.md` (UPDATE).
- Part B files (read in batch `s-C20-partb`): `packages/ui/src/core/confirm-action-dialog.tsx` (the dialog pattern: capture the opener's focus, restore it in `onCloseAutoFocus`, `OVERLAY_MODAL_Z`), `upgrade-cta.tsx` (callbacks, no analytics inside), `apps/web/src/features/subscriptions/SubscriptionCapNoticeConnected.tsx` and `subscription-cap-analytics.ts` (the connected-wrapper and one-file-for-`capturePostHogEvent` pattern), `apps/web/src/components/ui/switch.tsx` and its three users.

### The store, step by step

1. `setFeatureInterestRow`, `interested: true`: `executor.insert(featureInterests).values({ userId, featureId }).onConflictDoNothing().returning({ featureId })`. `returning()` is empty on a conflict, which is exactly the `UNCHANGED` case (unlike `getOrCreateUserSettings`, which needs a no-op update to get a row back; do not copy that here).
2. `interested: false`: `executor.delete(featureInterests).where(and(eq(userId), eq(featureId))).returning({ featureId })`; a row back is `REMOVED`, none is `UNCHANGED`.
3. `listFeatureInterestIds`: `select featureId ... where userId = ? order by createdAt, featureId`, then `.filter(isComingSoonFeatureId)`. One statement (the project allows at most three queries in flight on `db`; here it is one).
4. The resolver result: `{ featureId, interested, change }`. No re-read after the write.

### Deferred finding this story answers (cap and retention of `feature_interests`)

`deferred-work.md` (review of slice C19, round 2; backlog `FIND-261225-b56`) asked the writer story to decide a database cap on rows per user and a retention rule. **Decision proposed here (approve at the gate):** no database cap and no sweep. Every writer checks the closed list, so a user holds at most one row per id of `COMING_SOON_FEATURES` (two today); an entry is kept until the user turns the switch off (hard delete) or the account is deleted (`ON DELETE CASCADE`); this is what the privacy text says. The row is **not promoted** by this story (it also names items of other stories); the Completion Notes say that this item is answered.

### Architecture & UX Gate Findings

- **Source of the gates:** `epic-readiness/epic-16-readiness.md` exists and is `swept: true` (2026-12-25), so Gate 1 and Gate 3 were not re-run. This story is the answer to **G1-2** (two pull requests, API first, because a push to `master` deploys the web before the API) and **G3-2** (the popup belongs in `packages/ui/src/core`, the only `Switch` lives in `apps/web`: AC 10 moves it). No prerequisite story was listed for 16.5.
- **Lightweight guard (anything outside the sweep?):** the story adds no external service, queue, Lambda, schedule, library other than `@radix-ui/react-switch` in `packages/ui` (already installed for `apps/web`, so no new package version enters the lock file), table, environment variable or infrastructure. It does not touch the three-queue pipeline or the AI Gateway. **No gap found.**
- **Gate 2 (UI complexity and reusability), run 2026-12-26** by Freya's lens on the web half (items: dialog, `Switch` move, wrapper, translations): **GATE 2: NO GAP.** The dialog is one presentational component that copies `ConfirmActionDialog`; the `Switch` move is a 30-line pure move done as the first task of part B; the wrapper is small (two documents, one query key, three events), and its `interest?` override is a plain typed prop that Story 16.11 reuses, not a separate hook story. Its five accessibility points are written into AC 8 and AC 9 (switch semantics, loading and saving states, a persistent live region for the error, focus in and out including a vanished opener, reduced motion and event exactness, including a save still in flight when the dialog closes).
- **No new prerequisite story, no `sprint-status.yaml` entry and no `epics.md` section was added.**
- **Infrastructure shard check** (`docs/infrastructure/index.md`): `2-backend.md` and `3-database.md` get a section line each (Task 6); no queue, Lambda, EventBridge or API Gateway change; `architecture-diagram.md` and `high-level-overview.md` are unchanged. **Cloud or external service setup:** none, `SETUP_WALKTHROUGH.md` is not touched.
- **Merge order:** part A before Story 16.6 (it uses `FeatureInterestChange`, contracts 7.1) and before part B; part B before 16.8, 16.10, 16.11 use the popup.

### Data Type Compatibility & Migration Requirements

- **Compatibility finding: no mismatch, no migration.** Alignment points the code must keep:

| Thing | Database | TypeScript | GraphQL |
|---|---|---|---|
| feature id | `text`, CHECK length 1 to 64 | `ComingSoonFeatureId` (closed list) | `String` (checked by the resolver with `isComingSoonFeatureId`, so an old client and a new list do not break each other) |
| change | none (derived from `RETURNING`) | `FeatureInterestChange` (`'CREATED' \| 'REMOVED' \| 'UNCHANGED'`) | enum `FeatureInterestChange`, the same three strings; generated as a string union in the backend and a TypeScript enum in the web (not assignable to the union; part B maps it in one place) |
| interested | row exists or not | `boolean` | `Boolean!` |
| created_at | `timestamptz` | `Date` (not returned) | not exposed |

- **Required DB migration changes:** none (the table, its CHECK and its RLS are Story 16.1's). **Required TypeScript changes:** the new store and resolvers, the regenerated types. **Backward compatibility and rollout:** purely additive; no existing field changes; the new fields exist before any client calls them, which is why the API merges first. A later version that adds a feature id to `COMING_SOON_FEATURES` needs no migration and no schema change.
- **Verification checks:** the real-database tests of Task 5; `codegen-consistency` and `schema-consistency`; the unchanged row level security test.

### State management and async loaders (part B)

- **State categories:** the stored interest is **Server State (React Query)** (`['feature-interests']`, `enabled: !!session`, updated from the mutation answer; no optimistic flip). Whether the popup is open is local component state of the caller (like the other dialogs). **No URL State (nuqs)** and **no Client Global State (zustand)**: nothing about the popup goes into the URL (AD-73 rule 10 forbids filter content there, and the popup has none to put).
- **Loader category: Non-Blocking.** Reading the stored state shows the dialog with a disabled, `aria-busy` switch and no guessed value; saving disables the switch and keeps the server value until the answer arrives. A failed read (`loadError`, owner's decision 2026-12-27) also leaves the switch disabled, with no value word and its own text; first focus is then the Close button, as while `loading`, and no partial list is written into the cache. No full-screen overlay: this is not a critical mutation.
- Part A has no state and no loader (a server API).

### Analytics (AD-5), part B only

Three events, sent only by the web wrapper, each with exactly these three properties and nothing else (never a keyword, a filter's contents, a place, a position or a user id in the payload):

| Event | Properties | When |
|---|---|---|
| `coming_soon_opened` | `{ featureId, surface, interestScore: 1 }` | once per opening |
| `coming_soon_subscribed` | `{ featureId, surface, interestScore: 5 }` | the mutation answered `CREATED` |
| `coming_soon_unsubscribed` | `{ featureId, surface, interestScore: -5 }` | the mutation answered `REMOVED` |

`surface` is one of `COMING_SOON_SURFACES` (`scout_add_filter`, `scout_filter_row`, `scout_filter_editor`). Scores come from `COMING_SOON_INTEREST_SCORES`, never a literal. A bell caller (16.11) sends `unsubscribed` also for a delete of a filter that answers `REMOVED` and `subscribed` for a restore that answers `CREATED`, through the same wrapper function; this story builds the function, not those callers.

### Translations (AD-6), part B only

Namespace `ComingSoon` in `apps/web/locales/en.json` **and** `id.json` (always both, same keys): `proBadge`, `switchLabel`, `switchOn`, `switchOff`, `hintOn`, `hintOff`, `error`, `loadError` (owner's decision 2026-12-27: "Could not load your choice. Close this and open it again." / "Gagal memuat pilihanmu. Tutup lalu buka lagi.", written by the developer), `close`, and per feature `features.scout_extra_filter.title`, `features.scout_extra_filter.description`, `features.scout_filter_notification.title`, `features.scout_filter_notification.description`. A test lists `COMING_SOON_FEATURES` and fails when a feature has no title and description in both files (a new feature id must bring its text). Indonesian values taken from the approved mockup where it shows them: switch label "Kabari saya kalau sudah jadi", off word "Mati", hint "Nyalakan kalau kamu mau dikabari.", close "Tutup", PRO "PRO", title for the bell "Notifikasi filter segera hadir", description "Kamu bisa diberi tahu saat ada acara baru yang cocok dengan filtermu." The English text says "Tell me when it is ready" for the switch. The `scout_extra_filter` text is written by the developer in the same register and flagged in the Completion Notes for the owner to review (nothing mounts it until Story 16.8).

### Legal documents (`CLAUDE.md` section 8)

- **Trigger that applies:** a new table holding data about users (`feature_interests`, written once the switch of part B is on screen) and a new use of user data (telling the user when a feature is ready). The owner decided on 2026-12-26 that the documents change in part B, with the switch.
- **What to change:** in `privacy.{en,id}.md`, section 1 ("Data you give us", the bullet "Your choices and activity"): add that when you ask to be told when an announced feature is ready, we store which feature and when; section 4 ("Why we use data"): to tell you when that feature is ready; section 7 ("How long we keep data"): kept until you turn the switch off (then it is deleted) or your account is deleted. In `terms.{en,id}.md` change nothing unless a rule there needs it (the switch is not a promise that the feature will be built; add that sentence only if the Terms already speak about announced features, otherwise leave it out and say so). Same sections in both languages, `lastUpdated` set to the date of the change in all four files, the Indonesian text prevails.
- **Describe only what is built:** the text says "asks to be told"; it does not mention notifications being sent (none exist), the Scout page, filters or the bell (not built). Part B re-checks the documents: analytics events that carry only a feature id, a surface and a score need no new text if the existing PostHog wording covers "actions"; record the result either way.
- **Completion Notes** state what was changed, or why a document was left alone.

### Package boundaries

- **Reusable component:** `ComingSoonDialog` and the moved `Switch` are created in **`packages/ui`** (`core`, presentational, no `next-intl`, no analytics, no data access). The web wrapper, queries, analytics and translations are `apps/web`.
- **Reusable function or mechanism:** the closed list, the type guard and the scores are already in `packages/shared-types` (16.1). The store is database-coupled (Drizzle), so it lives in **`apps/backend`**, not `packages/domain`: `packages/domain` stays free of ORM and Node-only code (the store is not a pure mechanism, and only the backend writes the table). No Gate 3 "backend-only domain" note is needed.
- **Dependency rules:** react-query only in `apps/web` (the wrapper); `zod` and `ajv`, Firebase, Playwright, zustand, nuqs are not touched; `@radix-ui/react-switch` is a UI primitive and may live in `packages/ui` and `apps/web` (the old file re-exports from the subpath `@festgrid/ui/switch`, so `apps/web` keeps its dependency until a later cleanup removes it).
- **Schema changes:** none (so the "Drizzle-kit generated migration" rule does not apply; if a migration seems needed, stop and ask).
- **Query DSL rule (AD-1, AD-2):** this story retrieves no event collection, so no condition is built and no endpoint is added; `myFeatureInterests` returns ids of a user's own entries, not events.

### Previous story intelligence

- **Story 16.1 (done)** created the table, the shared types and the closed lists; its Completion Notes say the legal documents change "when data is first stored", which is this story. Its review rounds were mostly about tests that checked one side of a comparison: here compare both directions (a refused call writes nothing **and** a row-count read proves it; a known id is returned **and** an unknown stored id is skipped).
- **Story 16.4 (done, same batch)** is the style reference of this file and shows the pipeline's records (decisions file, `sprint-status.yaml`, `deferred-work.md`). It touched only `packages/domain` and one `ai-event-filters` ratchet; nothing in it overlaps this story's files.
- **Story 16.2 (done)** and the Epic 15 API stories show the backend test style for a user-owned write: yoga with a mocked `context.user`, real database, `enableQueryDebug`/`getExecutedQueryCount` for a query-count assertion (`event-merges.test.ts`).
- Test style: backend `node:test` with `tsx`, files next to the code; web and `packages/ui` Vitest with Testing Library and `msw`; fixtures use fictional names only.

### Git intelligence

`origin/master` is at `3cee083` (merge of PR 488, the status checkpoint of Story 16.4) when this story was created; the branch head is `9995add` (Story 16.4 done). The recent commits touch `packages/domain/src/scout` and the pipeline records only; `resolvers.ts` and `apps/web` were last changed by the Epic 15 and slice C15/C19 merges, so merge `origin/master` first (Task 1).

### Latest technical information

No new library or version in part A. Drizzle's `onConflictDoNothing().returning()` returns an empty array on a conflict (documented behaviour; the user-settings file's comment says the same). Part B uses `@radix-ui/react-dialog` (already a dependency of `packages/ui`) and `@radix-ui/react-switch` at the version `apps/web` already has (`^1.3.7`), so the lock file gets one new importer entry and no new package version; check `overlay-single-copy.ratchet.test.ts` after `pnpm install`. Radix `Switch` renders a `button role="switch"` with `aria-checked`; a controlled `checked` plus `disabled` while saving gives the "no optimistic flip" behaviour without extra code.

### Project Structure Notes

- New (part A): `apps/backend/src/schema/feature-interests.graphql`, `apps/backend/src/lib/feature-interests/{feature-interest-store,assert-settable-feature-id}.ts` with `*.test.ts`, `apps/backend/src/schema/feature-interests.test.ts`. Names kebab-case (contracts 1).
- New (part B): `packages/ui/src/core/coming-soon-dialog.tsx`, `coming-soon-dialog.types.ts`, `coming-soon-dialog.test.tsx`, `packages/ui/src/core/ui/switch.tsx` (+ test), `apps/web/src/features/coming-soon/{feature-interests.graphql, ComingSoon.tsx, use-feature-interest.ts, coming-soon-analytics.ts}` with tests.
- Updated: `apps/backend/src/schema/resolvers.ts` (two resolvers), the two generated files, two infrastructure docs; part B: four legal files, `packages/ui/src/index.ts`, `packages/ui/package.json`, `pnpm-lock.yaml`, `apps/web/src/components/ui/switch.tsx`, `en.json`, `id.json`, the three `a11y` suites.
- Conflicts or variances: none. The contracts place the documents in `features/coming-soon/` (8.1), not `features/scout/`.

### References

- [Source: `_bmad-output/planning-artifacts/epics.md`, "Epic 16 (Scout)" and "Story 16.5"; "Story 16.6", "16.8", "16.10", "16.11" (callers)]
- [Source: `_bmad-output/planning-artifacts/scout-shared-contracts.md`, sections 1, 2, 3.2, 4.2, 7.1, 7.2, 8.1, 8.4, 9, 10, 11, 12, 13]
- [Source: `_bmad-output/planning-artifacts/festgrid-architecture-spine.md`, AD-74 (rules 1 to 6), AD-33, AD-5, AD-6, AD-7 (auth surface)]
- [Source: `_bmad-output/planning-artifacts/epic-readiness/epic-16-readiness.md`, G1-2, G1-3, G3-2]
- [Source: PRD `prd.md`, 3.23 (FR164, FR165), 4.26]
- [Source: `_bmad-output/planning-artifacts/ux-designs/ux-festgrid-2026-12-25/EXPERIENCE.md` and `mockups/03-menu-desktop-coming-soon.png`]
- [Source: `_bmad-output/project-context.md`; `_bmad-output/project-rules/backend-database.md`, `security.md`, `frontend-ui.md`, `testing.md`]
- [Source: `apps/backend/src/schema/auth-surface.ratchet.test.ts`; `apps/backend/src/lib/subscriptions/subscription-cap.ts`; `packages/ui/src/core/confirm-action-dialog.tsx`; `apps/web/src/features/subscriptions/`]
- [Source: `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C20-parta.md` (owner, 2026-12-26)]
- [Source: `_bmad-output/implementation-artifacts/16-1-fix-the-scout-data-structure-tables-and-shared-types.md`, `16-4-turn-saved-filters-into-one-safe-condition.md`]

## Global Rules References

- [x] `_bmad-output/project-context.md` and the area files `project-rules/backend-database.md`, `security.md` (part A), `frontend-ui.md` (part B), `testing.md`
- [x] `_bmad-output/planning-artifacts/story-content-structure.md` (section order, status vocabulary)
- [x] Architecture spine `festgrid-architecture-spine.md`: AD-74, AD-7, AD-33, AD-5, AD-6; AD-3 (no schema change)
- [x] `_bmad-output/planning-artifacts/scout-shared-contracts.md` sections 1, 2, 3.2, 4.2, 7, 8.1, 8.4, 9, 10, 11, 12
- [x] Infrastructure docs: `docs/infrastructure/index.md`, `2-backend.md`, `3-database.md`

## Implementation Plan (Rule-Compliant)

### File Change Plan

Part A:
- `apps/backend/src/schema/feature-interests.graphql` (new)
- `apps/backend/src/lib/feature-interests/feature-interest-store.ts`, `assert-settable-feature-id.ts` and tests (new)
- `apps/backend/src/schema/feature-interests.test.ts` (new)
- `apps/backend/src/schema/resolvers.ts` (two resolvers)
- `apps/backend/src/generated/resolvers-types.ts`, `apps/web/src/generated/graphql.ts` (codegen)
- `apps/web/content/legal/terms.{en,id}.md`, `privacy.{en,id}.md` (part B, as Dev Notes decide)
- `docs/infrastructure/2-backend.md`, `3-database.md`
- Not touched: `packages/database` (no migration), `packages/shared-types`, `packages/domain`, `packages/ui`, `apps/web/src` apart from the generated file, locale files, `ci.yml`, `apps/infrastructure`, the contracts, `epics.md`.

Part B (later):
- `packages/ui/src/core/coming-soon-dialog.tsx`, `.types.ts`, `.test.tsx`; `packages/ui/src/core/ui/switch.tsx` and test; `packages/ui/src/index.ts`; `packages/ui/package.json`; `pnpm-lock.yaml`; the three `a11y` suites
- `apps/web/src/components/ui/switch.tsx` (re-export); `apps/web/src/features/coming-soon/*`; `apps/web/locales/en.json`, `id.json`; regenerated `apps/web/src/generated/graphql.ts`

### Rule Mapping

- AD-74 rule 1 (closed list, required `featureId`, server refuses unknown) -> AC 3, AC 7; `isComingSoonFeatureId`.
- AD-74 rule 2 (presentational dialog, one switch showing the server state, AD-33 tier) -> AC 7, 8.
- AD-74 rule 3 (tracking follows the stored entry; `CREATED`/`REMOVED`/`UNCHANGED`) -> AC 2, AC 9.
- AD-74 rule 4 (hard delete, RLS on with no policy, `requireAuth` on every field) -> AC 2, 3, 5.
- AD-74 rule 5 (the bells own `scout_filter_notification`; the general mutation refuses it) -> AC 3; the sync itself is Story 16.11.
- AD-74 rule 6 (existing messages move only in their own story) -> AC 10.
- AD-7 (auth surface: guard first, no user argument) -> AC 3, 4, 5.
- Contracts 7.2 (`setFeatureInterestRow` signature) -> Task 3. Contracts 9 -> AC 9. Contracts 10 -> AC 10.
- Backend rule "one connection, never four queries in flight" -> every path here is one statement.
- Persistent rules: reusable UI in `packages/ui`; analytics events listed; locale keys listed; state and loader categories stated; no schema change; docs updated.

### Verification Plan

- Part A, from the repository root: `pnpm --filter backend codegen` and `pnpm --filter web codegen` (no diff after a second run), `pnpm --filter backend test` for the new files, then `pnpm --filter backend test` as a whole (record failures that are not yours), the row-count ratchet on a seeded database for the two new test files (`npx tsx scripts/run-tests-with-row-count-ratchet.ts <file>` from `apps/backend`), `pnpm --filter backend lint`, `pnpm --filter backend build`, `pnpm --filter web build` (the generated file is type-checked there).
- Boundary proof: `git diff --stat origin/master` lists only the files of the File List.
- Part B: `pnpm --filter @festgrid/ui test` and `lint`, `pnpm --filter web test`, `lint` and `build`, the three `a11y` suites, the ratchet `overlay-single-copy.ratchet.test.ts`, and the unchanged tests of the three `Switch` users.

## Pre-Coding Approval Gate

State: **approved** (2026-12-26, by delegate: decider; source `decisions/s-C20-parta.md`, section "Story 16.5"). All nine choices below stand, including choice 9 (no cap, no sweep) and choice 5 (legal documents in part B), which the owner answered at the gate.

- [x] Scope confirmation: part A = AC 1 to 5 (schema, store, two resolvers, tests, infrastructure docs, regenerated types); part B = AC 6 to 10 (later batch, legal documents included). No migration, no `packages/domain` change, no client call in `apps/web` in part A.
- [x] Architecture and boundary confirmation: names and signatures exactly as contracts 7.1 and 7.2; `featureId` a `String` checked by the resolver; one-statement write, no lock; the store in `apps/backend`; dialog and `Switch` in `packages/ui`; wrapper, queries, analytics and translations in `apps/web`.
- [x] Testing plan confirmation: the real-database tests of "Testing Requirements", the auth-surface ratchet unchanged, the row-count ratchet green, the part B component, accessibility and analytics-exactness tests.
- [x] Choices that go beyond the epic's wording, each with its source:
  1. **`interested` in the result is the stored value** (equal to the argument), and `change` describes the entry. Source: contracts 7.1 (`FeatureInterestResult`), AD-74 rule 3.
  2. **Refusal order: sign-in, then unknown id, then the bell id; a refusal repeats no client text and writes nothing.** Source: contracts 7.1 error table; AD-74 rule 5; the "no data in messages" rule of the contracts.
  3. **`myFeatureInterests` skips stored ids it does not know and is ordered** (`created_at`, `feature_id`). Source: contracts 7.1 ("returns only known ids"); the order is added for stable tests and stable UI.
  4. **No lock and no transaction for `setFeatureInterest`** (one atomic statement); the lock of AD-73 rule 7 belongs to the bell sync (Story 16.11). Source: contracts 7.2.
  5. **The legal documents are updated in part B**, with the switch, because they never describe a control the app does not offer. Source: owner, 2026-12-26 (gate question of the root session). Part A changes no legal file.
  6. **The regenerated `apps/web/src/generated/graphql.ts` is committed in part A** (new types only, no document). Source: the batch decisions file.
  7. **The `Switch` move needs `@radix-ui/react-switch` in `packages/ui`** and a lock file change; the old file stays as a re-export. Source: epics AC 4, readiness G3-2.
  8. **A save still in flight when the dialog closes completes silently.** Source: Gate 2 finding.
  9. **No database cap and no sweep for `feature_interests`**; retention is "until switched off or the account is deleted". Source: the deferred finding above; the closed list bounds the rows.
- [x] Explicit approval state: approved (see State above)
- [x] Gate 1/2/3 prerequisites confirmed done or gap accepted: the epic sweep (`epic-16-readiness.md`, swept) found no prerequisite story for 16.5 (it answers G1-2 and G3-2); Gate 2 ran for the web half and found no gap. Confirm only that no gap was found.

## Testing Requirements

- [x] Backend tests, real database (part A, done) (the project's testing trophy; the 100% rule is for `packages/domain` only, and this story changes none):
  - Store: `true` twice gives `CREATED` then `UNCHANGED`; `false` gives `REMOVED` then `UNCHANGED`; the row is really gone (a `SELECT` finds nothing); two users with the same feature id do not touch each other; works with `db` and inside `db.transaction`; `listFeatureInterestIds` is ordered, known-only (insert a raw row with an unknown id, it is skipped) and returns the bell id when present.
  - Resolvers (yoga, the pattern of `account-votes.test.ts`): signed out gives `UNAUTHENTICATED` for both fields and writes nothing; unknown ids (`''`, 65 characters, `toString`, `__proto__`, `unknown_feature`) give `BAD_USER_INPUT` and write nothing (row count unchanged); `scout_filter_notification` gives `BAD_USER_INPUT` for `true` and `false`, writes nothing and removes nothing (seed the row directly, call with `false`, the row is still there); the refusal message does not contain the sent string; two users each see only their own list; the schema holds no argument that names a user (introspect `setFeatureInterest` args are exactly `featureId` and `interested`); a call with `interested: true` for each id of `COMING_SOON_FEATURES` that is allowed works.
  - Query count: `setFeatureInterest` and `myFeatureInterests` each run one statement (`enableQueryDebug`, `getExecutedQueryCount`).
  - Two simultaneous `setFeatureInterest(true)` calls of one user give exactly one `CREATED` and one `UNCHANGED`, no error.
  - Unchanged and green: `auth-surface.ratchet.test.ts` (no allowlist edit), `row-level-security.test.ts`, `schema-consistency`, `codegen-consistency`, the row-count ratchet (tests delete the users they create).
- [x] Part B tests (batch `s-C20-partb`, done): `ComingSoonDialog` (type error without `featureId`; renders title, description, PRO badge only when asked; one `role="switch"` with `aria-checked` equal to `interested`; disabled and `aria-busy` while `loading`; disabled with the server value while `saving`; error text in a live region that exists before the text; focus in, trapped, Escape, overlay click, focus back to the opener, to `returnFocusTo` and to the `main` landmark when it vanished; `loadError`; the three `a11y` suites); the wrapper with `msw` (opened once per opening across re-renders and status changes; `subscribed` only on `CREATED`; `unsubscribed` only on `REMOVED`; nothing on `UNCHANGED`, on a failed request or on a repeated tap; payload keys exactly `featureId`, `surface`, `interestScore`; the `interest` override does no network call; a failed save puts the switch back and shows the error; a save in flight at close completes silently; signed-out goes to the sign-in popup and sends nothing); the translations test (both files, every feature, same keys); the three `Switch` users' tests unchanged.
- [x] E2E (Playwright): none in part A (no screen). Part B: none required; the first end-to-end path that opens the popup is Story 16.8 or 16.10. Say so in the Completion Notes.
- [x] Time in tests: no test reads the real clock for an exact value (`created_at` is never asserted to a value).

## Deliverables Checklist

- [x] Part A: `feature-interests.graphql`, store, two resolvers, tests, regenerated types, `Legal docs: no change in part A` with the reason, infrastructure docs
- [x] Part A: `pnpm --filter backend lint`, `build` and the named tests pass; the row-count ratchet is green for the new files; codegen leaves no diff
- [x] Part B: `ComingSoonDialog`, the moved `Switch`, the wrapper with its three events, translations, tests, accessibility suites
- [x] Completion Notes record: the pre-coding choices as approved, the commands run with results (failures that are not this story's named), the legal documents decision, that the architecture diagram needed no change, and that no E2E applies yet

## Out of Scope

- The bell, `syncScoutNotificationInterest`, `ScoutFilterChange.interestChange` other than `UNCHANGED` and any `scout_filter_notification` write: Stories 16.6 and 16.11. This story only refuses that id in the general mutation.
- The surfaces that open the popup (the add button, the cap refusal, the bell): Stories 16.8, 16.10, 16.11.
- Moving the paused AI filter note or the subscription cap `UpgradeCta` to the popup (AD-74 rule 6): their own stories; the cap's event names stay.
- Any notification, email or push sent to an interested user; an export or admin view of the entries ("analytics is not a contact list" is satisfied by storing them; reading them is a later need).
- A migration, a new table or column, an environment variable, CDK or `ci.yml` change.
- No gate found a deferred item, so there is no prerequisite story key.

## Definition of Done

- [x] AC satisfaction (AC 1 to 5 with part A, AC 6 to 10 with part B)
- [x] Required tests passing (part A backend files; part B dialog, wrapper, translations, `Switch` and accessibility suites)
- [x] Lint and type checks passing for the touched packages
- [x] Accessibility: part B, WCAG 2.2 AA suites of `packages/ui` include the dialog (focus, switch semantics, live region, contrast, reduced motion); part A: not applicable
- [x] Legal docs (part A): checked against `CLAUDE.md` section 8; part A changes no legal file (owner, 2026-12-26); part B updates the four files (Dev Notes)
- [x] Architecture diagram: `Architecture diagram: no change` stated (no service, queue, Lambda, scraper, database, host or major library added)

## Completion Status

- [x] Implementation complete. Part A (Tasks 1 to 6, AC 1 to 5) and part B (Tasks 7 to 12, AC 6 to 10) are built and verified. The story is `done`; the owner closed it after the second review of part B with one last fix session and no further story review. The Pre-Coding Approval Gate is approved.

Ultimate context engine analysis completed - comprehensive developer guide created.

### Review Findings

Code review of part A (2026-12-26, commit `7cd50af`; Blind Hunter, Edge Case Hunter, Acceptance Auditor). 0 decision-needed, 0 patch, 5 deferred, 9 dismissed. The Acceptance Auditor found no violation of AC 1 to 5.

- [x] [Review][Defer] A stored id that leaves the closed list can never be removed by the user [feature-interest-store.ts, assert-settable-feature-id.ts] — deferred, follows contracts 7.1 and choice 9
- [x] [Review][Defer] "Only writer" of `feature_interests` has no ratchet [feature-interest-store.ts] — deferred to Story 16.11
- [x] [Review][Defer] No per-user throttle on toggling; analytics scores can be inflated [resolvers.ts] — deferred to part B
- [x] [Review][Defer] Concurrency and query-count tests are weaker than their titles (`max: 1`, mocked context) [feature-interests.test.ts] — deferred
- [x] [Review][Defer] A session for a deleted user gives a generic error on the foreign key [resolvers.ts] — deferred, same as other user-owned writes

Dismissed: legal documents (owner moved them to part B, 2026-12-26), local `BELL_FEATURE_ID` constant, no `LIMIT` on a closed-list read, `interested` echoed from the argument (the contract says so), generated-types and docs remarks, large `resolvers.ts`, test casts. Status stays `in-progress` (owner's batch decision: part B remains).

#### Part B review (2026-12-27, diff `origin/master...HEAD`, 32 files; Blind Hunter, Edge Case Hunter, Acceptance Auditor)

The Acceptance Auditor found no violation of AC 6 to 10. 1 decision-needed, 10 patch, 1 deferred, 13 dismissed.

- [x] [Review][Patch] (decided by the owner, 2026-12-27: option (a), disable the switch and show a new "could not load" text; never write a partial list into the cache) A failed read of `myFeatureInterests` looks like a failed save and leaves a usable switch showing Off — `use-feature-interest.ts:66` sets status `error` for `query.isError`, so the popup says "Could not save" before any tap, the switch is enabled with an unknown value, and a tap writes `[thisFeature]` into the cache as if it were the whole list (`setQueryData` with `old` undefined). Options: (a) a read failure disables the switch and shows a new "could not load" text (the review offered a retry; the owner's answer "Disable + load error text" names none, so there is none) (new `ComingSoon.loadError` key in both files, a new dialog status); (b) keep one error text but disable the switch and do not write a partial list into the cache. Needs the owner's choice because it adds user-facing text or a new status the spec does not name. — **fixed: new status `loadError`, switch disabled with no value word, `labels.loadError` / `ComingSoon.loadError` in both files (no retry button: the owner's answer was "Disable + load error text"; reopening the popup reads the list again); the cache write never builds a list from nothing** (follow-up round, 2026-12-27)
- [x] [Review][Patch] Focus is lost when the switch disables itself during a save [coming-soon-dialog.tsx:81] — restore focus to the switch when `saving` ends (or keep it focusable with `aria-disabled`), and add a keyboard case that enters `saving`. — **fixed: a tap on the switch remembers it; when `saving` ends focus returns to the switch if it was dropped** (follow-up round, 2026-12-27)
- [x] [Review][Patch] Error text lacks `dark:text-red-400` (frontend-ui.md: `text-destructive` always travels with it) [coming-soon-dialog.tsx:91] — **fixed: `dark:text-red-400` added** (follow-up round, 2026-12-27)
- [x] [Review][Patch] Close button is 40 px, the project standard is 44 px (`min-h-11`) [coming-soon-dialog.tsx:96] — **fixed: Close is `min-h-11`** (follow-up round, 2026-12-27)
- [x] [Review][Patch] The dialog has no `max-h` and no inner scroll, so a long text on a short landscape phone clips the Close button (Responsive Containment); add `max-h-[calc(100dvh-2rem)] overflow-y-auto break-words` [coming-soon-dialog.tsx:59] — **fixed: `max-h-[calc(100dvh-2rem)] overflow-y-auto break-words`** (follow-up round, 2026-12-27)
- [x] [Review][Patch] Focus return: the opener is captured only when `shown` becomes true, after a sign-in; body is not focusable so the fallback `document.body.focus()` does nothing. Capture the opener when `open` becomes true in the wrapper (or fall back to a focusable stable element) [coming-soon-dialog.tsx:41,57; ComingSoon.tsx:39] — **fixed: the wrapper captures the opener when `open` becomes true and passes it as the new optional prop `returnFocusTo`; when no opener is left, focus goes to the `main` landmark (tabindex -1)** (follow-up round, 2026-12-27)
- [x] [Review][Patch] A session that ends while the popup is open raises the sign-in popup; frontend-ui.md says a session that ends on the page gets no popup. Ask for sign-in only when the popup was opened without a session [ComingSoon.tsx:47-56] — **fixed: sign-in is asked only for a popup opened without a session; a session that ends while it is open closes it** (follow-up round, 2026-12-27)
- [x] [Review][Patch] A refetch that started before the answer can overwrite it: call `cancelQueries` before `setQueryData` [use-feature-interest.ts:50] — **fixed: `cancelQueries` before `setQueryData`** (follow-up round, 2026-12-27)
- [x] [Review][Patch] A save that resolves after sign-out writes the old user's list into the cleared cache and can still send `coming_soon_subscribed`; ignore the answer when the session user changed [use-feature-interest.ts:47-54] — **fixed: the session user is compared before and after the answer; a changed user writes nothing and sends nothing** (follow-up round, 2026-12-27)
- [x] [Review][Patch] `apps/web/src/features/coming-soon` is not in `apps/web/eslint-a11y-scope.mjs` (new `apps/web` surface with a dialog) [apps/web/eslint-a11y-scope.mjs] — **fixed: `src/features/coming-soon/**/*.{ts,tsx}` added to `apps/web/eslint-a11y-scope.mjs`** (follow-up round, 2026-12-27)
- [x] [Review][Patch] Weak or missing tests: "opener gone" asserts nothing about where focus lands; the repeated-tap test passes only because the switch is disabled (the `inFlight` guard and the `interest` override path are untested); no case for `requestLogin` resolving true (dialog shown, `opened` once); `toHaveTextContent('')` is vacuous and the 150 ms real sleep is flaky [coming-soon-dialog.test.tsx, ComingSoon.test.tsx] — **fixed: see the Dev Agent Record** (follow-up round, 2026-12-27)
- [x] [Review][Defer] A stalled mutation leaves the switch disabled with no timeout [use-feature-interest.ts:65] — deferred, pre-existing: `graphqlClient` has no request timeout for any call

Dismissed: legal text remarks (the hard delete and cascade are part A's tested behaviour; the purpose wording and the Terms date-only change are what Dev Notes "Legal documents" prescribes; the PostHog wording was checked and recorded), loading state `aria-checked=false` (Radix has no mixed state; recorded in the Completion Notes), informal Indonesian register (taken from the approved mockup), `motion-reduce` on the moved `Switch` (AC 8, recorded), `translate-x-5` RTL (pre-existing class), dead `@radix-ui/react-switch` in `apps/web` (documented), `fix-codegen.js` strip, `toChange` fallback, redundant `role=status` plus `aria-live`, `./switch` subpath next to the index export, stale value for a moment at reopening (covered by the cache refetch and the cancel patch), analytics ids read at resolve time and a doubled `opened` on a session flicker (not reachable with today's callers).

### Review Findings (round 2)

Last round (2026-12-27, diff `39457b9..HEAD`, 42 files; Blind Hunter, Edge Case Hunter, Acceptance Auditor). Left as action items (owner rule of 2026-12-04: the reviewer applies nothing). 0 decision-needed, 5 patch, 2 deferred, the rest dismissed. All 11 patches of round 1 were checked against the code: each is really in place (`loadError`, the focus restore, `dark:text-red-400`, `min-h-11` Close, `max-h` with scroll, `returnFocusTo`, no sign-in popup for an ended session, `cancelQueries` before `setQueryData`, the session-user check, the a11y lint glob); the weakness is in some of their tests, below. No acceptance criterion, scope or architecture question is open.

- [x] [Review][Patch] The translations test does not list `loadError` [coming-soon-translations.test.ts:6] — `KEYS` stops at `close`, and "both files hold the same keys" passes when both files lose the key together; the popup would then show a raw key (AC 10, Dev Notes "Translations"). Add `loadError` to `KEYS`. — **fixed: `loadError` added to `KEYS`** (round 2 fix, 2026-12-27)
- [x] [Review][Patch] Two round 1 tests are still weaker than the Dev Agent Record says [ComingSoon.test.tsx:237,251; wcag-keyboard.test.tsx "while saving"] — (a) a real `setTimeout` of 20 ms and of 150 ms still prove "nothing happened" (the follow-up note says the 150 ms sleep was replaced), and the cache assertion after `client.clear()` is vacuous (the updater returns at once when there is no list), so only the events assertion proves the fix; wait on `client.isMutating()` or a server-call counter instead (testing.md, "Time in Tests"). (b) the keyboard "while saving" case renders with `interestStatus: 'saving'` from the start, so it never enters `saving` from a keystroke and does not test the focus return of round 1 patch 2; drive the transition (rerender after a Space on the switch) and assert focus is back on the switch. — **fixed: the sleeps are waits on `isFetching`, a server-answer counter and `isMutating`; the cache assertion keeps the list read before the tap (no `client.clear()`), so it fails without the session check; the keyboard case drives `saving` from a Space on the switch** (round 2 fix, 2026-12-27)
- [x] [Review][Patch] The 44 px row is not a 44 px target [coming-soon-dialog.tsx:92-95, switch.tsx] — AC 8 asks "44 px touch height for the row"; the row is a plain `div` with `min-h-11`, while the click targets are the 24 px track and the one-line label, so on a phone only a small area toggles. Make the whole row the hit area (the label fills the row's height and width with `htmlFor`, or an invisible `after:` square on the Switch as the project does elsewhere) and assert the size in the test; the current test only checks that a `min-h-11` div wraps the switch. — **fixed: the label fills the row (`min-h-11 flex-1`), the switch gets an invisible `after:` target of 44 px height; class assertions plus a click on the label** (round 2 fix, 2026-12-27)
- [x] [Review][Patch] The focus fallback leaves `tabindex="-1"` on the page's `main` for good, and the opener check skips `document.body` [coming-soon-dialog.tsx:71-81] — after a close that falls back, `main` stays focusable by click (stray focus ring, changed tab semantics); remove the attribute again on `blur` (`{ once: true }`). Separately, in Safari and Firefox on macOS a click does not focus a button, so a caller whose opener was clicked has `document.activeElement === body` when the popup is asked for and focus lands on `main` and not on the button; the callers of Stories 16.8, 16.10 and 16.11 should hand the element over through `returnFocusTo` (say so in the wrapper's doc comment), and the test should cover a body-focused opener. — **fixed: the added `tabindex` is removed on `blur` (an own `tabindex` of the page is kept); doc comment of `ComingSoonProps` tells callers to focus their opener first; tests for a body-focused opener and for an own tabindex** (round 2 fix, 2026-12-27)
- [x] [Review][Patch] Story text that contradicts the code or the repo: ONE finding, every place — (1) AC 8 and Dev Notes "State management and async loaders (part B)" name the Close button as the first focus only while `loading` and never mention `loadError`; the code (switch disabled, so Radix focuses Close) does the same for `loadError`. (2) The round 1 line of the decided finding (line 329 above) still says option (a) has "a retry"; the fix has none (follow-up note 1 says so, the review line was not corrected). (3) Follow-up note 11 says the 150 ms sleep was replaced (it is not, see the second patch) and note 2 lists a keyboard case "while saving" as if it entered `saving` (it does not). (4) Follow-up note 10 says no test is possible for the lint glob; `apps/web/src/a11y/eslint-a11y-scope.test.ts` pins the `/go/` globs the same way and can pin `src/features/coming-soon/**/*.{ts,tsx}` (add that case or correct the note). (5) The Part B Completion Notes say 37 tests for `features/coming-soon` and the follow-up note says 45; say that the second replaces the first. — **fixed in all five places (AC 8, Dev Notes, the round 1 line, follow-up notes, test count)** (round 2 fix, 2026-12-27)
- [x] [Review][Defer] Reopening shows a cached list as `ready` while it revalidates, and a tap cancels that refetch for good [use-feature-interest.ts:60,80] — deferred, narrow: the next opening refetches again; backlog `FIND-261227-3na` (on the backlog, nothing to do in this story)
- [x] [Review][Defer] Analytics ids are read from `idsRef` after the save answers, so a caller that changes `featureId` in flight would send the event for the new id [ComingSoon.tsx:55] — deferred, not reachable with the callers of Stories 16.8, 16.10 and 16.11 (one fixed id per mount); backlog `FIND-261227-3na` (on the backlog, nothing to do in this story)

Dismissed: the privacy retention line against AD-8 (part A hard-deletes, AC 2, tested) and the PostHog events as a legal trigger (recorded in the Part B Completion Notes: usage analytics wording covers a feature id, a surface and a score); `requestLogin` unstable in the effect deps (the provider memoises it with `useCallback` and `useMemo`); an unhandled `requestLogin` rejection, a failed save shown to the next user and a stale `restoreFocusRef` (not reachable: the provider resolves `false` on failure, the popup closes when the session changes, and the parent drops a tap only while `saving`); focus after `loadError` (the switch is disabled, Close holds focus); no Playwright case and no `apps/web/src/a11y` case for the wrapper (AC and Testing Requirements name none; the dialog has the three `packages/ui` suites and nothing mounts the popup yet); the error text not in `aria-describedby` (the live region is spoken when it appears); informal Indonesian register, `toChange` fallback, dead `@radix-ui/react-switch` in `apps/web`, `motion-reduce` on the moved `Switch` (all dismissed in round 1 and named there); the invented-activeElement focus test (a jsdom simulation, accepted with the unit test that fails without the fix).

Reviewer layers, `Rules read:` — this session: `project-context.md`, `frontend-ui.md` (whole file), `testing.md`, `security.md`. Blind Hunter, Edge Case Hunter and Acceptance Auditor each: `project-context.md`, `frontend-ui.md` (lines 47-57 and 100-106 only, not the whole file), `testing.md`, `security.md`. No layer failed.

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5.5 (`claude-sonnet-5-5`), `bmad-dev-story`, slice C20 part A (batch `s-C20-parta`), 2026-12-26.

### Implementation Plan

Part A only (Tasks 1 to 6): schema file, then the store (one atomic statement per write), a small pure helper for the two refusals, two resolvers (`requireAuth` first), real-database tests, codegen, infrastructure docs. The store imports `DbTransaction` from `subscription-cap.ts` as a type only and takes `typeof db | DbTransaction`.

### Debug Log References

- Merging `origin/master` conflicted in `deferred-work.md` and `backlog.yaml` (both sides added entries); resolved by keeping both sides.
- Backend baseline: the new files and the related ratchets were run on their own (below); the full-suite result is recorded in the Completion Notes.

### Completion Notes List

- Part A built (AC 1 to 5). The status stays `in-progress`, not `review`: the owner's decisions file for this batch sets "Status after dev: in-progress" and "after review: in-progress", because Tasks 7 to 12 (part B, AC 6 to 10) stay unchecked. `review` and `done` come with part B.
- Pre-coding choices 1 to 9 applied as approved (gate approved by delegate: decider, 2026-12-26). Choice 9 answers the deferred finding `FIND-261225-b56` for this table: no database cap and no sweep; the row is not promoted by this story.
- Resolvers: `Mutation.setFeatureInterest` and `Query.myFeatureInterests`; `assertSettableFeatureId` refuses unknown ids and `scout_filter_notification` (true and false) with fixed sentences. `setFeatureInterestRow` is the only writer; it does not check the id, so Story 16.11 can call it with the bell id.
- Tests: 23 new tests pass (`feature-interest-store.test.ts`, `schema/feature-interests.test.ts`): CREATED/UNCHANGED/REMOVED, real delete, two users isolated, ordered and known-only list, unknown stored id skipped, refusals write nothing and echo nothing, bell entry kept after a refused `false`, no user argument in the schema, one statement per field, two simultaneous calls give one CREATED and one UNCHANGED.
- Commands run, all exit 0: both new files through `scripts/run-tests-with-row-count-ratchet.ts` (row-count ratchet green); `auth-surface.ratchet`, `codegen-consistency`, `schema-consistency` and `row-level-security` tests (60 pass, no allowlist edit); `run-check --kind lint` (8 of 8) and `--kind build` (8 of 8, includes `pnpm --filter web build`); `pnpm --filter backend codegen` and `pnpm --filter web codegen` (generated files committed, web file has types only, no `.graphql` document or client call).
- Legal docs: no change in part A (owner, 2026-12-26: they change in part B, with the switch). Architecture diagram: no change (no service, queue, Lambda, scraper, database, host or library added); `high-level-overview.md` unchanged. `2-backend.md` has the new section "Feature interests API (Story 16.5)"; `3-database.md` names the writer. The migration-note sentence "no GraphQL field ... ships with them" in `3-database.md` is about migration 0115 at its time and is left as it is.
- Full unfiltered `run-check --kind test`: 41 failures, **all** in `apps/infrastructure` (CDK `FestgridBackendStack` and invariant-sweep tests, which bundle Lambda assets in this sandbox). This story touches nothing under `apps/infrastructure`; no backend, web or domain test failed, and no failing test names feature interests. Not fixed (out of scope); flagged for the reviewer, who should confirm them as pre-existing on `origin/master`.
- No E2E in part A (no screen). No `-preview` branch (backend only).

### Follow-up round after the review of part B (2026-12-27, `bmad-dev-story`, Claude Sonnet 5.5)

Review Follow-ups (AI): all 11 `[Review][Patch]` lines are ticked (see "Review Findings"). `[Review][Defer]` and dismissed items untouched. No acceptance criterion, scope or architecture changed. Owner decision applied: 16.5_followup.md, "Disable + load error text" for a failed read (no retry button, because the answer names none).

Resolved review findings, with the test that fails without the fix:

1. **Read failure (decided):** `use-feature-interest.ts` gives status `loadError` when the read failed and there is no data; `ComingSoonDialog` disables the switch, hides the value word and shows `labels.loadError`; the cache updater returns `old` unchanged when there is no list. Tests: dialog `loadError`, wrapper "a failed read disables the switch…", "an answer never writes a partial list", axe state and screen-reader case for `loadError`.
2. **Focus lost while saving:** `restoreFocusRef` and `switchRef` in the dialog. Test: "focus returns to the switch…" (simulates Chrome dropping focus without an event; fails without the fix); keyboard case "while saving" (round 1: it started in `saving`; the round 2 fix drives the transition with a Space on the switch and checks that focus is back on the switch).
3. **Dark error colour**, 4. **44 px Close**, 5. **max height and scroll:** class assertions in one dialog test.
6. **Focus return:** new optional prop `returnFocusTo` (the one small API addition; it adds no behaviour the AC did not ask for); the wrapper captures the opener in a layout effect when `open` becomes true and does **not** clear it at close (Radix returns focus in a later task: clearing it was a bug found by the new wrapper test). Tests: dialog "`returnFocusTo`", "main landmark", wrapper "focus goes back… before the sign-in".
7. **Session ended while open:** `openedWithSession` ref in `ComingSoon.tsx`. Test: "a session that ends while the popup is open…".
8. **`cancelQueries` before `setQueryData`.** Test: "a refetch that started before the answer cannot overwrite it" (fails without the call).
9. **Stale save after sign-out:** the hook compares the session user before and after the answer (and again after `cancelQueries`), returns `UNCHANGED` (no event) and writes nothing. Test: "a save that resolves after the session ended…" (fails without the check).
10. **a11y lint scope:** `src/features/coming-soon/**/*.{ts,tsx}` added; no jsx-a11y error in the folder. Round 2: `apps/web/src/a11y/eslint-a11y-scope.test.ts` now pins the glob too.
11. **Weak tests:** "opener gone" now asserts focus on `main`; the repeated-tap test is joined by one through the `interest` override that exercises the `inFlight` guard (the switch stays enabled there); a test for `requestLogin` resolving true (dialog appears after the session arrives, `opened` once, one login call); `toHaveTextContent('')` replaced by `toBeEmptyDOMElement()` in both files; the real sleeps of 20 ms and 150 ms were first only partly replaced; in the round 2 fix they are waits on `client.isFetching()`, a server-answer counter and `client.isMutating()`.

Other instances of the same causes, searched in the whole story diff and fixed: the vacuous `toHaveTextContent('')` also stood in `coming-soon-dialog.test.tsx` (fixed there too); `retry-countdown.test.tsx` has the same pattern but is not part of this story (left). No other `text-destructive` without its dark pair, no other short button, and no other overlay without a height cap exist in the story's files. The optimistic-looking `setQueryData(old undefined)` pattern existed only in the hook.

Legal docs: no change (no new data, vendor, storage or event; the new text is a UI message). Architecture diagram: no change.

Commands run in the follow-up round (repo root, through `run-check.ts`): `--kind lint` 8 of 8 pass; `--kind build` 8 of 8 pass; `--kind test --filter @festgrid/ui` and `--filter web` pass (ui: dialog, `Switch`, overlay ratchet, four `a11y` suites; web: `features/coming-soon`, 45 tests). The unfiltered `--kind test` hit the 1200 s limit of `run-check` in the `backend` tests (the sandbox database is slow; this round touches no backend file), so its full result is **not** available for this round; the 41 `apps/infrastructure` failures recorded for part B were not re-confirmed.

### Round 2 fix session (2026-12-27, `bmad-dev-story`, Claude Sonnet 5.5)

All 5 `[Review][Patch]` lines of "Review Findings (round 2)" are ticked; the two `[Review][Defer]` and the dismissed items are untouched. No acceptance criterion, scope or architecture changed; AC 8 and the Dev Notes were corrected to the code and the owner decision (loadError, hit area, the temporary `tabindex`). Tests that fail without the fix: the hit-area test and the body-focused opener test fail on the code before the fix (run and seen red); the translations test fails when `loadError` leaves both files (that is its purpose); the session-user test now fails without the check because the cache assertion is no longer vacuous. The keyboard "saving" case checks round 1's focus return, which is covered by a failing-without-fix test in the dialog suite (the browser's focus drop is simulated there).

Other instances of the same causes, searched in the story's files: real sleeps (`setTimeout` used as a wait) in the story's tests: none left (the remaining `setTimeout` calls are the mock server's own delay and a 0 ms state switch); other overlay rows with a small click target in the story's files: none; no other element left with an added `tabindex`. Note: in the keyboard case, a Tab after a simulated focus drop lands on the Radix focus guard in jsdom, so the Tab check stays in the case that starts in `saving`.

Legal docs: no change. Architecture diagram: no change.

Commands run (repo root, through `run-check.ts`): `--kind lint` 8 of 8 pass; `--kind build` 8 of 8 pass; `--kind test --filter @festgrid/ui` and `--filter web` pass (ui 561 tests in `src/core` and `src/a11y` alone; web `features/coming-soon` 50 tests with the scope test). The unfiltered `--kind test` was not run: the previous round's run hit the 1200 s limit in the slow sandbox `backend` tests, and this round touches no backend file.

### File List

- `apps/backend/src/schema/feature-interests.graphql` (new)
- `apps/backend/src/lib/feature-interests/feature-interest-store.ts` (new)
- `apps/backend/src/lib/feature-interests/assert-settable-feature-id.ts` (new)
- `apps/backend/src/lib/feature-interests/feature-interest-store.test.ts` (new)
- `apps/backend/src/schema/feature-interests.test.ts` (new)
- `apps/backend/src/schema/resolvers.ts` (two resolvers, two imports)
- `apps/backend/src/generated/resolvers-types.ts` (codegen)
- `apps/web/src/generated/graphql.ts` (codegen, types only)
- `docs/infrastructure/2-backend.md`, `docs/infrastructure/3-database.md`
- `_bmad-output/implementation-artifacts/16-5-show-one-coming-soon-popup-and-record-interest.md` (this file)

### Part B (batch `s-C20-partb`, `bmad-dev-story`, 2026-12-27, Claude Sonnet 5.5)

Implementation plan: legal documents first (Task 7), then the `Switch` move (8), the presentational dialog with its tests and the three accessibility suites (9), the wrapper with its two GraphQL documents, hook and analytics file (10), translations (11), verification (12).

Completion Notes:

- Part B built (AC 6 to 10); status `review`. Part A was merged before (pull request 506) and its `deploy-infrastructure` job on `master` was green (root session, 2026-12-27).
- **Legal docs (AC 6):** `privacy.en.md` and `privacy.id.md` changed in section 1 (what is stored: which feature and when), section 4 (purpose: to tell you when it is ready) and section 7 (kept until the switch is turned off, which deletes it, or until the account is deleted). `lastUpdated` is 2026-12-27 in all four files. The Terms already say 'Features marked "coming soon" are not available yet' (section 10), so they got no new sentence, only the date. The privacy text says "your account is deleted" and not "you delete your account", because the policy still says there is no self-service account deletion. The text does not mention notifications, the Scout page, filters or the bell. The PostHog events carry only a feature id, a surface and a score, so the existing wording on usage analytics covers them. The owner chose to change the documents now although no page opens the popup yet (owner, 2026-12-27). The privacy page test had the old date hard-coded and was updated to the new one.
- **`Switch` move (AC 10):** `packages/ui/src/core/ui/switch.tsx` (exported from the index, and as the subpath `@festgrid/ui/switch`), `@radix-ui/react-switch` `^1.3.7` added to `packages/ui` (the lock file gets one importer entry, no new package version; `overlay-single-copy.ratchet.test.ts` is green). The old `apps/web/src/components/ui/switch.tsx` is a one-line re-export **of the subpath, not of the index**: `onboarding-notification-step.test.tsx` mocks `@festgrid/ui` with a partial mock, so a re-export from the index made `Switch` undefined there; the subpath keeps the three users and their tests unchanged. One deviation from "same classes": the root and the thumb gained `motion-reduce:transition-none` (AC 8, reduced motion); nothing else changed.
- **Dialog (AC 7, 8):** `ComingSoonDialog` and its types, with `// @ts-expect-error` proof that `featureId` is required. While `loading` the switch is disabled, busy, shown as unchecked (Radix needs a boolean) with no On/Off word and no hint; while `saving` it is disabled and keeps the server value. The On/Off word is `aria-hidden`; the live region exists before its text. Focus return uses the opener captured in a layout effect or the wrapper's `returnFocusTo`, the `main` landmark (else `document.body`) when the opener is gone. Three accessibility suites got coming-soon cases (axe in seven states, keyboard, screen reader) through `a11y/coming-soon-support.tsx`.
- **Wrapper (AC 9):** `ComingSoon.tsx`, `use-feature-interest.ts` (query key `['feature-interests']`, cache updated from the server's answer), `coming-soon-analytics.ts` (the one file that calls `capturePostHogEvent`; `trackComingSoonChange` is what Story 16.11 reuses for the bell), `feature-interests.graphql`. Signed out: `requestLogin()` of `useLoginPrompt`, a refused sign-in closes the popup, nothing is fetched or sent. A repeated tap while a save is in flight is ignored. A failure after the dialog closed shows no error at the next opening. A read failure of the list shows the status `loadError` (follow-up round: switch disabled, own text; it first showed the save error).
- **Generated types:** `pnpm --filter web codegen` re-declared `FeatureInterestChange` as a union next to the schema enum (a build error); `apps/web/fix-codegen.js` now drops that duplicate like those of the other enums.
- **Translations (AC 10):** namespace `ComingSoon` in `en.json` and `id.json` with the keys of "Translations"; a test lists `COMING_SOON_FEATURES` and fails when a feature has no title and description in both files. **For the owner to review:** the English texts and the Indonesian text of `scout_extra_filter` (title "Filter tersimpan tambahan segera hadir", description) and the Indonesian `hintOn`, `switchOn` ("Nyala"), `error` are mine; the rest comes from the approved mockup. Nothing mounts `scout_extra_filter` until Story 16.8.
- **AD-74 rule 6:** no existing coming-soon message was moved; `git diff` shows no edit of the AI filter note or `UpgradeCta` files.
- **Commands run (repo root, through `run-check.ts`, unfiltered):** `--kind lint` 8 of 8 pass; `--kind build` 8 of 8 pass (includes `pnpm --filter web build`); `--kind test`: 41 failures, **all** in `apps/infrastructure` (CDK stack and invariant-sweep tests that bundle Lambda assets in this sandbox, the same 41 as in part A; this story touches nothing there), none in web, backend, domain or ui. Also run on their own: `@festgrid/ui` `vitest` for the dialog, `Switch`, `overlay-single-copy.ratchet` and the four `a11y` suites (253 tests); `web` `vitest` for `features/coming-soon` (37 tests at that time; the follow-up round's 45 and the round 2 count replace this number), the privacy and terms pages and the onboarding and notification-settings tests of the `Switch` users.
- **No `-preview` branch** (CLAUDE.md section 7): no page mounts the popup yet, so there is nothing to look at on a Vercel preview. **No E2E:** the first end-to-end path that opens the popup is Story 16.8 or 16.10. **Architecture diagram: no change** (no service, queue, Lambda, scraper, database, host or major library added; `@radix-ui/react-switch` was already installed for `apps/web`). Infrastructure docs: no change in part B.

Part B File List:

- `apps/web/content/legal/privacy.en.md`, `privacy.id.md`, `terms.en.md`, `terms.id.md`
- `apps/web/src/app/[locale]/privacy/page.test.tsx` (date in the test)
- `packages/ui/src/core/ui/switch.tsx`, `switch.test.tsx` (new)
- `packages/ui/src/core/coming-soon-dialog.tsx`, `coming-soon-dialog.types.ts`, `coming-soon-dialog.test.tsx` (new)
- `packages/ui/src/a11y/coming-soon-support.tsx` (new), `wcag-automated.test.tsx`, `wcag-keyboard.test.tsx`, `wcag-screen-reader.test.tsx`
- `packages/ui/src/index.ts`, `packages/ui/package.json`, `pnpm-lock.yaml`
- `apps/web/src/components/ui/switch.tsx` (re-export)
- `apps/web/src/features/coming-soon/feature-interests.graphql`, `ComingSoon.tsx`, `use-feature-interest.ts`, `coming-soon-analytics.ts`, `ComingSoon.test.tsx`, `coming-soon-analytics.test.ts`, `coming-soon-translations.test.ts` (new)
- `apps/web/locales/en.json`, `apps/web/locales/id.json`
- `apps/web/src/generated/graphql.ts` (codegen), `apps/web/fix-codegen.js`
- Follow-up round: `packages/ui/src/core/coming-soon-dialog.tsx`, `coming-soon-dialog.types.ts`, `coming-soon-dialog.test.tsx`, `packages/ui/src/a11y/coming-soon-support.tsx`, `wcag-automated.test.tsx`, `wcag-keyboard.test.tsx`, `wcag-screen-reader.test.tsx`; `apps/web/src/features/coming-soon/ComingSoon.tsx`, `use-feature-interest.ts`, `ComingSoon.test.tsx`; `apps/web/locales/en.json`, `id.json`; `apps/web/eslint-a11y-scope.mjs`
- Round 2 fix: `packages/ui/src/core/coming-soon-dialog.tsx`, `coming-soon-dialog.test.tsx`, `packages/ui/src/a11y/wcag-keyboard.test.tsx`; `apps/web/src/features/coming-soon/ComingSoon.tsx`, `ComingSoon.test.tsx`, `coming-soon-translations.test.ts`; `apps/web/src/a11y/eslint-a11y-scope.test.ts`
- `_bmad-output/implementation-artifacts/16-5-show-one-coming-soon-popup-and-record-interest.md` (this file)

## Change Log

- 2026-12-27: Marked `done` by the root session on the owner's decision (`decisions/s-C20-partb.md`).
- 2026-12-27: Slice review 2 fix session (`bmad-quick-dev`): the invisible `after:` target of the Switch is `-inset-y-3` (20 px padding box + 2 x 12 = 44 px; it was `-inset-y-2.5`, 40 px), the test states the arithmetic and fails on the old class; this Change Log entry; the two round 2 Defer lines say they are on the backlog. No further review.
- 2026-12-27: Slice review 1 fix commit `e42ada9` (`bmad-dev-story`): contracts 8.4 props, `loadError` keyboard case, `loading`/`saving` screen-reader cases (two patches of `C20-review-1.md`). The "done" entry above was made by the root before this commit; the story is `done` after it.

- 2026-12-27: Round 2 fix session (`bmad-dev-story`): 5 patch items (translations key, stronger tests, 44 px row target, temporary `tabindex` on `main`, story text). Status `review`.

- 2026-12-27: Follow-up round after the code review of part B (`bmad-dev-story`): 11 patch items fixed (`loadError` status and text, focus restore, dark error colour, 44 px Close, height cap and scroll, `returnFocusTo`, no sign-in popup for an ended session, `cancelQueries`, stale save after sign-out, a11y lint scope, stronger tests). Status `review`.
- 2026-12-27: Part B implemented (`bmad-dev-story`, batch `s-C20-partb`): legal documents, `Switch` move, `ComingSoonDialog`, web wrapper with three events, translations, tests. Status `review`.
- 2026-12-26: Part A implemented (`bmad-dev-story`): schema, store, two resolvers, tests, regenerated types, infrastructure docs. Status stays `in-progress` (part B remains).
- 2026-12-26: Story created (`bmad-create-story`, slice C20 part A). Epic readiness report used for Gate 1 and Gate 3; Gate 2 run for the web half (no gap).
