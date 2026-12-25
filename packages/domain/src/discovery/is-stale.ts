import { resolveTodayISO } from '../events/buildEventsQueryCondition.js';
import { DEFAULT_DISCOVERY_CONFIG, DISCOVERY_ALGO_VERSION, type DiscoveryConfig } from './config.js';
import { hoursBetween } from './dates.js';
import type { DiscoveryRowMeta } from './types.js';

/**
 * `isStale` (AD-66 rule 1): true when the stored row is older than `staleAfterHours`; `forDay`
 * differs from the viewer's day (the day, never the zone name); an active event was created after
 * `generatedAt`; the inputs changed after `generatedAt`; the algorithm version differs; or the
 * row was built by the daily run.
 */
export function isStale(input: {
  row: DiscoveryRowMeta;
  now: Date;
  timeZone: string;
  latestActiveEventCreatedAt: string | null;
  inputsChangedAt: string | null;
  currentAlgoVersion?: number;
  config?: DiscoveryConfig;
}): boolean {
  const {
    row,
    now,
    timeZone,
    latestActiveEventCreatedAt,
    inputsChangedAt,
    currentAlgoVersion = DISCOVERY_ALGO_VERSION,
    config = DEFAULT_DISCOVERY_CONFIG,
  } = input;
  const generated = Date.parse(row.generatedAt);
  // A row or a clock that cannot be read is never served as fresh.
  if (Number.isNaN(generated) || Number.isNaN(now.getTime())) return true;
  return (
    hoursBetween(row.generatedAt, now.toISOString()) > config.staleAfterHours ||
    row.forDay !== resolveTodayISO(now, timeZone) ||
    (latestActiveEventCreatedAt !== null && Date.parse(latestActiveEventCreatedAt) > generated) ||
    (inputsChangedAt !== null && Date.parse(inputsChangedAt) > generated) ||
    row.algoVersion !== currentAlgoVersion ||
    row.builtBy === 'DAILY'
  );
}
