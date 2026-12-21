'use client';

import * as React from 'react';
import { Button } from './ui/button';
import { cn } from '../lib/utils';
import { toFiniteSeconds, useCountdown } from '../hooks/useCountdown';
import type { RetryCountdownProps } from './retry-countdown.types';

/**
 * The calm countdown of the rate-limited page (Story 12.10 part B, U5). Props only: no `next-intl`, no router hook (it is hydrated at the `/go/{id}`
 * address, not at its own route), no network.
 *
 * Live regions: the ticking time sits in a `role="timer"` element (implicit `aria-live="off"`), so a screen reader never announces it second by
 * second. One visually hidden `role="status"` is EMPTY at load and filled at two moments only: when one minute is left (only if the wait was
 * longer than a minute) and at zero. Nothing is `assertive`, nothing is `role="alert"`, focus is never moved and nothing reloads by itself. At
 * zero "Try again" is INSERTED (never a disabled control in the tab order). With `seconds === null` there is no timer and "Try again" is present
 * from the start. Not styled as an error: neutral tokens only.
 */
export function RetryCountdown({ seconds: rawSeconds, formatTime, labels, onTryAgain, actions, className }: RetryCountdownProps) {
  const seconds = toFiniteSeconds(rawSeconds);
  const remaining = useCountdown(seconds);
  const labelId = React.useId();
  const known = seconds !== null && remaining !== null;
  const done = !known || remaining === 0;
  const status = known && remaining === 0 ? labels.ready : known && seconds !== null && seconds > 60 && remaining <= 60 ? labels.oneMinuteLeft : '';

  return (
    <div className={cn('flex flex-col gap-4', className)}>
      {known ? (
        remaining === 0 ? (
          <p className="text-base text-foreground">{labels.ready}</p>
        ) : (
          <p className="text-base text-foreground">
            <span id={labelId}>{labels.countdownLabel}</span>{' '}
            <span role="timer" aria-labelledby={labelId} className="tabular-nums font-semibold">
              {formatTime(remaining)}
            </span>
          </p>
        )
      ) : (
        <p className="text-base text-foreground">{labels.unknownWait}</p>
      )}
      <span role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {status}
      </span>
      <div className="flex flex-wrap gap-2">
        {done ? (
          <Button type="button" variant="outline" onClick={onTryAgain}>
            {labels.tryAgain}
          </Button>
        ) : null}
        {actions}
      </div>
    </div>
  );
}
