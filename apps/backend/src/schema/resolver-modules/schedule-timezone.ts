// ScheduleTimezone resolvers. Composed into `resolvers` by ../resolvers.ts; a new field goes into one of these modules.

import { Resolvers } from '../../generated/resolvers-types.js';
import { db } from '../../db/client.js';
import { schedules } from '@festgrid/database';
import { requireAuth } from '../../lib/auth/context.js';
import { eq } from 'drizzle-orm';
import { isValidIanaTimezone } from '@festgrid/domain/users';
import { GraphQLError } from 'graphql';

export const scheduleTimezoneMutations = {
    resolveScheduleTimezone: async (_, { scheduleId, timezone }, context) => {
      const authUser = requireAuth(context);

      if (!isValidIanaTimezone(timezone)) {
        throw new GraphQLError('Invalid IANA timezone.', {
          extensions: { code: 'BAD_REQUEST' }
        });
      }

      const scheduleRows = await db.select().from(schedules).where(eq(schedules.id, scheduleId));
      if (scheduleRows.length === 0) {
        throw new GraphQLError('Schedule not found', { extensions: { code: 'NOT_FOUND' } });
      }

      const schedule = scheduleRows[0];
      if (schedule.timezoneStatus !== 'NEEDS_CLARIFICATION') {
        throw new GraphQLError('Schedule timezone is not pending clarification.', {
          extensions: { code: 'INVALID_STATE_TRANSITION' }
        });
      }

      const [updated] = await db.update(schedules)
        .set({
          timezone,
          timezoneStatus: 'RESOLVED',
          updatedAt: new Date(),
        })
        .where(eq(schedules.id, scheduleId))
        .returning();

      return {
        scheduleId: updated.id,
        timezone,
        timezoneStatus: 'RESOLVED' as const,
      };
    },
} satisfies NonNullable<Resolvers['Mutation']>;
