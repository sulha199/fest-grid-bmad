import React, { useState } from 'react';
import { CalendarExportSheet } from '@/features/events/CalendarExportSheet';
import type { CalendarPlatform } from '@/lib/calendar/detectCalendarPlatform';
import en from '../../locales/en.json';

const ns = en.EventDetailsPage;

export const calendarSheetTitle = ns.calendarSheetTitle;

/** The sheet with the real English strings, two schedules, opened by a button that gets the focus back. */
export function CalendarSheetHarness({ platform, initiallyOpen = true }: { platform: CalendarPlatform; initiallyOpen?: boolean }) {
  const [open, setOpen] = useState(initiallyOpen);
  const opener = React.useRef<HTMLButtonElement>(null);
  return (
    <>
      <button ref={opener} type="button" onClick={() => setOpen(true)}>
        Open calendar choices
      </button>
      <CalendarExportSheet
        open={open}
        onOpenChange={setOpen}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          opener.current?.focus();
        }}
        platform={platform}
        eventId="evt_1"
        eventSlug="jazz-night"
        locale="en"
        schedules={[
          { id: 's1', heading: 'Morning', dateText: 'Sat, Nov 7, 2026', title: 'Morning' },
          { id: 's2', heading: 'Evening', dateText: 'Sun, Nov 8, 2026', title: 'Evening' },
        ]}
        labels={{
          title: ns.calendarSheetTitle,
          hints: { ios: ns.calendarSheetHintIos, android: ns.calendarSheetHintAndroid, desktop: ns.calendarSheetHintDesktop },
          options: { apple: ns.calendarOptionApple, google: ns.calendarOptionGoogle, outlook: ns.calendarOptionOutlook, file: ns.calendarOptionFile },
          allApple: ns.calendarAllApple,
          allFile: ns.calendarAllFile,
          close: ns.calendarSheetClose,
          opensNewTab: ns.linkOpensNewTabLabel,
          stages: {},
        }}
        onSelect={() => {}}
      />
    </>
  );
}
