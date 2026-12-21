/**
 * Runs ONE `prototype-parity` manifest entry and writes what a person needs to triage it: a findings table (with the
 * stale-prototype verdict), the raw result as JSON, and a prototype | live | difference picture.
 *
 *   pnpm --filter @festgrid/visual-audit parity:report -- <entry-name> [--module=manifests/<file>.ts] [--out=<dir>] [--chromium-path=<path>]
 *
 * - `--module`: a manifest file to import first. Its side-effect imports register entries; every export whose name starts
 *   with `register` is also called (a parked draft entry exposes one). Without it the registered manifests (`manifests/index.ts`) are used.
 * - `--out`: default `.parity-report/<safe-entry-name>/` (git-ignored).
 * - `--chromium-path`: a Chromium binary when the pinned Playwright build is not installed (cloud sandboxes). Runs with --no-sandbox.
 *
 * Exit code: 0 = no unrecorded difference, 1 = unrecorded differences (go triage), 3 = the prototype looks stale
 * (see `assessStaleness`: stop and ask, do not mass-edit), 2 = bad input. `pnpm` reports any non-zero as 1: read `report.md`.
 */

import { chromium } from '@playwright/test';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { runManifestEntry } from '../engine.js';
import { defaultRegistry, type PrototypeParityRule } from '../manifest.js';
import { mountPrototypeFile } from '../render.js';
import { composeParityImages } from '../compare/parity-images.js';
import { assessStaleness, renderFindingsMarkdown } from '../rules/parity-triage.js';
import type { ParityCheckResult } from '../rules/prototype-parity.js';

const PACKAGE_ROOT = path.resolve(__dirname, '..', '..');
const REPO_ROOT = path.resolve(PACKAGE_ROOT, '..', '..');

function parseArgs(argv: string[]): { name?: string; module?: string; out?: string; chromiumPath?: string } {
  const out: { name?: string; module?: string; out?: string; chromiumPath?: string } = {};
  for (const arg of argv) {
    if (arg === '--') continue;
    const [flag, ...rest] = arg.split('=');
    const value = rest.join('=');
    if (flag === '--module') out.module = value;
    else if (flag === '--out') out.out = value;
    else if (flag === '--chromium-path') out.chromiumPath = value;
    else if (!arg.startsWith('--')) out.name = arg;
    else throw new Error(`Unknown flag ${flag}`);
  }
  return out;
}

const safeName = (name: string): string => name.replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '');

async function loadModule(modulePath: string): Promise<void> {
  // `pnpm --filter` runs in the package directory, so a package-relative path is the usual one; a repo-relative one works too.
  const candidates = [path.resolve(PACKAGE_ROOT, modulePath), path.resolve(REPO_ROOT, modulePath)];
  const target = candidates.find((candidate) => existsSync(candidate));
  if (!target) throw new Error(`--module not found: ${modulePath}`);
  const mod = (await import(target)) as Record<string, unknown>;
  for (const [key, value] of Object.entries(mod)) {
    if (key.startsWith('register') && typeof value === 'function') (value as () => void)();
  }
}

async function main(): Promise<number> {
  const args = parseArgs(process.argv.slice(2));
  if (!args.name) {
    console.error('Usage: parity:report <entry-name> [--module=<manifest file>] [--out=<dir>] [--chromium-path=<path>]');
    return 2;
  }
  if (args.module) await loadModule(args.module);
  else await import('../../manifests/index.js');
  if (!defaultRegistry.has(args.name)) {
    console.error(`No manifest entry named "${args.name}". Pass --module=<manifest file> for a parked draft.`);
    return 2;
  }
  const entry = defaultRegistry.get(args.name);
  const rule = entry.rules.find((r): r is PrototypeParityRule => r.kind === 'prototype-parity');
  if (!rule) {
    console.error(`Entry "${args.name}" has no prototype-parity rule.`);
    return 2;
  }

  const outDir = path.resolve(args.out ?? path.join(PACKAGE_ROOT, '.parity-report', safeName(args.name)));
  mkdirSync(outDir, { recursive: true });

  const browser = await chromium.launch(args.chromiumPath ? { executablePath: args.chromiumPath, args: ['--no-sandbox'] } : {});
  try {
    // 1x, like the proof run (`manifests-proof.spec.ts`, CI): fractional line boxes snap to device pixels, so a 2x run can measure a prototype 1 CSS px taller
    // than the proof does and a ledger pinned to it would fail there. The picture is therefore 1x too.
    const context = await browser.newContext({ deviceScaleFactor: 1 });
    const page = await context.newPage();
    // A component that throws while mounting never sets the ready flag; the page errors say why, the timeout does not.
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') pageErrors.push(message.text());
    });
    let run;
    try {
      run = await runManifestEntry(page, args.name, { repoRoot: REPO_ROOT });
    } catch (error) {
      console.error(`The run failed: ${error instanceof Error ? error.message.split('\n')[0] : String(error)}`);
      if (pageErrors.length > 0) console.error(`Browser errors (the usual cause: PROPS in the manifest or callbacks in the entry are incomplete):\n- ${[...new Set(pageErrors)].slice(0, 5).join('\n- ')}`);
      else console.error('No browser error was reported: check liveRoot / waitForSelector and that the vendor CSS is built (build:vendor-parity-tailwind).');
      return 2;
    }
    const parity = run.ruleResults.find((r) => r.kind === 'prototype-parity');
    const result = parity?.details as ParityCheckResult;
    const staleness = assessStaleness(result);

    // The live page is still mounted by the engine; the prototype gets a page of its own, as in the check.
    const livePng = await page.locator(rule.liveRoot).first().screenshot();
    const referencePage = await context.newPage();
    await mountPrototypeFile(referencePage, REPO_ROOT, rule.prototypeHtmlPath, rule.referenceViewport, { parityCss: true });
    const prototypePng = await referencePage.locator(rule.referenceRoot).first().screenshot();
    await referencePage.close();

    const images = await composeParityImages(prototypePng, livePng);
    writeFileSync(path.join(outDir, 'comparison.png'), images.sideBySide);
    writeFileSync(path.join(outDir, 'report.json'), JSON.stringify({ name: args.name, result, staleness, changedPercent: images.changedPercent }, null, 2));
    const markdown = [
      `# Prototype parity: ${args.name}`,
      '',
      `Prototype: \`${rule.prototypeHtmlPath}\` (${rule.referenceRoot})`,
      `Tolerance: ${rule.tolerancePx ?? 1}px. Compared values: ${result.comparedCount}. Pixels marked different (picture only, not a verdict): ${images.changedPercent.toFixed(1)} %.`,
      '',
      renderFindingsMarkdown(result, staleness),
      'Picture: `comparison.png` (prototype | live | difference in red).',
      '',
    ].join('\n');
    writeFileSync(path.join(outDir, 'report.md'), markdown);

    console.log(markdown);
    console.log(`Written to ${outDir}`);
    if (result.staleDeviations.length > 0) return 1;
    if (result.findings.length === 0) return 0;
    return staleness.stale ? 3 : 1;
  } finally {
    await browser.close();
  }
}

main().then(
  (code) => process.exit(code),
  (error: unknown) => {
    console.error(error);
    process.exit(2);
  }
);
