import test from 'node:test';
import assert from 'node:assert/strict';
import * as path from 'node:path';
import * as fs from 'node:fs';
import { importSpecifiers } from '../src/lib/test-support/source-scan.js';
import type { GeoapifyGeocodeResult } from '../src/lib/geolocation/geoapify-client.js';
import { EXIT_FAILED, EXIT_OK, EXIT_REFUSED, formatReplayReport, replaySelection, runReplay } from './replay-geocode-selection.js';

/** Story 11.16, Task 1.2: three fictional recordings, one per possible cause. Made-up places only; no network, no database. */
const KEYWORDS = ['Gedung Fiktif', 'Kota Contohan', 'Provinsi Rekaan'];
const NEAR = { latitude: -7, longitude: 110 };

function result(city: string, confidence: number, matchType: string, lat = -7, lon = 110): GeoapifyGeocodeResult {
  return { lat, lon, formatted: `${city} fiktif`, place_id: `p-${city}`, city, state: 'Provinsi Rekaan', country_code: 'id', rank: { confidence, match_type: matchType } };
}

test('(a) the provider returns only a wrong-city candidate: cause provider', () => {
  const report = replaySelection([result('Kota Lainnya', 0, 'full_match'), result('Kota Lainnya', 0, 'full_match')], KEYWORDS, NEAR);
  assert.equal(report.cause, 'provider');
  assert.equal(report.pickedIndex, 0);
  assert.equal(report.pickedCityVerdict, 'mismatch');
});

test('(b) the right-city candidate is there but the wrong one is ranked first: cause select-best-candidate', () => {
  const report = replaySelection([result('Kota Lainnya', 0.8, 'full_match'), result('Contohan', 0.4, 'full_match')], KEYWORDS, NEAR);
  assert.equal(report.cause, 'select-best-candidate');
  assert.equal(report.pickedIndex, 0);
  assert.equal(report.candidates[1].cityVerdict, 'match');
});

test('(b2) all candidates tie at confidence 0 and the first (wrong) one wins the tie: cause select-best-candidate', () => {
  const report = replaySelection([result('Kota Lainnya', 0, 'full_match'), result('Kota Lainnya', 0, 'full_match'), result('Contohan', 0, 'full_match')], KEYWORDS, NEAR);
  assert.equal(report.cause, 'select-best-candidate');
  assert.equal(report.pickedIndex, 0);
});

test('(c) the picked candidate fits the keywords but the trust check hides it: cause trust-check', () => {
  const report = replaySelection([result('Contohan', 0.3, 'match_by_street')], KEYWORDS, NEAR);
  assert.equal(report.cause, 'trust-check');
  assert.equal(report.pickedTrustworthy, false);
});

test('a picked candidate that matches and is trusted reports no mismatch', () => {
  const report = replaySelection([result('Contohan', 0.9, 'full_match')], KEYWORDS, NEAR);
  assert.equal(report.cause, 'no-mismatch');
  assert.equal(report.pickedTrustworthy, true);
});

test('the plausibility filter drops the fitting candidate: cause plausibility-filter', () => {
  const report = replaySelection([result('Kota Lainnya', 0.5, 'full_match'), result('Contohan', 0.3, 'full_match', 40, -70)], KEYWORDS, NEAR);
  assert.equal(report.cause, 'plausibility-filter');
  assert.equal(report.candidates[1].keptByFilter, false);
});

test('nothing plausible left: no pick, cause provider when no candidate fits and plausibility-filter when one does', () => {
  const far = (city: string) => result(city, 0.3, 'full_match', 40, -70);
  assert.deepEqual([replaySelection([far('Kota Lainnya')], KEYWORDS, NEAR).pickedIndex, replaySelection([far('Kota Lainnya')], KEYWORDS, NEAR).cause], [null, 'provider']);
  assert.equal(replaySelection([far('Contohan')], KEYWORDS, NEAR).cause, 'plausibility-filter');
});

test('a picked candidate without a city has no signal', () => {
  const noCity: GeoapifyGeocodeResult = { lat: -7, lon: 110, formatted: 'x', place_id: 'p', rank: { confidence: 1, match_type: 'full_match' } };
  assert.equal(replaySelection([noCity], KEYWORDS).cause, 'no-signal');
});

test('the report holds indices, counts and codes, never a place text or a coordinate', () => {
  const text = formatReplayReport(replaySelection([result('Kota Lainnya', 0, 'full_match'), result('Contohan', 0, 'full_match')], KEYWORDS, NEAR)).join('\n');
  assert.doesNotMatch(text, /Lainnya|Contohan|Rekaan|fiktif|-7|110/i);
  assert.match(text, /cause: select-best-candidate/);
});

test('runReplay: refusals and failures, and a normal run, with no place text in any output', () => {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'replay-'));
  const file = path.join(dir, 'recording.json');
  fs.writeFileSync(file, JSON.stringify({ results: [result('Kota Lainnya', 0, 'full_match'), result('Contohan', 0, 'full_match')] }));
  const run = (argv: string[], readFile = (p: string) => fs.readFileSync(p, 'utf8')) => {
    const out: string[] = [];
    const err: string[] = [];
    const code = runReplay({ argv, log: (l) => out.push(l), error: (l) => err.push(l), readFile });
    return { code, out: out.join('\n'), err: err.join('\n') };
  };
  const ok = run(['--recording', file, '--keywords', KEYWORDS.join('|'), '--near', '-7,110']);
  assert.equal(ok.code, EXIT_OK);
  assert.match(ok.out, /cause: select-best-candidate/);
  assert.doesNotMatch(ok.out, /Lainnya|Contohan/);
  assert.equal(run(['--recording', file]).code, EXIT_REFUSED);
  assert.equal(run(['--bogus', 'x']).code, EXIT_REFUSED);
  assert.equal(run(['--recording', file, '--recording', file, '--keywords', 'a|b']).code, EXIT_REFUSED);
  assert.equal(run(['--recording', file, '--keywords', 'a|b', '--near', 'x,y']).code, EXIT_REFUSED);
  assert.equal(run(['--recording', path.join(__dirname, 'fixtures', 'r.json'), '--keywords', 'a|b']).code, EXIT_REFUSED);
  // Review patches: a `private` segment anywhere inside the repository is not the git-ignored `<repo>/private/` folder; `--near` takes exactly two numbers; keywords go through the ladder's normalization.
  assert.equal(run(['--recording', path.join(__dirname, '..', 'src', 'private', 'r.json'), '--keywords', 'a|b']).code, EXIT_REFUSED);
  for (const near of [',', '1,2,3', '1,', ',2', ' , ', '91,0', '0,181', 'x,1']) {
    assert.equal(run(['--recording', file, '--keywords', 'a|b', '--near', near]).code, EXIT_REFUSED, `--near ${near}`);
  }
  assert.equal(run(['--recording', file, '--keywords', 'a|b', '--near', ' -7 , 110 ']).code, EXIT_OK);
  assert.equal(run(['--recording', file, '--keywords', ' | | ']).code, EXIT_REFUSED);
  assert.equal(run(['--recording', file, '--keywords', 'lokasi|  Kota   Contohan |kota contohan']).code, EXIT_OK);
  assert.equal(run(['--recording', file, '--keywords', 'a|b'], () => { throw new Error('boom'); }).code, EXIT_FAILED);
  assert.equal(run(['--recording', file, '--keywords', 'a|b'], () => 'not json').code, EXIT_FAILED);
  assert.equal(run(['--recording', file, '--keywords', 'a|b'], () => '{"results":[]}').code, EXIT_FAILED);
  assert.equal(run(['--recording', file, '--keywords', 'a|b'], () => '{"results":[{"lat":"x"}]}').code, EXIT_FAILED);
  assert.equal(run(['--recording', file, '--keywords', 'a|b'], () => JSON.stringify([result('Contohan', 1, 'full_match')])).code, EXIT_OK);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('the tool opens no network connection and no database', () => {
  const source = fs.readFileSync(path.join(__dirname, 'replay-geocode-selection.ts'), 'utf8');
  assert.doesNotMatch(source, /db\/client|fetch\(|geocodeAddress|resolveLocation\b/);
  // Any import form, also multi-line or dynamic, of a connection, the network or a geocoder module.
  assert.doesNotMatch(importSpecifiers(source).join('\n'), /db\/client|postgres|geolocation\/adapter|node:https?|undici/);
});
