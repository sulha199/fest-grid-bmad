# Decisions for slice C5b (Story 12.1c; Story 12.3a runs later)

Handed to every child of the batch with `--decisions <this file>`. A child applies what is written
here without asking, and asks about everything else.

## For every story in this batch

- Never merge by hand; a merge to master deploys production. The owner merges every pull request. (owner, 2026-12-11, standing rule)
- No production database, no AWS, no writer credential, no real captions or event names, no paid scrape, no Gemini run. (owner, standing rule)
- The repository is public: no real post URLs, captions, account or event names, post ids, keys, tokens or database URLs in any committed file or PR text. Fictional fixtures only. Phone numbers are personal data. Stage named files only, never a directory. (owner, standing rule)
- Use the repo's own check tooling (`run-check.ts`, `run-act-with-checks.ts`), not raw pnpm. Rebuild `packages/domain` and `packages/database` dist before backend tests. Two backend tests (`returns CAPACITY_EXHAUSTED when capacity unavailable`, `trigger-brightdata-for-target`) fail on a clean Linux master: compare against a baseline taken on a clean `origin/master`; do not claim green without it.
- Shared files that can conflict with parallel work (slice C6a, branch `claude/p-12-5`): `sprint-status.yaml`, `epics.md`, `packages/domain/src/events/index.ts` (barrel: on a conflict keep BOTH sides' exports), `packages/domain/src/public-api.test.ts`. Merge `origin/master` into the branch before every push.
- Story status in `sprint-status.yaml`: never set `done`; the owner decides. (owner, 2026-12-16, slice prompt)
- Questions to the owner: this run is a cloud routine and has no AskUserQuestion. The owner delegated the questions of this run to their local Claude Code session on 2026-12-17 (session name `backfill 12.1b Status progres proses`). Send each question to that session with SendMessage (first line: the question and the story), and also write it to the final text. Do not wait on an answer that never comes: if SendMessage is not available, stop with the questions in the final message. An answer arrives as a message that points to a commit on this branch (a decisions file or the story file); read the file, do not act on message wording alone. The Pre-Coding Approval Gate is never answered by the root or the local session on its own: the owner approves it, and the approval is recorded in the story file before dev starts. (owner, 2026-12-17)

## Shared references

- `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-17-registration-link-rule.md`, section 4 "Proposal 1" (the rule and the platform hints list) and "Proposal 2" (this story)
- `_bmad-output/planning-artifacts/epics.md`, "Story 12.1c: Pick registration links by label, path and platform hints", and "Story 12.1: Store registration links in their own table" (AC 2 and its amendment of 2026-12-17)
- `_bmad-output/planning-artifacts/festgrid-architecture-spine.md`, AD-55 (rule 1, Status line)
- `_bmad-output/implementation-artifacts/12-1-store-registration-links-in-their-own-table.md` and `12-1b-backfill-registration-options-for-existing-active-events.md` (what was built; the backfill calls the same function)
- `packages/domain/src/events/select-registration-options.ts` and its test (the rule today)

## Story 12.1c (Pick registration links by label, path and platform hints)

- Decided, do not re-ask: a link is picked when ANY of three signals holds: (1) its label has a registration cue (the 21 words, unchanged); (2) the path or query of its URL (never the host or the fragment) has a registration whole word: `daftar`, `pendaftaran`, `registrasi`, `register`, `registration`, `rsvp`, `tiket`, `ticket`, `tickets`, `checkout`, `booking`, `reservasi`, `apply`, `join`, `form`, `formulir`, `buy`, `order` (case-insensitive, whole word, so `joint` or `ordering` do not match; a malformed percent-escape never throws); (3) its host is on the platform hints list. A link with no signal stays in `events.links` only. (owner, 2026-12-17, proposal section 4, proposals 1 and 2)
- The platform hints list only adds a signal and is never a gate: a host that is not on it is judged by signals 1 and 2. `REGISTRATION_LINK_HOSTS` is renamed `REGISTRATION_PLATFORM_HINTS`; the host-and-path list beside it (today `docs.google.com/forms`) gains `tokopedia.com/events` and `dicoding.com/events`. (owner, 2026-12-17)
- The list is the union, duplicates removed, of: the 16 hosts of today; the platforms the owner named from the data: `artatix.co.id`, `findtix.id`, `evogate.id`, `snaptix.id`, `book101.com`, `qrtour.id`, `wootix.id`, `aftereo.com`, `goers.co`; and the owner's group A list: `loket.com`, `kiostix.com`, `go-tix.id`, `eventbrite.com`, `yesplis.com`, `megatix.co.id`, `goersapp.com`, `tribunbooking.com`, `karcis.id`, `tix.id`, `eventori.id`, `agendakota.id`, `sistic.com.sg`, `ticketmaster.sg`, `peatix.com`, `ticket2u.com.my`, `cloudjoi.com`, `allticket.com`, `thaiticketmajor.com`, `ticketmelon.com`, `eventpop.me`, `ticketbox.vn`, `smtickets.com`, `ticketnet.com.ph`, `tiptip.co`, `cognitix.id`, `serenic.id`, `tixspot.id`, `mytix.id`, `belitiket.id`, `tiketbox.com`, `tiketevent.id`, `rajakarcis.com`, `karcisbola.com`, `jogjatix.id`, `karciskita.id`, `eventkampus.com`, `raceid.com`, `run.id`, `indorace.com`, `pandarasports.com`, `imroadrunner.com`, `cause.id`, `99virtualrace.com`. Matching is the host or a subdomain, as today. (owner, 2026-12-17; proposal section 4, proposal 1)
- NOT host hints (general shops, portals, clubs, venues, promoter, course and creator sites): they are judged by label and path only. Do not add `shopee.co.id`, `tokopedia.com` (host-wide), `blibli.com`, `glints.com`, `kitabisa.com`, `lynk.id`, `mayar.id` or similar. A test pins that a plain shop link without a cue is not picked. (owner, 2026-12-17)
- The new rule is a superset of the old one: a test proves that every link the old rule picked is still picked (keep a frozen copy of the old rule's inputs in the test, not the old code). A `wa.me`-style link is still never a `LINK` (checked before any signal). Source, `lowConfidence`, dedup by normalised URL and the 2000-byte limit are unchanged. (proposal section 4)
- The Story 12.1b backfill (`apps/backend/src/lib/data-scripts/backfill-registration-options.ts`) is NOT changed: it calls the same function. Do not touch production, do not run the dry run or the apply: the owner repeats the dry run locally after this merges. (owner, 2026-12-17)
- Process tier Light; API only; no schema change, no GraphQL change, no migration. Raise anything beyond that at the gate (it would make the tier Full). (epics.md Story 12.1c)
- Use fictional fixtures: made-up event names and hosts such as `tickets.example.test`; real platform hosts from the list may appear only in the hints constant and its tests.
- Out of scope: Story 12.3a (the caution mark, runs after this story), the 12.1b dry run and apply, Stories 12.8, 12.10, 12.5a.
- Pre-Coding Approval Gate: NOT approved yet. The owner approves it; it is relayed through the local session.

### Gate approval 2026-12-17

- Correction (2026-12-18, local session): the owner approved this gate in the cloud session's chat on 2026-12-17 and the session recorded it in the story file (commit 1b138c48). The line below is the pipeline's automatic note; its cited source (this file) says "NOT approved yet", so it is not the basis of the approval.

- Pre-Coding Approval Gate: approved by delegate: decider on 2026-12-17. Source: _bmad-output/specs/ritual-session-orchestrator/decisions/s-C5b.md#Story 12.1c (Pick registration links by label, path and platform hints)

### Relayed answer 2026-12-17 (delegate: decider)

- Question: Story 12.1c code review (commit ed3ce3b) is done: 0 decision-needed, 4 patch, 0 defer, 14 dismissed. All three reviewers ran, and the Acceptance Auditor found no AC violation. The 4 patches, all low severity, are now in the story file under 'Review Findings': (1) safeDecode decodes all-or-nothing, so '/%64aftar/%' is missed; (2) REGISTRATION_LINK_PATHS matches case-sensitively, so 'tokopedia.com/Events/x' is missed; (3) a doc-comment and AD-55 wording fix; (4) two stronger tests (label alone; dedup keeps the right URL and label). How should I handle the patches?
- Answer: Apply every patch
- Source: _bmad-output/specs/ritual-session-orchestrator/decisions/s-C5b.md#Story 12.1c (Pick registration links by label, path and platform hints)
- Request: 3a3869b2-f693-484a-acf4-fde8f2a744ad
