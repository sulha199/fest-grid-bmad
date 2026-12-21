'use client';

import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { RetryCountdown } from '@festgrid/ui';
import { splitSeconds } from './split-seconds';

/**
 * Story 12.10 part B (B2.8, U5): the web wiring of the props-only `RetryCountdown`. The time is one ICU message (`GoRateLimited.countdown`), so
 * the visible text is also what a screen reader reads. It is hydrated at the `/go/{id}` address (the route serves this page in place), so it uses
 * no router hook; "Try again" reloads that same address once, on purpose.
 */
export function RateLimitedCountdown({ seconds, actions }: { seconds: number | null; actions?: ReactNode }) {
  const t = useTranslations('GoRateLimited');
  return (
    <RetryCountdown
      seconds={seconds}
      formatTime={(remaining) => t('countdown', splitSeconds(remaining)).trim()}
      labels={{
        countdownLabel: t('countdownLabel'),
        unknownWait: t('unknownWait'),
        ready: t('ready'),
        oneMinuteLeft: t('oneMinuteLeft'),
        tryAgain: t('tryAgain'),
      }}
      onTryAgain={() => window.location.reload()}
      actions={actions}
    />
  );
}
