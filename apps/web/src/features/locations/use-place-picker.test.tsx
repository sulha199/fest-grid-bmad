import React from "react"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { renderHook, act, waitFor, cleanup } from "@testing-library/react"
import { describe, it, expect, vi, beforeAll, afterAll, afterEach, beforeEach } from "vitest"
import { graphql, HttpResponse } from "msw"
import { setupServer } from "msw/node"
import { QueryClient, QueryClientProvider, onlineManager } from "@tanstack/react-query"
import { usePlacePicker, DEFAULT_CENTER } from "./use-place-picker"

vi.mock("@/lib/graphql-client", async () => {
  const { GraphQLClient } = await import("graphql-request")
  return { graphqlClient: new GraphQLClient("http://localhost:4000/graphql") }
})

let autocompleteInputs: string[] = []
let previewVariables: Array<Record<string, unknown>> = []
let failPreview = false
let emptyPreview: "null" | "blank" | null = null
// A held answer: the test releases it (no sleeping in a test, `testing.md` "Time in Tests").
let previewGate: Promise<void> | null = null

const server = setupServer(
  graphql.query("addressAutocomplete", ({ variables }) => {
    autocompleteInputs.push(variables.input)
    return HttpResponse.json({
      data: { addressAutocomplete: [{ placeId: "place-1", description: "1 Example Street" }] },
    })
  }),
  graphql.query("previewLocation", async ({ variables }) => {
    previewVariables.push(variables)
    if (previewGate) await previewGate
    if (emptyPreview === "null") return HttpResponse.json({ data: { previewLocation: null } })
    if (emptyPreview === "blank") {
      return HttpResponse.json({
        data: { previewLocation: { formattedAddress: "  ", placeName: null, coordinates: { lat: 1, lng: 2 }, provider: "GEOAPIFY" } },
      })
    }
    if (failPreview) return HttpResponse.json({ errors: [{ message: "boom" }] })
    const lat = (variables.latitude as number | undefined) ?? -6.1
    const lng = (variables.longitude as number | undefined) ?? 106.7
    return HttpResponse.json({
      data: {
        previewLocation: {
          formattedAddress: `Resolved ${lat}, ${lng}`,
          placeName: "Example Place",
          coordinates: { lat, lng },
          provider: "GEOAPIFY",
        },
      },
    })
  })
)

beforeAll(() => server.listen({ onUnhandledRequest: "error" }))
afterEach(() => {
  vi.useRealTimers()
  cleanup()
  server.resetHandlers()
})
afterAll(() => server.close())
beforeEach(() => {
  autocompleteInputs = []
  previewVariables = []
  failPreview = false
  emptyPreview = null
  previewGate = null
  // Fake timers drive the 300 ms debounce; real time still advances so msw and React Query settle.
  vi.useFakeTimers({ shouldAdvanceTime: true })
})

const labels = {
  resolving: "resolving address...",
  previewFallback: (c: { latitude: number; longitude: number }) =>
    `${c.latitude.toFixed(4)}, ${c.longitude.toFixed(4)}`,
}

function setup(enabled = true, enablePending = false) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  )
  return { queryClient, ...renderHook((props: { enabled: boolean; enablePending?: boolean }) => usePlacePicker({ enabled: props.enabled, enablePending: props.enablePending, labels }), { wrapper, initialProps: { enabled, enablePending } }) }
}

/** Lets the fake clock run (the 300 ms debounce) and the pending requests settle. */
const advance = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })

describe("usePlacePicker", () => {
  it("queries suggestions only after 300 ms and at least 3 characters", async () => {
    const { result } = setup()
    act(() => result.current.onSearchInputChange("ab"))
    await advance(450)
    expect(autocompleteInputs).toEqual([])

    act(() => result.current.onSearchInputChange("abc"))
    await advance(250)
    expect(autocompleteInputs).toEqual([])
    await advance(100)
    await waitFor(() => expect(result.current.suggestions).toHaveLength(1))
    expect(autocompleteInputs).toEqual(["abc"])
  })

  it("sends nothing while it is not enabled (no session, or the dialog is closed)", async () => {
    const { result } = setup(false)
    act(() => result.current.onSearchInputChange("abcd"))
    act(() => result.current.applyPoint({ latitude: -6.2, longitude: 106.8 }))
    await advance(1000)
    expect(autocompleteInputs).toEqual([])
    expect(previewVariables).toEqual([])
  })

  it("without a session a point that was applied shows the coordinates, never stays on \"resolving address...\" (and sends no preview)", async () => {
    const { result } = setup(false)
    act(() => result.current.applyPoint({ latitude: -6.2, longitude: 106.8 }))
    await advance(50)
    expect(result.current.text).toBe("-6.2000, 106.8000")
    expect(result.current.preview?.status).toBe("resolved")
    expect(previewVariables).toEqual([])
  })

  it("isSuggestionsLoading is true from the first keystroke until the search for that text settled; a search that cannot run is not pending", async () => {
    const { result, rerender } = setup()
    expect(result.current.isSuggestionsLoading).toBe(false)
    act(() => result.current.onSearchInputChange("abc"))
    // The debounce has not run: pending, so the field says "Searching..." and never "No results".
    expect(result.current.isSuggestionsLoading).toBe(true)
    await advance(350)
    await waitFor(() => expect(result.current.suggestions).toHaveLength(1))
    expect(result.current.isSuggestionsLoading).toBe(false)
    expect(result.current.isSearchDisabled).toBe(false)
    // Text the code put there is no search.
    act(() => result.current.applyPoint({ latitude: -6.2, longitude: 106.8 }))
    expect(result.current.isSuggestionsLoading).toBe(false)

    // No session: nothing pending and the search is reported as disabled (the field then shows neither text).
    rerender({ enabled: false })
    act(() => result.current.reset())
    act(() => result.current.onSearchInputChange("abcd"))
    expect(result.current.isSuggestionsLoading).toBe(false)
    expect(result.current.isSearchDisabled).toBe(true)
  })

  it("while the gate is about to open (a session still hydrating) a search reads as pending, not as disabled", () => {
    const { result } = setup(false, true)
    act(() => result.current.onSearchInputChange("abcd"))
    expect(result.current.isSuggestionsLoading).toBe(true)
    expect(result.current.isSearchDisabled).toBe(false)
  })

  it("a reopening does not search or show the previous session's text (the debounced copy is stale until it catches up)", async () => {
    const { result, rerender } = setup()
    act(() => result.current.onSearchInputChange("abc"))
    await advance(350)
    await waitFor(() => expect(result.current.suggestions).toHaveLength(1))
    expect(autocompleteInputs).toEqual(["abc"])
    // close, and open again on a fresh draft
    rerender({ enabled: false })
    act(() => result.current.reset())
    rerender({ enabled: true })
    await advance(50)
    expect(result.current.text).toBe("")
    expect(result.current.suggestions).toEqual([])
    expect(autocompleteInputs).toEqual(["abc"])
    // once the user types, the new text is searched, once
    act(() => result.current.onSearchInputChange("xyz"))
    await advance(350)
    await waitFor(() => expect(autocompleteInputs).toEqual(["abc", "xyz"]))
  })

  it("typing over a resolved address does not search the old address while the debounce catches up", async () => {
    const { result } = setup()
    act(() => result.current.applyPoint({ latitude: -6.2, longitude: 106.8 }))
    await waitFor(() => expect(result.current.text).toBe("Resolved -6.2, 106.8"))
    await advance(350) // the debounced copy is now the resolved address
    act(() => result.current.onSearchInputChange("Resolved -6.2, 106.8x"))
    await advance(250)
    expect(autocompleteInputs).toEqual([])
    expect(result.current.suggestions).toEqual([])
    await advance(150)
    await waitFor(() => expect(autocompleteInputs).toEqual(["Resolved -6.2, 106.8x"]))
  })

  it("typing over a chosen suggestion does not search the old description either", async () => {
    const { result } = setup()
    act(() => result.current.onSelectSuggestion("place-1", "1 Example Street"))
    await advance(350)
    act(() => result.current.onSearchInputChange("1 Example Streets"))
    await advance(250)
    expect(autocompleteInputs).toEqual([])
    await advance(150)
    await waitFor(() => expect(autocompleteInputs).toEqual(["1 Example Streets"]))
  })

  it("resolves a suggestion to its point and label, and centres the map on it", async () => {
    const { result } = setup()
    act(() => result.current.onSelectSuggestion("place-1", "1 Example Street"))
    expect(result.current.text).toBe("1 Example Street")
    expect(result.current.suggestionPoint.status).toBe("loading")
    await waitFor(() => expect(result.current.suggestionPoint.status).toBe("resolved"))
    expect(result.current.suggestionPoint.formattedAddress).toBe("Resolved -6.1, 106.7")
    expect(result.current.suggestionPoint.placeName).toBe("Example Place")
    expect(result.current.suggestionPoint.coordinates).toEqual({ latitude: -6.1, longitude: 106.7 })
    expect(result.current.map.view).toEqual({
      center: { latitude: -6.1, longitude: 106.7 },
      zoom: 15,
      marker: { latitude: -6.1, longitude: 106.7 },
    })
    // a suggestion is not a pending point
    expect(result.current.coordinates).toBeNull()
  })

  it("leaves the point null and reports an error when the suggestion preview fails", async () => {
    failPreview = true
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
    const { result } = setup()
    act(() => result.current.onSelectSuggestion("place-1", "1 Example Street"))
    await waitFor(() => expect(result.current.suggestionPoint.status).toBe("error"))
    expect(result.current.suggestionPoint.coordinates).toBeUndefined()
    expect(result.current.map.view).toBeNull()
    expect(warn).toHaveBeenCalledWith("Background previewLocation resolution failed")
    warn.mockRestore()
  })

  it("previews an applied point: loading, then the resolved address", async () => {
    const { result } = setup()
    act(() => result.current.applyPoint({ latitude: -6.2, longitude: 106.8 }))
    expect(result.current.text).toBe("resolving address...")
    expect(result.current.preview?.status).toBe("loading")
    await waitFor(() => expect(result.current.preview?.status).toBe("resolved"))
    expect(result.current.text).toBe("Resolved -6.2, 106.8")
  })

  it("falls back to the coordinates when the point preview fails", async () => {
    failPreview = true
    const { result } = setup()
    act(() => result.current.applyPoint({ latitude: -6.2, longitude: 106.8 }))
    await waitFor(() => expect(result.current.preview?.status).toBe("error"))
    expect(result.current.text).toBe("-6.2000, 106.8000")
  })

  it("falls back to the coordinates when the preview answers with no place, or with a blank address (never stays on \"resolving\")", async () => {
    for (const mode of ["null", "blank"] as const) {
      emptyPreview = mode
      const { result, unmount } = setup()
      act(() => result.current.applyPoint({ latitude: -6.2, longitude: 106.8 }))
      await waitFor(() => expect(result.current.text).toBe("-6.2000, 106.8000"))
      expect(result.current.preview?.status).toBe("resolved")
      unmount()
    }
  })

  it("a background refetch of a resolved point neither shows \"resolving\" again nor reports loading", async () => {
    const { result, queryClient } = setup()
    act(() => result.current.applyPoint({ latitude: -6.2, longitude: 106.8 }))
    await waitFor(() => expect(result.current.text).toBe("Resolved -6.2, 106.8"))
    let release!: () => void
    previewGate = new Promise<void>((resolve) => {
      release = resolve
    })
    const before = previewVariables.length
    let refetch!: Promise<void>
    act(() => {
      refetch = queryClient.invalidateQueries({ queryKey: ["previewLocation"] })
    })
    await waitFor(() => expect(previewVariables.length).toBe(before + 1))
    expect(result.current.isPreviewLoading).toBe(false)
    expect(result.current.preview?.status).toBe("resolved")
    expect(result.current.text).toBe("Resolved -6.2, 106.8")
    await act(async () => {
      release()
      await refetch
    })
    expect(result.current.text).toBe("Resolved -6.2, 106.8")
  })

  it("a point whose earlier preview failed shows \"resolving\" again while it is fetched again, then swaps once", async () => {
    const { result } = setup()
    const a = { latitude: -6.2, longitude: 106.8 }
    failPreview = true
    act(() => result.current.applyPoint(a))
    await waitFor(() => expect(result.current.text).toBe("-6.2000, 106.8000"))
    failPreview = false
    act(() => result.current.applyPoint({ latitude: -6.9, longitude: 107.1 }))
    await waitFor(() => expect(result.current.text).toBe("Resolved -6.9, 107.1"))
    // A again: its cached answer was an error; the service now answers, slowly.
    let release!: () => void
    previewGate = new Promise<void>((resolve) => {
      release = resolve
    })
    act(() => result.current.applyPoint(a))
    await waitFor(() => expect(previewVariables.length).toBeGreaterThanOrEqual(3))
    expect(result.current.preview?.status).toBe("loading")
    expect(result.current.isPreviewLoading).toBe(true)
    expect(result.current.text).toBe("resolving address...")
    await act(async () => {
      release()
    })
    await waitFor(() => expect(result.current.text).toBe("Resolved -6.2, 106.8"))
  })

  it("an explicit re-pick of the point the dialog opened with is previewed (second visible change of the refactor, Story 16.7)", async () => {
    const { result } = setup()
    const opening = { latitude: -6.3, longitude: 106.9 }
    act(() => result.current.reset({ text: "Stored address", description: "Stored address", coordinates: opening }))
    await advance(400)
    expect(previewVariables).toEqual([])
    act(() => result.current.applyPoint(opening))
    expect(result.current.isOpeningPoint).toBe(false)
    await waitFor(() => expect(result.current.text).toBe("Resolved -6.3, 106.9"))
    expect(previewVariables).toHaveLength(1)
  })

  it("confirming the map sheet on the opening point, unmoved, keeps the stored address and previews nothing (review 2 patch 2)", async () => {
    const { result } = setup()
    const opening = { latitude: -6.5, longitude: 107 }
    act(() => result.current.reset({ text: "Stored address", description: "Stored address", placeId: "p-1", coordinates: opening }))
    act(() => result.current.map.sheetProps.onConfirm({ latitude: -6.5, longitude: 107 }))
    await advance(400)
    expect(result.current.isOpeningPoint).toBe(true)
    expect(result.current.text).toBe("Stored address")
    expect(result.current.selectedPlaceId).toBe("p-1")
    expect(result.current.map.view).toEqual({ center: opening, zoom: 15, marker: opening })
    expect(previewVariables).toEqual([])
    // A different point is previewed; after it, the opening point is a re-pick and is previewed too.
    act(() => result.current.map.sheetProps.onConfirm({ latitude: -6.6, longitude: 107 }))
    await waitFor(() => expect(result.current.text).toBe("Resolved -6.6, 107"))
    act(() => result.current.map.sheetProps.onConfirm(opening))
    await waitFor(() => expect(result.current.text).toBe("Resolved -6.5, 107"))
  })

  it("a map confirm on the opening point after the user typed over the address is a new pick: it is previewed (review 2 patch 2)", async () => {
    const { result } = setup()
    const opening = { latitude: -6.5, longitude: 107 }
    act(() => result.current.reset({ text: "Stored address", description: "Stored address", coordinates: opening }))
    act(() => result.current.onSearchInputChange("something else"))
    act(() => result.current.map.sheetProps.onConfirm(opening))
    await waitFor(() => expect(result.current.text).toBe("Resolved -6.5, 107"))
  })

  it("a point preview paused by an offline browser falls back to the coordinates, never stays on \"resolving address...\" (review 2 patch 4)", async () => {
    failPreview = true
    onlineManager.setOnline(false)
    try {
      const { result } = setup()
      act(() => result.current.applyPoint({ latitude: -6.2, longitude: 106.8 }))
      await waitFor(() => expect(result.current.preview?.status).toBe("error"))
      expect(result.current.text).toBe("-6.2000, 106.8000")
    } finally {
      onlineManager.setOnline(true)
    }
  })

  it("typing clears the choice, the point and the geolocation error", async () => {
    const { result } = setup()
    act(() => result.current.applyPoint({ latitude: -6.2, longitude: 106.8 }))
    await waitFor(() => expect(result.current.preview?.status).toBe("resolved"))
    act(() => result.current.setGeoError("denied"))
    act(() => result.current.onSearchInputChange("new"))
    expect(result.current.coordinates).toBeNull()
    expect(result.current.selectedPlaceId).toBeNull()
    expect(result.current.geoError).toBeNull()
    expect(result.current.preview).toBeNull()
    expect(result.current.text).toBe("new")
  })

  it("reset(initial) seeds an edit and does not preview the point the dialog opened with", async () => {
    const { result } = setup()
    const opening = { latitude: -6.3, longitude: 106.9 }
    act(() => result.current.reset({ text: "Stored address", description: "Stored address", coordinates: opening }))
    expect(result.current.text).toBe("Stored address")
    expect(result.current.isOpeningPoint).toBe(true)
    expect(result.current.map.view).toEqual({ center: opening, zoom: 15, marker: opening })
    await advance(400)
    expect(previewVariables).toEqual([])
    expect(autocompleteInputs).toEqual([])
    expect(result.current.text).toBe("Stored address")

    // a changed point is previewed
    act(() => result.current.applyPoint({ latitude: -6.4, longitude: 107 }))
    await waitFor(() => expect(result.current.text).toBe("Resolved -6.4, 107"))
    expect(result.current.isOpeningPoint).toBe(false)
  })

  it("reset() without an initial value clears everything", () => {
    const { result } = setup()
    act(() => result.current.onSearchInputChange("abc"))
    act(() => result.current.reset())
    expect(result.current.text).toBe("")
    expect(result.current.coordinates).toBeNull()
    expect(result.current.map.view).toBeNull()
    expect(result.current.map.sheetProps.center).toEqual(DEFAULT_CENTER)
    expect(result.current.map.sheetProps.zoom).toBe(12)
  })

  it("a map confirm keeps the zoom and sets the marker; marker and view changes update the view", async () => {
    const { result } = setup()
    act(() => result.current.map.sheetProps.onViewStateChange({ center: { latitude: -6.5, longitude: 106.5 }, zoom: 9 }))
    act(() => result.current.map.sheetProps.onMarkerChange({ latitude: -6.6, longitude: 106.6 }))
    expect(result.current.map.view).toEqual({
      center: { latitude: -6.5, longitude: 106.5 },
      zoom: 9,
      marker: { latitude: -6.6, longitude: 106.6 },
    })
    act(() => result.current.map.sheetProps.onConfirm({ latitude: -6.6, longitude: 106.6 }))
    expect(result.current.map.view?.zoom).toBe(9)
    expect(result.current.coordinates).toEqual({ latitude: -6.6, longitude: 106.6 })
    await waitFor(() => expect(result.current.text).toBe("Resolved -6.6, 106.6"))
  })

  it("opens and closes the map", () => {
    const { result } = setup()
    act(() => result.current.map.open())
    expect(result.current.map.isOpen).toBe(true)
    act(() => result.current.map.close())
    expect(result.current.map.isOpen).toBe(false)
  })

  it("never reads the device position", () => {
    const source = readFileSync(join(__dirname, "use-place-picker.ts"), "utf8")
    expect(source).not.toContain("useViewerLocation")
    expect(source).not.toContain("navigator.geolocation")
  })
})
