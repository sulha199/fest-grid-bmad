// Filters resolvers. Composed into `resolvers` by ../resolvers.ts; a new field goes into one of these modules.

import { Resolvers, type EventFilter, type FilterNode } from '../../generated/resolvers-types.js';
import { db } from '../../db/client.js';
import { widgets, embedDomains, aiEventFilters } from '@festgrid/database';
import { activeOnly } from '@festgrid/graphql-select';
import { requireAuth } from '../../lib/auth/context.js';
import { ScoutFilterCapReachedError, normalizeScoutFilterParts, validateScoutFilterParts } from '@festgrid/domain/scout';
import { scoutFilterInputToParts, scoutFilterRowToGraphQL } from '../../lib/scout/map-scout-filter.js';
import { listScoutFilters, createScoutFilter as createScoutFilterRow, updateScoutFilter as updateScoutFilterRow, changeScoutFilterDeletion, setScoutFilterNotification as setScoutFilterNotificationRow, ScoutFilterNotFoundError, ScoutFilterLocationNotFoundError, ScoutFilterStateTransitionError, ScoutFilterUserGoneError } from '../../lib/scout/scout-filter-store.js';
import { ScoutNotificationSyncError } from '../../lib/scout/sync-notification-interest.js';
import { eq, and, desc } from 'drizzle-orm';
import { parse as parseTld } from 'tldts';
import { selectApiKey } from '@festgrid/domain/ai-gateway';
import { callGemini, AiGatewayExhaustedError, AiGatewayBusyError } from '../../lib/ai-gateway/adapter.js';
import { fetchCandidateKeys } from '../../lib/ai-gateway/usage-store.js';
import { checkAndRecordPromptFilterRateLimit } from '../../lib/ai-event-filters/prompt-filter-rate-limit-store.js';
import { GraphQLError } from 'graphql';
import { transformGeminiResponseToFilterExpression, dropUnsupportedVenueTypes, validateFilterNode, resolveStoredFilter, flatFilterFromExpression, expressionFromFlatFilter, isFilterGroupNode } from '@festgrid/domain/ai-event-filters';
import type { EventFilterInput } from '@festgrid/domain/events';
import { loadBackendEnv } from '../../env.js';
import { resolveFilterExpressionAccountIds } from '../../lib/ai-event-filters/resolve-filter-expression-account-ids.js';
import { buildFilterExtractionSystemInstruction, buildFilterExtractionResponseSchema } from '../../lib/ai-event-filters/build-filter-extraction-request.js';
import { formatFilterValidationIssues } from './shared.js';

/**
 * Epic 9 review (P7) -- the legacy flat `resolvedFilter` / `filters` write paths used to store
 * whatever the typed GraphQL input allowed (`radiusMeters: 0`, an unbounded offset, a span with no
 * unit), which `resolveStoredFilter` then had to repair on every read. Reject it up front through
 * the same validator as the expression paths. An empty flat filter ("no filter") stays valid.
 */
export function assertValidFlatFilter(filter: unknown): void {
  const expression = expressionFromFlatFilter((filter ?? {}) as EventFilterInput);
  if (isFilterGroupNode(expression) && expression.children.length === 0) {
    return;
  }
  const validation = validateFilterNode(expression);
  if (!validation.valid) {
    throw new GraphQLError(formatFilterValidationIssues(validation.issues), {
      extensions: { code: 'BAD_USER_INPUT' }
    });
  }
}

/**
 * Story 16.6 (contracts 7.1): the Scout filter store's typed refusals become the GraphQL errors of the table. Every message is a fixed
 * sentence (never a part of a filter, a place or an id); numbers and issue codes go in `extensions` only.
 */
export function toScoutFilterGraphQLError(err: unknown): unknown {
  if (err instanceof ScoutFilterCapReachedError) {
    return new GraphQLError(err.message, { extensions: { code: 'SCOUT_FILTER_CAP_REACHED', activeCount: err.activeCount, cap: err.cap } });
  }
  if (err instanceof ScoutFilterLocationNotFoundError) {
    return new GraphQLError(err.message, { extensions: { code: 'NOT_FOUND', issues: ['LOCATION_NOT_FOUND'] } });
  }
  if (err instanceof ScoutFilterNotFoundError) {
    return new GraphQLError(err.message, { extensions: { code: 'NOT_FOUND' } });
  }
  if (err instanceof ScoutFilterStateTransitionError) {
    return new GraphQLError(err.message, { extensions: { code: 'INVALID_STATE_TRANSITION' } });
  }
  if (err instanceof ScoutFilterUserGoneError) {
    // The session is valid but the user row is gone (a deleted account): the caller is no longer signed in as anyone.
    return new GraphQLError(err.message, { extensions: { code: 'UNAUTHENTICATED' } });
  }
  if (err instanceof GraphQLError) return err;
  // Any other failure (a driver error: CHECK, FK, a refused character...) carries the failing row in its text. Answer a fixed sentence and
  // log the SQLSTATE code only, never the driver's message, detail or cause (AC 9: no message or log line holds a part of a filter).
  const sqlState = scoutFilterSqlState(err);
  if (err instanceof ScoutNotificationSyncError) console.error('[scoutFilter] bell sync failed: its read returned no boolean row');
  else console.error(`[scoutFilter] database statement failed${sqlState ? ` (SQLSTATE ${sqlState})` : ''}`);
  return new GraphQLError('Scout filter could not be saved', { extensions: { code: 'INTERNAL_SERVER_ERROR' } });
}

/** The five-character SQLSTATE of a driver error (directly or on its `cause`), or `null`; nothing else of the error is read. */
export function scoutFilterSqlState(err: unknown): string | null {
  for (const candidate of [err, (err as { cause?: unknown } | null)?.cause]) {
    const code = (candidate as { code?: unknown } | null)?.code;
    if (typeof code === 'string' && /^[0-9A-Z]{5}$/.test(code)) return code;
  }
  return null;
}

/** Postgres refuses U+0000 in a text value (22021) and the shared validator lets it through, so it is refused here before any statement. */
export function scoutFilterNulIssues(parts: ReturnType<typeof normalizeScoutFilterParts>): Array<'KEYWORD_INVALID' | 'PLACE_INVALID'> {
  const issues: Array<'KEYWORD_INVALID' | 'PLACE_INVALID'> = [];
  if (parts.keyword !== null && parts.keyword.includes('\u0000')) issues.push('KEYWORD_INVALID');
  const label = parts.location !== null && parts.location.kind === 'PICKED_PLACE' ? parts.location.label : null;
  if (typeof label === 'string' && label.includes('\u0000')) issues.push('PLACE_INVALID');
  return issues;
}

/** Normalizes then validates the five parts of a create or update BEFORE any database statement; `BAD_USER_INPUT` + `issues` when not valid. */
export function prepareScoutFilterParts(input: Parameters<typeof scoutFilterInputToParts>[0]) {
  const parts = normalizeScoutFilterParts(scoutFilterInputToParts(input));
  const issues: string[] = [...validateScoutFilterParts(parts)];
  for (const issue of scoutFilterNulIssues(parts)) if (!issues.includes(issue)) issues.push(issue);
  if (issues.length > 0) {
    throw new GraphQLError('Scout filter is not valid', { extensions: { code: 'BAD_USER_INPUT', issues } });
  }
  return parts;
}

export const filtersTypes = {
  EventFilter: {
    // `EventFilter.dayOfWeek` is a list type, but the domain's flat shape deliberately carries a lone
    // weekday as a bare string (the compiler accepts both). graphql-js refuses a scalar for a list
    // field -- "Expected Iterable" -- which failed the whole response for a prompt as ordinary as
    // "events on Fridays". Wrap at the boundary, once, for every place an `EventFilter` is returned
    // (Epic 9 review P5).
    dayOfWeek: (parent) => {
      const value: unknown = parent.dayOfWeek;
      if (value === null || value === undefined) {
        return null;
      }
      return (Array.isArray(value) ? value : [value]) as Exclude<EventFilter['dayOfWeek'], undefined>;
    },
  },
  AIEventFilter: {
    resolvedFilter: (parent) => resolveStoredFilter(parent.resolvedFilter).flatFilter as EventFilter | null,
    expression: (parent) => resolveStoredFilter(parent.resolvedFilter).expression as FilterNode,
  },
  Widget: {
    filters: (parent) => resolveStoredFilter(parent.filters).flatFilter as EventFilter | null,
    expression: (parent) => resolveStoredFilter(parent.filters).expression as FilterNode,
    createdAt: (parent) => parent.createdAt instanceof Date ? parent.createdAt.toISOString() : parent.createdAt,
    deletedAt: (parent) => parent.deletedAt instanceof Date ? parent.deletedAt.toISOString() : (parent.deletedAt || null),
  },
  PublicWidget: {
    filters: (parent) => resolveStoredFilter(parent.filters).flatFilter as EventFilter | null,
    expression: (parent) => resolveStoredFilter(parent.filters).expression as FilterNode,
    createdAt: (parent) => parent.createdAt instanceof Date ? parent.createdAt.toISOString() : parent.createdAt,
  },
  EmbedDomain: {
    createdAt: (parent) => parent.createdAt instanceof Date ? parent.createdAt.toISOString() : parent.createdAt,
    deletedAt: (parent) => parent.deletedAt instanceof Date ? parent.deletedAt.toISOString() : (parent.deletedAt || null),
  },
} satisfies Resolvers;

export const filtersQueries = {
    // Story 16.6 (AD-73) -- the caller's own ACTIVE filters by position, one SELECT. `limit` is the cap for a user and null for a moderator
    // (the role comes from the session: no extra statement). `[]` for a user with none.
    myScoutFilters: async (_, __, context) => {
      const authUser = requireAuth(context);
      const rows = await listScoutFilters(authUser.userId);
      return { items: rows.map(scoutFilterRowToGraphQL), limit: authUser.role === 'moderator' ? null : loadBackendEnv().maxScoutFiltersFreeUser };
    },
    myAIEventFilters: async (_, __, context) => {
      const authUser = requireAuth(context);
      const rows = await db.select().from(aiEventFilters)
        .where(and(eq(aiEventFilters.ownerUserId, authUser.userId), activeOnly(aiEventFilters)))
        .orderBy(desc(aiEventFilters.createdAt));
      return rows.map((r) => ({
        ...r,
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
        deletedAt: r.deletedAt ? r.deletedAt.toISOString() : null,
      }));
    },
    myWidgets: async (_, __, context) => {
      const authUser = requireAuth(context);
      const rows = await db.select().from(widgets).where(and(eq(widgets.ownerUserId, authUser.userId), activeOnly(widgets)));
      return rows.map(row => ({ ...row, createdAt: row.createdAt.toISOString(), deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null }));
    },
    // Public (Story 6.5a AC6): reads only the columns `PublicWidget` exposes, so the owner never leaves the database.
    widgetById: async (_, { id }) => {
      const [row] = await db
        .select({ id: widgets.id, filters: widgets.filters, displayMode: widgets.displayMode, theme: widgets.theme, createdAt: widgets.createdAt })
        .from(widgets)
        .where(and(eq(widgets.id, id), activeOnly(widgets)));
      return row ? { ...row, createdAt: row.createdAt.toISOString() } : null;
    },
    embedDomainsForWidget: async (_, { widgetId }, context) => {
      const authUser = requireAuth(context);
      const [widget] = await db.select().from(widgets).where(and(eq(widgets.id, widgetId), eq(widgets.ownerUserId, authUser.userId), activeOnly(widgets)));
      if (!widget) {
        throw new GraphQLError('Widget not found or unauthorized', { extensions: { code: 'NOT_FOUND' } });
      }
      const rows = await db.select().from(embedDomains).where(and(eq(embedDomains.widgetId, widgetId), activeOnly(embedDomains)));
      return rows.map(row => ({ ...row, createdAt: row.createdAt.toISOString(), deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null }));
    },
    isOriginAllowedForWidget: async (_, { widgetId, origin }) => {
      const cleanOrigin = origin.toLowerCase().replace(/^https?:\/\//, '').split('/')[0];
      const activePatterns = await db.select().from(embedDomains).where(and(eq(embedDomains.widgetId, widgetId), activeOnly(embedDomains)));
      
      for (const row of activePatterns) {
        const pattern = row.pattern.toLowerCase();
        if (pattern.startsWith('*.')) {
          const suffix = pattern.slice(2);
          if (cleanOrigin === suffix || cleanOrigin.endsWith('.' + suffix)) {
            return true;
          }
        } else {
          if (pattern === cleanOrigin) {
            return true;
          }
        }
      }
      return false;
    },
} satisfies NonNullable<Resolvers['Query']>;

export const filtersMutations = {
    // Story 16.6 (AD-73 rules 6 to 8, contracts 7.1) -- the four Scout filter fields: signed in first, the owner is the session, never an argument.
    createScoutFilter: async (_, { input }, context) => {
      const authUser = requireAuth(context);
      const parts = prepareScoutFilterParts(input);
      try {
        return scoutFilterRowToGraphQL(await createScoutFilterRow({ userId: authUser.userId, parts }));
      } catch (err) {
        throw toScoutFilterGraphQLError(err);
      }
    },
    updateScoutFilter: async (_, { id, input }, context) => {
      const authUser = requireAuth(context);
      const parts = prepareScoutFilterParts(input);
      try {
        return scoutFilterRowToGraphQL(await updateScoutFilterRow({ userId: authUser.userId, id, parts }));
      } catch (err) {
        throw toScoutFilterGraphQLError(err);
      }
    },
    deleteScoutFilter: async (_, { id, action }, context) => {
      const authUser = requireAuth(context);
      try {
        const { row, activeSavedLocationId, interestChange } = await changeScoutFilterDeletion({ userId: authUser.userId, id, action });
        return { filter: scoutFilterRowToGraphQL({ row, activeSavedLocationId }), interestChange };
      } catch (err) {
        throw toScoutFilterGraphQLError(err);
      }
    },
    // Story 16.11 (AD-74 rule 5, contracts 7.1) -- the bell of one own filter; records the request only, nothing is sent.
    setScoutFilterNotification: async (_, { id, requested }, context) => {
      const authUser = requireAuth(context);
      try {
        const { row, activeSavedLocationId, interestChange } = await setScoutFilterNotificationRow({ userId: authUser.userId, id, requested });
        return { filter: scoutFilterRowToGraphQL({ row, activeSavedLocationId }), interestChange };
      } catch (err) {
        throw toScoutFilterGraphQLError(err);
      }
    },
    resolvePromptToEventFilter: async (_, { prompt }, context) => {
      const authUser = requireAuth(context);

      if (!prompt || typeof prompt !== 'string' || prompt.trim().length === 0 || prompt.length > 2000) {
        throw new GraphQLError('Prompt must be between 1 and 2000 characters', {
          extensions: { code: 'BAD_USER_INPUT' }
        });
      }

      // Story 9.8 -- per-user request-volume guard, distinct from and additive to callVendor's
      // per-key lock/timeout/backoff (callGemini -> callVendor, Story 0.i2a/0.i2c below). This
      // check bounds how often THIS USER may call this mutation; it never replaces or is replaced
      // by that per-key mechanism. Runs before the candidate-key lookup so a denied request never
      // pays for it.
      const rateLimitAllowed = await checkAndRecordPromptFilterRateLimit(authUser.userId);
      if (!rateLimitAllowed) {
        throw new GraphQLError('You are sending prompts too quickly. Please wait a few minutes and try again.', {
          extensions: { code: 'RATE_LIMITED' }
        });
      }

      // NO_API_KEY Pre-Check (matches extractEventDataFromUrl's established pattern)
      const candidates = await fetchCandidateKeys('gemini', [authUser.userId]);
      const chosenKey = selectApiKey(candidates, 'TIER_1_USER_SPECIFIC');
      if (!chosenKey) {
        throw new GraphQLError('Contribute your own Gemini API key to use this feature.', {
          extensions: { code: 'NO_API_KEY' }
        });
      }

      try {
        const response = await callGemini({
          contents: `Parse this prompt: "${prompt}"`,
          systemInstruction: buildFilterExtractionSystemInstruction(),
          responseMimeType: 'application/json',
          responseSchema: buildFilterExtractionResponseSchema(),
          provider: 'gemini',
          subscriberUserIds: [authUser.userId],
          // Dedicated model: the shared lite GEMINI_MODEL fills this schema with guesses on vague
          // prompts ("exciting events for kids" -> a hallucinated leaf). See GEMINI_FILTER_MODEL.
          model: loadBackendEnv().geminiFilterModel,
        });

        let parsed: any;
        try {
          const rawText = response.text.replace(/^\s*```json/, '').replace(/```\s*$/, '').trim();
          parsed = JSON.parse(rawText);
        } catch (parseError) {
          throw new GraphQLError('Failed to parse AI response.', {
            extensions: { code: 'INTERNAL_SERVER_ERROR' }
          });
        }

        const { expression: transformedExpression, caveats: extractionCaveats } = transformGeminiResponseToFilterExpression(parsed);
        // Venue-type filtering is not supported yet (nothing reliably populates the field): never
        // apply a venueType leaf, report it instead. See the BACKLOG venue-type design item.
        const { expression: rawExpression, caveats: venueCaveats } = dropUnsupportedVenueTypes(transformedExpression);
        const { expression, caveats: accountCaveats } = await resolveFilterExpressionAccountIds(rawExpression, authUser.userId);

        let resolvedFilter: any;
        try {
          resolvedFilter = flatFilterFromExpression(expression);
        } catch {
          // Honest "no flat projection" for a non-flat (OR/NOT-containing) expression -- never a
          // fabricated partial filter, never a 500 (AC4, matching Story 9.3's `resolveStoredFilter`
          // precedent, adapted for this field's non-null GraphQL contract).
          resolvedFilter = {};
        }

        return {
          resolvedFilter: resolvedFilter,
          expression: expression,
          caveats: [...extractionCaveats, ...venueCaveats, ...accountCaveats],
        };
      } catch (err) {
        if (err instanceof AiGatewayExhaustedError) {
          throw new GraphQLError('No available Gemini API key or quota exceeded.', {
            extensions: { code: 'QUOTA_EXHAUSTED' }
          });
        }
        // Temporary key contention, not exhausted quota: a distinct, retryable code.
        if (err instanceof AiGatewayBusyError) {
          throw new GraphQLError('Gemini is temporarily busy. Please try again in a moment.', {
            extensions: { code: 'TEMPORARILY_BUSY' }
          });
        }
        throw err;
      }
    },
    saveAIEventFilter: async (_, { prompt, resolvedFilter, expression }, context) => {
      const authUser = requireAuth(context);

      if (!prompt || typeof prompt !== 'string' || prompt.trim().length === 0 || prompt.length > 2000) {
        throw new GraphQLError('Prompt must be between 1 and 2000 characters', {
          extensions: { code: 'BAD_USER_INPUT' }
        });
      }

      if ((resolvedFilter == null) === (expression == null)) {
        throw new GraphQLError('Provide exactly one of resolvedFilter or expression.', {
          extensions: { code: 'BAD_USER_INPUT' }
        });
      }

      let storedValue: any = resolvedFilter;
      if (expression) {
        const validation = validateFilterNode(expression);
        if (!validation.valid) {
          throw new GraphQLError(formatFilterValidationIssues(validation.issues), {
            extensions: { code: 'BAD_USER_INPUT' }
          });
        }
        storedValue = { version: 2, expression: validation.node };
      } else {
        assertValidFlatFilter(resolvedFilter);
      }

      const [inserted] = await db.insert(aiEventFilters).values({
        ownerUserId: authUser.userId,
        prompt: prompt,
        resolvedFilter: storedValue,
      }).returning();

      return {
        ...inserted,
        createdAt: inserted.createdAt.toISOString(),
        updatedAt: inserted.updatedAt.toISOString(),
        deletedAt: inserted.deletedAt ? inserted.deletedAt.toISOString() : null,
      };
    },
    deleteAIEventFilter: async (_, { id, action }, context) => {
      const authUser = requireAuth(context);
      const [existing] = await db.select().from(aiEventFilters)
        .where(and(eq(aiEventFilters.id, id), eq(aiEventFilters.ownerUserId, authUser.userId)));

      if (!existing) {
        throw new GraphQLError('AIEventFilter not found', { extensions: { code: 'NOT_FOUND' } });
      }

      if (action === 'DELETE') {
        if (existing.deletedAt !== null) {
          throw new GraphQLError('AIEventFilter is already deleted', { extensions: { code: 'INVALID_STATE_TRANSITION' } });
        }
        const [updated] = await db.update(aiEventFilters)
          .set({ deletedAt: new Date(), updatedAt: new Date() })
          .where(eq(aiEventFilters.id, id))
          .returning();
        return {
          ...updated,
          createdAt: updated.createdAt.toISOString(),
          updatedAt: updated.updatedAt.toISOString(),
          deletedAt: updated.deletedAt ? updated.deletedAt.toISOString() : null,
        };
      } else if (action === 'RESTORE') {
        if (existing.deletedAt === null) {
          throw new GraphQLError('AIEventFilter is already active', { extensions: { code: 'INVALID_STATE_TRANSITION' } });
        }
        const [updated] = await db.update(aiEventFilters)
          .set({ deletedAt: null, updatedAt: new Date() })
          .where(eq(aiEventFilters.id, id))
          .returning();
        return {
          ...updated,
          createdAt: updated.createdAt.toISOString(),
          updatedAt: updated.updatedAt.toISOString(),
          deletedAt: null,
        };
      }
      throw new GraphQLError('Invalid action', { extensions: { code: 'BAD_REQUEST' } });
    },
    createWidget: async (_, { input }, context) => {
      const authUser = requireAuth(context);

      if ((input.filters == null) === (input.expression == null)) {
        throw new GraphQLError('Provide exactly one of filters or expression.', {
          extensions: { code: 'BAD_USER_INPUT' }
        });
      }

      let storedValue: any = input.filters;
      if (input.expression) {
        const validation = validateFilterNode(input.expression);
        if (!validation.valid) {
          throw new GraphQLError(formatFilterValidationIssues(validation.issues), {
            extensions: { code: 'BAD_USER_INPUT' }
          });
        }
        storedValue = { version: 2, expression: validation.node };
      } else if (typeof input.filters !== 'object' || input.filters === null) {
        throw new GraphQLError('Filters must be a valid JSON object', { extensions: { code: 'BAD_REQUEST' } });
      } else {
        assertValidFlatFilter(input.filters);
      }

      const [inserted] = await db.insert(widgets).values({
        ownerUserId: authUser.userId,
        filters: storedValue,
        displayMode: input.displayMode || 'CARD',
        theme: input.theme || 'LIGHT',
      }).returning();
      return { ...inserted, createdAt: inserted.createdAt.toISOString(), deletedAt: null };
    },
    updateWidget: async (_, { id, input }, context) => {
      const authUser = requireAuth(context);

      const [existing] = await db.select().from(widgets).where(and(eq(widgets.id, id), eq(widgets.ownerUserId, authUser.userId)));
      if (!existing) {
        throw new GraphQLError('Widget not found or unauthorized', { extensions: { code: 'NOT_FOUND' } });
      }
      if (existing.deletedAt !== null) {
        throw new GraphQLError('Cannot update a deleted widget', { extensions: { code: 'INVALID_STATE_TRANSITION' } });
      }

      // `!= null` (not `!== undefined`) so an explicit `null` -- which generated clients routinely
      // send for an unset optional -- counts as absent, exactly as `createWidget` already treats it.
      if (input.filters != null && input.expression != null) {
        throw new GraphQLError('Provide either filters or expression, not both, in the same call.', {
          extensions: { code: 'BAD_USER_INPUT' }
        });
      }

      const updateFields: any = {};
      if (input.expression != null) {
        const validation = validateFilterNode(input.expression);
        if (!validation.valid) {
          throw new GraphQLError(formatFilterValidationIssues(validation.issues), {
            extensions: { code: 'BAD_USER_INPUT' }
          });
        }
        updateFields.filters = { version: 2, expression: validation.node };
      } else if (input.filters != null) {
        if (typeof input.filters !== 'object') {
          throw new GraphQLError('Filters must be a valid JSON object', { extensions: { code: 'BAD_REQUEST' } });
        }
        assertValidFlatFilter(input.filters);
        updateFields.filters = input.filters;
      }
      if (input.displayMode !== undefined) {
        updateFields.displayMode = input.displayMode;
      }
      if (input.theme !== undefined) {
        updateFields.theme = input.theme;
      }

      const [updated] = await db.update(widgets)
        .set(updateFields)
        .where(eq(widgets.id, id))
        .returning();
      return { ...updated, createdAt: updated.createdAt.toISOString(), deletedAt: updated.deletedAt ? updated.deletedAt.toISOString() : null };
    },
    deleteWidget: async (_, { id, action }, context) => {
      const authUser = requireAuth(context);
      const [existing] = await db.select().from(widgets).where(and(eq(widgets.id, id), eq(widgets.ownerUserId, authUser.userId)));
      if (!existing) {
        throw new GraphQLError('Widget not found or unauthorized', { extensions: { code: 'NOT_FOUND' } });
      }

      if (action === 'DELETE') {
        if (existing.deletedAt !== null) {
          throw new GraphQLError('Widget is already deleted', { extensions: { code: 'INVALID_STATE_TRANSITION' } });
        }
        const [updated] = await db.update(widgets)
          .set({ deletedAt: new Date() })
          .where(eq(widgets.id, id))
          .returning();
        return { ...updated, createdAt: updated.createdAt.toISOString(), deletedAt: updated.deletedAt ? updated.deletedAt.toISOString() : null };
      } else if (action === 'RESTORE') {
        if (existing.deletedAt === null) {
          throw new GraphQLError('Widget is already active', { extensions: { code: 'INVALID_STATE_TRANSITION' } });
        }
        const [updated] = await db.update(widgets)
          .set({ deletedAt: null })
          .where(eq(widgets.id, id))
          .returning();
        return { ...updated, createdAt: updated.createdAt.toISOString(), deletedAt: null };
      }
      throw new GraphQLError('Invalid action', { extensions: { code: 'BAD_REQUEST' } });
    },
    registerEmbedDomain: async (_, { widgetId, pattern }, context) => {
      const authUser = requireAuth(context);
      
      const [widget] = await db.select().from(widgets).where(and(eq(widgets.id, widgetId), eq(widgets.ownerUserId, authUser.userId), activeOnly(widgets)));
      if (!widget) {
        throw new GraphQLError('Widget not found or unauthorized', { extensions: { code: 'NOT_FOUND' } });
      }

      let cleanPattern = pattern.toLowerCase().trim().replace(/^https?:\/\//, '').split('/')[0];
      
      const isWildcard = cleanPattern.startsWith('*.');
      if (isWildcard) {
        const suffix = cleanPattern.slice(2);
        if (!suffix || suffix.includes('*')) {
          throw new GraphQLError('Invalid wildcard pattern format', { extensions: { code: 'BAD_REQUEST' } });
        }
        const parsed = parseTld(suffix, { allowPrivateDomains: true });
        const isPublicSuffix = parsed.publicSuffix === suffix;
        const isSharedHostingDomain = parsed.domain === suffix && parsed.publicSuffix && parsed.publicSuffix.includes('.');
        if (isPublicSuffix || parsed.domain === null || isSharedHostingDomain) {
          throw new GraphQLError(`Wildcard suffix "${suffix}" is a public suffix or shared hosting domain and is not allowed.`, { extensions: { code: 'BAD_REQUEST' } });
        }
      } else {
        if (cleanPattern.includes('*')) {
          throw new GraphQLError('Pattern cannot contain wildcards unless it starts with "*."', { extensions: { code: 'BAD_REQUEST' } });
        }
      }

      const [inserted] = await db.insert(embedDomains)
        .values({
          widgetId,
          pattern: cleanPattern,
        })
        .onConflictDoUpdate({
          target: [embedDomains.widgetId, embedDomains.pattern],
          set: {
            deletedAt: null,
          }
        })
        .returning();
      return { ...inserted, createdAt: inserted.createdAt.toISOString(), deletedAt: null };
    },
    deregisterEmbedDomain: async (_, { id, action }, context) => {
      const authUser = requireAuth(context);
      
      const [existing] = await db.select({
        id: embedDomains.id,
        widgetId: embedDomains.widgetId,
        pattern: embedDomains.pattern,
        deletedAt: embedDomains.deletedAt,
        ownerUserId: widgets.ownerUserId,
      })
      .from(embedDomains)
      .innerJoin(widgets, eq(embedDomains.widgetId, widgets.id))
      .where(and(eq(embedDomains.id, id), eq(widgets.ownerUserId, authUser.userId)));

      if (!existing) {
        throw new GraphQLError('EmbedDomain not found or unauthorized', { extensions: { code: 'NOT_FOUND' } });
      }

      if (action === 'DELETE') {
        if (existing.deletedAt !== null) {
          throw new GraphQLError('Embed domain has already been deregistered', { extensions: { code: 'INVALID_STATE_TRANSITION' } });
        }
        const [updated] = await db.update(embedDomains)
          .set({ deletedAt: new Date() })
          .where(eq(embedDomains.id, id))
          .returning();
        return { ...updated, createdAt: updated.createdAt.toISOString(), deletedAt: updated.deletedAt ? updated.deletedAt.toISOString() : null };
      } else if (action === 'RESTORE') {
        if (existing.deletedAt === null) {
          throw new GraphQLError('Embed domain is already active', { extensions: { code: 'INVALID_STATE_TRANSITION' } });
        }
        const [updated] = await db.update(embedDomains)
          .set({ deletedAt: null })
          .where(eq(embedDomains.id, id))
          .returning();
        return { ...updated, createdAt: updated.createdAt.toISOString(), deletedAt: null };
      }
      throw new GraphQLError('Invalid action', { extensions: { code: 'BAD_REQUEST' } });
    },
} satisfies NonNullable<Resolvers['Mutation']>;
