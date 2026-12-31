/// <reference types="@testing-library/jest-dom" />
import React from 'react';
import { render, screen, cleanup, fireEvent, within } from '@testing-library/react';
import { describe, it, expect, afterEach, vi } from 'vitest';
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
  scout: 'Scout',
  favorites: 'Favorites',
  calendar: 'Calendar',
  login: 'Login',
  menu: 'Menu',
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

  it('keeps the ambient banner stuck to the top and publishes its height as --ambient-banner-h until it goes away', () => {
    const rect = { height: 66, width: 0, top: 0, left: 0, right: 0, bottom: 66, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
    const spy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(rect);
    const { unmount } = renderAppShell({ ambientBanner: <div data-testid="ambient-banner">Banner</div> });
    const wrapper = screen.getByTestId('ambient-banner').parentElement as HTMLElement;
    expect(wrapper).toHaveAttribute('data-ambient-banner');
    expect(wrapper.className).toContain(':sticky');
    expect(wrapper.className).toContain('top-0');
    expect(document.documentElement.style.getPropertyValue('--ambient-banner-h')).toBe('66px');
    unmount();
    expect(document.documentElement.style.getPropertyValue('--ambient-banner-h')).toBe('');
    spy.mockRestore();
  });

  it('shows the sidebar caption only when menuHeading is given', () => {
    const { unmount } = renderAppShell();
    expect(screen.queryByText('Main menu')).not.toBeInTheDocument();
    unmount();
    renderAppShell({ menuHeading: 'Main menu' });
    expect(screen.getByText('Main menu')).toBeInTheDocument();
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
    expect(screen.getByRole('main').className).toBe('flex-1 flex flex-col pb-24 lg:pb-0 lg:ps-64');
    const navs = container.querySelectorAll('nav[aria-label="Main"]');
    expect(navs).toHaveLength(1);
    expect(navs[0].hasAttribute('class')).toBe(false);
    const tabBar = container.querySelector('nav > div') as HTMLElement;
    expect(tabBar.className).toContain('fixed inset-x-3');
    expect(tabBar.className).toContain('lg:hidden');
    expect(tabBar.className).toContain('bg-ink');
    expect(container.querySelector('nav > div.fixed.inset-y-0')).not.toBeNull();
    const slot = container.querySelector('[data-bottom-bar-slot]') as HTMLElement;
    expect(slot.childNodes.length).toBe(0);
  });

  it('shows the signed-out profile item as a "Menu" button that opens Log in and the legal pages, without Log Out', () => {
    renderAppShell();
    expect(screen.queryByRole('link', { name: 'Login' })).not.toBeInTheDocument();
    const trigger = screen.getAllByRole('button', { name: 'Menu' })[0];
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    const menu = screen.getByTestId('user-menu');
    expect(within(menu).getByRole('link', { name: 'Login' })).toHaveAttribute('href', '/login');
    expect(within(menu).getByRole('link', { name: 'terms' })).toHaveAttribute('href', '/terms');
    expect(within(menu).getByRole('link', { name: 'privacy' })).toHaveAttribute('href', '/privacy');
    expect(within(menu).queryByRole('button', { name: 'Log Out' })).not.toBeInTheDocument();
  });

  it('shows the signed-in profile item as a disclosure button named after the user', () => {
    renderAppShell({ isAuthenticated: true, displayName: 'Tester' });
    expect(screen.getAllByRole('button', { name: 'Tester' })[0]).toHaveAttribute('aria-expanded', 'false');
    // apps/web/e2e/helpers/profile-menu.ts waits for this id to know the session has loaded.
    expect(screen.getAllByTestId('account-menu-trigger')).toHaveLength(2);
    expect(screen.queryByTestId('guest-menu-trigger')).not.toBeInTheDocument();
  });
});

// Owner prototype 2026-12-23: the desktop sidebar folds to an icon rail, the labels show on hover, the choice is kept in the browser.
describe('AppShell collapsible sidebar', () => {
  const sidebarOf = (container: HTMLElement) => container.querySelector('nav > div.fixed.inset-y-0') as HTMLElement;
  afterEach(() => {
    cleanup();
    window.localStorage.clear();
  });

  it('starts expanded: 256 px, the toggle offers to collapse, no hover labels', () => {
    const { container } = renderAppShell({ menuHeading: 'Main menu' });
    const sidebar = sidebarOf(container);
    expect(sidebar).toHaveAttribute('data-sidebar-collapsed', 'false');
    expect(sidebar.className).toContain('lg:w-64');
    expect(screen.getByRole('main').className).toContain('lg:ps-64');
    const toggle = screen.getByTestId('sidebar-toggle');
    expect(toggle).toHaveAccessibleName('Collapse sidebar');
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(within(sidebar).getByText('Main menu')).toBeInTheDocument();
    expect(screen.queryAllByTestId('sidebar-hover-label')).toHaveLength(0);
  });

  it('collapses to a 76 px icon rail: the page makes room, every item and the menu get a hover label, the choice is stored', () => {
    const { container } = renderAppShell({ menuHeading: 'Main menu', expandSidebarLabel: 'Bentangkan sidebar' });
    fireEvent.click(screen.getByTestId('sidebar-toggle'));
    const sidebar = sidebarOf(container);
    expect(sidebar).toHaveAttribute('data-sidebar-collapsed', 'true');
    expect(sidebar.className).toContain('lg:w-[76px]');
    expect(screen.getByRole('main').className).toContain('lg:ps-[76px]');
    expect((container.querySelector('[data-bottom-bar-slot]') as HTMLElement).className).toContain('lg:ms-[76px]');
    expect(within(sidebar).queryByText('Main menu')).not.toBeInTheDocument();
    expect(within(sidebar).queryByText('FestDaily')).not.toBeInTheDocument();
    const toggle = screen.getByTestId('sidebar-toggle');
    expect(toggle).toHaveAccessibleName('Bentangkan sidebar');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    // Four nav items, the menu trigger and the toggle each carry their label for hover and focus; the labels are hidden from a screen reader.
    const hoverLabels = within(sidebar).getAllByTestId('sidebar-hover-label');
    expect(hoverLabels.map((el) => el.textContent)).toEqual(['Discover', 'Scout', 'Favorites', 'Calendar', 'Bentangkan sidebar', 'Menu']);
    hoverLabels.forEach((el) => expect(el).toHaveAttribute('aria-hidden', 'true'));
    // The mobile tab bar is untouched by the sidebar state.
    expect(within(container.querySelector('[data-tab-bar]') as HTMLElement).queryAllByTestId('sidebar-hover-label')).toHaveLength(0);
    expect(window.localStorage.getItem('festgrid_sidebar_collapsed')).toBe('1');
  });

  it('shows the collapsed rail label of Scout on keyboard focus as well as hover, and the item is the current page on /scout (Story 16.12, AC 9)', () => {
    const { container } = renderAppShell({ currentPath: '/scout' });
    fireEvent.click(screen.getByTestId('sidebar-toggle'));
    const scout = within(sidebarOf(container)).getByRole('link', { name: 'Scout' });
    expect(scout).toHaveAttribute('aria-current', 'page');
    expect(scout).toHaveClass('group', 'focus-visible:outline');
    scout.focus();
    expect(scout).toHaveFocus();
    const label = within(scout).getByTestId('sidebar-hover-label');
    expect(label).toHaveTextContent('Scout');
    expect(label).toHaveClass('group-hover:opacity-100', 'group-focus-visible:opacity-100');
  });

  it('expands again and stores that', () => {
    const { container } = renderAppShell();
    fireEvent.click(screen.getByTestId('sidebar-toggle'));
    fireEvent.click(screen.getByTestId('sidebar-toggle'));
    expect(sidebarOf(container)).toHaveAttribute('data-sidebar-collapsed', 'false');
    expect(screen.getByRole('main').className).toContain('lg:ps-64');
    expect(window.localStorage.getItem('festgrid_sidebar_collapsed')).toBe('0');
  });

  it('restores a stored collapsed choice on load', () => {
    window.localStorage.setItem('festgrid_sidebar_collapsed', '1');
    const { container } = renderAppShell();
    expect(sidebarOf(container)).toHaveAttribute('data-sidebar-collapsed', 'true');
    expect(screen.getByRole('main').className).toContain('lg:ps-[76px]');
  });
});
