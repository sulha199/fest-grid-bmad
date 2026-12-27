"use client"

import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react"
import { useGetEventBySlugQuery, useGetInstagramEmbedBySlugQuery, useGetInstagramEmbedForEventQuery, useGetRelatedEventIdsQuery, useGetEventsQuery, useToggleFavoriteMutation, useSetCalendarAdditionsMutation, useResolveScheduleTimezoneMutation, useMeQuery, useGetMySettingsQuery, useGetMySubscriptionsQuery, useSubscribeToAccountMutation, useRemoveSubscriptionMutation, SoftDeleteAction } from "@/generated/graphql"
import { graphqlClient } from "@/lib/graphql-client"
import { useQueryClient } from "@tanstack/react-query"
import { useAuthSession } from "@/components/providers/auth-session-provider"
import { discoveryCardAnalytics, FROM_DISCOVERY } from "@/features/discovery/discovery-card-analytics"
import { useLoginPrompt } from "@/components/providers/login-prompt-provider"
import { useNotInterested } from "@/features/discovery/use-not-interested"
import { canReturnToList } from "@/features/discovery/can-return-to-list"
import { BottomBarSlot, EventActionPanel, EventActionsMenu, EventHeaderActions, EventActionPanelSkeleton, EventDetailView, PageContainer, getEventActionTimeState, getEventActionLiveEnd, getOpenRegistrationWindow, getRegistrationWindowStatus, RegistrationSheet, formatScheduleDateRange, useVisibleOnce, type EventDetailViewRelatedEvent, type EventDetailViewRelatedEventGroup } from "@festgrid/ui"
import { mapGraphQLEventToDetailViewProps, useEventDetailViewLabels, useEventActionPanelLabels, useRegistrationSheetLabels, useEventTiersSectionLabels, ResolvedInstagramEmbed } from "./mapper"
import { buildEventTiersSection, buildFromPriceText, todayIsoInZone, pickEventTierZone } from "./event-tiers-section"
import { buildEventSharePayload, shareEvent } from "./share-event"
import { useViewerTimezoneState } from "./use-viewer-timezone"
import { getRegisterButtonLabelKey, pickDirectionsPlace, resolveEventActions } from "@festgrid/domain/events"
import { buildLocationMapUrl, buildLocationSearchQuery } from "@festgrid/domain/geolocation"
import { useListNavigationForEvent } from "./navigation-hook"
import { useKeepViewHistory } from "@/features/history/use-keep-view-history"
import { useRecordEventView } from "@/features/history/use-record-event-view"
import { useRouter } from "@/i18n/navigation"
import { useSearchParams } from "next/navigation"
import { useTranslations, useLocale } from "next-intl"
import { usePostHog } from "@festgrid/analytics"
import { toast } from "sonner"
import { cn } from "@/lib/utils"
import { ChevronLeft, ChevronRight, EyeOff, Flag, Home, PencilLine } from "lucide-react"
import { EventPageHeader, MODAL_LOADING_REGION_CLASS, MODAL_SCROLL_REGION_CLASS, PAGE_BODY_TOP_PADDING_CLASS, PAGE_HEADER_ROW_CLASS, PAGE_HEADER_SCROLL_PADDING, PAGE_HEADER_SELECTOR, PAGE_NAV_BUTTON_CLASS, PAGE_ROUND_BUTTON_CLASS } from "./EventPageHeader"
import { CorrectionDialog } from "./correction-dialog"
import { ReportDialog } from "./report-dialog"
import { ModeratorSourcePostsPanel } from "@/features/moderation/moderator-source-posts-panel"
import { Carousel, CarouselContent, CarouselItem, CarouselPrevious, CarouselNext, type CarouselApi } from "@/components/ui/carousel"
import { EventPreviewCard } from "./event-preview-card"
import { RegistrationContacts } from "./RegistrationContacts"
import { CalendarExportSheet, type CalendarExportTarget } from "./CalendarExportSheet"
import { detectCalendarPlatform, type CalendarPlatform } from "@/lib/calendar/detectCalendarPlatform"
import { useRegisterOptions } from "./use-registration-contact-options"
import { buildDestinationCaution } from "./destination-caution"
import { getPlatformSlug } from "@festgrid/domain/scraper"
import { mapDaysOfWeekToDomain } from "@/lib/day-of-week-mapping"
import { ClientError } from "graphql-request"
import { useSubscriptionCapRefusal } from "@/features/subscriptions/use-subscription-cap-refusal"
import { readSubscriptionCapRefusal } from "@/features/subscriptions/subscription-cap-error"
import { SubscriptionCapDialog } from "@/features/subscriptions/SubscriptionCapDialog"
import { useSubscriptionCapAnnouncement } from "@/features/subscriptions/SubscriptionCapNoticeConnected"

// Story 3.19 (AC1-4) -- shared sanitized payload shape for both subscribe/unsubscribe toggle
// instances in this file. Deliberately local/un-exported (see Dev Notes' Gate 2/3 findings --
// no second consumer exists yet): every posthog.capture(...) call for these two event names is
// built from one of these two interfaces' named fields, never a spread of a larger
// account/coauthor/subscription object, which is what makes AC2's "even accidentally via a
// spread" guarantee hold at the type level.
type SubscriptionToggleAction = "subscribe" | "unsubscribe"
type SubscriptionToggleSource = "event_detail_source_account" | "event_detail_coauthor"
interface SubscriptionToggleSucceededPayload {
  action: SubscriptionToggleAction
  platform: string
  source: SubscriptionToggleSource
}
interface SubscriptionToggleFailedPayload extends SubscriptionToggleSucceededPayload {
  errorCode: string
}

// Story 3.19 (AC4) -- mirrors the established ClientError/extensions.code extraction pattern
// already used in subscribe-account-dialog.tsx/report-dialog.tsx/onboarding-subscribe-step.tsx.
// Falls back to the literal string "unknown" for any non-ClientError failure shape (e.g. a
// network-level failure with no GraphQL response), matching AppShellWrapper.tsx's existing
// identical fallback convention. Never returns the raw err.message.
function getSanitizedSubscriptionErrorCode(err: unknown): string {
  if (err instanceof ClientError) {
    return String(err.response?.errors?.[0]?.extensions?.code ?? "unknown")
  }
  return "unknown"
}

interface EventDetailWrapperProps {
  slug: string
  isModal?: boolean
}

// Story 12.5 -- "now" for the action panel, in whole minutes. The server snapshot is null, so server and client never disagree on
// the first render; the 60 s tick (its subscription) re-reads it so a bar does not stay wrong after a start or an end.
const NOW_TICK_MS = 60_000
// The page route's sticky header row lives in `EventPageHeader`. The side card sticks below it (row 3.5 rem + 1.5 rem gap).
// Next/Previous can mount the new page route before the old one unmounts, so the original padding is saved only by the first header in
// the document and restored only when no header is left (a plain save-and-restore would capture its own value and leave it behind).
// The headers are found in the DOM (by `PAGE_HEADER_SELECTOR`), so the state cannot drift from what is mounted.
let scrollPaddingBeforeHeaders = ""
const ASIDE_STICKY_OFFSET_CLASS = "lg:top-20"
const subscribeToNowTick = (onChange: () => void) => {
  const id = setInterval(onChange, NOW_TICK_MS)
  return () => clearInterval(id)
}
const getNowSnapshot = (): number | null => Math.floor(Date.now() / NOW_TICK_MS) * NOW_TICK_MS
const getServerNowSnapshot = (): number | null => null

export const EventDetailWrapper: React.FC<EventDetailWrapperProps> = ({ slug, isModal = false }) => {
  const router = useRouter()
  const searchParams = useSearchParams()
  // Story 15.7: `position` and `source` only when this page was opened from the Discovery list.
  const fromDiscovery = searchParams?.get("fromList") === FROM_DISCOVERY
  const queryClient = useQueryClient()
  const { session } = useAuthSession()
  const { requestLogin } = useLoginPrompt()
  const [liveMessage, setLiveMessage] = useState("")
  const [isCorrectionDialogOpen, setIsCorrectionDialogOpen] = useState(false)
  const [isReportDialogOpen, setIsReportDialogOpen] = useState(false)
  const [isHiddenAfterReport, setIsHiddenAfterReport] = useState(false)
  const [emblaApi, setEmblaApi] = useState<CarouselApi>()
  const [pendingCoauthorAccountId, setPendingCoauthorAccountId] = useState<string | null>(null)
  const [isCalendarDialogOpen, setIsCalendarDialogOpen] = useState(false)
  const calendarTriggerRef = useRef<HTMLButtonElement | null>(null)
  // The sheet of calendar choices that follows an add: which event and schedules, and what had focus when it opened.
  const [calendarExport, setCalendarExport] = useState<{ eventId: string; scheduleIds: string[]; platform: CalendarPlatform } | null>(null)
  const calendarExportOpenerRef = useRef<HTMLElement | null>(null)
  const savingCalendarIdsRef = useRef(new Set<string>())
  // Story 12.6: the sheet of registration options is mounted ONCE here (three panels, one visible), like the calendar dialog. Its open flag
  // holds the event id it was opened for, so it can never show another event's options; the opener is kept for the focus return.
  const [registrationSheetEventId, setRegistrationSheetEventId] = useState<string | null>(null)
  const registrationOpenerRef = useRef<HTMLButtonElement | null>(null)
  const nowMs = useSyncExternalStore(subscribeToNowTick, getNowSnapshot, getServerNowSnapshot)
  const viewerTimezone = useViewerTimezoneState()
  const posthog = usePostHog()
  const t = useTranslations("EventDetailsPage")
  const tNotInterested = useTranslations("NotInterested")
  // Story 15.8 AC 15: "Not interested" is offered to a signed-in user while the server switch is on (the same `getMySettings` read, one request per
  // user and key, as the Discovery list).
  const { markNotInterested } = useNotInterested()
  // One return to the list per page, however often the item is activated (review 2026-12-27: a second `back()` can leave the list or the site).
  const returnedToListRef = useRef(false)
  const mySettings = useGetMySettingsQuery(graphqlClient, undefined, { enabled: !!session })
  const labels = useEventDetailViewLabels()
  const panelLabels = useEventActionPanelLabels()
  const sheetLabels = useRegistrationSheetLabels()
  const tiersLabels = useEventTiersSectionLabels()
  // The page route's header row is sticky (h-14): keep a focused control from being hidden under it (WCAG 2.4.11), as AppShell does
  // for the bottom. Set while the page route is mounted and restored on unmount.
  useEffect(() => {
    if (isModal) return
    const root = document.documentElement
    // This header is already in the DOM when the effect runs, so another one means an overlapping mount.
    if (document.querySelectorAll(PAGE_HEADER_SELECTOR).length <= 1) scrollPaddingBeforeHeaders = root.style.scrollPaddingTop
    root.style.scrollPaddingTop = PAGE_HEADER_SCROLL_PADDING
    return () => {
      // The cleanup runs after this header left the DOM.
      if (document.querySelector(PAGE_HEADER_SELECTOR) === null) root.style.scrollPaddingTop = scrollPaddingBeforeHeaders
    }
  }, [isModal])
  // Previous and Next keep the modal's scroll region mounted: the next event starts at the top (review round 6).
  const modalScrollRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (isModal && modalScrollRef.current) modalScrollRef.current.scrollTop = 0
  }, [isModal, slug])
  const locale = useLocale()
  const tType = useTranslations("EventType")
  const tCategory = useTranslations("EventCategory")
  const tMeta = useTranslations("Metadata")

  const { data, isPending, error } = useGetEventBySlugQuery(
    graphqlClient,
    { slug }
  )

  // Story 11.25 (PB8, AC 9; AD-16 Rule 7) -- the Instagram embed is no longer on top of the page: it lives in the expanded primary
  // source row ("View poster"). Both embed queries wait for that first expand, so a page that is never expanded sends no embed request.
  // The slug is stored, not a boolean, so opening another event (Next/Previous) starts again without an effect.
  const [embedRequestedForSlug, setEmbedRequestedForSlug] = useState<string | null>(null)
  // The view is remounted collapsed on every slug change (`key={slug}`), so the request is forgotten with it: Next then Previous
  // (A, B, A) must not fetch for A while A's row is closed. Adjusted during render (no effect, no extra paint).
  const [lastSlug, setLastSlug] = useState(slug)
  if (lastSlug !== slug) {
    setLastSlug(slug)
    setEmbedRequestedForSlug(null)
  }
  const isEmbedRequested = embedRequestedForSlug === slug && lastSlug === slug

  // Story 3.7i (AC1, AD-16 Rule 7) -- the slug-based lookup. Cheap even for the overwhelmingly-common legacy-slug case: Story 3.7h's
  // `NOT_RESOLVABLE_FROM_SLUG` branch does no DB lookup/Meta call. Enabled only after the expand (Story 11.25).
  const { data: embedBySlugData, isLoading: isEmbedBySlugLoading } = useGetInstagramEmbedBySlugQuery(
    graphqlClient,
    { slug },
    { enabled: isEmbedRequested }
  )

  // Story 3.7i (AC3) -- legacy-hex-slug fallback. Fires only once we know both the event's
  // id (from the primary query) and that the slug-based lookup (Story 3.7h) could not
  // resolve it -- never fired for a platform-prefixed slug, where the AVAILABLE/UNAVAILABLE
  // result from embedBySlugData is already authoritative.
  const { data: embedForEventData, isLoading: isEmbedForEventLoading } = useGetInstagramEmbedForEventQuery(
    graphqlClient,
    { eventId: data?.eventBySlug?.id || "" },
    {
      enabled: isEmbedRequested && !!data?.eventBySlug?.id && embedBySlugData?.instagramEmbedBySlug?.status === 'NOT_RESOLVABLE_FROM_SLUG',
    }
  )

  // Story 3.6u (Task 6, AC6) — Related Events, lazy-loaded near viewport. `sentinelRef` is
  // attached to EventDetailView's own Related Events section wrapper (always rendered, even
  // with no data yet, per that component's own comment) so this fires once the section nears
  // the viewport; never gates the primary `useGetEventBySlugQuery` above (AD-16 Rule 7, like the embed queries above, which wait for
  // the visitor's expand and never gate anything).
  const { sentinelRef: relatedEventsSentinelRef, isVisible: isRelatedEventsSectionVisible } = useVisibleOnce()

  const relatedEventsSubjectEventId = data?.eventBySlug?.id || ""

  const { data: relatedEventIdsData, isPending: isRelatedEventIdsPending } = useGetRelatedEventIdsQuery(
    graphqlClient,
    { eventId: relatedEventsSubjectEventId },
    { enabled: isRelatedEventsSectionVisible && !!relatedEventsSubjectEventId }
  )

  const relatedEventIdGroups = useMemo(
    () => relatedEventIdsData?.relatedEventIds ?? [],
    [relatedEventIdsData]
  )

  // Flattened, deduplicated across every group -- a second step read reusing the existing
  // `Query.events({ filter: { id: { in: [...] } } })` DSL (AC6), not a new query/document.
  const allRelatedEventIds = useMemo(
    () => Array.from(new Set(relatedEventIdGroups.flatMap((group) => group.eventIds))),
    [relatedEventIdGroups]
  )

  const { data: relatedEventsListData, isPending: isRelatedEventsListPending } = useGetEventsQuery(
    graphqlClient,
    {
      limit: allRelatedEventIds.length,
      offset: 0,
      query: {
        operator: 'and',
        conditions: [{ field: 'id', operator: 'in', value: allRelatedEventIds }],
      },
    },
    { enabled: allRelatedEventIds.length > 0 }
  )

  const { data: meData } = useMeQuery(
    graphqlClient,
    undefined,
    {
      enabled: !!session,
    }
  )

  const { data: subscriptionsData, isPending: isSubscriptionsPending } = useGetMySubscriptionsQuery(
    graphqlClient,
    undefined,
    {
      // Story 1.6c (AC5, FIND-030) — narrowed from `!!session` alone: this query is only useful
      // when the event actually has a linked source account to subscribe to. Gating removes the
      // call entirely for the common case of an event with no linked account.
      // Story 0.i6g (AC11) — widened to also fire when the event has 1+ coauthors, so a
      // coauthor's subscription state is never silently stuck unresolved for an event with
      // coauthors but no single source account.
      enabled:
        !!session &&
        (!!data?.eventBySlug?.sourceSocialMediaAccountProfile ||
          (data?.eventBySlug?.coauthors?.length ?? 0) > 0),
    }
  )

  const isModerator = meData?.me?.role === "moderator"

  const { mutate: toggleFavorite } = useToggleFavoriteMutation(graphqlClient, {
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: ["getEventBySlug"] })
      const previousData = queryClient.getQueriesData({ queryKey: ["getEventBySlug"] })[0]?.[1]

      queryClient.setQueriesData({ queryKey: ["getEventBySlug"] }, (old: unknown) => {
        const typedOld = old as any
        if (!typedOld?.eventBySlug) return typedOld
        return {
          ...typedOld,
          eventBySlug: {
            ...typedOld.eventBySlug,
            isFavorited: !typedOld.eventBySlug.isFavorited,
          },
        }
      })

      return { previousData }
    },
    onError: (err, newTodo, context) => {
      if (context?.previousData) {
        queryClient.setQueriesData({ queryKey: ["getEventBySlug"] }, context.previousData)
      }
      setLiveMessage(t("favoriteErrorAnnouncement"))
    },
    onSuccess: (data, variables) => {
      if (!data?.toggleFavorite) {
        // Schema says this field is non-null, but a resolver/codegen mismatch could
        // still slip a null payload through with a 200 response. Throwing here (rather
        // than silently returning) routes this through the mutation's own onError
        // above -- rolling back the optimistic flip and announcing the failure -- via
        // TanStack Query's execute(), which calls onError for any error thrown out of
        // onSuccess (see @tanstack/query-core mutation.ts). setCalendarAdditions'
        // equivalent guard below doesn't need its own console.error: its caller,
        // handleAddToCalendar, already logs the propagated rejection in its catch.
        console.error("toggleFavorite mutation returned no data", { eventId: variables.eventId })
        throw new Error("toggleFavorite mutation returned no data")
      }
      const cached = queryClient.getQueriesData({ queryKey: ["getEventBySlug"] })[0]?.[1] as unknown
      const typedCached = cached as any
      posthog.capture(data.toggleFavorite.isFavorited ? "event_favorited" : "event_unfavorited", {
        eventId: variables.eventId,
        eventName: data.toggleFavorite.eventId ? typedCached?.eventBySlug?.eventName || "" : "",
        // Story 15.7: position and source, only when this page was opened from the Discovery list.
        ...discoveryCardAnalytics(String(variables.eventId), session, fromDiscovery),
      })
      setLiveMessage(data.toggleFavorite.isFavorited ? t("favoriteSuccessAnnouncement") : t("unfavoriteSuccessAnnouncement"))
      
      queryClient.setQueriesData({ queryKey: ["getEventBySlug"] }, (old: unknown) => {
        const typedOld = old as any
        if (!typedOld?.eventBySlug) return typedOld
        return {
          ...typedOld,
          eventBySlug: {
            ...typedOld.eventBySlug,
            isFavorited: data.toggleFavorite.isFavorited,
            favoriteCount: data.toggleFavorite.favoriteCount,
          },
        }
      })

      // Sync whichever list (feed/home/favorites) the user opened this detail view
      // from -- each list owns its own react-query cache entry, and none of them
      // are otherwise touched by this mutation.
      const patchListCache = (queryKeyPrefix: unknown[]) => {
        queryClient.setQueriesData({ queryKey: queryKeyPrefix }, (old: unknown) => {
          const typedOld = old as any
          if (!typedOld?.pages) return typedOld
          return {
            ...typedOld,
            pages: typedOld.pages.map((page: any) => {
              if (!page?.events?.items) return page
              return {
                ...page,
                events: {
                  ...page.events,
                  items: page.events.items.map((item: any) => {
                    if (item.id !== variables.eventId) return item
                    return { ...item, isFavorited: data.toggleFavorite.isFavorited, favoriteCount: data.toggleFavorite.favoriteCount }
                  }),
                },
              }
            }),
          }
        })
      }

      // `setQueriesData` matches by key PREFIX (no `exact: true` given), so the
      // ["events"] filter already reaches both home's ["events", {...}] queries
      // AND feed's ["events", "feed", {...}] queries in one call -- patching
      // ["events", "feed"] separately would double-apply the favoriteCount
      // delta to the feed cache.
      patchListCache(["events"])
      patchListCache(["favoriteEvents"])
      // Story 15.7: the pinned Discovery list's cached cards (pages shaped `page.events.items`, the `events` alias of `getDiscovery`).
      patchListCache(["discovery"])
    },
  })

  // One batched, idempotent mutation for every schedule changed in a single dialog confirm or
  // icon click (replaces one toggleCalendarAddition call per schedule: N auth checks + N
  // transactions on a max:1-connection Lambda). Atomic server-side, so there is no partial
  // success to reconcile: either every change applied (onSuccess) or none did (onError).
  const { mutateAsync: setCalendarAdditions } = useSetCalendarAdditionsMutation(graphqlClient, {
    onMutate: async (variables) => {
      await queryClient.cancelQueries({ queryKey: ["getEventBySlug"] })
      const previousData = queryClient.getQueriesData({ queryKey: ["getEventBySlug"] })[0]?.[1]
      // GraphQL list inputs are typed `T | T[]` (list coercion); handleAddToCalendar always sends an array.
      const sentChanges = Array.isArray(variables.changes) ? variables.changes : [variables.changes]
      const desired = new Map(sentChanges.map((c) => [String(c.scheduleId), c.isAddedToCalendar]))

      queryClient.setQueriesData({ queryKey: ["getEventBySlug"] }, (old: unknown) => {
        const typedOld = old as any
        if (!typedOld?.eventBySlug) return typedOld
        return {
          ...typedOld,
          eventBySlug: {
            ...typedOld.eventBySlug,
            schedules: (typedOld.eventBySlug.schedules || []).map((s: any) =>
              desired.has(s.id) ? { ...s, isAddedToCalendar: desired.get(s.id) } : s
            ),
          },
        }
      })

      return { previousData }
    },
    onError: (err, variables, context) => {
      if (context?.previousData) {
        queryClient.setQueriesData({ queryKey: ["getEventBySlug"] }, context.previousData)
      }
      setLiveMessage(t("calendarErrorAnnouncement"))
    },
    onSuccess: (data, variables) => {
      if (!data?.setCalendarAdditions) {
        // Same reasoning as toggleFavorite's guard above: throw so this routes through
        // onError (rollback + announcement) and so the rejection propagates out of
        // mutateAsync, which handleAddToCalendar and the dialog's awaited onConfirm depend on
        // to know the change actually failed (no success toast, dialog stays open).
        throw new Error("setCalendarAdditions mutation returned no data")
      }
      const confirmed = new Map(data.setCalendarAdditions.map((r) => [r.scheduleId, r.isAddedToCalendar]))
      queryClient.setQueriesData({ queryKey: ["getEventBySlug"] }, (old: unknown) => {
        const typedOld = old as any
        if (!typedOld?.eventBySlug) return typedOld
        return {
          ...typedOld,
          eventBySlug: {
            ...typedOld.eventBySlug,
            schedules: (typedOld.eventBySlug.schedules || []).map((s: any) =>
              confirmed.has(s.id) ? { ...s, isAddedToCalendar: confirmed.get(s.id) } : s
            ),
          },
        }
      })

      data.setCalendarAdditions.forEach((result) => {
        posthog.capture(result.isAddedToCalendar ? "event_added_to_calendar" : "event_removed_from_calendar", {
          eventId: variables.eventId,
          scheduleId: result.scheduleId,
          // Story 15.7 AC 11 names added-to-calendar only (not removed): position and source when opened from Discovery.
          ...(result.isAddedToCalendar ? discoveryCardAnalytics(String(variables.eventId), session, fromDiscovery) : {}),
        })
      })
    },
  })

  const { mutate: resolveScheduleTimezone } = useResolveScheduleTimezoneMutation(graphqlClient, {
    onMutate: async (variables) => {
      await queryClient.cancelQueries({ queryKey: ["getEventBySlug"] })
      const previousData = queryClient.getQueriesData({ queryKey: ["getEventBySlug"] })[0]?.[1]

      queryClient.setQueriesData({ queryKey: ["getEventBySlug"] }, (old: unknown) => {
        const typedOld = old as any
        if (!typedOld?.eventBySlug) return typedOld
        return {
          ...typedOld,
          eventBySlug: {
            ...typedOld.eventBySlug,
            schedules: (typedOld.eventBySlug.schedules || []).map((s: any) => {
              if (s.id === variables.scheduleId) {
                return { ...s, timezone: variables.timezone, timezoneStatus: 'RESOLVED' }
              }
              return s
            }),
          },
        }
      })

      return { previousData }
    },
    onError: (err, variables, context) => {
      if (context?.previousData) {
        queryClient.setQueriesData({ queryKey: ["getEventBySlug"] }, context.previousData)
      }
      setLiveMessage(t("timezoneSubmitErrorAnnouncement"))
    },
    onSuccess: () => {
      setLiveMessage(t("timezoneSubmitSuccessAnnouncement"))
    },
  })

  // Story 10.3a: a subscribe refused with SUBSCRIPTION_CAP_REACHED opens a small dialog with the cap notice instead of the
  // generic failure message; the toggle stays "not subscribed" (nothing optimistic to roll back, confirm-then-refetch).
  const { state: capState, show: showCapRefusal, clear: clearCapRefusal } = useSubscriptionCapRefusal()
  const capAnnouncement = useSubscriptionCapAnnouncement()
  const announceSubscribeFailure = (err: unknown, ctx: Parameters<typeof showCapRefusal>[1]) => {
    const refusal = showCapRefusal(err, ctx) ? readSubscriptionCapRefusal(err) : null
    setLiveMessage(refusal ? capAnnouncement(refusal) : t("subscribeErrorAnnouncement"))
  }

  const { mutate: subscribeToAccount, isPending: isSubscribingToAccount } = useSubscribeToAccountMutation(graphqlClient, {
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ["getMySubscriptions"] })
      setLiveMessage(t("subscribeSuccessAnnouncement"))
      const payload: SubscriptionToggleSucceededPayload = {
        action: "subscribe",
        platform: variables.input.platform,
        source: "event_detail_source_account",
      }
      posthog.capture("subscription_toggle_succeeded", payload)
    },
    onError: (err, variables) => {
      announceSubscribeFailure(err, { surface: "event_detail_source", accountId: variables.input.accountId, username: variables.input.username })
      const payload: SubscriptionToggleFailedPayload = {
        action: "subscribe",
        platform: variables.input.platform,
        source: "event_detail_source_account",
        errorCode: getSanitizedSubscriptionErrorCode(err),
      }
      posthog.capture("subscription_toggle_failed", payload)
    }
  })

  const { mutate: unsubscribeFromAccount, isPending: isUnsubscribingFromAccount } = useRemoveSubscriptionMutation(graphqlClient, {
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["getMySubscriptions"] })
      setLiveMessage(t("unsubscribeSuccessAnnouncement"))
      const payload: SubscriptionToggleSucceededPayload = {
        action: "unsubscribe",
        platform: data?.eventBySlug?.sourceSocialMediaAccountProfile?.platform ?? "",
        source: "event_detail_source_account",
      }
      posthog.capture("subscription_toggle_succeeded", payload)
    },
    onError: (err) => {
      setLiveMessage(t("unsubscribeErrorAnnouncement"))
      const payload: SubscriptionToggleFailedPayload = {
        action: "unsubscribe",
        platform: data?.eventBySlug?.sourceSocialMediaAccountProfile?.platform ?? "",
        source: "event_detail_source_account",
        errorCode: getSanitizedSubscriptionErrorCode(err),
      }
      posthog.capture("subscription_toggle_failed", payload)
    }
  })

  // Story 0.i6g (AC5, AC6, AC8, AC9) — a second, distinct mutation pair for coauthor toggles.
  // Deliberately does not touch/reuse subscribeToAccount/unsubscribeFromAccount above, to keep
  // that already-shipped, already-tested single-source-account code path completely unchanged.
  // Confirm-then-refetch only (no onMutate optimistic flip). Story 3.19 (AC1, AC6) adds the
  // sanitized subscription_toggle_succeeded/failed analytics this pair previously emitted none of.
  const { mutate: subscribeToCoauthor } = useSubscribeToAccountMutation(graphqlClient, {
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ["getMySubscriptions"] })
      setLiveMessage(t("subscribeSuccessAnnouncement"))
      const payload: SubscriptionToggleSucceededPayload = {
        action: "subscribe",
        platform: variables.input.platform,
        source: "event_detail_coauthor",
      }
      posthog.capture("subscription_toggle_succeeded", payload)
    },
    onError: (err, variables) => {
      announceSubscribeFailure(err, { surface: "event_detail_coauthor", accountId: variables.input.accountId, username: variables.input.username })
      const payload: SubscriptionToggleFailedPayload = {
        action: "subscribe",
        // From this mutation's own variables, not shared pending state: another coauthor toggle
        // may be in flight and would otherwise overwrite pendingCoauthorAccountId (AC6).
        platform: variables.input.platform,
        source: "event_detail_coauthor",
        errorCode: getSanitizedSubscriptionErrorCode(err),
      }
      posthog.capture("subscription_toggle_failed", payload)
    },
    onSettled: () => {
      setPendingCoauthorAccountId(null)
    },
  })

  // The remove mutation's variables carry only the subscription id; resolve the platform from it
  // (not from shared pending state, which a second in-flight coauthor toggle can overwrite).
  const platformForSubscriptionId = (id: string | number) => {
    const subscription = subscriptionsData?.mySubscriptions?.find((s) => String(s.id) === String(id))
    if (!subscription) return ""
    return (
      data?.eventBySlug?.coauthors?.find((c) => c.accountId === subscription.account.accountId)?.platform ??
      subscription.account.platform ??
      ""
    )
  }

  const { mutate: unsubscribeFromCoauthor } = useRemoveSubscriptionMutation(graphqlClient, {
    onSuccess: (_data, variables) => {
      const platform = platformForSubscriptionId(variables.id)
      queryClient.invalidateQueries({ queryKey: ["getMySubscriptions"] })
      setLiveMessage(t("unsubscribeSuccessAnnouncement"))
      const payload: SubscriptionToggleSucceededPayload = {
        action: "unsubscribe",
        platform,
        source: "event_detail_coauthor",
      }
      posthog.capture("subscription_toggle_succeeded", payload)
    },
    onError: (err, variables) => {
      setLiveMessage(t("unsubscribeErrorAnnouncement"))
      const payload: SubscriptionToggleFailedPayload = {
        action: "unsubscribe",
        platform: platformForSubscriptionId(variables.id),
        source: "event_detail_coauthor",
        errorCode: getSanitizedSubscriptionErrorCode(err),
      }
      posthog.capture("subscription_toggle_failed", payload)
    },
    onSettled: () => {
      setPendingCoauthorAccountId(null)
    },
  })

  const handleSubscribeToCoauthor = (accountId: string) => {
    const coauthor = data?.eventBySlug?.coauthors?.find((c) => c.accountId === accountId)
    if (!coauthor?.platform || !coauthor.accountId || !coauthor.username || !coauthor.displayName) return
    setPendingCoauthorAccountId(accountId)
    subscribeToCoauthor({
      input: {
        platform: coauthor.platform,
        accountId: coauthor.accountId,
        username: coauthor.username,
        displayName: coauthor.displayName,
      },
    })
  }

  const handleUnsubscribeFromCoauthor = (accountId: string) => {
    const matched = subscriptionsData?.mySubscriptions?.find((s) => s.account.accountId === accountId)
    if (!matched?.id) return
    setPendingCoauthorAccountId(accountId)
    unsubscribeFromCoauthor({ id: matched.id, action: SoftDeleteAction.Delete })
  }

  const handleSubscribeToAccount = () => {
    if (!data?.eventBySlug?.sourceSocialMediaAccountProfile) return
    const { platform, accountId, username, displayName } = data.eventBySlug.sourceSocialMediaAccountProfile
    if (!platform || !accountId || !username || !displayName) return
    subscribeToAccount({
      input: { platform, accountId, username, displayName }
    })
  }

  const handleUnsubscribeFromAccount = () => {
    if (!matchedSubscription?.id) return
    unsubscribeFromAccount({ id: matchedSubscription.id, action: SoftDeleteAction.Delete })
  }

  const matchedSubscription = subscriptionsData?.mySubscriptions?.find(
    s => s.account.accountId === data?.eventBySlug?.sourceSocialMediaAccountProfile?.accountId
  )
  const isSubscribedToAccount = !!matchedSubscription
  const isSubscriptionStatusLoading = !!session && isSubscriptionsPending

  const eventId = data?.eventBySlug?.id || ""
  const nav = useListNavigationForEvent(eventId, isModal)

  // Story 15.3 (AC 12, 13): record the opening for the viewed-history page. Nothing is sent signed out or until the keep switch is known to be on.
  const keepViewHistory = useKeepViewHistory()
  useRecordEventView({ eventId, enabled: !!session && keepViewHistory === true })

  // Story 3.7i (AC1, AC3, AC4) -- merge the two/three-hook embed result into the one
  // resolved shape mapGraphQLEventToDetailViewProps needs. A network error on either embed
  // hook, or both hooks still pending, leaves this `null` -- AC4's safe default, never a
  // crash or a guessed value.
  const embedBySlugStatus = embedBySlugData?.instagramEmbedBySlug?.status
  const resolvedInstagramEmbed: ResolvedInstagramEmbed | null =
    embedBySlugStatus === 'AVAILABLE' || embedBySlugStatus === 'UNAVAILABLE'
      ? {
          status: embedBySlugStatus,
          html: embedBySlugData!.instagramEmbedBySlug.html,
          durableImageUrl: embedBySlugData!.instagramEmbedBySlug.durableImageUrl,
        }
      : embedBySlugStatus === 'NOT_RESOLVABLE_FROM_SLUG' && embedForEventData?.event?.instagramEmbed
        ? {
            status: embedForEventData.event.instagramEmbed.status,
            html: embedForEventData.event.instagramEmbed.html,
            durableImageUrl: embedForEventData.event.instagramEmbed.durableImageUrl,
          }
        : null

  // mapGraphQLEventToDetailViewProps is a pure mapping of GraphQL data to view props (schedules
  // array, labels, etc.) — memoized so it only recomputes when its own inputs change, not on
  // every re-render (dialog open/close, liveMessage updates). Declared here (above this
  // component's early returns for the hidden/not-found views) rather than next to its usage,
  // since a hook called after a conditional `return` would violate the Rules of Hooks. FIND-031.
  const mappedEventDetailProps = useMemo(
    () =>
      data?.eventBySlug
        ? mapGraphQLEventToDetailViewProps(
            data.eventBySlug,
            labels,
            locale,
            tType,
            tCategory,
            resolvedInstagramEmbed,
            subscriptionsData?.mySubscriptions,
            pendingCoauthorAccountId
          )
        : null,
    [
      data?.eventBySlug,
      labels,
      locale,
      tType,
      tCategory,
      resolvedInstagramEmbed,
      subscriptionsData?.mySubscriptions,
      pendingCoauthorAccountId,
    ]
  )

  // Story 12.5a: the Register call to action. The one registration read starts after hydration for the loaded event (the contact section
  // shares its request) and never carries another event's option across Next and Previous (see `useRegisterOptions`). An error is
  // "no option": the bar works as before. Declared above the early returns (Rules of Hooks).
  const registerRead = useRegisterOptions(eventId, locale === "en" ? "en" : "id")
  // Story 12.6: the sheet closes by itself when the event changes (Next, Previous, a swipe), and when the options drop below two.
  const registerOptionCount = registerRead.data?.length ?? 0
  useEffect(() => {
    setRegistrationSheetEventId(null)
  }, [eventId])
  useEffect(() => {
    if (registerOptionCount < 2) setRegistrationSheetEventId(null)
  }, [registerOptionCount])

  // Story 0.38 (AC1, AC2) — register the dedicated, locale-scoped Instagram
  // embed.js caching service worker. Deliberately NOT
  // `apps/web/public/firebase-messaging-sw.js` (stays root-scoped, unrelated
  // FCM push delivery) and NOT `apps/web/public/embed.js` (this project's own
  // same-origin widget-embedding script, Epic 6). Firing once per locale
  // actually visited (not eagerly for both locales) is a deliberate
  // implementation choice — see AC2.
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return
    navigator.serviceWorker
      .register("/instagram-embed-cache-sw.js", { scope: `/${locale}/events/` })
      .catch((err) => {
        console.error("Failed to register instagram-embed-cache-sw.js", err)
      })
  }, [locale])

  // Fire analytics exactly once when details view is successfully opened with populated event data
  useEffect(() => {
    if (data?.eventBySlug) {
      posthog.capture("event_details_viewed", {
        eventId: data.eventBySlug.id,
        eventName: data.eventBySlug.eventName,
      })
    }
  }, [data?.eventBySlug, posthog])

  const handleNext = async () => {
    const target = await nav.requestNext()
    if (target?.item) {
      const paramsStr = searchParams.toString()
      router.replace(`/events/${target.item.slug}${paramsStr ? `?${paramsStr}` : ""}`)
    }
  }

  const handlePrevious = () => {
    if (nav.previous.target?.item) {
      const paramsStr = searchParams.toString()
      router.replace(`/events/${nav.previous.target.item.slug}${paramsStr ? `?${paramsStr}` : ""}`)
    }
  }

  const previousSlug = nav.previous.target?.item.slug
  const nextSlug = nav.next.target?.item.slug

  // Warm the RSC payload for both known adjacent targets as soon as they're
  // known, so a committed Next/Previous navigation resolves faster. On the
  // full-page route (no sibling loading.tsx there) this can warm the full
  // dynamic payload, including generateMetadata's own server-side fetch
  // (AC12). It does NOT do the same for the modal route — Next.js only
  // prefetches "down to and including loading.js" for a dynamic segment, so a
  // route WITH a loading.tsx never gets its actual dynamic content prefetched
  // this way. The modal route's RouteLoader flash on Next/Previous is instead
  // fixed by not having a loading.tsx there at all (removed — see
  // project-context.md's Route-Level Suspense Fallback rule addendum): that
  // file could only ever be reached via an in-app transition, never a genuine
  // cold/direct-URL open (interception never applies to those), so removing
  // it just lets Next.js's default "keep old content mounted during
  // transition" behavior take over instead of flashing a fallback.
  useEffect(() => {
    const paramsStr = searchParams.toString()
    const suffix = paramsStr ? `?${paramsStr}` : ""
    if (previousSlug) {
      router.prefetch(`/events/${previousSlug}${suffix}`)
    }
    if (nextSlug) {
      router.prefetch(`/events/${nextSlug}${suffix}`)
    }
  }, [router, searchParams, previousSlug, nextSlug])

  // The previous-peek CarouselItem only renders when a previous target exists, so
  // "current" sits at index 0 or 1 depending on whether that slide is present.
  const currentSlideIndex = nav.previous.disabled ? 0 : 1
  const currentSlideIndexRef = useRef(currentSlideIndex)
  currentSlideIndexRef.current = currentSlideIndex

  // handleNext/handlePrevious are redefined every render (not memoized), but the
  // swipe-commit listener below only subscribes to Embla once (see its own
  // [emblaApi]-only deps). Refs keep it calling the latest versions instead of a
  // stale closure — handlePrevious in particular reads nav.previous.target as a
  // plain synchronous snapshot (unlike handleNext's ref-backed nav.requestNext()),
  // so a stale closure would silently never navigate backward.
  const handleNextRef = useRef(handleNext)
  handleNextRef.current = handleNext
  const handlePreviousRef = useRef(handlePrevious)
  handlePreviousRef.current = handlePrevious

  // Snap back to the current slide (no animation) whenever the underlying event
  // changes or the window reshapes (previous/next availability changes) — this is
  // what returns the carousel to center after a committed swipe or button click.
  useEffect(() => {
    if (!emblaApi) return
    emblaApi.scrollTo(currentSlideIndex, true)
  }, [emblaApi, eventId, currentSlideIndex, nav.hasListContext])

  // Swipe-commit: Embla fires "select" once a drag crosses the snap threshold.
  // This is purely an alternate trigger for the same handleNext/handlePrevious
  // already wired to the arrow buttons — no separate navigation logic here.
  useEffect(() => {
    if (!emblaApi) return
    const onSelect = () => {
      const selected = emblaApi.selectedScrollSnap()
      if (selected === currentSlideIndexRef.current) return
      if (selected > currentSlideIndexRef.current) {
        handleNextRef.current()
      } else {
        handlePreviousRef.current()
      }
    }
    emblaApi.on("select", onSelect)
    return () => {
      emblaApi.off("select", onSelect)
    }
  }, [emblaApi])

  // The hidden and not-found cards (below) sit in the modal's scroll region too: the dialog has no padding of its own (layout fix L11).
  const inModalRegion = (node: React.ReactElement) => (isModal ? <div className={MODAL_LOADING_REGION_CLASS}>{node}</div> : node)

  // Hidden After Report / Hidden For Current User view
  const isHidden = (data?.eventBySlug?.isHiddenForCurrentUser === true && !isModerator) || isHiddenAfterReport
  if (!isPending && !error && data?.eventBySlug && isHidden) {
    return inModalRegion(
      <div className="flex flex-col items-center justify-center p-12 text-center bg-background rounded-lg border border-gray-200 dark:border-gray-800 max-w-md mx-auto my-8 space-y-4">
        <h2 className="text-2xl font-bold text-foreground">{t("hiddenAfterReportTitle")}</h2>
        <p className="text-muted-foreground">{t("hiddenAfterReportBody")}</p>
        <button
          onClick={() => router.push("/")}
          className="flex items-center gap-2 px-4 py-2 bg-primary text-primary-foreground font-medium rounded-lg hover:bg-primary/95 transition-colors text-sm"
        >
          <Home className="w-4 h-4" />
          {t("backToHome")}
        </button>
      </div>
    )
  }

  // Not Found view
  if (!isPending && !error && !data?.eventBySlug) {
    return inModalRegion(
      <div className="flex flex-col items-center justify-center p-12 text-center bg-background rounded-lg border border-gray-200 dark:border-gray-800 max-w-md mx-auto my-8 space-y-4">
        <h2 className="text-2xl font-bold text-foreground">{t("notFoundTitle")}</h2>
        <p className="text-muted-foreground">{t("notFoundBody")}</p>
        <button
          onClick={() => router.push("/")}
          className="flex items-center gap-2 px-4 py-2 bg-primary text-primary-foreground font-medium rounded-lg hover:bg-primary/95 transition-colors text-sm"
        >
          <Home className="w-4 h-4" />
          {t("backToHome")}
        </button>
      </div>
    )
  }

  // ---- Story 12.5: the action panel (bar, side card, modal footer, ended-event row) -----------------------------------------
  const detailSchedules = mappedEventDetailProps?.schedules ?? []
  const timeState =
    mappedEventDetailProps && nowMs !== null && viewerTimezone.settled
      ? getEventActionTimeState(detailSchedules, new Date(nowMs), viewerTimezone.timezone)
      : null
  const directionsPlace = mappedEventDetailProps
    ? pickDirectionsPlace({
        location: mappedEventDetailProps.location,
        locationKeywords: mappedEventDetailProps.locationKeywords,
        schedules: detailSchedules,
      })
    : null
  const directionsHref = directionsPlace
    ? buildLocationMapUrl(buildLocationSearchQuery({ keywords: directionsPlace.keywords, name: directionsPlace.name }) || directionsPlace.name)
    : null
  const registerOptions = registerRead.data ?? []
  const registerPrimary = registerOptions[0] ?? null
  const panelActions = timeState
    ? resolveEventActions({ timeState, hasPlace: directionsHref !== null, canAddToCalendar: detailSchedules.some((s) => s.datePrecision !== "month"), hasRegisterOption: registerPrimary !== null })
    : null
  // "Loading": the event query is pending, or the event is here but `now` or the viewer zone is not settled yet. An error is neither.
  const isPanelLoading = !error && (isPending || (!!mappedEventDetailProps && panelActions === null))
  const isEndedEvent = !!panelActions && !panelActions.stickyBar
  const showAside = !isModal && !error

  // Opens a dialog that needs a session: at once when signed in, else after the sign-in popup succeeds (closing it changes nothing).
  const openAfterSignIn = (open: () => void) => {
    if (session) {
      open()
      return
    }
    void requestLogin().then((signedIn) => {
      if (signedIn) open()
    })
  }

  const handleFavoriteToggle = () => {
    // A toggle: sign in only. The signed-out page does not know whether it is already a favorite, so the visitor presses again.
    if (!session) {
      void requestLogin()
      return
    }
    if (eventId) {
      toggleFavorite({ eventId })
    }
  }

  const handleCalendarOpen = (trigger: HTMLButtonElement) => {
    // Focus returns to the control that opened the dialog: the bar, the card and the footer share this one dialog, and only the
    // visible one can be clicked (the others are display:none).
    calendarTriggerRef.current = trigger
    openAfterSignIn(() => setIsCalendarDialogOpen(true))
  }

  const handleOpenRegistrationSheet = (trigger: HTMLButtonElement) => {
    registrationOpenerRef.current = trigger
    setRegistrationSheetEventId(eventId)
  }

  const isVisibleElement = (el: HTMLElement | null): el is HTMLElement => !!el && el.isConnected && el.getClientRects().length > 0

  // The fallback of a closing sheet: this event's own heading, never <body> and never a heading of the page behind the popup.
  const focusPageHeading = (options?: FocusOptions) => {
    const scope: ParentNode = modalScrollRef.current ?? document.querySelector("main") ?? document
    const heading = scope.querySelector<HTMLElement>("h1")
    if (heading) {
      const hadTabIndex = heading.hasAttribute("tabindex")
      if (!hadTabIndex) {
        heading.tabIndex = -1
        heading.addEventListener("blur", () => heading.removeAttribute("tabindex"), { once: true })
      }
      heading.focus(options)
    }
  }

  // Focus returns to the control that opened the sheet when it is still on screen; the bar and the side card swap at `lg`, so a hidden opener
  // hands focus to the visible sibling, then to the page heading, never to <body> (Safari does not focus a button on click).
  const handleRegistrationSheetCloseAutoFocus = (event: Event) => {
    event.preventDefault()
    const opener = registrationOpenerRef.current
    if (isVisibleElement(opener)) {
      opener.focus()
      return
    }
    // Only this event's own buttons (they carry its id), and only its own heading (the popup's scrolling region, else the page's <main>): a
    // trigger or an h1 of the page BEHIND the popup, or of another mounted wrapper, is never a focus target (review 2026-12-24).
    const sibling = Array.from(document.querySelectorAll<HTMLElement>("[data-registration-options-trigger]")).find((el) => el.getAttribute("data-registration-options-trigger") === eventId && isVisibleElement(el))
    if (sibling) {
      sibling.focus()
      return
    }
    focusPageHeading()
  }

  const handleCalendarExportCloseAutoFocus = (event: Event) => {
    event.preventDefault()
    const opener = calendarExportOpenerRef.current
    if (isVisibleElement(opener)) {
      opener.focus()
      return
    }
    focusPageHeading({ preventScroll: true })
  }

  const openCalendarExport = (scheduleIds: string[]) => {
    const focused = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null
    calendarExportOpenerRef.current = isCalendarDialogOpen ? calendarTriggerRef.current : focused
    // The choices replace the selection dialog: two modals are never stacked.
    setIsCalendarDialogOpen(false)
    setCalendarExport({ eventId, scheduleIds, platform: detectCalendarPlatform(navigator.userAgent, navigator.maxTouchPoints) })
  }

  // Pressing a calendar choice is what adds the schedule to the visitor's calendar. The link itself is followed by the
  // browser; the save runs beside it.
  const handleCalendarExportSelect = async (target: CalendarExportTarget, scheduleIds: string[]) => {
    posthog.capture("calendar_export_selected", { eventId, scheduleIds, target })
    if (target === "apple" || target === "file") posthog.capture("calendar_ics_downloaded", { eventId, scheduleIds })

    // Already added, or being saved by an earlier press: a second choice for the same schedule records nothing more.
    const changes = (data?.eventBySlug?.schedules || [])
      .filter((s) => scheduleIds.includes(s.id) && !s.isAddedToCalendar && !savingCalendarIdsRef.current.has(s.id))
      .map((s) => ({ scheduleId: s.id, isAddedToCalendar: true }))
    if (changes.length === 0) return
    if (!session) {
      void requestLogin()
      return
    }

    changes.forEach((c) => savingCalendarIdsRef.current.add(c.scheduleId))
    try {
      await setCalendarAdditions({ eventId, changes })
      // At the top: at the bottom it would cover the choices on a phone.
      toast.success(t("addToCalendarSuccessAnnouncement"), { position: "top-center" })
    } catch {
      console.error("Failed to update calendar additions", { scheduleIds: changes.map((c) => c.scheduleId) })
      toast.error(t("calendarErrorAnnouncement"))
    } finally {
      changes.forEach((c) => savingCalendarIdsRef.current.delete(c.scheduleId))
    }
  }

  const handleShare = async () => {
    const event = data?.eventBySlug
    if (!event) return
    const payload = buildEventSharePayload({ origin: window.location.origin, locale, slug: event.slug, title: event.eventName })
    const outcome = await shareEvent(payload, {
      share: typeof navigator.share === "function" ? (d) => navigator.share(d) : undefined,
      writeText: navigator.clipboard?.writeText ? (text) => navigator.clipboard.writeText(text) : undefined,
    })
    if (outcome === "native" || outcome === "copy") {
      posthog.capture("event_shared", { eventId: event.id, method: outcome })
      if (outcome === "copy") setLiveMessage(t("shareCopiedAnnouncement"))
    } else if (outcome === "error") {
      setLiveMessage(t("shareErrorAnnouncement"))
    }
  }

  // Layout fix L3 (AC 18): the LIVE status line, phone bar only; no line for any other state. Plain text. With Register as the primary it is the fallback of the status block (Story 12.5a).
  const liveEnd = timeState === "LIVE" && nowMs !== null ? getEventActionLiveEnd(detailSchedules, new Date(nowMs), viewerTimezone.timezone) : null
  const statusLine = timeState === "LIVE"
    ? liveEnd?.endDate
      ? t("liveStatusUntil", {
          date: new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${liveEnd.endDate}T12:00:00Z`)),
        })
      : t("liveStatusNow")
    : null

  // Story 12.5a: the registration window that is running now (the chip and the bar's status text come from the same helper). Not settled
  // (no clock or zone yet) means no window, as for `timeState`.
  const registrationWindow =
    mappedEventDetailProps && nowMs !== null && viewerTimezone.settled
      ? getOpenRegistrationWindow(detailSchedules, new Date(nowMs), viewerTimezone.timezone)
      : null
  const formatStatusDate = (date: string) => new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`))
  const windowStatus =
    mappedEventDetailProps && nowMs !== null && viewerTimezone.settled
      ? getRegistrationWindowStatus(detailSchedules, new Date(nowMs), viewerTimezone.timezone)
      : { status: "UNKNOWN" as const }
  const registrationChip = registrationWindow && timeState !== "ENDED" ? { label: t("registrationChipLabel") } : null
  const registerStatus = registrationWindow
    ? {
        caption: t("registrationStatusCaption"),
        text: registrationWindow.endDate ? t("registrationStatusOpenUntil", { date: formatStatusDate(registrationWindow.endDate) }) : t("registrationStatusOpen"),
      }
    : statusLine
      ? { caption: null, text: statusLine }
      : null
  const registration = registerPrimary
    ? {
        optionCount: registerOptions.length,
        optionsButtonLabel: t("registrationChooseButton", { count: registerOptions.length }),
        optionId: registerPrimary.optionId,
        buttonLabel: t(getRegisterButtonLabelKey(data?.eventBySlug?.types)),
        hostText: registerPrimary.host ? t("registerDestinationText", { host: registerPrimary.host }) : null,
        caution: buildDestinationCaution(registerPrimary.kind, registerPrimary.host, (key: "destinationCautionText", values: { host: string }) => t(key, values)),
        lowConfidence: registerPrimary.lowConfidence
          ? { markText: t("registerLowConfidenceMark"), postHref: data?.eventBySlug?.originalPostUrl ?? null, postLinkLabel: t("viewOriginalPostLabel") }
          : null,
        status: registerStatus,
      }
    : null
  // Pending: the event is here but its options are not (a new event after Next or Previous is pending again, never the old option).
  const registrationPending = !!mappedEventDetailProps && registerRead.isPending

  // Story 12.6 Part B (owner gate 2026-12-24): the "Harga" section and the "from" line. The API's `fromPrice` is shown as served, never recomputed;
  // "ended" is read in the event's own zone (the API's rule for `fromPrice`), else the viewer's. The section waits until the clock and the zone
  // are known, so its rows never re-sort after first paint.
  const servedFromPrice = data?.eventBySlug?.fromPrice ?? null
  const fromPriceFormat = (price: string) => t("priceFromText", { price })
  const fromPriceText = buildFromPriceText(servedFromPrice, locale, fromPriceFormat)
  const tiersToday =
    nowMs !== null && viewerTimezone.settled
      ? todayIsoInZone(nowMs, pickEventTierZone(data?.eventBySlug?.schedules) ?? viewerTimezone.timezone)
      : null
  const tiersSection =
    tiersToday === null ? null : buildEventTiersSection(data?.eventBySlug?.eventTiers, servedFromPrice, tiersToday, locale, tiersLabels, fromPriceFormat)

  // Story 12.6: rows of the sheet. The window chip is the event's and the same on every row; a closed event dims every row and keeps every
  // link (owner answer 2026-12-23). The sheet never opens while the options are pending and shows only this event's options.
  const sheetClosed = windowStatus.status === "CLOSED"
  const sheetChip =
    windowStatus.status === "OPEN"
      ? { tone: "open" as const, text: windowStatus.endDate ? t("registrationOptionUntilChip", { date: formatStatusDate(windowStatus.endDate) }) : t("registrationOptionOpenChip") }
      : sheetClosed
        ? { tone: "closed" as const, text: t("registrationOptionClosedChip") }
        : null
  const sheetRows = registerOptions.map((option, index) => ({
    optionId: option.optionId,
    title: option.title ?? t("registrationOptionFallbackTitle", { n: index + 1 }),
    chip: sheetChip,
    hostText: option.host ? t("registerDestinationText", { host: option.host }) : null,
    caution: buildDestinationCaution(option.kind, option.host, (key: "destinationCautionText", values: { host: string }) => t(key, values)),
    lowConfidence: option.lowConfidence
      ? { markText: t("registerLowConfidenceMark"), postHref: data?.eventBySlug?.originalPostUrl ?? null, postLinkLabel: t("viewOriginalPostLabel") }
      : null,
    closed: sheetClosed,
    closedText: t("registrationOptionClosedText"),
    actionLabel: sheetClosed ? t("registrationOptionClosedAction") : t("registrationOptionAction"),
    linkOpensNewTabLabel: panelLabels.linkOpensNewTabLabel,
  }))
  // A guard that turns false (the event ends on the clock tick, or the read goes pending) clears the stored id, so the sheet never reopens
  // by itself when the guard turns true again. Set during render (the stored id is this component's own state): `timeState` is only known
  // below the early returns, where an effect cannot be declared (Rules of Hooks).
  if (registrationSheetEventId !== null && (registrationPending || timeState === "ENDED")) setRegistrationSheetEventId(null)
  const sheetOpen =
    registrationSheetEventId !== null && registrationSheetEventId === eventId && !registrationPending && sheetRows.length >= 2 && timeState !== "ENDED"
  const registrationSheet = (
    <RegistrationSheet
      open={sheetOpen}
      onOpenChange={(next) => {
        if (!next) setRegistrationSheetEventId(null)
      }}
      onCloseAutoFocus={handleRegistrationSheetCloseAutoFocus}
      loading={registrationPending}
      fromPriceText={fromPriceText}
      rows={sheetRows}
      labels={sheetLabels}
    />
  )

  // Next and Previous close the sheet for good (set during render, like the registration sheet below).
  if (calendarExport !== null && calendarExport.eventId !== eventId) setCalendarExport(null)
  const calendarStages: Partial<Record<string, string>> = {
    event: t("stageMainEvent"),
    registration: t("stageRegistration"),
    submission: t("stageSubmission"),
    announcement: t("stageAnnouncement"),
    preparation: t("stagePreparation"),
  }
  const calendarRows = detailSchedules.flatMap((schedule, index) =>
    calendarExport?.scheduleIds.includes(schedule.id)
      ? [{
          id: schedule.id,
          heading:
            schedule.title ||
            (schedule.stage && schedule.stage !== "event" ? calendarStages[schedule.stage] : undefined) ||
            `${labels.defaultScheduleTitle} ${index + 1}`,
          dateText: formatScheduleDateRange(schedule, locale),
          title: schedule.title,
          stage: schedule.stage,
        }]
      : [],
  )
  const calendarSheet = (
    <CalendarExportSheet
      open={calendarExport !== null && calendarExport.eventId === eventId && calendarRows.length > 0}
      onOpenChange={(next) => {
        if (!next) setCalendarExport(null)
      }}
      onCloseAutoFocus={handleCalendarExportCloseAutoFocus}
      platform={calendarExport?.platform ?? "desktop"}
      eventId={eventId}
      eventSlug={data?.eventBySlug?.slug ?? ""}
      locale={locale}
      schedules={calendarRows}
      onSelect={handleCalendarExportSelect}
      labels={{
        title: t("calendarSheetTitle"),
        hints: { ios: t("calendarSheetHintIos"), android: t("calendarSheetHintAndroid"), desktop: t("calendarSheetHintDesktop") },
        options: {
          apple: t("calendarOptionApple"),
          google: t("calendarOptionGoogle"),
          outlook: t("calendarOptionOutlook"),
          file: t("calendarOptionFile"),
        },
        allApple: t("calendarAllApple"),
        allFile: t("calendarAllFile"),
        close: t("calendarSheetClose"),
        opensNewTab: labels.linkOpensNewTabLabel,
        stages: calendarStages,
      }}
    />
  )

  const panelProps = panelActions
    ? {
        statusLine,
        fromPriceText,
        registration,
        registrationPending,
        onOpenRegistrationSheet: handleOpenRegistrationSheet,
        registrationSheetExpanded: sheetOpen,
        registrationTriggerKey: eventId,
        actions: panelActions,
        directionsHref,
        favorite: {
          isFavorited: data?.eventBySlug?.isFavorited ?? false,
          count: data?.eventBySlug?.favoriteCount,
          onToggle: handleFavoriteToggle,
        },
        onAddToCalendar: handleCalendarOpen,
        onShare: handleShare,
        onDirectionsOpen: () => posthog.capture("event_directions_opened", { eventId }),
        labels: panelLabels,
      }
    : null

  const handleAddToCalendar = async (selectedIds: string[]) => {
    // The schedule's Remind button (a toggle, like the heart: sign in only), or a session that ended while the dialog was open.
    if (!session) {
      void requestLogin()
      // The dialog closes on success: reject so that it stays open.
      if (isCalendarDialogOpen) throw new Error("add to calendar needs a session")
      return
    }

    if (!eventId) return

    const removals: { scheduleId: string; isAddedToCalendar: boolean }[] = []
    const addedIds: string[] = []

    ;(data?.eventBySlug?.schedules || []).forEach((s) => {
      // A month row is not in the dialog and the API refuses its id, so its stored addition is left as it is: sending the
      // removal would make the API refuse the whole batch (Story 11.33, part B review round 3).
      if (s.datePrecision === "month") return
      const isCurrentlyAdded = !!s.isAddedToCalendar
      const isNewlySelected = selectedIds.includes(s.id)
      if (isCurrentlyAdded && !isNewlySelected) removals.push({ scheduleId: s.id, isAddedToCalendar: false })
      if (!isCurrentlyAdded && isNewlySelected) addedIds.push(s.id)
    })

    // A toggle-on only offers the calendar choices: nothing is recorded as added until one is pressed
    // (handleCalendarExportSelect), so closing the sheet leaves the schedule as it was.
    if (addedIds.length > 0) openCalendarExport(addedIds)
    // Confirming the dialog unchanged: the visitor wants the calendar choices again.
    else if (removals.length === 0 && isCalendarDialogOpen && selectedIds.length > 0) openCalendarExport(selectedIds)

    if (removals.length === 0) return

    try {
      await setCalendarAdditions({ eventId, changes: removals })
    } catch (err) {
      // The mutation's own onError already announced the failure and rolled back the optimistic
      // flip. Re-throw so the dialog's awaited onConfirm keeps itself open instead of closing on
      // a false-success basis, and so no success toast is shown.
      console.error("Failed to update calendar additions", { scheduleIds: removals.map((c) => c.scheduleId) })
      // The dialog has already given way to the sheet, so the failure is also said on screen.
      if (addedIds.length > 0) toast.error(t("calendarErrorAnnouncement"))
      throw err
    }

    toast.success(t("addToCalendarSuccessAnnouncement"), addedIds.length > 0 ? { position: "top-center" } : undefined)
  }

  // Story 3.6u (Task 6, AC6) — groups built from the already-loaded `sourcePosts` account data
  // (no second account fetch): each group's label is resolved by matching its `postId` back to
  // the matching `sourcePosts[i].account`, and the "See all N" href is built from that same
  // entry's `platformPostId`/`postType`/`account.platform` (AC6's documented future route).
  const relatedEventGroups: EventDetailViewRelatedEventGroup[] | undefined = isRelatedEventsSectionVisible
    ? relatedEventIdGroups.map((group) => {
        const sourcePost = data?.eventBySlug?.sourcePosts?.find((sp) => sp.postId === group.postId)
        const accountName = sourcePost?.account?.displayName || sourcePost?.account?.username || null
        const postTitle = sourcePost?.title?.trim()
        const accountLabel = postTitle
          ? t("relatedEventsGroupTitleLabel", { title: postTitle })
          : accountName
            ? t("relatedEventsGroupLabel", { account: accountName })
            : labels.unknownAccountLabel ?? ""

        const platformSlug = sourcePost?.account?.platform
          ? getPlatformSlug(sourcePost.account.platform as any)
          : null
        const seeAllHref =
          platformSlug && sourcePost?.postType && sourcePost?.platformPostId
            ? `/posts/${platformSlug}/${sourcePost.postType}/${sourcePost.platformPostId}/events`
            : null

        const note =
          group.extractionProgress === "PARTIAL"
            ? t("relatedEventsPartialNote")
            : group.extractionProgress === "IN_PROGRESS"
              ? t("relatedEventsInProgressNote")
              : null

        const events: EventDetailViewRelatedEvent[] = group.eventIds
          .map((id) => relatedEventsListData?.events.items.find((e) => e.id === id))
          .filter((e): e is NonNullable<typeof e> => !!e)
          .map((e) => {
            const mainSchedule = e.schedules.find((s) => s.isMainSchedule) ?? e.schedules[0]
            return {
              id: e.id,
              slug: e.slug,
              eventName: e.eventName,
              locationName: e.location || null,
              imageUrl: e.imageUrl,
              imageFallbackUrl: e.durableImageUrl,
              isFavorited: e.isFavorited,
              favoriteCount: e.favoriteCount,
              isMainSchedule: mainSchedule?.isMainSchedule ?? false,
              datePrecision: mainSchedule?.datePrecision,
              eventStartDate: mainSchedule?.eventStartDate ?? "",
              eventStartTime: mainSchedule?.eventStartTime,
              eventEndDate: mainSchedule?.eventEndDate,
              eventEndTime: mainSchedule?.eventEndTime,
              applicableDaysOfWeek: mapDaysOfWeekToDomain(mainSchedule?.applicableDaysOfWeek),
            }
          })

        return {
          postId: group.postId,
          accountLabel,
          events,
          totalCount: group.eventIds.length,
          seeAllHref,
          isLoading: isRelatedEventsListPending,
        }
      })
    : undefined

  const mappedProps = mappedEventDetailProps
    ? {
        ...mappedEventDetailProps,
        tiersSection,
        onAddToCalendar: handleAddToCalendar,
        addToCalendarDialog: {
          open: isCalendarDialogOpen,
          onOpenChange: setIsCalendarDialogOpen,
          triggerRef: calendarTriggerRef,
          // The opening control can be gone on close (the event ended, the panel variant swapped): focus goes to the header kebab.
          getFallbackFocus: () => document.querySelector<HTMLElement>("[data-event-actions-menu]"),
        },
        // Ended event (owner, 2026-12-05): the notice above the title and a favorite and share row under it; the page route hides
        // both at lg, where the side card shows the ended state.
        endedNotice: isEndedEvent ? t("eventEndedNotice") : undefined,
        endedNoticeClassName: isModal ? undefined : "lg:hidden",
        underTitle:
          isEndedEvent && panelProps ? (
            <div className={isModal ? undefined : "lg:hidden"}>
              <EventActionPanel variant="row" {...panelProps} />
            </div>
          ) : undefined,
        onExpandPrimarySource: () => setEmbedRequestedForSlug(slug),
        // The panel shows a skeleton while either embed query is in flight (no image first, no layout shift when the embed arrives).
        instagramEmbedPending: isEmbedRequested && (isEmbedBySlugLoading || isEmbedForEventLoading),
        viewerTimezone: viewerTimezone.timezone,
        now: nowMs !== null ? new Date(nowMs) : undefined,
        onCategoryClick: (value: string) => {
          router.push(`/?categories=${encodeURIComponent(value)}`)
        },
        onTypeClick: (value: string) => {
          router.push(`/?types=${encodeURIComponent(value)}`)
        },
        onHashtagClick: (hashtag: string) => {
          router.push(`/?q=${encodeURIComponent('#' + hashtag)}`)
        },
        // Moderator-only: the timezone is inferred at ingestion (schedule location, then the
        // account's timezone); a still-unresolved schedule is a data issue for moderators to fix,
        // never a prompt shown to ordinary viewers.
        onResolveScheduleTimezone: isModerator
          ? (scheduleId: string, timezone: string) => {
              resolveScheduleTimezone({ scheduleId, timezone })
            }
          : undefined,
        isSubscribedToAccount: !!isSubscribedToAccount,
        isSubscribingToAccount: isSubscribingToAccount,
        onSubscribeToAccount: isModerator
          ? () => {
              handleSubscribeToAccount()
            }
          : undefined,
        isSubscriptionStatusLoading,
        isUnsubscribingFromAccount,
        onUnsubscribeFromAccount: () => {
          if (!session) {
            void requestLogin()
            return
          }
          handleUnsubscribeFromAccount()
        },
        // Only moderators follow accounts (owner, 2026-12-25): without the handler nobody else gets a follow button. Unfollowing stays open.
        onSubscribeToCoauthor: isModerator
          ? (accountId: string) => {
              handleSubscribeToCoauthor(accountId)
            }
          : undefined,
        onUnsubscribeFromCoauthor: (accountId: string) => {
          if (!session) {
            void requestLogin()
            return
          }
          handleUnsubscribeFromCoauthor(accountId)
        },
        relatedEventsSentinelRef,
        isRelatedEventsLoading: isRelatedEventsSectionVisible && isRelatedEventIdsPending,
        relatedEventGroups,
        onRelatedEventClick: (relatedEvent: EventDetailViewRelatedEvent) => {
          router.push(`/events/${relatedEvent.slug}`)
        },
      }
    : null

  // Owner fix 5 (G1, approved 2026-12-16): the page route's header is `EventPageHeader`; the modal keeps its own header. Layout fix L10
  // (owner request M-1): the modal's round buttons take the tokens of the page row's buttons (the offsets of the Carousel buttons are reset).
  const modalNavButtonClass = PAGE_NAV_BUTTON_CLASS
  const previousDisabled = nav.previous.disabled || nav.previous.loading
  const nextDisabled = nav.next.disabled || nav.next.loading
  const previousIcon = <ChevronLeft className="h-4 w-4" aria-hidden="true" />
  const nextIcon = nav.next.loading ? (
    <span className="animate-spin inline-block h-4 w-4 border-2 border-current border-t-transparent rounded-full" aria-hidden="true" />
  ) : (
    <ChevronRight className="h-4 w-4" aria-hidden="true" />
  )
  // Layout fix L1: on the page route the row sits above the page card, outside the Carousel, so Previous and Next are plain buttons
  // (CarouselPrevious/Next need the Carousel context). The modal keeps the Carousel buttons.
  const previousButton = isModal ? (
    <CarouselPrevious disabled={previousDisabled} onClick={handlePrevious} aria-label={t("previous")} className={modalNavButtonClass}>
      {previousIcon}
      <span className="sr-only">{t("previous")}</span>
    </CarouselPrevious>
  ) : (
    <button type="button" disabled={previousDisabled} onClick={handlePrevious} aria-label={t("previous")} className={PAGE_NAV_BUTTON_CLASS}>
      {previousIcon}
      <span className="sr-only">{t("previous")}</span>
    </button>
  )
  const nextButton = isModal ? (
    <CarouselNext disabled={nextDisabled} onClick={handleNext} aria-label={t("next")} className={modalNavButtonClass}>
      {nextIcon}
      <span className="sr-only">{t("next")}</span>
    </CarouselNext>
  ) : (
    <button type="button" disabled={nextDisabled} onClick={handleNext} aria-label={t("next")} className={PAGE_NAV_BUTTON_CLASS}>
      {nextIcon}
      <span className="sr-only">{t("next")}</span>
    </button>
  )

  // Layout fix L8: the "More actions" kebab sits in the top header row (the page's sticky row, the modal's header before Close). The
  // wrapper owns the two flows: a signed-out visitor gets the sign-in popup first, then the dialog. Only a loaded event shows it.
  const openFromKebab = (open: () => void) => () => {
    // The menu item unmounts with the menu: the kebab is what a closed sign-in popup hands focus back to.
    if (!session) {
      // The event popup can sit on top of the event page: its kebab is the last one in the document.
      const kebabs = document.querySelectorAll<HTMLElement>("[data-event-actions-menu]")
      kebabs[kebabs.length - 1]?.focus()
    }
    openAfterSignIn(open)
  }
  const kebabItems = [
    { label: t("correctDataMenuItemLabel"), onClick: openFromKebab(() => setIsCorrectionDialogOpen(true)), icon: <PencilLine aria-hidden="true" /> },
    { label: t("reportMenuItemLabel"), onClick: openFromKebab(() => setIsReportDialogOpen(true)), icon: <Flag aria-hidden="true" />, destructive: true },
  ]
  // Story 15.8 AC 15: the item comes after the existing ones, so their order and keyboard behaviour stay. It sends the mutation, then
  // returns to the list the page was opened from (`fromList=discovery`), where the card is already gone; with no list context the user stays.
  if (session && eventId && mySettings.data?.mySettings?.personalizationAvailable === true) {
    kebabItems.push({
      label: tNotInterested("menuItem"),
      onClick: () => {
        // A repeated activation gets the first call's answer (one save, one toast) and a ref lets only one of them go back. `back()` only when
        // the list is really behind this page (a reload or a pasted link keeps `fromList=discovery` in the URL but has no list to return to).
        // The page is the one at the tap: if the user closed the modal or moved on while the save ran, `back()` would pop another page.
        const pathAtTap = window.location.pathname
        void markNotInterested(eventId).then((stored) => {
          if (!stored || !fromDiscovery || returnedToListRef.current || !canReturnToList() || window.location.pathname !== pathAtTap) return
          returnedToListRef.current = true
          router.back()
        })
      },
      icon: <EyeOff aria-hidden="true" />,
      destructive: false,
    })
  }
  const showKebab = !isPending && !error && !!mappedProps
  const pageKebab = showKebab ? <EventActionsMenu items={kebabItems} triggerLabel={t("moreActionsButtonLabel")} triggerClassName={PAGE_ROUND_BUTTON_CLASS} /> : null
  // Owner prototype 2026-12-20: on phones Share and Favorite sit in the floating header (the bar is status + CTA); from `lg` the side card has them.
  const pageHeaderActions = (
    <>
      {panelProps && <EventHeaderActions favorite={panelProps.favorite} onShare={panelProps.onShare} labels={panelLabels} buttonClassName={PAGE_ROUND_BUTTON_CLASS} />}
      {pageKebab}
    </>
  )
  const headerYear = mappedProps?.schedules?.[0]?.eventStartDate?.slice(0, 4)
  const headerBadge = headerYear && /^\d{4}$/.test(headerYear) ? t("headerBadge", { year: headerYear }) : undefined
  const modalKebab = showKebab ? (
    <EventActionsMenu
      items={kebabItems}
      triggerLabel={t("moreActionsButtonLabel")}
      triggerClassName={PAGE_ROUND_BUTTON_CLASS}
    />
  ) : null

  // The modal's header is the prototype's detail header at every width (owner 2026-12-23: "footer dan header di mode popup harus sama dengan halaman
  // detail di prototype"): the page route's floating card (`EventPageHeader variant="modal"`) inside a sticky strip across the dialog
  // (`PAGE_HEADER_ROW_CLASS`). Left: Back (it closes the modal, `router.back()`), a separator, Previous and Next with list context. Middle: the `EVENT // year`
  // pill (from `sm`). Right: Favorite, Share (only for an event that has a sticky bar: an ended event carries them in the row under the title) and the
  // kebab. There is no Close button, as in the prototype: Back and Escape close it. The footer is the prototype's bar at every width.
  const navigationHeader = isModal ? (
    <div data-testid="event-modal-header" className={PAGE_HEADER_ROW_CLASS}>
      <EventPageHeader
        variant="modal"
        backLabel={t("backToList")}
        onBack={() => router.back()}
        badge={headerBadge}
        actions={
          <>
            {panelProps?.actions.stickyBar && <EventHeaderActions hideFrom="never" favorite={panelProps.favorite} onShare={panelProps.onShare} labels={panelLabels} buttonClassName={PAGE_ROUND_BUTTON_CLASS} />}
            {modalKebab}
          </>
        }
      >
        {nav.hasListContext && (
          <>
            {previousButton}
            {nextButton}
          </>
        )}
      </EventPageHeader>
    </div>
  ) : (
    <EventPageHeader backLabel={t("backToList")} onBack={() => router.push("/")} actions={pageHeaderActions} badge={headerBadge} className={showAside ? "lg:max-w-[68rem]" : "lg:max-w-[60rem]"}>
      {nav.hasListContext && (
        <>
          {previousButton}
          {nextButton}
        </>
      )}
    </EventPageHeader>
  )

  const currentSlide = (
    <CarouselItem>
      {isPending ? (
        <EventDetailView loading={true} labels={labels} eventName="" location="" schedules={[]} />
      ) : error ? (
        <EventDetailView error={{ message: (error as Error).message || "Unknown error" }} labels={labels} eventName="" location="" schedules={[]} />
      ) : mappedProps ? (
        <EventDetailView
          key={slug}
          {...mappedProps}
          registrationChip={registrationChip}
          registrationContacts={data?.eventBySlug?.id ? <RegistrationContacts key={data.eventBySlug.id} eventId={data.eventBySlug.id} /> : undefined}
        />
      ) : null}
    </CarouselItem>
  )

  const detailViewContent = (
    <Carousel className="w-full" setApi={setEmblaApi} opts={{ startIndex: currentSlideIndex }}>
      {/* Layout fix L10: the modal's sticky row sits above the stack, so the stack has no `space-y-*` (it would give `CarouselContent` a second
          16 px margin after the sr-only live region: 32 px, review round 6); the 16 px under the row is this stack's own `mt-4` (AC 19). */}
      {isModal ? navigationHeader : null}
      <div data-testid="event-detail-stack" className={cn(isModal && "mt-4")}>
        <div aria-live="polite" className="sr-only">
          {liveMessage}
        </div>
        <SubscriptionCapDialog state={capState} onClose={clearCapRefusal} />
        <CarouselContent>
          {nav.hasListContext && !nav.previous.disabled && (
            <CarouselItem>
              <EventPreviewCard
                imageUrl={nav.previous.target?.item.imageUrl}
                imageAlt={nav.previous.target?.item.eventName ?? ""}
              />
            </CarouselItem>
          )}
          {currentSlide}
          {nav.hasListContext && !nav.next.disabled && (
            <CarouselItem>
              <EventPreviewCard
                imageUrl={nav.next.target?.item.imageUrl}
                imageAlt={nav.next.target?.item.eventName ?? ""}
              />
            </CarouselItem>
          )}
        </CarouselContent>
      </div>
    </Carousel>
  )

  // AD-40 -- moderator-only re-extract entry point, one button per source post. Separate from
  // EventDetailView's own source-post list, which only renders for multi-post events.
  const moderatorSourcePostsPanel =
    isModerator && data?.eventBySlug?.sourcePosts?.length ? (
      <ModeratorSourcePostsPanel sourcePosts={data.eventBySlug.sourcePosts} />
    ) : null

  if (isModal) {
    return (
      <>
        {/* Layout fix L11 (AC 10): the dialog (`@modal/layout.tsx`) is a flex column with no padding. The scrolling region and the footer are
            siblings, so the footer is the last row of the dialog and sits on its bottom edge at every scroll position; the content scrolls
            above it. The moderator panel and the dialogs stay in the scrolling region. */}
        <div ref={modalScrollRef} data-testid="event-modal-scroll" className={MODAL_SCROLL_REGION_CLASS}>
          {detailViewContent}
          {moderatorSourcePostsPanel}
          {isCorrectionDialogOpen && data?.eventBySlug && (
            <CorrectionDialog
              isOpen={isCorrectionDialogOpen}
              isModerator={isModerator}
              onClose={() => setIsCorrectionDialogOpen(false)}
              event={data.eventBySlug as any}
            />
          )}
          {isReportDialogOpen && eventId && (
            <ReportDialog
              isOpen={isReportDialogOpen}
              onClose={() => setIsReportDialogOpen(false)}
              eventId={eventId}
              onReported={() => setIsHiddenAfterReport(true)}
            />
          )}
        </div>
        {/* The footer is the last child of the dialog, after the scrolling region (not sticky). An ended event has none at any width. */}
        {/* The dialog's footer is the prototype's bar (status line + call to action, dark coral) at every width, as the header is the prototype's
            card (owner 2026-12-23). The bar is `lg:hidden` for the page (the side card replaces it there): `lg:flex` shows it in the dialog. */}
        {!error && (panelProps ? (panelProps.actions.stickyBar ? (
          <div className="shrink-0"><EventActionPanel variant="bar" {...panelProps} className="lg:flex" /></div>
        ) : null) : (
          <div className="shrink-0"><EventActionPanelSkeleton variant="bar" label={panelLabels.actionBarLoadingLabel} className="lg:block" /></div>
        ))}
        {/* Story 12.6: inside this tree, so inside the popup's DialogContent: Escape closes the sheet only (Radix layer stack). */}
        {registrationSheet}
        {calendarSheet}
      </>
    )
  }

  // The bar (below lg) goes through the app shell's slot (Story 12.5b), so it is outside the carousel and replaces the tab bar. It is
  // claimed in this render whenever the event is not known to be ended (loading, live, upcoming) and never for an ended event or an
  // error. The hidden and not-found views returned above and claim nothing.
  const barNode = error
    ? null
    : panelProps
      ? panelProps.actions.stickyBar
        ? <EventActionPanel variant="bar" {...panelProps} />
        : null
      : <EventActionPanelSkeleton variant="bar" label={panelLabels.actionBarLoadingLabel} />
  const asideNode = !showAside
    ? null
    : panelProps
      ? <EventActionPanel variant="aside" {...panelProps} className={ASIDE_STICKY_OFFSET_CLASS} />
      : isPanelLoading
        ? <EventActionPanelSkeleton variant="aside" label={panelLabels.actionBarLoadingLabel} className={ASIDE_STICKY_OFFSET_CLASS} />
        : null

  return (
    <>
    {/* Layout fix L1: the sticky row spans the page column, above the page card (AC 17). */}
    {navigationHeader}
    <PageContainer fullWidth={false} className={cn(showAside ? "max-w-full lg:max-w-6xl mx-auto" : "max-w-full lg:max-w-5xl mx-auto", PAGE_BODY_TOP_PADDING_CLASS)}>
      {barNode && <BottomBarSlot>{barNode}</BottomBarSlot>}
      <div className={showAside ? "lg:grid lg:grid-cols-[minmax(0,1fr)_352px] lg:gap-8 lg:items-start" : undefined}>
      {/* Story 11.25 (PB1): no bordered, shadowed page card around the body. */}
      <div className="mb-6 min-w-0">
        {detailViewContent}
        {moderatorSourcePostsPanel}
        {isCorrectionDialogOpen && data?.eventBySlug && (
          <CorrectionDialog
            isOpen={isCorrectionDialogOpen}
            isModerator={isModerator}
            onClose={() => setIsCorrectionDialogOpen(false)}
            event={data.eventBySlug as any}
          />
        )}
        {isReportDialogOpen && eventId && (
          <ReportDialog
            isOpen={isReportDialogOpen}
            onClose={() => setIsReportDialogOpen(false)}
            eventId={eventId}
            onReported={() => setIsHiddenAfterReport(true)}
          />
        )}
      </div>
      {asideNode && <div className="mb-6 lg:self-stretch">{asideNode}</div>}
      </div>
      {registrationSheet}
      {calendarSheet}
    </PageContainer>
    </>
  )
}
