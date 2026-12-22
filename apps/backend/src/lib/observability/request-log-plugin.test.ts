import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { createSchema, createYoga } from 'graphql-yoga';
import { GraphQLError } from 'graphql';
import { useRequestLog } from './request-log-plugin.js';

const yoga = createYoga({
  schema: createSchema({
    typeDefs: `
      type Query { hello(name: String): String, other: String, refused: String, broken: String }
      type Mutation { save(name: String): String }
    `,
    resolvers: {
      Query: {
        hello: () => 'hi',
        other: () => 'there',
        refused: () => {
          throw new GraphQLError('sentinel-error-message', { extensions: { code: 'FORBIDDEN' } });
        },
        broken: () => {
          throw new Error('sentinel-exception-message');
        },
      },
      Mutation: { save: () => 'ok' },
    },
  }),
  logging: false,
  plugins: [useRequestLog()],
});

async function run(body: unknown, options: { awsRequestId?: string; headers?: Record<string, string> } = {}) {
  const lines: string[] = [];
  const log = mock.method(console, 'log', (line: string) => lines.push(line));
  try {
    const request = new Request('https://api.example.test/graphql', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...options.headers },
      body: JSON.stringify(body),
    });
    const awsRequestId = 'awsRequestId' in options ? options.awsRequestId : 'req-1';
    const response = await yoga.handleRequest(request, { context: { awsRequestId } } as never);
    await response.text();
  } finally {
    log.mock.restore();
  }
  return { lines, parsed: lines.map((line) => JSON.parse(line) as Record<string, unknown>) };
}

test('a named operation writes a start and an end line', async () => {
  const { parsed } = await run({ query: 'query Greet { hello }' });

  const operation = { operationName: 'Greet', operationType: 'query', rootFields: ['hello'] };
  assert.deepEqual(parsed[0], { log: 'request', phase: 'start', awsRequestId: 'req-1', ...operation });
  const { durationMs, ...end } = parsed[1];
  assert.equal(typeof durationMs, 'number');
  assert.deepEqual(end, { log: 'request', phase: 'end', awsRequestId: 'req-1', ...operation, outcome: 'ok', errorCode: null });
  assert.equal(parsed.length, 2);
});

test('an anonymous operation is named by its root fields, aliases and fragments resolved', async () => {
  const { parsed } = await run({
    query: '{ a: hello ... on Query { other } ...F } fragment F on Query { hello broken }',
  });

  assert.equal(parsed[0].operationName, null);
  assert.deepEqual(parsed[0].rootFields, ['hello', 'other', 'broken']);
});

test('the selected operation of a multi-operation document is the one logged', async () => {
  const { parsed } = await run({ query: 'query A { hello } mutation B { save }', operationName: 'B' });

  assert.equal(parsed[1].operationName, 'B');
  assert.equal(parsed[1].operationType, 'mutation');
  assert.deepEqual(parsed[1].rootFields, ['save']);
});

test('a batched body, which the server rejects, still writes one end line', async () => {
  const { parsed } = await run([{ query: '{ hello }' }, { query: '{ other }' }]);

  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].phase, 'end');
  assert.notEqual(parsed[0].outcome, 'ok');
});

test('a long name with control characters is capped and stripped', async () => {
  const name = `bad\n{"log":"request"}\r\u0000\u2028${'x'.repeat(200)}`;
  const { lines, parsed } = await run({ query: '{ hello }', operationName: name });

  for (const line of lines) assert.ok(!/[\u0000-\u001f\u2028]/.test(line));
  const logged = parsed[0].operationName as string;
  assert.equal(logged.length, 64);
  assert.ok(logged.startsWith('bad{"log":"request"}xxx'));
});

test('the cap does not split a surrogate pair', async () => {
  const { parsed } = await run({ query: '{ hello }', operationName: `${'x'.repeat(63)}\u{1F389}tail` });

  assert.equal(parsed[0].operationName, `${'x'.repeat(63)}\u{1F389}`);
});

test('variables, query text, headers and error messages never reach a line', async () => {
  const bodies = [
    { query: 'query Q($name: String) { hello(name: $name) refused }', variables: { name: 'sentinel-variable' } },
    { query: 'query Q { hello(name: "sentinel-literal") broken }', extensions: { note: 'sentinel-body' } },
    { query: '{ sentinel syntax error' },
  ];
  for (const body of bodies) {
    const { lines } = await run(body, { headers: { authorization: 'Bearer sentinel-token', cookie: 'c=sentinel-cookie' } });
    assert.ok(lines.length > 0);
    for (const line of lines) {
      assert.ok(!/sentinel-|syntax error|Bearer|\{ hello/.test(line), line);
    }
  }
});

test('outcome: GraphQL error with its code, thrown exception, validation and parse errors', async () => {
  const refused = (await run({ query: '{ refused }' })).parsed.at(-1)!;
  assert.deepEqual([refused.outcome, refused.errorCode], ['graphql_error', 'FORBIDDEN']);

  const broken = (await run({ query: '{ broken }' })).parsed.at(-1)!;
  assert.deepEqual([broken.outcome, broken.errorCode], ['exception', 'INTERNAL_SERVER_ERROR']);

  const both = (await run({ query: '{ refused broken }' })).parsed.at(-1)!;
  assert.deepEqual([both.outcome, both.errorCode], ['exception', 'INTERNAL_SERVER_ERROR']);

  assert.equal((await run({ query: '{ missing }' })).parsed.at(-1)!.outcome, 'graphql_error');
  assert.equal((await run({ query: '{ {' })).parsed.at(-1)!.outcome, 'graphql_error');
});

test('a repeated query, served from the parse cache, still writes both lines', async () => {
  await run({ query: 'query Cached { hello }' });
  const { parsed } = await run({ query: 'query Cached { hello }' });

  assert.deepEqual(parsed.map((line) => line.phase), ['start', 'end']);
  assert.equal(parsed[0].operationName, 'Cached');
});

test('nothing is written without a Lambda request id', async () => {
  const { lines } = await run({ query: '{ hello }' }, { awsRequestId: undefined });

  assert.deepEqual(lines, []);
});
