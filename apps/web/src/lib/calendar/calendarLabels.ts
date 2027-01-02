import { createTranslator } from 'next-intl';
import type { CalendarEntryLabels } from '@festgrid/domain/events';
import en from '../../../locales/en.json';
import id from '../../../locales/id.json';

export type CalendarLocale = 'en' | 'id';

const MESSAGES = { en, id };
const INTL_LOCALE: Record<CalendarLocale, string> = { en: 'en-US', id: 'id-ID' };
// 2024-01-01 was a Monday.
const WEEK: Array<[string, number]> = [['MON', 1], ['TUE', 2], ['WED', 3], ['THU', 4], ['FRI', 5], ['SAT', 6], ['SUN', 7]];

export const toCalendarLocale = (value: string | null): CalendarLocale => (value === 'id' ? 'id' : 'en');
export const calendarIntlLocale = (locale: CalendarLocale) => INTL_LOCALE[locale];

/** The words written inside a calendar entry, in the language of the page it was added from. */
export function getCalendarEntryLabels(locale: CalendarLocale): CalendarEntryLabels {
  const messages = MESSAGES[locale];
  const t = createTranslator({ locale, messages, namespace: 'CalendarEntry' });
  const stage = createTranslator({ locale, messages, namespace: 'EventDetailsPage' });
  const weekday = new Intl.DateTimeFormat(INTL_LOCALE[locale], { weekday: 'long', timeZone: 'UTC' });
  return {
    linkIntro: t('linkIntro'),
    stage: t('stage'),
    time: t('time'),
    days: t('days'),
    performers: t('performers'),
    ticket: t('ticket'),
    organizer: t('organizer'),
    highlight: t('highlight'),
    about: t('about'),
    footer: t('footer'),
    noteNoTime: t('noteNoTime'),
    noteMonthOnly: t('noteMonthOnly'),
    noteNotEventDay: (name: string) => t('noteNotEventDay', { stage: name }),
    stages: {
      event: stage('stageMainEvent'),
      registration: stage('stageRegistration'),
      submission: stage('stageSubmission'),
      announcement: stage('stageAnnouncement'),
      preparation: stage('stagePreparation'),
    },
    daysOfWeek: Object.fromEntries(WEEK.map(([key, day]) => [key, weekday.format(new Date(Date.UTC(2024, 0, day)))])),
  };
}
