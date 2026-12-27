---
epic: 17
swept: true
date: 2026-12-27
stories_covered: ["17.1", "17.2", "17.3", "17.4"]
---

# Epic 17 Readiness Report: Public Launch Readiness

Gate 1 (architecture) and Gate 3 (cross-cutting dependencies) of `story-split-gate.md`, run once for the whole epic. Gate 2 (UI) stays with each story.

Evidence: `master` at `f0dd559`, web batch branch `claude/s-C17-web-preview` at `fb876d8`. Code was read, nothing was run.

## Verdict

- **No new Epic 0 story.**
- **One split is proposed:** 17.1 (API) and 17.1a (web).
- **Three things block the launch plan as written:** 17.1 needs two pull requests (G1-1), the "on by default" value sits in three places (G1-2), and the fallback does not cover a late 17.1 (G1-7).
- The owner approved D1 to D6 on 2026-12-27; `epics.md`, AD-76, `sprint-status.yaml` and the backlog are changed accordingly (see "Applied changes"). No story file is created yet.

## Gate 1: architecture and infrastructure

| # | Finding | Story | Severity | Handling |
| --- | --- | --- | --- | --- |
| G1-1 | 17.1 cannot be one pull request. Vercel deploys a merge at once and the API deploys only after the full `master` run; the check of Story 0.56 (`ci.yml`, "Check web GraphQL documents against the deployed API schema") fails a pull request whose web documents name fields the base schema lacks. | 17.1 | Blocks | Split: API first, then web |
| G1-2 | "Personalization on by default" is in three places: the column default (`packages/database/schema.ts`), `DISCOVERY_SETTINGS_DEFAULTS` (`lib/user-settings/read-discovery-settings.ts`) and `COALESCE(us.personalization_enabled, true)` in the daily run (`lib/discovery/daily-user-rebuild.ts`). Tests pin `true` (`discovery-tables.schema.test.ts`), and backend tests such as `personalization-controls.test.ts` turn it on with no consent. | 17.1 | Blocks | AC: change all three and their tests |
| G1-3 | Setting existing rows to `false` is not enough. Accounts that already used Discovery keep a bucket, `open_days` and `discovered_ids`, which breaks "no opt-in, no record". | 17.1 | In story | AC: the migration also deletes user buckets and clears both |
| G1-4 | Any signed-in user can send `updateUserSettings(personalizationEnabled: true)` with no confirmation. Turning on must require an active consent, written or withdrawn in the same transaction as the setting (`lib/discovery/personalization-controls.ts`). A new input field must be optional in the schema (deploy skew) and enforced in the resolver. The accept mutation's personalization answer must be nullable, so that accepting a new legal version does not overwrite it. | 17.1 | In story | AC. The 15.10 switch then refuses "on" until 17.1a ships (accepted) |
| G1-5 | "Current legal version" has no source. The documents are web files with `lastUpdated`, which changes for small edits; the API cannot read them. | 17.1 | In story | AC: one constant in `packages/domain`, returned by the API and echoed by the web; separate from `lastUpdated` |
| G1-6 | How far the API enforces is not said. "The API decides" (AD-76) is met by a status field; refusing every signed-in write for an account without acceptance is a much larger change. | 17.1 | Owner | Decision D2 |
| G1-7 | The fallback says Terms acceptance "still ships". It cannot if 17.1 is not merged: the server switch covers personalization only. There is also no manual deploy trigger in `ci.yml`, so "redeploy" means re-running the last `master` run or merging something. | 17.1 | Blocks | Decision D4; try the redeploy path before 12-30 |
| G1-8 | After an opt-in the list stays date-ordered until a reload: the discovery query key has no consent state and `staleTime` is `Infinity`. | 17.1a | In story | AC: reset the discovery queries, the pinned list and `getMySettings` after accepting |
| G1-9 | The screen and sign-in race. `LoginPromptProvider` resolves as soon as a session exists and opens the follow-up dialog; a detail page records a view and the time zone is saved on session. | 17.1a | In story | AC: say what waits for acceptance and the order of the two dialogs |
| G1-10 | Confirmed: `extractEventDataFromUrl` needs only a sign-in. For a stored post it uses moderators' keys, which is intended (PRD 3.9.1, amended 2026-12-25), but there is no per-user limit. | 17.3 | Fix before announcement | AC: a per-user cap (`takeFixedWindowSlot` exists); decision D5 |
| G1-11 | The widget `frame-ancestors` fix is not a file move: the old middleware reads an undeclared variable (every embed would be blocked), widgets without a registered domain would break, and the event route already sets a CSP header in `next.config.ts`. | 17.3 | In story | Decision D6 |
| G1-12 | `FIND-021` is already fixed (`packages/domain/src/email/render-template.ts` escapes the HTML part). `FIND-261227-p1c` holds five findings; only the first (a mark survives a reset) is in scope, it is API only, and its dependency is met (PR #508). | 17.3 | AC only | AC correction |
| G1-13 | The Discovery read has no per-IP limiter (it serves the contact reveal and `/go/` only), and the API Gateway usage-plan throttle most likely limits nothing (no method requires an API key; not tested). Each API Lambda holds one pooler connection. No budget alarm was found in the infrastructure code. | 17.4 | In story | AC: drop the limiter note; add the Supabase pooler and AWS to the limits table; test off-peak |

## Gate 3: foundational and cross-cutting dependencies

| # | Finding | Severity | Handling |
| --- | --- | --- | --- |
| G3-1 | The four legal files have four editors: 17.1, 17.2, the web batch and an uncommitted draft on the owner's machine. The web batch's decisions file says the personalization switch "stays off", but the variable has been `true` since 2026-12-27, so the batch is likely to record no legal change although the feature is reachable. | Blocks (by the announcement) | 17.1 owns the legal text; 17.2 edits only its one sentence |
| G3-2 | The consent screen is a new global piece of the app shell, needed by 17.1a only, so no Epic 0 story. It must not cover `/terms`, `/privacy`, `/login`, the widget, `/go/` and the other link pages. Decide what happens when the status query fails. | In story | 17.1a |
| G3-3 | Signed-in end-to-end specs would hit the blocking screen. The fake-auth accounts need `TERMS` consent rows in `packages/database/seed.ts` (and `FIXTURE_COUNTS`). CI leaves the server switch unset, so the optional box is covered by component tests only. | In story | Seed rows in the 17.1 pull request |
| G3-4 | No other gap. The analytics reset helper belongs in `@festgrid/analytics` (17.2); codegen, i18n, dialog, checkbox, limiter and escaping exist. No other epic needs `user_consents` now; its `kind` column allows later use. | None | None |

## Dependencies and parallel work with `s-C17-web`

| Work | Can start now | Waits for | Possible conflicts |
| --- | --- | --- | --- |
| 17.1 API (table, API, migration, seed) | Yes | Nothing | `apps/web/src/generated/graphql.ts` (regenerate), `sprint-status.yaml` |
| 17.1a web (screen, Settings confirmation, flag rule, legal text) | No | The web batch merged, and 17.1 API deployed | The 15.10 switch, `locales/{en,id}.json`, generated types, e2e |
| 17.2 | Yes | Nothing | `auth-session-provider.tsx` (different parts), `packages/analytics/src/index.ts`, privacy documents |
| 17.3 | Yes | Nothing (15.8 and 15.10 API parts are on `master`) | `resolvers.ts` with 17.1 API: merge 17.1 first |
| 17.4 | Yes | Load test: no deploy running | None |

Of Epic 17, only 17.1a waits for the web parts of 15.7 to 15.10. The flag rule (`variant === "test"` in `use-discovery-events.ts` to `!== "control"`) is part of 17.1a, and tests of 15.7 pin the old rule.

The 17.1 API pull request by itself closes the "on by default" window, whether or not the web is ready.

## Applied changes (approved by the owner 2026-12-27)

**New story** (single-story split, lettered suffix):

- **17.1** (keep the key `17-1-require-consent-on-a-screen-after-the-first-sign-in`): the API part. `user_consents` with row level security, the consent status and accept operations, the version constant, the opt-in rule on settings, the three defaults, the migration clean-up, the seed rows. Tier Full.
- **17.1a**, `17-1a-show-the-consent-screen-and-opt-in-on-the-web`: the screen, the sign-in links, the Settings confirmation, the flag rule, the legal text. Tier Full. Depends on 17.1 and the web parts of 15.7 to 15.10. Note: surfaced by Gate 1 of this sweep.

**Acceptance criteria corrections:**

- 17.1 and 17.1a: G1-2 to G1-5, G1-8, G1-9, G3-2, G3-3.
- 17.3: remove the `FIND-021` item (its backlog row stays open until Story 0.i1a, now in `review`, is done), narrow `p1c` to its first finding, replace "check whether" with the per-user cap, apply D6, drop the dependency line.
- 17.4: remove the per-IP limiter note; add the pooler and AWS limits.
- AD-76: rule 4 added (D2, D3).
- New backlog rows: `FIND-261227-s2r` (D2) and `FIND-261227-3mh` (corrections).
- D3: the line in `CLAUDE.md` section 8 is added by Story 17.1, together with the constant it names.

## Owner decisions (approved as recommended, 2026-12-27)

| # | Question | Decision |
| --- | --- | --- |
| D1 | Split 17.1 into an API story and a web story? | Yes |
| D2 | Does the API enforce acceptance? | Personalization: yes. Terms: the screen only at launch, with a backlog row for server-side enforcement |
| D3 | When is a user asked again? | Only when a separate version constant is raised for a material change; add that line to `CLAUDE.md` section 8 |
| D4 | What if 17.1a is not merged on 12-30? | Move the announcement: without it there is no acceptance record |
| D5 | Extraction cap for non-moderators? | 5 per user per 24 hours (untested start value) |
| D6 | Widget `frame-ancestors`? | Now: `frame-ancestors 'self'` on every page but the widget. After launch: the per-widget domain list |
| D7 | Limit event corrections? | 10 per user per 24 hours for non-moderators, in 17.3 (untested start value) |
| D8 | What if the consent status cannot be loaded? | Do not block; check again on the next page load |
| D9 | What if the web batch is not merged on 12-29? | Build 17.1a without the Settings confirmation and the flag rule; server switch off; the announcement does not move |

## Proposed order to 12-31

The web batch time is an estimate. Story 15.7 had run about 4.5 hours at 10:27 UTC on 12-27 with a third review still to come, the web parts of 15.8 to 15.10 were not yet on the branch, and the API parts of this slice took about 3 to 5.5 hours each. A merge during 12-28 is likely if no question waits.

| Date | Work |
| --- | --- |
| 12-27 evening | Owner decisions; create and start 17.1 (API), 17.2 and 17.3 |
| 12-28 | Merge 17.1 and 17.2; merge `s-C17-web`; start 17.1a; 17.4 limits table and load test of the public read |
| 12-29 | Merge 17.1a with the legal text; merge 17.3 |
| 12-30 | Check with a new account on production; measure one personal build; owner checks; go or no-go |
| 12-31 | Announce |

## Owner checks before the announcement

- Google OAuth consent screen is "In production".
- Data collection budget (`FIND-103`), so that events keep arriving.
- The `festdailyapps` mailbox is read: removal and account deletion requests arrive there.
- The legal draft exists only on the owner's machine; 17.1a needs it.

## Outside this epic, worth knowing

A correction by any signed-in user applies to the public event at once (by design, Epic 4). No per-user limit was found, and the old values are not kept (`corrections` stores the new ones only). It is not in Epic 17; a developer audience may try it (`FIND-261227-3mh`).
