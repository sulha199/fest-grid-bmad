import fs from "node:fs"
import path from "node:path"
import React from "react"
import { describe, it, expect, vi } from "vitest"
import { act, cleanup, render, screen, within } from "@testing-library/react"
import { EventDetailLoading } from "./EventDetailLoading"
import { EventPageHeader, PAGE_HEADER_HEIGHT_CLASS, PAGE_HEADER_SCROLL_PADDING, PAGE_ROUND_BUTTON_CLASS } from "./EventPageHeader"

vi.mock("next-intl", () => ({ useTranslations: (namespace: string) => (key: string) => `${namespace}.${key}` }))
vi.mock("@/i18n/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }))

// A Tailwind class cannot be derived from a constant, so the three hand-kept values are pinned here: the row's `h-14`, the
// scroll padding that keeps a focused control out from under it, and the side card's sticky offset below it (row + 1.5 rem gap).
const TAILWIND_SPACING_REM: Record<string, number> = { "h-14": 3.5, "lg:top-20": 5 }

describe("EventPageHeader sizes that must agree", () => {
  it("the scroll padding equals the card's 0.75 rem top offset (top-3) + the row height class + 0.25 rem of air", () => {
    expect(TAILWIND_SPACING_REM[PAGE_HEADER_HEIGHT_CLASS]).toBeDefined()
    expect(`${0.75 + TAILWIND_SPACING_REM[PAGE_HEADER_HEIGHT_CLASS] + 0.25}rem`).toBe(PAGE_HEADER_SCROLL_PADDING)
  })

  it("the side card's sticky offset sits 1.5 rem below the row", () => {
    const src = fs.readFileSync(path.join(__dirname, "EventDetailWrapper.tsx"), "utf8")
    const match = /const ASIDE_STICKY_OFFSET_CLASS = "([^"]+)"/.exec(src)
    expect(match).not.toBeNull()
    expect(TAILWIND_SPACING_REM[match![1]]).toBeDefined()
    expect(TAILWIND_SPACING_REM[match![1]]).toBe(TAILWIND_SPACING_REM[PAGE_HEADER_HEIGHT_CLASS] + 1.5)
  })
})

describe("EventPageHeader markup (layout fix L1)", () => {
  const render_ = (children?: React.ReactNode) => {
    render(
      <EventPageHeader backLabel="Back to Events" onBack={() => {}}>
        {children}
      </EventPageHeader>,
    )
    return screen.getByTestId("event-page-header")
  }

  it("is a sticky, h-14 floating card (2 px ink border, hard shadow, 12 px from the top) with square buttons, no raw gray or white", () => {
    const row = render_()
    for (const c of ["sticky", "top-3", "h-14", "bg-card", "border-2", "border-ink", "rounded-lg", "shadow", "z-overlay-sticky", "data-[nudged=true]:-translate-y-7"]) {
      expect(row.className).toContain(c)
    }
    expect(row.className).not.toMatch(/gray-|white|\bmb-6\b/)
    for (const c of ["bg-card", "text-card-foreground", "border-2", "border-ink", "shadow-sm", "rounded-md"]) expect(PAGE_ROUND_BUTTON_CLASS).toContain(c)
    expect(PAGE_ROUND_BUTTON_CLASS).not.toMatch(/gray-|white|dark:|rounded-full/)
    // 40 px square, 44 px hit area.
    expect(PAGE_ROUND_BUTTON_CLASS).toContain("h-10 w-10")
    expect(PAGE_ROUND_BUTTON_CLASS).toContain("before:-inset-1")
    cleanup()
  })

  it("the EVENT // year pill is decorative: hidden from assistive technology and drawn from sm only", () => {
    render(<EventPageHeader backLabel="Back to Events" onBack={() => {}} badge="EVENT // 2027" />)
    const badge = screen.getByTestId("event-page-header-badge")
    expect(badge).toHaveAttribute("aria-hidden", "true")
    expect(badge).toHaveTextContent("EVENT // 2027")
    for (const c of ["hidden", "sm:inline-block", "bg-secondary", "text-secondary-foreground", "border-ink", "-rotate-1"]) expect(badge.className).toContain(c)
    cleanup()
    render(<EventPageHeader backLabel="Back to Events" onBack={() => {}} />)
    expect(screen.queryByTestId("event-page-header-badge")).toBeNull()
    cleanup()
  })

  it("shows the separator only with Previous and Next, and it is hidden from assistive technology", () => {
    let row = render_()
    expect(row.querySelector("span[aria-hidden]")).toBeNull()
    cleanup()
    row = render_(<button type="button">Previous</button>)
    const sep = row.querySelector("span[aria-hidden='true']")
    expect(sep?.className).toContain("w-px")
    cleanup()
  })
})

describe("EventPageHeader scroll shift (owner prototype 2026-12-20)", () => {
  it("slides up while the page scrolls in either direction and settles 180 ms after the last scroll event; the loading fallback never shifts", () => {
    vi.useFakeTimers()
    Object.defineProperty(window, "scrollY", { value: 0, writable: true, configurable: true })
    const scrollTo = (y: number) =>
      act(() => {
        Object.defineProperty(window, "scrollY", { value: y, writable: true, configurable: true })
        window.dispatchEvent(new Event("scroll"))
      })
    render(<EventPageHeader backLabel="Back to Events" onBack={() => {}} />)
    const row = screen.getByTestId("event-page-header")
    expect(row.className).toContain("motion-safe:data-[nudged=true]:-translate-y-7")
    expect(row).toHaveAttribute("data-nudged", "false")
    scrollTo(300)
    expect(row).toHaveAttribute("data-nudged", "true")
    act(() => void vi.advanceTimersByTime(181))
    expect(row).toHaveAttribute("data-nudged", "false")
    scrollTo(200) // upwards: it shifts too (the grid header does not)
    expect(row).toHaveAttribute("data-nudged", "true")
    cleanup()
    render(<EventPageHeader backLabel="Back to Events" onBack={() => {}} tracked={false} />)
    scrollTo(500)
    expect(screen.getByTestId("event-page-header-loading")).toHaveAttribute("data-nudged", "false")
    cleanup()
    vi.useRealTimers()
  })
})

describe("EventPageHeader right slot (layout fix L8)", () => {
  it("puts the actions at the right end after the left group, and renders no slot without actions", () => {
    const { rerender } = render(
      <EventPageHeader backLabel="Back to Events" onBack={() => {}} actions={<button type="button">Kebab</button>}>
        <button type="button">Previous</button>
      </EventPageHeader>,
    )
    const row = screen.getByTestId("event-page-header")
    const kebab = screen.getByRole("button", { name: "Kebab" })
    expect(kebab.parentElement).toHaveClass("ml-auto")
    expect(row.lastElementChild).toBe(kebab.parentElement)
    const order = Array.from(row.querySelectorAll("button")).map((b) => b.textContent || b.getAttribute("aria-label"))
    expect(order).toEqual(["Back to Events", "Previous", "Kebab"])
    rerender(<EventPageHeader backLabel="Back to Events" onBack={() => {}} />)
    expect(row.querySelector(".ml-auto")).toBeNull()
  })

  it("the loading fallback's row has no kebab", () => {
    render(<EventDetailLoading claimBottomBar />)
    const row = screen.getByTestId("event-page-header")
    expect(within(row).queryByRole("button", { name: /moreActionsButtonLabel/ })).not.toBeInTheDocument()
    expect(row.querySelector(".ml-auto")).toBeNull()
  })
})

describe("EventPageHeader modal variant (owner 2026-12-23)", () => {
  it("is the same floating card inside the modal's strip: its own test id, no page marker, Back and the separator at every width", () => {
    cleanup()
    render(
      <EventPageHeader variant="modal" backLabel="Back to Events" onBack={() => {}} badge="EVENT // 2026" actions={<button type="button">Kebab</button>}>
        <button type="button">Previous</button>
      </EventPageHeader>,
    )
    const card = screen.getByTestId("event-modal-header-card")
    for (const c of ["h-14", "rounded-lg", "border-2", "border-ink", "shadow"]) expect(card.className).toContain(c)
    // Not sticky and not offset: the strip around it sticks; the page's marker (scroll padding on the window) is not set.
    expect(card.className).not.toMatch(/sticky|mx-3|lg:w-/)
    expect(card).not.toHaveAttribute("data-event-page-header")
    expect(screen.queryByTestId("event-page-header")).toBeNull()
    expect(screen.getByRole("button", { name: "Back to Events" }).className).not.toMatch(/md:hidden/)
    expect(card.querySelector(".w-px")?.className).not.toMatch(/md:hidden/)
    expect(screen.getByTestId("event-page-header-badge")).toHaveTextContent("EVENT // 2026")
  })
})
