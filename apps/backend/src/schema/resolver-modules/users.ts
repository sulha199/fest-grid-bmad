// Users resolvers. Composed into `resolvers` by ../resolvers.ts; a new field goes into one of these modules.

import { Resolvers } from '../../generated/resolvers-types.js';
import { db } from '../../db/client.js';
import { schedules, users, favorites, calendarAdditions, userLocations, userSettings, fcmTokens, socialMediaAccountProfiles, apiKeys } from '@festgrid/database';
import { buildOptimizedDrizzleSelect, activeOnly } from '@festgrid/graphql-select';
import { requireAuth, requireModerator } from '../../lib/auth/context.js';
import { setFeatureInterestRow, listFeatureInterestIds } from '../../lib/feature-interests/feature-interest-store.js';
import { assertSettableFeatureId } from '../../lib/feature-interests/assert-settable-feature-id.js';
import { eq, count, asc, and, desc, inArray } from 'drizzle-orm';
import { type DatePrecision } from '@festgrid/shared-types';
import type { SocialMediaAccountProfileParent } from '../../lib/graphql-mappers.js';
import { REPORT_SYSTEM_ERROR_ALERT_KEY, takeAlertEmailBudget } from '../../lib/alerts/alert-email-budget-store.js';
import { resolveLocationInputMode, validateRadiusMeters, InvalidUserLocationInputError } from '@festgrid/domain/user-locations';
import { validateHidePastEventsAfterDays, InvalidUserSettingsInputError } from '@festgrid/domain/user-settings';
import { isValidIanaTimezone } from '@festgrid/domain/users';
import { getOrCreateUserSettings } from '../../lib/user-settings/get-or-create-user-settings.js';
import { resolveLocation, getAddressPredictions } from '../../lib/geolocation/adapter.js';
import { GraphQLError } from 'graphql';
import { decryptApiKey, encryptApiKey, KmsDecryptionError, KmsEncryptionError } from '../../lib/ai-gateway/kms.js';
import { verifyGeminiApiKey } from '../../lib/ai-gateway/gemini-client.js';
import { VendorCallTimeoutError } from '../../lib/vendor-gateway/guarded-call.js';
import { compileValidator } from '../../validation/validate.js';
import { reportSystemErrorSchema } from '../../validation/report-system-error.schema.js';
import { sendTemplatedEmail } from '../../lib/email/adapter.js';
import { loadBackendEnv, isDiscoveryPersonalizationOn } from '../../env.js';
import { markDiscoveryInputsChanged, updateSettingsWithPersonalization, ConsentRequiredError } from '../../lib/discovery/index.js';
import { acceptConsent, readConsentStatus, LegalVersionMismatchError } from '../../lib/consent/accept-consent.js';
import { formatLocationDetails, resolveRequestNow } from './shared.js';

// FCM registration tokens are about 160 characters; this cap only stops junk or huge strings becoming primary keys.
export const MAX_FCM_TOKEN_LENGTH = 4096;

export const validateReportSystemError = compileValidator<any>(reportSystemErrorSchema);

/**
 * Story 11.33 (AC 6): a month-only date has no day to put in a calendar, so adding one is refused. `BAD_REQUEST` is the existing code
 * closest to it (adding a code would be a contract change for the web). Called before any `calendar_additions` write.
 */
export function assertNoMonthSchedule(rows: ReadonlyArray<{ datePrecision: DatePrecision }>): void {
  if (rows.some((row) => row.datePrecision === 'month')) {
    throw new GraphQLError('A month-only date cannot be added to the calendar.', { extensions: { code: 'BAD_REQUEST' } });
  }
}

export function formatApiKey(row: any): any {
  if (!row) return null;
  return {
    ...row,
    maskedKey: '••••' + row.keyLast4,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

// setCalendarAdditions: bounds one call's work (the event-detail dialog lists a few schedules).
export const MAX_CALENDAR_ADDITION_CHANGES = 100;

export const usersTypes = {
  Coordinates: {
    // One of the two spellings is always present (see CoordinatesParent).
    lat: (parent) => (parent.lat ?? parent.latitude) as number,
    lng: (parent) => (parent.lng ?? parent.longitude) as number,
  },
  // Story 15.4 (AD-69 rule 1): the server switch as a read-only field; no database access.
  UserSettings: {
    personalizationAvailable: () => isDiscoveryPersonalizationOn(),
  },
} satisfies Resolvers;

export const usersQueries = {
    // Story 16.5 (AD-74) -- the caller's own coming-soon entries, known ids only, in a fixed order. One SELECT.
    myFeatureInterests: async (_, __, context) => {
      const authUser = requireAuth(context);
      return listFeatureInterestIds(db, authUser.userId);
    },
    myApiKeys: async (_, __, context) => {
      const authUser = requireAuth(context);
      const rows = await db.select().from(apiKeys)
        .where(and(eq(apiKeys.userId, authUser.userId), activeOnly(apiKeys)))
        .orderBy(desc(apiKeys.createdAt));
      return rows.map(row => formatApiKey(row));
    },
    mySettings: async (_, __, context) => {
      const authUser = requireAuth(context);
      const settings = await getOrCreateUserSettings(authUser.userId);
      return {
        ...settings,
        createdAt: settings.createdAt.toISOString(),
        updatedAt: settings.updatedAt.toISOString(),
      };
    },
    // Story 17.1 (AD-76 rule 1): what the API says about the caller's consent. The user id comes from the context only.
    myConsentStatus: async (_, __, context) => {
      const authUser = requireAuth(context);
      return readConsentStatus(authUser.userId);
    },
    previewLocation: async (_, { latitude, longitude, placeId }, context) => {
      requireAuth(context);

      const hasCoords = (latitude !== undefined && latitude !== null) && (longitude !== undefined && longitude !== null);
      const hasPlaceId = placeId !== undefined && placeId !== null;
      const hasPartialCoords = (latitude !== undefined && latitude !== null) || (longitude !== undefined && longitude !== null);

      if (hasPlaceId && hasPartialCoords) {
        throw new GraphQLError('Exactly one of coordinates or placeId is required', { extensions: { code: 'BAD_REQUEST' } });
      }
      if (!hasPlaceId && !hasCoords) {
        throw new GraphQLError('Exactly one of coordinates or placeId is required', { extensions: { code: 'BAD_REQUEST' } });
      }

      const resolved = hasPlaceId
        ? await resolveLocation({ kind: 'PLACE_ID', placeId })
        : await resolveLocation({ kind: 'COORDINATES', coordinates: { latitude: latitude as number, longitude: longitude as number } });

      return formatLocationDetails(resolved);
    },
    addressAutocomplete: async (_, { input }, context) => {
      requireAuth(context);
      return await getAddressPredictions(input);
    },
    myLocations: async (_, __, context) => {
      const authUser = requireAuth(context);
      const rows = await db.select().from(userLocations)
        .where(and(eq(userLocations.userId, authUser.userId), activeOnly(userLocations)))
        .orderBy(asc(userLocations.createdAt));

      return rows.map(row => ({
        ...row,
        locationDetails: formatLocationDetails(row.locationDetails),
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      }));
    },
    me: async (_, __, context) => {
      const authUser = requireAuth(context);
      const rows = await db.select({
        id: users.id,
        email: users.email,
        role: users.role,
        timezone: users.timezone,
      }).from(users).where(eq(users.id, authUser.userId));

      if (rows.length === 0) {
        throw new Error('User not found');
      }
      return rows[0];
    },
} satisfies NonNullable<Resolvers['Query']>;

export const usersMutations = {
    // Story 16.5 (AD-74 rules 3 to 5) -- signed in; the user is the session, never an argument. Refuses unknown ids and the bell id. One statement.
    setFeatureInterest: async (_, { featureId, interested }: { featureId: string; interested: boolean }, context) => {
      const authUser = requireAuth(context);
      assertSettableFeatureId(featureId);
      const change = await setFeatureInterestRow(db, { userId: authUser.userId, featureId, interested });
      return { featureId, interested, change };
    },
    createApiKey: async (_, { input }, context) => {
      // Keys are managed in Account Settings, which is moderator-only (owner, 2026-12-25).
      const authUser = requireModerator(context);
      const normalizedKey = input.key.trim();
      if (input.provider.toLowerCase() !== 'gemini') {
        throw new GraphQLError('Unsupported provider', { extensions: { code: 'BAD_REQUEST' } });
      }
      if (!normalizedKey) {
        throw new GraphQLError('API key is required', { extensions: { code: 'BAD_REQUEST' } });
      }

      const activeKeys = await db.select().from(apiKeys)
        .where(and(
          eq(apiKeys.userId, authUser.userId),
          eq(apiKeys.provider, input.provider.toLowerCase()),
          activeOnly(apiKeys)
        ));

      for (const existingKey of activeKeys) {
        let plaintext: string;
        try {
          plaintext = await decryptApiKey(existingKey.keyEncrypted);
        } catch (error) {
          // An existing key that cannot be decrypted cannot be compared, so it cannot block this one.
          if (error instanceof KmsDecryptionError) {
            console.error(`[addApiKey] Could not decrypt existing key ${existingKey.id} for the duplicate check:`, error.cause ?? error);
            continue;
          }
          throw error;
        }
        if (plaintext.trim() === normalizedKey) {
          throw new GraphQLError('API key already exists', { extensions: { code: 'DUPLICATE_API_KEY' } });
        }
      }

      // Verify API key before encrypting and inserting
      try {
        const isValid = await verifyGeminiApiKey(normalizedKey);
        if (!isValid) {
          throw new GraphQLError('Invalid Gemini API key', { extensions: { code: 'INVALID_API_KEY' } });
        }
      } catch (err) {
        if (err instanceof GraphQLError && err.extensions?.code === 'INVALID_API_KEY') {
          throw err;
        }
        if (err instanceof VendorCallTimeoutError) {
          throw new GraphQLError('Unable to verify API key: the request timed out. Please try again.', {
            extensions: { code: 'VERIFICATION_TIMEOUT' },
          });
        }
        throw new GraphQLError('Unable to verify API key. Please try again later.', {
          extensions: { code: 'VERIFICATION_FAILED' },
        });
      }

      let keyEncrypted: string;
      try {
        keyEncrypted = await encryptApiKey(normalizedKey);
      } catch (error) {
        // Fail closed: if KMS cannot encrypt the key it is not stored at all.
        if (error instanceof KmsEncryptionError) {
          console.error('[addApiKey] KMS could not encrypt the API key; nothing was stored:', error.cause ?? error);
          throw new GraphQLError('Unable to store the API key securely. Please try again later.', {
            extensions: { code: 'KEY_ENCRYPTION_FAILED' },
          });
        }
        throw error;
      }
      const keyLast4 = normalizedKey.slice(-4);
      const [inserted] = await db.insert(apiKeys).values({
        userId: authUser.userId,
        provider: input.provider.toLowerCase(),
        keyEncrypted,
        keyLast4,
        isValid: true,
        invalidAttempts: 0,
      }).returning();
      return formatApiKey(inserted);
    },
    deleteApiKey: async (_, { id, action }, context) => {
      const authUser = requireAuth(context);
      const existingRows = await db.select().from(apiKeys)
        .where(and(eq(apiKeys.id, id), eq(apiKeys.userId, authUser.userId)));
      
      if (existingRows.length === 0) {
        throw new GraphQLError('ApiKey not found', { extensions: { code: 'NOT_FOUND' } });
      }

      const existing = existingRows[0];
      if (action === 'DELETE') {
        if (existing.deletedAt !== null) {
          throw new GraphQLError('ApiKey is already deleted', { extensions: { code: 'INVALID_STATE_TRANSITION' } });
        }
        const [updated] = await db.update(apiKeys)
          .set({ deletedAt: new Date(), updatedAt: new Date() })
          .where(eq(apiKeys.id, id))
          .returning();
        return formatApiKey(updated);
      } else if (action === 'RESTORE') {
        // Restoring adds the key back: moderators only, like createApiKey. Removing your own key stays open to you.
        requireModerator(context);
        if (existing.deletedAt === null) {
          throw new GraphQLError('ApiKey is already active', { extensions: { code: 'INVALID_STATE_TRANSITION' } });
        }
        const [updated] = await db.update(apiKeys)
          .set({ deletedAt: null, updatedAt: new Date() })
          .where(eq(apiKeys.id, id))
          .returning();
        return formatApiKey(updated);
      }
      throw new GraphQLError('Invalid action', { extensions: { code: 'BAD_REQUEST' } });
    },
    setImageStorageOptIn: async (_, { accountId, optedIn }, context, info) => {
      requireModerator(context);

      // 1. Look up the social_media_account_profiles row by id = accountId
      const profileRows = await db.select()
        .from(socialMediaAccountProfiles)
        .where(eq(socialMediaAccountProfiles.id, accountId));

      if (profileRows.length === 0) {
        throw new GraphQLError('Account profile not found', { extensions: { code: 'NOT_FOUND' } });
      }

      // 2. Update isImageStorageOptedIn and imageStorageOptInSource to 'MODERATOR'
      await db.update(socialMediaAccountProfiles)
        .set({
          isImageStorageOptedIn: optedIn,
          imageStorageOptInSource: 'MODERATOR',
          updatedAt: new Date(),
        })
        .where(eq(socialMediaAccountProfiles.id, accountId));

      // 3. Return the updated profile
      const requestedFields = buildOptimizedDrizzleSelect(socialMediaAccountProfiles, info);
      const rows = await db.select({
        ...requestedFields,
        id: socialMediaAccountProfiles.id,
      }).from(socialMediaAccountProfiles)
        .where(eq(socialMediaAccountProfiles.id, accountId));

      const updatedProfile = rows[0] as SocialMediaAccountProfileParent;
      if (updatedProfile && updatedProfile.defaultLocation) {
        updatedProfile.defaultLocation = formatLocationDetails(updatedProfile.defaultLocation);
      }

      return updatedProfile;
    },
    createUserLocation: async (_, { input }, context) => {
      try {
        const authUser = requireAuth(context);
        const mode = resolveLocationInputMode(input);
        if (!mode) {
          throw new GraphQLError('Address or coordinates required', { extensions: { code: 'BAD_REQUEST' } });
        }
        validateRadiusMeters(input.radius);

        let resolved;
        if (mode.kind === 'ADDRESS') {
          resolved = await resolveLocation({ kind: 'ADDRESS', address: mode.address });
        } else if (mode.kind === 'PLACE_ID') {
          resolved = await resolveLocation({ kind: 'PLACE_ID', placeId: mode.placeId });
        } else {
          resolved = await resolveLocation({ kind: 'COORDINATES', coordinates: { latitude: mode.latitude, longitude: mode.longitude } });
        }

        // Story 15.5 AC 9 (AD-66 rule 1): the "inputs changed" mark is written in the same transaction as the location.
        const created = await db.transaction(async (tx) => {
          const [row] = await tx.insert(userLocations).values({
            userId: authUser.userId,
            name: input.name,
            latitude: resolved.coordinates.latitude,
            longitude: resolved.coordinates.longitude,
            radius: input.radius,
            locationDetails: resolved,
          }).returning();
          await markDiscoveryInputsChanged(tx, authUser.userId, resolveRequestNow(context));
          return row;
        });

        return {
          ...created,
          locationDetails: formatLocationDetails(created.locationDetails),
          createdAt: created.createdAt.toISOString(),
          updatedAt: created.updatedAt.toISOString(),
        };
      } catch (err) {
        if (err instanceof InvalidUserLocationInputError) {
          throw new GraphQLError(err.message, { extensions: { code: 'BAD_REQUEST' } });
        }
        throw err;
      }
    },
    updateUserLocation: async (_, { id, input }, context) => {
      try {
        const authUser = requireAuth(context);
        const existingRows = await db.select().from(userLocations)
          .where(and(eq(userLocations.id, id), eq(userLocations.userId, authUser.userId)));
        
        if (existingRows.length === 0) {
          throw new GraphQLError('Location not found', { extensions: { code: 'NOT_FOUND' } });
        }

        const existing = existingRows[0];
        const mode = resolveLocationInputMode(input);
        let resolvedLatitude = existing.latitude;
        let resolvedLongitude = existing.longitude;
        let resolvedDetails = existing.locationDetails;

        if (mode !== null) {
          let resolved;
          if (mode.kind === 'ADDRESS') {
            resolved = await resolveLocation({ kind: 'ADDRESS', address: mode.address });
          } else if (mode.kind === 'PLACE_ID') {
            resolved = await resolveLocation({ kind: 'PLACE_ID', placeId: mode.placeId });
          } else {
            resolved = await resolveLocation({ kind: 'COORDINATES', coordinates: { latitude: mode.latitude, longitude: mode.longitude } });
          }
          resolvedLatitude = resolved.coordinates.latitude;
          resolvedLongitude = resolved.coordinates.longitude;
          resolvedDetails = resolved;
        }

        if (typeof input.radius === 'number') {
          validateRadiusMeters(input.radius);
        }

        const updated = await db.transaction(async (tx) => {
          const [row] = await tx.update(userLocations)
            .set({
              name: input.name ?? existing.name,
              radius: input.radius ?? existing.radius,
              latitude: resolvedLatitude,
              longitude: resolvedLongitude,
              locationDetails: resolvedDetails,
              updatedAt: new Date(),
            })
            .where(eq(userLocations.id, id))
            .returning();
          await markDiscoveryInputsChanged(tx, authUser.userId, resolveRequestNow(context));
          return row;
        });

        return {
          ...updated,
          locationDetails: formatLocationDetails(updated.locationDetails),
          createdAt: updated.createdAt.toISOString(),
          updatedAt: updated.updatedAt.toISOString(),
        };
      } catch (err) {
        if (err instanceof InvalidUserLocationInputError) {
          throw new GraphQLError(err.message, { extensions: { code: 'BAD_REQUEST' } });
        }
        throw err;
      }
    },
    deleteUserLocation: async (_, { id, action }, context) => {
      const authUser = requireAuth(context);
      const existingRows = await db.select().from(userLocations)
        .where(and(eq(userLocations.id, id), eq(userLocations.userId, authUser.userId)));
      
      if (existingRows.length === 0) {
        throw new GraphQLError('Location not found', { extensions: { code: 'NOT_FOUND' } });
      }

      const existing = existingRows[0];
      if (action === 'DELETE') {
        if (existing.deletedAt !== null) {
          throw new GraphQLError('Location is already deleted', { extensions: { code: 'INVALID_STATE_TRANSITION' } });
        }
        const updated = await db.transaction(async (tx) => {
          const [row] = await tx.update(userLocations)
            .set({ deletedAt: new Date(), updatedAt: new Date() })
            .where(eq(userLocations.id, id))
            .returning();
          await markDiscoveryInputsChanged(tx, authUser.userId, resolveRequestNow(context));
          return row;
        });
        return {
          ...updated,
          locationDetails: formatLocationDetails(updated.locationDetails),
          createdAt: updated.createdAt.toISOString(),
          updatedAt: updated.updatedAt.toISOString(),
        };
      } else if (action === 'RESTORE') {
        if (existing.deletedAt === null) {
          throw new GraphQLError('Location is already active', { extensions: { code: 'INVALID_STATE_TRANSITION' } });
        }
        const updated = await db.transaction(async (tx) => {
          const [row] = await tx.update(userLocations)
            .set({ deletedAt: null, updatedAt: new Date() })
            .where(eq(userLocations.id, id))
            .returning();
          await markDiscoveryInputsChanged(tx, authUser.userId, resolveRequestNow(context));
          return row;
        });
        return {
          ...updated,
          locationDetails: formatLocationDetails(updated.locationDetails),
          createdAt: updated.createdAt.toISOString(),
          updatedAt: updated.updatedAt.toISOString(),
        };
      }
      throw new GraphQLError('Invalid action', { extensions: { code: 'BAD_REQUEST' } });
    },
    toggleFavorite: async (_, { eventId }, context) => {
      const authUser = requireAuth(context);
      
      return await db.transaction(async (tx) => {
        const existingRows = await tx.select().from(favorites)
          .where(and(eq(favorites.userId, authUser.userId), eq(favorites.eventId, eventId)));

        if (existingRows.length > 0) {
          const existing = existingRows[0];
          if (existing.deletedAt === null) {
            // Unfavorite: set deletedAt
            await tx.update(favorites)
              .set({ deletedAt: new Date() })
              .where(eq(favorites.id, existing.id));
            const countRows = await tx.select({ count: count() }).from(favorites).where(and(eq(favorites.eventId, eventId), activeOnly(favorites)));
            const favoriteCount = countRows[0]?.count ?? 0;
            return { eventId, isFavorited: false, favoriteCount };
          } else {
            // Re-favorite: clear deletedAt
            await tx.update(favorites)
              .set({ deletedAt: null })
              .where(eq(favorites.id, existing.id));
            const countRows = await tx.select({ count: count() }).from(favorites).where(and(eq(favorites.eventId, eventId), activeOnly(favorites)));
            const favoriteCount = countRows[0]?.count ?? 0;
            return { eventId, isFavorited: true, favoriteCount };
          }
        } else {
          // Insert new
          await tx.insert(favorites).values({
            userId: authUser.userId,
            eventId,
          });
          const countRows = await tx.select({ count: count() }).from(favorites).where(and(eq(favorites.eventId, eventId), activeOnly(favorites)));
          const favoriteCount = countRows[0]?.count ?? 0;
          return { eventId, isFavorited: true, favoriteCount };
        }
      });
    },
    updateUserSettings: async (_, { input }, context) => {
      try {
        const authUser = requireAuth(context);
        if (input.hidePastEventsAfterDays !== undefined && input.hidePastEventsAfterDays !== null) {
          validateHidePastEventsAfterDays(input.hidePastEventsAfterDays);
        }

        // Story 15.10 (AD-68 rule 2): a call that carries `personalizationEnabled` is one transaction in `lib/discovery` (lock, update, delete the
        // bucket on off, mark the change). Any other call keeps the path below unchanged.
        if (input.personalizationEnabled !== undefined && input.personalizationEnabled !== null) {
          const row = await updateSettingsWithPersonalization({
            userId: authUser.userId,
            now: resolveRequestNow(context),
            createRowIfMissing: true,
            fields: {
              hidePastEventsAfterDays: input.hidePastEventsAfterDays,
              pushNotificationsEnabled: input.pushNotificationsEnabled,
              keepViewHistory: input.keepViewHistory,
              personalizationEnabled: input.personalizationEnabled,
              adultConfirmed: input.adultConfirmed,
            },
          });
          return { ...row, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() };
        }

        // Ensure settings row exists first (the personalization branch above creates it inside its transaction, after the refusal check)
        await getOrCreateUserSettings(authUser.userId);

        // Update fields if provided
        const updateData: any = {
          updatedAt: new Date(),
        };
        if (input.hidePastEventsAfterDays !== undefined) {
          updateData.hidePastEventsAfterDays = input.hidePastEventsAfterDays;
        }
        if (input.pushNotificationsEnabled !== undefined) {
          updateData.pushNotificationsEnabled = input.pushNotificationsEnabled;
        }
        // Story 15.3 (AD-68): the keep switch only. It deletes nothing and does not set `inputs_changed_at` (contracts section 2.5).
        if (input.keepViewHistory !== undefined && input.keepViewHistory !== null) {
          updateData.keepViewHistory = input.keepViewHistory;
        }

        const [updated] = await db.update(userSettings)
          .set(updateData)
          .where(eq(userSettings.userId, authUser.userId))
          .returning();

        return {
          ...updated,
          createdAt: updated.createdAt.toISOString(),
          updatedAt: updated.updatedAt.toISOString(),
        };
      } catch (err) {
        if (err instanceof InvalidUserSettingsInputError) {
          throw new GraphQLError(err.message, { extensions: { code: 'BAD_REQUEST' } });
        }
        // Story 17.1 (AD-76 rules 3 and 4): personalization on without the 18+ confirmation or a consent. Nothing changed.
        if (err instanceof ConsentRequiredError) {
          throw new GraphQLError(err.message, { extensions: { code: 'CONSENT_REQUIRED' } });
        }
        throw err;
      }
    },
    // Story 17.1 (AD-76): accept the current terms and, when the answer says so, turn personalization on or off, in one transaction.
    acceptConsent: async (_, { input }, context) => {
      const authUser = requireAuth(context);
      try {
        return await acceptConsent({
          userId: authUser.userId,
          now: resolveRequestNow(context),
          legalVersion: input.legalVersion,
          personalization: input.personalization,
          adultConfirmed: input.adultConfirmed,
        });
      } catch (err) {
        if (err instanceof LegalVersionMismatchError) {
          throw new GraphQLError(err.message, { extensions: { code: 'LEGAL_VERSION_MISMATCH' } });
        }
        if (err instanceof ConsentRequiredError) {
          throw new GraphQLError(err.message, { extensions: { code: 'CONSENT_REQUIRED' } });
        }
        throw err;
      }
    },
    toggleCalendarAddition: async (_, { eventId, scheduleId }, context) => {
      const authUser = requireAuth(context);

      return await db.transaction(async (tx) => {
        const scheduleRows = await tx.select().from(schedules).where(eq(schedules.id, scheduleId));
        if (scheduleRows.length === 0) {
          throw new GraphQLError('Schedule not found', { extensions: { code: 'NOT_FOUND' } });
        }

        const schedule = scheduleRows[0];
        if (schedule.eventId !== eventId) {
          throw new GraphQLError('Event ID mismatch', { extensions: { code: 'BAD_REQUEST' } });
        }
        assertNoMonthSchedule([schedule]);

        const existingRows = await tx.select().from(calendarAdditions)
          .where(and(eq(calendarAdditions.userId, authUser.userId), eq(calendarAdditions.scheduleId, scheduleId)));

        if (existingRows.length > 0) {
          const existing = existingRows[0];
          if (existing.deletedAt === null) {
            // Remove from calendar: set deletedAt
            await tx.update(calendarAdditions)
              .set({ deletedAt: new Date() })
              .where(eq(calendarAdditions.id, existing.id));
            return { eventId, scheduleId, isAddedToCalendar: false };
          } else {
            // Re-add to calendar: clear deletedAt
            await tx.update(calendarAdditions)
              .set({ deletedAt: null })
              .where(eq(calendarAdditions.id, existing.id));
            return { eventId, scheduleId, isAddedToCalendar: true };
          }
        } else {
          // Insert new
          await tx.insert(calendarAdditions).values({
            userId: authUser.userId,
            eventId,
            scheduleId,
          });
          return { eventId, scheduleId, isAddedToCalendar: true };
        }
      });
    },
    setCalendarAdditions: async (_, { eventId, changes }, context) => {
      const authUser = requireAuth(context);

      if (changes.length > MAX_CALENDAR_ADDITION_CHANGES) {
        throw new GraphQLError(`At most ${MAX_CALENDAR_ADDITION_CHANGES} calendar changes per call.`, { extensions: { code: 'BAD_REQUEST' } });
      }

      // A schedule listed twice takes its last entry; Map keeps first-seen insertion order.
      const desired = new Map<string, boolean>();
      for (const change of changes) {
        desired.set(change.scheduleId, change.isAddedToCalendar);
      }
      const scheduleIds = [...desired.keys()];
      if (scheduleIds.length === 0) return [];

      return await db.transaction(async (tx) => {
        const scheduleRows = await tx.select({ id: schedules.id, eventId: schedules.eventId, datePrecision: schedules.datePrecision })
          .from(schedules)
          .where(inArray(schedules.id, scheduleIds));
        if (scheduleRows.length !== scheduleIds.length) {
          throw new GraphQLError('Schedule not found', { extensions: { code: 'NOT_FOUND' } });
        }
        if (scheduleRows.some((row) => row.eventId !== eventId)) {
          throw new GraphQLError('Event ID mismatch', { extensions: { code: 'BAD_REQUEST' } });
        }
        // Story 11.33: the whole call is refused, before any write, when one listed schedule is a month row.
        assertNoMonthSchedule(scheduleRows);

        const existingRows = await tx.select().from(calendarAdditions)
          .where(and(eq(calendarAdditions.userId, authUser.userId), inArray(calendarAdditions.scheduleId, scheduleIds)));
        const existingByScheduleId = new Map(existingRows.map((row) => [row.scheduleId, row]));

        const toInsert: { userId: string; eventId: string; scheduleId: string }[] = [];
        const toSoftDeleteIds: string[] = [];
        const toRestoreIds: string[] = [];
        for (const [scheduleId, isAdded] of desired) {
          const existing = existingByScheduleId.get(scheduleId);
          if (!existing) {
            // Removing something never added is a no-op, not a new (deleted) row.
            if (isAdded) toInsert.push({ userId: authUser.userId, eventId, scheduleId });
          } else if (isAdded && existing.deletedAt !== null) {
            toRestoreIds.push(existing.id);
          } else if (!isAdded && existing.deletedAt === null) {
            toSoftDeleteIds.push(existing.id);
          }
        }

        if (toInsert.length > 0) {
          await tx.insert(calendarAdditions).values(toInsert);
        }
        if (toRestoreIds.length > 0) {
          await tx.update(calendarAdditions).set({ deletedAt: null }).where(inArray(calendarAdditions.id, toRestoreIds));
        }
        if (toSoftDeleteIds.length > 0) {
          await tx.update(calendarAdditions).set({ deletedAt: new Date() }).where(inArray(calendarAdditions.id, toSoftDeleteIds));
        }

        return scheduleIds.map((scheduleId) => ({
          eventId,
          scheduleId,
          isAddedToCalendar: desired.get(scheduleId) as boolean,
        }));
      });
    },
    registerFcmToken: async (_, { token }, context) => {
      // Turning push on is for moderators only (owner, 2026-12-25). `unregisterFcmToken` stays open: anyone may turn it off.
      const authUser = requireModerator(context);
      if (token.trim().length === 0 || token.length > MAX_FCM_TOKEN_LENGTH) {
        throw new GraphQLError('Invalid FCM token', { extensions: { code: 'BAD_REQUEST' } });
      }
      await db.insert(fcmTokens).values({
        token,
        userId: authUser.userId,
      }).onConflictDoUpdate({
        target: fcmTokens.token,
        set: {
          userId: authUser.userId,
          updatedAt: new Date(),
        },
      });
      return true;
    },
    unregisterFcmToken: async (_, { token }, context) => {
      const authUser = requireAuth(context);
      await db.delete(fcmTokens).where(
        and(
          eq(fcmTokens.token, token),
          eq(fcmTokens.userId, authUser.userId)
        )
      );
      return true;
    },
    updateUserTimezone: async (_, { timezone }, context) => {
      const authUser = requireAuth(context);
      if (!isValidIanaTimezone(timezone)) {
        throw new GraphQLError('Invalid IANA timezone.', {
          extensions: { code: 'BAD_REQUEST' }
        });
      }
      const current = await db.select({ timezone: users.timezone }).from(users)
        .where(eq(users.id, authUser.userId))
        .limit(1);
      if (current[0]?.timezone !== timezone) {
        await db.update(users).set({
          timezone,
          updatedAt: new Date(),
        }).where(eq(users.id, authUser.userId));
      }
      return true;
    },
    reportSystemError: async (_, { input }) => {
      const valid = validateReportSystemError(input);
      if (!valid) {
        throw new GraphQLError('Invalid reportSystemError input', {
          extensions: { code: 'BAD_REQUEST' }
        });
      }

      const env = loadBackendEnv();
      if (env.systemErrorAlertEmail) {
        try {
          // Public mutation: anyone can call it, so the alert address gets at most a fixed number of emails
          // per window. Over the budget, the report goes to the log only (CloudWatch) and the caller still gets
          // `true`: it must not learn the limit, and a failed sign-in still reports without error. A database
          // error here lands in the catch below, which also sends nothing: failing closed keeps a flood that
          // overloads the database from turning into a flood of emails.
          if (await takeAlertEmailBudget(REPORT_SYSTEM_ERROR_ALERT_KEY)) {
            await sendTemplatedEmail('SYSTEM_ERROR_ALERT', env.systemErrorAlertEmail, {
              source: input.source,
              message: input.message,
              context: input.context ?? 'None provided',
              timestamp: new Date().toISOString()
            });
          } else {
            console.error('[reportSystemError] alert email suppressed: budget for this window is spent', input);
          }
        } catch (err) {
          console.error('[reportSystemError] failed to send alert email', err, input);
        }
      } else {
        console.error('[reportSystemError] SYSTEM_ERROR_ALERT_EMAIL not configured; error not alerted', input);
      }

      return true;
    },
} satisfies NonNullable<Resolvers['Mutation']>;
