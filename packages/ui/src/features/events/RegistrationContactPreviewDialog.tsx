'use client';

import * as React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Button } from '../../core/ui/button';
import { OVERLAY_MODAL_Z } from '../../core/overlay-z';
import type { RegistrationContactPreviewDialogProps } from './RegistrationContactPreviewDialog.types';

/**
 * The WhatsApp message preview (Story 12.10 part B, B5). Radix Dialog like `ConfirmActionDialog`: focus trap, Escape and overlay click
 * close, focus returns to the trigger. The message is shown as text, byte for byte as received. "Open WhatsApp" is a plain anchor to the
 * first-party `/go/{id}` address (never next/link, never `wa.me`, no text in the address).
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
  children,
}: RegistrationContactPreviewDialogProps) {
  const messageId = React.useId();
  // An empty message has nothing to preview: no dialog is offered (the tile also treats a blank message as missing).
  if (message.trim() === '') return null;
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className={`fixed inset-0 ${OVERLAY_MODAL_Z} bg-black bg-opacity-50`} />
        <Dialog.Content
          ref={contentRef}
          data-registration-contact-dialog=""
          className={`fixed start-1/2 top-1/2 ${OVERLAY_MODAL_Z} grid max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)_auto] rounded-lg bg-card text-foreground shadow-xl rtl:translate-x-1/2`}
        >
          <div className="flex min-h-0 flex-col gap-3 overflow-y-auto p-6">
            <Dialog.Title className="text-lg font-semibold">{title}</Dialog.Title>
            <Dialog.Description className="text-sm text-muted-foreground">{description}</Dialog.Description>
            <div role="group" aria-labelledby={messageId} className="flex flex-col gap-1">
              <span id={messageId} className="text-xs font-semibold text-muted-foreground">
                {messageLabel}
              </span>
              <p
                lang={messageLang}
                className="whitespace-pre-wrap break-words rounded-lg border bg-muted p-3 text-sm font-normal text-foreground"
              >
                {message}
              </p>
            </div>
            {children}
          </div>
          <div className="flex flex-col-reverse gap-2 border-t p-4 sm:flex-row sm:justify-end">
            <Dialog.Close asChild>
              <Button type="button" variant="outline" className="min-h-11">
                {cancelLabel}
              </Button>
            </Dialog.Close>
            <Button asChild className="min-h-11">
              <a href={openHref} target="_blank" rel="noopener noreferrer" onClick={() => onOpenChange(false)}>
                {openWhatsAppLabel}
                <span className="sr-only"> {opensInNewTabLabel}</span>
              </a>
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
