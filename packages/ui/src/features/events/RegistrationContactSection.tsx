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
 */
export function RegistrationContactSection({ options, labels, onUnavailable, ...tileProps }: RegistrationContactSectionProps) {
  const headingId = React.useId();
  const noticeId = React.useId();
  const headingRef = React.useRef<HTMLHeadingElement>(null);
  const sectionRef = React.useRef<HTMLElement>(null);
  const previousCount = React.useRef(options.length);
  const unavailableSeen = React.useRef(false);
  const [emptiedByUnavailable, setEmptiedByUnavailable] = React.useState(false);

  // A tile removed after UNAVAILABLE must not drop focus to <body> (U3 focus table).
  React.useEffect(() => {
    const lostFocus = options.length < previousCount.current && document.activeElement === document.body;
    if (options.length > 0) {
      setEmptiedByUnavailable(false);
      if (lostFocus) {
        const next = sectionRef.current?.querySelector<HTMLElement>('button, a[href]');
        (next ?? headingRef.current)?.focus();
      }
    } else if (previousCount.current > 0 && unavailableSeen.current) {
      setEmptiedByUnavailable(true);
    }
    previousCount.current = options.length;
  }, [options.length]);

  React.useEffect(() => {
    if (emptiedByUnavailable) headingRef.current?.focus();
  }, [emptiedByUnavailable]);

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
      {emptiedByUnavailable && options.length === 0 ? (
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
                unavailableSeen.current = true;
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
