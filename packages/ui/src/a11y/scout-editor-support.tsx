import React from 'react';
import type { EventCategory, EventType, ScoutFilterParts } from '@festgrid/shared-types';
import type { ScoutFilterIssue } from '@festgrid/domain/scout';
import { ScoutFilterEditor } from '../features/scout/ScoutFilterEditor';
import type { ScoutFilterEditorProps } from '../features/scout/ScoutFilterEditor.types';
import { scoutFilterEditorLabels } from '../features/scout/test-labels';

// Story 16.8: shared fixtures of the three accessibility suites for the Scout filter editor (fictional data only).
export const emptyParts: ScoutFilterParts = { types: [], categories: [], keyword: null, time: null, location: null };
export const editorTypes = [
  { value: 'CONCERT' as EventType, label: 'Concert' },
  { value: 'FESTIVAL' as EventType, label: 'Festival' },
];
export const editorCategories = [
  { value: 'MUSIC' as EventCategory, label: 'Music' },
  { value: 'FOOD_AND_DRINK' as EventCategory, label: 'Food & Drink' },
];

export function editorProps(over: Partial<ScoutFilterEditorProps> = {}): ScoutFilterEditorProps {
  return {
    open: true,
    onOpenChange: () => {},
    filterNumber: 1,
    value: emptyParts,
    onChange: () => {},
    issues: [],
    
    isSaving: false,
    saveError: null,
    locationSummary: 'Everywhere',
    onOpenLocation: () => {},
    typeOptions: editorTypes,
    categoryOptions: editorCategories,
    onSave: () => {},
    labels: scoutFilterEditorLabels,
    ...over,
  };
}

export const editorStates: Array<[string, Partial<ScoutFilterEditorProps>]> = [
  ['new and empty (reason shown)', { issues: ['EMPTY_FILTER'] as ScoutFilterIssue[] }],
  ['existing and ready', { onDelete: () => {}, value: { ...emptyParts, keyword: 'jazz', time: 'TODAY', types: ['FESTIVAL' as EventType] } }],
  ['keyword issue', { issues: ['KEYWORD_INVALID'], value: { ...emptyParts, keyword: '#' } }],
  [
    'saved place gone',
    {
      issues: ['LOCATION_SHAPE_INVALID'],
      locationSummary: 'Saved place deleted',
      value: { ...emptyParts, location: { kind: 'SAVED_LOCATION', locationPreferenceId: null, radiusMeters: 5000 } },
    },
  ],
  [
    'filter gone (Save blocked, reason in the alert)',
    { onDelete: () => {}, saveBlocked: true, saveError: 'This filter no longer exists. Close this and open the list again.', value: { ...emptyParts, keyword: 'jazz' } },
  ],
  ['deleting (Delete and every control inert)', { isSaving: true, busyAction: 'delete', onDelete: () => {}, value: { ...emptyParts, keyword: 'jazz', types: ['FESTIVAL' as EventType] } }],
  ['saving', { isSaving: true, onDelete: () => {}, value: { ...emptyParts, keyword: 'jazz' } }],
  ['server error', { saveError: 'Could not save the filter. Try again.', value: { ...emptyParts, keyword: 'jazz' } }],
];

/** The editor opened by a button, as a page would: for the keyboard suite (focus goes back to the opener). */
export function EditorHarness({ onOpenChangeSpy, initial = emptyParts }: { onOpenChangeSpy?: (open: boolean) => void; initial?: ScoutFilterParts }) {
  const [open, setOpen] = React.useState(false);
  const [value, setValue] = React.useState<ScoutFilterParts>(initial);
  const openerRef = React.useRef<HTMLButtonElement | null>(null);
  return (
    <div>
      <button ref={openerRef} type="button" onClick={() => setOpen(true)}>
        Open editor
      </button>
      <ScoutFilterEditor
        {...editorProps({
          open,
          onOpenChange: (next) => {
            onOpenChangeSpy?.(next);
            setOpen(next);
          },
          // The host decides where focus goes (the web wrapper does the same with `restoreFocusTo`).
          onCloseAutoFocus: (event) => {
            event.preventDefault();
            openerRef.current?.focus();
          },
          value,
          onChange: setValue,
          issues: value.keyword || value.time || value.types.length ? [] : ['EMPTY_FILTER'],
          
          onDelete: () => {},
        })}
      />
    </div>
  );
}
