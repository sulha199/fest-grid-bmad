import { and, eq, inArray, isNull } from 'drizzle-orm';
import { activeOnly, buildEventWithinRetentionCondition } from '@festgrid/graphql-select';
import { events, outboundLinkBlocks, registrationOptions } from '@festgrid/database';
import { parseRegistrationOptionPublicId } from '@festgrid/domain/events';
import { db } from '../../db/client.js';
import type { ClientIp } from '../client-ip/resolve-client-ip.js';
import { takeRegistrationContactSlot, type RegistrationContactBudgetDeps } from './registration-contact-budget.js';

/**
 * `Mutation.revealRegistrationContact` (Story 12.10, AD-55 Rule 3, PRD FR133): a visitor reveals the number of a `WHATSAPP` or `PHONE`
 * registration option by an action. Public, takes no user argument, returns no user identifier. Order (AC 2): the id form, the option row
 * (type, number, active, not merged, within retention), the kill switch, and only then one budget slot. Every refusal before the slot is
 * `UNAVAILABLE` with no reason and spends nothing. The number is read here and in `resolve-outbound-link.ts` only; it is never logged
 * or stored.
 */
export type RegistrationContactReveal =
  | { outcome: 'REVEALED'; phoneE164: string }
  | { outcome: 'RATE_LIMITED'; phoneE164: null }
  | { outcome: 'UNAVAILABLE'; phoneE164: null };

const UNAVAILABLE: RegistrationContactReveal = { outcome: 'UNAVAILABLE', phoneE164: null };
const RATE_LIMITED: RegistrationContactReveal = { outcome: 'RATE_LIMITED', phoneE164: null };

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
    .select({ phoneE164: registrationOptions.phoneE164 })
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

  const blocks = await database
    .select({ id: outboundLinkBlocks.id })
    .from(outboundLinkBlocks)
    .where(and(activeOnly(outboundLinkBlocks), eq(outboundLinkBlocks.kind, 'LINK'), eq(outboundLinkBlocks.targetId, id)))
    .limit(1);
  if (blocks.length > 0) {
    return UNAVAILABLE;
  }

  if (!(await takeRegistrationContactSlot(clientIp, deps))) {
    return RATE_LIMITED;
  }
  return { outcome: 'REVEALED', phoneE164: row.phoneE164 };
}
