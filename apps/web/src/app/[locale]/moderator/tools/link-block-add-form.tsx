import React, { useEffect, useId, useRef, useState } from 'react';
import { Button } from '@festgrid/ui';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { validateBlockInput, type BlockKind, type ErrorKey, type FieldProblem, type ValidatedInput } from './link-blocks-model';

export type LinkBlockFormLabels = {
  heading: string;
  legend: string;
  kindHost: string;
  kindLink: string;
  hostLabel: string;
  hostHint: string;
  linkLabel: string;
  linkHint: string;
  reasonLabel: string;
  reasonHint: string;
  reasonCount: (count: number) => string;
  addButton: string;
  errors: Record<ErrorKey, string>;
};

type Valid = Extract<ValidatedInput, { ok: true }>;
/** Resolves to a problem to show inline, or `null` after a successful add (the form is then cleared). */
export type SubmitResult = FieldProblem | { field: 'form'; key: ErrorKey } | null;

const INPUT_CLASS =
  'min-h-11 w-full rounded-md border-2 border-field-border bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-[invalid=true]:border-destructive';
const OPTION_CLASS = 'flex min-h-11 min-w-11 cursor-pointer items-center gap-2 text-sm';

export function LinkBlockAddForm({
  labels,
  disabled,
  onSubmit,
}: {
  labels: LinkBlockFormLabels;
  disabled: boolean;
  onSubmit: (valid: Valid) => Promise<SubmitResult>;
}) {
  const uid = useId();
  const [kind, setKind] = useState<BlockKind>('HOST');
  const [value, setValue] = useState('');
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState<SubmitResult>(null);
  const valueRef = useRef<HTMLInputElement>(null);
  const reasonRef = useRef<HTMLInputElement>(null);
  const formErrorRef = useRef<HTMLParagraphElement>(null);
  const submitting = useRef(false);

  const valueId = `${uid}-value`;
  const reasonId = `${uid}-reason`;
  const valueHintId = `${valueId}-hint`;
  const valueErrorId = `${valueId}-error`;
  const reasonHintId = `${reasonId}-hint`;
  const reasonErrorId = `${reasonId}-error`;
  const valueError = problem?.field === 'value' ? labels.errors[problem.key] : null;
  const reasonError = problem?.field === 'reason' ? labels.errors[problem.key] : null;
  const formError = problem?.field === 'form' ? labels.errors[problem.key] : null;

  // The first invalid field takes focus; a form-level message (refused, generic) is not tied to a field, so the message itself does. An effect,
  // not a timer (FIND-261224-tm2): it runs after the error text is in the page, while a `setTimeout(0)` can run before React has rendered it and
  // then focuses nothing. Every submit makes a new `problem` object, so the same refusal twice focuses twice.
  useEffect(() => {
    if (!problem) return;
    (problem.field === 'form' ? formErrorRef : problem.field === 'reason' ? reasonRef : valueRef).current?.focus();
  }, [problem]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const checked = validateBlockInput(kind, value, reason);
    if (!checked.ok) {
      setProblem(checked.problem);
      return;
    }
    // A second Enter or click before the request returns must not send a second request (state is not updated yet in the same tick).
    if (submitting.current) return;
    submitting.current = true;
    let result: SubmitResult;
    try {
      result = await onSubmit(checked);
    } catch {
      // A rejection must not leave the form silent with its values kept and an unhandled rejection: say it at form level.
      result = { field: 'form', key: 'errorGeneric' };
    } finally {
      submitting.current = false;
    }
    setProblem(result);
    if (result === null) {
      setValue('');
      setReason('');
      setTimeout(() => valueRef.current?.focus(), 0);
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="ph-no-capture space-y-4 rounded-lg border-2 border-ink bg-card p-4 shadow" data-testid="link-block-form">
      <h2 className="text-lg font-semibold">{labels.heading}</h2>
      <fieldset className="min-w-0 space-y-2">
        <legend className="text-sm font-medium">{labels.legend}</legend>
        <RadioGroup
          value={kind}
          onValueChange={(next) => {
            setKind(next as BlockKind);
            // The typed text belongs to the other kind: a pasted `/go/` address read as a host would reduce to the site's own host.
            setValue('');
            setProblem(null);
          }}
          className="flex flex-col gap-2 sm:flex-row sm:gap-6"
        >
          <label htmlFor={`${uid}-host`} className={OPTION_CLASS}>
            <RadioGroupItem value="HOST" id={`${uid}-host`} />
            {labels.kindHost}
          </label>
          <label htmlFor={`${uid}-link`} className={OPTION_CLASS}>
            <RadioGroupItem value="LINK" id={`${uid}-link`} />
            {labels.kindLink}
          </label>
        </RadioGroup>
      </fieldset>

      <div className="space-y-1">
        <label htmlFor={valueId} className="text-sm font-medium">{kind === 'HOST' ? labels.hostLabel : labels.linkLabel}</label>
        <input
          id={valueId}
          ref={valueRef}
          type="text"
          inputMode={kind === 'HOST' ? 'url' : undefined}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          aria-invalid={valueError ? true : undefined}
          aria-describedby={valueError ? `${valueHintId} ${valueErrorId}` : valueHintId}
          className={INPUT_CLASS}
        />
        <p id={valueHintId} className="text-xs text-muted-foreground">{kind === 'HOST' ? labels.hostHint : labels.linkHint}</p>
        {valueError && <p id={valueErrorId} className="text-sm font-medium text-destructive dark:text-red-400">{valueError}</p>}
      </div>

      <div className="space-y-1">
        <label htmlFor={reasonId} className="text-sm font-medium">{labels.reasonLabel}</label>
        <input
          id={reasonId}
          ref={reasonRef}
          type="text"
          autoComplete="off"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          aria-invalid={reasonError ? true : undefined}
          aria-describedby={reasonError ? `${reasonHintId} ${reasonErrorId}` : reasonHintId}
          className={INPUT_CLASS}
        />
        <p id={reasonHintId} className="flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
          <span>{labels.reasonHint}</span>
          <span>{labels.reasonCount(reason.trim().length)}</span>
        </p>
        {reasonError && <p id={reasonErrorId} className="text-sm font-medium text-destructive dark:text-red-400">{reasonError}</p>}
      </div>

      {formError && <p ref={formErrorRef} tabIndex={-1} role="alert" className="text-sm font-medium text-destructive focus:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-red-400">{formError}</p>}

      <Button type="submit" className="min-h-11 w-full sm:w-auto" disabled={disabled}>{labels.addButton}</Button>
    </form>
  );
}
