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
