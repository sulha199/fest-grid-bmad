/*
 * Story 11.39a (AD-61, AD-60): arm A of the SECOND call for a declared `--second-call-candidate` gate run. The second call has no request-lock
 * fixtures (those hold the main call only), so "the second call as it stands on `origin/master`" is the frozen source file itself,
 * `post-extraction-prompts.ts`, read at the git ref. It has no imports, so it is transpiled and evaluated as a module with no `require`.
 *
 * Only the system texts and the response schemas come from the ref. The code of `runPostExtractionCall` (request contents, how an answer is
 * read and applied) is the working tree's for both arms: the tool cannot check out another tree (documented in extraction-accuracy-eval.md).
 *
 * Library code: never names the gateway client (AD-32); `git show` is the injected `ReadAtRef`.
 *
 * TRUSTED REF ONLY: `node:vm` is NOT a security sandbox. The file read at `--baseline-ref` runs with the permissions of this process, and
 * code in it can reach the host (`process`, and with it the Gemini key in the environment) through the usual `vm` escapes. `--baseline-ref`
 * must therefore name a ref the owner trusts (the default `origin/master`); never a ref of an unreviewed branch or fork.
 */
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { fingerprintOf } from '../ai-processor/extraction-fingerprint-check.js';
import {
  POST_CALL_OUTPUT_CAP,
  POST_CALL_S_SYSTEM,
  POST_CALL_TIER_SYSTEM,
  POST_CALL_X_SYSTEM,
  buildPostCallSchemaS,
  buildPostCallSchemaTier,
  buildPostCallSchemaX,
} from '../ai-processor/post-extraction-prompts.js';
import { PLACEHOLDER_EVENT_NAMES } from '../ai-processor/extraction-fingerprints.js';
import type { ReadAtRef } from './gate-baseline-variant.js';

export const POST_EXTRACTION_PROMPTS_FILE = 'apps/backend/src/lib/ai-processor/post-extraction-prompts.ts';

/** The prompts of the second and tier calls: what a ref's file exports, or what the working tree exports. */
export interface SecondCallPrompts {
  systemS: string;
  systemX: string;
  systemTier: string;
  buildSchemaS: () => unknown;
  buildSchemaX: (eventNames: readonly string[]) => unknown;
  buildSchemaTier: (eventNames: readonly string[]) => unknown;
  outputCaps: Record<string, number>;
}

/** The working tree's own prompts (arm B). */
export const workingTreeSecondCall = (): SecondCallPrompts => ({
  systemS: POST_CALL_S_SYSTEM,
  systemX: POST_CALL_X_SYSTEM,
  systemTier: POST_CALL_TIER_SYSTEM,
  buildSchemaS: buildPostCallSchemaS,
  buildSchemaX: buildPostCallSchemaX,
  buildSchemaTier: buildPostCallSchemaTier,
  outputCaps: { ...POST_CALL_OUTPUT_CAP },
});

/** A compile or evaluation problem with the ref's file: a named refusal, never a silent partial arm. */
export class SecondCallBaselineError extends Error {}

/**
 * The ref's `post-extraction-prompts.ts`, transpiled (CommonJS) and evaluated in a fresh context that has an `exports` object and nothing
 * else (no `require`: a future import of the file makes the load throw). Each export is checked for presence and type.
 * The context is for isolation of names, not for security: `ref` must be a trusted ref (see the note at the top of this file).
 */
export function loadBaselineSecondCall(readAtRef: ReadAtRef, ref: string): SecondCallPrompts {
  const source = readAtRef(ref, POST_EXTRACTION_PROMPTS_FILE);
  const transpiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }, reportDiagnostics: true });
  if ((transpiled.diagnostics ?? []).length > 0) throw new SecondCallBaselineError(`${POST_EXTRACTION_PROMPTS_FILE} at ${ref} does not compile (${transpiled.diagnostics!.length} syntax problem(s))`);
  const exported: Record<string, unknown> = {};
  try {
    runInNewContext(transpiled.outputText, { exports: exported }, { timeout: 5000, filename: 'post-extraction-prompts@ref.js' });
  } catch (error) {
    // The message of a thrown error names a missing `require` or a syntax problem, never a caption: it is safe to show.
    throw new SecondCallBaselineError(`${POST_EXTRACTION_PROMPTS_FILE} at ${ref} could not be evaluated on its own (it must have no imports): ${error instanceof Error ? error.message : String(error)}`);
  }
  const text = (name: string): string => {
    const value = exported[name];
    if (typeof value !== 'string' || value === '') throw new SecondCallBaselineError(`${POST_EXTRACTION_PROMPTS_FILE} at ${ref}: ${name} is missing or not a text`);
    return value;
  };
  // A schema built inside the vm context has that context's Object prototype: it is copied through JSON so every caller gets a plain same-realm object.
  const builder = (name: string): ((...names: string[][]) => unknown) => {
    const value = exported[name];
    if (typeof value !== 'function') throw new SecondCallBaselineError(`${POST_EXTRACTION_PROMPTS_FILE} at ${ref}: ${name} is missing or not a function`);
    return (...args) => {
      const built = (value as (...a: string[][]) => unknown)(...args);
      if (typeof built !== 'object' || built === null) throw new SecondCallBaselineError(`${POST_EXTRACTION_PROMPTS_FILE} at ${ref}: ${name} did not return a schema object`);
      return JSON.parse(JSON.stringify(built));
    };
  };
  const caps = exported.POST_CALL_OUTPUT_CAP;
  if (typeof caps !== 'object' || caps === null || Array.isArray(caps) || Object.values(caps).some((v) => typeof v !== 'number')) {
    throw new SecondCallBaselineError(`${POST_EXTRACTION_PROMPTS_FILE} at ${ref}: POST_CALL_OUTPUT_CAP is missing or not numbers`);
  }
  return {
    systemS: text('POST_CALL_S_SYSTEM'),
    systemX: text('POST_CALL_X_SYSTEM'),
    systemTier: text('POST_CALL_TIER_SYSTEM'),
    buildSchemaS: builder('buildPostCallSchemaS') as SecondCallPrompts['buildSchemaS'],
    buildSchemaX: builder('buildPostCallSchemaX') as SecondCallPrompts['buildSchemaX'],
    buildSchemaTier: builder('buildPostCallSchemaTier') as SecondCallPrompts['buildSchemaTier'],
    outputCaps: { ...(caps as Record<string, number>) },
  };
}

export interface RecordedCallFingerprint {
  system: string;
  schema: string;
}

export interface RecordedSecondCallFingerprints {
  secondS: RecordedCallFingerprint;
  secondX: RecordedCallFingerprint;
  tier: RecordedCallFingerprint;
}

/** `secondS`, `secondX` and `tier` as written in `extraction-fingerprints.ts` (the text read at the ref, not the working tree's import). */
export function readRecordedSecondCallFingerprints(fingerprintsSource: string): RecordedSecondCallFingerprints {
  const read = (name: string): RecordedCallFingerprint => {
    // Anchored at the start of a line: `subtier: {...}` and a commented-out `// tier: {...}` are not the record.
    const match = new RegExp(`^[ \\t]*${name}:\\s*\\{\\s*system:\\s*'([0-9a-f]+)',\\s*schema:\\s*'([0-9a-f]+)'\\s*\\}`, 'm').exec(fingerprintsSource);
    if (!match) throw new Error(`extraction-fingerprints.ts: the recorded ${name} fingerprint cannot be read`);
    return { system: match[1]!, schema: match[2]! };
  };
  return { secondS: read('secondS'), secondX: read('secondX'), tier: read('tier') };
}

const asText = (fp: RecordedCallFingerprint): string => `${fp.system}+${fp.schema}`;
const schemaText = (schema: unknown): string => JSON.stringify(schema, null, 1);

/** The `system+schema` prints of the three calls of a set of prompts, with the ratchet's conventions (placeholder names, indented schema JSON). */
export function secondCallPrintsOf(prompts: SecondCallPrompts): { secondS: string; secondX: string; tier: string } {
  const names = [...PLACEHOLDER_EVENT_NAMES];
  return {
    secondS: fingerprintOf(prompts.systemS, schemaText(prompts.buildSchemaS())),
    secondX: fingerprintOf(prompts.systemX, schemaText(prompts.buildSchemaX(names))),
    tier: fingerprintOf(prompts.systemTier, schemaText(prompts.buildSchemaTier(names))),
  };
}

export interface SecondCallBaselineProof {
  ok: boolean;
  /** What the ref's text and schema hash to, and what the record at the same ref says (`<system>+<schema>`), for the message. */
  actual: { secondS: string; secondX: string; tier: string };
  recorded: { secondS: string; secondX: string; tier: string };
  /** The calls whose actual print differs from the record at the ref. */
  differs: Array<'secondS' | 'secondX' | 'tier'>;
}

/** Arm A of the second call must be the last gate's: the ref's texts and schemas hash to the fingerprints recorded at the same ref. */
export function proveSecondCallBaseline(baseline: SecondCallPrompts, fingerprintsSourceAtRef: string): SecondCallBaselineProof {
  const recordedFingerprints = readRecordedSecondCallFingerprints(fingerprintsSourceAtRef);
  const actual = secondCallPrintsOf(baseline);
  const recorded = { secondS: asText(recordedFingerprints.secondS), secondX: asText(recordedFingerprints.secondX), tier: asText(recordedFingerprints.tier) };
  const differs = (['secondS', 'secondX', 'tier'] as const).filter((name) => actual[name] !== recorded[name]);
  return { ok: differs.length === 0, actual, recorded, differs };
}

/** The request fields the substitution reads and replaces; the rest of a request is left as the working tree built it. */
interface SubstitutableRequest {
  systemInstruction?: string;
  responseSchema?: unknown;
}

const asRecord = (value: unknown): Record<string, unknown> | null => (typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null);

/** The event names of an arm X request, read from its own schema (`properties.events.items.properties.event.enum`). */
export function eventNamesOf(schema: unknown): string[] {
  const events = asRecord(asRecord(asRecord(schema)?.properties)?.events);
  const names = asRecord(asRecord(asRecord(events?.items)?.properties)?.event)?.enum;
  if (!Array.isArray(names) || names.some((n) => typeof n !== 'string')) throw new SecondCallBaselineError('an arm X request carries no readable list of event names: arm A cannot be built for it');
  return names as string[];
}

/**
 * The request arm A sends for a second-call request the working tree built. The call is recognised by the IDENTITY of its system text with
 * the working tree's constant; arm S and arm X get the ref's system text and response schema (arm X's schema over the same event names), the
 * tier call and every other field (contents, maxOutputTokens, mime type) stay as built. A text it does not recognise throws: the tool never
 * sends a call it cannot classify.
 */
export function armARequest<T extends SubstitutableRequest>(request: T, baseline: SecondCallPrompts, workingTree: SecondCallPrompts): T {
  const system = request.systemInstruction;
  if (system === workingTree.systemS) return { ...request, systemInstruction: baseline.systemS, responseSchema: structuredClone(baseline.buildSchemaS()) };
  if (system === workingTree.systemX) return { ...request, systemInstruction: baseline.systemX, responseSchema: structuredClone(baseline.buildSchemaX(eventNamesOf(request.responseSchema))) };
  if (system === workingTree.systemTier) return { ...request, responseSchema: structuredClone(request.responseSchema) };
  throw new SecondCallBaselineError('a second-call request has a system text the gate does not know (not arm S, arm X or the tier call of the working tree): nothing was sent');
}

/**
 * The names a set of prompts' arm X schema builder puts in `properties.events.items.properties.event.enum`: `armARequest` reads them back
 * from the working tree's request, so a builder that no longer has that path would kill the live run at the first arm A call, after a main
 * request was spent. `plan` and `run` check it before anything is called; a problem throws a named refusal.
 */
export function assertArmXNamesReadable(prompts: SecondCallPrompts, label: string): void {
  const probe = ['<event name 1>', '<event name 2>'];
  let read: string[];
  try {
    read = eventNamesOf(prompts.buildSchemaX(probe));
  } catch (error) {
    throw new SecondCallBaselineError(`${label}: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (JSON.stringify(read) !== JSON.stringify(probe)) throw new SecondCallBaselineError(`${label}: the arm X schema does not list the event names it was built over (properties.events.items.properties.event.enum)`);
}
