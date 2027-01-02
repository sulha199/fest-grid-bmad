/*
 * The shape a remote answer must have before it is used (remote.ts): the fields the callers read. An answer without them would
 * otherwise surface later as a TypeError, which some callers catch and carry on from. Extra fields are allowed.
 */
import type { PortName, Ports } from '@festgrid/domain/port-contract';

type Check = (value: unknown) => boolean;

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const text: Check = (value) => typeof value === 'string';
const number: Check = (value) => typeof value === 'number';
const flag: Check = (value) => typeof value === 'boolean';
const textOrNull: Check = (value) => value === null || typeof value === 'string';
const oneOf =
  (...allowed: string[]): Check =>
  (value) =>
    typeof value === 'string' && allowed.includes(value);
const listOf =
  (check: Check): Check =>
  (value) =>
    Array.isArray(value) && value.every(check);
const fields =
  (checks: Record<string, Check>): Check =>
  (value) =>
    isObject(value) && Object.entries(checks).every(([key, check]) => check(value[key]));

const tier = oneOf('high', 'mid', 'low');
const decided = fields({ tier, score: number });
const requestParts = { systemInstruction: text, responseSchema: isObject, maxOutputTokens: number };

const mergeDecision = fields({
  outcome: oneOf('merge', 'no_merge'),
  failed: textOrNull,
  eventCount: number,
  groups: listOf(isObject),
  mergingGroups: number,
  mergedEvents: number,
  half: fields({ counted: number, total: number }),
  modeCounts: listOf(fields({ mode: text, count: number })),
});
const mergedEvents = listOf(fields({ eventName: text, schedules: listOf(isObject) }));
const postTierMerge: Check = (value) =>
  fields({ decision: mergeDecision, builtTiers: listOf(isObject) })(value) &&
  isObject(value) &&
  (value.merged === null ? (value.decision as { outcome: string }).outcome === 'no_merge' : mergedEvents(value.merged));

const groupPlans: Record<string, Check> = {
  none: fields({ reason: text }),
  attach: fields({ groupId: text, source: text }),
  create: fields({ kind: text, source: text, confidence: number, name: text, anchorEventId: textOrNull, memberEventIds: listOf(text) }),
};
const groupPlan: Check = (value) => isObject(value) && Object.hasOwn(groupPlans, String(value.action)) && groupPlans[String(value.action)]!(value);

const SHAPES: { [P in PortName]: Record<keyof Ports[P], Check> } = {
  extraction: {
    mainRequestParts: fields(requestParts),
    mainUserText: text,
    postCallRequest: fields({ contents: text, ...requestParts }),
  },
  dedup: {
    decidePairs: listOf(fields({ today: decided, withClue: decided, coreGate: textOrNull, coreLift: flag })),
    decideMonthPlaceholders: listOf(fields({ today: decided, case: textOrNull, gate: textOrNull, lift: flag, placeAnchor: flag, final: tier })),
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
