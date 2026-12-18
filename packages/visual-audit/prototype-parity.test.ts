import test from 'node:test';
import * as assert from 'node:assert';
import {
  checkParity,
  compareAnchor,
  LAYOUT_PROPERTIES,
  valuesMatch,
  DEFAULT_PARITY_TOLERANCE_PX,
  type ParityAnchorMeasure,
  type ParityMeasure,
} from './src/rules/prototype-parity.js';

const measure = (over: Partial<ParityMeasure['box']> = {}, computed: Record<string, string> = {}): ParityMeasure => ({
  box: { x: 0, y: 0, width: 100, height: 44, ...over },
  computed: { 'border-top-left-radius': '12px', 'font-weight': '700', 'box-shadow': 'none', ...computed },
});

const PROPS = ['border-top-left-radius', 'font-weight', 'box-shadow'];

const anchor = (name: string, live: ParityMeasure | null, reference: ParityMeasure | null): ParityAnchorMeasure => ({ name, live, reference });

test('valuesMatch', async (t) => {
  await t.test('identical strings match, whatever they are', () => {
    assert.strictEqual(valuesMatch('rgb(1, 2, 3)', 'rgb(1, 2, 3)', 1), true);
    assert.strictEqual(valuesMatch('700', '700', 1), true);
  });
  await t.test('px lengths match within the tolerance and fail just outside it', () => {
    assert.strictEqual(valuesMatch('12px', '13px', 1), true);
    assert.strictEqual(valuesMatch('12px', '13.01px', 1), false);
  });
  await t.test('non-px values never get a tolerance (colours, keywords, shadows)', () => {
    assert.strictEqual(valuesMatch('rgb(1, 2, 3)', 'rgb(1, 2, 4)', 100), false);
    assert.strictEqual(valuesMatch('normal', '16px', 100), false);
  });
});

test('compareAnchor', async (t) => {
  await t.test('an identical pair has no findings and counts box + css values', () => {
    const r = compareAnchor(anchor('primary', measure(), measure()), PROPS, DEFAULT_PARITY_TOLERANCE_PX);
    assert.deepStrictEqual(r.findings, []);
    assert.strictEqual(r.comparedCount, 4 + PROPS.length);
  });

  await t.test('names the property, the live value and the prototype value (the prose-drift class: radius, weight, shadow)', () => {
    const live = measure({}, { 'border-top-left-radius': '6px', 'font-weight': '500' });
    const r = compareAnchor(anchor('primary', live, measure()), PROPS, 1);
    assert.deepStrictEqual(
      r.findings.map((f) => [f.property, f.live, f.reference]),
      [
        ['border-top-left-radius', '6px', '12px'],
        ['font-weight', '500', '700'],
      ]
    );
  });

  await t.test('box edges are compared and tolerate one pixel', () => {
    assert.deepStrictEqual(compareAnchor(anchor('a', measure({ width: 101 }), measure()), [], 1).findings, []);
    const r = compareAnchor(anchor('a', measure({ width: 103, height: 40 }), measure()), [], 1);
    assert.deepStrictEqual(
      r.findings.map((f) => f.property),
      ['box.width', 'box.height']
    );
  });

  await t.test('compareBox:false skips the box (a wrapper whose box is markup-only padding) but still compares css', () => {
    const live = measure({ width: 10, height: 10 }, { 'font-weight': '500' });
    const r = compareAnchor({ ...anchor('p', live, measure()), compareBox: false }, PROPS, 1);
    assert.deepStrictEqual(r.findings.map((f) => f.property), ['font-weight']);
    assert.strictEqual(r.comparedCount, PROPS.length);
  });

  await t.test('an element missing on one side is one (element) finding, not a throw', () => {
    const noLive = compareAnchor(anchor('status', null, measure()), PROPS, 1);
    assert.deepStrictEqual(noLive.findings, [{ anchor: 'status', property: '(element)', live: 'missing', reference: 'present' }]);
    const noRef = compareAnchor(anchor('status', measure(), null), PROPS, 1);
    assert.deepStrictEqual(noRef.findings, [{ anchor: 'status', property: '(element)', live: 'present', reference: 'missing' }]);
  });

  await t.test('missing on BOTH sides is still a finding (a selector typo must not pass)', () => {
    const r = compareAnchor(anchor('typo', null, null), PROPS, 1);
    assert.strictEqual(r.findings.length, 1);
    assert.strictEqual(r.findings[0].live, 'missing');
    assert.strictEqual(r.findings[0].reference, 'missing');
  });
});

test('checkParity', async (t) => {
  await t.test('passes and reports how many values it compared', () => {
    const r = checkParity({ anchors: [anchor('primary', measure(), measure())], properties: PROPS });
    assert.strictEqual(r.pass, true);
    assert.strictEqual(r.comparedCount, 4 + PROPS.length);
    assert.match(r.message, /matches the prototype on 7 values/);
  });

  await t.test('fails when nothing was compared (no anchors proves nothing)', () => {
    const r = checkParity({ anchors: [], properties: PROPS });
    assert.strictEqual(r.pass, false);
    assert.match(r.message, /compared nothing/);
  });

  await t.test('an unaccepted difference fails and is listed in the message', () => {
    const live = measure({}, { 'box-shadow': 'rgba(0,0,0,.1) 0 4px 6px' });
    const r = checkParity({ anchors: [anchor('primary', live, measure())], properties: PROPS });
    assert.strictEqual(r.pass, false);
    assert.strictEqual(r.findings.length, 1);
    assert.match(r.message, /primary\.box-shadow live=rgba/);
  });

  await t.test('an accepted deviation moves the difference to `accepted` with its reason and the check passes', () => {
    const live = measure({ height: 90 });
    const r = checkParity({
      anchors: [anchor('bar', live, measure())],
      properties: PROPS,
      acceptedDeviations: [{ anchor: 'bar', property: 'box.height', reason: 'Layout fix L3: owner-accepted taller live bar' }],
    });
    assert.strictEqual(r.pass, true);
    assert.deepStrictEqual(r.findings, []);
    assert.strictEqual(r.accepted.length, 1);
    assert.strictEqual(r.accepted[0].reason, 'Layout fix L3: owner-accepted taller live bar');
  });

  await t.test('an accepted deviation covers only its own anchor and property', () => {
    const live = measure({ height: 90 }, { 'font-weight': '500' });
    const r = checkParity({
      anchors: [anchor('bar', live, measure()), anchor('other', measure({ height: 90 }), measure())],
      properties: PROPS,
      acceptedDeviations: [{ anchor: 'bar', property: 'box.height', reason: 'r' }],
    });
    assert.strictEqual(r.pass, false);
    assert.deepStrictEqual(
      r.findings.map((f) => `${f.anchor}.${f.property}`),
      ['bar.font-weight', 'other.box.height']
    );
  });

  await t.test('a STALE deviation (the difference is gone) fails the check, so a fixed gap cannot stay accepted', () => {
    const r = checkParity({
      anchors: [anchor('bar', measure(), measure())],
      properties: PROPS,
      acceptedDeviations: [{ anchor: 'bar', property: 'box.height', reason: 'was accepted once' }],
    });
    assert.strictEqual(r.pass, false);
    assert.strictEqual(r.staleDeviations.length, 1);
    assert.match(r.message, /stale or reason-less/);
  });

  await t.test('a deviation with a blank reason is not accepted: the difference still fails and the entry is flagged', () => {
    const r = checkParity({
      anchors: [anchor('bar', measure({ height: 90 }), measure())],
      properties: PROPS,
      acceptedDeviations: [{ anchor: 'bar', property: 'box.height', reason: '   ' }],
    });
    assert.strictEqual(r.pass, false);
    assert.strictEqual(r.findings.length, 1);
    assert.strictEqual(r.staleDeviations.length, 1);
  });

  await t.test('a missing element can be accepted through the (element) property', () => {
    const r = checkParity({
      anchors: [anchor('status', null, measure())],
      properties: PROPS,
      acceptedDeviations: [{ anchor: 'status', property: '(element)', reason: 'Status line is LIVE only (layout fix L3)' }],
    });
    assert.strictEqual(r.pass, true);
    assert.strictEqual(r.accepted.length, 1);
  });

  await t.test('the tolerance is configurable', () => {
    const live = measure({ width: 105 });
    assert.strictEqual(checkParity({ anchors: [anchor('a', live, measure())], properties: [] }).pass, false);
    assert.strictEqual(checkParity({ anchors: [anchor('a', live, measure())], properties: [], tolerancePx: 5 }).pass, true);
  });

  await t.test('an OPEN deviation does not fail the check but is reported separately from accepted ones', () => {
    const r = checkParity({
      anchors: [anchor('bar', measure({ height: 90 }), measure())],
      properties: PROPS,
      acceptedDeviations: [{ anchor: 'bar', property: 'box.height', status: 'open', reason: 'Undecided since 2026-12-18' }],
    });
    assert.strictEqual(r.pass, true);
    assert.strictEqual(r.accepted.length, 0);
    assert.strictEqual(r.open.length, 1);
    assert.match(r.message, /1 open/);
  });

  await t.test('an OPEN deviation goes stale like an accepted one, so open items can only shrink', () => {
    const r = checkParity({
      anchors: [anchor('bar', measure(), measure())],
      properties: PROPS,
      acceptedDeviations: [{ anchor: 'bar', property: 'box.height', status: 'open', reason: 'Undecided' }],
    });
    assert.strictEqual(r.pass, false);
    assert.strictEqual(r.staleDeviations.length, 1);
  });

  await t.test('a PINNED deviation covers only the values it was accepted at: further drift is a finding and the pin goes stale', () => {
    const deviation = { anchor: 'bar', property: 'box.height', live: '90px', reference: '44px', reason: 'Layout fix L3: owner-accepted taller live bar' };
    const same = checkParity({ anchors: [anchor('bar', measure({ height: 90 }), measure())], properties: PROPS, acceptedDeviations: [deviation] });
    assert.strictEqual(same.pass, true);
    const drifted = checkParity({ anchors: [anchor('bar', measure({ height: 70 }), measure())], properties: PROPS, acceptedDeviations: [deviation] });
    assert.strictEqual(drifted.pass, false);
    assert.deepStrictEqual(drifted.findings.map((f) => `${f.anchor}.${f.property}=${f.live}`), ['bar.box.height=70px']);
    assert.strictEqual(drifted.staleDeviations.length, 1);
  });

  await t.test('an UNPINNED deviation still hides further drift (why a ledger entry should carry its values)', () => {
    const r = checkParity({
      anchors: [anchor('bar', measure({ height: 70 }), measure())],
      properties: PROPS,
      acceptedDeviations: [{ anchor: 'bar', property: 'box.height', reason: 'Layout fix L3: owner-accepted taller live bar' }],
    });
    assert.strictEqual(r.pass, true);
  });

  await t.test('compareBox as an array compares only those edges (an icon: size is the contract, position follows its button)', () => {
    const moved = { ...anchor('icon', measure({ x: 10, y: 10 }), measure()), compareBox: ['width', 'height'] as const };
    assert.strictEqual(checkParity({ anchors: [moved], properties: [] }).findings.length, 0);
    const resized = { ...anchor('icon', measure({ width: 16 }), measure()), compareBox: ['width', 'height'] as const };
    assert.deepStrictEqual(checkParity({ anchors: [resized], properties: [] }).findings.map((f) => f.property), ['box.width']);
  });

  await t.test('LAYOUT_PROPERTIES holds only markup-independent sizing, never colour, shadow, radius or padding', () => {
    assert.deepStrictEqual([...LAYOUT_PROPERTIES], ['font-size', 'line-height']);
  });
});
