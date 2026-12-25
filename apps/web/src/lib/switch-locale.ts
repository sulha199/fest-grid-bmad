/** The current page in another language. `pathname` has no locale prefix (next-intl's `usePathname`). */
export function localizedUrl(pathname: string, locale: string, search: string, hash: string): string {
  return `/${locale}${pathname === '/' ? '' : pathname}${search}${hash}`;
}

/**
 * A full load, not a soft navigation: the locale is the root layout's own segment, and a soft switch on an event page can be caught by the
 * `@modal` interception. The query and hash are read at call time, so the caller needs no `useSearchParams` (and its Suspense boundary).
 */
export function switchLocale(pathname: string, locale: string): void {
  window.location.replace(localizedUrl(pathname, locale, window.location.search, window.location.hash));
}
