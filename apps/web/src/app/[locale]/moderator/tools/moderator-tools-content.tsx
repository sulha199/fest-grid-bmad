"use client"

import { useQueryStates, parseAsString, parseAsStringEnum } from "nuqs"
import { useTranslations } from "next-intl"
import { useAuthSession } from "@/components/providers/auth-session-provider"
import { useRequireSession } from "@/features/auth/use-require-session"
import { AppHeader, TabbedShell } from "@festgrid/ui"
import { ActorRunsContent } from "./actor-runs-content"
import { UnprocessedPayloadsContent } from "./unprocessed-payloads-content"
import { ModeratorAccountsContent } from "./moderator-accounts-content"
import { DuplicateEventsContent } from "./duplicate-events-content"
import { ReextractContent } from "./reextract-content"
import { LinkBlocksContent } from "./link-blocks-content"
import { EventGroupsContent } from "./event-groups-content"

const tabEnum = parseAsStringEnum(['actor-runs', 'unprocessed-payloads', 'accounts', 'duplicate-events', 'reextract', 'link-blocks', 'event-groups']).withDefault('actor-runs')

export function ModeratorToolsContent() {
  const t = useTranslations("ModeratorToolsPage")
  // The open group of the "Event groups" tab lives in `?group=`; it must not outlive the tab, so both change in ONE update (one history entry).
  const [{ tab }, setParams] = useQueryStates({ tab: tabEnum, group: parseAsString })
  const { session, isLoading: authLoading } = useAuthSession()
  useRequireSession()

  const tabs = [
    {
      key: "actor-runs",
      label: t("actorRunsTabLabel"),
      Component: ActorRunsContent,
    },
    {
      key: "unprocessed-payloads",
      label: t("unprocessedPayloadsTabLabel"),
      Component: UnprocessedPayloadsContent,
    },
    {
      key: "accounts",
      label: t("accountsTabLabel"),
      Component: ModeratorAccountsContent,
    },
    {
      key: "duplicate-events",
      label: t("duplicateEventsTabLabel"),
      Component: DuplicateEventsContent,
    },
    {
      key: "reextract",
      label: t("reextractTabLabel"),
      Component: ReextractContent,
    },
    {
      key: "link-blocks",
      label: t("linkBlocksTabLabel"),
      Component: LinkBlocksContent,
    },
    {
      key: "event-groups",
      label: t("eventGroupsTabLabel"),
      Component: EventGroupsContent,
    },
  ]

  // Signed out: the sign-in popup sits over an empty page.
  if (!authLoading && !session) return null

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pt-4 pb-8 sm:px-8 sm:pt-8 lg:px-4">
      <AppHeader />
      <div className="mb-8">
        <h1 className="text-3xl font-bold">{t("pageHeading")}</h1>
        <p className="mt-2 text-muted-foreground">{t("pageDescription")}</p>
      </div>
      <TabbedShell
        tabs={tabs}
        activeKey={tab}
        onTabChange={(key) => {
          // `TabbedShell` calls this only for a tab that differs from the last one, so an open group stays open on a click on the active tab.
          void setParams({ tab: key as typeof tab, group: null })
        }}
      />
    </div>
  )
}
