import { describe, it, expect } from 'vitest';
import { REGISTRATION_MESSAGE_LOCALES } from '@festgrid/domain/events';
import { toRegistrationMessageLocale } from './to-registration-message-locale';

describe('toRegistrationMessageLocale', () => {
  it('maps the two routing locales and gives ID for anything else', () => {
    expect(toRegistrationMessageLocale('en')).toBe('EN');
    expect(toRegistrationMessageLocale('id')).toBe('ID');
    expect(toRegistrationMessageLocale('fr')).toBe('ID');
    expect(toRegistrationMessageLocale('constructor')).toBe('ID');
  });

  it('only ever returns a value of the domain closed locale list', () => {
    for (const locale of ['en', 'id', 'xx']) {
      expect(REGISTRATION_MESSAGE_LOCALES).toContain(toRegistrationMessageLocale(locale));
    }
  });
});
