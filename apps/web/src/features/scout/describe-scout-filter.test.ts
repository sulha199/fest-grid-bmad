import { describe, it, expect, vi } from 'vitest';
import type { ScoutFilterParts } from '@festgrid/shared-types';
import { describeScoutFilter, type ScoutFilterTextLabels } from './describe-scout-filter';
import * as locationText from './describe-scout-location';

// Story 16.10 (AC 4). Fictional text only.
const labels: ScoutFilterTextLabels = {
  allEvents: 'All events',
  anytime: 'Anytime',
  time: { TODAY: 'Today', NEXT_7_DAYS: 'Next 7 days', THIS_WEEKEND: 'This weekend', THIS_MONTH: 'This month' },
  typeLabel: (v) => `T:${v}`,
  categoryLabel: (v) => `C:${v}`,
  location: { everywhere: 'Everywhere', currentPosition: 'My location now', savedGone: 'Saved place removed', saved: 'Saved place', radius: (km) => `${km} km` },
};
const empty: ScoutFilterParts = { types: [], categories: [], keyword: null, time: null, location: null };

describe('describeScoutFilter', () => {
  it('title: keyword in quotes, types, categories; detail: time, place and radius', () => {
    const text = describeScoutFilter(
      { types: ['FESTIVAL' as never, 'WORKSHOP' as never], categories: ['MUSIC' as never], keyword: ' jazz ', time: 'THIS_WEEKEND', location: { kind: 'PICKED_PLACE', label: 'Fictional Park', coordinates: { latitude: 1, longitude: 2 }, radiusMeters: 5000 } },
      null,
      labels,
    );
    expect(text).toEqual({ title: '"jazz" · T:FESTIVAL, T:WORKSHOP · C:MUSIC', detail: 'This weekend · Fictional Park · 5 km' });
  });

  it('a filter with only a time or only a place has the title All events', () => {
    expect(describeScoutFilter({ ...empty, time: 'TODAY' }, null, labels)).toEqual({ title: 'All events', detail: 'Today · Everywhere' });
    expect(describeScoutFilter({ ...empty, location: { kind: 'CURRENT_POSITION', radiusMeters: 2500 } }, null, labels)).toEqual({ title: 'All events', detail: 'Anytime · My location now · 2.5 km' });
  });

  it('a blank keyword is not a title part', () => {
    expect(describeScoutFilter({ ...empty, keyword: '   ', time: 'TODAY' }, null, labels).title).toBe('All events');
  });

  it('a saved place is named from the loaded list, or reported gone', () => {
    const location = { kind: 'SAVED_LOCATION' as const, locationPreferenceId: 'p1', radiusMeters: 1000 };
    expect(describeScoutFilter({ ...empty, keyword: 'x', location }, [{ id: 'p1', name: 'Home base' }], labels).detail).toBe('Anytime · Home base · 1 km');
    expect(describeScoutFilter({ ...empty, keyword: 'x', location }, [], labels).detail).toBe('Anytime · Saved place removed');
  });

  it('calls describeScoutLocation for the place part and honours a custom separator', () => {
    const spy = vi.spyOn(locationText, 'describeScoutLocation');
    const out = describeScoutFilter({ ...empty, keyword: 'x' }, null, { ...labels, separator: ' / ' });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(out.detail).toBe('Anytime / Everywhere');
    spy.mockRestore();
  });
});
