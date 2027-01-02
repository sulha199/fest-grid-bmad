import { ReactNode } from 'react';

export type NavRailItemProps =
  | {
      variant: 'link';
      icon: ReactNode;
      label: string;
      className?: string;
      /** From `lg` the item is the sidebar's black call-to-action button (the profile / "Masuk" item) instead of a card-coloured one. */
      emphasis?: boolean;
      /** From `lg`, in a collapsed sidebar: the icon alone, with the label shown beside it on hover or focus. */
      collapsed?: boolean;
      href: string;
      currentPath?: string;
      renderLink: React.ComponentType<{
        href: string;
        className?: string;
        children: ReactNode;
        'aria-label'?: string;
        'aria-current'?: 'page';
      }>;
    }
  | {
      variant: 'trigger';
      icon: ReactNode;
      label: string;
      className?: string;
      /** From `lg` the item is the sidebar's black call-to-action button (the profile / "Masuk" item) instead of a card-coloured one. */
      emphasis?: boolean;
      /** From `lg`, in a collapsed sidebar: the icon alone, with the label shown beside it on hover or focus. */
      collapsed?: boolean;
      /** The spoken name when it must say more than the visible `label` (it must start with it, WCAG 2.5.3). */
      accessibleLabel?: string;
      /** Lets a browser test tell the signed-in profile trigger from the signed-out "Menu" one. */
      testId?: string;
      onActivate: () => void;
      ariaExpanded?: boolean;
      buttonRef?: React.RefObject<HTMLButtonElement | null>;
    };
