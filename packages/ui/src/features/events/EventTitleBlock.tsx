import React from 'react';
import type { EventDetailViewTagOption } from './EventDetailView.types';
import { EventPlaceChip, type EventPlaceChipLabels } from './EventPlaceChip';

export interface EventTitleBlockProps {
  eventName: string;
  /** The event's place name; `null` or empty when unfilled (the line is then omitted). */
  place?: string | null;
  /** The keywords of `place` (tells an online-only place from a venue); the place is a map link only for a venue. */
  placeKeywords?: readonly string[] | null;
  /** Wording of the place link's accessible name (`directionsTrustLine`, `linkOpensNewTabLabel`). */
  placeLabels: EventPlaceChipLabels;
  categories?: EventDetailViewTagOption[];
  types?: EventDetailViewTagOption[];
  onCategoryClick?: (value: string) => void;
  onTypeClick?: (value: string) => void;
  /** Static content under the `<h1>` (the favorite and share row of an ended event). */
  underTitle?: React.ReactNode;
  categoriesAndTypesAriaLabel: string;
}

/** Neobrutalist pills (stage 4, prototype `event-detail-timeline`): ink border, mono 11 px caps; categories pink, types white. */
const TILE = 'rounded-md border-2 border-ink px-2.5 py-1 font-mono text-[11px] font-bold uppercase';
const CATEGORY_TILE = `${TILE} rotate-1 bg-pastel-pink text-pastel-foreground shadow-sm`;
const TYPE_TILE = `${TILE} bg-card text-foreground`;
/** A filter button keeps its look and gets a 44 px hit area from a transparent pseudo-element (WCAG 2.5.8 and the project's 44 px standard). */
const TILE_BUTTON = `relative inline-block transition-[transform,box-shadow,background-color] hover:bg-brand hover:text-pastel-foreground motion-safe:hover:-translate-y-px after:absolute after:-inset-x-1 after:-inset-y-[9px] after:content-['']`;

/**
 * Story 11.25 (PB2), reordered by the owner on 2026-12-21 to follow the prototype: the badge row (category and type tiles, then the place as a white ink-bordered chip with a pin, which replaces the plain-text place of owner request Z7 of 2026-12-17), the title and the under-title slot.
 * Presentation only. The registration status chip is Story 12.5a and joins the place line then.
 */
export const EventTitleBlock: React.FC<EventTitleBlockProps> = ({
  eventName,
  place,
  placeKeywords,
  placeLabels,
  categories,
  types,
  onCategoryClick,
  onTypeClick,
  underTitle,
  categoriesAndTypesAriaLabel,
}) => {
  const hasTags = (categories && categories.length > 0) || (types && types.length > 0);
  const hasPlace = !!place && place.trim() !== '';
  return (
    <header className="flex flex-col gap-3">
      {/* The badge row above the title, as the owner prototype (decision 2026-12-21): category and type tiles, then the place as a white ink-bordered chip. The registration status chip (Epic 12) joins this row. */}
      {(hasTags || hasPlace) && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-3">
          {hasTags && (
            <ul className="flex flex-wrap items-center gap-x-2 gap-y-3" aria-label={categoriesAndTypesAriaLabel}>
              {categories?.map((category, idx) => (
                <li key={`cat-${idx}`}>
                  {onCategoryClick ? (
                    <button type="button" onClick={() => onCategoryClick(category.value)} className={`${CATEGORY_TILE} ${TILE_BUTTON}`}>
                      {category.label}
                    </button>
                  ) : (
                    <span className={`${CATEGORY_TILE} inline-block`}>{category.label}</span>
                  )}
                </li>
              ))}
              {types?.map((type, idx) => (
                <li key={`type-${idx}`}>
                  {onTypeClick ? (
                    <button type="button" onClick={() => onTypeClick(type.value)} className={`${TYPE_TILE} ${TILE_BUTTON}`}>
                      {type.label}
                    </button>
                  ) : (
                    <span className={`${TYPE_TILE} inline-block`}>{type.label}</span>
                  )}
                </li>
              ))}
            </ul>
          )}
          <EventPlaceChip
            place={place}
            keywords={placeKeywords}
            labels={placeLabels}
            className="inline-flex min-w-0 max-w-full items-center gap-1 rounded-md border-2 border-ink bg-card px-2.5 py-1 text-xs font-bold text-foreground"
          />
        </div>
      )}
      <h1 className="text-2xl font-bold tracking-tight leading-snug break-words sm:text-3xl text-foreground">{eventName}</h1>
      {underTitle}
    </header>
  );
};
