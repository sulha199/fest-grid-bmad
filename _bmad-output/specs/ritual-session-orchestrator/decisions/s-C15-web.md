# Decisions for batch s-C15-web (slice C15, pull request 2 of 2: web)

Handed to every child of the batch with `--decisions <this file>`. A child applies what is written
here without asking, and asks about everything else.

Batch `s-C15-web` runs slice C15 (`epic-11-12-execution-slices.md`, Epic 15 wave 2, lane A), branch `claude/s-C15-web-preview` from `master` 6afd8b4. Root session title `root C15 2026-12-25`.
The API half (batch `s-C15-api`, pull request 485) is merged. Its decisions are in `decisions/s-C15-api.md`.

## For every story in this batch

- Scope is the web part of Story 15.3 only: AC 9 to 14, Tasks W1 to W5. Story 15.5 is `done`. Do not rebuild the API; a change to it is made only where an acceptance criterion of the web part cannot be met without it. (slice manifest "two pull requests (API, then web)"; applied by the root)
- Run in auto mode. (owner, 2026-12-24, root session command)
- The owner delegates the root's questions to the session `session_017B8j2WgPkQCfdtaNHFnTyg`. (owner, 2026-12-24, root session command)
- The Pre-Coding Approval Gate is delegated, for slices C13 and C15: the decider approves it when a file and heading settle it. (owner, 2026-12-24, question of the root session)
- The delegate session answers factual questions from recorded decisions only. A gate the decider cannot settle, and any change to an acceptance criterion, scope or architecture, goes from the root to the owner. (root, applying the delegate session's stated limit of 2026-12-24)
- The root merges the code pull request once every required check is green and no review item is open. A merge to `master` deploys to production. A child never merges, and the script runs without `--merge`. (owner, 2026-12-24, question of the root session)
- A conflict in an `_bmad-output` file where each side only added its own new block is resolved by keeping both, without asking, and reported. A conflict listed in table 6.3 of `discovery-shared-contracts.md` is resolved without asking. Any other conflict goes to the owner. (owner, 2026-12-25, question of the root session)
- The repository is public: no real post URLs, captions, account or event names, keys, tokens or database URLs in any committed file or pull request text. (`CLAUDE.md` section 5)
- The branch name ends in `-preview`, so a push costs one Vercel deployment: group commits into one push. (`CLAUDE.md` section 7)

## Shared references

- `_bmad-output/planning-artifacts/discovery-shared-contracts.md`, section 4 (web contracts) and section 6
- `_bmad-output/planning-artifacts/epics.md`, heading "Story 15.3"
- `_bmad-output/planning-artifacts/festgrid-architecture-spine.md`, headings "AD-68" and "AD-69"
- `_bmad-output/planning-artifacts/ux-designs/ux-festgrid-2026-12-24/`
- `_bmad-output/project-context.md` and the area rule files `_bmad-output/project-rules/frontend-ui.md` and `testing.md`

## Story 15.3 (web part)

- The gate of this story was approved in batch `s-C15-api` for the whole story file. (`decisions/s-C15-api.md`, "Gate approval 2026-12-25")
- The day-grouping function stays in this story; no prerequisite story. (`decisions/s-C15-api.md`, "Story 15.3", answer to gate 2)
- The Settings tab is named "Privasi" ("Privacy") while `personalizationAvailable` is false, "Privasi dan personalisasi" once it is true. (owner, 2026-12-25)
- The History page makes view recording live, so the legal documents change in this pull request: apply `CLAUDE.md` section 8 (both documents, both languages, `lastUpdated` in all four files), describing only what this pull request ships: the history itself, the keep switch, clear all and the 90-day delete. Personalization is off and is not described. (`CLAUDE.md` section 8; applied by the root)
- Before the page is written, read the entries of `_bmad-output/implementation-artifacts/deferred-work.md` from the code reviews of Story 15.3 and slice C15 that concern `events(history: true)` (for example `totalCount` is 0). (root)
- Status after dev: review

### Relayed answer 2026-12-26 (delegate: decider)

- Question: Code review of Story 15.3 (web) is done: 0 decision-needed, 11 patch, 4 defer, 4 dismissed. The findings are written to the story file under 'Review Findings (round 4, web batch s-C15-web)'. Main patches: the undefined shadow-hard class, no error UI for a failed next page, a wrong toast when 'turn off and delete' fails, no a11y suite cases for the real History and Privacy pages, and a send-after-sign-out toast. How should the 11 patches be handled?
- Answer: Leave as action items
- Source: _bmad-output/specs/ritual-session-orchestrator/root-consultant-spec.md#11.1 Follow-up round (replaces "stop" for patch items only, one round)
- Request: 130d2831-7d06-430b-82ca-a1eb6bafb870

## HOLD 2026-12-26: row of Story 16.4

- The dev step of Story 15.3 was held because the row of Story 16.4 went `backlog` to `in-progress`. Checked: it is the claim of another session on `origin/master` (pull request 488), brought in by the merge of master; the row equals `origin/master` and this batch did not edit it. Accepted with `--accept-held 16.4` under the owner's rule of 2026-12-24 (`decisions/s-C6-partb-api.md`; applied by the root).

## Story 15.3 (web): after the second review, 2026-12-26 (owner)

- Fix the nine open items of "Review Findings (round 2, web batch `s-C15-web`)" in one small session, with no third review, and set Story 15.3 to `done` in the story file and in `sprint-status.yaml`. The end-of-slice review and CI check the result. (owner, 2026-12-26, question of the root session)

## After the slice review, 2026-12-26 (owner)

- Fix the five patches of `slice-ledgers/C15-review-2.md` in one small session, with no further review, then open the pull request; the root merges it when CI is green. (owner, 2026-12-26, question of the root session)
- History Next and Previous must later load the next page instead of stopping (FIND-261226-31a); not built in this pull request. (owner, 2026-12-26)
- The privacy controls move from the Account Settings tab to the page `/settings/privacy` with its user-menu entry, in this pull request, as AC 11 of Story 15.3 and contracts section 4 on `master` say (pull request 487). The merge conflicts of that master are resolved by combining both sides: the moderator-only rules of master and the viewed-history text of this branch. (owner, 2026-12-26, question of the root session)

## End of batch s-C15-web, 2026-12-26

- Story 15.3 is `done`; the privacy controls are at `/settings/privacy`; the five patches of slice review 2 are fixed (not reviewed again, by the owner's answer). The pull request follows.
