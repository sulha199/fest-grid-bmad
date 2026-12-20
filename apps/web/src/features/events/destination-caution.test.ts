import { describe, expect, it } from 'vitest';
import en from '../../../locales/en.json';
import id from '../../../locales/id.json';
import { buildDestinationCaution } from './destination-caution';

const fake = (key: 'destinationCautionText', values: { host: string }) => `${key}:${values.host}`;

describe('buildDestinationCaution (Story 12.3a part B)', () => {
  it('builds the mark for a shortener and for a link hub, with the host in the text', () => {
    expect(buildDestinationCaution('SHORTENER', 'tickets.example.test', fake)).toEqual({ kind: 'SHORTENER', label: 'destinationCautionText:tickets.example.test' });
    expect(buildDestinationCaution('LINK_HUB', 'hub.example.test', fake)).toEqual({ kind: 'LINK_HUB', label: 'destinationCautionText:hub.example.test' });
  });

  it('a DIRECT option gets no mark', () => {
    expect(buildDestinationCaution('DIRECT', 'tickets.example.test', fake)).toBeNull();
  });

  it('an unexpected kind value at runtime gets no mark', () => {
    expect(buildDestinationCaution('SOMETHING_NEW' as never, 'tickets.example.test', fake)).toBeNull();
  });

  it('no host to name gets no mark (null, undefined, empty, blank)', () => {
    for (const host of [null, undefined, '', '   ']) expect(buildDestinationCaution('SHORTENER', host, fake)).toBeNull();
  });

  it('trims the host', () => {
    expect(buildDestinationCaution('SHORTENER', ' tickets.example.test ', fake)?.label).toBe('destinationCautionText:tickets.example.test');
  });

  it('has the message in EN and ID, each with {host}, and never calls an option safe', () => {
    const msgs = [en.EventDetailsPage.destinationCautionText, id.EventDetailsPage.destinationCautionText];
    expect(msgs[0]).toBe('Opens another page via {host}');
    expect(msgs[1]).toBe('Membuka halaman lain lewat {host}');
    for (const m of msgs) {
      expect(m).toContain('{host}');
      expect(m.toLowerCase()).not.toMatch(/\b(safe|aman)\b/);
    }
  });
});
