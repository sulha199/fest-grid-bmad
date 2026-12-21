import { and, eq, isNull, or, sql } from 'drizzle-orm';
import { activeOnly, buildEventWithinRetentionCondition } from '@festgrid/graphql-select';
import { events, outboundLinkBlocks, registrationOptions } from '@festgrid/database';
import {
  buildPhoneDestination,
  buildWhatsAppDestination,
  composeWhatsAppMessage,
  destinationCarriesPhoneNumber,
  evaluateOutboundDestination,
  parseOutboundLinkId,
  readStoredEventLinks,
  type RegistrationMessageLocale
} from '@festgrid/domain/events';
import { db } from '../../db/client.js';
import type { ClientIp } from '../client-ip/resolve-client-ip.js';
import { takeRegistrationContactSlot, type RegistrationContactBudgetDeps } from '../registration-contact/registration-contact-budget.js';
import { findEventLinkByHash, getLinkIdSecret } from './event-link-hash.js';

/**
 * `Query.resolveOutboundLink` (Story 12.4, AD-57 Rule 1; number check lifted by Story 12.10): one opaque public id in, a destination out, or
 * UNAVAILABLE with no reason (no oracle). Checks, in order: the id form, the destination (a `WHATSAPP` or `PHONE` option's destination is
 * built from `phone_e164` only, never from a stored URL; a `LINK` option's own URL; an event link recomputed from its keyed hash), the
 * retention of a number-carrying option, the kill switch, the scheme allow-list and the host blocklist. A destination that carries a phone
 * number (`destinationCarriesPhoneNumber`) then takes ONE slot of the shared per-IP budget, after every other check has allowed it and
 * before it is returned: over budget gives RATE_LIMITED with no URL and `retryAfterSeconds`. A refused id spends no slot. A database error in the budget throws a
 * generic `SERVICE_UNAVAILABLE` error (a check that could not be made is not a limit). It writes nothing except the budget row. A `LINK` or
 * event-link destination serves past events by design (FR132); a number-carrying option does not (event end + 1 day).
 */
export type OutboundLinkResolution =
  | { outcome: 'REDIRECT'; url: string; retryAfterSeconds: null }
  | { outcome: 'RATE_LIMITED'; url: null; retryAfterSeconds: number | null }
  | { outcome: 'UNAVAILABLE'; url: null; retryAfterSeconds: null };

const UNAVAILABLE: OutboundLinkResolution = { outcome: 'UNAVAILABLE', url: null, retryAfterSeconds: null };
/** `retryAfterSeconds` (Story 12.10 part A2): the wait until the caller's own limit frees, `null` when it cannot be named. Set only here. */
function rateLimited(retryAfterSeconds: number | null): OutboundLinkResolution {
  return { outcome: 'RATE_LIMITED', url: null, retryAfterSeconds };
}

export interface ResolveOutboundLinkContext {
  clientIp: ClientIp;
  /** The language of the WhatsApp message; the web may not pass text, only this closed value. Defaults to `ID`. */
  locale?: RegistrationMessageLocale;
}

export interface ResolveOutboundLinkDeps extends RegistrationContactBudgetDeps {
  database?: typeof db;
  getSecret?: () => string | null;
}

async function findOptionDestination(
  database: typeof db,
  optionId: string,
  locale: RegistrationMessageLocale,
  nowIso: string
): Promise<string | null> {
  const [row] = await database
    .select({
      type: registrationOptions.type,
      url: registrationOptions.url,
      phoneE164: registrationOptions.phoneE164,
      eventName: events.eventName,
      withinRetention: sql<boolean>`(${buildEventWithinRetentionCondition(nowIso, events)})`
    })
    .from(registrationOptions)
    .innerJoin(events, eq(events.id, registrationOptions.eventId))
    .where(
      and(
        eq(registrationOptions.id, optionId),
        activeOnly(events),
        isNull(events.mergedIntoEventId)
      )
    )
    .limit(1);
  if (!row) {
    return null;
  }
  let destination: string | null;
  if (row.type === 'WHATSAPP' || row.type === 'PHONE') {
    // Built only from the stored number, never from a stored url.
    if (row.phoneE164 === null) {
      return null;
    }
    destination =
      row.type === 'WHATSAPP'
        ? buildWhatsAppDestination(row.phoneE164, composeWhatsAppMessage({ locale, eventName: row.eventName }))
        : buildPhoneDestination(row.phoneE164);
  } else {
    destination = row.url;
  }
  // A destination that carries a number (a stored number, or a `LINK` url on a number host) is hidden past event end + 1 day (the sweep may be
  // late); decided on the destination, not on whether `phone_e164` is set, so a `wa.me` link option is gated too.
  if (destination !== null && !row.withinRetention && (row.phoneE164 !== null || destinationCarriesPhoneNumber(destination))) {
    return null;
  }
  return destination;
}

async function findEventLinkDestination(
  database: typeof db,
  secret: string,
  eventId: string,
  hash: string
): Promise<string | null> {
  const [row] = await database
    .select({ links: events.links })
    .from(events)
    .where(and(eq(events.id, eventId), activeOnly(events), isNull(events.mergedIntoEventId)))
    .limit(1);
  if (!row) {
    return null;
  }
  return findEventLinkByHash(secret, eventId, readStoredEventLinks(row.links), hash)?.url ?? null;
}

export async function resolveOutboundLink(
  id: string,
  context: ResolveOutboundLinkContext,
  deps: ResolveOutboundLinkDeps = {}
): Promise<OutboundLinkResolution> {
  const database = deps.database ?? db;
  const parsed = parseOutboundLinkId(id);
  if (parsed === null) {
    return UNAVAILABLE;
  }

  let destination: string | null;
  if (parsed.kind === 'option') {
    const nowIso = (deps.clock ?? (() => new Date()))().toISOString();
    destination = await findOptionDestination(database, parsed.optionId, context.locale ?? 'ID', nowIso);
  } else {
    const secret = (deps.getSecret ?? getLinkIdSecret)();
    destination = secret === null ? null : await findEventLinkDestination(database, secret, parsed.eventId, parsed.hash);
  }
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

  // The number check and the budget are one rule: a destination that carries a number is returned only after a slot was taken (Story 12.10).
  if (destinationCarriesPhoneNumber(destination) || destinationCarriesPhoneNumber(verdict.url)) {
    const slot = await takeRegistrationContactSlot(context.clientIp, deps);
    if (!slot.allowed) {
      return rateLimited(slot.retryAfterSeconds);
    }
  }
  return { outcome: 'REDIRECT', url: verdict.url, retryAfterSeconds: null };
}
