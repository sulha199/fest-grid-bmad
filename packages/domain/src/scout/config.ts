// Story 16.4 (scout-shared-contracts.md 5): the numbers Scout shares between the editor, the server
// and the list. One definition each; nothing here reads a clock or the environment.

/** Longest keyword, in code points (`scout_filters_keyword_check` uses `char_length`). */
export const SCOUT_KEYWORD_MAX_LENGTH = 100;
/** Longest label of a picked place, in code points (`scout_filters_place_check`). */
export const SCOUT_PLACE_LABEL_MAX_LENGTH = 200;
/** Ids per ID search (Story 16.9). */
export const SCOUT_ID_BLOCK_SIZE = 1000;
/** Ids per card read (Story 16.9). */
export const SCOUT_CARD_PAGE_SIZE = 20;
/** Shortest time between two checks for new events (Story 16.9). */
export const SCOUT_CHECK_MIN_INTERVAL_MS = 60_000;
/** Oldest device position a list may use (Story 16.9). */
export const SCOUT_POSITION_MAX_AGE_MS = 600_000;
/** A device move smaller than this never refreshes the list (AD-72 rule 5). */
export const SCOUT_MOVE_MIN_METERS = 500;
/** Share of the smallest device radius a move must exceed (AD-72 rule 5). */
export const SCOUT_MOVE_RADIUS_SHARE = 0.1;
/** Days a deleted Scout filter is kept before the daily sweep removes it (Story 16.6). */
export const SCOUT_DELETED_FILTER_RETENTION_DAYS = 30;
