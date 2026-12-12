// RELEASE-CANDIDATE (RC) main-call request for the extraction (W1 of the Epic 11/12 reslicing plan; throwaway POC code, nothing under apps/ or
// packages/ is modified). The production request is built by the production builder (see dump-rc.ts) and edited in memory, the same way the
// earlier arms do. Spec: rc-prompt-spec.md.
//
// RC = the POC arm G-end of arms-placement.ts (facts + stage, new instructions at the END of the prompt: that arm already combines both), with
// these deliberate differences, all decided by the owner on 2026-12-06 or forced by the schema the database already has:
//   1. no `evidence` copy field on prizes[] and promos[] (decision 9, Story 11.6): removed from the schema and from the instruction text;
//   2. `stage` uses the SIX values the database CHECK accepts (event, registration, submission, announcement, preparation, other), not the
//      POC's eight: a qualifying round and a side programme are written as `event` (findings 10.4: both count as event days, so nothing
//      downstream changes). Pass { stageValues: 'eight' } to get the exact POC enum back (code would then map the two extra values to `event`);
//   3. a new item for speaker names in the schedule `performers` array (Story 11.6), not tested anywhere in the POC;
//   4. an explicit request-level `maxOutputTokens` (decision 9). The default below is the value the POC replays ran with (the builder's
//      GEMINI_MAX_OUTPUT_TOKENS default, 8192), so it is the measured configuration, not a tuned one.
// Price tiers are NOT in this call (separate text-only call, see rc-prompt-spec.md section 6). The model is not touched here.
import { armRequest as placementArmRequest, STAGES as POC_STAGES } from './arms-placement.ts';

/** The stage values RC may emit. Same six values as `ScheduleStage` in packages/shared-types and the `schedules_stage_check` CHECK (migration 0106). */
export const RC_STAGES = ['event', 'registration', 'submission', 'announcement', 'preparation', 'other'] as const;
/** The value the POC replays ran with (production default of GEMINI_MAX_OUTPUT_TOKENS). Not a tuned value: see the spec, open point on the cap. */
export const RC_MAX_OUTPUT_TOKENS = 8192;

export interface RcOptions {
  /** 'six' (default): the database values. 'eight': the POC enum, kept for a like-for-like check against G-end. */
  stageValues?: 'six' | 'eight';
  /** Request-level output cap. */
  maxOutputTokens?: number;
}

const END_MARKER = 'Strictly adhere to the provided JSON schema.';
const must = (cond: boolean, what: string) => { if (!cond) throw new Error(`prompt anchor moved (${what}): update the POC`); };

// Text of the POC stage item (arms-placement.ts STAGE_BODY) that the six-value enum changes. Both anchors are checked.
const STAGE_TWO_EXTRA_OLD = 'event (the event day(s) themselves, the default when unsure), qualification (a qualifying round, audition, selection or heat on its own date), supporting (a side programme of the same occasion that people can attend: pre-event, workshop, talk show, closing night), registration';
const STAGE_TWO_EXTRA_NEW = 'event (the event day(s) themselves, the default when unsure; this includes a qualifying round, audition, selection or heat on its own date and a side programme of the same occasion that people can attend: pre-event, workshop, talk show, closing night), registration';
const STAGE_MAIN_OLD = 'isMainSchedule must be true only for a schedule whose stage is event, qualification or supporting.';
const STAGE_MAIN_NEW = 'isMainSchedule must be true only for a schedule whose stage is event.';
const EVIDENCE_SENTENCE = / evidence is the exact source text \(at most 120 characters\)\./g;

// New item: speaker names. NOT tested in the POC (the composer only read the `performers` the production prompt already produced).
const PERFORMERS_BLOCK = `SPEAKER NAMES (applies to the performers array of every schedule entry):
17. performers: besides artists and performers, also list in a schedule's performers array the speakers, presenters, hosts and guest stars the source names for that schedule, for example after "Bersama", "Pembicara", "Pemateri", "Narasumber", "Speaker", "Guest" or "Host". One entry per person, copied as written in the source; never invent a name. The rule about contact details and photos of a performer stays as it is.`;

/** The RC main-call request: `request` is the production request (production builder output), returned unchanged in the A arm. */
export function rcRequest(request: any, opts: RcOptions = {}) {
  const r = placementArmRequest('G-end', request) as any; // facts + stage, new instructions at the end; deep-copies `request`
  // arms-placement.ts hangs its module-level PRIZE_ITEM / PROMO_ITEM constants into the copy by reference: deep-copy again before deleting from them.
  r.responseSchema = structuredClone(r.responseSchema);
  const ev = r.responseSchema.properties.events.items.properties;
  const six = (opts.stageValues ?? 'six') === 'six';
  let text: string = r.systemInstruction;

  // 1. no evidence copy field on prizes[] and promos[] (decision 9)
  must(ev.prizes?.items?.properties?.evidence && ev.promos?.items?.properties?.evidence, 'evidence fields of prizes and promos');
  delete ev.prizes.items.properties.evidence;
  delete ev.promos.items.properties.evidence;
  must((text.match(EVIDENCE_SENTENCE) ?? []).length === 2, 'two evidence sentences in the facts items');
  text = text.replace(EVIDENCE_SENTENCE, '');

  // 2. stage: six values (the database ones)
  if (six) {
    must(JSON.stringify(ev.schedules.items.properties.stage.enum) === JSON.stringify([...POC_STAGES]), 'POC stage enum');
    ev.schedules.items.properties.stage = { type: 'STRING', enum: [...RC_STAGES] };
    must(text.includes(STAGE_TWO_EXTRA_OLD) && text.includes(STAGE_MAIN_OLD), 'stage item text');
    text = text.replace(STAGE_TWO_EXTRA_OLD, STAGE_TWO_EXTRA_NEW).replace(STAGE_MAIN_OLD, STAGE_MAIN_NEW);
  }
  must(ev.schedules.items.required.includes('stage'), 'stage required');

  // 3. speaker names, still at the end (before the closing line)
  must(text.includes(END_MARKER), 'closing line');
  text = text.replace(END_MARKER, `${PERFORMERS_BLOCK}\n\n${END_MARKER}`);

  r.systemInstruction = text;
  // 4. request-level output cap
  r.maxOutputTokens = opts.maxOutputTokens ?? RC_MAX_OUTPUT_TOKENS;
  return r;
}

/** Arm names for a future replay script: A (production, returned as is), RC (six stage values), RC8 (RC with the POC's eight stage values). */
export function rcArmRequest(arm: 'A' | 'RC' | 'RC8', request: any) {
  if (arm === 'A') return request;
  return rcRequest(request, { stageValues: arm === 'RC8' ? 'eight' : 'six' });
}
