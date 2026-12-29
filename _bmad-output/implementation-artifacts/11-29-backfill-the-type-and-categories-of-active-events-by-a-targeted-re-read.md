# Story 11.29: Backfill the type and categories of active events from a labelled list

## Story Details

- Epic: 11
- Story ID: 11.29
- Status: in-progress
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

- [ ] Task 1: Label the targets (23 events) and record the labels outside git (AC: 1)
- [ ] Task 2: The data script and its tests (AC: 1 to 6)
- [ ] Task 3: Documents and the `epics.md` text (AC: 8)
- [ ] Task 4: Three-layer code review (AC: all)
- [ ] Task 5: Production run and its record (AC: 7)

## Production run record

Not run yet.
