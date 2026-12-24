'use client';

import { ReactNode } from 'react';
import { ViewerCoordinateProvider } from '@festgrid/ui';
import { useViewerLocationStore } from '@/lib/state/viewer-location-store';

/**
 * Owner request 2026-12-24: hands the viewer's in-memory position (`viewer-location-store`, "capture once per session", never persisted) to
 * the event page's place pills, which show a distance beside the place name. It only READS the store: it never asks for permission, so an
 * empty store (a direct link, a new tab, location never allowed) means no distance anywhere.
 */
export function ViewerCoordinateStoreProvider({ children }: { children: ReactNode }) {
  const coordinate = useViewerLocationStore((state) => state.coordinate);
  return <ViewerCoordinateProvider coordinate={coordinate}>{children}</ViewerCoordinateProvider>;
}
