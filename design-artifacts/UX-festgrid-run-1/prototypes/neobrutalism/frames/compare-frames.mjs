// Compares every generated frame (frames/*.html, written by build-frames.mjs) with its SOURCE prototype
// (../event-grid-2-col.html, ../event-detail-timeline.html), in a real browser, so a frame can never drift from what the owner supplied.
//
// For each frame it
//   1. reads the frame's own header (viewport width, source file) and its preset script (state), exactly as shipped,
//   2. opens the SOURCE at that width and puts it into the same state with real clicks/typing (an independent driver:
//      it does not reuse the frame's preset script),
//   3. compares a full-page screenshot (pixels) and the geometry of every element of <body> (tag + box),
//   4. for the DERIVED dark twins: loads the frame with ?theme=light (must equal the source pixel for pixel) and checks that the
//      dark rendering keeps the source's geometry exactly (dark only changes colours).
// Allowed differences (listed, nothing else): the transient toast is hidden in both, animations/transitions are frozen in both.
//
// Run from this folder (needs Playwright + sharp, resolved from packages/visual-audit; network for the Tailwind CDN, fonts, images):
//   node compare-frames.mjs [--only <frame-name>] [--threshold <ratio, default 0.0002>] [--tolerance <0-255 per channel, default 3>] [--out <dir, default: a temp dir>]
// Exit code 1 when any frame differs more than the threshold or its geometry differs.
import { readdirSync, readFileSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..', '..', '..', '..', '..');
const requireFrom = createRequire(join(root, 'packages', 'visual-audit', 'package.json'));
const { chromium } = requireFrom('@playwright/test');
const sharp = requireFrom('sharp');

const args = process.argv.slice(2);
const opt = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const ONLY = opt('--only', null);
const THRESHOLD = Number(opt('--threshold', '0.0002')); // the 17 frames measure at most 0.007 % (image/antialias noise); a 1 px radius change measures about 0.06 %
const TOLERANCE = Number(opt('--tolerance', '3')); // per colour channel, out of 255
const OUT = opt('--out', null) ?? mkdtempSync(join(tmpdir(), 'frame-compare-'));
mkdirSync(OUT, { recursive: true });

const SOURCES = {
  'event-grid-2-col.html': join(here, '..', 'event-grid-2-col.html'),
  'event-detail-timeline.html': join(here, '..', 'event-detail-timeline.html'),
  'event-registration-sheet.html': join(here, '..', 'event-registration-sheet.html'),
};
/** The registration sheet source has its own light and dark themes (data-theme): its dark twins are compared strictly, not as derived twins. */
const NATIVE_DARK_SOURCE = 'event-registration-sheet.html';
/** The source's frame-switcher bar is a prototype-tool control; it is hidden on both sides before the screenshot (after the real clicks that use it). */
const HIDE_SWITCHER_CSS = `body > div.sticky.top-0{display:none!important}`;

/** Same on both sides: no toast, no animation, no caret. These are the only intended differences from a live page. */
const FREEZE_CSS = `#toastBox{display:none!important}*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important;scroll-behavior:auto!important}`;

function readFrame(file) {
  const html = readFileSync(join(here, file), 'utf8');
  if (!html.includes('<!-- FRAME: ')) return null;
  const name = /<!-- FRAME: (\S+)/.exec(html)[1];
  const width = Number(/Viewport: (\d+) px/.exec(html)[1]);
  const source = /Derived from: neobrutalism\/(\S+) /.exec(html)[1];
  const preset = JSON.parse(/var preset = (\{.*?\});/.exec(html)[1]);
  const dark = /this file is dark by default/.test(html);
  return { name, file, width, source, preset, dark };
}

/** Independent state driver for the SOURCE prototype (real user actions, not the frame's preset script). */
async function driveSource(page, preset, dark = false) {
  if (preset.frame) {
    // Theme first: the message preview overlay (z-50) would cover the theme button once the frame is open.
    if (dark) await page.click('#themeToggleBtn');
    await page.click(`button[data-frame="${preset.frame}"]`);
  }
  if (preset.cols === 1) await page.click('#colToggleBtn');
  if (preset.drawer) await page.click('#filterToggleBtn');
  // v3 (Advanced Filter): the category and type chips live in accordions. The real driver opens the accordion, clicks the chip,
  // and leaves the accordion open only when the frame shows it expanded.
  const accordion = (which) => page.click(`button[onclick="toggleAccordion('${which}')"]`);
  const choose = async (which, value) => {
    await accordion(which);
    await page.locator(`#${which}Chips button`, { hasText: new RegExp(`^\\s*${value}\\s*$`) }).first().click();
    if (preset.accordion !== which) await accordion(which);
  };
  if (preset.category) await choose('category', preset.category);
  if (preset.type) await choose('type', preset.type);
  if (preset.accordion && !(preset.accordion === 'category' && preset.category) && !(preset.accordion === 'type' && preset.type)) await accordion(preset.accordion);
  if (preset.temporal) await page.click(`.temporal-btn[data-temporal="${preset.temporal}"]`);
  if (preset.location) {
    await page.click('button[onclick="openLocationModal()"]');
    await page.locator('#locationOptionsList button', { hasText: preset.location }).first().click();
  }
  if (preset.popup) await page.click('button[onclick="openLocationModal()"]');
  if (preset.search) await page.fill('#searchInput', preset.search);
  if (preset.navTab) await page.locator(`.nav-tab[title="${preset.navTab}"]`).click();
  if (preset.menu) await page.click('#moreMenuBtn');
  if (preset.poster) await page.locator('button[onclick*="ig-embed-1"]').first().click();
  // Real input leaves the pointer hovering, a field focused and may scroll the page; the frame preset (function calls) does none of that.
  await page.mouse.move(0, 0);
  await page.evaluate(() => { document.activeElement?.blur?.(); window.scrollTo(0, 0); });
}

async function settle(page, hideSwitcher = false) {
  await page.addStyleTag({ content: hideSwitcher ? FREEZE_CSS + HIDE_SWITCHER_CSS : FREEZE_CSS });
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(Array.from(document.images).map((i) => (i.complete ? null : new Promise((r) => { i.onload = i.onerror = r; }))));
  });
  await page.waitForTimeout(400);
}

async function openPage(browser, url, width) {
  const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce', deviceScaleFactor: 1 });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForTimeout(600); // the Tailwind CDN script builds its CSS after load
  await page.addStyleTag({ content: FREEZE_CSS });
  return { page, context, errors };
}

/** Geometry of every element of <body>, in document order. Scripts/styles are not part of the page. */
const geometry = (page) =>
  page.evaluate(() =>
    Array.from(document.body.querySelectorAll('*'))
      .filter((el) => !['SCRIPT', 'STYLE'].includes(el.tagName))
      .map((el) => {
        const r = el.getBoundingClientRect();
        return { tag: el.tagName, id: el.id || '', x: r.x + window.scrollX, y: r.y + window.scrollY, w: r.width, h: r.height };
      }),
  );

function diffGeometry(a, b) {
  if (a.length !== b.length) return [`element count ${a.length} (source) vs ${b.length} (frame)`];
  const problems = [];
  a.forEach((s, i) => {
    const f = b[i];
    if (s.tag !== f.tag) problems.push(`#${i}: <${s.tag}> vs <${f.tag}>`);
    else if (['x', 'y', 'w', 'h'].some((k) => Math.abs(s[k] - f[k]) > 0.5)) {
      problems.push(`#${i} <${s.tag}${s.id ? ` id=${s.id}` : ''}>: source ${[s.x, s.y, s.w, s.h].map((n) => n.toFixed(1)).join(',')} vs frame ${[f.x, f.y, f.w, f.h].map((n) => n.toFixed(1)).join(',')}`);
    }
  });
  return problems;
}

async function pixels(buf) {
  const { data, info } = await sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

/** Differing-pixel ratio (a channel off by more than the tolerance counts) and a red-on-grey diff image. */
async function comparePng(a, b, diffPath) {
  const A = await pixels(a);
  const B = await pixels(b);
  if (A.width !== B.width || A.height !== B.height) return { sizeMismatch: `${A.width}x${A.height} (source) vs ${B.width}x${B.height} (frame)`, ratio: 1 };
  const out = Buffer.alloc(A.data.length);
  let bad = 0;
  for (let i = 0; i < A.data.length; i += 4) {
    const d = Math.max(Math.abs(A.data[i] - B.data[i]), Math.abs(A.data[i + 1] - B.data[i + 1]), Math.abs(A.data[i + 2] - B.data[i + 2]));
    if (d > TOLERANCE) {
      bad++;
      out[i] = 255; out[i + 1] = 0; out[i + 2] = 0; out[i + 3] = 255;
    } else {
      const g = Math.round((A.data[i] + A.data[i + 1] + A.data[i + 2]) / 3 * 0.35 + 165);
      out[i] = out[i + 1] = out[i + 2] = g; out[i + 3] = 255;
    }
  }
  if (bad) await sharp(out, { raw: { width: A.width, height: A.height, channels: 4 } }).png().toFile(diffPath);
  return { ratio: bad / (A.width * A.height), bad, total: A.width * A.height };
}

const frames = readdirSync(here).filter((f) => f.endsWith('.html')).map(readFrame).filter(Boolean).filter((f) => !ONLY || f.name === ONLY);
if (!frames.length) {
  console.error(`no frame found${ONLY ? ` named ${ONLY}` : ''}`);
  process.exit(2);
}

// Playwright's own browser first; a pinned Playwright without its browser build falls back to $CHROMIUM_PATH or the sandbox's /opt/pw-browsers/chromium.
const browser = await chromium.launch().catch(() =>
  chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium', args: ['--no-sandbox'] }),
);
const rows = [];
let failed = 0;

for (const frame of frames) {
  const row = { name: frame.name, width: frame.width, pixel: '', geometry: '', notes: [] };
  try {
    const src = await openPage(browser, pathToFileURL(SOURCES[frame.source]).href, frame.width);
    const native = frame.source === NATIVE_DARK_SOURCE;
    await driveSource(src.page, frame.preset, native && frame.dark);
    await settle(src.page, native);
    const srcShot = await src.page.screenshot({ fullPage: true });
    const srcGeo = await geometry(src.page);

    // Light rendering of the frame (a dark twin is forced to light: it must then equal the source).
    // A native-dark source (the sheet) is compared in the theme the frame ships in: the source was driven to that theme above.
    const lightUrl = pathToFileURL(join(here, frame.file)).href + (frame.dark && !native ? '?theme=light' : '');
    const lit = await openPage(browser, lightUrl, frame.width);
    await settle(lit.page, native);
    const litShot = await lit.page.screenshot({ fullPage: true });
    const litGeo = await geometry(lit.page);
    const base = join(OUT, frame.name);
    writeFileSync(`${base}.source.png`, srcShot);
    writeFileSync(`${base}.frame${frame.dark && !native ? '-forced-light' : ''}.png`, litShot);
    const px = await comparePng(srcShot, litShot, `${base}.diff.png`);
    const geo = diffGeometry(srcGeo, litGeo);
    row.pixel = px.sizeMismatch ? `SIZE ${px.sizeMismatch}` : `${(px.ratio * 100).toFixed(3)} % differ`;
    row.geometry = geo.length ? `${geo.length} differ` : 'identical';
    const bad = px.ratio > THRESHOLD || geo.length > 0;
    if (geo.length) row.notes.push(...geo.slice(0, 5));
    const pageErrors = [...src.errors, ...lit.errors];
    if (pageErrors.length) { row.notes.push(`page errors: ${pageErrors.join(' | ')}`); }

    if (frame.dark && !native) {
      // The dark rendering may change colours only: geometry must stay the source's.
      const dk = await openPage(browser, pathToFileURL(join(here, frame.file)).href, frame.width);
      await settle(dk.page);
      const isDark = await dk.page.evaluate(() => document.documentElement.classList.contains('dark'));
      const dkGeo = await geometry(dk.page);
      writeFileSync(`${base}.frame-dark.png`, await dk.page.screenshot({ fullPage: true }));
      const dg = diffGeometry(srcGeo, dkGeo);
      row.geometry += dg.length ? `; dark: ${dg.length} differ` : '; dark: identical';
      if (!isDark) row.notes.push('the dark frame did not get the dark class');
      if (dg.length) row.notes.push(...dg.slice(0, 5).map((s) => `dark ${s}`));
      if (dg.length || !isDark) { failed++; row.failed = true; }
      await dk.context.close();
    }
    if (bad) { failed++; row.failed = true; }
    await src.context.close();
    await lit.context.close();
  } catch (e) {
    failed++;
    row.failed = true;
    row.pixel = 'ERROR';
    row.notes.push(String(e).split('\n')[0]);
  }
  rows.push(row);
  console.log(`${row.failed ? 'FAIL' : 'ok  '}  ${row.name.padEnd(28)} ${String(row.width).padStart(4)} px  pixels: ${row.pixel.padEnd(16)} geometry: ${row.geometry}`);
  for (const n of row.notes) console.log(`        ${n}`);
}
await browser.close();

console.log(`\n${frames.length - failed}/${frames.length} frames match their source (pixel threshold ${(THRESHOLD * 100).toFixed(2)} %). Screenshots and diffs: ${OUT}`);
process.exit(failed ? 1 : 0);
