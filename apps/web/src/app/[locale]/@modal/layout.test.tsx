import { describe, it, expect, vi } from "vitest"
import React from "react"
import { render, screen } from "@testing-library/react"

vi.mock("@/i18n/navigation", () => ({
  usePathname: () => "/en/events/some-event",
  useRouter: () => ({ back: vi.fn() }),
}))

import ModalLayout from "./layout"

// Story 12.5, layout fix L11 (AC 10): the dialog is a flex column with no padding and no scrolling of its own, so the event view's scrolling
// region and its footer are siblings and the footer sits on the dialog's bottom edge at every scroll position.
describe("@modal layout", () => {
  it("renders the dialog as an unpadded, non-scrolling flex column with the rounded corners the footer follows", () => {
    render(
      <ModalLayout>
        <div data-testid="child" />
      </ModalLayout>,
    )
    const dialog = screen.getByRole("dialog")
    for (const c of ["flex", "flex-col", "overflow-hidden", "p-0", "gap-0", "rounded-xl", "max-h-[85vh]", "max-w-5xl"]) expect(dialog.className).toContain(c)
    // Owner 2026-12-23: full height on a phone (below sm), the centred card from sm up (a tablet).
    for (const c of ["max-sm:h-dvh", "max-sm:max-h-dvh", "max-sm:rounded-none"]) expect(dialog.className).toContain(c)
    // The base grid, the base padding and the base scrolling are replaced, not kept beside the new classes.
    expect(dialog.className).not.toMatch(/(^|\s)(grid|p-6|overflow-y-auto)(\s|$)/)
    // The children are direct children of the dialog (the view puts its scroll region and footer there).
    expect(screen.getByTestId("child").parentElement).toBe(dialog)
  })
})
