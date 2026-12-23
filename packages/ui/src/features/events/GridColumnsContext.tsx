"use client";

import * as React from 'react';

/** The card grid's mode: 2 (default) is the multi-column masonry, 1 is the wide mode (one column on a phone, two wide columns from a tablet up). Owner prototype 2026-12-20, mode changed 2026-12-22; the name stays because it is the `?cols=` URL value. */
export type GridColumns = 1 | 2;

const GridColumnsContext = React.createContext<GridColumns>(2);

/**
 * `EventDiscoveryPanel` owns the toggle (the header's column button) and provides the value here, so the `EventListView`
 * inside any view reads it without each page passing it down. Outside a provider the grid is the default two columns.
 */
export function GridColumnsProvider({ value, children }: { value: GridColumns; children: React.ReactNode }) {
  return <GridColumnsContext.Provider value={value}>{children}</GridColumnsContext.Provider>;
}

export function useGridColumns(): GridColumns {
  return React.useContext(GridColumnsContext);
}
