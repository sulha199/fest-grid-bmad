/*
 * Story 11.2 (AC 3, 4): the candidate arm and the checks both arms go through before any call (no key needed). Library code: it never
 * names the gateway client.
 */
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { renderEventCategoryGlossary } from './render-event-category-glossary.js';
import { hashPrompt } from './extraction-eval-run.js';
import { measureGeminiSchemaComplexity } from './gemini-schema-complexity.js';
import type { ExtractionPromptContext, ExtractionVariant } from '../ai-processor/extraction-variant.js';
import { checkExtractionVariant, formatExtractionVariantSizeReport, type ExtractionVariantSizeReport } from '../ai-processor/extraction-variant-checks.js';
import type { BaselineVariant } from './gate-baseline-variant.js';

/** The context both arms are rendered with for the pre-flight (the date the ratchet uses, the live cap, the working-tree glossary). */
export function preflightContext(maxEvents: number): ExtractionPromptContext {
  return { publishDate: '2026-12-10', maxEvents, categoryGlossary: renderEventCategoryGlossary() };
}

const isVariant = (value: unknown): value is ExtractionVariant => {
  const v = value as Partial<ExtractionVariant> | null;
  return typeof v === 'object' && v !== null && typeof v.id === 'string' && typeof v.buildSystemInstruction === 'function' && typeof v.buildResponseSchema === 'function' && v.validationSchema !== undefined;
};

/** `--candidate-module <file>`: the file exports `variant: ExtractionVariant` (a story that builds a candidate beside the production file, Story 11.1 D1). */
export async function loadCandidateVariant(file: string): Promise<ExtractionVariant> {
  const loaded = (await import(pathToFileURL(resolve(file)).href)) as { variant?: unknown };
  if (!isVariant(loaded.variant)) throw new Error(`${file}: the module must export "variant", an ExtractionVariant (id, buildSystemInstruction, buildResponseSchema, validationSchema)`);
  return loaded.variant;
}

export interface ArmsPreflight {
  /** Anything in it refuses the run before any call. */
  problems: string[];
  hashA: string;
  hashB: string;
  identical: boolean;
  /** The Story 11.1 size line of arm B against arm A. */
  sizeLine: string;
  /** True when arm B's schema is larger than arm A's (flagged, never refused). */
  larger: boolean;
}

export function preflightArms(armA: BaselineVariant, armB: ExtractionVariant, env: { maxExtractedEventsPerPost: number }, allowIdenticalArms: boolean): ArmsPreflight {
  const context = preflightContext(env.maxExtractedEventsPerPost);
  const hashA = hashPrompt(armA.variant.buildSystemInstruction(context), armA.variant.buildResponseSchema());
  const hashB = hashPrompt(armB.buildSystemInstruction(context), armB.buildResponseSchema());
  const identical = hashA === hashB;
  const problems = [...checkExtractionVariant(armA.checkView, env), ...checkExtractionVariant(armB, env)];
  if (identical && !allowIdenticalArms) problems.push('the two arms have the same prompt hash: nothing to compare (--allow-identical-arms runs an A/A control for noise)');
  const size = measureGeminiSchemaComplexity(armB.buildResponseSchema());
  const base = measureGeminiSchemaComplexity(armA.variant.buildResponseSchema());
  const delta = { enumValues: size.enumValues - base.enumValues, nodes: size.nodes - base.nodes, serializedChars: size.serializedChars - base.serializedChars };
  const report: ExtractionVariantSizeReport = {
    variantId: armB.id,
    size,
    production: base,
    delta,
    largerThanProduction: delta.enumValues > 0 || delta.nodes > 0 || delta.serializedChars > 0,
  };
  return { problems, hashA, hashB, identical, sizeLine: formatExtractionVariantSizeReport(report).replace('vs production', 'vs arm A'), larger: report.largerThanProduction };
}
