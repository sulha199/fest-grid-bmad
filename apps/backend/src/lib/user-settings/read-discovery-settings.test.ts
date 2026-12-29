import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { users, userSettings } from '@festgrid/database';
import { db } from '../../db/client.js';
import { DISCOVERY_SETTINGS_DEFAULTS, readDiscoverySettings } from './read-discovery-settings.js';

// Story 15.2 AC 5. The seeded users are removed in `t.after` (user_settings cascades), so the row-count ratchet stays clean.

test('readDiscoverySettings', async (t) => {
  const created: string[] = [];
  t.after(async () => {
    for (const id of created) {
      await db.delete(users).where(eq(users.id, id));
    }
  });
  async function createUser() {
    const [u] = await db.insert(users).values({ email: `read-discovery-settings-${randomUUID()}@example.test`, name: 'Discovery settings test', role: 'user' }).returning();
    created.push(u.id);
    return u;
  }

  await t.test('a user with no settings row reads personalization false (Story 17.1, AD-68) and history true, and no row is created', async () => {
    const user = await createUser();
    assert.deepEqual(await readDiscoverySettings(user.id), { personalizationEnabled: false, keepViewHistory: true });
    const rows = await db.select().from(userSettings).where(eq(userSettings.userId, user.id));
    assert.equal(rows.length, 0, 'the reader never creates a row');
  });

  await t.test('an id that is no user at all reads the defaults too', async () => {
    assert.deepEqual(await readDiscoverySettings(randomUUID()), { ...DISCOVERY_SETTINGS_DEFAULTS });
  });

  await t.test('a row with false values reads false, and a row with personalization true reads true', async () => {
    const user = await createUser();
    await db.insert(userSettings).values({ userId: user.id, personalizationEnabled: false, keepViewHistory: false });
    assert.deepEqual(await readDiscoverySettings(user.id), { personalizationEnabled: false, keepViewHistory: false });
    await db.update(userSettings).set({ personalizationEnabled: true }).where(eq(userSettings.userId, user.id));
    assert.deepEqual(await readDiscoverySettings(user.id), { personalizationEnabled: true, keepViewHistory: false });
  });

  await t.test('the two flags are read independently', async () => {
    const user = await createUser();
    await db.insert(userSettings).values({ userId: user.id, keepViewHistory: false });
    assert.deepEqual(await readDiscoverySettings(user.id), { personalizationEnabled: false, keepViewHistory: false });
  });

  await t.test('a new settings row (getOrCreate shape: only the column defaults) agrees with DISCOVERY_SETTINGS_DEFAULTS', async () => {
    const user = await createUser();
    await db.insert(userSettings).values({ userId: user.id });
    assert.deepEqual(await readDiscoverySettings(user.id), { ...DISCOVERY_SETTINGS_DEFAULTS });
    const defaults = (await db.execute(sql`
      select column_name, column_default from information_schema.columns
      where table_schema = 'public' and table_name = 'user_settings' and column_name in ('personalization_enabled', 'keep_view_history')
    `)) as unknown as { column_name: string; column_default: string }[];
    assert.equal(defaults.length, 2);
    for (const d of defaults) {
      assert.equal(d.column_default, String(DISCOVERY_SETTINGS_DEFAULTS[d.column_name === 'keep_view_history' ? 'keepViewHistory' : 'personalizationEnabled']));
    }
  });
});
