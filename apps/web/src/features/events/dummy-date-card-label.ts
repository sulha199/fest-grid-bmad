/**
 * Story 11.14: the resolver behind `EventCardLabels.dummyDateLabel`, built once from the `EventCard` translations and spread into the
 * `cardLabels` of every list page (never copied per page). The card gives it the stage and its own short day ("Nov 6", "6 Nov").
 */
export type DummyDateCardTranslator = (key: string, values?: Record<string, string>) => string;

const KEY_BY_STAGE: Record<string, string> = {
  registration: 'dummyDateLabelRegistration',
  announcement: 'dummyDateLabelAnnouncement',
  preparation: 'dummyDateLabelPreparation',
  submission: 'dummyDateLabelSubmission',
};

export function buildDummyDateCardLabel(tEventCard: DummyDateCardTranslator): (stage: string, date: string) => string | null {
  return (stage, date) => {
    const key = Object.hasOwn(KEY_BY_STAGE, stage) ? KEY_BY_STAGE[stage] : null;
    return key ? tEventCard(key, { date }) : null;
  };
}
