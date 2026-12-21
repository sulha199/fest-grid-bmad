/**
 * Browser-side entry for the `client-bundle` render of `event-discovery-header-prototype-parity.ts`.
 * Bundled by esbuild (`src/render.ts`), never imported by Node. Mounts the REAL `EventDiscoveryPanel`.
 * The manifest's `beforeScript` sets `window.__EVENT_DISCOVERY_HEADER__` (props that are plain data); callbacks and anything
 * that must be relative to "now" are made here so the state stays true on every day the check runs.
 * The panel keeps its column and view choice in the URL (nuqs), so it is mounted inside the testing adapter. The closed drawer still mounts the search box and
 * the filters, so they get the plain labels and options the unit tests use; none of it is visible in this state.
 */

import React from 'react';
import { createRoot } from 'react-dom/client';
import { NuqsTestingAdapter } from 'nuqs/adapters/testing';
import { EventDiscoveryPanel } from '@festgrid/ui/event-discovery-panel';

export interface EventDiscoveryPanelHarnessInput {
  props: Record<string, unknown>;
}

declare global {
  interface Window {
    __EVENT_DISCOVERY_HEADER__?: EventDiscoveryPanelHarnessInput;
  }
}

const input = window.__EVENT_DISCOVERY_HEADER__;
if (!input) {
  throw new Error('event-discovery-header-entry: window.__EVENT_DISCOVERY_HEADER__ was not set by the manifest beforeScript');
}

const noop = (): void => undefined;
const props = {
  ...input.props,
  onSearchSubmit: noop,
  onSearchEnter: noop,
  onFilterChange: noop,
  onSelectLocation: noop,
  onRadiusChange: noop,
  onTemporalFilterChange: noop,
  filterLabels: {
    typeLabel: 'Tipe',
    categoryLabel: 'Kategori',
    clearLabel: 'Hapus filter',
    locationFilterLabels: {
      filterLabel: 'Terdekat',
      offOptionLabel: 'Semua lokasi',
      currentLocationOptionLabel: 'Lokasi saat ini',
      radiusLabel: 'Radius',
      radiusUnit: (count: number) => `${count} km`,
      detectingLocationLabel: 'Mendeteksi lokasi...',
      permissionDeniedLabel: 'Akses lokasi ditolak.',
      unavailableLabel: 'Lokasi tidak terdeteksi.',
      locationsErrorLabel: 'Gagal memuat lokasi.',
      noSavedLocationsHint: 'Simpan lokasi di Lokasi Saya.',
    },
  },
  types: [{ value: 'MUSIC', label: 'Musik' }],
  categories: [{ value: 'ARTS_AND_CULTURE', label: 'Seni & Budaya' }],
  isAuthenticated: false,
  isLoadingLocations: false,
  locationsError: false,
  savedLocations: [],
  selectedValue: 'off',
  radiusKm: 5,
  isCapturingCurrentLocation: false,
  currentLocationError: null,
  views: [{ id: 'card', label: 'Kartu', content: null }],
} as unknown as Parameters<typeof EventDiscoveryPanel>[0];

createRoot(document.getElementById('root') as HTMLElement).render(React.createElement(NuqsTestingAdapter, null, React.createElement(EventDiscoveryPanel, props)));

const flagWhenMounted = (): void => {
  const root = document.getElementById('root');
  if (root && root.firstElementChild) {
    document.body.setAttribute('data-ready', '');
  } else {
    requestAnimationFrame(flagWhenMounted);
  }
};
flagWhenMounted();
