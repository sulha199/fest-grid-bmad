import { isHostOrSubdomain } from './select-registration-options.js';

/**
 * What a registration link's destination host tells a visitor (Story 12.3a, AD-55 Rule 3, PRD FR131). `DIRECT` means "not known to hide its
 * target", not "checked": a shortener that is not in the lists below is `DIRECT` until someone adds it.
 */
export const DESTINATION_KINDS = ['DIRECT', 'SHORTENER', 'LINK_HUB'] as const;
export type DestinationKind = (typeof DESTINATION_KINDS)[number];

/** Link shorteners: the address shows nothing about the page behind it. An addition is a one-line change with a test. */
export const LINK_SHORTENER_HOSTS: readonly string[] = [
  'bit.ly',
  's.id',
  'tinyurl.com',
  'twb.nz',
  'is.gd',
  't.ly',
  'cutt.ly',
  'rebrand.ly',
  'rb.gy',
  'shorturl.at',
  'ow.ly'
];

/** Link hubs (a page of links): the address shows the hub, not the page the visitor will reach. An addition is a one-line change with a test. */
export const LINK_HUB_HOSTS: readonly string[] = [
  'linktr.ee',
  'linktree.com',
  'lynk.id',
  'beacons.ai',
  'bio.link',
  'lnk.bio',
  'taplink.cc'
];

/**
 * Classifies the destination host of a registration option, at read time. Pure: no network call, nothing stored, and not a security control
 * (the outbound allow-list and blocklist stay Story 12.4's). A subdomain of a listed host matches on a label boundary (`notbit.ly` does
 * not); the match ignores case, surrounding whitespace and trailing dots. No host, or a host in neither list, is `DIRECT`.
 */
export function classifyDestinationHost(host: string | null | undefined): DestinationKind {
  if (host === null || host === undefined) {
    return 'DIRECT';
  }
  const normalized = host.trim().toLowerCase().replace(/\.+$/, '');
  if (LINK_SHORTENER_HOSTS.some((candidate) => isHostOrSubdomain(normalized, candidate))) {
    return 'SHORTENER';
  }
  if (LINK_HUB_HOSTS.some((candidate) => isHostOrSubdomain(normalized, candidate))) {
    return 'LINK_HUB';
  }
  return 'DIRECT';
}
