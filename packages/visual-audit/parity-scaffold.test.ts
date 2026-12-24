import test from 'node:test';
import * as assert from 'node:assert';
import {
  addContentGlobs,
  addPackageExport,
  entryName,
  pascalFromKebab,
  renderClientEntry,
  renderManifest,
  screamingFromKebab,
  validateScaffoldInput,
  type ScaffoldInput,
} from './src/rules/parity-scaffold.js';

const INPUT: ScaffoldInput = {
  name: 'event-card-compact',
  component: 'EventCardCompact',
  importSpecifier: '@festgrid/ui/event-card-compact',
  prototype: 'design-artifacts/x/prototypes/row/thumbnail-fallback.html',
  caption: '326px -- narrow "mobile"',
  frameWidthPx: 326,
};

test('valid input has no problems; bad names, components and prototypes are named', () => {
  assert.deepStrictEqual(validateScaffoldInput(INPUT), []);
  const problems = validateScaffoldInput({ ...INPUT, name: 'Bad_Name', component: 'lower', prototype: 'a.png', caption: ' ', frameWidthPx: -1 });
  assert.strictEqual(problems.length, 5);
});

test('name helpers', () => {
  assert.strictEqual(pascalFromKebab('event-card-compact'), 'EventCardCompact');
  assert.strictEqual(screamingFromKebab('event-card-compact'), 'EVENT_CARD_COMPACT');
  assert.strictEqual(entryName(INPUT, 'draft'), 'event-card-compact:prototype-parity-draft:390x300');
});

test('the manifest is a draft that is not registered, names the prototype, quotes the caption safely and wraps the frame width', () => {
  const text = renderManifest(INPUT);
  assert.match(text, /STATUS: DRAFT, NOT REGISTERED/);
  assert.match(text, /const PROTOTYPE = "design-artifacts\/x\/prototypes\/row\/thumbnail-fallback.html"/);
  assert.match(text, /FRAME_CAPTION = "326px -- narrow \\"mobile\\""/);
  assert.match(text, /<div style="width:326px">/);
  assert.match(text, /export function registerEventCardCompactParityDraft\(\)/);
  assert.match(text, /tolerancePx: 0\.25/);
  assert.ok(!text.includes('defaultRegistry'), 'generated code must not touch the default registry at import time');
});

test('the client entry imports the component from the given specifier and flags readiness', () => {
  const text = renderClientEntry(INPUT);
  assert.match(text, /import \{ EventCardCompact \} from '@festgrid\/ui\/event-card-compact'/);
  assert.match(text, /window\.__EVENT_CARD_COMPACT__/);
  assert.match(text, /data-ready/);
});

test('addPackageExport adds once and is idempotent', () => {
  const pkg = JSON.stringify({ exports: { './a': { types: './a.ts', default: './a.ts' } } });
  const next = addPackageExport(pkg, './b', './src/b.tsx');
  assert.ok(next);
  assert.deepStrictEqual(JSON.parse(next as string).exports['./b'], { types: './src/b.tsx', default: './src/b.tsx' });
  assert.strictEqual(addPackageExport(next as string, './b', './src/b.tsx'), null);
  assert.throws(() => addPackageExport('{}', './b', 'x'));
});

test('addContentGlobs appends only the missing globs and is idempotent', () => {
  const pkg = JSON.stringify({ scripts: { 'build:vendor-parity-tailwind': 'tailwindcss -i in -o out --content "a.tsx,b.html" --minify' } });
  const next = addContentGlobs(pkg, ['a.tsx', 'c.tsx']);
  assert.ok(next);
  assert.match(JSON.parse(next as string).scripts['build:vendor-parity-tailwind'], /--content "a.tsx,b.html,c.tsx" --minify/);
  assert.strictEqual(addContentGlobs(next as string, ['a.tsx', 'c.tsx']), null);
  assert.throws(() => addContentGlobs(JSON.stringify({ scripts: {} }), ['x']));
});
