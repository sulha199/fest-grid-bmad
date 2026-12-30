import { QueryClient } from '@tanstack/react-query'
import { describe, expect, it } from 'vitest'
import { applyOptimisticFavorite, confirmFavorite, rollbackFavorite } from './favorite-cache'

// Story 16.10 (AC 15, contracts 8.1): the Scout pages `['scout', { userId, listVersion }]` are a card cache like the others.
const card = (id: string, isFavorited = false) => ({ id, isFavorited, favoriteCount: isFavorited ? 1 : 0 })
const scoutPages = (...ids: string[]) => ({ pages: [{ events: { items: ids.map((id) => card(id)) }, nextFrom: 20 }], pageParams: [0] })
const read = (client: QueryClient) => client.getQueryData<any>(['scout', { userId: 'u1', listVersion: 3 }]).pages[0]

describe('favorite cache: the Scout list pages', () => {
  it('flips the card in the Scout pages, keeps the other fields of the page, and rolls back', () => {
    const client = new QueryClient()
    client.setQueryData(['scout', { userId: 'u1', listVersion: 3 }], scoutPages('a', 'b'))
    const previous = applyOptimisticFavorite(client, 'a')
    expect(previous).toBe(false)
    expect(read(client).events.items.map((i: any) => i.isFavorited)).toEqual([true, false])
    expect(read(client).nextFrom).toBe(20)
    rollbackFavorite(client, 'a', previous)
    expect(read(client).events.items.map((i: any) => i.isFavorited)).toEqual([false, false])
  })

  it('the detail page path (confirmFavorite) updates the Scout pages with the server count', () => {
    const client = new QueryClient()
    client.setQueryData(['scout', { userId: 'u1', listVersion: 3 }], scoutPages('a'))
    confirmFavorite(client, 'a', true, 5)
    expect(read(client).events.items[0]).toMatchObject({ isFavorited: true, favoriteCount: 5 })
  })
})
