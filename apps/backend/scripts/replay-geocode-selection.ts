/**
 * Story 11.16 (Task 1) -- offline replay of the geocoding selection pipeline for ONE recorded provider response. Read only: no
 * network, no database, no write. It answers "which stage chose a point in the wrong city": the provider (no candidate fits the
 * keywords), the plausibility filter (the fitting candidate was dropped), `selectBestCandidate` (a fitting candidate was there but
 * another was picked) or the trust check (the picked candidate fits but is hidden from visitors).
 *
 *   npx tsx scripts/replay-geocode-selection.ts --recording <file outside the repository> --keywords "venue|city|province" [--near lat,lon]
 *
 * The recording is the raw `results[]` of one Geoapify geocode call (a JSON file `{ "results": [...] }` or the array itself). The
 * output holds indices, counts, confidence, match type and codes: never a name, an address or a coordinate.
 */
import * as fs from 'node:fs';
import { checkCandidateCity, filterPlausibleCandidates, isLocationTrustworthy, selectBestCandidate, type CityCheckVerdict } from '@festgrid/domain/geolocation';
import type { Coordinates, LocationDetails } from '@festgrid/shared-types';
import { normalizeLocationKeywords } from '@festgrid/domain/events';
import { insideRepositoryOutsidePrivate } from '../src/lib/pin-repair/pin-answer.js';
import { mapGeocodeResult, type GeoapifyGeocodeResult } from '../src/lib/geolocation/geoapify-client.js';

export const EXIT_OK = 0;
export const EXIT_FAILED = 1;
export const EXIT_REFUSED = 2;

export type ReplayCause = 'provider' | 'plausibility-filter' | 'select-best-candidate' | 'trust-check' | 'no-mismatch' | 'no-signal';

export interface ReplayCandidateLine {
  index: number;
  confidence: number | null;
  matchType: string | null;
  cityVerdict: CityCheckVerdict;
  keptByFilter: boolean;
}

export interface ReplayReport {
  candidates: ReplayCandidateLine[];
  /** Index (in the provider's order) of the candidate `selectBestCandidate` picks among the plausible ones; null when none is plausible. */
  pickedIndex: number | null;
  pickedTrustworthy: boolean | null;
  pickedCityVerdict: CityCheckVerdict | null;
  cause: ReplayCause;
}

/** Pure: the raw provider results, the keywords the query was built from and the proximity point (or none) in; the stage report out. */
export function replaySelection(rawResults: readonly GeoapifyGeocodeResult[], keywords: readonly string[], near?: Coordinates): ReplayReport {
  const mapped: LocationDetails[] = rawResults.slice(0, 5).map((result) => mapGeocodeResult(result));
  const kept = filterPlausibleCandidates(mapped, near);
  const picked = kept.length > 0 ? selectBestCandidate(kept) : null;
  const pickedIndex = picked ? mapped.indexOf(picked) : null;
  const candidates = mapped.map((candidate, index) => ({
    index,
    confidence: candidate.confidence ?? null,
    matchType: candidate.matchType ?? null,
    cityVerdict: checkCandidateCity(candidate, keywords),
    keptByFilter: kept.includes(candidate),
  }));
  const pickedLine = pickedIndex === null ? null : candidates[pickedIndex];
  const pickedTrustworthy = picked ? isLocationTrustworthy(picked) : null;

  let cause: ReplayCause;
  if (pickedLine === null) {
    // Nothing plausible was left: a "not found" for the ladder, not a wrong pin.
    cause = candidates.some((line) => line.cityVerdict === 'match') ? 'plausibility-filter' : 'provider';
  } else if (pickedLine.cityVerdict === 'mismatch') {
    if (candidates.some((line) => line.cityVerdict === 'match' && line.keptByFilter)) cause = 'select-best-candidate';
    else if (candidates.some((line) => line.cityVerdict === 'match')) cause = 'plausibility-filter';
    else cause = 'provider';
  } else if (pickedLine.cityVerdict === 'no-signal') {
    cause = 'no-signal';
  } else {
    cause = pickedTrustworthy ? 'no-mismatch' : 'trust-check';
  }
  return { candidates, pickedIndex, pickedTrustworthy, pickedCityVerdict: pickedLine?.cityVerdict ?? null, cause };
}

export function formatReplayReport(report: ReplayReport): string[] {
  const lines = report.candidates.map(
    (line) =>
      `candidate ${line.index}: confidence=${line.confidence ?? 'none'} match_type=${line.matchType ?? 'none'} city=${line.cityVerdict} kept_by_filter=${line.keptByFilter}`,
  );
  lines.push(`picked: ${report.pickedIndex ?? 'none'} trustworthy=${report.pickedTrustworthy ?? 'n/a'} city=${report.pickedCityVerdict ?? 'n/a'}`);
  lines.push(`cause: ${report.cause}`);
  return lines;
}

function parseRecording(text: string): GeoapifyGeocodeResult[] | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  const list = Array.isArray(parsed) ? parsed : (parsed as { results?: unknown } | null)?.results;
  if (!Array.isArray(list) || list.length === 0) return null;
  const valid = list.every(
    (item) => typeof item === 'object' && item !== null && typeof (item as { lat?: unknown }).lat === 'number' && typeof (item as { lon?: unknown }).lon === 'number',
  );
  return valid ? (list as GeoapifyGeocodeResult[]) : null;
}

export interface ReplayIO {
  argv: string[];
  log(line: string): void;
  error(line: string): void;
  readFile(path: string): string;
}

export function runReplay(io: ReplayIO): number {
  const options = new Map<string, string>();
  for (let i = 0; i < io.argv.length; i += 2) {
    const flag = io.argv[i];
    const value = io.argv[i + 1];
    if (!['--recording', '--keywords', '--near'].includes(flag) || value === undefined || value.startsWith('--') || options.has(flag)) {
      io.error('Usage: replay-geocode-selection.ts --recording <file> --keywords "venue|city|province" [--near lat,lon]');
      return EXIT_REFUSED;
    }
    options.set(flag, value);
  }
  const recording = options.get('--recording');
  const keywordsArg = options.get('--keywords');
  if (!recording || !keywordsArg) {
    io.error('Refused: --recording and --keywords are required.');
    return EXIT_REFUSED;
  }
  if (insideRepositoryOutsidePrivate(recording)) {
    io.error('Refused: the recording must be outside the repository (it holds real place text).');
    return EXIT_REFUSED;
  }
  // The same normalization the ladder applies to stored keywords (`resolveLocationSource`), so the replay reads what production reads.
  const keywords = normalizeLocationKeywords(keywordsArg.split('|'));
  if (!keywords) {
    io.error('Refused: --keywords holds no usable keyword.');
    return EXIT_REFUSED;
  }
  let near: Coordinates | undefined;
  const nearArg = options.get('--near');
  if (nearArg !== undefined) {
    const parts = nearArg.split(',').map((part) => part.trim());
    const [latitude, longitude] = parts.map((part) => (part === '' ? Number.NaN : Number(part)));
    if (parts.length !== 2 || !Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
      io.error('Refused: --near must be "lat,lon".');
      return EXIT_REFUSED;
    }
    near = { latitude, longitude };
  }
  let text: string;
  try {
    text = io.readFile(recording);
  } catch {
    io.error('Failed: the recording could not be read.');
    return EXIT_FAILED;
  }
  const results = parseRecording(text);
  if (!results) {
    io.error('Failed: the recording is not a non-empty results list of points.');
    return EXIT_FAILED;
  }
  for (const line of formatReplayReport(replaySelection(results, keywords, near))) io.log(line);
  return EXIT_OK;
}

if (require.main === module) {
  process.exitCode = runReplay({
    argv: process.argv.slice(2),
    log: (line) => console.log(line),
    error: (line) => console.error(line),
    readFile: (file) => fs.readFileSync(file, 'utf8'),
  });
}
