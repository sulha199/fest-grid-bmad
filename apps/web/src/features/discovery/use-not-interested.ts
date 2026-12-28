"use client"

import { useCallback } from "react"
import { useTranslations } from "next-intl"
import { toast } from "sonner"
import { useSetNotInterestedMutation } from "@/generated/graphql"
import { graphqlClient } from "@/lib/graphql-client"
import { selectShownIds, useDiscoveryListStore, visitGeneration } from "@/lib/state/discovery-list-store"
import { findRestoredCardSlot, focusRestoredCard, isFocusInToast } from "./focus-after-dismiss"

/** The Undo toast stays at least this long (AC 14: at least 5 s); sonner also holds it while it has focus or the pointer is over it. */
export const NOT_INTERESTED_TOAST_MS = 6000

/**
 * Story 15.8 AC 14, AC 15, AC 20 (AD-65 rule 8, contracts 4.2): the one flow of "Not interested", used by the card menu and the detail menu.
 *
 * - `markNotInterested(eventId)`: the card leaves at once (`dismiss`, the id stays pinned), the Undo toast shows, then `setNotInterested(id, true)`
 *   is sent. A refused or failed save (an error, `FORBIDDEN` after the switch went off, or the answer `false` = nothing stored) returns the card
 *   and shows the error toast instead; the Undo toast is taken down. An `UNAUTHENTICATED` answer also ends in the forced sign-out of `graphql-client`.
 * - "Urungkan": `setNotInterested(id, false)`, and only when it is stored does the card come back in place (`restore`). A failed Undo keeps the
 *   card hidden and shows the error toast.
 * - The two calls of one event run in order, so an Undo pressed while the save is still in flight cannot overtake it.
 * - A second `markNotInterested` of an event whose save is still in flight (a double activation) returns the first call's promise: one toast, one
 *   save (review 2026-12-27).
 * - The toasts belong to the visit they were made in (`visitGeneration()`): after a sign-out, an account switch or a reset they are taken down, and
 *   "Urungkan" or a late save answer of an older visit sends nothing, restores nothing and shows no error (review 2026-12-27).
 *
 * No analytics event, no id in any log or toast text (AD-69 rule 3).
 */
/** The toasts of this flow that are up, with the visit each belongs to (module state, so a hook instance that unmounted still has them taken down). */
const liveToasts = new Map<string | number, number>()
let toastCounter = 0
let seenGeneration = visitGeneration()
// A `clear()` of the pinned store (sign-out, account switch, reset) ends the visit: its toasts go with it.
useDiscoveryListStore.subscribe(() => {
  const now = visitGeneration()
  if (now === seenGeneration) return
  seenGeneration = now
  for (const [id, generation] of liveToasts) {
    if (generation !== now) {
      toast.dismiss(id)
      liveToasts.delete(id)
    }
  }
})

/**
 * "One save per event" and "the calls of one event run in order" hold across every hook instance (the list page and the event modal over it
 * each mount one), so the maps are module state, keyed by the visit: after a `clear()` an old promise of the same event is never reused.
 */
const tail = new Map<string, Promise<unknown>>()
const inFlight = new Map<string, Promise<boolean>>()
const callKey = (generation: number, eventId: string) => `${generation}:${eventId}`

/** The `data-testid` of the toast made for one dismissal (a counter, never an event id): `focusAfterDismiss` finds this toast's action by it. */
export const notInterestedToastTestId = (n: number) => `not-interested-toast-${n}`

export function useNotInterested() {
  const t = useTranslations("NotInterested")
  const { mutateAsync } = useSetNotInterestedMutation(graphqlClient)

  const send = useCallback(
    (eventId: string, value: boolean, generation: number): Promise<boolean> => {
      const key = callKey(generation, eventId)
      const previous = tail.get(key) ?? Promise.resolve()
      const run = previous
        .catch(() => undefined)
        .then(async () => {
          // The call waited behind a slower one: if the visit ended meanwhile (sign-out, account switch), nothing goes out under the new session.
          if (generation !== visitGeneration()) return false
          try {
            const answer = await mutateAsync({ eventId, value })
            return answer.setNotInterested === true
          } catch {
            return false
          }
        })
      tail.set(key, run)
      void run.then(() => {
        if (tail.get(key) === run) tail.delete(key)
      })
      return run
    },
    [mutateAsync],
  )

  const undo = useCallback(
    async (eventId: string, generation: number) => {
      // The toast outlived its visit (it is taken down on `clear()`, this is the guard for a click already on its way): another user's session.
      if (generation !== visitGeneration()) return
      const stored = await send(eventId, false, generation)
      if (generation !== visitGeneration()) return
      if (stored) {
        // A keyboard user activated "Urungkan": that button unmounts with the toast, so focus is handed to the restored card (never `body`).
        const focusWasInToast = isFocusInToast()
        const state = useDiscoveryListStore.getState()
        state.restore(eventId)
        if (focusWasInToast) {
          const after = useDiscoveryListStore.getState()
          focusRestoredCard(findRestoredCardSlot(after.currentList ? selectShownIds(after, after.currentList, after.viewer) : [], eventId))
        }
      } else toast.error(t("undoFailed"))
    },
    [send, t],
  )

  /**
   * `onToast` is called synchronously with the `data-testid` of the Undo toast made for this call (not called for a repeated call).
   */
  const markNotInterested = useCallback(
    (eventId: string, onToast?: (toastTestId: string) => void): Promise<boolean> => {
      const generation = visitGeneration()
      const key = callKey(generation, eventId)
      const running = inFlight.get(key)
      if (running) return running
      useDiscoveryListStore.getState().dismiss(eventId)
      const testId = notInterestedToastTestId((toastCounter += 1))
      const toastId = toast(t("hiddenToast"), {
        duration: NOT_INTERESTED_TOAST_MS,
        testId,
        action: { label: t("undo"), onClick: () => void undo(eventId, generation) },
        onDismiss: () => liveToasts.delete(toastId),
        onAutoClose: () => liveToasts.delete(toastId),
      })
      liveToasts.set(toastId, generation)
      onToast?.(testId)
      const run = (async () => {
        const stored = await send(eventId, true, generation)
        if (generation !== visitGeneration()) return stored // a later visit: its store was emptied, and its toasts are down
        if (!stored) {
          useDiscoveryListStore.getState().restore(eventId)
          toast.dismiss(toastId)
          toast.error(t("saveFailed"))
        }
        return stored
      })()
      inFlight.set(key, run)
      void run.finally(() => {
        if (inFlight.get(key) === run) inFlight.delete(key)
      })
      return run
    },
    [send, t, undo],
  )

  return { markNotInterested }
}
