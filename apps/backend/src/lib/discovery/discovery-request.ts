import { eq } from 'drizzle-orm';
import { GraphQLError } from 'graphql';
import { users } from '@festgrid/database';
import { isValidIanaTimezone, resolveViewerTimezone } from '@festgrid/domain/users';
import { db } from '../../db/client.js';

const badInput = (message: string) => new GraphQLError(message, { extensions: { code: 'BAD_USER_INPUT' } });

/**
 * Story 15.5 AC 15 (contracts section 3): the viewer checks of `Query.discovery`, moved here so the refresh mutation and Story 15.9 call
 * the same code. Order of the checks, error codes and messages are exactly those `Query.discovery` had. Run before any database read.
 */
export function assertViewerInputs(args: { timezone?: string | null; latitude?: number | null; longitude?: number | null }): void {
  if (args.timezone != null && !isValidIanaTimezone(args.timezone)) throw badInput('Invalid IANA timezone.');
  const hasLatitude = args.latitude != null;
  const hasLongitude = args.longitude != null;
  if (hasLatitude !== hasLongitude) throw badInput('latitude and longitude are sent together or not at all.');
  if (hasLatitude && !(Number.isFinite(args.latitude) && Math.abs(args.latitude as number) <= 90)) throw badInput('latitude must be between -90 and 90.');
  if (hasLongitude && !(Number.isFinite(args.longitude) && Math.abs(args.longitude as number) <= 180)) throw badInput('longitude must be between -180 and 180.');
}

/** The coordinate pair of a request (already checked), or `null`. Used for that request only: never stored, never logged. */
export function viewerLocation(args: { latitude?: number | null; longitude?: number | null }): { latitude: number; longitude: number } | null {
  return args.latitude != null && args.longitude != null ? { latitude: args.latitude, longitude: args.longitude } : null;
}

/** The viewer's zone: the requested one, else the stored one of a signed-in user (one statement), else the default. */
export async function lookupViewerTimezone(args: { userId: string | null; requested?: string | null }): Promise<string> {
  let stored: string | null = null;
  if (args.requested == null && args.userId) {
    const rows = await db.select({ timezone: users.timezone }).from(users).where(eq(users.id, args.userId)).limit(1);
    stored = rows[0]?.timezone ?? null;
  }
  return resolveViewerTimezone({ requested: args.requested, stored });
}
