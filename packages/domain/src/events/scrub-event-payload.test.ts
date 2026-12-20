// Fictional fixtures only: numbers are in the +62 8xx range and belong to no one.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { GeminiEventPayload } from './types.js';
import { EVENT_FIELD_POLICY, SCHEDULE_FIELD_POLICY, scrubExtractedEvent, scrubPostText } from './scrub-event-payload.js';

const REG = '+6281234567890';

function payload(overrides: Partial<GeminiEventPayload> = {}): GeminiEventPayload {
  return {
    eventName: 'Fun Run 5K',
    types: ['SPORT'],
    categories: ['SPORTS'],
    schedules: [
      {
        isMainSchedule: true,
        eventStartDate: '2026-11-14',
        eventStartTime: '08.30',
        eventEndTime: '12.00',
        title: 'Race day, info 0812-3456-7890',
        performers: ['Host A', 'hubungi 0813-1111-2222'],
        location: 'Lapangan Utama',
        ticketPrice: 'Rp 150.000'
      }
    ],
    confidenceScore: 0.9,
    ...overrides
  };
}

describe('scrubExtractedEvent', () => {
  it('scrubs the free text of the event and its schedules, and leaves dates, times, amounts and enums alone', () => {
    const result = scrubExtractedEvent(
      payload({
        description: 'Daftar via 0812-3456-7890 atau panitia@example.com. Hadiah Rp 50.000.000',
        prizes: [{ kind: 'MONEY', value: 'Rp 50.000.000', isTotal: true }],
        promos: [{ kind: 'PERCENT_OFF', value: 'Diskon', conditions: 'tanya 081234567890' }],
        inclusions: ['Medali', 'CP 081311112222'],
        eventTiers: [{ label: 'Regular', kind: 'VARIANT', audience: 'PUBLIC', conditions: 'WA 0812 3456 7890', lowConfidence: false }],
        organizerHandle: '@panitia'
      }),
      []
    );
    assert.equal(result.description, 'Daftar via [removed] atau [removed]. Hadiah Rp 50.000.000');
    assert.equal(result.prizes?.[0].value, 'Rp 50.000.000');
    assert.equal(result.promos?.[0].conditions, 'tanya [removed]');
    assert.deepEqual(result.inclusions, ['Medali', 'CP [removed]']);
    assert.equal(result.eventTiers?.[0].conditions, 'WA [removed]');
    assert.equal(result.eventTiers?.[0].lowConfidence, false);
    const schedule = result.schedules[0];
    assert.equal(schedule.title, 'Race day, info [removed]');
    assert.deepEqual(schedule.performers, ['Host A', 'hubungi [removed]']);
    assert.equal(schedule.eventStartDate, '2026-11-14');
    assert.equal(schedule.eventStartTime, '08.30');
    assert.equal(schedule.eventEndTime, '12.00');
    assert.equal(schedule.ticketPrice, 'Rp 150.000');
    assert.equal(result.organizerHandle, '@panitia');
    assert.deepEqual(result.types, ['SPORT']);
    assert.equal(result.confidenceScore, 0.9);
  });

  it('contactInfo keeps an office landline and loses the detected registration number, in any written form', () => {
    for (const written of ['0812-3456-7890', '+62 812 3456 7890', '6281234567890']) {
      const result = scrubExtractedEvent(payload({ contactInfo: `Kantor (021) 555-0100; Panitia ${written}` }), [REG]);
      assert.equal(result.contactInfo, 'Kantor (021) 555-0100; Panitia [removed]', written);
    }
  });

  it('contactInfo is not scrubbed bluntly: with no detected number it is kept as is, and an absent one stays absent', () => {
    assert.equal(scrubExtractedEvent(payload({ contactInfo: 'Kantor (021) 555-0100' }), []).contactInfo, 'Kantor (021) 555-0100');
    assert.equal('contactInfo' in scrubExtractedEvent(payload(), [REG]), false);
    assert.equal(scrubExtractedEvent(payload({ contactInfo: undefined }), [REG]).contactInfo, undefined);
  });

  it('is idempotent and does not change its input', () => {
    const input = payload({ description: 'CP 0812-3456-7890' });
    const once = scrubExtractedEvent(input, [REG]);
    assert.equal(input.description, 'CP 0812-3456-7890');
    assert.deepEqual(scrubExtractedEvent(once, [REG]), once);
  });

  it('passes a number, boolean and null inside a scrubbed field through', () => {
    const result = scrubExtractedEvent(payload({ coreEventName: null, isFree: true, minScheduleCount: 2 }), []);
    assert.equal(result.coreEventName, null);
    assert.equal(result.isFree, true);
    assert.equal(result.minScheduleCount, 2);
  });

  it('every field has a policy, and the exempt ones carry no free text', () => {
    assert.equal(EVENT_FIELD_POLICY.contactInfo, 'contact');
    assert.equal(EVENT_FIELD_POLICY.schedules, 'schedules');
    assert.equal(EVENT_FIELD_POLICY.links, 'links');
    assert.equal(EVENT_FIELD_POLICY.organizerHandle, 'handle');
    assert.equal(SCHEDULE_FIELD_POLICY.title, 'scrub');
    assert.equal(SCHEDULE_FIELD_POLICY.eventStartDate, 'exempt');
  });
});

describe('review round 2 (Story 12.8)', () => {
  it('links: a number link is dropped and a label is scrubbed; an event with no link left has no links key', () => {
    const result = scrubExtractedEvent(
      payload({ links: [{ url: 'https://wa.me/6281234567890' }, { url: 'https://example.com/daftar', label: 'CP 0812-3456-7890' }] }),
      []
    );
    assert.deepEqual(result.links, [{ url: 'https://example.com/daftar', label: 'CP [removed]' }]);
    assert.equal('links' in scrubExtractedEvent(payload({ links: [{ url: 'https://wa.me/6281234567890' }] }), []), false);
  });

  it('organizerHandle: a handle that embeds a number is removed, a plain one (with or without @) is kept', () => {
    assert.equal(scrubExtractedEvent(payload({ organizerHandle: '@panitia08123456789' }), []).organizerHandle, '[removed]');
    assert.equal(scrubExtractedEvent(payload({ organizerHandle: 'panitia08123456789' }), []).organizerHandle, '[removed]');
    assert.equal(scrubExtractedEvent(payload({ organizerHandle: '@panitia' }), []).organizerHandle, '@panitia');
  });

  it('contactInfo also loses a mobile number the detector did not find; the landline stays', () => {
    const result = scrubExtractedEvent(payload({ contactInfo: 'Kantor (021) 555-0100; Dana 0813-1111-2222' }), []);
    assert.equal(result.contactInfo, 'Kantor (021) 555-0100; Dana [removed]');
  });

  it('scrubPostText scrubs a title, and passes null and undefined through', () => {
    assert.equal(scrubPostText('Lomba lari, info 0812-3456-7890'), 'Lomba lari, info [removed]');
    assert.equal(scrubPostText(null), null);
    assert.equal(scrubPostText(undefined), undefined);
  });
});

describe('fail closed on unknown keys', () => {
  it('scrubs a key the policy does not name, on the event and on a schedule', () => {
    const event = payload({ schedules: [{ isMainSchedule: true, eventStartDate: '2026-11-14', surprise: 'WA 0812-3456-7890' } as never] });
    const result = scrubExtractedEvent({ ...event, surprise: 'WA 0812-3456-7890' } as never, []) as unknown as Record<string, unknown>;
    assert.equal(result.surprise, 'WA [removed]');
    const [schedule] = result.schedules as Array<Record<string, unknown>>;
    assert.equal(schedule.surprise, 'WA [removed]');
  });
});

describe('scrubExtractedEvent: fail closed on malformed model values (review round 3)', () => {
  it('scrubs a key that only exists on Object.prototype instead of copying it raw', () => {
    const event = JSON.parse('{"eventName":"Run","constructor":"Hubungi 0812-3456-7890","toString":"0813-1111-2222"}') as GeminiEventPayload;
    const out = scrubExtractedEvent(event, []) as unknown as Record<string, unknown>;
    assert.equal(Object.getOwnPropertyDescriptor(out, 'constructor')?.value, 'Hubungi [removed]');
    assert.equal(Object.getOwnPropertyDescriptor(out, 'toString')?.value, '[removed]');
    const schedule = JSON.parse('{"hasOwnProperty":"0812-3456-7890","title":"x"}');
    const scheduled = scrubExtractedEvent(payload({ schedules: [schedule] }), [])
      .schedules[0] as unknown as Record<string, unknown>;
    assert.equal(Object.getOwnPropertyDescriptor(scheduled, 'hasOwnProperty')?.value, '[removed]');
  });

  it('does not throw on schedules that are not an array, and scrubs what it finds', () => {
    assert.equal(scrubExtractedEvent(payload({ schedules: null as never }), []).schedules, null);
    const odd = scrubExtractedEvent(payload({ schedules: { title: 'CP 0812-3456-7890' } as never }), []).schedules as unknown as {
      title: string;
    };
    assert.equal(odd.title, 'CP [removed]');
  });

  it('scrubs a contactInfo that is not a string', () => {
    const out = scrubExtractedEvent(payload({ contactInfo: ['CP 0812-3456-7890'] as never }), []);
    assert.deepEqual(out.contactInfo, ['CP [removed]']);
    assert.equal(scrubExtractedEvent(payload({ contactInfo: undefined }), []).contactInfo, undefined);
  });
});
