# Prototype parity protocol (the fast path)

Added 2026-12-18; moved into the `prototype-parity` skill 2026-12-20 (was `_bmad/custom/prototype-fast-path.md`). Entry points: the skill (`.claude/skills/prototype-parity/SKILL.md`, when asked directly) and `_bmad/custom/bmad-quick-dev.toml` (`activation_steps_append`, inside a quick-dev run) **only** when the intent builds or changes UI from an HTML prototype. It does not shorten QA or QC: lint, build, test, and the adversarial review of `bmad-quick-dev` stay as they are. It replaces the slow part, which is describing the prototype in prose acceptance criteria and then reading the result by eye. The prototype is the contract, and a browser measures the result against it.

## When it applies

All of these:
- The intent names an HTML prototype (`design-artifacts/**/prototypes/**/*.html`), one of its frames, or says "follow the prototype".
- The work is UI only: layout, spacing, type, icons, shape, colour of components that already exist, or a new state of one.
- The component can be mounted alone by the `packages/visual-audit` engine (a client-bundle entry like `manifests/client-entries/event-action-panel-entry.ts`).

A frame whose differences all fall in tier 3 or 4 files stops at the check above, so it ends as a report, not as an edit. It does not apply to a new page, new data, new behaviour or new copy. Those go through the full story ritual.

## The contract

- The prototype frame is the contract for **layout**: box position and size, spacing, type size and leading, icon size. The measurable form is a manifest entry of the `prototype-parity` rule (`packages/visual-audit/manifests/event-action-bar-prototype-parity.ts` is the template; rule semantics are in `_bmad-output/project-rules/testing.md`, "Prototype parity gate").
- `prototypes/registration-cta/` is **not authoritative for colour or markup** (`EXPERIENCE.md` A-8, and tokens and a11y rules win). Translate its layout, never its classes. Colour, radius, weight, shadow and borders are still compared, but a difference there is recorded as `open`, never fixed silently.
- The spec file for the run is short: one line per frame (caption, manifest entry name, state), the scope verdict, and the ledger. No prose acceptance criteria that restate the prototype.

## Steps (in this order)

1. **Read the rules** the quick-dev persistent facts already require (`project-context.md`, `frontend-ui.md`, `testing.md`).
2. **Red first.** For each frame in scope, find the parity manifest entry or scaffold a draft:
   `pnpm --filter @festgrid/visual-audit parity:new -- --name=<kebab> --component=<Export> --import=@festgrid/ui/<subpath> --source=packages/ui/src/<file>.tsx --prototype=<repo-relative .html> --caption="<frame caption>" [--frame-width=<px>]`.
   It writes a browser entry and a manifest (a draft, **not registered**), adds the `@festgrid/ui` export and the CSS-build globs, and never overwrites. Fill the `TODO(parity:new)` markers: the props that reproduce the frame's state (the prototype's own strings), the callbacks, the root selectors (each must match exactly one element) and one anchor per visible element. Rebuild the CSS when a prototype or class is new: `pnpm --filter @festgrid/visual-audit build:vendor-parity-tailwind`. Then run:
   `pnpm --filter @festgrid/visual-audit parity:report -- <entry name> [--module=manifests/<file>.ts] [--chromium-path=<path>]`.
   It prints and writes (to `packages/visual-audit/.parity-report/<entry>/`, git-ignored) `report.md` (the findings table, with a "check first / likely derived" hint per row), `report.json` and `comparison.png` (prototype | live | difference in red). Exit 0 = no unrecorded difference, 1 = differences, 3 = stale prototype (below), 2 = bad input or the component did not mount (the browser errors are printed). `pnpm` shows any non-zero as 1: read the report. Registered entries run in `manifests-proof.spec.ts` too (`cd packages/visual-audit && npx playwright test manifests-proof.spec.ts -g "<entry name>"`). The findings are the work list. If it is green already, nothing is left to do.
   **Stale-prototype check (do it on the first red run, before any edit).** `parity:report` applies it for you (`assessStaleness`, exit 3): more than 10 differences, or more than 10 % of the compared values, means the prototype is possibly stale and you **stop**: do not mass-edit the component to match it. A prototype predates every later owner decision and token change (the second use of this path, `event-card-calendar-row/thumbnail-fallback.html` of 2026-09-14, gave 64 differences in 252 values against a card that had been reworked since). Sort the differences with the **Who wins** table below, classify the files the remaining ones live in (step 3), and ask the owner with `AskUserQuestion` only about the ones the table leaves open: update the prototype to the shipped design, change the component to the prototype (a story if tier 3 or 4), or record them as `open`. The git history of this clone is squashed, so file dates cannot answer it; the red run does.
3. **Classify the scope before editing a file**: `pnpm --filter @festgrid/visual-audit scope:classify -- <file> ...`, and again with `--diff` before the lint/build/test gate. The tiers are below.
4. **Implement** tier 1 and tier 2 changes. Narrow a tier 2 change behind the variant or prop the prototype is about (`variant === 'bar' && ...`), so the other variants do not move.
5. **Close the loop** until the entry reports no unrecorded difference and no stale ledger entry. What cannot or should not be matched goes in the ledger:
   - `accepted`: cite the owner decision, story AC or A-8 finding that allows it.
   - `status: 'open'`: undecided, reported on every run. Pin it (`live` / `reference` values) so further drift is a finding.
   Never widen a tolerance, drop an anchor, or leave an entry unpinned to get green.
6. **Re-run every manifest the classifier listed** for the touched files (tier 2 reaches other consumers), and the unit tests of those consumers.
7. **Quick-dev steps 3 and 4 run unchanged**: the lint/build/test gate, then Blind Hunter and Edge Case Hunter. Give the reviewers the parity ledger with the diff.
8. **Report**: the scope verdict, accepted and open counts with their reasons, what the gate does not cover (below), any tier 3 or 4 finding you did not change, and show `comparison.png` of the final run to the owner (it is the quickest way to see what the table means; it is not the verdict, the findings are).

## Who wins: prototype or released design (per difference)

The default is **the prototype wins**: a difference with no recorded basis on the live side is drift and is fixed toward the prototype. The released design wins a difference only with a basis you can cite. Ask the questions in order, per difference (not per prototype), and stop at the first yes.

| # | Question | If yes | Ledger / action |
|---|---|---|---|
| 1 | Does the prototype value break a rule that outranks it (contrast 4.5:1, 44 px target, text-size floor and its A-9/A-11 exceptions, a design token, `EXPERIENCE.md` A-8)? Measure it, do not assume. | Live wins | `accepted`, cite the rule and the number |
| 2 | Does a dated owner decision, a `DESIGN.md` / `EVENT-CARD-DESIGN.md` token or a story AC **newer than the prototype's last revision** set the live value? | Live wins; the prototype is stale | `accepted`, cite it. Refresh the prototype in the next `bmad-ux` run (do not edit `design-artifacts/` here) |
| 3 | Does matching the prototype break a named sibling rule or a test that pins the released behaviour (for example "favorite text is never smaller than TILL", the date-box sizing manifests)? | Live wins | `accepted`, cite the rule or test; changing it is a story that changes the pin |
| 4 | Is the difference only the prototype's own markup or harness (a root without `text-xs`, `block` against `flow-root`, a spacer element, placeholder art, sample copy such as "1.2k" against "1200")? | Not a component difference | Change the anchor or the harness input, do not ledger it |
| 5 | Does it follow mechanically from another difference (a box moves because its neighbour is wider)? | Not decided separately | Closes with its root cause; list it under that root |
| 6 | Do the sources disagree (spec prose says one thing, the token another, the prototype a third) and none of 1-3 settles it? | Unclear | `open`, pinned, and ask the owner with `AskUserQuestion` |
| 7 | None of the above | Prototype wins | Fix toward the prototype. Tier 1-2: the fast path does it. Tier 3-4: stop, it is a story |

What does **not** count as a basis: "it has always been like that", "the shared primitive does it" (the `Button` 16 px icons had no decision behind them), and "the prototype is old". Age is a reason to ask, not a reason to win.

How to weigh two sources that disagree: a dated owner decision beats a design-doc token, which beats a story AC, which beats the prototype (a static snapshot), which beats unreferenced code. A design doc can lag the code and a prototype can lag the doc: check which one cites the later decision before concluding. A worked example with 64 differences is `_bmad-output/specs/prototype-parity-triage/event-card-compact-thumbnail-fallback-326.md`.

## Scope tiers: how far does a style change reach?

The prototype cannot tell you: one frame knows nothing about the other consumers. The tier comes from the file that owns the live value and from who imports it (`src/rules/style-scope.ts`, `scope:classify`).

| Tier | Meaning | Examples | Fast path |
|---|---|---|---|
| 1 element-local | class literal in a file used by one caller, or a test | `px-4` in a component imported once | edit |
| 2 component-wide | a component several callers or variants share (2 to 5 importers) | `EventActionPanel` (bar, aside, footer, row; 4 importers) | edit behind a variant or prop, re-run its manifests |
| 3 shared primitive | `packages/ui/src/core/ui/**`, a `core/` component with 3+ importers, any file with 6+ importers | `Button` (27 importers, `rounded-md`, `[&_svg]:size-4`), `IconButton`, `PageContainer` | **stop, ask the owner** |
| 4 token / global | `globals.css`, `tailwind.config.*`, `DESIGN.md`, `*-tokens.ts`, `overlay-z.ts` | `--radius`, colour tokens, z-index tiers | **stop, ask the owner** |

Rules of thumb the classifier cannot see, so you apply them:
- The tier is the file's maximum reach. A guarded edit in a tier 2 file is allowed, and the manifests prove it stayed local.
- A value that the prototype repeats on the same element role in every frame, and that DESIGN.md has no token for, is a token candidate: report it, do not create it.
- If the prototype wants something the primitive does not give (for example `rounded-xl` on a primary that is the shared `Button`), the local override is tier 1 or 2 but **diverges from the primitive**. That is a recorded `open` question for the owner, not a quiet className override. Changing the primitive is tier 3.
- A prototype value that contradicts a token, a contrast rule or an a11y rule loses (A-8). Record it as `accepted` with the rule as the reason.

## Stopping on tier 3 or 4

Use `AskUserQuestion`. Say how many files import it (the classifier prints them), name the options (local override, change the primitive in its own story, record a deviation) and your recommendation. Nothing in tier 3 or 4 is changed by this path.

## What the gate does not cover (say so in the report)

The picture (`comparison.png`) is for the eye and is not a verdict: only the named anchors are checked. SVG `fill` and `stroke` are compared on icon anchors that list `ICON_PAINT_PROPERTIES`, not the glyph's path shape; one viewport and light mode; no hover, focus or pressed states; frames without a manifest entry; copy. The 320 to 1440 px matrices (`responsive-overflow`, `responsive-popups`) still need the local stack and are not replaced by this path.
