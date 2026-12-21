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
 * focus is rescued only when the removed tile held it at the moment the answer arrived (review round 2).
 */
export function RegistrationContactSection({ options, labels, onUnavailable, ...tileProps }: RegistrationContactSectionProps) {
  const headingId = React.useId();
  const noticeId = React.useId();
  const headingRef = React.useRef<HTMLHeadingElement>(null);
  const sectionRef = React.useRef<HTMLElement>(null);
  const previousCount = React.useRef(options.length);
  const rescueFocus = React.useRef(false);
  const [unavailableSeen, setUnavailableSeen] = React.useState(false);
  const emptiedByUnavailable = unavailableSeen && options.length === 0;

  React.useEffect(() => {
    const shrank = options.length < previousCount.current;
    const refilled = options.length > 0 && previousCount.current === 0;
    previousCount.current = options.length;
    if (refilled) setUnavailableSeen(false);
    // A tile removed after UNAVAILABLE must not drop focus to <body> (U3 focus table).
    if (shrank && rescueFocus.current && document.activeElement === document.body) {
      const next = options.length > 0 ? sectionRef.current?.querySelector<HTMLElement>('button, a[href]') : null;
      (next ?? headingRef.current)?.focus();
    }
    if (shrank) rescueFocus.current = false;
  }, [options.length]);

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
          {options.map((option) => (
            <RegistrationContactTile
              key={option.id}
              option={option}
              labels={labels}
              onUnavailable={() => {
                rescueFocus.current = sectionRef.current?.contains(document.activeElement) ?? false;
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
