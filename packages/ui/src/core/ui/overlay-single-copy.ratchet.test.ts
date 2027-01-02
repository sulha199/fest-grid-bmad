import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// BUG-261224-bo3: a dialog, its popovers and its selects coordinate pointer events, focus, scroll locking and
// aria-hidden through module-level state, which two installed copies do not share. After a Radix upgrade, move every
// overlay package together.
const LOCKFILE = readFileSync(join(__dirname, '../../../../../pnpm-lock.yaml'), 'utf8').replace(/\r\n/g, '\n');
// `snapshots:` has one key per installed directory: the same version with other peers is a second copy too.
const SNAPSHOTS = LOCKFILE.slice(LOCKFILE.indexOf('\nsnapshots:\n'));

describe('one copy of each overlay module with shared state', () => {
  it.each([
    '@radix-ui/react-dismissable-layer',
    '@radix-ui/react-focus-scope',
    '@radix-ui/react-focus-guards',
    'react-remove-scroll',
    'aria-hidden',
  ])('%s', (name) => {
    const copies = [...SNAPSHOTS.matchAll(new RegExp(`^  '?${name}@([^':]+)`, 'gm'))].map((match) => match[1]);

    expect(copies).toHaveLength(1);
  });
});
