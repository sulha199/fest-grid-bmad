---
title: 'Add to calendar: per-device options and richer calendar entry'
type: 'feature'
created: '2026-12-24'
status: 'in-review'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/project-rules/frontend-ui.md'
  - '{project-root}/_bmad-output/project-rules/security.md'
  - '{project-root}/_bmad-output/project-rules/testing.md'
baseline_commit: '649af0f'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Adding a schedule downloads an `.ics` file that the user must find and open by hand. The calendar entry also says little: no working link back to the event in FestDaily and no schedule facts.

**Approach:** After a schedule is added, show a sheet with the calendar choices that work on the user's device (Apple Calendar, Google Calendar, Outlook.com, `.ics` file), and write a calendar entry that leads with the FestDaily event link and lists the important schedule and event information.

**Owner's words (2026-12-24, Indonesian):** generate the file so the phone opens the calendar app directly, the file name holds the event or schedule name; desktop gets a popup of options; "lanjut, buat popup sesuai tabel dan push ke branch preview"; "pastikan teks di kalender juga intuitif seperti menampilkan link event di aplikasi festdaily, berikut informasi penting terkait jadwal dan acara".

Options per device, first is primary: iPhone/iPad: Apple Calendar, Google Calendar. Android: Google Calendar, `.ics` file. Desktop: Google Calendar, Outlook.com, `.ics` file.

## Boundaries & Constraints

**Always:** Free services only, no API key and no OAuth. Calendar links in the page are first-party routes (`/api/calendar/*`); the outbound-link ratchet and its exemption ceiling stay unchanged. A timezone is used only when `RESOLVED`. The entry holds only public event data and only the FestDaily link (no organizer link, no revealed number). Saving to "My Calendar" stays one `setCalendarAdditions` call and does not wait for, or block, the sheet. UI texts in `en` and `id`.

**Ask First:** A calendar subscription feed, the Google Calendar API, any new database field or backend resolver change.

**Never:** Try to open a downloaded file from the page. Add a dependency. Change the list query, the event card or the extraction prompt.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Timed, resolved zone | start and end time, `RESOLVED` | UTC instants in all three outputs | N/A |
| Unresolved zone | `NEEDS_CLARIFICATION` or none | wall-clock (floating) time | N/A |
| No start time | date only | all-day, end exclusive; description says the time is not announced | N/A |
| Month precision | `datePrecision: month` | description says the exact date is not announced | N/A |
| Stage date, not event day | `displayIsDummy`, stage `registration` | title names the stage; description says it is not the event day | N/A |
| End not after start | end time before start on the same day | 2 hour duration | N/A |
| Sheet link for unknown event or schedule | bad ids | 404 JSON | unexpected error: 500 |
| Save fails | mutation rejects | sheet still offered; error toast and announcement; toggle rolls back | existing rollback |

</frozen-after-approval>

## Code Map

- `apps/web/src/app/api/calendar/ics/route.ts` -- current `.ics` route (`attachment`, `<slug>.ics`)
- `apps/web/src/lib/calendar/buildIcsCalendar.ts` -- title, location, time rules, `ics` serialization
- `apps/web/src/features/events/EventDetailWrapper.tsx` -- `handleAddToCalendar` calls `window.location.assign`
- `apps/web/src/features/events/queries.graphql` -- `getEventForIcsExport`
- `packages/ui/src/core/responsive-sheet.tsx` -- bottom sheet below `lg`, dialog from `lg`
- `apps/web/e2e/add-to-calendar-batch.spec.ts` -- expects an automatic download

## Tasks & Acceptance

**Execution:**
- [x] `packages/domain/src/events/calendar-entry.ts` -- pure rules: title, description, location, wall-clock timing, file name; 100% tests -- one content source
- [x] `apps/web/src/lib/calendar/*` -- load event, convert to instants, serialize `.ics`, build Google and Outlook URLs, detect device
- [x] `apps/web/src/app/api/calendar/{ics,google,outlook}` -- routes; `ics/[filename]` carries the file name in the path; `open=1` sends no `Content-Disposition`
- [x] `apps/web/src/features/events/CalendarExportSheet.tsx` and wrapper -- sheet replaces the automatic download; focus returns to the opener
- [x] `apps/web/locales/{en,id}.json` -- sheet and entry texts
- [x] tests: route, lib, sheet, wrapper, a11y, e2e; rule text in `frontend-ui.md`

**Acceptance Criteria:**
- Given a signed-in user, when a schedule is toggled on or the dialog is confirmed, then the sheet lists those schedules with the options of their device and nothing downloads by itself.
- Given several schedules, when the sheet is open, then each has its own row and one file holds all of them.
- Given an already added schedule, when the dialog is confirmed unchanged, then the sheet opens again.
- Given any calendar output, when opened, then the description starts with the localized FestDaily event URL.

## Design Notes

Google and Outlook buttons point at first-party routes that answer 302 to a fixed host. This keeps one content builder on the server, keeps the outbound-link ratchet intact and needs no extra client query fields. Whether Android opens the Google Calendar app after a redirect is verified on a device.

## Verification

**Commands:**
- `pnpm --filter @festgrid/domain test` -- 100% coverage
- `pnpm --filter web test`, `pnpm --filter web lint`, `pnpm --filter web build` -- green

## Owner change (2026-12-24, after the first preview)

"User harus mengklik tombol opsi kalender baru dia di-track sebagai menambahkan kalender." Opening the sheet records nothing; pressing a calendar choice saves the addition and fires its analytics. This replaces the frozen line "Saving to My Calendar ... does not wait for, or block, the sheet" and the "Save fails" row: a failed addition shows a toast, the sheet stays open.

