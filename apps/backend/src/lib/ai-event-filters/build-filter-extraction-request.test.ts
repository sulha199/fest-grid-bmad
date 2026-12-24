import test from 'node:test';
import assert from 'node:assert/strict';
import { EventCategory } from '@festgrid/shared-types';
import { buildFilterExtractionResponseSchema, buildFilterExtractionSystemInstruction } from './build-filter-extraction-request.js';
import { measureGeminiSchemaComplexity } from '../ai-gateway/gemini-schema-complexity.js';
import { renderEventTypeBoundaries } from '../ai-gateway/render-event-type-boundaries.js';
import { AI_FILTER_HELD_ENUM_VALUES, withoutAIFilterHeldValues } from '@festgrid/shared-types';

// The largest filter schema Gemini is known to have accepted: nightly eval run 11 (2026-10-24, 18
// EventCategory values, 7 unrolled node copies) = 345 enum values. From run 12 on, 380 values (23
// categories) made every call fail with a bare 400 INVALID_ARGUMENT, and no offline test noticed
// because nothing here ever sends the schema to Gemini. Do NOT raise this number to make a failing
// test pass: that is exactly the change that is rejected live. Shrink the schema instead, or confirm a
// bigger one is accepted (run the nightly eval via workflow_dispatch) before moving the ceiling.
const KNOWN_ACCEPTED_ENUM_VALUES = 345;

test('the response schema stays within the size Gemini is known to accept', () => {
  const { enumValues } = measureGeminiSchemaComplexity(buildFilterExtractionResponseSchema());

  assert.ok(
    enumValues <= KNOWN_ACCEPTED_ENUM_VALUES,
    `the filter response schema has ${enumValues} enum values across its unrolled copies (ceiling ${KNOWN_ACCEPTED_ENUM_VALUES}); ` +
      'Gemini rejects an over-complex schema with a bare 400 INVALID_ARGUMENT. Drop an enum from the leaf schema.'
  );
});

test('the response schema leaves categories open, because the glossary in the prompt names the values', () => {
  const categorySchemas: unknown[] = [];
  const visit = (node: unknown): void => {
    if (Array.isArray(node)) return node.forEach(visit);
    if (node === null || typeof node !== 'object') return;
    for (const [key, value] of Object.entries(node)) {
      if (key === 'categories') categorySchemas.push(value);
      else visit(value);
    }
  };
  visit(buildFilterExtractionResponseSchema());

  assert.equal(categorySchemas.length, 7);
  for (const schema of categorySchemas) {
    assert.deepEqual(schema, { type: 'ARRAY', items: { type: 'STRING' } });
  }
  // With no enum to constrain the model, the prompt is the only place it learns the vocabulary.
  const instruction = buildFilterExtractionSystemInstruction();
  // The held values are not offered (Story 11.27).
  for (const category of withoutAIFilterHeldValues(Object.values(EventCategory))) {
    assert.ok(instruction.includes(`${category} --`), `the system instruction must define ${category}`);
  }
});

// SPEC CAP-6 / filter-vocabulary.md: NOT keeps events with no value for the negated field, and the
// SQL (`ne` / `notIn` / `NOT COALESCE(..., false)`) implements exactly that. The model prompt must
// not teach the opposite, or the model phrases exclusions around a semantic the backend does not apply.
test('the system instruction says NOT keeps events with no value for the negated field', () => {
  const instruction = buildFilterExtractionSystemInstruction();

  assert.match(instruction, /NOT KEEPS it/);
  assert.doesNotMatch(instruction, /ALSO excludes events that have NO VALUE/);
  assert.doesNotMatch(instruction, /NULL is never treated as a match/);
});

test('the response schema forbids a non-positive radiusMeters at every unrolled level', () => {
  const radiusSchemas: unknown[] = [];
  const visit = (node: unknown): void => {
    if (Array.isArray(node)) return node.forEach(visit);
    if (node === null || typeof node !== 'object') return;
    for (const [key, value] of Object.entries(node)) {
      if (key === 'radiusMeters') radiusSchemas.push(value);
      else visit(value);
    }
  };
  visit(buildFilterExtractionResponseSchema());

  // Each level appears under both `children` and `child`: 1 + 2 + 4 occurrences across 3 levels.
  assert.equal(radiusSchemas.length, 7);
  for (const schema of radiusSchemas) {
    assert.deepEqual(schema, { type: 'INTEGER', minimum: 1 });
  }
});

// Story 11.22 (AC 12): NEXT_7_DAYS is a manual time-dropdown value. It must never reach the model.
test('the prompt and the response schema offer only TODAY and UPCOMING as temporalFilter, never NEXT_7_DAYS', () => {
  const instruction = buildFilterExtractionSystemInstruction();
  assert.ok(instruction.includes('one of TODAY, UPCOMING ("happening now" vs. "upcoming")'));
  assert.ok(!instruction.includes('NEXT_7_DAYS'));

  const schemaText = JSON.stringify(buildFilterExtractionResponseSchema());
  assert.ok(!schemaText.includes('NEXT_7_DAYS'));
  const temporalEnums: unknown[] = [];
  const visit = (node: unknown): void => {
    if (Array.isArray(node)) return node.forEach(visit);
    if (node === null || typeof node !== 'object') return;
    for (const [key, value] of Object.entries(node)) {
      if (key === 'temporalFilter') temporalEnums.push((value as { enum?: unknown }).enum);
      else visit(value);
    }
  };
  visit(buildFilterExtractionResponseSchema());
  assert.ok(temporalEnums.length > 0, 'the schema must still declare temporalFilter');
  for (const e of temporalEnums) assert.deepEqual(e, ['TODAY', 'UPCOMING']);
});

// Story 11.27 (owner, 2026-12-23): the held values are not offered to a filter prompt until the Story 11.29 backfill has run and
// the follow-up story (backlog IDEA-261224-oac) empties `AI_FILTER_HELD_ENUM_VALUES`; the ACTIVITY / COMPETITION sentence waits with them.
// Story 11.28 lifted the WEB hold only (`HELD_INPUT_ENUM_VALUES`, a different constant); this prompt did not change. Measured enum count while held: 219 of the 345 ceiling.
test('the held values are not offered to the filter prompt, and the ceiling is unchanged', () => {
  const instruction = buildFilterExtractionSystemInstruction();
  const schema = JSON.stringify(buildFilterExtractionResponseSchema());
  for (const value of AI_FILTER_HELD_ENUM_VALUES) {
    assert.doesNotMatch(instruction, new RegExp(`\\b${value}\\b`));
    assert.ok(!schema.includes(`"${value}"`), value);
  }
  assert.ok(!instruction.includes(renderEventTypeBoundaries()));
  assert.strictEqual(measureGeminiSchemaComplexity(buildFilterExtractionResponseSchema()).enumValues, 219);
  assert.strictEqual(KNOWN_ACCEPTED_ENUM_VALUES, 345);
});
