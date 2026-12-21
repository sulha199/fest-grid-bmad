'use client';

import * as React from 'react';
import { RegistrationContactTile } from './RegistrationContactTile';
import type { RegistrationContactSectionProps } from './RegistrationContactSection.types';

/**
 * "Contact the organizer" (Story 12.10 part B, owner answer 1): its own section after "Information and files". Renders nothing (no
 * heading, no empty list, no placeholder: owner answer 19) until at least one option has arrived.
 */
export function RegistrationContactSection({ options, labels, ...tileProps }: RegistrationContactSectionProps) {
  const headingId = React.useId();
  const headingRef = React.useRef<HTMLHeadingElement>(null);
  const sectionRef = React.useRef<HTMLElement>(null);
  const previousCount = React.useRef(options.length);

  // A tile removed after UNAVAILABLE must not drop focus to <body> (U3 focus table).
  React.useEffect(() => {
    if (options.length < previousCount.current && options.length > 0 && document.activeElement === document.body) {
      const next = sectionRef.current?.querySelector<HTMLElement>('button, a[href]');
      (next ?? headingRef.current)?.focus();
    }
    previousCount.current = options.length;
  }, [options.length]);

  if (options.length === 0) return null;
  return (
    <section ref={sectionRef} aria-labelledby={headingId} className="flex flex-col gap-3">
      <h2 ref={headingRef} id={headingId} tabIndex={-1} className="text-sm font-bold uppercase tracking-wide text-foreground focus:outline-none">
        {labels.sectionHeading}
      </h2>
      <ul className="grid grid-cols-1 gap-2">
        {options.map((option) => (
          <RegistrationContactTile key={option.id} option={option} labels={labels} {...tileProps} />
        ))}
      </ul>
    </section>
  );
}
