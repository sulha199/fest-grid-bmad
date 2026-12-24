'use client';

import * as React from 'react';
import { ReactNode, ComponentType } from 'react';
import { ChevronsLeft, ChevronsRight, LogIn, UserCircle } from 'lucide-react';
import { Logo } from './Logo';
import { navEntries } from './nav-entries';
import { NavRailItem } from './NavRailItem';
import { SidebarHoverLabel } from './SidebarHoverLabel';

export type NavKey = 'discover' | 'feed' | 'favorites' | 'calendar' | 'login';

import { UserMenu } from './UserMenu';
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
  /** The sidebar toggle's names ("Collapse sidebar" / "Expand sidebar"), already localized. */
  collapseSidebarLabel?: string;
  expandSidebarLabel?: string;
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

/** The desktop sidebar's collapsed choice is kept in this browser (owner prototype 2026-12-23). */
const SIDEBAR_COLLAPSED_STORAGE_KEY = 'festgrid_sidebar_collapsed';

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
  collapseSidebarLabel = 'Collapse sidebar',
  expandSidebarLabel = 'Expand sidebar',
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

  // The desktop sidebar can fold to an icon rail (`lg` and up). The choice is restored before the first paint of the client; the width
  // transition starts only after that restore, so a saved "collapsed" does not slide shut on every page load.
  const [collapsed, setCollapsed] = React.useState(false);
  const [sidebarAnimates, setSidebarAnimates] = React.useState(false);
  useIsomorphicLayoutEffect(() => {
    try {
      if (window.localStorage.getItem(SIDEBAR_COLLAPSED_STORAGE_KEY) === '1') setCollapsed(true);
    } catch {
      // Storage can be blocked (private mode): the sidebar simply starts expanded.
    }
    const frame = window.requestAnimationFrame(() => setSidebarAnimates(true));
    return () => window.cancelAnimationFrame(frame);
  }, []);
  const toggleCollapsed = () => {
    setCollapsed((previous) => {
      const next = !previous;
      try {
        window.localStorage.setItem(SIDEBAR_COLLAPSED_STORAGE_KEY, next ? '1' : '0');
      } catch {
        // Not persisted; the choice still holds for this visit.
      }
      return next;
    });
    setIsOpen(false);
  };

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
      {/* Not DOM text (owner answer F7, same as the favorite count): the count is drawn by CSS from `data-count`, because a visible
          digit before the label made the visible text ("3Name") differ from the spoken name ("Name, 3 ...", WCAG 2.5.3, axe
          label-content-name-mismatch). The count is already in the spoken name (`profileAccessibleLabel`). Same look and cap as `CountBadge`. */}
      <span
        aria-hidden="true"
        data-count={moderatorPendingItemCount > 9 ? '9+' : String(moderatorPendingItemCount)}
        className="absolute -top-1 -end-1 inline-flex items-center justify-center min-w-[1.1rem] h-[1.1rem] px-1 rounded-full bg-destructive text-destructive-foreground text-[10px] font-semibold leading-none after:content-[attr(data-count)]"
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
          collapsed={triggerType === 'desktop' && collapsed}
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
        collapsed={triggerType === 'desktop' && collapsed}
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
      <nav aria-label="Main" className={claimed ? 'max-lg:hidden' : undefined}>
        {/* Mobile Bottom Tab Bar (< 1024px, phone and tablet): the prototype's floating black bar (owner 2026-12-22), the current tab a yellow button. Not rendered at all while a page claims the bottom-bar slot (Story 12.5b). */}
        {!claimed && (
        <div data-tab-bar className="fixed inset-x-3 sm:inset-x-4 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-chrome mx-auto flex h-[74px] max-w-xl items-center justify-between gap-1 rounded-lg border-2 border-black bg-ink px-2 py-2 text-background dark:border-ink dark:bg-card dark:text-foreground lg:hidden [&_a]:flex-col [&_button]:flex-col [&_a]:gap-1 [&_button]:gap-1 [&_svg]:h-4 [&_svg]:w-4 [&_a_span.hidden]:inline [&_button_span.hidden]:inline [&_a_span.hidden]:text-[11px] [&_button_span.hidden]:text-[11px] [&_a_span.hidden]:font-bold [&_button_span.hidden]:font-bold [&_a_span.hidden]:leading-none [&_button_span.hidden]:leading-none [&_a]:h-full [&_button]:h-full [&_a]:flex-1 [&_button]:flex-1 [&_a]:min-w-0 [&_button]:min-w-0 [&_a]:justify-center [&_button]:justify-center">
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

        {/* Desktop sidebar (lg = 1024 px and up): the owner prototype's neobrutalist sidebar, 256 px (owner 2026-12-22; below lg the floating tab bar (a tablet keeps the phone layout)). */}
        <div data-sidebar-collapsed={collapsed ? 'true' : 'false'}
          className={`fixed inset-y-0 start-0 z-chrome hidden lg:flex lg:flex-col lg:items-stretch ${collapsed ? 'lg:w-[76px]' : 'lg:w-64'} ${sidebarAnimates ? 'lg:transition-[width] lg:duration-200 lg:motion-reduce:transition-none' : ''} border-e-2 border-ink bg-background`}>
          {/* Logo (Top pinned): on the sidebar a white brand box under a 2 px rule */}
          <div className={`flex items-center border-b-2 border-ink bg-card ${collapsed ? 'justify-center px-0' : 'justify-start px-4'}`}>
            <div className="py-4">
              <Logo compact={collapsed} />
            </div>
          </div>

          {/* Links (Middle) */}
          {/* Collapsed, the hover labels sit outside the 76 px column, so the list must not clip them (it never overflows: four short items). */}
          <div className={`flex flex-col flex-1 gap-2.5 ${collapsed ? 'items-center overflow-visible px-[14px] py-4' : 'items-stretch overflow-y-auto p-4'}`}>
            {menuHeading && !collapsed && (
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
                  collapsed={collapsed}
                />
              );
            })}
            {/* The fold / unfold button under a dashed rule (owner prototype 2026-12-23): a small black square with a double chevron. */}
            <div className={`mt-1 border-t border-dashed border-ink/40 pt-3 ${collapsed ? 'flex justify-center self-stretch' : ''}`}>
              <button
                type="button"
                data-testid="sidebar-toggle"
                onClick={toggleCollapsed}
                aria-label={collapsed ? expandSidebarLabel : collapseSidebarLabel}
                aria-expanded={!collapsed}
                className="group relative flex size-10 items-center justify-center rounded-md border-2 border-ink bg-ink text-background shadow-sm transition-[transform,box-shadow] motion-reduce:transition-none hover:shadow-md active:shadow-pressed motion-safe:hover:-translate-x-px motion-safe:hover:-translate-y-px focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-secondary"
              >
                {collapsed ? <ChevronsRight aria-hidden="true" className="size-4" /> : <ChevronsLeft aria-hidden="true" className="size-4" />}
                {collapsed && <SidebarHoverLabel>{expandSidebarLabel}</SidebarHoverLabel>}
              </button>
            </div>
          </div>

          {/* Profile (Bottom pinned): on the sidebar the black "Masuk" button under a 2 px rule */}
          <div className={`flex flex-col relative border-t-2 border-ink bg-card ${collapsed ? 'items-center px-[14px] py-4' : 'items-stretch p-4'}`}>
            {renderProfileItem('desktop', undefined, true)}
            <UserMenu
              collapsed={collapsed}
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
      <main className={`${claimed ? 'flex-1 flex flex-col lg:pb-0' : 'flex-1 flex flex-col pb-24 lg:pb-0'} ${collapsed ? 'lg:ps-[76px]' : 'lg:ps-64'}${sidebarAnimates ? ' lg:transition-[padding] lg:duration-200 lg:motion-reduce:transition-none' : ''}`}>
        {hasAmbientBanner && (
          // Owner 2026-12-22: the ask stays at the top while the page scrolls (screens 600 px tall or more). `z-20` is above the sticky discovery header (`z-10`) and
          // below the chrome tier (the rail and the tab bar); the height is published as `--ambient-banner-h` for sticky bars under it.
          <div
            ref={bannerRef}
            data-ambient-banner
            // The `after:` strip fills the 8 px between the banner and the sticky discovery header with the page colour, so scrolled cards do not show through it.
            className="[@media(min-height:600px)]:sticky top-0 z-20 [@media(min-height:600px)]:after:pointer-events-none [@media(min-height:600px)]:after:absolute [@media(min-height:600px)]:after:inset-x-0 [@media(min-height:600px)]:after:top-full [@media(min-height:600px)]:after:h-2 [@media(min-height:600px)]:after:bg-background [@media(min-height:600px)]:after:content-['']"
          >
            {ambientBanner}
          </div>
        )}
        {children}
      </main>

      {/* Bottom-bar slot (Story 12.5b): in flow after <main>, so its height is reserved and never covers the last row.
          Only the newest filler is shown (`[&>:not(:last-child)]:hidden`): React does not hide portal content when a Suspense
          boundary re-suspends, so the old bar would otherwise stack beside the fallback's skeleton (owner, 2026-12-06, Story 12.5 review). */}
      <div ref={setSlotNode} data-bottom-bar-slot className={`sticky bottom-0 z-overlay-sticky ${collapsed ? 'lg:ms-[76px]' : 'lg:ms-64'} [&>:not(:last-child)]:hidden`} />
    </div>
    </BottomBarSlotContext.Provider>
  );
}
