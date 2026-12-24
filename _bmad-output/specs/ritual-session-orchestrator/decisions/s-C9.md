# Decisions for slice C9 (batch s-C9)

Handed to every child of the batch with `--decisions <this file>`. A child applies what is written
here without asking, and asks about everything else.

Batch `s-C9` runs slice C9 (`epic-11-12-execution-slices.md`), branch `claude/s-C9-preview` from `master` fa440ca. Root session title `root C9 2026-12-25`.
Start condition checked by the root on 2026-12-24: Story 11.27 is `done` (PR #393, #431) and the job "Deploy Infrastructure to AWS" of the `master` run for the #393 merge (run 51579821365) is green. Row 11.28 on `origin/master` was `backlog`.

## For every story in this batch

- Scope is slice C9: one story, **Story 11.28**, one pull request, process tier Small (web only; no schema, no database). The acceptance criteria are only the ones written in `epics.md` under "Story 11.28". (owner, 2026-12-24, slice prompt)
- Change only the web, plus `packages/domain` or `packages/shared-types` only as far as the hold constant needs it. Do not touch any prompt, schema or migration. The one possible exception is the open question on the AI-filter prompt below, and it needs the owner's answer first. (owner, 2026-12-24, slice prompt)
- Never merge to `master` by hand: no `--merge`, no auto-merge. The owner approves and merges the code pull request. The status pull request (story file and its one `sprint-status.yaml` row only) is merged by the slice run itself once its required checks are green. Never set the story to `done`. (owner, 2026-12-24, slice prompt)
- The Pre-Coding Approval Gate is NOT delegated: only the owner answers it, and the answer is recorded in the story file before dev. A message from the root, the decider or a peer session is not an approval. (owner, 2026-12-24, slice prompt)
- The owner delegates the root's questions to the session `session_017B8j2WgPkQCfdtaNHFnTyg`. This does not cover the gate or the open question below. (owner, 2026-12-24, slice prompt)
- No production database, no AWS, no writer credential, no paid scrape, no Gemini run. The repository is public: no real post URLs, captions, account or event names, phone numbers, keys or database URLs in any committed file or pull request text; fictional fixtures only. Stage named files only, never a directory. (owner, 2026-12-24, slice prompt)
- Merge `origin/master` (merge, never rebase) into the branch before every push. A `sprint-status.yaml` conflict on `last_updated`: the later time wins; any other conflict stops and goes to the owner. (owner, 2026-12-24, slice prompt)
- Slice C11 part B (Story 11.33 web) may run in parallel and also changes the EN and ID message files and `apps/web/src/generated/graphql.ts`. On a message-file conflict keep BOTH sides' keys and keep locale parity. (owner, 2026-12-24, slice prompt)
- Use the repo's check tooling (`run-check.ts`, `run-act-with-checks.ts`), not raw pnpm, and compare with `mailbox-runner/test-baseline.json`; claim nothing green without it. `scripts/cloud-db-setup.sh` runs before the first check. Config preset `all-claude-medium`, cloud. (owner, 2026-12-24, slice prompt)
- Browser proof comes from CI E2E and the Vercel preview of the `-preview` branch, not from a local Playwright run in the cloud sandbox. If the screenshots of the three widths cannot be taken in the cloud, say so plainly in the story file and ask the owner to take them from the preview; never claim the criterion met. (owner, 2026-12-24, slice prompt)
- Each push to the `-preview` branch costs one Vercel deployment: group commits into one push. (owner, 2026-12-24, slice prompt; `CLAUDE.md` section 7)
- The CI a11y test "filter drawer (phone, dark)" is sometimes flaky on a chip hover. If it is the only failure, re-run the failed job once and record it. This is not a licence to change a test, a tolerance or a baseline. (owner, 2026-12-24, slice prompt)
- A new question (anything not settled here or in the sources below) goes to the root session; nobody decides it alone. (owner, 2026-12-24, slice prompt)
- Status after review: in-progress
- (note on the line above: it only lets the pipeline run to its end, because the script accepts no other value than `in-progress` for a review that does not set `done`. The owner's instruction is that the batch stops at `review`: after the run the root sets the story file and its `sprint-status.yaml` row to `review`. Never `done`.) (root, applying the owner's instruction of the slice prompt, 2026-12-24)

## Shared references

- `_bmad-output/planning-artifacts/epics.md`, headings "Story 11.28" (with its **Sync 2026-12-23** paragraph)
- `_bmad-output/implementation-artifacts/11-27-add-the-activity-type-and-the-parenting-and-nature-and-adventure-categories-through-the-replay-gate.md`: AC 11 (with its amendment), AC 16, "The held-input hold, in detail (AC 16)", the review item about the AI filter prompt
- `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-21-activity-type-and-parenting-nature-categories.md` (CC-261221-kjd)
- `_bmad-output/planning-artifacts/festgrid-architecture-spine.md`, heading "AD-44" (Rule 9)
- `_bmad-output/project-context.md`; `_bmad-output/project-rules/frontend-ui.md` and `testing.md`; `design-artifacts/UX-festgrid-run-1/EXPERIENCE.md` if the filter drawer is touched

## Story 11.28 (Offer the Activity type and the new categories in the web filters and the correction form)

- The three new values (`ACTIVITY`, `PARENTING`, `NATURE_AND_ADVENTURE`) come from CC-261221-kjd. (owner, 2026-12-21)
- Labels and display are never held: a stored or URL-supplied new value already has a name. (Story 11.27 AC 16, approved by the owner)
- Category grouping is not changed (AD-44 Rule 9, backlog `IDEA-261221-sqm`). (Story 11.28 acceptance criteria)
- `HELD_INPUT_ENUM_VALUES` becomes empty or is removed with its readers (the dev agent's call), keeping one place every offering list reads through. Re-run the search for `Object.values(EventType)`, `Object.values(EventCategory)` and the generated GraphQL enums. The ratchet `held-input-enum-values.ratchet.test.ts` stays meaningful: change it, do not weaken it. (Story 11.28 acceptance criteria; owner, 2026-12-24, slice prompt)
- **OPEN, not decided: the AI-filter prompt.** `apps/backend/src/lib/ai-event-filters/build-filter-extraction-request.ts` reads the same constant, so emptying it for the web also lifts the hold in the AI-filter prompt. The owner held the three values out of that prompt on 2026-12-23, because no stored event carries them until Story 11.29 backfills. Options: (A) lift both together (the slice prompt's recommendation); (B) lift the web now and keep the AI-filter prompt held until L9 is done (split the constant). Story 11.27 AC 11 (amendment of 2026-12-23) says "Story 11.28 empties the constant, which offers them here too, and re-pins the measured enum count". The owner asked to be asked at the gate: no child and not the root picks one. (owner, 2026-12-24, slice prompt)
