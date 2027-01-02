import type * as React from 'react';
import type { ScoutBellProps } from './ScoutBellButton.types';

/**
 * Story 16.10 (contracts 8.4): one row of the Scout filter list. Presentational: labels come in as props; no data access, no analytics.
 * Story 16.11 adds the optional `bell` (a separate control beside the edit button).
 */
export interface ScoutFilterRowProps {
  /** The index of the row in the list + 1 (never the stored `position`). */
  number: number;
  /** The first line (the keyword, types, categories, or "All events"). */
  title: string;
  /** The second line (time, place, radius). May be empty. */
  detail: string;
  /** Why this filter cannot run, one sentence that says what to fix; `null` when it can. Shown as text under the row. */
  problem: string | null;
  /** `'filter'` (default): the row opens the editor. `'unreadable'`: the delete-only row of a filter this version cannot show (owner 2026-12-30). */
  variant?: 'filter' | 'unreadable';
  /** Called with the click event: the caller focuses `event.currentTarget` before it opens a popup (Safari and Firefox on macOS do not focus a button on click). */
  onEdit?: (event: React.MouseEvent<HTMLButtonElement>) => void;
  onDelete?: (event: React.MouseEvent<HTMLButtonElement>) => void;
  /** The bell of a saved filter (Story 16.11): a separate control beside the edit button. Absent: no bell. Never drawn for the unreadable variant. */
  bell?: ScoutBellProps;
  /** Draw the word "or" above the row (every row after the first). It is text, read by a screen reader. */
  showOr?: boolean;
  labels: {
    /** The accessible name of the edit button, "Edit filter {number}: {summary}", already built by the caller. */
    edit: string;
    /** The word "or". */
    or: string;
    /** The Delete button of the unreadable variant (its name, e.g. "Delete filter 2"). */
    delete?: string;
  };
  /** `'row'` (default): the phone list row. `'card'`: the upright card of the desktop slots (AC 5, mockup "Desktop"). */
  layout?: 'row' | 'card';
  /** Card layout only: where "or" sits. `'before'` (default): in the gap to the left. `'above'`: the first card of a later line. */
  orPlacement?: 'before' | 'above';
  className?: string;
}
