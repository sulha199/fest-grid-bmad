import { buildScoutCondition, SCOUT_CARD_PAGE_SIZE, SCOUT_ID_BLOCK_SIZE } from '@festgrid/domain/scout'
import {
  GetScoutEventIdsDocument,
  GetScoutEventsDocument,
  type GetEventsQuery,
  type GetScoutEventIdsQuery,
  type GetScoutEventsQuery,
} from '@/generated/graphql'
import { graphqlClient } from '@/lib/graphql-client'
import type { ScoutListRequest } from '@/lib/state/scout-list-store'

// Story 16.9 (AD-72 rules 1 and 2; contracts 6.3 and 8.1): the two reads of the Scout list, both through `Query.events`. This file is the one
// place that builds the two wrappers around the Scout condition `C`. `C` is worked out for the `now` of THAT read (never frozen at the search).
// No request here ever has an `offset`: the client advances by ids sent.

export type ScoutEventItem = GetScoutEventsQuery['events']['items'][number]

/**
 * The Scout cards have the item fields of `getEvents` (a test pins the two selections), so one list view takes both. This function compiles
 * only while the two types stay structurally the same: no `as any`, no cast.
 */
export function asScoutEventItems(items: ScoutEventItem[]): GetEventsQuery['events']['items'] {
  return items
}

type Condition = NonNullable<ReturnType<typeof buildScoutCondition>>

function conditionFor(request: ScoutListRequest, now: Date): Condition | null {
  return buildScoutCondition({ filters: request.filters, places: request.places, now, timezone: request.timezone })
}

/** `query` of an ID search: `C` for the first block, `and [ { id notIn <every id held> }, C ]` for a later one. */
export function wrapIdBlockCondition(condition: Condition, heldIds: readonly string[]): Condition {
  if (heldIds.length === 0) return condition
  return { operator: 'and', conditions: [{ field: 'id', operator: 'notIn', value: [...heldIds] }, condition] }
}

/** `query` of a card read: `and [ { id in <the slice> }, C ]`. */
export function wrapCardReadCondition(condition: Condition, ids: readonly string[]): Condition {
  return { operator: 'and', conditions: [{ field: 'id', operator: 'in', value: [...ids] }, condition] }
}

export interface ScoutIdBlock {
  ids: string[]
  hasMore: boolean
  /** `null` when the server could not read the version: the caller treats it as "rebuild" (AD-71 rule 7). */
  catalogueVersion: string | null
}

/** One ID search of at most 1,000 ids. `null` = no filter can be used, so no request was sent. */
export async function readScoutIdBlock(args: { request: ScoutListRequest; heldIds: readonly string[]; now: Date }): Promise<ScoutIdBlock | null> {
  const condition = conditionFor(args.request, args.now)
  if (condition === null) return null
  const response = await graphqlClient.request<GetScoutEventIdsQuery>(GetScoutEventIdsDocument, {
    limit: SCOUT_ID_BLOCK_SIZE,
    query: wrapIdBlockCondition(condition, args.heldIds),
    timezone: args.request.timezone,
  })
  return {
    ids: response.events.items.map((item) => item.id),
    hasMore: response.events.hasMore,
    catalogueVersion: response.events.catalogueVersion,
  }
}

export interface ScoutCardPage {
  /** In the order of the ids; an id with no card (hidden, deleted, ended, no longer matching) leaves nothing. */
  items: ScoutEventItem[]
  catalogueVersion: string | null
}

/** One card read of the slice `ids[from, from + 20)`. `null` = no filter can be used, or the slice is empty: no request was sent. */
export async function readScoutCardPage(args: { request: ScoutListRequest; ids: readonly string[]; from: number; now: Date }): Promise<ScoutCardPage | null> {
  const slice = args.ids.slice(args.from, args.from + SCOUT_CARD_PAGE_SIZE)
  if (slice.length === 0) return null
  const condition = conditionFor(args.request, args.now)
  if (condition === null) return null
  const response = await graphqlClient.request<GetScoutEventsQuery>(GetScoutEventsDocument, {
    limit: SCOUT_CARD_PAGE_SIZE,
    query: wrapCardReadCondition(condition, slice),
    timezone: args.request.timezone,
  })
  const byId = new Map(response.events.items.map((item) => [item.id, item] as const))
  const items = slice.flatMap((id) => {
    const item = byId.get(id)
    return item === undefined ? [] : [item]
  })
  return { items, catalogueVersion: response.events.catalogueVersion }
}
