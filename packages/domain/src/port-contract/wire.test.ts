import test from 'node:test';
import * as assert from 'node:assert';
import { PORT_METHODS } from './ports.js';
import { assertBatchAnswered, decodeWire, encodeWire, isPortMethod } from './wire.js';

test('a round trip keeps Infinity, NaN, dates and nested plain data', () => {
  const value = {
    minDayDiff: Infinity,
    low: -Infinity,
    similarity: NaN,
    createdAt: new Date('2027-05-01T10:00:00.000Z'),
    list: [1, 'a', null, true, { nested: Infinity }],
  };
  assert.deepStrictEqual(decodeWire(encodeWire(value)), value);
});

test('an invalid date stays an invalid date', () => {
  const decoded = decodeWire(encodeWire({ at: new Date('nope') })) as { at: Date };
  assert.ok(decoded.at instanceof Date && Number.isNaN(decoded.at.getTime()));
});

test('an absent property stays absent and an undefined argument becomes null', () => {
  assert.strictEqual(encodeWire({ a: undefined, b: [undefined] }), '{"b":[null]}');
});

test('a Map, a Set and an unknown tag fail', () => {
  assert.throws(() => encodeWire({ m: new Map() }), TypeError);
  assert.throws(() => encodeWire(new Set()), TypeError);
  assert.throws(() => encodeWire([{ $wire: 'number', v: '5' }]), /reserved/);
  assert.throws(() => decodeWire('{"$wire":"other","v":"1"}'), TypeError);
});

test('only the listed port methods exist', () => {
  assert.ok(isPortMethod('dedup', 'decidePairs'));
  for (const [port, method] of [
    ['dedup', 'nope'],
    ['nope', 'decidePairs'],
    ['dedup', 'toString'],
    ['toString', 'length'],
    [1, 'decidePairs'],
    ['dedup', 1],
  ]) {
    assert.strictEqual(isPortMethod(port, method), false);
  }
});

test('a batch method must answer every input', () => {
  assert.doesNotThrow(() => assertBatchAnswered('dedup', 'decidePairs', [[1, 2]], ['a', 'b']));
  assert.doesNotThrow(() => assertBatchAnswered('dedup', 'pickMonthCandidate', [[1, 2]], null));
  for (const [args, result] of [
    [[[1, 2]], ['a']],
    [[[1]], ['a', 'b']],
    [[1], ['a']],
    [[[1]], 'a'],
  ] as const) {
    assert.throws(() => assertBatchAnswered('dedup', 'decidePairs', args, result), /did not answer every input/);
  }
  assert.deepStrictEqual(
    Object.entries(PORT_METHODS).flatMap(([port, methods]) => Object.entries(methods).filter(([, batch]) => batch).map(([method]) => `${port}.${method}`)),
    ['dedup.decidePairs', 'dedup.decideMonthPlaceholders', 'dedup.decideStubRepeats', 'eventGroups.seriesKeys']
  );
});
