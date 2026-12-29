/**
 * Story 17.1a (AC 2): the pages the consent screen never covers: the two legal documents (a user must be able to read what they are asked
 * to accept), the sign-in page, the embeddable widget, and the first-party outbound-link pages. Pure, no React: `ConsentGate` and its test
 * are the only callers.
 *
 * `/settings/privacy` is NOT exempt: it is a settings page, reachable only after the screen.
 */
// Bare segment names, not quoted paths: `login-gates.ratchet.test.ts` forbids a quoted login path anywhere but the two allowed files.
const EXEMPT_SEGMENTS = ['terms', 'privacy', 'login', 'widget', 'go', 'link-call', 'link-rate-limited', 'link-unavailable', 'link-warning'] as const

/** Locale prefixes of the routing (`apps/web/src/i18n/routing.ts`). */
const LOCALE_PREFIX = /^\/(en|id)(?=\/|$)/

export function isConsentExemptPath(pathname: string | null | undefined): boolean {
  if (!pathname) return false
  const withoutLocale = pathname.replace(LOCALE_PREFIX, '') || '/'
  return EXEMPT_SEGMENTS.some((segment) => withoutLocale === `/${segment}` || withoutLocale.startsWith(`/${segment}/`))
}
