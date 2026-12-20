# Decisions for slice C5b, part A (Story 12.3a, API only)

Handed to every child of the batch with `--decisions <this file>`. A child applies what is written
here without asking, and asks about everything else.

Batch `s-C5b-parta` runs slice C5b (`epic-11-12-execution-slices.md`). Story 12.1c, the first story of the slice, was merged
in pull request 352 on 2026-12-17 and is `done` on `master`, so the pipeline skips it. Part B (web) is its own batch and
pull request, started only after this part is merged and its `deploy-infrastructure` job is green.

## For every story in this batch

- Never merge by hand; a merge to master deploys production. Open the pull request, the owner approves and merges each one. No `--merge`, no auto-merge. (owner, 2026-12-11 standing rule; owner, 2026-12-20, slice prompt)
- No production database, no AWS, no writer credential, no real captions or event names, no paid scrape, no Gemini run. (owner, standing rule; owner, 2026-12-20, slice prompt)
- The repository is public: no real post URLs, captions, account or event names, post ids, keys, tokens or database URLs in any committed file or PR text. Fictional fixtures only. Phone numbers are personal data. Stage named files only, never a directory. (owner, standing rule)
- Use the repo's own check tooling (`run-check.ts`, `run-act-with-checks.ts`), not raw pnpm. Rebuild `packages/domain` and `packages/database` dist before backend tests. The failures listed in `mailbox-runner/test-baseline.json` fail on a clean master: compare against it; do not claim green without it. (owner, standing rule)
- Cloud session: config preset `all-claude-medium`; `scripts/cloud-db-setup.sh` runs before the first check. (owner, 2026-12-20, slice prompt)
- One story in flight at a time: create-story, dev-story, code-review. The status pull request (claim) comes first, before any code. Merge `origin/master` into the branch before every push. (owner, 2026-12-20, slice prompt; CLAUDE.md section 6)
- Shared files that can conflict with parallel work: `sprint-status.yaml`, `epics.md`, `packages/domain/src/events/index.ts` (barrel: on a conflict keep BOTH sides' exports), `packages/domain/src/public-api.test.ts`. Merge `origin/master` into the branch before every push.
- The Story 12.1b backfill apply (slice L6) stays on hold and is not part of this slice: do not run it, do not change the backfill script. The owner repeats the dry run after 12.1c merges. (owner, 2026-12-20, slice prompt)
- Gate decisions are recorded in the story file. Ask the owner only for a new decision. Questions go to the root session, which puts them to the owner. The Pre-Coding Approval Gate is never answered by the root or the decider on its own: the owner approves it and the approval is recorded in the story file before dev starts. (owner, 2026-12-20, slice prompt; owner, 2026-12-17)

## Shared references

- `_bmad-output/planning-artifacts/epics.md`, heading "Story 12.3a: Mark a registration option whose destination hides its target" (acceptance criteria and Deploy order) and "Story 12.3: Read registration options through a separate uncached query that returns safe descriptors only"
- `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-17-registration-link-rule.md`, "Proposal 3" (the caution mark)
- `_bmad-output/planning-artifacts/festgrid-architecture-spine.md`, headings AD-55, AD-56 and AD-57 (no network call, so the SSRF review is not touched)
- `_bmad-output/implementation-artifacts/12-3-read-registration-options-through-a-separate-uncached-query-that-returns-safe-descriptors-only.md` and `12-1c-pick-registration-links-by-label-path-and-platform-hints.md` (what was built; `getDestinationHost`, `REGISTRATION_PLATFORM_HINTS`)
- `_bmad-output/planning-artifacts/epic-readiness/epic-12-readiness.md`, findings about public root fields, deploy order and GraphQL skew
- `_bmad-output/planning-artifacts/prds/festgrid-prd-2026-07-10-2047/prd.md`: grep FR131 and read only the relevant section (the file is about 200 KB)
- `_bmad-output/project-context.md`, block "Planned changes in flight: Epic 11 and Epic 12", and the area rule files its index lists (`backend-database.md`, `security.md`, `testing.md`)

## Story 12.3a (Mark a registration option whose destination hides its target)

- This batch is **part A only, API only**: the field `RegistrationOptionDescriptor.destinationKind` (`DIRECT`, `SHORTENER`, `LINK_HUB`) and the one function `classifyDestinationHost` in `packages/domain` with the two host lists from the story's first acceptance criterion. Computed at read time; nothing stored, no network call, no migration. (owner, 2026-12-20, slice prompt: "part A = API"; epics.md Story 12.3a, Deploy order)
- Part B (web: the query document, the caution mark with its accessible name and EN and ID text, the `DESIGN.md` and `EXPERIENCE.md` entries) is NOT in this batch. The only `apps/web` file allowed is the regenerated, committed `apps/web/src/generated/graphql.ts`. No `.graphql` document and no UI file under `apps/web`. (owner, 2026-12-20, slice prompt: part B starts only after part A is merged and deploy-infrastructure is green, because web deploys before the API)
- GraphQL change is additive only (a new output field and a new enum; nothing removed). `pnpm --filter web run check:graphql-skew` must pass; never add an exception to make it pass, stop and ask the owner. (epics.md Story 12.3a, Deploy order; the Story 0.56 check)
- Every file that mentions the new field joins `ALLOWED_READERS` in `apps/backend/src/schema/registration-options.read.ratchet.test.ts` with its reason and the story, in this pull request. (epics.md Story 12.3a, third acceptance criterion)
- Process tier Full (GraphQL schema change). (epics.md Story 12.3a, Note)
- Use fictional fixtures: made-up event names and hosts such as `tickets.example.test`; the real shortener and link-hub hosts may appear only in the two lists and their tests.
- Question for the gate (a question, not a decision): the story ships in two pull requests, but the pipeline expects `review` after dev and `done` after review. Whether Story 12.3a stays `in-progress` after the review of part A (and moves to `done` with part B) is the owner's call, per `pipeline-design.md` "Status rule for a multi-part story". Put it to the owner at the gate with a recommendation; do not set `done` for the story in this batch before the owner says so.
- Status after dev: in-progress
- Status after review: in-progress
- Status rule decided: Story 12.3a stays `in-progress` after the dev and the review of part A; `review` and `done` travel with part B, and the owner decides `done`. Part A's pull request carries no status change beyond what is already on master. (owner, 2026-12-20, answer to the gate question; recommendation accepted)
- Pre-Coding Approval Gate: approved by the owner on 2026-12-20 (answered "Approve" through the root session's question; request gate-12.3a-1797734652060-1). Record it in the story file's gate section before dev starts.

### Relayed answer 2026-12-20 (the owner): review stop

- Question: the pipeline stopped at the code review of Story 12.3a part A ("bmad-code-review changed nothing, even after a resume"); the review was clean (0 decision-needed, 0 patch, 0 defer) and changed no file because the status rule keeps the story `in-progress`. How to continue?
- Answer: Finish by hand. The root records the clean review in the story file, runs lint, build and tests through the repo's check tooling against `test-baseline.json`, merges `origin/master`, pushes and opens the part A pull request (no merge). The script's end-of-slice review is skipped and the pull request says so. The script's guards are not edited.
- Source: owner, 2026-12-20, AskUserQuestion in the root session.
