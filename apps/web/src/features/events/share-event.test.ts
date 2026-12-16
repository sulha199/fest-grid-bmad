import { describe, expect, it, vi } from 'vitest';
import { buildEventSharePayload, shareEvent } from './share-event';

const payload = buildEventSharePayload({ origin: 'https://app.example.test', locale: 'en', slug: 'summer-fest', title: 'Summer Fest' });

describe('buildEventSharePayload', () => {
  it('is the title and the own page url only, without query or hash', () => {
    expect(payload).toEqual({ title: 'Summer Fest', url: 'https://app.example.test/en/events/summer-fest' });
    expect(Object.keys(payload).sort()).toEqual(['title', 'url']);
    expect(payload.url).not.toMatch(/[?#]/);
  });
  it('encodes a slug that needs it', () => {
    expect(buildEventSharePayload({ origin: 'https://a.test', locale: 'id', slug: 'a b/c', title: 't' }).url).toBe('https://a.test/id/events/a%20b%2Fc');
  });
});

describe('shareEvent', () => {
  it('uses the native sheet when present, sending only title and url', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    expect(await shareEvent({ ...payload, ...({ description: 'x' } as object) }, { share })).toBe('native');
    expect(share).toHaveBeenCalledWith({ title: 'Summer Fest', url: payload.url });
  });
  it('a dismissed native sheet is cancelled, not an error', async () => {
    const share = vi.fn().mockRejectedValue(Object.assign(new Error('x'), { name: 'AbortError' }));
    expect(await shareEvent(payload, { share })).toBe('cancelled');
  });
  it('another native failure is an error when the link cannot be copied either', async () => {
    expect(await shareEvent(payload, { share: vi.fn().mockRejectedValue(new Error('boom')) })).toBe('error');
    expect(await shareEvent(payload, { share: vi.fn().mockRejectedValue('weird') })).toBe('error');
  });
  it('a refused native share (NotAllowedError, InvalidStateError) falls back to copying the link', async () => {
    for (const name of ['NotAllowedError', 'InvalidStateError']) {
      const writeText = vi.fn().mockResolvedValue(undefined);
      const share = vi.fn().mockRejectedValue(Object.assign(new Error('x'), { name }));
      expect(await shareEvent(payload, { share, writeText })).toBe('copy');
      expect(writeText).toHaveBeenCalledWith(payload.url);
    }
  });
  it('a dismissed native sheet does not copy', async () => {
    const writeText = vi.fn();
    const share = vi.fn().mockRejectedValue(Object.assign(new Error('x'), { name: 'AbortError' }));
    expect(await shareEvent(payload, { share, writeText })).toBe('cancelled');
    expect(writeText).not.toHaveBeenCalled();
  });
  it('a refused native share and a failing clipboard is an error', async () => {
    const share = vi.fn().mockRejectedValue(Object.assign(new Error('x'), { name: 'NotAllowedError' }));
    expect(await shareEvent(payload, { share, writeText: vi.fn().mockRejectedValue(new Error('denied')) })).toBe('error');
  });
  it('copies the link when there is no native sheet', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    expect(await shareEvent(payload, { writeText })).toBe('copy');
    expect(writeText).toHaveBeenCalledWith(payload.url);
  });
  it('a clipboard failure or a missing clipboard is an error, never a silent success', async () => {
    expect(await shareEvent(payload, { writeText: vi.fn().mockRejectedValue(new Error('denied')) })).toBe('error');
    expect(await shareEvent(payload, {})).toBe('error');
  });
});
