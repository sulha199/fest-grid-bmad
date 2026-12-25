import * as React from 'react';
import { UserPlus, UserCheck } from 'lucide-react';
import { AccountAvatar } from '../../core/account-avatar';
import { getAccountIdentityLabel } from '../../core/account-identity';
import { LocationLink } from '../../core/LocationLink';
import { buildLocationSearchQuery, isLocationTrustworthy } from '@festgrid/domain/geolocation';
import { getPlatformDisplayName } from '@festgrid/domain/scraper';
import type { SubscribedAccountCardProps } from './SubscribedAccountCard.types';

export function SubscribedAccountCard({
  account,
  accountHref,
  isSubscribed,
  onSubscribe,
  onUnsubscribe,
  isStatusLoading,
  isTogglePending,
  labels,
  size,
  className = '',
  location,
  variant = 'detail',
  showPlatformBadge,
}: SubscribedAccountCardProps) {
  const displayNameTextClass = size === 'lg' ? 'text-lg' : '';
  const usernameTextClass = size === 'lg' ? 'text-base' : 'text-sm';

  const ariaLabel = isStatusLoading
    ? labels?.checkingSubscriptionLabel || 'Checking subscription status'
    : isSubscribed
    ? labels?.unsubscribeLabel || 'Unsubscribe'
    : labels?.subscribeLabel || 'Subscribe';

  // Story 11.25 (PB4): the labelled follow button. The visible text is the accessible name; `aria-pressed` is the one state signal.
  const isLabelledFollow = variant === 'detail' && !!labels?.followLabel && !!labels?.followingLabel;
  // While the status loads the visible text (the accessible name) is the checking label, never "Follow" (the viewer may already follow).
  const followText = isStatusLoading
    ? labels?.checkingSubscriptionLabel || labels?.followLabel
    : isSubscribed
      ? labels?.followingLabel
      : labels?.followLabel;

  // A viewer who may not follow loses the toggle once unfollowed: hand focus to the account first, so it never falls to <body>.
  const togglesAway = !!onUnsubscribe && !onSubscribe;
  const unfollow = togglesAway
    ? (event?: React.MouseEvent<HTMLElement>) => {
        (event?.currentTarget.parentElement?.previousElementSibling as HTMLElement | null)?.focus();
        onUnsubscribe();
      }
    : onUnsubscribe;
  const handleClick = isStatusLoading ? undefined : isSubscribed ? unfollow : onSubscribe;
  // The toggle is drawn only for an action the viewer may take: Follow needs `onSubscribe` (moderators), Following needs
  // `onUnsubscribe`. While the status loads it is unknown which one applies, so only a viewer who may follow sees it.
  const hasAction = isStatusLoading || !isSubscribed ? !!onSubscribe : !!onUnsubscribe;
  const isDisabled = !!isStatusLoading || !!isTogglePending;

  const primaryLabel = getAccountIdentityLabel(
    account.displayName,
    account.username,
    labels?.unknownAccountLabel || 'Unknown account'
  );

  const identityContent = (
    <>
      <AccountAvatar
        profileImageUrl={account.profileImageUrl}
        displayName={account.displayName}
        username={account.username}
        size={size}
        platform={account.platform}
      />
      <div className="flex flex-col min-w-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className={`truncate font-medium ${displayNameTextClass}`} title={primaryLabel}>{primaryLabel}</span>
          {showPlatformBadge && account.platform && (
            <span className="text-xs bg-secondary text-secondary-foreground px-2 py-0.5 rounded-full shrink-0">
              {getPlatformDisplayName(account.platform as Parameters<typeof getPlatformDisplayName>[0])}
            </span>
          )}
        </div>
        {location && isLocationTrustworthy(location) ? (
          <span className={`truncate text-gray-500 dark:text-gray-400 ${usernameTextClass}`}>
            <LocationLink
              name={location.name}
              searchQuery={buildLocationSearchQuery({ name: location.name, city: location.city })}
            />
          </span>
        ) : (
          account.displayName && account.username && (
            <span className={`truncate text-gray-500 dark:text-gray-400 ${usernameTextClass}`} title={account.username}>@{account.username}</span>
          )
        )}
      </div>
    </>
  );

  return (
    <div className={`flex items-center justify-between w-full ${className}`}>
      {accountHref ? (
        <a
          href={accountHref}
          className="flex items-center gap-3 min-w-0 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          {identityContent}
        </a>
      ) : (
        <div className="flex items-center gap-3 min-w-0" tabIndex={togglesAway ? -1 : undefined}>
          {identityContent}
        </div>
      )}
      {isLabelledFollow && hasAction && (
        <div className="ms-4 flex-shrink-0">
          <button
            type="button"
            data-testid="subscribe-toggle"
            onClick={handleClick}
            disabled={isDisabled}
            aria-busy={!!isStatusLoading || !!isTogglePending}
            aria-pressed={isStatusLoading ? undefined : isSubscribed}
            className={`inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg border px-4 text-sm font-semibold disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
              isSubscribed ? 'border-border bg-muted text-foreground' : 'border-primary bg-background text-foreground hover:bg-muted'
            }`}
          >
            {isSubscribed ? (
              <UserCheck className="h-4 w-4" aria-hidden="true" />
            ) : (
              <UserPlus className="h-4 w-4" aria-hidden="true" />
            )}
            <span>{followText}</span>
          </button>
        </div>
      )}
      {variant !== 'list' && !isLabelledFollow && hasAction && (
        <div className="ms-4 flex-shrink-0">
          <button
            type="button"
            data-testid="subscribe-toggle"
            onClick={handleClick}
            disabled={isDisabled}
            aria-busy={!!isStatusLoading || !!isTogglePending}
            aria-pressed={isStatusLoading ? undefined : isSubscribed}
            aria-label={ariaLabel}
            className="rounded-full p-2 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            {isStatusLoading ? (
              <UserPlus className="w-5 h-5 text-gray-400 opacity-40" aria-hidden="true" />
            ) : isSubscribed ? (
              <UserCheck className="w-5 h-5 text-primary" aria-hidden="true" />
            ) : (
              <UserPlus className="w-5 h-5 text-gray-400 hover:text-gray-600" aria-hidden="true" />
            )}
          </button>
        </div>
      )}
    </div>
  );
}
