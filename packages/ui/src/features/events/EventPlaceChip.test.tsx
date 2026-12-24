import React from 'react';
import { render, screen, cleanup } from '@testing-library/react';
import { describe, it, expect, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { EventPlaceChip } from './EventPlaceChip';
import { ViewerCoordinateProvider } from '../../hooks/useViewerCoordinate';

afterEach(cleanup);

const labels = { mapTrustLabel: 'Opens Google Maps', newTabLabel: 'opens in a new tab' };
const chip = (place: string | null | undefined, keywords?: readonly string[]) =>
  render(<EventPlaceChip place={place} keywords={keywords} labels={labels} className="inline-flex items-center" />);
const FULL = 'Balai Contoh Yogyakarta, Jalan Contoh No. 1, Kecamatan Contoh 55000, Daerah Istimewa Yogyakarta, Indonesia';

describe('EventPlaceChip (owner request 2026-12-23)', () => {
  it('shows the short form (administrative tail and long segments dropped) and searches the map for the full address', () => {
    chip(FULL);
    const link = screen.getByRole('link');
    expect(link.querySelector('span.truncate')).toHaveTextContent(/^Balai Contoh Yogyakarta$/);
    expect(link).toHaveAttribute('href', `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(FULL)}`);
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('the accessible name starts with the visible text (WCAG 2.5.3) and continues with the rest of the address, the Google Maps line and the new-tab line', () => {
    chip(FULL);
    expect(screen.getByRole('link')).toHaveAccessibleName(`${FULL}. Opens Google Maps, opens in a new tab`);
  });

  it('a short form that is not a prefix of the text (leading comma) is followed by the whole text', () => {
    chip(', Gedung A, Jalan Contoh');
    const link = screen.getByRole('link');
    expect(link.querySelector('span.truncate')).toHaveTextContent(/^Gedung A, Jalan Contoh$/);
    expect(link.textContent).toMatch(/^Gedung A, Jalan Contoh.*Jalan Contoh\. Opens Google Maps, opens in a new tab$/);
  });

  it('a brand and its mall stay together in the short text (owner correction 2026-12-23)', () => {
    chip('Kedai Contoh, Plaza Contoh Jogja, Jalan Contoh No. 157, Kota Contoh 55281, Indonesia');
    const link = screen.getByRole('link');
    expect(link.querySelector('span.truncate')).toHaveTextContent(/^Kedai Contoh, Plaza Contoh Jogja$/);
    expect(link.textContent).toMatch(/^Kedai Contoh, Plaza Contoh Jogja, Jalan Contoh No\. 157, Kota Contoh 55281, Indonesia\. Opens Google Maps/);
  });

  it('a place without a comma repeats nothing in the name', () => {
    chip('Balai Contoh');
    expect(screen.getByRole('link')).toHaveAccessibleName('Balai Contoh. Opens Google Maps, opens in a new tab');
  });

  it('the map query is the whole text with its whitespace normalised', () => {
    chip('  Balai   Contoh,\n Jalan Contoh ');
    expect(screen.getByRole('link')).toHaveAttribute('href', `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent('Balai Contoh, Jalan Contoh')}`);
  });

  it('the pin is decorative, the link has a focus ring and a 44 px hit area, and a long first segment is cut by CSS', () => {
    chip('Gedung '.repeat(30).trim());
    const link = screen.getByRole('link');
    expect(link.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    expect(link.className).toContain('focus-visible:ring-2');
    expect(link.className).toContain('after:-inset-y-[9px]');
    expect(link.querySelector('span.truncate')).not.toBeNull();
  });

  it('an online-only place (by text or by keywords) is plain text, whole, no link', () => {
    const { container, rerender } = chip('Zoom Meeting, Online');
    expect(screen.queryByRole('link')).toBeNull();
    expect(container).toHaveTextContent('Zoom Meeting, Online');
    rerender(<EventPlaceChip place="Kanal Contoh" keywords={['YouTube']} labels={labels} className="x" />);
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('renders nothing for a blank, null or undefined place', () => {
    for (const place of ['', '  \n ', null, undefined]) {
      const { container } = chip(place);
      expect(container).toBeEmptyDOMElement();
      cleanup();
    }
  });
});

describe('EventPlaceChip distance (owner request 2026-12-24)', () => {
  const withDistance = { ...labels, distanceFromYouLabel: 'from your location' };
  // About 1.2 km north of the viewer: 0.0108 degrees of latitude.
  const viewer = { latitude: -7.8, longitude: 110.36 };
  const near = { lat: -7.8 + 0.0108, lng: 110.36 };
  const renderChip = (props: Partial<React.ComponentProps<typeof EventPlaceChip>>, coordinate = viewer as typeof viewer | null) =>
    render(
      <ViewerCoordinateProvider coordinate={coordinate}>
        <EventPlaceChip place={FULL} labels={withDistance} className="inline-flex items-center" {...props} />
      </ViewerCoordinateProvider>,
    );

  it('shows "name • 1.2 km" with the distance never cut, and speaks "from your location" right after the visible text', () => {
    renderChip({ coordinate: near });
    const link = screen.getByRole('link');
    expect(link.querySelector('span.truncate')).toHaveTextContent(/^Balai Contoh Yogyakarta$/);
    const distance = link.querySelector('[data-place-distance]') as HTMLElement;
    expect(distance).toHaveTextContent('1.2 km');
    expect(distance).toHaveClass('shrink-0');
    expect(link).toHaveAccessibleName(`Balai Contoh Yogyakarta 1.2 km from your location${FULL.slice('Balai Contoh Yogyakarta'.length)}. Opens Google Maps, opens in a new tab`);
  });

  it('no viewer position, or no place coordinate: exactly as before (no distance, no placeholder)', () => {
    const { unmount } = renderChip({ coordinate: near }, null);
    expect(screen.getByRole('link').querySelector('[data-place-distance]')).toBeNull();
    expect(screen.getByRole('link')).toHaveAccessibleName(`${FULL}. Opens Google Maps, opens in a new tab`);
    unmount();
    renderChip({ coordinate: null });
    expect(screen.getByRole('link').querySelector('[data-place-distance]')).toBeNull();
  });

  it('an online-only place has no distance', () => {
    renderChip({ place: 'Zoom', keywords: ['Zoom'], coordinate: near });
    expect(screen.queryByRole('link')).toBeNull();
    expect(document.querySelector('[data-place-distance]')).toBeNull();
  });
});
