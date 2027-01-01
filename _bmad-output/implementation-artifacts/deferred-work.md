# Deferred Work

This file tracks work deferred from development stories, code reviews, and planning sessions.

## Deferred from: code review of 0-54-amend-event-category-cardinality-and-add-science-and-engineering (2026-10-24)

- source_spec: `_bmad-output/implementation-artifacts/0-54-amend-event-category-cardinality-and-add-science-and-engineering.md`
  summary: Golden-corpus fixture `11-wedding-expo`'s `mustNotInclude: []` gives it no negative-boundary coverage, unlike its sibling amended fixtures (3, 5, 9, 10), which each keep at least one exclusion — a live run returning the 4 expected categories plus an unrelated one would still pass.
  evidence: Surfaced by the Edge Case Hunter review pass. The story's own re-derivation table didn't specify `mustNotInclude` for this row and already flags fixture 11 "confirm on next live run" for the same wedding-expo boundary — best strengthened together once live-run evidence lands.
- source_spec: `_bmad-output/implementation-artifacts/0-54-amend-event-category-cardinality-and-add-science-and-engineering.md`
  summary: Ratchet Check D's "<3 distinct `EventCategory` names outside the glossary block" margin in the extraction prompt is now 1 of 3 (from this story's new `build-gemini-request.ts` item-3 prose naming `OTHER`), with no dedicated test pinned to this specific sentence's consumption of that margin.
  evidence: Surfaced by the Edge Case Hunter review pass. Check D passes today (no violation) — this is a forward-looking margin observation for whoever next edits that prose, not a current defect.

## Deferred from: bmad-quick-dev IDEA-015 review (2026-09-18)

- source_spec: none (one-shot route, no frozen spec)
  summary: `scripts/scrape-batching-cost-research.sh`'s Bright Data batched-trigger path has no check that a "successful" (HTTP 2xx, valid `snapshot_id`) batched run actually returned data for every requested account — if Bright Data silently only processes the first URL in a multi-element `input` array instead of rejecting it outright, the script would report a clean batched success with a plausible-looking item count instead of catching the partial-success failure mode.
  evidence: Surfaced by the Blind Hunter review pass. Detecting this reliably needs per-account attribution in the snapshot output, which Bright Data's dataset API doesn't obviously provide without live testing against real data — out of scope for this pass; the research report's raw JSON dump still lets a human operator manually check when reading results.
- source_spec: none
  summary: Same script's `--dry-run` requires `--accounts` to have at least 2 entries even when the user only wants to preview a single-account request shape, and gives a generic "need at least 2" error rather than explaining that's only required for the batched-vs-separate comparison.
  evidence: Surfaced by the Blind Hunter review pass. Minor UX papercut for a research/iteration tool; not fixed to keep the diff focused.
- source_spec: none
  summary: `computeApifyCost`'s `totalChargeUsd === 0` case (a legitimate free run) is reported identically to "vendor hasn't billed yet" (`total: null`/"unavailable"), understating cost-data availability in the comparison table.
  evidence: Surfaced by the Edge Case Hunter review pass. Low real-world likelihood for a paid actor run; not fixed.

## Deferred from: bmad-quick-dev fix-lambda-sharp-lazy-load review (2026-10-04)

- source_spec: `_bmad-output/implementation-artifacts/spec-fix-lambda-sharp-lazy-load.md`
  summary: `apps/infrastructure/lib/lambda-sharp-isolation.test.ts`'s esbuild-metafile checks only inspect static bundle-graph membership (`metafile.inputs`), never actually `require()`/execute the built output to confirm sharp/face-api/tfjs are not eagerly loaded at module-require time -- a future esbuild/target/format change that altered how dynamic `import()` lowers to CJS could in principle still pass this test while reintroducing eager execution.
  evidence: Surfaced by the Edge Case Hunter review pass. Closing this fully would mean writing the bundle to a temp file and requiring it with `sharp`/`@vladmandic/face-api`/`@tensorflow/tfjs` monkey-patched to throw, which is meaningfully more invasive test infrastructure than this hotfix's scope justified; the metafile check plus the source-text static/dynamic-import guard tests already give high confidence for the actual code paths in this diff.
- source_spec: `_bmad-output/implementation-artifacts/spec-fix-lambda-sharp-lazy-load.md`
  summary: The same test file's `esbuild.build()` calls use a hand-picked option set (`bundle`, `platform: 'node'`, `format: 'cjs'`, `target: 'node22'`, `external`) rather than the exact options `aws-cdk-lib`'s `NodejsFunction` passes to esbuild internally (which also include `tsconfig`, `mainFields`/`conditions`, `banner`, `depsLockFilePath`-driven resolution, and the `commandHooks` apiLambda/aiProcessorLambda define) -- a drift between the two could let the test pass while the real CDK-synthesized bundle behaves differently, or vice versa.
  evidence: Surfaced by the Edge Case Hunter review pass. `aws-cdk-lib`'s internal bundling invocation isn't exposed as a reusable public API, so fully mirroring it would require either forking that logic or running a real (slow) `cdk synth` per test case; the existing `festgrid-backend-stack.test.ts` already exercises the real CDK synth path (including asserting aiProcessorLambda's actual deployed asset contains the real sharp binary/model weights/wasm files) and continues to pass unchanged, which is the closest existing safety net for this gap.

## Deferred from: full `pnpm test` gate during bmad-quick-dev FIND-017 (2026-09-18)

- source_spec: `_bmad-output/implementation-artifacts/spec-find-017-fk-cascade-and-iam-grant-walker.md`
  summary: `apps/backend/src/schema/resolvers.test.ts`'s "queryModeratorAccountProfiles - Happy Path & Search filter" subtest (and the parent "setImageStorageOptIn and queryModeratorAccountProfiles integration tests" block) fails: `assert.ok(nodes.some((n) => n.id === seededAccount.id))` at `resolvers.test.ts:2952`, where `nodes` comes from a `first: 50`-capped query.
  evidence: Reproduced identically on a clean `git stash` of this session's entire FIND-017 diff (schema.ts FK cascade, infra env-var removal, generalized IAM test) — same failure, same location. Not caused by, or in scope for, this FIND-017 fix (never touches `resolvers.ts`/moderator account profiles). Likely root cause: the same test-isolation class BUG-037 (commit `2083405`) already diagnosed and partly fixed elsewhere this session ("a fixed literal user ID collided with rows other tests create via unfiltered LIMIT N selects") — this local dev DB has accumulated many `social_media_account_profiles` rows across sessions, so a `first: 50` page may no longer contain this test's freshly-seeded row depending on sort order. Not independently confirmed (would need counting current row totals and the query's actual ORDER BY); worth a fresh look, likely same fix shape as BUG-037 (unique-per-run ID + defensive cleanup, or an explicit filter instead of relying on being within the first 50).

## Deferred from: bmad-quick-dev FIND-017 review (2026-09-18)

- source_spec: `_bmad-output/implementation-artifacts/spec-find-017-fk-cascade-and-iam-grant-walker.md`
  summary: The FK-cascade fix (`onDelete: 'cascade'` on `brightdataPendingJobs.profileId`/`apifyPendingJobs.profileId`/`scraperActorRuns.profileId`) is incomplete for the realistic case: `scraperActorRuns.id` is itself referenced by `posts.scraperActorRunId`, `unprocessedScraperPayloads.scraperActorRunId`, and `brightdataPendingJobs.scraperActorRunId` (`schema.ts:99,286,739`), none of which have any `onDelete` action. Deleting a `social_media_account_profiles` row now cascades into `scraperActorRuns`, then hits an FK violation there whenever that profile's actor runs produced actual posts or unprocessed payloads — the common case, not an edge case. Tracked as new backlog row FIND-037.
  evidence: Surfaced independently by both the Blind Hunter and Edge Case Hunter review passes on this diff; confirmed directly by reading `schema.ts`'s FK graph. The originally-authorized scope (from the approved batch spec, `spec-bug-015-find-020-find-017-idea-015-backend-resiliency-batch.md`) covered only the 3 direct `profileId` FKs — this deeper chain was out of view when that scope was set, and extending it (`set null` vs `cascade` on the 3 downstream refs) is a data-retention product decision, not inferred here.
- source_spec: `_bmad-output/implementation-artifacts/spec-find-017-fk-cascade-and-iam-grant-walker.md`
  summary: `scraperActorRuns.pendingJobId` (`schema.ts:324`, `uuid('pending_job_id')`) has no `.references()` at all — zero referential integrity, in the same FK neighborhood this fix otherwise tightened.
  evidence: Surfaced by the Blind Hunter review pass. Pre-existing, not touched by this diff; flagged since it's directly adjacent to the columns this fix does address.
- source_spec: `_bmad-output/implementation-artifacts/spec-find-017-fk-cascade-and-iam-grant-walker.md`
  summary: The new generic IAM env-var/grant walker (`festgrid-backend-stack.test.ts`) asserts only that some `sqs:*` action exists on the matching queue ARN, not the specific direction (`SendMessage` vs `ReceiveMessage`/`DeleteMessage`) the Lambda's code actually needs — weaker than the exact `sqs:SendMessage` check it replaced for the one incident it names. A Lambda holding only a consume grant on a queue it needs to send to would pass.
  evidence: Surfaced by the Blind Hunter review pass. Getting this right generically would need per-Lambda knowledge of whether each `*_QUEUE_URL` var is used to produce or consume, which isn't recoverable from the CDK template alone — out of scope for this pass; documented as a known limitation in the new test's own comments.

## Deferred from: bmad-quick-dev BUG-015,FIND-020 intent (2026-09-18)

- source_spec: none
  summary: FIND-020 — add throttling/dedup to the scraper audit-trail alert (`send-scraper-audit-alert.ts`), reusing the `getModeratorEmails()` dedup helper and a DB-backed cooldown store modeled on `scraper-provider-health-store.ts`.
  evidence: Split from a combined BUG-015+FIND-020 quick-dev intent per the multi-goal check — the two are independent, unrelated backend fixes touching different files with no shared dependency (BUG-015 is the enqueue loop's partial-failure tracking; FIND-020 is the audit-alert's throttling/dedup). User chose to split and do BUG-015 first since it's the live risk per the backlog note.

## Deferred from: bmad-quick-dev FIND-053 review (2026-09-26)

- source_spec: `_bmad-output/implementation-artifacts/spec-find-053-remove-eventcard-standard-variant.md`
  summary: `EventCardProps.categories`/`types`/`priceFrom` (and the matching `EventCardLabels.priceFrom`/`typeLabels`/`categoryLabels`) are now fully unread by `EventCard.tsx` — FIND-053 deleted their only renderer (the `variant='standard'` caption) but left the props themselves on the public type, so a caller can still pass them and TypeScript accepts it silently doing nothing. Removing them is a further public-API breaking change beyond what FIND-053 asked for (drop `'standard'` from the `variant` union only) and needs its own explicit go-ahead plus an EventListView.tsx `derivedProps` cleanup (it still builds `categories`/`types`/`priceFrom` for every card).
  evidence: Surfaced by the Blind Hunter review pass; independently confirmed by grep — no remaining read of these fields anywhere in `EventCard.tsx` outside their own declaration. Marked accepted-but-unused in both files' doc comments in the meantime.
- source_spec: `_bmad-output/implementation-artifacts/spec-find-053-remove-eventcard-standard-variant.md`
  summary: `formatRelativeDayOrDate` (`format-event-date.ts`) has no remaining production consumer anywhere in the repo now that `EventCard.tsx` no longer imports it (it powered only the deleted `variant='standard'` caption's date line) — it's still exported from `packages/ui/src/features/events/index.ts` and covered by its own unit tests in `format-event-date.test.ts`, but is otherwise dead code one layer removed from this fix's stated scope.
  evidence: Surfaced by the Blind Hunter review pass; confirmed by repo-wide grep (only `format-event-date.ts` itself and `format-event-date.test.ts` reference it). Left exported since `format-event-date.ts` is a general-purpose date-formatting module, not exclusive to `EventCard`, and removing a public export is a separate decision from this fix's scope.
- source_spec: `_bmad-output/implementation-artifacts/spec-find-053-remove-eventcard-standard-variant.md`
  summary: `apps/web/src/app/[locale]/archive/archive-content.tsx`'s `getCardProps` callback is typed with an `any`-typed event parameter, which means a rogue `variant: 'standard'` (or any other invalid `EventCardProps` value) assigned through it would not be caught by the narrower `variant?: 'masonry'` type FIND-053 introduced — the type-safety improvement only holds where callers aren't already using `any` to bypass it.
  evidence: Surfaced by the Blind Hunter review pass. Pre-existing looseness in that call site, unrelated to and not introduced by this fix; would need its own typing pass to close.

## Deferred from: find-011-cruft-cleanup (2026-09-15)

- source_spec: `_bmad-output/implementation-artifacts/spec-find-011-cruft-cleanup.md`
  summary: No test/lint guardrail enforces key parity between `EventDetailViewLabels` (and other label interfaces) and the `en.json`/`id.json` locale files, so a future prop removal or addition can silently desync from the translations.
  evidence: Found via Blind Hunter review of this session's manual, symmetric `postedByLabel` removal across the type and both locale files — it was correct here by diligence, not by any enforced guardrail. Building that guardrail is a cross-cutting i18n testing concern, out of scope for this xs-effort cruft cleanup.

## Deferred from: moderator-tools-test-missing-message (2026-09-05)

- source_spec: `_bmad-output/implementation-artifacts/spec-moderator-tools-test-missing-message.md`
  summary: `ModeratorToolsContent`'s test suite has zero coverage of the "Accounts" tab (the third tab) — no assertion that its trigger renders, is labeled correctly, or mounts `ModeratorAccountsContent`; that component is also left unmocked while its sibling tabs' content components are mocked, an inconsistent strategy that will break the moment a future test drives `mockTab = 'accounts'`.
  evidence: Found via Blind Hunter review of this session's one-line i18n-mock fix (`accountsTabLabel` was missing from the test's message override). Pre-existing gap, not caused by that fix — closing it needs mocking `ModeratorAccountsContent`'s dependencies and adding real tab-switch assertions, out of scope for a trivial i18n patch.
- source_spec: `_bmad-output/implementation-artifacts/spec-moderator-tools-test-missing-message.md`
  summary: The test's `it(...)` description ("renders both tab triggers, matches active tab, and updates URL on tab switch") is now inaccurate — the component has three tabs, not two, and the description obscures that the third is untested.
  evidence: Same Blind Hunter pass as above; pre-existing, not caused by this session's fix, and renaming alone doesn't close the underlying coverage gap above.

## Deferred from: verification of ux-rework2-batch-11 (Event Detail favorite count) (2026-09-01)

- The `favoriteCount` decrement direction (unfavoriting) of the toggle-favorite mutation's cache-sync logic is untested for all 4 caches it patches (`getEventBySlug`, `events`, `events/feed`, `favoriteEvents`) -- not just the new `getEventBySlug` patch added this batch. The existing test only exercises `isFavorited: false -> true` (increment); no test starts from an already-favorited state and verifies the count decrements correctly on unfavorite, for any of these caches. Pre-existing gap, not introduced by this batch, but now covers one more cache with the same untested branch.
  evidence: Found during this batch's own Blind-Hunter-style review (performed directly, not delegated -- see Spec Change Log). Not fixed since it's outside this batch's scope and doesn't block the acceptance criteria (display, not toggle-sync correctness in the reverse direction).
- **Process note:** `cline-cli` hung a third consecutive time today (batch-10 x2, now batch-11 x1) -- this time via a pre-built worktree (`scripts/cline-worktree.ps1`) with `cline --cwd <path> --timeout 600`, confirmed hub-healthy beforehand. Ran ~40 minutes with near-zero CPU before being killed; `--timeout` again did not enforce its cap. Implemented directly. This is now 3/3 real hangs today regardless of hub health or worktree-prep method -- worth investigating `cline-cli` itself (version, update, or a support report) rather than continuing to work around it session after session.

## Deferred from: verification of ux-rework2-batch-10 (FilterHub collapse fixes) (2026-09-01)

- No automated regression test exists for the scroll-anchoring flicker fix itself (`overflow-anchor: none` in `EventDiscoveryPanel.tsx`). The bug and its fix were verified empirically via a throwaway, non-committed Playwright script driving a minimal standalone HTML repro -- jsdom (this repo's unit-test environment) has no real CSS box model or CSS Scroll Anchoring implementation at all, so a jsdom-based unit test structurally cannot exercise this bug or prove the fix. A real regression test would need a Playwright e2e spec (`apps/web/e2e/`), which requires the full dev+backend stack per `playwright.config.ts`'s `webServer` config -- out of scope for this batch's size.
  evidence: Root-caused and fix-verified via a standalone repro (see `spec-ux-rework2-batch-10.md`'s Design Notes); the full `pnpm test` suite (which cannot catch this class of bug) passed with only the unrelated pre-existing date-flakiness failure below.
- `cline-cli` hung twice in a row on this batch (once via `cline --worktree`, ~2h12m with zero progress; once via `cline --cwd <script-created-worktree>` with an explicit `--timeout 600`, which did not actually enforce the wall-clock cap -- it ran ~26 minutes past it, still with zero progress). Both times `cline doctor` showed a healthy hub and a live, CPU-active worker process -- a different, still-unexplained failure mode from the stale-hub-manifest issue found during batch-9. Implemented directly and performed the Blind Hunter / Edge Case Hunter review directly instead of delegating.
  evidence: Prompted the user to ask for `scripts/cline-worktree.ps1` (committed this batch) to decouple worktree setup from cline's own agent loop. `--timeout` not reliably enforcing its cap is a new, separate finding logged to memory (`feedback_delegate_coding_to_gemini_cli.md`) -- worth a fresh look if it recurs.

## Deferred from: verification of ux-rework2-batch-9 (Post Selection AccountAvatar reuse) (2026-09-01)

- `AccountAvatar`'s `commonClasses` (`packages/ui/src/core/account-avatar.tsx:54`) hardcodes `border-slate-200 dark:border-slate-800` instead of the app's semantic `border-border` token (`--border` CSS variable, `apps/web/src/app/globals.css:34,79`) that the raw markup this batch replaced used to use. Visually near-identical against the app's current theme values (both are light gray-blue borders in each mode), but decoupled from the semantic token means the avatar border won't follow if `--border` is ever rebranded, unlike the rest of the tab pill. Pre-existing in `AccountAvatar` since `spec-ux-rework2-batch-7.md` (already used this way on Event Detail since batch-8) -- this batch inherits it by reusing the component, doesn't introduce it.
  evidence: Found during this batch's own Blind-Hunter-style review (performed directly, `cline-cli`'s hub daemon was down -- see below). Not fixed since it's cosmetic and pre-existing to a frozen shared component, not specific to this batch's diff.
- `AccountAvatar`'s `alt` text (`account-avatar.tsx:44`, `altText = displayName || (username ? '@'+username : 'User avatar')`) falls through to `@username` for an empty-string `displayName`, whereas the raw markup this batch replaced would have rendered `alt=""` for the same input. `displayName` is typed as non-nullable `string` (`GetMySubscriptionsQuery`), so an empty string is a theoretically valid but never-observed-in-practice value (Instagram profile names are never scraped empty). Same class of degenerate-input edge case already accepted for `SubscribedAccountCard` in batch-7's deferred-work entry.
  evidence: Found during this batch's own Edge-Case-Hunter-style review. Not fixed since unreachable through real data.
- **Process note (root-caused after this batch shipped):** `cline-cli`'s hub daemon was confirmed broken for this entire batch (4/4 launches hung identically -- 3 implementation attempts, 1 review attempt -- each registering with the local hub and then going silent forever, per `~/.cline/data/logs/hub-daemon.log`). Implemented directly and performed the Blind Hunter / Edge Case Hunter review directly instead of delegating, per explicit user direction after the 3rd hang.
  Root cause found via `cline doctor`: `~/.cline/data/locks/hub/production.json` is a manifest recording the hub daemon's pid/port/authToken; force-killing a hung `cline`/hub process (`Stop-Process -Force`, needed because the process never responded to a graceful stop) leaves this manifest and its sidecar `production.json.instance.lock`(`-journal`) files behind uncleaned. A new `cline` invocation reads the stale manifest, tries to reach the dead hub at its recorded pid/port, and hangs indefinitely instead of detecting the dead pid and starting a fresh daemon -- this compounds across the session since every subsequent forced kill leaves a new stale manifest for the next invocation to trip over.
  **Fix:** run `cline doctor` first -- `hub healthy: no (pid=N)` with `N` not in `Get-Process` confirms a stale manifest; delete `~/.cline/data/locks/hub/production.json*` (all sidecars) and re-run `cline doctor` (should show `hub url: none`, `0 stale hub daemons`) before the next delegation. Verified fixed: a plain `cline --timeout 60 "..."` and a `cline --worktree --auto-approve true --timeout 90 --cwd . "..."` both completed cleanly afterward.
  evidence: `cline doctor` output before cleanup showed `hub healthy: no (pid=19536)`; confirmed pid 19536 was already dead via `Get-Process`. After deleting the manifest/lock files, `cline doctor` showed a clean `hub url: none` state, and two subsequent real invocations (plain and `--worktree`) both worked on the first try.

## Deferred from: `pnpm test` full-suite check during ux-rework2-batch-9 (2026-09-01)

- Two `packages/ui` tests fail purely from wall-clock date rollover, unrelated to any code change: `EventCard.test.tsx`'s "Today WITH a startTime provided" test (Masonry badge display behavior) uses real `new Date()` instead of a mocked clock, so as soon as real time crosses midnight past its fixture's intended "today" it renders "Yesterday" instead; `WeeklyCalendarView.test.tsx`'s "opens the week picker and calls onSelectWeek with the picked date" test has no `vi.useFakeTimers()`/`setSystemTime` at all (unlike two sibling test blocks in the same file that do), so the date-picker opens on the real current month and clicking day "10" now resolves to `2026-09-10` instead of the hardcoded expectation `2026-08-10`.
  evidence: Reproduced on a clean `git stash` of all batch-9 changes (proving pre-existing, not a regression) during `pnpm test`'s full-suite pass. Root cause is straightforward (add `vi.useFakeTimers()` + `vi.setSystemTime(...)` to both, matching the pattern already used elsewhere in `WeeklyCalendarView.test.tsx`) but out of scope for batch-9's own small Post Selection avatar change. Will keep resurfacing every session as wall-clock time advances until fixed.

## Deferred from: verification of ux-rework2-batch-8 (wire SubscribedAccountCard into Event Detail) (2026-08-31)

- `isSubscribedToAccount` (`EventDetailWrapper.tsx`) evaluates to `undefined`/`false` while `useGetMySubscriptionsQuery` is still loading, so an already-subscribed user briefly sees the "Subscribe" button flash before the query resolves and it flips to "Subscribed." Matches the same transient-loading-state pattern already present throughout this app (favorite state, calendar state, etc.), not a regression specific to this batch -- not fixed here since avoiding it would need a new loading-state prop threaded through the card.
  evidence: Surfaced independently by both the Blind Hunter and Edge Case Hunter review passes on `spec-ux-rework2-batch-8.md`'s diff.
- The `SubscribedAccountCard` render guard (`accountId && accountPlatform && accountUsername && accountHref`) means an event whose source account is missing any of these fields renders no account attribution at all -- the old bottom "Attributions" fallback that used to show at least `accountName`+`accountHref` was removed. Verified this is currently unreachable through the real data pipeline (all four fields derive from the same `sourceSocialMediaAccountProfile` object, and the backend schema marks `accountId`/`platform`/`username` non-nullable when that object exists -- so today, either all four are present or the whole object is null), but `EventDetailView` is a shared `packages/ui` component and a future caller feeding it partial/inconsistent props wouldn't get any fallback.
  evidence: Surfaced by the Edge Case Hunter review pass. Not fixed since the scenario isn't reachable through the only real caller today; worth a defensive fallback if a second `EventDetailView` consumer with different data-consistency guarantees is ever added.
- `EventDetailViewLabels.postedByLabel` is no longer referenced anywhere in `EventDetailView.tsx` (its only use was the removed bottom "Attributions" section) but remains in the labels type/prop. Harmless unused-string cruft, not worth a type-surface change in this batch.
  evidence: Surfaced by the Blind Hunter review pass.

## Deferred from: quick-dev planning of ux-rework2 SubscribedAccountCard wiring (2026-08-31)

- source_spec: none
  summary: Wire `SubscribedAccountCard` into the Post Selection page (`apps/web/src/app/[locale]/posts/select/posts-select-content.tsx`), replacing its current raw `<img>`/`User`-icon-fallback inline account display (no `AccountAvatar` reuse even) with the shared card.
  evidence: Split off in favor of wiring Event Detail first (pure addition, lower risk, and the only page where the card's "not yet subscribed" branch is actually exercised). Post Selection only shows posts from already-subscribed accounts, so `isSubscribed` would always be `true` there -- worth confirming that's still a useful application of the card (avatar+name+"Subscribed" display only, no functional subscribe click) before wiring.
- source_spec: none
  summary: Wire `SubscribedAccountCard` into the Subscribed Accounts settings page (`apps/web/src/app/[locale]/settings/account/subscriptions-content.tsx`), replacing its current `AccountAvatar` + name/platform badge + `SwipeToReveal`-wrapped `Trash2` unsubscribe button.
  evidence: Split off -- same reasoning as Post Selection (isSubscribed always `true` here, no functional subscribe path). Additionally has an unresolved design question: `SubscribedAccountCard` has no unsubscribe affordance at all (`isSubscribed: true` renders a plain, non-interactive "Subscribed" text). Before wiring this page, decide whether the existing `SwipeToReveal` + `Trash2` delete stays as an external wrapper around the card (card handles display only, swipe still handles removal) or whether the card itself needs a new `onUnsubscribe` prop added (a change to the frozen component's contract, would need its own mini-spec).

## Deferred from: verification of ux-rework2-batch-7 (shared SubscribedAccountCard component) (2026-08-31)

- `SubscribedAccountCard`'s `size="lg"` scales the composed `AccountAvatar` image but not the adjacent `displayName`/`username` text, which stays fixed-size regardless of `size`. No current caller uses `size="lg"` yet (component-only batch, no wiring), and the desired text scale at `lg` wasn't specified by the spec -- worth settling once a real `lg`-context caller exists rather than guessing now.
  evidence: Surfaced by the Edge Case Hunter review pass on `spec-ux-rework2-batch-7.md`'s diff.
- Degenerate input edge cases (empty `displayName`/`username`/`accountHref`) render a blank line, a dangling "@", or an inert same-page link respectively -- all true, but `account`/`accountHref` are required props matching this app's actual account data shape (no empty-string accounts exist in practice), so no validation was added. `isSubscribed: true` combined with `isSubscribing: true` is a nonsensical prop combination the component doesn't guard against -- correct caller usage never produces it (the `isSubscribing` flag is only meaningful while `isSubscribed` is still false, and a caller flips both together on mutation success).
  evidence: Surfaced by the Edge Case Hunter review pass. None of these are reachable through the component's own designed usage contract; logged in case a future wiring batch's real caller proves otherwise.

## Deferred from: verification of ux-rework2-batch-6 (sticky FilterHub header) (2026-08-31)

- After a user clicks the "Show filters" button to re-expand the header, focus is not explicitly moved anywhere (e.g. into the search input) -- it falls to the browser's default behavior when a focused element's visibility changes, which is generally to leave focus on the button itself (now visible again in the same position) rather than being lost, but this isn't verified across browsers and isn't as deliberate as moving focus to a specific sensible target.
  evidence: Surfaced by the Edge Case Hunter review pass on `spec-ux-rework2-batch-6.md`'s diff. A full fix would need `SearchBar` to forward a ref (it currently doesn't), which is outside this spec's declared scope (`EventDiscoveryPanel.tsx` and the new hook only).
- On first paint, `useCollapseHeaderOnScroll` initializes `isCollapsed` to `false` (matching the server-rendered HTML) and only measures real `window.scrollY` in a post-hydration `useEffect`. If a user's scroll position is already past the threshold when the page first becomes interactive (e.g. restored scroll position on a client-side back-navigation), there's a brief single-frame flash of the full header before it collapses. Does not produce an actual React hydration-mismatch error (the mismatch window is entirely within `useEffect`, after hydration completes) -- purely cosmetic, and Next.js App Router doesn't typically preserve scroll position across full page loads, only some SPA navigations.
  evidence: Surfaced by both review passes. Avoiding it fully would need reading scroll position synchronously before first paint (e.g. `useLayoutEffect` or a blocking inline script), which is more invasive than the benefit justifies here.

## Deferred from: verification of ux-rework2-batch-5 (calendar mobile collapsible days) (2026-08-31)

- `WeeklyCalendarView.tsx`'s mobile day-toggle content div is conditionally unmounted (not just CSS-hidden) when a day is collapsed. If a user's keyboard focus is inside that day's content when it collapses (via their own click, or in principle a re-render crossing local midnight), focus is dropped to `document.body` rather than moving somewhere predictable (e.g. back to the toggle button). Low real-world likelihood -- the most common trigger (the user's own collapse click) is itself the point of the interaction -- but not handled.
  evidence: Surfaced by the Edge Case Hunter review pass on `spec-ux-rework2-batch-5.md`'s diff.
- `dayOverrides` (the per-day collapse-toggle state map) never removes a key once set, even if a user toggles a day back to exactly its default state -- it just accumulates one small boolean entry per toggled date for as long as the component stays mounted. Negligible in practice (a handful of tiny string-keyed booleans, bounded by how many distinct dates one session's user could plausibly toggle), not worth the added complexity of pruning.
  evidence: Surfaced by the Blind Hunter review pass.
- The "Mobile Vertical List View (AC15)" test block's `getAllByText('Tech Workshop').length` assertion uses `toBeGreaterThan(0)` rather than an exact count -- pre-existing test style (not introduced by this batch), possibly deliberate given the fixture's multi-day segment could legitimately render more than once. Not verified either way; not worth the investigation cost for this batch.
  evidence: Surfaced by the Blind Hunter review pass.

## Deferred from: verification of ux-rework2-batch-4 (masonry-only card view) (2026-08-31)

- `home-content.tsx`, `feed-content.tsx`, `archive-content.tsx`, `favorites-content.tsx`, and the account page each render `<EventListView>` inside a `<div className="flex flex-col gap-4">` wrapper that now has only that one child (the sibling `ViewModeToggle` block it used to wrap alongside was removed). Purely cosmetic/dead markup, zero functional impact -- left alone rather than risk a multi-file JSX edit for no behavioral gain.
  evidence: Surfaced by the Blind Hunter review pass on `spec-ux-rework2-batch-4.md`'s diff.
- The `layoutSwitcherListLabel`/`layoutSwitcherMasonryLabel`/`layoutSwitcherAnnouncement` i18n keys (en/id locale files) are now unused after removing `ViewModeToggle` and its announcement effects, but were left in place -- harmless unused-string cruft, not worth a locale-file edit in this batch.
  evidence: Surfaced by the Blind Hunter review pass.
- A bookmarked/shared URL containing the now-removed `?layout=list` or `?layout=masonry` query param will keep that stale param in the address bar indefinitely (the app simply ignores it, no functional harm, but it's never cleaned up).
  evidence: Surfaced by the Blind Hunter review pass. Very low impact; would need a redirect/param-stripping rule to fully clean up.

## Deferred from: quick-dev planning of ux-rework2 P1 batch (2026-08-31)

- source_spec: none
  summary: Build a shared subscribed-account inline-card component (image, name/id, subscribe button/subscribed state, instagram-app icon fallback when no profile picture) reused across the Post Selection page, Subscribed Accounts page, and Event Detail (left of favorite/add-to-calendar). Builds on the existing `AccountAvatar` component (`packages/ui/src/core/account-avatar.tsx`).
  evidence: Split off the P1 batch to start with the smallest, most isolated items first, per user's explicit "split big scopes task" instruction. This is the biggest, most cross-cutting P1 item (new shared component + 3 call-site rewires) -- deserves its own dedicated spec.
- source_spec: none
  summary: Make FilterHub and the calendar/card view header sticky to the top; on scroll-down, collapse to a small "show header" button, and scrolling again re-shows the full header.
  evidence: Split off the P1 batch. New scroll-driven UI behavior, not related to the event list/card work being tackled first.
- source_spec: none
  summary: Calendar view on mobile -- make days collapsible; default collapsed for past days, default expanded for today and future days.
  evidence: Split off the P1 batch. Self-contained to the calendar view, independent of the other calendar items below.
- source_spec: none
  summary: (Merged) Calendar-view event-item layout unification ("use current mobile layout on both desktop & mobile") + the "show more" per-day overflow button, opening the same page filtered to that day's events (card-view) via the same query-params as other filters.
  evidence: Originally two separate triage items, planned as two separate batches (event-item unification looked like a small, self-contained S-M win). Investigation for this P1 batch found they are NOT independent: `WeeklyCalendarView.tsx`'s desktop block (lines ~540-645, `data-testid="desktop-calendar-view"`) is a fully separate dual-render from the mobile block (lines ~648-681, `data-testid="mobile-calendar-view"`) -- desktop renders `CalendarCard` with the default `variant="grid"` inside a capped 7-column day-grid with a "+N more" popover disclosure system (its own state, its own second `CalendarCard` render for the popover contents); mobile renders `variant="list"` in an uncapped vertical day-list with no popover concept at all. "Use mobile's layout on desktop" therefore means *deleting* desktop's entire cap/popover mechanism, not just restyling the card -- which is exactly the "why mobile shows all events on that day but desktop is limited" question the original "show more" item already flagged as unresolved. These need to be scoped together: does removing the cap (matching mobile) eliminate the need for a "show more" button on desktop entirely, or does desktop still need pagination/a cap for its own reasons (e.g. 7 columns of unbounded list content could get very tall)? Tests referencing the desktop-only behavior that would need rewriting either way: `WeeklyCalendarView.test.tsx`'s custom `desktop-calendar-view`-scoped `screen` wrapper (lines 8-68), the popover tests (~line 245, ~288), the grid-only tooltip/roving-tabindex tests (~316, ~340), and the explicit desktop-vs-mobile cap-divergence test (~614).

## Deferred from: verification of ux-rework2-batch-3 (dead link / error-message / duplicate-icon P0 fixes) (2026-08-31)

- `onboarding-api-key-step.tsx`'s `catch (err: any)` and inconsistent error logging vs. `api-key-form-dialog.tsx` (the latter `console.error`s the raw error before toasting, the former doesn't) both predate this batch's diff — this batch only added a new branch inside each existing catch block, it didn't touch the catch signature or logging. A future pass could standardize both call sites (and the two other GraphQL-error-branching call sites noted in the prior batch's deferred entry) on one shared error-handling helper.
  evidence: Surfaced by the Blind Hunter review pass on `spec-ux-rework2-batch-3.md`'s diff; confirmed pre-existing by reading the original file content before this diff (`err: any` and the `console.error` call were both already present).
- `api-key-form-dialog.tsx`'s pre-existing `const { toast } = await import("sonner")` inside its `catch` block (unmodified by this batch) means a network failure severe enough to break the dynamic import itself would leave the user with zero feedback. Pre-existing risk, not introduced or touched by this batch.
  evidence: Surfaced by the Blind Hunter review pass; confirmed pre-existing via the original file read before this diff was applied.
- The new error-message extraction (`onboarding-api-key-step.tsx`, `api-key-form-dialog.tsx`) only reads `err.response.errors?.[0]?.message`, silently ignoring a hypothetical second/third GraphQL error in the same response, and would show a whitespace-only string verbatim if the backend ever sent one. Matches the exact pattern already used by `report-dialog.tsx`/`subscribe-account-dialog.tsx` and was the explicitly spec-approved approach (`spec-ux-rework2-batch-3.md`'s Boundaries); the `createApiKey` resolver only ever throws one, non-whitespace message today, so this is a low-probability latent gap rather than an active bug.
  evidence: Surfaced by the Edge Case Hunter review pass. Worth a shared, hardened error-message-extraction helper (`errors.find(e => e.message?.trim()) ?? errors[0]`) if/when the broader error-handling-standardization pass (noted above) happens.

## Deferred from: verification of ux-rework2-batch-2 (Add to Calendar / favorite-sync P0 fixes) (2026-08-31)

- `EventCard.test.tsx`'s "Today WITH a startTime provided -> badge shows the formatted time" test (masonry badge suite from the prior `ux-rework2` batch) fails on a clean `master` checkout (no relation to this batch's changes) — it constructs `today = new Date()` and expects the masonry badge to show a formatted time, but the component renders "Yesterday" instead, meaning its day-diff calculation disagrees with the test's own local-time construction near a day boundary (likely a UTC-vs-local mismatch in the badge's day-diff logic vs. `Intl.DateTimeFormat`'s local formatting).
  evidence: Confirmed via `pnpm --filter @festgrid/ui test EventCard` on `master` with this session's own P0 changes fully stashed out — same failure, same stack trace (`EventCard.test.tsx:339`). Not caused by, or in scope for, `spec-ux-rework2-batch-2.md` (which never touches `EventCard.tsx`/`EventCard.test.tsx`).
- `EventDetailWrapper.tsx`'s `handleAddToCalendar` (pre-existing, unmodified by this batch's `Promise.all(changedIds.map(...))` logic) has no partial-failure recovery: if one schedule's `toggleCalendarAddition` mutation succeeds and a second one in the same `Promise.all` batch fails, the whole call rejects immediately with no rollback of the already-succeeded ones, and no record of which specific schedule(s) failed is surfaced to the user. A naive retry (re-clicking Confirm with the same selection) would re-toggle the already-succeeded schedule back off, since the mutation is a pure toggle with no idempotency key.
  evidence: Surfaced independently by both the Blind Hunter and Edge Case Hunter review passes on `spec-ux-rework2-batch-2.md`'s diff. Confirmed via direct read that this `Promise.all` pattern and the toggle-not-set mutation shape both predate this batch (this batch only added error announcement + re-throw on top of the existing catch block) — real, but out of scope for a P0 batch that was scoped to "silent failure," not "correctly recovers from mixed multi-schedule failure."
- `EventDetailWrapper.tsx`'s `toggleFavorite` `onSuccess` (added by `spec-ux-rework2-batch-2.md`) applies an unconditional `favoriteCount +/-1` delta to each patched list-cache item based only on the mutation's own before/after transition, without checking whether that cache item's `isFavorited` already matched the new value (e.g. because a concurrent background refetch updated it first). A low-probability race could drift a list's displayed count by one until the next full refetch.
  evidence: Surfaced by the Edge Case Hunter review pass. The three pre-existing per-page favorite mutation instances (`feed-content.tsx`, `home-content.tsx`, `favorites-content.tsx`) have the same unconditional-delta shape already, so this matches an established (if imperfect) codebase pattern rather than a new regression — logged for a future pass that hardens all four call sites together rather than one in isolation.
- `EventDetailWrapper.tsx`'s `toggleFavorite`/`toggleCalendarAddition` `onSuccess` handlers (both pre-existing structure, `spec-ux-rework2-batch-2.md` only added more reads inside the same already-unguarded block) read `data.toggleFavorite.isFavorited`/`data.toggleCalendarAddition.isAddedToCalendar` without null-checking `data.toggleFavorite`/`data.toggleCalendarAddition` themselves. A GraphQL response with an explicit `null` on that field (valid per a nullable schema field, no `errors` array to trigger `onError` instead) would throw an unhandled `TypeError` inside the success path.
  evidence: Surfaced by the Edge Case Hunter review pass. Confirmed pre-existing by reading the code that predates this batch's diff (the original `onSuccess` already read `data.toggleFavorite.isFavorited` unguarded for its `posthog.capture` call) — not a new defect, but worth a defensive-null-check pass across all four mutation `onSuccess` handlers together.

## Deferred from: quick-dev planning of ux-rework2 P0 batch (2026-08-31)

- source_spec: `_bmad-output/implementation-artifacts/spec-ux-rework2-batch-2.md`
  summary: Dead `/settings/subscriptions` link (real route is `/settings/account`) in `feed-content.tsx:301`, `posts-select-content.tsx:374`, and the redirect helper in `subscriptions-content.tsx:65`, plus 3 test fixtures asserting the dead path.
  evidence: Split off spec-ux-rework2-batch-2.md at the user's request to keep the spec within its 900-1600 token target; this was the lowest-risk, most mechanical of the 5 P0 items (a straight string swap), so it was carved off first.
- source_spec: `_bmad-output/implementation-artifacts/spec-ux-rework2-batch-2.md`
  summary: Backend error messages are swallowed on the frontend — confirmed at `onboarding-api-key-step.tsx:55-57` and `api-key-form-dialog.tsx:72-75` (both discard the real `createApiKey` `INVALID_API_KEY` message and show a generic toast). Investigation also found this is a project-wide pattern gap: even the call sites that correctly branch on GraphQL error `extensions.code` (`report-dialog.tsx:63-73`, `subscribe-account-dialog.tsx:74-83`) still show hand-picked generic strings, never `err.response.errors[0].message`.
  evidence: Split off to keep spec-ux-rework2-batch-2.md within its token budget. A future spec should scope this to the two `createApiKey` call sites per the user's original ask (not a full app-wide audit) unless the user explicitly asks to widen it.
- source_spec: `_bmad-output/implementation-artifacts/spec-ux-rework2-batch-2.md`
  summary: Duplicate favorite `Heart` icon on calendar-view event cards — `WeeklyCalendarView.tsx`'s `CalendarCard` renders one `Heart` for `schedule.isFavorited` (badge, line ~830-832) and a second independent `Heart` for `schedule.favoriteCount > 0` (count line, line ~843-847); both fire together whenever the current user has favorited an item with count > 0.
  evidence: Split off to keep spec-ux-rework2-batch-2.md within its token budget. Existing `WeeklyCalendarView.test.tsx` (~line 414-528) never exercises `isFavorited: true` combined with `favoriteCount > 0` on the same schedule, which is why this gap wasn't caught by tests.

## Deferred from: code review of 3-4k-moderator-actor-run-browser-and-replay-ui.md (2026-08-20)

- Actor-run cursor decoding accepts malformed base64/non-numeric values and can produce a `NaN` offset. Evidence: pre-existing Story 3-4j resolver at `apps/backend/src/schema/resolvers.ts:2839`; explicitly excluded from the 3-4k review-patch scope.
  **RESOLVED (2026-08-29):** Fixed via cline-cli (gemini-3.1-pro-preview) in an isolated worktree (`fix/tier2-deferred-batch`), independently reviewed and reverified before merge (commits `764b922`/`c512474`, merged to master `7c84ad5`). Decoding extracted into a new exported `decodeActorRunCursor()` helper in `resolvers.ts` that throws `GraphQLError` (`BAD_REQUEST`) on a non-integer or negative decoded value, instead of letting `NaN` reach the query. New direct unit tests added in `actor-runs-resolvers.test.ts` (no db mocking needed, since the helper is now a pure function) covering empty/valid/malformed-base64/non-numeric/negative cases. Independently reran `actor-runs-resolvers.test.ts` directly, both pre- and post-merge: 24/24 pass (up from the original file's 18 mostly-stub tests), lint clean.
- Actor-run `createdBefore` filtering compares against midnight at the start of the selected date, so the UI's end-date filter is not inclusive for the whole day. Evidence: pre-existing Story 3-4j resolver at `apps/backend/src/schema/resolvers.ts:2857`; explicitly excluded from the 3-4k review-patch scope.
  **RESOLVED (2026-08-29):** Fixed in the same batch as the cursor bug directly above (commit `764b922`) — new exported `endOfUtcDay()` helper in `resolvers.ts` extends the given date to `23:59:59.999` UTC before use in the `lte(...)` condition, so same-day results are no longer excluded. Direct unit tests added covering both a midnight input and a non-midnight input (both must land on the same day's end). The structurally-identical pattern also exists in the neighboring `unprocessedScraperPayloads`/`queryUnprocessedPayloads` resolver (`resolvers.ts`, search for `filters?.createdBefore` — a second occurrence) — deliberately left untouched, out of scope for this fix; noting it here as a new, not-yet-actioned finding for a future pass.
  - source_spec: none (found while fixing the item above)
    summary: `unprocessedScraperPayloads`'s `createdBefore` filter has the identical midnight-truncation bug as the actor-runs one just resolved above — likely also excludes same-day results from the moderator's unprocessed-payloads browser.
    evidence: Same code shape (`lte(unprocessedScraperPayloads.createdAt, new Date(filters.createdBefore))`), same root cause (date-only input from an HTML `<input type="date">`). Not fixed here — kept the Tier 2 batch scoped to what was already reviewed/agreed; the new `endOfUtcDay()` helper in `resolvers.ts` can be reused directly for this one.
    **RESOLVED (2026-08-29):** Fixed via cline-cli (gemini-3.1-pro-preview) in an isolated worktree (`fix/unprocessed-payloads-cursor-date`), independently reviewed and reverified before merge (commit `8871910`, merged to master). `queryUnprocessedPayloads` now reuses the existing `decodeActorRunCursor()`/`endOfUtcDay()` helpers directly rather than duplicating them — also fixed the identical cursor-NaN bug in this resolver (not just the date one), since both were the same shape as the already-fixed `queryActorRuns`. Independently reran `actor-runs-resolvers.test.ts` (covers the shared helpers) both pre- and post-merge: 24/24 pass, lint clean.
- The tracked root `.env` contains live-looking AWS, Firebase, Apify, Supabase, and other service credentials. Evidence: repository security issue observed during the 3-4k review; revoke and rotate all exposed credentials and remove the file from repository history before any production use. This is outside the Story 3-4k implementation diff.
  **CORRECTED (2026-08-29):** Re-checked while triaging this file — `.env` is NOT actually tracked by git. `git ls-files`/`git log --all -- .env` (after `git fetch origin`, non-shallow clone, no tags) show zero commits ever touching a file at that path on any local or origin branch; `.gitignore:9` excludes both `.env` and `apps/backend/.env`; a full `git fsck --unreachable` sweep (112 dangling blobs, 101 dangling commits — normal litter from deleted worktree/agent branches) found no `.env` path in any of them either. The "tracked"/"remove from repository history" framing in the original 2026-08-20 finding appears to have been a mistake — most likely the reviewer saw the live `.env` file sitting in the working directory (it does exist there, with what look like real credentials) and assumed that meant it was committed, without actually checking. **The credentials in the local `.env` file are still real, live, plaintext secrets on disk** — that part of the original concern stands and is worth rotating as routine hygiene regardless — but there is no evidence they were ever pushed to GitHub, so no history purge appears to be needed. If in doubt, cross-check GitHub's own Secret Scanning alerts for this repo directly (not accessible from this session — `gh` CLI isn't installed in this environment).

## Deferred from: code review of 0-1-initialize-pnpm-monorepo.md (2026-07-22)

- Missing next-intl integration vs. project i18n constraint — The app layout and page currently hardcode English text, directly violating project-context.md general architecture rules 14 & 15. Deferred: To address i18n setup in a dedicated workspace setup story

## Deferred from: code review of 1-1-create-initial-database-tables.md (2026-07-27)

- Vague local Postgres instance setup — deferred, pre-existing

## Deferred from: quick-dev fix of enum i18n rendering (2026-08-01)

- source_spec: `_bmad-output/implementation-artifacts/spec-enum-i18n-eventcard-fix.md`
  summary: Discovery page (`apps/web/src/app/[locale]/page.tsx`) never resolves the active route locale and never passes it as the `locale` prop to `EventCard`, so dates always render formatted as `en-US` regardless of whether the user is on `/en/` or `/id/`.
  evidence: Pre-existing — `EventCard`'s `locale` prop and its `en-US` default predate this change; `page.tsx` never wired it up. Surfaced by adversarial review while fixing the related enum-translation bug and documenting the "Locale-Sensitive Data Rendering" rule in project-context.md, which now covers dates too.
  **RESOLVED (2026-08-01):** Added a `ScopedLocaleProvider`/`useScopedLocale`/`useScopedTimezone` scoped context to `packages/ui` (see `packages/ui/src/hooks/useScopedLocale.tsx`); `apps/web/src/app/[locale]/layout.tsx` now wraps `<AppShell>` in `<ScopedLocaleProvider locale={...}>` using the resolved route locale (mapped to a region-qualified BCP-47 tag), so `EventCard` (and future locale-aware components) inherit the active locale without per-call-site prop drilling. Verified via unit tests of the context primitive and `EventCard` (`packages/ui`); **not yet verified by an integration/E2E test exercising the real `layout.tsx` → `page.tsx` → `EventCard` wiring** — see the new deferred item below. See `spec-locale-scoped-context.md`.
- source_spec: `_bmad-output/implementation-artifacts/spec-locale-scoped-context.md`
  summary: No integration or E2E test proves the route locale actually flows `layout.tsx` → `ScopedLocaleProvider` → `AppShell` → `EventCard` in the real app; the "RESOLVED" claim above rests on unit tests of the primitive against a hand-built provider, not the real component tree. `layout.tsx` is an async Server Component with no existing test precedent in this codebase (no `layout.test.tsx` exists for any route).
  evidence: Surfaced by adversarial review. A Playwright E2E case (switch locale, assert displayed date format changes) is the natural fit per the project's "testing trophy" philosophy — critical flows only — rather than a mocked Server Component unit test.
- source_spec: `_bmad-output/implementation-artifacts/spec-locale-scoped-context.md`
  summary: `EventCard` is a `'use client'` component but is still server-rendered for the initial HTML in the Next.js App Router. No app-wide `timezone` is sourced at `layout.tsx` yet, so `Intl.DateTimeFormat` omits `timeZone` and falls back to the host's local timezone — the server process's timezone during SSR vs. the browser's local timezone during hydration. If these differ, dates could hydration-mismatch on every card.
  evidence: Pre-existing risk (already true before `useScopedTimezone` was added, since `EventCard` never passed `timeZone` before either) but now more directly relevant since this change adds the timezone plumbing without wiring a real value at the app root. Surfaced by adversarial review.
- source_spec: `_bmad-output/implementation-artifacts/spec-enum-i18n-eventcard-fix.md`
  summary: `EventCategory`/`EventType` are hand-maintained in two independent places — `packages/shared-types/src/index.ts` and the GraphQL-codegen'd enum in `apps/web/src/generated/graphql.ts` — with nothing enforcing they stay in sync (a new enum member could silently fall back to raw display if `shared-types` lags codegen).
  evidence: Pre-existing architecture gap, unrelated to the translation-label fix itself; surfaced by adversarial review.
- source_spec: `_bmad-output/implementation-artifacts/spec-enum-i18n-eventcard-fix.md`
  summary: No mechanism (lint rule, codegen step, or test) keeps `EventCategory`/`EventType` members in sync across all four sources: `packages/shared-types`, `apps/web/locales/en.json`, `apps/web/locales/id.json`, and `generated/graphql.ts`. A new locale-parity test (`apps/web/locales/locales.test.ts`) now guards en.json↔id.json parity only.
  evidence: Broader than the current fix's scope; surfaced by adversarial review.
- source_spec: `_bmad-output/implementation-artifacts/spec-enum-i18n-eventcard-fix.md`
  summary: Pairing the translated "From"/"Mulai dari" price label with free-text `ticketPrice` values like `"Free"` (yielding "From  Free") was not reconsidered — may need a product decision on when to show/hide the price-from label based on value.
  evidence: Pre-existing UX question about `ticketPrice` display, not introduced by the label-translation fix; surfaced by adversarial review.

## Deferred from: quick-dev addition of RELIGION_AND_SPIRITUALITY category (2026-08-01)

- source_spec: none
  summary: `apps/backend`'s own GraphQL codegen (`apps/backend/codegen.ts`) generates the `Resolvers` type from a stub `src/schema/typeDefs.graphql` (`type Query { health: Boolean! }`), not from the real schema files under `src/schema/` (e.g. `events.graphql`) that are loaded separately at runtime via `readdirSync` in `server.ts`. Combined with `useIndexSignature: true` in that codegen config (which adds a catch-all index signature suppressing excess-property checks), `resolvers.ts` gets zero compile-time verification against the actual runtime schema — a typo'd or removed field/enum value in `events.graphql` would not be caught by `tsc`.
  evidence: Pre-existing architecture gap, unrelated to the category addition itself; surfaced by adversarial review while adding `RELIGION_AND_SPIRITUALITY` to `events.graphql`.
- source_spec: none
  summary: No test asserts that the backend's runtime-merged GraphQL schema (all `*.graphql` files under `src/schema/`, string-concatenated in `server.ts`) actually parses/builds successfully, or that a query touching a given `EventCategory` value round-trips end to end.
  evidence: Pre-existing test-coverage gap, not specific to this change; surfaced by adversarial review while adding `RELIGION_AND_SPIRITUALITY`.
- source_spec: none
  summary: This change is the first migration in the repo to add a value to an existing Postgres enum via `ALTER TYPE ... ADD VALUE` (previous category/type values were all part of the initial `CREATE TYPE` in `0000_cultured_ultragirl.sql`). Postgres has no `ALTER TYPE ... DROP VALUE` — once applied, removing or renaming `RELIGION_AND_SPIRITUALITY` requires recreating the whole `event_category` type and repointing every dependent column. No process doc currently flags this one-way-door risk for future enum additions.
  evidence: Inherent Postgres limitation, not a defect in this change; noted by adversarial review since this is the first migration of this kind in the repo.
  **CLOSED (Story 0.53, 2026-10-24):** moot for `event_category` specifically — Story 0.53 retired the type entirely (`DROP TYPE IF EXISTS "event_category"`, since the `events.categories` column was always `text[]` and never backed by this pgEnum), rather than further extending it. The underlying "no `ALTER TYPE ... DROP VALUE`" limitation remains a real Postgres constraint for any *other* enum that does back a live column, but no longer applies to this one.

## Deferred from: code review of 1-2a-create-posts-table-and-link-seeded-events-to-their-source-post.md (2026-08-03)

- Extra changes (generateSlug using crypto, RELIGION_AND_SPIRITUALITY) in the diff baseline. Pre-existing changes from other commits on master.

## Deferred from: quick-dev fix of missing-platform-field-in-post-inserts (2026-08-19)

- source_spec: `_bmad-output/implementation-artifacts/spec-fix-missing-platform-field-in-post-inserts.md`
  summary: `mapApifyItemToScrapedPost()` in process-apify-async-result.ts is called without await, causing the result to be a Promise instead of a ScrapedPost object.
  evidence: Pre-existing bug in line 16 of process-apify-async-result.ts. The check 'if (!post)' on line 17 will always be false (Promises are truthy), causing validation failures to be silently ignored. Surfaced by code review of the platform-field fix.
  **CORRECTED (2026-08-29):** Re-checked against current code while triaging this file — `process-apify-async-result.ts`'s call already reads `const post = await mapApifyItemToScrapedPost(item);` with the `await` present. No longer reproduces; closing as already-resolved (likely fixed incidentally by an unrelated later change, not separately tracked). No action taken.

- source_spec: `_bmad-output/implementation-artifacts/spec-fix-missing-platform-field-in-post-inserts.md`
  summary: instagram-adapter.ts line 234 uses AND logic ('if (!item.caption && !item.timestamp)') instead of OR to validate posts, allowing incomplete posts with either field missing to pass through.
  evidence: Pre-existing bug. According to the comment, both caption AND timestamp are required, but AND logic only detects missing posts when BOTH are absent. A post with caption but no timestamp passes through as valid despite violating the schema. Surfaced by code review.
  **RESOLVED (2026-08-29):** Fixed via cline-cli (gemini-3.1-pro-preview) in an isolated worktree (`fix/tier1-deferred-batch`), independently reviewed and reverified before merge (commit bf5126c, merged to master `4e4f221`). `isNotFoundItem()`'s post-validation condition changed from `&&` to `||`, matching its own comment's stated contract. Also fixed the identical profile-validation bug below in the same commit. Independently reran `src/lib/scraper/instagram-adapter.test.ts` directly (not via `pnpm test`, which does not reach this file — see the glob-bug entry below) both in the worktree and on master post-merge: 21/21 pass, including 2 pre-existing "both fields missing" cases (still pass under the new `||` logic) and 4 new "only one field missing" cases the dispatch added. `pnpm --filter backend lint` showed no new warnings in either touched file. A third, pre-existing test (profile-lookup fixture lacking `biography`) would have broken under the corrected logic; the dispatch caught this and added the missing field to keep that fixture's original "valid profile" intent correct — reviewed and confirmed sound, not a workaround.

- source_spec: `_bmad-output/implementation-artifacts/spec-fix-missing-platform-field-in-post-inserts.md`
  summary: instagram-adapter.ts line 238 uses AND logic ('if (!item.fullName && !item.biography)') instead of OR to validate profiles, allowing incomplete profiles with either field missing to pass through.
  evidence: Pre-existing bug. Valid profiles require both fullName AND biography, but AND logic only detects missing profiles when BOTH are absent. A profile with only one field passes through as valid, allowing malformed data into the database. Surfaced by code review.
  **RESOLVED (2026-08-29):** Fixed in the same commit as the post-validation bug directly above — see that entry for detail.

- source_spec: `_bmad-output/implementation-artifacts/spec-fix-missing-platform-field-in-post-inserts.md`
  summary: instagram-adapter.ts line 300 calls recordProviderUsage with items.length instead of mappedPosts.length, counting unfiltered items including those that failed validation.
  evidence: Pre-existing bug. The mappedPosts array (line 297) contains only successfully validated posts, but usage accounting counts all items in the unfiltered array. This inflates vendor usage metrics by billing for items that failed validation and were never persisted. Surfaced by code review.
  **CORRECTED (2026-08-29):** Re-checked while triaging this file — this is not a bug. `instagram-adapter.test.ts`'s "getNewestPosts filters out invalid items and returns only valid ones" test explicitly asserts usage is recorded for the raw `items.length` (3), with an inline comment: "Verify usage recorded for all 3 items (Apify bills regardless of validation)." That's a deliberate, tested design choice — Apify's own billing is presumably per item returned by the actor regardless of what our AJV validation later does with it, so `items.length` is the correct count for capacity/budget tracking, not `mappedPosts.length`. The original code-review finding appears to have assumed "usage" meant "successfully persisted posts" rather than "vendor-billed items" — closing as invalid, no code change made.

- source_spec: `_bmad-output/implementation-artifacts/spec-fix-missing-platform-field-in-post-inserts.md`
  summary: process-brightdata-result.ts line 27 uses an unchecked type assertion ('as string') on brightDataRecord.date_posted, masking potential type mismatches with the API.
  evidence: Pre-existing pattern. If Bright Data API returns date_posted as a number (milliseconds) or null, the assertion hides the type mismatch. Line 36 passes this to new Date(), which may produce incorrect timestamps if the source data format changes. Surfaced by code review.

## Deferred from: root `pnpm lint` cleanup (2026-08-21)

- source_spec: none
  summary: `apps/backend` has 868 pre-existing lint warnings (mostly `@typescript-eslint/no-explicit-any`, plus a handful of `no-unused-vars` and `turbo/no-undeclared-env-vars`) spread across most of `src/` and `scripts/`, e.g. `src/env.ts`, `src/lambdas/*.ts`, `src/webhook-dev-server.ts`. `apps/backend/package.json`'s `lint` script had `--max-warnings 0`, which made every `pnpm lint` (including at the repo root via turbo) fail on these pre-existing warnings even when a given change touched none of the affected files.
  evidence: Surfaced while fixing unrelated `no-explicit-any` warnings in `@festgrid/graphql-select` and `@festgrid/domain` flagged by the same root `pnpm lint` run; `apps/backend` has no uncommitted changes, so the 868 warnings are pre-existing debt, not a regression. `--max-warnings 0` removed from `apps/backend/package.json`'s `lint` script (2026-08-21) so root lint isn't blocked by this backlog; the underlying warnings still need to be worked through and `--max-warnings 0` restored once they're clear.

## Deferred from: quick-dev UI fixes batch (2026-08-28)

- source_spec: `_bmad-output/implementation-artifacts/spec-ui-quick-fixes-batch.md`
  summary: `persistScrapedPost` (`apps/backend/src/lib/posts/persist-scraped-post.ts:47-52`) returns an already-known post row unchanged on re-scrape, so `videoUrl` (and any other field added to the schema after a post's first scrape) never backfills — any post first persisted before `posts.video_url` existed (migration `0036`, 2026-08-25) has `video_url = NULL` permanently, even though a fresh scrape of the same URL today returns a populated `videoUrl`.
  **RESOLVED (2026-08-29):** Fixed via cline-cli (gemini-3.1-pro-preview) in an isolated worktree (`fix/tier2-decisions-batch`), independently reviewed and reverified before merge (commit `269bd14`, merged to master). Scoped narrowly to backfilling only `videoUrl` and `imageUrl` (+ `imageUrlExpiresAt`, derived from `imageUrl`) when the stored row has them null and the fresh scrape doesn't — deliberately excludes `content`/`locationName`/`ownerDisplayName`/`ownerUsername`/`hashtags`/etc., since those may carry a human/AI correction a re-scrape must never silently overwrite. Only backfills a null field; never overwrites an already-populated one. Two new tests added confirming both the backfill and the no-overwrite guarantee; independently reran `persist-scraped-post.test.ts` directly (glob bug still applies to this file) both pre- and post-merge: 10/10 pass, lint/tsc clean. Does not touch already-existing rows via a migration — this only affects future re-scrapes going forward, which was the agreed scope (no decision needed about historical backfill).
  evidence: Confirmed end-to-end (Instagram adapter → `posts.video_url` column → GraphQL resolver → `Event.videoUrl`) is wired correctly for any post persisted after the column/adapter mapping shipped; the dedupe short-circuit is explicit, intentional, and tested (`persist-scraped-post.test.ts:46-67`, comment: "updated content should be ignored as row is returned unchanged"), so this isn't a simple one-line fix — a real fix needs a decision on whether to (a) add a narrow update path in `persistScrapedPost` for null media fields specifically, without risking overwriting human/AI-corrected data on other fields, or (b) run a one-off backfill job re-fetching/replaying already-persisted posts. Surfaced by the user while dev-testing the `ui-quick-fixes-batch` branch, on a real post (`Dci_mTlzRE8`) with a populated `videoUrl` in the raw Apify payload but null in the app. Also noted in Story 3-3a's Dev Agent Record (`_bmad-output/implementation-artifacts/3-3a-create-posts-table-and-persist-scraped-posts.md`) since that's where `persistScrapedPost`'s dedupe behavior was originally implemented.

## Deferred from: quick-dev fix of posts-videourl-originalposturl-passthrough (2026-08-28)

- source_spec: `_bmad-output/implementation-artifacts/spec-posts-videourl-originalposturl-passthrough.md`
  summary: The Bright Data raw-record→`ScrapedPost` mapping (URL/caption/date extraction, `videos` array extraction, candidate construction, AJV validation) is implemented twice — once in `process-brightdata-result.ts`, once in `replay-actor-run.ts`'s Bright Data branch — with no shared helper.
  evidence: Pre-existing duplication (already true for the URL/caption/date/imageUrl mapping before this change); this fix necessarily extended both copies in parallel to add `videoUrl`/`originalPostUrl` extraction, since a shared helper didn't already exist and introducing one was out of scope for a narrow field-passthrough fix. Surfaced by adversarial review of this change, which also flagged the two copies already beginning to diverge in how they handle a malformed `date_posted` value. A future story should extract a single `mapBrightDataRecordToScrapedPost()` used by both call sites.
  **RESOLVED (2026-08-29):** Fixed via cline-cli (gemini-3.1-pro-preview) in an isolated worktree (`refactor/dedupe-brightdata-mapping`), independently reviewed and reverified before merge (commits `87cbc1c`/`1e4ab2c`, merged to master `cb4ed7d`). Extracted the shared `mapBrightDataRecordToScrapedPost()` (new file `apps/backend/src/lib/scraper/brightdata-record-mapper.ts`) used by both `process-brightdata-result.ts` and `replay-actor-run.ts`'s Bright Data branch. This is a deliberate behavior change, not pure cleanup: made `process-brightdata-result.ts`'s more complete behavior (calling `persistUnprocessedPayload()` on both the malformed-`date_posted` and failed-AJV-validation paths) the single shared behavior — `replay-actor-run.ts` previously only `console.warn`ed on those same paths with no audit trail, so a moderator had no way to see why a replayed record was dropped. New tests directly cover the shared function (valid/malformed-date/missing-URL/failed-validation cases) and a new `replay-actor-run.test.ts` (this file had zero prior test coverage) proves the fixed behavior end-to-end: a malformed record replayed today produces a real `unprocessedScraperPayloads` row. Independent review caught and fixed one real issue before merge: the new test file's `before`/`afterEach` did an unscoped `db.delete(unprocessedScraperPayloads)` wiping the whole table, unlike every sibling test file which scopes its cleanup — fixed to scope by this file's own postUrls. Independently reran all three touched/new test files both pre- and post-merge: 13/13 pass, tsc/lint clean.

- source_spec: `_bmad-output/implementation-artifacts/spec-posts-videourl-originalposturl-passthrough.md`
  summary: **Significant, likely production-impacting:** `apps/backend`'s `test` script (`"test": "cross-env NODE_ENV=test tsx --test --test-concurrency=1 src/**/*.test.ts"`) does not actually reach test files nested two or more directories under `src/` — e.g. every file under `src/lib/scraper/` and `src/lib/posts/` (20 files, including `persist-scraped-post.test.ts`, `process-brightdata-result.test.ts`, `process-apify-async-result.test.ts`, `scraper-actor-run-linking.test.ts` — all touched by this change). `pnpm test` reports "267 tests, 267 pass" while silently never executing any of them.
  evidence: Directly confirmed by planting a deliberate `assert.strictEqual(1, 2)` failure inside `persist-scraped-post.test.ts` and re-running `pnpm test` (via both this session's Bash tool and PowerShell) — the pass/fail counts (267/267/0) did not change at all, proving the file never ran. Invoking `tsx --test` on the same glob string directly (quoted, bypassing the package.json script) picks up a much larger and slower-running set of tests, confirming Node's own recursive glob resolution works correctly when it actually gets the unexpanded pattern — something in the `pnpm test` invocation path is pre-expanding `src/**/*.test.ts` non-recursively before tsx ever sees it. All verification in this change's own spec was instead done via explicit per-file `tsx --test <literal-path>` invocations, which do work correctly. This needs its own investigation (likely: quote the glob in package.json, or switch to a test runner with reliable recursive discovery) — a fix could surface a wave of previously-invisible failures across unrelated files, so it deserves a dedicated pass, not a drive-by fix. Worth flagging as urgent: if CI runs this same script the same way, a large fraction of this project's backend test suite may not be providing any actual coverage today.
  **RESOLVED (2026-08-29):** Fixed via cline-cli (gemini-3.1-pro-preview) in an isolated worktree (`fix/pnpm-test-glob-bug`), independently reviewed and reverified before merge (commit `6c382fb`, merged to master). Root cause confirmed via a `process.argv`-logging probe (not just asserted): `pnpm run test` on this Windows setup invokes scripts through a shell (PowerShell/cmd) that pre-expands the unquoted `src/**/*.test.ts` non-recursively — matching only files exactly one directory deep under `src/` — before `tsx` ever receives it. Fixed by quoting the glob; the same unquoted-`**`-with-`tsx --test` pattern was also found and fixed in `apps/infrastructure/package.json` and `packages/domain/package.json`. Verified via the planted-failure technique both ways (unreachable before, caught after). Independently reran the full, now-actually-complete suite twice (570 tests, up from the old broken glob's ~267) — 545–547/570 pass depending on run, 23–25 fail; the exact failing set varies slightly between runs, itself evidence the failures are order/state-dependent rather than deterministic per-test bugs. See the new finding immediately below — this backend test suite has apparently never been run as one combined process before today, and several files leak state (shared DB rows, likely shared in-memory mock/seam state) into each other now that they finally do. Two of the ten failing suites are already-diagnosed instances of a bug class fixed twice elsewhere this session (non-UUID test fixture IDs); the rest need a dedicated test-isolation hardening pass, deliberately not attempted in this same fix per the same "dedicated pass, not a drive-by fix" principle this item itself was flagged with originally.
  - source_spec: none (found while fixing the item above)
    summary: With the glob bug fixed and the full `apps/backend` test suite finally running as one combined process for the first time, 23–25 of 570 tests fail — but only when run together; individually, several of these files were independently reverified passing 100% earlier this same session (e.g. `brightdata-record-mapper.test.ts`, 13/13 in isolation, twice). The failing suites, from a real full run: `geolocation/adapter.test.ts` ("adapter resolveLocation integration"), `geoapify-client.test.ts` (3 subtests: geocodeAddress/reverseGeocode/getPlaceDetails, each "Expected values to be strictly deep-equal"), `get-subscribers-for-notification.test.ts` ("Must have at least three seeded users"), `send-dangerous-report-moderator-alerts.test.ts` (expects exactly 2/0 moderators, gets 3/1), `brightdata-record-mapper.test.ts` (asserts the entire `unprocessedScraperPayloads` table is empty via a bare `db.select().from(unprocessedScraperPayloads)` with no filter — true only in isolation), `stale-job-sweep.test.ts` and `subscribe-to-account.test.ts` (non-UUID test fixture IDs, e.g. `"profile-1788020202153"` / `"user-1788020240317"` — same bug class as `trigger-apify-for-target.test.ts`, already fixed twice this session), and `api-keys.test.ts` ("createApiKey ... fail-open" gets a real `INTERNAL_SERVER_ERROR` GraphQL error instead of its expected mocked outcome — the strongest single signal of in-memory seam/mock state leaking across files sharing one Node process, not just DB state).
    evidence: Surfaced directly by fixing the glob bug above; confirmed via two independent full-suite runs (cline's own capture, and a separate fresh run by Claude), which produced slightly different fail counts/sets (23 vs 25) for the identical code — strong evidence of run-order/state-dependent flakiness rather than deterministic per-file bugs. Needs a dedicated pass: likely candidates are (a) auditing every test file with shared-fixture-count or whole-table-emptiness assertions and scoping them to the file's own rows/IDs instead (the `brightdata-record-mapper.test.ts`/`send-dangerous-report-moderator-alerts.test.ts`/`get-subscribers-for-notification.test.ts` class), (b) auditing every test file that overrides a module-level seam/mock function (e.g. `setAttemptApifyAsyncTrigger`-style patterns) for a `t.after`-style restore to prevent leaking into the next file in the same process, and (c) the two already-diagnosed non-UUID-fixture files, which are trivial fixes matching an established pattern and worth doing separately from (a)/(b).
    **PARTIALLY RESOLVED (2026-08-30):** Fixed the (c) sub-item — `stale-job-sweep.test.ts` and `subscribe-to-account.test.ts` — via cline-cli (gemini-3.1-pro-preview) in an isolated worktree (`fix/stale-job-sweep-subscribe-fixtures`), independently reviewed and reverified before merge (commit `3516aa9`, merged to master). Both were more than a bare `randomUUID()` swap: `stale-job-sweep.test.ts` inserted a `socialMediaAccountProfiles` row but never captured its real generated `id`, then wrongly reused the fake `accountId` string as if it were that `id` — including in its own cleanup query, which had therefore never actually deleted anything, a second bug beyond the UUID syntax error. `subscribe-to-account.test.ts` needed a real seeded `users` row (`subscriptions.userId` has a cascading FK). Both fixed via `.returning()`-captured real ids, matching the established `apify-pending-jobs-store.test.ts` pattern. Getting the code path to actually execute for the first time surfaced two further, legitimate requirements: `subscribe-to-account.test.ts` needed `SCRAPING_QUEUE_URL` set to a dummy value (an already-established pattern, identical to `enqueue-scrape-job.test.ts`/`trigger-scrape-for-account.test.ts`) so its mocked Apify trigger actually gets invoked, plus an adapter-registration import for the one subtest that exercises the real, unmocked Bright Data fallback path — independently verified that real Bright Data/SQS calls in that path fail fast with clean client-side errors (missing token, invalid dummy address) rather than hanging. Also widened one assertion in `stale-job-sweep.test.ts` (added `PENDING` alongside `EXPIRED`/`COMPLETED`) — verified this is correct, not scope creep: the sweep only updates job status after a successful vendor fetch, and this file's real vendor call is expected to fail in this environment per its own pre-existing comment, so `PENDING` is a legitimately reachable outcome that was simply never exercised before the fixture bug hid it. Independently reran both files directly both pre- and post-merge: 7/7 pass, tsc/lint clean (one new lint warning, `SCRAPING_QUEUE_URL is not listed as a dependency in turbo.json`, confirmed to already exist identically in two sibling test files). (a) and (b) — the broader test-isolation hardening — remain open.
    **(a) also RESOLVED (2026-08-30):** Fixed all three files via cline-cli (gemini-3.1-pro-preview) across two isolated worktrees, independently reviewed and reverified before merge (commits `3bcf704` + `c636d0c`/merge for `brightdata-record-mapper.test.ts`/`get-subscribers-for-notification.test.ts`; `1cf5742` for `send-dangerous-report-moderator-alerts.test.ts`, on a second dispatch attempt after the first crashed mid-edit with real syntax errors and was discarded rather than patched). `brightdata-record-mapper.test.ts`'s whole-table-emptiness assertions converted to count-delta checks (also improved to look up the specific new row by `postUrl` instead of assuming index `[0]`, since other files' rows can now legitimately be present). `get-subscribers-for-notification.test.ts` now creates and cleans up three dedicated test users instead of borrowing `db.select().from(users).limit(3)`. `send-dangerous-report-moderator-alerts.test.ts` was the hardest of the three: the function under test queries ALL `users` with `role='moderator'` globally with no scoping possible, and this project's own seed data includes a real moderator account — so the "exactly 2" and "exactly 0" moderator-count assertions across all four subtests were checking claims that were never actually true against a properly-seeded shared DB. Fixed by relaxing exact counts to `>=` (the real seed moderator legitimately reappears in later subtests once restored — confirmed directly in the test's own log output) and, for the zero-moderators case, temporarily demoting any other real moderators' `role` to `'user'` (an UPDATE, never a delete+reinsert, so no row `id` is ever touched) inside a `try`/`finally`. Independently verified with extra care given this touches real account data: the file run directly twice back-to-back post-merge (5/5 pass both times, proving the restore leaves the DB re-runnable), plus a separate raw query confirming the real seed moderator row is intact afterward with `role` correctly restored and its original `id` unchanged. Only (b) — auditing for leaked module-level seam/mock state across files, evidenced by `api-keys.test.ts` and possibly `geolocation/adapter.test.ts`/`geoapify-client.test.ts` — remains open.
    **(b) scoped via a full audit (2026-08-30):** Dispatched an investigation-only pass via cline-cli (gemini-3.1-pro-preview) that produced `_bmad-output/implementation-artifacts/spec-test-isolation-seam-audit.md` (merged `21bcc20`) — every one of the 22 `export function set<X>(...)` seam-mocking functions in `apps/backend/src` audited for restore hygiene: 3 SAFE, 3 N/A (never called from a test), 9 LEAK (mocked, never restored), 6 LEAK RISK (restored, but to a hardcoded mock instead of the real implementation). 16 distinct test files affected — full per-seam evidence and recommended fix in the report; being worked through in batches, tracked as new entries below as each batch lands. Independently spot-checked before merge, not trusted blind: reran both `geolocation/adapter.test.ts` and `geoapify-client.test.ts` standalone myself and confirmed the report's surprising conclusion — **neither is actually a seam leak**, both fail even in complete isolation. Traced the real root cause deeper than the report's own suggested fix: `geoapify-client.ts`'s three mapping functions unconditionally assign `city`/`province` even when `undefined`, so a live-fetch result and the same result re-read from a `geolocation_cache` hit (jsonb round-trip silently drops `undefined` keys) return different shapes for equivalent data — a real source inconsistency, not just an overly-strict test assertion.
    **RESOLVED (2026-08-30) — geolocation piece:** Fixed via cline-cli in an isolated worktree (commit `b770b06`, merged to master). Conditionally omits `city`/`province` in all three functions (`geocodeAddress`/`reverseGeocode`/`getPlaceDetails`), matching the conditional-spread convention already used elsewhere in this codebase for optional fields; deliberately left `timezone` untouched (same latent shape, but not currently failing anything, out of scope) and neither test file needed changes (both already expected the now-correct shape). Independently reran both files pre- and post-merge: 15/15 pass, tsc/lint clean.
    **RESOLVED (2026-08-30) — seam batch A (5 of 16 files):** Fixed via cline-cli in an isolated worktree (commit `37eb15f`, merged to master) — `enqueue-post-for-processing.test.ts`, `enqueue-scrape-job.test.ts` (both `setSendSqsMessage`), `email/adapter.test.ts` (`setSesClient` + `setDecryptApiKey`), `system-errors.test.ts` (`setSesClient`), `ai-processor/rehost-post-image.test.ts` (`setS3ClientInstance`). Diff matched the specified fix exactly with zero deviations across all 5 files. Independently reran all 5 together (21/21 pass) both pre- and post-merge, tsc/lint clean. 11 files remain across the rest of the audit's LEAK/LEAK RISK list.
    **RESOLVED (2026-08-30) — seam batch B (4 of 16 files):** Fixed via cline-cli in an isolated worktree (commit `8445907`, merged to master) — `ai-gateway/adapter.test.ts` (`setCallGeminiGenerateContent` + `setDecryptApiKey`), `ai-gateway/system-key-adapter.test.ts` (`setCallGeminiGenerateContent` — a second seam this file mocks, alongside `setCallGemini` which it already restored correctly), `ai-processor/process-ai-job.multi-subscriber-quota.test.ts` (`setCallGeminiGenerateContent` + `setDecryptApiKey`), `ai-processor/resolve-account-and-locations.test.ts` (LEAK RISK: `t.afterEach` was resetting `setResolveLocationSeam` to a hardcoded `async () => ({})` stub instead of the real implementation — fixed to capture and restore the real one). Diff matched spec exactly, zero deviations. Independently reran all 4 together (21/21 pass) both pre- and post-merge, tsc/lint clean.
    **RESOLVED (2026-08-30) — seam batch C, `process-ai-job.test.ts` (1 of 16 files, but 6 seams):** Fixed via cline-cli in an isolated worktree (commit `97b1835`, merged to master). This file's own `t.afterEach` already ran after every subtest but reset all its seams to hardcoded fake stubs instead of the real implementations — the worst version of the bug, since it actively poisoned every later test file rather than just failing to clean up. Fixed by capturing all real implementations before any mocking and restoring to them in both `t.afterEach` and the existing `t.after` (defense in depth). Found and fixed a sixth leaking seam (`setResolveLocationSeam`) the original audit missed — it only caught this exact seam leaking in `resolve-account-and-locations.test.ts` (batch B) and didn't notice this file independently mocks and mis-resets the same seam too; caught during pre-dispatch verification of the file's current code, not trusted blind from the audit's list. Independently reran the file (16/16 pass) both pre- and post-merge, tsc/lint clean (warning count unchanged from master). 6 files remain (batch D: `schema/extraction.test.ts`, `scraper/fetch-vendor-run-output.test.ts`, `scraper/instagram-adapter.test.ts`, `scraper/trigger-apify-for-target.test.ts`, `subscriptions/subscribe-to-account.test.ts`, `ingestor/process-ingestion-job.test.ts`).
    **RESOLVED (2026-08-30) — seam batch D, all 22 seams now addressed (6 of 16 files):** Fixed via cline-cli in an isolated worktree (commit `59ac9ea`, merged to master) — `extraction.test.ts` (3 seams, first of its two `test()` blocks only), `instagram-adapter.test.ts` (`setCallApifyActor`), `fetch-vendor-run-output.test.ts` (3 seams, no prior cleanup hook existed at all), `trigger-apify-for-target.test.ts` (`setAttemptApifyAsyncTrigger`, also removed a dead never-used `const originalTrigger` line left over from an abandoned earlier fix attempt), `subscribe-to-account.test.ts` (`setAttemptApifyAsyncTrigger`), `process-ingestion-job.test.ts` (LEAK RISK: nested `t.after` was resetting `setSendEventNotificationsSeam` to a hardcoded no-op instead of the real implementation). Diff matched spec exactly, zero deviations. Independently verified 5 of 6 files together (57/57 pass) both pre- and post-merge, tsc/lint clean.
    The sixth file, `subscribe-to-account.test.ts`, surfaced a real, confirmed **pre-existing bug unrelated to this batch's own change** — logged as a new finding immediately below. This batch's capture/restore edit to that file is itself correct and stays merged; the underlying bug needs its own dedicated investigation.
  - source_spec: none (found while independently verifying seam batch D)
    summary: `subscribe-to-account.test.ts`'s "triggers Apify async and skips SQS when async succeeds" subtest's `setAttemptApifyAsyncTrigger` mock is never actually invoked (`apifyAsyncCalled` stays `false`) — the real, unmocked trigger path runs instead and creates a genuine `scraper_actor_runs` row, which then breaks that same file's later `t.afterEach` cleanup with `update or delete on table "social_media_account_profiles" violates foreign key constraint "scraper_actor_runs_profile_id_..."`, cascading into 2 more subtest failures. Confirmed independent of the pnpm-test-glob-bug/cross-file-leak class of issue this session has otherwise been chasing — this one reproduces running the file completely alone.
    evidence: Proven independent of seam batch D's own edit two ways: (1) reverting just this file's diff back to master's content and rerunning alone reproduces identically; (2) running current master's own already-merged, unmodified copy of this file reproduces the exact same failure. Also confirmed NOT simple test-pollution from a prior broken run leaving stale rows behind (the file's hardcoded, non-unique `account-123`/`account-456`/`account-789` account IDs make that a real, separate hygiene issue too, and leftover rows from earlier verification runs this session were found and cleaned up in both the worktree and master's test DB) — a fully fresh run with no leftover data still reproduces it. Needs real investigation: whether `subscribeToAccount()` → `triggerScrapeForAccount()` → `attemptApifyAsyncTrigger()` actually goes through the seam's live `let` binding on every call path, or whether something (possibly the `register-adapters.js` side-effect import, or a capacity-check short-circuit) causes the real implementation to run regardless of the mock. Separately, this file's hardcoded (not `Date.now()`-suffixed) account IDs across its three subtests are themselves a latent test-isolation risk worth fixing alongside whatever the root cause turns out to be.
    **RESOLVED (2026-08-31), and the root cause was different from what it looked like:** Dispatched a real investigation via cline-cli (gemini-3.1-pro-preview) in an isolated worktree. Cline's first answer was wrong — it claimed a generic "tsx/esbuild sometimes breaks ESM live bindings for named imports" and shipped a namespace-import (`import * as triggerApify from ...`) change to production code (`trigger-scrape-for-account.ts`) as the "fix." That claim doesn't hold up: the exact same named-import + `set<X>()` seam pattern is used successfully by ~20 other files in this codebase (see the batch A–D entries above), so a codebase-wide transpiler quirk would have broken all of them, not just this one. Independently verified before merging by isolating the variable: reverted cline's production-code change and reran the file — it passed cleanly (4/4). Reverted the test file too, back to fully original unmodified master content (hardcoded IDs, plain named import, zero changes at all) and reran against the current DB — it *also* passed cleanly. That's dispositive: this was never a production bug. The true cause was self-inflicted test-data pollution — this file was rerun many times this session with the same hardcoded, colliding account IDs (`account-123` etc.), and because the bug's own symptom (an FK violation) blocked each run's own cleanup, leftover `social_media_account_profiles`/`scraper_actor_runs` rows accumulated across runs. Once a stale `account-123` profile row already exists, `subscribeToAccount()`'s initial `select` finds it immediately and skips the entire first-subscription branch (capacity check + `triggerScrapeForAccount` + the seam call) — explaining both "mock never invoked" and "a real `scraper_actor_runs` row exists" without touching any application code. The earlier "fully fresh run reproduces it" claim in the evidence above did not check every FK-linked table thoroughly enough to catch this. Fix merged (commit `fa8b72a`, merge `b5dff95`): suffixed the three account IDs with `Date.now()` per run, matching the sibling-file pattern already used elsewhere (`apify-pending-jobs-store.test.ts`, `trigger-apify-for-target.test.ts`) — no production code changed. Independently reran the file directly twice back-to-back post-merge: 4/4 pass both times, tsc/lint clean.

- source_spec: `_bmad-output/implementation-artifacts/spec-posts-videourl-originalposturl-passthrough.md`
  summary: The `unprocessed_scraper_payloads.context` jsonb column is double-JSON-encoded on write — it stores a JSON string scalar (e.g. `"{\"source\":...}"`) rather than a JSON object, even though `persistUnprocessedPayload()` passes a plain JS object to drizzle. A naive `context->>'accountId' = ...` query matches zero rows against real data; unwrapping once via `(("context"#>>'{}')::jsonb)->>'accountId'` is required.
  evidence: Confirmed via a raw SQL probe (`select context, pg_typeof(context), context::text from unprocessed_scraper_payloads`) during this change: `pg_typeof` reports `jsonb`, but the column's text form is itself an escaped JSON string, not an object — a genuine driver/schema serialization bug, not a query-syntax mistake. `apps/backend/src/schema/resolvers.ts:2778` has an existing production filter (`context->>'source' = ...`) that queries this exact column the same single-level way — if all rows are double-encoded this way, that filter may always be silently matching zero rows in production. Worth an urgent, dedicated look: check whether `rawPayload` (same jsonb pattern in the same table) has the same issue, find why the driver double-encodes (likely something in `db/client.ts`'s postgres.js config, or the drizzle jsonb column type), and decide whether to fix at the source (write path) — which would also require a migration to un-double-encode existing rows — or normalize on every read/query site.
  **RESOLVED (2026-08-29):** Fixed via cline-cli (gemini-3.1-pro-preview) in an isolated worktree (`fix/unprocessed-payload-double-encoding`), independently reviewed and reverified before merge (commits `f187bf4`/`9c91273`, merged to master). Reproduced fresh via a new raw SQL probe before touching anything (confirmed still real on current code) — and answered the open question: `rawPayload` and `validationError` were double-encoded too, not just `context`; all three fixed. Root cause: Drizzle's jsonb column pre-stringifies the JS object, and `postgres.js` (this project runs it with `prepare: false`) wraps that already-stringified value in an extra layer of quoting, so Postgres parses the parameter as a JSON string scalar instead of an object. Fixed at the source with a new reusable `customJsonb` column type (`packages/database/schema.ts`) that hands `postgres.js` the raw object for native serialization instead of pre-stringifying — applied only to this table's three jsonb columns, not schema-wide. Reads are backward-compatible: the column's `fromDriver` transparently `JSON.parse`s a still-string legacy value, so existing double-encoded rows read correctly through Drizzle without a migration. The two production resolver filters (`source`, `parserVersion`) are made defensive against both old and new row shapes for raw-SQL access, matching the existing pattern in `scraper-actor-run-linking.test.ts`. **No data migration was written for existing rows** — deliberately out of scope, per the write-path-fix-plus-defensive-reads choice above. Independent review caught one real issue before merge: `customJsonb<any>` failed `packages/database`'s own stricter `--max-warnings 0` lint config (not checked by the dispatch's own verification, which only ran `apps/backend`'s lint) — fixed to `customJsonb<unknown>`. Independently reran every sibling test file touching this table (`persist-unprocessed-payload.test.ts`, `scraper-actor-run-linking.test.ts`, `actor-runs-resolvers.test.ts`, plus the new `jsonb-encoding.test.ts`) both pre- and post-merge: 41/41 pass, tsc/lint (both packages) clean.

## Deferred from: quick-dev fix of seed script FK violation (2026-08-29)

- source_spec: `_bmad-output/implementation-artifacts/spec-fix-seed-brightdata-fk-violation.md`
  summary: `brightdata_pending_jobs.profile_id`/`apify_pending_jobs.profile_id` (and their `scraper_actor_run_id` FKs) are declared `ON DELETE no action` in the schema (`packages/database/migrations/0028_vengeful_silver_surfer.sql:24`), so any code path that deletes a `social_media_account_profiles` or `scraper_actor_runs` row directly (not through the seed script's hand-maintained delete order) will hit the identical FK violation this fix patches only for `seedDatabase()`.
  evidence: Surfaced by adversarial review of the seed-script fix. Root-caused via the migration file; out of scope for a one-shot fix to the seed script.
  **PARTIALLY ADDRESSED (2026-08-29):** Before deciding how to fix this, checked whether any non-seed code path actually deletes a `social_media_account_profiles` or `scraper_actor_runs` row — grepped all of `apps/backend/src` for `delete(socialMediaAccountProfiles)`/`delete(scraperActorRuns)` outside test files: zero matches. Nothing in production can currently trigger this FK violation; the seed script is the only place either table is ever deleted. Per user decision, scoped the fix to the seed script only (see the generic-delete-order item directly below), not the schema/migration-level FK policy — deliberately not changing `ON DELETE no action` to `cascade`/`set null` on these columns, since there's no live code path that needs it yet and picking a policy (cascade vs. set null, per-FK) is a real data-safety decision better made if/when a real delete path is actually built. Leaving this specific bullet open as a forward note for whoever builds that path, not as active risk.
- source_spec: `_bmad-output/implementation-artifacts/spec-fix-seed-brightdata-fk-violation.md`
  summary: `seedDatabase()`'s cleanup transaction relies on a hand-maintained, manually-ordered list of `tx.delete(...)` calls with no automated check that the order matches the FK graph in `schema.ts` — this is the second time the list needed a reactive patch (the block comment used to say "these five," now a generic count) after a new table was added without updating deletion order. No generic/topological-sort delete mechanism exists to prevent a third recurrence.
  evidence: Surfaced by adversarial review. A generic fix (e.g. deriving delete order from `schema.ts`'s own `.references()` declarations, or a lint/test that fails when a new FK-bearing table is added without a corresponding seed cleanup entry) is a larger architectural change than this bug fix's scope.
  **RESOLVED (2026-08-29):** Fixed via cline-cli (gemini-3.1-pro-preview) in an isolated worktree (`feat/generic-seed-delete-order`), independently reviewed and reverified before merge (commit `c6aa973`, merged to master). New `packages/database/delete-order.ts` exports `getTablesInDeleteOrder()`, which introspects every table's real foreign keys via drizzle's `getTableConfig()` and topologically sorts them (Kahn's algorithm, throws on a cycle) — `seedDatabase()`'s hand-maintained 17-table list is now a loop over this computed order, so a new FK-bearing table can no longer silently break it. As a real side effect (not just a refactor), this also now correctly clears `geolocationCache` and `scraperProviderUsage`, which reference `users`/`socialMediaAccountProfiles` without `ON DELETE CASCADE` and were never in the old hand-maintained list — a second latent FK-violation risk in the seed script that just hadn't been triggered yet. The separate `TRUNCATE TABLE reports CASCADE` pre-step (for enum-migration-conflict avoidance, unrelated to FK ordering) is untouched and excluded from the computed order. New unit tests confirm the computed order is genuinely FK-safe (checked against every real FK in the schema, not just a sample); independently reran the real `seed.integration.test.ts` (exercises `seedDatabase()` against a live test DB across a full reset+reseed cycle, the strongest possible regression check for this change) both pre- and post-merge: passes, lint clean.

## Deferred from: sprint-change-proposal-2026-08-28.md Items 1-2 implementation (2026-08-29, commit a0fc985)

- source_spec: `_bmad-output/planning-artifacts/sprint-change-proposal-2026-08-28.md`
  summary: No email notification is sent to moderators when a new `AWAITING_APPROVAL` `DefaultLocationChangeRequest` is created (low-confidence AI-inferred location, FR94), unlike the existing "already applied, FYI" email sent for a `PENDING_REVIEW` item. A moderator only learns of it via the new Moderator Pending-Item Badge (FR96) — passive, not push — so a low-vigilance moderator could leave a subscriber's Default Location unset/stale for a while.
  evidence: `TODO(2026-08-28)` left in `apps/backend/src/lib/accounts/apply-default-location-change.ts:118-120`. Deliberately deferred rather than folded into this batch — a dedicated email needs new copy distinguishing "needs your decision" from the existing FYI template, a real (if small) product-copy decision out of scope for a direct PRD/schema amendment. Noted in the PRD's `.memlog.md` (`_bmad-output/planning-artifacts/prds/festgrid-prd-2026-07-10-2047/.memlog.md`) but not previously logged here.
  **RESOLVED (2026-08-29):** Fixed via cline-cli (gemini-3.1-pro-preview) in an isolated worktree (`fix/tier2-decisions-batch`), independently reviewed and reverified before merge (commit `269bd14`, merged to master). Added a new `DEFAULT_LOCATION_CHANGE_AWAITING_APPROVAL_ALERT` template (`packages/domain/src/email/{types,templates}.ts`) with copy that explicitly reads as needing a decision ("Action needed... is waiting on your decision"), distinct from the existing `DEFAULT_LOCATION_CHANGE_MODERATOR_ALERT`'s FYI tone — that template was left untouched. Wired into the `awaitingApproval` branch replacing the TODO, same best-effort/async/non-blocking pattern already used for the applied-change email. New test confirms the path returns correctly and doesn't throw; deliberately does not assert on email content/recipients since no mocking harness for `sendTemplatedEmail` exists anywhere in this codebase yet and building one wasn't judged worth the risk for this narrow fix — verified manually instead by observing the real rendered email text in the test run's console output. Independently reran `apply-default-location-change.test.ts` directly both pre- and post-merge: 5/5 pass, lint/tsc clean.

## Deferred from: adversarial review of ux-rework2 batch (2026-08-29)

- source_spec: `_bmad-output/implementation-artifacts/spec-ux-rework2-batch.md`
  summary: `backfillAccountProfileAndInferDefaultLocation`'s `defaultLocation !== null` guard has no lock — concurrent posts for the same account processed around the same time can all pass the null check before any of them persists a resolved location, triggering duplicate, billable Gemini calls per burst.
  evidence: Pre-existing gap in `apps/backend/src/lib/accounts/backfill-account-profile-and-infer-location.ts`, already true of its original call site in `process-scrape-job.ts`; this batch only added a second call site (`process-ai-job.ts`) with the identical limitation. Surfaced by adversarial review (Blind Hunter).
- source_spec: `_bmad-output/implementation-artifacts/spec-ux-rework2-batch.md`
  summary: No backoff/circuit-breaker for a failed location inference — if `parseLocationInferenceResponse`/`resolveLocationSeam` fails once, `defaultLocation` stays null forever, so every subsequent post for that account re-triggers a fresh Gemini call indefinitely.
  evidence: Pre-existing design gap in the same backfill function, not introduced by this batch's new call site. Surfaced by adversarial review (Blind Hunter).
- source_spec: `_bmad-output/implementation-artifacts/spec-ux-rework2-batch.md`
  summary: `createApiKey`'s fail-open verification logic is only as safe as `GeminiInvalidKeyError`'s error-shape classification (message/status sniffing in `gemini-client.ts`) — any mismatch silently accepts a bad key instead of rejecting it. The classifier itself predates this batch, but this batch is the first time its accuracy directly gates a security-relevant accept/reject decision rather than just a background job retry.
  evidence: Surfaced by adversarial review (Blind Hunter). A dedicated accuracy review of the classifier (real invalid-key responses from the Gemini API, across error shapes) is out of scope for this quick-dev batch.
- source_spec: `_bmad-output/implementation-artifacts/spec-ux-rework2-batch.md`
  summary: No request-level timeout exists anywhere in the Gemini adapter (`callGeminiGenerateContent`/`callGemini`) — a hang on the underlying HTTP call blocks the caller indefinitely. This batch's new `verifyGeminiApiKey` call inside `createApiKey` is a new synchronous, user-facing path that inherits this gap (a hung Gemini call would hang the mutation with no timeout).
  evidence: Pre-existing architectural gap across the whole adapter, not specific to this batch's new call site. Surfaced by adversarial review (Edge Case Hunter).
- source_spec: `_bmad-output/implementation-artifacts/spec-ux-rework2-batch.md`
  summary: `EventCard.tsx`'s date-formatting graceful-degradation chain (`formatEventDate`, and now the new `formatEventTime`) doesn't guard against an Invalid Date (`NaN` time value) input — all three `Intl.DateTimeFormat` fallback attempts throw identically on a `NaN` date, so the exception propagates uncaught instead of degrading.
  evidence: Pre-existing gap in `formatEventDate`'s pattern; this batch's new `formatEventTime` copies the same (already-present) pattern verbatim, so the gap is now duplicated rather than newly introduced. Surfaced by adversarial review (Edge Case Hunter).

## Deferred from: quick-dev fix of scraper-provider-usage test pollution (2026-08-29)

- source_spec: none
  summary: Replace/augment the budget-threshold-based `isProviderCapacityAvailable()` in `apps/backend/src/lib/scraper/usage-store.ts` with real Apify account usage data from `GET https://api.apify.com/v2/users/me/limits`, persisting the response with a timestamp and refreshing it after every Apify call.
  evidence: Requested by the user while diagnosing a flaky `scraper_provider_usage` test-pollution failure (the immediate fix — hardening `trigger-apify-for-target.test.ts`/`instagram-adapter.test.ts`/`extraction.test.ts` cleanup — is test-only and zero blast radius). This is a separate, independently shippable production change: it needs a persistence shape for the limits snapshot, a policy for how "refresh after every call" interacts with rate-limiting Apify's own `/users/me/limits` endpoint (calling it synchronously on every scrape adds latency/API load), how it reconciles with or replaces the existing `monthlyBudgetUsd`/`pricePerThousandItemsUsd` threshold math, and error handling if that endpoint itself fails — real architectural decisions that don't belong in a one-shot fix. Split from the current intent per user's choice (2026-08-29): "A now, B via planning."

- source_spec: `_bmad-output/implementation-artifacts/spec-scraper-usage-test-isolation.md`
  summary: `trigger-apify-for-target.test.ts`'s `testProfileId = 'profile-' + Date.now()` (line 10, e.g. `"profile-1787978131157"`) is not a valid UUID, but `apifyPendingJobs.profileId` (`packages/database/schema.ts:70`) is a strict `uuid` column — every subtest in this file throws Postgres error `22P02 invalid input syntax for type uuid` from the shared `t.afterEach` hook's `db.delete(apifyPendingJobs).where(eq(apifyPendingJobs.profileId, testProfileId))`, regardless of what the subtest itself does.
  evidence: Confirmed pre-existing and unrelated to the scraper_provider_usage isolation fix in this same spec — the failing line (`testProfileId`) was untouched by this change, and the schema column has been `uuid`-typed independently. Discovered only because this fix required actually running this file directly with `tsx --test` against the real Postgres test DB; it very likely never runs under normal `pnpm test` at all due to the already-tracked glob bug (see the "quick-dev fix of posts-videourl-originalposturl-passthrough" entry above, 2026-08-28: `src/**/*.test.ts` doesn't reach files two-plus directories under `src/`, and this file lives at `src/lib/scraper/`) — which would explain why this has never been caught. Fix is presumably trivial (use `randomUUID()` like sibling test files do), but is out of scope for a one-shot isolation fix and should be verified/fixed together with a resolution of the glob bug, since fixing the glob bug alone would newly expose this failure (and possibly others) in CI.
  **RESOLVED (2026-08-29):** Fixed via cline-cli (gemini-3.1-pro-preview) in an isolated worktree (`fix/tier2-deferred-batch`), across two dispatches (commits `764b922`/`c512474`, merged to master `7c84ad5`). Wasn't as trivial as anticipated: the first dispatch swapped in `randomUUID()` alone, which fixed the `22P02` syntax error but then independent verification (running the file directly, as this needs) surfaced a second, previously-masked bug — `apifyPendingJobs.profileId` also has an FK constraint against `social_media_account_profiles.id`, so a bare random UUID with no matching row violates it (`23503`) in the "successfully creates pending job" subtest, which does a real insert via `createPendingJob()`. A second dispatch fixed this properly by seeding a real `socialMediaAccountProfiles` row in `t.before`/cleaning it up in `t.after`, matching the exact existing pattern already used by the sibling file `apify-pending-jobs-store.test.ts`. Independently reran the file directly both pre- and post-merge: 4/4 pass (up from 0 ever having run), lint clean (pre-existing warnings only, unrelated to the touched lines). This was fixed independently of the `pnpm test` glob bug itself (still open, see the entry below) — running each affected file directly sidesteps it for now.

## Deferred from: quick-dev UI fixes batch, ux-rework2 (2026-08-29)

- source_spec: `_bmad-output/implementation-artifacts/spec-ux-rework2-batch.md`
  summary: "AI-assisted filter creation" (a button to run AI-prompt-based filter creation from any event list) was dropped from this batch's scope — the underlying feature (PRD §3.15, `EventFilterInput`/`AIEventFilter`) had no epics.md/sprint-status.yaml backlog entry at all until this same day.
  evidence: `spec-ux-rework2-batch.md`'s own Intent section states this item was "dropped (it requires a full unbuilt feature, tracked separately in deferred-work.md)" — but it was never actually added here; this entry corrects that gap. The feature is now properly tracked as Epic 7 (AI Prompt-Based Custom Event Filter, `epics.md`, Stories 7.1a–7.5, commit `916a753`) rather than as deferred work — Epic 7's Story 7.4 ("Add the AI filter prompt entry point to FilterHub") is the actual home for the button the user asked about.

## Deferred from: code review of 7-1a-build-the-shared-eventfilterinput-query-layer (2026-08-29)
- Timezone handling is entirely absent in the date range calculation
- Missing date ranges hardcodes a 90-day window
- Fallback to the epoch to guarantee zero results
- No constraints or validations on offsetAmount
- Widget.filters is retyped from JSON to EventFilterInput on the GraphQL layer, but resolvers.ts reads it back out via a bare `as any` cast with no runtime validation — a widget persisted before this story's migration (or any hand-edited JSONB row) that doesn't structurally match EventFilterInput would only surface as a GraphQL serialization error at read time, not a clear migration error. No known production widgets predate this story, so left as a forward risk rather than a blocking gap.

### Independent verification findings (fixed before commit, not deferred)
- `pnpm --filter web codegen` was producing duplicate, conflicting declarations of `CoordinatesInput`/`DateRangeFilterInput`/`EventFilterInput`/`LocationFilterInput`/`DateAnchor`/`DateOffsetUnit`/`DayOfWeek` in `apps/web/src/generated/graphql.ts` (a pre-existing codegen quirk this project works around via `apps/web/fix-codegen.js`'s duplicate-stripping regexes, which the story's cline-cli dev pass never extended for these new types) — broke `apps/web`'s typecheck outright. Fixed by adding the missing strip rules to `fix-codegen.js`.
- `resolveDateRangeFilter`'s `THIS_MONTH` anchor combined with a `DAY`/`WEEK` offset unit produced a near-month-spanning garbage range instead of a shifted window (untested combination — the only `THIS_MONTH` test used `offsetUnit: MONTH`). Fixed to shift the whole month window by the given number of days/weeks, consistent with how `TODAY`/`THIS_WEEK` apply their offsets; added regression tests for the `DAY`/`WEEK`/`MONTH` cases (the `MONTH` case also guards against a `setUTCMonth` day-of-month overflow, e.g. Aug 31 + 1 month incorrectly normalizing into October).
- `packages/domain`'s lint runs `--max-warnings 0` (stricter than `apps/backend`'s relaxed config); the original `isUnit(u: any, std: any, en: any)` helper introduced 3 new warnings that would have failed CI. Removed in favor of direct equality checks (TS string enums equal their literal value, so the helper was redundant besides being untyped).

## Deferred from: code review of 7-2a-build-the-ai-event-filter-backend-graphql-api-layer (2026-08-29)
- Missing Rate Limiting on LLM Gateway: resolvePromptToEventFilter invokes the external Gemini API but lacks any rate-limiting mechanism at the GraphQL mutation layer.
- Unbounded Query Result Size: myAIEventFilters query returns a flat array and the resolver does not enforce pagination or a maximum limit.
- No Limit on Maximum Filters per User: saveAIEventFilter indiscriminately inserts new rows into the database without a per-user quota check.
- Unhandled Exceptions Bubbling to Client: Exceptions like database constraint violations are not mapped to predictable GraphQLError formats.

## Deferred from: code review of 7-3-build-the-reusable-ai-filter-summary-renderer.md (2026-08-29)
- Caveats empty strings handling [packages/domain/src/ai-event-filters/render-ai-filter-summary.ts:134] — deferred, pre-existing (code joins empty strings verbatim, technically matching AC).

## Deferred from: quick-dev fix of ai-processing-queue-iam-grant (2026-08-30)

- source_spec: `_bmad-output/implementation-artifacts/spec-ai-processing-queue-iam-grant.md`
  summary: `reprocessPayload` (`apps/backend/src/schema/resolvers.ts:2145-2178`) has a `// TODO: Enqueue to AIProcessingQueue` where the actual SQS send should be, then unconditionally returns `{ success: true, message: 'Payload requeued to AIProcessingQueue with parser ${parserVersion}' }` — the moderator UI is told a requeue happened when no enqueue call exists at all.
  evidence: Confirmed by direct read of the resolver. Surfaced by adversarial review of the unrelated `aiProcessingQueue.grantSendMessages(apiLambda)` IAM fix (same queue, different call site) — worse than that bug in one respect: it fails silently with a false-success message rather than a visible `AccessDenied` error a moderator/on-call would notice.
  **PARTIALLY RESOLVED (2026-08-31) — the lie stopped, the feature is not built:** Before delegating, checked whether "just add the enqueue call" was really a one-line fix — it isn't. There is no consumer anywhere that can take an `unprocessedScraperPayloads` row's `rawPayload` plus a chosen `parserVersion` and actually re-run parsing; the only existing AI-processing consumer (`apps/backend/src/lambdas/ai-processor.ts`) only understands post-id-based `ProcessingJobMessage`, a completely different shape. Building that real consumer (new message shape, a Lambda handler branch, mapping `parserVersion` to the right parser per source) is a substantial feature, not a quick-dev fix. Per user decision, scoped this pass to stopping the false-success claim only. Fixed via cline-cli (gemini-3.1-pro-preview) in an isolated worktree, independently reviewed and reverified before merge (commit `2dc93fd`, merged to master `6682837`). The resolver now returns `{ success: false, queueId: null, message: 'Reprocessing is not yet implemented — no payload was requeued.' }` instead of a fake success — matches the existing typed-failure-result pattern used two branches above it in the same resolver. New direct test coverage added (`unprocessed-payloads.test.ts`) — no prior coverage existed for this mutation at all. Independent review caught that cline's dispatch had also swept in unrelated, unauthorized `db.delete(table)` whole-table-wipe changes to two other test files (`default-location-change-requests.test.ts`, `reports.test.ts`) via a stray `git add -A`; investigated and found these were actually just stale worktree content from before a concurrent, unrelated fix landed on master (`7f1fef8`, from another active session) — reverted to that current-master content before merging, so the final merge touches only the resolver and the new test file. Independently reran the new test file directly both pre- and post-merge: 4/4 pass, tsc/lint clean. **The actual reprocess feature (real consumer + enqueue) remains fully unbuilt** — this entry stays open as a forward note for whoever builds it; a new message shape and a Lambda handler branch are the natural starting point.
- source_spec: `_bmad-output/implementation-artifacts/spec-ai-processing-queue-iam-grant.md`
  summary: No systemic check (lint rule, CDK construct wrapper, or stack test) verifies that every `*_QUEUE_URL`/secret ARN wired into a Lambda's `environment` block in `festgrid-backend-stack.ts` has a matching `grant*()` IAM call elsewhere in the same file. This exact mismatch (`AI_PROCESSING_QUEUE_URL` env var present, `aiProcessingQueue.grantSendMessages(apiLambda)` grant missing) is precisely how the just-fixed prod incident shipped undetected.
  evidence: Surfaced by adversarial review of the IAM grant fix. A single stack-level test now guards this one instance (`festgrid-backend-stack.test.ts` #13b) but nothing prevents the same class of gap on a future queue/secret; a generic audit or pairing mechanism is a larger change than this one-line hotfix's scope.
- source_spec: `_bmad-output/implementation-artifacts/spec-ai-processing-queue-iam-grant.md`
  summary: `selectPostsForExtraction` (`apps/backend/src/schema/resolvers.ts` ~1859-1871) loops `for (const postId of postIds) { await enqueuePostForProcessing(postId); }` inside one try/catch with no per-post success tracking. Now that the IAM fix makes sends actually succeed, a mid-loop failure (throttling, a malformed post, a transient SQS error) aborts the mutation after some posts are already enqueued, and the caller gets one opaque error with no indication which posts went through.
  evidence: Pre-existing loop/error-handling shape, unchanged by the IAM fix; surfaced by adversarial review because the fix changes this from a theoretical to a live risk (previously every send failed uniformly with AccessDenied, masking the partial-failure case).

## Deferred from: quick-dev fix of scraper-audit-trail-alerting (2026-09-05)

- source_spec: `_bmad-output/implementation-artifacts/spec-scraper-audit-trail-alerting.md`
  summary: `sendScraperAuditAlert` (new, `apps/backend/src/lib/notifications/send-scraper-audit-alert.ts`) has no throttling or cooldown — every silent-catch occurrence in `record-actor-run.ts`/`persist-unprocessed-payload.ts` fires one moderator-email attempt, uncapped. A sustained outage (e.g. a DB connection-pool exhaustion event, or a batch of scrape jobs all hitting the same FK-violation condition) could fire dozens of alert emails in a short window.
  evidence: Explicitly deferred per user decision during this quick-dev pass's clarify step (`AskUserQuestion`, 2026-09-05): "No throttling. But add note about throttling mechanism to backlog." A real cooldown mechanism needs its own design decision (a new table + threshold/cooldown columns, mirroring Story 3.4q's still-unstarted `scraper_provider_health` approach for the sibling scraper-provider-down alert — or a simpler in-memory/env-based debounce) rather than being improvised inside this bugfix's scope.
- source_spec: `_bmad-output/implementation-artifacts/spec-scraper-audit-trail-alerting.md`
  summary: `sendScraperAuditAlert` (`apps/backend/src/lib/notifications/send-scraper-audit-alert.ts`) is a near-verbatim duplicate of `send-dangerous-report-moderator-alerts.ts` — identical moderator lookup, `Promise.allSettled` fan-out, and `moderatorReviewUrl` construction, differing only in template key/variables. This is now the *second* real call site of the same "notify all moderators with template X" pattern.
  evidence: Surfaced independently by both Blind Hunter runs during this pass's review step. Per this project's own established bar for extracting shared infrastructure (Story 0.22's `activeOnly()` precedent, and Story 0.23's Dev Notes citing the same rule) — "once ≥2 real call sites exist, not speculatively for one" — extraction into a shared `notifyAllModerators(templateKey, variables)` helper is now justified. Not done in this pass because it requires touching `send-dangerous-report-moderator-alerts.ts`, an already-shipped file outside this bugfix's approved Code Map/blast radius.
- source_spec: `_bmad-output/implementation-artifacts/spec-scraper-audit-trail-alerting.md`
  summary: `packages/domain/src/email/render-template.ts`'s substitution engine (`content.replace(placeholderRegex, (_, key) => String(vars[key]))`) does no HTML-escaping. The new `SCRAPER_AUDIT_TRAIL_FAILURE_ALERT` template interpolates `context`/`message` built from scraper-sourced fields (e.g. `postUrl`) and raw DB driver error text into that unescaped path, an HTML/link-injection vector against moderators' email clients.
  evidence: Surfaced by all three review passes (2x Blind Hunter, Edge Case Hunter). Confirmed pre-existing and systemic, not newly introduced by this template: `DANGEROUS_EVENT_MODERATOR_ALERT`'s `eventName` (ultimately AI-extracted from scraped social content) already flows through the same unescaped path today. A fix belongs in `render-template.ts` itself (escape all interpolated values, or add an explicit "raw/trusted" opt-out per placeholder) so every existing template is hardened at once, not just this new one.
- source_spec: `_bmad-output/implementation-artifacts/spec-scraper-audit-trail-alerting.md`
  summary: `sendScraperAuditAlert`'s moderator lookup (`db.select().from(users).where(eq(users.role, 'moderator'))`) depends on the same database whose failure it may be reporting. During a genuine DB outage (as opposed to a narrow single-row FK violation), the lookup itself is likely to fail for the same reason as the original write, degrading silently to a `console.error` nobody may be watching — the worst-case scenario is the one this alert is least likely to actually deliver.
  evidence: Surfaced by all three review passes. Not fixed in this pass because the only real fix is an out-of-band channel independent of the app DB (e.g. CloudWatch Alarm + SNS) — and Story 3.4q's Dev Notes record the user explicitly rejecting that approach in favor of the DB-backed email pattern for the sibling scraper-provider-down alert two days prior. Revisiting this tradeoff is a product decision, not something to silently override inside a bugfix.
- source_spec: `_bmad-output/implementation-artifacts/spec-scraper-audit-trail-alerting.md`
  summary: `ScraperAuditFailureDetails.context` (and `EmailTemplateVariables.SCRAPER_AUDIT_TRAIL_FAILURE_ALERT.context`) is a raw pre-serialized string — every call site does its own ad-hoc `JSON.stringify(...)` — rather than a structured value, so the template can't selectively render/redact fields and nothing enforces a consistent shape across the 4 call sites.
  evidence: Surfaced by Blind Hunter. A real fix (structured `context` + a template renderer capable of iterating/formatting an object) is a larger change to the shared email-rendering engine, not scoped to this bugfix.
- source_spec: `_bmad-output/implementation-artifacts/spec-scraper-audit-trail-alerting.md`
  summary: `sendScraperAuditAlert`'s `moderatorReviewUrl` construction (`` `${loadBackendEnv().webAppBaseUrl}/moderator/items` ``) doesn't guard against `webAppBaseUrl` already ending in a trailing slash, which would render a double-slash URL in the alert email.
  evidence: Surfaced by Edge Case Hunter. Confirmed pre-existing: `send-dangerous-report-moderator-alerts.ts` has the identical unguarded construction, mirrored verbatim by this new module rather than introduced by it. A fix belongs in one shared place (e.g. a `webAppBaseUrl` env-loader normalization) rather than patched ad hoc in each of the now-2 call sites.

## Deferred from: quick-dev fix of eventcard-favorite-badge-clipping (2026-09-14)

- source_spec: `_bmad-output/implementation-artifacts/spec-fix-eventcard-favorite-badge-clipping.md`
  summary: The masonry-default favorite badge's wrapper grows downward (via CSS `minHeight`, anchored `top:0`) to fit the badge's 44px touch target when the reserved row (driven by the date box's own height) is shorter. In an unobserved case with a very short date box, this could bleed the badge into the caption/`badge_row` content that follows in normal flow directly beneath it, trading "clipped above" for "overlapping below" rather than eliminating both.
  evidence: Surfaced by Blind Hunter adversarial review. Not fixed in this pass because the real fix likely requires growing the `top_row_default` row itself (not just the absolutely-positioned overlay), which couples to a separate, still-open design decision: whether `event_card_date_box.base_default` should match the reference PNG's large two-tier stacked date treatment instead of its current single-line `text-xs` format — if resolved toward the larger treatment, the date box's natural height would likely already exceed 44px, making this clamp a no-op in the common case. Revisit after that decision lands rather than solving both at once here.
- source_spec: `_bmad-output/implementation-artifacts/spec-fix-eventcard-favorite-badge-clipping.md`
  summary: No lint rule, code convention check, or test guards against a future dynamically-interpolated Tailwind arbitrary-value class (e.g. `` `w-[${expr}]` ``) being reintroduced anywhere in the `event-card-media-tokens.ts`/`EventCardMediaPrimitives.tsx` file family — the exact root cause of the dead-CSS bug this spec fixed.
  evidence: Surfaced by Blind Hunter adversarial review. A structural guard (a custom ESLint rule flagging template-literal-interpolated Tailwind arbitrary-value classes, or a build-time check) is a tooling investment beyond this bugfix's scope, not a code change to this file family itself.
  **RESOLVED, 2026-09-21 (Story 1.i1k):** a package-local ESLint rule (`local/no-dynamic-tailwind-arbitrary-value`, `packages/ui/eslint-rules/no-dynamic-tailwind-arbitrary-value.mjs`) now guards exactly this pattern, wired via `packages/ui`'s new, narrowly-scoped `eslint.config.mjs`/`lint` script (`files: ['src/features/events/**/*.{ts,tsx}']`) and running in CI. Verified via a dedicated `RuleTester`-based test (`no-dynamic-tailwind-arbitrary-value.test.ts`) that it fires on the historical bug pattern and does not fire on this file family's legitimate template-literal usages.

## Deferred from: code review of 2-7-automatically-hide-past-events (2026-09-14)

- source_spec: `_bmad-output/implementation-artifacts/2-7-automatically-hide-past-events.md`
  summary: `getOrCreateUserSettings`'s post-insert re-select (`apps/backend/src/lib/user-settings/get-or-create-user-settings.ts:24-29`) can return an empty array in a race/replica-lag scenario; the caller (`resolvers.ts:2883`) dereferences `.hidePastEventsAfterDays` with no null guard, which would throw rather than gracefully falling back to the documented anonymous default.
  evidence: Surfaced by Edge Case Hunter during this review's live-bug hunt (triggered by a user report that Discovery/Feed/Favorites still show past events). Pre-existing, rare race window, not evidenced in current data — deferred rather than patched speculatively.
- source_spec: `_bmad-output/implementation-artifacts/2-7-automatically-hide-past-events.md`
  summary: No unique/partial index enforces at most one `isMainSchedule = true` row per `eventId` in `schedules` (`packages/database/schema.ts:361-365`) — a future duplicate-main-schedule insert would fan out duplicate result rows via the `mainSchedulesOnly` join (`resolvers.ts:3065-3068,3082,3118`).
  evidence: Surfaced by Edge Case Hunter. Pre-existing schema gap predating Story 2.7, no evidence of duplicates in current data — a real fix means a migration adding a partial unique index, out of this review's scope.
- source_spec: `_bmad-output/implementation-artifacts/2-7-automatically-hide-past-events.md`
  summary: The "is this event past" threshold is independently re-derived with separate `now()` captures in three places — `resolvers.ts:2886-2893` (feeds `isPastEvent`, used only by the archived-view branch), `buildDefaultEventVisibilityConditions.ts:16-26` (the actual default-visibility gate), and `resolvers.ts:3656-3662` (`Event.isExpiredForCurrentUser`).
  evidence: Surfaced by both Blind Hunter and Edge Case Hunter independently. Currently consistent (confirmed by the full passing test suite) but a future edit to one copy without the others would let them silently disagree — consolidating into one shared helper is a refactor beyond this review's scope.
- source_spec: `_bmad-output/implementation-artifacts/2-7-automatically-hide-past-events.md`
  summary: Discovery's `apps/web/src/app/[locale]/page.tsx` is missing `export const dynamic = 'force-dynamic'`, unlike Feed/Favorites/Archive/My-Calendar's page.tsx files.
  evidence: Surfaced by Blind Hunter. Verified `HomeContent` fetches entirely client-side so this doesn't appear to cause stale event data specifically, but the inconsistency is unexplained relative to every sibling page — low risk, worth aligning for consistency when convenient.
- source_spec: `_bmad-output/implementation-artifacts/2-7-automatically-hide-past-events.md`
  summary: Re-review of commit `f3e6188` (the patch fixes for the finding above) — frontend and backend compute the "next-upcoming schedule" cutoff from two independent, unsynchronized `new Date()` calls: the backend derives `today` once server-side at request time, while `EventListView.tsx:61` calls `selectDisplaySchedule(event.schedules ?? [])` with no `now` argument, defaulting to the browser's own clock.
  evidence: Surfaced by both Blind Hunter and Edge Case Hunter independently in this re-review. Near a UTC day boundary or under ordinary client clock skew, the card's displayed date (client-selected) can momentarily disagree with its list position (server-sorted) — self-correcting on next fetch. A real fix means passing the server's query-time `now` down through the GraphQL response for the client to use, a bigger architectural change than this patch's scope.
- source_spec: `_bmad-output/implementation-artifacts/2-7-automatically-hide-past-events.md`
  summary: Re-review of commit `f3e6188` — the narrowed `Query.events` auth-catch (`resolvers.ts:2880`) checks `extensions?.code` via duck-typing rather than an `instanceof GraphQLError` guard, and hardcodes the `'UNAUTHENTICATED'` literal with no shared constant tying it to `apps/backend/src/lib/auth/context.ts`'s throw site.
  evidence: Surfaced by Blind Hunter in this re-review. Functionally equivalent today — verified `requireAuth` only ever throws this exact shape — deferred as optional hardening against future drift, not required for correctness.

## Deferred from: bmad-quick-dev FIND-035 review (2026-09-18)

- source_spec: `_bmad-output/implementation-artifacts/spec-find-035-scraper-incremental-batch-window.md`
  summary: The new FIND-035 wiring test in `scraper.test.ts` invokes the real `handler({}, {})`, which runs the actual `getBatchScrapeTargets()` against the full shared dev/test Postgres DB (not just the profiles the test creates) — every other currently-eligible real target in the DB also gets a (seamed, no-op) trigger attempt and contributes to the shared `scraper_batch_runs`/`scraperProviderHealth` audit rows during the test.
  evidence: Surfaced by both Blind Hunter and Edge Case Hunter. No test seam exists for `getBatchScrapeTargets()` itself (unlike the vendor trigger functions, which are seamed `let` exports) — this matches the existing convention already accepted in `subscribe-to-account.test.ts`, and adding one is a broader test-infra change out of this fix's scope.
- source_spec: `_bmad-output/implementation-artifacts/spec-find-035-scraper-incremental-batch-window.md`
  summary: `getBatchScrapeTargets()`'s new grouped `posts` query builds one `IN (...)` clause sized to the entire batch-target list with no chunking, and has no try/catch fallback to the old fixed-window behavior if it fails/times out.
  evidence: Surfaced by Blind Hunter. Matches the same function's pre-existing unbounded `brightdataPendingJobs` query and pre-existing unguarded main `select` — not a new risk category introduced by this diff, but worth addressing together if the account base grows enough to matter.
- source_spec: `_bmad-output/implementation-artifacts/spec-find-035-scraper-incremental-batch-window.md`
  summary: `env.scrapeInitialLookbackDays` (and `scraper.ts`'s new `lookbackFallback()` that consumes it) is not guarded against a misconfigured 0/negative/NaN value, which would compute a `newerThan` at or after "now" and silently zero out that account's scrape results.
  evidence: Surfaced by Edge Case Hunter. Pre-existing risk already shared by `process-scrape-job.ts`'s identical unguarded use of the same env var — not newly introduced here.
- source_spec: `_bmad-output/implementation-artifacts/spec-find-035-scraper-incremental-batch-window.md`
  summary: No test exercises the interaction between the new `newestPostPublishedAt` attachment and the existing exclusion filters (`isAdapterRegistered`, the recently-scraped `lastScrapedAt` cutoff) — i.e. nothing proves the field is correctly omitted/attached for a target filtered out for an unrelated reason.
  evidence: Surfaced by Blind Hunter. Coverage nice-to-have; not required by the approved spec's I/O matrix, and each filter already has its own independent test coverage.

## Deferred from: code review of 0-40-replace-idle-sqs-lambda-pollers-with-scheduled-poll-and-drain (2026-09-19)

- source_spec: `_bmad-output/implementation-artifacts/0-40-replace-idle-sqs-lambda-pollers-with-scheduled-poll-and-drain.md`
  summary: In `pollAndDrainQueue`, `handleMessage` succeeding but the following `deleteSqsMessage` call throwing leaves the message undeleted, so it gets reprocessed on redelivery (duplicate side effects).
  evidence: Surfaced by the Edge Case Hunter review pass. This is SQS's inherent at-least-once-delivery characteristic, already true of every other consumer in this codebase (the pre-existing ESM-based branches carry the identical risk via Lambda's own auto-delete-on-success machinery) — not introduced or worsened by this story. [apps/backend/src/lib/aws/poll-and-drain-queue.ts:67-72]
- source_spec: `_bmad-output/implementation-artifacts/0-40-replace-idle-sqs-lambda-pollers-with-scheduled-poll-and-drain.md`
  summary: Persistent `handleMessage` failures inside `pollAndDrainQueue` are only `console.error`-logged, never surfaced as a Lambda invocation error or CloudWatch Errors-metric signal, so a systemic downstream failure (e.g. an expired Gemini API key) triggers no alarm until affected messages silently exhaust `maxReceiveCount` and land in the DLQ.
  evidence: Surfaced by the Blind Hunter review pass. No equivalent alarm exists for the old ESM/`reportBatchItemFailures` path either — addressing it is an observability-strategy decision beyond this story's scope. [apps/backend/src/lib/aws/poll-and-drain-queue.ts:70-71]
- source_spec: `_bmad-output/implementation-artifacts/0-40-replace-idle-sqs-lambda-pollers-with-scheduled-poll-and-drain.md`
  summary: The code comment justifying calling `grantConsumeMessages` unconditionally alongside the ESM's own implicit grant as a "harmless no-op duplicate" is not backed by a test proving dev/staging's synthesized template doesn't end up with a redundant IAM statement.
  evidence: Surfaced by the Blind Hunter review pass. Low-value gap, no correctness impact, not required by any AC. [apps/infrastructure/lib/festgrid-backend-stack.ts:474-476]

## Deferred from: bmad-quick-dev spec-curator-guide-frontend-gate-stale review (2026-09-19)

- source_spec: `_bmad-output/implementation-artifacts/spec-curator-guide-frontend-gate-stale.md`
  summary: `PostsSelectContent`'s test mock for `getPostsByAccount` returns the same `mockPosts` list regardless of which account/tab is active, so the new assertion that a confirmed `CURATOR_GUIDE` account "renders normally" only proves *some* post list renders, not a real account-scoped fetch for that account type specifically.
  evidence: Surfaced by the Blind Hunter review pass. Pre-existing limitation of this test file's shared GraphQL mock (used identically for every other account/tab in the same suite, e.g. `acc-1` vs `acc-2`), not introduced by this diff; scoping the mock per-account is a larger test-infra change out of scope for a one-line gate removal. [apps/web/src/app/[locale]/posts/select/posts-select-content.test.tsx]
- source_spec: `_bmad-output/implementation-artifacts/spec-curator-guide-frontend-gate-stale.md`
  summary: No test proves Story 3.4o's per-post caption-nulling placeholder and this fix's account-level gate removal compose correctly (a `CURATOR_GUIDE` account with a mix of normal and terminal/null-content posts, rendering the post grid with the per-post placeholder rather than a blank).
  evidence: Surfaced by the Blind Hunter review pass. This diff only proves the account is no longer globally gated; the two features being previously implemented independently were never covered by a joint test. Adding one is additional coverage of already-shipped Story 3.4o behavior, not required by this narrow gate-removal fix.
- source_spec: `_bmad-output/implementation-artifacts/spec-curator-guide-frontend-gate-stale.md`
  summary: The `it()` block covering AWAITING_APPROVAL, PERSONAL, and CURATOR_GUIDE gating all runs as one sequential test — a failure in either of the first two assertions aborts the test before the CURATOR_GUIDE assertions (the ones this fix touches) ever run, silently masking a regression there.
  evidence: Surfaced by the Blind Hunter review pass. Pre-existing test structure (predates this diff, which only edited the CURATOR_GUIDE portion of the existing block); splitting into 3 independent `it()` blocks is a test-structure refactor out of scope here. [apps/web/src/app/[locale]/posts/select/posts-select-content.test.tsx:428]
- source_spec: `_bmad-output/implementation-artifacts/spec-curator-guide-frontend-gate-stale.md`
  summary: `PostsSelectContent`'s remaining gated-account icons (`inactiveWarningTitle`, `gatedAwaitingApprovalTooltip`, `gatedPersonalTooltip`) pass their tooltip text via a non-standard `xlinkTitle` prop instead of `title` — this attribute has no effect in HTML/SVG, so none of these icons actually get an accessible/hover tooltip today.
  evidence: Surfaced by the Blind Hunter review pass while this diff deleted a fourth instance of the same pattern (`gatedCuratorTooltip`) alongside the CURATOR_GUIDE gate. Pre-existing across the whole file (introduced by an earlier commit, before this session), not caused by this fix; fixing the remaining 3 is a one-line-each follow-up but touches unrelated gate paths (PERSONAL/AWAITING_APPROVAL) this fix intentionally leaves untouched. [apps/web/src/app/[locale]/posts/select/posts-select-content.tsx:437-452]

## Deferred from: code review of 1-i1f-wire-nearby-distance-badges-and-build-the-calendar-grid-item-card (2026-09-21)

**All 4 items below are RESOLVED — 2026-09-21** (backlog row `FIND-045`, now `done`; see each item's `RESOLVED` note and the story's own Deferred-findings Change Log entry). Kept here as the original deferral record.

- source_spec: `_bmad-output/implementation-artifacts/1-i1f-wire-nearby-distance-badges-and-build-the-calendar-grid-item-card.md`
  summary: Nearby-badge threshold hardcoded to `< 8` in the new `EventCardCalendarGridItem` with no override, unlike `EventCard.tsx`'s configurable `nearbyBadgeThreshold` prop this same story introduced.
  evidence: Surfaced by Blind Hunter. Already slated for consolidation into one shared badge component by Story 1.i1i per this story's own "Out of Scope" section — not fixed independently to avoid throwaway work. [packages/ui/src/features/events/EventCardCalendarGridItem.tsx:46] **RESOLVED (2026-09-21, `FIND-045` pass):** Story 1.i1i has since shipped the shared `EventCardNearbyBadge` primitive, so the extraction was no longer throwaway work — `EventCardCalendarGridItemProps` now accepts `nearbyBadgeThreshold?: number` (default `8`) and forwards it as `thresholdKm`, mirroring `EventCard`'s prop of the same name. Regression test in `EventCardCalendarGridItem.test.tsx`.
- source_spec: `_bmad-output/implementation-artifacts/1-i1f-wire-nearby-distance-badges-and-build-the-calendar-grid-item-card.md`
  summary: `use-nearby-filter.ts`'s `activeFilterCoord` transiently omits a saved-location filter's distance while `getMyLocations` is still loading, with no distinction from "confirmed no coordinate" — affects deep-linked pages (e.g. `?nearby=loc-1`).
  evidence: Surfaced by Edge Case Hunter. Self-correcting once the query resolves on the same page load; cosmetic/transient, not a data-correctness bug. [apps/web/src/app/[locale]/use-nearby-filter.ts:130-137] **RESOLVED (2026-09-21, `FIND-045` pass):** `use-nearby-filter.ts` now returns `isActiveFilterCoordPending` — true only while a saved-location filter is selected AND its coordinate is unresolvable because the query is still in flight — which is the distinction this finding asked for; `activeFilterCoord` itself is deliberately unchanged (omitting the badge is correct in both states). A single shared `activeSavedLocation` memo backs both values so they cannot disagree. Two new `nearby.test.tsx` cases cover in-flight vs confirmed-absent (including the resolving-deep-link case).
- source_spec: `_bmad-output/implementation-artifacts/1-i1f-wire-nearby-distance-badges-and-build-the-calendar-grid-item-card.md`
  summary: `EventCardCalendarGridItem.tsx` hand-rolls its own nearby-badge JSX instead of reusing shared logic, duplicating the badge implementation already present in `EventCard.tsx`.
  evidence: Surfaced by Blind Hunter. Already earmarked for extraction into a shared component by Story 1.i1i per this story's own "Out of Scope" section. [packages/ui/src/features/events/EventCardCalendarGridItem.tsx] **RESOLVED (2026-09-21, `FIND-045` pass):** the hand-rolled badge JSX is gone — the card now renders the shared `EventCardNearbyBadge` primitive, which owns the self-gating `< thresholdKm` rule and the markup; no local `showNearbyBadge` boolean and no `lucide-react` import remain in the file. Regression test in `EventCardCalendarGridItem.test.tsx`.
- source_spec: `_bmad-output/implementation-artifacts/1-i1f-wire-nearby-distance-badges-and-build-the-calendar-grid-item-card.md`
  summary: AC11's literal text still reads "`adHocCoords` when `selectedValue === 'current'`" though `adHocCoords` was fully removed by this story's own later revision.
  evidence: Surfaced by the Acceptance Auditor. Dev Notes' worked-through table and all three Change Log entries document and approve the removal/unification into `useViewerLocation().coordinate` — only the AC11 sentence itself was never reworded to match. Documentation-only cleanup, code matches the story's own final intent. [story file, AC11] **RESOLVED (2026-09-21, `FIND-045` pass):** AC11 now names `useViewerLocation().coordinate` (both `'current'` mode and the ambient no-filter fallback), with an inline note recording the rewording. Documentation-only — no code changed.

## Deferred from: code review of 1-i1n-fix-eventcarddatebox-overflow-on-word-time-content (2026-09-25)

- source_spec: `_bmad-output/implementation-artifacts/1-i1n-fix-eventcarddatebox-overflow-on-word-time-content.md`
  summary: The `event-card-date-box-overflow` Playwright manifest fixture never exercises the shipped `number` day-variant class path — all literal-free branches (real-date fallback, `hasTime` time-string) enumerate to the same `Wednesday` placeholder sample, so `dayVariantForSample` mounts them all as `word`; additionally the fixture only mounts `size='default'`, so the compact calendar-grid row's word rendering has no live fixture.
  evidence: Surfaced during code-review triage while independently reproducing the manifest pre-fix/post-fix proof (reverting `dayClasses` reproduces overflow at scrollWidth 265/263 vs clientWidth 127; restoring goes green). The collision is benign today — word classes (`break-all`-family + tight tracking) fit every mounted content well under the 96px date-box, and the compact row reuses the identical class set on a `shrink-0` box at the same width (`Yesterday` renders ~70px). Registering so the gap is findable if the date box ever gets new variants. [packages/visual-audit/manifests/event-card-date-box-overflow.ts, packages/ui/src/features/events/format-event-date.ts]

## Deferred from: code review of story 0.45 (2026-09-26)
- Masonry reflow remount churn + focus loss (Story 0.45 review): GridContainer wrappers are key={itemIndex} under per-column parents, so any placement change unmounts/remounts items crossing columns (ref null->reattach churn, 2 extra renders + forced reflows per moved item, keyboard focus lost inside moved cards). User accepted react-masonry-css-style behavior for now; a mount-stable engine (absolute-positioned items under one parent) is the eventual fix. [implementation-artifacts/deferred-work.md]

### FIND-052 investigation (bmad-quick-dev, 2026-10-05)

Investigation-only follow-up (no production code touched). New repro suite:
`packages/ui/src/core/grid-container.find052.investigation.test.tsx` — renders the REAL
`GridContainer(layout="masonry")` + REAL `useMasonryLayout` (RTL `render`, mocked
`ResizeObserver`, a controllable `HTMLElement.prototype.offsetHeight` override keyed by each
item's own `data-grid-container-item-index` attribute so the real greedy-placement algorithm runs
against deterministic, differentiated heights instead of jsdom's uniform `0`). Each item renders
a real focusable `<input>` and an effect-based mount/unmount counter so column reassignment,
remounting, and keyboard-focus survival can all be measured directly, not inferred.

Measured results (6 items, `baseCols=2 colsStep=1`; `grid-container.find052.investigation.test.tsx`, 2026-10-05, 5/5 green):

| Scenario | Items that changed column | Of those, remounted | Focused item moved column | Focused item remounted | Focus survived |
|---|---|---|---|---|---|
| (a) window resize, breakpoint unchanged (500px→700px, still 2 cols) | 0/6 | 0 | false | false | **true** |
| (b) column-count-changing breakpoint resize (700px→900px, 2 cols→3 cols) | 4/6 | 4 (100%) | true | true | **false** |
| (c) image-load height change of item 0 (50px→500px, 3 cols fixed) | 3/6 | 3 (100%) | true | true | **false** |
| (d) append a new page of 4 items (infinite scroll, 3 cols fixed) | 0/6 (original items) | 0 | false | false | **true** |

Findings:
- **Every item whose column assignment changes remounts — 100% in both triggered scenarios.** This is structural, not probabilistic: `grid-container.tsx`'s masonry path keys each item `key={itemIndex}` under a *per-column* `<div>` parent, and React key-stability is scoped to one parent — a key moving to a different parent is unconditionally an unmount+mount, never a reconciled move, regardless of engine tuning.
- **A column-count-changing resize (b) and a single earlier item's height change (c) both reflow the majority of the list** (4/6 and 3/6 respectively) and both **lose keyboard focus** on this run's focused item. (c) in particular confirms the cascade risk already called out in `useMasonryLayout.ts`'s own header comment: one item's height changing (e.g. an async `EventCard` thumbnail load) recomputes greedy placement for every later item from scratch, so an edit to item 0 alone moved items with indices well past it.
- **Resize-without-breakpoint-change (a) and infinite-scroll append (d) are genuinely churn-free** (0/6 changed, 0 remounts, focus survives) — confirming `useMasonryLayout.ts`'s documented design intent for these two cases already holds at the real-component level, not just in the hook's own isolated unit tests.
- On Discovery's real masonry surface (`EventListView.tsx`), both churn-triggering cases are routine, not edge cases: a viewport resize crossing 768/1024/1280/1536px happens on any device rotation/window resize/devtools-panel-toggle, and `EventCard`'s async-loading thumbnail image is the normal path for every card on every page load — so FIND-052 is a live, frequently-triggered UX defect (keyboard users lose their place while browsing), not a rare corner case.

**Recommendation: build the mount-stable engine, not "keep deferred."** The evidence shows the deferred issue is both structural (100% remount rate on any reassignment, not reducible by tuning the current keying scheme) and routinely triggered in production (breakpoint resize, async image load) — "keep deferred" would mean accepting a confirmed, frequent keyboard-accessibility regression indefinitely. Proposed design (not implemented by this investigation):
- **Single parent, items in index order.** Render every item as a direct child of ONE container (not grouped under N per-column `<div>` parents), each keyed `key={itemIndex}` at that one level — a React key is now stable across every reflow, since it never crosses parents again. This alone eliminates the unmount/remount class of churn; an item whose column assignment changes is a pure style update on the same DOM node.
- **Transform-positioned.** Each item gets `position: absolute; transform: translate(x, y)` (not `top`/`left`, to stay on the GPU-compositing path and avoid layout thrash) computed from `useMasonryLayout`'s column assignment (`x = columnIndex * (columnWidth + gap)`) and running vertical offset within that column (`y` = the accumulated height of items placed earlier in the same column). `useMasonryLayout`'s `columnAssignments`/`columns` output already carries everything needed to derive both; this is a consumption change in `grid-container.tsx`, not a hook-contract change.
- **Container height from the tallest column.** The outer container (currently sized implicitly by flex-row height) needs an explicit `height` set to `Math.max(...colHeights)` (the per-column accumulated height `useMasonryLayout`'s placement loop already computes internally but doesn't currently return) — `UseMasonryLayoutResult` would need a new field (e.g. `columnHeights: number[]`) to expose it, since absolutely-positioned children no longer contribute to their parent's natural height.
- **Tab-order effect (flag for explicit sign-off, not silently absorbed):** today's per-column-parent DOM order makes native Tab order column-major (down column 1, then column 2, …) within the row-major *visual* placement AC4 established. A single flat parent in `key={itemIndex}` order makes native Tab order index-major instead — matching reading order (desirable), but it is a real, user-visible behavior change for keyboard/screen-reader users already relying on today's column-major tab order, and should be called out as an explicit AC in whatever story picks this up rather than treated as an invisible implementation detail.

Not implemented here per this investigation's explicit scope (investigation only, no production code changes).


- source_spec: `_bmad-output/implementation-artifacts/spec-bug-045-masonry-horizontal-overflow.md`
  summary: `PageContainer`'s `fullWidth={false}` (`contained`) variant still has a bare `lg:min-w-[768px]` floor, the same unguarded-against-`AppShell`-nav-rail-inset pattern BUG-045 just fixed on the `fullWidth` variant, left untouched because it doesn't currently overflow.
  evidence: Surfaced by Blind Hunter + Edge Case Hunter (both independently). Not fixed now: under the current sidebar geometry (`md:ps-16 xl:ps-56`, i.e. 64px/224px inset) the contained variant's available width at any viewport where its `lg:` floor applies (>=1024px) is always >=960px, comfortably above the 768px floor, so no overflow is possible today — confirmed by the same arithmetic BUG-045's investigation used. Would need the identical `min(768px,100%)` treatment if `AppShell`'s inset values or the settings-page layout it's used in ever change. [packages/ui/src/core/page-container.tsx:22]

## Deferred from: code review of spec-bug-046-infinite-scroll-scroll-position-reset.md (2026-09-26)

- source_spec: `_bmad-output/implementation-artifacts/spec-bug-046-infinite-scroll-scroll-position-reset.md`
  summary: The `overflow-anchor:none` scroll-jump bug class has now recurred three times against the same infinite-scroll surface (BUG-031, BUG-038, BUG-046), each investigated with a throwaway, uncommitted Playwright script run live against production and then discarded — no automated regression test exists to catch a fourth recurrence (e.g. from a future root-layout/AppShell refactor removing this fix).
  evidence: Surfaced by Blind Hunter. Matches the identical, already-documented gap for BUG-031/BUG-038 (see this file's "verification of ux-rework2-batch-10" entry, 2026-08-31) — jsdom has no real CSS box model and cannot exercise CSS Scroll Anchoring at all, so any regression test would need to be a real-browser Playwright E2E spec under `apps/web/e2e/`. Not built here either: same reasoning as the two prior instances (out of scope for a single bugfix's size), but three recurrences is a strong signal this is worth a dedicated E2E spec the next time this surface is touched.
- source_spec: `_bmad-output/implementation-artifacts/spec-bug-046-infinite-scroll-scroll-position-reset.md`
  summary: BUG-046's fix only excludes `<body>` (`apps/web/src/app/globals.css`) from CSS scroll-anchoring. Live investigation independently proved `<main>` alone (`packages/ui/src/core/app-shell/AppShell.tsx:207`, shared across every route via `AppShell`) is equally sufficient to eliminate the jump on Discovery — and the same investigation's Design Notes establish that `overflow-anchor:none` exclusion is per-element, not inherited/propagated automatically from an ancestor. A future route with a different DOM shape (e.g. one where `<main>`, not `<body>`, ends up as the browser's chosen anchor) could still reproduce this bug class even with `<body>` excluded.
  evidence: Surfaced by Blind Hunter; independently re-verified during triage that `<main>` does exist in this codebase (`packages/ui/src/core/app-shell/AppShell.tsx:207`) — Blind Hunter's own claim that no `<main>` element exists was checked and found FALSE (it searched only `apps/web/src`, missing the shared `packages/ui` component) and was rejected as a finding on that basis, but the underlying per-element-exclusion point it was raised alongside is real and independently confirmed live. Not fixed now: `<body>` alone is proven sufficient for the actually-reported BUG-046 page/route, and touching `AppShell.tsx` (a different, shared package) was outside this bugfix's frozen scope (`apps/web/src/app/globals.css` only). Worth adding `overflow-anchor: none` to `AppShell`'s `<main>` too as cheap defense-in-depth the next time this surface is touched.
- source_spec: `_bmad-output/implementation-artifacts/spec-bug-046-infinite-scroll-scroll-position-reset.md`
  summary: No page/route other than Discovery was exercised to confirm nothing in this app intentionally benefits from the browser's default scroll-anchoring behavior, which BUG-046's fix now disables globally via `<body>`. Also flagged: any future nested, independently-scrolling container (e.g. a modal or side panel with its own `overflow:auto`) that grows content above its own viewport is unaffected by a `body`-level rule and could exhibit the same jump-to-bottom class inside itself.
  evidence: Surfaced by both Blind Hunter and Edge Case Hunter independently. Judged a reasonable, low-risk accepted tradeoff for this fix (this app already has 3 other scoped `overflow-anchor:none` rules — BUG-031/BUG-038's sentinel/EventDiscoveryPanel/EventListView rules — with no reported downside from losing anchoring there), and no nested-scroll-container infinite-list feature currently exists to be affected. Not tested exhaustively; worth a broader smoke pass if a future page adds async above-the-fold content shifts (banners, late-loading hero images) or a nested-scroll infinite list.
- source_spec: `_bmad-output/implementation-artifacts/spec-bug-046-infinite-scroll-scroll-position-reset.md`
  summary: The codebase now carries four overlapping `overflow-anchor:none` mechanisms for the same underlying bug class with no consolidation plan: the new global `body` rule (BUG-046), `EventDiscoveryPanel`'s `[overflow-anchor:none] [&_*]:[overflow-anchor:none]` wrapper, `EventListView`'s `contents [overflow-anchor:none]` wrapper, and the sentinel's own `[overflow-anchor:none]` class (all BUG-031/BUG-038). A future reader has to reconstruct via git archaeology across three bug tickets which of the four is actually load-bearing.
  evidence: Surfaced by Blind Hunter. Not consolidated here: BUG-046's spec explicitly scoped this fix to `apps/web/src/app/globals.css` only and forbade touching the three existing component-level rules as unvalidated scope creep against previously-shipped, separately-reviewed fixes. Worth a dedicated cleanup pass once the `body`-level fix is confirmed stable in production.

## Deferred from: code review of spec-bug-047-eventcarddatebox-unified-content-rule.md (2026-09-26)

- source_spec: `_bmad-output/implementation-artifacts/spec-bug-047-eventcarddatebox-unified-content-rule.md`
  summary: `EventCardDateBox`'s AC-DATE-4 fixed-width fix (`min-w-[2ch] tabular-nums` on the day slot) assumes Latin/Arabic numeral glyph widths; `ch` is defined by the active font's `"0"` glyph advance width, which is not guaranteed to hold for locales that render dates with a different numeral system.
  evidence: Surfaced by Blind Hunter. This app currently only ships `en`/`id` locales, both Latin-numeral, so no live impact today; worth revisiting if a non-Latin-numeral locale is ever added.
- source_spec: `_bmad-output/implementation-artifacts/spec-bug-047-eventcarddatebox-unified-content-rule.md`
  summary: `computeCalendarSegmentDateBoxContent`, for a calendar day rendered AFTER an event has already fully ended (`currentDayStr > effectiveEnd`), shows the START date in month/day (per the `started && notYetEnded` formula's "otherwise" branch) while the amber corner tag (`computeCalendarSegmentTillText`) still returns "till {time}"/bare "till" for that same case (its own branch condition is `currentDayStr < effectiveEnd`, not aware of the new `<=` widening) — the two slots visually disagree in this scenario.
  evidence: Surfaced independently by both Blind Hunter and Edge Case Hunter. Confirmed via a new unit test (`format-event-date.test.ts`, "a calendar day AFTER the event has already ended") documenting the exact behavior rather than silently leaving it unspecified. Not fixed: `WeeklyCalendarView.tsx` only ever generates day-segments within a schedule's own `eventStartDate`..`eventEndDate` range, so this input shape does not appear to be reachable via any current production call site — fixing it would mean guessing at intended behavior for an input the component should never receive, rather than resolving a real user-visible gap.

## Deferred from: code review of spec-bug-048-eventcardcalendargriditem-single-day-adoption.md (2026-09-26)

- source_spec: `_bmad-output/implementation-artifacts/spec-bug-048-eventcardcalendargriditem-single-day-adoption.md`
  summary: `MultiDaySpanningBar` (VM6) never threads a custom `nearbyBadgeLabel` into `EventCardCalendarGridItem`'s `labels` prop (only `favoriteToggle`) — a caller with a custom nearby-badge label sees it on the single-day grid cell (VM5, now wired by BUG-048) but not on the multi-day spanning bar rendering of the same schedule family.
  evidence: Confirmed at baseline (`git show <baseline_commit>`) — pre-existing since `MultiDaySpanningBar` was first built, not introduced by this diff. Surfaced by the Edge Case Hunter review pass.
- source_spec: `_bmad-output/implementation-artifacts/spec-bug-048-eventcardcalendargriditem-single-day-adoption.md`
  summary: `isAddedToCalendar` has no visual treatment at all on `MultiDaySpanningBar` (VM6), unlike the single-day grid cell (VM5) which BUG-048 gave a decorative `CalendarPlus` icon — a schedule flagged "added to calendar" shows the icon on its single-day rendering but not on its multi-day spanning-bar rendering.
  evidence: Surfaced by the Blind Hunter review pass. Pre-existing asymmetry (VM6 never had this treatment); explicitly out of BUG-048's scope, which was scoped to not re-architect `MultiDaySpanningBar` beyond the shared status-badge amendment.
- source_spec: `_bmad-output/implementation-artifacts/spec-bug-048-eventcardcalendargriditem-single-day-adoption.md`
  summary: The schedule-click `<button>` (both the single-day grid cell and `MultiDaySpanningBar`) carries `aria-label={schedule.eventName}` while its sibling visual layer independently renders the same title/location/badges as plain, non-`aria-hidden` text — a screen-reader user navigating by content rather than by Tab encounters the name/details twice, once via the labeled button and again via the visual layer's own text nodes.
  evidence: Surfaced by the Blind Hunter review pass. Inherited unchanged from `MultiDaySpanningBar`'s pre-existing pattern (Story 1.i1g); BUG-048 doubles its surface area by extending the same pattern to every single-day grid cell, but doesn't introduce the underlying issue.
- source_spec: `_bmad-output/implementation-artifacts/spec-bug-048-eventcardcalendargriditem-single-day-adoption.md`
  summary: No screenshot/visual-diff verification was performed comparing the new single-day grid composition (click-button + `pointer-events-none` overlay + corner badges, at real `WeeklyCalendarView` grid-cell dimensions) against `thumbnail-fallback.html`'s validated composition — only jsdom-based component tests, which don't exercise real layout/overlap.
  evidence: Surfaced by the Blind Hunter review pass. `EventCardCalendarGridItem`'s no-image layout was prototype-validated in isolation, not in this new wrapper with the two corner badges added by this fix; a follow-up visual-audit pass (or manual browser check) would close this gap with more confidence than code-reading alone.

## Deferred from: code review of 1-i1o-wire-eventcard-and-weeklycalendarview-labels-to-nextintl.md (2026-09-27)

- Card-list-page `/id` integration test coverage for the new `EventCard`-namespace wiring is limited to `favoriteToggle` (home-content.test.tsx's two Story 1.i1o tests) — there is no assertion that `tillLabel`/status-badge/nearby-badge text renders from the shared namespace (rather than `defaultLabels`) on a card-list page; `CalendarView.test.tsx` covers only the calendar surface. The AC-5.1 minimum (one card-list page + one calendar page) is met and all suites pass; a follow-up test-hardening pass adding till/status/nearby assertions to a card-list page would close the gap.

## Deferred from: code review of 3-15-post-account-association-table-lossless-migration.md Story 3.14 scraper-test regression fix (2026-10-02, CC-024 Wave 2B batch-end gate, `bmad-quick-dev`)

- source_spec: `_bmad-output/implementation-artifacts/3-15-post-account-association-table-lossless-migration.md`
  summary: None of the three fixed Story 3.14 integration tests (`process-apify-async-result.test.ts`, `process-scrape-job.test.ts`, `replay-actor-run.test.ts`) assert anything about the `post_account_associations` rows themselves — only that the discovered `social_media_account_profiles` rows exist. Story 3.15's headline behavior (a `SCRAPING_SOURCE`/`PUBLISHER`/`COAUTHOR` association row written per call) is unverified from all three of these integration entry points.
  evidence: Surfaced by Blind Hunter. Pre-existing gap from Story 3.15's own implementation (which added `persist-post-account-associations.test.ts` and extended `persist-scraped-post.test.ts`, but did not extend these three call-site integration tests) — not introduced by this cleanup-ordering/assertion fix, and out of scope for a test-only regression fix that was told to mirror an existing cleanup pattern, not add new coverage.
- source_spec: `_bmad-output/implementation-artifacts/3-15-post-account-association-table-lossless-migration.md`
  summary: The cleanup-ordering fix for this story's new FK now exists in four slightly different forms across the codebase: `persist-scraped-post.test.ts`'s shared `cleanupPostAndAssociationsByUrl()` helper (deletes `post_account_associations` rows explicitly, then the post), plus three new inline call sites in the scraper test files that instead delete the post directly and rely on that table's `onDelete: 'cascade'` on `postId`. Functionally equivalent today, but a future schema change to `post_account_associations` (e.g. a new dependent table, a changed cascade rule) requires updating logic in four separate places instead of one shared helper.
  evidence: Surfaced by Blind Hunter. Not consolidated now because this fix was scoped to mirror the existing `persist-scraped-post.test.ts` cleanup pattern test-only, in three files that have no existing shared test-helper module of their own; introducing one would be a larger refactor than this regression fix's blast radius warranted.
- source_spec: `_bmad-output/implementation-artifacts/3-15-post-account-association-table-lossless-migration.md`
  summary: One run of `TZ=UTC NODE_ENV=test npx tsx --test --test-concurrency=1` across all three fixed files together produced a transient `0 !== 1` on `replayActorRun`'s `result.postsPersisted` (expected 1, got 0) that did not reproduce on a second identical run or when the file was run alone. Root cause not isolated. A candidate contributor Blind Hunter flagged: the attribution-test post URLs in `process-apify-async-result.test.ts` (`'https://www.instagram.com/p/attribution123/'`) and `replay-actor-run.test.ts` (`'https://www.instagram.com/p/apify-replay-attribution/'`) are hardcoded, not suffixed with `Date.now()`/a random value like nearly every other fixture URL in both files — a retried/parallel run could collide on these and leave stale rows. Not yet patched (a follow-up `bmad-quick-dev` pass hit an environment-level tool-execution permission failure that prevented re-verifying the patch with a test run, so it was reverted rather than left unverified).
  evidence: Observed directly during this fix's verification (two single-run reproductions across all three files were clean; one combined run hit the flake once). Worth a follow-up: uniquify both hardcoded URLs and re-run the combined suite a few times to confirm the flake is gone.

## Deferred from: code review of FIND-061 fix (await notification dispatch) (2026-10-02, `bmad-quick-dev`)

- source_spec: `_bmad-output/implementation-artifacts/spec-find-061-fix-notification-dispatch-await.md`
  summary: `apply-default-location-change.ts`'s two moderator-email `Promise.allSettled(...)` calls (now awaited by this fix) had no regression test before this change and still have none proving the await ordering -- nothing stops a future edit from silently reverting them to fire-and-forget the way the ingestion code did before FIND-061.
  evidence: Surfaced by Blind Hunter. `sendTemplatedEmail` has no test seam (unlike `sendEventNotificationsSeam`), so covering this the same way the ingestion fix was covered requires first adding one -- a small but real scope expansion beyond this bug fix's blast radius (two `await` keywords + removing dead `.catch()`s on a `Promise.allSettled`, which never rejects).
- source_spec: `_bmad-output/implementation-artifacts/spec-find-061-fix-notification-dispatch-await.md`
  summary: `DATA_INGESTION_INLINE_FALLBACK_ENABLED` (`env.ts`) is a plain `process.env.X === 'true'` boolean with no assertion that it is only ever set outside production -- if it were ever set `true` on a deployed Lambda, `process-ai-job.ts`'s inline fallback (`processIngestionJob(eventMessage).catch(...)`, left untouched by this fix since it's documented as local-dev-only) would reintroduce the exact fire-and-forget-dropped-by-Lambda-freeze bug class FIND-061 just fixed, with no runtime signal that the assumption was ever violated.
  evidence: Surfaced by Blind Hunter. The "local dev only" guarantee is a documentation/convention, not an enforced invariant; closing this needs an explicit environment guard (e.g. throw if `NODE_ENV === 'production'` and this flag is set) which is a defensive addition unrelated to FIND-061's actual root cause and was explicitly out of scope per this task's instructions ("leave the local-dev inline fallback in process-ai-job.ts alone").
- source_spec: `_bmad-output/implementation-artifacts/spec-find-061-fix-notification-dispatch-await.md`
  summary: Awaiting notification/email dispatch inside the ingestor's per-message loops (`pollAndDrainQueue`'s serial drain, and the SQS-batch `for` loop in `lambdas/ingestor.ts`) trades correctness (notifications now actually complete) for throughput: queue draining now blocks on a live FCM round-trip (or moderator email sends) per message, one at a time, against `pollAndDrainQueue`'s documented time budget. Not measured or load-tested as part of this fix.
  evidence: Surfaced by Blind Hunter. This is an inherent tradeoff of the correctness fix itself (the same Lambda-freeze risk this fix closes would reopen if dispatch were parallelized without also awaiting completion before the handler returns) rather than an implementation defect -- worth a follow-up if batch sizes grow enough for this to matter, e.g. moving notification dispatch to its own queue/Lambda so ingestion throughput and notification delivery stop sharing one Lambda invocation's clock.
- source_spec: `_bmad-output/implementation-artifacts/spec-find-061-fix-notification-dispatch-await.md`
  summary: `apply-default-location-change.ts`'s moderator-email `Promise.allSettled(...)` results are never inspected for rejections -- a systemic email-provider outage (e.g. bad SMTP credentials) still produces zero visible error after this fix, just awaited instead of fire-and-forget rather than surfaced.
  evidence: Surfaced by Blind Hunter. Pre-existing gap (the silent-failure behavior predates this fix, which only changed whether the attempt is awaited, not whether its outcome is checked); `sendEventNotifications`' own `reportErrorSilently` pattern would be the natural model to follow here, but extending it is a separate, scoped improvement.

## Deferred from: code review of spec-cc-024-wave3-gate-test-fixes.md (2026-10-02, CC-024 Wave 3 batch-end gate, `bmad-quick-dev`)

- source_spec: `_bmad-output/implementation-artifacts/spec-cc-024-wave3-gate-test-fixes.md`
  summary: No test anywhere asserts that migration 0065's CHECK constraint (`events_post_id_extraction_ordinal_check`) actually rejects an insert with a `postId` and a null `extractionOrdinal` -- this fix only patches fixtures to avoid tripping it, with no negative test proving the constraint behaves as documented.
  evidence: Surfaced by Blind Hunter. Pre-existing gap from Story 3.6r's own migration (which added the constraint but no negative DB-level test for it); out of scope for a test-only fixture fix.
- source_spec: `_bmad-output/implementation-artifacts/spec-cc-024-wave3-gate-test-fixes.md`
  summary: `resolvers.test.ts` and `subscriptions.test.ts` now hardcode `extractionOrdinal: 0` across 9 near-identical event-insert fixtures with no shared test-helper (e.g. `insertTestEvent(postId, overrides)`); a future constraint or column change on `events` would again require hand-editing every call site individually instead of one helper.
  evidence: Surfaced by Blind Hunter. These files have no existing shared event-fixture helper to extend within this fix's scope; introducing one is a larger refactor than this gate-fix's blast radius warranted.
- source_spec: `_bmad-output/implementation-artifacts/spec-cc-024-wave3-gate-test-fixes.md`
  summary: None of the fixed Gemini stubs (`extraction.test.ts`, `ai-processor.test.ts`) exercise the new Story 3.6s multi-event/grouping fields (`groupingReason`, `groupingRationale`, `skippedItems`) or a multi-item `events[]` array -- these tests only prove the old flat-shape callers were migrated to the new envelope, not that 3.6s's actual grouping behavior is covered from these entry points.
  evidence: Surfaced by Blind Hunter. Acceptable for a build-green fixture fix; Story 3.6s's own grouping behavior is covered elsewhere (e.g. `process-ai-job.cc024-grouping.test.ts`), but worth confirming during a future pass that no gap exists.

## Deferred from: code review of stories 3-20 and 3-21 (2026-10-04, CC-028 blur-before-AI)

- Thumbnail upload in the 'blurred' branch has no remaining-time guard (legacy path checks `faceBlurMinRemainingTimeMs` before uploading) [process-ai-job.ts]
- `detectAndBlurFaces` returns the original bytes with `faceCount > 0` when every detected box is degenerate/out of bounds (box entirely off-image, so no visible face is sent) [detect-and-blur-faces.ts:140] — pre-existing Story 3.6n code
- Cover blur failure drops all slides (outer catch -> text-only) instead of blurring slides independently; slide drops/blur failures and fetch-vs-no-image are not distinguishable in `ai_image_input` [build-gemini-request.ts]
- CDK passes `process.env.BLUR_FACES_BEFORE_AI || 'true'` through unnormalised (deploy-shell dependent) and the infra test asserts presence only, not the value [festgrid-backend-stack.ts:489]
- Test weaknesses: no multi-slide byte-for-byte test for off/opted-in modes (3.20 Task 5.1); live parity test counts a fail-closed text-only run as a blurred run and records cover face count only; benchmark script re-implements the blur on a synthetic fixture that detects zero faces; source-regex resolver guard is cwd/shape dependent

## Deferred from: quick-dev of event detail schedule display and ingestion slug identity (2026-10-05, `bmad-quick-dev`)

- source_spec: none
  summary: The frontend event list never shows `posts.durable_thumbnail_url` -- the GraphQL field, resolver select sites, `resolveServedImageUrl` three-way precedence, web mapper/codegen and `EventListView`'s `prominentPoster` widening (Story 3.6n2, still `backlog` in sprint-status) were never built, so the face-blurred thumbnail the pipeline writes is unreachable from the UI.
  evidence: Split from this run's intent by the user at the multi-goal check (`[S]`): bugs 2 and 3 first. Story 3.6n's own AC7/Dev Notes already record the precedence decision ("thumbnail fills the gap only") -- feature-sized, not a bug fix.
- source_spec: none
  summary: Events already ingested with a legacy 12-hex slug (because their post had null `platform_post_id`/`platform_post_type`) keep that slug after this fix -- the fix only affects events ingested from now on. Healing them needs a posts-identity backfill (migration 0062 added the columns with none) plus a slug re-key through the Story 3.6v `event_slug_aliases` redirect so old URLs (e.g. `/en/events/ea98b320ba01`) keep working.
  evidence: Re-keying published slugs is a data migration with URL-compatibility consequences beyond this fix's blast radius; also left unchanged on purpose: `persistScrapedPost`'s dedupe branch still never backfills identity (its test (p) records that as a deliberate decision), so the fix derives identity at ingestion time instead.

## Deferred from: quick-dev of async scrape results auto-enqueue (2026-10-05, `bmad-quick-dev`)

- source_spec: `_bmad-output/implementation-artifacts/spec-auto-enqueue-async-scrape-results.md`
  summary: A post that is persisted but not enqueued on its first delivery (webhook Lambda timeout mid-loop, a swallowed SQS/DB failure, or no key at that moment) is never auto-enqueued later, because every re-delivery and the stale-job sweep see it as `alreadyExisted`; it only becomes extractable through manual selection (PRD 3.10).
  evidence: Surfaced by Blind Hunter and Edge Case Hunter. Real but identical to the accepted limitation of the existing `processScrapeJob` path (Story 3.6z's product decision); fixing it means changing the "new posts only" trigger (e.g. enqueue any unextracted, unclaimed post for an account with a key), which is a PRD/Story 3.6z semantics decision beyond this bugfix.
- source_spec: `_bmad-output/implementation-artifacts/spec-auto-enqueue-async-scrape-results.md`
  summary: The Bright Data and Apify webhook Lambdas inherit the 30s `sharedLambdaProps` timeout (API Gateway caps at about 29s) and now run, per new post, a subscriber lookup, a key lookup, an atomic claim and an SQS send serially with no per-account memoisation; a large batch (Apify `listItems` limit 1000) could be killed mid-loop and orphan the remaining posts per the item above.
  evidence: Surfaced by Blind Hunter and Edge Case Hunter. Current volume is bounded (SCRAPE_RESULTS_LIMIT 30 per account, so roughly 30 posts per invocation, estimated well under the limit), and the spec lists the webhook timeouts under Ask First; tuning them or memoising the key check per account needs a measured decision.

## Deferred from: code review of story-0.i2d (2026-10-15)

- source_spec: `_bmad-output/implementation-artifacts/0-i2d-adopt-the-wrapper-in-the-apify-bright-data-scraper-call-sites.md`
  summary: The transient-connection-code classifier (`TRANSIENT_CONNECTION_CODES` plus the `code ?? cause?.code` check) is copy-pasted in `instagram-adapter.ts`, `brightdata-client.ts` and `gemini-client.ts`; adding a vendor or a new code means three edits.
  evidence: Surfaced by Blind Hunter. Mirrors the story's own instruction to copy `isGeminiErrorTransient`'s shape, so it is not a defect of this change; consolidating it into `vendor-gateway` is a small follow-up.
- source_spec: `_bmad-output/implementation-artifacts/0-i2d-adopt-the-wrapper-in-the-apify-bright-data-scraper-call-sites.md`
  summary: The Apify webhook now bounds `run().get()` plus `listItems({limit: 1000})` with one 20s `maxAttempts: 1` guarded call; a timeout or transient error returns HTTP 200 "not retrying" and the result is only recovered by the stale-job sweep after the pending job passes `expiresAt` (default 180 minutes).
  evidence: Surfaced by Edge Case Hunter. The pre-change error path also returned 200, and current volume (`SCRAPE_RESULTS_LIMIT` 30 per account) keeps the download well under 20s, so the 20s cap is the only new exposure; tuning it needs a measured decision.

## Deferred from: quick-dev of BUG-059 story 1, account URL by username (2026-10-18, `bmad-quick-dev`)

- source_spec: `_bmad-output/implementation-artifacts/spec-bug-059-account-url-by-username.md`
  summary: A browser or CDN caches the permanent (308) redirect from `/ig/<numeric id>` to the username URL indefinitely, so after an Instagram rename (BUG-059 story 5) a returning visitor lands on the old username, which then 404s or belongs to a different account.
  evidence: Surfaced by Blind Hunter and Edge Case Hunter. A direct consequence of the owner's Fork 2 choice (308) in AD-35 Rule 5; accepted for now because renames are not handled yet. Revisit when story 5 ships: switch the numeric-ID redirect to a temporary one, or keep username history.
- source_spec: `_bmad-output/implementation-artifacts/spec-bug-059-account-url-by-username.md`
  summary: The username lookup (`lower(username) = $1` per platform) has no functional index, so every account page view and `generateMetadata` call scans `social_media_account_profiles` for the platform.
  evidence: Surfaced by Blind Hunter. DESIGN.md 3.1 calls for an index on `(platform, lower(username))`; the spec's Ask First gate covered migrations, so it was left out. About 344 rows locally, so no urgency; add the index with the unique-index work in BUG-059 story 5.
- source_spec: `_bmad-output/implementation-artifacts/spec-bug-059-account-url-by-username.md`
  summary: The `socialMediaAccountProfileByAccountId` query was removed with no deprecated alias, so a web deploy that reaches production before the backend deploy makes every account page fail GraphQL validation until the backend catches up.
  evidence: Surfaced by Blind Hunter and Edge Case Hunter. The web account page was its only consumer (grep of `apps/` and `packages/` found no other), and the spec chose a clean replace; the risk is deploy ordering only, so deploy the backend first or add a one-release alias if the pipelines are not ordered.
- source_spec: `_bmad-output/implementation-artifacts/spec-bug-059-account-url-by-username.md`
  summary: `generateMetadata` on the account page turns a transient backend error into `notFound()`, so an outage can make crawlers see valid account pages as 404.
  evidence: Surfaced by Edge Case Hunter. Pre-existing behaviour kept as it was (the old `generateMetadata` had the same try/catch then `notFound()`); fixing it means returning fallback metadata on error, which is a separate small change.

## Deferred from: quick-dev of the moderator re-extract preview (2026-10-18, `bmad-quick-dev`)

- source_spec: `_bmad-output/implementation-artifacts/spec-moderator-reextract-post-preview.md`
  summary: A manual extraction job that is inserted but never claimed (lost invoke, crash between insert and invoke) keeps its rescraped or curator caption in `request_payload` until the owning moderator polls it past the 5-minute stale limit; there is no sweep.
  evidence: Surfaced by Edge Case Hunter. Claiming now blanks the payload at once, so a crash mid-run is covered; the insert-to-claim window is not. A scheduled sweep that blanks terminal and stale jobs is the fix.
- source_spec: `_bmad-output/implementation-artifacts/spec-moderator-reextract-post-preview.md`
  summary: `findMatchingEvent`'s shared-link candidate SQL casts `(events.links #>> '{}')::jsonb`, which throws on a stored string that starts with `[` but is not valid JSON, aborting the whole candidate query and so all matching for any new event that has links.
  evidence: Surfaced by Edge Case Hunter. Rows are written from sanitized arrays so none exist today, but one bad row would degrade dedup everywhere. Needs a savepoint or `pg_input_is_valid` (PG16+).
- source_spec: `_bmad-output/implementation-artifacts/spec-moderator-reextract-post-preview.md`
  summary: The candidate query's `LIMIT 20` counts (event, schedule) rows ordered by name similarity only, so the widened shared-link pool can push an in-window candidate out of the top 20 for events with many schedules.
  evidence: Surfaced by Edge Case Hunter. Ordering in-window candidates first would remove the risk.
- source_spec: `_bmad-output/implementation-artifacts/spec-moderator-reextract-post-preview.md`
  summary: Post lookup by URL is exact equality, so a trailing slash, tracking query string or `/reel/` versus `/p/` variant of a stored post is treated as an unknown post (scraped again, no account signal) and bypasses the per-URL rescrape cooldown.
  evidence: Surfaced by Blind Hunter and Edge Case Hunter. Same behavior as the existing `extractEventDataFromUrl`; normalizing via the platform identity parser is the fix.

## Deferred from: code review of epic-9 (2026-10-23)

- source_spec: `_bmad-output/implementation-artifacts/epic-9-code-review-2026-10-23.md`
  summary: The Home and Feed Calendar tabs (`CalendarView`, `FeedCalendarView`) take no AI filter or expression props, so the weekly calendar shows unfiltered events while the "AI filter active" row stays visible.
  evidence: Surfaced by Blind Hunter and Acceptance Auditor (web). Pre-existing for flat AI filters; Epic 9 widens the gap because compound filters now exist. Wiring the compiled condition into the calendar fetch is a feature-sized change outside the review's patch scope.
- source_spec: `_bmad-output/implementation-artifacts/epic-9-code-review-2026-10-23.md`
  summary: The embed widget page `widget/[id]/page.tsx` assigns `const filters = widget.filters || {}` and never uses it, and has no `expression` handling, so an embedded widget ignores its saved filter.
  evidence: Surfaced by Edge Case Hunter (backend). Verified by reading the page: `filters` has no other reference. Pre-existing stub behaviour; Epic 9 added `Widget.expression` but the embed was never wired to either field.
- source_spec: `_bmad-output/implementation-artifacts/epic-9-code-review-2026-10-23.md`
  summary: No caller passes `timezone` to `compileFilterNodeToQueryCondition` / `buildEventsQueryCondition` (resolvers, Home, Favorites, Feed), so "today", "next 7 days", "weekends" and "happening now" resolve against UTC; for WIB users this is wrong between 00:00 and 07:00.
  evidence: Surfaced by Acceptance Auditor (domain) and Blind Hunter. Story 9.1b deliberately added only the optional parameter; FIND-083 is marked absorbed although the wiring is not done. Needs a decision on where the viewer timezone comes from.
- source_spec: `_bmad-output/implementation-artifacts/epic-9-code-review-2026-10-23.md`
  summary: Three small internal items: caveat strings in the domain layer are English-only; `NOT(dayOfWeek)` negates a window bounded to the 90-day lookahead; the nightly eval runs under `environment: production`.
  evidence: Surfaced by Blind Hunter. Plan section 3.1 accepted "document, don't special-case" for NOT over time leaves; the caveat i18n gap is acknowledged in the 9.4 Dev Notes; the environment binding mirrors the peer workflows.

## Deferred from: re-review of the epic-9 fixes (2026-10-23)

- source_spec: `_bmad-output/implementation-artifacts/epic-9-code-review-2026-10-23.md`
  summary: `resolveStoredFilter` repairs a stored filter that no longer validates and sets `degraded: true`, but no resolver, page or widget reads the flag, so the saved filter is silently replaced by a wider one and a re-save makes it permanent.
  evidence: Surfaced by Acceptance Auditor (domain), Blind Hunter and Edge Case Hunter; confirmed by `grep degraded`. Exposing it needs a GraphQL field on `AIEventFilter` / `Widget` and a notice on the settings row; the repaired tree is at least what the page both shows and applies. (FIND-089)
- source_spec: `_bmad-output/implementation-artifacts/epic-9-code-review-2026-10-23.md`
  summary: Five low items: the drift signature compares syntax, not meaning (`AND(type, OR(cat, cat))` vs `OR(AND(type, cat), AND(type, cat))` read as drift); `MAX_RADIUS_METERS` is declared in two domain files; `TODAY + 2 MONTH` renders "the next 2 months" though the window ends at the end of next month; FilterHub's "Show more" uses a character threshold, not a measured clip; the overlay hides Save for an empty extraction without saying why.
  evidence: Surfaced by Blind Hunter, Edge Case Hunter and Acceptance Auditor. None changes a result. (FIND-090)
- source_spec: `_bmad-output/implementation-artifacts/epic-9-code-review-2026-10-23.md`
  summary: RESOLVED (product owner chose to apply the qualifier to the whole group; fixed in the transform, Story 9.4 amended). Leaf fields written on an OR node beside its `children` are joined to that OR as additional alternatives, so `{op:'OR', children:[jazz, blues], isFree:true}` becomes `OR(jazz, blues, isFree)`.
  evidence: Reproduced by Edge Case Hunter. It is Story 9.4's deliberate literal reading with a covering test, so it was not changed on a guess about the model's intent. (FIND-091)

## Deferred from: code review of story-0-52 (2026-10-24)

- source_spec: `_bmad-output/implementation-artifacts/0-52-build-the-event-category-definitions-source-renderer-and-ratchet.md`
  summary: No automated guard (lint rule, e.g. `import/no-cycle`) stops a future edit from converting the deliberate `import type { EventCategory }` in `event-category-definitions.ts` back into a regular value import, silently reintroducing the runtime import-cycle risk the type-only import was specifically added to avoid — protected today only by an inline comment.
  evidence: Surfaced by Blind Hunter. Forward-looking hardening suggestion, not a defect in the code as shipped; no current failure mode. (FIND-096)

## Deferred from: code review of story-0-53 (2026-10-24)

- source_spec: `_bmad-output/implementation-artifacts/0-53-add-home-living-fashion-finance-and-gadget-event-categories.md`
  summary: Golden-corpus fixture `11-wedding-expo` keeps a hard `expected`/`mustNotInclude` assertion in `event-category-golden-corpus.live-eval.test.ts` even though its own rationale (and the test file's header comment) explicitly calls its classification "genuinely contestable" now that `FASHION_AND_BEAUTY`/`HOME_AND_LIVING` both exist — there is no soft-miss mechanism, only a code comment instructing a human to adjust the fixture (not the prompt) if the live run disagrees.
  evidence: Surfaced by Edge Case Hunter. Continues Story 0.52's own established pattern for ambiguous fixtures rather than introducing it; bounded by AD-44 Rule 10 (golden corpus is manual/nightly, never a CI gate). Already flagged for the pending manual live run per this story's own Completion Notes. (FIND-097)

## Deferred from: code review of the page-overflow audit, fake-auth fixture, responsive matrix and fixes (2026-10-24)

- source_spec: `_bmad-output/implementation-artifacts/spec-responsive-page-overflow-audit.md`
  summary: The page-overflow detector's v1 model has known blind spots: an absolutely positioned element that escapes a clipping ancestor widens the document but gets no culprit; only the right edge is checked (RTL / negative-direction overflow); an off-screen `translate-x-full` drawer reads as an offender when html/body masks overflow; the DOM walk recurses (a pathologically deep tree would overflow the stack).
  evidence: Surfaced by Blind Hunter and Edge Case Hunter. The first limitation is documented in `detectPageOverflow`'s doc comment; none has produced a wrong result on the 17 audited routes. A containing-block-aware clip model would remove the first and third.
- source_spec: `_bmad-output/implementation-artifacts/spec-responsive-page-overflow-audit.md`
  summary: Selector paths are truncated (3 classes, no `__` hashes, no `nth-of-type` when the element is the only one of its tag), so `rankOffenders` ancestry (path prefix) and `culpritKey` grouping can merge two distinct elements that share a truncated path.
  evidence: Surfaced by Blind Hunter and Edge Case Hunter. No collision on the audited routes; fix is to carry a real parent index from the in-page walk instead of inferring ancestry from the display string.
- source_spec: `_bmad-output/implementation-artifacts/spec-responsive-overflow-e2e-matrix.md`
  summary: `settleLayout`'s stability signature (scrollWidth x scrollHeight x element count) cannot see a class-only or text-only layout change; the route and width lists are duplicated between the audit CLI and the e2e matrix; the PWA/location tests hard-code English button labels and the two localStorage keys instead of importing them.
  evidence: Surfaced by Blind Hunter and Edge Case Hunter. Each only matters when the app's copy, keys or late-mounting UI change; the matrix fails loudly (banner "should mount") rather than passing falsely.
- source_spec: `_bmad-output/implementation-artifacts/spec-e2e-fake-auth-fixture.md`
  summary: The fake-auth stub serves only the JWKS: it does not emulate `/auth/v1/user` or `/auth/v1/token`, so a future `auth.getUser()` or token refresh in the app would treat the fake session as signed out; the stub port (54321) is fixed and not configurable.
  evidence: Surfaced by Blind Hunter and Edge Case Hunter. The app today only calls `getSession()` (verified by grep) and the minted tokens last 30 days, so nothing breaks now; the port clash now fails with an explanatory message.


## Deferred from: bmad-quick-dev split of spec-ai-dedup-review-pipeline (2026-10-30)

- source_spec: `_bmad-output/implementation-artifacts/spec-ai-dedup-review-pipeline.md`
  summary: Piece B of the AI-assisted dedup review: the dark bridge -- domain contract (decision validator, cap, evidence hash), export and apply scripts, the two GitHub Actions workflows, a dedicated environment and moderator user, a deterministic floor and per-day cap, the new AD, the PRD amendment and docs.
  evidence: Split from Piece A (shared `resolveSuggestedMatch`) after an architecture review and an adversarial code review both advised a split: A changes the live moderator mutation, B is the only DB-write bridge. All review requirements are in `_bmad-output/specs/ai-dedup-review/DESIGN.md` section 5. Depends on A.
- source_spec: `_bmad-output/implementation-artifacts/spec-ai-dedup-review-pipeline.md`
  summary: Piece C of the AI-assisted dedup review: the `moderator-dedup-review` skill, escalation issues and labels, the rolling `dedup-insight` issue and shadow-mode acceptance; `review-insights` (C2) follows once labelled issues exist.
  evidence: Split from the same spec: C cannot be accepted until B's workflows are on `master`, and it is prose rather than code. Requirements are in `_bmad-output/specs/ai-dedup-review/DESIGN.md` section 6. Depends on B.

## Deferred from: bmad-quick-dev review of spec-ai-dedup-review-pipeline (2026-10-30)

- source_spec: `_bmad-output/implementation-artifacts/spec-ai-dedup-review-pipeline.md`
  summary: The backlog drain (`drain-match-backlog.ts`) calls `mergeEvents(..., suggestionId)` directly, so it takes no suggestion row lock, and `mergeEvents` step 11 flips the suggestion to `accepted` with no `status = 'pending'` guard; a drain can overwrite a moderator's concurrent REJECT or double-merge against a concurrent accept.
  evidence: Surfaced by Edge Case Hunter and Blind Hunter. Pre-existing (the drain and step 11 predate this change); the spec forbids new callers of `resolveSuggestedMatch` and changes to `mergeEvents`. Fix: route the drain through `resolveSuggestedMatch(executor, ...)` and add the pending guard to step 11.
- source_spec: `_bmad-output/implementation-artifacts/spec-ai-dedup-review-pipeline.md`
  summary: The suggestion row lock does not cover the two events: `assertMergeable` reads them unlocked, so two different pending suggestions that share an event (X into W1 and X into W2), resolved concurrently, can both pass the check and merge X twice or hit a unique violation.
  evidence: Surfaced by Edge Case Hunter and Blind Hunter. Pre-existing inside `mergeEvents` (Ask First in the spec); the new function does not make it worse. Fix: lock both event rows in id order before the mergeable check.
- source_spec: `_bmad-output/implementation-artifacts/spec-ai-dedup-review-pipeline.md`
  summary: `trigger-brightdata-for-target.test.ts` "returns CAPACITY_EXHAUSTED when capacity unavailable" fails in the cloud sandbox (it gets `TRIGGER_ERROR`, so `isProviderCapacityAvailable('brightdata')` throws), and fails the same way on the pre-change source.
  evidence: Found by the lint/build/test gate, not by review; reproduced at baseline commit 640aeed with this change's source reverted. Cause not investigated. Update 2026-10-30: CI passes this test on the PR head, so it is specific to the cloud sandbox (state or environment), not a defect on master. The rest of the backend suite passed (1,721 of 1,727, 4 skipped).

## Deferred from: bmad-quick-dev gate after merging master into the shared accept/reject change (2026-10-30)

- source_spec: `_bmad-output/implementation-artifacts/spec-ai-dedup-review-pipeline.md`
  summary: Two `scraper.test.ts` tests fail on origin/master as merged (e0a0b10): "the batch row records why a cycle found no targets, and only then" and its parent "scraper lambda daily-batch branch: scheduled cycle vs manual invoke (2026-10-24)"; the logged cutoff is `1999-12-31T23:00:00.000Z` where the test expects `2000-01-01T00:00:00.000Z`, one hour earlier.
  evidence: Found by the backend test gate; reproduced by running the file against master's own `apps/backend/src` (24 pass, 2 fail) with `TZ=UTC`. Not in the earlier run before master's scraper commit a5cfa20, so it first looked like a code-versus-test mismatch from that commit; update 2026-10-30: CI passes both tests on the PR head, so this is specific to the cloud sandbox and not a master defect. Cause not found.

## Deferred from: bmad-quick-dev split of spec-ai-dedup-review-export (2026-10-31)

- source_spec: none
  summary: Piece B2 of the AI-assisted dedup review: the apply side -- the decision validator, per-run and per-day caps and deterministic floor (in `packages/domain`), the apply script and its `validate`/`apply` workflow, the dedicated `dedup-review` environment and moderator account wiring, the new AD, the PRD amendment, `3-database.md` and the runbook.
  evidence: Split from Piece B1 (the read-only export side) at the multi-goal check: B1 is shippable and verifiable alone by running it once on prod, which also settles the read-only role and `similarity()` question, while B2 is the only write path. Requirements are in `_bmad-output/specs/ai-dedup-review/DESIGN.md` section 5 (items 1, 3 and 5 to 11). Depends on B1's evidence hash and contract.

## Deferred from: bmad-quick-dev review of spec-ai-dedup-review-export (2026-10-31)

- source_spec: `_bmad-output/implementation-artifacts/spec-ai-dedup-review-export.md`
  summary: Every workflow that holds a database or cloud secret runs `pnpm install --frozen-lockfile` (dependency lifecycle scripts) and third-party actions pinned by tag before the step that uses the secret, so install-time code could read or misuse it.
  evidence: Surfaced by Blind Hunter on the new export workflow, which follows the same pattern as `merge-twin-profiles.yml` and the backfill workflows (the older ones hold the full-privilege `DATABASE_URL`). Fix across all workflows: `pnpm install --ignore-scripts` where the build allows it, pin actions by commit SHA, and keep secrets out of any step that runs before the install.

## Deferred from: bmad-quick-dev split of spec-reextract-read-all-slide-images (2026-10-31)

- source_spec: `_bmad-output/implementation-artifacts/spec-reextract-read-all-slide-images.md`
  summary: Moderator Apply for re-extract: apply the previewed extraction in one transaction so a post first stored as one event becomes a roundup linked to several events, reusing the post's existing events (id, slug, favorites, calendar entries survive) as stubs and ingesting the rest as new stub events.
  evidence: Split from the slide-image fix at the multi-goal check: the fix is shippable alone, and Apply is only reliable once every slide is read, while Apply is the only write path (AD-40 amendment, shared ingestion write function, `(post, ordinal)` unique handling, an undo question). The design draft is `_bmad-output/specs/reextract-apply-roundup/DESIGN.md`.

## Deferred from: bmad-quick-dev review of spec-reextract-read-all-slide-images (2026-10-31)

- source_spec: `_bmad-output/implementation-artifacts/spec-reextract-read-all-slide-images.md`
  summary: Two moderators, or a double click, on the same stale post inside a few seconds both pass the rescrape cooldown (the check runs before the scrape, and the job row is inserted after it) and both call `getPostByUrl`, doubling the scraper credit.
  evidence: Surfaced by Edge Case Hunter. Pre-existing for posts with no stored caption; more reachable now that a stored-caption post with expired image links also rescrapes. Fix: record the cooldown row before the scrape, or take a short per-URL lease.
- source_spec: `_bmad-output/implementation-artifacts/spec-reextract-read-all-slide-images.md`
  summary: The moderator re-extract rescrape and `extractEventDataFromUrl` call `getScraperAdapter(platform).getPostByUrl` without `isScrapableAccountType()`, which `project-context.md` says every code path that starts a scrape must call; neither is on the AD-34 entry-point list.
  evidence: Surfaced by Blind Hunter. Pre-existing (a single post URL fetch, not an account scrape), widened a little by BUG-099. Needs a decision: either record these two paths as exempt in AD-34, or gate stored posts on the owning account's type.

## Deferred from: bmad-quick-dev review of spec-reextract-apply-roundup (2026-10-31)

- source_spec: `_bmad-output/implementation-artifacts/spec-reextract-apply-roundup.md`
  summary: A re-extract preview keeps its validated extraction (`result_data.extracted`: event text, links, schedules) on its `manual_extraction_jobs` row until it is applied; a preview that is never applied, or has expired, keeps it indefinitely, and nothing sweeps the table.
  evidence: Surfaced by two reviewers. The privacy discards (private contact, child performer names) are applied before it is stored, and the caption is never kept, so what remains is event text that is public once an event exists; it is still more retention than needed. Fix: null `extracted` in the stale-job sweep FIND-086 already asks for (any job older than the 30-minute apply window).
- source_spec: `_bmad-output/implementation-artifacts/spec-reextract-apply-roundup.md`
  summary: Apply never turns an existing stub back into a full event, and never reconciles a post whose events changed between the preview and the apply (only the post row and the job row are locked).
  evidence: Surfaced by two reviewers. Stub-to-full happens through an organizer post being linked (PRD 3.7), and a drift within 30 minutes costs at worst a mis-pairing the moderator can edit; a drift check (hash of the post's event links in the job) is the fix if it is ever seen.

## Deferred from: bmad-quick-dev split of spec-ai-dedup-review-via-flag (2026-10-31)

- source_spec: `_bmad-output/implementation-artifacts/spec-ai-dedup-review-via-flag.md`
  summary: Piece B2b of the AI-assisted dedup review (still `FIND-108`): the apply workflow and script -- hashed Claude-account-email invoker check against an active moderator, `evidenceHash` re-verification (stale = skip), deterministic floor, per-run cap 10 and per-day cap counted from `ai_skill` rows, kill-switch variable, `validate` mode on the read-only secret, the new AD, the PRD amendment, `3-database.md` and the runbook.
  evidence: Split from B2a (the `resolved_via`/`performed_via` flag, which changes no behavior and ships alone) at the multi-goal check, so the schema migration is not bundled with the only write path. Decisions: invoker identity is the SHA-256 of the lowercased Claude account email (a public log must not show it), no dedicated moderator user and no email repository variable; the skill is named `moderator-dedup-review`. Needs B2a first.

## Deferred from: bmad-quick-dev split of spec-ai-dedup-review-apply-engine (2026-10-31)

- source_spec: `_bmad-output/implementation-artifacts/spec-ai-dedup-review-apply-engine.md`
  summary: Piece B2b-2 of the AI-assisted dedup review: the `dedup-review-apply` workflow with `validate` and `apply` modes, the write secret in the `dedup-review` environment (its name is the owner's to confirm), the kill-switch repository variable and the decisions input, plus the new AD, the PRD amendment (PRD 3.7 and 3.9.3 say a moderator approves mid pairs), `3-database.md`, `7-event-dedup.md`, the runbook, both architecture diagrams and `project-context.md`. The review of B2b-1 also made these B2b-2's: a workflow `concurrency:` group so two apply runs cannot overlap, an environment approval gate in addition to `--live`, passing the invoker hash through the environment, a way for moderators to list the `ai_skill` merges (the `mergeId` list in the log is otherwise the only handle), and which credential each mode uses. From the review of the B2b-1 code: the workflow must fail when the `DEDUP_REVIEW_APPLY_BEGIN`/`END` markers are missing from the log (the script exits 0 if it is run under a wrong file name), and must treat a non-zero exit after a live run as possibly committed.
  evidence: Split from B2b-1 (the decision validator, floor, caps and apply script, which ship dark and can be reviewed and tested alone) at the multi-goal check, so the engine's review is not mixed with a workflow, a credential decision and an AD/PRD edit. Needs B2b-1 on `master` first (the workflow calls the script); the skill (`FIND-104`) needs this.

## Deferred from: bmad-quick-dev review of spec-ai-dedup-review-apply-engine (2026-10-31)

- source_spec: `_bmad-output/implementation-artifacts/spec-ai-dedup-review-apply-engine.md`
  summary: `undoEventMerge` does not refuse when the winner or the loser has a later live merge, so undoing an earlier merge after the winner was itself merged away leaves an inconsistent state (an alias chain pointing at a merged event).
  evidence: Found by the architecture review of the apply engine; it is pre-existing and reachable by a moderator today, but the apply path makes it likelier (an automated run can merge a winner shortly before a human undoes an older merge). Not caused by B2b-1.

## Deferred from: bmad-quick-dev review of spec-ai-dedup-review-apply-workflow (2026-11-01)

- source_spec: `_bmad-output/implementation-artifacts/spec-ai-dedup-review-apply-workflow.md`
  summary: Replace the owner (migration) role in the `DEDUP_REVIEW_APPLY_DATABASE_URL` secret with a narrow write role by 2026-12-31 (write on the tables a merge changes, `BYPASSRLS`, no DDL, no `auth` schema, a `statement_timeout`), and record the workflow run id in `event_merges` so a merge can be traced to its run and approver once the Actions logs have expired.
  evidence: AD-45 Rule 8 makes the owner role a time-boxed exception, and the architecture review of the workflow found that the floor, caps and kill switch bound a wrong decision but not a leaked credential. The Actions log keeps the `mergeId` list only 90 days and does not record the approver, so the run id in the journal is the durable link (it needs a change to the apply script and a column, so it is not part of the workflow piece).

- source_spec: `_bmad-output/implementation-artifacts/spec-ai-dedup-review-apply-workflow.md`
  summary: A moderator-facing view of AI-assisted merges: a list or badge built on `resolved_via` and `performed_via`, with the undo action beside each, so rolling back no longer depends on the runbook's database query.
  evidence: The PRD amendment says an AI merge is recorded as AI-assisted and can be undone like any merge, but no screen shows the flag; moderators can only learn of an AI merge from the runbook. Deferred as a user-visible item of its own (exposing the flag in GraphQL is under Ask First in the flag spec).

## Deferred from: bmad-quick-dev split of spec-find-104-moderator-dedup-review-skill (2026-11-03)

- source_spec: none
  summary: The export's `recentlyResolved` hides human decisions: it is capped at 200 (`DEDUP_REVIEW_RECENT_LIMIT`) and its first and latest runs held only `expired`/`system` rows, so the AI reviewer cannot see which escalated pairs a moderator accepted or rejected, or close their issues. Leave `expired` rows out of the 200 (or report them as a separate count such as `expiredCount`) in `buildDedupReviewExport` and the contract in `packages/domain/src/events/dedup-review-evidence.ts`, with 100% domain tests and the runbook line in `7-event-dedup.md` updated. While there, add `oldestPendingAt` (the `createdAt` of the oldest pending suggestion, queue-wide): the export never outputs a suggestion's age, so the skill's insight issue can only show an approximate oldest age until it exists.
  evidence: Split from the `moderator-dedup-review` skill (`FIND-104`) at the multi-goal check: a code change to owned paths (`apps/backend/src/lib/events/dedup-review-export.ts`, `packages/domain/src/events/dedup-review-*`) with its own tests and review, shippable without the skill. Seen again on 2026-11-03 (export run `dryrun-pick`: 160 pending, `recentlyResolved` 200 of 200 `expired`/`system`, `recentlyResolvedTruncated: true`). The skill is written to cope until this lands: it closes an escalation issue only when the suggestion id appears in `recentlyResolved` with a human status, and lists every other open issue as "unknown, left open". **Resolved 2026-11-05 (`FIND-115`, `spec-find-115-export-resolution-report.md`):** the export now reports `skipResolved` for the sent ids, keeps `recentlyResolved` to decisions, counts expiries in `recentlyExpiredCount`, and adds `oldestPendingAt` and `oldestUnskippedPendingAt`.

## Deferred from: bmad-quick-dev review of spec-find-104-moderator-dedup-review-skill (2026-11-03)

- source_spec: `_bmad-output/implementation-artifacts/spec-find-104-moderator-dedup-review-skill.md`
  summary: Narrow what a cloud session that holds the owner's GitHub token can reach. Put `/.claude/settings.json` (its `SessionStart` hook runs `scripts/cloud-db-setup.sh` inside the session), `/CLAUDE.md`, the other `.claude/skills/` and the rubric docs (`project-context.md`, `7-event-dedup.md`) under CODEOWNERS, and decide between three ways to make the AD-45 Rule 6 gate real: a fine-grained token or a separate non-reviewer account for the session (Actions write, Issues write, Contents read) with "Prevent self-review" on; the owner dispatching `apply` by hand in the Actions UI from inputs the skill prints; or a scoped tool allowlist for the session. A project-wide deny of the merge and push tools in `.claude/settings.json` would also stop the pull-request and merge work the owner asks sessions for, so it needs a scoped mechanism.
  evidence: Blocker in the architecture review of the skill spec: the owner-token limit was prose only, and the session's tool set includes merge, push, file writes and workflow cancel, rerun and log deletion. CODEOWNERS does not bind the owner's token (its own header says so), so owning the skill folder protects it only from everyone else. The skill carries an allowlist, a validate-only rule for unattended sessions and a preflight that its folder equals `origin/master` meanwhile; none of these is enforced by the platform.

## Deferred from: bmad-quick-dev code review of spec-find-104-moderator-dedup-review-skill (2026-11-03)

- source_spec: `_bmad-output/implementation-artifacts/spec-find-104-moderator-dedup-review-skill.md`
  summary: Three follow-ups to the skill. (1) A pair whose escalation issue a person closed while the suggestion is still pending keeps leading every export, because only open issue ids go in `skip_ids`; sending closed ids as well would break the exact count of open issues whose suggestion is no longer pending, so a structural fix needs the export to say which of the sent ids are resolved. (2) The export prints U+2028, U+2029 and U+0085 raw inside its one JSON line (`JSON.stringify` does not escape them); if the Actions log service splits lines there, a hostile event name makes every report unreadable and its pair stays at the head of the queue, so `formatDedupReviewExport` should escape them (owned code in `packages/domain`, unverified whether Actions splits there). (3) `test_dedup_report.py` is not run by CI. (4) The skill reopens a closed issue whenever `undoneMergeCount` is above 0 and has no memory of an earlier reopening, so an issue a person closes again is reopened on every run; remembering the count (it is printed in the issue body) would fix it.
  evidence: Raised by the blind and edge-case reviews of the skill. (1) was confirmed by reading the skill's step order; the skill reports the pair and stamps the insight issue `blocked` meanwhile. (2) was reasoned, not confirmed. (3) needs a workflow edit, which is an owned path and a separate change.

## Deferred from: bmad-quick-dev review of spec-find-115-export-resolution-report (2026-11-06)

- source_spec: `_bmad-output/implementation-artifacts/spec-find-115-export-resolution-report.md`
  summary: Three small gaps left on purpose. (1) A suggestion that no longer exists (`missing` in `skipResolved`, deleted with its event) keeps its escalation issue open, so it holds a `skip_ids` slot and raises `sent-ids-missing` on every run; enough of them freeze the skill at the cap. The frozen spec says the reader reports `missing` and never closes it, so this needs the owner's decision: close the issue with a fixed comment once the owner confirms the database is the right one, or let `settle` close it after N consecutive runs. (2) `export-header --sent-file` checks the count of ids and that every resolved id was sent, but the export does not echo the pending ids it counted, so a swapped pending id goes unseen. (3) A decided or expired row whose `resolved_at` is null is in neither `recentlyResolved` nor `recentlyExpiredCount`, so `settle` cannot see it for an id that was not sent (the expiry tool always sets the time, so only legacy rows are affected).
  evidence: Raised by the blind review (1) and the edge-case review (2, 3) of FIND-115. (1) follows from the spec text and the skill's step 2; (2) was confirmed by running the reader; (3) was reasoned from the query, not confirmed against data. The wording of SKILL.md now says what `--sent-file` really checks.

## Deferred from: bmad-quick-dev split of spec-find-119-attended-decision-loop (2026-11-06)

- source_spec: none
  summary: Let a moderator REJECT an escalated pair from the attended session's popup, by adding an apply-side reject path: a new decision kind or mode of `dedup-review-apply` that records `rejected` through `resolveSuggestedMatch(..., 'REJECT', via: 'ai_skill')` under the invoker moderator, with the same hash and stale checks, the caps (AD-45 Rule 4 already counts AI rejections in the 24-hour cap) and the guard script's report check. It changes AD-45 Rule 3 ("The reviewer never rejects"), the apply workflow and `scripts/dedup-review-apply-guard.sh` (owned paths, Ask First), and needs an architecture decision on three points: a reject is not undoable through `undoEventMerge` and silently removes a pair from every moderator's queue; the apply workflow cannot tell a human's popup answer from a prompt-injected session's decision (the gate releases a credential, it does not review decisions, Rule 6); and whether a reject needs a stricter cap than a merge.
  evidence: Split from the attended decision loop (`FIND-119`) at the multi-goal check on the owner's choice: the loop with accept and skip ships and is reviewed without it, and the reject option stays in the app until this lands. The owner asked for accept, reject or skip in the popup on 2026-11-06; the floor stays (a floor-refused pair can only be rejected or skipped, so until this lands it can only be skipped).

## Deferred from: bmad-quick-dev split of spec-find-120-apply-side-reject (2026-11-06)

- source_spec: none
  summary: Add the Reject option to the attended decision loop (`SKILL.md` step 8): the popup offers Accept, Reject or Skip and shows a reject for any open escalated pair including a floor-refused one; `decisions` gains the action (`decisions LOG ID... --reject ID,...`); a rejected pair's issue is closed at once with a fixed comment and `outcome:rejected` (`close-decided` handles a `rejected` result); `SKILL.md` rule 7 ("never reject a suggestion") and step 8 are rewritten so a reject needs a moderator's popup answer in an attended session and the daily AI review alone still never rejects; and the loop skips its validate round when nothing in the export can be offered (a pre-check, only if it needs no apply behaviour). It cannot ship before the apply-side reject path (`FIND-120`).
  evidence: Split from the apply-side reject path at the multi-goal check: the apply side (domain, backend, workflow text, guard script, the reader's report check, AD-45, runbook) ships and is reviewed alone, and a person can already dispatch a reject through the workflow with it. The 2026-11-06 loop run found all 10 escalated pairs floor-refused, so only Reject would have produced popups.
\n
## Deferred from: bmad-quick-dev review of spec-find-120-apply-side-reject (2026-11-07)

- source_spec: `_bmad-output/implementation-artifacts/spec-find-120-apply-side-reject.md`
  summary: Loose ends of the apply-side reject path. (1) A reject's `resolved_at` is written by `resolveSuggestedMatch` from the runner's clock (`new Date()`), while `countAiActionsLast24h` and `countAiRejectsLast24h` count with the database's `now()`, so a runner clock that is behind lets a reject leave the 24-hour window early (the merge path takes its journal time from the database default). (2) The reject cap and the shared day cap both report `per-day-cap`, and a failed reject reports `merge-failed`, so a report cannot say which cap bound or what failed; a separate reason code would need the reader's `ALL_REASONS` and the `SKILL.md` table. (3) `close-decided` lists a rejected result under `notMerged` with a null reason, which reads like a failure; the attended loop's Reject option (`FIND-121`) is where it is handled. **Resolved 2026-11-07 (FIND-121):** `close-decided` now lists a pair that was not applied under `notApplied` with its action and reason, and closes rejected ones with `outcome:rejected`.
  evidence: Raised by the blind and edge-case reviews of FIND-120, found by reading the code; (1) was not run against a skewed clock. All three are low: the clock error is small on a GitHub runner and errs toward a slightly wider window, the reasons are documented as reused, and (3) changes nothing for an accept-only run.

## Deferred from: bmad-quick-dev review of spec-find-121-loop-reject-option (2026-11-07)

- source_spec: `_bmad-output/implementation-artifacts/spec-find-121-loop-reject-option.md`
  summary: Loose ends of the loop's Reject. (1) The loop validates every candidate as an accept in one run, so a pair that shares an event with an earlier eligible pair gets `event-already-in-run` and is offered Reject only; if the moderator skips the earlier pair, the later pair's Accept is never offered, and the accept day cap is likewise counted over all candidates, so skipped pairs do not free room until the next export. (2) The tests `test_the_options_are_constants_whatever_the_event_text_says` and `test_the_cost_of_a_reject_is_in_the_option_so_a_cut_of_the_text_cannot_remove_it` would pass for an implementation that ignores the pair, since `options_for` never sees it. (3) `comment --rejected` is silently ignored for kinds other than `decided`; `decisions` (not `confirm`) still takes an accept of a non-`mid` pair, which the apply floor refuses; the `brief` fallback cut can drop the Signals and Clue lines of a reject-only popup.
  evidence: Raised by the blind review (2 and 3 by reading the tests; the nits) and the edge-case review (1, and the `decisions` accept by running the reader) of FIND-121. All are low: the apply floor and the exact-set `validate` still refuse what the reader lets through, and a skipped pair returns in the next export.

## Deferred from: bmad-quick-dev split of spec-find-124-apply-side-floor-override (2026-11-07)

- source_spec: none
  summary: Add the second merge option to the attended decision loop (`SKILL.md` step 8 and `dedup_report.py`): the popup offers Merge (today's accept, judged by the floor) and Merge regardless of the floor (the new `accept-override` decision of FIND-124), plus Reject and Skip, for any pending pair that is not gone; the reader builds the options, the confirmation and the `decisions` string (`--override IDS`); `close-decided` and `insight-comment` handle a merge made with the override; `SKILL.md` rule 7 is extended so the override needs the same three attended conditions as a reject, and the daily and unattended review never use it; the loop's own "Accept (merge)" label becomes "Merge". The reader's and the skill's own batch sizes (the loop's 10 pairs, the confirmation's limit) follow the owner-tunable caps of `FIND-126`.
  evidence: Split from the apply-side floor override (`FIND-124`) at the multi-goal check on the owner's choice (2026-11-07): the apply side, with its switch, caps and amendments of AD-45, ships and is reviewed alone, and a person can already dispatch an override through the workflow with it. Raised by the owner after the loop offered pair #146 (refused as `name-mismatch`) only Reject and Skip.

- source_spec: none
  summary: Make the three apply caps owner-tunable: the variables `DEDUP_REVIEW_PER_RUN_CAP`, `DEDUP_REVIEW_PER_DAY_CAP` and `DEDUP_REVIEW_PER_DAY_REJECT_CAP` of `dedup-review-live` (unset means 10, 25, 10), a pure `resolveDedupReviewCaps(env)` with an exact digit pattern (`^[1-9][0-9]*$`) and ceilings the code owns (per run `DEDUP_REVIEW_MAX_DECISIONS`, per day 200, rejects 25), a `capsForRun(mode, env)` so `apply` reads them and `validate` keeps the defaults, a library assert of the ceilings, an early workflow step that refuses a bad value before Checkout, a fixed per-run sub-cap of 10 for `accept-override` merges so raising the per-run cap does not widen the floor-less path, the restated AD-45 worst cases (rejects above 10 a day), setup step 5 naming the three variables, and the runbook note that the approver cannot see caps in the run name.
  evidence: Split from the apply-side floor override (`FIND-124`) on the owner's choice after the architecture review (2026-11-07): caps share no code path, switch or acceptance criterion with the override, and tunable caps do not make the daily review scale by themselves while the skill's own batch sizes stay fixed (`FIND-125`). Raised by the owner: a fixed cap would stop the daily review catching up as the app scales.

## Deferred from: bmad-quick-dev review of spec-find-124-apply-side-floor-override (2026-11-07)

- source_spec: `_bmad-output/implementation-artifacts/spec-find-124-apply-side-floor-override.md`
  summary: Loose ends of the apply-side floor override. (1) No database-level test builds a `high`-tier pair or an `undone-before` pair through `lookupFreshPair` for an override; the pure judge test covers both and the library test covers `low-tier`, `outside-window` and `name-mismatch`. (2) With `allow_rejects` off, a mistyped action such as `Accept-Override` fails in the `inputs` job with "needs allow_rejects" even when `allow_floor_override` is on; only the script's own message names the field. (3) The kill switch returns its `disabled` report before any flag check, so a run with the override input and the kill switch on never reports a missing override variable. (4) `FloorOverrideReportTests` has three cases that fail at the same reader check, so it pins only that the reader refuses an override report, not each outcome separately.
  evidence: Raised by the blind review (4) and the edge-case review (1, 2) of FIND-124, and by reading the CLI order (3). All are low: the judge test, the script and the guard still refuse or cover each case, and the order of refusals is safe.

## Deferred from: bmad-quick-dev review of spec-backlog-collision-safe-ids (2026-11-08)

- source_spec: `_bmad-output/implementation-artifacts/spec-backlog-collision-safe-ids.md`
  summary: Three known limits of check 17, none caused by the ID scheme. (1) If `backlog.yaml` is moved or renamed between the merge-base and `origin/master`, `_ids_at` reads the base board as empty, so every legacy key fails "not at the merge-base" and the board floods red (loud, and capped at exit 255); track the board by its path at each ref, or fail with a clear "board moved" message. (2) A stacked branch that carries a parent PR's rows after the parent was squash-merged gets those rows reported as "also added on origin/master"; same key with the same row value should not count as a collision. (3) A branch that deletes a row and adds an unrelated row under the same key looks like no change, because the gone-ID rule compares key sets only; the spec's Design Notes rejected comparing titles (a title edit would false-positive), so a stable per-row fingerprint such as `created` plus `type` at birth would be the starting point.
  evidence: Raised by the edge-case review (1 and 2 by tracing `_ids_at` and the collision set) and the blind review (1 and 3) of the collision-safe ID change. All are low: (1) fails loudly and never passes silently, (2) only affects a local pre-push run, and (3) needs a deliberate delete-and-reuse that the spec forbids and review would see in the diff.

## Deferred from: bmad-quick-dev gate run of spec-backlog-collision-safe-ids: Bright Data trigger test depends on a local .env (2026-11-09)

- source_spec: `_bmad-output/implementation-artifacts/spec-backlog-collision-safe-ids.md`
  summary: A test passes or fails depending on a developer's local `.env`: `returns CAPACITY_EXHAUSTED when capacity unavailable` in `apps/backend/src/lib/scraper/__tests__/trigger-brightdata-for-target.test.ts` inserts 10,000 used items and assumes the code defaults (USD 1.50 per 1,000 items, budget 7.50, threshold ratio 0.9). `loadBackendEnv` reads the root `.env` through dotenv, so a `.env` with `BRIGHTDATA_PRICE_PER_1000_ITEMS_USD=0.005` and `BRIGHTDATA_MONTHLY_BUDGET_USD=5.00` makes those items cost USD 0.05 against a 4.50 limit; capacity stays available, the trigger goes on to `getScrapeCursor` with the non-UUID profile id `test-brightdata-profile`, Postgres rejects it, and the result is `TRIGGER_ERROR` instead of `CAPACITY_EXHAUSTED`. Fix direction: have the test set its own price and budget (or insert enough used items to exceed any sane budget) and use a real UUID for the profile id. Exporting the variables in the shell does not help under turbo, whose strict env mode drops them before the test runs.
  evidence: Reproduced on 2026-11-09 in a sandbox whose git-ignored root `.env` sets those two variables: the test failed in two full runs and in a single-file run, and passed once the code defaults were exported to that single-file run. Master's CI run at `c78aff8` passed, because CI has no `.env`. Low: a local-only failure, but it blocks a clean local `pnpm test` for anyone whose `.env` carries real pricing.


## Deferred from: bmad-quick-dev gate run of spec-backlog-collision-safe-ids: daily-batch no-targets test has a stale cutoff and shared-DB state (2026-11-09)

- source_spec: `_bmad-output/implementation-artifacts/spec-backlog-collision-safe-ids.md`
  summary: The `the batch row records why a cycle found no targets, and only then` test in `apps/backend/src/lambdas/scraper.test.ts` is stale and depends on database state. When the cycle finds no targets it asserts the reason matches `since 2000-01-01T00:00:00.000Z`, but a scheduled cycle subtracts `SCHEDULED_SCRAPE_DUE_MARGIN_MS` (1 hour, `packages/domain/src/scraper/resolve-scrape-due-cutoff.ts`), so the real text says `since 1999-12-31T23:00:00.000Z`. The assertion only runs when no profile is due. A fresh seed holds a never-scraped profile, so the test takes its other branch and passes; once earlier runs stamp `lastScrapedAt` on the seeded profiles, nothing is due and the stale regex fails. Fix direction: expect the event time minus the margin (import the constant) and make the test own its data (seed or clear a never-scraped profile) so it always takes the same branch.
  evidence: Reproduced on 2026-11-09: the test passed on a fresh seed and failed after repeated full runs on the same database (`2 subscribed profile(s) eligible: 2 skipped as scraped since 1999-12-31T23:00:00.000Z`), then passed again after re-seeding. Master's CI passes because each run starts from a fresh seed. Low: a latent test defect that surfaces only on a reused database, but it makes a local re-run of the backend suite fail for a reason unrelated to the change under test.

## Deferred from: bmad-quick-dev review of spec-location-keywords-extraction: corrections drop keywords, placeholder overwrites a real location (2026-11-10)

- source_spec: `_bmad-output/implementation-artifacts/spec-location-keywords-extraction.md`
  summary: An AI-assisted correction (`extractEventDataFromUrl` then `submitCorrection`) that changes `location` clears the row's `location_keywords` and never receives the fresh ones, because `ProposedEventCorrection` and its GraphQL input carry no keywords (`map-extraction-payload-to-proposed-correction.ts` copies only `location`), so a corrected event has null keywords for good and the slice 2 link and geocoder fall back to the display text.
  evidence: Both reviewers traced `resolvers.ts` `submitCorrection` (keywords cleared when the text differs) and the mapper; slice 1 deliberately keeps keywords out of the correction types (spec Never), and `location` becomes a protected field after a correction so enrichment never refills them.

- source_spec: `_bmad-output/implementation-artifacts/spec-location-keywords-extraction.md`
  summary: Non-additive enrichment in `set-event-primary-post.ts` overwrites a real event `location` with the "Location not specified" placeholder when a thin re-extraction has no location (the placeholder is non-null), and the keywords now go with it.
  evidence: Edge-case review of `enrichAndPromoteEvent`: `buildEventInsertValues` maps an absent location to `LOCATION_NOT_SPECIFIED`, which passes the `value === null` guard in the field loop; the overwrite predates the keywords work (additive mode already guards placeholders through `UNFILLED_PLACEHOLDERS`).


## Deferred from: bmad-quick-dev review of spec-location-keywords-extraction (separate keywords call) (2026-11-11)

- source_spec: `_bmad-output/implementation-artifacts/spec-location-keywords-extraction.md`
  summary: The keywords call's 10 s timeout abandons the gateway request instead of cancelling it, and its tokens are not in the extraction audit log.
  evidence: `withTimeout` in `generate-location-keywords.ts` races the promise; `callGemini` takes no `AbortSignal`, so the request (and any gateway retries or busy waits) keeps running and spending key quota; `writeExtractionAuditLog` only records the extraction call's tokens.

- source_spec: `_bmad-output/implementation-artifacts/spec-location-keywords-extraction.md`
  summary: A keywords answer cut off at the output cap fails to parse, so the whole batch is dropped though most items were complete.
  evidence: `JSON.parse` of the full text in `generateLocationKeywords`; the cap is `2048 + 200 * strings` (max 8192) and there is no salvage of complete objects.

- source_spec: `_bmad-output/implementation-artifacts/spec-location-keywords-extraction.md`
  summary: A replayed cursor step repeats its keywords call (a paid call, up to 10 s) because the step's keywords are not recorded before the cursor commit.
  evidence: `process-extraction-step.ts` calls `generateLocationKeywords(fresh, ...)` before the compare-and-set commit; SQS redelivery re-runs it.

- source_spec: `_bmad-output/implementation-artifacts/spec-location-keywords-extraction.md`
  summary: `submitCorrection` clears keywords with `lower(btrim(...))` while enrichment and the generator compare with `normalizeLocationText` (NFC, collapsed whitespace), so a whitespace-only correction clears keywords the other paths would keep.
  evidence: `schema/resolvers.ts` CASE expressions vs `set-event-primary-post.ts` `resolveKeywordsPatch`; the cost is only that slice 2 falls back to the text ladder for that row.

- source_spec: `_bmad-output/implementation-artifacts/spec-location-keywords-extraction.md`
  summary: The prompt rule against "various locations" as an event `location` is the only guard; a stored `events.location` of "Berbagai lokasi ..." is not checked in code (only keywords are).
  evidence: `SUMMARY_OF_PLACES` in `normalize-location-keywords.ts` is applied to keywords only; the Samsat failure came from exactly this string in `location`.

- source_spec: `_bmad-output/implementation-artifacts/spec-location-keywords-extraction.md`
  summary: Prompt rule 5 says the event-level `location` is left absent when the schedules share no common area; the transform then falls back to the account's default location, so a multi-city single event from a Jakarta account stores "Jakarta" as its location.
  evidence: `build-gemini-request.ts` rule 5; `transform-gemini-response-to-event-info.ts:52-54` (`payload.location || defaultLocation`). Rare after rule a2 (parallel venues are separate events); changing the wording needs a live A/B on a multi-city single-event post first.

## Deferred from: code review of 11-9-skip-geocoding-for-online-only-locations (2026-11-28)

- source_spec: `_bmad-output/implementation-artifacts/11-9-skip-geocoding-for-online-only-locations.md`
  summary: EXPERIENCE.md's Story 11.9 online-only exception sentence was added to the "Related Events Area" paragraph, which (unchanged) says every item there renders via `{components.event_card_compact}` — but `EventCardCompact.tsx` renders its `locationName` prop as a plain clamped text line, never a map link. The actual `LocationLink`/`isOnlineOnlyLocation` code this diff touches lives in `EventDetailView.tsx`'s own "Schedules" block (the primary event's own schedule address), a different section this paragraph doesn't describe.
  evidence: AC 9 named this exact sentence to edit, so the diff did what was asked; read `EventCardCompact.tsx` (locationName renders as plain text, no `<a>`/`LocationLink`) against the "always renders as a map link" premise of the paragraph it sits in — the mismatch predates this story.
- source_spec: `_bmad-output/implementation-artifacts/11-9-skip-geocoding-for-online-only-locations.md`
  summary: `GENERIC_KEYWORDS` (the filter `normalizeLocationKeywords` applies to a `locationKeywords` entry before the geocoder's keyword ladder runs) recognizes only `zoom, online, daring, virtual, via zoom, google meet` as online-sounding — it was not extended alongside this story's much richer `ONLINE_WORDS` (23 entries, including `instagram, youtube, live, teams, microsoft, webinar, meeting/meetings, link, privat/private`). A `locationKeywords` entry such as "Instagram Live" or "Teams Meeting" survives `normalizeLocationKeywords` untouched and is geocoded via the keyword ladder, the same wrong-pin outcome this story prevents for free text.
  evidence: Raised by the Blind Hunter review. Read `normalize-location-keywords.ts:7-31` (the two word lists) and `buildKeywordQueries`'s consumption of `normalizeLocationKeywords`'s output; this path predates Story 11.9 and is unchanged by it.


## Deferred from: code review of 11-1-add-a-prompt-seam-to-the-extraction-request-builder (2026-11-30)

- source_spec: `_bmad-output/implementation-artifacts/11-1-add-a-prompt-seam-to-the-extraction-request-builder.md`
  summary: The variant parity check (`checkExtractionVariant`) compares property names only, so a candidate that adds an enum value or changes a property type on the Gemini side, without the same change in its `validationSchema`, passes the check and then fails AJV on live answers.
  evidence: `parityProblems` in `extraction-variant-checks.ts` walks `properties` and `items` and tests `name in vProps`; AC 5 names only presence. Not caught offline; the Story 11.2 live run would show it as validation failures. Hand-off for 11.2: add enum and type parity, or accept that the live run is the guard.
- source_spec: `_bmad-output/implementation-artifacts/11-1-add-a-prompt-seam-to-the-extraction-request-builder.md`
  summary: The per-event object `geminiEventResponseSchema` is one module-level constant shared by every `buildResponseSchema()` call and by `geminiExtractionResponseSchema`, so a candidate built from the production schema that mutates a nested node changes production's schema in the same process.
  evidence: Same in the baseline (`f9070e5`); the seam makes candidates likely. Recorded by the dev in the story's Dev Agent Record as a finding for Story 11.2; the new tests deep-copy before mutating, and the `ExtractionVariant.buildResponseSchema` comment now says so. A code fix (a fresh per-event object per call) belongs with 11.2 or the first candidate, with the lock re-run.


## Deferred from: code review (2026-11-30)

- source_spec: `_bmad-output/implementation-artifacts/11-5-port-title-rule-v2-with-its-three-fixes-to-the-domain-package.md`
  summary: Unanchored POC substrings (`check-?in`, `load[- ]?in`, `gladi`, `konser`, `congress`, `redeem`, `pengambilan`, `grand final`, `day \d+ (main|music|stage)`) match longer words ("Checking", "Download instructions", "Konservasi").
  evidence: Inherited verbatim from the POC, which the story says to port unchanged (`classify-stage.ts`, `MAIN_DAY_RE` and `PREPARATION_RE`). Pre-existing.
- source_spec: `_bmad-output/implementation-artifacts/11-5-port-title-rule-v2-with-its-three-fixes-to-the-domain-package.md`
  summary: Separator variants fall to the default `event` ("Check In", "Early-Bird", "Pre Sale", "Race-Pack", "Ticket-Sale", "Re registration", double spaces or NBSP in literal-space phrases); "Announced" is not matched.
  evidence: POC behaviour (`classify-stage.ts`, the word lists). Pre-existing.
- source_spec: `_bmad-output/implementation-artifacts/11-5-port-title-rule-v2-with-its-three-fixes-to-the-domain-package.md`
  summary: Rule order is the POC's: a main-day word beats ticket-sale ("Presale Tiket Konser" is `event` by title, so it also counts as an event row for `classifyEventStages` and blocks the promotion of the event's other ticket-sale rows) and `REGISTRATION_RE` beats `SUBMISSION_RE` ("Last Call for Papers" is `registration`).
  evidence: POC rule order (`classifyByTitle` in `classify-stage.ts`). Pre-existing.
- source_spec: `_bmad-output/implementation-artifacts/11-5-port-title-rule-v2-with-its-three-fixes-to-the-domain-package.md`
  summary: `congress` and `pengambilan` in the preparation list win over registration and submission rows ("Call for Papers - Congress", "Pengambilan Keputusan").
  evidence: POC word list (`PREPARATION_RE` in `classify-stage.ts`). Pre-existing.
- source_spec: `_bmad-output/implementation-artifacts/11-5-port-title-rule-v2-with-its-three-fixes-to-the-domain-package.md`
  summary: Test strength: "Registration Batch 2" and "Pendaftaran Gelombang 3" also match the plain `registration` / `pendaftaran` words, so they do not isolate the `batch|gelombang` alternatives (AC 3, minor).
  evidence: `classify-stage.test.ts`, the POC parity test for batch and gelombang. Pre-existing.

## Deferred from: code review of 11-22-replace-the-temporal-toggle-with-a-time-dropdown-with-the-next-7-days-and-use-the-viewers-date (2026-12-01)

- source_spec: `_bmad-output/implementation-artifacts/11-22-replace-the-temporal-toggle-with-a-time-dropdown-with-the-next-7-days-and-use-the-viewers-date.md`
  summary: An AI-applied TODAY or UPCOMING filter still applies while the time dropdown shows "Anytime" when `?temporal=` is absent, so the user cannot see or clear it from the control; the UPCOMING option left the UI without a replacement display.
  evidence: `EventDiscoveryPanel.tsx` uses `filter.temporalFilter` only as a fallback when the dropdown value is null. Design follow-up under IDEA-261124-15a.
- source_spec: `_bmad-output/implementation-artifacts/11-22-replace-the-temporal-toggle-with-a-time-dropdown-with-the-next-7-days-and-use-the-viewers-date.md`
  summary: `NEXT_7_DAYS` is not mapped in the AI filter summary labels, so the summary would print the raw string if a flat filter ever carried it.
  evidence: `summary-clause-formatters.ts:118` falls back to `String(temporalFilter)`. Unreachable from the AI paths today (pinned to TODAY and UPCOMING by tests).
- source_spec: `_bmad-output/implementation-artifacts/11-22-replace-the-temporal-toggle-with-a-time-dropdown-with-the-next-7-days-and-use-the-viewers-date.md`
  summary: The documented residual (a schedule zone different from the viewer's zone can disagree with the card's Ended badge for a few hours) is asserted by no test, and old PostHog dashboards keyed on `UPCOMING` / `ALL` values are not migrated.
  evidence: Fixtures use schedule zone equal to viewer zone; the residual itself is already tracked by BUG-261201-r71.

## Deferred from: quick-dev spec-lambda-nodejs-24-runtime-migration, architect review (2026-12-02)

- source_spec: `_bmad-output/implementation-artifacts/spec-lambda-nodejs-24-runtime-migration.md`
  summary: Ten workflows set up Node with `node-version-file: 'package.json'`, and the root `engines` is `>=22.0.0`, so they run backend scripts (backfills, dedup review, evals) on whatever Node major is newest, not on 24 like CI and the Lambdas. Pin them to `'24'`, or bound `engines` (`>=22 <27`); raising `engines` to `>=24` is not wanted because it forces every developer off Node 22.
  evidence: `grep -l node-version-file .github/workflows/*.yml` lists ten files (for example `dedup-review-apply.yml:232` and `:403`); `ci.yml` pins `'24'` because Node 26 breaks `apps/web` tests (FIND-261126-lxi); `.npmrc` has no `engine-strict`, so a bound would not block local installs. Found by the architect review of the Node 24 migration spec; out of that change's scope.

## Deferred from: code review of story-0-56 (2026-12-02)

- source_spec: `_bmad-output/implementation-artifacts/0-56-check-in-ci-that-the-web-graphql-documents-work-against-the-deployed-api.md`
  summary: Six inline GraphQL documents (four `gql` documents in `unprocessed-payloads-hooks.ts`, two raw-string `previewLocation` queries in `set-default-location-dialog.tsx` and `location-form-dialog.tsx`, per the owner's review of #297) are read by neither the skew check nor codegen, so a skew in them is not caught.
  evidence: AC 1 and `codegen.ts` both scope to `apps/web/src/**/*.graphql`; `grep gql` finds the inline documents at lines 17, 49, 58 and 64. Pre-existing, outside this story's AC.
- source_spec: `_bmad-output/implementation-artifacts/0-56-check-in-ci-that-the-web-graphql-documents-work-against-the-deployed-api.md`
  summary: `run.ts --head-ref X` without `--base-ref` compares against `HEAD^1` of the checked-out commit, not `X^1`.
  evidence: `parseArgs` defaults `baseRef` to `HEAD^1` independently of `headRef`. Manual runs only; the CI step passes neither flag.

## Deferred from: code review of story-0-22 (2026-12-02)

- source_spec: `_bmad-output/implementation-artifacts/0-22-build-the-shared-active-rows-query-filter-helper-for-ad-8.md`
  summary: The AD-8 lint selector covers `isNull(x.deletedAt)` spellings only; `eq(t.deletedAt, null)`, raw ``sql`... deleted_at IS NULL` `` (resolvers.ts:3789, scan-stub-repeats.ts), `isNull(t.deleted_at)`, `d['isNull']`, an import alias and a template-literal key pass lint.
  evidence: `AD8_NO_HAND_WRITTEN_SOFT_DELETE_FILTER` in `packages/eslint-config/invariants.js`; only the local-alias gap is documented there.
- source_spec: `_bmad-output/implementation-artifacts/0-22-build-the-shared-active-rows-query-filter-helper-for-ad-8.md`
  summary: The selector can over-match (descendant combinator, any `.isNull()` method, any `'deletedAt'` literal) and `noInlineConfig` leaves no escape hatch; no live false positive today.
  evidence: `lint:invariants` exits 0 on `apps/backend`; no negative test for these shapes.
- source_spec: `_bmad-output/implementation-artifacts/0-22-build-the-shared-active-rows-query-filter-helper-for-ad-8.md`
  summary: Enforcement test gaps: no `@ts-expect-error` case for a table lacking `deletedAt`, only `eslint-disable-next-line` tested among inline-disable forms, and the lint-chain check is a regex on the script text.
  evidence: `apps/backend/src/eslint-enforcement.test.ts`.

## Deferred from: code review of story-0-21 (2026-12-02)

- source_spec: `_bmad-output/implementation-artifacts/0-21-set-up-fcm-device-token-registry.md`
  summary: No per-user cap on `fcm_tokens` rows and no pruning of stale tokens; `updated_at` is written but nothing reads it.
  evidence: `registerFcmToken` inserts any distinct token for a user. The owner's 2026-08-04 decision put invalid-token cleanup in Story 3.8.
- source_spec: `_bmad-output/implementation-artifacts/0-21-set-up-fcm-device-token-registry.md`
  summary: No test that deleting a user cascades to its `fcm_tokens` rows; and after a forced logout `unregisterFcmToken` fails UNAUTHENTICATED, so the old token stays on the previous user until the next register on that device.
  evidence: The cascade is declared in migration 0012. The logout path needs the client wiring of Story 2.9.

## Deferred from: code review of story-12.4 part A (2026-12-03)

- `carriesPhoneNumber` (Story 12.1's shared matcher) does not match a percent-encoded path such as `/%73end`, and `toComparableHost`'s `/\.+$/` is quadratic on a very long run of dots; harden with Story 12.10, which lifts the number check. **Extended 2026-12-04 (finding 4 of the part A review, Story 12.4 part B):** besides `/%73end`, `https://whatsapp.com//send?phone=...` (a doubled slash) and `https://whatsapp.com/Send?phone=...` (a different case) are also not detected as number-carrying. Story 12.10 handles all of them with the same hardening.
- `outbound_link_blocks.created_by_user_id` is `ON DELETE no action` (a moderator who created a block cannot be deleted) and restore overwrites creator and reason without an actor trail; matches approved design B1, revisit with Story 12.4a.
- **Finding 2 of the part A review, for Story 12.4a (the moderator blocklist page), recorded 2026-12-04:** the kill switch works per public id. The same URL can have both an `ro_` id (a registration option) and an `el_` id (an event link), and an edited URL gets a new `el_` id; this matches AC 4. For a harmful destination the HOST block is the reliable tool, and the moderator page should make that clear.

## Deferred from: planning and development of story-12.4 part B (2026-12-04)

- The widget `frame-ancestors` logic in the root `apps/web/middleware.ts` is not loaded by Next, because `apps/web/src/middleware.ts` exists and the root file is dead code. Not part of Story 12.4 and the file was left untouched. Tracked under backlog ID **BUG-261204-h1g** (owner's local session, 2026-12-04; the row and its note live in the owner's local checkout, not created here). Before anyone ports or deletes the file: it reads `NEXT_PUBLIC_GRAPHQL_ENDPOINT`, which nothing else in the repo declares, so a straight port would likely send `frame-ancestors 'none'` on every embed.
- The first-party "link no longer available" page is fetched by the `/go/[id]` route handler from its own origin. Behind Vercel's deployment protection on a preview, that self-fetch may be refused; the handler then serves the minimal fallback document (same text, status and headers), so a visitor still sees the message. The owner-run Vercel preview request before Story 12.10 shows which of the two a preview gives.

## Deferred from: development of story-12.4 part C (2026-12-04)

- **BUG-261204-fxc** (the correction form can stay disabled about 16 s, not 8 s, or while the browser is offline, as the stored links load: `use-event-links-for-correction.ts` has an 8 s timeout per attempt plus `retry: 1`) is open and is **not** part of part C (API only). Default: its own small web-only pull request. The row and its note exist on `master` (pull request 309); none was created or edited here.
- Optional, later, API-only: remove `EventLinkDescriptor.url` from the schema (it is `null` for every descriptor since part C). No story and no backlog row; there is no measurable trigger (no stale-tab count exists). Stale tabs until then: a browser tab opened before the part B web deploy of 2026-12-04 and not reloaded shows event links as anchors with no destination. **While the empty link rows stay in the correction form, nothing is sent and nothing is cleared (client validation rejects the null URL). But a signed-in user in such a tab who deletes the empty link rows and submits clears the event's stored links:** the pre-B `correction-dialog.tsx` seeds `initialValues.links` from `event.links` and `CorrectionForm.handleSubmit` sends `links: []` when the rows are gone but the initial values had links (read from the code of `5c1f695f`, not run in a browser; owner's local session, gate of part C, 2026-12-04). The window is narrow (a tab opened before the web deploy, event data refetched after the part C API deploy) and a reload heals it; whether Vercel Skew Protection is on was not verified. Accepted by AC 13 and owner answer Q6.

## Deferred from: planning of story-12.5 (2026-12-05)

- **"Follow organizer" on the event page** (handoff section 4, state 5, and decision D9's primary action for an ended event; the prototypes draw it on the ended card and bar): the owner chose to defer it, so Story 12.5 does not build it. An ended event shows "Telah berakhir" / "Acara ini telah berakhir." with favorite and share only. The follow control already exists on the organizer card of the detail view (subscribe toggle). Decide where a follow action belongs on an ended event when a later UI story or the next `bmad-ux` run reopens the page; no story and no backlog row (the owner's local session holds the backlog ID scheme).


## Deferred from: code review of story 12-5b (2026-12-05)

- **Suspense or loading fallback releases the slot (for Story 12.5):** a consumer whose Suspense boundary re-suspends, or a `loading.tsx` fallback that does not render `<BottomBarSlot>`, releases the claim in its layout-effect cleanup and the tab bar flashes back. Story 12.5 must render its skeleton inside `BottomBarSlot` and test the loading-to-loaded swap. Not a defect of the slot itself. No backlog row created: the batch decisions forbid it (the owner's local session holds the backlog ID scheme).
- **Focus after the mobile profile menu is force-closed (low):** when the slot is claimed while the mobile profile sheet is open, `UserMenu` returns focus to the absent tab-bar trigger and focus falls to `<body>`. Only reachable by navigating from the open sheet to a claiming page.

## Deferred from: code review of story-0-57 (2026-12-06)

- Per-IP budget rows (`ip-limit:<operation>:<hash>`, one per distinct address or IPv6 /64) are only pruned after 2 days by one unbounded `DELETE ... LIKE 'ip-limit:%'` in the job-engine sweep's retention step (`apps/backend/src/lib/rate-limit/prune-ip-budget.ts`). A caller with many addresses could grow `alert_email_rate_limits` and slow that delete. No consumer exists until Story 12.10; revisit with its real limits (batch the delete with a limit, or a coarse per-operation counter ahead of the per-IP insert).

## Deferred from: slice review of C8 (story 0.57), 2026-12-11

- Server-side web callers reach the API with no trust headers: `apps/web/src/features/go/resolve-outbound-link.ts:57` (the `/go/[id]` handler), `apps/web/src/lib/graphql-client.ts` when `isServer`, and likely `apps/web/src/app/api/calendar/ics/route.ts`. Only `/api/graphql/route.ts` uses `buildTrustedProxyHeaders`, and nothing (no ratchet, no test) forces adoption, so Story 12.10's per-IP budget on `resolveOutboundLink` would see one Vercel egress IP for every `/go` visitor. Adopt in Story 12.10; the helper takes a `Headers`, a Server Component has only `headers()` from `next/headers`.
- Mechanism built twice: `apps/backend/src/lib/ai-event-filters/prompt-filter-rate-limit-store.ts` keeps its own copy of the compare-and-swap loop (`prompt_filter_rate_limits`) next to the new `takeFixedWindowSlot`. The two can drift. Also the web helper's `visitorIpFrom` and the API's `normalizeIp` validate an IP by two rules (a test pins the header names only).
- The trust alert and its in-process throttle are not keyed by reason: a forged `secret_missing` spends the hourly `proxy-trust-problem` mail and delays a real `secret_wrong` after a secret rotation by up to an hour (the log line still appears once per reason).
- IPv6 keyed by /64: a caller holding a /48 or larger mints unlimited buckets (Story 0.57 Decision 4, owner-gated). Add a coarser prefix or a per-operation ceiling together with the 12.10 limits; same row-growth concern as the round-1 deferral (FIND-261206-5pp).
- `takeFixedWindowSlot` retries up to `maxRequests + 2` sequential select+update rounds under contention (up to 10 000 for an IP budget on the one connection); consider a single-statement atomic upsert. `ROUNDS_BEYOND_MAX_SENDS` keeps its "sends" name and has no other consumer.
- Backend test fixtures still build `GraphQLContext` without `clientIp` (`event-merges.test.ts`, `jobs-read-api.test.ts`, `event-links-for-correction.test.ts`, `events-viewer-timezone.test.ts`, `actor-runs-resolvers.test.ts`, `moderator-list-pagination.test.ts`, `events-account-filter-invalid-id.test.ts`, `registration-options.graphql.test.ts`); they are untyped, so the first resolver that reads `context.clientIp.address` (12.10) will throw in them.
- `route.ts` `graphql_proxy_secret_unset` logs at error level in every environment where the secret is legitimately unset (local, Preview before the owner sets it) and stays silent when the secret is set but `VERCEL` is not.
- Verify the gateway source IP on the deployed dev stage (owner decision 2026-12-11, option (c): no infrastructure or code change in Story 0.57). On the default edge-optimized REST API `event.requestContext.identity.sourceIp` may be a CloudFront edge address, not the visitor, so the `source: 'gateway'` fallback of `createContext` can share a bucket between direct callers. Story 12.10 verifies it on dev and decides how the fallback is built (board row FIND-261211-23c).

## Deferred from: slice review 2 of C8 (story 0.57), 2026-12-11

- `apps/backend/src/lib/rate-limit/fixed-window-budget.ts:27-29`: when the compare-and-swap rounds run out, the function returns `false` with no log, so exhaustion looks like "over budget" and cannot be seen; `takeFixedWindowSlot` has no bounds check, so `SYSTEM_ERROR_ALERT_MAX_EMAILS=NaN` or a negative value skips the loop and silently denies every alert (same as before the move). Log the exhaustion once and validate the limits at the entry, together with the atomic-upsert deferral of review 1.
- `fixed-window-budget.ts:34-36` and `ip-budget.ts`: a row stores only the count and the window start, the window length is the caller's; two callers sharing an `operation` with different limits, or a changed `windowMinutes`, evaluate old rows against the new length. Add a rule to Story 12.10: one operation, one limit constant.
- `apps/backend/src/lib/rate-limit/prune-ip-budget.ts:12-25`: the prune swallows every error to a message-only log and runs only in the five-minute sweep, so a failing prune is silent and rows grow; add a counter or alert when it fails twice in a row. Not verified that the sweep runs on dev.
- `apps/web/src/lib/trusted-proxy-headers.ts:17-20`: only the first comma entry of `x-vercel-forwarded-for` is validated; a bad first entry skips to `x-real-ip`. Harmless on Vercel; note for 12.10.
- Duplicate or case-variant `x-festgrid-*` headers from a direct caller reach the API joined as `"a, b"` and fail safe to the gateway IP with a trust alert; no test pins it.

## Deferred from: code review of story-11-13 (2026-12-13)

- Fact columns (`types`, `prizes`, `promos`, `inclusions`, `is_free`) written without a schedule write (`submitCorrection` event fields, moderator edits, data scripts) leave `events.highlight` stale until a rules-version bump; no ratchet covers them (`resolvers.ts:1972,2045,2080`).
- The write-path ratchets (`schedule-write-paths-refresh`, `derived-fields-writers`, `schedule-display-columns-write`) match by file and allowlist whole files; `onConflictDoUpdate`, `schema.events` and raw SQL are not seen.
- `highlightItems` is recomputed live while stored `highlight` can be stale; events returned by other paths get `[]`.
- `backfill-overnight-end-dates` is allowlisted from the refresh although competition rule 3 reads end dates.
- A stored `OTHER`-kind prize can never headline (to Story 11.4).
- `buildEventInsertValues` no longer forces a main row; `scripts/poc-ingestion-preview.ts` and future callers must call the refresh.
- No length cap on highlight text; no highlight test for `submitCorrection` childrensData suppression; Story 11.13 tests depend on shared-database state (`limit: 1000`).
- `drizzle-where.ts` coarse bound can build an inverted daterange for a past `to` (the existing `fromSql` has the same exposure).

## Deferred from: slice review 1 of C3 (story 11.13), 2026-12-13

- `apps/backend/src/lib/events/recompute-stale-highlights.ts:41-74`: pages restart at the lowest `events.id` on every run, so 20 or more permanently failing stale events exhaust `maxFailures` each tick and later stale events are never reached after a rules-version bump. Keep a cursor across runs or order by the last attempt.
- `apps/backend/src/lib/events/refresh-event-derived-fields.ts:36`: `executor` accepts a plain `db`, where the `FOR UPDATE` lock ends with the statement and the main-row swap is no longer serialized (`idx_schedules_one_main_per_event` can trip). Type it as a transaction or assert one.
- Two comparators order the same rows: `compareRows` (`compute-display-flags.ts`, `<` on id) and `sortStoredSchedules` / `selectDisplaySchedule` (`localeCompare`, event start time first); they agree only for UUIDs. Share one.
- `packages/domain/src/events/selectDisplaySchedule.ts` (`flaggedMode = some(isDisplay !== undefined)`): a payload with `isDisplay: null` enters flagged mode and falls back to real dates, unlike the SQL.
- `build-reextraction-preview.ts` `previewDerivedFields`: rows without a start date are kept in `schedules` but dropped from the flags, so they preview as `isDisplay: false`, a state a stored row cannot have.
- The three infra-wide docs and the written rules still say the old thing until the owner sends the docs change (AD-58 rule 3 and test (2) rewording, AD-58/AD-59 status, `project-context.md` planned-changes line, `backend-database.md` refresh rule, PRD markers, open-call item). Merge order: the `GRANT UPDATE ON schedules` for `dedup_review_apply` (owner) must run before PR 1 merges.

## Deferred from: code review of story-11-13 PR 2 web (2026-12-13)

- `EventListView.tsx:80-83`, `useWeeklyCalendarController.ts:74-76`: a dummy display date (`displayIsDummy`) is combined with the real start and end times and nothing marks it; the list card does not receive `displayIsDummy`. Invisible until Stories 11.4 and 11.14 ship (to 11.14).
- A half-populated display range (start set, end null) pairs a display start with the real end date in the list and the calendar; the domain `selectDisplaySchedule` has the same fallback; no test covers a start-only or end-only range.
- `useWeeklyCalendarController.ts:60`: My Calendar drops a user-added schedule with `isDisplay === false`, as AC 20 says; the owner to confirm once non-event rows exist.
- The event-detail view, ICS and `EventDetailWrapper` do not filter `isDisplay === false` rows (Story 11.25).
- `highlight-items-list-documents.ratchet.test.ts` parses `.graphql` files only; a template-string document would bypass it (pre-existing).

## Deferred from: code review of story-11-4 (2026-12-14)

- Model-written text (prizes, promos, inclusions, tier labels and conditions, `coreEventName`) is stored with no code check for a phone number or email; only the frozen prompt forbids them. A code guard could reuse `carriesPhoneNumber`. Owner deferred it on 2026-12-14. (`packages/domain/src/events/extraction-facts.ts`, `event-tiers.ts`)
- `withTimeout` in `post-extraction-call.ts` only races a timer, so a timed-out Gemini request still runs and spends quota, and the tier call can start while arm X is still in flight; the keywords call it replaces behaved the same.
- Two events of one post with the same name get the same tier options, and `buildPostCallSchemaTier` does not dedupe its enum (`buildPostCallSchemaX` does); rare, and the tier schema is frozen, so a change goes through the gate.

## Deferred from: code review of story-11-4 round 2 (2026-12-14)

- `mergeSchedules` pairs an incoming row with a stored row by start date only (`findScheduleByStartDate`); when two stored rows share a date (event day and an announcement) the incoming stage can land on the wrong one, and `mergeEvents` does not copy a loser's `moderator` stage onto a winner row of the same date. Nothing writes `moderator` yet, so it bites with its first writer. (`set-event-primary-post.ts`, `merge-events.ts`)
- Tier union: the stored tier always wins a label collision, so a tier stored as `lowConfidence` (price only on the poster) never becomes confident when a later caption states the same label and amount. (`event-tiers.ts` `unionEventTiers`)
- Two events with the same name each take every tier option carrying that name, and an option whose event name is not in the list counts as `GENERAL` for every event; same root as the round 1 duplicate-name deferral. (`event-tiers.ts` `decideEventTiers`)

## Deferred from: slice review 1 of C6a (story 12.5 with 12.5b), 2026-12-16

- `packages/ui/src/features/events/event-action-time-state.ts:40` (via `isEventEnded`): a schedule with an end time but no end date and an end time earlier than the start time (overnight) may read ENDED before it starts, which drops the bar and footer. Check against the card badge, which uses the same helper, before changing either.
- `event-action-time-state.ts:47-52`: an unparseable date gives NaN and every comparison is false, so a malformed row never ends and never starts; a schedule list with no `event`-stage row returns UPCOMING silently (temporary D2 behaviour, no marker at the return).
- `event-action-time-state.ts:50`: a start with no time is 00:00, so a date-only event reads LIVE for the whole first day and offers Directions from midnight (pinned by a test; the product source is not named).
- `EventDetailWrapper.tsx:113-117` and `AppShell.tsx` scroll-padding effects: the saved original padding depends on mount order during Next and Previous overlap and on the DOM count; the AppShell effect re-reads `previous` on each run. No evidence of a stuck padding in practice.
- `EventDetailWrapper.tsx:829-843` `handleShare` has no in-flight guard (a second tap while a sheet is open falls back to copying and announces "Link copied"); `share-event.ts` checks `error instanceof Error` for AbortError.
- `EventActionPanel.tsx` fixed heights (`h-[calc(4rem+1px+inset)]`, footer height) with a truncated trust line can clip at 200% text zoom (WCAG 1.4.4, 1.4.10); the owner fixed the 64 px height (RD item 4).
- `resolve-event-actions.ts:63`: a hybrid event (real place plus online keywords) and a multi-venue event always use the event-level place, not the live schedule's venue.
- `AppShell.tsx` slot: the dev `console.error` on a second claim fires on every legitimate Next and Previous overlap; the tab bar can flash for one frame on a cold load before the slot node commits; between `md` and `lg` the claimed slot holds an `lg:hidden` bar and the tab bar is hidden only below `md`.
- Tests: the e2e owner-fix block runs only the Add-to-Calendar fixture, so the G2 Directions-inside-primary layout and the trust-line spacing at 320 px have no browser proof (`responsive-overflow.spec.ts`); `a11y.spec.ts` skips the live-event case when its card is not on the first page; `EventDetailWrapper.test.tsx` has a real 50 ms sleep for a negative assertion; Tailwind class assertions in jsdom lock implementation.
- The 12.5b story text still says the filler is 3.5 rem and the slot has no styles of its own; 12.5 and RV6 changed both (documentation only).

## Deferred from: code review of 12-5-show-the-event-action-bar-on-phones-and-the-side-card-on-desktop (2026-12-16)

- Story 12.5, `EventDetailWrapper.tsx` (scroll-padding effect, lines 108-116): under React StrictMode in development the simulated cleanup runs while the page header is still in the DOM, so it does not restore, and the re-run saves its own `3.5rem` as the "original" padding; the padding stays set after leaving the route in dev. Dev only, untested; production is not affected.

## Deferred from: code review of story-11-23 (2026-12-16)

- `splitUmbrella` (`packages/domain/src/events/tier-merge.ts`) splits only on a spaced ASCII ` - ` and on any `:`: en and em dashes never split, and a time such as `Run 10:30` splits at the colon. It prefers a miss; Story 11.24 should read `no_shared_umbrella` with this in mind.
- An AI job redelivered after a partial enqueue, with `TIER_MERGE_ENABLED` flipped or the model grouping different between attempts, can enqueue a merged event next to already ingested unmerged ones (`process-ai-job.ts`). Matters only once the switch is on.
- `TIER_MERGE_ENABLED` is forwarded only by the prod `cdk deploy` step of `ci.yml` and read as the exact string `true`; a dev deploy or `TRUE` stays off (same pattern as `STAGE_WRITES_ENABLED`).
- No `processAiJob` test pins that the audit and `extracted_event_count` values use the pre-merge count with the switch on; the test post has no stored row, so the audit insert fails its foreign key.

## Deferred from: slice review of C4a (Story 11.23) (2026-12-16)

- `applyTierMerge` builds the merged event with `...base` (the first non-vendor member), so facts the post-extraction call set per member (`coreEventName`, `activityType`, `isFree`) come from one variant while `eventName` becomes the umbrella; with the switch on, the highlight core name could name one tier only. Shadow mode hides it (the merged result is not used). Decide which of these the merged event keeps, drops or recomputes before Story 11.24 switches the merge on. (`packages/domain/src/events/tier-merge.ts` `applyTierMerge`)

## Deferred from: code review of story-12-5 (2026-12-17)

- The event kebab's Correct data and Report items send a signed-in user to `/login` when the auth session is still resolving (`session` undefined in `EventDetailWrapper.openAfterSignIn`); the same check existed in the old handlers. Needs a session-loading state from `useAuthSession` before redirecting. (No backlog row written: decisions file for 12.5 says the owner's local session holds the backlog ID scheme.)
- After the Report or Correct data dialog (opened from the event kebab) closes, focus drops to the page body: both are controlled Radix dialogs with no `Dialog.Trigger`, whose default close focus goes to the trigger ref. The old menu had the same gap. Fix in the two dialogs (`onCloseAutoFocus` returning focus to the kebab, `[data-event-actions-menu]`). Found while writing the keyboard case of review patch 7.

## Deferred from: code review of 12-1b-backfill-registration-options-for-existing-active-events (2026-12-17)

- source_spec: `_bmad-output/implementation-artifacts/12-1b-backfill-registration-options-for-existing-active-events.md`
  summary: The dry run prints no "events scanned" count (Dev Notes item 6), so the owner cannot tell scanned events from planned ones. `plan()` has no way to report a count.
  evidence: Acceptance Auditor. Not an acceptance criterion.
- source_spec: `_bmad-output/implementation-artifacts/12-1b-backfill-registration-options-for-existing-active-events.md`
  summary: `jsonbGuard` compares a double-encoded string byte for byte with `JSON.stringify` of the value read, so a `links` text written by anything but the application would never match its own guard and every insert for that event reads as parent-changed.
  evidence: Edge Case Hunter and Blind Hunter; the guard is Story 0.55's, shared with updates. The dry run shows the skip count.
- source_spec: `_bmad-output/implementation-artifacts/12-1b-backfill-registration-options-for-existing-active-events.md`
  summary: Dry run and apply issue one to two sequential queries per planned row over a slow link, in one transaction, with no progress output or documented size limit.
  evidence: Blind Hunter. Measure on the first owner run.
- source_spec: `_bmad-output/implementation-artifacts/12-1b-backfill-registration-options-for-existing-active-events.md`
  summary: Rollback file version 2 is written for update-only runs too, so an older checkout refuses a restore of such a file.
  evidence: Blind Hunter. Low.
- source_spec: `_bmad-output/implementation-artifacts/12-1b-backfill-registration-options-for-existing-active-events.md`
  summary: `insertValue` writes every jsonb value double encoded, and `prepareInsert` trusts `hasDefault` (also true for `$defaultFn`); a future insert script can hit either.
  evidence: Blind Hunter. Nothing in `registration_options` hits either today.

## Deferred from: code review of story-11-10 (2026-12-16)

- Redelivery or moderator Apply of an already linked race-pack pickup finds no `events` row for its (post, ordinal), and `buildSameSourcePostGuard` excludes the main event it linked, so a third event can be inserted; every `high` enrich has the same shape today.
- The race-pack and ordinary candidate queries join `schedules`, so `CANDIDATE_LIMIT` caps event-schedule rows, not events; the wider race-pack window makes multi-schedule main events crowd the limit.
- `activityType` helpers (`isRacePackEvent`, `isRacePackMainCandidate`) compare exact-case; a stored empty or differently cased value is never a pickup target.

## Deferred from: slice review of C4 (Story 11.10) (2026-12-17)

- The re-extract Apply path (`applyPostReextraction`) calls `enrichAndPromoteEvent` without `racePackLink`, and logs no `racePack` field, so re-applying a pickup post that reuses its stored event gets the ordinary write and no race-pack log. (`apps/backend/src/lib/extraction/apply-post-reextraction.ts`)
- Schedules a race-pack link inserts as non-main rows bypass correction protection: a pickup schedule a moderator removed comes back with the next pickup post. (`apps/backend/src/lib/events/set-event-primary-post.ts` `mergeSchedules`)
- A main post that arrives after its pickup is matched on the ordinary path (2-day window, standard overwrite write); a `high` there writes main-event fields onto a row typed as a pickup. Accepted at gate item 5; Story 11.11's race-pack step is the planned home. No test covers the reversed order. (`apps/backend/src/lib/events/match-event-to-existing.ts`)
- The window-isolation ratchet is a source-string grep: it does not prove the drain or the AI reviewer never pass a pickup through `findMatchingEvent`, and a comment naming `activityType` in an evidence file fails it. (`race-pack-window-isolation.ratchet.test.ts`)

## Deferred from: code review of story-11-15 (2026-12-18)

- Layer 2 answer files carry no model, prompt-version or rules-version stamp, so old answers pass after the extraction prompt or `HIGHLIGHT_RULES_VERSION` changes. (`apps/backend/src/lib/layer2/layer2-answer.ts`)
- The `layer2-local-only` ratchet does not scan `apps/backend/scripts/` or the CDK entry points, does not assert `child_process` is imported only from `lib/layer2/`, and misses dynamic imports. (`layer2-local-only.ratchet.test.ts`)
- The source-versus-local database check compares hostname text (`localhost` vs `127.0.0.1`), and the read-only session setting is not verified with `SHOW transaction_read_only` on a pooler URL. (`apps/backend/scripts/layer2-reread.ts`)

## Deferred from: code review of story-11-15, round 2 (2026-12-18)

- Layer 2 answer files are not tied to the event state they were read against: `readAt` is stored and never compared, so an old answer fills empty facts if the name and date still pair. (`apps/backend/src/lib/layer2/layer2-answer.ts`)
- `layer2-reread.ts --again --limit n` rereads the same first n posts each time (no cursor). (`apps/backend/scripts/layer2-reread.ts`)
- `answersDirAllowed` / `insideRepository` allow any in-repository path with a `private` component and do not resolve a junction or symlink with `realpath`. (`apps/backend/scripts/layer2-reread.ts`)
- A multi-event post whose naming or tier call comes back `partial` is saved and skipped on resume, with no per-event marker. (`apps/backend/src/lib/layer2/read-post.ts`)

## Deferred from: code review of story-11-15, round 3 (2026-12-18)

- The CLI reader's timeout path calls `child.kill()` only: on Windows a child tree or a `.cmd` shim can keep running and billing after the kill, and stdout is collected with no size cap. (`apps/backend/src/lib/layer2/local-model-reader.ts`)
- The Windows command-line length estimate counts an astral character (emoji) as 1 where Windows counts 2; the 767-character margin absorbs it unless the system text holds hundreds of them. (`apps/backend/src/lib/layer2/local-model-reader.ts`)
- A pick file saved as UTF-16 by Windows PowerShell makes every id miss the shortlist, so the run is refused with a confusing message. (`apps/backend/scripts/layer2-reread.ts`)

## Deferred from: slice review of C5b (Stories 12.1c and 12.3a, 2026-12-20)

- The hand-off of the caution mark to Stories 12.5a and 12.6 is recorded only in the 12.3a story file and `EXPERIENCE.md`; the `epics.md` text of 12.5a and 12.6 never says they must show `DestinationCaution`, so a story written from `epics.md` alone can miss AC 2 of 12.3a ("wherever the destination host is shown"). (`_bmad-output/planning-artifacts/epics.md`, Stories 12.5a and 12.6)
- `useDestinationCaution` has no caller and no test, and casts `t as Translate`, so next-intl's key check does not cover `destinationCautionText`; the `DestinationCautionProps` interface is declared twice (web helper and `packages/ui` component). Settle both when 12.5a first uses the helper. (`apps/web/src/features/events/destination-caution.ts`, `packages/ui/src/features/events/DestinationCaution.tsx`)

## Deferred from: code review of story-12.10 part A (2026-12-20)

- `/go/` always sends the default locale `ID`: an English visitor previews English and sends Indonesian until Story 12.10 part B passes `locale` (part A may not change the web document).
- The web client maps `RATE_LIMITED` to the 503 shape failure, so a rate-limited visitor sees the outage page; pinned on purpose by `route.test.ts`, part B.
- A `null` or gateway client IP shares one bucket; waits for the owner's local check of `event.requestContext.identity.sourceIp` (open question in the story file).
- `registration-contact.ratchet.test.ts`: the `phoneE164` allow-list has four files (AC 10 names three) and matches one literal select form; the log scans stop at the first `;` or `)` and match only `error.message` and `String(error)`.
- Circular import `gateway-address.ts` and `resolve-client-ip.ts`; may trip when the second gateway strategy is added.
- `REGISTRATION_CONTACT_BUDGET_*` env reads carry `eslint-disable turbo/no-undeclared-env-vars`; check `turbo.json` declares them (not verified).
- `phone-number-link.ts` decodes once (`%252Fsend` may escape) and does not match short-link hubs (`wa.link`, `bit.ly`); needs confirmation.

## Deferred from: code review of 12-10 part A2 (2026-12-21)

- Retry bound of `takeFixedWindowSlots` is `max(maxRequests) + 2` rounds (202 by default, 10 002 at the cap), each round one read and up to four sequential writes on a 28 s Lambda, no round or time cap; the bound is what AC A2.3(c) prescribes. A smaller cap with jitter is a spec change for the owner if contention is ever seen.
- `takeIpBudgetTiers` (like `takeIpBudget`) denies a non-null address the hash rejects with a null wait, while the file header says a malformed gateway value shares the `unknown` bucket. Pre-existing wording and behaviour.
- The prune test in `fixed-window-tiers.test.ts` calls `pruneIpRateLimitRows()`, which deletes every `ip-limit:` row older than 2 days, not only the test's rows. Harmless on CI.

## Deferred from: code review of story-11-2-build-the-replay-release-gate (2026-12-22)

- Freshness (`gate-fresh.ts` `gatePostKey`) keys on post id plus normalised caption, so one real post under another folder name counts as fresh again.
- A crash between a paced response and `upsert` loses that request from `recording.requests` (`extraction-replay-gate-run.ts`).
- Second-call hard errors may be stored as `failed` parts with no log line; `runPostExtractionCall` behaviour not verified.
- The memory sampler cannot see peaks inside synchronous work and RSS is monotone per process; item (4) is recordable only here, Story 12.2 owns the measurement.

## Deferred from: code review of story-12.8a (2026-12-22)

- Posts with no `event_posts` row (non-event posts, hard-deleted events, legacy `events.post_id` with no link) are never blanked by the 12.8a sweep; AC 1 leaves them untouched, so a rule for unlinked posts is an owner decision.
- A schedule with no usable end date (open-ended or recurring) is judged by `COALESCE(end, start)` in `buildEventWithinRetentionCondition` (Story 12.3 rule); confirm recurring schedules always carry an end date before relying on it for an irreversible blank.
- Steady-state cost of the caption sweep is a linear walk of captioned posts every 5 minutes (about 6 microseconds per post, no time budget); an index or prefilter is the owner's call. A stuck `extraction_cursor` or `is_extracted = false` keeps a caption with no report.

## Deferred from: slice code review of C6d (Story 12.8a) (2026-12-22)

- Two exported builders carry one rule: `buildEventWithinCaptionRetentionCondition` reads an event with no schedule as past (fail closed), and the safe reading needs `buildEventHasScheduleCondition` added by each caller (`packages/graphql-select/retention-sql.ts`). A next caller that uses only the first builder would blank the caption of a schedule-less event. Consider one exported "caption may be blanked" builder.
- A schedule committed, or an `event_posts` row written by `mergeEvents`, enrich or re-extract Apply, after the statement snapshot is not seen by the blank (`blank-expired-post-captions.ts:50-66`). Same millisecond window the per-story review accepted for links; the blank cannot be undone and a rescrape is no recovery for a removed post. Owner to confirm the window stays accepted.
- The posts a stuck `extraction_cursor`, `is_extracted = false` or an unlinked post keeps are not counted or reported anywhere, so a retention rule that never fires is silent (extends the per-story deferral).
- Rule text is stale: `project-rules/backend-database.md` still calls `buildEventWithinRetentionCondition` "the one definition the Story 12.8 sweep reuses" and does not mention the caption sweep or `posts.content = NULL` by retention (owner prunes `project-context.md`; a rule line only if the owner asks).

## Deferred from: code review of story-11.14 (2026-12-23)

- New parity ledger rows of the dummy-date entry pin widths measured in a sandbox with a fallback font (79.77 px, 140.41 px, 89.77 px); only CI can say whether they hold (`event-card-grid-prototype-parity.ts`).
- The label's venue zone is used only for a RESOLVED schedule zone, else the viewer's; the archive list document requests no zone fields; a page left open across the venue midnight keeps the label until a re-render; SSR in a server zone can mismatch hydration near the boundary (`EventCard.tsx`).
- `visual-audit` client entries import `apps/web` source and locale JSON by relative path; `localDay` relies on the `en-CA` ISO format (`dummy-date-label.ts`).

## Deferred from: slice review of C4 (Story 11.14) (2026-12-23)

- `packages/ui/src/features/events/EventListView.tsx:88` and `EventCard.tsx:218`: the row choice and the label/pill read the clock twice (`new Date()` in the list, another in the card), and the zone of the choice (`resolveScheduleTimezone` else `useScopedTimezone()`) can differ from the card's (`timezone` prop first). Near the venue midnight, or with a caller passing `timezone`, the list picks one row and the card judges another. No current caller passes `timezone`. Fix idea: the list passes one `now` and the zone to the card.
- `packages/ui/src/features/events/EventScheduleTimeline.tsx:53-75` against `packages/domain/src/events/dummy-date-label.ts` and `apps/web/src/features/events/dummy-date-card-label.ts:6`: the day rule is written twice and the stage list three times; the comment says card and detail page "never disagree", but they differ for an inverted window and for an unknown stage, and one test pins one fixture. Fix idea: the timeline calls `getDummyDateLabelParts`; one stage list in `packages/domain`.
- `apps/web` six list pages: nothing checks that each passes `dummyDateLabel: buildDummyDateCardLabel(...)`; a page that loses it shows the real date. Fix idea: a source-scan ratchet.
- `packages/domain/src/events/select-card-display-schedule.ts` parameter `select`: a test seam in a production signature; `EventListView` passes the default explicitly.
- `EventListView.display-fields.test.tsx` fixture ("passes the stage, the printed day and the last day"): `displayStartDate`/`displayEndDate` do not follow the stored column rule of migration 0106.

## Deferred from: slice review 2 of C4 (Story 11.14) (2026-12-23)

- `packages/domain/src/events/select-card-display-schedule.ts` skip loop: when the chosen flagged row is over in its venue zone and every other row has ended, the card flips to an ended main row although the backend sort placed the flagged row first; and the rescue branch sorts a venue-active flagged row ahead of a running real event, so a live event can show "Reg. by ..." with an "Upcoming" pill. Both follow the owner's pill answer and the venue-day rule; whether to show the ended row or keep the flagged row is a product question. (Edge Case Hunter 4, 5; Blind Hunter 8.)
- `packages/domain/src/events/dummy-date-label.ts:30-33`: a row with `displayStartDate` and no `displayEndDate` takes `eventEndDate` as its last day, so a single-day announcement row can keep its label to the end of the real event. It is the fallback the AC and the detail timeline both use; changing it is a change of both. (Edge Case Hunter 7.)
- `packages/domain/src/events/select-card-display-schedule.ts` and `EventCard.tsx`: `getDummyDateLabelParts`, `localDay` and `Intl.DateTimeFormat('en-CA')` are rebuilt per row per render with no cache (Blind Hunter 7); the card's `labels` object changes identity per render at six call sites (Blind Hunter 14).
- `packages/visual-audit/manifests-proof.spec.ts` ("only the distance is cut" check is conditional on `metaClipped`; no negative canary for the new entry) and `event-card-grid-dummy-date-label.ts` has `rules: []`, so only the spec proves anything and CI has not yet run it (Blind Hunter 10, Acceptance Auditor 4). The sandbox-pinned widths stay in FIND-261223-53x.
- Stale planned-text outside the diff: `EXPERIENCE.md:455-472` ("PLANNED, draft [ASSUMPTION]"), PRD FR136 (EN "Register by 6 Nov", shipped "Reg. by Nov 6"), `epics.md` lines "planned, not yet built" (about 1504, 2210), `docs/infrastructure/3-database.md` lines 60 and 67. The PRD and the UX source are the owner's documents; the next `bmad-ux` / PRD run syncs them. (Acceptance Auditor)

## Deferred from: code review of story-11.33 (2026-12-24)

- AI-review evidence (`dedup-review-export.ts`) has no date precision; adding it changes `evidenceHash`. Owner: belongs to Story 11.35.
- Call sites that omit `datePrecision` or compare start dates alone (`tier-merge.ts` `mainRowOf`, re-extract preview, `apply-post-reextraction.ts` pairing, `shouldNewPostBecomePrimary` completeness, `withoutSupersededMonthRows` month-only comparison): harmless while every row is `day`; Story 11.34 closes them when it writes the first month rows.
- A negated date filter includes month rows (the exclusion is inside the positive `overlaps` only): Story 11.34, owner decides.
- Paths that give a month-only organizer event its first day row but never notify (`submitCorrection`, moderator date edit, re-extract apply): accepted gap.
- The month-write ratchet is a regex scan with known blind spots; the extraction story owns the one allowed writer.

## Deferred from: code review of story-11.33, round 2 (2026-12-24)

- Latent edge cases for Story 11.34 (no `month` row exists until it writes one): `normalizeMonthSchedule` / `isWholeMonthRange` accept malformed dates; `compareRows` ranks a month row by its first day (can become the main row over a precise day row); a blocked vendor-registration day row supersedes a public month row in rule 0; `readIsMonthOnly` blocks a new event with a month row and an undisplayed day row that notified before; `compose-highlight.ts` programme places a titled month row at the 1st; the calendar toggle also refuses removing an existing addition of a month row; the drain, the stub scan and `merge-events-by-slug` never notify an organizer teaser that gains its first day row; a merge undone after a notification keeps the copied month row (undo clause is Story 11.35).

## Deferred from: code review of story-11.33, round 3 (2026-12-24)

- Registration-stage month row passes the whole-month containment on its last day alone (`display_start_date` of a `registration` row is its end date): Differences item 3 of the story, Story 11.34 (read `event_start_date`/`event_end_date` for a month row).
- Notification is transition-only: a month teaser whose first day row comes from a non-organizer post, `submitCorrection`, the re-extract apply, the drain, the stub scan or the AI-review apply is never announced later; the moderator-accept send after commit swallows errors. Assumption 1 and the owner's AI-review decision; Stories 11.34 / 11.35.
- Month rows in scoring and primary selection, latent until 11.34 writes them: two month rows of one month score 0 days (a full date-proximity weight; AC 8 text, a 11.35 scoring question); `hasCompleteDateAndLocation` counts a month row as a complete date; a month-only post inserts month rows beside a stored same-month day row on every enrich; `normalizeMonthSchedule` accepts `2027-13-05`.

## Deferred from: code review of story 12-6 Part A (2026-12-24)

- `EventDetailWrapper.tsx:329`: the low-confidence post link is the event's `originalPostUrl`, not the option's own source (no per-option source in the descriptor). Pre-existing from Story 12.5a.
- `registration-window-state.ts` and `formatStatusDate`: an unparseable date counts as running or can throw a `RangeError`; the API serves ISO dates only today.
- `EventDetailWrapper.tsx:985`: the sheet's `loading` skeleton cannot show in the app (`sheetOpen` needs `!registrationPending`); decide in Part B.
- `EventDetailWrapper.tsx:931`: the window status is `UNKNOWN` until timezone and `nowMs` settle, and a vendor-audience event can show every row closed (the web cannot read `registrationAudience`).
- Parity entries use missing-element canary selectors (`[data-no-status-on-the-bar]`, `[data-from-price]`) and inconsistent `secondary` anchors; revisit in Part B.
- `packages/ui/package.json` export `./features/events/RegistrationSheet` exists for the visual-audit harness only.

## Deferred from: slice review of C6, story 12-6 Part A (2026-12-24)

- `packages/ui/src/core/responsive-sheet.tsx:49-54`: the overlay stops touch events only; mouse or pen pointermove and pointerup still bubble through the React tree to the wrapper (AC 3 names pointer and touch). Deliberate trade-off so an overlay click closes the sheet; no test pins it.
- `apps/web/e2e/registration-sheet-mock.ts` and `responsive-popups.spec.ts:247-257`: no closed-event case (the dimmed row and "Open link anyway" are never axe-checked in a browser), no source post (the low-confidence post link is never painted), and the sheet inside the popup is not measured at 320 x 568. CI is the proof (owner rule); the browser suites have not run on the final code after the review patches.
- `packages/ui/src/core/responsive-sheet.tsx` (`headerTone` card branch, `subtitle`): props no Part A caller uses (Part C and Part B scaffolding); only the library test covers them.
- `apps/web/src/features/events/EventDetailWrapper.tsx:690-698`: the focus-return fallback adds `tabindex=-1` and a blur listener to the h1; if `focus()` is refused the attribute stays.
- `apps/web/src/features/events/EventDetailWrapper.test.tsx`: the whole file is re-indented into a `describe` (about 2,600 lines of diff), which hides the real changes from review; avoid wrapping existing tests in a new block.
- `apps/web/src/features/events/registration-primary.test.ts:48-60`: destructured names `[a, b]` are the reverse of the order asserted.
- `registration-window-state.ts`: one ended registration row plus one not yet started gives UNKNOWN (no chip, no hint); a registration row with no start date counts as qualifying.

## Deferred from: code review of story-11.30 (2026-12-24)

- Clue gate list has no venue-conflict gate (organizer match at a different venue queues a `mid`); promotion and the AI floor both refuse venue conflicts. Spec question for the Story 11.31 sample.
- Evaluation mode (`core-name-shadow-evaluation.ts` `listPairs`) self-joins `events` with `similarity()` as a function (no trigram index) and its cap keeps the oldest pairs; fix before the first production run.
- `evaluateStoredPair` reads `DEDUP_CORE_NAME_CLUE` from the script's own environment; once Story 11.31 switches the Lambdas on, a clue-queued pair exports as `tier: low` and the floor answers `low-tier` before `core-name-only`.
- Core input trimmed three ways (SQL `btrim`, the `%` leg's `= ''`, JS `.trim()`): a whitespace-only core can differ between admission and scoring.
- `dedup-tier-single-derivation.ratchet.test.ts` is shallow (regex comment strip, `process.cwd()`, only `apps/backend/src`, misses a destructured env read).
- Spine AD-30 amended paragraph still names `buildRacePackNameCondition` (now `buildCoreNameCondition`).

## Deferred from: slice review 1 of C10 (Story 11.30) (2026-12-24)

- `match-event-to-existing.ts` `runCoreNameShadow`: with the switch off every ingest opens a nested transaction and evaluates every core-only candidate (about 4 round trips each, up to 20); bound or batch before the shadow runs at volume.
- `core-name-match.ts` `coreTokenCount`: a core in a script without spaces, or one normalising to one token, is always `short-core`; measure in the Story 11.31 sample.
- `coreNameSimilarity` (a float) sits in `evidenceHash`: a core-name backfill between export and apply makes a pair `stale-evidence`; `coreLift` alone would serve the floor.
- `core-name-shadow-evaluation.ts`: `NAME_SIMILARITY_FLOOR`, the core expression, the organizer and stub logic and `TIER_RANK` are written a second time; one derivation, one constant.
- `core-name-shadow-evaluation.test.ts`: `listPairs` cap (`LIMIT 5001`, oldest first) makes the test environment-dependent; add a `statement_timeout` before the first owner run.
- The shadow error goes to `console.error` with the error class name only, not to the decision line; a SQLSTATE code would tell failures apart; document the line.
- `dedup_report.py` `validate_signals`: `coreNameSimilarity` has no 0..1 or finiteness check.
- `env.ts` `BackendEnv.dedupCoreNameClue` is never read in production (dead surface).
- `7-event-dedup.md` Logs Insights query for `coreLift` and `coreGate` is not verified to run.
- AC 9 is proven only by CI (infrastructure test did not run in the sandbox, `dev` stage only; `ci.yml` passes the variable on the prod deploy only).

## Deferred from: code review of story 12-6 Part C (2026-12-24)

- `RegistrationContactSection.tsx:77`: focus falls to `<body>` when the list empties without an UNAVAILABLE answer (a refetch returns `[]`); the section returns `null`. The page version had the same gap.
- `RegistrationContactPreviewDialog.tsx` `MessageText`: the placeholder rule `\[[^\]\n]+\]` also marks bracketed text such as "[1]"; no negative test (nested, empty, newline). The API message has no placeholder today.
- `RegistrationContactSection.tsx:122`: row names are positional and the main row is found by the untranslated label `'Register'`; a row removed mid-session renumbers the others and a renamed API label would drop "Utama" silently.
- `wcag-screen-reader.test.tsx`: the trust line is asserted in the DOM, not in the spoken log (the virtual reader stops at two identical status phrases).

## Deferred from: slice review 1 of C6 (Story 12.6 Part C) (2026-12-24)

- `RegistrationContactTile.tsx` `press` / `inFlight`: the in-flight guard lives in the tile, and the sheet unmounts tiles on close, so close, reopen and a second "Show number" press can send a second reveal for the same option while the first runs (two counted against the rate limit; a RATE_LIMITED or ERROR notice of the first is lost).
- `RegistrationContactTile.tsx`: a late UNAVAILABLE answer from an unmounted tile still calls `onUnavailable` with a stale index and count; after Next or Previous it can set the "no longer available" state for the new event.
- `RegistrationContactPreviewDialog.tsx`: Cancel and Open WhatsApp moved from a fixed footer into the scrolling body; on a short viewport with a long message the action can scroll out of view.
- `registration-contact-sheet-ledgers.ts`: the desktop frame is the prototype's phone sheet, so about 40 accepted deviations pin offsets (`box.y` +20, widths +32); a real dialog layout regression can hide behind them. The sheet `box-shadow` entry (ink hard shadow against `none`) is filed under the "format difference" reason. No dark desktop variants. Pinned fractional values depend on font metrics.
- `registration-contact-sheet-prototype-parity.ts` LABELS are hard-coded copies of `id.json` that differ from it (truncated description, "membuka tab baru"); the audit measures text production never renders.
- Both contact parity manifests use positional selectors (`nth-child`, `nth-of-type`): a wrapper added in the tile fails every anchor like a selector typo.
- `apps/web/e2e/responsive-popups.spec.ts`: the contact-sheet scenario runs on the event page only, not in the popup route (AC 11 asks for both). `responsive-overflow.spec.ts` measures the revealed state inside the modal sheet only, not the section on the page.
- `registration-sheet-parity-reasons.ts` cites internal decision-file paths (`decisions/s-C6*.md`) in committed reasons (process leakage, no personal data).
- `RegistrationContactPreviewDialog.tsx` `MessageText` placeholder rule and `RegistrationContactSection.tsx` `'Register'` label match: already deferred by the Part C code review (see the section above); the slice review found no new facts.

## Deferred from: quick-dev login-gates popup (2026-12-24)

- source_spec: `_bmad-output/implementation-artifacts/spec-login-gates-popup.md`
  summary: In the event popup (`@modal`) the three-dot menu cannot be clicked or reached by keyboard, so Report and Correct data only work on the full event page.
  evidence: Headless Chromium on a local production build, phone and desktop, signed in and signed out, before and after the change: the open menu computes `pointer-events: none` and a click lands on the dialog under it. Cause not verified; two versions of `@radix-ui/react-dismissable-layer` are installed (1.1.17 and 1.1.19).
  **Resolved 2026-12-24 (BUG-261224-bo3):** cause verified; `react-dialog` 1.1.21 pinned older copies of the overlay internals. It is 1.1.23 now (`spec-bug-261224-bo3-overlay-single-copy.md`).

## Deferred from: quick-dev overlay single copy (2026-12-24)

- source_spec: `_bmad-output/implementation-artifacts/spec-bug-261224-bo3-overlay-single-copy.md`
  summary: After the Report or Correct data dialog closes, focus drops to the page body instead of the "More actions" button, now also in the event popup.
  evidence: A reviewer reproduced it in headless Chromium with the real `EventActionsMenu` and web `DialogContent`; both dialogs are controlled with no `Dialog.Trigger`. Also noted under the story-12-5 code review, without a board row.
- source_spec: `_bmad-output/implementation-artifacts/spec-bug-261224-bo3-overlay-single-copy.md`
  summary: After a report sent from the event popup, the "hidden" card's only button goes to the home page, so a popup opened over a filtered list or an account page loses that place.
  evidence: `EventDetailWrapper.tsx` calls `router.push("/")` on that card, which the popup can reach now that its menu works. Read from the code, not run.

## Deferred from: code review of story-11.33 part B, rounds 2 and 3 (2026-12-24)

- A malformed `month` row (not one whole month) or a month row with no `monthDateSentence` label is read differently by different readers: the card, the timeline badge and the compact card use `getMonthDateParts` (null gives the normal day line, so a "Now" badge), while the action panel, the remind button and the calendar dialog test `datePrecision !== 'month'` alone. No malformed row can be written; Story 11.34 decides whether such a row reads as `day` everywhere or `month` everywhere.
- `selectAndSortRelatedEvents` sorts a `month` row by its placeholder first day (before a real day row later in the month), and `EventDetailView` builds the related box from the event's main row, not the displayed row. The same undecided question as the mixed-list difference of the part B follow-up; Story 11.34, owner decides.
- The two calendar documents select `datePrecision`, but `WeeklyCalendarView.tsx` and `useWeeklyCalendarController.ts` do not read it: a `month` row that reached a view would be drawn as a day on the 1st. Not reachable today (the weekly fetch excludes `month` rows and one cannot be added to "my calendar"). Story 11.34 either records the server guarantee or gives the views the month rule. (round 3)
- A `month` row of stage `event` shows two pills ("Upcoming" and "Main event") on an event that also has a registration row, where a `day` row shows "Main event" alone (`EventScheduleTimeline.tsx`). A visual and owner call for Story 11.34. (round 3)
- Readers test a month row differently: the registration window and the action state look at `datePrecision` alone, the timeline and cards need `getMonthDateParts` to accept the row; the two modules also read `eventStartDate`/`eventEndDate` where the label rule reads the display dates first. Story 11.34 picks one shared predicate. (round 3)

## Deferred from: code review of story-11.28 (2026-12-24)

- The AI trigger button of the filter drawer keeps the old 40 px box (`w-10 h-10`), under the 44 px standard; inherited from the old button (`FilterHub.tsx`).
- The hold-separation ratchet in `held-input-enum-values.ratchet.test.ts` scans only three AI-side roots, so a reader of either hold elsewhere is not seen.
- The caveat text for a dropped value ("not supported") is misleading for a value the web offers while the AI prompt hold stays; fold into the re-enable story `IDEA-261224-oac`.

## Deferred from: slice review 1 of C6 (Story 12.6 Part B API) (2026-12-24)

- `resolvers.ts` `EVENT_FIELD_DEPENDENCIES.fromPrice` / `events-graphql-event-tiers` ratchet: the only guard against `fromPrice` on `Query.events` (1000 rows, one correlated `schedules` subquery each) is a scan of `apps/web/src/**/*.graphql`; inline `gql` strings and `packages/ui` are not scanned and the server accepts the field on any list. Consider a server-side guard or a wider scan. Also not checked: an index on `schedules (event_id)`.
- `resolvers.ts` `fromPriceTimezone` subquery: only `RESOLVED` zones count, so an event whose schedules are all unresolved uses Asia/Jakarta (WITA/WIT events can be off by 1 to 2 hours at the day boundary); `is_display DESC` sorts before `stage = 'event'`, so a display-only row in another zone beats the event row.
- `resolvers.ts` `toServedEventTiers`: an out-of-range, fractional or negative price becomes "no price" with no log; a `console.warn` with the event id only would surface bad stored data.
- `resolvers.ts` `Event.eventTiers` + `Event.fromPrice`: when both are requested the jsonb is parsed twice per row and `new Date()` is read per row (rows of one page can straddle midnight).
- `computeFromPrice` (merge rule, PUBLIC only) and `computeDisplayFromPrice` (shown rule) share a concept name with different results; PRD 4.23 and `epics.md` Stories 11.4 and 11.8 still describe only the PUBLIC rule (the gate named the spine only: owner to say whether to add a pointer).
- `EventTier.label` and `conditions` are free caption text served by an uncached public field with no phone-number check and no retention window; not verified that extraction can put a number there.
- `slice-ledgers/C6.md` entry for batch s-C6-partb-api omits `packages/graphql-select` from "Shared surfaces touched" and ends before commit `56b141b1` (the pipeline writes the ledger; fix in the pipeline).

## Deferred from: code review of story-15.1 (2026-12-24)

- `DiscoveryConfig` is not validated: an empty `slots*` array throws on `CHAINS[undefined]`, and `maxListSize` of 0 or `lowering.marks` below 2 misbehave silently. Only a caller-supplied config can do it.
- `boundary.test.ts` is a regex over source text: it misses `require()`, dynamic `import()`, `performance.now` and subfolders, and accepts `../events/buildEventsQueryCondition.js` without checking it is itself pure.
- The golden test pins the `buildBucket` signal path only; the anonymous and no-signal paths, `accumulateBucket`, `mergeBuckets` and `orderByProximity` can change order without bumping `DISCOVERY_ALGO_VERSION`.
- `ListFiller.pickAllowed` rescans from the cursor start for each slot: worst case (thousands of candidates from one account) is O(slots x candidates); no worst-case fixture.
- `selectDemotedIds`: a READ signal of a Not-interested event is dropped from interest but still exempts that event from demotion.
- `seededHash` hashes UTF-16 code units, not UTF-8 bytes, and `|` is ambiguous between seed and id; harmless for uuids, relevant only if the order is ported to SQL.

## Deferred from: slice review C13 (2026-12-24)

- `buildBucket` throws a RangeError for `now = new Date(NaN)` (`resolveTodayISO` formats it), while `isStale` returns stale for the same input; an invalid or empty `timeZone` silently falls back to the UTC day.
- `config.ts` comment says the golden test fails until `DISCOVERY_ALGO_VERSION` is bumped; it does not (the golden file holds its own hand-typed version). Only the failure message asks for the bump. Reword the comment or store a hash with the version.
- Golden fixture has venues at exactly 10 and 30 km (`venueAt`, 111.195 km per degree); the golden order depends on last-ulp `Math.acos` behaviour.
- `accountId: ''` counts as an account for the 2-in-10 and 20-per-list caps; only `null` is exempt. Religion or holiday cap treats a card with any neutral category as neutral (stricter than the signals side); undocumented.
- Fallback chains (`CHAINS` in `build-bucket.ts`) and tier ordinals are code, not config; `orderByProximity` uses `Infinity - Infinity` (NaN) as an accidental tie fall-through for two null dates.
- Example 5 ("A still leads" after lowering) is pinned at signals level only, not through `buildBucket` on the example-1 candidates.

## Deferred from: slice review 1 of C6 (Story 12.6 Part B web) (2026-12-24)

- `apps/web/src/features/events/EventDetailWrapper.tsx` (`tiersToday` hold): the "Harga" section is absent from the server HTML and appears after hydration (it waits for the clock and the zone), so a cold open of an event with tiers shifts the content below it; the skeleton does not draw it (accepted in the gate as data dependent); the section's "ended" zone (viewer's zone when no schedule is RESOLVED) can differ from the API's Asia/Jakarta for a few hours a day (recorded root decision).
- `EventTiersSection.tsx` toggle "Lihat semua harga (N)": N counts every row, ended ones included, so 2 active and 3 ended tiers read "(5)"; product call, not recorded.
- `EventTiersSection.tsx`: after "Ringkas" the toggle moves up and focus is not scrolled into view (a long page can leave it under the sticky header); the Free chip sorts first among priced tiers (an addition to the gate, tested, in `frontend-ui.md`).
- `event-tiers-section.ts` `todayIsoInZone` relies on the `en-CA` locale giving `YYYY-MM-DD` with no guard; `startDate` is requested but unread (a tier that has not started shows as an ordinary active row).
- "Mulai dari" line is drawn by `EventActionPanel.tsx` (standalone branch) and `RegistrationStatusBlock.tsx` with the same class string; a shared line component would remove the `!(!pending && REGISTER && registration)` coupling. The standalone branch (non-REGISTER primary, pending or failed read) has no test.
- Tests cover the page route only for the wrapper cases (the popup path is covered by e2e written but not run); the sheet header line is tested from the side card only (not the bar); `seed.ts` has no assertion of its five tiers, which three e2e specs rely on; `mapper.test.ts` label parity uses substring checks on `mapper.ts` and a fixed count of 8.
- Process: browser proof (e2e, a11y, parity) and the owner's screenshots (AC 13) were not run in the sandbox; `done` should wait for a green CI.

## Deferred from: code review of story-11.34 (2026-12-25)

- Two `month` rows of one event in the same month (for example two stages) become identical whole-month rows; `mergeSchedules` matches only one (`apply-month-precision.ts`). Rare model answer.
- A re-extract of an event stored earlier with an invented day does not pair on date with the new first-of-month row (date score 0) and may become an orphan plus a new stub (`pair-post-events.ts`). Same class as duplicate paths D and E.
- Local-only readers (`layer2/read-post.ts`, `poc-ingestion-preview.ts`, `gate-highlight.ts`) call the transform without `applyMonthPrecision`; none writes schedules to a database. Add the call if one ever does.
- Deploy skew: an AI processor deployed before the ingestor sends a `month` row that an old ingestor stores as a plain first-to-last-day range. Name the deploy order in the pull request.
- Stepped path: a month item is one event only when every step returns it as `month`; a `day` row with an invented day in one step gives a second key. Known limit.

## Deferred from: code review of story-11.34, round 3 (2026-12-25)

- The month scorer pairs through the shared `matchEvents`, whose pass 3 pairs by earliest start date alone, so an unrelated month-only event on the same day can lend its precision to an exact-day item; an item split into two model events matches only one (`month-recording-score.ts`, `match-events.ts`). AC 9 forbids a second matcher and an edit of the gate modules.
- `applyMonthPrecision` reads `applicableDaysOfWeek` with `days.length > 0`, so a non-array with a length (a hand-made recording) takes the weekdays branch; `Array.isArray` closes it. Unreachable in production (AJV).
- The scorer drops a schedule whose `eventStartDate` is not a string and counts a duplicate `runIndex` as two runs; both read a recording the gate tool wrote.
- An end date in an earlier month than the start is neither counted nor logged; the row becomes the start month (`apply-month-precision.ts`).

## Deferred from: code review of story-15.2 (2026-12-24)

- Story 15.6: the anonymous bucket row has no Drizzle-typed conflict target. `user_id` is nullable and unique, so `ON CONFLICT (user_id)` never fires for NULL; the upsert must target the partial index (`ON CONFLICT ((1)) WHERE user_id IS NULL`, raw SQL) or two concurrent first builds raise 23505. The index is hand-written and `schema.ts` does not model it.
- Stories 15.5 and 15.9: the array CHECKs (600 per bucket list, `open_days` 7, `discovered_ids` 2,000) reject an over-long write (23514) instead of trimming, and nothing stops duplicate days in `open_days` or duplicate or NULL ids in the `uuid[]` columns. Writers must de-duplicate and trim in the same statement.
- Stories 15.5, 15.9 and 15.11: `on_demand_count` and `daily_run_failure_count` are only constrained to `>= 0`; nothing pairs a counter with its day column, so a writer that does not reset the count when the day changes carries yesterday's count forward.

## Deferred from: slice review of C14 (stories 15.2 and 15.4) (2026-12-25)

- Story 15.5: `read-pipeline.ts` `resolveStoredBucket` returns `null` for a missing bucket row (DATE); 15.5 builds the row inline, so `null` can no longer mean DATE there. `StoredDiscoveryBucket.source` cannot express `MERGED` (15.12). 15.5, 15.6 and 15.12 all edit `resolveStoredBucket` and the `first` branch.
- Story 15.5: `load-candidates.ts` has no row cap, `venues` is not de-duplicated, month-precision rows are not candidates of a bounded window and `start_date` is the first day while the list sorts a month row by its last day; the lateral pick adds an `s.id` tie-break the list order lacks, and the default-order pick is written twice (`buildDefaultEventDateOrder` and the lateral join) with no test that compares them.
- Stories 15.5, 15.9: `ids.join(',')` into `::uuid[]` fails on a NULL element of a stored `uuid[]` (the migration has no NULL CHECK); a writer must never store one. The cap 600 lives in the migration CHECKs, `DISCOVERY_STORED_LIST_MAX` and the `.slice`, with no test that ties them together.
- Cleanup: `UUID_PATTERN` is defined in both `resolvers.ts` and `event-list-conditions.ts`; the stored-timezone lookup of `Query.discovery` copies the `Query.events` block; two recursive merge-chain CTEs (`winnersOfIdsSql`, `notInterestedCondition`) share one depth cap by convention only.
- `discovery-read-pipeline.ratchet.test.ts` checks that `eventNotInterested` appears in the file and the step markers in source order; it does not pin that `loadDatePage`, `survivingIds` and the count all use `conditions.where` (AD-69 rule 5).

## Deferred from: slice review 2 of C14 (stories 15.2 and 15.4) (2026-12-25)

- Stories 15.7, 15.12: a call with `ids` answers `source: OWN` for any signed-in caller with the switch on and `personalized` not false (`read-pipeline.ts:226`), without reading `personalizationEnabled`, while AC 3 of 15.4 and AD-65 rule 7 say personalization off gives `DATE`; a signed-out `ids` call always says `DATE` even when its ids came from the anonymous bucket. Disclosed in the story's Query plan and closed by per-story review, but the AC text was not amended and the impression event of 15.7 and 15.12 reads `source`. Decide the label (amend AC 3, or read the settings on `ids`) before they ship.
- `discovery-switch-single-read.ratchet.test.ts:17`: the `SWITCH_READ` regex misses a destructured read (`const { DISCOVERY_PERSONALIZATION_ENABLED } = process.env`) and `stripComments` drops text after a `//` inside a string on the same line; the negative controls cover neither shape.

## Deferred from: code review of story-15.3 (2026-12-25)

- History read has no per-user row cap or bound on the viewed CTE; bounded by live events today (`read-view-history.ts`).
- The 90-day delete loop has no wall-clock budget; a very large first backlog could time out the Notifier, the next daily run continues (`delete-expired-event-views.ts`).

## Deferred from: code review of story-16-1 (2026-12-25)

- Story 16.1 (`scout_filters.saved_location_id`): `ON DELETE SET NULL` only runs on a hard delete of the `user_locations` row, and that table is soft-deleted (`deleted_at`). A `SAVED_LOCATION` filter can therefore point at a soft-deleted location; the stories that read or write a filter's place (16.4 condition builder, 16.6 API, 16.8 to 16.10 editor, store and page; not 16.3, the catalogue version) must treat such a row as gone, and a test there should cover it.

## Deferred from: quick-dev review of user-menu-legal-pages (2026-12-25)

- source_spec: `_bmad-output/implementation-artifacts/spec-user-menu-legal-pages.md`
  summary: PostHog is never reset on sign-out, so later activity in the same browser stays attributed to the account that signed out.
  evidence: `apps/web/src/components/providers/auth-session-provider.tsx` identifies the user but its `SIGNED_OUT` branch calls no `posthog.reset()`; the Privacy Policy now has to say so.
  fixed by Story 17.2 (2026-12-29)
- source_spec: `_bmad-output/implementation-artifacts/spec-user-menu-legal-pages.md`
  summary: Some personal data has no deletion period: raw scraper run output, captions of posts with no linked event or no event date, stored post images and server logs.
  evidence: nothing clears `scraper_actor_runs.raw_output`; `blank-expired-post-captions.ts` skips posts without a linked, dated event; the media bucket has no lifecycle rule and the log groups no retention in `festgrid-backend-stack.ts`.
  confirmed: 2026-12-26 (Story 11.38, read only): the raw run output also still holds captions that were already cleared from posts, seen for curator-guide accounts (cleared at extraction). The 30-day clearing of Story 12.8a writes to posts only, so both rules need a deletion period on `scraper_actor_runs.raw_output` to take effect.
  **Partly resolved 2026-12-30 (FIND-261227-emq):** `raw_output` is cleared 30 days after the run. Captions of posts with no linked or dated event, stored images and server logs still have no period.
- source_spec: `_bmad-output/implementation-artifacts/spec-user-menu-legal-pages.md`
  summary: The durable cover image is kept unblurred on the scraping account's image-storage opt-in, while face blurring is decided by the publisher's opt-in.
  evidence: `process-ai-job.ts` computes `skipImageRehost` from `isOptedIntoImageStorage` (the scraping account) next to the separate `resolvePostPublisherOptIn` read.
- source_spec: `_bmad-output/implementation-artifacts/spec-user-menu-legal-pages.md`
  summary: Sign-in shows no link to the Terms of Service or the Privacy Policy, and no acceptance or analytics consent is recorded.
  evidence: the only links are in the user menu (`profile-menu-entries.ts`); the sign-in popup, `/login` and the API key step have none. Needs an owner decision.
- source_spec: `_bmad-output/implementation-artifacts/spec-user-menu-legal-pages.md`
  summary: The profile user menu does not follow the WAI-ARIA menu button pattern required for a hand-rolled menu (no focus on the first item, no arrow, Home or End keys).
  evidence: `packages/ui/src/core/app-shell/UserMenu.tsx` only handles Escape, outside click and Tab at the ends; `frontend-ui.md` Accessibility rule 4. Now reaches signed-out visitors too.

## Deferred from: Story 15.5 (2026-12-25)

- Three chain-walk statements now exist for "event id to merge winner": `read-view-history.ts` (Story 15.3), `winnersOfIdsSql` in `read-pipeline.ts` (Story 15.4) and `resolveWinners` in `build-user-bucket.ts` (this story). One shared helper is a refactor of three files owned by three stories; left for a cleanup story. The duplicated `UUID_PATTERN` is the same kind of cleanup.
- Loader items from the entry of Story 15.5 above stay open (row cap, venue de-duplication, month rows, tie-break, default-order pick written twice). Measured on a local database with a 3,000-event catalogue (2026-12-25): candidates of the three lists 104 ms, whole build 194 ms, read p95 33 ms, so no stop was needed; a production catalogue is larger and the owner's production figures decide.
- `events.created_at` has no index: the staleness check "an active event was created after `generated_at`" scans for it on every fresh read of a signed-in first call (one statement, only when every other reason says fresh). Measured inside the read figures above; revisit with the production figures.

## Deferred from: code review of story-15.5 (2026-12-25)

- The staleness check scans `events.created_at` (no index) on every fresh signed-in first read and in the refresh mutation; measure on prod after release.
- Build inputs (favorites, calendar additions, 90 days of views) and the three candidate loads have no cap; measured locally only.
- `recordDiscoveryRead` repeats the user-settings read of the same request and the query-count ceilings were raised (6 to 9, 9 to 12); fold into the settings read in Story 15.9.
- `measure-discovery-build.ts` measures the build once, by parts, and does not validate its numeric arguments.
- `resolvers.test.ts` loosens the `durableImageUrl` assertion, unrelated to Story 15.5.

## Deferred from: code review round 2 of story-15.5 (2026-12-25)

- `dayChanged` is derived from the client's `timezone` argument and exempts a build from the 30 minutes (`refresh-discovery-bucket.ts`, `read-own-bucket.ts`): a client that alternates two zones a day apart can spend its own six daily slots on demand. The cap of 6 holds and only the caller's own budget is spent, so no harm to others; revisit if the budget is ever shared.
- `inputs_changed_at` is the request-start time of the location mutation while `generated_at` is the request-start time of the build: a build that starts after the location request but reads its inputs before that request commits is served as fresh without the new location until the next staleness reason. Narrow window; fix when the mark can use commit time.
- Test and script hygiene: an uncleared 15 s timer in `user-bucket-store.test.ts`; a fixed trigger name in `user-locations.test.ts`; the "two claims started together" test runs on one connection, so it does not show real concurrency; the AC 14 runtime key check compares a literal with a literal (the compile-time assignability is the real check); `measure-discovery-build.ts` imports `db` before its local-only assertion; `user-bucket.ratchet.test.ts` misses quoted identifiers and `UPDATE ONLY`.
- Stale comments in `load-candidates.ts` ("Story 15.5 moves it into the ranking config", "replaces this local type") come from C16's version taken unchanged (AC 14); fix them in C16's file, not here.

## Deferred from: code review of slice C15 (2026-12-25)

- Clear history and a keep-history switch turned off leave the already stored bucket, `discovered_ids` and older `event_views` rows feeding ranking until the next refresh or expiry (`event-view-writers.ts`, `build-user-bucket.ts`); decide in the web batch together with the legal text whether the build reads views only while `keepViewHistory` is on.
- `events(history: true)` answers `totalCount: 0` and sets `Event.lastViewedAt` by mutating the row after the select; only the `events` list asserts it (`read-view-history.ts`, `resolvers.ts`).
- `recordEventView` has no per-user budget and answers `false` for six different reasons (`resolvers.ts`).
- `refreshDiscoveryBucket` does not catch a throw of `readUserBucketRow` or `isRowStale`, while the read path serves `DATE` (`refresh-discovery-bucket.ts`).
- `lockUserDiscoveryState` does not check `rows[0]` (account deleted mid-build); the 90-day cutoff, the UUID regexes and the `string_to_array` cast are written in several files (`user-discovery-state.ts`, `user-bucket-store.ts`, `read-view-history.ts`).
- Test hygiene: a 2036 event in `read-own-bucket.test.ts` can make other files' rows read stale; `discovery.test.ts` reads through the `storedRowOnly` seam; `event_views` has three writers and no single-writer ratchet.

## Deferred from: code review round 2 of slice C15 (2026-12-25)

- `recordEventView(loserId, 0)` after a merge returns `false` and writes nothing, because the writer requires `deleted_at IS NULL` and a merge soft-deletes the loser (`event-view-writers.ts:25-26`); 15.3 AC 3 only tests "recorded live, merged later". Decide in the web batch: the client always sends the id it shows (the winner), or the writer resolves the winner.
- `loadUserBuildInputs` keeps one Not interested entry per mark, not per merge winner, so a marked loser and a marked winner count twice in the "3 marks in 7 days" rule (`build-user-bucket.ts:106-109`, `packages/domain` `signals.ts`).
- `event_views` expiry does not mark the inputs changed, so an exemption from demotion lasts until the next rebuild (`delete-expired-event-views.ts`); `open_days` is derived from the client's `timezone` and written whatever `keepViewHistory` says (`record-discovery-read.ts`).
- `Query.events(history: true)` checks its arguments before `requireAuth` (`resolvers.ts:3778-3790`); a signed-out call with bad arguments answers `BAD_USER_INPUT`, as the test pins.
- `refreshDiscoveryBucket` and `queryOwnBucket` each read the row and check staleness, so one refresh with three `bucket` aliases costs more statements than the budget table in `2-backend.md` says; three merge-winner walks (`read-pipeline.ts`, `build-user-bucket.ts`, `read-view-history.ts`) share only the depth cap.
- Wording: 15.5 AC 18 ("no change to `Query.events`") and Task 8.2 ("diagram files unchanged") hold for 15.5's own diff only; 15.3 changes both in the same pull request. No recorded green full backend run for the final HEAD (CI runs it).

## Deferred from: code review of story-16-2 (2026-12-25)

- Story 16.2 (`select-card-display-schedule.ts`): the Story 11.14 label-row rescue sort orders by `localeCompare` on the start date and the raw `eventStartTime` (`'99'` for none), not by the shared sort key of `schedule-sort-key.ts`: `09:00` and `09:00:00` compare unequal and a month row has no rule there. Only reached when a flagged label row is rescued; AC 4 says to keep that logic as it is.
- Story 16.2 (`EventListView.tsx`): a page left open past the viewer's midnight renders cards with `new Date()` while the loaded order used the day of the fetch, so a card can show the next schedule before the list is refetched. The same gap existed with the UTC day.
- Story 16.2 (`schedule-sort-key.ts`): a schedule payload without `datePrecision` (a list document that does not select it) reads a month row as a day row at its first day. AC 7 keeps the list documents unchanged; the Archive card shows a date only.
- Story 16.2 (`schedule-sort-key.ts`): a stored time `24:00:00` is valid in Postgres (the SQL key is the next midnight) and counts as "no time" in the domain. No writer produces it today.

## Deferred from: code review of slice C19 (2026-12-25)

- Migration 0115 (`scout_filters`): both indexes are partial, so no index serves `ON DELETE CASCADE` from `users` for soft-deleted rows, the Story 16.6 "highest position + 1, deleted rows counted" read, or `ON DELETE SET NULL` on `saved_location_id` (no index on that column). Harmless while the table is small; the indexes are copied from scout-shared-contracts 3.1, so a change is a contract change (a new migration). Decide before 16.6 ships or when the table grows.
- Migration 0115 CHECKs: `cardinality(types) > 0` counts an array holding only NULL, and `keyword` accepts a whitespace-only string, so such a row passes `scout_filters_not_empty_check`. The 16.5/16.6 writer must trim and reject both; pin it with a test there.
- `scout_filters` `SAVED_LOCATION` with a NULL `saved_location_id` is valid on INSERT (it must stay valid after `SET NULL`); the 16.6 create path must refuse a null id.
- `apps/backend/src/lib/discovery/load-candidates.ts:85`: the Discovery candidate loader keeps `nextDateSortSql ASC, event_start_time ASC NULLS LAST, id`, a third mechanism beside the list's SQL key and `scheduleSortKey`. A month row with a start time, or two rows on one date, can be picked differently from the list. Reads only the date today; no test pins it to the shared key.
- `resolveEventSortDay` / `selectDisplaySchedule` with an invalid `viewerTimezone` count the UTC day, while the server's `resolveViewerTimezone` falls back to the stored zone, the browser zone, then the default. The web always sends a valid zone; direct API callers see a different day for the card and the list.
- `Query.events` pages by OFFSET and each request recomputes the viewer day, so a viewer's midnight between two page fetches can repeat or skip a card (the card-side midnight gap is already deferred above).
- `EventListView.viewerTimezone` is optional and falls back to the UTC day; the ratchet scans `apps/web/src` only, so a new consumer (a Scout results list, Story 16.10) that wraps it in `ScopedLocaleProvider` silently loses the zone. Make the prop required, or extend the ratchet, when the next consumer is added.
- Sort key vs domain parity fixtures miss: `24:00:00` / `23:59:60`, a real time equal to the untimed or month marker, several `is_main_schedule` rows or tied stamps, rows without `isDisplay`, and the end-date fallback (`display_end_date` null, `event_end_date` set; SQL `COALESCE(display_end_date, display_start_date)` against domain `displayEndDate ?? eventEndDate ?? start`). `HH:MM` against `HH:MM:SS` fixtures prove nothing in the database (the `time` column normalises both). No test runs `selectCardDisplaySchedule` against the SQL order on the shared fixtures, and no test reads `Query.discovery` with start times (AC 1 and AC 4).
- Wall-clock key compared across venue zones (a 19:00 WIT event ties a 19:00 WIB one). By design of AD-70 (venue wall clock, viewer day); recorded as a known limit.

## Deferred from: code review of slice C19, round 2 (2026-12-25)

- `apps/web/src/app/[locale]/archive/archive-content.tsx:70` and `.../posts/.../events/post-events-content.tsx:83` use `useViewerTimezone()` and do not wait for `settled` (the other pages use `useViewerTimezoneState` and `enabled`). A signed-in viewer whose stored zone differs from the browser zone gets one request and render with the browser zone, then a refetch when `me` resolves (zone is in the query key, so list and cards stay consistent; the cost is one extra request and a flash).
- `packages/database/migrations/0115_good_masked_marvel.sql` (`feature_interests`): no database cap on rows per user and no retention; the closed list of feature ids lives in code (`isComingSoonFeatureId`). Decide cap and clean-up with the writer story (16.5/16.6).
- Contract 6.4 says a Scout day label and its card use the same row, but `resolveEventSortDay` calls `selectDisplaySchedule`, while the card calls `selectCardDisplaySchedule` (label-row rescue and skip by venue zone). For a rescued or skipped label row a day label and its card can differ. Stories 16.9 and 16.10 must pick one source of the row.
- `apps/web/src/event-list-view-viewer-timezone.ratchet.test.ts:40` checks that `viewerTimezone` is passed, not its value (`undefined` or a hard-coded zone passes); only `home-content` has a value test.

## Deferred from: code review of story-15.6 (2026-12-25)

- The inline anonymous build has no time budget and a permanently failing build retries every 60 s with only a `console.error` of the error name (no counter, alert or backoff); the first visitor of a day may hit the 28 s Lambda limit. The 2 s budget of AD-69 rule 4 is for Story 15.11 (`read-anonymous-bucket.ts`).
- `claimAnonymousBuild` and the reader treat any `algo_version` other than the code's as stale (`<>`, as AC 4 says): during a rolling deploy an old-version Lambda can rebuild over a newer row (flip-flop for one lease period). Changing to `<` contradicts the AC text; owner's call.
- `anonymous-bucket.ratchet.test.ts` scans three hand-listed files; a new file under `lib/discovery` is not covered, the `SET ... daily_run_at` regex is easy to evade and the comment stripper eats text after `//` inside a string.
- 32 backend tests fail with `Invalid time value` in the scraper date handling (`lambdas/scraper.test.ts`, `get-scrape-targets.test.ts`, `scrape-backoff.test.ts`) at this HEAD, in files Story 15.6 does not touch; likely a real-clock or calendar-date dependence (testing.md "Time in Tests"). The backend CI check is red until it is fixed.

## Deferred from: code review of story-15.11 (2026-12-25)

- The `DiscoveryDailyRunIncomplete` alarm cannot see a tick that never ran, timed out or ran out of memory (metric emitted only inside the last tick, `NOT_BREACHING`), and the anonymous build has no deadline after the 30 s start guard; the Lambda's own async retry (default 2) would rerun a killed tick (idempotent). An alarm for "the Lambda never ran" was Out of Scope of Story 15.11.
- "Last tick" (`daily-rebuild.ts:82`) is any invocation at or after 05:55 UTC with no upper bound, and a manual `discovery-rebuild` invoke before 04:30 can build early; a manual invoke later in the day raises a false alarm when it fails.
- The wait gate (`daily-rebuild-gate.ts`) can be held to 05:30 by rows that are not the daily scrape: a post stuck at `is_extracted = false`, a later on-demand `PENDING` actor run, a manual batch row, or a batch row that was never written. Tests cover none of these; measure on production before changing the definitions.
- Condition (c) scans `posts` with no index on `queued_for_extraction_at` (up to 12 waiting ticks a day); a partial index `WHERE is_extracted = false` is the cheap fix if the measured scan is slow.
- The daily build takes no lease (`claimAnonymousBuild`): a build slower than the 5-minute tick, or overlapping a read's inline build, runs twice; the `generated_at` guard keeps it correct.

## Deferred from: code review of slice C16 (2026-12-25)

- `anonymous-bucket-store.ts:105` with `daily-rebuild.ts:53`: if a read's inline write lands between the daily `buildStart` and its write with a newer `generated_at`, the daily write returns false, `daily_run_at` stays unset and the next tick rebuilds (self-heals in 5 minutes; a false `DiscoveryDailyRunIncomplete` only if it happens at the last tick). Separate the `daily_run_at` stamp from the list guard if it is ever seen.
- `daily-rebuild-gate.ts:24-27`: the gate takes the latest `scraper_batch_runs` row since UTC midnight, so a manual or earlier row can pass it before the 03:15 scrape started, and a batch that crashes before completing holds every tick to 05:30. Measure on production first (same family as the 15.11 gate item).
- `daily-rebuild.ts:41-52`: no re-check of the remaining time between candidate load and write (30 s start guard only); a killed tick logs nothing. Joins the 15.11 "alarm blind to a killed tick" item.
- `anonymous-bucket-store.ts:78` and `load-candidates.ts`: uuid arrays are passed as comma-joined text (`string_to_array`); a non-UUID value fails the whole write. Ids come from the database, so low risk.
- `anonymous-bucket-store.ts:101`: the write and claim rely on a partial index not modelled in `schema.ts` (drizzle-kit drops partial-index WHERE clauses); add an index-presence test or model it.
- `read-pipeline.ts` signed-out `ids` path: the extra `loadDiscoveryCandidates` for location ordering (up to 600 ids in one parameter) runs per first call on the highest-traffic endpoint; the "at most 5 statements" test uses `<=`.
- Tests under `anonymous-discovery.test.ts`, `read-anonymous-bucket.test.ts`, `build-anonymous-bucket.test.ts`, `daily-rebuild.test.ts`, `anonymous-bucket-store.test.ts` run a blanket `DELETE FROM discovery_buckets WHERE user_id IS NULL` (testing.md asks snapshot-then-delete-created); safe only on the serial runner and a test database.
- `notifier.ts` `{ ...defaultDeps, ...deps }`: an explicit `undefined` dep overrides the default. `festgrid-backend-stack.ts`: Notifier `memorySize: 1024` and the scraper cron apply to every stage, not only prod. `daily-rebuild.ts:76`: `readClock` widens the tick signature of shared contracts 2.7 (optional, harmless).

## Deferred from: slice review 2 of C16 (stories 15.6 and 15.11) (2026-12-25)

- `notifier.ts` third parameter `deps`: the Node Lambda runtime passes the callback as the third argument of an async handler, so in production `deps` was a function and the old `deps.sendQuotaWarningEmails()` would have thrown a TypeError (caught, `hadFailure`). The new `{ ...defaultDeps, ...deps }` spreads a function as nothing, so the two daily sweeps may start to run for real after this merge. Not verified (read only). Check the Notifier log of the last days for "sendQuotaWarningEmails failed" before merge, and take the test seam out of the handler signature if it is true.
- `daily-rebuild.ts:35-46`, shared contracts 2.7: `runAnonymousStep` loads the candidates and drops them; Story 15.12 is to start from "the Asia/Jakarta load of the anonymous step" (AD-67 rule 4, once per tick), so it must either reload or change the step. Story 15.12 should return the candidates from the step (nothing loads when the row is not due). **Done by Story 15.12 (2026-12-26):** `runAnonymousStep` returns `loaded: { candidates, at, forDay }` and the user step reuses it (`daily-user-rebuild.ts`).
- `daily-rebuild-gate.ts:44-56` against 15.11 AC 6b: the AC lists a queue-depth error under `discovery_rebuild_tick_failed`, the code follows AC 4(d) (fail closed, logs `discovery_rebuild_gate_queue_unreadable`, never reaches the tick's catch). Safe and pinned by a test; amend the AC text when the story is next touched (an AC change is the owner's).
- `daily-rebuild.ts:64-71`: a throw after a successful write (the log line) sets `stillDue = true`, a false alarm at the last tick; no test. Low.
- `build-anonymous-bucket.test.ts:63-71` (15.6 AC 3): the literal example 11 (`E F B C D`) is not asserted and accumulation over two builds is tested for `ANYTIME` only, not `TODAY` and `NEXT_7_DAYS`.
- `read-buckets.test.ts`: the anonymous assertion was replaced by a stub that is never called; `anonymous-bucket-store.test.ts` `assert.ok(ANONYMOUS_BUILD_LEASE_SECONDS < 3600)` asserts nothing of the lease; `daily-rebuild-gate.test.ts` teardown sets the queue-depth seam to `NaN` instead of restoring it.
- `anonymous-bucket.ratchet.test.ts` and `daily-rebuild.ratchet.test.ts`: an `indexOf` of -1 in a `slice`, a `dailyRunAt)` shape the regex misses, `read-pipeline.ts` not in the scanned list, and `notifierBranchProblems` accepting a `return;` inside the catch. Joins the 15.6 "ratchet regex weakness" item.
- `loadDiscoveryCandidates({ ids })` and `writeAnonymousBucket` do not validate that ids are UUIDs (comma-joined text); exported from `index.ts`. Joins the existing comma-join item.

## Deferred from: code review of story-16.4 (2026-12-26)

- `scout-list-key.ts` `hasDeviceMoved`: takes the radius of every `CURRENT_POSITION` filter, including filters `buildScoutCondition` leaves out, so a broken filter with a small radius can cause a needless re-query; a NaN radius makes the threshold NaN (never moved). The spec text says "among the `CURRENT_POSITION` filters", so the code follows it. Story 16.9 decides whether only usable filters count.
- `scout-list-key.ts` `buildScoutListKey`: holds the symbolic `time` value, so the key of `TODAY`, `THIS_WEEKEND` and `THIS_MONTH` does not change across local midnight. Story 16.9 must not use the key alone to skip a refresh.
- `build-scout-condition.ts` keyword compile: `a%` or `_a` passes the letter-or-digit rule and the existing `contains` leaf treats `%` and `_` as ILIKE wildcards. Narrower than the lone `%` closed by this story; fix belongs to the leaf builder.

## Deferred from: code review of story-16.5 (2026-12-26)

- `feature-interest-store.ts` / `resolvers.ts` `setFeatureInterest`: the id check runs before the `interested` branch, so once an id leaves `COMING_SOON_FEATURES` a stored row for it can never be switched off and `myFeatureInterests` hides it; it stays until account deletion. Contracts 7.1 and the approved choice 9 (no cap, no sweep) lead here; decide a cleanup when the first id is retired.
- `setFeatureInterestRow` is documented as the only writer of `feature_interests`, but no source-scan ratchet enforces it (the resolver, not the store, refuses the bell id). Add a small ratchet (no other `.insert(featureInterests)` or `.delete(featureInterests)` outside `lib/feature-interests/`) when Story 16.11 adds its caller. **Answered by Story 16.11 part A:** `feature-interest-writers.ratchet.test.ts`.
- `setFeatureInterest` has no per-user throttle. Rows are bounded by the closed list, so nothing grows; but each toggle returns `CREATED` or `REMOVED`, so Story 16.11 and the part B analytics (scores +5 and -5) can be inflated by toggling. Decide in part B whether to accept it. **Answered by Story 16.11 part A (owner, 2026-12-30):** accepted for the API, no limit (nothing is sent; a later limit is backlog `IDEA-261230-6uw`).
- `feature-interests.test.ts` "two simultaneous true calls": `db` has `max: 1`, so the two requests are serialized at the connection and the real `ON CONFLICT` race is not exercised; the guarantee rests on the single SQL statement. The query-count test mocks `context.user`, so "besides the auth lookup" is only what the title says.
- A valid session whose `users` row is gone makes the insert fail on the foreign key and surfaces as a generic internal error, not `UNAUTHENTICATED`. Same shape as the other user-owned writes; narrow window after account deletion.
## Deferred from: code review of story-15.3 web batch (2026-12-26)

- `EventListView.tsx:176`: the hard-coded English "You've reached the end of the list." shows under the last group of the Indonesian History page (string predates the story).
- `use-record-event-view.ts`: levels 1 and 2 go through a plain fetch without `keepalive`, so a tab close can drop them; `left` is not re-armed after a bfcache restore. Best-effort by design; sending on `visibilitychange` to hidden needs a product decision.
- History Next and Previous stop at the loaded pages (`hasNextPage` false in the `fromList=history` branch), per contracts section 4.2; revisit with the owner.
- Low: `['getMySettings', {}]` 5-minute staleness across accounts or tabs, a divergent `['getMySettings']` key in `onboarding-notification-step.tsx`, `e2e/history.spec.ts` never run, a failed level 0 still followed by the further call.

## Deferred from: code review round 2 of story-15.3 web batch (2026-12-26)

- `use-keep-view-history.ts` / `history-content.tsx`: a failed refetch after "Hapus semua" leaves the deleted entries on screen with the success toast (`isError` needs `!data`); the in-memory order is already empty.
- `history-content.tsx` Back: `window.history.length > 1` is also true for an external or new-tab entry, so `router.back()` can leave the site.
- `use-keep-view-history.ts`: `setQueryData` on `['getMySettings', {}]` without `cancelQueries`, so an in-flight read can overwrite the saved switch.
- `history-content.tsx`: `new Date()` in a memo keyed on `items`; after local midnight a page append moves "Hari ini" entries to "Minggu ini".
- `use-record-event-view.ts`: recording starts only after `getMySettings` resolves (a cold direct open credits the 10 s clock late); three `staleTime` values (5 min, 60 s, default) share one settings key.
- No Playwright cases for `/en/history`, `/en/settings/account?tab=privacy` and the two dialogs in `responsive-overflow.spec.ts`, `responsive-popups.spec.ts` and `a11y.spec.ts`.

## Deferred from: slice review 1 of slice C15 (2026-12-26)

- `history-content.tsx:~60-90` card labels: the History page hand-copies the `cardLabels` block and `buildEnumLabels` and adds its own `HistoryPage.priceFrom` key, a seventh copy of the card label set; a later card-label change (Epic 11 or 12) must be repeated here and no test pins label parity.
- `history-content.tsx` "Clear all" stays visible while the list is stalled (a "could not load more" alert with an unknown remainder); the confirm text says "every event", the user may not have seen all of them.
- `privacy-content.tsx:45`: `keepViewHistory ?? true` shows the switch on while the value is unknown (the field is `Boolean!`, so only during load or error), while the History page reads unknown as "not on".
- `history.spec.ts`: fixed waits (`networkidle`) and a delete of the real account's history with no restore; skipped when `E2E_AUTH_STORAGE_STATE` is unset.

## Deferred from: slice review 2 of slice C15 (2026-12-26)

- `use-record-event-view.ts`: a re-run of the effect for the same event (enabled flips, StrictMode) sends a second level 0; a failed level 0 is still followed by level 1 or 2; `pagehide` does not re-arm after a bfcache restore (`pageshow` persisted). Best-effort recording, see slice review 1.
- `navigation-hook.ts`: History Next and Previous stop at the loaded pages although the project rule "Context-Aware Detail Views" (frontend-ui.md) says to fetch the next page; contracts section 4.2 allows it. Already deferred; the owner should settle which document wins. While the session is still loading, `fromList=history` has no entries for one render (list context flickers off).
- `history-order-store.ts`: the frozen order is emptied only on sign-out or `clear()`; a hand-typed or shared `/events/x?fromList=history` link opened in the same tab reuses the old order. Clearing on History unmount would break Next and Previous on the full-page detail route, so it needs a design (a visit token in the store).
- `history-content.tsx`: (a) `!hasShown` with a next page and no sentinel (every loaded item dropped for a missing `lastViewedAt`) shows "empty" and never fetches; (b) the off notice reads `hasEntries` while the body reads `hasShown`; (c) the comment on `new Date()` says the clock is frozen but it is read again on each `items` change (already deferred as behaviour); (d) the cards get favorite fields and a label but no `onFavoriteToggle`, so no heart is drawn; (e) `buildEnumLabels` has a `try/catch` that `t()` never reaches (next-intl returns the key).
- `privacy-content.tsx`: the dialog's "Matikan dan hapus" has no busy guard, a double press runs `save(false)` and the clear twice and toasts twice.
- `use-keep-view-history.ts`: `setQueryData` returns `old` when `['getMySettings', {}]` is not cached, so the saved value is not written; a clear that resolves while a record is in flight can be followed by the entry again.
- `profile-menu-entries.ts` / `UserMenu.tsx`: a missing label shows the raw `labelKey`; no ratchet that every `labelKey` has a label.
- `EventDetailWrapper.test.tsx` covers recording on the page route only, not the modal route; no test that a signed-out visitor sees no History entry; the keep switch is under 44 px and the dialog buttons are 40 px (shared primitives).
- `docs/badges/domain-coverage.json` is not in the diff although `group-history-by-day.ts` is new domain code: check that CI's `coverage-badge --check` passes.

## Deferred from: review of spec-moderator-only-account-settings-and-follow (2026-12-25)

- source_spec: `_bmad-output/implementation-artifacts/spec-moderator-only-account-settings-and-follow.md`
  summary: The quota warning email links to `/settings/api-keys`, a page that does not exist; it should point to `/settings/account?tab=api-keys`.
  evidence: `apps/backend/src/lib/notifications/send-quota-warning-emails.ts:31`; no route under `apps/web/src/app/[locale]/settings/api-keys`. Older than this change.
  **Resolved 2026-12-30 (BUG-261225-j6f):** the email now links to `/settings/account?tab=api-keys`.
- source_spec: `_bmad-output/implementation-artifacts/spec-moderator-only-account-settings-and-follow.md`
  summary: AI-assisted correction matches a stored post by its exact URL, so a share link with a query string is treated as a new post and a user without a key is told to use a stored post.
  evidence: `apps/backend/src/schema/resolvers.ts` (`extractEventFromUrl`, `eq(posts.postUrl, url)` / `eq(posts.originalPostUrl, url)`); no URL normalisation. The matching is older; regular users now have no key, so a miss is a dead end.
- source_spec: `_bmad-output/implementation-artifacts/spec-moderator-only-account-settings-and-follow.md`
  summary: AI-assisted correction on a stored post borrows keys only from the followers of the publishing account, not of co-author or scrape-source accounts.
  evidence: `apps/backend/src/lib/ai-processor/extract-events-with-gemini.ts` uses `getActiveSubscriberUserIds(post.accountId)` while the batch and re-extract paths use `getActiveSubscriberUserIdsForPost`. Older than this change.
- source_spec: `_bmad-output/implementation-artifacts/spec-moderator-only-account-settings-and-follow.md`
  summary: Changing a moderator back to a regular user leaves their Gemini key, followed accounts and push token in place with no screen to remove them, and the key still reads new post links.
  evidence: Account Settings is now moderator-only and there is no demotion flow that clears these rows; the owner confirmed no regular user has a key or a follow today. Remove those rows by hand when demoting, or add a cleanup step.

## Deferred from: Story 15.12 (rebuild frequent users daily, merged list) (2026-12-26)

- The refresh gap (owner answer 2026-12-26: disclose, do not edit `isRowStale`): `mergeOwnWithAnonymous` serves a row older than the anonymous daily run as `MERGED` with `stale: true`, but `isRowStale` (Story 15.5) does not know the daily run. A row under 6 hours old, of the same viewer day, same `algo_version`, no inputs change, `built_by` not `DAILY`, and with no active event created after it is not rebuilt by `refreshDiscoveryBucket`, so the merged list stays until the 6-hour rule or a new event makes the row stale. Narrow (a row built shortly before the daily run on a day with no new active event). Pinned by a documenting test in `merge-own-with-anonymous.test.ts`. A fix is a change of `isRowStale` or of the refresh mutation's check, its own story.
- The merged read costs about 10 statements on the first read of a returning user (12 with a discovered event in the merged lists), against the 500 ms read budget (AD-69 rule 4). Measured locally only (Completion Notes of Story 15.12); the owner re-measures on production after release.
- `selectDueFrequentUsers` has no index for the open-day rule: it counts `open_days` per user with `unnest` and reads `pg_timezone_names` for the zone guard. Measured on the small test database only; with tens of thousands of state rows it is a sequential scan once per tick (every 5 minutes from 04:30). Re-measure on production before the cap is raised.
- A throw from the selection statement (Story 15.12 AC 6) is caught by the tick, so the tick reports 0 for the user counts and `stillDue = true`; the last tick then raises the alarm. A user step that throws after building some users cannot happen (each user has its own `try/catch`), so no count is lost today.
- The Verification Plan of Story 15.12 says "no discovered ids: no `loadUserBuildInputs` statement", but the discovered ids come from `loadUserBuildInputs` (AC 8), so the merged read always runs its statements; what is skipped is the candidate load. The test pins that. **Done (2026-12-26):** the Verification Plan sentence was corrected.
- Owner note, `discovery-shared-contracts.md` section 2.7 (a file Story 15.12 does not own, so not edited): it says one candidate load per viewer day and `candidatesFor(day)`. As built, the candidate set is keyed by zone and viewer date (`candidatesFor(day, timezone)`, key `${timezone}|${day}`), because the load depends on the zone; a failed load is remembered for the tick and charged once per key (only the user whose own attempt failed gets a failure on its state row). The owner may want to bring section 2.7 in line.

## Owner decision: History Next and Previous (2026-12-26)

- The event page opened from History must load the next history page at the end of the loaded list; it must not stop there. To be built later, not in the slice C15 pull request (FIND-261226-31a). This settles the conflict between discovery-shared-contracts section 4.2 and frontend-ui.md, Context-Aware Detail Views. (owner, 2026-12-26)

## Deferred from: code review of story-16.7 (2026-12-26)

- A failed `addressAutocomplete` shows "No addresses found" (`isError` is never read in the place-picker hook) and a failed suggestion resolve has no retry; the same behaviour existed in both dialogs before the hook.
- The `apps/web` Scout keyboard and screen-reader suites have no case for "saved place gone" or the disabled-reason line (the `packages/ui` suites do).
- Pre-existing: `set-default-location-dialog.tsx` carries a dead `|| "Resolving address..."` fallback (next-intl never returns a falsy value); `LocationPickerField` hard-codes the ids `location-address` and `pick-on-map`, so two mounted instances duplicate them.

## Deferred from: slice review 1 of C20 (stories 16.4, 16.5 part A and 16.7) (2026-12-26)

- `validateScoutFilterParts` (`scout-filter-input.ts`) does not check `time`, `types` and `categories` against their closed lists, and `timezone` is never validated (`build-scout-condition.ts`, `resolveZonedNowISO` falls back to a different format). Story 16.6 must validate them at the GraphQL boundary (enums) or add issue codes; a saved filter with an unknown value is silently dead.
- `buildScoutCondition` uses `devicePosition` as given (no finite or range check); a NaN position gives a `withinRadius` leaf with NaN. Story 16.9 must validate the position it passes.
- `scout-list-key.ts`: equivalent filter sets give different keys (duplicates, keyword case); `evaluateScoutFilterCap` accepts a negative or fractional `activeCount` and cap. Story 16.9 and 16.6 decide.
- `picked-place-label.ts`: a NaN coordinate gives the label "NaN, NaN"; a cut can split a ZWJ sequence.
- Legal docs: `Mutation.setFeatureInterest` writes the new `feature_interests` table as soon as part A deploys, while the documents are updated only in part B (owner 2026-12-26, AC 6). Part B must carry the update; if it slips, record a dated pointer in the 16.5 Completion Notes. Re-check the privacy text when 16.6 stores picked places.
- `FORBIDDEN_LOCATION_FIELDS` restates the `scout_filters_location_check` CASE with no test comparing the two.
- `ScoutLocationDialog` (`ph-no-capture`) and `ScoutLocationDialogConnected` wrap the picker in a second `ph-no-capture` div; keep one.
- `use-place-picker.ts`: the autocomplete request sends untrimmed text; the text-reset effect depends on `enabled`; edit mode with no stored coordinates can search the stored address text on open (not measured); a failed `previewLocation` leaves the status `failed` with no retry except retyping.
- `LocationPickerField`: `typedText` is never cleared when the parent changes `value`; with no session, typing 3 or more characters shows an empty bordered box.
- `ScoutLocationDialogConnected`: denial is matched by the string `permission-denied`, a timeout becomes "unavailable"; no session shows "could not be loaded" with no retry; the first render of an opening can show `NO_PLACE` before the picker is seeded (not measured).
- The "Pick on map" `geoRequest` guard in both older dialogs is unreachable (the button is disabled while capturing) and its test passes only because the mock hard-codes `isCapturing: false`.
- `setFeatureInterest` is last-write-wins by arrival order and returns the argument, not the stored state; a deleted users row surfaces as a raw foreign-key error.
- `ScoutLocationDialogConnected.test.tsx` waits 450 ms on the real clock for the debounce (testing.md, "Time in Tests"); `ScoutLocation.resolvingAddress` is lowercase in both locales and now frozen by a test.

## Deferred from: slice review 2 of C20 (stories 16.4, 16.5 part A and 16.7) (2026-12-26)

- `build-scout-condition.ts` `resolvePoint`: a saved-location point (and a non-finite device point, already noted in review 1) is not range-checked; NaN or latitude 100 compiles and `withinRadius` returns nothing or fails in SQL. Treat as missing at 16.8/16.9.
- `packages/graphql-select/drizzle-where.ts` `withinRadius`: the bounding box does not wrap at the antimeridian and `lngDelta` grows near the poles (pre-existing, now reachable from Scout).
- Keyword with a backslash: `\` is ILIKE's escape, so `foo\` matches "foo%" only and `a\b` matches `%ab%`. Same mechanism as the open `%`/`_` deferral of 16.4; one fix (escape in `contains`) closes both.
- `scout-list-key.ts`: keyword case and a leading `#` give different keys for the same condition (spurious refresh).
- `use-place-picker.ts`: a failed preview is not retried when the same point is applied twice in a row (same query key). Coordinates label remains usable.
- `ScoutLocationDialogConnected.tsx`: saved-location status is `ready` from stale cache while a refetch runs (a new place can show "deleted" until it lands).
- `ScoutLocationDialog.tsx`: `retrySeenBusyRef` is reset only inside its effect, so a retry ended by `choose` or unmount leaves a stale `true`; an `<h3>` inside `role="radiogroup"`.
- `LocationPickerField.tsx`: the always-mounted `role="status"` regions now sit in both older dialogs; check their screen-reader suites.
- `feature-interests.test.ts` concurrency case runs on the single `db` connection, so it proves little (known `max: 1` item; needs a second connection).
- Legal docs: part B must carry `feature_interests`; re-check at 16.6 (stored picked places, name Scout filters in privacy line 20) and 16.9 (device position sent on list read).
- Story 16.8 must make the user re-pick a place whose saved-location id is `null` (contract 4.1 allows it, the validator returns `LOCATION_SHAPE_INVALID`), or Save always fails.
- Test gap: nothing feeds `buildScoutCondition` output through the backend's real reader (`buildDrizzleWhere`, `buildEventFieldMap`); 16.4 uses test-local copies. Story 16.3's column test or 16.6 should own it.

## Deferred from: root check of slice C18 (2026-12-26)

- `apps/backend/src/schema/social-media-accounts.test.ts` leaves one `social_media_account_profiles` row (`account_id` `test_profile_ac15_1`) after a whole `pnpm --filter backend test` run, so the row-count ratchet fails the run. Seen on 2026-12-26 both at base `9fff4b7` and on the Story 15.12 branch; not from Story 15.12. Not checked: whether the file leaks the row when run alone, and whether CI (sharded runs, fresh database) sees it.

## Deferred from: slice review 1 of C18 (story 15.12) (2026-12-26)

- `daily-user-rebuild.ts:613-614` against `resolveViewerTimezone`: the selection decides the zone with `u.timezone IN (SELECT name FROM pg_timezone_names)` (case-sensitive), the build with `isValidIanaTimezone` (Intl, case-insensitive). A stored zone such as a lower-case spelling is read as Asia/Jakarta by the selection and as itself by the build, so the "3 of 7 days" count and the `forDay` can use different days. Stored zones come from the browser's Intl, so rare. Use one rule or add a test with such a value.
- `daily-user-rebuild.ts:725` (and `candidatesFor`): the 30 s guard bounds the start of a user build and of an extra candidate load, not their end; a slow load begun with 30 s left can run past the 300 s limit and lose the run line. Already known from the per-story review; the alarm then fires on the missing tick only through the existing metric.
- `merge-own-with-anonymous.ts:1049-1054`: `readAnonymousDailyRunAt` and `readAnonymousRow` are two statements; the anonymous row can be rewritten between them. Harmless (a rewrite is newer), noted for the next change of either function.
- `daily-user-rebuild.test.ts:454, 486, 522, 544` and `merge-own-with-anonymous.test.ts`: the tests delete the singleton anonymous row and update `daily_run_at` of user rows not limited to their own fixtures, and assert exact global counts (`built === 0`, `usersBuilt: 2`). Fine while the backend tests run in series on one database; scope them to the fixture ids if the runner ever runs files in parallel.
- `docs/infrastructure/2-backend.md`, table "Recorded Lambda GB-seconds": the column says "Notifier GB-seconds (from the logs)" but `gbSeconds` of the run line covers the user step only (the anonymous step, the gate and the sweeps are not in it). Word the header as "user step GB-seconds", or add the other steps to the figure, before the owner records the first month.
- `daily-user-rebuild.ts:735-737`: a `SUPERSEDED` user stays due and is rebuilt on each of the 18 ticks (spec: accepted, "a second try is harmless"); it has no per-day attempt limit and keeps its selection slot. Bounded by the winning row, so low.

## Deferred from: Story 15.8 (2026-12-26)

- No per-user cap on `event_not_interested` rows; the read pipeline walks all of a user's marks in one `NOT IN (WITH RECURSIVE ...)` set per statement. Decide from production figures.
- A mark made while a build runs is not seen by that build's ranking (it is dropped at read time and by the next build); acceptable, noted.
- `setNotInterested(value: false)` is not blocked by the switch and has no `NOT_FOUND`; a client cannot tell "no mark existed" from "removed".

## Deferred from: Story 15.8, web part (2026-12-27)

- The card's three dots have no parity prototype frame and no `packages/visual-audit` manifest entry: AC 13's sentence "the parity prototype of the card and its manifest entry get the three dots" is not done. The only design source is the PNG mockup `kartu-titik-tiga.png` (option A); the frames under `design-artifacts/UX-festgrid-run-1/prototypes/neobrutalism/frames/` are the owner's markup, generated unchanged and checked by `compare-frames.mjs`, and the prototype-parity skill forbids editing `design-artifacts/`. Owner, 2026-12-27 (asked in the dev session): defer to a `bmad-ux` run that supplies a frame; then add the entry (anchors: the dots box beside the status pill, its 44 px hit area) and record the geometry. Until then the dots are covered by the component tests, the three a11y suites and the geometry rule in `frontend-ui.md`. The three existing grid parity entries were re-run after the change: no new difference (the remaining 7 differences in this sandbox are the prototype's Font Awesome icons that cannot load offline).
- `useNotInterested` keeps the Undo toast up while the save is in flight (the card leaves at once, AC 14) and takes it down on a failed save; between the two a user can press "Urungkan" and the Undo then waits for the save (calls are chained per event). No cancel of an in-flight save.
- The title-row count (`totalCount`) is lowered by the dismissed cards that are on screen only; a dismissed card that was not loaded yet is not known to the client, and the next first call or refresh reads the server's own count.
- Dismissed ids live in memory for the visit (`dismissedIds`): a mark made on another device, or a reload, shows through the server only. By design (contracts 4.2).

## Deferred from: Story 15.9 (2026-12-26)

- The second batch of a visit is refused in practice: AD-66 rule 6 puts batches under the 30-minute rule, and the inline build, a refresh or a first batch has just claimed a slot. Decide from production figures whether batches need their own interval or budget (`exemption`, or a separate counter).
- A read that finishes just before `resetPersonalization` (Story 15.10) can write its cards into `discovered_ids` just after the reset cleared it; at most 50 ids. **Closed by Story 15.10 (AC 6): the discovered write is skipped, in the same statement, when `reset_at` is later than the read's `now`; one statement, no separate lock.** (Two narrower races stay deferred, `FIND-261226-da0`.)
- `nextDiscoveryBatch` loads one more full candidate list and all build inputs (about ten statements) with no row cap, like the build; measure on production with the other 15.5 items.
- `recordDiscoveryRead` runs two statements on a first call (open days, discovered); one combined upsert would save one statement if the count matters.
- Closed by Story 15.9: the duplicate user-settings read of `recordDiscoveryRead` (the result is passed in) and the signed-in `ids` label `source: OWN` without reading the user's setting.

## Deferred from: Story 15.9, web part (2026-12-27)

- The threshold is met at once when a stored bucket holds 30 ids or fewer (20 or fewer remain after the first 10 cards), so a batch is asked for on load. When that first read also built the bucket inline, the budget slot is only minutes old and the batch is refused (the known consequence of AD-66 rule 6, entry above); the client then continues in date order and does not ask again. Measure the answered share on production before deciding on a separate interval.
- A batch answer that arrives after the date continuation has begun is dropped (new entries would sit ahead of cards already shown); its ids come back in date order if they fit the window. The call has already counted toward the two per visit. An answer that lands while the first continuation request is still in flight (the continuation still empty) is not dropped: it is appended, the list epoch is bumped and that request is asked again.

## Deferred from: Story 15.10 (2026-12-26)

- `resetPersonalization` and the personalization switch use the request clock for `reset_at` and `inputs_changed_at`; two API Lambdas with a skew can order a reset and a build wrongly by that skew (a build read just after the reset may be revoked, or a read just before it may write at most 50 ids). Not measured; acceptable at the expected skew of milliseconds.
- Turning personalization on builds nothing; the first read after it builds inline (one on-demand slot). If production figures show many users flipping the switch, decide whether the settings call should warm the bucket.
- A reset does not clear `user_discovery_state.open_days`, `last_opened_at` or the daily-failure columns (they are not personal signals of ranking, and the daily run reads them); decide with the counsel review whether FR153's "discovered record" wording must also cover them.
- Closed by Story 15.10: the discovered write now compares `reset_at` (Story 15.9's entry "a read that finishes just before `resetPersonalization`").

## Deferred from: Story 15.10, web part (2026-12-27)

- The legal documents (`apps/web/content/legal/{terms,privacy}.{en,id}.md`) do not mention personalization. The panel, the reset and the personalized order are reachable only while the server switch is on (off by default, owner turns it on after the counsel review), so `Legal docs: no change` was recorded for the web part. The release that turns the switch on must add the Personalization Data text (FR149, FR153: what is used, the switch, the reset, what a reset keeps) to all four files and set `lastUpdated`.
- The toast "Personalisasi diatur ulang" is still `[ASSUMPTION]` in `EXPERIENCE.md` (not owner-confirmed); the same release should confirm it.
- The Playwright spec `e2e/personalization-settings.spec.ts` was not run (needs the auth storage state and a stack with the server switch on).

## Deferred from: code review of story-15-10-control-personalization-in-settings, round 2 (2026-12-26)

- `reset_at`, `inputs_changed_at` and the read's `now` are request-start times from Lambda clocks, taken before the transaction waits for the lock. A read or build that starts after the reset's `now` but before the reset commits, or on a Lambda with a faster clock, passes the guards and can refill the cleared discovered record or write a bucket. At most 50 ids per read. The owner chose the guard by `reset_at` against the request clock (2026-12-26); a database-clock or per-user counter comparison would be a new decision.
- A build that started before an off, and writes after the user turned personalization on again, passes `writeUserBucket` (setting on, `reset_at` null) although `inputs_changed_at` is later than its `generatedAt`. A read that passed its `personalizationOn` check can also add up to 50 ids to `discovered_ids` just after an off. Both are narrow races beyond the AD-64 rule 4 wording (it names the switch and `reset_at` only).
- `resetDiscoveryState` is a bare `UPDATE ... WHERE user_id` and relies on the caller having taken `lockUserDiscoveryState` (which inserts the row). The only caller does; a future caller that skips the lock would write nothing silently.

## Deferred from: slice review of C17, round 1 (2026-12-27)

- A Not interested mark whose insert is in flight when `resetPersonalization` deletes the marks commits after it and survives the reset (`not-interested-writers.ts` takes no lock and does not read `reset_at`; its `created_at` is the request time and can be earlier than `reset_at`). Same class as `FIND-261226-da0`; decide there whether `setNotInterested(true)` takes `lockUserDiscoveryState`.
- `updateUserSettings` has two field-to-column maps: the inline path in `resolvers.ts` (writes `null` into NOT NULL columns, `new Date()` for `updatedAt`) and `updateSettingsWithPersonalization` (skips `null`, request `now`). A client sending `hidePastEventsAfterDays: null` with `personalizationEnabled` is accepted, without it fails; the next settings field must be added twice. One shared builder would close it.
- `deleteUserBucket`, `deleteAllNotInterested` and `resetDiscoveryState` take a raw `Tx` and are safe only after `lockUserDiscoveryState`, but the `lib/discovery/index.ts` barrel exports them and the ratchets check only that the writer files are the writers, not who calls them. Unexport them or add a ratchet that only `personalization-controls.ts` imports them.
- A signed-in date continuation now spends a settings read and a discovered upsert on every scrolled page (pinned at 5 statements in `discovery.test.ts`, documented in 15.9 AC 14); the cost on the highest-traffic path is accepted but not on the board. Measure with the 15.5 figures.
- Tests cover one story's view: no test of a mark written after the setting went off or concurrently with a reset, and no `nextDiscoveryBatch` case after a reset or an off then on with the discovered record just cleared (the ranking "discovered below undiscovered" after a reset is covered only in `discovery-record.test.ts`).

## Deferred from: slice review of C17, round 2 (2026-12-27)

- The on-demand budget (30 minutes, 6 per Asia/Jakarta day, no exemption skips the cap) is shared by `nextDiscoveryBatch` with the inline first-read build, the refresh and the build after `resetPersonalization` or after personalization is turned back on. A batch spends its slot also when it returns `[]` or fails, so six batches (or retries of the mutation) in one day make every later build refused and the user gets date order with `stale`. Extends the Story 15.9 entry "second batch refused in practice": decide from production figures whether batches get their own interval or counter.
- A signed-in date continuation writes the whole `discovered_ids` array (up to 2,000 uuids) through `unnest / GROUP BY / LIMIT` on every scrolled page, even when every id is already in the record. Measure the row write with the 15.5 figures (same path as the round 1 entry on the settings read).
- The control arm (`personalized: false`) and date continuations also record `discovered_ids`, so the next build demotes events the user saw only there. Documented as deliberate in Story 15.9; revisit if the control arm is used to measure ranking.
- `Mutation.setNotInterested(true)` answers `false` and stores nothing for a soft-deleted event, while the reads resolve a merge loser to its winner; a client that holds a loser id must not treat `false` as success. Web batch: handle `false` as "not stored".

## Deferred from: code review of story-16-5-show-one-coming-soon-popup-and-record-interest, part B (2026-12-27)

- A stalled `setFeatureInterest` request leaves the popup switch disabled with no way out but a reload, because `graphqlClient` has no request timeout for any call (`use-feature-interest.ts`, `mutation.isPending`). Pre-existing client behaviour; a timeout belongs on the shared client.

## Deferred from: code review of story-16-5-show-one-coming-soon-popup-and-record-interest, part B round 2 (2026-12-27)

- Reopening the popup with a cached list shows the cached value as `ready` while the revalidation runs (`use-feature-interest.ts`: status is `loading` only for `isPending`), and a tap in that window runs `cancelQueries`, which cancels the revalidation and is not restarted. Another device's change to the same list stays unseen until the next opening (which refetches again). Narrow; a fix is `isFetching && isStale` as `loading` or `invalidateQueries` after `setQueryData`.
- The wrapper reads `idsRef` (feature id and surface) after the save answers, so a caller that changes `featureId` while a save is in flight would attribute the event to the new id. Not reachable with today's callers (one fixed id per mount); capture the ids before the `await` when a caller can change them.

## Deferred from: slice review of C20 (Story 16.5 part B), round 1 (2026-12-27)

- A save that fails on the client after the server stored it (abort, dropped response) leaves the switch on the old value; a retry answers `UNCHANGED` and the real `coming_soon_subscribed` is never sent (`use-feature-interest.ts` catch of `set`). Fix: invalidate `['feature-interests']` on failure when the user is unchanged.
- `restoreFocusRef` in `coming-soon-dialog.tsx` is set on every `onCheckedChange` and cleared only when a save ends; if the wrapper's `inFlight` guard drops the call it stays true and a later save end can pull focus to the switch. `privacy-content.tsx` holds a second copy of the same "give focus back after a disabled save" idea.
- `onCloseAutoFocus` returns after `opener.focus()` even when the opener cannot take focus (hidden, inert, disabled), so the `main` fallback never runs; check `document.activeElement` after the call.
- `toChange` maps an unknown `change` value to `UNCHANGED` silently (analytics stop on schema drift) and no test covers that branch; the `loadError` text can be present at mount, where a polite live region may not announce it.
- No browser-level a11y or popup scenario for the new dialog (`apps/web/e2e/a11y.spec.ts`, `responsive-popups.spec.ts`), no `token-contrast.test.ts` pair for the switch track (`bg-input`, unchecked) and no `apps/web/src/a11y` case for the wrapper's sign-in then dialog then focus-back path. Nothing mounts the popup until Story 16.8, so add them with its first caller.
- Privacy section 2 (usage analytics) does not name the three `coming_soon_*` events (feature id, surface, score, linked to the user by PostHog). Re-check the legal text when the first surface mounts the popup (Story 16.8).

## Deferred from: slice review of C20 (Story 16.5 part B), round 2 (2026-12-27)

- `use-feature-interest.ts` (`saveFailed` reset in an effect): on reopening after a failed save, the first commit still carries `status 'error'`, so the old error text is in the live region for one render; reset it at close or derive it from the opening.
- `use-feature-interest.ts` (catch, `enabledRef.current` false): a save that fails after the user closed the popup is swallowed with no sign to the user; decide whether a toast is wanted (also: the test "a save that fails after the dialog closed" cannot tell the two mechanisms apart because the reopen resets `saveFailed` anyway).
- `ComingSoon.tsx` (`idsRef` read after the await) and the `loadError` state with no retry control (the user must close and reopen; query retries keep `loading` for seconds first): small UX points for Story 16.8's first mount.
- `coming-soon-dialog.tsx` (`onCloseAutoFocus`): a `tabindex=-1` added to `main` stays if `main.focus()` is a no-op (no blur ever fires); the test covers only the success path.
- `packages/ui/src/a11y/coming-soon-support.tsx` writes its own label strings (`hintOff`, `loadError`) that differ from `apps/web/locales/en.json`; the a11y suites do not test the shipped words.
- `ComingSoon.tsx` (sign-out while `open` stays true in the parent): if the parent ignores `onOpenChange(false)` and another account signs in, the popup reopens with a second `coming_soon_opened`; the parent contract should say it must close.
- Privacy text: the retention line says the entry goes with "your account is deleted", but section 8 says there is no self-service account deletion; re-check the wording with the first surface (Story 16.8).

## Deferred from: quick-dev of fix-infinite-scroll-observer-entries (2026-12-27)

- source_spec: `_bmad-output/implementation-artifacts/spec-fix-infinite-scroll-observer-entries.md`
  summary: `useInfiniteScroll` loads again only when the observer reports a change, so a list can stall while its sentinel stays in range after a load (or after an intersection ignored mid-fetch).
  evidence: By code reading, not reproduced. The callback drops an intersection while `isFetchingNextPage` is true and the effect does not depend on it; `loadMoreBands` and `loadMoreMobileDay` in `WeeklyCalendarView.tsx` can reveal only local rows that do not push the sentinel out of range. Adding `isFetchingNextPage` to the dependencies alone would retry in a loop after a fetch error.

## Deferred from: code review of 11-39a-let-the-replay-gate-ab-a-second-call-change (2026-12-27)

- Console muting during the second call hides retry and wait messages from the paced caller for up to the 10-minute timeout (`extraction-replay-gate-run.ts`). Operator progress only.
- `plan` prints the request ceiling (660 for 22 posts and 6 runs) but does not compare it with the daily quota or estimate the number of days (`gate-plan.ts`).
- The recording keeps fingerprints, not the SHA of `--baseline-ref`; a long gate can drift when `origin/master` moves. Needs a recording-shape change.

## Deferred from: code review round 3 of 11-39a-let-the-replay-gate-ab-a-second-call-change (2026-12-27)

- A `--resume` that only repeats incomplete second calls rebuilds each post (image server, fetch, blur) although the second call needs the caption only (`extraction-replay-gate-run.ts`). Operator time only.
- The second-call `release` id is the main prompt hash plus 8-hex prefixes of `secondS` and `secondX`, and the `freezeId` duplicate guard does not refuse two candidates released on one day on different sets (`extraction-replay-gate-commands.ts`). The prefixes differ in practice.

## Deferred from: quick-dev of dedup-review-active-events-only (2026-12-27)

- source_spec: `_bmad-output/implementation-artifacts/spec-dedup-review-active-events-only.md`
  summary: A suggestion whose two events are both over stays `pending`: moderators still see it in their queue, and an open escalation issue for it stays open and holds a `skip_ids` slot.
  evidence: The AI review now leaves such pairs alone but writes nothing for them. Only `expire-stale-match-suggestions.ts` closes them and nothing runs it on a schedule. On 2026-12-27 the export of the oldest 10 pairs held 9 finished ones.
- source_spec: `_bmad-output/implementation-artifacts/spec-dedup-review-active-events-only.md`
  summary: A shadow escalation issue of a finished pair is not closed by live runs, even after the suggestion expires.
  evidence: A live run leaves shadow ids out of `skip_ids` and the export no longer returns a finished pair, so `settle` never sees its expiry. A run without `--exclude-shadow` closes it. Fixing it needs expired ids in the export report.

## Deferred from: code review of story-16-3-tell-clients-when-the-event-catalogue-has-changed (2026-12-27)

- The column test (`catalogue-version.columns.test.ts`) covers only the Scout fields, the default visibility leaves and the default order (readiness G1-5); visibility outside the field map (a post or account status, `posts.deleted_at`, a schedule-level soft delete) is not introspected, and the default-order check reads rendered SQL by regex. Whether AD-71 rule 5 needs more columns is a spine question for the owner.
- Nothing enforces that `EVENT_SEARCH_RULES_VERSION` is raised when matching or ordering changes without a data change; Stories 13.2 and 13.4 own the bump, a fingerprint ratchet over the condition builders is a candidate.
- The client contract of `Query.events.catalogueVersion` is not written down (Stories 16.9, 16.10): `null` should mean rebuild; store the version of the first page only. The read is an unindexed `sum(n)` on a public endpoint, so a stalled sweep lets the table grow with no alert; log the row count in the sweep.

## Deferred from: code review of story-16-3-tell-clients-when-the-event-catalogue-has-changed, round 3 (2026-12-27)

- The catalogue version follows data changes only: `hidePastEventsAfterDays` and the viewer's day in the default order move a list with no write, so a client holding the same version string can keep a passed event until the next write or the cache's one-day limit (AD-72). Whether the date bucket belongs in the version is a spine question (AD-71 rule 3; Stories 16.9, 16.10).
- The counter has no epoch: after a table that is emptied and recreated at `(0, 0)`, or a restore, the sum can return to a value a client holds; after a restore or `pg_upgrade` a transaction id can meet a leftover un-folded `xact_id`. AD-71 rule 8 accepts a bulk restore; an epoch in the base row is a spine change.
- The version read has no timeout of its own and sits on the single `max: 1` connection before the search; the triggers are measured for one extraction write only, with no bulk case (backfill, pin repair, `mergeEvents`, cascade delete).
- Minor: `xactId` typed `bigint({ mode: 'number' })`; `has_function_privilege` tested for `public` only (not `anon`, `authenticated`, `service_role`); the ordering test matches SQL text by regex; no test asks for `catalogueVersion` through an alias, a fragment or with `totalCount`.

## Deferred from: Story 17.1 (2026-12-27)

- The hot path trusts the flag, not the consent table: a future writer that sets `personalization_enabled` outside the one transaction function would bypass the consent. The single-writer ratchet (`user-consents-single-writer.ratchet.test.ts`) is the guard; if a second writer is ever needed, add a read of `user_consents` to `isPersonalizationOnFor`.
- `PERSONALIZATION` consent stays active across a new legal version by design (accepting a version changes no choice); if counsel requires re-consent after a material change, a version bump would have to withdraw it, and Story 17.1a's screen would have to show the optional box again.
- The status read and the accept use the request clock (`accepted_at`, `withdrawn_at`); two API Lambdas with a skew can order a withdrawal a few milliseconds before the acceptance it ends. No CHECK forbids it on purpose.
- `acceptConsent(personalization: true)` is accepted while the server switch is off (nothing is built); decide with Story 17.1a whether the API should also refuse it, once the web hides the box with the switch off.

## Deferred from: code review of story-17-1-require-consent-on-a-screen-after-the-first-sign-in (2026-12-27)

- The single-writer ratchet of `user_consents` is a text scan: `.set(variable)` and files under `lib/test-support/` pass it.
- "One active `PERSONALIZATION` row per user" is held by the discovery lock and a `NOT EXISTS`, not by an index.
- `apps/web/fix-codegen.js` removes the duplicate `UpdateUserSettingsInput` by matching its first field; a new field sorting before `adultConfirmed` would break the match.
- A soft-deleted user with a live session can still write a consent row (same as other mutations).

## Deferred from: code review of story-15-10-control-personalization-in-settings, web part (2026-12-27)

- After the switch goes off or after a reset, `resetDiscoveryClientState` empties the pinned list and the `['discovery']` queries of the tab that made the change only (the store is in memory). A second tab of the same browser keeps showing the old personal order until it reloads or the user signs out. This follows from the design of Story 15.7's in-memory store; a `BroadcastChannel` or a refetch of `getMySettings` on focus would fix it (`FIND-261227-zew`).

## Deferred from: code review of story-15-10-control-personalization-in-settings, web part, round 2 (2026-12-28)

- A save or reset in flight while the session changes resumes in the new visit: `resetDiscoveryClientState` clears the new visit's pinned list and `setQueryData` writes into a settings key without a user id; Story 15.8 flows compare `visitGeneration()`, `use-personalization-controls.ts` does not.
- The panel is mounted conditionally; a failed or `personalizationAvailable: false` refetch of `getMySettings` during a save or reset replaces the page or removes the panel, losing focus and the blocking loader mid-work.
- A reset whose answer is lost after the server applied it shows "Could not save" and leaves the client list unchanged until the next read.
- Before the server switch is turned on: add the Personalization Data text (FR149, FR153) to `apps/web/content/legal/{terms,privacy}.{en,id}.md`, and reconcile the default of `personalization_enabled`: the spine (AD-68 amended, AD-76) says `false`, the column, the story and the web fallback say `true`; owner answer 2026-12-28: keep `true` until Epic 17.

## Deferred from: slice review C17 (round 1) (2026-12-28)

Full list with file:line in `slice-ledgers/C17-review-1.md`, section Deferred. Summary: analytics `position` drifts after a dismissal; Undo after a refresh that dropped the id; continuation offset with a dismissal in flight; empty state without a sentinel after a zero-card page; refresh "changed" check during a dismissal; a save in flight when a reset finishes; arm freeze on the 3 s settings timeout; detail Next/Previous after Not interested without going back; two "list behind me" predicates and a heavy passive reader on every detail page; import-time store subscription; card dots geometry, bare `z-30` and the shared list view skeleton and wrapper; `brand` item flag; duplicated switch/dialog logic in the Privacy panels; global touchmove and overscroll style; `Infinity` cache keys; identical card-dots names; Discover/Discovery wording; story 15.8 task 11.2 and e2e a11y specs not extended; legal note for `discovery_card_impression`.

## Deferred from: slice review C17 (round 2) (2026-12-28)

Full list with file:line in `slice-ledgers/C17-review-2.md`, section Deferred. Summary: an anonymous request in flight at the first sign-in can re-pin the store as anonymous; the "all loaded cards dismissed" effect never retries after a failed or stale fetch; the focus slot after Undo indexes pinned ids, not rendered cards; a favorite toggle racing an in-flight page; a queued save dropped on a same-account `clear()`; an error toast after a reversed save; the title-row count with an unloaded dismissed id; `dismissedIds` lost by the first pin; impressions and visit day not keyed by viewer; a viewer timezone that changes after settling; a refresh that settles after the page was left; pull gesture cancelled by an upward jitter while idle; no browser, keyboard or screen-reader coverage of the new overlays and the Privacy panel; "personalization off" gate simulated only with `source: DATE`.

## Deferred from: Story 17.1a (2026-12-28)

- Server-side enforcement of the terms is still the backlog row `FIND-261227-s2r`: a client that skips the screen can still call every other mutation.
- The gate asks once per page load; a user who keeps a tab open across a legal version change sees the screen at the next page load only.
- The screen is not in `design-artifacts/` yet (EXPERIENCE.md, DESIGN.md): the next `bmad-ux` run records it.
- Closed by Story 17.1a: the web fallback of `personalizationEnabled` is `false` (the "reconcile the default" item of the story-15-10 round 2 section) and the Personalization Data text is in the four legal files. Decided with 17.1a: the API still accepts `acceptConsent(personalization: true)` while the server switch is off (nothing is built then); the web never draws the box in that case.
- The optional box waits for `getMySettings`; while that read is pending the screen draws the group invisibly at its real height and "Continue" waits (at most 3 s), so a screen whose settings read fails or says "not available" shows a gap of that height until the answer (or the 3 s) ends the wait. (Follow-up round: no longer a blank placeholder.)

## Deferred from: quick-dev of extraction-requeue (2026-12-28)

- source_spec: `_bmad-output/implementation-artifacts/spec-extraction-requeue.md`
  summary: Events written by a Claude re-read (queue or on request) get no post-extraction call, so they lack location keywords, core event name, activity type, registration audience, participation mode and tiers.
  evidence: `lib/moderation-bridge/reextract/run.ts` builds the preview straight from the payload; only `generate-reextraction-preview.ts` and `process-ai-job.ts` make that call. Existing bridge behaviour, now also reaching posts that never had events.
- source_spec: `_bmad-output/implementation-artifacts/spec-extraction-requeue.md`
  summary: A passing fault between the reruns of a cut-off answer replaces the recorded reason, so the next request drops back to the small cap, and a post whose last failure is that fault is requeued daily instead of reaching the Claude queue.
  evidence: `usesLargeOutputCap` reads only the last recorded reason and the attempt count; bounded by 5 attempts a day and the 14 day window.
- source_spec: `_bmad-output/implementation-artifacts/spec-extraction-requeue.md`
  summary: A post given up with `invalid_credential` is counted in the warning email but never requeued, so fixing the key alone does not process it.
  evidence: `get-users-with-stale-queued-posts.ts` counts the reason, `REQUEUE_TRANSIENT_SITUATIONS` does not hold it. Rare: a rejected key usually ends as `rate_limited` in the key loop.

## Deferred from: Story 17.2 (2026-12-29)

- A different account signing in through another tab without a `SIGNED_OUT` in this tab (`forgetOtherAccount`) is identified with `posthog.identify(newId)` while the old identity is still stored; it needs a reset or an alias decision before `identify`. Not one of the three sign-out paths. Register as a finding (`impact: compliance, effort: s`, touches `web:auth`, `pkg:analytics`).
- A "was identified" guard so that a `SIGNED_OUT` for a browser with no session does not rotate an anonymous visitor's id (needs a flag kept in step with `identify`; harmless today).
- Analytics before the Terms are accepted (identify, session replay and autocapture for a signed-in user, and for signed-out visitors): as built, owner decision 2026-12-28; row `FIND-261227-9k2`.
- Deleting what PostHog already recorded for an account on account deletion: not part of this story.
- Resolved 2026-12-30 (FIND-261227-9k2): a banner asks before PostHog starts.

## Deferred from: code review of 17-2-reset-analytics-on-sign-out (2026-12-29)

- A session that expired while the browser was closed arrives as `INITIAL_SESSION` with no session, not `SIGNED_OUT`, so the PostHog identity of that account stays on the browser; the Privacy sentence says "When you sign out", so it does not promise it, but a reset on a stored-identity-without-session start would close it. Out of the three sign-out paths of Story 17.2.

## Deferred from: code review of story-16-6-save-scout-filters-for-the-account (2026-12-29)

- `MAX_SCOUT_FILTERS_FREE_USER` set to `0` or a non-number in the repository variable deploys fine, and `parsePositiveInt` then throws at runtime on `myScoutFilters`, create and restore. No deploy-time check; the same pattern as the other numeric settings. A check in the CDK stack or the deploy step would cover all of them.

## Deferred from: slice review C22 (round 1) (2026-12-29)

- Test quality in `apps/backend/src/schema/scout.test.ts`: the subtests share state (a later one reads `rowsOf(userA)[0]` or assumes three active filters left by an earlier one), so a single subtest or a reorder fails misleadingly; the unknown-enum check at line 277 (`!code?.startsWith?.('SCOUT')`) passes for any error code (the `data === undefined` and zero-row checks carry the proof); the exact statement counts (6/7, 5, 6) include BEGIN and COMMIT. The sweep test's exact counts assume no other 2020-dated deleted rows in a shared database.
- `apps/backend/src/schema/resolvers.ts` (`scoutFilterNulIssues`): only U+0000 is refused up front; a lone UTF-16 surrogate in the keyword or label may reach the driver and answers the generic `INTERNAL_SERVER_ERROR` instead of `BAD_USER_INPUT`. Nothing is written or leaked.
- `apps/backend/src/lib/scout/delete-expired-scout-filters.ts`: the batch loop has no time budget, so a very large backlog could run into the Lambda timeout and skip the count log. Self-healing on the next run; the same pattern as `deleteExpiredEventViews`.
- Dead story text: Completion Status line of the story file still says "Status review" while the header says `done`; the File List omits `backlog.yaml`, `deferred-work.md`, the ledger and the decisions file.

## Deferred from: Story 16.8 (2026-12-29)

- Adopt the core `ChoiceChips` primitive (`packages/ui/src/core/choice-chips.tsx`) in `FilterHub`'s category and type chips (and consider `MultiSelect`), so the app has one chip implementation instead of three. Not done in 16.8 on purpose: `FilterHub` is covered by prototype-parity gates and is outside the story's scope.
- Dark theme: the `ring` token equals the yellow `brand` fill, so a focus ring drawn directly on a yellow control without a page-coloured offset would be invisible. Every current control uses `ring-offset-2` (so the ring is read against the page), and `token-contrast.test.ts` pins the `ring` on `brand` pair for the light theme only. Any future yellow control without an offset needs a different ring colour.

## Deferred from: code review of story 16-8-create-and-edit-a-filter, round 2 (2026-12-29)

- `createScoutFilter` is not idempotent after an ambiguous failure (a network error after the server committed): Save stays live with the generic sentence and a retry can create a second filter and use up the free cap. Needs a client request key or a list re-check before a retry; an API-side decision (Story 16.6 contract), not a 16.8 patch.
- The Terms of Service say a free account keeps "at most three" Scout filters (both languages) while the cap is the server setting `MAX_SCOUT_FILTERS_FREE_USER` and the web never holds the number. If the setting changes the Terms are wrong; no test ties them together.

## Deferred from: slice review C22 (round 1, Story 16.8 web) (2026-12-29)

- Unreadable stored filters (unknown `time` or place kind after a deploy skew, a picked place without label or coordinates) are left out of the list and only counted in `unreadableCount`, but the server still counts them toward the free cap; the user cannot open, edit or delete them from the web. Story 16.10 owns the list and should show a delete-only row for them.
- An open editor survives a sign-out: Save then gets `UNAUTHENTICATED`, which `readScoutFilterError` maps to the generic sentence for good. Close the sheet or say "sign in".
- `LOCATION_NOT_FOUND` server issue stays until the draft is edited, even when the refetch shows the saved place exists (race or replica lag); two reasons can stack and the status line shows only the first.
- The keyword input has no `maxLength` or paste guard; `validateScoutFilterParts` spreads the whole string on every render (a multi-MB paste is slow).
- Nits: `safeLabel` catch and fallback are dead with next-intl (a missing key returns the key path); `aria-invalid` on a `<button>` is not in the WAI-ARIA 1.2 role list; a problem text can be reached three ways (inline paragraph, status line, `aria-describedby`); `RADIUS_OUT_OF_RANGE` text hard-codes 1 and 50 km.

## Deferred from: Story 17.3 (2026-12-29)

- A web message for the refusals: the extraction components show "AI failed to extract any events from this post" for `RATE_LIMITED` (`ai-assisted-correction-trigger.tsx` falls through to its default) and the correction dialog shows its generic error toast for the thrown `RATE_LIMITED`. Add a message in English and Indonesian for both (`AiAssistedCorrection` and the correction dialog namespaces). Board row `FIND-261229-hh7`.
- The per-widget domain list for `frame-ancestors` (owner D6, after the launch): board row `FIND-261229-v5f` (child of `BUG-261204-h1g`); it needs a call to the API from the live middleware or a route handler, registered embed domains and a decision for widgets with no registered domain.
- Counting only accepted corrections, or environment-tunable caps, if production shows legitimate users hitting 10 corrections or 5 extractions a day. Board row `FIND-261229-jed`.
- A user id in a `user-limit:` key stays in the table until the 2-day prune; account deletion (today by email request) does not delete these rows. Folded into `IDEA-261227-pej` (self-service account deletion and export).
- The limiter-error test cases of the two caps use an invalid user id (the helper throws before any query) rather than a stub that makes the database fail; `takeFixedWindowSlot` has no test seam for a database error.

## Deferred from: Story 17.4 capacity check (2026-12-29)

- The anonymous Discovery read misses its 500 ms budget under load: p95 519 ms at 20 requests in flight and 1.2 s at 50, about 45 reads a second (`docs/infrastructure/10-capacity-and-plan-limits.md`). Likely the database pooler or CPU, not proven. Not needed for a launch of about 100 people.
- No AWS budget alarm, no alarm on Lambda throttles, dead-letter queues, API errors or latency, and no uptime check: nothing tells the owner that costs rise or that the API is down.


## Deferred from: code review of story-13-1 part A (2026-12-29)

- Group left ACTIVE with a dead anchor, stale window or one member after a merge or soft delete outside the merge path (merge role cannot write `event_groups`; accepted by the story).
- An event past the daily cap, or with no day row or unsettled country, is never re-evaluated; the retry belongs to the Story 13.3 backfill.
- An event that attaches to an existing group never raises its review state.


## Deferred from: code review of story-13-1 part A, round 2 (2026-12-29)

- A merged-away or deleted ACTIVITY anchor stays in `anchor_event_id`; the winner then opens a second ACTIVITY group; a series left with one member keeps a stale window used for later links (anchor case not recorded in the story; add to the Story 13.3 repair list).
- Unsettled, capped, no-day-row and activity events without a main event yet are marked or left unevaluated and never retried; cross-account SQL sees only events with a stored `series_key`; `series_key` and the window are not refreshed on name or schedule change (Story 13.3 backfill).
- The same-group guard leaves an already pending `mid` suggestion for two siblings in the dedup queue.
- `moderatorEventGroups` offset cursor skips groups while a moderator reviews with `needsReview` (part B).
- Small: NBSP around the dash, edition markers `5th`/`#5`/`ke 5`/`2026/27`, evidence `organizerName` and `sameAccount` basis, invalid-JSON `location_details` aborting the evidence page, ingestion hook awaited with no lock timeout, migration 0120 (`0120_event_groups`) `ADD COLUMN` without `IF NOT EXISTS`, regex-scan ratchet limits.
## Deferred from: slice review C23 (round 1, Story 16.9) (2026-12-29)

- An ID block after the first sends `id notIn <every held id>`, growing by up to 1,000 per block (block 6: 5,000 ids), with no cap and no test against the server's GraphQL limits (`use-scout-list-pages.ts`, `scout-list-requests.ts`). Decide a block cap.
- Cold start with an expired or switched session: no `SIGNED_OUT`, so the previous account's device entry (with its user id) stays until the Scout page is opened; the Privacy text says it is removed on sign-out. Needs a check at provider start or a TTL.
- Story 16.10 screen states: a failed or offline check on a fresh mount shows no cards although a valid held list exists; after the empty-slice bound the hook says `ready`, `events: []`, `hasNextPage: true`.
- A background check refreshes the device position through `captureExplicit()`, which also updates the shared viewer-location store that Discover reads; the Privacy text does not name it. Owner call.
- Low: the warmed query entry is not removed if a swap throws and old versions stay until `gcTime`; the clock-back rule differs between `canCheckScoutList` and `shouldRefreshDevicePosition`; `day` comes from an earlier `now` than the request conditions (one spurious `OTHER_DAY` across midnight); `setAnchorEventId(null)` runs on a one-minute short-circuit; `scout-list-test-harness.tsx` is production source by name.

## Deferred from: Story 16.10 (code review round 2) (2026-12-30)

- A failed or pending saved-places read blocks the Scout list (and the skeleton waits) even when no filter uses a saved place; wait only when some filter is `SAVED_LOCATION` (`scout-content.tsx`).
- Small Scout page items: `restoreCap` English text has no plural at a cap of 1; `ScoutFilterRow` `labels.delete` is optional in the type; one `<section aria-labelledby>` per day group makes many landmarks; the focus-rescue effect on `[rows]` can move focus later; the skeleton shows for ever if the viewer zone never settles; weak assertions in `scout-content.list.test.tsx`; Terms files carry only a new `lastUpdated`; duplicate event ids in one group are not checked.

## Deferred from: Story 16.10 (code review round 3) (2026-12-30)

- A held Scout list is ordered by the server for the viewer's day at search time while the page regroups against the current day at the next render: a page left open across midnight, or a later ID block read after midnight, can show a second "Still running" group mid-list or "Today" over a row the server ordered as tomorrow (`scout-content.tsx`, `event-day-groups.ts`, `use-scout-list.ts`). By design of 16.9; a rebuild at the day change is an owner call.
- Rare SQL and domain differences in the running-events key, none reachable with today's flags: an event with no `is_display` row; a flagged dummy row spanning days counted as running; equal start stamps with different end dates break differently in `s8`, `s2` and the JS sort; "ends today" for an event whose end time has passed (`event-sort-day.ts`, `event-list-conditions.ts`).
- Small Scout items: no year in "Still running · ends 5 Jan"; bare locale code in `Intl` calls; same name "Add a filter" for desktop slots and the add button; one landmark per day group; `confirmFavorite` without the server count; background refetch errors turned into success; dead try/catch in `buildEnumLabels`; Undo of an unreadable filter restores a still-unreadable row; `scout-test-support.tsx` in the production route folder; link ratchet regex gaps; translations test does not check key use or placeholders; "12:00 AM" for an all-day `startTimeOnly` event; `restoreCap` plural.
## Deferred from: quick batch toggle, related-card words, quota link (2026-12-30)

- source_spec: `_bmad-output/implementation-artifacts/spec-quick-batch-toggle-related-status-quota-link.md`
  summary: The repeat icon on list and calendar cards has an English accessible name and tooltip ("Repeats on …") on `/id`.
  evidence: no file under `apps/web/src` passes `repeatBadgeAriaLabel` except the related-card labels in `mapper.ts`; `EventCardMediaPrimitives.tsx` falls back to English. (BUG-261230-7xe)
- source_spec: `_bmad-output/implementation-artifacts/spec-quick-batch-toggle-related-status-quota-link.md`
  summary: The `EventCard` status words are mapped to card labels by hand on each surface; a shared hook would stop the next surface from missing them.
  evidence: the same block in `home-content.tsx`, the feed, favorites, archive, history, post and account pages, and `mapper.ts`. (FIND-261230-d0l)


## Deferred from: bmad-quick-dev discovery rotation review (2026-12-30)

- source_spec: `_bmad-output/implementation-artifacts/spec-discovery-rotation.md`
  summary: Drop the index `discovery_buckets_one_anonymous_idx` in a later release, before any second `area_key` is written.
  evidence: migration 0119 keeps it because the previous API writes the shared row with `ON CONFLICT ((1))`; while it exists, a shared row of a second area cannot be inserted. Drop it only when no deployed or rollback-target API uses that statement. (IDEA-261230-ig4)

- source_spec: `_bmad-output/implementation-artifacts/spec-discovery-rotation.md`
  summary: Make the suite pass on a Windows checkout and stop two order- or timing-dependent tests from failing on their own.
  evidence: about 56 backend, web and infrastructure tests fail only locally (CRLF reads, backslash paths, machine time zone, `BYOK_KMS_KEY_ID` from `.env`, database clock ahead of Node's); the `EventDetailWrapper` "without list context" test counts header buttons before the event has loaded; one backend run left one `brightdata` row in `scraper_provider_usage` (writer not found).

## Deferred from: launch checks (2026-12-30)

- The data ingestion dead-letter queue keeps a message for 1 day from its first enqueue and no alarm watches its depth, so a failed post is dropped without notice. Alarm on depth above 0. Do not raise the retention: 1 day is the owner's privacy decision (Story 12.8 AC 6, a message can carry a phone number).
- Amazon SES is in the sandbox (200 a day, verified recipients only) and the domain identity is `FAILED`. The system-error alert address is verified; the quota warning email to a user, and a moderator mail to an unverified address, do not arrive. Fix the domain records and request production access.

- After the deploy of the two launch fixes: confirm that one real push arrives, and re-extract the posts lost to an end date before the start. (2026-12-30: deployed and the posts restored; the push is still unconfirmed.)
- An end date that is not a real `YYYY-MM-DD` day (unpadded, with a time, or 30 February) still reaches the insert, where it fails the post or slips past the repair; the schema accepts any string. Pre-existing; not seen in logs.
- The correction extraction (`process-manual-extraction-job.ts`) does not repair an end date before the start, so the user gets a proposal that `validateCorrectionConsistency` rejects.

## Deferred from: bmad-code-review Story 13.1 part A, round 3 (2026-12-30)

- source_spec: `_bmad-output/implementation-artifacts/13-1-add-event-groups-with-detectors-behind-switches-and-moderator-review-actions.md`
  summary: Event-group repair and retry work for Story 13.3 (backfill) or part B: events left unevaluated or marked evaluated are never re-driven; a group keeps a stale window, a dead anchor or one member after a merge or soft delete; the same-account candidate query cuts at 200 rows by date distance with no key filter, so a prolific account can miss its sibling; no unique index stops two ACTIVE ACTIVITY groups on one anchor; a one-sided missing place lets two same-day same-title events of one account form a series (which then blocks their automatic merge); `series_key` is written once and not refreshed; a group counts toward the daily cap even when dissolved; `sameAccount` in the bridge evidence is relative to the first member by random id.
  evidence: `detect-event-groups.ts` (`fetchCandidates` limit, `markEventEvaluated` for every non-off reason), `event-group-writer.ts` (`releaseMembershipForMerge`, cap count), `event-group-detectors.ts` (`samePlace`, `bothPlacesMissing`), `read-event-groups.ts` (`sameAccount`). Off by default; no switch is on.

## Deferred from: deploy of Story 13.1 part A (2026-12-30)

- The API Lambda environment is about 100 bytes under Lambda's 4096-byte limit: the deploy failed at 4151 with four new variables. Nothing checks the size before CloudFormation does, so the next added variable can fail a production deploy. Move secrets or long values out of the environment, or add a test that fails when the API Lambda's variables grow.

## Deferred from: bmad-code-review Story 13.1 part B, round 4 (2026-12-30)

- source_spec: `_bmad-output/implementation-artifacts/13-1-add-event-groups-with-detectors-behind-switches-and-moderator-review-actions.md`
  summary: `Query.moderatorEventGroups` pages by an offset cursor ordered `createdAt DESC, id ASC`; a group created by a detector or dissolved by another moderator while the moderator pages can repeat or be skipped between pages. The web screen uses no `needsReview` filter, so its own actions do not cause it; back to page 1 recovers. A keyset cursor on (`createdAt`, `id`) would fix it.
  evidence: `apps/backend/src/lib/event-groups/read-event-groups.ts`, `apps/web/src/app/[locale]/moderator/tools/event-groups-hooks.ts`. Web-only batch, no backend change allowed.

## Deferred from: bmad-code-review Story 13.1 part B, round 2 (2026-12-30)

- source_spec: `_bmad-output/implementation-artifacts/13-1-add-event-groups-with-detectors-behind-switches-and-moderator-review-actions.md`
  summary: Low, cosmetic items of the Event groups tab: pagination meta shows the earlier page's values after the last row of a later page is dissolved; `formatDay` shows a raw string for a datetime or month value; a rename that trims to the same name returns with no message; client name counting does not mirror server normalisation; event hrefs do not URL-encode the slug; fixed `id` on the members heading; `event-groups-mock-state.ts` imports `vitest` under `src/a11y/`. (The second history entry on a tab change was fixed in the extra follow-up round of part B: one `useQueryStates` update.)
  evidence: `apps/web/src/app/[locale]/moderator/tools/event-groups-*.ts(x)`, `apps/web/src/a11y/event-groups-mock-state.ts`. None breaks AC 16 or loses data.

## Deferred from: mobile filter drawer layering fix (2026-12-30)

- source_spec: `_bmad-output/implementation-artifacts/spec-mobile-filter-drawer-under-tab-bar.md`
  summary: The sticky header card (`z-10`) and the ambient banner (`z-20`) use bare Local-tier classes without owning an `isolate`, which AD-33 does not allow; the ratchet only catches raw `z-40` and `z-50`.
  evidence: `packages/ui/src/core/app-header.tsx`, `packages/ui/src/core/app-shell/AppShell.tsx` (banner wrapper). A related cosmetic edge: with a short drawer open the user menu's backdrop (`z-chrome`) does not dim the raised header.

## Deferred from: bmad-code-review Story 13.1 part B, round 3 (2026-12-30)

- source_spec: `_bmad-output/implementation-artifacts/13-1-add-event-groups-with-detectors-behind-switches-and-moderator-review-actions.md`
  summary: Low items of the Event groups tab: browser Back from an open group leaves the page (nuqs `history: 'replace'`); a wasted detail refetch and a double list fetch after Dissolve; the rename input stays editable during an action and a second Confirm click closes the dissolve dialog; unchanged rename gives no message; member links are not 44 px targets; the e2e scenario takes the first dialog.
  evidence: `apps/web/src/app/[locale]/moderator/tools/event-groups-content.tsx`, `event-groups-members.tsx`, `apps/web/e2e/responsive-popups.spec.ts`. None breaks AC 16 or loses data.

## Deferred from: bmad-code-review Story 16.12 (2026-12-31)

- source_spec: `_bmad-output/implementation-artifacts/16-12-put-scout-in-the-navigation-and-give-the-feed-to-moderators.md`
  summary: Pre-existing gaps of `useRequireModerator` that the new `/feed` gate now exposes: a moderator whose first `me` read fails (network blip, 5xx) with no cached role is sent to Discovery by `router.replace('/')`; an offline signed-in visitor (the `me` query is paused, status stays `pending`) sees the `RouteLoader` with no message. Also stale text in `design-artifacts/UX-festgrid-run-1/EXPERIENCE.md` (rail tier section: "no manual collapse/expand control", a 768-1279 rail) that contradicts the shipped sidebar.
  evidence: `apps/web/src/features/auth/use-require-moderator.ts` (not in the diff), `design-artifacts/UX-festgrid-run-1/EXPERIENCE.md`. None breaks an AC of 16.12.

## Deferred from: bmad-code-review Story 16.12, round 3 (2026-12-31)

- source_spec: `_bmad-output/implementation-artifacts/16-12-put-scout-in-the-navigation-and-give-the-feed-to-moderators.md`
  summary: Residual gaps of the `/feed` and `/scout` route ratchet and weak assertions in the new tests: `routeLink` misses a template with a variable before the locale (`${origin}/${locale}/feed`), a `new URL('feed', base)` without a leading slash and concatenated routes; the scan covers `.ts/.tsx/.js/.mjs` in five roots only (not `apps/web/locales`, `next.config.ts`, `.json`); the scanned-file floor is one combined count; `feed-gate.test.tsx` asserts `mockRequest` not called although `FeedContent` and the generated hooks are mocked (the real proof is `mockFeedMounted`); `wcag-screen-reader.test.tsx` asserts `has(log, 'link, feed')` is false (lower case, cannot fail); `feed.spec.ts` skips silently when only the old `E2E_AUTH_STORAGE_STATE` is set. No such link exists today.
  evidence: `apps/web/src/features/scout/scout-card-mapping.ratchet.test.ts`, `apps/web/src/app/[locale]/feed/feed-gate.test.tsx`, `packages/ui/src/a11y/wcag-screen-reader.test.tsx`, `apps/web/e2e/feed.spec.ts`. None breaks an AC of 16.12.

## Deferred from: production verification of the port refactor (2027-01-01)

- summary: A second (post-extraction) call that times out is not retried and the fields are never filled later: the event keeps no core event name, activity type, registration audience, participation mode or location keywords.
  evidence: Prod AI processor logs from 2026-12-22 to 2027-01-01: 1,055 second calls, 7 with failed naming, every logged failure a `TimeoutError` (`POST_EXTRACTION_CALL_TIMEOUT_MS`, 20 s). Extraction itself still succeeds, so nothing flags the row. The same gap for Claude re-reads is a separate item above.


## Deferred from: sample data in tracked files (2027-01-01)

- summary: Tracked files still hold real social post links, some with raw scraper output and real account or event names, against the rule that such data stays out of this public repository. Replace them with made-up placeholders, and add a check that keeps new ones out.
  evidence: Count on `master` at 909ca508e with `git grep` for post-link patterns: 47 files outside tests and fixtures hold 244 distinct links, 30 of those files being raw vendor output or reference posts. 57 test and fixture files hold links too, partly made up. Names written without a link are not counted. Removing the data from the tree does not remove it from git history.
