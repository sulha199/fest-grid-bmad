import { ExternalLink, Globe } from 'lucide-react';
import { cn } from '../../lib/utils';
import { BUTTON_PRESS_CLASS } from '../../core/ui/button';
import { DestinationCaution } from './DestinationCaution';
import { RegistrationStatusBlock } from './RegistrationStatusBlock';
import type { RegistrationOptionRowProps } from './RegistrationOptionRow.types';

// One box for the row and its skeleton, so the loading state is the same size as a row's frame (Story 12.6 AC 7).
const ROW_BOX_CLASS = 'flex min-w-0 flex-col gap-2.5 rounded-lg border-2 border-ink p-3.5 shadow';

/**
 * Story 12.6 Part A: one row of the sheet of registration options. Props only. The one action is a plain anchor to `/go/{id}` (never
 * `next/link`, never an organizer address, AD-57), built here from the opaque id. The low-confidence post link is a SIBLING of that anchor,
 * drawn by `RegistrationStatusBlock` (the one exempt anchor of the outbound-link ratchet), so no link nests in another (A-5). A closed
 * row is dimmed from tokens (never `opacity-*` on text, A-2), never hidden, and keeps its link.
 */
export function RegistrationOptionRow({
  optionId,
  title,
  chip,
  hostText,
  caution,
  lowConfidence,
  closed,
  closedText,
  actionLabel,
  linkOpensNewTabLabel,
}: RegistrationOptionRowProps) {
  const name = [actionLabel, title, hostText, linkOpensNewTabLabel].filter(Boolean).join(' ');
  return (
    <li
      data-registration-option-row=""
      data-closed={closed ? 'true' : undefined}
      className={cn(ROW_BOX_CLASS, closed ? 'bg-muted text-muted-foreground' : 'bg-card text-card-foreground')}
    >
      <h3 className="min-w-0 text-[15px] font-bold leading-snug [overflow-wrap:anywhere]">{title}</h3>
      {(chip || closed) && (
        <div className="flex flex-wrap items-center gap-1.5">
          {chip && (
            <span
              data-chip={chip.tone}
              className={cn(
                'rounded border-2 border-ink px-2 py-0.5 font-mono text-[11px] font-bold leading-normal',
                chip.tone === 'open' ? 'bg-background text-foreground' : 'bg-muted text-muted-foreground',
              )}
            >
              {chip.text}
            </span>
          )}
          {closed && <span className="text-xs font-semibold leading-4">{closedText}</span>}
        </div>
      )}
      {hostText && (
        <p className="flex min-w-0 items-start gap-1.5 font-mono text-xs leading-normal [overflow-wrap:anywhere]">
          <Globe aria-hidden="true" className="mt-px h-3.5 w-3.5 shrink-0" />
          <span className="min-w-0">{hostText}</span>
        </p>
      )}
      {caution && (
        <div className="flex items-center rounded-md border-2 border-ink bg-pastel-amber px-2.5 py-2 text-pastel-foreground">
          <DestinationCaution kind={caution.kind} label={caution.label} className="font-bold leading-normal text-pastel-foreground [overflow-wrap:anywhere]" />
        </div>
      )}
      {lowConfidence && <RegistrationStatusBlock variant="sheet" status={null} hostText={null} caution={null} lowConfidence={lowConfidence} />}
      <a
        href={`/go/${optionId}`}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={name}
        className={cn(
          'inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-md border-2 border-ink px-4 py-2 text-sm font-bold leading-normal',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 transition-[transform,box-shadow,background-color,color] motion-reduce:transition-none',
          BUTTON_PRESS_CLASS,
          closed ? 'bg-card text-card-foreground hover:bg-accent hover:text-accent-foreground' : 'bg-brand text-brand-foreground hover:bg-highlight hover:text-highlight-foreground',
        )}
      >
        <span className="min-w-0 text-center">{actionLabel}</span>
        <ExternalLink aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
      </a>
    </li>
  );
}

/** The loading row: the same box as a row, three bars and the 44 px action, `aria-hidden` (the sheet's status container is the one name). */
export function RegistrationOptionRowSkeleton() {
  return (
    <li aria-hidden="true" data-registration-option-row-skeleton="" className={cn(ROW_BOX_CLASS, 'bg-card motion-safe:animate-pulse')}>
      <div className="h-5 w-1/2 rounded bg-muted" />
      <div className="flex gap-2">
        <div className="h-6 w-20 rounded bg-muted" />
      </div>
      <div className="h-[18px] w-36 rounded bg-muted" />
      <div className="h-11 w-full rounded-md bg-muted" />
    </li>
  );
}
