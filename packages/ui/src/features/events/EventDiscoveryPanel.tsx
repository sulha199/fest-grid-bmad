"use client";

import * as React from 'react';
import { useQueryState, parseAsString, parseAsArrayOf } from 'nuqs';
import { SearchBar } from './SearchBar';
import { FilterHub } from './FilterHub';
import { TemporalFilterToggle } from './TemporalFilterToggle';
import { EventDiscoveryPanelProps } from './EventDiscoveryPanel.types';
import { LogoMark } from '../../core/app-shell/LogoMark';
import { SolidIcon, TABLE_CELLS_LARGE_ICON, GRIP_ICON, LIST_ICON, SLIDERS_ICON, CHEVRON_DOWN_ICON } from './SolidIcon';
import { useScrollNudge } from '../../hooks/useScrollNudge';
import { OVERLAY_MODAL_Z } from '../../core/overlay-z';
import { BUTTON_PRESS_CLASS } from '../../core/ui/button';
import { GridColumnsProvider, type GridColumns } from './GridColumnsContext';
import { DiscoveryResetProvider } from './DiscoveryEmptyState';

export function EventDiscoveryPanel({
  query,
  onSearchSubmit,
  onSearchEnter,
  searchPlaceholder,
  searchClearLabel,
  filterLabels,
  types,
  categories,
  onFilterChange,
  views,
  hideViewSwitcher = false,
  pageHeading,
  className = '',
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
  aiComingSoonMessage,
  aiComingSoonCloseLabel,
  showFiltersLabel,
  headerLabels,
  temporalFilter,
  onTemporalFilterChange,
  temporalFilterLabels,
}: EventDiscoveryPanelProps) {
  const [activeView, setActiveView] = useQueryState(
    'view',
    parseAsString.withDefault(views[0]?.id || '')
  );

  // If activeView does not match any views[].id, fall back to views[0].id
  const viewExists = !hideViewSwitcher && views.some((v) => v.id === activeView);
  const currentViewId = viewExists ? activeView : (views[0]?.id || '');
  const activeContent = views.find((v) => v.id === currentViewId)?.content ?? null;

  const [columnsParam, setColumnsParam] = useQueryState('cols', parseAsString.withDefault('2'));
  const columns: GridColumns = columnsParam === '1' ? 1 : 2;
  const [drawerOpen, setDrawerOpen] = React.useState(false);
  // Same query keys as `FilterHub` (the URL is the single source of truth), read here for the active-filter badge and the Reset button.
  const [selectedTypes, setSelectedTypes] = useQueryState('types', parseAsArrayOf(parseAsString).withDefault([]));
  const [selectedCategories, setSelectedCategories] = useQueryState('categories', parseAsArrayOf(parseAsString).withDefault([]));
  const nearbyActive = selectedValue !== null && selectedValue !== undefined && selectedValue !== 'off';
  // The time toggle is part of the drawer only on the card view (the calendar view has its own range control).
  const temporalToggleShown = currentViewId === 'card' && !!temporalFilterLabels && !!onTemporalFilterChange;
  const temporalActive = temporalToggleShown && !!temporalFilter;
  // Owner prototype: the badge counts the kinds of filter in use (category, time, location, search text ...), not their values.
  const activeFilterCount =
    (selectedTypes.length > 0 ? 1 : 0) +
    (selectedCategories.length > 0 ? 1 : 0) +
    (nearbyActive ? 1 : 0) +
    (temporalActive ? 1 : 0) +
    (query.trim() ? 1 : 0) +
    (aiFilterSummary ? 1 : 0);
  const resetFilters = () => {
    setSelectedTypes(null);
    setSelectedCategories(null);
    onSelectLocation('off');
    if (temporalActive) onTemporalFilterChange?.(null);
    onFilterChange?.([], []);
    onSearchSubmit('');
    if (aiFilterSummary) onAIClear?.();
  };
  // Owner prototype: switching the column toggle pops a small toast ("Tampilan 1 Kolom"), nothing else does (a filter change shows none).
  const [toast, setToast] = React.useState<{ id: number; message: string } | null>(null);
  React.useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(null), 2200);
    return () => window.clearTimeout(timer);
  }, [toast]);
  const drawerId = React.useId();
  const headerRef = React.useRef<HTMLDivElement>(null);
  // Owner prototype: the header shifts up a little while scrolling down and settles when scrolling stops (never while the drawer is open).
  useScrollNudge(headerRef, drawerOpen);
  const columnToggleShown = !!(headerLabels?.columnsSwitchToOne && headerLabels?.columnsSwitchToTwo);

  // Neobrutalist header (owner prototype 2026-12-20, frames `grid-mobile-2col` / `grid-filter-drawer-open`): one outlined card
  // with, on a phone or tablet (below `lg`), a logo row; the yellow filter bar that opens the drawer (search box and filters); the column toggle.
  // One grid places the toggle on the logo row below `lg` and at the end of the bar from `lg` up, so there is one toggle in the DOM.
  const columnToggle = columnToggleShown ? (
    <button
      type="button"
      onClick={() => {
        const next: GridColumns = columns === 1 ? 2 : 1;
        setColumnsParam(next === 1 ? '1' : null);
        const message = next === 1 ? headerLabels!.columnsToastOne : headerLabels!.columnsToastTwo;
        if (message) setToast((previous) => ({ id: (previous?.id ?? 0) + 1, message }));
      }}
      aria-label={columns === 1 ? headerLabels!.columnsSwitchToTwo : headerLabels!.columnsSwitchToOne}
      title={columns === 1 ? headerLabels!.columnsSwitchToTwo : headerLabels!.columnsSwitchToOne}
      // 40 px square like the prototype (owner decision 2026-12-21); the invisible `after:` square keeps a 44 px hit area. From `lg` it is the end segment of the bar.
      className={`relative col-start-2 row-start-1 mr-3.5 flex size-10 items-center justify-center self-center justify-self-end rounded-md border-2 border-ink text-sm text-foreground after:absolute after:-inset-0.5 after:content-[''] ${columns === 1 ? 'bg-brand text-brand-foreground' : 'bg-card'} shadow-sm transition-[transform,box-shadow,background-color] motion-reduce:transition-none hover:bg-accent hover:text-accent-foreground active:shadow-pressed motion-safe:active:translate-x-px motion-safe:active:translate-y-px lg:m-0 lg:size-auto lg:min-h-full lg:min-w-11 lg:self-stretch lg:justify-self-stretch lg:rounded-none lg:border-0 lg:border-s-2 lg:shadow-none lg:after:hidden`}
    >
      {/* The icon shows the current mode, as in the prototypes (owner 2026-12-22): on a phone or tablet the list (1 column) or the 2x2 grid (2 columns, frame
          grid-mobile-2col); from `lg` the grip (2 wide columns) or the large 2x2 grid (multi-column, frame desktop sidebar). */}
      <SolidIcon aria-hidden="true" className="lg:hidden" icon={columns === 1 ? LIST_ICON : TABLE_CELLS_LARGE_ICON} />
      <SolidIcon aria-hidden="true" className="hidden lg:block" icon={columns === 1 ? GRIP_ICON : TABLE_CELLS_LARGE_ICON} />
    </button>
  ) : null;

  return (
    <div className={`space-y-8 [overflow-anchor:none] [&_*]:[overflow-anchor:none] ${className}`}>
      <div
        ref={headerRef}
        data-testid="discovery-header"
        className="sticky top-[calc(var(--ambient-banner-h,0px)+0.5rem)] z-10 -mt-2 rounded-lg border-2 border-ink bg-card shadow overflow-hidden will-change-transform motion-safe:transition-transform motion-safe:duration-300 motion-safe:ease-out motion-safe:max-lg:data-[nudged=true]:-translate-y-7"
      >
        <div className="grid grid-cols-[1fr_auto]">
          <div className="col-start-1 row-start-1 flex items-center gap-2.5 px-3.5 py-2.5 lg:hidden">
            {/* The prototype's coral tile (40 px, ink border, hard shadow) around the mark (owner decision 2026-12-21). */}
            <span className="flex size-10 shrink-0 items-center justify-center rounded-md border-2 border-ink bg-secondary shadow-sm">
              <LogoMark className="size-5" />
            </span>
            <span className="text-base font-bold leading-none tracking-tight sm:text-lg">
              Fest<span className="font-light">Daily</span>
            </span>
          </div>
          {columnToggle}
          <button
            type="button"
            onClick={() => setDrawerOpen((open) => !open)}
            aria-expanded={drawerOpen}
            aria-controls={drawerId}
            data-testid="filter-drawer-toggle"
            className={`relative col-span-2 row-start-2 flex w-full items-center justify-between gap-2 border-t-2 border-ink bg-brand px-3.5 py-2 text-start text-brand-foreground transition-colors hover:bg-highlight hover:text-highlight-foreground motion-reduce:transition-none after:absolute after:inset-x-0 after:bottom-0 after:h-11 after:content-[''] lg:min-h-11 lg:after:hidden ${
              columnToggleShown ? 'lg:col-span-1 lg:col-start-1 lg:row-start-1 lg:border-t-0' : 'lg:border-t-0'
            }`}
          >
            <span className="flex min-w-0 items-center gap-2">
              <SolidIcon aria-hidden="true" icon={SLIDERS_ICON} className="shrink-0 text-xs" />
              <span className="text-xs font-bold">{showFiltersLabel || 'Show filters'}</span>
              {headerLabels?.filterBarSummary && (
                <span className="truncate text-xs font-medium text-brand-foreground/80">{headerLabels.filterBarSummary}</span>
              )}
              {activeFilterCount > 0 && (
                <span
                  data-testid="filter-active-badge"
                  className="inline-flex items-center justify-center rounded border border-ink bg-destructive px-1.5 font-mono text-[11px] font-bold leading-tight text-white"
                >
                  {activeFilterCount}
                  {headerLabels?.activeFilters && <span className="sr-only"> {headerLabels.activeFilters(activeFilterCount)}</span>}
                </span>
              )}
            </span>
            <SolidIcon aria-hidden="true" icon={CHEVRON_DOWN_ICON} className={`shrink-0 text-xs transition-transform motion-reduce:transition-none ${drawerOpen ? 'rotate-180' : ''}`} />
          </button>
        </div>

        {/* The drawer stays mounted (toggled with `hidden`) so `aria-controls` always names a real element and the
            search and filter state never resets when it closes. */}
        <div
          id={drawerId}
          hidden={!drawerOpen}
          className="max-h-[calc(100dvh-9rem)] overflow-y-auto border-t-2 border-ink bg-card px-3.5 py-3.5"
        >
          <div className="flex flex-col gap-3">
            <div className="flex items-center gap-2">
              <SearchBar
                query={query}
                onChange={() => {}} // Wired to a no-op internally per AC4
                onSubmit={onSearchSubmit}
                onEnter={onSearchEnter}
                placeholder={searchPlaceholder}
                clearLabel={searchClearLabel}
                className="min-w-0 flex-1"
              />
              {activeFilterCount > 0 && headerLabels?.resetFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  data-testid="filter-reset"
                  // Owner prototype: coral Reset, ink border, hard 2 px shadow, mono uppercase; the invisible band makes the 44 px target.
                  className={`relative shrink-0 whitespace-nowrap rounded-md border-2 border-ink bg-destructive px-3 py-2 font-mono text-xs font-bold uppercase text-white shadow-sm after:absolute after:inset-x-0 after:-inset-y-1 after:content-[''] ${BUTTON_PRESS_CLASS}`}
                >
                  {headerLabels.resetFilters}
                </button>
              )}
            </div>

            <FilterHub
              labels={filterLabels}
              types={types}
              categories={categories}
              onChange={onFilterChange}
              showClear={!headerLabels?.resetFilters}
              leadingControl={
                temporalToggleShown ? (
                  <TemporalFilterToggle
                    value={temporalFilter ?? null}
                    onChange={onTemporalFilterChange!}
                    labels={temporalFilterLabels!}
                  />
                ) : undefined
              }
              isAuthenticated={isAuthenticated}
              onLoginRequest={onLoginRequest}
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
              showAITrigger={showAITrigger}
              onAITriggerClick={onAITriggerClick}
              aiFilterSummary={aiFilterSummary}
              aiCaveatsText={aiCaveatsText}
              onAIClear={onAIClear}
              onAIExpand={onAIExpand}
              aiComingSoonMessage={aiComingSoonMessage}
              aiComingSoonCloseLabel={aiComingSoonCloseLabel}
            />
          </div>
        </div>

        {views.length > 1 && !hideViewSwitcher && (
          <div className="flex border-t-2 border-ink bg-card" role="tablist">
            {views.map((v) => {
              const isActive = v.id === currentViewId;
              return (
                <button
                  key={v.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setActiveView(v.id)}
                  className={`flex min-h-11 flex-1 items-center justify-center gap-2 px-4 py-2 text-sm font-bold transition-colors motion-reduce:transition-none ${
                    isActive ? 'bg-ink text-background' : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground'
                  }`}
                >
                  {v.icon && <span className="w-4 h-4 flex items-center justify-center">{v.icon}</span>}
                  <span>{v.label}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* The toast sits outside the header card: that card has `will-change-transform`, which would make a `fixed` child relative to it. */}
      <div role="status" aria-live="polite" className={`pointer-events-none fixed right-4 top-28 ${OVERLAY_MODAL_Z}`}>
        {toast && (
          <div
            key={toast.id}
            data-testid="grid-columns-toast"
            className="flex items-center gap-2.5 rounded-md border-2 border-ink bg-ink px-4 py-2.5 text-xs font-bold text-background shadow-sm motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-top-1 motion-safe:duration-200"
          >
            <span aria-hidden="true" className="size-2.5 rounded-full bg-brand" />
            <span>{toast.message}</span>
          </div>
        )}
      </div>

      {pageHeading && <div className="!mt-4 sm:!mt-[26px]">{pageHeading}</div>}

      {/* With a page heading the gap above the list is set here (16 / 20 px, the prototype's): the list's own root can be `display: contents`,
          so the `space-y-8` margin would not reach it and the gap would depend on the view. */}
      {pageHeading ? (
        <div className="!mt-4 sm:!mt-5">
          <DiscoveryResetProvider value={activeFilterCount > 0 ? resetFilters : null}>
            <GridColumnsProvider value={columns}>{activeContent}</GridColumnsProvider>
          </DiscoveryResetProvider>
        </div>
      ) : (
        <DiscoveryResetProvider value={activeFilterCount > 0 ? resetFilters : null}>
          <GridColumnsProvider value={columns}>{activeContent}</GridColumnsProvider>
        </DiscoveryResetProvider>
      )}
    </div>
  );
}
