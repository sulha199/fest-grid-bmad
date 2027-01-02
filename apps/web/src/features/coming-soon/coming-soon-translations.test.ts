import { describe, expect, it } from 'vitest';
import { COMING_SOON_FEATURES } from '@festgrid/shared-types';
import en from '../../../locales/en.json';
import id from '../../../locales/id.json';

const KEYS = ['proBadge', 'switchLabel', 'switchOn', 'switchOff', 'hintOn', 'hintOff', 'error', 'loadError', 'close'];
type Namespace = Record<string, unknown> & { features: Record<string, Record<string, unknown>> };

describe.each([['en', en], ['id', id]] as const)('ComingSoon namespace in %s', (_name, file) => {
  const ns = (file as unknown as { ComingSoon: Namespace }).ComingSoon;

  it.each(KEYS)('has a text for %s', (key) => {
    expect(typeof ns[key]).toBe('string');
    expect((ns[key] as string).length).toBeGreaterThan(0);
  });

  it.each(COMING_SOON_FEATURES)('feature %s has a title and a description (a new feature id must bring its text)', (featureId) => {
    expect(typeof ns.features[featureId]?.title).toBe('string');
    expect(typeof ns.features[featureId]?.description).toBe('string');
  });

  it('holds no text for an id that is not in the list', () => {
    expect(Object.keys(ns.features).sort()).toEqual([...COMING_SOON_FEATURES].sort());
  });
});

it('both files hold the same keys', () => {
  const shape = (value: unknown): unknown => (value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).sort().map(([k, v]) => [k, shape(v)])) : 'text');
  expect(shape((id as unknown as { ComingSoon: unknown }).ComingSoon)).toEqual(shape((en as unknown as { ComingSoon: unknown }).ComingSoon));
});
