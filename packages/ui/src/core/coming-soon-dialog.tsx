'use client';

import * as React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import { Switch } from './ui/switch';
import { cn } from '../lib/utils';
import { OVERLAY_MODAL_Z } from './overlay-z';
import type { ComingSoonDialogProps } from './coming-soon-dialog.types';

/**
 * The one popup for an announced feature (Story 16.5, AD-74). Built like `ConfirmActionDialog` on
 * `@radix-ui/react-dialog`: focus moves in on open, Tab is trapped, Escape and an overlay click call
 * `onOpenChange(false)`, focus goes back to the element that had it before opening.
 *
 * It shows the server's state (`interested`) and nothing else: while `saving` the switch is disabled and keeps the
 * server value; while `loading` it is disabled, busy and shows no value word. A failed save puts `labels.error` in a
 * live region that is always in the DOM. No data access, no analytics, no `next-intl`.
 */
export function ComingSoonDialog({
  featureId,
  open,
  onOpenChange,
  title,
  description,
  showProBadge = false,
  interested,
  interestStatus,
  onInterestedChange,
  labels,
  className,
}: ComingSoonDialogProps) {
  const switchId = React.useId();
  const hintId = React.useId();
  const openerRef = React.useRef<HTMLElement | null>(null);
  const isLoading = interestStatus === 'loading';
  const isSaving = interestStatus === 'saving';

  // Before Radix moves focus into the content (its own effect), remember who had it.
  React.useLayoutEffect(() => {
    if (open) openerRef.current = document.activeElement as HTMLElement | null;
  }, [open]);

  const hint = isLoading ? '' : interested ? labels.hintOn : labels.hintOff;

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className={`ph-no-capture fixed inset-0 ${OVERLAY_MODAL_Z} bg-black bg-opacity-50`} />
        <Dialog.Content
          data-feature-id={featureId}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            const opener = openerRef.current;
            if (opener && opener.isConnected) opener.focus();
            else document.body.focus();
          }}
          className={cn(
            `ph-no-capture fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 ${OVERLAY_MODAL_Z} w-[calc(100%-2rem)] max-w-md rounded-lg border-2 border-ink bg-card p-6 text-card-foreground shadow-lg`,
            className
          )}
        >
          {showProBadge && <Badge className="mb-3">{labels.proBadge}</Badge>}
          <Dialog.Title className="text-lg font-semibold">{title}</Dialog.Title>
          <Dialog.Description className="mt-2 text-sm text-muted-foreground">{description}</Dialog.Description>

          <div className="mt-4 flex min-h-11 items-center justify-between gap-3 rounded-md border-2 border-ink px-3">
            <label htmlFor={switchId} className="text-sm font-medium">
              {labels.switchLabel}
            </label>
            <div className="flex items-center gap-2">
              {!isLoading && (
                <span aria-hidden="true" className="font-mono text-xs">
                  {interested ? labels.switchOn : labels.switchOff}
                </span>
              )}
              <Switch
                id={switchId}
                checked={isLoading ? false : interested}
                disabled={isLoading || isSaving}
                aria-busy={isLoading || isSaving ? true : undefined}
                aria-describedby={hintId}
                onCheckedChange={onInterestedChange}
              />
            </div>
          </div>
          <p id={hintId} className="mt-2 min-h-5 text-sm text-muted-foreground">
            {hint}
          </p>
          <p role="status" aria-live="polite" className="mt-2 min-h-5 text-sm font-medium text-destructive">
            {interestStatus === 'error' ? labels.error : ''}
          </p>

          <div className="mt-4 flex justify-end">
            <Button variant="outline" className="w-full" onClick={() => onOpenChange(false)}>
              {labels.close}
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export * from './coming-soon-dialog.types';
