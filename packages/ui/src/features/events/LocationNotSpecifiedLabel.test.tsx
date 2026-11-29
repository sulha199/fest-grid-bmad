/// <reference types="@testing-library/jest-dom" />
import React from 'react';
import { render, screen, cleanup } from '@testing-library/react';
import { describe, it, expect, afterEach } from 'vitest';
import { LOCATION_NOT_SPECIFIED } from '@festgrid/domain/events';
import { EventCard } from './EventCard';
import { EventCardCompact } from './EventCardCompact';
import { EventCardCalendarGridItem } from './EventCardCalendarGridItem';
import { LocationNotSpecifiedLabelProvider } from './LocationNotSpecifiedLabel';

// Story 11.19 AC 11a: the stored placeholder is shown as a localized label on every card surface.
describe('Location not specified label on cards (Story 11.19, AC 11a)', () => {
  afterEach(cleanup);

  const compactProps = {
    eventName: 'Fest',
    isMainSchedule: true,
    dateBoxMonth: 'AUG',
    dateBoxDay: '15',
    dateBoxTillLabel: 'till',
    eventStartDate: '2026-08-15',
    eventStartTime: '18:00',
    locale: 'en-US',
    timezone: 'UTC',
    onClick: () => {},
    favoriteToggleLabel: 'Toggle favorite',
  };

  const surfaces: Array<[string, (loc: string) => React.ReactElement]> = [
    ['EventCard', (loc) => <EventCard eventName="Fest" startDate={new Date('2026-08-15T18:00:00Z')} locationName={loc} />],
    ['EventCardCompact', (loc) => <EventCardCompact {...compactProps} locationName={loc} />],
    ['EventCardCalendarGridItem', (loc) => <EventCardCalendarGridItem eventName="Fest" location={loc} isMultiDay={false} />],
  ];

  for (const [name, make] of surfaces) {
    it(`${name}: shows the localized label from the provider, not the stored string`, () => {
      render(<LocationNotSpecifiedLabelProvider label="Lokasi tidak disebutkan">{make(LOCATION_NOT_SPECIFIED)}</LocationNotSpecifiedLabelProvider>);
      expect(screen.getByText('Lokasi tidak disebutkan')).toBeInTheDocument();
      expect(screen.queryByText(LOCATION_NOT_SPECIFIED)).toBeNull();
    });

    it(`${name}: shows the English default without a provider`, () => {
      render(make(LOCATION_NOT_SPECIFIED));
      expect(screen.getByText('Location not specified')).toBeInTheDocument();
    });

    it(`${name}: a real location is shown unchanged`, () => {
      render(<LocationNotSpecifiedLabelProvider label="X">{make('Central Park')}</LocationNotSpecifiedLabelProvider>);
      expect(screen.getByText('Central Park')).toBeInTheDocument();
      expect(screen.queryByText('X')).toBeNull();
    });
  }
});
