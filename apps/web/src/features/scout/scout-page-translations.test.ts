import { describe, expect, it } from 'vitest';
import en from '../../../locales/en.json';
import id from '../../../locales/id.json';

type Tree = { [key: string]: string | Tree };
const ns = (file: unknown) => (file as { ScoutPage: Tree }).ScoutPage;
const flat = (tree: Tree, prefix = ''): string[] =>
  Object.entries(tree).flatMap(([k, v]) => (typeof v === 'string' ? [`${prefix}${k}`] : flat(v, `${prefix}${k}.`)));

// Story 16.10 (AC 1, Translations): every key the page, the rows block and the unreadable delete hook read.
const NEEDED = [
  'title', 'subtitle', 'filtersHeading', 'filtersToggle', 'rowOr', 'rowEdit', 'allEvents', 'slotFill', 'slotHint', 'addFilter',
  'emptyTitle', 'emptyBody', 'emptyCreate', 'noUsableTitle', 'noUsableBody', 'noUsableUnreadableBody', 'noMatchTitle', 'noMatchBody', 'droppedTitle', 'droppedBody',
  'problem.DEVICE_POSITION_MISSING', 'problem.SAVED_LOCATION_MISSING', 'problem.NOTHING_TO_MATCH',
  'unreadableTitle', 'unreadableBody', 'unreadableDeleteLabel', 'unreadableDeleted', 'undo', 'unreadableDeleteError', 'restoreCap', 'restoreError', 'deletingLabel',
  'dayRunning', 'dayRunningToday', 'dayToday', 'dayTomorrow', 'filtersLoadingLabel', 'listLoadingLabel', 'filtersLoadError', 'listLoadError', 'retry', 'offline',
  'loadMoreError', 'loadingMore', 'endOfList', 'favoriteError', 'priceFrom',
  // Story 16.11 (B6): the bell of a filter. The popup texts are `ComingSoon.features.scout_filter_notification` (16.5), reused, not copied.
  'bellName', 'bellPro', 'bellWaiting',
];

describe.each([['en', en], ['id', id]] as const)('ScoutPage namespace in %s', (_name, file) => {
  it.each(NEEDED)('has a text for %s', (key) => {
    expect(flat(ns(file))).toContain(key);
  });
  it('holds nothing that is not needed', () => {
    expect(flat(ns(file)).sort()).toEqual([...NEEDED].sort());
  });
  it('has the page metadata', () => {
    const metadata = (file as unknown as { Metadata: Record<string, string> }).Metadata;
    expect(metadata.scoutTitle).toBeTruthy();
    expect(metadata.scoutDescription).toBeTruthy();
  });
});

it('both files hold the same keys', () => {
  expect(flat(ns(id)).sort()).toEqual(flat(ns(en)).sort());
});

describe('the bell texts (Story 16.11)', () => {
  it('the Indonesian waiting line is exactly "Notifikasi menunggu fitur"', () => {
    expect(ns(id).bellWaiting).toBe('Notifikasi menunggu fitur');
  });
  it.each([['en', en], ['id', id]] as const)('the name holds the filter number and the PRO fact, and the mark is PRO, in %s', (_name, file) => {
    expect(ns(file).bellName).toContain('{number}');
    expect(ns(file).bellName).toContain('PRO');
    expect(ns(file).bellPro).toBe('PRO');
  });
  it.each([['en', en], ['id', id]] as const)('the popup texts of the bell exist under ComingSoon in %s and are not copied into ScoutPage', (_name, file) => {
    const feature = (file as unknown as { ComingSoon: { features: Record<string, { title: string; description: string }> } }).ComingSoon.features.scout_filter_notification;
    expect(feature.title).toBeTruthy();
    expect(feature.description).toBeTruthy();
    expect(flat(ns(file)).some((k) => /^bell(Title|Description)/.test(k))).toBe(false);
  });
});
