import { describe, it, expect } from 'vitest';
import { resolveGoLocale } from './resolve-go-locale';

// Story 12.4 part B (P2): the first-party unavailable page is served in the visitor's language: the NEXT_LOCALE cookie, else Accept-Language, else English.
describe('resolveGoLocale', () => {
  it('the NEXT_LOCALE cookie wins over Accept-Language', () => {
    expect(resolveGoLocale('theme=dark; NEXT_LOCALE=id', 'en-US,en;q=0.9')).toBe('id');
    expect(resolveGoLocale('NEXT_LOCALE=en', 'id-ID,id;q=0.9')).toBe('en');
  });

  it('a cookie value outside the routing locales is ignored', () => {
    expect(resolveGoLocale('NEXT_LOCALE=fr', 'id')).toBe('id');
    expect(resolveGoLocale('NEXT_LOCALE=', null)).toBe('en');
  });

  it('picks the best Accept-Language match by q-value', () => {
    expect(resolveGoLocale(null, 'id-ID,id;q=0.9,en;q=0.8')).toBe('id');
    expect(resolveGoLocale(null, 'en;q=0.5,id;q=0.9')).toBe('id');
    expect(resolveGoLocale(null, 'fr;q=1.0,en;q=0.4,id;q=0.3')).toBe('en');
  });

  it('matches a regional tag by its language and is case-insensitive', () => {
    expect(resolveGoLocale(null, 'ID-id')).toBe('id');
    expect(resolveGoLocale(null, 'en-GB')).toBe('en');
  });

  it('an unknown language, an empty or missing header and a q of 0 give English', () => {
    expect(resolveGoLocale(null, 'fr-FR,de;q=0.8')).toBe('en');
    expect(resolveGoLocale(null, '')).toBe('en');
    expect(resolveGoLocale(null, null)).toBe('en');
    expect(resolveGoLocale(null, 'id;q=0')).toBe('en');
  });

  it('a malformed q-value is treated as the default weight, never a crash', () => {
    expect(resolveGoLocale(null, 'id;q=abc')).toBe('id');
  });
});

// Story 12.10 part B (owner answer 6): the closed `?lang=` parameter of the preview anchor wins over the cookie and Accept-Language.
describe('resolveGoLocale with ?lang=', () => {
  it('exactly en or id wins over the cookie and Accept-Language', () => {
    expect(resolveGoLocale('NEXT_LOCALE=id', 'id-ID,id', 'en')).toBe('en');
    expect(resolveGoLocale('NEXT_LOCALE=en', 'en', 'id')).toBe('id');
  });

  it('anything else is ignored (upper case, unknown language, empty, null)', () => {
    expect(resolveGoLocale('NEXT_LOCALE=id', null, 'EN')).toBe('id');
    expect(resolveGoLocale('NEXT_LOCALE=id', null, 'fr')).toBe('id');
    expect(resolveGoLocale('NEXT_LOCALE=id', null, '')).toBe('id');
    expect(resolveGoLocale(null, 'id', null)).toBe('id');
  });
});
