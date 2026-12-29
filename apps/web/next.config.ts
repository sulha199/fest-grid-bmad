import path from 'path';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin(
  './src/i18n/request.ts'
);

// Story 17.3 (BUG-261204-h1g, owner D6): every page except the embeddable widget refuses to be framed by another origin. It has to be an HTTP
// header (`frame-ancestors` is ignored in a <meta> tag). The locale list mirrors `routing.locales` (`src/i18n/routing.ts`); a unit test
// (`src/next-config-headers.test.ts`) pins that they are equal, so a new locale cannot leave its widget route framed-blocked.
export const FRAME_ANCESTORS_SELF = "frame-ancestors 'self'";
export const WIDGET_LOCALES = ['en', 'id'];
// Not `/_next/` (nothing there is a page) and not the widget route `/{locale}/widget/{id}`, which stays embeddable until the per-widget domain list
// is built (FIND-261229-v5f).
export const FRAME_ANCESTORS_SOURCE = `/:path((?!_next/|(?:${WIDGET_LOCALES.join('|')})/widget/).*)`;

/** @type {import('next').NextConfig} */
const nextConfig = {
  // apps/web sits two levels below the bmad monorepo root (which owns the
  // pnpm-workspace.yaml/turbo.json/pnpm-lock.yaml this project actually uses).
  // Without this, Next.js's lockfile-based root inference walks up into the
  // unrelated outer `festgrid/` repo instead, since it also has a pnpm-lock.yaml.
  outputFileTracingRoot: path.join(__dirname, '..', '..'),
  transpilePackages: ['@festgrid/domain'],
  async redirects() {
    return [
      {
        source: '/posts/extract',
        destination: '/posts/select',
        permanent: true,
      },
    ];
  },
  // Story 3.7d AC10: the event-detail route renders Instagram's oEmbed `html` (Story 3.7e),
  // which loads Instagram's `embed.js` widget script and renders it as an iframe. This CSP
  // is scoped to this route only (via the `source` matcher) -- kept deliberately separate
  // from the widget route, which sends no `frame-ancestors` (it must stay embeddable; the
  // per-widget domain list comes after the launch, FIND-261229-v5f) and must not be
  // weakened by this change. Every other page, this one included, sends `frame-ancestors 'self'`
  // (Story 17.3): this rule carries the complete CSP, so the event path never depends on which
  // of the two matching rules wins for the same header key. (Story 6.7a's `apps/web/middleware.ts`,
  // which Next never loaded because it sat outside `src`, is deleted.) No `default-src` is set here, so every other fetch directive
  // (style-src, font-src, etc.) remains unrestricted -- only the directives actually needed
  // for the Instagram embed are constrained.
  //
  // `img-src`/`connect-src` are scheme-broadened to `https:` rather than narrowed to an
  // enumerated allowlist: this route already legitimately loads resources from origins that
  // can't be statically enumerated here -- EventImage hotlinks Post.imageUrl from whatever
  // arbitrary platform/CDN the source post lived on (Story 1.6a), PostHog's script/config/
  // flags endpoints and Supabase's auth endpoint are both environment-configured hosts (see
  // packages/analytics, apps/web/src/lib/supabase). A verified-by-running Playwright pass
  // (`event-details-instagram-csp.spec.ts`) caught the initial narrow-allowlist draft of
  // this CSP blocking PostHog's script/connect calls and a fixture profile image -- do not
  // re-narrow these two directives without re-running that route end-to-end.
  async headers() {
    return [
      {
        source: FRAME_ANCESTORS_SOURCE,
        headers: [{ key: 'Content-Security-Policy', value: FRAME_ANCESTORS_SELF }],
      },
      {
        source: '/:locale/events/:slug',
        headers: [
          {
            key: 'Content-Security-Policy',
            value: [
              "script-src 'self' 'unsafe-inline' 'unsafe-eval' https:",
              "frame-src 'self' https://www.instagram.com",
              "child-src 'self' https://www.instagram.com",
              "img-src 'self' data: blob: https:",
              "connect-src 'self' https:",
              FRAME_ANCESTORS_SELF,
            ].join('; '),
          },
        ],
      },
    ];
  },
};

export { nextConfig };
export default withNextIntl(nextConfig);
