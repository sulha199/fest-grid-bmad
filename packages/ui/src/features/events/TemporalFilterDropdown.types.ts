/** `null` means "Anytime" -- the committed value's own null-means-no-time-filter contract. */
export type TemporalFilterValue = 'TODAY' | 'NEXT_7_DAYS' | null;

export interface TemporalFilterDropdownLabels {
  anytime: string;
  next7Days: string;
  today: string;
  /** Accessible name of the role="radiogroup" inside the popover. */
  groupLabel: string;
}

export interface TemporalFilterDropdownProps {
  value: TemporalFilterValue;
  onChange: (value: TemporalFilterValue) => void;
  labels: TemporalFilterDropdownLabels;
  className?: string;
}
