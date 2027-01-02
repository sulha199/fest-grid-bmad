/*
 * The shape a remote answer must have before it is used (remote.ts): the fields the callers read. An answer without them would
 * otherwise surface later as a TypeError, which some callers catch and carry on from, or as a falsy value that changes what is
 * written. Extra fields are allowed. The tables are typed against the port contract, so a new field of a decision fails the build here.
 */
import type { PortName, Ports } from '@festgrid/domain/port-contract';

type Check = (value: unknown) => boolean;

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const text: Check = (value) => typeof value === 'string';
const number: Check = (value) => typeof value === 'number';
const flag: Check = (value) => typeof value === 'boolean';
const textOrNull: Check = (value) => value === null || typeof value === 'string';
/** A field that may be absent: the wire drops an `undefined` one. */
const optional =
  (check: Check): Check =>
  (value) =>
    value === undefined || check(value);
const orNull =
  (check: Check): Check =>
  (value) =>
    value === null || check(value);
/** One of the values of a union; the object makes the compiler ask for each of them. */
const oneOf =
  <T extends string>(allowed: Record<T, true>): Check =>
  (value) =>
    typeof value === 'string' && Object.hasOwn(allowed, value);
const listOf =
  (check: Check): Check =>
  (value) =>
    Array.isArray(value) && value.every(check);
const fields =
  (checks: Record<string, Check>): Check =>
  (value) =>
    isObject(value) && Object.entries(checks).every(([key, check]) => check(value[key]));

type Dedup = Ports['dedup'];
type PairDecision = Awaited<ReturnType<Dedup['decidePairs']>>[number];
type MonthDecision = Awaited<ReturnType<Dedup['decideMonthPlaceholders']>>[number];
type TierMerge = Awaited<ReturnType<Dedup['mergePostTiers']>>;
type MergeDecision = TierMerge['decision'];
type MergedEvent = NonNullable<TierMerge['merged']>[number];
type BuiltTier = TierMerge['builtTiers'][number];
type GroupPlan = Awaited<ReturnType<Ports['eventGroups']['planGroup']>>;
type PlanOf<A extends GroupPlan['action']> = Extract<GroupPlan, { action: A }>;
/** A check for each field of `T`, no more and no fewer. */
type Table<T> = Record<keyof T, Check>;

const tier = oneOf<PairDecision['today']['tier']>({ high: true, mid: true, low: true });
const requestParts = { systemInstruction: text, responseSchema: isObject, maxOutputTokens: number };

const matchDecision = fields({
  score: number,
  scoredTier: tier,
  tier,
  promotedByRule: flag,
  promotionRule: orNull(oneOf<NonNullable<PairDecision['today']['promotionRule']>>({ 'mid-to-high': true, 'stub-repeat': true })),
  stubRepeat: flag,
  venueMatch: flag,
  venueConflict: flag,
} satisfies Table<PairDecision['today']>);

const pairDecision = fields({
  today: matchDecision,
  withClue: fields({ tier, score: number } satisfies Table<PairDecision['withClue']>),
  coreGate: orNull(
    oneOf<NonNullable<PairDecision['coreGate']>>({
      'short-core': true,
      contradiction: true,
      'activity-mismatch': true,
      'no-anchor': true,
      'outside-window': true,
    })
  ),
  coreLift: flag,
} satisfies Table<PairDecision>);

const monthDecision = fields({
  today: fields({ tier, score: number } satisfies Table<MonthDecision['today']>),
  case: orNull(oneOf<NonNullable<MonthDecision['case']>>({ m1: true, m2: true, m3: true })),
  gate: orNull(
    oneOf<NonNullable<MonthDecision['gate']>>({
      'short-core': true,
      contradiction: true,
      'activity-mismatch': true,
      'venue-conflict': true,
      'country-conflict': true,
      'no-containment': true,
      'name-weak': true,
    })
  ),
  nameStrength: oneOf<MonthDecision['nameStrength']>({ strong: true, similar: true, none: true }),
  placeAnchor: flag,
  nameOnly: flag,
  lift: flag,
  final: tier,
} satisfies Table<MonthDecision>);

const mergeOutcome = oneOf<MergeDecision['outcome']>({ merge: true, no_merge: true });
const mergeDecision = fields({
  outcome: mergeOutcome,
  failed: textOrNull,
  eventCount: number,
  groups: listOf(
    fields({
      umbrella: text,
      memberIndexes: listOf(number),
      mergedIndexes: listOf(number),
      outcome: mergeOutcome,
      failed: textOrNull,
    } satisfies Table<MergeDecision['groups'][number]>)
  ),
  mergingGroups: number,
  mergedEvents: number,
  half: fields({ counted: number, total: number } satisfies Table<MergeDecision['half']>),
  modeCounts: listOf(fields({ mode: text, count: number } satisfies Table<MergeDecision['modeCounts'][number]>)),
} satisfies Table<MergeDecision>);

// A merged event goes on through the pipeline in place of the input: the fields every event has (the rest are optional).
const mergedEvents = listOf(
  fields({
    eventName: text,
    types: listOf(text),
    categories: listOf(text),
    confidenceScore: number,
    schedules: listOf(
      fields({ isMainSchedule: flag, eventStartDate: text } satisfies Partial<Table<MergedEvent['schedules'][number]>>)
    ),
  } satisfies Partial<Table<MergedEvent>>)
);
const builtTier = fields({
  label: text,
  kind: text,
  audience: text,
  conditions: optional(text),
  price: optional(number),
  startDate: optional(text),
  endDate: optional(text),
  lowConfidence: flag,
} satisfies Table<BuiltTier>);
const postTierMerge: Check = (value) =>
  fields({ decision: mergeDecision, builtTiers: listOf(builtTier) })(value) &&
  isObject(value) &&
  (value.merged === null ? (value.decision as { outcome: string }).outcome === 'no_merge' : mergedEvents(value.merged));

const groupSource = oneOf<PlanOf<'attach'>['source']>({
  SERIES_EXACT: true,
  SERIES_CONTAINMENT: true,
  SERIES_CROSS_ACCOUNT: true,
  PROGRAMME_TITLE: true,
  ACTIVITY_TYPE: true,
});
const groupPlans: Record<GroupPlan['action'], Check> = {
  none: fields({ reason: text } satisfies Table<Omit<PlanOf<'none'>, 'action'>>),
  attach: fields({ groupId: text, source: groupSource } satisfies Table<Omit<PlanOf<'attach'>, 'action'>>),
  create: fields({
    kind: oneOf<PlanOf<'create'>['kind']>({ SERIES: true, PROGRAMME: true, ACTIVITY: true }),
    source: groupSource,
    confidence: number,
    name: text,
    anchorEventId: textOrNull,
    memberEventIds: listOf(text),
  } satisfies Table<Omit<PlanOf<'create'>, 'action'>>),
};
const groupPlan: Check = (value) => isObject(value) && Object.hasOwn(groupPlans, String(value.action)) && groupPlans[value.action as GroupPlan['action']](value);

const SHAPES: { [P in PortName]: Record<keyof Ports[P], Check> } = {
  extraction: {
    mainRequestParts: fields(requestParts),
    mainUserText: text,
    postCallRequest: fields({ contents: text, ...requestParts }),
  },
  dedup: {
    decidePairs: listOf(pairDecision),
    decideMonthPlaceholders: listOf(monthDecision),
    pickMonthCandidate: textOrNull,
    decideStubRepeats: listOf(text),
    mergePostTiers: postTierMerge,
  },
  eventGroups: {
    seriesKeys: listOf(text),
    planGroup: groupPlan,
  },
};

export function answerHasShape(port: PortName, method: string, result: unknown): boolean {
  const check = (SHAPES[port] as Record<string, Check>)[method];
  return check === undefined || check(result);
}
