import test from 'node:test';
import * as assert from 'node:assert';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

// Story 13.1 (AC 2, AD-63 Rule 5): only `event-group-writer.ts` writes `event_groups` or `events.group_id`. A source scan with comments
// stripped, not a full guarantee (it reads the common write shapes: a Drizzle write on either table, and raw SQL on either).
const SRC = resolve(process.cwd(), 'src');
const WRITER = join('lib', 'event-groups', 'event-group-writer.ts');

function productionFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    // `test-support` holds test-only helpers (fixtures and their clean-up delete the rows a test made); nothing there ships in a Lambda bundle.
    if (statSync(path).isDirectory()) return entry === 'generated' || entry === 'test-support' ? [] : productionFiles(path);
    return path.endsWith('.ts') && !path.endsWith('.test.ts') ? [path] : [];
  });
}

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

export function findGroupWrite(source: string): string | null {
  const code = stripComments(source);
  if (/\.(?:insert|update|delete)\(\s*eventGroups\b/.test(code)) return 'a Drizzle write on eventGroups';
  if (/\b(?:UPDATE|INSERT\s+INTO|DELETE\s+FROM)\s+(?:public\.)?"?event_groups\b/i.test(code)) return 'raw SQL on event_groups';
  if (/\bUPDATE\s+(?:public\.)?"?events\b[^;`]*\bgroup_id\b/i.test(code)) return 'raw SQL on events.group_id';
  for (const hit of code.matchAll(/\.(?:update|insert)\(\s*events\s*\)/g)) {
    const rest = code.slice(hit.index!, code.indexOf(';', hit.index!) === -1 ? undefined : code.indexOf(';', hit.index!));
    if (/\bgroupId\s*:/.test(rest)) return 'a Drizzle write of events.groupId';
  }
  return null;
}

test('only the group writer writes event_groups or events.group_id', () => {
  const offenders = productionFiles(SRC)
    .filter((file) => !file.endsWith(WRITER))
    .map((file) => ({ file: file.slice(SRC.length + 1), found: findGroupWrite(readFileSync(file, 'utf8')) }))
    .filter((entry) => entry.found !== null)
    .map((entry) => `${entry.file}: ${entry.found}`);
  assert.deepStrictEqual(offenders, []);
});

test('the writer itself is scanned and does write (the scan is not vacuous)', () => {
  assert.notStrictEqual(findGroupWrite(readFileSync(join(SRC, WRITER), 'utf8')), null);
});

test('negative control: each write shape is caught, a read and a comment are not', () => {
  assert.ok(findGroupWrite('await db.insert(eventGroups).values({ name: "x" });'));
  assert.ok(findGroupWrite('await tx.update(eventGroups).set({ name: "x" });'));
  assert.ok(findGroupWrite('await tx.delete(eventGroups);'));
  assert.ok(findGroupWrite('await tx.execute(sql`UPDATE event_groups SET name = 1`);'));
  assert.ok(findGroupWrite('await tx.execute(sql`UPDATE events SET group_id = NULL WHERE id = 1`);'));
  assert.ok(findGroupWrite('await tx.update(events).set({ groupId: null }).where(eq(events.id, id));'));
  assert.ok(findGroupWrite('await tx.update(events).set({\n  deletedAt: new Date(),\n  groupId: null,\n});'));
  assert.strictEqual(findGroupWrite('await tx.update(events).set({ deletedAt: new Date() }).where(eq(events.id, id));'), null);
  assert.strictEqual(findGroupWrite('const rows = await db.select().from(eventGroups);'), null);
  assert.strictEqual(findGroupWrite('// db.insert(eventGroups) is the writer only\n/* UPDATE event_groups */ const x = 1;'), null);
});

test('the detectors and the review read take their thresholds and source list from the domain constants, not literals', () => {
  const detect = stripComments(readFileSync(join(SRC, 'lib', 'event-groups', 'detect-event-groups.ts'), 'utf8'));
  const read = stripComments(readFileSync(join(SRC, 'lib', 'event-groups', 'read-event-groups.ts'), 'utf8'));
  assert.ok(!/>=\s*0\.\d+/.test(detect), 'no similarity literal in the detector SQL');
  assert.ok(!/addDays\([^)]*,\s*-?\d+\)/.test(detect), 'no day-window literal in the detector SQL');
  assert.ok(!/SERIES_CROSS_ACCOUNT|SERIES_CONTAINMENT/.test(read), 'the review source list is read from the domain');
  assert.ok(/EVENT_GROUP_CROSS_ACCOUNT_SIMILARITY_SAME_ORGANIZER/.test(detect));
});
