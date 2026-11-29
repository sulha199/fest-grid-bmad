'use client';

import { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { LocationNotSpecifiedLabelProvider } from '@festgrid/ui';

/** Story 11.19 (AC 11a): supplies the localized "Location not specified" label to all event cards. */
export function LocationNotSpecifiedProvider({ children }: { children: ReactNode }) {
  const t = useTranslations('EventCard');
  return (
    <LocationNotSpecifiedLabelProvider label={t('locationNotSpecified')}>
      {children}
    </LocationNotSpecifiedLabelProvider>
  );
}
