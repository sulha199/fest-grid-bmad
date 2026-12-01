"use client"

import { useMemo } from "react"
import { resolveViewerTimezone } from "@festgrid/domain/users"
import { useMeQuery } from "@/generated/graphql"
import { graphqlClient } from "@/lib/graphql-client"
import { useAuthSession } from "@/components/providers/auth-session-provider"

/**
 * The IANA zone the viewer's "today" is counted in (Story 11.22, BUG-097, G1-2): the stored
 * `users.timezone` (through the `me` query cache, no new request on a page that already has it),
 * else the browser zone, else Asia/Jakarta. It goes through the same `resolveViewerTimezone` the
 * backend resolver calls, so the order cannot drift. A page passes it to its query condition,
 * sends it as the `timezone` variable and puts it in its query key and pagination `filterKey`.
 * Never render it: the browser zone differs between server and client render.
 */
export function useViewerTimezone(): string {
  const { session } = useAuthSession()
  const { data } = useMeQuery(graphqlClient, undefined, { enabled: !!session })
  const stored = data?.me?.timezone ?? null
  return useMemo(
    () => resolveViewerTimezone({ stored, browser: Intl.DateTimeFormat().resolvedOptions().timeZone }),
    [stored]
  )
}
