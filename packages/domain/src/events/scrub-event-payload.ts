import { removeIndonesianMobileNumbers, removeKnownNumbers } from '../contact/remove-known-numbers.js';
import { REMOVED, scrubContactData } from '../contact/scrub-contact-data.js';
import { sanitizeEventLinks } from './sanitize-event-links.js';
import type { GeminiEventPayload, GeminiSchedulePayload } from './types.js';

/**
 * How a free-text field of an extracted event is treated (Story 12.8 AC 4, 5):
 * - `scrub`: every string in it passes `scrubContactData` (a number, email or WhatsApp URL becomes `[removed]`).
 * - `contact`: `contactInfo` only; official office numbers (landlines) stay, every Indonesian mobile number is removed (the detector's
 *   numbers in every written form, and any the detector dropped).
 * - `links`: `sanitizeEventLinks` (a link whose URL carries a phone number is dropped, labels are scrubbed).
 * - `handle`: an `@handle` that embeds a number becomes `[removed]` (it is only used to look an account up).
 * - `exempt`: left as it is, with the reason written next to the field.
 */
export type EventFieldPolicy = 'scrub' | 'contact' | 'exempt' | 'schedules' | 'links' | 'handle';

/**
 * One entry for every field of `GeminiEventPayload`: a field added to the type without an entry here does not compile (the record is
 * exhaustive), so no new free-text field can skip the scrub unnoticed.
 */
export const EVENT_FIELD_POLICY: Readonly<Record<keyof GeminiEventPayload, EventFieldPolicy>> = {
  eventName: 'scrub',
  types: 'exempt', // enum values
  categories: 'exempt', // enum values
  schedules: 'schedules', // per-field map below
  location: 'scrub',
  locationKeywords: 'scrub',
  locationCountryCode: 'exempt', // ISO-2 code
  organizerName: 'scrub',
  contactInfo: 'contact',
  hasPrivateContact: 'exempt', // boolean
  description: 'scrub',
  confidenceScore: 'exempt', // number
  links: 'links', // `sanitizeEventLinks` drops a link whose URL carries a phone number and scrubs link labels (Story 12.8, AC 4)
  minScheduleCount: 'exempt', // number
  expectedScheduleNames: 'scrub',
  organizerHandle: 'handle', // an @handle used to match the organizer account; one that embeds a number is removed
  prizes: 'scrub',
  promos: 'scrub',
  inclusions: 'scrub',
  isFree: 'exempt', // boolean
  coreEventName: 'scrub',
  activityType: 'exempt', // enum value
  registrationAudience: 'exempt', // enum value
  participationMode: 'exempt', // enum value
  eventTiers: 'scrub'
};

/** The same map for one schedule of the payload. */
export const SCHEDULE_FIELD_POLICY: Readonly<Record<keyof GeminiSchedulePayload, Exclude<EventFieldPolicy, 'contact' | 'schedules' | 'links' | 'handle'>>> = {
  isMainSchedule: 'exempt', // boolean
  stage: 'exempt', // enum value
  eventStartDate: 'exempt', // date: never altered
  eventEndDate: 'exempt', // date
  eventStartTime: 'exempt', // time: never altered
  eventEndTime: 'exempt', // time
  title: 'scrub',
  performers: 'scrub',
  location: 'scrub',
  locationKeywords: 'scrub',
  locationCountryCode: 'exempt', // ISO-2 code
  ticketPrice: 'scrub',
  applicableDaysOfWeek: 'exempt', // enum values
  datePrecision: 'exempt' // enum value (Story 11.34)
};

/** Scrubs every string inside a value (string, array, plain object); numbers, booleans and null pass through. */
function scrubValue<T>(value: T): T {
  if (typeof value === 'string') {
    return scrubContactData(value).text as T;
  }
  if (Array.isArray(value)) {
    return value.map((item: unknown) => scrubValue(item)) as T;
  }
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, scrubValue(item)])) as T;
  }
  return value;
}

function scrubSchedule(schedule: GeminiSchedulePayload): GeminiSchedulePayload {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(schedule)) {
    // Fail closed: a key the policy does not name (the model may return one the types do not know) is scrubbed, never copied as is.
    const policy = Object.hasOwn(SCHEDULE_FIELD_POLICY, key) ? SCHEDULE_FIELD_POLICY[key as keyof GeminiSchedulePayload] : 'scrub';
    result[key] = policy === 'scrub' ? scrubValue(value) : value;
  }
  return result as unknown as GeminiSchedulePayload;
}

/**
 * Scrubs the free-text fields of one extracted event (Story 12.8 AC 4, 5, 7): the one function behind the transform and the re-extract
 * preview's stored copy. `detectedE164` are the numbers `detectRegistrationPhones` found in the same post; they are removed from
 * `contactInfo` in every written form, while any other number there (an office landline) stays. Pure; returns a new object. Idempotent.
 */
export function scrubExtractedEvent(event: GeminiEventPayload, detectedE164: readonly string[]): GeminiEventPayload {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(event)) {
    // Fail closed: a key the policy does not name is scrubbed, never copied as is.
    // `Object.hasOwn`: a key such as `constructor` or `toString` must not find a function inherited from `Object.prototype`.
    const policy = Object.hasOwn(EVENT_FIELD_POLICY, key) ? EVENT_FIELD_POLICY[key as keyof GeminiEventPayload] : 'scrub';
    if (policy === 'scrub') {
      result[key] = scrubValue(value);
    } else if (policy === 'schedules') {
      // A `schedules` that is not an array (the model may return `null` or an object) is scrubbed as free text, never copied and never
      // thrown on: the job must not abort on a malformed field.
      result[key] = Array.isArray(value) ? value.map(scrubSchedule) : scrubValue(value);
    } else if (policy === 'links') {
      const links = sanitizeEventLinks(value as GeminiEventPayload['links']);
      if (links !== undefined) {
        result[key] = links;
      }
    } else if (policy === 'handle') {
      result[key] = typeof value === 'string' && scrubContactData(`@${value.replace(/^@/, '')}`).removed > 0 ? REMOVED : value;
    } else if (policy === 'contact') {
      // The detected numbers first (every written form), then any other Indonesian mobile number: one the detector dropped is scrubbed
      // from the other fields, so it must not stay here. An office landline never matches and stays.
      // Not a string (a malformed model value): scrubbed like any other free text, never copied as is.
      result[key] = typeof value === 'string' ? removeIndonesianMobileNumbers(removeKnownNumbers(value, detectedE164)) : scrubValue(value);
    } else {
      result[key] = value;
    }
  }
  return result as unknown as GeminiEventPayload;
}

/**
 * Scrubs one model text that sits outside the event fields (the post title, Story 12.8 AC 7, AC 11). Same rule as a `scrub` field; `null`
 * and `undefined` pass through. The post's `groupingReason` is an enum (the response schema allows only its values), so it needs none.
 */
export function scrubPostText<T extends string | null | undefined>(text: T): T {
  return (typeof text === 'string' ? scrubContactData(text).text : text) as T;
}
