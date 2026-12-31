import type * as React from 'react';

/**
 * Story 16.11 (contracts 8.4): the bell of one Scout filter. Presentational: the labels come in as props; no data access, no analytics.
 * `aria-pressed` is `requested`. Notifications are a PRO feature that is not built: the bell only records the request.
 */
export interface ScoutBellProps {
  /** What the server holds for this filter. Never flipped by the button itself. */
  requested: boolean;
  /** The one fixed accessible name, the same in both states and holding the filter's number and the PRO fact ("Notifications for filter 2, PRO"). */
  name: string;
  /** The line shown below the whole filter row, under its bordered box (in the editor, at the top of the body) while `requested` ("Notifikasi menunggu fitur"). */
  waitingText: string;
  /** The visible PRO mark ("PRO"). It is hidden from assistive tech: `name` already says it. */
  proLabel: string;
  /** Called with the click event: the caller focuses `event.currentTarget` before it opens a popup (Safari and Firefox on macOS do not focus a button on click). */
  onPress: (event: React.MouseEvent<HTMLButtonElement>) => void;
  /** The filter's id, written as `data-scout-bell-id` so the page can find this bell again after the row was drawn anew. Never shown or sent. */
  bellId?: string;
}

export interface ScoutBellButtonProps extends ScoutBellProps {
  /** The id of the element that shows `waitingText` (only rendered while `requested`); the button points at it. */
  waitingId?: string;
  className?: string;
}
