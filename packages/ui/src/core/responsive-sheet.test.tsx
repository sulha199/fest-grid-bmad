/// <reference types="@testing-library/jest-dom" />
import React from 'react';
import { render, screen, cleanup, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { ResponsiveSheet } from './responsive-sheet';
import { OVERLAY_MODAL_Z } from './overlay-z';

afterEach(() => cleanup());

function Harness({ onSwipe, onKey, onCloseAutoFocus, tone }: { onSwipe?: () => void; onKey?: () => void; onCloseAutoFocus?: (e: Event) => void; tone?: 'brand' | 'plain' }) {
  const [open, setOpen] = React.useState(false);
  return (
    <div onPointerDown={onSwipe} onTouchStart={onSwipe} onKeyDown={onKey} onClick={onKey}>
      <button type="button" data-testid="opener" onClick={() => setOpen(true)}>
        Open
      </button>
      <ResponsiveSheet
        open={open}
        onOpenChange={setOpen}
        title="Choose registration"
        description="Pick one."
        closeLabel="Close"
        subtitle={<span>Sub</span>}
        headerTone={tone}
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <button type="button">First</button>
        <button type="button">Second</button>
      </ResponsiveSheet>
    </div>
  );
}

describe('ResponsiveSheet', () => {
  it('is closed until opened, then is a dialog with a title, a description and a named close button', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    expect(screen.queryByRole('dialog')).toBeNull();
    await user.click(screen.getByTestId('opener'));
    const dialog = await screen.findByRole('dialog', { name: 'Choose registration' });
    expect(dialog).toHaveAccessibleDescription('Pick one.');
    expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument();
    expect(screen.getByText('Sub')).toBeInTheDocument();
  });

  it('uses the named overlay tier, ph-no-capture on content and overlay, and no raw z class', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByTestId('opener'));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveClass(OVERLAY_MODAL_Z, 'ph-no-capture');
    const overlay = document.querySelector('.fixed.inset-0');
    expect(overlay).toHaveClass(OVERLAY_MODAL_Z, 'ph-no-capture');
    expect(dialog.className).not.toMatch(/\bz-(40|50)\b|z-\[/);
  });

  it('lays out by CSS only: bottom sheet below lg, a 480 px dialog from lg, a decorative handle', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByTestId('opener'));
    const dialog = await screen.findByRole('dialog');
    expect(dialog.className).toContain('max-h-[85dvh]');
    expect(dialog.className).toContain('max-w-lg');
    expect(dialog.className).toContain('lg:w-[480px]');
    const handle = dialog.querySelector('[data-sheet-handle]')!;
    expect(handle).toHaveAttribute('aria-hidden', 'true');
    expect(handle).toHaveClass('lg:hidden');
  });

  it('the header is the yellow brand token by default and the card surface when plain', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<Harness />);
    await user.click(screen.getByTestId('opener'));
    expect(document.querySelector('[data-sheet-header]')).toHaveClass('bg-brand', 'text-brand-foreground');
    unmount();
    cleanup();
    render(<Harness tone="plain" />);
    await user.click(screen.getByTestId('opener'));
    expect(document.querySelector('[data-sheet-header]')).toHaveClass('bg-card');
  });

  it('Escape and the close button close it; onCloseAutoFocus is passed through', async () => {
    const user = userEvent.setup();
    const onCloseAutoFocus = vi.fn((e: Event) => e.preventDefault());
    render(<Harness onCloseAutoFocus={onCloseAutoFocus} />);
    await user.click(screen.getByTestId('opener'));
    await screen.findByRole('dialog');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(onCloseAutoFocus).toHaveBeenCalledTimes(1);
    await user.click(screen.getByTestId('opener'));
    await user.click(await screen.findByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('keeps Tab inside the sheet', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByTestId('opener'));
    const dialog = await screen.findByRole('dialog');
    for (let i = 0; i < 6; i += 1) {
      await user.tab();
      expect(dialog.contains(document.activeElement)).toBe(true);
    }
  });

  it('does not let pointer and touch events reach the page behind it', async () => {
    const user = userEvent.setup();
    const onSwipe = vi.fn();
    render(<Harness onSwipe={onSwipe} />);
    await user.click(screen.getByTestId('opener'));
    onSwipe.mockClear();
    await user.pointer({ keys: '[MouseLeft]', target: screen.getByRole('button', { name: 'First' }) });
    expect(onSwipe).not.toHaveBeenCalled();
  });

  it('a click on the overlay closes it (the overlay does not stop the pointerdown Radix reads on the document)', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByTestId('opener'));
    await screen.findByRole('dialog');
    await user.pointer({ keys: '[MouseLeft]', target: document.querySelector('.fixed.inset-0') as Element });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('arrow keys and clicks inside the sheet do not reach the page behind it, Tab still moves focus inside', async () => {
    const user = userEvent.setup();
    const onKey = vi.fn();
    render(<Harness onKey={onKey} />);
    await user.click(screen.getByTestId('opener'));
    const dialog = await screen.findByRole('dialog');
    onKey.mockClear();
    await user.click(screen.getByRole('button', { name: 'First' }));
    await user.keyboard('{ArrowRight}{Home}{End}');
    expect(onKey).not.toHaveBeenCalled();
    await user.tab();
    expect(dialog.contains(document.activeElement)).toBe(true);
  });

  it('the scrolling body keeps the bottom safe-area inset', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByTestId('opener'));
    await screen.findByRole('dialog');
    expect(document.querySelector('[data-sheet-body]')!.className).toContain('safe-area-inset-bottom');
  });

  describe('footer (Story 16.8)', () => {
    it('renders after the scrolling body, outside it, with its own border and safe-area padding', async () => {
      render(
        <ResponsiveSheet open onOpenChange={() => {}} title="T" description="D" closeLabel="Close" footer={<button type="button">Save</button>}>
          <p>Body</p>
        </ResponsiveSheet>,
      );
      const footer = document.querySelector('[data-sheet-footer]') as HTMLElement;
      const body = document.querySelector('[data-sheet-body]') as HTMLElement;
      expect(footer).not.toBeNull();
      expect(body.contains(footer)).toBe(false);
      expect(body.nextElementSibling).toBe(footer);
      expect(footer.className).toContain('shrink-0');
      expect(footer.className).toContain('border-t-2');
      expect(footer.className).toContain('border-ink');
      expect(footer.className).toContain('env(safe-area-inset-bottom)');
      expect(footer).toContainElement(screen.getByRole('button', { name: 'Save' }));
    });

    it('pays the bottom safe-area inset once: the footer has it, so the body does not; without a footer the body keeps it', () => {
      const { rerender } = render(
        <ResponsiveSheet open onOpenChange={() => {}} title="T" description="D" closeLabel="Close" footer={<button type="button">Save</button>}>
          <p>body</p>
        </ResponsiveSheet>,
      );
      const body = () => document.querySelector('[data-sheet-body]') as HTMLElement;
      expect(body().className).not.toContain('safe-area-inset-bottom');
      expect((document.querySelector('[data-sheet-footer]') as HTMLElement).className).toContain('safe-area-inset-bottom');
      rerender(
        <ResponsiveSheet open onOpenChange={() => {}} title="T" description="D" closeLabel="Close">
          <p>body</p>
        </ResponsiveSheet>,
      );
      expect(body().className).toContain('safe-area-inset-bottom');
    });

    it('draws nothing when there is no footer, and keys and clicks in it do not reach the page', async () => {
      const user = userEvent.setup();
      const { unmount } = render(
        <ResponsiveSheet open onOpenChange={() => {}} title="T" description="D" closeLabel="Close">
          <p>Body</p>
        </ResponsiveSheet>,
      );
      expect(document.querySelector('[data-sheet-footer]')).toBeNull();
      unmount();
      const onKey = vi.fn();
      render(
        <div onKeyDown={onKey} onClick={onKey}>
          <ResponsiveSheet open onOpenChange={() => {}} title="T" description="D" closeLabel="Close" footer={<button type="button">Save</button>}>
            <p>Body</p>
          </ResponsiveSheet>
        </div>,
      );
      await user.click(screen.getByRole('button', { name: 'Save' }));
      screen.getByRole('button', { name: 'Save' }).focus();
      await user.keyboard('{ArrowRight}');
      expect(onKey).not.toHaveBeenCalled();
    });
  });
});
