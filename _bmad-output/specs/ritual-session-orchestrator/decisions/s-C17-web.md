# Decisions for batch s-C17-web (slice C17, pull request 2 of 2: web)

Handed to every child of the batch with `--decisions <this file>`. A child applies what is written
here without asking, and asks about everything else.

Batch `s-C17-web` runs slice C17 (`epic-11-12-execution-slices.md`, Epic 15 wave 3), branch `claude/s-C17-web-preview` from `master` 8a307ee. Root session title `root C17 2026-12-26`.
The API half (batch `s-C17-api`, pull request 508) is merged and deployed (2026-12-27). Its decisions are in `decisions/s-C17-api.md`.

## For every story in this batch

- Scope is Story 15.7 and the web parts of Stories 15.8 (AC 13 to 20), 15.9 (AC 17 to 22) and 15.10 (AC 15 to 21). Do not rebuild the API; a change to it is made only where an acceptance criterion of the web part cannot be met without it. (slice manifest "API pull request first, then web")
- Run in auto mode.
- The owner delegates routine choices to the root; only important decisions go to the owner. (owner, 2026-12-27: "do it. i delegate to you. don't ask me again unless it's important decision")
- Pre-Coding Approval Gate: it may be approved without the owner when the story matches `epics.md`, `discovery-shared-contracts.md` and the UX design and asks for no new product choice. A change to an acceptance criterion, scope or architecture, or a new user-visible behavior that no document settles, goes to the owner. (root, applying the owner's delegation of 2026-12-27)
- The gates of Stories 15.8, 15.9 and 15.10 were approved for the whole story file in batch `s-C17-api`. (`decisions/s-C17-api.md`)
- A code review that asks how to handle its `patch` findings is answered "Leave as action items". (owner, 2026-12-04)
- Status after dev: `review`. Status after review: `done` (the web part completes each story).
- The root merges the code pull request once every required check is green and no review item is open. A merge to `master` deploys to production. A child never merges, and the script runs without `--merge`. (owner, 2026-12-26, question of the root session)
- A conflict where each side only added its own new block is resolved by keeping both, and reported. A conflict listed in table 6.3 of `discovery-shared-contracts.md` is resolved without asking. A clash of behavior goes to the owner. (owner, 2026-12-27 delegation; `decisions/s-C15-web.md`)
- Before the code is written, read the entries of `_bmad-output/implementation-artifacts/deferred-work.md` from Stories 15.8, 15.9, 15.10 and slice review C17 that concern the web batch (for example `setNotInterested(true)` answering `false` means the mark is not stored). (root)
- Legal documents: apply `CLAUDE.md` section 8 to the web diff, describing only what is built and reachable. The personalization server switch stays off. (`CLAUDE.md` section 8)
- The repository is public: no real post URLs, captions, account or event names, keys, tokens or database URLs in any committed file or pull request text. (`CLAUDE.md` section 5)
- The branch name ends in `-preview`, so a push costs one Vercel deployment: group commits into one push. (`CLAUDE.md` section 7)

## Shared references

- `_bmad-output/planning-artifacts/discovery-shared-contracts.md`, section 4 (web contracts) and section 6
- `_bmad-output/planning-artifacts/epics.md`, headings "Story 15.7" to "Story 15.10"
- `_bmad-output/planning-artifacts/festgrid-architecture-spine.md`, headings "AD-68" and "AD-69"
- `_bmad-output/planning-artifacts/ux-designs/ux-festgrid-2026-12-24/`
- `_bmad-output/project-context.md` and the area rule files `_bmad-output/project-rules/frontend-ui.md` and `testing.md`

## Story 15.7: gate questions, 2026-12-27 (root, under the owner's delegation)

- A small, reversible UI detail that no document settles (for example the message for a failed action the user started) is decided by the root and reported to the owner; it is not an important decision in the owner's sense. (root, applying the owner's delegation of 2026-12-27; this narrows the gate rule above)
- A failed refresh that the user started (pull or "Segarkan") shows the error toast `refreshFailed` as AC 6 says. The automatic refresh of a stale list stays silent. The UX row "Build failed" still holds: the old list or the date order stays, with no error page. (root, 2026-12-27; the same pattern as the UX row "Tidak tertarik failed to save: error toast")
- The other `[ASSUMPTION]` points are used as written: the pull numbers come from the UX, the impression event and its two properties from contracts 4.4. (`discovery-shared-contracts.md`, section 4)

### Gate approval 2026-12-27

- Pre-Coding Approval Gate: approved by the root under the owner's delegation of 2026-12-27, not by the owner in person (the script words every answer as the owner's).

## HOLD 2026-12-27: rows of Stories 1.5, 1.6 and 11.38

- The dev step of Story 15.7 was held because three rows outside the slice went `review` to `done`. Checked: each row equals `origin/master`; they are moves of other sessions brought in by a merge of master, and this batch did not edit them. Accepted with `--accept-held 1.5,1.6,11.38` under the owner's rule of 2026-12-24 (`decisions/s-C6-partb-api.md`; applied by the root).

## Story 15.7: code review decision, 2026-12-27 (owner)

- Question: the first Discovery list request of a signed-in viewer waits for the `getMySettings` answer, although AC 12 says the first request is not delayed while the personalization switch is off. Answer: keep the code and reword AC 12 ("Accept the wait"). AC 12 then says: for a signed-in viewer the first list request waits for the settings answer (needed to know whether a control arm exists); a signed-out visitor is not delayed; no viewer waits for the flag, and none reads it, while `personalizationAvailable` is false. (owner, 2026-12-27: "Keep code, reword AC 12")

### Relayed answer 2026-12-27 (owner)

- Question: Code review of Story 15.7 found one decision. For every signed-in user the first Discovery list request waits for the `getMySettings` answer (to know whether a control arm exists), even though the personalization server switch is off today. AC 12 says the first request is not delayed when the switch is off; the story file records the wait as a deviation. How should it be handled?
- Answer: Accept the wait
- Request: 1339fb77-1409-4906-855e-ef58467f28d5

## HOLD 2026-12-27: rows of Stories 11.39 and 11.39a

- The follow-up step of Story 15.7 was held because the row of Story 11.39 went `backlog` to `in-progress` and a row for Story 11.39a appeared. Checked: both equal `origin/master`; they are another session's claim and new row, brought in by a merge of master. Accepted with `--accept-held 11.39a,11.39` under the owner's rule of 2026-12-24 (applied by the root).

## Story 15.7: after the second review, 2026-12-27 (root, under the owner's delegation)

- The 14 open `patch` items of "Review Findings (round 2)" get one more follow-up round (`--extra-followup 15.7`). Several are real defects (for example a refresh that can restore a signed-out viewer's list, a page lost while scrolling), and the owner chose one more round each time before (`decisions/s-C17-api.md`). (root, applying the owner's delegation of 2026-12-27; reported to the owner)

### Relayed answer 2026-12-27 (owner)

- Question: The second review left patch items. Run one extra follow-up round?
- Answer: Yes, one extra follow-up round and a third review, then stop. Given by the root under the owner's delegation, not by the owner in person (the script words every answer as the owner's).
- Request: extra-followup-15.7

## Story 15.7: after the third review, 2026-12-27 (root, under the owner's delegation)

- Fix the 9 open items of "Review Findings (round 3)" in one small session, with no further story review, then set Story 15.7 to `done` in the story file and in `sprint-status.yaml`. The end-of-slice review and CI check the result. (root, applying the owner's delegation of 2026-12-27 and the owner's same choice for Stories 15.3 and 15.10; reported to the owner)
- The Acceptance Auditor of round 3 ran only in part (its `git diff` calls were refused). The end-of-slice review must check the acceptance criteria of Story 15.7 that it did not read (AC 1, 4, 5, 7 to 9, 11 and 13 to 17) against the code. (root)

## Story 15.8: prototype part of AC 13, 2026-12-27 (root, under the owner's delegation)

- Do not edit `design-artifacts` and do not derive a new frame. The three dots in the card's parity prototype and its visual-audit manifest entry are deferred to a `bmad-ux` run: record it in `deferred-work.md`, on the backlog board and in the Completion Notes as open, with the reason. The existing parity entries stay green. The live card, its tests and a11y cases are built as AC 13 says. (root, applying the owner's delegation of 2026-12-27; nothing a user sees changes; reported to the owner)

### Relayed answer 2026-12-27 (owner)

- Question: Story 15.8 AC 13 says the card's parity prototype and its visual-audit manifest entry "get the three dots". The only design source for the dots is the PNG mockup kartu-titik-tiga.png, option A. The prototype frames under design-artifacts/.../prototypes/neobrutalism/frames are the owner's markup and are generated unchanged by build-frames.mjs. They are checked against their source by compare-frames.mjs, and the prototype-parity skill says never to edit design-artifacts. The live card, tests, a11y suites, locales and rules are done. How should I handle the prototype and manifest part?
- Answer: Defer to a bmad-ux run (Recommended). Given by the root under the owner's delegation, not by the owner in person (the script words every answer as the owner's).
- Request: 07480a47-3934-4463-af63-22b65f725ac4

## Story 15.8: after the second review, 2026-12-27 (root, under the owner's delegation)

- Fix the 7 open items of "Review Findings (round 2)" in one small session, with no further story review, then set Story 15.8 to `done` in the story file and in `sprint-status.yaml`. The end-of-slice review and CI check the result. The items are well specified, and a third round costs a full review and test run against the same usage limit. (root, applying the owner's delegation of 2026-12-27; reported to the owner)
- The end-of-slice review checks these 7 fixes in the code, first the automatic next-page fetch (it must stop after a failed or empty fetch). No reviewer of round 2 reported reading the whole of `frontend-ui.md`, so the end-of-slice review reads it in full. (root)

## HOLD at Story 15.9's development, 2026-12-27 (root)

- The development session merged `origin/master` into the branch and resolved the conflicts itself (merge commit `3deff30`). The root checked the result: no line added by either side is missing, except one in `home-content.tsx` where this branch's name for the value replaces master's (`listHasNextPage`). Lint and build passed after the merge; a full test run is still owed before the pull request. (root, applying the owner's delegation of 2026-12-27; reported to the owner)
- The script held the step for the rows of Stories 16.3, 16.5, 17.1, 17.1a, 17.2, 17.3 and 17.4. All seven equal `origin/master`, so they are other sessions' moves and are accepted (`--accept-held`, the owner's standing rule of 2026-12-24). (root)

## Story 15.9: next-batch limit, 2026-12-27 (root, under the owner's delegation)

- "At most twice per visit" stands as AC 18, AD-66 rule 8 and contracts 4.2 write it. A refresh does not reset the call counter; the code is what has to change. A sign-out or account switch (`clear()`) still resets it, and the give-up and crossing flags may reset on a new pin. The other choice (2 calls per pinned list) would change an acceptance criterion and an architecture rule, so it is not the root's to make. (root, applying the owner's delegation of 2026-12-27; reported to the owner)

### Relayed answer 2026-12-27 (owner)

- Question: Story 15.9 (web part, next batch on scroll), AC 18 says the next batch is called "at most twice per visit" (also AD-66 rule 8 and contracts 4.2). Review round 1 found that a user refresh (pull-to-refresh, a new pin of the list) reset the counter to 0, so each refresh allows 2 more calls. The dev kept that reset (code: discovery-list-store.ts `pin` sets nextBatchCalls: 0 and clears give-up and crossing) and wrote the reason only in the Completion Notes and frontend-ui.md. The server budget (30 minutes, 6 per day) still caps the real cost. Which rule do you want?
- Answer: Per visit. Given by the root under the owner's delegation, not by the owner in person (the script words every answer as the owner's).
- Request: 4187692b-fce9-43f7-ae90-4c0e47e42c80

## Story 15.9: after the second review, 2026-12-27 (root, under the owner's delegation)

- Fix the 7 open items of "Review Findings (round 2)" in one small session, with no further story review, then set Story 15.9 to `done` in the story file and in `sprint-status.yaml`. Same handling as Story 15.8; the end-of-slice review and CI check the result. (root, applying the owner's delegation of 2026-12-27; reported to the owner)
- The end-of-slice review checks these fixes in the code, first the call counter across a refresh, the batch that could be lost after a call in flight, and the order of a batch and a stale rebuild. (root)

## Story 15.10: the personalization default, 2026-12-28 (root, under the owner's delegation)

- Story 15.10 keeps "on by default" as built. The permanent documents were amended on 2026-12-27 to "off by default" (AD-68, AD-76, PRD FR168) and they give that change to other stories: `epics.md` says "Story 17.1 makes the change" (API, column default, data migration; in progress in another session), and Story 17.1a changes the web (the consent screen and the 18+ confirmation in Settings) after the web parts of 15.7 to 15.10 are merged. Changing it here would do 17.1's work twice. This is not a new choice: the owner already decided opt-in first. (root, 2026-12-28; reported to the owner)
- Gate, to record in the story file: the server switch `DISCOVERY_PERSONALIZATION_ENABLED` must not be turned on before Stories 17.1 and 17.1a are live. (root)

### Relayed answer 2026-12-28 (owner)

- Question: Story 15.10 (Control personalization in Settings), review round 2 (last). The story (AC 15, AC 3, migration 0114, the page's `personalizationEnabled ?? true`, the test fixtures) says personalization is ON by default. The architecture spine AD-68, amended 2026-12-27 (AD-76, `festgrid-architecture-spine.md` line 4289), says `user_settings.personalization_enabled` default is **false**, also with no settings row, and backlog row FIND-261227-skw records 'launch with opt-in first'. The story header says the spine wins. The story never records this deviation. Which should the review record?
- Answer: Keep true until Epic 17. Given by the root under the owner's delegation, not by the owner in person (the script words every answer as the owner's).
- Request: 8ce24dba-c7a8-4475-a37d-954d60266ace

## Story 15.10: after the second review, 2026-12-28 (root, under the owner's delegation)

- Fix the 3 open items of "Review Findings (round 2)" in one small session, with no further story review, then set Story 15.10 to `done` in the story file and in `sprint-status.yaml`. Same handling as Stories 15.8 and 15.9; the end-of-slice review and CI check the result. (root, applying the owner's delegation of 2026-12-27; reported to the owner)
- The end-of-slice review checks these 3 fixes in the code, first that a refetch in flight cannot bring the old switch value back. (root)

## Slice review 2, 2026-12-28 (root, under the owner's delegation)

- Fix the 2 open patch items of `slice-ledgers/C17-review-2.md` in one small session, with no third review. CI and the full test run check the result. (root, applying the owner's delegation of 2026-12-27; reported to the owner)
- Item 1: the order a visit first shows stays for the whole visit (15.7: the visit is frozen). When the settings answer comes after the 3 s wait and a list is already pinned, the arm does not change, and the experiment flag is not read for that visit, so the visit is not counted in an arm it did not see. The server switch is off, so no user meets this today. (root)
- Item 2: every favorite write goes through the `favorite-cache.ts` helpers. (root)
