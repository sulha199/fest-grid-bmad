---
title: 'Toggle states, related-card words on /id, quota email link'
type: 'bugfix'
created: '2026-12-30'
status: 'done'
baseline_commit: 'a60a4fe55ed854e75ece50522ef594dd604d6e97'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** (BUG-261230-6hx) The toggle looks the same on and off. (BUG-261224-wu4) Related-event cards on the Indonesian detail page show English status words. (BUG-261225-j6f) The quota warning email links to `/settings/api-keys`, which does not exist.

**Approach:** Give the off state its own look (on stays ink; off is a light muted track with an ink outline; the knob casts no shadow), pass localized words to the related cards, and point the email at the API keys tab of Account Settings.

## Boundaries & Constraints

**Always:** Theme tokens only, both themes. Existing locale keys where one exists. Switch behaviour, size and accessible names unchanged.

**Ask First:** Any change to a theme token value or to another shared primitive.

**Never:** No schema, API or email-text change. No change to who receives the email.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Switch off | `checked=false` | muted track, ink outline, ink knob at the left, no knob shadow | N/A |
| Switch on | `checked=true` | ink track, page-colour knob at the right, no knob shadow | N/A |
| Related card, `/id`, day row | future, ended or running event | Indonesian status word and TILL tag | N/A |
| Related card, month row | `datePrecision: month` | unchanged month words | N/A |
| Related card, caller passes no words | labels absent | English defaults as today | N/A |
| Quota email | qualifying user | link ends `/settings/account?tab=api-keys` | N/A |

</frozen-after-approval>

## Code Map

- `packages/ui/src/core/ui/switch.tsx` -- shared switch: privacy, notifications, votes, onboarding, coming-soon dialog
- `apps/web/src/a11y/token-contrast.test.ts` -- token pairs; one describes the old unchecked track
- `packages/ui/src/features/events/EventDetailView.tsx` / `.types.ts` -- related cards get words only for month rows; `'till'` is a literal
- `apps/web/src/features/events/mapper.ts` -- `useEventDetailViewLabels`; the `EventCard` namespace already holds every word (see `home-content.tsx` cardLabels)
- `apps/backend/src/lib/notifications/send-quota-warning-emails.ts` / `.test.ts` -- the link
- `apps/web/src/features/events/correction-dialog.tsx` -- already links `/settings/account?tab=api-keys`

## Tasks & Acceptance

**Execution:**
- [x] `switch.tsx` + `switch.test.tsx` -- distinct checked and unchecked classes, no thumb shadow
- [x] `token-contrast.test.ts` -- pairs for the new track outline and knob
- [x] `EventDetailView.tsx`, `.types.ts` + a test -- optional related-card status and TILL words, used for non-month rows
- [x] `mapper.ts` -- fill them from `EventCard`
- [x] `send-quota-warning-emails.ts` + test -- new path

**Acceptance Criteria:**
- Given the light or the dark theme, when a switch is off and then on, then track fill and knob colour both differ.
- Given `/id/events/<slug>` with related events, when the cards render, then no English status word or "till" shows.

## Spec Change Log

- 2026-12-30: the owner approved this batch and its toggle colours in chat ("ya, kerjakan paket cepatnya, buat preview dan PR sesuai saranmu"), so Checkpoint 1 was not repeated. "Light grey" is the `muted` token (a pale cream in this theme). The literal "till" on the same cards is included with BUG-261224-wu4.
- 2026-12-30, review (Blind Hunter and Edge Case Hunter), patches: the related cards' repeat badge words (`DayOfWeek` plus the new `EventCard.repeatsOn` key, the only new locale text); the UI test asserts the running event's status and the badge; the knob takes a system colour in forced-colors mode; a contrast pair for the two track fills. The knob is 16px (it was 20px) to fit inside the outlined track; the switch keeps its size. Deferred: BUG-261230-7xe, FIND-261230-d0l. Not taken: a redirect for emails already sent (only users with a key or subscription get them, and regular users have none).

## Verification

**Commands:**
- `pnpm lint`, `pnpm build`, `pnpm test` (or `run-check.ts`) -- expected: pass

**Manual checks:**
- Screenshot of the switch off and on, light and dark.

**Results (2026-12-30):** lint and build pass; web 3020 and UI 2960 tests pass; the touched backend test file passes (2 tests). The whole `pnpm test` did not finish inside the 20-minute limit of `run-check.ts` (backend tests still running), so the full backend suite is left to CI. The screenshot was rendered from the built CSS, not from a signed-in page. No keyboard-only pass was done on the event detail page.

Legal docs: no change.

## Suggested Review Order

**Switch states**

- Off is an outlined muted track with an ink knob; no shadow
  [`switch.tsx:14`](../../packages/ui/src/core/ui/switch.tsx#L14)

**Related-card words**

- Words come from the `EventCard` namespace, as on list cards
  [`mapper.ts:112`](../../apps/web/src/features/events/mapper.ts#L112)

- Day rows take the caller's words; month rows are unchanged
  [`EventDetailView.tsx:478`](../../packages/ui/src/features/events/EventDetailView.tsx#L478)

**Quota email**

- Link now opens the API keys tab
  [`send-quota-warning-emails.ts:31`](../../apps/backend/src/lib/notifications/send-quota-warning-emails.ts#L31)

**Tests**

- Contrast pairs for both states
  [`token-contrast.test.ts:60`](../../apps/web/src/a11y/token-contrast.test.ts#L60)

