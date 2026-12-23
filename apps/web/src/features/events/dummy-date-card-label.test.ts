import { describe, it, expect } from 'vitest';
import en from '../../../locales/en.json';
import id from '../../../locales/id.json';
import { buildDummyDateCardLabel } from './dummy-date-card-label';

// A minimal ICU `{date}` translator over the real message files, so the keys and strings are the shipped ones.
const translator = (messages: Record<string, string>) => (key: string, values?: Record<string, string>) =>
  (messages[key] ?? `MISSING:${key}`).replace('{date}', values?.date ?? '');

describe('buildDummyDateCardLabel (Story 11.14)', () => {
  it('resolves the four English labels with the card day', () => {
    const label = buildDummyDateCardLabel(translator(en.EventCard));
    expect(label('registration', 'Nov 6')).toBe('Reg. by Nov 6');
    expect(label('announcement', 'Oct 17')).toBe('Notice Oct 17');
    expect(label('preparation', 'Nov 13')).toBe('Pickup Nov 13');
    expect(label('submission', 'Nov 12')).toBe('Due Nov 12');
  });

  it('resolves the four Indonesian labels with the card day', () => {
    const label = buildDummyDateCardLabel(translator(id.EventCard));
    expect(label('registration', '6 Nov')).toBe('Daftar s/d 6 Nov');
    expect(label('announcement', '17 Okt')).toBe('Pengumuman 17 Okt');
    expect(label('preparation', '13 Nov')).toBe('Ambil kit 13 Nov');
    expect(label('submission', '12 Nov')).toBe('Submit s/d 12 Nov');
  });

  it('gives null for a stage with no label', () => {
    const label = buildDummyDateCardLabel(translator(en.EventCard));
    for (const stage of ['event', 'other', 'mystery', '', 'constructor', 'toString', '__proto__']) expect(label(stage, 'Nov 6')).toBeNull();
  });
});
