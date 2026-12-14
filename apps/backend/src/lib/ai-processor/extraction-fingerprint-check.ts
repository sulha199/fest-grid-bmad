import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildGeminiExtractionRequest } from './build-gemini-request.js';
import {
  POST_CALL_OUTPUT_CAP,
  POST_CALL_S_SYSTEM,
  POST_CALL_TIER_SYSTEM,
  POST_CALL_X_SYSTEM,
  buildPostCallSchemaS,
  buildPostCallSchemaTier,
  buildPostCallSchemaX,
} from './post-extraction-prompts.js';
import {
  EXTRACTION_FINGERPRINTS,
  EXTRACTION_FROZEN_MODEL,
  EXTRACTION_MAIN_MAX_OUTPUT_TOKENS,
  EXTRACTION_RECORDED_OUTPUT_CAPS,
  PLACEHOLDER_EVENT_NAMES,
} from './extraction-fingerprints.js';

/**
 * Story 11.4 (AD-61): what the four frozen calls look like in production right now, and how that differs from the record. Used by
 * `extraction-fingerprint.ratchet.test.ts` (which also feeds it a one-character change to prove it fails).
 */
export interface ObservedExtractionCalls {
  mainSystem: string;
  /** The compact `JSON.stringify` of the built request's `responseSchema`. */
  mainSchema: string;
  mainMaxOutputTokens: number;
  secondSSystem: string;
  /** `JSON.stringify(schema, null, 1)`. */
  secondSSchema: string;
  secondXSystem: string;
  secondXSchema: string;
  tierSystem: string;
  tierSchema: string;
  outputCaps: Record<string, number>;
  /** The default of `GEMINI_MODEL` where `env.ts` reads it; `null` when the line is not found. */
  modelDefault: string | null;
  /** Every literal model value the repository assigns to `GEMINI_MODEL` (stack file, workflows); an empty list is the passthrough. */
  modelLiterals: string[];
}

const hash = (text: string): string => createHash('sha256').update(text).digest('hex').slice(0, 16);

/** `<system>+<schema>` as the findings print it. */
export function fingerprintOf(system: string, schema: string): string {
  return `${hash(system)}+${hash(schema)}`;
}

/** From this file (apps/backend/src/lib/ai-processor), not from the working directory, so the check runs from any cwd. */
const REPO_ROOT = resolve(__dirname, '..', '..', '..', '..', '..');

/** The two settings the built main request reads from the environment; pinned to their defaults so a local or CI value cannot move the fingerprint. */
const PINNED_ENV = { MAX_EXTRACTED_EVENTS_PER_POST: '10', GEMINI_MAX_OUTPUT_TOKENS: '8192' } as const;

export function readModelDefault(envSource: string): string | null {
  return /geminiModel:\s*process\.env\.GEMINI_MODEL\s*\|\|\s*'([^']+)'/.exec(envSource)?.[1] ?? null;
}

/** Literal values assigned to GEMINI_MODEL in a source or workflow text (`GEMINI_MODEL: 'x'`, `GEMINI_MODEL: x`, `GEMINI_MODEL=x`). The passthrough `process.env.GEMINI_MODEL` is not a literal. */
export function readModelLiterals(source: string): string[] {
  const found: string[] = [];
  for (const match of source.matchAll(/GEMINI_MODEL\s*[:=]\s*(['"]?)([^\s'",}]+)\1/g)) {
    if (!match[2].startsWith('process.env') && !match[2].startsWith('${{') && !match[2].startsWith('$')) found.push(match[2]);
  }
  return found;
}

export async function observeExtractionCalls(): Promise<ObservedExtractionCalls> {
  const message = { postId: 'fp', accountId: 'poc', content: 'x', postUrl: '', publishedAt: '2026-12-10T00:00:00Z', ownerDisplayName: 'x' } as never;
  const log = { info: console.info, warn: console.warn, error: console.error, log: console.log };
  console.info = console.warn = console.error = console.log = () => undefined;
  const savedEnv: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(PINNED_ENV)) {
    savedEnv[key] = process.env[key];
    process.env[key] = value;
  }
  let built;
  try {
    built = await buildGeminiExtractionRequest(message);
  } finally {
    Object.assign(console, log);
    for (const [key, value] of Object.entries(savedEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
  const names = [...PLACEHOLDER_EVENT_NAMES];
  const envSource = readFileSync(resolve(REPO_ROOT, 'apps/backend/src/env.ts'), 'utf8');
  const stackSource = readFileSync(resolve(REPO_ROOT, 'apps/infrastructure/lib/festgrid-backend-stack.ts'), 'utf8');
  return {
    mainSystem: String(built.request.systemInstruction),
    mainSchema: JSON.stringify(built.request.responseSchema),
    mainMaxOutputTokens: built.request.maxOutputTokens as number,
    secondSSystem: POST_CALL_S_SYSTEM,
    secondSSchema: JSON.stringify(buildPostCallSchemaS(), null, 1),
    secondXSystem: POST_CALL_X_SYSTEM,
    secondXSchema: JSON.stringify(buildPostCallSchemaX(names), null, 1),
    tierSystem: POST_CALL_TIER_SYSTEM,
    tierSchema: JSON.stringify(buildPostCallSchemaTier(names), null, 1),
    outputCaps: { ...POST_CALL_OUTPUT_CAP },
    modelDefault: readModelDefault(envSource),
    modelLiterals: readModelLiterals(stackSource),
  };
}

/** The differences between what is observed and what the gate recorded, one readable line each; an empty list is a pass. */
export function compareToRecorded(observed: ObservedExtractionCalls): string[] {
  const problems: string[] = [];
  const check = (label: string, recorded: { system: string; schema: string }, system: string, schema: string) => {
    if (hash(system) !== recorded.system) problems.push(`${label}: system text differs (${hash(system)}, recorded ${recorded.system})`);
    if (hash(schema) !== recorded.schema) problems.push(`${label}: response schema differs (${hash(schema)}, recorded ${recorded.schema})`);
  };
  check('main call', EXTRACTION_FINGERPRINTS.main, observed.mainSystem, observed.mainSchema);
  check('second call arm S', EXTRACTION_FINGERPRINTS.secondS, observed.secondSSystem, observed.secondSSchema);
  check('second call arm X', EXTRACTION_FINGERPRINTS.secondX, observed.secondXSystem, observed.secondXSchema);
  check('tier call', EXTRACTION_FINGERPRINTS.tier, observed.tierSystem, observed.tierSchema);
  if (observed.mainMaxOutputTokens !== EXTRACTION_MAIN_MAX_OUTPUT_TOKENS) {
    problems.push(`main call: maxOutputTokens ${observed.mainMaxOutputTokens}, recorded ${EXTRACTION_MAIN_MAX_OUTPUT_TOKENS}`);
  }
  for (const [name, recorded] of Object.entries(EXTRACTION_RECORDED_OUTPUT_CAPS)) {
    if (observed.outputCaps[name] !== recorded) problems.push(`post-extraction output cap "${name}": ${observed.outputCaps[name]}, recorded ${recorded}`);
  }
  if (observed.modelDefault !== EXTRACTION_FROZEN_MODEL) problems.push(`model default ${observed.modelDefault}, recorded ${EXTRACTION_FROZEN_MODEL}`);
  for (const literal of observed.modelLiterals) {
    if (literal !== EXTRACTION_FROZEN_MODEL) problems.push(`GEMINI_MODEL is set to ${literal} in the repository, recorded ${EXTRACTION_FROZEN_MODEL}`);
  }
  return problems;
}
