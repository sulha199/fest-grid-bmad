"use client"

import { useState, useEffect, useRef, useCallback, type RefObject } from "react"
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { LocationPickerMapPanel, useDebounce } from "@festgrid/ui"
import { useAddressAutocompleteQuery, usePreviewLocationQuery } from "@/generated/graphql"
import { graphqlClient } from "@/lib/graphql-client"
import type { Coordinates } from "@festgrid/shared-types"

export interface PlacePickerMapSheetLabels {
  title: string
  mapSearchPlaceholder: string
  mapSearchSearching: string
  mapSearchNoResults: string
  resolvingAddressLabel: string
  mapErrorLabel: string
  mapCancelLabel: string
  mapConfirmLabel: string
}

export interface PlacePickerMapSheetProps {
  labels: PlacePickerMapSheetLabels
  /** Only the Scout wrapper passes this (`ph-no-capture`); the other dialogs render as before. */
  className?: string
  /**
   * Only the Scout wrapper: the control that gets focus back when the sheet closes (the sheet has no Radix trigger). The
   * caller sets it when it opens the sheet, before anything is disabled, so it is never read from `document.activeElement`
   * after the opener was disabled (a browser then moves focus to `<body>`).
   */
  restoreFocusTo?: RefObject<HTMLElement | null>
  /**
   * Only the Scout wrapper passes `false` while there is no session: the sheet's own address queries then send nothing
   * (both resolvers need a session). Default `true`: the other dialogs are only reachable signed in.
   */
  queriesEnabled?: boolean
  isOpen: boolean
  onClose: () => void
  /**
   * Only the Scout wrapper passes `true`: the marker and view the user moves are a draft kept inside the sheet and handed to
   * `onViewStateChange` and `onConfirm` only on Confirm, so Cancel or Escape leaves the picked place and the next opening as
   * they were. Default `false`: every move is passed on at once (the two older dialogs; Story 2.4 AC18 pins a cancelled sheet
   * reopening on the same marker).
   */
  draftUntilConfirm?: boolean
  onConfirm: (coordinates: Coordinates) => void
  center: Coordinates
  zoom: number
  marker: Coordinates | null
  onViewStateChange: (viewState: { center: Coordinates; zoom: number }) => void
  onMarkerChange: (coords: Coordinates) => void
}

export function PlacePickerMapSheet({
  labels,
  className,
  restoreFocusTo,
  queriesEnabled = true,
  draftUntilConfirm = false,
  isOpen,
  onClose,
  onConfirm,
  center,
  zoom,
  marker,
  onViewStateChange,
  onMarkerChange,
}: PlacePickerMapSheetProps) {
  return (
    <Sheet open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        side="bottom"
        onCloseAutoFocus={restoreFocusTo ? (event) => { event.preventDefault(); restoreFocusTo.current?.focus() } : undefined}
        className={["h-[90vh] flex flex-col p-0 gap-0 sm:max-w-none", className].filter(Boolean).join(" ")}
      >
        <SheetHeader className="px-6 py-4 border-b flex-shrink-0">
          <SheetTitle>{labels.title}</SheetTitle>
        </SheetHeader>

        {/* Mounted only while the sheet is open: its draft (marker, view, in-sheet search) starts from the committed values each time. */}
        {isOpen && (
          <PlacePickerMapSheetBody
            labels={labels}
            queriesEnabled={queriesEnabled}
            draftUntilConfirm={draftUntilConfirm}
            onClose={onClose}
            onConfirm={onConfirm}
            onViewStateChange={onViewStateChange}
            onMarkerChange={onMarkerChange}
            center={center}
            zoom={zoom}
            marker={marker}
          />
        )}
      </SheetContent>
    </Sheet>
  )
}

interface PlacePickerMapSheetBodyProps {
  labels: PlacePickerMapSheetLabels
  queriesEnabled: boolean
  draftUntilConfirm: boolean
  onClose: () => void
  onConfirm: (coordinates: Coordinates) => void
  onViewStateChange: (viewState: { center: Coordinates; zoom: number }) => void
  onMarkerChange: (coords: Coordinates) => void
  center: Coordinates
  zoom: number
  marker: Coordinates | null
}

function PlacePickerMapSheetBody({
  labels,
  queriesEnabled,
  draftUntilConfirm,
  onClose,
  onConfirm,
  onViewStateChange,
  onMarkerChange,
  center,
  zoom,
  marker,
}: PlacePickerMapSheetBodyProps) {
  const apiKey = process.env.NEXT_PUBLIC_GEOAPIFY_MAPS_API_KEY || ""

  // Draft mode: what the user moved or tapped in this opening. Cancel and Escape drop it; only Confirm hands it on. Until the
  // user touches the map the draft follows the committed values (a suggestion of the field can resolve after the sheet opened).
  const [draft, setDraft] = useState({ center, zoom, marker })
  const touchedRef = useRef(false)
  useEffect(() => {
    if (draftUntilConfirm && !touchedRef.current) setDraft({ center, zoom, marker })
  }, [draftUntilConfirm, center, zoom, marker])
  const view = draftUntilConfirm ? { center: draft.center, zoom: draft.zoom } : { center, zoom }
  const currentMarker = draftUntilConfirm ? draft.marker : marker
  const setView = useCallback(
    (next: { center: Coordinates; zoom: number }) => {
      if (!draftUntilConfirm) return onViewStateChange(next)
      touchedRef.current = true
      setDraft((d) => ({ ...d, ...next }))
    },
    [draftUntilConfirm, onViewStateChange]
  )
  const setMarker = useCallback(
    (point: Coordinates) => {
      if (!draftUntilConfirm) return onMarkerChange(point)
      touchedRef.current = true
      setDraft((d) => ({ ...d, marker: point }))
    },
    [draftUntilConfirm, onMarkerChange]
  )

  // In-sheet search state
  const [mapSearch, setMapSearch] = useState("")
  const debouncedMapSearch = useDebounce(mapSearch, 300)
  const [searchPlaceId, setSearchPlaceId] = useState<string | null>(null)

  // Autocomplete query for in-sheet search
  const { data: autocompleteData, isLoading: isAutocompleteLoading } = useAddressAutocompleteQuery(
    graphqlClient,
    { input: debouncedMapSearch },
    {
      enabled: queriesEnabled && debouncedMapSearch.trim().length >= 3,
    }
  )

  // Preview query to resolve selected in-sheet suggestion to coordinates
  const { data: searchPreviewData, isError: isSearchPreviewError } = usePreviewLocationQuery(
    graphqlClient,
    { placeId: searchPlaceId || undefined },
    {
      enabled: queriesEnabled && !!searchPlaceId,
      retry: false,
    }
  )

  // Handle resolving selected address suggestion
  useEffect(() => {
    if (searchPreviewData?.previewLocation?.coordinates) {
      const { lat, lng } = searchPreviewData.previewLocation.coordinates
      const newCoords = { latitude: lat, longitude: lng }
      setMarker(newCoords)
      setView({ center: newCoords, zoom: 15 })
    }
    // Answered (with or without a point) or failed: the request is done. A pending id would make the same suggestion
    // chosen again a no-op, with no feedback.
    if (searchPreviewData || isSearchPreviewError) setSearchPlaceId(null)
  }, [searchPreviewData, isSearchPreviewError, setMarker, setView])

  const suggestions = autocompleteData?.addressAutocomplete || []

  const handleConfirm = () => {
    if (currentMarker) {
      if (draftUntilConfirm) onViewStateChange(view)
      onConfirm(currentMarker)
      onClose()
    }
  }

  return (
    <LocationPickerMapPanel
      apiKey={apiKey}
      center={view.center}
      zoom={view.zoom}
      marker={currentMarker}
      onMarkerChange={setMarker}
      onViewStateChange={setView}
      searchValue={mapSearch}
      onSearchInputChange={setMapSearch}
      suggestions={suggestions}
      isSuggestionsLoading={isAutocompleteLoading}
      onSelectSuggestion={(placeId) => {
        setSearchPlaceId(placeId)
        setMapSearch("")
      }}
      onConfirm={handleConfirm}
      onCancel={onClose}
      isConfirmDisabled={!currentMarker}
      labels={{
        mapSearchPlaceholder: labels.mapSearchPlaceholder,
        mapSearchSearching: labels.mapSearchSearching,
        mapSearchNoResults: labels.mapSearchNoResults,
        resolvingAddressLabel: labels.resolvingAddressLabel,
        mapErrorLabel: labels.mapErrorLabel,
        mapCancelLabel: labels.mapCancelLabel,
        mapConfirmLabel: labels.mapConfirmLabel,
      }}
    />
  )
}
