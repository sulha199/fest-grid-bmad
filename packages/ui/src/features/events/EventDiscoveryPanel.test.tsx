import { render, screen, cleanup, fireEvent } from '@testing-library/react';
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
      anytime: 'Anytime',
      next7Days: 'Next 7 days',
      today: 'Today',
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

  describe('temporal filter dropdown (Story 11.22, replaces the Story 0.i5d toggle)', () => {
    it('renders the time dropdown trigger (showing the selected label) when currentViewId === "card" (the default)', () => {
      render(<EventDiscoveryPanel {...defaultProps} />);
      openDrawer();
      expect(screen.getByRole('button', { name: 'Anytime' })).toBeInTheDocument();
    });

    it('places the dropdown first in the facet-filter row: own full-width line on mobile, inline from sm up', () => {
      render(<EventDiscoveryPanel {...defaultProps} />);
      openDrawer();
      const trigger = screen.getByRole('button', { name: 'Anytime' });
      const slot = trigger.parentElement as HTMLElement;
      expect(slot).toHaveClass('w-full');
      expect(slot).toHaveClass('sm:w-auto');
      // Same wrapping flex row as the type/category facet buttons, and first in it.
      const row = slot.parentElement as HTMLElement;
      expect(row).toHaveClass('flex-wrap');
      expect(row.firstElementChild).toBe(slot);
      expect(row).toContainElement(screen.getByRole('button', { name: /type/i }));
    });

    it('opens a radio group with the three options and reports a choice', () => {
      const onTemporalFilterChange = vi.fn();
      render(<EventDiscoveryPanel {...defaultProps} onTemporalFilterChange={onTemporalFilterChange} />);
      openDrawer();
      fireEvent.click(screen.getByRole('button', { name: 'Anytime' }));
      expect(screen.getByRole('radiogroup', { name: 'Filter events by time' })).toBeInTheDocument();
      fireEvent.click(screen.getByRole('radio', { name: 'Next 7 days' }));
      expect(onTemporalFilterChange).toHaveBeenCalledWith('NEXT_7_DAYS');
    });

    it('does not render the time dropdown when currentViewId === "calendar"', () => {
      render(<EventDiscoveryPanel {...defaultProps} />);

      fireEvent.click(screen.getByRole('tab', { name: 'Calendar View' }));
      openDrawer();

      expect(screen.queryByRole('button', { name: 'Anytime' })).not.toBeInTheDocument();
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

    it('shows the logo row for the phone only (hidden from md up, where the app shell rail has it)', () => {
      const { container } = render(<EventDiscoveryPanel {...defaultProps} />);
      const logoRow = container.querySelector('.md\\:hidden') as HTMLElement;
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
      expect(bar.className).toContain('md:min-h-11');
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
      expect(toggle.className).toContain('md:min-w-11');
      // A solid icon (not outline): the 2-column glyph, then the list glyph in 1-column mode.
      const icon = toggle.querySelector('svg') as SVGElement;
      expect(icon).toHaveAttribute('fill', 'currentColor');

      fireEvent.click(toggle);
      expect(screen.getByTestId('columns-probe')).toHaveTextContent('1');
      const back = screen.getByRole('button', { name: 'Switch to 2 columns' });
      expect(back).not.toHaveAttribute('aria-pressed');

      fireEvent.click(back);
      expect(screen.getByTestId('columns-probe')).toHaveTextContent('2');
    });
  });
});
