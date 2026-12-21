import { and, eq, inArray, isNull, or } from 'drizzle-orm';
import { activeOnly, buildEventWithinRetentionCondition } from '@festgrid/graphql-select';
import { events, outboundLinkBlocks, registrationOptions } from '@festgrid/database';
import {
  buildPhoneDestination,
  buildWhatsAppDestination,
  evaluateOutboundDestination,
  parseRegistrationOptionPublicId
} from '@festgrid/domain/events';
import { db } from '../../db/client.js';
import type { ClientIp } from '../client-ip/resolve-client-ip.js';
import { takeRegistrationContactSlot, type RegistrationContactBudgetDeps } from './registration-contact-budget.js';

/**
 * `Mutation.revealRegistrationContact` (Story 12.10, AD-55 Rule 3, PRD FR133): a visitor reveals the number of a `WHATSAPP` or `PHONE`
 * registration option by an action. Public, takes no user argument, returns no user identifier. Order (AC 2): the id form, the option row
 * (type, number, active, not merged, within retention), the kill switch, and only then one budget slot (in every tier of the budget). Every refusal before the slot is
 * `UNAVAILABLE` with no reason and spends nothing. The number is read here and in `resolve-outbound-link.ts` only; it is never logged
 * or stored.
 */
export type RegistrationContactReveal =
  | { outcome: 'REVEALED'; phoneE164: string; retryAfterSeconds: null }
  | { outcome: 'RATE_LIMITED'; phoneE164: null; retryAfterSeconds: number | null }
  | { outcome: 'UNAVAILABLE'; phoneE164: null; retryAfterSeconds: null };

const UNAVAILABLE: RegistrationContactReveal = { outcome: 'UNAVAILABLE', phoneE164: null, retryAfterSeconds: null };
/** `retryAfterSeconds` (Story 12.10 part A2): the wait until the caller's own limit frees, `null` when it cannot be named. Set only here. */
function rateLimited(retryAfterSeconds: number | null): RegistrationContactReveal {
  return { outcome: 'RATE_LIMITED', phoneE164: null, retryAfterSeconds };
}

export interface RevealRegistrationContactDeps extends RegistrationContactBudgetDeps {
  database?: typeof db;
}

export async function revealRegistrationContact(
  id: string,
  clientIp: ClientIp,
  deps: RevealRegistrationContactDeps = {}
): Promise<RegistrationContactReveal> {
  const database = deps.database ?? db;
  const optionId = parseRegistrationOptionPublicId(id);
  if (optionId === null) {
    return UNAVAILABLE;
  }

  const nowIso = (deps.clock ?? (() => new Date()))().toISOString();
  const [row] = await database
    .select({ type: registrationOptions.type, phoneE164: registrationOptions.phoneE164 })
    .from(registrationOptions)
    .innerJoin(events, eq(events.id, registrationOptions.eventId))
    .where(
      and(
        eq(registrationOptions.id, optionId),
        inArray(registrationOptions.type, ['WHATSAPP', 'PHONE']),
        activeOnly(events),
        isNull(events.mergedIntoEventId),
        buildEventWithinRetentionCondition(nowIso, events)
      )
    )
    .limit(1);
  if (!row || row.phoneE164 === null) {
    return UNAVAILABLE;
  }

  // The same destination `/go/` would build, so a malformed stored number is refused here too and the host blocklist (for example a block
  // on `wa.me`) and the kill switch mean the same thing on both paths. The text of the message does not matter for the host check.
  const destination = row.type === 'WHATSAPP' ? buildWhatsAppDestination(row.phoneE164, '') : buildPhoneDestination(row.phoneE164);
  if (destination === null) {
    return UNAVAILABLE;
  }
  const blocks = await database
    .select({ kind: outboundLinkBlocks.kind, host: outboundLinkBlocks.host })
    .from(outboundLinkBlocks)
    .where(
      and(
        activeOnly(outboundLinkBlocks),
        or(eq(outboundLinkBlocks.kind, 'HOST'), and(eq(outboundLinkBlocks.kind, 'LINK'), eq(outboundLinkBlocks.targetId, id)))
      )
    );
  if (blocks.some((block) => block.kind === 'LINK')) {
    return UNAVAILABLE;
  }
  const verdict = evaluateOutboundDestination(
    destination,
    blocks.flatMap((block) => (block.host === null ? [] : [block.host]))
  );
  if (!verdict.allowed) {
    return UNAVAILABLE;
  }

  const slot = await takeRegistrationContactSlot(clientIp, deps);
  if (!slot.allowed) {
    return rateLimited(slot.retryAfterSeconds);
  }
  return { outcome: 'REVEALED', phoneE164: row.phoneE164, retryAfterSeconds: null };
}
