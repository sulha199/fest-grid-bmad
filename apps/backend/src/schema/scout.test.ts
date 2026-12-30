import test from 'node:test';
import * as assert from 'node:assert';
import { createSchema, createYoga } from 'graphql-yoga';
import { resolvers } from './resolvers.js';
import * as fs from 'fs';
import * as path from 'path';
import { eq, inArray } from 'drizzle-orm';
import { db, enableQueryDebug, resetExecutedQueryCount, getExecutedQueryCount } from '../db/client.js';
import { users, scoutFilters, userLocations, featureInterests } from '@festgrid/database';

// Story 16.6: the four Scout filter fields, through yoga and the real database.
const schemaDir = path.resolve(process.cwd(), 'src/schema');
const typeDefs = fs.readdirSync(schemaDir).filter((f) => f.endsWith('.graphql')).map((f) => fs.readFileSync(path.join(schemaDir, f), 'utf8')).join('\n');
const schema = createSchema({ typeDefs, resolvers: resolvers as any });

let mockUser: any = null;
const yoga = createYoga({ schema, context: () => ({ user: mockUser }) as any, maskedErrors: false });

async function gql(query: string, variables?: Record<string, unknown>) {
  const res = await yoga.fetch('http://yoga/graphql', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables }),
  });
  return res.json() as Promise<any>;
}

const FILTER_FIELDS = `id position types categories keyword time notificationRequested createdAt updatedAt deletedAt
  location { kind radiusMeters locationPreferenceId label coordinates { lat lng } }`;
const LIST = `{ myScoutFilters { limit items { ${FILTER_FIELDS} } } }`;
const CREATE = `mutation($input: ScoutFilterInput!) { createScoutFilter(input: $input) { ${FILTER_FIELDS} } }`;
const UPDATE = `mutation($id: ID!, $input: ScoutFilterInput!) { updateScoutFilter(id: $id, input: $input) { ${FILTER_FIELDS} } }`;
const DELETE = `mutation($id: ID!, $action: SoftDeleteAction!) { deleteScoutFilter(id: $id, action: $action) { interestChange filter { ${FILTER_FIELDS} } } }`;

const BELL = `mutation($id: ID!, $requested: Boolean!) { setScoutFilterNotification(id: $id, requested: $requested) { interestChange filter { ${FILTER_FIELDS} } } }`;

const SECRET_KEYWORD = 'zzsecretkeywordzz';
const SECRET_LABEL = 'Secret Label Place 9137';

test('Scout filter resolvers (yoga + real database)', async (t) => {
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  const userIds: string[] = [];
  const originalCap = process.env.MAX_SCOUT_FILTERS_FREE_USER;
  const mk = async (label: string, role: 'user' | 'moderator' = 'user') => {
    const [u] = await db.insert(users).values({ email: `scout-gql-${label}-${suffix}@example.test`, role } as any).returning();
    userIds.push(u.id);
    return u;
  };
  t.after(async () => {
    mockUser = null;
    enableQueryDebug(false);
    if (originalCap === undefined) delete process.env.MAX_SCOUT_FILTERS_FREE_USER;
    else process.env.MAX_SCOUT_FILTERS_FREE_USER = originalCap;
    if (userIds.length > 0) await db.delete(users).where(inArray(users.id, userIds)); // scout_filters and user_locations go by ON DELETE CASCADE
  });
  process.env.MAX_SCOUT_FILTERS_FREE_USER = '3';

  const userA = await mk('a');
  const userB = await mk('b');
  const moderator = await mk('mod', 'moderator');
  const as = (u: any) => { mockUser = { userId: u.id, role: u.role }; };
  const rowsOf = async (userId: string) => db.select().from(scoutFilters).where(eq(scoutFilters.userId, userId));
  /** Filters and the bell entry together: deleting filters straight in the table would leave an entry that no bell explains. */
  const clear = async (userId: string) => { await db.delete(scoutFilters).where(eq(scoutFilters.userId, userId)); await db.delete(featureInterests).where(eq(featureInterests.userId, userId)); };
  const makeLocation = async (userId: string, name = 'Home', deletedAt: Date | null = null) => {
    const [loc] = await db.insert(userLocations).values({
      userId, name, latitude: -6.2, longitude: 106.8, radius: 5000, deletedAt,
      locationDetails: { coordinates: { latitude: -6.2, longitude: 106.8 }, formattedAddress: name, placeName: name, provider: 'GEOAPIFY' },
    } as any).returning();
    return loc;
  };
  const picked = { kind: 'PICKED_PLACE', radiusMeters: 5000, label: SECRET_LABEL, coordinates: { lat: -6.1234, lng: 106.5678 } };

  await t.test('signed out: UNAUTHENTICATED for all five fields, nothing written', async () => {
    mockUser = null;
    const before = (await db.select().from(scoutFilters)).length;
    for (const [q, v] of [[LIST, undefined], [CREATE, { input: { keyword: 'a' } }], [UPDATE, { id: '00000000-0000-4000-8000-000000000001', input: { keyword: 'a' } }], [DELETE, { id: '00000000-0000-4000-8000-000000000001', action: 'DELETE' }], [BELL, { id: '00000000-0000-4000-8000-000000000001', requested: true }]] as const) {
      const res = await gql(q, v as any);
      assert.strictEqual(res.errors?.[0]?.extensions?.code, 'UNAUTHENTICATED');
    }
    assert.strictEqual((await db.select().from(scoutFilters)).length, before);
  });

  await t.test('schema: no argument names a user, and the bell mutation exists and takes no user argument', async () => {
    const res = await gql(`{ __schema { queryType { fields { name args { name } } } mutationType { fields { name args { name } } } } }`);
    const fields = [...res.data.__schema.queryType.fields, ...res.data.__schema.mutationType.fields].filter((f: any) => /ScoutFilter/.test(f.name));
    assert.deepStrictEqual(fields.map((f: any) => f.name).sort(), ['createScoutFilter', 'deleteScoutFilter', 'myScoutFilters', 'setScoutFilterNotification', 'updateScoutFilter']);
    for (const f of fields) for (const a of f.args) assert.ok(!/user/i.test(a.name), `${f.name}.${a.name}`);
    assert.deepStrictEqual(fields.find((f: any) => f.name === 'setScoutFilterNotification').args.map((a: any) => a.name).sort(), ['id', 'requested']);
  });

  await t.test('an empty list is [] with the cap as limit; a moderator has limit null', async () => {
    as(userA);
    const res = await gql(LIST);
    assert.deepStrictEqual(res.data.myScoutFilters, { limit: 3, items: [] });
    as(moderator);
    assert.strictEqual((await gql(LIST)).data.myScoutFilters.limit, null);
  });

  await t.test('create each kind of location and none, then list them by position, and round-trip the values', async () => {
    as(userA);
    await clear(userA.id);
    const loc = await makeLocation(userA.id);
    const c1 = await gql(CREATE, { input: { types: ['MARKET', 'MARKET'], keyword: '  jazz  ', time: 'TODAY', location: { kind: 'CURRENT_POSITION', radiusMeters: 2000 } } });
    assert.deepStrictEqual(c1.errors, undefined);
    assert.deepStrictEqual(c1.data.createScoutFilter.types, ['MARKET'], 'repeats removed');
    assert.strictEqual(c1.data.createScoutFilter.keyword, 'jazz', 'trimmed');
    assert.strictEqual(c1.data.createScoutFilter.notificationRequested, false);
    assert.strictEqual(c1.data.createScoutFilter.position, 1);
    assert.deepStrictEqual(c1.data.createScoutFilter.location, { kind: 'CURRENT_POSITION', radiusMeters: 2000, locationPreferenceId: null, label: null, coordinates: null });
    const c2 = await gql(CREATE, { input: { categories: ['MUSIC'], location: { kind: 'SAVED_LOCATION', radiusMeters: 3000, locationPreferenceId: loc.id } } });
    assert.deepStrictEqual(c2.data.createScoutFilter.location, { kind: 'SAVED_LOCATION', radiusMeters: 3000, locationPreferenceId: loc.id, label: null, coordinates: null });
    const c3 = await gql(CREATE, { input: { location: picked } });
    assert.deepStrictEqual(c3.data.createScoutFilter.location, { kind: 'PICKED_PLACE', radiusMeters: 5000, locationPreferenceId: null, label: SECRET_LABEL, coordinates: { lat: -6.1234, lng: 106.5678 } });
    assert.deepStrictEqual([c1, c2, c3].map((c) => c.data.createScoutFilter.position), [1, 2, 3]);
    const list = await gql(LIST);
    assert.deepStrictEqual(list.data.myScoutFilters.items.map((i: any) => i.position), [1, 2, 3]);
    assert.deepStrictEqual(list.data.myScoutFilters.items[0], c1.data.createScoutFilter);
  });

  await t.test('the cap: the next create is SCOUT_FILTER_CAP_REACHED with numbers; a deleted filter frees a slot; a restore at the cap is refused', async () => {
    as(userA);
    const items = (await gql(LIST)).data.myScoutFilters.items;
    assert.strictEqual(items.length, 3);
    const refused = await gql(CREATE, { input: { keyword: SECRET_KEYWORD } });
    assert.strictEqual(refused.errors[0].extensions.code, 'SCOUT_FILTER_CAP_REACHED');
    assert.strictEqual(refused.errors[0].extensions.activeCount, 3);
    assert.strictEqual(refused.errors[0].extensions.cap, 3);
    assert.ok(!refused.errors[0].message.includes(SECRET_KEYWORD));
    assert.strictEqual((await rowsOf(userA.id)).length, 3, 'a refusal writes nothing');
    const del = await gql(DELETE, { id: items[0].id, action: 'DELETE' });
    assert.strictEqual(del.data.deleteScoutFilter.interestChange, 'UNCHANGED');
    assert.ok(typeof del.data.deleteScoutFilter.filter.deletedAt === 'string');
    const created = await gql(CREATE, { input: { keyword: 'again' } });
    assert.strictEqual(created.data.createScoutFilter.position, 4, 'highest + 1 with the deleted row counted');
    const restoreRefused = await gql(DELETE, { id: items[0].id, action: 'RESTORE' });
    assert.strictEqual(restoreRefused.errors[0].extensions.code, 'SCOUT_FILTER_CAP_REACHED');
    const stillDeleted = (await rowsOf(userA.id)).find((r) => r.id === items[0].id);
    assert.ok(stillDeleted?.deletedAt, 'the refused restore changed nothing');
  });

  await t.test('cap before the saved-location check: over the cap with a bad location gives the cap error', async () => {
    as(userA);
    const res = await gql(CREATE, { input: { location: { kind: 'SAVED_LOCATION', radiusMeters: 3000, locationPreferenceId: '00000000-0000-4000-8000-0000000000aa' } } });
    assert.strictEqual(res.errors[0].extensions.code, 'SCOUT_FILTER_CAP_REACHED');
  });

  await t.test('restore returns the filter to its place with its bell value (the entry follows it)', async () => {
    as(userA);
    await clear(userA.id);
    const created = (await gql(CREATE, { input: { keyword: 'restoreme' } })).data.createScoutFilter;
    // The bell is switched on through the API, the only way a user reaches it: the entry is made (CREATED), then follows delete and restore.
    const entryOf = async () => (await db.select().from(featureInterests).where(eq(featureInterests.userId, userA.id))).length;
    assert.strictEqual(await entryOf(), 0);
    const on = await gql(BELL, { id: created.id, requested: true });
    assert.strictEqual(on.data.setScoutFilterNotification.interestChange, 'CREATED');
    assert.strictEqual(await entryOf(), 1);
    const del = await gql(DELETE, { id: created.id, action: 'DELETE' });
    assert.strictEqual(del.data.deleteScoutFilter.interestChange, 'REMOVED', 'the deleted filter held the last bell');
    assert.strictEqual(await entryOf(), 0);
    assert.strictEqual(del.data.deleteScoutFilter.filter.position, created.position);
    assert.strictEqual(del.data.deleteScoutFilter.filter.notificationRequested, true);
    assert.strictEqual((await gql(LIST)).data.myScoutFilters.items.length, 0, 'a deleted filter is not listed');
    const res = await gql(DELETE, { id: created.id, action: 'RESTORE' });
    assert.strictEqual(res.data.deleteScoutFilter.filter.deletedAt, null);
    assert.strictEqual(res.data.deleteScoutFilter.filter.position, created.position);
    assert.strictEqual(res.data.deleteScoutFilter.filter.notificationRequested, true);
    assert.strictEqual(res.data.deleteScoutFilter.interestChange, 'CREATED');
    assert.strictEqual(await entryOf(), 1);
  });

  await t.test('DELETE twice and RESTORE of an active filter give INVALID_STATE_TRANSITION', async () => {
    as(userA);
    const [row] = await rowsOf(userA.id);
    const restoreActive = await gql(DELETE, { id: row.id, action: 'RESTORE' });
    assert.strictEqual(restoreActive.errors[0].extensions.code, 'INVALID_STATE_TRANSITION');
    await gql(DELETE, { id: row.id, action: 'DELETE' });
    const deleteTwice = await gql(DELETE, { id: row.id, action: 'DELETE' });
    assert.strictEqual(deleteTwice.errors[0].extensions.code, 'INVALID_STATE_TRANSITION');
    await gql(DELETE, { id: row.id, action: 'RESTORE' });
  });

  await t.test('update replaces all five parts, changes the kind without leaving old columns, and never touches position, bell, deletedAt or createdAt', async () => {
    as(userA);
    await clear(userA.id);
    const created = (await gql(CREATE, { input: { types: ['MARKET'], categories: ['MUSIC'], keyword: 'old', time: 'THIS_MONTH', location: picked } })).data.createScoutFilter;
    assert.strictEqual((await gql(BELL, { id: created.id, requested: true })).data.setScoutFilterNotification.interestChange, 'CREATED');
    const res = await gql(UPDATE, { id: created.id, input: { keyword: 'new', location: { kind: 'CURRENT_POSITION', radiusMeters: 1500 } } });
    assert.deepStrictEqual(res.errors, undefined);
    const f = res.data.updateScoutFilter;
    assert.deepStrictEqual([f.types, f.categories, f.keyword, f.time], [[], [], 'new', null], 'parts left out are emptied');
    assert.deepStrictEqual(f.location, { kind: 'CURRENT_POSITION', radiusMeters: 1500, locationPreferenceId: null, label: null, coordinates: null });
    assert.strictEqual(f.position, created.position);
    assert.strictEqual(f.createdAt, created.createdAt);
    assert.strictEqual(f.deletedAt, null);
    const [row] = await rowsOf(userA.id);
    assert.deepStrictEqual([row.placeLabel, row.latitude, row.longitude, row.savedLocationId], [null, null, null, null]);
    assert.strictEqual(row.notificationRequested, true, 'the bell is not touched');
    assert.strictEqual((await db.select().from(featureInterests).where(eq(featureInterests.userId, userA.id))).length, 1, 'nor is the entry');
    assert.ok(row.updatedAt.getTime() >= new Date(created.updatedAt).getTime());
    // every kind to every other kind, so the CHECK is exercised by real writes
    const loc = await makeLocation(userA.id, 'Work');
    for (const location of [picked, { kind: 'SAVED_LOCATION', radiusMeters: 3000, locationPreferenceId: loc.id }, { kind: 'CURRENT_POSITION', radiusMeters: 1000 }, null, picked]) {
      const r = await gql(UPDATE, { id: created.id, input: { keyword: 'k', location } });
      assert.deepStrictEqual(r.errors, undefined, JSON.stringify(location));
      assert.strictEqual(r.data.updateScoutFilter.location?.kind ?? null, (location as any)?.kind ?? null);
    }
  });

  await t.test('update of a deleted filter, an unknown id and another user\'s id are all NOT_FOUND and write nothing', async () => {
    as(userA);
    const [row] = await rowsOf(userA.id);
    await gql(DELETE, { id: row.id, action: 'DELETE' });
    const deleted = await gql(UPDATE, { id: row.id, input: { keyword: SECRET_KEYWORD } });
    assert.strictEqual(deleted.errors[0].extensions.code, 'NOT_FOUND');
    await gql(DELETE, { id: row.id, action: 'RESTORE' });
    const unknown = await gql(UPDATE, { id: '00000000-0000-4000-8000-0000000000bb', input: { keyword: SECRET_KEYWORD } });
    as(userB);
    const foreign = await gql(UPDATE, { id: row.id, input: { keyword: SECRET_KEYWORD } });
    assert.strictEqual(unknown.errors[0].extensions.code, 'NOT_FOUND');
    assert.strictEqual(foreign.errors[0].extensions.code, 'NOT_FOUND');
    assert.deepStrictEqual(unknown.errors[0].message, foreign.errors[0].message, 'an unknown id and a foreign id are indistinguishable');
    assert.notStrictEqual((await rowsOf(userA.id))[0].keyword, SECRET_KEYWORD);
  });

  await t.test('two users cannot read, change, delete or restore each other\'s filters', async () => {
    as(userA);
    const [mine] = await rowsOf(userA.id);
    as(userB);
    assert.deepStrictEqual((await gql(LIST)).data.myScoutFilters.items, []);
    for (const action of ['DELETE', 'RESTORE']) {
      const r = await gql(DELETE, { id: mine.id, action });
      assert.strictEqual(r.errors[0].extensions.code, 'NOT_FOUND', action);
    }
    const after = (await rowsOf(userA.id)).find((r) => r.id === mine.id);
    assert.strictEqual(after?.deletedAt, null);
    // deleted foreign filter cannot be restored by the other user either
    await db.update(scoutFilters).set({ deletedAt: new Date() }).where(eq(scoutFilters.id, mine.id));
    const restore = await gql(DELETE, { id: mine.id, action: 'RESTORE' });
    assert.strictEqual(restore.errors[0].extensions.code, 'NOT_FOUND');
    assert.ok((await rowsOf(userA.id)).find((r) => r.id === mine.id)?.deletedAt, 'still deleted');
    await db.update(scoutFilters).set({ deletedAt: null }).where(eq(scoutFilters.id, mine.id));
  });

  await t.test('validation: each issue gives BAD_USER_INPUT with issues, before any write, and echoes nothing', async () => {
    as(userB);
    await clear(userB.id);
    const cases: Array<[string, any, string]> = [
      ['empty arrays', { types: [] }, 'EMPTY_FILTER'],
      ['whitespace keyword', { keyword: '   ' }, 'EMPTY_FILTER'],
      ['hash only', { keyword: '#' }, 'KEYWORD_INVALID'],
      ['percent only', { keyword: '%' }, 'KEYWORD_INVALID'],
      ['too long', { keyword: 'a'.repeat(101) }, 'KEYWORD_TOO_LONG'],
      ['radius low', { location: { kind: 'CURRENT_POSITION', radiusMeters: 999 } }, 'RADIUS_OUT_OF_RANGE'],
      ['radius high', { location: { kind: 'CURRENT_POSITION', radiusMeters: 50001 } }, 'RADIUS_OUT_OF_RANGE'],
      ['empty label', { location: { kind: 'PICKED_PLACE', radiusMeters: 2000, label: '  ', coordinates: { lat: 1, lng: 1 } } }, 'PLACE_INVALID'],
      ['long label', { location: { kind: 'PICKED_PLACE', radiusMeters: 2000, label: 'x'.repeat(201), coordinates: { lat: 1, lng: 1 } } }, 'PLACE_INVALID'],
      ['latitude 91', { location: { kind: 'PICKED_PLACE', radiusMeters: 2000, label: SECRET_LABEL, coordinates: { lat: 91.5, lng: 1 } } }, 'PLACE_INVALID'],
      ['saved without id', { location: { kind: 'SAVED_LOCATION', radiusMeters: 2000 } }, 'LOCATION_SHAPE_INVALID'],
      ['saved with empty id', { location: { kind: 'SAVED_LOCATION', radiusMeters: 2000, locationPreferenceId: '' } }, 'LOCATION_SHAPE_INVALID'],
      ['picked with an id', { location: { kind: 'PICKED_PLACE', radiusMeters: 2000, label: SECRET_LABEL, coordinates: { lat: 1, lng: 1 }, locationPreferenceId: '00000000-0000-4000-8000-0000000000cc' } }, 'LOCATION_SHAPE_INVALID'],
      ['current position with coordinates', { location: { kind: 'CURRENT_POSITION', radiusMeters: 2000, coordinates: { lat: 1, lng: 1 } } }, 'LOCATION_SHAPE_INVALID'],
    ];
    const logged: string[] = [];
    const originalError = console.error;
    console.error = (...a: unknown[]) => { logged.push(a.map(String).join(' ')); };
    try {
      for (const [name, input, issue] of cases) {
        for (const [q, v] of [[CREATE, { input }], [UPDATE, { id: '00000000-0000-4000-8000-0000000000dd', input }]] as const) {
          const res = await gql(q, v as any);
          assert.strictEqual(res.errors[0].extensions.code, 'BAD_USER_INPUT', name);
          assert.ok(res.errors[0].extensions.issues.includes(issue), `${name}: ${JSON.stringify(res.errors[0].extensions.issues)}`);
          const text = JSON.stringify(res.errors);
          for (const secret of [SECRET_KEYWORD, SECRET_LABEL, '91.5']) assert.ok(!text.includes(secret), `${name} echoes ${secret}`);
        }
      }
    } finally {
      console.error = originalError;
    }
    assert.strictEqual((await rowsOf(userB.id)).length, 0, 'no refusal wrote a row');
    assert.ok(!logged.join(' ').includes(SECRET_LABEL));
  });

  await t.test('an unknown enum value is a GraphQL validation error and writes nothing', async () => {
    as(userB);
    for (const input of [{ types: ['NOT_A_TYPE'] }, { categories: ['NOT_A_CATEGORY'] }, { time: 'NEXT_YEAR' }, { location: { kind: 'WORLD', radiusMeters: 2000 } }]) {
      const res = await gql(CREATE, { input });
      assert.ok(res.errors?.length > 0 && !res.errors[0].extensions?.code?.startsWith?.('SCOUT'), JSON.stringify(res.errors));
      assert.strictEqual(res.data, undefined);
    }
    assert.strictEqual((await rowsOf(userB.id)).length, 0);
  });

  await t.test('saved location: another user\'s, a deleted and an unknown id give NOT_FOUND + LOCATION_NOT_FOUND, on create and update', async () => {
    as(userB);
    await clear(userB.id);
    const foreignLoc = await makeLocation(userA.id, 'Foreign');
    const deletedLoc = await makeLocation(userB.id, 'Deleted', new Date());
    const base = (await gql(CREATE, { input: { keyword: 'base' } })).data.createScoutFilter;
    for (const id of [foreignLoc.id, deletedLoc.id, '00000000-0000-4000-8000-0000000000ee']) {
      const input = { location: { kind: 'SAVED_LOCATION', radiusMeters: 3000, locationPreferenceId: id } };
      for (const [q, v] of [[CREATE, { input }], [UPDATE, { id: base.id, input }]] as const) {
        const res = await gql(q, v as any);
        assert.strictEqual(res.errors[0].extensions.code, 'NOT_FOUND');
        assert.deepStrictEqual(res.errors[0].extensions.issues, ['LOCATION_NOT_FOUND']);
        assert.ok(!res.errors[0].message.includes(id));
      }
    }
    assert.strictEqual((await rowsOf(userB.id)).length, 1, 'nothing was written');
    assert.strictEqual((await rowsOf(userB.id))[0].keyword, 'base');
  });

  await t.test('a saved location that is later soft-deleted, restored or hard-deleted: the filter stays', async () => {
    as(userB);
    await clear(userB.id);
    const loc = await makeLocation(userB.id, 'Later');
    const f = (await gql(CREATE, { input: { location: { kind: 'SAVED_LOCATION', radiusMeters: 4000, locationPreferenceId: loc.id } } })).data.createScoutFilter;
    const readLocation = async () => (await gql(LIST)).data.myScoutFilters.items.find((i: any) => i.id === f.id).location;
    assert.strictEqual((await readLocation()).locationPreferenceId, loc.id);
    await db.update(userLocations).set({ deletedAt: new Date() }).where(eq(userLocations.id, loc.id));
    assert.deepStrictEqual(await readLocation(), { kind: 'SAVED_LOCATION', radiusMeters: 4000, locationPreferenceId: null, label: null, coordinates: null });
    assert.strictEqual((await rowsOf(userB.id))[0].savedLocationId, loc.id, 'the column keeps the id of a soft-deleted location');
    // delete and restore of the filter still work, and return null for the location
    const del = await gql(DELETE, { id: f.id, action: 'DELETE' });
    assert.strictEqual(del.data.deleteScoutFilter.filter.location.locationPreferenceId, null);
    const res = await gql(DELETE, { id: f.id, action: 'RESTORE' });
    assert.strictEqual(res.data.deleteScoutFilter.filter.location.locationPreferenceId, null);
    await db.update(userLocations).set({ deletedAt: null }).where(eq(userLocations.id, loc.id));
    assert.strictEqual((await readLocation()).locationPreferenceId, loc.id, 'restoring the location restores the filter\'s place');
    await db.delete(userLocations).where(eq(userLocations.id, loc.id));
    assert.deepStrictEqual(await readLocation(), { kind: 'SAVED_LOCATION', radiusMeters: 4000, locationPreferenceId: null, label: null, coordinates: null });
  });

  await t.test('a moderator is never capped; a lowered cap keeps existing filters and refuses create and restore only', async () => {
    as(moderator);
    for (let i = 0; i < 5; i += 1) {
      const r = await gql(CREATE, { input: { keyword: `mod${i}` } });
      assert.deepStrictEqual(r.errors, undefined);
    }
    assert.strictEqual((await gql(LIST)).data.myScoutFilters.items.length, 5);
    as(userA);
    await clear(userA.id);
    for (let i = 0; i < 3; i += 1) await gql(CREATE, { input: { keyword: `u${i}` } });
    process.env.MAX_SCOUT_FILTERS_FREE_USER = '1';
    try {
      const list = (await gql(LIST)).data.myScoutFilters;
      assert.strictEqual(list.limit, 1);
      assert.strictEqual(list.items.length, 3, 'existing filters stay');
      const edit = await gql(UPDATE, { id: list.items[0].id, input: { keyword: 'edited' } });
      assert.deepStrictEqual(edit.errors, undefined, 'a user over a lowered cap may still edit');
      const create = await gql(CREATE, { input: { keyword: 'x' } });
      assert.deepStrictEqual([create.errors[0].extensions.activeCount, create.errors[0].extensions.cap], [3, 1]);
      await gql(DELETE, { id: list.items[1].id, action: 'DELETE' });
      const restore = await gql(DELETE, { id: list.items[1].id, action: 'RESTORE' });
      assert.strictEqual(restore.errors[0].extensions.code, 'SCOUT_FILTER_CAP_REACHED');
    } finally {
      process.env.MAX_SCOUT_FILTERS_FREE_USER = '3';
    }
  });

  await t.test('query counts: the list is one statement; create, update, delete and restore run the same statements every time (no Promise.all fan-out)', async () => {
    as(userA);
    await clear(userA.id);
    const countOf = async (fn: () => Promise<any>) => {
      resetExecutedQueryCount();
      const res = await fn();
      assert.strictEqual(res.errors, undefined);
      return getExecutedQueryCount();
    };
    enableQueryDebug(true);
    try {
      assert.strictEqual(await countOf(() => gql(LIST)), 1);
      const loc = await makeLocation(userA.id, 'Counted');
      const saved = { location: { kind: 'SAVED_LOCATION', radiusMeters: 3000, locationPreferenceId: loc.id } };
      const created: string[] = [];
      const createCounts: number[] = [];
      for (const input of [{ keyword: 'n1' }, saved]) {
        let id = '';
        createCounts.push(await countOf(async () => { const r = await gql(CREATE, { input }); id = r.data?.createScoutFilter?.id; return r; }));
        created.push(id);
      }
      // BEGIN, lock, cap count, [saved-location check], position, insert, COMMIT (the debug counter counts BEGIN and COMMIT)
      assert.deepStrictEqual(createCounts, [6, 7], 'create: BEGIN + lock + cap + position + insert + COMMIT (+ the saved location check)');
      const again = await countOf(() => gql(CREATE, { input: { keyword: 'n3' } }));
      assert.strictEqual(again, createCounts[0], 'the same input runs the same statements every time');
      assert.strictEqual(await countOf(() => gql(UPDATE, { id: created[0], input: { keyword: 'u' } })), 1, 'update: the one UPDATE');
      assert.strictEqual(await countOf(() => gql(UPDATE, { id: created[0], input: saved })), 2, 'update with a saved location: the check + the UPDATE');
      assert.strictEqual(await countOf(() => gql(DELETE, { id: created[0], action: 'DELETE' })), 7, 'delete: BEGIN + lock + read + UPDATE + sync (exists + entry write) + COMMIT');
      assert.strictEqual(await countOf(() => gql(DELETE, { id: created[0], action: 'RESTORE' })), 8, 'restore: BEGIN + lock + read + cap count + UPDATE + sync (exists + entry write) + COMMIT');
    } finally {
      enableQueryDebug(false);
    }
  });

  await t.test('an id that is not a UUID is NOT_FOUND (a location id: NOT_FOUND + LOCATION_NOT_FOUND) on all three arguments; the update, delete and restore ids run no statement at all (the create location id is checked inside its transaction, after the cap), and nothing is written', async () => {
    as(userA);
    await clear(userA.id);
    const base = (await gql(CREATE, { input: { keyword: 'base' } })).data.createScoutFilter;
    const bad = 'abc';
    const noStatements = async (q: string, v: Record<string, unknown>) => {
      enableQueryDebug(true);
      try {
        resetExecutedQueryCount();
        const res = await gql(q, v);
        return { res, count: getExecutedQueryCount() };
      } finally {
        enableQueryDebug(false);
      }
    };
    const upd = await noStatements(UPDATE, { id: bad, input: { keyword: SECRET_KEYWORD } });
    assert.strictEqual(upd.res.errors[0].extensions.code, 'NOT_FOUND');
    assert.strictEqual(upd.count, 0, 'update: no statement');
    for (const action of ['DELETE', 'RESTORE']) {
      const del = await noStatements(DELETE, { id: bad, action });
      assert.strictEqual(del.res.errors[0].extensions.code, 'NOT_FOUND', action);
      assert.strictEqual(del.count, 0, `${action}: no statement`);
    }
    const input = { location: { kind: 'SAVED_LOCATION', radiusMeters: 3000, locationPreferenceId: bad } };
    for (const [q, v] of [[CREATE, { input }], [UPDATE, { id: base.id, input }]] as const) {
      const res = await gql(q, v as any);
      assert.strictEqual(res.errors[0].extensions.code, 'NOT_FOUND');
      assert.deepStrictEqual(res.errors[0].extensions.issues, ['LOCATION_NOT_FOUND']);
      assert.ok(!res.errors[0].message.includes(bad) && !JSON.stringify(res.errors).includes('22P02') && !JSON.stringify(res.errors).includes('invalid input syntax'));
    }
    const rows = await rowsOf(userA.id);
    assert.strictEqual(rows.length, 1, 'a refused create writes nothing, and its transaction is not left aborted');
    assert.strictEqual(rows[0].keyword, 'base');
    assert.strictEqual((await gql(CREATE, { input: { keyword: 'after' } })).errors, undefined, 'the connection still works');
  });

  await t.test('a NUL (U+0000) in the keyword or the place label is refused before any statement (KEYWORD_INVALID / PLACE_INVALID) and writes nothing', async () => {
    as(userA);
    await clear(userA.id);
    const base = (await gql(CREATE, { input: { keyword: 'base' } })).data.createScoutFilter;
    const nulKeyword = { keyword: `a\u0000${SECRET_KEYWORD}` };
    const nulLabel = { location: { ...picked, label: `x\u0000${SECRET_LABEL}` } };
    enableQueryDebug(true);
    try {
      for (const [q, v, issue] of [
        [CREATE, { input: nulKeyword }, 'KEYWORD_INVALID'],
        [CREATE, { input: nulLabel }, 'PLACE_INVALID'],
        [UPDATE, { id: base.id, input: nulKeyword }, 'KEYWORD_INVALID'],
        [UPDATE, { id: base.id, input: nulLabel }, 'PLACE_INVALID'],
      ] as const) {
        resetExecutedQueryCount();
        const res = await gql(q, v as any);
        assert.strictEqual(res.errors[0].extensions.code, 'BAD_USER_INPUT');
        assert.ok(res.errors[0].extensions.issues.includes(issue), issue);
        assert.strictEqual(getExecutedQueryCount(), 0, 'no statement');
        assert.ok(!JSON.stringify(res.errors).includes(SECRET_KEYWORD) && !JSON.stringify(res.errors).includes(SECRET_LABEL));
      }
    } finally {
      enableQueryDebug(false);
    }
    const rows = await rowsOf(userA.id);
    assert.deepStrictEqual(rows.map((r) => r.keyword), ['base'], 'nothing written, the existing row is unchanged');
  });

  await t.test('a user row that is gone: create, delete and restore answer UNAUTHENTICATED with a fixed sentence and write nothing', async () => {
    const ghost = await mk('ghost');
    const [mine] = [(await db.insert(scoutFilters).values({ userId: ghost.id, position: 1, keyword: 'g' }).returning())[0]];
    as(ghost);
    // The session is valid but the user row is gone (the filter row went with it by cascade; its old id is still a well-formed one).
    await db.delete(users).where(eq(users.id, ghost.id));
    const calls: Array<[string, Record<string, unknown>]> = [[CREATE, { input: { keyword: SECRET_KEYWORD } }], [DELETE, { id: mine.id, action: 'DELETE' }], [DELETE, { id: mine.id, action: 'RESTORE' }]];
    for (const [q, v] of calls) {
      const res = await gql(q, v);
      assert.strictEqual(res.errors[0].extensions.code, 'UNAUTHENTICATED');
      assert.ok(!res.errors[0].message.includes(SECRET_KEYWORD) && !res.errors[0].message.includes(mine.id));
    }
    assert.strictEqual((await rowsOf(ghost.id)).length, 0);
  });

  await t.test('refusal messages and logs never hold the sent keyword, label or coordinates', async () => {
    as(userA);
    await clear(userA.id);
    for (let i = 0; i < 3; i += 1) await gql(CREATE, { input: { keyword: `fill${i}` } }); // at the cap, so the first refusal below is the cap error
    const logged: string[] = [];
    const originalError = console.error;
    const originalLog = console.log;
    console.error = (...a: unknown[]) => { logged.push(a.map(String).join(' ')); };
    console.log = (...a: unknown[]) => { logged.push(a.map(String).join(' ')); };
    const refusals: any[] = [];
    try {
      const inputs = [
        { keyword: SECRET_KEYWORD, location: picked }, // at the cap for userA: SCOUT_FILTER_CAP_REACHED
        { keyword: SECRET_KEYWORD, location: { ...picked, radiusMeters: 1 } }, // BAD_USER_INPUT
      ];
      for (const input of inputs) refusals.push(await gql(CREATE, { input }));
      refusals.push(await gql(UPDATE, { id: '00000000-0000-4000-8000-0000000000ff', input: { keyword: SECRET_KEYWORD, location: picked } }));
      refusals.push(await gql(DELETE, { id: '00000000-0000-4000-8000-0000000000ff', action: 'DELETE' }));
    } finally {
      console.error = originalError;
      console.log = originalLog;
    }
    const text = JSON.stringify(refusals) + logged.join(' ');
    for (const secret of [SECRET_KEYWORD, SECRET_LABEL, '-6.1234', '106.5678']) assert.ok(!text.includes(secret), `leaked ${secret}`);
    assert.ok(refusals.every((r) => r.errors?.length > 0));
  });
});
