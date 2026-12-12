/// <reference types="@testing-library/jest-dom" />
import React from 'react';
import { render, screen, cleanup } from '@testing-library/react';
import { describe, it, expect, afterEach } from 'vitest';
import { AppShell } from './AppShell';

// Minimal `renderLink` stand-in — AppShell only needs an anchor-compatible component.
type TestLinkProps = {
  href: string;
  className?: string;
  children: React.ReactNode;
  'aria-label'?: string;
  'aria-current'?: 'page';
};

function TestLink({ href, children, className, ...rest }: TestLinkProps) {
  return (
    <a href={href} className={className} {...rest}>
      {children}
    </a>
  );
}

const labels = {
  discover: 'Discover',
  feed: 'Feed',
  favorites: 'Favorites',
  calendar: 'Calendar',
  login: 'Login',
};

function renderAppShell(props: Partial<React.ComponentProps<typeof AppShell>> = {}) {
  return render(
    <AppShell
      isAuthenticated={false}
      currentPath="/"
      renderLink={TestLink}
      labels={labels}
      {...props}
    >
      <div data-testid="page-content">Page content</div>
    </AppShell>
  );
}

describe('AppShell (Story 0.42 AC1-AC3)', () => {
  afterEach(() => {
    cleanup();
  });

  it('renders ambientBanner as the first child of <main>, before children', () => {
    renderAppShell({ ambientBanner: <div data-testid="ambient-banner">Banner</div> });

    const main = screen.getByRole('main');
    const banner = screen.getByTestId('ambient-banner');
    const content = screen.getByTestId('page-content');

    expect(main).toContainElement(banner);
    expect(main).toContainElement(content);

    // Banner must precede content in DOM order.
    const position = banner.compareDocumentPosition(content);
    expect(position & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('renders unchanged (no extra node) when ambientBanner is omitted', () => {
    renderAppShell();

    const main = screen.getByRole('main');
    expect(screen.getByTestId('page-content')).toBeInTheDocument();
    // Only the page content should be present inside <main> — no stray node
    // for an absent ambientBanner (React renders `undefined` as nothing).
    expect(main.childNodes.length).toBe(1);
  });

  // Story 12.5b AC 5: with nothing claiming, every class is exactly as before the slot existed.
  it('keeps the unclaimed classes, the tab bar, the single nav and the rail exactly as before the slot', () => {
    const { container } = renderAppShell();
    expect((container.firstChild as HTMLElement).className).toBe('min-h-screen flex flex-col bg-background text-foreground');
    expect(screen.getByRole('main').className).toBe('flex-1 flex flex-col md:ps-16 xl:ps-56 pb-14 md:pb-0');
    const navs = container.querySelectorAll('nav[aria-label="Main"]');
    expect(navs).toHaveLength(1);
    expect(navs[0].hasAttribute('class')).toBe(false);
    const tabBar = container.querySelector('nav > div') as HTMLElement;
    expect(tabBar.className).toContain('fixed inset-x-0 bottom-0 z-chrome');
    expect(tabBar.className).toContain('md:hidden');
    expect(tabBar.className).toContain('h-14');
    expect(container.querySelector('nav > div.fixed.inset-y-0')).not.toBeNull();
    const slot = container.querySelector('[data-bottom-bar-slot]') as HTMLElement;
    expect(slot.childNodes.length).toBe(0);
  });

  it('shows the signed-out profile item as a /login link and the signed-in one as a disclosure button', () => {
    const { unmount } = renderAppShell();
    expect(screen.getAllByRole('link', { name: 'Login' })[0]).toHaveAttribute('href', '/login');
    unmount();
    renderAppShell({ isAuthenticated: true, displayName: 'Tester' });
    expect(screen.getAllByRole('button', { name: 'Tester' })[0]).toHaveAttribute('aria-expanded', 'false');
  });
});
