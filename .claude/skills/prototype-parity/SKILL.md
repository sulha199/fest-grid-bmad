---
name: prototype-parity
description: 'Implement or fix UI so it matches an HTML prototype exactly (pixel-perfect), with a browser measuring the result against the prototype instead of prose acceptance criteria. Use when the user says "follow the prototype", "ikuti prototype", "pixel perfect", "samakan dengan prototype", "prototype parity", or names a file under design-artifacts/**/prototypes/ as the thing to match.'
---

# Prototype parity

The prototype is the contract; a browser, not a reader, measures the result against it. This replaces the slow part of the story ritual (describing the prototype in prose, then checking by eye). It removes no QA or QC: lint, build, tests and the adversarial review still run. Full rules, the **Who wins** table and the scope tiers: `references/protocol.md` (read it before the first edit; it is the source of truth, this file is the map).

## When

UI only, on a component that already exists (or a new state of one), with an HTML prototype frame as the target. Not for a new page, new data, new behaviour or new copy: those are stories. Inside a `bmad-quick-dev` run the same protocol loads from `_bmad/custom/bmad-quick-dev.toml`.

## Tools (all in `packages/visual-audit`, run as `pnpm --filter @festgrid/visual-audit <script> -- <args>`)

| Script | What it does |
|---|---|
| `parity:new` | Scaffolds a draft manifest + browser entry for one prototype frame; adds the `@festgrid/ui` export and the CSS-build globs. Never overwrites. |
| `parity:report` | Runs one entry; writes `report.md` (findings, stale verdict), `report.json`, `comparison.png` (prototype \| live \| difference). Exit 3 = stale prototype. |
| `scope:classify` | Tier 1-4 of the files you are about to touch (how far a style change reaches). Exit 3 = tier 3/4, ask the owner. |
| `build:vendor-parity-tailwind` | Rebuilds the CSS both renders share (after a new prototype or class). |

## Steps

1. **Intake.** Name the prototype file and frame (its caption), the component, and the state. Read `_bmad-output/project-context.md`, `frontend-ui.md`, `testing.md` (and the PRD sections only if behaviour is in doubt). Check the prototype's authority: `registration-cta/` prototypes are not authoritative for colour or markup (A-8).
2. **Entry.** Find the manifest entry, or `parity:new` and fill its TODOs (props that reproduce the frame, callbacks, root selectors that each match exactly one element, one anchor per visible element; icons with `compareBox: ['width','height']` and `ICON_PAINT_PROPERTIES`).
3. **Red run.** `parity:report`. Green: stop, report. **Exit 3 (stale prototype): do not edit the component.** Sort the differences with the Who-wins table, then ask the owner only what the table leaves open (`AskUserQuestion`, with the table in the question text).
4. **Scope.** `scope:classify -- <file>` before editing a file. Tier 1-2: edit (narrow a tier 2 change behind the variant or prop). Tier 3-4: stop, ask; nothing there changes through this path.
5. **Close the loop** until the entry has no unrecorded difference and no stale ledger entry. What cannot or should not match goes in the ledger: `accepted` (cite the rule or owner decision) or `status: 'open'` (undecided); pin every entry to its `live`/`reference` values. Never widen a tolerance, drop an anchor or leave an entry unpinned to get green.
6. **Gate.** Re-run every manifest the classifier listed, the consumers' unit tests, lint and type checks; the review step of the surrounding workflow runs unchanged, with the ledger given to the reviewers.
7. **Report in the owner's language**: scope verdict, counts of accepted/open with reasons, tier 3/4 findings left unchanged, what the gate does not cover, and show `comparison.png`. Do not name a post or real event in repo files (CLAUDE.md section 5).

## Never

- Mass-edit a component to match a stale prototype; edit `design-artifacts/` (a `bmad-ux` run refreshes prototypes); register a draft entry that is red by design (`test:manifests` runs registered entries); treat the picture as the verdict (the findings are).
