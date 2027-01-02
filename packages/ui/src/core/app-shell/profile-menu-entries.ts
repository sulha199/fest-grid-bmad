import { LucideIcon, User, MapPin, Radio, FileText, ShieldAlert, Archive, Sparkles, Activity, Puzzle, ListChecks, ScrollText, ShieldCheck, History, Lock, Rss } from 'lucide-react';

export interface ProfileMenuEntry {
  id: string;
  labelKey: string; // e.g. 'profile', 'locations', 'subscriptions', 'apiKeys', 'notifications', 'reports', 'moderatorItems', 'logout'
  href?: string;     // Nullable for buttons like 'Log Out'
  icon: LucideIcon;
  requiresModerator?: boolean;
  requiresApiKey?: boolean;
  /** Draws a rule above the entry: the moderator tools section. Not every moderator-only entry starts a section. */
  dividerBefore?: boolean;
  /** A short visible tag after the label (a key of the menu labels), read as part of the entry's name: "Feed Moderator" (the CSS draws it upper case). */
  markLabelKey?: string;
}

export const profileMenuEntries: ProfileMenuEntry[] = [
  {
    id: 'profile',
    labelKey: 'profile',
    href: '/settings',
    icon: User,
  },
  {
    id: 'locations',
    labelKey: 'locations',
    href: '/settings/locations',
    icon: MapPin,
  },
  {
    id: 'ai-filters',
    labelKey: 'aiFilters',
    href: '/settings/ai-filters',
    icon: Sparkles,
  },
  {
    // Story 15.3 (AC 11, 13): after AI Filters, every signed-in user, no role. "Privacy Policy" is the legal page (legalMenuEntries).
    id: 'privacy-settings',
    labelKey: 'privacySettings',
    href: '/settings/privacy',
    icon: Lock,
  },
  {
    id: 'account-settings',
    labelKey: 'accountSettings',
    href: '/settings/account',
    icon: Radio,
    requiresModerator: true,
  },
  {
    // Story 10.4 (Jobs page): after Account Settings, not a sixth main-navigation item. The finished-since-last-visit
    // badge (Story 10.13, notify when a job finishes) is passed to UserMenu as props (`jobsBadgeCount`, `jobsBadgeLabel`).
    id: 'jobs',
    labelKey: 'jobs',
    href: '/jobs',
    icon: ListChecks,
  },
  {
    id: 'manual-post-selection',
    labelKey: 'manualPostSelection',
    href: '/posts/select',
    icon: Sparkles,
    requiresModerator: true,
  },
  {
    id: 'reports',
    labelKey: 'reports',
    href: '/reports',
    icon: FileText,
  },
  {
    id: 'archive',
    labelKey: 'archive',
    href: '/archive',
    icon: Archive,
  },
  {
    // Story 15.3: the viewed-history page. Signed-in only like every entry here (a signed-out visitor sees no profile entries).
    id: 'history',
    labelKey: 'history',
    href: '/history',
    icon: History,
  },
  {
    id: 'widgets',
    labelKey: 'widgets',
    href: '/settings/widgets',
    icon: Puzzle,
  },
  {
    // Story 16.12: the Feed left the main navigation (Scout took its place) and is kept for moderators here.
    id: 'feed',
    labelKey: 'feed',
    href: '/feed',
    icon: Rss,
    requiresModerator: true,
    markLabelKey: 'moderatorMark',
  },
  {
    id: 'moderator-items',
    labelKey: 'moderatorItems',
    href: '/moderator/items',
    icon: ShieldAlert,
    requiresModerator: true,
    dividerBefore: true,
  },
  {
    id: 'moderator-tools',
    labelKey: 'moderatorTools',
    href: '/moderator/tools',
    icon: Activity,
    requiresModerator: true,
    dividerBefore: true,
  },
];

/** The legal pages, shown to signed-out and signed-in visitors alike. Both are public routes. */
export const legalMenuEntries: ProfileMenuEntry[] = [
  {
    id: 'terms',
    labelKey: 'terms',
    href: '/terms',
    icon: ScrollText,
  },
  {
    id: 'privacy',
    labelKey: 'privacy',
    href: '/privacy',
    icon: ShieldCheck,
  },
];
