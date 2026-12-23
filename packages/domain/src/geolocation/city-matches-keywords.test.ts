import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { checkCandidateCity, normalizePlaceName } from './city-matches-keywords.js';

// Made-up places only.
const KEYWORDS = ['Pasar Fiktif Baru', 'Kota Contohan', 'Provinsi Rekaan'];

describe('normalizePlaceName', () => {
  it('drops leading administrative words', () => {
    assert.deepEqual(normalizePlaceName('Kota Contohan'), ['contohan']);
    assert.deepEqual(normalizePlaceName('Kabupaten Contohan'), ['contohan']);
    assert.deepEqual(normalizePlaceName('Kab. Contohan'), ['contohan']);
    assert.deepEqual(normalizePlaceName('Kota Administrasi Contohan Barat'), ['contohan', 'barat']);
    assert.deepEqual(normalizePlaceName('Kota Adm. Contohan'), ['contohan']);
    assert.deepEqual(normalizePlaceName('City of Contohan'), ['contohan']);
  });

  it('drops trailing administrative words', () => {
    assert.deepEqual(normalizePlaceName('Contohan City'), ['contohan']);
    assert.deepEqual(normalizePlaceName('Contohan Regency'), ['contohan']);
  });

  it('never reduces a name to nothing and folds accents and case', () => {
    assert.deepEqual(normalizePlaceName('Kota'), ['kota']);
    assert.deepEqual(normalizePlaceName('City'), ['city']);
    assert.deepEqual(normalizePlaceName('  CONTOHÁN  '), ['contohan']);
    assert.deepEqual(normalizePlaceName('---'), []);
  });
});

describe('checkCandidateCity', () => {
  it('matches the same city whatever the administrative prefix', () => {
    assert.equal(checkCandidateCity({ city: 'Contohan' }, KEYWORDS), 'match');
    assert.equal(checkCandidateCity({ city: 'Kabupaten Contohan' }, KEYWORDS), 'match');
  });

  it('matches a district of the keyword city or a city that contains the district name (whole words)', () => {
    assert.equal(checkCandidateCity({ city: 'Contohan Selatan' }, KEYWORDS), 'match');
    assert.equal(checkCandidateCity({ city: 'Contohan' }, ['Venue', 'Contohan Selatan', 'Provinsi']), 'match');
  });

  it('rejects a candidate whose city differs from the city keyword (the case fixture)', () => {
    assert.equal(checkCandidateCity({ city: 'Kota Lainnya', province: 'Provinsi Rekaan' }, KEYWORDS), 'mismatch');
  });

  it('does not match on part of a word', () => {
    assert.equal(checkCandidateCity({ city: 'Contohanbaru' }, KEYWORDS), 'mismatch');
  });

  it('never lets an equal province rescue a different city', () => {
    assert.equal(checkCandidateCity({ city: 'Kota Lainnya', province: 'Rekaan' }, KEYWORDS), 'mismatch');
  });

  it('never rejects on a province difference alone', () => {
    assert.equal(checkCandidateCity({ city: 'Contohan', province: 'Another Language Province' }, KEYWORDS), 'match');
  });

  it('never reads the first keyword (the venue) or the last of three (the province) as the city', () => {
    assert.equal(checkCandidateCity({ city: 'Pasar Fiktif Baru' }, KEYWORDS), 'mismatch');
    assert.equal(checkCandidateCity({ city: 'Provinsi Rekaan' }, KEYWORDS), 'mismatch');
  });

  it('reads the middle keywords of four or more as city candidates', () => {
    assert.equal(checkCandidateCity({ city: 'Contohan' }, ['Venue', 'Kecamatan Satu', 'Contohan', 'Provinsi']), 'match');
  });

  it('has no signal without a candidate city', () => {
    assert.equal(checkCandidateCity({}, KEYWORDS), 'no-signal');
    assert.equal(checkCandidateCity({ city: '  ' }, KEYWORDS), 'no-signal');
    assert.equal(checkCandidateCity({ city: null }, KEYWORDS), 'no-signal');
  });

  it('has no signal without two keywords', () => {
    assert.equal(checkCandidateCity({ city: 'Contohan' }, undefined), 'no-signal');
    assert.equal(checkCandidateCity({ city: 'Contohan' }, null), 'no-signal');
    assert.equal(checkCandidateCity({ city: 'Contohan' }, []), 'no-signal');
    assert.equal(checkCandidateCity({ city: 'Contohan' }, ['Only One']), 'no-signal');
  });

  it('with exactly two keywords the second may be the city or the province', () => {
    assert.equal(checkCandidateCity({ city: 'Contohan' }, ['Venue', 'Contohan']), 'match');
    assert.equal(checkCandidateCity({ city: 'Elsewhere', province: 'Provinsi Rekaan' }, ['Venue', 'Rekaan']), 'match');
    assert.equal(checkCandidateCity({ city: 'Elsewhere', province: 'Other' }, ['Venue', 'Rekaan']), 'mismatch');
    assert.equal(checkCandidateCity({ city: 'Elsewhere' }, ['Venue', 'Rekaan']), 'mismatch');
  });

  it('a name with no Latin letters or digits (another script, symbols) gives no signal, never a mismatch (review patch)', () => {
    assert.equal(checkCandidateCity({ city: 'Contohan' }, ['Venue', '---', 'Provinsi']), 'no-signal');
    assert.equal(checkCandidateCity({ city: '---' }, KEYWORDS), 'no-signal');
    assert.equal(checkCandidateCity({ city: 'スマラン' }, KEYWORDS), 'no-signal');
    assert.equal(checkCandidateCity({ city: 'Contohan' }, ['Venue', 'スマラン', 'Provinsi']), 'no-signal');
    // One readable city keyword among unreadable ones still decides.
    assert.equal(checkCandidateCity({ city: 'Contohan' }, ['Venue', '---', 'Kota Lain', 'Provinsi']), 'mismatch');
    assert.equal(checkCandidateCity({ city: 'Contohan' }, ['Venue', '---', 'Contohan', 'Provinsi']), 'match');
  });

  it('letters Unicode does not decompose are folded, so a correct candidate is a match, not a mismatch (review round 3)', () => {
    assert.equal(checkCandidateCity({ city: 'Łódź' }, ['Venue', 'Lodz', 'Provinsi']), 'match');
    assert.equal(checkCandidateCity({ city: 'Lodz' }, ['Venue', 'Łódź', 'Provinsi']), 'match');
    assert.equal(checkCandidateCity({ city: 'Tromsø' }, ['Venue', 'Tromso', 'Provinsi']), 'match');
    assert.equal(checkCandidateCity({ city: 'Đakovo' }, ['Venue', 'Dakovo', 'Provinsi']), 'match');
    assert.equal(checkCandidateCity({ city: 'Straße' }, ['Venue', 'Strasse', 'Provinsi']), 'match');
    assert.equal(checkCandidateCity({ city: 'Içel' }, ['Venue', 'Icel', 'Provinsi']), 'match');
    assert.equal(checkCandidateCity({ city: 'Iğdır' }, ['Venue', 'Igdir', 'Provinsi']), 'match');
    assert.equal(checkCandidateCity({ city: 'Ærø' }, ['Venue', 'Aero', 'Provinsi']), 'match');
    assert.equal(checkCandidateCity({ city: 'Cœur' }, ['Venue', 'Coeur', 'Provinsi']), 'match');
    assert.equal(checkCandidateCity({ city: 'Þorlákshöfn' }, ['Venue', 'Thorlakshofn', 'Provinsi']), 'match');
    assert.equal(checkCandidateCity({ city: 'Łódź' }, ['Venue', 'Warsaw', 'Provinsi']), 'mismatch', 'a real difference still rejects');
  });

  it('a name that mixes Latin letters with another script gives no signal, not a half-read token list (review round 3)', () => {
    assert.equal(checkCandidateCity({ city: 'Kota 北京 Baru' }, ['Venue', 'Baru', 'Provinsi']), 'no-signal');
    assert.equal(checkCandidateCity({ city: 'Baru' }, ['Venue', 'Kota 北京 Baru', 'Provinsi']), 'no-signal');
  });
});
