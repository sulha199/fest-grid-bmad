---
backlog_id: BUG-261204-h1g
title: "Widget frame-ancestors never active: the middleware sits in a file Next does not load"
captured: 2026-12-04
---

# BUG-261204-h1g: widget frame-ancestors never active

## Capture

Found while planning part B of Story 12.4; production headers checked on 2026-12-04 (read-only requests).

Story 6.7a (dynamic `frame-ancestors` for `/widget/{id}`, PRD 3.13, NFR31) put its logic in `apps/web/middleware.ts` (commit
`9d0c6d45`). The app lives under `apps/web/src`, so Next loads only `apps/web/src/middleware.ts`, added the same day for i18n
(`5b420547`); the part B plan of Story 12.4 confirmed that the build's middleware manifest lists only the `src` file. From the git
history and the folder layout, the 6.7a logic has most likely never run. No test imports either file against the widget route.
Stories 6.6a, 6.7 and 6.7a are still `review` in `sprint-status.yaml`.

## Production check

| Request | `Content-Security-Policy` / `X-Frame-Options` |
|---|---|
| Widget page, `Referer` of another site | none |
| Widget page, no `Referer` | none |
| Home and widget settings pages | none |
| Event detail page (control) | CSP from `next.config.ts`, without `frame-ancestors` |

## Impact

- Any site can frame a widget; the authorised-domain list of a widget is not enforced.
- Every other page can be framed too (6.7a never covered them). Clickjacking of a signed-in action from another site is limited
  because the Supabase session cookies default to `SameSite=Lax`; this was not tested in a browser.

## Do not simply move the old file

- It reads `NEXT_PUBLIC_GRAPHQL_ENDPOINT`, which nothing else in the repo uses or declares (the Vercel project settings were not
  checked). Without it the call goes to `localhost`, fails, and the header becomes `frame-ancestors 'none'`: every embed breaks.
- Enforcing also blocks any existing widget that has no registered embed domain, even when the call works.

## Fix outline

1. Move the logic into `apps/web/src/middleware.ts` (keep next-intl routing and the event-detail `Link` hints), call the API through
   `BACKEND_GRAPHQL_URL`, and delete the dead `apps/web/middleware.ts`.
2. Test the middleware that Next really loads, including the matcher.
3. Before enabling it, register the embed domains of widgets that are in use.
4. Give non-widget pages `frame-ancestors 'self'` (the event detail route already sets a CSP header in `next.config.ts`).

## Related

- Story 12.4 part B edits the matcher of `src/middleware.ts` and leaves the dead file alone; its plan records the file as a deferred
  item, which should point at this row instead of opening a second one.
- BUG-066: the widget page never applies the widget's saved filters.
