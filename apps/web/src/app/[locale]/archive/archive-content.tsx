"use client"

import { useEffect, useMemo, useRef } from "react"
import { useTranslations, useLocale } from "next-intl"
import { useInfiniteQuery, InfiniteData } from "@tanstack/react-query"
import {
  AppHeader,
  EventListView,
  useInfiniteScroll,
  StatusBadge,
  PageContainer,
  formatLocalizedNearbyBadgeDistance,
} from "@festgrid/ui"
import { EventCategory, EventType } from "@festgrid/shared-types"
import {
  GetArchivedEventsQuery,
  GetArchivedEventsDocument,
} from "@/generated/graphql"
import { graphqlClient } from "@/lib/graphql-client"
import { usePostHog } from "@festgrid/analytics"
import { useRouter } from "@/i18n/navigation"
import { useAuthSession } from "@/components/providers/auth-session-provider"
import { useRequireSession } from "@/features/auth/use-require-session"
import { mapDaysOfWeekToDomain } from "@/lib/day-of-week-mapping"
import { DayOfWeek as DomainDayOfWeek } from "@festgrid/domain/events"
import { useViewerTimezone } from "@/features/events/use-viewer-timezone"
import { buildDummyDateCardLabel } from '@/features/events/dummy-date-card-label'
import { buildMonthDateCardLabels } from '@/features/events/month-date-card-label'


const PAGE_SIZE = 10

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

export function ArchiveContent() {
  const t = useTranslations("ArchivePage")
  const tCategory = useTranslations("EventCategory")
  const tType = useTranslations("EventType")
  const tDayOfWeek = useTranslations("DayOfWeek")
  const tEventCard = useTranslations("EventCard")
  const locale = useLocale()
  const posthog = usePostHog()
  const router = useRouter()
  const { session, isLoading } = useAuthSession()

  const categoryLabels = useMemo(
    () => buildEnumLabels(Object.values(EventCategory), tCategory),
    [tCategory]
  )
  const typeLabels = useMemo(() => buildEnumLabels(Object.values(EventType), tType), [tType])
  // Story 1.3k Task 8 (AC9) — DayOfWeek i18n namespace, passed through to EventListView/EventCard
  // as `dayOfWeekLabels`.
  const dayOfWeekLabels = useMemo(
    () => buildEnumLabels(Object.values(DomainDayOfWeek), tDayOfWeek),
    [tDayOfWeek]
  )

  // A signed-out visitor gets the sign-in popup over the empty page; nothing is fetched until there is a session.
  useRequireSession()

  const timezone = useViewerTimezone()
  const {
    data,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    status,
    error,
  } = useInfiniteQuery<GetArchivedEventsQuery, Error, InfiniteData<GetArchivedEventsQuery>, any[], number>({
    queryKey: ["archivedEvents", timezone],
    queryFn: async ({ pageParam }) => {
      const offset = pageParam as number
      return graphqlClient.request<GetArchivedEventsQuery>(
        GetArchivedEventsDocument,
        {
          limit: PAGE_SIZE,
          offset,
          timezone,
        }
      )
    },
    initialPageParam: 0,
    getNextPageParam: (lastPage, allPages) => {
      const totalCount = lastPage.events.totalCount
      const nextOffset = allPages.length * PAGE_SIZE
      return nextOffset < totalCount ? nextOffset : undefined
    },
    enabled: !!session && !isLoading,
  })

  type EventItem = GetArchivedEventsQuery["events"]["items"][number]
  // Story 1.3k Task 9 — map each schedule's GraphQL-typed `applicableDaysOfWeek` to the domain
  // enum (AD-19 Rule 2/3), consumed by `EventListView`'s repeat badge.
  const events = ((data?.pages || []).flatMap((page: GetArchivedEventsQuery) => page.events.items) ?? []).map(
    (event: EventItem) => ({
      ...event,
      schedules: (event.schedules ?? []).map((schedule) => ({
        ...schedule,
        applicableDaysOfWeek: mapDaysOfWeekToDomain(schedule.applicableDaysOfWeek),
      })),
    })
  )

  const { sentinelRef } = useInfiniteScroll({
    hasNextPage: !!hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
    progressKey: events.length,
  })

  // Capture once per successful load
  const hasLoadedRef = useRef(false)
  useEffect(() => {
    if (status === "success" && !hasLoadedRef.current) {
      hasLoadedRef.current = true
      const totalCount = data?.pages[0]?.events.totalCount ?? 0
      posthog.capture("archive_page_viewed", {
        archivedCount: totalCount,
      })
    }
  }, [status, data, posthog])

  if (!session) {
    return null
  }

  const listStatus =
    isLoading || status === "pending"
      ? "loading"
      : status === "error"
      ? "error"
      : "success"

  return (
    <PageContainer>
      <AppHeader />
      <div className="flex justify-between items-center">
        <h1 className="text-3xl font-bold">{t("title")}</h1>
      </div>

      <EventListView
        status={listStatus}
        viewerTimezone={timezone}
        events={events as any}
        errorMessage={t("errorState")}
        errorDetail={error?.message || "Unknown error"}
        emptyState={
          <div className="text-center py-10 text-muted-foreground">
            {t("emptyState")}
          </div>
        }
        cardLabels={{
          favoriteToggle: tEventCard("favoriteToggle"), // unreachable today -- Archive never passes onFavoriteToggle, kept for consistency with every other page
          priceFrom: t("priceFrom"),
          categoryLabels,
          typeLabels,
          dayOfWeekLabels,
          tillLabel: tEventCard("tillLabel"),
          statusEnded: tEventCard("statusEnded"),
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
        }}
        getCardProps={(event: any) => {
          // Priority order: moderation-removed > hidden-by-me > expired
          let badgeVariant: "removedByModeration" | "hiddenByMe" | "expired" | null = null
          let badgeLabel = ""

          if (event.deletedAt) {
            badgeVariant = "removedByModeration"
            badgeLabel = t("reasonRemoved")
          } else if (event.isHiddenForCurrentUser) {
            badgeVariant = "hiddenByMe"
            badgeLabel = t("reasonHiddenByMe")
          } else if (event.isExpiredForCurrentUser) {
            badgeVariant = "expired"
            badgeLabel = t("reasonExpired")
          }

          const statusBadge = badgeVariant ? (
            <StatusBadge variant={badgeVariant} label={badgeLabel} />
          ) : undefined

          return {
            statusBadge,
            onClick: () => {
              // Click goes to detail page
              router.push(`/events/${event.slug}`)
            },
          }
        }}
        sentinelRef={sentinelRef}
        isFetchingNextPage={isFetchingNextPage}
        hasNextPage={hasNextPage}
        loadingMoreLabel={t("loadingMore")}
        endOfListLabel={t("endOfList")}
      />

    </PageContainer>
  )
}
