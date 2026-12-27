import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useDwellVisibleOnce } from './useDwellVisibleOnce';

type Callback = (entries: Array<{ intersectionRatio: number }>) => void;
let observers: Array<{ callback: Callback; options: IntersectionObserverInit; disconnect: ReturnType<typeof vi.fn> }> = [];

beforeEach(() => {
  vi.useFakeTimers();
  observers = [];
  class FakeObserver {
    disconnect = vi.fn();
    observe = vi.fn();
    constructor(callback: Callback, options: IntersectionObserverInit) {
      observers.push({ callback, options, disconnect: this.disconnect });
    }
  }
  vi.stubGlobal('IntersectionObserver', FakeObserver);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function Probe({ onDwell, enabled = true }: { onDwell: () => void; enabled?: boolean }) {
  const ref = useDwellVisibleOnce(onDwell, { enabled });
  return <div ref={ref} />;
}
const ratio = (r: number) => act(() => observers.at(-1)!.callback([{ intersectionRatio: r }]));

describe('useDwellVisibleOnce (Story 15.7 AC 11)', () => {
  it('observes at a 0.6 threshold', () => {
    render(<Probe onDwell={vi.fn()} />);
    expect(observers.at(-1)!.options.threshold).toEqual([0.6]);
  });

  it('fires once after 1 s at 60% visible, and never again', () => {
    const onDwell = vi.fn();
    render(<Probe onDwell={onDwell} />);
    ratio(0.6);
    act(() => vi.advanceTimersByTime(999));
    expect(onDwell).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    expect(onDwell).toHaveBeenCalledTimes(1);
    expect(observers.at(-1)!.disconnect).toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(5000));
    expect(onDwell).toHaveBeenCalledTimes(1);
  });

  it('does not fire at 59%', () => {
    const onDwell = vi.fn();
    render(<Probe onDwell={onDwell} />);
    ratio(0.59);
    act(() => vi.advanceTimersByTime(5000));
    expect(onDwell).not.toHaveBeenCalled();
  });

  it('restarts the timer when visibility drops below 60%', () => {
    const onDwell = vi.fn();
    render(<Probe onDwell={onDwell} />);
    ratio(0.9);
    act(() => vi.advanceTimersByTime(800));
    ratio(0.3);
    act(() => vi.advanceTimersByTime(800));
    ratio(0.9);
    act(() => vi.advanceTimersByTime(999));
    expect(onDwell).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    expect(onDwell).toHaveBeenCalledTimes(1);
  });

  it('a second visible report while the timer runs does not extend or double it', () => {
    const onDwell = vi.fn();
    render(<Probe onDwell={onDwell} />);
    ratio(0.7);
    act(() => vi.advanceTimersByTime(500));
    ratio(1);
    act(() => vi.advanceTimersByTime(500));
    expect(onDwell).toHaveBeenCalledTimes(1);
  });

  it('clears its timer on unmount', () => {
    const onDwell = vi.fn();
    const { unmount } = render(<Probe onDwell={onDwell} />);
    ratio(1);
    unmount();
    act(() => vi.advanceTimersByTime(5000));
    expect(onDwell).not.toHaveBeenCalled();
  });

  it('observes nothing when disabled', () => {
    render(<Probe onDwell={vi.fn()} enabled={false} />);
    expect(observers).toHaveLength(0);
  });
});
