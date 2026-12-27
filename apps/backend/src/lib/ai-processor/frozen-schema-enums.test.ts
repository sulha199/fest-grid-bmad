import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DATE_PRECISIONS, PARTICIPATION_MODES, REGISTRATION_AUDIENCES, SCHEDULE_STAGES, type ScheduleStage } from '@festgrid/shared-types';
import { ACTIVITY_TYPES, EVENT_TIER_AUDIENCES, EVENT_TIER_KINDS, PRIZE_KINDS, PROMO_KINDS } from '@festgrid/domain/events';
import { buildPostCallSchemaS, buildPostCallSchemaTier, buildPostCallSchemaX } from './post-extraction-prompts.js';
import { buildGeminiExtractionResponseSchema } from './production-extraction-variant.js';

/**
 * Story 11.4 review round 3, patch 9 (9): the closed lists of the frozen schemas, tied once.
 *
 * The frozen response schemas cannot import the lists (their bytes are pinned by the fingerprint ratchet, and the second call repeats
 * its enums as literals), so this test is the tie: every enum a frozen schema carries must equal, in value and in order, the list the
 * domain and shared-types packages export, and the CHECK lists of migration 0110 must equal the same lists. Changing a list or a frozen
 * enum alone fails here, with the name of the one that moved. It does not change a frozen prompt, a schema or a fingerprint.
 */

// `ScheduleStage` is a hand-written union next to `SCHEDULE_STAGES`: both directions must hold at compile time (a missing or an extra
// value is a type error, the same trick as the schedule columns suite).
type StageListValue = (typeof SCHEDULE_STAGES)[number];
const stagesCoverUnion: ScheduleStage extends StageListValue ? true : never = true;
const unionCoversStages: StageListValue extends ScheduleStage ? true : never = true;

type Node = { enum?: readonly string[]; properties?: Record<string, Node>; items?: Node };
const at = (node: Node, ...path: string[]): Node => path.reduce<Node>((current, key) => (key === '[]' ? current.items! : current.properties![key]), node);

test('the stage union and SCHEDULE_STAGES say the same six values', () => {
  assert.ok(stagesCoverUnion && unionCoversStages);
});

test('the main call schema takes stage, prize kind and promo kind from the lists', () => {
  const main = buildGeminiExtractionResponseSchema() as unknown as Node;
  const event = at(main, 'events', '[]');
  assert.deepEqual(at(event, 'schedules', '[]', 'stage').enum, [...SCHEDULE_STAGES]);
  assert.deepEqual(at(event, 'prizes', '[]', 'kind').enum, [...PRIZE_KINDS]);
  assert.deepEqual(at(event, 'promos', '[]', 'kind').enum, [...PROMO_KINDS]);
});

// Story 11.34: the one field the main call gained by decision; the enum is the list, in order, and the field is optional.
test('the main call schema takes the schedule datePrecision enum from DATE_PRECISIONS, in order, and does not require it', () => {
  const main = buildGeminiExtractionResponseSchema() as unknown as Node & { required?: string[] };
  const event = at(main, 'events', '[]');
  assert.deepEqual(at(event, 'schedules', '[]', 'datePrecision').enum, [...DATE_PRECISIONS]);
  assert.deepEqual([...DATE_PRECISIONS], ['day', 'month']);
  const schedule = at(event, 'schedules', '[]') as Node & { required?: string[] };
  assert.deepEqual(schedule.required, ['isMainSchedule', 'eventStartDate', 'stage']);
});

test('arm S of the second call: activity, audience, mode and the option kind and audience equal the lists', () => {
  const s = buildPostCallSchemaS() as unknown as Node;
  assert.deepEqual(at(s, 'activityType').enum, [...ACTIVITY_TYPES]);
  assert.deepEqual(at(s, 'registrationAudience').enum, [...REGISTRATION_AUDIENCES]);
  assert.deepEqual(at(s, 'participationMode').enum, [...PARTICIPATION_MODES]);
  assert.deepEqual(at(s, 'options', '[]', 'kind').enum, [...EVENT_TIER_KINDS]);
  assert.deepEqual(at(s, 'options', '[]', 'audience').enum, [...EVENT_TIER_AUDIENCES]);
});

test('arm X of the second call: activity, audience and mode per event equal the lists', () => {
  const x = buildPostCallSchemaX(['Event A', 'Event B']) as unknown as Node;
  assert.deepEqual(at(x, 'events', '[]', 'activityType').enum, [...ACTIVITY_TYPES]);
  assert.deepEqual(at(x, 'events', '[]', 'registrationAudience').enum, [...REGISTRATION_AUDIENCES]);
  assert.deepEqual(at(x, 'events', '[]', 'participationMode').enum, [...PARTICIPATION_MODES]);
});

test('the per-event tier call: option kind and audience equal the lists', () => {
  const tier = buildPostCallSchemaTier(['Event A', 'Event B']) as unknown as Node;
  assert.deepEqual(at(tier, 'options', '[]', 'kind').enum, [...EVENT_TIER_KINDS]);
  assert.deepEqual(at(tier, 'options', '[]', 'audience').enum, [...EVENT_TIER_AUDIENCES]);
});

test('the CHECK lists of migration 0110 equal the audience and mode lists', () => {
  const sql = readFileSync(resolve(process.cwd(), '../../packages/database/migrations/0110_extraction_facts_tiers_audience_mode.sql'), 'utf8');
  const checkList = (column: string): string[] => {
    const match = new RegExp(`CHECK \\("${column}" IN \\(([^)]*)\\)\\)`).exec(sql);
    assert.ok(match, `a CHECK on ${column}`);
    return match[1].split(',').map((item) => item.trim().replace(/^'|'$/g, ''));
  };
  assert.deepEqual(checkList('registration_audience'), [...REGISTRATION_AUDIENCES]);
  assert.deepEqual(checkList('participation_mode'), [...PARTICIPATION_MODES]);
});

test('negative control: a changed list is told apart from the schema (the comparison is not vacuous)', () => {
  const s = buildPostCallSchemaS() as unknown as Node;
  assert.notDeepEqual(at(s, 'registrationAudience').enum, [...REGISTRATION_AUDIENCES, 'EXTRA']);
  assert.notDeepEqual(at(s, 'participationMode').enum, [...PARTICIPATION_MODES].reverse());
});
