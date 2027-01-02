import { create } from 'zustand'
import type { GetViewHistoryQuery } from '@/generated/graphql'

export type HistoryOrderEntry = GetViewHistoryQuery['events']['items'][number]

export interface HistoryOrderState {
  /** The signed-in user the order belongs to; an order never serves another user. */
  userId: string | null
  /** The History list as it was shown (latest view first), used by Next and Previous on the detail page. */
  entries: HistoryOrderEntry[]
}

export interface HistoryOrderActions {
  setOrder: (userId: string, entries: HistoryOrderEntry[]) => void
  clear: () => void
}

/**
 * Story 15.3: the order of the History list, frozen for the visit (AD-68 rule 4, contracts section 4.2). The detail page's Next and
 * Previous walk this list when the link carried `fromList=history`, so no event id ever appears in a URL.
 *
 * In memory only, keyed by user id, emptied on sign-out (`discardCache` in the auth provider) and when another user reads it.
 * It is not the Discovery pin store of Story 15.7.
 */
export const useHistoryOrderStore = create<HistoryOrderState & HistoryOrderActions>()((set) => ({
  userId: null,
  entries: [],
  setOrder: (userId, entries) => set({ userId, entries }),
  clear: () => set({ userId: null, entries: [] }),
}))

/** One shared empty list: a selector must return a stable value, or the store subscription re-renders forever. */
const NO_ENTRIES: HistoryOrderEntry[] = []

/** The entries of `userId`, or none when the store holds another user's (or nobody's) list. */
export function selectHistoryEntriesFor(state: HistoryOrderState, userId: string | null | undefined): HistoryOrderEntry[] {
  return userId && state.userId === userId ? state.entries : NO_ENTRIES
}
