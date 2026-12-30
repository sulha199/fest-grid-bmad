/** `YYYY-MM-DD` read as that calendar day, never shifted by the viewer's time zone. An unreadable value is shown as it is, never thrown. */
export function formatDay(locale: string, day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? day : new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(date);
}

/** One day, or "start – end" when the end is a different day; `null` without a start. The one helper of the list, the detail and the members. */
export function dayRangeLabel(locale: string, start?: string | null, end?: string | null): string | null {
  if (!start) return null;
  return end && end !== start ? `${formatDay(locale, start)} – ${formatDay(locale, end)}` : formatDay(locale, start);
}

/** The message key of each kind and source the web knows. A value the API adds later has no key here: `groupValueLabel` shows a fallback. */
export const KIND_KEY = { SERIES: 'eventGroupsKindSeries', PROGRAMME: 'eventGroupsKindProgramme', ACTIVITY: 'eventGroupsKindActivity' } as const;
export const SOURCE_KEY = {
  SERIES_EXACT: 'eventGroupsSourceSeriesExact',
  SERIES_CONTAINMENT: 'eventGroupsSourceSeriesContainment',
  SERIES_CROSS_ACCOUNT: 'eventGroupsSourceSeriesCrossAccount',
  PROGRAMME_TITLE: 'eventGroupsSourceProgrammeTitle',
  ACTIVITY_TYPE: 'eventGroupsSourceActivityType',
} as const;

type KeyOf<M> = M[keyof M];
export type GroupLabelTranslate = {
  (key: KeyOf<typeof KIND_KEY> | KeyOf<typeof SOURCE_KEY>): string;
  (key: 'eventGroupsUnknownValue', values: { value: string }): string;
};

/** The label of a kind or source code; a code with no key (a later detector) reads "Other (CODE)" instead of breaking the screen. */
export function groupValueLabel(t: GroupLabelTranslate, map: Record<string, string>, code: string): string {
  const key = Object.hasOwn(map, code) ? map[code] : undefined;
  return key ? t(key as KeyOf<typeof KIND_KEY>) : t('eventGroupsUnknownValue', { value: code });
}
