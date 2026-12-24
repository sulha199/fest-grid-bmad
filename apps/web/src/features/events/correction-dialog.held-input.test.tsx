import React from "react"
import { render } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"

// Story 11.27 (AC 16, Pre-Coding Gate item e): the correction dialog does not offer the held values, except one the event already carries.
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

describe("CorrectionDialog options with held values (Story 11.27)", () => {
  it("offers none of the three held values when the event carries none", () => {
    open({ types: ["FESTIVAL"], categories: ["MUSIC"] })
    const values = [...captured.typeOptions, ...captured.categoryOptions].map((o) => o.value)
    expect(values).not.toContain("ACTIVITY")
    expect(values).not.toContain("PARENTING")
    expect(values).not.toContain("NATURE_AND_ADVENTURE")
    expect(captured.typeOptions.map((o) => o.value)).toContain("COMPETITION")
    expect(captured.categoryOptions.map((o) => o.value)).toContain("OTHER")
  })

  it("keeps a held value the event already carries (so it shows and can be removed), and only that one", () => {
    open({ types: ["ACTIVITY"], categories: ["PARENTING"] })
    expect(captured.typeOptions.map((o) => o.value)).toContain("ACTIVITY")
    expect(captured.categoryOptions.map((o) => o.value)).toContain("PARENTING")
    expect(captured.categoryOptions.map((o) => o.value)).not.toContain("NATURE_AND_ADVENTURE")
  })
})
