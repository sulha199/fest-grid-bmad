"use client"

import { useEffect, useRef, useState } from "react"
import { useTranslations } from "next-intl"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog"
import { BlockingLoader, type GeolocationCaptureError, LocationPickerField } from "@festgrid/ui"
import { useViewerLocation } from "@/lib/hooks/useViewerLocation"
import { graphqlClient } from "@/lib/graphql-client"
import { useCreateUserLocationMutation, useUpdateUserLocationMutation } from "@/generated/graphql"
import { toast } from "sonner"
import { useQueryClient } from "@tanstack/react-query"
import { PlacePickerMapSheet } from "@/features/locations/place-picker-map-sheet"
import { usePlacePicker } from "@/features/locations/use-place-picker"
import type { Coordinates } from "@festgrid/shared-types"

// Simple type for UserLocation matching our query
export interface UserLocation {
  id: string
  name: string
  locationDetails: {
    formattedAddress: string
    placeName?: string | null
    coordinates: {
      lat: number
      lng: number
    }
  }
  radius: number
}

interface LocationFormDialogProps {
  isOpen: boolean
  onClose: () => void
  location?: UserLocation // undefined -> Add mode, present -> Edit mode
}

export function LocationFormDialog({ isOpen, onClose, location }: LocationFormDialogProps) {
  const t = useTranslations("SavedLocationsPage")
  const queryClient = useQueryClient()

  const [name, setName] = useState("")
  const [radiusKm, setRadiusKm] = useState(5) // default 5 km

  const picker = usePlacePicker({
    enabled: isOpen,
    labels: {
      resolving: t("resolvingAddressLabel"),
      previewFallback: (c) =>
        t("addressPreviewErrorFallback", { lat: c.latitude.toFixed(4), lng: c.longitude.toFixed(4) }),
    },
  })
  const addressSearch = picker.text
  const selectedPlaceId = picker.selectedPlaceId
  const pendingCoords = picker.coordinates
  const isPreviewLoading = picker.isPreviewLoading

  // Geolocation Hook — Story 0.39: shared source, always a fresh capture via captureExplicit
  const {
    isAvailable: isGeoAvailable,
    isCapturing: isGeoCapturing,
    captureExplicit: captureGeo,
  } = useViewerLocation()

  const { mutateAsync: createUserLocation, isPending: isCreating } = useCreateUserLocationMutation(graphqlClient)
  const { mutateAsync: updateUserLocation, isPending: isUpdating } = useUpdateUserLocationMutation(graphqlClient)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const isSaving = isCreating || isUpdating || isSubmitting

  // Pre-populate if editing
  const { reset: resetPicker } = picker
  // "Use my current location" answers late: an answer is dropped when the dialog was reset (closed, reopened), the address was edited
  // or the map was opened meanwhile (the same guard as the Scout dialog's `deviceRequest`).
  const geoRequest = useRef(0)
  useEffect(() => {
    geoRequest.current += 1
    if (isOpen) {
      if (location) {
        setName(location.name)
        setRadiusKm(Math.round(location.radius / 1000))
        resetPicker({
          text: location.locationDetails.formattedAddress,
          description: location.locationDetails.formattedAddress, // no search while the stored address is kept
          placeId: null, // no placeId needed if unchanged
          coordinates: {
            latitude: location.locationDetails.coordinates.lat,
            longitude: location.locationDetails.coordinates.lng,
          },
        })
      } else {
        setName("")
        setRadiusKm(5)
        resetPicker()
      }
    }
  }, [isOpen, location, resetPicker])

  const handleUseCurrentLocation = async () => {
    picker.setGeoError(null)
    const request = ++geoRequest.current
    try {
      const coords = await captureGeo()
      if (request !== geoRequest.current) return
      picker.applyPoint(coords)
    } catch (err: any) {
      if (request !== geoRequest.current) return
      console.error("Geolocation capture failed:", err)
      const errType = err.message as GeolocationCaptureError
      if (errType === "permission-denied") {
        picker.setGeoError(t("geolocationPermissionDeniedError"))
      } else if (errType === "timeout") {
        picker.setGeoError(t("geolocationTimeoutError"))
      } else if (errType === "unavailable") {
        picker.setGeoError(t("geolocationUnavailableError"))
      } else {
        picker.setGeoError(t("locationSaveErrorAnnouncement"))
      }
    }
  }

  const isCurrentLocationDisabled = !isGeoAvailable || isGeoCapturing || picker.map.isOpen || isPreviewLoading || isSaving
  const isPickOnMapDisabled = isGeoCapturing || picker.map.isOpen || isPreviewLoading || isSaving

  const hasCoordinates = !!pendingCoords
  const hasPlaceId = !!selectedPlaceId
  const isAddressUntouched = location && addressSearch === location.locationDetails.formattedAddress

  const isSaveDisabled =
    !name.trim() ||
    radiusKm < 1 ||
    radiusKm > 50 ||
    isSaving ||
    isPreviewLoading ||
    (!location && !hasPlaceId && !hasCoordinates) ||
    (location && !hasPlaceId && !hasCoordinates && !isAddressUntouched) ||
    (!hasPlaceId && !hasCoordinates && !isAddressUntouched)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (isSaveDisabled || isSubmitting) return
    setIsSubmitting(true)

    try {
      if (location) {
        // Edit mode
        await updateUserLocation({
          id: location.id,
          input: {
            name,
            radius: radiusKm * 1000,
            placeId: selectedPlaceId || undefined,
            latitude: (selectedPlaceId || isAddressUntouched) ? undefined : pendingCoords?.latitude,
            longitude: (selectedPlaceId || isAddressUntouched) ? undefined : pendingCoords?.longitude,
          },
        })
        toast.success(t("locationSavedAnnouncement"))
      } else {
        // Add mode
        const result = await createUserLocation({
          input: {
            name,
            radius: radiusKm * 1000,
            placeId: selectedPlaceId || undefined,
            latitude: selectedPlaceId ? undefined : pendingCoords?.latitude,
            longitude: selectedPlaceId ? undefined : pendingCoords?.longitude,
          },
        })

        // Fire analytics event
        const posthog = (window as any).posthog
        if (posthog) {
          posthog.capture("saved_location_added", {
            locationId: result.createUserLocation.id,
            name: result.createUserLocation.name,
          })
        }
        toast.success(t("locationSavedAnnouncement"))
      }

      // Invalidate getMyLocations
      queryClient.invalidateQueries({ queryKey: ["getMyLocations"] })
      onClose()
    } catch (err) {
      console.error(err)
      toast.error(t("locationSaveErrorAnnouncement"))
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <>
      <BlockingLoader active={isSaving} label={t("savingAnnouncement")} />

      <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{location ? t("editModalTitle") : t("addModalTitle")}</DialogTitle>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="space-y-6 py-4">
            {/* Name Field */}
            <div className="space-y-2">
              <label htmlFor="location-name" className="text-sm font-medium leading-none">
                {t("nameLabel")}
              </label>
              <input
                id="location-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t("namePlaceholder")}
                className="flex h-10 w-full rounded-md border border-field-border bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                maxLength={50}
                required
              />
            </div>

            {/* Address Field */}
            <LocationPickerField
              value={addressSearch}
              suggestions={picker.suggestions}
              isSuggestionsLoading={picker.isSuggestionsLoading}
              onSearchInputChange={(value) => {
                geoRequest.current += 1
                picker.onSearchInputChange(value)
              }}
              onSelectSuggestion={picker.onSelectSuggestion}
              onUseCurrentLocation={handleUseCurrentLocation}
              onPickOnMap={() => {
                geoRequest.current += 1
                picker.map.open()
              }}
              resolvedPreview={picker.isOpeningPoint ? null : picker.preview}
              error={picker.geoError}
              isCurrentLocationDisabled={isCurrentLocationDisabled}
              isPickOnMapDisabled={isPickOnMapDisabled}
              isGeoCapturing={isGeoCapturing}
              labels={{
                addressLabel: t("addressLabel"),
                addressPlaceholder: t("addressPlaceholder"),
                addressSearching: t("addressSearching"),
                addressNoResults: t("addressNoResults"),
                useCurrentLocationLabel: t("useCurrentLocationLabel"),
                pickOnMapLabel: t("pickOnMapLabel"),
              }}
            />

            {/* Radius Field */}
            <div className="space-y-3">
              <div className="flex justify-between items-center text-sm font-medium">
                <label htmlFor="location-radius">{t("radiusLabel")}</label>
                <span className="text-muted-foreground">{t("radiusUnit", { count: radiusKm })}</span>
              </div>
              <input
                id="location-radius"
                type="range"
                min="1"
                max="50"
                value={radiusKm}
                onChange={(e) => setRadiusKm(Number(e.target.value))}
                className="w-full h-2 bg-secondary rounded-lg appearance-none cursor-pointer accent-primary"
              />
              <p className="text-xs text-muted-foreground">
                {t("radiusHelperText")}
              </p>
            </div>

            <DialogFooter className="gap-2 sm:gap-0 mt-6">
              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center justify-center rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 border border-input bg-background hover:bg-accent hover:text-accent-foreground h-10 px-4 py-2"
              >
                {t("cancelButtonLabel")}
              </button>
              <button
                type="submit"
                disabled={isSaveDisabled}
                className="inline-flex items-center justify-center rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 bg-primary text-primary-foreground hover:bg-primary/90 h-10 px-4 py-2"
              >
                {t("saveButtonLabel")}
              </button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <PlacePickerMapSheet
        {...picker.map.sheetProps}
        labels={{
          title: t("mapSheetTitle"),
          mapSearchPlaceholder: t("mapSearchPlaceholder"),
          mapSearchSearching: t("mapSearchSearching"),
          mapSearchNoResults: t("mapSearchNoResults"),
          resolvingAddressLabel: t("resolvingAddressLabel"),
          mapErrorLabel: t("mapErrorLabel"),
          mapCancelLabel: t("mapCancelLabel"),
          mapConfirmLabel: t("mapConfirmLabel"),
        }}
      />
    </>
  )
}
