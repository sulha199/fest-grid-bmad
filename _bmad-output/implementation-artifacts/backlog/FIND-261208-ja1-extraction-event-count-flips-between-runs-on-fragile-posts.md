---
backlog_id: FIND-261208-ja1
title: "Extraction event count flips between runs on fragile posts and confidenceScore does not flag it"
captured: 2026-12-08
---

# FIND-261208-ja1: production extraction is unstable on fragile posts

## Capture

Found on 2026-12-07 and 2026-12-08 while building the Epic 11 release-candidate gate (POC folder `_bmad-output/poc/registration-extraction/`, `findings.md` section 12), by repeating the production extraction on the same real posts.

- On some multi-event posts the production extraction returned a different number of events on repeated runs of the same input.
- The silent kind of loss: the JSON is valid and complete, there is no error and no missing field.

## Does the model already flag it?

No. The per-event `confidenceScore` and the extraction-time completeness hints (`minScheduleCount`, `expectedScheduleNames`, only logged) do not identify a run that returned fewer events.

## Why it matters

A merged event shows once on the grid with the wrong dates and the other events are not discoverable. The Epic 11 gate (Story 11.2) must therefore compare a candidate against production's own spread on the same post, not against a presumed truth (rule R4 in the reslicing plan).

## Not decided

No fix chosen. Options are to be priced by whoever takes the row.

## Update 2026-12-09

Further offline measurements are in findings 12.7 and 12.8. No fix chosen.
