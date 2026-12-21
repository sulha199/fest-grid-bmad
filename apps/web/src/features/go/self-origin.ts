/**
 * The origin the `/go/` route fetches its own first-party pages from (the unavailable, rate-limited and call pages), Story 12.10 part B, review
 * round 2. It is NEVER a value of the request (`request.nextUrl.origin`, `Host`, `X-Forwarded-Host`): a forged Host would send the signed call
 * header (the number in clear digits plus its HMAC) to another host and serve that host's HTML under the first-party address.
 *
 * Order: the server setting `GO_SELF_ORIGIN` (an absolute origin, https or localhost); on Vercel the production domain
 * `VERCEL_PROJECT_PRODUCTION_URL` (only when `VERCEL_ENV` is `production`), then the deployment host `VERCEL_URL` (both set by the platform,
 * never by the visitor); outside production a local development origin. Anything else is `null`: the caller then serves its built-in document and
 * never makes the fetch.
 */
export function resolveGoSelfOrigin(env: Record<string, string | undefined> = process.env): string | null {
  const candidates: Array<string | undefined> = [
    env.GO_SELF_ORIGIN,
    env.VERCEL_ENV === 'production' && env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${env.VERCEL_PROJECT_PRODUCTION_URL}` : undefined,
    env.VERCEL_URL ? `https://${env.VERCEL_URL}` : undefined,
    env.NODE_ENV !== 'production' ? `http://localhost:${env.PORT ?? '3000'}` : undefined,
  ];
  for (const candidate of candidates) {
    const origin = toSafeOrigin(candidate);
    if (origin !== null) {
      return origin;
    }
  }
  return null;
}

function toSafeOrigin(value: string | undefined): string | null {
  if (value === undefined || value === '') {
    return null;
  }
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return null;
  }
  const local = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
  if (parsed.protocol !== 'https:' && !(local && parsed.protocol === 'http:')) {
    return null;
  }
  if (parsed.username !== '' || parsed.password !== '') {
    return null;
  }
  return parsed.origin;
}
