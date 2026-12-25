import { Info } from 'lucide-react';
import { cn } from '../../lib/utils';
import { DestinationCaution } from './DestinationCaution';
import type { RegistrationStatusBlockProps } from './RegistrationStatusBlock.types';

/**
 * Story 12.5a: what the side card says under the Register button (the bar uses it only for the low-confidence line), top to bottom: the registration status (caption
 * and text, with the pulsing dot), one host line ("Opens {host}", or the caution text which contains the host), and for an option read from
 * an image the mark and a link to the original post. Props only, no `next-intl`; text is at least 12 px. Plain text, not a live region.
 */
export function RegistrationStatusBlock({ variant, status, hostText, caution, lowConfidence, fromPriceText = null, className }: RegistrationStatusBlockProps) {
  const onBar = variant === 'bar';
  const textClass = onBar ? 'text-cta-bar-foreground' : 'text-card-foreground';
  const mutedClass = onBar ? 'text-cta-bar-foreground' : 'text-muted-foreground';
  // The ONE anchor to the original post of this file (the exempt `lowConfidence.postHref` of the outbound-link ratchet): the sheet's dashed box
  // and the inline run of the bar and the side card both use it, so a second destination never appears here.
  const onSheet = variant === 'sheet';
  const postLink = lowConfidence?.postHref ? (
    <a
      href={lowConfidence.postHref}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(
        "relative whitespace-nowrap font-semibold underline underline-offset-2 after:absolute after:inset-x-0 after:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        // 44 px hit area. On the bar it reaches upward only, so it never covers the Register button under the line.
        onBar ? 'after:bottom-0 after:h-11' : 'after:-inset-y-3.5',
        onSheet && 'font-bold decoration-2 decoration-secondary',
      )}
    >
      {lowConfidence.postLinkLabel}
    </a>
  ) : null;
  return (
    <div data-registration-status-block={variant} className={cn('flex min-w-0 flex-col gap-0.5', className)}>
      {status && (
        <div className="min-w-0">
          {status.caption && (
            <p className={cn('truncate text-xs font-semibold uppercase leading-4 tracking-wide', textClass, onBar && 'max-[359px]:hidden')}>{status.caption}</p>
          )}
          <p className={cn('flex min-w-0 items-start gap-1.5 text-xs font-bold leading-4', textClass)}>
            <span aria-hidden="true" className="mt-0.5 size-2.5 shrink-0 rounded-full border border-ink bg-brand motion-safe:animate-pulse" />
            <span className="min-w-0 line-clamp-2">{status.text}</span>
          </p>
        </div>
      )}
      {fromPriceText && variant === 'aside' && (
        <p data-from-price className="mt-0.5 font-mono text-xs font-normal leading-normal text-foreground">
          {fromPriceText}
        </p>
      )}
      {caution ? (
        <DestinationCaution kind={caution.kind} label={caution.label} tone={onBar ? 'onBar' : 'default'} className="[overflow-wrap:anywhere]" />
      ) : (
        hostText && <p className={cn('text-xs leading-4 [overflow-wrap:anywhere]', mutedClass)}>{hostText}</p>
      )}
      {lowConfidence && variant === 'sheet' && (
        // The frame `sheet-phone-states` (owner answer 2026-12-24, "match #2 only"): a dashed ink box on the page fill, the mark at the start and the
        // link at the end, wrapping when they do not fit. Text stays 12 px with token colours; the link keeps its 44 px hit area.
        <div
          data-registration-lowconf-box=""
          className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-md border-2 border-dashed border-ink bg-background px-2.5 py-2 text-xs font-semibold leading-normal text-foreground"
        >
          <span className="flex min-w-0 items-center gap-1.5 [overflow-wrap:anywhere]">
            <Info aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
            <span className="min-w-0">{lowConfidence.markText}</span>
          </span>
          {postLink}
        </div>
      )}
      {lowConfidence && variant !== 'sheet' && (
        // The mark text and the link flow as one inline run (review of Story 12.5a: shorter than a mark line plus a wrapped link line), so the
        // line is as tall as its text needs; the mark is never truncated and never colour alone. The link keeps a 44 px hit area (`after:`).
        <p className={cn('min-w-0 text-xs leading-4 [overflow-wrap:anywhere]', mutedClass)}>
          <Info aria-hidden="true" className="me-1 inline h-3.5 w-3.5 align-text-bottom" />
          <span>{lowConfidence.markText}</span>
          {postLink && (
            <>
              {' '}
              {postLink}
            </>
          )}
        </p>
      )}
    </div>
  );
}
