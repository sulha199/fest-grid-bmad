import React from 'react';
import { buildLocationMapUrl } from '@festgrid/domain/geolocation';

export interface MapSearchAnchorProps extends Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, 'href' | 'target' | 'rel'> {
  /** The text the Google Maps search runs on (the caller's own place text, never an organizer URL). */
  query: string;
}

/**
 * The one anchor that opens a Google Maps text search in a new tab (`buildLocationMapUrl`, `target="_blank"`, `rel="noopener noreferrer"`).
 * `LocationLink` and the event page's place chip (`EventPlaceChip`) both render it, so the URL shape and the link attributes live in one place.
 * First-party navigation built from the event's own place text: it is not an organizer link and does not go through `/go/`.
 */
export const MapSearchAnchor: React.FC<MapSearchAnchorProps> = ({ query, children, ...rest }) => (
  <a {...rest} href={buildLocationMapUrl(query)} target="_blank" rel="noopener noreferrer">
    {children}
  </a>
);
