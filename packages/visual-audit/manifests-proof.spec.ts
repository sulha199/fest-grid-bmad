/**
 * Integration proof (Story 0.44's testing tier, AC13): browser-automation/AST-analysis surfaces
 * that can't be meaningfully unit-tested without mocking away the thing being verified are
 * proved here by actually running the example manifest entries end-to-end (isolated render,
 * both audit modes, all five AD-26 Rule 5/6 rule classes, and the pixel-diff secondary signal).
 *
 * Review Follow-up (2026-09-22): the previous `toHaveScreenshot()`-based pixel-diff test is
 * removed -- it diffed a self-captured baseline against the exact same render being checked, so
 * it could never fail by construction, and it pinned a win32-qualified snapshot file that would
 * fail outright on Linux CI (decision-needed item 3 / patch item 8). The real pixel-diff signal
 * (against `reference.prototypePngPath`'s actual source PNG, via `compare/pixel-diff.ts`) is now
 * exercised as part of `runManifestEntry` itself (patch item 6) and asserted below alongside the
 * other rule classes -- no separate snapshot mechanism, no committed platform-specific baseline.
 */

import { test, expect } from '@playwright/test';
import path from 'node:path';
import './manifests/index.js';
import { runManifestEntry } from './src/engine.js';
import { defaultRegistry, registerManifestEntry, type ManifestEntry } from './src/manifest.js';
import { MOBILE_PANEL_HTML } from './manifests/event-card-masonry-thumbnail-fallback.js';
import { checkPlacementOrder } from './src/rules/placement-order.js';
import { PHASE2_ENTRY_NAME, buildPhase2CanaryEntry } from './manifests/grid-container-masonry-phase2.js';
import { C1_ENTRY_NAME } from './manifests/event-action-bar-prototype-parity.js';
import { ACTION_BAR_NEO_LEDGER, EVENT_ACTION_BAR_NEO_ENTRY_NAME, buildActionBarNeobrutalismParityEntry } from './manifests/event-action-bar-neobrutalism-prototype-parity.js';
import { COMPACT_ENTRY_NAME } from './manifests/event-card-compact-prototype-parity.js';
import { TIMELINE_ENTRY_NAME } from './manifests/event-schedule-timeline-prototype-parity.js';
import { EVENT_SOURCE_POSTS_ENTRY_NAME } from './manifests/event-source-posts-prototype-parity.js';
import { EVENT_TITLE_BLOCK_ENTRY_NAME } from './manifests/event-title-block-prototype-parity.js';
import { EVENT_DETAIL_BODY_ENTRY_NAME } from './manifests/event-detail-body-prototype-parity.js';
import { mountManifestEntry } from './src/render.js';
import { DUMMY_DATE_CARD_WIDTHS, DUMMY_DATE_CASES, dummyDateEntryName } from './manifests/event-card-grid-dummy-date-label.js';
import { MONTH_DATE_CARD_WIDTHS, MONTH_DATE_CASES, monthDateEntryName } from './manifests/event-card-grid-month-date-label.js';
import { EVENT_CARD_GRID_ENTRY_NAME, EVENT_CARD_GRID_DUMMY_ENTRY_NAME, EVENT_CARD_GRID_MONTH_ENTRY_NAME } from './manifests/event-card-grid-prototype-parity.js';
import { EVENT_DISCOVERY_HEADER_ENTRY_NAME } from './manifests/event-discovery-header-prototype-parity.js';
import { filterDrawerEntries } from './manifests/event-filter-drawer-prototype-parity.js';
import { EVENT_EMPTY_STATE_ENTRY_NAME } from './manifests/event-empty-state-prototype-parity.js';
import type { ParityCheckResult } from './src/rules/prototype-parity.js';

const REPO_ROOT = path.resolve(__dirname, '..', '..');

test.describe('reference-based example: EventCardMasonry default-thumbnail-fallback (mobile)', () => {
  const NAME = 'event-card-masonry:default-thumbnail-fallback:175x400';

  test('manifest entry is registered under the expected component/variant/viewport triple', () => {
    expect(defaultRegistry.has(NAME)).toBe(true);
    const entry = defaultRegistry.get(NAME);
    expect(entry.mode).toBe('reference');
    expect(entry.renderScope).toBe('single-instance');
  });

  test('runs all declared rule classes plus the pixel-diff signal, and passes', async ({ page }) => {
    const result = await runManifestEntry(page, NAME, { repoRoot: REPO_ROOT });

    for (const ruleResult of result.ruleResults) {
      expect(ruleResult.pass, `${ruleResult.kind}: ${ruleResult.message}`).toBe(true);
    }
    expect(result.pass).toBe(true);

    const kinds = result.ruleResults.map((r) => r.kind).sort();
    // 'pixel-diff' (patch item 6): the secondary signal is now part of the engine's own result,
    // not just a separate toHaveScreenshot() test -- AC6's "failure in either signal fails the
    // check" is enforced by runManifestEntry itself.
    expect(kinds).toEqual(['color', 'intra-box-ratio', 'overflow', 'pixel-diff', 'sibling-dimension']);

    // The pixel-diff result really read the source-of-truth PNG (decision-needed item 3) --
    // confirm it reports real pixel counts against that file, not a self-captured baseline.
    const pixelDiffResult = result.ruleResults.find((r) => r.kind === 'pixel-diff');
    const details = pixelDiffResult?.details as { totalPixels: number; diffPixelCount: number } | undefined;
    expect(details?.totalPixels).toBeGreaterThan(0);
    expect(pixelDiffResult?.message).toContain('default-thumbnail-fallback.png');

    // The overflow rule enumerated formatEventStatus's real branches via ts-morph, not a
    // hand-authored list -- confirm more than the prototype's own single depicted "Now" state
    // was actually exercised (AC9's whole point).
    const overflowResult = result.ruleResults.find((r) => r.kind === 'overflow');
    const variantCount = (overflowResult?.details as { variants: unknown[] } | undefined)?.variants.length ?? 0;
    expect(variantCount).toBeGreaterThan(1);
  });

  test('negative canary: a deliberately wrong live render fails the intra-box-ratio check (Review Follow-up item 2)', async ({ page }) => {
    // Proves the fix actually closes the "can never fail" gap: the expected ratio is derived
    // from an *independently mounted* reference render (via mountReferenceFor), never from the
    // same live page being checked -- so mutating only the live page's markup here must make the
    // check fail, since the reference-derived expected ratio is unaffected by the mutation.
    const CANARY_NAME = 'event-card-masonry:default-thumbnail-fallback-canary:175x400';
    if (!defaultRegistry.has(CANARY_NAME)) {
      const baseEntry = defaultRegistry.get(NAME);
      // Shrink the month text drastically (text-xs -> text-[1px]) so the live render's actual
      // month:day font-size ratio is nowhere near the reference's real ~0.5 (12px/24px) ratio.
      const mutatedHtml = MOBILE_PANEL_HTML.replace(
        'text-xs font-bold uppercase tracking-wide pt-1.5" data-testid="date-month"',
        'text-[1px] font-bold uppercase tracking-wide pt-1.5" data-testid="date-month"'
      );
      expect(mutatedHtml).not.toBe(MOBILE_PANEL_HTML);

      const canaryEntry: ManifestEntry = {
        ...baseEntry,
        variant: 'default-thumbnail-fallback-canary',
        render: { kind: 'isolated-html', html: mutatedHtml },
        rules: [
          {
            kind: 'intra-box-ratio',
            selectorA: '[data-testid="date-month"]',
            selectorB: '[data-testid="date-day"]',
            dimension: 'fontSize',
            referenceSelectorA: '.text-xs.font-bold.uppercase.tracking-wide',
            referenceSelectorB: '.text-2xl.font-extrabold.leading-none',
          },
        ],
      };
      registerManifestEntry(CANARY_NAME, canaryEntry);
    }

    const result = await runManifestEntry(page, CANARY_NAME, { repoRoot: REPO_ROOT });
    expect(result.pass).toBe(false);
    const ratioResult = result.ruleResults[0];
    expect(ratioResult.kind).toBe('intra-box-ratio');
    expect(ratioResult.pass).toBe(false);
  });
});

test.describe('react-component mount example: CountBadge (Review Follow-up item 1)', () => {
  const NAME = 'count-badge:react-mount-overflow:200x100';

  test('manifest entry mounts a real @festgrid/ui component, not a hand-typed markup replica', () => {
    expect(defaultRegistry.has(NAME)).toBe(true);
    const entry = defaultRegistry.get(NAME);
    expect(entry.render.kind).toBe('react-component');
    expect(entry.mode).toBe('rule');
  });

  test('runs the color and sibling-dimension checks against the real mounted component and passes', async ({ page }) => {
    const result = await runManifestEntry(page, NAME, { repoRoot: REPO_ROOT });
    for (const ruleResult of result.ruleResults) {
      expect(ruleResult.pass, `${ruleResult.kind}: ${ruleResult.message}`).toBe(true);
    }
    expect(result.pass).toBe(true);
  });
});

test.describe('react-component mount example: EventCardDateBox Clock-icon-hasTime-today (Review Follow-up, round 2)', () => {
  const NAME = 'event-card-date-box:clock-icon-has-time-today:220x160';

  test('manifest entry mounts the real, unmodified EventCardDateBox export', () => {
    expect(defaultRegistry.has(NAME)).toBe(true);
    const entry = defaultRegistry.get(NAME);
    expect(entry.component).toBe('EventCardDateBox');
    expect(entry.render.kind).toBe('react-component');
    expect(entry.mode).toBe('rule');
  });

  test('mounts cleanly, renders the real Clock icon inline with the month text, and passes', async ({ page }) => {
    // This is the actual regression proof: mounting EventCardDateBox previously threw
    // `ReferenceError: require is not defined` (lucide-react's dual-package hazard) before
    // reaching any assertion at all. Reaching runManifestEntry's result here at all is already
    // proof the mount mechanism works against the story's real motivating component, not just
    // the lucide-free CountBadge fallback.
    const result = await runManifestEntry(page, NAME, { repoRoot: REPO_ROOT });
    for (const ruleResult of result.ruleResults) {
      expect(ruleResult.pass, `${ruleResult.kind}: ${ruleResult.message}`).toBe(true);
    }
    expect(result.pass).toBe(true);

    // Confirms the Clock icon's own <svg> was actually found by the second color rule (which
    // throws on zero matches) -- i.e. the hasTime && dayDiff === 0 icon path genuinely rendered,
    // not just the plain month/day text.
    const iconColorResult = result.ruleResults[1];
    expect(iconColorResult.kind).toBe('color');
    expect(iconColorResult.pass).toBe(true);
  });
});

// BUG-047: the `EventCardDateBox` overflow/clipping-on-word/time-content proof (Story 1.i1n,
// BUG-040) is removed along with its manifest entry — the scenario it proved (dayVariant='word'
// sizing) is dead code now that no content source ever produces word/time content (AC-DATE-1).
// Replaced below by two durable checks for AC-DATE-4/AC-DATE-5 (added during BUG-047's own code
// review — the width/height fixes were originally verified only by a throwaway script + a unit
// test asserting an exact class-string match, which the reviewer correctly flagged as weaker
// coverage than what was removed).

test.describe('rule-based example: EventCardDateBox width-consistency-1-vs-2-digit (AC-DATE-4)', () => {
  const NAME = 'event-card-date-box:width-consistency-1-vs-2-digit:300x160';

  test('manifest entry is registered as rule-based, multi-instance', () => {
    expect(defaultRegistry.has(NAME)).toBe(true);
    const entry = defaultRegistry.get(NAME);
    expect(entry.component).toBe('EventCardDateBox');
    expect(entry.mode).toBe('rule');
    expect(entry.renderScope).toBe('multi-instance');
  });

  test('a 1-digit day ("3") and a 2-digit day ("23") render the date-box at the same width', async ({ page }) => {
    const result = await runManifestEntry(page, NAME, { repoRoot: REPO_ROOT });
    for (const ruleResult of result.ruleResults) {
      expect(ruleResult.pass, `${ruleResult.kind}: ${ruleResult.message}`).toBe(true);
    }
    expect(result.pass).toBe(true);
  });
});

test.describe('rule-based example: EventCardDateBox date-box-height-matches-thumbnail (AC-DATE-5)', () => {
  const NAME = 'event-card-date-box:date-box-height-matches-thumbnail:400x400';

  test('manifest entry mounts the real, unmodified EventCard masonry-default composition', () => {
    expect(defaultRegistry.has(NAME)).toBe(true);
    const entry = defaultRegistry.get(NAME);
    expect(entry.component).toBe('EventCard');
    expect(entry.render.kind).toBe('react-component');
    expect(entry.mode).toBe('rule');
  });

  test('the visible date-box and the adjacent thumbnail render at the same height', async ({ page }) => {
    const result = await runManifestEntry(page, NAME, { repoRoot: REPO_ROOT });
    for (const ruleResult of result.ruleResults) {
      expect(ruleResult.pass, `${ruleResult.kind}: ${ruleResult.message}`).toBe(true);
    }
    expect(result.pass).toBe(true);
  });
});

test.describe('rule-based example: GridContainer masonry-columns-synthetic (multi-instance)', () => {
  const NAME = 'grid-container:masonry-columns-synthetic:800x600';

  test('manifest entry is registered as rule-based, multi-instance, with no reference source', () => {
    expect(defaultRegistry.has(NAME)).toBe(true);
    const entry = defaultRegistry.get(NAME);
    expect(entry.mode).toBe('rule');
    expect(entry.renderScope).toBe('multi-instance');
    expect(entry.reference).toBeUndefined();
  });

  test('sibling-dimension rule clusters across instances (columns) and passes the AD-27 width invariant', async ({ page }) => {
    const result = await runManifestEntry(page, NAME, { repoRoot: REPO_ROOT });
    expect(result.pass).toBe(true);

    const rule = result.ruleResults[0];
    expect(rule.kind).toBe('sibling-dimension');
    const clusters = (rule.details as { clusters: Array<{ values: number[] }> }).clusters;
    // Multi-instance render scope (AC3): three independent column instances, clustered as three
    // separate single-member clusters (by horizontal overlap), not one row cluster -- proving
    // Rule 5's clustering actually operates over what this manifest rendered (Rule 1a), not
    // hardcoded to assume single-instance.
    expect(clusters.length).toBe(3);
  });
});

test.describe('rule-based example: GridContainer masonry-real-eventcard (Story 0.45 AC9, real GridContainer + EventCard)', () => {
  const NAME = 'grid-container:masonry-real-eventcard:900x700';

  test('manifest entry mounts the real, unmodified GridContainer(layout="masonry") + EventCard, not a fixture replica', () => {
    expect(defaultRegistry.has(NAME)).toBe(true);
    const entry = defaultRegistry.get(NAME);
    expect(entry.component).toBe('GridContainer');
    expect(entry.render.kind).toBe('react-component');
    expect(entry.mode).toBe('rule');
    expect(entry.renderScope).toBe('multi-instance');
  });

  test('columns share one width and the leading items land one-per-column in index order, and passes', async ({ page }) => {
    const result = await runManifestEntry(page, NAME, { repoRoot: REPO_ROOT });

    for (const ruleResult of result.ruleResults) {
      expect(ruleResult.pass, `${ruleResult.kind}: ${ruleResult.message}`).toBe(true);
    }
    expect(result.pass).toBe(true);

    // Story 0.48: no `placement-order` rule entry any more (the generic rule kind needs a
    // distinct per-column container element to scope `querySelector` into, which the flat-parent
    // design no longer has — see the manifest file's own header). Just the two width signals now.
    const kinds = result.ruleResults.map((r) => r.kind);
    expect(kinds).toEqual(['sibling-dimension', 'intra-box-ratio', 'intra-box-ratio']);

    // AC9(b)'s real signal, verified directly here instead of via the generic rule: group items
    // client-side by their own `data-grid-container-column-index` value, find each column's
    // topmost (lowest-item-index) item, and reuse `checkPlacementOrder` (the same pure function
    // `engine.ts`'s `placement-order` rule kind itself calls) against that grouping — proving
    // the first N items (N = column count) land one-per-column, left to right, in index order —
    // the SSR/first-paint round-robin estimate this static server render always exercises (no
    // client hydration runs in this harness — see the manifest file's own header for why that's
    // the correct, deterministic thing to check here).
    const leadingIndicesByColumn = await page.$$eval('[data-grid-container-item]', (items) => {
      const byColumn = new Map<number, number>();
      for (const item of items) {
        const col = Number(item.getAttribute('data-grid-container-column-index'));
        const idx = Number(item.getAttribute('data-grid-container-item-index'));
        const current = byColumn.get(col);
        if (current === undefined || idx < current) {
          byColumn.set(col, idx);
        }
      }
      return Array.from(byColumn.entries())
        .sort((a, b) => a[0] - b[0])
        .map(([, leadingIndex]) => leadingIndex);
    });
    const placementResult = checkPlacementOrder(leadingIndicesByColumn);
    expect(placementResult.pass, placementResult.message).toBe(true);
    expect(leadingIndicesByColumn).toEqual([0, 1, 2]);
  });

  test('AD-27 Rule 1 — columns actually vary in HEIGHT independently (not CSS Grid row-locked), in the measured Phase 2', async ({ page }) => {
    // AD-27's actual regression: unlike plain CSS Grid's row-locked height sharing, masonry
    // columns stack independently, so genuinely different card heights produce genuinely
    // different column heights. CC-030 correction: this used to run against the server-rendered
    // Phase 1 manifest, where the premise is false by construction -- Phase 1 items are in-flow
    // CSS Grid items, and grid ROWS ARE SHARED across columns (a deliberate first-paint estimate,
    // see `grid-container.tsx`), so every column bottom was identical and the test could never
    // pass. Independent column heights only exist once the measured Phase 2 runs, which needs
    // the client-mounted manifest. Groups items by their own `data-grid-container-column-index`
    // and compares each column's max bottom edge.
    await runManifestEntry(page, PHASE2_ENTRY_NAME, { repoRoot: REPO_ROOT });
    const columnBottoms: number[] = await page.$$eval('[data-grid-container-item]', (items) => {
      const byColumn = new Map<number, number>();
      for (const item of items) {
        const col = Number(item.getAttribute('data-grid-container-column-index'));
        const bottom = item.getBoundingClientRect().bottom;
        const current = byColumn.get(col);
        if (current === undefined || bottom > current) {
          byColumn.set(col, bottom);
        }
      }
      return Array.from(byColumn.entries())
        .sort((a, b) => a[0] - b[0])
        .map(([, bottom]) => bottom);
    });
    expect(columnBottoms).toHaveLength(2);
    // Fixed card heights [150, 90, 120, 200, 80, 140] + 16px gaps place to bottoms 366 vs 478
    // (relative), so the two columns must differ by well over a rounding artifact.
    expect(Math.abs(columnBottoms[0] - columnBottoms[1])).toBeGreaterThan(20);
  });

  test('negative canary: a deliberately mismatched item width fails the intra-box-ratio check', async ({ page }) => {
    // Proves the real load-bearing width check can actually fail (see the manifest file's own
    // comment on why the sibling-dimension rule alone cannot): force one item's own rendered
    // width to diverge from its siblings. Story 0.48: there is no more `flex-grow`/per-column
    // flex track to override (removed along with the per-column wrapper) — instead this
    // overrides the SPECIFIC item (`data-grid-container-item-index="0"`) the width checks above
    // compare, directly, against Phase 1's `gridColumn`-placed-but-otherwise-unconstrained width.
    const CANARY_NAME = 'grid-container:masonry-real-eventcard-canary:900x700';
    if (!defaultRegistry.has(CANARY_NAME)) {
      const baseEntry = defaultRegistry.get(NAME);
      const canaryEntry: ManifestEntry = {
        ...baseEntry,
        variant: 'masonry-real-eventcard-canary',
        render: {
          kind: 'react-component',
          // Reuses the real fixture, but wraps it so item 0 gets forced to a fixed, clearly
          // mismatched width via an inline style injected after render -- a targeted DOM
          // mutation, not a hand-typed markup replica, kept minimal by post-processing the real
          // render's own HTML.
          render: baseEntry.render.kind === 'react-component' ? baseEntry.render.render : () => { throw new Error('unreachable'); },
          documentTemplate: (bodyHtml: string) => `
<script src="https://cdn.tailwindcss.com"></script>
<style>body{font-family:Inter,sans-serif; margin:0;}
[data-grid-container-item-index="0"] { width: 400px !important; }
</style>
<div class="p-6 bg-slate-100">${bodyHtml}</div>
`,
        },
      };
      registerManifestEntry(CANARY_NAME, canaryEntry);
    }

    const result = await runManifestEntry(page, CANARY_NAME, { repoRoot: REPO_ROOT });
    expect(result.pass).toBe(false);
    const ratioResults = result.ruleResults.filter((r) => r.kind === 'intra-box-ratio');
    expect(ratioResults.some((r) => !r.pass)).toBe(true);
  });

  test('AC10 — Phase 1 (SSR/first-paint, the only phase this manifest ever exercises) produces a real, non-collapsed container height', async ({ page }) => {
    // AC2's whole reason for Phase 1 existing: absolutely-positioned children (Phase 2) never
    // contribute to a parent's intrinsic size, so if items were abspos from the very first
    // render the container would collapse to ~0px until real measurements arrive — a genuine
    // CLS regression. This manifest's render mechanism (`renderToStaticMarkup`, no hydration,
    // per the manifest file's own header) always exercises exactly that unmeasurable SSR state,
    // making it this project's only real-browser-layout proof that Phase 1's in-flow CSS Grid
    // placement actually gives the browser a genuine non-zero height from real content alone —
    // jsdom-based component tests have no real CSS layout engine to verify this with.
    await runManifestEntry(page, NAME, { repoRoot: REPO_ROOT });
    const containerHeight = await page.$eval(
      '[data-grid-container-layout="masonry"]',
      (el) => el.getBoundingClientRect().height
    );
    expect(containerHeight).toBeGreaterThan(0);
  });
});

test.describe('rule-based example: GridContainer masonry Phase 2, client-mounted (CC-030 / Story 0.48 AC14)', () => {
  test('manifest entry mounts the real GridContainer client-side (client-bundle), not a server render', () => {
    const entry = defaultRegistry.get(PHASE2_ENTRY_NAME);
    expect(entry.render.kind).toBe('client-bundle');
    expect(entry.mode).toBe('rule');
  });

  test('Phase 2 is reached, items share one column width, never intersect, and stacked cards are exactly the gap apart', async ({ page }) => {
    const result = await runManifestEntry(page, PHASE2_ENTRY_NAME, { repoRoot: REPO_ROOT });
    for (const ruleResult of result.ruleResults) {
      expect(ruleResult.pass, `${ruleResult.kind}: ${ruleResult.message}`).toBe(true);
    }
    expect(result.ruleResults.map((r) => r.kind)).toEqual(['sibling-dimension', 'sibling-gap']);

    // Proof Phase 2 (absolute positioning) really ran, and the geometry is a true two-column grid.
    const geometry = await page.$$eval('[data-grid-container-item]', (items) =>
      items.map((el) => {
        const r = el.getBoundingClientRect();
        return { position: getComputedStyle(el).position, x: r.x, y: r.y, width: r.width, height: r.height };
      })
    );
    expect(geometry).toHaveLength(6);
    expect(geometry.every((g) => g.position === 'absolute')).toBe(true);
    const distinctXs = new Set(geometry.map((g) => Math.round(g.x)));
    expect(distinctXs.size).toBe(2);
    // The two columns together must fit inside the viewport (a full-width item would not).
    expect(Math.max(...geometry.map((g) => g.x + g.width))).toBeLessThanOrEqual(412);
    for (let i = 0; i < geometry.length; i += 1) {
      for (let j = i + 1; j < geometry.length; j += 1) {
        const a = geometry[i];
        const b = geometry[j];
        const intersects = a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
        expect(intersects, `items ${i} and ${j} must not intersect`).toBe(false);
      }
    }
  });

  for (const [canary, failingRule] of [
    ['single-line-gridcolumn', 'sibling-dimension'],
    ['no-row-gap', 'sibling-gap'],
  ] as const) {
    test(`negative canary '${canary}': re-creating the CC-030 defect makes ${failingRule} fail`, async ({ page }) => {
      const name = `grid-container:masonry-phase2-canary-${canary}:412x900`;
      if (!defaultRegistry.has(name)) {
        registerManifestEntry(name, buildPhase2CanaryEntry(canary));
      }
      const result = await runManifestEntry(page, name, { repoRoot: REPO_ROOT });
      const failing = result.ruleResults.find((r) => r.kind === failingRule);
      expect(failing?.pass, `${failingRule} should fail under canary '${canary}': ${failing?.message}`).toBe(false);
      expect(result.pass).toBe(false);
    });
  }
});

test.describe('prototype parity: EventActionPanel bar vs bar-states.html (the fidelity gate)', () => {
  const parityOf = (result: Awaited<ReturnType<typeof runManifestEntry>>): ParityCheckResult => {
    const rule = result.ruleResults.find((r) => r.kind === 'prototype-parity');
    expect(rule, 'the entry ran a prototype-parity rule').toBeDefined();
    return rule?.details as ParityCheckResult;
  };

  for (const name of [C1_ENTRY_NAME]) {
    test(`${name}: the real component matches the prototype frame, every remaining difference is in the ledger`, async ({ page }) => {
      const result = await runManifestEntry(page, name, { repoRoot: REPO_ROOT });
      const parity = parityOf(result);
      expect(result.pass, result.ruleResults.map((r) => r.message).join(' | ')).toBe(true);
      expect(parity.findings, 'no unrecorded difference').toEqual([]);
      expect(parity.staleDeviations, 'no stale or reason-less ledger entry').toEqual([]);
      // It compared something real: box + css values on several anchors, not a vacuous pass.
      expect(parity.comparedCount).toBeGreaterThan(15);
      // Open (undecided) differences are a ratchet: it only goes down (the owner decides, then the entry is fixed or becomes accepted).
      // A new one needs an owner question, not a bigger number here. Found when the gate was tightened on 2026-12-18: 15 pinned root causes
      // + 2 derived label entries + 3 colour entries (C3: +1, the status dot); the 8 icon-size and icon-button-border entries went away the same day
      // when the bar followed the prototype (owner: "samakan ikon dan border"). Lowered 2026-12-20: the owner's global neobrutalist theme
      // decided the primary's colour, weight, radius and shadow (now `accepted`, pinned); what is left is the primary padding, the bar and
      // icon-button fills. (C3 moved to the neobrutalism entry below on 2026-12-21.)
      const budget = 5;
      expect(parity.open.length, 'undecided differences only shrink').toBeLessThanOrEqual(budget);
      // Every accepted deviation names its basis (a record, not a shrug).
      for (const a of parity.accepted) {
        expect(a.reason.length, `${a.anchor}.${a.property} needs a reason`).toBeGreaterThan(40);
      }
    });
  }

  // Detail page, the action bar (neobrutalism frame `detail-mobile`, 2026-12-21): one row, status left, Directions CTA right.
  test(`${EVENT_ACTION_BAR_NEO_ENTRY_NAME}: the real bar matches the prototype frame, every remaining difference is in the ledger`, async ({ page }) => {
    const result = await runManifestEntry(page, EVENT_ACTION_BAR_NEO_ENTRY_NAME, { repoRoot: REPO_ROOT });
    const parity = parityOf(result);
    expect(result.pass, result.ruleResults.map((r) => r.message).join(' | ')).toBe(true);
    expect(parity.findings, 'no unrecorded difference').toEqual([]);
    expect(parity.staleDeviations, 'no stale or reason-less ledger entry').toEqual([]);
    expect(parity.comparedCount).toBeGreaterThan(40);
    expect(parity.open.length, 'undecided differences only shrink').toBe(0);
    for (const a of parity.accepted) {
      expect(a.reason.length, `${a.anchor}.${a.property} needs a reason`).toBeGreaterThan(40);
    }
  });

  // Detail page, the related-event card (neobrutalism frame `detail-mobile`, 2026-12-21): `EventCardCompact` with `showArrow`.
  test(`${COMPACT_ENTRY_NAME}: the related-event card matches the prototype frame, every remaining difference is in the ledger`, async ({ page }) => {
    const result = await runManifestEntry(page, COMPACT_ENTRY_NAME, { repoRoot: REPO_ROOT });
    const parity = parityOf(result);
    expect(result.pass, result.ruleResults.map((r) => r.message).join(' | ')).toBe(true);
    expect(parity.findings, 'no unrecorded difference').toEqual([]);
    expect(parity.staleDeviations, 'no stale or reason-less ledger entry').toEqual([]);
    expect(parity.comparedCount).toBeGreaterThan(50);
    // Two open: the status badge row (owner question) and the arrow's y that follows from it. The budget only shrinks.
    expect(parity.open.length, 'undecided differences only shrink').toBeLessThanOrEqual(2);
    for (const a of parity.accepted) {
      expect(a.reason.length, `${a.anchor}.${a.property} needs a reason`).toBeGreaterThan(40);
    }
  });

  // Detail page, the schedule timeline (neobrutalism frame `detail-mobile`, 2026-12-21): `EventScheduleTimeline`, a running, an upcoming (with its own place) and a climax card.
  test(`${TIMELINE_ENTRY_NAME}: the schedule timeline matches the prototype frame, every remaining difference is in the ledger`, async ({ page }) => {
    const result = await runManifestEntry(page, TIMELINE_ENTRY_NAME, { repoRoot: REPO_ROOT });
    const parity = parityOf(result);
    expect(result.pass, result.ruleResults.map((r) => r.message).join(' | ')).toBe(true);
    expect(parity.findings, 'no unrecorded difference').toEqual([]);
    expect(parity.staleDeviations, 'no stale or reason-less ledger entry').toEqual([]);
    expect(parity.comparedCount).toBeGreaterThan(300);
    expect(parity.open.length, 'undecided differences only shrink').toBe(0);
    for (const a of parity.accepted) {
      expect(a.reason.length, `${a.anchor}.${a.property} needs a reason`).toBeGreaterThan(40);
    }
  });

  // Detail page, the source posts (neobrutalism frame `detail-mobile`, 2026-12-21): `EventSourcePosts`, two rows (the primary one and a link-only one).
  test(`${EVENT_SOURCE_POSTS_ENTRY_NAME}: the source posts match the prototype frame, every remaining difference is in the ledger`, async ({ page }) => {
    const result = await runManifestEntry(page, EVENT_SOURCE_POSTS_ENTRY_NAME, { repoRoot: REPO_ROOT });
    const parity = parityOf(result);
    expect(result.pass, result.ruleResults.map((r) => r.message).join(' | ')).toBe(true);
    expect(parity.findings, 'no unrecorded difference').toEqual([]);
    expect(parity.staleDeviations, 'no stale or reason-less ledger entry').toEqual([]);
    expect(parity.comparedCount).toBeGreaterThan(250);
    expect(parity.open.length, 'undecided differences only shrink').toBe(0);
    for (const a of parity.accepted) {
      expect(a.reason.length, `${a.anchor}.${a.property} needs a reason`).toBeGreaterThan(40);
    }
  });

  // Detail page, the title block (neobrutalism frame `detail-mobile`, 2026-12-21): `EventTitleBlock`; the owner decided on 2026-12-21 to follow the prototype (badge row above the title).
  test(`${EVENT_TITLE_BLOCK_ENTRY_NAME}: the title block matches the prototype frame, every remaining difference is in the ledger`, async ({ page }) => {
    const result = await runManifestEntry(page, EVENT_TITLE_BLOCK_ENTRY_NAME, { repoRoot: REPO_ROOT });
    const parity = parityOf(result);
    expect(result.pass, result.ruleResults.map((r) => r.message).join(' | ')).toBe(true);
    expect(parity.findings, 'no unrecorded difference').toEqual([]);
    expect(parity.staleDeviations, 'no stale or reason-less ledger entry').toEqual([]);
    expect(parity.comparedCount).toBeGreaterThan(60);
    expect(parity.open.length, 'undecided differences only shrink').toBe(0);
    for (const a of parity.accepted) {
      expect(a.reason.length, `${a.anchor}.${a.property} needs a reason`).toBeGreaterThan(40);
    }
  });

  // Detail page, the body blocks of `EventDetailView` (neobrutalism frame `detail-mobile`, 2026-12-21): About card, hashtags, "Informasi & Berkas" tiles.
  test(`${EVENT_DETAIL_BODY_ENTRY_NAME}: the About card, hashtags and information tiles match the prototype frame, every remaining difference is in the ledger`, async ({ page }) => {
    const result = await runManifestEntry(page, EVENT_DETAIL_BODY_ENTRY_NAME, { repoRoot: REPO_ROOT });
    const parity = parityOf(result);
    expect(result.pass, result.ruleResults.map((r) => r.message).join(' | ')).toBe(true);
    expect(parity.findings, 'no unrecorded difference').toEqual([]);
    expect(parity.staleDeviations, 'no stale or reason-less ledger entry').toEqual([]);
    expect(parity.comparedCount).toBeGreaterThan(200);
    expect(parity.open.length, 'undecided differences only shrink').toBe(0);
    for (const a of parity.accepted) {
      expect(a.reason.length, `${a.anchor}.${a.property} needs a reason`).toBeGreaterThan(40);
    }
  });

  // Grid card (neobrutalism frame `grid-mobile-2col`, 2026-12-21): `EventCard`, the first card at 177 px. The owner chose the prototype's 12 px title and 28 px favorite square on 2026-12-21.
  test(`${EVENT_CARD_GRID_ENTRY_NAME}: the grid card matches the prototype frame, every remaining difference is in the ledger`, async ({ page }) => {
    const result = await runManifestEntry(page, EVENT_CARD_GRID_ENTRY_NAME, { repoRoot: REPO_ROOT });
    const parity = parityOf(result);
    expect(result.pass, result.ruleResults.map((r) => r.message).join(' | ')).toBe(true);
    expect(parity.findings, 'no unrecorded difference').toEqual([]);
    expect(parity.staleDeviations, 'no stale or reason-less ledger entry').toEqual([]);
    expect(parity.comparedCount).toBeGreaterThan(150);
    expect(parity.open.length, 'undecided differences only shrink').toBe(0);
    for (const a of parity.accepted) {
      expect(a.reason.length, `${a.anchor}.${a.property} needs a reason`).toBeGreaterThan(40);
    }
  });

  // Story 11.14: the dummy-date label state of the grid card. No frame shows it (owner, 2026-12-23): the same frame is rendered with the flagged props and the
  // differences that ARE the state (pill word and fill, label width) are accepted live-only entries; every other difference stays a finding.
  test(`${EVENT_CARD_GRID_DUMMY_ENTRY_NAME}: the flagged state differs from the frame only where the owner's decision says (live-only, accepted)`, async ({ page }) => {
    const result = await runManifestEntry(page, EVENT_CARD_GRID_DUMMY_ENTRY_NAME, { repoRoot: REPO_ROOT });
    const parity = parityOf(result);
    expect(result.pass, result.ruleResults.map((r) => r.message).join(' | ')).toBe(true);
    expect(parity.findings, 'no unrecorded difference').toEqual([]);
    expect(parity.staleDeviations, 'no stale or reason-less ledger entry').toEqual([]);
    expect(parity.open.length, 'undecided differences only shrink').toBe(0);
    const liveOnly = parity.accepted.filter((a) => a.reason.includes('Live-only state'));
    expect(liveOnly.map((a) => `${a.anchor}.${a.property}`).sort()).toEqual(['meta.box.width', 'status.background-color', 'status.box.width']);
    for (const a of liveOnly) expect(a.reason).toContain('2026-12-23');
  });

  // Story 11.33 part B: the month-date state of the grid card (no frame shows it): the same frame with a `month` row; only the differences that ARE the state are accepted.
  test(`${EVENT_CARD_GRID_MONTH_ENTRY_NAME}: the month state differs from the frame only where it is the state (live-only, accepted)`, async ({ page }) => {
    const result = await runManifestEntry(page, EVENT_CARD_GRID_MONTH_ENTRY_NAME, { repoRoot: REPO_ROOT });
    const parity = parityOf(result);
    expect(result.pass, result.ruleResults.map((r) => r.message).join(' | ')).toBe(true);
    expect(parity.findings, 'no unrecorded difference').toEqual([]);
    expect(parity.staleDeviations, 'no stale or reason-less ledger entry').toEqual([]);
    expect(parity.open.length, 'undecided differences only shrink').toBe(0);
    const liveOnly = parity.accepted.filter((a) => a.reason.includes('Live-only state'));
    expect(liveOnly.map((a) => `${a.anchor}.${a.property}`).sort()).toEqual(['meta.box.width', 'status.background-color', 'status.box.width']);
    for (const a of liveOnly) expect(a.reason).toContain('2026-12-24');
  });

  // Discovery header (neobrutalism frame `grid-mobile-2col`, 2026-12-21): `EventDiscoveryPanel`, drawer closed, 390 px. Owner decisions 2026-12-21: coral logo tile, 40 px column button and 34 px filter bar with 44 px hit areas, solid icons.
  test(`${EVENT_DISCOVERY_HEADER_ENTRY_NAME}: the discovery header matches the prototype frame, every remaining difference is in the ledger`, async ({ page }) => {
    const result = await runManifestEntry(page, EVENT_DISCOVERY_HEADER_ENTRY_NAME, { repoRoot: REPO_ROOT });
    const parity = parityOf(result);
    expect(result.pass, result.ruleResults.map((r) => r.message).join(' | ')).toBe(true);
    expect(parity.findings, 'no unrecorded difference').toEqual([]);
    expect(parity.staleDeviations, 'no stale or reason-less ledger entry').toEqual([]);
    expect(parity.comparedCount).toBeGreaterThan(120);
    expect(parity.open.length, 'undecided differences only shrink').toBe(0);
    for (const a of parity.accepted) {
      expect(a.reason.length, `${a.anchor}.${a.property} needs a reason`).toBeGreaterThan(40);
    }
  });

  // Grid page, the filter drawer and the location popup (neobrutalism frames `grid-filter-*`, owner prototype v3, 2026-12-22).
  for (const { name } of filterDrawerEntries) {
    test(`${name}: the filter frame matches the prototype, every remaining difference is in the ledger`, async ({ page }) => {
      const result = await runManifestEntry(page, name, { repoRoot: REPO_ROOT });
      const parity = parityOf(result);
      expect(result.pass, result.ruleResults.map((r) => r.message).join(' | ')).toBe(true);
      expect(parity.findings, 'no unrecorded difference').toEqual([]);
      expect(parity.staleDeviations, 'no stale or reason-less ledger entry').toEqual([]);
      expect(parity.comparedCount).toBeGreaterThan(100);
      expect(parity.open.length, 'undecided differences only shrink').toBe(0);
      for (const a of parity.accepted) {
        expect(a.reason.length, `${a.anchor}.${a.property} needs a reason`).toBeGreaterThan(40);
      }
    });
  }

  // Empty state (neobrutalism frame `grid-empty-state`, 2026-12-22): `DiscoveryEmptyState` with a filter active, 390 px.
  test(`${EVENT_EMPTY_STATE_ENTRY_NAME}: the empty state matches the prototype frame, every remaining difference is in the ledger`, async ({ page }) => {
    const result = await runManifestEntry(page, EVENT_EMPTY_STATE_ENTRY_NAME, { repoRoot: REPO_ROOT });
    const parity = parityOf(result);
    expect(result.pass, result.ruleResults.map((r) => r.message).join(' | ')).toBe(true);
    expect(parity.findings, 'no unrecorded difference').toEqual([]);
    expect(parity.staleDeviations, 'no stale or reason-less ledger entry').toEqual([]);
    expect(parity.comparedCount).toBeGreaterThan(80);
    expect(parity.open.length, 'undecided differences only shrink').toBe(0);
    for (const a of parity.accepted) {
      expect(a.reason.length, `${a.anchor}.${a.property} needs a reason`).toBeGreaterThan(40);
    }
  });

  test('negative canary "drift": a primary 12px taller than the prototype fails and names primary.box.height', async ({ page }) => {
    const entry = buildActionBarNeobrutalismParityEntry('canary-drift');
    if (entry.render.kind !== 'client-bundle') throw new Error('expected a client-bundle render');
    const original = entry.render.documentTemplate;
    if (!original) throw new Error('expected a documentTemplate');
    entry.render.documentTemplate = (body) => original(body).replace('</head>', '<style>[role="region"] a{height:56px !important}</style></head>');
    const name = 'event-action-panel:bar-prototype-parity-canary-drift:390x300';
    if (!defaultRegistry.has(name)) registerManifestEntry(name, entry);
    const result = await runManifestEntry(page, name, { repoRoot: REPO_ROOT });
    const parity = parityOf(result);
    expect(result.pass).toBe(false);
    expect(parity.findings.some((f) => f.anchor === 'primary' && f.property === 'box.height'), result.ruleResults[0].message).toBe(true);
  });

  // The tightening of 2026-12-18: an open or accepted entry is pinned to its values, so drift BEHIND the ledger is a finding again.
  for (const [label, css, anchor, property, live] of [
    ['radius 6px -> 20px on the primary (a themed value, but a change must show)', '[role="region"] a{border-radius:20px !important}', 'primary', 'border-top-left-radius', '20px'],
    ['inner padding 20px -> 32px on the primary', '[role="region"] a{padding-left:32px !important}', 'primary', 'padding-left', '32px'],
    ['icon 12px -> 24px on the primary', '[role="region"] a > svg{width:24px !important;height:24px !important}', 'primary-icon', 'box.width', '24px'],
    ['primary background -> red (colour is compared too; a change must show)', '[role="region"] a{background-color:rgb(255,0,0) !important}', 'primary', 'background-color', 'rgb(255, 0, 0)'],
    ['status dot colour changes (the prototype dot is yellow)', '[role="region"] p > span[aria-hidden="true"]{background-color:rgb(255,0,0) !important}', 'status-dot', 'background-color', 'rgb(255, 0, 0)'],
    ['a 1px change of the right inset (ledger pinned at 203.86px)', '[role="region"]{padding-right:17px !important}', 'primary', 'box.x', '202.86px'],
  ] as const) {
    test(`negative canary "drift behind the ledger": ${label}`, async ({ page }) => {
      const id = `canary-pinned-${anchor}-${property}`.replace(/[^a-z0-9-]/gi, '-');
      const entry = buildActionBarNeobrutalismParityEntry(id);
      if (entry.render.kind !== 'client-bundle') throw new Error('expected a client-bundle render');
      const original = entry.render.documentTemplate;
      if (!original) throw new Error('expected a documentTemplate');
      entry.render.documentTemplate = (body) => original(body).replace('</head>', `<style>${css}</style></head>`);
      const name = `event-action-panel:bar-prototype-parity-${id}:390x300`;
      if (!defaultRegistry.has(name)) registerManifestEntry(name, entry);
      const result = await runManifestEntry(page, name, { repoRoot: REPO_ROOT });
      const parity = parityOf(result);
      expect(result.pass).toBe(false);
      const hit = parity.findings.find((f) => f.anchor === anchor && f.property === property);
      expect(hit, result.ruleResults[0].message).toBeDefined();
      expect(hit?.live).toBe(live);
    });
  }

  test('negative canary "stale ledger": an accepted deviation that no longer differs fails the check', async ({ page }) => {
    const entry = buildActionBarNeobrutalismParityEntry('canary-stale', [
      ...ACTION_BAR_NEO_LEDGER,
      { anchor: 'bar', property: 'box.width', reason: 'A difference that was fixed long ago but is still listed as accepted.' },
    ]);
    const name = 'event-action-panel:bar-prototype-parity-canary-stale:390x300';
    if (!defaultRegistry.has(name)) registerManifestEntry(name, entry);
    const result = await runManifestEntry(page, name, { repoRoot: REPO_ROOT });
    const parity = parityOf(result);
    expect(result.pass).toBe(false);
    expect(parity.findings).toEqual([]);
    expect(parity.staleDeviations.map((d) => `${d.anchor}.${d.property}`)).toEqual(['bar.box.width']);
  });

  test('negative canary "typo": an anchor selector that matches nothing on either side fails instead of passing vacuously', async ({ page }) => {
    const entry = buildActionBarNeobrutalismParityEntry('canary-typo', ACTION_BAR_NEO_LEDGER, [
      { name: 'typo', selector: '.does-not-exist', referenceSelector: '.does-not-exist', properties: [] },
    ]);
    const name = 'event-action-panel:bar-prototype-parity-canary-typo:390x300';
    if (!defaultRegistry.has(name)) registerManifestEntry(name, entry);
    const result = await runManifestEntry(page, name, { repoRoot: REPO_ROOT });
    const parity = parityOf(result);
    expect(result.pass).toBe(false);
    expect(parity.findings.some((f) => f.anchor === 'typo' && f.property === '(element)')).toBe(true);
  });
});

// Story 11.14 (owner, 2026-12-23): the dummy-date label on the grid card's mono line at card widths 175 px (390 px phone), 160 px (360 px) and 140 px (320 px).
// No prototype frame shows this state: the owner's placement is the contract. Each case is one stacked card; the checks run in the browser.
test.describe('grid card dummy-date label (Story 11.14, owner verification 2)', () => {
  for (const width of DUMMY_DATE_CARD_WIDTHS) {
    test(`${dummyDateEntryName(width)}: no overflow, label before the distance, only the distance is cut (label whole at 175 px)`, async ({ page }) => {
      await mountManifestEntry(page, defaultRegistry.get(dummyDateEntryName(width)));
      const measured = await page.evaluate(() => {
        const out: Array<{
          index: number; text: string; cardRight: number; wrapperRight: number; cardOverflows: boolean; pageOverflows: boolean;
          labelEnd: number; labelRight: number; labelLeft: number; distanceLeft: number | null; distanceRight: number | null; metaRight: number; metaLeft: number; metaClipped: boolean;
        }> = [];
        for (const wrapper of Array.from(document.querySelectorAll<HTMLElement>('[data-case]'))) {
          const card = wrapper.querySelector('article') as HTMLElement;
          const meta = wrapper.querySelector('[data-event-card-meta]') as HTMLElement;
          const text = meta.textContent ?? '';
          // The label is the text before the " • " that precedes the distance, or the whole text when there is no distance.
          const labelEnd = text.includes(' • ') ? text.indexOf(' • ') : text.length;
          // A range over `[from, to)` of the line's text, whatever the number of text nodes React made of it.
          const rangeOf = (from: number, to: number): Range => {
            const walker = document.createTreeWalker(meta, NodeFilter.SHOW_TEXT);
            const range = document.createRange();
            let seen = 0;
            let started = false;
            for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
              const length = node.data.length;
              if (!started && from < seen + length) { range.setStart(node, from - seen); started = true; }
              if (started && to <= seen + length) { range.setEnd(node, to - seen); break; }
              seen += length;
            }
            return range;
          };
          const labelBox = rangeOf(0, labelEnd).getBoundingClientRect();
          // The distance is the text after the " • " separator (none for a label-only line).
          const distanceBox = text.includes(' • ') ? rangeOf(labelEnd + 3, text.length).getBoundingClientRect() : null;
          const metaBox = meta.getBoundingClientRect();
          out.push({
            index: Number(wrapper.dataset.case), text,
            cardRight: card.getBoundingClientRect().right, wrapperRight: wrapper.getBoundingClientRect().right,
            cardOverflows: card.scrollWidth > card.clientWidth,
            pageOverflows: document.documentElement.scrollWidth > document.documentElement.clientWidth,
            labelEnd, labelRight: labelBox.right, labelLeft: labelBox.left, distanceLeft: distanceBox ? distanceBox.left : null, distanceRight: distanceBox ? distanceBox.right : null, metaRight: metaBox.right, metaLeft: metaBox.left,
            metaClipped: meta.scrollWidth > meta.clientWidth,
          });
        }
        return out;
      });
      expect(measured).toHaveLength(DUMMY_DATE_CASES.length);
      for (const m of measured) {
        const c = DUMMY_DATE_CASES[m.index];
        const where = `${width}px case ${m.index} (${c.lang} ${c.stage}): "${m.text}"`;
        expect(m.cardOverflows, `${where}: card scrolls horizontally`).toBe(false);
        expect(m.pageOverflows, `${where}: page scrolls horizontally`).toBe(false);
        expect(m.cardRight, `${where}: card is wider than its box`).toBeLessThanOrEqual(m.wrapperRight + 0.5);
        // The label comes first: no label text is a failure, and with a distance the distance sits after the label's right edge on the page (a measured order, not the text order).
        expect(m.labelEnd, `${where}: no label text`).toBeGreaterThan(0);
        if (c.distanceKm !== null) {
          expect(m.text.indexOf('km'), where).toBeGreaterThan(m.labelEnd);
          expect(m.distanceLeft as number, `${where}: the distance does not come after the label`).toBeGreaterThanOrEqual(m.labelRight - 0.5);
        } else {
          expect(m.distanceLeft, `${where}: a line without a distance has no distance run`).toBeNull();
        }
        expect(m.labelLeft, `${where}: label starts outside its box`).toBeGreaterThanOrEqual(m.metaLeft - 0.5);
        // The label is whole at every width (the owner's guarantee at 175 px; at 160 and 140 px the owner accepted that the distance loses room, never the label).
        expect(m.labelRight, `${where}: the label is cut by the ellipsis`).toBeLessThanOrEqual(m.metaRight + 0.5);
        // When the line is cut, the part that is cut is the distance: it runs past the box, the label does not.
        if (m.metaClipped) expect(m.distanceRight as number, `${where}: the line is cut but not in the distance`).toBeGreaterThan(m.metaRight - 0.5);
      }
    });
  }
});

// Story 11.33 part B (AC B5): the month-date line on the grid card's mono line at 175, 160 and 140 px. The line is `truncate` (one line, ellipsis), so on a narrow
// card the end of the line is cut: the month and year must stay whole, the marker ("date TBC" / "tgl menyusul") is what goes first. The widths measured are recorded in
// the Dev Agent Record of the story.
test.describe('grid card month-date line (Story 11.33 part B, AC B5)', () => {
  for (const width of MONTH_DATE_CARD_WIDTHS) {
    test(`${monthDateEntryName(width)}: no overflow, the month and year stay whole, only the end of the line is cut`, async ({ page }) => {
      await mountManifestEntry(page, defaultRegistry.get(monthDateEntryName(width)));
      const measured = await page.evaluate(() => {
        const out: Array<{
          index: number; text: string; cardOverflows: boolean; pageOverflows: boolean; cardRight: number; wrapperRight: number;
          metaLeft: number; metaRight: number; metaClipped: boolean; monthRight: number; lineRight: number; hiddenIsVisualText: boolean;
        }> = [];
        for (const wrapper of Array.from(document.querySelectorAll<HTMLElement>('[data-case]'))) {
          const card = wrapper.querySelector('article') as HTMLElement;
          const meta = wrapper.querySelector('[data-event-card-meta]') as HTMLElement;
          const visual = meta.querySelector('[aria-hidden="true"]') as HTMLElement;
          const text = visual.textContent ?? '';
          // Text before the first " · " is the stage word and the month and year ("Pengumuman Agu 2027"): it must be whole.
          const markerStart = text.indexOf(' · ');
          const walker = document.createTreeWalker(visual, NodeFilter.SHOW_TEXT);
          const textNode = walker.nextNode() as Text;
          const range = document.createRange();
          range.setStart(textNode, 0);
          range.setEnd(textNode, markerStart);
          const monthBox = range.getBoundingClientRect();
          const full = document.createRange();
          full.setStart(textNode, 0);
          full.setEnd(textNode, textNode.data.length);
          const metaBox = meta.getBoundingClientRect();
          out.push({
            index: Number(wrapper.dataset.case), text,
            cardOverflows: card.scrollWidth > card.clientWidth,
            pageOverflows: document.documentElement.scrollWidth > document.documentElement.clientWidth,
            cardRight: card.getBoundingClientRect().right, wrapperRight: wrapper.getBoundingClientRect().right,
            metaLeft: metaBox.left, metaRight: metaBox.right, metaClipped: meta.scrollWidth > meta.clientWidth,
            monthRight: monthBox.right, lineRight: full.getBoundingClientRect().right,
            hiddenIsVisualText: markerStart > 0,
          });
        }
        return out;
      });
      expect(measured).toHaveLength(MONTH_DATE_CASES.length);
      for (const m of measured) {
        const c = MONTH_DATE_CASES[m.index];
        const where = `${width}px case ${m.index} (${c.lang} ${c.stage} ${c.month}): "${m.text}" (month ends ${m.monthRight.toFixed(1)}, box ends ${m.metaRight.toFixed(1)}, line ends ${m.lineRight.toFixed(1)})`;
        expect(m.hiddenIsVisualText, `${where}: no month text before the marker`).toBe(true);
        expect(m.cardOverflows, `${where}: card scrolls horizontally`).toBe(false);
        expect(m.pageOverflows, `${where}: page scrolls horizontally`).toBe(false);
        expect(m.cardRight, `${where}: card is wider than its box`).toBeLessThanOrEqual(m.wrapperRight + 0.5);
        expect(m.monthRight, `${where}: the month and year are cut by the ellipsis`).toBeLessThanOrEqual(m.metaRight + 0.5);
        // When the line is cut, what is cut is the end of the line, never its start.
        if (m.metaClipped) expect(m.lineRight, `${where}: the line is cut but runs inside its box`).toBeGreaterThan(m.metaRight - 0.5);
      }
    });
  }
});
