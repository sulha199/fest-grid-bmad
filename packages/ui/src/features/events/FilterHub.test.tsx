import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import { FilterHub } from './FilterHub';
import * as nuqs from 'nuqs';

// Mock nuqs to use React state for testing
vi.mock('nuqs', async () => {
  const ReactMock = await vi.importActual<typeof import('react')>('react');
  const store: Record<string, unknown> = {};
  const listeners: Record<string, Set<(value: unknown) => void>> = {};

  return {
    __reset: () => {
      Object.keys(store).forEach((key) => delete store[key]);
      Object.keys(listeners).forEach((key) => listeners[key].clear());
    },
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
  };
});

const defaultLabels = {
  typeLabel: 'Types',
  categoryLabel: 'Categories',
  clearLabel: 'Clear all',
  locationFilterLabels: {
    filterLabel: 'Nearby',
    offOptionLabel: 'All locations',
    currentLocationOptionLabel: 'Current location',
    radiusLabel: 'Radius',
    radiusUnit: (count: number) => `${count} km`,
    detectingLocationLabel: 'Detecting...',
    permissionDeniedLabel: 'Denied',
    unavailableLabel: 'Unavailable',
    locationsErrorLabel: 'Error',
    noSavedLocationsHint: 'Hint',
  },
};

const mockTypes = [{ value: 'festival', label: 'Festival' }];
const mockCategories = [{ value: 'music', label: 'Music' }];

describe('FilterHub', () => {
  afterEach(() => {
    cleanup();
    (nuqs as unknown as { __reset: () => void }).__reset();
  });

  it('renders pre-existing filters and passes props to LocationRadiusFilter when opened', () => {
    const onSelectLocation = vi.fn();
    const onRadiusChange = vi.fn();

    render(
      <FilterHub
        labels={defaultLabels}
        types={mockTypes}
        categories={mockCategories}
        isAuthenticated={true}
        isLoadingLocations={false}
        locationsError={false}
        savedLocations={[]}
        selectedValue="off"
        radiusKm={5}
        isCapturingCurrentLocation={false}
        currentLocationError={null}
        onSelectLocation={onSelectLocation}
        onRadiusChange={onRadiusChange}
      />
    );

    // Verify types/categories render
    expect(screen.getByText('Types')).toBeInTheDocument();
    expect(screen.getByText('Categories')).toBeInTheDocument();

    // Verify nearby filter trigger renders and is outline variant
    const trigger = screen.getByRole('button', { name: 'Nearby' });
    expect(trigger).toBeInTheDocument();
    expect(trigger).toHaveClass('bg-card'); // outline variant

    // Popover is closed initially, so content is not in the document
    expect(screen.queryByLabelText('Nearby')).not.toBeInTheDocument();

    // Click trigger to open popover
    fireEvent.click(trigger);

    // Verify nearby filter contents render after open
    expect(screen.getByLabelText('Nearby')).toBeInTheDocument();
  });

  it('Clear all action also resets nearby selection and other filters', () => {
    const onSelectLocation = vi.fn();
    const onRadiusChange = vi.fn();

    // Set selectedValue to 'current' to make nearby filter active
    render(
      <FilterHub
        labels={defaultLabels}
        types={mockTypes}
        categories={mockCategories}
        isAuthenticated={true}
        isLoadingLocations={false}
        locationsError={false}
        savedLocations={[]}
        selectedValue="current"
        radiusKm={5}
        isCapturingCurrentLocation={false}
        currentLocationError={null}
        onSelectLocation={onSelectLocation}
        onRadiusChange={onRadiusChange}
      />
    );

    const clearButton = screen.getByRole('button', { name: 'Clear all' });
    expect(clearButton).toBeInTheDocument();

    fireEvent.click(clearButton);

    expect(onSelectLocation).toHaveBeenCalledWith('off');
  });

  it('keeps facet controls closed until opened and shows selection state on the trigger', () => {
    render(
      <FilterHub
        labels={defaultLabels}
        types={mockTypes}
        categories={mockCategories}
        isAuthenticated={false}
        isLoadingLocations={false}
        locationsError={false}
        savedLocations={[]}
        selectedValue="off"
        radiusKm={5}
        isCapturingCurrentLocation={false}
        currentLocationError={null}
        onSelectLocation={vi.fn()}
        onRadiusChange={vi.fn()}
      />
    );

    const typeTrigger = screen.getByRole('button', { name: 'Types' });
    expect(screen.queryByRole('group', { name: 'Types' })).not.toBeInTheDocument();

    fireEvent.click(typeTrigger);
    expect(screen.getByRole('group', { name: 'Types' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Festival' }));

    expect(screen.getByRole('button', { name: /Types\s*1/ })).toBeInTheDocument();
  });

  it('clears only the facet whose popover clear action is used', () => {
    render(
      <FilterHub
        labels={defaultLabels}
        types={mockTypes}
        categories={mockCategories}
        isAuthenticated={false}
        isLoadingLocations={false}
        savedLocations={[]}
        selectedValue="off"
        radiusKm={5}
        isCapturingCurrentLocation={false}
        currentLocationError={null}
        onSelectLocation={vi.fn()}
        onRadiusChange={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Types' }));
    fireEvent.click(screen.getByRole('button', { name: 'Festival' }));
    fireEvent.click(screen.getByRole('button', { name: /Types\s*1/ }));
    fireEvent.click(screen.getAllByRole('button', { name: 'Clear all' })[0]);

    expect(screen.getByRole('button', { name: 'Types' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Categories' })).toBeInTheDocument();
  });

  it('shows the categories as pastel chips (owner prototype, 2026-12-22): All, then one chip per category, multi-select with aria-pressed', () => {
    const onChange = vi.fn();
    render(
      <FilterHub
        labels={{ ...defaultLabels, allCategoriesLabel: 'All' }}
        types={mockTypes}
        categories={[{ value: 'MUSIC', label: 'Music' }, { value: 'ARTS_AND_CULTURE', label: 'Arts' }]}
        onChange={onChange}
        isAuthenticated={false}
        isLoadingLocations={false}
        savedLocations={[]}
        selectedValue="off"
        radiusKm={5}
        isCapturingCurrentLocation={false}
        currentLocationError={null}
        onSelectLocation={vi.fn()}
        onRadiusChange={vi.fn()}
      />
    );
    const group = screen.getByRole('group', { name: 'Categories' });
    const all = within(group).getByRole('button', { name: 'All' });
    const music = within(group).getByRole('button', { name: 'Music' });
    const arts = within(group).getByRole('button', { name: 'Arts' });
    expect(all).toHaveAttribute('aria-pressed', 'true');
    // ink with a yellow word in light, the page colour with a yellow word in dark (ink is light there: yellow on it fails contrast)
    expect(all.className).toContain('bg-ink');
    expect(all.className).toContain('dark:bg-background');
    expect(music).toHaveAttribute('aria-pressed', 'false');
    expect(music.className).toContain('bg-pastel-violet');
    expect(arts.className).toContain('bg-pastel-pink');
    expect(music.className).toContain('border-ink');
    // the 44 px touch target is an invisible band, the chip itself is the prototype's 28 px
    expect(music.className).toContain('after:-inset-y-2');

    fireEvent.click(music);
    expect(onChange).toHaveBeenLastCalledWith([], ['MUSIC']);
    expect(music).toHaveAttribute('aria-pressed', 'true');
    expect(music.className).toContain('ring-2');
    expect(all).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(arts);
    expect(onChange).toHaveBeenLastCalledWith([], ['MUSIC', 'ARTS_AND_CULTURE']);
    fireEvent.click(music);
    expect(onChange).toHaveBeenLastCalledWith([], ['ARTS_AND_CULTURE']);
    fireEvent.click(all);
    expect(onChange).toHaveBeenLastCalledWith([], []);
    expect(all).toHaveAttribute('aria-pressed', 'true');
  });

  it('showClear={false} hides the text link (the discovery panel has its own Reset button)', () => {
    render(
      <FilterHub
        labels={defaultLabels}
        types={mockTypes}
        categories={mockCategories}
        showClear={false}
        isAuthenticated={false}
        isLoadingLocations={false}
        savedLocations={[]}
        selectedValue="off"
        radiusKm={5}
        isCapturingCurrentLocation={false}
        currentLocationError={null}
        onSelectLocation={vi.fn()}
        onRadiusChange={vi.fn()}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Music' }));
    expect(screen.queryByRole('button', { name: 'Clear all' })).toBeNull();
  });

  it('renders the active-selection summary when a location/current-location is selected and variant is default', () => {
    const onSelectLocation = vi.fn();
    const onRadiusChange = vi.fn();
    const savedLocations = [
      { id: 'loc-1', name: 'Home', latitude: 12.34, longitude: 56.78, radius: 1000 },
      { id: 'loc-2', name: 'Work', latitude: 23.45, longitude: 67.89, radius: 2000 },
    ];

    const { rerender } = render(
      <FilterHub
        labels={defaultLabels}
        types={mockTypes}
        categories={mockCategories}
        isAuthenticated={true}
        isLoadingLocations={false}
        locationsError={false}
        savedLocations={savedLocations}
        selectedValue="current"
        radiusKm={10}
        isCapturingCurrentLocation={false}
        currentLocationError={null}
        onSelectLocation={onSelectLocation}
        onRadiusChange={onRadiusChange}
      />
    );

    // Active summary for 'current'
    const currentTrigger = screen.getByRole('button', { name: 'Current location · 10 km' });
    expect(currentTrigger).toBeInTheDocument();
    expect(currentTrigger).toHaveClass('bg-brand'); // default variant when active

    // Rerender with a saved location selected
    rerender(
      <FilterHub
        labels={defaultLabels}
        types={mockTypes}
        categories={mockCategories}
        isAuthenticated={true}
        isLoadingLocations={false}
        locationsError={false}
        savedLocations={savedLocations}
        selectedValue="loc-1"
        radiusKm={25}
        isCapturingCurrentLocation={false}
        currentLocationError={null}
        onSelectLocation={onSelectLocation}
        onRadiusChange={onRadiusChange}
      />
    );

    // Active summary for saved location 'loc-1' ("Home")
    const locationTrigger = screen.getByRole('button', { name: 'Home · 25 km' });
    expect(locationTrigger).toBeInTheDocument();
    expect(locationTrigger).toHaveClass('bg-brand'); // default variant when active
  });
  it('renders the AI trigger button when showAITrigger is true and handles click', () => {
    const onAITriggerClick = vi.fn();
    render(
      <FilterHub
        labels={defaultLabels}
        types={mockTypes}
        categories={mockCategories}
        isAuthenticated={false}
        isLoadingLocations={false}
        savedLocations={[]}
        selectedValue="off"
        radiusKm={5}
        isCapturingCurrentLocation={false}
        currentLocationError={null}
        onSelectLocation={vi.fn()}
        onRadiusChange={vi.fn()}
        showAITrigger={true}
        onAITriggerClick={onAITriggerClick}
      />
    );

    const trigger = screen.getByRole('button', { name: 'Filter with AI' });
    expect(trigger).toBeInTheDocument();
    fireEvent.click(trigger);
    expect(onAITriggerClick).toHaveBeenCalled();
  });

  it('renders the collapsed AI filter summary layout when aiFilterSummary is active', () => {
    const onAIClear = vi.fn();
    const onAIExpand = vi.fn();
    render(
      <FilterHub
        labels={defaultLabels}
        types={mockTypes}
        categories={mockCategories}
        isAuthenticated={false}
        isLoadingLocations={false}
        savedLocations={[]}
        selectedValue="off"
        radiusKm={5}
        isCapturingCurrentLocation={false}
        currentLocationError={null}
        onSelectLocation={vi.fn()}
        onRadiusChange={vi.fn()}
        aiFilterSummary="Events about jazz in Work"
        aiCaveatsText="Missing ticket price"
        onAIClear={onAIClear}
        onAIExpand={onAIExpand}
      />
    );

    expect(screen.getByText('Events about jazz in Work')).toBeInTheDocument();
    expect(screen.getByText('(Missing ticket price)')).toBeInTheDocument();

    const expandBtn = screen.getByRole('button', { name: 'Edit / Expand' });
    const clearBtn = screen.getByRole('button', { name: 'Clear' });

    fireEvent.click(expandBtn);
    expect(onAIExpand).toHaveBeenCalled();

    fireEvent.click(clearBtn);
    expect(onAIClear).toHaveBeenCalled();

    // Short summary (26 chars) must never render a Show more/Show less toggle.
    expect(screen.queryByRole('button', { name: 'Show more' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Show less' })).not.toBeInTheDocument();
  });

  it('truncates a long AI filter summary behind a working Show more/Show less toggle', () => {
    const longSummary =
      'Jazz or blues events in Sleman or Bantul this weekend, excluding workshops and meetups';
    expect(longSummary.length).toBeGreaterThan(70);

    render(
      <FilterHub
        labels={{
          ...defaultLabels,
          aiSummaryShowMoreLabel: 'Show more',
          aiSummaryShowLessLabel: 'Show less',
        }}
        types={mockTypes}
        categories={mockCategories}
        isAuthenticated={false}
        isLoadingLocations={false}
        savedLocations={[]}
        selectedValue="off"
        radiusKm={5}
        isCapturingCurrentLocation={false}
        currentLocationError={null}
        onSelectLocation={vi.fn()}
        onRadiusChange={vi.fn()}
        aiFilterSummary={longSummary}
        onAIClear={vi.fn()}
        onAIExpand={vi.fn()}
      />
    );

    const summarySpan = screen.getByText(longSummary);
    expect(summarySpan).toHaveClass('truncate');

    const toggleBtn = screen.getByRole('button', { name: 'Show more' });
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(toggleBtn);

    const toggledBtn = screen.getByRole('button', { name: 'Show less' });
    expect(toggledBtn).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText(longSummary)).not.toHaveClass('truncate');

    fireEvent.click(toggledBtn);

    const revertedBtn = screen.getByRole('button', { name: 'Show more' });
    expect(revertedBtn).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByText(longSummary)).toHaveClass('truncate');
  });

  it('Epic 9 review P19: a new summary starts collapsed even after the previous long one was expanded', () => {
    const first = 'Jazz or blues events in Sleman or Bantul this weekend, excluding workshops and meetups';
    const second = 'Rock or metal concerts in Yogyakarta this month, excluding anything at a stadium venue';
    const baseProps = {
      labels: { ...defaultLabels, aiSummaryShowMoreLabel: 'Show more', aiSummaryShowLessLabel: 'Show less' },
      types: mockTypes,
      categories: mockCategories,
      isAuthenticated: false,
      isLoadingLocations: false,
      savedLocations: [],
      selectedValue: 'off',
      radiusKm: 5,
      isCapturingCurrentLocation: false,
      currentLocationError: null,
      onSelectLocation: vi.fn(),
      onRadiusChange: vi.fn(),
      onAIClear: vi.fn(),
      onAIExpand: vi.fn(),
    };
    const { rerender } = render(<FilterHub {...baseProps} aiFilterSummary={first} />);
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    expect(screen.getByRole('button', { name: 'Show less' })).toBeInTheDocument();

    rerender(<FilterHub {...baseProps} aiFilterSummary={second} />);

    expect(screen.getByRole('button', { name: 'Show more' })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByText(second)).toHaveClass('truncate');
  });

  it('Epic 9 review D2: renders no Edit / Expand button when the filter cannot be expanded', () => {
    render(
      <FilterHub
        labels={defaultLabels}
        types={mockTypes}
        categories={mockCategories}
        isAuthenticated={false}
        isLoadingLocations={false}
        savedLocations={[]}
        selectedValue="off"
        radiusKm={5}
        isCapturingCurrentLocation={false}
        currentLocationError={null}
        onSelectLocation={vi.fn()}
        onRadiusChange={vi.fn()}
        aiFilterSummary="Festivals or concerts"
        onAIClear={vi.fn()}
      />
    );

    expect(screen.queryByRole('button', { name: 'Edit / Expand' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Clear' })).toBeInTheDocument();
  });

  it('keeps aiCaveatsText visible and unchanged across the Show more/Show less toggle', () => {
    const longSummary =
      'Jazz or blues events in Sleman or Bantul this weekend, excluding workshops and meetups';

    render(
      <FilterHub
        labels={{
          ...defaultLabels,
          aiSummaryShowMoreLabel: 'Show more',
          aiSummaryShowLessLabel: 'Show less',
        }}
        types={mockTypes}
        categories={mockCategories}
        isAuthenticated={false}
        isLoadingLocations={false}
        savedLocations={[]}
        selectedValue="off"
        radiusKm={5}
        isCapturingCurrentLocation={false}
        currentLocationError={null}
        onSelectLocation={vi.fn()}
        onRadiusChange={vi.fn()}
        aiFilterSummary={longSummary}
        aiCaveatsText="Missing ticket price"
        onAIClear={vi.fn()}
        onAIExpand={vi.fn()}
      />
    );

    expect(screen.getByText('(Missing ticket price)')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    expect(screen.getByText('(Missing ticket price)')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Show less' }));
    expect(screen.getByText('(Missing ticket price)')).toBeInTheDocument();
  });

});
