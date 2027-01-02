import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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


const baseProps = {
  isAuthenticated: false,
  isLoadingLocations: false,
  locationsError: false,
  savedLocations: [],
  selectedValue: 'off',
  radiusKm: 5,
  isCapturingCurrentLocation: false,
  currentLocationError: null,
  onSelectLocation: vi.fn(),
  onRadiusChange: vi.fn(),
};

const mockTypes = [{ value: 'festival', label: 'Festival' }];
const mockCategories = [{ value: 'music', label: 'Music' }];

describe('FilterHub', () => {
  afterEach(() => {
    cleanup();
    (nuqs as unknown as { __reset: () => void }).__reset();
  });

  it('shows the Category and Type accordions collapsed, each previewing "All", and the location button when signed in', () => {
    render(<FilterHub labels={{ ...defaultLabels, allCategoriesLabel: 'All' }} types={mockTypes} categories={mockCategories} {...baseProps} isAuthenticated />);
    const category = screen.getByRole('button', { name: 'Categories' });
    const type = screen.getByRole('button', { name: 'Types' });
    expect(category).toHaveAttribute('aria-expanded', 'false');
    expect(type).toHaveAttribute('aria-expanded', 'false');
    expect(category).toHaveAccessibleDescription('All');
    expect(type).toHaveAccessibleDescription('All');
    // collapsed: the chips are not in the accessibility tree
    expect(screen.queryByRole('button', { name: 'Music' })).not.toBeInTheDocument();
    // the location trigger shows "All locations"
    expect(screen.getByRole('button', { name: 'All locations' })).toHaveAttribute('aria-haspopup', 'dialog');
  });

  it('shows no location button when signed out', () => {
    render(<FilterHub labels={defaultLabels} types={mockTypes} categories={mockCategories} {...baseProps} />);
    expect(screen.queryByTestId('location-filter-trigger')).not.toBeInTheDocument();
  });

  it('opening one accordion collapses the other', () => {
    render(<FilterHub labels={defaultLabels} types={mockTypes} categories={mockCategories} {...baseProps} />);
    const category = screen.getByRole('button', { name: 'Categories' });
    const type = screen.getByRole('button', { name: 'Types' });
    fireEvent.click(category);
    expect(category).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('button', { name: 'Music' })).toBeVisible();
    fireEvent.click(type);
    expect(type).toHaveAttribute('aria-expanded', 'true');
    expect(category).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByRole('button', { name: 'Festival' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Music' })).not.toBeInTheDocument();
    fireEvent.click(type);
    expect(type).toHaveAttribute('aria-expanded', 'false');
  });

  it('Clear all action also resets nearby selection and other filters', () => {
    const onSelectLocation = vi.fn();
    render(<FilterHub labels={defaultLabels} types={mockTypes} categories={mockCategories} {...baseProps} isAuthenticated selectedValue="current" onSelectLocation={onSelectLocation} />);
    const clearButton = screen.getByRole('button', { name: 'Clear all' });
    fireEvent.click(clearButton);
    expect(onSelectLocation).toHaveBeenCalledWith('off');
  });

  it('previews the chosen labels when collapsed, and the preview x clears that facet without opening it', () => {
    const onChange = vi.fn();
    render(<FilterHub labels={{ ...defaultLabels, allCategoriesLabel: 'All' }} types={mockTypes} categories={[{ value: 'MUSIC', label: 'Music' }, { value: 'ARTS', label: 'Arts' }]} onChange={onChange} {...baseProps} showClear={false} />);
    const category = screen.getByRole('button', { name: 'Categories' });
    fireEvent.click(category);
    fireEvent.click(screen.getByRole('button', { name: 'Music' }));
    fireEvent.click(screen.getByRole('button', { name: 'Arts' }));
    fireEvent.click(category); // collapse
    expect(category).toHaveAttribute('aria-expanded', 'false');
    expect(category).toHaveAccessibleDescription('Music, Arts');
    // the types facet is untouched
    expect(screen.getByRole('button', { name: 'Types' })).toHaveAccessibleDescription('All');
    const clear = screen.getByRole('button', { name: 'Clear all Categories' });
    fireEvent.click(clear);
    expect(onChange).toHaveBeenLastCalledWith([], []);
    expect(category).toHaveAccessibleDescription('All');
    expect(category).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('button', { name: 'Clear all Categories' })).not.toBeInTheDocument();
  });

  it('the header toggle and the preview x are siblings, never one button inside another', () => {
    render(<FilterHub labels={defaultLabels} types={mockTypes} categories={mockCategories} {...baseProps} showClear={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'Categories' }));
    fireEvent.click(screen.getByRole('button', { name: 'Music' }));
    for (const button of screen.getAllByRole('button')) expect(button.querySelector('button, [role="button"]')).toBeNull();
    // the x sits above the stretched toggle layer and has its own 44 px hit square
    expect(screen.getByRole('button', { name: 'Clear all Categories' }).className).toContain('z-[1]');
    expect(screen.getByRole('button', { name: 'Clear all Categories' }).className).toContain('after:-inset-3.5');
  });

  it('shows the options as chips (owner prototype v3): All, then one chip per option; categories in the pastel of the card pill, types plain; multi-select with aria-pressed', () => {
    const onChange = vi.fn();
    render(
      <FilterHub
        labels={{ ...defaultLabels, allCategoriesLabel: 'All' }}
        types={mockTypes}
        categories={[{ value: 'MUSIC', label: 'Music' }, { value: 'ARTS_AND_CULTURE', label: 'Arts' }]}
        onChange={onChange}
        {...baseProps}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Categories' }));
    const all = screen.getByRole('button', { name: 'All' });
    const music = screen.getByRole('button', { name: 'Music' });
    const arts = screen.getByRole('button', { name: 'Arts' });
    expect(all).toHaveAttribute('aria-pressed', 'true');
    // ink with a yellow word in light, the page colour with a yellow word in dark (ink is light there: yellow on it fails contrast)
    expect(all.className).toContain('bg-ink');
    expect(all.className).toContain('text-brand');
    expect(all.className).toContain('dark:bg-background');
    expect(music).toHaveAttribute('aria-pressed', 'false');
    expect(music.className).toContain('bg-pastel-violet');
    expect(arts.className).toContain('bg-pastel-pink');
    expect(music.className).toContain('border-ink');
    // the 28 px chip has an invisible band that reaches about 40 px without overlapping the next row
    expect(music.className).toContain('after:-inset-y-1.5');

    fireEvent.click(music);
    expect(onChange).toHaveBeenLastCalledWith([], ['MUSIC']);
    expect(music).toHaveAttribute('aria-pressed', 'true');
    // a chosen chip is ink with a yellow word instead of its pastel
    expect(music.className).toContain('bg-ink');
    expect(music.className).not.toContain('bg-pastel-violet');
    expect(all).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(arts);
    expect(onChange).toHaveBeenLastCalledWith([], ['MUSIC', 'ARTS_AND_CULTURE']);
    fireEvent.click(music);
    expect(onChange).toHaveBeenLastCalledWith([], ['ARTS_AND_CULTURE']);
    fireEvent.click(all);
    expect(onChange).toHaveBeenLastCalledWith([], []);
    expect(all).toHaveAttribute('aria-pressed', 'true');
  });

  it('type chips are plain card-coloured chips that turn yellow on hover and ink when chosen', () => {
    const onChange = vi.fn();
    render(<FilterHub labels={defaultLabels} types={[{ value: 'festival', label: 'Festival' }, { value: 'concert', label: 'Concert' }]} categories={mockCategories} onChange={onChange} {...baseProps} />);
    fireEvent.click(screen.getByRole('button', { name: 'Types' }));
    const festival = screen.getByRole('button', { name: 'Festival' });
    expect(festival.className).toContain('bg-card');
    expect(festival.className).toContain('hover:bg-brand');
    fireEvent.click(festival);
    expect(onChange).toHaveBeenLastCalledWith(['festival'], []);
    expect(festival.className).toContain('bg-ink');
    expect(screen.getByRole('button', { name: 'Types' })).toHaveAccessibleDescription('Festival');
  });

  it('showClear={false} hides the text link (the discovery panel has its own Reset button)', () => {
    render(<FilterHub labels={defaultLabels} types={mockTypes} categories={mockCategories} showClear={false} {...baseProps} />);
    fireEvent.click(screen.getByRole('button', { name: 'Categories' }));
    fireEvent.click(screen.getByRole('button', { name: 'Music' }));
    expect(screen.queryByRole('button', { name: 'Clear all' })).toBeNull();
  });

  it('puts the time toggle (leadingControl) and the location button in one first row, toggle first', () => {
    render(
      <FilterHub
        labels={defaultLabels}
        types={mockTypes}
        categories={mockCategories}
        leadingControl={<div data-testid="time-toggle" />}
        {...baseProps}
        isAuthenticated
      />
    );
    const toggle = screen.getByTestId('time-toggle');
    const location = screen.getByTestId('location-filter-trigger');
    expect(toggle.parentElement).toBe(location.closest('div.sm\\:w-48')?.parentElement);
    expect(toggle.compareDocumentPosition(location) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(toggle.parentElement?.className).toContain('sm:flex-row');
  });

  it('names the location trigger after the chosen place with its radius, for a saved place and the current position', () => {
    const savedLocations = [
      { id: 'loc-1', name: 'Home', radiusKm: 25 },
      { id: 'loc-2', name: 'Work', radiusKm: 2 },
    ];
    const { rerender } = render(
      <FilterHub labels={defaultLabels} types={mockTypes} categories={mockCategories} {...baseProps} isAuthenticated savedLocations={savedLocations} selectedValue="current" radiusKm={10} />
    );
    expect(screen.getByRole('button', { name: 'Current location · 10 km' })).toBeInTheDocument();
    rerender(
      <FilterHub labels={defaultLabels} types={mockTypes} categories={mockCategories} {...baseProps} isAuthenticated savedLocations={savedLocations} selectedValue="loc-1" radiusKm={25} />
    );
    expect(screen.getByRole('button', { name: 'Home · 25 km' })).toBeInTheDocument();
  });

  it('uses English defaults for the popup texts and takes the given ones', () => {
    const { rerender } = render(<FilterHub labels={defaultLabels} types={mockTypes} categories={mockCategories} {...baseProps} isAuthenticated />);
    expect(screen.getByText('Location')).toBeInTheDocument();
    rerender(
      <FilterHub
        labels={{ ...defaultLabels, locationDialogLabels: { caption: 'Lokasi', title: 'Pilih lokasi acara' } }}
        types={mockTypes}
        categories={mockCategories}
        {...baseProps}
        isAuthenticated
      />
    );
    expect(screen.getByText('Lokasi')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('location-filter-trigger'));
    expect(screen.getByRole('dialog', { name: 'Pilih lokasi acara' })).toBeInTheDocument();
  });

  it('shows the location button to a signed-out visitor only when the page can sign them in', () => {
    const { rerender } = render(<FilterHub labels={defaultLabels} types={mockTypes} categories={mockCategories} {...baseProps} />);
    expect(screen.queryByTestId('location-filter-trigger')).not.toBeInTheDocument();
    rerender(<FilterHub labels={defaultLabels} types={mockTypes} categories={mockCategories} {...baseProps} onLoginRequest={vi.fn().mockResolvedValue(false)} />);
    expect(screen.getByTestId('location-filter-trigger')).toBeInTheDocument();
  });

  it('does not ask a signed-in visitor to sign in', () => {
    const onLoginRequest = vi.fn();
    render(<FilterHub labels={defaultLabels} types={mockTypes} categories={mockCategories} {...baseProps} isAuthenticated onLoginRequest={onLoginRequest} />);
    fireEvent.click(screen.getByTestId('location-filter-trigger'));
    expect(onLoginRequest).not.toHaveBeenCalled();
    expect(screen.getByTestId('location-filter-dialog')).toBeInTheDocument();
  });

  it('keeps its hooks in order when an AI summary appears and goes away (the accordion state survives the summary)', () => {
    const { rerender } = render(<FilterHub labels={defaultLabels} types={mockTypes} categories={mockCategories} {...baseProps} />);
    fireEvent.click(screen.getByRole('button', { name: 'Categories' }));
    rerender(<FilterHub labels={defaultLabels} types={mockTypes} categories={mockCategories} {...baseProps} aiFilterSummary="Jazz this weekend" onAIClear={vi.fn()} />);
    expect(screen.getByText('Jazz this weekend')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Categories' })).not.toBeInTheDocument();
    rerender(<FilterHub labels={defaultLabels} types={mockTypes} categories={mockCategories} {...baseProps} />);
    expect(screen.getByRole('button', { name: 'Categories' })).toHaveAttribute('aria-expanded', 'true');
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

  describe('coming-soon AI trigger (Story 11.28)', () => {
    const renderComingSoon = (onAITriggerClick = vi.fn()) =>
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
          aiComingSoon={{ message: "AI filters are coming soon.", closeLabel: "Close" }}
        />
      );

    it('shows the message on click without calling onAITriggerClick; the trigger keeps its name and is a real, enabled button', () => {
      const onAITriggerClick = vi.fn();
      renderComingSoon(onAITriggerClick);
      const trigger = screen.getByRole('button', { name: 'Filter with AI' });
      expect(trigger).not.toBeDisabled();
      expect(trigger).not.toHaveAttribute('aria-disabled');
      expect(trigger).toHaveAttribute('aria-haspopup', 'dialog');
      expect(trigger).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByText('AI filters are coming soon.')).not.toBeInTheDocument();

      fireEvent.click(trigger);
      expect(screen.getByText('AI filters are coming soon.')).toBeInTheDocument();
      expect(trigger).toHaveAttribute('aria-expanded', 'true');
      expect(screen.getByRole('dialog', { name: 'Filter with AI' })).toBeInTheDocument();
      expect(screen.getByRole('dialog')).toHaveAccessibleDescription('AI filters are coming soon.');
      expect(onAITriggerClick).not.toHaveBeenCalled();
    });

    it('gives each hub instance its own message id (no duplicate id when two hubs are on one page)', () => {
      render(
        <>
          {[1, 2].map((n) => (
            <FilterHub key={n} labels={defaultLabels} types={mockTypes} categories={mockCategories} isAuthenticated={false}
              isLoadingLocations={false} savedLocations={[]} selectedValue="off" radiusKm={5} isCapturingCurrentLocation={false}
              currentLocationError={null} onSelectLocation={vi.fn()} onRadiusChange={vi.fn()} showAITrigger={true}
              onAITriggerClick={vi.fn()} aiComingSoon={{ message: 'AI filters are coming soon.', closeLabel: 'Close' }} />
          ))}
        </>
      );
      const [first, second] = screen.getAllByRole('button', { name: 'Filter with AI' });
      fireEvent.click(first);
      const firstId = screen.getByRole('dialog').getAttribute('aria-describedby');
      expect(firstId).toBeTruthy();
      fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
      fireEvent.click(second);
      const secondId = screen.getByRole('dialog').getAttribute('aria-describedby');
      expect(secondId).toBeTruthy();
      expect(secondId).not.toBe(firstId);
      expect(document.querySelectorAll(`[id="${secondId}"]`)).toHaveLength(1);
    });

    it('clicking outside the popover closes it (AC 8)', async () => {
      renderComingSoon();
      const user = userEvent.setup();
      await user.click(screen.getByRole('button', { name: 'Filter with AI' }));
      expect(screen.getByRole('dialog')).toBeInTheDocument();
      await user.click(document.body);
      await waitFor(() => expect(screen.queryByText('AI filters are coming soon.')).not.toBeInTheDocument());
    });

    it('moves focus into the popover; Escape closes it and returns focus to the trigger', async () => {
      renderComingSoon();
      const trigger = screen.getByRole('button', { name: 'Filter with AI' });
      fireEvent.click(trigger);
      const dialog = screen.getByRole('dialog');
      await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
      fireEvent.keyDown(document.activeElement ?? dialog, { key: 'Escape' });
      await waitFor(() => expect(screen.queryByText('AI filters are coming soon.')).not.toBeInTheDocument());
      expect(trigger).toHaveFocus();
    });

    it('the close button closes it and returns focus to the trigger', async () => {
      renderComingSoon();
      const trigger = screen.getByRole('button', { name: 'Filter with AI' });
      fireEvent.click(trigger);
      fireEvent.click(screen.getByRole('button', { name: 'Close' }));
      await waitFor(() => expect(screen.queryByText('AI filters are coming soon.')).not.toBeInTheDocument());
      expect(trigger).toHaveFocus();
    });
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
