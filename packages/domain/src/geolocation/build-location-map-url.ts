/**
 * The one Google Maps text-search URL. `LocationLink` and the event action panel's Directions
 * link both build it here, so there is no second copy of the URL shape.
 */
export function buildLocationMapUrl(query: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}
