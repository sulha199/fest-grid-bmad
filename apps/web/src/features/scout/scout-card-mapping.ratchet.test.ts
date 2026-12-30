import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// Story 16.10 (AC 1 and AC 13): one card mapping, and no link to the Scout page yet (Story 16.12 owns the entries).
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

describe('nothing links to /scout yet (AC 1)', () => {
  it('no source file outside the page itself points at the Scout route', () => {
    const LINK = /(href|push|replace)\s*[=(:]\s*[{]?\s*[`"']\/?(?:\$\{[^}]*\}\/|en\/|id\/)?scout[`"'?/]/;
    const offenders = [...walk(webSrc), ...walk(join(repo, 'packages/ui/src'))]
      .filter((path) => /\.tsx?$/.test(path) && !/\.test\.|\/e2e\/|scout-card-mapping\.ratchet/.test(path))
      .filter((path) => LINK.test(read(path)));
    expect(offenders).toEqual([]);
  });
});
