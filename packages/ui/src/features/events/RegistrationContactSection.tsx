'use client';

import * as React from 'react';
import { RegistrationContactTile } from './RegistrationContactTile';
import type { RegistrationContactSectionProps } from './RegistrationContactSection.types';

/**
 * "Contact the organizer" (Story 12.10 part B, owner answer 1): its own section after "Information and files". Renders nothing (no
 * heading, no empty list, no placeholder: owner answer 19) until at least one option has arrived.
 *
 * When `UNAVAILABLE` removes the LAST tile, the section stays as the heading and one status line ("This contact is no longer available.") and
 * focus moves to the heading: the tile that held the notice and the focus is gone, and neither may vanish with it (U3 focus table, B6).
 * The "emptied by UNAVAILABLE" state is derived in the render that removes the last tile (state set in the same batch as `onUnavailable`), and
 * focus is rescued only when the removed tile (or its preview dialog) held it at the moment the answer arrived (review rounds 2 and 3); it goes to
 * the next tile's first control by the removed tile's position, else the heading. A list that settles without shrinking clears both flags.
 */
export function RegistrationContactSection({ options, labels, onUnavailable, ...tileProps }: RegistrationContactSectionProps) {
  const headingId = React.useId();
  const noticeId = React.useId();
  const headingRef = React.useRef<HTMLHeadingElement>(null);
  const sectionRef = React.useRef<HTMLElement>(null);
  const previousCount = React.useRef(options.length);
  // What an UNAVAILABLE answer left behind until the list settles: the position of the removed tile, the count at that moment, and whether
  // focus was inside the section or inside its (portalled) preview dialog.
  const pending = React.useRef<{ index: number; count: number; rescue: boolean } | null>(null);
  const [unavailableSeen, setUnavailableSeen] = React.useState(false);
  const emptiedByUnavailable = unavailableSeen && options.length === 0;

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
    if (waiting.rescue && document.activeElement === document.body) {
      const tiles = sectionRef.current?.querySelectorAll<HTMLElement>('ul > li') ?? [];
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
        <ul className="grid grid-cols-1 gap-2">
          {options.map((option, index) => (
            <RegistrationContactTile
              key={option.id}
              option={option}
              labels={labels}
              onUnavailable={() => {
                const active = document.activeElement;
                // The preview dialog is portalled out of the section but belongs to it: focus inside it counts as focus inside the section.
                const inside = (sectionRef.current?.contains(active) ?? false) || (active?.closest('[data-registration-contact-dialog]') ?? null) !== null;
                pending.current = { index, count: options.length, rescue: inside };
                setUnavailableSeen(true);
                onUnavailable();
              }}
              {...tileProps}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
