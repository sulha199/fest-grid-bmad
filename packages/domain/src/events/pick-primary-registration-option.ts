// Story 12.5a (epic AC 3, owner decision 2026-12-23). Pure: no React, no clock. The read's order is not meaningful, so the primary
// registration option is chosen by a rule, never by position.

/** The fields the rule reads; `RegistrationOptionDescriptor` satisfies it structurally. */
export interface PrimaryRegistrationOptionCandidate {
  id: string;
  type: string;
  label: string | null;
  destinationHost: string | null;
  lowConfidence: boolean;
}

function compareCodeUnits(a: string, b: string): number {
  if (a < b) {
    return -1;
  }
  return a > b ? 1 : 0;
}

function compareCandidates(a: PrimaryRegistrationOptionCandidate, b: PrimaryRegistrationOptionCandidate): number {
  if (a.lowConfidence !== b.lowConfidence) {
    return a.lowConfidence ? 1 : -1;
  }
  const aHasLabel = a.label !== null && a.label !== '';
  const bHasLabel = b.label !== null && b.label !== '';
  if (aHasLabel !== bHasLabel) {
    return aHasLabel ? -1 : 1;
  }
  const aHost = a.destinationHost;
  const bHost = b.destinationHost;
  if (aHost !== bHost) {
    if (aHost === null) {
      return 1;
    }
    if (bHost === null) {
      return -1;
    }
    return compareCodeUnits(aHost, bHost);
  }
  return compareCodeUnits(a.id, b.id);
}

/**
 * The one option the Register button leads to, among the `LINK` options only: one that is not low-confidence first, then one with a safe
 * label, then the host ascending (code-unit order, a missing host last), then the id ascending as a stable tie-break. `null` when there is
 * no `LINK` option. Never mutates the input.
 */
export function pickPrimaryRegistrationOption<T extends PrimaryRegistrationOptionCandidate>(options: readonly T[]): T | null {
  const links = options.filter((option) => option.type === 'LINK');
  if (links.length === 0) {
    return null;
  }
  return [...links].sort(compareCandidates)[0];
}
