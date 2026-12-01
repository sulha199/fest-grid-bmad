import { render, screen, cleanup, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import React from 'react';
import { EventDiscoveryPanel } from './EventDiscoveryPanel';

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
      expect(screen.getByRole('button', { name: 'Anytime' })).toBeInTheDocument();
    });

    it('places the dropdown first in the facet-filter row: own full-width line on mobile, inline from sm up', () => {
      render(<EventDiscoveryPanel {...defaultProps} />);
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
      fireEvent.click(screen.getByRole('button', { name: 'Anytime' }));
      expect(screen.getByRole('radiogroup', { name: 'Filter events by time' })).toBeInTheDocument();
      fireEvent.click(screen.getByRole('radio', { name: 'Next 7 days' }));
      expect(onTemporalFilterChange).toHaveBeenCalledWith('NEXT_7_DAYS');
    });

    it('does not render the time dropdown when currentViewId === "calendar"', () => {
      render(<EventDiscoveryPanel {...defaultProps} />);

      fireEvent.click(screen.getByRole('tab', { name: 'Calendar View' }));

      expect(screen.queryByRole('button', { name: 'Anytime' })).not.toBeInTheDocument();
    });
  });

  describe('scroll collapse behavior', () => {
    let originalScrollY: number;

    beforeEach(() => {
      originalScrollY = window.scrollY;
      vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    });

    afterEach(() => {
      Object.defineProperty(window, 'scrollY', { value: originalScrollY, writable: true });
      vi.restoreAllMocks();
    });

    it('renders normal header when scroll is below threshold', () => {
      Object.defineProperty(window, 'scrollY', { value: 0, writable: true });
      render(<EventDiscoveryPanel {...defaultProps} />);

      // Both states stay mounted (toggled via the `hidden` attribute, not
      // conditional rendering) so `aria-controls` always references a real
      // element -- assert visibility, not DOM presence.
      expect(screen.getByPlaceholderText('Search events...')).toBeVisible();
      expect(screen.queryByRole('button', { name: 'Show filters' })).not.toBeInTheDocument();
    });

    it('renders collapse button when scroll is above threshold', () => {
      Object.defineProperty(window, 'scrollY', { value: 0, writable: true });
      render(<EventDiscoveryPanel {...defaultProps} />);

      act(() => {
        Object.defineProperty(window, 'scrollY', { value: 100, writable: true });
        window.dispatchEvent(new Event('scroll'));
      });

      expect(screen.getByPlaceholderText('Search events...')).not.toBeVisible();
      const expandBtn = screen.getByRole('button', { name: 'Show filters' });
      expect(expandBtn).toBeVisible();
    });

    it('clicking the pill floats the header open in place: no scroll, same scroll position', () => {
      Object.defineProperty(window, 'scrollY', { value: 0, writable: true });
      render(<EventDiscoveryPanel {...defaultProps} />);

      act(() => {
        Object.defineProperty(window, 'scrollY', { value: 400, writable: true });
        window.dispatchEvent(new Event('scroll'));
      });

      const expandBtn = screen.getByRole('button', { name: 'Show filters' });
      expect(expandBtn).toHaveAttribute('aria-expanded', 'false');

      fireEvent.click(expandBtn);

      expect(window.scrollTo).not.toHaveBeenCalled();
      expect(window.scrollY).toBe(400);
      expect(expandBtn).toHaveAttribute('aria-expanded', 'true');
      expect(screen.getByPlaceholderText('Search events...')).toBeVisible();
      // Floating = out of flow, so opening it can't shift the content below.
      const panel = document.getElementById(expandBtn.getAttribute('aria-controls')!)!;
      expect(panel.className).toContain('absolute');
    });

    it('the floating header collapses again on further scroll, on Escape, and on a second pill click', () => {
      Object.defineProperty(window, 'scrollY', { value: 0, writable: true });
      render(<EventDiscoveryPanel {...defaultProps} />);
      const scrollTo = (y: number) =>
        act(() => {
          Object.defineProperty(window, 'scrollY', { value: y, writable: true });
          window.dispatchEvent(new Event('scroll'));
        });
      scrollTo(400);

      fireEvent.click(screen.getByRole('button', { name: 'Show filters' }));
      expect(screen.getByPlaceholderText('Search events...')).toBeVisible();
      scrollTo(520);
      expect(screen.getByPlaceholderText('Search events...')).not.toBeVisible();

      fireEvent.click(screen.getByRole('button', { name: 'Show filters' }));
      expect(screen.getByPlaceholderText('Search events...')).toBeVisible();
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(screen.getByPlaceholderText('Search events...')).not.toBeVisible();

      fireEvent.click(screen.getByRole('button', { name: 'Show filters' }));
      fireEvent.click(screen.getByRole('button', { name: 'Show filters' }));
      expect(screen.getByPlaceholderText('Search events...')).not.toBeVisible();
    });

    it('links the expand button to the header content via aria-controls', () => {
      Object.defineProperty(window, 'scrollY', { value: 0, writable: true });
      render(<EventDiscoveryPanel {...defaultProps} />);

      act(() => {
        Object.defineProperty(window, 'scrollY', { value: 100, writable: true });
        window.dispatchEvent(new Event('scroll'));
      });

      const expandBtn = screen.getByRole('button', { name: 'Show filters' });
      const controlsId = expandBtn.getAttribute('aria-controls');
      expect(controlsId).toBeTruthy();
      expect(document.getElementById(controlsId!)).not.toBeNull();
    });

    it('does not collapse while focus is inside the header', () => {
      Object.defineProperty(window, 'scrollY', { value: 0, writable: true });
      render(<EventDiscoveryPanel {...defaultProps} />);

      const searchInput = screen.getByPlaceholderText('Search events...');
      searchInput.focus();

      act(() => {
        Object.defineProperty(window, 'scrollY', { value: 100, writable: true });
        window.dispatchEvent(new Event('scroll'));
      });

      expect(searchInput).toBeVisible();
      expect(screen.queryByRole('button', { name: 'Show filters' })).not.toBeInTheDocument();
    });

    it('uses the passed showFiltersLabel instead of the English fallback', () => {
      Object.defineProperty(window, 'scrollY', { value: 0, writable: true });
      render(<EventDiscoveryPanel {...defaultProps} showFiltersLabel="Tampilkan filter" />);

      act(() => {
        Object.defineProperty(window, 'scrollY', { value: 100, writable: true });
        window.dispatchEvent(new Event('scroll'));
      });

      expect(screen.getByRole('button', { name: 'Tampilkan filter' })).toBeVisible();
      expect(screen.queryByRole('button', { name: 'Show filters' })).not.toBeInTheDocument();
    });
  });
});
