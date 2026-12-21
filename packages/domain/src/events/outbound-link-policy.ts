import { stripTrailingDots } from './phone-number-link.js';
import { carriesPhoneNumber, isHostOrSubdomain } from './select-registration-options.js';

/**
 * The outbound link policy of `/go/` (Story 12.4, AD-57 Rule 1, PRD FR132): the pure rules that decide whether a stored destination may be
 * redirected to. The blocklist is an argument, never read here. The HMAC and the database live in `apps/backend`.
 */

export type OutboundDestinationRefusal = 'malformed' | 'userinfo' | 'scheme' | 'no_host' | 'host_blocked';

export type OutboundDestinationVerdict =
  | { allowed: true; url: string }
  | { allowed: false; reason: OutboundDestinationRefusal };

const SCHEME_PREFIX_PATTERN = /^[a-z][a-z0-9+.-]*:\/\//i;

/** (Exported for the allow list of Story 12.10, one copy only.) A host in the form blocklist entries are compared in: lower case (the URL parser does that), no trailing dot, no leading `www.`. */
export function toComparableHost(hostname: string): string {
  const withoutDot = stripTrailingDots(hostname);
  return withoutDot.startsWith('www.') ? withoutDot.slice(4) : withoutDot;
}

/**
 * Whether a destination host is covered by a blocklist entry: equal to it or a subdomain of it, on a label boundary (`badexample.test` and
 * `example.test.evil.test` are not covered by `example.test`). Case, a leading `www.` and a trailing dot of the host are normalised.
 */
export function isHostBlocked(host: string, blockedHosts: readonly string[]): boolean {
  const comparable = toComparableHost(host.toLowerCase());
  return blockedHosts.some((entry) => isHostOrSubdomain(comparable, entry.toLowerCase()));
}

/** What a blocklist entry may contain (owner's local session, 2026-12-03): lower-case letters, digits, dot, hyphen and underscore. */
const BLOCKED_HOST_CHARACTERS = /^[a-z0-9._-]+$/;

/**
 * Turns what a moderator typed (a bare host or a full http(s) URL) into a blocklist entry: lower case, without `www.`, port, path or a
 * trailing dot. `null` for an empty value, userinfo, a value with no dot or a single label, a scheme other than http or https, or anything
 * that does not parse. IP literals are accepted as hosts (blocking one is legitimate). Only `[a-z0-9._-]` hosts are entries, so a wildcard
 * such as `*.example.test` is refused (an entry already covers its subdomains); there is no rule about the position of a hyphen in a label,
 * because the URL parser accepts such hosts in a stored link and refusing them would make that host impossible to block.
 */
export function normalizeBlockedHost(input: string): string | null {
  const trimmed = input.trim();
  if (trimmed === '') {
    return null;
  }
  let parsed: URL;
  try {
    parsed = new URL(SCHEME_PREFIX_PATTERN.test(trimmed) ? trimmed : `https://${trimmed}`);
  } catch {
    return null;
  }
  if ((parsed.protocol !== 'https:' && parsed.protocol !== 'http:') || parsed.username !== '' || parsed.password !== '') {
    return null;
  }
  const host = toComparableHost(parsed.hostname);
  return host.includes('.') && !host.startsWith('.') && BLOCKED_HOST_CHARACTERS.test(host) ? host : null;
}

/**
 * Whether a stored destination URL is on a host that carries a phone number (`wa.me` and its variants, by the one matcher of Story 12.1).
 * A `tel:` URL is a number by definition. A URL that does not parse carries none. `resolveOutboundLink` takes one per-IP budget slot for a destination this matches (Story 12.10).
 */
export function destinationCarriesPhoneNumber(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'tel:') {
      return true;
    }
    return carriesPhoneNumber(toComparableHost(parsed.hostname), parsed.pathname);
  } catch {
    return false;
  }
}

/**
 * Decides one stored destination (AD-57 Rule 1, owner decision B2). Only `https` passes; a stored `http` URL is rewritten to `https` (the
 * scheme only: host, path, query and fragment are unchanged, the default port `:80` disappears with the parse, nothing is probed) and then
 * meets the same blocklist. `tel:` passes the allow-list; the resolver takes a budget slot for it (Story 12.10). Userinfo, every
 * other scheme, an empty host and an unparsable URL are refused.
 */
export function evaluateOutboundDestination(url: string, blockedHosts: readonly string[]): OutboundDestinationVerdict {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { allowed: false, reason: 'malformed' };
  }
  if (parsed.username !== '' || parsed.password !== '') {
    return { allowed: false, reason: 'userinfo' };
  }
  if (parsed.protocol === 'tel:') {
    return { allowed: true, url: parsed.href };
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { allowed: false, reason: 'scheme' };
  }
  if (toComparableHost(parsed.hostname) === '') {
    return { allowed: false, reason: 'no_host' };
  }
  if (isHostBlocked(parsed.hostname, blockedHosts)) {
    return { allowed: false, reason: 'host_blocked' };
  }
  parsed.protocol = 'https:';
  return { allowed: true, url: parsed.href };
}

/** The pure scheme rule of AD-57 Rule 1: `https` (a stored `http` is upgraded) and `tel` pass; nothing is blocked here. */
export function isAllowedDestination(url: string): boolean {
  return evaluateOutboundDestination(url, []).allowed;
}
