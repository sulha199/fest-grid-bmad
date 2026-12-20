"use client";

import * as React from 'react';

/** How many columns the card grid shows: 2 (default, the masonry grid) or 1 (one wide column). Owner prototype 2026-12-20, column toggle of the header. */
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
