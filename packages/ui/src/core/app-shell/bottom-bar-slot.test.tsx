/// <reference types="@testing-library/jest-dom" />
import React from 'react';
import { render, screen, cleanup, act, fireEvent, within } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { AppShell } from './AppShell';
import { BottomBarSlot } from './bottom-bar-slot';

type LinkProps = { href: string; className?: string; children: React.ReactNode };
function TestLink({ href, children, className }: LinkProps) {
  return (
    <a href={href} className={className}>
      {children}
    </a>
  );
}
const labels = { discover: 'Discover', scout: 'Scout', favorites: 'Favorites', calendar: 'Calendar', login: 'Login', menu: 'Menu' };

function Shell({ children, authed = false }: { children?: React.ReactNode; authed?: boolean }) {
  return (
    <AppShell isAuthenticated={authed} displayName="Tester" currentPath="/" renderLink={TestLink} labels={labels}>
      <div data-testid="page">Page</div>
      {children}
    </AppShell>
  );
}

const slotEl = (c: HTMLElement) => c.querySelector('[data-bottom-bar-slot]') as HTMLElement;
// The rail also renders the five links (hidden by CSS below md), so the tab bar is identified by its own container.
const tabBar = (c: HTMLElement) => c.querySelector('nav > div[data-tab-bar]');
const mainNavs = (c: HTMLElement) => c.querySelectorAll('nav[aria-label="Main"]');

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.documentElement.style.scrollPaddingBottom = '';
});

describe('BottomBarSlot (Story 12.5b AC 1-4)', () => {
  it('renders its children in the slot container, after <main> and outside the nav', () => {
    const { container } = render(
      <Shell>
        <BottomBarSlot>
          <button type="button">Do it</button>
        </BottomBarSlot>
      </Shell>,
    );
    const btn = screen.getByRole('button', { name: 'Do it' });
    const slot = slotEl(container);
    expect(slot).toContainElement(btn);
    expect(container.querySelector('nav')).not.toContainElement(btn);
    expect(screen.getByRole('main').compareDocumentPosition(slot) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('renders nothing outside an AppShell', () => {
    render(
      <BottomBarSlot>
        <button type="button">Orphan</button>
      </BottomBarSlot>,
    );
    expect(screen.queryByRole('button', { name: 'Orphan' })).toBeNull();
  });

  it('renders nothing on the server and does not throw', () => {
    const html = renderToString(
      <Shell>
        <BottomBarSlot>
          <button type="button">Server</button>
        </BottomBarSlot>
      </Shell>,
    );
    expect(html).not.toContain('Server');
    expect(html).toContain('Discover'); // the tab bar is rendered by the server
  });

  it("keeps the page's handlers and context working through the portal", () => {
    const Ctx = React.createContext('none');
    const onClick = vi.fn();
    function Reader() {
      return <button type="button" onClick={onClick}>{React.useContext(Ctx)}</button>;
    }
    render(
      <Ctx.Provider value="from-page">
        <Shell>
          <BottomBarSlot>
            <Reader />
          </BottomBarSlot>
        </Shell>
      </Ctx.Provider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'from-page' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('the slot shows only its newest child: a stale portal left by a re-suspended Suspense boundary is hidden (owner, 2026-12-06)', () => {
    const { container } = render(
      <Shell>
        <BottomBarSlot>
          <span>bar</span>
        </BottomBarSlot>
      </Shell>,
    );
    // React does not hide portal content when a boundary re-suspends, so the old child can sit beside the fallback's: CSS keeps only the last.
    expect(slotEl(container).className).toContain('[&>:not(:last-child)]:hidden');
  });

  it('with two claimants only the last renders, the first returns when it unmounts, and one error names both', () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    function Two({ second }: { second: boolean }) {
      return (
        <Shell>
          <BottomBarSlot>
            <span>first</span>
          </BottomBarSlot>
          {second && (
            <BottomBarSlot>
              <span>second</span>
            </BottomBarSlot>
          )}
        </Shell>
      );
    }
    const { rerender } = render(<Two second={false} />);
    expect(screen.getByText('first')).toBeInTheDocument();
    rerender(<Two second />);
    expect(screen.queryByText('first')).toBeNull();
    expect(screen.getByText('second')).toBeInTheDocument();
    expect(err).toHaveBeenCalledTimes(1);
    expect(String(err.mock.calls[0][0])).toContain('BottomBarSlot');
    rerender(<Two second={false} />);
    expect(screen.getByText('first')).toBeInTheDocument();
    expect(screen.queryByText('second')).toBeNull();
  });

  it('a claimant replaced by another lands in one commit: the tab bar is never committed between them', () => {
    function Page({ which }: { which: 'a' | 'b' }) {
      return (
        <Shell>
          <BottomBarSlot key={which}>
            <span>{which}</span>
          </BottomBarSlot>
        </Shell>
      );
    }
    const { container, rerender } = render(<Page which="a" />);
    const seen: boolean[] = [];
    const observer = new MutationObserver(() => {});
    observer.observe(container, { childList: true, subtree: true });
    rerender(<Page which="b" />);
    // Records are delivered in a microtask, so take them before disconnecting; an empty list would make the check vacuous.
    const records = observer.takeRecords();
    observer.disconnect();
    expect(records.length).toBeGreaterThan(0);
    for (const r of records) {
      for (const n of [...Array.from(r.addedNodes), ...Array.from(r.removedNodes)]) {
        seen.push(n instanceof HTMLElement && (n.matches('[data-tab-bar]') || !!n.querySelector('[data-tab-bar]')));
      }
    }
    expect(screen.getByText('b')).toBeInTheDocument();
    expect(seen.some((v) => v)).toBe(false);
    expect(tabBar(container)).toBeNull();
  });

  it('release on unmount restores the tab bar (signed out: the menu button too)', () => {
    function Page({ on }: { on: boolean }) {
      return <Shell>{on && <BottomBarSlot><span>bar</span></BottomBarSlot>}</Shell>;
    }
    const { container, rerender } = render(<Page on />);
    expect(tabBar(container)).toBeNull();
    rerender(<Page on={false} />);
    const bar = tabBar(container) as HTMLElement;
    for (const n of ['Discover', 'Scout', 'Favorites', 'Calendar']) {
      expect(within(bar).getByRole('link', { name: n })).toBeInTheDocument();
    }
    expect(within(bar).getByRole('button', { name: 'Menu' })).toBeInTheDocument();
  });

  it('the slot container is sticky, bottom-0, z-overlay-sticky and has no padding, border or background of its own', () => {
    const { container } = render(<Shell />);
    const cls = slotEl(container).className.split(/\s+/);
    expect(cls).toEqual(expect.arrayContaining(['sticky', 'bottom-0', 'z-overlay-sticky', 'lg:ms-64']));
    expect(cls.filter((c) => /^(p[xytblrse]?-|border|bg-|h-)/.test(c))).toEqual([]);
  });
});

describe('AppShell while the slot is claimed (Story 12.5b AC 3, 4, 6, 7, 9)', () => {
  it('has no tab-bar link or profile button, no pb-14, min-h-dvh, and the nav is max-lg:hidden', () => {
    const { container } = render(
      <Shell authed>
        <BottomBarSlot><span>bar</span></BottomBarSlot>
      </Shell>,
    );
    expect(tabBar(container)).toBeNull();
    // Only the rail's copy of each entry is left (five links, one profile button).
    expect(screen.getAllByRole('link', { name: 'Discover', hidden: true })).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: 'Tester', hidden: true })).toHaveLength(1);
    expect(screen.getByRole('main').className).not.toContain('pb-24');
    expect(screen.getByRole('main').className).toContain('lg:pb-0');
    expect((container.firstChild as HTMLElement).className).toContain('min-h-dvh');
    expect(mainNavs(container)).toHaveLength(1);
    expect(mainNavs(container)[0].className).toContain('max-lg:hidden');
  });

  it('lists no focusable element of its own beside the rail (the shell adds no control)', () => {
    const { container } = render(
      <Shell>
        <BottomBarSlot><span>bar</span></BottomBarSlot>
      </Shell>,
    );
    const slot = slotEl(container);
    expect(slot.querySelectorAll('a,button,input,select,textarea,[tabindex]')).toHaveLength(0);
    expect(container.querySelectorAll('[role="menu"],[role="dialog"]')).toHaveLength(0);
  });

  it('closes an open mobile profile menu when the slot becomes claimed, and returns the nav to normal on release', () => {
    function Page({ on }: { on: boolean }) {
      return <Shell authed>{on && <BottomBarSlot><span>bar</span></BottomBarSlot>}</Shell>;
    }
    const { container, rerender } = render(<Page on={false} />);
    const trigger = screen.getAllByRole('button', { name: 'Tester' })[0];
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    rerender(<Page on />);
    // The mobile trigger is gone and the mobile sheet is closed (no dialog, no menu); the rail's trigger is closed too.
    expect(container.querySelectorAll('[role="menu"],[role="dialog"]')).toHaveLength(0);
    for (const b of screen.queryAllByRole('button', { name: 'Tester', hidden: true })) {
      expect(b).toHaveAttribute('aria-expanded', 'false');
    }
    rerender(<Page on={false} />);
    expect(mainNavs(container)[0].className).not.toContain('max-lg:hidden');
    expect(screen.getAllByRole('button', { name: 'Tester' })[0]).toHaveAttribute('aria-expanded', 'false');
  });

  it('does not close the rail menu (desktop trigger) when the slot is claimed', () => {
    function Page({ on }: { on: boolean }) {
      return <Shell authed>{on && <BottomBarSlot><span>bar</span></BottomBarSlot>}</Shell>;
    }
    const { rerender } = render(<Page on={false} />);
    const desktop = screen.getAllByRole('button', { name: 'Tester' })[1];
    fireEvent.click(desktop);
    expect(desktop).toHaveAttribute('aria-expanded', 'true');
    rerender(<Page on />);
    expect(screen.getAllByRole('button', { name: 'Tester', hidden: true })[0]).toHaveAttribute('aria-expanded', 'true');
  });

  it('sets scroll-padding-bottom to the observed height and restores the previous value on release', () => {
    let callback: ResizeObserverCallback = () => {};
    class FakeRO {
      constructor(cb: ResizeObserverCallback) {
        callback = cb;
      }
      observe() {}
      disconnect() {}
      unobserve() {}
    }
    vi.stubGlobal('ResizeObserver', FakeRO);
    document.documentElement.style.scrollPaddingBottom = '7px';
    function Page({ on }: { on: boolean }) {
      return <Shell>{on && <BottomBarSlot><span>bar</span></BottomBarSlot>}</Shell>;
    }
    const { container, rerender } = render(<Page on />);
    const slot = slotEl(container);
    vi.spyOn(slot, 'getBoundingClientRect').mockReturnValue({ height: 72 } as DOMRect);
    act(() => callback([{ target: slot } as unknown as ResizeObserverEntry], {} as ResizeObserver));
    expect(document.documentElement.style.scrollPaddingBottom).toBe('72px');
    rerender(<Page on={false} />);
    expect(document.documentElement.style.scrollPaddingBottom).toBe('7px');
  });

  it('does not throw without ResizeObserver and still measures the slot once', () => {
    vi.stubGlobal('ResizeObserver', undefined);
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ height: 56.4 } as DOMRect);
    expect(() =>
      render(
        <Shell>
          <BottomBarSlot><span>bar</span></BottomBarSlot>
        </Shell>,
      ),
    ).not.toThrow();
    expect(document.documentElement.style.scrollPaddingBottom).toBe('56px');
  });

  it('restores scroll-padding-bottom when the whole shell unmounts while claimed', () => {
    document.documentElement.style.scrollPaddingBottom = '3px';
    const { unmount } = render(
      <Shell>
        <BottomBarSlot><span>bar</span></BottomBarSlot>
      </Shell>,
    );
    unmount();
    expect(document.documentElement.style.scrollPaddingBottom).toBe('3px');
  });

  it('claims and releases cleanly under StrictMode with no console.error', () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    function Page({ on }: { on: boolean }) {
      return <Shell>{on && <BottomBarSlot><span>bar</span></BottomBarSlot>}</Shell>;
    }
    const { container, rerender } = render(
      <React.StrictMode>
        <Page on />
      </React.StrictMode>,
    );
    expect(screen.getByText('bar')).toBeInTheDocument();
    expect(tabBar(container)).toBeNull();
    rerender(
      <React.StrictMode>
        <Page on={false} />
      </React.StrictMode>,
    );
    expect(tabBar(container)).not.toBeNull();
    expect(err).not.toHaveBeenCalled();
  });
});
