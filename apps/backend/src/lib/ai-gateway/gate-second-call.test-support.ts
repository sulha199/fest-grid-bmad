/*
 * Story 11.39a: shared fictional "ref" and stub for the offline tests of a declared second-call candidate. No gateway client, no network:
 * the ref is the working tree's `post-extraction-prompts.ts` with one fictional line appended to arm S and to arm X, and the
 * ref's `extraction-fingerprints.ts` records that change, so the "last gate" proof of arm A passes.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { SecondCallCandidateRecord } from '@festgrid/domain/extraction-eval';
import { FINGERPRINTS_FILE, REPO_ROOT, type ReadAtRef } from './gate-baseline-variant.js';
import {
  POST_EXTRACTION_PROMPTS_FILE,
  loadBaselineSecondCall,
  secondCallPrintsOf,
  workingTreeSecondCall,
  type SecondCallPrompts,
} from './gate-second-call-baseline.js';

export const readWorkingTree = (repoPath: string): string => readFileSync(resolve(REPO_ROOT, repoPath), 'utf8').replaceAll('\r\n', '\n');
export const fromWorkingTree: ReadAtRef = (_ref, repoPath) => readWorkingTree(repoPath);

/**
 * Fictional edits of a ref's `post-extraction-prompts.ts`, written as code appended to the file: they assign to `exports` after the
 * transpiled module has run, so they do not depend on any sentence, number or layout of the live prompts (a next prompt or cap edit
 * cannot break a test that only needs "the ref differs from the working tree in one place").
 */
export const REF_EDITS = {
  systemS: "exports.POST_CALL_S_SYSTEM = exports.POST_CALL_S_SYSTEM + ' (fictional ref line, arm S)';",
  systemX: "exports.POST_CALL_X_SYSTEM = exports.POST_CALL_X_SYSTEM + ' (fictional ref line, arm X)';",
  systemTier: "exports.POST_CALL_TIER_SYSTEM = exports.POST_CALL_TIER_SYSTEM + ' (fictional ref line, tier)';",
  schemaS: 'exports.buildPostCallSchemaS = ((original) => () => ({ ...original(), fictionalRefKey: true }))(exports.buildPostCallSchemaS);',
  // Every cap +1, whatever the keys are called (a renamed key cannot break this edit).
  outputCap: 'exports.POST_CALL_OUTPUT_CAP = Object.fromEntries(Object.entries(exports.POST_CALL_OUTPUT_CAP).map(([name, value]) => [name, value + 1]));',
} as const;

/** The source with the edits appended (each on its own line). */
export const withRefEdits = (source: string, ...edits: string[]): string => [source, ...edits].join('\n');

export interface FictionalRef {
  readAtRef: ReadAtRef;
  /** The ref's `extraction-fingerprints.ts`, recording the changed arm S and arm X. */
  fingerprints: string;
  baseline: SecondCallPrompts;
  record: SecondCallCandidateRecord;
}

/**
 * Rewrites one `name: { system: '..', schema: '..' }` entry of an `extraction-fingerprints.ts` text. Anchored at the line start and on the exact
 * shape the production reader accepts (`readRecordedSecondCallFingerprints`), so a test can never pass against a shape the tool rejects.
 */
export function rewriteFingerprintEntry(source: string, name: string, print: string): string {
  const [system, schema] = print.split('+') as [string, string];
  const anchored = new RegExp(String.raw`^([ \t]*)${name}:\s*\{\s*system:\s*'[0-9a-f]+',\s*schema:\s*'[0-9a-f]+'\s*\}`, 'm');
  if (!anchored.test(source)) throw new Error(`test support: no anchored ${name} entry in the fingerprints file`);
  return source.replace(anchored, (_whole, indent: string) => `${indent}${name}: { system: '${system}', schema: '${schema}' }`);
}

/** Arm S and arm X as "released" (one fictional line each differs from the working tree); the main and tier calls are the working tree's. */
export function fictionalRef(): FictionalRef {
  const changed = withRefEdits(readWorkingTree(POST_EXTRACTION_PROMPTS_FILE), REF_EDITS.systemS, REF_EDITS.systemX);
  const readAtRef: ReadAtRef = (ref, repoPath) => (repoPath === POST_EXTRACTION_PROMPTS_FILE ? changed : fromWorkingTree(ref, repoPath));
  const baseline = loadBaselineSecondCall(readAtRef, 'ref');
  const prints = secondCallPrintsOf(baseline);
  const fingerprints = rewriteFingerprintEntry(rewriteFingerprintEntry(readWorkingTree(FINGERPRINTS_FILE), 'secondS', prints.secondS), 'secondX', prints.secondX);
  const own = secondCallPrintsOf(workingTreeSecondCall());
  return {
    readAtRef: (ref, repoPath) => (repoPath === FINGERPRINTS_FILE ? fingerprints : readAtRef(ref, repoPath)),
    fingerprints,
    baseline,
    record: { sharedMain: true, A: { secondS: prints.secondS, secondX: prints.secondX }, B: { secondS: own.secondS, secondX: own.secondX } },
  };
}
