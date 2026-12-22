'use client';

import * as React from 'react';
import { ReactNode, ComponentType } from 'react';
import { LogIn, UserCircle } from 'lucide-react';
import { Logo } from './Logo';
import { navEntries } from './nav-entries';
import { NavRailItem } from './NavRailItem';

export type NavKey = 'discover' | 'feed' | 'favorites' | 'calendar' | 'login';

import { UserMenu } from './UserMenu';
import { CountBadge } from '../count-badge';
import { BottomBarSlotContext, useIsomorphicLayoutEffect, type BottomBarSlotContextValue } from './bottom-bar-slot';

export interface AppShellProps {
  children: ReactNode;
  /** Story 0.42 — the resolved Ambient Capability Ask banner (PWA install, viewer-location consent, etc.), or `undefined` when none is winning. Rendered as `<main>`'s first child, before `children`. `AppShell` has no knowledge of what produced this node — a plain `ReactNode` slot, like `children`/`renderLink`. */
  ambientBanner?: ReactNode;
  isAuthenticated: boolean;
  avatarUrl?: string;
  displayName?: string;
  onProfileTriggerActivate?: () => void;
  currentPath: string;
  renderLink: ComponentType<{
    href: string;
    className?: string;
    children: ReactNode;
    'aria-label'?: string;
    'aria-current'?: 'page';
  }>;
  labels: Record<NavKey, string>;
  /** The small caption above the sidebar's links ("Main menu"), already localized. Shown from `lg` up only; omitted, no caption. */
  menuHeading?: string;
  role?: string;
  /** Combined pending-item count (PRD Section 3.9.3) -- badges the avatar when closed, and the "Moderator Items" entry when open. */
  moderatorPendingItemCount?: number;
  /** Story 10.13: jobs finished since the Jobs page was last opened, and the sentence that says so (the Jobs menu entry's badge). */
  jobsBadgeCount?: number;
  jobsBadgeLabel?: string;
  /** The sentence for the pending count ("3 moderator items waiting"), already localized. It is added to the closed profile trigger's name so a screen reader hears the number the badge shows. */
  moderatorPendingLabel?: string;
  onSignOut?: () => void;
  userMenuLabels?: Record<string, string>;
  resolveHref?: (entry: import('./profile-menu-entries').ProfileMenuEntry) => string;
}

/** The banner sticks only on a screen at least this tall (keep in step with the `[@media(min-height:600px)]:` classes on its wrapper). */
const AMBIENT_BANNER_STICKY_QUERY = '(min-height: 600px)';

export function AppShell({
  children,
  ambientBanner,
  isAuthenticated,
  avatarUrl,
  displayName,
  onProfileTriggerActivate,
  currentPath,
  renderLink,
  labels,
  menuHeading,
  role,
  moderatorPendingItemCount = 0,
  jobsBadgeCount = 0,
  jobsBadgeLabel,
  moderatorPendingLabel,
  onSignOut,
  userMenuLabels,
  resolveHref,
}: AppShellProps) {
  const [isOpen, setIsOpen] = React.useState(false);
  const [activeTrigger, setActiveTrigger] = React.useState<'mobile' | 'desktop' | null>(null);

  const mobileTriggerRef = React.useRef<HTMLButtonElement>(null);
  const desktopTriggerRef = React.useRef<HTMLButtonElement>(null);

  // Story 12.5b -- the bottom-bar slot. Claimants are a stack of ids, the last one wins; only effects call claim/release.
  const [slotNode, setSlotNode] = React.useState<HTMLElement | null>(null);
  const [claimants, setClaimants] = React.useState<string[]>([]);
  const claimantsRef = React.useRef<string[]>([]);
  const claimed = claimants.length > 0;

  const claim = React.useCallback((id: string) => {
    const current = claimantsRef.current;
    if (current.includes(id)) return;
    // NODE_ENV is inlined by the bundler (not a build input), so turbo's undeclared-env rule does not apply.
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    if (process.env.NODE_ENV !== 'production' && current.length > 0) {
      console.error(
        `BottomBarSlot: "${id}" claimed the slot while "${current[current.length - 1]}" still holds it; only the last claimant is rendered.`,
      );
    }
    claimantsRef.current = [...current, id];
    setClaimants(claimantsRef.current);
  }, []);

  const release = React.useCallback((id: string) => {
    if (!claimantsRef.current.includes(id)) return;
    claimantsRef.current = claimantsRef.current.filter((c) => c !== id);
    setClaimants(claimantsRef.current);
  }, []);

  const slotContext = React.useMemo<BottomBarSlotContextValue>(
    () => ({ slotNode, claimants, claim, release }),
    [slotNode, claimants, claim, release],
  );

  // The mobile profile menu's trigger is in the tab bar, which is not rendered while the slot is claimed: close it.
  useIsomorphicLayoutEffect(() => {
    if (claimed && isOpen && activeTrigger === 'mobile') setIsOpen(false);
  }, [claimed, isOpen, activeTrigger]);

  // WCAG 2.4.11: keep a focused control clear of the slot by reserving its measured height as scroll padding.
  React.useEffect(() => {
    if (!claimed || !slotNode) return;
    const root = document.documentElement;
    const previous = root.style.scrollPaddingBottom;
    const apply = (height: number) => {
      root.style.scrollPaddingBottom = `${Math.round(height)}px`;
    };
    apply(slotNode.getBoundingClientRect().height);
    let observer: ResizeObserver | undefined;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver((entries) => {
        const entry = entries[entries.length - 1];
        apply(entry ? entry.target.getBoundingClientRect().height : slotNode.getBoundingClientRect().height);
      });
      observer.observe(slotNode);
    }
    return () => {
      observer?.disconnect();
      root.style.scrollPaddingBottom = previous;
    };
  }, [claimed, slotNode]);

  // Publishes the banner's height (`--ambient-banner-h` on <html>) so a sticky bar under it can start below it instead of behind it.
  const hasAmbientBanner = ambientBanner !== undefined && ambientBanner !== null && ambientBanner !== false;
  const bannerRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const root = document.documentElement;
    const el = bannerRef.current;
    if (!hasAmbientBanner || !el) return undefined;
    // On a short screen (a phone in landscape, an old small phone) the banner, the discovery header and the tab bar pinned together would leave
    // almost no room for the page (they also covered the cards a click targets), so the banner stays in the flow there and the offset is 0.
    const tall = typeof window.matchMedia === 'function' ? window.matchMedia(AMBIENT_BANNER_STICKY_QUERY) : undefined;
    const apply = () => root.style.setProperty('--ambient-banner-h', !tall || tall.matches ? `${Math.round(el.getBoundingClientRect().height)}px` : '0px');
    apply();
    tall?.addEventListener?.('change', apply);
    let observer: ResizeObserver | undefined;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(apply);
      observer.observe(el);
    }
    return () => {
      tall?.removeEventListener?.('change', apply);
      observer?.disconnect();
      root.style.removeProperty('--ambient-banner-h');
    };
  }, [hasAmbientBanner]);

  const toggleMenu = (triggerType: 'mobile' | 'desktop') => {
    setIsOpen((prev) => !prev);
    setActiveTrigger(triggerType);
    onProfileTriggerActivate?.();
  };

  // Determine Profile icon
  const bareProfileIcon = isAuthenticated && avatarUrl ? (
    <img src={avatarUrl} alt="" referrerPolicy="no-referrer" className="h-5 w-5 rounded-full object-cover" />
  ) : isAuthenticated ? (
    <UserCircle className="h-5 w-5" />
  ) : (
    <LogIn className="h-5 w-5" />
  );

  // Badges the avatar only while the menu is closed (PRD Section 3.9.3) -- once open, the count
  // moves to sit next to the "Moderator Items" entry itself (UserMenu), never shown in both places.
  const profileIcon = moderatorPendingItemCount > 0 && !isOpen ? (
    <span className="relative inline-flex">
      {bareProfileIcon}
      <CountBadge
        count={moderatorPendingItemCount}
        className="absolute -top-1 -end-1"
      />
    </span>
  ) : bareProfileIcon;

  // Determine Profile label
  // The trigger's `aria-label` replaces its content, so the count badge inside it would never be spoken. While the
  // menu is closed (the only time the badge shows on the avatar) the sentence is added to the spoken name only; the
  // visible label stays the name, and the spoken name starts with it, so WCAG 2.5.3 (label in name) holds.
  const profileLabel = isAuthenticated ? (displayName || 'User') : labels.login;
  const profileAccessibleLabel =
    isAuthenticated && moderatorPendingItemCount > 0 && !isOpen && moderatorPendingLabel
      ? `${profileLabel}, ${moderatorPendingLabel}`
      : undefined;

  // Render the Profile NavRailItem
  const renderProfileItem = (triggerType: 'mobile' | 'desktop', className?: string, emphasis?: boolean) => {
    if (!isAuthenticated) {
      return (
        <NavRailItem
          variant="link"
          href="/login"
          icon={profileIcon}
          label={profileLabel}
          currentPath={currentPath}
          renderLink={renderLink}
          className={className}
          emphasis={emphasis}
        />
      );
    }

    return (
      <NavRailItem
        variant="trigger"
        icon={profileIcon}
        label={profileLabel}
        accessibleLabel={profileAccessibleLabel}
        onActivate={() => toggleMenu(triggerType)}
        ariaExpanded={isOpen && activeTrigger === triggerType}
        buttonRef={triggerType === 'mobile' ? mobileTriggerRef : desktopTriggerRef}
        className={className}
        emphasis={emphasis}
      />
    );
  };

  return (
    <BottomBarSlotContext.Provider value={slotContext}>
    <div className={claimed ? 'min-h-screen min-h-dvh flex flex-col bg-background text-foreground' : 'min-h-screen flex flex-col bg-background text-foreground'}>
      {/* 
        Single, persistent navigation landmark landmark. 
        Contains both mobile bottom bar and desktop sidenav rail. 
      */}
      <nav aria-label="Main" className={claimed ? 'max-md:hidden' : undefined}>
        {/* Mobile Bottom Tab Bar (< 768px): the prototype's floating black bar (owner 2026-12-22), the current tab a yellow button. Not rendered at all while a page claims the bottom-bar slot (Story 12.5b). */}
        {!claimed && (
        <div data-tab-bar className="fixed inset-x-3 sm:inset-x-4 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-chrome mx-auto flex h-[74px] max-w-xl items-center justify-between gap-1 rounded-lg border-2 border-black bg-ink px-2 py-2 text-background dark:border-ink dark:bg-card dark:text-foreground md:hidden [&_a]:flex-col [&_button]:flex-col [&_a]:gap-1 [&_button]:gap-1 [&_svg]:h-4 [&_svg]:w-4 [&_a_span.hidden]:inline [&_button_span.hidden]:inline [&_a_span.hidden]:text-[11px] [&_button_span.hidden]:text-[11px] [&_a_span.hidden]:font-bold [&_button_span.hidden]:font-bold [&_a_span.hidden]:leading-none [&_button_span.hidden]:leading-none [&_a]:h-full [&_button]:h-full [&_a]:flex-1 [&_button]:flex-1 [&_a]:min-w-0 [&_button]:min-w-0 [&_a]:justify-center [&_button]:justify-center">
          {navEntries.map((entry) => {
            const IconComponent = entry.icon;
            return (
              <NavRailItem
                key={entry.href}
                variant="link"
                href={entry.href}
                icon={<IconComponent className="h-5 w-5" />}
                label={labels[entry.labelKey as NavKey] || entry.labelKey}
                currentPath={currentPath}
                renderLink={renderLink}
              />
            );
          })}
          {renderProfileItem('mobile')}
        </div>
        )}

        <UserMenu
          isOpen={isOpen && activeTrigger === 'mobile'}
          onClose={() => setIsOpen(false)}
          triggerRef={mobileTriggerRef}
          avatarUrl={avatarUrl}
          displayName={displayName}
          role={role}
          moderatorPendingItemCount={moderatorPendingItemCount}
          jobsBadgeCount={jobsBadgeCount}
          jobsBadgeLabel={jobsBadgeLabel}
          onSignOut={onSignOut || (() => {})}
          renderLink={renderLink}
          labels={userMenuLabels || {}}
          resolveHref={resolveHref}
        />

        {/* Desktop sidebar (md = 768 px and up): the owner prototype's neobrutalist sidebar, 256 px (owner 2026-12-22; below md the floating tab bar). */}
        <div className="fixed inset-y-0 start-0 z-chrome hidden md:flex md:flex-col md:items-stretch md:w-64 border-e-2 border-ink bg-background">
          {/* Logo (Top pinned): on the sidebar a white brand box under a 2 px rule */}
          <div className="flex items-center justify-start px-4 border-b-2 border-ink bg-card">
            <div className="py-4">
              <Logo />
            </div>
          </div>

          {/* Links (Middle) */}
          <div className="flex flex-col items-stretch flex-1 gap-2.5 overflow-y-auto p-4">
            {menuHeading && (
              <span className="px-1 font-mono text-xs font-bold uppercase tracking-wider text-muted-foreground">{menuHeading}</span>
            )}
            {navEntries.map((entry) => {
              const IconComponent = entry.icon;
              return (
                <NavRailItem
                  key={entry.href}
                  variant="link"
                  href={entry.href}
                  icon={<IconComponent className="h-5 w-5" />}
                  label={labels[entry.labelKey as NavKey] || entry.labelKey}
                  currentPath={currentPath}
                  renderLink={renderLink}
                />
              );
            })}
          </div>

          {/* Profile (Bottom pinned): on the sidebar the black "Masuk" button under a 2 px rule */}
          <div className="flex flex-col items-stretch relative border-t-2 border-ink bg-card p-4">
            {renderProfileItem('desktop', undefined, true)}
            <UserMenu
              isOpen={isOpen && activeTrigger === 'desktop'}
              onClose={() => setIsOpen(false)}
              triggerRef={desktopTriggerRef}
              avatarUrl={avatarUrl}
              displayName={displayName}
              role={role}
              moderatorPendingItemCount={moderatorPendingItemCount}
              jobsBadgeCount={jobsBadgeCount}
              jobsBadgeLabel={jobsBadgeLabel}
              onSignOut={onSignOut || (() => {})}
              renderLink={renderLink}
              labels={userMenuLabels || {}}
              resolveHref={resolveHref}
            />
          </div>
        </div>
      </nav>

      {/* Main Content Area with logical RTL-ready layout spacing */}
      <main className={claimed ? 'flex-1 flex flex-col md:ps-64 md:pb-0' : 'flex-1 flex flex-col md:ps-64 pb-24 md:pb-0'}>
        {hasAmbientBanner && (
          // Owner 2026-12-22: the ask stays at the top while the page scrolls (screens 600 px tall or more). `z-20` is above the sticky discovery header (`z-10`) and
          // below the chrome tier (the rail and the tab bar); the height is published as `--ambient-banner-h` for sticky bars under it.
          <div
            ref={bannerRef}
            data-ambient-banner
            // From md to lg the sidebar leaves ~512-767 px, too narrow for the banner's one-row layout (message and buttons side by side), so it stacks as on a phone.
            // The `after:` strip fills the 8 px between the banner and the sticky discovery header with the page colour, so scrolled cards do not show through it.
            className="[@media(min-height:600px)]:sticky top-0 z-20 md:max-lg:[&>*]:!flex-col md:max-lg:[&>*]:!items-start [@media(min-height:600px)]:after:pointer-events-none [@media(min-height:600px)]:after:absolute [@media(min-height:600px)]:after:inset-x-0 [@media(min-height:600px)]:after:top-full [@media(min-height:600px)]:after:h-2 [@media(min-height:600px)]:after:bg-background [@media(min-height:600px)]:after:content-['']"
          >
            {ambientBanner}
          </div>
        )}
        {children}
      </main>

      {/* Bottom-bar slot (Story 12.5b): in flow after <main>, so its height is reserved and never covers the last row.
          Only the newest filler is shown (`[&>:not(:last-child)]:hidden`): React does not hide portal content when a Suspense
          boundary re-suspends, so the old bar would otherwise stack beside the fallback's skeleton (owner, 2026-12-06, Story 12.5 review). */}
      <div ref={setSlotNode} data-bottom-bar-slot className="sticky bottom-0 z-overlay-sticky md:ms-64 [&>:not(:last-child)]:hidden" />
    </div>
    </BottomBarSlotContext.Provider>
  );
}
