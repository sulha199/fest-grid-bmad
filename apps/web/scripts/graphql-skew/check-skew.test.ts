// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildSchemaFromSdl, checkSkew, formatFinding, type SkewException, type SourceSet } from './check-skew';
import { readWorkingTree } from './sources';

const SCHEMA = /* GraphQL */ `
  scalar JSON
  enum Kind { A B }
  input Filter { name: String }
  type Event { id: ID! name: String timezone: String count: Int }
  type Query {
    events(limit: Int, kind: Kind, filter: Filter): [Event!]!
    event(id: ID!): Event
  }
`;

const QUERY = /* GraphQL */ `
  query Events($limit: Int) { events(limit: $limit) { id name } }
`;

function set(schema: string, documents: Record<string, string>): SourceSet {
  return {
    schemaFiles: [{ path: 'schema/events.graphql', text: schema }],
    documentFiles: Object.entries(documents).map(([path, text]) => ({ path, text })),
  };
}

const base = set(SCHEMA, { 'web/queries.graphql': QUERY });

describe('checkSkew: AC 5 named cases', () => {
  it('(1) fails when the web adds a field the base schema lacks (direction A)', () => {
    const head = set(SCHEMA, {
      'web/queries.graphql': 'query Events { events { id name nickname } }',
    });
    const result = checkSkew({ base, head });
    expect(result.findings).toHaveLength(1);
    const [finding] = result.findings;
    expect(finding.direction).toBe('head-documents-vs-base-schema');
    expect(finding.document).toBe('web/queries.graphql');
    expect(finding.message).toContain('nickname');
    expect(finding.fix).toContain('earlier pull request');
    expect(finding.fix).toContain('`deploy-infrastructure` job is green');
    expect(formatFinding(finding)).toContain('web/queries.graphql:1');
  });

  it('(2) fails when the API removes a field a base document reads (direction B)', () => {
    const headSchema = SCHEMA.replace('type Event { id: ID! name: String ', 'type Event { id: ID! ');
    const result = checkSkew({ base, head: set(headSchema, { 'web/queries.graphql': 'query Events { events { id } }' }) });
    expect(result.findings).toHaveLength(1);
    const [finding] = result.findings;
    expect(finding.direction).toBe('base-documents-vs-head-schema');
    expect(finding.document).toBe('web/queries.graphql');
    expect(finding.message).toContain('name');
    expect(finding.fix).toContain('stop reading');
  });

  it('(3) passes an additive API change with an unchanged web', () => {
    const headSchema = SCHEMA.replace('count: Int }', 'count: Int venue: String }');
    const result = checkSkew({ base, head: set(headSchema, { 'web/queries.graphql': QUERY }) });
    expect(result.findings).toEqual([]);
  });

  it('(4) passes a listed exception and reports it as accepted', () => {
    const head = set(SCHEMA, { 'web/queries.graphql': 'query Events { events { id nickname } }' });
    const message = checkSkew({ base, head }).findings[0].message;
    const exception: SkewException = {
      name: 'nickname ahead of API',
      direction: 'head-documents-vs-base-schema',
      document: 'web/queries.graphql',
      message,
      reason: 'The field is behind a flag',
      source: 'PR 1',
    };
    const result = checkSkew({ base, head, exceptions: [exception] });
    expect(result.findings).toEqual([]);
    expect(result.accepted).toHaveLength(1);
    expect(result.accepted[0].exception).toBe(exception);
    expect(result.unmatchedExceptions).toEqual([]);
  });
});

describe('checkSkew: direction A (AC 1)', () => {
  const failsA = (query: string, expected: string) => {
    const result = checkSkew({ base, head: set(SCHEMA, { 'web/queries.graphql': query }) });
    expect(result.findings.length).toBeGreaterThan(0);
    expect(result.findings.every((f) => f.direction === 'head-documents-vs-base-schema')).toBe(true);
    expect(result.findings.map((f) => f.message).join('\n')).toContain(expected);
  };

  it('fails on an unknown argument', () => failsA('query { events(timezone: "UTC") { id } }', 'timezone'));
  it('fails on an unknown type', () => failsA('query ($f: Nope) { events { id } }', 'Nope'));
  it('fails on an unknown enum input value', () => failsA('query { events(kind: C) { id } }', 'C'));
  it('fails on an unknown input field', () => failsA('query { events(filter: { title: "x" }) { id } }', 'title'));
});

describe('checkSkew: direction B (AC 2)', () => {
  const headWith = (schema: string, query = QUERY) => set(schema, { 'web/queries.graphql': query });

  it('fails on a removed argument', () => {
    const result = checkSkew({ base, head: headWith(SCHEMA.replace('limit: Int, ', '')) });
    expect(result.findings[0].direction).toBe('base-documents-vs-head-schema');
    expect(result.findings[0].message).toContain('limit');
  });

  it('fails on a removed type', () => {
    const baseWithType = set(SCHEMA, { 'web/queries.graphql': 'query ($f: Filter) { events(filter: $f) { id } }' });
    const headSchema = SCHEMA.replace('input Filter { name: String }', 'input Other { name: String }').replace('filter: Filter', 'filter: Other');
    const result = checkSkew({ base: baseWithType, head: set(headSchema, { 'web/queries.graphql': 'query { events { id } }' }) });
    expect(result.findings.some((f) => f.direction === 'base-documents-vs-head-schema' && f.message.includes('Filter'))).toBe(true);
  });

  it('fails when a nullable variable is used where the argument became non-null', () => {
    const result = checkSkew({ base, head: headWith(SCHEMA.replace('limit: Int,', 'limit: Int!,')) });
    expect(result.findings).toHaveLength(1);
    expect(result.findings[0].direction).toBe('base-documents-vs-head-schema');
    expect(result.findings[0].message).toContain('$limit');
  });

  it('fails when a new required argument is not provided', () => {
    const result = checkSkew({ base, head: headWith(SCHEMA.replace('limit: Int,', 'limit: Int, region: String!,')) });
    expect(result.findings).toHaveLength(1);
    expect(result.findings[0].message).toContain('region');
  });
});

describe('checkSkew: documents and exceptions', () => {
  it('validates a fragment defined in one file and used in another', () => {
    const documents = {
      'web/fragments.graphql': 'fragment EventBits on Event { id name }',
      'web/queries.graphql': 'query { events { ...EventBits } }',
    };
    const result = checkSkew({ base: set(SCHEMA, documents), head: set(SCHEMA, documents) });
    expect(result.findings).toEqual([]);
  });

  it('does not fail on a fragment nothing uses', () => {
    const documents = { 'web/fragments.graphql': 'fragment Unused on Event { id }' };
    expect(checkSkew({ base: set(SCHEMA, documents), head: set(SCHEMA, documents) }).findings).toEqual([]);
  });

  it('does not let an exception for another document hide a finding', () => {
    const head = set(SCHEMA, { 'web/queries.graphql': 'query { events { nickname } }' });
    const message = checkSkew({ base, head }).findings[0].message;
    const exception: SkewException = {
      name: 'other doc',
      direction: 'head-documents-vs-base-schema',
      document: 'web/other.graphql',
      message,
      reason: 'r',
      source: 's',
    };
    const result = checkSkew({ base, head, exceptions: [exception] });
    expect(result.findings).toHaveLength(1);
    expect(result.unmatchedExceptions).toEqual([exception]);
  });

  it('keeps an exception for the other direction from hiding a finding', () => {
    const head = set(SCHEMA, { 'web/queries.graphql': 'query { events { nickname } }' });
    const message = checkSkew({ base, head }).findings[0].message;
    const result = checkSkew({
      base,
      head,
      exceptions: [{ name: 'x', direction: 'base-documents-vs-head-schema', document: 'web/queries.graphql', message, reason: 'r', source: 's' }],
    });
    expect(result.findings).toHaveLength(1);
  });

  it('reports a stale exception as unmatched without failing', () => {
    const exception: SkewException = {
      name: 'stale',
      direction: 'head-documents-vs-base-schema',
      document: 'web/queries.graphql',
      message: 'gone',
      reason: 'r',
      source: 's',
    };
    const result = checkSkew({ base, head: base, exceptions: [exception] });
    expect(result.findings).toEqual([]);
    expect(result.unmatchedExceptions).toEqual([exception]);
  });

  it('prints the document, the message and the fix, and no environment value', () => {
    process.env.SKEW_TEST_SECRET = 'do-not-print-me';
    const head = set(SCHEMA, { 'web/queries.graphql': 'query { events { nickname } }' });
    const text = checkSkew({ base, head }).findings.map(formatFinding).join('\n');
    expect(text).toContain('web/queries.graphql');
    expect(text).toContain('nickname');
    expect(text).toContain('Fix:');
    expect(text).not.toContain('do-not-print-me');
    delete process.env.SKEW_TEST_SECRET;
  });
});

describe('buildSchemaFromSdl', () => {
  it('accepts a scalar declared in two files and an `extend type Query` split across files', () => {
    const schema = buildSchemaFromSdl([
      { path: 'a.graphql', text: 'scalar JSON type Query { a: JSON }' },
      { path: 'b.graphql', text: 'scalar JSON extend type Query { b: JSON }' },
    ]);
    expect(Object.keys(schema.getQueryType()?.getFields() ?? {}).sort()).toEqual(['a', 'b']);
  });

  it('still rejects any other duplicate type', () => {
    expect(() =>
      buildSchemaFromSdl([
        { path: 'a.graphql', text: 'type Query { a: Int } type Dup { a: Int }' },
        { path: 'b.graphql', text: 'type Dup { b: Int }' },
      ]),
    ).toThrow(/Dup/);
  });

  it('names the file it cannot parse', () => {
    expect(() => buildSchemaFromSdl([{ path: 'broken.graphql', text: 'type {' }])).toThrow(/broken\.graphql/);
  });
});

describe('the real repository files', () => {
  const root = resolve(__dirname, '../../../..');

  it('builds the real backend schema (the duplicate JSON scalar included)', () => {
    const files = readWorkingTree(root).schemaFiles;
    expect(files.length).toBeGreaterThan(0);
    expect(buildSchemaFromSdl(files).getQueryType()).toBeDefined();
  });

  it('validates the real web documents against the real schema (head against head passes)', () => {
    const real = readWorkingTree(root);
    const result = checkSkew({ base: real, head: real });
    expect(result.findings.map(formatFinding)).toEqual([]);
  });

  it('reads every schema file the API reads', () => {
    const onDisk = readdirSync(join(root, 'apps/backend/src/schema')).filter((f) => f.endsWith('.graphql'));
    expect(readWorkingTree(root).schemaFiles.map((f) => f.path.split('/').pop()).sort()).toEqual([...onDisk].sort());
    expect(readFileSync(join(root, 'apps/web/graphql-skew-exceptions.json'), 'utf8').trim()).toBe('[]');
  });
});
