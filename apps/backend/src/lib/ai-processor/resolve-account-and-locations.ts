import { db } from '../../db/client.js';
import { socialMediaAccountProfiles } from '@festgrid/database';
import { eq } from 'drizzle-orm';
import { LocationDetails, LocationResolution } from '@festgrid/shared-types';
import { GeminiSchedulePayload } from '@festgrid/domain';
import { scrubContactData } from '@festgrid/domain/contact';
import { isOnlineOnlyPlace } from '@festgrid/domain/events';
import {
  buildLocationCacheKey,
  shouldInheritAccountDefaultLocation,
  type AccountForLocationInheritance,
  type GeolocationQuery,
} from '@festgrid/domain/geolocation';
import { resolveLocation as defaultResolveLocation } from '../geolocation/adapter.js';
import { GeolocationNotFoundError } from '../geolocation/geoapify-client.js';
import { createGeocodeSession, GeocodeBudgetExhaustedError, type GeocodeSession } from '../geolocation/geocode-session.js';
import { loadBackendEnv } from '../../env.js';
import { resolveDecidingAccount } from './resolve-deciding-account.js';
import { resolveLocationSource, type AddressSource } from './resolve-location-source.js';

export let resolveLocationSeam = defaultResolveLocation;

export function setResolveLocationSeam(fn: typeof defaultResolveLocation) {
  resolveLocationSeam = fn;
}

export interface ResolveLocationsOptions {
  /** The event's own keywords and country code (slice 1), used for schedules that have no location text of their own. */
  event?: { locationKeywords?: string[]; locationCountryCode?: string };
  /** Shared by everything one request geocodes (memo across events, budget); omitted = a private one for this call. */
  session?: GeocodeSession;
  /** Overrides the backend env (tests): the kill switch and the platform default country. */
  config?: { keywordGeocoding: boolean; defaultCountryCode: string | null };
  /**
   * The post being built (Story 11.19). With it, the account that decides whether a place-less schedule inherits an account
   * default location is the post's PUBLISHER, else the `accountId` profile; without it, the `accountId` profile decides.
   */
  postId?: string;
}

export async function resolveAccountAndLocations(
  accountId: string,
  schedules: GeminiSchedulePayload[],
  explicitTopLevelLocation: string | undefined,
  options?: ResolveLocationsOptions
): Promise<{
  sourceSocialMediaAccountId: string;
  defaultLocation?: LocationDetails;
  resolvedScheduleLocations: Map<number, LocationDetails>;
  /** How each geocoded schedule was resolved (see `LocationResolution`); absent for a schedule that was never looked up. */
  resolvedScheduleResolutions: Map<number, LocationResolution>;
  /**
   * The deciding account's stored default location when that account is a confirmed organizer or venue and the default has
   * coordinates (Story 11.19); undefined otherwise. The event-level location text copies only this, never a plain default.
   */
  inheritedDefaultLocation?: LocationDetails;
}> {
  // 1. Look up profile
  const rows = await db
    .select({
      accountId: socialMediaAccountProfiles.accountId,
      defaultLocation: socialMediaAccountProfiles.defaultLocation,
      accountType: socialMediaAccountProfiles.accountType,
      accountTypeStatus: socialMediaAccountProfiles.accountTypeStatus,
    })
    .from(socialMediaAccountProfiles)
    .where(eq(socialMediaAccountProfiles.id, accountId))
    .limit(1);

  if (rows.length === 0) {
    throw new Error(`Social media account profile not found: ${accountId}`);
  }

  const profile = rows[0];
  const sourceSocialMediaAccountId = profile.accountId;
  // The stored default of an account counts only when that account is a confirmed organizer or venue (FR139 predicate, owner
  // decision 2026-12-23); for any other account it is not read as a default, a proximity point or a timezone tier.
  const usableDefault = (account: AccountForLocationInheritance & { defaultLocation?: LocationDetails | null }): LocationDetails | undefined =>
    shouldInheritAccountDefaultLocation(account) ? account.defaultLocation || undefined : undefined;
  const defaultLocation = usableDefault(profile);

  // Who decides whether a place-less schedule takes an account default (Story 11.19): the post's PUBLISHER, else this profile.
  // The bias, timezone tier and inference backfill keep reading `defaultLocation` of this profile (Design Decision 4).
  const decidingAccount = (options?.postId ? await resolveDecidingAccount(options.postId, accountId) : null) ?? profile;
  // The geocoding bias (proximity point and 300 km plausibility filter) follows the DECIDING account, as the pin repair does.
  const biasLocation = usableDefault(decidingAccount);
  const inheritedDefaultLocation =
    shouldInheritAccountDefaultLocation(decidingAccount) && decidingAccount.defaultLocation?.coordinates
      ? decidingAccount.defaultLocation
      : undefined;

  const env = options?.config ? undefined : loadBackendEnv();
  const keywordGeocoding = options?.config?.keywordGeocoding ?? env!.keywordGeocodingEnabled;
  const defaultCountryCode = options?.config ? options.config.defaultCountryCode : env!.defaultCountryCode;
  // One memo for the request (shared across events when the caller passes its session), so a place used by many schedules, or
  // by many events of one Apply, is looked up once. `null` outcomes are misses; failures are shared too, never retried per schedule.
  const session = options?.session ?? createGeocodeSession();
  // One log line per address that failed (not one per schedule), with the schedules it affected.
  const failures = new Map<string, { indices: number[]; error: unknown }>();

  const lookup = (query: GeolocationQuery): Promise<LocationDetails> =>
    session.memo(buildLocationCacheKey(query), () => resolveLocationSeam(query, { beforeGeocode: () => session.spend() }));

  const logFailure = (address: string, index: number, error: unknown) => {
    if (error instanceof GeocodeBudgetExhaustedError) return; // already logged once by the session
    const known = failures.get(address);
    if (known) known.indices.push(index);
    else failures.set(address, { indices: [index], error });
  };

  // The text is geocoded as one query while the kill switch is off.
  const resolveText = async (address: string, index: number): Promise<LocationDetails | undefined> => {
    const proximity = biasLocation?.coordinates;
    try {
      return await lookup({ kind: 'ADDRESS', address, ...(proximity ? { proximity } : {}) });
    } catch (error) {
      logFailure(address, index, error);
      return undefined;
    }
  };

  // The ladder itself is `resolveLocationSource` (shared with the pin-repair script, Story 11.16).
  const resolveSource = (source: AddressSource, index: number) =>
    resolveLocationSource(source, {
      lookup,
      defaultLocation: biasLocation,
      defaultCountryCode,
      onFailure: (address, error) => logFailure(address, index, error),
      onCityRejected: (step) => console.info(`[resolveLocations] schedule=${index} step=${step} rejected=city-mismatch`),
    });

  // 2. Resolve schedule locations
  const resolvedScheduleLocations = new Map<number, LocationDetails>();
  const resolvedScheduleResolutions = new Map<number, LocationResolution>();
  const eventText = explicitTopLevelLocation?.trim() ?? '';

  for (let i = 0; i < schedules.length; i++) {
    const schedule = schedules[i];
    const ownText = schedule.location?.trim() ?? '';

    let source: AddressSource | undefined;
    if (ownText !== '') {
      source = { text: ownText, keywords: schedule.locationKeywords, countryCode: schedule.locationCountryCode };
    } else if (eventText !== '') {
      source = { text: eventText, keywords: options?.event?.locationKeywords, countryCode: options?.event?.locationCountryCode };
    }

    // An online-only location (its text, or all of its keywords) names no place: no lookup, no coordinates, never the account
    // default, with or without the kill switch.
    if (source && isOnlineOnlyPlace(source.text, source.keywords)) {
      resolvedScheduleResolutions.set(i, 'online');
      console.info(`[resolveLocations] schedule=${i} step=online`);
      continue;
    }

    if (source && keywordGeocoding) {
      const outcome = await resolveSource(source, i);
      if (outcome.details) resolvedScheduleLocations.set(i, outcome.details);
      resolvedScheduleResolutions.set(i, outcome.resolution);
      console.info(
        `[resolveLocations] schedule=${i} step=${outcome.resolution} hint=${outcome.hint.code ?? 'none'}/${outcome.hint.source}`
      );
      continue;
    }

    if (source) {
      // The kill switch is off: the plain single-address lookup as before keywords existed. Nothing is recorded about how it was
      // resolved.
      const resolved = await resolveText(source.text, i);
      if (resolved) resolvedScheduleLocations.set(i, resolved);
      continue;
    }

    // No text of its own and no event-level text: only a confirmed organizer or venue deciding account lends its stored default
    // location (as it is: no lookup, no budget, with or without the kill switch). Every other account leaves the schedule
    // without a pin and without a resolution (Story 11.19).
    if (inheritedDefaultLocation) {
      resolvedScheduleLocations.set(i, inheritedDefaultLocation);
      resolvedScheduleResolutions.set(i, 'account_default');
      console.info(`[resolveLocations] schedule=${i} step=account_default`);
    }
  }

  for (const [address, { indices, error }] of failures) {
    // Best-effort: a failed lookup never fails the post.
    console.error(`Best-effort resolveLocation failed for schedule index ${indices.join(', ')} with address "${scrubContactData(address).text}":`, error);
  }

  return {
    sourceSocialMediaAccountId,
    defaultLocation,
    resolvedScheduleLocations,
    resolvedScheduleResolutions,
    inheritedDefaultLocation,
  };
}
