import { LINK_HUB_HOSTS, LINK_SHORTENER_HOSTS } from './classify-destination-host.js';
import { destinationCarriesPhoneNumber, toComparableHost } from './outbound-link-policy.js';
import { isHostOrSubdomain } from './select-registration-options.js';

/**
 * The allow list of the warning step of `/go/` (Story 12.10 part B, AD-57 Rule 1, PRD FR132, owner answers 14, 15 and 16, 2026-12-21).
 * A link whose host is not on this list is not refused: the visitor sees a first-party warning page and chooses to continue or not.
 *
 * THE LIST IS PROVISIONAL (owner answer 14): small, only the exact domains of ticketing platforms already named in
 * `REGISTRATION_PLATFORM_HINTS`. The owner approves the final list after counting the hosts of the stored links (an owner local step on the
 * production database, never run by an agent). Adding a host removes a warning for visitors, so every entry has a reason and a story and a
 * test pins the number of entries: growth shows in the diff and is the owner's decision. Removing an entry is free.
 *
 * Matching (owner answer 15): the comparable host (lower case, no `www.`, no trailing dot) must EQUAL an entry; a subdomain matches only when
 * the entry says `subdomains: true` with a reason (a platform that lets anyone host a page on a subdomain is never a wildcard entry). Link
 * shorteners and link hubs are never listed. The path never matters: "listed" means "known", not "checked" or "safe".
 */
export const OUTBOUND_ALLOW_LIST_IS_PROVISIONAL = true;

export interface OutboundAllowedHost {
  /** Lower-case, no `www.`, no trailing dot, only `[a-z0-9.-]`. */
  host: string;
  reason: string;
  story: string;
  /** Always true while `OUTBOUND_ALLOW_LIST_IS_PROVISIONAL` is true. */
  provisional: true;
  /** A subdomain also matches. Needs a reason in `reason`; the provisional list uses none. */
  subdomains?: true;
}

const PROVISIONAL_REASON = 'A ticketing platform named in REGISTRATION_PLATFORM_HINTS; exact domain only; provisional until the owner counts the stored hosts.';
const STORY = '12.10';

function entry(host: string): OutboundAllowedHost {
  return { host, reason: PROVISIONAL_REASON, story: STORY, provisional: true };
}

export const OUTBOUND_ALLOWED_HOSTS: readonly OutboundAllowedHost[] = [
  entry('eventbrite.com'),
  entry('tiket.com'),
  entry('loket.com'),
  entry('kiostix.com'),
  entry('lu.ma'),
  entry('meetup.com'),
  entry('peatix.com'),
  entry('ticketmaster.com'),
];

export type OutboundHostClass = 'LISTED' | 'UNLISTED' | 'NUMBER';

function matchesEntry(host: string, allowed: OutboundAllowedHost): boolean {
  return allowed.subdomains === true ? isHostOrSubdomain(host, allowed.host) : host === allowed.host;
}

/**
 * Classifies the destination URL of an `https:` answer for the warning step. `NUMBER` (a destination that carries a phone number) is decided by
 * `destinationCarriesPhoneNumber` and never by the list; an `https:` URL that does not parse, has another scheme or has no host is `UNLISTED`.
 * Pure: no network call. The `list` argument exists so a test can exercise the `subdomains: true` rule, which no provisional entry uses.
 */
export function classifyOutboundHost(url: string, list: readonly OutboundAllowedHost[] = OUTBOUND_ALLOWED_HOSTS): OutboundHostClass {
  if (destinationCarriesPhoneNumber(url)) {
    return 'NUMBER';
  }
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return 'UNLISTED';
  }
  if (parsed.protocol !== 'https:') {
    return 'UNLISTED';
  }
  const host = toComparableHost(parsed.hostname);
  if (host === '' || LINK_SHORTENER_HOSTS.some((c) => isHostOrSubdomain(host, c)) || LINK_HUB_HOSTS.some((c) => isHostOrSubdomain(host, c))) {
    return 'UNLISTED';
  }
  return list.some((allowed) => matchesEntry(host, allowed)) ? 'LISTED' : 'UNLISTED';
}
