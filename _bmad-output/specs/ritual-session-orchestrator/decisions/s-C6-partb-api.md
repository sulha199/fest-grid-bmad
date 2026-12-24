# Decisions for batch s-C6-partb-api (slice C6, Story 12.6 Part B, pull request 1 of 2: API)

Handed to every child of the batch with `--decisions <this file>`. A child applies what is written
here without asking, and asks about everything else. Continues `decisions/s-C6.md` (Part A, pull request #423) and
`decisions/s-C6-partc.md` (Part C, pull request #429, merged 2026-12-24 as `6f81e311`).

## For every story in this batch

- Never merge a code pull request; never pass `--merge`. A merge to master deploys production and the owner approves each one. Never set a story to `done`: the owner decides. (owner, standing rules; slice prompt 2026-12-23)
- Status pull request (story file and `in-progress` row only): the script of this slice run merges it itself when its required checks are green. (owner, slice prompt 2026-12-23; CLAUDE.md section 6)
- The Pre-Coding Approval Gate is the owner's: never answered by the root or the decider; the approval is recorded in the story file before dev starts. After each review round the root asks the owner about open patches and records the answer with its provenance. (owner, standing rules)
- No production database, no AWS, no writer credential, no paid scrape, no Gemini run. Local Postgres from `scripts/cloud-db-setup.sh` only. (owner, standing rule)
- Browser proof comes from CI. If parity, e2e or a11y specs cannot run in the sandbox, open an early DRAFT pull request so CI runs them and treat the CI result as the proof. A violation from the first real axe, e2e or parity run is a finding in new code, never a loosened rule, allowance, tolerance, retry, skip or raised baseline. A failure that is red on `master` too is shown as in the comment on PR #400; a job gets one re-run at most. Manual device checks (320 to 1280 px) stay "NOT done" unless someone really ran them. (owner, slice prompt 2026-12-23)
- After each finished visible element the owner is shown screenshots (the sheet and its states, bar and side card; 390, 768 and 1280 px; light and dark; page and popup) next to the frame, with fictional data. (owner, slice prompt 2026-12-23)
- The repository is public: no real captions, post URLs, account or event names, hosts of organizers or phone numbers in any committed file, PR text or decisions file. Fictional fixtures only (the frames use `daftar.contoh.id`, `bit.ly` as a shortener example and masked numbers). Stage named files only, never a directory. (owner, standing rule)
- UI rules: token colours only (no `slate-400`, no white on `emerald-600`); touch targets 44 px (24 px minimum) and the text floors of `frontend-ui.md`; named z-index tiers only; Radix `Dialog`/`Sheet` for the overlays (focus trap, Escape, focus return, a title); EN + ID copy in the same change (locale parity ratchet); no new colour pair without `token-contrast.test.ts`; every changed control has a case in the axe, keyboard and screen-reader suites and `a11y-baseline.json` stays empty. (owner, slice prompt 2026-12-23)
- Use the repo's own check tooling (`run-check.ts`, `run-act-with-checks.ts`). Rebuild `packages/domain` and `packages/database` dist before backend tests. Two backend tests (`returns CAPACITY_EXHAUSTED when capacity unavailable`, `trigger-brightdata-for-target`) fail on a clean Linux run: compare with `mailbox-runner/test-baseline.json`. (owner, slice prompt 2026-12-23)
- Merge `origin/master` (merge, never rebase) into the branch before every push. A `sprint-status.yaml` conflict on `last_updated` or neighbouring rows: later time, higher status per row; any other conflict goes to the owner. A conflict in `en.json` or `id.json`: keep both sides' keys in file order, then run the locale parity test. (owner, slice prompt 2026-12-23)
- Out of scope, never touch: Story 12.4a (done), Story 12.2 and the QR decoding, Stories 11.27, 11.28, 11.29 (taxonomy), extraction code, any API change other than Part B's tier and `fromPrice` fields, the `/go/` endpoint itself, `design-artifacts/` prototype files (the frames are the contract; a difference is recorded in the parity ledger or put to the owner, never "fixed" in the frame), local slices L2b, L7, L8, L9. (owner, slice prompt 2026-12-23)
- Questions to the owner go through the root session, one at a time, each with its own context and table. (owner, slice prompt 2026-12-23)

## Shared references

- `_bmad-output/planning-artifacts/epics.md`, "Story 12.6" (with the "Revision 2026-12-23" paragraph), "Story 12.7 (merged into Story 12.6)", "Story 12.5a", "Story 12.10", "Story 12.3a"
- `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-17-registration-link-rule.md`
- `_bmad-output/planning-artifacts/event-registration-cta-handoff-2026-11-20.md` (the state table, the sheets, D3 and D5)
- `_bmad-output/planning-artifacts/epic-readiness/epic-12-readiness.md` (carry its corrections into the story)
- `design-artifacts/UX-festgrid-run-1/prototypes/neobrutalism/README.md`, "Registration sheet" (frame list and eight differences) and the frames `frames/sheet-*.html` (the visual contract, never prose)
- `_bmad-output/project-context.md`, block "Planned changes in flight: Epic 11 and Epic 12", and `_bmad-output/project-rules/frontend-ui.md`, `testing.md`, `security.md` (outbound links, AD-57); `backend-database.md` for Part B (the AD-17 field map)
- Story 12.5a story file `_bmad-output/implementation-artifacts/12-5a-read-the-registration-options-and-show-the-register-call-to-action-in-the-bar.md` (decisions and open items)
- Skill `prototype-parity` and `packages/visual-audit`

## Story 12.6 (Open a sheet for several registration options and show the tiers and the "from" price beside the buttons), part B, API

Status after dev: in-progress
Status after review: in-progress

- This run implements Task B1 only (the API pull request). Task B2 (web) is a later run, started only after B1 is merged and its `deploy-infrastructure` job is green. No web change and no `.graphql` document in `apps/web`. (owner, slice prompt 2026-12-23; epics.md "Story 12.7")

### Relayed answer 2026-12-23 (owner)

- The "from" price rule (gate item 3): the lowest positive price among every tier except `VENDOR` and `SPONSOR`, skipping tiers whose `endDate` has passed (a tier with no end date counts); free never sets it. This changes the recorded `PUBLIC`-only rule for the SHOWN price. `computeFromPrice` (`packages/domain`) is also used by `tier-merge.ts` (extraction merging, out of scope): add a separate display rule and leave that behaviour unchanged; amend the architecture spine wording for the shown `fromPrice`. (owner, popup of the root session, 2026-12-24; the last sentence is the root session's note)

### Relayed answer 2026-12-24 (owner)

- Question: Pre-Coding Approval Gate for Story 12.6 Part B, pull request 1 (API only): new fields `Event.eventTiers` (label, kind, audience, conditions, price, start date, end date, low-confidence mark; vendor and sponsor tiers included, for the detail page only) and `Event.fromPrice` (the rule above; empty when none; a tier ending today still counts, in the event's timezone); the internal core event name never exposed; no database migration, no extraction change, no website change; architecture wording of the "from" price updated; web pull request only after the API deploy is green. May dev start after #429 is merged?
- Answer: Approve
- Pre-Coding Approval Gate: APPROVED for Story 12.6 Part B (API); recorded in the story file. (owner, popup of the root session, 2026-12-24: "Approve")

### Relayed answer 2026-12-24 (owner)

- Instruction: "saya serahkan merge PR ke kamu": the root session merges this slice's code pull requests once CI is green. Children never push, open or merge a pull request. (owner, chat, 2026-12-24)
- For added-lines conflicts in `backlog.yaml` and `deferred-work.md`, keep both sides without asking. (owner, popup of the root session, 2026-12-24)
- "Finish C and B, then done": the story is set to `done` after the Part B web pull request is merged. (owner, popup of the root session, 2026-12-24)

### Relayed answer 2026-12-24 (owner)

- Question: HOLD: Story 11.28's row went `backlog` to `in-progress` (commit `6ce1dd63` on master, another session's claim, brought in by the required master merge; this slice did not edit it). Resume with `--accept-held 11.28`?
- Answer: Yes, and from now on: when a held row changed because of another session's claim on master (checked first), accept it without asking. (owner, popup of the root session, 2026-12-24)

### Relayed answer 2026-12-24 (owner)

- Question: Part B API code review, round 1: 6 patches (tier price outside GraphQL `Int`, timezone choice for `fromPrice`, empty or invalid zone, a test that can pass without asserting, untested API paths, generated web types and the skew check), applied by the follow-up round. Keep?
- Answer: Apply all 6 (Recommended). Story status stays `in-progress`. (owner, popup of the root session, 2026-12-24)

### Relayed answer 2026-12-24 (owner)

- Question: Slice review of the Part B API: 6 patches (7 deferred, `FIND-261224-yey`), applied by the script's one fix round. Keep?
- Answer: Keep all 6 (Recommended). (owner, popup of the root session, 2026-12-24)
