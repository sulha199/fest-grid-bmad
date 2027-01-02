"use client"

import * as React from 'react';
import { useQueryState, parseAsArrayOf, parseAsString } from 'nuqs';
import { Button } from '../../core/ui/button';
import { Sparkles, X } from 'lucide-react';
import { IconButton } from '../../core/ui/icon-button';
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from '../../core/ui/popover';

import { eventCardCategoryPastelClass } from './EventCardMediaPrimitives';
import { FilterAccordion } from './FilterAccordion';
import { LocationFilterDialog, type LocationFilterDialogLabels } from './LocationFilterDialog';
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
    /** Text of the first chip of each accordion, which clears that choice ("All"). */
    allCategoriesLabel?: string;
    /** Same for the type accordion; defaults to `allCategoriesLabel`. */
    allTypesLabel?: string;
    locationFilterLabels: LocationRadiusFilterProps['labels'];
    /** Texts of the location button and popup (English defaults when omitted). */
    locationDialogLabels?: Partial<LocationFilterDialogLabels>;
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
   * Optional leading control (the Any / Today / Tomorrow / Weekend / Date temporal toggle) rendered in the first row, beside the location
   * button from `sm` up and above it on a phone.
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
  /**
   * Story 11.28: when set, the AI trigger does not call `onAITriggerClick`; it opens a small popover with this text ("coming soon").
   * The caller owns the decision (one constant in apps/web) and the translated text. Omit it and the trigger behaves as before.
   */
  aiComingSoon?: { message: string; closeLabel: string };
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
  onLoginRequest,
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
  aiComingSoon,
  aiClearLabel,
  aiExpandLabel,
}: FilterHubProps) {
  const [isSummaryExpanded, setIsSummaryExpanded] = React.useState(false);
  // Unique per instance: two hubs on one page must not share the popover message id (a11y rule 4).
  const aiComingSoonMessageId = React.useId();
  // Which accordion is open (only one at a time). Declared with the other hooks, above the AI-summary early return.
  const [openFacet, setOpenFacet] = React.useState<'category' | 'type' | null>(null);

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

  const toggleIn = (values: string[], value: string) => (values.includes(value) ? values.filter((v) => v !== value) : [...values, value]);
  const labelsOf = (options: { value: string; label: string }[], values: string[]) =>
    values.map((v) => options.find((o) => o.value === v)?.label ?? v);
  const allCategoriesLabel = labels.allCategoriesLabel ?? 'All';
  const allTypesLabel = labels.allTypesLabel ?? allCategoriesLabel;

  // Owner prototype v3 "Advanced Filter" (frames `grid-filter-drawer-open`, `-category-active`, `-category-expanded`, `-type-expanded`):
  // Category and Type are collapsible facets, only one open at a time. Collapsed they preview the choice ("All" or the chosen labels);
  // open they list every option as wrapping chips. The first chip ("All") clears the facet. A chosen chip is ink with a yellow word.
  // Each chip has an invisible `after:` band that raises its 28 px box to about 40 px without overlapping the next row (the 6 px row gap).
  const chipClass = (selected: boolean) =>
    `relative whitespace-nowrap rounded-md border-2 border-ink px-2.5 py-1 font-mono text-[11px] font-bold transition-colors motion-reduce:transition-none after:absolute after:inset-x-0 after:-inset-y-1.5 after:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
      selected ? 'bg-ink text-brand dark:bg-background' : ''
    }`;
  const idleChip = 'bg-card text-foreground hover:bg-brand hover:text-brand-foreground';
  const renderChips = (
    options: { value: string; label: string }[],
    selectedValues: string[],
    allLabel: string,
    onSelectionChange: (values: string[]) => void,
    pastel: boolean
  ) => (
    <div className="flex flex-wrap gap-1.5">
      <button
        type="button"
        aria-pressed={selectedValues.length === 0}
        onClick={() => onSelectionChange([])}
        className={`${chipClass(selectedValues.length === 0)} ${selectedValues.length === 0 ? '' : idleChip}`}
      >
        {allLabel}
      </button>
      {options.map((option) => {
        const selected = selectedValues.includes(option.value);
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={selected}
            onClick={() => onSelectionChange(toggleIn(selectedValues, option.value))}
            className={`${chipClass(selected)} ${
              selected ? '' : pastel ? `text-pastel-foreground hover:brightness-95 ${eventCardCategoryPastelClass(option.value)}` : idleChip
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
  const renderFacet = (
    key: 'category' | 'type',
    label: string,
    options: { value: string; label: string }[],
    selectedValues: string[],
    allLabel: string,
    onSelectionChange: (values: string[]) => void,
    pastel: boolean
  ) =>
    options.length > 0 && (
      <FilterAccordion
        label={label}
        allLabel={allLabel}
        selectedLabels={labelsOf(options, selectedValues)}
        clearAriaLabel={`${labels.clearLabel} ${label}`}
        onClear={() => onSelectionChange([])}
        open={openFacet === key}
        onOpenChange={(next) => setOpenFacet(next ? key : null)}
      >
        {renderChips(options, selectedValues, allLabel, onSelectionChange, pastel)}
      </FilterAccordion>
    );

  const dialogLabels: LocationFilterDialogLabels = {
    caption: 'Location',
    title: 'Choose event location',
    allHint: 'Everywhere',
    currentHint: 'Uses your device position',
    reset: 'Reset location',
    close: 'Close',
    ...labels.locationDialogLabels,
  };
  // Signed-out visitors get the button too when the page can sign them in (the popup then opens after sign-in).
  const showLocation = isAuthenticated || !!onLoginRequest;
  const showAIRow = showAITrigger || (showClear && hasSelection);

  return (
    <div className={`flex flex-col gap-3 ${className}`}>
      {(leadingControl || showLocation) && (
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
          {leadingControl}
          {showLocation && (
            <LocationFilterDialog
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
              labels={{ ...labels.locationFilterLabels, ...dialogLabels }}
              onLoginRequest={isAuthenticated ? undefined : onLoginRequest}
            />
          )}
        </div>
      )}
      {renderFacet('category', labels.categoryLabel, categories, selectedCategories, allCategoriesLabel, handleCategoryChange, true)}
      {renderFacet('type', labels.typeLabel, types, selectedTypes, allTypesLabel, handleTypeChange, false)}
      {showAIRow && (
        <div className="flex flex-wrap items-center gap-2">
          {showAITrigger && (() => {
            const triggerName = aiTriggerTooltip || labels.aiTriggerTooltip || 'Filter with AI';
            const triggerClassName = "w-10 h-10 text-blue-600 dark:text-blue-400 border-blue-200 dark:border-blue-900 hover:bg-blue-50 dark:hover:bg-blue-950/40 shrink-0";
            if (aiComingSoon) {
              return (
                <Popover>
                  <PopoverTrigger asChild>
                    <Button type="button" variant="outline" size="icon" className={triggerClassName} title={triggerName} aria-label={triggerName}>
                      <Sparkles className="w-4 h-4" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent align="start" aria-label={triggerName} aria-describedby={aiComingSoonMessageId} data-testid="ai-coming-soon-popover" className="flex items-start gap-2 p-3">
                    <p id={aiComingSoonMessageId} className="flex-1 text-sm font-medium break-words">{aiComingSoon.message}</p>
                    <PopoverClose asChild>
                      <IconButton label={aiComingSoon.closeLabel} icon={<X className="w-4 h-4" />} variant="outline" className="shrink-0" />
                    </PopoverClose>
                  </PopoverContent>
                </Popover>
              );
            }
            return (
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={onAITriggerClick}
                className={triggerClassName}
                title={triggerName}
                aria-label={triggerName}
              >
                <Sparkles className="w-4 h-4" />
              </Button>
            );
          })()}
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
      )}
    </div>
  );
}
