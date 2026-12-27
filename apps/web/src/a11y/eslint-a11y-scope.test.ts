import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
// @ts-expect-error the scope file is a plain .mjs with no type declarations
import { a11yFiles } from '../../eslint-a11y-scope.mjs';

/**
 * Story 12.10 part B (review patch, B4.6): every first-party `/go/` page (`src/app/[locale]/link-*`) and the shared `src/features/go` folder
 * are under the `jsx-a11y` lint scope, so a new `link-*` page cannot join the app without it.
 */
const files = a11yFiles as string[];
const localeDir = join(process.cwd(), 'src', 'app', '[locale]');

describe('eslint a11y scope covers the /go/ pages', () => {
  it('lists src/features/go', () => {
    expect(files).toContain('src/features/go/**/*.{ts,tsx}');
  });

  it('lists every link-* page folder', () => {
    const linkDirs = readdirSync(localeDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && entry.name.startsWith('link-'))
      .map((entry) => entry.name);
    expect(linkDirs.sort()).toEqual(['link-call', 'link-rate-limited', 'link-unavailable', 'link-warning']);
    for (const dir of linkDirs) {
      expect(files, dir).toContain(`src/app/[[]locale]/${dir}/**/*.{ts,tsx}`);
    }
  });

  it('lists src/features/coming-soon (Story 16.5, a dialog)', () => {
    expect(files).toContain('src/features/coming-soon/**/*.{ts,tsx}');
  });
});
