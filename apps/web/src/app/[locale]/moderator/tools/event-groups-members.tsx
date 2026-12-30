import React from 'react';
import { Button } from '@festgrid/ui';
import { dayRangeLabel } from './event-groups-format';

export type GroupMember = {
  id: string;
  slug: string;
  eventName: string;
  location?: string | null;
  schedules: Array<{ id: string; isMainSchedule: boolean; eventStartDate: string; eventEndDate?: string | null }>;
};

export type MembersLabels = {
  heading: string;
  detach: string;
  viewEvent: string;
  opensInNewTab: string;
  /** Shown when no member is left (all deleted or merged). */
  empty: string;
  /** Shown when fewer members are listed than the group's count. */
  hidden: string;
};

export function memberDateLabel(locale: string, member: GroupMember): string | null {
  const schedule = member.schedules.find((s) => s.isMainSchedule) ?? member.schedules[0];
  return schedule ? dayRangeLabel(locale, schedule.eventStartDate, schedule.eventEndDate) : null;
}

/** The members of one group: event name (a link to the event page), date, place and a Detach button named after the event. */
export function EventGroupMembers({
  members,
  memberCount,
  locale,
  labels,
  disabled,
  headingRef,
  onDetach,
}: {
  members: GroupMember[];
  /** The group's own count, to notice members that are no longer there. */
  memberCount: number;
  locale: string;
  labels: MembersLabels;
  disabled: boolean;
  headingRef?: React.Ref<HTMLHeadingElement>;
  onDetach: (member: GroupMember) => void;
}) {
  return (
    <section aria-labelledby="event-group-members-heading" className="space-y-3">
      <h3 id="event-group-members-heading" ref={headingRef} tabIndex={-1} className="text-lg font-semibold focus:outline-none">
        {labels.heading}
      </h3>
      {members.length === 0 && <p className="text-sm text-muted-foreground">{labels.empty}</p>}
      {members.length > 0 && memberCount !== members.length && <p className="text-sm text-muted-foreground">{labels.hidden}</p>}
      <ul className="space-y-3">
        {members.map((member) => {
          const date = memberDateLabel(locale, member);
          return (
            <li key={member.id} className="flex flex-col gap-3 rounded-lg border bg-card p-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0 space-y-1">
                <a
                  href={`/${locale}/events/${member.slug}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-foreground hover:underline"
                >
                  {member.eventName}
                  <span className="sr-only">{`, ${labels.viewEvent}, ${labels.opensInNewTab}`}</span>
                </a>
                {date && <p className="font-mono text-sm text-muted-foreground">{date}</p>}
                {member.location && <p className="text-sm text-muted-foreground">{member.location}</p>}
              </div>
              <Button variant="outline" disabled={disabled} aria-label={`${labels.detach}: ${member.eventName}`} onClick={() => onDetach(member)}>
                {labels.detach}
              </Button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
