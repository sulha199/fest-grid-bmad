import { render, screen, cleanup, fireEvent, act, within } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import React from 'react';
import { EventDiscoveryPanel } from './EventDiscoveryPanel';
import { useGridColumns } from './GridColumnsContext';

/** The search box and the filters live in a drawer behind the yellow bar; open it first. */
function openDrawer() {
  fireEvent.click(screen.getByRole('button', { name: /show filters/i }));
}

// Mock nuqs to use React state for testing
// Mock window.matchMedia
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: vi.fn().mockImplementation(query => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })),
});


vi.mock('nuqs', async () => {
  const ReactMock = await vi.importActual<typeof import('react')>('react');
  const store: Record<string, unknown> = {};
  const listeners: Record<string, Set<(value: unknown) => void>> = {};

  return {
    useQueryState: (key: string, options?: { defaultValue?: unknown }) => {
      const defaultValue = options?.defaultValue ?? '';
      if (!(key in store)) {
        store[key] = defaultValue;
      }
      const [state, setState] = ReactMock.useState(store[key]);

      ReactMock.useEffect(() => {
        if (!listeners[key]) listeners[key] = new Set();
        listeners[key].add(setState);
        return () => {
          listeners[key].delete(setState);
        };
      }, [key]);

      const setSharedState = ReactMock.useCallback((val: unknown) => {
        const newValue = typeof val === 'function' ? val(store[key]) : val;
        const resolvedValue = newValue === null ? defaultValue : newValue;
        store[key] = resolvedValue;
        if (listeners[key]) {
          listeners[key].forEach((listener) => listener(resolvedValue));
        }
      }, [key, defaultValue]);

      return [state, setSharedState];
    },
    parseAsString: { withDefault: (val: unknown) => ({ defaultValue: val }) },
    parseAsArrayOf: () => ({ withDefault: (val: unknown) => ({ defaultValue: val }) }),
    // Story 0.i5d: lets each test start from a clean `view` query-state instead of leaking
    // whatever a prior test's tab click left behind (the shared `store` above is module-scoped
    // and otherwise persists across tests in this file).
    __resetStore: () => {
      for (const key of Object.keys(store)) delete store[key];
      for (const key of Object.keys(listeners)) delete listeners[key];
    },
  };
});

describe('EventDiscoveryPanel', () => {
  afterEach(async () => {
    cleanup();
    const nuqsMock = await import('nuqs');
    (nuqsMock as unknown as { __resetStore: () => void }).__resetStore();
  });

  const defaultProps = {
    query: '',
    onSearchSubmit: vi.fn(),
    onSearchEnter: vi.fn(),
    searchPlaceholder: 'Search events...',
    searchClearLabel: 'Clear search',
    filterLabels: {
      typeLabel: 'All Types',
      categoryLabel: 'All Categories',
      clearLabel: 'Clear filters',
      locationFilterLabels: {
        filterLabel: "Nearby",
        offOptionLabel: "All locations",
        currentLocationOptionLabel: "Current location",
        radiusLabel: "Radius",
        radiusUnit: (count: number) => `${count} km`,
        detectingLocationLabel: "Detecting your location...",
        permissionDeniedLabel: "Location access denied — showing all events.",
        unavailableLabel: "Couldn't detect your location — showing all events.",
        locationsErrorLabel: "Couldn't load your saved locations.",
        noSavedLocationsHint: "Save a location in My Locations to filter by a specific place.",
      },
    },
    types: [
      { value: 'MUSIC', label: 'Music' },
      { value: 'ART', label: 'Art' },
    ],
    categories: [
      { value: 'CONCERT', label: 'Concert' },
      { value: 'EXHIBIT', label: 'Exhibit' },
    ],
    onFilterChange: vi.fn(),
    isAuthenticated: true,
    isLoadingLocations: false,
    locationsError: false,
    savedLocations: [],
    selectedValue: 'off',
    radiusKm: 5,
    isCapturingCurrentLocation: false,
    currentLocationError: null,
    onSelectLocation: vi.fn(),
    onRadiusChange: vi.fn(),
    views: [
      { id: 'card', label: 'Card View', content: <div data-testid="card-view">Card View Content</div> },
      { id: 'calendar', label: 'Calendar View', content: <div data-testid="calendar-view">Calendar View Content</div> },
    ],
    temporalFilter: null,
    onTemporalFilterChange: vi.fn(),
    temporalFilterLabels: {
      anytime: 'Any',
      today: 'Today',
      tomorrow: 'Tomorrow',
      weekend: 'Weekend',
      date: 'Date',
      dateInputLabel: 'Pick a date',
      pastDateNotice: 'That date has passed, so all dates are shown.',
      groupLabel: 'Filter events by time',
    },
  };

  it('renders search, filter, and active view content (single-view render / composition)', () => {
    render(<EventDiscoveryPanel {...defaultProps} />);

    expect(screen.getByPlaceholderText('Search events...')).toBeInTheDocument();
    expect(screen.getByText('All Types')).toBeInTheDocument();
    expect(screen.getByText('All Categories')).toBeInTheDocument();
    expect(screen.getByTestId('card-view')).toBeInTheDocument();
    expect(screen.queryByTestId('calendar-view')).not.toBeInTheDocument();
  });

  it('no crash when optional callbacks onSearchEnter or onFilterChange are omitted', () => {
    const propsWithoutCallbacks: Partial<typeof defaultProps> = { ...defaultProps };
    delete propsWithoutCallbacks.onSearchEnter;
    delete propsWithoutCallbacks.onFilterChange;
    
    expect(() => {
      render(<EventDiscoveryPanel {...(propsWithoutCallbacks as typeof defaultProps)} />);
    }).not.toThrow();
  });

  it('DOM order is SearchBar, then FilterHub, then active view content (tab-order assertion)', () => {
    const { container } = render(<EventDiscoveryPanel {...defaultProps} />);

    // Query elements
    const searchBar = container.querySelector('input');
    // FilterHub renders standard text triggers for MultiSelect dropdowns
    const typeFilter = screen.getByText('All Types');
    const activeView = screen.getByTestId('card-view');

    expect(searchBar).toBeInTheDocument();
    expect(typeFilter).toBeInTheDocument();
    expect(activeView).toBeInTheDocument();

    // Verify DOM layout order (which dictates default tab order when tabIndex is not manipulated)
    const allElements = Array.from(container.querySelectorAll('*'));
    const searchIdx = allElements.indexOf(searchBar!);
    const filterIdx = allElements.indexOf(typeFilter);
    const viewIdx = allElements.indexOf(activeView);

    expect(searchIdx).toBeLessThan(filterIdx);
    expect(filterIdx).toBeLessThan(viewIdx);
  });

  it('renders a switcher control when multiple views are provided', () => {
    render(<EventDiscoveryPanel {...defaultProps} />);
    expect(screen.getByRole('tablist')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Card View' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Calendar View' })).toBeInTheDocument();
  });

  it('omits the switcher control when only a single view is provided', () => {
    const singleViewProps = {
      ...defaultProps,
      views: [defaultProps.views[0]],
    };
    render(<EventDiscoveryPanel {...singleViewProps} />);
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Card View' })).not.toBeInTheDocument();
  });

  it('hides the switcher and shows the first view when hideViewSwitcher is set, even if the other view is still defined', () => {
    render(<EventDiscoveryPanel {...defaultProps} hideViewSwitcher />);
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
    expect(screen.queryByRole('tab')).not.toBeInTheDocument();
    expect(screen.getByTestId('card-view')).toBeInTheDocument();
  });

  it('tells the page when the filter drawer opens and closes (Story 15.7), and works without the callback', () => {
    const onOpenChange = vi.fn();
    render(<EventDiscoveryPanel {...defaultProps} onFilterDrawerOpenChange={onOpenChange} />);
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    const toggle = screen.getByTestId('filter-drawer-toggle');
    fireEvent.click(toggle);
    expect(onOpenChange).toHaveBeenLastCalledWith(true);
    fireEvent.click(toggle);
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
  });

  it('renders pageHeading below the header card and above the results', () => {
    render(<EventDiscoveryPanel {...defaultProps} pageHeading={<h1>Discover</h1>} />);
    const header = screen.getByTestId('discovery-header');
    const heading = screen.getByRole('heading', { level: 1, name: 'Discover' });
    const results = screen.getByTestId('card-view');
    expect(header.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(heading.compareDocumentPosition(results) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('updates the active view content when a switcher tab is clicked', async () => {
    render(<EventDiscoveryPanel {...defaultProps} />);
    
    // Default is card view
    expect(screen.getByTestId('card-view')).toBeInTheDocument();
    expect(screen.queryByTestId('calendar-view')).not.toBeInTheDocument();

    const calendarTab = screen.getByRole('tab', { name: 'Calendar View' });
    fireEvent.click(calendarTab);

    expect(screen.queryByTestId('card-view')).not.toBeInTheDocument();
    expect(screen.getByTestId('calendar-view')).toBeInTheDocument();
  });

  describe('temporal filter toggle (owner prototype v3, 2026-12-22; replaces the Story 11.22 dropdown)', () => {
    it('renders the five-way time toggle when currentViewId === "card" (the default), Any checked', () => {
      render(<EventDiscoveryPanel {...defaultProps} />);
      openDrawer();
      const group = screen.getByRole('radiogroup', { name: 'Filter events by time' });
      expect(within(group).getAllByRole('radio').map((r) => r.textContent)).toEqual(['Any', 'Today', 'Tomorrow', 'Weekend', 'Date']);
      expect(within(group).getByRole('radio', { name: 'Any' })).toHaveAttribute('aria-checked', 'true');
    });

    it('puts the toggle first in the drawer\'s filter row, beside the location button from sm up and above the facets', () => {
      render(<EventDiscoveryPanel {...defaultProps} />);
      openDrawer();
      const group = screen.getByRole('radiogroup', { name: 'Filter events by time' });
      const slot = group.parentElement as HTMLElement;
      const row = slot.parentElement as HTMLElement;
      expect(row).toHaveClass('flex-col');
      expect(row).toHaveClass('sm:flex-row');
      expect(row.firstElementChild).toBe(slot);
      const facet = screen.getByRole('button', { name: /type/i });
      expect(slot.compareDocumentPosition(facet) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('reports a choice at once', () => {
      const onTemporalFilterChange = vi.fn();
      render(<EventDiscoveryPanel {...defaultProps} onTemporalFilterChange={onTemporalFilterChange} />);
      openDrawer();
      fireEvent.click(screen.getByRole('radio', { name: 'Tomorrow' }));
      expect(onTemporalFilterChange).toHaveBeenCalledWith('TOMORROW');
    });

    it('does not render the time toggle when currentViewId === "calendar"', () => {
      render(<EventDiscoveryPanel {...defaultProps} />);

      fireEvent.click(screen.getByRole('tab', { name: 'Calendar View' }));
      openDrawer();

      expect(screen.queryByRole('radiogroup', { name: 'Filter events by time' })).not.toBeInTheDocument();
    });

    it('counts a chosen time as one active filter, and Reset puts it back to Any', () => {
      const onTemporalFilterChange = vi.fn();
      render(
        <EventDiscoveryPanel
          {...defaultProps}
          temporalFilter="TODAY"
          onTemporalFilterChange={onTemporalFilterChange}
          headerLabels={{ filterBarSummary: 'x', resetFilters: 'Reset' }}
        />,
      );
      openDrawer();
      expect(screen.getByTestId('filter-active-badge')).toHaveTextContent('1');
      fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
      expect(onTemporalFilterChange).toHaveBeenCalledWith(null);
    });

    it('does not count a time that is hidden (calendar view) and leaves it alone on Reset', () => {
      const onTemporalFilterChange = vi.fn();
      render(
        <EventDiscoveryPanel
          {...defaultProps}
          query="rock"
          temporalFilter="TODAY"
          onTemporalFilterChange={onTemporalFilterChange}
          headerLabels={{ filterBarSummary: 'x', resetFilters: 'Reset' }}
        />,
      );
      fireEvent.click(screen.getByRole('tab', { name: 'Calendar View' }));
      openDrawer();
      expect(screen.getByTestId('filter-active-badge')).toHaveTextContent('1');
      fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
      expect(onTemporalFilterChange).not.toHaveBeenCalled();
    });
  });

  describe('filter bar and drawer (neobrutalist header, owner prototype 2026-12-20)', () => {
    it('shows the yellow filter bar and keeps the search box and filters in a closed drawer', () => {
      render(<EventDiscoveryPanel {...defaultProps} />);
      const bar = screen.getByRole('button', { name: 'Show filters' });
      expect(bar).toHaveAttribute('aria-expanded', 'false');
      expect(bar).toHaveClass('bg-brand');
      // The drawer stays mounted (aria-controls names a real element, state survives a close) but is hidden.
      expect(document.getElementById(bar.getAttribute('aria-controls')!)).not.toBeNull();
      expect(screen.getByPlaceholderText('Search events...')).not.toBeVisible();
    });

    it('draws the open header over the tab bar (AD-33 Overlay-sticky) and keeps the drawer on screen under the ambient banner', () => {
      render(<EventDiscoveryPanel {...defaultProps} />);
      const header = screen.getByTestId('discovery-header');
      const bar = screen.getByRole('button', { name: 'Show filters' });
      const drawer = document.getElementById(bar.getAttribute('aria-controls')!)!;
      expect(header.classList).toContain('z-10');
      expect(header.classList).not.toContain('z-overlay-sticky');
      fireEvent.click(bar);
      expect(header.classList).toContain('z-overlay-sticky');
      expect(header.classList).not.toContain('z-10');
      // jsdom has no layout: this pins the class, the geometry is measured in a browser.
      expect(drawer.className).toContain('max-h-[calc(100dvh-var(--ambient-banner-h,0px)-9rem-env(safe-area-inset-bottom))]');
      fireEvent.click(bar);
      expect(header.classList).toContain('z-10');
    });

    it('opens and closes the drawer with the bar', () => {
      render(<EventDiscoveryPanel {...defaultProps} />);
      const bar = screen.getByRole('button', { name: 'Show filters' });
      fireEvent.click(bar);
      expect(bar).toHaveAttribute('aria-expanded', 'true');
      expect(screen.getByPlaceholderText('Search events...')).toBeVisible();
      fireEvent.click(bar);
      expect(bar).toHaveAttribute('aria-expanded', 'false');
      expect(screen.getByPlaceholderText('Search events...')).not.toBeVisible();
    });

    it('uses the passed showFiltersLabel and shows the summary text when given', () => {
      render(
        <EventDiscoveryPanel
          {...defaultProps}
          showFiltersLabel="Tampilkan filter"
          headerLabels={{ filterBarSummary: 'Cari, jenis, kategori' }}
        />,
      );
      expect(screen.getByRole('button', { name: /Tampilkan filter/ })).toBeVisible();
      expect(screen.queryByRole('button', { name: 'Show filters' })).not.toBeInTheDocument();
      expect(screen.getByText('Cari, jenis, kategori')).toBeVisible();
    });

    it('shows the logo row below lg only (a phone or tablet; from lg the app shell sidebar has it)', () => {
      const { container } = render(<EventDiscoveryPanel {...defaultProps} />);
      const logoRow = container.querySelector('.lg\\:hidden') as HTMLElement;
      expect(logoRow).not.toBeNull();
      expect(logoRow).toHaveTextContent('FestDaily');
    });
  });

  describe('prototype sizes (owner decision 2026-12-21)', () => {
    it('draws the logo in a coral 40 px tile and the filter bar at its own height with a 44 px hit area, both with solid icons', () => {
      const { container } = render(<EventDiscoveryPanel {...defaultProps} />);
      const tile = container.querySelector('[data-testid="discovery-header"] span.bg-secondary') as HTMLElement;
      expect(tile).toHaveClass('size-10', 'border-2', 'border-ink', 'shadow-sm');
      const bar = screen.getByTestId('filter-drawer-toggle');
      expect(bar.className.split(' ')).not.toContain('min-h-11');
      expect(bar.className).toContain("after:h-11");
      expect(bar.className).toContain('lg:min-h-11');
      const icons = bar.querySelectorAll('svg');
      expect(icons).toHaveLength(2);
      icons.forEach((icon) => expect(icon).toHaveAttribute('fill', 'currentColor'));
    });
  });

  describe('column toggle', () => {
    const labels = { columnsSwitchToOne: 'Switch to 1 column', columnsSwitchToTwo: 'Switch to 2 columns' };

    function Probe() {
      return <span data-testid="columns-probe">{useGridColumns()}</span>;
    }

    it('is not rendered unless both names are given', () => {
      render(<EventDiscoveryPanel {...defaultProps} headerLabels={{ columnsSwitchToOne: 'Switch to 1 column' }} />);
      expect(screen.queryByRole('button', { name: /column/i })).not.toBeInTheDocument();
    });

    it('starts with two columns and exposes its state by a changing name, not aria-pressed', () => {
      render(
        <EventDiscoveryPanel
          {...defaultProps}
          headerLabels={labels}
          views={[{ id: 'card', label: 'Card View', content: <Probe /> }]}
        />,
      );
      expect(screen.getByTestId('columns-probe')).toHaveTextContent('2');
      const toggle = screen.getByRole('button', { name: 'Switch to 1 column' });
      expect(toggle).not.toHaveAttribute('aria-pressed');
      // A 40 px square like the owner prototype (decision 2026-12-21), with an invisible `after:` square that keeps the 44 px hit area.
      expect(toggle.className).toContain('size-10');
      expect(toggle.className).toContain("after:-inset-0.5");
      expect(toggle.className).toContain('lg:min-w-11');
      // A solid icon (not outline): the multi-column glyph, then the grip (two wide columns) in wide mode.
      const icon = toggle.querySelector('svg') as SVGElement;
      expect(icon).toHaveAttribute('fill', 'currentColor');
      // Two glyphs, one per layout (phone and tablet / lg and up), each showing the current mode: multi-column is the large 2x2 grid on both.
      const [phoneIcon, desktopIcon] = Array.from(toggle.querySelectorAll('svg'));
      expect(phoneIcon).toHaveClass('lg:hidden');
      expect(desktopIcon).toHaveClass('hidden', 'lg:block');
      const multiPath = phoneIcon.querySelector('path')!.getAttribute('d');
      expect(desktopIcon.querySelector('path')!.getAttribute('d')).toBe(multiPath);

      fireEvent.click(toggle);
      expect(screen.getByTestId('columns-probe')).toHaveTextContent('1');
      // Wide mode: the list on a phone, the grip from lg, both different from the multi-column glyph.
      const [widePhone, wideDesktop] = Array.from(screen.getByRole('button', { name: 'Switch to 2 columns' }).querySelectorAll('svg'));
      expect(widePhone.querySelector('path')!.getAttribute('d')).not.toBe(multiPath);
      expect(wideDesktop.querySelector('path')!.getAttribute('d')).not.toBe(multiPath);
      expect(widePhone.querySelector('path')!.getAttribute('d')).not.toBe(wideDesktop.querySelector('path')!.getAttribute('d'));
      const back = screen.getByRole('button', { name: 'Switch to 2 columns' });
      expect(back).not.toHaveAttribute('aria-pressed');

      fireEvent.click(back);
      expect(screen.getByTestId('columns-probe')).toHaveTextContent('2');
    });
  });
  describe('the filter drawer (owner prototype, frames grid-filter-drawer-open and grid-filter-category-active, 2026-12-22)', () => {
    const headerLabels = {
      filterBarSummary: 'Search and filters',
      resetFilters: 'Reset',
      activeFilters: (count: number) => `${count} filters active`,
    };

    it('shows no badge and no Reset button while no filter is active', () => {
      render(<EventDiscoveryPanel {...defaultProps} headerLabels={headerLabels} />);
      openDrawer();
      expect(screen.queryByTestId('filter-active-badge')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Reset' })).not.toBeInTheDocument();
    });

    it('a search text shows the coral badge "1" (spoken: "1 filters active") and the Reset button, Reset clears the search', () => {
      const onSearchSubmit = vi.fn();
      render(<EventDiscoveryPanel {...defaultProps} query="rock" onSearchSubmit={onSearchSubmit} headerLabels={headerLabels} />);
      const badge = screen.getByTestId('filter-active-badge');
      expect(badge).toHaveTextContent('1');
      expect(badge).toHaveTextContent('1 filters active');
      expect(badge.className).toContain('bg-destructive');
      openDrawer();
      fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
      expect(onSearchSubmit).toHaveBeenCalledWith('');
    });

    it('a category chip counts as one filter, and Reset clears chips, nearby and search together', () => {
      const onFilterChange = vi.fn();
      const onSelectLocation = vi.fn();
      render(
        <EventDiscoveryPanel
          {...defaultProps}
          query="rock"
          onFilterChange={onFilterChange}
          onSelectLocation={onSelectLocation}
          selectedValue="current"
          headerLabels={headerLabels}
        />,
      );
      openDrawer();
      fireEvent.click(screen.getByRole('button', { name: 'All Categories' }));
      fireEvent.click(screen.getByRole('button', { name: 'Concert' }));
      // search + nearby + category = 3 kinds of filter
      expect(screen.getByTestId('filter-active-badge')).toHaveTextContent('3');
      fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
      expect(onSelectLocation).toHaveBeenCalledWith('off');
      expect(onFilterChange).toHaveBeenLastCalledWith([], []);
      expect(screen.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true');
    });

    it('without a Reset label the FilterHub keeps its own clear link', () => {
      render(<EventDiscoveryPanel {...defaultProps} headerLabels={{ filterBarSummary: 'x' }} />);
      openDrawer();
      fireEvent.click(screen.getByRole('button', { name: 'All Categories' }));
      fireEvent.click(screen.getByRole('button', { name: 'Concert' }));
      expect(screen.getByRole('button', { name: 'Clear filters' })).toBeInTheDocument();
    });
  });

  describe('the column toast (owner prototype: only the column toggle pops one)', () => {
    const labels = {
      columnsSwitchToOne: 'Switch to 1 column',
      columnsSwitchToTwo: 'Switch to 2 columns',
      columnsToastOne: '1-column view',
      columnsToastTwo: '2-column view',
    };

    it('switching the toggle shows a status toast with the new mode for 2.2 seconds', () => {
      vi.useFakeTimers();
      try {
        render(<EventDiscoveryPanel {...defaultProps} headerLabels={labels} />);
        expect(screen.queryByTestId('grid-columns-toast')).not.toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Switch to 1 column' }));
        const toast = screen.getByTestId('grid-columns-toast');
        expect(toast).toHaveTextContent('1-column view');
        // announced politely, and outside the transformed header card (a fixed child of it would not be fixed to the viewport)
        const region = toast.closest('[role="status"]') as HTMLElement;
        expect(region).toHaveAttribute('aria-live', 'polite');
        expect(screen.getByTestId('discovery-header').contains(region)).toBe(false);
        expect(toast.className).toContain('bg-ink');
        act(() => { vi.advanceTimersByTime(2100); });
        expect(screen.getByTestId('grid-columns-toast')).toBeInTheDocument();
        act(() => { vi.advanceTimersByTime(200); });
        expect(screen.queryByTestId('grid-columns-toast')).not.toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Switch to 2 columns' }));
        expect(screen.getByTestId('grid-columns-toast')).toHaveTextContent('2-column view');
      } finally {
        vi.useRealTimers();
      }
    });

    it('shows no toast when the toast texts are not given, and none when a filter changes', () => {
      render(<EventDiscoveryPanel {...defaultProps} headerLabels={{ columnsSwitchToOne: 'Switch to 1 column', columnsSwitchToTwo: 'Switch to 2 columns' }} />);
      fireEvent.click(screen.getByRole('button', { name: 'Switch to 1 column' }));
      expect(screen.queryByTestId('grid-columns-toast')).not.toBeInTheDocument();
      openDrawer();
      fireEvent.click(screen.getByRole('button', { name: 'All Categories' }));
      fireEvent.click(screen.getByRole('button', { name: 'Concert' }));
      expect(screen.queryByTestId('grid-columns-toast')).not.toBeInTheDocument();
    });
  });
});
