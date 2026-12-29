import { describe, it } from 'node:test';
import assert from 'node:assert';
import { EventType, EventCategory, LocationDetails } from '@festgrid/shared-types';
import { transformGeminiResponseToEventInfo } from './transform-gemini-response-to-event-info.js';
import { GeminiEventPayload } from './types.js';

describe('transformGeminiResponseToEventInfo', () => {
  const dummyContext = {
    postId: 'post-123',
    sourceSocialMediaAccountId: 'account-abc',
    resolvedScheduleLocations: new Map<number, LocationDetails>()
  };

  it('should map values correctly on happy path', () => {
    const payload: GeminiEventPayload = {
      eventName: 'Rock Concert',
      types: ['PERFORMANCE'],
      categories: ['MUSIC'],
      schedules: [
        {
          isMainSchedule: true,
          eventStartDate: '2026-08-20',
          title: 'Main Show'
        }
      ],
      location: 'Stadium',
      confidenceScore: 0.99
    };

    const result = transformGeminiResponseToEventInfo(payload, dummyContext);

    assert.strictEqual(result.postId, 'post-123');
    assert.strictEqual(result.sourceSocialMediaAccountId, 'account-abc');
    assert.strictEqual(result.eventName, 'Rock Concert');
    assert.deepStrictEqual(result.types, [EventType.PERFORMANCE]);
    assert.deepStrictEqual(result.categories, [EventCategory.MUSIC]);
    assert.strictEqual(result.location, 'Stadium');
    assert.strictEqual(result.schedules[0].isMainSchedule, true);
    assert.strictEqual(result.schedules[0].title, 'Main Show');
  });

  it('carries normalized locationKeywords on the event and on each schedule, and leaves the key out when there are none', () => {
    const payload: GeminiEventPayload = {
      eventName: 'Bus Samsat Keliling',
      types: ['OTHER'],
      categories: ['OTHER'],
      schedules: [
        { isMainSchedule: true, eventStartDate: '2026-11-02', location: 'Pasar Porosjayan', locationKeywords: [' Pasar Porosjayan ', 'Gamping', 'gamping', 'Sleman'] },
        { isMainSchedule: false, eventStartDate: '2026-11-07', location: 'Kalurahan Caturtunggal', locationKeywords: ['Berbagai lokasi'] },
        { isMainSchedule: false, eventStartDate: '2026-11-14', location: 'Kalurahan Wedomartani' },
        { isMainSchedule: false, eventStartDate: '2026-11-21', locationKeywords: ['Gamping'] },
        { isMainSchedule: false, eventStartDate: '2026-11-28', location: '   ', locationKeywords: ['Gamping'] }
      ],
      location: 'Kabupaten Sleman',
      locationKeywords: ['Sleman', 'sleman'],
      confidenceScore: 0.9
    };

    const result = transformGeminiResponseToEventInfo(payload, dummyContext);

    assert.deepStrictEqual(result.locationKeywords, ['Sleman']);
    assert.deepStrictEqual(result.schedules[0].locationKeywords, ['Pasar Porosjayan', 'Gamping', 'Sleman']);
    assert.ok(!('locationKeywords' in result.schedules[1]), 'only generic keywords: key absent');
    assert.ok(!('locationKeywords' in result.schedules[2]), 'no keywords: key absent');
    assert.ok(!('locationKeywords' in result.schedules[3]), 'keywords without a schedule location are dropped (nothing for them to describe)');
    assert.ok(!('locationKeywords' in result.schedules[4]), 'a blank location counts as none');
  });

  it('carries how each geocoded schedule was resolved, and leaves the key out for a schedule that was never looked up', () => {
    const payload: GeminiEventPayload = {
      eventName: 'Bus Samsat Keliling',
      types: ['OTHER'],
      categories: ['OTHER'],
      schedules: [
        { isMainSchedule: true, eventStartDate: '2026-11-02', location: 'Pasar Porosjayan' },
        { isMainSchedule: false, eventStartDate: '2026-11-07', location: 'Kalurahan Caturtunggal' },
        { isMainSchedule: false, eventStartDate: '2026-11-14' }
      ],
      confidenceScore: 0.9
    };

    const withResolutions = transformGeminiResponseToEventInfo(payload, {
      ...dummyContext,
      resolvedScheduleResolutions: new Map([[0, 'kw1' as const], [1, 'skipped' as const]])
    });
    assert.strictEqual(withResolutions.schedules[0].locationResolution, 'kw1');
    assert.strictEqual(withResolutions.schedules[1].locationResolution, 'skipped');
    assert.ok(!('locationResolution' in withResolutions.schedules[2]));

    const without = transformGeminiResponseToEventInfo(payload, dummyContext);
    assert.ok(!('locationResolution' in without.schedules[0]), 'no resolutions given: the message keeps its old shape');
  });

  it('drops event keywords when the event location is the account default (they would describe other text)', () => {
    const payload: GeminiEventPayload = {
      eventName: 'Open Mic',
      types: ['PERFORMANCE'],
      categories: ['MUSIC'],
      schedules: [{ isMainSchedule: true, eventStartDate: '2026-11-02' }],
      locationKeywords: ['Sleman'],
      confidenceScore: 0.9
    };

    const result = transformGeminiResponseToEventInfo(payload, {
      ...dummyContext,
      inheritedDefaultLocation: { coordinates: { latitude: -7.7, longitude: 110.3 }, formattedAddress: 'Sleman, DIY' }
    });

    assert.strictEqual(result.location, 'Sleman, DIY');
    assert.ok(!('locationKeywords' in result));
  });

  it('should filter invalid enum values and fallback to OTHER if empty', () => {
    const payload: GeminiEventPayload = {
      eventName: 'Weird Festival',
      types: ['INVALID_TYPE', 'FESTIVAL'], // one invalid, one valid
      categories: ['HALLUCINATED_CATEGORY'], // all invalid
      schedules: [
        {
          isMainSchedule: true,
          eventStartDate: '2026-08-21'
        }
      ],
      confidenceScore: 0.8
    };

    const result = transformGeminiResponseToEventInfo(payload, dummyContext);

    // INVALID_TYPE should be filtered out, leaving only FESTIVAL
    assert.deepStrictEqual(result.types, [EventType.FESTIVAL]);
    // Since categories was completely invalid/empty, it should fallback to OTHER
    assert.deepStrictEqual(result.categories, [EventCategory.OTHER]);
  });

  it('should resolve location: explicit wins over inheritedDefaultLocation', () => {
    const defaultLocation: LocationDetails = {
      coordinates: { latitude: 10, longitude: 20 },
      formattedAddress: 'Default Address',
      placeName: 'Default Place'
    };

    const payload: GeminiEventPayload = {
      eventName: 'Event With Explicit Location',
      types: ['OTHER'],
      categories: ['OTHER'],
      schedules: [],
      location: 'Explicit Location',
      confidenceScore: 0.9
    };

    const result = transformGeminiResponseToEventInfo(payload, {
      ...dummyContext,
      inheritedDefaultLocation: defaultLocation
    });

    assert.strictEqual(result.location, 'Explicit Location');
  });

  it('should resolve location: the inherited default location address or place name is copied when there is no explicit location', () => {
    const defaultLocation: LocationDetails = {
      coordinates: { latitude: 10, longitude: 20 },
      formattedAddress: 'Default Address',
      placeName: 'Default Place'
    };

    const payload: GeminiEventPayload = {
      eventName: 'Event Without Explicit Location',
      types: ['OTHER'],
      categories: ['OTHER'],
      schedules: [],
      confidenceScore: 0.9
    };

    const result = transformGeminiResponseToEventInfo(payload, {
      ...dummyContext,
      inheritedDefaultLocation: defaultLocation
    });

    assert.strictEqual(result.location, 'Default Address');

    // If formattedAddress is missing, fall back to placeName
    const defaultLocationNoAddress: LocationDetails = {
      coordinates: { latitude: 10, longitude: 20 },
      placeName: 'Default Place Only'
    };

    const resultNoAddress = transformGeminiResponseToEventInfo(payload, {
      ...dummyContext,
      inheritedDefaultLocation: defaultLocationNoAddress
    });

    assert.strictEqual(resultNoAddress.location, 'Default Place Only');
  });

  it('should resolve location: no text when nothing is inherited (curator account, Story 11.19)', () => {
    const payload: GeminiEventPayload = {
      eventName: 'Event On A Curator Account',
      types: ['OTHER'],
      categories: ['OTHER'],
      schedules: [],
      confidenceScore: 0.9
    };

    const result = transformGeminiResponseToEventInfo(payload, { ...dummyContext, inheritedDefaultLocation: undefined });

    assert.strictEqual(result.location, undefined);
  });

  it('should resolve location: undefined when neither exists', () => {
    const payload: GeminiEventPayload = {
      eventName: 'No Location Event',
      types: ['OTHER'],
      categories: ['OTHER'],
      schedules: [],
      confidenceScore: 0.9
    };

    const result = transformGeminiResponseToEventInfo(payload, dummyContext);

    assert.strictEqual(result.location, undefined);
  });

  it('should attach schedule locationDetails from resolvedScheduleLocations map', () => {
    const payload: GeminiEventPayload = {
      eventName: 'Multi-Schedule Event',
      types: ['OTHER'],
      categories: ['OTHER'],
      schedules: [
        {
          isMainSchedule: true,
          eventStartDate: '2026-08-25',
          location: 'Main Gym'
        },
        {
          isMainSchedule: false,
          eventStartDate: '2026-08-26',
          location: 'Annex'
        }
      ],
      confidenceScore: 0.9
    };

    const resolvedScheduleLocations = new Map<number, LocationDetails>();
    const annexLocationDetails: LocationDetails = {
      coordinates: { latitude: 1.23, longitude: 4.56 },
      formattedAddress: 'Resolved Annex Address'
    };
    resolvedScheduleLocations.set(1, annexLocationDetails);

    const result = transformGeminiResponseToEventInfo(payload, {
      ...dummyContext,
      resolvedScheduleLocations
    });

    assert.strictEqual(result.schedules[0].locationDetails, undefined);
    assert.deepStrictEqual(result.schedules[1].locationDetails, annexLocationDetails);
  });

  it('should attach timezone and timezoneStatus when scheduleTimezoneResolutions map is present', () => {
    const payload: GeminiEventPayload = {
      eventName: 'Timezone Event',
      types: ['OTHER'],
      categories: ['OTHER'],
      schedules: [
        {
          isMainSchedule: true,
          eventStartDate: '2026-08-25'
        },
        {
          isMainSchedule: false,
          eventStartDate: '2026-08-26'
        }
      ],
      confidenceScore: 0.9
    };

    const scheduleTimezoneResolutions = new Map();
    scheduleTimezoneResolutions.set(0, { timezone: 'America/Chicago', timezoneStatus: 'RESOLVED' });
    scheduleTimezoneResolutions.set(1, { timezone: undefined, timezoneStatus: 'NEEDS_CLARIFICATION' });

    const result = transformGeminiResponseToEventInfo(payload, {
      ...dummyContext,
      scheduleTimezoneResolutions
    });

    assert.strictEqual(result.schedules[0].timezone, 'America/Chicago');
    assert.strictEqual(result.schedules[0].timezoneStatus, 'RESOLVED');
    assert.strictEqual(result.schedules[1].timezone, undefined);
    assert.strictEqual(result.schedules[1].timezoneStatus, 'NEEDS_CLARIFICATION');
  });

  it('should leave timezone and timezoneStatus undefined when scheduleTimezoneResolutions map is omitted', () => {
    const payload: GeminiEventPayload = {
      eventName: 'Timezone Omitted Event',
      types: ['OTHER'],
      categories: ['OTHER'],
      schedules: [
        {
          isMainSchedule: true,
          eventStartDate: '2026-08-25'
        }
      ],
      confidenceScore: 0.9
    };

    const result = transformGeminiResponseToEventInfo(payload, dummyContext);

    assert.strictEqual(result.schedules[0].timezone, undefined);
    assert.strictEqual(result.schedules[0].timezoneStatus, undefined);
  });

  describe('private-contact discard enforcement (AC2, Task 3)', () => {
    const basePayload = {
      eventName: 'Contact Test Event',
      types: ['OTHER'],
      categories: ['OTHER'],
      schedules: [],
      confidenceScore: 0.9
    };

    it('passes contactInfo through unchanged for a business-contact payload (hasPrivateContact: false)', () => {
      const payload: GeminiEventPayload = {
        ...basePayload,
        hasPrivateContact: false,
        contactInfo: 'events@venue.com'
      };

      const result = transformGeminiResponseToEventInfo(payload, dummyContext);

      assert.strictEqual(result.contactInfo, 'events@venue.com');
      assert.strictEqual(result.hasPrivateContact, false);
    });

    it('discards contactInfo when hasPrivateContact is true even if contactInfo is populated (imperfect Gemini response)', () => {
      const payload: GeminiEventPayload = {
        ...basePayload,
        hasPrivateContact: true,
        contactInfo: '0812-3456-7890'
      };

      const result = transformGeminiResponseToEventInfo(payload, dummyContext);

      assert.strictEqual(result.contactInfo, undefined);
      assert.strictEqual(result.hasPrivateContact, true);
    });

    it('leaves both contactInfo and hasPrivateContact undefined/falsy when neither field is set', () => {
      const payload: GeminiEventPayload = {
        ...basePayload
      };

      const result = transformGeminiResponseToEventInfo(payload, dummyContext);

      assert.strictEqual(result.contactInfo, undefined);
      assert.ok(!result.hasPrivateContact);
    });
  });

  describe('AC4: 6 classification-outcome categories (Task 9)', () => {
    const basePayload = {
      eventName: 'Classification Outcome Event',
      types: ['OTHER'],
      categories: ['OTHER'],
      schedules: [],
      confidenceScore: 0.9
    };

    it('1. business email passes through', () => {
      const payload: GeminiEventPayload = {
        ...basePayload,
        hasPrivateContact: false,
        contactInfo: 'events@venue.com'
      };
      const result = transformGeminiResponseToEventInfo(payload, dummyContext);
      assert.strictEqual(result.contactInfo, 'events@venue.com');
      assert.strictEqual(result.hasPrivateContact, false);
    });

    it('2. official venue/PT phone passes through', () => {
      const payload: GeminiEventPayload = {
        ...basePayload,
        hasPrivateContact: false,
        contactInfo: '(021) 555-0100'
      };
      const result = transformGeminiResponseToEventInfo(payload, dummyContext);
      assert.strictEqual(result.contactInfo, '(021) 555-0100');
      assert.strictEqual(result.hasPrivateContact, false);
    });

    it('3. personal phone number is discarded', () => {
      const payload: GeminiEventPayload = {
        ...basePayload,
        hasPrivateContact: true,
        contactInfo: '0812-3456-7890'
      };
      const result = transformGeminiResponseToEventInfo(payload, dummyContext);
      assert.strictEqual(result.contactInfo, undefined);
      assert.strictEqual(result.hasPrivateContact, true);
    });

    it('4. personal email is discarded', () => {
      const payload: GeminiEventPayload = {
        ...basePayload,
        hasPrivateContact: true,
        contactInfo: 'someone@gmail.com'
      };
      const result = transformGeminiResponseToEventInfo(payload, dummyContext);
      assert.strictEqual(result.contactInfo, undefined);
      assert.strictEqual(result.hasPrivateContact, true);
    });

    it('5. wa.me link is discarded, same as a raw phone number', () => {
      const payload: GeminiEventPayload = {
        ...basePayload,
        hasPrivateContact: true,
        contactInfo: 'https://wa.me/6281234567890'
      };
      const result = transformGeminiResponseToEventInfo(payload, dummyContext);
      assert.strictEqual(result.contactInfo, undefined);
      assert.strictEqual(result.hasPrivateContact, true);
    });

    it('6. no contact info at all leaves both fields falsy/undefined', () => {
      const payload: GeminiEventPayload = {
        ...basePayload
      };
      const result = transformGeminiResponseToEventInfo(payload, dummyContext);
      assert.strictEqual(result.contactInfo, undefined);
      assert.ok(!result.hasPrivateContact);
    });
  });

  describe('performer-contact/photo leakage regression fixtures (Story 3.6j, AC3/AC4)', () => {
    it('should never surface a performer\'s contact detail in any output field, while preserving the performer\'s name', () => {
      // Simulated source caption: "Live music by DJ Nova! Book this artist via 0812-3456-7890."
      // This payload represents a correctly-behaved extraction: the prompt (Story 3.6j, Task 1)
      // instructs Gemini to extract the performer's name but never copy their contact detail into
      // any field. This fixture proves the transform pipeline itself doesn't reintroduce the leak.
      const contactSentinel = '0812-3456-7890';

      const payload: GeminiEventPayload = {
        eventName: 'Live Music Night',
        types: ['PERFORMANCE'],
        categories: ['MUSIC'],
        schedules: [
          {
            isMainSchedule: true,
            eventStartDate: '2026-09-10',
            title: 'Live Music Night',
            performers: ['DJ Nova'],
            location: 'The Venue'
          }
        ],
        location: 'The Venue',
        organizerName: 'The Venue Management',
        contactInfo: 'events@thevenue.com',
        description: 'Come enjoy a night of live music!',
        confidenceScore: 0.95
      };

      const result = transformGeminiResponseToEventInfo(payload, dummyContext);

      // Performer name is preserved.
      assert.ok(result.schedules[0].performers?.includes('DJ Nova'));

      // The contact sentinel must not appear anywhere in the output.
      assert.ok(!result.description?.includes(contactSentinel));
      assert.ok(!result.contactInfo?.includes(contactSentinel));
      assert.ok(!result.organizerName?.includes(contactSentinel));
      assert.ok(!result.location?.includes(contactSentinel));
      for (const schedule of result.schedules) {
        assert.ok(!schedule.title?.includes(contactSentinel));
        assert.ok(!schedule.location?.includes(contactSentinel));
        assert.ok(!schedule.performers?.some((p) => p.includes(contactSentinel)));
      }
    });

    it('should never surface a performer\'s photo URL in any output field', () => {
      // Simulated source caption: "Live music by DJ Nova! Check out her photo: https://instagram.com/p/abc123photo"
      // Same pattern as the contact-sentinel fixture above, but for a performer photo URL --
      // there is no dedicated schema field for a performer photo, so this proves the pipeline
      // never lets one leak into a free-text field either.
      const photoUrlSentinel = 'https://instagram.com/p/abc123photo';

      const payload: GeminiEventPayload = {
        eventName: 'Live Music Night',
        types: ['PERFORMANCE'],
        categories: ['MUSIC'],
        schedules: [
          {
            isMainSchedule: true,
            eventStartDate: '2026-09-10',
            title: 'Live Music Night',
            performers: ['DJ Nova'],
            location: 'The Venue'
          }
        ],
        location: 'The Venue',
        organizerName: 'The Venue Management',
        contactInfo: 'events@thevenue.com',
        description: 'Come enjoy a night of live music!',
        confidenceScore: 0.95
      };

      const result = transformGeminiResponseToEventInfo(payload, dummyContext);

      assert.ok(result.schedules[0].performers?.includes('DJ Nova'));

      assert.ok(!result.description?.includes(photoUrlSentinel));
      assert.ok(!result.contactInfo?.includes(photoUrlSentinel));
      assert.ok(!result.organizerName?.includes(photoUrlSentinel));
      assert.ok(!result.location?.includes(photoUrlSentinel));
      for (const schedule of result.schedules) {
        assert.ok(!schedule.title?.includes(photoUrlSentinel));
        assert.ok(!schedule.location?.includes(photoUrlSentinel));
        assert.ok(!schedule.performers?.some((p) => p.includes(photoUrlSentinel)));
      }
    });
  });

  describe("children's-data keyword filter suppression (Story 3.6k, AC1, Task 2)", () => {
    const multiScheduleMatchedPayload: GeminiEventPayload = {
      eventName: 'Lomba Tari Anak Sanggar Melati',
      types: ['PERFORMANCE'],
      categories: ['ARTS_AND_CULTURE'],
      schedules: [
        {
          isMainSchedule: true,
          eventStartDate: '2026-09-10',
          title: 'Main Performance',
          performers: ['Aisyah', 'Budi'],
          location: 'Gedung Kesenian'
        },
        {
          isMainSchedule: false,
          eventStartDate: '2026-09-11',
          title: 'Rehearsal Showcase',
          performers: ['Citra'],
          location: 'Aula Sekolah'
        }
      ],
      location: 'Gedung Kesenian',
      organizerName: 'Sanggar Melati',
      description: 'Lomba tari untuk anak-anak usia SD',
      confidenceScore: 0.9
    };

    it('suppresses performers on every schedule when sourcePostText matches the keyword filter', () => {
      const result = transformGeminiResponseToEventInfo(multiScheduleMatchedPayload, {
        ...dummyContext,
        sourcePostText: 'Ayo daftar Lomba Tari Anak Sanggar Melati untuk siswa SD!'
      });

      assert.strictEqual(result.schedules[0].performers, undefined);
      assert.strictEqual(result.schedules[1].performers, undefined);

      // Every other field passes through unchanged.
      assert.strictEqual(result.eventName, 'Lomba Tari Anak Sanggar Melati');
      assert.strictEqual(result.location, 'Gedung Kesenian');
      assert.strictEqual(result.organizerName, 'Sanggar Melati');
      assert.strictEqual(result.description, 'Lomba tari untuk anak-anak usia SD');
      assert.strictEqual(result.schedules[0].title, 'Main Performance');
      assert.strictEqual(result.schedules[0].location, 'Gedung Kesenian');
      assert.strictEqual(result.schedules[1].title, 'Rehearsal Showcase');
      assert.strictEqual(result.schedules[1].location, 'Aula Sekolah');
    });

    it('leaves performers unchanged when sourcePostText does not match the keyword filter (regression)', () => {
      const result = transformGeminiResponseToEventInfo(multiScheduleMatchedPayload, {
        ...dummyContext,
        sourcePostText: 'Join us for a fun evening of live dance performances!'
      });

      assert.deepStrictEqual(result.schedules[0].performers, ['Aisyah', 'Budi']);
      assert.deepStrictEqual(result.schedules[1].performers, ['Citra']);
    });

    it('uses a precomputed childrensDataMatch verdict over sourcePostText, so a caller without the caption keeps the suppression (re-extract Apply)', () => {
      const suppressed = transformGeminiResponseToEventInfo(multiScheduleMatchedPayload, { ...dummyContext, childrensDataMatch: true });
      assert.strictEqual(suppressed.schedules[0].performers, undefined);
      assert.strictEqual(suppressed.schedules[1].performers, undefined);

      const kept = transformGeminiResponseToEventInfo(multiScheduleMatchedPayload, {
        ...dummyContext,
        childrensDataMatch: false,
        sourcePostText: 'Ayo daftar Lomba Tari Anak Sanggar Melati untuk siswa SD!'
      });
      assert.deepStrictEqual(kept.schedules[0].performers, ['Aisyah', 'Budi'], 'an explicit false wins over a matching text');
    });

    it('behaves exactly as before (no suppression) when sourcePostText is absent, for backward compatibility', () => {
      const result = transformGeminiResponseToEventInfo(multiScheduleMatchedPayload, dummyContext);

      assert.deepStrictEqual(result.schedules[0].performers, ['Aisyah', 'Budi']);
      assert.deepStrictEqual(result.schedules[1].performers, ['Citra']);
    });
  });

  describe('links sanitization (Story 0.37, AC2, Task 2)', () => {
    const basePayload = {
      eventName: 'Links Test Event',
      types: ['OTHER'],
      categories: ['OTHER'],
      schedules: [],
      confidenceScore: 0.9
    };

    it('threads sanitized links through when payload.links is a valid array', () => {
      const payload: GeminiEventPayload = {
        ...basePayload,
        links: [
          { url: 'https://example.com/tickets', label: 'Tickets' },
          { url: 'javascript:alert(1)' }
        ]
      };

      const result = transformGeminiResponseToEventInfo(payload, dummyContext);

      assert.deepStrictEqual(result.links, [{ url: 'https://example.com/tickets', label: 'Tickets' }]);
    });

    it('leaves links undefined when payload.links is absent', () => {
      const payload: GeminiEventPayload = { ...basePayload };

      const result = transformGeminiResponseToEventInfo(payload, dummyContext);

      assert.strictEqual(result.links, undefined);
    });

    it('leaves links undefined when payload.links contains only invalid entries', () => {
      const payload: GeminiEventPayload = {
        ...basePayload,
        links: [{ url: 'not a url' }]
      };

      const result = transformGeminiResponseToEventInfo(payload, dummyContext);

      assert.strictEqual(result.links, undefined);
    });
  });

  describe('registration options (Story 12.1, AC2/AC3)', () => {
    const basePayload: GeminiEventPayload = {
      eventName: 'Options Test Event',
      types: ['OTHER'],
      categories: ['OTHER'],
      schedules: [],
      confidenceScore: 0.9,
      links: [{ url: 'https://forms.gle/abc', label: 'Daftar' }, { url: 'https://instagram.com/acme' }]
    };

    it('carries the registration options picked from the links, with the caption deciding the source', () => {
      const inCaption = transformGeminiResponseToEventInfo(basePayload, { ...dummyContext, sourcePostText: 'Daftar: forms.gle/abc' });
      assert.deepStrictEqual(inCaption.registrationOptions, [
        { type: 'LINK', url: 'https://forms.gle/abc', label: 'Daftar', source: 'CAPTION', lowConfidence: false }
      ]);
      const fromImage = transformGeminiResponseToEventInfo(basePayload, dummyContext);
      assert.deepStrictEqual(fromImage.registrationOptions?.map((o) => [o.source, o.lowConfidence]), [['IMAGE', true]]);
    });

    it('omits the key when no link qualifies', () => {
      const result = transformGeminiResponseToEventInfo(
        { ...basePayload, links: [{ url: 'https://instagram.com/acme' }] },
        dummyContext
      );
      assert.ok(!('registrationOptions' in result));
    });

    it('a context list wins over the rule, and an empty one means none', () => {
      const draft = { type: 'LINK' as const, url: 'https://tally.so/x', label: null, source: 'QR' as never, lowConfidence: false };
      const wins = transformGeminiResponseToEventInfo(basePayload, { ...dummyContext, registrationOptions: [draft] });
      assert.deepStrictEqual(wins.registrationOptions, [draft]);
      const none = transformGeminiResponseToEventInfo(basePayload, { ...dummyContext, registrationOptions: [] });
      assert.ok(!('registrationOptions' in none));
    });
  });

  describe('Story 3.6s — per-event fields and no-shared-mutable-state (Task 6.2)', () => {
    it('threads organizerHandle and schedule.applicableDaysOfWeek through unchanged', () => {
      const payload: GeminiEventPayload = {
        eventName: 'Weekly Market',
        types: ['OTHER'],
        categories: ['OTHER'],
        schedules: [
          {
            isMainSchedule: true,
            eventStartDate: '2026-10-01',
            eventEndDate: '2026-10-31',
            applicableDaysOfWeek: ['FRI', 'SAT']
          }
        ],
        confidenceScore: 0.9,
        organizerHandle: '@weeklymarket'
      };

      const result = transformGeminiResponseToEventInfo(payload, dummyContext);

      assert.strictEqual(result.organizerHandle, '@weeklymarket');
      assert.deepStrictEqual(result.schedules[0].applicableDaysOfWeek, ['FRI', 'SAT']);
    });

    it('Story 11.34: copies datePrecision onto the schedule only for a month row (a day, null or absent value leaves the key out)', () => {
      const schedule = { isMainSchedule: true, eventStartDate: '2027-05-01', eventEndDate: '2027-05-31' };
      const payload: GeminiEventPayload = {
        eventName: 'Fictional Fair',
        types: ['OTHER'],
        categories: ['OTHER'],
        schedules: [{ ...schedule, datePrecision: 'month' }, { ...schedule, datePrecision: 'day' }, { ...schedule, datePrecision: null }, { ...schedule }],
        confidenceScore: 0.9
      };
      const result = transformGeminiResponseToEventInfo(payload, dummyContext);
      assert.strictEqual(result.schedules[0].datePrecision, 'month');
      for (const index of [1, 2, 3]) assert.ok(!('datePrecision' in result.schedules[index]), `schedule ${index}`);
    });

    it('calling the function twice in sequence with different events never leaks state between calls', () => {
      // Directly answers the wave plan's own pre-flagged concern ("confirm [per-event guards]
      // are not shared mutable state across events") -- process-ai-job.ts's new per-event loop
      // (Task 7.3) calls this function once per event in the same payload, so a shared-state bug
      // here would silently cross-contaminate sibling events' private-contact/performer data.
      const eventWithPrivateContact: GeminiEventPayload = {
        eventName: 'Event A (private contact)',
        types: ['OTHER'],
        categories: ['OTHER'],
        schedules: [{ isMainSchedule: true, eventStartDate: '2026-10-05', performers: ['DJ A'] }],
        confidenceScore: 0.9,
        hasPrivateContact: true,
        contactInfo: '0812-0000-0000'
      };

      const eventWithoutPrivateContact: GeminiEventPayload = {
        eventName: 'Event B (business contact)',
        types: ['OTHER'],
        categories: ['OTHER'],
        schedules: [{ isMainSchedule: true, eventStartDate: '2026-10-06', performers: ['DJ B'] }],
        confidenceScore: 0.9,
        hasPrivateContact: false,
        contactInfo: 'events@venueb.com'
      };

      const resultA = transformGeminiResponseToEventInfo(eventWithPrivateContact, dummyContext);
      const resultB = transformGeminiResponseToEventInfo(eventWithoutPrivateContact, dummyContext);

      // Each call's result reflects only its own input.
      assert.strictEqual(resultA.contactInfo, undefined);
      assert.strictEqual(resultA.hasPrivateContact, true);
      assert.strictEqual(resultA.eventName, 'Event A (private contact)');
      assert.deepStrictEqual(resultA.schedules[0].performers, ['DJ A']);

      assert.strictEqual(resultB.contactInfo, 'events@venueb.com');
      assert.strictEqual(resultB.hasPrivateContact, false);
      assert.strictEqual(resultB.eventName, 'Event B (business contact)');
      assert.deepStrictEqual(resultB.schedules[0].performers, ['DJ B']);

      // Re-assert A is still unaffected after B ran (catches state leaking the other direction).
      assert.strictEqual(resultA.contactInfo, undefined);
      assert.deepStrictEqual(resultA.schedules[0].performers, ['DJ A']);
    });
  });
});

describe('transformGeminiResponseToEventInfo: registration phones and the contact scrub (Story 12.8)', () => {
  // Fictional: the numbers are in the +62 8xx range and belong to no one.
  const context = {
    postId: 'post-123',
    sourceSocialMediaAccountId: 'account-abc',
    resolvedScheduleLocations: new Map<number, LocationDetails>()
  };
  const detected = [{ e164: '+6281234567890', role: 'reg' as const, source: 'text' as const }];
  const payload: GeminiEventPayload = {
    eventName: 'Fun Run',
    types: ['SPORT'],
    categories: ['SPORTS'],
    schedules: [{ isMainSchedule: true, eventStartDate: '2026-11-14' }],
    description: 'Daftar 0812-3456-7890',
    contactInfo: 'Kantor (021) 555-0100, panitia 0812-3456-7890',
    confidenceScore: 0.9
  };

  it('scrubs free text and removes the detected number from contactInfo even when no option is stored', () => {
    const result = transformGeminiResponseToEventInfo(payload, { ...context, detectedPhones: detected, postEventCount: 2 });
    assert.equal(result.description, 'Daftar [removed]');
    assert.equal(result.contactInfo, 'Kantor (021) 555-0100, panitia [removed]');
    assert.equal(result.registrationOptions, undefined);
  });

  it('attaches the phone option when the post yields exactly one event', () => {
    const result = transformGeminiResponseToEventInfo(payload, { ...context, detectedPhones: detected, postEventCount: 1 });
    assert.deepEqual(result.registrationOptions, [
      { type: 'PHONE', phoneE164: '+6281234567890', url: null, label: 'Register', source: 'CAPTION', lowConfidence: false }
    ]);
  });

  it('the stepped path (no count) attaches no phone, and an explicit list still wins, including []', () => {
    assert.equal(transformGeminiResponseToEventInfo(payload, { ...context, detectedPhones: detected }).registrationOptions, undefined);
    assert.equal(
      transformGeminiResponseToEventInfo(payload, { ...context, detectedPhones: detected, postEventCount: 1, registrationOptions: [] }).registrationOptions,
      undefined
    );
  });

  it('hasPrivateContact still discards contactInfo entirely', () => {
    const result = transformGeminiResponseToEventInfo({ ...payload, hasPrivateContact: true }, { ...context, detectedPhones: detected, postEventCount: 1 });
    assert.equal(result.contactInfo, undefined);
  });
});

describe('transformGeminiResponseToEventInfo: decoded QR links (Story 12.2)', () => {
  const context = {
    postId: 'post-123',
    sourceSocialMediaAccountId: 'account-abc',
    resolvedScheduleLocations: new Map<number, LocationDetails>()
  };
  const payload: GeminiEventPayload = {
    eventName: 'Fun Run',
    types: ['SPORT'],
    categories: ['SPORTS'],
    schedules: [{ isMainSchedule: true, eventStartDate: '2026-11-14' }],
    links: [{ url: 'https://tickets.example.org/run/', label: 'Daftar di sini' }],
    confidenceScore: 0.9
  };
  const qr = ['https://tickets.example.org/run?utm=1', 'https://forms.example.net/join'];

  it('appends the QR drafts after the caption links, skipping a URL the rule already picked', () => {
    const result = transformGeminiResponseToEventInfo(payload, { ...context, sourcePostText: 'see tickets.example.org/run', decodedQrPayloads: qr, postEventCount: 1 });
    assert.deepEqual(result.registrationOptions, [
      { type: 'LINK', url: 'https://tickets.example.org/run/', label: 'Daftar di sini', source: 'CAPTION', lowConfidence: false },
      { type: 'LINK', url: 'https://forms.example.net/join', label: null, source: 'QR', lowConfidence: true }
    ]);
  });

  it('attaches none for two events or an absent count, and with no payloads the message is unchanged', () => {
    const two = transformGeminiResponseToEventInfo(payload, { ...context, decodedQrPayloads: qr, postEventCount: 2 });
    const absent = transformGeminiResponseToEventInfo(payload, { ...context, decodedQrPayloads: qr });
    const none = transformGeminiResponseToEventInfo(payload, { ...context, postEventCount: 1 });
    assert.deepEqual(two.registrationOptions?.map((o) => o.source), ['IMAGE']);
    assert.deepEqual(absent, two);
    assert.deepEqual(none, two);
  });

  it('an explicit registrationOptions list wins over the decoded payloads, including []', () => {
    const result = transformGeminiResponseToEventInfo(payload, { ...context, decodedQrPayloads: qr, postEventCount: 1, registrationOptions: [] });
    assert.equal(result.registrationOptions, undefined);
  });
});
