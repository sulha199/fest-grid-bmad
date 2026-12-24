/**
 * Prototype parity: the validated prototype HTML is the contract, and the real React component,
 * mounted in a browser, must match it element by element (box geometry and computed style).
 *
 * Why this exists: a prototype re-described in prose (story text, ACs) and re-implemented from that
 * prose drifts silently, and nothing measured the result against the prototype itself. This rule
 * measures both renders with the same CSS (built from the real `apps/web` Tailwind config) and
 * reports every difference as a named finding.
 *
 * A difference is either a FINDING (fails the check) or an ACCEPTED DEVIATION (an owner decision,
 * recorded with its reason in the manifest, the way `prototypes/validation-log.md` records a
 * deliberate deviation). Two guards keep that ledger honest:
 *  - an accepted deviation that no longer differs is STALE and fails the check, so a fixed
 *    difference cannot stay "accepted" forever;
 *  - an accepted deviation needs a non-empty reason.
 *
 * Pure logic, no Playwright/DOM dependency: unit-testable directly (the package's tooling tier).
 */

export interface ParityBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** One element, measured with its box RELATIVE to the render's root element (frame chrome drops out). */
export interface ParityMeasure {
  box: ParityBox;
  computed: Record<string, string>;
}

export interface AcceptedDeviation {
  /** The anchor's name, as declared in the rule. */
  anchor: string;
  /** `box.x`, `box.y`, `box.width`, `box.height`, a computed CSS property, or `(element)` for presence. */
  property: string;
  /**
   * `accepted` (default): the owner decided the component differs from the prototype here; `reason` cites the decision.
   * `open`: a difference nobody has decided yet. It does not fail the check, but it is reported on every run
   * (`ParityCheckResult.open`) and goes stale like an accepted one, so it can only shrink: fix the component, or
   * the owner decides and the entry becomes `accepted`.
   */
  status?: 'accepted' | 'open';
  /** Accepted: the owner decision or story/fix id that allows it. Open: what is undecided and since when. Required. */
  reason: string;
  /**
   * Pin the accepted difference to the exact values it was accepted at (live value as `box`/computed prints it).
   * Without a pin, an accepted deviation also hides FURTHER drift on the same property (accepted at 16px vs 20px,
   * later 30px vs 20px: still "accepted"). With a pin, a changed value is a finding again and the pinned entry goes stale.
   * Give both, or neither.
   */
  live?: string;
  reference?: string;
}

export interface ParityFinding {
  anchor: string;
  property: string;
  live: string;
  reference: string;
}

export interface ParityAnchorMeasure {
  name: string;
  /** Overrides the rule-wide property list for this anchor (an icon-only button has no type to compare). */
  properties?: readonly string[];
  /**
   * `false` skips the box comparison (default true): for a wrapper whose box includes markup-only padding.
   * `['width','height']` compares only those edges: for an icon whose size is the contract and whose position follows from its button.
   */
  compareBox?: boolean | ReadonlyArray<'x' | 'y' | 'width' | 'height'>;
  /** `null` = the selector matched nothing on that side. */
  live: ParityMeasure | null;
  reference: ParityMeasure | null;
}

export interface ParityCheckInput {
  anchors: ParityAnchorMeasure[];
  /** CSS properties compared on every anchor (box properties are always compared). */
  properties: readonly string[];
  /** Tolerance for box edges and px-valued CSS lengths. Default 1px. */
  tolerancePx?: number;
  acceptedDeviations?: readonly AcceptedDeviation[];
}

export interface ParityCheckResult {
  pass: boolean;
  /** Unaccepted differences: these fail the check. */
  findings: ParityFinding[];
  /** Differences covered by an accepted deviation (reported, never hidden). */
  accepted: Array<ParityFinding & { reason: string }>;
  /** Differences listed as `open` (undecided): reported on every run, not a failure. */
  open: Array<ParityFinding & { reason: string }>;
  /** Accepted deviations that matched no difference, or have no reason: these fail the check. */
  staleDeviations: AcceptedDeviation[];
  /** Number of values compared (a check that compared nothing proves nothing). */
  comparedCount: number;
  message: string;
}

export const DEFAULT_PARITY_TOLERANCE_PX = 1;

/**
 * Markup-independent layout: the box geometry of an anchor is always compared (position, width, height relative to the
 * root), and these add the type size that decides how much room text takes. Use this alone for a prototype that is not
 * authoritative for colour or markup (`EXPERIENCE.md` A-8 for `prototypes/registration-cta/`): its classes, padding
 * structure and colours are not the contract, only where things sit and how big they are.
 */
export const LAYOUT_PROPERTIES: readonly string[] = ['font-size', 'line-height'];

/**
 * What an SVG icon paints with: `fill` (a filled heart vs an outline heart is `currentcolor`/a colour vs `none`) and `stroke`.
 * Not in the default list because an HTML element has no use for them; an icon anchor lists them in its own `properties`.
 * A colour difference found here is a colour difference like any other (record it `open` where the prototype is not
 * authoritative for colour, `EXPERIENCE.md` A-8); `none` vs a paint is a shape difference.
 */
export const ICON_PAINT_PROPERTIES: readonly string[] = ['fill', 'stroke'];

/**
 * The properties a prototype pins down visually. Chosen to catch what a prose description loses:
 * shape (radius), depth (shadow), type (size, weight, leading), colour, spacing and layout.
 */
export const DEFAULT_PARITY_PROPERTIES: readonly string[] = [
  'display',
  'flex-direction',
  'align-items',
  'justify-content',
  'column-gap',
  'row-gap',
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
  'border-top-width',
  'border-top-color',
  'border-top-left-radius',
  'border-top-right-radius',
  'border-bottom-left-radius',
  'border-bottom-right-radius',
  'background-color',
  'color',
  'box-shadow',
  'opacity',
  'font-size',
  'font-weight',
  'line-height',
  'letter-spacing',
];

const BOX_PROPERTIES = ['box.x', 'box.y', 'box.width', 'box.height'] as const;

const PX_VALUE = /^-?\d+(\.\d+)?px$/;

/** Two computed values are equal when both are px lengths within `tolerancePx`, else when identical. */
export function valuesMatch(live: string, reference: string, tolerancePx: number): boolean {
  if (live === reference) return true;
  if (PX_VALUE.test(live) && PX_VALUE.test(reference)) {
    return Math.abs(parseFloat(live) - parseFloat(reference)) <= tolerancePx;
  }
  return false;
}

function boxValue(box: ParityBox, property: (typeof BOX_PROPERTIES)[number]): string {
  const raw = box[property.slice(4) as keyof ParityBox];
  // Round to 2 decimals so sub-pixel noise does not print as a long float.
  return `${Math.round(raw * 100) / 100}px`;
}

/** Compares one anchor on both sides. A side that is missing is one `(element)` finding. */
export function compareAnchor(
  anchor: ParityAnchorMeasure,
  properties: readonly string[],
  tolerancePx: number
): { findings: ParityFinding[]; comparedCount: number } {
  if (anchor.live === null || anchor.reference === null) {
    if (anchor.live === null && anchor.reference === null) {
      return { findings: [{ anchor: anchor.name, property: '(element)', live: 'missing', reference: 'missing' }], comparedCount: 1 };
    }
    return {
      findings: [
        {
          anchor: anchor.name,
          property: '(element)',
          live: anchor.live === null ? 'missing' : 'present',
          reference: anchor.reference === null ? 'missing' : 'present',
        },
      ],
      comparedCount: 1,
    };
  }

  const findings: ParityFinding[] = [];
  let comparedCount = 0;
  const boxProperties =
    anchor.compareBox === false
      ? []
      : Array.isArray(anchor.compareBox)
        ? BOX_PROPERTIES.filter((p) => (anchor.compareBox as ReadonlyArray<string>).includes(p.slice(4)))
        : BOX_PROPERTIES;
  for (const property of boxProperties) {
    comparedCount += 1;
    const live = boxValue(anchor.live.box, property);
    const reference = boxValue(anchor.reference.box, property);
    if (!valuesMatch(live, reference, tolerancePx)) {
      findings.push({ anchor: anchor.name, property, live, reference });
    }
  }
  for (const property of properties) {
    comparedCount += 1;
    const live = anchor.live.computed[property] ?? '';
    const reference = anchor.reference.computed[property] ?? '';
    if (!valuesMatch(live, reference, tolerancePx)) {
      findings.push({ anchor: anchor.name, property, live, reference });
    }
  }
  return { findings, comparedCount };
}

/** Runs every anchor, then splits the differences into findings and accepted deviations. */
export function checkParity(input: ParityCheckInput): ParityCheckResult {
  const tolerancePx = input.tolerancePx ?? DEFAULT_PARITY_TOLERANCE_PX;
  const deviations = input.acceptedDeviations ?? [];

  const all: ParityFinding[] = [];
  let comparedCount = 0;
  for (const anchor of input.anchors) {
    const result = compareAnchor(anchor, anchor.properties ?? input.properties, tolerancePx);
    all.push(...result.findings);
    comparedCount += result.comparedCount;
  }

  const findings: ParityFinding[] = [];
  const accepted: Array<ParityFinding & { reason: string }> = [];
  const open: Array<ParityFinding & { reason: string }> = [];
  const used = new Set<number>();
  for (const finding of all) {
    const index = deviations.findIndex(
      (d) =>
        d.anchor === finding.anchor &&
        d.property === finding.property &&
        d.reason.trim() !== '' &&
        (d.live === undefined || valuesMatch(d.live, finding.live, tolerancePx)) &&
        (d.reference === undefined || valuesMatch(d.reference, finding.reference, tolerancePx))
    );
    if (index === -1) {
      findings.push(finding);
    } else {
      used.add(index);
      (deviations[index].status === 'open' ? open : accepted).push({ ...finding, reason: deviations[index].reason });
    }
  }
  // Stale = never matched a difference, or declared without a reason. Both fail the check.
  const staleDeviations = deviations.filter((d, index) => !used.has(index) || d.reason.trim() === '');

  const pass = findings.length === 0 && staleDeviations.length === 0 && comparedCount > 0;
  const parts: string[] = [];
  if (comparedCount === 0) parts.push('compared nothing (no anchors declared)');
  if (findings.length > 0) {
    parts.push(
      `${findings.length} difference(s) from the prototype: ` +
        findings.map((f) => `${f.anchor}.${f.property} live=${f.live} prototype=${f.reference}`).join('; ')
    );
  }
  if (staleDeviations.length > 0) {
    parts.push(
      `${staleDeviations.length} stale or reason-less accepted deviation(s): ` +
        staleDeviations.map((d) => `${d.anchor}.${d.property}`).join(', ')
    );
  }
  if (pass) {
    parts.push(`matches the prototype on ${comparedCount} values (${accepted.length} accepted deviation(s), ${open.length} open)`);
  }
  return { pass, findings, accepted, open, staleDeviations, comparedCount, message: parts.join(' | ') };
}
