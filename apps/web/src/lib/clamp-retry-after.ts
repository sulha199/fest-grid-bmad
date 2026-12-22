/**
 * The ONE place that turns a wait from outside (the API's `retryAfterSeconds`, the internal header of the rate-limited page) into the seconds the
 * web shows and sends in `Retry-After` (Story 12.10 part B, B7, review round 3). The value is CLAMPED to 1 to 86 400 (a fraction rounds up; 0 and
 * negatives become 1, anything above becomes 86 400); only a value that is not a finite number means "unknown" (`null`: no `Retry-After`, no countdown,
 * a time is never invented).
 */
export const MIN_RETRY_AFTER_SECONDS = 1;
export const MAX_RETRY_AFTER_SECONDS = 86_400;

export function clampRetryAfterSeconds(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return null;
  }
  return Math.min(MAX_RETRY_AFTER_SECONDS, Math.max(MIN_RETRY_AFTER_SECONDS, Math.ceil(value)));
}
