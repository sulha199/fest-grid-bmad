"use client"

import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react"
import { useTranslations } from "next-intl"
import {
  LocationPickerField,
  ScoutLocationDialog,
  type ScoutDevicePositionStatus,
  type ScoutLocationDialogLabels,
  type ScoutPickedPlaceStatus,
  type ScoutSavedLocationsStatus,
} from "@festgrid/ui"
import { buildPickedPlaceLabel, validateScoutFilterParts } from "@festgrid/domain/scout"
import type { Coordinates, ScoutFilterLocation } from "@festgrid/shared-types"
import { useAuthSession } from "@/components/providers/auth-session-provider"
import { graphqlClient } from "@/lib/graphql-client"
import { useViewerLocation } from "@/lib/hooks/useViewerLocation"
import { useGetMyLocationsQuery } from "@/generated/graphql"
import { usePlacePicker, type PlacePickerInitial } from "@/features/locations/use-place-picker"
import { PlacePickerMapSheet } from "@/features/locations/place-picker-map-sheet"

interface ScoutLocationDialogConnectedProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** What the filter holds now; `null` is Everywhere. */
  value: ScoutFilterLocation | null
  onConfirm: (next: ScoutFilterLocation | null) => void
  /** The control that opened the dialog (16.8's "Location" row): focus goes back to it on close. */
  restoreFocusTo?: RefObject<HTMLElement | null>
}

// The coordinates text is built by the one label helper, never a second copy of the format.
const coordinatesLabel = (c: Coordinates) => buildPickedPlaceLabel({ coordinates: c })

/**
 * Wires `ScoutLocationDialog` to the app (Story 16.7, AD-73 rules 9 and 10): saved locations through `getMyLocations`,
 * the device position through `useViewerLocation().captureExplicit` (asked only when the user activates that row; this
 * file keeps no copy of the answer and passes it nowhere, but the hook itself writes it to the device-state store and
 * that request runs on after the dialog closes), and the address search, point preview and map through `usePlacePicker`.
 * It saves nothing: no mutation, no storage, no URL, no analytics. A place half-picked is dropped when the dialog closes.
 */
export function ScoutLocationDialogConnected({ open, onOpenChange, value, onConfirm, restoreFocusTo }: ScoutLocationDialogConnectedProps) {
  const t = useTranslations("ScoutLocation")
  const { session, isLoading: isSessionLoading } = useAuthSession()
  const { isAvailable, captureExplicit } = useViewerLocation()

  // Every query of this dialog needs a session (the resolvers call `requireAuth`): none is sent without one.
  const hasSession = !!session
  // While the auth provider hydrates there is no session yet but one may come: that is "loading", not "could not be loaded".
  const isSessionPending = isSessionLoading && !hasSession
  const savedQuery = useGetMyLocationsQuery(graphqlClient, {}, { enabled: open && hasSession })
  const savedLocations = useMemo(
    () => (savedQuery.data?.myLocations ?? []).map((l) => ({ id: l.id, name: l.name, radiusMeters: l.radius })),
    [savedQuery.data]
  )
  // 'ready' needs data. A failed refetch with data in the cache keeps the working list; a retry shows 'loading' (not a stale
  // 'error'); a session still hydrating is 'loading'; a visitor with no session cannot read the list, so a stored saved place
  // is "not verifiable" (never "deleted").
  const savedLocationsStatus: ScoutSavedLocationsStatus = savedQuery.data
    ? "ready"
    : isSessionPending || savedQuery.isFetching
      ? "loading"
      : savedQuery.isError || !hasSession
        ? "error"
        : "loading"

  const picker = usePlacePicker({
    enabled: open && hasSession,
    enablePending: open && isSessionPending,
    labels: { resolving: t("resolvingAddress"), previewFallback: coordinatesLabel },
  })

  // Every opening (and every close) starts again from `value`: a half-picked place is dropped.
  const valueRef = useRef(value)
  // In an effect declared before the reset effect (so it runs first in the same commit), never during render.
  useEffect(() => {
    valueRef.current = value
  }, [value])
  const { reset: resetPicker } = picker
  const closeMap = picker.map.close
  const [deviceStatus, setDeviceStatus] = useState<ScoutDevicePositionStatus>("ready")
  const deviceRequest = useRef(0)
  // The "Pick on map" button (a ref the picker field fills): focus goes back to it when the sheet closes.
  const mapOpenerRef = useRef<HTMLButtonElement | null>(null)
  useEffect(() => {
    const current = valueRef.current
    const seed: PlacePickerInitial | undefined =
      open && current?.kind === "PICKED_PLACE"
        ? { text: current.label, description: current.label, coordinates: current.coordinates }
        : undefined
    resetPicker(seed)
    closeMap()
    deviceRequest.current += 1
    setDeviceStatus("ready")
  }, [open, resetPicker, closeMap])

  const requestDevicePosition = useCallback(async () => {
    const request = ++deviceRequest.current
    // "Capturing" first, also when the device cannot answer: a retry then shows its busy state and announces the new answer, instead of
    // setting the value it already has and giving a screen-reader user nothing.
    setDeviceStatus("capturing")
    if (!isAvailable) {
      await Promise.resolve()
      if (request === deviceRequest.current) setDeviceStatus("unavailable")
      return
    }
    try {
      // This file keeps no copy of the answer. `captureExplicit` itself writes the position to the viewer-location store (device
      // state, not user data) and keeps running if the dialog closes meanwhile; it is never part of the filter or the picker.
      await captureExplicit()
      if (request === deviceRequest.current) setDeviceStatus("ready")
    } catch (err) {
      if (request !== deviceRequest.current) return
      setDeviceStatus((err as Error)?.message === "permission-denied" ? "denied" : "unavailable")
    }
  }, [isAvailable, captureExplicit])

  // The user left the device row: its answer (or refusal) is no longer shown and a late one is dropped.
  const leaveDeviceRow = useCallback(() => {
    deviceRequest.current += 1
    setDeviceStatus("ready")
  }, [])

  // The place the user picked by hand, and why there is none yet.
  let pickedPlace: { label: string; coordinates: Coordinates } | null = null
  let pickedPlaceStatus: ScoutPickedPlaceStatus = "none"
  if (picker.coordinates) {
    if (picker.isOpeningPoint && value?.kind === "PICKED_PLACE") {
      pickedPlace = { label: value.label, coordinates: value.coordinates }
    } else if (picker.preview?.status === "loading") {
      pickedPlaceStatus = "resolving"
    } else {
      // Resolved, or the preview failed and the label is the coordinates.
      pickedPlace = {
        label: buildPickedPlaceLabel({ ...picker.pointPlace, coordinates: picker.coordinates }),
        coordinates: picker.coordinates,
      }
    }
  } else if (picker.selectedPlaceId) {
    const point = picker.suggestionPoint
    if (point.status === "loading") pickedPlaceStatus = "resolving"
    else if (point.status === "error") pickedPlaceStatus = "failed"
    else if (point.status === "resolved" && point.coordinates) {
      pickedPlace = {
        label: buildPickedPlaceLabel({ formattedAddress: point.formattedAddress, placeName: point.placeName, coordinates: point.coordinates }),
        coordinates: point.coordinates,
      }
    }
  }

  // A point the one validator (Story 16.4) refuses is no place: "Use this place" stays disabled for it (AC 11).
  if (
    pickedPlace &&
    validateScoutFilterParts({
      types: [],
      categories: [],
      keyword: null,
      time: null,
      location: { kind: "PICKED_PLACE", label: pickedPlace.label, coordinates: pickedPlace.coordinates, radiusMeters: 1000 },
    }).includes("PLACE_INVALID")
  ) {
    pickedPlace = null
  }

  const resolvedPreview =
    picker.coordinates && !picker.isOpeningPoint
      ? picker.preview
      : picker.suggestionPoint.status === "loading"
        ? { status: "loading" as const, text: t("resolvingAddress") }
        : null

  const labels: ScoutLocationDialogLabels = {
    title: t("title"),
    close: t("close"),
    everywhereLabel: t("everywhereLabel"),
    everywhereHint: t("everywhereHint"),
    deviceLabel: t("deviceLabel"),
    deviceHint: t("deviceHint"),
    deviceCapturing: t("deviceCapturing"),
    deviceDenied: t("deviceDenied"),
    deviceUnavailable: t("deviceUnavailable"),
    deviceRetry: t("deviceRetry"),
    choiceGroupLabel: t("choiceGroupLabel"),
    savedHeading: t("savedHeading"),
    savedRowName: (name, km) => t("savedRowName", { name, count: km }),
    savedRowHint: (km) => t("savedRowHint", { count: km }),
    savedLoading: t("savedLoading"),
    savedError: t("savedError"),
    savedRetry: t("savedRetry"),
    savedMissing: t("savedMissing"),
    pickedLabel: t("pickedLabel"),
    pickedHint: t("pickedHint"),
    pickedOptionalMap: t("pickedOptionalMap"),
    pickedFailed: t("pickedFailed"),
    radiusLabel: t("radiusLabel"),
    radiusValue: (km) => t("radiusValue", { count: km }),
    cancel: t("cancel"),
    confirm: t("confirm"),
    reasonNoChoice: t("reasonNoChoice"),
    reasonDeviceWaiting: t("reasonDeviceWaiting"),
    reasonDeviceNotAsked: t("reasonDeviceNotAsked"),
    reasonSavedUnverified: t("reasonSavedUnverified"),
    reasonDeviceFailed: t("reasonDeviceFailed"),
    reasonNoPlace: t("reasonNoPlace"),
    reasonResolving: t("reasonResolving"),
  }

  return (
    <>
      <ScoutLocationDialog
        open={open}
        onOpenChange={onOpenChange}
        value={value}
        onConfirm={onConfirm}
        savedLocations={savedLocations}
        savedLocationsStatus={savedLocationsStatus}
        onRetrySavedLocations={hasSession ? () => void savedQuery.refetch() : undefined}
        restoreFocusTo={restoreFocusTo}
        devicePositionStatus={deviceStatus}
        onRequestDevicePosition={requestDevicePosition}
        onLeaveDeviceRow={leaveDeviceRow}
        pickedPlace={pickedPlace}
        pickedPlaceStatus={pickedPlaceStatus}
        labels={labels}
        placePicker={
          <div className="ph-no-capture">
            <LocationPickerField
              showCurrentLocation={false}
              value={picker.text}
              suggestions={picker.suggestions}
              isSuggestionsLoading={picker.isSuggestionsLoading}
              isSearchDisabled={picker.isSearchDisabled}
              onSearchInputChange={picker.onSearchInputChange}
              onSelectSuggestion={picker.onSelectSuggestion}
              onPickOnMap={picker.map.open}
              pickOnMapRef={mapOpenerRef}
              suggestionsLayout="inline"
              resolvedPreview={resolvedPreview}
              labels={{
                addressLabel: t("addressLabel"),
                addressPlaceholder: t("addressPlaceholder"),
                addressSearching: t("addressSearching"),
                addressNoResults: t("addressNoResults"),
                pickOnMapLabel: t("pickOnMapLabel"),
              }}
            />
          </div>
        }
      />

      {/* A sibling of the dialog, not a child: it opens over it and Escape closes only the sheet. */}
      <PlacePickerMapSheet
        {...picker.map.sheetProps}
        className="ph-no-capture"
        restoreFocusTo={mapOpenerRef}
        queriesEnabled={hasSession}
        draftUntilConfirm
        labels={{
          title: t("mapSheetTitle"),
          mapSearchPlaceholder: t("mapSearchPlaceholder"),
          mapSearchSearching: t("mapSearchSearching"),
          mapSearchNoResults: t("mapSearchNoResults"),
          resolvingAddressLabel: t("resolvingAddress"),
          mapErrorLabel: t("mapErrorLabel"),
          mapCancelLabel: t("mapCancelLabel"),
          mapConfirmLabel: t("mapConfirmLabel"),
        }}
      />
    </>
  )
}
