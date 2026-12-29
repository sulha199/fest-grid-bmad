export interface ChoiceChipOption<T extends string = string> {
  value: T;
  label: string;
}

interface ChoiceChipsBaseProps<T extends string> {
  options: readonly ChoiceChipOption<T>[];
  /** The visible-or-spoken name of the group (a `role="group"` / `radiogroup` needs one). */
  legend: string;
  disabled?: boolean;
  /** Inert but not removed from the tab order: changes are ignored and `aria-disabled` is set, so a focused chip keeps focus (use while a write runs). */
  readOnly?: boolean;
  className?: string;
}

/** Several can be chosen: a group of toggle buttons with `aria-pressed`. `onChange` gets the chosen values in option order. */
export interface ChoiceChipsMultiProps<T extends string = string> extends ChoiceChipsBaseProps<T> {
  mode: 'multi';
  value: readonly T[];
  onChange: (next: T[]) => void;
}

/** Exactly one is chosen: a radio group; arrow keys move and choose. */
export interface ChoiceChipsSingleProps<T extends string = string> extends ChoiceChipsBaseProps<T> {
  mode: 'single';
  value: T;
  onChange: (next: T) => void;
}

export type ChoiceChipsProps<T extends string = string> = ChoiceChipsMultiProps<T> | ChoiceChipsSingleProps<T>;
