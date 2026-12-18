import React from "react"
import { render } from "@testing-library/react"
import { describe, it, expect, afterEach } from "vitest"
import { EventPreviewCard } from "./event-preview-card"

describe("EventPreviewCard", () => {
  afterEach(() => {
    document.body.innerHTML = ""
  })

  it("draws no image (the page has no poster above the title since Story 11.25), even when an imageUrl is passed", () => {
    const { container } = render(<EventPreviewCard imageUrl="https://example.com/evt.jpg" imageAlt="Some Event" />)

    expect(container.querySelector("img")).toBeNull()
    expect(container.innerHTML).not.toContain("aspect-video")
  })

  it("never renders real title/date text — only skeleton placeholders", () => {
    const { container } = render(<EventPreviewCard imageUrl="https://example.com/evt.jpg" imageAlt="Some Event" />)

    expect(container.textContent).toBe("")
  })

  it("is decorative — the whole card is aria-hidden", () => {
    const { container } = render(<EventPreviewCard imageUrl={null} imageAlt="Some Event" />)

    expect(container.firstChild).toHaveAttribute("aria-hidden", "true")
  })

  it("follows the page order of the skeleton: title block, organizer row, About, information tiles, schedule, sources", () => {
    const { container } = render(<EventPreviewCard />)

    // Six blocks, the same count as EventDetailSkeleton's top-level children.
    expect((container.firstChild as HTMLElement).children).toHaveLength(6)
  })

  it("draws the place as a 16 px text line, not a 24 px pill, like the loading skeleton (Task 8, Z7)", () => {
    const { container } = render(<EventPreviewCard />)
    const placeLine = (container.firstChild as HTMLElement).firstElementChild!.firstElementChild as HTMLElement

    expect(placeLine.className).toContain("h-4")
    expect(placeLine.className).not.toContain("h-6")
    expect(placeLine.className).not.toContain("rounded-md")
  })
})
