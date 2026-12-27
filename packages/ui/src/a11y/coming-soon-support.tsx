import React from 'react';
import { ComingSoonDialog } from '../core/coming-soon-dialog';
import type { ComingSoonDialogProps } from '../core/coming-soon-dialog.types';

export const comingSoonLabels: ComingSoonDialogProps['labels'] = {
  proBadge: 'PRO',
  switchLabel: 'Tell me when it is ready',
  switchOn: 'On',
  switchOff: 'Off',
  hintOn: 'We will tell you when it is ready.',
  hintOff: 'Turn on to be told when it is ready.',
  error: 'Could not save. Try again.',
  loadError: 'Could not load your choice. Close this and try again.',
  close: 'Close',
};

export function comingSoonProps(over: Partial<ComingSoonDialogProps> = {}): ComingSoonDialogProps {
  return {
    featureId: 'scout_extra_filter',
    open: true,
    onOpenChange: () => {},
    title: 'More filters are coming soon',
    description: 'You will be able to save more filters.',
    showProBadge: true,
    interested: false,
    interestStatus: 'ready',
    onInterestedChange: () => {},
    labels: comingSoonLabels,
    ...over,
  };
}

/** An opener button plus the dialog, with its own open state. */
export function ComingSoonHarness({ over = {}, onOpenChangeSpy }: { over?: Partial<ComingSoonDialogProps>; onOpenChangeSpy?: (open: boolean) => void }) {
  const [open, setOpen] = React.useState(false);
  return (
    <div>
      <button type="button" onClick={() => setOpen(true)}>Open popup</button>
      <ComingSoonDialog {...comingSoonProps(over)} open={open} onOpenChange={(next) => { onOpenChangeSpy?.(next); setOpen(next); }} />
    </div>
  );
}
