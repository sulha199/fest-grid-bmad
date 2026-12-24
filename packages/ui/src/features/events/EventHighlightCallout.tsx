import React from 'react';
import { Banknote, BadgePercent, CalendarRange, Gift, Layers, Mic, Sparkles, Ticket, Trophy, type LucideIcon } from 'lucide-react';

/** The kind of a highlight entry, as the API sends it (`HighlightKind`); an unknown or missing kind gets the neutral fallback icon. */
export type HighlightEntryKind = 'TIERS' | 'PROGRAMME' | 'PRIZE' | 'PERFORMERS' | 'PROMO' | 'FREE' | 'PRICE_HOOK' | 'INCLUSIONS';

export interface HighlightEntryView {
  kind?: string | null;
  text: string;
}

export interface EventHighlightCalloutProps {
  /** The ordered entries with their kind (`events.highlightEntries`, owner decision HA, 2026-12-18). Preferred when present. */
  highlightEntries?: HighlightEntryView[] | null;
  /** Fallback when there are no entries: the card text (`events.highlight`). */
  highlight?: string | null;
  /** Fallback when there are no entries: the ordered strings (`events.highlightItems`); shown with the neutral icon. */
  highlightItems?: string[] | null;
  /** The region's accessible name ("Highlights"); the callout shows no label saying what kind of highlight it is. */
  regionLabel: string;
}

/** Icon per kind, from the composer's rungs (Story 11.25, Task 10). */
const KIND_ICON: Record<HighlightEntryKind, LucideIcon> = {
  PRIZE: Trophy,
  TIERS: Layers,
  PROGRAMME: CalendarRange,
  PERFORMERS: Mic,
  PROMO: BadgePercent,
  FREE: Ticket,
  PRICE_HOOK: Banknote,
  INCLUSIONS: Gift,
};

const TILE = 'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg';
/** Green only for the prize kind (opaque classes so token-contrast.test.ts can compute the pair); every other kind is neutral. */
const PRIZE_TILE = `${TILE} bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300`;
const NEUTRAL_TILE = `${TILE} border bg-background text-foreground`;

/** The outline icon of a highlight kind (the neutral sparkle for an unknown or missing kind). The grid card footer has its own solid set, `SolidIcon.tsx`, with the same kind pairing. */
export const highlightKindIcon = (kind?: string | null): LucideIcon => (kind && Object.prototype.hasOwnProperty.call(KIND_ICON, kind) ?KIND_ICON[kind as HighlightEntryKind] : Sparkles);

/**
 * Story 11.25 (PB3, owner requests Z2 and decision HA): the highlight callout. One row per entry in an ordered list: an icon tile for the
 * entry's kind and its text; the first row is the title row (`text-base font-bold`), the others `text-sm text-muted-foreground`. The
 * container stays `bg-muted` for every event; only the prize tile is green. Without entries the strings of `highlightItems` are shown with
 * the neutral icon, and without those the card text `highlight` alone. Tokens only. The icons are decorative; the text is read once.
 */
export const EventHighlightCallout: React.FC<EventHighlightCalloutProps> = ({ highlightEntries, highlight, highlightItems, regionLabel }) => {
  const fromEntries = (highlightEntries ?? []).map((entry) => ({ kind: entry.kind ?? null, text: entry.text.trim() })).filter((entry) => entry.text !== '');
  const fromItems = (highlightItems ?? []).map((item) => ({ kind: null, text: item.trim() })).filter((entry) => entry.text !== '');
  const title = highlight?.trim() || null;
  const rows: Array<{ kind: string | null; text: string }> = fromEntries.length > 0 ? fromEntries : fromItems.length > 0 ? fromItems : title ? [{ kind: null, text: title }] : [];
  if (rows.length === 0) return null;
  return (
    <section aria-label={regionLabel} className="rounded-xl bg-muted p-3.5 text-foreground">
      <ol className="flex flex-col gap-2.5">
        {rows.map((row, idx) => {
          const Icon = highlightKindIcon(row.kind);
          return (
            <li key={`${idx}-${row.text}`} className="flex items-start gap-3">
              <span className={row.kind === 'PRIZE' ? PRIZE_TILE : NEUTRAL_TILE} data-kind={row.kind ?? undefined}>
                <Icon className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className={`min-w-0 break-words ${idx === 0 ? 'pt-1 text-base font-bold text-foreground' : 'pt-1.5 text-sm text-muted-foreground'}`}>{row.text}</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
};
