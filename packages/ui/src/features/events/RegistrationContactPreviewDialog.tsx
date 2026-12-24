'use client';

import * as React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { ExternalLink, X } from 'lucide-react';
import { Button, BUTTON_PRESS_CLASS } from '../../core/ui/button';
import { IconButton } from '../../core/ui/icon-button';
import { OVERLAY_MODAL_Z } from '../../core/overlay-z';
import { cn } from '../../lib/utils';
import type { RegistrationContactPreviewDialogProps } from './RegistrationContactPreviewDialog.types';

// Text in square brackets is a placeholder the visitor fills in before sending (frames `sheet-*-message-preview`). The split keeps every
// character: the pieces joined are the message byte for byte, so the web still shows what the API composed and nothing else.
const PLACEHOLDER = /(\[[^\]\n]+\])/;

function MessageText({ message }: { message: string }) {
  return (
    <>
      {message.split(PLACEHOLDER).map((part, index) =>
        index % 2 === 1 ? (
          <mark
            key={index}
            data-message-placeholder=""
            className="rounded border border-ink bg-brand px-1 font-mono font-bold text-brand-foreground"
          >
            {part}
          </mark>
        ) : (
          part
        ),
      )}
    </>
  );
}

// A key or pointer press inside the dialog is the visitor's own: the close button no longer counts as "still on Radix's initial focus".
function clearInitialFocusMark(event: React.SyntheticEvent<HTMLElement>) {
  event.currentTarget.querySelector('[data-dialog-initial-focus]')?.removeAttribute('data-dialog-initial-focus');
}

/**
 * The WhatsApp message preview (Story 12.10 part B, B5; look of Story 12.6 Part C, frames `sheet-phone-message-preview` and
 * `sheet-desktop-message-preview`). Radix Dialog like `ConfirmActionDialog`: focus trap, Escape and overlay click close, focus returns to the
 * trigger. A yellow `bg-brand` header (the same colour in both themes, ink text) holds the title and a 44 px close button. The message is
 * shown as text, byte for byte as received, with square-bracket placeholders marked. "Open WhatsApp" is a plain anchor to the first-party
 * `/go/{id}` address (never next/link, never `wa.me`, no text in the address).
 */
export function RegistrationContactPreviewDialog({
  contentRef,
  open,
  onOpenChange,
  trigger,
  message,
  messageLang,
  openHref,
  title,
  description,
  messageLabel,
  openWhatsAppLabel,
  opensInNewTabLabel,
  cancelLabel,
  closeLabel,
  children,
}: RegistrationContactPreviewDialogProps) {
  const messageId = React.useId();
  // An empty message has nothing to preview: no dialog is offered (the tile also treats a blank message as missing).
  if (message.trim() === '') return null;
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className={`ph-no-capture fixed inset-0 ${OVERLAY_MODAL_Z} bg-black bg-opacity-50`} />
        <Dialog.Content
          ref={contentRef}
          data-registration-contact-dialog=""
          // The close button is "free" for the reveal's focus move only while it still holds Radix's own initial focus: the first key or pointer
          // press inside the dialog is the visitor's, so the marker goes (review of Part C).
          onKeyDownCapture={clearInitialFocusMark}
          // Escape in the first milliseconds, before Radix has attached this layer's own Escape listener, is answered here (the host sheet
          // ignores it while this dialog is open). Closing twice is harmless.
          onKeyDown={(event) => {
            if (event.key === 'Escape') onOpenChange(false);
          }}
          onPointerDownCapture={clearInitialFocusMark}
          className={`ph-no-capture fixed start-1/2 top-1/2 ${OVERLAY_MODAL_Z} flex max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-[420px] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-xl border-2 border-ink bg-card text-card-foreground shadow rtl:translate-x-1/2`}
        >
          <div className="flex shrink-0 items-center justify-between gap-2 border-b-2 border-ink bg-brand px-4 py-3 text-brand-foreground">
            <Dialog.Title className="min-w-0 text-base font-bold leading-normal">{title}</Dialog.Title>
            <Dialog.Close asChild>
              <IconButton
                label={closeLabel}
                data-dialog-initial-focus=""
                variant="outline"
                icon={<X className="h-5 w-5" />}
                className={cn(BUTTON_PRESS_CLASS, 'shrink-0 bg-card text-card-foreground hover:bg-accent hover:text-accent-foreground')}
              />
            </Dialog.Close>
          </div>
          <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
            <Dialog.Description className="text-xs leading-normal text-muted-foreground">{description}</Dialog.Description>
            <div role="group" aria-labelledby={messageId} className="flex flex-col gap-1">
              <span id={messageId} className="sr-only">
                {messageLabel}
              </span>
              <p
                lang={messageLang}
                className="whitespace-pre-wrap break-words rounded-lg border-2 border-ink bg-background p-3.5 text-[13px] font-medium leading-relaxed text-foreground"
              >
                <MessageText message={message} />
              </p>
            </div>
            {children}
            <div className="flex items-center gap-2.5 pt-1">
              <Dialog.Close asChild>
                <Button type="button" variant="outline" className="min-h-11 flex-1 text-[13px] font-bold">
                  {cancelLabel}
                </Button>
              </Dialog.Close>
              <Button
                asChild
                className="min-h-11 flex-1 gap-1.5 bg-pastel-mint [&_svg]:size-3.5 text-[13px] font-bold text-pastel-foreground hover:bg-highlight hover:text-highlight-foreground"
              >
                <a href={openHref} target="_blank" rel="noopener noreferrer" onClick={() => onOpenChange(false)}>
                  {openWhatsAppLabel}
                  <ExternalLink aria-hidden="true" className="h-3.5 w-3.5" />
                  <span className="sr-only"> {opensInNewTabLabel}</span>
                </a>
              </Button>
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
