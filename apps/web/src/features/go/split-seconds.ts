/** Hours, minutes and seconds of a whole number of seconds; the words come from the ICU message `GoRateLimited.countdown`. */
export function splitSeconds(total: number): { hours: number; minutes: number; seconds: number } {
  const safe = Number.isFinite(total) ? Math.max(0, Math.floor(total)) : 0;
  return { hours: Math.floor(safe / 3600), minutes: Math.floor((safe % 3600) / 60), seconds: safe % 60 };
}
