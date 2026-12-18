import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import * as fs from 'node:fs';
import type { ChildProcess } from 'node:child_process';
import { ClaudeCliReader, FakeLocalModelReader, LocalModelError, buildSystemText, stripJsonFence, toPlainJsonSchema, type SpawnFn } from './local-model-reader.js';

// Made-up fixtures only. The real CLI is never started: every call goes through a fake spawn.

interface FakeRun {
  cwd?: string;
  args: readonly string[];
  stdin: string;
}

function fakeSpawn(behaviour: (child: EventEmitter & { stdout: PassThrough; stderr: PassThrough; kill: () => void }) => void, runs: FakeRun[]): SpawnFn {
  return (_command, args, options) => {
    const child = Object.assign(new EventEmitter(), { stdout: new PassThrough(), stderr: new PassThrough(), stdin: new PassThrough(), kill: () => undefined });
    const run: FakeRun = { cwd: options.cwd as string | undefined, args, stdin: '' };
    runs.push(run);
    child.stdin.on('data', (chunk: Buffer) => {
      run.stdin += chunk.toString();
    });
    child.stdin.on('end', () => behaviour(child));
    return child as unknown as ChildProcess;
  };
}

const options = (spawn: SpawnFn, extra: Record<string, unknown> = {}) => ({ model: 'fake-model', maxBudgetUsd: 0.5, bin: 'fake-claude', spawn, ...extra });
const request = { systemInstruction: 'SYSTEM', text: 'user text', images: [{ mimeType: 'image/jpeg', dataBase64: 'AAAA' }], responseSchema: { type: 'OBJECT', nullable: true } };

test('a result line gives the text and the cost; images go as base64 blocks on stdin; the cwd is an empty folder removed afterwards', async () => {
  const runs: FakeRun[] = [];
  const reader = new ClaudeCliReader(
    options(
      fakeSpawn((child) => {
        child.stdout.write('not json\n' + JSON.stringify({ type: 'assistant' }) + '\n' + JSON.stringify({ type: 'result', result: '{"a":1}', total_cost_usd: 0.02, is_error: false }) + '\n');
        child.emit('close', 0);
      }, runs),
    ),
  );
  const response = await reader.read(request);
  assert.deepEqual(response, { text: '{"a":1}', costUsd: 0.02 });
  const sent = JSON.parse(runs[0].stdin.trim());
  assert.equal(sent.message.content[1].source.data, 'AAAA');
  assert.ok(runs[0].args.includes('--no-session-persistence') && runs[0].args.includes('--strict-mcp-config'));
  assert.equal(runs[0].args[runs[0].args.indexOf('--max-budget-usd') + 1], '0.5');
  assert.ok(runs[0].cwd && !fs.existsSync(runs[0].cwd), 'the temp working folder is deleted');
});

test('failures are typed and the temp folder is deleted each time', async () => {
  const cases: Array<[string, (c: EventEmitter & { stdout: PassThrough }) => void, string]> = [
    ['no result line, exit 0', (c) => c.emit('close', 0), 'malformed'],
    ['no result line, exit 1', (c) => c.emit('close', 1), 'exit'],
    ['cli error', (c) => { c.stdout.write(JSON.stringify({ type: 'result', is_error: true }) + '\n'); c.emit('close', 1); }, 'cli-error'],
    ['budget', (c) => { c.stdout.write(JSON.stringify({ type: 'result', subtype: 'error_max_budget_usd' }) + '\n'); c.emit('close', 1); }, 'budget'],
    ['process error', (c) => c.emit('error', new Error('x')), 'spawn'],
  ];
  for (const [, behaviour, kind] of cases) {
    const runs: FakeRun[] = [];
    const reader = new ClaudeCliReader(options(fakeSpawn(behaviour, runs)));
    await assert.rejects(reader.read(request), (error: unknown) => error instanceof LocalModelError && error.kind === kind);
    assert.ok(runs[0].cwd && !fs.existsSync(runs[0].cwd));
  }
});

test('a missing cost counts as 0 and an absent result text as empty', async () => {
  const reader = new ClaudeCliReader(options(fakeSpawn((c) => { c.stdout.write(JSON.stringify({ type: 'result' }) + '\n'); c.emit('close', 0); }, [])));
  assert.deepEqual(await reader.read(request), { text: '', costUsd: 0 });
});

test('a call that outlives its timeout is killed and rejected', async () => {
  let killed = false;
  const spawn: SpawnFn = () => Object.assign(new EventEmitter(), { stdout: new PassThrough(), stderr: new PassThrough(), stdin: new PassThrough(), kill: () => { killed = true; } }) as unknown as ChildProcess;
  const reader = new ClaudeCliReader(options(spawn, { timeoutMs: 20 }));
  await assert.rejects(reader.read(request), (error: unknown) => error instanceof LocalModelError && error.kind === 'timeout');
  assert.equal(killed, true);
});

test('a spawn that throws is a spawn failure', async () => {
  const reader = new ClaudeCliReader(options(() => { throw new Error('boom'); }));
  await assert.rejects(reader.read(request), (error: unknown) => error instanceof LocalModelError && error.kind === 'spawn');
});

test('the real CLI cannot be reached from a test with the default binary', () => {
  assert.throws(() => new ClaudeCliReader({ model: 'm', maxBudgetUsd: 1, env: {} }));
});

test('the binary comes from LAYER2_CLAUDE_BIN when set', async () => {
  let seen = '';
  const spawn: SpawnFn = (command) => {
    seen = command;
    const child = Object.assign(new EventEmitter(), { stdout: new PassThrough(), stderr: new PassThrough(), stdin: new PassThrough(), kill: () => undefined });
    child.stdin.on('end', () => child.emit('close', 0));
    child.stdin.resume();
    return child as unknown as ChildProcess;
  };
  const reader = new ClaudeCliReader({ model: 'm', maxBudgetUsd: 1, spawn, env: { LAYER2_CLAUDE_BIN: 'custom-bin' } });
  await assert.rejects(reader.read({ ...request, images: [] }));
  assert.equal(seen, 'custom-bin');
});

test('schema conversion: nullable becomes a null type, type names go lower case, the schema is appended to the system text', () => {
  const plain = toPlainJsonSchema({ type: 'OBJECT', properties: { a: { type: 'STRING', nullable: true }, b: { type: 'ARRAY', items: [{ type: 'NUMBER' }] }, c: 'x' }, propertyOrdering: ['a'] }) as Record<string, any>;
  assert.equal(plain.type, 'object');
  assert.deepEqual(plain.properties.a.type, ['string', 'null']);
  assert.equal(plain.properties.b.items[0].type, 'number');
  assert.equal(plain.properties.c, 'x');
  assert.equal('propertyOrdering' in plain, false);
  assert.equal(toPlainJsonSchema(null), null);
  assert.equal(buildSystemText({ systemInstruction: 'S', text: '', images: [] }), 'S');
  assert.match(buildSystemText({ systemInstruction: 'S', text: '', images: [], responseSchema: { type: 'STRING' } }), /^S\n\n.*"type":"string"/s);
});

test('stripJsonFence removes a markdown fence only', () => {
  assert.equal(stripJsonFence('```json\n{"a":1}\n```'), '{"a":1}');
  assert.equal(stripJsonFence(' {"a":1} '), '{"a":1}');
});

test('the fake reader records requests and can fail', async () => {
  const fake = new FakeLocalModelReader((_r, i) => (i === 0 ? '{}' : new Error('x')));
  assert.deepEqual(await fake.read(request), { text: '{}', costUsd: 0.01 });
  await assert.rejects(fake.read(request));
  assert.equal(fake.requests.length, 2);
});

test('the child gets an allow-listed environment only, and a per-request budget overrides the reader cap', async () => {
  const runs: Array<{ args: readonly string[]; env?: NodeJS.ProcessEnv }> = [];
  const spawn: SpawnFn = (_c, args, spawnOptions) => {
    const child = Object.assign(new EventEmitter(), { stdout: new PassThrough(), stderr: new PassThrough(), stdin: new PassThrough(), kill: () => undefined });
    runs.push({ args, env: spawnOptions.env as NodeJS.ProcessEnv });
    child.stdin.on('data', () => undefined);
    child.stdin.on('end', () => {
      child.stdout.write(JSON.stringify({ type: 'result', result: 'ok', total_cost_usd: 0.01 }) + '\n');
      child.emit('close', 0);
    });
    return child as unknown as ChildProcess;
  };
  const env = { PATH: '/bin', HOME: '/home/x', DATABASE_URL: 'postgres://secret', LAYER2_SOURCE_DATABASE_URL: 'postgres://secret', DATA_SCRIPT_WRITER_DATABASE_URL: 'x', ANTHROPIC_API_KEY: 'k' };
  await new ClaudeCliReader(options(spawn, { env })).read({ ...request, maxBudgetUsd: 0.12 });
  assert.deepEqual(Object.keys(runs[0].env ?? {}).sort(), ['HOME', 'PATH']);
  assert.equal(runs[0].args[runs[0].args.indexOf('--max-budget-usd') + 1], '0.12');
});

test('a CLI budget stop or error result carries its cost on the error', async () => {
  const run = (result: Record<string, unknown>) =>
    new ClaudeCliReader(
      options(
        fakeSpawn((child) => {
          child.stdout.write(JSON.stringify({ type: 'result', ...result }) + '\n');
          child.emit('close', 1);
        }, []),
      ),
    ).read(request);
  await assert.rejects(run({ subtype: 'error_max_budget_usd' }), (e: LocalModelError) => e.kind === 'budget' && e.costUsd === 0.5);
  await assert.rejects(run({ is_error: true, total_cost_usd: 0.03 }), (e: LocalModelError) => e.kind === 'cli-error' && e.costUsd === 0.03);
});

test('a command line over the Windows limit is refused before spawning', { skip: process.platform !== 'win32' }, async () => {
  const runs: FakeRun[] = [];
  const reader = new ClaudeCliReader(options(fakeSpawn(() => undefined, runs)));
  await assert.rejects(reader.read({ ...request, systemInstruction: 'x'.repeat(31_000) }), (e: LocalModelError) => e.kind === 'too-long');
  assert.equal(runs.length, 0);
});
