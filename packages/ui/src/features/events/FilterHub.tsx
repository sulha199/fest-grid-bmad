"use client"

import * as React from 'react';
import { useQueryState, parseAsArrayOf, parseAsString } from 'nuqs';
import { MultiSelect } from '../../core/multi-select';
import { Badge } from '../../core/ui/badge';
import { Button } from '../../core/ui/button';
import { X, Sparkles } from 'lucide-react';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '../../core/ui/popover';

import { eventCardCategoryPastelClass } from './EventCardMediaPrimitives';
import { LocationRadiusFilter } from './LocationRadiusFilter';
import { LocationRadiusFilterProps } from './LocationRadiusFilter.types';

/** Fixed character-count heuristic for "is this summary long enough to need truncation" --
 * mirrors this codebase's own existing precedent for the same problem (no real
 * scrollWidth/clientWidth overflow measurement exists anywhere in this repo either --
 * see Dev Notes decision 2). Approximate by design, not pixel-exact. */
const AI_SUMMARY_TRUNCATE_THRESHOLD = 70;

export interface FilterHubProps extends Omit<LocationRadiusFilterProps, 'labels'> {
  labels: {
    typeLabel: string;
    categoryLabel: string;
    clearLabel: string;
    /** Text of the first category chip, which clears the category choice ("All"). */
    allCategoriesLabel?: string;
    locationFilterLabels: LocationRadiusFilterProps['labels'];
    aiTriggerTooltip?: string;
    aiClearLabel?: string;
    aiExpandLabel?: string;
    aiSummaryShowMoreLabel?: string;
    aiSummaryShowLessLabel?: string;
  };
  types: { value: string; label: string }[];
  categories: { value: string; label: string }[];
  onChange?: (types: string[], categories: string[]) => void;
  className?: string;
  /** The "clear all" text link after the controls. The discovery panel has its own Reset button next to the search box and turns this off. Default true. */
  showClear?: boolean;
  /**
   * Optional leading control (the Today/Upcoming/All temporal toggle) rendered inside the same
   * wrapping row as the facet buttons: inline with them from `sm` up, on its own full-width
   * line on mobile.
   */
  leadingControl?: React.ReactNode;
  showAITrigger?: boolean;
  onAITriggerClick?: () => void;
  aiFilterSummary?: string;
  aiCaveatsText?: string;
  onAIClear?: () => void;
  onAIExpand?: () => void;
  aiTriggerTooltip?: string;
  aiClearLabel?: string;
  aiExpandLabel?: string;
}

export function FilterHub({
  labels,
  types,
  categories,
  onChange,
  className = '',
  showClear = true,
  leadingControl,
  isAuthenticated,
  isLoadingLocations,
  locationsError,
  savedLocations,
  selectedValue,
  radiusKm,
  isCapturingCurrentLocation,
  currentLocationError,
  onSelectLocation,
  onRadiusChange,
  isSelectedLocationPending,
  showAITrigger,
  onAITriggerClick,
  aiFilterSummary,
  aiCaveatsText,
  onAIClear,
  onAIExpand,
  aiTriggerTooltip,
  aiClearLabel,
  aiExpandLabel,
}: FilterHubProps) {
  const [isSummaryExpanded, setIsSummaryExpanded] = React.useState(false);

  // A new summary starts collapsed: the expanded state belongs to the summary the user opened,
  // not to every long summary that follows it (Epic 9 review P19).
  React.useEffect(() => {
    setIsSummaryExpanded(false);
  }, [aiFilterSummary]);

  // Hooks stay above the AI-summary early return so their order is identical on every render.
  const [selectedTypes, setSelectedTypes] = useQueryState(
    'types',
    parseAsArrayOf(parseAsString).withDefault([])
  );

  const [selectedCategories, setSelectedCategories] = useQueryState(
    'categories',
    parseAsArrayOf(parseAsString).withDefault([])
  );

  if (aiFilterSummary) {
    const summaryHasMore = aiFilterSummary.length > AI_SUMMARY_TRUNCATE_THRESHOLD;

    return (
      <div className={`flex flex-wrap items-center gap-3 py-1.5 px-3 bg-blue-50 dark:bg-blue-950/30 rounded-lg border border-blue-100 dark:border-blue-900/50 text-sm ${className}`}>
        {leadingControl && <div className="w-full sm:w-auto">{leadingControl}</div>}
        <div className="flex items-center gap-2 text-blue-700 dark:text-blue-300 font-medium mr-auto min-w-0 flex-1">
          <Sparkles className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 animate-pulse" />
          <span className="sr-only">AI Filter active:</span>
          <span
            className={
              !isSummaryExpanded && summaryHasMore
                ? 'leading-tight block truncate min-w-0'
                : 'leading-tight'
            }
          >
            {aiFilterSummary}
          </span>
          {aiCaveatsText && (
            <span className="text-xs text-muted-foreground ml-1 font-normal block mt-0.5">
              ({aiCaveatsText})
            </span>
          )}
          {summaryHasMore && (
            <button
              type="button"
              onClick={() => setIsSummaryExpanded((prev) => !prev)}
              aria-expanded={isSummaryExpanded}
              className="text-blue-600 dark:text-blue-400 hover:underline text-xs font-semibold shrink-0 whitespace-nowrap"
            >
              {isSummaryExpanded
                ? labels.aiSummaryShowLessLabel || 'Show less'
                : labels.aiSummaryShowMoreLabel || 'Show more'}
            </button>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {onAIExpand && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onAIExpand}
              className="text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 hover:bg-blue-100/50 dark:hover:bg-blue-900/30 text-xs font-semibold h-8"
            >
              {aiExpandLabel || labels.aiExpandLabel || 'Edit / Expand'}
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onAIClear}
            className="text-muted-foreground hover:text-foreground hover:bg-muted text-xs font-semibold h-8"
          >
            {aiClearLabel || labels.aiClearLabel || 'Clear'}
          </Button>
        </div>
      </div>
    );
  }


  const handleClear = () => {
    setSelectedTypes(null);
    setSelectedCategories(null);
    onSelectLocation('off');
    if (onChange) onChange([], []);
  };

  const handleTypeChange = (newTypes: string[]) => {
    const val = newTypes.length > 0 ? newTypes : null;
    setSelectedTypes(val);
    if (onChange) onChange(newTypes, selectedCategories);
  };

  const handleCategoryChange = (newCategories: string[]) => {
    const val = newCategories.length > 0 ? newCategories : null;
    setSelectedCategories(val);
    if (onChange) onChange(selectedTypes, newCategories);
  };

  const isNearbyActive = selectedValue !== null && selectedValue !== 'off';
  const hasSelection = selectedTypes.length > 0 || selectedCategories.length > 0 || isNearbyActive;

  let nearbyTriggerText = labels.locationFilterLabels.filterLabel;
  if (isNearbyActive) {
    const locationName =
      selectedValue === 'current'
        ? labels.locationFilterLabels.currentLocationOptionLabel
        : savedLocations.find((l) => l.id === selectedValue)?.name || labels.locationFilterLabels.filterLabel;
    nearbyTriggerText = `${locationName} · ${labels.locationFilterLabels.radiusUnit(radiusKm)}`;
  }

  const renderFacet = (
    label: string,
    options: { value: string; label: string }[],
    selectedValues: string[],
    onChange: (values: string[]) => void
  ) => (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant={selectedValues.length > 0 ? 'default' : 'outline'}
          className={selectedValues.length > 0 ? "pr-1.5 gap-1.5" : ""}
        >
          <span>{label}</span>
          {selectedValues.length > 0 && (
            <span className="flex items-center gap-1">
              <Badge variant="secondary" className="px-1 text-[10px]">{selectedValues.length}</Badge>
              <span
                role="button"
                tabIndex={0}
                onClick={(e) => {
                  e.stopPropagation();
                  onChange([]);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    e.stopPropagation();
                    onChange([]);
                  }
                }}
                className="hover:bg-primary-foreground/20 rounded-full p-0.5 transition-colors text-primary-foreground shrink-0 inline-flex items-center justify-center cursor-pointer"
                aria-label={`${labels.clearLabel} ${label}`}
              >
                <X className="w-3 h-3" />
              </span>
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent>
        <MultiSelect
          facetLabel={label}
          options={options}
          selectedValues={selectedValues}
          onChange={onChange}
          labels={{ clearLabel: labels.clearLabel }}
          hideClearAction
        />
        <button
          type="button"
          onClick={() => onChange([])}
          className="mt-3 text-xs font-medium text-blue-600 transition-colors hover:text-blue-800 dark:text-blue-400 dark:hover:text-blue-300"
        >
          {labels.clearLabel}
        </button>
      </PopoverContent>
    </Popover>
  );

  const toggleCategory = (value: string) =>
    handleCategoryChange(selectedCategories.includes(value) ? selectedCategories.filter((v) => v !== value) : [...selectedCategories, value]);
  const noCategorySelected = selectedCategories.length === 0;
  // Owner prototype (frames `grid-filter-drawer-open` / `grid-filter-category-active`): the categories are always-visible pastel chips, not a popover.
  // The pastel is the one of the card's category pill, so a chip and the pills it filters match. A chosen chip gets an ink ring and grows a little.
  // The invisible `after:` band makes the 44 px touch target the chip's 28 px box does not have.
  // The "All" chip is always ink with a yellow word, like the prototype's; only a category chip rings when chosen (the prototype puts the ring on whatever was pressed last).
  const chipClass = (selected: boolean) =>
    `relative shrink-0 whitespace-nowrap rounded-lg border-2 border-ink px-3 py-1 font-mono text-xs font-bold shadow-sm after:absolute after:inset-x-0 after:-inset-y-2 after:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 motion-reduce:transition-none ${
      selected ? 'z-[1] ring-2 ring-ink motion-safe:scale-105' : ''
    }`;
  const categoryChips = categories.length > 0 && (
    <div role="group" aria-label={labels.categoryLabel} className="w-full">
      <span aria-hidden="true" className="mb-1.5 block font-mono text-[11px] font-bold uppercase text-muted-foreground">{labels.categoryLabel}</span>
      {/* -m / +p of 2 px: room for a chosen chip's ring and growth inside the scroll box without moving the chips from the prototype's positions. */}
      <div
        className="-mx-0.5 -mt-0.5 flex items-center gap-2 overflow-x-auto px-0.5 pb-1 pt-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <button
          type="button"
          aria-pressed={noCategorySelected}
          onClick={() => handleCategoryChange([])}
          // Dark theme: `ink` turns light there, and yellow on it would be unreadable; the prototype's dark twin paints the chip #121212 with the yellow word.
          className={`${chipClass(false)} bg-ink text-brand dark:bg-background`}
        >
          {labels.allCategoriesLabel ?? 'All'}
        </button>
        {categories.map((category) => {
          const selected = selectedCategories.includes(category.value);
          return (
            <button
              key={category.value}
              type="button"
              aria-pressed={selected}
              onClick={() => toggleCategory(category.value)}
              className={`${chipClass(selected)} text-pastel-foreground hover:brightness-95 ${eventCardCategoryPastelClass(category.value)}`}
            >
              {category.label}
            </button>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className={`flex flex-col gap-3 ${className}`}>
      {categoryChips}
      <div className="flex flex-wrap items-center gap-2">
      {leadingControl && <div className="w-full sm:w-auto">{leadingControl}</div>}
      {renderFacet(labels.typeLabel, types, selectedTypes, handleTypeChange)}
      {isAuthenticated && (
        <Popover>
          <PopoverTrigger asChild>
            <Button
              variant={isNearbyActive ? 'default' : 'outline'}
              className={isNearbyActive ? "pr-1.5 gap-1.5" : ""}
            >
              <span>{nearbyTriggerText}</span>
              {isNearbyActive && (
                <span
                  role="button"
                  tabIndex={0}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectLocation('off');
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      e.stopPropagation();
                      onSelectLocation('off');
                    }
                  }}
                  className="hover:bg-primary-foreground/20 rounded-full p-0.5 transition-colors text-primary-foreground shrink-0 inline-flex items-center justify-center ml-1.5 cursor-pointer"
                  aria-label={`${labels.clearLabel} ${labels.locationFilterLabels.filterLabel}`}
                >
                  <X className="w-3 h-3" />
                </span>
              )}
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-80">
            <LocationRadiusFilter
              isAuthenticated={isAuthenticated}
              isLoadingLocations={isLoadingLocations}
              locationsError={locationsError}
              savedLocations={savedLocations}
              selectedValue={selectedValue}
              radiusKm={radiusKm}
              isCapturingCurrentLocation={isCapturingCurrentLocation}
              currentLocationError={currentLocationError}
              onSelectLocation={onSelectLocation}
              onRadiusChange={onRadiusChange}
              isSelectedLocationPending={isSelectedLocationPending}
              labels={labels.locationFilterLabels}
            />
          </PopoverContent>
        </Popover>
      )}
      {showAITrigger && (
        <Button
          type="button"
          variant="outline"
          size="icon"
          onClick={onAITriggerClick}
          className="w-10 h-10 text-blue-600 dark:text-blue-400 border-blue-200 dark:border-blue-900 hover:bg-blue-50 dark:hover:bg-blue-950/40 shrink-0"
          title={aiTriggerTooltip || labels.aiTriggerTooltip || 'Filter with AI'}
          aria-label={aiTriggerTooltip || labels.aiTriggerTooltip || 'Filter with AI'}
        >
          <Sparkles className="w-4 h-4" />
        </Button>
      )}

      {showClear && hasSelection && (
        <button
          type="button"
            onClick={handleClear}
            className="text-sm font-medium text-blue-600 hover:text-blue-800 dark:text-blue-400 dark:hover:text-blue-300 transition-colors"
        >
          {labels.clearLabel}
        </button>
      )}
      </div>
    </div>
  );
}
