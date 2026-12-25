import type {
  DiscoveryCandidate,
  DiscoveryLists,
  DiscoveryNotInterested,
  DiscoverySignal,
  DiscoverySignalKind,
  BuildBucketInput,
  DiscoveryVenue,
} from '../types.js';

/** Fixed clock for every test (`testing.md`, "Time in Tests"): 24 Dec 2026, 05:00 UTC. */
export const NOW = new Date('2026-12-24T05:00:00.000Z');
export const TODAY = '2026-12-24';

/** A fictional city centre; every venue is placed relative to it. */
export const CENTRE = { latitude: -6.2, longitude: 106.8 };
const KM_PER_DEGREE_LATITUDE = 111.195;

/** A venue `km` kilometres north of the centre. */
export function venueAt(km: number): DiscoveryVenue {
  return { latitude: CENTRE.latitude + km / KM_PER_DEGREE_LATITUDE, longitude: CENTRE.longitude };
}

/** `yyyy-mm-dd` of the viewer's day plus `days`. */
export function inDays(days: number, from: string = TODAY): string {
  const [year, month, day] = from.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

export function candidate(id: string, overrides: Partial<DiscoveryCandidate> = {}): DiscoveryCandidate {
  return {
    id,
    categories: [],
    types: [],
    accountId: null,
    postedAt: null,
    startDate: inDays(60),
    datePrecision: 'day',
    venues: [],
    ...overrides,
  };
}

export function signal(
  eventId: string,
  kind: DiscoverySignalKind,
  categories: string[],
  types: string[] = [],
  at = '2026-12-20T00:00:00.000Z',
): DiscoverySignal {
  return { eventId, kind, categories, types, at };
}

export function notInterested(eventId: string, categories: string[], markedAt: string): DiscoveryNotInterested {
  return { eventId, categories, markedAt };
}

export function sameLists<T>(value: T): DiscoveryLists<T> {
  return { anytime: value, today: value, next7: value };
}

export function buildInput(overrides: Partial<BuildBucketInput> = {}): BuildBucketInput {
  return {
    mode: 'USER',
    candidates: sameLists([]),
    signals: [],
    notInterested: [],
    discoveredIds: [],
    areas: [],
    browserLocation: null,
    userSeed: 'user-1',
    now: NOW,
    timeZone: 'UTC',
    ...overrides,
  };
}

/** A saved location with a 10 km radius at the centre (the user of the worked examples). */
export const SAVED_AREA = { ...CENTRE, radiusKm: 10 };

/** The signals of the worked examples: favorite 5, read 12 s = 2, read 6 s = 1, calendar religion-only = 0. */
export const EXAMPLE_SIGNALS: DiscoverySignal[] = [
  signal('konser-rekaan', 'FAVORITE', ['MUSIC'], ['CONCERT']),
  signal('kelas-gamelan', 'READ_10S', ['MUSIC'], ['WORKSHOP']),
  signal('lari-pagi', 'READ_5S', ['SPORTS'], ['RACE']),
  signal('pengajian-contoh', 'CALENDAR', ['RELIGION_AND_SPIRITUALITY'], ['TALK']),
];

/** The seven candidates of worked example 1 (distance, days to start as in the table). */
export function example1Candidates(): DiscoveryCandidate[] {
  return [
    candidate('A', { categories: ['MUSIC'], types: ['CONCERT'], venues: [venueAt(3)], startDate: inDays(12), postedAt: '2026-12-01T00:00:00.000Z' }),
    candidate('B', { categories: ['ART'], types: ['WORKSHOP'], venues: [venueAt(4)], startDate: inDays(20), postedAt: '2026-12-02T00:00:00.000Z' }),
    candidate('C', { categories: ['MUSIC'], types: ['CONCERT'], venues: [venueAt(40)], startDate: inDays(9), postedAt: '2026-12-03T00:00:00.000Z' }),
    candidate('D', { categories: ['SPORTS'], types: ['RACE'], venues: [venueAt(6)], startDate: inDays(5), postedAt: '2026-12-04T00:00:00.000Z' }),
    candidate('E', { categories: ['ART'], types: ['EXHIBITION'], venues: [venueAt(2)], startDate: inDays(3), postedAt: '2026-12-05T00:00:00.000Z' }),
    candidate('F', { categories: ['FOOD'], types: ['BAZAAR'], venues: [venueAt(25)], startDate: inDays(2), postedAt: '2026-12-06T00:00:00.000Z' }),
    candidate('G', { categories: ['RELIGION_AND_SPIRITUALITY'], types: [], venues: [venueAt(1)], startDate: inDays(4), postedAt: '2026-12-07T00:00:00.000Z' }),
  ];
}

/** Deterministic pseudo-random numbers for generated fixtures (no `Math.random`). */
export function lcg(seed: number): () => number {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

const CATEGORIES = ['MUSIC', 'ART', 'SPORTS', 'FOOD', 'TECH', 'HOLIDAY', 'RELIGION_AND_SPIRITUALITY'];
const TYPES = ['CONCERT', 'WORKSHOP', 'RACE', 'BAZAAR', 'EXHIBITION', 'TALK'];

/** `count` fictional candidates from a seeded generator: mixed accounts, dates, venues and categories. */
export function generatedCandidates(count: number, seed: number, accounts = 40): DiscoveryCandidate[] {
  const next = lcg(seed);
  const pick = <T>(list: T[]): T => list[Math.floor(next() * list.length)];
  return Array.from({ length: count }, (_, i) => {
    const categories = [pick(CATEGORIES)];
    return candidate(`gen-${String(i).padStart(4, '0')}`, {
      categories,
      types: [pick(TYPES)],
      accountId: next() < 0.1 ? null : `account-${Math.floor(next() * accounts)}`,
      postedAt: next() < 0.1 ? null : new Date(Date.UTC(2026, 10, 1) + Math.floor(next() * 50) * 86_400_000).toISOString(),
      startDate: next() < 0.05 ? null : inDays(Math.floor(next() * 60)),
      datePrecision: next() < 0.1 ? 'month' : 'day',
      venues: next() < 0.15 ? [] : [venueAt(Math.floor(next() * 60))],
    });
  });
}
