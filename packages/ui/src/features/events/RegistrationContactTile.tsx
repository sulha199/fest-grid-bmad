'use client';

import * as React from 'react';
import { Loader2, MessageCircle, Phone } from 'lucide-react';
import { Button } from '../../core/ui/button';
import { cn } from '../../lib/utils';
import { RevealedNumberBlock } from './RevealedNumberBlock';
import { RegistrationContactPreviewDialog } from './RegistrationContactPreviewDialog';
import type { RegistrationContactTileProps } from './RegistrationContactTile.types';

type Notice = null | { kind: 'rateLimited'; retryAfterSeconds: number | null } | { kind: 'unavailable' } | { kind: 'error' };
type Origin = 'primary' | 'secondary' | 'dialog';

// Story 12.6 Part C (frames `sheet-phone-contacts`, `sheet-desktop-contacts`): the row is the sheet's card (2 px ink border, hard shadow).
const TILE = 'flex min-w-0 flex-col gap-2.5 rounded-lg border-2 border-ink bg-card p-3.5 text-foreground shadow';
// The action look of the frames: 44 px, 13 px bold. The first registration contact's main action is the yellow brand fill.
const ACTION_BASE = 'min-h-11 font-bold leading-normal';
const ACTION = `${ACTION_BASE} text-[13px]`;
// The second action beside a primary ("Show number" next to the WhatsApp button) is 12 px as in the frames (owner 2026-12-24, review of Part C).
// The phone-only main row and the preview dialog's reveal button take the 13 px of ACTION (owner 2026-12-24, slice review of C6).
// The size comes first: tailwind-merge drops an earlier `leading-*` when a later `text-*` size follows it, which made the line 16 px instead of 18 px.
const REVEAL_SECONDARY_ACTION = `text-xs ${ACTION_BASE}`;

/**
 * One WhatsApp or phone option (Story 12.10 part B, B3.1, U3). The number lives only in this component's `useState`: it is cleared by
 * "Hide number" and on unmount, and it is never stored, logged, cached or put in analytics (`onRevealed` gets the option TYPE only).
 * One press sends one request: a ref guard ignores a second press while one runs (the control is `aria-busy`, not `disabled`, so focus stays).
 */
export function RegistrationContactTile({
  option,
  labels,
  reveal,
  onRevealed,
  goHref,
  isCoarsePointer,
  onUnavailable,
  messageLang,
  title,
  mark,
  className,
}: RegistrationContactTileProps) {
  const [number, setNumber] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [notice, setNotice] = React.useState<Notice>(null);
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const inFlight = React.useRef(false);
  const origin = React.useRef<Origin>('primary');
  const rootRef = React.useRef<HTMLLIElement>(null);
  const dialogContentRef = React.useRef<HTMLDivElement>(null);
  const mounted = React.useRef(true);
  const focusTarget = React.useRef<null | 'block' | 'origin-button'>(null);
  const lineId = React.useId();
  const isWhatsApp = option.type === 'WHATSAPP';
  const hasMessage = isWhatsApp && option.whatsAppMessage !== null && option.whatsAppMessage.trim() !== '';
  const typeName = isWhatsApp ? labels.typeWhatsApp : labels.typePhone;
  const Icon = isWhatsApp ? MessageCircle : Phone;
  // A WhatsApp tile whose message is missing cannot offer the preview: it falls back to the plain reveal control (number only) on ANY pointer,
  // so no tile is ever left without a control. At most one reveal control is rendered at a time (primary XOR secondary/dialog).
  const showSecondary = isWhatsApp && hasMessage && !isCoarsePointer;
  const showMainReveal = !isWhatsApp || !hasMessage;
  const hostsReveal = showSecondary || showMainReveal;

  // The pointer type can flip while a number is held (a mouse is attached): when the control that hosts the block is gone, the number is cleared
  // instead of staying in state with no way to hide it.
  React.useEffect(() => {
    if (!hostsReveal && number !== null) setNumber(null);
  }, [hostsReveal, number]);

  React.useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // Focus after a state change that removed the pressed control (U3 focus table).
  React.useEffect(() => {
    const target = focusTarget.current;
    if (!target || !rootRef.current) return;
    focusTarget.current = null;
    // The preview dialog is found by its own ref (a `[role="dialog"]` query would match the event modal, an ancestor in the modal route). The scope
    // follows where the control is rendered NOW (the dialog may have opened or closed since the press), not where it was pressed.
    const scope: ParentNode = dialogOpen ? (dialogContentRef.current ?? rootRef.current) : rootRef.current;
    if (target === 'block') {
      scope.querySelector<HTMLElement>('[data-revealed-number-block]')?.focus();
    } else {
      // Never lose focus to <body>: fall back to the first control of the scope when the origin button is not rendered.
      (scope.querySelector<HTMLElement>('[data-reveal-origin]') ?? scope.querySelector<HTMLElement>('button, a[href]'))?.focus();
    }
  });

  const press = async (from: Origin) => {
    if (inFlight.current) return;
    inFlight.current = true;
    origin.current = from;
    setBusy(true);
    setNotice(null);
    let result;
    try {
      result = await reveal(option.id);
    } catch {
      result = { outcome: 'ERROR' as const };
    }
    inFlight.current = false;
    // The tile can be gone (Next, Previous, the modal closed, the sheet closed) while the request ran: set nothing, show nothing. An UNAVAILABLE
    // answer is still passed on (the section outlives the tile), so the dead option leaves the count and the next reopen does not offer it.
    if (!mounted.current) {
      if (result.outcome === 'UNAVAILABLE') onUnavailable();
      return;
    }
    setBusy(false);
    // Do not steal focus (frontend-ui rule 5): it moves only while it is still on the pressed control or has fallen to <body>.
    const active = document.activeElement;
    // The preview dialog's close button is where Radix puts focus on open, untouched by the visitor: it counts as free like the pressed control.
    const focusIsFree =
      active === null || active === document.body || active.closest('[data-reveal-origin]') !== null || active.hasAttribute('data-dialog-initial-focus');
    if (result.outcome === 'REVEALED') {
      focusTarget.current = focusIsFree ? 'block' : null;
      setNumber(result.phoneE164);
      try {
        onRevealed(option.type);
      } catch {
        // The number is already shown: a failing analytics callback must not turn into an unhandled rejection.
      }
    } else if (result.outcome === 'RATE_LIMITED') {
      setNotice({ kind: 'rateLimited', retryAfterSeconds: result.retryAfterSeconds });
    } else if (result.outcome === 'UNAVAILABLE') {
      setNotice({ kind: 'unavailable' });
      onUnavailable();
    } else {
      focusTarget.current = focusIsFree ? 'origin-button' : null;
      setNotice({ kind: 'error' });
    }
  };

  const hide = () => {
    // The control that revealed the number may not exist any more (the dialog was closed or opened since): focus goes to the control that is
    // rendered for the dialog state NOW.
    origin.current = dialogOpen ? 'dialog' : showMainReveal ? 'primary' : 'secondary';
    focusTarget.current = 'origin-button';
    setNumber(null);
    setNotice(null);
  };

  const revealButton = (from: Origin, variant: 'default' | 'outline') => (
    <Button
      type="button"
      variant={variant}
      aria-busy={busy}
      aria-describedby={lineId}
      data-reveal-origin={from}
      className={cn(from === 'secondary' ? REVEAL_SECONDARY_ACTION : ACTION, from === 'primary' && 'w-full')}
      onClick={() => void press(from)}
    >
      {busy && <Loader2 aria-hidden="true" className="motion-safe:animate-spin" />}
      {notice?.kind === 'error' ? labels.retry : labels.showNumber}
    </Button>
  );

  // ONE status region stays mounted (empty) and is filled later: a live region that is inserted already filled is not reliably announced.
  const statusText =
    notice?.kind === 'rateLimited'
      ? notice.retryAfterSeconds !== null
        ? labels.rateLimitedIn(notice.retryAfterSeconds)
        : labels.rateLimited
      : notice?.kind === 'unavailable'
        ? labels.unavailable
        : null;
  const noticeLine = (
    <>
      <p role="status" className="text-xs font-normal text-muted-foreground empty:hidden">
        {statusText}
      </p>
      {notice?.kind === 'error' && (
        <p role="alert" className="text-xs font-semibold text-destructive dark:text-red-400">
          {labels.revealError}
        </p>
      )}
    </>
  );

  const block = number !== null && (
    <RevealedNumberBlock phoneE164={number} isCoarsePointer={isCoarsePointer} onHide={hide} labels={labels} />
  );
  const loadingStatus = (
    <p role="status" className="sr-only">
      {busy ? labels.revealing : null}
    </p>
  );

  const revealControls = (from: Origin, variant: 'default' | 'outline') => (
    <>
      {number === null && revealButton(from, variant)}
      {block}
      {noticeLine}
    </>
  );

  return (
    <li ref={rootRef} className={cn('min-w-0', className)}>
      <div role="group" aria-labelledby={`${lineId}-role`} className={TILE}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span
              aria-hidden="true"
              className={cn(
                'flex h-8 w-8 shrink-0 items-center justify-center rounded-md border-2 border-ink',
                mark !== null ? 'bg-pastel-mint text-pastel-foreground' : 'bg-background text-foreground',
              )}
            >
              <Icon className="h-4 w-4" />
            </span>
            <div id={lineId} className="min-w-0">
              <h3 id={`${lineId}-role`} className="break-words text-sm font-bold leading-tight">
                {title}
              </h3>
              <p className="mt-0.5 break-words font-mono text-xs font-normal leading-normal text-muted-foreground">
                <span className="sr-only">{typeName} </span>
                {number === null && (
                  <>
                    <span aria-hidden="true">{option.maskedPhone}</span>
                    <span className="sr-only">{labels.numberHidden}</span>
                  </>
                )}
              </p>
            </div>
          </div>
          {mark !== null && (
            <span className="shrink-0 rounded border border-ink bg-brand px-2 py-0.5 font-mono text-[11px] font-bold leading-normal text-brand-foreground">
              {mark}
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-start gap-2">
          {showMainReveal && (
            <div className="flex min-w-0 flex-1 basis-full flex-col gap-2">{revealControls('primary', mark !== null ? 'default' : 'outline')}</div>
          )}
          {isWhatsApp && hasMessage && (
            <RegistrationContactPreviewDialog
              contentRef={dialogContentRef}
              open={dialogOpen}
              onOpenChange={setDialogOpen}
              trigger={
                <Button
                  type="button"
                  variant={mark !== null ? 'default' : 'outline'}
                  className={cn(ACTION, 'min-w-0 flex-1 basis-40')}
                  aria-describedby={lineId}
                >
                  {labels.whatsAppAction}
                </Button>
              }
              message={option.whatsAppMessage as string}
              messageLang={messageLang}
              openHref={goHref(option.id)}
              title={labels.previewTitle}
              description={labels.previewDescription}
              messageLabel={labels.previewMessageLabel}
              openWhatsAppLabel={labels.openWhatsApp}
              opensInNewTabLabel={labels.opensInNewTab}
              cancelLabel={labels.cancel}
              closeLabel={labels.closeDialog}
            >
              {showSecondary && dialogOpen && (
                <div className="flex flex-col gap-2">{revealControls('dialog', 'outline')}</div>
              )}
            </RegistrationContactPreviewDialog>
          )}
          {showSecondary && (
            <div className={cn('flex min-w-0 flex-col gap-2', number !== null && 'basis-full')}>
              {!dialogOpen && revealControls('secondary', 'outline')}
            </div>
          )}
        </div>
        {loadingStatus}
      </div>
    </li>
  );
}
