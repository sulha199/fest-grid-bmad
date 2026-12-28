'use client';

import * as React from 'react';
import { MoreHorizontal, MoreVertical } from 'lucide-react';

import { cn } from '../../lib/utils';
import { Popover, PopoverContent, PopoverTrigger } from '../../core/ui/popover';

export interface EventActionsMenuItem {
  label: string;
  onClick: () => void;
  /** A decorative icon before the label (the neobrutalist prototype's pen and flag). */
  icon?: React.ReactNode;
  /** The destructive-looking entry (Report), drawn in the destructive colour. */
  destructive?: boolean;
  /** Story 15.7 (UX mockup 03): a bordered `brand` row, as the list menu's "Refresh". */
  brand?: boolean;
}

export interface EventActionsMenuProps {
  /** Items in display order. The kebab is not rendered when there is none. */
  items: EventActionsMenuItem[];
  /** The kebab's accessible name ("More actions"). */
  triggerLabel: string;
  /** Classes of the trigger (the caller's round-button look); the icon stays `aria-hidden`. */
  triggerClassName?: string;
  /** Story 15.8 (mockup `kartu-titik-tiga`, option A): three dots in a row instead of a column. The card uses it; the kebabs keep the column. */
  horizontal?: boolean;
  /** Story 15.7: told when the menu opens or closes (the page switches pull-to-refresh off while it is open). */
  onOpenChange?: (open: boolean) => void;
  /** The event page's own kebab: marked `data-event-detail-menu`, so the list's triggers (`data-event-actions-menu`) behind a modal are never matched by the detail's focus lookups. */
  detail?: boolean;
}

// Prototype `neobrutalism/event-detail-timeline.html`: bold 12 px rows, a yellow hover, a thin rule between rows, an icon before the label.
const ITEM_CLASS =
  'flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-xs font-bold text-popover-foreground transition-colors hover:bg-brand hover:text-brand-foreground focus-visible:bg-brand focus-visible:text-brand-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring [&:not(:last-child)]:border-b [&:not(:last-child)]:border-ink/15 [&_svg]:size-4 [&_svg]:shrink-0';
// The list menu's one item (UX mockup 03 "Segarkan"): a bordered brand row inset in the panel, ink border, brand fill, ink text; on hover the highlight fill takes the highlight's own text
// token (the pair `highlight-foreground` on `highlight` is in `token-contrast.test.ts`; `brand-foreground` on `highlight` is not).
const ITEM_BRAND_CLASS =
  'mx-1.5 flex w-[calc(100%-0.75rem)] items-center gap-2.5 rounded-md border-2 border-ink bg-brand px-3 py-2.5 text-left text-xs font-bold text-brand-foreground transition-colors hover:bg-highlight hover:text-highlight-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&_svg]:size-4 [&_svg]:shrink-0';
const ITEM_DESTRUCTIVE_CLASS = 'text-red-700 dark:text-red-300';

/**
 * The plain three-dot trigger of a list (Story 15.7, owner): no box, no fill, no shadow, a 44 px hit area, the ink icon. The title row's
 * "List options" and (Story 15.8) the card's three dots use this one class, so the two read as the same control.
 */
export const PLAIN_OVERFLOW_TRIGGER_CLASS =
  'min-h-11 min-w-11 rounded-md bg-transparent text-foreground shadow-none hover:bg-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/**
 * The event's "More actions" kebab (Story 12.5, layout fix L8): moved out of `EventDetailView` so it can sit in the top header row.
 *
 * The panel is drawn through the shared Radix `Popover` (a portal at the `z-overlay-modal` tier, AD-33), so the sticky side card and the
 * sticky bar, which are on the lower `z-overlay-sticky` tier, can never paint over it. Radix gives the outside click, Escape and the
 * focus return to the trigger. This component keeps the WAI-ARIA menu button pattern the hand-rolled menu had: focus moves to the first
 * item on open, Arrow Up and Down, Home and End move between the items. Tab wraps from the last item to the first (and Shift+Tab back) through the focus loop of the Radix popover, which is why there is no Tab branch here: handling it twice would wrap twice.
 */
export const EventActionsMenu: React.FC<EventActionsMenuProps> = ({ items, triggerLabel, triggerClassName, horizontal = false, onOpenChange, detail = false }) => {
  const [open, setOpenState] = React.useState(false);
  const setOpen = (next: boolean) => {
    setOpenState(next);
    onOpenChange?.(next);
  };
  const menuRef = React.useRef<HTMLDivElement>(null);
  // A menu that unmounts while open (a filter turns the list mode off) must tell its owner it closed, or the owner's "a menu is open" stays true.
  const openRef = React.useRef(false);
  openRef.current = open;
  const onOpenChangeRef = React.useRef(onOpenChange);
  onOpenChangeRef.current = onOpenChange;
  React.useEffect(
    () => () => {
      if (openRef.current) onOpenChangeRef.current?.(false);
    },
    [],
  );

  if (items.length === 0) return null;

  const menuItems = () => Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const entries = menuItems();
    if (entries.length === 0) return;
    const current = entries.indexOf(document.activeElement as HTMLElement);
    let next: number | null = null;
    if (event.key === 'ArrowDown') next = current < 0 ? 0 : (current + 1) % entries.length;
    else if (event.key === 'ArrowUp') next = current <= 0 ? entries.length - 1 : current - 1;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = entries.length - 1;
    if (next === null) return;
    event.preventDefault();
    entries[next]?.focus();
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={triggerLabel}
          aria-haspopup="menu"
          {...(detail ? { 'data-event-detail-menu': '' } : { 'data-event-actions-menu': '' })}
          aria-expanded={open}
          className={cn('inline-flex items-center justify-center', triggerClassName)}
        >
          {horizontal ? <MoreHorizontal className="h-4 w-4" aria-hidden="true" /> : <MoreVertical className="h-4 w-4" aria-hidden="true" />}
        </button>
      </PopoverTrigger>
      <PopoverContent
        ref={menuRef}
        role="menu"
        aria-orientation="vertical"
        aria-label={triggerLabel}
        align="end"
        className="ph-no-capture w-56 overflow-hidden rounded-lg border-2 border-ink bg-popover p-0 py-1.5 shadow"
        onKeyDown={handleKeyDown}
        onOpenAutoFocus={(event) => {
          // WAI-ARIA menu button pattern: opening the menu moves focus to its first item (Radix would focus the panel itself).
          event.preventDefault();
          menuItems()[0]?.focus();
        }}
      >
        {items.map((item) => (
          <button
            key={item.label}
            type="button"
            role="menuitem"
            className={item.brand ? ITEM_BRAND_CLASS : cn(ITEM_CLASS, item.destructive && ITEM_DESTRUCTIVE_CLASS)}
            onClick={() => {
              setOpen(false);
              item.onClick();
            }}
          >
            {item.icon && <span aria-hidden="true" className="inline-flex">{item.icon}</span>}
            <span>{item.label}</span>
          </button>
        ))}
      </PopoverContent>
    </Popover>
  );
};
