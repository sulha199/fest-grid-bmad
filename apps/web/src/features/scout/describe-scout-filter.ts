import type { ScoutFilterParts, ScoutTimeWindow } from '@festgrid/shared-types';
import { describeScoutLocation, type ScoutLocationTextLabels } from './describe-scout-location';

export interface ScoutFilterTextLabels {
  /** The title of a filter with only a time or a place ("All events"). */
  allEvents: string;
  /** The text of an Anytime filter ("Anytime"). */
  anytime: string;
  time: Record<ScoutTimeWindow, string>;
  typeLabel: (value: string) => string;
  categoryLabel: (value: string) => string;
  location: ScoutLocationTextLabels;
  /** Between the pieces of the title and of the detail; " · " in both languages. */
  separator?: string;
}

export interface ScoutFilterText {
  title: string;
  detail: string;
}

/**
 * Story 16.10 (contracts 8.4): the two lines of a filter row. `title` = the keyword in quotes, the types, the categories; `detail` = the time
 * and the place with its radius. A filter with only a time or a place has the title "All events". The place part is `describeScoutLocation`
 * (Story 16.8), never a second writer. Pure: texts come in as labels. The result is never logged or sent anywhere (AD-73 rule 10).
 */
export function describeScoutFilter(
  filter: ScoutFilterParts,
  savedLocations: { id: string; name: string }[] | null,
  labels: ScoutFilterTextLabels,
): ScoutFilterText {
  const separator = labels.separator ?? ' · ';
  const keyword = filter.keyword?.trim();
  const titleParts = [
    keyword ? `"${keyword}"` : '',
    filter.types.map(labels.typeLabel).join(', '),
    filter.categories.map(labels.categoryLabel).join(', '),
  ].filter(Boolean);
  const detailParts = [
    filter.time ? labels.time[filter.time] : labels.anytime,
    describeScoutLocation({ location: filter.location, savedLocations }, labels.location),
  ];
  return { title: titleParts.length > 0 ? titleParts.join(separator) : labels.allEvents, detail: detailParts.join(separator) };
}
