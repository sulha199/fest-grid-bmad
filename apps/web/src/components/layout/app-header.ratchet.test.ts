import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Page rule (project-rules/frontend-ui.md, "App header"): every page shows the shared header card, through
 * `<AppHeader>` or through a component built on it (`<EventDiscoveryPanel>`). The scan follows each `page.tsx`
 * into the `apps/web` modules it imports. It proves a page can draw the header, not that every state of it does.
 */
const SRC = path.resolve(__dirname, '../..');
const ROUTES = path.join(SRC, 'app/[locale]');
const RENDERS_HEADER = /<(AppHeader|EventDiscoveryPanel)[\s/>]/;

/** Surfaces that have their own top area. Adding one is an owner decision. */
const EXCLUDED: Record<string, string> = {
  'events/[slug]': 'event detail: its own header with Back, Previous and Next',
  '@modal/(.)events/[slug]': 'event detail in the popup: the same header',
  'widget/[id]': 'embed on a third-party site',
  login: 'the sign-in card is the whole page',
  'wizard/[wizardKey]/[stepSlug]': 'onboarding flow with its own step title',
  'test-bottom-bar': 'test fixture',
  'test-job-progress': 'test fixture',
  'test-swipe': 'test fixture',
};

/** Pages that existed before the rule and do not show the header yet. The list only shrinks: never add a route. */
const PENDING = [
  'archive',
  'history',
  'jobs',
  'jobs/[jobId]',
  'link-call',
  'link-rate-limited',
  'link-unavailable',
  'link-warning/[id]',
  'moderator/items',
  'moderator/tools',
  'my-calendar',
  'posts/[platformSlug]/[postType]/[platformPostId]/events',
  'posts/select',
  'privacy',
  'reports',
  'settings/account',
  'settings/ai-filters',
  'settings/locations',
  'settings/privacy',
  'settings/widgets',
  'terms',
  'votes',
];
const PENDING_CEILING = 22;

function pageFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return pageFiles(full);
    return name === 'page.tsx' ? [full] : [];
  });
}

function resolveImport(from: string, specifier: string): string | undefined {
  if (!specifier.startsWith('.') && !specifier.startsWith('@/')) return undefined;
  const base = specifier.startsWith('@/') ? path.join(SRC, specifier.slice(2)) : path.resolve(path.dirname(from), specifier);
  return ['.tsx', '.ts', '/index.tsx', '/index.ts'].map((ext) => base + ext).find((file) => existsSync(file));
}

function rendersHeader(file: string, seen = new Set<string>()): boolean {
  if (seen.has(file)) return false;
  seen.add(file);
  // A commented-out or merely mentioned `<AppHeader>` must not count.
  const source = readFileSync(file, 'utf8').replace(/^\s*(?:\{\s*)?\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '');
  if (RENDERS_HEADER.test(source)) return true;
  return [...source.matchAll(/(?:from\s+|import\(\s*)['"]([^'"]+)['"]/g)].some(([, specifier]) => {
    const next = resolveImport(file, specifier!);
    return next !== undefined && rendersHeader(next, seen);
  });
}

const routes = new Map(
  pageFiles(ROUTES).map((file) => [path.relative(ROUTES, path.dirname(file)).split(path.sep).join('/'), file]),
);

describe('app header page rule', () => {
  it('every page shows the header, is excluded with a reason, or is still pending', () => {
    const missing = [...routes]
      .filter(([route, file]) => !(route in EXCLUDED) && !PENDING.includes(route) && !rendersHeader(file))
      .map(([route]) => route || '(home)');
    expect(missing, 'Render <AppHeader /> from @festgrid/ui as the first child of the page container').toEqual([]);
  });

  it('a pending page leaves the list as soon as it shows the header, and the list only shrinks', () => {
    const adopted = PENDING.filter((route) => routes.has(route) && rendersHeader(routes.get(route)!));
    expect(adopted, 'Remove these from PENDING and lower PENDING_CEILING').toEqual([]);
    // Exact, so a freed slot cannot be taken by a new route.
    expect(PENDING.length).toBe(PENDING_CEILING);
  });

  it('every excluded or pending entry is a real page', () => {
    expect([...Object.keys(EXCLUDED), ...PENDING].filter((route) => !routes.has(route))).toEqual([]);
  });

  it('the scan finds the header where it is', () => {
    for (const route of ['', 'favorites', 'feed', '[platformSlug]/[username]']) {
      expect(rendersHeader(routes.get(route)!), route || '(home)').toBe(true);
    }
  });
});
