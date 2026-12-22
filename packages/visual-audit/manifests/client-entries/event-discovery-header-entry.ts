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
  /** Raw query string for the nuqs testing adapter (the panel keeps `types`, `categories`, `cols`, `view` in the URL), e.g. `categories=MUSIC`. */
  searchParams?: string;
  /** Press the yellow filter bar once after mount, so the drawer (search box and filters) is open like in the prototype's drawer frames. */
  openDrawer?: boolean;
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
  onSearchSubmit: noop,
  onSearchEnter: noop,
  onFilterChange: noop,
  onSelectLocation: noop,
  onRadiusChange: noop,
  onTemporalFilterChange: noop,
  filterLabels: {
    typeLabel: 'Tipe',
    categoryLabel: 'Kategori Acara',
    clearLabel: 'Hapus filter',
    allCategoriesLabel: 'Semua',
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
  // The manifest's own props win over the defaults above (a frame brings its own categories and labels).
  ...input.props,
} as unknown as Parameters<typeof EventDiscoveryPanel>[0];

createRoot(document.getElementById('root') as HTMLElement).render(React.createElement(NuqsTestingAdapter, { searchParams: input.searchParams ?? '', children: React.createElement(EventDiscoveryPanel, props) }));

const flagWhenMounted = (): void => {
  const root = document.getElementById('root');
  if (root && root.firstElementChild) {
    if (input.openDrawer) {
      const toggle = root.querySelector<HTMLButtonElement>('[data-testid="filter-drawer-toggle"]');
      if (toggle && toggle.getAttribute('aria-expanded') !== 'true') {
        toggle.click();
        requestAnimationFrame(flagWhenMounted);
        return;
      }
    }
    document.body.setAttribute('data-ready', '');
  } else {
    requestAnimationFrame(flagWhenMounted);
  }
};
flagWhenMounted();
