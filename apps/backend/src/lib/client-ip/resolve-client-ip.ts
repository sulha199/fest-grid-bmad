import { isIP } from 'node:net';
import { timingSafeEqual } from 'node:crypto';
import { GATEWAY_ADDRESS_STRATEGY, resolveGatewayAddress } from './gateway-address.js';

/**
 * The visitor IP of a request, resolved once in `createContext` (Story 0.57, AD-7). The web proxy forwards the IP it saw plus a shared
 * secret; the API trusts the forwarded IP only when the secret matches, otherwise it uses the API Gateway source IP. Pure: no I/O.
 */

export const CLIENT_IP_HEADER = 'x-festgrid-client-ip';
export const PROXY_SECRET_HEADER = 'x-festgrid-proxy-secret';
/** The shortest proxy secret accepted; the CDK-generated value has 48 characters. */
export const MIN_PROXY_SECRET_LENGTH = 32;
const MAX_IP_TEXT_LENGTH = 45;

export type ClientIpSource = 'proxy' | 'gateway' | 'none';
export type ClientIp = { address: string | null; source: ClientIpSource };
export type ProxyTrustProblem =
  | 'server_secret_unconfigured' // the API has no (or a short) proxy secret but the request claims to come from the proxy
  | 'secret_missing' // x-festgrid-client-ip present, x-festgrid-proxy-secret absent or empty
  | 'secret_wrong' // the secret differs
  | 'forwarded_ip_invalid'; // the secret matched but the IP header is absent or not an IP address

export type ResolvedClientIp = { clientIp: ClientIp; trustProblem: ProxyTrustProblem | null };

function expandIpv6(address: string): string[] | null {
  let text = address;
  const lastColon = text.lastIndexOf(':');
  const tail = text.slice(lastColon + 1);
  if (tail.includes('.')) {
    const parts = tail.split('.').map(Number);
    if (parts.length !== 4 || parts.some((p) => !Number.isInteger(p) || p < 0 || p > 255)) return null;
    const high = ((parts[0] << 8) | parts[1]).toString(16);
    const low = ((parts[2] << 8) | parts[3]).toString(16);
    text = `${text.slice(0, lastColon + 1)}${high}:${low}`;
  }
  const halves = text.split('::');
  if (halves.length > 2) return null;
  const head = halves[0] === '' ? [] : halves[0].split(':');
  const rest = halves.length === 2 ? (halves[1] === '' ? [] : halves[1].split(':')) : [];
  let groups: string[];
  if (halves.length === 2) {
    const missing = 8 - head.length - rest.length;
    if (missing < 1) return null;
    groups = [...head, ...Array<string>(missing).fill('0'), ...rest];
  } else {
    groups = head;
  }
  if (groups.length !== 8 || groups.some((g) => !/^[0-9a-fA-F]{1,4}$/.test(g))) return null;
  return groups.map((g) => g.toLowerCase().padStart(4, '0'));
}

/** An IPv6 address as eight 4-digit lower-case groups, or `null` when it is not one. */
export function expandedIpv6Groups(address: string): string[] | null {
  return isIP(address) === 6 ? expandIpv6(address) : null;
}

/**
 * Canonical text of an IP address, or `null` when the value is not an IP: trimmed, at most 45 characters, no zone id, an IPv4-mapped IPv6
 * becomes its IPv4 form, other IPv6 is lower-cased and fully expanded.
 */
export function normalizeIp(value: string | null | undefined): string | null {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (text.length === 0 || text.length > MAX_IP_TEXT_LENGTH || text.includes('%')) return null;
  const family = isIP(text);
  if (family === 4) return text;
  if (family !== 6) return null;
  const groups = expandIpv6(text);
  if (!groups) return null;
  if (groups.slice(0, 5).every((g) => g === '0000') && groups[5] === 'ffff') {
    const high = parseInt(groups[6], 16);
    const low = parseInt(groups[7], 16);
    return `${high >> 8}.${high & 255}.${low >> 8}.${low & 255}`;
  }
  return groups.join(':');
}

function secretsEqual(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function resolveClientIp(input: {
  headers: Headers;
  sourceIp: string | null | undefined;
  proxySecret: string | undefined;
}): ResolvedClientIp {
  const gatewayAddress = resolveGatewayAddress({ strategy: GATEWAY_ADDRESS_STRATEGY, sourceIp: input.sourceIp });
  const gateway: ClientIp = { address: gatewayAddress, source: gatewayAddress ? 'gateway' : 'none' };
  const forwardedIp = input.headers.get(CLIENT_IP_HEADER);
  const givenSecret = input.headers.get(PROXY_SECRET_HEADER);

  if (forwardedIp === null && givenSecret === null) return { clientIp: gateway, trustProblem: null };
  const fallback = (trustProblem: ProxyTrustProblem): ResolvedClientIp => ({ clientIp: gateway, trustProblem });

  if (input.proxySecret === undefined || input.proxySecret.length < MIN_PROXY_SECRET_LENGTH) return fallback('server_secret_unconfigured');
  if (givenSecret === null || givenSecret === '') return fallback('secret_missing');
  if (!secretsEqual(givenSecret, input.proxySecret)) return fallback('secret_wrong');

  const address = normalizeIp(forwardedIp);
  if (!address) return fallback('forwarded_ip_invalid');
  return { clientIp: { address, source: 'proxy' }, trustProblem: null };
}
