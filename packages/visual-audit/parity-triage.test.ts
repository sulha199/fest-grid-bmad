import test from 'node:test';
import * as assert from 'node:assert';
import { assessStaleness, groupByAnchor, hintRoots, renderFindingsMarkdown } from './src/rules/parity-triage.js';
import type { ParityCheckResult, ParityFinding } from './src/rules/prototype-parity.js';

const f = (anchor: string, property: string, live = '1px', reference = '2px'): ParityFinding => ({ anchor, property, live, reference });
const result = (findings: ParityFinding[], comparedCount = 100): ParityCheckResult => ({
  pass: findings.length === 0, findings, accepted: [], open: [], staleDeviations: [], comparedCount, message: '',
});

test('assessStaleness: within the limit is not stale', () => {
  assert.strictEqual(assessStaleness(result([f('a', 'x')], 100)).stale, false);
  assert.strictEqual(assessStaleness(result(Array.from({ length: 10 }, (_, i) => f('a', `p${i}`)), 1000)).stale, false);
});

test('assessStaleness: more than 10 differences is stale, whatever the ratio', () => {
  const v = assessStaleness(result(Array.from({ length: 11 }, (_, i) => f('a', `p${i}`)), 5000));
  assert.strictEqual(v.stale, true);
  assert.match(v.reason, /11 differences/);
});

test('assessStaleness: more than 10 % of the compared values is stale even with few differences', () => {
  assert.strictEqual(assessStaleness(result(Array.from({ length: 6 }, (_, i) => f('a', `p${i}`)), 50)).stale, true);
  assert.strictEqual(assessStaleness(result(Array.from({ length: 5 }, (_, i) => f('a', `p${i}`)), 50)).stale, false);
});

test('assessStaleness: the real first run of the compact card (64 of 252) is stale', () => {
  assert.strictEqual(assessStaleness(result(Array.from({ length: 64 }, (_, i) => f('a', `p${i}`)), 252)).stale, true);
});

test('assessStaleness: nothing compared gives ratio 0, never NaN', () => {
  assert.strictEqual(assessStaleness(result([], 0)).ratio, 0);
});

test('hintRoots: a position difference after a style or size difference is likely derived; one before any is a root', () => {
  const list = [f('card', 'box.x'), f('title', 'font-size'), f('title', 'box.height'), f('venue', 'box.y'), f('venue', 'box.x')];
  const h = hintRoots(list);
  assert.deepStrictEqual(h.roots.map((x) => `${x.anchor}.${x.property}`), ['card.box.x', 'title.font-size', 'title.box.height']);
  assert.deepStrictEqual(h.likelyDerived.map((x) => `${x.anchor}.${x.property}`), ['venue.box.y', 'venue.box.x']);
});

test('groupByAnchor keeps anchor order', () => {
  const g = groupByAnchor([f('b', 'x'), f('a', 'y'), f('b', 'z')]);
  assert.deepStrictEqual(g.map((x) => [x.anchor, x.findings.length]), [['b', 2], ['a', 1]]);
});

test('renderFindingsMarkdown: table with hints, escaped pipes, and the ledger summary', () => {
  const r = result([f('a', 'font-size'), f('a', 'box.x', 'a|b', '2px')]);
  r.accepted = [{ ...f('z', 'p'), reason: 'r' }];
  const md = renderFindingsMarkdown(r, assessStaleness(r));
  assert.match(md, /\| a \| font-size \| 1px \| 2px \| check first \|/);
  assert.match(md, /a\\\|b/);
  assert.match(md, /likely derived/);
  assert.match(md, /1 accepted, 0 open/);
});

test('renderFindingsMarkdown: a clean run says so', () => {
  const r = result([]);
  assert.match(renderFindingsMarkdown(r, assessStaleness(r)), /No unrecorded difference/);
});
