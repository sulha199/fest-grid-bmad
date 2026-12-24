import test from 'node:test';
import * as assert from 'node:assert';
import * as fs from 'fs';
import * as path from 'path';
import { createSchema } from 'graphql-yoga';
import { GraphQLObjectType, getNamedType, isObjectType, type GraphQLNamedType } from 'graphql';
import { resolvers } from './resolvers.js';

// Story 12.3 (AC 5, AD-55 Rule 4) -- registration options never reach meta tags, share payloads or analytics, and nothing but the listed
// readers (Stories 12.1a and 12.5, each added in its own pull request) may mention the field in the web or UI sources, `.graphql` documents
// included. A source-scan ratchet, like `codegen-consistency.test.ts`.

const repoRoot = path.resolve(process.cwd(), '../..');
const SCANNED_ROOTS = ['apps/web/src', 'packages/ui/src', 'packages/analytics/src'];
const SKIPPED_DIRS = new Set(['generated', 'node_modules', '.next', 'dist', 'coverage']);
// Story 12.3a: the descriptor's kind field and its enum count as mentions too, so a reader of the kind is listed like a reader of the options.
const MENTION = /registrationOptions|RegistrationOptionDescriptor|RegistrationOptions|destinationKind|DestinationKind/;
// Never allowed, even when listed: metadata, share and analytics files, and the cached event read.
const CONCERN_PATH = /(metadata|opengraph|og-image|share|analytics|posthog|seo|json-ld|sitemap|get-event-by-slug-cached)/i;

/**
 * Files (`.ts`, `.tsx` and `.graphql`) that may mention the field. EMPTY in Story 12.3, filled by Story 12.1a (two entries). Owner decision, 2026-12-02: a "reader" is every
 * file the story owns, document and components alike, so a story that reads the field lists several entries (Story 12.1a: the
 * `moderation/reextract.graphql` document and the preview component(s); Story 12.5: its document and the action bar, side card and modal
 * footer components). Each entry has a reason and the story, and is added in that story's own pull request, written when the story is
 * created. A file of a metadata, share or analytics concern and the cached event read are never allowed, even when listed.
 */
export const ALLOWED_READERS: ReadonlyArray<{ file: string; reason: string; story: string }> = [
  {
    file: 'apps/web/src/features/moderation/reextract.graphql',
    reason:
      'the moderator-only re-extract preview document selects the previewed event\'s options (type, label, host, masked phone, low-confidence flag; never a URL or a number)',
    story: '12.1a'
  },
  {
    file: 'apps/web/src/features/moderation/reextract-preview-result.tsx',
    reason: 'reads them from the preview and hands them to the props-only list component in packages/ui',
    story: '12.1a'
  },
  {
    file: 'apps/web/src/features/events/destination-caution.ts',
    reason:
      'turns an option\'s kind and host (never a URL or a number) into the text and props of the caution mark; a pure helper that reads no query and sends nothing to analytics, meta tags or share payloads',
    story: '12.3a'
  },
  {
    file: 'apps/web/src/features/events/registration-contact.graphql',
    reason:
      'the public contact read of Story 12.10 part B: id, type, safe label, masked phone and the server-composed WhatsApp message of WHATSAPP and PHONE options (no URL, no number; the number leaves only through the reveal mutation); Story 12.5a adds the destination host and the low-confidence flag for the Register call to action, in the same one request',
    story: '12.10 part B'
  },
  {
    file: 'apps/web/src/features/events/use-registration-contact-options.ts',
    reason:
      'the one client query hook over that document (after hydration, never in the cached event read, no analytics or share use); Story 12.5a adds the Register reader of the bar over the same request',
    story: '12.10 part B'
  },
  {
    file: 'apps/web/src/features/events/registration-primary.ts',
    reason:
      'the pure mapper from the descriptors of the one read to the Register primary of the bar (opaque id, host, kind from the host, low-confidence flag; never a URL, a label or a number); it reads no query and sends nothing to analytics, meta tags or share payloads',
    story: '12.5a'
  }
];

export function isTestFile(file: string): boolean {
  return /\.(test|spec)\.[cm]?[jt]sx?$/.test(file) || file.includes('__tests__');
}

/** Finds the offending files among `files` (repo-relative path to source text). */
export function findMentions(files: Record<string, string>, allowed: ReadonlyArray<{ file: string }>): string[] {
  const allowList = new Set(allowed.map((entry) => entry.file));
  return Object.entries(files)
    .filter(([file, source]) => {
      if (!MENTION.test(source)) return false;
      if (CONCERN_PATH.test(file)) return true;
      return !allowList.has(file);
    })
    .map(([file]) => file);
}

function collectSources(dir: string, out: Record<string, string>) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIPPED_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectSources(full, out);
    } else {
      // Forward slashes on every platform, so the allow-list and the root prefix match on Windows too.
      const key = path.relative(repoRoot, full).split(path.sep).join('/');
      if (/\.(tsx?|jsx?|mjs|cjs|graphql|gql)$/.test(entry.name) && !isTestFile(key)) {
        out[key] = fs.readFileSync(full, 'utf8');
      }
    }
  }
}

const schemaDir = path.resolve(process.cwd(), 'src/schema');
const typeDefs = fs
  .readdirSync(schemaDir)
  .filter((f) => f.endsWith('.graphql'))
  .map((f) => fs.readFileSync(path.join(schemaDir, f), 'utf8'))
  .join('\n');
const schema = createSchema({ typeDefs: `${typeDefs}\n type Query { health: Boolean }`, resolvers: resolvers as any });

test('registration options are excluded from the web, UI and analytics sources', async (t) => {
  const sources: Record<string, string> = {};
  for (const root of SCANNED_ROOTS) collectSources(path.join(repoRoot, root), sources);

  await t.test('every scanned root exists and holds sources (a renamed root cannot pass vacuously)', () => {
    for (const root of SCANNED_ROOTS) {
      assert.ok(fs.existsSync(path.join(repoRoot, root)), `${root} does not exist`);
      assert.ok(Object.keys(sources).some((file) => file.startsWith(`${root}/`)), `${root} has no scanned source`);
    }
  });

  await t.test('the scan sees the web sources (it is not vacuously green)', () => {
    assert.ok(Object.keys(sources).length > 50, `scanned ${Object.keys(sources).length} files`);
  });

  await t.test('no web, UI or analytics source outside the allow-list mentions the field or the descriptor type', () => {
    assert.deepStrictEqual(
      ALLOWED_READERS.map(({ file, story }) => ({ file, story })),
      [
        { file: 'apps/web/src/features/moderation/reextract.graphql', story: '12.1a' },
        { file: 'apps/web/src/features/moderation/reextract-preview-result.tsx', story: '12.1a' },
        { file: 'apps/web/src/features/events/destination-caution.ts', story: '12.3a' },
        { file: 'apps/web/src/features/events/registration-contact.graphql', story: '12.10 part B' },
        { file: 'apps/web/src/features/events/use-registration-contact-options.ts', story: '12.10 part B' },
        { file: 'apps/web/src/features/events/registration-primary.ts', story: '12.5a' }
      ]
    );
    for (const entry of ALLOWED_READERS) assert.ok(entry.reason.trim().length > 0, entry.file);
    assert.deepStrictEqual(findMentions(sources, ALLOWED_READERS), []);
  });

  await t.test('every listed reader exists, mentions the field and is not a banned concern (a stale or renamed entry fails)', () => {
    for (const { file } of ALLOWED_READERS) {
      assert.ok(file in sources, `${file} is listed but is not a scanned source`);
      assert.ok(MENTION.test(sources[file]), `${file} is listed but does not mention the field`);
      assert.ok(!CONCERN_PATH.test(file), `${file} is a banned concern path`);
    }
  });

  await t.test('the cached event read is scanned and does not mention the field', () => {
    const cached = Object.entries(sources).filter(([file]) => file.endsWith('get-event-by-slug-cached.ts'));
    assert.ok(cached.length >= 1);
    for (const [file, source] of cached) {
      assert.ok(!MENTION.test(source), file);
    }
  });

  await t.test('.graphql documents are scanned too', () => {
    assert.ok(Object.keys(sources).some((file) => /\.(graphql|gql)$/.test(file)));
  });

  await t.test('no Event, EventConnection or preview type has a field of the descriptor type; only Query.registrationOptions returns it', () => {
    const returning = new Set<string>();
    for (const type of Object.values(schema.getTypeMap()) as GraphQLNamedType[]) {
      if (!isObjectType(type) || type.name.startsWith('__')) continue;
      for (const [name, field] of Object.entries((type as GraphQLObjectType).getFields())) {
        if (getNamedType(field.type).name === 'RegistrationOptionDescriptor') returning.add(`${type.name}.${name}`);
      }
    }
    assert.deepStrictEqual([...returning], ['Query.registrationOptions']);
    for (const name of ['Event', 'EventConnection', 'ReextractionPreviewEvent']) {
      const type = schema.getType(name) as GraphQLObjectType;
      assert.ok(type, name);
      for (const field of Object.values(type.getFields())) {
        assert.notStrictEqual(getNamedType(field.type).name, 'RegistrationOptionDescriptor', `${name}.${field.name}`);
      }
    }
  });
});

test('the detector (self-test)', async (t) => {
  await t.test('flags a mention in an ordinary file', () => {
    assert.deepStrictEqual(findMentions({ 'apps/web/src/a.tsx': 'query { registrationOptions(eventId: $id) { id } }' }, []), ['apps/web/src/a.tsx']);
    assert.deepStrictEqual(findMentions({ 'apps/web/src/b.ts': 'type X = RegistrationOptionDescriptor' }, []), ['apps/web/src/b.ts']);
  });

  await t.test('flags a mention of the kind field or its enum in an ordinary file (Story 12.3a)', () => {
    assert.deepStrictEqual(findMentions({ 'apps/web/src/a.tsx': 'const kind = option.destinationKind;' }, []), ['apps/web/src/a.tsx']);
    assert.deepStrictEqual(findMentions({ 'apps/web/src/b.ts': 'import { DestinationKind } from "x"' }, []), ['apps/web/src/b.ts']);
    assert.deepStrictEqual(findMentions({ 'apps/web/src/c.graphql': 'query { x { destinationKind } }' }, []), ['apps/web/src/c.graphql']);
  });

  await t.test('lets an allow-listed reader mention the kind field', () => {
    const files = { 'apps/web/src/features/events/bar.tsx': 'option.destinationKind' };
    assert.deepStrictEqual(findMentions(files, [{ file: 'apps/web/src/features/events/bar.tsx' }]), []);
  });

  await t.test('flags a metadata, share or analytics file that mentions the kind even when it is allow-listed', () => {
    const file = 'apps/web/src/lib/share/payload.ts';
    assert.deepStrictEqual(findMentions({ [file]: 'destinationKind' }, [{ file }]), [file]);
  });

  await t.test('does not flag a file with no mention', () => {
    assert.deepStrictEqual(findMentions({ 'apps/web/src/a.tsx': 'const registration = 1' }, []), []);
  });

  await t.test('lets an allow-listed reader mention it', () => {
    const files = { 'apps/web/src/features/events/bar.tsx': 'registrationOptions' };
    assert.deepStrictEqual(findMentions(files, [{ file: 'apps/web/src/features/events/bar.tsx' }]), []);
  });

  await t.test('lets an allow-listed .graphql reader mention it, and flags one that is not listed', () => {
    const file = 'apps/web/src/features/moderation/reextract.graphql';
    const files = { [file]: 'query { reextractionPreview { event { registrationOptions { type } } } }' };
    assert.deepStrictEqual(findMentions(files, [{ file }]), []);
    assert.deepStrictEqual(findMentions(files, []), [file]);
  });

  await t.test('flags the cached event read even when it is allow-listed', () => {
    const file = 'apps/web/src/lib/events/get-event-by-slug-cached.ts';
    assert.deepStrictEqual(findMentions({ [file]: 'registrationOptions' }, [{ file }]), [file]);
  });

  await t.test('a .graphql file of a metadata, share or analytics concern is flagged even when listed', () => {
    const file = 'apps/web/src/graphql/share/payload.graphql';
    assert.deepStrictEqual(findMentions({ [file]: 'registrationOptions' }, [{ file }]), [file]);
  });

  await t.test('flags a metadata, share or analytics file even when it is allow-listed', () => {
    for (const file of [
      'apps/web/src/app/event/opengraph-image.tsx',
      'apps/web/src/lib/share/payload.ts',
      'packages/analytics/src/events.ts',
      'apps/web/src/features/events/generate-metadata.ts',
      'apps/web/src/lib/posthog/capture.ts'
    ]) {
      assert.deepStrictEqual(findMentions({ [file]: 'registrationOptions' }, [{ file }]), [file], file);
    }
  });

  await t.test('test files are not scanned', () => {
    assert.ok(isTestFile('a.test.ts'));
    assert.ok(isTestFile('a.spec.tsx'));
    assert.ok(!isTestFile('a.tsx'));
  });
});
