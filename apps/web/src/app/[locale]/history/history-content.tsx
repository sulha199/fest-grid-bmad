"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { useLocale, useTranslations } from "next-intl"
import { useInfiniteQuery, useQueryClient, type InfiniteData } from "@tanstack/react-query"
import { ArrowLeft } from "lucide-react"
import { toast } from "sonner"
import {
  AppHeader,
  BUTTON_PRESS_CLASS,
  BlockingLoader,
  ConfirmActionDialog,
  EventListView,
  PageContainer,
  formatLocalizedNearbyBadgeDistance,
  useInfiniteScroll,
} from "@festgrid/ui"
import { EventCategory, EventType } from "@festgrid/shared-types"
import { DayOfWeek as DomainDayOfWeek, groupHistoryByDay, type HistoryDayGroup } from "@festgrid/domain/events"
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

const ACTION_BUTTON_CLASS = `${BUTTON_PRESS_CLASS} inline-flex min-h-11 items-center rounded-md bg-brand px-4 text-sm font-semibold text-brand-foreground hover:bg-highlight hover:text-highlight-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2`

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
  const queryClient = useQueryClient()
  const { session, isLoading: authLoading } = useAuthSession()
  const { timezone, settled: timezoneSettled } = useViewerTimezoneState()
  const [isClearOpen, setIsClearOpen] = useState(false)
  const [isBlocking, setIsBlocking] = useState(false)
  // The button that held the focus goes away after a successful action (the list empties, the notice closes): the title takes it.
  const titleRef = useRef<HTMLHeadingElement>(null)
  const userId = session?.user?.id ?? null

  // A signed-out visitor gets the sign-in popup over the empty page; nothing is fetched until there is a session.
  useRequireSession()

  const clearViewHistory = useClearViewHistory()
  const setKeepViewHistory = useSetKeepViewHistory()

  const settings = useGetMySettingsQuery(graphqlClient, {}, { enabled: !!session, staleTime: 60_000 })
  const keepViewHistory = settings.data?.mySettings?.keepViewHistory

  const historyQueryKey = [VIEW_HISTORY_QUERY_KEY, { viewer: userId, timezone }]

  const { data, fetchNextPage, hasNextPage, isFetchingNextPage, isFetchNextPageError, status, refetch } = useInfiniteQuery<
    GetViewHistoryQuery,
    Error,
    InfiniteData<GetViewHistoryQuery, string | null>,
    unknown[],
    string | null
  >({
    queryKey: historyQueryKey,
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
    // The order of the visit is frozen for Next and Previous (AC 9): a refetch on focus or reconnect (the event opens as a modal over this
    // page, so it stays mounted) would reorder the list, because the open itself moves the entry to the top on the server.
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    enabled: !!session && !authLoading && timezoneSettled,
  })

  // The server has more but no usable cursor can be built from the last item: the list cannot go on, and must not read as complete.
  const lastPage = data?.pages.at(-1)
  const isStalled = !!lastPage?.events.hasMore && !hasNextPage
  // After a failed next page the sentinel stops asking (it would fire again at once, in a loop); the inline retry asks instead.
  const canLoadMore = !!hasNextPage && !isFetchNextPageError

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

  const { sentinelRef } = useInfiniteScroll({
    hasNextPage: canLoadMore,
    isFetchingNextPage,
    fetchNextPage,
    progressKey: items.length,
  })

  // `now` is the clock of the data it groups, so a page left open past midnight does not regroup under the user's eyes.
  const groups = useMemo(() => groupHistoryByDay(items, new Date(), timezone), [items, timezone])

  // The order as shown, frozen in memory for Next and Previous on the detail page (contracts section 4.2). Built from the grouped items
  // only (an entry the grouping leaves out is never shown, so Next and Previous never reach it). Written once the list has loaded, also
  // when it is empty, so an emptied list does not leave the order of an earlier visit behind.
  useEffect(() => {
    if (userId && status === "success") useHistoryOrderStore.getState().setOrder(userId, groups.flatMap((group) => group.items))
  }, [userId, groups, status])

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
  // A failed next page also sets the query to `error`, but the pages already read stay on screen (the inline retry is its UI).
  // A failed settings read is its own state: the switch is unknown, and reading it as "on" would hide the off notice and its button.
  const settingsFailed = settings.isError && !settings.data
  const isError = (status === "error" && !data) || settingsFailed
  const isOff = keepViewHistory === false
  const hasEntries = items.length > 0
  // Entries the grouping leaves out (no valid time) are not shown: the page reads as empty when none is left to show.
  const hasShown = groups.length > 0

  const groupLabel = (group: HistoryDayGroup<HistoryItem>) => {
    if (group.kind === "today") return t("groupToday")
    if (group.kind === "thisWeek") return t("groupThisWeek")
    // A local calendar date: format it as a UTC date so the viewer's zone is not applied a second time.
    return dateFormatter.format(new Date(`${group.date}T00:00:00Z`))
  }

  // A direct open of /history has nothing to go back to: leave for the home page instead of leaving the site.
  const hasLoadMoreAlert = isFetchNextPageError || isStalled
  const loadMoreAlert = hasLoadMoreAlert ? (
    <div role="alert" className="py-4 text-center">
      <p className="text-destructive dark:text-red-400">{t("loadMoreError")}</p>
      <button
        type="button"
        // A failed next page asks for it again; a stalled list (no cursor) can only start again from its first page: the loaded pages are
        // dropped first, because a refetch of the infinite query reads them again with the same cursors and rebuilds the same stall.
        onClick={() => void (isFetchNextPageError ? fetchNextPage() : queryClient.resetQueries({ queryKey: historyQueryKey }))}
        className={`mt-3 ${ACTION_BUTTON_CLASS}`}
      >
        {t("retry")}
      </button>
    </div>
  ) : null

  const handleBack = () => {
    if (window.history.length > 1) router.back()
    else router.push("/")
  }

  const handleTurnOn = async () => {
    try {
      await setKeepViewHistory(true)
      titleRef.current?.focus()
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
      titleRef.current?.focus()
    } catch {
      toast.error(t("clearFailed"))
    } finally {
      setIsBlocking(false)
    }
  }

  const offNotice = isOff ? (
    <section
      aria-labelledby="history-off-title"
      className="mb-4 rounded-lg border-2 border-ink bg-card p-4 shadow"
      data-testid="history-off-notice"
    >
      <h2 id="history-off-title" className="font-semibold">{t("offNoticeTitle")}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{hasEntries ? t("offNoticeBody") : t("offEmpty")}</p>
      <button
        type="button"
        onClick={handleTurnOn}
        className={`mt-3 ${ACTION_BUTTON_CLASS}`}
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
          endOfListLabel={t("endOfList")}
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
          onClick={() => {
            if (settingsFailed) void settings.refetch()
            if (status === "error" && !data) void refetch()
          }}
          className={`mt-4 ${ACTION_BUTTON_CLASS}`}
        >
          {t("retry")}
        </button>
      </div>
    )
  } else if (!hasShown) {
    // Off with nothing kept: the notice above is the explanation and "Nyalakan riwayat". Otherwise the plain empty state.
    // A stalled list whose loaded entries are all left out is not empty: it says so and offers the retry.
    body = isStalled ? loadMoreAlert : isOff ? null : <p className="py-10 text-center text-muted-foreground">{t("empty")}</p>
  } else {
    body = (
      <div className="space-y-6">
        {groups.map((group, index) => {
          const isLast = index === groups.length - 1
          // The index keeps the id unique when the same bucket comes back (an out-of-order list).
          const headingId = `history-group-${index}-${group.key}`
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
                hasNextPage={isLast && canLoadMore}
                loadingMoreLabel={t("loadingMore")}
                endOfListLabel={t("endOfList")}
                // The end-of-list line would contradict the alert below it.
                showListFooter={isLast && !hasLoadMoreAlert}
              />
            </section>
          )
        })}
        {loadMoreAlert}
        {!hasNextPage && !isStalled && <p className="text-sm">{t("retention")}</p>}
      </div>
    )
  }

  return (
    <PageContainer className="ph-no-capture">
      <AppHeader />
      <header className="mb-4 flex items-center gap-3 rounded-lg border-2 border-ink bg-card p-3 shadow">
        <button
          type="button"
          onClick={handleBack}
          aria-label={t("back")}
          className={`${BUTTON_PRESS_CLASS} inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2`}
        >
          <ArrowLeft aria-hidden="true" className="h-5 w-5" />
        </button>
        <h1 ref={titleRef} tabIndex={-1} className="min-w-0 flex-1 text-lg font-bold focus:outline-none">{t("title")}</h1>
        {hasShown && !isLoading && !isError && (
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
