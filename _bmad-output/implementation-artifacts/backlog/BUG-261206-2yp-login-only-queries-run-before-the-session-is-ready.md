---
backlog_id: BUG-261206-2yp
title: "Login-only queries can run before the session is ready: onboarding steps, home AI filter, votes"
captured: 2026-12-06
---

# BUG-261206-2yp: Login-only queries run without waiting for the session

## Capture

Found on 2026-12-06 while fixing BUG-261205-kch (widgets settings page, pull request 314). **Found by reading the code; none of
the cases below was reproduced.**

The mechanism is the one of BUG-261205-kch: a request that needs a login is sent without the `Authorization` header, the backend
answers `UNAUTHENTICATED`, and `apps/web/src/lib/graphql-client.ts` then calls `supabase.auth.signOut()` and shows "Session
expired" (security rule "Force Logout on Auth Failure"). For a signed-in user whose session is still loading, that is a logout.

## Places

| Where | Query | When |
|---|---|---|
| `apps/web/src/features/onboarding/onboarding-api-key-step.tsx` (line 19) | `myApiKeys` | on mount, no session gate |
| `apps/web/src/features/onboarding/onboarding-subscribe-step.tsx` (line 24) | `mySubscriptions` | on mount, no session gate |
| `apps/web/src/features/onboarding/onboarding-notification-step.tsx` (line 31) | `mySettings` | on mount, no session gate |
| `apps/web/src/app/[locale]/home-content.tsx` (events query) | `events` with a within-radius condition | the URL carries an AI filter with a location radius; the query waits only for `timezoneSettled`, which is true while auth loads |
| `apps/web/src/app/[locale]/votes/page.tsx` (line 17) | `myLocations` | "Proximity Weighting" is switched on; no session check, so a signed-out visitor gets "Session expired" |

The wizard route under `apps/web/src/app/[locale]/wizard/` has no session gate of its own either. The backend requires a login
for the four `my...` queries and for a within-radius condition without a user (`apps/backend/src/schema/resolvers.ts`).

## Direction

Gate each query on the session as the other pages do (`enabled: !!session && !isLoading`) and keep the loading state while auth
loads. For the home page, only the filter that needs a login has to wait or be dropped for a signed-out visitor; Discovery itself
stays public. Changing the forced logout in `graphql-client.ts` was offered to the owner for BUG-261205-kch and not chosen.
