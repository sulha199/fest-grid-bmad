import test from 'node:test';
import * as assert from 'node:assert';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

// Story 15.4 AC 10 (AD-64 rule 1, AD-69 rule 5): a source-scan ratchet, in the style of `dedup-tier-single-derivation.ratchet.test.ts`.
// It pins that (1) `Query.discovery` reaches the database for events only through the one pipeline function, (2) the pipeline applies its
// steps (merge winner, Not interested, default visibility, time window) in that order, and (3) no file but the shared module builds the default
// visibility condition. A regex scan with comments stripped, not a full guarantee; the negative controls below show it can fail.
const SRC = resolve(process.cwd(), 'src');
const read = (relative: string) => readFileSync(join(SRC, relative), 'utf8');

function productionFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return entry === 'generated' ? [] : productionFiles(path);
    return path.endsWith('.ts') && !path.endsWith('.test.ts') ? [path] : [];
  });
}

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

/** The text of the `Query.discovery` resolver: from its key to the next sibling resolver. */
export function discoveryResolverBody(resolversSource: string): string | null {
  const start = resolversSource.indexOf('    discovery: async (');
  if (start === -1) return null;
  const end = resolversSource.slice(start).search(/\n {4}event: async \(|\n\} satisfies /);
  return stripComments(resolversSource.slice(start, end === -1 ? undefined : start + end));
}

/** Problems with the way the resolver reaches events: it must call the pipeline and never read an events-side table itself. */
export function resolverProblems(body: string | null): string[] {
  if (body === null) return ['Query.discovery has no inline resolver'];
  const problems: string[] = [];
  if (!/\breadDiscoveryPage\(/.test(body)) problems.push('does not call readDiscoveryPage');
  if (/\.from\(\s*(events|eventNotInterested|discoveryBuckets|schedules|posts)\b/.test(body)) problems.push('reads an events-side table itself');
  if (/\bdb\.execute\(/.test(body)) problems.push('runs a raw statement itself');
  return problems;
}

/** The pipeline's steps, in order: each marker must appear in `buildPipelineConditions` after the previous one. */
const PIPELINE_STEPS: [string, RegExp][] = [
  ['not interested', /notInterestedCondition\(args\.userId\)/],
  ['default visibility (past events out at once)', /buildEventListVisibilityConditions\(\{\s*hidePastEventsAfterDays:\s*0/],
  ['time window of the list date condition', /buildEventsQueryCondition\(\{\s*temporalFilter:/],
];

export function pipelineProblems(source: string): string[] {
  const code = stripComments(source);
  const problems: string[] = [];
  const fnStart = code.indexOf('export function buildPipelineConditions(');
  if (fnStart === -1) return ['buildPipelineConditions is missing'];
  const body = code.slice(fnStart, code.indexOf('export type PipelineConditions', fnStart));
  let cursor = 0;
  for (const [label, pattern] of PIPELINE_STEPS) {
    const match = pattern.exec(body.slice(cursor));
    if (!match) problems.push(`step missing or out of order in buildPipelineConditions: ${label}`);
    else cursor += match.index + match[0].length;
  }
  if (!/activeOnly\(events\)/.test(body)) problems.push('buildPipelineConditions does not apply activeOnly(events)');
  if (!/merged_into_event_id/.test(code) || !/function winnersOfIdsSql\(/.test(code)) problems.push('the merge-winner step (winnersOfIdsSql) is missing');
  if (!/min\(chain\.ord\)/.test(code)) problems.push('the duplicate step (first position wins) is missing');
  if (!/eventNotInterested/.test(code)) problems.push('the Not interested table is not read');
  const readFn = code.slice(code.indexOf('export async function readDiscoveryPage('));
  if (!/survivingIds\(/.test(readFn) || !/buildPipelineConditions\(/.test(readFn)) problems.push('readDiscoveryPage does not run the pipeline stages');
  return problems;
}

/** Files that build the default visibility condition: only the shared module may. */
export function visibilityBuilders(files: { path: string; source: string }[]): string[] {
  return files.filter((file) => /\bbuildDefaultEventVisibilityConditions\s*\(/.test(stripComments(file.source))).map((file) => file.path);
}

test('Query.discovery reaches events only through the one pipeline function', () => {
  assert.deepStrictEqual(resolverProblems(discoveryResolverBody(read('schema/resolver-modules/discovery.ts'))), []);
});

test('the pipeline applies merge winner, duplicates, Not interested, default visibility and the time window, in order', () => {
  assert.deepStrictEqual(pipelineProblems(read('lib/discovery/read-pipeline.ts')), []);
});

test('no file other than the shared visibility module builds the default visibility condition', () => {
  const files = productionFiles(SRC).map((path) => ({ path: path.slice(SRC.length + 1), source: readFileSync(path, 'utf8') }));
  assert.deepStrictEqual(visibilityBuilders(files), ['lib/events/event-list-conditions.ts']);
});

test('negative controls: the scans fail on a resolver that bypasses the pipeline, a pipeline with a step removed, and a second definition', () => {
  const resolver = discoveryResolverBody(read('schema/resolver-modules/discovery.ts'))!;
  assert.ok(resolverProblems(resolver.replace(/readDiscoveryPage\(/g, 'somethingElse(')).length > 0);
  assert.ok(resolverProblems(`${resolver}\nawait db.select().from(events);`).length > 0);
  assert.ok(resolverProblems(null).length > 0);

  const pipeline = read('lib/discovery/read-pipeline.ts');
  assert.ok(pipelineProblems(pipeline.replace(/notInterestedCondition\(args\.userId\)/, 'undefined')).length > 0, 'Not interested removed');
  assert.ok(pipelineProblems(pipeline.replace(/buildEventsQueryCondition\(\{\s*temporalFilter:/, 'somethingElse({ x:')).length > 0, 'window removed');
  assert.ok(pipelineProblems(pipeline.replace(/hidePastEventsAfterDays: 0, userId/, 'hidePastEventsAfterDays: 7, userId')).length > 0, 'past events kept');
  assert.ok(pipelineProblems(pipeline.replace(/min\(chain\.ord\)/, 'max(chain.ord)')).length > 0, 'duplicates step changed');
  assert.ok(pipelineProblems(pipeline.replace(/merged_into_event_id/g, 'merged')).length > 0, 'merge winner removed');
  assert.ok(pipelineProblems('').length > 0);

  const shared = { path: 'lib/events/event-list-conditions.ts', source: read('lib/events/event-list-conditions.ts') };
  assert.deepStrictEqual(visibilityBuilders([shared]), [shared.path]);
  assert.deepStrictEqual(visibilityBuilders([shared, { path: 'x.ts', source: 'const c = buildDefaultEventVisibilityConditions({ a });' }]), [shared.path, 'x.ts']);
  assert.deepStrictEqual(visibilityBuilders([{ path: 'y.ts', source: '// buildDefaultEventVisibilityConditions( in a comment' }]), []);
});
