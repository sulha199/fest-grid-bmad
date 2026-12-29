import { describe, expect, it } from 'vitest';
import type { EventType, ScoutFilterParts } from '@festgrid/shared-types';
import { partsDiffer } from './scout-parts-differ';

// Fictional fixtures only.
const base: ScoutFilterParts = { types: ['FESTIVAL' as EventType, 'CONCERT' as EventType], categories: [], keyword: 'jazz', time: null, location: null };

describe('partsDiffer ("changed" of the editor, AC 13)', () => {
  it('lists are compared as sets, the keyword after trimming', () => {
    expect(partsDiffer({ ...base, types: ['CONCERT' as EventType, 'FESTIVAL' as EventType], keyword: ' jazz ' }, base)).toBe(false);
    expect(partsDiffer({ ...base, types: ['CONCERT' as EventType] }, base)).toBe(true);
    expect(partsDiffer({ ...base, time: 'TODAY' }, base)).toBe(true);
    expect(partsDiffer({ ...base, keyword: null }, base)).toBe(true);
  });

  it('the same picked place is unchanged whatever the key order of the object (a place back from the location dialog)', () => {
    const stored = { ...base, location: { kind: 'PICKED_PLACE' as const, label: 'Test Hall', coordinates: { latitude: -6.2, longitude: 106.8 }, radiusMeters: 8000 } };
    const fromDialog = {
      ...base,
      location: { radiusMeters: 8000, coordinates: { longitude: 106.8, latitude: -6.2 }, label: ' Test Hall ', kind: 'PICKED_PLACE' as const },
    };
    expect(partsDiffer(fromDialog, stored)).toBe(false);
  });

  it('a different place, radius, kind or saved id is a change', () => {
    const place = { kind: 'PICKED_PLACE' as const, label: 'Test Hall', coordinates: { latitude: -6.2, longitude: 106.8 }, radiusMeters: 8000 };
    const withPlace = { ...base, location: place };
    expect(partsDiffer({ ...base, location: { ...place, coordinates: { latitude: -6.3, longitude: 106.8 } } }, withPlace)).toBe(true);
    expect(partsDiffer({ ...base, location: { ...place, label: 'Other Hall' } }, withPlace)).toBe(true);
    expect(partsDiffer({ ...base, location: { ...place, radiusMeters: 9000 } }, withPlace)).toBe(true);
    expect(partsDiffer({ ...base, location: { kind: 'CURRENT_POSITION', radiusMeters: 8000 } }, withPlace)).toBe(true);
    expect(partsDiffer(withPlace, base)).toBe(true);
    expect(partsDiffer(base, withPlace)).toBe(true);
    const saved = (id: string | null) => ({ ...base, location: { kind: 'SAVED_LOCATION' as const, locationPreferenceId: id, radiusMeters: 8000 } });
    expect(partsDiffer(saved('loc-a'), saved('loc-a'))).toBe(false);
    expect(partsDiffer(saved('loc-a'), saved('loc-b'))).toBe(true);
    expect(partsDiffer(saved(null), saved('loc-b'))).toBe(true);
    expect(partsDiffer({ ...base, location: { kind: 'CURRENT_POSITION', radiusMeters: 5000 } }, { ...base, location: { kind: 'CURRENT_POSITION', radiusMeters: 5000 } })).toBe(false);
  });
});
