import { describe, it, expect, vi, afterEach } from "vitest"
import React from "react"
import { render, screen, cleanup, fireEvent } from "@testing-library/react"
import { AppShell } from "@festgrid/ui"

const mockRouterPush = vi.fn()
vi.mock("@/i18n/navigation", () => ({ useRouter: () => ({ push: mockRouterPush, back: vi.fn() }) }))
vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => `EventDetailsPage.${key}`,
}))

import { EventDetailLoading } from "./EventDetailLoading"

describe("EventDetailLoading", () => {
  afterEach(cleanup)

  it("without claimBottomBar it renders no Back control and keeps the two-column skeleton (the modal)", () => {
    render(<EventDetailLoading />)
    expect(screen.queryByRole("button")).toBeNull()
    expect(screen.getByLabelText("EventDetailsPage.loadingText").firstElementChild!.className).toContain("lg:grid-cols-5")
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
    const tabBar = (c: HTMLElement) => c.querySelector("nav > div.fixed.bottom-0")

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
      for (const c of ["sticky", "top-0", "h-14", "bg-background", "z-overlay-sticky"]) expect(row.className).toContain(c)
      expect(row).not.toHaveAttribute("data-event-page-header")
    })

    it("uses the stacked page skeleton at lg (one column), as the loaded page route does", () => {
      render(shell(<EventDetailLoading claimBottomBar />))
      const grid = screen.getByLabelText("EventDetailsPage.loadingText").firstElementChild as HTMLElement
      expect(grid.className).toContain("grid-cols-1")
      expect(grid.className).not.toContain("lg:grid-cols-5")
    })

    it("does not claim by default (the modal's fallbacks), so the tab bar stays", () => {
      const { container } = render(shell(<EventDetailLoading />))
      expect(screen.queryByRole("status", { name: "EventDetailsPage.actionBarLoadingLabel" })).toBeNull()
      expect(tabBar(container)).not.toBeNull()
    })
  })
})
