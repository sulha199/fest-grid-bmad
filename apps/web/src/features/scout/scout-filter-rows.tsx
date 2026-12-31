'use client';

import { useId, useState, type MouseEvent, type RefObject } from 'react';
import { useTranslations } from 'next-intl';
import { Plus } from 'lucide-react';
import { BUTTON_PRESS_CLASS, ScoutFilterRow, type ScoutBellProps } from '@festgrid/ui';
import type { ScoutFilter } from '@festgrid/shared-types';

/** Moderators have no cap: on desktop the block shows this many slots, and one more empty slot after the last filter (contracts 13.2). */
export const MODERATOR_DESKTOP_SLOTS = 3;

export type ScoutRowModel =
  | { kind: 'filter'; filter: ScoutFilter; number: number; title: string; detail: string; problem: string | null; summary: string }
  | { kind: 'unreadable'; id: string; number: number };

export interface ScoutFilterRowsProps {
  /** `pending` shows a skeleton; the add controls wait for `success`, because `limit === null` means "no cap" only then. */
  status: 'pending' | 'success';
  rows: ScoutRowModel[];
  /** The server's cap; `null` = a moderator (read only once `status` is `success`). */
  limit: number | null;
  isDesktop: boolean;
  onEdit: (event: MouseEvent<HTMLButtonElement>, filter: ScoutFilter, number: number) => void;
  onNew: (event: MouseEvent<HTMLButtonElement>) => void;
  onCapAdd: (event: MouseEvent<HTMLButtonElement>) => void;
  onDeleteUnreadable: (event: MouseEvent<HTMLButtonElement>, id: string, number: number) => void;
  /** Story 16.11: the bell of a saved filter. Absent = no bell on the rows. */
  bellFor?: (filter: ScoutFilter, number: number) => ScoutBellProps;
  /** Where the page puts focus when the control that opened a dialog or started a delete has left the page. The phone heading takes it;
   *  on desktop the header's add button does (`ScoutDesktopAddButton`). */
  headingRef?: RefObject<HTMLElement | null>;
}

const PRO_BADGE_CLASS = 'rounded border-2 border-ink bg-card px-1.5 font-mono text-xs font-bold text-card-foreground';

const ACTION_CLASS = `${BUTTON_PRESS_CLASS} inline-flex min-h-11 items-center justify-center gap-2 rounded-md px-4 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2`;

/**
 * The desktop add button, at the top right beside the page title (AC 5, mockup "Desktop"): dashed, and for a user with a cap it always
 * carries PRO and opens the coming-soon popup (a new filter starts from an empty slot). A moderator has no PRO and opens the editor.
 */
export function ScoutDesktopAddButton({ limit, onNew, onCapAdd, buttonRef }: {
  limit: number | null;
  onNew: (event: MouseEvent<HTMLButtonElement>) => void;
  onCapAdd: (event: MouseEvent<HTMLButtonElement>) => void;
  buttonRef?: RefObject<HTMLButtonElement | null>;
}) {
  const t = useTranslations('ScoutPage');
  const tComingSoon = useTranslations('ComingSoon');
  const hasCap = limit !== null;
  return (
    <button
      ref={buttonRef}
      type="button"
      onClick={hasCap ? onCapAdd : onNew}
      className={`${ACTION_CLASS} ph-no-capture shrink-0 border-2 border-dashed border-ink bg-card text-card-foreground hover:bg-accent hover:text-accent-foreground`}
    >
      <Plus aria-hidden="true" className="h-4 w-4" />
      <span>{t('addFilter')}</span>
      {hasCap && (
        <>
          {' '}
          <span className={PRO_BADGE_CLASS}>{tComingSoon('proBadge')}</span>
        </>
      )}
    </button>
  );
}

/**
 * Story 16.10 (AC 4 to 8): the filter rows of the Scout page, with the hide/show button, the desktop slots and the add button. State here is
 * only the hide/show choice (local, not URL, not storage, shown by default). It sends no request and no analytics (the bell's popup does, through `ComingSoon`). `ph-no-capture`.
 */
export function ScoutFilterRows({ status, rows, limit, isDesktop, onEdit, onNew, onCapAdd, onDeleteUnreadable, bellFor, headingRef }: ScoutFilterRowsProps) {
  const t = useTranslations('ScoutPage');
  const tComingSoon = useTranslations('ComingSoon');
  const [expanded, setExpanded] = useState(true);
  const ids = useId();
  const headingId = `${ids}-heading`;
  const listId = `${ids}-rows`;

  const loaded = status === 'success';
  const isModerator = loaded && limit === null;
  const hasCap = loaded && limit !== null;
  const atLimit = hasCap && rows.length >= (limit as number);
  // Desktop slots: a user with a cap has `limit` slots; a moderator has three and one more empty one after the last filter.
  const emptySlots = !loaded || !isDesktop ? 0 : isModerator ? Math.max(MODERATOR_DESKTOP_SLOTS - rows.length, 1) : Math.max((limit as number) - rows.length, 0);
  // "Or" between two desktop cards sits in the gap; the first card of a later line has it above.
  const orPlacement = (index: number) => (index % 3 === 0 ? 'above' : 'before');

  return (
    <section aria-labelledby={headingId} className="ph-no-capture mb-6" data-testid="scout-filters">
      {/* Desktop has no visible filters header and no hide/show button (mockup "Desktop"); the region keeps its name. */}
      {isDesktop ? (
        <h2 id={headingId} className="sr-only">{t('filtersHeading')}</h2>
      ) : (
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 id={headingId} ref={headingRef as RefObject<HTMLHeadingElement | null>} tabIndex={-1} className="font-mono rounded-sm text-sm font-bold uppercase tracking-wide focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">{t('filtersHeading')}</h2>
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls={listId}
            onClick={() => setExpanded((value) => !value)}
            className="min-h-11 shrink-0 px-2 text-sm font-semibold underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            {t('filtersToggle')}
          </button>
        </div>
      )}

      <div id={listId} hidden={!isDesktop && !expanded}>
        {status === 'pending' ? (
          <div role="status" aria-busy="true" aria-label={t('filtersLoadingLabel')} className={isDesktop ? 'grid grid-cols-3 gap-x-10' : 'space-y-2'} data-testid="scout-filters-skeleton">
            {Array.from({ length: isDesktop ? 3 : 2 }).map((_, index) => (
              <div key={index} className={`${isDesktop ? 'h-28' : 'h-16'} rounded-lg border-2 border-ink bg-muted motion-safe:animate-pulse`} />
            ))}
          </div>
        ) : (
          <ul className={isDesktop ? 'grid grid-cols-3 gap-x-10 gap-y-8' : 'space-y-3'}>
            {rows.map((row, index) => (
              <li key={row.kind === 'filter' ? row.filter.id : row.id}>
                {row.kind === 'filter' ? (
                  <ScoutFilterRow
                    number={row.number}
                    title={row.title}
                    detail={row.detail}
                    problem={row.problem}
                    showOr={index > 0}
                    layout={isDesktop ? 'card' : 'row'}
                    orPlacement={orPlacement(index)}
                    onEdit={(event) => onEdit(event, row.filter, row.number)}
                    bell={bellFor?.(row.filter, row.number)}
                    labels={{ edit: t('rowEdit', { number: row.number, summary: row.summary }), or: t('rowOr') }}
                  />
                ) : (
                  <ScoutFilterRow
                    variant="unreadable"
                    number={row.number}
                    title={t('unreadableTitle')}
                    detail={t('unreadableBody')}
                    problem={null}
                    showOr={index > 0}
                    layout={isDesktop ? 'card' : 'row'}
                    orPlacement={orPlacement(index)}
                    onDelete={(event) => onDeleteUnreadable(event, row.id, row.number)}
                    labels={{ edit: '', or: t('rowOr'), delete: t('unreadableDeleteLabel', { number: row.number }) }}
                  />
                )}
              </li>
            ))}
            {Array.from({ length: emptySlots }).map((_, index) => (
              <li key={`slot-${index}`} className="relative">
                {/* The illustration puts "or" before an empty card too, when something comes before it. */}
                {rows.length + index > 0 && (
                  <p className={`absolute text-center font-mono text-xs font-bold uppercase tracking-wide text-foreground ${orPlacement(rows.length + index) === 'above' ? 'inset-x-0 bottom-full mb-1.5' : 'right-full top-1/2 w-10 -translate-y-1/2'}`} data-scout-filter-or>
                    {t('rowOr')}
                  </p>
                )}
                <button
                  type="button"
                  onClick={onNew}
                  className="ph-no-capture flex h-full min-h-28 w-full flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-ink bg-card px-3 py-3 text-center text-card-foreground hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                >
                  <Plus aria-hidden="true" className="h-4 w-4" />
                  <span className="text-sm font-bold">{t('slotFill', { number: rows.length + index + 1 })}</span>
                  <span className="text-xs">{t('slotHint')}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {loaded && !isDesktop && (
        <div className="mt-3">
          <button
            type="button"
            onClick={atLimit ? onCapAdd : onNew}
            className={`${ACTION_CLASS} w-full bg-brand text-brand-foreground hover:bg-highlight hover:text-highlight-foreground sm:w-auto`}
          >
            <Plus aria-hidden="true" className="h-4 w-4" />
            <span>{t('addFilter')}</span>
            {atLimit && (
              <>
                {' '}
                <span className={PRO_BADGE_CLASS}>{tComingSoon('proBadge')}</span>
              </>
            )}
          </button>
        </div>
      )}
    </section>
  );
}
