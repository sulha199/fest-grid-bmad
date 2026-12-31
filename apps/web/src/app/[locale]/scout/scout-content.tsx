"use client"

import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent, type RefObject } from "react"
import { useLocale, useTranslations } from "next-intl"
import { useQueryClient } from "@tanstack/react-query"
import { useQueryState, parseAsString } from "nuqs"
import { toast } from "sonner"
import {
  AppHeader,
  BUTTON_PRESS_CLASS,
  BlockingLoader,
  EventListView,
  GridColumnsProvider,
  PageContainer,
  PageHeader,
  formatLocalizedNearbyBadgeDistance,
  useInfiniteScroll,
} from "@festgrid/ui"
import { EventCategory, EventType, type Coordinates, type ScoutFilter } from "@festgrid/shared-types"
import { DayOfWeek as DomainDayOfWeek, groupEventsByDay, resolveTodayISO, type EventDayGroup } from "@festgrid/domain/events"
import { collectScoutDistancePlaces, resolveScoutCardDistanceKm } from "@festgrid/domain/scout"
import { usePostHog } from "@festgrid/analytics"
import { useGetMyLocationsQuery, useToggleFavoriteMutation } from "@/generated/graphql"
import { graphqlClient } from "@/lib/graphql-client"
import { useRouter } from "@/i18n/navigation"
import { useAuthSession } from "@/components/providers/auth-session-provider"
import { useRequireSession } from "@/features/auth/use-require-session"
import { useViewerTimezoneState } from "@/features/events/use-viewer-timezone"
import { useViewerLocationStore } from "@/lib/state/viewer-location-store"
import { withDomainSchedules } from "@/features/scout/scout-day-events"
import { buildDummyDateCardLabel } from "@/features/events/dummy-date-card-label"
import { buildMonthDateCardLabels } from "@/features/events/month-date-card-label"
import { applyOptimisticFavorite, confirmFavorite, rollbackFavorite } from "@/features/discovery/favorite-cache"
import { ComingSoon, useComingSoonFeatureText } from "@/features/coming-soon/ComingSoon"
import { ScoutFilterEditorConnected } from "@/features/scout/ScoutFilterEditorConnected"
import { ScoutDesktopAddButton, ScoutFilterRows, type ScoutRowModel } from "@/features/scout/scout-filter-rows"
import { describeScoutFilter } from "@/features/scout/describe-scout-filter"
import { SCOUT_FILTERS_QUERY_KEY, useScoutFilters } from "@/features/scout/use-scout-filters"
import { useScoutList } from "@/features/scout/use-scout-list"
import { useHoldCardsOnSwap } from "@/features/scout/use-hold-cards-on-swap"
import { useDeleteUnreadableFilter } from "@/features/scout/use-delete-unreadable-filter"
import { useScoutBell } from "@/features/scout/use-scout-bell"
import { SCOUT_BELL_FEATURE_ID } from "@/features/scout/scout-bell-cache"
import { useIsDesktop } from "@/features/scout/use-is-desktop"
import { focusOpenerOrFallback } from "@/features/scout/focus-after-close"

const NO_SAVED_PLACES = new Map<string, Coordinates>()

const ACTION_BUTTON_CLASS = `${BUTTON_PRESS_CLASS} inline-flex min-h-11 items-center rounded-md bg-brand px-4 text-sm font-semibold text-brand-foreground hover:bg-highlight hover:text-highlight-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2`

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
 * Story 16.10 (AD-72, AD-73, AD-75): the Scout page. Signed in only (`useRequireSession`: a signed-out visitor sees the static title and
 * subtitle under the shared sign-in popup, and nothing is fetched). It shows the user's filters (`ScoutFilterRow`), the editor, and the
 * list of every event that matches any usable filter, under one heading per start day. Everything it reads comes through `useScoutFilters`
 * and `useScoutList` (16.8, 16.9); it adds no analytics event of its own (the favorite heart sends the existing `event_favorited` / `event_unfavorited` with the event id only, as the story's Analytics section lists), no URL state beyond `?cols`, and no storage. `ph-no-capture` marks the filter
 * block and the list region (AD-73 rule 10): no filter, place, position or id list reaches analytics, a log, a toast or a URL.
 */
export function ScoutContent() {
  const t = useTranslations("ScoutPage")
  const tEditor = useTranslations("ScoutFilterEditor")
  const tCategory = useTranslations("EventCategory")
  const tType = useTranslations("EventType")
  const tDayOfWeek = useTranslations("DayOfWeek")
  const tEventCard = useTranslations("EventCard")
  const locale = useLocale()
  const router = useRouter()
  const queryClient = useQueryClient()
  const posthog = usePostHog()
  const { session, isLoading: authLoading } = useAuthSession()
  const { timezone, settled: timezoneSettled } = useViewerTimezoneState()
  const isDesktop = useIsDesktop()
  const devicePosition = useViewerLocationStore((state) => state.coordinate)
  const [columnsParam] = useQueryState("cols", parseAsString.withDefault("2"))

  // A signed-out visitor gets the sign-in popup over the static title and subtitle; nothing is fetched until there is a session.
  useRequireSession()

  const filtersState = useScoutFilters()
  // Saved places are read only when a filter uses one (review round 3): with no filter, or only keyword, type, "everywhere", "my location now"
  // or picked-place filters, a slow or failed read must neither hold the list nor hide the empty state and its create button.
  const needsPlaces = filtersState.status === "success" && filtersState.filters.some((filter) => filter.location?.kind === "SAVED_LOCATION")
  const locationsQuery = useGetMyLocationsQuery(graphqlClient, {}, { enabled: !!session && needsPlaces })
  const { deleteUnreadable, isDeleting } = useDeleteUnreadableFilter()
  const capText = useComingSoonFeatureText("scout_extra_filter")
  const bellText = useComingSoonFeatureText(SCOUT_BELL_FEATURE_ID)
  const bell = useScoutBell(filtersState.filters, () => restoreFocusRef.current)

  // Saved places as the hook wants them (coordinates of the ACTIVE ones); `null` while they load. A place removed since the filter was made
  // is absent, so its filter gets `SAVED_LOCATION_MISSING` from the hook.
  const savedLocations = useMemo(
    () =>
      !needsPlaces
        ? NO_SAVED_PLACES
        : locationsQuery.data
        ? new Map<string, Coordinates>(locationsQuery.data.myLocations.map((place) => [place.id, { latitude: place.locationDetails.coordinates.lat, longitude: place.locationDetails.coordinates.lng }]))
        : null,
    [locationsQuery.data, needsPlaces]
  )
  const savedNames = useMemo(
    () => (locationsQuery.data ? locationsQuery.data.myLocations.map((place) => ({ id: place.id, name: place.name })) : null),
    [locationsQuery.data]
  )

  const filtersReady = filtersState.status === "success"
  const readableFilters = filtersState.filters
  const listRef = useRef<HTMLDivElement>(null)
  // The visible thing above the rows that focus can fall back to: the filters heading on a phone, the header's add button on desktop.
  const filtersHeadingRef = useRef<HTMLElement>(null)
  // The topmost card on screen, read only when a background search replaces the list (a getter: scrolling never re-renders the hook).
  const getTopVisibleEventId = useCallback((): string | null => {
    const cards = listRef.current?.querySelectorAll<HTMLElement>("[data-event-id]")
    for (const card of cards ?? []) {
      if (card.getBoundingClientRect().bottom > 0) return card.dataset.eventId ?? null
    }
    return null
  }, [])

  const holdCardsOnSwap = useHoldCardsOnSwap(listRef)

  const list = useScoutList({ filters: filtersReady ? readableFilters : null, savedLocations, getTopVisibleEventId, onBeforeSwap: holdCardsOnSwap })

  // ---- rows ----
  const filterTextLabels = useMemo(
    () => ({
      allEvents: t("allEvents"),
      anytime: tEditor("time.ANYTIME"),
      time: {
        TODAY: tEditor("time.TODAY"),
        NEXT_7_DAYS: tEditor("time.NEXT_7_DAYS"),
        THIS_WEEKEND: tEditor("time.THIS_WEEKEND"),
        THIS_MONTH: tEditor("time.THIS_MONTH"),
      },
      typeLabel: (value: string) => buildEnumLabels([value], tType)[value],
      categoryLabel: (value: string) => buildEnumLabels([value], tCategory)[value],
      location: {
        everywhere: tEditor("location.everywhere"),
        currentPosition: tEditor("location.currentPosition"),
        savedGone: tEditor("location.savedGone"),
        saved: tEditor("location.saved"),
        radius: (km: number) => tEditor("location.radius", { km }),
      },
    }),
    [t, tEditor, tType, tCategory]
  )

  const rows: ScoutRowModel[] = useMemo(() => {
    const merged = [
      ...readableFilters.map((filter) => ({ kind: "filter" as const, filter, position: filter.position })),
      ...filtersState.unreadable.map((item) => ({ kind: "unreadable" as const, id: item.id, position: item.position })),
    ].sort((a, b) => a.position - b.position)
    return merged.map((item, index): ScoutRowModel => {
      const number = index + 1
      if (item.kind === "unreadable") return { kind: "unreadable", id: item.id, number }
      const text = describeScoutFilter(item.filter, savedNames, filterTextLabels)
      const problem = list.problems.get(item.filter.id)
      return {
        kind: "filter",
        filter: item.filter,
        number,
        title: text.title,
        detail: text.detail,
        // A space, not " · ": the accessible name must hold the visible words (title, then detail) and nothing the eye does not see (WCAG 2.5.3).
        summary: [text.title, text.detail].filter(Boolean).join(" "),
        problem: problem ? t(`problem.${problem}`) : null,
      }
    })
  }, [readableFilters, filtersState.unreadable, savedNames, filterTextLabels, list.problems, t])

  const usableFilters = useMemo(() => readableFilters.filter((filter) => !list.problems.has(filter.id)), [readableFilters, list.problems])

  // ---- editor and popup ----
  const openerRef = useRef<HTMLElement | null>(null)
  const emptyCreateRef = useRef<HTMLButtonElement>(null)
  const [editor, setEditor] = useState<{ open: boolean; filter: ScoutFilter | null; number: number }>({ open: false, filter: null, number: 1 })
  const [capOpen, setCapOpen] = useState(false)
  // Focus rescue (WCAG 2.4.3, review round 3). A control the user acted on (the opener of a dialog, the Delete of an unreadable row) can leave
  // the page before the dialog gives focus back: focus would then fall to `body`. The rescue is ARMED by that action and checked whenever the
  // rows, a dialog or the empty state change; while a dialog holds focus it waits. With focus on `body` it goes to the
  // filters heading, else the empty-state button, else the page `h1`: one of them always exists. With focus anywhere else it is disarmed, so a
  // stale opener (hidden by "Hide", say) can never pull focus later.
  const rescueArmed = useRef(false)
  const dialogOpen = editor.open || capOpen
  useEffect(() => {
    if (!rescueArmed.current) return
    const active = document.activeElement
    const inDialog = Boolean(active?.closest('[role="dialog"], [role="alertdialog"]'))
    if (inDialog && dialogOpen) return // the dialog holds focus: stay armed
    if (active && active === openerRef.current && active.isConnected) return // the action is still under way, focus is where it started
    rescueArmed.current = false
    // A dialog that is closing gives focus back itself (the editor falls back to the page `h1` when its opener is gone).
    if (inDialog || (active && active !== document.body)) return
    openerRef.current = null
    const heading = filtersHeadingRef.current
    if (heading?.isConnected) heading.focus()
    else if (emptyCreateRef.current?.isConnected) emptyCreateRef.current.focus()
    else focusOpenerOrFallback(null)
  }, [rows, dialogOpen, filtersState.status])
  // Where a closing dialog returns focus, read AT CLOSE (a getter): the opener while it is still a usable control (on the page, not hidden by
  // "Hide", not disabled); else the filters heading; else the empty-state button; else `null` (the dialog then falls back to the page `h1`).
  const restoreFocusRef = useMemo<RefObject<HTMLElement | null>>(
    () => ({
      get current(): HTMLElement | null {
        const opener = openerRef.current
        if (opener?.isConnected && !opener.closest("[hidden]") && !(opener as HTMLButtonElement).disabled) return opener
        if (filtersHeadingRef.current?.isConnected) return filtersHeadingRef.current
        return emptyCreateRef.current?.isConnected ? emptyCreateRef.current : null
      },
    }),
    []
  )
  // Focus must be on the opener before a popup is asked for: Safari and Firefox on macOS do not focus a button on click.
  const rememberOpener = (event: MouseEvent<HTMLElement>) => {
    event.currentTarget.focus()
    openerRef.current = event.currentTarget
    rescueArmed.current = true
  }
  const openNew = (event: MouseEvent<HTMLButtonElement>) => {
    rememberOpener(event)
    setEditor({ open: true, filter: null, number: rows.length + 1 })
  }
  const openEdit = (event: MouseEvent<HTMLButtonElement>, filter: ScoutFilter, number: number) => {
    rememberOpener(event)
    setEditor({ open: true, filter, number })
  }
  const openCap = (event: MouseEvent<HTMLButtonElement>) => {
    rememberOpener(event)
    setCapOpen(true)
  }

  // ---- favorite ----
  // Event ids with a toggle under way (review round 2): a second tap before the first answers would send a second toggle, let the first
  // `confirmFavorite` land while the second is pending, and send two analytics events.
  const favoriteInFlight = useRef<Set<string>>(new Set())
  const { mutate: toggleFavorite } = useToggleFavoriteMutation(graphqlClient, {
    onMutate: async (variables) => ({ previousFavorited: applyOptimisticFavorite(queryClient, String(variables.eventId)) }),
    onError: (_err, variables, context) => {
      rollbackFavorite(queryClient, String(variables.eventId), context?.previousFavorited)
      toast.error(t("favoriteError"))
    },
    onSuccess: (data, variables) => {
      confirmFavorite(queryClient, String(variables.eventId), data.toggleFavorite.isFavorited)
      posthog.capture(data.toggleFavorite.isFavorited ? "event_favorited" : "event_unfavorited", { eventId: variables.eventId })
    },
    onSettled: (_data, _err, variables) => {
      favoriteInFlight.current.delete(String(variables.eventId))
    },
  })

  // ---- list ----
  const canLoadMore = list.hasNextPage && !list.nextPageError
  const { sentinelRef } = useInfiniteScroll({
    hasNextPage: canLoadMore,
    isFetchingNextPage: list.isFetchingNextPage,
    fetchNextPage: list.fetchNextPage,
    progressKey: list.events.length,
  })

  // ONE clock INSTANT for the page (review round 3): the groups, the heading words and the cards (`EventListView now`, which hands it to
  // `EventCard`) all read `now`. The LIMIT: the heading counts days in the VIEWER's zone, the card in the schedule's own zone, so for an event far
  // from the viewer they can name different days (a heading "ends 30 Dec" over a card that sees today as its end day). It is read again when the
  // data, the zone or the viewer's DAY changes (never on every render), so a page left open past midnight regroups at the next render.
  const items = useMemo(() => withDomainSchedules(list.events), [list.events])
  const viewerDay = resolveTodayISO(new Date(), timezone)
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `viewerDay` is the reason to read the clock again
  const now = useMemo(() => new Date(), [items, timezone, viewerDay])
  const groups = useMemo(() => groupEventsByDay(items, now, timezone), [items, now, timezone])
  const places = useMemo(
    () => collectScoutDistancePlaces({ filters: usableFilters, savedLocations: savedLocations ?? new Map(), devicePosition }),
    [usableFilters, savedLocations, devicePosition]
  )

  const categoryLabels = useMemo(() => buildEnumLabels(Object.values(EventCategory), tCategory), [tCategory])
  const typeLabels = useMemo(() => buildEnumLabels(Object.values(EventType), tType), [tType])
  const dayOfWeekLabels = useMemo(() => buildEnumLabels(Object.values(DomainDayOfWeek), tDayOfWeek), [tDayOfWeek])
  const dayFormatter = useMemo(() => new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }), [locale])
  const shortDayFormatter = useMemo(() => new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone: "UTC" }), [locale])
  const monthFormatter = useMemo(() => new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" }), [locale])

  const header = (
    <>
      <AppHeader />
      {/* Desktop: the add button stands at the top right beside the title (mockup "Desktop"). With no filter there is none. */}
      <div className="mb-4 flex items-start justify-between gap-6">
        <div className="min-w-0 flex-1">
          <PageHeader title={t("title")} description={t("subtitle")} />
        </div>
        {isDesktop && session && filtersState.status === "success" && rows.length > 0 && (
          <ScoutDesktopAddButton limit={filtersState.limit} onNew={openNew} onCapAdd={openCap} buttonRef={filtersHeadingRef as RefObject<HTMLButtonElement | null>} />
        )}
      </div>
    </>
  )

  // Signed out: the static title and subtitle under the shared sign-in popup, and nothing else.
  if (!session && !authLoading) return <PageContainer>{header}</PageContainer>

  const cardLabels = {
    favoriteToggle: tEventCard("favoriteToggle"),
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
  }

  const headingText = (group: EventDayGroup<(typeof items)[number]>) => {
    // A running group is headed by its END date (owner, 2026-12-30): "Still running · ends today" / "ends 5 Jan".
    if (group.isRunning) return group.endsToday ? t("dayRunningToday") : t("dayRunning", { date: shortDayFormatter.format(new Date(`${group.date}T00:00:00Z`)) })
    const date = group.kind === "month" ? monthFormatter.format(new Date(`${group.date}T00:00:00Z`)) : dayFormatter.format(new Date(`${group.date}T00:00:00Z`))
    if (group.isToday) return t("dayToday", { date })
    if (group.isTomorrow) return t("dayTomorrow", { date })
    return date
  }

  const skeleton = (
    <div role="status" aria-busy="true" aria-label={t("listLoadingLabel")} data-testid="scout-list-skeleton">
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

  const message = (title: string, body: string, action?: React.ReactNode) => (
    <div className="rounded-lg border-2 border-ink bg-card p-6 text-center shadow" data-testid="scout-message">
      <h2 className="text-lg font-bold">{title}</h2>
      <p className="mt-2 text-sm text-muted-foreground">{body}</p>
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  )

  // Only a failed read of the filters is the AC 9 error that hides the rows. A failed read of the saved places leaves the rows on screen (the
  // place of a saved-place filter is unknown); the list waits for them, so the body says so with the same alert and a retry for both.
  const filtersFailed = filtersState.status === "error"
  const placesFailed = needsPlaces && locationsQuery.isError && !locationsQuery.data
  const filtersLoading = authLoading || !timezoneSettled || filtersState.status === "pending" || (needsPlaces && locationsQuery.isPending && !locationsQuery.isError)
  // The first read is paused (offline): it never settles, so the skeleton would stay for ever. Say so; the reads resume by themselves online.
  const firstLoadOffline = filtersState.paused || (needsPlaces && locationsQuery.fetchStatus === "paused" && !locationsQuery.data)
  const hasRows = rows.length > 0
  const allUnreadable = hasRows && readableFilters.length === 0
  const noneUsable = hasRows && (allUnreadable || (list.problems.size > 0 && usableFilters.length === 0))
  const hasCards = groups.length > 0
  // Events the list holds that no group shows (no displayable schedule row): counted, so an all-dropped list is not reported as "no match".
  const droppedCount = items.length - groups.reduce((total, group) => total + group.events.length, 0)
  const loadMoreAlert = list.nextPageError ? (
    <div role="alert" className="py-4 text-center">
      <p className="text-destructive-text">{t("loadMoreError")}</p>
      <button type="button" onClick={() => void list.fetchNextPage()} className={`mt-3 ${ACTION_BUTTON_CLASS}`}>
        {t("retry")}
      </button>
    </div>
  ) : null

  let body: React.ReactNode = null
  if (!session) {
    body = skeleton
  } else if (filtersFailed || placesFailed) {
    body = (
      <div role="alert" className="py-10 text-center" data-testid="scout-filters-error">
        <p className="text-destructive-text">{t("filtersLoadError")}</p>
        <button
          type="button"
          onClick={() => {
            void queryClient.refetchQueries({ queryKey: SCOUT_FILTERS_QUERY_KEY })
            if (needsPlaces && locationsQuery.isError) void locationsQuery.refetch()
          }}
          className={`mt-4 ${ACTION_BUTTON_CLASS}`}
        >
          {t("retry")}
        </button>
      </div>
    )
  } else if (filtersLoading && firstLoadOffline) {
    body = (
      <p role="status" className="py-10 text-center text-muted-foreground" data-testid="scout-offline">
        {t("offline")}
      </p>
    )
  } else if (filtersLoading) {
    body = skeleton
  } else if (!hasRows) {
    body = message(
      t("emptyTitle"),
      t("emptyBody"),
      <button type="button" ref={emptyCreateRef} onClick={openNew} className={ACTION_BUTTON_CLASS}>
        {t("emptyCreate")}
      </button>
    )
  } else if (noneUsable) {
    body = message(t("noUsableTitle"), allUnreadable ? t("noUsableUnreadableBody") : t("noUsableBody"))
  } else if ((list.status === "waiting" || list.status === "loading") && !hasCards) {
    body = skeleton
  } else if (list.status === "error" && !hasCards) {
    body = (
      <div role="alert" className="py-10 text-center" data-testid="scout-list-error">
        <p className="text-destructive-text">{t("listLoadError")}</p>
        <button type="button" onClick={() => list.retry()} className={`mt-4 ${ACTION_BUTTON_CLASS}`}>
          {t("retry")}
        </button>
      </div>
    )
  } else if (list.status === "offline" && !hasCards) {
    body = (
      <p role="status" className="py-10 text-center text-muted-foreground" data-testid="scout-offline">
        {t("offline")}
      </p>
    )
  } else if (!hasCards) {
    // Ready with no card. The hook passes over its bounded empty slices: with more ids left the list goes on, so this is not "no match".
    // With a load-more error and no card the alert (with its retry) stands alone: nothing is loading, so no spinner.
    body = list.hasNextPage && list.nextPageError ? (
      loadMoreAlert
    ) : list.hasNextPage ? (
      <div ref={sentinelRef} className="flex min-h-16 items-center justify-center py-4 [overflow-anchor:none]" data-testid="scout-sentinel">
        <div className="flex items-center gap-2 text-muted-foreground">
          <span aria-hidden="true" className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
          <span>{t("loadingMore")}</span>
        </div>
      </div>
    ) : (
      droppedCount > 0 ? message(t("droppedTitle"), t("droppedBody")) : message(t("noMatchTitle"), t("noMatchBody"))
    )
  } else {
    body = (
      <div className="space-y-6">
        {groups.map((group, index) => {
          const isLast = index === groups.length - 1
          const headingId = `scout-group-${index}-${group.key.replace(/[^a-zA-Z0-9-]/g, "-")}`
          const rowOf = new Map(group.events.map((event, position) => [event.id, group.rows[position]]))
          return (
            <section key={group.key} aria-labelledby={headingId}>
              <h2 id={headingId} className="mb-2 font-mono text-sm font-bold uppercase tracking-wide">
                {headingText(group)}
              </h2>
              <EventListView
                status="success"
                viewerTimezone={timezone}
                events={group.events}
                emptyState={null}
                cardLabels={cardLabels}
                getDisplaySchedule={(event) => rowOf.get(event.id) ?? null}
                startTimeOnly
                now={now}
                cardWrapper={(event, card) => <div data-event-id={event.id}>{card}</div>}
                getCardProps={(event) => {
                  const coordinates = rowOf.get(event.id)?.locationDetails?.coordinates
                  return {
                    distanceKm: resolveScoutCardDistanceKm({
                      event: coordinates ? { latitude: coordinates.lat, longitude: coordinates.lng } : null,
                      places,
                      devicePosition,
                    }),
                    isFavorited: event.isFavorited,
                    favoriteCount: event.favoriteCount,
                    onFavoriteToggle: () => {
                      if (favoriteInFlight.current.has(event.id)) return
                      favoriteInFlight.current.add(event.id)
                      toggleFavorite({ eventId: event.id })
                    },
                    // Nothing but the list name in the URL: the order Next and Previous walk is the Scout list store.
                    onClick: () => router.push(`/events/${event.slug}?fromList=scout`),
                  }
                }}
                sentinelRef={isLast ? sentinelRef : () => undefined}
                isFetchingNextPage={isLast && list.isFetchingNextPage}
                hasNextPage={isLast && canLoadMore}
                loadingMoreLabel={t("loadingMore")}
                endOfListLabel={t("endOfList")}
                // The end-of-list line would contradict the alert below it.
                showListFooter={isLast && !list.nextPageError}
              />
            </section>
          )
        })}
        {loadMoreAlert}
      </div>
    )
  }

  // The number is read from the current rows, not from `editor.number` (captured when the editor opened): after a reorder from another tab
  // the bell must name the filter's number now.
  const editorBellRow = editor.filter ? rows.find((row) => row.kind === "filter" && row.filter.id === editor.filter?.id) : undefined
  const editorBellFilter = editorBellRow && editorBellRow.kind === "filter" ? editorBellRow.filter : null

  return (
    <PageContainer>
      {header}
      {/* With no filter at all the page is the empty-state card and its one button, on phone and desktop (owner, 2026-12-30, mockup "Kosong"):
          no filters header, no add button, no slots, no PRO mark. The block comes with the first filter. */}
      {session && !filtersFailed && !(filtersState.status === "success" && !hasRows) && (
        <ScoutFilterRows
          status={filtersState.status === "success" ? "success" : "pending"}
          rows={rows}
          limit={filtersState.limit}
          isDesktop={isDesktop}
          onEdit={openEdit}
          onNew={openNew}
          onCapAdd={openCap}
          bellFor={(filter, number) => bell.bellFor(filter, number, "scout_filter_row")}
          headingRef={filtersHeadingRef}
          onDeleteUnreadable={(event, id) => {
            rememberOpener(event)
            void deleteUnreadable(id)
          }}
        />
      )}
      <GridColumnsProvider value={columnsParam === "1" ? 1 : 2}>
        <div ref={listRef} className="ph-no-capture" data-testid="scout-list">
          {body}
        </div>
      </GridColumnsProvider>

      <ScoutFilterEditorConnected
        open={editor.open}
        onOpenChange={(open) => setEditor((current) => ({ ...current, open }))}
        filter={editor.filter}
        filterNumber={editor.number}
        restoreFocusTo={restoreFocusRef}
        bell={
          // Only while the filter is still in the readable list: a deleted or unreadable one has no bell (a press would be NOT_FOUND).
          editorBellRow && editorBellFilter ? bell.bellFor(editorBellFilter, editorBellRow.number, "scout_filter_editor") : undefined
        }
      />
      {/* The bell's popup (Story 16.11): ONE per page, a sibling of the editor sheet, for the filter whose bell was pressed. Nothing is sent to anyone. */}
      <ComingSoon
        featureId={SCOUT_BELL_FEATURE_ID}
        surface={bell.surface}
        open={bell.open !== null}
        onOpenChange={bell.setOpen}
        title={bellText.title}
        description={bellText.description}
        showProBadge
        interest={bell.interest}
        restoreFocusTo={bell.restoreFocusTo}
      />
      <ComingSoon
        featureId="scout_extra_filter"
        surface="scout_add_filter"
        open={capOpen}
        onOpenChange={setCapOpen}
        title={capText.title}
        description={capText.description}
        showProBadge
      />
      <BlockingLoader active={isDeleting} label={t("deletingLabel")} />
    </PageContainer>
  )
}
