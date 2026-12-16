/*
 * Story 11.1 (AC 1) -- locks the WHOLE production extraction request, byte for byte, for seven made-up inputs.
 *
 * The prompt is fragile: on 2026-11-10 one added schema field collapsed a multi-event poster into one event in 17-50% of runs
 * while the unit tests stayed green. This test compares `JSON.stringify(request)` (contents and part order, systemInstruction,
 * responseSchema with property order, responseMimeType, maxOutputTokens) with committed fixtures. There is deliberately NO
 * "update the goldens" switch: the fixtures change only in the story that changes the prompt on purpose, through the replay
 * gate (AD-61, Story 11.2), with the gate report attached.
 *
 * Fixtures: `__fixtures__/extraction-request-lock/`. A request file holds `systemInstruction` and `responseSchema` by reference
 * (`@<file>`) so the two big texts exist once and a failing diff is readable.
 */
import test from 'node:test';
import * as assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LOCK_CASES, buildLockCaseSerialized } from './build-gemini-request.request-lock.cases.js';

const FIXTURE_DIR = join(__dirname, '__fixtures__', 'extraction-request-lock');

const FAILURE_MESSAGE =
  'the production extraction prompt or schema changed: a change goes through the replay gate (AD-61, Story 11.2); update the fixtures in that story, not here';

function readFixture(name: string): string {
  return readFileSync(join(FIXTURE_DIR, name), 'utf8');
}

/** The golden serialized request: the request file with its two `@file` references replaced by the referenced texts. */
function goldenSerialized(caseId: string): string {
  const ref = JSON.parse(readFixture(`request-${caseId}.json`)) as Record<string, unknown>;
  const resolved: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(ref)) {
    if (key === 'systemInstruction' && typeof value === 'string' && value.startsWith('@')) {
      resolved[key] = readFixture(value.slice(1));
    } else if (key === 'responseSchema' && typeof value === 'string' && value.startsWith('@')) {
      resolved[key] = JSON.parse(readFixture(value.slice(1)));
    } else {
      resolved[key] = value;
    }
  }
  return JSON.stringify(resolved);
}

test('production extraction request lock (Story 11.1, AC 1)', async (t) => {
  for (const c of LOCK_CASES) {
    await t.test(`${c.id}: the serialized request equals its golden fixture`, async () => {
      const { serialized } = await buildLockCaseSerialized(c);
      const golden = goldenSerialized(c.id);
      assert.ok(serialized === golden, `${c.id}: ${FAILURE_MESSAGE}`);
    });
  }

  await t.test('the cases cover what the story names (not vacuous)', async () => {
    assert.deepStrictEqual(LOCK_CASES.map((c) => c.id), ['L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'L7']);
    const l2 = await buildLockCaseSerialized(LOCK_CASES[1]);
    assert.strictEqual(l2.request.maxOutputTokens, 8192, 'Story 11.4: the request-level cap of the variant wins over GEMINI_MAX_OUTPUT_TOKENS (4096 in this case)');
    assert.match(String(l2.request.systemInstruction), /Do not extract more than 3 events total/);
    assert.match(String(l2.request.systemInstruction), /published on 2027-01-05/);
    assert.strictEqual(l2.request.contents, 'Account Name Metadata: "Test Display Name"\nPost Content:\n"Second made-up caption\nwith a second line"');
    const l3 = await buildLockCaseSerialized(LOCK_CASES[2]);
    assert.ok(String(l3.request.contents).includes('"(no caption)"'));
    const l6 = await buildLockCaseSerialized(LOCK_CASES[5]);
    assert.ok(Array.isArray(l6.request.contents) && l6.request.contents.length === 4);
    assert.ok(String(JSON.stringify(l6.request.contents)).includes(Buffer.from('blurred(fake-bytes-of-fake-cover.jpg)').toString('base64')));
    const l7 = await buildLockCaseSerialized(LOCK_CASES[6]);
    assert.ok(Array.isArray(l7.request.contents) && l7.request.contents.length === 3);
  });

  await t.test('negative control: a one-character prompt change is detected', async () => {
    const { serialized } = await buildLockCaseSerialized(LOCK_CASES[0]);
    assert.ok(serialized !== goldenSerialized('L1').replace('expert event', 'expert Event'), 'the comparison must bite on a one-character change');
  });
});
