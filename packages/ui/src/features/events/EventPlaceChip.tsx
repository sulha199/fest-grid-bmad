import React from 'react';
import { MapPin } from 'lucide-react';
import { isOnlineOnlyPlace } from '@festgrid/domain/events';
import { shortenPlaceLabel } from '@festgrid/domain/geolocation';
import { MapSearchAnchor } from '../../core/MapSearchAnchor';
import { useViewerCoordinate } from '../../hooks/useViewerCoordinate';
import { useScopedLocale } from '../../hooks/useScopedLocale';
import { formatPlaceDistance, type PlaceCoordinate } from './place-distance';

export interface EventPlaceChipLabels {
  /** "Opens Google Maps" (`directionsTrustLine`, the same wording as the bar's Directions link). */
  mapTrustLabel: string;
  /** "opens in a new tab" (`linkOpensNewTabLabel`). */
  newTabLabel: string;
  /** "from your location": follows the distance in the accessible name ("2,4 km from your location"). Only read when a distance is shown. */
  distanceFromYouLabel?: string;
}

export interface EventPlaceChipProps {
  /** The event's full place text. Blank renders nothing. */
  place: string | null | undefined;
  /** The keywords that belong to `place`; used only to tell an online-only place ("Zoom") from a venue. */
  keywords?: readonly string[] | null;
  /** The chip look (border, fill, text size); the link adds its own hover, focus ring and 44 px hit area. */
  className: string;
  labels: EventPlaceChipLabels;
  /** This place's own coordinate. With the viewer's position (context) it adds "• 2,4 km" after the name; either one missing: the chip is exactly as before. */
  coordinate?: PlaceCoordinate | null;
}

/** The invisible 44 px hit area of a small control (same trick as the filter tiles: the chip is 28 px tall, the project standard is 44 px). */
const LINK_CLASS =
  "relative transition-[transform,background-color] hover:bg-brand hover:text-pastel-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-safe:hover:-translate-y-px after:absolute after:-inset-x-1 after:-inset-y-[9px] after:content-['']";

/**
 * The place chip of the event page (title block badge row and schedule heading row), owner request 2026-12-23.
 *
 * Shows the short form of the place (`shortenPlaceLabel`: administrative tail dropped, then the longest prefix of segments within 32 characters) and, for a real venue, is a plain anchor that opens a Google
 * Maps search for the FULL place text in a new tab (`MapSearchAnchor`, which uses `buildLocationMapUrl`, the one URL builder; a first-party map search built from the event's own place
 * text, not an organizer link, so it does not go through `/go/`). The accessible name starts with the visible text (WCAG 2.5.3) and adds the full text,
 * "Opens Google Maps" and "opens in a new tab". An online-only place ("Zoom", "Online") has no map to open: it stays plain text, whole, as before.
 * A very long first segment is cut by CSS (`truncate`) inside `max-w-full`.
 */
export const EventPlaceChip: React.FC<EventPlaceChipProps> = ({ place, keywords, className, labels, coordinate }) => {
  const viewer = useViewerCoordinate();
  const locale = useScopedLocale();
  const full = (place ?? '').replace(/\s+/g, ' ').trim();
  if (full === '') return null;
  const pin = <MapPin className="h-3 w-3 shrink-0 text-red-600 dark:text-red-400" aria-hidden="true" />;
  // Owner request 2026-12-24: "[pin] name • 2,4 km". The name is the part that is cut; the distance never is. Shown only when both coordinates are known.
  const distance = formatPlaceDistance(locale, viewer, coordinate);
  const distanceParts = distance ? (
    <>
      <span aria-hidden="true" className="shrink-0">
        •
      </span>
      <span data-place-distance className="shrink-0 whitespace-nowrap">
        {distance}
      </span>
    </>
  ) : null;

  if (isOnlineOnlyPlace(full, keywords)) {
    return (
      <span className={className}>
        {pin}
        <span className="truncate">{full}</span>
      </span>
    );
  }

  const short = shortenPlaceLabel(full);
  // The name reads as the full address: the visible short text, then the rest of the text (or, when the short form is not a prefix, the whole text again).
  const rest = full.startsWith(short) ? full.slice(short.length) : `, ${full}`;
  const fromYou = distance && labels.distanceFromYouLabel ? `${labels.distanceFromYouLabel}` : '';
  // The distance is visible text, so it comes right after the name in the accessible name too (WCAG 2.5.3), then "from your location", then the rest of the address.
  const spoken = `${fromYou ? ` ${fromYou}` : ''}${rest}. ${labels.mapTrustLabel}, ${labels.newTabLabel}`;
  return (
    <MapSearchAnchor query={full} className={`${className} ${LINK_CLASS}`}>
      {pin}
      <span className="truncate">{short}</span>
      {distanceParts && (
        <>
          {' '}
          {distanceParts}
        </>
      )}
      {fromYou ? ' ' : null}
      <span className="sr-only">{spoken.trimStart()}</span>
    </MapSearchAnchor>
  );
};
