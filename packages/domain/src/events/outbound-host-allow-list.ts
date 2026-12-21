import { LINK_HUB_HOSTS, LINK_SHORTENER_HOSTS } from './classify-destination-host.js';
import { destinationCarriesPhoneNumber, toComparableHost } from './outbound-link-policy.js';
import { isHostOrSubdomain } from './select-registration-options.js';

/**
 * The allow list of the warning step of `/go/` (Story 12.10 part B, AD-57 Rule 1, PRD FR132, owner answers 14, 15 and 16, 2026-12-21).
 * A link whose host is not on this list is not refused: the visitor sees a first-party warning page and chooses to continue or not.
 *
 * The list is the owner's (answer 14): exactly seven ticketing hosts, chosen from the counts of the stored links. The owner confirms before
 * the pull request merges that they are the real ticketing sites (an owner local step). Adding a host removes a warning for visitors, so every
 * entry has a reason and a story and a test pins the number of entries: growth shows in the diff and is the owner's decision. Removing an
 * entry is free.
 *
 * Matching (owner answer 15): the comparable host (lower case, no `www.`, no trailing dot) must EQUAL an entry; a subdomain matches only when
 * the entry says `subdomains: true` with a reason (a platform that lets anyone host a page on a subdomain is never a wildcard entry). Link
 * shorteners and link hubs are never listed. The path never matters: "listed" means "known", not "checked" or "safe".
 */
export interface OutboundAllowedHost {
  /** Lower-case, no `www.`, no trailing dot, only `[a-z0-9.-]`. */
  host: string;
  reason: string;
  story: string;
  /** A subdomain also matches. Needs a reason in `reason`; the current list uses none. */
  subdomains?: true;
}

const REASON = 'A ticketing site the owner approved for the allow list (answer 14); exact host only.';
const STORY = '12.10';

function entry(host: string): OutboundAllowedHost {
  return { host, reason: REASON, story: STORY };
}

export const OUTBOUND_ALLOWED_HOSTS: readonly OutboundAllowedHost[] = [
  entry('aftereo.com'),
  entry('artatix.co.id'),
  entry('yesplis.com'),
  entry('goers.co'),
  entry('wootix.id'),
  entry('loket.com'),
  entry('findtix.id'),
];

export type OutboundHostClass = 'LISTED' | 'UNLISTED' | 'NUMBER';

function matchesEntry(host: string, allowed: OutboundAllowedHost): boolean {
  return allowed.subdomains === true ? isHostOrSubdomain(host, allowed.host) : host === allowed.host;
}

/**
 * Classifies the destination URL of an `https:` answer for the warning step. `NUMBER` (a destination that carries a phone number) is decided by
 * `destinationCarriesPhoneNumber` and never by the list; an `https:` URL that does not parse, has another scheme or has no host is `UNLISTED`.
 * Pure: no network call. The `list` argument exists so a test can exercise the `subdomains: true` rule, which no entry uses.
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
