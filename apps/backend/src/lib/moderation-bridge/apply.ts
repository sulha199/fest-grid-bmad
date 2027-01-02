/**
 * Applies the reviewer's decisions. Every write goes through the same GraphQL mutation the moderator's own page uses,
 * executed in-process as the invoking moderator, so there is no second write path with its own rules.
 *
 * Before a decision runs, its item is rebuilt from the database: it must still be pending, its evidence must hash the
 * same, the action must be one that item offers, and a location correction must copy one of the item's candidates, and a group `detach` or `rename` must name a member the item lists.
 * Each decision stands alone (the resolvers own their transactions): one refusal does not undo the others.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { graphql, type GraphQLSchema } from 'graphql';
import { createSchema } from 'graphql-yoga';
import { eq } from 'drizzle-orm';
import { normalizeEventGroupName } from '@festgrid/domain/events';
import { socialMediaAccountProfiles, accountTypeClassificationReviews, defaultLocationChangeRequests } from '@festgrid/database';
import { db } from '../../db/client.js';
import { loadBackendEnv } from '../../env.js';
import { resolvers } from '../../schema/resolvers.js';
import type { GraphQLContext } from '../auth/context.js';
import type { ModerationDecision, ModerationQueue } from './contract.js';
import { listModerationItems, type LocationCandidate, type ModerationExecutor, type ModerationItem } from './queues.js';

export type ModerationOutcome = 'applied' | 'eligible' | 'skipped';

export interface ModerationResult {
  id: string;
  action: string;
  outcome: ModerationOutcome;
  /** A fixed code: not-pending, stale-evidence, action-not-allowed, candidate-not-found, member-not-found, per-run-cap, failed:<GraphQL code>. */
  reason?: string;
  /** The error's own text. It only ever leaves the runner sealed. */
  detail?: string;
}

export class MutationFailed extends Error {
  constructor(
    readonly code: string,
    message: string
  ) {
    super(message);
  }
}

let cachedSchema: GraphQLSchema | null = null;

/** The API's schema, read from `apps/backend/src/schema` (the working directory is `apps/backend`, as for the server). */
function apiSchema(): GraphQLSchema {
  if (!cachedSchema) {
    const dir = resolve(process.cwd(), 'src/schema');
    const typeDefs = readdirSync(dir)
      .filter((file) => file.endsWith('.graphql'))
      .map((file) => readFileSync(join(dir, file), 'utf8'))
      .join('\n');
    cachedSchema = createSchema<GraphQLContext>({ typeDefs, resolvers });
  }
  return cachedSchema;
}

/** Runs one of the API's mutations in-process as the moderator. Every write of the bridge goes through here. */
export async function mutate(moderatorId: string, source: string, variableValues: Record<string, unknown>): Promise<Record<string, unknown>> {
  const contextValue: GraphQLContext = { user: { userId: moderatorId, role: 'moderator' }, clientIp: { address: null, source: 'none' } };
  const result = await graphql({ schema: apiSchema(), source, variableValues, contextValue });
  const error = result.errors?.[0];
  if (error) {
    const code = typeof error.extensions?.code === 'string' ? error.extensions.code : 'INTERNAL';
    throw new MutationFailed(code, error.message);
  }
  return (result.data ?? {}) as Record<string, unknown>;
}

const RESOLVE_REPORT = `mutation($id: ID!, $outcome: ReportOutcome!) { resolveReport(id: $id, outcome: $outcome) { id } }`;
const RESOLVE_REPORTS_FOR_EVENT = `mutation($eventId: ID!) { resolveReportsForEvent(eventId: $eventId) { id } }`;
const HIDE_EVENT = `mutation($id: ID!) { restoreEvent(id: $id, action: DELETE) { id } }`;
const RESOLVE_LOCATION_CHANGE = `mutation($id: ID!, $action: DefaultLocationChangeAction!) { resolveDefaultLocationChange(id: $id, action: $action) { id } }`;
const SET_LOCATION = `mutation($accountId: ID!, $input: SetAccountDefaultLocationInput!) { setAccountDefaultLocation(accountId: $accountId, input: $input, asModeratorCorrection: true) { id } }`;
const EDIT_LOCATION = `mutation($accountId: ID!, $input: SetAccountDefaultLocationInput!) { editAccountDefaultLocation(accountId: $accountId, input: $input, asModeratorCorrection: true) { id } }`;
const CLASSIFY = `mutation($id: ID!, $accountType: AccountType!) { resolveAccountTypeClassificationReview(id: $id, accountType: $accountType) { id } }`;
const DETACH_FROM_GROUP = `mutation($eventId: ID!) { detachEventFromGroup(eventId: $eventId) { id } }`;
const RENAME_GROUP = `mutation($id: ID!, $name: String!) { renameEventGroup(id: $id, name: $name) { id } }`;
const CHANGE_GROUP_KIND = `mutation($id: ID!, $kind: EventGroupKind!) { changeEventGroupKind(id: $id, kind: $kind) { id } }`;
const DISSOLVE_GROUP = `mutation($id: ID!) { dissolveEventGroup(id: $id) { id } }`;
const REVIEW_GROUP = `mutation($id: ID!) { markEventGroupReviewed(id: $id) { id } }`;
const DELETE_PAYLOAD = `mutation($payloadId: ID!) { deleteUnprocessedPayload(payloadId: $payloadId) }`;

function locationInput(candidate: LocationCandidate): Record<string, unknown> {
  const { placeId, coordinates } = candidate.location;
  return placeId ? { placeId } : { latitude: coordinates.latitude, longitude: coordinates.longitude };
}

/** Sets or edits the account's default location, whichever the account's current state calls for. */
async function writeLocation(moderatorId: string, accountId: string, candidate: LocationCandidate): Promise<'set' | 'edited'> {
  const [account] = await db
    .select({ defaultLocation: socialMediaAccountProfiles.defaultLocation })
    .from(socialMediaAccountProfiles)
    .where(eq(socialMediaAccountProfiles.id, accountId));
  const variables = { accountId, input: locationInput(candidate) };
  const empty = account?.defaultLocation == null;
  await mutate(moderatorId, empty ? SET_LOCATION : EDIT_LOCATION, variables);
  return empty ? 'set' : 'edited';
}

async function execute(queue: ModerationQueue, moderatorId: string, item: ModerationItem, decision: ModerationDecision): Promise<void> {
  const { id } = item;
  if (queue === 'reports') {
    const reportIds = (item.evidence.reports as Array<{ reportId: string }>).map((report) => report.reportId);
    if (decision.action === 'restore') {
      await mutate(moderatorId, RESOLVE_REPORTS_FOR_EVENT, { eventId: id });
      return;
    }
    if (decision.action === 'uphold-hide') await mutate(moderatorId, HIDE_EVENT, { id });
    const outcome = decision.action === 'dismiss' ? 'dismissed' : 'upheld';
    for (const reportId of reportIds) await mutate(moderatorId, RESOLVE_REPORT, { id: reportId, outcome });
    return;
  }

  if (queue === 'default-locations') {
    const candidate = (item.evidence.locationCandidates as LocationCandidate[]).find((c) => c.scheduleId === decision.fromScheduleId);
    if (decision.action === 'set') {
      await writeLocation(moderatorId, id, candidate!);
      return;
    }
    if (decision.action === 'correct') {
      const [request] = await db
        .select({ accountId: defaultLocationChangeRequests.accountId })
        .from(defaultLocationChangeRequests)
        .where(eq(defaultLocationChangeRequests.id, id));
      // The location is written first: if the geocoder fails, the request is still pending and nothing changed.
      // An edit supersedes the account's open requests itself; a first-time set does not, so this one is closed here.
      if ((await writeLocation(moderatorId, request.accountId, candidate!)) === 'set') {
        const close = item.evidence.status === 'AWAITING_APPROVAL' ? 'REJECT' : 'ACCEPT';
        await mutate(moderatorId, RESOLVE_LOCATION_CHANGE, { id, action: close });
      }
      return;
    }
    await mutate(moderatorId, RESOLVE_LOCATION_CHANGE, { id, action: decision.action.toUpperCase() });
    return;
  }

  if (queue === 'account-types') {
    const [review] = await db
      .select({ accountId: accountTypeClassificationReviews.accountId, scrapeTriggeredAt: socialMediaAccountProfiles.scrapeTriggeredAt })
      .from(accountTypeClassificationReviews)
      .innerJoin(socialMediaAccountProfiles, eq(socialMediaAccountProfiles.id, accountTypeClassificationReviews.accountId))
      .where(eq(accountTypeClassificationReviews.id, id));
    await mutate(moderatorId, CLASSIFY, { id, accountType: decision.accountType });
    // The mutation marks a first scrape as started even where it cannot start one (no queue on a CI runner). Put the
    // mark back, so the account does not read as "scrape in progress" and the daily batch picks it up.
    if (!loadBackendEnv().scrapingQueueUrl) {
      await db
        .update(socialMediaAccountProfiles)
        .set({ scrapeTriggeredAt: review.scrapeTriggeredAt })
        .where(eq(socialMediaAccountProfiles.id, review.accountId));
    }
    return;
  }

  if (queue === 'event-groups') {
    // Story 13.1: every action goes through the same mutations as the web, as the invoking moderator, and every action also counts as a review.
    if (decision.action === 'keep') await mutate(moderatorId, REVIEW_GROUP, { id });
    else if (decision.action === 'dissolve') await mutate(moderatorId, DISSOLVE_GROUP, { id });
    else if (decision.action === 'detach') await mutate(moderatorId, DETACH_FROM_GROUP, { eventId: decision.memberEventId });
    else if (decision.action === 'rename') {
      // The name is the stored core name of a member the export listed, never free text (the repository is public: a decision holds ids only).
      const member = (item.evidence.members as Array<{ id: string; storedCoreName: string | null }>).find((m) => m.id === decision.nameFromEventId);
      await mutate(moderatorId, RENAME_GROUP, { id, name: member!.storedCoreName });
    } else await mutate(moderatorId, CHANGE_GROUP_KIND, { id, kind: decision.action === 'to-series' ? 'SERIES' : 'PROGRAMME' });
    return;
  }

  await mutate(moderatorId, DELETE_PAYLOAD, { payloadId: id });
}

export interface ModerationRunInput {
  queue: ModerationQueue;
  decisions: ModerationDecision[];
  moderatorId: string;
  /** `validate` checks every decision and writes nothing. */
  mode: 'validate' | 'apply';
  perRunCap: number;
}

export async function runModerationDecisions(input: ModerationRunInput, executor: ModerationExecutor = db): Promise<ModerationResult[]> {
  const results: ModerationResult[] = [];
  let taken = 0;
  for (const decision of input.decisions) {
    const skip = (reason: string, detail?: string) =>
      results.push({ id: decision.id, action: decision.action, outcome: 'skipped', reason, ...(detail ? { detail } : {}) });

    const [item] = await listModerationItems(executor, input.queue, { ids: [decision.id], limit: 1 });
    if (!item) skip('not-pending');
    else if (item.evidenceHash !== decision.evidenceHash) skip('stale-evidence');
    else if (!item.allowedActions.includes(decision.action)) skip('action-not-allowed');
    else if (
      decision.fromScheduleId &&
      !(item.evidence.locationCandidates as LocationCandidate[]).some((c) => c.scheduleId === decision.fromScheduleId)
    )
      skip('candidate-not-found');
    else if (
      (decision.memberEventId || decision.nameFromEventId) &&
      !(item.evidence.members as Array<{ id: string; storedCoreName: string | null }> | undefined)?.some(
        (m) => m.id === (decision.memberEventId ?? decision.nameFromEventId) && (decision.action !== 'rename' || normalizeEventGroupName(m.storedCoreName) !== null),
      )
    )
      skip('member-not-found');
    else if (taken >= input.perRunCap) skip('per-run-cap');
    else {
      taken += 1;
      if (input.mode === 'validate') {
        results.push({ id: decision.id, action: decision.action, outcome: 'eligible' });
        continue;
      }
      try {
        await execute(input.queue, input.moderatorId, item, decision);
        results.push({ id: decision.id, action: decision.action, outcome: 'applied' });
      } catch (err) {
        skip(`failed:${err instanceof MutationFailed ? err.code : 'INTERNAL'}`, err instanceof Error ? err.message : undefined);
      }
    }
  }
  return results;
}
