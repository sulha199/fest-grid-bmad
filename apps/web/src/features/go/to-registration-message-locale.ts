import type { GoLocale } from './resolve-go-locale';

export type GoMessageLocale = 'EN' | 'ID';

const TABLE: Record<GoLocale, GoMessageLocale> = { en: 'EN', id: 'ID' };

/**
 * Story 12.10 part B (B8): the closed mapping from the route's locale to the API's `RegistrationMessageLocale` enum values. The only language
 * input the web sends to `resolveOutboundLink`; an unknown value gives `ID`, as the API default does. Pure.
 */
export function toRegistrationMessageLocale(locale: GoLocale | string): GoMessageLocale {
  return Object.prototype.hasOwnProperty.call(TABLE, locale) ? TABLE[locale as GoLocale] : 'ID';
}
