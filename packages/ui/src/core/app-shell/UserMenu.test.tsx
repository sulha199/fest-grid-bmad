import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { UserMenu } from './UserMenu';

describe('UserMenu component', () => {
  afterEach(() => {
    cleanup();
  });

  const mockRenderLink = ({
    href,
    className,
    children,
    onClick,
  }: {
    href: string;
    className?: string;
    children: React.ReactNode;
    onClick?: () => void;
  }) => (
    <a href={href} className={className} data-testid={`menu-link-${href}`} onClick={onClick}>
      {children}
    </a>
  );

  const defaultProps = {
    isOpen: true,
    onClose: vi.fn(),
    triggerRef: { current: document.createElement('button') },
    avatarUrl: 'https://example.com/avatar.jpg',
    displayName: 'Ahmad Shulhan',
    onSignOut: vi.fn(),
    renderLink: mockRenderLink,
    labels: {
      profile: 'Profile',
      locations: 'Locations',
      accountSettings: 'Account Settings',
      reports: 'Reports',
      moderatorItems: 'Moderator Items',
      feed: 'Feed',
      moderatorMark: 'Moderator',
      logout: 'Log Out',
      close: 'Close',
    },
  };

  it('renders nothing when isOpen is false', () => {
    const { container } = render(<UserMenu {...defaultProps} isOpen={false} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('renders all menu links and header details when open', () => {
    render(<UserMenu {...defaultProps} />);

    // Verify displayName and avatar are present
    expect(screen.getAllByText('Ahmad Shulhan')).toHaveLength(2); // One for mobile, one for desktop
    const avatars = document.querySelectorAll('img');
    expect(avatars[0]).toHaveAttribute('src', 'https://example.com/avatar.jpg');

    // Verify links exist
    expect(screen.getByTestId('menu-link-/settings')).toBeInTheDocument();
    expect(screen.getByTestId('menu-link-/settings/locations')).toBeInTheDocument();
    // Account Settings and manual post selection are for moderators only.
    expect(screen.queryByTestId('menu-link-/settings/account')).not.toBeInTheDocument();
    expect(screen.queryByTestId('menu-link-/posts/select')).not.toBeInTheDocument();
    expect(screen.getByTestId('menu-link-/reports')).toBeInTheDocument();

    // Verify Moderator Items is NOT rendered for a regular user
    expect(screen.queryByTestId('menu-link-/moderator/items')).not.toBeInTheDocument();

    // Verify Log Out button exists
    expect(screen.getByRole('button', { name: 'Log Out' })).toBeInTheDocument();
  });

  it('renders Moderator Items link and dividers when role is moderator', () => {
    render(<UserMenu {...defaultProps} role="moderator" />);

    // Verify Moderator link is rendered
    expect(screen.getByTestId('menu-link-/moderator/items')).toBeInTheDocument();
    expect(screen.getByTestId('menu-link-/settings/account')).toBeInTheDocument();
    expect(screen.getByTestId('menu-link-/posts/select')).toBeInTheDocument();
  });

  it('keeps Moderator Items link hidden when role is user', () => {
    render(<UserMenu {...defaultProps} role="user" />);

    // Verify Moderator link is not rendered
    expect(screen.queryByTestId('menu-link-/moderator/items')).not.toBeInTheDocument();
  });

  it('shows a moderator the Feed with its mark, named "Feed Moderator", right before Moderator Items (Story 16.12)', () => {
    render(<UserMenu {...defaultProps} role="moderator" />);
    const feed = screen.getByTestId('menu-link-/feed');
    expect(feed).toHaveAccessibleName('Feed Moderator');
    const mark = screen.getByText('Moderator', { selector: 'span' });
    expect(mark).toHaveClass('uppercase', 'font-mono');
    expect(mark).not.toHaveAttribute('aria-hidden');
    // A long label (Indonesian) wraps inside its own span; the mark never wraps, shrinks or leaves the row (the row keeps min-h-11, not a fixed height).
    expect(mark).toHaveClass('shrink-0', 'whitespace-nowrap');
    expect(feed.className).toContain('min-h-11');
    expect(feed.className).not.toMatch(/(^|\s)h-\d/);
    expect(feed.compareDocumentPosition(screen.getByTestId('menu-link-/moderator/items')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it.each([['a user', 'user'], ['an unknown role', undefined]])('shows %s no Feed entry (Story 16.12)', (_name, role) => {
    render(<UserMenu {...defaultProps} role={role} />);
    expect(screen.queryByTestId('menu-link-/feed')).not.toBeInTheDocument();
  });

  it('shows a signed-out visitor no Feed entry (Story 16.12)', () => {
    render(<UserMenu {...defaultProps} isAuthenticated={false} role="moderator" />);
    expect(screen.queryByTestId('menu-link-/feed')).not.toBeInTheDocument();
  });

  it('triggers onSignOut and onClose when Log Out is clicked', () => {
    const onSignOut = vi.fn();
    const onClose = vi.fn();

    render(<UserMenu {...defaultProps} onSignOut={onSignOut} onClose={onClose} />);

    const logoutButton = screen.getByRole('button', { name: 'Log Out' });
    fireEvent.click(logoutButton);

    expect(onSignOut).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('calls onClose when clicking close button or backdrop', () => {
    const onClose = vi.fn();
    render(<UserMenu {...defaultProps} onClose={onClose} />);

    // Mobile close button
    const closeButton = screen.getByRole('button', { name: 'Close' });
    fireEvent.click(closeButton);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  describe('Jobs badge (Story 10.13, notify when a job finishes)', () => {
    const labels = { ...defaultProps.labels, jobs: 'Jobs' };
    const jobsLink = () => screen.getByTestId('menu-link-/jobs');

    it('shows the count and puts the full sentence in the entry name', () => {
      render(<UserMenu {...defaultProps} labels={labels} jobsBadgeCount={3} jobsBadgeLabel="3 jobs finished since you last looked" />);
      expect(jobsLink()).toHaveTextContent('3');
      expect(jobsLink()).toHaveTextContent('Jobs');
      expect(jobsLink()).toHaveTextContent('3 jobs finished since you last looked');
      expect(jobsLink().querySelector('[aria-hidden="true"]')).toHaveTextContent('3');
    });

    it('caps the visible number at 9+ while the sentence keeps the real count', () => {
      render(<UserMenu {...defaultProps} labels={labels} jobsBadgeCount={42} jobsBadgeLabel="42 jobs finished since you last looked" />);
      expect(jobsLink().querySelector('[aria-hidden="true"]')).toHaveTextContent('9+');
      expect(jobsLink()).toHaveTextContent('42 jobs finished since you last looked');
    });

    it('renders no badge and no sentence at 0 or undefined, and the entry still works', () => {
      const { rerender } = render(<UserMenu {...defaultProps} labels={labels} jobsBadgeCount={0} jobsBadgeLabel="0 jobs" />);
      expect(jobsLink().textContent).toBe('Jobs');
      rerender(<UserMenu {...defaultProps} labels={labels} />);
      expect(jobsLink().textContent).toBe('Jobs');
      expect(jobsLink()).toHaveAttribute('href', '/jobs');
    });

    it('never badges another entry', () => {
      render(<UserMenu {...defaultProps} labels={labels} jobsBadgeCount={3} jobsBadgeLabel="x" />);
      expect(screen.getByTestId('menu-link-/settings')).not.toHaveTextContent('3');
    });
  });

  describe('signed out', () => {
    const labels = { menu: 'Menu', login: 'Log In', language: 'Language', terms: 'Terms of Service', privacy: 'Privacy Policy', close: 'Close' };
    const signedOut = { ...defaultProps, isAuthenticated: false, loginHref: '/login', labels, avatarUrl: undefined, displayName: undefined };

    it('offers only Log in and the legal pages: no account entries, account name or Log Out', () => {
      render(<UserMenu {...signedOut} role="moderator" />);
      const hrefs = screen.getAllByRole('link').map((link) => link.getAttribute('href'));
      expect(hrefs).toEqual(['/login', '/terms', '/privacy']);
      expect(screen.queryByRole('button', { name: 'Log Out' })).not.toBeInTheDocument();
      expect(screen.getByText('Menu')).toBeInTheDocument();
      expect(document.querySelector('img')).toBeNull();
    });

    it('closes when "Log In" is chosen', () => {
      const onClose = vi.fn();
      render(<UserMenu {...signedOut} onClose={onClose} />);
      fireEvent.click(screen.getByRole('link', { name: 'Log In' }));
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  describe('language and legal pages', () => {
    const labels = { ...defaultProps.labels, language: 'Language', terms: 'Terms of Service', privacy: 'Privacy Policy' };
    const languageOptions = [
      { code: 'en', label: 'English' },
      { code: 'id', label: 'Bahasa Indonesia' },
    ];
    const menu = (overrides: Partial<React.ComponentProps<typeof UserMenu>> = {}) => (
      <UserMenu {...defaultProps} labels={labels} languageOptions={languageOptions} currentLanguage="en" {...overrides} />
    );

    it('keeps the signed-in entries and adds the legal pages before Log Out', () => {
      render(menu());
      const hrefs = screen.getAllByRole('link').map((link) => link.getAttribute('href'));
      expect(hrefs.slice(-2)).toEqual(['/terms', '/privacy']);
      expect(hrefs).toContain('/settings');
      expect(screen.getByRole('button', { name: 'Log Out' })).toBeInTheDocument();
    });

    it('names each language in itself and marks only the current one as pressed', () => {
      render(menu());
      expect(screen.getByRole('group', { name: 'Language' })).toBeInTheDocument();
      const english = screen.getByRole('button', { name: 'English' });
      const indonesian = screen.getByRole('button', { name: 'Bahasa Indonesia' });
      expect(english).toHaveAttribute('aria-pressed', 'true');
      expect(indonesian).toHaveAttribute('aria-pressed', 'false');
      expect(indonesian).toHaveAttribute('lang', 'id');
      // Not colour alone: the current language also carries a (decorative) check mark.
      expect(english.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
      expect(indonesian.querySelector('svg')).toBeNull();
    });

    it('reports the chosen language and closes', () => {
      const onSelectLanguage = vi.fn();
      const onClose = vi.fn();
      render(menu({ onSelectLanguage, onClose }));
      fireEvent.click(screen.getByRole('button', { name: 'Bahasa Indonesia' }));
      expect(onSelectLanguage).toHaveBeenCalledWith('id');
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('only closes, and keeps focus on the trigger, when the current language is chosen', () => {
      const onSelectLanguage = vi.fn();
      const onClose = vi.fn();
      const trigger = document.createElement('button');
      document.body.appendChild(trigger);
      render(menu({ onSelectLanguage, onClose, triggerRef: { current: trigger } }));
      fireEvent.click(screen.getByRole('button', { name: 'English' }));
      expect(onSelectLanguage).not.toHaveBeenCalled();
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(document.activeElement).toBe(trigger);
      trigger.remove();
    });

    it('shows no language group when there is nothing to switch to', () => {
      render(menu({ languageOptions: [languageOptions[0]] }));
      expect(screen.queryByRole('group', { name: 'Language' })).not.toBeInTheDocument();
    });
  });

  it('offers the analytics choice to a signed-out visitor only, and only when the caller wires it (FIND-261227-9k2)', () => {
    const onOpenAnalyticsChoice = vi.fn();
    const onClose = vi.fn();
    const labels = { ...defaultProps.labels, analyticsChoice: 'Analytics choice' };
    const { rerender } = render(<UserMenu {...defaultProps} labels={labels} isAuthenticated={false} />);
    expect(screen.queryByRole('button', { name: 'Analytics choice' })).toBeNull();

    rerender(<UserMenu {...defaultProps} labels={labels} onOpenAnalyticsChoice={onOpenAnalyticsChoice} />);
    expect(screen.queryByRole('button', { name: 'Analytics choice' })).toBeNull();

    rerender(<UserMenu {...defaultProps} labels={labels} isAuthenticated={false} onClose={onClose} onOpenAnalyticsChoice={onOpenAnalyticsChoice} />);
    fireEvent.click(screen.getByRole('button', { name: 'Analytics choice' }));
    expect(onClose).toHaveBeenCalled();
    expect(onOpenAnalyticsChoice).toHaveBeenCalled();
  });
});
