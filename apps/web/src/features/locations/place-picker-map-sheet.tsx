"use client"

import { useState, useEffect, type RefObject } from "react"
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
  isOpen: boolean
  onClose: () => void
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
  isOpen,
  onClose,
  onConfirm,
  center,
  zoom,
  marker,
  onViewStateChange,
  onMarkerChange,
}: PlacePickerMapSheetProps) {
  const apiKey = process.env.NEXT_PUBLIC_GEOAPIFY_MAPS_API_KEY || ""

  // In-sheet search state
  const [mapSearch, setMapSearch] = useState("")
  const debouncedMapSearch = useDebounce(mapSearch, 300)
  const [isMapDropdownOpen, setIsMapDropdownOpen] = useState(false)
  const [searchPlaceId, setSearchPlaceId] = useState<string | null>(null)

  // Autocomplete query for in-sheet search
  const { data: autocompleteData, isLoading: isAutocompleteLoading } = useAddressAutocompleteQuery(
    graphqlClient,
    { input: debouncedMapSearch },
    {
      enabled: isOpen && debouncedMapSearch.trim().length >= 3,
    }
  )

  // Preview query to resolve selected in-sheet suggestion to coordinates
  const { data: searchPreviewData } = usePreviewLocationQuery(
    graphqlClient,
    { placeId: searchPlaceId || undefined },
    {
      enabled: isOpen && !!searchPlaceId,
      retry: false,
    }
  )

  // Handle resolving selected address suggestion
  useEffect(() => {
    if (searchPreviewData?.previewLocation?.coordinates) {
      const { lat, lng } = searchPreviewData.previewLocation.coordinates
      const newCoords = { latitude: lat, longitude: lng }
      onMarkerChange(newCoords)
      onViewStateChange({
        center: newCoords,
        zoom: 15,
      })
    }
    // Answered, with or without a point: the request is done (a null place must not leave it pending for ever).
    if (searchPreviewData) setSearchPlaceId(null)
  }, [searchPreviewData, onMarkerChange, onViewStateChange])

  const suggestions = autocompleteData?.addressAutocomplete || []

  useEffect(() => {
    if (isOpen && debouncedMapSearch.trim().length >= 3) {
      setIsMapDropdownOpen(true)
    } else {
      setIsMapDropdownOpen(false)
    }
  }, [isOpen, debouncedMapSearch, suggestions])

  // Reset local search state when sheet closes
  useEffect(() => {
    if (!isOpen) {
      setMapSearch("")
      setIsMapDropdownOpen(false)
      setSearchPlaceId(null)
    }
  }, [isOpen])

  const handleConfirm = () => {
    if (marker) {
      onConfirm(marker)
      onClose()
    }
  }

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

        {isOpen && (
          <LocationPickerMapPanel
            apiKey={apiKey}
            center={center}
            zoom={zoom}
            marker={marker}
            onMarkerChange={onMarkerChange}
            onViewStateChange={onViewStateChange}
            searchValue={mapSearch}
            onSearchInputChange={setMapSearch}
            suggestions={suggestions}
            isSuggestionsLoading={isAutocompleteLoading}
            onSelectSuggestion={(placeId) => {
              setSearchPlaceId(placeId);
              setMapSearch("");
            }}
            onConfirm={handleConfirm}
            onCancel={onClose}
            isConfirmDisabled={!marker}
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
        )}
      </SheetContent>
    </Sheet>
  )
}
