import React from "react"
import { render, screen, fireEvent, waitFor, within, act, cleanup } from "@testing-library/react"
import { describe, it, expect, vi, beforeEach, afterEach, beforeAll, afterAll } from "vitest"
import { EventDetailWrapper } from "./EventDetailWrapper"
import userEvent from "@testing-library/user-event"
import * as RadixDialog from "@radix-ui/react-dialog"
import { AppShell } from "@festgrid/ui"
import { EventDetailLoading } from "./EventDetailLoading"
import { selectShownIds, useDiscoveryListStore } from "@/lib/state/discovery-list-store"
import { DiscoveryList, DiscoverySource } from "@/generated/graphql"

class MockResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
global.ResizeObserver = MockResizeObserver;

// Story 3.6u (Task 6) -- `intersectionObserverInstances` lets tests manually fire the
// `useVisibleOnce` sentinel's intersection callback (the real hook, from `@festgrid/ui`, is left
// unmocked -- only `EventDetailView` itself is wrapped below). `observe`/`unobserve`/`disconnect`
// stay no-ops, matching every other pre-existing test in this file that never cares about
// visibility.
const intersectionObserverInstances: MockIntersectionObserver[] = []
class MockIntersectionObserver {
  callback: IntersectionObserverCallback
  constructor(callback: IntersectionObserverCallback) {
    this.callback = callback
    intersectionObserverInstances.push(this)
  }
  observe() {}
  unobserve() {}
  disconnect() {}
  trigger(isIntersecting: boolean) {
    this.callback([{ isIntersecting } as IntersectionObserverEntry], this as unknown as IntersectionObserver)
  }
}
global.IntersectionObserver = MockIntersectionObserver as any;

Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: vi.fn().mockImplementation((query) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(), // deprecated
    removeListener: vi.fn(), // deprecated
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })),
})
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { toast } from "sonner"
import { graphql, HttpResponse, delay } from "msw"
import { setupServer } from "msw/node"
import { NuqsTestingAdapter } from "nuqs/adapters/testing"

// Mock router and auth session
const mockRouterPush = vi.fn()
const mockRouterReplace = vi.fn()
const mockRouterPrefetch = vi.fn()
const mockRouterBack = vi.fn()
vi.mock("@/i18n/navigation", () => ({
  useRouter: () => ({
    push: mockRouterPush,
    replace: mockRouterReplace,
    back: mockRouterBack,
    prefetch: mockRouterPrefetch,
  }),
  Link: ({ href, children, ...rest }: any) => React.createElement("a", { href, ...rest }, children),
}))

let mockSearchParams = new URLSearchParams()
vi.mock("next/navigation", () => ({
  useSearchParams: () => mockSearchParams,
}))

const mockPosthogCapture = vi.fn()
const mockCapturePostHogEvent = vi.fn()
vi.mock("@festgrid/analytics", () => ({
  usePostHog: () => ({
    capture: mockPosthogCapture,
  }),
  capturePostHogEvent: (...args: unknown[]) => mockCapturePostHogEvent(...args),
  // Story 15.7: the navigation hook reads the Discovery list through `useDiscoveryEvents` (no request here: `enabled: false`).
  useFeatureFlagVariant: () => ({ settled: true, variant: null }),
}))

// Story 15.8: `toast(...)` itself is called by the Not interested flow (the Undo toast), so the mock is callable.
const mockToast = vi.hoisted(() => Object.assign(vi.fn(() => "toast-id"), { success: vi.fn(), error: vi.fn(), dismiss: vi.fn() }))
vi.mock("sonner", () => ({
  toast: mockToast,
}))

let mockSession: any = null
vi.mock("@/components/providers/auth-session-provider", () => ({
  useAuthSession: () => ({
    session: mockSession,
  }),
}))

const mockRequestLogin = vi.fn((): Promise<boolean> => Promise.resolve(false));
vi.mock('@/components/providers/login-prompt-provider', () => ({
  useLoginPrompt: () => ({ requestLogin: mockRequestLogin }),
}));

// Mock next-intl
// When `mockIntlMessages` is set (a test that needs the real strings) the mock reads the real locale file and fills `{name}` values;
// otherwise it returns `Namespace.key` as before. `mockLocale` drives `useLocale`.
let mockIntlMessages: Record<string, Record<string, unknown>> | null = null
let mockLocale = "en"
vi.mock("next-intl", () => ({
  useTranslations: (namespace: string) => {
    const translate = (key: string, values?: Record<string, unknown>) => {
      const message = mockIntlMessages?.[namespace]?.[key]
      if (typeof message === "string") return message.replace(/\{(\w+)\}/g, (_m, name: string) => String(values?.[name] ?? ""))
      return `${namespace}.${key}`
    }
    // The correction dialog formats one message with markup.
    return Object.assign(translate, { rich: (key: string) => `${namespace}.${key}`, raw: (key: string) => mockIntlMessages?.[namespace]?.[key] ?? `${namespace}.${key}` })
  },
  useLocale: () => mockLocale,
}))

// Lets a test replace the previous and next direction states (for example a loading Next) while the real hook still runs.
let mockNavOverride: { previous?: Record<string, unknown>; next?: Record<string, unknown> } | null = null
vi.mock("./navigation-hook", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./navigation-hook")>()
  return {
    ...actual,
    useListNavigationForEvent: (...args: Parameters<typeof actual.useListNavigationForEvent>) => {
      const real = actual.useListNavigationForEvent(...args)
      return mockNavOverride ? { ...real, ...mockNavOverride } : real
    },
  }
})
import enMessages from "../../../locales/en.json"
import idMessages from "../../../locales/id.json"

// Story 1.6f Task 7: Task 6 removed the standalone top-level Add-to-Calendar
// button that the calendar tests below used to click through to drive the
// bulk AddToCalendarDialog. `handleAddToCalendar` itself is unchanged, so this
// partially mocks `@festgrid/ui` to capture EventDetailView's props (while
// still rendering the real component, so every other pre-existing test in
// this file keeps working against real DOM) and the calendar tests now
// invoke the captured `onAddToCalendar` prop directly instead of driving the
// removed button/dialog UI.
let capturedEventDetailViewProps: any = null
vi.mock("@festgrid/ui", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@festgrid/ui")>()
  return {
    ...actual,
    EventDetailView: (props: any) => {
      capturedEventDetailViewProps = props
      return React.createElement(actual.EventDetailView, props)
    },
  }
})

let currentMockEvent = {
  id: "evt_1",
  eventName: "Test Event",
  slug: "test-event",
  description: "Description",
  location: "Test Location",
  types: [],
  categories: [],
  imageUrl: null as string | null,
  durableImageUrl: null as string | null,
  videoUrl: null as string | null,
  sourcePostUrl: null,
  originalPostUrl: null as string | null,
  hashtags: null as string[] | null,
  isFavorited: false,
  favoriteCount: 3,
  isHiddenForCurrentUser: false,
  sourceSocialMediaAccountProfile: null as { accountId: string; platform: string; username: string; displayName: string; profileImageUrl: string | null } | null,
  coauthors: [] as { accountId: string; platform: string; username: string; displayName: string; profileImageUrl: string | null }[],
  sourcePosts: [] as any[],
  schedules: [],
}

let currentMockMeRole: "user" | "moderator" = "user"
let currentMockSubscriptions: { id: string; account: { accountId: string } }[] = []

// Story 3.6u (Task 6, AC6) -- `Query.relatedEventIds` mock result, configurable per test.
let currentMockRelatedEventGroups: { postId: string; eventIds: string[] }[] = []
let currentMockRelatedEventIdsDelayMs = 0
const mockGetRelatedEventIdsHandler = vi.fn()

// Deliberately not "old ± 1" -- proves the UI reads this server-supplied value
// directly (AC3/BUG-008) rather than computing a local delta.
let mockToggleFavoriteCount = 42
// One entry per setCalendarAdditions request the mocked server received (asserts batching).
const setCalendarAdditionsCalls: { eventId: string; changes: { scheduleId: string; isAddedToCalendar: boolean }[] }[] = []

// Story 3.7i -- the event-detail oEmbed result now arrives via two/three independent
// GraphQL query documents instead of an embedded field on getEventBySlug. Defaults below
// are the safe "pending/not resolvable" state so tests that don't care about the embed
// path keep passing unmodified.
let currentMockEmbedBySlugResult: { status: string; html: string | null; durableImageUrl: string | null } = {
  status: "NOT_RESOLVABLE_FROM_SLUG",
  html: null,
  durableImageUrl: null,
}
let currentMockEmbedForEventResult: { status: string; html: string | null; durableImageUrl: string | null } | null = null
let currentMockEmbedForEventDelayMs = 0
const mockGetInstagramEmbedForEventHandler = vi.fn()
const mockGetInstagramEmbedBySlugHandler = vi.fn()

// Story 11.25 (PB8): the poster and the Instagram embed live in the primary source row and nothing is fetched before the visitor opens it.
const expandPoster = async () => {
  fireEvent.click(await screen.findByRole("button", { name: "EventDetailsPage.viewPosterButton" }))
}

const api = graphql.link("*/api/graphql")

// Story 15.8: the server switch as `getMySettings` says it, and the mutation calls the mocked server received.
let mockPersonalizationAvailable = false
const mockSetNotInterestedCalls: Array<{ eventId: string; value: boolean }> = []
const handlers = [
  api.query("getMySettings", () =>
    HttpResponse.json({ data: { mySettings: { id: "s_1", hidePastEventsAfterDays: 0, pushNotificationsEnabled: false, keepViewHistory: true, personalizationAvailable: mockPersonalizationAvailable, createdAt: "x", updatedAt: "x" } } }),
  ),
  api.mutation("setNotInterested", ({ variables }) => {
    mockSetNotInterestedCalls.push({ eventId: variables.eventId as string, value: variables.value as boolean })
    return HttpResponse.json({ data: { setNotInterested: true } })
  }),
  api.query("getEventBySlug", ({ query, variables }) => {
    return HttpResponse.json({
      data: {
        eventBySlug: { ...currentMockEvent },
      },
    })
  }),
  api.query("getInstagramEmbedBySlug", () => {
    mockGetInstagramEmbedBySlugHandler()
    return HttpResponse.json({
      data: { instagramEmbedBySlug: { ...currentMockEmbedBySlugResult } },
    })
  }),
  api.query("getInstagramEmbedForEvent", async () => {
    mockGetInstagramEmbedForEventHandler()
    if (currentMockEmbedForEventDelayMs > 0) {
      await delay(currentMockEmbedForEventDelayMs)
    }
    return HttpResponse.json({
      data: { event: { instagramEmbed: currentMockEmbedForEventResult } },
    })
  }),
  api.query("getEvents", ({ variables }) => {
    const idCondition = (variables as any)?.query?.conditions?.find((c: any) => c?.field === "id")
    const ids = (idCondition?.value ?? []) as string[]

    const eventNames: Record<string, string> = { evt_1: "Test Event", evt_2: "Second Event", evt_3: "Third Event" }
    const slugs: Record<string, string> = { evt_1: "test-event", evt_2: "second-event", evt_3: "third-event" }
    const imageUrls: Record<string, string | null> = { evt_1: null, evt_2: "https://example.com/evt2.jpg", evt_3: "https://example.com/evt3.jpg" }

    const rows = ids.map((id) => ({
      id,
      eventName: eventNames[id] ?? "Test Event",
      slug: slugs[id] ?? "test-event",
      isFavorited: true,
      imageUrl: imageUrls[id] ?? null,
      location: "Test Location",
      types: [],
      categories: [],
      schedules: [
        {
          id: `${id}-schedule`,
          isMainSchedule: true,
          datePrecision: id === "evt_3" ? "month" : "day",
          eventStartDate: new Date().toISOString(),
          ticketPrice: null,
        },
      ],
    }))

    return HttpResponse.json({
      data: {
        events: {
          items: rows,
          hasMore: false,
          totalCount: rows.length,
        },
      },
    })
  }),
  api.query("getRelatedEventIds", async () => {
    mockGetRelatedEventIdsHandler()
    if (currentMockRelatedEventIdsDelayMs > 0) {
      await delay(currentMockRelatedEventIdsDelayMs)
    }
    return HttpResponse.json({
      data: { relatedEventIds: currentMockRelatedEventGroups },
    })
  }),
  api.query("getMySubscriptions", () => {
    return HttpResponse.json({
      data: {
        mySubscriptions: currentMockSubscriptions,
      },
    })
  }),
  api.mutation("SubscribeToAccount", ({ variables }) => {
    const { input } = variables as any
    // Reflect the new subscription so the post-mutation ["getMySubscriptions"]
    // refetch (triggered by the wrapper's invalidateQueries) actually shows
    // the account as subscribed, matching real backend behavior.
    currentMockSubscriptions = [
      ...currentMockSubscriptions,
      { id: `sub_${input.accountId}`, account: { accountId: input.accountId } },
    ]
    return HttpResponse.json({
      data: {
        subscribeToAccount: {
          accountId: input.accountId,
          platform: input.platform,
          username: input.username,
          displayName: input.displayName,
        }
      }
    })
  }),
  api.mutation("removeSubscription", ({ variables }) => {
    const { id } = variables as any
    // Reflect the removal so the post-mutation ["getMySubscriptions"] refetch
    // actually shows the account as no longer subscribed.
    currentMockSubscriptions = currentMockSubscriptions.filter((s) => s.id !== id)
    return HttpResponse.json({
      data: {
        removeSubscription: {
          id,
        }
      }
    })
  }),
  api.mutation("toggleFavorite", ({ variables }) => {
    const { eventId } = variables as any
    if (eventId === "evt_fail") {
      return HttpResponse.json({ errors: [{ message: "Mutation failed" }] })
    }
    if (eventId === "evt_null_data") {
      // Simulates a 200 response whose data.toggleFavorite is unexpectedly null
      // (e.g. a resolver/codegen mismatch), with no top-level `errors` array --
      // the exact shape BUG-009's guard defends against.
      return HttpResponse.json({ data: { toggleFavorite: null } })
    }
    return HttpResponse.json({
      data: {
        toggleFavorite: {
          eventId,
          isFavorited: true,
          favoriteCount: mockToggleFavoriteCount,
        },
      },
    })
  }),
  api.mutation("setCalendarAdditions", ({ variables }) => {
    const { eventId, changes } = variables as {
      eventId: string
      changes: { scheduleId: string; isAddedToCalendar: boolean }[]
    }
    setCalendarAdditionsCalls.push({ eventId, changes })
    // The real mutation is atomic: one failing schedule fails the whole batch.
    if (changes.some((c) => c.scheduleId === "sched_fail")) {
      return HttpResponse.json({ errors: [{ message: "Mutation failed" }] })
    }
    if (changes.some((c) => c.scheduleId === "sched_null_data")) {
      return HttpResponse.json({ data: { setCalendarAdditions: null } })
    }
    return HttpResponse.json({
      data: {
        setCalendarAdditions: changes.map((c) => ({
          eventId,
          scheduleId: c.scheduleId,
          isAddedToCalendar: c.isAddedToCalendar,
        })),
      },
    })
  }),
  api.mutation("submitReport", ({ variables }) => {
    const { eventId, reason } = variables as any
    return HttpResponse.json({
      data: {
        submitReport: {
          id: "rep_123",
          reason,
          status: "pending",
          createdAt: "2026-08-11T12:00:00Z",
        },
      },
    })
  }),
  api.mutation("resolveScheduleTimezone", ({ variables }) => {
    const { scheduleId, timezone } = variables as any
    if (!timezone || timezone === "invalid") {
      return HttpResponse.json({ errors: [{ message: "Invalid timezone" }] })
    }
    return HttpResponse.json({
      data: {
        resolveScheduleTimezone: {
          scheduleId,
          timezone,
          timezoneStatus: "RESOLVED",
        },
      },
    })
  }),
  // Story 12.5a: the one registration read (no options by default: the bar is Directions or Add to Calendar once it settles).
  api.query("GetRegistrationContactOptions", () => HttpResponse.json({ data: { registrationOptions: [] } })),
  api.query("me", () => {
    return HttpResponse.json({
      data: {
        me: {
          id: "u_1",
          email: "test@example.com",
          role: currentMockMeRole,
        },
      },
    })
  }),
]

const server = setupServer()

describe("EventDetailWrapper", () => {
  let queryClient: QueryClient

  beforeAll(() => server.listen())
  afterAll(() => server.close())

  beforeEach(() => {
    server.use(...handlers)
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    capturedEventDetailViewProps = null
    mockSession = { user: { id: "u_1" } } // Default authenticated
    currentMockSubscriptions = []
    currentMockMeRole = "user"
    mockSearchParams = new URLSearchParams()
    mockToggleFavoriteCount = 42
    mockPersonalizationAvailable = false
    mockSetNotInterestedCalls.length = 0
    mockToast.mockClear()
    currentMockEmbedBySlugResult = { status: "NOT_RESOLVABLE_FROM_SLUG", html: null, durableImageUrl: null }
    currentMockEmbedForEventResult = null
    currentMockEmbedForEventDelayMs = 0
    mockGetInstagramEmbedForEventHandler.mockClear()
    mockGetInstagramEmbedBySlugHandler.mockClear()
    currentMockRelatedEventGroups = []
    currentMockRelatedEventIdsDelayMs = 0
    mockGetRelatedEventIdsHandler.mockClear()
    intersectionObserverInstances.length = 0
    // Story 12.5: the fixture dates are in August 2026; a fixed clock before them keeps the event upcoming (not ended) unless a test says otherwise.
    vi.setSystemTime(new Date("2026-08-01T00:00:00Z"))
    currentMockEvent = {
      id: "evt_1",
      eventName: "Test Event",
      slug: "test-event",
      description: "Description",
      location: "Test Location",
      types: [],
      categories: [],
      imageUrl: null,
      durableImageUrl: null,
      videoUrl: null,
      sourcePostUrl: null,
      originalPostUrl: null,
      hashtags: null,
      isFavorited: false,
      favoriteCount: 3,
      isHiddenForCurrentUser: false,
      sourceSocialMediaAccountProfile: null,
      coauthors: [],
      sourcePosts: [],
      schedules: [
        {
          id: "sched_1",
          isMainSchedule: true,
          eventStartDate: "2026-08-10T10:00:00Z",
          eventEndDate: null,
          eventStartTime: null,
          eventEndTime: null,
          timezone: null,
          timezoneStatus: "NEEDS_CLARIFICATION",
          performers: [],
          location: "Stage 1",
          locationDetails: null,
          ticketPrice: null,
          isAddedToCalendar: false,
        },
        {
          id: "sched_2",
          isMainSchedule: false,
          eventStartDate: "2026-08-11T14:00:00Z",
          eventEndDate: null,
          eventStartTime: null,
          eventEndTime: null,
          timezone: "UTC",
          timezoneStatus: "RESOLVED",
          performers: [],
          location: "Stage 2",
          locationDetails: null,
          ticketPrice: null,
          isAddedToCalendar: true,
        }
      ] as any,
    }
    setCalendarAdditionsCalls.length = 0
    mockPosthogCapture.mockClear()
    mockRouterReplace.mockClear()
    mockRouterPush.mockClear()
    mockRouterPrefetch.mockClear()
    mockRouterBack.mockClear()
  })

  afterEach(() => {
    vi.useRealTimers()
    mockIntlMessages = null
    mockLocale = "en"
    mockNavOverride = null
    server.resetHandlers()
    queryClient.clear()
    vi.clearAllMocks()
    // Unmount first: emptying the body alone leaves every earlier tree mounted, and one of them can still ask for data after the next
    // test has installed its request counter (CI saw two contact requests where the test counts one).
    cleanup()
    document.body.innerHTML = ""
  })

  const renderComponent = () => {
    return render(
      <NuqsTestingAdapter>
        <QueryClientProvider client={queryClient}>
          <EventDetailWrapper slug="test-event" />
        </QueryClientProvider>
      </NuqsTestingAdapter>
    )
  }

  describe("Story 12.5 action panel", () => {
    const sched = (over: Record<string, unknown>) => ({
      id: "sched_x", isMainSchedule: true, eventStartDate: "2026-08-10", eventEndDate: null, eventStartTime: null, eventEndTime: null,
      timezone: "UTC", timezoneStatus: "RESOLVED", performers: [], location: "Stage 1", locationDetails: null, ticketPrice: null,
      isAddedToCalendar: false, ...over,
    })
    const setSchedules = (...rows: Record<string, unknown>[]) => {
      currentMockEvent.schedules = rows.map((r) => sched(r)) as any
    }
    const live = (over: Record<string, unknown> = {}) => setSchedules({ eventStartDate: "2026-07-31", eventEndDate: "2026-08-03", ...over })
    const ended = () => setSchedules({ eventStartDate: "2026-07-01", eventEndDate: "2026-07-02" })
    const upcoming = () => setSchedules({ eventStartDate: "2026-09-01" })

    const labelsMap = { discover: "Discover", scout: "Scout", favorites: "Favorites", calendar: "Calendar", login: "Login", menu: "Menu" }
    const ShellLink = ({ href, children, className }: any) => <a href={href} className={className}>{children}</a>
    const renderIn = (opts: { modal?: boolean; shell?: boolean } = {}) => {
      const node = (
        <NuqsTestingAdapter>
          <QueryClientProvider client={queryClient}>
            <EventDetailWrapper slug="test-event" isModal={!!opts.modal} />
          </QueryClientProvider>
        </NuqsTestingAdapter>
      )
      return render(
        opts.shell ? (
          <AppShell isAuthenticated={false} currentPath="/" renderLink={ShellLink} labels={labelsMap}>{node}</AppShell>
        ) : node,
      )
    }
    const regions = () => screen.getAllByRole("region", { name: "EventDetailsPage.actionRegionLabel" })
    const tabBar = (c: HTMLElement) => c.querySelector("[data-tab-bar]")
    const slotOf = (c: HTMLElement) => c.querySelector("[data-bottom-bar-slot]") as HTMLElement

    it("live event with a place: the side card has Directions (first-party map link), Favorite, Calendar and Share, outside the carousel", async () => {
      live()
      renderIn()
      const heading = await screen.findByRole("heading", { name: "Test Event" })
      const aside = await waitFor(() => {
        const r = regions().find((el) => el.className.includes("lg:w-[352px]"))
        expect(r).toBeTruthy()
        return r!
      })
      const link = await within(aside).findByRole("link", { name: /EventDetailsPage\.directionsButtonLabel/ })
      expect(link).toHaveAttribute("href", expect.stringContaining("https://www.google.com/maps/search/?api=1&query="))
      expect(link.getAttribute("href")).not.toContain("/go/")
      expect(link).toHaveAttribute("rel", "noopener noreferrer")
      for (const name of ["actionFavoriteLabel", "actionCalendarLabel", "actionShareLabel"]) {
        expect(within(aside).getByRole("button", { name: `EventDetailsPage.${name}` })).toBeInTheDocument()
      }
      expect(heading.closest("[aria-roledescription=carousel]")).not.toBeNull()
      expect(aside.closest("[aria-roledescription=carousel]")).toBeNull()
      expect(aside.className).toContain("ph-no-capture")
    })

    it("an upcoming event's primary is Add to Calendar, with no Calendar icon button next to it", async () => {
      upcoming()
      renderIn()
      await screen.findByRole("heading", { name: "Test Event" })
      const aside = await waitFor(() => regions().find((el) => el.className.includes("lg:w-[352px]"))!)
      expect(await within(aside).findByRole("button", { name: "EventDetailsPage.addToCalendarButtonLabel" })).toBeInTheDocument()
      expect(within(aside).queryByRole("button", { name: "EventDetailsPage.actionCalendarLabel" })).toBeNull()
    })

    it("a month-only event during its month is not LIVE and offers no add-to-calendar control (Story 11.33 part B review)", async () => {
      // `live()` dates are 2026-07-31 to 08-03, so the suite's clock is inside August 2026.
      setSchedules({ eventStartDate: "2026-08-01", eventEndDate: "2026-08-31", datePrecision: "month" })
      renderIn()
      await screen.findByRole("heading", { name: "Test Event" })
      const aside = await waitFor(() => regions().find((el) => el.className.includes("lg:w-[352px]"))!)
      await waitFor(() => expect(within(aside).queryAllByRole("button").length + within(aside).queryAllByRole("link").length).toBeGreaterThan(0))
      expect(within(aside).queryByText("EventDetailsPage.liveStatusUntil")).toBeNull()
      expect(within(aside).queryByRole("button", { name: "EventDetailsPage.addToCalendarButtonLabel" })).toBeNull()
      expect(within(aside).queryByRole("button", { name: "EventDetailsPage.actionCalendarLabel" })).toBeNull()
    })

    it("saving the calendar sends nothing for a month row marked as added (Story 11.33 part B review)", async () => {
      // The API refuses a month id, and one refused id fails the whole batch.
      setSchedules(
        { id: "sched_day", eventStartDate: "2026-09-01", isAddedToCalendar: true },
        { id: "sched_month", eventStartDate: "2026-09-01", eventEndDate: "2026-09-30", datePrecision: "month", isAddedToCalendar: true },
      )
      renderIn()
      await screen.findByRole("heading", { name: "Test Event" })
      await waitFor(() => expect(capturedEventDetailViewProps.onAddToCalendar).toBeDefined())
      await capturedEventDetailViewProps.onAddToCalendar([])
      await waitFor(() => expect(setCalendarAdditionsCalls).toHaveLength(1))
      expect(setCalendarAdditionsCalls[0].changes).toEqual([{ scheduleId: "sched_day", isAddedToCalendar: false }])
    })

    it("directions open is captured with the event id only", async () => {
      live()
      renderIn()
      const link = await screen.findByRole("link", { name: /directionsButtonLabel/ })
      link.addEventListener("click", (e) => e.preventDefault())
      fireEvent.click(link)
      expect(mockPosthogCapture).toHaveBeenCalledWith("event_directions_opened", { eventId: "evt_1" })
    })

    it("the calendar control opens the dialog for a signed-in visitor", async () => {
      live()
      renderIn()
      const calendar = await screen.findByRole("button", { name: "EventDetailsPage.actionCalendarLabel" })
      fireEvent.click(calendar)
      expect(await screen.findByRole("dialog")).toBeInTheDocument()
    })

    it("the calendar control opens the dialog once a signed-out visitor signs in", async () => {
      live()
      mockSession = null
      mockRequestLogin.mockResolvedValueOnce(true)
      renderIn()
      fireEvent.click(await screen.findByRole("button", { name: "EventDetailsPage.actionCalendarLabel" }))
      expect(await screen.findByRole("dialog")).toBeInTheDocument()
    })

    it("a session that ends while the calendar dialog is open keeps the dialog open on confirm", async () => {
      live()
      renderIn()
      const calendar = await screen.findByRole("button", { name: "EventDetailsPage.actionCalendarLabel" })
      // The click opens the dialog with the session of the last render; the render after it sees none.
      mockSession = null
      fireEvent.click(calendar)
      expect(await screen.findByRole("dialog")).toBeInTheDocument()
      await expect(capturedEventDetailViewProps.onAddToCalendar(["sched_1"])).rejects.toThrow()
      expect(mockRequestLogin).toHaveBeenCalled()
      expect(setCalendarAdditionsCalls).toHaveLength(0)
    })

    it("the calendar control asks a signed-out visitor to sign in", async () => {
      live()
      mockSession = null
      renderIn()
      fireEvent.click(await screen.findByRole("button", { name: "EventDetailsPage.actionCalendarLabel" }))
      expect(mockRequestLogin).toHaveBeenCalled()
      expect(screen.queryByRole("dialog")).toBeNull()
    })

    describe("ended event", () => {
      it("page route: notice and a favorite and share row, the ended card at lg, no directions or calendar", async () => {
        ended()
        renderIn()
        expect(await screen.findByText("EventDetailsPage.eventEndedNotice")).toBeInTheDocument()
        const notice = screen.getByText("EventDetailsPage.eventEndedNotice").closest("p")!
        expect(notice.className).toContain("lg:hidden")
        const rows = await waitFor(() => {
          const rs = regions()
          expect(rs).toHaveLength(2)
          return rs
        })
        const aside = rows.find((r) => r.className.includes("lg:w-[352px]"))!
        const row = rows.find((r) => !r.className.includes("lg:w-[352px]"))!
        expect(row.parentElement!.className).toContain("lg:hidden")
        expect(within(aside).getByText("EventDetailsPage.eventEndedLabel")).toBeInTheDocument()
        expect(screen.queryByRole("link", { name: /directionsButtonLabel/ })).toBeNull()
        expect(screen.queryByRole("button", { name: "EventDetailsPage.actionCalendarLabel" })).toBeNull()
      })

      it("page route: fills no slot, so the tab bar stays", async () => {
        ended()
        const { container } = renderIn({ shell: true })
        await screen.findByText("EventDetailsPage.eventEndedNotice")
        expect(slotOf(container).children).toHaveLength(0)
        expect(tabBar(container)).not.toBeNull()
      })

      it("modal route: no footer at any width, the notice and the row always visible", async () => {
        ended()
        renderIn({ modal: true })
        const notice = (await screen.findByText("EventDetailsPage.eventEndedNotice")).closest("p")!
        expect(notice.className).not.toContain("lg:hidden")
        const rs = await waitFor(() => {
          const r = regions()
          expect(r).toHaveLength(1)
          return r
        })
        expect(rs[0].className).not.toContain("sticky")
        expect(screen.getAllByRole("button", { name: /actionFavoriteLabel|actionShareLabel/ })).toHaveLength(2)
      })
    })

    describe("Back (AC 17)", () => {
      it("page route: Back is rendered without list context and goes to Discover", async () => {
        upcoming()
        renderIn()
        const back = await screen.findByRole("button", { name: /EventDetailsPage\.backToList/ })
        fireEvent.click(back)
        expect(mockRouterPush).toHaveBeenCalledWith("/")
        // Owner fix 5: a round 40 px icon button (no visible text) with a 44 px hit area (a pseudo-element), named for the destination.
        expect(back.className).toContain("h-10")
        expect(back.className).toContain("w-10")
        expect(back.className).toContain("rounded-md")
        expect(back.className).toContain("before:-inset-1")
        expect(back).toHaveAttribute("aria-label", "EventDetailsPage.backToList")
        expect(back.textContent).toBe("")
      })

      it("page route: the header is a sticky translucent h-14 row on the overlay-sticky tier, and the side card sticks below it", async () => {
        upcoming()
        renderIn()
        const row = await screen.findByTestId("event-page-header")
        for (const c of ["sticky", "top-3", "h-14", "bg-card", "border-2", "border-ink", "z-overlay-sticky"]) expect(row.className).toContain(c)
        const aside = await waitFor(() => {
          const a = regions().find((el) => el.className.includes("lg:w-[352px]"))
          expect(a).toBeTruthy()
          return a!
        })
        expect(aside.className).toContain("lg:top-20")
      })

      it("page route: scroll-padding-top is set to the row height while mounted and restored on unmount", async () => {
        upcoming()
        document.documentElement.style.scrollPaddingTop = "7px"
        try {
          const { unmount } = renderIn()
          await screen.findByTestId("event-page-header")
          expect(document.documentElement.style.scrollPaddingTop).toBe("4.5rem")
          unmount()
          expect(document.documentElement.style.scrollPaddingTop).toBe("7px")
        } finally {
          document.documentElement.style.scrollPaddingTop = ""
        }
      })

      it("page route: two overlapping mounts (Next/Previous) restore the original value only after the last unmount", async () => {
        upcoming()
        document.documentElement.style.scrollPaddingTop = "7px"
        try {
          const first = renderIn()
          await screen.findByTestId("event-page-header")
          const second = renderIn()
          await waitFor(() => expect(screen.getAllByTestId("event-page-header")).toHaveLength(2))
          first.unmount()
          expect(document.documentElement.style.scrollPaddingTop).toBe("4.5rem")
          second.unmount()
          expect(document.documentElement.style.scrollPaddingTop).toBe("7px")
        } finally {
          document.documentElement.style.scrollPaddingTop = ""
        }
      })

      it("page route: Back has a visible focus ring and Previous and Next sit in the flex row (offsets reset)", async () => {
        upcoming()
        renderIn()
        const header = await screen.findByTestId("event-page-header")
        expect(within(header).getByRole("button", { name: "EventDetailsPage.backToList" }).className).toContain("focus-visible:ring-2")
        for (const name of ["EventDetailsPage.previous", "EventDetailsPage.next"]) {
          const b = within(header).queryByRole("button", { name })
          if (b) {
            expect(b.className).toContain("top-auto")
            expect(b.className).toContain("left-auto")
          }
        }
      })

      it("page route: Previous and Next are round 40 px buttons with the same 44 px hit area, only with list context", async () => {
        upcoming()
        const first = renderIn()
        await screen.findByRole("button", { name: /EventDetailsPage\.backToList/ })
        expect(screen.queryByRole("button", { name: "EventDetailsPage.previous" })).toBeNull()
        expect(screen.queryByRole("button", { name: "EventDetailsPage.next" })).toBeNull()
        first.unmount()
        mockSearchParams = new URLSearchParams("fromList=favorites&favoriteIds=evt_1,evt_2")
        renderIn()
        for (const name of ["EventDetailsPage.previous", "EventDetailsPage.next"]) {
          const b = await screen.findByRole("button", { name })
          for (const c of ["h-10", "w-10", "rounded-md", "before:-inset-1"]) expect(b.className).toContain(c)
        }
      })

      it("with list context Back is still rendered, goes to Discover, and comes before Previous and Next", async () => {
        upcoming()
        mockSearchParams = new URLSearchParams("fromList=favorites&favoriteIds=evt_1,evt_2")
        renderIn()
        const back2 = await screen.findByRole("button", { name: /EventDetailsPage\.backToList/ })
        mockRouterPush.mockClear()
        fireEvent.click(back2)
        expect(mockRouterPush).toHaveBeenCalledWith("/")
        const prev = await screen.findByRole("button", { name: "EventDetailsPage.previous" })
        const next = await screen.findByRole("button", { name: "EventDetailsPage.next" })
        expect(back2.compareDocumentPosition(prev) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
        expect(prev.compareDocumentPosition(next) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      })

      it("keyboard: Tab goes Back, Previous, Next in that order, and the three accessible names differ", async () => {
        upcoming()
        mockSearchParams = new URLSearchParams("fromList=favorites&favoriteIds=evt_1,evt_2")
        renderIn()
        const back = await screen.findByRole("button", { name: /EventDetailsPage\.backToList/ })
        const prev = await screen.findByRole("button", { name: "EventDetailsPage.previous" })
        const next = await screen.findByRole("button", { name: "EventDetailsPage.next" })
        expect(new Set([back, prev, next].map((el) => el.getAttribute("aria-label") ?? el.textContent)).size).toBe(3)
        const user = userEvent.setup()
        // A disabled control (no previous item at the start of the list) is skipped by Tab; the order of the rest is Back, Previous, Next.
        const order = [back, prev, next].filter((el) => !(el as HTMLButtonElement).disabled)
        expect(order[0]).toBe(back)
        order[0].focus()
        for (const el of order.slice(1)) {
          await user.tab()
          expect(el).toHaveFocus()
        }
      })

      it("every icon in the page header and in the modal header is aria-hidden (the real wrapper, not a harness)", async () => {
        upcoming()
        mockSearchParams = new URLSearchParams("fromList=favorites&favoriteIds=evt_1,evt_2")
        const page = renderIn()
        const header = await screen.findByTestId("event-page-header")
        const pageButtons = [
          await within(header).findByRole("button", { name: /EventDetailsPage\.backToList/ }),
          await within(header).findByRole("button", { name: "EventDetailsPage.previous" }),
          await within(header).findByRole("button", { name: "EventDetailsPage.next" }),
        ]
        for (const b of pageButtons) {
          const icons = b.querySelectorAll("svg")
          expect(icons.length).toBeGreaterThan(0)
          icons.forEach((svg) => expect(svg.getAttribute("aria-hidden")).toBe("true"))
        }
        page.unmount()
        renderIn({ modal: true })
        for (const name of ["EventDetailsPage.previous", "EventDetailsPage.next", "EventDetailsPage.backToList"]) {
          const b = await screen.findByRole("button", { name })
          const icons = b.querySelectorAll("svg")
          expect(icons.length).toBeGreaterThan(0)
          icons.forEach((svg) => expect(svg.getAttribute("aria-hidden")).toBe("true"))
        }
      })

      it("modal route (layout fix L10, owner 2026-12-23): Back at every width closes the modal, there is no Close; Previous and Next with list context", async () => {
        upcoming()
        mockSearchParams = new URLSearchParams("fromList=favorites&favoriteIds=evt_1,evt_2")
        renderIn({ modal: true })
        await screen.findByRole("heading", { name: "Test Event" })
        const back = screen.getByRole("button", { name: "EventDetailsPage.backToList" })
        // The prototype's header: Back is always shown (no breakpoint class) and there is no Close button.
        expect(back.className).not.toMatch(/md:hidden|max-md:hidden/)
        expect(screen.queryByRole("button", { name: "EventDetailsPage.closeModal" })).toBeNull()
        // Back closes the modal.
        fireEvent.click(back)
        expect(mockRouterBack).toHaveBeenCalledTimes(1)
        expect(mockRouterPush).not.toHaveBeenCalled()
        expect(await screen.findByRole("button", { name: "EventDetailsPage.previous" })).toBeInTheDocument()
        // The modal's header is its own row, not the page route's row.
        expect(screen.queryByTestId("event-page-header")).toBeNull()
      })

      it("modal route (layout fix L10): the header row is the page row's look across the dialog, sticky, above the content stack, in the order Back, separator, Previous, Next, Favorite, Share, kebab", async () => {
        upcoming()
        mockSearchParams = new URLSearchParams("fromList=favorites&favoriteIds=evt_1,evt_2")
        renderIn({ modal: true })
        const heading = await screen.findByRole("heading", { name: "Test Event" })
        const row = screen.getByTestId("event-modal-header")
        for (const c of ["sticky", "top-0", "-mx-6", "bg-card", "px-6", "pt-3"]) expect(row.className).toContain(c)
        // Owner 2026-12-23: the strip holds the page route's floating card (h-14, 2 px ink border, hard shadow), not a flat row.
        const card = screen.getByTestId("event-modal-header-card")
        expect(row).toContainElement(card)
        for (const c of ["h-14", "rounded-lg", "border-2", "border-ink", "bg-card", "shadow"]) expect(card.className).toContain(c)
        expect(card.className).not.toContain("sticky")
        // The row precedes the content stack and is not inside it (a margin-top above a sticky row would leave a strip).
        const stack = screen.getByTestId("event-detail-stack")
        expect(heading.closest("[data-testid='event-detail-stack']")).toBe(stack)
        expect(stack).not.toBeNull()
        expect(stack).not.toContainElement(row)
        expect(row.compareDocumentPosition(stack) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
        // 16 px between the row and the first block (AC 19): the stack's own mt-4, with no other margin or padding in between.
        expect(stack).toHaveClass("mt-4")
        // Review round 6: no `space-y-*` on the stack, which gave CarouselContent a second 16 px (32 px in all).
        expect(stack.className).not.toMatch(/space-y/)
        // The round buttons are on the page row's tokens, not the raw white and gray classes.
        const names = ["backToList", "previous", "next", "moreActionsButtonLabel"].map((n) => `EventDetailsPage.${n}`)
        const buttons = names.map((name) => screen.getByRole("button", { name }))
        for (const b of buttons) {
          for (const c of ["h-10", "w-10", "rounded-md", "bg-card", "border-ink", "text-card-foreground", "before:-inset-1"]) expect(b.className).toContain(c)
          expect(b.className).not.toMatch(/bg-white|border-gray|text-gray|dark:bg-gray/)
        }
        // Reading and tab order inside the row.
        const all = Array.from(row.querySelectorAll("button, [aria-hidden='true'].w-px"))
        const order = all.map((el) => (el.tagName === "SPAN" ? "|" : el.getAttribute("aria-label")?.replace("EventDetailsPage.", "")))
        // Favorite and Share are in the card at every width (the prototype's header), then the kebab; no Close.
        expect(order).toEqual(["backToList", "|", "previous", "next", "actionFavoriteLabel", "actionShareLabel", "moreActionsButtonLabel"])
        // The separator follows Back at every width and is not announced.
        expect(row.querySelector(".w-px")?.className).not.toMatch(/md:hidden/)
        expect(row.querySelector(".w-px")).toHaveAttribute("aria-hidden", "true")
      })

      it("modal route (owner 2026-12-23): the card shows the EVENT // year pill, no scroll marker, and Favorite and Share at every width for a live event", async () => {
        upcoming()
        renderIn({ modal: true })
        await screen.findByRole("heading", { name: "Test Event" })
        const card = screen.getByTestId("event-modal-header-card")
        // The prototype's pill (the year of the first schedule), decorative, drawn from `sm`.
        const badge = within(card).getByTestId("event-page-header-badge")
        expect(badge).toHaveTextContent("EventDetailsPage.headerBadge")
        expect(badge).toHaveAttribute("aria-hidden", "true")
        // The dialog scrolls its own region: no window scroll-padding marker on the card (the page route's header has one).
        expect(card).not.toHaveAttribute("data-event-page-header")
        const fav = within(card).getByRole("button", { name: "EventDetailsPage.actionFavoriteLabel" })
        // The modal has no side card, so the buttons are not hidden at any width (the page route's are `lg:hidden`).
        expect(fav.parentElement?.className).not.toMatch(/(^|\s)(md|lg):hidden/)
        expect(within(card).getByRole("button", { name: "EventDetailsPage.actionShareLabel" })).toBeInTheDocument()
      })

      it("modal route (owner 2026-12-23): an ended event has no Favorite or Share in the card (the row under the title carries them at every width)", async () => {
        ended()
        renderIn({ modal: true })
        await screen.findByRole("heading", { name: "Test Event" })
        const card = screen.getByTestId("event-modal-header-card")
        expect(within(card).queryByRole("button", { name: "EventDetailsPage.actionFavoriteLabel" })).toBeNull()
        expect(within(card).queryByRole("button", { name: "EventDetailsPage.actionShareLabel" })).toBeNull()
      })

      it("modal route (layout fix L10): without list context there is no separator, Previous or Next, and Back and the kebab remain", async () => {
        upcoming()
        mockSearchParams = new URLSearchParams()
        renderIn({ modal: true })
        await screen.findByRole("heading", { name: "Test Event" })
        const row = screen.getByTestId("event-modal-header")
        expect(row.querySelector(".w-px")).toBeNull()
        expect(within(row).queryByRole("button", { name: "EventDetailsPage.previous" })).toBeNull()
        expect(within(row).getByRole("button", { name: "EventDetailsPage.backToList" })).toBeInTheDocument()
        expect(within(row).getByRole("button", { name: "EventDetailsPage.moreActionsButtonLabel" })).toBeInTheDocument()
        expect(within(row).queryByRole("button", { name: "EventDetailsPage.closeModal" })).toBeNull()
      })

      it("page route (layout fix L9, AC 19): the body and the side card start 16 px below the row below lg and 24 px from lg, with no top margin of their own", async () => {
        live()
        const { container } = renderIn()
        await screen.findByRole("heading", { name: "Test Event" })
        const body = screen.getByRole("heading", { name: "Test Event" }).closest(".mb-6") as HTMLElement
        expect(body).not.toBeNull()
        expect(body.className).not.toMatch(/(^|\s)(my-6|mt-6)(\s|$)/)
        const container6 = body.parentElement!.parentElement as HTMLElement
        // PageContainer's own p-4 sm:p-8 keeps the sides and the bottom; only its top padding is overridden: 16 px, 16 px from sm, 24 px from lg.
        for (const c of ["pt-4", "sm:pt-4", "lg:pt-6"]) expect(container6.className).toContain(c)
        const aside = Array.from(container.querySelectorAll(".lg\\:self-stretch")).find((el) => el.querySelector("[role='region']"))
        expect(aside).toBeTruthy()
        expect((aside as HTMLElement).className).not.toMatch(/(^|\s)(my-6|mt-6)(\s|$)/)
        expect((aside as HTMLElement).className).toContain("mb-6")
      })
    })

    describe("favorite count inside the favorite button (owner fix 2)", () => {
      it("the count is inside the favorite button of the visible variants, not in its name, and updates after a toggle", async () => {
        upcoming()
        renderIn()
        const favs = await screen.findAllByRole("button", { name: "EventDetailsPage.actionFavoriteLabel", hidden: true })
        expect(favs.length).toBeGreaterThan(0)
        for (const f of favs) {
          expect(f).toHaveAttribute("aria-pressed", "false")
          // F7: the figure is drawn by CSS from data-count (not DOM text) and described once by a hidden element outside the button.
          const figure = f.querySelector("[aria-hidden='true'][data-count]")
          expect(figure).not.toBeNull()
          expect(figure!.getAttribute("data-count")).toBe("3")
          expect(f.textContent).not.toMatch(/\d/)
          const described = document.getElementById(f.getAttribute("aria-describedby")!)
          expect(described).not.toBeNull()
          expect(f.contains(described)).toBe(false)
          expect(described!.textContent).toBe("3")
        }
      })

      it("after a toggle the count inside the button shows the server figure (and the name never carries it)", async () => {
        upcoming()
        mockToggleFavoriteCount = 4
        renderIn()
        const favs = await screen.findAllByRole("button", { name: "EventDetailsPage.actionFavoriteLabel", hidden: true })
        const fav = favs.find((f) => f.getAttribute("aria-pressed") === "false")!
        fireEvent.click(fav)
        await waitFor(() => expect(fav).toHaveAttribute("aria-pressed", "true"))
        await waitFor(() => expect(fav.querySelector("[data-count]")!.getAttribute("data-count")).toBe("4"))
        // the name is matched exactly by the role query above ("...actionFavoriteLabel", no figure); the figure is aria-hidden
        expect(screen.queryByRole("button", { name: /actionFavoriteLabel\s*\d/, hidden: true })).toBeNull()
        mockToggleFavoriteCount = 42
      })

      it("a failed toggle rolls the count and the pressed state back", async () => {
        upcoming()
        currentMockEvent.id = "evt_fail"
        renderIn()
        const favs = await screen.findAllByRole("button", { name: "EventDetailsPage.actionFavoriteLabel", hidden: true })
        const fav = favs.find((f) => f.getAttribute("aria-pressed") === "false")!
        fireEvent.click(fav)
        await waitFor(() => expect(screen.getByText("EventDetailsPage.favoriteErrorAnnouncement")).toBeInTheDocument())
        expect(fav).toHaveAttribute("aria-pressed", "false")
        expect(fav.querySelector("[data-count]")!.getAttribute("data-count")).toBe("3")
      })
    })

    describe("modal footer", () => {
      it("renders the footer for a live event as the last row of the dialog, a sibling after the scrolling region, and not the side card", async () => {
        live()
        const { container } = renderIn({ modal: true })
        const footer = await waitFor(() => {
          const f = regions().find((el) => el.className.includes("bg-cta-bar"))
          expect(f).toBeTruthy()
          return f!
        })
        // Layout fix L11 (AC 10): not sticky, no negative margins, opaque, a top border; its wrapper is shrink-0 and the dialog's rounded corners clip it.
        for (const c of ["bg-cta-bar", "border-t-2", "border-ink"]) expect(footer.className).toContain(c)
        expect(footer.className).not.toMatch(/sticky|-mb-6|-mx-6|mt-6|bg-background\//)
        expect(regions().some((el) => el.className.includes("lg:w-[352px]"))).toBe(false)
        // Owner 2026-12-23: the footer is the prototype's bar at every width (dark coral, status line + call to action), shown from lg too (`lg:flex`).
        const footerWrap = footer.parentElement as HTMLElement
        expect(footerWrap).toHaveClass("shrink-0")
        expect(container.lastElementChild).toBe(footerWrap)
        expect(footer).toHaveClass("bg-cta-bar", "lg:flex")
        expect(footer.className).not.toMatch(/lg:hidden/)
        // The scrolling region is the footer's previous sibling and holds the header and the content: the footer is never inside it.
        const scroll = screen.getByTestId("event-modal-scroll")
        expect(footerWrap.previousElementSibling).toBe(scroll)
        expect(scroll).not.toContainElement(footer)
        expect(scroll).toContainElement(screen.getByTestId("event-modal-header"))
        for (const c of ["min-h-0", "flex-1", "overflow-y-auto", "px-6", "pb-6"]) expect(scroll.className).toContain(c)
        expect(scroll.className).not.toMatch(/(^|\s)(pt-\d|p-\d)/)
      })

      it("the footer skeleton is the bar's skeleton: shrink-0, not sticky, shown at every width", async () => {
        server.use(api.query("getEventBySlug", async () => {
          await delay("infinite")
          return HttpResponse.json({ data: {} })
        }))
        const { container, unmount } = renderIn({ modal: true })
        await screen.findAllByRole("status", { name: "EventDetailsPage.actionBarLoadingLabel" })
        // The bar's skeleton at every width (`lg:block` overrides its `lg:hidden`), in a shrink-0 wrapper that is the dialog's last child.
        const statuses = screen.getAllByRole("status", { name: "EventDetailsPage.actionBarLoadingLabel" })
        const skeleton = statuses.find((el) => el.className.includes("bg-cta-bar"))!
        expect(skeleton).toBeTruthy()
        for (const c of ["border-t-2", "lg:block"]) expect(skeleton.className).toContain(c)
        expect(skeleton.className).not.toMatch(/lg:hidden|sticky|-mb-6|-mx-6/)
        expect(container.lastElementChild).toBe(skeleton.parentElement)
        expect(skeleton.parentElement).toHaveClass("shrink-0")
        unmount()
      })
    })

    describe("Share", () => {
      const origShare = (navigator as any).share
      const origClipboard = (navigator as any).clipboard
      afterEach(() => {
        Object.defineProperty(navigator, "share", { value: origShare, configurable: true, writable: true })
        Object.defineProperty(navigator, "clipboard", { value: origClipboard, configurable: true, writable: true })
      })
      const stub = (share: unknown, writeText?: unknown) => {
        Object.defineProperty(navigator, "share", { value: share, configurable: true, writable: true })
        Object.defineProperty(navigator, "clipboard", { value: writeText ? { writeText } : undefined, configurable: true, writable: true })
      }
      const clickShare = async () => fireEvent.click((await screen.findAllByRole("button", { name: "EventDetailsPage.actionShareLabel" }))[0])

      it("uses the native sheet with the title and the own page url only, and captures method native", async () => {
        const share = vi.fn().mockResolvedValue(undefined)
        stub(share)
        live()
        renderIn()
        await clickShare()
        await waitFor(() => expect(share).toHaveBeenCalledTimes(1))
        expect(share).toHaveBeenCalledWith({ title: "Test Event", url: `${window.location.origin}/en/events/test-event` })
        await waitFor(() => expect(mockPosthogCapture).toHaveBeenCalledWith("event_shared", { eventId: "evt_1", method: "native" }))
      })

      it("Story 12.5a: with a Register option on the bar the share payload and the analytics event carry none of it (no option id, host, status or chip)", async () => {
        const share = vi.fn().mockResolvedValue(undefined)
        stub(share)
        upcoming()
        server.use(api.query("GetRegistrationContactOptions", () => HttpResponse.json({ data: { registrationOptions: [{ id: "ro_00000000-0000-4000-8000-0000000000a1", type: "LINK", label: "Sign up", destinationHost: "tickets.example", lowConfidence: true, maskedPhone: null, whatsAppMessage: null }] } })))
        renderIn()
        await screen.findByRole("link", { name: /registerButtonLabel/ })
        await clickShare()
        await waitFor(() => expect(share).toHaveBeenCalledTimes(1))
        const sent = JSON.stringify([share.mock.calls, mockPosthogCapture.mock.calls])
        for (const secret of ["ro_00000000", "tickets.example", "registrationStatus", "registrationChip", "registerButtonLabel", "/go/"]) expect(sent).not.toContain(secret)
      })

      it("a dismissed native sheet announces nothing and captures nothing", async () => {
        stub(vi.fn().mockRejectedValue(Object.assign(new Error("x"), { name: "AbortError" })))
        live()
        renderIn()
        await clickShare()
        await new Promise((r) => setTimeout(r, 50))
        expect(mockPosthogCapture).not.toHaveBeenCalledWith("event_shared", expect.anything())
        expect(screen.queryByText(/shareErrorAnnouncement|shareCopiedAnnouncement/)).toBeNull()
      })

      it("without a native sheet it copies the link and announces it, method copy", async () => {
        const writeText = vi.fn().mockResolvedValue(undefined)
        stub(undefined, writeText)
        live()
        renderIn()
        await clickShare()
        expect(await screen.findByText("EventDetailsPage.shareCopiedAnnouncement")).toBeInTheDocument()
        expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/en/events/test-event`)
        expect(mockPosthogCapture).toHaveBeenCalledWith("event_shared", { eventId: "evt_1", method: "copy" })
      })

      it("a missing clipboard announces the error, never a silent success", async () => {
        stub(undefined, undefined)
        live()
        renderIn()
        await clickShare()
        expect(await screen.findByText("EventDetailsPage.shareErrorAnnouncement")).toBeInTheDocument()
        expect(mockPosthogCapture).not.toHaveBeenCalledWith("event_shared", expect.anything())
      })
    })

    describe("the bottom-bar slot (Story 12.5b)", () => {
      it("a loading event shows the bar skeleton in the slot, then the bar replaces it; the tab bar is never rendered in between", async () => {
        live()
        // Observe the whole document BEFORE the first render, so the first commits are seen too.
        const tabBarSeen: boolean[] = []
        let skeletonSeen = false
        const record = () => {
          tabBarSeen.push(tabBar(document.body) !== null)
          const slot = slotOf(document.body)
          if (slot && within(slot).queryByRole("status", { name: "EventDetailsPage.actionBarLoadingLabel" })) skeletonSeen = true
        }
        const mo = new MutationObserver(record)
        mo.observe(document.body, { childList: true, subtree: true })
        const { container } = renderIn({ shell: true })
        // First commit: the event is still pending, so the skeleton already owns the slot and the tab bar is not rendered.
        const first = within(slotOf(container)).getByRole("status", { name: "EventDetailsPage.actionBarLoadingLabel" })
        expect(first).toHaveAttribute("aria-busy", "true")
        expect(tabBar(container)).toBeNull()
        record()
        await screen.findByRole("heading", { name: "Test Event" })
        await waitFor(() => {
          expect(within(slotOf(container)).queryByRole("region", { name: "EventDetailsPage.actionRegionLabel" })).not.toBeNull()
        })
        record()
        mo.disconnect()
        expect(skeletonSeen).toBe(true)
        expect(tabBarSeen.length).toBeGreaterThan(1)
        expect(tabBarSeen.every((x) => x === false)).toBe(true)
        expect(within(slotOf(container)).queryByRole("status", { name: "EventDetailsPage.actionBarLoadingLabel" })).toBeNull()
        const bar = within(slotOf(container)).getByRole("region", { name: "EventDetailsPage.actionRegionLabel" })
        expect(bar.className).toContain("lg:hidden")
        expect(bar.className).not.toMatch(/\bfixed\b|\bms-|bottom-\d/)
        // The phone bar has no Favorite or Share any more (they are in the floating header).
        expect(within(bar).queryByRole("button", { name: "EventDetailsPage.actionFavoriteLabel" })).toBeNull()
      })

      it("re-suspending (Next and Previous) swaps the bar for the fallback's skeleton and back, and the tab bar never returns", async () => {
        live()
        const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {})
        const gate: { promise: Promise<void> | null; open: () => void } = { promise: null, open: () => {} }
        let poke: () => void = () => {}
        const Gate = () => {
          const [, set] = React.useState(0)
          poke = () => set((n) => n + 1)
          if (gate.promise) throw gate.promise
          return null
        }
        const { container } = render(
          <AppShell isAuthenticated={false} currentPath="/" renderLink={ShellLink} labels={labelsMap}>
            <NuqsTestingAdapter>
              <QueryClientProvider client={queryClient}>
                <React.Suspense fallback={<EventDetailLoading claimBottomBar />}>
                  <Gate />
                  <EventDetailWrapper slug="test-event" isModal={false} />
                </React.Suspense>
              </QueryClientProvider>
            </NuqsTestingAdapter>
          </AppShell>,
        )
        const barRegion = () => within(slotOf(container)).queryByRole("region", { name: "EventDetailsPage.actionRegionLabel" })
        await waitFor(() => expect(barRegion()).not.toBeNull())
        const tabBarSeen: boolean[] = []
        const mo = new MutationObserver(() => tabBarSeen.push(tabBar(document.body) !== null))
        mo.observe(document.body, { childList: true, subtree: true })

        gate.promise = new Promise<void>((resolve) => {
          gate.open = () => {
            gate.promise = null
            resolve()
          }
        })
        act(() => poke())
        // Re-suspended: the fallback owns the slot with the skeleton; the stale bar is gone from the slot.
        await waitFor(() => expect(within(slotOf(container)).queryByRole("status", { name: "EventDetailsPage.actionBarLoadingLabel" })).not.toBeNull())
        // React does not hide portal content, so the stale bar is still in the slot's DOM; the slot's one CSS rule shows only the newest
        // child (the fallback's skeleton). jsdom applies no CSS, so check the rule and the order.
        expect(slotOf(container).className).toContain("[&>:not(:last-child)]:hidden")
        expect(slotOf(container).lastElementChild).toHaveAttribute("role", "status")
        expect(tabBar(container)).toBeNull()

        await act(async () => {
          gate.open()
          await Promise.resolve()
        })
        await waitFor(() => expect(barRegion()).not.toBeNull())
        expect(within(slotOf(container)).queryByRole("status", { name: "EventDetailsPage.actionBarLoadingLabel" })).toBeNull()
        expect(slotOf(container).children).toHaveLength(1)
        mo.disconnect()
        expect(tabBar(container)).toBeNull()
        expect(tabBarSeen.every((x) => x === false)).toBe(true)
        expect(errorSpy.mock.calls.some((c) => /claim/i.test(String(c[0])))).toBe(false)
        errorSpy.mockRestore()
      })

      it("the not-found view claims nothing", async () => {
        server.use(api.query("getEventBySlug", () => HttpResponse.json({ data: { eventBySlug: null } })))
        const { container } = renderIn({ shell: true })
        await screen.findByText("EventDetailsPage.notFoundTitle")
        expect(slotOf(container).children).toHaveLength(0)
        expect(tabBar(container)).not.toBeNull()
      })

      it("a failed load claims nothing and keeps the tab bar", async () => {
        server.use(api.query("getEventBySlug", () => HttpResponse.json({ errors: [{ message: "boom" }] })))
        const { container } = renderIn({ shell: true })
        await waitFor(() => expect(screen.queryByRole("status", { name: "EventDetailsPage.actionBarLoadingLabel" })).toBeNull())
        await waitFor(() => expect(slotOf(container).children).toHaveLength(0))
        expect(tabBar(container)).not.toBeNull()
        expect(screen.queryByRole("region", { name: "EventDetailsPage.actionRegionLabel" })).toBeNull()
      })

      it("the hidden-after-report view claims nothing", async () => {
        currentMockEvent.isHiddenForCurrentUser = true as any
        const { container } = renderIn({ shell: true })
        await screen.findByRole("heading", { name: "EventDetailsPage.hiddenAfterReportTitle" })
        expect(slotOf(container).children).toHaveLength(0)
        expect(tabBar(container)).not.toBeNull()
      })

      it("the modal route never claims the slot", async () => {
        live()
        const { container } = renderIn({ shell: true, modal: true })
        await screen.findByRole("heading", { name: "Test Event" })
        expect(slotOf(container).children).toHaveLength(0)
        expect(tabBar(container)).not.toBeNull()
      })

      it("unmounting releases the slot: the tab bar is back", async () => {
        live()
        const { container, rerender } = renderIn({ shell: true })
        await waitFor(() => expect(within(slotOf(container)).queryByRole("region")).not.toBeNull())
        rerender(
          <AppShell isAuthenticated={false} currentPath="/" renderLink={ShellLink} labels={labelsMap}><div /></AppShell>,
        )
        expect(slotOf(container).children).toHaveLength(0)
        expect(tabBar(container)).not.toBeNull()
      })
    })

    it("the 60 s refresh moves an upcoming event past the start to a started one, and the tick clears on unmount", async () => {
      vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] })
      vi.setSystemTime(new Date("2026-08-01T11:59:30Z"))
      // One schedule in UTC, starting two days from now.
      setSchedules({ eventStartDate: "2026-08-03", eventStartTime: "12:00:00" })
      const { unmount } = renderIn()
      const findAside = () => regions().find((el) => el.className.includes("lg:w-[352px]"))
      await waitFor(() => expect(findAside()).toBeTruthy(), { timeout: 3000 })
      // STARTS_SOON is more than 24 h away here (two days), so the primary is Add to Calendar, and Calendar is not a separate control.
      await waitFor(() => expect(within(findAside()!).getByRole("button", { name: "EventDetailsPage.addToCalendarButtonLabel" })).toBeInTheDocument(), { timeout: 3000 })
      expect(within(findAside()!).queryByRole("link", { name: /directionsButtonLabel/ })).toBeNull()
      // Cross into the 24 h window: the primary becomes Directions with no reload and no other trigger than the tick.
      vi.setSystemTime(new Date("2026-08-02T12:00:30Z"))
      await vi.advanceTimersByTimeAsync(60_000)
      await waitFor(() => expect(within(findAside()!).getByRole("link", { name: /directionsButtonLabel/ })).toBeInTheDocument())
      expect(within(findAside()!).queryByRole("button", { name: "EventDetailsPage.addToCalendarButtonLabel" })).toBeNull()
      const before = vi.getTimerCount()
      unmount()
      expect(vi.getTimerCount()).toBeLessThan(before)
    })

    it("a live event that ends while the page is open releases the bar and shows the ended state", async () => {
      vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] })
      vi.setSystemTime(new Date("2026-08-01T10:00:00Z"))
      setSchedules({ eventStartDate: "2026-08-01", eventStartTime: "09:00:00", eventEndDate: "2026-08-01", eventEndTime: "11:00:00" })
      const { container } = renderIn({ shell: true })
      await waitFor(() => expect(within(slotOf(container)).queryByRole("region", { name: "EventDetailsPage.actionRegionLabel" })).not.toBeNull(), { timeout: 3000 })
      expect(tabBar(container)).toBeNull()
      await vi.advanceTimersByTimeAsync(2 * 60 * 60 * 1000)
      await waitFor(() => expect(screen.getByText("EventDetailsPage.eventEndedNotice")).toBeInTheDocument())
      expect(slotOf(container).children).toHaveLength(0)
      expect(tabBar(container)).not.toBeNull()
    })

    it("layout fix L1: the page route's header row is above the page card, outside the carousel and the page container, with plain Previous and Next", async () => {
      upcoming()
      const { container } = renderIn()
      const row = await screen.findByTestId("event-page-header")
      expect(row.closest("[class*='rounded-xl']")).toBeNull()
      expect(row.parentElement!.closest("[class*='max-w-']")).toBeNull()
      expect(row.closest("[aria-roledescription='carousel']")).toBeNull()
      expect(container.querySelectorAll("[data-event-page-header]")).toHaveLength(1)
      expect(row.className).toContain("bg-card")
      expect(within(row).getByRole("button", { name: "EventDetailsPage.backToList" })).toBeInTheDocument()
    })

    it("layout fix L3: a LIVE event shows the status line left of the phone bar's button (one row), with and without an end date", async () => {
      live()
      renderIn({ shell: true })
      await waitFor(() => expect(screen.getAllByText(/EventDetailsPage\.liveStatusUntil/).length).toBeGreaterThan(0))
      const bar = regions().find((el) => el.className.includes("lg:hidden"))!
      expect(within(bar).getByText(/liveStatusUntil/)).toBeInTheDocument()
      expect(bar.className).toContain("h-[calc(4.375rem+env(safe-area-inset-bottom))]")
      // Only the bar carries it.
      expect(regions().filter((el) => /liveStatus/.test(el.textContent ?? ""))).toHaveLength(1)
    })

    it("layout fix L3: a LIVE event with no end date shows the line without the until part", async () => {
      live({ eventStartDate: "2026-08-01", eventEndDate: null })
      renderIn({ shell: true })
      await waitFor(() => expect(screen.getAllByText("EventDetailsPage.liveStatusNow").length).toBeGreaterThan(0))
    })

    it("layout fix L3: upcoming and ended events have no status line and the 64 px bar", async () => {
      upcoming()
      renderIn({ shell: true })
      await screen.findByRole("heading", { name: "Test Event" })
      await waitFor(() => expect(regions().length).toBeGreaterThan(0))
      expect(screen.queryByText(/liveStatus/)).toBeNull()
      const bar = regions().find((el) => el.className.includes("lg:hidden"))!
      expect(bar.className).toContain("h-[calc(4rem+2px+env(safe-area-inset-bottom))]")
    })

    it("layout fix L3: an ended event has no status line", async () => {
      ended()
      renderIn({ shell: true })
      await screen.findByText("EventDetailsPage.eventEndedNotice")
      expect(screen.queryByText(/liveStatus/)).toBeNull()
    })

    it("layout fix L4: the modal footer of a live event is one row with the trust line inside the Directions link", async () => {
      live()
      renderIn({ modal: true })
      const footer = await waitFor(() => {
        const f = regions().find((el) => el.className.includes("bg-cta-bar"))
        expect(f).toBeTruthy()
        return f!
      })
      // The primary slot is a skeleton until the registration read settles (Story 12.5a), then the one-row LIVE bar.
      const link = await within(footer).findByRole("link", { name: /directionsButtonLabel/ })
      expect(footer.className).toContain("h-[calc(4.375rem+env(safe-area-inset-bottom))]")
      expect(link).toHaveTextContent("EventDetailsPage.directionsTrustLine")
    })

    describe("Story 12.5a: the Register call to action", () => {
      const LINK_A = "ro_00000000-0000-4000-8000-0000000000a1"
      const LINK_B = "ro_00000000-0000-4000-8000-0000000000b2"
      const option = (over: Record<string, unknown> = {}) => ({
        id: LINK_A, type: "LINK", label: "Sign up", destinationHost: "tickets.example", lowConfidence: false, maskedPhone: null, whatsAppMessage: null, ...over,
      })
      const withOptions = (options: unknown[], delayMs = 0) =>
        server.use(api.query("GetRegistrationContactOptions", async () => {
          if (delayMs) await new Promise((r) => setTimeout(r, delayMs))
          return HttpResponse.json({ data: { registrationOptions: options } })
        }))
      const aside = async () => waitFor(() => {
        const r = regions().find((el) => el.className.includes("lg:w-[352px]"))
        expect(r).toBeTruthy()
        return r!
      })
      const registrationRow = (over: Record<string, unknown> = {}) => ({
        eventStartDate: "2026-07-30", eventEndDate: "2026-08-05", stage: "registration", title: "Registration", displayIsDummy: false, isDisplay: true, isMainSchedule: false, ...over,
      })

      it("pending: a skeleton (status, busy, localized label) fills the primary slot of the side card and the bar, then Register replaces it", async () => {
        upcoming()
        withOptions([option()], 150)
        renderIn()
        const card = await aside()
        const skeletons = await screen.findAllByRole("status", { name: "EventDetailsPage.registerLoadingLabel" })
        expect(skeletons.length).toBeGreaterThanOrEqual(1)
        expect(skeletons[0]).toHaveAttribute("aria-busy", "true")
        expect(within(card).queryByRole("button", { name: "EventDetailsPage.addToCalendarButtonLabel" })).toBeNull()
        const link = await within(card).findByRole("link", { name: /EventDetailsPage\.registerButtonLabel/ })
        expect(link).toHaveAttribute("href", `/go/${LINK_A}`)
        expect(link).toHaveAttribute("target", "_blank")
        expect(screen.queryByRole("status", { name: "EventDetailsPage.registerLoadingLabel" })).toBeNull()
      })

      it("error is no options: the bar works as before (Add to Calendar for an upcoming event)", async () => {
        upcoming()
        server.use(api.query("GetRegistrationContactOptions", () => HttpResponse.json({ errors: [{ message: "boom" }] })))
        renderIn()
        const card = await aside()
        expect(await within(card).findByRole("button", { name: "EventDetailsPage.addToCalendarButtonLabel" }, { timeout: 4000 })).toBeInTheDocument()
        expect(within(card).queryByRole("link", { name: /registerButtonLabel/ })).toBeNull()
      })

      it("empty: the bar works as before (Directions for a live event with a place)", async () => {
        live()
        withOptions([])
        renderIn()
        expect(await within(await aside()).findByRole("link", { name: /directionsButtonLabel/ })).toBeInTheDocument()
      })

      it("one option: Register in the side card and the bar, the host in the name and on screen, Directions is gone", async () => {
        live()
        withOptions([option()])
        renderIn({ shell: true })
        const card = await aside()
        const link = await within(card).findByRole("link", { name: /registerButtonLabel/ })
        expect(link.getAttribute("aria-label")).toContain("EventDetailsPage.registerDestinationText")
        expect(link.getAttribute("aria-label")).toContain("EventDetailsPage.linkOpensNewTabLabel")
        expect(within(card).getByText("EventDetailsPage.registerDestinationText")).toBeInTheDocument()
        expect(within(card).queryByRole("link", { name: /directionsButtonLabel/ })).toBeNull()
        const bar = regions().find((el) => el.className.includes("lg:hidden"))!
        expect(within(bar).getByRole("link", { name: /registerButtonLabel/ })).toHaveAttribute("href", `/go/${LINK_A}`)
      })

      it("the button text comes from the event type, never from the option label", async () => {
        mockIntlMessages = enMessages as never
        mockLocale = "en"
        currentMockEvent.types = ["WORKSHOP"] as any
        upcoming()
        withOptions([option({ label: "Anything the organizer typed" })])
        renderIn()
        const link = await screen.findByRole("link", { name: /Join workshop/ })
        expect(link.textContent).not.toContain("Anything the organizer typed")
        mockIntlMessages = null
      })

      // Story 12.6 Part B (owner gate 2026-12-24): the "Harga" section, the "from" line in the side card and the sheet header.
      const tiers = (...items: Array<Record<string, unknown>>) =>
        items.map((i) => ({ kind: "VARIANT", audience: "PUBLIC", conditions: null, price: null, startDate: null, endDate: null, lowConfidence: false, ...i }))
      // With the real messages the region name is translated, so the side card is found by its class.
      const realAside = async () =>
        waitFor(() => {
          const card = screen.getAllByRole("region").find((el) => el.className.includes("lg:w-[352px]"))
          expect(card).toBeTruthy()
          return card as HTMLElement
        })
      const setTiers = (list: unknown[], fromPrice: number | null) => {
        ;(currentMockEvent as any).eventTiers = list
        ;(currentMockEvent as any).fromPrice = fromPrice
      }

      it("English: the price section sits between About and the schedule, shows two rows collapsed, cheapest first, vendor and ended last", async () => {
        mockIntlMessages = enMessages as never
        mockLocale = "en"
        upcoming()
        setTiers(
          tiers(
            { label: "Pre-sale", price: 20000, endDate: "2026-07-01" },
            { label: "Booth", audience: "VENDOR", price: 100000 },
            { label: "Regular", price: 75000 },
            { label: "Early bird", price: 50000, conditions: "First 100 tickets" },
          ),
          50000,
        )
        renderIn()
        const heading = await screen.findByRole("heading", { name: "Price" })
        const section = heading.closest("section") as HTMLElement
        expect(within(section).getAllByRole("listitem")).toHaveLength(2)
        const names = within(section).getAllByRole("listitem").map((li) => li.textContent ?? "")
        expect(names[0]).toContain("Early bird")
        expect(names[0]).toContain("First 100 tickets")
        expect(names[1]).toContain("Regular")
        const toggle = within(section).getByRole("button", { name: "Show all prices (4)" })
        await userEvent.click(toggle)
        const all = within(section).getAllByRole("listitem").map((li) => li.textContent ?? "")
        expect(all[2]).toContain("Booth")
        expect(all[3]).toContain("Pre-sale")
        expect(all[3]).toContain("Ended")
        expect(within(section).getByText(/^From Rp\s50,000$/)).toBeInTheDocument()
      })

      it("Indonesian: 'Harga', 'Mulai dari Rp 50.000' in the side card, and no button carries a price", async () => {
        mockIntlMessages = idMessages as never
        mockLocale = "id"
        upcoming()
        setTiers(tiers({ label: "Early bird", price: 50000 }), 50000)
        withOptions([option()])
        renderIn()
        expect(await screen.findByRole("heading", { name: "Harga" })).toBeInTheDocument()
        const card = await realAside()
        expect(within(card).getByText(/Mulai dari\s+Rp\s*50\.000/)).toBeInTheDocument()
        for (const control of [...within(card).queryAllByRole("button"), ...within(card).queryAllByRole("link")]) expect(control.textContent).not.toMatch(/Rp/)
      })

      // Review round 3: the section counts "today" in the EVENT's zone (like the API's `fromPrice`), with the viewer's zone only as the fallback.
      const meWithTimezone = (timezone: string, gate?: Promise<void>) =>
        server.use(
          api.query("me", async () => {
            if (gate) await gate
            return HttpResponse.json({ data: { me: { id: "u_1", email: "test@example.com", role: currentMockMeRole, timezone } } })
          }),
        )
      const zoneTiers = () =>
        tiers({ label: "Flash sale", price: 20000, endDate: "2026-08-01" }, { label: "Regular", price: 75000 })

      it("a tier ending today in the viewer's zone but already past in the event's zone is drawn as ended (the event's zone decides)", async () => {
        mockIntlMessages = enMessages as never
        mockLocale = "en"
        // 12:00 UTC: 2026-08-02 in Kiritimati (the event's zone) and still 2026-08-01 in Pago Pago (the viewer's zone).
        vi.setSystemTime(new Date("2026-08-01T12:00:00Z"))
        meWithTimezone("Pacific/Pago_Pago")
        setSchedules({ eventStartDate: "2026-09-01", timezone: "Pacific/Kiritimati" })
        setTiers(zoneTiers(), 75000)
        renderIn()
        const section = ((await screen.findByRole("heading", { name: "Price" })).closest("section")) as HTMLElement
        // Viewer's zone would keep "Flash sale" active and first (cheapest); the event's zone puts it last, under the ended group.
        const rows = within(section).getAllByRole("listitem").map((li) => li.textContent ?? "")
        expect(rows).toHaveLength(2)
        expect(rows[0]).toContain("Regular")
        expect(rows[1]).toContain("Flash sale")
        expect(rows[1]).toContain("Ended")
      })

      it("the reverse: still today in the event's zone (past in the viewer's zone) keeps the tier active", async () => {
        mockIntlMessages = enMessages as never
        mockLocale = "en"
        // 12:00 UTC: 2026-08-01 in Pago Pago (the event's zone) and 2026-08-02 in Kiritimati (the viewer's zone).
        vi.setSystemTime(new Date("2026-08-01T12:00:00Z"))
        meWithTimezone("Pacific/Kiritimati")
        setSchedules({ eventStartDate: "2026-09-01", timezone: "Pacific/Pago_Pago" })
        setTiers(zoneTiers(), 20000)
        renderIn()
        const section = ((await screen.findByRole("heading", { name: "Price" })).closest("section")) as HTMLElement
        const rows = within(section).getAllByRole("listitem").map((li) => li.textContent ?? "")
        expect(rows[0]).toContain("Flash sale")
        expect(rows[0]).not.toContain("Ended")
      })

      it("holds the section back until the viewer's zone has settled: no 'Price' heading first, then the right grouping at once", async () => {
        mockIntlMessages = enMessages as never
        mockLocale = "en"
        vi.setSystemTime(new Date("2026-08-01T12:00:00Z"))
        let release!: () => void
        meWithTimezone("Pacific/Pago_Pago", new Promise<void>((resolve) => { release = resolve }))
        setSchedules({ eventStartDate: "2026-09-01", timezone: "Pacific/Kiritimati" })
        setTiers(zoneTiers(), 75000)
        renderIn()
        // The page is up (its heading is drawn), but the section is not drawn while the zone is unsettled.
        await screen.findAllByText("Test Event")
        await new Promise((resolve) => setTimeout(resolve, 100))
        expect(screen.queryByRole("heading", { name: "Price" })).toBeNull()
        release()
        const section = ((await screen.findByRole("heading", { name: "Price" })).closest("section")) as HTMLElement
        // First paint of the section is already the final order: no re-sort afterwards.
        expect(within(section).getAllByRole("listitem")[0].textContent).toContain("Regular")
      })

      it("no tiers: no section and no line; the served fromPrice is shown as it is (never recomputed)", async () => {
        upcoming()
        withOptions([option()])
        renderIn()
        await aside()
        expect(screen.queryByRole("heading", { name: "EventDetailsPage.pricesHeading" })).toBeNull()
        expect(screen.queryByText(/priceFromText/)).toBeNull()
      })

      it("a tier without a price shows its label only, and a low-confidence tier carries the mark", async () => {
        mockIntlMessages = enMessages as never
        mockLocale = "en"
        upcoming()
        setTiers(tiers({ label: "Open to all" }, { label: "Poster price", price: 10000, lowConfidence: true }), 10000)
        renderIn()
        const section = ((await screen.findByRole("heading", { name: "Price" })).closest("section")) as HTMLElement
        expect(within(section).getByText("Open to all")).toBeInTheDocument()
        expect(within(section).getByText("Read from the image, please check")).toBeInTheDocument()
        expect(within(section).queryByRole("button")).toBeNull()
      })

      it("the sheet header shows the served 'from' price under the title", async () => {
        mockIntlMessages = enMessages as never
        mockLocale = "en"
        upcoming()
        setTiers(tiers({ label: "Early bird", price: 50000 }), 50000)
        withOptions([option({ id: LINK_B, destinationHost: "z.example", label: null }), option({ id: LINK_A })])
        renderIn()
        const card = await realAside()
        await userEvent.click(await within(card).findByRole("button", { name: /Choose registration/ }))
        const dialog = await screen.findByRole("dialog", { name: "Choose registration" })
        expect(within(dialog).getByText(/^From Rp\s50,000$/)).toBeInTheDocument()
        await userEvent.keyboard("{Escape}")
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
      })

      // Story 12.6 Part A (lifts the 12.5a rule "only the primary option is shown", owner 2026-12-23).
      describe("Story 12.6 Part A: the sheet of several options", () => {
        // A sheet left open by a test must not leak Radix's body lock into the next one.
        // jsdom has no layout: every element reports no box, so the focus return would see the opener as hidden. A test that needs a hidden one overrides it.
        const realGetClientRects = HTMLElement.prototype.getClientRects
        beforeEach(() => {
          document.body.style.pointerEvents = ""
          document.body.removeAttribute("data-scroll-locked")
          HTMLElement.prototype.getClientRects = function (this: HTMLElement) {
            return (this.hasAttribute("data-registration-options-trigger") ? [{}] : realGetClientRects.call(this)) as unknown as DOMRectList
          }
        })
        afterEach(() => {
          HTMLElement.prototype.getClientRects = realGetClientRects
          document.body.style.pointerEvents = ""
          document.body.removeAttribute("data-scroll-locked")
        })
        // Every test closes the sheet it opened before it ends: a portal still mounted when the file's outer afterEach empties the body cannot be removed.
        const sheetIt = (name: string, fn: () => Promise<void>) =>
          it(name, async () => {
            try {
              await fn()
            } finally {
              const sheetName = "EventDetailsPage.registrationSheetTitle"
              if (screen.queryByRole("dialog", { name: sheetName })) {
                await userEvent.keyboard("{Escape}")
                await waitFor(() => expect(screen.queryByRole("dialog", { name: sheetName })).toBeNull())
              }
            }
          })
        const optionsButton = () => screen.getAllByRole("button", { name: /registrationChooseButton/ })
        const openFromAside = async () => {
          const card = await aside()
          const button = await within(card).findByRole("button", { name: /registrationChooseButton/ })
          await userEvent.click(button)
          return { card, button }
        }
        const two = () => [option({ id: LINK_B, destinationHost: "z.example", label: null }), option({ id: LINK_A })]

        sheetIt("one option keeps the Register anchor and has no sheet button", async () => {
          upcoming()
          withOptions([option()])
          renderIn()
          const card = await aside()
          await within(card).findByRole("link", { name: /registerButtonLabel/ })
          expect(screen.queryByRole("button", { name: /registrationChooseButton/ })).toBeNull()
          expect(screen.queryByRole("dialog")).toBeNull()
        })

        sheetIt("two options: the side card and the bar show the sheet button (no Register link, no host line), and the sheet lists both rows in the domain order with /go/ anchors", async () => {
          upcoming()
          withOptions(two())
          renderIn()
          const card = await aside()
          await within(card).findByRole("button", { name: /registrationChooseButton/ })
          expect(optionsButton().length).toBeGreaterThanOrEqual(1)
          expect(within(card).queryByRole("link", { name: /registerButtonLabel/ })).toBeNull()
          expect(within(card).queryByText("EventDetailsPage.registerDestinationText")).toBeNull()
          expect(screen.queryByRole("dialog")).toBeNull()
          await openFromAside()
          const dialog = await screen.findByRole("dialog", { name: "EventDetailsPage.registrationSheetTitle" })
          const hrefs = within(dialog).getAllByRole("link").map((a) => a.getAttribute("href"))
          expect(hrefs).toEqual([`/go/${LINK_A}`, `/go/${LINK_B}`])
          expect(within(dialog).getAllByRole("heading", { level: 3 })[1]).toHaveTextContent("EventDetailsPage.registrationOptionFallbackTitle")
          for (const a of within(dialog).getAllByRole("link")) {
            expect(a).toHaveAttribute("target", "_blank")
            expect(a).toHaveAttribute("rel", "noopener noreferrer")
          }
        })

        sheetIt("one request only: the sheet and the contact section share it", async () => {
          upcoming()
          let calls = 0
          server.use(api.query("GetRegistrationContactOptions", () => {
            calls += 1
            return HttpResponse.json({ data: { registrationOptions: two() } })
          }))
          renderIn()
          await openFromAside()
          await screen.findByRole("dialog")
          expect(calls).toBe(1)
        })

        sheetIt("Escape closes the sheet and focus returns to the control that opened it", async () => {
          upcoming()
          withOptions(two())
          renderIn()
          const { button } = await openFromAside()
          await screen.findByRole("dialog")
          await userEvent.keyboard("{Escape}")
          await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
          expect(document.activeElement).toBe(button)
          expect(mockRouterBack).not.toHaveBeenCalled()
        })

        sheetIt("focus goes to the visible sibling when the opener is hidden when the sheet closes (the bar and the side card swap at lg)", async () => {
          upcoming()
          withOptions(two())
          renderIn({ shell: true })
          await within(await aside()).findByRole("button", { name: /registrationChooseButton/ })
          await waitFor(() => expect(optionsButton().length).toBeGreaterThanOrEqual(2))
          const buttons = optionsButton()
          const { button } = await openFromAside()
          const sibling = buttons.find((b) => b !== button)!
          await screen.findByRole("dialog")
          HTMLElement.prototype.getClientRects = function (this: HTMLElement) {
            return (this === button ? [] : [{}]) as unknown as DOMRectList
          }
          await userEvent.keyboard("{Escape}")
          await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
          expect(document.activeElement).toBe(sibling)
        })

        sheetIt("in the popup: the sheet opens from the popup's bar, Escape closes only the sheet, the popup stays open and router.back is not called", async () => {
          upcoming()
          withOptions(two())
          const onPopupOpenChange = vi.fn()
          render(
            <NuqsTestingAdapter>
              <QueryClientProvider client={queryClient}>
                <RadixDialog.Root open onOpenChange={onPopupOpenChange}>
                  <RadixDialog.Content aria-describedby={undefined}>
                    <RadixDialog.Title>Popup</RadixDialog.Title>
                    <EventDetailWrapper slug="test-event" isModal />
                  </RadixDialog.Content>
                </RadixDialog.Root>
              </QueryClientProvider>
            </NuqsTestingAdapter>,
          )
          const bar = await waitFor(() => {
            const r = regions().find((el) => el.className.includes("lg:flex"))
            expect(r).toBeTruthy()
            return r!
          })
          await userEvent.click(await within(bar).findByRole("button", { name: /registrationChooseButton/ }))
          await screen.findByRole("dialog", { name: "EventDetailsPage.registrationSheetTitle" })
          await userEvent.keyboard("{Escape}")
          await waitFor(() => expect(screen.queryByRole("dialog", { name: "EventDetailsPage.registrationSheetTitle" })).toBeNull())
          expect(screen.getByRole("dialog", { name: "Popup" })).toBeInTheDocument()
          expect(onPopupOpenChange).not.toHaveBeenCalled()
          expect(mockRouterBack).not.toHaveBeenCalled()
        })

        sheetIt("an event whose registration has closed: every row is dimmed with the closed chip and text, none hidden, and its link is kept with the closed action text", async () => {
          setSchedules({ eventStartDate: "2026-09-01" }, registrationRow({ eventStartDate: "2026-07-01", eventEndDate: "2026-07-10" }))
          withOptions(two())
          renderIn()
          await openFromAside()
          const dialog = await screen.findByRole("dialog")
          const rows = within(dialog).getAllByRole("listitem")
          expect(rows).toHaveLength(2)
          for (const row of rows) {
            expect(row).toHaveAttribute("data-closed", "true")
            expect(within(row).getByText("EventDetailsPage.registrationOptionClosedChip")).toBeInTheDocument()
            expect(within(row).getByText("EventDetailsPage.registrationOptionClosedText")).toBeInTheDocument()
            expect(within(row).getByRole("link")).toHaveTextContent("EventDetailsPage.registrationOptionClosedAction")
            expect(within(row).getByRole("link").getAttribute("href")).toMatch(/^\/go\//)
          }
        })

        sheetIt("a running window gives every row the same until-chip; no registration row gives no chip and no closed state", async () => {
          setSchedules({ eventStartDate: "2026-09-01" }, registrationRow())
          withOptions(two())
          const first = renderIn()
          await openFromAside()
          const dialog = await screen.findByRole("dialog")
          expect(within(dialog).getAllByText("EventDetailsPage.registrationOptionUntilChip")).toHaveLength(2)
          expect(within(dialog).queryByText("EventDetailsPage.registrationOptionClosedText")).toBeNull()
          first.unmount()
          cleanup()
          upcoming()
          renderIn()
          await openFromAside()
          const unknown = await screen.findByRole("dialog")
          expect(unknown.querySelector("[data-chip]")).toBeNull()
          expect(unknown.querySelector("[data-closed]")).toBeNull()
        })

        sheetIt("a shortener and a low-confidence option show their caution and mark in their own rows, with the post link as a sibling of the action", async () => {
          upcoming()
          currentMockEvent.originalPostUrl = "https://posts.example/p/1"
          withOptions([option({ id: LINK_A, destinationHost: "bit.ly" }), option({ id: LINK_B, destinationHost: "z.example", lowConfidence: true })])
          renderIn()
          await openFromAside()
          const dialog = await screen.findByRole("dialog")
          expect(within(dialog).getByText("EventDetailsPage.destinationCautionText")).toBeInTheDocument()
          expect(within(dialog).getByText("EventDetailsPage.registerLowConfidenceMark")).toBeInTheDocument()
          const post = within(dialog).getByRole("link", { name: "EventDetailsPage.viewOriginalPostLabel" })
          expect(post).toHaveAttribute("href", "https://posts.example/p/1")
          expect(post.closest('a[href^="/go/"]')).toBeNull()
        })

        sheetIt("Next or Previous closes the sheet and never carries the previous event's options", async () => {
          upcoming()
          server.use(api.query("GetRegistrationContactOptions", async ({ variables }) => {
            if (variables.eventId === "evt_2") await new Promise((r) => setTimeout(r, 300))
            return HttpResponse.json({ data: { registrationOptions: [option({ id: variables.eventId === "evt_2" ? LINK_B : LINK_A }), option({ id: `${variables.eventId === "evt_2" ? LINK_B : LINK_A}x`, destinationHost: "z.example" })] } })
          }))
          const ui = (slug: string) => (
            <NuqsTestingAdapter>
              <QueryClientProvider client={queryClient}>
                <EventDetailWrapper slug={slug} isModal={false} />
              </QueryClientProvider>
            </NuqsTestingAdapter>
          )
          const { rerender } = render(ui("test-event"))
          await openFromAside()
          await screen.findByRole("dialog")
          currentMockEvent = { ...currentMockEvent, id: "evt_2", slug: "other-event", eventName: "Other Event" } as any
          rerender(ui("other-event"))
          await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
          expect(document.body.innerHTML).not.toContain(LINK_A)
          await within(await aside()).findByRole("button", { name: /registrationChooseButton/ })
          expect(screen.queryByRole("dialog")).toBeNull()
        })

        sheetIt("an ended event never shows the sheet", async () => {
          ended()
          withOptions(two())
          renderIn()
          await screen.findByRole("heading", { name: "Test Event" })
          // A positive signal, not a fixed wait: every request has settled before the absence is asserted.
          await waitFor(() => expect(queryClient.isFetching()).toBe(0))
          expect(screen.queryByRole("button", { name: /registrationChooseButton/ })).toBeNull()
          expect(screen.queryByRole("dialog")).toBeNull()
        })

        sheetIt("a failed options read gives no sheet button and no sheet (an error is no option)", async () => {
          upcoming()
          server.use(api.query("GetRegistrationContactOptions", () => HttpResponse.json({ errors: [{ message: "boom" }] })))
          renderIn()
          await screen.findByRole("heading", { name: "Test Event" })
          await waitFor(() => expect(queryClient.isFetching()).toBe(0))
          expect(screen.queryByRole("button", { name: /registrationChooseButton/ })).toBeNull()
          expect(screen.queryByRole("dialog")).toBeNull()
        })

        sheetIt("when a refetch leaves fewer than two options while the sheet is open, the sheet closes and its opener is gone", async () => {
          upcoming()
          let current: unknown[] = two()
          server.use(api.query("GetRegistrationContactOptions", () => HttpResponse.json({ data: { registrationOptions: current } })))
          renderIn()
          await openFromAside()
          await screen.findByRole("dialog")
          current = [option()]
          await act(async () => {
            await queryClient.invalidateQueries()
          })
          await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
          expect(screen.queryByRole("button", { name: /registrationChooseButton/ })).toBeNull()
          expect(document.body.style.pointerEvents).not.toBe("none")
        })

        sheetIt("a click inside the sheet does not reach the page behind it", async () => {
          upcoming()
          withOptions(two())
          const onPointer = vi.fn()
          render(
            <NuqsTestingAdapter>
              <QueryClientProvider client={queryClient}>
                <div onPointerDown={onPointer} onTouchStart={onPointer}>
                  <EventDetailWrapper slug="test-event" isModal={false} />
                </div>
              </QueryClientProvider>
            </NuqsTestingAdapter>,
          )
          await openFromAside()
          const dialog = await screen.findByRole("dialog")
          onPointer.mockClear()
          await userEvent.pointer({ keys: "[MouseLeft]", target: within(dialog).getAllByRole("heading", { level: 3 })[0] })
          expect(onPointer).not.toHaveBeenCalled()
        })
      })

      it("a low-confidence option shows the mark and a link to the original post", async () => {
        upcoming()
        currentMockEvent.originalPostUrl = "https://posts.example/p/1"
        withOptions([option({ lowConfidence: true })])
        renderIn()
        const card = await aside()
        expect(await within(card).findByText("EventDetailsPage.registerLowConfidenceMark")).toBeInTheDocument()
        expect(within(card).getByRole("link", { name: "EventDetailsPage.viewOriginalPostLabel" })).toHaveAttribute("href", "https://posts.example/p/1")
      })

      it("a shortener shows the caution text where the host is shown", async () => {
        upcoming()
        withOptions([option({ destinationHost: "bit.ly" })])
        renderIn()
        const card = await aside()
        expect(await within(card).findByText("EventDetailsPage.destinationCautionText")).toBeInTheDocument()
        expect(within(card).queryByText("EventDetailsPage.registerDestinationText")).toBeNull()
      })

      it("a direct host shows the host line and no caution", async () => {
        upcoming()
        withOptions([option()])
        renderIn()
        const direct = await aside()
        await within(direct).findByText("EventDetailsPage.registerDestinationText")
        expect(within(direct).queryByText("EventDetailsPage.destinationCautionText")).toBeNull()
      })

      it("Next or Previous never shows the previous event's option: the new event starts with the skeleton", async () => {
        upcoming()
        server.use(api.query("GetRegistrationContactOptions", async ({ variables }) => {
          if (variables.eventId === "evt_2") await new Promise((r) => setTimeout(r, 300))
          return HttpResponse.json({ data: { registrationOptions: [option({ id: variables.eventId === "evt_2" ? LINK_B : LINK_A })] } })
        }))
        const ui = (slug: string) => (
          <NuqsTestingAdapter>
            <QueryClientProvider client={queryClient}>
              <EventDetailWrapper slug={slug} isModal={false} />
            </QueryClientProvider>
          </NuqsTestingAdapter>
        )
        const { rerender } = render(ui("test-event"))
        const card = await aside()
        await within(card).findByRole("link", { name: /registerButtonLabel/ })
        expect(document.body.innerHTML).toContain(LINK_A)
        currentMockEvent = { ...currentMockEvent, id: "evt_2", slug: "other-event", eventName: "Other Event" } as any
        rerender(ui("other-event"))
        await screen.findByRole("heading", { name: "Other Event" })
        expect(document.body.innerHTML).not.toContain(LINK_A)
        expect(screen.getAllByRole("status", { name: "EventDetailsPage.registerLoadingLabel" }).length).toBeGreaterThan(0)
        const next = await within(await aside()).findByRole("link", { name: /registerButtonLabel/ })
        expect(next).toHaveAttribute("href", `/go/${LINK_B}`)
      })

      it("an ended event has no bar, no Register and no skeleton", async () => {
        ended()
        withOptions([option()])
        renderIn()
        await screen.findByRole("heading", { name: "Test Event" })
        await new Promise((r) => setTimeout(r, 150))
        expect(screen.queryByRole("link", { name: /registerButtonLabel/ })).toBeNull()
        expect(screen.queryByRole("status", { name: "EventDetailsPage.registerLoadingLabel" })).toBeNull()
      })

      it("a running registration window gives the caption, the open-until text and the chip", async () => {
        setSchedules({ eventStartDate: "2026-09-01" }, registrationRow())
        withOptions([option()])
        renderIn()
        const card = await aside()
        await within(card).findByRole("link", { name: /registerButtonLabel/ })
        expect(within(card).getByText("EventDetailsPage.registrationStatusCaption")).toBeInTheDocument()
        expect(within(card).getByText("EventDetailsPage.registrationStatusOpenUntil")).toBeInTheDocument()
        expect(capturedEventDetailViewProps.registrationChip).toEqual({ label: "EventDetailsPage.registrationChipLabel" })
      })

      it("the chip needs a running window, never just the Register button", async () => {
        upcoming()
        withOptions([option()])
        renderIn()
        await within(await aside()).findByRole("link", { name: /registerButtonLabel/ })
        expect(capturedEventDetailViewProps.registrationChip).toBeNull()
      })

      it("a registration row as the database serves it (displayIsDummy true) opens the window and the chip", async () => {
        setSchedules({ eventStartDate: "2026-09-01" }, registrationRow({ displayIsDummy: true }))
        withOptions([option()])
        renderIn()
        const card = await aside()
        await within(card).findByRole("link", { name: /registerButtonLabel/ })
        expect(within(card).getByText("EventDetailsPage.registrationStatusCaption")).toBeInTheDocument()
        expect(capturedEventDetailViewProps.registrationChip).not.toBeNull()
      })

      it("LIVE without a registration window: the LIVE text without the caption", async () => {
        live()
        withOptions([option()])
        renderIn()
        const card = await aside()
        await within(card).findByRole("link", { name: /registerButtonLabel/ })
        expect(within(card).getByText("EventDetailsPage.liveStatusUntil")).toBeInTheDocument()
        expect(within(card).queryByText("EventDetailsPage.registrationStatusCaption")).toBeNull()
      })

      it("modal: the modal bar has Register at every width (the bar with lg:flex)", async () => {
        upcoming()
        withOptions([option()])
        renderIn({ modal: true })
        const footer = await waitFor(() => {
          const f = regions().find((el) => el.className.includes("bg-cta-bar"))
          expect(f).toBeTruthy()
          return f!
        })
        expect(footer.className).toContain("lg:flex")
        expect(await within(footer).findByRole("link", { name: /registerButtonLabel/ })).toHaveAttribute("href", `/go/${LINK_A}`)
      })

      it("one request per event and locale is shared with the contact section", async () => {
        upcoming()
        let calls = 0
        server.use(api.query("GetRegistrationContactOptions", () => {
          calls += 1
          return HttpResponse.json({ data: { registrationOptions: [option(), { id: "ro_00000000-0000-4000-8000-0000000000c3", type: "PHONE", label: "Contact", destinationHost: null, lowConfidence: false, maskedPhone: "+62 8** **** 01", whatsAppMessage: null }] } })
        }))
        renderIn()
        await within(await aside()).findByRole("link", { name: /registerButtonLabel/ })
        expect(await screen.findByRole("heading", { level: 2, name: "RegistrationContact.sectionHeading" })).toBeInTheDocument()
        expect(calls).toBe(1)
      })
    })

    describe("layout fix L3: the LIVE status line with the real messages", () => {
      const endDate = (locale: string) => new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date("2026-08-03T12:00:00Z"))
      const regionLabel = (messages: typeof enMessages) => messages.EventDetailsPage.actionRegionLabel
      // The mock returns the real strings in these tests, so the region is found by its real name.
      const bar = (messages: typeof enMessages = enMessages) =>
        screen.getAllByRole("region", { name: regionLabel(messages) }).find((el) => el.className.includes("lg:hidden"))!

      // The line is one paragraph whose date part is its own element (a second line on phones): match the paragraph's whole text.
      const statusLineOf = (region: HTMLElement, text: string) =>
        within(region).getByText((_, el) => el?.tagName === "P" && el.textContent === text)

      it("English: 'Happening now · until <end date>' with the date formatted in the page locale", async () => {
        mockIntlMessages = enMessages as never
        mockLocale = "en"
        live()
        renderIn({ shell: true })
        const expected = `Happening now · until ${endDate("en")}`
        await waitFor(() => expect(statusLineOf(bar(), expected)).toBeInTheDocument())
        expect(expected).toMatch(/Aug/)
        expect(statusLineOf(bar(), expected).closest("p")).not.toHaveAttribute("aria-live")
      })

      it("Indonesian: 'Sedang berlangsung · s/d <end date>' with the date formatted in id", async () => {
        mockIntlMessages = idMessages as never
        mockLocale = "id"
        live()
        renderIn({ shell: true })
        const expected = `Sedang berlangsung · s/d ${endDate("id")}`
        await waitFor(() => expect(statusLineOf(bar(idMessages as never), expected)).toBeInTheDocument())
        expect(expected).toMatch(/Agu/)
      })

      it("no end date: the line is just 'Happening now' / 'Sedang berlangsung', through the same live() helper", async () => {
        for (const [messages, locale, text] of [[enMessages, "en", "Happening now"], [idMessages, "id", "Sedang berlangsung"]] as const) {
          mockIntlMessages = messages as never
          mockLocale = locale
          live({ eventStartDate: "2026-08-01", eventEndDate: null })
          const { unmount } = renderIn({ shell: true })
          await waitFor(() => expect(within(bar(messages as never)).getByText(text)).toBeInTheDocument())
          expect(bar(messages as never).textContent).not.toMatch(/until|s\/d|·/)
          unmount()
        }
      })

      it("the 60 s refresh across the start boundary adds the line and grows the bar from 64 px to 70 px", async () => {
        vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] })
        vi.setSystemTime(new Date("2026-08-01T11:59:30Z"))
        mockIntlMessages = enMessages as never
        setSchedules({ eventStartDate: "2026-08-01", eventStartTime: "12:00:00", eventEndDate: "2026-08-03", eventEndTime: "20:00:00" })
        renderIn({ shell: true })
        await waitFor(() => expect(bar()).toBeTruthy(), { timeout: 3000 })
        expect(screen.queryByText(/Happening now/)).toBeNull()
        expect(bar().className).toContain("h-[calc(4rem+2px+env(safe-area-inset-bottom))]")
        expect(bar().className).not.toContain("h-[calc(4.375rem+env(safe-area-inset-bottom))]")
        vi.setSystemTime(new Date("2026-08-01T12:00:30Z"))
        await vi.advanceTimersByTimeAsync(60_000)
        await waitFor(() => expect(statusLineOf(bar(), `Happening now · until ${endDate("en")}`)).toBeInTheDocument())
        expect(bar().className).toContain("h-[calc(4.375rem+env(safe-area-inset-bottom))]")
        expect(bar().className).not.toContain("h-[calc(4rem+2px+env(safe-area-inset-bottom))]")
      })
    })

    describe("layout fix L1: the page route's Previous and Next are plain buttons outside the carousel", () => {
      const list = (ids: string, current: { id: string; slug: string; name: string }) => {
        currentMockEvent.id = current.id
        currentMockEvent.slug = current.slug
        currentMockEvent.eventName = current.name
        mockSearchParams = new URLSearchParams(`fromList=favorites&favoriteIds=${ids}`)
      }

      it("with list context in the middle of a list: named buttons, no carousel ancestor, and a click on each replaces the route", async () => {
        upcoming()
        list("evt_1,evt_2,evt_3", { id: "evt_2", slug: "second-event", name: "Second Event" })
        renderIn()
        const header = await screen.findByTestId("event-page-header")
        const prev = await within(header).findByRole("button", { name: "EventDetailsPage.previous" })
        const next = await within(header).findByRole("button", { name: "EventDetailsPage.next" })
        for (const b of [prev, next]) {
          expect(b).toHaveAttribute("type", "button")
          expect(b).toBeEnabled()
          expect(b.closest("[aria-roledescription='carousel']")).toBeNull()
          // Outside the page container (the header card itself carries its own `lg:max-w-*` width).
          expect(header.parentElement!.closest("[class*='max-w-']")).toBeNull()
        }
        expect(prev).toHaveAccessibleName("EventDetailsPage.previous")
        expect(next).toHaveAccessibleName("EventDetailsPage.next")
        fireEvent.click(prev)
        expect(mockRouterReplace).toHaveBeenLastCalledWith("/events/test-event?fromList=favorites&favoriteIds=evt_1%2Cevt_2%2Cevt_3")
        fireEvent.click(next)
        await waitFor(() => expect(mockRouterReplace).toHaveBeenLastCalledWith("/events/third-event?fromList=favorites&favoriteIds=evt_1%2Cevt_2%2Cevt_3"))
        expect(mockRouterReplace).toHaveBeenCalledTimes(2)
      })

      it("first item: Previous is disabled and does nothing; last item: Next is disabled and does nothing", async () => {
        upcoming()
        list("evt_1,evt_2", { id: "evt_1", slug: "test-event", name: "Test Event" })
        const first = renderIn()
        let header = await screen.findByTestId("event-page-header")
        let prev = await within(header).findByRole("button", { name: "EventDetailsPage.previous" })
        expect(prev).toBeDisabled()
        expect(within(header).getByRole("button", { name: "EventDetailsPage.next" })).toBeEnabled()
        fireEvent.click(prev)
        expect(mockRouterReplace).not.toHaveBeenCalled()
        first.unmount()
        list("evt_1,evt_2", { id: "evt_2", slug: "second-event", name: "Second Event" })
        renderIn()
        header = await screen.findByTestId("event-page-header")
        const next = await within(header).findByRole("button", { name: "EventDetailsPage.next" })
        prev = within(header).getByRole("button", { name: "EventDetailsPage.previous" })
        await waitFor(() => expect(next).toBeDisabled())
        expect(prev).toBeEnabled()
        fireEvent.click(next)
        expect(mockRouterReplace).not.toHaveBeenCalled()
      })

      it("a loading Next is disabled and shows the spinner (aria-hidden) with the name unchanged; a loading Previous is disabled", async () => {
        upcoming()
        list("evt_1,evt_2,evt_3", { id: "evt_2", slug: "second-event", name: "Second Event" })
        mockNavOverride = { next: { target: null, disabled: true, loading: true }, previous: { target: { id: "evt_1", item: { id: "evt_1", slug: "test-event" } }, disabled: false, loading: true } }
        renderIn()
        const header = await screen.findByTestId("event-page-header")
        const next = await within(header).findByRole("button", { name: "EventDetailsPage.next" })
        const prev = within(header).getByRole("button", { name: "EventDetailsPage.previous" })
        expect(next).toBeDisabled()
        expect(prev).toBeDisabled()
        const spinner = next.querySelector(".animate-spin")
        expect(spinner).not.toBeNull()
        expect(spinner).toHaveAttribute("aria-hidden", "true")
        expect(next.querySelector("svg")).toBeNull()
        expect(prev.querySelector(".animate-spin")).toBeNull()
        fireEvent.click(next)
        fireEvent.click(prev)
        expect(mockRouterReplace).not.toHaveBeenCalled()
      })

      it("without list context there are no Previous and Next buttons, and the page renders with no carousel context error", async () => {
        upcoming()
        renderIn()
        const header = await screen.findByTestId("event-page-header")
        expect(within(header).queryByRole("button", { name: "EventDetailsPage.previous" })).toBeNull()
        expect(within(header).queryByRole("button", { name: "EventDetailsPage.next" })).toBeNull()
        expect(within(header).getAllByRole("button")).toHaveLength(1)
      })
    })

    it("no captured analytics payload carries a url, host or place name", async () => {
      live()
      renderIn()
      fireEvent.click((await screen.findAllByRole("button", { name: "EventDetailsPage.actionFavoriteLabel" }))[0])
      await waitFor(() => expect(mockPosthogCapture).toHaveBeenCalled())
      for (const [, payload] of mockPosthogCapture.mock.calls) {
        expect(JSON.stringify(payload)).not.toMatch(/https?:|Stage 1|Test Location/)
      }
    })
  })

  it("renders event details and handles optimistic favorite toggle for authenticated users", async () => {
    renderComponent()

    // Wait for data to load
    expect(await screen.findByRole("heading", { name: "Test Event" })).toBeInTheDocument()
    
    const favBtn = (await screen.findAllByRole("button", { name: "EventDetailsPage.actionFavoriteLabel" }))[0]
    expect(favBtn).toHaveAttribute("aria-pressed", "false")

    // Click to favorite
    fireEvent.click(favBtn)

    // Optimistic UI updates aria-pressed immediately to true
    await waitFor(() => {
      expect(favBtn).toHaveAttribute("aria-pressed", "true")
    })

    // Wait for analytics to be called on success
    await waitFor(() => {
      expect(mockPosthogCapture).toHaveBeenCalledWith("event_favorited", expect.objectContaining({
        eventId: "evt_1",
      }))
    })

    // Success message is announced
    expect(screen.getByText("EventDetailsPage.favoriteSuccessAnnouncement")).toBeInTheDocument()
  })

  describe("the Discovery list (Story 15.7 AC 5 and 11)", () => {
    const pinForViewer = () => {
      const store = useDiscoveryListStore.getState()
      store.clear()
      store.pin(DiscoveryList.Anytime, { ids: ["evt_0", "evt_1"], source: DiscoverySource.Merged, generatedAt: null }, { viewer: "u_1", day: "d" })
      store.setCurrentList(DiscoveryList.Anytime)
    }
    afterEach(() => useDiscoveryListStore.getState().clear())

    it("adds position and source to event_favorited when the page was opened from Discovery", async () => {
      pinForViewer()
      mockSearchParams = new URLSearchParams("fromList=discovery")
      renderComponent()
      fireEvent.click((await screen.findAllByRole("button", { name: "EventDetailsPage.actionFavoriteLabel" }))[0])
      await waitFor(() =>
        expect(mockPosthogCapture).toHaveBeenCalledWith("event_favorited", expect.objectContaining({ eventId: "evt_1", position: 2, source: "MERGED" })),
      )
    })

    it("adds nothing when the event is in the pinned list but the page was opened from elsewhere", async () => {
      pinForViewer()
      mockSearchParams = new URLSearchParams()
      renderComponent()
      fireEvent.click((await screen.findAllByRole("button", { name: "EventDetailsPage.actionFavoriteLabel" }))[0])
      await waitFor(() => expect(mockPosthogCapture).toHaveBeenCalledWith("event_favorited", expect.anything()))
      const payload = mockPosthogCapture.mock.calls.find(([name]) => name === "event_favorited")![1]
      expect(payload).not.toHaveProperty("position")
      expect(payload).not.toHaveProperty("source")
    })

    it("a favorite change also patches the cached cards of the pinned list under ['discovery']", async () => {
      queryClient.setQueryData(["discovery", { viewer: "u_1" }], {
        pages: [{ events: { items: [{ id: "evt_1", isFavorited: false, favoriteCount: 0 }] } }],
        pageParams: [],
      })
      renderComponent()
      fireEvent.click((await screen.findAllByRole("button", { name: "EventDetailsPage.actionFavoriteLabel" }))[0])
      await waitFor(() => {
        const data = queryClient.getQueryData<any>(["discovery", { viewer: "u_1" }])
        expect(data.pages[0].events.items[0]).toMatchObject({ isFavorited: true })
      })
    })
  })

  // Story 12.4 part B (B-AC1, AC 12): the page (`events/[slug]/page.tsx`) and the intercepted `@modal` route both render this wrapper from
  // the same cached read. The server answers a marker `url` here on purpose: the mapper is a whitelist, so the rendered HTML carries the
  // opaque `/go/{id}` link and the host, never the destination.
  it.each([
    ["the page route", false],
    ["the @modal route", true],
  ])("renders event links as /go/{id} anchors and never the destination URL, on %s (Story 12.4 B-AC1)", async (_name, isModal) => {
    currentMockEvent = {
      ...currentMockEvent,
      links: [{ id: "el_marker_id", label: "Tickets", host: "tickets.example.test", url: "https://marker.example.test/secret-path" }],
    } as any

    const { container, unmount } = render(
      <NuqsTestingAdapter>
        <QueryClientProvider client={queryClient}>
          <EventDetailWrapper slug="test-event" isModal={isModal} />
        </QueryClientProvider>
      </NuqsTestingAdapter>
    )

    try {
      const link = await screen.findByRole("link", { name: /Tickets/ })
      expect(link).toHaveAttribute("href", "/go/el_marker_id")
      expect(link).toHaveAttribute("target", "_blank")
      expect(link).toHaveAttribute("rel", "noopener noreferrer")
      expect(link).toHaveTextContent("tickets.example.test")
      expect(container.innerHTML).not.toContain("marker.example.test")
      expect(container.innerHTML).not.toContain("secret-path")
      expect(document.body.innerHTML).not.toContain("marker.example.test")
    } finally {
      // Unmount so the embed's fallback timer does not fire after this test's DOM is gone.
      unmount()
    }
  })

  it("renders the InstagramEmbed path when the slug-based query resolves AVAILABLE (Story 3.7i)", async () => {
    // The poster row needs a source link (Story 11.25).
    currentMockEvent = { ...currentMockEvent, originalPostUrl: "https://instagram.com/p/abc123" }
    currentMockEmbedBySlugResult = {
      status: "AVAILABLE",
      html: "<blockquote class='instagram-media'>post</blockquote>",
      durableImageUrl: null,
    }

    renderComponent()

    expect(await screen.findByRole("heading", { name: "Test Event" })).toBeInTheDocument()
    await expandPoster()
    expect(await screen.findByRole("region", { name: "EventDetailsPage.embedRegionLabel" })).toBeInTheDocument()

    // AC3 -- proves the legacy-fallback hook stays disabled on the happy path, mirroring
    // Story 3.7h's own "AVAILABLE never joins" proof one layer up the stack.
    expect(mockGetInstagramEmbedForEventHandler).not.toHaveBeenCalled()
  })

  it("sends no embed request and renders no embed markup until the visitor opens the primary source row (Story 11.25 PB8, AD-16 Rule 7)", async () => {
    // The poster row needs a source link (Story 11.25).
    currentMockEvent = { ...currentMockEvent, originalPostUrl: "https://instagram.com/p/abc123" }
    currentMockEmbedBySlugResult = { status: "AVAILABLE", html: "<blockquote class='instagram-media'>post</blockquote>", durableImageUrl: null }

    renderComponent()

    // The whole page renders without the embed.
    expect(await screen.findByRole("heading", { name: "Test Event" })).toBeInTheDocument()
    const opener = await screen.findByRole("button", { name: "EventDetailsPage.viewPosterButton" })
    expect(opener).toHaveAttribute("aria-expanded", "false")
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(mockGetInstagramEmbedBySlugHandler).not.toHaveBeenCalled()
    expect(mockGetInstagramEmbedForEventHandler).not.toHaveBeenCalled()
    expect(screen.queryByRole("region", { name: "EventDetailsPage.embedRegionLabel" })).not.toBeInTheDocument()

    fireEvent.click(opener)
    await waitFor(() => expect(mockGetInstagramEmbedBySlugHandler).toHaveBeenCalledTimes(1))
    expect(await screen.findByRole("region", { name: "EventDetailsPage.embedRegionLabel" })).toBeInTheDocument()
  })

  it("forgets the expand when another event is shown: Next then Previous (A, B, A) fetches nothing while A's row is closed (review patch, AD-16 Rule 7)", async () => {
    currentMockEvent = { ...currentMockEvent, originalPostUrl: "https://instagram.com/p/abc123" }
    currentMockEmbedBySlugResult = { status: "AVAILABLE", html: "<blockquote class='instagram-media'>post</blockquote>", durableImageUrl: null }
    const tree = (slug: string) => (
      <NuqsTestingAdapter>
        <QueryClientProvider client={queryClient}>
          <EventDetailWrapper slug={slug} />
        </QueryClientProvider>
      </NuqsTestingAdapter>
    )
    const { rerender } = render(tree("test-event"))
    await expandPoster()
    await waitFor(() => expect(mockGetInstagramEmbedBySlugHandler).toHaveBeenCalledTimes(1))
    rerender(tree("second-event"))
    expect(await screen.findByRole("button", { name: "EventDetailsPage.viewPosterButton" })).toHaveAttribute("aria-expanded", "false")
    rerender(tree("test-event"))
    expect(await screen.findByRole("button", { name: "EventDetailsPage.viewPosterButton" })).toHaveAttribute("aria-expanded", "false")
    await new Promise((resolve) => setTimeout(resolve, 200))
    expect(mockGetInstagramEmbedBySlugHandler).toHaveBeenCalledTimes(1)
  })

  it("shows the poster panel's skeleton while the embed query is in flight, then the embed (review patch)", async () => {
    currentMockEvent = { ...currentMockEvent, originalPostUrl: "https://instagram.com/p/abc123", imageUrl: "https://example.com/evt.jpg" }
    currentMockEmbedBySlugResult = { status: "NOT_RESOLVABLE_FROM_SLUG", html: null, durableImageUrl: null }
    currentMockEmbedForEventResult = { status: "AVAILABLE", html: "<blockquote>late</blockquote>", durableImageUrl: null }
    currentMockEmbedForEventDelayMs = 300
    renderComponent()
    expect(await screen.findByRole("heading", { name: "Test Event" })).toBeInTheDocument()
    await expandPoster()
    expect(await screen.findByTestId("source-embed-pending")).toBeInTheDocument()
    expect(screen.queryByRole("img", { name: /./ })).not.toBeInTheDocument()
    expect(await screen.findByRole("region", { name: "EventDetailsPage.embedRegionLabel" })).toBeInTheDocument()
    expect(screen.queryByTestId("source-embed-pending")).not.toBeInTheDocument()
  })

  it("renders InstagramEmbed's own unavailable state (not the plain EventImage) when the slug-based query resolves UNAVAILABLE with no fallback (Story 3.7i)", async () => {
    // `instagramEmbedStatus` is still truthy ('UNAVAILABLE'), so EventDetailView's
    // `instagramEmbedStatus ? <InstagramEmbed/> : <EventImage/>` branch (unchanged by this
    // story, AC2) renders InstagramEmbed's own "content no longer available" region -- it
    // is a resolved status, not the "no resolved embed" case AC4 governs (see the next test).
    currentMockEmbedBySlugResult = { status: "UNAVAILABLE", html: null, durableImageUrl: null }
    currentMockEvent = {
      ...currentMockEvent,
      imageUrl: "https://example.com/evt.jpg",
    }

    renderComponent()

    expect(await screen.findByRole("heading", { name: "Test Event" })).toBeInTheDocument()
    await expandPoster()
    const region = await screen.findByRole("region", { name: "EventDetailsPage.embedRegionLabel" })
    expect(region).toBeInTheDocument()
    expect(within(region).getByText("EventDetailsPage.contentNoLongerAvailableLabel")).toBeInTheDocument()
  })

  it("renders the plain EventImage path when the merged embed result is unresolved (AC4 regression guard, Story 3.7i)", async () => {
    // Default beforeEach state: embedBySlug resolves NOT_RESOLVABLE_FROM_SLUG and the
    // fallback query resolves with no instagramEmbed data -- resolvedInstagramEmbed stays
    // null, so mapGraphQLEventToDetailViewProps's new parameter must never crash or
    // synthesize a guessed status (AC4), and the existing EventImage path renders unchanged.
    currentMockEvent = {
      ...currentMockEvent,
      imageUrl: "https://example.com/evt.jpg",
    }

    renderComponent()

    expect(await screen.findByRole("heading", { name: "Test Event" })).toBeInTheDocument()
    await expandPoster()
    expect(screen.queryByRole("region", { name: "EventDetailsPage.embedRegionLabel" })).not.toBeInTheDocument()
    expect(await screen.findByRole("img", { name: "Test Event" })).toHaveAttribute("src", "https://example.com/evt.jpg")
  })

  it("falls back to the legacy per-event embed query when the slug-based query resolves NOT_RESOLVABLE_FROM_SLUG, without gating primary content on it (Story 3.7i AC1/AC3)", async () => {
    // The poster row needs a source link (Story 11.25).
    currentMockEvent = { ...currentMockEvent, originalPostUrl: "https://instagram.com/p/abc123" }
    currentMockEmbedBySlugResult = { status: "NOT_RESOLVABLE_FROM_SLUG", html: null, durableImageUrl: null }
    currentMockEmbedForEventResult = { status: "AVAILABLE", html: "<blockquote>fallback embed</blockquote>", durableImageUrl: null }
    currentMockEmbedForEventDelayMs = 50

    renderComponent()

    // Primary content (the event heading) renders before the delayed fallback response
    // resolves -- proves AC1: primary content never gates on the fallback round trip.
    expect(await screen.findByRole("heading", { name: "Test Event" })).toBeInTheDocument()
    await expandPoster()
    expect(screen.queryByRole("region", { name: "EventDetailsPage.embedRegionLabel" })).not.toBeInTheDocument()

    // The embed region eventually appears once the delayed fallback resolves -- proves AC3.
    expect(await screen.findByRole("region", { name: "EventDetailsPage.embedRegionLabel" })).toBeInTheDocument()
  })

  it("patches list caches (events, events/feed, favoriteEvents) when toggle favorite succeeds, using the server-supplied favoriteCount directly (not double-counted, no local ± 1 arithmetic -- BUG-008)", async () => {
    // events/feed's query key is a PREFIX-match of events's (["events", "feed", ...]
    // vs ["events", ...]), so a naive extra patch call targeting ["events", "feed"]
    // on top of ["events"] would double-apply the favoriteCount delta to this cache.
    // The mock's mutation response deliberately does NOT match "old + 1" for any of
    // the seeded caches below, so a stray ±1 computation anywhere in this file would
    // make this assertion fail.
    mockToggleFavoriteCount = 99
    queryClient.setQueryData(["events"], {
      pages: [{ events: { items: [{ id: "evt_1", isFavorited: false, favoriteCount: 5 }] } }],
    })
    queryClient.setQueryData(["events", "feed"], {
      pages: [{ events: { items: [{ id: "evt_1", isFavorited: false, favoriteCount: 5 }] } }],
    })
    queryClient.setQueryData(["favoriteEvents"], {
      pages: [{ events: { items: [{ id: "evt_1", isFavorited: false, favoriteCount: 5 }] } }],
    })

    renderComponent()
    expect(await screen.findByRole("heading", { name: "Test Event" })).toBeInTheDocument()
    const favBtn = (await screen.findAllByRole("button", { name: "EventDetailsPage.actionFavoriteLabel" }))[0]

    fireEvent.click(favBtn)

    await waitFor(() => {
      const eventsCache = queryClient.getQueryData<any>(["events"])
      expect(eventsCache?.pages[0].events.items[0].isFavorited).toBe(true)
      expect(eventsCache?.pages[0].events.items[0].favoriteCount).toBe(99)

      const feedCache = queryClient.getQueryData<any>(["events", "feed"])
      expect(feedCache?.pages[0].events.items[0].isFavorited).toBe(true)
      expect(feedCache?.pages[0].events.items[0].favoriteCount).toBe(99)

      const favCache = queryClient.getQueryData<any>(["favoriteEvents"])
      expect(favCache?.pages[0].events.items[0].isFavorited).toBe(true)
      expect(favCache?.pages[0].events.items[0].favoriteCount).toBe(99)

      // The detail page's own cache (currentMockEvent starts at favoriteCount: 3)
      // must also reflect the same server-supplied value, or the count next to the
      // heart would silently go stale after the user's own toggle on this exact page.
      const detailCache = queryClient.getQueryData<any>(["getEventBySlug", { slug: "test-event" }])
      expect(detailCache?.eventBySlug?.isFavorited).toBe(true)
      expect(detailCache?.eventBySlug?.favoriteCount).toBe(99)
    })
  })

  it("reflects the server-supplied favoriteCount on the rendered badge rather than a locally-computed ±1 (AC3/BUG-008)", async () => {
    // currentMockEvent starts at favoriteCount: 3; a naive ±1 computation would show
    // 4 after one favorite toggle. The mock mutation instead returns 42 -- proving
    // EventDetailWrapper reads data.toggleFavorite.favoriteCount directly.
    mockToggleFavoriteCount = 42

    renderComponent()
    expect(await screen.findByRole("heading", { name: "Test Event" })).toBeInTheDocument()

    const favBtn = (await screen.findAllByRole("button", { name: "EventDetailsPage.actionFavoriteLabel" }))[0]
    // The figure is drawn twice (the header's Favorite and the side card's), each read once from a hidden element.
    expect((await screen.findAllByText("3")).length).toBeGreaterThan(0)

    fireEvent.click(favBtn)

    await waitFor(() => {
      expect(favBtn).toHaveAttribute("aria-pressed", "true")
    })

    await waitFor(() => {
      expect(screen.getAllByText("42").length).toBeGreaterThan(0)
    })
    expect(screen.queryAllByText("4")).toHaveLength(0)
  })

  it("asks unauthenticated users to sign in and does not fire the mutation", async () => {
    mockSession = null
    
    renderComponent()

    expect(await screen.findByRole("heading", { name: "Test Event" })).toBeInTheDocument()
    
    const favBtn = (await screen.findAllByRole("button", { name: "EventDetailsPage.actionFavoriteLabel" }))[0]
    fireEvent.click(favBtn)

    // The sign-in prompt is asked for
    expect(mockRequestLogin).toHaveBeenCalled()
    
    // UI remains unfavorited (no optimistic update)
    expect(favBtn).toHaveAttribute("aria-pressed", "false")
    expect(mockPosthogCapture).not.toHaveBeenCalledWith("event_favorited", expect.anything())
  })

  it("rolls back optimistic update and shows error on mutation failure", async () => {
    currentMockEvent.id = "evt_fail"
    
    renderComponent()

    expect(await screen.findByRole("heading", { name: "Test Event" })).toBeInTheDocument()
    
    const favBtn = (await screen.findAllByRole("button", { name: "EventDetailsPage.actionFavoriteLabel" }))[0]
    
    // Click to favorite
    fireEvent.click(favBtn)

    // Error message is announced
    await waitFor(() => {
      expect(screen.getByText("EventDetailsPage.favoriteErrorAnnouncement")).toBeInTheDocument()
    })
  })

  it("rolls back optimistic update and shows error when toggleFavorite succeeds with null data (BUG-009)", async () => {
    currentMockEvent.id = "evt_null_data"

    renderComponent()

    expect(await screen.findByRole("heading", { name: "Test Event" })).toBeInTheDocument()

    const favBtn = (await screen.findAllByRole("button", { name: "EventDetailsPage.actionFavoriteLabel" }))[0]
    fireEvent.click(favBtn)

    // Optimistic flip is rolled back and the error path is surfaced, exactly like a
    // genuine mutation failure -- rather than crashing or leaving the UI stuck showing
    // an unconfirmed favorited state.
    await waitFor(() => {
      expect(screen.getByText("EventDetailsPage.favoriteErrorAnnouncement")).toBeInTheDocument()
    })
    expect(favBtn).toHaveAttribute("aria-pressed", "false")
  })

  it('uses favorites list context for next navigation when opened from favorites', async () => {
    mockSearchParams = new URLSearchParams('fromList=favorites&favoriteIds=evt_1,evt_2');

    renderComponent();

    expect(await screen.findByRole('heading', { name: 'Test Event' })).toBeInTheDocument();

    const nextButton = await screen.findByRole('button', { name: 'EventDetailsPage.next' });
    fireEvent.click(nextButton);

    await waitFor(() => {
      expect(mockRouterReplace).toHaveBeenCalledWith(
        '/events/second-event?fromList=favorites&favoriteIds=evt_1%2Cevt_2'
      );
    });
  })

  const calendarSheetName = "EventDetailsPage.calendarSheetTitle"
  const calendarSheetLinks = async () => within(await screen.findByRole("dialog", { name: calendarSheetName })).getAllByRole("link")
  // A portal still mounted when the outer afterEach empties the body cannot be removed, so each test closes its sheet.
  const closeCalendarSheet = async () => {
    await userEvent.keyboard("{Escape}")
    await waitFor(() => expect(screen.queryByRole("dialog", { name: calendarSheetName })).toBeNull())
  }

  it("handles add to calendar flow: the schedule is recorded as added only when a calendar choice is pressed, in ONE request, with analytics", async () => {
    renderComponent()

    expect(await screen.findByRole("heading", { name: "Test Event" })).toBeInTheDocument()

    // Sched 1 is currently not added, Sched 2 is already added -- invoke the
    // captured onAddToCalendar prop directly (Story 1.6f Task 7) with both ids
    // selected, matching the old dialog interaction of checking sched_1 while
    // leaving sched_2's already-checked box checked.
    await capturedEventDetailViewProps.onAddToCalendar(["sched_1", "sched_2"])

    // Choices only for sched_1 (transitioned false -> true); jsdom reads as a desktop: Google, Outlook.com, file.
    const links = await calendarSheetLinks()
    expect(links.map((a) => a.getAttribute("href"))).toEqual([
      "/api/calendar/google?eventId=evt_1&scheduleId=sched_1&locale=en",
      "/api/calendar/outlook?eventId=evt_1&scheduleId=sched_1&locale=en",
      expect.stringMatching(/^\/api\/calendar\/ics\/[a-z0-9-]+\.ics\?eventId=evt_1&scheduleId=sched_1&locale=en$/),
    ])
    // The open sheet alone records nothing.
    expect(setCalendarAdditionsCalls).toEqual([])
    expect(mockPosthogCapture).not.toHaveBeenCalledWith("event_added_to_calendar", expect.anything())

    fireEvent.click(links[0])
    expect(mockPosthogCapture).toHaveBeenCalledWith("calendar_export_selected", { eventId: "evt_1", scheduleIds: ["sched_1"], target: "google" })
    // A second choice while the first is being saved adds nothing more.
    fireEvent.click(links[2])
    expect(mockPosthogCapture).toHaveBeenCalledWith("calendar_ics_downloaded", { eventId: "evt_1", scheduleIds: ["sched_1"] })

    await waitFor(() => {
      expect(mockPosthogCapture).toHaveBeenCalledWith("event_added_to_calendar", {
        eventId: "evt_1",
        scheduleId: "sched_1",
      })
    })
    // Exactly one request, carrying only sched_1 -- not sched_2 (unchanged)
    expect(setCalendarAdditionsCalls).toEqual([
      { eventId: "evt_1", changes: [{ scheduleId: "sched_1", isAddedToCalendar: true }] },
    ])
    await waitFor(() => expect(toast.success).toHaveBeenCalled())
    await closeCalendarSheet()
  })

  it("a confirm with adds and removals saves the removals at once and offers the calendar choices for the toggled-on schedules", async () => {
    renderComponent()

    expect(await screen.findByRole("heading", { name: "Test Event" })).toBeInTheDocument()

    // sched_1 (not added) -> on, sched_2 (added) -> off
    await capturedEventDetailViewProps.onAddToCalendar(["sched_1"])

    expect(setCalendarAdditionsCalls).toHaveLength(1)
    expect(setCalendarAdditionsCalls[0].changes).toEqual([{ scheduleId: "sched_2", isAddedToCalendar: false }])

    const hrefs = (await calendarSheetLinks()).map((a) => a.getAttribute("href"))
    expect(hrefs.every((href) => href?.includes("scheduleId=sched_1"))).toBe(true)
    expect(hrefs.some((href) => href?.includes("scheduleId=sched_2"))).toBe(false)

    await waitFor(() => {
      expect(mockPosthogCapture).toHaveBeenCalledWith("event_removed_from_calendar", {
        eventId: "evt_1",
        scheduleId: "sched_2",
      })
    })
    await closeCalendarSheet()
  })

  it("offers no calendar choices for a removal-only change", async () => {
    renderComponent()

    expect(await screen.findByRole("heading", { name: "Test Event" })).toBeInTheDocument()

    // sched_2 is added; deselecting it (and leaving sched_1 off) is toggle-OFF only.
    await capturedEventDetailViewProps.onAddToCalendar([])

    expect(setCalendarAdditionsCalls).toHaveLength(1)
    expect(screen.queryByRole("dialog", { name: calendarSheetName })).toBeNull()
    // Let the mutation's onSuccess settle before the test ends (this file never unmounts trees).
    await waitFor(() => {
      expect(mockPosthogCapture).toHaveBeenCalledWith("event_removed_from_calendar", {
        eventId: "evt_1",
        scheduleId: "sched_2",
      })
    })
    expect(mockPosthogCapture).not.toHaveBeenCalledWith("calendar_ics_downloaded", expect.anything())
  })

  it("opens the choices at once on toggle-on, and closing them records nothing", async () => {
    renderComponent()

    expect(await screen.findByRole("heading", { name: "Test Event" })).toBeInTheDocument()

    act(() => {
      void capturedEventDetailViewProps.onAddToCalendar(["sched_1", "sched_2"])
    })
    expect(screen.getByRole("dialog", { name: calendarSheetName })).toBeInTheDocument()
    await closeCalendarSheet()

    expect(setCalendarAdditionsCalls).toHaveLength(0)
    expect(mockPosthogCapture).not.toHaveBeenCalledWith("event_added_to_calendar", expect.anything())
    expect(mockPosthogCapture).not.toHaveBeenCalledWith("calendar_export_selected", expect.anything())
    expect(toast.success).not.toHaveBeenCalled()
  })

  it("a failed batch is atomic: error announced and shown, no success toast -- and every toggled-on schedule stays on offer (BUG-007)", async () => {
    currentMockEvent.schedules = [
      {
        id: "sched_ok",
        isMainSchedule: true,
        eventStartDate: "2026-08-10T10:00:00Z",
        eventEndDate: null,
        eventStartTime: null,
        eventEndTime: null,
        timezone: null,
        ticketPrice: null,
        isAddedToCalendar: false,
      },
      {
        id: "sched_fail",
        isMainSchedule: false,
        eventStartDate: "2026-08-11T14:00:00Z",
        eventEndDate: null,
        eventStartTime: null,
        eventEndTime: null,
        timezone: null,
        ticketPrice: null,
        isAddedToCalendar: false,
      },
    ] as any

    renderComponent()

    expect(await screen.findByRole("heading", { name: "Test Event" })).toBeInTheDocument()

    await act(() => capturedEventDetailViewProps.onAddToCalendar(["sched_ok", "sched_fail"]))
    const links = await calendarSheetLinks()
    const all = links.find((a) => {
      const href = a.getAttribute("href") ?? ""
      return href.includes("scheduleId=sched_ok") && href.includes("scheduleId=sched_fail")
    })
    fireEvent.click(all!)

    await waitFor(() => {
      expect(screen.getByText("EventDetailsPage.calendarErrorAnnouncement")).toBeInTheDocument()
    })
    expect(toast.error).toHaveBeenCalledWith("EventDetailsPage.calendarErrorAnnouncement")
    // The choices stay on offer, so the visitor can still fill their own calendar and press again.
    expect(screen.getByRole("dialog", { name: calendarSheetName })).toBeInTheDocument()

    // Nothing was reported as added, and no success toast.
    expect(mockPosthogCapture).not.toHaveBeenCalledWith("event_added_to_calendar", expect.anything())
    expect(toast.success).not.toHaveBeenCalled()
    await closeCalendarSheet()
  })

  it("offers the calendar choices again when the dialog is confirmed unchanged, and saves nothing", async () => {
    renderComponent()

    expect(await screen.findByRole("heading", { name: "Test Event" })).toBeInTheDocument()
    act(() => capturedEventDetailViewProps.addToCalendarDialog.onOpenChange(true))

    await act(() => capturedEventDetailViewProps.onAddToCalendar(["sched_2"]))

    const hrefs = (await calendarSheetLinks()).map((a) => a.getAttribute("href"))
    expect(hrefs.every((href) => href?.includes("scheduleId=sched_2"))).toBe(true)
    expect(setCalendarAdditionsCalls).toHaveLength(0)
    await closeCalendarSheet()
  })

  it("surfaces an error and keeps the choices open when saving the addition fails", async () => {
    currentMockEvent.schedules = [
      {
        id: "sched_fail",
        isMainSchedule: true,
        eventStartDate: "2026-08-10T10:00:00Z",
        eventEndDate: null,
        eventStartTime: null,
        eventEndTime: null,
        timezone: null,
        ticketPrice: null,
        isAddedToCalendar: false,
      },
    ] as any

    renderComponent()

    expect(await screen.findByRole("heading", { name: "Test Event" })).toBeInTheDocument()

    // Directly invoke onAddToCalendar (Story 1.6f Task 7), then press a calendar choice: that press saves.
    await act(() => capturedEventDetailViewProps.onAddToCalendar(["sched_fail"]))
    fireEvent.click((await calendarSheetLinks())[0])

    await waitFor(() => {
      expect(screen.getByText("EventDetailsPage.calendarErrorAnnouncement")).toBeInTheDocument()
    })
    await closeCalendarSheet()
  })

  it("surfaces an error and keeps the choices open when setCalendarAdditions succeeds with null data (BUG-009)", async () => {
    currentMockEvent.schedules = [
      {
        id: "sched_null_data",
        isMainSchedule: true,
        eventStartDate: "2026-08-10T10:00:00Z",
        eventEndDate: null,
        eventStartTime: null,
        eventEndTime: null,
        timezone: null,
        ticketPrice: null,
        isAddedToCalendar: false,
      },
    ] as any

    renderComponent()

    expect(await screen.findByRole("heading", { name: "Test Event" })).toBeInTheDocument()

    // Directly invoke onAddToCalendar (Story 1.6f Task 7), then press a calendar choice: that press saves.
    await act(() => capturedEventDetailViewProps.onAddToCalendar(["sched_null_data"]))
    fireEvent.click((await calendarSheetLinks())[0])

    // A null-data "success" response must not be mistaken for a real success: no
    // false-success toast (this is the rejection contract that handleAddToCalendar
    // and the dialog's awaited onConfirm depend on to know the change actually failed).
    await waitFor(() => {
      expect(screen.getByText("EventDetailsPage.calendarErrorAnnouncement")).toBeInTheDocument()
    })
    expect(toast.success).not.toHaveBeenCalled()
    await closeCalendarSheet()
  })

  // A toggle is never run by itself after sign-in (it could undo a favorite the signed-out page did not know about).
  it("a signed-out favorite press does not toggle even when the sign-in succeeds", async () => {
    mockSession = null
    mockRequestLogin.mockResolvedValueOnce(true)
    renderComponent()
    expect(await screen.findByRole("heading", { name: "Test Event" })).toBeInTheDocument()
    const favBtn = (await screen.findAllByRole("button", { name: "EventDetailsPage.actionFavoriteLabel" }))[0]
    await act(async () => { fireEvent.click(favBtn) })
    expect(mockRequestLogin).toHaveBeenCalledTimes(1)
    expect(favBtn).toHaveAttribute("aria-pressed", "false")
    expect(mockPosthogCapture).not.toHaveBeenCalledWith("event_favorited", expect.anything())
  })

  it.each(["correctDataMenuItemLabel", "reportMenuItemLabel"])("a signed-out %s pick opens its dialog once the sign-in succeeds", async (item) => {
    mockSession = null
    mockRequestLogin.mockResolvedValueOnce(true)
    renderComponent()
    expect(await screen.findByRole("heading", { name: "Test Event" })).toBeInTheDocument()
    fireEvent.click(await screen.findByRole("button", { name: "EventDetailsPage.moreActionsButtonLabel" }))
    fireEvent.click(await screen.findByRole("menuitem", { name: `EventDetailsPage.${item}` }))
    expect(await screen.findByRole("dialog")).toBeInTheDocument()
    expect(mockRouterPush).not.toHaveBeenCalled()
  })

  it("unauthenticated calendar click asks to sign in and opens no dialog when the popup is closed", async () => {
    mockSession = null
    renderComponent()

    expect(await screen.findByRole("heading", { name: "Test Event" })).toBeInTheDocument()

    // Directly invoke onAddToCalendar (Story 1.6f Task 7) instead of driving the
    // removed button/dialog UI -- handleAddToCalendar's own unauthenticated
    // shortcut (sign-in prompt, no mutation) is unchanged by Task 6's relocation.
    await capturedEventDetailViewProps.onAddToCalendar(["sched_1"])

    expect(mockRequestLogin).toHaveBeenCalled()
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
  })

  it("unauthenticated correct data click asks to sign in and opens no dialog when the popup is closed", async () => {
    mockSession = null
    renderComponent()

    expect(await screen.findByRole("heading", { name: "Test Event" })).toBeInTheDocument()

    const moreBtn = await screen.findByRole("button", { name: "EventDetailsPage.moreActionsButtonLabel" })
    fireEvent.click(moreBtn)

    const correctBtn = await screen.findByRole("menuitem", { name: "EventDetailsPage.correctDataMenuItemLabel" })
    fireEvent.click(correctBtn)

    expect(mockRequestLogin).toHaveBeenCalled()
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
  })

  it("unauthenticated report click asks to sign in and opens no dialog when the popup is closed", async () => {
    mockSession = null
    renderComponent()

    expect(await screen.findByRole("heading", { name: "Test Event" })).toBeInTheDocument()

    const moreBtn = await screen.findByRole("button", { name: "EventDetailsPage.moreActionsButtonLabel" })
    fireEvent.click(moreBtn)

    const reportBtn = await screen.findByRole("menuitem", { name: "EventDetailsPage.reportMenuItemLabel" })
    fireEvent.click(reportBtn)

    expect(mockRequestLogin).toHaveBeenCalled()
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
  })

  // Story 12.5, layout fix L8: the "More actions" kebab sits in the top header row, not in the organizer row.
  it("page route: the kebab is the last control of the sticky top row (after Back), outside the page card and the event article", async () => {
    renderComponent()
    expect(await screen.findByRole("heading", { name: "Test Event" })).toBeInTheDocument()
    const row = screen.getByTestId("event-page-header")
    const kebab = await screen.findByRole("button", { name: "EventDetailsPage.moreActionsButtonLabel" })
    expect(row).toContainElement(kebab)
    expect(kebab.closest("article")).toBeNull()
    expect(kebab).toHaveAttribute("aria-haspopup", "menu")
    expect(kebab.parentElement).toHaveClass("ml-auto")
    expect(row.lastElementChild).toBe(kebab.parentElement)
    // The round 40 px button of the row, with the 44 px hit area.
    expect(kebab).toHaveClass("h-10", "w-10", "rounded-md", "bg-card", "border-ink", "text-card-foreground")
    expect(kebab.className).toContain("before:-inset-1")
    // Exactly one kebab in the document.
    expect(screen.getAllByRole("button", { name: "EventDetailsPage.moreActionsButtonLabel" })).toHaveLength(1)
  })

  it("page route: the menu holds Correct data and Report only (no Add to calendar, no Follow organizer), and an authenticated pick opens its dialog", async () => {
    renderComponent()
    expect(await screen.findByRole("heading", { name: "Test Event" })).toBeInTheDocument()
    fireEvent.click(await screen.findByRole("button", { name: "EventDetailsPage.moreActionsButtonLabel" }))
    expect(screen.getAllByRole("menuitem").map((m) => m.textContent)).toEqual([
      "EventDetailsPage.correctDataMenuItemLabel",
      "EventDetailsPage.reportMenuItemLabel",
    ])
    fireEvent.click(screen.getByRole("menuitem", { name: "EventDetailsPage.reportMenuItemLabel" }))
    expect(mockRequestLogin).not.toHaveBeenCalled()
    expect(await screen.findByRole("dialog")).toBeInTheDocument()
  })

  describe("Not interested in the detail menu (Story 15.8 AC 15)", () => {
    beforeEach(() => useDiscoveryListStore.getState().clear())
    afterEach(() => useDiscoveryListStore.getState().clear())
    const openMenu = async () => {
      expect(await screen.findByRole("heading", { name: "Test Event" })).toBeInTheDocument()
      fireEvent.click(await screen.findByRole("button", { name: "EventDetailsPage.moreActionsButtonLabel" }))
    }

    it("adds the item after the existing ones for a signed-in user while the server switch is on", async () => {
      mockPersonalizationAvailable = true
      renderComponent()
      await openMenu()
      await waitFor(() =>
        expect(screen.getAllByRole("menuitem").map((m) => m.textContent)).toEqual([
          "EventDetailsPage.correctDataMenuItemLabel",
          "EventDetailsPage.reportMenuItemLabel",
          "NotInterested.menuItem",
        ]),
      )
    })

    it("is not offered while the server switch is off, or to a signed-out visitor", async () => {
      mockPersonalizationAvailable = false
      const first = renderComponent()
      await openMenu()
      await waitFor(() => expect(screen.getAllByRole("menuitem")).toHaveLength(2))
      expect(screen.queryByRole("menuitem", { name: "NotInterested.menuItem" })).toBeNull()
      first.unmount()
      mockPersonalizationAvailable = true
      mockSession = null
      renderComponent()
      await openMenu()
      expect(screen.getAllByRole("menuitem")).toHaveLength(2)
    })

    // The page was opened from the Discovery list inside the app: the pinned list is in memory (a reload empties it).
    const pinList = () => {
      const store = useDiscoveryListStore.getState()
      store.pin(DiscoveryList.Anytime, { ids: [currentMockEvent.id, "other"], source: DiscoverySource.Own, generatedAt: null }, { viewer: "u_1", day: "2026-12-27" })
      store.setCurrentList(DiscoveryList.Anytime)
    }

    it("sends the mutation, shows the Undo toast and goes back to the Discovery list it came from, where the card is already gone", async () => {
      mockPersonalizationAvailable = true
      mockSearchParams = new URLSearchParams("fromList=discovery")
      pinList()
      renderComponent()
      await openMenu()
      fireEvent.click(await screen.findByRole("menuitem", { name: "NotInterested.menuItem" }))
      await waitFor(() => expect(mockRouterBack).toHaveBeenCalledTimes(1))
      expect(mockSetNotInterestedCalls).toEqual([{ eventId: currentMockEvent.id, value: true }])
      expect(mockToast).toHaveBeenCalledWith("NotInterested.hiddenToast", expect.objectContaining({ action: expect.objectContaining({ label: "NotInterested.undo" }) }))
      expect(mockPosthogCapture).not.toHaveBeenCalledWith(expect.stringMatching(/interested/i), expect.anything())
      // A dismissal made here is what the list shows when the user is back (the pinned store is shared).
      const state = useDiscoveryListStore.getState()
      expect(state.dismissedIds).toEqual([currentMockEvent.id])
      expect(selectShownIds(state, DiscoveryList.Anytime, "u_1")).toEqual(["other"])
    })

    it("a double activation sends one save, shows one toast and goes back once (review 2026-12-27)", async () => {
      mockPersonalizationAvailable = true
      mockSearchParams = new URLSearchParams("fromList=discovery")
      pinList()
      renderComponent()
      await openMenu()
      const item = await screen.findByRole("menuitem", { name: "NotInterested.menuItem" })
      act(() => {
        fireEvent.click(item)
        fireEvent.click(item)
      })
      await waitFor(() => expect(mockRouterBack).toHaveBeenCalled())
      await new Promise((resolve) => setTimeout(resolve, 50))
      expect(mockRouterBack).toHaveBeenCalledTimes(1)
      expect(mockSetNotInterestedCalls).toHaveLength(1)
      expect(mockToast).toHaveBeenCalledTimes(1)
    })

    it("does not go back when the user left the page while the save was still running (review round 2)", async () => {
      mockPersonalizationAvailable = true
      mockSearchParams = new URLSearchParams("fromList=discovery")
      pinList()
      renderComponent()
      await openMenu()
      fireEvent.click(await screen.findByRole("menuitem", { name: "NotInterested.menuItem" }))
      window.history.pushState({}, "", "/en/somewhere-else") // the modal was closed or the user moved on before the answer
      await waitFor(() => expect(mockSetNotInterestedCalls).toHaveLength(1))
      await new Promise((resolve) => setTimeout(resolve, 80))
      expect(mockRouterBack).not.toHaveBeenCalled()
      window.history.pushState({}, "", "/")
    })

    it("fromList=discovery with no list in memory (a reload or a pasted link) stays on the page (review 2026-12-27)", async () => {
      mockPersonalizationAvailable = true
      mockSearchParams = new URLSearchParams("fromList=discovery")
      renderComponent()
      await openMenu()
      fireEvent.click(await screen.findByRole("menuitem", { name: "NotInterested.menuItem" }))
      await waitFor(() => expect(mockSetNotInterestedCalls).toHaveLength(1))
      expect(mockToast).toHaveBeenCalled()
      expect(mockRouterBack).not.toHaveBeenCalled()
    })

    it("with no list context (a direct link) the user stays and the toast shows", async () => {
      mockPersonalizationAvailable = true
      renderComponent()
      await openMenu()
      fireEvent.click(await screen.findByRole("menuitem", { name: "NotInterested.menuItem" }))
      await waitFor(() => expect(mockSetNotInterestedCalls).toHaveLength(1))
      expect(mockToast).toHaveBeenCalled()
      expect(mockRouterBack).not.toHaveBeenCalled()
    })
  })

  it("@modal route: the kebab sits at the right end of the modal header card; there is no Close button, Back closes it as in the prototype (layout fix L10, owner 2026-12-23)", async () => {
    render(
      <NuqsTestingAdapter>
        <QueryClientProvider client={queryClient}>
          <EventDetailWrapper slug="test-event" isModal />
        </QueryClientProvider>
      </NuqsTestingAdapter>
    )
    expect(await screen.findByRole("heading", { name: "Test Event" })).toBeInTheDocument()
    const kebab = await screen.findByRole("button", { name: "EventDetailsPage.moreActionsButtonLabel" })
    // The prototype's header has Back and no Close at any width: Back, Escape and the backdrop close the dialog.
    expect(screen.queryByRole("button", { name: "EventDetailsPage.closeModal" })).toBeNull()
    expect(kebab.closest("article")).toBeNull()
    expect(kebab.parentElement).toHaveClass("ml-auto", "shrink-0")
    expect(kebab.parentElement!.lastElementChild).toBe(kebab)
    const back = screen.getByRole("button", { name: "EventDetailsPage.backToList" })
    expect(back.className).not.toMatch(/md:hidden|max-md:hidden/)
    expect(screen.getAllByRole("button", { name: "EventDetailsPage.moreActionsButtonLabel" })).toHaveLength(1)
    // The kebab and Back share one look: 40 px square, a 44 px hit area and the focus ring.
    for (const b of [kebab, back]) for (const c of ["h-10", "w-10", "rounded-md", "before:-inset-1", "focus-visible:ring-2"]) expect(b.className).toContain(c)
    fireEvent.click(kebab)
    expect(screen.getAllByRole("menuitem")).toHaveLength(2)
  })

  it("there is no kebab while the event loads", async () => {
    // The event read never answers: the wrapper stays pending.
    server.use(api.query("getEventBySlug", async () => {
      await delay("infinite")
      return HttpResponse.json({ data: {} })
    }))
    const { unmount } = renderComponent()
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50))
    })
    expect(screen.queryByRole("heading", { name: "Test Event" })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "EventDetailsPage.moreActionsButtonLabel" })).not.toBeInTheDocument()
    unmount()
  })

  it("there is no kebab when the event failed to load", async () => {
    server.use(api.query("getEventBySlug", () => HttpResponse.json({ errors: [{ message: "Event read failed" }] })))
    const { unmount } = renderComponent()
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 100))
    })
    expect(screen.queryByRole("heading", { name: "Test Event" })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "EventDetailsPage.moreActionsButtonLabel" })).not.toBeInTheDocument()
    unmount()
  })

  // Story 1.6f Task 8 (AC3): badge click navigates to Discovery with exactly
  // one facet param -- no existing searchParams carried over.
  it("clicking a category badge calls router.push with exactly /?categories=<value>, not carrying over existing searchParams", async () => {
    currentMockEvent.categories = ["MUSIC"] as any
    mockSearchParams = new URLSearchParams("q=some-search&types=WORKSHOP")
    renderComponent()

    expect(await screen.findByRole("heading", { name: "Test Event" })).toBeInTheDocument()

    const categoryBtn = await screen.findByRole("button", { name: "EventCategory.MUSIC" })
    fireEvent.click(categoryBtn)

    expect(mockRouterPush).toHaveBeenCalledWith("/?categories=MUSIC")
    expect(mockRouterPush).toHaveBeenCalledTimes(1)
  })

  it("clicking a type badge calls router.push with exactly /?types=<value>, not carrying over existing searchParams", async () => {
    currentMockEvent.types = ["FESTIVAL"] as any
    mockSearchParams = new URLSearchParams("q=some-search&categories=MUSIC")
    renderComponent()

    expect(await screen.findByRole("heading", { name: "Test Event" })).toBeInTheDocument()

    const typeBtn = await screen.findByRole("button", { name: "EventType.FESTIVAL" })
    fireEvent.click(typeBtn)

    expect(mockRouterPush).toHaveBeenCalledWith("/?types=FESTIVAL")
    expect(mockRouterPush).toHaveBeenCalledTimes(1)
  })

  // Story 1.6g (AC5) — hashtag-pill click navigates to Discovery with a `#`-prefixed, URL-encoded
  // `q` param, a clean single-facet reset -- no existing searchParams carried over, mirroring the
  // onCategoryClick/onTypeClick tests above.
  it("clicking a hashtag pill calls router.push with exactly /?q=%23<tag>, not carrying over existing searchParams", async () => {
    currentMockEvent.hashtags = ["frcc2026"]
    mockSearchParams = new URLSearchParams("q=some-search&types=WORKSHOP")
    renderComponent()

    expect(await screen.findByRole("heading", { name: "Test Event" })).toBeInTheDocument()

    const hashtagBtn = await screen.findByRole("button", { name: "#frcc2026" })
    fireEvent.click(hashtagBtn)

    expect(mockRouterPush).toHaveBeenCalledWith("/?q=%23frcc2026")
    expect(mockRouterPush).toHaveBeenCalledTimes(1)
  })

  it("renders the hidden empty state if isHiddenForCurrentUser is true", async () => {
    currentMockEvent.isHiddenForCurrentUser = true as any
    renderComponent()

    // Wait for empty state title
    expect(await screen.findByRole("heading", { name: "EventDetailsPage.hiddenAfterReportTitle" })).toBeInTheDocument()
    expect(screen.getByText("EventDetailsPage.hiddenAfterReportBody")).toBeInTheDocument()
    expect(screen.queryByRole("heading", { name: "Test Event" })).not.toBeInTheDocument()
  })

  it("renders the hidden empty state immediately after successful report submission without full page reload", async () => {
    renderComponent()

    expect(await screen.findByRole("heading", { name: "Test Event" })).toBeInTheDocument()

    const moreBtn = await screen.findByRole("button", { name: "EventDetailsPage.moreActionsButtonLabel" })
    fireEvent.click(moreBtn)

    const reportBtn = await screen.findByRole("menuitem", { name: "EventDetailsPage.reportMenuItemLabel" })
    fireEvent.click(reportBtn)

    // Verify dialog opened
    expect(await screen.findByRole("heading", { name: "EventReportForm.dialogTitle" })).toBeInTheDocument()

    // Select personal
    const personalRadio = document.getElementById("reason-personal") as HTMLButtonElement
    fireEvent.click(personalRadio)

    const form = document.querySelector("form")
    expect(form).toBeInTheDocument()
    fireEvent.submit(form!)

    // Verify it transitions to hidden empty state
    expect(await screen.findByRole("heading", { name: "EventDetailsPage.hiddenAfterReportTitle" })).toBeInTheDocument()
    expect(screen.queryByRole("heading", { name: "Test Event" })).not.toBeInTheDocument()
  })

  it("renders Carousel layout structure and supports button-click navigation", async () => {
    mockSearchParams = new URLSearchParams("fromList=favorites&favoriteIds=evt_1,evt_2")
    renderComponent()

    // Verify Carousel container region exists
    const carouselRegion = await screen.findByRole("region")
    expect(carouselRegion).toBeInTheDocument()
    expect(carouselRegion).toHaveAttribute("aria-roledescription", "carousel")

    const prevButton = await screen.findByRole("button", { name: "EventDetailsPage.previous" })
    const nextButton = await screen.findByRole("button", { name: "EventDetailsPage.next" })

    expect(prevButton).toBeInTheDocument()
    expect(nextButton).toBeInTheDocument()

    // Click next calls replace
    fireEvent.click(nextButton)
    await waitFor(() => {
      expect(mockRouterReplace).toHaveBeenCalledWith(
        "/events/second-event?fromList=favorites&favoriteIds=evt_1%2Cevt_2"
      )
    })
  })

  it("renders card-level peek previews with the real list-item image on both sides, and none when a direction is disabled", async () => {
    // Current event (evt_2) sits in the middle of a 3-item favorites list, so both
    // a previous peek (evt_1) and a next peek (evt_3) should render.
    currentMockEvent.id = "evt_2"
    currentMockEvent.slug = "second-event"
    currentMockEvent.eventName = "Second Event"
    mockSearchParams = new URLSearchParams("fromList=favorites&favoriteIds=evt_1,evt_2,evt_3")

    renderComponent()

    expect(await screen.findByRole("heading", { name: "Second Event" })).toBeInTheDocument()

    // Story 11.25: the page has no poster above the title, so the peek cards are skeletons only (no image) on both sides.
    expect(document.querySelectorAll('[aria-hidden="true"].animate-pulse')).toHaveLength(2)
    expect(document.querySelector('img[src="https://example.com/evt3.jpg"]')).toBeNull()

    // Only real content ("Second Event") is a heading — peek cards carry no real text.
    expect(screen.queryByText("Test Event")).not.toBeInTheDocument()
    expect(screen.queryByText("Third Event")).not.toBeInTheDocument()

    // Both known adjacent targets are prefetched so a committed Next/Previous
    // navigation resolves before the route-level RouteLoader fallback can show.
    await waitFor(() => {
      expect(mockRouterPrefetch).toHaveBeenCalledWith(
        "/events/test-event?fromList=favorites&favoriteIds=evt_1%2Cevt_2%2Cevt_3"
      )
      expect(mockRouterPrefetch).toHaveBeenCalledWith(
        "/events/third-event?fromList=favorites&favoriteIds=evt_1%2Cevt_2%2Cevt_3"
      )
    })
  })

  it("renders no peek preview when there is no list context (deep link)", async () => {
    renderComponent()

    expect(await screen.findByRole("heading", { name: "Test Event" })).toBeInTheDocument()

    // No list context => no Carousel chrome, no peek images at all.
    expect(screen.queryByRole("img", { hidden: true })).not.toBeInTheDocument()

    // Nothing to prefetch either — a genuine cold/direct-URL open has no known
    // adjacent target, so the route-level RouteLoader is expected here.
    expect(mockRouterPrefetch).not.toHaveBeenCalled()
  })

  it("renders timezone clarification indicator for NEEDS_CLARIFICATION schedule", async () => {
    currentMockMeRole = "moderator"
    renderComponent()

    expect(await screen.findByRole("heading", { name: "Test Event" })).toBeInTheDocument()

    // The first schedule (sched_1) has NEEDS_CLARIFICATION, should render indicator
    const timezoneLabel = await screen.findByText("EventDetailsPage.timezoneClarificationLabel")
    expect(timezoneLabel).toBeInTheDocument()
  })

  it("does not render timezone clarification indicator for RESOLVED schedule", async () => {
    currentMockMeRole = "moderator"
    renderComponent()

    expect(await screen.findByRole("heading", { name: "Test Event" })).toBeInTheDocument()

    // Should render twice (once for each schedule), but second one (sched_2) should not have it
    const clarificationLabels = screen.queryAllByText("EventDetailsPage.timezoneClarificationLabel")
    expect(clarificationLabels).toHaveLength(1) // Only first schedule
  })

  it("never shows the timezone prompt to a non-moderator (user or anonymous)", async () => {
    renderComponent()
    expect(await screen.findByRole("heading", { name: "Test Event" })).toBeInTheDocument()
    expect(screen.queryByText("EventDetailsPage.timezoneClarificationLabel")).not.toBeInTheDocument()
    expect(screen.queryByPlaceholderText("EventDetailsPage.timezoneSelectPlaceholder")).not.toBeInTheDocument()
  })

  it("shows a moderator a Re-extract button for a single source post (AD-40)", async () => {
    currentMockMeRole = "moderator"
    currentMockEvent.sourcePosts = [
      {
        postId: "post-1",
        isPrimary: true,
        title: "Costume contest",
        sourcePostUrl: "https://www.instagram.com/p/x/",
        account: { accountId: "acct-1", platform: "instagram", username: "acct_one", displayName: "Acct One", profileImageUrl: null },
      },
    ]
    renderComponent()

    expect(await screen.findByRole("heading", { name: "Test Event" })).toBeInTheDocument()
    expect(await screen.findByRole("button", { name: "ReextractPreview.reextractButton" })).toBeInTheDocument()
  })

  it("never shows the Re-extract panel to a non-moderator (AD-40)", async () => {
    currentMockMeRole = "user"
    currentMockEvent.sourcePosts = [
      {
        postId: "post-1",
        isPrimary: true,
        account: { accountId: "acct-1", platform: "instagram", username: "acct_one", displayName: "Acct One", profileImageUrl: null },
      },
    ]
    renderComponent()

    expect(await screen.findByRole("heading", { name: "Test Event" })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "ReextractPreview.reextractButton" })).not.toBeInTheDocument()
  })

  it("authenticated timezone submit calls mutation and shows success message", async () => {
    currentMockMeRole = "moderator"
    renderComponent()

    expect(await screen.findByRole("heading", { name: "Test Event" })).toBeInTheDocument()

    const timezoneInput = await screen.findByPlaceholderText("EventDetailsPage.timezoneSelectPlaceholder") as HTMLInputElement
    fireEvent.change(timezoneInput, { target: { value: "America/New_York" } })

    const submitButton = await screen.findByRole("button", { name: "EventDetailsPage.timezoneSubmitLabel" })
    fireEvent.click(submitButton)

    // Optimistic update should show success announcement in live region
    const liveRegion = document.querySelector('[aria-live="polite"]')
    await waitFor(() => {
      expect(liveRegion?.textContent).toContain("EventDetailsPage.timezoneSubmitSuccessAnnouncement")
    })
  })

  it("timezone submit failure shows error message and rolls back optimistic update", async () => {
    currentMockMeRole = "moderator"
    // Override handler for this test to return error
    server.use(
      graphql.link("*/api/graphql").mutation("resolveScheduleTimezone", () => {
        return HttpResponse.json({ errors: [{ message: "Mutation failed" }] })
      })
    )

    renderComponent()

    expect(await screen.findByRole("heading", { name: "Test Event" })).toBeInTheDocument()

    const timezoneInput = await screen.findByPlaceholderText("EventDetailsPage.timezoneSelectPlaceholder") as HTMLInputElement
    fireEvent.change(timezoneInput, { target: { value: "America/New_York" } })

    const submitButton = await screen.findByRole("button", { name: "EventDetailsPage.timezoneSubmitLabel" })
    fireEvent.click(submitButton)

    // Error message should appear in live region
    const liveRegion = document.querySelector('[aria-live="polite"]')
    await waitFor(() => {
      expect(liveRegion?.textContent).toContain("EventDetailsPage.timezoneSubmitErrorAnnouncement")
    })
  })

  it("renders a video when videoUrl is provided", async () => {
    currentMockEvent.videoUrl = "https://example.com/video.mp4"

    renderComponent()

    expect(await screen.findByRole("heading", { name: "Test Event" })).toBeInTheDocument()
    await expandPoster()

    const videoEl = await screen.findByTestId("event-video") as HTMLVideoElement
    expect(videoEl).toBeInTheDocument()
    expect(videoEl).toHaveAttribute("src", "https://example.com/video.mp4")
  })

  it("swaps image source to durableImageUrl when imageUrl fails to load", async () => {
    currentMockEvent.imageUrl = "https://example.com/original.jpg"
    currentMockEvent.durableImageUrl = "https://example.com/durable.jpg"

    renderComponent()

    // Wait for the event to load, open the poster row and find the image
    expect(await screen.findByRole("heading", { name: "Test Event" })).toBeInTheDocument()
    await expandPoster()
    const img = await screen.findByRole("img", { name: "Test Event" })
    expect(img).toBeInTheDocument()
    expect(img).toHaveAttribute("src", "https://example.com/original.jpg")

    // Fire error on the img element to trigger fallback
    fireEvent.error(img)

    // Assert that the img src has changed to the durableImageUrl
    expect(img).toHaveAttribute("src", "https://example.com/durable.jpg")
  })

  // Owner 2026-12-23: the organizer row (the source account's follow toggle below the highlight) was removed from the event page. Its eleven
  // tests (subscribe, unsubscribe, cap refusal, analytics on failure, DW-009 neutral state) went with it; the coauthor toggles under "Sources" keep theirs.
  it("draws no follow toggle for the source account (the organizer row is gone), even when the event has a source account profile", async () => {
    currentMockEvent.sourceSocialMediaAccountProfile = {
      accountId: "123",
      platform: "instagram",
      username: "org",
      displayName: "Org",
      profileImageUrl: null,
    }
    currentMockSubscriptions = []

    renderComponent()

    expect(await screen.findByRole("heading", { name: "Test Event" })).toBeInTheDocument()
    expect(screen.queryByTestId("subscribe-toggle")).toBeNull()
    expect(screen.queryByRole("button", { name: "EventDetailsPage.followShortLabel" })).toBeNull()
  })


  it("does NOT invoke getMySubscriptions when the event has no linked source account (Story 1.6c AC5, FIND-030)", async () => {
    currentMockEvent.sourceSocialMediaAccountProfile = null

    const mySubscriptionsSpy = vi.fn(() =>
      HttpResponse.json({ data: { mySubscriptions: currentMockSubscriptions } })
    )
    server.use(api.query("getMySubscriptions", mySubscriptionsSpy))

    renderComponent()

    expect(await screen.findByRole("heading", { name: "Test Event" })).toBeInTheDocument()

    // Give any would-be in-flight request a chance to land before asserting it never did.
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(mySubscriptionsSpy).not.toHaveBeenCalled()
  })

  it("DOES invoke getMySubscriptions when the event has a linked source account and a session (Story 1.6c AC5, FIND-030)", async () => {
    currentMockEvent.sourceSocialMediaAccountProfile = {
      accountId: "123",
      platform: "instagram",
      username: "org",
      displayName: "Org",
      profileImageUrl: null,
    }

    const mySubscriptionsSpy = vi.fn(() =>
      HttpResponse.json({ data: { mySubscriptions: currentMockSubscriptions } })
    )
    server.use(api.query("getMySubscriptions", mySubscriptionsSpy))

    renderComponent()

    expect(await screen.findByRole("heading", { name: "Test Event" })).toBeInTheDocument()
    await waitFor(() => {
      expect(mySubscriptionsSpy).toHaveBeenCalled()
    })
  })

  describe("coauthor subscribe/unsubscribe toggles (Story 0.i6g)", () => {
    const coauthorA = {
      accountId: "coauthor-a",
      platform: "instagram",
      username: "coauthor_a",
      displayName: "Coauthor A",
      profileImageUrl: null,
    }
    const coauthorB = {
      accountId: "coauthor-b",
      platform: "instagram",
      username: "coauthor_b",
      displayName: "Coauthor B",
      profileImageUrl: null,
    }

    // Only moderators follow accounts.
    beforeEach(() => {
      currentMockMeRole = "moderator"
    })

    it("a regular user gets no follow button, and keeps the unfollow button of an account they still follow", async () => {
      currentMockMeRole = "user"
      currentMockEvent.coauthors = [coauthorA, coauthorB]
      currentMockSubscriptions = [{ id: "sub_coauthor-b", account: { accountId: "coauthor-b" } }]

      renderComponent()

      const list = await screen.findByRole("list", { name: "EventDetailsPage.coauthorsListAriaLabel" })
      const items = within(list).getAllByRole("listitem")
      await waitFor(() => {
        expect(within(items[1]).getByTestId("subscribe-toggle")).toHaveAttribute("aria-pressed", "true")
      })
      expect(within(items[0]).queryByTestId("subscribe-toggle")).not.toBeInTheDocument()
    })

    it("renders two coauthors as two SubscribedAccountCards", async () => {
      currentMockEvent.coauthors = [coauthorA, coauthorB]

      renderComponent()

      const list = await screen.findByRole("list", { name: "EventDetailsPage.coauthorsListAriaLabel" })
      await waitFor(() => {
        expect(within(list).getAllByTestId("subscribe-toggle")).toHaveLength(2)
      })
    })

    it("subscribing to coauthor A calls subscribeToAccount with coauthor A's own platform/accountId/username/displayName, and on success flips only that row -- the other coauthor's toggle state is unaffected", async () => {
      currentMockEvent.sourceSocialMediaAccountProfile = {
        accountId: "123",
        platform: "instagram",
        username: "org",
        displayName: "Org",
        profileImageUrl: null,
      }
      currentMockEvent.coauthors = [coauthorA, coauthorB]
      currentMockSubscriptions = []

      let capturedSubscribeInput: any = null
      server.use(
        api.mutation("SubscribeToAccount", ({ variables }) => {
          const { input } = variables as any
          capturedSubscribeInput = input
          currentMockSubscriptions = [
            ...currentMockSubscriptions,
            { id: `sub_${input.accountId}`, account: { accountId: input.accountId } },
          ]
          return HttpResponse.json({
            data: {
              subscribeToAccount: { ...input },
            },
          })
        })
      )

      renderComponent()

      const list = await screen.findByRole("list", { name: "EventDetailsPage.coauthorsListAriaLabel" })
      await waitFor(() => {
        expect(within(list).getAllByTestId("subscribe-toggle")).toHaveLength(2)
      })
      const items = within(list).getAllByRole("listitem")
      const toggleA = within(items[0]).getByTestId("subscribe-toggle")
      const toggleB = within(items[1]).getByTestId("subscribe-toggle")

      await waitFor(() => {
        expect(toggleA).toHaveAttribute("aria-pressed", "false")
        expect(toggleB).toHaveAttribute("aria-pressed", "false")
      })

      fireEvent.click(toggleA)

      await waitFor(() => {
        expect(capturedSubscribeInput).toEqual({
          platform: "instagram",
          accountId: "coauthor-a",
          username: "coauthor_a",
          displayName: "Coauthor A",
        })
      })

      await waitFor(() => {
        expect(within(items[0]).getByTestId("subscribe-toggle")).toHaveAttribute("aria-pressed", "true")
      })
      // Coauthor B is unaffected, and the source account has no toggle of its own any more (the organizer row was removed, owner 2026-12-23).
      expect(within(items[1]).getByTestId("subscribe-toggle")).toHaveAttribute("aria-pressed", "false")
      expect(screen.getAllByTestId("subscribe-toggle")).toHaveLength(2)
    })

    it("unsubscribing calls removeSubscription with that coauthor's own matched subscription id", async () => {
      currentMockEvent.coauthors = [coauthorA, coauthorB]
      currentMockSubscriptions = [
        { id: "sub_coauthor-a", account: { accountId: "coauthor-a" } },
        { id: "sub_coauthor-b", account: { accountId: "coauthor-b" } },
      ]

      let capturedRemoveId: string | null = null
      server.use(
        api.mutation("removeSubscription", ({ variables }) => {
          const { id } = variables as any
          capturedRemoveId = id
          currentMockSubscriptions = currentMockSubscriptions.filter((s) => s.id !== id)
          return HttpResponse.json({ data: { removeSubscription: { id } } })
        })
      )

      renderComponent()

      const list = await screen.findByRole("list", { name: "EventDetailsPage.coauthorsListAriaLabel" })
      const items = within(list).getAllByRole("listitem")
      const toggleB = within(items[1]).getByTestId("subscribe-toggle")

      await waitFor(() => {
        expect(toggleB).toHaveAttribute("aria-pressed", "true")
      })

      fireEvent.click(toggleB)

      await waitFor(() => {
        expect(capturedRemoveId).toBe("sub_coauthor-b")
      })
      await waitFor(() => {
        expect(within(items[1]).getByTestId("subscribe-toggle")).toHaveAttribute("aria-pressed", "false")
      })
    })

    it("clicking coauthor A's toggle while coauthor B's mutation is still in flight shows A as busy and B unaffected (AC6)", async () => {
      currentMockEvent.coauthors = [coauthorA, coauthorB]
      currentMockSubscriptions = []

      server.use(
        api.mutation("SubscribeToAccount", async ({ variables }) => {
          const { input } = variables as any
          await delay(50)
          currentMockSubscriptions = [
            ...currentMockSubscriptions,
            { id: `sub_${input.accountId}`, account: { accountId: input.accountId } },
          ]
          return HttpResponse.json({ data: { subscribeToAccount: { ...input } } })
        })
      )

      renderComponent()

      const list = await screen.findByRole("list", { name: "EventDetailsPage.coauthorsListAriaLabel" })
      const items = within(list).getAllByRole("listitem")
      const toggleA = within(items[0]).getByTestId("subscribe-toggle")
      const toggleB = within(items[1]).getByTestId("subscribe-toggle")

      await waitFor(() => {
        expect(toggleA).toHaveAttribute("aria-pressed", "false")
      })

      fireEvent.click(toggleA)

      // While A's mutation is in flight, A shows busy; B is unaffected (not busy).
      await waitFor(() => {
        expect(within(items[0]).getByTestId("subscribe-toggle")).toHaveAttribute("aria-busy", "true")
      })
      expect(within(items[1]).getByTestId("subscribe-toggle")).toHaveAttribute("aria-busy", "false")

      await waitFor(() => {
        expect(within(items[0]).getByTestId("subscribe-toggle")).toHaveAttribute("aria-pressed", "true")
      })
    })

    it("Story 3.19 (AC1, AC3, AC5): subscribing/unsubscribing a coauthor now emits sanitized subscription_toggle_succeeded events with source 'event_detail_coauthor' -- superseding Story 0.i6g AC9's zero-analytics behavior -- while the raw-accountId-leaking account_subscribed/account_unsubscribed events are never emitted", async () => {
      currentMockEvent.coauthors = [coauthorA]
      currentMockSubscriptions = []

      renderComponent()

      const list = await screen.findByRole("list", { name: "EventDetailsPage.coauthorsListAriaLabel" })
      const toggle = within(list).getByTestId("subscribe-toggle")

      await waitFor(() => {
        expect(toggle).toHaveAttribute("aria-pressed", "false")
      })

      fireEvent.click(toggle)

      await waitFor(() => {
        expect(toggle).toHaveAttribute("aria-pressed", "true")
      })

      expect(mockPosthogCapture).toHaveBeenCalledWith("subscription_toggle_succeeded", {
        action: "subscribe",
        platform: "instagram",
        source: "event_detail_coauthor",
      })

      expect(mockPosthogCapture).not.toHaveBeenCalledWith("account_subscribed", expect.anything())
      expect(mockPosthogCapture).not.toHaveBeenCalledWith("account_unsubscribed", expect.anything())

      fireEvent.click(toggle)

      await waitFor(() => {
        expect(toggle).toHaveAttribute("aria-pressed", "false")
      })

      expect(mockPosthogCapture).toHaveBeenCalledWith("subscription_toggle_succeeded", {
        action: "unsubscribe",
        platform: "instagram",
        source: "event_detail_coauthor",
      })
      expect(mockPosthogCapture).not.toHaveBeenCalledWith("account_subscribed", expect.anything())
      expect(mockPosthogCapture).not.toHaveBeenCalledWith("account_unsubscribed", expect.anything())
    })

    it("Story 3.19 (AC2, AC4): a coauthor subscribe failure (ClientError) emits subscription_toggle_failed with the sanitized errorCode", async () => {
      currentMockEvent.coauthors = [coauthorA]
      currentMockSubscriptions = []

      server.use(
        api.mutation("SubscribeToAccount", () => {
          return HttpResponse.json({
            errors: [{ message: "Scraper at capacity", extensions: { code: "SCRAPER_CAPACITY_EXCEEDED" } }],
          })
        })
      )

      renderComponent()

      const list = await screen.findByRole("list", { name: "EventDetailsPage.coauthorsListAriaLabel" })
      const toggle = within(list).getByTestId("subscribe-toggle")

      await waitFor(() => {
        expect(toggle).toHaveAttribute("aria-pressed", "false")
      })

      fireEvent.click(toggle)

      await waitFor(() => {
        expect(screen.getByText("EventDetailsPage.subscribeErrorAnnouncement")).toBeInTheDocument()
      })

      expect(mockPosthogCapture).toHaveBeenCalledWith("subscription_toggle_failed", {
        action: "subscribe",
        platform: "instagram",
        source: "event_detail_coauthor",
        errorCode: "SCRAPER_CAPACITY_EXCEEDED",
      })
    })

    it("Story 10.3a: a coauthor subscribe refused with the cap opens the cap dialog and fires the shown event with that coauthor's account id", async () => {
      currentMockEvent.coauthors = [coauthorA]
      currentMockSubscriptions = []
      server.use(
        api.mutation("SubscribeToAccount", () =>
          HttpResponse.json({ errors: [{ message: "server English text", extensions: { code: "SUBSCRIPTION_CAP_REACHED", activeCount: 5, reservedCount: 0, cap: 5 } }] })
        )
      )

      renderComponent()
      const list = await screen.findByRole("list", { name: "EventDetailsPage.coauthorsListAriaLabel" })
      const toggle = within(list).getByTestId("subscribe-toggle")
      await waitFor(() => expect(toggle).toHaveAttribute("aria-pressed", "false"))
      fireEvent.click(toggle)

      const dialog = await screen.findByTestId("subscription-cap-dialog")
      expect(within(dialog).getByTestId("subscription-cap-notice")).toHaveAttribute("data-cap", "5")
      expect(mockCapturePostHogEvent.mock.calls).toEqual([
        ["subscription_cap_upgrade_cta_shown", { currentSubscriptionCount: 5, reservedCount: 0, cap: 5, surface: "event_detail_coauthor", accountId: "coauthor-a" }],
      ])
      expect(mockPosthogCapture).toHaveBeenCalledWith("subscription_toggle_failed", { action: "subscribe", platform: "instagram", source: "event_detail_coauthor", errorCode: "SUBSCRIPTION_CAP_REACHED" })
      expect(within(list).getByTestId("subscribe-toggle")).toHaveAttribute("aria-pressed", "false")
    })

    it("Story 3.19 (AC6, review): two overlapping coauthor subscribe failures each report their own platform, not the last-clicked one", async () => {
      currentMockEvent.coauthors = [coauthorA, { ...coauthorB, platform: "twitter" }]
      currentMockSubscriptions = []

      server.use(
        api.mutation("SubscribeToAccount", () => {
          return HttpResponse.json({
            errors: [{ message: "Scraper at capacity", extensions: { code: "SCRAPER_CAPACITY_EXCEEDED" } }],
          })
        })
      )

      renderComponent()

      const list = await screen.findByRole("list", { name: "EventDetailsPage.coauthorsListAriaLabel" })
      await waitFor(() => {
        expect(within(list).getAllByTestId("subscribe-toggle")).toHaveLength(2)
      })
      const [toggleA, toggleB] = within(list).getAllByTestId("subscribe-toggle")

      // Both clicks land before either failure callback runs, so shared pending-account state
      // would already point at B when A's onError fires.
      fireEvent.click(toggleA)
      fireEvent.click(toggleB)

      await waitFor(() => {
        const failed = mockPosthogCapture.mock.calls.filter(([name]) => name === "subscription_toggle_failed")
        expect(failed).toHaveLength(2)
      })

      const platforms = mockPosthogCapture.mock.calls
        .filter(([name]) => name === "subscription_toggle_failed")
        .map(([, payload]) => (payload as { platform: string }).platform)
        .sort()
      expect(platforms).toEqual(["instagram", "twitter"])
    })

    it("Story 3.19 (AC4): a coauthor subscribe failure with a non-GraphQL network-level error emits subscription_toggle_failed with errorCode 'unknown'", async () => {
      currentMockEvent.coauthors = [coauthorA]
      currentMockSubscriptions = []

      server.use(
        api.mutation("SubscribeToAccount", () => {
          return HttpResponse.error()
        })
      )

      renderComponent()

      const list = await screen.findByRole("list", { name: "EventDetailsPage.coauthorsListAriaLabel" })
      const toggle = within(list).getByTestId("subscribe-toggle")

      await waitFor(() => {
        expect(toggle).toHaveAttribute("aria-pressed", "false")
      })

      fireEvent.click(toggle)

      await waitFor(() => {
        expect(screen.getByText("EventDetailsPage.subscribeErrorAnnouncement")).toBeInTheDocument()
      })

      expect(mockPosthogCapture).toHaveBeenCalledWith("subscription_toggle_failed", {
        action: "subscribe",
        platform: "instagram",
        source: "event_detail_coauthor",
        errorCode: "unknown",
      })
    })

    it("Story 3.19 (AC2, AC4): a coauthor unsubscribe failure (ClientError) emits subscription_toggle_failed with the sanitized errorCode, attributed to the coauthor being unsubscribed", async () => {
      currentMockEvent.coauthors = [coauthorA]
      currentMockSubscriptions = [{ id: "sub_coauthor-a", account: { accountId: "coauthor-a" } }]

      server.use(
        api.mutation("removeSubscription", () => {
          return HttpResponse.json({
            errors: [{ message: "Not found", extensions: { code: "NOT_FOUND" } }],
          })
        })
      )

      renderComponent()

      const list = await screen.findByRole("list", { name: "EventDetailsPage.coauthorsListAriaLabel" })
      const toggle = within(list).getByTestId("subscribe-toggle")

      await waitFor(() => {
        expect(toggle).toHaveAttribute("aria-pressed", "true")
      })

      fireEvent.click(toggle)

      await waitFor(() => {
        expect(screen.getByText("EventDetailsPage.unsubscribeErrorAnnouncement")).toBeInTheDocument()
      })

      expect(mockPosthogCapture).toHaveBeenCalledWith("subscription_toggle_failed", {
        action: "unsubscribe",
        platform: "instagram",
        source: "event_detail_coauthor",
        errorCode: "NOT_FOUND",
      })
    })

    it("Story 3.19 (AC6): two coauthors with different platforms toggled in sequence each produce their own correctly-attributed event, never the other's platform", async () => {
      const coauthorTiktok = {
        accountId: "coauthor-tiktok",
        platform: "tiktok",
        username: "coauthor_tt",
        displayName: "Coauthor TikTok",
        profileImageUrl: null,
      }
      currentMockEvent.coauthors = [coauthorA, coauthorTiktok]
      currentMockSubscriptions = []

      renderComponent()

      const list = await screen.findByRole("list", { name: "EventDetailsPage.coauthorsListAriaLabel" })
      await waitFor(() => {
        expect(within(list).getAllByTestId("subscribe-toggle")).toHaveLength(2)
      })
      const items = within(list).getAllByRole("listitem")
      const toggleA = within(items[0]).getByTestId("subscribe-toggle")
      const toggleTiktok = within(items[1]).getByTestId("subscribe-toggle")

      fireEvent.click(toggleA)
      await waitFor(() => {
        expect(toggleA).toHaveAttribute("aria-pressed", "true")
      })
      expect(mockPosthogCapture).toHaveBeenCalledWith("subscription_toggle_succeeded", {
        action: "subscribe",
        platform: "instagram",
        source: "event_detail_coauthor",
      })

      fireEvent.click(toggleTiktok)
      await waitFor(() => {
        expect(toggleTiktok).toHaveAttribute("aria-pressed", "true")
      })
      expect(mockPosthogCapture).toHaveBeenCalledWith("subscription_toggle_succeeded", {
        action: "subscribe",
        platform: "tiktok",
        source: "event_detail_coauthor",
      })

      // Neither activation's event ever carried the other coauthor's platform.
      const subscribeToggleCalls = mockPosthogCapture.mock.calls.filter(
        ([eventName]) => eventName === "subscription_toggle_succeeded"
      )
      expect(subscribeToggleCalls).toHaveLength(2)
      expect(subscribeToggleCalls.map(([, payload]) => payload.platform).sort()).toEqual(["instagram", "tiktok"])
    })

    it("Story 3.19 (AC2): every subscription_toggle_succeeded/failed call across success, failure, and coauthor cases carries only an allowlisted subset of action/platform/source/errorCode -- a future accidental spread of a larger object would fail this check even if its own narrow test missed it", async () => {
      const ALLOWED_KEYS = ["action", "platform", "source", "errorCode"]
      currentMockEvent.sourceSocialMediaAccountProfile = {
        accountId: "123",
        platform: "instagram",
        username: "org",
        displayName: "Org",
        profileImageUrl: null,
      }
      currentMockEvent.coauthors = [coauthorA]
      currentMockSubscriptions = []

      server.use(
        api.mutation("SubscribeToAccount", ({ variables }) => {
          const { input } = variables as any
          currentMockSubscriptions = [
            ...currentMockSubscriptions,
            { id: `sub_${input.accountId}`, account: { accountId: input.accountId } },
          ]
          return HttpResponse.json({ data: { subscribeToAccount: { ...input } } })
        }),
        api.mutation("removeSubscription", ({ variables }) => {
          const { id } = variables as any
          currentMockSubscriptions = currentMockSubscriptions.filter((s) => s.id !== id)
          return HttpResponse.json({ data: { removeSubscription: { id } } })
        })
      )

      renderComponent()

      // Exercise the source-account toggle: subscribe then unsubscribe. (The source-account
      // toggle is always the first "subscribe-toggle" in document order -- the coauthor list
      // renders after it -- matching the existing convention used elsewhere in this file, e.g.
      // `screen.getAllByTestId("subscribe-toggle")[0]`.)
      await screen.findByRole("heading", { name: "Test Event" })
      const sourceToggle = screen.getAllByTestId("subscribe-toggle")[0]
      await waitFor(() => expect(sourceToggle).toHaveAttribute("aria-pressed", "false"))
      fireEvent.click(sourceToggle)
      await waitFor(() => expect(sourceToggle).toHaveAttribute("aria-pressed", "true"))
      fireEvent.click(sourceToggle)
      await waitFor(() => expect(sourceToggle).toHaveAttribute("aria-pressed", "false"))

      // Exercise the coauthor toggle: subscribe then unsubscribe.
      const list = await screen.findByRole("list", { name: "EventDetailsPage.coauthorsListAriaLabel" })
      const coauthorToggle = within(list).getByTestId("subscribe-toggle")
      await waitFor(() => expect(coauthorToggle).toHaveAttribute("aria-pressed", "false"))
      fireEvent.click(coauthorToggle)
      await waitFor(() => expect(coauthorToggle).toHaveAttribute("aria-pressed", "true"))
      fireEvent.click(coauthorToggle)
      await waitFor(() => expect(coauthorToggle).toHaveAttribute("aria-pressed", "false"))

      const sanitizedCalls = mockPosthogCapture.mock.calls.filter(
        ([eventName]) => eventName === "subscription_toggle_succeeded" || eventName === "subscription_toggle_failed"
      )
      expect(sanitizedCalls.length).toBeGreaterThan(0)
      for (const [, payload] of sanitizedCalls) {
        const keys = Object.keys(payload)
        expect(keys.length).toBeGreaterThan(0)
        for (const key of keys) {
          expect(ALLOWED_KEYS).toContain(key)
        }
      }
    })

    it("DOES invoke getMySubscriptions when the event has coauthors but no sourceSocialMediaAccountProfile (AC11)", async () => {
      currentMockEvent.sourceSocialMediaAccountProfile = null
      currentMockEvent.coauthors = [coauthorA]

      const mySubscriptionsSpy = vi.fn(() =>
        HttpResponse.json({ data: { mySubscriptions: currentMockSubscriptions } })
      )
      server.use(api.query("getMySubscriptions", mySubscriptionsSpy))

      renderComponent()

      expect(await screen.findByRole("heading", { name: "Test Event" })).toBeInTheDocument()
      await waitFor(() => {
        expect(mySubscriptionsSpy).toHaveBeenCalled()
      })
    })
  })

  it("registers the Instagram embed.js caching service worker with the current locale's scope (Story 0.38 AC1/AC2, Task 1.5)", async () => {
    const registerSpy = vi.fn().mockResolvedValue({ scope: "/en/events/" })
    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value: { register: registerSpy },
    })

    renderComponent()

    expect(await screen.findByRole("heading", { name: "Test Event" })).toBeInTheDocument()

    await waitFor(() => {
      expect(registerSpy).toHaveBeenCalledWith("/instagram-embed-cache-sw.js", {
        scope: "/en/events/",
      })
    })
    // Never the unrelated, root-scoped FCM worker or this project's own
    // same-origin widget-embedding script (AC1's explicit disambiguation).
    expect(registerSpy).not.toHaveBeenCalledWith(
      "/firebase-messaging-sw.js",
      expect.anything()
    )
    expect(registerSpy).not.toHaveBeenCalledWith("/embed.js", expect.anything())
  })

  it("does not throw when 'serviceWorker' is unsupported by the browser (AC1's guard)", async () => {
    const originalDescriptor = Object.getOwnPropertyDescriptor(navigator, "serviceWorker")
    // The guard is `'serviceWorker' in navigator` — an `in` check, not a
    // truthiness check — so the property key itself must be absent (not just
    // `undefined`-valued) to exercise the unsupported-browser branch.
    // @ts-expect-error -- deliberately deleting a non-optional DOM property for this test
    delete navigator.serviceWorker

    expect(() => renderComponent()).not.toThrow()
    expect(await screen.findByRole("heading", { name: "Test Event" })).toBeInTheDocument()

    if (originalDescriptor) {
      Object.defineProperty(navigator, "serviceWorker", originalDescriptor)
    }
  })

  describe("related events lazy load (Story 3.6u)", () => {
    const triggerSentinelVisible = () => {
      const observer = intersectionObserverInstances[intersectionObserverInstances.length - 1]
      observer.trigger(true)
    }

    it("never fires relatedEventIds/events before the sentinel reports visible, then fires once it does", async () => {
      currentMockEvent.sourcePosts = [
        {
          postId: "post-1",
          isPrimary: true,
          account: { accountId: "acct-1", platform: "instagram", username: "acct_one", displayName: "Acct One", profileImageUrl: null },
        },
      ]
      currentMockRelatedEventGroups = [{ postId: "post-1", eventIds: ["evt_2"] }]

      renderComponent()

      expect(await screen.findByRole("heading", { name: "Test Event" })).toBeInTheDocument()

      // Not visible yet -- never fired.
      expect(mockGetRelatedEventIdsHandler).not.toHaveBeenCalled()
      expect(capturedEventDetailViewProps.relatedEventGroups).toBeUndefined()

      triggerSentinelVisible()

      await waitFor(() => {
        expect(mockGetRelatedEventIdsHandler).toHaveBeenCalled()
      })
      await waitFor(() => {
        expect(capturedEventDetailViewProps.relatedEventGroups).toEqual([
          expect.objectContaining({ postId: "post-1", totalCount: 1 }),
        ])
      })
      expect(capturedEventDetailViewProps.relatedEventGroups[0].events).toEqual([
        expect.objectContaining({ id: "evt_2", slug: "second-event" }),
      ])
    })

    it("passes the date precision of a related event's main schedule on, so its compact card can show a month (Story 11.33 part B review)", async () => {
      currentMockEvent.sourcePosts = [
        {
          postId: "post-1",
          isPrimary: true,
          account: { accountId: "acct-1", platform: "instagram", username: "acct_one", displayName: "Acct One", profileImageUrl: null },
        },
      ]
      currentMockRelatedEventGroups = [{ postId: "post-1", eventIds: ["evt_2", "evt_3"] }]
      renderComponent()
      expect(await screen.findByRole("heading", { name: "Test Event" })).toBeInTheDocument()
      triggerSentinelVisible()
      await waitFor(() => {
        expect(capturedEventDetailViewProps.relatedEventGroups?.[0]?.events).toHaveLength(2)
      })
      const byId = Object.fromEntries(capturedEventDetailViewProps.relatedEventGroups[0].events.map((e: any) => [e.id, e.datePrecision]))
      expect(byId).toEqual({ evt_2: "day", evt_3: "month" })
    })

    it("never delays or blocks the primary eventBySlug render while the related-events queries are pending", async () => {
      currentMockEvent.sourcePosts = [
        {
          postId: "post-1",
          isPrimary: true,
          account: { accountId: "acct-1", platform: "instagram", username: "acct_one", displayName: "Acct One", profileImageUrl: null },
        },
      ]
      currentMockRelatedEventGroups = [{ postId: "post-1", eventIds: ["evt_2"] }]
      currentMockRelatedEventIdsDelayMs = 50

      renderComponent()

      // The primary heading renders immediately, well before the (delayed) related-events
      // fetch would ever resolve -- it is never awaited/gated on.
      expect(await screen.findByRole("heading", { name: "Test Event" })).toBeInTheDocument()

      triggerSentinelVisible()

      await waitFor(() => {
        expect(capturedEventDetailViewProps.isRelatedEventsLoading).toBe(true)
      })
      // The primary content is already fully rendered -- isRelatedEventsLoading only governs
      // the Related Events section's own skeleton, never the rest of the page.
      expect(screen.getByRole("heading", { name: "Test Event" })).toBeInTheDocument()

      await waitFor(() => {
        expect(capturedEventDetailViewProps.isRelatedEventsLoading).toBe(false)
      })
    })

    it("labels each group from the already-loaded sourcePosts account data (no second account fetch) and builds the See-all href", async () => {
      currentMockEvent.sourcePosts = [
        {
          postId: "post-1",
          isPrimary: true,
          platformPostId: "ig-post-1",
          postType: "post",
          account: { accountId: "acct-1", platform: "instagram", username: "acct_one", displayName: "Acct One", profileImageUrl: null },
        },
      ]
      currentMockRelatedEventGroups = [{ postId: "post-1", eventIds: ["evt_2", "evt_3"] }]

      renderComponent()
      expect(await screen.findByRole("heading", { name: "Test Event" })).toBeInTheDocument()

      triggerSentinelVisible()

      // Everything is checked on ONE group object, inside the same waitFor callback. The mock
      // keeps only the latest render's props in a module variable, so reading it again after the
      // wait could pick up a different, later render (one whose group has no events) when the run
      // is slow: seen twice on master CI and once in four runs locally with the CPU busy. The
      // cause of that later render was not traced.
      let group: any
      await waitFor(() => {
        group = capturedEventDetailViewProps.relatedEventGroups?.[0]
        // No second account-resolving query was ever registered for this flow -- `getEvents`
        // (the only query the second step fires) never selects account/sourcePosts fields, and
        // this test's handler list has no separate per-account query the label could come from.
        expect(group?.events.map((e: any) => e.id).sort()).toEqual(["evt_2", "evt_3"])
      })

      expect(group.accountLabel).toBe("EventDetailsPage.relatedEventsGroupLabel")
      expect(group.seeAllHref).toBe("/posts/ig/post/ig-post-1/events")
      expect(group.totalCount).toBe(2)
    })

    it("heads the group with the post title when the source post has one, falling back to the account label otherwise", async () => {
      currentMockEvent.sourcePosts = [
        {
          postId: "post-1",
          isPrimary: true,
          title: "Weekend Jazz Roundup",
          platformPostId: "ig-post-1",
          postType: "post",
          account: { accountId: "acct-1", platform: "instagram", username: "acct_one", displayName: "Acct One", profileImageUrl: null },
        },
      ]
      currentMockRelatedEventGroups = [{ postId: "post-1", eventIds: ["evt_2"] }]

      renderComponent()
      expect(await screen.findByRole("heading", { name: "Test Event" })).toBeInTheDocument()
      triggerSentinelVisible()

      await waitFor(() => {
        expect(capturedEventDetailViewProps.relatedEventGroups?.[0]?.events).toHaveLength(1)
      })
      expect(capturedEventDetailViewProps.relatedEventGroups[0].accountLabel).toBe("EventDetailsPage.relatedEventsGroupTitleLabel")
    })

    it("hides the section entirely when relatedEventIds resolves to no groups", async () => {
      currentMockEvent.sourcePosts = []
      currentMockRelatedEventGroups = []

      renderComponent()
      expect(await screen.findByRole("heading", { name: "Test Event" })).toBeInTheDocument()

      triggerSentinelVisible()

      await waitFor(() => {
        expect(mockGetRelatedEventIdsHandler).toHaveBeenCalled()
      })
      await waitFor(() => {
        expect(capturedEventDetailViewProps.relatedEventGroups).toEqual([])
      })
      // The sentinel wrapper itself always renders (so `useVisibleOnce` has something to
      // observe before any data exists, per EventDetailView's own design), but with zero
      // groups there is nothing to render inside it -- no empty-state placeholder (AC6).
      expect(screen.queryByText("EventDetailsPage.relatedEventsGroupLabel")).not.toBeInTheDocument()
    })
  })

  // ---------------------------------------------------------------------------------------------------------------------------
  // Story 12.5 -- the action panel (bar, side card, modal footer, ended-event row), Share, Back, the bottom-bar slot.
  // The clock is fixed at 2026-08-01T00:00Z in beforeEach; the fixture's schedules are in UTC (RESOLVED).
  // ---------------------------------------------------------------------------------------------------------------------------
  describe("Story 12.10 part B: Contact the organizer section", () => {
    const contactOptions = (options: unknown[]) =>
      server.use(api.query("GetRegistrationContactOptions", () => HttpResponse.json({ data: { registrationOptions: options } })))
    const phone = { id: "ro_00000000-0000-4000-8000-000000000001", type: "PHONE", label: "Register", maskedPhone: "+62 8** **** 01", whatsAppMessage: null }
    const renderPage = (isModal: boolean) =>
      render(
        <NuqsTestingAdapter>
          <QueryClientProvider client={queryClient}>
            <EventDetailWrapper slug="test-event" isModal={isModal} />
          </QueryClientProvider>
        </NuqsTestingAdapter>,
      )

    it.each([false, true])("is mounted (modal=%s) with the keys of the RegistrationContact namespace and no number in the DOM", async (isModal) => {
      contactOptions([phone])
      const { container } = renderPage(isModal)
      expect(await screen.findByRole("heading", { level: 2, name: "RegistrationContact.sectionHeading" })).toBeInTheDocument()
      // The rows are in a sheet that is closed until its button is pressed: no row, no number in the page.
      const button = screen.getByRole("button", { name: "RegistrationContact.contactsButton" })
      expect(button).toHaveAttribute("aria-expanded", "false")
      expect(screen.queryByRole("button", { name: "RegistrationContact.showNumber" })).toBeNull()
      expect(container.innerHTML).not.toContain("62800000001")
    })

    it("renders no section (no heading, no placeholder) when there are no options or the read fails", async () => {
      contactOptions([])
      renderPage(false)
      await screen.findByRole("heading", { name: "Test Event" })
      await new Promise((r) => setTimeout(r, 50))
      expect(screen.queryByRole("heading", { name: "RegistrationContact.sectionHeading" })).toBeNull()
    })
  })

  // Story 15.3 (AC 12, 13): the opening is recorded for the viewed-history page.
  describe("recording the opening (Story 15.3)", () => {
    const recordedLevels: Array<{ eventId: string; level: number }> = []
    const useSettings = (keepViewHistory: boolean) => {
      recordedLevels.length = 0
      server.use(
        api.query("getMySettings", () =>
          HttpResponse.json({ data: { mySettings: { id: "s_1", hidePastEventsAfterDays: null, pushNotificationsEnabled: true, keepViewHistory, createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-01T00:00:00Z" } } }),
        ),
        api.mutation("recordEventView", ({ variables }) => {
          recordedLevels.push(variables as { eventId: string; level: number })
          return HttpResponse.json({ data: { recordEventView: true } })
        }),
      )
    }

    it("a signed-in user with the keep switch on sends level 0 for the opened event", async () => {
      useSettings(true)
      renderComponent()
      await waitFor(() => expect(recordedLevels).toHaveLength(1))
      expect(recordedLevels[0]).toEqual({ eventId: currentMockEvent.id, level: 0 })
    })

    it("sends nothing while the keep switch is off", async () => {
      useSettings(false)
      renderComponent()
      expect(await screen.findByRole("heading", { name: "Test Event" })).toBeInTheDocument()
      await new Promise((resolve) => setTimeout(resolve, 150))
      expect(recordedLevels).toHaveLength(0)
    })

    it("sends nothing, and asks for no settings, when signed out", async () => {
      useSettings(true)
      let settingsReads = 0
      server.use(api.query("getMySettings", () => { settingsReads += 1; return HttpResponse.json({ data: { mySettings: null } }) }))
      mockSession = null
      renderComponent()
      expect(await screen.findByRole("heading", { name: "Test Event" })).toBeInTheDocument()
      await new Promise((resolve) => setTimeout(resolve, 150))
      expect(recordedLevels).toHaveLength(0)
      expect(settingsReads).toBe(0)
    })
  })
})
