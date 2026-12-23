/** Offline Tailwind build config (Story 0.43 review item 9): compiles a static utility-CSS
 * bundle covering every class this package's fixtures/manifests and the design-artifact
 * prototypes actually use, so rendering never depends on reaching cdn.tailwindcss.com. Content
 * globs intentionally cover both this package's own sources and the prototype HTML files it
 * mounts, since both are Tailwind CDN consumers this harness intercepts.
 *
 * To regenerate `tailwind.generated.css` after adding a new fixture/class, run
 * `pnpm --filter @festgrid/visual-audit build:vendor-tailwind` (uses this package's pinned
 * local `tailwindcss@3.4.1` devDependency -- no network access needed). */
module.exports = {
  content: [
    'manifests/**/*.{ts,tsx}',
    'src/**/*.{ts,tsx}',
    '*.test.ts',
    'manifests-proof.spec.ts',
    '../../design-artifacts/UX-festgrid-run-1/prototypes/**/*.html',
    // The react-component RenderSpec (Review Follow-up item 1) mounts real @festgrid/ui
    // components, whose own Tailwind classes must be in this offline bundle too.
    '../ui/src/core/count-badge.tsx',
    // Story 1.i1n / BUG-047: event-card-date-box-react-mount.ts mounts the real EventCardDateBox
    // (including its AC-DATE-4 tabular-nums/min-w-[2ch] day-slot classes) -- without this glob
    // entry, those classes would silently render unstyled against the offline vendored bundle.
    '../ui/src/features/events/EventCardMediaPrimitives.tsx',
    // Story 0.45: grid-container-masonry.ts mounts the real GridContainer(layout="masonry") +
    // EventCard -- both files' own Tailwind classes (flex-1/min-w-0/items-start column-track
    // classes, gap-x-2/gap-y-6, the new EVENT_CARD_TITLE_TEXT_SIZE_CLASS container-query step)
    // must be in this offline bundle too, or they'd silently render unstyled here.
    '../ui/src/core/grid-container.tsx',
    '../ui/src/features/events/EventCard.tsx',
  ],
  theme: {
    extend: {
      // Neobrutalist theme fonts: mirrors apps/web/tailwind.config.ts so `font-sans` / `font-mono` in the mounted
      // components resolve through the same `--font-*` variables instead of Tailwind's default stacks.
      fontFamily: {
        sans: ['var(--font-space-grotesk)', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['var(--font-jetbrains-mono)', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      // Architecture Spine AD-33 (Z-Index Layering Tiers), Rule 1/Story 0.49 Task 3: mirrors
      // apps/web/tailwind.config.ts's zIndex tokens into this independently-maintained offline
      // build so a future content-glob addition doesn't silently lose a tier class.
      zIndex: {
        chrome: '40',
        'overlay-sticky': '45',
        'overlay-modal': '50',
        'overlay-blocking': '60',
      },
      colors: {
        background: 'hsl(210 20% 98%)',
        foreground: 'hsl(221 39% 11%)',
        card: 'hsl(0 0% 100%)',
        primary: 'hsl(217 33% 17%)',
        secondary: 'hsl(238 82% 67%)',
        'secondary-foreground': 'hsl(210 40% 98%)',
        muted: 'hsl(210 40% 96.1%)',
        'muted-foreground': 'hsl(215.4 16.3% 46.9%)',
        // Matches apps/web/src/app/globals.css's light-mode shadcn tokens -- needed by the
        // react-component mount example (CountBadge uses bg-destructive/text-destructive-foreground).
        destructive: 'hsl(0 84% 60%)',
        'destructive-foreground': 'hsl(210 40% 98%)',
      },
    },
  },
  // Safety net for colors referenced only indirectly (e.g. via a variable) -- the arbitrary
  // bracket-value utilities (w-[175px], text-[11px], etc.) are already picked up directly by
  // content scanning since this package's fixtures spell them out as literal strings.
  safelist: [{ pattern: /^bg-(slate|emerald|amber|rose)-(50|100|200|600|700|800)$/ }],
};
