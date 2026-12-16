import fs from "node:fs"
import path from "node:path"
import { describe, it, expect } from "vitest"
import { PAGE_HEADER_HEIGHT_CLASS, PAGE_HEADER_SCROLL_PADDING } from "./EventPageHeader"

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
