---
stepsCompleted: [1, 2, 3, 4, 5, 6]
scope: Epic 15 (Personalized Discovery) only; second check after implementation-readiness-report-2026-12-24-epic-14.md
checkedAt: commit c45b9e03
documentsIncluded:
  - prds/festgrid-prd-2026-07-10-2047/prd.md (3.21, 3.22, Section 5 amendments, KPIs)
  - festgrid-architecture-spine.md (AD-64 to AD-69)
  - epics.md (Epic 15, Stories 15.1 to 15.12)
  - discovery-bucket-plan-2026-12-23.md
  - ux-designs/ux-festgrid-2026-12-24/ (DESIGN.md, EXPERIENCE.md, mockups)
  - project-rules/frontend-ui.md
---

# Implementation Readiness Assessment Report: Epic 15 (second check)

**Date:** 2026-12-24
**Project:** festgrid
**Verdict:** **NEEDS WORK, limited to the UI stories** (0 critical, 6 major, 14 minor)

Both earlier critical findings and all 13 major findings are closed or decided by the owner; one part of C2 remains (N6). The backend stories 15.2 and 15.4 can be created now, and 15.1 as soon as the owner confirms its worked examples. Stories 15.3, 15.6, 15.7, 15.8 and 15.10 need the answers below first.

How it was run: non-interactively. **Assumption:** the documents listed above are the confirmed set. Code claims were checked by reading; no test, deployment or production query was run. The owner's decisions were not reopened.

## Document Discovery

One current version of each document. The earlier UX folder covers Epic 10 only and was not used.

## PRD Analysis

The requirements are those of the first report (FR148 to FR156, seven NFR groups). Added since: the title row keeps the event count; the limits include builds the user waits for; pages after a rebuild use the new order; the anonymous bucket runs while personalization is off; history ships without waiting for the legal review, with its privacy text and deletion.

## Epic Coverage Validation

| FR | Stories | Status |
| --- | --- | --- |
| FR148 | 15.4, 15.5, 15.7, 15.9 | Covered |
| FR149 | 15.1, 15.3, 15.5 | Covered |
| FR150 | 15.1, 15.6, 15.12 | Covered; caps worded differently in PRD and AD (n4) |
| FR151 | 15.5, 15.7, 15.11, 15.12 | Covered; refused refresh conflicts with the UX (N5) |
| FR152 | 15.1, 15.8, 15.9 | Covered; states missing (N1) |
| FR153 | 15.2, 15.10 | Covered; hiding the controls has no signal (N2) |
| FR154 | 15.6 (display in 15.7) | Covered; the location step is not designed (N1) |
| FR155 | 15.7, 15.10 | Covered |
| FR156 | 15.3 | Covered; history-off screen conflicts (N3), privacy text missing (N6) |

9 of 9 FRs have a story.

## Check of the Earlier Critical and Major Findings

| Earlier finding | State | Evidence |
| --- | --- | --- |
| C1 no UX | Closed | Approved UX exists; its gaps are N1, N3, N4 and N5 |
| C2 history before legal, privacy and deletion | Closed by owner decision, except the text itself | AD-68 rule 9, AD-67 rule 6, Story 15.3; see N6 |
| M1 control arm | Closed | `personalized: false` keeps the pipeline (AD-65 rule 1, AD-69 rule 2) |
| M2 forward dependency | Closed | 15.4 covers `OWN` and `DATE`; 15.6 and 15.12 add the others |
| M3 next batch | Owner decision: keep 30 minutes | Consistent in PRD, AD-66 and 15.9 |
| M4 inline builds outside the limits | Closed | AD-66 rule 6, Story 15.5 |
| M5 time window on read | Closed | AD-64 rule 1, Story 15.4 |
| M6 ranking not determinate | Closed, pending the examples | AD-64 rule 8; 15.1 needs the owner's confirmation |
| M7 history paging and navigation | Closed | AD-68 rule 4; API detail in n5 |
| M8 story size | Closed | Twelve stories; 15.7 is still the largest (n9) |
| M9 writes without a story | Closed | 15.3, 15.5, 15.10; order detail in n6 |
| M10 KPI | Closed | AD-69 rule 3, Stories 15.7 and 15.10 |
| M11 event count | Closed by owner decision | AD-65 rule 3, Story 15.7 |
| M12 epic number | Closed | Epic 15, recorded in `project-context.md` |
| M13 daily gate | Closed | AD-67 rule 2, Story 15.11 |

**Owner decisions:** no document reopens one. The only conflict is N5, where a UX state would hide the new order from occasional users who pull to refresh.

## UX Alignment Assessment

### UX Document Status

Found and approved: `ux-designs/ux-festgrid-2026-12-24/`. The three-dot menu without a box, the stiff and cancellable pull, and no visible refresh button are consistent across the UX and the stories.

### Screens and states per UI story

| Story | Has | Missing |
| --- | --- | --- |
| 15.3 | History list, empty, off, delete question, switch, menu entry | Off with entries kept (N3); privacy text (N6); load error |
| 15.6, 15.7 | Pull states, menu, building, limit, signed out | Search or filters active, signed-out location (N1); refused refresh with a newer list (N5) |
| 15.8 | Card menu, Undo, focus | Detail page result, search results (N1); real card layout (N4); failed save |
| 15.9 | No new screen needed | None |
| 15.10 | Panel with switch and Reset | Reset confirmation and result; privacy text (N6) |

### Major findings

**N1. The UX does not say what happens outside the plain Discovery list.** Open cases:

- **Search, category or location filter active:** are the card menu, pull-to-refresh and "Segarkan" shown? PRD FR152 keeps a dismissed event in search and filters, so "the card leaves at once" is wrong there.
- **Detail page:** what the user sees after "Tidak tertarik" (stay, or go back), and where the Undo appears, also when the page was opened from History, favorites or a direct link.
- **Signed-out location:** where permission is asked and whether the first load waits. AD-65 allows no reorder after the first response. The epic's prerequisites list this item, but the UX does not cover it.

*Fix:* add three rows to the state table. Proposed: card menu only on the default list and its time filter; on the detail page stay with toast and Undo; use a location only when already granted, and apply a new one at the next refresh. Add the signed-out states to 15.7's criteria, because 15.6 shows visitors nothing until 15.7.

**N2. The web cannot tell that the server switch is off.** AD-69, 15.8 and 15.10 hide the Settings panel and "Not interested" while it is off. No API field carries this. `source: DATE` also means personalization off or the control arm, and Settings does not call Discovery.
*Fix:* add a read-only field, for example `mySettings.personalizationAvailable`, in 15.4, and name it in AD-69.

**N3. Turning history off hides entries that were kept.** The user may choose "Matikan, simpan riwayat", and PRD 3.22 keeps those entries until cleared or expired, still counting as signals. The history-off state shows only an explanation and "Nyalakan riwayat", with no list and no "Hapus semua". The user could then neither see nor delete the data.
*Fix:* with kept entries, show the notice above the list and keep "Hapus semua". Use the present screen only when nothing is kept.

**N4. The card menu position does not fit the real card.** The mock shows date and distance at the left with free space at the right. In `EventCard`, that row has the status pill at the left and the date and distance at the right, so the dots would sit on the distance text. In a two-column phone card, a 44 px hit area there also covers part of the title, taking taps meant for the event. The whole body is inside the card's link, and nested controls are not allowed (`frontend-ui.md`). The card is also under a registered prototype parity gate.
*Fix:* redraw it on the current card with the status pill, reserve space in the row, make the button a sibling of the link (as the favorite is), reuse `EventActionsMenu` (it draws its menu in a portal; the card clips overflow), and update the parity prototype and `frontend-ui.md` in 15.8. Do the same for `DiscoveryTitleRow` in 15.7.

**N5. A refused refresh could hide the new order.** The rebuild on open uses the 30-minute slot, so a pull soon after it is refused. The UX then shows "Daftar Anda sudah terbaru". But the rebuilt list is already stored, and the owner's decision, PRD FR151 and AD-65 rule 4 say a pull shows it from the top. The text is also untrue when a stale list was refused only because of the limit.
*Fix:* a pull always applies the ids returned by the mutation. Show the toast only when they equal the list on screen, and use neutral wording for the limit. Add this to 15.7.

**N6. The privacy text that 15.3 must ship does not exist.** AD-68 rule 9 and Stories 15.3 and 15.10 require it. The UX has one line per panel and names no place for a fuller text, and no privacy page was found in the web app. This is what remains of C2, and 15.3 is the first story that collects this data.
*Fix:* the owner approves a short text in both languages (what is recorded, why, 90 days, how to delete, that kept entries count as signals) and its place. Proposed: inside the "Privasi dan personalisasi" tab.

## Epic Quality Review

The epic delivers user value, all dependencies point backwards, and the split fixed the earlier size problem. Stories 15.1, 15.2, 15.4 and 15.6 are enabling stories without a visible result of their own, which is acceptable here.

### Minor findings

| # | Finding | Fix |
| --- | --- | --- |
| n1 | `excludeIds` stops at 600, but after a rebuild the list can hold the shown cards, 200 new ids and two batches of 200. The date continuation would then be rejected. | Raise the limit to 1,000, or drop ids that need no exclusion |
| n2 | 15.5 writes `open_days` on every first Discovery call, also while the personalization switch is off. | Write it only with the switch and personalization on |
| n3 | Reset deletes the bucket, but AD-66 rule 6 exempts only location and settings changes from the 30 minutes. A user who resets gets date order for up to 30 minutes. | Name reset as exempt, or state the result |
| n4 | AD-64 rule 8 lets the caps give way; PRD FR150 and 15.1 say "at most" without exception. | Add the exception to PRD and 15.1 when the examples are confirmed |
| n5 | History pages by a cursor and the UX groups by viewing day, but `Query.events` has only `offset`, and no field returns the viewing time. | Name the cursor argument and a `lastViewedAt` value in AD-68 |
| n6 | 15.5 says the settings writers set `inputs_changed_at`, but the personalization field arrives in 15.10; clearing history (15.3) must set it too. | Put each writer in its own story |
| n7 | 15.7 gives the pinned list its own query key, but the favorite update in `home-content.tsx` touches only the `events` prefix, so hearts would not change at once. | Add it to 15.7 |
| n8 | A re-added favorite only clears `deleted_at`, so its time is not stored; category restore (15.1) cannot see it. | Accept the limit or store the time |
| n9 | 15.7 holds paging, navigation, pull-to-refresh, the menu, impressions and the flag. Gate 2 will probably ask to split the pull gesture. | Split it as 15.7a now |
| n10 | Pull-to-refresh: the page itself is the scroller, so the browser rule must sit on the root element and be removed when leaving Discovery. No rule for a pull while the filter drawer or a menu is open. | Add both to 15.7 |
| n11 | "Existing toast" is ambiguous: the column toast and the Undo toaster look different, and the mock matches neither exactly. Undo focus ("next card, or Urungkan for keyboard users") needs one rule. | Name the component; keep focus on the next card, with Undo reachable |
| n12 | No UX for Reset confirmation, a failed "Not interested" save, or a History load error. | Three rows in the state table |
| n13 | 15.1 uses the tier "Standard"; the project has Full, Light and Small. No sprint rows and no `epic-15-readiness.md` yet. | Correct it; run `bmad-epic-readiness-check` and sprint planning |
| n14 | Leftover text: nine "epic to be set" marks in the PRD; the event-count sentence placed before "It applies to" changes what "It" means; the taken AD numbers stop at 63; "app session" in AD-66 against "visit" in AD-65; AD-63 questions Q4 and Q6 do not mention the `discovery` input. | One editing pass |

## Summary and Recommendations

### Overall Readiness Status

**NEEDS WORK, limited to the UI stories.** No critical issue is left. The six major findings need short additions, not a redesign.

### Critical Issues Requiring Immediate Action

None.

### Recommended Next Steps

1. Owner: approve the privacy text and its place (N6), and confirm the proposals for N1, N3 and N5.
2. Update EXPERIENCE.md for N1, N3, N5, n11 and n12, and redraw the card on the current layout (N4).
3. Update AD-69 and 15.4 for N2, then the minor points in the spine, PRD and epic.
4. Run `bmad-epic-readiness-check` and sprint planning. Start with 15.2, then 15.4; 15.1 after its examples; 15.3 after N3 and N6.

### Final Note

This assessment found 20 issues (0 critical, 6 major, 14 minor), against 33 in the first check.

Assessor: Claude (`bmad-check-implementation-readiness`), 2026-12-24.
