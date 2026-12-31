import type * as React from 'react';
import type { EventCategory, EventType, ScoutFilterParts, ScoutTimeWindow } from '@festgrid/shared-types';
import type { ScoutFilterIssue } from '@festgrid/domain/scout';
import type { ScoutBellProps } from './ScoutBellButton.types';

/** One required string per text the editor shows: a missing label is a type error. Localized by the caller. */
export interface ScoutFilterEditorLabels {
  /** The sheet title, "Filter 3". */
  title: string;
  /** Read by a screen reader, never shown. */
  description: string;
  close: string;
  /** "An event must match every part you fill in. Inside one part, one choice is enough." */
  rule: string;
  keywordLabel: string;
  keywordPlaceholder: string;
  timeLabel: string;
  /** The five answers of the time part; `ANYTIME` is `time: null`. */
  time: Record<'ANYTIME' | ScoutTimeWindow, string>;
  locationLabel: string;
  /** The word on the location row's button, next to the summary. */
  locationChoose: string;
  typeLabel: string;
  categoryLabel: string;
  save: string;
  /** The status text while a save runs ("Saving the filter..."). */
  saving: string;
  /** The status text while a delete runs ("Deleting the filter..."): a destructive action never reads "Saving". */
  deleting: string;
  delete: string;
  /** Why Save is off, one sentence per issue (the keyword-too-long one already holds its number). */
  reason: Record<ScoutFilterIssue, string>;
}

export interface ScoutFilterEditorProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 1-based number shown in the title; the wrapper builds `labels.title` from it. */
  filterNumber: number;
  value: ScoutFilterParts;
  onChange: (next: ScoutFilterParts) => void;
  /** Why the parts cannot be saved now, from the one validator plus any server refusal. */
  issues: ScoutFilterIssue[];
  isSaving: boolean;
  /** What the running write is, so the status text names it. Default `save`. */
  busyAction?: 'save' | 'delete';
  /** Save is off for a reason the validator does not know (the filter is gone elsewhere); `saveError` says why. */
  saveBlocked?: boolean;
  /** A fixed, translated sentence from the wrapper; shown as an alert above the footer. */
  saveError: string | null;
  /** The place part in words ("Everywhere", "Test Hall · 5 km"). */
  locationSummary: string;
  onOpenLocation: () => void;
  typeOptions: { value: EventType; label: string }[];
  categoryOptions: { value: EventCategory; label: string }[];
  onSave: () => void;
  /** Only for an existing filter. */
  onDelete?: () => void;
  /** Story 16.11: the bell of a saved filter, in the header. Absent for a new filter (no bell until it is saved). */
  bell?: ScoutBellProps;
  /** The wrapper returns focus here after the location dialog closes. */
  locationRowRef?: React.RefObject<HTMLButtonElement | null>;
  /** Passed on to the sheet (Radix): the host decides where focus goes. */
  onCloseAutoFocus?: (event: Event) => void;
  labels: ScoutFilterEditorLabels;
}
