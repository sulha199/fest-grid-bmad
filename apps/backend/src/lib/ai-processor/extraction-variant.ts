/*
 * Story 11.1 (AD-61) -- the seam through which the extraction request's prompt and response schema are chosen.
 *
 * A variant is a plain object. The production variant (`PRODUCTION_EXTRACTION_VARIANT`, production-extraction-variant.ts) is the
 * default of the request builder. A candidate (Stories 11.4, 11.6, 11.8, 12.2) is built from it by the story or the replay gate
 * (Story 11.2) that needs it; it never ships until it is promoted. Types only plus one pure function here: nothing in this file
 * touches the network, the database or the environment.
 */
import type { Schema } from 'ajv';

/** The values the prompt interpolates from outside the variant. */
export interface ExtractionPromptContext {
  /** The post's publish date, `YYYY-MM-DD`. */
  publishDate: string;
  /** The live `env.maxExtractedEventsPerPost`. */
  maxEvents: number;
  /**
   * The category glossary as `renderEventCategoryGlossary()` returns it, rendered once by the builder: the one place that
   * formats it (AD-44 Rule 4). A variant places it BEFORE the publish date in its text (prefix caching).
   */
  categoryGlossary: string;
}

export interface ExtractionVariant {
  id: string;
  buildSystemInstruction(context: ExtractionPromptContext): string;
  /**
   * The Gemini-facing response schema (upper-case `OBJECT`/`ARRAY`). The top-level object is fresh per call, but the production
   * schema's per-event object (`events.items`) is one shared module-level constant: deep-copy before mutating any nested node.
   */
  buildResponseSchema(): unknown;
  /** The AJV schema this arm's answer is validated against (the gate scores each arm with its own). */
  validationSchema: Schema;
  /** Overrides `env.geminiMaxOutputTokens` for this variant. Absent: the env value applies. */
  maxOutputTokens?: number;
}

export interface ExtractionRequestParts {
  systemInstruction: string;
  responseSchema: unknown;
  maxOutputTokens: number;
}

/**
 * The three request fields a variant decides. The builder calls it, and the replay gate may call it to get another arm's parts
 * for a request whose images were already fetched and blurred once.
 */
export function buildExtractionRequestParts(
  variant: ExtractionVariant,
  context: ExtractionPromptContext,
  env: { geminiMaxOutputTokens: number }
): ExtractionRequestParts {
  return {
    systemInstruction: variant.buildSystemInstruction(context),
    responseSchema: variant.buildResponseSchema(),
    maxOutputTokens: variant.maxOutputTokens ?? env.geminiMaxOutputTokens
  };
}
