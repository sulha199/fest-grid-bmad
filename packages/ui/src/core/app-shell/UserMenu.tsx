'use client';

import * as React from 'react';
import { Check, Languages, LogIn, LogOut, X, ChartColumn } from 'lucide-react';
import { legalMenuEntries, profileMenuEntries, ProfileMenuEntry } from './profile-menu-entries';
import { CountBadge } from '../count-badge';
import { OVERLAY_MODAL_Z } from '../overlay-z';

const ITEM_CLASS = 'min-h-11 w-full flex items-center gap-3 px-4 py-2 hover:bg-muted text-sm rounded-md transition-colors text-start';

export interface LanguageOption {
  /** The locale code (`en`, `id`), also used as the button's `lang`. */
  code: string;
  /** The language's own name, never translated ("Bahasa Indonesia"). */
  label: string;
}

export interface UserMenuProps {
  /** `false` shows the signed-out menu: Log in, language and the legal pages, with no account header and no Log Out. */
  isAuthenticated?: boolean;
  /** Where the signed-out menu's "Log in" goes. Supplied by the caller: `login-gates.ratchet.test.ts` keeps the path out of this file. */
  loginHref?: string;
  /** The languages the visitor can switch to. Fewer than two: no language group. */
  languageOptions?: LanguageOption[];
  currentLanguage?: string;
  onSelectLanguage?: (code: string) => void;
  /** Signed out only: reopens the analytics question (signed in, the Privacy settings page has the switch). Omitted: no entry. */
  onOpenAnalyticsChoice?: () => void;
  /** From `lg`, in a collapsed sidebar: the menu opens beside the 76 px sidebar instead of over it. */
  collapsed?: boolean;
  isOpen: boolean;
  onClose: () => void;
  triggerRef: React.RefObject<HTMLElement | null>;
  avatarUrl?: string;
  displayName?: string;
  role?: string;
  /** Combined pending-item count (PRD Section 3.9.3), shown next to "Moderator Items" only. */
  moderatorPendingItemCount?: number;
  /** Jobs that ended since the Jobs page was last opened (Story 10.13), shown next to "Jobs" only. 0 or undefined: no badge. */
  jobsBadgeCount?: number;
  /** The full sentence for the count ("3 jobs finished since you last looked"), read by assistive technology as part of the entry's name. */
  jobsBadgeLabel?: string;
  onSignOut: () => void;
  renderLink: React.ComponentType<{
    href: string;
    className?: string;
    children: React.ReactNode;
    onClick?: () => void;
    onKeyDown?: React.KeyboardEventHandler<HTMLElement>;
  }>;
  labels: Record<string, string>;
  resolveHref?: (entry: ProfileMenuEntry) => string;
}

export function UserMenu({
  isAuthenticated = true,
  loginHref,
  languageOptions = [],
  currentLanguage,
  onSelectLanguage,
  onOpenAnalyticsChoice,
  collapsed = false,
  isOpen,
  onClose,
  triggerRef,
  avatarUrl,
  displayName,
  role,
  moderatorPendingItemCount = 0,
  jobsBadgeCount = 0,
  jobsBadgeLabel,
  onSignOut,
  renderLink: Link,
  labels,
  resolveHref,
}: UserMenuProps) {
  const menuRef = React.useRef<HTMLDivElement>(null);
  const languageLabelId = React.useId();

  // Outside click & escape listeners
  React.useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        triggerRef.current?.focus();
      }
    };

    const handleOutsideClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (
        menuRef.current &&
        !menuRef.current.contains(target) &&
        !(triggerRef.current && triggerRef.current.contains(target))
      ) {
        onClose();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('click', handleOutsideClick, true);

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('click', handleOutsideClick, true);
    };
  }, [isOpen, onClose, triggerRef]);

  if (!isOpen) return null;

  // Filter entries based on role
  const visibleEntries = isAuthenticated
    ? profileMenuEntries.filter((entry) => {
        if (entry.requiresModerator) {
          return role === 'moderator';
        }
        return true;
      })
    : [];

  const handleKeyDownOnFirstItem = (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.key === 'Tab' && e.shiftKey) {
      onClose();
    }
  };

  const handleKeyDownOnLastItem = (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.key === 'Tab' && !e.shiftKey) {
      onClose();
    }
  };

  return (
    <>
      {/* Mobile Backdrop Overlay */}
      <div
        className="fixed inset-0 bg-background/50 z-chrome lg:hidden"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Main Menu Container */}
      <div
        ref={menuRef}
        data-testid="user-menu"
        className={`fixed inset-x-0 bottom-0 max-h-[80vh] bg-popover text-popover-foreground rounded-t-xl shadow-2xl border-t border-border ${OVERLAY_MODAL_Z} flex flex-col lg:absolute lg:inset-auto ${collapsed ? 'lg:bottom-3 lg:start-[calc(100%+0.75rem)]' : 'lg:bottom-20 lg:start-4'} lg:w-64 lg:rounded-lg lg:border lg:py-2 lg:shadow-lg transition-transform duration-200`}
      >
        {/* Mobile Header (with Close Button) */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-border lg:hidden">
          <div className="flex-1 min-w-0 flex items-center gap-3">
            {!isAuthenticated ? (
              <span className="font-semibold text-sm truncate">{labels.menu || 'Menu'}</span>
            ) : (
              <>
                {avatarUrl ? (
                  <img src={avatarUrl} alt="" referrerPolicy="no-referrer" className="h-8 w-8 rounded-full object-cover flex-shrink-0" />
                ) : (
                  <div className="h-8 w-8 rounded-full bg-muted flex items-center justify-center text-muted-foreground font-medium flex-shrink-0">
                    {(displayName || 'U')[0].toUpperCase()}
                  </div>
                )}
                <span className="font-semibold text-sm truncate">{displayName || 'User'}</span>
              </>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={labels.close || 'Close menu'}
            className="h-9 w-9 flex items-center justify-center rounded-full hover:bg-muted text-muted-foreground transition-colors flex-shrink-0"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Desktop Header (signed in only: a signed-out visitor has no account to name) */}
        {isAuthenticated && (
          <div className="hidden lg:flex items-center gap-3 px-4 py-3 border-b border-border mb-1">
            {avatarUrl ? (
              <img src={avatarUrl} alt="" referrerPolicy="no-referrer" className="h-8 w-8 rounded-full object-cover flex-shrink-0" />
            ) : (
              <div className="h-8 w-8 rounded-full bg-muted flex items-center justify-center text-muted-foreground font-medium flex-shrink-0">
                {(displayName || 'U')[0].toUpperCase()}
              </div>
            )}
            <span className="font-semibold text-sm truncate min-w-0">{displayName || 'User'}</span>
          </div>
        )}

        {/* Links List */}
        <ul className="flex-1 min-h-0 overflow-y-auto px-2 lg:px-1 space-y-0.5">
          {visibleEntries.map((entry, index) => {
            const Icon = entry.icon;
            const isFirst = index === 0;

            return (
              <React.Fragment key={entry.id}>
                {entry.dividerBefore && (
                  <li className="my-1 border-t border-border" aria-hidden="true" />
                )}

                <li>
                  <Link
                    href={resolveHref ? resolveHref(entry) : (entry.href || '#')}
                    onClick={onClose}
                    onKeyDown={isFirst ? handleKeyDownOnFirstItem : undefined}
                    className={ITEM_CLASS}
                  >
                    <Icon
                      className="h-4 w-4 text-muted-foreground"
                    />
                    <span className="flex-1">{labels[entry.labelKey] || entry.labelKey}</span>
                    {entry.markLabelKey && labels[entry.markLabelKey] && (
                      <>
                      {/* A flex row draws no whitespace, but the accessible name keeps it: "Feed Moderator", not "FeedModerator". */}
                      {' '}
                      <span className="shrink-0 whitespace-nowrap font-mono text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                        {labels[entry.markLabelKey]}
                      </span>
                      </>
                    )}
                    {entry.id === 'moderator-items' && (
                      <CountBadge count={moderatorPendingItemCount} />
                    )}
                    {entry.id === 'jobs' && jobsBadgeCount > 0 && (
                      <>
                        {/* The number is text, never colour alone; the sentence is the accessible name's second half. */}
                        <span aria-hidden="true">
                          <CountBadge count={jobsBadgeCount} />
                        </span>
                        {jobsBadgeLabel && <span className="sr-only">{jobsBadgeLabel}</span>}
                      </>
                    )}
                  </Link>
                </li>
              </React.Fragment>
            );
          })}

          {!isAuthenticated && (
            <li>
              <Link
                href={loginHref || '#'}
                onClick={onClose}
                onKeyDown={handleKeyDownOnFirstItem}
                className={ITEM_CLASS}
              >
                <LogIn aria-hidden="true" className="h-4 w-4 text-muted-foreground" />
                <span className="flex-1">{labels.login || 'Log In'}</span>
              </Link>
            </li>
          )}

          <li className="my-1 border-t border-border" aria-hidden="true" />

          {languageOptions.length > 1 && (
            <li>
              <div role="group" aria-labelledby={languageLabelId} className="px-4 py-2">
                <span id={languageLabelId} className="flex items-center gap-3 text-sm">
                  <Languages aria-hidden="true" className="h-4 w-4 text-muted-foreground" />
                  {labels.language || 'Language'}
                </span>
                <div className="mt-2 flex flex-wrap gap-2">
                  {languageOptions.map((option) => {
                    const isCurrent = option.code === currentLanguage;
                    return (
                      <button
                        key={option.code}
                        type="button"
                        lang={option.code}
                        aria-pressed={isCurrent}
                        onClick={() => {
                          onClose();
                          // The button goes away with the menu: focus goes back to the trigger instead of being lost.
                          triggerRef.current?.focus();
                          if (!isCurrent) onSelectLanguage?.(option.code);
                        }}
                        className={`inline-flex items-center justify-center gap-1 min-h-11 flex-1 whitespace-nowrap rounded-md border-2 border-ink px-3 py-2 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-secondary ${isCurrent ? 'bg-brand text-brand-foreground' : 'bg-card text-foreground hover:bg-muted'}`}
                      >
                        {/* A mark as well as the fill: colour is never the only signal (WCAG 1.4.1). */}
                        {isCurrent && <Check aria-hidden="true" className="h-4 w-4 flex-shrink-0" />}
                        {option.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </li>
          )}

          {!isAuthenticated && onOpenAnalyticsChoice && (
            <li>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAnalyticsChoice();
                }}
                className={ITEM_CLASS}
              >
                <ChartColumn aria-hidden="true" className="h-4 w-4 text-muted-foreground" />
                <span className="flex-1">{labels.analyticsChoice || 'analyticsChoice'}</span>
              </button>
            </li>
          )}

          {legalMenuEntries.map((entry, index) => {
            const Icon = entry.icon;
            // Signed out, the last legal link is the menu's last item; signed in, Log Out is.
            const isLastItem = !isAuthenticated && index === legalMenuEntries.length - 1;
            return (
              <li key={entry.id}>
                <Link
                  href={entry.href || '#'}
                  onClick={onClose}
                  onKeyDown={isLastItem ? handleKeyDownOnLastItem : undefined}
                  className={ITEM_CLASS}
                >
                  <Icon aria-hidden="true" className="h-4 w-4 text-muted-foreground" />
                  <span className="flex-1">{labels[entry.labelKey] || entry.labelKey}</span>
                </Link>
              </li>
            );
          })}

          {isAuthenticated && (
            <>
              {/* Trailing divider always before Log Out */}
              <li className="my-1 border-t border-border" aria-hidden="true" />

              {/* Log Out Trigger */}
              <li>
                <button
                  type="button"
                  onClick={() => {
                    onSignOut();
                    onClose();
                  }}
                  onKeyDown={handleKeyDownOnLastItem}
                  className="min-h-11 w-full flex items-center gap-3 px-4 py-2 hover:bg-muted text-sm text-destructive dark:text-red-400 hover:text-destructive dark:hover:text-red-400 rounded-md transition-colors text-start"
                >
                  <LogOut className="h-4 w-4" />
                  <span>{labels.logout || 'Log Out'}</span>
                </button>
              </li>
            </>
          )}
        </ul>
      </div>
    </>
  );
}
