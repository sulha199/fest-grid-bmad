import test from 'node:test';
import * as assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

// Every moderator workflow runs in the one GitHub environment `moderation` (owner, 2026-12-29), so the environment no
// longer keeps a read-only job away from a write credential or a vendor token. What does is that a job names only the
// secrets it needs: GitHub hands a job no other. This pins the list per job. Adding a secret to a job is a decision
// made here, in review. Must run with `apps/backend` as the working directory, like the other source-scan tests.

const WORKFLOWS = join(resolve(process.cwd(), '..', '..'), '.github', 'workflows');

const EXPECTED: Record<string, Record<string, string[]>> = {
  'moderation-bridge.yml': {
    read: ['MODERATION_READONLY_DATABASE_URL'],
    apply: ['GEOAPIFY_API_KEY', 'MODERATION_APPLY_DATABASE_URL'],
    reextract: ['APIFY_API_TOKEN', 'BRIGHTDATA_API_TOKEN', 'GEOAPIFY_API_KEY', 'REEXTRACT_DATABASE_URL', 'REEXTRACT_SEAL_SECRET'],
  },
  'dedup-review-export.yml': { export: ['DEDUP_REVIEW_READONLY_DATABASE_URL'] },
  'dedup-review-apply.yml': {
    inputs: [],
    validate: ['DEDUP_REVIEW_READONLY_DATABASE_URL'],
    apply: ['DEDUP_REVIEW_APPLY_DATABASE_URL'],
  },
};

/** Everything before `jobs:` and the text of each top-level job, comment lines dropped. */
function split(text: string): { head: string; jobs: Record<string, string> } {
  const lines = text.split(/\r?\n/).filter((line) => !line.trimStart().startsWith('#'));
  const start = lines.findIndex((line) => /^jobs:\s*$/.test(line));
  const jobs: Record<string, string> = {};
  let current = '';
  for (const line of lines.slice(start + 1)) {
    const header = /^ {2}([A-Za-z][\w-]*):\s*$/.exec(line);
    if (header) current = header[1];
    else if (current) jobs[current] = `${jobs[current] ?? ''}${line}\n`;
  }
  return { head: lines.slice(0, start).join('\n'), jobs };
}

test('moderator workflows: one environment, and each job names only its own secrets', () => {
  for (const [file, expected] of Object.entries(EXPECTED)) {
    const { head, jobs } = split(readFileSync(join(WORKFLOWS, file), 'utf8'));
    assert.deepStrictEqual(Object.keys(jobs), Object.keys(expected), `${file}: the jobs`);
    assert.ok(!head.includes('secrets'), `${file}: no secret above the jobs, where every job would get it`);
    for (const [name, body] of Object.entries(jobs)) {
      // Any other use of the `secrets` context (`secrets: inherit`, `toJSON(secrets)`, `secrets['X']`) fails here.
      assert.strictEqual([...body.matchAll(/\bsecrets\b/g)].length, [...body.matchAll(/\bsecrets\.[A-Z_]+/g)].length, `${file} ${name}: secrets only by name`);
      const named = [...new Set([...body.matchAll(/\bsecrets\.([A-Z_]+)/g)].map((m) => m[1]))].sort();
      assert.deepStrictEqual(named, expected[name], `${file} ${name}: its secrets`);
      const environments = [...body.matchAll(/^\s*environment:\s*(.*)$/gm)].map((m) => m[1].trim());
      assert.deepStrictEqual(environments, expected[name].length ? ['moderation'] : [], `${file} ${name}: its environment`);
    }
  }
});
