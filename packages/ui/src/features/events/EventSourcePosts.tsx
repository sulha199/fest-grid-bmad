import React from 'react';
import { ChevronDown, ExternalLink, Image as ImageIcon } from 'lucide-react';
import { BUTTON_PRESS_CLASS } from '../../core/ui/button';
import { detectPlatformFromUrl } from '@festgrid/domain';
import type {
  EventDetailViewCoauthor,
  EventDetailViewLabels,
  EventDetailViewSourcePost,
} from './EventDetailView.types';
import { EventImage } from './EventImage';
import { InstagramEmbed } from './InstagramEmbed';
import { SubscribedAccountCard } from '../subscriptions';
import { PlatformIcon } from '../../core/platform-icon';
import { formatShortEventDateTime } from './format-event-date';

interface SourceRow {
  key: string;
  isPrimary: boolean;
  name: string | null;
  postedAt: string | null;
  platform: string | null;
  /** The account's profile picture (the avatar tile), when the post carries one. */
  avatarUrl?: string | null;
  links: { href: string; label: string }[];
  coauthors: EventDetailViewCoauthor[];
}

export interface EventSourcePostsProps {
  sourcePosts?: EventDetailViewSourcePost[];
  /** The single-post data of the event (used when there is no `sourcePosts` list of two or more). */
  originalPostUrl?: string | null;
  sourcePostUrl?: string | null;
  publishedAt?: string | null;
  accountName?: string | null;
  accountUsername?: string | null;
  accountPlatform?: string | null;
  coauthors?: EventDetailViewCoauthor[];
  onSubscribeToCoauthor?: (accountId: string) => void;
  onUnsubscribeFromCoauthor?: (accountId: string) => void;
  isSubscriptionStatusLoading?: boolean;
  /** What the primary row's panel shows after the expand: the Instagram embed, else the event image. */
  media: {
    eventName: string;
    imageUrl?: string | null;
    imageAlt?: string | null;
    videoUrl?: string | null;
    videoAlt?: string | null;
    imageFallbackUrl?: string | null;
    instagramEmbedStatus?: 'AVAILABLE' | 'UNAVAILABLE' | null;
    instagramEmbedHtml?: string | null;
    instagramEmbedDurableImageUrl?: string | null;
    /** True while the embed queries (started by the first expand) are in flight: the panel shows a skeleton of its own size instead of the image. */
    instagramEmbedPending?: boolean;
  };
  /** Called once, the first time the visitor expands the primary row. */
  onExpandPrimarySource?: () => void;
  /** The event's hashtags (owner request 2026-12-24: one chip row directly under the header, above the first source row). Empty or omitted: no row, no gap. */
  hashtags?: readonly string[] | null;
  onHashtagClick?: (hashtag: string) => void;
  labels: EventDetailViewLabels;
  locale: string;
}

/** The two-letter tag on the avatar tile. */
function platformTag(platform?: string | null): string {
  const p = (platform ?? 'instagram').toLowerCase();
  return p === 'instagram' ? 'IG' : p.slice(0, 2).toUpperCase();
}

/** `@username` (or the display name) of a post's account. */
function accountLabel(displayName?: string | null, username?: string | null): string | null {
  return displayName?.trim() || (username?.trim() ? `@${username.trim()}` : null);
}

/**
 * Story 11.25 (PB8): "Sources". One disclosure row per source post; only the primary post expands, to the poster (the Instagram embed,
 * else the event image). **Nothing of the embed is rendered, and the caller fetches nothing, until the visitor expands the row**
 * (AD-16 Rule 7: the primary content never waits for the oEmbed). Non-primary posts show the link only. With fewer than two source
 * posts the existing single-post attribution is the one row.
 */
export const EventSourcePosts: React.FC<EventSourcePostsProps> = ({
  sourcePosts,
  originalPostUrl,
  sourcePostUrl,
  publishedAt,
  accountName,
  accountUsername,
  accountPlatform,
  coauthors,
  onSubscribeToCoauthor,
  onUnsubscribeFromCoauthor,
  isSubscriptionStatusLoading,
  media,
  onExpandPrimarySource,
  hashtags,
  onHashtagClick,
  labels,
  locale,
}) => {
  const [expanded, setExpanded] = React.useState(false);
  const panelId = React.useId();
  const hasExpandedOnce = React.useRef(false);

  const hasMultiplePosts = !!sourcePosts && sourcePosts.length > 1;
  const rawRows: SourceRow[] = hasMultiplePosts
    ? (sourcePosts as EventDetailViewSourcePost[]).map((post) => {
        const href = post.originalPostUrl || post.sourcePostUrl || null;
        return {
          key: post.postId,
          isPrimary: post.isPrimary,
          name: accountLabel(post.account?.displayName, post.account?.username),
          postedAt: post.postedAt ?? null,
          platform: post.account?.platform || detectPlatformFromUrl(href || '') || 'instagram',
          avatarUrl: post.account?.profileImageUrl ?? null,
          links: href ? [{ href, label: post.originalPostUrl ? labels.viewOriginalPostLabel : labels.viewSourceLabel }] : [],
          coauthors: post.coauthors,
        };
      })
    : originalPostUrl || sourcePostUrl || media.imageUrl || media.videoUrl || media.imageFallbackUrl
      ? [
          {
            key: 'single',
            isPrimary: true,
            name: accountLabel(accountName, accountUsername),
            postedAt: publishedAt ?? null,
            platform: accountPlatform || detectPlatformFromUrl(originalPostUrl || sourcePostUrl || '') || 'instagram',
            links: [
              ...(originalPostUrl ? [{ href: originalPostUrl, label: labels.viewOriginalPostLabel }] : []),
              ...(sourcePostUrl && !(originalPostUrl && detectPlatformFromUrl(sourcePostUrl) === 'instagram')
                ? [{ href: sourcePostUrl, label: labels.viewSourceLabel }]
                : []),
            ],
            coauthors: coauthors ?? [],
          },
        ]
      : [];

  // Exactly one row is the primary one: the first flagged `isPrimary`, else the first row (a list with none flagged would leave the poster
  // unreachable; several flagged would give duplicate panel ids and one shared `expanded` flag).
  const primaryIndex = Math.max(0, rawRows.findIndex((row) => row.isPrimary));
  const rows: SourceRow[] = rawRows.map((row, index) => ({ ...row, isPrimary: index === primaryIndex }));

  // Co-authors with no source link at all still show (the old block rendered them regardless of the attribution).
  const orphanCoauthors = rows.length === 0 && coauthors && coauthors.length > 0 ? coauthors : [];
  // Owner answer 2026-12-24: the hashtags live in this section, so an event with hashtags and no posts still draws it (header and chips only).
  const hasHashtags = !!hashtags && hashtags.length > 0;
  if (rows.length === 0 && orphanCoauthors.length === 0 && !hasHashtags) return null;

  const formatPosted = (iso: string) =>
    formatShortEventDateTime(locale, undefined, new Date(iso), false, {
      today: labels.today,
      tomorrow: labels.tomorrow,
      yesterday: labels.yesterday,
    });

  const renderCoauthors = (list: EventDetailViewCoauthor[]) =>
    list.length > 0 ? (
      <ul className="flex flex-col gap-2" aria-label={labels.coauthorsListAriaLabel}>
        {list.map((coauthor) => (
          <li key={coauthor.accountId}>
            <SubscribedAccountCard
              account={{
                accountId: coauthor.accountId,
                platform: coauthor.platform,
                username: coauthor.username,
                displayName: coauthor.displayName,
                profileImageUrl: coauthor.profileImageUrl,
              }}
              accountHref={coauthor.accountHref}
              isSubscribed={coauthor.isSubscribed}
              onSubscribe={onSubscribeToCoauthor ? () => onSubscribeToCoauthor(coauthor.accountId) : undefined}
              onUnsubscribe={onUnsubscribeFromCoauthor ? () => onUnsubscribeFromCoauthor(coauthor.accountId) : undefined}
              isStatusLoading={isSubscriptionStatusLoading}
              isTogglePending={coauthor.isTogglePending}
              variant="detail"
              size="sm"
              labels={{
                subscribeLabel: labels.subscribeButtonLabel,
                unsubscribeLabel: labels.unsubscribeButtonLabel,
                checkingSubscriptionLabel: labels.checkingSubscriptionLabel,
                unknownAccountLabel: labels.unknownAccountLabel,
              }}
            />
          </li>
        ))}
      </ul>
    ) : null;

  const toggle = () => {
    setExpanded((value) => !value);
    if (!hasExpandedOnce.current) {
      hasExpandedOnce.current = true;
      onExpandPrimarySource?.();
    }
  };

  const count = rows.length;
  const countText = labels.sourcesCountLabel(count);

  return (
    <section className="flex flex-col gap-3.5 border-t-2 border-ink pt-6">
      <div className="flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-wider text-foreground">
          <span aria-hidden="true" className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border-2 border-ink bg-highlight">
            <PlatformIcon platform="instagram" className="h-3 w-3 text-pastel-foreground" />
          </span>
          {labels.sourcesHeading}
        </h2>
        {rows.length > 0 && (
          <span className="-rotate-2 rounded-md border-2 border-ink bg-secondary px-2 py-0.5 font-mono text-[11px] font-bold uppercase text-secondary-foreground shadow-sm">
            {countText}
          </span>
        )}
      </div>
      {hasHashtags && (
        <ul className="flex flex-wrap gap-x-1.5 gap-y-3" aria-label={labels.hashtagsListAriaLabel}>
          {hashtags!.map((tag, idx) => (
            <li key={`hashtag-${idx}`} className="min-w-0 max-w-full">
              {onHashtagClick ? (
                <button
                  type="button"
                  onClick={() => onHashtagClick(tag)}
                  className="relative max-w-full break-all rounded-md border-2 border-ink bg-card px-2.5 py-0.5 text-start font-mono text-[11px] font-bold text-foreground transition-[transform,background-color] hover:bg-brand hover:text-pastel-foreground motion-safe:hover:-translate-y-px after:absolute after:-inset-x-1 after:-inset-y-[11px] after:content-['']"
                >
                  #{tag}
                </button>
              ) : (
                <span className="inline-block max-w-full break-all rounded-md border-2 border-ink bg-card px-2.5 py-0.5 font-mono text-[11px] font-bold text-foreground">
                  #{tag}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {rows.length > 0 && (
        <ol className="flex flex-col gap-3.5">
          {rows.map((row) => {
            const isExpandable = row.isPrimary;
            const showBadge = hasMultiplePosts && row.isPrimary;
            return (
              <li key={row.key} className="flex flex-col gap-2 rounded-lg border-2 border-ink bg-card p-3.5 text-sm shadow">
                {/* One compact row like the owner prototype: avatar tile, name and badge, date; the poster button and the link squares at the right (they drop under the text when the row is too narrow). */}
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                  <div className="flex min-w-40 flex-1 items-center gap-3">
                    <span
                      aria-hidden="true"
                      className="relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-md border-2 border-ink bg-ink text-background"
                    >
                      {row.avatarUrl ? (
                        <img src={row.avatarUrl} alt="" className="h-full w-full object-cover" />
                      ) : (
                        <PlatformIcon platform={row.platform ?? 'instagram'} className="h-5 w-5" />
                      )}
                      <span className="absolute bottom-0 end-0 bg-red-700 px-1 font-mono text-[11px] font-bold leading-4 text-white">
                        {platformTag(row.platform)}
                      </span>
                    </span>
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {row.name && <span className="min-w-0 break-words text-xs font-bold text-foreground sm:text-sm">{row.name}</span>}
                        {showBadge && (
                          <span className="rounded border border-ink bg-brand px-1.5 py-0.5 font-mono text-[11px] font-bold uppercase leading-4 text-pastel-foreground">
                            {labels.sourcePostsPrimaryLabel}
                          </span>
                        )}
                      </div>
                      {row.postedAt && (
                        <span className="font-mono text-[11px] uppercase leading-4 text-muted-foreground">
                          <span className="sr-only">{labels.publishedLabel} </span>
                          {formatPosted(row.postedAt)}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {isExpandable && (
                      <button
                        type="button"
                        aria-expanded={expanded}
                        aria-controls={panelId}
                        onClick={toggle}
                        className={`${BUTTON_PRESS_CLASS} inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-md bg-brand px-3 text-xs font-bold text-pastel-foreground transition-[transform,box-shadow,background-color] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
                      >
                        <ImageIcon className="h-4 w-4" aria-hidden="true" />
                        {/* Phones show the icons only, as the owner prototype does; the word stays the accessible name. */}
                        <span className="sr-only sm:not-sr-only">{expanded ? labels.hidePosterButton : labels.viewPosterButton}</span>
                        <ChevronDown className={`h-4 w-4 transition-transform ${expanded ? 'rotate-180' : ''}`} aria-hidden="true" />
                      </button>
                    )}
                    {row.links.map((link, linkIndex) => (
                      <a
                        key={`${linkIndex}-${link.href}`}
                        href={link.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={link.label}
                        title={link.label}
                        className={`${BUTTON_PRESS_CLASS} inline-flex h-11 w-11 items-center justify-center rounded-md bg-card text-foreground transition-[transform,box-shadow,background-color] hover:bg-highlight hover:text-pastel-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
                      >
                        <ExternalLink className="h-4 w-4" aria-hidden="true" />
                      </a>
                    ))}
                  </div>
                </div>
                {isExpandable && (
                  <div id={panelId} hidden={!expanded} className="min-w-0 border-t-2 border-ink pt-3">
                    {expanded &&
                      (media.instagramEmbedPending && !media.instagramEmbedStatus ? (
                        <div role="status" aria-busy="true" data-testid="source-embed-pending" className="flex flex-col gap-2">
                          <span className="sr-only">{labels.embedLoadingLabel}</span>
                          <div aria-hidden="true" className="aspect-square w-full animate-pulse rounded-lg border-2 border-ink bg-muted" />
                        </div>
                      ) : media.instagramEmbedStatus ? (
                        <InstagramEmbed
                          status={media.instagramEmbedStatus}
                          html={media.instagramEmbedHtml}
                          durableImageUrl={media.instagramEmbedDurableImageUrl}
                          durableImageAlt={media.imageAlt}
                          eventName={media.eventName}
                          labels={{
                            contentNoLongerAvailableLabel: labels.contentNoLongerAvailableLabel,
                            embedLoadingLabel: labels.embedLoadingLabel,
                            embedRegionLabel: labels.embedRegionLabel,
                          }}
                        />
                      ) : (
                        <EventImage
                          imageUrl={media.imageUrl}
                          imageAlt={media.imageAlt}
                          eventName={media.eventName}
                          videoUrl={media.videoUrl}
                          videoAlt={media.videoAlt}
                          imageFallbackUrl={media.imageFallbackUrl}
                          originalPostUrl={originalPostUrl}
                          sourcePostUrl={sourcePostUrl}
                          videoUnavailableLabel={labels.videoUnavailableLabel}
                          viewOriginalPostLabel={labels.viewOriginalPostLabel}
                          viewSourceLabel={labels.viewSourceLabel}
                        />
                      ))}
                  </div>
                )}
                {renderCoauthors(row.coauthors)}
              </li>
            );
          })}
        </ol>
      )}
      {renderCoauthors(orphanCoauthors)}
    </section>
  );
};
