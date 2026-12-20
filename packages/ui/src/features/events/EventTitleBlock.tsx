import React from 'react';
import { MapPin } from 'lucide-react';
import type { EventDetailViewTagOption } from './EventDetailView.types';

export interface EventTitleBlockProps {
  eventName: string;
  /** The event's place name; `null` or empty when unfilled (the line is then omitted). */
  place?: string | null;
  categories?: EventDetailViewTagOption[];
  types?: EventDetailViewTagOption[];
  onCategoryClick?: (value: string) => void;
  onTypeClick?: (value: string) => void;
  /** Static content under the `<h1>` (the favorite and share row of an ended event). */
  underTitle?: React.ReactNode;
  categoriesAndTypesAriaLabel: string;
}

/** Neobrutalist pills (stage 4, prototype `event-detail-timeline`): ink border, mono 11 px caps; categories pink, types white. */
const TILE = 'rounded-md border-2 border-ink px-2.5 py-1 font-mono text-[11px] font-bold uppercase tracking-wide';
const CATEGORY_TILE = `${TILE} bg-pastel-pink text-pastel-foreground shadow-sm`;
const TYPE_TILE = `${TILE} bg-card text-foreground`;
/** A filter button keeps its look and gets a 44 px hit area from a transparent pseudo-element (WCAG 2.5.8 and the project's 44 px standard). */
const TILE_BUTTON = `relative inline-block transition-[transform,box-shadow,background-color] hover:bg-brand hover:text-pastel-foreground motion-safe:hover:-translate-y-px after:absolute after:-inset-x-1 after:-inset-y-[9px] after:content-['']`;

/**
 * Story 11.25 (PB2): the place as plain text (pin icon and name, no chip, border or background; owner request Z7), the title, the under-title slot and the category and type tiles.
 * Presentation only. The registration status chip is Story 12.5a and joins the place line then.
 */
export const EventTitleBlock: React.FC<EventTitleBlockProps> = ({
  eventName,
  place,
  categories,
  types,
  onCategoryClick,
  onTypeClick,
  underTitle,
  categoriesAndTypesAriaLabel,
}) => {
  const hasTags = (categories && categories.length > 0) || (types && types.length > 0);
  return (
    <header className="flex flex-col gap-3">
      <div className="flex flex-col gap-2.5">
        {place ? (
          <p className="flex min-w-0 items-center gap-1 text-xs font-bold text-foreground">
            <MapPin className="h-3 w-3 shrink-0 text-red-600 dark:text-red-400" aria-hidden="true" />
            <span className="truncate">{place}</span>
          </p>
        ) : null}
        <h1 className="text-2xl font-bold tracking-tight leading-snug break-words sm:text-3xl text-foreground">{eventName}</h1>
      </div>
      {underTitle}
      {hasTags && (
        <ul className="flex flex-wrap gap-x-2 gap-y-3" aria-label={categoriesAndTypesAriaLabel}>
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
    </header>
  );
};
