import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { useScrollEndWiggle } from './useScrollEndWiggle';

function scrollTo(y: number) {
  act(() => {
    Object.defineProperty(window, 'scrollY', { value: y, writable: true, configurable: true });
    window.dispatchEvent(new Event('scroll'));
  });
}

describe('useScrollEndWiggle', () => {
  let el: HTMLButtonElement;
  beforeEach(() => {
    vi.useFakeTimers();
    Object.defineProperty(window, 'scrollY', { value: 0, writable: true, configurable: true });
    el = document.createElement('button');
    document.body.appendChild(el);
  });
  afterEach(() => {
    vi.useRealTimers();
    el.remove();
  });

  it('wiggles once, 180 ms after the scrolling stops', () => {
    renderHook(() => useScrollEndWiggle({ current: el }));
    scrollTo(300);
    act(() => { vi.advanceTimersByTime(179); });
    expect(el.hasAttribute('data-wiggle')).toBe(false);
    act(() => { vi.advanceTimersByTime(2); });
    expect(el.getAttribute('data-wiggle')).toBe('true');
  });

  it('removes the attribute when the animation ends, so the next gesture can wiggle again', () => {
    renderHook(() => useScrollEndWiggle({ current: el }));
    scrollTo(300);
    act(() => { vi.advanceTimersByTime(200); });
    act(() => { el.dispatchEvent(new Event('animationend')); });
    expect(el.hasAttribute('data-wiggle')).toBe(false);
    scrollTo(500);
    act(() => { vi.advanceTimersByTime(200); });
    expect(el.getAttribute('data-wiggle')).toBe('true');
  });

  it('does not wiggle near the top of the page', () => {
    renderHook(() => useScrollEndWiggle({ current: el }));
    scrollTo(30);
    act(() => { vi.advanceTimersByTime(300); });
    expect(el.hasAttribute('data-wiggle')).toBe(false);
  });

  it('waits while the scrolling continues', () => {
    renderHook(() => useScrollEndWiggle({ current: el }));
    scrollTo(100);
    act(() => { vi.advanceTimersByTime(150); });
    scrollTo(200);
    act(() => { vi.advanceTimersByTime(150); });
    expect(el.hasAttribute('data-wiggle')).toBe(false);
    act(() => { vi.advanceTimersByTime(60); });
    expect(el.getAttribute('data-wiggle')).toBe('true');
  });

  it('stops listening on unmount', () => {
    const { unmount } = renderHook(() => useScrollEndWiggle({ current: el }));
    unmount();
    scrollTo(300);
    act(() => { vi.advanceTimersByTime(300); });
    expect(el.hasAttribute('data-wiggle')).toBe(false);
  });
});
