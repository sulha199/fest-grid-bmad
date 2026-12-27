/*
 * Story 11.39a: shared fictional "ref" and stub for the offline tests of a declared second-call candidate. No gateway client, no network:
 * the ref is the working tree's `post-extraction-prompts.ts` with one sentence of arm S and of arm X changed (fictional wording), and the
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

const S_SENTENCE = 'You read ONE social media post that announces ONE event, and return ONE JSON object with five independent parts.';
const X_SENTENCE = 'You read ONE social media post that announces several events, and return ONE JSON object with two independent parts.';

export interface FictionalRef {
  readAtRef: ReadAtRef;
  /** The ref's `extraction-fingerprints.ts`, recording the changed arm S and arm X. */
  fingerprints: string;
  baseline: SecondCallPrompts;
  record: SecondCallCandidateRecord;
}

/** Arm S and arm X as "released" (one sentence each differs from the working tree); the main and tier calls are the working tree's. */
export function fictionalRef(): FictionalRef {
  const prompts = readWorkingTree(POST_EXTRACTION_PROMPTS_FILE);
  if (!prompts.includes(S_SENTENCE) || !prompts.includes(X_SENTENCE)) throw new Error('the frozen sentences of the second call moved: update the fictional ref');
  const changed = prompts.replace(S_SENTENCE, S_SENTENCE.replace('ONE event', 'exactly ONE event')).replace(X_SENTENCE, X_SENTENCE.replace('return ONE', 'return exactly ONE'));
  const readAtRef: ReadAtRef = (ref, repoPath) => (repoPath === POST_EXTRACTION_PROMPTS_FILE ? changed : fromWorkingTree(ref, repoPath));
  const baseline = loadBaselineSecondCall(readAtRef, 'ref');
  const prints = secondCallPrintsOf(baseline);
  const pair = (print: string): string => {
    const [system, schema] = print.split('+') as [string, string];
    return `{ system: '${system}', schema: '${schema}' }`;
  };
  const fingerprints = readWorkingTree(FINGERPRINTS_FILE).replace(/secondS:\s*\{[^}]*\}/, `secondS: ${pair(prints.secondS)}`).replace(/secondX:\s*\{[^}]*\}/, `secondX: ${pair(prints.secondX)}`);
  const own = secondCallPrintsOf(workingTreeSecondCall());
  return {
    readAtRef: (ref, repoPath) => (repoPath === FINGERPRINTS_FILE ? fingerprints : readAtRef(ref, repoPath)),
    fingerprints,
    baseline,
    record: { sharedMain: true, A: { secondS: prints.secondS, secondX: prints.secondX }, B: { secondS: own.secondS, secondX: own.secondX } },
  };
}
