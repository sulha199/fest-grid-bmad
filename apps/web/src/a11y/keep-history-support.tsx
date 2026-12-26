import React, { useRef, useState } from 'react';
import { NextIntlClientProvider } from 'next-intl';
import { KeepHistoryOffDialog } from '@/app/[locale]/settings/privacy/keep-history-off-dialog';
import { Switch } from '@/components/ui/switch';
import enMessages from '../../locales/en.json';

/** Story 15.3: the "Keep viewing history" switch with the real three-button dialog it opens when turned off. */
export function KeepHistoryHarness() {
  const [open, setOpen] = useState(false);
  const [keep, setKeep] = useState(true);
  const switchRef = useRef<HTMLButtonElement>(null);
  return (
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <p id="keep-label">Keep viewing history</p>
      <Switch ref={switchRef} checked={keep} onCheckedChange={(checked) => (checked ? setKeep(true) : setOpen(true))} aria-labelledby="keep-label" />
      <KeepHistoryOffDialog
        open={open}
        returnFocusRef={switchRef}
        onChoose={() => { setKeep(false); setOpen(false); }}
        onCancel={() => setOpen(false)}
      />
    </NextIntlClientProvider>
  );
}
