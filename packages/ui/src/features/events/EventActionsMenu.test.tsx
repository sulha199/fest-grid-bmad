import { afterEach, describe, it, expect, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { EventActionsMenu, PLAIN_OVERFLOW_TRIGGER_CLASS } from './EventActionsMenu';

// Story 12.5, layout fix L8: the menu moved out of EventDetailView; these are its former cases plus the new ones.
const twoItems = () => [
  { label: 'Correct Data', onClick: vi.fn() },
  { label: 'Report Event', onClick: vi.fn() },
];

describe('EventActionsMenu', () => {
  it('marks a list trigger data-event-actions-menu and the detail kebab data-event-detail-menu, never both', () => {
    render(
      <>
        <EventActionsMenu items={twoItems()} triggerLabel="List dots" />
        <EventActionsMenu items={twoItems()} triggerLabel="Detail kebab" detail />
      </>,
    );
    const list = screen.getByRole('button', { name: 'List dots' });
    const detail = screen.getByRole('button', { name: 'Detail kebab' });
    expect(list).toHaveAttribute('data-event-actions-menu');
    expect(list).not.toHaveAttribute('data-event-detail-menu');
    expect(detail).toHaveAttribute('data-event-detail-menu');
    expect(detail).not.toHaveAttribute('data-event-actions-menu');
  });

  afterEach(cleanup);

  it('renders nothing without an item', () => {
    const { container } = render(<EventActionsMenu items={[]} triggerLabel="More actions" />);
    expect(container).toBeEmptyDOMElement();
  });

  it('is a closed menu button named by its label, with the icon hidden', () => {
    render(<EventActionsMenu items={twoItems()} triggerLabel="More actions" />);
    const trigger = screen.getByRole('button', { name: 'More actions' });
    expect(trigger).toHaveAttribute('aria-haspopup', 'menu');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(trigger.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('takes the caller\'s classes for the trigger', () => {
    render(<EventActionsMenu items={twoItems()} triggerLabel="More actions" triggerClassName="h-10 w-10 rounded-full" />);
    expect(screen.getByRole('button', { name: 'More actions' })).toHaveClass('h-10', 'w-10', 'rounded-full');
  });

  it('opens a menu of named items, runs the clicked item once and closes', () => {
    const items = twoItems();
    render(<EventActionsMenu items={items} triggerLabel="More actions" />);
    const trigger = screen.getByRole('button', { name: 'More actions' });
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('menu', { name: 'More actions' })).toBeInTheDocument();
    expect(screen.getAllByRole('menuitem').map((m) => m.textContent)).toEqual(['Correct Data', 'Report Event']);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Report Event' }));
    expect(items[1]!.onClick).toHaveBeenCalledTimes(1);
    expect(items[0]!.onClick).not.toHaveBeenCalled();
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('works with a single item', () => {
    const items = [{ label: 'Report Event', onClick: vi.fn() }];
    render(<EventActionsMenu items={items} triggerLabel="More actions" />);
    fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
    expect(screen.queryByRole('menuitem', { name: 'Correct Data' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Report Event' }));
    expect(items[0]!.onClick).toHaveBeenCalledTimes(1);
  });

  it('draws the panel in a portal on the overlay-modal tier, outside the row that holds the kebab (it is never under the sticky side card)', () => {
    render(
      <div data-testid="row" className="sticky z-overlay-sticky">
        <EventActionsMenu items={twoItems()} triggerLabel="More actions" />
      </div>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
    const menu = screen.getByRole('menu');
    expect(screen.getByTestId('row')).not.toContainElement(menu);
    expect(menu.className).toMatch(/z-overlay-modal/);
    expect(menu.className).not.toMatch(/z-overlay-sticky/);
    expect(menu).toHaveClass('w-56', 'bg-popover', 'text-popover-foreground', 'rounded-lg', 'border-2', 'border-ink', 'shadow');
    expect(menu.className).not.toMatch(/bg-white|gray-/);
  });

  it('is not recorded by autocapture', () => {
    render(<EventActionsMenu items={twoItems()} triggerLabel="More actions" />);
    fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
    expect(screen.getByRole('menu')).toHaveClass('ph-no-capture');
  });

  describe('keyboard (WAI-ARIA menu button pattern, moved unchanged)', () => {
    it('Enter and Space open it and focus moves to the first item', async () => {
      const user = userEvent.setup();
      render(<EventActionsMenu items={twoItems()} triggerLabel="More actions" />);
      const trigger = screen.getByRole('button', { name: 'More actions' });
      trigger.focus();
      await user.keyboard('{Enter}');
      await vi.waitFor(() => expect(screen.getByRole('menuitem', { name: 'Correct Data' })).toHaveFocus());
      await user.keyboard('{Escape}');
      expect(trigger).toHaveFocus();
      await user.keyboard(' ');
      await vi.waitFor(() => expect(screen.getByRole('menuitem', { name: 'Correct Data' })).toHaveFocus());
    });

    it('arrows, Home and End move between the items and wrap', async () => {
      const user = userEvent.setup();
      render(<EventActionsMenu items={twoItems()} triggerLabel="More actions" />);
      screen.getByRole('button', { name: 'More actions' }).focus();
      await user.keyboard('{Enter}');
      const first = await screen.findByRole('menuitem', { name: 'Correct Data' });
      const second = screen.getByRole('menuitem', { name: 'Report Event' });
      await vi.waitFor(() => expect(first).toHaveFocus());
      await user.keyboard('{ArrowDown}');
      expect(second).toHaveFocus();
      await user.keyboard('{ArrowDown}');
      expect(first).toHaveFocus();
      await user.keyboard('{ArrowUp}');
      expect(second).toHaveFocus();
      await user.keyboard('{Home}');
      expect(first).toHaveFocus();
      await user.keyboard('{End}');
      expect(second).toHaveFocus();
    });

    it('Tab wraps inside the menu and never leaves it stranded', async () => {
      const user = userEvent.setup();
      render(<EventActionsMenu items={twoItems()} triggerLabel="More actions" />);
      screen.getByRole('button', { name: 'More actions' }).focus();
      await user.keyboard('{Enter}');
      const first = await screen.findByRole('menuitem', { name: 'Correct Data' });
      const second = screen.getByRole('menuitem', { name: 'Report Event' });
      await vi.waitFor(() => expect(first).toHaveFocus());
      await user.tab();
      expect(second).toHaveFocus();
      await user.tab();
      expect(first).toHaveFocus();
      await user.tab({ shift: true });
      expect(second).toHaveFocus();
    });

    it('Escape closes it and returns focus to the trigger', async () => {
      const user = userEvent.setup();
      render(<EventActionsMenu items={twoItems()} triggerLabel="More actions" />);
      const trigger = screen.getByRole('button', { name: 'More actions' });
      trigger.focus();
      await user.keyboard('{Enter}');
      await screen.findByRole('menu');
      await user.keyboard('{Escape}');
      expect(screen.queryByRole('menu')).not.toBeInTheDocument();
      expect(trigger).toHaveFocus();
      expect(trigger).toHaveAttribute('aria-expanded', 'false');
    });

    it('a click outside closes it', async () => {
      const user = userEvent.setup();
      render(
        <div>
          <button type="button">Elsewhere</button>
          <EventActionsMenu items={twoItems()} triggerLabel="More actions" />
        </div>,
      );
      await user.click(screen.getByRole('button', { name: 'More actions' }));
      await screen.findByRole('menu');
      await user.click(screen.getByRole('button', { name: 'Elsewhere' }));
      expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    });
  });

  it('draws the prototype look: bold rows with a decorative icon, a yellow hover and a destructive Report', () => {
    render(
      <EventActionsMenu
        triggerLabel="More actions"
        items={[
          { label: 'Correct data', onClick: vi.fn(), icon: <svg data-testid="pen" /> },
          { label: 'Report', onClick: vi.fn(), icon: <svg data-testid="flag" />, destructive: true },
        ]}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
    const [correct, report] = screen.getAllByRole('menuitem');
    for (const c of ['font-bold', 'text-xs', 'hover:bg-brand']) expect(correct.className).toContain(c);
    expect(report.className).toContain('text-red-700');
    expect(correct.className).not.toContain('text-red-700');
    expect(correct.querySelector('[aria-hidden="true"]')).not.toBeNull();
    expect(screen.getByRole('menuitem', { name: 'Report' })).toBe(report);
  });

  it('the shared plain trigger (Story 15.7): no box, no fill, no shadow, a 44 px hit area, a named button with a menu', () => {
    render(<EventActionsMenu items={twoItems()} triggerLabel="List options" triggerClassName={PLAIN_OVERFLOW_TRIGGER_CLASS} />);
    const trigger = screen.getByRole('button', { name: 'List options' });
    for (const c of ['min-h-11', 'min-w-11', 'bg-transparent', 'shadow-none']) expect(trigger.className).toContain(c);
    expect(trigger.className).not.toMatch(/(^| )(border|border-\d|bg-card|bg-muted|shadow)( |$)/);
    expect(trigger).toHaveAttribute('aria-haspopup', 'menu');
    expect(trigger.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });

  it('tells the page when it opens and closes (Story 15.7)', () => {
    const onOpenChange = vi.fn();
    render(<EventActionsMenu items={twoItems()} triggerLabel="More actions" onOpenChange={onOpenChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
    expect(onOpenChange).toHaveBeenLastCalledWith(true);
    fireEvent.click(screen.getAllByRole('menuitem')[0]!);
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
  });

  it('a brand item is a bordered brand row, not the shared plain row (Story 15.7, UX mockup 03)', () => {
    render(<EventActionsMenu items={[{ label: 'Refresh', onClick: () => undefined, brand: true }]} triggerLabel="List options" />);
    fireEvent.click(screen.getByRole('button', { name: 'List options' }));
    const item = screen.getByRole('menuitem', { name: 'Refresh' });
    for (const c of ['border-2', 'border-ink', 'bg-brand', 'rounded-md']) expect(item.className).toContain(c);
  });

  it('a brand item\'s hover fill carries the highlight text token, a pair that token-contrast.test.ts checks (review round 2)', () => {
    render(<EventActionsMenu items={[{ label: 'Refresh', onClick: () => undefined, brand: true }]} triggerLabel="List options" />);
    fireEvent.click(screen.getByRole('button', { name: 'List options' }));
    const item = screen.getByRole('menuitem', { name: 'Refresh' });
    expect(item.className).toContain('hover:bg-highlight');
    expect(item.className).toContain('hover:text-highlight-foreground');
  });

  it('tells its owner it closed when it unmounts while open (a filter turns the list mode off)', () => {
    const onOpenChange = vi.fn();
    const { unmount } = render(<EventActionsMenu items={twoItems()} triggerLabel="More actions" onOpenChange={onOpenChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
    unmount();
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
  });
});
