/*
 * The extraction port: the only path by which the event-extraction pipeline gets the text, response schema and output cap of a model request.
 * The images, and the validation and reading of the answer, stay with the callers.
 *
 * Data in, data out, and async, so another implementation can be put behind it (also one across a network) without touching the callers.
 * The system prompts stay in production-extraction-variant.ts and post-extraction-prompts.ts (frozen, fingerprint ratchet); the user text
 * around the caption and the event list is here. Offline tooling (eval, replay gate, fingerprint check) reads those files directly; see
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

/** One location line of a post-extraction request. The caller owns the `id`: it maps the answer back by it. */
export interface LocationItem {
  id: string;
  location: string;
  event: string;
  eventArea: string | null;
  hashtags: string[];
}

/** The post-extraction requests: one event (S), two or more (X), and the per-event tier call. */
export type PostCallRequestInput =
  | { call: 'S'; caption: string; eventName: string; priceTexts: readonly string[]; items: readonly LocationItem[] }
  | { call: 'X'; caption: string; eventNames: readonly string[]; items: readonly LocationItem[] }
  | { call: 'tier'; caption: string; eventNames: readonly string[] };

export type PostCallRequest = { contents: string } & ExtractionRequestParts;

export interface ExtractionPort {
  /** The system side of the main extraction request of one post. */
  mainRequestParts(context: ExtractionPromptContext, limits: { geminiMaxOutputTokens: number }): Promise<ExtractionRequestParts>;
  /** The user text of the main request. `accountName` is `''` when the post has none. */
  mainUserText(input: { accountName: string; caption: string }): Promise<string>;
  /** One request of the post-extraction call. */
  postCallRequest(input: PostCallRequestInput): Promise<PostCallRequest>;
}

const NL = '\n';

function numbered(names: readonly string[]): string {
  return names.map((name, i) => `${i + 1}. ${name}`).join(NL);
}

/** The location block of the user content, as the gated run sent it. The key order of each line is part of the request. */
function locationBlock(items: readonly LocationItem[]): string {
  const lines = items.map(({ id, location, event, eventArea, hashtags }) => JSON.stringify({ id, location, event, eventArea, hashtags }));
  return `Location items (one JSON per line):${NL}${lines.join(NL) || '(none)'}`;
}

export const extractionPort: ExtractionPort = {
  async mainRequestParts(context, limits) {
    return buildExtractionRequestParts(PRODUCTION_EXTRACTION_VARIANT, context, limits);
  },
  async mainUserText({ accountName, caption }) {
    // A post with no caption (the event is in its image) must not send an empty text part, which Gemini rejects.
    const captionText = caption.trim() === '' ? '(no caption)' : caption;
    return accountName ? `Account Name Metadata: "${accountName}"\nPost Content:\n"${captionText}"` : captionText;
  },
  async postCallRequest(input) {
    switch (input.call) {
      case 'S': {
        const prices = input.priceTexts.length > 0 ? `Price text stored for this event: ${input.priceTexts.join('; ')}${NL}${NL}` : '';
        return {
          contents: `Post caption:${NL}"${input.caption}"${NL}${NL}Event name:${NL}${input.eventName}${NL}${NL}` + prices + locationBlock(input.items),
          systemInstruction: POST_CALL_S_SYSTEM,
          responseSchema: buildPostCallSchemaS(),
          maxOutputTokens: postCallMaxOutputTokens('S', input.items.length),
        };
      }
      case 'X':
        return {
          contents: `Post caption:${NL}"${input.caption}"${NL}${NL}Events of this post:${NL}${numbered(input.eventNames)}${NL}${NL}` + locationBlock(input.items),
          systemInstruction: POST_CALL_X_SYSTEM,
          responseSchema: buildPostCallSchemaX(input.eventNames),
          maxOutputTokens: postCallMaxOutputTokens('X', input.items.length),
        };
      case 'tier':
        return {
          contents: `Events of this post:${NL}${numbered(input.eventNames)}${NL}${NL}Post caption:${NL}"${input.caption}"`,
          systemInstruction: POST_CALL_TIER_SYSTEM,
          responseSchema: buildPostCallSchemaTier(input.eventNames),
          maxOutputTokens: postCallMaxOutputTokens('tier', 0),
        };
    }
  },
};
