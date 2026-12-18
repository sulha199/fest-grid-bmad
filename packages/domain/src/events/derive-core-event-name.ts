import type { ActivityType } from './extraction-facts.js';
import { normalizeCoreEventName } from './extraction-facts.js';

/**
 * Story 11.11 (AD-60, owner answer Q3 2026-12-18): the code rule that fills `core_event_name` and `activity_type` of an event stored
 * before the second call existed. Ported from the POC core-name rule (activity words are removed from the name), but the stored value is
 * the READABLE name, never the POC's comparison key (a trailing parenthesis is dropped only together with a removed cue). The rule never returns `NONE` (only the model does) and never guesses a type: with
 * no cue word the core name is the whole name and the type is `null`. First fill only; Story 11.15 fills what this leaves empty.
 * Pure and dependency-free.
 */

interface Cue {
  type: ActivityType | null;
  /** Whole-word, case-insensitive phrase. */
  pattern: RegExp;
}

// Listed in priority order: the first type that has a match wins. A phrase is removed whether or not its type wins.
const CUES: readonly Cue[] = [
  // No bare `rpc` and no `early bird` (owner, code review 2026-12-18): an organizer's abbreviation or a ticket word inside a real name
  // would type a main event as a pickup or a registration post, and a wrong pickup type can become a merge.
  { type: 'RACE_PACK_COLLECTION', pattern: /\b(?:pengambilan\s+)?(?:race\s*pack|racepack)(?:\s+collection)?\b/gi },
  { type: 'TECHNICAL_MEETING', pattern: /\btechnical\s+meeting\b/gi },
  { type: 'AWARDING', pattern: /\bawarding\b/gi },
  { type: 'ANNOUNCEMENT', pattern: /\b(?:announcement|pengumuman)\b/gi },
  { type: 'REGISTRATION', pattern: /\b(?:registration|pendaftaran)\b/gi },
  { type: 'OTHER', pattern: /\bbib\s+transfer\b/gi },
  // Removed from the name but setting no type.
  { type: null, pattern: /\b(?:day|hari)\s+\d+\b/gi },
];

const TRAILING_PARENTHESIS_RE = /\s*\([^()]*\)\s*$/;
const EDGE_SEPARATORS_RE = /^[\s\-:,|/]+|[\s\-:,|/]+$/g;

export interface DerivedCoreEventName {
  coreEventName: string | null;
  activityType: ActivityType | null;
}

export function deriveCoreEventName(eventName: string | null | undefined): DerivedCoreEventName {
  if (typeof eventName !== 'string') return { coreEventName: null, activityType: null };
  let text = eventName;
  let activityType: ActivityType | null = null;
  let removed = false;
  for (const cue of CUES) {
    const hit = new RegExp(cue.pattern.source, cue.pattern.flags).test(text);
    if (!hit) continue;
    removed = true;
    if (activityType === null) activityType = cue.type;
    text = text.replace(cue.pattern, ' ');
  }
  // A trailing parenthesis goes only when a cue was removed ("Race Pack (Day 1)"); on a name with no cue it is part of the name, so
  // "Run (5K)" and "Run (10K)" keep different core names.
  if (removed) text = text.replace(TRAILING_PARENTHESIS_RE, ' ');
  text = text.replace(/\s+/g, ' ').replace(EDGE_SEPARATORS_RE, '');
  return { coreEventName: normalizeCoreEventName(text), activityType };
}
