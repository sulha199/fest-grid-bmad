import { EVENT_TYPE_BOUNDARIES } from '@festgrid/shared-types';

/**
 * Story 11.27 (AD-44 Rule 4 spirit, Rule 11). Renders `EVENT_TYPE_BOUNDARIES` into the one line of
 * text that follows the allowed `EventType` list in BOTH the main extraction prompt
 * (`production-extraction-variant.ts`, item 2) and the AI-filter prompt
 * (`build-filter-extraction-request.ts`): one text, one renderer, so the two cannot drift.
 *
 * Pure and deterministic; single line (rules are joined by one space); ASCII only.
 */
export function renderEventTypeBoundaries(): string {
  return EVENT_TYPE_BOUNDARIES.map((boundary) => boundary.rule).join(' ');
}
