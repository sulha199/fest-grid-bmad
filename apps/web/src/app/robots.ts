import type { MetadataRoute } from 'next';

/**
 * The first robots file of the app (Story 12.4 part B, AD-57 Rule 1): `/go/` is the first-party outbound link route; a crawler has no reason to
 * follow it. Everything else stays allowed, as it was with no robots file. `/robots.txt` has a dot, so the middleware matcher skips it.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: '*', allow: '/', disallow: ['/go/'] }],
  };
}
