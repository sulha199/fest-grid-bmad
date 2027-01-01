# Release-candidate (RC) extraction prompt and schema: specification (W1, 2026-12-06)

Shortened.

## 1. What RC is

RC is the main extraction call of the release candidate: the production request (built by `buildGeminiExtractionRequest`) plus

- the per-schedule `stage` (required field);
- the typed facts per event: `prizes[]`, `promos[]`, `inclusions[]`, `isFree`;
- the schedule `performers` array (Story 11.6);
- an explicit request-level `maxOutputTokens` (8192);
- no `evidence` copy field anywhere (decision 9).

The main-schedule flag is derived in code and never trusted from the model. Price tiers are not in this call (section 6). The highlight is composed in code from the typed fields (Story 11.7) and is never written by the model.

## 2. Which POC arms RC is built from

## 3. How RC differs from G-end (all unmeasured; the gate measures RC itself)

## 4. Schema additions (RC against A)

| Path | Type | Required | Notes |
|---|---|---|---|
| `events[].schedules[].stage` | STRING enum | **required** | `event`, `registration`, `submission`, `announcement`, `preparation`, `other` (six, the database values) |
| `events[].prizes[]` | ARRAY of OBJECT | optional | item: `kind` (required, enum MONEY, ITEM, SCHOLARSHIP, DOORPRIZE, CERTIFICATE, OTHER), `value` (required, string as written), `isTotal` (optional boolean) |
| `events[].promos[]` | ARRAY of OBJECT | optional | item: `kind` (required, enum PERCENT_OFF, AMOUNT_OFF, BUY_GET, FREE_ITEM, BUNDLE, CASHBACK, OTHER), `value` (required, as written), `conditions` (optional, at most 80 characters by instruction) |
| `events[].inclusions[]` | ARRAY of STRING | optional | at most 6 entries of at most 40 characters, by instruction |
| `events[].isFree` | BOOLEAN | optional | true only when the source states the event itself costs nothing |

Nothing else changes: `isMainSchedule` and `eventStartDate` stay required on a schedule exactly as in production, `ticketPrice` stays, there is no tier field, no `evidence`, no `highlight`. The five event-level fields are optional by design.

Where code guards fill a missing or wrong value:

| Value | Guard |
|---|---|
| `stage` missing or not one of the six | Title rule v2 (`classifyEventStages`, Story 11.5, `stage_source = rule_v2`), else `event` with `stage_source = default`. A model-provided stage is written with `stage_source = model` (Story 11.4). |
| main flag | Never read from the model: `computeDisplayFlags` (AD-58 rule 2). |
| bounded shapes | Entry counts and lengths (6 inclusions, 40 characters, 80 characters of `conditions`) are only instructions in the POC; Story 11.6 has to enforce them in code. |
| contact details in facts and performers | The 3.6j leakage guard on performers stays; the instruction forbids phone, email and link in facts, a code check for facts is still to be added. |

## 5. Where the new instructions sit

## 6. Second call (not part of RC's main call)

Prices are not in the main call; they come from the second call (Story 11.8, plan R1). The tier part has no evidence field, a price string of at most 20 characters and an output cap of 1,500 tokens.

## 7. Offline size comparison (chars, `dump-rc.ts`; tokens estimated as chars/4)

## 8. Known risks

## 9. Pass criteria (A4, Story 11.2 and AD-61) and what the gate must measure

## 10. What remains to port to production

## 11. Assumptions and open points for the owner

## 12. Reproduce (offline)
