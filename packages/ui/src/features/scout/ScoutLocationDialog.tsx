"use client";

import * as React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import type { ScoutFilterLocation } from '@festgrid/shared-types';
import { RadioGroup, RadioGroupItem } from '../../core/ui/radio-group';
import { OVERLAY_MODAL_Z } from '../../core/overlay-z';
import { BUTTON_PRESS_CLASS } from '../../core/ui/button';
import { SolidIcon, LOCATION_DOT_ICON, CIRCLE_CHECK_ICON, XMARK_ICON } from '../events/SolidIcon';
import type { ScoutLocationDialogProps } from './ScoutLocationDialog.types';
import { getScoutLocationConfirmReason, type ScoutLocationChoice } from './scout-location-confirm-reason';

const MIN_KM = 1;
const MAX_KM = 50;
const DEFAULT_KM = 5;
const EVERYWHERE = 'everywhere';
const DEVICE = 'device';
const PICKED = 'picked';
const SAVED_PREFIX = 'saved:';

/** The DOM value of a saved row is its position, not its id: a screen reader speaks the value of a radio. */
const savedDomValue = (index: number) => `saved-${index}`;

/** Whole kilometres, 1 to 50 (a saved radius is in metres). */
const clampKm = (meters: number) => Math.min(MAX_KM, Math.max(MIN_KM, Math.round(meters / 1000)));

function draftFromValue(value: ScoutFilterLocation | null): { choice: string; radiusKm: number } {
  if (!value) return { choice: EVERYWHERE, radiusKm: DEFAULT_KM };
  const radiusKm = clampKm(value.radiusMeters);
  if (value.kind === 'CURRENT_POSITION') return { choice: DEVICE, radiusKm };
  if (value.kind === 'SAVED_LOCATION') return { choice: `${SAVED_PREFIX}${value.locationPreferenceId ?? ''}`, radiusKm };
  return { choice: PICKED, radiusKm };
}

const ROW_CLASS = (chosen: boolean) =>
  `flex min-h-11 w-full items-center justify-between gap-2 rounded-md border-2 border-ink p-2.5 text-start shadow-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none ${
    chosen ? 'bg-brand text-brand-foreground' : 'bg-card text-foreground hover:bg-brand/40'
  }`;

/** The hint line: muted on an unchosen row, ink on the yellow fill of the chosen one (muted grey on yellow fails in the dark theme). */
const HINT_CLASS = (chosen: boolean) =>
  `block font-mono text-[11px] ${chosen ? 'text-brand-foreground' : 'text-muted-foreground'}`;

function RowMark({ chosen }: { chosen: boolean }) {
  return chosen ? (
    <SolidIcon aria-hidden="true" icon={CIRCLE_CHECK_ICON} className="shrink-0 text-sm text-destructive" />
  ) : (
    <span aria-hidden="true" className="size-3.5 shrink-0 rounded-full border-2 border-muted-foreground/60" />
  );
}

/**
 * Where a Scout filter looks (Story 16.7, AD-73 rules 9 and 10): everywhere, the device position, a saved location
 * or another place. Presentational: labels, state and callbacks are props; no data access and no analytics.
 * The draft (row, radius) lives only while the dialog is open and starts again from `value` at every opening;
 * Cancel, Escape, the overlay and the close button change nothing. The result never holds the device position.
 */
export function ScoutLocationDialog(props: ScoutLocationDialogProps) {
  const { open, onOpenChange, labels, className = '' } = props;
  // The dialog has no Radix Trigger (the editor's "Location" row opens it), so it returns focus to the opener itself.
  const openerRef = React.useRef<HTMLElement | null>(null);
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className={`ph-no-capture fixed inset-0 ${OVERLAY_MODAL_Z} bg-black/60 backdrop-blur-[2px]`} />
        <Dialog.Content
          data-testid="scout-location-dialog"
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => {
            openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
            // The selected row has the initial focus (else the first row).
            const root = event.currentTarget as HTMLElement;
            const target =
              root.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]') ??
              root.querySelector<HTMLElement>('[role="radio"]');
            if (target) {
              event.preventDefault();
              target.focus();
            }
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            openerRef.current?.focus();
          }}
          className={`ph-no-capture fixed left-1/2 top-1/2 ${OVERLAY_MODAL_Z} flex max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-lg border-2 border-ink bg-card text-foreground shadow outline-none ${className}`}
        >
          <div className="flex shrink-0 items-center justify-between gap-2 border-b-2 border-ink bg-brand px-4 py-3 text-brand-foreground">
            <Dialog.Title className="flex items-center gap-2 text-sm font-bold">
              <SolidIcon aria-hidden="true" icon={LOCATION_DOT_ICON} className="text-destructive" />
              {labels.title}
            </Dialog.Title>
            <Dialog.Close
              aria-label={labels.close}
              className="relative flex size-7 items-center justify-center rounded-md border-2 border-ink bg-card text-xs font-bold text-foreground transition-colors hover:bg-secondary hover:text-secondary-foreground after:absolute after:-inset-2 after:content-[''] motion-reduce:transition-none"
            >
              <SolidIcon aria-hidden="true" icon={XMARK_ICON} />
            </Dialog.Close>
          </div>
          <ScoutLocationDialogBody {...props} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** Mounted only while the dialog is open, so its draft state starts again from `value` at every opening. */
function ScoutLocationDialogBody({
  onOpenChange,
  value,
  onConfirm,
  savedLocations,
  savedLocationsStatus,
  onRetrySavedLocations,
  devicePositionStatus,
  onRequestDevicePosition,
  placePicker,
  pickedPlace,
  pickedPlaceStatus = 'none',
  labels,
}: ScoutLocationDialogProps) {
  const [draft, setDraft] = React.useState(() => draftFromValue(value));
  const [radiusTouched, setRadiusTouched] = React.useState(false);
  // The row the dialog opened on: while the slider is untouched, that row keeps the stored radius as it is.
  const [openingChoice] = React.useState(() => draftFromValue(value).choice);
  // The device row asks the browser once per choosing, and only on activation (click, Space, Enter), never on an arrow key.
  const deviceAskedRef = React.useRef(false);
  const arrowKeyRef = React.useRef(false);
  const radiusId = React.useId();
  const reasonId = React.useId();
  const { choice, radiusKm } = draft;

  const savedId = choice.startsWith(SAVED_PREFIX) ? choice.slice(SAVED_PREFIX.length) : null;
  const savedRow = savedId ? savedLocations.find((l) => l.id === savedId) : undefined;
  // A saved place that is gone: only knowable once the list has been read (AD-73 rule 6).
  const isSavedMissing = savedId !== null && !savedRow && savedLocationsStatus === 'ready';

  const selectedIndex = savedRow ? savedLocations.indexOf(savedRow) : -1;
  const selectedValue = savedId !== null ? (savedRow ? savedDomValue(selectedIndex) : '') : choice;
  const kind: ScoutLocationChoice =
    isSavedMissing
      ? 'none'
      : choice === EVERYWHERE
        ? 'everywhere'
        : choice === DEVICE
          ? 'device'
          : choice === PICKED
            ? 'picked'
            : 'saved';
  const showRadius = kind !== 'everywhere' && kind !== 'none';

  const reason = getScoutLocationConfirmReason({
    choice: kind,
    devicePositionStatus,
    hasPickedPlace: pickedPlace !== null,
    pickedPlaceStatus,
  });
  const reasonText = {
    NO_CHOICE: labels.reasonNoChoice,
    DEVICE_WAITING: labels.reasonDeviceWaiting,
    DEVICE_FAILED: labels.reasonDeviceFailed,
    NO_PLACE: labels.reasonNoPlace,
    RESOLVING: labels.reasonResolving,
  };

  const choose = (domValue: string) => {
    const savedIndex = domValue.startsWith('saved-') ? Number(domValue.slice('saved-'.length)) : -1;
    const savedOption = savedIndex >= 0 ? savedLocations[savedIndex] : undefined;
    // A saved row that is not in the list any more cannot be chosen (never an empty id).
    if (savedIndex >= 0 && !savedOption) return;
    const next = savedOption ? `${SAVED_PREFIX}${savedOption.id}` : domValue;
    let nextKm = radiusKm;
    if (!radiusTouched) {
      if (next === openingChoice && value) nextKm = clampKm(value.radiusMeters);
      else nextKm = savedOption ? clampKm(savedOption.radiusMeters) : DEFAULT_KM;
    }
    if (next !== DEVICE) deviceAskedRef.current = false;
    setDraft({ choice: next, radiusKm: nextKm });
  };

  /** Click, Space or Enter on the device row: ask the browser once per choosing. An arrow key only selects the row. */
  const activateDevice = () => {
    if (deviceAskedRef.current) return;
    deviceAskedRef.current = true;
    setDraft((d) => (d.choice === DEVICE ? d : { choice: DEVICE, radiusKm: radiusTouched ? d.radiusKm : DEFAULT_KM }));
    onRequestDevicePosition();
  };

  const confirm = () => {
    if (reason !== null) return;
    // The slider shows whole kilometres, but a radius the user did not touch, on the same place, is sent as stored.
    const keepsStoredRadius =
      !radiusTouched &&
      value !== null &&
      choice === openingChoice &&
      (value.kind !== 'PICKED_PLACE' ||
        (pickedPlace !== null &&
          pickedPlace.coordinates.latitude === value.coordinates.latitude &&
          pickedPlace.coordinates.longitude === value.coordinates.longitude));
    const radiusMeters = keepsStoredRadius ? value.radiusMeters : radiusKm * 1000;
    let result: ScoutFilterLocation | null = null;
    if (kind === 'device') result = { kind: 'CURRENT_POSITION', radiusMeters };
    else if (kind === 'saved') result = { kind: 'SAVED_LOCATION', locationPreferenceId: savedId || null, radiusMeters };
    else if (kind === 'picked' && pickedPlace) {
      result = { kind: 'PICKED_PLACE', label: pickedPlace.label, coordinates: pickedPlace.coordinates, radiusMeters };
    }
    onConfirm(result);
    onOpenChange(false);
  };

  const radiusText = labels.radiusValue(radiusKm);

  return (
    <>
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto bg-background p-3.5">
        <RadioGroup
          value={selectedValue}
          onValueChange={choose}
          onKeyDownCapture={(e) => {
            if (e.key.startsWith('Arrow')) arrowKeyRef.current = true;
          }}
          onKeyUp={() => {
            arrowKeyRef.current = false;
          }}
          aria-label={labels.title}
          aria-busy={savedLocationsStatus === 'loading' ? true : undefined}
          className="space-y-2"
        >
          <RadioGroupItem value={EVERYWHERE} className={ROW_CLASS(selectedValue === EVERYWHERE)}>
            <span className="min-w-0">
              <span className="block text-xs font-bold">{labels.everywhereLabel}</span>
              <span className={HINT_CLASS(selectedValue === EVERYWHERE)}>{labels.everywhereHint}</span>
            </span>
            <RowMark chosen={selectedValue === EVERYWHERE} />
          </RadioGroupItem>

          <RadioGroupItem
            value={DEVICE}
            aria-busy={devicePositionStatus === 'capturing' ? true : undefined}
            onClick={(e) => {
              // Radix clicks the row it arrows onto (detail 0 and an arrow key held): that only selects it.
              if (arrowKeyRef.current && e.detail === 0) return;
              activateDevice();
            }}
            onKeyDown={(e) => {
              // Radix keeps Enter from selecting a radio; here Enter activates the row like Space does.
              if (e.key === 'Enter') activateDevice();
            }}
            className={ROW_CLASS(selectedValue === DEVICE)}
          >
            <span className="min-w-0">
              <span className="block text-xs font-bold">{labels.deviceLabel}</span>
              <span className={HINT_CLASS(selectedValue === DEVICE)}>{labels.deviceHint}</span>
            </span>
            <RowMark chosen={selectedValue === DEVICE} />
          </RadioGroupItem>

          {savedLocations.length > 0 && (
            <p className="pt-1 font-mono text-[11px] font-bold uppercase text-muted-foreground">{labels.savedHeading}</p>
          )}
          {savedLocations.map((location, index) => {
            const km = clampKm(location.radiusMeters);
            const value = savedDomValue(index);
            return (
              <RadioGroupItem
                key={location.id}
                value={value}
                aria-label={labels.savedRowName(location.name, km)}
                className={ROW_CLASS(selectedValue === value)}
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-bold">{location.name}</span>
                  <span className={HINT_CLASS(selectedValue === value)}>{labels.savedRowHint(km)}</span>
                </span>
                <RowMark chosen={selectedValue === value} />
              </RadioGroupItem>
            );
          })}

          <RadioGroupItem value={PICKED} className={ROW_CLASS(selectedValue === PICKED)}>
            <span className="min-w-0">
              <span className="block text-xs font-bold">{labels.pickedLabel}</span>
              <span className={HINT_CLASS(selectedValue === PICKED)}>{labels.pickedHint}</span>
            </span>
            <RowMark chosen={selectedValue === PICKED} />
          </RadioGroupItem>
        </RadioGroup>

        {/* One live region, in the DOM before its text changes, so a change (capturing, refused, loading) is announced. */}
        <div role="status" className="text-xs text-muted-foreground">
          {devicePositionStatus === 'capturing' && labels.deviceCapturing}
          {kind === 'device' && devicePositionStatus === 'denied' && (
            <span className="text-destructive dark:text-red-400">{labels.deviceDenied}</span>
          )}
          {kind === 'device' && devicePositionStatus === 'unavailable' && (
            <span className="text-destructive dark:text-red-400">{labels.deviceUnavailable}</span>
          )}
          {savedLocationsStatus === 'loading' && <p className="animate-pulse motion-reduce:animate-none">{labels.savedLoading}</p>}
        </div>
        {kind === 'device' && (devicePositionStatus === 'denied' || devicePositionStatus === 'unavailable') && (
          <button
            type="button"
            onClick={onRequestDevicePosition}
            className="min-h-11 rounded-md border-2 border-ink bg-card px-3 py-1.5 text-xs font-bold text-foreground"
          >
            {labels.deviceRetry}
          </button>
        )}
        {savedLocationsStatus === 'error' && (
          <div className="flex flex-col items-start gap-2 text-xs text-destructive dark:text-red-400">
            <p role="alert">{labels.savedError}</p>
            {onRetrySavedLocations && (
              <button
                type="button"
                onClick={onRetrySavedLocations}
                className="min-h-11 rounded-md border-2 border-ink bg-card px-3 py-1.5 text-xs font-bold text-foreground"
              >
                {labels.savedRetry}
              </button>
            )}
          </div>
        )}
        {isSavedMissing && <p className="text-xs text-muted-foreground">{labels.savedMissing}</p>}

        {kind === 'picked' && (
          <div className="ph-no-capture space-y-2 pt-1">
            {placePicker}
            <p className="text-xs text-muted-foreground">{labels.pickedOptionalMap}</p>
            {pickedPlaceStatus === 'failed' && (
              <p role="alert" className="text-xs text-destructive dark:text-red-400">
                {labels.pickedFailed}
              </p>
            )}
          </div>
        )}

        {showRadius && (
          <div className="flex flex-col gap-2 pt-1">
            <div className="flex items-center justify-between text-xs font-bold">
              <label htmlFor={radiusId}>{labels.radiusLabel}</label>
              <span className="font-mono text-[11px] text-muted-foreground">{radiusText}</span>
            </div>
            <input
              id={radiusId}
              type="range"
              min={MIN_KM}
              max={MAX_KM}
              step={1}
              value={radiusKm}
              aria-valuetext={radiusText}
              onChange={(e) => {
                setRadiusTouched(true);
                setDraft((d) => ({ ...d, radiusKm: Number(e.target.value) }));
              }}
              className="h-11 w-full cursor-pointer appearance-none rounded-lg bg-transparent accent-ink"
            />
          </div>
        )}
      </div>

      <div className="shrink-0 space-y-2 border-t-2 border-ink bg-card px-4 py-2.5">
        <p id={reasonId} role="status" className="min-h-4 text-xs text-muted-foreground">
          {reason ? reasonText[reason] : ''}
        </p>
        <div className="flex justify-end gap-2">
          <Dialog.Close
            className="relative min-h-11 rounded-md border-2 border-ink bg-card px-3 py-1.5 text-xs font-bold text-foreground transition-colors hover:bg-background motion-reduce:transition-none"
          >
            {labels.cancel}
          </Dialog.Close>
          <button
            type="button"
            onClick={confirm}
            disabled={reason !== null}
            aria-describedby={reasonId}
            className={`relative min-h-11 rounded-md border-2 border-ink bg-ink px-3 py-1.5 text-xs font-bold text-brand disabled:opacity-50 dark:bg-background ${BUTTON_PRESS_CLASS}`}
          >
            {labels.confirm}
          </button>
        </div>
      </div>
    </>
  );
}
