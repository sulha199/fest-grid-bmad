# Decisions for slice E13, Story 13.1, pull request 2 of 2: web moderator screen (batch s-E13-b)

Handed to every child of the batch with `--decisions <this file>`. A child applies what is written
here without asking, and asks about everything else.

Batch `s-E13-b` builds part B of Story 13.1 (AC 16, Tasks 10 and 11), branch `claude/s-E13-b-preview` from `master` (a UI story, so the branch gets a Vercel preview, `CLAUDE.md` section 7). Root session title `root E13 2026-12-30`.
Start condition checked by the root on 2026-12-30: part A is merged (pull request #593) and, after the hotfix (pull request #594), the `Deploy Infrastructure to AWS` job on `master` is green; `master` shows the story `in-progress`, so no new claim pull request is needed.

## For every story in this batch

- Scope is **part B of Story 13.1 only**: AC 16, Tasks 10 and 11, "Part B reference lists" and "Part B tests" in the story file. Part A is built and merged; do not build it again. Stories 13.2 to 13.5 are not part of this batch. (owner, 2026-12-30, root session: "lanjut part B Story 13.1")
- The API of part A is in production. This batch is web only: no backend, migration, infrastructure or GraphQL schema change. If something in AC 16 cannot be built without one, ask. (`epics.md` "Story 13.4" "API first"; story file "Two pull requests, API first")
- The story ends with this batch: dev sets `review`, a clean review sets `done`, as usual. The `in-progress` lines of `decisions/s-E13.md` were for part A only. (owner, 2026-12-29, `decisions/s-E13.md`: "`done` travels with part B")
- Autopilot (owner, 2026-12-29, root session: "jalankan auto pilot. hanya teruskan ke saya jika ada perubahan penting"): the root answers routine questions itself and approves a pre-coding gate whose plan follows the epic and AD-63; one extra follow-up round is allowed when only `patch` items remain. It still goes to the owner: a change to an acceptance criterion, scope, architecture or product behaviour, anything about production data, a review layer that did not run, and every merge of a code pull request.
- A code review that asks how to handle its `patch` findings is answered "Leave as action items". (owner, 2026-12-04, `root-consultant-spec.md` section 11.1)
- No production database, no AWS, no writer credential, no paid scrape, no Gemini run. Local Postgres from `scripts/cloud-db-setup.sh` only. (`epic-11-12-execution-slices.md`, "Running a cloud slice")
- The repository is public: no real post URLs, captions, account or event names, post ids, keys, tokens or database URLs in any committed file or pull request text. Fictional fixtures only. (`CLAUDE.md` section 5)
- The story diff for a review is `git diff origin/master...HEAD` (part B only).

## Shared references

- `_bmad-output/planning-artifacts/epics.md`, headings "Epic 13: Event Groups" and "Story 13.1: Add event groups with detectors behind switches and moderator review actions"
- `_bmad-output/planning-artifacts/festgrid-architecture-spine.md`, heading "AD-63"; also AD-5, AD-6, AD-7
- `_bmad-output/project-context.md` and the area rule files `frontend-ui.md` and `testing.md`
- `_bmad-output/specs/ritual-session-orchestrator/decisions/s-E13.md`, section "Story 13.1" (the owner's answers of part A still apply: both web and skill, free-text rename in the web)

## Story 13.1

- A new member that attaches to a group a moderator already reviewed does **not** put the group back into "waiting for review". Only new groups wait, as today and as AD-63 says; no backend change. (owner, 2026-12-30, question of the root session: "Tidak, biarkan")
- The screen lists all active groups, newest first, each with its "waiting for review" mark, as AC 16 says. The deferred offset-cursor finding of review round 2 concerns the `needsReview` filter; if the screen uses that filter, it must not skip groups after a review action. (story file, AC 16 and "Review Findings (round 2)")
- The other open `[Defer]` lines of the earlier reviews (group repair and retry) are not part of this batch. (story file, "Review Findings (round 3)": "Story 13.3 or part B", left to Story 13.3 by the root as no acceptance criterion of part B asks for it)
- Infrastructure tests in this cloud sandbox need `NODE_EXTRA_CA_CERTS=/root/.ccr/ca-bundle.crt`, and backend geolocation tests need a non-empty `GEOAPIFY_API_KEY` (a dummy such as `test-api-key`); failures without them are the sandbox's, not the story's.

### Autopilot up to the merge, 2026-12-30

- Run part B on autopilot, including the merge and the status updates; ask the owner only when a decision would have to change. (owner, 2026-12-30, root session: "jalankan auto pilot. termasuk merge dan update status. hanya tanya ke saya jika ada perlu perubahan keputusan.")
- Applied by the root: when the reviews are done and the tests pass, the root opens the pull request, merges it when its checks are green, watches the deploy and moves the status. This replaces, for this batch, "every merge of a code pull request" above. `patch` items that remain after the pipeline's last round are fixed by one more session and are not a question for the owner.

### Extra follow-up round after the second review, 2026-12-30

- The second review of part B left `patch` items only: run one extra follow-up round and a third review. (applied by the root under the autopilot rule above, owner 2026-12-29 and 2026-12-30; the owner was not asked this question)
- Infrastructure and backend tests in this sandbox: a failure that comes from a leftover row of an earlier test run in the local database is not the story's; remove the row in the local database and rerun.

### Relayed answer 2026-12-30 (owner)

- Question: The second review left patch items. Run one extra follow-up round?
- Answer: Yes, one extra follow-up round and a third review, then stop (owner, --extra-followup).
- Request: extra-followup-13.1
- Note by the root: the script words this as the owner's answer. The owner was not asked this question; the root passed `--extra-followup` under the autopilot rule above.

### Fix of the third review's patches, 2026-12-30

- Fix the seven unchecked `[Review][Patch]` items under "### Review Findings (round 3)" of part B (the second heading of that name in the story file). One `bmad-dev-story` session outside the pipeline does it; there is no further review round. (applied by the root under "Autopilot up to the merge", owner 2026-12-30)
- When they are fixed, the tests of the touched package pass and lint passes, set the story to `done` (story file and its `sprint-status.yaml` row). The `[Defer]` lines are not part of this work.
- The fix of the tab-click patch may remove dead code together with the test that only proves it; do not keep a test that passes without the behaviour it names.
