import { describe, it, expect } from 'vitest';
import { buildMonthDateCardLabels } from './month-date-card-label';
import en from '../../../locales/en.json';
import id from '../../../locales/id.json';

const translator = (messages: Record<string, string>) => (key: string, values?: Record<string, string>) =>
  (messages[key] ?? `MISSING:${key}`).replace('{month}', values?.month ?? '');

describe('buildMonthDateCardLabels', () => {
  it('writes the EN and ID card line, with the stage word first for a stage row', () => {
    const e = buildMonthDateCardLabels(translator(en.EventCard));
    const i = buildMonthDateCardLabels(translator(id.EventCard));
    expect(e.monthDateLabel('event', 'May 2027')).toBe('May 2027 · date TBC');
    expect(i.monthDateLabel('event', 'Mei 2027')).toBe('Mei 2027 · tgl menyusul');
    expect(i.monthDateLabel('other', 'Mei 2027')).toBe('Mei 2027 · tgl menyusul');
    expect(e.monthDateLabel('registration', 'May 2027')).toBe('Reg. May 2027 · date TBC');
    expect(e.monthDateLabel('announcement', 'May 2027')).toBe('Notice May 2027 · date TBC');
    expect(e.monthDateLabel('preparation', 'May 2027')).toBe('Pickup May 2027 · date TBC');
    expect(i.monthDateLabel('submission', 'Mei 2027')).toBe('Submit Mei 2027 · tgl menyusul');
    expect(i.monthDateLabel('registration', 'Mei 2027')).toBe('Daftar Mei 2027 · tgl menyusul');
  });

  it('writes the full sentence and the "this month" pill word', () => {
    const e = buildMonthDateCardLabels(translator(en.EventCard));
    const i = buildMonthDateCardLabels(translator(id.EventCard));
    expect(e.monthDateSentence('May 2027')).toBe('The exact date has not been announced; planned for May 2027.');
    expect(i.monthDateSentence('Mei 2027')).toBe('Tanggal pastinya belum diumumkan; dijadwalkan Mei 2027.');
    expect(e.statusThisMonth).toBe('This month');
    expect(i.statusThisMonth).toBe('Bulan ini');
  });
});
