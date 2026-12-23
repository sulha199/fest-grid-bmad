---
baseline_commit: f74b03561c501ddc188a022c699a781471e87c79
---

# Story 12.4a: Add a moderator page for the destination blocklist and kill switch

## Story Details

- Epic: 12
- Story ID: 12.4a
- Status: review
- Process tier: Full (auth). Cloud slice C6e, web only.
- Depends on: Story 12.4 (done; the table, the three operations and `/go/` are served). Does not block Story 12.5.

<!-- Created 2026-12-23 by bmad-create-story in the orchestrated batch s-C6e (one story). Decisions come from the batch file `mailbox/context/12.4a_bmad-create-story.md` (tracked source `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C6e.md`) and are applied, not reopened. One question was put to the owner through the root session (how a moderator points at ONE link); the answer is in "Owner decisions at creation". A relayed answer is never a gate approval: the Pre-Coding Approval Gate below stays pending until the owner approves it. Nothing in this story merges, touches production, AWS, a secret, a paid scrape or Gemini. -->

## Story

As a moderator,
I want to block a host or switch off one link from a page, including on my phone,
so that a bad destination is stopped at once without a developer.

## Acceptance Criteria

The ACs are the text of `epics.md` "Story 12.4a" (including its Note), the owner decisions below and the readiness report's G1-5 (the page is web only; the table and operations are Story 12.4's). The dev agent changes neither `epics.md` nor the wording of an AC on its own.

1. **The page (epics AC 1).** **Given** a signed-in moderator who opens Moderator Tools, **then** a tab "Link blocks" (query `?tab=link-blocks`) lists the active entries of `Query.outboundLinkBlocks` (newest first, as served), each showing: its kind (host or single link), the blocked host or the pasted link's id with its type ("organizer link of an event" for `el_`, "registration option" for `ro_`), its **reason**, **who added it** and when. "Who added it" is the creator's user id, labelled as an id (the API serves no name; see "Known limits"); the entry whose creator is the signed-in moderator shows "You". No Previous/Next controls: the list is not paged (at most 500, as served); at 500 a notice says the list shows the newest 500.
2. **Add a host (epics AC 1).** **And** a moderator adds a host entry from a form: a host or a full address, a reason of 1 to 200 characters. The host is checked on the page with `normalizeBlockedHost` (`@festgrid/domain/events`) before the request, so `*`, `*.blocked.example`, spaces and `/` show an inline error and send nothing; the API's `BAD_REQUEST` is shown as the same kind of inline error. The new entry appears in the list after the save. The page says that a host entry also blocks every subdomain.
3. **Add one link: paste its `/go/` address (owner decision L1).** **And** a moderator switches off one link by pasting into one box its address (`https://<site>/go/<id>`, `/go/<id>`, with or without `?lang=` or a trailing slash) or the bare id (`el_<uuid>_<22 characters>` or `ro_<uuid>`). The id is read by one pure function in `packages/domain` built on `parseOutboundLinkId` (Task 1), never by a second parser in the page, and sent as `targetId`. Anything else (an ordinary web address that is not a `/go/` address, a `/go/` address with a malformed id, an empty box) shows an inline error that names the problem and sends nothing. An id the API does not know (`NOT_FOUND`) or cannot check (`BAD_REQUEST`, for example the event-link secret unavailable) shows its own inline message. The page never calls `resolveOutboundLink` and never shows or fetches the destination (see "Known limits").
4. **Remove (epics AC 1).** **And** each entry has a Remove control with its own accessible name that includes the entry; it opens `ConfirmActionDialog` (destructive confirm, a title, a description that says the destination works again at once for every visitor) and, on confirm, calls `deleteOutboundLinkBlock(id, action: DELETE)`. A removed entry leaves the list and focus moves to a stated target (the list heading) rather than to `<body>`. There is no Restore control: adding the same host or link again restores the entry (Story 12.4's behaviour), and the page says so in the confirm dialog's description. `INVALID_STATE_TRANSITION` (someone else removed it first) refreshes the list and says so.
5. **A non-moderator cannot reach the page or the mutations (epics AC 1).** **And** a signed-out visitor or a signed-in non-moderator who opens `/moderator/tools?tab=link-blocks` is sent away by the same guard as the sibling tabs (`useRequireModerator`: to `/login` or `/`), the tab's content renders only a loader meanwhile, and **none of the three operations is requested for them** (every query is `enabled` only when the status is `authorized`). The mutations are refused by the API for them (`UNAUTHENTICATED` and `FORBIDDEN`, pinned by `apps/backend/src/schema/outbound-links.blocks.test.ts`, which stays green and unchanged); a web test shows the page's reaction to a `FORBIDDEN` answer (an inline error, nothing removed from the list, no crash).
6. **Effect at once (epics AC 2).** **And** a new entry takes effect at once on `/go/` for every event, past ones included: the page adds no cache of its own (the list query has `staleTime: 0`), refetches the list after every add and remove, and states in its description that a change applies at the next click of a link and that `/go/` is never cached. An entry for one event link is keyed by the event id plus the URL hash, so it does **not** follow an event merge, while a host entry does: the page says this in the hint of the single-link form (a short sentence, not an essay).
7. **Phone width and layout.** **And** the page works from 320 px to 1440 px with no page-level horizontal overflow: the long id of a single-link entry wraps (`min-w-0` / `break-all`) and carries its full value as an accessible name or `title`; the tab bar of the shell keeps scrolling inside its own box with the sixth tab added; the form fields stack below `sm`. The responsive-overflow e2e (which walks every tab of Moderator Tools) stays green.
8. **UI rules and accessibility (epics AC 3).** **And** the UI follows the project's UI rules (Dev Notes, "UI rules the dev must apply") and has cases in the axe, keyboard and screen-reader suites, plus a browser axe scenario; `apps/web/e2e/a11y-baseline.json` stays empty. The named traps from Gate 2 are each a test or an explicit assertion: a visible legend for the kind choice, real `<label>`s, an inline error linked with `aria-describedby` and `aria-invalid`, unique Remove names, focus after a removal, a live-region announcement after an add, the empty state and the 500-cap notice.
9. **i18n (AD-6).** **And** every visible word, accessible name, error and toast has an EN and an ID string in the same change (`apps/web/locales/en.json`, `id.json`; keys under "i18n keys" below), only logical spacing classes (`ms-*`, `me-*`), and the locale parity test stays green.
10. **Web only, no API change (owner decision, slice prompt 2026-12-23).** **And** no `.graphql` file under `apps/backend`, no resolver, no database migration, no Lambda and no `PUBLIC_ROOT_FIELDS` entry changes; the new web documents use only operations and fields the API already serves (`outboundLinkBlocks`, `addOutboundLinkBlock`, `deleteOutboundLinkBlock` and the fields of `OutboundLinkBlock`); `pnpm --filter web run check:graphql-skew` passes with no new exception (never add one to make it pass: stop and ask the owner). The only changes outside `apps/web` are the pure id reader in `packages/domain` (AC 3) and, by the owner's decision of review round 2 (2026-12-23, "Export Badge"), one line in `packages/ui/src/index.ts` that exports the existing shared `Badge` (no change to its look). If anything beyond that is needed, stop and ask the owner.
11. **Privacy.** **And** no real host, post URL, account name, event name or phone number appears in any committed file, test fixture, PR text or analytics payload: fixtures use `blocked.example` and `example.test` hosts and ids built from fictional uuids; analytics carry the kind only (see "Analytics").

**Behaviour the ACs imply and the dev agent owns** (the system must work end to end, not only satisfy the lines above):
- The page must leave the form usable after a failed add (values kept, error shown inline, focus on the first invalid field) and cleared after a successful add (focus back to the first field, announcement in a live region).
- A second add of an entry that is already active returns it unchanged (Story 12.4). The page recognises this from the list it holds (same kind and same normalized host or id among the active entries) and says "Already blocked, nothing changed" instead of "Block added". It cannot tell a restore of a removed entry from a new entry (removed rows are not loaded); both read "Block added".
- A saved change is never reported as a failure: when the list refresh after an add or a remove fails (a rejection, or `isError` in the answer of `refetch()`), the status line says "Block added/removed, but the list could not be refreshed" (keys `announceAddedStale`, `announceRemovedStale`), the load-error alert with Retry is the query's own, and the add form is cleared as for a saved block.
- Changing the kind (host or one link) clears the typed value and its error, so text typed for one kind is never sent as the other (a pasted `/go/` address would otherwise reduce to the site's own host).
- The blocked host or id that the confirm dialog repeats is masked in session replay (`ph-no-capture` on the dialog, which renders in a portal outside the masked list).
- Both mutations disable their own control while pending and use the blocking loader (project loader rule), so a double press cannot send two requests.

## Owner decisions at creation (2026-12-23)

Source: the batch file (`decisions/s-C6e.md`), and one popup answer relayed by the root session. **None of it approves the Pre-Coding Approval Gate or a merge.**

| Question | Answer |
|---|---|
| L1 How does a moderator point at ONE link (a LINK entry)? | **Paste the `/go/{id}` address (or the bare id) into one box.** Checked in the code before asking: the add operation already accepts a LINK entry by `targetId` (`ro_<uuid>` or `el_<event uuid>_<22-char hash>`), which is exactly the id in the address a visitor's link points to (`<a href="/go/{id}">`); the page extracts it with `parseOutboundLinkId` and the API checks that it exists. No API change. Rejected: host entries only (would drop the "switch off one link" of the story's own title), and a "Block this link" control on the event page (more scope, files outside this page). (owner, 2026-12-23, relayed by the root session) |
| Placement | **A new tab "Link blocks" in the existing Moderator Tools shell**, no new navigation entry, no new route. Reason: `EXPERIENCE.md` "Account Settings & Moderator Tools Shells" (free-navigation `TabbedShell`, a local tabs array), the sibling tabs' route guard is reused as is, and the responsive-overflow e2e already walks every tab. The story's "page" is this tab. Decided here as a pattern reuse with no real trade-off; say so if the owner prefers a route of its own. |
| Restore | **No Restore control**: re-adding restores (Story 12.4). Keeps the page to the two actions the AC names. |
| Kind chip (review round 2, 2026-12-23) | **Export `Badge`** from `@festgrid/ui` (a one-line `packages/ui/src/index.ts` export, no change to its look) and use it for the kind chip. A scope change outside AC 10 as first written; the owner decided it knowing it needs an extra dev round. (owner, popup of the root session, "Export Badge") |

Technical choices applied as plan, not as owner decisions: the id reader goes in `packages/domain` (pure string rule, 100% tested, reusable by a later page that takes a pasted address); the page shows the creator as a user id because no name is served.

## Tasks / Subtasks

- [x] **Task 1 (AC: 3, 10): the pure id reader in `packages/domain`.**
  - [x] 1.1 In `packages/domain/src/events/outbound-link-id.ts` add `readOutboundLinkIdFromInput(input: string): { ok: true; id: string; parsed: ParsedOutboundLinkId } | { ok: false; reason: 'empty' | 'not_a_go_address' | 'bad_id' }`. Rules: trim; empty gives `empty`; a bare string that `parseOutboundLinkId` accepts is the id; a bare text that starts with `el_` or `ro_` (any case) and is not a valid id is `bad_id` (review round 2); otherwise accept an absolute `http(s)` address or a path starting with `/go/`, whose **raw path as written** (no URL parser, so nothing is normalized) is exactly `/go/<one segment>` (one optional trailing slash; query and fragment ignored; the authority is not checked); the segment must pass `parseOutboundLinkId` (strict, lower-case) else `bad_id`; anything else (another path, another scheme, text, whitespace inside the text, a backslash, a dot segment such as `/go/x/../<id>`) is `not_a_go_address`. It never throws and does not check the host of a pasted address (the API checks that the id exists).
  - [x] 1.2 Unit tests (100% lines, statements, functions, branches under c8; the barrel is already covered by `public-api.test.ts`): bare `el_` and `ro_` ids; full address with `?lang=en`, with `#frag`, with a trailing slash, over `http`; relative `/go/...`; upper-case uuid (`bad_id`); `https://blocked.example/events/x` (`not_a_go_address`); `javascript:` and `mailto:` (`not_a_go_address`); `/go/` alone and `/go/a/b`; a very long string; whitespace around; an id inside a longer query (`https://blocked.example/?u=/go/el_...` is `not_a_go_address`); review round 2: a backslash, `.` and `..` segments, a percent-encoded id, an upper-case or truncated bare id (`bad_id`).
  - [x] 1.3 Rebuild `packages/domain` dist before the web tests (the web imports the built package).
- [x] **Task 2 (AC: 1, 2, 3, 4, 10): web documents and hooks.**
  - [x] 2.1 `apps/web/src/app/[locale]/moderator/tools/link-blocks.graphql`: `query OutboundLinkBlocks($includeDeleted: Boolean)` (`id kind host targetId reason createdByUserId createdAt deletedAt`), `mutation AddOutboundLinkBlock($input: AddOutboundLinkBlockInput!)` and `mutation DeleteOutboundLinkBlock($id: ID!, $action: SoftDeleteAction!)`, selecting the same fields. Run the web codegen (repo tooling, then `apps/web/fix-codegen.js` as the pipeline does) and check the generated diff is additions only; stage the generated files by name.
  - [x] 2.2 `link-blocks-hooks.ts`: wrappers in the pattern of `moderator-accounts-hooks.ts` (`graphqlClient`, `staleTime: 0`, `enabled` argument for the query; mutations that return the typed payload). The list query never passes `includeDeleted: true`.
- [x] **Task 3 (AC: 1 to 9): the tab.**
  - [x] 3.1 `link-blocks-content.tsx` (client): `useRequireModerator`, the list, the form, the confirm dialog, loaders, toasts and the live region. Split into small files beside it if it passes about 250 lines (`link-block-add-form.tsx`, `link-block-entry.tsx`, `link-blocks-skeleton.tsx`): they are one-off page parts, **not** `packages/ui` components (Gate 2: no reusable component here).
  - [x] 3.2 Form: `RadioGroup` + `RadioGroupItem` from `@/components/ui/radio-group` (the styled app wrapper of the Radix primitive; `packages/ui/src/core/ui/radio-group.tsx` is the unstyled one and is not used here) with a visible legend, one text input whose label and hint change with the chosen kind, a reason input with a character count, the shared `Button`. The input is `border-field-border`; both radio options have a 44 px hit area.
  - [x] 3.3 List: one entry per row in the pattern of a sibling tab (shared `Badge` for the kind, `variant="outline"`, exported from `@festgrid/ui` by the review round 2 decision above), the id wrapping, `Added by (user id)`, a date through `Intl.DateTimeFormat` with the active locale (the project's date rule), "You" for the signed-in moderator's own id (`useMeQuery` already selects `id`).
  - [x] 3.4 Remove: `ConfirmActionDialog` (`confirmVariant="destructive"`), one dialog for the page driven by the selected entry; Remove buttons are named with the entry (for example "Remove block blocked.example"); after success (or when the entry was already removed, so it leaves the list) move focus to the list heading (`tabIndex={-1}`); after any other failure focus stays where the dialog returns it, on the entry's Remove button.
  - [x] 3.5 States: a skeleton for the first load (`role="status"`, `aria-busy="true"`, a localized `aria-label`, sized like the entry rows), the empty state, the load-error state with a Retry, the 500-cap notice, the blocking loader during a mutation.
  - [x] 3.6 Register the tab: `moderator-tools-content.tsx` (`tabEnum` gains `'link-blocks'`, the tabs array gains the entry with `t('linkBlocksTabLabel')`), and update `ModeratorToolsPage.pageDescription` if it no longer fits.
  - [x] 3.7 Analytics (AD-5, below) and `ph-no-capture` on the form and the list.
- [x] **Task 4 (AC: 9): locale keys** in `en.json` and `id.json` (list below), then run the locale parity test; a merge conflict in either file keeps both sides' keys in file order.
- [x] **Task 5 (AC: 2 to 6): web tests (Vitest with the tab's hooks mocked, as the sibling tabs; not `msw`, see Completion Notes, deviation 1).**
  - [x] 5.1 `link-blocks-content.test.tsx`: guard (signed-out, non-moderator: no operation requested, only the loader, redirect called); a moderator sees the entries with reason, creator and "You"; add a host (success, `BAD_REQUEST` inline, the `*` pattern refused before any request, already-active message); add a link by pasted address and by bare id (request body carries only the id as `targetId`, never the pasted text); ordinary address refused with no request; `NOT_FOUND` inline; remove through the dialog (confirm sends `DELETE`, Cancel and Escape send nothing, focus returns/moves as specified, `INVALID_STATE_TRANSITION` refreshes); `FORBIDDEN` on a mutation shows the error and keeps the entry; the 500-cap notice; the empty state.
  - [x] 5.2 A privacy check in the test fixtures: only `blocked.example` / `example.test` hosts and fictional uuids.
- [x] **Task 6 (AC: 8): accessibility suites.** Add cases for the tab's states in three files of their own, `apps/web/src/a11y/link-blocks-wcag-automated.test.tsx`, `link-blocks-wcag-keyboard.test.tsx` and `link-blocks-wcag-screen-reader.test.tsx` (like `go-pages-wcag-*`; the shared support is `link-blocks-support.tsx` and `link-blocks-mock-state.ts`, which render the tab with fixed data), not inside the three existing suites: the form idle and with an inline error, the list with a host and a link entry, the empty state, the skeleton, the confirm dialog open; keyboard: Tab order, arrow keys in the kind group, Enter to submit, dialog focus trap, Escape and focus return; screen reader: legend, labels, error text, entry Remove names, dialog name, live-region text. Add any new colour pair to `apps/web/src/a11y/token-contrast.test.ts`. Consider adding the new files to `apps/web/eslint-a11y-scope.mjs` (pinned by `eslint-a11y-scope.test.ts`): do it if the test allows it, otherwise record why not in the Dev Agent Record.
- [ ] **Task 7 (AC: 5, 7, 8): browser tests (CI is the proof, DRAFT PR early).**
  - [x] 7.1 `apps/web/e2e/moderator-link-blocks.spec.ts` on the fake-auth stack (`E2E_FAKE_AUTH=1`, moderator and plain-user storage states): a moderator adds a host and removes it; a moderator adds a single link from a pasted address; a plain user who opens the tab ends up away from it with no form on screen; a signed-out visitor goes to login. Read `apps/web/test-support/fake-auth` and `global-setup.ts` first to learn whether the stack serves the real API; if it does not, follow the way the sibling moderator specs (`actor-runs.spec.ts`) supply data.
  - [x] 7.2 Add the tab (idle, with entries, dialog open) to the browser axe scenarios of `apps/web/e2e/a11y.spec.ts` for the moderator state, light and dark, phone and desktop; check that `responsive-overflow.spec.ts`'s every-tab test covers the new tab at 320 px with a long id entry (add the entry through a fixture if needed) and add a scenario to `responsive-popups.spec.ts` for the confirm dialog on a short phone.
  - [ ] 7.3 If the specs cannot run in the sandbox, open an early DRAFT pull request so CI runs them (as for PR #313) and treat the CI result as the proof. A violation from the first real axe, e2e or parity run is a finding in new code, never a loosened rule, allowance, tolerance, retry, skip or raised baseline; a flaky failure is investigated and a job gets one re-run at most (see the comment on PR #400).
- [ ] **Task 8 (AC: 7, 8): visual check.** After each finished visible element (the form, an entry, the dialog) show the owner screenshots at 390, 768 and 1280 px, light and dark, with fictional data. Manual visual checks (320 to 1280 px) stay "NOT done" in the Dev Agent Record unless someone really ran them.
- [x] **Task 9 (AC: 10): checks and records.** Run the repo's own check tooling (`run-check.ts`, `run-act-with-checks.ts` under `_bmad-output/specs/ritual-session-orchestrator/mailbox-runner/src/`), not raw `pnpm`: type check and lint of `apps/web` and `packages/domain`, the domain tests with coverage, the web tests, `check:graphql-skew`, the locale parity test. Rebuild `packages/domain` and `packages/database` dist before backend tests (this story changes no backend file, but run `outbound-links.blocks.test.ts` once to confirm it is untouched); two backend tests (`returns CAPACITY_EXHAUSTED when capacity unavailable`, `trigger-brightdata-for-target`) fail on a clean Linux run: compare with `mailbox-runner/test-baseline.json`. Merge `origin/master` (merge, never rebase) before every push.

## Dev Notes

### Architecture & UX Gate Findings

- **Gate 1 (architecture, infrastructure) and Gate 3 (foundational dependencies): no gap, taken from the epic readiness sweep.** `_bmad-output/planning-artifacts/epic-readiness/epic-12-readiness.md` (`swept: true`, 2026-12-01) covers this story (`stories_covered` lists 12.4a; G1-5 puts the store and the mutations in 12.4 and the page here, owner answer Q3; G1-1 gives the deploy order: web only, the API already serves the operations). Lightweight guard (no subagent): nothing in this scope is new to the sweep (no new service, entity, queue, secret or infrastructure; the page is a client of three operations Story 12.4 built and tested), so the sweep is not re-run.
- **Gate 2 (UI complexity and reusability, Freya lens): NO GAP.** One-off moderator page assembled from existing parts (a `TabbedShell` tab, `RadioGroup`, `Button`, `Badge`, `ConfirmActionDialog`, the skeleton, blocking loader and toast of the sibling tabs). Nothing new is built in `packages/ui`: no `EntryCard`, no shared radio-card component (one use; two uses elsewhere would change that call); the only touch is the export of the existing `Badge` (owner decision, review round 2). The pasted-address parsing is logic and goes in `packages/domain` (Task 1), not in a component. No new prerequisite story, nothing added to `sprint-status.yaml` or `epics.md`.
- **Traps named by Gate 2, all in the ACs and tasks above:** radio group legend and 44 px targets; real labels, label and hint changing with the kind, `border-field-border`; inline refusal message with `aria-describedby` and `aria-invalid`, not a toast alone; the long id wraps and keeps its full value; "Added by (user id)" never reads as a name; unique Remove names and focus after a removal; announce an add in a live region; empty state and the 500 cap need copy; `text-destructive` always with `dark:text-red-400`; suites cover the tab, the error state and the open dialog.

### Current code state, what changes, and what must be preserved

Files read before writing this story (all exist on `master`):

| File | Today | This story changes | Must be preserved |
|---|---|---|---|
| `apps/web/src/app/[locale]/moderator/tools/moderator-tools-content.tsx` | Client component: `tabEnum = parseAsStringEnum(['actor-runs','unprocessed-payloads','accounts','duplicate-events','reextract']).withDefault('actor-runs')`, a `TabbedShell` with five `{ key, label, Component }` entries, `?tab=` through `nuqs`, heading and description from `ModeratorToolsPage` | adds `'link-blocks'` to the enum and one tab entry | the default tab, the other five tabs, the `onTabChange` wiring, the page heading |
| `apps/web/src/app/[locale]/moderator/tools/page.tsx` | Server component, `force-dynamic`, `generateMetadata` from the `Metadata` namespace, `Suspense` with `RouteLoader` | nothing | the metadata and the fallback |
| `apps/web/src/app/[locale]/moderator/tools/moderator-accounts-content.tsx` and `moderator-accounts-hooks.ts` | The pattern to copy: `useRequireModerator` first, queries `enabled: authStatus === 'authorized'`, `RouteLoader` returned for `loading`, `unauthenticated` and `unauthorized`, `toast` from `sonner`, `usePostHog().capture`, `BlockingLoader` | nothing (read only) | everything |
| `apps/web/src/features/auth/use-require-moderator.ts` | Returns `loading`, `unauthenticated`, `unauthorized` or `authorized` from `useAuthSession` and `useMeQuery`; pushes `/login` or `/` for the first two non-authorized states | nothing | the guard is reused as is, no new auth logic |
| `packages/ui/src/core/confirm-action-dialog.tsx` (+ `.types.ts`) | Radix dialog with `open`, `title`, `description`, `confirmLabel`, `cancelLabel`, `confirmVariant`, `onConfirm`, `onCancel`; the consumer owns `open`; focus returns to the element focused before it opened | nothing | the contract; set `open` false after a successful confirm |
| `packages/ui/src/core/ui/radio-group.tsx` and `apps/web/src/components/ui/radio-group.tsx` | The first is the unstyled structural wrapper of `@radix-ui/react-radio-group`; the second is the styled app wrapper that the form imports (`@/components/ui/radio-group`) | nothing | the styled app wrapper is the one used here |
| `packages/ui/src/core/ui/badge.tsx` and `packages/ui/src/index.ts` | The shared `Badge` (variants `default`, `secondary`, `destructive`, `outline`), not exported from the package before review round 2 | one line in `index.ts`: `export * from './core/ui/badge'` | the look of `Badge` is unchanged |
| `packages/ui/src/core/tabbed-shell/TabbedShell.tsx` | Tab bar in `max-w-full overflow-x-auto` box; renders the active tab's `Component` only | nothing | the sixth tab must scroll inside that box |
| `packages/domain/src/events/outbound-link-id.ts` | `toEventLinkPublicId`, `parseEventLinkPublicId` (`^el_<uuid>_<22 base64url>$`), `parseOutboundLinkId` (`option` or `event_link`, strict, lower case); exported through `events/index.ts` | adds `readOutboundLinkIdFromInput` | the three existing functions and their tests |
| `apps/backend/src/lib/outbound-links/outbound-link-blocks.ts` and `schema/outbound-links.graphql` | **Read only.** `listOutboundLinkBlocks` (`created_at` desc, `id` asc, limit 500, active only unless `includeDeleted`), `addOutboundLinkBlock` (reason trimmed 1 to 200 else `BAD_REQUEST`; HOST needs `host` through `normalizeBlockedHost` else `BAD_REQUEST`; LINK needs `targetId` that parses and exists, `NOT_FOUND` for an unknown one, `BAD_REQUEST` for a malformed one or when the event-link secret is missing; an active entry is returned unchanged; a removed one is restored with the new reason **and creator**), `setOutboundLinkBlockDeleted` (`NOT_FOUND`, `INVALID_STATE_TRANSITION`) | nothing | everything: any change here is out of scope |
| `apps/web/src/generated/graphql.ts` | Already contains the `OutboundLinkBlock` types and the three operations' field types; `MeQuery` selects `id` | regenerated: the three new documents add hooks | additions only; never edit by hand |

### The operations the page uses (served by Story 12.4; `requireModerator` on all three)

- `Query.outboundLinkBlocks(includeDeleted: Boolean = false): [OutboundLinkBlock!]!` newest first, at most 500.
- `Mutation.addOutboundLinkBlock(input: { kind: HOST | LINK, host, targetId, reason }): OutboundLinkBlock!`. The creator is the caller (no user argument).
- `Mutation.deleteOutboundLinkBlock(id: ID!, action: SoftDeleteAction!): OutboundLinkBlock!` (`DELETE` or `RESTORE`; the page sends only `DELETE`).
- `OutboundLinkBlock { id, kind, host, targetId, reason, createdByUserId, createdAt: String!, deletedAt: String }`: a moderator-only type, so the user id is allowed here; nothing public reaches it.
- Error codes the page maps: `BAD_REQUEST` (invalid host, reason length, bad or unavailable target), `NOT_FOUND` (unknown link or block), `INVALID_STATE_TRANSITION` (already removed), `FORBIDDEN` and `UNAUTHENTICATED` (the guard of the API; `UNAUTHENTICATED` also triggers the shared forced logout of `graphql-client.ts`, which the page must not fight).

### How a moderator gets the address of one link (what the single-link form tells them)

A visitor's link is a plain anchor `<a href="/go/{id}" target="_blank" rel="noopener noreferrer">` on the event page (Story 12.4 part B), so on a phone a long-press and "Copy link address" gives `https://<site>/go/el_<event uuid>_<hash>`; the same works for a registration option link (`/go/ro_<uuid>`). The form's hint says this in one sentence. It must **not** link to an event and must not show any real address: the placeholder is `https://example.test/go/el_...`.

### Known limits (record them in the page copy or the Dev Agent Record; none is a bug of this story)

- **The creator is an id, not a name.** No operation serves a moderator's name to the web (`createdByUserId` is the only field). The page labels it "Added by (user id)" and shows "You" for the caller. A name lookup needs an API change: out of scope here; ask the owner if wanted.
- **A restore overwrites the original creator and reason** (Story 12.4: a re-add of a removed entry sets the new reason and creator). The page therefore shows who added or last restored the entry. The related backlog finding `FIND-261202-nwv` ("restore audit") is a backend item and is not touched here.
- **A single-link entry shows its id and type, not its destination.** The only readers of a destination are `resolveOutboundLink` (public, per-IP budget for number hosts) and `eventLinksForCorrection` (needs the event); the page calls neither. A moderator should write what the link is in the reason.
- **The shell's heading and tab names render before the guard redirects a non-moderator** (an existing behaviour of every Moderator Tools tab). No data is requested or shown for them; changing the shell is out of scope.

### UI rules the dev must apply (`frontend-ui.md`, `EXPERIENCE.md`, owner slice prompt)

- Token colours only: no `slate-400` text, no opacity-faded muted text (`text-muted-foreground` at full opacity), no white on `emerald-600`; `text-destructive` always with `dark:text-red-400`; errors in the form follow the tokens, never a hard-coded red. A new colour pair goes into `token-contrast.test.ts`. Neobrutalist tokens (`border-2 border-ink`, `shadow`, the shared `Button` for the call to action, `Badge` for the kind).
- Targets and text: every control at least 44 px (`min-h-11 min-w-11`) with a visible `focus-visible` ring; text at least 12 px (`text-xs`) for small text, 11 px only for mono badges; no raw `z-*` (the dialog takes its tier from `OVERLAY_MODAL_Z` inside the shared primitive).
- Icon-only controls use `IconButton` (a Remove control may be icon-only or text: text with the name is preferred on a phone), toggles `ToggleIconButton`; native elements first; a toggle exposes its state one way only. The kind choice is a radio group (`aria-checked`), not two `aria-pressed` buttons.
- Reuse: the sibling moderator tab patterns, `ConfirmActionDialog`, `moderatorItems`/`moderatorTools` entries of the profile menu are **unchanged** (no new navigation entry), shared Radix primitives, `BlockingLoader`. A success is told once, in the page's status line (no success toast; review round 1). No new layout language, no new overlay tier, no claim of "WCAG compliant" anywhere (copy, comments or docs).
- Loaders (project invariant): **Non-Blocking** for the first list load (a skeleton that matches the entry rows, `role="status"`, `aria-busy="true"`, a localized `aria-label`; keep it in sync with the real row); **Blocking** (the full-screen semi-transparent overlay with a spinner, `BlockingLoader`) for the add and remove mutations. Not infinite scroll (the list is unpaged).
- Overlays and overflow: the dialog is the shared Radix primitive (focus trap, Escape, focus return); it must fit a 320 x 568 px phone and scroll inside itself (`responsive-popups.spec.ts`); `DialogContent` keeps its `grid-cols-[minmax(0,1fr)]`, so one long id never stretches it.
- Dates through `Intl.DateTimeFormat` with the active locale (never a raw ISO string); counts through `Intl.NumberFormat`/ICU plural (the cap and the count line).

### State management, loaders, analytics, i18n, cloud (checked against the persistent rules)

- **State:** list data is **Server State** (React Query, `graphql-request`, generated hooks); the add form's fields and the selected entry for the dialog are ephemeral local component state (`useState`); the active tab is **URL State** (`nuqs`, already in `moderator-tools-content.tsx`); **no zustand** store.
- **Reusable function (persistent fact):** the id reader goes in `packages/domain` (`events/`, beside `outbound-link-id.ts`; pure, no DB, no Node-only import, no React). **Reusable UI:** none new (Gate 2); `packages/ui` only exports the existing `Badge` (owner decision, review round 2).
- **Cloud or external service:** none. No change to `SETUP_WALKTHROUGH.md`, to `docs/infrastructure/architecture-diagram.md` or to `high-level-overview.md` (no service, queue, Lambda, scraper, database, hosting provider or major library is added).
- **Database changes (AD-3):** none, so no migration file (the Drizzle-kit rule applies to a story that changes the schema; this one does not).
- **Event query DSL (AD-1/AD-2):** no event collection is read; the list is the blocklist table through its own moderator operation.
- **Three-queue architecture and adapter pattern (Gate 1 fact):** untouched; no queue message, no AI call.
- **Dependencies:** no new package. Package rules kept: React Query, `nuqs` and `zustand` stay in `apps/web`; `zod` only in `apps/web` (not needed here); no `ajv`; `packages/domain` gets pure TypeScript only.

#### Analytics (AD-5), exact events and payloads

| Event | When | Payload | Never in the payload |
|---|---|---|---|
| `moderator_link_block_added` | after a successful add | `{ kind: 'HOST' \| 'LINK', alreadyActive: boolean }` | the host, the pasted address, the id, the reason, any user id |
| `moderator_link_block_removed` | after a successful remove | `{ kind: 'HOST' \| 'LINK' }` | the same |

The form and the list carry the class `ph-no-capture` (the reason is free text and the ids identify links).

#### i18n keys (AD-6): `apps/web/locales/en.json` and `id.json`, flat namespaces as the project does

Add `ModeratorToolsPage.linkBlocksTabLabel` ("Link Blocks" / "Blokir Tautan") and a namespace `ModeratorLinkBlocksPage` with these keys (EN / ID; the dev may improve the wording, never drop a key, and keeps ICU placeholders identical in both files):

| Key | EN | ID |
|---|---|---|
| `tabDescription` | Stop a bad destination at once. A blocked host stops every link to it and its subdomains, on every event including past ones. A switched-off link stops that one link. A change applies at the next click and nothing is cached. | Hentikan tujuan yang buruk seketika. Host yang diblokir menghentikan semua tautan ke host itu dan subdomainnya, di semua acara termasuk yang sudah lewat. Tautan yang dimatikan hanya menghentikan satu tautan itu. Perubahan berlaku pada klik berikutnya dan tidak ada yang disimpan di cache. |
| `addHeading` | Add a block | Tambah blokir |
| `kindLegend` | What to block | Apa yang diblokir |
| `kindHost` / `kindLink` | A whole host / One link | Satu host penuh / Satu tautan |
| `hostLabel` | Host or web address | Host atau alamat web |
| `hostHint` | For example blocked.example. A full address is reduced to its host. Subdomains are blocked too. | Contoh: blocked.example. Alamat lengkap dipersingkat menjadi hostnya. Subdomain ikut diblokir. |
| `linkLabel` | Link address | Alamat tautan |
| `linkHint` | Paste the address of the link as it appears on the event page (it contains /go/), for example https://example.test/go/el_... On a phone, press and hold the link and copy its address. A block on one event link does not follow an event merge; a host block does. | Tempel alamat tautan seperti di halaman acara (berisi /go/), misalnya https://example.test/go/el_... Di ponsel, tekan lama tautan lalu salin alamatnya. Blokir satu tautan acara tidak ikut saat acara digabung; blokir host ikut. |
| `reasonLabel` | Reason | Alasan |
| `reasonHint` | 1 to 200 characters. Other moderators see it. | 1 sampai 200 karakter. Moderator lain dapat melihatnya. |
| `reasonCount` | {count} of 200 | {count} dari 200 |
| `addButton` | Add block | Tambah blokir |
| `errorHostEmpty`, `errorHostInvalid` | Enter a host. / This is not a valid host. Use a name such as blocked.example, without * or spaces. | Isi host. / Host ini tidak valid. Gunakan nama seperti blocked.example, tanpa * atau spasi. |
| `errorLinkEmpty` | Paste the link address. | Tempel alamat tautan. |
| `errorLinkNotGo` | This is not a link address from this site. It must contain /go/ followed by the link's id. | Ini bukan alamat tautan dari situs ini. Harus berisi /go/ diikuti id tautan. |
| `errorLinkBadId` | The id in this address is not valid. Copy the whole address again. | Id pada alamat ini tidak valid. Salin ulang seluruh alamat. |
| `errorLinkNotFound` | That link was not found. It may be removed. | Tautan itu tidak ditemukan. Mungkin sudah dihapus. |
| `errorLinkUnavailable` | This link cannot be checked right now. Try again later. | Tautan ini tidak dapat diperiksa saat ini. Coba lagi nanti. |
| `errorReasonRequired`, `errorReasonTooLong` | Enter a reason. / The reason is longer than 200 characters. | Isi alasan. / Alasan lebih dari 200 karakter. |
| `errorForbidden` | You are not allowed to change blocks. | Anda tidak berwenang mengubah blokir. |
| `errorGeneric` | Something went wrong. Nothing was changed. Try again. | Terjadi kesalahan. Tidak ada yang diubah. Coba lagi. |
| `announceAdded` / `announceAlreadyActive` | Block added. It applies at once. / Already blocked. Nothing changed. | Blokir ditambahkan. Berlaku seketika. / Sudah diblokir. Tidak ada yang berubah. |
| `announceAddedStale` / `announceRemovedStale` | Block added, but the list could not be refreshed. Use Try again below. / Block removed, but the list could not be refreshed. Use Try again below. | Blokir ditambahkan, tetapi daftar tidak dapat diperbarui. Gunakan Coba lagi di bawah. / Blokir dihapus, tetapi daftar tidak dapat diperbarui. Gunakan Coba lagi di bawah. |
| `listHeading` | Current blocks | Blokir saat ini |
| `listCount` | {count, plural, one {# block} other {# blocks}} | {count, plural, other {# blokir}} |
| `emptyState` | No blocks yet. Added blocks appear here. | Belum ada blokir. Blokir yang ditambahkan muncul di sini. |
| `capNotice` | Showing the newest 500 blocks. Older blocks still apply but are not listed. | Menampilkan 500 blokir terbaru. Blokir yang lebih lama tetap berlaku tetapi tidak ditampilkan. |
| `entryKindHost` / `entryKindLink` | Host / Single link | Host / Satu tautan |
| `entryTypeEventLink` / `entryTypeOption` | Organizer link of an event / Registration option | Tautan penyelenggara acara / Opsi pendaftaran |
| `entryReasonLabel`, `entryAddedByLabel`, `entryAddedAtLabel` | Reason / Added by (user id) / Added | Alasan / Ditambahkan oleh (id pengguna) / Ditambahkan |
| `entryAddedByYou` | You | Anda |
| `removeButton` | Remove | Hapus |
| `removeButtonName` | Remove block {target} | Hapus blokir {target} |
| `confirmTitle` | Remove this block? | Hapus blokir ini? |
| `confirmDescription` | {target} will work again at once for every visitor. To block it again, add it again. | {target} akan berfungsi lagi seketika bagi semua pengunjung. Untuk memblokirnya lagi, tambahkan lagi. |
| `confirmRemove` / `confirmCancel` | Remove block / Keep block | Hapus blokir / Pertahankan blokir |
| `announceRemoved` | Block removed. | Blokir dihapus. |
| `errorAlreadyRemoved` | This block was already removed. The list is updated. | Blokir ini sudah dihapus. Daftar diperbarui. |
| `loadError` / `retryButton` | The blocks could not be loaded. / Try again | Daftar blokir tidak dapat dimuat. / Coba lagi |
| `loadingLabel` | Loading blocks | Memuat daftar blokir |

### Data Type Compatibility & Migration Requirements

- **Compatibility finding:** no mismatch found. The page reads and writes through contracts that already line up end to end (Story 12.4 pinned the enum across Postgres, Drizzle and GraphQL).
- **Impacted fields/contracts:** `OutboundLinkBlock` (`id: ID!`, `kind: OutboundLinkBlockKind!` = `HOST | LINK`, `host: String` and `targetId: String` nullable and mutually exclusive by kind, `reason: String!`, `createdByUserId: ID!`, `createdAt: String!` (ISO instant, formatted at render), `deletedAt: String` nullable); `AddOutboundLinkBlockInput`; `SoftDeleteAction` (`DELETE | RESTORE`); `Me.id: ID!`. The page must treat `host` and `targetId` as nullable and render by `kind`, never by guessing which is set.
- **Required DB migration changes:** no changes required (no schema, no data change; the table exists).
- **Required TypeScript type changes:** the generated hooks and document types for the three new web documents in `apps/web/src/generated/graphql.ts` (and whatever the web codegen also writes, additions only); the new return type of `readOutboundLinkIdFromInput` in `packages/domain`. No `any`; the pasted text never reaches a request as is.
- **Backward compatibility and rollout notes:** web only, additive. The API already serves everything (Story 12.4 is `done`, deployed), so the usual deploy-order wait (web goes live 2.5 to 3 minutes before the API) does not apply. No feature flag.
- **Verification checks:** `check:graphql-skew` passes with no new exception; the generated diff is additions only; the domain tests with 100% coverage; the web tests assert the request body carries `targetId` equal to the parsed id and never the pasted address.

### Security notes the dev must apply

- The page is a moderator surface behind `useRequireModerator`; the authority is the API (`requireModerator` on each operation). The client check is for experience, not security: never render entries or fetch before `authorized`.
- The pasted address is untrusted text: parse it with the pure reader, send only the extracted id, never echo it into HTML other than as escaped text, never log it, never put it in analytics or a URL. React escapes text; never use `dangerouslySetInnerHTML`.
- A host or id of a bad destination is shown as text only, never as a link or anchor (a moderator must not be one click from a bad destination). No `href` is built from an entry.
- The reason is free text of at most 200 characters, rendered as text (`white-space` wrap, no markdown, no HTML).
- No real host, account name, event name or phone number anywhere in code, tests or screenshots shown to the owner: fictional data only (`blocked.example`, `example.test`, ids from made-up uuids).

### Previous story intelligence (Stories 12.4, 12.1a, 12.10, all merged)

- **12.4** built exactly what this page needs and its review rounds left these lessons: look-alike hosts and userinfo are the traps of the host rules (the page only calls `normalizeBlockedHost`, which refuses `*`, `*.x`, spaces and `/`, finding 1 of the part A review); the `outbound_link_blocks` operations are covered by `outbound-links.blocks.test.ts` (add twice returns the same entry, a re-add restores, `DELETE` of a removed entry is `INVALID_STATE_TRANSITION`, a plain user gets `FORBIDDEN`); the generated web file needed `apps/web/fix-codegen.js` after codegen (12.1a); an id of an event link contains the event id, so a merge does not move a link entry while a host entry applies to every event.
- **12.10** added the shared `/go/` first-party pages and their a11y suites (`apps/web/src/a11y/go-pages-support.tsx` and the three `go-pages-wcag-*` files): copy that support-file approach for this tab's cases.
- **Epic 11 and 12 planned-changes block (`project-context.md`):** read for "registration, the CTA bar, prices and outbound links (`/go/`)". This story changes none of the things the block protects (no extraction prompt or schema, no list query, no event card, no `/go/` endpoint, no geocoding); it is a client of the blocklist operations. Stories 12.6, 12.5a, 11.14, 11.27, 11.28, 11.29 and the registration sheet are out of scope and must not be touched.
- **Review lesson from the pipeline:** lists of cases are starting points; edge cases (a long id, an entry for a deleted event, upper-case input, two moderators racing) surface in review, so they are in the tests up front.

### Git intelligence

Recent commits on `master` are unrelated merges (dedup core-name, account default location); nothing touches `moderator/tools/`, `outbound-link-id.ts` or the a11y suites. Other cloud slices run at the same time (C4: Story 11.14; C6c: Story 12.5a): `en.json`, `id.json` and `sprint-status.yaml` are the likely conflict files; resolve as stated in Task 9.

### Latest tech information

No new library and no version question: Next.js 15, React 19, `@tanstack/react-query`, `nuqs`, `next-intl`, `@radix-ui/react-radio-group` and `react-dialog` are already installed and used by the sibling tabs. Nothing to research on the web.

### Project Structure Notes

New files sit beside their neighbours: the tab's files in `apps/web/src/app/[locale]/moderator/tools/` next to `moderator-accounts-*` (the folder's naming: `<name>-content.tsx`, `<name>-hooks.ts`, `<name>.graphql`); the a11y support file in `apps/web/src/a11y/`; the e2e spec in `apps/web/e2e/`; the pure id reader in `packages/domain/src/events/` beside the other id helpers. No variance.

### References

- [Source: `_bmad-output/planning-artifacts/epics.md` "Story 12.4a" (ACs, Depends on, Deploy order, Note), "Story 12.4" (operations, AD-57, deploy order), Epic 12 header]
- [Source: `_bmad-output/planning-artifacts/epic-readiness/epic-12-readiness.md` G1-1, G1-5, "Owner answers" Q3, the story table row for 12.4a]
- [Source: `_bmad-output/implementation-artifacts/12-4-add-the-first-party-link-endpoint-and-move-the-existing-event-links-onto-it.md` ("The table `outbound_link_blocks`", "Operations", "Previous story intelligence", part B facts)]
- [Source: `apps/backend/src/schema/outbound-links.graphql`, `apps/backend/src/lib/outbound-links/outbound-link-blocks.ts`, `apps/backend/src/schema/outbound-links.blocks.test.ts` (read only)]
- [Source: `_bmad-output/project-context.md` (core, "Planned changes in flight: Epic 11 and Epic 12"); `project-rules/frontend-ui.md` (loaders, accessibility rules 1 to 8, i18n, tokens, overflow, layering), `security.md` (outbound links, `requireModerator`), `testing.md`; `backend-database.md` (only to read how the table is guarded)]
- [Source: `design-artifacts/UX-festgrid-run-1/DESIGN.md` ("Neobrutalist theme", "Planned components" accessibility paragraph) and `EXPERIENCE.md` ("Account Settings & Moderator Tools Shells", "Soft Delete with Undo", "Accessibility Floor")]
- [Source: `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C6e.md` (batch decisions, Story 12.4a section)]

## Global Rules References

- [x] `_bmad-output/project-context.md` (core; the "Planned changes in flight: Epic 11 and Epic 12" block read and applied: outbound links are read through their moderator operations only)
- [x] Area rules read: `project-rules/frontend-ui.md` (every path in scope is `apps/web`), `security.md` (the page touches auth and the moderator API), `testing.md` (tests in `packages/domain` and `apps/web`), `backend-database.md` (read only to see how the table is guarded)
- [x] `_bmad-output/planning-artifacts/story-content-structure.md` (section order, status vocabulary)
- [x] Architecture spine: AD-57 (outbound links, blocklist and kill switch), AD-8 (soft delete), AD-7 (moderator guard), AD-5 (analytics), AD-6 (i18n), AD-18 (the moderator lists page with a cursor; this one is not paged, stated in AC 1)
- [x] Infrastructure docs (`docs/infrastructure/index.md`): no layer touched, nothing to update

## Implementation Plan (Rule-Compliant)

**File Change Plan** (the dev stages these by name, nothing else, never a directory):

| # | File | Change |
|---|---|---|
| 1 | `packages/domain/src/events/outbound-link-id.ts` | add `readOutboundLinkIdFromInput` |
| 2 | `packages/domain/src/events/outbound-link-id.test.ts` (or the existing test file of that module) | cases of Task 1.2, 100% coverage |
| 3 | `apps/web/src/app/[locale]/moderator/tools/link-blocks.graphql` | NEW: one query, two mutations |
| 4 | `apps/web/src/generated/graphql.ts` (and any other file the web codegen writes) | regenerated, additions only |
| 5 | `apps/web/src/app/[locale]/moderator/tools/link-blocks-hooks.ts` | NEW |
| 6 | `apps/web/src/app/[locale]/moderator/tools/link-blocks-content.tsx` (+ `link-block-add-form.tsx`, `link-block-entry.tsx`, `link-blocks-skeleton.tsx` if split) | NEW |
| 7 | `apps/web/src/app/[locale]/moderator/tools/link-blocks-content.test.tsx` | NEW |
| 8 | `apps/web/src/app/[locale]/moderator/tools/moderator-tools-content.tsx` and `moderator-tools-content.test.tsx` | UPDATE: sixth tab |
| 9 | `apps/web/locales/en.json`, `apps/web/locales/id.json` | UPDATE: keys above |
| 10 | `apps/web/src/a11y/link-blocks-support.tsx`, `link-blocks-mock-state.ts`, `link-blocks-wcag-automated.test.tsx`, `link-blocks-wcag-keyboard.test.tsx`, `link-blocks-wcag-screen-reader.test.tsx` (three files of their own, not the three existing suites), `token-contrast.test.ts` (only if a new pair), `apps/web/eslint-a11y-scope.mjs` (if allowed) | NEW / UPDATE |
| 11 | `apps/web/e2e/moderator-link-blocks.spec.ts` (NEW), `apps/web/e2e/a11y.spec.ts`, `apps/web/e2e/responsive-overflow.spec.ts`, `apps/web/e2e/responsive-popups.spec.ts` (UPDATE if the scenarios need an entry) | browser proof |
| 12 | This story file (Dev Agent Record, File List, status), `_bmad-output/implementation-artifacts/sprint-status.yaml` (its one row) | tracking only |
| 13 | `packages/ui/src/index.ts` | ONE line: `export * from './core/ui/badge'` (owner decision, review round 2; no change to `Badge` itself) |
| 14 | `apps/web/e2e/helpers/link-blocks.ts` | NEW: the shared GraphQL matching, mock and cleanup helpers of the four browser specs (review round 2) |

Not touched, by rule: anything under `apps/backend`, `apps/infrastructure`, `packages/database`, `packages/graphql-select`, `packages/ui` (no reusable component; the single `Badge` export line of row 13 is the one owner-approved touch), `design-artifacts/`, `docs/infrastructure/`, the `/go/` route, the registration sheet and every file of Stories 12.5a, 12.6, 11.14, 11.27, 11.28 and 11.29.

**Rule Mapping**

| Decision | Rule |
|---|---|
| Tab in the Moderator Tools shell; sibling patterns | `EXPERIENCE.md` Shell B; "no new layout language" (slice prompt) |
| Guard `useRequireModerator`, queries `enabled` only when `authorized` | `security.md`, AD-7; epics AC 1 |
| Only extracted id sent as `targetId`; pure reader in `packages/domain` with 100% tests | persistent fact (reusable logic in `packages/domain`), `testing.md` unit-test rule, `security.md` (untrusted input) |
| Skeleton on first load, blocking loader on mutations | `frontend-ui.md` Loaders |
| Server State only for list data; URL State for the tab; no store | State Management Architecture |
| EN and ID keys, `Intl` dates, logical spacing | `frontend-ui.md` i18n rules, AD-6, locale parity ratchet |
| Radix `RadioGroup` and `ConfirmActionDialog`, no hand-rolled overlay | Accessibility rule 4 |
| Cases in axe, keyboard and screen-reader suites and the browser axe scenario | Accessibility rules 7 and 8, owner slice prompt |
| No `slate-400`, no faded muted text, token pairs in `token-contrast.test.ts` | owner slice prompt, rule 6 |
| No API, database or schema change; skew check green | owner slice prompt |
| Fictional fixtures; analytics carry the kind only; named files staged | public repository rule (owner, standing) |

**Verification Plan**

- `readOutboundLinkIdFromInput`: `pnpm --filter @festgrid/domain test` (c8, 100%) through the repo's check tool; rebuild the domain dist before the web tests.
- Web: the new integration tests, the existing `moderator-tools-content.test.tsx`, `pnpm --filter web lint` including `lint:a11y`, the type check, the locale parity test, `check:graphql-skew` (no new exception), and `pnpm run test:a11y`.
- Backend untouched: `outbound-links.blocks.test.ts` still green; compare any failure with `mailbox-runner/test-baseline.json` (two known Linux failures).
- Browser: CI runs `moderator-link-blocks.spec.ts`, the axe scenarios of `a11y.spec.ts`, `responsive-overflow.spec.ts` and `responsive-popups.spec.ts` (early DRAFT pull request if they cannot run in the sandbox); the CI result is the proof. Manual visual checks at 320 to 1280 px stay "NOT done" unless really run; screenshots at 390, 768 and 1280 px, light and dark, with fictional data are shown to the owner after each finished visible element.

## Pre-Coding Approval Gate

State: **APPROVED by the owner (2026-12-23, popup of the root session: "Approve"), as written in this file, including the tab placement, no Restore control and the two accepted limits.** Provenance: `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C6e.md` (commit "Record gate approval for Story 12.4a (owner)"; request `gate-12.4a-1798033637792-1`). The gate is the owner's: it is never answered by the root session or the decider. A relayed answer to a design question (L1 above) is not this approval; this is a separate recorded approval.

- [x] Scope confirmation (a tab in Moderator Tools; host entries and single-link entries by pasted `/go/` address; add and remove; no Restore control; no API, database or `packages/ui` change)
- [x] Architecture and boundary confirmation (web only; the pure id reader in `packages/domain`; no backend file; skew check without a new exception)
- [x] Testing plan confirmation (domain unit tests at 100%; web integration tests; axe, keyboard and screen-reader cases; browser proof from CI through an early DRAFT pull request)
- [x] Explicit human approval state: approved (owner, 2026-12-23, "Approve")
- [x] Gate 1/2/3 prerequisites confirmed: no gap (Gate 1 and Gate 3 from the swept Epic 12 readiness report; Gate 2 run for this story, verdict NO GAP; no prerequisite story and no `sprint-status.yaml` or `epics.md` addition)
- [x] Owner's two accepted limits confirmed: the creator shows as a user id ("You" for the caller), and a single-link entry shows its id and type, not its destination

## Testing Requirements

- [x] Unit (`packages/domain`, 100%): `readOutboundLinkIdFromInput` (Task 1.2)
- [x] Integration (`apps/web`, Vitest with mocked hooks, see Dev Agent Record): Task 5.1, including the unhappy paths (`BAD_REQUEST`, `NOT_FOUND`, `INVALID_STATE_TRANSITION`, `FORBIDDEN`, load error) and the non-moderator guard (no operation requested)
- [x] Accessibility suites: axe, keyboard and screen-reader cases (Task 6) pass in jsdom; the browser axe scenario is written and is NOT yet run (CI)
- [ ] E2E (Playwright, fake-auth stack): a moderator adds and removes an entry; a plain user and a signed-out visitor never see the form (Task 7.1); the responsive-overflow and popup matrices cover the tab and the dialog
- [ ] A non-moderator is refused at the page and at the mutations (page: guard tests and e2e; mutations: the unchanged backend test plus the web `FORBIDDEN` case). Done in jsdom (guard tests, `FORBIDDEN` cases); open: the e2e run in CI
- [ ] A moderator adds and removes an entry (integration and e2e). Done in jsdom; open: the e2e run in CI

## Deliverables Checklist

- [x] The "Link blocks" tab with the add form, the list and the remove dialog
- [x] `readOutboundLinkIdFromInput` in `packages/domain` with its tests
- [x] The three web documents, hooks and regenerated types
- [x] EN and ID strings with the parity test green
- [ ] Cases in the three a11y suites and the browser scenarios (the jsdom cases are done in `link-blocks-wcag-*.test.tsx`; open: the browser scenarios, which run in CI only)
- [x] The Dev Agent Record: what ran in the sandbox, what CI proved, what stays "NOT done" (manual visual checks), the screenshots shown to the owner

## Out of Scope

- Any change to the API, a resolver, the GraphQL schema, the database, a Lambda, a secret or `PUBLIC_ROOT_FIELDS` (owner rule; ask if needed).
- Showing a moderator's name, a restore control, a "show removed entries" view, paging, search or filtering of entries, a bulk import: none is in the AC.
- Showing where a single link goes, resolving a link, or any call to `resolveOutboundLink` or `eventLinksForCorrection` from this page.
- A "Block this link" control on the event page or the registration sheet (Story 12.6 and the event page files).
- The `/go/` endpoint itself, Story 12.5a (slice C6c), Story 11.14 (slice C4), Stories 11.27, 11.28, 11.29, `design-artifacts/` prototype files, local slices L2b, L7, L8, L9.
- The backend finding `FIND-261202-nwv` (restore audit, matcher hardening).
- A new navigation entry in `AppShellWrapper.tsx` / the profile menu (the tab lives under the existing Moderator Tools entry).
- Never set this story to `done` and never merge the code pull request (owner).

## Definition of Done

- [ ] AC satisfaction (AC 1 to 11): met in code and jsdom tests; AC 7 and AC 8 still need the browser proof from CI (Task 7.3) and the screenshots (Task 8)
- [ ] Required tests passing (Testing Requirements above; CI green on the browser specs)
- [x] Lint and type checks passing for touched packages (`apps/web`, `packages/domain`)
- [x] Accessibility (jsdom suites; the browser axe scenarios are CI only and not yet run): each new control has a case in the axe, keyboard and screen-reader suites (`pnpm run test:a11y`), icon-only controls use `IconButton`, and `frontend-ui.md` "Accessibility" rules 1 to 8 are met; `apps/web/e2e/a11y-baseline.json` is still empty; no claim of "WCAG compliant" anywhere
- [x] `check:graphql-skew` passes with no new exception; the web documents use only operations and fields the API already serves
- [x] Domain coverage badge regenerated if coverage moved (`pnpm coverage:badge`): still 100%, `--check` reports it current
- [x] No real host, post URL, account or event name or phone number in any committed file or PR text

## Completion Status

Status: `review` (after the third dev round, the extra follow-up round of review round 2).

- [x] Implementation and jsdom tests done; lint, build, the web tests, the domain tests (100%) and `check:graphql-skew` pass.
- [ ] NOT done: browser proof (the Playwright specs and the browser axe, overflow and popup scenarios run in CI only; Task 7.3), the screenshots for the owner (Task 8) and every manual visual check at 320 to 1280 px. Task 7.3 and Task 8 stay open until CI is read and the owner decides about the screenshots.

## Dev Agent Record

### Agent Model Used

Created by claude-sonnet-5-5 (bmad-create-story, batch `s-C6e`, 2026-12-23).

### Debug Log References

- First `pnpm build` failed on `link-blocks-mock-state.ts` (an inferred `vi.fn()` type that cannot be named); fixed with an explicit `Mock` annotation.
- The three a11y suites first hung at load: the `vi.mock` factory of the hooks imported the support file, which imports the tab, which imports the mocked hooks (circular). Split into `link-blocks-mock-state.ts` (no component import) and `link-blocks-support.tsx`.
- `ConfirmActionDialog` has `role="alertdialog"`, so tests and browser specs use `alertdialog`.

### Completion Notes List

- **Domain:** `readOutboundLinkIdFromInput` (bare id, `http(s)` address, `/go/` path; trailing slash, query, fragment ignored; never throws; host not checked). `pnpm --filter @festgrid/domain test` (c8, 100%) passes; dist rebuilt.
- **Web:** tab `link-blocks` in Moderator Tools (`link-blocks-content.tsx`, `link-block-add-form.tsx`, `link-block-entry.tsx`, `link-blocks-skeleton.tsx`, `link-blocks-model.ts` for the pure validation and error mapping, `link-blocks-hooks.ts`, `link-blocks.graphql`). Only the extracted id or normalized host is sent. Analytics carry the kind and `alreadyActive` only.
- **Ran in the sandbox (`run-check.ts`):** lint (8 of 8), build (8 of 8), `--kind test --filter web` (3 of 3, includes locale parity and ratchets), domain tests, `check:graphql-skew` (0 exceptions), `lint:a11y`, link-blocks tests (39) and a11y suites (23).
- **Full unfiltered test run:** 10 of 13 tasks passed; all 34 reported failures are in `infrastructure` (CDK stack tests), a package this story does not touch (`git diff origin/master -- apps/infrastructure` is empty). Cause not investigated, not on `test-baseline.json`: reported to the owner, not claimed as pre-existing.
- **Deviations (recorded, no AC changed):** (1) web tests mock the hooks as the sibling tabs do, not `msw`; the request-body assertions are on the mutation arguments. (2) a11y cases are in three new files `link-blocks-wcag-*.test.tsx` (like `go-pages-wcag-*`), not inside the three existing suites. (3) `apps/web/fix-codegen.js` changed (not in the plan): the operations plugin re-declared `OutboundLinkBlockKind` and `AddOutboundLinkBlockInput`. (4) `eslint-a11y-scope.mjs` gained `moderator/tools/link-block*`. (5) jsdom does not run Radix's select-on-arrow, so the keyboard test uses Space after the arrow. (6) No new colour pair, so `token-contrast.test.ts` is unchanged. (7) One pre-existing shared-primitive note: `ConfirmActionDialog` uses `bg-white`; not changed here (no `packages/ui` change).
- **Follow-up round (review round 1, 16 patches, 2026-12-23).** ✅ Resolved: all 16 `[Review][Patch]` items (note after each). Other places fixed for the same cause: double submit of the add form (ref guard); the duplicate `toast.error` of the remove error; whitespace inside a host (`link-blocks-model.ts`, beside the domain reader); the stale `removeError` and stale announcement are cleared when any new action starts; the e2e `postDataJSON()` guard in `responsive-overflow.spec.ts` as well as `responsive-popups.spec.ts`.
- **Tests that fail without the fix:** `link-blocks-content.test.tsx` "review round 1 fixes" (double confirm sends one DELETE, double submit sends one add, repeated text is a new node, no success toast, `removeError` cleared, `NOT_FOUND` on remove, `NOT_FOUND` on a host add, FORBIDDEN focus on the alert, tab inside a host or address, no entry before the signed-in user is known, skeleton `motion-safe`, radiogroup without `aria-label`); `outbound-link-id.test.ts` (whitespace); keyboard test (heading focus); axe cases (one error each). No test is possible for: the Retry `Button` swap (same look), the `pageDescription` text (copy; locale parity covers both languages), and the e2e changes (CI only).
- **Deviations / open for the owner:** (a) resolved in round 3: `Badge` is exported and used (owner: "Export Badge"); (b) a failed remove leaves focus on the entry's Remove button (the dialog's contract), the message is a `role="alert"`; (c) the status line is now visible text, so the owner's screenshots of Task 8 must show it.
- **Checks run (follow-up):** `run-check.ts` lint (8 of 8) and build (8 of 8) pass; domain tests (100% c8) pass; web tests of the tab and all a11y suites (21 files, 287 tests) pass. `--kind test --filter web` (3 of 3, with locale parity and ratchets) passes; `check:graphql-skew` passes (0 exceptions). The unfiltered `--kind test` run was killed at its 1200 s limit inside the backend suite (this round touches no backend file; not investigated, not claimed as pre-existing). Browser specs (`a11y.spec.ts`, `responsive-overflow.spec.ts`, `responsive-popups.spec.ts`) have NOT run: CI is the proof.
- **Follow-up round 3 (extra round for review round 2, 9 patches, 2026-12-23).** ✅ Resolved: all 9 `[Review][Patch]` items (note after each). Other places fixed for the same cause: the remove path's `await refetch()` had the same unhandled-rejection and "stale list reported as fresh" problem as the add path (one `refreshList` for both); the same-class heading focus after an already-removed entry; the `[Review][Patch]` text fixes of the story reconciled in every section (AC 10, Task 1.1, 3.2, 3.3, 3.4, 5, 6, Gate 2, reused-parts table, File Change Plan, i18n table, Testing Requirements, Deliverables, Definition of Done, Completion Status, Change Log); the specs' `postDataJSON()` matching of all four browser specs now goes through one helper (`apps/web/e2e/helpers/link-blocks.ts`), including `moderator-link-blocks.spec.ts`'s two other request listeners (wildcard and plain-user), which matched the body text.
- **Decision recorded while fixing:** after a remove that answers `INVALID_STATE_TRANSITION` or `NOT_FOUND` the heading takes focus (the refreshed list no longer has the entry, as after a success); the item said "only after a success" for the case where the entry stays, and this case is the entry leaving. New locale keys `announceAddedStale` and `announceRemovedStale` (EN and ID, parity green) carry the "saved but the list is out of date" message that the item allowed ("added, list out of date").
- **Tests that fail without the fix (round 3):** `link-blocks-content.test.tsx` "review round 2 fixes" (Badge chip, heading `focus()` never called after a failed remove, heading focused when already removed, refresh rejecting or `isError` after an add and after a remove, a rejecting submit handler, `ph-no-capture` on the dialog, value cleared on a kind change; verified red against the pre-fix sources); `outbound-link-id.test.ts` (backslash, dot segments, percent-encoded id, `EL_`/`el_..._short`; verified red against the old reader); the three `link-blocks-wcag-*` files gained 3 states each (status line after an add, focused form-level alert, failed-remove alert; these add coverage for states that already worked, so they pass with or without the code fixes). No failing-first test is possible for: the in-flight Cancel/Escape guard (the dialog primitive already blocks them, the test pins the behaviour), the skeleton comment (comment only), the story-text fixes (text), and the e2e hygiene (CI only, not run here).
- **Checks run (round 3):** `run-check.ts` lint (8 of 8), build (8 of 8) and `--kind test --filter web` (3 of 3) pass; `@festgrid/domain` tests with c8 at 100% pass and dist rebuilt; `check:graphql-skew` passes (0 exceptions); `lint:a11y` passes; `coverage-badge --check` current; the tab tests (62) and the link-blocks a11y suites (34) pass. The unfiltered `--kind test` run (backend and `apps/infrastructure`) was NOT repeated: this round changes no backend or infrastructure file, and the previous unfiltered runs were killed or failed there, uninvestigated and not claimed as pre-existing. Browser specs (`moderator-link-blocks.spec.ts`, `a11y.spec.ts`, `responsive-overflow.spec.ts`, `responsive-popups.spec.ts`) have NOT run: CI is the proof.
- **NOT done:** browser specs (`moderator-link-blocks.spec.ts`, the new scenarios in `a11y.spec.ts` and `responsive-popups.spec.ts`; the every-tab overflow test already walks the new tab) have not run; CI is the proof. Task 8 screenshots and all manual visual checks (320 to 1280 px) are NOT done.

### File List

- `packages/domain/src/events/outbound-link-id.ts`, `outbound-link-id.test.ts`
- `apps/web/src/app/[locale]/moderator/tools/link-blocks.graphql`, `link-blocks-hooks.ts`, `link-blocks-model.ts`, `link-blocks-content.tsx`, `link-block-add-form.tsx`, `link-block-entry.tsx`, `link-blocks-skeleton.tsx`, `link-blocks-content.test.tsx`, `moderator-tools-content.tsx`, `moderator-tools-content.test.tsx`
- `apps/web/src/generated/graphql.ts`, `apps/web/fix-codegen.js`
- `apps/web/locales/en.json`, `apps/web/locales/id.json`
- `apps/web/src/a11y/link-blocks-mock-state.ts`, `link-blocks-support.tsx`, `link-blocks-wcag-automated.test.tsx`, `link-blocks-wcag-keyboard.test.tsx`, `link-blocks-wcag-screen-reader.test.tsx`, `apps/web/eslint-a11y-scope.mjs`
- `apps/web/e2e/moderator-link-blocks.spec.ts`, `apps/web/e2e/a11y.spec.ts`, `apps/web/e2e/responsive-popups.spec.ts`, `apps/web/e2e/responsive-overflow.spec.ts`, `apps/web/e2e/helpers/link-blocks.ts` (new; follow-up rounds)
- `packages/ui/src/index.ts` (the `Badge` export, owner decision of review round 2)
- This story file, `_bmad-output/implementation-artifacts/sprint-status.yaml` (row already `in-progress`)

### Change Log

- 2026-12-23: story created (status `ready-for-dev`); owner answer L1 (paste the `/go/` address) recorded.
- 2026-12-23: Pre-Coding gate approval recorded; implementation, jsdom tests and records done (Task 7.3, browser proof from CI, and Task 8 screenshots pending).
- 2026-12-23: Addressed code review findings - 16 items resolved (follow-up round for review round 1); status `review`.
- 2026-12-23: Addressed code review findings - 9 items resolved (the extra follow-up round for review round 2, owner-approved; no further round); `Badge` exported from `@festgrid/ui` by owner decision; status `review`, with Task 7.3 and Task 8 open.

### Review Findings

Code review round 1 (2026-12-23, range `a06519a0^..f5210715`, layers: Blind Hunter, Edge Case Hunter, Acceptance Auditor; all three returned). No decision-needed and no deferred findings. Severity is the triage rating.

- [x] [Review][Patch] Remove can be sent twice: `handleConfirmRemove` has no re-entry guard and the confirm dialog stays open until the mutation returns, so a second Enter or click sends a second DELETE that answers `INVALID_STATE_TRANSITION` and shows "already removed" after a successful remove. Guard with `remove.isPending` (medium) [apps/web/src/app/[locale]/moderator/tools/link-blocks-content.tsx] — Fixed: `removeInFlight` ref guard in `handleConfirmRemove`; same class: the add form has a `submitting` ref guard too (a double Enter).
- [x] [Review][Patch] Repeated identical live-region text is silent: `setAnnouncement` with the same string twice (two removes, two adds) does not change the DOM, so a screen reader says nothing the second time. Clear first or key the node (medium) [link-blocks-content.tsx] — Fixed: each message is a `<span key={n}>` inside the persistent live region and the text is cleared when the next action starts.
- [x] [Review][Patch] No browser coverage of a long LINK id at 320 px (Task 7.2, AC 7): `responsive-overflow.spec.ts` walks the tab with an empty list, and `a11y.spec.ts` adds only a host entry. Add a LINK entry through a fixture so the wrapping id row is measured in CI (medium) [apps/web/e2e/responsive-overflow.spec.ts] — Fixed: `responsive-overflow.spec.ts` answers `OutboundLinkBlocks` with a long event-link id and a long host and asserts both rows are on screen when the tab is measured (CI proves it).
- [x] [Review][Patch] `removeError` is cleared only by a successful remove: a failed remove leaves a `role="alert"` message through a later add, a cancelled dialog or the next remove. Clear it at the start of add and remove and when a dialog opens (low) [link-blocks-content.tsx] — Fixed: cleared when a dialog opens, when an add starts and when a remove starts.
- [x] [Review][Patch] Success is announced twice: `setAnnouncement` and `toast.success` carry the same text and the toaster is itself a live region. Use one channel (low) [link-blocks-content.tsx] — Fixed: one channel, the status line (now visible, still `role="status"`); no `toast.success`, and the duplicate `toast.error` of the remove error is gone (the inline alert says it).
- [x] [Review][Patch] Remove error mapping: `NOT_FOUND` on a delete shows the generic "nothing was changed" message instead of "already removed" plus a refetch (low) [link-blocks-content.tsx] — Fixed: `removeErrorKey` in the model maps `NOT_FOUND` like `INVALID_STATE_TRANSITION` ("already removed", list refetched).
- [x] [Review][Patch] Add error mapping: for a HOST add, `NOT_FOUND` and a `BAD_REQUEST` caused by the reason are shown as "not a valid host" or "link not found" on the value field (low) [apps/web/src/app/[locale]/moderator/tools/link-blocks-model.ts] — Fixed for `NOT_FOUND` on a HOST add (now the form-level generic message, not "link not found"). A reason-caused `BAD_REQUEST` cannot reach the API: the page checks 1 to 200 first (client and API count the same way), so a host `BAD_REQUEST` stays the inline host error the AC 2 names.
- [x] [Review][Patch] Focus after a form-level error (forbidden, generic) goes to the value input, which does not carry that error; focus the alert instead (low) [apps/web/src/app/[locale]/moderator/tools/link-block-add-form.tsx] — Fixed: the form-level message has `tabIndex=-1` and takes focus. Not done for the remove error: the confirm dialog returns focus to its Remove button by its own contract, so that message is announced as `role="alert"` instead (a focus attempt was tried and overridden by the dialog).
- [x] [Review][Patch] The kind chip is a hand-rolled `<span>`, not the shared `Badge` named in Task 3.3 and not listed as a deviation (low) [apps/web/src/app/[locale]/moderator/tools/link-block-entry.tsx] — Not fixed in round 1 (the shared `Badge` was not exported from `@festgrid/ui`, and AC 10 allowed no `packages/ui` change); fixed in review round 2 after the owner decided "Export Badge": `Badge` is exported and the chip is `<Badge variant="outline">`.
- [x] [Review][Patch] Time-zone dependent test: `getByText(/Dec 19, 2026/)` for `2026-12-19T10:00:00Z` formats in the runner zone and breaks at UTC-11 or below and at UTC+14 (`testing.md`, "Time in Tests"). Fix the zone or assert the year only (low) [apps/web/src/app/[locale]/moderator/tools/link-blocks-content.test.tsx:110] — Fixed: asserts the year only.
- [x] [Review][Patch] Keyboard test "focus lands on the list heading" asserts only `not.toBe(document.body)`; assert the heading named by AC 4. The axe test "inline errors on both fields" cannot show both (validation returns the first problem); rename or assert truthfully (low) [apps/web/src/a11y/link-blocks-wcag-keyboard.test.tsx, link-blocks-wcag-automated.test.tsx] — Fixed: the keyboard test asserts the heading "Current blocks" has focus (the mocked list drops the removed entry as the real one does); the axe case is split into the destination error and the reason error, each asserting exactly one error.
- [x] [Review][Patch] e2e hygiene: the a11y scenario leaves a created block behind if an assertion fails before Remove (clean up in `afterEach` or `finally`), and `postDataJSON()` in the popups route handler throws on a non-JSON body (fall back for non-POST or unparsable) (low) [apps/web/e2e/a11y.spec.ts, apps/web/e2e/responsive-popups.spec.ts] — Fixed: `removeLeftoverBlock` in a `finally` of the a11y scenario; the popups and overflow route handlers parse `postDataJSON()` only for a POST and inside try/catch.
- [x] [Review][Patch] Pasted text with an embedded tab or newline is silently cleaned by the URL parser, so the extracted id can differ from what the moderator saw; reject whitespace inside the trimmed text (low) [packages/domain/src/events/outbound-link-id.ts] — Fixed in `readOutboundLinkIdFromInput` (whitespace inside the text is `not_a_go_address`); same class: `validateBlockInput` refuses whitespace inside a host (the URL parser drops tabs and newlines there too).
- [x] [Review][Patch] Motion and styling: the skeleton `animate-pulse` is not `motion-safe:` and the Retry control is a raw hand-styled `<button>` instead of `Button`; the radio group has `aria-label` and a `<legend>` with the same text (low) [link-blocks-skeleton.tsx, link-blocks-content.tsx, link-block-add-form.tsx] — Fixed: skeleton `motion-safe:animate-pulse`; Retry is the shared `Button`; the radio group has no `aria-label` (the fieldset legend names it).
- [x] [Review][Patch] Own entries show the raw user id until `useMeQuery` loads, then flip to "You"; show the label only once `me` is loaded, or reserve the text (low) [link-block-entry.tsx] — Fixed: the list and the skeleton wait for `useMeQuery` (`meLoading`), so a raw id never flips to "You".
- [x] [Review][Patch] `ModeratorToolsPage.pageDescription` was not reviewed (Task 3.6); record that it still fits or update it (low) [apps/web/locales/en.json, id.json] — Checked and updated: the description no longer fit (it named only scraper runs and payloads); EN and ID now name accounts, duplicate events, re-extraction and blocked links.

Dismissed as noise or handled (11): index re-export of the id reader (`export *` barrel, verified); `dark:text-red-400` beside `text-destructive` (the rule of `frontend-ui.md`); UTF-16 reason length (client and API count the same way); one error at a time (accepted pattern); a11y cases in three new files (recorded deviation, same approach as `go-pages-wcag-*`); mocked hooks instead of `msw` (recorded deviation); test-support files in `src/a11y/` (existing pattern); loose `kind` and `'form'` types (no runtime effect); null host or target and unknown kind (the API guarantees them); endless loader on an unauthorized status (`useRequireModerator` redirects); stale-list "already active" over the 500 cap (a known limit of an unpaged list, no wrong write).

Rules read (this session): `_bmad-output/project-context.md`, `_bmad-output/project-rules/frontend-ui.md` (whole file, two reads), `security.md`, `testing.md`. Blind Hunter: project-context, frontend-ui (lines 1-40 only), security, testing. Edge Case Hunter: project-context, security, testing, frontend-ui (lines 1-60 only). Acceptance Auditor: project-context, frontend-ui (from line 47 only), security, testing. Each reviewer read less of `frontend-ui.md` than the whole file, so the rule check of those layers is partial.

### Review Findings (round 2)

Code review round 2, the last one (2026-12-23, range `a06519a0..HEAD`, the whole story diff; layers: Blind Hunter, Edge Case Hunter, Acceptance Auditor; all three returned). The 16 round 1 items were re-checked in the code, not by their ticks: 14 are really fixed (items 1 to 7, 10 to 16, with the two partial notes below); item 9 (`Badge`) is not fixed and item 8 (focus) is fixed only for the form-level message. No deferred findings: nothing is written to `deferred-work.md` or the backlog board. Owner answer (popup, 2026-12-23) on the one decision: **export `Badge`**. Round 3 does not exist: the follow-up round fixes the patches below; open ones after it go to the owner.

**Decision recorded (owner, this round):**

- [x] [Review][Decision] Kind chip: `Badge` is not exported from `@festgrid/ui` (`packages/ui/src/index.ts` exports only `status-badge` and `count-badge`), so round 1 patch 9 stayed a deviation. Owner: "Export Badge". Becomes the first patch below (a `packages/ui` change the owner approved; AC 10's "only change outside `apps/web` is the id reader" and the File Change Plan's "`packages/ui` not touched" are reworded by that patch).

**Patch (follow-up round):**

- [x] [Review][Patch] Export the shared `Badge` from `@festgrid/ui` (a pure export from `packages/ui/src/core/`, no change to its look) and use it for the kind chip in `link-block-entry.tsx`, replacing the hand-built `<span>` and its comment; reword AC 10, the File Change Plan row "Not touched ... `packages/ui`", Task 3.3 and the round 1 line "NOT fixed" in one pass so the story says the same everywhere (medium) [apps/web/src/app/[locale]/moderator/tools/link-block-entry.tsx, packages/ui/src/index.ts] — Fixed: `export * from './core/ui/badge'` in `packages/ui/src/index.ts`; the chip is `<Badge variant="outline">`; AC 10, Task 3.3, the File Change Plan, Gate 2 text, the reused-parts table and the round 1 line reworded.
- [x] [Review][Patch] Remove: the focus code contradicts its own comment and Completion Note (b). `handleConfirmRemove` runs `setRemoving(null)`, `await refetch()` and `setTimeout(() => headingRef.current?.focus(), 0)` on the failure path too, so after a failed remove focus is pulled off the entry's Remove button (racing the dialog's own focus return) while the entry is still there. Focus the heading only after a success; no test pins focus after a failure, add one. Same area: `onCancel` closes the dialog while a DELETE is in flight (the request goes on, the later refetch and focus run for a dialog the moderator left); ignore Cancel and Escape while `removeInFlight` is set, or disable Cancel, and test it (medium) [link-blocks-content.tsx:75-97, 180] — Fixed: heading focus only after a success (or when the entry was already removed, so it leaves the list); a failure keeps focus where the dialog returns it. `onCancel` is ignored while the DELETE is in flight (`handleCancelRemove`); the dialog primitive already disables Cancel, Escape and outside click while its confirm is pending, so the in-flight test passes with or without this guard and pins the behaviour only.
- [x] [Review][Patch] Add: nothing handles a failure after the mutation succeeded. `await refetch()` (line 66) is outside the `try`; a rejected refetch makes the form's `onSubmit` reject, and `link-block-add-form.tsx` has `try ... finally` with no `catch`, so the values stay, no message shows and the rejection is unhandled although the block is saved. `refetch()` also resolves with `isError` instead of throwing, so "Block added" is announced next to a stale list and the `loadError` alert. Add a `catch` that returns the form-level generic problem (or "added, list out of date"), check `(await refetch()).isError`, and test both (medium) [link-blocks-content.tsx:64-67, link-block-add-form.tsx:1141-1152] — Fixed: `refreshList` (never throws; a rejection or `isError` is "list out of date"), status line `announceAddedStale`/`announceRemovedStale`, form cleared for a saved block; the form has a `catch` returning the generic form-level problem. Same class: the remove path's `await refetch()`.
- [x] [Review][Patch] `ConfirmActionDialog` shows the blocked host or link id (`entryTarget(removing)` in its description) outside every `ph-no-capture` element, in a portal; AC 11 and the Analytics rule ("the form and the list carry `ph-no-capture`") leave this one place unmasked in session replay. Pass `className="ph-no-capture"` (the component accepts one) and assert it in a test (medium) [link-blocks-content.tsx:172-181] — Fixed: `className="ph-no-capture"` on the dialog; asserted in a test.
- [x] [Review][Patch] Domain reader: the `/\s/` guard closes only the tab and newline case; `new URL(...).pathname` also turns a backslash (`https://h/go\<id>`) into a slash and removes dot segments (`/go/x/../<id>`), so the id can again come from text the moderator did not see (same class as round 1 patch 13). Reject a backslash (and a `..` or `.` segment) before parsing, and keep the 100% coverage with cases for each. Also: an upper-case or truncated bare id (`EL_...`, `el_<uuid>_short`) returns `not_a_go_address` ("not a link address from this site") where `bad_id` is the truthful message; treat a text that starts with `el_` or `ro_` (any case) and is not a valid id as `bad_id` (low) [packages/domain/src/events/outbound-link-id.ts:51-76, outbound-link-id.test.ts] — Fixed: the raw path is matched as written (no `new URL`), so a backslash, dot segments and a percent-encoded id fail; `el_`/`ro_`-prefixed text (any case) that is not a valid id is `bad_id`; cases for each, 100% coverage kept.
- [x] [Review][Patch] Switching the kind keeps the typed value: a `/go/` address pasted for "One link" and then switched to "A whole host" normalizes to the site's own host and can be sent as a host block. Clear the value (and its problem) on a kind change, or refuse it in `validateBlockInput`; test it (low) [apps/web/src/app/[locale]/moderator/tools/link-block-add-form.tsx:1162-1165, link-blocks-model.ts] — Fixed: the value (and its problem) is cleared on a kind change; tested.
- [x] [Review][Patch] Story text contradicts the code and the records, ONE finding listing every place (the text is the thing to fix, nothing in the code changes): (1) Task 3.2 and the Dev Notes table of reused parts say `RadioGroup` comes from `@festgrid/ui` (`core/ui/radio-group.tsx`, "styling stays in the consumer"), the code imports `@/components/ui/radio-group` (styled, `link-block-add-form.tsx:3`); (2) Task 3.3, the UI rules ("`Badge` for the kind") and the round 1 line for patch 9 (fixed by the first patch above); (3) the Task 5 heading says "integration with `msw`", the tests mock the hooks (recorded in Completion Notes, not in the task); (4) Task 6 and the File Change Plan row 10 say the cases go into the three existing suites, they are in `link-blocks-wcag-*.test.tsx`; (5) `link-blocks-skeleton.tsx:2` says "three meta lines" and the skeleton draws two bars (fix the comment); (6) the Testing Requirements, Deliverables Checklist and Definition of Done boxes are all `[ ]` although the tab, the domain function, documents, locales and the jsdom suites are delivered and checked in Completion Status (tick what is done, leave Task 7.3, Task 8 and the browser items open); (7) the Change Log line "status stays `in-progress`" next to "status `review`" and the "Completion Status" paragraph (state once: `review`, with 7.3 and 8 open) (low) [this story file, link-blocks-skeleton.tsx] — Fixed: every place (1) to (7) reworded in this file; `link-blocks-skeleton.tsx` comment says two meta lines.
- [x] [Review][Patch] Accessibility suites miss three states the ACs name: no axe or screen-reader case for the live-region announcement after an add (AC 8 lists it; only `link-blocks-content.test.tsx` covers it), for the form-level `role="alert"` message that takes focus (`link-block-add-form.tsx:156`), or for the `role="alert"` of a failed remove (`link-blocks-content.tsx:145`). Add them to the `link-blocks-wcag-*` files (low) [apps/web/src/a11y/link-blocks-wcag-*.test.tsx] — Fixed: axe and screen-reader cases for the status line after an add, the focused form-level alert and the failed-remove alert (EN and ID for axe).
- [x] [Review][Patch] e2e hygiene, one finding for the specs (browser proof is CI only): `moderator-link-blocks.spec.ts` "adds a host entry" has no `try/finally` and leaves a block behind when it fails before Remove (a retry adds a second); `removeLeftoverBlock` in `a11y.spec.ts` returns at once when the row has not rendered yet (an in-flight add leaks the block) and swallows every error in an empty `catch`; the `try` body in `a11y.spec.ts` is not indented (formatting); the add mock in `moderator-link-blocks.spec.ts` matches the body with `includes('AddOutboundLinkBlock')` on `**/graphql*` where the siblings match `**/api/graphql` and `operationName`, and the spec never asserts the list after it; the overflow and popups mocks read `postDataJSON()?.operationName` and a batched request (an array) lets real data through with a misleading `toHaveCount(2)` timeout. Share one cleanup helper with a poll and a logged failure, align the matching, and assert the mocked list was applied (low) [apps/web/e2e/moderator-link-blocks.spec.ts, a11y.spec.ts, responsive-overflow.spec.ts, responsive-popups.spec.ts] — Fixed: shared `apps/web/e2e/helpers/link-blocks.ts` (operation-name matching for single or batched bodies, a mock that fails loudly on a batch, a polling cleanup that logs its failure); `try/finally` in the host-entry spec and the a11y scenario (indented); the pasted-address spec answers list and add with a stateful mock and asserts the refreshed list. CI is the proof; none of it ran here.

**Not done by this story, for the owner (not a patch):** Task 7.3 (the draft pull request so CI runs the Playwright, axe, overflow and popup scenarios) and Task 8 (screenshots at 390, 768 and 1280 px) are open; the status `review` rests on jsdom tests only, so CI is the first browser proof of about seven scenarios. The unfiltered `--kind test` runs were killed or failed in `apps/infrastructure` and the backend suite and were never investigated; this review did not run them either.

Dismissed as noise or handled (18): `BAD_REQUEST` mapping on a HOST add (the page runs the same `normalizeBlockedHost` first, so a refusal can only be the host; round 1 patch 7 already settled it) and on a LINK add (the page parses the id first, so the remaining causes are the secret or an unknown shape; the message "cannot be checked right now" is true for both); stale "Already blocked" claim over the 500 cap or an empty list (known limit of an unpaged list, round 1; it makes no wrong write, and the refetch check above covers the visible part); `meLoading` hiding the list (the hook ends loading on error, so a failing `me` shows the list with raw ids after its retries; round 1 patch 15 chose this on purpose); a malformed entry with a null `targetId` or unknown kind (the API guarantees them, round 1); `input.trim()` on a non-string (the types cover every caller); UTF-16 reason length and the missing surrogate-pair test (client and API count by `.length`, round 1); `Intl.DateTimeFormat` rebuilt per render and the runner time zone (the test asserts the year only); the long `aria-label` of Remove (a stated name that contains the visible word, WCAG 2.5.3 holds; the full id is the point); the heading name carrying the count and the status line clearing before it is set (a screen-reader behaviour of a simulated reader, no defect shown); clearing typed text after a successful add (the blocking loader covers input while the request runs); a hand-built radio label (the legend, labels and 44 px target are asserted); `setTimeout(0)` without cleanup (harmless in React 19); jsdom not verifying arrow-key selection (recorded deviation 5); new colour pairs (`token-contrast.test.ts` pairs are those of the sibling tabs; not re-measured here); hooks mocked instead of `msw` (recorded deviation, round 1); `fix-codegen.js` regex growth and two blank lines in the generated diff (the diff has no removed lines, AC 10 holds); test-support files in `src/a11y/` (existing pattern).

Rules read: this session: `_bmad-output/project-context.md`, `_bmad-output/project-rules/frontend-ui.md` (whole file, two reads), `security.md`, `testing.md`. Blind Hunter: all four (frontend-ui in two reads, lines 1-44 and 45-97). Edge Case Hunter: all four (frontend-ui named as a whole-file read, ranges not stated in its line). Acceptance Auditor: all four (frontend-ui lines 1-44 and 45-97). Every layer read `frontend-ui.md` whole, so the rule check is complete this round.
