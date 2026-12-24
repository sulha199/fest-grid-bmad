import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Radix keeps the stack of open overlays in module state: which one takes pointer events, Escape and the focus trap. A second installed
// copy does not see the first one's layers, so a menu or a select inside a dialog takes no click and loses focus (BUG-261224-bo3).
// When this fails, raise the Radix package that still pins the older copy (`pnpm why <module>`), do not add a second one.
const LOCKFILE = readFileSync(join(__dirname, '../../../../../pnpm-lock.yaml'), 'utf8');

const installedVersions = (name: string) =>
  [...new Set([...LOCKFILE.matchAll(new RegExp(`^  '@radix-ui/${name}@([^'(]+)`, 'gm'))].map((match) => match[1]))];

describe('Radix overlay internals', () => {
  it.each(['react-dismissable-layer', 'react-focus-scope', 'react-focus-guards'])('%s is installed once', (name) => {
    expect(installedVersions(name)).toHaveLength(1);
  });
});
