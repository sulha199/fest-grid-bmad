"use client"

import { useCallback, useRef } from "react"
import { useTranslations } from "next-intl"
import { toast } from "sonner"
import { useSetNotInterestedMutation } from "@/generated/graphql"
import { graphqlClient } from "@/lib/graphql-client"
import { useDiscoveryListStore } from "@/lib/state/discovery-list-store"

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
 *
 * No analytics event, no id in any log or toast text (AD-69 rule 3).
 */
export function useNotInterested() {
  const t = useTranslations("NotInterested")
  const { mutateAsync } = useSetNotInterestedMutation(graphqlClient)
  const tail = useRef(new Map<string, Promise<unknown>>())

  const send = useCallback(
    (eventId: string, value: boolean): Promise<boolean> => {
      const previous = tail.current.get(eventId) ?? Promise.resolve()
      const run = previous
        .catch(() => undefined)
        .then(async () => {
          try {
            const answer = await mutateAsync({ eventId, value })
            return answer.setNotInterested === true
          } catch {
            return false
          }
        })
      tail.current.set(eventId, run)
      void run.then(() => {
        if (tail.current.get(eventId) === run) tail.current.delete(eventId)
      })
      return run
    },
    [mutateAsync],
  )

  const undo = useCallback(
    async (eventId: string) => {
      const stored = await send(eventId, false)
      if (stored) useDiscoveryListStore.getState().restore(eventId)
      else toast.error(t("undoFailed"))
    },
    [send, t],
  )

  const markNotInterested = useCallback(
    async (eventId: string): Promise<boolean> => {
      const store = useDiscoveryListStore.getState()
      const generation = store.viewer
      store.dismiss(eventId)
      const toastId = toast(t("hiddenToast"), {
        duration: NOT_INTERESTED_TOAST_MS,
        action: { label: t("undo"), onClick: () => void undo(eventId) },
      })
      const stored = await send(eventId, true)
      if (!stored) {
        // Only while the same visit is on (a sign-out meanwhile emptied the store): the card comes back and the error is told.
        if (useDiscoveryListStore.getState().viewer === generation) useDiscoveryListStore.getState().restore(eventId)
        toast.dismiss(toastId)
        toast.error(t("saveFailed"))
      }
      return stored
    },
    [send, t, undo],
  )

  return { markNotInterested }
}
