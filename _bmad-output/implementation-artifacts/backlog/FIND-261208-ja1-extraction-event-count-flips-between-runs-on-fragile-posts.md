---
backlog_id: FIND-261208-ja1
title: "Extraction event count flips between runs on fragile posts and confidenceScore does not flag it"
captured: 2026-12-08
---

# FIND-261208-ja1: production extraction is unstable on fragile posts

## Capture

Found on 2026-12-07 and 2026-12-08 while building the Epic 11 release-candidate gate (POC folder `_bmad-output/poc/registration-extraction/`, `findings.md` section 12). Model `gemini-3.5-flash-lite`, the production prompt and schema (arm A), real posts with their images, repeated runs on the same post.

- On two multi-event posts the production extraction returned a different number of events on repeated runs of the same input. One post alternated between 1 and 3 events: fewer than the stored count in 6 of 12 production runs of the second replay, 5 of 6 in an earlier one. On the other post 2 of 7 production runs returned fewer events than the stored count.
- On the 12-post gate set (8 runs per post planned) production returned fewer events than its own most frequent answer in 9 of 177 completed calls; one post accounted for 4 of them (4 of 8 runs).
- The silent kind of loss: the JSON is valid and complete, there is no error and no missing field.

## Does the model already flag it?

The extraction schema has a required `confidenceScore` per event (0 to 1, `production-extraction-variant.ts`), and extraction-time completeness hints (`minScheduleCount`, `expectedScheduleNames`) that are only logged. Measured on the gate raw answers (177 calls): the smallest per-event confidence is 0.95 in all 10 calls that returned fewer events than the reference, and 0.95 (124 calls), 0.90, 0.98, 1.00 and others in the 167 that did not; as a signal of a collapsed call it separates nothing (AUC 0.53 where 0.5 is chance). 176 of 177 calls report at least 0.90. So the score as asked today is not an indicator of a fragile extraction.

## Why it matters

A merged event shows once on the grid with the wrong dates and the other events are not discoverable. The Epic 11 gate (Story 11.2) must therefore compare a candidate against production's own spread on the same post, not against a presumed truth (rule R4 in the reslicing plan).

## Not decided

No fix chosen. Options to price when someone takes the row: a second extraction pass on posts whose event count looks short (the AD-29 completeness hints were measured on 2026-12-09 and cannot trigger it: 0 of 19 lost-event calls flagged, findings 12.6, so another trigger is needed), a stricter instruction on grouping, a count-stability check (two runs, take the larger), or a different indicator than `confidenceScore`.

## Update 2026-12-09

Two mechanisms, measured offline (findings 12.7): items regrouped as schedules of one event (tour, line-up) and items dropped (a promo-package post, a list read short). A second run keeping the larger count cuts the random losses (A 0.17 -> 0.05) but not the consistent ones; a cheap trigger (re-run when the first answer has one event or says single-event) fixes only the regrouped kind. The gate reference (A's own most frequent count) hides posts where A loses every time. A dedicated count call is not measured.

Counting call measured 2026-12-09 (findings 12.8): a text-only call that only counts events (about 5.2K input and 74 output tokens) is stable (same count in 8 of 8 runs on 9 of 11 posts) and equals the stored count in 72 of 88 calls; as a trigger for up to 2 re-extractions it brings the lost-event share from 0.17 to 0.01 (A) and 0.18 to 0.06 (RC) at about 2.2 calls per post, but cannot fix a post on which the extraction is consistently short.
