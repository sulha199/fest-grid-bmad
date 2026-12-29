import { describe, it, expect } from 'vitest';
import { createTranslator } from 'next-intl';
import en from '../../../locales/en.json';
import id from '../../../locales/id.json';
import { describeScoutLocation, isScoutSavedLocationGone, type ScoutLocationTextLabels } from './describe-scout-location';

const labelsFor = (locale: 'en' | 'id'): ScoutLocationTextLabels => {
  const messages = (locale === 'en' ? en : id) as never;
  const t = createTranslator({ locale, messages, namespace: 'ScoutFilterEditor' } as never) as unknown as (key: string, values?: Record<string, unknown>) => string;
  return {
    everywhere: t('location.everywhere'),
    currentPosition: t('location.currentPosition'),
    savedGone: t('location.savedGone'),
    saved: t('location.saved'),
    radius: (km: number) => t('location.radius', { km }),
  };
}
const saved = [{ id: 's1', name: 'Home Base' }];

describe('describeScoutLocation (English)', () => {
  const labels = labelsFor('en');
  it('everywhere', () => expect(describeScoutLocation({ location: null, savedLocations: saved }, labels)).toBe('Everywhere'));
  it('current position', () =>
    expect(describeScoutLocation({ location: { kind: 'CURRENT_POSITION', radiusMeters: 5000 }, savedLocations: null }, labels)).toBe('My location now · 5 km'));
  it('picked place', () =>
    expect(
      describeScoutLocation({ location: { kind: 'PICKED_PLACE', label: 'Test Hall', coordinates: { latitude: 1, longitude: 2 }, radiusMeters: 8000 }, savedLocations: null }, labels),
    ).toBe('Test Hall · 8 km'));
  it('saved place by name', () =>
    expect(describeScoutLocation({ location: { kind: 'SAVED_LOCATION', locationPreferenceId: 's1', radiusMeters: 8000 }, savedLocations: saved }, labels)).toBe('Home Base · 8 km'));
  it('saved place with a null id is deleted', () =>
    expect(describeScoutLocation({ location: { kind: 'SAVED_LOCATION', locationPreferenceId: null, radiusMeters: 8000 }, savedLocations: saved }, labels)).toBe('Saved place deleted'));
  it('saved place missing from the loaded list is deleted', () =>
    expect(describeScoutLocation({ location: { kind: 'SAVED_LOCATION', locationPreferenceId: 'zz', radiusMeters: 8000 }, savedLocations: saved }, labels)).toBe('Saved place deleted'));
  it('saved place while the list has not loaded', () =>
    expect(describeScoutLocation({ location: { kind: 'SAVED_LOCATION', locationPreferenceId: 's1', radiusMeters: 2000 }, savedLocations: null }, labels)).toBe('Saved place · 2 km'));
  it('formats a fractional radius with the locale', () =>
    expect(describeScoutLocation({ location: { kind: 'CURRENT_POSITION', radiusMeters: 1500 }, savedLocations: null }, labels)).toBe('My location now · 1.5 km'));
});

describe('describeScoutLocation (Indonesian)', () => {
  const labels = labelsFor('id');
  it('uses the Indonesian texts and decimal comma', () => {
    expect(describeScoutLocation({ location: null, savedLocations: null }, labels)).toBe('Semua wilayah');
    expect(describeScoutLocation({ location: { kind: 'CURRENT_POSITION', radiusMeters: 1500 }, savedLocations: null }, labels)).toBe('Lokasi saya saat ini · 1,5 km');
  });
});

describe('isScoutSavedLocationGone', () => {
  it('is false for other kinds and for null', () => {
    expect(isScoutSavedLocationGone(null, null)).toBe(false);
    expect(isScoutSavedLocationGone({ kind: 'CURRENT_POSITION', radiusMeters: 1000 }, [])).toBe(false);
  });
  it('is true for a null id and for an id missing from a loaded list, false while unloaded', () => {
    expect(isScoutSavedLocationGone({ kind: 'SAVED_LOCATION', locationPreferenceId: null, radiusMeters: 1000 }, null)).toBe(true);
    expect(isScoutSavedLocationGone({ kind: 'SAVED_LOCATION', locationPreferenceId: 'x', radiusMeters: 1000 }, [{ id: 'y' }])).toBe(true);
    expect(isScoutSavedLocationGone({ kind: 'SAVED_LOCATION', locationPreferenceId: 'x', radiusMeters: 1000 }, null)).toBe(false);
    expect(isScoutSavedLocationGone({ kind: 'SAVED_LOCATION', locationPreferenceId: 'x', radiusMeters: 1000 }, [{ id: 'x' }])).toBe(false);
  });
});
