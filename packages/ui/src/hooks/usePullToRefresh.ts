'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * Story 15.7 AC 7 (UX "Pull-to-refresh, deliberately stiff"): a generic touch gesture. No domain, app or framework import: the page passes
 * `onRefresh` and decides `enabled`. The numbers are options with the UX defaults (an `[ASSUMPTION]` to tune on a device), not constants
 * buried in the hook.
 */
export interface PullToRefreshOptions {
  /** The finger must travel this far (px) before the indicator appears. */
  startDistancePx?: number;
  /** The finger must travel this far (px) to arm the refresh; the indicator then sits at `armDistancePx * followRatio` (80 px). */
  armDistancePx?: number;
  /** The indicator follows the finger at this share of its travel. */
  followRatio?: number;
  /** Movement (px) after which a mainly horizontal gesture is rejected. */
  verticalSlopPx?: number;
}

export const PULL_TO_REFRESH_DEFAULTS: Required<PullToRefreshOptions> = {
  startDistancePx: 24,
  armDistancePx: 160,
  followRatio: 0.5,
  verticalSlopPx: 10,
};

export type PullPhase = 'idle' | 'pulling' | 'armed';

export interface PullPoint {
  x: number;
  y: number;
}

/** What the page draws: the phase, where the indicator sits (px below its rest line) and how far toward arming (0 to 1). */
export interface PullView {
  phase: PullPhase;
  offsetPx: number;
  progress: number;
}

const IDLE_VIEW: PullView = { phase: 'idle', offsetPx: 0, progress: 0 };

/**
 * The state machine, free of React and the DOM so it is tested directly.
 *
 * - Starts only when the page is already at the top when the finger goes down; a scroll that reaches the top during one gesture never starts it.
 * - A mainly horizontal movement, or an upward one, ignores the gesture to its end.
 * - Armed from `armDistancePx` of travel; sliding back above that line before release un-arms it (the cancel). Releasing armed refreshes; any
 *   other release does nothing.
 */
export function createPullGesture(options: PullToRefreshOptions = {}) {
  // An option passed as `undefined` keeps its default (a spread would let it overwrite the number).
  const {
    startDistancePx = PULL_TO_REFRESH_DEFAULTS.startDistancePx,
    armDistancePx = PULL_TO_REFRESH_DEFAULTS.armDistancePx,
    followRatio = PULL_TO_REFRESH_DEFAULTS.followRatio,
    verticalSlopPx = PULL_TO_REFRESH_DEFAULTS.verticalSlopPx,
  } = options;
  let tracking = false;
  let origin: PullPoint = { x: 0, y: 0 };
  let view: PullView = IDLE_VIEW;

  const setView = (next: PullView) => {
    view = next;
  };

  return {
    getView: (): PullView => view,
    reset(): void {
      tracking = false;
      setView(IDLE_VIEW);
    },
    /** A finger went down. `scrollTop` is the page's scroll position at that moment. */
    start(point: PullPoint, scrollTop: number): void {
      tracking = scrollTop <= 0;
      origin = point;
      setView(IDLE_VIEW);
    },
    /** The finger moved. Returns true while the gesture owns the movement (the caller then prevents the browser's own scroll). */
    move(point: PullPoint, scrollTop: number): boolean {
      if (!tracking) return false;
      if (scrollTop > 0) {
        // The page scrolled during the gesture: it never starts a pull.
        this.reset();
        return false;
      }
      const dy = point.y - origin.y;
      const dx = point.x - origin.x;
      if (dy < 0) {
        // The finger went back above where it came down (AC 7 rule 3, the cancel): the gesture is over for this touch and no longer owns the
        // movement, so the page scrolls again and the indicator goes.
        this.reset();
        return false;
      }
      if (view.phase === 'idle') {
        if (Math.max(Math.abs(dx), Math.abs(dy)) >= verticalSlopPx && Math.abs(dx) > Math.abs(dy)) {
          tracking = false;
          return false;
        }
        if (dy < startDistancePx) return false;
      }
      const travel = dy;
      const armed = travel >= armDistancePx;
      setView({
        phase: armed ? 'armed' : 'pulling',
        offsetPx: travel * followRatio,
        progress: Math.min(1, travel / armDistancePx),
      });
      return true;
    },
    /** The finger lifted (or the touch was cancelled). Returns true when the refresh must start. */
    end(cancelled = false): boolean {
      const refresh = !cancelled && tracking && view.phase === 'armed';
      this.reset();
      return refresh;
    },
  };
}

const OVERLAY_SELECTOR = '[role="dialog"], [role="alertdialog"], [role="menu"]';

/**
 * True while a modal overlay is open (the event modal, the sign-in prompt, the location dialog, the registration sheet: all Radix dialogs) or
 * when the touch began inside one. A drag there scrolls that overlay; it must neither be blocked nor arm a refresh behind it (AC 7 rule 5).
 * Elements with the `hidden` attribute (a closed drawer that stays mounted) do not count.
 */
export function isOverlayOpenOrTouched(target: EventTarget | null, doc: Document = document): boolean {
  if (target instanceof Element && target.closest(OVERLAY_SELECTOR)) return true;
  return Array.from(doc.querySelectorAll(OVERLAY_SELECTOR)).some((element) => !element.closest('[hidden]'));
}

export interface UsePullToRefreshParams extends PullToRefreshOptions {
  /** False switches the gesture off (a menu or the filter drawer is open, the list is not the default one, a refresh is running). */
  enabled: boolean;
  /** Called once on release while armed. */
  onRefresh: () => void;
}

/**
 * Touch only: a mouse or a keyboard never starts it (they use the menu item). `touchmove` is non-passive only so a started pull can stop the
 * browser's own scroll or rubber band; a normal scroll is never blocked (the handler prevents the default only while a pull is active).
 */
export function usePullToRefresh({ enabled, onRefresh, ...options }: UsePullToRefreshParams): PullView {
  const [view, setView] = useState<PullView>(IDLE_VIEW);
  const onRefreshRef = useRef(onRefresh);
  onRefreshRef.current = onRefresh;
  const { startDistancePx, armDistancePx, followRatio, verticalSlopPx } = options;

  useEffect(() => {
    if (!enabled) return undefined;
    const gesture = createPullGesture({ startDistancePx, armDistancePx, followRatio, verticalSlopPx });
    const sync = () => {
      const next = gesture.getView();
      setView((previous) =>
        previous.phase === next.phase && previous.offsetPx === next.offsetPx && previous.progress === next.progress ? previous : next,
      );
    };
    const scrollTop = () => window.scrollY || document.documentElement.scrollTop || 0;

    const onStart = (event: TouchEvent) => {
      const touch = event.touches[0];
      if (event.touches.length !== 1 || !touch || isOverlayOpenOrTouched(event.target)) {
        gesture.reset();
      } else {
        gesture.start({ x: touch.clientX, y: touch.clientY }, scrollTop());
      }
      sync();
    };
    const onMove = (event: TouchEvent) => {
      const touch = event.touches[0];
      // A second finger (a pinch) ends the gesture; it must not arm a refresh.
      if (event.touches.length !== 1 || !touch) {
        gesture.reset();
        sync();
        return;
      }
      if (gesture.move({ x: touch.clientX, y: touch.clientY }, scrollTop()) && event.cancelable) event.preventDefault();
      sync();
    };
    const onEnd = (event: TouchEvent) => {
      const refresh = gesture.end(event.type === 'touchcancel');
      sync();
      if (refresh) onRefreshRef.current();
    };

    window.addEventListener('touchstart', onStart, { passive: true });
    window.addEventListener('touchmove', onMove, { passive: false });
    window.addEventListener('touchend', onEnd, { passive: true });
    window.addEventListener('touchcancel', onEnd, { passive: true });
    return () => {
      window.removeEventListener('touchstart', onStart);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onEnd);
      window.removeEventListener('touchcancel', onEnd);
      setView(IDLE_VIEW);
    };
  }, [enabled, startDistancePx, armDistancePx, followRatio, verticalSlopPx]);

  return enabled ? view : IDLE_VIEW;
}
