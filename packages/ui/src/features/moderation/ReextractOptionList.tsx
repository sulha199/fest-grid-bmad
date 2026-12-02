import { useId } from 'react';

export interface ReextractOptionListItem {
  /** Already translated type name (the caller resolves the enum through its locale namespace). */
  typeLabel: string;
  label: string | null;
  host: string | null;
  maskedPhone: string | null;
  lowConfidence: boolean;
}

export interface ReextractOptionListProps {
  options: ReextractOptionListItem[];
  labels: { heading: string; host: (host: string) => string; lowConfidence: string };
}

/** A visually hidden comma so a screen reader pauses between the parts of one row. */
function Sep() {
  return (
    <span className="sr-only" data-testid="option-sep">
      ,
    </span>
  );
}

/**
 * Read-only list of the registration options a re-extraction found (moderator preview).
 * Props only: no i18n, no data field names. The host is plain text, never a link.
 */
export function ReextractOptionList({ options, labels }: ReextractOptionListProps) {
  const headingId = useId();
  if (options.length === 0) return null;

  return (
    <div className="space-y-1">
      <p id={headingId} className="text-xs font-medium">
        {labels.heading}
      </p>
      {/* role="list" restores the list semantics that Safari with VoiceOver drops when preflight sets list-style: none */}
      <ul role="list" aria-labelledby={headingId} className="space-y-1">
        {options.map((option, index) => {
          const parts: React.ReactNode[] = [
            <span key="type" className="font-medium text-foreground">
              {option.typeLabel}
            </span>,
          ];
          if (option.label !== null) {
            parts.push(
              <span key="label" className="min-w-0 break-words">
                {option.label}
              </span>,
            );
          }
          if (option.host !== null) {
            parts.push(
              <span key="host" className="min-w-0 break-all">
                {labels.host(option.host)}
              </span>,
            );
          }
          if (option.maskedPhone !== null) {
            parts.push(
              <span key="phone" className="min-w-0 break-words">
                {option.maskedPhone}
              </span>,
            );
          }
          if (option.lowConfidence) {
            parts.push(
              <span key="low" className="rounded border px-2 py-0.5 text-xs font-medium text-foreground">
                {labels.lowConfidence}
              </span>,
            );
          }
          return (
            <li key={index} className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm text-muted-foreground">
              {parts.flatMap((part, i) => (i === 0 ? [part] : [<Sep key={`sep-${i}`} />, part]))}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
