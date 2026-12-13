import test from 'node:test';
import * as assert from 'node:assert';
import { join } from 'path';
import { Kind, parse, visit, type DefinitionNode } from 'graphql';
import { REPO_ROOT, collectFiles, type ScannedFile } from '../lib/test-support/source-scan.js';

/**
 * Story 11.13 (AC 17): `Event.highlightItems` costs one batched read for the page, so the shared LIST documents of `apps/web` must not request
 * it (as for `sourcePosts`). Every operation or fragment in an `apps/web` `.graphql` file that selects `highlightItems` must be named in
 * ALLOWED_DOCUMENTS with a reason. The event-detail document and the moderator re-extract preview (added by Story 11.13's web pull request) are listed there.
 * Documents inside `.ts`/`.tsx` template strings are not parsed: the web app keeps its documents in `.graphql` files (codegen input).
 */
const ALLOWED_DOCUMENTS: Record<string, string> = {
  getEventBySlug: 'the single-event detail read: one highlightItems batch for one event, not per list page',
  PostReextractionPreview: 'the moderator preview of one post: one highlightItems batch for that post event',
};

export function documentsRequestingHighlightItems(files: readonly ScannedFile[]): string[] {
  const found: string[] = [];
  for (const file of files) {
    const definitions: readonly DefinitionNode[] = parse(file.content).definitions;
    for (const definition of definitions) {
      if (definition.kind !== Kind.OPERATION_DEFINITION && definition.kind !== Kind.FRAGMENT_DEFINITION) continue;
      let requests = false;
      visit(definition, {
        Field(node) {
          if (node.name.value === 'highlightItems') requests = true;
        },
      });
      if (requests) found.push(`${file.path}#${definition.name?.value ?? '(anonymous)'}`);
    }
  }
  return found;
}

test('no shared list document of apps/web requests highlightItems', () => {
  const files = collectFiles([join(REPO_ROOT, 'apps/web/src')], (name) => name.endsWith('.graphql'));
  assert.ok(files.length > 3, `the scan found only ${files.length} .graphql files: the root is wrong`);
  const offenders = documentsRequestingHighlightItems(files).filter((id) => !(id.split('#')[1] in ALLOWED_DOCUMENTS));
  assert.deepStrictEqual(offenders, [], `These web documents request Event.highlightItems, which is one batched read per page: ${offenders.join(', ')}`);
});

test('negative controls: an operation or a fragment that selects highlightItems is found, others are not', () => {
  const list = { path: 'apps/web/src/list.graphql', content: 'query GetEvents { events { items { id highlightItems } } }' };
  const frag = { path: 'apps/web/src/frag.graphql', content: 'fragment EventCard on Event { id highlightItems }' };
  const clean = { path: 'apps/web/src/clean.graphql', content: 'query GetEvents { events { items { id highlight } } }' };
  assert.deepStrictEqual(documentsRequestingHighlightItems([list, frag, clean]), ['apps/web/src/list.graphql#GetEvents', 'apps/web/src/frag.graphql#EventCard']);
  assert.deepStrictEqual(documentsRequestingHighlightItems([{ path: 'a.graphql', content: '{ events { highlightItems } }' }]), ['a.graphql#(anonymous)']);
  assert.deepStrictEqual(documentsRequestingHighlightItems([{ path: 'a.graphql', content: 'type Event { id: ID! }' }]), []);
});
