import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// Story 16.10 (AC 1 and AC 13): one card mapping; since Story 16.12 only the main navigation links to the Scout page.
const webSrc = resolve(__dirname, '../..');
const repo = resolve(webSrc, '../../..');
const read = (path: string) => readFileSync(path, 'utf8');
const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (name === 'node_modules' || name === '.next') return [];
    return statSync(path).isDirectory() ? walk(path) : [path];
  });

describe('the card mapping exists once (AC 13)', () => {
  const MAPPING_PARTS = ['selectCardDisplaySchedule', 'getDummyDateLabelParts', 'getMonthDateParts', 'resolveScheduleTimezone', 'prominentPoster'];

  it('EventListView calls mapEventToCardProps and holds none of the mapping itself', () => {
    const source = read(join(repo, 'packages/ui/src/features/events/EventListView.tsx'));
    expect(source).toContain('mapEventToCardProps');
    for (const part of MAPPING_PARTS) expect(source, part).not.toContain(part);
  });

  it('the Scout page and its files hold no second copy of the mapping', () => {
    const files = [...walk(join(webSrc, 'app/[locale]/scout')), ...walk(join(webSrc, 'features/scout'))].filter(
      (path) => /\.tsx?$/.test(path) && !/\.test\.|test-support|test-harness/.test(path),
    );
    expect(files.length).toBeGreaterThan(5);
    for (const path of files) for (const part of MAPPING_PARTS) expect(read(path), `${path}: ${part}`).not.toContain(part);
  });

  it('the mapping function lives in exactly one file', () => {
    const owners = walk(join(repo, 'packages/ui/src')).filter((path) => /\.tsx?$/.test(path) && !/\.test\./.test(path) && read(path).includes('export function mapEventToCardProps'));
    expect(owners.map((path) => path.slice(repo.length + 1))).toEqual(['packages/ui/src/features/events/map-event-to-card-props.ts']);
  });
});

// One scan for both routes (Story 16.12, AC 5 and 10). It reads the app, the shared UI, the public folder (the service worker),
// the backend (push notification and email builders) and the domain package.
const ROUTE_ROOTS = [webSrc, join(repo, 'packages/ui/src'), join(repo, 'apps/web/public'), join(repo, 'apps/backend/src'), join(repo, 'packages/domain/src')];
// Every quoted string literal that is the route: '/feed', "/feed", `/feed`, with an optional locale prefix ('/en/feed',
// `/${locale}/feed`, `${base}/feed`) and a '?', '#' or '/' after it. It does not look at the key, so redirect('/feed'),
// new URL('/feed', base), a route held in a variable or array, `to`, `link` or `target` keys are all caught.
const routeLink = (route: string) =>
  new RegExp(`[\`"'](?:\\/(?:\\$\\{[^}]*\\}\\/|en\\/|id\\/)?|\\$\\{[^}]*\\}\\/(?:en\\/|id\\/)?)${route}(?=[\`"'?#/])`, 'i');
const scanForRoute = (route: string) => {
  const LINK = routeLink(route);
  const scanned = ROUTE_ROOTS.filter((root) => statSync(root, { throwIfNoEntry: false })?.isDirectory())
    .flatMap(walk)
    .filter((path) => /\.(tsx?|m?js)$/.test(path) && !/\.test\.|\/e2e\/|scout-card-mapping\.ratchet/.test(path));
  // A floor, so a moved directory cannot make the walk scan nothing and pass.
  expect(scanned.length).toBeGreaterThan(500);
  return scanned.filter((path) => LINK.test(read(path))).map((path) => path.slice(repo.length + 1));
};

describe('only the navigation links to /scout (Story 16.12, AC 10)', () => {
  it('no source file but the navigation entries points at the Scout route', () => {
    expect(scanForRoute('scout')).toEqual(['packages/ui/src/core/app-shell/nav-entries.ts']);
  });
});

describe('only the moderator-only places point at /feed (Story 16.12, AC 5)', () => {
  it('the Feed page, the moderator-only menu entry and the wizard moderator exit are the only sources', () => {
    // The Feed page (app/[locale]/feed) names no route of its own; its in-page hand-off is `fromList=feed`, not a path.
    expect(scanForRoute('feed')).toEqual(['apps/web/src/features/wizard/wizard-registry.ts', 'packages/ui/src/core/app-shell/profile-menu-entries.ts']);
  });

  it('the pattern really matches the shapes it guards (any call, key or variable that holds the route as a string)', () => {
    const feed = routeLink('feed');
    const guarded = [
      "router.push('/feed')", 'router.replace(`/${locale}/feed`)', "<Link href='/feed'>", "href: '/en/feed'", "moderatorExitPath: '/feed'", "path: '/feed?x=1'",
      "redirect('/feed')", "navigate('/feed')", "openWindow('/en/feed')", "href={{ pathname: '/feed' }}", "to: '/feed'", "link: '/feed'", "redirectTo: '/id/feed'",
      "target: '/feed'", "href='/feed#top'", "new URL('/feed', base)", "const ROUTE = '/feed';", "['/feed', '/favorites']", '`${base}/feed`', "'/feed/'", '"/feed"',
    ];
    for (const line of guarded) expect(feed.test(line), line).toBe(true);
    for (const line of ['params.set("fromList", "feed")', 'queryKey: ["events", "feed"]', "href: '/feedback'", "'feed'", "'/feeds'", "'/my/feed'"]) {
      expect(feed.test(line), line).toBe(false);
    }
    const scout = routeLink('scout');
    for (const line of ["redirect('/scout')", "to: '/en/scout'", "new URL('/scout', base)", '`/${locale}/scout/filters`']) expect(scout.test(line), line).toBe(true);
    for (const line of ["'scout'", "'/scouting'", "'/api/scout'"]) expect(scout.test(line), line).toBe(false);
  });
});
