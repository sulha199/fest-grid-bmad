/** Names shared by the sign-in popup (browser) and `/auth/callback` (server); no browser or server API is imported here. */

export const AUTH_MODE_COOKIE = 'fg_auth_mode';
export const AUTH_NEXT_COOKIE = 'fg_auth_next';
export const AUTH_CHANNEL = 'festgrid-auth';

/** A same-site path (`/events?x=1`) that a callback may send the browser to; anything else (`//host`, `https://…`, backslashes) is refused. */
export function isSafeNextPath(path: string | null | undefined): path is string {
  if (!path || path.length > 2000) return false;
  if (!path.startsWith('/') || path.startsWith('//')) return false;
  // eslint-disable-next-line no-control-regex
  return !/[\\\u0000-\u001f]/.test(path);
}
