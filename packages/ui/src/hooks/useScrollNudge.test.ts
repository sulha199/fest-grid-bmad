import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { useScrollNudge } from './useScrollNudge';

function scrollTo(y: number) {
  act(() => {
    Object.defineProperty(window, 'scrollY', { value: y, writable: true, configurable: true });
    window.dispatchEvent(new Event('scroll'));
  });
}

describe('useScrollNudge', () => {
  let el: HTMLDivElement;
  beforeEach(() => {
    vi.useFakeTimers();
    Object.defineProperty(window, 'scrollY', { value: 0, writable: true, configurable: true });
    el = document.createElement('div');
    document.body.appendChild(el);
  });
  afterEach(() => {
    vi.useRealTimers();
    el.remove();
  });

  it('starts settled', () => {
    renderHook(() => useScrollNudge({ current: el }));
    expect(el.getAttribute('data-nudged')).toBe('false');
  });

  it('nudges while scrolling down past 12 px and settles 180 ms after the last scroll event', () => {
    renderHook(() => useScrollNudge({ current: el }));
    scrollTo(8);
    expect(el.getAttribute('data-nudged')).toBe('false');
    scrollTo(40);
    expect(el.getAttribute('data-nudged')).toBe('true');
    act(() => { vi.advanceTimersByTime(179); });
    expect(el.getAttribute('data-nudged')).toBe('true');
    act(() => { vi.advanceTimersByTime(2); });
    expect(el.getAttribute('data-nudged')).toBe('false');
  });

  it('comes back as soon as the scroll turns upward', () => {
    renderHook(() => useScrollNudge({ current: el }));
    scrollTo(100);
    expect(el.getAttribute('data-nudged')).toBe('true');
    scrollTo(60);
    expect(el.getAttribute('data-nudged')).toBe('false');
  });

  it('keeps the nudge through scroll events that do not move the page', () => {
    renderHook(() => useScrollNudge({ current: el }));
    scrollTo(100);
    scrollTo(100);
    expect(el.getAttribute('data-nudged')).toBe('true');
  });

  it('never nudges while focus is inside the element', () => {
    const input = document.createElement('input');
    el.appendChild(input);
    input.focus();
    renderHook(() => useScrollNudge({ current: el }));
    scrollTo(100);
    expect(el.getAttribute('data-nudged')).toBe('false');
  });

  it('never nudges while disabled (drawer open)', () => {
    renderHook(() => useScrollNudge({ current: el }, true));
    scrollTo(100);
    expect(el.getAttribute('data-nudged')).toBe('false');
  });

  it('stops listening on unmount', () => {
    const { unmount } = renderHook(() => useScrollNudge({ current: el }));
    unmount();
    scrollTo(100);
    expect(el.getAttribute('data-nudged')).toBe('false');
  });

  it("direction 'any' (the detail header) nudges on the way up too, after 10 px", () => {
    renderHook(() => useScrollNudge({ current: el }, false, { direction: 'any', after: 10 }));
    scrollTo(300);
    expect(el.getAttribute('data-nudged')).toBe('true');
    act(() => { vi.advanceTimersByTime(181); });
    scrollTo(200);
    expect(el.getAttribute('data-nudged')).toBe('true');
    act(() => { vi.advanceTimersByTime(181); });
    expect(el.getAttribute('data-nudged')).toBe('false');
    scrollTo(8);
    expect(el.getAttribute('data-nudged')).toBe('false');
    scrollTo(11);
    expect(el.getAttribute('data-nudged')).toBe('true');
  });
});
