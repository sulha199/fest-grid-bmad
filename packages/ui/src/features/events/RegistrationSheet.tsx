'use client';

import { ResponsiveSheet } from '../../core/responsive-sheet';
import { RegistrationOptionRow, RegistrationOptionRowSkeleton } from './RegistrationOptionRow';
import type { RegistrationSheetProps } from './RegistrationSheet.types';

const SKELETON_ROWS = [0, 1, 2];

/**
 * Story 12.6 Part A: the sheet of registration options (frames `sheet-*`). Props only: no fetching, no router, no `next-intl`. It sits on the
 * shared `ResponsiveSheet` (yellow header, bottom sheet below `lg`, a 480 px dialog from `lg`). Rows are the caller's, already ordered.
 */
export function RegistrationSheet({ open, onOpenChange, onCloseAutoFocus, loading = false, rows, fromPriceText = null, labels }: RegistrationSheetProps) {
  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={onOpenChange}
      onCloseAutoFocus={onCloseAutoFocus}
      title={labels.registrationSheetTitle}
      description={labels.registrationSheetDescription}
      closeLabel={labels.registrationSheetClose}
      headerTone="brand"
      subtitle={fromPriceText ? <span data-from-price>{fromPriceText}</span> : undefined}
    >
      {loading ? (
        <div role="status" aria-busy="true" aria-label={labels.registrationSheetLoadingLabel} className="flex flex-col gap-3">
          {/* The visible caption of frame `sheet-phone-states`; the container's `aria-label` is the one spoken name. */}
          <p aria-hidden="true" className="font-mono text-xs font-bold uppercase leading-normal tracking-wider text-muted-foreground">
            {labels.registrationSheetLoadingLabel}
          </p>
          <ul className="flex flex-col gap-3">
            {SKELETON_ROWS.map((n) => (
              <RegistrationOptionRowSkeleton key={n} />
            ))}
          </ul>
        </div>
      ) : (
        <ul className="flex flex-col gap-3.5">
          {rows.map((row) => (
            <RegistrationOptionRow key={row.optionId} {...row} />
          ))}
        </ul>
      )}
    </ResponsiveSheet>
  );
}
