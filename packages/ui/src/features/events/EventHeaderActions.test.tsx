import * as React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { EventHeaderActions } from './EventHeaderActions';

const labels = { actionFavoriteLabel: 'Favorite', actionShareLabel: 'Share' };
const setup = (favorite = { isFavorited: false, count: 3, onToggle: vi.fn() }, onShare = vi.fn()) => {
  render(<EventHeaderActions favorite={favorite} onShare={onShare} labels={labels} buttonClassName="h-10 w-10 border-2 border-ink" />);
  return { favorite, onShare };
};

describe('EventHeaderActions (Share and Favorite in the floating detail header)', () => {
  afterEach(cleanup);

  it('is phone-only (lg:hidden): from lg the side card carries Favorite and Share, so each is exposed once at every width', () => {
    setup();
    expect(screen.getByRole('button', { name: 'Favorite' }).parentElement?.className).toContain('lg:hidden');
  });

  it("hides from md when the modal's footer carries Favorite and Share (hideFrom='md'), and never from both widths", () => {
    render(<EventHeaderActions favorite={{ isFavorited: false, count: 3, onToggle: vi.fn() }} onShare={vi.fn()} labels={labels} buttonClassName="h-10 w-10" hideFrom="md" />);
    const group = screen.getByRole('button', { name: 'Favorite' }).parentElement;
    expect(group?.className).toContain('md:hidden');
    expect(group?.className).not.toContain('lg:hidden');
  });

  it('Favorite has a fixed name and aria-pressed; the count is CSS-drawn and described once, never text in the button (WCAG 2.5.3)', () => {
    setup({ isFavorited: true, count: 3, onToggle: vi.fn() });
    const btn = screen.getByRole('button', { name: 'Favorite' });
    expect(btn).toHaveAttribute('aria-pressed', 'true');
    expect(btn).toHaveAccessibleDescription('3');
    const figure = btn.querySelector('[data-count]') as HTMLElement;
    expect(figure).toHaveAttribute('data-count', '3');
    expect(figure).toHaveAttribute('aria-hidden', 'true');
    expect(btn.textContent).toBe('');
  });

  it('a count of 0 is a real count; no count draws nothing', () => {
    setup({ isFavorited: false, count: 0, onToggle: vi.fn() });
    expect(screen.getByRole('button', { name: 'Favorite' })).toHaveAccessibleDescription('0');
  });

  it('without a count there is no figure and no description', () => {
    setup({ isFavorited: false, count: undefined as unknown as number, onToggle: vi.fn() });
    const btn = screen.getByRole('button', { name: 'Favorite' });
    expect(btn.querySelector('[data-count]')).toBeNull();
    expect(btn).not.toHaveAttribute('aria-describedby');
  });

  it('fires the handlers', async () => {
    const { favorite, onShare } = setup();
    await userEvent.click(screen.getByRole('button', { name: 'Favorite' }));
    await userEvent.click(screen.getByRole('button', { name: 'Share' }));
    expect(favorite.onToggle).toHaveBeenCalledTimes(1);
    expect(onShare).toHaveBeenCalledTimes(1);
  });
});
