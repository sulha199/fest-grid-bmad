/**
 * Story 11.33 part B: the resolvers behind `EventCardLabels.monthDateLabel`, `monthDateSentence` and `statusThisMonth`, built once from the
 * `EventCard` translations and spread into the `cardLabels` of every list page (never copied per page), like `buildDummyDateCardLabel`.
 * The card gives the label its short month and year ("May 2027"); a stage other than `event` and `other` gets its stage word first.
 */
export type MonthDateCardTranslator = (key: string, values?: Record<string, string>) => string;

const KEY_BY_STAGE: Record<string, string> = {
  registration: 'monthDateLabelRegistration',
  announcement: 'monthDateLabelAnnouncement',
  preparation: 'monthDateLabelPreparation',
  submission: 'monthDateLabelSubmission',
};

export function buildMonthDateCardLabels(tEventCard: MonthDateCardTranslator) {
  return {
    monthDateLabel: (stage: string, month: string): string =>
      tEventCard(Object.hasOwn(KEY_BY_STAGE, stage) ? KEY_BY_STAGE[stage] : 'monthDateLabel', { month }),
    monthDateSentence: (month: string): string => tEventCard('monthDateSentence', { month }),
    statusThisMonth: tEventCard('statusThisMonth'),
  };
}
