# Story 11.29: Backfill the type and categories of active events from a labelled list

## Story Details

- Epic: 11
- Story ID: 11.29
- Status: done
- Process tier: **Full** (production database write).
- Where: local, slice L9.

## Story

As a visitor,
I want the fun runs, parenting classes and public notices already listed to carry the new type and categories,
so that the filters are right for events that exist now, not only for new posts.

## Owner decisions of 2026-12-30 (they replace the re-read of `epics.md` Story 11.29)

- The targets are labelled by hand, by Claude in the owner's session, using the earlier labelled sets as
  the pattern. **No model re-reads any post.** The owner sees only the cases that are truly doubtful
  (one of 23; the owner said yes to it).
- The work goes through to the production apply, then the story is marked `done`.

The `epics.md` text is updated to match in the pull request of this story (the cue lists, the re-read and
its answer files are dropped).

## Acceptance Criteria

1. **Input.** A data script reads a labels file (`TAXONOMY_LABELS_FILE`, kept outside git, under `private/`
   or outside the repository; any other path is refused). Each entry names one event id, its group
   (G1 participatory, G2 parenting, G3 nature, G4 public service) and the types and categories the event
   should carry. An unknown field value, a duplicate id or a malformed entry refuses the whole run.
2. **Write rule** (unchanged from `epics.md`). Only these changes are possible, applied to the CURRENT
   stored values: add `ACTIVITY`, `PUBLIC_SERVICE`, `PARENTING`, `NATURE_AND_ADVENTURE`; remove
   `COMPETITION` only for a G1 entry that adds `ACTIVITY`; remove `FAMILY_AND_KIDS` only for a G2 entry
   that adds `PARENTING`; remove `SCIENCE_AND_ENGINEERING` only for a G3 entry that adds
   `NATURE_AND_ADVENTURE`. Nothing else is added or removed, whatever the labels file says beyond that
   (such an entry refuses the run). A replacement takes the removed value's place; an addition goes before
   `OTHER`; at most 6 real categories with `OTHER` last (an addition that would pass 6 is skipped and
   counted).
3. **Scope.** Active events only (`selectActiveEventIds`). An event with an applied moderator correction is
   left alone and counted.
4. **Columns.** Only `events.types`, `events.categories`, `events.highlight` and
   `events.highlight_rules_version` are written. The highlight is composed from the planned types with the
   shared composer. Schedule rows are not written; the `healDisplayFlags` sweep brings their flags to the rule.
5. **Harness.** The Story 0.55 harness: dry run by default, `--apply --expect-plan <fingerprint>`, a rollback
   file outside the repository, updates only, a guard over the columns the plan read.
6. **Reports** hold counts only (never a URL, caption, name or phone).
7. **Production run.** Dry run with `backup_ro`; the planned counts must match the labels (stop and ask if
   not); apply with the writer credential; drift count; a second dry run that plans 0.
8. **Documents.** `docs/infrastructure/3-database.md` and `project-rules/backend-database.md` name the new
   script and its columns. Legal docs: no change. No Lambda imports the definition.

## Tasks / Subtasks

- [x] Task 1: Label the targets (23 events) and record the labels outside git (AC: 1)
- [x] Task 2: The data script and its tests (AC: 1 to 6)
- [x] Task 3: Documents and the `epics.md` text (AC: 8)
- [x] Task 4: Three-layer code review (AC: all)
- [x] Task 5: Production run and its record (AC: 7)

## Production run record

Run on 2026-12-30 (local time) by Claude in the owner's session, on the owner's order to go on to the apply.
Code: commit `169928f42` of branch `claude/p-11-29` (run before the merge; the script is local and no Lambda imports it).

| Step | Result |
| --- | --- |
| Targets (cue words of `epics.md` Story 11.29, read-only query) | 23 events: G1 12, G2 1, G3 2, G4 8; 27 source posts; none with a correction |
| Labels | 23 entries, kept outside git; 20 with a change, 3 without; the owner was asked about one doubtful case and agreed |
| Dry run (`backup_ro`), run again with the final code | planned 20, would-skip 0, fingerprint `f101fb3a18a4` both times |
| Planned values | added `ACTIVITY` 12, `PUBLIC_SERVICE` 7, `PARENTING` 1, `NATURE_AND_ADVENTURE` 1; removed `COMPETITION` 12, `FAMILY_AND_KIDS` 1 |
| Apply (writer credential from the AI processor Lambda, not printed) | applied 20, skipped-changed-since-plan 0; rollback and applied-rows files outside the repository |
| Second dry run | planned 0, unchanged 23 |
| Display-flag drift right after the apply | 1402 active events scanned, 0 drifted events, 0 drifted schedule rows (nothing left for the sweep) |
| Stored values against the labels | 23 of 23 match |

## Dev Agent Record

- Review: three independent layers (blind, edge case, acceptance). No defect that writes outside the four
  columns or loses a value. Fixed: events with a correction awaiting verification are skipped too; all label
  values are checked against the enums; a label that only drops a replaced value is accepted; two document
  fixes. Left as they are: the harness prints only the error class for a refused labels file (as for the
  other scripts); the highlight's schedule rows are outside the per-row guard (drift checked after the apply);
  duplicate stored values are not cleaned.
- Tests: `backfill-taxonomy-labels.test.ts` 6 of 6 on a local database; type check, build and lint without errors.
- Legal docs: no change (no new data, vendor or use).
- Not done here: the toll-road notices still carry `PROMOTION` or `OTHER` (the write rule never removes them);
  some targets look like duplicates of each other (dedup, not this story).
