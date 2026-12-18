import type { ScheduleStage } from '@festgrid/shared-types';

/**
 * Title rule v2 (Story 11.5, AD-58 Rule 1): the stage of a schedule row decided from its title and dates alone.
 * Ported from the POC `stage-classifier-v2` (tuned by reading the errors on the odd-numbered hand labels only; the even ones were the
 * held-out check) with three fixes: a ticket-sale row with one date is the event day (only when its event has no other `event` row, so
 * it lives in `classifyEventStages`, not in `classifyStage`), "collection" in a product post is an event, and an announcement mixed
 * with a presentation or a prize-giving is the final day. Pure and dependency-free.
 */

/** What the rule can return: `other` is kept for a moderator or the model (AD-58). */
export type TitleRuleStage = Exclude<ScheduleStage, 'other'>;

/** The five values the rule returns, in the POC's order (`STAGES_V2`). */
export const TITLE_RULE_STAGES: readonly TitleRuleStage[] = ['event', 'registration', 'submission', 'announcement', 'preparation'];

/** All three keys are required (a caller cannot forget the dates) and nullable. Dates are date-only strings (`YYYY-MM-DD`). */
export interface ClassifyStageInput {
  title: string | null;
  startDate: string | null;
  endDate: string | null;
}

const MAIN_DAY_RE =
  /(acara puncak|main event|match day|race day|grand final|final day|day \d+ (main|music|stage)|konser|festival opening|opening ceremony)/i;

// Fix 2: the bare word "collection" is not here; only the pickup phrases are ("collection schedule" is a pickup row too).
const PREPARATION_RE =
  /(registrasi ulang|daftar ulang|re-?registration|check-?in|penukaran|redeem|technical meeting|teknikal meeting|\btm\b|race ?pack|rpc\b|pengambilan|\b(race|kit|jersey|bib(\s+number)?|ticket|tiket|wristband)[\s-]+collection\b|\bcollection\s+schedule\b|gladi|rehearsal|check sound|load[- ]?in|briefing|rapat manajer|manager meeting|congress)/i;

const ANNOUNCEMENT_RE = /(pengumuman|announcement|announce\b)/i;

// Fix 3: a bare "awards" is a contest's name, not a prize-giving, so only "awards night" and "awards ceremony" count.
const PRIZE_OR_PRESENTATION_RE =
  /(\bpresentasi|\bpresentation|penyerahan\s+hadiah|pembagian\s+hadiah|\bawarding\b|\bawards?\s+(night|ceremony)\b|penganugerahan)/i;

const REGISTRATION_RE =
  /(pendaftaran|registrasi|registration|\bdaftar\b|register|early ?bird|presale|pre-?sale|penjualan tiket|ticket ?sale|tiket (dibuka|on ?sale)|(normal|regular|reguler) tickets?|open recruitment|last call|application|(batch|gelombang) \d+ (registration|pendaftaran)|(registration|pendaftaran) (batch|gelombang))/i;

const SUBMISSION_RE =
  /(pengumpulan|pengiriman|submission|submit|batas (akhir )?(kirim|pengumpulan)|open call|call for (papers?|entries|submission))/i;

// Fix 1 (per event, `classifyEventStages`): ticket-sale wording (the owner's list) and the registration-process words that keep a row a registration.
const TICKET_SALE_RE = /(early ?bird|pre-?sale|penjualan tiket|ticket ?sale)/i;
const REGISTRATION_PROCESS_RE = /(pendaftaran|registrasi|registration|\bdaftar\b|register|application|open recruitment)/i;

/** One date = a start date exists and the end date is empty or the same calendar day (first 10 characters; no time zone is read). */
function isOneDate(startDate: string | null, endDate: string | null): boolean {
  const start = startDate?.trim();
  if (!start) return false;
  const end = endDate?.trim();
  return !end || end.slice(0, 10) === start.slice(0, 10);
}

function classifyByTitle(title: string): TitleRuleStage {
  if (MAIN_DAY_RE.test(title)) return 'event';
  if (PREPARATION_RE.test(title)) return 'preparation';
  if (ANNOUNCEMENT_RE.test(title)) return PRIZE_OR_PRESENTATION_RE.test(title) ? 'event' : 'announcement';
  if (REGISTRATION_RE.test(title)) return 'registration';
  if (SUBMISSION_RE.test(title)) return 'submission';
  return 'event';
}

/** The stage of ONE schedule row by the title rule alone (no dates, no other rows). First match wins; never returns `other`. */
export function classifyStage(row: ClassifyStageInput): TitleRuleStage {
  return classifyByTitle(String(row.title ?? ''));
}

/**
 * The stages of all rows of ONE event, in the same order. Each row is classified by `classifyStage`; then, only when NO row of the
 * event came out `event`, every `registration` row with ticket-sale wording, no registration-process word and one date becomes `event`
 * (fix 1: a lone ticket-sale row is the event day, but not when the event has a real event-day row). Pass the rows of one event only.
 * `otherRowStages` (Story 11.11) are the stored stages of the event's rows that are NOT being classified (a model or moderator stage): an
 * `event` among them blocks the promotion the same way. Omitted, the result is exactly the one-argument result.
 */
export function classifyEventStages(rows: readonly ClassifyStageInput[], otherRowStages: readonly string[] = []): TitleRuleStage[] {
  const stages = rows.map(classifyStage);
  if (stages.includes('event') || otherRowStages.includes('event')) return stages;
  return stages.map((stage, i) => {
    const { title, startDate, endDate } = rows[i];
    const text = String(title); // a registration row always has a title: a null title is `event`
    return stage === 'registration' && TICKET_SALE_RE.test(text) && !REGISTRATION_PROCESS_RE.test(text) && isOneDate(startDate, endDate)
      ? 'event'
      : stage;
  });
}
