/*
 * The contracts of the three ports of the backend pipeline (extraction, dedup, event grouping): their interfaces and argument types.
 * Types plus the list of method names; no rule lives here. An implementation may run in the same process or behind a JSON boundary
 * (wire.ts), so every argument and answer is plain data.
 */
import type { EventGroupDetectorInstants, GroupCandidate, GroupEventFacts, GroupPlan } from '../events/event-group-types.js';
import type { EventTier } from '../events/event-tiers.js';
import type {
  CoreNameMatchDecision,
  CoreNameMatchInput,
  MonthPlaceholderCandidate,
  MonthPlaceholderDecision,
  MonthPlaceholderInput,
  StubRepeatInput,
  StubRepeatReason,
  TierMergeDecision,
} from '../events/match-types.js';
import type { GeminiEventPayload } from '../events/types.js';

/** The values the main prompt interpolates from outside. */
export interface ExtractionPromptContext {
  /** The post's publish date, `YYYY-MM-DD`. */
  publishDate: string;
  /** The live `env.maxExtractedEventsPerPost`. */
  maxEvents: number;
  /**
   * The category glossary as `renderEventCategoryGlossary()` returns it, rendered once by the builder: the one place that
   * formats it (AD-44 Rule 4). A variant places it BEFORE the publish date in its text (prefix caching).
   */
  categoryGlossary: string;
}

export interface ExtractionRequestParts {
  systemInstruction: string;
  responseSchema: unknown;
  maxOutputTokens: number;
}

/** One location line of a post-extraction request. The caller owns the `id`: it maps the answer back by it. */
export interface LocationItem {
  id: string;
  location: string;
  event: string;
  eventArea: string | null;
  hashtags: string[];
}

/** The post-extraction requests: one event (S), two or more (X), and the per-event tier call. */
export type PostCallRequestInput =
  | { call: 'S'; caption: string; eventName: string; priceTexts: readonly string[]; items: readonly LocationItem[] }
  | { call: 'X'; caption: string; eventNames: readonly string[]; items: readonly LocationItem[] }
  | { call: 'tier'; caption: string; eventNames: readonly string[] };

export type PostCallRequest = { contents: string } & ExtractionRequestParts;

export interface ExtractionPort {
  /** The system side of the main extraction request of one post. */
  mainRequestParts(context: ExtractionPromptContext, limits: { geminiMaxOutputTokens: number }): Promise<ExtractionRequestParts>;
  /** The user text of the main request. `accountName` is `''` when the post has none. */
  mainUserText(input: { accountName: string; caption: string }): Promise<string>;
  /** One request of the post-extraction call. */
  postCallRequest(input: PostCallRequestInput): Promise<PostCallRequest>;
}

export interface PostTierMerge {
  decision: TierMergeDecision;
  /** The events after the merge, or `null` when nothing merged (use the input). */
  merged: GeminiEventPayload[] | null;
  /** The tiers of the events the merge built; empty when nothing merged. */
  builtTiers: EventTier[];
}

export interface DedupPort {
  /** The tier of each event pair, with and without the core-name clue. */
  decidePairs(inputs: readonly CoreNameMatchInput[]): Promise<CoreNameMatchDecision[]>;
  /** Rule M for each pair where one side only knows the month. */
  decideMonthPlaceholders(inputs: readonly MonthPlaceholderInput[]): Promise<MonthPlaceholderDecision[]>;
  /** The id of the one candidate rule M reports or uses. */
  pickMonthCandidate(candidates: readonly MonthPlaceholderCandidate[]): Promise<string | null>;
  /** For each pair of stub events, whether they are repeats of one another. */
  decideStubRepeats(inputs: readonly StubRepeatInput[]): Promise<StubRepeatReason[]>;
  /** The tier merge of the events of ONE post. The input is not mutated. */
  mergePostTiers(events: GeminiEventPayload[], caption: string | null | undefined): Promise<PostTierMerge>;
}

export interface EventGroupsPort {
  /** The series key of each event name, `''` when a name has none. Each answer is at the index of its name. */
  seriesKeys(names: readonly string[]): Promise<string[]>;
  /** What to do with one event, given the candidates the caller fetched. */
  planGroup(event: GroupEventFacts, candidates: GroupCandidate[], instants: EventGroupDetectorInstants): Promise<GroupPlan>;
}

export interface Ports {
  extraction: ExtractionPort;
  dedup: DedupPort;
  eventGroups: EventGroupsPort;
}

export type PortName = keyof Ports;

/** Every method of every port; `true` marks a batch method, which answers its one array argument item by item. */
export const PORT_METHODS = {
  extraction: { mainRequestParts: false, mainUserText: false, postCallRequest: false },
  dedup: { decidePairs: true, decideMonthPlaceholders: true, pickMonthCandidate: false, decideStubRepeats: true, mergePostTiers: false },
  eventGroups: { seriesKeys: true, planGroup: false },
} as const satisfies { [P in PortName]: Record<keyof Ports[P], boolean> };
