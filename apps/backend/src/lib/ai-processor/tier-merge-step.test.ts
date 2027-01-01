import test from 'node:test';
import * as assert from 'node:assert';
import type { GeminiEventPayload } from '@festgrid/domain';
import { countEventsAfterTierMerge, runTierMergeStep } from './tier-merge-step.js';
import { RemotePortError, setPortInvoker } from '../ports/remote.js';
import { loadBackendEnv } from '../../env.js';

// Story 11.23 (AD-62): the shadow step. Fictional fixtures only: the names below are unique placeholder strings so a leak into a log line is caught.

const NAME_A = 'Zebra Festival - 3K Fun Run';
const NAME_B = 'Zebra Festival - 5K Race';
const PLACE = 'Quokka Field Number Seven';
const CAPTION = 'Narwhal caption text that must never be logged, Rp 150.000';

function event(name: string, mode: string, extra: Partial<GeminiEventPayload> = {}): GeminiEventPayload {
  return {
    eventName: name,
    types: ['COMPETITION'],
    categories: ['OTHER'],
    schedules: [{ isMainSchedule: true, stage: 'event', eventStartDate: '2027-03-01', title: 'Day', location: PLACE, ticketPrice: 'Rp 150.000' }],
    confidenceScore: 0.9,
    participationMode: mode as never,
    ...extra,
  };
}

function capture(t: test.TestContext) {
  const info: string[] = [];
  const warn: string[] = [];
  t.mock.method(console, 'info', (line: string) => info.push(String(line)));
  t.mock.method(console, 'warn', (line: string) => warn.push(String(line)));
  return { info, warn };
}

test('switch off: events come back untouched (same array), one decision line, nothing leaked', async (t) => {
  const { info } = capture(t);
  const events = [event(NAME_A, 'move'), event(NAME_B, 'compete')];
  const snapshot = JSON.stringify(events);
  const out = await runTierMergeStep(events, { postId: 'post-1', sourceText: CAPTION, tierMergeEnabled: false });
  assert.strictEqual(out, events);
  assert.strictEqual(JSON.stringify(events), snapshot);
  assert.strictEqual(info.length, 1);
  assert.strictEqual(
    info[0],
    '[tierMerge] post=post-1 switch=off decision=merge failed=none events=2 groups=1 merging_groups=1 merged_events=2 half=1/2 ' +
      'modes=compete:1,move:1 tiers=2 priced_tiers=2 vendor_sponsor_tiers=0'
  );
  for (const secret of ['Zebra', 'Quokka', 'Narwhal', '150', '3K', 'Fun Run']) assert.ok(!info[0].includes(secret), `the line must not carry "${secret}"`);
});

test('switch on: the merged array replaces the events and the line says so', async (t) => {
  const { info } = capture(t);
  const events = [event(NAME_A, 'move'), event(NAME_B, 'compete'), event('Other Fest - Band A', 'move')];
  const out = await runTierMergeStep(events, { postId: 'post-2', sourceText: CAPTION, tierMergeEnabled: true });
  assert.notStrictEqual(out, events);
  assert.strictEqual(out.length, 2);
  assert.strictEqual(out[0].eventName, 'Zebra Festival');
  assert.strictEqual(out[0].eventTiers?.length, 2);
  assert.strictEqual(out[1], events[2]);
  assert.strictEqual(events.length, 3);
  assert.match(info[0], /switch=on decision=merge failed=none events=3 /);
  assert.match(info[0], /tiers=2 priced_tiers=2 vendor_sponsor_tiers=0$/);
});

test('a decision that does not merge logs the first failing condition and counts no tiers (on and off)', async (t) => {
  const { info } = capture(t);
  const events = [event('Run - 5K', 'move'), event('Run - 10K', 'move', { location: undefined, schedules: [{ isMainSchedule: true, eventStartDate: '2027-03-01' }] })];
  for (const enabled of [false, true]) {
    assert.strictEqual(await runTierMergeStep(events, { postId: 'post-3', tierMergeEnabled: enabled }), events);
  }
  assert.match(info[0], /switch=off decision=no_merge failed=place events=2 groups=1 merging_groups=0 merged_events=0 half=2\/2 modes=move:2 tiers=0 priced_tiers=0 vendor_sponsor_tiers=0$/);
  assert.match(info[1], /switch=on decision=no_merge failed=place/);
});

test('vendor and sponsor tiers are counted, labels and prices never', async (t) => {
  const { info } = capture(t);
  const events = [
    event('Bazaar - Booth 3x3', 'enjoy', { registrationAudience: 'VENDOR' }),
    event('Bazaar - Gold Package', 'enjoy', { registrationAudience: 'SPONSOR' }),
    event('Bazaar - 5K Visit', 'move', { registrationAudience: 'PUBLIC' }),
  ];
  await runTierMergeStep(events, { postId: 'post-4', tierMergeEnabled: false });
  assert.match(info[0], /tiers=3 priced_tiers=3 vendor_sponsor_tiers=2$/);
});

test('a post with fewer than two events is not a decision: no line, events returned as they are', async (t) => {
  const { info, warn } = capture(t);
  const one = [event('Solo - 5K', 'move')];
  assert.strictEqual(await runTierMergeStep(one, { postId: 'post-5', tierMergeEnabled: true }), one);
  const none: GeminiEventPayload[] = [];
  assert.strictEqual(await runTierMergeStep(none, { postId: 'post-5', tierMergeEnabled: true }), none);
  assert.deepStrictEqual([info.length, warn.length], [0, 0]);
});

test('a failure leaves the events and logs the error class name only, never the message', async (t) => {
  const { info, warn } = capture(t);
  const events = [event(NAME_A, 'move'), event(NAME_B, 'compete')];
  Object.defineProperty(events[0], 'eventName', {
    get() {
      throw new RangeError('secret caption fragment Narwhal');
    },
  });
  assert.strictEqual(await runTierMergeStep(events, { postId: 'post-6', tierMergeEnabled: true }), events);
  assert.deepStrictEqual(warn, ['[tierMerge] post=post-6 outcome=failed reason=RangeError']);
  assert.strictEqual(info.length, 0);
});

test('a failure that is not an Error logs its type', async (t) => {
  const { warn } = capture(t);
  const events = [event(NAME_A, 'move'), event(NAME_B, 'compete')];
  Object.defineProperty(events[0], 'eventName', {
    get() {
      throw 'plain string';
    },
  });
  assert.strictEqual(await runTierMergeStep(events, { postId: 'post-7', tierMergeEnabled: false }), events);
  assert.deepStrictEqual(warn, ['[tierMerge] post=post-7 outcome=failed reason=string']);
});

test('the switch is read from the environment when the caller passes none: only the exact string "true" is on', async (t) => {
  const { info } = capture(t);
  const original = process.env.TIER_MERGE_ENABLED;
  try {
    const cases: Array<[string | undefined, boolean]> = [[undefined, false], ['false', false], ['TRUE', false], ['', false], ['true', true]];
    for (const [value, expected] of cases) {
      if (value === undefined) delete process.env.TIER_MERGE_ENABLED;
      else process.env.TIER_MERGE_ENABLED = value;
      assert.strictEqual(loadBackendEnv().tierMergeEnabled, expected, `value ${value}`);
      info.length = 0;
      await runTierMergeStep([event(NAME_A, 'move'), event(NAME_B, 'compete')], { postId: 'post-8' });
      assert.match(info[0], expected ? /switch=on/ : /switch=off/);
    }
  } finally {
    if (original === undefined) delete process.env.TIER_MERGE_ENABLED;
    else process.env.TIER_MERGE_ENABLED = original;
  }
});

test('PORTS_MODE=remote and no answer: thrown with the switch on, events unchanged with it off', async (t) => {
  capture(t);
  const saved = { mode: process.env.PORTS_MODE, fn: process.env.PORTS_FN };
  t.after(() => {
    setPortInvoker(undefined);
    for (const [key, value] of [['PORTS_MODE', saved.mode], ['PORTS_FN', saved.fn]] as const) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  process.env.PORTS_MODE = 'remote';
  process.env.PORTS_FN = 'fictional-worker';
  setPortInvoker(async () => ({ FunctionError: 'Unhandled' }));
  const events = [event(NAME_A, 'move'), event(NAME_B, 'compete')];

  await assert.rejects(runTierMergeStep(events, { postId: 'post-9', tierMergeEnabled: true }), RemotePortError);
  await assert.rejects(countEventsAfterTierMerge(events, { tierMergeEnabled: true }), RemotePortError);
  assert.strictEqual(await runTierMergeStep(events, { postId: 'post-9', tierMergeEnabled: false }), events);
  assert.strictEqual(await countEventsAfterTierMerge(events, { tierMergeEnabled: false }), 2);
});
