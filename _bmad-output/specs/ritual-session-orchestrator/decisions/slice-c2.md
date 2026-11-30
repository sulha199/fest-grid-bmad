# Decisions for slice C2 (Story 11.1)

Handed to every child of the batch with `--decisions <this file>`. A child applies what is written
here without asking, and asks about everything else.

## For every story in this batch

- Never merge; the owner approves every merge (a merge to master deploys production). (owner, 2026-11-30)
- Production behaviour of extraction must not change in 11.1. (owner, 2026-11-30)
- No production database, no AWS, no writer credential, no Gemini calls on real posts. (owner, 2026-11-30)
- No real captions, names or phone numbers in any file. Stage named files only. (owner, 2026-11-30)

## Story 11.1 (Add a prompt seam to the extraction request builder)

- A variant is passed as an option on the builder: `variant?` on BuildGeminiExtractionRequestOptions, a plain object {id, buildSystemInstruction, buildResponseSchema, maxOutputTokens?}; the production variant is one exported constant and the default. (owner, 2026-11-30)
- A variant supplies its own response validation (its own AJV schema); the gate scores each arm with that arm's validator. (owner, 2026-11-30)
- The schema-size check measures and reports (measureGeminiSchemaComplexity, delta against production, flag "size not proven by a live call"), never fails; a test pins only the production figure. No ceiling is invented. (owner, 2026-11-30)
