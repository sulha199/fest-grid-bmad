# Decisions for batch s-C6d (slice C6d, Story 12.8a)

Handed to every child of the batch with `--decisions <this file>`. A child applies what is written
here without asking, and asks about everything else.

## For every story in this batch

- Never merge a pull request by hand; never pass `--merge`; the owner approves every merge of a code pull request. Never set a story to `done`: the owner decides. (owner, standing rules; slice prompt 2026-12-22)
- Status pull request (story file and `in-progress` row only): the script of this slice run merges it itself when its required checks are green. (owner, popup of the root session, 2026-12-22: "Script merges it"; the rule of 2026-12-20, CLAUDE.md section 6)
- No production database, no AWS, no writer credential, no paid scrape, no Gemini run. Local Postgres from `scripts/cloud-db-setup.sh` only. (owner, standing rule)
- The repository is public: no real captions, post URLs, account or event names, phone numbers, keys or database URLs in any committed file, PR text or decisions file. Fictional fixtures only; phones in fixtures are fictional and clearly fake. Stage named files only, never a directory. (owner, standing rule)
- Use the repo's own check tooling (`run-check.ts`, `run-act-with-checks.ts`), not raw pnpm. Rebuild `packages/domain` and `packages/database` dist before backend tests. Two backend tests (`returns CAPACITY_EXHAUSTED when capacity unavailable`, `trigger-brightdata-for-target`) fail on a clean Linux run: compare with `mailbox-runner/test-baseline.json`. (owner, slice prompt 2026-12-22)
- Merge `origin/master` (merge, never rebase) into the branch before every push. A `sprint-status.yaml` conflict on `last_updated` or neighbouring rows: later time, higher status per row; any other conflict goes to the owner. A local session works at the same time on slice L8 (Story 11.27) and touches the same status file. (owner, slice prompt 2026-12-22)
- Open review patches: the root asks the owner after each review round and records the answer here with its provenance. No answer from another batch or story is reused. A violation reported by CI is a finding in new code, never a loosened rule, tolerance or skip. (owner, slice prompt 2026-12-22)
- Deploy order: API only. The pull request body must say that merging deploys (`deploy-infrastructure` runs on every push to master) and that no migration is included. (owner, slice prompt 2026-12-22)
- Out of scope, never touch: slice L8 and Stories 11.27, 11.28, 11.29 (extraction prompt, shared-types enums, web filters, fingerprints, request-lock fixtures); Story 12.5a (slice C6c), 12.4a, 12.6, 12.2; any UI or `design-artifacts/`; backlog row `BUG-261220-zhp` (purging `unprocessed_scraper_payloads`); local slices L1, L2b, L7, L9. (owner, slice prompt 2026-12-22)
- Questions to the owner go through the root session, one at a time, each with its own context. The Pre-Coding Approval Gate is the owner's: never answered by the root or the decider; the approval is recorded in the story file before dev starts. (owner, slice prompt 2026-12-22)

## Shared references

- `_bmad-output/planning-artifacts/epics.md`, "Story 12.8a: Blank post captions 30 days after their events end" (the acceptance criteria are the contract), "Story 12.8: Detect registration phones deterministically, scrub free text and delete them after the event"
- `_bmad-output/planning-artifacts/epic-readiness/epic-12-readiness.md` and `epic-11-readiness.md` (carry their corrections into the story)
- `_bmad-output/implementation-artifacts/12-8-detect-registration-phones-deterministically-scrub-free-text-and-delete-them-after-the-event.md` (Dev Notes name the exact files; read its open action items and backlog `FIND-261220-x9l` and say which apply to Story 12.8a)
- `_bmad-output/planning-artifacts/festgrid-architecture-spine.md`: AD-55, AD-56, AD-30, AD-40, AD-8
- PRD `_bmad-output/planning-artifacts/prds/festgrid-prd-2026-07-10-2047/prd.md`: FR133 privacy amendment, section 3.16, AD-40 Rule 9 wording (grep, relevant sections only)
- `_bmad-output/project-context.md`, block "Planned changes in flight: Epic 11 and Epic 12", and `_bmad-output/project-rules/backend-database.md`, `security.md`, `testing.md`

## Story 12.8a

- Process tier Full; cloud; API only; no migration, no GraphQL schema change, no UI, no locale key. If the story needs one of those it escalates to Full+ and stops for the owner. (owner, slice prompt 2026-12-22)
- What it does (the acceptance criteria rule): a counted step of the existing 5-minute job-engine sweep (the sweep that runs `deleteExpiredRegistrationPhones`, `apps/backend/src/lib/events/delete-expired-registration-phones.ts`, called from `apps/backend/src/lib/job-engine/run-job-engine-sweep.ts`) sets `posts.content` to `null` once every event linked through `event_posts` (live or soft-deleted) is past its end by 30 days; a post with an event inside the window, or with no linked event, is untouched. The event end is `buildEventWithinRetentionCondition` (`packages/graphql-select/retention-sql.ts`) with a 30-day grace, built next to it, never a second date rule. Blank is `null`, never `''`; `CURATOR_GUIDE` captions stay cleared at extraction. The moderator re-extract preview of a blanked post takes the existing path of a post whose caption is not stored; say so in the infra docs and the PRD (AD-40 Rule 9), and prove by a test that the preview does not crash or write on a blanked post. The step is capped per run and logs a count only, never a caption or a post id. Update `docs/infrastructure/2-backend.md` (and `3-database.md` if the data model text changes). (owner, slice prompt 2026-12-22)
- Questions the Gate 1 and Gate 3 passes must answer, in the story file (owner, slice prompt 2026-12-22):
  - List every reader of `posts.content` of posts older than 30 days after their events end (by grep, not memory): the moderator re-extract preview, the re-extraction engine, the Story 11.15 layer-2 re-read (confirm it reads stored captions of ACTIVE events only), the extraction eval and replay gate tooling (confirm their sets are copies outside the database and never read `posts.content`), search and dedup code, the web and any GraphQL field that returns the caption. For each: still correct when the caption is `null`?
  - Is `posts.content` nullable in the schema and in every reader's types (no reader assumes a string)?
  - `BUG-261220-zhp` (never-purged `unprocessed_scraper_payloads`) is out of scope; note whether the payload also holds the caption.
  - One-time catch-up: on the first run after deploy every post whose events ended more than 30 days ago is eligible at once. State the cap per run, how long the catch-up takes at 5-minute runs, and that it cannot lock `posts` for long.
- Event with no schedule rows: a post with any linked event that has no schedule row is left untouched (the date rule stays the one builder with a 30-day grace, plus an extra "has a schedule" check, because a blank cannot be undone). (owner, popup of the root session, 2026-12-22: "Keep the caption (Recommended)")

### Relayed answer 2026-12-22 (owner)

- Question: Story 12.8a blanks a post caption for good once every event linked to the post is 30 days past its end. The shared retention builder `buildEventWithinRetentionCondition` treats an event with NO schedule rows as already past (fail closed). That is right for deleting a phone, but a blank cannot be undone. If the sweep reuses the builder as it is, a post linked to an event with no schedule rows is blanked on the next 5-minute tick, even if the event is new. What should the caption sweep do with such an event?
- Answer: Keep the caption (Recommended): a post with any linked event that has no schedule row is left untouched; same builder with a 30-day grace plus an extra 'has a schedule' check. (owner, popup of the root session, 2026-12-22)
- Request: 52a6437e-d952-40d8-bd17-90a3169f1c47
- Pre-Coding Approval Gate: APPROVED as written in the story file, including the two guards of AC 7 and the cap of 500 posts per statement x 10 statements per run. (owner, popup of the root session, 2026-12-22: "Approve")
- Review 1 open patches (4: race test, "re-checks the predicate" wording, re-extract phone-option assertion, overstated completion notes): apply all 4; status stays at most `review`, never `done`. (owner, popup of the root session, 2026-12-22: "Apply all 4 (Recommended)")

### Relayed answer 2026-12-22 (owner)

- Question: Code review of Story 12.8a (range a835040..HEAD): 0 decision-needed, 4 patch, 3 defer (backlog row FIND-261222-qf4), about 12 dismissed. The 4 patches: (1) the AC 8 race test does not test the write-time re-check or overlapping sweeps; (2) the code comment and 2-backend.md say the write re-checks the predicate against a later-committed link, which is false (same statement snapshot; only an uncommitted link is covered by the row lock); (3) the AC 4 test's phone-options assertion cannot fail, since the held caption has no number and the reuse of the seeded event is not asserted; (4) the completion notes overstate (baseline count, AC 8, EXPLAIN plan not recorded). How should I handle the patches?
- Answer: Apply every patch
- Request: e8ac9fdf-9c07-4ae2-b415-2de49ecd4ea7
- Status of Story 12.8a: the owner set it to `done` after review 1 (patches applied); this replaces the "at most review" line above for this story. The status reaches master only with the code pull request, which the owner merges. (owner, popup of the root session, 2026-12-22: "Set it to done (Recommended)")
- Code pull request of slice C6d: open it with auto-merge enabled, after the end-of-slice review is done. This replaces "never merge" for this pull request only; merging deploys production. (owner, chat of the root session, 2026-12-22: "also make the PR with auto-merge enabled")
- End-of-slice review 1 of C6d, 2 patches (resolved-time-zone boundary test; widen the `content = null` write scan of the ratchet): apply both. (owner, popup of the root session, 2026-12-22: "Apply both (Recommended)")
