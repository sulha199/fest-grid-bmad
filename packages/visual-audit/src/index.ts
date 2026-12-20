/**
 * @festgrid/visual-audit -- AD-26 visual-fidelity audit engine public API.
 *
 * Usable from a `vitest`/`tsx --test`/`@playwright/test` file in another package the same way
 * `@festgrid/graphql-select`'s utilities are imported today (AC12) -- import what you need
 * directly from `@festgrid/visual-audit`.
 */

export type {
  ManifestEntry,
  Viewport,
  RenderSpec,
  IsolatedRender,
  ClientBundleRender,
  LiveRouteRender,
  Rule,
  SiblingDimensionRule,
  SiblingGapRule,
  IntraBoxRatioRule,
  OverflowRule,
  ColorRule,
  PlacementOrderRule,
  PrototypeParityRule,
  ParityAnchorSpec,
  ReferenceSource,
} from './manifest.js';

export { ManifestRegistry, defaultRegistry, registerManifestEntry, DuplicateManifestEntryError, ManifestEntryNotFoundError } from './manifest.js';

export { runManifestEntry, mountReferenceFor, type ManifestRunResult, type RuleRunResult, type RunManifestEntryOptions } from './engine.js';

export { mountManifestEntry, mountPrototypeFile, type MountedRender } from './render.js';

export { getElementSnapshot, getElementSnapshots, checkOverflow, type ElementSnapshot, type OverflowCheckResult } from './compare/computed-style.js';

export { DEFAULT_PIXEL_DIFF_OPTIONS, type PixelDiffOptions } from './compare/pixel-diff.js';

export {
  clusterByRowOverlap,
  clusterByColumnOverlap,
  checkSiblingDimension,
  DEFAULT_SIBLING_TOLERANCE_PX,
  type BoundingBox,
  type SiblingDimensionCheckResult,
} from './rules/sibling-dimension.js';

export { checkSiblingGap, type SiblingGapCheckResult } from './rules/sibling-gap.js';

export { checkIntraBoxRatio, deriveRatioFromReference, DEFAULT_RATIO_TOLERANCE_RELATIVE, type IntraBoxRatioCheckResult } from './rules/intra-box-ratio.js';

export { checkColorToken, type ColorCheckResult } from './rules/color.js';

export { runOverflowRule, type OverflowRuleResult, type OverflowVariantResult } from './rules/overflow.js';

export { checkPlacementOrder, type PlacementOrderCheckResult } from './rules/placement-order.js';

export { enumerateContentVariants, type ContentVariant } from './content-variants.js';

export { detectPageOverflow, installEvaluateHelpers, settleLayout } from './compare/page-overflow.js';

export {
  formatSelectorPath,
  rankOffenders,
  buildPageOverflowResult,
  isOverflowing,
  classifyPageHealth,
  describeOverflow,
  shortenPath,
  culpritKey,
  OVERFLOW_EPSILON_PX,
  type PageOverflowOffender,
  type PageOverflowResult,
  type RawOverflowCandidate,
  type SelectorSegment,
} from './rules/page-overflow.js';

export { renderAuditReport, classifyResult, type AuditRow, type AuditRowStatus, type AuditReportMeta } from './rules/page-overflow-report.js';

export { measurePopup } from './compare/popup-containment.js';
export { checkPopupContainment, POPUP_TOLERANCE_PX, type PopupMeasurement, type Box as PopupBox } from './rules/popup-containment.js';

export {
  checkParity,
  compareAnchor,
  valuesMatch,
  DEFAULT_PARITY_PROPERTIES,
  LAYOUT_PROPERTIES,
  ICON_PAINT_PROPERTIES,
  DEFAULT_PARITY_TOLERANCE_PX,
  type AcceptedDeviation,
  type ParityAnchorMeasure,
  type ParityCheckResult,
  type ParityFinding,
  type ParityMeasure,
} from './rules/prototype-parity.js';

export { measureAnchors } from './compare/prototype-parity-measure.js';
export { getParityCss } from './render.js';

export { composeParityImages, type ParityImages } from './compare/parity-images.js';
export {
  assessStaleness,
  hintRoots,
  groupByAnchor,
  renderFindingsMarkdown,
  STALE_FINDINGS_THRESHOLD,
  STALE_RATIO_THRESHOLD,
  type StalenessVerdict,
  type FindingHints,
} from './rules/parity-triage.js';
