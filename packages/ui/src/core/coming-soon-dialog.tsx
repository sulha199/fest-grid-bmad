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
 * live region that is always in the DOM; a failed read (`loadError`) disables the switch and puts `labels.loadError` there. No data access, no analytics, no `next-intl`.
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
  returnFocusTo,
  className,
}: ComingSoonDialogProps) {
  const switchId = React.useId();
  const hintId = React.useId();
  const openerRef = React.useRef<HTMLElement | null>(null);
  const switchRef = React.useRef<HTMLButtonElement | null>(null);
  const restoreFocusRef = React.useRef(false);
  // While the value is unknown (loading, or the read failed) the switch shows no value and cannot be used.
  const isUnknown = interestStatus === 'loading' || interestStatus === 'loadError';
  const isLoading = interestStatus === 'loading';
  const isSaving = interestStatus === 'saving';

  // Before Radix moves focus into the content (its own effect), remember who had it.
  React.useLayoutEffect(() => {
    if (open) openerRef.current = document.activeElement as HTMLElement | null;
  }, [open]);

  // A disabled button drops focus in the browser: when a save started from the switch ends, focus goes back to it.
  const wasSavingRef = React.useRef(false);
  React.useEffect(() => {
    const savingEnded = wasSavingRef.current && !isSaving;
    wasSavingRef.current = isSaving;
    if (!savingEnded || !restoreFocusRef.current) return;
    restoreFocusRef.current = false;
    const active = document.activeElement;
    if (open && (!active || active === document.body)) switchRef.current?.focus();
  }, [isSaving, open]);

  const hint = isUnknown ? '' : interested ? labels.hintOn : labels.hintOff;

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className={`ph-no-capture fixed inset-0 ${OVERLAY_MODAL_Z} bg-black bg-opacity-50`} />
        <Dialog.Content
          data-feature-id={featureId}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            const opener = [returnFocusTo?.current, openerRef.current].find((el) => el && el.isConnected && el !== document.body);
            if (opener) {
              opener.focus();
              return;
            }
            // The opener is gone: a focusable stable element (the main landmark), the body cannot take focus.
            const main = document.querySelector<HTMLElement>('main');
            if (main) {
              // A `tabindex` added only for this focus is removed again when focus leaves (no stray ring on a later click).
              if (!main.hasAttribute('tabindex')) {
                main.setAttribute('tabindex', '-1');
                main.addEventListener('blur', () => main.removeAttribute('tabindex'), { once: true });
              }
              main.focus();
            } else document.body.focus();
          }}
          className={cn(
            `ph-no-capture fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 ${OVERLAY_MODAL_Z} w-[calc(100%-2rem)] max-w-md max-h-[calc(100dvh-2rem)] overflow-y-auto break-words rounded-lg border-2 border-ink bg-card p-6 text-card-foreground shadow-lg`,
            className
          )}
        >
          {showProBadge && <Badge className="mb-3">{labels.proBadge}</Badge>}
          <Dialog.Title className="text-lg font-semibold">{title}</Dialog.Title>
          <Dialog.Description className="mt-2 text-sm text-muted-foreground">{description}</Dialog.Description>

          <div className="mt-4 flex min-h-11 items-center justify-between gap-3 rounded-md border-2 border-ink px-3">
            <label htmlFor={switchId} className="flex min-h-11 flex-1 cursor-pointer items-center text-sm font-medium">
              {labels.switchLabel}
            </label>
            <div className="flex items-center gap-2">
              {!isUnknown && (
                <span aria-hidden="true" className="font-mono text-xs">
                  {interested ? labels.switchOn : labels.switchOff}
                </span>
              )}
              <Switch
                ref={switchRef}
                id={switchId}
                // An invisible 44 px tall hit area, so the whole row height toggles. An absolute `::after` is measured from the
                // padding box of the Switch: h-6 (24 px) minus border-2 (2 x 2 px) = 20 px, plus 2 x 12 px (-inset-y-3) = 44 px.
                className="relative after:absolute after:inset-x-0 after:-inset-y-3 after:content-['']"
                checked={isUnknown ? false : interested}
                disabled={isUnknown || isSaving}
                aria-busy={isLoading || isSaving ? true : undefined}
                aria-describedby={hintId}
                onCheckedChange={(next) => {
                  restoreFocusRef.current = true;
                  onInterestedChange(next);
                }}
              />
            </div>
          </div>
          <p id={hintId} className="mt-2 min-h-5 text-sm text-muted-foreground">
            {hint}
          </p>
          <p role="status" aria-live="polite" className="mt-2 min-h-5 text-sm font-medium text-destructive dark:text-red-400">
            {interestStatus === 'error' ? labels.error : interestStatus === 'loadError' ? labels.loadError : ''}
          </p>

          <div className="mt-4 flex justify-end">
            <Button variant="outline" className="min-h-11 w-full" onClick={() => onOpenChange(false)}>
              {labels.close}
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export * from './coming-soon-dialog.types';
