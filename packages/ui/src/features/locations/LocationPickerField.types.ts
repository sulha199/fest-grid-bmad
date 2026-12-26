import type * as React from 'react';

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
  /** The search for the text now in the field has not settled (debounce, query): "Searching..." is shown, never "No results". */
  isSuggestionsLoading: boolean;
  /** Optional: the search cannot run at all (no session). Neither "Searching..." nor "No results" is then announced. */
  isSearchDisabled?: boolean;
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
  /** Optional: the "Pick on map" button, so a caller can return focus to it without searching the DOM for its id. */
  pickOnMapRef?: React.Ref<HTMLButtonElement>;
  /**
   * `'floating'` (default): the list is absolutely positioned over what follows. `'inline'`: the list is part of the
   * flow, so a scrolling parent (the Scout dialog's body) can never clip it; the content below moves down instead.
   */
  suggestionsLayout?: 'floating' | 'inline';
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
