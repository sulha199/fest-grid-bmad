import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_LOCATION_KEYWORDS, MAX_LOCATION_KEYWORD_LENGTH, isOnlineOnlyLocation, isOnlineOnlyPlace, normalizeCountryCode, normalizeLocationKeywords, normalizeLocationText, stripMalformedLocationKeywords } from './normalize-location-keywords.js';

test('normalizeLocationKeywords keeps a clean list as it is, most specific first', () => {
  assert.deepEqual(normalizeLocationKeywords(['Pasar Porosjayan', 'Gamping', 'Sleman']), ['Pasar Porosjayan', 'Gamping', 'Sleman']);
});

test('normalizeLocationKeywords trims, collapses inner whitespace and drops empty entries', () => {
  assert.deepEqual(normalizeLocationKeywords(['  Pasar   Porosjayan ', '', '   ', 'Sleman']), ['Pasar Porosjayan', 'Sleman']);
});

test('normalizeLocationKeywords removes case-insensitive duplicates keeping the first spelling and position', () => {
  assert.deepEqual(normalizeLocationKeywords(['Sleman', 'Gamping', 'sleman', 'GAMPING']), ['Sleman', 'Gamping']);
});

test('normalizeLocationKeywords drops generic words and summaries of several places', () => {
  assert.deepEqual(normalizeLocationKeywords(['Berbagai lokasi', 'Sleman']), ['Sleman']);
  assert.deepEqual(normalizeLocationKeywords(['Berbagai lokasi di Kabupaten Sleman', 'Sleman']), ['Sleman']);
  assert.deepEqual(normalizeLocationKeywords(['Various locations', 'Multiple venues in Jogja', 'Beberapa tempat', 'Yogyakarta']), ['Yogyakarta']);
  assert.deepEqual(normalizeLocationKeywords(['TBA', 'tbc', 'Online', 'Lokasi', '-', 'Sleman']), ['Sleman']);
});

test('normalizeLocationKeywords does not drop a real place that merely contains a generic word', () => {
  assert.deepEqual(normalizeLocationKeywords(['Pasar Tempat Wisata Kaliurang', 'Lokasi Wisata Gunung Merapi']), [
    'Pasar Tempat Wisata Kaliurang',
    'Lokasi Wisata Gunung Merapi',
  ]);
});

test('normalizeLocationKeywords keeps at most the first five and drops over-long entries', () => {
  const nine = ['A1', 'B2', 'C3', 'D4', 'E5', 'F6', 'G7', 'H8', 'I9'];
  assert.equal(MAX_LOCATION_KEYWORDS, 5);
  assert.deepEqual(normalizeLocationKeywords(nine), ['A1', 'B2', 'C3', 'D4', 'E5']);

  const tooLong = 'x'.repeat(MAX_LOCATION_KEYWORD_LENGTH + 1);
  const atLimit = 'y'.repeat(MAX_LOCATION_KEYWORD_LENGTH);
  assert.deepEqual(normalizeLocationKeywords([tooLong, atLimit, 'Sleman']), [atLimit, 'Sleman']);
});

test('normalizeLocationKeywords returns undefined, never an empty array, when nothing is left', () => {
  assert.equal(normalizeLocationKeywords(undefined), undefined);
  assert.equal(normalizeLocationKeywords(null), undefined);
  assert.equal(normalizeLocationKeywords([]), undefined);
  assert.equal(normalizeLocationKeywords(['', 'TBA', 'Berbagai lokasi']), undefined);
  assert.equal(normalizeLocationKeywords('Sleman'), undefined);
  assert.equal(normalizeLocationKeywords({ 0: 'Sleman' }), undefined);
});

test('normalizeLocationKeywords skips non-string items instead of throwing', () => {
  assert.deepEqual(normalizeLocationKeywords(['Sleman', 42, null, undefined, { a: 1 }, 'Gamping']), ['Sleman', 'Gamping']);
});

test('normalizeLocationKeywords drops online and see-caption placeholders and zero-width-only entries', () => {
  assert.deepEqual(normalizeLocationKeywords(['Zoom', 'Via Zoom', 'virtual', 'Lokasi TBA', 'see caption', 'Lihat caption', '​﻿', 'Sleman']), ['Sleman']);
});

test('normalizeLocationKeywords de-duplicates two spellings of one accented name and ignores zero-width characters inside', () => {
  const composed = 'Café Merapi';
  const decomposed = 'Café Merapi';
  assert.deepEqual(normalizeLocationKeywords([composed, decomposed, 'Sle​man']), [composed, 'Sleman']);
});

test('normalizeLocationKeywords only drops a summary that opens with a quantity word and a place noun', () => {
  assert.deepEqual(normalizeLocationKeywords(['Beberapa Lokasi di Sleman', 'Berbagai Macam Lokasi', 'Pasar Banyak Tempat Parkir']), ['Berbagai Macam Lokasi', 'Pasar Banyak Tempat Parkir']);
});

test('stripMalformedLocationKeywords filters non-string items and removes a non-array value, on events and schedules, leaving the rest alone', () => {
  const payload: { isEvent: boolean; events: Array<Record<string, unknown> & { schedules: Array<Record<string, unknown>> }> } = {
    isEvent: true,
    events: [
      {
        eventName: 'A',
        locationKeywords: ['Sleman', null, 3],
        schedules: [
          { eventStartDate: '2026-11-01', locationKeywords: 'Gamping' },
          { eventStartDate: '2026-11-02', locationKeywords: ['Gamping', undefined] },
          { eventStartDate: '2026-11-03', locationKeywords: null },
          { eventStartDate: '2026-11-04' },
        ],
      },
      { eventName: 'B', locationKeywords: { 0: 'x' }, schedules: [] },
    ],
  };
  stripMalformedLocationKeywords(payload);
  assert.deepEqual(payload.events[0].locationKeywords, ['Sleman']);
  assert.ok(!('locationKeywords' in payload.events[0].schedules[0]));
  assert.deepEqual(payload.events[0].schedules[1].locationKeywords, ['Gamping']);
  assert.equal(payload.events[0].schedules[2].locationKeywords, null, 'null is left for the validator, which allows it');
  assert.ok(!('locationKeywords' in payload.events[0].schedules[3]));
  assert.ok(!('locationKeywords' in payload.events[1]));
  assert.equal(payload.events[0].eventName, 'A');
});

test('stripMalformedLocationKeywords tolerates any shape of payload without throwing', () => {
  for (const value of [null, undefined, 'x', 3, [], {}, { events: 'no' }, { events: [null, 3, { schedules: 'no' }] }]) {
    assert.doesNotThrow(() => stripMalformedLocationKeywords(value));
  }
});

test('normalizeCountryCode accepts two letters in any case and rejects everything else', () => {
  assert.equal(normalizeCountryCode('id'), 'ID');
  assert.equal(normalizeCountryCode(' Us '), 'US');
  for (const bad of [null, undefined, 3, '', 'I', 'IDN', 'Indonesia', 'U1', '  ', {}, ['ID']]) {
    assert.equal(normalizeCountryCode(bad), undefined);
  }
});

test('normalizeCountryCode reads "UK" as GB and rejects placeholders that are not countries', () => {
  assert.equal(normalizeCountryCode('uk'), 'GB');
  assert.equal(normalizeCountryCode('GB'), 'GB');
  for (const placeholder of ['XX', 'zz', 'UN', 'eu']) {
    assert.equal(normalizeCountryCode(placeholder), undefined);
  }
});

test('normalizeLocationText ignores case, spacing and accent composition', () => {
  assert.equal(normalizeLocationText('  Pasar   Porosjayan '), normalizeLocationText('pasar porosjayan'));
  assert.equal(normalizeLocationText(null), '');
});

test('stripMalformedLocationKeywords removes a non-string locationCountryCode so the strict validator never sees it', () => {
  const payload: { events: Array<Record<string, unknown>> } = {
    events: [
      { eventName: 'A', locationCountryCode: 5, schedules: [{ locationCountryCode: { code: 'ID' } }, { locationCountryCode: 'ID' }, { locationCountryCode: null }] },
    ],
  };
  stripMalformedLocationKeywords(payload);
  const event = payload.events[0] as { locationCountryCode?: unknown; schedules: Array<{ locationCountryCode?: unknown }> };
  assert.ok(!('locationCountryCode' in event));
  assert.ok(!('locationCountryCode' in event.schedules[0]));
  assert.equal(event.schedules[1].locationCountryCode, 'ID');
  assert.equal(event.schedules[2].locationCountryCode, null);
});

test('isOnlineOnlyLocation is true for a text made only of online words', () => {
  for (const text of [
    'Online', 'Zoom Meeting', 'Google Meet', 'Instagram Live', 'Online / Zoom', 'Daring via Zoom', 'Online dan Zoom',
    'YouTube Live Streaming', 'link zoom', 'ONLINE', 'Online.', 'Live Zoom Meeting & Live Streaming YouTube Private',
    'Microsoft Teams webinar', 'Virtual atau Daring',
  ]) {
    assert.equal(isOnlineOnlyLocation(text), true, text);
  }
});

test('isOnlineOnlyLocation is false for no text, blank text and symbols only', () => {
  for (const text of [null, undefined, '', '   ', '-', '…', '🎉', 'via', 'dan', 'via dan atau']) {
    assert.equal(isOnlineOnlyLocation(text), false, String(text));
  }
});

test('isOnlineOnlyLocation is false for a hybrid text or a venue name with a place word', () => {
  for (const text of ['Online di Hotel X', 'Zoom + Gedung Y', 'Live at Hotel X', 'Jakarta Online Fest']) {
    assert.equal(isOnlineOnlyLocation(text), false, text);
  }
});

test('isOnlineOnlyLocation is false for a script outside the word list', () => {
  assert.equal(isOnlineOnlyLocation('オンライン'), false);
  assert.equal(isOnlineOnlyLocation('Онлайн'), false);
});

test('isOnlineOnlyPlace is true for an online-only text, whatever the keywords say', () => {
  assert.equal(isOnlineOnlyPlace('Zoom Meeting', ['Hotel X']), true);
  assert.equal(isOnlineOnlyPlace('Online', undefined), true);
});

test('isOnlineOnlyPlace is true when every keyword is online-only, even if the text looks like a name', () => {
  assert.equal(isOnlineOnlyPlace('YouTube Channel Contoh', ['YouTube']), true);
  assert.equal(isOnlineOnlyPlace('Kanal Contoh', ['YouTube', 'Instagram Live']), true);
});

test('isOnlineOnlyPlace is false without keywords, or when any keyword is not online-only', () => {
  for (const keywords of [undefined, null, [], ['Hotel X'], ['YouTube', 'Yogyakarta'], ['']]) {
    assert.equal(isOnlineOnlyPlace('Gedung Y', keywords), false, JSON.stringify(keywords));
  }
});

test('normalizeLocationKeywords removes a lone surrogate anywhere in a keyword, and drops a keyword that was only one (Story 11.4 round 3, patch 2)', () => {
  assert.deepEqual(normalizeLocationKeywords(['Pasar\ud83d Porosjayan', '\ude00Sleman', 'Gamping\ud83d', '\ud83d', ' \ude00 ']), ['Pasar Porosjayan', 'Sleman', 'Gamping']);
  // A whole emoji pair stays; two spellings that differ only by a lone surrogate de-duplicate.
  assert.deepEqual(normalizeLocationKeywords(['Kafe 😀', 'Sleman', 'Sle\ud83dman']), ['Kafe 😀', 'Sleman']);
});
