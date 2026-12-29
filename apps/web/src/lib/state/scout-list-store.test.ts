import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SCOUT_ID_BLOCK_SIZE } from '@festgrid/domain/scout'
import {
  hashScoutListKey,
  MAX_ENTRY_IDS,
  parseScoutListEntry,
  peekScoutListHash,
  readScoutListEntry,
  SCOUT_LIST_STORAGE_KEY,
  scoutListGeneration,
  useScoutListStore,
  type ScoutListState,
} from './scout-list-store'

const HASH = 'a'.repeat(64)
const request = {
  filters: [],
  places: { devicePosition: null, savedLocations: new Map() },
  timezone: 'Asia/Jakarta',
}
const next = (over: Partial<Pick<ScoutListState, 'userId' | 'filtersHash' | 'day' | 'catalogueVersion' | 'ids' | 'hasMore' | 'devicePosition'>> = {}) => ({
  userId: 'user-a',
  filtersHash: HASH,
  day: '2026-12-25',
  catalogueVersion: 'v1',
  ids: ['e1', 'e2'],
  hasMore: false,
  devicePosition: null,
  request,
  ...over,
})
const stored = () => window.localStorage.getItem(SCOUT_LIST_STORAGE_KEY)
const validEntry = { v: 1, userId: 'user-a', filtersHash: HASH, day: '2026-12-25', catalogueVersion: 'v1', ids: ['e1'], hasMore: true }

beforeEach(() => {
  window.localStorage.clear()
  useScoutListStore.getState().clear()
})
afterEach(() => vi.restoreAllMocks())

describe('parseScoutListEntry (AC 8: untrusted JSON)', () => {
  it('reads a valid entry', () => {
    expect(parseScoutListEntry(JSON.stringify(validEntry))).toEqual(validEntry)
  })

  it.each([
    ['not a string', null],
    ['not JSON', '{nope'],
    ['an array', '[]'],
    ['null', 'null'],
    ['another v', JSON.stringify({ ...validEntry, v: 2 })],
    ['no v', JSON.stringify({ ...validEntry, v: undefined })],
    ['userId not a string', JSON.stringify({ ...validEntry, userId: 5 })],
    ['filtersHash not a string', JSON.stringify({ ...validEntry, filtersHash: null })],
    ['day not a string', JSON.stringify({ ...validEntry, day: 1 })],
    ['catalogueVersion null', JSON.stringify({ ...validEntry, catalogueVersion: null })],
    ['hasMore not a boolean', JSON.stringify({ ...validEntry, hasMore: 'yes' })],
    ['ids not an array', JSON.stringify({ ...validEntry, ids: 'e1' })],
    ['an id that is not a string', JSON.stringify({ ...validEntry, ids: ['e1', 2] })],
    ['filtersHash that is not 64 lowercase hex characters', JSON.stringify({ ...validEntry, filtersHash: 'A'.repeat(64) })],
    ['an id with text that is not an id', JSON.stringify({ ...validEntry, ids: ['e1', "x' or 1=1"] })],
    ['an empty id', JSON.stringify({ ...validEntry, ids: [''] })],
    ['more than 1,000 ids', JSON.stringify({ ...validEntry, ids: Array.from({ length: 1001 }, (_, i) => `e${i}`) })],
  ])('treats %s as no entry', (_name, raw) => {
    expect(parseScoutListEntry(raw)).toBeNull()
  })

  it('accepts exactly 1,000 ids', () => {
    const ids = Array.from({ length: 1000 }, (_, i) => `e${i}`)
    expect(parseScoutListEntry(JSON.stringify({ ...validEntry, ids }))?.ids).toHaveLength(1000)
  })

  it('removes a repeated id, keeping the first place', () => {
    expect(parseScoutListEntry(JSON.stringify({ ...validEntry, ids: ['e1', 'e2', 'e1'] }))?.ids).toEqual(['e1', 'e2'])
  })

  it('the entry cap is the domain block size (one definition, so a raised block size cannot reject every stored entry)', () => {
    expect(MAX_ENTRY_IDS).toBe(SCOUT_ID_BLOCK_SIZE)
  })

  it('drops unknown fields', () => {
    expect(parseScoutListEntry(JSON.stringify({ ...validEntry, extra: 'x' }))).toEqual(validEntry)
  })
})

describe('the entry on the device (AC 6, 7)', () => {
  it('writes exactly the section 8.2 fields', () => {
    useScoutListStore.getState().replace(next())
    expect(JSON.parse(stored()!)).toEqual({ v: 1, userId: 'user-a', filtersHash: HASH, day: '2026-12-25', catalogueVersion: 'v1', ids: ['e1', 'e2'], hasMore: false })
    expect(readScoutListEntry()?.ids).toEqual(['e1', 'e2'])
  })

  it('writes only the first block and never the request, the key text or the device position', () => {
    const ids = Array.from({ length: 1000 }, (_, i) => `e${i}`)
    useScoutListStore.getState().replace(
      next({ ids, hasMore: true }),
    )
    useScoutListStore.getState().appendIds(['later-block-id'], false)
    const text = stored()!
    expect(text).not.toContain('later-block-id')
    expect(text).not.toContain('Asia/Jakarta')
    expect(JSON.parse(text).ids).toHaveLength(1000)
    expect(JSON.parse(text).hasMore).toBe(true)
  })

  it.each([
    ['an empty list', { ids: [] }],
    ['a null catalogue version', { catalogueVersion: null as unknown as string }],
    ['a device position taking part', { devicePosition: { latitude: -6.2, longitude: 106.8 } }],
    ['a hash that is not a SHA-256 (no crypto.subtle: the key text stands in)', { filtersHash: '["fictional keyword","Asia/Jakarta"]' }],
  ])('writes nothing for %s, and removes an older entry', (_name, over) => {
    window.localStorage.setItem(SCOUT_LIST_STORAGE_KEY, JSON.stringify(validEntry))
    useScoutListStore.getState().replace(next(over))
    expect(stored()).toBeNull()
    expect(useScoutListStore.getState().request).toBe(request) // the list still lives in memory
  })

  it('falls back to memory with a throwing Storage and never throws, logs or reports', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota') })
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked') })
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => { throw new Error('blocked') })
    expect(() => useScoutListStore.getState().replace(next())).not.toThrow()
    expect(useScoutListStore.getState().ids).toEqual(['e1', 'e2'])
    expect(readScoutListEntry()).toBeNull()
    expect(() => useScoutListStore.getState().clear()).not.toThrow()
    expect(log).not.toHaveBeenCalled()
    expect(warn).not.toHaveBeenCalled()
  })

  it('removes the older entry when setItem throws (an old list never comes back)', () => {
    window.localStorage.setItem(SCOUT_LIST_STORAGE_KEY, JSON.stringify(validEntry))
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota') })
    useScoutListStore.getState().replace(next())
    expect(stored()).toBeNull()
  })

  it('reads nothing when the value is corrupt', () => {
    window.localStorage.setItem(SCOUT_LIST_STORAGE_KEY, '{nope')
    expect(readScoutListEntry()).toBeNull()
    expect(stored()).toBeNull() // a value that does not parse is removed, not left to linger (AC 8)
  })

  it('removes a value that parses as JSON but is no entry, and keeps a valid one', () => {
    window.localStorage.setItem(SCOUT_LIST_STORAGE_KEY, JSON.stringify({ ...validEntry, v: 2 }))
    expect(readScoutListEntry()).toBeNull()
    expect(stored()).toBeNull()
    window.localStorage.setItem(SCOUT_LIST_STORAGE_KEY, JSON.stringify(validEntry))
    expect(readScoutListEntry()?.userId).toBe(validEntry.userId)
    expect(stored()).not.toBeNull()
  })
})

describe('hashScoutListKey (AC 6, 7)', () => {
  beforeEach(() => useScoutListStore.getState().clear()) // the hash memo is part of what clear() empties

  it('is the SHA-256 hex of the text', async () => {
    expect(await hashScoutListKey('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  })

  it('falls back to the key text itself without crypto.subtle', async () => {
    vi.stubGlobal('crypto', {})
    expect(await hashScoutListKey('abc')).toBe('abc')
    vi.unstubAllGlobals()
  })

  it('falls back to the key text when digest rejects', async () => {
    vi.stubGlobal('crypto', { subtle: { digest: () => Promise.reject(new Error('no')) } })
    expect(await hashScoutListKey('abc')).toBe('abc')
    vi.unstubAllGlobals()
  })
})

describe('the hash memo (first render of a returning page)', () => {
  beforeEach(() => useScoutListStore.getState().clear())

  it('knows a key text only after it was hashed, and forgets it on clear()', async () => {
    expect(peekScoutListHash('abc')).toBeNull()
    const hash = await hashScoutListKey('abc')
    expect(peekScoutListHash('abc')).toBe(hash)
    expect(await hashScoutListKey('abc')).toBe(hash)
    useScoutListStore.getState().clear()
    expect(peekScoutListHash('abc')).toBeNull()
  })

  it('does not keep the key text standing in for a hash, and keeps only the last few', async () => {
    vi.stubGlobal('crypto', {})
    await hashScoutListKey('plain')
    vi.unstubAllGlobals()
    expect(peekScoutListHash('plain')).toBeNull()
    for (let n = 0; n < 12; n += 1) await hashScoutListKey(`key-${n}`)
    expect(peekScoutListHash('key-0')).toBeNull()
    expect(peekScoutListHash('key-11')).not.toBeNull()
  })
})

describe('the store actions', () => {
  it('replace bumps listVersion, resets the check and the replace flag', () => {
    const s = useScoutListStore.getState()
    s.replace(next())
    s.markChecked(5)
    s.markReplaceOnReturn()
    const before = useScoutListStore.getState().listVersion
    useScoutListStore.getState().replace(next({ ids: ['e9'] }))
    const after = useScoutListStore.getState()
    expect(after.listVersion).toBe(before + 1)
    expect(after.lastCheckedAt).toBeNull()
    expect(after.replaceOnReturn).toBe(false)
    expect(after.ids).toEqual(['e9'])
  })

  it('appendIds joins later blocks, skips ids already held, and leaves the entry alone', () => {
    useScoutListStore.getState().replace(next({ hasMore: true }))
    const before = stored()
    useScoutListStore.getState().appendIds(['e2', 'e3'], false)
    expect(useScoutListStore.getState().ids).toEqual(['e1', 'e2', 'e3'])
    expect(useScoutListStore.getState().hasMore).toBe(false)
    expect(stored()).toBe(before)
  })

  it('appendIds with a block that adds no id says there is no more, whatever the server said (the list cannot stall)', () => {
    useScoutListStore.getState().replace(next({ hasMore: true }))
    useScoutListStore.getState().appendIds(['e1'], true) // only an id already held
    expect(useScoutListStore.getState().ids).toEqual(['e1', 'e2'])
    expect(useScoutListStore.getState().hasMore).toBe(false)
    useScoutListStore.getState().replace(next({ hasMore: true }))
    useScoutListStore.getState().appendIds([], true)
    expect(useScoutListStore.getState().hasMore).toBe(false)
    useScoutListStore.getState().appendIds(['e3'], true) // an added id keeps the server's word
    expect(useScoutListStore.getState().hasMore).toBe(true)
  })

  it('markReplaceOnReturn sets the flag once; markChecked stamps the time', () => {
    useScoutListStore.getState().markReplaceOnReturn()
    const state = useScoutListStore.getState()
    useScoutListStore.getState().markReplaceOnReturn()
    expect(useScoutListStore.getState()).toBe(state)
    expect(state.replaceOnReturn).toBe(true)
    useScoutListStore.getState().markChecked(42)
    expect(useScoutListStore.getState().lastCheckedAt).toBe(42)
  })

  it('clear empties memory and localStorage, bumps the generation and never reuses a list version', () => {
    useScoutListStore.getState().replace(next())
    const generation = scoutListGeneration()
    const version = useScoutListStore.getState().listVersion
    useScoutListStore.getState().clear()
    const state = useScoutListStore.getState()
    expect(stored()).toBeNull()
    expect(state.ids).toEqual([])
    expect(state.userId).toBeNull()
    expect(state.request).toBeNull()
    expect(scoutListGeneration()).toBe(generation + 1)
    expect(state.listVersion).toBeGreaterThan(version)
  })

  it('works with no window (a server render): no entry, no throw', () => {
    vi.stubGlobal('window', undefined)
    expect(readScoutListEntry()).toBeNull()
    expect(() => useScoutListStore.getState().clear()).not.toThrow()
    vi.unstubAllGlobals()
  })

  it('works when reading window.localStorage throws', () => {
    const spy = vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => { throw new Error('denied') })
    expect(readScoutListEntry()).toBeNull()
    expect(() => useScoutListStore.getState().replace(next())).not.toThrow()
    spy.mockRestore()
  })
})
