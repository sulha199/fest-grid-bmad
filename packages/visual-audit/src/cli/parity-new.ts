/**
 * Scaffolds a prototype-parity draft: a browser entry, a manifest (NOT registered), the `@festgrid/ui` export and the
 * CSS-build globs it needs. Existing files are never overwritten.
 *
 *   pnpm --filter @festgrid/visual-audit parity:new -- --name=event-card-compact --component=EventCardCompact \
 *     --import=@festgrid/ui/event-card-compact --source=packages/ui/src/features/events/EventCardCompact.tsx \
 *     --prototype=design-artifacts/.../thumbnail-fallback.html --caption="326px -- narrow mobile" [--frame-width=326] [--viewport=390x300]
 *
 * `--source` is the component's file (repo-relative): it is added to the parity CSS build, and, when `--import` is a
 * `@festgrid/ui/<name>` subpath that `packages/ui/package.json` does not export yet, it is exported from there (additive).
 * Exit 0 = written, 2 = bad input or an existing file in the way.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  addContentGlobs,
  addPackageExport,
  clientEntryFileName,
  entryName,
  manifestFileName,
  renderClientEntry,
  renderManifest,
  validateScaffoldInput,
  type ScaffoldInput,
} from '../rules/parity-scaffold.js';

const PACKAGE_ROOT = path.resolve(__dirname, '..', '..');
const REPO_ROOT = path.resolve(PACKAGE_ROOT, '..', '..');

function parse(argv: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const arg of argv) {
    if (arg === '--') continue;
    const match = /^--([a-z-]+)=(.*)$/.exec(arg);
    if (!match) throw new Error(`Bad argument "${arg}" (use --flag=value)`);
    out[match[1]] = match[2];
  }
  return out;
}

function main(): number {
  const a = parse(process.argv.slice(2));
  const missing = ['name', 'component', 'import', 'source', 'prototype', 'caption'].filter((k) => !a[k]);
  if (missing.length > 0) {
    console.error(`Missing: ${missing.map((m) => `--${m}`).join(', ')}`);
    return 2;
  }
  const viewportMatch = a.viewport ? /^(\d+)x(\d+)$/.exec(a.viewport) : null;
  if (a.viewport && !viewportMatch) {
    console.error('--viewport must look like 390x300');
    return 2;
  }
  const input: ScaffoldInput = {
    name: a.name,
    component: a.component,
    importSpecifier: a.import,
    prototype: a.prototype,
    caption: a.caption,
    frameWidthPx: a['frame-width'] ? Number(a['frame-width']) : undefined,
    viewport: viewportMatch ? { width: Number(viewportMatch[1]), height: Number(viewportMatch[2]) } : undefined,
  };
  const problems = validateScaffoldInput(input);
  if (!existsSync(path.join(REPO_ROOT, a.source))) problems.push(`--source ${a.source} does not exist (repo-relative path)`);
  if (!existsSync(path.join(REPO_ROOT, a.prototype))) problems.push(`--prototype ${a.prototype} does not exist (repo-relative path)`);
  const targets = [clientEntryFileName(input.name), manifestFileName(input.name)].map((f) => path.join(PACKAGE_ROOT, f));
  for (const t of targets) if (existsSync(t)) problems.push(`${path.relative(REPO_ROOT, t)} already exists; it is not overwritten`);
  if (problems.length > 0) {
    for (const p of problems) console.error(`- ${p}`);
    return 2;
  }

  mkdirSync(path.dirname(targets[0]), { recursive: true });
  writeFileSync(targets[0], renderClientEntry(input));
  writeFileSync(targets[1], renderManifest(input));
  console.log(`wrote ${path.relative(REPO_ROOT, targets[0])}`);
  console.log(`wrote ${path.relative(REPO_ROOT, targets[1])}`);

  // CSS the live and prototype renders share: the component source and the prototype folder.
  const pkgPath = path.join(PACKAGE_ROOT, 'package.json');
  const globs = [path.relative(PACKAGE_ROOT, path.join(REPO_ROOT, a.source)), path.relative(PACKAGE_ROOT, path.join(REPO_ROOT, path.dirname(a.prototype), '*.html'))].map((g) => g.split(path.sep).join('/'));
  const patchedPkg = addContentGlobs(readFileSync(pkgPath, 'utf8'), globs);
  if (patchedPkg) {
    writeFileSync(pkgPath, patchedPkg);
    console.log('updated packages/visual-audit/package.json (build:vendor-parity-tailwind --content)');
  }

  const subpath = /^@festgrid\/ui\/(.+)$/.exec(a.import);
  if (subpath && a.source.startsWith('packages/ui/')) {
    const uiPath = path.join(REPO_ROOT, 'packages/ui/package.json');
    const patchedUi = addPackageExport(readFileSync(uiPath, 'utf8'), `./${subpath[1]}`, `./${a.source.slice('packages/ui/'.length)}`);
    if (patchedUi) {
      writeFileSync(uiPath, patchedUi);
      console.log(`updated packages/ui/package.json (exports ./${subpath[1]})`);
    }
  }

  console.log('\nNext:');
  console.log('  pnpm --filter @festgrid/visual-audit build:vendor-parity-tailwind');
  console.log(`  pnpm --filter @festgrid/visual-audit parity:report -- ${entryName(input, 'draft')} --module=${manifestFileName(input.name)}`);
  return 0;
}

process.exit(main());
