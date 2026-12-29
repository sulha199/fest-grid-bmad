import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { graphql, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { buildScoutCondition } from '@festgrid/domain/scout'
import type { ScoutFilter } from '@festgrid/shared-types'
import { asScoutEventItems, readScoutCardPage, readScoutIdBlock } from './scout-list-requests'

type Seen = { operation: string; variables: Record<string, unknown> }
const seen: Seen[] = []
let idsAnswer: Record<string, unknown> | null = { events: { items: [], hasMore: false, catalogueVersion: 'v1' } }
let cardsAnswer: Record<string, unknown> | null = { events: { items: [], hasMore: false, catalogueVersion: 'v1' } }

const server = setupServer(
  graphql.query('getScoutEventIds', ({ variables }) => {
    seen.push({ operation: 'ids', variables })
    return HttpResponse.json({ data: idsAnswer })
  }),
  graphql.query('getScoutEvents', ({ variables }) => {
    seen.push({ operation: 'cards', variables })
    return HttpResponse.json({ data: cardsAnswer })
  }),
)
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }))
afterEach(() => {
  seen.length = 0
})
afterAll(() => server.close())

const filter = (keyword: string): ScoutFilter => ({
  id: 'f1', position: 1, types: [], categories: [], keyword, time: 'TODAY', location: null,
  notificationRequested: false, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
})
const request = { filters: [filter('fictionalbatik')], places: { devicePosition: null, savedLocations: new Map() }, timezone: 'Asia/Jakarta' }
const condition = (now: Date) => buildScoutCondition({ filters: request.filters, places: request.places, now, timezone: request.timezone })!
const NOW = new Date('2026-12-25T07:00:00Z')
const idList = (n: number, from = 0) => Array.from({ length: n }, (_, i) => `id-${from + i}`)
const card = (id: string) => ({ id, eventName: `Event ${id}`, slug: id, isFavorited: false, favoriteCount: 0, imageUrl: null, durableImageUrl: null, durableThumbnailUrl: null, location: null, locationKeywords: null, types: null, categories: null, highlight: null, schedules: [] })

describe('readScoutIdBlock (AC 2, 3)', () => {
  it('sends the first block with C, limit 1000, the zone and no offset', async () => {
    idsAnswer = { events: { items: [{ id: 'a' }, { id: 'b' }], hasMore: true, catalogueVersion: 'v7' } }
    const block = await readScoutIdBlock({ request, heldIds: [], now: NOW })
    expect(block).toEqual({ ids: ['a', 'b'], hasMore: true, catalogueVersion: 'v7' })
    expect(seen).toHaveLength(1)
    expect(seen[0]!.variables).toEqual({ limit: 1000, query: condition(NOW), timezone: 'Asia/Jakarta' })
    expect('offset' in seen[0]!.variables).toBe(false)
  })

  it('wraps a later block as and [ id notIn <every id held>, C ]', async () => {
    const held = idList(1000)
    await readScoutIdBlock({ request, heldIds: held, now: NOW })
    expect(seen[0]!.variables.query).toEqual({ operator: 'and', conditions: [{ field: 'id', operator: 'notIn', value: held }, condition(NOW)] })
  })

  it('passes a null catalogue version through', async () => {
    idsAnswer = { events: { items: [], hasMore: false, catalogueVersion: null } }
    expect((await readScoutIdBlock({ request, heldIds: [], now: NOW }))?.catalogueVersion).toBeNull()
  })

  it('sends nothing when no filter can be used', async () => {
    const none = { ...request, filters: [] }
    expect(await readScoutIdBlock({ request: none, heldIds: [], now: NOW })).toBeNull()
    expect(seen).toHaveLength(0)
  })
})

describe('readScoutCardPage (AC 2, 3, 4)', () => {
  it('sends limit 20 and and [ id in <20 ids>, C ] with C built for that read’s now', async () => {
    const ids = idList(45)
    cardsAnswer = { events: { items: ids.slice(20, 40).map(card), hasMore: false, catalogueVersion: 'v1' } }
    const later = new Date('2026-12-25T07:00:30Z')
    await readScoutCardPage({ request, ids, from: 20, now: later })
    expect(seen[0]!.variables).toEqual({
      limit: 20,
      query: { operator: 'and', conditions: [{ field: 'id', operator: 'in', value: ids.slice(20, 40) }, condition(later)] },
      timezone: 'Asia/Jakarta',
    })
    expect('offset' in seen[0]!.variables).toBe(false)
  })

  it('puts the answer in the order of the ids and leaves no placeholder for a missing card', async () => {
    cardsAnswer = { events: { items: [card('c'), card('a')], hasMore: false, catalogueVersion: 'v1' } }
    const page = await readScoutCardPage({ request, ids: ['a', 'b', 'c'], from: 0, now: NOW })
    expect(page?.items.map((i) => i.id)).toEqual(['a', 'c'])
    expect(page?.catalogueVersion).toBe('v1')
  })

  it('sends a short last slice with the same limit', async () => {
    cardsAnswer = { events: { items: [], hasMore: false, catalogueVersion: null } }
    const page = await readScoutCardPage({ request, ids: idList(25), from: 20, now: NOW })
    expect((seen[0]!.variables.query as { conditions: Array<{ value?: string[] }> }).conditions[0]!.value).toHaveLength(5)
    expect(seen[0]!.variables.limit).toBe(20)
    expect(page).toEqual({ items: [], catalogueVersion: null })
  })

  it('sends nothing for an empty slice or when no filter can be used', async () => {
    expect(await readScoutCardPage({ request, ids: idList(20), from: 20, now: NOW })).toBeNull()
    expect(await readScoutCardPage({ request: { ...request, filters: [] }, ids: idList(20), from: 0, now: NOW })).toBeNull()
    expect(seen).toHaveLength(0)
  })

  it('walks a list of 2,300 ids by ids sent and never names an offset', async () => {
    const all = idList(2300)
    // Blocks of 1,000: the server side is simulated by slicing what was not held.
    idsAnswer = null
    const blocks: string[][] = [all.slice(0, 1000), all.slice(1000, 2000), all.slice(2000)]
    const held: string[] = []
    for (const [index, block] of blocks.entries()) {
      idsAnswer = { events: { items: block.map((id) => ({ id })), hasMore: index < 2, catalogueVersion: 'v1' } }
      const result = await readScoutIdBlock({ request, heldIds: held, now: NOW })
      held.push(...result!.ids)
    }
    cardsAnswer = { events: { items: [], hasMore: false, catalogueVersion: 'v1' } }
    for (let from = 0; from < held.length; from += 20) await readScoutCardPage({ request, ids: held, from, now: NOW })
    expect(held).toHaveLength(2300)
    expect(seen.filter((s) => s.operation === 'ids')).toHaveLength(3)
    expect(seen.filter((s) => s.operation === 'cards')).toHaveLength(115)
    expect((seen[1]!.variables.query as { conditions: Array<{ operator?: string; value?: unknown[] }> }).conditions[0]).toMatchObject({ operator: 'notIn' })
    expect(((seen[2]!.variables.query as { conditions: Array<{ value?: unknown[] }> }).conditions[0]!.value)).toHaveLength(2000)
    for (const s of seen) {
      expect(Object.keys(s.variables)).not.toContain('offset')
      expect(JSON.stringify(s.variables)).not.toContain('"offset"')
    }
  })
})

describe('asScoutEventItems', () => {
  it('is the identity (a compile-time equality with getEvents items)', () => {
    const items = [card('x')] as unknown as Parameters<typeof asScoutEventItems>[0]
    expect(asScoutEventItems(items)).toBe(items)
  })
})
