import { EventType } from '@festgrid/shared-types';

/**
 * Story 11.39 (owner, 2026-12-25): `PUBLIC_SERVICE` is decided by code from the post-extraction call's `publicService` answer, not by
 * the main extraction prompt, which does not offer it. `true` adds the type (once, at the end) and removes no type: a vehicle-tax
 * discount may be `PROMOTION` and `PUBLIC_SERVICE` together. `false`, `null`, `undefined` or any non-boolean (the string `"true"`
 * included), or no answer at all (the call failed), returns the types unchanged. The input is never mutated.
 */
export function applyPublicServiceToTypes(types: readonly string[], publicService: unknown): string[] {
  if (publicService !== true) return [...types];
  return types.includes(EventType.PUBLIC_SERVICE) ? [...types] : [...types, EventType.PUBLIC_SERVICE];
}
