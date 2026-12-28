import { QueryClient } from '@tanstack/react-query'
import { describe, expect, it } from 'vitest'
import { applyOptimisticFavorite, confirmFavorite, rollbackFavorite } from './favorite-cache'

const card = (id: string, isFavorited = false) => ({ id, isFavorited, favoriteCount: isFavorited ? 1 : 0 })
const pagesOf = (...pages: string[][]) => ({ pages: pages.map((ids) => ({ events: { items: ids.map((id) => card(id)) } })), pageParams: [] })
const ids = (client: QueryClient, key: unknown[]) =>
  (client.getQueryData<any>(key)?.pages ?? []).flatMap((page: any) => page.events.items.map((i: any) => `${i.id}:${i.isFavorited}`))

describe('favorite toggle cache (review round 3)', () => {
  it('confirmFavorite with the server count sets the count as given in events, discovery and favoriteEvents (the detail page path), never a second ±1', () => {
    const client = new QueryClient()
    client.setQueryData(['discovery', { viewer: 'u1' }], pagesOf(['a']))
    client.setQueryData(['events', 'feed', {}], pagesOf(['a']))
    client.setQueryData(['favoriteEvents'], pagesOf(['a']))
    confirmFavorite(client, 'a', true, 7)
    confirmFavorite(client, 'a', true, 7)
    for (const key of [['discovery', { viewer: 'u1' }], ['events', 'feed', {}], ['favoriteEvents']]) {
      expect(client.getQueryData<any>(key).pages[0].events.items[0]).toMatchObject({ isFavorited: true, favoriteCount: 7 })
    }
  })

  it('flips one card in every cache and rolls back only that card', () => {
    const client = new QueryClient()
    client.setQueryData(['discovery', { viewer: 'u1' }], pagesOf(['a', 'b']))
    client.setQueryData(['events', { q: '' }], pagesOf(['a']))
    const previous = applyOptimisticFavorite(client, 'a')
    expect(previous).toBe(false)
    expect(ids(client, ['discovery', { viewer: 'u1' }])).toEqual(['a:true', 'b:false'])
    rollbackFavorite(client, 'a', previous)
    expect(ids(client, ['discovery', { viewer: 'u1' }])).toEqual(['a:false', 'b:false'])
    expect(ids(client, ['events', { q: '' }])).toEqual(['a:false'])
  })

  it('(a) keeps a page that landed while the toggle ran', () => {
    const client = new QueryClient()
    const key = ['discovery', { viewer: 'u1' }]
    client.setQueryData(key, pagesOf(['a', 'b']))
    const previous = applyOptimisticFavorite(client, 'a')
    client.setQueryData(key, pagesOf(['a', 'b'], ['c', 'd'])) // fetchNextPage landed; its first page still holds the flipped card
    client.setQueryData(key, (old: any) => ({ ...old, pages: [{ events: { items: [card('a', true), card('b')] } }, old.pages[1]] }))
    rollbackFavorite(client, 'a', previous)
    expect(ids(client, key)).toEqual(['a:false', 'b:false', 'c:false', 'd:false'])
  })

  it('(c) does not put a removed query (a sign-out) back in memory', () => {
    const client = new QueryClient()
    const key = ['discovery', { viewer: 'u1' }]
    client.setQueryData(key, pagesOf(['a']))
    const previous = applyOptimisticFavorite(client, 'a')
    client.removeQueries({ queryKey: ['discovery'] })
    rollbackFavorite(client, 'a', previous)
    expect(client.getQueryData(key)).toBeUndefined()
  })

  it('(b) the server answer fixes a card that a landed page reset', () => {
    const client = new QueryClient()
    const key = ['discovery', { viewer: 'u1' }]
    client.setQueryData(key, pagesOf(['a']))
    applyOptimisticFavorite(client, 'a')
    client.setQueryData(key, pagesOf(['a'])) // a fetch overwrote the flip
    confirmFavorite(client, 'a', true)
    expect(ids(client, key)).toEqual(['a:true'])
  })

  it('a rollback leaves a card alone that already shows the old state', () => {
    const client = new QueryClient()
    const key = ['events', { q: '' }]
    client.setQueryData(key, pagesOf(['a']))
    rollbackFavorite(client, 'a', false)
    expect(client.getQueryData<any>(key).pages[0].events.items[0].favoriteCount).toBe(0)
  })
})
