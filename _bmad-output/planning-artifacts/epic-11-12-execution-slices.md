# Epic 11 and 12: execution slices (cloud and local)

Backlog `CC-261124-vjh`. Written 2026-11-29. Stories and dependencies: `epics.md`; readiness corrections: `epic-readiness/epic-11-readiness.md` (carry them into each `bmad-create-story`).

## Rule

- **Cloud:** the story can be written and verified with the repository, a local Postgres and the test suites alone.
- **Local:** the story needs production data, AWS, the writer credential, a Gemini replay on real posts, or files that exist only on the owner's machine (owner rule 2026-11-29).

## Order

**Status on 2026-12-29 (UTC), for people.** Read from `sprint-status.yaml`, the merged pull requests and the branches on that day.

- **Running:** C23 (Scout cached list, branch `claude/s-C23`, no pull request yet) and L15 (only Story 11.40 is left).
- **Can start now:** E13 (Story 13.1 only).
- **Waiting:** C24, C25 and C26 (in that order after C23); L7 (a sample of would-merge decisions); L9 (Story 11.40, which closes L15); L10 (shadow period); L14 (L10).
- **Done:** every other slice.

Each slice is one batch and one pull request. A slice starts only when the slices it names are merged into `master`. Every merge to `master` deploys production, so the owner approves each merge.

**Resliced 2026-12-12** (`sprint-change-proposal-2026-12-12-epic-11-12-reslice-and-event-groups.md`, Part D). Done before the reslice: C1 (11.9, 11.19, 0.55), C2 (11.1, 11.3, 11.5, 11.22), C5 (12.1, 12.1a, 12.3, 12.4), C8 (0.57, PR #318), C3 (11.13), C4a (11.23: PR #335, 2026-12-16) and L3 (11.4: PRs #327, #329, #330, #333; status PR #334, 2026-12-16; its Task 7.2 is merged, its seven round 3 patches are backlog rows FIND-261216-gc2, -w3z, -y0x, -95x, -df0, -oan, -r9c). They stay in the table and the manifest, marked done, as history and as the slices the tooling tests resolve. The old slices L1 to L5 and C3 to C7 are replaced by the rows below them. Story 12.5a (Register call to action, split from 12.5 by PR #313) has its own slice C6c since 2026-12-17 (`sprint-change-proposal-2026-12-17-registration-link-rule.md`, CC-261217-njt): it waits for C6a (12.5), C5b (the registration rule, 12.1c, and the caution mark, 12.3a), C6b (WhatsApp and phone, 12.8 and 12.10) and L6 (the 12.1b backfill, apply after 12.1c). C6a is left as it was, because a running slice's hash must not change.

| Slice | Where | Stories, in order | Needs | Status |
|---|---|---|---|---|
| C1 Stop new wrong pins | cloud | 11.9, 11.19, 0.55 | nothing | done |
| C2 Foundations | cloud | 11.1, 11.3, 11.5, 11.22 | nothing (11.3 ships a production migration) | done |
| C5 Registration data and links | cloud | Epic 12 readiness check, then 12.1, 12.3, 12.4 | nothing (independent of Epic 11) | done |
| C8 Trusted client IP and per-IP limit | cloud | 0.57 | nothing (Story 12.10 uses it) | done (PR #318) |
| C3 Derivations | cloud | 11.13 (two PRs: API, then web) | nothing (runs in parallel with the extraction slice) | done |
| L3 Extraction v2 | local | 11.4 | nothing (runs in parallel with the derivations slice) | done (2026-12-16); 7 deferred patches are backlog rows |
| C6a Action bar and event page | cloud | 12.5, then 11.25 (one package: one batch, one pull request, one screenshot review) | C3 (done) | done 2026-12-18: Story 12.5 and Story 11.25 shipped as one package (PR #341, with the API field in PR #357 merged and deployed first); the owner decided `done` in chat ("putuskan done saja"); the manual checks at 320 to 1280 px (F4) were NOT done and stay unticked; open for the owner: four English fallbacks in `SubscribedAccountCard.tsx`, the split-view story (decision DP) |
| L6 Registration backfill | local | 12.1b | nothing | done 2026-12-18: 12.1b merged (PR #340); after Story 12.1c the dry run planned 116 inserts and the owner applied them (116 applied, 0 skipped; fingerprint `db782635b5da`); the second dry run planned 0; the run record is in the story file; nothing left to run |
| C5b Registration rule | cloud | 12.1c, 12.3a | nothing | done 2026-12-20: Story 12.1c merged 2026-12-17 (PR #352); Story 12.3a shipped as two pull requests, part A (API, PR #365, deploy green) and part B (web, PR #368, deploy green); the caution mark has no screen yet (the owner chose "mark only, no reader"): Stories 12.5a and 12.6 must show it (backlog row FIND-261220-mnl); the 12.1b apply (L6) stays the owner's step; added 2026-12-17 by CC-261217-njt |
| C6b WhatsApp and phone | cloud | 12.8, 12.10 | C6a | done 2026-12-22: Story 12.8 (PR #371) and Story 12.10 in three pull requests, part A (API, PR #373), part A2 (API, tiered budget, PR #375) and part B (web, PR #377), deploys green; the owner decided `done` for both stories on 2026-12-22 with open items kept in the story files and the backlog (12.8: 11 action items and backlog FIND-261220-x9l; 12.10: the 7 allow-list hosts to confirm, the `sourceIp` check FIND-261211-23c, and manual keyboard, visual, device and replay checks, all still not done); added 2026-12-17 by CC-261217-njt |
| C6c Register button | cloud | 12.5a | C6a, C5b, C6b, L6 | done 2026-12-23: Story 12.5a (PR #408, web only); the owner set `done`; not verified: device and screen-reader checks and production data; added 2026-12-17 by CC-261217-njt |
| C6d Caption blanking | cloud | 12.8a | C6b | done 2026-12-22: Story 12.8a merged (PR #387, API only, no migration, deploy green); the first production sweep after the deploy blanked 2696 captions (counts only; the owner checked it in local session `session_017B8j2ZyiNnXUvWCdue1dzP` on 2026-12-22); the owner set `done`; deferred items are backlog rows FIND-261222-qf4 and FIND-261222-gfo; added 2026-12-22 by the owner |
| C4a Tier merge shadow | cloud | 11.23 | L3 | done (PR #335, 2026-12-16); the switch `TIER_MERGE_ENABLED` is off; 4 deferred findings are backlog row FIND-261216-vpd |
| L4 Backfill | local | 11.11, then 11.15 | L3, C3 | done at merge (11.11: PR #355, 11.15: PR #358, 2026-12-19); 11.11 production backfill applied 2026-12-19 (3612 writes, drift 0; race-pack dry run found 0 to act on); 11.15 production run done 2026-12-19 (804 posts read for about US$36; 412 writes applied; drift 0); the race-pack dry run stays at 0 events to act on |
| C4 Card and race pack | cloud | 11.14, 11.10 | C3 (for the card), L3 (for the race pack) | done: Story 11.10 (PR #347, merged 2026-12-17) and Story 11.14 (PR #412, merged 2026-12-23: the dummy-date label on the grid card; while it shows, the status pill says "Upcoming", owner answer in the story file) |
| C6e Blocklist moderator page | cloud | 12.4a | C5 | done: Story 12.4a (PR #415, merged 2026-12-23); split off slice C6 on 2026-12-23 (owner) |
| C6 Registration rest | cloud | 12.6 | C6a, C6c, L3 | done: Story 12.6 in parts A (PR #423), B (API PR #438, web PR #461) and C (PR #429), all merged 2026-12-24; 12.4a moved to slice C6e on 2026-12-23 (owner); 12.8 and 12.10 moved to C6b on 2026-12-17 |
| L1 Pin repair | local | 11.16 | nothing; owner go-ahead per apply | done 2026-12-23: Story 11.16 is `done` in sprint-status (pull requests #398, #399 and #403; the production run record is in the story file); nothing left to run |
| L2 Replay gate | local | 11.2 | before any new prompt change | done 2026-12-22: Story 11.2 merged (PR #382, deploy green) and the owner set `done`; the tool is proven offline on a synthetic set, the live steps (Gemini key, fresh caption set, labels) belong to the first release it gates (L8); split on 2026-12-22 by the owner: Story 12.2 moved to L2b |
| L2b QR decoding | local | 12.2 | L2 | done 2026-12-30: Story 12.2 merged (PR #578), switched on in production, the owner set `done`; the post-release memory check is still open |
| E13 Event Groups | cloud | 13.1, 13.2, 13.4, 13.3, 13.5 (Epic 13 in `epics.md`; the split of multi-place events and the pre-step of the first story run locally) | L4, duplicate sweep, AD-63, readiness check | ready for Story 13.1 only; all five stories are `backlog`. The local POC is done and its results are on master (PR #546); AD-63, the PRD and `epics.md` carry the measured values (PR #545, 2026-12-28). Order (amended 2026-12-28): 13.1, then 13.2 and 13.4, then 13.3 and 13.5, so do not run the whole slice at once. Still open: the moderator group actions of 13.1 have no design; whether the 13.1 group writer may pull older events into a group is not decided; the programme card of 13.4 is not designed; 13.3 runs locally and waits for the duplicate sweep (80% of reachable pairs; 53.8% on 2026-12-28); 13.5 waits for proof that push notifications arrive (BUG-073) |
| L7 Shadow decision | local | 11.24 | C4a plus a sample of 10 would-merge decisions | not started (11.24 is `backlog`); waits for a sample of 10 would-merge decisions (C4a is done; the count in production was not checked) |
| L8 Taxonomy release | local | 11.27 | L2 | done: Story 11.27 (PR #393, merged 2026-12-24); one pull request with the gate report; added 2026-12-21 by CC-261221-kjd |
| C9 Taxonomy in the web | cloud | 11.28 | L8, after its deploy-infrastructure job is green | done: Story 11.28 (PR #443, merged 2026-12-24; the owner checked the labels on production, PR #448) |
| L9 Taxonomy backfill | local | 11.29 | L8, merged and deployed; L15 (Story 11.39 deployed) | done: Story 11.29 applied to production on 2026-12-30 from a hand-labelled list (20 events), no re-read |
| C10 Core-name clue in shadow | cloud | 11.30 | nothing | done: Story 11.30 (PR #424, merged 2026-12-24, AWS deploy green); shipped dark behind the switch DEDUP_CORE_NAME_CLUE (its current value was not checked) |
| L11 Core-name and activity-pair measurement | local | 11.32 | nothing | done: Story 11.32 (PR #421, merged 2026-12-24); the production counts of 2026-12-24 found 0 eligible pairs (NOT MATERIAL), so the labelling and route steps were not used (run record in the story file) |
| L10 Core-name switch decision | local | 11.31 | C10, L11, plus one to two weeks of shadow log after that deploy | not started (11.31 is `backlog`); C10 and L11 are done; waits for one to two weeks of shadow log after the C10 deploy of 2026-12-24, so not before 2026-12-31; the owner labels before reading the log; the old-pair scan needs a go-ahead per apply; the labelling can share the session of the tier-merge shadow decision |
| L13 Month-date measurement | local | 11.36 | nothing | done: Story 11.36 (PRs #444 and #451, merged 2026-12-24); counts recorded, no name filter (PR #455) |
| C11 Month precision column and readers | cloud | 11.33 (part A API, part B web) | nothing | done: Story 11.33 part A (API, PR #426) and part B (web, PR #446), both merged 2026-12-24; manual visual check done (PR #458) |
| C12 Month rule in shadow | cloud | 11.35 | C10, C11 | done: Story 11.35 (PR #463, merged 2026-12-25, AWS deploy green); shipped dark behind the switch DEDUP_MONTH_PLACEHOLDER (its current value was not checked) |
| L12 Month-only extraction release | local | 11.34 | L8, C11, L13 | done: Story 11.34 (PR #480, merged 2026-12-26; marked done after the gate, merge and a green deploy, PR #504) |
| L14 Month rule switch decision | local | 11.37 | C12, L12, L10 | not started (11.37 is `backlog`); C12 and L12 are done; waits for L10, then two to four weeks of shadow log with month items; the owner labels before reading the log; the stored-pair scan needs a go-ahead per apply |
| L15 Public Service type | local | 11.38, then 11.39a, then 11.39, then 11.40 | nothing | done: 11.38 (verdict A), 11.39a, 11.39 (PR #537) and 11.40 (PR #573) are `done` (2026-12-30) |

Notes:
- **Status column:** as of 2026-12-27 (UTC), for people. The program reads `where`, `needs` and the stories from the manifest and `sprint-status.yaml`, not this column; update it when a slice starts or ends.
- **Row order = working order** (proposal Part D): done slices first, then the running one, then the next ones in the order they should be started. A row's place is not a dependency; `Needs` is. The manifest below keeps its own order.
- Slices that need nothing can start at once; run cloud slices one at a time anyway: they share `sprint-status.yaml` and `epics.md`.
- **Process tiers** (owner P1): every story carries Full, Light or Small in `epics.md`; Light or Small escalates to Full on a database write, a GraphQL schema change or auth.
- **11.14 precondition (updated 2026-12-23):** met by the neobrutalism prototypes (owner decision 2026-12-20, built in PR #367) for everything except the dummy-date label, which no frame shows; the label's placement was confirmed by the owner on 2026-12-23; the status pill for a flagged date was answered at the creation of Story 11.14 ("Upcoming" while the label shows).
- Stories that add a sweep step or a library (11.13, 11.11, 12.8, 12.2) update `docs/infrastructure/` in the same change.
- 12.4 derives link ids with a keyed hash. Its secret is a CDK-created placeholder like the existing seven (owner decision, 2026-12-02): no local step and nobody creates it by hand first.
- **Taxonomy change (2026-12-21, `sprint-change-proposal-2026-12-21-activity-type-and-parenting-nature-categories.md`, CC-261221-kjd):** slices L8, C9 and L9 add the `ACTIVITY` type and the `PARENTING` and `NATURE_AND_ADVENTURE` categories. L8 waits for L2 (Story 11.2, the gate only; Story 12.2 is the slice L2b since 2026-12-22) because adding an enum value changes the main prompt and schema (the gate rule); C9 and L9 wait for L8's deploy, which the board cannot check.
- **Dedup core-name clue (2026-12-23, `sprint-change-proposal-2026-12-23-dedup-core-name-clue.md`, CC-261223-ed3):** slices C10, L11 and L10. C10 (Story 11.30) and L11 (Story 11.32) need nothing and can run beside the card and taxonomy slices (no prompt change, so no replay gate); L10 (Story 11.31) waits for both and for a shadow log of one to two weeks after the C10 deploy, which the board cannot check. All three come before the duplicate sweep of E13 is measured and before or together with Story 13.1.
- **Month-only dates (2026-12-23, `sprint-change-proposal-2026-12-23-month-only-event-dates.md`, CC-261223-j4n):** slices L13, C11, C12, L12 and L14. L13 (Story 11.36, read-only) and C11 part A (Story 11.33) need nothing; C11 part B waits for its own part A deploy and for C4 (the same card date line); C12 (Story 11.35) waits for C10 and C11; L12 (Story 11.34) changes the main prompt, so it waits for L8's deploy as well as C11 and L13; L14 (Story 11.37) waits for C12, L12, L10 and a shadow period. None of them blocks E13 (AD-63 note).
- **Public Service type (2026-12-25, `sprint-change-proposal-2026-12-25-public-service-event-type.md`, CC-261225-sda):** slice L15 (Stories 11.38 POC, 11.39 build through the replay gate, 11.40 web inputs). It needs nothing and can start now; L9 (Story 11.29) now waits for Story 11.39's deploy so the backfill is read once, with the final second-call fingerprint, and gains target group G4 for PUBLIC_SERVICE; L12 stays after L9 (one replay gate at a time). The `Youth & Student` category was dropped by the owner.
- 11.5 and 11.7 port POC rules. The hand-labelled sets are not in the repository, so cloud tests use made-up fixtures. A re-check on the real labels is a local step in L2.

## Epic 15 (Personalized Discovery): two parallel lanes

Added 2026-12-24. Three waves of two slices; the two slices of a wave have no `needs` between them and run in two root sessions at the same time. A wave starts when both slices it needs are merged and their stories are `done`.

| Slice | Where | Stories, in order | Needs | Status |
|---|---|---|---|---|
| C13 Ranking module | cloud | 15.1 | nothing | done: Story 15.1 (PR #462, merged 2026-12-25) |
| C14 Tables and read contract | cloud | 15.2, 15.4 | nothing | done: Stories 15.2 and 15.4 (PR #460, merged 2026-12-25) |
| C15 History and personal build | cloud | 15.3, 15.5 | C13, C14 | done: Stories 15.3 and 15.5 (API PR #485, merged 2026-12-25; web PR #490, merged 2026-12-26) |
| C16 Anonymous order and daily run | cloud | 15.6, 15.11 | C13, C14 | done: Stories 15.6 and 15.11 (PR #481, merged 2026-12-25) |
| C17 Discovery screens | cloud | 15.7, 15.8, 15.9, 15.10 | C15, C16 | done: Stories 15.7 to 15.10 (API PR #508, merged 2026-12-27; web PR #540, merged 2026-12-28) |
| C18 Frequent users and merged list | cloud | 15.12 | C15, C16 | done: Story 15.12 (PR #503, merged 2026-12-26, AWS deploy green) |

Notes for Epic 15:
- **Before wave 1:** run `bmad-epic-readiness-check` for Epic 15 once, in one session, and merge its report. Both lanes read it.
- **Shared code:** C14 (Story 15.4) creates `apps/backend/src/lib/discovery` with the candidate loader, the bucket writer and the read pipeline, so that wave 2 adds to it and does not create it twice. The two wave 1 slices share one contract by text only: the candidate fields in Stories 15.1 and 15.4.
- **Wave 2 overlaps:** both slices edit `resolvers.ts`, that folder and the Notifier Lambda. Merge whichever is ready first (C16 may go before C15, owner 2026-12-25); the other then merges `origin/master`. Conflicts listed in table 6.3 of `discovery-shared-contracts.md` are resolved without asking. In C16 the Story 15.11 job stays in its own branch of the Notifier and does not touch the daily sweep that Story 15.3 edits.
- **Wave 3 overlaps:** both slices edit `resolvers.ts` and `apps/backend/src/lib/discovery`. C18 is small: merge it before the API pull request of C17 when it is ready first; the later one merges `origin/master`.
- **Shared contracts (waves 2 and 3, 2026-12-25):** `discovery-shared-contracts.md` holds the shared types, signatures, names, the owner of each shared file and the merge notes (section 6). Both sessions of a wave read it before they create a story.
- **Merge one at a time:** every merge to `master` deploys. The API is deployed before the web that uses it (AD-69 rule 5).
- **UI stories** (15.3, 15.7 to 15.10) use a `-preview` working branch (`CLAUDE.md` section 7).
- **Owner steps outside the slices:** create the PostHog flag (15.7); after release, record the build time and the Lambda GB-seconds from production (15.5, 15.11, 15.12); turn the server switch on only after the legal review.

## Epic 16 (Scout)

Added 2026-12-25. Stories and waves: `epics.md`; every shared shape: `scout-shared-contracts.md`. Slices with no `needs` between them can run in two root sessions at the same time.

| Slice | Where | Stories, in order | Needs | Status |
|---|---|---|---|---|
| C19 Data structure and start-time order | cloud | 16.1, 16.2 | nothing | done: Stories 16.1 and 16.2 (PR #486, merged 2026-12-25) |
| C20 Condition, popup, place picker | cloud | 16.4, 16.5, 16.7 | C19 | done: Stories 16.4, 16.5 and 16.7 (PRs #506 and #525, merged 2026-12-27); the manual screen checks of 16.7 are still open (story file) |
| C21 Catalogue version | cloud | 16.3 | C19 | done: Story 16.3 (PR #532, merged 2026-12-27, AWS deploy green) |
| C22 Stored filters and editor | cloud | 16.6, 16.8 | C20 | done: Stories 16.6 (API, PR #552) and 16.8 (web, PR #563), both merged 2026-12-29 |
| C23 Cached list | cloud | 16.9 | C20, C21 | running: Story 16.9 `in-progress` on branch `claude/s-C23`; no pull request yet |
| C24 Scout page | cloud | 16.10 | C19, C22, C23 | not started; waits for C23 (C19 and C22 are done) |
| C25 Bells | cloud | 16.11 | C24 | done: Story 16.11 (API PR #601, merged 2026-12-30; web in the part B pull request, 2026-12-31) |
| C26 Navigation and Feed | cloud | 16.12 | C25 | done: Story 16.12 (merged after the owner confirmed Scout works in production, 2026-12-31); Epic 16 complete |

Notes for Epic 16:
- **API before web:** a story with both halves makes two pull requests, API first; the web one merges after the API deploy is green (contracts, section 12).
- **UI stories** (16.5, 16.7, 16.8, 16.10, 16.11, 16.12) use a `-preview` working branch (`CLAUDE.md` section 7).
- **With Epic 15:** contracts, section 12.1. Story 16.2 is best merged before Story 15.7.

## Epic 18 (Search and Filter Redesign)

Added 2026-12-31. Stories and acceptance criteria: `epics.md` (Epic 18); rules: spine AD-77 to AD-79; UX: `ux-designs/ux-festgrid-2026-12-30/`. One story per slice, run one at a time: the stories form a chain and most of them edit the same query builder or the same panel.

| Slice | Where | Stories, in order | Needs | Status |
|---|---|---|---|---|
| C27 Search over schedules (API) | cloud | Epic 18 readiness check, then 18.1 | nothing | readiness check done 2026-12-31 (`epic-readiness/epic-18-readiness.md`); 18.1 not started |
| C28 Keyword everywhere | cloud | 18.2 | C27, after its AWS deploy is green | not started |
| C29 Day choices | cloud | 18.3 | C28 | not started |
| C30 Search panel | cloud | 18.4 | C29 | not started |
| C31 Easy filter rows | cloud | 18.5 | C30 | not started |
| C32 AI filter coming-soon | cloud | 18.6 (API, then web) | C30 | not started |

Notes for Epic 18:
- **Readiness check first:** C27 runs `bmad-epic-readiness-check` for Epic 18 before Story 18.1 is created; later slices read its report.
- **API before web:** C28 starts only after the deploy of C27 is green (AD-77 rule 5); C32 makes two pull requests, API first. The board checks the merge only, not the deploy.
- **Migration:** Story 18.1 ships a production migration, so its pull request is never auto-merged.
- **UI stories** (18.2 to 18.6) use a `-preview` working branch (`CLAUDE.md` section 7). Story 18.4 also needs a check of Back and the keyboard on a real phone before merge (owner step).
- **Overlaps with other slices:** C28 and C29 edit the query builder that Scout (C24, C25) and saved AI filters also use; C30 removes the filter bar of Feed, which C26 (Story 16.12) reworks. The pull request merged second takes `origin/master` first. Stories 13.2 and 18.x both touch the list query.

## Slice manifest (read by a program)

The table above is for people. This block is what `mailbox-runner/src/resolve-slice.ts` reads before a root session starts a slice: it
refuses a slice that does not exist, one that runs in the other place, a story outside the slice, and a slice whose `needs` are not
`done` on `origin/master`. Quote every story id (`"11.10"`, not `11.10`: yaml reads the second as 11.1). A test fails when this block and
the table disagree, so change both in the same edit.

```yaml
# slice-manifest
slices:
  C1:
    where: cloud
    needs: []
    note: done
    steps:
      - { story: "11.9" }
      - { story: "11.19" }
      - { story: "0.55" }
  C2:
    where: cloud
    needs: []
    note: done
    steps:
      - { story: "11.1" }
      - { story: "11.3" }
      - { story: "11.5" }
      - { story: "11.22" }
  C5:
    where: cloud
    needs: []
    note: done; Story 12.4 ran as three batches and pull requests (parts A, B and C)
    steps:
      - { skill: bmad-epic-readiness-check, epic: 12 }
      - { story: "12.1" }
      - { story: "12.3" }
      - { story: "12.4", parts: [A, B, C] }
  C8:
    where: cloud
    needs: []
    note: done (PR #318); added 2026-12-05 by the owner as the first run of the root pipeline; 0.57 is a prerequisite of 12.10
    steps:
      - { story: "0.57" }
  C6a:
    where: cloud
    needs: [C3]
    note: PR #313 merged 2026-12-16 with 12.5 (still in-progress) and the done 12.5b; 12.5a (split from 12.5) is the slice C6c; Story 11.25 joined this slice on 2026-12-17 (the owner approved the one package "event page = prototype": one batch, one pull request; the slice C3b is removed)
    steps:
      - { story: "12.5" }
      - { story: "11.25" }
  L6:
    where: local
    needs: []
    note: done 2026-12-18 (12.1b merged in PR #340; the apply after 12.1c inserted 116 rows, the second dry run planned 0)
    steps:
      - { story: "12.1b" }
  C5b:
    where: cloud
    needs: []
    note: done 2026-12-20 (12.1c in PR #352, 12.3a part A in PR #365, part B in PR #368); added 2026-12-17 (CC-261217-njt); 12.3a ran as two batches and pull requests (A API, B web after deploy-infrastructure was green)
    steps:
      - { story: "12.1c" }
      - { story: "12.3a", parts: [A, B] }
  C6b:
    where: cloud
    needs: [C6a]
    note: done 2026-12-22 (12.8 in PR #371; 12.10 in PRs #373, #375 and #377); added 2026-12-17 (CC-261217-njt); 12.10 needs 12.5 (all of C6a), 12.8 and 0.57 (done); 12.8 updates docs/infrastructure for the retention sweep step
    steps:
      - { story: "12.8" }
      - { story: "12.10" }
  C6c:
    where: cloud
    needs: [C6a, C5b, C6b, L6]
    note: added 2026-12-17 (CC-261217-njt); L6 is done, including the 12.1b apply of 2026-12-18
    steps:
      - { story: "12.5a" }
  C6d:
    where: cloud
    needs: [C6b]
    note: added 2026-12-22 (owner; Story 12.8a was created on 2026-12-20 at the creation of Story 12.8 and was in no slice); it needs the retention builder and the sweep step of Story 12.8 (done); the sweep step updates docs/infrastructure
    steps:
      - { story: "12.8a" }
  L3:
    where: local
    needs: []
    note: done (2026-12-16, sprint-status 11-4 done); ports the frozen prompts gated by the POC (findings 12.17 and 12.24) with the fingerprint ratchet
    steps:
      - { story: "11.4" }
  C3:
    where: cloud
    needs: []
    note: done; two pull requests (API, then web after deploy-infrastructure is green)
    steps:
      - { story: "11.13" }
  C4a:
    where: cloud
    needs: [L3]
    note: the tier-merge switch ships off
    steps:
      - { story: "11.23" }
  L4:
    where: local
    needs: [L3, C3]
    steps:
      - { story: "11.11" }
      - { story: "11.15" }
  C4:
    where: cloud
    needs: [C3, L3]
    note: the neobrutalism prototypes are the approved card prototype (2026-12-20); the dummy-date label placement was confirmed by the owner 2026-12-23; the status pill for a flagged date says Upcoming while the label shows (answered at the creation of Story 11.14)
    steps:
      - { story: "11.14" }
      - { story: "11.10" }
  L1:
    where: local
    needs: []
    note: each apply needs the owner's go-ahead and the writer role
    steps:
      - { story: "11.16" }
  C6e:
    where: cloud
    needs: [C5]
    note: split off slice C6 on 2026-12-23 (owner "Pisahkan 12.4a"); Story 12.4a depends only on Story 12.4 (slice C5, done) and does not block Story 12.5; process tier Full (auth)
    steps:
      - { story: "12.4a" }
  C6:
    where: cloud
    needs: [C6a, C6c, L3]
    note: 12.6 waits for 12.5a (slice C6c); 12.4a moved to slice C6e on 2026-12-23; 12.8 and 12.10 moved to C6b on 2026-12-17
    steps:
      - { story: "12.6" }
  L2:
    where: local
    needs: []
    note: done 2026-12-22 (Story 11.2, PR #382); built before any new prompt or schema change; split on 2026-12-22 (owner) so that L8 waits for the gate only; Story 12.2 is the slice L2b
    steps:
      - { story: "11.2" }
  L2b:
    where: local
    needs: [L2]
    note: added 2026-12-22 (split from L2); Story 12.2 depends on Story 11.2 and ships last in Epic 12; the memory gate of 12.2 is checked by the owner
    steps:
      - { story: "12.2" }
  L7:
    where: local
    needs: [C4a]
    note: the sample of 10 would-merge decisions, labelled before the log is read, is checked by the owner
    steps:
      - { story: "11.24" }
  E13:
    where: cloud
    needs: [L4]
    note: the table cell is prose; needs lists the slices that cover it, and the duplicate sweep, AD-63 and the Epic 13 readiness check are checked by the owner; 13.3 and the 13.1 pre-step run locally. 2026-12-23 AD-63 written (PLANNED, 9 OPEN owner questions Q1 to Q9), readiness report epic-readiness/epic-13-readiness.md (no new story); duplicate sweep state unknown on master, its 80 percent gate lives only on the PR 87 branch, last measured 2026-10-20 at 14 percent, proposed to block only 13.3; the owner answered the OPEN questions on 2026-12-27 (the sweep gates 13.3 only); UX for the series card, the event detail of a grouped event and the group page was recorded on 2026-12-27, the moderator group actions are not designed (13.1 screen); the 13.1 pre-step (the local POC) set the AD-63 constants (PRs #545 and #546, 2026-12-28), so 13.1 can start; the steps follow the order amended on 2026-12-28 (13.4 before 13.3: the series card is live before events are split)
    steps:
      - { story: "13.1" }
      - { story: "13.2" }
      - { story: "13.4" }
      - { story: "13.3" }
      - { story: "13.5" }
  L8:
    where: local
    needs: [L2]
    note: added 2026-12-21 (CC-261221-kjd); the three new enum values change the main prompt by derivation, so the register change, the replay gate run, the new main fingerprint and the request-lock fixtures ship in one pull request; the web input hold is lifted by C9
    steps:
      - { story: "11.27" }
  C9:
    where: cloud
    needs: [L8]
    note: added 2026-12-21 (CC-261221-kjd); starts only after L8's deploy-infrastructure job on master is green (the web deploys before the API); the board checks the merge only
    steps:
      - { story: "11.28" }
  L9:
    where: local
    needs: [L8, L15]
    note: added 2026-12-21 (CC-261221-kjd); starts only after L8 is deployed (the reader builds the production request); each apply needs the owner's go-ahead after the counts and the fingerprint are shown; also waits for L15 (Story 11.39 deployed, so the second-call reading uses the final fingerprint); gains target group G4 for PUBLIC_SERVICE (added 2026-12-25, CC-261225-sda)
    steps:
      - { story: "11.29" }
  C10:
    where: cloud
    needs: []
    note: added 2026-12-23 (CC-261223-ed3); the core-name clue ships in shadow mode behind DEDUP_CORE_NAME_CLUE, off; with it off the decision used is identical to today (ratchet); no prompt or schema change, so no replay gate
    steps:
      - { story: "11.30" }
  L11:
    where: local
    needs: []
    note: added 2026-12-23 (CC-261223-ed3); read-only production measurement run by the owner through the read-only route, go-ahead per step; the owner labels the sample before opening the scores; the route decides merge or link for registration and announcement posts
    steps:
      - { story: "11.32" }
  L10:
    where: local
    needs: [C10, L11]
    note: added 2026-12-23 (CC-261223-ed3); starts after C10 is deployed and the shadow log has run one to two weeks (not checked by the board); the switch goes on by the repository variable after the blind sample and the owner's go-ahead; the old-pair scan needs a go-ahead per apply
    steps:
      - { story: "11.31" }
  L13:
    where: local
    needs: []
    note: added 2026-12-23 (CC-261223-j4n); read-only production measurement run by the owner through the read-only route, go-ahead per step; the owner labels the samples before opening the counts; it picks the name rule that Story 11.34 applies
    steps:
      - { story: "11.36" }
  C11:
    where: cloud
    needs: []
    note: added 2026-12-23 (CC-261223-j4n); two batches and pull requests, part A (API, migration, GraphQL field) and part B (web label) after part A's deploy-infrastructure job is green and after C4 has merged Story 11.14 (not checked by the board)
    steps:
      - { story: "11.33", parts: [A, B] }
  C12:
    where: cloud
    needs: [C10, C11]
    note: added 2026-12-23 (CC-261223-j4n); rule M ships in shadow mode behind DEDUP_MONTH_PLACEHOLDER, off; with it off the decision used is identical to today (ratchet); no prompt or schema change
    steps:
      - { story: "11.35" }
  L12:
    where: local
    needs: [L8, C11, L13]
    note: added 2026-12-23 (CC-261223-j4n); starts only after L8 is merged and deployed (not checked by the board); the prompt and schema change, the replay gate run, the new main fingerprint and the request-lock fixtures ship in one pull request
    steps:
      - { story: "11.34" }
  L14:
    where: local
    needs: [C12, L12, L10]
    note: added 2026-12-23 (CC-261223-j4n); starts after C12 is deployed, L12 is released and two to four weeks of shadow log with month items (not checked by the board); the switch is set by the repository variable after the blind sample and the owner's go-ahead; the stored-pair scan needs a go-ahead per apply
    steps:
      - { story: "11.37" }
  L15:
    where: local
    needs: []
    note: added 2026-12-25 (CC-261225-sda; Story 11.39a added 2026-12-27 because the replay gate tool must first learn to A/B a second-call change, code only and no live call, so the gate run of Story 11.39 waits for it and its code does not); Story 11.38 is a read-only POC (go-ahead per production step, labels before results); Story 11.39 starts only on a qualifying verdict and moves the second-call fingerprints through the replay gate (main and tier must not move); Story 11.40 lifts the web input hold after 11.39's deploy (not checked by the board)
    steps:
      - { story: "11.38" }
      - { story: "11.39a" }
      - { story: "11.39" }
      - { story: "11.40" }
  C13:
    where: cloud
    needs: []
    note: Epic 15 wave 1, lane A
    steps:
      - { story: "15.1" }
  C14:
    where: cloud
    needs: []
    note: Epic 15 wave 1, lane B; Story 15.4 creates apps/backend/src/lib/discovery with the loader, writer and read pipeline
    steps:
      - { story: "15.2" }
      - { story: "15.4" }
  C15:
    where: cloud
    needs: [C13, C14]
    note: Epic 15 wave 2, lane A; API pull request before the web one; start after the web pull request of Story 12.6 (not checked by the board)
    steps:
      - { story: "15.3" }
      - { story: "15.5" }
  C16:
    where: cloud
    needs: [C13, C14]
    note: Epic 15 wave 2, lane B; merge after C15; CDK and Notifier changes update the infrastructure docs
    steps:
      - { story: "15.6" }
      - { story: "15.11" }
  C17:
    where: cloud
    needs: [C15, C16]
    note: Epic 15 wave 3, lane A; API pull request before the web one; start after Story 12.6 (not checked by the board)
    steps:
      - { story: "15.7" }
      - { story: "15.8" }
      - { story: "15.9" }
      - { story: "15.10" }
  C18:
    where: cloud
    needs: [C15, C16]
    note: Epic 15 wave 3, lane B
    steps:
      - { story: "15.12" }
  C19:
    where: cloud
    needs: []
    note: Epic 16 wave 1; Story 16.1 (data structure) first
    steps:
      - { story: "16.1" }
      - { story: "16.2" }
  C20:
    where: cloud
    needs: [C19]
    note: Epic 16 wave 2; UI, preview branch
    steps:
      - { story: "16.4" }
      - { story: "16.5" }
      - { story: "16.7" }
  C21:
    where: cloud
    needs: [C19]
    note: Epic 16 wave 2; after the API pull request of Story 15.3 (not checked by the board)
    steps:
      - { story: "16.3" }
  C22:
    where: cloud
    needs: [C20]
    note: Epic 16 waves 3 and 4; 16.6 after the API pull request of Story 15.3 (not checked by the board); UI, preview branch
    steps:
      - { story: "16.6" }
      - { story: "16.8" }
  C23:
    where: cloud
    needs: [C20, C21]
    note: Epic 16 wave 3
    steps:
      - { story: "16.9" }
  C24:
    where: cloud
    needs: [C19, C22, C23]
    note: Epic 16 wave 5; UI, preview branch
    steps:
      - { story: "16.10" }
  C25:
    where: cloud
    needs: [C24]
    note: Epic 16 wave 6; UI, preview branch
    steps:
      - { story: "16.11" }
  C26:
    where: cloud
    needs: [C25]
    note: Epic 16 wave 7; the owner merges it when the Scout page works in production
    steps:
      - { story: "16.12" }
  C27:
    where: cloud
    needs: []
    note: added 2026-12-31 (Epic 18); API only, with a production migration (never auto-merged); the readiness check is a skill step, run before the pipeline
    steps:
      - { skill: bmad-epic-readiness-check, epic: 18 }
      - { story: "18.1" }
  C28:
    where: cloud
    needs: [C27]
    note: starts only after C27's deploy-infrastructure job on master is green (not checked by the board); UI, preview branch
    steps:
      - { story: "18.2" }
  C29:
    where: cloud
    needs: [C28]
    note: edits the same query builder as 18.2; UI, preview branch
    steps:
      - { story: "18.3" }
  C30:
    where: cloud
    needs: [C29]
    note: UI, preview branch; the owner checks Back and the keyboard on a real phone before merge
    steps:
      - { story: "18.4" }
  C31:
    where: cloud
    needs: [C30]
    note: UI, preview branch
    steps:
      - { story: "18.5" }
  C32:
    where: cloud
    needs: [C30]
    note: two pull requests, part A (API, closed lists in shared-types) and part B (web) after part A's deploy is green
    steps:
      - { story: "18.6", parts: [A, B] }
```

## Running a cloud slice

Not yet verified in a cloud session: that `ritual-orchestrator` can start child sessions there, and that `scripts/cloud-db-setup.sh` brings up a database the backend tests pass on. **Run C1 with story 11.9 alone first.**

- The default `ritual-config.json` sends `bmad-dev-story` and `bmad-quick-dev` to cline with Vertex. In the cloud use `--config all-claude-medium` (`claude-sonnet-5-5` for story work and coding, `claude-opus-5-5` for planning skills).
- Run `scripts/cloud-db-setup.sh` before the first check, and `npm install` in `mailbox-runner/`.
- One story in flight at a time: `bmad-create-story`, then `bmad-dev-story`, then `bmad-code-review`.
- Work on one branch per slice, merge `origin/master` before every push, open a pull request, never merge it.
- No production database, no AWS, no writer credential, no real captions or names in files.

Starter prompt for a slice:

> Run the ritual orchestrator for slice C1 of `_bmad-output/planning-artifacts/epic-11-12-execution-slices.md`. Read that file, `CLAUDE.md` and `project-context.md` first. For each story run create-story, dev-story and code-review in order, using an all-Claude preset. Ask me when a story needs a decision. Work on branch `claude/slice-c1`, open a pull request when the slice is done, and do not merge it.
