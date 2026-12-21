'use client';

import * as React from 'react';
import { Copy, EyeOff } from 'lucide-react';
import { isE164Phone } from '@festgrid/domain/events';
import { Button } from '../../core/ui/button';
import { IconButton } from '../../core/ui/icon-button';
import { cn } from '../../lib/utils';
import type { RevealedNumberBlockProps } from './RevealedNumberBlock.types';

const COPIED_STATUS_MS = 4000;

/**
 * The revealed number with its actions (Story 12.10 part B, B3.2, B10). It is the ONE component that renders a `tel:` anchor in the event
 * detail (exempt by name in the `/go/` ratchet): the href is built only from `phoneE164` after the E.164 check, never from any other
 * value. The wrapper, the number, the Call anchor and the Copy control all carry `ph-no-capture` (autocapture and session replay).
 * The number is in no attribute, `aria-label`, title or data-* (the group is described by the number's own text).
 */
export function RevealedNumberBlock({ phoneE164, isCoarsePointer, alwaysShowCall = false, onHide, labels, className }: RevealedNumberBlockProps) {
  const labelId = React.useId();
  const numberId = React.useId();
  const [copyStatus, setCopyStatus] = React.useState<'idle' | 'copied' | 'failed'>('idle');
  const timerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const valid = isE164Phone(phoneE164);
  const showCall = valid && (isCoarsePointer || alwaysShowCall);
  const showCopy = valid && !isCoarsePointer;

  const mounted = React.useRef(true);

  React.useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const copy = async () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    let outcome: 'copied' | 'failed' = 'copied';
    try {
      await navigator.clipboard.writeText(phoneE164);
    } catch {
      outcome = 'failed';
    }
    // The block can be hidden or unmounted while the clipboard call ran: set no state and start no timer then.
    if (!mounted.current) return;
    setCopyStatus(outcome);
    // A second press while the first clipboard call ran: clear the timer the first one set AFTER its await, or it is orphaned and cuts this status short.
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setCopyStatus('idle'), COPIED_STATUS_MS);
  };

  return (
    <div
      role="group"
      tabIndex={-1}
      aria-labelledby={labelId}
      aria-describedby={numberId}
      data-revealed-number-block
      className={cn('ph-no-capture rounded-lg border bg-muted p-2 text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring', className)}
    >
      <span id={labelId} className="sr-only">
        {labels.phoneNumberLabel}
      </span>
      <div className="ph-no-capture flex flex-wrap items-center gap-2">
        {/* A number is a left-to-right string inside right-to-left text: `dir="ltr"` plus a bidi isolate keeps "+" and the digits in order. */}
        <bdi id={numberId} dir="ltr" className="ph-no-capture min-w-0 select-all break-all text-base font-normal tabular-nums">
          {phoneE164}
        </bdi>
        <div className="ph-no-capture ms-auto flex flex-wrap items-center gap-2">
          {showCopy && (
            <Button type="button" variant="outline" className="ph-no-capture min-h-11" onClick={copy}>
              <Copy aria-hidden="true" />
              {labels.copyNumber}
            </Button>
          )}
          {showCall && (
            <Button asChild className="min-h-11">
              <a className="ph-no-capture" href={`tel:${phoneE164}`}>
                {labels.callAction}
              </a>
            </Button>
          )}
          {onHide && <IconButton label={labels.hideNumber} icon={<EyeOff />} onClick={onHide} />}
        </div>
      </div>
      {!valid && (
        <p role="alert" className="mt-1 text-xs font-semibold text-destructive dark:text-red-400">
          {labels.invalidNumber}
        </p>
      )}
      <p role="status" className="mt-1 text-xs font-normal text-muted-foreground empty:hidden">
        {copyStatus === 'copied' ? labels.copied : copyStatus === 'failed' ? labels.copyFailed : null}
      </p>
    </div>
  );
}
