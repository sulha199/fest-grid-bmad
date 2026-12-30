---
status: final
updated: 2026-12-30
sources:
  - _bmad-output/planning-artifacts/prds/festgrid-prd-2026-07-10-2047/prd.md (event list search and filters, FR162, FR164, FR165)
  - _bmad-output/planning-artifacts/festgrid-architecture-spine.md (AD-33 layer tiers, AD-74 coming soon)
  - design-artifacts/UX-festgrid-run-1/prototypes/neobrutalism/search-filter-mode.html
---

# Search and filter: experience

## Foundation

A responsive web app (PWA). Phone first; a tablet keeps the phone layout; `lg` (1024 px) and up is desktop. The users are not technical: each control says what it does in everyday words, and choosing is preferred over typing. Visual identity: [`DESIGN.md`](DESIGN.md). Visual reference: [`mockups/search-filter-mode.html`](mockups/search-filter-mode.html) (approved by use); where the mockup and this file differ, this file wins.

`[ASSUMPTION]` marks a choice made while drafting. The owner accepted the draft on 2026-12-30 after checking the scope, the weekend rule and the popular topics; the other marks were not reviewed one by one.

**Scope.** The shared header and filter panel of the event lists: Discovery, Feed, Favorites and the account page. `[ASSUMPTION]` All four change together, because they share one component. The embeddable widget also uses it, with search only: it keeps its visible field and gets no filter panel. `[ASSUMPTION]` On a calendar view the time section is hidden, as today. `[ASSUMPTION]`

## Information Architecture

| State | Header | Below it |
|---|---|---|
| **Normal** (no keyword, no filter) | logo, app name, search, columns | the list |
| **Search mode** (panel open) | back, field, columns | time, location, event type, topic; sticky footer. Covers the page and the tab bar |
| **Results** (panel closed, keyword or filter set) | back, field, columns, then a row: "Ubah filter" and one removable tag per filter | the list |

Desktop has no separate mode: the field and the column toggle are always in the header, and the same panel drops below the field.

## Voice and Tone

Short, everyday Indonesian. "Jenis acara" (what form it takes) replaces "Tipe"; "Topik" (what it is about) replaces "Kategori". Values keep their current labels.

| Key | id | en |
|---|---|---|
| search placeholder | Cari acara, jadwal, tempat… | Search events, schedules, places… |
| time caption | Waktu | When |
| time choices | Semua · Hari ini · Besok · Akhir pekan · Tanggal | Any · Today · Tomorrow · Weekend · Date |
| location caption | Di mana? | Where? |
| no location | Di mana saja | Anywhere |
| device position | Dekat saya (Pakai posisi HP saat ini) | Near me (Uses this phone's position) |
| saved place | Dekat {name} | Near {name} |
| chosen place | {place} · sampai {km} km | {place} · up to {km} km |
| popup title | Cari acara di mana? | Find events where? |
| distance | Seberapa jauh? | How far? |
| popup buttons | Hapus lokasi · Selesai | Clear location · Done |
| clear a row | Hapus | Clear |
| other filters caption | Filter lainnya | More filters |
| type | Jenis acara | Event type |
| topic | Topik | Topic |
| all topics | Lihat semua topik / Tampilkan yang populer saja | See all topics / Show popular only |
| primary | Lihat {n} acara | Show {n} events |
| edit | Ubah filter | Edit filters |
| reset | Reset | Reset |

## Component Patterns

**Opening search (phone, tablet).** The search button opens search mode and focuses no input, so the keyboard stays closed and every filter is visible. The person taps the field to type (owner, 2026-12-30).

**Autofocus (desktop only, owner, 2026-12-30).** When a list page loads, the field takes focus and the panel stays closed; a click in the field or typing opens it. `[ASSUMPTION]`

**Field.** The list and the count update while the person types, after a short pause, as today. Enter closes the panel. The clear button empties the field and keeps the cursor there.

**Time.** Single choice, "Semua" by default. "Akhir pekan" is the coming Saturday and Sunday; on a Saturday or Sunday it is today through Sunday. `[ASSUMPTION]` "Tanggal" opens a date picker for one day, never a range (owner, 2026-12-30), today or later `[ASSUMPTION]`; the chip then shows that day. Days are the viewer's time zone.

**Location.** One row in the panel shows the choice ("Di mana saja", or "Dekat saya · sampai 10 km") and opens the current location popup: anywhere, this device's position, or a saved place, then a distance slider of 1 to 50 km. The rules stay as today (a saved place brings its own radius, permission and loading messages, sign-in for a signed-out visitor); only the wording changes. A choice applies at once; "Selesai" closes, "Hapus lokasi" returns to "Di mana saja".

**Event type and topic.** Two collapsed rows showing the chosen labels or "Semua"; one open at a time; several values can be chosen. A row with a choice has a "Hapus" button that clears that row only, open or closed (owner). Topic opens on the chosen values plus 8 popular ones, in a fixed order `[ASSUMPTION]`: Musik, Makanan & Minuman, Seni & Budaya, Keluarga & Anak, Olahraga, Pendidikan, Fashion & Gaya, Teknologi. "Lihat semua topik" groups all 25:

| Group | Categories |
|---|---|
| Hiburan & budaya | Music, Arts and culture, Food and drink, Hobbies, Holiday, Travel |
| Olahraga & kesehatan | Sports, Health and wellness, Nature and adventure |
| Belajar & karier | Education, Career, Business, Technology, Science, Finance |
| Keluarga | Family and kids, Parenting |
| Komunitas | Charity, Civic and community, Religion |
| Belanja & gaya hidup | Fashion and beauty, Gadgets, Automotive, Home and living |
| (no heading, last) | Other |

**Applying.** Every choice applies at once. "Lihat {n} acara" only closes the panel; `{n}` follows the choices. While it is being counted the button reads "Lihat acara". `[ASSUMPTION]`

**Reset** clears the keyword and every filter, and keeps the panel open.

**Back** (the arrow, the device Back button, Escape): from search mode it closes the panel and keeps the choices; from Results it clears everything and returns to Normal.

**Removing a tag** in Results removes that one choice. "Ubah filter" reopens the panel without opening the keyboard. Removing the last one, with an empty field, returns to Normal.

**AI filter.** Opens the shared coming-soon component with its `PRO` badge and "tell me" switch (AD-74), with a new feature id and surface. A signed-out visitor gets the sign-in popup first; today they only see a message. An AI filter that is already active shows as one tag in Results. `[ASSUMPTION]`

**Column toggle.** Unchanged behaviour and toast, in every state (owner). In phone search mode the panel covers the list, so only the toast shows the change.

## State Patterns

- **No result:** the existing empty state with Reset; the primary button reads "Lihat 0 acara" and still closes the panel. `[ASSUMPTION]`
- **Loading and error:** the existing list states.
- **Result cards** are the same whatever matched: no extra text says which schedule or performer matched (owner, 2026-12-30).
- **Old links:** `temporal=NEXT_7_DAYS` opens as "Semua", as other removed values do today.
- **Default Discovery list:** it keeps its own order (personal, or the general order) with "Semua" and "Hari ini". "Besok", "Akhir pekan", a date, a keyword or any other filter shows the date-ordered list.

## Search and order rules

- A keyword matches the event name, performers, location and **the name of any schedule**. This only adds: everything searched today stays searched (owner, 2026-12-30). Performers are searched on every schedule too, not only the main one. A `#` phrase still matches hashtags only.
- The keyword rule is shared, so the AI filter's keyword and Scout filters widen with it (owner, 2026-12-30).
- On a date-ordered list with no time choice, order stays FR162, the endpoint's default: running events first, by end date (owner, 2026-12-30).
- A time choice does not change the order (owner, 2026-12-30).
- The list is flat: no group heading and no accordion, on any list (owner, 2026-12-30).

## Interaction Primitives

Tap to choose; no swipe or long press is needed. Time chips scroll sideways on a narrow phone, with the last one partly visible. The panel body scrolls; its footer does not. The keyboard closes when a chip or a row is tapped.

## Accessibility Floor

- Targets at least 44 px.
- On a phone the panel is a modal dialog: focus stays inside, the page behind is inert, and closing returns focus to the search button (or the field in Results).
- It is drawn on the AD-33 `Overlay-modal` tier. This replaces the header's `Overlay-sticky` rule added for the old drawer.
- Chips state their choice with `aria-pressed` or as radios; rows use `aria-expanded`.
- The result count is announced politely after a change.
- The back, search, clear and column buttons each have a spoken name.

## Responsive & Platform

- 320 px wide must fit the header with the full app name and no sideways page scroll.
- Desktop: the panel drops under the field on a click or on typing, with a shaded page; a click outside or Escape closes it. Footer: Reset at the left, AI filter and the primary at the right.

## Key Flows

**Rina looks for something this weekend** `[ASSUMPTION]`

1. Rina opens FestDaily on her phone and sees the list.
2. She taps the magnifier; the filters show.
3. She taps the field, types "jazz", then taps "Akhir pekan". The keyboard closes.
4. The button reads "Lihat 3 acara". She taps it.
5. A New Year festival is in the list; she opens it and finds the jazz session among its schedules.

## Downstream

- PRD: the new time choices, the removal of "7 hari" and the schedule-name search.
- Endpoint: the schedule-name and all-schedule performer match. The order does not change.
- The filter drawer's prototype frames and parity gate are replaced by frames of this mockup.
