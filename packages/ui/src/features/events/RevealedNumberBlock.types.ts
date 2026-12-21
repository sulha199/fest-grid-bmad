export type RevealedNumberBlockLabels = {
  /** Visually hidden name of the group, "Phone number". */
  phoneNumberLabel: string;
  copyNumber: string;
  /** Polite status after a successful copy. Must not contain the number. */
  copied: string;
  copyFailed: string;
  callAction: string;
  /** Spoken name of the icon-only Hide control (only used when `onHide` is given). */
  hideNumber: string;
  /** Shown instead of the actions when the value is not an E.164 number. */
  invalidNumber: string;
};

export type RevealedNumberBlockProps = {
  /** The revealed number (E.164). Held by the caller in local state only; never stored, logged or sent to analytics. */
  phoneE164: string;
  /** `(pointer: coarse)`: the Call action instead of Copy number. */
  isCoarsePointer: boolean;
  /** The call page always offers Call (and also Copy on a fine pointer). */
  alwaysShowCall?: boolean;
  /** Present: an icon-only "Hide number" control is rendered. */
  onHide?: () => void;
  labels: RevealedNumberBlockLabels;
  className?: string;
};
