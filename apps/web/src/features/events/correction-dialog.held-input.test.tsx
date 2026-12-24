import React from "react"
import { render } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"

// Story 11.27 (AC 16, Pre-Coding Gate item e) held three values out of the correction dialog, except one the event already carried.
// Story 11.28 lifted that hold (HELD_INPUT_ENUM_VALUES is empty): all three are offered and can be picked. The `keep` argument stays as the
// mechanism for the next held value; today it is a no-op.
const captured: { typeOptions: { value: string }[]; categoryOptions: { value: string }[] } = { typeOptions: [], categoryOptions: [] }

vi.mock("@festgrid/ui", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  BlockingLoader: () => null,
  CorrectionForm: (props: { typeOptions: { value: string }[]; categoryOptions: { value: string }[] }) => {
    captured.typeOptions = props.typeOptions
    captured.categoryOptions = props.categoryOptions
    return null
  },
}))
vi.mock("@festgrid/analytics", () => ({ usePostHog: () => ({ capture: vi.fn() }) }))
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }))
vi.mock("next-intl", () => ({ useTranslations: () => Object.assign((key: string) => key, { rich: (key: string) => key }), useLocale: () => "en" }))
vi.mock("./use-event-links-for-correction", () => ({ useEventLinksForCorrection: () => ({ isPending: true, isError: false, data: undefined }) }))
vi.mock("./ai-assisted-correction-trigger", () => ({ AiAssistedCorrectionTrigger: () => null }))
vi.mock("@/lib/graphql-client", () => ({ graphqlClient: {} }))

import { CorrectionDialog } from "./correction-dialog"

const baseEvent = { id: "evt_held", eventName: "Fictional Fun Run", schedules: [] as never[] }

function open(event: Record<string, unknown>) {
  const client = new QueryClient()
  render(
    <QueryClientProvider client={client}>
      <CorrectionDialog isOpen onClose={() => undefined} event={{ ...baseEvent, ...event } as never} />
    </QueryClientProvider>
  )
}

describe("CorrectionDialog options (Story 11.28: the hold is lifted)", () => {
  it("offers Activity, Parenting and Nature & Adventure when the event carries none of them, next to the old values", () => {
    open({ types: ["FESTIVAL"], categories: ["MUSIC"] })
    expect(captured.typeOptions.map((o) => o.value)).toEqual(expect.arrayContaining(["ACTIVITY", "COMPETITION"]))
    expect(captured.categoryOptions.map((o) => o.value)).toEqual(expect.arrayContaining(["PARENTING", "NATURE_AND_ADVENTURE", "OTHER"]))
    expect(captured.typeOptions).toHaveLength(13)
    expect(captured.categoryOptions).toHaveLength(25)
  })

  it("offers each value once when the event already carries it (keep is a no-op while nothing is held)", () => {
    open({ types: ["ACTIVITY"], categories: ["PARENTING"] })
    expect(captured.typeOptions.filter((o) => o.value === "ACTIVITY")).toHaveLength(1)
    expect(captured.categoryOptions.filter((o) => o.value === "PARENTING")).toHaveLength(1)
    expect(captured.categoryOptions.map((o) => o.value)).toContain("NATURE_AND_ADVENTURE")
  })
})
