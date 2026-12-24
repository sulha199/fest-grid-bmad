'use client';

import { createContext, useContext, type ReactNode } from 'react';

/** A coordinate as the web store keeps it (`viewer-location-store`): degrees. */
export interface ViewerCoordinate {
  latitude: number;
  longitude: number;
}

const ViewerCoordinateContext = createContext<ViewerCoordinate | null>(null);

export interface ViewerCoordinateProviderProps {
  /** The viewer's last captured position, or `null` while the app has none (never asked, denied, new tab). */
  coordinate: ViewerCoordinate | null;
  children: ReactNode;
}

/**
 * Hands the viewer's position (owned by the web app's in-memory store, "capture once per session") to presentation components that
 * show a distance, without a prop chain through the page wrapper. It never asks for permission and stores nothing: no provider, or a
 * `null` coordinate, means "unknown" and a component shows no distance.
 */
export function ViewerCoordinateProvider({ coordinate, children }: ViewerCoordinateProviderProps) {
  return <ViewerCoordinateContext.Provider value={coordinate}>{children}</ViewerCoordinateContext.Provider>;
}

/** The viewer's position from the nearest provider, or `null` when unknown. */
export function useViewerCoordinate(): ViewerCoordinate | null {
  return useContext(ViewerCoordinateContext);
}
