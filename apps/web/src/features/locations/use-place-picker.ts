"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { useDebounce } from "@festgrid/ui"
import type { Coordinates } from "@festgrid/shared-types"
import { graphqlClient } from "@/lib/graphql-client"
import {
  PreviewLocationDocument,
  useAddressAutocompleteQuery,
  usePreviewLocationQuery,
  type PreviewLocationQuery,
} from "@/generated/graphql"

/** Central Jakarta, the map centre every place picker starts from. */
export const DEFAULT_CENTER: Coordinates = {
  latitude: -6.2088,
  longitude: 106.8456,
}

export interface PlacePickerInitial {
  /** The address text the field starts with. */
  text: string
  /** The point the dialog opened with (an edit). A point equal to it is not previewed until the user picks again. */
  coordinates?: Coordinates | null
  placeId?: string | null
  /** A "chosen suggestion" label; while set, address search stays off (an edit keeps its stored address). */
  description?: string | null
}

export interface PlacePickerLabels {
  resolving: string
  previewFallback: (coordinates: Coordinates) => string
}

export interface PlacePickerSuggestionPoint {
  status: "idle" | "loading" | "resolved" | "error"
  coordinates?: Coordinates
  formattedAddress?: string | null
  placeName?: string | null
}

export interface PlacePickerMapView {
  center: Coordinates
  zoom: number
  marker: Coordinates | null
}

export interface UsePlacePickerOptions {
  /** Gates every query: the dialog is open (and, for a caller that needs one, there is a session). */
  enabled: boolean
  /** The gate is about to open (the session is still hydrating): a search then reads as pending, not as "cannot run". */
  enablePending?: boolean
  labels: PlacePickerLabels
}

const sameCoordinates = (a: Coordinates | null, b: Coordinates | null) =>
  !!a && !!b && a.latitude === b.latitude && a.longitude === b.longitude

/**
 * Address search, point preview and map state shared by the place-picking dialogs.
 * It never reads the device position: a caller captures it and passes the answer to `applyPoint`.
 */
export function usePlacePicker({ enabled, enablePending = false, labels }: UsePlacePickerOptions) {
  const [text, setText] = useState("")
  const [selectedPlaceId, setSelectedPlaceId] = useState<string | null>(null)
  const [selectedDescription, setSelectedDescription] = useState<string | null>(null)
  const [coordinates, setCoordinates] = useState<Coordinates | null>(null)
  const [openingCoordinates, setOpeningCoordinates] = useState<Coordinates | null>(null)
  const [geoError, setGeoError] = useState<string | null>(null)
  const [isMapOpen, setIsMapOpen] = useState(false)
  const [mapView, setMapView] = useState<PlacePickerMapView | null>(null)
  const [suggestionPoint, setSuggestionPoint] = useState<PlacePickerSuggestionPoint>({ status: "idle" })

  const labelsRef = useRef(labels)
  useEffect(() => {
    labelsRef.current = labels
  }, [labels])
  const suggestionRequest = useRef(0)

  const debouncedText = useDebounce(text, 300)
  const debouncedRef = useRef(debouncedText)
  useEffect(() => {
    debouncedRef.current = debouncedText
  }, [debouncedText])
  // The debounced text can be older than the last reset (a reopening) or older than a text the code put there (a resolved address,
  // a chosen suggestion): until the debounce catches up it must not be searched for, nor its cached suggestions shown.
  const [staleText, setStaleText] = useState<string | null>(null)
  const isDebounceStale = staleText !== null && debouncedText === staleText && debouncedText !== text
  useEffect(() => {
    if (staleText !== null && debouncedText !== staleText) setStaleText(null)
  }, [debouncedText, staleText])

  const { data: autocompleteData, isLoading: isSuggestionsLoading } = useAddressAutocompleteQuery(
    graphqlClient,
    { input: debouncedText },
    {
      enabled: enabled && !isDebounceStale && debouncedText.trim().length >= 3 && !selectedDescription && !coordinates,
      // Never paused by an offline browser: a paused query is neither loading, errored nor done and would leave the field stuck.
      networkMode: "always",
    }
  )

  // A search for the text now in the field: it can run (or will, once the gate opens) and is not the text of a chosen place.
  const isSearchable = (enabled || enablePending) && text.trim().length >= 3 && !selectedDescription && !coordinates
  // Pending: the debounce still lags behind the text (or is stale), the gate is not open yet, or the query is loading.
  const isSearchPending = isSearchable && (!enabled || isDebounceStale || debouncedText !== text || isSuggestionsLoading)

  const isOpeningPoint = sameCoordinates(coordinates, openingCoordinates)

  const {
    data: previewData,
    // First fetch only: a background refetch of a point already resolved must not blank the text or disable Save.
    isLoading: isPreviewFirstLoad,
    isError: isPreviewError,
    isFetching: isPreviewFetching,
    isSuccess: isPreviewDone,
  } = usePreviewLocationQuery(graphqlClient, coordinates ?? { latitude: 0, longitude: 0 }, {
    enabled: enabled && !!coordinates && !isOpeningPoint,
    retry: false,
    // Offline, the request runs and fails (the coordinates fallback) instead of pausing on "resolving address..." for good.
    networkMode: "always",
  })

  // Resolving: the first fetch, or a refetch of a point whose earlier answer failed (the label must not swap silently).
  const isPreviewLoading = isPreviewFirstLoad || (isPreviewError && isPreviewFetching)

  // The field shows the resolved address of the pending point (never the point the dialog opened with).
  useEffect(() => {
    if (!coordinates || isOpeningPoint) return
    if (isPreviewLoading) {
      setText(labelsRef.current.resolving)
    } else if (isPreviewError || isPreviewDone || !enabled) {
      // An answer with no address (a null place, a blank text) falls back to the coordinates, never stays on "resolving".
      // So does a query that cannot run (no session): a disabled query is never loading, errored or done, and would leave "resolving".
      const address = previewData?.previewLocation?.formattedAddress?.trim()
      setText(address || labelsRef.current.previewFallback(coordinates))
    }
  }, [coordinates, isOpeningPoint, enabled, previewData, isPreviewLoading, isPreviewError, isPreviewDone])

  const reset = useCallback((initial?: PlacePickerInitial) => {
    suggestionRequest.current += 1
    setStaleText(debouncedRef.current)
    setSuggestionPoint({ status: "idle" })
    setGeoError(null)
    setText(initial?.text ?? "")
    setSelectedPlaceId(initial?.placeId ?? null)
    setSelectedDescription(initial?.description ?? null)
    const point = initial?.coordinates ?? null
    setCoordinates(point)
    setOpeningCoordinates(point)
    setMapView(point ? { center: point, zoom: 15, marker: point } : null)
  }, [])

  // Text the code put there (a resolved address, a chosen suggestion) is no search: its debounced copy is stale once the user types.
  const hasCodeText = coordinates !== null || selectedDescription !== null
  const onSearchInputChange = useCallback((value: string) => {
    suggestionRequest.current += 1
    if (hasCodeText) setStaleText(debouncedRef.current)
    setSuggestionPoint({ status: "idle" })
    setText(value)
    setSelectedPlaceId(null)
    setSelectedDescription(null)
    setCoordinates(null) // typing goes back to search and drops the point
    setGeoError(null)
  }, [hasCodeText])

  const onSelectSuggestion = useCallback((placeId: string, description: string) => {
    const request = ++suggestionRequest.current
    setSelectedPlaceId(placeId)
    setSelectedDescription(description)
    setText(description)
    setSuggestionPoint({ status: "loading" })

    // Fire-and-forget: the point of the suggestion centres the map and is handed to the caller.
    graphqlClient
      .request<PreviewLocationQuery>(PreviewLocationDocument.toString(), { placeId })
      .then((res) => {
        if (request !== suggestionRequest.current) return
        const place = res?.previewLocation
        if (place?.coordinates) {
          const point = { latitude: place.coordinates.lat, longitude: place.coordinates.lng }
          setMapView({ center: point, zoom: 15, marker: point })
          setSuggestionPoint({
            status: "resolved",
            coordinates: point,
            formattedAddress: place.formattedAddress,
            placeName: place.placeName,
          })
        } else {
          setSuggestionPoint({ status: "error" })
        }
      })
      .catch(() => {
        // A fixed text only: never the place.
        console.warn("Background previewLocation resolution failed")
        if (request === suggestionRequest.current) setSuggestionPoint({ status: "error" })
      })
  }, [])

  /** A point the user picked by hand or the caller captured: marker on it, zoom 15, address to be resolved. */
  const applyPoint = useCallback((point: Coordinates) => {
    suggestionRequest.current += 1
    setSuggestionPoint({ status: "idle" })
    setGeoError(null)
    setSelectedPlaceId(null)
    setSelectedDescription(null)
    setCoordinates(point)
    setOpeningCoordinates(null)
    setText(labelsRef.current.resolving)
    setMapView({ center: point, zoom: 15, marker: point })
  }, [])

  const onMapConfirm = useCallback((point: Coordinates) => {
    // Confirming the point the dialog opened with, untouched, keeps its stored address and label and previews nothing.
    if (sameCoordinates(point, openingCoordinates) && sameCoordinates(coordinates, openingCoordinates)) {
      setMapView((prev) => ({ center: point, zoom: prev?.zoom ?? 15, marker: point }))
      return
    }
    suggestionRequest.current += 1
    setSuggestionPoint({ status: "idle" })
    setGeoError(null)
    setSelectedPlaceId(null)
    setSelectedDescription(null)
    setCoordinates(point)
    setOpeningCoordinates(null)
    setText(labelsRef.current.resolving)
    setMapView((prev) => ({ center: point, zoom: prev?.zoom ?? 15, marker: point }))
  }, [openingCoordinates, coordinates])

  const openMap = useCallback(() => setIsMapOpen(true), [])
  const closeMap = useCallback(() => setIsMapOpen(false), [])

  // The two older dialogs keep every move live (a cancelled sheet reopens on the same marker: Story 2.4 AC18). A sheet opened with
  // `draftUntilConfirm` (Scout) keeps its own draft and calls these only when the user confirms.
  const onViewStateChange = useCallback((state: { center: Coordinates; zoom: number }) => {
    setMapView((prev) => ({ ...prev, ...state, marker: prev?.marker ?? null }))
  }, [])

  const onMarkerChange = useCallback((point: Coordinates) => {
    setMapView((prev) => ({ center: prev?.center || point, zoom: prev?.zoom ?? 15, marker: point }))
  }, [])

  const preview = coordinates
    ? {
        status: (isPreviewLoading ? "loading" : isPreviewError ? "error" : "resolved") as "loading" | "error" | "resolved",
        text,
      }
    : null

  return {
    text,
    suggestions: isDebounceStale ? [] : autocompleteData?.addressAutocomplete || [],
    /** The search for the text now in the field has not settled (debounce lagging or stale, gate not open yet, or loading). */
    isSuggestionsLoading: isSearchPending,
    /** The text could be searched but the search cannot run (the gate is closed and not about to open): neither "Searching" nor "No results". */
    isSearchDisabled: !enabled && !enablePending,
    selectedPlaceId,
    coordinates,
    /** The pending point is the one the dialog opened with (an edit that was not touched). */
    isOpeningPoint,
    suggestionPoint,
    preview,
    /** The place the point preview answered with (address and name), for a caller that builds its own label. */
    pointPlace: previewData?.previewLocation
      ? { formattedAddress: previewData.previewLocation.formattedAddress, placeName: previewData.previewLocation.placeName }
      : null,
    isPreviewLoading,
    geoError,
    setGeoError,
    onSearchInputChange,
    onSelectSuggestion,
    applyPoint,
    reset,
    map: {
      isOpen: isMapOpen,
      open: openMap,
      close: closeMap,
      view: mapView,
      /** Props for `PlacePickerMapSheet`. */
      sheetProps: {
        isOpen: isMapOpen,
        onClose: closeMap,
        onConfirm: onMapConfirm,
        center: mapView?.center || DEFAULT_CENTER,
        zoom: mapView?.zoom ?? 12,
        marker: mapView?.marker ?? null,
        onViewStateChange,
        onMarkerChange,
      },
    },
  }
}

export type PlacePicker = ReturnType<typeof usePlacePicker>
