import { describe, expect, it } from 'vitest';
import { SCOUT_TIME_WINDOWS } from '@festgrid/shared-types';
import en from '../../../locales/en.json';
import id from '../../../locales/id.json';

type Tree = { [key: string]: string | Tree };
const ns = (file: unknown) => (file as { ScoutFilterEditor: Tree }).ScoutFilterEditor;
const flat = (tree: Tree, prefix = ''): string[] =>
  Object.entries(tree).flatMap(([k, v]) => (typeof v === 'string' ? [`${prefix}${k}`] : flat(v, `${prefix}${k}.`)));

// Every key `ScoutFilterEditorConnected` and `describe-scout-location` read (a missing one would throw at render in a locale).
const NEEDED = [
  'title', 'description', 'close', 'rule', 'keywordLabel', 'keywordPlaceholder', 'timeLabel',
  'time.ANYTIME', ...SCOUT_TIME_WINDOWS.map((w) => `time.${w}`),
  'locationLabel', 'locationChoose', 'typeLabel', 'categoryLabel', 'save', 'saving', 'deleting', 'delete',
  'reason.EMPTY_FILTER', 'reason.KEYWORD_INVALID', 'reason.KEYWORD_TOO_LONG', 'reason.RADIUS_OUT_OF_RANGE', 'reason.PLACE_INVALID',
  'reason.LOCATION_SHAPE_INVALID', 'reason.LOCATION_NOT_FOUND',
  'saveError.generic', 'saveError.notFound', 'deleteError',
  'discard.title', 'discard.description', 'discard.confirm', 'discard.cancel',
  'deletedToast', 'undo', 'restoreCap', 'restoreError',
  'location.everywhere', 'location.currentPosition', 'location.savedGone', 'location.saved', 'location.radius',
];

describe.each([['en', en], ['id', id]] as const)('ScoutFilterEditor namespace in %s', (_name, file) => {
  it.each(NEEDED)('has a text for %s', (key) => {
    expect(flat(ns(file))).toContain(key);
  });
  it('holds nothing that is not needed', () => {
    expect(flat(ns(file)).sort()).toEqual([...NEEDED].sort());
  });
});

it('both files hold the same keys', () => {
  expect(flat(ns(id)).sort()).toEqual(flat(ns(en)).sort());
});
