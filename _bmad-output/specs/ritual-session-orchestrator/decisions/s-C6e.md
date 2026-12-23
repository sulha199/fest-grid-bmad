# Decisions for batch s-C6e (slice C6e, Story 12.4a)

Handed to every child of the batch with `--decisions <this file>`. A child applies what is written
here without asking, and asks about everything else.

## For every story in this batch

- Never merge the code pull request; never pass `--merge`. Never set a story to `done`: the owner decides. The Pre-Coding Approval Gate is the owner's: never answered by the root or the decider; the approval is recorded in the story file before dev starts. After each review round the root asks the owner about open patches and records the answer with its provenance. (owner, standing rules; slice prompt 2026-12-23)
- Status pull request (story file and `in-progress` row only): the script of this slice run merges it itself when its required checks are green. (owner, slice prompt 2026-12-23; CLAUDE.md section 6)
- No production database, no AWS, no writer credential, no paid scrape, no Gemini run. Local Postgres from `scripts/cloud-db-setup.sh` only. The page is never exercised against production data. (owner, standing rule)
- Web only: no GraphQL schema change, no database change, no API or resolver change. `check:graphql-skew` passes with no new exception; web documents use only operations and fields the API already serves. If anything beyond that is needed, stop and ask the owner. (owner, slice prompt 2026-12-23)
- Browser proof comes from CI. If e2e or a11y specs cannot run in the sandbox, open an early DRAFT pull request so CI runs them (as for PR #313) and treat the CI result as the proof. A violation from the first real axe, e2e or parity run is a finding in new code, never a loosened rule, allowance, tolerance, retry, skip or raised baseline; a flaky failure is investigated, a job gets one re-run at most (see the comment on PR #400). Manual visual checks (320 to 1280 px) stay "NOT done" unless someone really ran them. (owner, slice prompt 2026-12-23)
- The repository is public: no real hosts of organizers, post URLs, account or event names or phone numbers in any committed file, PR text or decisions file. Fictional fixtures only (for example `blocked.example`). Stage named files only, never a directory. (owner, standing rule)
- UI rules: token colours only (no `slate-400` text, no opacity-faded muted text, no white on `emerald-600`); touch targets and text-size floors as in `frontend-ui.md` and `EXPERIENCE.md`; no raw z-index (named tiers); EN + ID copy in the same change (locale parity test is a ratchet); no new colour pair without `token-contrast.test.ts`; every changed control has a case in the axe, keyboard and screen-reader suites and `apps/web/e2e/a11y-baseline.json` stays empty; icon-only controls use `IconButton`, toggles `ToggleIconButton`; no claim of "WCAG compliant". Reuse the existing moderator page patterns, `confirm-action-dialog`, `moderatorItems` in `AppShellWrapper.tsx`, shared Radix primitives; no new layout language. After each finished visible element the owner is shown screenshots at 390, 768 and 1280 px, light and dark, with fictional data. (owner, slice prompt 2026-12-23)
- Use the repo's own check tooling (`run-check.ts`, `run-act-with-checks.ts`), not raw pnpm. Rebuild `packages/domain` and `packages/database` dist before backend tests. Two backend tests (`returns CAPACITY_EXHAUSTED when capacity unavailable`, `trigger-brightdata-for-target`) fail on a clean Linux run: compare with `mailbox-runner/test-baseline.json`. (owner, slice prompt 2026-12-23)
- Merge `origin/master` (merge, never rebase) into the branch before every push. A `sprint-status.yaml` conflict on `last_updated` or neighbouring rows: later time, higher status per row; any other conflict goes to the owner. A conflict in `en.json` or `id.json`: keep both sides' keys in file order, then run the locale parity test. Other cloud slices run at the same time (C4: Story 11.14; C6c: Story 12.5a). (owner, slice prompt 2026-12-23)
- Out of scope, never touch: Story 12.6 and the registration sheet, Story 12.5a and slice C6c, Story 11.14 and slice C4, Stories 11.27, 11.28, 11.29, any API, resolver or database change, the `/go/` endpoint itself, `design-artifacts/` prototype files, local slices L2b, L7, L8, L9. (owner, slice prompt 2026-12-23)
- Questions to the owner go through the root session, one at a time, each with its own context and table. (owner, slice prompt 2026-12-23)

## Shared references

- `_bmad-output/planning-artifacts/epics.md`, "Story 12.4a" (the acceptance criteria are the contract) and "Story 12.4" (the operations, AD-57)
- `_bmad-output/planning-artifacts/epic-readiness/epic-12-readiness.md` (carry its corrections into the story)
- `_bmad-output/implementation-artifacts/` Story 12.4 story file (facts for this page)
- `_bmad-output/project-context.md`, block "Planned changes in flight: Epic 11 and Epic 12", and `_bmad-output/project-rules/security.md`, `frontend-ui.md`, `testing.md`; `backend-database.md` only to read how the table is guarded
- Auth surface: `auth-surface.ratchet.test.ts` and the moderator e2e specs (fake-auth stack, `E2E_FAKE_AUTH`, moderator and plain-user storage states)
- Existing moderator pages: `apps/web/src/app/[locale]/moderator/`, `apps/web/src/features/moderation/`; backend `apps/backend/src/lib/outbound-links/outbound-link-blocks.ts` (read only)

## Story 12.4a

- Process tier Full (auth); cloud; web only. Operations already served (`requireModerator`): `Query.outboundLinkBlocks(includeDeleted)`, `Mutation.addOutboundLinkBlock`, `Mutation.deleteOutboundLinkBlock(id, action)`. Table `outbound_link_blocks` (`kind` HOST or LINK, `host`, `target_id`, `reason`, `created_by_user_id`, `created_at`, `deleted_at`); list not paged (at most 500, newest first). (owner, slice prompt 2026-12-23)
- Acceptance: a non-moderator cannot reach the page or the mutations; a new entry takes effect at once on `/go/` (no-store), for past events too; the page shows each entry's reason and who added it; works at phone width; follows UI rules; has a case in the accessibility suites. An event-link entry is keyed by event id plus URL hash, so it does NOT follow an event merge (a host entry does). Tests: a non-moderator is refused at the page and at the mutations; a moderator adds and removes an entry. (owner, slice prompt 2026-12-23)
- OPEN, must be put to the owner with a table at story creation: how does a moderator point at ONE link (a LINK entry)? Read how `/go/{id}` ids are derived (Story 12.4, AD-57) and what the add operation accepts, then propose the simplest input (for example pasting the `/go/{id}` address). If the page can only offer host entries without an API change, say so and STOP before any API work: that is a scope change, escalate to the owner. (owner, slice prompt 2026-12-23)

### Relayed answer 2026-12-23 (owner)

- Question: Story 12.4a: how does a moderator point at ONE link (a LINK entry)? Options: paste the `/go/{id}` address or bare id into one box; host entries only; a "Block this link" action on the event page.
- Answer: Paste the /go/ address (Recommended): one box accepts `https://<site>/go/el_...`, `/go/ro_...` or the bare id; the page extracts the id with `parseOutboundLinkId`; an ordinary web address is refused with a clear message. Web only, no API change. (owner, popup of the root session, 2026-12-23)
- Request: 6e0b1b1e-3d1a-4d86-85d2-23553cf4ed39

### Relayed answer 2026-12-23 (owner)

- Question: Pre-Coding Approval Gate for Story 12.4a (tab "Link blocks" in Moderator Tools, host and pasted-/go/-address entries, Remove with confirm and no Restore control, creator shown as a user id, web only plus one pure id reader in `packages/domain`).
- Answer: Approve
- Request: gate-12.4a-1798033637792-1
- Pre-Coding Approval Gate: APPROVED as written in the story file, including the tab placement, no Restore control and the two accepted limits. (owner, popup of the root session, 2026-12-23: "Approve")

### Relayed answer 2026-12-23 (owner)

- Question: Story 12.4a dev finished but left the story at `in-progress` (browser specs run only in CI; Task 8 screenshots not made; 34 unrelated `apps/infrastructure` test failures uninvestigated). Resume into code review, open the draft PR first, or stop?
- Answer: Resume into review (Recommended). (owner, popup of the root session, 2026-12-23)
- Status after dev: in-progress

### Relayed answer 2026-12-23 (owner)

- Question: Code review round 1 of Story 12.4a: 0 decision-needed, 16 patch items (3 medium, 13 low). Apply all 16 or a subset?
- Answer: Apply all 16 (Recommended): the follow-up round fixes every patch; status stays at most `review`, never `done`. (owner, popup of the root session, 2026-12-23)

### Relayed answer 2026-12-23 (owner)

- Question: Story 12.4a review round 2: the kind chip of each entry should use the shared `Badge` (review 1 patch 9), but `Badge` is not exported from `@festgrid/ui` and AC 10 allows no `packages/ui` change. Keep the local span and reword the story, export `Badge` from `packages/ui`, or use `StatusBadge`?
- Answer: Export Badge. This is a scope change outside AC 10 (a small `packages/ui` export, no API, schema or database change); the owner decided it knowing it needs an extra dev round. (owner, popup of the root session, 2026-12-23: "Export Badge")
- Request: c64eab87-fe96-4b76-bdf1-c51763ce5335

### Relayed answer 2026-12-23 (owner)

- Question: Story 12.4a review round 2 left 9 open patch items (4 medium, 5 low, 0 decisions). Apply all 9 with one extra dev round and a third review, or stop?
- Answer: Apply all 9 (Recommended): resume with `--extra-followup 12.4a`; one more dev round, then review 3; status stays at most `review`, never `done`. (owner, popup of the root session, 2026-12-23)
- Request: extra-followup-12.4a

### Relayed answer 2026-12-23 (owner)

- Question: Story 12.4a review round 3 (last possible) left 3 low patches (story-text contradictions; failed-remove alert possibly off screen; repeated identical form alert silent for a screen reader), no decisions, no further round. Open the draft PR with the 3 listed as open, fix them by hand first, or stop?
- Answer: Draft PR, 3 items open (Recommended): commit the review-3 notes, merge master, open an early DRAFT code PR so CI runs the browser specs; the 3 low items go in the PR text for the owner to decide after CI. Status stays `review`, never `done`. (owner, popup of the root session, 2026-12-23)

### Owner instruction 2026-12-23

- Set Story 12.4a to `done` and merge code PR #415 when its required checks are green. This replaces "never set done" and "never merge the code pull request" for this story and this PR only; merging deploys production (web only, no migration). (owner, chat of the root session, 2026-12-23: "set story to done and merge when green")

### Relayed answer 2026-12-23 (owner)

- Question: PR #415 CI: the first browser axe run of the Link blocks tab found `label-content-name-mismatch` on the shared navbar profile trigger (a visible count digit before the name, the spoken name has the count after it). Fix the navbar label, scope the scenario to the tab content, or stop?
- Answer: Fix navbar label (Recommended): a real fix in the shared profile trigger (`packages/ui/src/core/app-shell/AppShell.tsx`), a scope change outside this story's files (web/ui only). Merge when green, as already instructed. (owner, popup of the root session, 2026-12-23)

### Root decision 2026-12-23 (not an owner answer; recorded for the owner to review)

- Second CI finding on PR #415: the open `ConfirmActionDialog` in dark mode fails `color-contrast` (hard-coded `bg-white` surface under inherited light text). Fixed in the shared primitive (`packages/ui/src/core/confirm-action-dialog.tsx`: `bg-card text-card-foreground`), with a test; same class of fix the owner chose for the navbar. Not a loosened rule. Every other use of the dialog gets the card surface too (a visible change only if `--card` differs from white).
