/**
 * The committed time choice of an event list header (Story 18.2, AD-78). `null` means "Any". A date is one day written
 * `yyyy-mm-dd` (the viewer's today or later). The app hook validates it; this control only shows it.
 */
export type TemporalFilterValue = 'TODAY' | 'TOMORROW' | 'WEEKEND' | `${number}-${number}-${number}` | null;

export interface TemporalFilterToggleLabels {
  anytime: string;
  today: string;
  tomorrow: string;
  weekend: string;
  /** The Date choice (before a day is chosen; afterwards the chip shows the chosen day). */
  date: string;
  /** Visible label and accessible name of the native date input. */
  dateInputLabel: string;
  /** Polite live-region message when a picked day is earlier than today and the list falls back to Any. */
  pastDateNotice: string;
  /** Accessible name of the role="radiogroup". */
  groupLabel: string;
  /** Short visible caption above the toggle ("Time"). Optional: without it no caption is drawn. */
  caption?: string;
}

export interface TemporalFilterToggleProps {
  value: TemporalFilterValue;
  onChange: (value: TemporalFilterValue) => void;
  labels: TemporalFilterToggleLabels;
  /**
   * The viewer's today as `yyyy-mm-dd` (the `min` of the date input and the past-day check). Optional: without it the scoped
   * timezone (`useScopedTimezone`) decides.
   */
  todayISO?: string;
  className?: string;
}
