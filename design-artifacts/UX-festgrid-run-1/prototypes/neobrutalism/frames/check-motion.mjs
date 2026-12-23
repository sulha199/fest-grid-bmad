// Measures the MOTION of the neobrutalism prototypes (hover and scroll), which a screenshot cannot show, and checks that every
// frame behaves exactly like its source prototype. compare-frames.mjs freezes animations on purpose; this script runs them.
//
// For the grid and the detail prototype it drives a real pointer and real wheel scrolling in Chromium and records computed values:
//   grid:   card hover (transform, shadow, image scale), column-toggle hover, header shift while scrolling down / up / after it stops
//   detail: header shift, CTA idle "stamp" animation, CTA hover, CTA "wiggle" after the scrolling stops, link hover
// Each metric is taken on the SOURCE prototype and on the matching FRAME file; they must be equal, and the numbers must be the ones
// the owner's markup defines (EXPECTED below: these are the reference values the real app is measured against).
//
// Run from this folder (needs Playwright, resolved from packages/visual-audit; network for the Tailwind CDN, fonts, images):
//   node check-motion.mjs [--json]   (--json prints the measured numbers, which the app's E2E motion spec uses as its reference)
// Exit code 1 when a frame differs from its source or a number differs from EXPECTED.
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..', '..', '..', '..', '..');
const requireFrom = createRequire(join(root, 'packages', 'visual-audit', 'package.json'));
const { chromium } = requireFrom('@playwright/test');
const asJson = process.argv.includes('--json');

const GRID = { source: join(here, '..', 'event-grid-2-col.html'), frame: join(here, 'grid-mobile-2col.html') };
const DETAIL = { source: join(here, '..', 'event-detail-timeline.html'), frame: join(here, 'detail-mobile.html') };

/** What the owner's markup defines. */
const EXPECTED = {
  grid: {
    cardHover: { transform: 'matrix(1, 0, 0, 1, -2, -2)', shadow: '6px 6px 0px 0px', imageScale: 1.05 },
    toggleHover: { transform: 'matrix(1, 0, 0, 1, -1, -1)', shadow: '4px 4px 0px 0px' },
    headerShiftY: -28,
  },
  detail: {
    headerShiftY: -28,
    ctaIdleAnimation: 'ctaStamp',
    ctaHover: { animation: 'none', transform: 'matrix(1, 0, 0, 1, -1, -1)', shadow: '4px 4px 0px 0px' },
    ctaWiggleAnimation: 'ctaWiggle',
  },
};

const css = (page, selector, props) =>
  page.locator(selector).first().evaluate((el, p) => {
    const cs = getComputedStyle(el);
    return Object.fromEntries(p.map((k) => [k, cs[k]]));
  }, props);
const shiftY = async (page, selector) => {
  const t = await page.locator(selector).first().evaluate((el) => getComputedStyle(el).transform);
  return t === 'none' ? 0 : Math.round(Number(t.replace(/matrix\((.*)\)/, '$1').split(',')[5]));
};
/**
 * Real wheel scrolling for about `steps * gapMs` ms, so scroll events keep arriving (a single wheel tick ends before a 300 ms
 * transition does). Returns the deepest shift of `selector` seen while scrolling: the grid prototype also fires scroll events
 * without movement, which momentarily un-nudge its header, so the end value alone is not the behaviour.
 */
async function scrollFor(page, dy, selector, steps = 24, gapMs = 25) {
  let deepest = 0;
  for (let i = 0; i < steps; i++) {
    await page.mouse.wheel(0, dy);
    await page.waitForTimeout(gapMs);
    deepest = Math.min(deepest, await shiftY(page, selector));
  }
  return deepest;
}
const shadowOffsets = (s) => (/\d+px \d+px \d+px \d+px/.exec(s) || [''])[0];
const scale = async (page, selector) => {
  const t = await page.locator(selector).first().evaluate((el) => getComputedStyle(el).transform);
  return t === 'none' ? 1 : Number(t.replace(/matrix\((.*)\)/, '$1').split(',')[0]);
};

async function open(browser, file) {
  const context = await browser.newContext({ viewport: { width: 390, height: 800 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(pathToFileURL(file).href, { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  return { page, context, errors };
}

async function measureGrid(browser, file) {
  const { page, context, errors } = await open(browser, file);
  const m = {};
  const card = 'article';
  const before = await css(page, card, ['transform', 'boxShadow']);
  m.cardIdle = { transform: before.transform, shadow: shadowOffsets(before.boxShadow) };
  await page.locator(card).first().hover();
  await page.waitForTimeout(450);
  const after = await css(page, card, ['transform', 'boxShadow']);
  m.cardHover = { transform: after.transform, shadow: shadowOffsets(after.boxShadow), imageScale: Number((await scale(page, `${card} img`)).toFixed(2)) };
  await page.mouse.move(0, 0);
  await page.waitForTimeout(450);

  await page.locator('#colToggleBtn').hover();
  await page.waitForTimeout(300);
  const tg = await css(page, '#colToggleBtn', ['transform', 'boxShadow']);
  m.toggleHover = { transform: tg.transform, shadow: shadowOffsets(tg.boxShadow) };
  await page.mouse.move(200, 400);

  m.headerAtTop = await shiftY(page, '#topFloatingHeader');
  m.headerWhileScrollingDown = await scrollFor(page, 25, '#topFloatingHeader');
  await page.waitForTimeout(700); // 180 ms stop timer + 300 ms transition
  m.headerAfterStop = await shiftY(page, '#topFloatingHeader');
  m.headerWhileScrollingUp = await scrollFor(page, -30, '#topFloatingHeader', 10);
  m.pageErrors = errors.length;
  await context.close();
  return m;
}

async function measureDetail(browser, file) {
  const { page, context, errors } = await open(browser, file);
  const m = {};
  m.ctaIdleAnimation = (await css(page, '#bottomCtaBtn', ['animationName'])).animationName;
  await page.locator('#bottomCtaBtn').hover();
  await page.waitForTimeout(300);
  const h = await css(page, '#bottomCtaBtn', ['animationName', 'transform', 'boxShadow']);
  m.ctaHover = { animation: h.animationName, transform: h.transform, shadow: shadowOffsets(h.boxShadow) };
  await page.mouse.move(200, 300);
  await page.waitForTimeout(200);

  m.headerAtTop = await shiftY(page, '#topFloatingHeader');
  m.headerWhileScrolling = await scrollFor(page, 25, '#topFloatingHeader');
  await page.waitForTimeout(220); // after the stop timer the wiggle starts
  m.ctaAfterScrollStop = (await css(page, '#bottomCtaBtn', ['animationName'])).animationName;
  m.ctaWiggleClass = await page.locator('#bottomCtaBtn').evaluate((el) => el.classList.contains('cta-wiggle-active'));
  await page.waitForTimeout(700);
  m.headerAfterStop = await shiftY(page, '#topFloatingHeader');
  m.pageErrors = errors.length;
  await context.close();
  return m;
}

const browser = await chromium.launch().catch(() =>
  chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium', args: ['--no-sandbox'] }),
);
const result = {
  grid: { source: await measureGrid(browser, GRID.source), frame: await measureGrid(browser, GRID.frame) },
  detail: { source: await measureDetail(browser, DETAIL.source), frame: await measureDetail(browser, DETAIL.frame) },
};
await browser.close();

if (asJson) console.log(JSON.stringify(result, null, 2));

const problems = [];
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
for (const kind of ['grid', 'detail']) {
  if (!same(result[kind].source, result[kind].frame)) problems.push(`${kind}: the frame moves differently from its source\n   source ${JSON.stringify(result[kind].source)}\n   frame  ${JSON.stringify(result[kind].frame)}`);
}
const g = result.grid.source;
const d = result.detail.source;
const expect = (label, actual, wanted) => { if (JSON.stringify(actual) !== JSON.stringify(wanted)) problems.push(`${label}: ${JSON.stringify(actual)} (expected ${JSON.stringify(wanted)})`); };
expect('grid card hover', g.cardHover, EXPECTED.grid.cardHover);
expect('grid toggle hover', g.toggleHover, EXPECTED.grid.toggleHover);
expect('grid header at the top', g.headerAtTop, 0);
expect('grid header while scrolling down', g.headerWhileScrollingDown, EXPECTED.grid.headerShiftY);
expect('grid header after the scrolling stops', g.headerAfterStop, 0);
expect('grid header while scrolling up', g.headerWhileScrollingUp, 0);
expect('detail header while scrolling', d.headerWhileScrolling, EXPECTED.detail.headerShiftY);
expect('detail header after the scrolling stops', d.headerAfterStop, 0);
expect('detail CTA idle animation', d.ctaIdleAnimation, EXPECTED.detail.ctaIdleAnimation);
expect('detail CTA hover', d.ctaHover, EXPECTED.detail.ctaHover);
expect('detail CTA after the scrolling stops', d.ctaAfterScrollStop, EXPECTED.detail.ctaWiggleAnimation);

if (!asJson) {
  const row = (k, v) => console.log(`  ${k.padEnd(34)} ${typeof v === 'object' ? JSON.stringify(v) : v}`);
  console.log('GRID (source = frame)');
  Object.entries(g).forEach(([k, v]) => row(k, v));
  console.log('DETAIL (source = frame)');
  Object.entries(d).forEach(([k, v]) => row(k, v));
}
if (problems.length) {
  console.log(`\nFAIL\n${problems.map((p) => ` - ${p}`).join('\n')}`);
  process.exit(1);
}
console.log('\nok: every frame moves like its source, and the numbers are the ones the prototype defines.');
