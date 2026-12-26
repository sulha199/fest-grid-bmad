/// <reference types="@testing-library/jest-dom" />
import React from 'react';
import { render, screen, cleanup, act } from '@testing-library/react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { AppHeader } from './app-header';

function scrollTo(y: number) {
  act(() => {
    Object.defineProperty(window, 'scrollY', { value: y, writable: true, configurable: true });
    window.dispatchEvent(new Event('scroll'));
  });
}

describe('AppHeader', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    Object.defineProperty(window, 'scrollY', { value: 0, writable: true, configurable: true });
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('brand only: the brand row, hidden from lg with the gap after it removed there', () => {
    render(<AppHeader />);
    const header = screen.getByTestId('app-header');
    expect(header).toHaveTextContent('FestDaily');
    expect(header.className).toContain('lg:hidden');
    expect(header.className).toContain('lg:[&+*]:!mt-0');
  });

  it('a condition that renders nothing still counts as brand only', () => {
    render(<AppHeader bar={false}>{null}</AppHeader>);
    expect(screen.getByTestId('app-header').className).toContain('lg:hidden');
  });

  it('draws children under the brand row and stays visible from lg', () => {
    render(<AppHeader><div data-testid="bottom">Filters</div></AppHeader>);
    const header = screen.getByTestId('app-header');
    expect(header.lastElementChild).toBe(screen.getByTestId('bottom'));
    expect(header.className).not.toContain('lg:hidden');
    expect(header.className).not.toContain('[&+*]');
  });

  it('puts bar items in the brand row grid and takes its own test id', () => {
    render(<AppHeader testId="custom-header" bar={<button type="button">Toggle</button>} />);
    const header = screen.getByTestId('custom-header');
    expect(screen.getByRole('button', { name: 'Toggle' }).parentElement).toBe(header.firstElementChild);
    expect(header.className).not.toContain('lg:hidden');
  });

  it('nudges while the page scrolls down', () => {
    render(<AppHeader />);
    scrollTo(100);
    expect(screen.getByTestId('app-header')).toHaveAttribute('data-nudged', 'true');
  });

  it('stays still when the nudge is disabled', () => {
    render(<AppHeader nudgeDisabled />);
    scrollTo(100);
    expect(screen.getByTestId('app-header')).toHaveAttribute('data-nudged', 'false');
  });

  it('publishes the room it takes as --app-header-h, and removes it when it goes', () => {
    const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ height: 64 } as DOMRect);
    const { unmount } = render(<AppHeader />);
    expect(document.documentElement.style.getPropertyValue('--app-header-h')).toBe('72px');
    unmount();
    expect(document.documentElement.style.getPropertyValue('--app-header-h')).toBe('');
    rect.mockRestore();
  });

  it('publishes 0 while it is not drawn', () => {
    render(<AppHeader />);
    expect(document.documentElement.style.getPropertyValue('--app-header-h')).toBe('0px');
  });
});
