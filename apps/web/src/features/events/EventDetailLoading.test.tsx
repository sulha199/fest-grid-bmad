import { describe, it, expect, vi, afterEach } from "vitest"
import React from "react"
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react"
import { AppShell } from "@festgrid/ui"

const mockRouterPush = vi.fn()
vi.mock("@/i18n/navigation", () => ({ useRouter: () => ({ push: mockRouterPush, back: vi.fn() }) }))
vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => `EventDetailsPage.${key}`,
}))

import { EventDetailLoading } from "./EventDetailLoading"

describe("EventDetailLoading", () => {
  afterEach(cleanup)

  it("without claimBottomBar it renders no Back control and the same one-column skeleton (the modal)", () => {
    render(<EventDetailLoading />)
    expect(screen.queryByRole("button")).toBeNull()
    expect(screen.getByLabelText("EventDetailsPage.loadingText").innerHTML).not.toContain("lg:grid-cols-5")
  })

  it("layout fix L11: without claimBottomBar the skeleton sits in the modal's scroll region (the dialog has no padding of its own)", () => {
    render(<EventDetailLoading />)
    const region = screen.getByTestId("event-modal-loading-header").parentElement as HTMLElement
    for (const c of ["min-h-0", "flex-1", "overflow-y-auto", "px-6", "pb-6"]) expect(region.className).toContain(c)
    expect(region.className).not.toContain("pt-6")
  })

  it("review round 6: the modal fallback holds the header row's place and has the footer skeleton as a sibling after the region", () => {
    render(<EventDetailLoading />)
    const header = screen.getByTestId("event-modal-loading-header")
    // The loaded dialog's strip (12 px, then the floating card's h-14): the placeholder has the same two parts.
    expect(header).toHaveClass("-mx-6", "pt-3")
    expect(header.firstElementChild).toHaveClass("h-14", "rounded-lg", "border-2")
    const region = header.parentElement as HTMLElement
    expect(screen.getByLabelText("EventDetailsPage.loadingText").parentElement).toHaveClass("mt-4")
    // The bar's skeleton (below md) and the footer's (from md) follow the region, each in a shrink-0 wrapper.
    const barWrap = region.nextElementSibling as HTMLElement
    expect(barWrap).toHaveClass("md:hidden", "shrink-0")
    expect(barWrap.firstElementChild!.getAttribute("aria-label")).toBe("EventDetailsPage.actionBarLoadingLabel")
    const footerWrap = barWrap.nextElementSibling as HTMLElement
    expect(footerWrap).toHaveClass("max-md:hidden", "shrink-0")
    expect(footerWrap.firstElementChild!.getAttribute("aria-label")).toBe("EventDetailsPage.actionBarLoadingLabel")
  })

  it("renders the event-detail skeleton with the localized loading label, not the RouteLoader logo", () => {
    const { container } = render(<EventDetailLoading />)
    const skeleton = screen.getByLabelText("EventDetailsPage.loadingText")
    expect(skeleton).toHaveAttribute("aria-busy", "true")
    expect(skeleton).toHaveClass("animate-pulse")
    expect(container.querySelector(".animate-heartbeat")).toBeNull()
  })

  describe("claimBottomBar (Story 12.5)", () => {
    afterEach(cleanup)
    const labels = { discover: "Discover", feed: "Feed", favorites: "Favorites", calendar: "Calendar", login: "Login" }
    const Link = ({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) => (
      <a href={href} className={className}>{children}</a>
    )
    const shell = (child: React.ReactNode) => (
      <AppShell isAuthenticated={false} currentPath="/" renderLink={Link} labels={labels}>{child}</AppShell>
    )
    const tabBar = (c: HTMLElement) => c.querySelector("nav > div[data-tab-bar]")

    it("claims the slot with the bar skeleton so the tab bar is not rendered", () => {
      const { container } = render(shell(<EventDetailLoading claimBottomBar />))
      const slot = container.querySelector("[data-bottom-bar-slot]") as HTMLElement
      const bar = screen.getByRole("status", { name: "EventDetailsPage.actionBarLoadingLabel" })
      expect(slot).toContainElement(bar)
      expect(bar).toHaveAttribute("aria-busy", "true")
      expect(tabBar(container)).toBeNull()
    })

    it("also reserves the 352 px side card column at lg, as a placeholder hidden from assistive tech (one loading announcement)", () => {
      const { container } = render(shell(<EventDetailLoading claimBottomBar />))
      const aside = container.querySelector('[aria-hidden="true"] [role="status"].lg\\:w-\\[352px\\]')
      expect(aside).not.toBeNull()
      expect(screen.getAllByRole("status", { name: "EventDetailsPage.actionBarLoadingLabel" })).toHaveLength(1)
    })

    it("renders the Back control (named for its destination) in the fallback, so a phone visitor can leave a slow load (AC 17)", () => {
      mockRouterPush.mockClear()
      const { container } = render(shell(<EventDetailLoading claimBottomBar />))
      const back = screen.getByRole("button", { name: "EventDetailsPage.backToList" })
      expect(container.querySelector("[data-bottom-bar-slot]")).not.toBeNull()
      expect(tabBar(container)).toBeNull()
      fireEvent.click(back)
      expect(mockRouterPush).toHaveBeenCalledWith("/")
      // The same sticky h-14 row as the loaded page; it is not tracked by the scroll-padding effect (no data-event-page-header).
      const row = screen.getByTestId("event-page-header-loading")
      for (const c of ["sticky", "top-3", "h-14", "bg-card", "z-overlay-sticky"]) expect(row.className).toContain(c)
      expect(row).not.toHaveAttribute("data-event-page-header")
    })

    it("layout fix L1: the header row is above the card and the two-column grid, not inside them, with only Back (no list context while loading)", () => {
      render(shell(<EventDetailLoading claimBottomBar />))
      const row = screen.getByTestId("event-page-header-loading")
      const skeleton = screen.getByLabelText("EventDetailsPage.loadingText")
      // Story 11.25 (PB1): no bordered page card any more; the skeleton's frame is a plain margin box in the grid.
      const card = skeleton.parentElement as HTMLElement
      const grid = card.parentElement as HTMLElement
      expect(grid.className).toContain("lg:grid-cols-")
      expect(card).not.toContainElement(row)
      expect(grid).not.toContainElement(row)
      expect(card.className).not.toContain("rounded-xl")
      expect(card.className).not.toContain("border")
      // Before the grid in document order and outside the padded container: the sticky row spans the page column above the card.
      const pageContainer = grid.parentElement as HTMLElement
      expect(pageContainer).not.toContainElement(row)
      expect(row.parentElement).toBe(pageContainer.parentElement)
      // Layout fix L9 (AC 19): the same container and top padding as the loaded page: 16 px, 16 px from sm, 24 px from lg.
      for (const c of ["pt-4", "sm:pt-4", "lg:pt-6", "lg:max-w-6xl"]) expect(pageContainer.className).toContain(c)
      expect(card.className).toContain("mb-6")
      expect(card.className).not.toMatch(/(^|\s)my-6(\s|$)/)
      expect(row.compareDocumentPosition(grid) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      for (const c of ["sticky", "top-3", "h-14", "bg-card", "border-2", "border-ink", "px-3.5"]) expect(row.className).toContain(c)
      expect(within(row).getAllByRole("button")).toHaveLength(1)
      // The separator is only drawn beside Previous and Next, so none here.
      expect(row.querySelector("span[aria-hidden='true']")).toBeNull()
    })

    it("layout fix L1: without claimBottomBar (the modal's fallbacks) no page header row is rendered at all", () => {
      const { container } = render(shell(<EventDetailLoading />))
      expect(screen.queryByTestId("event-page-header-loading")).toBeNull()
      expect(screen.queryByTestId("event-page-header")).toBeNull()
      expect(container.querySelector("[data-event-page-header]")).toBeNull()
      // The shell's own sidebar fold button is not part of the page: no other button is rendered.
      expect(screen.queryAllByRole("button").filter((button) => button.getAttribute("data-testid") !== "sidebar-toggle")).toEqual([])
    })

    it("uses the one-column page skeleton at lg, as the loaded page route does", () => {
      render(shell(<EventDetailLoading claimBottomBar />))
      const skeleton = screen.getByLabelText("EventDetailsPage.loadingText")
      expect(skeleton.className).toContain("flex-col")
      expect(skeleton.innerHTML).not.toContain("lg:grid-cols-5")
    })

    it("does not claim by default (the modal's fallbacks), so the tab bar stays", () => {
      const { container } = render(shell(<EventDetailLoading />))
      // The modal fallback has the dialog's footer skeleton (review round 6), which is not in the bottom-bar slot and claims nothing.
      for (const footer of screen.getAllByRole("status", { name: "EventDetailsPage.actionBarLoadingLabel" })) expect(footer.closest("[data-bottom-bar-slot]")).toBeNull()
      expect(tabBar(container)).not.toBeNull()
    })
  })
})
