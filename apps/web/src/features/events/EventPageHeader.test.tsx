import fs from "node:fs"
import path from "node:path"
import React from "react"
import { describe, it, expect, vi } from "vitest"
import { cleanup, render, screen, within } from "@testing-library/react"
import { EventDetailLoading } from "./EventDetailLoading"
import { EventPageHeader, PAGE_HEADER_HEIGHT_CLASS, PAGE_HEADER_SCROLL_PADDING, PAGE_ROUND_BUTTON_CLASS } from "./EventPageHeader"

vi.mock("next-intl", () => ({ useTranslations: (namespace: string) => (key: string) => `${namespace}.${key}` }))
vi.mock("@/i18n/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }))

// A Tailwind class cannot be derived from a constant, so the three hand-kept values are pinned here: the row's `h-14`, the
// scroll padding that keeps a focused control out from under it, and the side card's sticky offset below it (row + 1.5 rem gap).
const TAILWIND_SPACING_REM: Record<string, number> = { "h-14": 3.5, "lg:top-20": 5 }

describe("EventPageHeader sizes that must agree", () => {
  it("the scroll padding equals the row height class", () => {
    expect(TAILWIND_SPACING_REM[PAGE_HEADER_HEIGHT_CLASS]).toBeDefined()
    expect(`${TAILWIND_SPACING_REM[PAGE_HEADER_HEIGHT_CLASS]}rem`).toBe(PAGE_HEADER_SCROLL_PADDING)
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

  it("is a sticky, h-14, translucent blurred row with a token border and no raw gray or white", () => {
    const row = render_()
    for (const c of ["sticky", "top-0", "h-14", "bg-background/85", "backdrop-blur-md", "border-b", "border-border", "z-overlay-sticky"]) {
      expect(row.className).toContain(c)
    }
    expect(row.className).not.toMatch(/gray-|white|\bmb-6\b/)
    expect(PAGE_ROUND_BUTTON_CLASS).toContain("bg-muted")
    expect(PAGE_ROUND_BUTTON_CLASS).toContain("text-muted-foreground")
    expect(PAGE_ROUND_BUTTON_CLASS).toContain("border-border")
    expect(PAGE_ROUND_BUTTON_CLASS).not.toMatch(/gray-|white|shadow|dark:/)
    // 40 px circle, 44 px hit area.
    expect(PAGE_ROUND_BUTTON_CLASS).toContain("h-10 w-10")
    expect(PAGE_ROUND_BUTTON_CLASS).toContain("before:-inset-0.5")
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
