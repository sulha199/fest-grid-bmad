import { clampRetryAfterSeconds } from '@/lib/clamp-retry-after';

/** The internal header of the rate-limited page: digits only, clamped to 1 to 86 400 (the shared helper); anything that is not plain digits means no countdown. */
export function parseRetryAfterHeader(value: string | null): number | null {
  if (value === null || !/^[0-9]{1,9}$/.test(value)) {
    return null;
  }
  return clampRetryAfterSeconds(Number(value));
}
