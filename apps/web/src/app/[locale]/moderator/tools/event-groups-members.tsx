import React from 'react';
import { Button } from '@festgrid/ui';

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
};

/** `YYYY-MM-DD` read as that calendar day, never shifted by the viewer's time zone. */
function formatDay(locale: string, day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? day : new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(date);
}

export function memberDateLabel(locale: string, member: GroupMember): string | null {
  const schedule = member.schedules.find((s) => s.isMainSchedule) ?? member.schedules[0];
  if (!schedule) return null;
  const start = formatDay(locale, schedule.eventStartDate);
  const end = schedule.eventEndDate && schedule.eventEndDate !== schedule.eventStartDate ? formatDay(locale, schedule.eventEndDate) : null;
  return end ? `${start} – ${end}` : start;
}

/** The members of one group: event name (a link to the event page), date, place and a Detach button named after the event. */
export function EventGroupMembers({
  members,
  locale,
  labels,
  disabled,
  headingRef,
  onDetach,
}: {
  members: GroupMember[];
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
      <ul className="space-y-3">
        {members.map((member) => {
          const date = memberDateLabel(locale, member);
          return (
            <li key={member.id} className="flex flex-col gap-3 rounded-lg border bg-card p-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0 space-y-1">
                <a
                  href={`/events/${member.slug}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`${labels.viewEvent}: ${member.eventName}`}
                  className="font-semibold text-foreground hover:underline"
                >
                  {member.eventName}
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
