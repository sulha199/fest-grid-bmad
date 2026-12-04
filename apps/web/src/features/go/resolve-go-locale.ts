import { routing } from '@/i18n/routing';

export type GoLocale = (typeof routing.locales)[number];

const COOKIE_NAME = 'NEXT_LOCALE';

function isRoutingLocale(value: string): value is GoLocale {
  return (routing.locales as readonly string[]).includes(value);
}

function readCookie(cookieHeader: string | null): string | null {
  if (!cookieHeader) {
    return null;
  }
  for (const part of cookieHeader.split(';')) {
    const [name, ...rest] = part.trim().split('=');
    if (name === COOKIE_NAME) {
      return rest.join('=').trim();
    }
  }
  return null;
}

/**
 * The language of the first-party "link no longer available" page (Story 12.4 part B, owner decision P2). The route handler sits outside the
 * locale segment, so it picks the locale itself: the `NEXT_LOCALE` cookie when it is one of the routing locales, else the best `Accept-Language`
 * match among the routing locales (by q-value; a regional tag counts as its language), else the default locale. Pure.
 */
export function resolveGoLocale(cookieHeader: string | null, acceptLanguage: string | null): GoLocale {
  const fromCookie = readCookie(cookieHeader);
  if (fromCookie && isRoutingLocale(fromCookie)) {
    return fromCookie;
  }
  let best: { locale: GoLocale; q: number } | null = null;
  for (const entry of (acceptLanguage ?? '').split(',')) {
    const [tag, ...params] = entry.trim().split(';');
    const language = tag.trim().toLowerCase().split('-')[0];
    if (!isRoutingLocale(language)) {
      continue;
    }
    const qParam = params.map((p) => p.trim()).find((p) => p.startsWith('q='));
    const parsed = qParam ? Number(qParam.slice(2)) : 1;
    const q = Number.isFinite(parsed) ? parsed : 1;
    if (q > 0 && (best === null || q > best.q)) {
      best = { locale: language, q };
    }
  }
  return best?.locale ?? routing.defaultLocale;
}
