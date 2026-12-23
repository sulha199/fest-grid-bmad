import { TriangleAlert } from 'lucide-react';
import { cn } from '../../lib/utils';

export interface DestinationCautionProps {
  /** Only the kinds that hide their target get a mark; a DIRECT option renders nothing of this component. */
  kind: 'SHORTENER' | 'LINK_HUB';
  /** The full, already translated text (for example "Opens another page via {host}"); built by the caller, never here. */
  label: string;
  /** `onBar`: the text colour of the dark coral action bar (muted text fails 4.5:1 there). */
  tone?: 'default' | 'onBar';
  className?: string;
}

/**
 * Story 12.3a part B: a caution mark for a registration option whose destination is a link shortener or a link hub.
 * Purely presentational: no state, no hook, no handler, not a control, so it never blocks or delays the click of the
 * control around it. Never colour alone: the icon is decorative (`aria-hidden`) and the visible text is the accessible
 * name. It says nothing about the option being checked or trusted.
 */
export function DestinationCaution({ kind, label, tone = 'default', className }: DestinationCautionProps) {
  return (
    <span data-destination-kind={kind} className={cn('inline-flex min-w-0 items-start gap-1 text-xs leading-4', tone === 'onBar' ? 'text-cta-bar-foreground' : 'text-muted-foreground', className)}>
      <TriangleAlert aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
      {/* Wraps, never truncates: the host is the end of the sentence and is what the mark is about. */}
      <span className="min-w-0 break-words">{label}</span>
    </span>
  );
}
