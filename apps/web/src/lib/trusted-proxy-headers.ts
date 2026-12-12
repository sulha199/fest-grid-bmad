import { isIP } from 'node:net';

/**
 * The headers a server-side caller sends to the API so it can trust the visitor IP (Story 0.57, AD-7). The API decides trust: it accepts the
 * forwarded IP only when the secret matches. Server-only: `GRAPHQL_PROXY_SECRET` is never `NEXT_PUBLIC_`.
 * The names mirror `apps/backend/src/lib/client-ip/resolve-client-ip.ts`; a test in each package pins the literal.
 */
export const CLIENT_IP_HEADER = 'x-festgrid-client-ip';
export const PROXY_SECRET_HEADER = 'x-festgrid-proxy-secret';
/** The shortest proxy secret the API accepts (`MIN_PROXY_SECRET_LENGTH` in `apps/backend/src/lib/client-ip/resolve-client-ip.ts`); a test in each package pins the literal. */
export const MIN_PROXY_SECRET_LENGTH = 32;

// On Vercel the platform sets these and overwrites a client-supplied value, so they are the safe source; a value the browser sent as
// `x-festgrid-*` is never read. `x-forwarded-for` is deliberately not read: off Vercel its first entry is client-controlled (owner, 2026-12-06).
// Off Vercel (local, self-host, another proxy in front) the two headers are client-controlled too, so they are read only when `VERCEL` is set.
// Each candidate must be a valid IP (`isIP`) without a zone id (`%`, which the API's `normalizeIp` rejects), otherwise the next header is
// tried: a garbage value must not hide a valid one, and the two sides must accept the same values.
function visitorIpFrom(headers: Headers): string | null {
  if (!process.env.VERCEL) return null;
  for (const name of ['x-vercel-forwarded-for', 'x-real-ip']) {
    const candidate = headers.get(name)?.split(',')[0]?.trim();
    if (candidate && !candidate.includes('%') && isIP(candidate) !== 0) return candidate;
  }
  return null;
}

/**
 * The configured proxy secret, trimmed, or `null` when it is unset, empty, shorter than `MIN_PROXY_SECRET_LENGTH` (the API would reject it as
 * `server_secret_unconfigured`, pointing at the wrong side) or not a valid header value (printable ASCII, no space): a bad value (for example
 * pasted with a trailing newline) is treated as unset so it can never make `fetch` reject and break every GraphQL request.
 */
export function readProxySecret(): string | null {
  const secret = process.env.GRAPHQL_PROXY_SECRET?.trim();
  return secret && secret.length >= MIN_PROXY_SECRET_LENGTH && /^[\x21-\x7e]+$/.test(secret) ? secret : null;
}

/** Both headers or neither: no secret configured or no IP found gives `{}` (an IP alone or a secret alone would only raise a false trust alert). Never throws. */
export function buildTrustedProxyHeaders(incoming: Headers): Record<string, string> {
  const result: Record<string, string> = {};
  try {
    const ip = visitorIpFrom(incoming);
    const secret = readProxySecret();
    if (ip && secret) {
      result[CLIENT_IP_HEADER] = ip;
      result[PROXY_SECRET_HEADER] = secret;
    }
  } catch {
    return {};
  }
  return result;
}
