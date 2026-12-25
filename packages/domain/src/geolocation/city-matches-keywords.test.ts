import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { checkCandidateCity, isCityOnlyPlaceText, normalizePlaceName } from './city-matches-keywords.js';

// Made-up venues only.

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
  // Public city names with made-up venues: only a listed city can decide.
  const VENUE = ['Gedung Fiktif', 'Bandung', 'Jawa Barat'];

  it('matches the same city whatever the administrative prefix or spelling', () => {
    assert.equal(checkCandidateCity({ city: 'Bandung' }, VENUE), 'match');
    assert.equal(checkCandidateCity({ city: 'Kota Bandung' }, VENUE), 'match');
    assert.equal(checkCandidateCity({ city: 'Surakarta' }, ['Venue', 'Solo']), 'match');
    assert.equal(checkCandidateCity({ city: 'South Jakarta' }, ['Venue', 'Jakarta Selatan']), 'match');
    assert.equal(checkCandidateCity({ city: 'South Jakarta' }, ['Venue', 'Jakarta']), 'match');
    assert.equal(checkCandidateCity({ city: 'Bandung Barat' }, ['Venue', 'Bandung']), 'match');
  });

  it('rejects a candidate whose city differs from a listed city keyword (the case fixture)', () => {
    assert.equal(checkCandidateCity({ city: 'Purbalingga', province: 'Jawa Tengah' }, ['Venue', 'Semarang', 'Jawa Tengah']), 'mismatch');
    assert.equal(checkCandidateCity({ city: 'Surabaya', province: 'East Java' }, ['Venue', 'Yogyakarta']), 'mismatch');
  });

  it('reads every keyword after the venue, so "hall, mall, city" is decided by the city', () => {
    assert.equal(checkCandidateCity({ city: 'South Jakarta' }, ['Hall', 'Mall Rekaan', 'Surabaya']), 'mismatch');
    assert.equal(checkCandidateCity({ city: 'Surabaya' }, ['Hall', 'Mall Rekaan', 'Surabaya']), 'match');
  });

  it('never reads the first keyword (the venue)', () => {
    assert.equal(checkCandidateCity({ city: 'Bogor' }, ['Bogor', 'Bandung']), 'mismatch');
  });

  it('has no signal when no keyword is a listed city (a venue, a district or a province name never rejects)', () => {
    assert.equal(checkCandidateCity({ city: 'Depok' }, ['Alun-Alun Rekaan', 'Plaza Rekaan']), 'no-signal');
    assert.equal(checkCandidateCity({ city: 'Ploso' }, ['Venue', 'Jawa Timur']), 'no-signal');
    assert.equal(checkCandidateCity({ city: 'Bandung' }, ['Venue', '---']), 'no-signal');
  });

  it('matches when the formatted address names the city (the provider put a district in the city field)', () => {
    assert.equal(checkCandidateCity({ city: 'Ploso', formattedAddress: 'SMA Rekaan Nganjuk, Ploso, East Java' }, ['Venue', 'Nganjuk']), 'match');
    assert.equal(checkCandidateCity({ city: 'Kartasura', formattedAddress: 'Taman Rekaan, Solo' }, ['Venue', 'Surakarta']), 'match');
    assert.equal(checkCandidateCity({ city: 'Payaman', formattedAddress: 'Sekolah Rekaan, Payaman, Jawa Tengah' }, ['Venue', 'Bekasi']), 'mismatch');
  });

  it('a Yogyakarta-area keyword matches any pin in that province', () => {
    assert.equal(checkCandidateCity({ city: 'Pakem', province: 'Special Region of Yogyakarta' }, ['Venue', 'Jogja']), 'match');
    assert.equal(checkCandidateCity({ city: 'Depok', province: 'Yogyakarta' }, ['Venue', 'Sleman']), 'match');
    assert.equal(checkCandidateCity({ city: 'Cirebon', province: 'West Java' }, ['Venue', 'Jogja']), 'mismatch');
    assert.equal(checkCandidateCity({ city: 'Pakem' }, ['Venue', 'Jogja']), 'mismatch');
  });

  it('outside that area a province never rescues a different city', () => {
    assert.equal(checkCandidateCity({ city: 'Garut', province: 'Jawa Barat' }, VENUE), 'mismatch');
  });

  it('has no signal without a candidate city', () => {
    assert.equal(checkCandidateCity({}, VENUE), 'no-signal');
    assert.equal(checkCandidateCity({ city: '  ' }, VENUE), 'no-signal');
    assert.equal(checkCandidateCity({ city: null }, VENUE), 'no-signal');
    assert.equal(checkCandidateCity({ city: 'スマラン' }, VENUE), 'no-signal');
    assert.equal(checkCandidateCity({ city: 'Kota 北京 Baru' }, VENUE), 'no-signal');
  });

  it('has no signal without two keywords', () => {
    assert.equal(checkCandidateCity({ city: 'Bogor' }, undefined), 'no-signal');
    assert.equal(checkCandidateCity({ city: 'Bogor' }, null), 'no-signal');
    assert.equal(checkCandidateCity({ city: 'Bogor' }, []), 'no-signal');
    assert.equal(checkCandidateCity({ city: 'Bogor' }, ['Bandung']), 'no-signal');
  });

  it('letters Unicode does not decompose are folded before comparing (review round 3)', () => {
    assert.deepEqual(normalizePlaceName('Łódź Tromsø Đakovo'), ['lodz', 'tromso', 'dakovo']);
    assert.deepEqual(normalizePlaceName('Straße Içel Iğdır'), ['strasse', 'icel', 'igdir']);
    assert.deepEqual(normalizePlaceName('Ærø Cœur Þorlákshöfn'), ['aero', 'coeur', 'thorlakshofn']);
  });
});

describe('isCityOnlyPlaceText (Story 11.35, rule M: a city alone is not a place anchor)', () => {
  it('a listed city, in its other spellings, is city-only', () => {
    for (const text of ['Jakarta', ' jakarta ', 'Kota Bandung', 'Bandung City', 'Jogja', 'South Jakarta', 'Jogja, Yogyakarta', 'Bandung / Cimahi']) {
      assert.strictEqual(isCityOnlyPlaceText(text), true, text);
    }
  });
  it('the row\'s own city, province or admin area counts, any spelling of the admin word', () => {
    assert.strictEqual(isCityOnlyPlaceText('Kebayoran Baru', ['Kebayoran Baru']), true);
    assert.strictEqual(isCityOnlyPlaceText('Kota Kebayoran Baru', ['Kebayoran Baru', null, undefined]), true);
    assert.strictEqual(isCityOnlyPlaceText('Kebayoran Baru', ['Other Place']), false);
    assert.strictEqual(isCityOnlyPlaceText('Kebayoran Baru', ['', null]), false);
  });
  it('a venue, a venue with its city, an empty text and a text in another script are not city-only (the last cannot be told)', () => {
    for (const text of ['Harbor Park', 'Harbor Park, Jakarta', 'Jakarta Convention Hall', '', '  ', ',', null, undefined, '東京', 'Jakarta, 東京']) {
      assert.strictEqual(isCityOnlyPlaceText(text), false, String(text));
    }
  });
});
