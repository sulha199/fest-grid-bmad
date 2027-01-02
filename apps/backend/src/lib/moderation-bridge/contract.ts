/**
 * The moderation bridge's contract: the queues, the actions a decision may name, and how the decisions input is read.
 * Pure (no database), so a bad input fails before any connection is opened.
 *
 * The decisions input is PUBLIC (a workflow input of a public repository). It can therefore hold ids, closed codes and
 * an evidence hash only: never a name, a URL, coordinates or free text.
 */
import { createHash } from 'node:crypto';

export const MODERATION_QUEUES = ['reports', 'default-locations', 'account-types', 'unprocessed-payloads', 'ghost-posts', 'event-groups'] as const;
export type ModerationQueue = (typeof MODERATION_QUEUES)[number];

export const MODERATION_ACTIONS = {
  reports: ['dismiss', 'restore', 'uphold', 'uphold-hide'],
  'default-locations': ['accept', 'revert', 'approve', 'reject', 'correct', 'set'],
  'account-types': ['classify'],
  'unprocessed-payloads': ['delete'],
  // A check, not a queue to work: export only.
  'ghost-posts': [],
  // Story 13.1 (AD-63 Q3): the group review queue. `rename` takes the stored core name of a listed member; free text cannot travel here.
  'event-groups': ['keep', 'detach', 'dissolve', 'to-series', 'to-programme', 'rename'],
} as const satisfies Record<ModerationQueue, readonly string[]>;
export type ModerationAction = (typeof MODERATION_ACTIONS)[ModerationQueue][number];

export const ACCOUNT_TYPES = ['ORGANIZER_VENUE_EVENT', 'PERSONAL', 'CURATOR_GUIDE'] as const;
export type AccountTypeValue = (typeof ACCOUNT_TYPES)[number];

export const MODERATION_PER_RUN_CAP_DEFAULT = 25;
export const MODERATION_PER_RUN_CAP_CEILING = 100;
export const MODERATION_EXPORT_LIMIT_DEFAULT = 10;
export const MODERATION_EXPORT_LIMIT_CEILING = 50;
export const MODERATION_MAX_SKIP_IDS = 300;
export const MODERATION_MAX_DECISIONS_BYTES = 40_000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const EVIDENCE_HASH = /^[0-9a-f]{64}$/;
const RUN_TAG = /^[A-Za-z0-9][A-Za-z0-9-]{0,63}$/;

/** A refusal with a fixed message: it never quotes the input, because the log is public. */
export class ModerationBridgeInputError extends Error {}

export interface ModerationDecision {
  id: string;
  evidenceHash: string;
  action: ModerationAction;
  /** `classify` only. */
  accountType?: AccountTypeValue;
  /** `correct` and `set` only: a schedule listed in the item's `locationCandidates`, whose location is copied. */
  fromScheduleId?: string;
  /** `detach` only (queue `event-groups`): a member listed in the item. */
  memberEventId?: string;
  /** `rename` only (queue `event-groups`): a member listed in the item, whose stored core name becomes the group name. */
  nameFromEventId?: string;
}

export function parseQueue(value: string | undefined): ModerationQueue {
  if (!MODERATION_QUEUES.includes(value as ModerationQueue)) {
    throw new ModerationBridgeInputError(`queue must be one of: ${MODERATION_QUEUES.join(', ')}`);
  }
  return value as ModerationQueue;
}

export function parseRunTag(value: string | undefined): string {
  if (!value || !RUN_TAG.test(value)) throw new ModerationBridgeInputError('run_tag must be 1 to 64 letters, digits or hyphens');
  return value;
}

export function parseExportLimit(value: string | undefined): number {
  if (!value) return MODERATION_EXPORT_LIMIT_DEFAULT;
  const limit = /^[0-9]{1,3}$/.test(value) ? Number(value) : NaN;
  if (!(limit >= 1 && limit <= MODERATION_EXPORT_LIMIT_CEILING)) {
    throw new ModerationBridgeInputError(`limit must be a whole number from 1 to ${MODERATION_EXPORT_LIMIT_CEILING}`);
  }
  return limit;
}

export function parseSkipIds(value: string | undefined): string[] {
  if (!value) return [];
  const ids = value.split(',').map((id) => id.trim().toLowerCase()).filter(Boolean);
  if (ids.length > MODERATION_MAX_SKIP_IDS || !ids.every((id) => UUID.test(id))) {
    throw new ModerationBridgeInputError(`skip_ids must be at most ${MODERATION_MAX_SKIP_IDS} comma-separated ids`);
  }
  return ids;
}

export function parsePerRunCap(value: string | undefined): number {
  if (!value) return MODERATION_PER_RUN_CAP_DEFAULT;
  const cap = /^[1-9][0-9]{0,2}$/.test(value) ? Number(value) : NaN;
  if (!(cap <= MODERATION_PER_RUN_CAP_CEILING)) {
    throw new ModerationBridgeInputError(`MODERATION_PER_RUN_CAP must be a whole number from 1 to ${MODERATION_PER_RUN_CAP_CEILING}`);
  }
  return cap;
}

/** Fails closed: only an explicit `false` or `0` enables apply, so a deleted or misspelled variable keeps it off. */
export function isModerationApplyEnabled(disabledVariable: string | undefined): boolean {
  return disabledVariable === 'false' || disabledVariable === '0';
}

export function parseDecisions(queue: ModerationQueue, json: string | undefined): ModerationDecision[] {
  if (MODERATION_ACTIONS[queue].length === 0) throw new ModerationBridgeInputError(`${queue} is export only`);
  if (!json || Buffer.byteLength(json) > MODERATION_MAX_DECISIONS_BYTES) {
    throw new ModerationBridgeInputError('decisions is missing or too large');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new ModerationBridgeInputError('decisions is not valid JSON');
  }
  const list = (parsed as { decisions?: unknown } | null)?.decisions;
  if (!Array.isArray(list) || list.length === 0) throw new ModerationBridgeInputError('decisions must hold a non-empty "decisions" list');

  const seen = new Set<string>();
  return list.map((entry: unknown): ModerationDecision => {
    if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) throw new ModerationBridgeInputError('every decision must be an object');
    const record = entry as Record<string, unknown>;
    const { id, evidenceHash, action, accountType, fromScheduleId, memberEventId, nameFromEventId } = record;
    if (typeof id !== 'string' || !UUID.test(id)) throw new ModerationBridgeInputError('every decision needs a lowercase uuid "id"');
    if (seen.has(id)) throw new ModerationBridgeInputError('an id appears in two decisions');
    seen.add(id);
    if (typeof evidenceHash !== 'string' || !EVIDENCE_HASH.test(evidenceHash)) throw new ModerationBridgeInputError('every decision needs the "evidenceHash" of the export');
    if (typeof action !== 'string' || !(MODERATION_ACTIONS[queue] as readonly string[]).includes(action)) {
      throw new ModerationBridgeInputError(`"action" must be one of: ${MODERATION_ACTIONS[queue].join(', ')}`);
    }

    const needsType = action === 'classify';
    const needsSchedule = action === 'correct' || action === 'set';
    const needsMember = action === 'detach';
    const needsNameSource = action === 'rename';
    const allowed = [
      'id',
      'evidenceHash',
      'action',
      ...(needsType ? ['accountType'] : []),
      ...(needsSchedule ? ['fromScheduleId'] : []),
      ...(needsMember ? ['memberEventId'] : []),
      ...(needsNameSource ? ['nameFromEventId'] : []),
    ];
    if (Object.keys(record).some((key) => !allowed.includes(key))) throw new ModerationBridgeInputError('a decision holds a key its action does not take');
    if (needsType && !ACCOUNT_TYPES.includes(accountType as AccountTypeValue)) {
      throw new ModerationBridgeInputError(`"accountType" must be one of: ${ACCOUNT_TYPES.join(', ')}`);
    }
    if (needsSchedule && (typeof fromScheduleId !== 'string' || !UUID.test(fromScheduleId))) {
      throw new ModerationBridgeInputError('"fromScheduleId" must be the schedule id of a listed location candidate');
    }
    if (needsMember && (typeof memberEventId !== 'string' || !UUID.test(memberEventId))) {
      throw new ModerationBridgeInputError('"memberEventId" must be the id of a member the item lists');
    }
    if (needsNameSource && (typeof nameFromEventId !== 'string' || !UUID.test(nameFromEventId))) {
      throw new ModerationBridgeInputError('"nameFromEventId" must be the id of a member the item lists');
    }
    return {
      id,
      evidenceHash,
      action: action as ModerationAction,
      ...(needsMember ? { memberEventId: memberEventId as string } : {}),
      ...(needsNameSource ? { nameFromEventId: nameFromEventId as string } : {}),
      ...(needsType ? { accountType: accountType as AccountTypeValue } : {}),
      ...(needsSchedule ? { fromScheduleId: fromScheduleId as string } : {}),
    };
  });
}

/** JSON with sorted object keys, so the same evidence hashes the same whatever order it was built in. */
function canonicalJson(value: unknown): string {
  if (value instanceof Date) return JSON.stringify(value.toISOString());
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}

export function hashEvidence(evidence: unknown): string {
  return createHash('sha256').update(canonicalJson(evidence)).digest('hex');
}
