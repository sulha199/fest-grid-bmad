import test from 'node:test';
import * as assert from 'node:assert';
import { eq, inArray, sql } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { eventMerges, eventSlugAliases, events, registrationOptions, users } from '@festgrid/database';
import type { LinkRegistrationOptionDraft, RegistrationOptionDraft } from '@festgrid/domain/events';
import { insertRegistrationOptions, removeLinkOptionsNotListed, unionRegistrationOptions } from './registration-options.js';
import { mergeEvents, undoEventMerge } from './merge-events.js';

// Story 12.1 (AD-55) -- real-database tests of the registration_options helpers, the merge journal and the cascade. No network, no clock.

const draft = (url: string, over: Partial<LinkRegistrationOptionDraft> = {}): RegistrationOptionDraft => ({
  type: 'LINK',
  url,
  label: null,
  source: 'CAPTION',
  lowConfidence: false,
  ...over,
});

test('registration_options helpers, merge/undo and deletion', async (t) => {
  const suffix = Date.now() + '-ro';
  const createdEventIds: string[] = [];
  const [moderator] = await db
    .insert(users)
    .values({ email: `ro-mod-${suffix}@example.com`, name: 'RO Moderator', role: 'moderator' })
    .returning();

  async function makeEvent(name: string) {
    const [row] = await db.insert(events).values({ eventName: `${name} ${suffix}`, location: 'Nowhere' }).returning();
    createdEventIds.push(row.id);
    return row;
  }
  const optionsOf = (eventId: string) => db.select().from(registrationOptions).where(eq(registrationOptions.eventId, eventId));

  t.after(async () => {
    await db.delete(eventMerges).where(inArray(eventMerges.winnerEventId, createdEventIds));
    await db.delete(eventSlugAliases).where(inArray(eventSlugAliases.eventId, createdEventIds));
    await db.delete(events).where(inArray(events.id, createdEventIds)); // the FK cascade removes the options
    await db.delete(users).where(eq(users.id, moderator.id));
  });

  await t.test('the table has no price-like column, RLS is on, and the unique index rejects a duplicate link but not two null urls', async () => {
    const columns = (await db.execute(
      sql`SELECT column_name FROM information_schema.columns WHERE table_name = 'registration_options'`
    )) as unknown as Array<{ column_name: string }>;
    assert.ok(columns.length >= 10);
    assert.ok(!columns.some((c) => /price|cost|fee|amount|deleted/i.test(c.column_name)));
    const [rls] = (await db.execute(
      sql`SELECT relrowsecurity FROM pg_class WHERE relname = 'registration_options'`
    )) as unknown as Array<{ relrowsecurity: boolean }>;
    assert.strictEqual(rls.relrowsecurity, true);

    const event = await makeEvent('Unique');
    await insertRegistrationOptions(db, event.id, [draft('https://forms.gle/u1')]);
    await assert.rejects(
      db.insert(registrationOptions).values({ eventId: event.id, type: 'LINK', url: 'https://forms.gle/u1', source: 'CAPTION' })
    );
    await db.insert(registrationOptions).values({ eventId: event.id, type: 'PHONE', url: null, source: 'CAPTION' });
    await db.insert(registrationOptions).values({ eventId: event.id, type: 'PHONE', url: null, source: 'CAPTION' });
    assert.strictEqual((await optionsOf(event.id)).length, 3);
  });

  await t.test('insertRegistrationOptions: writes drafts, is idempotent, ignores absent and empty input, writes no phone', async () => {
    const event = await makeEvent('Insert');
    await insertRegistrationOptions(db, event.id, undefined);
    await insertRegistrationOptions(db, event.id, []);
    assert.strictEqual((await optionsOf(event.id)).length, 0);

    const drafts = [draft('https://forms.gle/a', { label: 'Daftar' }), draft('https://tally.so/b', { source: 'IMAGE', lowConfidence: true })];
    await insertRegistrationOptions(db, event.id, drafts);
    await insertRegistrationOptions(db, event.id, drafts);
    const rows = await optionsOf(event.id);
    assert.strictEqual(rows.length, 2);
    assert.ok(rows.every((r) => r.type === 'LINK' && r.phoneE164 === null));
    const image = rows.find((r) => r.url === 'https://tally.so/b');
    assert.deepStrictEqual([image?.source, image?.lowConfidence], ['IMAGE', true]);
  });

  await t.test('unionRegistrationOptions: adds new, keeps existing, promotes IMAGE to CAPTION, never lowers, is idempotent', async () => {
    const event = await makeEvent('Union');
    await insertRegistrationOptions(db, event.id, [
      draft('https://forms.gle/keep', { label: 'Keep' }),
      draft('https://tally.so/img', { source: 'IMAGE', lowConfidence: true }),
    ]);
    const incoming = [
      draft('https://FORMS.gle/keep/?x=1', { source: 'IMAGE', lowConfidence: true, label: 'Other' }), // lower: must not lower, must not relabel
      draft('https://tally.so/img', { source: 'CAPTION', label: 'Now labelled' }), // promotes
      draft('https://typeform.com/new'),
    ];
    await unionRegistrationOptions(db, event.id, incoming);
    await unionRegistrationOptions(db, event.id, incoming);
    const rows = await optionsOf(event.id);
    assert.strictEqual(rows.length, 3);
    const keep = rows.find((r) => r.url === 'https://forms.gle/keep');
    assert.deepStrictEqual([keep?.source, keep?.lowConfidence, keep?.label], ['CAPTION', false, 'Keep']);
    const promoted = rows.find((r) => r.url === 'https://tally.so/img');
    assert.deepStrictEqual([promoted?.source, promoted?.lowConfidence, promoted?.label], ['CAPTION', false, 'Now labelled']);
    await unionRegistrationOptions(db, event.id, undefined);
    await unionRegistrationOptions(db, event.id, []);
    assert.strictEqual((await optionsOf(event.id)).length, 3);
  });

  await t.test('removeLinkOptionsNotListed: removes unlisted LINK CAPTION/IMAGE options, never adds, never touches QR or other types', async () => {
    const event = await makeEvent('Remove');
    await insertRegistrationOptions(db, event.id, [
      draft('https://forms.gle/stay'),
      draft('https://forms.gle/go', { source: 'IMAGE', lowConfidence: true }),
    ]);
    await db.insert(registrationOptions).values([
      { eventId: event.id, type: 'LINK', url: 'https://forms.gle/qr', source: 'QR' },
      { eventId: event.id, type: 'PHONE', url: null, source: 'CAPTION' },
    ]);

    await removeLinkOptionsNotListed(db, event.id, [{ url: 'https://FORMS.gle/stay/' }, { url: 'https://tiket.com/added-by-correction' }]);
    let urls = (await optionsOf(event.id)).map((r) => `${r.type}:${r.source}:${r.url}`).sort();
    assert.deepStrictEqual(urls, ['LINK:CAPTION:https://forms.gle/stay', 'LINK:QR:https://forms.gle/qr', 'PHONE:CAPTION:null']);

    await removeLinkOptionsNotListed(db, event.id, []);
    urls = (await optionsOf(event.id)).map((r) => `${r.type}:${r.source}`).sort();
    assert.deepStrictEqual(urls, ['LINK:QR', 'PHONE:CAPTION']);
    await removeLinkOptionsNotListed(db, event.id, undefined);
    assert.strictEqual((await optionsOf(event.id)).length, 2);
  });

  // Story 12.2 (AC 11): a decoded QR link is written, repeated, merged and protected exactly like a link draft.
  await t.test('QR drafts: written once, a repeat and an existing row for the same URL are left alone, never promoted, kept by a correction, repointed by a merge', async () => {
    const qr = (url: string, over: Partial<LinkRegistrationOptionDraft> = {}) => draft(url, { source: 'QR', lowConfidence: true, ...over });
    const event = await makeEvent('Qr Write');
    await insertRegistrationOptions(db, event.id, [qr('https://forms.gle/qr-one')]);
    await insertRegistrationOptions(db, event.id, [qr('https://forms.gle/qr-one')]);
    assert.strictEqual((await optionsOf(event.id)).length, 1, 'a repeat is harmless');

    // An existing caption row for the same normalized URL is neither replaced nor lowered by the QR draft.
    await insertRegistrationOptions(db, event.id, [draft('https://tally.so/both', { label: 'Daftar' })]);
    await unionRegistrationOptions(db, event.id, [qr('https://TALLY.so/both/')]);
    // An existing IMAGE row is not promoted by it either, and a QR row is not promoted by a later caption link.
    await insertRegistrationOptions(db, event.id, [draft('https://typeform.com/img', { source: 'IMAGE', lowConfidence: true })]);
    await unionRegistrationOptions(db, event.id, [qr('https://typeform.com/img')]);
    await unionRegistrationOptions(db, event.id, [draft('https://forms.gle/qr-one', { source: 'CAPTION' })]);
    const rows = await optionsOf(event.id);
    const by = (url: string) => rows.find((r) => r.url === url);
    assert.deepStrictEqual([by('https://forms.gle/qr-one')?.source, by('https://forms.gle/qr-one')?.lowConfidence], ['QR', true]);
    assert.deepStrictEqual([by('https://tally.so/both')?.source, by('https://tally.so/both')?.lowConfidence], ['CAPTION', false]);
    assert.deepStrictEqual([by('https://typeform.com/img')?.source, by('https://typeform.com/img')?.lowConfidence], ['IMAGE', true]);
    assert.strictEqual(rows.length, 3);

    // A correction that sets `links` never deletes a QR row (the caption rows it no longer lists go).
    await removeLinkOptionsNotListed(db, event.id, [{ url: 'https://example.com/other' }]);
    assert.deepStrictEqual((await optionsOf(event.id)).map((r) => `${r.source}:${r.url}`), ['QR:https://forms.gle/qr-one']);

    // A merge moves the QR row of the loser like any option, and an undo moves it back.
    const winner = await makeEvent('Qr Merge Winner');
    const { merge } = await mergeEvents(db, winner.id, event.id, moderator.id, null);
    assert.deepStrictEqual((await optionsOf(winner.id)).map((r) => r.source), ['QR']);
    await undoEventMerge(db, merge.id, moderator.id);
    assert.deepStrictEqual((await optionsOf(event.id)).map((r) => r.source), ['QR']);
  });

  await t.test('permanent delete of an event removes its options and nothing else\'s; a soft delete leaves them', async () => {
    const gone = await makeEvent('Gone');
    const kept = await makeEvent('Kept');
    await insertRegistrationOptions(db, gone.id, [draft('https://forms.gle/g')]);
    await insertRegistrationOptions(db, kept.id, [draft('https://forms.gle/k')]);

    await db.update(events).set({ deletedAt: new Date() }).where(eq(events.id, kept.id));
    assert.strictEqual((await optionsOf(kept.id)).length, 1, 'a soft delete alone leaves link options (only a takedown through restoreEvent deletes the phones, Story 12.8)');
    await db.update(events).set({ deletedAt: null }).where(eq(events.id, kept.id));

    await db.delete(events).where(eq(events.id, gone.id)); // what deleteEventPermanently does
    assert.strictEqual((await optionsOf(gone.id)).length, 0);
    assert.strictEqual((await optionsOf(kept.id)).length, 1);
  });

  await t.test('merge moves the loser\'s options, skips one the winner has, journals ids only; undo moves them back and tolerates a deleted row', async () => {
    const winner = await makeEvent('Merge Winner');
    const loser = await makeEvent('Merge Loser');
    await insertRegistrationOptions(db, winner.id, [draft('https://forms.gle/shared')]);
    await insertRegistrationOptions(db, loser.id, [
      draft('https://FORMS.gle/shared/', { source: 'IMAGE', lowConfidence: true }),
      draft('https://tally.so/moves-1'),
      draft('https://typeform.com/moves-2'),
    ]);
    const loserRows = await optionsOf(loser.id);
    const sharedOnLoser = loserRows.find((r) => r.url?.toLowerCase().includes('forms.gle'));
    const moving = loserRows.filter((r) => r !== sharedOnLoser);

    const { merge } = await mergeEvents(db, winner.id, loser.id, moderator.id, null);

    assert.deepStrictEqual([...merge.repointedRegistrationOptionIds].sort(), moving.map((r) => r.id).sort());
    const journalText = JSON.stringify(merge.repointedRegistrationOptionIds);
    assert.ok(!/forms\.gle|tally|typeform|http/i.test(journalText), 'the journal holds ids only');
    assert.ok(merge.repointedRegistrationOptionIds.every((id) => /^[0-9a-f-]{36}$/.test(id)));
    assert.strictEqual((await optionsOf(winner.id)).length, 3);
    assert.deepStrictEqual((await optionsOf(loser.id)).map((r) => r.id), [sharedOnLoser?.id]);

    // One journalled row disappears (a later sweep hard-deletes) before the undo: no error, the others come back.
    await db.delete(registrationOptions).where(eq(registrationOptions.id, moving[0].id));
    await undoEventMerge(db, merge.id, moderator.id);
    assert.deepStrictEqual((await optionsOf(loser.id)).map((r) => r.id).sort(), [sharedOnLoser?.id, moving[1].id].sort());
    assert.strictEqual((await optionsOf(winner.id)).length, 1);
    await assert.rejects(undoEventMerge(db, merge.id, moderator.id), /already been undone/);
  });

  await t.test('a journal row from before this story (default []) undoes cleanly and restores no option', async () => {
    const winner = await makeEvent('Old Winner');
    const loser = await makeEvent('Old Loser');
    const { merge } = await mergeEvents(db, winner.id, loser.id, moderator.id, null);
    assert.deepStrictEqual(merge.repointedRegistrationOptionIds, []);
    await db.update(eventMerges).set({ repointedRegistrationOptionIds: [] }).where(eq(eventMerges.id, merge.id));
    await undoEventMerge(db, merge.id, moderator.id);
    assert.strictEqual((await optionsOf(winner.id)).length, 0);
  });
});
