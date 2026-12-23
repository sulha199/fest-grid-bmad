import { normalizeBlockedHost, parseOutboundLinkId, readOutboundLinkIdFromInput } from '@festgrid/domain/events';

export const REASON_MAX = 200;
export const LIST_CAP = 500;

export type BlockKind = 'HOST' | 'LINK';
export type ErrorKey =
  | 'errorHostEmpty' | 'errorHostInvalid' | 'errorLinkEmpty' | 'errorLinkNotGo' | 'errorLinkBadId'
  | 'errorLinkNotFound' | 'errorLinkUnavailable' | 'errorReasonRequired' | 'errorReasonTooLong'
  | 'errorForbidden' | 'errorGeneric' | 'errorAlreadyRemoved';

export type BlockEntry = {
  id: string;
  kind: 'HOST' | 'LINK' | string;
  host: string | null;
  targetId: string | null;
  reason: string;
  createdByUserId: string;
  createdAt: string;
  deletedAt: string | null;
};

export type FieldProblem = { field: 'value' | 'reason'; key: ErrorKey };

export type ValidatedInput =
  | { ok: true; variables: { kind: 'HOST'; host: string; reason: string } | { kind: 'LINK'; targetId: string; reason: string }; target: string }
  | { ok: false; problem: FieldProblem };

/** Checks the form on the page before any request: the destination first, then the reason. Only the extracted id or the normalized host is ever sent. */
export function validateBlockInput(kind: BlockKind, value: string, reasonInput: string): ValidatedInput {
  const reason = reasonInput.trim();
  let target: string;
  let destination: { kind: 'HOST'; host: string } | { kind: 'LINK'; targetId: string };
  if (kind === 'HOST') {
    if (value.trim() === '') return { ok: false, problem: { field: 'value', key: 'errorHostEmpty' } };
    // The URL parser inside `normalizeBlockedHost` silently drops a tab or a newline, so the host sent could differ from the text shown.
    const host = /\s/.test(value.trim()) ? null : normalizeBlockedHost(value);
    if (host === null) return { ok: false, problem: { field: 'value', key: 'errorHostInvalid' } };
    destination = { kind: 'HOST', host };
    target = host;
  } else {
    const read = readOutboundLinkIdFromInput(value);
    if (!read.ok) {
      const key = read.reason === 'empty' ? 'errorLinkEmpty' : read.reason === 'bad_id' ? 'errorLinkBadId' : 'errorLinkNotGo';
      return { ok: false, problem: { field: 'value', key } };
    }
    destination = { kind: 'LINK', targetId: read.id };
    target = read.id;
  }
  if (reason === '') return { ok: false, problem: { field: 'reason', key: 'errorReasonRequired' } };
  if (reason.length > REASON_MAX) return { ok: false, problem: { field: 'reason', key: 'errorReasonTooLong' } };
  return { ok: true, variables: { ...destination, reason }, target };
}

export function errorCodeOf(error: unknown): string | undefined {
  const code = (error as { response?: { errors?: Array<{ extensions?: { code?: unknown } }> } } | null)?.response?.errors?.[0]?.extensions?.code;
  return typeof code === 'string' ? code : undefined;
}

/** Maps an API refusal of an add to the inline message (never a toast alone). */
export function addErrorProblem(error: unknown, kind: BlockKind): FieldProblem | { field: 'form'; key: ErrorKey } {
  const code = errorCodeOf(error);
  if (code === 'FORBIDDEN' || code === 'UNAUTHENTICATED') return { field: 'form', key: 'errorForbidden' };
  // A host add never looks anything up, so `NOT_FOUND` there is not about the value typed: say so in general terms.
  if (code === 'NOT_FOUND') return kind === 'LINK' ? { field: 'value', key: 'errorLinkNotFound' } : { field: 'form', key: 'errorGeneric' };
  // The page checks the reason (1 to 200) before sending, so a refusal of a host add can only be about the host.
  if (code === 'BAD_REQUEST') return { field: 'value', key: kind === 'HOST' ? 'errorHostInvalid' : 'errorLinkUnavailable' };
  return { field: 'form', key: 'errorGeneric' };
}

/** Maps an API refusal of a remove: an entry that is gone or already removed reads "already removed" (the list is refetched either way). */
export function removeErrorKey(error: unknown): ErrorKey {
  const code = errorCodeOf(error);
  if (code === 'INVALID_STATE_TRANSITION' || code === 'NOT_FOUND') return 'errorAlreadyRemoved';
  if (code === 'FORBIDDEN' || code === 'UNAUTHENTICATED') return 'errorForbidden';
  return 'errorGeneric';
}

/** What the entry points at, as text: the host, or the link id. */
export function entryTarget(entry: BlockEntry): string {
  return entry.kind === 'HOST' ? (entry.host ?? '') : (entry.targetId ?? '');
}

export function entryLinkType(entry: BlockEntry): 'option' | 'event_link' | null {
  if (entry.kind === 'HOST' || !entry.targetId) return null;
  return parseOutboundLinkId(entry.targetId)?.kind ?? null;
}

/** True when an active entry of the same kind and destination is already listed (an add of it changes nothing). */
export function isAlreadyActive(entries: readonly BlockEntry[], variables: { kind: BlockKind; host?: string; targetId?: string }): boolean {
  return entries.some((e) => e.kind === variables.kind && (variables.kind === 'HOST' ? e.host === variables.host : e.targetId === variables.targetId));
}
