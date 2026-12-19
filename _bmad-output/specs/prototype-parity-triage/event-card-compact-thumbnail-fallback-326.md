# Triage of the 64 parity differences: `EventCardCompact` against `thumbnail-fallback.html` (326 px frame)

Date: 2026-12-19. Method: the **Who wins** table in `_bmad/custom/prototype-fast-path.md`. Source of the differences: the first red run of the draft entry `packages/visual-audit/manifests/event-card-compact-prototype-parity.ts` (64 of 252 compared values, tolerance 0.25 px). The entry stays unregistered until the owner has answered the questions at the end.

Prototype: `design-artifacts/UX-festgrid-run-1/prototypes/event-card-calendar-row/thumbnail-fallback.html` (revised 2026-09-14, rounds 1-6). Live: `packages/ui/src/features/events/EventCardCompact.tsx` with `EventCardMediaPrimitives.tsx` and `event-card-media-tokens.ts`.

## Result

| Bucket | Count | Meaning |
|---|---|---|
| A. Live wins, with a citable basis | 24 | `accepted` once the owner confirms; the prototype is stale there |
| B. No basis found, prototype wins | 3 | fix toward the prototype |
| C. Prototype markup or harness, not a component difference | 8 | change the anchor or harness, no ledger entry |
| D. Follows from another difference | 28 | closes with its root cause |
| E. Sources disagree, owner decides | 1 | `open`, ask |
| **Total** | **64** | |

So 3 differences are real drift to fix, 1 needs a decision, 24 are the prototype lagging behind recorded design, and the remaining 36 are noise or consequences. Only 4 of 64 need the owner or a code change.

## A. Live wins (24)

| Anchor.property (live / prototype) | Basis (table question) |
|---|---|
| date-box box.width, box.height, padding-top/right/bottom/left (6): `px-3 py-2`, 65.5 x 68 / `px-2.5 py-1.5`, 47 x 80.5 | Q2. `EVENT-CARD-DESIGN.md` `event_card_compact.date_box.base` is `px-3 py-2`; Story 1.i1k "give EventCardDateBox the design-specified two-tier chrome"; date-box sizing manifests (BUG-047) pin the box. The prototype predates BUG-047 (2026-09-26) |
| date-month font-size, line-height (2): 14 px / 12 px | Q2. Same token: `month: text-sm` |
| date-day font-size, line-height (2): 30 px / 24 px | Q2. Same token: `day: text-3xl` |
| till-tag box.width, box.height, font-size, line-height (4): 14 px / 11 px | Q3 and Q2. Story 1.i1l rule 5 (IDEA-046 row 5): TILL is `text-xs`, stepping to `text-sm` by container width; favorite text must be >= TILL (`EVENT-CARD-DESIGN.md`, round 6). 11 px is also above the floor, so the prototype is not wrong, only older. **Note:** the compact token's own comment still says `text-[10px]` (stale, below the floor) |
| status-badge background-color (1): `emerald-700` / `emerald-600` | Q1. `EXPERIENCE.md` A-8: white on `emerald-600` is 3.76:1, below 4.5:1; `emerald-700` is about 5.5:1. The design doc token (`happening_now`, `emerald-600`) predates it |
| status-badge padding-left/right, font-size, line-height (4): `px-2`, 12 px / `px-1.5`, 11 px | Q2. `event_card_status_badge.base` is `text-xs px-2 py-0.5` ("no change needed", bmad-ux pass 2026-09-14) |
| nearby-badge padding-left/right, font-size, line-height (4) | Q2. `event_card_nearby_badge.base` is `text-xs px-2 py-0.5` |
| venue display (1): `line-clamp-1 break-all` / `truncate` | Q2. Owner feedback 2026-09-27, recorded in the component's comment: "location-name in one line, break-word: all". The design doc still says `truncate` (lags) |

## B. No basis found, prototype wins (3)

| Anchor.property (live / prototype) | Why there is no basis | Fix |
|---|---|---|
| title font-size 12 px / 14 px | `event_card_compact.title` is `text-sm font-bold line-clamp-2` (revised 2026-09-14, "was text-xs"). Story 1.i1l task 6 applied the 2-line clamp but not the size, so the title inherits the card's `text-xs`. No later decision found | `EventCardCompact.tsx`: add `text-sm` to the title span. Tier 2 (3 importers), local to this card |
| title line-height 16 px / 20 px | Same cause | Same fix |
| favorite-count font-weight 600 / 500 | `event_card_favorite_count_badge_large.base` is `font-medium`. The count span is `font-semibold` for every scale, which is right for the small pill (token says `font-semibold`) | `EventCardMediaPrimitives.tsx`, large scale only. **Tier 3** (16 importers): a story, not the fast path |

## C. Prototype markup or harness (8)

| Anchor.property | Why it is not a component difference | Action |
|---|---|---|
| card font-size, line-height (2): 12 px / 16 px | The prototype's card root has no `text-xs`, so it inherits the body's 16 px. Every child sets its own size | Compare the children only, drop these two from the anchor |
| date-box font-size, line-height (2) | Same cause, on the date box root | Same |
| date-month padding-top (1): 0 / 6 px | The prototype adds `pt-1.5` to the month as a spacer under the TILL tag; the live box gets that room from `py-2` | Drop this property from the anchor |
| title display (1): `block` / `flow-root` | `line-clamp-2` implementation detail, same layout | Drop |
| favorite box.height (1): 72 / 58 px | Live stretches to the row (`items-stretch`); the prototype's `h-full` has no height to resolve against. The icon and count sit centred either way | Compare the icon and count, not the stretch |
| favorite-count box.width (1): 33 / 26.5 px | The harness shows "1200", the prototype "1.2k". The component prints the number as given | Pass the same string, or record a copy difference |

## D. Follows from another difference (28)

card box.height (1, from the date box); date-month box.x/y/width/height (4) and date-day box.x/y/width/height (4, from font sizes); title box.x/width/height (3, from the date-box and favorite widths, and the title size in B); venue box.x/y/width (3); status-badge box.x/y/width/height (4); nearby-badge box.x/y/width/height (4); favorite box.x (1, from E); favorite-icon box.x/y (2); favorite-count box.x/y (2). They disappear when their root cause (A, B, E) is settled, so they get no entry of their own.

## E. Sources disagree, owner decides (1)

| Anchor.property | The disagreement |
|---|---|
| favorite box.width: 44 px / 80 px | Prototype: `w-20`, "box actively grows". `EXPERIENCE.md` line 243 repeats "the favorite control's own box actively grows", but then defines it as the **icon** scaling (36 px at 326 px, up to 56 px at 655 px), which live implements and which matches the prototype (the icon width and height are not in the 64). The token says `min-w-11`. The live box is 36 px of icon in a 44 px box; the prototype gives it 80 px, which also takes 36 px of width away from the title |

## Done on 2026-12-19

- **Title `text-sm` (B, tier 2): applied** in `EventCardCompact.tsx`, with a regression test (`EventCardCompact.test.tsx`). Re-running the draft entry: 64 -> 58 differences. The title's font-size, line-height and height, and the venue's y are gone, as the triage predicted for the 2 roots and their derived rows. What is left of the title and venue is their x and width (follow from the date box, A, and the favorite width, E) and `display` (C).
- **Favorite box width (E): not decided here.** It is the owner's call and nobody has made it. My recommendation is to keep the live 44 px box: the spec text (`EXPERIENCE.md` line 243) defines the growth as the icon scaling, which live already does and which matches the prototype (36 px at 326 px), the token says `min-w-11`, and the prototype's 80 px box would take 36 px of width from a two-line title. Until the owner answers, the entry for `favorite.box.width` is `open`, pinned at 44 px against 80 px.
- **Large favorite count `font-medium` (B, tier 3): still a story**, not done by the fast path.

## What follows

1. ~~**Fix (fast path, tier 2):** the compact title `text-sm`.~~ Done, see above.
2. **Story (tier 3):** `font-medium` on the large favorite count, in `EventCardMediaPrimitives.tsx`.
3. **Owner:** the favorite box width (E), and confirm bucket A so it can become `accepted`.
4. **Prototype refresh:** `thumbnail-fallback.html` (and probably `with-thumbnail.html`) lags `EVENT-CARD-DESIGN.md` on the date box, badge padding and sizes; the next `bmad-ux` run should bring them up to date. The compact token's `till_label` comment (`text-[10px]`) is stale too.
5. **Gate:** drop the C properties from the anchors, then register the entry with A as `accepted` (pinned), E as `open`, and the root of B as the work.
