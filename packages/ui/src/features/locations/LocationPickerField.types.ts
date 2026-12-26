export interface LocationSuggestion {
  placeId: string;
  description: string;
}

export interface LocationPickerFieldLabels {
  addressLabel?: string;
  addressPlaceholder?: string;
  addressSearching?: string;
  addressNoResults?: string;
  useCurrentLocationLabel?: string;
  pickOnMapLabel?: string;
}

export interface LocationPickerFieldBaseProps {
  value?: string;
  suggestions: LocationSuggestion[];
  isSuggestionsLoading: boolean;
  onSearchInputChange: (value: string) => void;
  onSelectSuggestion: (placeId: string, description: string) => void;
  onPickOnMap: () => void;
  resolvedPreview?: {
    status: 'loading' | 'resolved' | 'error';
    text: string;
  } | null;
  error?: string | null;
  labels?: LocationPickerFieldLabels;
  isCurrentLocationDisabled?: boolean;
  isPickOnMapDisabled?: boolean;
  isGeoCapturing?: boolean;
}

/**
 * `showCurrentLocation` defaults to `true`. When it is `false` the "use my current location" button is not rendered
 * and `onUseCurrentLocation` is not needed (Scout never offers it: only a place picked by hand is stored).
 * A discriminated type, so a caller that shows the button cannot forget the callback.
 */
export type LocationPickerFieldProps = LocationPickerFieldBaseProps &
  (
    | { showCurrentLocation?: true; onUseCurrentLocation: () => void }
    | { showCurrentLocation: false; onUseCurrentLocation?: undefined }
  );
