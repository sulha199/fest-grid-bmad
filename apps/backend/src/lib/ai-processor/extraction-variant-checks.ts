/*
 * Story 11.1 (AD-61) -- the checks every extraction variant goes through before a paid call (the eval harness runs them, D4):
 * a structure check (the validator declares what the model-facing schema declares; the glossary precedes the publish date) and
 * a size report. The size report measures and reports; it never fails: nothing offline can ask Gemini what it accepts, so no
 * ceiling is invented here (project-context 2026-10-30). Whether a larger schema may ship is the replay gate's decision (Story
 * 11.2), proved by a live A/B run where a Gemini 400 INVALID_ARGUMENT counts as a failure.
 */
import { measureGeminiSchemaComplexity, type GeminiSchemaComplexity } from '../ai-gateway/gemini-schema-complexity.js';
import type { ExtractionVariant } from './extraction-variant.js';
import { PRODUCTION_EXTRACTION_VARIANT } from './production-extraction-variant.js';

type Node = Record<string, unknown> | undefined;

const isRecord = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value);

/** The model-facing type names (Gemini writes them upper-case) against the validator's JSON Schema names. INTEGER fits a validator's number. */
const GEMINI_TYPE_TO_JSON: Record<string, readonly string[]> = {
  STRING: ['string'],
  NUMBER: ['number'],
  INTEGER: ['integer', 'number'],
  BOOLEAN: ['boolean'],
  OBJECT: ['object'],
  ARRAY: ['array'],
};

/**
 * Story 11.2 (AC 4, the deferred half of FIND-261130-24y): an `enum` value or a `type` the model-facing schema declares at a path must be
 * allowed at the same path of the validation schema. One direction, like the name parity: a validator that declares no enum or no type
 * there allows anything, so only a declared enum that lacks a value, or a declared type that excludes the model's, is a problem.
 */
function valueParityProblems(variantId: string, gemini: Record<string, unknown>, validator: Node, path: string, out: string[]): void {
  if (validator === undefined) return;
  const where = path === '' ? 'the root' : path;
  if (Array.isArray(gemini.enum) && Array.isArray(validator.enum)) {
    const allowed = validator.enum as unknown[];
    const missing = (gemini.enum as unknown[]).filter((value) => !allowed.includes(value));
    if (missing.length > 0) {
      out.push(`variant ${variantId}: ${missing.length} enum value(s) at ${where} are in the model-facing schema but not in validationSchema (the validator would reject the answer): ${missing.map(String).join(', ')}`);
    }
  }
  if (typeof gemini.type === 'string' && validator.type !== undefined) {
    const declared = Array.isArray(validator.type) ? (validator.type as unknown[]) : [validator.type];
    const accepted = GEMINI_TYPE_TO_JSON[gemini.type.toUpperCase()] ?? [gemini.type.toLowerCase()];
    if (!declared.some((type) => accepted.includes(String(type)))) {
      out.push(`variant ${variantId}: type ${gemini.type} at ${where} is in the model-facing schema but validationSchema declares ${declared.map(String).join(' or ')}`);
    }
  }
}

/**
 * Every property the model-facing schema declares (walking `properties` and `items`) must also be declared by the validator at
 * the same path. One direction only: the production AJV schema declares more than the model-facing one (locationKeywords,
 * locationCountryCode), which is correct. This catches a field added on the Gemini side only: `additionalProperties: false`
 * would reject the whole answer, silently.
 */
function parityProblems(variantId: string, gemini: unknown, validator: unknown, path: string, out: string[]): void {
  if (!isRecord(gemini)) return;
  const v: Node = isRecord(validator) ? validator : undefined;
  valueParityProblems(variantId, gemini, v, path, out);
  if (isRecord(gemini.properties)) {
    const vProps = v && isRecord(v.properties) ? v.properties : {};
    for (const [name, child] of Object.entries(gemini.properties)) {
      const childPath = path === '' ? name : `${path}.${name}`;
      if (!(name in vProps)) {
        out.push(`variant ${variantId}: property ${childPath} is in the model-facing schema but not in validationSchema (the validator would reject the answer: additionalProperties is false)`);
        continue;
      }
      parityProblems(variantId, child, vProps[name], childPath, out);
    }
  }
  if (isRecord(gemini.items)) {
    parityProblems(variantId, gemini.items, v?.items, `${path}[]`, out);
  }
}

/** Sentinels: unmistakable text in place of the real glossary and date, so the order in the RENDERED instruction can be read. */
const GLOSSARY_SENTINEL = '<<GLOSSARY-SENTINEL-TEXT>>';
const SENTINEL_DATE = '2099-12-31';

/**
 * Problems of a variant, empty when fine. `env` supplies the roundup cap the prompt interpolates.
 * AD-44 Rule 4: the glossary precedes the publish date in the instruction as rendered (prefix caching reads the text order,
 * not the order of calls).
 */
export function checkExtractionVariant(variant: ExtractionVariant, env: { maxExtractedEventsPerPost: number }): string[] {
  const problems: string[] = [];
  parityProblems(variant.id, variant.buildResponseSchema(), variant.validationSchema, '', problems);

  const instruction = variant.buildSystemInstruction({
    publishDate: SENTINEL_DATE,
    maxEvents: env.maxExtractedEventsPerPost,
    categoryGlossary: GLOSSARY_SENTINEL
  });
  const glossaryAt = instruction.indexOf(GLOSSARY_SENTINEL);
  const dateAt = instruction.indexOf(`published on ${SENTINEL_DATE}`);
  if (glossaryAt === -1) {
    problems.push(`variant ${variant.id}: the category glossary does not occur in the system instruction`);
  } else if (dateAt === -1) {
    problems.push(`variant ${variant.id}: the publish-date line ("published on <date>") does not occur in the system instruction`);
  } else if (glossaryAt + GLOSSARY_SENTINEL.length > dateAt) {
    problems.push(`variant ${variant.id}: the category glossary must end before the publish-date line (AD-44 Rule 4, prefix caching)`);
  }
  return problems;
}

export interface ExtractionVariantSizeReport {
  variantId: string;
  size: GeminiSchemaComplexity;
  production: GeminiSchemaComplexity;
  /** Per field: the variant's size minus production's. */
  delta: GeminiSchemaComplexity;
  /** True when any of the three fields is larger than production's. */
  largerThanProduction: boolean;
}

/** Measures the variant's model-facing schema against production's. Never throws on size, never refuses. */
export function measureExtractionVariantSize(variant: ExtractionVariant): ExtractionVariantSizeReport {
  const size = measureGeminiSchemaComplexity(variant.buildResponseSchema());
  const production = measureGeminiSchemaComplexity(PRODUCTION_EXTRACTION_VARIANT.buildResponseSchema());
  const delta: GeminiSchemaComplexity = {
    enumValues: size.enumValues - production.enumValues,
    nodes: size.nodes - production.nodes,
    serializedChars: size.serializedChars - production.serializedChars
  };
  return {
    variantId: variant.id,
    size,
    production,
    delta,
    largerThanProduction: delta.enumValues > 0 || delta.nodes > 0 || delta.serializedChars > 0
  };
}

const signed = (n: number): string => (n >= 0 ? `+${n}` : `${n}`);

/** The report line the gate quotes for every candidate. */
export function formatExtractionVariantSizeReport(report: ExtractionVariantSizeReport): string {
  const { size, delta } = report;
  return (
    `variant ${report.variantId}: schema ${size.enumValues} enum values, ${size.nodes} nodes, ${size.serializedChars} chars ` +
    `(${signed(delta.serializedChars)} vs production); size not proven by a live call`
  );
}
