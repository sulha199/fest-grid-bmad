'use client';

import { createContext, useContext, type ReactNode } from 'react';
import { isUnfilledValue, LOCATION_NOT_SPECIFIED } from '@festgrid/domain/events';

/**
 * Story 11.19 (AC 11a): an event whose location could not be determined stores the
 * placeholder `LOCATION_NOT_SPECIFIED`. List/card/calendar surfaces must show a localized
 * "Location not specified" label instead of the raw stored string. The stored data is
 * untouched; only the displayed text changes. The app provides the translated label once
 * via this provider; the English default keeps isolated renders correct.
 */
const DEFAULT_LABEL = 'Location not specified';

const LocationNotSpecifiedLabelContext = createContext<string>(DEFAULT_LABEL);

export function LocationNotSpecifiedLabelProvider({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <LocationNotSpecifiedLabelContext.Provider value={label}>
      {children}
    </LocationNotSpecifiedLabelContext.Provider>
  );
}

/** Returns a display function: the placeholder maps to the localized label, other text passes through. */
export function useLocationDisplayText(): (value: string | null | undefined) => string | undefined {
  const label = useContext(LocationNotSpecifiedLabelContext);
  return (value) => {
    if (!value) return undefined;
    return isUnfilledValue(value, [LOCATION_NOT_SPECIFIED]) ? label : value;
  };
}
