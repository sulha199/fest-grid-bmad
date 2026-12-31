/*
 * The extraction port: the only path by which the event-extraction pipeline gets the system prompt, response schema and output cap of a
 * model request. The user-turn text around the caption, the images, and the validation and reading of the answer stay with the callers.
 *
 * Data in, data out, and async, so another implementation can be put behind it (also one across a network) without touching the callers.
 * The in-process implementation holds no text of its own: the prompts stay in production-extraction-variant.ts and post-extraction-prompts.ts
 * (frozen, fingerprint ratchet). Offline tooling (eval, replay gate, fingerprint check) reads those files directly; see
 * ports-single-import.ratchet.test.ts for the list.
 */
import { buildExtractionRequestParts, type ExtractionPromptContext, type ExtractionRequestParts } from '../ai-processor/extraction-variant.js';
import { PRODUCTION_EXTRACTION_VARIANT } from '../ai-processor/production-extraction-variant.js';
import {
  POST_CALL_S_SYSTEM,
  POST_CALL_TIER_SYSTEM,
  POST_CALL_X_SYSTEM,
  buildPostCallSchemaS,
  buildPostCallSchemaTier,
  buildPostCallSchemaX,
  postCallMaxOutputTokens,
} from '../ai-processor/post-extraction-prompts.js';

/** The post-extraction requests: one event (S), two or more (X), and the per-event tier call. `locationItems` scales the output cap. */
export type PostCallRequestInput =
  | { call: 'S'; locationItems: number }
  | { call: 'X'; locationItems: number; eventNames: readonly string[] }
  | { call: 'tier'; eventNames: readonly string[] };

export interface ExtractionPort {
  /** The main extraction request of one post. */
  mainRequestParts(context: ExtractionPromptContext, limits: { geminiMaxOutputTokens: number }): Promise<ExtractionRequestParts>;
  /** One request of the post-extraction call. */
  postCallRequest(input: PostCallRequestInput): Promise<ExtractionRequestParts>;
}

export const extractionPort: ExtractionPort = {
  async mainRequestParts(context, limits) {
    return buildExtractionRequestParts(PRODUCTION_EXTRACTION_VARIANT, context, limits);
  },
  async postCallRequest(input) {
    switch (input.call) {
      case 'S':
        return { systemInstruction: POST_CALL_S_SYSTEM, responseSchema: buildPostCallSchemaS(), maxOutputTokens: postCallMaxOutputTokens('S', input.locationItems) };
      case 'X':
        return { systemInstruction: POST_CALL_X_SYSTEM, responseSchema: buildPostCallSchemaX(input.eventNames), maxOutputTokens: postCallMaxOutputTokens('X', input.locationItems) };
      case 'tier':
        return { systemInstruction: POST_CALL_TIER_SYSTEM, responseSchema: buildPostCallSchemaTier(input.eventNames), maxOutputTokens: postCallMaxOutputTokens('tier', 0) };
    }
  },
};
