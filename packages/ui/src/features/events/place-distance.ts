import { computeDistanceKm } from '@festgrid/domain/geolocation';
import { formatLocalizedNearbyBadgeDistance } from './EventCardMediaPrimitives';
import type { ViewerCoordinate } from '../../hooks/useViewerCoordinate';

/** A place coordinate as the GraphQL `LocationDetails.coordinates` carries it. */
export interface PlaceCoordinate {
  lat: number;
  lng: number;
}

/**
 * The distance text of a place pill ("2,4 km", the card's own format), or `null` when the viewer's position or the place's coordinate is
 * unknown or not a finite number. The caller shows nothing then (no placeholder).
 */
export function formatPlaceDistance(
  locale: string,
  viewer: ViewerCoordinate | null | undefined,
  place: PlaceCoordinate | null | undefined,
): string | null {
  if (!viewer || !place) return null;
  const values = [viewer.latitude, viewer.longitude, place.lat, place.lng];
  if (!values.every((value) => typeof value === 'number' && Number.isFinite(value))) return null;
  const km = computeDistanceKm(viewer, { latitude: place.lat, longitude: place.lng });
  return Number.isFinite(km) ? formatLocalizedNearbyBadgeDistance(locale, km) : null;
}
