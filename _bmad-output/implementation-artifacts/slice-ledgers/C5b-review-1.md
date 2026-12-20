# Slice review 1 of C5b (Stories 12.1c and 12.3a)

Diff: `git diff origin/master...HEAD`, 20 files. Story 12.1c (part A of the slice) is already on `master` (done, PR 352), so this diff holds only Story 12.3a part B: `DestinationCaution`, `destination-caution.ts`, the EN and ID message, the a11y cases, the records and one `ALLOWED_READERS` entry. The cross-story reading covered the 12.1c selection rule, the 12.3a part A classifier and the part B mark.

Rules read by this session: `project-context.md`, `project-rules/frontend-ui.md`, `project-rules/testing.md`. `backend-database.md` and `security.md` were not read: the only backend file in the diff is a ratchet test, and the diff changes only a rule sentence in `backend-database.md`. The reviewer layers were not launched as separate subagents: the owner's prompt asked for a slice-level read-only pass, and the part B diff is small. Say so plainly.

Checks run: `registration-options.read.ratchet.test.ts` (20 pass), `destination-caution.test.ts` (6 pass), `DestinationCaution.test.tsx` and `packages/ui/src/a11y` (129 pass).

## Patches

None.

## Decisions needed

None.

## Deferred

Both items are in `deferred-work.md`, section "Deferred from: slice review of C5b (Stories 12.1c and 12.3a, 2026-12-20)", and on the backlog as `FIND-261220-mnl` (checks 3 and 17 clean for that row).

1. `_bmad-output/planning-artifacts/epics.md:7159` (Story 12.5a) and Story 12.6 (about line 7170): the hand-off of the caution mark is only in the 12.3a story file and `EXPERIENCE.md`. Neither story's text in `epics.md` says it must show `DestinationCaution`, and 12.3a AC 2 ("wherever the destination host is shown") is met only through them. Why: the owner chose "mark only, no reader", so no 12.3a defect, but a story created from `epics.md` alone can miss it. Fix when 12.5a is created: add the line to its ACs.
2. `apps/web/src/features/events/destination-caution.ts:29-31` and `packages/ui/src/features/events/DestinationCaution.tsx:4`: `useDestinationCaution` has no caller and no test, and `t as Translate` bypasses next-intl's key typing; `DestinationCautionProps` is declared in both files (same shape). Why: harmless today, a mechanism written twice; settle when 12.5a first uses it.

## Dismissed

- Acceptance criterion 2 of 12.3a not shown on any screen: decided by the owner (gate answer "Mark only, no reader", 2026-12-20); not a finding.
- 12.1c picking shortener and link-hub links now that the host gate is gone, against 12.3a marking them: consistent, that is the purpose of the pair. Part A's classifier is on `master` and was closed in its own review.
- Ratchet entry for `destination-caution.ts` (`registration-options.read.ratchet.test.ts:39-45`): reason and story present, first `deepStrictEqual` updated, the file reads no query and sends nothing to analytics. Correct.
- No change in `packages/ui` a11y cases beyond the mark: it is not a control, so the "every control gets a case" rule is met by the three added cases (axe, keyboard, screen reader).
- Locale parity (EN and ID) and the "never safe" wording: covered by `destination-caution.test.ts`.

Result: clean
