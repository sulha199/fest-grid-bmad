import { removeKnownNumbers } from '../contact/remove-known-numbers.js';
import { scrubContactData } from '../contact/scrub-contact-data.js';
import type { GeminiEventPayload, GeminiSchedulePayload } from './types.js';

/**
 * How a free-text field of an extracted event is treated (Story 12.8 AC 4, 5):
 * - `scrub`: every string in it passes `scrubContactData` (a number, email or WhatsApp URL becomes `[removed]`).
 * - `contact`: `contactInfo` only; official office numbers stay, the numbers the detector found in the same post are removed.
 * - `exempt`: left as it is, with the reason written next to the field.
 */
export type EventFieldPolicy = 'scrub' | 'contact' | 'exempt' | 'schedules';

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
  links: 'exempt', // URLs pass `sanitizeEventLinks`; a WhatsApp number link never becomes a `LINK` option
  minScheduleCount: 'exempt', // number
  expectedScheduleNames: 'scrub',
  organizerHandle: 'exempt', // an @handle used to match the organizer account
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
export const SCHEDULE_FIELD_POLICY: Readonly<Record<keyof GeminiSchedulePayload, Exclude<EventFieldPolicy, 'contact' | 'schedules'>>> = {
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
  applicableDaysOfWeek: 'exempt' // enum values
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
    const policy = SCHEDULE_FIELD_POLICY[key as keyof GeminiSchedulePayload] ?? 'scrub';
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
    const policy = EVENT_FIELD_POLICY[key as keyof GeminiEventPayload] ?? 'scrub';
    if (policy === 'scrub') {
      result[key] = scrubValue(value);
    } else if (policy === 'schedules') {
      result[key] = (value as GeminiSchedulePayload[]).map(scrubSchedule);
    } else if (policy === 'contact') {
      result[key] = typeof value === 'string' ? removeKnownNumbers(value, detectedE164) : value;
    } else {
      result[key] = value;
    }
  }
  return result as unknown as GeminiEventPayload;
}
