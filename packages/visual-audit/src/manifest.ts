/**
 * AD-26 manifest entry type + registry.
 *
 * A manifest entry declares what's checked for one component/variant/viewport triple
 * (AD-26 Rule 3) -- never inline per-story code. `registerManifestEntry` rejects a second
 * entry declaring the same triple (AC4).
 */

export interface Viewport {
  width: number;
  height: number;
}

/** AD-26 Rule 4: isolated-component-render is the default -- no live server, no DB, no auth. */
export interface IsolatedRender {
  kind: 'isolated-html';
  /** Static markup, or a function producing it from the manifest's fixture props. */
  html: string | ((fixtureProps: Record<string, unknown>) => string);
}

/**
 * AD-26 Rule 4 escape hatch: documented fallback for genuinely route/data-dependent checks
 * only. Not exercised by this story's own example manifests (AC5).
 */
export interface LiveRouteRender {
  kind: 'live-route';
  url: string;
}

/**
 * Mount-backed render (Review Follow-up, 2026-09-22 ruling): renders a real React component
 * tree -- e.g. `EventCard`/`EventCardDateBox` from `@festgrid/ui` -- server-side to static
 * markup via `react-dom/server`, then loads that markup the same isolated, server/DB/auth-free
 * way `isolated-html` does. This is what lets the engine audit the actual production component
 * (closing the "can't mount a real React component" gap AC5 originally left open) instead of
 * only ever re-typing its markup by hand into a fixture string.
 *
 * `render` receives the manifest entry's `fixtureProps` and must return a React element (build
 * it with `React.createElement(Component, props)` -- no JSX build step is required in this
 * package). `documentTemplate`, if provided, wraps the rendered markup in a full HTML document
 * (head/theme/script tags); when omitted, `render.ts`'s default Tailwind-CDN-shaped template is
 * used (see `wrapBodyHtml`), matching every other fixture in this package.
 */
export interface ReactComponentRender {
  kind: 'react-component';
  render: (fixtureProps: Record<string, unknown>) => import('react').ReactElement;
  documentTemplate?: (bodyHtml: string) => string;
}

/**
 * Client-mounted render (CC-030): bundles a browser entry module with esbuild and runs it in the
 * page, so a component's CLIENT-ONLY behavior (refs, effects, measurement-driven re-renders) is
 * audited in a real browser. `react-component` cannot reach it -- `renderToStaticMarkup` never runs
 * effects or ref callbacks, so e.g. `GridContainer`'s measured Phase 2 never happens there.
 *
 * `entryFile` is relative to this package's root. `beforeScript` (optional) runs before the bundle.
 * `waitForSelector` must match once the entry considers the component ready for auditing.
 */
export interface ClientBundleRender {
  kind: 'client-bundle';
  entryFile: string;
  waitForSelector: string;
  beforeScript?: string;
  documentTemplate?: (bodyHtml: string) => string;
}

export type RenderSpec = IsolatedRender | LiveRouteRender | ReactComponentRender | ClientBundleRender;

/** AD-26 Rule 5, sibling-dimension consistency: default absolute tolerance <=2px. */
export interface SiblingDimensionRule {
  kind: 'sibling-dimension';
  /** Selector matching every element in the candidate sibling set to auto-cluster (Rule 5). */
  selector: string;
  dimension: 'width' | 'height';
  toleranceAbsolutePx?: number;
}

/**
 * CC-030: vertical-gap consistency between stacked siblings. Items are clustered into columns by
 * horizontal overlap; each column's consecutive items (by top edge) must be `expectedPx` apart.
 */
export interface SiblingGapRule {
  kind: 'sibling-gap';
  selector: string;
  expectedPx: number;
  toleranceAbsolutePx?: number;
}

/** AD-26 Rule 5, intra-box ratio consistency: default relative tolerance +-8-10%. */
export interface IntraBoxRatioRule {
  kind: 'intra-box-ratio';
  selectorA: string;
  selectorB: string;
  dimension: 'width' | 'height' | 'fontSize';
  /** Explicit DESIGN.md/token-sourced ratio. Omit to derive once from the reference prototype's
   * own rendered ratio (reference-based manifests only). */
  expectedRatio?: number;
  toleranceRelative?: number;
  /**
   * Selectors to use against the *independently mounted reference render* when deriving
   * `expectedRatio` (Review Follow-up item 2). The real validated prototype HTML file is
   * design-artifact markup, not this manifest's own fixture -- it generally has no
   * `data-testid` attributes (or other selectors invented for the live-render fixture), so a
   * manifest author declares the selectors that actually address the same two elements inside
   * the real prototype file here. Defaults to `selectorA`/`selectorB` when omitted, for the rare
   * case where the live and reference markup genuinely share the same selector.
   */
  referenceSelectorA?: string;
  referenceSelectorB?: string;
}

/** AD-26 Rule 5, overflow/clipping via ts-morph branch enumeration of a formatting function. */
export interface OverflowRule {
  kind: 'overflow';
  /** Selector of the content slot whose overflow is checked for every enumerated variant. */
  selector: string;
  formattingFunction: {
    filePath: string;
    functionName: string;
  };
  /** Renders one enumerated variant's return value into full page markup for that render. */
  buildFixtureHtml: (variantLabel: string) => string;
}

/** AD-26 Rule 6: color fidelity, token-exact-match primary / pixel-diff fallback. */
export interface ColorRule {
  kind: 'color';
  selector: string;
  cssProperty: 'color' | 'backgroundColor';
  /** Primary signal: exact computed-value match against the resolved token. */
  expectedToken?: { name: string; resolvedValue: string };
}

/**
 * Story 0.45 AC9(b): placement-order consistency -- the first N items (N = number of columns)
 * must land one-per-column, left to right, in index order (AD-27 Rule 1/4's row-major-approximate
 * placement, as opposed to CSS multi-column's rejected column-major reading order).
 */
export interface PlacementOrderRule {
  kind: 'placement-order';
  /** Selector matching each column-track element, expected in left-to-right DOM order. */
  columnSelector: string;
  /** Selector (matched within each column) for an item's DOM node, carrying `itemIndexAttribute`. */
  itemSelector: string;
  /** Attribute holding an item's original (pre-placement) index, e.g. `data-masonry-item-index`. */
  itemIndexAttribute: string;
}

/** One element pair compared by `prototype-parity`: the same element in the live render and in the prototype. */
export interface ParityAnchorSpec {
  /** Name used in findings and in `acceptedDeviations`. */
  name: string;
  /** CSS selector inside the live root. `:scope` is the root itself. Must match 0 or 1 element. */
  selector: string;
  /** CSS selector inside the prototype root. `:scope` is the root itself. Must match 0 or 1 element. */
  referenceSelector: string;
  /** Computed CSS properties compared on this anchor, replacing the rule-wide list (box properties are always compared). */
  properties?: string[];
  /** `false` skips the box comparison (default true): for a wrapper whose box includes markup-only padding. An array compares only those edges (an icon: `['width','height']`). */
  compareBox?: boolean | Array<'x' | 'y' | 'width' | 'height'>;
  /**
   * `'element'` (default): the element's own border box. `'text'`: the union box of the text the element renders
   * (its text nodes, descendants included, `sr-only` text excluded): use it where the live side has bare text and the
   * prototype wraps it in a span (or the other way round), so the glyphs' position is compared, not the wrapper's.
   */
  measure?: 'element' | 'text';
}

/**
 * Prototype parity: the validated prototype HTML is the contract; the live render of the real
 * component must match it element by element (box geometry relative to the root, plus computed
 * style). Both sides are rendered with the SAME CSS, built from the real `apps/web` Tailwind
 * config (`vendor/tailwind.parity.generated.css`), so a difference comes from markup/classes, never
 * from a token. See `rules/prototype-parity.ts` for the findings vs accepted-deviation ledger.
 *
 * Needs `entry.mode === 'rule'` or `'reference'` alike: it reads only its own fields.
 */
export interface PrototypeParityRule {
  kind: 'prototype-parity';
  /** Validated prototype HTML, relative to the repo root. */
  prototypeHtmlPath: string;
  /** Playwright selector (CSS, `:has-text()`, ...) of the ONE element in the prototype that frames this state. */
  referenceRoot: string;
  /** CSS selector of the root element in the live render (one match). */
  liveRoot: string;
  /** Viewport used to render the prototype page (a multi-frame prototype page is wider than one frame). */
  referenceViewport: Viewport;
  anchors: ParityAnchorSpec[];
  /** Computed CSS properties compared on every anchor. Defaults to `DEFAULT_PARITY_PROPERTIES`. */
  properties?: string[];
  /** Tolerance for box edges and px-valued lengths. Default 1px; a manifest that pins pixel spacing should say 0.25. */
  tolerancePx?: number;
  /** Differences the owner accepted, each with its reason (a stale or reason-less entry fails). */
  acceptedDeviations?: Array<{ anchor: string; property: string; status?: 'accepted' | 'open'; reason: string; live?: string; reference?: string }>;
}

export type Rule = SiblingDimensionRule | SiblingGapRule | IntraBoxRatioRule | OverflowRule | ColorRule | PlacementOrderRule | PrototypeParityRule;

export interface ReferenceSource {
  /** Path to the validated prototype HTML, relative to the repo root. */
  prototypeHtmlPath: string;
  /** Path to the source PNG the prototype was validated against, relative to the repo root --
   * the real diff target for AD-26 Rule 2's secondary signal (Review Follow-up item 3). */
  prototypePngPath: string;
  /** Selector to screenshot for the `prototypePngPath` pixel-diff secondary signal; defaults to
   * the full viewport when omitted. */
  pixelDiffSelector?: string;
  pixelDiffOptions?: { maxDiffPixelRatio?: number; threshold?: number };
}

export interface ManifestEntry {
  component: string;
  variant: string;
  viewport: Viewport;
  /** AD-26 Rule 1a: render scope is per-entry, never fixed by the engine. */
  renderScope: 'single-instance' | 'multi-instance';
  /** AD-26 Rule 1: two audit modes, one check engine. */
  mode: 'reference' | 'rule';
  render: RenderSpec;
  /** Required when mode === 'reference'. */
  reference?: ReferenceSource;
  fixtureProps?: Record<string, unknown>;
  rules: Rule[];
}

function tripleKey(entry: Pick<ManifestEntry, 'component' | 'variant' | 'viewport'>): string {
  return `${entry.component}::${entry.variant}::${entry.viewport.width}x${entry.viewport.height}`;
}

export class DuplicateManifestEntryError extends Error {
  constructor(key: string) {
    super(`A manifest entry already exists for component/variant/viewport triple "${key}"`);
    this.name = 'DuplicateManifestEntryError';
  }
}

export class ManifestEntryNotFoundError extends Error {
  constructor(name: string) {
    super(`No manifest entry registered under name "${name}"`);
    this.name = 'ManifestEntryNotFoundError';
  }
}

/**
 * Registry keyed by an explicit `name` for lookup convenience, but uniqueness is enforced on
 * the component/variant/viewport triple (AC4) -- two differently-named entries for the same
 * triple are still rejected.
 */
export class ManifestRegistry {
  private byName = new Map<string, ManifestEntry>();
  private byTriple = new Map<string, string>();

  register(name: string, entry: ManifestEntry): void {
    const key = tripleKey(entry);
    const existingName = this.byTriple.get(key);
    if (existingName !== undefined) {
      throw new DuplicateManifestEntryError(key);
    }
    if (entry.mode === 'reference' && !entry.reference) {
      throw new Error(`Manifest entry "${name}" declares mode "reference" but has no reference source`);
    }
    this.byName.set(name, entry);
    this.byTriple.set(key, name);
  }

  get(name: string): ManifestEntry {
    const entry = this.byName.get(name);
    if (!entry) {
      throw new ManifestEntryNotFoundError(name);
    }
    return entry;
  }

  has(name: string): boolean {
    return this.byName.has(name);
  }

  list(): Array<{ name: string; entry: ManifestEntry }> {
    return Array.from(this.byName.entries()).map(([name, entry]) => ({ name, entry }));
  }
}

/** The process-wide registry manifests register themselves into (mirrors a simple import-time
 * side-effect registration pattern, same as e.g. route-table registries elsewhere in the repo). */
export const defaultRegistry = new ManifestRegistry();

export function registerManifestEntry(name: string, entry: ManifestEntry): void {
  defaultRegistry.register(name, entry);
}
