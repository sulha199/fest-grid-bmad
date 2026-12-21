/** The internal header of the rate-limited page: an integer from 1 to 86 400, anything else means no countdown. */
export function parseRetryAfterHeader(value: string | null): number | null {
  if (value === null || !/^[0-9]{1,5}$/.test(value)) {
    return null;
  }
  const seconds = Number(value);
  return seconds >= 1 && seconds <= 86400 ? seconds : null;
}
