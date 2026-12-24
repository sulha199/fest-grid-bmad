// Story 12.6 (Part A, AC 4). Pure: no React, no clock. The one ordering rule of the registration options, shared by the primary pick
// (Story 12.5a) and the sheet's rows, so the first row is always the option the single Register button would lead to.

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

/** Not low-confidence first, then a safe label, then the host ascending (code-unit order, a missing host last), then the id ascending. */
export function compareRegistrationOptions(a: PrimaryRegistrationOptionCandidate, b: PrimaryRegistrationOptionCandidate): number {
  if (a.lowConfidence !== b.lowConfidence) {
    return a.lowConfidence ? 1 : -1;
  }
  const aHasLabel = a.label !== null && a.label.trim() !== '';
  const bHasLabel = b.label !== null && b.label.trim() !== '';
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

/** The `LINK` options in the order of the rule above (a new array, the input is never mutated). Empty when there is no `LINK` option. */
export function orderRegistrationOptions<T extends PrimaryRegistrationOptionCandidate>(options: readonly T[]): T[] {
  return options.filter((option) => option.type === 'LINK').sort(compareRegistrationOptions);
}
