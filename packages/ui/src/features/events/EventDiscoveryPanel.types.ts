import { ReactNode } from 'react';
import { FilterHubProps } from './FilterHub.js';
import { LocationRadiusFilterProps } from './LocationRadiusFilter.types.js';
import { TemporalFilterToggleLabels, TemporalFilterValue } from './TemporalFilterToggle.types.js';

export interface EventDiscoveryPanelView {
  id: string;
  label: string;       // new — switcher button text, pre-translated
  icon?: ReactNode;     // new — optional switcher button icon
  content: ReactNode;
}

export interface EventDiscoveryPanelProps extends Omit<FilterHubProps, 'labels' | 'types' | 'categories' | 'onChange'> {
  // Search (SearchBar pass-through)
  query: string;
  onSearchSubmit: (query: string) => void;
  onSearchEnter?: (query: string) => void;
  searchPlaceholder: string;
  searchClearLabel: string;
  // Filter (FilterHub pass-through)
  filterLabels: {
    typeLabel: string;
    categoryLabel: string;
    clearLabel: string;
    locationFilterLabels: LocationRadiusFilterProps['labels'];
    aiTriggerTooltip?: string;
    aiClearLabel?: string;
    aiExpandLabel?: string;
  };
  types: { value: string; label: string }[];
  categories: { value: string; label: string }[];
  onFilterChange?: (types: string[], categories: string[]) => void;
  // View content
  views: EventDiscoveryPanelView[];
  /**
   * Hides the card/calendar tab bar and always shows the first view, ignoring `?view=` (owner decision 2026-12-22: the discovery page drops the
   * calendar toggle for now; its calendar view stays defined so the toggle can come back by removing this prop).
   */
  hideViewSwitcher?: boolean;
  className?: string;
  /** The text of the yellow filter bar ("Show filters"); it opens and closes the drawer with the search box and the filters. */
  showFiltersLabel?: string;
  /** Neobrutalist header (owner prototype 2026-12-20): the grey line after the bar's label, and the names of the column toggle. All optional; the toggle is shown only when both of its names are given. */
  headerLabels?: {
    filterBarSummary?: string;
    /** Name of the toggle while two columns are shown (it switches to one). */
    columnsSwitchToOne?: string;
    /** Name of the toggle while one column is shown (it switches to two). */
    columnsSwitchToTwo?: string;
    /** Toast after the toggle switched to one column (prototype: "Tampilan 1 Kolom"). Without it no toast is shown. */
    columnsToastOne?: string;
    /** Toast after the toggle switched to two columns. */
    columnsToastTwo?: string;
    /** Text of the Reset button beside the search box (shown while a filter is active). */
    resetFilters?: string;
    /** Spoken after the filter bar's label while a filter is active, e.g. "2 filters active"; the coral badge shows the bare number. */
    activeFilters?: (count: number) => string;
  };
  // Temporal filter (Story 0.i5d, AC6) -- card view only. Optional: this story wires it into
  // Discovery's card view, Feed, Favorites and the account page pass these (Story 11.22, through
  // `useTemporalFilter`); widget embeds do not, so the dropdown simply doesn't render for those
  // callers rather than requiring every existing consumer to adopt it.
  temporalFilter?: TemporalFilterValue;
  onTemporalFilterChange?: (value: TemporalFilterValue) => void;
  temporalFilterLabels?: TemporalFilterToggleLabels;
}
