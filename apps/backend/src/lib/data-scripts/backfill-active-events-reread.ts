/**
 * Story 11.15 -- layer 2 of the active-event backfill: fills the facts a re-read of captions and images found, where the stored value is
 * empty. The model is NOT called here (the harness plan is deterministic and cannot call one): the re-read is done beforehand by
 * `scripts/layer2-reread.ts`, which writes one answer file per post into the answers folder (`LAYER2_ANSWERS_DIR`, default the git-ignored
 * `apps/backend/.layer2-answers`, the SAME default the reader uses, whatever the working directory). This definition only READS that folder;
 * it refuses a missing or empty folder and a folder inside the repository unless it is the git-ignored default or lies under a `private` folder (git-ignore status and symlinks are not checked), and prints the folder it read. It takes no flags: for a reader run with `--answers-dir`, set `LAYER2_ANSWERS_DIR` to the line the reader printed. A data script through the Story 0.55 harness:
 *
 *   npx tsx scripts/run-data-script.ts src/lib/data-scripts/backfill-active-events-reread.ts          (dry run; DATABASE_URL = the `backup_ro` URL)
 *   ... --apply --expect-plan <fingerprint> --rollback-dir <a folder outside the repository>          (needs DATA_SCRIPT_WRITER_DATABASE_URL)
 *   ... --restore <rollback-file> [--apply]
 *
 * Rules (FR142, AD-62):
 *  - Active events only (`selectActiveEventIds`); a past event is neither read nor written.
 *  - Every written field is filled ONLY where empty, never replaced, never united: `core_event_name`, `activity_type` (the model's `NONE`
 *    counts), `prizes`, `promos`, `inclusions`, `is_free`, `event_tiers` (two or more, none stored: no tier merge) and, per schedule row,
 *    `performers` (paired to the stored row by date and title). The decision looks at the CURRENT stored value at plan time.
 *  - An event with several source posts is filled from each post's answer in a fixed order (the primary post, then publish time, then
 *    id); each field takes the first non-empty value.
 *  - Never written: `ticket_price`, `registration_audience`, `participation_mode`, `stage`, `stage_source`, dates, titles, locations.
 *    `STAGE_WRITES_ENABLED` and `TIER_MERGE_ENABLED` are neither read nor changed.
 *  - `is_free` is never filled when any schedule row holds a ticket price or the event has two or more paid tiers (stored, or filled by this plan).
 *  - The `highlight` columns are planned from the PLANNED state with the same pure functions `refreshEventDerivedFields` uses, so the stored
 *    highlight is reproducible from stored facts. The schedule flags (`is_display`, `is_main_schedule`) are planned from the STORED activity
 *    type and core name, never from a value this plan writes: the schedule and event updates are separate guarded writes, and a flag must not
 *    apply when the event update was skipped. The 5-minute `healDisplayFlags` sweep (or a second run) moves the flags to a filled activity type.
 *  - The plan prints a coverage report (counts only) with `console.log`.
 *
 * This module imports nothing that opens a database connection (not `db/client.js`): the runner imports the definition before any refusal check.
 */
import { asc, inArray } from 'drizzle-orm';
import { eventPosts, events, posts, schedules } from '@festgrid/database';
import {
  HIGHLIGHT_RULES_VERSION,
  composeHighlight,
  computeDisplayFlags,
  decideLayer2Fills,
  priceBlocksIsFree,
  readStoredEventTiers,
  matchExtractedSchedulesToRows,
  pairPostEventsToItems,
  type Layer2AnswerFacts,
  type Layer2EventField,
  type Layer2StoredEvent,
} from '@festgrid/domain';
import { REEXTRACT_MAX_CAROUSEL_IMAGES } from '@festgrid/domain/posts';
import type { DataScriptDefinition, PlannedChange, PlannedUpdate } from './data-script-harness.js';
import { selectActiveEventIds } from './active-selector.js';
import { buildDisplayFlagInput, buildHighlightFacts, sortStoredSchedules, type StoredScheduleFacts } from '../events/event-derived-fields-input.js';
import { answersDirAllowed, defaultAnswersDir, readAnswers, type Layer2AnswerEvent } from '../layer2/layer2-answer.js';
import { selectLayer2Sources } from '../layer2/select-layer2-posts.js';
import { selectRescrapeShortlist } from '../layer2/select-rescrape-shortlist.js';

const BATCH_SIZE = 200;
const SHORTLIST_ID_LIMIT = 50;

interface ScheduleRow extends StoredScheduleFacts {
  eventId: string;
  stageSource: string;
  isDisplay: boolean;
  isMainSchedule: boolean;
}

export interface RereadCoverage {
  eventsScanned: number;
  answersRead: number;
  answersMalformed: number;
  answersStale: number;
  pairing: Record<string, number>;
  filled: Record<string, number>;
  alreadyHad: Record<string, number>;
  performersFilled: number;
  schedulePairsAmbiguous: number;
  coreNameBefore: number;
  /** Names this plan fills (layer 2); `coreNameBefore` is what was stored already (layer 1 and earlier). */
  coreNameFilled: number;
  coreNameAfter: number;
  coreNameLeftEmpty: number;
  coreNameSkippedUnguardable: number;
  eventsUnguardable: number;
  scheduleRowsByOutcome: Record<string, number>;
  eventRowsByOutcome: Record<string, number>;
}

function bump(counts: Record<string, number>, key: string, by = 1): void {
  counts[key] = (counts[key] ?? 0) + by;
}

function isBlank(value: string | null | undefined): boolean {
  return value === null || value === undefined || value.trim() === '';
}

/**
 * A jsonb column as the harness wants it (null, an array or an object): the double-encoded string is parsed. `usable` is false for anything
 * the plan cannot read. The JSON text "null" (and SQL NULL) read as an EMPTY value. The driver already decodes a stored jsonb string "null"
 * to null, so such a row plans like an empty one; the harness guard for null is `IS NULL`, which cannot match that stored text, so the
 * apply skips the row as changed-since-plan (counted, never overwritten). A harness change is out of this story's scope.
 */
export function jsonbOf(raw: unknown): { usable: boolean; value: unknown } {
  if (raw === null || raw === undefined) return { usable: true, value: null };
  let value = raw;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      return { usable: false, value: null };
    }
  }
  if (value === null) return { usable: true, value: null };
  return typeof value === 'object' ? { usable: true, value } : { usable: false, value: null };
}

/** The folder the reader wrote into: the same default function as the reader, refused when it is inside the repository and not git-ignored. */
export function answersDir(env: NodeJS.ProcessEnv = process.env): string {
  const dir = defaultAnswersDir(env);
  if (!answersDirAllowed(dir)) {
    throw new Error('Refused: the answers folder must be outside the repository (or in a private folder, or the git-ignored default).');
  }
  return dir;
}

export function printRereadCoverage(coverage: RereadCoverage, log: (line: string) => void = console.log): void {
  const sorted = (counts: Record<string, number>) => Object.entries(counts).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join(' ') || 'none';
  log(`active events scanned: ${coverage.eventsScanned}`);
  log(`answers read: ${coverage.answersRead}, malformed: ${coverage.answersMalformed}, stale (no event pairs): ${coverage.answersStale}`);
  log(`answer events by pairing outcome: ${sorted(coverage.pairing)}`);
  log(`fields filled by event count: ${sorted(coverage.filled)}`);
  log(`fields the event already had (left alone): ${sorted(coverage.alreadyHad)}`);
  log(`schedule performers filled: ${coverage.performersFilled}, schedule pairs ambiguous: ${coverage.schedulePairsAmbiguous}`);
  log(`events skipped as unguardable: ${coverage.eventsUnguardable}`);
  log(
    `core_event_name coverage: filled before ${coverage.coreNameBefore}, after ${coverage.coreNameAfter}, left empty ${coverage.coreNameLeftEmpty}, skipped as unguardable ${coverage.coreNameSkippedUnguardable} (of ${coverage.eventsScanned})`,
  );
  log(
    `core_event_name by layer: already stored (layer 1 and earlier) ${coverage.coreNameBefore}, filled by this plan (layer 2) ${coverage.coreNameFilled}, left empty ${coverage.coreNameLeftEmpty}`,
  );
  log(`schedule rows to change by outcome: ${sorted(coverage.scheduleRowsByOutcome)}`);
  log(`events to change by outcome: ${sorted(coverage.eventRowsByOutcome)}`);
}

function answerFactsOf(event: Layer2AnswerEvent): Layer2AnswerFacts {
  return {
    coreEventName: event.coreEventName,
    activityType: event.activityType as Layer2AnswerFacts['activityType'],
    prizes: event.prizes as Layer2AnswerFacts['prizes'],
    promos: event.promos as Layer2AnswerFacts['promos'],
    inclusions: event.inclusions,
    isFree: event.isFree,
    eventTiers: event.eventTiers as Layer2AnswerFacts['eventTiers'],
  };
}

interface Candidate {
  eventId: string;
  order: { primary: boolean; publishedAt: string; postId: string };
  answerEvent: Layer2AnswerEvent;
}

export const definition: DataScriptDefinition = {
  name: 'backfill-active-events-reread',
  tables: { schedules, events },
  async plan(executor, { now }) {
    const activeIds = await selectActiveEventIds(executor, { now });
    const active = new Set(activeIds);
    const changes: PlannedChange[] = [];
    const coverage: RereadCoverage = {
      eventsScanned: activeIds.length,
      answersRead: 0,
      answersMalformed: 0,
      answersStale: 0,
      pairing: {},
      filled: {},
      alreadyHad: {},
      performersFilled: 0,
      schedulePairsAmbiguous: 0,
      coreNameBefore: 0,
      coreNameFilled: 0,
      coreNameAfter: 0,
      coreNameLeftEmpty: 0,
      coreNameSkippedUnguardable: 0,
      eventsUnguardable: 0,
      scheduleRowsByOutcome: {},
      eventRowsByOutcome: {},
    };

    const folder = answersDir();
    // A reader run from another working directory used to leave this folder empty: say which folder is read, and refuse an empty one.
    console.log(`answers folder: ${folder}`);
    const { answers, malformed } = readAnswers(folder);
    if (answers.length === 0 && malformed === 0) {
      throw new Error('Refused: the answers folder is missing or holds no answer file (run scripts/layer2-reread.ts --read first, or set LAYER2_ANSWERS_DIR).');
    }
    coverage.answersRead = answers.length;
    coverage.answersMalformed = malformed;

    // 1. Pair each answer's events to the stored events of its post.
    const candidates = new Map<string, Candidate[]>();
    for (let start = 0; start < answers.length; start += BATCH_SIZE) {
      const batch = answers.slice(start, start + BATCH_SIZE);
      const postIds = batch.map((a) => a.postId);
      const postRows = await executor.select({ id: posts.id, publishedAt: posts.publishedAt }).from(posts).where(inArray(posts.id, postIds));
      const publishedAt = new Map(postRows.map((row) => [row.id, row.publishedAt.toISOString()]));
      const links = await executor
        .select({ eventId: eventPosts.eventId, postId: eventPosts.postId })
        .from(eventPosts)
        .where(inArray(eventPosts.postId, postIds));
      const primaries = await executor.select({ id: events.id, postId: events.postId }).from(events).where(inArray(events.postId, postIds));
      const eventsOfPost = new Map<string, Set<string>>();
      const primaryOf = new Map<string, string>(); // eventId -> primary postId
      for (const link of links) eventsOfPost.set(link.postId, (eventsOfPost.get(link.postId) ?? new Set()).add(link.eventId));
      for (const row of primaries) {
        if (!row.postId) continue;
        eventsOfPost.set(row.postId, (eventsOfPost.get(row.postId) ?? new Set()).add(row.id));
        primaryOf.set(row.id, row.postId);
      }
      const allEventIds = [...new Set([...eventsOfPost.values()].flatMap((set) => [...set]))];
      const eventInfo = allEventIds.length
        ? await executor.select({ id: events.id, eventName: events.eventName, deletedAt: events.deletedAt }).from(events).where(inArray(events.id, allEventIds))
        : [];
      const infoOf = new Map(eventInfo.map((row) => [row.id, row]));
      const dateRows = allEventIds.length
        ? await executor.select({ eventId: schedules.eventId, start: schedules.eventStartDate }).from(schedules).where(inArray(schedules.eventId, allEventIds))
        : [];
      const datesOf = new Map<string, string[]>();
      for (const row of dateRows) datesOf.set(row.eventId, [...(datesOf.get(row.eventId) ?? []), row.start]);

      for (const answer of batch) {
        const existing = [...(eventsOfPost.get(answer.postId) ?? [])]
          .filter((id) => infoOf.has(id))
          .sort()
          .map((id) => ({ id, eventName: infoOf.get(id)!.eventName, startDates: datesOf.get(id) ?? [], deleted: infoOf.get(id)!.deletedAt !== null }));
        const pairing = pairPostEventsToItems(
          existing,
          answer.events.map((event, index) => ({ index, eventName: event.eventName, startDates: event.startDates })),
        );
        let usable = 0;
        for (const item of pairing.items) {
          if (item.kind === 'reuse' && active.has(item.eventId)) {
            usable += 1;
            bump(coverage.pairing, 'reuse');
            const list = candidates.get(item.eventId) ?? [];
            list.push({
              eventId: item.eventId,
              order: { primary: primaryOf.get(item.eventId) === answer.postId, publishedAt: publishedAt.get(answer.postId) ?? '', postId: answer.postId },
              answerEvent: answer.events[item.index],
            });
            candidates.set(item.eventId, list);
          } else bump(coverage.pairing, item.kind === 'reuse' ? 'reuse-not-active' : item.kind);
        }
        bump(coverage.pairing, 'orphan', pairing.orphanEventIds.length);
        if (usable === 0) coverage.answersStale += 1;
      }
    }

    // 2. Fill, event by event, in batches.
    for (let start = 0; start < activeIds.length; start += BATCH_SIZE) {
      const batch = activeIds.slice(start, start + BATCH_SIZE);
      const eventRows = await executor
        .select({
          id: events.id,
          eventName: events.eventName,
          types: events.types,
          activityType: events.activityType,
          coreEventName: events.coreEventName,
          prizes: events.prizes,
          promos: events.promos,
          inclusions: events.inclusions,
          isFree: events.isFree,
          registrationAudience: events.registrationAudience,
          eventTiers: events.eventTiers,
          highlight: events.highlight,
          highlightRulesVersion: events.highlightRulesVersion,
        })
        .from(events)
        .where(inArray(events.id, batch));
      const scheduleRows: ScheduleRow[] = await executor
        .select({
          id: schedules.id,
          eventId: schedules.eventId,
          stage: schedules.stage,
          datePrecision: schedules.datePrecision,
          stageSource: schedules.stageSource,
          title: schedules.title,
          eventStartDate: schedules.eventStartDate,
          eventEndDate: schedules.eventEndDate,
          eventStartTime: schedules.eventStartTime,
          performers: schedules.performers,
          ticketPrice: schedules.ticketPrice,
          isDisplay: schedules.isDisplay,
          isMainSchedule: schedules.isMainSchedule,
        })
        .from(schedules)
        .where(inArray(schedules.eventId, batch))
        .orderBy(asc(schedules.eventStartDate), asc(schedules.id));
      const rowsOf = new Map<string, ScheduleRow[]>();
      for (const row of scheduleRows) rowsOf.set(row.eventId, [...(rowsOf.get(row.eventId) ?? []), row]);
      const byId = new Map(eventRows.map((row) => [row.id, row]));

      for (const eventId of batch) {
        const event = byId.get(eventId);
        if (!event) continue;
        if (!isBlank(event.coreEventName)) coverage.coreNameBefore += 1;
        const prizes = jsonbOf(event.prizes);
        const promos = jsonbOf(event.promos);
        const tiersJson = jsonbOf(event.eventTiers);
        const unguardable = !prizes.usable || !promos.usable || !tiersJson.usable;
        const mine = candidates.get(eventId);
        const rows = sortStoredSchedules(rowsOf.get(eventId) ?? []);
        const hasTicketPrice = rows.some((row) => !isBlank(row.ticketPrice));
        let running: Layer2StoredEvent = {
          hasTicketPrice,
          coreEventName: event.coreEventName,
          activityType: event.activityType,
          prizes: event.prizes,
          promos: event.promos,
          inclusions: event.inclusions,
          isFree: event.isFree,
          eventTiers: event.eventTiers,
        };
        const filledFields = new Set<Layer2EventField>();
        const plannedPerformers = new Map<string, string[]>();

        if (mine && unguardable) coverage.eventsUnguardable += 1;
        if (mine && !unguardable) {
          const ordered = [...mine].sort(
            (a, b) =>
              Number(b.order.primary) - Number(a.order.primary) || a.order.publishedAt.localeCompare(b.order.publishedAt) || a.order.postId.localeCompare(b.order.postId),
          );
          const alreadyHad = new Set<Layer2EventField>();
          for (const candidate of ordered) {
            const decision = decideLayer2Fills(running, answerFactsOf(candidate.answerEvent));
            running = { ...running, ...decision.fills };
            for (const field of Object.keys(decision.fills) as Layer2EventField[]) filledFields.add(field);
            for (const field of decision.keptStored) if (!filledFields.has(field)) alreadyHad.add(field);
            // Performers: only an empty row, one answer fills a row at most.
            const match = matchExtractedSchedulesToRows(
              rows.map((r) => ({ id: r.id, title: r.title, eventStartDate: r.eventStartDate })),
              candidate.answerEvent.schedules.map((s, index) => ({ index, title: s.title, eventStartDate: s.eventStartDate })),
            );
            coverage.schedulePairsAmbiguous += match.ambiguous;
            for (const pair of match.pairs) {
              const row = rows.find((r) => r.id === pair.rowId)!;
              const names = candidate.answerEvent.schedules[pair.scheduleIndex].performers;
              if ((row.performers ?? []).every((name) => name.trim() === '') && !plannedPerformers.has(row.id) && names.length > 0) plannedPerformers.set(row.id, [...names]);
            }
          }
          // A paid tier filled from a LATER answer can contradict an `is_free` filled from an earlier one: the price wins.
          if (filledFields.has('isFree') && priceBlocksIsFree({ hasTicketPrice, tiers: readStoredEventTiers(running.eventTiers) })) {
            filledFields.delete('isFree');
            running = { ...running, isFree: event.isFree };
          }
          for (const field of filledFields) bump(coverage.filled, field);
          for (const field of alreadyHad) bump(coverage.alreadyHad, field);
          if (plannedPerformers.size > 0) bump(coverage.filled, 'performers');
          coverage.performersFilled += plannedPerformers.size;
        }

        const anythingFilled = filledFields.size > 0 || plannedPerformers.size > 0;
        const coreName = anythingFilled && !unguardable ? running.coreEventName : event.coreEventName;
        if (mine && !unguardable && filledFields.has('coreEventName')) coverage.coreNameFilled += 1;
        if (!isBlank(coreName)) coverage.coreNameAfter += 1;
        else if (unguardable) coverage.coreNameSkippedUnguardable += 1;
        else coverage.coreNameLeftEmpty += 1;
        if (!anythingFilled || unguardable) continue;

        // 3. Derived columns on the planned state.
        const plannedEvent = {
          ...event,
          coreEventName: running.coreEventName,
          activityType: running.activityType,
          prizes: running.prizes,
          promos: running.promos,
          inclusions: running.inclusions,
          isFree: running.isFree,
          eventTiers: running.eventTiers,
        };
        const plannedRows: ScheduleRow[] = rows.map((r) => (plannedPerformers.has(r.id) ? { ...r, performers: plannedPerformers.get(r.id)! } : r));
        // The schedule updates and the event update are separate guarded writes (the harness guard sees one table), so a schedule update must
        // never rest on an event value that this plan writes: the flags are computed with the STORED activity type and core name (the other
        // flag inputs, `types` and `registrationAudience`, are never written). A row's own planned performers are in its own guarded update.
        // When the event update is skipped at apply, nothing is half-applied; when it applies, the 5-minute `healDisplayFlags` sweep (or a
        // second run of this script) brings the flags to the new activity type.
        const flagEvent = { ...plannedEvent, activityType: event.activityType, coreEventName: event.coreEventName };
        const flags = computeDisplayFlags(buildDisplayFlagInput(flagEvent, plannedRows));
        const flagOf = new Map(flags.map((f) => [f.id, f]));
        const highlight = composeHighlight(buildHighlightFacts(plannedEvent, plannedRows), 'card');

        // 4. Schedule updates.
        const scheduleUpdates: Array<{ update: PlannedUpdate; becomesMain: boolean; stopsBeingMain: boolean }> = [];
        for (const row of rows) {
          const flag = flagOf.get(row.id);
          const after: Record<string, unknown> = {};
          if (plannedPerformers.has(row.id)) after.performers = plannedPerformers.get(row.id);
          if (flag && flag.isDisplay !== row.isDisplay) after.isDisplay = flag.isDisplay;
          if (flag && flag.isMainSchedule !== row.isMainSchedule) after.isMainSchedule = flag.isMainSchedule;
          const keys = Object.keys(after);
          if (keys.length === 0) continue;
          const current: Record<string, unknown> = { performers: row.performers, isDisplay: row.isDisplay, isMainSchedule: row.isMainSchedule };
          const guardable: Record<string, unknown> = {
            performers: row.performers,
            stage: row.stage,
            stageSource: row.stageSource,
            title: row.title,
            eventStartDate: row.eventStartDate,
            eventEndDate: row.eventEndDate,
            ticketPrice: row.ticketPrice,
          };
          const filledRow = 'performers' in after;
          scheduleUpdates.push({
            update: {
              kind: 'update',
              table: 'schedules',
              id: row.id,
              before: Object.fromEntries(keys.map((k) => [k, current[k]])),
              after,
              guard: Object.fromEntries(Object.entries(guardable).filter(([k]) => !keys.includes(k))),
              outcome: filledRow ? 'performers-filled' : 'flags-only',
            },
            becomesMain: after.isMainSchedule === true,
            stopsBeingMain: after.isMainSchedule === false,
          });
          bump(coverage.scheduleRowsByOutcome, filledRow ? 'performers-filled' : 'flags-only');
        }
        // The partial unique index checks per row: rows that stop being main first, the row that becomes main last.
        const orderedUpdates = [
          ...scheduleUpdates.filter((u) => u.stopsBeingMain),
          ...scheduleUpdates.filter((u) => !u.stopsBeingMain && !u.becomesMain),
          ...scheduleUpdates.filter((u) => u.becomesMain),
        ];
        for (const { update } of orderedUpdates) changes.push(update);

        // 5. Event update.
        const eventAfter: Record<string, unknown> = {};
        const written: Record<string, unknown> = {
          coreEventName: event.coreEventName,
          activityType: event.activityType,
          prizes: prizes.value,
          promos: promos.value,
          inclusions: event.inclusions,
          isFree: event.isFree,
          eventTiers: tiersJson.value,
          highlight: event.highlight,
          highlightRulesVersion: event.highlightRulesVersion,
        };
        for (const field of filledFields) eventAfter[field] = (running as unknown as Record<string, unknown>)[field];
        if (highlight !== event.highlight) eventAfter.highlight = highlight;
        if (event.highlightRulesVersion !== HIGHLIGHT_RULES_VERSION) eventAfter.highlightRulesVersion = HIGHLIGHT_RULES_VERSION;
        const eventKeys = Object.keys(eventAfter);
        if (eventKeys.length === 0) continue;
        const facts = filledFields.size > 0;
        bump(coverage.eventRowsByOutcome, facts ? 'facts-filled' : 'highlight-only');
        changes.push({
          kind: 'update',
          table: 'events',
          id: eventId,
          before: Object.fromEntries(eventKeys.map((k) => [k, written[k]])),
          after: eventAfter,
          guard: Object.fromEntries(
            Object.entries({ eventName: event.eventName, types: event.types, registrationAudience: event.registrationAudience, ...written }).filter(([k]) => !eventKeys.includes(k)),
          ),
          outcome: facts ? 'facts-filled' : 'highlight-only',
        });
      }
    }
    printRereadCoverage(coverage);
    // The shortlist of posts worth re-scraping (AC 3): counts and the first ids only; the owner picks from it with the reader script.
    const sources = await selectLayer2Sources(executor, { now, maxCarouselImages: REEXTRACT_MAX_CAROUSEL_IMAGES });
    const byKind: Record<string, number> = {};
    for (const post of sources.posts.values()) bump(byKind, post.kind);
    const shortlist = selectRescrapeShortlist(sources, now);
    console.log(`source posts by kind: ${Object.entries(byKind).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join(' ') || 'none'}`);
    console.log(`re-scrape shortlist: ${shortlist.length} posts; first ${Math.min(SHORTLIST_ID_LIMIT, shortlist.length)} ids: ${shortlist.slice(0, SHORTLIST_ID_LIMIT).join(', ') || 'none'}`);
    return changes;
  },
};
