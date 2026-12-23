import { Info } from 'lucide-react';
import { cn } from '../../lib/utils';
import { DestinationCaution } from './DestinationCaution';
import type { RegistrationStatusBlockProps } from './RegistrationStatusBlock.types';

/**
 * Story 12.5a: what the bar's left block and the side card say under the Register button, top to bottom: the registration status (caption
 * and text, with the pulsing dot), one host line ("Opens {host}", or the caution text which contains the host), and for an option read from
 * an image the mark and a link to the original post. Props only, no `next-intl`; text is at least 12 px. Plain text, not a live region.
 */
export function RegistrationStatusBlock({ variant, status, hostText, caution, lowConfidence, className }: RegistrationStatusBlockProps) {
  const onBar = variant === 'bar';
  const textClass = onBar ? 'text-cta-bar-foreground' : 'text-card-foreground';
  const mutedClass = onBar ? 'text-cta-bar-foreground' : 'text-muted-foreground';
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
      {caution ? (
        <DestinationCaution kind={caution.kind} label={caution.label} tone={onBar ? 'onBar' : 'default'} className="[overflow-wrap:anywhere]" />
      ) : (
        hostText && <p className={cn('text-xs leading-4 [overflow-wrap:anywhere]', mutedClass)}>{hostText}</p>
      )}
      {lowConfidence && (
        // The mark text stays visible (a truncation to "Rea..." says nothing, and the mark is never colour alone): when the link does not fit beside
        // it, the link wraps to its own line, so this line is one or two lines tall and never truncates the link.
        <p className={cn('flex min-w-0 flex-wrap items-start gap-x-1 text-xs leading-4', mutedClass)}>
          <span className="inline-flex min-w-0 max-w-full items-start gap-1">
            <Info aria-hidden="true" className="mt-px h-3.5 w-3.5 shrink-0" />
            <span className="min-w-0 truncate">{lowConfidence.markText}</span>
          </span>
          {lowConfidence.postHref && (
            <a
              href={lowConfidence.postHref}
              target="_blank"
              rel="noopener noreferrer"
              className="shrink-0 whitespace-nowrap font-semibold underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {lowConfidence.postLinkLabel}
            </a>
          )}
        </p>
      )}
    </div>
  );
}
