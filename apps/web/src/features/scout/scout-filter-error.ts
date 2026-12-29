import type { ScoutFilterIssue } from '@festgrid/domain/scout';

/**
 * Story 16.8 (AC 14): the one reader of a refused Scout write. It takes a thrown GraphQL `ClientError`
 * (`response.errors[0].extensions`) and returns a closed result; nothing else parses `extensions`.
 * An unknown issue string is ignored, an unknown shape is `generic`. It never keeps text from the error
 * (a message could carry a part of a filter): only codes and numbers.
 */
export type ScoutFilterError =
  | { kind: 'cap'; cap: number | null }
  | { kind: 'invalid'; issues: ScoutFilterIssue[] }
  | { kind: 'location-gone' }
  | { kind: 'not-found' }
  | { kind: 'invalid-state' }
  | { kind: 'generic' };

const KNOWN_ISSUES: readonly ScoutFilterIssue[] = [
  'EMPTY_FILTER',
  'KEYWORD_INVALID',
  'KEYWORD_TOO_LONG',
  'RADIUS_OUT_OF_RANGE',
  'PLACE_INVALID',
  'LOCATION_SHAPE_INVALID',
  'LOCATION_NOT_FOUND',
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function readExtensions(input: unknown): Record<string, unknown> | null {
  if (!isRecord(input) || !isRecord(input.response)) return null;
  const errors = input.response.errors;
  if (!Array.isArray(errors) || !isRecord(errors[0]) || !isRecord(errors[0].extensions)) return null;
  return errors[0].extensions;
}

function readIssues(extensions: Record<string, unknown>): ScoutFilterIssue[] {
  const raw = extensions.issues;
  if (!Array.isArray(raw)) return [];
  return raw.filter((value): value is ScoutFilterIssue => KNOWN_ISSUES.includes(value as ScoutFilterIssue));
}

export function readScoutFilterError(input: unknown): ScoutFilterError {
  const extensions = readExtensions(input);
  if (!extensions) return { kind: 'generic' };
  const issues = readIssues(extensions);
  switch (extensions.code) {
    case 'SCOUT_FILTER_CAP_REACHED':
      return { kind: 'cap', cap: typeof extensions.cap === 'number' && Number.isFinite(extensions.cap) ? extensions.cap : null };
    case 'BAD_USER_INPUT':
      return issues.length > 0 ? { kind: 'invalid', issues } : { kind: 'generic' };
    case 'NOT_FOUND':
      return issues.includes('LOCATION_NOT_FOUND') ? { kind: 'location-gone' } : { kind: 'not-found' };
    case 'INVALID_STATE_TRANSITION':
      return { kind: 'invalid-state' };
    default:
      return { kind: 'generic' };
  }
}
