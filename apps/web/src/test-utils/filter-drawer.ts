import { fireEvent, screen } from '@testing-library/react';

/**
 * The search box and the filters sit in a drawer behind the yellow "Show filters" bar (neobrutalist header,
 * owner prototype 2026-12-20). The drawer stays mounted but `hidden`, so role queries cannot see inside it
 * until it is opened. Safe to call when it is already open.
 */
export function openFilterDrawer() {
  const bar = screen.getByTestId('filter-drawer-toggle');
  if (bar.getAttribute('aria-expanded') !== 'true') fireEvent.click(bar);
}
