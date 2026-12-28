import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EventActionsMenu } from '../features/events/EventActionsMenu';
import { createPullGesture, isOverlayOpenOrTouched, PULL_TO_REFRESH_DEFAULTS, usePullToRefresh } from './usePullToRefresh';

describe('createPullGesture (Story 15.7 AC 7: the state machine)', () => {
  const at = (x: number, y: number) => ({ x, y });

  it('has the UX defaults: 24 px to start, 160 px to arm, half the travel', () => {
    expect(PULL_TO_REFRESH_DEFAULTS).toMatchObject({ startDistancePx: 24, armDistancePx: 160, followRatio: 0.5 });
  });

  it('idle until the finger has travelled 24 px, then pulling at half the travel', () => {
    const g = createPullGesture();
    g.start(at(100, 100), 0);
    expect(g.move(at(100, 120), 0)).toBe(false);
    expect(g.getView().phase).toBe('idle');
    expect(g.move(at(100, 140), 0)).toBe(true); // 40 px
    expect(g.getView()).toMatchObject({ phase: 'pulling', offsetPx: 20 });
  });

  it('arms at 160 px of travel (80 px of indicator) and the release then refreshes', () => {
    const g = createPullGesture();
    g.start(at(0, 0), 0);
    g.move(at(0, 159), 0);
    expect(g.getView().phase).toBe('pulling');
    g.move(at(0, 160), 0);
    expect(g.getView()).toMatchObject({ phase: 'armed', offsetPx: 80, progress: 1 });
    expect(g.end()).toBe(true);
    expect(g.getView().phase).toBe('idle');
  });

  it('releasing before it arms does nothing', () => {
    const g = createPullGesture();
    g.start(at(0, 0), 0);
    g.move(at(0, 100), 0);
    expect(g.end()).toBe(false);
    expect(g.getView().phase).toBe('idle');
  });

  it('sliding back up under the line before releasing cancels', () => {
    const g = createPullGesture();
    g.start(at(0, 0), 0);
    g.move(at(0, 200), 0);
    expect(g.getView().phase).toBe('armed');
    g.move(at(0, 120), 0);
    expect(g.getView().phase).toBe('pulling');
    expect(g.end()).toBe(false);
  });

  it('a finger that goes back above the start line cancels the pull and stops owning the movement (review round 2)', () => {
    const g = createPullGesture();
    g.start(at(0, 100), 0);
    expect(g.move(at(0, 160), 0)).toBe(true);
    expect(g.getView().phase).toBe('pulling');
    // Back above where it went down: the pull is cancelled, the browser scroll is not blocked, the indicator is gone.
    expect(g.move(at(0, 90), 0)).toBe(false);
    expect(g.getView()).toMatchObject({ phase: 'idle', offsetPx: 0, progress: 0 });
    // And it never restarts within the same touch, even when the finger comes down again.
    expect(g.move(at(0, 400), 0)).toBe(false);
    expect(g.end()).toBe(false);
  });

  it('a touch cancel never refreshes, even when armed', () => {
    const g = createPullGesture();
    g.start(at(0, 0), 0);
    g.move(at(0, 200), 0);
    expect(g.end(true)).toBe(false);
  });

  it('does not start when the page was not at the top when the finger went down', () => {
    const g = createPullGesture();
    g.start(at(0, 0), 300);
    expect(g.move(at(0, 200), 0)).toBe(false); // even if the page then reaches the top
    expect(g.getView().phase).toBe('idle');
    expect(g.end()).toBe(false);
  });

  it('a page that scrolls during the gesture drops it', () => {
    const g = createPullGesture();
    g.start(at(0, 0), 0);
    g.move(at(0, 60), 0);
    expect(g.move(at(0, 90), 12)).toBe(false);
    expect(g.getView().phase).toBe('idle');
    expect(g.end()).toBe(false);
  });

  it('ignores a mainly horizontal movement to the end of the gesture', () => {
    const g = createPullGesture();
    g.start(at(0, 0), 0);
    expect(g.move(at(40, 12), 0)).toBe(false);
    expect(g.move(at(40, 200), 0)).toBe(false); // vertical later: still ignored
    expect(g.end()).toBe(false);
  });

  it('ignores an upward movement', () => {
    const g = createPullGesture();
    g.start(at(0, 100), 0);
    expect(g.move(at(0, 60), 0)).toBe(false);
    expect(g.move(at(0, 300), 0)).toBe(false);
  });

  it('takes the numbers as options', () => {
    const g = createPullGesture({ startDistancePx: 10, armDistancePx: 50, followRatio: 1 });
    g.start(at(0, 0), 0);
    g.move(at(0, 50), 0);
    expect(g.getView()).toMatchObject({ phase: 'armed', offsetPx: 50 });
  });

  it('an option passed as undefined keeps its default', () => {
    const g = createPullGesture({ startDistancePx: undefined, armDistancePx: undefined });
    g.start(at(0, 0), 0);
    expect(g.move(at(0, 10), 0)).toBe(false);
    g.move(at(0, 160), 0);
    expect(g.getView().phase).toBe('armed');
  });

  it('a move before any start is ignored', () => {
    expect(createPullGesture().move(at(0, 100), 0)).toBe(false);
  });
});

function Harness({ enabled, onRefresh }: { enabled: boolean; onRefresh: () => void }) {
  const view = usePullToRefresh({ enabled, onRefresh });
  return <div data-testid="view">{`${view.phase}:${view.offsetPx}`}</div>;
}

function touch(type: string, y: number, x = 0, count = 1) {
  const event = new Event(type, { bubbles: true, cancelable: true }) as Event & { touches: unknown[] };
  event.touches = type === 'touchend' || type === 'touchcancel' ? [] : Array.from({ length: count }, () => ({ clientX: x, clientY: y }));
  act(() => {
    window.dispatchEvent(event);
  });
  return event;
}

describe('usePullToRefresh (touch listeners)', () => {
  afterEach(() => {
    cleanup();
    Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });
  });

  it('refreshes on release while armed, and prevents the browser scroll only while a pull is active', () => {
    const onRefresh = vi.fn();
    const { getByTestId } = render(<Harness enabled onRefresh={onRefresh} />);
    touch('touchstart', 0);
    expect(touch('touchmove', 10).defaultPrevented).toBe(false); // a normal scroll is never blocked
    expect(touch('touchmove', 60).defaultPrevented).toBe(true);
    expect(getByTestId('view').textContent).toBe('pulling:30');
    touch('touchmove', 170);
    expect(getByTestId('view').textContent).toBe('armed:85');
    touch('touchend', 170);
    expect(onRefresh).toHaveBeenCalledTimes(1);
    expect(getByTestId('view').textContent).toBe('idle:0');
  });

  it('does not start a pull while a card three-dots menu (role="menu", no onOpenChange) is open', () => {
    const onRefresh = vi.fn();
    render(
      <>
        <Harness enabled onRefresh={onRefresh} />
        <EventActionsMenu items={[{ label: 'Not interested', onClick: () => {} }]} triggerLabel="Card dots" horizontal />
      </>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Card dots' }));
    expect(screen.getByRole('menu')).toBeInTheDocument();
    touch('touchstart', 0);
    touch('touchmove', 60);
    touch('touchmove', 170);
    touch('touchend', 170);
    expect(onRefresh).not.toHaveBeenCalled();
    expect(screen.getByTestId('view').textContent).toBe('idle:0');
  });

  it('does not refresh when released early or cancelled', () => {
    const onRefresh = vi.fn();
    render(<Harness enabled onRefresh={onRefresh} />);
    touch('touchstart', 0);
    touch('touchmove', 100);
    touch('touchend', 100);
    touch('touchstart', 0);
    touch('touchmove', 200);
    touch('touchcancel', 200);
    expect(onRefresh).not.toHaveBeenCalled();
  });

  it('is off when disabled, and a gesture cut by disabling shows nothing', () => {
    const onRefresh = vi.fn();
    const { rerender, getByTestId } = render(<Harness enabled onRefresh={onRefresh} />);
    touch('touchstart', 0);
    touch('touchmove', 100);
    rerender(<Harness enabled={false} onRefresh={onRefresh} />);
    expect(getByTestId('view').textContent).toBe('idle:0');
    touch('touchstart', 0);
    touch('touchmove', 200);
    touch('touchend', 200);
    expect(onRefresh).not.toHaveBeenCalled();
  });

  it('does not start when the page is scrolled, or with two fingers', () => {
    const onRefresh = vi.fn();
    render(<Harness enabled onRefresh={onRefresh} />);
    Object.defineProperty(window, 'scrollY', { value: 200, configurable: true });
    touch('touchstart', 0);
    touch('touchmove', 200);
    touch('touchend', 200);
    Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });
    touch('touchstart', 0, 0, 2);
    touch('touchmove', 200);
    touch('touchend', 200);
    expect(onRefresh).not.toHaveBeenCalled();
  });

  it('a second finger that lands during a pull ends it: no refresh on release (review round 3)', () => {
    const onRefresh = vi.fn();
    const { getByTestId } = render(<Harness enabled onRefresh={onRefresh} />);
    touch('touchstart', 0);
    touch('touchmove', 100);
    touch('touchmove', 200, 0, 2); // a pinch
    expect(getByTestId('view').textContent).toBe('idle:0');
    touch('touchmove', 220);
    touch('touchend', 220);
    expect(onRefresh).not.toHaveBeenCalled();
  });

  it('removes its listeners on unmount', () => {
    const onRefresh = vi.fn();
    const { unmount } = render(<Harness enabled onRefresh={onRefresh} />);
    unmount();
    touch('touchstart', 0);
    touch('touchmove', 200);
    touch('touchend', 200);
    expect(onRefresh).not.toHaveBeenCalled();
  });

  it('does not start, and never blocks the scroll, while a dialog is open (event modal, sign-in, location, registration sheet)', () => {
    const onRefresh = vi.fn();
    render(<Harness enabled onRefresh={onRefresh} />);
    const dialog = document.createElement('div');
    dialog.setAttribute('role', 'dialog');
    document.body.appendChild(dialog);
    touch('touchstart', 0);
    expect(touch('touchmove', 200).defaultPrevented).toBe(false);
    touch('touchend', 200);
    expect(onRefresh).not.toHaveBeenCalled();
    dialog.remove();
    touch('touchstart', 0);
    touch('touchmove', 200);
    touch('touchend', 200);
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });
});

describe('isOverlayOpenOrTouched', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('is true for a touch inside a dialog or alert dialog, and while one is open anywhere', () => {
    document.body.innerHTML = '<div role="alertdialog"><button id="in">x</button></div><p id="out">y</p>';
    expect(isOverlayOpenOrTouched(document.getElementById('in'))).toBe(true);
    expect(isOverlayOpenOrTouched(document.getElementById('out'))).toBe(true);
  });

  it('is false with no dialog, and ignores a dialog that stays mounted but hidden (the closed filter drawer)', () => {
    document.body.innerHTML = '<div hidden><div role="dialog"></div></div><p id="out">y</p>';
    expect(isOverlayOpenOrTouched(document.getElementById('out'))).toBe(false);
  });
});
