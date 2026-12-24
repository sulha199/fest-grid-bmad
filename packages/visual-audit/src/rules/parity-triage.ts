/**
 * Triage helpers for a `prototype-parity` run: is the prototype stale, which differences are likely roots and which
 * likely follow from them, and a findings table a person (or the fast path) can read. Pure logic, no browser.
 *
 * What this does NOT decide: who wins. That needs a citable basis (a rule, a dated owner decision, a token, a test) and
 * is the "Who wins" table in `.claude/skills/prototype-parity/references/protocol.md`. The hints here only order the work.
 */

import type { ParityCheckResult, ParityFinding } from './prototype-parity.js';

/** More unrecorded differences than this on the first run means the prototype is probably stale: stop and ask. */
export const STALE_FINDINGS_THRESHOLD = 10;
/** ... or a larger share of the compared values than this. */
export const STALE_RATIO_THRESHOLD = 0.1;

export interface StalenessVerdict {
  stale: boolean;
  findings: number;
  compared: number;
  ratio: number;
  reason: string;
}

/** Judge a FIRST run (no ledger yet): `result.findings` are the unrecorded differences. */
export function assessStaleness(result: Pick<ParityCheckResult, 'findings' | 'comparedCount'>): StalenessVerdict {
  const findings = result.findings.length;
  const compared = result.comparedCount;
  const ratio = compared === 0 ? 0 : findings / compared;
  const stale = findings > STALE_FINDINGS_THRESHOLD || ratio > STALE_RATIO_THRESHOLD;
  const pct = `${(ratio * 100).toFixed(1)} %`;
  return {
    stale,
    findings,
    compared,
    ratio,
    reason: stale
      ? `${findings} differences in ${compared} compared values (${pct}); limit is ${STALE_FINDINGS_THRESHOLD} or ${STALE_RATIO_THRESHOLD * 100} %. The prototype is probably stale: sort them with the Who-wins table, do not mass-edit the component.`
      : `${findings} differences in ${compared} compared values (${pct}), within the limit.`,
  };
}

const BOX_POSITION = /^box\.(x|y)$/;

export interface FindingHints {
  /** Differences worth looking at first: styles, sizes, a missing element. */
  roots: ParityFinding[];
  /** `box.x` / `box.y` differences that come after a root difference in anchor order: probably moved by it. A hint, not a verdict. */
  likelyDerived: ParityFinding[];
}

/**
 * Splits findings into likely roots and likely consequences. Anchors are in the order the manifest lists them, which is
 * document order for a well-formed manifest, so a position difference after an earlier size or style difference is most
 * often that difference pushing things along. It is only a hint: widths and heights can be derived too, and a position can
 * be a root (a changed gap).
 */
export function hintRoots(findings: readonly ParityFinding[]): FindingHints {
  const roots: ParityFinding[] = [];
  const likelyDerived: ParityFinding[] = [];
  let seenRoot = false;
  for (const finding of findings) {
    if (BOX_POSITION.test(finding.property)) {
      (seenRoot ? likelyDerived : roots).push(finding);
    } else {
      roots.push(finding);
      seenRoot = true;
    }
  }
  return { roots, likelyDerived };
}

export function groupByAnchor(findings: readonly ParityFinding[]): Array<{ anchor: string; findings: ParityFinding[] }> {
  const groups = new Map<string, ParityFinding[]>();
  for (const f of findings) groups.set(f.anchor, [...(groups.get(f.anchor) ?? []), f]);
  return [...groups.entries()].map(([anchor, list]) => ({ anchor, findings: list }));
}

const cell = (value: string): string => value.replace(/\|/g, '\\|').replace(/\n/g, ' ');

/** The findings as a markdown table, grouped in anchor order, with the root/derived hint in the last column. */
export function renderFindingsMarkdown(result: ParityCheckResult, staleness: StalenessVerdict): string {
  const hints = hintRoots(result.findings);
  const derived = new Set(hints.likelyDerived);
  const lines: string[] = [];
  lines.push(`**${staleness.reason}**`, '');
  if (result.findings.length === 0) {
    lines.push('No unrecorded difference.');
  } else {
    lines.push('| anchor | property | live | prototype | hint |', '|---|---|---|---|---|');
    for (const f of result.findings) {
      lines.push(`| ${cell(f.anchor)} | ${cell(f.property)} | ${cell(f.live)} | ${cell(f.reference)} | ${derived.has(f) ? 'likely derived' : 'check first'} |`);
    }
  }
  if (result.accepted.length + result.open.length > 0) {
    lines.push('', `Recorded: ${result.accepted.length} accepted, ${result.open.length} open.`);
  }
  if (result.staleDeviations.length > 0) {
    lines.push('', `Stale ledger entries: ${result.staleDeviations.map((d) => `${d.anchor}.${d.property}`).join(', ')}`);
  }
  return lines.join('\n') + '\n';
}
