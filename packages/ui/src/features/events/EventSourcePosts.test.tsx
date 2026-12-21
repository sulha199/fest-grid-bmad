import React from 'react';
import { render, screen, fireEvent, within, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { EventSourcePosts, type EventSourcePostsProps } from './EventSourcePosts';
import type { EventDetailViewLabels, EventDetailViewSourcePost } from './EventDetailView.types';

afterEach(cleanup);

const labels = {
  viewOriginalPostLabel: 'View original post',
  viewSourceLabel: 'View source',
  publishedLabel: 'Published',
  sourcesHeading: 'Sources',
  sourcesCountLabel: (n: number) => `${n} posts`,
  sourcePostsPrimaryLabel: 'Main post',
  viewPosterButton: 'View poster',
  hidePosterButton: 'Hide poster',
  embedRegionLabel: 'Embedded post',
  contentNoLongerAvailableLabel: 'Gone',
  embedLoadingLabel: 'Loading embed',
  coauthorsListAriaLabel: 'Co-authors',
} as unknown as EventDetailViewLabels;

const media = { eventName: 'Contoh Festival', imageUrl: 'https://example.com/poster.jpg', imageAlt: 'Poster' };

const post = (over: Partial<EventDetailViewSourcePost>): EventDetailViewSourcePost => ({
  postId: 'p1',
  isPrimary: false,
  originalPostUrl: 'https://instagram.com/p/aaa',
  account: { accountId: 'a1', username: 'akun_contoh', displayName: 'Akun Contoh', platform: 'instagram' },
  coauthors: [],
  ...over,
});

const renderSources = (over: Partial<EventSourcePostsProps> = {}) =>
  render(<EventSourcePosts labels={labels} locale="en-US" media={media} {...over} />);

describe('EventSourcePosts (Story 11.25, PB8)', () => {
  it('renders nothing without any source post, link or media', () => {
    const { container } = renderSources({ media: { eventName: 'x' } });
    expect(container).toBeEmptyDOMElement();
  });

  it('with no sourcePosts the single-post attribution is the one row (account, date, original and source links)', () => {
    renderSources({
      originalPostUrl: 'https://instagram.com/p/aaa',
      sourcePostUrl: 'https://example.com/source',
      publishedAt: '2026-12-01T10:00:00Z',
      accountUsername: 'akun_contoh',
    });
    expect(screen.getByRole('heading', { level: 2, name: 'Sources' })).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    expect(screen.getByText('@akun_contoh')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /View original post/ })).toHaveAttribute('href', 'https://instagram.com/p/aaa');
    expect(screen.getByRole('link', { name: /View source/ })).toHaveAttribute('href', 'https://example.com/source');
    expect(screen.getByText('Published', { exact: false })).toBeInTheDocument();
  });

  it('shows no poster, no embed and no image before the visitor expands, and an aria-expanded button', () => {
    const { container } = renderSources({ originalPostUrl: 'https://instagram.com/p/aaa', media: { ...media, instagramEmbedStatus: 'AVAILABLE', instagramEmbedHtml: '<blockquote class="instagram-media">x</blockquote>' } });
    const opener = screen.getByRole('button', { name: 'View poster' });
    expect(opener).toHaveAttribute('aria-expanded', 'false');
    expect(container.querySelector('img')).toBeNull();
    expect(screen.queryByRole('region', { name: 'Embedded post' })).toBeNull();
    expect(container.innerHTML).not.toContain('instagram-media');
  });

  it('expands to the event image without an embed, reports the first expand once, and keeps focus on the button', () => {
    const onExpand = vi.fn();
    renderSources({ originalPostUrl: 'https://instagram.com/p/aaa', onExpandPrimarySource: onExpand });
    const opener = screen.getByRole('button', { name: 'View poster' });
    opener.focus();
    fireEvent.click(opener);
    expect(screen.getByRole('img', { name: 'Poster' })).toHaveAttribute('src', 'https://example.com/poster.jpg');
    expect(onExpand).toHaveBeenCalledTimes(1);
    const hide = screen.getByRole('button', { name: 'Hide poster' });
    expect(hide).toHaveAttribute('aria-expanded', 'true');
    expect(hide).toHaveFocus();
    expect(hide.getAttribute('aria-controls')).toBe(opener.getAttribute('aria-controls'));
    fireEvent.click(hide);
    fireEvent.click(screen.getByRole('button', { name: 'View poster' }));
    expect(onExpand).toHaveBeenCalledTimes(1);
  });

  it('expands to the Instagram embed when the embed status is known', () => {
    renderSources({
      originalPostUrl: 'https://instagram.com/p/aaa',
      media: { ...media, instagramEmbedStatus: 'AVAILABLE', instagramEmbedHtml: '<blockquote class="instagram-media">x</blockquote>' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'View poster' }));
    expect(screen.getByRole('region', { name: 'Embedded post' })).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: 'Poster' })).toBeNull();
  });

  it('multiple posts: one row each, the count, the badge and the expand button only on the primary, a link only on the others', () => {
    renderSources({
      sourcePosts: [
        post({ postId: 'p1', isPrimary: true, postedAt: '2026-12-01T10:00:00Z' }),
        post({ postId: 'p2', originalPostUrl: 'https://instagram.com/p/bbb', account: { accountId: 'a2', username: 'lain' } }),
      ],
    });
    expect(screen.getByText('2 posts')).toBeInTheDocument();
    const [primary, other] = screen.getAllByRole('listitem');
    expect(within(primary).getByText('Main post')).toBeInTheDocument();
    expect(within(primary).getByText('Akun Contoh')).toBeInTheDocument();
    expect(within(primary).getByRole('button', { name: 'View poster' })).toBeInTheDocument();
    expect(within(other).queryByRole('button')).toBeNull();
    expect(within(other).getByText('@lain')).toBeInTheDocument();
    expect(within(other).getByRole('link', { name: /View original post/ })).toHaveAttribute('href', 'https://instagram.com/p/bbb');
    expect(screen.getAllByRole('button', { name: /poster/ })).toHaveLength(1);
  });

  it('every external link opens safely and is a 44 px square; co-authors keep showing', () => {
    renderSources({
      sourcePosts: [
        post({
          postId: 'p1',
          isPrimary: true,
          coauthors: [{ accountId: 'c1', username: 'rekan', displayName: 'Rekan', isSubscribed: false, isTogglePending: false }],
        }),
        post({ postId: 'p2' }),
      ],
      onSubscribeToCoauthor: vi.fn(),
    });
    for (const link of screen.getAllByRole('link', { name: /View original post/ })) {
      expect(link).toHaveAttribute('target', '_blank');
      expect(link).toHaveAttribute('rel', 'noopener noreferrer');
      expect(link).toHaveClass('h-11', 'w-11');
    }
    expect(screen.getByRole('list', { name: 'Co-authors' })).toBeInTheDocument();
    expect(screen.getByText('Rekan')).toBeInTheDocument();
  });

  it('stage 4: the section, rows and buttons follow the neobrutalist prototype (ink borders, hard shadow, orange icon square, count sticker)', () => {
    renderSources({ sourcePosts: [post({ postId: 'p1', isPrimary: true }), post({ postId: 'p2' })] });
    const heading = screen.getByRole('heading', { level: 2, name: 'Sources' });
    expect(heading.closest('section')).toHaveClass('border-t-2', 'border-ink');
    expect(heading.querySelector('span[aria-hidden="true"]')).toHaveClass('bg-highlight', 'border-2', 'border-ink');
    expect(screen.getByText('2 posts')).toHaveClass('bg-secondary', '-rotate-2', 'border-2', 'border-ink');
    for (const row of screen.getAllByRole('listitem')) expect(row).toHaveClass('rounded-lg', 'border-2', 'border-ink', 'shadow');
    expect(screen.getByRole('button', { name: 'View poster' })).toHaveClass('bg-brand', 'border-2', 'border-ink', 'min-h-11');
    expect(screen.getByText('Main post')).toHaveClass('bg-brand', 'font-mono');
    for (const link of screen.getAllByRole('link', { name: /View original post/ })) expect(link).toHaveClass('border-2', 'border-ink', 'h-11', 'w-11');
  });

  it('the avatar tile shows the account profile picture (else the platform icon) with the platform tag; the link square is named by aria-label', () => {
    renderSources({
      sourcePosts: [
        post({ postId: 'p1', isPrimary: true, account: { accountId: 'a1', username: 'a', displayName: 'A', platform: 'instagram', profileImageUrl: 'https://example.com/a.jpg' } }),
        post({ postId: 'p2' }),
      ],
    });
    const [first, second] = screen.getAllByRole('listitem');
    expect(first.querySelector('img')).toHaveAttribute('src', 'https://example.com/a.jpg');
    expect(second.querySelector('img')).toBeNull();
    for (const row of [first, second]) expect(within(row).getByText('IG')).toBeInTheDocument();
    expect(within(second).getByRole('link', { name: 'View original post' })).toHaveAttribute('title', 'View original post');
    // The poster button's word stays its accessible name when it is hidden on phones.
    expect(within(first).getByRole('button', { name: 'View poster' })).toBeInTheDocument();
    expect(within(second).queryByRole('button')).toBeNull();
  });

  it('with no source link but an image the primary row still offers the poster', () => {
    renderSources({});
    expect(screen.getByRole('button', { name: 'View poster' })).toBeInTheDocument();
  });

  it('co-authors without any source row still show', () => {
    renderSources({
      media: { eventName: 'x' },
      coauthors: [{ accountId: 'c1', username: 'rekan', displayName: 'Rekan', isSubscribed: false, isTogglePending: false }],
    });
    expect(screen.getByText('Rekan')).toBeInTheDocument();
  });

  it('with several posts and none flagged primary the first row is the primary one and its poster can be opened', () => {
    renderSources({ sourcePosts: [post({ postId: 'p1' }), post({ postId: 'p2', originalPostUrl: 'https://instagram.com/p/bbb' })] });
    const buttons = screen.getAllByRole('button', { name: 'View poster' });
    expect(buttons).toHaveLength(1);
    fireEvent.click(buttons[0]);
    expect(buttons[0]).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('img', { name: 'Poster' })).toBeInTheDocument();
  });

  it('with several posts flagged primary only the first is expandable (one button, one panel id)', () => {
    renderSources({ sourcePosts: [post({ postId: 'p1', isPrimary: true }), post({ postId: 'p2', isPrimary: true, originalPostUrl: 'https://instagram.com/p/bbb' })] });
    expect(screen.getAllByRole('button', { name: 'View poster' })).toHaveLength(1);
    expect(screen.getAllByText('Main post')).toHaveLength(1);
  });

  it('a post whose original and source URL are the same renders its link once without a duplicate-key warning', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    renderSources({ originalPostUrl: 'https://example.com/same', sourcePostUrl: 'https://example.com/same' });
    expect(error.mock.calls.filter((call) => String(call[0]).includes('same key'))).toEqual([]);
    error.mockRestore();
  });

  it('while the embed queries are in flight the opened panel shows a labelled skeleton, not the image', () => {
    renderSources({ originalPostUrl: 'https://instagram.com/p/aaa', media: { ...media, instagramEmbedPending: true } });
    fireEvent.click(screen.getByRole('button', { name: 'View poster' }));
    const pending = screen.getByTestId('source-embed-pending');
    expect(pending).toHaveAttribute('aria-busy', 'true');
    expect(within(pending).getByText('Loading embed')).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: 'Poster' })).not.toBeInTheDocument();
  });

  it('once the embed has arrived the skeleton is gone', () => {
    renderSources({ originalPostUrl: 'https://instagram.com/p/aaa', media: { ...media, instagramEmbedPending: false, instagramEmbedStatus: 'UNAVAILABLE', instagramEmbedDurableImageUrl: 'https://example.com/d.jpg' } });
    fireEvent.click(screen.getByRole('button', { name: 'View poster' }));
    expect(screen.queryByTestId('source-embed-pending')).not.toBeInTheDocument();
  });
});
