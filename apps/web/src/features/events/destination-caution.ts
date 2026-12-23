import { useTranslations } from 'next-intl';
import type { DestinationKind } from '@festgrid/domain/events';

/** What `DestinationCaution` (packages/ui) needs: only a kind that hides its target, and the finished text. */
export interface DestinationCautionProps {
  kind: Exclude<DestinationKind, 'DIRECT'>;
  label: string;
}

type Translate = (key: 'destinationCautionText', values: { host: string }) => string;

/**
 * Story 12.3a part B. Builds the props of the caution mark from the kind and the host of a registration option.
 * A DIRECT option, or an option with no host to name, gets no mark (null): it looks as before. Pure, so it is tested
 * with a fake translate function; the text lives in `EventDetailsPage.destinationCautionText` (EN and ID).
 */
export function buildDestinationCaution(
  kind: DestinationKind,
  host: string | null | undefined,
  t: Translate,
): DestinationCautionProps | null {
  const name = host?.trim();
  if ((kind !== 'SHORTENER' && kind !== 'LINK_HUB') || !name) return null;
  return { kind, label: t('destinationCautionText', { host: name }) };
}

/** The same, bound to the active locale; still unused: Story 12.5a (Register action) calls `buildDestinationCaution` directly, the sheet of Story 12.6 may use this hook (backlog row `FIND-261220-mnl`). */
export function useDestinationCaution() {
  const t = useTranslations('EventDetailsPage');
  return (kind: DestinationKind, host: string | null | undefined) => buildDestinationCaution(kind, host, t as Translate);
}
