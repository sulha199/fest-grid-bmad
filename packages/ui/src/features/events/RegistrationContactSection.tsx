'use client';

import * as React from 'react';
import { ResponsiveSheet } from '../../core/responsive-sheet';
import { Button } from '../../core/ui/button';
import { RegistrationContactTile } from './RegistrationContactTile';
import type { RegistrationContactSectionProps } from './RegistrationContactSection.types';
import type { RegistrationContactOption } from './RegistrationContactTile.types';

/**
 * The order and the names of the rows (Story 12.6 Part C, owner 2026-12-24). A registration contact (the descriptor's safe label
 * "Register") goes first, WhatsApp before phone, then the rest in the order served. The first row is the main one ("Utama") only when it is a
 * registration contact; every other row is named by its position ("Kontak 2"). Pure: no number is read.
 */
export function orderRegistrationContacts(options: readonly RegistrationContactOption[]): RegistrationContactOption[] {
  const rank = (option: RegistrationContactOption) => (option.label === 'Register' ? 0 : 2) + (option.type === 'WHATSAPP' ? 0 : 1);
  return options
    .map((option, index) => ({ option, index }))
    .sort((a, b) => rank(a.option) - rank(b.option) || a.index - b.index)
    .map(({ option }) => option);
}

/**
 * "Contact the organizer" (Story 12.10 part B, owner answer 1): its own section after "Information and files". Renders nothing (no
 * heading, no empty list, no placeholder: owner answer 19) until at least one option has arrived.
 *
 * When `UNAVAILABLE` removes the LAST tile, the section stays as the heading and one status line ("This contact is no longer available.") and
 * focus moves to the heading: the tile that held the notice and the focus is gone, and neither may vanish with it (U3 focus table, B6).
 * The "emptied by UNAVAILABLE" state is derived in the render that removes the last tile (state set in the same batch as `onUnavailable`), and
 * focus is rescued only when the removed tile (or its preview dialog) held it at the moment the answer arrived (review rounds 2 and 3); it goes to
 * the next tile's first control by the removed tile's position, else the heading. A list that settles without shrinking clears both flags.
 *
 * Since Story 12.6 Part C (owner 2026-12-24) the rows are not in the page: a "Contacts (N)" button under the heading opens them in the shared
 * `ResponsiveSheet` (bottom sheet below `lg`, 480 px dialog from `lg`). The sheet unmounts its rows when it closes, so a revealed number
 * (kept only in a tile's `useState`) is cleared by closing it. It closes by itself when the last row goes.
 */
export function RegistrationContactSection({ options, labels, onUnavailable, ...tileProps }: RegistrationContactSectionProps) {
  const headingId = React.useId();
  const noticeId = React.useId();
  const headingRef = React.useRef<HTMLHeadingElement>(null);
  const sectionRef = React.useRef<HTMLElement>(null);
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const listRef = React.useRef<HTMLUListElement>(null);
  const [sheetOpen, setSheetOpen] = React.useState(false);
  const previousCount = React.useRef(options.length);
  // What an UNAVAILABLE answer left behind until the list settles: the position of the removed tile, the count at that moment, and whether
  // focus was inside the section or inside its (portalled) preview dialog.
  const pending = React.useRef<{ index: number; count: number; rescue: boolean } | null>(null);
  const [unavailableSeen, setUnavailableSeen] = React.useState(false);
  const emptiedByUnavailable = unavailableSeen && options.length === 0;
  const ordered = React.useMemo(() => orderRegistrationContacts(options), [options]);
  // Closed by itself when the last row goes (the button and the rows are gone with it).
  const open = sheetOpen && options.length > 0;

  // The sheet's own state follows the list: an emptied list (the last row went, or Next/Previous) closes it for good, so a refill never opens it
  // unasked (review of Part C).
  React.useEffect(() => {
    if (options.length === 0) setSheetOpen(false);
  }, [options.length]);

  React.useEffect(() => {
    const refilled = options.length > 0 && previousCount.current === 0;
    previousCount.current = options.length;
    if (refilled) setUnavailableSeen(false);
    const waiting = pending.current;
    if (waiting === null) return;
    pending.current = null;
    if (options.length >= waiting.count) {
      // The list settled without shrinking (the refetch did not drop the tile): nothing was removed, so neither flag may outlive it.
      setUnavailableSeen(false);
      return;
    }
    // A tile removed after UNAVAILABLE must not drop focus to <body> (U3 focus table): the next tile's first control, else the heading.
    const lost = document.activeElement;
    // Radix's focus trap parks focus on the sheet itself when the focused control is removed: that counts as lost, like <body>.
    if (waiting.rescue && (lost === document.body || (lost?.hasAttribute('data-responsive-sheet') ?? false))) {
      const tiles = listRef.current?.querySelectorAll<HTMLElement>(':scope > li') ?? [];
      const tile = options.length > 0 ? tiles[Math.min(waiting.index, tiles.length - 1)] : undefined;
      (tile?.querySelector<HTMLElement>('button, a[href]') ?? headingRef.current)?.focus();
    }
  }, [options]);

  if (options.length === 0 && !emptiedByUnavailable) return null;
  return (
    <section ref={sectionRef} aria-labelledby={headingId} className="flex flex-col gap-3">
      <h2
        ref={headingRef}
        id={headingId}
        tabIndex={-1}
        aria-describedby={emptiedByUnavailable ? noticeId : undefined}
        className="rounded-sm text-sm font-bold uppercase tracking-wide text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
      >
        {labels.sectionHeading}
      </h2>
      {emptiedByUnavailable ? (
        <p id={noticeId} role="status" className="text-xs font-normal text-muted-foreground">
          {labels.unavailable}
        </p>
      ) : (
        <>
          <Button
            ref={triggerRef}
            type="button"
            aria-haspopup="dialog"
            aria-expanded={open}
            className="min-h-11 w-full text-[13px] font-bold"
            onClick={() => setSheetOpen(true)}
          >
            {labels.contactsButton(ordered.length)}
          </Button>
          <ResponsiveSheet
            open={open}
            onOpenChange={setSheetOpen}
            title={labels.sectionHeading}
            subtitle={labels.sheetSubtitle(ordered.length)}
            description={labels.sheetDescription}
            closeLabel={labels.sheetClose}
            headerTone="brand"
            // Escape closes the preview only. Radix attaches a layer's Escape listener one render after the layer opens (a few milliseconds, seen
            // 24 ms to 38 ms in Chromium): a key in that gap reaches the sheet's listener, which is still the active one. The sheet keeps itself
            // open while a preview is on top; the preview closes itself from its own key handler (`RegistrationContactPreviewDialog`).
            onEscapeKeyDown={(event) => {
              if (document.querySelector('[data-registration-contact-dialog]') !== null) event.preventDefault();
            }}
            onCloseAutoFocus={(event) => {
              // Safari does not focus a button on click and the opener may be gone (the last row went): focus never falls to <body>.
              event.preventDefault();
              (triggerRef.current?.isConnected ? triggerRef.current : headingRef.current)?.focus();
            }}
          >
            <div className="flex flex-col gap-3">
              <ul ref={listRef} className="flex flex-col gap-3">
                {ordered.map((option, index) => {
                  const main = index === 0 && option.label === 'Register';
                  return (
                    <RegistrationContactTile
                      key={option.id}
                      option={option}
                      labels={labels}
                      title={main ? (option.type === 'WHATSAPP' ? labels.primaryWhatsApp : labels.primaryPhone) : labels.numbered(index + 1)}
                      mark={main ? labels.primaryMark : null}
                      onUnavailable={() => {
                        const active = document.activeElement;
                        // The preview dialog is portalled out of the sheet but belongs to it: focus inside it counts as focus inside the section.
                        const inside =
                          (listRef.current?.contains(active) ?? false) ||
                          (sectionRef.current?.contains(active) ?? false) ||
                          (active?.closest('[data-registration-contact-dialog]') ?? null) !== null;
                        pending.current = { index, count: options.length, rescue: inside };
                        setUnavailableSeen(true);
                        onUnavailable();
                      }}
                      {...tileProps}
                    />
                  );
                })}
              </ul>
              <p className="pt-1 text-xs font-normal leading-snug text-muted-foreground">{labels.trustLine}</p>
            </div>
          </ResponsiveSheet>
        </>
      )}
    </section>
  );
}
