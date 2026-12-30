import { resolveTodayISO } from '../events/buildEventsQueryCondition.js';
import { DEFAULT_DISCOVERY_CONFIG, type BuildSlot, type DiscoveryConfig } from './config.js';
import { compareByDate, compareText, startsWithin } from './dates.js';
import { seededHash } from './seeded-order.js';
import { buildInterestModel, isInArea, selectDemotedIds } from './signals.js';
import type { BuildBucketInput, DiscoveryCandidate, DiscoveryLists } from './types.js';

/** Which slot order a build follows (AC 2 of Story 15.1). */
type BuildPath = 'SIGNAL' | 'NO_SIGNAL' | 'ANONYMOUS';

interface Item {
  candidate: DiscoveryCandidate;
  interest: number;
  inArea: boolean;
  /** Has a religion or holiday category (the 20% cap). */
  neutral: boolean;
  postedMs: number | null;
  exploreKey: number;
}

type Groups = Record<'M' | 'S' | 'N' | 'X' | 'D', Item[]>;

/** Where a slot looks, in order: its own group, the match group, then the date order. */
const CHAINS: Record<BuildSlot, readonly (keyof Groups)[]> = {
  M: ['M', 'D'],
  S: ['S', 'M', 'D'],
  N: ['N', 'M', 'D'],
  X: ['X', 'M', 'D'],
  D: ['D'],
};

interface RankContext {
  path: BuildPath;
  slots: readonly BuildSlot[];
  today: string;
  seed: string;
  config: DiscoveryConfig;
  discoveredIds: readonly string[];
  signalEventIds: readonly string[];
  interestOf: (candidate: DiscoveryCandidate) => number;
  limit: number;
  areas: BuildBucketInput['areas'];
  browserLocation: BuildBucketInput['browserLocation'];
}

/** An unparseable time sorts like a missing one, so the comparator stays a total order. */
function parsePostedAt(postedAt: string | null): number | null {
  if (postedAt === null) return null;
  const ms = Date.parse(postedAt);
  return Number.isNaN(ms) ? null : ms;
}

function matchTier(item: Item): number {
  if (item.interest > 0) return item.inArea ? 0 : 1;
  return 2;
}

function compareMatch(a: Item, b: Item): number {
  return (
    matchTier(a) - matchTier(b) || b.interest - a.interest || compareByDate(a.candidate, b.candidate)
  );
}

function compareNewlyPosted(a: Item, b: Item): number {
  if (a.postedMs === null || b.postedMs === null) {
    if (a.postedMs === b.postedMs) return compareText(a.candidate.id, b.candidate.id);
    return a.postedMs === null ? 1 : -1;
  }
  return b.postedMs - a.postedMs || compareText(a.candidate.id, b.candidate.id);
}

function compareExploration(a: Item, b: Item): number {
  return a.exploreKey - b.exploreKey || compareText(a.candidate.id, b.candidate.id);
}

/** Every group is sorted once per list; the slot filler only walks them. */
function buildGroups(items: Item[], ctx: RankContext, soon: ReadonlySet<string>): Groups {
  const signalPath = ctx.path === 'SIGNAL';
  const byDate = (a: Item, b: Item) => compareByDate(a.candidate, b.candidate);
  const areaFirst = (a: Item, b: Item) => Number(b.inArea) - Number(a.inArea) || byDate(a, b);
  return {
    M: signalPath ? items.filter((i) => i.interest > 0 || i.inArea).sort(compareMatch) : [],
    S: items.filter((i) => soon.has(i.candidate.id)).sort(byDate),
    N: [...items].sort(compareNewlyPosted),
    X: signalPath ? items.filter((i) => i.interest === 0).sort(compareExploration) : [],
    D: [...items].sort(ctx.path === 'NO_SIGNAL' ? areaFirst : byDate),
  };
}

/** A walkable group: `start` skips the items already placed. */
interface Cursor {
  items: Item[];
  start: number;
}

class ListFiller {
  readonly placed: Item[] = [];
  private readonly placedIds = new Set<string>();
  private readonly perAccount = new Map<string, number>();

  constructor(
    private readonly limit: number,
    private readonly ctx: RankContext,
  ) {}

  get full(): boolean {
    return this.placed.length >= this.limit;
  }

  /** Fills from one pool until it runs out or the list is full; the caps see the whole list. */
  fill(pool: Groups): void {
    const cursors = {} as Record<keyof Groups, Cursor>;
    for (const key of Object.keys(pool) as (keyof Groups)[]) cursors[key] = { items: pool[key], start: 0 };
    while (!this.full) {
      const slot = this.ctx.slots[this.placed.length % this.ctx.slots.length];
      const chain = CHAINS[slot].map((key) => cursors[key]);
      const pick = this.pickAllowed(chain) ?? this.pickAnyway(chain);
      if (pick === undefined) return;
      this.place(pick);
    }
  }

  private skipPlaced(cursor: Cursor): void {
    while (cursor.start < cursor.items.length && this.placedIds.has(cursor.items[cursor.start].candidate.id)) {
      cursor.start++;
    }
  }

  /** The first candidate of the chain that breaks no cap. */
  private pickAllowed(chain: Cursor[]): Item | undefined {
    for (const cursor of chain) {
      this.skipPlaced(cursor);
      for (let i = cursor.start; i < cursor.items.length; i++) {
        const item = cursor.items[i];
        if (!this.placedIds.has(item.candidate.id) && this.allowed(item)) return item;
      }
    }
    return undefined;
  }

  /** Nothing can take the slot without a cap: the caps give way, the list is never short. */
  private pickAnyway(chain: Cursor[]): Item | undefined {
    for (const cursor of chain) {
      this.skipPlaced(cursor);
      if (cursor.start < cursor.items.length) return cursor.items[cursor.start];
    }
    return undefined;
  }

  private allowed(item: Item): boolean {
    const { config } = this.ctx;
    const recent = this.placed.slice(Math.max(0, this.placed.length - (config.capWindowCards - 1)));
    const accountId = item.candidate.accountId;
    if (accountId !== null) {
      if (recent.filter((r) => r.candidate.accountId === accountId).length >= config.accountCapPerWindow) return false;
      if ((this.perAccount.get(accountId) ?? 0) >= config.accountCapPerList) return false;
    }
    return !(item.neutral && recent.filter((r) => r.neutral).length >= config.neutralCapPerWindow);
  }

  private place(item: Item): void {
    this.placed.push(item);
    this.placedIds.add(item.candidate.id);
    const accountId = item.candidate.accountId;
    if (accountId !== null) this.perAccount.set(accountId, (this.perAccount.get(accountId) ?? 0) + 1);
  }
}

function rankList(raw: readonly DiscoveryCandidate[], ctx: RankContext): string[] {
  const { config } = ctx;
  const seen = new Set<string>();
  const items: Item[] = [];
  const neutralCategories = new Set(config.neutralCategories);
  for (const candidate of raw) {
    if (seen.has(candidate.id)) continue;
    seen.add(candidate.id);
    const interest = ctx.interestOf(candidate);
    items.push({
      candidate,
      interest,
      inArea: ctx.path !== 'ANONYMOUS' && isInArea(candidate, ctx.areas, ctx.browserLocation, config),
      neutral: candidate.categories.some((category) => neutralCategories.has(category)),
      postedMs: parsePostedAt(candidate.postedAt),
      exploreKey: interest === 0 ? seededHash(ctx.seed, ctx.today, candidate.id) : 0,
    });
  }

  const demoted = selectDemotedIds({
    discoveredIds: ctx.discoveredIds,
    candidates: raw,
    signalEventIds: ctx.signalEventIds,
    today: ctx.today,
    config,
  });
  const soon = new Set(
    items.filter((i) => startsWithin(i.candidate, ctx.today, config.startingSoonDays)).map((i) => i.candidate.id),
  );
  const filler = new ListFiller(ctx.limit, ctx);
  filler.fill(buildGroups(items.filter((i) => !demoted.has(i.candidate.id)), ctx, soon));
  filler.fill(buildGroups(items.filter((i) => demoted.has(i.candidate.id)), ctx, soon));
  return filler.placed.map((item) => item.candidate.id);
}

/**
 * `buildBucket` (AD-64 rules 3 to 9, Story 15.1): ranks each list's candidates independently and
 * returns per list at most `limit` ids (default `maxNewIdsPerList`). The first ids are the same
 * for any limit. Pure and deterministic: no clock read, no randomness (exploration is a seeded
 * hash of user, viewer day and event id).
 *
 * Three paths (owner answer 2026-12-24): a `USER` with a counting signal follows the slot mix of
 * `slotsBuild`; a `USER` with none follows ranking example 9 (in area by date, then the rest by
 * date); `ANONYMOUS` ignores signals, areas and the browser location and follows `slotsAnonymous`.
 *
 * Candidates per list: the caller hands over one array per list, already visible and already in
 * the list's window; this module writes no time filter (AD-64 rule 9).
 */
export function buildBucket(input: BuildBucketInput): DiscoveryLists<string[]> {
  const { config = DEFAULT_DISCOVERY_CONFIG } = input;
  const anonymous = input.mode === 'ANONYMOUS';
  const model = buildInterestModel(anonymous ? [] : input.signals, input.notInterested, input.now, config);
  let path: BuildPath = 'SIGNAL';
  if (anonymous) path = 'ANONYMOUS';
  else if (model.countingEvents === 0) path = 'NO_SIGNAL';
  const slotsByPath: Record<BuildPath, readonly BuildSlot[]> = {
    SIGNAL: config.slotsBuild,
    NO_SIGNAL: config.slotsNoSignalUser,
    ANONYMOUS: config.slotsAnonymous,
  };
  const ctx: RankContext = {
    path,
    slots: slotsByPath[path],
    today: resolveTodayISO(input.now, input.timeZone),
    seed: input.userSeed,
    config,
    // The anonymous list keeps no record of discovered events (FR152).
    discoveredIds: anonymous ? [] : input.discoveredIds,
    signalEventIds: anonymous ? [] : [...input.signals.map((signal) => signal.eventId), ...(input.openedIds ?? [])],
    interestOf: model.interestOf,
    limit: input.limit ?? config.maxNewIdsPerList,
    areas: anonymous ? [] : input.areas,
    browserLocation: anonymous ? null : input.browserLocation,
  };
  return {
    anytime: rankList(input.candidates.anytime, ctx),
    today: rankList(input.candidates.today, ctx),
    next7: rankList(input.candidates.next7, ctx),
  };
}
