import type { ReactNode } from 'react';

export type RetryCountdownLabels = {
  /** Label of the timer, for example "Try again in". */
  countdownLabel: string;
  /** Shown instead of the countdown when the wait is unknown, for example "Please try again in a while.". */
  unknownWait: string;
  /** Visible sentence and polite statement at zero, for example "You can try again now.". */
  ready: string;
  /** Polite statement once when one minute is left, for example "One minute left.". */
  oneMinuteLeft: string;
  tryAgain: string;
};

export type RetryCountdownProps = {
  /** Seconds to wait, or null when the API could not name the wait (no timer is shown then). */
  seconds: number | null;
  /** The time in words for a number of seconds (one ICU message in the app, so the visible text is also what is read). */
  formatTime: (seconds: number) => string;
  labels: RetryCountdownLabels;
  /** Pressed on purpose; the app reloads the same address. Nothing reloads by itself. */
  onTryAgain: () => void;
  /** Rendered after "Try again" in the action row (for example "Back to events"). */
  actions?: ReactNode;
  className?: string;
};
