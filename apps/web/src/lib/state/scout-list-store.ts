import { create } from 'zustand'
import type { Coordinates, ScoutFilter } from '@festgrid/shared-types'
import { SCOUT_ID_BLOCK_SIZE, type ScoutPlaces } from '@festgrid/domain/scout'

/** The one `localStorage` key of the Scout list (Story 16.9, contracts 8.2). Registered in the privacy policy (section 6). */
export const SCOUT_LIST_STORAGE_KEY = 'festdaily_scout_list'

/** The most ids one entry holds: the first ID-search block. The one definition is the domain's (a second copy would drift). */
export const MAX_ENTRY_IDS = SCOUT_ID_BLOCK_SIZE

/**
 * What stays on the device, exactly these fields (contracts 8.2). It holds no filter, place, coordinate, radius, keyword or card: the filters
 * are a SHA-256 of their canonical text only.
 */
export interface ScoutListEntry {
  v: 1
  userId: string
  /** SHA-256 hex of `buildScoutListKey(...)` (`crypto.subtle`). */
  filtersHash: string
  /** The viewer's day of the ID search. */
  day: string
  catalogueVersion: string
  /** The first block only, at most 1,000. */
  ids: string[]
  hasMore: boolean
}

export interface ScoutListRequest {
  filters: ScoutFilter[]
  places: ScoutPlaces
  timezone: string
}

export interface ScoutListState {
  userId: string | null
  filtersHash: string | null
  day: string | null
  catalogueVersion: string | null
  /** Every id held, later blocks included. */
  ids: string[]
  /** The server has ids after these. */
  hasMore: boolean
  /** Rises on every replacement; part of the query key. */
  listVersion: number
  /** The position the list was built with, only when a taking-part filter uses it. Memory only, never written. */
  devicePosition: Coordinates | null
  /** The inputs of the next card read. Memory only (it holds filters and places). */
  request: ScoutListRequest | null
  lastCheckedAt: number | null
  /** A card read reported another version while the user was scrolling. */
  replaceOnReturn: boolean
}

export interface ScoutListActions {
  replace(next: Pick<ScoutListState, 'userId' | 'filtersHash' | 'day' | 'catalogueVersion' | 'ids' | 'hasMore' | 'devicePosition' | 'request'>): void
  appendIds(ids: string[], hasMore: boolean): void
  markChecked(at: number): void
  markReplaceOnReturn(): void
  /** Memory (the hash memo too) and `localStorage`. */
  clear(): void
}

const EMPTY_STATE: ScoutListState = {
  userId: null,
  filtersHash: null,
  day: null,
  catalogueVersion: null,
  ids: [],
  hasMore: false,
  listVersion: 0,
  devicePosition: null,
  request: null,
  lastCheckedAt: null,
  replaceOnReturn: false,
}

/** Bumped by every `clear()`: a read that began before a sign-out never writes into the next account's list (as `visitGeneration`). */
let generation = 0
export function scoutListGeneration(): number {
  return generation
}

// --- the entry on the device: every access is guarded; nothing here throws, logs or reports -------------------------------------------------

function storage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}

const SHA256_HEX = /^[0-9a-f]{64}$/
/** An event id as the server writes it (a UUID, or a plain token of at most 64 characters): nothing with spaces, quotes or other text. */
const ENTRY_ID = /^[A-Za-z0-9_-]{1,64}$/

/** Untrusted JSON in, a valid entry or `null` out. A value that does not parse, has another `v` or a wrong type is "no entry". */
export function parseScoutListEntry(raw: unknown): ScoutListEntry | null {
  if (typeof raw !== 'string') return null
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    return null
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null
  const candidate = value as Record<string, unknown>
  const { userId, filtersHash, day, catalogueVersion, ids, hasMore } = candidate
  if (candidate.v !== 1) return null
  if (typeof userId !== 'string' || typeof filtersHash !== 'string' || typeof day !== 'string' || typeof catalogueVersion !== 'string') return null
  if (typeof hasMore !== 'boolean') return null
  if (!SHA256_HEX.test(filtersHash)) return null
  if (!Array.isArray(ids) || ids.length > MAX_ENTRY_IDS || !ids.every((id) => typeof id === 'string' && ENTRY_ID.test(id))) return null
  // A hand-edited or foreign entry may repeat an id: one card per id, in the order held.
  return { v: 1, userId, filtersHash, day, catalogueVersion, ids: [...new Set(ids as string[])], hasMore }
}

/**
 * The stored entry, or `null` (nothing stored, blocked storage, a value that does not parse). A value that is there but does not parse is
 * removed at once (AC 8), so it cannot linger until a later write. Never at module load: the caller asks on open.
 */
export function readScoutListEntry(): ScoutListEntry | null {
  try {
    const raw = storage()?.getItem(SCOUT_LIST_STORAGE_KEY)
    if (raw === null || raw === undefined) return null
    const entry = parseScoutListEntry(raw)
    if (entry === null) removeScoutListEntry()
    return entry
  } catch {
    return null
  }
}

export function removeScoutListEntry(): void {
  try {
    storage()?.removeItem(SCOUT_LIST_STORAGE_KEY)
  } catch {
    // blocked storage: the list lives in memory only
  }
}

/**
 * SHA-256 hex of the key text (`crypto.subtle`). Without `crypto.subtle` (plain HTTP, an old browser) the key text itself stands in for it, in
 * MEMORY: it is never written (`isPersistableHash` says no), logged or sent.
 */
export async function hashScoutListKey(keyText: string): Promise<string> {
  const known = hashMemo.get(keyText)
  if (known !== undefined) return known
  const hash = await computeHash(keyText)
  if (hash !== keyText) rememberHash(keyText, hash) // the key text standing in for a hash is not worth keeping twice
  return hash
}

async function computeHash(keyText: string): Promise<string> {
  try {
    const subtle = globalThis.crypto?.subtle
    if (!subtle) return keyText
    const digest = await subtle.digest('SHA-256', new TextEncoder().encode(keyText))
    return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
  } catch {
    return keyText
  }
}

/**
 * The hashes worked out in this tab, by key text (MEMORY only, a few entries; emptied by `clear()` because a key text holds places). Lets the first
 * render of a returning page know its list's hash at once: a key text never hashed here is unknown, so a changed filter set never matches a held list.
 */
const hashMemo = new Map<string, string>()
const HASH_MEMO_LIMIT = 8
function rememberHash(keyText: string, hash: string): void {
  hashMemo.delete(keyText)
  hashMemo.set(keyText, hash)
  while (hashMemo.size > HASH_MEMO_LIMIT) hashMemo.delete(hashMemo.keys().next().value as string)
}

/** The hash of a key text already worked out in this tab, or `null`. Synchronous, for the first render. */
export function peekScoutListHash(keyText: string): string | null {
  return hashMemo.get(keyText) ?? null
}

function isPersistableHash(hash: string | null): hash is string {
  return hash !== null && SHA256_HEX.test(hash)
}

/** AC 7: the only conditions under which the list goes to the device. Anything else removes an older entry. */
function persist(state: ScoutListState): void {
  const { userId, filtersHash, day, catalogueVersion, ids, hasMore, devicePosition } = state
  if (userId === null || day === null || catalogueVersion === null || ids.length === 0 || devicePosition !== null || !isPersistableHash(filtersHash)) {
    removeScoutListEntry()
    return
  }
  const entry: ScoutListEntry = { v: 1, userId, filtersHash, day, catalogueVersion, ids: ids.slice(0, MAX_ENTRY_IDS), hasMore }
  try {
    const target = storage()
    if (!target) return
    target.setItem(SCOUT_LIST_STORAGE_KEY, JSON.stringify(entry))
  } catch {
    // quota, private mode: memory only; an older entry must not come back
    removeScoutListEntry()
  }
}

/**
 * Story 16.9 (AD-72, contracts 8.2): the Scout list's ids and the entry kept on the device. The ONE reader and writer of `localStorage`
 * key `festdaily_scout_list`. The cards live in React Query under `['scout', { userId, listVersion }]`. Emptied by `clear()` on sign-out
 * and on an account switch (`discardCache` in the auth provider). A second store beside the Discovery one on purpose: that one pins a
 * personal order in memory, this one keeps a catalogue list on the device.
 */
export const useScoutListStore = create<ScoutListState & ScoutListActions>()((set, get) => ({
  ...EMPTY_STATE,
  replace: (next) => {
    set((state) => ({
      ...next,
      ids: [...next.ids],
      listVersion: state.listVersion + 1,
      lastCheckedAt: null,
      replaceOnReturn: false,
    }))
    persist(get())
  },
  appendIds: (ids, hasMore) =>
    set((state) => {
      const held = new Set(state.ids)
      const added = ids.filter((id) => !held.has(id))
      // A block that adds no id can never advance the list: `hasMore` is then false, or a scroll sentinel already in view would wait for a card forever.
      return { ids: [...state.ids, ...added], hasMore: hasMore && added.length > 0 }
    }),
  markChecked: (at) => set({ lastCheckedAt: at }),
  markReplaceOnReturn: () => set((state) => (state.replaceOnReturn ? state : { replaceOnReturn: true })),
  clear: () => {
    generation += 1
    hashMemo.clear()
    // `listVersion` keeps rising: a query key of the old account is never reused by the next one.
    set((state) => ({ ...EMPTY_STATE, listVersion: state.listVersion + 1 }))
    removeScoutListEntry()
  },
}))
