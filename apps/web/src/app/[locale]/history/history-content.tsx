"use client"

import { useEffect, useMemo, useState } from "react"
import { useLocale, useTranslations } from "next-intl"
import { useInfiniteQuery, type InfiniteData } from "@tanstack/react-query"
import { ArrowLeft } from "lucide-react"
import { toast } from "sonner"
import {
  BlockingLoader,
  ConfirmActionDialog,
  EventListView,
  PageContainer,
  formatLocalizedNearbyBadgeDistance,
  useInfiniteScroll,
} from "@festgrid/ui"
import { EventCategory, EventType } from "@festgrid/shared-types"
import { groupHistoryByDay, type HistoryDayGroup } from "@festgrid/domain/events"
import { DayOfWeek as DomainDayOfWeek } from "@festgrid/domain/events"
import { GetViewHistoryDocument, useGetMySettingsQuery, type GetViewHistoryQuery } from "@/generated/graphql"
import { graphqlClient } from "@/lib/graphql-client"
import { Link, useRouter } from "@/i18n/navigation"
import { useAuthSession } from "@/components/providers/auth-session-provider"
import { useRequireSession } from "@/features/auth/use-require-session"
import { useViewerTimezoneState } from "@/features/events/use-viewer-timezone"
import { mapDaysOfWeekToDomain } from "@/lib/day-of-week-mapping"
import { buildDummyDateCardLabel } from "@/features/events/dummy-date-card-label"
import { buildMonthDateCardLabels } from "@/features/events/month-date-card-label"
import { buildHistoryCursor } from "@/features/history/history-cursor"
import { useHistoryOrderStore } from "@/features/history/history-order-store"
import {
  VIEW_HISTORY_QUERY_KEY,
  useClearViewHistory,
  useSetKeepViewHistory,
} from "@/features/history/use-keep-view-history"

const PAGE_SIZE = 20

type HistoryItem = GetViewHistoryQuery["events"]["items"][number]

function buildEnumLabels(values: string[], translate: (key: string) => string) {
  return Object.fromEntries(
    values.map((value) => {
      try {
        return [value, translate(value)]
      } catch {
        return [value, value]
      }
    })
  )
}

/**
 * Story 15.3 (AC 9, 10, 13, 14): the viewed-history page. Signed in only; the last 90 days latest first through
 * `Query.events(history: true)` with the string cursor, grouped by the viewer's local day, infinite scroll, ended events marked, an
 * off notice when the keep switch is off, "Hapus semua" with a confirmation. `ph-no-capture` (AD-68 rule 8): no id, list or interest of
 * this page reaches PostHog's session replay. No event id is ever put in a URL: the cards link with `fromList=history` only, and the
 * order Next and Previous walk is the in-memory store.
 */
export function HistoryContent() {
  const t = useTranslations("HistoryPage")
  const tCategory = useTranslations("EventCategory")
  const tType = useTranslations("EventType")
  const tDayOfWeek = useTranslations("DayOfWeek")
  const tEventCard = useTranslations("EventCard")
  const locale = useLocale()
  const router = useRouter()
  const { session, isLoading: authLoading } = useAuthSession()
  const { timezone, settled: timezoneSettled } = useViewerTimezoneState()
  const [isClearOpen, setIsClearOpen] = useState(false)
  const [isBlocking, setIsBlocking] = useState(false)
  const userId = session?.user?.id ?? null

  // A signed-out visitor gets the sign-in popup over the empty page; nothing is fetched until there is a session.
  useRequireSession()

  const clearViewHistory = useClearViewHistory()
  const setKeepViewHistory = useSetKeepViewHistory()

  const settings = useGetMySettingsQuery(graphqlClient, {}, { enabled: !!session, staleTime: 60_000 })
  const keepViewHistory = settings.data?.mySettings?.keepViewHistory

  const { data, fetchNextPage, hasNextPage, isFetchingNextPage, status, error, refetch } = useInfiniteQuery<
    GetViewHistoryQuery,
    Error,
    InfiniteData<GetViewHistoryQuery, string | null>,
    unknown[],
    string | null
  >({
    queryKey: [VIEW_HISTORY_QUERY_KEY, { viewer: userId, timezone }],
    queryFn: async ({ pageParam }) =>
      graphqlClient.request<GetViewHistoryQuery>(GetViewHistoryDocument, {
        historyCursor: pageParam,
        limit: PAGE_SIZE,
        timezone,
      }),
    initialPageParam: null,
    // The cursor is built from the last item the client holds (AD-68 rule 4); it goes in the variables, never in a URL.
    getNextPageParam: (lastPage) =>
      lastPage.events.hasMore ? (buildHistoryCursor(lastPage.events.items.at(-1)) ?? undefined) : undefined,
    // A visit always reads the list again: the order of the previous visit is not kept.
    gcTime: 0,
    enabled: !!session && !authLoading && timezoneSettled,
  })

  const { sentinelRef } = useInfiniteScroll({
    hasNextPage: !!hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
  })

  const items: HistoryItem[] = useMemo(() => {
    const seen = new Set<string>()
    const all: HistoryItem[] = []
    for (const page of data?.pages ?? []) {
      for (const item of page.events.items) {
        if (seen.has(item.id)) continue
        seen.add(item.id)
        all.push(item)
      }
    }
    return all
  }, [data])

  // The order as shown, frozen in memory for Next and Previous on the detail page (contracts section 4.2).
  useEffect(() => {
    if (userId && items.length > 0) useHistoryOrderStore.getState().setOrder(userId, items)
  }, [userId, items])

  // `now` is the clock of the data it groups, so a page left open past midnight does not regroup under the user's eyes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const groups = useMemo(() => groupHistoryByDay(items, new Date(), timezone), [items, timezone])

  const categoryLabels = useMemo(() => buildEnumLabels(Object.values(EventCategory), tCategory), [tCategory])
  const typeLabels = useMemo(() => buildEnumLabels(Object.values(EventType), tType), [tType])
  const dayOfWeekLabels = useMemo(() => buildEnumLabels(Object.values(DomainDayOfWeek), tDayOfWeek), [tDayOfWeek])

  const dateFormatter = useMemo(
    () => new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }),
    [locale]
  )

  if (!session) return null

  const cardLabels = {
    favoriteToggle: tEventCard("favoriteToggle"),
    priceFrom: t("priceFrom"),
    categoryLabels,
    typeLabels,
    dayOfWeekLabels,
    tillLabel: tEventCard("tillLabel"),
    // AC 9: an ended event is marked "Sudah selesai" here (the card's own word elsewhere is "Berakhir").
    statusEnded: t("ended"),
    statusHappeningNow: tEventCard("statusHappeningNow"),
    statusEndsToday: tEventCard("statusEndsToday"),
    statusEndsAt: tEventCard.raw("statusEndsAt"),
    statusInHours: tEventCard.raw("statusInHours"),
    statusInDays: tEventCard.raw("statusInDays"),
    statusUpcoming: tEventCard("statusUpcoming"),
    dummyDateLabel: buildDummyDateCardLabel(tEventCard),
    ...buildMonthDateCardLabels(tEventCard),
    tomorrow: tEventCard("tomorrow"),
    nearbyBadge: (distanceKm: number) => formatLocalizedNearbyBadgeDistance(locale, distanceKm),
  }

  const isLoading = authLoading || !timezoneSettled || status === "pending" || settings.isPending
  const isError = status === "error"
  const isOff = keepViewHistory === false
  const hasEntries = items.length > 0

  const groupLabel = (group: HistoryDayGroup<HistoryItem>) => {
    if (group.kind === "today") return t("groupToday")
    if (group.kind === "thisWeek") return t("groupThisWeek")
    // A local calendar date: format it as a UTC date so the viewer's zone is not applied a second time.
    return dateFormatter.format(new Date(`${group.date}T00:00:00Z`))
  }

  const handleTurnOn = async () => {
    try {
      await setKeepViewHistory(true)
    } catch {
      toast.error(t("turnOnFailed"))
    }
  }

  const handleClearAll = async () => {
    setIsClearOpen(false)
    setIsBlocking(true)
    try {
      await clearViewHistory()
      toast(t("cleared"))
    } catch {
      toast.error(t("clearFailed"))
    } finally {
      setIsBlocking(false)
    }
  }

  const offNotice = isOff ? (
    <section
      aria-labelledby="history-off-title"
      className="mb-4 rounded-lg border-2 border-ink bg-card p-4 shadow-hard"
      data-testid="history-off-notice"
    >
      <h2 id="history-off-title" className="font-semibold">{t("offNoticeTitle")}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{hasEntries ? t("offNoticeBody") : t("offEmpty")}</p>
      <button
        type="button"
        onClick={handleTurnOn}
        className="mt-3 inline-flex min-h-11 items-center rounded-md border-2 border-ink bg-brand px-4 text-sm font-semibold hover:bg-highlight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
      >
        {t("turnOn")}
      </button>
    </section>
  ) : null

  let body: React.ReactNode
  if (isLoading) {
    body = (
      <div role="status" aria-busy="true" aria-label={t("itemLoadingLabel")}>
        <EventListView
          status="loading"
          events={[]}
          emptyState={null}
          getCardProps={() => ({})}
          sentinelRef={() => undefined}
          isFetchingNextPage={false}
          loadingMoreLabel={t("loadingMore")}
          viewerTimezone={timezone}
          showListFooter={false}
        />
      </div>
    )
  } else if (isError) {
    body = (
      <div role="alert" className="py-10 text-center">
        <p className="text-destructive dark:text-red-400">{t("loadError")}</p>
        <button
          type="button"
          onClick={() => void refetch()}
          className="mt-4 inline-flex min-h-11 items-center rounded-md border-2 border-ink bg-brand px-4 text-sm font-semibold hover:bg-highlight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          {t("retry")}
        </button>
      </div>
    )
  } else if (!hasEntries) {
    // Off with nothing kept: the notice above is the explanation and "Nyalakan riwayat". Otherwise the plain empty state.
    body = isOff ? null : <p className="py-10 text-center text-muted-foreground">{t("empty")}</p>
  } else {
    body = (
      <div className="space-y-6">
        {groups.map((group, index) => {
          const isLast = index === groups.length - 1
          const headingId = `history-group-${group.key}`
          return (
            <section key={`${group.key}-${index}`} aria-labelledby={headingId}>
              <h2 id={headingId} className="mb-2 font-mono text-sm font-bold uppercase tracking-wide">
                {groupLabel(group)}
              </h2>
              <EventListView
                status="success"
                viewerTimezone={timezone}
                events={group.items.map((event) => ({
                  ...event,
                  schedules: (event.schedules ?? []).map((schedule) => ({
                    ...schedule,
                    applicableDaysOfWeek: mapDaysOfWeekToDomain(schedule.applicableDaysOfWeek),
                  })),
                }))}
                emptyState={null}
                cardLabels={cardLabels}
                getCardProps={(event) => ({
                  // The link carries only the list name; the order Next and Previous walk is the in-memory store (no event id in any URL).
                  onClick: () => router.push(`/events/${event.slug}?fromList=history`),
                })}
                sentinelRef={isLast ? sentinelRef : () => undefined}
                isFetchingNextPage={isLast && isFetchingNextPage}
                hasNextPage={isLast && !!hasNextPage}
                loadingMoreLabel={t("loadingMore")}
                showListFooter={isLast}
              />
            </section>
          )
        })}
        {!hasNextPage && <p className="text-sm">{t("retention")}</p>}
      </div>
    )
  }

  return (
    <PageContainer className="ph-no-capture">
      <header className="mb-4 flex items-center gap-3 rounded-lg border-2 border-ink bg-card p-3 shadow-hard">
        <button
          type="button"
          onClick={() => router.back()}
          aria-label={t("back")}
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md border-2 border-ink bg-card shadow-hard focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          <ArrowLeft aria-hidden="true" className="h-5 w-5" />
        </button>
        <h1 className="min-w-0 flex-1 text-lg font-bold">{t("title")}</h1>
        {hasEntries && !isLoading && (
          <button
            type="button"
            onClick={() => setIsClearOpen(true)}
            className="min-h-11 shrink-0 px-2 text-sm font-semibold underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            {t("clearAll")}
          </button>
        )}
      </header>

      {offNotice}
      {body}

      <ConfirmActionDialog
        open={isClearOpen}
        title={t("clearConfirmTitle")}
        description={t("clearConfirmBody")}
        confirmLabel={t("clearConfirmAction")}
        cancelLabel={t("clearCancel")}
        confirmVariant="destructive"
        onConfirm={handleClearAll}
        onCancel={() => setIsClearOpen(false)}
      />
      <BlockingLoader active={isBlocking} />
    </PageContainer>
  )
}
