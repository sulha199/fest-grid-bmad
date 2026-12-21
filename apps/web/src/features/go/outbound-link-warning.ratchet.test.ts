import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';

// Story 12.10 part B (B9.4, B15): the warning page is the SECOND place in the product where a destination is put in an `href` (the first is the
// post-reveal `tel:` anchor of `RevealedNumberBlock`). A source scan limited to the `/go/` web code and the warning page: every `href` built from a
// value other than a constant string is a finding unless it is the one exemption below. Default-deny; the list can only shrink (a new entry needs
// the owner). Test files are skipped.

const repoRoot = path.resolve(process.cwd(), '../..');
const SCANNED_ROOTS = ['apps/web/src/features/go', 'apps/web/src/app/[locale]/link-warning', 'apps/web/src/app/[locale]/link-call', 'apps/web/src/app/[locale]/link-rate-limited'];
const SKIPPED_DIRS = new Set(['node_modules', '.next', 'dist', 'coverage']);

/** The only destination-bearing anchors. The list can only shrink. */
export const WARNING_HREF_EXEMPTIONS: ReadonlyArray<{ file: string; reason: string; story: string }> = [
  {
    file: 'apps/web/src/app/[locale]/link-warning/[id]/page.tsx',
    reason:
      'the Continue anchor of the warning page: built only from the destination the server resolved again, after the https: re-check and the UNLISTED check; plain anchor, no script, no redirect, rel="noopener noreferrer"',
    story: '12.10 part B',
  },
];

export interface HrefFinding {
  file: string;
  line: number;
  text: string;
}

/** Findings in one source text: `href={expression}` (not a string literal), `window.open(`, `location.href =`, `location.assign(`, `location.replace(`. */
export function findDestinationHrefs(file: string, source: string): HrefFinding[] {
  const findings: HrefFinding[] = [];
  const lines = source.split('\n');
  lines.forEach((text, index) => {
    const hrefExpression = /\bhref=\{([^}]*)\}/g;
    let match: RegExpExecArray | null;
    while ((match = hrefExpression.exec(text)) !== null) {
      const value = match[1].trim();
      const isConstantString = /^(['"`])[^$`]*\1$/.test(value);
      if (!isConstantString) {
        findings.push({ file, line: index + 1, text: text.trim() });
      }
    }
    if (/\bwindow\.open\(|\blocation\.(href\s*=|assign\(|replace\()/.test(text)) {
      findings.push({ file, line: index + 1, text: text.trim() });
    }
  });
  return findings;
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
  it('the exemption list can only shrink: exactly one entry, with a reason, a story, and a file that exists', () => {
    expect(WARNING_HREF_EXEMPTIONS).toHaveLength(1);
    for (const entry of WARNING_HREF_EXEMPTIONS) {
      expect(entry.reason.length).toBeGreaterThan(20);
      expect(entry.story).toBe('12.10 part B');
      expect(fs.existsSync(path.join(repoRoot, entry.file))).toBe(true);
    }
  });

  it('finds no href, window.open or location write built from a value, except the one exempt Continue anchor', () => {
    const exempt = new Set(WARNING_HREF_EXEMPTIONS.map((e) => e.file));
    const findings: HrefFinding[] = [];
    for (const root of SCANNED_ROOTS) {
      for (const full of listSourceFiles(path.join(repoRoot, root))) {
        const relative = path.relative(repoRoot, full).split(path.sep).join('/');
        const found = findDestinationHrefs(relative, fs.readFileSync(full, 'utf8'));
        findings.push(...found.filter((f) => !exempt.has(f.file)));
      }
    }
    expect(findings).toEqual([]);
  });

  it('the exempt file holds exactly one value-built href, and it is the anchor built from the resolved https URL', () => {
    const [entry] = WARNING_HREF_EXEMPTIONS;
    const source = fs.readFileSync(path.join(repoRoot, entry.file), 'utf8');
    const found = findDestinationHrefs(entry.file, source);
    expect(found).toHaveLength(1);
    expect(found[0].text).toContain('href={href}');
    expect(source).toContain("parsed.protocol === 'https:'");
  });

  it('names how it fails: a fixture with a bad href, a bad window.open and a bad location write is found', () => {
    const bad = [
      'export const A = () => <a href={option.url}>x</a>;',
      'window.open(link.url);',
      'location.href = target;',
      'location.assign(target);',
    ].join('\n');
    expect(findDestinationHrefs('fixture.tsx', bad).map((f) => f.line)).toEqual([1, 2, 3, 4]);
  });

  it('accepts constant strings and finds nothing in a clean fixture', () => {
    const clean = ['<a href="/">x</a>', "<a href={'/go/ro_1'}>x</a>", 'const t = `<a href="/">${y}</a>`;'].join('\n');
    expect(findDestinationHrefs('fixture.tsx', clean)).toEqual([]);
  });
});
