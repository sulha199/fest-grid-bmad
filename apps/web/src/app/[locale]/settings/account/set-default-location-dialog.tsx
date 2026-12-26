"use client"

import { useEffect, useRef, useState } from "react"
import { useTranslations } from "next-intl"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog"
import { BlockingLoader, type GeolocationCaptureError, LocationPickerField } from "@festgrid/ui"
import { useViewerLocation } from "@/lib/hooks/useViewerLocation"
import { graphqlClient } from "@/lib/graphql-client"
import { useSetAccountDefaultLocationMutation, useEditAccountDefaultLocationMutation } from "@/generated/graphql"
import { toast } from "sonner"
import { useQueryClient } from "@tanstack/react-query"
import { PlacePickerMapSheet } from "@/features/locations/place-picker-map-sheet"
import { usePlacePicker } from "@/features/locations/use-place-picker"
import type { Coordinates, LocationDetails } from "@festgrid/shared-types"
import { usePostHog } from "@festgrid/analytics"

interface SetDefaultLocationDialogProps {
  accountId: string | null
  isOpen: boolean
  onClose: () => void
  mode?: "set" | "edit"
  /**
   * `coordinates` is optional here (unlike the base `LocationDetails` type) because the
   * Moderator Tools Accounts-tab card's query (Story 4.9, AC1) deliberately selects only
   * `formattedAddress`/`placeName` for its list view -- not `coordinates` -- so that call
   * site cannot populate it. When absent, the edit-mode init below pre-fills only the
   * address text for reference and leaves pendingCoords/mapViewState unset, requiring the
   * moderator to search/pick a location afresh before Save enables (existing callers that
   * always pass full coordinates are unaffected).
   */
  initialLocation?: Omit<LocationDetails, "coordinates"> & { coordinates?: Coordinates }
  /**
   * Passed by every moderator-only call site (/moderator/items, and -- as of Story 4.9 --
   * the Moderator Tools Accounts tab). This is the signal that decides
   * setAccountDefaultLocation/editAccountDefaultLocation's write semantics (self-resolved
   * vs. pending review, or bypassing the subscription check) -- deciding it by the calling
   * page, not the viewer's role alone, so a moderator editing their own subscription from
   * /settings/subscriptions still goes through the ordinary review flow.
   */
  asModeratorCorrection?: boolean
  /**
   * Invoked only after a successful setAccountDefaultLocation/editAccountDefaultLocation
   * call, immediately before the existing queryClient.invalidateQueries/onClose() calls.
   * Additive and optional -- existing callers that omit it are unaffected. onClose is
   * unsuitable for this because it already fires on cancel/backdrop-dismiss as well as on
   * a successful save.
   */
  onSaved?: () => void
}

export function SetDefaultLocationDialog({ accountId, isOpen, onClose, mode = "set", initialLocation, asModeratorCorrection, onSaved }: SetDefaultLocationDialogProps) {
  const t = useTranslations("SubscriptionsPage")
  // The map sheet's texts live in SavedLocationsPage, as before the sheet took labels
  const tMap = useTranslations("SavedLocationsPage")
  const queryClient = useQueryClient()
  const posthog = usePostHog()

  const picker = usePlacePicker({
    enabled: isOpen,
    labels: {
      resolving: t("resolvingAddressLabel") || "Resolving address...",
      // The message is an ICU string: next-intl needs the values (a bare t() returned the key path here).
      previewFallback: (c) =>
        t("addressPreviewErrorFallback", { lat: c.latitude.toFixed(4), lng: c.longitude.toFixed(4) }),
    },
  })
  const pendingCoords = picker.coordinates
  const isPreviewLoading = picker.isPreviewLoading

  // Geolocation Hook — Story 0.39: shared source, always a fresh capture via captureExplicit
  const {
    isAvailable: isGeoAvailable,
    isCapturing: isGeoCapturing,
    captureExplicit: captureGeo,
  } = useViewerLocation()

  const { mutateAsync: setAccountDefaultLocation, isPending: isSetPending } = useSetAccountDefaultLocationMutation(graphqlClient)
  const { mutateAsync: editAccountDefaultLocation, isPending: isEditPending } = useEditAccountDefaultLocationMutation(graphqlClient)
  const isSaving = isSetPending || isEditPending

  // Reset state when opening
  const { reset: resetPicker } = picker
  // "Use my current location" answers late: an answer is dropped when the dialog was reset (closed, reopened), the address was edited
  // or the map was opened meanwhile (the same guard as the Scout dialog's `deviceRequest`).
  const geoRequest = useRef(0)
  useEffect(() => {
    geoRequest.current += 1
    if (isOpen) {
      if (mode === "edit" && initialLocation) {
        resetPicker({
          text: initialLocation.formattedAddress || initialLocation.placeName || "",
          placeId: initialLocation.placeId || null,
          coordinates: initialLocation.coordinates
            ? { latitude: initialLocation.coordinates.latitude, longitude: initialLocation.coordinates.longitude }
            : null,
        })
      } else {
        resetPicker()
      }
    }
  }, [isOpen, mode, initialLocation, resetPicker])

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
        picker.setGeoError(t("geolocationPermissionDeniedError") || "Location permission denied")
      } else if (errType === "timeout") {
        picker.setGeoError(t("geolocationTimeoutError") || "Location detection timed out")
      } else if (errType === "unavailable") {
        picker.setGeoError(t("geolocationUnavailableError") || "Location service unavailable")
      } else {
        picker.setGeoError(t("defaultLocationErrorToast") || "Failed to acquire location")
      }
    }
  }

  const isCurrentLocationDisabled = !isGeoAvailable || isGeoCapturing || picker.map.isOpen || isPreviewLoading || isSaving
  const isPickOnMapDisabled = isGeoCapturing || picker.map.isOpen || isPreviewLoading || isSaving

  const hasCoordinates = !!pendingCoords
  const selectedPlaceId = picker.selectedPlaceId
  const hasPlaceId = !!selectedPlaceId

  const isSaveDisabled =
    isSaving ||
    isPreviewLoading ||
    (!hasPlaceId && !hasCoordinates)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (isSaveDisabled || !accountId) return

    try {
      const input = {
        placeId: selectedPlaceId || undefined,
        latitude: selectedPlaceId ? undefined : pendingCoords?.latitude,
        longitude: selectedPlaceId ? undefined : pendingCoords?.longitude,
      }

      if (mode === "edit") {
        await editAccountDefaultLocation({ accountId, input, asModeratorCorrection })

        // Fire PostHog analytics event
        posthog.capture("subscription_default_location_edited", {
          accountId,
        })

        toast.success(t("defaultLocationEditedToast") || "Default location edited successfully, pending moderator review")
      } else {
        await setAccountDefaultLocation({ accountId, input, asModeratorCorrection })

        // Fire PostHog analytics event
        posthog.capture("subscription_default_location_set", {
          accountId,
        })

        toast.success(t("defaultLocationSetToast") || "Default location set successfully")
      }

      onSaved?.()

      // Invalidate the getMySubscriptions cache
      queryClient.invalidateQueries({ queryKey: ["getMySubscriptions"] })

      onClose()
    } catch (err) {
      console.error("Failed to save default location:", err)
      toast.error(t("defaultLocationErrorToast") || "Failed to save default location")
    }
  }

  return (
    <>
      <BlockingLoader active={isSaving} label={t("savingAnnouncement") || "Saving..."} />

      <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {mode === "edit"
                ? t("defaultLocationEditDialogTitle") || "Edit Default Location"
                : t("defaultLocationDialogTitle") || "Set Default Location"}
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="space-y-6 py-4">
            <LocationPickerField
              value={picker.text}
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
              resolvedPreview={picker.preview}
              error={picker.geoError}
              isCurrentLocationDisabled={isCurrentLocationDisabled}
              isPickOnMapDisabled={isPickOnMapDisabled}
              isGeoCapturing={isGeoCapturing}
              labels={{
                addressLabel: t("addressLabel") || "Address",
                addressPlaceholder: t("addressPlaceholder") || "Search address...",
                addressSearching: t("addressSearching") || "Searching...",
                addressNoResults: t("addressNoResults") || "No results found",
                useCurrentLocationLabel: t("useCurrentLocationLabel") || "Use my current location",
                pickOnMapLabel: t("pickOnMapLabel") || "Pick on map",
              }}
            />

            <DialogFooter className="gap-2 sm:gap-0 mt-6">
              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center justify-center rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 border border-input bg-background hover:bg-accent hover:text-accent-foreground h-10 px-4 py-2"
              >
                {t("cancelButtonLabel") || "Cancel"}
              </button>
              <button
                type="submit"
                disabled={isSaveDisabled}
                className="inline-flex items-center justify-center rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 bg-primary text-primary-foreground hover:bg-primary/90 h-10 px-4 py-2"
              >
                {t("saveButtonLabel") || "Save"}
              </button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <PlacePickerMapSheet
        {...picker.map.sheetProps}
        labels={{
          title: tMap("mapSheetTitle"),
          mapSearchPlaceholder: tMap("mapSearchPlaceholder"),
          mapSearchSearching: tMap("mapSearchSearching"),
          mapSearchNoResults: tMap("mapSearchNoResults"),
          resolvingAddressLabel: tMap("resolvingAddressLabel"),
          mapErrorLabel: tMap("mapErrorLabel"),
          mapCancelLabel: tMap("mapCancelLabel"),
          mapConfirmLabel: tMap("mapConfirmLabel"),
        }}
      />
    </>
  )
}
