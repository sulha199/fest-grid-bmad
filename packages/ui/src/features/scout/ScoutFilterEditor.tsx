"use client";

import * as React from 'react';
import type { ScoutFilterParts, ScoutTimeWindow } from '@festgrid/shared-types';
import type { ScoutFilterIssue } from '@festgrid/domain/scout';
import { ResponsiveSheet } from '../../core/responsive-sheet';
import { ChoiceChips } from '../../core/choice-chips';
import { Button } from '../../core/ui/button';
import { cn } from '../../lib/utils';
import { ScoutBellButton } from './ScoutBellButton';
import type { ScoutFilterEditorProps } from './ScoutFilterEditor.types';

type TimeChoice = 'ANYTIME' | ScoutTimeWindow;
const TIME_CHOICES: readonly TimeChoice[] = ['ANYTIME', 'TODAY', 'NEXT_7_DAYS', 'THIS_WEEKEND', 'THIS_MONTH'];

const KEYWORD_ISSUES: readonly ScoutFilterIssue[] = ['KEYWORD_INVALID', 'KEYWORD_TOO_LONG'];
const LOCATION_ISSUES: readonly ScoutFilterIssue[] = ['RADIUS_OUT_OF_RANGE', 'PLACE_INVALID', 'LOCATION_SHAPE_INVALID', 'LOCATION_NOT_FOUND'];

// 12 px minimum (the mock's 10 px is not used), mono uppercase as in the prototype.
const SECTION_LABEL_CLASS = 'font-mono text-xs font-bold uppercase tracking-wide text-foreground';
const ERROR_TEXT_CLASS = 'text-sm font-semibold text-destructive dark:text-red-400';

/**
 * The Scout filter editor (Story 16.8, AD-73): one sheet with the five parts. Presentational: labels, state and callbacks come
 * in as props; no data access, no analytics. It never validates by itself (`issues` come in) and sends nothing until Save.
 */
export function ScoutFilterEditor({
  open,
  onOpenChange,
  value,
  onChange,
  issues,
  isSaving,
  busyAction = 'save',
  saveBlocked = false,
  saveError,
  locationSummary,
  onOpenLocation,
  typeOptions,
  categoryOptions,
  onSave,
  onDelete,
  bell,
  locationRowRef,
  onCloseAutoFocus,
  labels,
}: ScoutFilterEditorProps) {
  const ids = React.useId();
  const keywordId = `${ids}-keyword`;
  const keywordIssueId = `${ids}-keyword-issue`;
  const locationLabelId = `${ids}-location-label`;
  const locationButtonId = `${ids}-location`;
  const locationIssueId = `${ids}-location-issue`;
  const reasonId = `${ids}-reason`;
  const alertId = `${ids}-alert`;
  const waitingId = `${ids}-bell-waiting`;
  const alertRef = React.useRef<HTMLParagraphElement | null>(null);

  const keywordRef = React.useRef<HTMLInputElement | null>(null);
  const ownLocationRef = React.useRef<HTMLButtonElement | null>(null);
  const setLocationRef = React.useCallback(
    (node: HTMLButtonElement | null) => {
      ownLocationRef.current = node;
      if (locationRowRef) (locationRowRef as React.MutableRefObject<HTMLButtonElement | null>).current = node;
    },
    [locationRowRef],
  );

  const hasKeywordText = (value.keyword ?? '').length > 0;
  const keywordIssue = hasKeywordText ? KEYWORD_ISSUES.find((i) => issues.includes(i)) : undefined;
  const locationIssue = LOCATION_ISSUES.find((i) => issues.includes(i));
  // The reason of Save: EMPTY_FILTER first, then the field issues in the validator's order.
  const reasonIssue: ScoutFilterIssue | undefined = issues.includes('EMPTY_FILTER') ? 'EMPTY_FILTER' : issues[0];
  const saveOff = isSaving || saveBlocked || issues.length > 0;
  const busyText = busyAction === 'delete' ? labels.deleting : labels.saving;
  // While a write runs the app's Blocking loader is the one live region; the status line then shows the text but is not read twice.
  const reasonText = isSaving ? '' : reasonIssue ? labels.reason[reasonIssue] : '';
  const reasonIsError = !isSaving && reasonIssue !== undefined && reasonIssue !== 'EMPTY_FILTER';

  const focusFirstInvalid = () => {
    const target = reasonIssue && (LOCATION_ISSUES as readonly string[]).includes(reasonIssue) ? ownLocationRef.current : keywordRef.current;
    target?.focus();
  };
  const handleSave = () => {
    if (saveOff) {
      // aria-disabled, not disabled: the button stays focusable and a screen reader finds the reason. Pressing it only moves focus.
      if (isSaving) return;
      if (reasonIssue) focusFirstInvalid();
      else if (saveBlocked) alertRef.current?.focus(); // the filter is gone: the alert holds the reason
      return;
    }
    onSave();
  };

  const timeOptions = TIME_CHOICES.map((choice) => ({ value: choice, label: labels.time[choice] }));
  const timeValue: TimeChoice = value.time ?? 'ANYTIME';
  const set = (patch: Partial<ScoutFilterParts>) => onChange({ ...value, ...patch });

  const footer = (
    <div className="flex flex-col gap-2">
      {saveError && (
        <p ref={alertRef} id={alertId} role="alert" tabIndex={-1} className={cn(ERROR_TEXT_CLASS, 'rounded-md border-2 border-destructive bg-card p-2')}>
          {saveError}
        </p>
      )}
      {/* Always mounted, so a screen reader hears the text when it changes. */}
      <p id={reasonId} role="status" className={cn('min-h-5 text-sm', reasonIsError ? ERROR_TEXT_CLASS : 'text-muted-foreground')}>
        {reasonText}
        {isSaving && <span aria-hidden="true">{busyText}</span>}
      </p>
      <div className="flex items-stretch gap-2">
        {onDelete && (
          <Button
            type="button"
            variant="outline"
            aria-disabled={isSaving || undefined}
            onClick={() => {
              if (!isSaving) onDelete();
            }}
            // Hover is the yellow accent fill, so its text is `accent-foreground` (dark on yellow, both themes); red on yellow is under 4.5:1.
            className={cn('h-11 shrink-0 border-destructive text-destructive hover:text-accent-foreground dark:text-red-400 dark:hover:text-accent-foreground', isSaving && 'cursor-not-allowed border-muted-foreground text-muted-foreground hover:bg-card hover:text-muted-foreground dark:text-muted-foreground dark:hover:text-muted-foreground')}
          >
            {labels.delete}
          </Button>
        )}
        <Button
          type="button"
          aria-disabled={saveOff || undefined}
          aria-describedby={reasonText ? reasonId : saveBlocked && saveError ? alertId : undefined}
          onClick={handleSave}
          className={cn('h-11 min-w-0 flex-1 whitespace-normal', saveOff && 'cursor-not-allowed bg-muted text-muted-foreground shadow-none hover:bg-muted')}
        >
          {labels.save}
        </Button>
      </div>
    </div>
  );

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={onOpenChange}
      title={labels.title}
      description={labels.description}
      closeLabel={labels.close}
      headerTone="brand"
      onCloseAutoFocus={onCloseAutoFocus}
      footer={footer}
      headerAction={bell ? <ScoutBellButton {...bell} waitingId={waitingId} /> : undefined}
    >
      <div aria-busy={isSaving || undefined} className="flex flex-col gap-5">
        <p className="text-sm text-muted-foreground">{labels.rule}</p>
        {bell?.requested && (
          <p id={waitingId} className="-mt-2 text-sm font-semibold text-muted-foreground">
            {bell.waitingText}
          </p>
        )}

        <div className="flex flex-col gap-1.5">
          <label htmlFor={keywordId} className={SECTION_LABEL_CLASS}>
            {labels.keywordLabel}
          </label>
          <input
            ref={keywordRef}
            id={keywordId}
            type="text"
            value={value.keyword ?? ''}
            placeholder={labels.keywordPlaceholder}
            readOnly={isSaving}
            aria-invalid={keywordIssue ? true : undefined}
            aria-describedby={keywordIssue ? keywordIssueId : undefined}
            onChange={(event) => set({ keyword: event.target.value === '' ? null : event.target.value })}
            className="ph-no-capture min-h-11 w-full rounded-md border-2 border-field-border bg-background px-3 py-2 text-base text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ring-offset-background"
          />
          {keywordIssue && (
            <p id={keywordIssueId} className={ERROR_TEXT_CLASS}>
              {labels.reason[keywordIssue]}
            </p>
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          <span aria-hidden="true" className={SECTION_LABEL_CLASS}>
            {labels.timeLabel}
          </span>
          <ChoiceChips
            mode="single"
            legend={labels.timeLabel}
            options={timeOptions}
            value={timeValue}
            readOnly={isSaving}
            onChange={(next) => set({ time: next === 'ANYTIME' ? null : next })}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <span id={locationLabelId} className={SECTION_LABEL_CLASS}>
            {labels.locationLabel}
          </span>
          <button
            ref={setLocationRef}
            id={locationButtonId}
            type="button"
            aria-disabled={isSaving || undefined}
            aria-labelledby={`${locationLabelId} ${locationButtonId}`}
            aria-describedby={locationIssue ? locationIssueId : undefined}
            aria-invalid={locationIssue ? true : undefined}
            onClick={() => {
              if (!isSaving) onOpenLocation();
            }}
            className="ph-no-capture flex min-h-11 w-full items-center justify-between gap-3 rounded-md border-2 border-ink bg-card px-3 py-2 text-start text-sm font-semibold text-card-foreground shadow-sm ring-offset-background hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            <span className="min-w-0 break-words">{locationSummary}</span>
            <span className="shrink-0 font-mono text-xs font-bold uppercase underline">{labels.locationChoose}</span>
          </button>
          {locationIssue && (
            <p id={locationIssueId} className={ERROR_TEXT_CLASS}>
              {labels.reason[locationIssue]}
            </p>
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          <span aria-hidden="true" className={SECTION_LABEL_CLASS}>
            {labels.typeLabel}
          </span>
          <ChoiceChips
            mode="multi"
            legend={labels.typeLabel}
            options={typeOptions}
            value={value.types}
            readOnly={isSaving}
            onChange={(types) => set({ types })}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <span aria-hidden="true" className={SECTION_LABEL_CLASS}>
            {labels.categoryLabel}
          </span>
          <ChoiceChips
            mode="multi"
            legend={labels.categoryLabel}
            options={categoryOptions}
            value={value.categories}
            readOnly={isSaving}
            onChange={(categories) => set({ categories })}
          />
        </div>
      </div>
    </ResponsiveSheet>
  );
}
