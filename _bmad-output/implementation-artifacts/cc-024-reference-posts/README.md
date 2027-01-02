# CC-024 reference posts (regression fixtures for Story 3.6s)

Four small **made-up** examples of multi-event extraction and grouping. The links are placeholders; the raw
sample outputs that used to be here were removed.

Each `<n>-<code>-<grouping>.json` file has the `poc-ingestion-preview.ts` cache shape (`scrapedAt`,
`imageUrlExpiresAt`, `scrapedPost`). Each `*.gemini-response.json` file has the extraction response shape
(`{ isEvent, events[], groupingReason, ... }`) and is used by the deterministic CI test (Task 9.2), which
replays it through AJV validation and the per-event transform pipeline with no network calls.

The opt-in live tests (Task 9.3) cannot run on these placeholders: point them at local copies of real posts
that are kept outside the repository.

| # | File | Expected grouping |
|---|---|---|
| 1 | `1-Fak_Post042-program-lineup.json` | One event, several schedules (`program-lineup`) |
| 2 | `2-FakePost041-dependent-stages.json` | One event, dependent stages (`dependent-stages`) |
| 3 | `3-FakePost036-roundup.json` | Several events (`roundup`), up to the per-post cap |
| 4 | `4-FakePost045-separate-events.json` | Three events (`separate-events`) |
