/*
 * Story 11.1 -- a made-up candidate variant shared by the tests of the variant seam, its checks and the eval harness.
 * Test support only: nothing in production imports it, and it holds no prompt text of its own.
 */
import type { ExtractionVariant } from './extraction-variant.js';
import { PRODUCTION_EXTRACTION_VARIANT } from './production-extraction-variant.js';

/** A made-up candidate: one extra optional model-facing field, a changed instruction line and its own output cap. */
export function makeCandidate(production: ExtractionVariant = PRODUCTION_EXTRACTION_VARIANT): ExtractionVariant {
  return {
    id: 'candidate-test',
    buildSystemInstruction: (context) => `${production.buildSystemInstruction(context)}\nCANDIDATE LINE`,
    buildResponseSchema: () => {
      // deep copy: the per-event object inside the production schema is a shared module-level constant
      const schema = JSON.parse(JSON.stringify(production.buildResponseSchema())) as { properties: Record<string, unknown> };
      schema.properties.candidateNote = { type: 'STRING' };
      return schema;
    },
    validationSchema: production.validationSchema,
    maxOutputTokens: 1234
  };
}
