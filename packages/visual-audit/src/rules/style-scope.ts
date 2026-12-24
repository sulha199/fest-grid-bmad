/**
 * Style scope: how far a style change reaches, decided from WHERE the changed file lives and WHO consumes it, never from the
 * prototype (a prototype is one HTML frame and knows nothing about the other consumers of the thing it draws).
 *
 * Used by the prototype fast path (`.claude/skills/prototype-parity/references/protocol.md`): it may edit tier 1 and 2 files by itself, and must
 * stop and ask the owner for tier 3 and 4. Pure logic, no file system: the CLI (`src/cli/classify-style-scope.ts`) counts the
 * consumers and passes them in, so every rule here is unit-testable.
 *
 *   tier 1  element-local   a class literal in a file that one consumer uses, or a test
 *   tier 2  component-wide  a component several callers or variants share: change it behind a variant/prop, re-run every manifest that mounts it
 *   tier 3  shared primitive `packages/ui/src/core/**`, or a feature component many files import: every consumer changes (not fast path)
 *   tier 4  token / global  CSS variables, the Tailwind theme, DESIGN.md tokens, z-index tiers: the whole app changes (owner decision)
 *
 * The tier is the MAXIMUM reach of the file. An edit can be narrowed by guarding it (`variant === 'bar' && ...`): the verdict then
 * stays "tier 2" for the file, and the gate (every manifest that mounts the component stays green) is what proves the narrowing.
 */

export type ScopeTier = 1 | 2 | 3 | 4;

export const TIER_LABELS: Record<ScopeTier, string> = {
  1: 'element-local',
  2: 'component-wide',
  3: 'shared primitive',
  4: 'token or global',
};

/** A feature component imported by this many files or more is shared in practice (tier 3), whatever folder it sits in. */
export const SHARED_CONSUMER_THRESHOLD = 6;
/** A `core/` file imported by this many files or more is a shared primitive (tier 3); fewer is still component-wide (tier 2). */
export const CORE_SHARED_CONSUMER_THRESHOLD = 3;
/** The fast path may change tiers up to this one by itself. */
export const FAST_PATH_MAX_TIER: ScopeTier = 2;

const TOKEN_PATTERNS: readonly RegExp[] = [
  /(^|\/)globals\.css$/,
  /(^|\/)tailwind\.config\.[cm]?[jt]s$/,
  /(^|\/)postcss\.config\.[cm]?[jt]s$/,
  /(^|\/)DESIGN\.md$/,
  /-tokens\.ts$/,
  /(^|\/)overlay-z\.ts$/,
];

const TEST_PATTERNS: readonly RegExp[] = [/\.(test|spec)\.[cm]?[jt]sx?$/, /(^|\/)__tests__\//, /\.stories\.[cm]?[jt]sx?$/];

/** Only these trees ship UI. Tooling, backend, domain, scripts and docs carry no style of their own (design token files above are the exception). */
const UI_SOURCE = /^(apps\/web|packages\/ui)\//;

const PRIMITIVE_DIR = /^packages\/ui\/src\/core\/ui\//;
const CORE_DIR = /^packages\/ui\/src\/core\//;

export interface ScopeVerdict {
  path: string;
  tier: ScopeTier;
  label: string;
  reason: string;
  /** True when the fast path may edit this file without asking the owner. */
  fastPathAllowed: boolean;
}

function verdict(path: string, tier: ScopeTier, reason: string): ScopeVerdict {
  return { path, tier, label: TIER_LABELS[tier], reason, fastPathAllowed: tier <= FAST_PATH_MAX_TIER };
}

/** Classifies one repo-relative path given how many non-test source files import something it exports. */
export function classifyScope(path: string, consumerCount: number): ScopeVerdict {
  if (TOKEN_PATTERNS.some((p) => p.test(path))) {
    return verdict(path, 4, 'a design token or global style source: every page that uses the token changes');
  }
  if (TEST_PATTERNS.some((p) => p.test(path))) {
    return verdict(path, 1, 'a test or story: ships no style');
  }
  if (!UI_SOURCE.test(path)) {
    return verdict(path, 1, 'not UI source (tooling, backend, domain or docs): carries no style of its own');
  }
  if (PRIMITIVE_DIR.test(path)) {
    return verdict(path, 3, 'a shared UI primitive (packages/ui/src/core/ui): its look is the default of every consumer');
  }
  if (CORE_DIR.test(path)) {
    return consumerCount >= CORE_SHARED_CONSUMER_THRESHOLD
      ? verdict(path, 3, `a shared core component with ${consumerCount} consumers`)
      : verdict(path, 2, `a core component with ${consumerCount} consumer(s): component-wide, but few callers`);
  }
  if (consumerCount >= SHARED_CONSUMER_THRESHOLD) {
    return verdict(path, 3, `imported by ${consumerCount} files (threshold ${SHARED_CONSUMER_THRESHOLD}): shared in practice`);
  }
  if (consumerCount >= 2) {
    return verdict(path, 2, `imported by ${consumerCount} files: component-wide`);
  }
  return verdict(path, 1, consumerCount === 1 ? 'imported by one file: local to its caller' : 'imported by no other file: local');
}

export interface ScopeSummary {
  tier: ScopeTier;
  label: string;
  fastPathAllowed: boolean;
  /** The files that decide the tier (the ones at the maximum). Empty for an empty input. */
  decidedBy: string[];
}

/** The overall verdict of a change: its widest file decides. An empty change is tier 1 and decided by nothing. */
export function summarizeScope(verdicts: readonly ScopeVerdict[]): ScopeSummary {
  const tier = verdicts.reduce<ScopeTier>((max, v) => (v.tier > max ? v.tier : max), 1);
  return {
    tier,
    label: TIER_LABELS[tier],
    fastPathAllowed: tier <= FAST_PATH_MAX_TIER,
    decidedBy: verdicts.length === 0 ? [] : verdicts.filter((v) => v.tier === tier).map((v) => v.path),
  };
}
