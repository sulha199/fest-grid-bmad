'use client';

import { useId, useState, type MouseEvent, type RefObject } from 'react';
import { useTranslations } from 'next-intl';
import { Plus } from 'lucide-react';
import { BUTTON_PRESS_CLASS, ScoutFilterRow } from '@festgrid/ui';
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
  /** Where the page puts focus when the control that opened a dialog or started a delete has left the page. */
  headingRef?: RefObject<HTMLHeadingElement | null>;
}

const ACTION_CLASS = `${BUTTON_PRESS_CLASS} inline-flex min-h-11 items-center justify-center gap-2 rounded-md px-4 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2`;

/**
 * Story 16.10 (AC 4 to 8): the filter rows of the Scout page, with the hide/show button, the desktop slots and the add button. State here is
 * only the hide/show choice (local, not URL, not storage, shown by default). It sends no request and no analytics. `ph-no-capture`.
 */
export function ScoutFilterRows({ status, rows, limit, isDesktop, onEdit, onNew, onCapAdd, onDeleteUnreadable, headingRef }: ScoutFilterRowsProps) {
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
  const proMark = isDesktop ? hasCap : atLimit;
  const addOpensPopup = isDesktop ? hasCap : atLimit;

  return (
    <section aria-labelledby={headingId} className="ph-no-capture mb-6" data-testid="scout-filters">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 id={headingId} ref={headingRef} tabIndex={-1} className="font-mono focus:outline-none text-sm font-bold uppercase tracking-wide">{t('filtersHeading')}</h2>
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

      <div id={listId} hidden={!expanded}>
        {status === 'pending' ? (
          <div role="status" aria-busy="true" aria-label={t('filtersLoadingLabel')} className="space-y-2" data-testid="scout-filters-skeleton">
            <div className="h-16 rounded-lg border-2 border-ink bg-muted motion-safe:animate-pulse" />
            <div className="h-16 rounded-lg border-2 border-ink bg-muted motion-safe:animate-pulse" />
          </div>
        ) : (
          // With no row and no slot (a phone with no filter) there is no list at all: an empty `<ul>` is read as an empty list.
          (rows.length > 0 || emptySlots > 0) && (
          <ul className="space-y-3">
            {rows.map((row, index) => (
              <li key={row.kind === 'filter' ? row.filter.id : row.id}>
                {row.kind === 'filter' ? (
                  <ScoutFilterRow
                    number={row.number}
                    title={row.title}
                    detail={row.detail}
                    problem={row.problem}
                    showOr={index > 0}
                    onEdit={(event) => onEdit(event, row.filter, row.number)}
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
                    onDelete={(event) => onDeleteUnreadable(event, row.id, row.number)}
                    labels={{ edit: '', or: t('rowOr'), delete: t('unreadableDeleteLabel', { number: row.number }) }}
                  />
                )}
              </li>
            ))}
            {Array.from({ length: emptySlots }).map((_, index) => (
              <li key={`slot-${index}`}>
                <button
                  type="button"
                  onClick={onNew}
                  className="ph-no-capture flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border-2 border-dashed border-ink bg-card px-3 py-3 text-sm font-semibold text-card-foreground hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                >
                  <Plus aria-hidden="true" className="h-4 w-4" />
                  {t('slotEmpty')}
                </button>
              </li>
            ))}
          </ul>
          )
        )}
      </div>

      {loaded && (
        <div className="mt-3">
          <button
            type="button"
            onClick={addOpensPopup ? onCapAdd : onNew}
            className={`${ACTION_CLASS} w-full bg-brand text-brand-foreground hover:bg-highlight hover:text-highlight-foreground sm:w-auto`}
          >
            <Plus aria-hidden="true" className="h-4 w-4" />
            <span>{t('addFilter')}</span>
            {proMark && (
              <>
              {' '}
              <span className="rounded border-2 border-ink bg-card px-1.5 font-mono text-xs font-bold text-card-foreground">
                {tComingSoon('proBadge')}
              </span>
              </>
            )}
          </button>
        </div>
      )}
    </section>
  );
}
