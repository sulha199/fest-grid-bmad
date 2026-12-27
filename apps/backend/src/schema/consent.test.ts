import test from 'node:test';
import * as assert from 'node:assert';
import { createSchema, createYoga } from 'graphql-yoga';
import * as fs from 'fs';
import * as path from 'path';
import { eq, inArray } from 'drizzle-orm';
import { users, events, userConsents, userSettings, userDiscoveryState, discoveryBuckets, favorites } from '@festgrid/database';
import { CURRENT_LEGAL_VERSION, evaluateConsentStatus } from '@festgrid/domain/consent';
import { resolvers } from './resolvers.js';
import { db, enableQueryDebug, resetExecutedQueryCount, getExecutedQueryCount } from '../db/client.js';
import { snapshotUserSettingsUserIds, deleteUserSettingsCreatedSince } from '../lib/test-support/user-settings-cleanup.js';
import { snapshotUserConsentIds, deleteUserConsentsCreatedSince } from '../lib/test-support/user-consents-cleanup.js';
import { recordTermsAcceptance } from '../lib/consent/consent-store.js';
import { setConsentFailureForTest } from '../lib/consent/accept-consent.js';
import { setPersonalizationFailureForTest } from '../lib/discovery/index.js';
import { selectDueFrequentUsers } from '../lib/discovery/daily-user-rebuild.js';
import { setAnonymousBucketQueryForTest } from '../lib/discovery/index.js';

// Story 17.1 (AD-76, AD-68): Query.myConsentStatus, Mutation.acceptConsent and the consent rule of updateUserSettings, on the real test database through
// the real Yoga harness. `context.now` is pinned (testing.md "Time in Tests"); every row a test makes goes with its user (the foreign keys cascade).

const schemaDir = path.resolve(process.cwd(), 'src/schema');
const typeDefs = fs.readdirSync(schemaDir).filter((f) => f.endsWith('.graphql'))
  .map((f) => fs.readFileSync(path.join(schemaDir, f), 'utf8')).join('\n');
const schema = createSchema({ typeDefs: `${typeDefs}\ntype Query { health: Boolean }`, resolvers: resolvers as any });

let mockUser: { userId: string; role: string } | null = null;
let mockNow: Date | null = null;
const yoga = createYoga({ schema, context: () => ({ user: mockUser, now: mockNow ?? undefined, clientIp: { address: null, source: 'none' } }) as any });

async function gql(query: string, variables: Record<string, unknown> = {}) {
  const response = await yoga.fetch('http://yoga/graphql', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables }),
  });
  return response.json() as Promise<any>;
}

const STATUS = `query { myConsentStatus { legalVersion termsAccepted personalizationConsented } }`;
const ACCEPT = `mutation A($input: AcceptConsentInput!) { acceptConsent(input: $input) { legalVersion termsAccepted personalizationConsented } }`;
const SET = `mutation S($input: UpdateUserSettingsInput!) { updateUserSettings(input: $input) { personalizationEnabled keepViewHistory pushNotificationsEnabled } }`;
const MY = `query { mySettings { personalizationEnabled } }`;
const DISCOVER = `query D($input: DiscoveryInput!) { discovery(input: $input, limit: 50) { discovery { ids stale source } } }`;
const FAVORITE = `mutation F($id: ID!) { toggleFavorite(eventId: $id) { isFavorited } }`;

const NOW = new Date('2036-06-10T05:00:00Z');
const LATER = new Date('2036-06-10T06:00:00Z');
const V = CURRENT_LEGAL_VERSION;

test('Consent record API (Story 17.1)', async (t) => {
  const settingsBefore = await snapshotUserSettingsUserIds();
  const consentsBefore = await snapshotUserConsentIds();
  const createdUserIds: string[] = [];
  const envBefore = process.env.DISCOVERY_PERSONALIZATION_ENABLED;
  process.env.DISCOVERY_PERSONALIZATION_ENABLED = 'true';
  const [event] = await db.insert(events).values({ eventName: 'consent-17-1 event', location: 'Test City' }).returning();
  setAnonymousBucketQueryForTest(async () => null);

  async function makeUser(label: string) {
    const [user] = await db.insert(users).values({ email: `consent-171-${label}-${Math.random()}@example.com`, name: `C ${label}`, role: 'user' }).returning();
    createdUserIds.push(user.id);
    return user.id;
  }
  const rowsOf = (userId: string) => db.select().from(userConsents).where(eq(userConsents.userId, userId));
  const settingOf = async (userId: string) => (await db.select().from(userSettings).where(eq(userSettings.userId, userId)))[0];
  const stateOf = async (userId: string) => (await db.select().from(userDiscoveryState).where(eq(userDiscoveryState.userId, userId)))[0];
  const bucketOf = async (userId: string) => (await db.select().from(discoveryBuckets).where(eq(discoveryBuckets.userId, userId)))[0];
  const as = (userId: string) => { mockUser = { userId, role: 'user' }; mockNow = NOW; };
  const accept = (input: Record<string, unknown>) => gql(ACCEPT, { input: { legalVersion: V, ...input } });

  t.after(async () => {
    mockUser = null;
    mockNow = null;
    setConsentFailureForTest(null);
    setPersonalizationFailureForTest(null);
    setAnonymousBucketQueryForTest(null);
    enableQueryDebug(false);
    if (envBefore === undefined) delete process.env.DISCOVERY_PERSONALIZATION_ENABLED;
    else process.env.DISCOVERY_PERSONALIZATION_ENABLED = envBefore;
    await db.delete(favorites).where(inArray(favorites.userId, createdUserIds));
    await db.delete(discoveryBuckets).where(inArray(discoveryBuckets.userId, createdUserIds));
    await db.delete(userDiscoveryState).where(inArray(userDiscoveryState.userId, createdUserIds));
    await db.delete(events).where(eq(events.id, event.id));
    await deleteUserConsentsCreatedSince(consentsBefore);
    await deleteUserSettingsCreatedSince(settingsBefore);
    await db.delete(users).where(inArray(users.id, createdUserIds));
  });

  await t.test('signed out: UNAUTHENTICATED for both fields, with zero statements', async () => {
    mockUser = null;
    enableQueryDebug(true);
    resetExecutedQueryCount();
    const status = await gql(STATUS);
    const accepted = await accept({});
    const counted = getExecutedQueryCount();
    enableQueryDebug(false);
    assert.strictEqual(status.errors[0].extensions.code, 'UNAUTHENTICATED');
    assert.strictEqual(accepted.errors[0].extensions.code, 'UNAUTHENTICATED');
    assert.strictEqual(counted, 0);
  });

  await t.test('status: no row reads false and false with the current version; one statement; another user\'s rows never count', async () => {
    const me = await makeUser('status');
    const other = await makeUser('status-other');
    await db.insert(userConsents).values([{ userId: other, kind: 'TERMS', legalVersion: V }, { userId: other, kind: 'PERSONALIZATION', legalVersion: V }]);
    as(me);
    enableQueryDebug(true);
    resetExecutedQueryCount();
    const result = await gql(STATUS);
    const counted = getExecutedQueryCount();
    enableQueryDebug(false);
    assert.deepStrictEqual(result.data.myConsentStatus, { legalVersion: V, termsAccepted: false, personalizationConsented: false });
    // One SELECT of `user_consents` (the read needs no transaction and creates no row).
    assert.strictEqual(counted, 1);
    assert.strictEqual(await settingOf(me), undefined, 'a status read creates no settings row');
  });

  await t.test('status: a TERMS row of a lower version is false, a withdrawn PERSONALIZATION row is false, active rows are true', async () => {
    const me = await makeUser('status-rows');
    as(me);
    // A lower version than the current one cannot be stored while the constant is 1, so the rule is checked on the pure function with a higher current version.
    const oldRow = { kind: 'TERMS' as const, legalVersion: V, acceptedAt: NOW, withdrawnAt: null };
    assert.strictEqual(evaluateConsentStatus({ rows: [oldRow], currentVersion: V + 1 }).termsAccepted, false, 'an older version is not enough');
    assert.strictEqual(evaluateConsentStatus({ rows: [oldRow], currentVersion: V }).termsAccepted, true);
    await db.insert(userConsents).values({ userId: me, kind: 'PERSONALIZATION', legalVersion: V, withdrawnAt: NOW });
    assert.strictEqual((await gql(STATUS)).data.myConsentStatus.personalizationConsented, false, 'withdrawn');
    await db.insert(userConsents).values([{ userId: me, kind: 'TERMS', legalVersion: V + 1 }, { userId: me, kind: 'PERSONALIZATION', legalVersion: V }]);
    assert.deepStrictEqual((await gql(STATUS)).data.myConsentStatus, { legalVersion: V, termsAccepted: true, personalizationConsented: true }, 'a higher TERMS version still counts');
  });

  await t.test('accept (terms only): one TERMS row at the pinned time; null touches no setting, takes no lock and creates no state or settings row', async () => {
    const me = await makeUser('terms');
    as(me);
    enableQueryDebug(true);
    resetExecutedQueryCount();
    const result = await accept({});
    const counted = getExecutedQueryCount();
    enableQueryDebug(false);
    assert.deepStrictEqual(result.data.acceptConsent, { legalVersion: V, termsAccepted: true, personalizationConsented: false });
    // BEGIN (1), the TERMS insert (2), the read of the rows (3), COMMIT (4): the debug counter counts BEGIN and COMMIT. No lock statement.
    assert.strictEqual(counted, 4);
    const rows = await rowsOf(me);
    assert.strictEqual(rows.length, 1);
    assert.strictEqual(rows[0].kind, 'TERMS');
    assert.strictEqual(rows[0].legalVersion, V);
    assert.strictEqual(rows[0].acceptedAt.getTime(), NOW.getTime());
    assert.strictEqual(await stateOf(me), undefined, 'no user_discovery_state row');
    assert.strictEqual(await settingOf(me), undefined, 'no settings row');
  });

  await t.test('accept twice is idempotent; a new version adds a row and keeps the old; a stale version is LEGAL_VERSION_MISMATCH and writes nothing', async () => {
    const me = await makeUser('versions');
    as(me);
    await accept({});
    mockNow = LATER;
    const again = await accept({});
    assert.deepStrictEqual(again.data.acceptConsent.termsAccepted, true);
    let rows = await rowsOf(me);
    assert.strictEqual(rows.length, 1, 'no duplicate');
    assert.strictEqual(rows[0].acceptedAt.getTime(), NOW.getTime(), 'the first acceptance time stays');
    const stale = await gql(ACCEPT, { input: { legalVersion: V + 1 } });
    assert.strictEqual(stale.errors[0].extensions.code, 'LEGAL_VERSION_MISMATCH');
    const older = await gql(ACCEPT, { input: { legalVersion: V - 1 } });
    assert.strictEqual(older.errors[0].extensions.code, 'LEGAL_VERSION_MISMATCH');
    rows = await rowsOf(me);
    assert.strictEqual(rows.length, 1, 'a mismatch writes nothing');
    // An older TERMS row (a previous version) stays when the current one is accepted: simulated with a row of a lower number than the constant.
    // A new version adds a row and keeps the old one: accept now, then the store records the next version (what a later release will do).
    await db.transaction((tx) => recordTermsAcceptance(tx, me, V + 1, LATER));
    rows = await rowsOf(me);
    assert.deepStrictEqual(rows.map((r) => r.legalVersion).sort(), [V, V + 1], 'the next version adds a row, the accepted one stays');
  });

  await t.test('a stale version or a refused "on" from a user with no settings row writes nothing: no settings, state or consent row; a REFUSED line is logged', async () => {
    const me = await makeUser('fresh-refused');
    as(me);
    const lines: string[] = [];
    const log = console.log;
    console.log = (...args: unknown[]) => { lines.push(args.map(String).join(' ')); };
    let stale; let refused; let refusedSettings;
    try {
      stale = await gql(ACCEPT, { input: { legalVersion: V + 1, personalization: true, adultConfirmed: true } });
      refused = await accept({ personalization: true });
      refusedSettings = await gql(SET, { input: { personalizationEnabled: true } });
    } finally {
      console.log = log;
    }
    assert.strictEqual(stale.errors[0].extensions.code, 'LEGAL_VERSION_MISMATCH');
    assert.strictEqual(refused.errors[0].extensions.code, 'CONSENT_REQUIRED');
    assert.strictEqual(refusedSettings.errors[0].extensions.code, 'CONSENT_REQUIRED');
    assert.strictEqual(await settingOf(me), undefined, 'no settings row');
    assert.strictEqual(await stateOf(me), undefined, 'no state row');
    assert.strictEqual((await rowsOf(me)).length, 0, 'no consent row');
    const refusedLines = lines.filter((l) => l.includes('"event":"consent_changed"') && l.includes('"action":"REFUSED"'));
    assert.strictEqual(refusedLines.length, 3);
    for (const l of refusedLines) assert.deepStrictEqual(Object.keys(JSON.parse(l)).sort(), ['action', 'durationMs', 'event']);
  });

  await t.test('accept with personalization true: without adultConfirmed it is CONSENT_REQUIRED and NOTHING is written (no TERMS row either)', async () => {
    const me = await makeUser('accept-refused');
    as(me);
    await gql(MY); // creates the settings row (off)
    const refused = await accept({ personalization: true });
    assert.strictEqual(refused.errors[0].extensions.code, 'CONSENT_REQUIRED');
    assert.strictEqual((await rowsOf(me)).length, 0, 'the terms are not half written');
    assert.strictEqual((await settingOf(me)).personalizationEnabled, false);
    const falseConfirm = await accept({ personalization: true, adultConfirmed: false });
    assert.strictEqual(falseConfirm.errors[0].extensions.code, 'CONSENT_REQUIRED');
    assert.strictEqual((await rowsOf(me)).length, 0);
  });

  await t.test('accept with personalization true and adultConfirmed: both rows, the setting on, the mark set, in one transaction; false withdraws; on again writes a new row', async () => {
    const me = await makeUser('accept-on');
    as(me);
    const on = await accept({ personalization: true, adultConfirmed: true });
    assert.deepStrictEqual(on.data.acceptConsent, { legalVersion: V, termsAccepted: true, personalizationConsented: true });
    assert.strictEqual((await settingOf(me)).personalizationEnabled, true);
    assert.strictEqual((await stateOf(me)).inputsChangedAt?.getTime(), NOW.getTime());
    let rows = await rowsOf(me);
    assert.deepStrictEqual(rows.map((r) => r.kind).sort(), ['PERSONALIZATION', 'TERMS']);
    assert.strictEqual(rows.find((r) => r.kind === 'PERSONALIZATION')?.acceptedAt.getTime(), NOW.getTime());
    // null (a later accept) neither writes nor withdraws and does not turn the setting off.
    mockNow = LATER;
    const nulled = await accept({ personalization: null });
    assert.strictEqual(nulled.data.acceptConsent.personalizationConsented, true);
    assert.strictEqual((await settingOf(me)).personalizationEnabled, true);
    assert.strictEqual((await rowsOf(me)).length, 2);
    // false: off, a bucket stored for the user is deleted, the consent is withdrawn at the pinned time.
    await db.insert(discoveryBuckets).values({ userId: me, anytimeIds: [event.id], todayIds: [], next7Ids: [], forDay: '2036-06-10', generatedAt: NOW, builtBy: 'ON_DEMAND', algoVersion: 1 });
    const off = await accept({ personalization: false });
    assert.deepStrictEqual(off.data.acceptConsent, { legalVersion: V, termsAccepted: true, personalizationConsented: false });
    assert.strictEqual((await settingOf(me)).personalizationEnabled, false);
    assert.strictEqual(await bucketOf(me), undefined, 'the bucket is deleted');
    rows = await rowsOf(me);
    assert.strictEqual(rows.find((r) => r.kind === 'PERSONALIZATION')?.withdrawnAt?.getTime(), LATER.getTime());
    // On again: a new active row, the withdrawn one stays.
    mockNow = new Date(LATER.getTime() + 60_000);
    await accept({ personalization: true, adultConfirmed: true });
    rows = await rowsOf(me);
    assert.strictEqual(rows.filter((r) => r.kind === 'PERSONALIZATION').length, 2);
    assert.strictEqual(rows.filter((r) => r.kind === 'PERSONALIZATION' && r.withdrawnAt === null).length, 1);
  });

  await t.test('updateUserSettings: on without adultConfirmed and without a consent is CONSENT_REQUIRED and nothing changes; with it, on and one row', async () => {
    const me = await makeUser('settings-on');
    as(me);
    await gql(MY);
    await db.insert(discoveryBuckets).values({ userId: me, anytimeIds: [event.id], todayIds: [], next7Ids: [], forDay: '2036-06-10', generatedAt: NOW, builtBy: 'ON_DEMAND', algoVersion: 1 });
    const stateBefore = await stateOf(me);
    const refused = await gql(SET, { input: { personalizationEnabled: true } });
    assert.strictEqual(refused.errors[0].extensions.code, 'CONSENT_REQUIRED');
    assert.strictEqual((await settingOf(me)).personalizationEnabled, false);
    assert.strictEqual((await rowsOf(me)).length, 0);
    assert.ok(await bucketOf(me), 'the bucket is untouched');
    assert.deepStrictEqual(await stateOf(me), stateBefore, 'no mark, no state change');
    const on = await gql(SET, { input: { personalizationEnabled: true, adultConfirmed: true } });
    assert.strictEqual(on.data.updateUserSettings.personalizationEnabled, true);
    const rows = await rowsOf(me);
    assert.deepStrictEqual(rows.map((r) => r.kind), ['PERSONALIZATION']);
    assert.strictEqual(rows[0].legalVersion, V);
    assert.strictEqual(rows[0].acceptedAt.getTime(), NOW.getTime());
    // A repeated on: no second row and no new mark.
    const mark = (await stateOf(me)).inputsChangedAt!.getTime();
    mockNow = LATER;
    await gql(SET, { input: { personalizationEnabled: true, adultConfirmed: true } });
    assert.strictEqual((await rowsOf(me)).length, 1);
    assert.strictEqual((await stateOf(me)).inputsChangedAt!.getTime(), mark);
    // An active consent makes the confirmation unnecessary for a later on.
    await gql(SET, { input: { personalizationEnabled: false } });
    await db.insert(userConsents).values({ userId: me, kind: 'PERSONALIZATION', legalVersion: V });
    const viaConsent = await gql(SET, { input: { personalizationEnabled: true } });
    assert.strictEqual(viaConsent.data.updateUserSettings.personalizationEnabled, true);
    assert.strictEqual((await rowsOf(me)).filter((r) => r.kind === 'PERSONALIZATION' && r.withdrawnAt === null).length, 1, 'no second active row');
  });

  await t.test('updateUserSettings: off withdraws and deletes the bucket; a repeated off writes nothing more; on again writes a new row', async () => {
    const me = await makeUser('settings-off');
    as(me);
    await gql(MY);
    await gql(SET, { input: { personalizationEnabled: true, adultConfirmed: true } });
    await db.insert(discoveryBuckets).values({ userId: me, anytimeIds: [event.id], todayIds: [], next7Ids: [], forDay: '2036-06-10', generatedAt: NOW, builtBy: 'ON_DEMAND', algoVersion: 1 });
    mockNow = LATER;
    await gql(SET, { input: { personalizationEnabled: false, adultConfirmed: false } });
    assert.strictEqual(await bucketOf(me), undefined);
    let rows = await rowsOf(me);
    assert.strictEqual(rows[0].withdrawnAt?.getTime(), LATER.getTime(), 'any value of adultConfirmed withdraws');
    mockNow = new Date(LATER.getTime() + 60_000);
    await gql(SET, { input: { personalizationEnabled: false } });
    rows = await rowsOf(me);
    assert.strictEqual(rows[0].withdrawnAt?.getTime(), LATER.getTime(), 'a repeated off withdraws nothing more');
    assert.strictEqual(rows.length, 1);
    await gql(SET, { input: { personalizationEnabled: true, adultConfirmed: true } });
    assert.strictEqual((await rowsOf(me)).length, 2);
  });

  await t.test('updateUserSettings without personalizationEnabled keeps its statements, writes no consent row; adultConfirmed alone changes nothing', async () => {
    const me = await makeUser('settings-plain');
    as(me);
    enableQueryDebug(true);
    resetExecutedQueryCount();
    const result = await gql(SET, { input: { keepViewHistory: false, pushNotificationsEnabled: false } });
    const counted = getExecutedQueryCount();
    enableQueryDebug(false);
    assert.strictEqual(result.data.updateUserSettings.keepViewHistory, false);
    assert.strictEqual(counted, 2, 'the path of before this story: getOrCreate and one update');
    const alone = await gql(SET, { input: { adultConfirmed: true } });
    assert.strictEqual(alone.data.updateUserSettings.personalizationEnabled, false);
    assert.strictEqual((await rowsOf(me)).length, 0);
  });

  await t.test('AC 9: an account with no consent row can still write: updateUserSettings (another field) and a favorite', async () => {
    const me = await makeUser('no-terms');
    as(me);
    assert.deepStrictEqual((await gql(STATUS)).data.myConsentStatus.termsAccepted, false);
    const updated = await gql(SET, { input: { hidePastEventsAfterDays: 3 } });
    assert.ok(!updated.errors, JSON.stringify(updated.errors));
    const favorite = await gql(FAVORITE, { id: event.id });
    assert.ok(!favorite.errors, JSON.stringify(favorite.errors));
    assert.strictEqual(favorite.data.toggleFavorite.isFavorited, true);
  });

  await t.test('AC 8: a user with NO settings row: discovery is DATE, no bucket or state row is written, mySettings reads false, the daily run does not pick the user', async () => {
    const me = await makeUser('off-default');
    as(me);
    const read = await gql(DISCOVER, { input: { list: 'ANYTIME' } });
    assert.ok(!read.errors, JSON.stringify(read.errors));
    assert.strictEqual(read.data.discovery.discovery.source, 'DATE');
    assert.strictEqual(await bucketOf(me), undefined);
    assert.strictEqual(await stateOf(me), undefined, 'no open day, no discovered ids written');
    assert.strictEqual((await gql(MY)).data.mySettings.personalizationEnabled, false);
    await db.insert(userDiscoveryState).values({ userId: me, openDays: ['2036-06-08', '2036-06-09', '2036-06-10'], lastOpenedAt: NOW });
    await db.delete(userSettings).where(eq(userSettings.userId, me));
    const picked = (await selectDueFrequentUsers({ now: NOW, cap: 500 })).map((u) => u.userId);
    assert.ok(!picked.includes(me), 'three open days and no settings row: not selected');
  });

  await t.test('atomicity: the seam fails the last statement of each transaction and nothing changed', async () => {
    const me = await makeUser('atomic');
    as(me);
    await gql(MY);
    // acceptConsent: a failure after the TERMS write undoes the TERMS row, the PERSONALIZATION row, the setting, the mark.
    setConsentFailureForTest('ACCEPT_AFTER_TERMS');
    const failedAccept = await accept({ personalization: true, adultConfirmed: true });
    setConsentFailureForTest(null);
    assert.ok(failedAccept.errors);
    assert.strictEqual((await rowsOf(me)).length, 0);
    assert.strictEqual((await settingOf(me)).personalizationEnabled, false);
    assert.strictEqual((await stateOf(me)), undefined, 'the lock\'s state row is rolled back too');
    const failedTermsOnly = await (async () => { setConsentFailureForTest('ACCEPT_AFTER_TERMS'); try { return await accept({}); } finally { setConsentFailureForTest(null); } })();
    assert.ok(failedTermsOnly.errors);
    assert.strictEqual((await rowsOf(me)).length, 0);
    // updateUserSettings: a failure after the mark undoes the consent row too.
    setPersonalizationFailureForTest('SETTINGS_AFTER_MARK');
    const failedSettings = await gql(SET, { input: { personalizationEnabled: true, adultConfirmed: true } });
    setPersonalizationFailureForTest(null);
    assert.ok(failedSettings.errors);
    assert.strictEqual((await rowsOf(me)).length, 0);
    assert.strictEqual((await settingOf(me)).personalizationEnabled, false);
    // A validation error with personalizationEnabled and adultConfirmed changes nothing.
    const invalid = await gql(SET, { input: { hidePastEventsAfterDays: -5, personalizationEnabled: true, adultConfirmed: true } });
    assert.strictEqual(invalid.errors[0].extensions.code, 'BAD_REQUEST');
    assert.strictEqual((await rowsOf(me)).length, 0);
    assert.strictEqual((await settingOf(me)).personalizationEnabled, false);
  });

  await t.test('statement counts of the on and off paths, with the reason', async () => {
    const me = await makeUser('counts');
    as(me);
    await gql(MY);
    enableQueryDebug(true);
    resetExecutedQueryCount();
    await accept({ personalization: true, adultConfirmed: true });
    const onCount = getExecutedQueryCount();
    resetExecutedQueryCount();
    await accept({ personalization: false });
    const offCount = getExecutedQueryCount();
    enableQueryDebug(false);
    // getOrCreate (1), BEGIN (2), lock insert (3), lock select (4), settings read (5), consent check (6), settings update (7), PERSONALIZATION insert (8),
    // mark (9), TERMS insert (10), rows read (11), COMMIT (12).
    assert.strictEqual(onCount, 12);
    // getOrCreate (1), BEGIN (2), lock insert (3), lock select (4), settings read (5), settings update (6), bucket delete (7), withdrawal (8), mark (9),
    // TERMS insert (10, an existing row: no write, still one statement), rows read (11), COMMIT (12).
    assert.strictEqual(offCount, 12);
  });
});
