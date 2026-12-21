# Decisions for batch s-C6b-parta (Story 12.10 part A: the API half; Story 12.10 part B is a later batch)

Handed to every child of the batch with `--decisions <this file>`. A child applies what is written
here without asking, and asks about everything else. Continues `decisions/s-C6b.md` (slice C6b; Story 12.8 is in pull request 371).

## For every story in this batch

- Never merge by hand; a merge to master deploys production. The owner merges every pull request. Never pass `--merge`. (owner, standing rule)
- No production database, no AWS, no writer credential, no paid scrape, no Gemini run. (owner, standing rule)
- The repository is public: no real captions, post URLs, account or event names, phone numbers, keys, tokens or database URLs in any committed file, PR text or decisions file. Fictional fixtures only; phones in fixtures are fictional too. Phone numbers are personal data (`_bmad-output/project-rules/security.md`). Stage named files only, never a directory. (owner, standing rule)
- Use the repo's own check tooling (`run-check.ts`, `run-act-with-checks.ts`), not raw pnpm. Rebuild `packages/domain` and `packages/database` dist before backend tests. Two backend tests (`returns CAPACITY_EXHAUSTED when capacity unavailable`, `trigger-brightdata-for-target`) failed on a clean Linux master in 2026-12: compare against a baseline taken on a clean `origin/master`; do not claim green without it. (owner, standing rule)
- A violation reported by the first real axe or e2e run is a finding in new code, never a loosened rule, allowance, tolerance, retry, skip or raised baseline. Browser proof comes from CI only. Manual visual checks stay "NOT done" unless someone really ran them. (owner, standing rule)
- Merge `origin/master` into the branch (merge, never rebase) before every push; check that the merge succeeded. A `sprint-status.yaml` conflict on `last_updated` or neighbouring rows: later time, higher status per row; any other conflict goes to the owner. (owner, standing rule)
- Story status in `sprint-status.yaml`: never set `done`; the owner decides. (owner, standing rule)
- Out of scope, never touch: Story 12.5a "Read the registration options and show the register call to action in the bar" (slice C6c), Story 12.4a, Story 12.6, any local slice (L1, L2, L3, L4, L6, L7), extraction code, `design-artifacts/`. (owner, slice prompt 2026-12-18)
- Questions to the owner: the root session has AskUserQuestion and puts each question to the owner in a popup, one at a time. The Pre-Coding Approval Gate is never answered by the root or the decider: the owner approves it, and the approval is recorded in the story file before dev starts. (owner, standing rule)
- Open review patches: NO owner answer exists yet for this batch. After each review round the root asks the owner what happens to the open patches (fix them, or leave as action items) and records the answer here under the story, with its provenance. The decider must not reuse an answer from another batch (slice C6a lesson: "apply every patch" was reused wrongly). (owner, slice prompt 2026-12-18)

## Shared references

- `_bmad-output/planning-artifacts/epics.md`, "Story 12.8: Detect registration phones deterministically, scrub free text and delete them after the event", "Story 12.9 (merged into Story 12.8): Delete registration phones after the event ends (retention sweep)", "Story 12.10: Add WhatsApp and phone actions with a message preview, revealed on action, and the `/go/` ratchet", "Story 12.11z (merged into Story 12.10): Ratchet: the event detail renders organizer or scraped destinations only as `/go/` links"
- `_bmad-output/planning-artifacts/epic-readiness/epic-12-readiness.md` and `epic-11-readiness.md` (carry their corrections into each story)
- PRD `_bmad-output/planning-artifacts/prds/festgrid-prd-2026-07-10-2047/prd.md`: FR133 (privacy amendment, PLANNED), FR131 to FR134, sections 3.16, 3.19, 4.22, 4.23, 5 Security (grep, relevant sections only)
- `_bmad-output/planning-artifacts/festgrid-architecture-spine.md`: AD-55, AD-56, AD-57, AD-7, AD-8, AD-29
- `_bmad-output/project-context.md`, block "Planned changes in flight: Epic 11 and Epic 12 (CC-261124-vjh)", and the area rules in `_bmad-output/project-rules/` (security.md, backend-database.md, testing.md; frontend-ui.md for 12.10)
- `packages/graphql-select/retention-sql.ts` (`buildEventWithinRetentionCondition`: the sweep uses its negation, never a second definition), `apps/web/src/lib/trusted-proxy-headers.ts`, `apps/backend/src/schema/outbound-links.graphql`

## Story 12.10 (Add WhatsApp and phone actions with a message preview, revealed on action, and the /go/ ratchet)

- Starting state (owner, in a popup of the root session, 2026-12-20: "merge 371 setelah hijau, meanwhile lanjut 12.10 A"): this batch is **stacked on branch `claude/s-C6b`** (Story 12.8, pull request 371, not yet merged when this batch starts), because Story 12.10 needs the phone rows and the detector of 12.8. The owner merges pull request 371 after its checks are green. Before the first push and before opening the pull request: `git fetch origin master` and merge `origin/master` (merge, never rebase); once pull request 371 is merged, `origin/master` contains Story 12.8 and the stack resolves itself. If 371 is still open when this batch is done, say so in the pull request text and do not open the pull request before the owner says so.
- Scope: part A only (API): the public reveal mutation with the per-IP budget for WHATSAPP and PHONE options (declared public under AD-7; `PUBLIC_ROOT_FIELDS` entry with reason and source; return type carries no user identifier), lifting the `Query.resolveOutboundLink` UNAVAILABLE check together with the budget and in no other order, and the web proxy's IP forwarding from Story 0.57 if not yet live. No web change that selects a new API field (the skew check `pnpm --filter web run check:graphql-skew` must pass, never add an exception). Exclude the revealed number from capture and mask it in session replay is a part B item. Never log or store the revealed number.
- The dev-stage check of `event.requestContext.identity.sourceIp` on the edge-optimized REST API needs AWS: do not guess it and do not fake it. Build the gateway fallback of `createContext` behind a clearly named decision point, write down the open question in the story file and escalate it; the owner runs the check locally. (owner, slice prompt 2026-12-18)
- Status after review: in-progress (the story stays `in-progress` after part A; part B is open; never `done`). (owner, 2026-12-18)
- Open review patches: NO owner answer yet; after each review round the root asks the owner what happens to the open patches and records the answer here. The decider never reuses an answer from another batch or story.
- Pre-Coding Approval Gate: not approved yet; the owner approves it.

- Process tier Full; absorbs old Story 12.11z. (epics.md Story 12.10)
- Never add a `check:graphql-skew` exception. (owner, slice prompt 2026-12-18)
- "Also must do" (FIND-261211-23c): adopt `buildTrustedProxyHeaders` in `/go/` and the server-side `graphql-client`; the dev-stage check of `event.requestContext.identity.sourceIp` on the edge-optimized REST API needs AWS, which a cloud session lacks: it is escalated to the owner as a local step; do not guess or fake it. (owner, slice prompt 2026-12-18)

### Relayed answer 2026-12-20 (owner)

- Question: Story 12.10 part A needs a per-IP budget for the phone reveal and for /go/ on WhatsApp and phone options. Many Indonesian mobile users share one carrier IP (CGNAT), so a low limit blocks real visitors. Which budget should the story set? (The limiter takes 1 to 10,000 requests per 1 to 1,440 minutes. I would make both numbers environment settings with these defaults, like the system-error alert budget.)
- Answer: One shared bucket, 30 per hour (owner: 'misal 30 per jam', default in env settings; every request, including reopening the same option, uses one slot: /go/ and the reveal are never cached) (owner, popups of the root session, 2026-12-20)
- Request: f4d59346-8812-44cc-b24a-1a143f1db579#1

### Relayed answer 2026-12-20 (owner)

- Question: When a visitor is over the budget, what should the API answer? Today Query.resolveOutboundLink only has REDIRECT and UNAVAILABLE, and UNAVAILABLE never says why. An old web build that gets an outcome it does not know shows the 503 page.
- Answer: New RATE_LIMITED outcome (owner, popup of the root session, 2026-12-20)
- Request: f4d59346-8812-44cc-b24a-1a143f1db579#2

### Relayed answer 2026-12-20 (owner)

- Question: The WhatsApp message text is composed on the server (epic text and readiness G1-4: the client never passes text through /go/). The visitor must also see that text in a preview before WhatsApp opens, and the preview must equal what /go/ puts in the wa.me link. How should the language and the preview work?
- Answer: Closed locale argument, preview on the descriptor (owner, popup of the root session, 2026-12-20)
- Request: f4d59346-8812-44cc-b24a-1a143f1db579#3

### Relayed answer 2026-12-20 (owner)

- Question: The epic says to adopt buildTrustedProxyHeaders in /go/ and in the server-side graphql-client. /go/ is easy (its server-to-server call gains the two headers). The shared graphql-client is a module-level singleton; to send the visitor's headers on the server it would have to call next/headers headers() per request, which makes every server-rendered page that uses it fully dynamic (it turns off static and ISR caching). No server-side call reaches a budgeted field today. What should part A do?
- Answer: /go/ now, graphql-client as opt-in helper (owner, popup of the root session, 2026-12-20, after a plain-language comparison with the global middleware)
- Request: f4d59346-8812-44cc-b24a-1a143f1db579#4

### Gate approval 2026-12-20

- Pre-Coding Approval Gate: approved by the owner on 2026-12-20.

### Relayed answer 2026-12-21 (owner)

- Question: Story 12.10 part A review: the /go/ route (apps/web/src/app/go/[id]/route.ts) takes one slot of the shared 30-per-hour per-IP budget for every request to a WhatsApp or phone link, as you decided. Next derives HEAD from GET, and link previewers, chat unfurls and browser prefetches also call it, so a bot or preview can use up a real visitor's slots before they click. What should /go/ do with HEAD and prefetch requests? (No post or event URLs are involved in this finding.)
- Answer: Skip the API for HEAD/prefetch (Recommended) (owner, popup of the root session, 2026-12-21)
- Request: a4f1847a-7c72-4288-adc7-6334fd168c46

### Relayed answer 2026-12-21 (owner)

- Question: Story 12.10 part A code review is done: 8 open patches (all in the story file under Review Findings, none touch post data): (1) /go/ answers HEAD and prefetch without an API call (your choice); (2) reveal also honours a HOST block on wa.me; (3) /go/ retention gate keyed on whether the destination carries a number, not on phone_e164 IS NULL; (4) reveal checks E.164 before returning a number; (5) event-name sanitizer also rejects bidi/format characters; (6) sanitizer collapses whitespace before the control-character test; (7) property test uses destinationCarriesPhoneNumber; (8) remove a vacuous assertion in the budget test. Also 7 items deferred (backlog FIND-261220-x9l) and 8 dismissed. What happens to the open patches?
- Answer: Apply every patch (owner, popup of the root session, 2026-12-21; this review round only)
- Request: d88d604f-ca84-48fe-aff9-abffb352af8c

### Closing of Story 12.10 part A

- Pull request 373 was opened on the owner's word ("Buka PR part A", popup of the root session, 2026-12-21). Part B runs as batch `s-C6b-partb` only after the owner has merged pull request 373 and its `deploy-infrastructure` job is green. Status pull request 372 (the early `in-progress` claim) was still open and conflicting when 373 was opened: the owner handles it.
