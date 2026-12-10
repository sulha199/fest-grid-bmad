// SPLIT RELEASE-CANDIDATE arms for the replay gate (W2 of the Epic 11/12 reslicing plan; throwaway POC code, nothing under apps/ or packages/ and
// no tracked file is modified). arms-rc.ts is used as is: the split arms are cut out of the finished RC request, so every word of the stage item
// and of the facts items is exactly the RC wording (six stage values, no evidence, speaker item), and only the parts below are removed.
//   RC-stage : RC with ONLY the stage instruction and the schedule `stage` field (required). New text at the END, as in RC.
//   RC8-stage: the same cut from RC8 (the POC's eight stage values, owner decision 2026-12-09). There is no RC8-facts: RC-facts carries no stage text.
//   RC-facts : RC with ONLY the facts instructions (prizes, promos, inclusions, isFree) and their fields, plus the speaker-names item (performers
//              array: it is not stage, so it goes with the other non-stage additions; a stage failure is therefore traced by RC-stage alone and a
//              facts or speaker failure by RC-facts alone). No `stage` field, no stage instruction. New text at the END.
// Both keep the explicit request-level maxOutputTokens of RC (8192). Item numbers are made consecutive after the production items 1 to 11
// (RC-stage: 12; RC-facts: 12 to 15 facts, 16 speakers); RC itself keeps 12 to 15, 16 stage, 17 speakers.
// The model is never touched here: the replay harness sets it explicitly on every request.
import { rcArmRequest } from './arms-rc.ts';

export const SPLIT_ARMS = ['RC-stage', 'RC-facts', 'RC8-stage'] as const;
export type SplitArm = (typeof SPLIT_ARMS)[number];
export type GateArm = 'A' | 'RC' | 'RC8' | SplitArm;
export const GATE_ARMS: readonly GateArm[] = ['A', 'RC', 'RC8', 'RC-stage', 'RC-facts', 'RC8-stage'];

const FACTS_HEAD = 'WHAT MAKES THIS EVENT WORTH ATTENDING (';
const STAGE_HEAD = 'SCHEDULE STAGE (applies to every schedule entry in section 4):';
const SPEAKER_HEAD = 'SPEAKER NAMES (';
const END_MARKER = 'Strictly adhere to the provided JSON schema.';
const FACT_FIELDS = ['prizes', 'promos', 'inclusions', 'isFree'] as const;

const must = (cond: boolean, what: string) => { if (!cond) throw new Error(`RC text anchor moved (${what}): update arms-rc-split.ts`); };
const once = (text: string, needle: string, what: string) => {
  const i = text.indexOf(needle);
  must(i >= 0 && text.indexOf(needle, i + 1) < 0, what);
  return i;
};
function renumber(block: string, from: number, to: number, what: string) {
  const old = `\n${from}. `;
  must(block.split(old).length === 2, what);
  return block.replace(old, `\n${to}. `);
}

export function rcSplitRequest(part: 'stage' | 'facts', request: any, base: 'RC' | 'RC8' = 'RC') {
  const r = rcArmRequest(base, request) as any; // deep copy of the production request with the whole RC edit
  r.responseSchema = structuredClone(r.responseSchema);
  const text: string = r.systemInstruction;

  const iFacts = once(text, FACTS_HEAD, 'facts head');
  const iStage = once(text, STAGE_HEAD, 'stage head');
  const iSpeaker = once(text, SPEAKER_HEAD, 'speaker head');
  const iEnd = once(text, END_MARKER, 'closing line');
  must(iFacts < iStage && iStage < iSpeaker && iSpeaker < iEnd, 'block order facts, stage, speaker, closing line');
  const factsBlock = text.slice(iFacts, iStage).trimEnd();
  const stageBlock = text.slice(iStage, iSpeaker).trimEnd();
  const speakerBlock = text.slice(iSpeaker, iEnd).trimEnd();

  const ev = r.responseSchema.properties.events.items.properties;
  let kept: string;
  if (part === 'stage') {
    kept = renumber(stageBlock, 16, 12, 'stage item number 16');
    for (const f of FACT_FIELDS) { must(f in ev, `schema field ${f}`); delete ev[f]; }
    must(ev.schedules.items.properties.stage && ev.schedules.items.required.includes('stage'), 'stage field required');
  } else {
    kept = `${factsBlock}\n\n${renumber(speakerBlock, 17, 16, 'speaker item number 17')}`;
    must(ev.schedules.items.properties.stage, 'stage field');
    delete ev.schedules.items.properties.stage;
    ev.schedules.items.required = ev.schedules.items.required.filter((k: string) => k !== 'stage');
    for (const f of FACT_FIELDS) must(f in ev, `schema field ${f}`);
  }
  r.systemInstruction = `${text.slice(0, iFacts)}${kept}\n\n${text.slice(iEnd)}`;
  return r;
}

/** Request for a gate arm: A (production, returned as is), RC, RC8 (arms-rc.ts), RC-stage, RC-facts. */
export function gateArmRequest(arm: GateArm, request: any) {
  if (arm === 'RC-stage') return rcSplitRequest('stage', request);
  if (arm === 'RC8-stage') return rcSplitRequest('stage', request, 'RC8'); // owner decision 2026-12-09: eight stage values. RC-facts has no stage text, so it is the same for six and eight.
  if (arm === 'RC-facts') return rcSplitRequest('facts', request);
  return rcArmRequest(arm, request);
}
