# Decisions for slice C6b (Story 12.8, then Story 12.10 part A; Story 12.10 part B is a later batch)

Handed to every child of the batch with `--decisions <this file>`. A child applies what is written
here without asking, and asks about everything else.

## For every story in this batch

- Never merge by hand; a merge to master deploys production. The owner merges every pull request. Never pass `--merge`. (owner, standing rule)
- No production database, no AWS, no writer credential, no paid scrape, no Gemini run. (owner, standing rule)
- The repository is public: no real captions, post URLs, account or event names, phone numbers, keys, tokens or database URLs in any committed file, PR text or decisions file. Fictional fixtures only; phones in fixtures are fictional too. Phone numbers are personal data (`_bmad-output/project-rules/security.md`). Stage named files only, never a directory. (owner, standing rule)
- Use the repo's own check tooling (`run-check.ts`, `run-act-with-checks.ts`), not raw pnpm. Rebuild `packages/domain` and `packages/database` dist before backend tests. Two backend tests (`returns CAPACITY_EXHAUSTED when capacity unavailable`, `trigger-brightdata-for-target`) failed on a clean Linux master in 2026-12: compare against a baseline taken on a clean `origin/master`; do not claim green without it. (owner, standing rule)
- A violation reported by the first real axe or e2e run is a finding in new code, never a loosened rule, allowance, tolerance, retry, skip or raised baseline. Browser proof comes from CI only. Manual visual checks stay "NOT done" unless someone really ran them. (owner, standing rule)
- Merge `origin/master` into the branch (merge, never rebase) before every push; check that the merge succeeded. A `sprint-status.yaml` conflict on `last_updated` or neighbouring rows: later time, higher status per row; any other conflict goes to the owner. (owner, standing rule)
- Story status in `sprint-status.yaml`: never set `done`; the owner decides. (owner, standing rule)
- Out of scope, never touch: Story 12.5a "Read the registration options and show the register call to action in the bar" (slice C6c), Story 12.4a, Story 12.6, any local slice (L1, L2, L3, L4, L6, L7), extraction code, `design-artifacts/`. (owner, slice prompt 2026-12-18)
- Questions to the owner: the root session has AskUserQuestion and puts each question to the owner in a popup, one at a time. The Pre-Coding Approval Gate is never answered by the root or the decider: the owner approves it, and the approval is recorded in the story file before dev starts. (owner, standing rule)
- Open review patches: NO owner answer exists yet for this batch. After each review round the root asks the owner what happens to the open patches (fix them, or leave as action items) and records the answer here under the story, with its provenance. The decider must not reuse an answer from another batch (slice C6a lesson: "apply every patch" was reused wrongly). (owner, slice prompt 2026-12-18)

## Shared references

- `_bmad-output/planning-artifacts/epics.md`, "Story 12.8: Detect registration phones deterministically, scrub free text and delete them after the event", "Story 12.9 (merged into Story 12.8): Delete registration phones after the event ends (retention sweep)", "Story 12.10: Add WhatsApp and phone actions with a message preview, revealed on action, and the `/go/` ratchet", "Story 12.11z (merged into Story 12.10): Ratchet: the event detail renders organizer or scraped destinations only as `/go/` links"
- `_bmad-output/planning-artifacts/epic-readiness/epic-12-readiness.md` and `epic-11-readiness.md` (carry their corrections into each story)
- PRD `_bmad-output/planning-artifacts/prds/festgrid-prd-2026-07-10-2047/prd.md`: FR133 (privacy amendment, PLANNED), FR131 to FR134, sections 3.16, 3.19, 4.22, 4.23, 5 Security (grep, relevant sections only)
- `_bmad-output/planning-artifacts/festgrid-architecture-spine.md`: AD-55, AD-56, AD-57, AD-7, AD-8, AD-29
- `_bmad-output/project-context.md`, block "Planned changes in flight: Epic 11 and Epic 12 (CC-261124-vjh)", and the area rules in `_bmad-output/project-rules/` (security.md, backend-database.md, testing.md; frontend-ui.md for 12.10)
- `packages/graphql-select/retention-sql.ts` (`buildEventWithinRetentionCondition`: the sweep uses its negation, never a second definition), `apps/web/src/lib/trusted-proxy-headers.ts`, `apps/backend/src/schema/outbound-links.graphql`

## Story 12.8 (Detect registration phones deterministically, scrub free text and delete them after the event)

- Process tier Full; absorbs the retention sweep (old Story 12.9). (epics.md Story 12.8)
- Update `docs/infrastructure/architecture-diagram.md` and `docs/infrastructure/high-level-overview.md` for the new retention sweep step and the infra docs of the 5-minute job-engine sweep, in the same change (CLAUDE.md section 4). (owner, slice prompt 2026-12-18)
- Decided, do not re-ask (the owner answered these three questions personally in popups of the root session, 2026-12-20; the first child that asked them was killed by a worker restart):
  1. Raw caption blank after 30 days: the owner chose "split to a prerequisite story, but the caption blank is NOT done now". Story 12.8 only deletes phones (event end + 1 day, hard delete from `registration_options`). Amend Story 12.8's acceptance criteria in `epics.md` to say the 30-day caption blank is not built by this story. Record the caption blank as a new lettered story in Epic 12 (section in `epics.md`, `backlog` key in `sprint-status.yaml`) and the never-purged `unprocessed_scraper_payloads` table as a backlog row; do not build either.
  2. Phone transit: the E.164 number travels on the DataIngestionQueue message; this story sets the retention of `DataIngestionQueueDlq` to 1 day in CDK (the infra test pins it), documents the residual copy in the infra docs, and logs only a count, never a number.
  3. Moderator re-extract Apply on a post that stores no caption (curator account or pasted URL): leave the event's phone options untouched. The delete-when-not-found rule runs only when detection actually ran on a caption.
- Pre-Coding Approval Gate: not approved yet; the owner approves it.

### Relayed answer 2026-12-20 (owner)

- Question: Story 12.8 (absorbing old 12.9) says "raw captions are blanked 30 days after expiry (existing rule kept)". I checked the code: no such rule exists. Only CURATOR_GUIDE accounts get `posts.content` nulled, right after extraction. Every other caption (and any phone in it) is kept forever, and `unprocessed_scraper_payloads` is never purged either. Who builds the 30-day blank?
- Answer: Split to a prerequisite story. The owner's words: option B, but the caption blank is NOT done now. 12.8 only deletes phones; amend its AC and record the caption blank as a new lettered Epic 12 story (backlog), plus the unprocessed_scraper_payloads purge as a backlog row; build neither. (owner, popup of the root session, 2026-12-20; also in decisions/s-C6b.md)
- Request: 75bfbbb7-05a6-481c-a999-184bcd47cfcd#1

### Relayed answer 2026-12-20 (owner)

- Question: Detection must run in the AI processor while the caption exists (curator captions are blanked), but the event row is created later by the ingestor. So the number has to travel on the DataIngestionQueue message. CDK sets no retention on that queue's DLQ, so after 3 failed receives a copy of the E.164 number sits in the DLQ for the 4-day SQS default, outside the delete path (AD-56 says the phone column is the only place a number lives). How should it travel?
- Answer: On the message, DLQ retention set (owner, popup of the root session, 2026-12-20)
- Request: 75bfbbb7-05a6-481c-a999-184bcd47cfcd#2

### Relayed answer 2026-12-20 (owner)

- Question: The moderator re-extract Apply runs after the preview job's caption is blanked. Phones are re-detected from `posts.content` only when the post stores its caption. For a post that does not (curator account, or a pasted URL), what should Apply do with the event's existing phone options? (The preview stores masked phones only; "a re-extract no longer finds it" is a deletion trigger.)
- Answer: Leave them untouched (owner, popup of the root session, 2026-12-20)
- Request: 75bfbbb7-05a6-481c-a999-184bcd47cfcd#3

### Gate approval 2026-12-20

- Pre-Coding Approval Gate: approved by the owner on 2026-12-20.

### Relayed answer 2026-12-20 (delegate: decider)

- Question: Story 12.8 review, decision 1 of 1: phones are deleted on a moderator's takedown (restoreEvent DELETE), but two other soft-delete paths keep the phone rows until the sweep (event end + 1 day): the mergeEvents loser, and the cancelled-reports auto soft-delete in resolvers.ts. The docs and the PRD say 'on takedown'. What should happen?
- Answer: Narrow the wording (Recommended)
- Source: _bmad-output/planning-artifacts/epics.md#Story 12.8: Detect registration phones deterministically, scrub free text and delete them after the event
- Request: 2ff3bb72-140e-4315-90ed-e30b79b3fa0e

### Relayed answer 2026-12-20 (owner)

- Question: Story 12.8 review: 13 patch findings are written to the story file (1 high: LONG_DIGITS removes dates like '20-12-2026 08:00' and prices like 'Rp 150 000 000'; 6 medium; 6 low; the takedown wording change is one of them). No decision-needed or deferred items remain, 11 were dismissed as noise. How should the patches be handled?
- Answer: Apply every patch
- Request: 3e4f0335-25fc-4db9-9ca9-f2e85325bce8

### Relayed answer 2026-12-20 (owner)

- Question: Story 12.8 review round 2: AC 4 lists `links` as exempt from the contact scrub, but a model-extracted link such as a `wa.me/62...` URL (or a link label holding a number) is still stored in `events.links`. That puts a phone number somewhere other than `registration_options.phone_e164`, and no sweep ever deletes it. This goes against AC 2 and AD-56. How should this be handled? (No post URL is involved: this is a general rule about stored links.)
- Answer: Patch: drop number links (Recommended)
- Request: 626cef80-b663-4908-99dd-be0c57ac5936

### Relayed answer 2026-12-20 (owner)

- Question: The second review left patch items. Run one extra follow-up round?
- Answer: Yes, one extra follow-up round and a third review, then stop (owner, --extra-followup).
- Request: extra-followup-12.8

### Relayed answer 2026-12-20 (owner)

- Question: Story 12.8 round 3, no post URL involved (general rule about stored contact text). AC 5 says only numbers the detector found are removed from `contactInfo`, and office numbers stay. Round 2 changed the code so `contactInfo` loses EVERY Indonesian mobile number (office landlines stay). A public mobile contact that an organizer lists on purpose is now dropped, even when no phone option is stored (multi-event post, stepped path, number past the cap of 5). What should happen?
- Answer: Amend AC 5 to match the code (owner, popup of the root session, 2026-12-20)
- Request: 3d8ddda8-1bdf-4b57-8bdc-96fdc50cd94e#1

### Relayed answer 2026-12-20 (owner)

- Question: Story 12.8 round 3: the AI-assisted correction path (`process-manual-extraction-job.ts`, via `mapExtractionPayloadToProposedCorrection`) writes the model's description, organizer and contact text into `manual_extraction_jobs.result_data` without `scrubExtractedEvent`; a user can then apply it to an event. AC 4 says 'before the message is built' (the post pipeline only); AD-56 says every write path that stores free text from a post. Is this path in scope of Story 12.8?
- Answer: In scope: patch it (listed as an action item) (owner, popup of the root session, 2026-12-20)
- Request: 3d8ddda8-1bdf-4b57-8bdc-96fdc50cd94e#2

## Story 12.10 (Add WhatsApp and phone actions with a message preview, revealed on action, and the /go/ ratchet)

- Process tier Full; absorbs old Story 12.11z. (epics.md Story 12.10)
- This batch (`s-C6b`) runs Story 12.10 **part A only** (API: public reveal mutation plus the per-IP budget for WhatsApp and phone options, lifting the `Query.resolveOutboundLink` UNAVAILABLE check together with the budget, in no other order). Part B (web: reveal document and actions) runs as a separate batch `s-C6b-partb` after the owner merges part A and its `deploy-infrastructure` job is green (precedent: Story 12.4 part B). The manifest is not changed. (owner, in a popup of the root session, 2026-12-18)
- Status after review: in-progress (the story stays `in-progress` after part A; never `done`, because part B is open). (owner, in a popup of the root session, 2026-12-18; rule format: pipeline-design.md, "Status rule for a multi-part story")
- Never add a `check:graphql-skew` exception. (owner, slice prompt 2026-12-18)
- "Also must do" (FIND-261211-23c): adopt `buildTrustedProxyHeaders` in `/go/` and the server-side `graphql-client`; the dev-stage check of `event.requestContext.identity.sourceIp` on the edge-optimized REST API needs AWS, which a cloud session lacks: it is escalated to the owner as a local step; do not guess or fake it. (owner, slice prompt 2026-12-18)
- Pre-Coding Approval Gate: not approved yet; the owner approves it.

## Holds accepted

- HOLD at Story 12.8 create: the new backlog row Story 12.8a (the 30-day caption blank, split from Story 12.8 by the owner's answer 1 above) is outside slice C6b. The owner allowed `--accept-held 12.8a` personally in a popup of the root session, 2026-12-20. Story 12.8a stays `backlog`; this slice does not build it.

## Review decisions

### Story 12.8, review round 1, decision 1 (phones on the mergeEvents loser and the cancelled-reports auto soft-delete)

- Question: phones are deleted on a moderator's takedown (`restoreEvent` DELETE) only; the `mergeEvents` loser and the cancelled-reports auto soft-delete keep phone rows until the sweep (event end + 1 day). The docs and the PRD say "on takedown". What happens?
- Answer: "Narrow the wording": keep the code; docs, PRD FR133 and AD-56 say "moderator takedown" only. First answered by the delegated decider (source `epics.md`, Story 12.8), then confirmed by the owner personally in a popup of the root session, 2026-12-20.
- Open review patches after this round: NO owner answer yet; the root asks after the review result is known.

### Story 12.8, review round 2, decision (model-extracted links that carry a number)

- Question: a model-extracted link such as `wa.me/62...` (or a link label with a number) is stored in `events.links`, so a number lives outside `registration_options.phone_e164` and no sweep deletes it (AC 4 lists `links` as exempt). How is it handled?
- Answer: Patch: `sanitizeEventLinks` drops any link that carries a phone number and scrubs link labels; the AC 4 wording for `links` is narrowed to say so. Chosen by the owner personally in a popup of the root session, 2026-12-20 (the delegated decider had escalated it).
- Open review patches after this round: NO owner answer yet; the root asks after the round-2 result is known.

### Story 12.8, review round 2 result: 16 open patches, pipeline stopped ("still has open items after its follow-up round")

- Question: what happens to the 16 open patches?
- Answer: one more follow-up round (`--extra-followup 12.8`), fixing all 16, then a third review. Chosen by the owner personally in a popup of the root session, 2026-12-20.
- Mechanics: the pipeline refused `--extra-followup` because review round 2 left the story status `review` with 16 open patches (the flag needs `in-progress` plus open patches). The root set the status line of the story file and its `sprint-status.yaml` row back to `in-progress` (the state a review with open patches should leave) and resumed with `--extra-followup 12.8`. No code or AC text changed by this edit. (root, 2026-12-20, applying the owner's answer above)
- Extra follow-up round of Story 12.8 stopped: 4 new backend test failures against the baseline (`submitCorrection` links, `submitCorrection resolver integration`, `eventBySlug`...); cause not traced by the root. The owner chose, in a popup of the root session on 2026-12-20: resume, the dev child fixes the tests (fix the new code, never loosen a test).
- Extra follow-up round of Story 12.8 stopped a second time: 2 new backend failures against the baseline (`eventBySlug - fetch single event by slug with schedules`: `durableImageUrl` expected null in seed data but a URL was returned; `events resolver integration via Yoga`). The root did not trace the cause (suspected shared-database pollution by a new test, not confirmed). The owner chose, in a popup of the root session on 2026-12-20: resume, the dev child traces the cause (fix new code or new tests; never loosen or skip a test).

### Story 12.8, review round 3 result: 11 open patches, no further round

- Round-3 owner decisions (popups of the root session, 2026-12-20): (1) AC 5 is amended to match the code: every Indonesian mobile number leaves `contactInfo`, office landlines stay; (2) the AI-assisted correction path (`process-manual-extraction-job.ts`) is in scope of Story 12.8: patch it (`scrubExtractedEvent`).
- The pipeline stopped ("still has open items after its extra follow-up round; there is no further round, the owner decides"). The owner chose, in a popup of the root session, 2026-12-20: one one-off dev child (`run-act-with-checks.ts --skill bmad-dev-story`, label `12.8/followup-3`) that fixes all 11 patches, then one fresh code-review child; the result is reported to the owner before Story 12.10 starts.
- Open review patches after that review: NO owner answer yet; the root asks after the result is known.
- One-off dev child `12.8/followup-3` finished: commit `eb13e2f` (11 patches). A fresh one-off code-review child `12.8/review-4` (range `37bb35d..HEAD`, reviewer only, "Leave as action items" for its own patches) then runs; the root reports its result to the owner and asks what happens to open items. (root, applying the owner's choice above)

### Story 12.8, review round 4 result (one-off fresh review): 9 open patches

- Question: what happens to the 9 open patches of "Review Findings (round 4)"?
- Answer: fix the 4 serious ones and the text-contradiction patch (round 4 patches 1, 2, 3, 4 and 9, in file order: Apply drops phones of a reused event but still strips `contactInfo`; spaced-dash or keycap numbers not detected or scrubbed; nearest-cue and recap rules give false negatives; number links kept with a malformed percent escape; text contradicting the code, PRD section 3.19 and the rest) with one more one-off dev child (`12.8/followup-4`), then one more fresh one-off review child. Round 4 patches 5 to 8 (fail-closed scrub for malformed model values, date-plus-hour altered by the scrub, geocoder gets `[removed]`, sweep loop) STAY open as action items in the story file. Chosen by the owner personally in a popup of the root session, 2026-12-20.

### Story 12.8, review round 5 result (one-off fresh review, the last): 10 open patches

- Question: how is Story 12.8 closed? (Each round of fixes to the number patterns opened new gaps: round 3 left 11 patches, round 4 left 9, round 5 left 10; round 5 found one HIGH regression of the round-4 fix: `Daftar 0812-3456-789. 2 hari lagi` stores a number nobody wrote.)
- Answer: one last one-off dev child (`12.8/followup-5`) fixes round 5 patches 1 (high: the joiner swallows digits after a number), 2 (medium: a number glued to a letter, `_` or `+` is neither detected nor scrubbed) and 4 (medium: a malformed byte between valid percent escapes keeps a number in `events.links`), in file order, each with a test that fails without the fix. NO further review child. Round 5 patches 3, 5, 6, 7, 8, 9, 10 STAY open as action items in the story file for the owner at the pull request; round 4 patches 5 to 8 stay open too. Story 12.8 stops at status `review` (never `done`), then Story 12.10 part A starts. Chosen by the owner personally in a popup of the root session, 2026-12-20. Honest note: the last fix touches the detector and gets no independent review.

### Merge of `origin/master` into `claude/s-C6b` (26 commits ahead; 7 conflicting files)

- Conflicts: story file of Story 12.8, `backlog.yaml`, `sprint-status.yaml`, the PRD (2 hunks), `festgrid-architecture-spine.md`, `project-rules/backend-database.md`, and the code file `packages/domain/src/events/registration-option-descriptor.ts`. The root aborted the first attempt.
- Owner's answer (popup of the root session, 2026-12-20): one one-off child (`merge-master-s-C6b`) resolves them, keeping both sides (`sprint-status.yaml` and `backlog.yaml`: later time, higher status per row), runs the related domain and backend tests, and lists each resolution; the root reports the list to the owner before the push.

### Closing of Story 12.8 and the start of Story 12.10 part A

- The pipeline cannot mark Story 12.8 finished (its last review left open patches; a resume would run a review again). The owner chose, in a popup of the root session, 2026-12-20: open a pull request for Story 12.8 now (pull request 371, status `review`, 11 patches open as action items, the last fix round without independent review), and run Story 12.10 part A as a separate batch from a fresh `origin/master` after the owner has merged pull request 371 and its deploy is green (precedent: Story 12.4 parts, slice C5b part A). The manifest is not changed.
