import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { ScoutFilterParts } from '@festgrid/shared-types';
import { ScoutLocationKind, ScoutTimeWindow, type ScoutFilterFieldsFragment } from '@/generated/graphql';
import { mapScoutFilter, mapScoutFilterParts, toScoutFilterInput } from './map-scout-filter';

// Fictional fixtures only: made-up names and coordinates.
const base: ScoutFilterFieldsFragment = {
  id: '11111111-1111-4111-8111-111111111111',
  position: 2,
  types: [],
  categories: [],
  keyword: null,
  time: null,
  location: null,
  notificationRequested: false,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-02T00:00:00.000Z',
};

const noUndefined = (value: unknown): void => {
  if (value === undefined) throw new Error('undefined found');
  if (value && typeof value === 'object') Object.values(value).forEach(noUndefined);
};

describe('mapScoutFilter, unknown stored values fail closed', () => {
  it('throws a fixed text for an unknown place kind', () => {
    const raw = { ...base, location: { kind: 'FUTURE_KIND' as unknown as ScoutLocationKind, radiusMeters: 5000, locationPreferenceId: null, label: null, coordinates: null } };
    expect(() => mapScoutFilter(raw)).toThrow('A stored Scout filter has an unknown place kind');
  });
  it('throws a fixed text for an unknown time window', () => {
    expect(() => mapScoutFilter({ ...base, time: 'NEXT_CENTURY' as unknown as ScoutTimeWindow })).toThrow('A stored Scout filter has an unknown time window');
  });
  it('throws for a picked place without label or coordinates, with no filter content in the text', () => {
    const raw = { ...base, keyword: 'secret words', location: { kind: ScoutLocationKind.PickedPlace, radiusMeters: 5000, locationPreferenceId: null, label: null, coordinates: null } };
    expect(() => mapScoutFilter(raw)).toThrow(/^A stored Scout filter place has no label or coordinates$/);
  });
});

describe('mapScoutFilter', () => {
  it('maps a filter with empty parts to [] and null', () => {
    const filter = mapScoutFilter(base);
    expect(filter).toEqual({ ...base });
    noUndefined(filter);
  });

  it('maps null lists to []', () => {
    const filter = mapScoutFilter({ ...base, types: null as never, categories: null as never });
    expect(filter.types).toEqual([]);
    expect(filter.categories).toEqual([]);
  });

  it('maps the enums by string value', () => {
    const parts = mapScoutFilterParts({
      ...base,
      types: ['CONCERT' as never],
      categories: ['MUSIC' as never],
      time: ScoutTimeWindow.ThisWeekend,
    });
    expect(parts.time).toBe('THIS_WEEKEND');
    expect(parts.types).toEqual(['CONCERT']);
    expect(parts.categories).toEqual(['MUSIC']);
  });

  it('maps each kind of location', () => {
    expect(mapScoutFilter({ ...base, location: { kind: ScoutLocationKind.CurrentPosition, radiusMeters: 5000, locationPreferenceId: null, label: null, coordinates: null } }).location).toEqual({
      kind: 'CURRENT_POSITION',
      radiusMeters: 5000,
    });
    expect(mapScoutFilter({ ...base, location: { kind: ScoutLocationKind.SavedLocation, radiusMeters: 8000, locationPreferenceId: 'loc-1', label: null, coordinates: null } }).location).toEqual({
      kind: 'SAVED_LOCATION',
      locationPreferenceId: 'loc-1',
      radiusMeters: 8000,
    });
    expect(mapScoutFilter({ ...base, location: { kind: ScoutLocationKind.SavedLocation, radiusMeters: 8000, locationPreferenceId: null, label: null, coordinates: null } }).location).toEqual({
      kind: 'SAVED_LOCATION',
      locationPreferenceId: null,
      radiusMeters: 8000,
    });
    expect(
      mapScoutFilter({ ...base, location: { kind: ScoutLocationKind.PickedPlace, radiusMeters: 3000, locationPreferenceId: null, label: 'Test Hall', coordinates: { lat: -7.5, lng: 110.25 } } }).location,
    ).toEqual({ kind: 'PICKED_PLACE', label: 'Test Hall', coordinates: { latitude: -7.5, longitude: 110.25 }, radiusMeters: 3000 });
  });

  it('throws a plain error with a fixed text for a picked place without label or coordinates', () => {
    for (const location of [
      { kind: ScoutLocationKind.PickedPlace, radiusMeters: 3000, locationPreferenceId: null, label: null, coordinates: { lat: 1, lng: 2 } },
      { kind: ScoutLocationKind.PickedPlace, radiusMeters: 3000, locationPreferenceId: null, label: 'Secret Place Name', coordinates: null },
    ]) {
      let thrown: unknown;
      try {
        mapScoutFilter({ ...base, location });
      } catch (err) {
        thrown = err;
      }
      expect(thrown).toBeInstanceOf(Error);
      expect((thrown as Error).message).not.toContain('Secret Place Name');
    }
  });
});

describe('toScoutFilterInput', () => {
  const empty: ScoutFilterParts = { types: [], categories: [], keyword: null, time: null, location: null };

  it('sends [] for lists and null for the other empty parts, never undefined', () => {
    const input = toScoutFilterInput(empty);
    expect(input).toEqual({ types: [], categories: [], keyword: null, time: null, location: null });
    noUndefined(input);
  });

  it('maps every location kind and the time window', () => {
    expect(toScoutFilterInput({ ...empty, time: 'NEXT_7_DAYS', location: { kind: 'CURRENT_POSITION', radiusMeters: 5000 } })).toEqual({
      ...toScoutFilterInput(empty),
      time: ScoutTimeWindow.Next_7Days,
      location: { kind: ScoutLocationKind.CurrentPosition, radiusMeters: 5000 },
    });
    expect(toScoutFilterInput({ ...empty, location: { kind: 'SAVED_LOCATION', locationPreferenceId: 'loc-1', radiusMeters: 8000 } }).location).toEqual({
      kind: ScoutLocationKind.SavedLocation,
      radiusMeters: 8000,
      locationPreferenceId: 'loc-1',
    });
    const picked = toScoutFilterInput({
      ...empty,
      location: { kind: 'PICKED_PLACE', label: 'Test Hall', coordinates: { latitude: -7.5, longitude: 110.25 }, radiusMeters: 3000 },
    });
    expect(picked.location).toEqual({
      kind: ScoutLocationKind.PickedPlace,
      radiusMeters: 3000,
      label: 'Test Hall',
      coordinates: { lat: -7.5, lng: 110.25 },
    });
    noUndefined(picked);
  });

  it('round-trips parts through the input and back', () => {
    const parts: ScoutFilterParts = {
      types: ['CONCERT' as never],
      categories: ['MUSIC' as never],
      keyword: '#jazz',
      time: 'TODAY',
      location: { kind: 'PICKED_PLACE', label: 'Test Hall', coordinates: { latitude: -7.5, longitude: 110.25 }, radiusMeters: 3000 },
    };
    const input = toScoutFilterInput(parts);
    const back = mapScoutFilterParts({
      types: input.types ?? [],
      categories: input.categories ?? [],
      keyword: input.keyword ?? null,
      time: input.time ?? null,
      location: input.location
        ? {
            kind: input.location.kind,
            radiusMeters: input.location.radiusMeters,
            locationPreferenceId: input.location.locationPreferenceId ?? null,
            label: input.location.label ?? null,
            coordinates: input.location.coordinates ?? null,
          }
        : null,
    });
    expect(back).toEqual(parts);
  });
});

// Contracts 8.1: no other file maps the generated Scout types.
describe('the mapper is the only file that maps generated Scout types', () => {
  const root = join(__dirname, '..', '..');
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) {
        if (name !== 'generated' && name !== 'node_modules') walk(path);
      } else if (/\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name)) files.push(path);
    }
  };
  walk(root);

  it('is the only non-test file importing a generated ScoutFilter* type or a Scout enum', () => {
    const offenders = files.filter((file) => {
      if (file.endsWith('map-scout-filter.ts')) return false;
      const source = readFileSync(file, 'utf-8');
      const importBlocks = [...source.matchAll(/import\s+(?:type\s+)?\{([^}]*)\}\s+from\s+['"]@\/generated\/graphql['"]/g)].map((m) => m[1]);
      return importBlocks.some((block) => /\bScoutFilter\w*|\bScoutLocationKind\b|\bScoutTimeWindow\b/.test(block));
    });
    expect(offenders.map((f) => f.replace(root, ''))).toEqual([]);
  });
});
