# Decisions for slice C5b, part B (Story 12.3a, web)

Handed to every child of the batch with `--decisions <this file>`. A child applies what is written
here without asking, and asks about everything else.

Batch `s-C5b-partb` runs slice C5b (`epic-11-12-execution-slices.md`), second pull request of Story 12.3a. Story 12.1c was
merged earlier (pull request 352) and part A of Story 12.3a (API: `destinationKind` and `classifyDestinationHost`) was merged
as pull request 365 (merge commit `cec4ed7`) on 2026-12-20; its `Database Migrations` and `Deploy Infrastructure to AWS` jobs
finished green, so the API already serves `RegistrationOptionDescriptor.destinationKind`. This branch starts from that `master`
(owner, 2026-12-20: "merge 365 lalu part B").

## For every story in this batch

- Never merge by hand; a merge to master deploys production. Open the pull request at the end; the owner approves and merges it. No `--merge`, no auto-merge. (owner, 2026-12-20, slice prompt)
- No production database, no AWS, no writer credential, no real captions or event names, no paid scrape, no Gemini run. (owner, standing rule; owner, 2026-12-20, slice prompt)
- The repository is public: no real post URLs, captions, account or event names, post ids, keys, tokens or database URLs in any committed file or PR text. Fictional fixtures only. Phone numbers are personal data. Stage named files only, never a directory. (owner, standing rule)
- Use the repo's own check tooling (`run-check.ts`, `run-act-with-checks.ts`), not raw pnpm. Rebuild `packages/domain` and `packages/database` dist before backend tests. The failures listed in `mailbox-runner/test-baseline.json` fail on a clean master: compare against it; do not claim green without it. In this cloud sandbox set `NODE_EXTRA_CA_CERTS=/root/.ccr/ca-bundle.crt` for the web build (Google Fonts) and the infrastructure tests; without it they fail on the proxy certificate, which is not a defect of the change. (owner, standing rule; root, 2026-12-20, found in part A)
- Cloud session: config preset `all-claude-medium`; `scripts/cloud-db-setup.sh` runs before the first check. One story in flight at a time. Merge `origin/master` into the branch before every push. (owner, 2026-12-20, slice prompt; CLAUDE.md section 6)
- Shared files that can conflict with parallel work (slice C6b, 12.8 and 12.10): `sprint-status.yaml`, `epics.md`, `packages/domain/src/events/index.ts` (barrel: on a conflict keep BOTH sides' exports), `packages/domain/src/public-api.test.ts`, the web locale files. Merge `origin/master` before every push.
- The Story 12.1b backfill apply (slice L6) stays on hold and is not part of this slice: do not run it, do not change the backfill script. (owner, 2026-12-20, slice prompt)
- Gate decisions are recorded in the story file. Ask the owner only for a new decision. Questions go to the root session, which puts them to the owner. The Pre-Coding Approval Gate is never answered by the root or the decider on its own: the owner approves it and the approval is recorded in the story file before dev writes code. (owner, 2026-12-20, slice prompt; owner, 2026-12-17)

## Shared references

- `_bmad-output/implementation-artifacts/12-3a-mark-a-registration-option-whose-destination-hides-its-target.md`: all of it (acceptance criteria 2 and 3, "Gate 2" paragraph, "The ratchet", "Out of Scope", "Review Findings", the part B list under "Deliverables Checklist")
- `_bmad-output/planning-artifacts/epics.md`, heading "Story 12.3a: Mark a registration option whose destination hides its target" (acceptance criteria and Deploy order) and "Story 12.5" and "Story 12.6" (where the destination host is shown)
- `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-17-registration-link-rule.md`, "Proposal 3"
- `_bmad-output/planning-artifacts/festgrid-architecture-spine.md`, headings AD-55 (rule 4: options and kinds stay out of analytics, meta and share payloads) and AD-57
- `_bmad-output/implementation-artifacts/12-5-*.md` (the action bar and the trust line that show the destination host; it is `done`) and `12-3-read-registration-options-through-a-separate-uncached-query-that-returns-safe-descriptors-only.md`
- `design-artifacts/UX-festgrid-run-1/DESIGN.md` ("Planned components") and `EXPERIENCE.md` ("Planned: Event Registration and Call to Action")
- `_bmad-output/project-context.md` (block "Planned changes in flight: Epic 11 and Epic 12") and the area rule files its index lists (`frontend-ui.md`, `testing.md`, `security.md`)
- `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C5b-parta.md` (part A decisions and relayed answers)

## Story 12.3a (Mark a registration option whose destination hides its target)

- This batch is **part B only, web**: AC 2 (the caution mark) and the part B half of AC 3 (`DESIGN.md` "Planned components" and `EXPERIENCE.md` get one entry each; every web file that mentions the new field joins `ALLOWED_READERS` in `apps/backend/src/schema/registration-options.read.ratchet.test.ts` with its reason and `12.3a`, and the first `deepStrictEqual` of that list is updated). (owner, 2026-12-20, slice prompt: part B = web; epics.md Story 12.3a)
- No API change: no `.graphql` schema file, no resolver, no migration, no change to `classifyDestinationHost` or its lists. The web reads the field part A already serves. `pnpm --filter web run check:graphql-skew` must pass with no added exception; never add an exception to make it pass, stop and ask the owner. (owner, 2026-12-20, slice prompt; Story 0.56)
- The mark never blocks or delays the click, `/go/` is unchanged, a `DIRECT` option looks as before, and the mark is never colour alone (icon with an accessible name, plus text in EN and ID). `DIRECT` is never described as "safe". (epics.md Story 12.3a, AC 2)
- Starting state of the story file: its tasks, plan and Pre-Coding Approval Gate cover **part A only**, and that gate was approved for part A. The dev child must first extend the story file for part B (tasks, implementation plan, verification plan, and a new Pre-Coding Approval Gate section for part B with state PENDING), using the Gate 2 paragraph already in the file (one presentational component `DestinationCaution` in `packages/ui`, the text built in `apps/web` and passed as a prop, `{host}` in one ICU message, locale key inside the namespace of Story 12.5's action bar), and then stop and put the part B gate to the owner as a question. It writes no code before the owner's approval is recorded in the story file. (root, from the part A story file; owner, 2026-12-17 and 2026-12-20 for the gate rule)
- UI rules: tokens only, EN and ID copy, cases in `packages/ui/src/a11y/` (axe, keyboard, screen reader) with `pnpm run test:a11y`, icon-only controls use `IconButton`, no claim of "WCAG compliant"; a keyboard-only pass is done or "not done" is said in the pull request. The options and their kinds stay out of analytics, meta tags and share payloads (AD-55 rule 4); the mark sits inside the controls that already carry `ph-no-capture`. (owner, standing rules; frontend-ui.md; AD-55)
- Where the destination host is shown today (Story 12.5's bar trust line and kebab rows) the mark is added there. The sheet of Story 12.6 is not built: do not build it; note in the story file that 12.6 must show the mark when it is built. (epics.md Story 12.3a AC 2; sprint-status.yaml shows 12.6 as backlog)
- Status rule: the story is `in-progress` on master. This part is the last one, so the normal pipeline flow applies: `review` after dev and `done` after a clean review, in this pull request. The owner's merge of the pull request is the approval of `done`. (owner, 2026-12-20: "review and done travel with part B")
- Process tier Full. Use fictional fixtures: made-up event names and hosts such as `tickets.example.test`; the real shortener and hub hosts appear only in the domain lists and their tests (part A), and in web tests only where a test needs one of them (`bit.ly` is allowed there).
- Out of scope: Stories 12.5a, 12.6, 12.8, 12.10, the 12.1b dry run and apply, any change to the Story 12.5 layout beyond the mark.
- Pre-Coding Approval Gate (part B): NOT approved yet. The owner approves it.

### Relayed answer 2026-12-20 (the owner): Pre-Coding Approval Gate of part B

- Question: the part B plan is in the story file, no code written; on master nothing in the public web reads registration options (the Register button, Story 12.5a, and the sheet, Story 12.6, are backlog), so the mark has no screen today. Build the mark only, or also a reader?
- Answer: "Mark only, no reader" (Recommended option). The Pre-Coding Approval Gate of part B is approved by the owner on 2026-12-20: build `DestinationCaution` in `packages/ui`, the text helper and the EN and ID message in `apps/web`, the a11y cases, the `DESIGN.md` and `EXPERIENCE.md` entries and the `ALLOWED_READERS` entries (if any scanned file mentions the field). NO query document and NO reader in the bar: that is Story 12.5a's and 12.6's job. The story file notes that 12.5a and 12.6 must show the mark. Status goes to `review` after dev and `done` after a clean review, in this pull request. Record the approval in the part B gate section of the story file before writing code.
- Source: owner, 2026-12-20, AskUserQuestion in the root session (request ab4e2803-6b2b-462e-ac68-60e0583469bd).

### Relayed answer 2026-12-20 (delegate: decider)

- Question: Code review of Story 12.3a part B is done: 0 decision-needed, 2 patch, 0 defer, 13 dismissed. Patches: (1) DestinationCaution.tsx truncates its text, so a long destination host can be cut off with an ellipsis; make it wrap and add a long-host case. (2) buildDestinationCaution gives a mark for any kind except DIRECT; allow only SHORTENER and LINK_HUB and add a case. How should I handle them? (No post URLs are involved in this review.)
- Answer: Apply every patch (Recommended)
- Source: _bmad-output/specs/ritual-session-orchestrator/decisions/s-C5b-partb.md#Story 12.3a (Mark a registration option whose destination hides its target)
- Request: 363b9429-2d86-4181-ad08-dcbc5b4ae18e
