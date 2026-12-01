# Decisions for slice C5, part 1 (Epic 12 readiness check)

Handed to every child of the batch with `--decisions <this file>`. A child applies what is written
here without asking, and asks about everything else.

## For every story in this batch

- Scope: run `bmad-epic-readiness-check` for Epic 12 (Registration, CTA bar and prices) and nothing else. Do not create, draft or implement any story file. New prerequisite stories and AC corrections go into the readiness report and `epics.md` as the skill defines. (owner, 2026-12-01)
- Never merge; the owner approves every merge (a merge to master deploys production). Do not push; the orchestrator session pushes and opens the pull request. (owner, 2026-12-01)
- No production database, no AWS, no writer credential, no Gemini calls on real posts. (owner, 2026-12-01)
- No real captions, names or phone numbers in any file. Stage named files only. (owner, 2026-12-01)
- No change to the extraction prompt or response schema can ship (Story 11.2, the replay gate, is not built). A readiness finding that needs such a change is reported as blocked on 11.2, not scheduled for earlier. (owner, 2026-12-01)
- Deploy order: a merge to master publishes the web app (Vercel) about 2.5 to 3 minutes before the API (AWS); PR #293 on 2026-12-01 had a 2m41s window. GraphQL rejects a whole document that names an unknown field. For every Epic 12 story that changes both the schema and the web queries, the report must say how it must be split so that no deployed web query names a field the API does not serve yet, or reads a field the API has already removed. Story 12.4 is the clear case: `queries.graphql` and `corrections.graphql` (apps/web/src/features/events) and `moderation/reextract.graphql` read `links { url label }`, and its AC removes `url` from the public `Event.links`. (owner, 2026-12-01)
- Where `/go/` runs (a web route or the API Lambda) stays deferred to Story 12.4 (AD-57); the readiness report does not decide it. A new AWS secret for the keyed hash is a local step, not a cloud step. (owner, 2026-12-01)
- Epic 11 stories already built: 11.1, 11.3 (new columns, including `events.price_tiers`), 11.5, 11.9, 11.19, 11.22, and Story 0.55 (active-event selector and data-script harness; the owner names it as a candidate for Story 12.9). Not built: 11.2. The "Planned changes in flight" block in `project-context.md` still says none of this is built; that is known, and the readiness check reports against the code, not against that block. (owner, 2026-12-01)
- Epic 11 readiness correction G1-1 (GraphQL fields for the new columns) touches Story 12.7; carry it into the Epic 12 findings. (owner, 2026-12-01)
- Everything above that reads "built" or "not built" is the owner's account and is to be verified against the code, not trusted. A disagreement is a finding. (owner, 2026-12-01)

## Owner answers to the Epic 12 readiness report (owner, 2026-12-01)

Given after the first readiness run. Applied to the report, `epics.md` and `sprint-status.yaml` in the same pull request (#295).

- Q1: keep Story 0.56 and run it before 12.1. CI cannot tell whether the API is deployed; the web pull request still waits for a green `deploy-infrastructure`.
- Q2: Story 0.57 stays in Epic 0. A missing or wrong proxy secret puts all browser visitors in the proxy's IP bucket, so it must be logged and alerted.
- Q3: a lettered story 12.4a for the moderator page; it does not block 12.5.
- Q4: do not exempt `contactInfo` entirely. Official office numbers stay; a number detected as a registration phone is removed from it (FR133).
- Q5: a domain rule in code in 12.1, recorded as an AC change to "caption links". The rule applies to every link in `events.links`, which holds caption and image links (prompt rule 5b): a link whose URL is in the caption is source CAPTION, otherwise IMAGE with low_confidence. A `wa.me` link carries a phone number: never stored as type `LINK`.
- Q6: no change to Story 4.10's three-state rule. The dialog fix is: links disabled until the gated read succeeds, then remount; tests for paths (a) and (b).
- 12.4 checks whether a `next.config` rewrite to the API can carry the Story 0.57 proxy secret; if not, 12.10's per-IP budget on `/go/` does not see the visitor's IP.
- The web half of 12.1 (`reextract.graphql` and the preview UI) is lettered story 12.1a, so 12.1 is API only. "API only" means no `.graphql` document and no UI file under `apps/web` changes; the regenerated, committed `apps/web/src/generated/graphql.ts` is allowed.
