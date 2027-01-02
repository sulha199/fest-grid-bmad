import { describe, expect, it } from 'vitest';
import { localizedUrl } from './switch-locale';

describe('localizedUrl', () => {
  it('keeps the page, its query and its hash', () => {
    expect(localizedUrl('/', 'id', '?q=jazz', '')).toBe('/id?q=jazz');
    expect(localizedUrl('/events/summer-fest', 'en', '?schedule=1', '#map')).toBe('/en/events/summer-fest?schedule=1#map');
  });

  it('adds no trailing slash for the home page', () => {
    expect(localizedUrl('/', 'en', '', '')).toBe('/en');
  });
});
