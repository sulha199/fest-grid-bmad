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
  /**
   * Story 15.7: told whenever the filter drawer opens or closes (its state is private), so the page can switch the pull-to-refresh gesture off
   * while the drawer is open. Optional: the widget embed and the other pages pass nothing.
   */
  onFilterDrawerOpenChange?: (open: boolean) => void;
  /**
   * The page's `<h1>`, rendered right below the header card and above the results, as in the prototype frames (owner, 2026-12-22: the title
   * sits under the header, not above it). The panel owns the spacing (17 / 26 px under the header, 16 / 20 px above the list); pass the heading
   * element only, with its text styles (`text-lg sm:text-2xl font-bold tracking-tight`).
   */
  pageHeading?: ReactNode;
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
  // Temporal filter (Story 0.i5d, AC6; Story 18.2: Any, Today, Tomorrow, Weekend, Date) -- card view only. Optional: Discovery's
  // card view, Feed, Favorites and the account page pass these (through `useTemporalFilter`); widget embeds do not, so the
  // control simply doesn't render for those
  // callers rather than requiring every existing consumer to adopt it.
  temporalFilter?: TemporalFilterValue;
  onTemporalFilterChange?: (value: TemporalFilterValue) => void;
  temporalFilterLabels?: TemporalFilterToggleLabels;
  /** Story 18.2: the viewer's today (`yyyy-mm-dd`), the `min` of the Date choice; without it the scoped timezone decides. */
  temporalTodayISO?: string;
}
