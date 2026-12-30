'use client';

import * as React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { cn } from '../lib/utils';
import { BUTTON_PRESS_CLASS } from './ui/button';
import { IconButton } from './ui/icon-button';
import { OVERLAY_MODAL_Z } from './overlay-z';
import type { ResponsiveSheetProps } from './responsive-sheet.types';

// Story 12.6 (Gate 2): a domain-agnostic modal sheet on Radix Dialog. Below `lg` it is a bottom sheet (top-rounded, full width up to
// `max-w-lg`, at most 85 % of the dynamic viewport height; a tablet keeps it, owner 2026-12-24); from `lg` it is a centred 480 px dialog
// (owner 2026-12-24). The layout switches by CSS only, never by a JavaScript media query, so a rotation never remounts the sheet and
// never loses its focus. Only that one desktop layout is built: no prop for another one.
const CONTENT_CLASS = [
  'ph-no-capture fixed inset-x-0 bottom-0 mx-auto flex w-full max-w-lg min-w-0 flex-col overflow-hidden',
  'max-h-[85dvh] rounded-t-xl border-x-2 border-t-2 border-ink bg-card text-card-foreground',
  'lg:inset-x-auto lg:bottom-auto lg:start-1/2 lg:top-1/2 lg:mx-0 lg:w-[480px] lg:max-w-[480px]',
  'lg:-translate-x-1/2 lg:-translate-y-1/2 lg:rounded-xl lg:border-2 lg:shadow rtl:lg:translate-x-1/2',
].join(' ');

// The sheet is rendered inside the host's React tree, so React events bubble to the page's swipe navigation and visibility handlers.
// The content stops them here (Gate 2): the page behind the sheet never sees a gesture made inside it.
const stop = (event: React.SyntheticEvent) => event.stopPropagation();
// Keys and clicks made inside the sheet (arrow keys, Home, End, a click on a row) must not reach the page's Next/Previous or card handlers
// either. Tab is left alone: Radix's focus trap listens on the content element and needs it. Escape is read by Radix on the document in the
// capture phase, so it is not affected. Review 2026-12-24.
const stopKey = (event: React.KeyboardEvent) => {
  if (event.key !== 'Tab') event.stopPropagation();
};

export function ResponsiveSheet({
  open,
  onOpenChange,
  title,
  description,
  closeLabel,
  subtitle,
  headerTone = 'brand',
  headerAction,
  onCloseAutoFocus,
  onEscapeKeyDown,
  footer,
  children,
  className,
}: ResponsiveSheetProps) {
  const brand = headerTone === 'brand';
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        {/* No `onPointerDown` stop here: Radix closes the sheet on a pointerdown outside it, read on `document`; stopping the event at the
            portal container would keep an overlay click from closing it. Review 2026-12-24. */}
        <Dialog.Overlay
          onTouchStart={stop}
          onTouchMove={stop}
          onTouchEnd={stop}
          className={`ph-no-capture fixed inset-0 ${OVERLAY_MODAL_Z} bg-black/50`}
        />
        <Dialog.Content
          data-responsive-sheet=""
          onCloseAutoFocus={onCloseAutoFocus}
          onEscapeKeyDown={onEscapeKeyDown}
          onPointerDown={stop}
          onPointerMove={stop}
          onPointerUp={stop}
          onTouchStart={stop}
          onTouchMove={stop}
          onTouchEnd={stop}
          className={cn(CONTENT_CLASS, OVERLAY_MODAL_Z, className)}
        >
          {/* A decorative handle: the sheet is not draggable (Escape, the close button and the overlay close it). */}
          <div aria-hidden="true" data-sheet-handle="" className={cn('flex shrink-0 justify-center pb-1 pt-2.5 lg:hidden', brand ? 'bg-brand' : 'bg-card')}>
            <div className="h-1.5 w-10 rounded-full bg-brand-foreground/35" />
          </div>
          <div
            data-sheet-header=""
            role="presentation"
            onKeyDown={stopKey}
            onClick={stop}
            className={cn(
              'flex shrink-0 items-center justify-between gap-3 border-b-2 border-ink px-4 py-3',
              brand ? 'bg-brand text-brand-foreground' : 'bg-card text-card-foreground',
            )}
          >
            <div className="min-w-0">
              <Dialog.Title className="text-lg font-bold leading-tight">{title}</Dialog.Title>
              {subtitle && <div className="mt-0.5 font-mono text-xs font-bold leading-normal">{subtitle}</div>}
            </div>
            {headerAction && <div className="ms-auto flex shrink-0 items-center pt-2">{headerAction}</div>}
            <Dialog.Close asChild>
              <IconButton
                label={closeLabel}
                variant="outline"
                icon={<X className="h-5 w-5" />}
                className={cn(BUTTON_PRESS_CLASS, 'shrink-0 bg-card text-card-foreground hover:bg-accent hover:text-accent-foreground')}
              />
            </Dialog.Close>
          </div>
          <Dialog.Description className="sr-only">{description}</Dialog.Description>
          <div
            data-sheet-body=""
            role="presentation"
            onKeyDown={stopKey}
            onClick={stop}
            // The bottom safe-area inset is paid once: by the body when there is no footer, by the footer when there is one.
            className={cn(
              'min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain p-4',
              !footer && 'pb-[max(1rem,env(safe-area-inset-bottom))]',
            )}
          >
            {children}
          </div>
          {/* Story 16.8: an optional footer (a form's Delete and Save). A sibling after the scrolling body, so it stays visible while the body scrolls. */}
          {footer && (
            <div
              data-sheet-footer=""
              role="presentation"
              onKeyDown={stopKey}
              onClick={stop}
              className="shrink-0 border-t-2 border-ink bg-card px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3"
            >
              {footer}
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export * from './responsive-sheet.types';
