# Decisions for slice C3 (Story 11.13)

Handed to every child of the batch with `--decisions <this file>`. A child applies what is written
here without asking, and asks about everything else.

## For every story in this batch

- Never merge by hand; a merge to master deploys production. (owner, 2026-11-30, standing rule from slice C2)
- No production database, no AWS, no writer credential, no Gemini calls on real posts. (owner, 2026-11-30)
- No real captions, names or phone numbers in any file. Stage named files only. (owner, 2026-11-30)

## Shared references

- `_bmad-output/planning-artifacts/epic-11-12-execution-slices.md`, row C3 and Notes
- `_bmad-output/planning-artifacts/epics.md`, Story 11.13 (absorbs 11.7 and 11.18z)

## Story 11.13 (Derive display flags and the highlight on every write path, expose them, and ratchet them)

- Ships as two pull requests: API first, then web after deploy-infrastructure is green. (slice manifest, C3 note)
- Updates `docs/infrastructure/` in the same change (execution-slices Notes).
