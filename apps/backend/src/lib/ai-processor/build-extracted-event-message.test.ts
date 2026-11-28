import test from 'node:test';
import * as assert from 'node:assert';
import { eq } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { socialMediaAccountProfiles } from '@festgrid/database';
import type { GeminiEventPayload } from '@festgrid/domain';
import { buildEventInsertValues } from '@festgrid/domain/events';
import { buildExtractedEventMessage } from './build-extracted-event-message.js';
import { resolveLocationSeam, setResolveLocationSeam } from './resolve-account-and-locations.js';

// Story 11.9, AC 5: the normal path and the re-extract Apply both go through `buildExtractedEventMessage`, so one test here covers both.
test('buildExtractedEventMessage carries locationResolution "online" and no locationDetails for an online-only schedule', async (t) => {
  const original = resolveLocationSeam;
  let lookups = 0;
  setResolveLocationSeam(async () => {
    lookups++;
    throw new Error('the geocoder must not be called for an online-only text');
  });
  const [profile] = await db
    .insert(socialMediaAccountProfiles)
    .values({
      accountId: 'platform-acc-msg-' + Math.random().toString(36).slice(2),
      platform: 'instagram',
      displayName: 'Online Fest Account',
      username: 'online_fest_' + Math.random().toString(36).slice(2),
    })
    .returning();
  t.after(async () => {
    setResolveLocationSeam(original);
    await db.delete(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, profile.id));
  });

  const event = {
    title: 'Fun Run Daring',
    description: 'A virtual run',
    eventType: 'RACE',
    eventCategory: 'RUNNING',
    schedules: [{ isMainSchedule: true, eventStartDate: '2026-11-15', location: 'Zoom Meeting' }],
  } as unknown as GeminiEventPayload;

  const { eventMessage } = await buildExtractedEventMessage(event, {
    postId: 'post-1',
    accountId: profile.id,
    subscriberUserIds: [],
    sourcePostText: 'invented caption',
  });

  assert.strictEqual(lookups, 0);
  const schedule = eventMessage.schedules[0];
  assert.strictEqual(schedule.locationResolution, 'online');
  assert.ok(!schedule.locationDetails);

  const { schedules } = buildEventInsertValues(eventMessage, null);
  assert.strictEqual(schedules[0].locationResolution, 'online');
  assert.ok(!schedules[0].locationDetails);
});
