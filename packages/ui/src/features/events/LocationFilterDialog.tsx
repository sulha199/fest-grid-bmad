"use client";

import * as React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { RadioGroup, RadioGroupItem } from '../../core/ui/radio-group';
import { OVERLAY_MODAL_Z } from '../../core/overlay-z';
import { BUTTON_PRESS_CLASS } from '../../core/ui/button';
import { SolidIcon, LOCATION_DOT_ICON, CHEVRON_RIGHT_ICON, CIRCLE_CHECK_ICON, XMARK_ICON } from './SolidIcon';
import type { LocationRadiusFilterProps } from './LocationRadiusFilter.types';

export interface LocationFilterDialogLabels {
  /** Mono caption above the trigger ("Location"). */
  caption: string;
  /** Title of the popup ("Choose event location"). */
  title: string;
  /** Second line of the "all locations" row. */
  allHint: string;
  /** Second line of the "current location" row. */
  currentHint: string;
  /** Footer button that switches the location filter off ("Reset location"). */
  reset: string;
  /** Footer button that closes the popup, and the accessible name of its x ("Close"). */
  close: string;
  /** Spoken with the button while the visitor is signed out ("Sign in to choose a location"). */
  loginHint?: string;
}

export interface LocationFilterDialogProps
  extends Omit<LocationRadiusFilterProps, 'labels' | 'className' | 'isAuthenticated' | 'onLoginRequest'> {
  labels: LocationRadiusFilterProps['labels'] & LocationFilterDialogLabels;
  className?: string;
  /** Set while the visitor is signed out: the button asks for sign-in first (see `onLoginRequest`) and the popup opens after it succeeds. */
  onLoginRequest?: () => Promise<boolean>;
}

const OFF = 'off';
const CURRENT = 'current';

/**
 * The location filter: a full-width button (pin, the chosen place or "All locations", chevron) that opens a popup (owner prototype v3
 * "Advanced Filter", 2026-12-22; it replaces the "Nearby" popover). The popup is a Radix Dialog (focus trap, Escape, overlay click, focus returns to
 * the button): a yellow title bar, one row per choice (all locations, each saved location, the current location) as a radio group,
 * the radius slider while a place is chosen, and a footer with "Reset location" and "Close".
 *
 * Choosing "all locations" closes the popup at once like the prototype. Choosing a place keeps it open so the radius can be set
 * (the prototype has no radius), and "Close" finishes. All the old behaviour stays: saved places, the browser's position, the radius,
 * the loading, error and empty messages, and the permission and detection messages.
 */
export function LocationFilterDialog({
  isLoadingLocations,
  locationsError,
  savedLocations,
  selectedValue,
  radiusKm,
  isCapturingCurrentLocation,
  currentLocationError,
  onSelectLocation,
  onRadiusChange,
  isSelectedLocationPending = false,
  labels,
  className = '',
  onLoginRequest,
}: LocationFilterDialogProps) {
  const [open, setOpen] = React.useState(false);
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const captionId = React.useId();
  const loginHintId = React.useId();
  const needsLogin = !!onLoginRequest;

  const handleOpenChange = (next: boolean) => {
    if (next && onLoginRequest) {
      // Signed out: sign in first. Success opens the popup (the visitor's intent goes on); a cancel leaves everything as it was, focus on the button.
      void onLoginRequest().then((signedIn) => {
        if (signedIn) setOpen(true);
        else triggerRef.current?.focus();
      });
      return;
    }
    setOpen(next);
  };
  const value = selectedValue ?? OFF;
  const isActive = value !== OFF;
  const radiusId = React.useId();

  const activeName = !isActive
    ? labels.offOptionLabel
    : value === CURRENT
      ? labels.currentLocationOptionLabel
      : savedLocations.find((l) => l.id === value)?.name ?? labels.offOptionLabel;
  const triggerText = isActive ? `${activeName} · ${labels.radiusUnit(radiusKm)}` : activeName;

  const rows: { value: string; label: string; hint: string }[] = [
    { value: OFF, label: labels.offOptionLabel, hint: labels.allHint },
    ...savedLocations.map((l) => ({ value: l.id, label: l.name, hint: labels.radiusUnit(l.radiusKm) })),
    { value: CURRENT, label: labels.currentLocationOptionLabel, hint: labels.currentHint },
  ];

  const choose = (next: string) => {
    onSelectLocation(next);
    if (next === OFF) setOpen(false);
  };

  return (
    <div className={`sm:w-48 ${className}`}>
      <span id={captionId} className="mb-1 block font-mono text-[11px] font-bold uppercase text-muted-foreground">
        {labels.caption}
      </span>
      <Dialog.Root open={open} onOpenChange={handleOpenChange}>
        <Dialog.Trigger asChild>
          <button
            ref={triggerRef}
            type="button"
            aria-describedby={needsLogin && labels.loginHint ? `${captionId} ${loginHintId}` : captionId}
            data-testid="location-filter-trigger"
            className={`relative flex min-h-11 w-full items-center justify-between gap-2 rounded-md border-2 border-ink bg-card px-3 py-1.5 text-start text-xs font-bold text-foreground shadow-sm hover:bg-brand hover:text-brand-foreground ${BUTTON_PRESS_CLASS}`}
          >
            <span className="flex min-w-0 items-center gap-1.5">
              <SolidIcon aria-hidden="true" icon={LOCATION_DOT_ICON} className="shrink-0 text-destructive" />
              <span className="truncate">{triggerText}</span>
            </span>
            <SolidIcon aria-hidden="true" icon={CHEVRON_RIGHT_ICON} className="shrink-0 text-[10px] text-muted-foreground" />
          </button>
        </Dialog.Trigger>
        {needsLogin && labels.loginHint && (
          <span id={loginHintId} className="sr-only">
            {labels.loginHint}
          </span>
        )}
        <Dialog.Portal>
          <Dialog.Overlay className={`fixed inset-0 ${OVERLAY_MODAL_Z} bg-black/60 backdrop-blur-[2px]`} />
          <Dialog.Content
            data-testid="location-filter-dialog"
            aria-describedby={undefined}
            className={`fixed left-1/2 top-1/2 ${OVERLAY_MODAL_Z} w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-lg border-2 border-ink bg-card text-foreground shadow outline-none`}
          >
            <div className="flex items-center justify-between gap-2 border-b-2 border-ink bg-brand px-4 py-3 text-brand-foreground">
              <Dialog.Title className="flex items-center gap-2 text-sm font-bold">
                <SolidIcon aria-hidden="true" icon={LOCATION_DOT_ICON} className="text-destructive" />
                {labels.title}
              </Dialog.Title>
              <Dialog.Close
                aria-label={labels.close}
                className="relative flex size-7 items-center justify-center rounded-md border-2 border-ink bg-card text-xs font-bold text-foreground transition-colors hover:bg-secondary hover:text-white after:absolute after:-inset-2 after:content-[''] motion-reduce:transition-none"
              >
                <SolidIcon aria-hidden="true" icon={XMARK_ICON} />
              </Dialog.Close>
            </div>

            <div className="max-h-72 space-y-2 overflow-y-auto bg-background p-3.5">
              <RadioGroup value={value} onValueChange={choose} aria-label={labels.title} className="space-y-2">
                {rows.map((row) => {
                  const chosen = row.value === value;
                  return (
                    <RadioGroupItem
                      key={row.value}
                      value={row.value}
                      disabled={isLoadingLocations && row.value !== OFF}
                      className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-md border-2 border-ink p-2.5 text-start shadow-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none disabled:opacity-50 ${
                        chosen ? 'bg-brand text-brand-foreground' : 'bg-card text-foreground hover:bg-brand/40'
                      }`}
                    >
                      <span className="min-w-0">
                        <span className="block text-xs font-bold">{row.label}</span>
                        <span className="block font-mono text-[11px] text-muted-foreground">{row.hint}</span>
                      </span>
                      {chosen ? (
                        <SolidIcon aria-hidden="true" icon={CIRCLE_CHECK_ICON} className="shrink-0 text-sm text-destructive" />
                      ) : (
                        <span aria-hidden="true" className="size-3.5 shrink-0 rounded-full border-2 border-muted-foreground/60" />
                      )}
                    </RadioGroupItem>
                  );
                })}
              </RadioGroup>

              {isLoadingLocations && <p className="animate-pulse text-xs text-muted-foreground">Loading...</p>}
              {locationsError && (
                <p className="text-xs text-destructive dark:text-red-400" role="alert">
                  {labels.locationsErrorLabel}
                </p>
              )}
              {/* A "no saved locations" statement is only honest once the query has settled (Story 1.i1f review finding FIND-045). */}
              {savedLocations.length === 0 && !isSelectedLocationPending && (
                <p className="text-xs text-muted-foreground">{labels.noSavedLocationsHint}</p>
              )}

              {isActive && (
                <div className="flex flex-col gap-2 pt-1">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <label htmlFor={radiusId}>{labels.radiusLabel}</label>
                    <span className="font-mono text-[11px] text-muted-foreground">{labels.radiusUnit(radiusKm)}</span>
                  </div>
                  <input
                    id={radiusId}
                    type="range"
                    min="1"
                    max="50"
                    value={radiusKm}
                    onChange={(e) => onRadiusChange(Number(e.target.value))}
                    className="h-2 w-full cursor-pointer appearance-none rounded-lg bg-secondary accent-ink"
                  />
                </div>
              )}

              {/* Accessibility polite region for the browser-position messages */}
              <div aria-live="polite" className="text-xs">
                {isCapturingCurrentLocation && (
                  <div className="flex items-center gap-2 text-muted-foreground">
                    <span className="inline-block size-3 animate-spin rounded-full border-2 border-current border-t-transparent" />
                    <span>{labels.detectingLocationLabel}</span>
                  </div>
                )}
                {currentLocationError === 'permission-denied' && (
                  <p className="text-destructive dark:text-red-400">{labels.permissionDeniedLabel}</p>
                )}
                {currentLocationError && currentLocationError !== 'permission-denied' && (
                  <p className="text-destructive dark:text-red-400">{labels.unavailableLabel}</p>
                )}
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t-2 border-ink bg-card px-4 py-2.5">
              <button
                type="button"
                onClick={() => choose(OFF)}
                className={`relative min-h-11 rounded-md border-2 border-ink bg-card px-3 py-1.5 text-xs font-bold text-foreground transition-colors hover:bg-background motion-reduce:transition-none`}
              >
                {labels.reset}
              </button>
              <Dialog.Close
                className={`relative min-h-11 rounded-md border-2 border-ink bg-ink px-3 py-1.5 text-xs font-bold text-brand dark:bg-background`}
              >
                {labels.close}
              </Dialog.Close>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
