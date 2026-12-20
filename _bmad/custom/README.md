# BMad Customizations

This directory contains customizations for BMad workflows and agents.

## Important Note: `bmad-create-story` Fork

The `bmad-create-story` skill has been deliberately forked to enforce structural and architectural compliance according to `story-content-structure.md` and `story-split-gate.md`.

Because there is no sanctioned override path for core template and step files, the following files have been modified directly in the installed skill directories (`.cline/skills/bmad-create-story/`, `.claude/skills/bmad-create-story/`, and `.agents/skills/bmad-create-story/`):
- `SKILL.md` (Added Step 3.5 for Story Split Gate Validation)
- `template.md` (Restructured to the canonical 15-section shape)
- `checklist.md` (Rewritten to enforce structural/gate compliance)

### Upgrade Warning

**A future `bmad upgrade` or `bmad update` will overwrite these files.** 

When that happens, the structural compliance checks and template shape will be lost. To restore them after an update, you will need to recover `SKILL.md`, `template.md`, and `checklist.md` from version control (Git history) and re-copy them to the respective `.cline/`, `.claude/`, and `.agents/` directories.

The persistent facts added to `_bmad/custom/bmad-create-story.toml` are safe and will survive updates by design.

## Prototype fast path (`bmad-quick-dev`)

`bmad-quick-dev.toml` has an `activation_steps_append` entry that loads the protocol of the `prototype-parity` skill (`.claude/skills/prototype-parity/references/protocol.md`) when the intent builds UI from an HTML prototype. The same protocol runs outside quick-dev when someone invokes the skill directly ("follow the prototype", "pixel perfect"); its tools are `parity:new`, `parity:report` and `scope:classify` in `packages/visual-audit`. The prototype is the contract (a `prototype-parity` manifest entry per frame, red first), the scope of each style change is classified (`pnpm --filter @festgrid/visual-audit scope:classify`, tiers in `packages/visual-audit/src/rules/style-scope.ts`), and tier 3 and 4 changes stop for the owner. It adds to the quick-dev workflow; the lint/build/test gate and the review step are unchanged. Unlike the `bmad-create-story` fork above, it edits no installed skill file, so a BMad update does not remove it.
