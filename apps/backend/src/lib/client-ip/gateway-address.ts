import { normalizeIp } from './resolve-client-ip.js';

/**
 * The one decision point for the API Gateway address used as the client IP fallback (Story 12.10 AC 7, FIND-261211-23c). `createContext`
 * hands `event.requestContext.identity.sourceIp` to `resolveClientIp`, which reaches it only through `resolveGatewayAddress`.
 *
 * OPEN QUESTION (escalated to the owner, needs AWS): on the edge-optimized REST API `sourceIp` may be a CloudFront edge address and not the
 * caller's IP. It has not been checked on the deployed stage and this code does not guess: the only strategy is today's behaviour. When the
 * owner's check (story file "Open question for the owner", `_bmad-output/implementation-artifacts/12-10-*.md`) shows what the value is, a
 * second member is added to `GatewayAddressStrategy` and one branch to `resolveGatewayAddress`, with its test table.
 */
export type GatewayAddressStrategy = 'request-context-source-ip';

export const GATEWAY_ADDRESS_STRATEGY: GatewayAddressStrategy = 'request-context-source-ip';

/** The gateway address as a canonical IP, or `null` when the source value is absent or not an IP. */
export function resolveGatewayAddress(input: {
  strategy: GatewayAddressStrategy;
  sourceIp: string | null | undefined;
}): string | null {
  switch (input.strategy) {
    case 'request-context-source-ip':
      return normalizeIp(input.sourceIp);
  }
}
