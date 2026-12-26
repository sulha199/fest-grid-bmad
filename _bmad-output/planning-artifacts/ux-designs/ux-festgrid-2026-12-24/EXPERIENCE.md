---
status: final
updated: 2026-12-24
sources:
  - ../../prds/festgrid-prd-2026-07-10-2047/prd.md (3.21, 3.22)
  - ../../festgrid-architecture-spine.md (AD-64 to AD-69)
  - ../../epics.md (Epic 15)
---

# Personalized Discovery: experience

Mocks: [`mockups/semua-layar.png`](mockups/semua-layar.png), built by `mockups/build.js`. This file wins over a mock. Phone frames only; desktop keeps the same controls in the existing layout.

## Foundation
Mobile-first web app. Visual identity: [DESIGN.md](DESIGN.md). Indonesian and English; WCAG 2.2 AA.

## Information Architecture
| Surface | Reached from |
|---|---|
| Discovery title row and card menus | Discovery |
| Riwayat dilihat (History) | user menu |
| Privasi dan personalisasi (a page of its own, `/settings/privacy`) | user menu, "Pengaturan privasi" / "Privacy settings" |

**Change 2026-12-26 (owner):** the privacy and personalization controls are a page of their own for every signed-in user, not a new tab of account settings, because account settings is now for moderators only. The panels, texts and states below are unchanged; where they say "tab", read this page. The mock `08-pengaturan.png` shows the panels, not the place.

## Component Patterns
- **Not interested:** three dots on the card at the right of the status-pill row ([`mockups/kartu-titik-tiga.png`](mockups/kartu-titik-tiga.png), option A, owner), one item "Tidak tertarik"; on the detail page the same item in the existing three-dot menu. The card leaves at once; toast "Disembunyikan dari Temukan" with "Urungkan" (at least 5 s, stays while focused or hovered). Undo puts the card back in place. Focus moves to the next card; "Urungkan" is the next tab stop.
- **Refresh:** phone and tablet use pull-to-refresh (owner). The title-row three dots open "Segarkan" on every width, so desktop, keyboard and screen-reader users have the same action (PRD: a button equivalent).
- **Pull-to-refresh, deliberately stiff `[ASSUMPTION: numbers to tune on a device]`:**
  1. Starts only when the page is already at the top when the finger goes down, and the movement is mainly vertical. A scroll that reaches the top during one gesture never starts it.
  2. The indicator follows at half the finger's travel and appears after 24 px of travel.
  3. It arms at 160 px of finger travel (80 px of indicator) and says "Lepas untuk menyegarkan".
  4. Cancel: release before it arms, or slide back up under the line before releasing. The text says so.
  5. Refresh starts only on release. The browser's own pull-to-refresh is off on this page (`overscroll-behavior-y: contain`).
- **History:** latest first, grouped by day ("Hari ini", "Minggu ini", older by date), ended events marked "Sudah selesai", "Hapus semua" with confirmation.
- **Settings:** two panels, personalization (switch, Reset) and history (switch, link). Turning history off asks: "Matikan dan hapus", "Matikan, simpan riwayat", "Batal" (Cancel leaves it on).

## State Patterns
| State | Shown |
|---|---|
| Building the list | indicator "Menyusun daftar Anda…", old cards stay |
| First visit, nothing yet | card skeletons |
| Pull or "Segarkan" | always apply the list the server returns; toast "Belum ada yang baru" only when it equals the one on screen |
| Build failed | old list or date order, no error page |
| History off, nothing kept | explanation and "Nyalakan riwayat" |
| History off, entries kept | the same notice above the list; "Hapus semua" stays |
| History failed to load | existing error state with retry |
| Search or a category, type or location filter active | no card three dots, no pull-to-refresh, no "Segarkan" (default list and its time filter only) |
| "Tidak tertarik" on the detail page | back to the list it came from, with the Undo toast; from a direct link, stay and show the toast `[ASSUMPTION]` |
| "Tidak tertarik" failed to save | the card returns; error toast |
| Reset | confirmation dialog, then toast "Personalisasi diatur ulang" `[ASSUMPTION]` |
| Location | never asked automatically; used only when already granted |
| History empty | "Acara yang Anda buka akan muncul di sini" `[ASSUMPTION]` |
| Signed out | no three dots on cards, no History, no Settings tab; pull and "Segarkan" reload the shared list `[ASSUMPTION]` |
| Server switch off | no "Tidak tertarik", no personalization panel; history stays (AD-69) |

## Privacy text (tab "Privasi dan personalisasi", approved by the owner 2026-12-24)
> **Riwayat dilihat:** kami mencatat acara yang Anda buka dan kira-kira lamanya dibaca, supaya Anda bisa menemukannya lagi. Disimpan 90 hari, hanya Anda yang bisa melihatnya. Anda bisa mematikannya atau menghapusnya kapan saja.
>
> **Personalisasi:** urutan Temukan memakai favorit, kalender, acara yang Anda baca, acara yang Anda tandai tidak tertarik, dan lokasi tersimpan. Kami tidak memakai akun yang Anda ikuti dan tidak menebak agama atau kesehatan Anda. Anda bisa mematikan atau mengatur ulang kapan saja.

English:
> **Viewed history:** we record the events you open and roughly how long you read them, so you can find them again. It is kept for 90 days and only you can see it. You can turn it off or delete it at any time.
>
> **Personalization:** the Discovery order uses your favorites, calendar, events you read, events you marked not interested and saved locations. We do not use the accounts you follow and do not guess your religion or health. You can turn it off or reset it at any time.

## Interaction Primitives
Tap, pull down, existing toast and dialog. All motion is `motion-safe`.

## Accessibility Floor
Both three-dot buttons have a name ("Opsi untuk {event}", "Opsi daftar") and a 44 px hit area. Indicator text and toasts are polite live regions. The dialog traps focus and returns it.

## Key Flows
**Rina, on the bus.** She opens the app, sees a fun run she does not care about, taps its three dots, "Tidak tertarik"; it leaves. Back at the top she pulls down by accident, reads "Lepas untuk menyegarkan", slides back up and nothing changes. Later she pulls on purpose, releases, and new events appear from the top.
