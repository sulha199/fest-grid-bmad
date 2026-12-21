import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { findSinks, sinkIsFirstParty } from '@/test-support/ratchet-ast';

// Story 12.10 part B (B9.4, B15): the warning page is the SECOND place in the product where a destination is put in an `href` (the first is the
// post-reveal `tel:` anchor of `RevealedNumberBlock`). A source scan limited to the `/go/` web code and the warning page: every `href` built from a
// value other than a constant string is a finding unless it is the one exemption below. Default-deny; the list can only shrink (a new entry needs
// the owner; entries carry an occurrence count). Test files are skipped.

const repoRoot = path.resolve(process.cwd(), '../..');
const SCANNED_ROOTS = ['apps/web/src/features/go', 'apps/web/src/app/go', 'apps/web/src/app/[locale]/link-warning', 'apps/web/src/app/[locale]/link-call', 'apps/web/src/app/[locale]/link-rate-limited'];
const SKIPPED_DIRS = new Set(['node_modules', '.next', 'dist', 'coverage']);

/**
 * The only destination-bearing places, one entry per (file, value) with the exact number of occurrences allowed (review round 3): a second
 * `href={href}` in the same file is a NEW destination, not the exempt one. Exactly ONE of them is an anchor (the Continue `href` attribute); the
 * other two are the state-object property that carries the resolved URL to that anchor and the 302 of the route. The list can only shrink.
 */
export const WARNING_HREF_EXEMPTIONS: ReadonlyArray<{ file: string; value: string; count: number; reason: string; story: string }> = [
  {
    file: 'apps/web/src/app/[locale]/link-warning/[id]/page.tsx',
    value: 'href-attribute: href',
    count: 1,
    reason:
      'the ONE destination-bearing anchor, the Continue link of the warning page: built only from the destination the server resolved again, after the https: re-check and the UNLISTED check; plain anchor, no script, no redirect, rel="noopener noreferrer"',
    story: '12.10 part B',
  },
  {
    file: 'apps/web/src/app/[locale]/link-warning/[id]/page.tsx',
    value: 'href-property: parsed.href',
    count: 1,
    reason: 'the state object that carries the re-checked, normalised https: URL from the resolver to the Continue anchor above; it is not a second anchor',
    story: '12.10 part B',
  },
  {
    file: 'apps/web/src/features/go/go-response.ts',
    value: 'redirect-call: url',
    count: 1,
    reason:
      'the 302 of `/go/` itself to a destination that the API resolved and the route already classified (a listed host or a destination that carries a number); this is the route\'s purpose, it is a response and not a page, and it is the only redirect call under the scanned roots',
    story: '12.10 part B',
  },
];

export interface HrefFinding {
  file: string;
  line: number;
  text: string;
}

/**
 * Findings in one source text (TypeScript AST, review round 2): every `href` attribute, `href:` property, spread on a link, `window.open`,
 * `location` write or call, router call and redirect (`redirect(`, `NextResponse.redirect(`) whose value is not a first-party address.
 * `href={`...`}` bodies containing a `}` and several attributes on one line are read correctly because this is a parse, not a line match.
 */
export function findDestinationHrefs(file: string, source: string): HrefFinding[] {
  return findSinks(file, source)
    .filter((sink) => !sinkIsFirstParty(sink))
    .map((sink) => ({ file, line: sink.line, text: `${sink.kind}: ${sink.value}` }));
}

function listSourceFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) {
    return [];
  }
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      return SKIPPED_DIRS.has(entry.name) ? [] : listSourceFiles(full);
    }
    return /\.(ts|tsx)$/.test(entry.name) && !/\.test\.(ts|tsx)$/.test(entry.name) ? [full] : [];
  });
}

/** Findings that no entry covers; an entry covers at most `count` occurrences of its value in its file. */
export function findUncovered(files: Record<string, string>, exemptions: ReadonlyArray<{ file: string; value: string; count: number }>): HrefFinding[] {
  const out: HrefFinding[] = [];
  for (const [file, source] of Object.entries(files)) {
    const used = new Map<string, number>();
    for (const found of findDestinationHrefs(file, source)) {
      const seen = (used.get(found.text) ?? 0) + 1;
      used.set(found.text, seen);
      const entry = exemptions.find((e) => e.file === file && e.value === found.text);
      if (!entry || seen > entry.count) out.push(found);
    }
  }
  return out;
}

describe('outbound link warning ratchet (Story 12.10 part B, B9.4)', () => {
  it('the exemption list can only shrink: exactly three entries (one anchor, its carrier property, the route 302), each with a reason, a story, a count and a file that exists', () => {
    expect(WARNING_HREF_EXEMPTIONS).toHaveLength(3);
    expect(WARNING_HREF_EXEMPTIONS.filter((e) => e.value.startsWith('href-attribute:'))).toHaveLength(1);
    expect(WARNING_HREF_EXEMPTIONS.every((e) => e.count === 1)).toBe(true);
    for (const entry of WARNING_HREF_EXEMPTIONS) {
      expect(entry.reason.length).toBeGreaterThan(20);
      expect(entry.story).toBe('12.10 part B');
      expect(fs.existsSync(path.join(repoRoot, entry.file))).toBe(true);
    }
  });

  it('finds no destination written by a value, except the exempt Continue anchor, its carrier property and the route\'s own 302', () => {
    const files: Record<string, string> = {};
    for (const root of SCANNED_ROOTS) {
      for (const full of listSourceFiles(path.join(repoRoot, root))) {
        files[path.relative(repoRoot, full).split(path.sep).join('/')] = fs.readFileSync(full, 'utf8');
      }
    }
    expect(Object.keys(files).length).toBeGreaterThan(10);
    expect(findUncovered(files, WARNING_HREF_EXEMPTIONS)).toEqual([]);
  });

  it('each exempt file holds exactly its exempt values, as often as the entry says (a second one is a finding), and the Continue anchor is https-checked', () => {
    for (const file of new Set(WARNING_HREF_EXEMPTIONS.map((e) => e.file))) {
      const source = fs.readFileSync(path.join(repoRoot, file), 'utf8');
      const expected = WARNING_HREF_EXEMPTIONS.filter((e) => e.file === file).flatMap((e) => Array<string>(e.count).fill(e.value));
      expect(findDestinationHrefs(file, source).map((f) => f.text).sort(), file).toEqual(expected.sort());
    }
    const page = fs.readFileSync(path.join(repoRoot, WARNING_HREF_EXEMPTIONS[0].file), 'utf8');
    expect(page).toContain("parsed.protocol === 'https:'");
  });

  it('a second `href={href}` in the exempt page is a finding (occurrence count), while the one exempt occurrence is not', () => {
    const file = WARNING_HREF_EXEMPTIONS[0].file;
    const one = 'export const A = () => <a href={href}>x</a>;';
    const two = `${one}\nexport const B = () => <a href={href}>y</a>;`;
    expect(findUncovered({ [file]: one }, WARNING_HREF_EXEMPTIONS)).toEqual([]);
    expect(findUncovered({ [file]: two }, WARNING_HREF_EXEMPTIONS).map((f) => f.line)).toEqual([2]);
    expect(findUncovered({ 'apps/web/src/features/go/Other.tsx': one }, WARNING_HREF_EXEMPTIONS)).toHaveLength(1);
  });

  it('names how it fails: a bad href, window.open, location writes, a spread, a redirect and a `}` inside a template are all found', () => {
    const bad = [
      'export const A = () => <a href={option.url}>x</a>;',
      'window.open(link.url);',
      'location.href = target;',
      'location.assign(target);',
      'export const B = (p) => <a {...p}>x</a>;',
      'export const C = () => NextResponse.redirect(dest);',
      'export const D = () => <a href={`${a}${`${b}`}`}>x</a>;',
      'export const E = () => <><a href={u1}>1</a><a href={u2}>2</a></>;',
    ].join('\n');
    expect(findDestinationHrefs('fixture.tsx', bad).map((f) => f.line)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 8]);
  });

  it('accepts first-party constants and finds nothing in a clean fixture', () => {
    const clean = ['<a href="/">x</a>', "<a href={'/go/ro_1'}>x</a>", 'const t = `<a href="/">${y}</a>`;'].join('\n');
    expect(findDestinationHrefs('fixture.tsx', clean)).toEqual([]);
  });
});
