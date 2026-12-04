import test from 'node:test';
import * as assert from 'node:assert';
import * as fs from 'fs';
import * as path from 'path';
import { createSchema } from 'graphql-yoga';
import { Kind, TypeInfo, parse, visit, visitWithTypeInfo, type GraphQLSchema } from 'graphql';
import { resolvers } from './resolvers.js';

// Story 12.4 part C (C-AC6) -- `EventLinkDescriptor.url` is always null, so no web `.graphql` document may select it. The scan is type-aware
// (a fragment or an alias cannot hide it): it walks each document with the schema's type information and flags a field named `url` whose parent
// type is `EventLinkDescriptor`. `EventLink.url`, `ReextractionPreviewLink.url` and `resolveOutboundLink { url }` are other types and stay allowed.
// Stated limit: it reads `.graphql` documents, not a raw query string inside a `.ts` file (the only raw query in `apps/web` is a `.graphql` document).

const repoRoot = path.resolve(process.cwd(), '../..');
const WEB_ROOT = 'apps/web/src';
const SKIPPED_DIRS = new Set(['generated', 'node_modules', '.next', 'dist', 'coverage']);

const schemaDir = path.resolve(process.cwd(), 'src/schema');
const typeDefs = fs
  .readdirSync(schemaDir)
  .filter((f) => f.endsWith('.graphql'))
  .map((f) => fs.readFileSync(path.join(schemaDir, f), 'utf8'))
  .join('\n');
const schema: GraphQLSchema = createSchema({ typeDefs: `${typeDefs}\n type Query { health: Boolean }`, resolvers: resolvers as any });

/** Collects the `.graphql` documents under `dir`; keys are repo-relative with forward slashes (the owner works on Windows). */
export function collectDocuments(dir: string, out: Record<string, string>): void {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIPPED_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) collectDocuments(full, out);
    else if (/\.(graphql|gql)$/.test(entry.name)) out[path.relative(repoRoot, full).split(path.sep).join('/')] = fs.readFileSync(full, 'utf8');
  }
}

/** Returns one message per field `url` selected on `EventLinkDescriptor` in `source`. */
export function findDescriptorUrlSelections(source: string, forSchema: GraphQLSchema): string[] {
  const typeInfo = new TypeInfo(forSchema);
  const found: string[] = [];
  visit(
    parse(source),
    visitWithTypeInfo(typeInfo, {
      [Kind.FIELD](node) {
        if (node.name.value === 'url' && typeInfo.getParentType()?.name === 'EventLinkDescriptor') {
          found.push(`line ${node.loc?.startToken.line ?? '?'}`);
        }
      }
    })
  );
  return found;
}

test('no web document selects EventLinkDescriptor.url', async (t) => {
  const documents: Record<string, string> = {};
  collectDocuments(path.join(repoRoot, WEB_ROOT), documents);

  await t.test('the scan sees the web documents (it is not vacuously green)', () => {
    assert.ok(fs.existsSync(path.join(repoRoot, WEB_ROOT)), `${WEB_ROOT} does not exist`);
    assert.ok(Object.keys(documents).length >= 1, 'no .graphql document scanned');
    assert.ok('apps/web/src/features/events/queries.graphql' in documents, 'the event page document is not scanned');
  });

  await t.test('no document outside the generated folder selects the field on the descriptor', () => {
    const offending = Object.entries(documents).flatMap(([file, source]) =>
      findDescriptorUrlSelections(source, schema).map((where) => `${file}: ${where}`)
    );
    assert.deepStrictEqual(offending, []);
  });

  await t.test('self-test: a direct, aliased and fragment selection of the descriptor url is flagged', () => {
    assert.strictEqual(findDescriptorUrlSelections('query { eventBySlug(slug: "x") { links { url } } }', schema).length, 1);
    assert.strictEqual(findDescriptorUrlSelections('query { eventBySlug(slug: "x") { links { id label host url } } }', schema).length, 1);
    assert.strictEqual(findDescriptorUrlSelections('query { eventBySlug(slug: "x") { links { destination: url } } }', schema).length, 1);
    assert.strictEqual(
      findDescriptorUrlSelections(
        'query { eventBySlug(slug: "x") { links { ...L } } } fragment L on EventLinkDescriptor { url }',
        schema
      ).length,
      1
    );
  });

  await t.test('self-test: other types named url stay allowed', () => {
    assert.deepStrictEqual(findDescriptorUrlSelections('query { eventBySlug(slug: "x") { links { id label host } } }', schema), []);
    assert.deepStrictEqual(findDescriptorUrlSelections('query { eventLinksForCorrection(eventId: "x") { url label } }', schema), []);
    assert.deepStrictEqual(findDescriptorUrlSelections('query { resolveOutboundLink(id: "x") { outcome url } }', schema), []);
  });

  await t.test('self-test: a missing root yields nothing, so the existence check above is what fails', () => {
    const empty: Record<string, string> = {};
    collectDocuments(path.join(repoRoot, 'apps/web/does-not-exist'), empty);
    assert.deepStrictEqual(empty, {});
  });
});
