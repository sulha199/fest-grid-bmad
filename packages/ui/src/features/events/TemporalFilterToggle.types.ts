/** `null` means "Anytime" -- the committed value's own null-means-no-time-filter contract. */
export type TemporalFilterValue = 'TODAY' | 'NEXT_7_DAYS' | null;

export interface TemporalFilterToggleLabels {
  anytime: string;
  next7Days: string;
  today: string;
  /** Accessible name of the role="radiogroup". */
  groupLabel: string;
  /** Short visible caption above the toggle ("Time"). Optional: without it no caption is drawn. */
  caption?: string;
}

export interface TemporalFilterToggleProps {
  value: TemporalFilterValue;
  onChange: (value: TemporalFilterValue) => void;
  labels: TemporalFilterToggleLabels;
  className?: string;
}
