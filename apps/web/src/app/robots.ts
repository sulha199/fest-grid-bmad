import type { MetadataRoute } from 'next';

/**
 * The first robots file of the app (Story 12.4 part B, AD-57 Rule 1): `/go/` is the first-party outbound link route; a crawler has no reason to
 * follow it. Everything else stays allowed, as it was with no robots file. `/robots.txt` has a dot, so the middleware matcher skips it.
 * Story 12.10 part B adds the three first-party pages that `/go/` serves or redirects to (rate-limited, call, warning), in both locales; each
 * page is also `noindex` itself.
 */
const FIRST_PARTY_GO_PAGES = ['link-rate-limited', 'link-call', 'link-warning'] as const;
const LOCALES = ['en', 'id'] as const;
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: '*', allow: '/', disallow: ['/go/', ...LOCALES.flatMap((locale) => FIRST_PARTY_GO_PAGES.map((page) => `/${locale}/${page}`))] }],
  };
}
