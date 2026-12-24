// Story 12.5a (epic AC 3, owner decision 2026-12-23). Pure: no React, no clock. The read's order is not meaningful, so the primary
// registration option is chosen by a rule, never by position. Since Story 12.6 the rule lives in `order-registration-options.ts`.
import { orderRegistrationOptions, type PrimaryRegistrationOptionCandidate } from './order-registration-options.js';

export type { PrimaryRegistrationOptionCandidate };

/**
 * The one option the Register button leads to, among the `LINK` options only: the first of `orderRegistrationOptions` (one that is not
 * low-confidence first, then one with a safe label, then the host ascending, then the id). `null` when there is no `LINK` option.
 * Never mutates the input.
 */
export function pickPrimaryRegistrationOption<T extends PrimaryRegistrationOptionCandidate>(options: readonly T[]): T | null {
  return orderRegistrationOptions(options)[0] ?? null;
}
