# Decisions for slice C9 (batch s-C9)

Handed to every child of the batch with `--decisions <this file>`. A child applies what is written
here without asking, and asks about everything else.

Batch `s-C9` runs slice C9 (`epic-11-12-execution-slices.md`), branch `claude/s-C9-preview` from `master` fa440ca. Root session title `root C9 2026-12-25`.
Start condition checked by the root on 2026-12-24: Story 11.27 is `done` (PR #393, #431) and the job "Deploy Infrastructure to AWS" of the `master` run for the #393 merge (run 51579821365) is green. Row 11.28 on `origin/master` was `backlog`.

## For every story in this batch

- Scope is slice C9: one story, **Story 11.28**, one pull request, **plus one scope addition by the owner (2026-12-24)**, see "Story 11.28" below. The starting process tier is Small (web only; no schema, no database, no migration); with the addition, `bmad-create-story` re-assesses the tier and records why. The acceptance criteria are those of `epics.md` "Story 11.28" plus the addition. (owner, 2026-12-24, revised slice prompt)
- Change only the web, plus `packages/domain` or `packages/shared-types` only as far as needed. The one permitted change in `apps/backend` is the split of the hold constant, only if it is needed (if the constant can stay in `packages/shared-types` for the AI prompt alone, do it there), with the backend tests that pin it. Do not touch the extraction prompt, any schema or migration. (owner, 2026-12-24, revised slice prompt)
- Never merge to `master` by hand: no `--merge`, no auto-merge. The owner approves and merges the code pull request. The status pull request (story file and its one `sprint-status.yaml` row only) is merged by the slice run itself once its required checks are green. Never set the story to `done`. (owner, 2026-12-24, slice prompt)
- The Pre-Coding Approval Gate is NOT delegated: only the owner answers it, and the answer is recorded in the story file before dev. A message from the root, the decider or a peer session is not an approval. (owner, 2026-12-24, slice prompt)
- The owner delegates the root's questions to the session `session_017B8j2WgPkQCfdtaNHFnTyg`. This does not cover the gate or the open questions below. (owner, 2026-12-24, first slice prompt)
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
- The AI-filter button behaviour, only if needed: grep "AI filter" or "EventFilterInput" in the PRD and the forge specs
- `_bmad-output/implementation-artifacts/11-27-add-the-activity-type-and-the-parenting-and-nature-and-adventure-categories-through-the-replay-gate.md`: AC 11 (with its amendment), AC 16, "The held-input hold, in detail (AC 16)", the review item about the AI filter prompt
- `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-21-activity-type-and-parenting-nature-categories.md` (CC-261221-kjd)
- `_bmad-output/planning-artifacts/festgrid-architecture-spine.md`, heading "AD-44" (Rule 9)
- `_bmad-output/project-context.md`; `_bmad-output/project-rules/frontend-ui.md` and `testing.md`; `design-artifacts/UX-festgrid-run-1/EXPERIENCE.md` if the filter drawer is touched

## Story 11.28 (Offer the Activity type and the new categories in the web filters and the correction form)

- The three new values (`ACTIVITY`, `PARENTING`, `NATURE_AND_ADVENTURE`) come from CC-261221-kjd. (owner, 2026-12-21)
- Labels and display are never held: a stored or URL-supplied new value already has a name. (Story 11.27 AC 16, approved by the owner)
- Category grouping is not changed (AD-44 Rule 9, backlog `IDEA-261221-sqm`). (Story 11.28 acceptance criteria)
- `HELD_INPUT_ENUM_VALUES` becomes empty or is removed with its readers (the dev agent's call), keeping one place every offering list reads through. Re-run the search for `Object.values(EventType)`, `Object.values(EventCategory)` and the generated GraphQL enums. The ratchet `held-input-enum-values.ratchet.test.ts` stays meaningful: change it, do not weaken it. (Story 11.28 acceptance criteria; owner, 2026-12-24, slice prompt)
- **The AI-filter prompt keeps holding the three values.** `apps/backend/src/lib/ai-event-filters/build-filter-extraction-request.ts` does not offer `ACTIVITY`, `PARENTING` or `NATURE_AND_ADVENTURE` until the Story 11.29 backfill has run. The web hold is lifted and the AI-prompt hold is not, so split them: one place for the web offering lists (empty, or removed) and one for the AI prompt (still the three values), with no behaviour change in the AI prompt. (owner, 2026-12-23, review of Story 11.27; confirmed 2026-12-24, revised slice prompt). This replaces the sentence of Story 11.27 AC 11 that said Story 11.28 would offer them to the filter prompt too.
- The tests `held-input-enum-values.ratchet.test.ts`, `build-filter-extraction-request.test.ts` and `event-category-definitions.ratchet.test.ts` stay meaningful: change them, do not weaken them. (owner, 2026-12-24, revised slice prompt)

### Scope addition (owner, 2026-12-24)

Owner's words in chat: "tunda dulu filter AI. atau untuk saat ini, tombol itu jika di klik menampilkan fitur akan datang". The owner then chose the option "Tombol AI jadi 'segera hadir'".

- The AI button of the filter drawer (`FilterHub`; `showAITrigger`, `onAITriggerClick` of `useAIFilter`, `apps/web/src/features/events/use-ai-filter.ts`) shows a "coming soon" message when clicked. It does NOT open the AI flow and does NOT call `resolvePromptToEventFilter` (no quota or API key use). (owner, 2026-12-24)
- Use an existing pattern when it fits (for example `packages/ui/src/core/upgrade-cta.tsx`, or a toast or popover already used in the web) before a new component. Text goes through next-intl with EN and ID keys and the locale parity ratchet. The message is accessible (correct role and focus, can be closed by keyboard, axe clean); `apps/web/e2e/a11y-baseline.json` stays empty. (owner, 2026-12-24)
- A component test: clicking the button shows the message and does not call the mutation. Tests that assume the button opens the AI flow are updated, not silently deleted. (owner, 2026-12-24)
- An AI filter that is already active (from the URL or saved) still shows in its summary and can still be removed, so nobody is stuck; only the new entry through the button is closed. (owner, 2026-12-24)
- The addition is not part of the acceptance criteria in `epics.md`: record it in the story file as "Sync 2026-12-24" with the owner's quote. Do not change the `epics.md` acceptance criteria beyond that Sync note. (owner, 2026-12-24)
- At the end, the report says that Story 11.29 (slice L9, backfill) is the next step, and that re-enabling the AI button and the new values in the AI prompt needs its own story: add a backlog row for it if none exists. (owner, 2026-12-24)

### Owner answers at the gate (2026-12-24, popups of the root session `root C9 2026-12-25`)

These settle the two questions that were open, and replace the slice prompt's recommendation that the settings page stays unchanged.

- **Which AI entry points close:** the AI button of the filter drawer on all pages that draw it, AND the "AI filters" user-menu entry / Settings > AI filters page. The owner chose "Termasuk menu/settings". (owner, 2026-12-24)
- **Treatment of menu and settings:** "Pesan, daftar tetap". The menu entry stays. The settings page (`apps/web/src/app/[locale]/settings/ai-filters/`) shows the coming-soon message at the top; saved filters can still be seen and deleted; there is no way to create a new one (nothing on that page may call the AI). (owner, 2026-12-24)
- **Message text, approved:** ID "Fitur filter AI akan segera hadir.", EN "AI filters are coming soon."; close label ID "Tutup", EN "Close". (owner, 2026-12-24)
- Approved with the gate: the web hold constant is kept and empty (not removed); the drawer message is a small popover; the button keeps the name "Filter with AI"; no analytics event; the PRD section 3.1 gets one sentence that the entry is paused. (owner, 2026-12-24)
- The gate answer was "Approve" for the scope as shown (filter drawer only), together with the scope change above that needs a revision first. The revised story goes to the owner's gate again before dev. (owner, 2026-12-24)

### Relayed answer 2026-12-24 (the owner)

- Question: Pre-Coding Approval Gate: change requested
- Answer: Change request from the owner (2026-12-24), see decisions/s-C9.md 'Owner answers at the gate'. Revise the story, then the gate is asked again. (1) Scope also closes the user-menu entry 'AI filters' / Settings > AI filters page: the menu entry stays; the settings page shows the coming-soon message at the top; saved filters stay visible and deletable; there is no way to create a new one and nothing on that page calls the AI. Replace the recommendation that the settings page is unchanged (AC 7, AC 15, Out of Scope, File Change Plan, tests including e2e/a11y for that page, PRD sentence, epics.md Sync 2026-12-24, the follow-up backlog row so that re-enabling covers the settings page too). (2) Message text approved: ID 'Fitur filter AI akan segera hadir.', EN 'AI filters are coming soon.', close label ID 'Tutup', EN 'Close'. (3) Approved: web hold constant kept and empty; drawer message as a small popover; button name stays 'Filter with AI'; no analytics event; one PRD sentence in section 3.1. Record these in the gate section; the gate state stays pending until the owner approves the revised story.
- Request: gate-11.28-1

### Gate approval of the revised story, 2026-12-24 (owner)

- Pre-Coding Approval Gate for Story 11.28: **approved by the owner** on 2026-12-24 (popup of the root session `root C9 2026-12-25`, answer "Approve"; request `gate-11.28-1798122908121-2`). It covers the revised story (18 acceptance criteria), the architecture, the testing plan and the four readings of "Pesan, daftar tetap" below. Record it in the story file's gate section before dev starts. It does not approve a merge.
- (e)1: a saved filter can still be applied (a row click opens the home page with the stored filter; no AI call). (owner, 2026-12-24)
- (e)2: the empty-state button "Try AI Filtering" is not shown while the entry is closed. (owner, 2026-12-24)
- (e)3: the settings-page message is a static note with no close button. (owner, 2026-12-24)
- (e)4: the API is not changed; `resolvePromptToEventFilter` and `saveAIEventFilter` stay callable directly, only the web entry is closed. (owner, 2026-12-24)

### Gate approval 2026-12-24

- Pre-Coding Approval Gate: approved by the owner on 2026-12-24.

### Relayed answer 2026-12-24 (delegate: root)

- Question: Code review of Story 11.28 (branch claude/s-C9-preview) is done: 0 decision-needed, 7 patch, 3 defer, 12 dismissed. The findings are written to the story file under 'Review Findings'. The 7 patches: (1) required message and close-label pair in the FilterHub popover, no English fallback; (2) aria-describedby on the popover message; (3) keyboard, screen-reader and settings-note a11y suite cases; (4) failure message on the pinned-empty hold assertion; (5) a pick test for feed or favorites; (6) record PopoverClose in the File Change Plan; (7) check the settings empty-state sentence. How do you want to handle the patches?
- Answer: Leave as action items (Recommended)
- Source: _bmad-output/specs/ritual-session-orchestrator/root-consultant-spec.md, heading "11.1 Follow-up round (replaces \"stop\" for patch items only, one round)": the reviewer never applies patches (owner, 2026-12-04)
- Request: 9d6b44e9-087e-42fb-b318-bcb8fcfb0bca

### Master merge conflict on the story file, 2026-12-24 (owner)

- The add/add conflict on the Story 11.28 story file when `origin/master` is merged (master holds the early checkpoint copy written from this branch by the status pull request #435) is resolved by taking the branch version. Answer "Ambil versi branch". This covers that file only; `sprint-status.yaml` keeps the usual rule (later time, higher status per row) and any other conflict still goes to the owner. (owner, 2026-12-24)

### Owner answers after the second review, 2026-12-24 (owner)

- The six open patch items of the second review get one extra follow-up round and a third review (`--extra-followup 11.28`). Answer "Satu ronde lagi". (owner, 2026-12-24)
- The draft pull request is opened after that round, so that `master` commits do not enter the review diff. (owner, 2026-12-24, the option text of the same answer)
- Merge conflict in `backlog.yaml` with `origin/master`: keep all three rows (`IDEA-261224-oac`, `FIND-261224-uef` of this branch and `FIND-261224-tm2` of `master`), then run `backlog-check.py`. Answer "Simpan ketiganya". (owner, 2026-12-24)
- A review child leaves the story `in-progress`, in the story file and in `sprint-status.yaml`, never `review` or `done`: only the root moves it to `review`, after the run. (root, applying the owner's instruction of the slice prompt and the note on "Status after review" above, 2026-12-24)

### Relayed answer 2026-12-24 (owner)

- Question: The second review left patch items. Run one extra follow-up round?
- Answer: Yes, one extra follow-up round and a third review, then stop (owner, --extra-followup).
- Request: extra-followup-11.28

### Owner answers after the third review, 2026-12-24 (owner)

- Merge conflict in `deferred-work.md` with `origin/master`: keep both sections. Standing rule for this slice: a later conflict in an `_bmad-output` file where each side only added its own new block is also resolved by keeping both, without asking, and reported. Any other conflict still goes to the owner. Answer "Simpan keduanya, jadi aturan". (owner, 2026-12-24)
- The five patch items of the third review are fixed by one dev child, with no further review; CI on the draft pull request verifies them. Answer "Perbaiki, tanpa review lagi". (owner, 2026-12-24)

### Merge instruction, 2026-12-24 (owner)

- "PR sudah fail. perbaiki. merge PR saat hijau." The root fixes the failing checks of pull request #443 and merges it once it is green. This replaces, for this pull request only, the earlier rule that the root never merges the code pull request. It does not allow marking the story `done`. (owner, 2026-12-24, chat of the root session)
