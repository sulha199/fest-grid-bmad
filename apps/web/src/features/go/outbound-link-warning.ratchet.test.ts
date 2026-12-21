import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { findSinks, sinkIsFirstParty } from '@/test-support/ratchet-ast';

// Story 12.10 part B (B9.4, B15): the warning page is the SECOND place in the product where a destination is put in an `href` (the first is the
// post-reveal `tel:` anchor of `RevealedNumberBlock`). A source scan limited to the `/go/` web code and the warning page: every `href` built from a
// value other than a constant string is a finding unless it is the one exemption below. Default-deny; the list can only shrink (a new entry needs
// the owner). Test files are skipped.

const repoRoot = path.resolve(process.cwd(), '../..');
const SCANNED_ROOTS = ['apps/web/src/features/go', 'apps/web/src/app/go', 'apps/web/src/app/[locale]/link-warning', 'apps/web/src/app/[locale]/link-call', 'apps/web/src/app/[locale]/link-rate-limited'];
const SKIPPED_DIRS = new Set(['node_modules', '.next', 'dist', 'coverage']);

/** The only destination-bearing anchors. The list can only shrink. */
export const WARNING_HREF_EXEMPTIONS: ReadonlyArray<{ file: string; values: string[]; reason: string; story: string }> = [
  {
    file: 'apps/web/src/app/[locale]/link-warning/[id]/page.tsx',
    values: ['href-attribute: href', 'href-property: parsed.href'], // the anchor and the state object that carries the resolved URL to it
    reason:
      'the Continue anchor of the warning page: built only from the destination the server resolved again, after the https: re-check and the UNLISTED check; plain anchor, no script, no redirect, rel="noopener noreferrer"',
    story: '12.10 part B',
  },
  {
    file: 'apps/web/src/features/go/go-response.ts',
    values: ['redirect-call: url'],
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

describe('outbound link warning ratchet (Story 12.10 part B, B9.4)', () => {
  it('the exemption list can only shrink: exactly two entries, each with a reason, a story, and a file that exists', () => {
    expect(WARNING_HREF_EXEMPTIONS).toHaveLength(2);
    for (const entry of WARNING_HREF_EXEMPTIONS) {
      expect(entry.reason.length).toBeGreaterThan(20);
      expect(entry.story).toBe('12.10 part B');
      expect(fs.existsSync(path.join(repoRoot, entry.file))).toBe(true);
    }
  });

  it('finds no destination written by a value, except the exempt Continue anchor and the route\'s own 302', () => {
    const findings: HrefFinding[] = [];
    for (const root of SCANNED_ROOTS) {
      for (const full of listSourceFiles(path.join(repoRoot, root))) {
        const relative = path.relative(repoRoot, full).split(path.sep).join('/');
        for (const found of findDestinationHrefs(relative, fs.readFileSync(full, 'utf8'))) {
          if (!WARNING_HREF_EXEMPTIONS.some((e) => e.file === found.file && e.values.includes(found.text))) findings.push(found);
        }
      }
    }
    expect(findings).toEqual([]);
  });

  it('each exempt file holds exactly its one exempt value (a second one is a finding), and the Continue anchor is https-checked', () => {
    for (const entry of WARNING_HREF_EXEMPTIONS) {
      const source = fs.readFileSync(path.join(repoRoot, entry.file), 'utf8');
      const found = findDestinationHrefs(entry.file, source);
      expect(found.map((f) => f.text).sort(), entry.file).toEqual([...entry.values].sort());
    }
    const page = fs.readFileSync(path.join(repoRoot, WARNING_HREF_EXEMPTIONS[0].file), 'utf8');
    expect(page).toContain("parsed.protocol === 'https:'");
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
