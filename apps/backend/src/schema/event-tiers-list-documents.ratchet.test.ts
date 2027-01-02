import test from 'node:test';
import * as assert from 'node:assert';
import { join } from 'path';
import { Kind, parse, visit, type DefinitionNode } from 'graphql';
import { REPO_ROOT, collectFiles, type ScannedFile } from '../lib/test-support/source-scan.js';

/**
 * Story 12.6 Part B (AC 15): `Event.eventTiers` and `Event.fromPrice` are for the single-event detail read. No other `apps/web` document may
 * request them (the shared list documents carry every row of a page), and none may before the API is deployed (epic readiness G1-1: the web pull
 * request adds `getEventBySlug` below, after the API's `deploy-infrastructure` job is green). Documents inside `.ts`/`.tsx` template strings are
 * not parsed: the web app keeps its documents in `.graphql` files (codegen input).
 */
const FIELDS = ['eventTiers', 'fromPrice'];
const ALLOWED_DOCUMENTS: Record<string, string> = {
  getEventBySlug: 'Story 12.6 Part B, Task B2: the single-event detail read (the "Harga" section and the "Mulai dari" lines); the API is deployed',
};

export function documentsRequestingFields(files: readonly ScannedFile[], fields: readonly string[] = FIELDS): string[] {
  const found: string[] = [];
  for (const file of files) {
    const definitions: readonly DefinitionNode[] = parse(file.content).definitions;
    for (const definition of definitions) {
      if (definition.kind !== Kind.OPERATION_DEFINITION && definition.kind !== Kind.FRAGMENT_DEFINITION) continue;
      let requests = false;
      visit(definition, {
        Field(node) {
          if (fields.includes(node.name.value)) requests = true;
        },
      });
      if (requests) found.push(`${file.path}#${definition.name?.value ?? '(anonymous)'}`);
    }
  }
  return found;
}

test('no document of apps/web requests Event.eventTiers or Event.fromPrice outside the allowed list', () => {
  const files = collectFiles([join(REPO_ROOT, 'apps/web/src')], (name) => name.endsWith('.graphql'));
  assert.ok(files.length > 3, `the scan found only ${files.length} .graphql files: the root is wrong`);
  const offenders = documentsRequestingFields(files).filter((id) => !Object.hasOwn(ALLOWED_DOCUMENTS, id.split('#')[1]));
  assert.deepStrictEqual(offenders, [], `These web documents request Event.eventTiers or Event.fromPrice: ${offenders.join(', ')}`);
});

test('negative controls: an operation or a fragment that selects either field is found, others are not', () => {
  const list = { path: 'apps/web/src/list.graphql', content: 'query GetEvents { events { items { id fromPrice } } }' };
  const fragment = { path: 'apps/web/src/frag.graphql', content: 'fragment F on Event { eventTiers { label } }' };
  const clean = { path: 'apps/web/src/clean.graphql', content: 'query Q { events { items { id ticketPrice } } }' };
  assert.deepStrictEqual(documentsRequestingFields([list, fragment, clean]), ['apps/web/src/list.graphql#GetEvents', 'apps/web/src/frag.graphql#F']);
});
