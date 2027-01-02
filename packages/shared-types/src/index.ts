/** ISO 8601 date string (e.g. "2024-10-15T14:30:00Z") */
export type DateTimeIso = string & {};
/** ISO 8601 date string without time (e.g. "2024-10-15") */
export type DateOnlyIso = string & {};
/** ISO 8601 time string without date (e.g. "14:30:00") */
export type TimeOnlyIso = string & {}; // e.g. "14:30:00"

export interface User {
  id: string;
  email: string;
  name?: string;
  deletedAt?: DateTimeIso; // Soft delete support
  /** Fallback timezone used for event timezone inference when location-based lookup is unavailable or ambiguous */
  timezone?: string;
}

export enum EventType {
  EXHIBITION = 'EXHIBITION',         // Art shows, trade shows
  COMPETITION = 'COMPETITION',        // Tournaments, contests
  FESTIVAL = 'FESTIVAL',           // Multi-day cultural or music festivals
  PERFORMANCE = 'PERFORMANCE',        // Concerts, plays, stand-up
  WORKSHOP = 'WORKSHOP',           // Classes, hands-on activities
  SEMINAR = 'SEMINAR',            // Talks, lectures, conferences
  MARKET = 'MARKET',             // Farmers' markets, bazaars
  GATHERING = 'GATHERING',          // Community meetups, parties
  PROMOTION = 'PROMOTION',          // Product launches, sales events
  FUNDRAISER = 'FUNDRAISER',         // Charity events, galas, auctions (New)
  CIVIC = 'CIVIC',              // Town halls, public forums (New)
  ACTIVITY = 'ACTIVITY',          // Fun runs, mass workouts, hikes: take part, no ranked winners (Story 11.27)
  PUBLIC_SERVICE = 'PUBLIC_SERVICE', // Notices of public services (vehicle-tax discount, mobile SIM service): set by code from the second call (Story 11.39)
  OTHER = 'OTHER'
}

// Per-value prose definitions live in EVENT_CATEGORY_DEFINITIONS (./event-category-definitions.ts)
// -- the one source both Gemini-facing prompts render from (AD-44 Rule 3/4). Do not add per-value
// prose comments back here; update that file instead.
export enum EventCategory {
  MUSIC = 'MUSIC',
  ARTS_AND_CULTURE = 'ARTS_AND_CULTURE',
  FOOD_AND_DRINK = 'FOOD_AND_DRINK',
  SPORTS_AND_FITNESS = 'SPORTS_AND_FITNESS',
  FAMILY_AND_KIDS = 'FAMILY_AND_KIDS',
  HOBBIES_AND_INTERESTS = 'HOBBIES_AND_INTERESTS',
  BUSINESS_AND_NETWORKING = 'BUSINESS_AND_NETWORKING',
  HEALTH_AND_WELLNESS = 'HEALTH_AND_WELLNESS',
  HOLIDAY = 'HOLIDAY',
  CHARITY_AND_CAUSES = 'CHARITY_AND_CAUSES',
  CIVIC_AND_COMMUNITY = 'CIVIC_AND_COMMUNITY',
  RELIGION_AND_SPIRITUALITY = 'RELIGION_AND_SPIRITUALITY',
  TECHNOLOGY = 'TECHNOLOGY',
  TRAVEL_AND_TOURISM = 'TRAVEL_AND_TOURISM',
  EDUCATION = 'EDUCATION',
  CAREER = 'CAREER',
  AUTOMOTIVE = 'AUTOMOTIVE',
  HOME_AND_LIVING = 'HOME_AND_LIVING',
  FASHION_AND_BEAUTY = 'FASHION_AND_BEAUTY',
  FINANCE_AND_INVESTMENT = 'FINANCE_AND_INVESTMENT',
  GADGETS_AND_DEVICES = 'GADGETS_AND_DEVICES',
  SCIENCE_AND_ENGINEERING = 'SCIENCE_AND_ENGINEERING',
  PARENTING = 'PARENTING',
  NATURE_AND_ADVENTURE = 'NATURE_AND_ADVENTURE',
  OTHER = 'OTHER'
}

// Story 11.27 (owner, 2026-12-23): types the main extraction prompt and schema do not offer; code sets them after the
// post-extraction call (`applyParticipationModeToTypes` in packages/domain).
// Story 11.39 (owner, 2026-12-25): `PUBLIC_SERVICE` joins them; code adds it from the second call's `publicService` answer
// (`applyPublicServiceToTypes`), so the main prompt, schema and fingerprint do not move.
export const CODE_DERIVED_EVENT_TYPES: readonly string[] = [EventType.ACTIVITY, EventType.PUBLIC_SERVICE];

// Story 11.27 (deploy order): the web deploys 2.5 to 3 minutes BEFORE the API, so a new enum value must not be OFFERED as
// an input (filter chip, correction option) until the API accepts it. Labels and display are never held. Every list in
// apps/web and packages/ui that offers EventType or EventCategory values as an input reads this ONE constant through
// `withoutHeldInputValues` (a source-scan ratchet in apps/web fails otherwise).
// History: Story 11.28 (owner, 2026-12-24) lifted the hold and the constant was EMPTY. It stays the one place the web's offering
// lists read through, for the next value that needs a deploy-order hold; putting a value back is a deploy-order decision the
// owner takes. It is NOT the AI-filter prompt's hold: see `AI_FILTER_HELD_ENUM_VALUES` below.
// Story 11.39 (owner, 2026-12-25) put the hold back for `PUBLIC_SERVICE` (the web must not offer it as an input before the
// API serializes it). Story 11.40 (owner, 2026-12-29) lifted it after Story 11.39's deploy: the constant is EMPTY again, so every
// list offers all EventType and EventCategory values. Labels and display are never held.
export const HELD_INPUT_ENUM_VALUES: readonly string[] = [];

/**
 * The values a list may offer as an input: `values` without the held ones, except any value in `keep` (a held value the
 * edited event already carries, so a moderator can see and remove it). Compares by string value: the generated GraphQL enums
 * and these enums hold the same strings.
 */
export function withoutHeldInputValues<T extends string>(values: readonly T[], keep: readonly string[] = []): T[] {
  return values.filter((value) => !HELD_INPUT_ENUM_VALUES.includes(value) || keep.includes(value));
}

// Story 11.28 (owner, 2026-12-23, confirmed 2026-12-24): the AI-filter prompt keeps holding the three values out until the
// Story 11.29 backfill has run and the follow-up story (backlog IDEA-261224-oac) re-enables the AI entry points. This is a
// separate hold from `HELD_INPUT_ENUM_VALUES` (the web offering lists): lifting one never lifts the other. Read only by the
// AI-filter prompt builder (apps/backend) and the AI-filter response transform (packages/domain).
// Story 11.39 adds `PUBLIC_SERVICE` (lifted with the same follow-up, IDEA-261224-oac).
export const AI_FILTER_HELD_ENUM_VALUES: readonly string[] = [
  EventType.ACTIVITY,
  EventType.PUBLIC_SERVICE,
  EventCategory.PARENTING,
  EventCategory.NATURE_AND_ADVENTURE
];

/** `values` without the ones the AI-filter prompt holds out. Compares by string value, like `withoutHeldInputValues`. */
export function withoutAIFilterHeldValues<T extends string>(values: readonly T[]): T[] {
  return values.filter((value) => !AI_FILTER_HELD_ENUM_VALUES.includes(value));
}

export interface Coordinates {
  latitude: number;
  longitude: number;
}

export type GeolocationProvider = 'GEOAPIFY';

/**
 * How a schedule's coordinates were found (slice 2a of the location keywords): `kw1`/`kw2` by the first/second step of the keywords
 * ladder, `fb1`/`fb2` by the code-cleaned text ladder (a text without keywords), `none` when lookups ran and found nothing plausible,
 * `skipped` when they could not run (request budget spent or a geocoder outage), `online` when the location text is online-only and no
 * lookup was made (written by Story 11.9), `account_default` when the schedule inherited the account's default location (written by Story 11.19, only for a
 * CONFIRMED ORGANIZER_VENUE_EVENT deciding account, and only when the schedule and the event have no location text of their own). Null in the database = never attempted.
 */
export type LocationResolution = 'kw1' | 'kw2' | 'fb1' | 'fb2' | 'none' | 'skipped' | 'online' | 'account_default';

/**
 * The phase of an event a schedule row stands for (AD-58 Rule 1). `event` is a day of the event itself; the others are the lead-up phases.
 * `other` is kept for a moderator or the model: the title rule (`classifyStage`, Story 11.5) never returns it. The column and the stage guard
 * are written by Stories 11.3 and 11.4; the GraphQL enum has the same six values in the same spelling.
 */
export type ScheduleStage = 'event' | 'registration' | 'submission' | 'announcement' | 'preparation' | 'other';

/**
 * Where a schedule row's `stage` came from (AD-58, column `schedules.stage_source`, Story 11.3). `default` = never set (the column default),
 * `model` = the extraction, `rule_v2` = the title rule (`classifyStage`), `moderator` = a person; a moderator-set stage is never overwritten.
 */
export type ScheduleStageSource = 'default' | 'model' | 'rule_v2' | 'moderator';

/** The six stage values of the frozen main prompt (RC) and of the `schedules.stage` CHECK (AD-58). */
export const SCHEDULE_STAGES = ['event', 'registration', 'submission', 'announcement', 'preparation', 'other'] as const;

/**
 * Story 11.33 (AD-58 planned amendment 1): how exact a schedule's date is. `month` rows run from the first to the last day of one month
 * (`schedules.date_precision` CHECK). The writer of `month` is `applyMonthPrecision` on extraction output (built by Story 11.34, live after its replay gate passes); every other row is `day`.
 */
export const DATE_PRECISIONS = ['day', 'month'] as const;
export type DatePrecision = (typeof DATE_PRECISIONS)[number];

/**
 * Who a registration is open to (AD-60, Story 11.4): the closed list of the `events.registration_audience` CHECK. Matching input only,
 * never exposed through GraphQL.
 */
export const REGISTRATION_AUDIENCES = ['PUBLIC', 'VENDOR', 'SPONSOR', 'MIXED'] as const;
export type RegistrationAudienceValue = (typeof REGISTRATION_AUDIENCES)[number];

/** How a person takes part (AD-60, Story 11.4): the closed list of the `events.participation_mode` CHECK. Never exposed through GraphQL. */
export const PARTICIPATION_MODES = ['compete', 'move', 'enjoy', 'learn', 'spend', 'other'] as const;
export type ParticipationModeValue = (typeof PARTICIPATION_MODES)[number];

/**
 * How a person can register for an event (AD-55 Rule 1, table `registration_options`). Closed list, declared once: the Postgres enum
 * `registration_option_type` and the GraphQL enum `RegistrationOptionType` are built from / aligned with it (a test pins all of them).
 * Story 12.1 only ever writes `LINK`; `WHATSAPP`, `PHONE`, `FILE` and `CONTACT` belong to later stories of Epic 12.
 */
export const REGISTRATION_OPTION_TYPES = ['LINK', 'WHATSAPP', 'PHONE', 'FILE', 'CONTACT'] as const;
export type RegistrationOptionType = (typeof REGISTRATION_OPTION_TYPES)[number];

/**
 * Where a registration option's value was read from (AD-55 Rule 1): the caption text, an image (low confidence), or a decoded QR code
 * (written by Story 12.2; the value exists from the start so the enum never changes). Postgres enum `registration_option_source`.
 */
export const REGISTRATION_OPTION_SOURCES = ['CAPTION', 'IMAGE', 'QR'] as const;
export type RegistrationOptionSource = (typeof REGISTRATION_OPTION_SOURCES)[number];

export interface LocationDetails {
  coordinates: Coordinates;
  placeName?: string;
  placeId?: string;
  formattedAddress?: string;
  timezone?: string;
  provider?: GeolocationProvider;
  city?: string;
  province?: string;
  adminArea?: string;
  /**
   * Geoapify's category for the place, stored raw and hierarchical (e.g. `commercial.shopping_mall`,
   * `leisure.park`). Set for named places only -- street/address/city results carry none. Cached
   * results and schedules geocoded before this was stored have no value until re-resolved. Not yet
   * a filter vocabulary: see the BACKLOG venue-type design item.
   */
  venueType?: string;
  /**
   * Geoapify's `rank.confidence` for this match (range ~0-1). Optional: pre-existing
   * cache rows and partial test fixtures won't have it until the value is re-resolved.
   * Absent means "no confidence signal captured", which downstream consumers (Story 0.i7c)
   * treat as untrusted.
   */
  confidence?: number;
  /**
   * Geoapify's `rank.match_type` (e.g. 'full_match', 'postcode_match'). For Place Details
   * lookups (which have no `rank` at all) this is the synthetic 'PLACE_ID_EXACT'.
   */
  matchType?: string;
  /**
   * ISO 3166-1 alpha-2 country code from Geoapify's `country_code`, used as a country
   * bias signal for schedule-location geocoding (Story 0.i7a, AD-14).
   */
  countryCode?: string;
}

/**
 * A single additional link mentioned in an event's original social media post
 * (ticketing, RSVP, merch, linktree, etc.), beyond the structured event fields.
 */
export interface EventLink {
  url: string;
  label?: string;
}

export interface Schedule {
  id: string;
  /**
   * Unique, URL-friendly slug initially generated using Nano ID.
   * Supports custom modification (Post-MVP for premium users).
   */
  slug: string;
  isMainSchedule: boolean;
  eventStartDate: DateOnlyIso;
  title?: string;
  eventEndDate?: DateOnlyIso;
  eventStartTime?: TimeOnlyIso;
  eventEndTime?: TimeOnlyIso;
  performers?: string[];
  location?: string;
  ticketPrice?: string;
  locationDetails?: LocationDetails;
}

/**
 * Represents the information extracted from an event poster (as defined in the PRD).
 */
export interface EventInfo {
  id: string;
  /**
   * Unique, URL-friendly slug initially generated using Nano ID.
   * Supports custom modification (Post-MVP for premium users).
   */
  slug: string;
  isEvent: boolean;
  eventName: string;
  types: EventType[];
  categories: EventCategory[];
  schedules: Schedule[];
  location: string;
  organizerName?: string;
  contactInfo?: string;
  description?: string;
  confidenceScore?: number;
  sourceSocialMediaAccountId?: string;
  isFavorited?: boolean;
  isAddedToCalendar?: boolean;
  postId?: string;
}

export interface SocialMediaAccountProfile {
  id: string;
  accountId: string;
  platform: string;
  displayName: string;
  username: string;
  profileImageUrl?: string;
  description?: string;
  lastPostDate?: string;
  defaultLocation?: LocationDetails;
}

export interface Subscription {
  id: string;
  userId: string;
  accountId: string;
  isNewlyAdded: boolean;
  createdAt: DateTimeIso;
  deletedAt?: DateTimeIso;
}

export interface UserLocationPreference {
  id: string;
  userId: string;
  name: string;
  coordinates: Coordinates;
  /** Radius in meters, Stored in meters for processing, displayed in km */
  radius: number;
  locationDetails: LocationDetails;
}

export interface Post {
  id: string;
  accountId: string;
  content: string;
  imageUrl?: string;
  postUrl: string;
  originalPostUrl?: string;
  isExtracted?: boolean;
  /** Derived extraction status shown on the manual extract screen (PRD 3.10). */
  extractionStatus?: 'PENDING' | 'QUEUED' | 'EXTRACTING' | 'PROMOTED' | 'NOT_EVENT';
  publishedAt: DateTimeIso;
  locationName?: string;
  ownerDisplayName?: string;
  ownerUsername?: string;
}

export interface Favorite {
  id: string;
  userId: string;
  eventId: string;
  createdAt: DateTimeIso;
  deletedAt?: DateTimeIso;
}

export interface CalendarEntry {
  id: string;
  userId: string;
  eventId: string;
  scheduleId: string;
  createdAt: DateTimeIso;
  deletedAt?: DateTimeIso;
}

// Story 0.52 (AD-44 Rule 3) -- the one prose-definitions source for EventCategory.
export * from './event-category-definitions';

// Story 15.2 (AD-64, AD-67) -- the closed list of discovery_buckets.built_by.
export * from './discovery';

// Story 16.1 (Epic 16 Scout, AD-73, AD-74) -- the closed lists and types of scout_filters and feature_interests.
export * from './scout';
export * from './coming-soon';
