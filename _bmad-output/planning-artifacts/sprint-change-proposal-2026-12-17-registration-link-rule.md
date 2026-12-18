---
backlog_id: CC-261217-njt
---

# Sprint Change Proposal: the registration-link rule (Story 12.1, owner answer Q5)

Date: 2026-12-17. Trigger: the Story 12.1b production dry run. Mode: incremental (the owner approved each proposal below, 2026-12-17).
Scope classification: **Moderate** (stories added, order and slices changed; no PRD or architecture rule changes).

## 1. Issue summary

Story 12.1 picks the registration links of an event with one rule in `packages/domain` (`selectRegistrationOptions`): a link in
`events.links` qualifies when its host is on a list of 16 form and ticketing hosts (or `docs.google.com/forms`), or when its label
carries one of 21 registration words. The owner's answer Q5 (2026-12-01) asked for "a domain rule in code"; the concrete host and
label lists were a starting list written by Claude and accepted with the Story 12.1 gate answers (2026-12-02, delegated). The owner
never chose a host filter and expects the original design: the buttons come from the links of the post, and a registration by
WhatsApp opens WhatsApp.

The Story 12.1b production dry run (2026-12-17, read-only `backup_ro` role, 71 s, no error) planned only **53 inserts in 53 events**.
Nothing was written to production. The plan fingerprint `3568581def38` is void after any rule change. The apply is on hold.

Evidence (counts only, 2026-12-17):

- Active events 1,232. Events that have a stored link or a contact: **399** (371 with a link, 32 with a contact, 4 with both).
  861 events have no stored link at all; the rule cannot help them.
- Events with a registration option today: 152 = **38.1%** of the 399 (12.3% of all active events).
- Stored links 435; 207 qualify under the old rule; 228 do not. Labels exist on 95.6% of links.
- Of the 228 that do not qualify, about 150 are information (guidebook, website, info, panduan, juknis, twibbon, group chats), about 28
  are labelled with only the name of a ticketing platform, and 206 are a root URL with no path (a path rule adds about 2 links).
- 21% of the qualifying links go through a shortener and 19% through a link hub (Linktree), about 40% together: the destination
  host shown to the visitor would be `bit.ly` or `linktr.ee`.
- A registration by WhatsApp: 1 `wa.me` link in all active events. 28 events have only a contact, 25 of them look like a phone number;
  they get an option only after Stories 12.8 and 12.10.

Issue type: misunderstanding of the original requirement (a delegated starting list was read as the owner's rule).

## 2. Impact analysis

- **Epic 12:** can still be completed; order and dependencies change (section 4, proposal 4). Epic 11 and Epic 13: no impact.
- **Stories:** new 12.1c (the rule in code) and 12.3a (the caution mark). 12.1b: its fingerprint is void, its dry run is repeated after
  12.1c. 12.5a: waits for 12.3a, 12.8 and 12.10. 12.6 waits for 12.5a as before. Done stories 12.1, 12.1b, 12.3 stay done; nothing is rolled back.
- **PRD:** FR131 to FR133 do not name the rule; no change. **Architecture:** AD-55 Rule 1 does not name the rule; one sentence in its
  Status line. **UX:** `DESIGN.md` and `EXPERIENCE.md` get an entry for the caution mark, written by Story 12.3a itself.
- **Code:** `packages/domain/src/events/select-registration-options.ts` and its tests (12.1c); the descriptor type, resolver and web
  (12.3a). The Story 12.1b backfill calls the same function and needs no change.
- **Data:** the new rule is a superset of the old one, so no existing option is orphaned. The backfill stays insert-only.
- **Coverage after the change (read-only estimate, the dry run confirms it):** events with an option, of the 399: 38.1% now, 51.4% after
  the old rule is applied, about **66% after the new rule** (263 events counted with eight of the named platforms and the path cues:
  58 new links in 58 events; the owner's list adds about 1 more link today, and the `goers.co` hint up to 5 more, not yet counted).
  The rest have no link with a registration signal. 28 events have only a contact: they wait for 12.8 and 12.10.

## 3. Recommended approach

**Direct Adjustment.** Rollback is not needed (12.1b only inserts, and nothing was applied). An MVP review is not needed.
Effort: medium (two small stories, one Full). Risk: low for 12.1c (pure function, superset test); medium for 12.3a (GraphQL change,
two pull requests, web after API). Timeline: Story 12.5a is delayed until 12.8 and 12.10 are done (owner decision, 2026-12-17: the
Register button and the WhatsApp and phone actions ship together).

Alternatives weighed and not chosen: keep the host gate and widen it (misses shorteners, hubs and new platforms); make every link an
option (about 150 information links would become Register buttons, and a kind column and migration would be needed); wait for the
extraction to mark registration links (Story 11.2 is not built).

## 4. Detailed change proposals

### Proposal 1 (approved with changes): the rule, three signals and no host gate

Where: Story 12.1 AC 2 in `epics.md`; owner answer Q5 in `epic-12-readiness.md`; `selectRegistrationOptions` (built by Story 12.1c).

OLD: a link in `events.links` whose host is on a list of form and ticketing hosts, or whose label has a registration cue.

NEW: a link is picked when **any** of three signals holds. (1) Its label has a registration cue (the 21 words, unchanged). (2) The
path or query of its URL has a registration whole word (`daftar`, `pendaftaran`, `registrasi`, `register`, `registration`, `rsvp`,
`tiket`, `ticket(s)`, `checkout`, `booking`, `reservasi`, `apply`, `join`, `form`, `formulir`, `buy`, `order`). (3) Its host is on the
**platform hints** list. The list only adds a signal and is never a gate: a host that is not on it is judged by signals 1 and 2.
A link with no signal stays in `events.links` only. A `wa.me`-style link is never a `LINK` (unchanged).

Rationale: the owner never asked for a host filter, and a closed list cannot know new platforms; the label and the path are cues
the visitor can also read. Information links (guidebook, website, group chats) are still not buttons.

Platform hints (the union, duplicates removed; the code is the source of truth): the 16 hosts of today and `docs.google.com/forms`;
the platforms named by the owner from the data (`artatix.co.id`, `findtix.id`, `evogate.id`, `snaptix.id`, `book101.com`,
`qrtour.id`, `wootix.id`, `aftereo.com`, `goers.co`); and the ticketing and race-registration platforms of the owner's list (group A):
`loket.com`, `kiostix.com`, `go-tix.id`, `eventbrite.com`, `yesplis.com`, `megatix.co.id`, `goersapp.com`, `tribunbooking.com`,
`karcis.id`, `tix.id`, `eventori.id`, `agendakota.id`, `sistic.com.sg`, `ticketmaster.sg`, `peatix.com`, `ticket2u.com.my`,
`cloudjoi.com`, `allticket.com`, `thaiticketmajor.com`, `ticketmelon.com`, `eventpop.me`, `ticketbox.vn`, `smtickets.com`,
`ticketnet.com.ph`, `tiptip.co`, `cognitix.id`, `serenic.id`, `tixspot.id`, `mytix.id`, `belitiket.id`, `tiketbox.com`,
`tiketevent.id`, `rajakarcis.com`, `karcisbola.com`, `jogjatix.id`, `karciskita.id`, `eventkampus.com`, `raceid.com`, `run.id`,
`indorace.com`, `pandarasports.com`, `imroadrunner.com`, `cause.id`, `99virtualrace.com`. Host plus path: `docs.google.com/forms`,
`tokopedia.com/events`, `dicoding.com/events`. **Not** host hints (group B, judged by label and path only): general shops, portals,
clubs, venues, promoter sites, course platforms and creator platforms of the owner's list. Reason: a host-wide hint would turn any
link on them (one active event today links a shop product) into a Register button. The domains of the owner's list were not verified
one by one; a wrong domain matches nothing.

### Proposal 2 (approved): new Story 12.1c

NEW block in `epics.md` after Story 12.1b:

> ### Story 12.1c: Pick registration links by label, path and platform hints
> **As a** visitor, **I want** a link to become a registration option when its label, its path or its platform says so, **So that**
> the Register button is not missing for organizers who use shorteners, link hubs or unlisted ticketing platforms.
> **Acceptance Criteria:**
> * **Given** the links of an event, **then** `selectRegistrationOptions` (`packages/domain`, the one copy) picks a link when any of three
>   signals of proposal 1 holds; `REGISTRATION_LINK_HOSTS` becomes `REGISTRATION_PLATFORM_HINTS` with a host-and-path list beside it.
> * **And** the new rule is a **superset** of the old one: a test proves that no link the old rule picked is dropped. A `wa.me`-style link
>   is still never a `LINK`; source, `lowConfidence`, dedup and the 2000-byte limit are unchanged. A malformed percent-escape in a path never throws.
> * **And** tests cover each signal alone, no signal, a shortener or link hub with a label, an unlabelled platform link, an informational
>   label on an unknown host (not picked), a root URL of a hinted host, a general shop link (not picked), and a path cue inside a longer word (not picked).
> * **And** the Story 12.1b backfill needs no code change. After this story merges, its production dry run is repeated (a new
>   fingerprint); the apply stays the owner's local step, before Story 12.5a ships, and needs the owner's approval after the SQL and the counts are shown.
>
> **Depends on:** Stories 12.1, 12.1b. **Deploy order:** API only (no schema change). **Process tier:** Light. **Where:** cloud for the code;
> the dry run and the apply are local (slice L6).

### Proposal 3 (approved): new Story 12.3a, the caution mark

NEW block in `epics.md` after Story 12.3:

> ### Story 12.3a: Mark a registration option whose destination hides its target
> **As a** visitor, **I want** a warning mark when a registration link goes through a shortener or a link hub, **So that** I know the page
> I will reach is not shown by its address.
> **Acceptance Criteria:**
> * **Given** an option, **then** `RegistrationOptionDescriptor` gains `destinationKind` (`DIRECT`, `SHORTENER`, `LINK_HUB`), computed at read
>   time by one function `classifyDestinationHost` in `packages/domain` from two small lists (`LINK_SHORTENER_HOSTS`: `bit.ly`, `s.id`,
>   `tinyurl.com`, `twb.nz`, `is.gd`, `t.ly`, `cutt.ly`, `rebrand.ly`, `rb.gy`, `shorturl.at`, `ow.ly`; `LINK_HUB_HOSTS`: `linktr.ee`,
>   `linktree.com`, `lynk.id`, `beacons.ai`, `bio.link`, `lnk.bio`, `taplink.cc`). Nothing is stored and nothing is fetched: no network call,
>   so AD-57 and its SSRF review are not touched. An addition to a list is a one-line change with a test.
> * **And** wherever the destination host is shown (the bar's trust line, the kebab rows, the sheet of Story 12.6), a `SHORTENER` or
>   `LINK_HUB` option also shows a caution icon with an accessible name and text ("Opens another page via bit.ly" / "Membuka halaman lain
>   lewat bit.ly"; EN and ID), never colour alone. A `DIRECT` option looks as before. The mark never blocks or delays the click; `/go/` is unchanged.
> * **And** `DESIGN.md` ("Planned components") and `EXPERIENCE.md` get one entry each for the mark; every file that mentions the new field
>   joins `ALLOWED_READERS` of the read ratchet, each with its reason, in its own pull request.
>
> **Depends on:** Story 12.3. **Deploy order:** two pull requests. (A, API) the field and `classifyDestinationHost`. (B, web) the document and
> the mark, merged only after A's `deploy-infrastructure` job is green. **Process tier:** Full (GraphQL schema change). **Where:** cloud.

### Proposal 4 (approved): order of Epic 12 and the slices

`epics.md`, Epic 12 "Order":

OLD: finish 12.5; 12.1b; 12.5a; 12.4a; 12.6 (after 12.5a and 11.4); 12.8; 12.10 (after 12.4, 12.5, 12.8; 0.57 is done); 12.2 last.

NEW: finish 12.5; **12.1c; 12.3a; 12.8; 12.10**; the owner's local run of 12.1b (dry run again, then apply); **12.5a**; 12.4a; 12.6 (after
12.5a and 11.4); 12.2 last. Story 12.5a "Depends on" becomes Stories 12.3, **12.3a**, 12.4, 12.5, **12.8, 12.10**; the 12.1b apply (after 12.1c) must still be done before it ships.
Reason: the owner expects a registration by WhatsApp to give a WhatsApp action; the Register button and those actions ship together.

`epic-11-12-execution-slices.md` (table and manifest in one edit; a test makes them agree; one sprint-status row per story):

- Slice **C6a** is left as it is (it is running; changing its steps or needs changes its hash and a resumed root session would refuse); only its note changes.
- NEW **C5b Registration rule** (cloud, needs nothing): 12.1c, then 12.3a (`parts: [A, B]`).
- NEW **C6b WhatsApp and phone** (cloud, needs C6a): 12.8, then 12.10. (12.10 needs 12.5, which is the whole of C6a.)
- NEW **C6c Register button** (cloud, needs C6a, C5b, C6b, L6): 12.5a. L6 is `done` at merge, so the board cannot check the apply; the order stays the owner's.
- **C6 Registration rest** keeps 12.4a and 12.6 only; needs C6a, **C6c**, L3 (12.6 waits for 12.5a).
- `sprint-status.yaml`: two new rows, `12-1c-...` and `12-3a-...`, both `backlog`.

### Proposal 5 (approved with the order change): documents and carve-outs

- `epics.md` Story 12.1 AC 2: the text stays as history; one line is added: "Amended 2026-12-17 (owner, this proposal): the host list is no
  longer a gate; the rule has three signals, see Story 12.1c." Story 12.1b: one note that the fingerprint `3568581def38` is void and the dry run is repeated after 12.1c.
- `epic-12-readiness.md` Q5 (two places): "Amended 2026-12-17" with a pointer to this proposal.
- `festgrid-architecture-spine.md` AD-55 Status: one sentence (selection rule amended by Story 12.1c; the descriptor gains `destinationKind` by Story 12.3a).
- `epic-11-12-execution-slices.md`: the lead paragraph of the 2026-12-12 reslice that says "12.5a belongs to C6a ... still to be added" is corrected.
- Not changed: PRD, `DESIGN.md`, `EXPERIENCE.md` (Story 12.3a writes its entries), the older proposals and the reslicing plan (history).

Child rows on the board (one per chunk not done now): (1) phone backfill for active events that have only a contact (backlog, waits for
12.8); (2) let the extraction mark registration links so the guess can retire (backlog, blocked by Story 11.2); (3) 861 active events have no
stored link (backlog, investigate); (4) resolve shorteners on the server (skipped: network call, SSRF review); (5) host-wide hints for general
sites (skipped: Register button on a product link); (6) every link becomes an option with a kind column (skipped: about 150 information
links, migration, AC change).

## 5. Implementation handoff

| Who | What |
|---|---|
| Developer agent, cloud (slice C5b) | Story 12.1c (Light), then Story 12.3a (Full, two pull requests). |
| Developer agent, cloud (slice C6b) | Stories 12.8 and 12.10 (Full), after Story 12.5 is done. |
| Owner, local (slice L6) | After 12.1c merges: dry run again with `backup_ro`; the apply only with the owner's approval after the exact SQL and the counts are shown; a second dry run that plans 0. The record goes in Story 12.1b's "Production run record". |
| Developer agent, cloud (slice C6c) | Story 12.5a, after C5b, C6b and the apply. |
| Slice status session | Keeps the manifest, table and ledgers up to date after this proposal's edits. |

Success: the Register button appears for every event whose stored link has a registration signal; a shortener or Linktree destination
carries the caution mark; a WhatsApp or phone registration has an action; no existing option is lost; no phone is stored or shown outside
Story 12.8's rules; nothing is written to production without the owner's approval.

Open (for the owner, not blocking): the 24 links of one organizer-site host are root URLs labelled "info"; with the host as a hint they
become Register buttons that open the site's home page. The button text comes from the app's own map, never from the label (Story 12.5a).
