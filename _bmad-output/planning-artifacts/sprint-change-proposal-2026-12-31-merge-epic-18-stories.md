---
backlog_id: CC-261231-v6j
---

# Sprint Change Proposal: merge four Epic 18 stories into two, and add a story merge check

Date: 2026-12-31. Trigger: the owner asked whether some not-yet-built stories are cheaper and still safe as one, and approved the answer ("Gabung dan tambah aturan"). Mode: batch. Scope: **Moderate** (backlog reorganisation; no change to the PRD, architecture or UX, and no acceptance criterion added, removed or reworded).

## 1. Issue

Each story pays a full ritual. The story gates only split stories; the owner's size rule of 2026-12-06 ("not too small") lived only in the Epic 11 and 12 reslicing plan, so later epics were cut without it.

## 2. Impact

- **Epic 18** goes from six stories to four: 18.1, 18.2, 18.4, 18.5. None had a story file or a branch on the remote.
- **Slices:** C28 carries the merged 18.2, C31 the merged 18.5 (two pull requests, API first). C29 and C32 are removed; C30 now needs C28.
- **Not changed:** PRD (FR171 to FR173 keep their text; only the story numbers in the coverage lines of `epics.md`), spine, UX, code.

## 3. Approach

Direct adjustment.

| Merge | Why it is safe | Cost accepted |
|---|---|---|
| 18.3 into 18.2 | same query builder and search specs; 18.3 already waited for 18.2 | the merged story is Full, its review is larger, and the day choices now also wait for the 18.1 deploy |
| 18.6 into 18.5 | same panel, both wait only for 18.4; Light and Small | one story with two pull requests |

Kept apart: 18.1 (production migration, must deploy first), 18.4 (large, real-phone check).

## 4. Changes

- `epics.md`: Stories 18.2 and 18.5 retitled and carry both sets of criteria; 18.3 and 18.6 are stubs; order, `Depends on` and FR coverage lines updated.
- `sprint-status.yaml`: rows 18-3 and 18-6 removed; rows 18-2 and 18-5 renamed.
- `epic-11-12-execution-slices.md`: table and manifest.
- `epic-readiness/epic-18-readiness.md`: amendment note.
- `story-split-gate.md`: new "Story Merge Check". `bmad-epic-readiness-check` (both copies): step 5b runs it. `_bmad/custom/bmad-correct-course.toml`: it applies to added stories.

## 5. Handoff

Developer. Success: `resolve-slice` tests pass on the new manifest, and the next epic readiness check reports its merge candidates.
