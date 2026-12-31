import type { ComingSoonSurface } from '@festgrid/shared-types';

export type BellSurface = Extract<ComingSoonSurface, 'scout_filter_row' | 'scout_filter_editor'>;

/** A bell can take focus only when it is on the page and shown: `[hidden]` and CSS (`display: none`, `hidden lg:block`) both count. */
function isShown(el: HTMLElement): boolean {
  if (!el.isConnected) return false;
  // A sheet that is closing still draws its header while it fades: its bell is about to go.
  if (el.closest('[data-sheet-header]') && el.closest('[data-state="closed"]')) return false;
  // `checkVisibilityCSS` makes `visibility: hidden` (a closing sheet) count as not shown. The fallback (no `checkVisibility`) reads the
  // computed style: `display: none` on the bell or an ancestor, `[hidden]`, or `visibility: hidden`. (`getClientRects` would be empty for
  // every element in jsdom, which has no layout.)
  if (typeof el.checkVisibility === 'function') return el.checkVisibility({ checkVisibilityCSS: true });
  if (getComputedStyle(el).visibility === 'hidden') return false;
  for (let node: HTMLElement | null = el; node; node = node.parentElement) {
    if (node.hidden || getComputedStyle(node).display === 'none') return false;
  }
  return true;
}

/** The shown bell of one filter, in the editor header (`scout_filter_editor`) or in a row. */
export function findBell(target: { filterId: string; surface: BellSurface }): HTMLElement | null {
  const bells = Array.from(document.querySelectorAll<HTMLElement>('[data-scout-bell-id]')).filter((el) => el.dataset.scoutBellId === target.filterId && isShown(el));
  const inSheet = (el: HTMLElement) => el.closest('[data-sheet-header]') !== null;
  return (target.surface === 'scout_filter_editor' ? bells.find(inSheet) : bells.find((el) => !inSheet(el))) ?? null;
}

/**
 * B3: after an Undo the row is drawn again, so focus goes to the bell of the restored filter once it is on the page. Focus is moved only
 * while nothing else holds it (the body, the toast whose button was pressed, or `ownPlace`, where the page put focus when the deleted
 * row went): a user who went elsewhere meanwhile is left alone.
 */
export function focusRestoredBell(filterId: string, ownPlace: () => HTMLElement | null = () => null, attempts = 20): void {
  const active = document.activeElement;
  if (active && active !== document.body && active !== ownPlace() && !active.closest('[data-sonner-toaster]')) return;
  const bell = findBell({ filterId, surface: 'scout_filter_row' });
  if (bell) {
    bell.focus();
    return;
  }
  if (attempts > 0) setTimeout(() => focusRestoredBell(filterId, ownPlace, attempts - 1), 50);
}
