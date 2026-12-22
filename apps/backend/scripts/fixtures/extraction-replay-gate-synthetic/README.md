# Synthetic replay gate set

Made-up posts, labels and recordings for the offline tests of the replay release gate (Story 11.2). Nothing here is real: the captions,
event names, URLs (`example.invalid`) and images (1x1 placeholder PNGs) are invented. The real gate set always lives outside the repository.

- `synthetic-001`, `-002`, `-003`: `label.json` (the eval's label) and `gate.json` (the gate's own label: the card line a labelled event may show, tiers, an image ticket price).
- `recording-mixed.json`: both arms, six runs of three posts, with one defect of each kind (the table below).
- `recording-clean.json`: the same recording with no defect (a `PASS` case).

The recordings carry the freeze id `REPLACED-AT-TEST-TIME`; the tests put the freeze id of the set in. The calls are dated 2026-12-02; the tests freeze the set on 2026-12-01.

## Cells of `recording-mixed.json` (runs 1 to 6; every other cell is a full answer)

| Post | Labelled events | Arm | Defect |
| --- | --- | --- | --- |
| 1 | Event Alpha (1 schedule) | B | run 6 stops at MAX_TOKENS (a lost run, one cap hit) |
| 2 | Event Beta (2 schedules), Event Gamma (1) | A | run 5 holds Beta only (a lost run) |
| 2 | | B | run 5 holds Beta with one schedule (a lost run); run 6 is rejected, a 400 after arm A answered (a lost run, one rejection) |
| 3 | Event Delta (1 schedule) | A | run 6 is not JSON (a lost run, one invalid answer) |

Lost runs, arm A then arm B: post 1: 0 and 1; post 2: 1 and 2; post 3: 1 and 0. Pooled 2 and 3, one cap hit and one rejection on arm B: `FAIL`.

## First-look composer (run 1 of each arm)

| Post | Label | Arm A card | Arm B card |
| --- | --- | --- | --- |
| 1 | `PRIZE`, contains "Rp 5.000.000" | `PRIZE` Rp 5.000.000: correct | `PRIZE` Rp 2.000.000: right kind, wrong fact |
| 2, Beta | `TIERS`, contains "Early" and "Regular" | `TIERS` Early, Regular: correct | `TIERS` Early, Regular, VIP: correct |
| 2, Gamma | none | no card | `PERFORMERS` Band Z: a card on a `none` label |
| 3 | `FREE` | `FREE`: correct | `FREE`: correct |

Arm A: 3 cards shown, 3 correct (precision 100%, recall 100%). Arm B: 4 shown, 2 correct (precision 50%, 95% interval 15.0% to 85.0%; recall 2 of 3).
Against an earlier release's precision: 0.4 or lower is a pass, 0.8 is within the noise (`OWNER DECISION`), 0.86 is a fail.

Reported items: arm B misses the one image ticket price (run 1 has no ticket price on Alpha's schedule) and adds one extra tier (VIP) on Beta; the performers of Gamma differ between arm B's runs.
