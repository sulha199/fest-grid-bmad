import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { SubscribedAccountCard } from './SubscribedAccountCard';
import React from 'react';

describe('SubscribedAccountCard', () => {
  afterEach(() => {
    cleanup();
  });

  const defaultProps = {
    account: {
      accountId: '123',
      platform: 'instagram',
      displayName: 'Test User',
      username: 'testuser',
      profileImageUrl: 'https://example.com/avatar.jpg',
    },
    accountHref: '/instagram/123',
    isSubscribed: false,
  };

  it('renders AccountAvatar with the account image props and link to accountHref', () => {
    render(<SubscribedAccountCard {...defaultProps} />);

    // Check if link exists and has the right href
    const link = screen.getByRole('link');
    expect(link).toHaveAttribute('href', '/instagram/123');

    // Check text
    expect(screen.getByText('Test User')).toBeInTheDocument();
    expect(screen.getByText('@testuser')).toBeInTheDocument();

    // Check image from AccountAvatar
    const img = screen.getByTestId('avatar-image');
    expect(img).toHaveAttribute('src', 'https://example.com/avatar.jpg');
  });

  it('AccountAvatar renders the platform icon fallback when profileImageUrl is missing (platform is threaded through)', () => {
    const props = {
      ...defaultProps,
      account: {
        ...defaultProps.account,
        profileImageUrl: null,
      },
    };
    render(<SubscribedAccountCard {...props} />);

    // account.platform ('instagram') is threaded into AccountAvatar, so the
    // platform-icon fallback renders instead of the old generic silhouette.
    expect(screen.getByTestId('avatar-fallback-platform-icon')).toBeInTheDocument();
    expect(screen.queryByTestId('avatar-fallback-placeholder')).not.toBeInTheDocument();
  });

  it('shows the not-subscribed toggle and calls onSubscribe on click when isSubscribed is false', () => {
    const onSubscribeMock = vi.fn();
    render(<SubscribedAccountCard {...defaultProps} onSubscribe={onSubscribeMock} />);

    const button = screen.getByTestId('subscribe-toggle');
    expect(button).toBeInTheDocument();
    expect(button).toHaveAttribute('aria-label', 'Subscribe');
    expect(button).toHaveAttribute('aria-pressed', 'false');
    expect(button).not.toBeDisabled();

    fireEvent.click(button);
    expect(onSubscribeMock).toHaveBeenCalledTimes(1);
  });

  it('shows the subscribed toggle and calls onUnsubscribe on click when isSubscribed is true', () => {
    const onUnsubscribeMock = vi.fn();
    render(
      <SubscribedAccountCard
        {...defaultProps}
        isSubscribed={true}
        onUnsubscribe={onUnsubscribeMock}
      />
    );

    const button = screen.getByTestId('subscribe-toggle');
    expect(button).toHaveAttribute('aria-label', 'Unsubscribe');
    expect(button).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(button);
    expect(onUnsubscribeMock).toHaveBeenCalledTimes(1);
  });

  it('does not fire onSubscribe when clicking the toggle while isSubscribed is true', () => {
    const onSubscribeMock = vi.fn();
    const onUnsubscribeMock = vi.fn();
    render(
      <SubscribedAccountCard
        {...defaultProps}
        isSubscribed={true}
        onSubscribe={onSubscribeMock}
        onUnsubscribe={onUnsubscribeMock}
      />
    );

    fireEvent.click(screen.getByTestId('subscribe-toggle'));
    expect(onUnsubscribeMock).toHaveBeenCalledTimes(1);
    expect(onSubscribeMock).not.toHaveBeenCalled();
  });

  it('renders the dimmed neutral pending state, omits aria-pressed, and does not fire a callback when isStatusLoading is true', () => {
    const onSubscribeMock = vi.fn();
    const onUnsubscribeMock = vi.fn();
    render(
      <SubscribedAccountCard
        {...defaultProps}
        isStatusLoading={true}
        onSubscribe={onSubscribeMock}
        onUnsubscribe={onUnsubscribeMock}
      />
    );

    const button = screen.getByTestId('subscribe-toggle');
    expect(button).toHaveAttribute('aria-label', 'Checking subscription status');
    expect(button).not.toHaveAttribute('aria-pressed');
    expect(button).toHaveAttribute('aria-busy', 'true');

    fireEvent.click(button);
    expect(onSubscribeMock).not.toHaveBeenCalled();
    expect(onUnsubscribeMock).not.toHaveBeenCalled();
  });

  it('button is disabled and aria-busy while isTogglePending is true, preserving the pre-toggle icon', () => {
    const onSubscribeMock = vi.fn();
    render(
      <SubscribedAccountCard
        {...defaultProps}
        onSubscribe={onSubscribeMock}
        isTogglePending={true}
      />
    );

    const button = screen.getByTestId('subscribe-toggle');
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'true');
    expect(button).toHaveAttribute('aria-label', 'Subscribe');

    fireEvent.click(button);
    expect(onSubscribeMock).not.toHaveBeenCalled();
  });

  it('draws no toggle for a viewer who may not follow (no onSubscribe), with or without a labelled button', () => {
    const { rerender } = render(<SubscribedAccountCard {...defaultProps} onUnsubscribe={vi.fn()} />);
    expect(screen.queryByTestId('subscribe-toggle')).not.toBeInTheDocument();
    // The account itself stays on screen.
    expect(screen.getByText('Test User')).toBeInTheDocument();

    rerender(<SubscribedAccountCard {...defaultProps} labels={{ followLabel: 'Follow', followingLabel: 'Following' }} />);
    expect(screen.queryByTestId('subscribe-toggle')).not.toBeInTheDocument();
  });

  it('keeps the toggle for a viewer who already follows and may only unfollow', () => {
    const onUnsubscribeMock = vi.fn();
    render(<SubscribedAccountCard {...defaultProps} isSubscribed={true} onUnsubscribe={onUnsubscribeMock} />);

    fireEvent.click(screen.getByTestId('subscribe-toggle'));
    expect(onUnsubscribeMock).toHaveBeenCalledTimes(1);
  });

  it('moves focus to the account when a viewer who may not follow unfollows, since the toggle goes away', () => {
    const onUnsubscribeMock = vi.fn();
    render(<SubscribedAccountCard {...defaultProps} isSubscribed={true} onUnsubscribe={onUnsubscribeMock} />);
    const toggle = screen.getByTestId('subscribe-toggle');
    toggle.focus();
    fireEvent.click(toggle);
    expect(onUnsubscribeMock).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(screen.getByRole('link'));
  });

  it('draws no toggle while the status loads for a viewer who may not follow', () => {
    render(<SubscribedAccountCard {...defaultProps} isStatusLoading={true} onUnsubscribe={vi.fn()} />);
    expect(screen.queryByTestId('subscribe-toggle')).not.toBeInTheDocument();
  });

  it('draws no toggle when onUnsubscribe is not provided while subscribed', () => {
    render(<SubscribedAccountCard {...defaultProps} isSubscribed={true} onSubscribe={vi.fn()} />);
    expect(screen.queryByTestId('subscribe-toggle')).not.toBeInTheDocument();
  });

  it('custom labels override the defaults', () => {
    const { rerender } = render(
      <SubscribedAccountCard
        {...defaultProps}
        isSubscribed={false}
        onSubscribe={vi.fn()}
        labels={{ subscribeLabel: 'Follow' }}
      />
    );

    expect(screen.getByTestId('subscribe-toggle')).toHaveAttribute('aria-label', 'Follow');

    rerender(
      <SubscribedAccountCard
        {...defaultProps}
        isSubscribed={true}
        onUnsubscribe={vi.fn()}
        labels={{ unsubscribeLabel: 'Following' }}
      />
    );

    expect(screen.getByTestId('subscribe-toggle')).toHaveAttribute('aria-label', 'Following');
  });

  it('falls back to @username as the primary label when displayName is empty, with no duplicate secondary line', () => {
    const props = {
      ...defaultProps,
      account: { ...defaultProps.account, displayName: '' },
    };
    render(<SubscribedAccountCard {...props} />);

    expect(screen.getByText('@testuser')).toBeInTheDocument();
    // Only one "@testuser" text node should exist (primary label), not a duplicate secondary line.
    expect(screen.getAllByText('@testuser')).toHaveLength(1);
  });

  it('falls back to the default "Unknown account" label when both displayName and username are empty', () => {
    const props = {
      ...defaultProps,
      account: { ...defaultProps.account, displayName: '', username: '' },
    };
    render(<SubscribedAccountCard {...props} />);

    expect(screen.getByText('Unknown account')).toBeInTheDocument();
  });

  it('uses labels.unknownAccountLabel to override the default fallback label', () => {
    const props = {
      ...defaultProps,
      account: { ...defaultProps.account, displayName: '', username: '' },
      labels: { unknownAccountLabel: 'Akun tidak dikenal' },
    };
    render(<SubscribedAccountCard {...props} />);

    expect(screen.getByText('Akun tidak dikenal')).toBeInTheDocument();
    expect(screen.queryByText('Unknown account')).not.toBeInTheDocument();
  });

  it('omits the secondary @username line (no bare @) when username is empty but displayName is present', () => {
    const props = {
      ...defaultProps,
      account: { ...defaultProps.account, username: '' },
    };
    render(<SubscribedAccountCard {...props} />);

    expect(screen.getByText('Test User')).toBeInTheDocument();
    expect(screen.queryByText('@', { exact: false })).not.toBeInTheDocument();
  });

  it('renders a non-interactive wrapper (no link) when accountHref is empty or missing, while still showing avatar and identity text', () => {
    const props = { ...defaultProps, accountHref: '' };
    render(<SubscribedAccountCard {...props} />);

    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.getByText('Test User')).toBeInTheDocument();
    expect(screen.getByText('@testuser')).toBeInTheDocument();
    expect(screen.getByTestId('avatar-image')).toBeInTheDocument();
  });

  it('scales the displayName/username text when size="lg", unlike the default size', () => {
    const { rerender } = render(<SubscribedAccountCard {...defaultProps} />);

    expect(screen.getByText('Test User')).not.toHaveClass('text-lg');
    expect(screen.getByText('@testuser')).toHaveClass('text-sm');

    rerender(<SubscribedAccountCard {...defaultProps} size="lg" />);

    expect(screen.getByText('Test User')).toHaveClass('text-lg');
    expect(screen.getByText('@testuser')).toHaveClass('text-base');
    expect(screen.getByText('@testuser')).not.toHaveClass('text-sm');

    rerender(<SubscribedAccountCard {...defaultProps} size="sm" />);

    expect(screen.getByText('Test User')).not.toHaveClass('text-lg');
    expect(screen.getByText('@testuser')).toHaveClass('text-sm');
    expect(screen.getByText('@testuser')).not.toHaveClass('text-base');
  });

  // Story 0.i7z ratchet (gate kept in slice 2b) — AD-14 Rule 2 consumer: SubscribedAccountCard
  // consumes a LocationDetails confidence signal (isLocationTrustworthy) to decide whether the
  // location label is shown at all or the @username fallback. The gate does NOT choose the URL:
  // the link is always a text search on place name + city.
  describe('location prop (Story 0.i6e)', () => {
    it('renders LocationLink with location.name instead of @username when location is trustworthy, even with displayName/username present', () => {
      const props = {
        ...defaultProps,
        location: {
          name: 'The Grand Hall',
          coordinates: { lat: 41.8758, lng: -87.6245 },
          confidence: 0.9,
          matchType: 'full_match',
        },
      };
      render(<SubscribedAccountCard {...props} />);

      expect(screen.getByText('The Grand Hall')).toBeInTheDocument();
      expect(screen.queryByText('@testuser')).not.toBeInTheDocument();
    });

    it('links a text search on place name + city, never coordinates', () => {
      render(
        <SubscribedAccountCard
          {...defaultProps}
          location={{
            name: 'Pakuwon Mall',
            city: 'Yogyakarta',
            coordinates: { lat: 1, lng: 2 },
            confidence: 0.9,
            matchType: 'full_match',
          }}
        />
      );
      const mapLink = screen
        .getAllByRole('link')
        .find((a) => a.getAttribute('href')?.startsWith('https://www.google.com/maps/search/'));
      expect(mapLink).toHaveAttribute(
        'href',
        'https://www.google.com/maps/search/?api=1&query=Pakuwon%20Mall%20Yogyakarta'
      );
    });

    it('falls back to unchanged @username rendering when location is untrustworthy (confidence: 0.2)', () => {
      const props = {
        ...defaultProps,
        location: {
          name: 'Some Place',
          coordinates: { lat: 41.8758, lng: -87.6245 },
          confidence: 0.2,
          matchType: 'full_match',
        },
      };
      render(<SubscribedAccountCard {...props} />);

      expect(screen.getByText('@testuser')).toBeInTheDocument();
      expect(screen.queryByText('Some Place')).not.toBeInTheDocument();
    });

    it('falls back to unchanged rendering when location is absent (omitted prop, regression)', () => {
      render(<SubscribedAccountCard {...defaultProps} />);

      expect(screen.getByText('Test User')).toBeInTheDocument();
      expect(screen.getByText('@testuser')).toBeInTheDocument();
    });

    it('renders LocationLink unconditionally on location trustworthiness even when displayName/username are both empty', () => {
      const props = {
        ...defaultProps,
        account: { ...defaultProps.account, displayName: '', username: '' },
        location: {
          name: 'The Grand Hall',
          coordinates: { lat: 41.8758, lng: -87.6245 },
          confidence: 0.9,
          matchType: 'full_match',
        },
      };
      render(<SubscribedAccountCard {...props} />);

      expect(screen.getByText('The Grand Hall')).toBeInTheDocument();
      expect(screen.getByText('Unknown account')).toBeInTheDocument();
    });

    // Confidence-boundary case: 0.5 is the minimum trustworthy confidence
    // (MIN_TRUSTWORTHY_CONFIDENCE), null confidence is always untrustworthy
    // regardless of matchType.
    it('treats confidence: 0.5 with matchType full_match as trustworthy (boundary)', () => {
      const props = {
        ...defaultProps,
        location: {
          name: 'Boundary Venue',
          coordinates: { lat: 1, lng: 2 },
          confidence: 0.5,
          matchType: 'full_match',
        },
      };
      render(<SubscribedAccountCard {...props} />);

      expect(screen.getByText('Boundary Venue')).toBeInTheDocument();
      expect(screen.queryByText('@testuser')).not.toBeInTheDocument();
    });

    it('treats null confidence as untrustworthy regardless of matchType', () => {
      const props = {
        ...defaultProps,
        location: {
          name: 'Boundary Venue',
          coordinates: { lat: 1, lng: 2 },
          confidence: null,
          matchType: 'full_match',
        },
      };
      render(<SubscribedAccountCard {...props} />);

      expect(screen.getByText('@testuser')).toBeInTheDocument();
      expect(screen.queryByText('Boundary Venue')).not.toBeInTheDocument();
    });
  });

  describe('variant prop (Story 0.i6c)', () => {
    it('renders no subscribe-toggle element when variant="list", regardless of isSubscribed/onSubscribe/onUnsubscribe', () => {
      const onSubscribeMock = vi.fn();
      const onUnsubscribeMock = vi.fn();
      render(
        <SubscribedAccountCard
          {...defaultProps}
          variant="list"
          isSubscribed={true}
          onSubscribe={onSubscribeMock}
          onUnsubscribe={onUnsubscribeMock}
          isStatusLoading={false}
          isTogglePending={false}
        />
      );

      expect(screen.queryByTestId('subscribe-toggle')).not.toBeInTheDocument();
      // Identity block still renders.
      expect(screen.getByText('Test User')).toBeInTheDocument();
    });

    it('keeps the toggle rendering exactly as today when variant is omitted (default)', () => {
      render(<SubscribedAccountCard {...defaultProps} onSubscribe={vi.fn()} />);

      const button = screen.getByTestId('subscribe-toggle');
      expect(button).toBeInTheDocument();
      expect(button).toHaveAttribute('aria-label', 'Subscribe');
    });

    it('keeps the toggle rendering exactly as today when variant="detail" is passed explicitly', () => {
      render(<SubscribedAccountCard {...defaultProps} variant="detail" onSubscribe={vi.fn()} />);

      const button = screen.getByTestId('subscribe-toggle');
      expect(button).toBeInTheDocument();
      expect(button).toHaveAttribute('aria-label', 'Subscribe');
    });
  });

  // Story 11.25 (PB4): the `detail` variant becomes a labelled follow button when both follow labels are given.
  describe('labelled follow button (Story 11.25, PB4)', () => {
    const followLabels = { checkingSubscriptionLabel: 'Checking subscription status', followLabel: 'Follow', followingLabel: 'Following', subscribeLabel: 'Subscribe to this account', unsubscribeLabel: 'Unsubscribe from this account' };

    it('shows "Follow" with aria-pressed=false, named by its visible text (WCAG 2.5.3), at least 44 px high', () => {
      const onSubscribe = vi.fn();
      render(<SubscribedAccountCard {...defaultProps} variant="detail" onSubscribe={onSubscribe} labels={followLabels} size="md" />);
      const button = screen.getByRole('button', { name: 'Follow' });
      expect(button).toHaveTextContent('Follow');
      expect(button).not.toHaveAttribute('aria-label');
      expect(button).toHaveAttribute('aria-pressed', 'false');
      expect(button).toHaveClass('min-h-11');
      fireEvent.click(button);
      expect(onSubscribe).toHaveBeenCalledTimes(1);
    });

    it('shows "Following" with aria-pressed=true and unsubscribes on click', () => {
      const onUnsubscribe = vi.fn();
      render(<SubscribedAccountCard {...defaultProps} isSubscribed variant="detail" onUnsubscribe={onUnsubscribe} labels={followLabels} />);
      const button = screen.getByRole('button', { name: 'Following' });
      expect(button).toHaveAttribute('aria-pressed', 'true');
      fireEvent.click(button);
      expect(onUnsubscribe).toHaveBeenCalledTimes(1);
    });

    it('while the status loads or a toggle is pending it is disabled and busy, keeps its visible text and has no pressed state while loading', () => {
      const { rerender } = render(<SubscribedAccountCard {...defaultProps} isStatusLoading onSubscribe={vi.fn()} labels={followLabels} />);
      const loading = screen.getByTestId('subscribe-toggle');
      expect(loading).toBeDisabled();
      expect(loading).toHaveAttribute('aria-busy', 'true');
      expect(loading).not.toHaveAttribute('aria-pressed');
      expect(loading).toHaveTextContent('Checking subscription status');
      expect(loading).not.toHaveTextContent('Follow');
      expect(screen.getByRole('button', { name: 'Checking subscription status' })).toBe(loading);
      rerender(<SubscribedAccountCard {...defaultProps} isTogglePending onSubscribe={vi.fn()} labels={followLabels} />);
      expect(screen.getByTestId('subscribe-toggle')).toBeDisabled();
    });

    it('is not drawn without a handler, as the icon toggle is not', () => {
      render(<SubscribedAccountCard {...defaultProps} labels={followLabels} />);
      expect(screen.queryByTestId('subscribe-toggle')).not.toBeInTheDocument();
    });

    it('stays the icon-only toggle when only one of the two follow labels is given, and for the list variant nothing renders', () => {
      const { rerender } = render(<SubscribedAccountCard {...defaultProps} onSubscribe={vi.fn()} labels={{ followLabel: 'Follow' }} />);
      expect(screen.getByTestId('subscribe-toggle')).toHaveAttribute('aria-label', 'Subscribe');
      rerender(<SubscribedAccountCard {...defaultProps} variant="list" labels={followLabels} />);
      expect(screen.queryByTestId('subscribe-toggle')).not.toBeInTheDocument();
    });

    it('the visible text is the whole name: the icon is decorative and the text uses tokens (no gray, no white-on-emerald)', () => {
      render(<SubscribedAccountCard {...defaultProps} onSubscribe={vi.fn()} labels={followLabels} />);
      const button = screen.getByTestId('subscribe-toggle');
      expect(button.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
      expect(button.className).not.toMatch(/text-gray|text-white|emerald-600/);
    });
  });

  describe('showPlatformBadge prop (Story 0.i6c)', () => {
    it('renders the platform display name pill when showPlatformBadge is true and account.platform is present', () => {
      render(<SubscribedAccountCard {...defaultProps} showPlatformBadge />);

      expect(screen.getByText('Instagram')).toBeInTheDocument();
    });

    it('renders no pill when showPlatformBadge is false or omitted, even with platform present', () => {
      render(<SubscribedAccountCard {...defaultProps} />);

      expect(screen.queryByText('Instagram')).not.toBeInTheDocument();
    });

    it('renders no pill (and does not crash) when showPlatformBadge is true but account.platform is absent', () => {
      const props = {
        ...defaultProps,
        account: { ...defaultProps.account, platform: undefined },
      };
      render(<SubscribedAccountCard {...props} showPlatformBadge />);

      expect(screen.queryByText('Instagram')).not.toBeInTheDocument();
      expect(screen.getByText('Test User')).toBeInTheDocument();
    });

    it('keeps the truncate class on the primary label span when the pill is present (AC5 regression guard)', () => {
      render(<SubscribedAccountCard {...defaultProps} showPlatformBadge />);

      expect(screen.getByText('Test User')).toHaveClass('truncate');
    });
  });
});
