# Story 17.3: Harden what a technical audience will probe

## Story Details

- Epic: 17 (Public Launch Readiness)
- Story ID: 17.3
- Story key: `17-3-harden-what-a-technical-audience-will-probe`
- Status: done
- Process tier: Light
- Scope: **API and the web's response headers; no screen.** Four fixes: `frame-ancestors 'self'` on every page except the widget (`apps/web/next.config.ts`, delete the dead `apps/web/middleware.ts`); a "Not interested" mark cannot survive a reset (`apps/backend/src/lib/discovery/not-interested-writers.ts`); a per-user cap on `extractEventDataFromUrl` (5 in 24 hours); a per-user cap on `submitCorrection` (10 in 24 hours). Moderators are exempt from both caps. No GraphQL schema change, no database migration, no `packages/domain` change, no locale key, no analytics event.
- Depends on: none. Stories 17.1, 17.1a and 17.2 are merged and deployed (build on `master` as it is). The merge-after-17.1 condition of `epics.md` ("Order") is met (owner, 2026-12-27).
- Decisions file: `_bmad-output/specs/ritual-session-orchestrator/decisions/p-17.2.md`, sections "For every story in this batch" and "Story 17.3" (tracked source; the batch's disposable extract is not cited). The owner approved the readiness decisions D1 to D9 of Epic 17 (2026-12-27); D5, D6 and D7 are this story.
- Working branch: `claude/p-17.2` is the batch branch of the pipeline run (stories 17.2 and 17.3); no `-preview` branch: nothing the web renders changes (`CLAUDE.md` section 7). No `--merge`: the root session may merge the code pull request once CI is green and the review is clean (owner, 2026-12-27).
- Backlog board: `CC-261227-6ji` already lists this story key. The three rows the acceptance criteria name (`BUG-261204-h1g`, `FIND-261227-p1c`, `FIND-261227-3mh`) were **promoted to this story at creation (owner, 2026-12-29)**, each with a child row for the part this story does not cover (`FIND-261229-v5f`, `FIND-261229-nu3`, `FIND-261229-tc6`); see "Backlog board" in Dev Notes.
- Launch pressure: public launch go or no-go is 2026-12-30. Keep to the acceptance criteria; register anything further on the backlog (owner, 2026-12-29).

## Story

As the owner,
I want the known weak points closed,
so that a developer audience cannot misuse them.

## Acceptance Criteria

Source: `epics.md` "Story 17.3" (four criteria, spelled out and numbered here), `epic-17-readiness.md` (G1-10, G1-11, G1-12; decisions D5, D6, D7), `backlog/BUG-261204-h1g-widget-frame-ancestors-never-active.md`, `deferred-work.md` ("Deferred from: slice review of C17, round 1", first item), the decisions file.

### Part A: `frame-ancestors` (`BUG-261204-h1g`, D6)

1. **Every page but the widget sends `frame-ancestors 'self'`.** A response for any path that is not the embeddable widget route (`/{locale}/widget/{id}`, for every locale of `routing.locales`) carries a `Content-Security-Policy` header whose directives include `frame-ancestors 'self'`. This covers the home page, `/login`, `/terms`, `/privacy`, `/go/{id}`, `/{locale}/link-warning/{id}`, the settings pages (the widget **settings** page `/{locale}/settings/widgets` is not the widget route and gets the header), `/api/graphql` and `/auth/callback`. Static assets under `/_next/` are left out (nothing there is a page).
2. **The event route keeps working.** `/{locale}/events/{slug}` still sends the directives of Story 3.7d (`script-src`, `frame-src`, `child-src`, `img-src`, `connect-src`, byte for byte) and now also `frame-ancestors 'self'`. The Instagram embed e2e spec (`event-details-instagram-csp.spec.ts`) stays green. A response never loses `frame-ancestors` because two header rules matched the same path (see Dev Notes, "Header rules").
3. **The widget stays embeddable.** `/{locale}/widget/{id}` sends no `frame-ancestors` and no `X-Frame-Options`, exactly as today (the per-widget domain list comes after the launch; owner D6). The widget page, read today, links to no other page, so nothing inside the iframe navigates to a page that would now refuse to be framed by a third-party parent; the dev re-reads `widget/[id]/page.tsx` and records that in the Completion Notes.
4. **The dead middleware file is gone, not moved.** `apps/web/middleware.ts` (the Story 6.7a file Next never loads; it reads an undeclared variable and would block every embed) is deleted. Nothing is added to `apps/web/src/middleware.ts` for this story. The stale sentence in the `next.config.ts` comment ("set dynamically per-request in middleware.ts") is rewritten to say what is true. The build's middleware manifest still lists only the `src` file, and `middleware.test.ts` (it imports `./middleware` from `src`) is unchanged and green.
5. **Tested.** A unit test of the exported `headers()` result and a Playwright spec against a running app prove ACs 1 to 3 (Testing Requirements, items 1 to 3). A row on the board keeps the per-widget list open (Dev Notes, "Backlog board").

### Part B: a "Not interested" mark cannot survive a reset (`FIND-261227-p1c`, first finding)

6. **The writer takes the user's discovery lock.** `setNotInterested({ value: true })` in `not-interested-writers.ts` runs in one `db.transaction`: `lockUserDiscoveryState(tx, userId)` first (the lock the bucket writer and `resetPersonalization` take), then the existing single insert statement on `tx`. A reset that is running makes the insert wait; an insert in flight makes the reset wait, so the reset's `DELETE FROM event_not_interested` sees every committed mark.
7. **A mark older than the reset is refused.** After the lock, when the state row's `resetAt` is later than the call's `now`, the writer writes nothing and returns `false` (the same rule as `writeUserBucket`: `state.resetAt > generatedAt` gives `REVOKED`). A mark whose `now` is later than or equal to `resetAt` is written as today. The doc comment of the function says that `false` now also means "a reset happened after this request started" (the web already treats `false` as "not stored", deferred item of C17 round 2).
8. **Everything else about the writer is unchanged.** `value: false` (Undo) stays one unlocked `DELETE` and always returns `true`; an existing mark keeps its `created_at`; a soft-deleted or missing event still returns `false` and writes nothing; the id is stored as given. The writer file still names no discovery table or column (`writerFileProblems`). The resolver `Mutation.setNotInterested` is not changed.
9. **A ratchet pins the lock.** `not-interested.ratchet.test.ts` gains a rule: the writer's `value: true` path calls `lockUserDiscoveryState` before it writes, with a negative control that fails when the call is missing or comes after the insert.
10. **API only.** No web change (the other four findings of `FIND-261227-p1c` stay on the backlog, owner).

### Part C: a per-user cap on `extractEventDataFromUrl` (D5)

11. **At most 5 job starts in 24 hours for a user who is not a moderator.** `Mutation.extractEventDataFromUrl` takes one slot of the budget `user-limit:extract-url:<userId>` (5 requests per 1,440 minutes; **untested start value**, `takeFixedWindowSlot`) when the call is about to start work that costs something: on the existing-post path just before `startManualExtractionJob`; on the new-post path after the `NO_API_KEY` pre-check and before `claimPostUrlScrape` (the scrape is the cost). A call refused earlier (the post's caption was cleared, an unsupported platform, no API key) spends no slot.
12. **Over the cap, nothing starts.** The sixth call in the window returns `{ errorCode: 'RATE_LIMITED', errorMessage }` (`RATE_LIMITED` already exists in `ExtractionErrorCode`; no schema change). No job is started, no lease is claimed, no scrape runs. The message is a constant that says the daily limit for reading post links is reached and to try again tomorrow.
13. **Moderators are exempt.** A user whose `role` is `moderator` takes no slot and is never refused (PRD 3.9.1 amended 2026-12-25 intends moderators' keys for stored posts; a moderator re-extracts in bulk). The exemption reads the `role` of the `AuthenticatedUser` that `requireAuth` returned; `requireModerator` is not used (it throws for everyone else).
14. **The window is per user and per operation.** Two users never share a budget; this budget never shares a row with the corrections budget or any `ip-limit:` row. A database error in the limiter propagates as an error (the precedent of `resolvePromptToEventFilter`); a check that could not be made is not a limit, and not a silent allow either.

### Part D: a per-user cap on `submitCorrection` (D7, `FIND-261227-3mh`)

15. **At most 10 submissions in 24 hours for a user who is not a moderator.** `Mutation.submitCorrection` takes one slot of `user-limit:correction:<userId>` (10 per 1,440 minutes; **untested start value**, owner 2026-12-27) right after `requireAuth` and before any lookup. Every call counts, rejected submissions included (see "Design decisions of this story", item 2).
16. **Over the cap the correction is refused with a GraphQL error.** The eleventh call throws `GraphQLError` with `extensions.code = 'RATE_LIMITED'` and a constant message; nothing is read or written (no `corrections` row, no event change). Moderators are exempt, as in AC 13.
17. **Keeping the old values stays open** (`FIND-261227-3mh` second half); this story does not store them.

### Part E: the shared budget helper and its housekeeping

18. **One helper for both caps.** `apps/backend/src/lib/rate-limit/user-budget.ts` exports `takeUserBudget({ operation, userId, limits, clock? })` (built on `takeFixedWindowSlot`, same range checks as `takeIpBudget`: `maxRequests` 1 to 10,000, `windowMinutes` 1 to 1,440, `operation` matches `/^[a-z0-9-]{1,40}$/`, `userId` a UUID) that returns `{ allowed: boolean }` and stores the key `user-limit:<operation>:<userId lower-cased>`. The two limits live in one file (`user-action-limits.ts`) as named constants with a comment "untested start values".
19. **The new rows are pruned.** `pruneIpRateLimitRows` (the job-engine sweep's `retention` step) also deletes `user-limit:` rows whose window opened more than 2 days ago, and only rows with the `ip-limit:` or `user-limit:` prefix. Its existing test gains the `user-limit:` case.
20. **Tests leave no rows.** The tests that spend these slots delete the `user-limit:` rows they created (row-count ratchet, Story 0.51), through a helper in `lib/test-support/` in the style of `registration-contact-budget-cleanup.ts`.
21. **Rules and docs say what is built.** `security.md` gains the two bullets of Dev Notes ("Rules to add"); `docs/infrastructure/2-backend.md` lists the `user-limit:` keys and the prune next to the `ip-limit:` text; PRD sentences per Task 8; the Epic 17 section of `epics.md` needs no edit.
22. **No legal text changes.** Record `Legal docs: no change` in the Completion Notes with the reason (no new table or column, no new vendor, cookie or storage key; the rate-limit rows hold a user id and a counter for at most a day, pruned after two days, in an existing table).

## Tasks / Subtasks

- [x] **Task 1: baseline** (all ACs)
  - [x] `git fetch origin master` and merge `origin/master` (merge, never rebase). Record the web `tsc --noEmit` error count (17.2 measured 50, all in test files and e2e specs) and the `backlog-check.py` result (17.2 measured exit 22 with 13 `check 14` failures and one `check 5`, identical with and without its changes) before editing.
- [x] **Task 2: the budget helper and its limits** (AC 14, 18, 19, 20)
  - [x] `lib/rate-limit/user-budget.ts` (`takeUserBudget`, `USER_LIMIT_KEY_PREFIX`), `lib/rate-limit/user-action-limits.ts` (`EXTRACT_FROM_URL_LIMIT = { maxRequests: 5, windowMinutes: 1440 }`, `SUBMIT_CORRECTION_LIMIT = { maxRequests: 10, windowMinutes: 1440 }`, and the two operation names), `user-budget.test.ts`.
  - [x] `prune-ip-budget.ts`: match both prefixes; extend its test in `ip-budget.test.ts`.
  - [x] `lib/test-support/user-budget-cleanup.ts` (snapshot, then delete the rows created since).
- [x] **Task 3: the extraction cap** (AC 11, 12, 13, 14)
  - [x] `resolvers.ts`, `extractEventDataFromUrl`: the helper call at the two places of AC 11 (one local function inside the resolver file or a function in `lib/extraction/` that returns the refusal object or `null`); the constant message; the moderator exemption. Do not move or reorder the existing pre-checks.
  - [x] Tests (Testing Requirements, items 8 to 11). Existing `extraction.test.ts` and `extract-event-data-routes-through-ai-lambda.test.ts` cases that call the mutation more than 5 times for one user get distinct users or the cleanup helper.
- [x] **Task 4: the corrections cap** (AC 15, 16)
  - [x] `resolvers.ts`, `submitCorrection`: the slot right after `requireAuth`, the `GraphQLError`, the moderator exemption. Tests (items 12 to 14); `corrections.test.ts` and `corrections.registration-options.test.ts` cases that submit more than 10 times for one user get distinct users or the cleanup helper.
- [x] **Task 5: the mark and the reset** (AC 6 to 9)
  - [x] `not-interested-writers.ts`: transaction, lock, `resetAt` rule, doc comment. Keep `deleteAllNotInterested` as it is.
  - [x] `not-interested.test.ts` cases (items 4 to 6) and the ratchet rule with its negative control (item 7). Check `personalization-controls.ratchet.test.ts` and `next-discovery-batch.ratchet.test.ts` still pass (they read the lock callers).
- [x] **Task 6: the headers** (AC 1 to 5)
  - [x] `apps/web/next.config.ts`: a shared `FRAME_ANCESTORS_SELF` constant; the event rule gains it; a catch-all rule that excludes `/_next/` and the widget route; rewrite the comment. Choose the `source` form with a build, not by reading (Dev Notes, "Header rules").
  - [x] Delete `apps/web/middleware.ts`. `grep -rn "web/middleware\|\./middleware" apps/web` shows only `src/middleware.ts` and its test.
  - [x] `apps/web/src/next-config-headers.test.ts` (unit) and `apps/web/e2e/security-headers.spec.ts` (Playwright).
  - [x] Run `pnpm --filter web build`, start it, and check the headers with `curl -sI` for the six paths of Testing Requirements item 3; record the output in the Completion Notes.
- [x] **Task 7: rules and docs** (AC 21)
  - [x] `security.md` (two bullets), `docs/infrastructure/2-backend.md` (keys and prune), PRD sentences (Task 8 below says where).
- [x] **Task 8: board and deferred lines** (AC 5, 17, "Out of Scope")
  - [x] PRD: grep `3.9.1` (line ~191) and the widget-embedding line (`NFR31`, near line 2267 and the "frame-ancestors" line near 1752): one sentence each saying what is now built and what stays planned (the per-widget list). Read only those ranges.
  - [x] `deferred-work.md`: the "Deferred from: Story 17.3" section with the lines of Out of Scope, and the one `Sections:` sentence on `FIND-261229-hh7` (Dev Notes, "Backlog board"). The rows themselves already exist; do not add duplicates.
- [x] **Task 9: checks** (all ACs)
  - [x] `pnpm --filter backend test` on a seeded database with `GEOAPIFY_API_KEY=test-geoapify-key` (the row-count ratchet fails the run if a table grew), `tsc --noEmit` and `lint` for `apps/backend` and `apps/web` against the Task 1 baseline, `pnpm --filter web test -- next-config-headers middleware`, the e2e spec, `python3 scripts/sprint-status-comment-check.py`.
  - [x] Write `Legal docs: no change` and the infrastructure-docs line in the Completion Notes.

## Dev Notes

### Planned-changes block and read-before-edit list

- Epics 11 and 12 block of `project-context.md`: this story touches none of extraction **prompts or schemas**, schedules, the list query, the event card, registration, outbound links or geocoding. It touches the **start** of `extractEventDataFromUrl` (a cap in front of the existing flow) only; do not change what happens after a slot is taken.
- **Read before editing, in full:** `apps/web/next.config.ts`, `apps/web/middleware.ts` (to delete), `apps/web/src/middleware.ts` and `middleware.test.ts`; `apps/backend/src/lib/discovery/not-interested-writers.ts`, `not-interested.ratchet.test.ts`, `user-discovery-state.ts` (`lockUserDiscoveryState`, `UserDiscoveryStateRow.resetAt`), `personalization-controls.ts`, `user-bucket-store.ts` (`writeUserBucket`, the `resetAt` precedent); `lib/rate-limit/fixed-window-budget.ts`, `ip-budget.ts`, `prune-ip-budget.ts`, `ip-budget.test.ts`; `lib/test-support/registration-contact-budget-cleanup.ts`; `schema/resolvers.ts` around `setNotInterested` (about line 1606), `submitCorrection` (about 1864) and `extractEventDataFromUrl` (about 2045); `schema/not-interested.test.ts`, `extraction.test.ts`, `corrections.test.ts`.

### Current code state, what this story changes, what must be preserved

- **`apps/web/next.config.ts`.** Today `headers()` returns one rule, `source: '/:locale/events/:slug'`, with a CSP of five directives and no `frame-ancestors` (Story 3.7d; `img-src` and `connect-src` are scheme-broadened on purpose, do not narrow them). The comment says the widget's `frame-ancestors` is "set dynamically per-request in middleware.ts", which is false: `apps/web/middleware.ts` sits outside `src`, Next never loads it (BUG-261204-h1g; production headers checked 2026-12-04: none on any page). **Changes:** the shared `frame-ancestors 'self'` value, a catch-all rule, the comment. **Preserve:** the five directives byte for byte; the `redirects()`; `outputFileTracingRoot` and `transpilePackages`; the `withNextIntl` wrapper.
- **`apps/web/middleware.ts` (dead).** Reads `NEXT_PUBLIC_GRAPHQL_ENDPOINT` (declared nowhere; falls back to `localhost`, so every embed would have been `frame-ancestors 'none'`). Deleted, not ported (owner D6). `apps/web/src/middleware.ts` (the live one: next-intl routing, the `Link` preconnect hints, the 204 for HEAD and prefetch on `link-warning`) is **not edited**.
- **`not-interested-writers.ts`.** Today `setNotInterested` is one statement through `db`, no lock, `created_at` = the request's `now`; a mark whose insert is in flight when `resetPersonalization` deletes the marks commits after it and survives (`FIND-261227-p1c`, finding 1; same class as `FIND-261226-da0`). The writer file must not name a discovery table or column (`writerFileProblems`: `user_discovery_state`, `discovery_buckets`, `discovered_ids`, `userDiscoveryState`, `discoveryBuckets`, `inputs_changed_at`); importing the function `lockUserDiscoveryState` and the `Tx` type does not trip it (case-sensitive patterns, different spelling), but read the ratchet before you write. **Changes:** transaction, lock, the `resetAt` rule. **Preserve:** the one insert statement and its `ON CONFLICT DO NOTHING` ("an existing mark keeps its `created_at`"), the answer "the event is live", Undo, `deleteAllNotInterested` (still called by the reset on the reset's own transaction).
- **`extractEventDataFromUrl` (resolver).** Today: `requireAuth`, a `posts` lookup by URL, the cleared-caption refusal, `startManualExtractionJob` for a stored post; for an unknown URL: platform detection, `NO_API_KEY` pre-check, `claimPostUrlScrape` lease, scrape, the `isOwnerAccountScrapable` gate, `startManualExtractionJob`. Any signed-in user may call it with no per-user limit (G1-10). **Changes:** the two slot calls. **Preserve:** every error code and message, the lease `finally`, the order of the AD-34 gate.
- **`submitCorrection` (resolver).** Today: `requireAuth`, event lookup, AJV pass, consistency pass, schedule ownership, a `rejected` row on any validation error, otherwise the correction is applied at once (by design, Epic 4). **Changes:** the slot after `requireAuth`. **Preserve:** the rest.

### Architecture & UX Gate Findings

Gates 1 and 3 were run for the whole epic by the swept readiness report (`epic-17-readiness.md`, `swept: true`, 2026-12-27); this story cites them and does not repeat them: **G1-10** (the extraction cap, fix before the announcement), **G1-11** (the `frame-ancestors` fix is not a file move), **G1-12** (`FIND-021` is already fixed; only the first finding of `p1c`, API only). **G3-4**: no other gap.

- **Lightweight guard (no subagent):** the sweep did not name two things this story needs, and neither is a new service or table: (a) the per-**user** keyed budget (the sweep named `takeFixedWindowSlot` and the per-IP helper only); it is a thin wrapper over the existing store and the existing table `alert_email_rate_limits`, with a new key prefix and the prune extended, so no Gate 1 or 3 finding; (b) the `FOR UPDATE` lock in the Not-interested writer, an existing lock of an existing table. Gate 1 and Gate 3: **no gap found, no fresh run needed.**
- **Gate 2 (UI complexity and reusability):** **no gap found.** The story has no component, hook, screen or visible change; it sets response headers and changes API code. No subagent was dispatched because there is no UI scope to evaluate. The web is told nothing new: the web treats an unknown `RATE_LIMITED` extraction code as "AI failed to extract any events" and a refused correction as its generic error toast (see Out of Scope, deferred item 1, a registered follow-up, owner rule of 2026-12-29).
- New prerequisite stories added to `sprint-status.yaml` or `epics.md`: **none.**

### Design decisions of this story (the gate checks them; not owner answers)

1. **`resetAt` rule and answer `false` (AC 6, 7).** Locking alone makes an in-flight insert and a reset serialize, but an insert that waited for the reset would then commit after it, and the mark would still be on the list after "reset everything". The rule that a mark whose request started before the reset is dropped copies `writeUserBucket`. The price: an answer `false` for a tap that raced a reset in another tab. Alternative considered: answer `true` with nothing stored (rejected: the doc of the function says `true` means the mark exists afterwards). The lock is cheap here: the bucket writer's transaction holds it only for the write (the build is computed outside), so a tap waits at most a few statements.
2. **Every submission counts (AC 15).** The AC says "submit at most 10". Counting only submissions that pass validation would let one user insert unlimited `rejected` rows, and the web's validation loop (fix the field, send again) is the case where a legitimate user spends slots. The literal reading is kept; if production shows legitimate users hitting it, the follow-up is to count accepted corrections only or to raise the value (a constant in `user-action-limits.ts`). The value is an untested start value (owner).
3. **Slot position in `extractEventDataFromUrl` (AC 11).** The cost-bearing steps are the scrape and the job start; cheap refusals spend nothing. A call that then meets a busy lease (`SCRAPE_IN_PROGRESS`) has spent a slot (the slot comes before the lease so that a refused call never holds one). Accepted: five is a daily total, not a precise meter.
4. **Constants, not environment variables (AC 18).** Changing a cap is a code change and a deploy, like the other start values of Epic 17. If the owner wants to tune on launch day without a deploy, that is a follow-up.
5. **The user id is the key suffix, not a hash (AC 18).** `ip-limit:` hashes the IP because an IP is not an account identifier the table otherwise holds; a user id is already the key of `prompt_filter_rate_limits`, and a hash needs `CLIENT_IP_HMAC_SECRET` whose absence would fail closed for every user. Rows live at most 24 hours in force and are pruned after 2 days.
6. **Delete, not move, `apps/web/middleware.ts` (AC 4).** The owner's decision says the file is not moved as it is; the row's fix outline (move it into `src`) is superseded for the launch by `frame-ancestors 'self'` in `next.config.ts`. Deleting removes the trap of someone later "fixing" the dead file. The widget's own list will be built (after launch) in the live `src/middleware.ts` or a route handler, from the row's text.

### Header rules (Next 15.5 `headers()`; verify by building, do not trust this note)

- **Two matching rules and one header key.** Next applies every matching rule; for the same header key on one path the behaviour has to be checked on the built app (documented as "the last one wins" for the same key, and the order of the array decides). To be safe under either behaviour, the event rule carries the complete CSP (its five directives plus `frame-ancestors 'self'`), and the catch-all rule must not be the only source for the event path. Put the catch-all **first** and the event rule **after** it, then check the response of the event path with `curl -sI`: exactly one `content-security-policy` header with six directives, or two that each contain `frame-ancestors 'self'`. Either is acceptable; one without it is not.
- **Excluding the widget and `/_next/`.** `source` accepts path-to-regexp with a negative lookahead, for example `'/:path((?!_next/|(?:en|id)/widget/).*)'`. Derive the locale alternatives from `routing.locales` (`apps/web/src/i18n/routing.ts`) if `next.config.ts` can import it without breaking the config load; otherwise write the list and add a unit-test assertion that it equals `routing.locales`. A path with no locale prefix (`/widget/...`) is redirected by the live middleware; the redirect carries no body and its target is checked by the rule above.
- **What it must not break:** the widget iframe on a third-party site; the Google sign-in popup (`/auth/callback` opens as a top-level window, not a frame); the Instagram embed (our page frames Instagram, not the reverse); the e2e specs that open pages in the test browser (same origin, `'self'`).

### Data Type Compatibility & Migration Requirements

No changes required. No table, column, enum, GraphQL type or TypeScript contract changes: the budget rows reuse `alert_email_rate_limits` (`key text`, `send_count integer`, `window_start_at timestamptz`, `updated_at`; the key is an opaque string, the new prefix `user-limit:` is a convention like `ip-limit:`), `RATE_LIMITED` is already a value of `ExtractionErrorCode`, and `submitCorrection` already returns `Correction!` (the refusal is a thrown `GraphQLError`, not a new type). **No drizzle migration** (`CLAUDE` rule on schema changes does not apply: nothing in `packages/database/schema.ts` changes), no codegen run, `apps/backend/src/generated/resolvers-types.ts` and `apps/web/src/generated/graphql.ts` stay as they are (a `pnpm --filter backend codegen` second run must leave no diff).

### State management and async loaders

None. No React Query, `nuqs` or `zustand` state and no loader: the story has no screen. (If a web message for the new refusals is built later, it is a Non-Blocking, inline error in the existing correction and extraction components.)

### Analytics (AD-5) and locale keys (AD-6)

No analytics event and no locale key is added. The refusal messages are API strings, constants in the backend, in English like every existing API refusal message of these two mutations.

### Package boundaries

- The budget helper and the limits are backend-only (`apps/backend/src/lib/rate-limit/`), not `packages/domain`: they read the database. Nothing is added to `packages/domain`, `packages/ui` or any shared package; no new dependency in any package.
- `apps/web` changes only `next.config.ts` (and its tests); `zod` and state libraries are not touched; `ajv` stays backend-only.

### Security notes (`security.md`)

- Every new or changed resolver already starts with `requireAuth(context)` as its first statement and keeps it first; the cap is taken **after** it (the `auth-surface.ratchet.test.ts` reads statement shapes: do not put an `if` or `await` before `requireAuth`). The user id for the budget comes only from `requireAuth`'s result, never from an argument. No new public field.
- A limiter refusal, a user id, a URL or a count is never logged with a user id; log lines hold the operation name only, if any.
- **Rules to add to `security.md`** (two bullets, in the style of the existing ones): "Per-user budgets (Story 17.3)": `takeUserBudget`, the key prefix and its prune, the two limits, moderators exempt, what a refusal looks like, never a second copy of the helper; and "Framing (Story 17.3, BUG-261204-h1g)": every page except the widget route sends `frame-ancestors 'self'` from `next.config.ts`, the event route's CSP carries it too, the widget has none until the per-widget list is built, and `apps/web/middleware.ts` does not exist (Next loads `src/middleware.ts` only).

### Previous story intelligence

- **17.2 (done, same batch):** the pipeline's batch branch is `claude/p-17.2`; the web `tsc --noEmit` had 50 baseline errors (test files and e2e specs, none from the story); `backlog-check.py` exits 22 with failures identical with and without the change (not a gate you can turn green here; compare with the baseline); the full `run-check --kind test` showed 44 `[infrastructure]` failures not caused by it. Register what you find; do not fix it here. Its review caught a missing board row for a deferred item: register the follow-ups of this story (Out of Scope) on the board, not only in `deferred-work.md`.
- **17.1 (done):** changed `resolvers.ts` (`acceptConsent`, `myConsentStatus`, the `updateUserSettings` branch) and `personalization-controls.ts`; both are on `master`, so no ordering problem. It put the one-transaction, lock-first pattern and its ratchet in place (`personalization-controls.ratchet.test.ts`); Part B copies that pattern.
- **Stories 15.8 to 15.10:** wrote the Not-interested writer, the reset and the ratchets this story extends; their `not-interested.test.ts` cases pin the answers `true` and `false`.

### Git intelligence

Recent work on this branch: `70ffc05` and `171ec88` (Story 17.2: analytics reset, one provider call, one Privacy sentence), `19fac11` (gate approval commit), the merged status pull request `#550` (`CLAUDE.md` section 6). No recent commit touched `next.config.ts`, the Not-interested writer or the two mutations. Commit message style: `feat(<area>): Story X.Y, <short description>`.

### Latest technical information

- Next.js in `apps/web` resolves to 15.5.x (`^15.1.3` in `package.json`). Config `headers()` supports `source` with path-to-regexp and a negative lookahead; headers apply to route handlers and pages, not to a middleware redirect's target. Vercel applies the same `headers` of the Next config; `vercel.json` has no `headers` and is not changed.
- `frame-ancestors` is a CSP directive and is **ignored in a `<meta>` tag**; it must be an HTTP header. `X-Frame-Options` is not added (the CSP directive is the modern control and the AC names it).
- Fixed-window limiting here is `takeFixedWindowSlot` (compare-and-swap on `alert_email_rate_limits`); no library is added.

### Backlog board

- `CC-261227-6ji` already lists this story. At creation (owner answer, 2026-12-29) the three rows the AC names were **promoted** (`stories` holds this story key, `status: promoted`, derived from here on, never hand-edited) and every part this story does not cover was carved into a child row:
  - `BUG-261204-h1g` > `FIND-261229-v5f` (the per-widget domain list, after the launch, owner D6)
  - `FIND-261227-p1c` > `FIND-261229-nu3` (its four other findings)
  - `FIND-261227-3mh` > `FIND-261229-tc6` (a correction keeps no copy of the old values)
- Two more rows were registered for the follow-ups of "Out of Scope": `FIND-261229-hh7` (a web message for the `RATE_LIMITED` refusals) and `FIND-261229-jed` (tune the caps, or count accepted corrections only). Their `ref` is this story file.
- The dev edits no row's status. The dev **does** add the `deferred-work.md` section "Deferred from: Story 17.3 (<date of the work>)" with the lines of "Out of Scope", and appends `Sections: Deferred from: Story 17.3 (<date>).` to the `note` of `FIND-261229-hh7` so that `backlog-check.py` check 14 finds a row quoting the heading (keep every note on one line, 300 characters at most).
- `backlog-check.py` exits 22 on `master` today (check 5, check 14 and check 15 failures that are not this story's); creation of this story added no failure. The dev's bar is "no failure that was not there before".

### Project Structure Notes

- Backend: `apps/backend/src/lib/rate-limit/` (new `user-budget.ts`, `user-action-limits.ts`, tests), `apps/backend/src/lib/test-support/user-budget-cleanup.ts`, `apps/backend/src/lib/discovery/not-interested-writers.ts`, `apps/backend/src/schema/resolvers.ts`.
- Web: `apps/web/next.config.ts`, `apps/web/src/next-config-headers.test.ts` (next to `middleware.test.ts`), `apps/web/e2e/security-headers.spec.ts`.
- Docs and rules: `_bmad-output/project-rules/security.md`, `docs/infrastructure/2-backend.md` (the paragraph with `ip-limit:` and the prune), PRD ranges named in Task 8. `docs/infrastructure/architecture-diagram.md` and `high-level-overview.md` do not change (no service, queue, Lambda, scraper, database, host or major library is added).

### References

- `_bmad-output/planning-artifacts/epics.md`, "Story 17.3"; `epic-readiness/epic-17-readiness.md` (G1-10 to G1-12, D5 to D7)
- `_bmad-output/implementation-artifacts/backlog/BUG-261204-h1g-widget-frame-ancestors-never-active.md`
- `_bmad-output/implementation-artifacts/deferred-work.md`, "Deferred from: slice review of C17, round 1" (first item) and round 2 (last item, `false` as "not stored")
- `_bmad-output/project-rules/backend-database.md` (one connection per Lambda: the lock transaction runs its statements one after another, never four concurrent), `security.md` (budgets, `requireAuth` first), `testing.md` (row-count ratchet, time in tests), `frontend-ui.md` (read; nothing in it applies to a headers-only web change)
- PRD 3.9.1 (manual correction, extraction from a URL), NFR31 (widget embedding); `festgrid-architecture-spine.md` AD-7, AD-68 rule 2, AD-76

## Global Rules References

- [x] `_bmad-output/project-context.md` and the area files `backend-database.md`, `security.md`, `testing.md` (backend and tests), `frontend-ui.md` (read for `apps/web`)
- [x] `_bmad-output/planning-artifacts/story-content-structure.md` (section order, status vocabulary)
- [x] Architecture spine `festgrid-architecture-spine.md`: AD-7 (budgets, auth first), AD-68 rule 2 (one writer module for the marks), AD-76 (read: the consent code is not touched)
- [x] Infrastructure docs `docs/infrastructure/index.md` and `2-backend.md` (rate-limit paragraph); no queue, Lambda, database or hosting change

## Implementation Plan (Rule-Compliant)

### File Change Plan

| File | Change |
| --- | --- |
| `apps/web/next.config.ts` | `FRAME_ANCESTORS_SELF`; catch-all header rule (not the widget, not `/_next/`); the event rule gains the directive; comment rewritten |
| `apps/web/middleware.ts` | **Deleted** |
| `apps/web/src/next-config-headers.test.ts` (new) | Unit test of `headers()` (rules, event CSP byte for byte, widget excluded, locale list equals `routing.locales`) |
| `apps/web/e2e/security-headers.spec.ts` (new) | Playwright: home, `/login`, event, widget headers |
| `apps/backend/src/lib/discovery/not-interested-writers.ts` | Transaction, `lockUserDiscoveryState`, `resetAt` rule, doc comment |
| `apps/backend/src/lib/discovery/not-interested.ratchet.test.ts` | Lock-first rule with a negative control |
| `apps/backend/src/schema/not-interested.test.ts` | Reset after the request's `now` gives `false` and no row; later `now` writes; Undo and the other answers unchanged |
| `apps/backend/src/lib/rate-limit/user-budget.ts` (new), `user-action-limits.ts` (new), `user-budget.test.ts` (new) | The helper, the two constants, tests |
| `apps/backend/src/lib/rate-limit/prune-ip-budget.ts`, `ip-budget.test.ts` | Prune `user-limit:` rows too |
| `apps/backend/src/lib/test-support/user-budget-cleanup.ts` (new) | Row-count cleanup |
| `apps/backend/src/schema/resolvers.ts` | Two slot calls in `extractEventDataFromUrl`; one in `submitCorrection`; constants for the messages |
| `apps/backend/src/schema/extraction.test.ts` or a new `extract-event-data-cap.test.ts`; `corrections.test.ts` or a new `corrections-cap.test.ts` | Cap tests and cleanup |
| `_bmad-output/project-rules/security.md`, `docs/infrastructure/2-backend.md`, PRD ranges | Say what is built |
| `deferred-work.md`, `backlog.yaml` | Deferred lines, board notes and new rows |

### Rule Mapping

| Decision | Rule |
| --- | --- |
| Cap taken after `requireAuth`, user id from its result | `security.md`, `project-context.md` (every `Query`/`Mutation` authorizes up front; `auth-surface.ratchet.test.ts`) |
| Budget in `alert_email_rate_limits` through `takeFixedWindowSlot`, new prefix, pruned | `security.md` (budgets), `backend-database.md` (one limiter), Story 0.57 |
| Lock then one statement on `tx`, no concurrent queries | `backend-database.md` ("one connection per Lambda"), Story 15.5 and 15.10 pattern |
| `resetAt` rule copied from `writeUserBucket` | AD-64 rule 4, AD-68 rule 2 (one writer module) |
| No migration, no codegen | `CLAUDE` rule on schema changes (nothing in `schema.ts` changes) |
| Headers in `next.config.ts`, not a new middleware | Owner D6; `frontend-ui.md` / Epic 17 readiness G1-11 |
| No legal change | `CLAUDE.md` section 8 (no trigger applies) |
| Tests leave no rows; fixed clocks | `testing.md` (row-count ratchet, time in tests) |

### Verification Plan

- `pnpm --filter backend test` (seeded database, `GEOAPIFY_API_KEY=test-geoapify-key`): the new cases and the existing `not-interested`, `personalization-controls`, `extraction`, `corrections`, ratchet and `ip-budget` tests pass and the row-count ratchet reports no growth. Count the statements of one `setNotInterested(true)` (`enableQueryDebug`, `getExecutedQueryCount`, see `event-merges.test.ts`) and record it.
- `pnpm --filter web test -- next-config-headers middleware`; web `tsc --noEmit` and `lint` against the Task 1 baseline; `apps/backend` `tsc --noEmit` and `lint` clean.
- `pnpm --filter web build`, start, and `curl -sI` of `/en`, `/en/login`, `/en/events/<seed slug>`, `/en/widget/<any uuid>`, `/en/settings/widgets`, `/go/<any id>`; the table of results goes into the Completion Notes.
- `pnpm --filter web exec playwright test security-headers event-details-instagram-csp` passes.
- `grep -rn "user-limit:" apps/backend/src` shows the helper, the prune, the cleanup and tests only; `grep -rn "NEXT_PUBLIC_GRAPHQL_ENDPOINT" apps` finds nothing.
- `python3 scripts/sprint-status-comment-check.py` clean; `backlog-check.py` unchanged against the baseline.
- Not run (stated plainly in the Completion Notes): a real third-party page embedding the widget and a real third-party page framing a normal page (an owner check before the announcement, see Deliverables); a concurrent reset and tap across two Lambdas.

## Pre-Coding Approval Gate

Only the owner answers this gate (it is not delegated: decisions file, "For every story in this batch").

- [x] Scope confirmation: four fixes (headers, the reset race, two caps), no web message for the new refusals, no per-widget list, the other four findings of `p1c` and the old values of `3mh` left open.
- [x] Architecture and boundary confirmation: backend-only helper in `apps/backend/src/lib/rate-limit/`; no `packages/domain`, GraphQL schema, migration or codegen change; the only web change is `next.config.ts` and the deletion of the dead `apps/web/middleware.ts`.
- [x] Design decision confirmation: the six items of "Design decisions of this story" (answer `false` when a reset came after the request; every correction submission counts; slot position; constants not variables; raw user id in the key; delete not move).
- [x] Testing plan confirmation: see Testing Requirements.
- [x] Gate findings: none open; no prerequisite story was added to `sprint-status.yaml` or `epics.md`.
- [x] Human approval state: **APPROVED** by the owner on 2026-12-29 (decisions file, section "Story 17.3", "Gate approval 2026-12-29").

## Testing Requirements

Style: the testing trophy (`testing.md`): integration tests through the resolvers on the seeded database for the backend; a unit test of the config and one Playwright spec for the headers. Fixed clocks wherever a window boundary is asserted (`clock` parameter of `takeUserBudget`; `context.now` pinned in tests through `resolveRequestNow`); no real-clock boundary. Every test that spends a slot or writes a budget row deletes what it created.

**Headers (`apps/web`)**

1. `next-config-headers.test.ts`: call `nextConfig.headers()` (export what the test needs without changing the default export's shape); the rule for the event path holds the five directives of Story 3.7d exactly and `frame-ancestors 'self'`; a catch-all rule exists with `frame-ancestors 'self'`; matching the `source` patterns against `/en`, `/id/login`, `/en/settings/widgets`, `/go/ro_x`, `/api/graphql` matches the catch-all; against `/en/widget/<uuid>`, `/id/widget/<uuid>` and `/_next/static/x.js` it does not; the locale alternatives equal `routing.locales`.
2. `security-headers.spec.ts` (Playwright, real server): `/en` and `/en/login` responses carry `frame-ancestors 'self'` in `content-security-policy`; `/en/events/<seed slug>` carries it **and** `script-src`; `/en/widget/<random uuid>` carries no `frame-ancestors` and no `x-frame-options`.
3. Manual, in the Completion Notes: the `curl -sI` table of the Verification Plan (a built app, not `next dev`).

**Not interested (`apps/backend`)**

4. A reset with `now = T2`, then `setNotInterested` with `now = T1 < T2`: returns `false`, no row. (Create the state row through the reset, pin both `now` values.)
5. The same call with `now = T3 > T2`: returns `true`, one row, `created_at = T3`. A second call keeps `created_at`.
6. Undo after a reset returns `true`; an unknown or soft-deleted event still returns `false`; a user with no state row yet is locked (the row is created) and the mark is written.
7. Ratchet: the writer's true-branch calls `lockUserDiscoveryState` before the insert; negative controls (no call; call after the insert) fail; `writerFileProblems` still passes.

**Budget helper (`user-budget.test.ts`)**

8. The first `max` calls are allowed and the next is refused; a different user and a different operation have their own budget; after the window (fixed `clock`) the budget starts again; the key is `user-limit:<operation>:<uuid lower-case>`; invalid operation, user id (not a UUID) and out-of-range limits throw.
9. Prune: a `user-limit:` row 3 days old is deleted, a 1-day-old one is kept; an `ip-limit:` row behaves as before; a row with another prefix is never matched.

**Caps (`extractEventDataFromUrl`, `submitCorrection`)**

10. `extractEventDataFromUrl`: five allowed calls on a stored post (use the existing test seams that stub `startManualExtractionJob`), the sixth returns `{ errorCode: 'RATE_LIMITED' }` and starts nothing (the stub is not called, no lease row); a moderator makes six calls; a second user is unaffected.
11. `extractEventDataFromUrl`: refusals before the slot (cleared caption, unsupported platform, no API key) leave the budget row untouched; the new-post path takes its slot before the lease (a refused call claims no lease).
12. `submitCorrection`: ten calls (valid or rejected) are accepted, the eleventh throws `RATE_LIMITED`, writes no `corrections` row and changes no event; a moderator makes eleven; a second user is unaffected.
13. Unhappy path (Definition of Done b): cases 4, 10 and 12. A limiter database error propagates (a stub that throws): no job started, no correction written.
14. Existing cases that call these mutations repeatedly for one user are checked and given distinct users or the cleanup (`extraction.test.ts`, `extract-event-data-routes-through-ai-lambda.test.ts`, `corrections.test.ts`, `corrections.registration-options.test.ts`).

## Deliverables Checklist

- [x] `next.config.ts` headers: every page but the widget sends `frame-ancestors 'self'`; the event route keeps its five directives; `apps/web/middleware.ts` deleted; unit test and e2e spec pass; the `curl` table is in the Completion Notes
- [x] The Not-interested writer locks and refuses a mark older than the reset; tests and ratchet rule pass
- [x] `takeUserBudget`, the two limits, the prune and the cleanup helper exist and are tested; both caps work and moderators are exempt
- [x] `security.md`, `docs/infrastructure/2-backend.md` and the PRD sentences say what is built
- [x] `deferred-work.md` section added and `FIND-261229-hh7` quotes its heading; `backlog-check.py` shows no failure that was not there before
- [x] Completion Notes: `Legal docs: no change` with the reason, the baseline numbers, the statement count of `setNotInterested`, what was not run
- [ ] **Owner checks before the announcement (not dev tasks):** open a normal page of the production site inside an iframe on a page of another origin and confirm the browser refuses it; open the widget embed the same way and confirm it still shows; confirm the two start values (5 extractions, 10 corrections a day) are acceptable for launch day.

## Out of Scope

### Deferred items (the dev adds these lines to `deferred-work.md` under "Deferred from: Story 17.3"; the board rows named in each item exist already)

1. A web message for the refusals: the extraction components show "AI failed to extract any events from this post" for `RATE_LIMITED` (`ai-assisted-correction-trigger.tsx` falls through to its default) and the correction dialog shows its generic error toast for the thrown `RATE_LIMITED`. Add a message in English and Indonesian for both (`AiAssistedCorrection` and the correction dialog namespaces). Board row: `FIND-261229-hh7`.
2. The per-widget domain list for `frame-ancestors` (D6, after the launch): board row `FIND-261229-v5f` (child of `BUG-261204-h1g`); it needs a call to the API from the live middleware or a route handler, registered embed domains and a decision for widgets with no registered domain.
3. Counting only accepted corrections, or env-tunable caps, if production shows legitimate users hitting 10 (Design decision 2 and 4). Board row: `FIND-261229-jed`.
4. A user id in a `user-limit:` key stays in the table until the 2-day prune; account deletion (today by email request) does not delete these rows. Fold into `IDEA-261227-pej` (self-service account deletion and export) as a line, not a new row.

Also not in this story: the other four findings of `FIND-261227-p1c` (two settings maps, raw-`Tx` deleters exported, thin cross-story tests, and the rest); `FIND-261226-da0`; the old values of a correction (`FIND-261227-3mh`, second half); server-side enforcement of the terms (`FIND-261227-s2r`); `FIND-021` (already fixed by Story 0.i1a); any change to extraction prompts, schemas or the post-extraction flow; a per-IP limit on these mutations; the load test of Story 17.4.

## Definition of Done

- [x] Every acceptance criterion satisfied (1 to 22)
- [x] Required tests pass: the new backend cases, the existing tests of the touched files, the ratchets, the web unit test and the e2e specs; the backend row-count ratchet reports no growth
- [x] Lint and type checks pass for `apps/backend` and `apps/web` with no new error against the baseline
- [x] `Legal docs: no change` recorded in the Completion Notes
- [x] Story file, `sprint-status.yaml` row and File List updated; status moves to `review` in the code pull request

## Completion Status

Implementation complete (2026-12-29): all 22 acceptance criteria satisfied, all tasks done. Status `review`; the code pull request carries the `review` move (`CLAUDE.md` section 6). The owner checks of the Deliverables list (a real third-party frame, the two start values) remain for the owner before the announcement.

## Dev Agent Record

### Agent Model Used

Story created by Claude Sonnet 5.5 (`claude-sonnet-5-5`).

### Debug Log References

- Baselines (Task 1, after merging `origin/master`): web `tsc --noEmit` 50 errors (same after: 50, none new); `backlog-check.py` exit 22 with the same failure list before and after (the one new `check 14` for the new deferred section was closed by quoting its heading in `FIND-261229-hh7`); `apps/backend` `tsc --noEmit` clean; `pnpm lint` and `pnpm build` (unfiltered, `run-check.ts`) pass.
- Merge of `origin/master`: conflicts only in `backlog.yaml`, `deferred-work.md` (both sides kept) and `sprint-status.yaml` (`last_updated`, later time kept).
- `corrections.test.ts` and `corrections.registration-options.test.ts` pass together under `--test-concurrency=1` (what the harness uses); under plain `tsx --test` with default concurrency the first one can see "Event not found" because the second creates and deletes an event it may pick (an existing race, timing-dependent; not changed here).

### Completion Notes List

- **Part A (headers).** `apps/web/next.config.ts`: `FRAME_ANCESTORS_SELF`, `WIDGET_LOCALES`, `FRAME_ANCESTORS_SOURCE` (`/:path((?!_next/|(?:en|id)/widget/).*)`); a catch-all rule first, the event rule after it carrying the complete CSP (five directives byte for byte plus `frame-ancestors 'self'`); the stale comment rewritten; `nextConfig` is also a named export (the default export is unchanged in shape). `apps/web/middleware.ts` deleted (`grep NEXT_PUBLIC_GRAPHQL_ENDPOINT apps` finds nothing; the build's middleware manifest lists `src/middleware` only). `middleware.test.ts` unchanged and green. Widget page: `widget/[id]/page.tsx` links to no other page of the site (re-read), so nothing inside the iframe navigates to a page that now refuses framing.
  - Built app (`next build`, `next start`, `curl -sI`): `/en`, `/en/login`, `/en/settings/widgets`, `/en/terms`, `/go/ro_x` (204), `/api/graphql` (405) and `/auth/callback` (307) each carry `Content-Security-Policy: frame-ancestors 'self'`; `/` (307 to `/en`) too; `/en/events/<seed slug>` carries exactly **one** CSP header with the six directives (the later, event rule wins for the same key); `/en/widget/<uuid>` and `/id/widget/<uuid>` carry no CSP and no `X-Frame-Options`.
  - Tests: `next-config-headers.test.ts` (5 cases, green), `e2e/security-headers.spec.ts` (4 cases, green against the built app with `E2E_FAKE_AUTH=1`, `BACKEND_PORT=4001`).
- **Part B (Not interested).** `setNotInterested({ value: true })` runs in one `db.transaction`: `lockUserDiscoveryState`, then the `resetAt > now` refusal (`false`, nothing written), then the one insert on `tx`. Undo stays one unlocked `DELETE`. **Statement count of one `setNotInterested(true)`: 5** (BEGIN, state-row insert-if-missing, `SELECT ... FOR UPDATE`, the insert, COMMIT); Undo: 1. The existing case "one statement per call" of `not-interested.test.ts` was rewritten for this (it also pinned that a mark creates no state row, which the lock now does by design: AC 6 and Testing item 6). New cases: reset after the request's `now` gives `false` and no row; equal or later `now` writes with `created_at = now`; a repeat keeps `created_at`; Undo after a reset is `true`; no state row yet is created by the lock. Ratchet `writerLockProblems` with three negative controls (no call, call after the insert, call outside a transaction).
- **Parts C, D, E (caps).** `takeUserBudget`, `buildUserLimitKey`, `USER_LIMIT_KEY_PREFIX` (`lib/rate-limit/user-budget.ts`), the two limits and operation names (`user-action-limits.ts`, "untested start values"), the prune of both prefixes (`prune-ip-budget.ts`; its log text is unchanged), the cleanup helper (`lib/test-support/user-budget-cleanup.ts`). `resolvers.ts`: one local function `takeUserActionSlot` (moderators take no slot; the role is the one `requireAuth` returned) and constants for the two messages; `submitCorrection` takes its slot right after `requireAuth` (throws `RATE_LIMITED`); `extractEventDataFromUrl` takes it on the existing-post path just before `startManualExtractionJob` and on the new-post path after the `NO_API_KEY` pre-check and before `claimPostUrlScrape`. Tests: `user-budget.test.ts` (6), the `ip-budget.test.ts` prune case, `user-action-caps.test.ts` (5: five-then-refused, second user, moderator, refusals before the slot spend nothing, refused new-post call claims no lease, limiter error propagates for both mutations). The existing `corrections.test.ts` clears the seeded user's budget row before each subtest and at the end; `corrections.registration-options.test.ts` snapshots and deletes. `extraction.test.ts` (moderator user) and `extract-event-data-routes-through-ai-lambda.test.ts` (source scan) needed no change.
- **Deviation to know.** The limiter-error cases (Testing item 13) make the limiter throw through an invalid user id (the helper checks it before any query), not through a stub that fails the database: `takeFixedWindowSlot` has no test seam for that. Registered as a line in `deferred-work.md`.
- **Verification Plan run.** `pnpm lint`, `pnpm build` (unfiltered): pass. Full `pnpm test` through `run-check.ts` (`GEOAPIFY_API_KEY=test-geoapify-key`): backend and web pass, the row-count ratchet reports no growth; the only failures are the 45 `[infrastructure]` CDK-stack cases, which fail identically without this change (infrastructure was not touched; the same class as the 44 recorded by Story 17.2). `tsc --noEmit`: backend clean, web 50 (baseline 50). `sprint-status-comment-check.py` clean. `backlog-check.py` exit 22, same failures as before. `grep user-limit: apps/backend/src` shows the helper, the prune, the cleanup and tests only. `pnpm --filter web exec playwright test event-details-instagram-csp` **could not run**: this sandbox has no Chromium binary (`browserType.launch: Executable doesn't exist`); the event directives are pinned byte for byte by the unit test and the `curl` output above, so run that spec in CI.
- **Not run (stated plainly):** a real third-party page embedding the widget and a real third-party page framing a normal page (owner checks before the announcement); a concurrent reset and tap across two Lambdas; the Instagram embed e2e spec (no browser here).
- **Board.** The three promoted rows and their children already existed; no row status was edited. `deferred-work.md` has the section "Deferred from: Story 17.3 (2026-12-29)" and `FIND-261229-hh7` quotes its heading and cites the file in `ref`. The account-deletion line is already in `IDEA-261227-pej`.
- Docs: `security.md` (two bullets), `docs/infrastructure/2-backend.md` (per-user budgets and the prune), PRD 3.9.1 (daily limits) and the NFR31 widget-embedding line (what is built, what stays planned). `architecture-diagram.md` and `high-level-overview.md` unchanged (no service, queue, Lambda, scraper, database, host or major library added).
- Legal docs: no change. Reason: no new table or column, no new vendor, cookie or storage key; the rate-limit rows hold a user id and a counter for at most a day, pruned after two days, in an existing table.

### File List

- `apps/web/next.config.ts` (modified)
- `apps/web/middleware.ts` (deleted)
- `apps/web/src/next-config-headers.test.ts` (new)
- `apps/web/e2e/security-headers.spec.ts` (new)
- `apps/backend/src/lib/discovery/not-interested-writers.ts` (modified)
- `apps/backend/src/lib/discovery/not-interested.ratchet.test.ts` (modified)
- `apps/backend/src/schema/not-interested.test.ts` (modified)
- `apps/backend/src/lib/rate-limit/user-budget.ts` (new)
- `apps/backend/src/lib/rate-limit/user-action-limits.ts` (new)
- `apps/backend/src/lib/rate-limit/user-budget.test.ts` (new)
- `apps/backend/src/lib/rate-limit/prune-ip-budget.ts` (modified)
- `apps/backend/src/lib/rate-limit/ip-budget.test.ts` (modified)
- `apps/backend/src/lib/test-support/user-budget-cleanup.ts` (new)
- `apps/backend/src/schema/resolvers.ts` (modified)
- `apps/backend/src/schema/user-action-caps.test.ts` (new)
- `apps/backend/src/schema/corrections.test.ts` (modified)
- `apps/backend/src/schema/corrections.registration-options.test.ts` (modified)
- `apps/backend/src/schema/schedule-date-precision.test.ts` (modified: user-budget snapshot and cleanup)
- `_bmad-output/project-rules/security.md` (modified)
- `docs/infrastructure/2-backend.md` (modified)
- `_bmad-output/planning-artifacts/prds/festgrid-prd-2026-07-10-2047/prd.md` (modified)
- `_bmad-output/implementation-artifacts/deferred-work.md` (modified)
- `_bmad-output/implementation-artifacts/backlog.yaml` (modified: note and ref of `FIND-261229-hh7`)
- `_bmad-output/implementation-artifacts/sprint-status.yaml` (status `review`)
- `_bmad-output/implementation-artifacts/17-3-harden-what-a-technical-audience-will-probe.md` (this file)

### Change Log

- 2026-12-29: Story created (`bmad-create-story`), status `ready-for-dev`.
- 2026-12-29: Implemented (`bmad-dev-story`): headers, Not-interested lock, two per-user caps, helper, prune, docs; status `review`.

### Review Findings

Code review of the Story 17.3 diff (`30d1b54..a06441c`), 2026-12-29. Layers: Blind Hunter, Edge Case Hunter, Acceptance Auditor (none failed). 0 decision-needed, 2 patch, 0 defer, 13 dismissed.

- [x] [Review][Patch] The "Prune" bullet in `docs/infrastructure/2-backend.md` lost its 4-space indent (now `*   **Prune:**` at top level), so the "Misconfiguration alert" bullet after it hangs under the wrong parent. Restore the nested indent. [docs/infrastructure/2-backend.md:49]
- [x] [Review][Patch] The File List omits `apps/backend/src/schema/schedule-date-precision.test.ts`, which the diff modifies (user-budget snapshot and cleanup). Add it. [17-3 story file, File List]
