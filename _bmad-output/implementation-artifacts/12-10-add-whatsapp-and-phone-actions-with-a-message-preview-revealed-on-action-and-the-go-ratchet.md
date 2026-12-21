# Story 12.10: Add WhatsApp and phone actions with a message preview, revealed on action, and the `/go/` ratchet

## Story Details

- Epic: 12
- Story ID: 12.10
- Status: review
- Process tier: Full. Where: cloud. Deploy order: **two pull requests**. **This file's tasks are part A only (API, plus two small server-side web changes that select no new API field).** Part B (web: the reveal document, the actions, the message preview, the `/go/` ratchet) is a later batch, merged only after part A's `deploy-infrastructure` job is green.
- Status after part A's review: `in-progress` (the story stays `in-progress`: part B is open; never `done`, the owner decides; owner, 2026-12-18).
- Stacked on branch `claude/s-C6b` (Story 12.8, pull request 371). The owner merges 371 after its checks are green. If 371 is still open when part A is done, say so in the pull request text and do not open the pull request before the owner says so (batch decisions file, Story 12.10 section).

<!-- Created 2026-12-20 by bmad-create-story in an orchestrated batch (batch s-C6b-parta, decisions file `mailbox/context/12.10_bmad-create-story.md`, tracked source `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C6b-parta.md`). Four design questions were put to the owner by the root session and answered the same day (section "Owner answers at creation"). The Pre-Coding Approval Gate is NOT approved: the owner approves it, and the approval is recorded below before dev starts. -->

## Story

As a visitor,
I want to message or call the organizer from the event,
so that I can register by WhatsApp or phone when that is the channel.

Part A (this file's tasks) builds the API half: the public reveal mutation with its per-IP budget, the lifting of Story 12.4's "a destination that carries a number is UNAVAILABLE" check **together with** that budget on `Query.resolveOutboundLink`, the server-composed WhatsApp message, and the trust headers on `/go/`'s server-to-server call. Story 12.11z (the `/go/` ratchet) was merged into this story; its scan is about web files and belongs to part B.

## Acceptance Criteria

The ACs are the text of `epics.md` "Story 12.10" (and the carried block "Story 12.11z", part B), the readiness corrections of `epic-readiness/epic-12-readiness.md` (G1-4, G1-9, G1-10, G3-2) and the owner answers at creation. The dev agent changes neither `epics.md` nor the wording of an AC on its own. ACs 1 to 11 are part A; AC 12 is part B.

1. **The reveal is a public POST with a per-IP budget.** **Given** a registration option of type `WHATSAPP` or `PHONE` that carries a number, **then** the number leaves the API only through (a) `Mutation.revealRegistrationContact(optionId: ID!)` and (b) `Query.resolveOutboundLink` (AC 3). The mutation returns `RegistrationContactReveal { outcome: RegistrationContactRevealOutcome!, phoneE164: String }`, outcome `REVEALED | RATE_LIMITED | UNAVAILABLE`; `phoneE164` is set (E.164, for example `+62812...`) only for `REVEALED`. It is declared public under AD-7 (an entry in `PUBLIC_ROOT_FIELDS` of `auth-surface.ratchet.test.ts` with a reason and a source; no `requireAuth`), takes no user argument and its return type carries no user identifier (the ratchet checks both). Both option types can be revealed (a desktop visitor may copy a WhatsApp number).
2. **What the reveal checks, and in which order.** **And** in this order: (1) the id has the strict `ro_<lower-case uuid>` form (`parseRegistrationOptionPublicId`; an event-link id, a URL or a bare uuid is `UNAVAILABLE`); (2) the option exists, is of type `WHATSAPP` or `PHONE`, has a non-null `phone_e164`, and its event is active (`activeOnly(events)`), not merged (`merged_into_event_id IS NULL`) and **within retention** (`buildEventWithinRetentionCondition`, event end + 1 day: the sweep may be late, the read must never show a number past it); (3) no active kill switch for the id (`outbound_link_blocks` kind `LINK`, `target_id` = the id as stored in lower case; an upper-case or mixed-case id does not evade it, as for `/go/`); (4) **only then** one budget slot is taken (AC 4); over budget gives `RATE_LIMITED` with no number. Every refusal before the budget is `UNAVAILABLE` with no reason (unknown, malformed, deleted, merged, expired, killed and wrong type look alike) and spends no slot.
3. **`Query.resolveOutboundLink` lifts the number check together with the budget, in one change and in no other order** (owner decision 2026-12-02, Story 12.4). **And** the field gains an optional argument `locale: RegistrationMessageLocale = ID` and a third outcome `RATE_LIMITED`. A `WHATSAPP` option resolves to `https://wa.me/<digits of the E.164 number>?text=<percent-encoded server-composed message>`; a `PHONE` option resolves to `tel:<E.164>`; both are built **only** from `phone_e164` (never from a stored `url`), pass `evaluateOutboundDestination` (scheme allow-list, host blocklist) and the kill switch like any other destination, and a number-carrying option is also hidden past retention (AC 2 (2)); a `LINK` or event-link destination keeps serving past events, as Story 12.4 decided. A destination that carries a number (`destinationCarriesPhoneNumber`, so also an old `el_` event link on a `wa.me` host) takes **one budget slot after every other check has allowed it** and only then returns `REDIRECT`; over budget returns `RATE_LIMITED` with `url: null`. A blocked, killed, unknown or expired id returns `UNAVAILABLE` and spends no slot. A test proves that no path returns a number-carrying `REDIRECT` without a slot having been taken.
4. **One budget, one limit constant, settings in the environment, strict on every request.** **And** the reveal and `/go/` share **one** bucket: operation `registration-contact` (matches the `takeIpBudget` operation pattern), limits read in one function, `getRegistrationContactBudgetLimits()` (rule "one operation, one limit constant", `deferred-work.md` review 2 of Story 0.57). Default **30 requests per 60 minutes** per IP, overridable by the settings `REGISTRATION_CONTACT_BUDGET_MAX_REQUESTS` and `REGISTRATION_CONTACT_BUDGET_WINDOW_MINUTES` (`env.ts`, `parsePositiveInt` style; a value outside the limiter's range, 1 to 10 000 requests and 1 to 1 440 minutes, is rejected when the environment loads, never at call time) (owner answer, popup 2026-12-20: "misal 30 per jam"). **Every request spends one slot, including a repeat of the same option**: `/go/` and the reveal are never cached (owner answer). The budget is `takeIpBudget` of Story 0.57 with `context.clientIp`; a `ClientIp` whose `address` is `null` uses the shared `unknown` bucket (strict), a missing hash secret denies a call that has an address (fail closed), and a **database error in the limiter fails closed**: the reveal and `resolveOutboundLink` both throw a generic `GraphQLError` with `extensions.code = 'SERVICE_UNAVAILABLE'` (no number, no IP in the message); the web `/go/` route then answers its existing 503 page, because a check that could not be made is not a limit and must not read as `RATE_LIMITED`. Two IPs have separate budgets; the stored key is `ip-limit:registration-contact:<HMAC of the IP>`, never a raw IP.
5. **The server composes the WhatsApp message; the preview and `/go/` use the same text** (readiness G1-4; owner answer, popup 2026-12-20: closed locale argument, preview on the descriptor). **And** one pure function in `packages/domain` composes the message from the event name and a closed locale (`EN | ID`); the client never passes text. `RegistrationOptionDescriptor` (the public read of Story 12.3) gains `whatsAppMessage(locale: RegistrationMessageLocale = ID): String`, non-null only for a `WHATSAPP` option that carries a number, and it carries **no number**. A test proves that, for both locales, the descriptor's text equals the (decoded) `text` parameter of the URL `resolveOutboundLink` returns for the same option and locale. An event name that carries a number, a URL or an e-mail (`scrubContactData`), is empty after trimming, or holds control characters is not put in the message: the generic text without a name is used; a longer name is cut at 80 characters with an ellipsis.
6. **The number matcher is hardened, because the budget decision rests on it.** **And** (deferred from the code review of Story 12.4 part A, `deferred-work.md`, "Story 12.10 handles all of them with the same hardening") `carriesPhoneNumber` / `destinationCarriesPhoneNumber` also detect a percent-encoded path (`/%73end`), a doubled slash (`https://whatsapp.com//send?phone=...`) and a different case (`/Send?phone=...`); `toComparableHost`'s trailing-dot strip is linear on a very long run of dots (no quadratic regex). One matcher, never a second copy; its tests keep the existing cases and add these.
7. **The gateway fallback of `createContext` is built behind one named decision point; the open question is escalated.** **And** (owner, slice prompt 2026-12-18; FIND-261211-23c) the API Gateway source address used as the fallback in `resolveClientIp` goes through one function, `resolveGatewayAddress({ strategy, sourceIp })` in `apps/backend/src/lib/client-ip/`, with an exported constant `GATEWAY_ADDRESS_STRATEGY` typed as a union that has **one member today**, `'request-context-source-ip'` (today's behaviour, unchanged); `createContext` and `resolveClientIp` reach the gateway address only through it (a test pins this and pins that the default behaves exactly as before). The story **does not guess or fake** what `event.requestContext.identity.sourceIp` is on the edge-optimized REST API: it may be a CloudFront edge address. No second strategy is written (its rule depends on the answer). The question is in this file ("Open question for the owner") and goes to the owner as a local step with AWS access; adding the strategy the answer needs is a small follow-up change of this one function.
8. **`/go/` sends the trust headers; the shared client does not.** **And** (owner answer, popup 2026-12-20) `apps/web/src/features/go/resolve-outbound-link.ts` sends `buildTrustedProxyHeaders(incoming)` with its server-to-server call (the route passes the incoming request's headers; no header means the call is as before), so the per-IP budget on `/go/` sees the visitor and not one Vercel address; a test with an injected `fetch` proves both headers are sent when `VERCEL` and the secret are set and neither otherwise. `apps/web/src/lib/graphql-client.ts` is **not** given a global middleware: reading `headers()` per request would make every server-rendered page that uses it dynamic, and its module is shared with client components (`node:net` must not enter a client bundle). The opt-in is the existing `buildTrustedProxyHeaders` passed per call by the caller that needs it; a source-scan test fails if `graphql-client.ts` imports `trusted-proxy-headers` or `next/headers`; the file gets a comment saying why. No server-side caller of the shared client reaches a budgeted field today (the calendar route `api/calendar/ics/route.ts` included), so none is changed.
9. **No web document changes.** **And** part A adds or changes **no** `.graphql` document under `apps/web/src` and selects no new API field or argument; `pnpm --filter web run check:graphql-skew` passes and **no exception is ever added** (owner, slice prompt 2026-12-18). The regenerated committed files (`apps/backend/src/generated/resolvers-types.ts`, `apps/web/src/generated/graphql.ts`) are the only generated changes. Until part B, the web `/go/` route reads an outcome it does not know (`RATE_LIMITED`) as a failed check (503 page, reason `shape`): safe, because nothing links to a `WHATSAPP` or `PHONE` option through `/go/` before part B.
10. **No number or IP is ever logged, stored or returned elsewhere.** **And** (AD-29, AD-55, `security.md`) no log line, error message, audit row or thrown error of the new code carries a number, a message text, an IP or a secret (counts and the outcome name only); the revealed number is never stored; a source-scan test lists the only files allowed to **select** `phoneE164` for output (the descriptor read for the mask, the reveal, `resolve-outbound-link.ts`) and fails on another, and scans the new files' log calls. The reveal's response is not cacheable by design (a POST); nothing adds a cache header or a cached read path.
11. **Docs, rules and PRD say what is built.** **And** `docs/infrastructure/2-backend.md` (the new budget operation, its two settings, the shared bucket, the fail-closed rule, the `resolveGatewayAddress` decision point and the open question), `_bmad-output/project-rules/security.md` (the "Outbound links" rule no longer says number destinations are refused until 12.10; the "Client IP and per-IP budgets" rule names the first consumer and the decision point) and the PRD (FR133 and sections 3.16, 4.22 and 5: reveal API built, web planned; FR132) and spine text (AD-55 Rule 3, AD-57 Rule 1, AD-7 amendment) are updated in the same change. The change adds no service, queue, Lambda, scraper, database or major library, so `architecture-diagram.md` and `high-level-overview.md` need no change (CLAUDE.md section 4; say so in the Completion Notes).
12. **(Part B, not built here)** The reveal document and the actions ("Copy number" on desktop, `tel:` on touch), the message preview before WhatsApp opens, the page for `RATE_LIMITED`, `ph-no-capture` and replay masking on the element that shows the number (readiness G1-10), the `locale` argument in the web `/go/` document, the web handling of a `tel:` destination, and the `/go/` ratchet of old Story 12.11z (a scan fails when an event-detail component puts a URL from an option, a QR, a contact, a brochure or an event link into `href`, `window.open` or `location` other than a `/go/` link; calendar, share and map link are exempt by name; it also names how the post-reveal `tel:` action is allowed, readiness G1-4).

**Behaviour the ACs imply and the dev agent owns** (the system must work end to end, not only satisfy the lines above):
- The tests that pin Story 12.4's refusal change on purpose, each to its new truth (never deleted, never skipped): `outbound-links.resolve.test.ts` ("a WHATSAPP option, a PHONE option and a LINK option with a number are UNAVAILABLE", "a LINK option whose own url is on a number host is UNAVAILABLE...", "an event link on a number host is UNAVAILABLE...") and `registration-phones.test.ts` (the `resolveOutboundLink` UNAVAILABLE assertion for a stored phone option).
- Backend test fixtures that build a `GraphQLContext` without `clientIp` throw on the first resolver that reads `context.clientIp.address` (`deferred-work.md`, review 1 of Story 0.57): every test that now reaches `resolveOutboundLink` or the reveal builds its context with `clientIp` (`NO_CLIENT_IP` or an explicit address).
- A backend test that spends budget slots deletes its `ip-limit:` rows (row-count ratchet).
- `Query.registrationOptions` must keep returning descriptors with no URL and no number: `whatsAppMessage` is the only new field.

## Owner answers at creation (2026-12-20, put to the owner by the root session of batch s-C6b-parta; answers relayed to this session)

| Question | Answer |
|---|---|
| Which per-IP budget for the reveal and `/go/` on WhatsApp and phone options? | **One shared bucket, 30 per hour**, defaults in the environment settings; every request, including reopening the same option, uses one slot (AC 4). |
| What does the API answer when a visitor is over the budget? | **A new `RATE_LIMITED` outcome**, on `resolveOutboundLink` and on the reveal (ACs 1, 3). |
| How are the WhatsApp message language and the preview built? | **Closed locale argument, preview on the descriptor** (`whatsAppMessage(locale)`; `resolveOutboundLink(id, locale)`; one domain function) (AC 5). |
| How does `/go/` and the shared graphql-client adopt `buildTrustedProxyHeaders`? | **`/go/` now; the graphql-client only as an opt-in helper** (no global middleware) (AC 8). |

**Decided in this story's creation, not asked** (each can be overruled at the Pre-Coding Approval Gate): the number-carrying rule applies to `el_` event links as well as options (one rule: a destination that carries a number takes one slot); the mutation is named `revealRegistrationContact` and its result is an outcome object, not a GraphQL error (the client must tell "over budget" from "gone"); a database error in the limiter fails closed with a generic error; the budget is taken after every other check (a refused id costs no slot, a valid number-carrying id does); `whatsAppMessage` is a field of the descriptor, not a new root field (fewer public fields); the two message texts below; only the gateway decision point is built, not a second strategy; the `/go/` ratchet and every UI item stay in part B; the matcher hardening of AC 6 is in because the deferral names this story.

**The message texts** (fictional wording, owner may change at the gate; `{name}` is the safe event name, the sentence without a name is the fallback):
- `ID`: `Halo, saya ingin mendaftar untuk acara "{name}". Boleh minta informasinya? Terima kasih.` / without a name: `Halo, saya ingin mendaftar untuk acara ini. Boleh minta informasinya? Terima kasih.`
- `EN`: `Hello, I would like to register for "{name}". Could you share the details? Thank you.` / without a name: `Hello, I would like to register for this event. Could you share the details? Thank you.`

## Tasks / Subtasks

- [x] **Task 1: Domain, `packages/domain/src/events/` (AC: 3, 5, 6)**
  - [x] 1.1 New `registration-contact-message.ts` (pure, no DB, no env): `REGISTRATION_MESSAGE_LOCALES = ['EN', 'ID'] as const` and its type; `composeWhatsAppMessage({ locale, eventName })` (AC 5 rules: trim, collapse whitespace, strip control characters, `scrubContactData` finds nothing, at most 80 characters with an ellipsis, else the generic text); `buildWhatsAppDestination(phoneE164, message)` returning `https://wa.me/<digits>?text=<encodeURIComponent(message)>` and `buildPhoneDestination(phoneE164)` returning `tel:<E.164>`; both return `null` for a value that is not E.164 (`^\+[1-9][0-9]{7,14}$`). Export from the `events` barrel (not from `contact`, not from the package root).
  - [x] 1.2 `select-registration-options.ts` / `outbound-link-policy.ts`: harden `carriesPhoneNumber` and `destinationCarriesPhoneNumber` (AC 6): percent-decode the path (each escape on its own, bounded passes, as `sanitizeEventLinks` does since Story 12.8), collapse repeated slashes, compare case-insensitively, linear trailing-dot strip in `toComparableHost`. Keep `carriesPhoneNumber` the one matcher.
  - [x] 1.3 100% unit tests (c8 gate, no `c8 ignore` without a stated reason): both locales, name with number / URL / e-mail / control characters / empty / 81 characters, destination builders (valid, invalid E.164, encoding of quotes, accents and `&`), the matcher cases of AC 6 plus the existing ones, a very long run of dots stays fast. A test pins `REGISTRATION_MESSAGE_LOCALES` against the GraphQL enum `RegistrationMessageLocale` (the pattern of the other enum-alignment tests). Regenerate `docs/badges/domain-coverage.json` with `pnpm coverage:badge` if coverage moves.
- [x] **Task 2: Budget and settings, `apps/backend` (AC: 4)**
  - [x] 2.1 `env.ts` / `env.test.ts`: `registrationContactBudgetMaxRequests` (default 30) and `registrationContactBudgetWindowMinutes` (default 60) from the two settings, range-checked at load.
  - [x] 2.2 New `lib/registration-contact/registration-contact-budget.ts`: `REGISTRATION_CONTACT_BUDGET_OPERATION`, `getRegistrationContactBudgetLimits()`, `takeRegistrationContactSlot(clientIp, deps?)` over `takeIpBudget` (clock and limits injectable for tests; a fixed clock in boundary tests, `testing.md` "Time in Tests"). Nothing else in the code base names the operation string.
- [x] **Task 3: The reveal, `apps/backend` (AC: 1, 2, 4, 9, 10)**
  - [x] 3.1 `schema/registration-options.graphql`: `enum RegistrationMessageLocale { EN ID }`, `enum RegistrationContactRevealOutcome { REVEALED RATE_LIMITED UNAVAILABLE }`, `type RegistrationContactReveal { outcome: RegistrationContactRevealOutcome! phoneE164: String }`, `extend type Mutation { revealRegistrationContact(optionId: ID!): RegistrationContactReveal! }`, and `whatsAppMessage(locale: RegistrationMessageLocale = ID): String` on `RegistrationOptionDescriptor` (comments say: no number, public, why).
  - [x] 3.2 New `lib/registration-contact/reveal-registration-contact.ts` (AC 2 order; dependencies injectable: database, clock, budget). It selects `phoneE164` for output here and only here (with `resolve-outbound-link.ts`).
  - [x] 3.3 `schema/resolvers.ts`: the `Mutation.revealRegistrationContact` resolver (no `requireAuth`, reads `context.clientIp` only), the `RegistrationOptionDescriptor.whatsAppMessage` field resolver (the read selects `events.eventName` and puts it on the resolver parent for a `WHATSAPP` option with a number only; it is not a schema field), and the changed `resolveOutboundLink` resolver (`(_, { id, locale }, context)`).
  - [x] 3.4 `schema/auth-surface.ratchet.test.ts`: add `Mutation.revealRegistrationContact` to `PUBLIC_ROOT_FIELDS` (reason: public event detail, the visitor reveals a number by an action, per-IP budget, returns no user identifier; source: Story 12.10; AD-55 Rule 3 and the AD-7 amendment; PRD FR133; readiness G1-9); rewrite the reason of `Query.resolveOutboundLink` (the number clause now says "only after one per-IP budget slot, Story 12.10").
- [x] **Task 4: `resolveOutboundLink`, `apps/backend` (AC: 3, 4, 6, 10)**
  - [x] 4.1 `lib/outbound-links/resolve-outbound-link.ts`: `findOptionDestination` selects `eventName` too and builds the `WHATSAPP` and `PHONE` destinations from `phone_e164` through the domain builders, applies the retention condition to a number-carrying option only; the `destinationCarriesPhoneNumber` refusal is **removed and replaced by the slot in the same commit** (never one without the other); the slot is taken after the kill switch, the blocklist and `evaluateOutboundDestination` allowed the destination; `OutboundLinkResolution` gains `{ outcome: 'RATE_LIMITED'; url: null }`; the file's header comment is rewritten.
  - [x] 4.2 `schema/outbound-links.graphql`: `RATE_LIMITED` in `OutboundLinkOutcome`, the `locale` argument, comments updated (the line "Number-carrying destinations are UNAVAILABLE until Story 12.10" goes).
  - [x] 4.3 Flip the pinned tests (see "Behaviour the ACs imply") and add the matrix of Task 7.1.
- [x] **Task 5: The gateway decision point, `apps/backend` (AC: 7)**
  - [x] 5.1 New `lib/client-ip/gateway-address.ts` with `GatewayAddressStrategy`, `GATEWAY_ADDRESS_STRATEGY` and `resolveGatewayAddress` (one member today: the current `normalizeIp(sourceIp)` behaviour); `resolve-client-ip.ts` calls it for its gateway branch; the constant's comment points at "Open question for the owner" in this story file. A test pins that the result equals today's for the existing cases (valid IPv4, IPv6, mapped IPv6, garbage, undefined) and that `context.ts` / `resolve-client-ip.ts` read `identity.sourceIp` nowhere else.
- [x] **Task 6: Web, `apps/web` (AC: 8, 9)**
  - [x] 6.1 `features/go/resolve-outbound-link.ts`: an `incomingHeaders?: Headers` option merged with `buildTrustedProxyHeaders`; `app/go/[id]/route.ts` passes `request.headers`; update the header comments ("the visitor IP and the proxy secret do not reach the API before Story 0.57" is stale). No change to the document `resolve-outbound-link.graphql`.
  - [x] 6.2 `lib/graphql-client.ts`: the explanatory comment only (AC 8) and the source-scan test (`lib/graphql-client.no-global-trust-headers.test.ts` or the existing ratchet pattern of the web package).
  - [x] 6.3 Regenerate `apps/backend/src/generated/resolvers-types.ts` and `apps/web/src/generated/graphql.ts` with the repo's codegen; run `pnpm --filter web run check:graphql-skew`.
- [x] **Task 7: Tests (AC: 1 to 10)**
  - [x] 7.1 Backend integration tests on the local database (Vitest/node test runner as in the neighbouring files, row-count ratchet: every test that creates events, options or `ip-limit:` rows deletes them): reveal `REVEALED` for `WHATSAPP` and `PHONE`; `UNAVAILABLE` for a `LINK` option, an event link id, an unknown, malformed, upper-case-evading and bare-uuid id, a soft-deleted event, a merged event, a null number, an event past retention (fixed `now`: ended today kept, ended yesterday kept until the end of the day in the schedule's zone, ended two days ago refused), a kill-switched id (upper-case id too); `RATE_LIMITED` on call 31 of one IP and not for a second IP; the `unknown` bucket for `address: null`; a missing hash secret denies; a limiter database error throws `SERVICE_UNAVAILABLE` and returns no number; a refused id spends no slot (count rows); `resolveOutboundLink` for a `WHATSAPP` option (URL shape, encoded text, EN and ID), a `PHONE` option (`tel:`), over budget (`RATE_LIMITED`, `url: null`), blocked host and kill switch (`UNAVAILABLE`, no slot), past retention (`UNAVAILABLE`), an `el_` link on a number host (slot taken), a `LINK` option on an ordinary host (no slot), and the "no number-carrying `REDIRECT` without a slot" property over the whole matrix; descriptor `whatsAppMessage` equals the decoded `text` of the redirect for both locales, is `null` for `PHONE` and `LINK`, and the descriptor still holds no URL and no number; an end-to-end call through the GraphQL schema (`registration-options.graphql.test.ts` pattern) of the mutation and the changed query.
  - [x] 7.2 Ratchets (source scan, in the pattern of `registration-phones.ratchet.test.ts`): the allow-list of files that select `phoneE164` for output (AC 10); the new files' log calls carry no number, message, IP or secret; `GATEWAY_ADDRESS_STRATEGY` is read only by `gateway-address.ts` callers; the operation string `registration-contact` appears only in `registration-contact-budget.ts`.
  - [x] 7.3 Web tests: `resolve-outbound-link.test.ts` (headers sent / not sent), `route.test.ts` (the route passes the incoming headers; a `RATE_LIMITED` answer is a failed check today), the graphql-client scan (6.2).
  - [x] 7.4 Run the repo's own tooling (`run-check.ts`, `run-act-with-checks.ts`), rebuild `packages/domain` and `packages/database` `dist` before backend tests, and compare backend failures with a baseline taken on a clean `origin/master` (the two known failures of 2026-12 are `returns CAPACITY_EXHAUSTED when capacity unavailable` and `trigger-brightdata-for-target`). Do not claim green without the baseline; a ratchet or test violation found while running is a finding in the new code, never a loosened rule (owner, standing rule).
- [x] **Task 8: Docs, rules, PRD (AC: 11)**
  - [x] 8.1 `docs/infrastructure/2-backend.md`, `_bmad-output/project-rules/security.md`, PRD FR133, FR132 and sections 3.16, 4.22 and 5, spine AD-55, AD-57 and the AD-7 amendment (status text only: what is built). `project-context.md` is not edited (the "Planned changes in flight" block is the owner's to prune); `epics.md` is not edited.
  - [ ] 8.2 Write the owner's answer to the open question into the story file when it arrives (not a dev task before then).

## Dev Notes

### Architecture & UX Gate Findings

The Epic 12 readiness report (`epic-readiness/epic-12-readiness.md`, `swept: true`, 2026-12-01) is the source for Gate 1 and Gate 3; its findings for this story are cited, not re-derived. **Gate 2: no UI in part A, not applicable** (no `packages/ui` file, no web component; no sub-agent was run for it); the UI gate for part B is run by the story's part B creation.

Cited from the report: G1-3 (the route handler can add the secret and the visitor IP; whether Vercel carries the IP header to a route handler is the owner-run preview check, still open), G1-4 (`/go/` would give the number away without the reveal: the budget applies to `WHATSAPP` and `PHONE` options on `/go/`, the server composes the message), G1-9 (public root fields get a `PUBLIC_ROOT_FIELDS` entry, return types carry no user identifier), G1-10 (exclusion from capture and replay, part B), G3-2 (Story 0.57 is built: `clientIp`, `takeIpBudget`, the prune), G3-4 (no click-log POST is built).

**Lightweight guard (the sweep did not anticipate these; run fresh for this story, by reading code, no sub-agent):**
- **New public surface, covered:** one new public mutation (AD-7 amendment, entry in `PUBLIC_ROOT_FIELDS`) and one new field on an existing public type; no new service, queue, Lambda, table, secret or dependency (the hash secret and the limiter exist since Story 0.57), so no Gate 1 gap. Three-queue architecture and the Adapter-pattern AI Gateway are untouched.
- **Gate 3 cross-check:** the message composer is the only new reusable mechanism and has one owner (this story, `packages/domain`); no i18n, analytics or code-generator dependency is missing (the generator exists; part B adds the web strings with `next-intl`).
- **Matcher hardening (FIND-261202-nwv, first half):** not a gap but an explicit deferral that names this story; it is AC 6.
- **Not a gap, escalated:** what `sourceIp` is on the edge-optimized REST API needs AWS, which a cloud session lacks (AC 7, "Open question for the owner").
- **Rollout precondition, not a code gap:** the budget is only per visitor when the web proxy sends the visitor IP with the proxy secret (Story 0.57). If `GRAPHQL_PROXY_SECRET` is unset in Vercel, every browser visitor reaches the API from one address and shares **one** 30-per-hour bucket; the reveal would then be refused for everyone after 30 calls. Before part A reaches production the owner confirms the secret is set on both sides (Story 0.57's alert, `proxy-trust-problem`, covers a wrong secret; a secret unset on the web side is logged by the web route only). Recorded in "Owner's local steps".
- **No new backlog prerequisite story was needed.**

**Result: No gap found** (Gate 1, Gate 2 and Gate 3 all clear for part A). The one open item, the gateway source IP, is an unanswered question for the owner, not a missing layer, and is escalated below.

### Current code state, what changes, and what must be preserved

| File | Today | This story changes | Must be preserved |
|---|---|---|---|
| `apps/backend/src/lib/outbound-links/resolve-outbound-link.ts` | `findOptionDestination` returns `null` for `url === null` and for any number-carrying option; `destinationCarriesPhoneNumber` refuses the rest; outcomes `REDIRECT`/`UNAVAILABLE` | builds `WHATSAPP`/`PHONE` destinations, retention for number-carrying options, the slot after the other checks, `RATE_LIMITED` | no oracle (UNAVAILABLE says no reason); past events still serve links; kill switch id compared as stored; no write |
| `apps/backend/src/schema/outbound-links.graphql` | `resolveOutboundLink(id: ID!)`, outcome `REDIRECT\|UNAVAILABLE` | `locale` argument (default `ID`), `RATE_LIMITED` | every other field and type |
| `apps/backend/src/schema/registration-options.graphql` | descriptor without a message | `whatsAppMessage(locale)`, the two enums, the mutation | descriptor holds no URL, no number, no user identifier |
| `apps/backend/src/schema/resolvers.ts` | `resolveOutboundLink: async (_, { id }) => ...`; `registrationOptions` selects no event name | context passed, locale passed, event name selected for the message, new mutation | `registrationOptions` stays uncached, unknown and merged events give `[]` |
| `apps/backend/src/schema/auth-surface.ratchet.test.ts` | `Query.resolveOutboundLink` reason says "never for a destination that carries a phone number (until Story 12.10)" | new entry, rewritten reason | the ratchet logic is not changed |
| `apps/backend/src/lib/rate-limit/ip-budget.ts` | built by Story 0.57, header says "Story 12.10 is the first consumer" | unchanged code; first consumer added elsewhere | operation pattern, range checks, `unknown` bucket, fail closed on missing secret |
| `apps/backend/src/lib/client-ip/resolve-client-ip.ts` | `normalizeIp(input.sourceIp)` is the gateway branch | goes through `resolveGatewayAddress` | the decision table, constant-time secret compare, `trustProblem` values |
| `apps/backend/src/lib/auth/context.ts` | passes `event?.requestContext?.identity?.sourceIp` | unchanged unless the test of Task 5 needs a seam | `createContext` signature |
| `packages/domain/src/events/select-registration-options.ts`, `outbound-link-policy.ts` | `carriesPhoneNumber`, `destinationCarriesPhoneNumber`, `toComparableHost` (quadratic `/\.+$/`) | hardening (AC 6) | one matcher; `tel:` is a number by definition |
| `apps/web/src/features/go/resolve-outbound-link.ts`, `app/go/[id]/route.ts` | posts with only `Content-Type`; comments say no IP before 0.57 | trust headers per call | 15 s timeout, no retry, the id only as a variable, `https:` re-check of a `REDIRECT` (a `tel:` answer is a failed check until part B) |
| `apps/web/src/lib/graphql-client.ts` | module singleton, `isServer` endpoint | a comment only | no `next/headers`, no `node:net` import |

### Design

**Reveal order (AC 2) and `resolveOutboundLink` order (AC 3), side by side:**

```
reveal:   id form -> option row (type, number, active, not merged, within retention) -> kill switch -> SLOT -> number
/go/:     id form -> destination (option: built from phone_e164; el_: recomputed link)
          -> [number-carrying option: retention] -> kill switch -> evaluateOutboundDestination (scheme, host blocklist)
          -> destinationCarriesPhoneNumber ? SLOT : (none) -> REDIRECT | RATE_LIMITED
```

Slots are spent only by requests that would otherwise succeed, so probing random ids costs the prober nothing but a database read (as for every other public read), and a refused id leaks nothing about the budget. The caller learns `RATE_LIMITED` only for an id that is a valid number-carrying option or link, which is public information (ids come from the descriptor read).

**The budget key.** `takeIpBudget({ operation: 'registration-contact', clientIp, limits })`; the same bucket serves both operations (readiness G1-4: `/go/` applies the reveal's budget), so one visitor who reveals and then opens WhatsApp spends two slots. A visitor behind a shared carrier IP (CGNAT) shares the bucket; 30 per hour is the owner's choice and the settings exist to tune it without a code change (the limiter's range: 1 to 10 000 per 1 to 1 440 minutes; **one operation, one limit constant**: a changed window length makes old rows evaluate under the new length, so change the settings deliberately).

**Settings are code defaults, not CDK-wired.** Other budgets (`SYSTEM_ERROR_ALERT_MAX_EMAILS`, `PROMPT_FILTER_RATE_LIMIT_*`) are read by `env.ts` with a default and are not set in `festgrid-backend-stack.ts`; this story follows that precedent and adds no CDK change. Overriding a default in production means adding the variable to the stack's Lambda environment, a separate infrastructure change (say so in `2-backend.md`).

**The WhatsApp URL.** `https://wa.me/<digits>?text=<message>`: the digits are the E.164 number without `+`; the message is `encodeURIComponent`-encoded; nothing else is added. The composed URL carries a number, so it takes a slot like any destination that does, and it never appears in a log. `PHONE` is `tel:+62...`. Part B decides how a `tel:` redirect is opened (a 302 to `tel:` from a route handler is browser-dependent); part A only has to return it correctly.

**`el_` event links.** An `el_` id of an old stored link on a `wa.me` host (stored before Story 12.8's `sanitizeEventLinks` dropped them) now redirects after one slot instead of being refused: the same rule for every number-carrying destination. A new write cannot create one.

**Gateway decision point (AC 7).** Only the structure is built; see "Open question for the owner". The fallback only affects a caller that reaches the API without the proxy (a script calling the API Gateway URL directly) or a web deployment with no secret; browser visitors through the proxy are bucketed by the trusted forwarded IP.

### Open question for the owner (escalated, AWS needed, not answerable by a cloud session)

**What is `event.requestContext.identity.sourceIp` on the deployed dev stage?** The REST API is edge-optimized, so it may be a CloudFront edge address (shared by many callers) and not the caller's IP. Until it is checked, `GATEWAY_ADDRESS_STRATEGY` stays `'request-context-source-ip'` (today's behaviour) and this story writes no second strategy: a guessed rule would be a fake answer. Local step for the owner (never committed; the log holds IP addresses, which are personal data):
1. On the dev stage, switch on API Gateway access logging with a format that includes `$context.identity.sourceIp` and `$context.requestId`; no code change is needed.
2. Send one call from a phone on mobile data and one from a home connection (for example `Query.health` straight to the dev API Gateway URL, **not** through the web proxy), and note your own public IP from a "what is my IP" service for each.
3. Compare. If the logged `sourceIp` equals your public IP, the answer is "keep `request-context-source-ip`" (write it into this file and into `2-backend.md`). If it is an address of the CloudFront ranges (AWS publishes them in `ip-ranges.json`), tell the root session: a follow-up change adds the strategy the answer needs inside `resolveGatewayAddress` (one function, one test table).
4. Switch the access logging off and delete the log group.

The owner's answer is written here, with its provenance, when it arrives.

### Owner's local steps (never done by the agent; each is its own request to the owner's local session)

1. The gateway source-IP check above.
2. Before part A reaches production: confirm `GRAPHQL_PROXY_SECRET` is set in Vercel (Production and Preview as intended) and equals the CDK secret read by the API Lambda, and that `CLIENT_IP_HMAC_SECRET` exists (Story 0.57's walkthrough); otherwise all browser visitors share one bucket (see the rollout precondition).
3. The Vercel preview request that shows whether a route handler receives the visitor IP header (readiness G1-3, `security.md`): `buildTrustedProxyHeaders` is only as good as the headers Vercel sets.

### Data Type Compatibility & Migration Requirements

- Compatibility finding: **no database gap.** `registration_options.phone_e164`, the types `WHATSAPP` and `PHONE`, `ip-limit:` keys in `alert_email_rate_limits` and `outbound_link_blocks` exist (Stories 12.1, 12.8, 0.57, 12.4). No DDL, no data migration, no backfill.
- Impacted contracts (GraphQL, all additive): `enum RegistrationMessageLocale { EN ID }` (new), `enum RegistrationContactRevealOutcome` (new), `type RegistrationContactReveal` (new, `phoneE164: String` nullable), `Mutation.revealRegistrationContact` (new), `RegistrationOptionDescriptor.whatsAppMessage(locale)` (new nullable field), `OutboundLinkOutcome.RATE_LIMITED` (new value), `Query.resolveOutboundLink(id, locale = ID)` (new optional argument). TypeScript: `OutboundLinkResolution` gains a third member; `REGISTRATION_MESSAGE_LOCALES` is pinned against the GraphQL enum by a test.
- Backward compatibility and rollout: the web (Vercel) deploys before the API; the only web change reads no new field. An old web build that receives `RATE_LIMITED` shows its 503 page (AC 9); an old web build that omits `locale` gets `ID`; a client that still selects `url` on `OutboundLinkResolution` is unaffected. The API deploy lifts the refusal and adds the budget in one function, so there is no window with the refusal gone and no budget.
- Verification: the enum-alignment test; `pnpm --filter web run check:graphql-skew` passes with no exception; the integration matrix of Task 7.1.

### Package boundaries, state, loaders, i18n, analytics, cloud setup

- **Reusable mechanism, so in `packages/domain`** (`registration-contact-message.ts`, pure, no DB/ORM/Node-only import, no `libphonenumber-js`; it imports `scrubContactData` regexes like the descriptor already does). The DB-coupled parts (reveal, budget, resolver changes) stay in `apps/backend`. No reusable UI component (no UI in part A).
- **State management (part B guidance):** the reveal result is server state (React Query `useMutation`); the dialog's open flag is local state; no `nuqs` or `zustand`. A revealed number must not be kept in a global store, URL or storage.
- **Loader (part B guidance):** Non-Blocking: a localized spinner on the button during the mutation (not a full-screen overlay; the reveal is not a critical mutation).
- **i18n:** part A has no `next-intl` key. The two server-composed message texts (EN, ID) are domain constants chosen by a closed locale argument. Part B adds the visible strings (button labels, the rate-limit notice, the preview heading) as `en` and `id` keys.
- **Analytics (AD-5, AD-55 Rule 4):** part A adds no event. **No PostHog event, autocapture text or replay may carry the number** (part B: the element that shows it is `ph-no-capture` and masked in replay, readiness G1-10). Candidate part B event names (not defined here): none are required; if the owner wants reveal counts they are `registration_contact_revealed` with `{ optionType }` only, never the number or the option id.
- **Zod/AJV:** unchanged (the new inputs are an ID and an enum, validated by the GraphQL schema and the id parser).
- **Cloud setup:** none new, `SETUP_WALKTHROUGH.md` untouched (no CDK change, no secret, no queue).
- **No new event query:** nothing here touches `Query.events` or the Unified Query DSL (AD-1, AD-2).
- Schema changes: none, so no Drizzle migration.

### Tests

- Backend tests run through the row-count ratchet (`apps/backend/scripts/run-tests-with-row-count-ratchet.ts`): delete the events, options, blocks and `ip-limit:` rows a test created; a test that reaches the budget uses a fixed clock for window boundaries (`testing.md` "Time in Tests"), never the real clock for an exact value.
- Domain code is 100% covered (c8). Everything else follows the testing trophy: integration tests on the local database; no E2E in part A (no user flow), no new browser proof. None of the ACs needs a paid scrape, a Gemini call, a production read or AWS, and none may use one (batch rule).
- Fixtures are fictional: numbers in the `+62 8xx` range that belong to no one, fictional event names; no real caption, URL, account or phone enters a committed file.

### Previous story intelligence

- **0.57 (done):** `resolveClientIp`, `createContext`, `takeIpBudget`, `ip-limit:` keys and the prune; the web helper `buildTrustedProxyHeaders`. Its review rounds left items for this story: the fixtures without `clientIp`, "one operation, one limit constant", the `unknown` bucket choice (strict), the gateway-IP question. Its remaining findings (second CAS loop, alert not keyed by reason, /48 prefixes, atomic upsert, the `graphql_proxy_secret_unset` log level, prune failure visibility) are **not** this story's: they are carved into child rows of `FIND-261211-23c`.
- **12.4 (done):** `resolveOutboundLink`, the id forms, `evaluateOutboundDestination`, the kill-switch table, the `/go/` route; the refusal this story lifts, and the tests that pin it.
- **12.3 (done):** the public read and `buildEventWithinRetentionCondition` use; its ratchet `registration-options.read.ratchet.test.ts` restricts which web files may read the descriptor (part A adds none).
- **12.8 (review):** the phone rows (`WHATSAPP` for a link, `PHONE` for text, `url = NULL`, label `Register`/`Contact`), `scrubContactData`, the sweep and takedown that delete numbers. This story only reads them; the reveal must still work when the sweep is late (retention in the query).
- **Git:** the branch is stacked on `claude/s-C6b`; recent commits are Story 12.8's review rounds. The convention is `Story X.Y: ...` and `fix(X.Y): ...` messages.

### Latest technical information

No new library. `encodeURIComponent` is the encoding for the `wa.me` `text` parameter; the `wa.me/<number>?text=` form is WhatsApp's documented click-to-chat link (number in international format, digits only, no `+`, no spaces or dashes). A `tel:` URL uses the `+` E.164 form. Not verified in a browser (browser proof comes from CI only; the part B visual and device checks stay "NOT done" unless someone really runs them). Next 15's route handlers are server-only, so `buildTrustedProxyHeaders` (which imports `node:net`) is safe in `/go/` and must not move into a module that client components import.

### Project Structure Notes

- New: `packages/domain/src/events/registration-contact-message.ts` (+ test), `apps/backend/src/lib/registration-contact/{registration-contact-budget,reveal-registration-contact}.ts` (+ tests), `apps/backend/src/lib/client-ip/gateway-address.ts` (+ test), one ratchet test, the graphql-client scan test. Everything else is an update of the files in the table above.
- Variance: the `events` barrel of `packages/domain` is imported by web code, and the new composer is pure and small, so it may live there; the contact detector stays out of it (Story 12.8's boundary).

### References

- [Source: `_bmad-output/planning-artifacts/epics.md` "Story 12.10", "Story 12.11z (merged into Story 12.10)", "Story 0.57"]
- [Source: `_bmad-output/planning-artifacts/epic-readiness/epic-12-readiness.md` G1-3, G1-4, G1-9, G1-10, G3-2, G3-4]
- [Source: `_bmad-output/planning-artifacts/festgrid-architecture-spine.md` AD-55 Rule 3, AD-56, AD-57 Rule 1, AD-7 (including the Story 0.57 and planned-amendment bullets), AD-29]
- [Source: PRD `prd.md` FR131 to FR134 (FR133 privacy amendment), sections 3.16, 4.22, 5 Security]
- [Source: `_bmad-output/implementation-artifacts/deferred-work.md` "slice review of C8 (story 0.57)", "slice review 2 of C8", "code review of story-12.4 part A"; board rows `FIND-261211-23c`, `FIND-261202-nwv`]
- [Source: `_bmad-output/project-rules/security.md` (Outbound links; Client IP and per-IP budgets), `backend-database.md`, `testing.md`; `packages/graphql-select/retention-sql.ts`; `apps/web/src/lib/trusted-proxy-headers.ts`; `apps/backend/src/schema/outbound-links.graphql`; `docs/infrastructure/2-backend.md`]

## Global Rules References

- [x] `_bmad-output/project-context.md` (core, index, "Planned changes in flight: Epic 11 and Epic 12")
- [x] `_bmad-output/project-rules/security.md`, `backend-database.md`, `testing.md` (and `frontend-ui.md` for the two small `apps/web` files)
- [x] `_bmad-output/planning-artifacts/story-content-structure.md`
- [x] Architecture spine AD-55, AD-57, AD-7, AD-29
- [x] Infrastructure docs: `docs/infrastructure/index.md`, `2-backend.md` (`architecture-diagram.md` and `high-level-overview.md`: no change, nothing added)

## Implementation Plan (Rule-Compliant)

- **File Change Plan:**
  - New: `packages/domain/src/events/registration-contact-message.ts` and test; `apps/backend/src/lib/registration-contact/registration-contact-budget.ts`, `reveal-registration-contact.ts` and tests; `apps/backend/src/lib/client-ip/gateway-address.ts` and test; a source-scan ratchet test; the web graphql-client scan test.
  - Updated: `packages/domain/src/events/{select-registration-options,outbound-link-policy,index}.ts` and tests, `docs/badges/domain-coverage.json` if coverage moves; `apps/backend/src/env.ts` (+ test), `schema/{registration-options,outbound-links}.graphql`, `schema/resolvers.ts`, `schema/auth-surface.ratchet.test.ts`, `lib/outbound-links/resolve-outbound-link.ts`, `lib/client-ip/resolve-client-ip.ts`, the pinned tests named in "Behaviour the ACs imply", `src/generated/resolvers-types.ts`; `apps/web/src/features/go/resolve-outbound-link.ts` (+ test), `apps/web/src/app/go/[id]/route.ts` (+ test), `apps/web/src/lib/graphql-client.ts` (comment), `apps/web/src/generated/graphql.ts`; `docs/infrastructure/2-backend.md`, `_bmad-output/project-rules/security.md`, PRD and spine status text.
  - Not touched: any `.graphql` document under `apps/web/src`, `apps/infrastructure` (no CDK change), `packages/database` (no migration), extraction code and prompts, `packages/ui`, `design-artifacts/`, `epics.md`, `project-context.md`, Story 12.5a, 12.4a, 12.6, any local slice, the batch decisions file.
- **Rule Mapping:** public field declared under AD-7 with a ratchet entry (security.md, AD-7 amendment); one limiter, `takeIpBudget`, key hashed, never a raw IP (Story 0.57 rule); the retention predicate is `buildEventWithinRetentionCondition`, never a second definition (backend-database.md); one number matcher, `carriesPhoneNumber` (backend-database.md "Outbound link policy"); pure reusable logic in `packages/domain` with 100% tests (project-context Code Organization, testing.md); no number, IP or secret in a log, audit row or error (AD-29, security.md); no web document change and no skew exception (batch rule); the repo's own check tooling and a clean-master baseline before claiming green (batch rule); fictional fixtures only, no AWS, no production database, no paid scrape, no Gemini run (batch rule).
- **Verification Plan:** domain c8 gate; the integration matrix of Task 7.1 through the row-count ratchet; the ratchets of Task 7.2; the web tests of Task 7.3; `auth-surface.ratchet.test.ts`; `pnpm --filter web run check:graphql-skew`; `run-check.ts` for lint, types and tests of every touched package; backend failures compared with a baseline on a clean `origin/master`. Not verifiable in a cloud session and stated as such: the gateway source IP, the Vercel visitor-IP header, any browser or device behaviour (CI only).

## Pre-Coding Approval Gate

- [x] Scope confirmation (part A only; the `/go/` ratchet, every UI item and the web `locale` argument are part B; the two message texts; the matcher hardening of AC 6; `el_` links take a slot too; the mutation and result shape; fail closed on a limiter database error)
- [x] Architecture and boundary confirmation (composer in `packages/domain/src/events/`; budget and reveal in `apps/backend`; no CDK change, settings as code defaults; only the decision point of the gateway fallback, no second strategy; `graphql-client.ts` gets no global middleware)
- [x] Testing plan confirmation (the matrix of Task 7.1, the ratchets, the pinned tests that flip on purpose; no browser proof, no live check)
- [x] Explicit human approval state: **APPROVED by the owner on 2026-12-20**, given in a popup of the root session of batch s-C6b-parta and recorded in the batch decisions file (`_bmad-output/specs/ritual-session-orchestrator/decisions/s-C6b-parta.md`, section "Gate approval 2026-12-20"; pipeline commit "gate (approved by the owner)"). The root session and the decider never answer it.
- [x] Gate 1/2/3 prerequisites confirmed done or gap accepted: no prerequisite blocks part A; the open gateway question (AC 7) is escalated and does not block (the decision point ships with today's behaviour); the rollout precondition (proxy secret set on both sides) is the owner's local step 2

## Testing Requirements

- [x] Domain unit tests, 100% (composer, destination builders, hardened matcher, locale pin)
- [x] Backend integration tests (reveal matrix, `resolveOutboundLink` matrix, budget, descriptor message, schema-level calls)
- [x] Source-scan ratchets (number output allow-list, logs, decision point, operation string) and the AD-7 ratchet entry
- [x] Web tests (trust headers on `/go/`, the route, the graphql-client scan) and `check:graphql-skew`
- [x] E2E tests: none in part A (no user flow, no UI)

## Deliverables Checklist

- [x] `composeWhatsAppMessage`, `buildWhatsAppDestination`, `buildPhoneDestination` in `packages/domain`; hardened matcher
- [x] The reveal mutation, its budget, settings and `PUBLIC_ROOT_FIELDS` entry
- [x] `resolveOutboundLink` with the number check lifted together with the budget, `RATE_LIMITED` and the `locale` argument
- [x] `RegistrationOptionDescriptor.whatsAppMessage`
- [x] `resolveGatewayAddress` decision point and the open question in this file
- [x] `/go/` sends the trust headers; graphql-client guard
- [x] Docs, security rule, PRD and spine text; regenerated generated files

## Out of Scope

- **Part B (web, a later batch):** the reveal document and the Copy number / `tel:` / WhatsApp actions, the message preview UI, the page for `RATE_LIMITED`, the `locale` argument in the web `/go/` document, the web handling of a `tel:` destination, exclusion from capture and replay masking (G1-10), and the `/go/` ratchet of old Story 12.11z (the part B story must also name how the post-reveal `tel:` action is allowed, G1-4).
- **Story 12.5a** (the Register call to action, slice C6c), **12.4a**, **12.6**, any local slice (L1, L2, L3, L4, L6, L7), extraction code and prompts, `design-artifacts/` (owner, slice prompt 2026-12-18).
- **The second gateway strategy** (waits for the owner's answer) and the AWS check itself.
- **Carved from `FIND-261211-23c` into child rows** (not built here): the compare-and-swap loop built twice (`prompt-filter-rate-limit-store.ts`), the trust alert not keyed by reason, IPv6 /48 buckets, a single-statement atomic upsert in `takeFixedWindowSlot`, and the `graphql_proxy_secret_unset` log level. The calendar route and any other server-side caller of the shared client stay as they are.
- **Not carved here, to confirm with the owner:** `FIND-261202-nwv` (this story builds its matcher half, AC 6; its block-table audit half belongs to Story 12.4a), `FIND-261206-5pp` and `FIND-261211-5vh` (limiter row growth, prune failure visibility, mixed windows: "revisit with Story 12.10's real limits"); they stay on the board unattached until the owner says they belong to this story.
- A click-log POST (readiness G3-4: none is built in Epic 12).
- Production data and any production read: nothing is backfilled or purged.

## Definition of Done

- [x] AC satisfaction (ACs 1 to 11; AC 12 belongs to part B)
- [x] Required tests passing (new and changed tests pass; backend failures compared with a baseline taken on a clean `origin/master`)
- [x] Lint and type checks passing for touched packages (`packages/domain`, `apps/backend`, `apps/web`)
- [x] `check:graphql-skew` passes with no exception added
- [x] No number, caption, URL, account name, IP or secret in any committed file, log line, PR text or decisions file
- [x] Story status left `in-progress` after the part A review (never `done`: the owner decides)

## Completion Status

- [x] Story created and validated against the checklist (2026-12-20); status `ready-for-dev`.
- [x] Pre-Coding Approval Gate approved by the owner (2026-12-20).
- [x] Part A implemented; all tasks except 8.2 (the owner's answer to the open gateway question, which is not a dev task) are done; status `in-progress` (part B and the open question remain; never `done`).
- [ ] Open question for the owner (gateway source IP) answered: NOT answered, needs AWS.
- Ultimate context engine analysis completed - comprehensive developer guide created.

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5.5 (`bmad-dev-story`, orchestrated batch s-C6b-parta, 2026-12-20).

### Debug Log References

- Full unfiltered `run-check.ts --kind test` first hit the runner's default 1200 s cap (killed, no summary); re-run with `--timeout-ms 3600000` finished in 1468 s, raw log kept outside the repo.
- First run showed `registration-options.read.test.ts` pinning the descriptor's field list; updated on purpose to add `whatsAppMessage` (see Completion Notes).

### Implementation Plan (as built)

- **Domain** (`packages/domain/src/events/`): `registration-contact-message.ts` (closed locale `EN|ID`, `composeWhatsAppMessage`, `buildWhatsAppDestination`, `buildPhoneDestination`); `phone-number-link.ts` gains the linear `stripTrailingDots` and collapses repeated slashes in `carriesPhoneNumber`; `outbound-link-policy.ts` uses `stripTrailingDots`.
- **Budget** (`apps/backend`): `env.ts` two settings (30 per 60, range-checked at load); `lib/registration-contact/registration-contact-budget.ts` (the only file that names the operation `registration-contact`; a limiter database error becomes a generic `SERVICE_UNAVAILABLE` error).
- **Reveal**: `reveal-registration-contact.ts` (id form, option row within retention, kill switch, then the slot) and the public `Mutation.revealRegistrationContact` with its `PUBLIC_ROOT_FIELDS` entry.
- **`resolveOutboundLink`**: signature is now `(id, { clientIp, locale }, deps)`; `WHATSAPP`/`PHONE` destinations are built from `phone_e164` only; a number-carrying option is hidden past retention; the old refusal is replaced by one slot taken after the kill switch and `evaluateOutboundDestination`; third outcome `RATE_LIMITED`; GraphQL gets `locale` (default `ID`).
- **Descriptor**: `whatsAppMessage(locale)` field resolver; the event name rides on the resolver parent (a codegen mapper, `RegistrationOptionDescriptorParent`) and is set for a `WHATSAPP` option with a number only.
- **Gateway**: `lib/client-ip/gateway-address.ts` (`GatewayAddressStrategy` with one member, `GATEWAY_ADDRESS_STRATEGY`, `resolveGatewayAddress`); `resolveClientIp` calls it.
- **Web**: `/go/` passes `request.headers`, `resolve-outbound-link.ts` merges `buildTrustedProxyHeaders`; `graphql-client.ts` comment only plus a source-scan test. No `.graphql` document under `apps/web/src` changed; `check:graphql-skew` passes with 0 exceptions.
- **Docs**: `docs/infrastructure/2-backend.md`, `security.md`, PRD (FR133 and the two sections naming it), spine (AD-55 status, AD-7 bullet).

### Completion Notes List

- **Verification Plan commands actually run** (batch rule: repo tooling, not raw pnpm): `run-check.ts --kind test` unfiltered, `--kind lint` (8/8 tasks), `--kind build` (8/8 tasks), `pnpm --filter web run check:graphql-skew` (passed, 0 accepted exceptions), `node scripts/coverage-badge.mjs --check` (badge current, domain 100% gate passed inside the full run), `sprint-status-comment-check.py` (clean). `packages/domain` and `packages/database` `dist` were rebuilt before the backend tests.
- **Test result and baseline:** the full run ended with 6 backend failures. Four reproduce on a clean tree (stash of all changes, same test files): `returns CAPACITY_EXHAUSTED when capacity unavailable` and `trigger-brightdata-for-target` (the two named in the batch rules), and `the batch row records why a cycle found no targets, and only then` and `scraper lambda daily-batch branch: scheduled cycle vs manual invoke (2026-10-24)` (both in `lambdas/scraper.test.ts`, which also fails other cases on the clean tree; the first compares a date string in a timezone-shifted form). The baseline was a targeted run of those files on the stashed tree, not a full run on a separate clean `origin/master` checkout. The other two failures (`Query.registrationOptions` and its subtest `GraphQL shape...`) were this story's: the descriptor field list is pinned and now includes `whatsAppMessage`; fixed, and the file's tests pass when run alone (the fix came after the full run, so the full suite was not re-run end to end after it).
- **Owner answers applied:** one shared bucket, 30 per hour, env settings, every request one slot; new `RATE_LIMITED` outcome; closed locale argument with preview on the descriptor; `/go/` adopts `buildTrustedProxyHeaders`, the shared `graphql-client` gets none.
- **Where code and the story differ (ACs unchanged):** (1) AC 5 and Task 1.1: Task 1.1 says "strip control characters", AC 5 says a name with control characters is not used; the code follows the AC (generic text). (2) AC 6: percent-encoded path and different case were already handled by the Story 12.8 decoder (`decodeUrlPart`, lower-casing); this story added the doubled slash and the linear dot strip, and pinned all of them with tests. (3) AC 2 retention "in the schedule's zone": the integration test uses schedules without a resolved timezone (UTC) with a fixed clock; the zone handling is `buildPastCutoffDateSql`'s, already covered by Story 12.3's tests, not re-tested with a zoned schedule here. (4) The reveal's database error test and the budget tests use an injected `take`; the real-limiter proof is in `registration-contact-budget.test.ts` and `registration-contact.graphql.test.ts`.
- **Not done, by rule:** the gateway source-IP check (AWS, owner local step; the open question stays in this file); the Vercel visitor-IP header check; any browser or device proof (CI only); part B. Rollout precondition stays the owner's local step 2.
- `architecture-diagram.md` and `high-level-overview.md`: no change (no service, queue, Lambda, scraper, database, hosting provider or major library added; CLAUDE.md section 4).
- No number, IP, caption, URL or account name is in any committed file; fixtures are fictitious (`+62800...`, documentation addresses, `example.test`).
- Status `review` now; the story stays `in-progress` after part A's review (owner, 2026-12-18); part B is open. The pull request must not be opened before the owner says so if pull request 371 is still open, and the branch must merge `origin/master` first (not done here: no push or PR was requested).

### File List

Changed: `_bmad-output/planning-artifacts/festgrid-architecture-spine.md`, `_bmad-output/planning-artifacts/prds/festgrid-prd-2026-07-10-2047/prd.md`, `_bmad-output/project-rules/security.md`, `docs/infrastructure/2-backend.md`, `apps/backend/codegen.ts`, `apps/backend/src/env.ts`, `apps/backend/src/env.test.ts`, `apps/backend/src/generated/resolvers-types.ts`, `apps/backend/src/lib/ai-processor/rehost-post-image.test.ts`, `apps/backend/src/lib/ai-processor/upload-face-blur-thumbnail.test.ts`, `apps/backend/src/lib/client-ip/resolve-client-ip.ts`, `apps/backend/src/lib/events/registration-phones.test.ts`, `apps/backend/src/lib/graphql-mappers.ts`, `apps/backend/src/lib/outbound-links/resolve-outbound-link.ts`, `apps/backend/src/lib/rate-limit/ip-budget.ts`, `apps/backend/src/schema/auth-surface.ratchet.test.ts`, `apps/backend/src/schema/outbound-links.graphql`, `apps/backend/src/schema/outbound-links.resolve.test.ts`, `apps/backend/src/schema/registration-options.graphql`, `apps/backend/src/schema/registration-options.graphql.test.ts`, `apps/backend/src/schema/registration-options.read.test.ts`, `apps/backend/src/schema/resolvers.ts`, `apps/web/src/app/go/[id]/route.ts`, `apps/web/src/app/go/[id]/route.test.ts`, `apps/web/src/features/go/resolve-outbound-link.ts`, `apps/web/src/features/go/resolve-outbound-link.test.ts`, `apps/web/src/generated/graphql.ts`, `apps/web/src/lib/graphql-client.ts`, `packages/domain/src/events/index.ts`, `packages/domain/src/events/outbound-link-policy.ts`, `packages/domain/src/events/outbound-link-policy.test.ts`, `packages/domain/src/events/phone-number-link.ts`, this story file, `_bmad-output/implementation-artifacts/sprint-status.yaml` (status row, already `in-progress`).

New: `packages/domain/src/events/registration-contact-message.ts` and `.test.ts`; `apps/backend/src/lib/registration-contact/registration-contact-budget.ts`, `.test.ts`, `reveal-registration-contact.ts`, `.test.ts`, `registration-contact.ratchet.test.ts`; `apps/backend/src/lib/client-ip/gateway-address.ts` and `.test.ts`; `apps/backend/src/lib/test-support/registration-contact-budget-cleanup.ts`; `apps/backend/src/schema/registration-contact.graphql.test.ts`; `apps/web/src/lib/graphql-client.no-global-trust-headers.test.ts`.

### Change Log

- 2026-12-20: story created (`bmad-create-story`, batch s-C6b-parta).
- 2026-12-20: Part A implemented (`bmad-dev-story`): reveal mutation, shared per-IP budget, `resolveOutboundLink` number check lifted together with the budget (`RATE_LIMITED`, `locale`), `whatsAppMessage` preview, hardened matcher, gateway decision point, `/go/` trust headers, docs and rules. Status set to `review` for part A's code review; per the owner it is `in-progress` again after that review (part B open).
- 2026-12-21: code review of part A (`bmad-code-review`): 8 patches applied (owner: apply every patch, this round only), 7 deferred (FIND-261220-x9l). Status stays `in-progress` (part B open; never `done`).

### Review Findings

Code review of part A (2026-12-20, range `212973d..821e8fc`; layers: Blind Hunter, Edge Case Hunter, Acceptance Auditor; none failed). 0 decision-needed (1 resolved to patch), 8 patch, 7 defer, 8 dismissed.

- [x] [Review][Patch] (was decision; owner chose "Skip the API for HEAD/prefetch", popup of the root session, 2026-12-21) `/go/` answers HEAD and `Sec-Purpose: prefetch` requests without calling the API, so only a real GET spends a budget slot; add a test [apps/web/src/app/go/[id]/route.ts:31]
- [x] [Review][Patch] `revealRegistrationContact` checks only the LINK kill switch; a HOST block on `wa.me` stops `/go/` but the number is still revealed. Load the HOST blocks and refuse when the WHATSAPP option's destination host is blocked [apps/backend/src/lib/registration-contact/reveal-registration-contact.ts:58]
- [x] [Review][Patch] The `/go/` retention gate is keyed on `phone_e164 IS NULL`, so a `LINK` option whose own URL is a number host (for example `wa.me`) with no stored number is served past event end + 1 day; key the gate on whether the destination carries a number, or document the exception [apps/backend/src/lib/outbound-links/resolve-outbound-link.ts:69]
- [x] [Review][Patch] `revealRegistrationContact` returns `phone_e164` without the E.164 check that `buildWhatsAppDestination` and `buildPhoneDestination` apply, so a malformed stored number is revealed and spends a slot while `/go/` refuses the same row [apps/backend/src/lib/registration-contact/reveal-registration-contact.ts:54]
- [x] [Review][Patch] Event-name sanitizer: `CONTROL_CHARACTER` is `\p{Cc}` only, so bidi and format characters (U+202E, U+200B, U+2066) reach the outbound message; use `[\p{Cc}\p{Cf}]` [packages/domain/src/events/registration-contact-message.ts:25]
- [x] [Review][Patch] Event-name sanitizer tests control characters before collapsing whitespace, so a name with `\n` or `\t` drops to the generic text instead of being collapsed; collapse first, then test (and fix the test that pins it) [packages/domain/src/events/registration-contact-message.ts:31]
- [x] [Review][Patch] The "no number-carrying REDIRECT without a slot" property test recognises a number URL by a literal `tel:`/`wa.me` regex, not by `destinationCarriesPhoneNumber`, so `m.wa.me` or `web.whatsapp.com` would not be flagged [apps/backend/src/schema/outbound-links.resolve.test.ts]
- [x] [Review][Patch] Vacuous assertion `assert.ok(first === true || first === false)` in the budget test, and the unknown-bucket test proves only that the second call is refused [apps/backend/src/lib/registration-contact/registration-contact-budget.test.ts]
- [x] [Review][Defer] `/go/` always sends the default locale `ID`, so an English visitor previews English and sends Indonesian until part B passes `locale` (a web document change is out of part A by the owner's rule) — deferred to part B
- [x] [Review][Defer] The web client maps `RATE_LIMITED` to the 503 shape failure; a rate-limited visitor sees the outage page (pinned on purpose by `route.test.ts`; part A may not change the web document) — deferred to part B
- [x] [Review][Defer] A `null` or gateway/CloudFront client IP puts visitors in one shared bucket (30 per hour for the site); already the open owner question about `event.requestContext.identity.sourceIp` in this story file — deferred, owner's local AWS check
- [x] [Review][Defer] The `phoneE164` output allow-list holds four files (AC 10 names three: `registration-options.ts` is added for dedupe comparison) and the scan matches only the literal `phoneE164: registrationOptions.phoneE164`; the log-safety scans stop at the first `;`/`)` and match only `error.message`/`String(error)` — deferred, ratchet hardening
- [x] [Review][Defer] Circular import between `gateway-address.ts` and `resolve-client-ip.ts` (works today, may trip when the second gateway strategy is added) — deferred to the story that adds the second strategy
- [x] [Review][Defer] `REGISTRATION_CONTACT_BUDGET_*` env vars carry `eslint-disable turbo/no-undeclared-env-vars` and no `turbo.json` entry was seen (not verified) — deferred, check turbo env declarations
- [x] [Review][Defer] `phone-number-link.ts` hardened matcher decodes once (`%252Fsend` may escape) and short-link hubs (`wa.link`, `bit.ly`) are not matched — deferred, needs confirmation; pre-existing matcher scope
