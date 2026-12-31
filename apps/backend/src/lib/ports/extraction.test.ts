import test from 'node:test';
import * as assert from 'node:assert';
import { buildExtractionRequestParts } from '../ai-processor/extraction-variant.js';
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
import { extractionPort } from './extraction.js';

// The port must hand out exactly the production prompt, schema and cap of each call: the fingerprint ratchet reads the prompt modules,
// not the port, so this is what ties the two together.

const NAMES = ['Fictional Fun Run', 'Fictional Bazaar'];

test('the main call is the production variant', async () => {
  const context = { publishDate: '2027-03-01', maxEvents: 7, categoryGlossary: 'glossary' };
  const limits = { geminiMaxOutputTokens: 1234 };
  assert.deepStrictEqual(await extractionPort.mainRequestParts(context, limits), buildExtractionRequestParts(PRODUCTION_EXTRACTION_VARIANT, context, limits));
});

const ITEMS = [{ id: 's0', location: 'Venue A', event: NAMES[0], eventArea: null, hashtags: [] }];
const system = async (input: Parameters<typeof extractionPort.postCallRequest>[0]) => {
  const { contents: _contents, ...rest } = await extractionPort.postCallRequest(input);
  return rest;
};

test('the S, X and tier calls each get their own prompt, schema and cap', async () => {
  assert.deepStrictEqual(await system({ call: 'S', caption: 'c', eventName: NAMES[0], priceTexts: [], items: ITEMS }), {
    systemInstruction: POST_CALL_S_SYSTEM,
    responseSchema: buildPostCallSchemaS(),
    maxOutputTokens: postCallMaxOutputTokens('S', 1),
  });
  assert.deepStrictEqual(await system({ call: 'X', caption: 'c', eventNames: NAMES, items: ITEMS }), {
    systemInstruction: POST_CALL_X_SYSTEM,
    responseSchema: buildPostCallSchemaX(NAMES),
    maxOutputTokens: postCallMaxOutputTokens('X', 1),
  });
  assert.deepStrictEqual(await system({ call: 'tier', caption: 'c', eventNames: NAMES }), {
    systemInstruction: POST_CALL_TIER_SYSTEM,
    responseSchema: buildPostCallSchemaTier(NAMES),
    maxOutputTokens: postCallMaxOutputTokens('tier', 0),
  });
});
