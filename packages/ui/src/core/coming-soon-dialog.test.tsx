/// <reference types="@testing-library/jest-dom" />
import React from 'react';
import { act, render, screen, cleanup, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { ComingSoonDialog } from './coming-soon-dialog';
import { OVERLAY_MODAL_Z } from './overlay-z';
import { ComingSoonHarness, comingSoonProps } from '../a11y/coming-soon-support';

afterEach(cleanup);

describe('ComingSoonDialog (Story 16.5)', () => {
  it('cannot be used without featureId (type error)', () => {
    const rest: Partial<ReturnType<typeof comingSoonProps>> = comingSoonProps();
    delete rest.featureId;
    // @ts-expect-error featureId is required (AD-74 rule 1)
    render(<ComingSoonDialog {...rest} />);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('shows title, description, one switch, a hint and Close; the PRO badge only when asked', () => {
    const { rerender } = render(<ComingSoonDialog {...comingSoonProps()} />);
    expect(screen.getByRole('heading', { name: 'More filters are coming soon' })).toBeInTheDocument();
    expect(screen.getByText('You will be able to save more filters.')).toBeInTheDocument();
    expect(screen.getByText('PRO')).toBeInTheDocument();
    expect(screen.getAllByRole('switch')).toHaveLength(1);
    expect(screen.getByText('Turn on to be told when it is ready.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument();
    rerender(<ComingSoonDialog {...comingSoonProps({ showProBadge: false })} />);
    expect(screen.queryByText('PRO')).not.toBeInTheDocument();
  });

  it('the switch shows the server value and the matching hint', () => {
    const { rerender } = render(<ComingSoonDialog {...comingSoonProps({ interested: true })} />);
    const toggle = screen.getByRole('switch', { name: 'Tell me when it is ready' });
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    expect(toggle).toHaveAccessibleDescription('We will tell you when it is ready.');
    rerender(<ComingSoonDialog {...comingSoonProps({ interested: false })} />);
    expect(screen.getByRole('switch')).toHaveAttribute('aria-checked', 'false');
  });

  it('a tap calls onInterestedChange with the opposite value and does not flip itself', async () => {
    const user = userEvent.setup();
    const onInterestedChange = vi.fn();
    render(<ComingSoonDialog {...comingSoonProps({ onInterestedChange })} />);
    await user.click(screen.getByRole('switch'));
    expect(onInterestedChange).toHaveBeenCalledExactlyOnceWith(true);
    expect(screen.getByRole('switch')).toHaveAttribute('aria-checked', 'false');
  });

  it('loading: switch disabled and busy, no On/Off word, no hint', () => {
    render(<ComingSoonDialog {...comingSoonProps({ interestStatus: 'loading', interested: true })} />);
    const toggle = screen.getByRole('switch');
    expect(toggle).toBeDisabled();
    expect(toggle).toHaveAttribute('aria-busy', 'true');
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    expect(screen.queryByText('On')).not.toBeInTheDocument();
    expect(screen.queryByText('Off')).not.toBeInTheDocument();
    expect(screen.queryByText('We will tell you when it is ready.')).not.toBeInTheDocument();
  });

  it('saving: switch disabled and busy, still showing the server value', () => {
    render(<ComingSoonDialog {...comingSoonProps({ interestStatus: 'saving', interested: true })} />);
    const toggle = screen.getByRole('switch');
    expect(toggle).toBeDisabled();
    expect(toggle).toHaveAttribute('aria-busy', 'true');
    expect(toggle).toHaveAttribute('aria-checked', 'true');
  });

  it('error: the message is in a live region that exists before the text and the switch keeps the server value', () => {
    const { rerender } = render(<ComingSoonDialog {...comingSoonProps()} />);
    const region = screen.getByRole('status');
    expect(region).toBeEmptyDOMElement();
    rerender(<ComingSoonDialog {...comingSoonProps({ interestStatus: 'error', interested: true })} />);
    expect(screen.getByRole('status')).toBe(region);
    expect(region).toHaveTextContent('Could not save. Try again.');
    expect(screen.getByRole('switch')).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('switch')).not.toBeDisabled();
  });

  it('loadError: the switch is disabled with no value word, the load text is in the live region, never the save text', () => {
    render(<ComingSoonDialog {...comingSoonProps({ interestStatus: 'loadError', interested: true })} />);
    const toggle = screen.getByRole('switch');
    expect(toggle).toBeDisabled();
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    expect(screen.queryByText('On')).not.toBeInTheDocument();
    expect(screen.queryByText('Off')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Could not load your choice. Close this and try again.');
    expect(screen.queryByText('Could not save. Try again.')).not.toBeInTheDocument();
  });

  it('the error text carries its dark-theme colour, Close is 44 px, and the box caps its height and scrolls inside itself', () => {
    render(<ComingSoonDialog {...comingSoonProps({ interestStatus: 'error' })} />);
    expect(screen.getByRole('status').className).toContain('text-destructive');
    expect(screen.getByRole('status').className).toContain('dark:text-red-400');
    expect(screen.getByRole('button', { name: 'Close' }).className).toContain('min-h-11');
    const dialog = screen.getByRole('dialog');
    for (const cls of ['max-h-[calc(100dvh-2rem)]', 'overflow-y-auto', 'break-words']) expect(dialog.className).toContain(cls);
  });

  it('focus returns to the switch when a save that started from it ends (a disabled button drops focus in the browser)', async () => {
    const user = userEvent.setup();
    // What Chrome does when the focused button becomes disabled: focus goes to the body without an event.
    let dropped = false;
    const realActive = Object.getOwnPropertyDescriptor(Document.prototype, 'activeElement')!;
    Object.defineProperty(document, 'activeElement', { configurable: true, get: () => (dropped ? document.body : realActive.get!.call(document)) });
    // The test ends the save itself, after the `saving` render: a timer could land in the same batch and skip it.
    let finishSave = () => {};
    function Saving() {
      const [status, setStatus] = React.useState<'ready' | 'saving'>('ready');
      finishSave = () => setStatus('ready');
      return (
        <ComingSoonDialog
          {...comingSoonProps({ interestStatus: status })}
          onInterestedChange={() => {
            dropped = true;
            setStatus('saving');
          }}
        />
      );
    }
    try {
      render(<Saving />);
      const toggle = screen.getByRole('switch');
      const focus = vi.spyOn(toggle, 'focus');
      await vi.waitFor(() => expect(toggle).toHaveFocus());
      await user.keyboard(' ');
      await vi.waitFor(() => expect(toggle).toBeDisabled());
      focus.mockClear();
      act(() => finishSave());
      await vi.waitFor(() => expect(focus).toHaveBeenCalled());
      dropped = false;
    } finally {
      delete (document as unknown as { activeElement?: unknown }).activeElement;
    }
  });

  it('the On/Off word is hidden from assistive technology', () => {
    render(<ComingSoonDialog {...comingSoonProps({ interested: true })} />);
    expect(screen.getByText('On')).toHaveAttribute('aria-hidden', 'true');
  });

  it('uses the overlay-modal tier, a 44 px row and ph-no-capture', () => {
    render(<ComingSoonDialog {...comingSoonProps()} />);
    const dialog = screen.getByRole('dialog');
    expect(dialog.className).toContain(OVERLAY_MODAL_Z);
    expect(dialog.className).toContain('ph-no-capture');
    expect(screen.getByRole('switch').closest('div.min-h-11')).not.toBeNull();
  });

  it('the whole 44 px row height is a hit area: the label fills the row, the switch has a 44 px invisible target', async () => {
    const user = userEvent.setup();
    const onInterestedChange = vi.fn();
    render(<ComingSoonDialog {...comingSoonProps({ onInterestedChange })} />);
    const label = screen.getByText('Tell me when it is ready');
    expect(label.tagName).toBe('LABEL');
    for (const cls of ['min-h-11', 'flex-1']) expect(label.className).toContain(cls);
    // Arithmetic: an absolutely placed `::after` is measured from the PADDING box of the Switch, not the border box.
    // Switch = h-6 (24 px border box) with border-2 (2 px per side): padding box = 24 - 2 x 2 = 20 px.
    // Target = 20 + 2 x (inset in px) must be 44 px, so the inset is 12 px = Tailwind step 3 (`-inset-y-3`, 4 px per step).
    // The old `-inset-y-2.5` gave 20 + 2 x 10 = 40 px and must fail here.
    const toggleClass = screen.getByRole('switch').className.split(/\s+/);
    for (const cls of ['after:absolute', 'after:inset-x-0']) expect(toggleClass).toContain(cls);
    const heightStep = Number(/^h-(\d+(?:\.\d+)?)$/.exec(toggleClass.find((c) => /^h-\d/.test(c)) ?? '')?.[1]);
    const borderPx = Number(/^border-(\d+)$/.exec(toggleClass.find((c) => /^border-\d+$/.test(c)) ?? '')?.[1]);
    const insetStep = Number(/^after:-inset-y-(\d+(?:\.\d+)?)$/.exec(toggleClass.find((c) => c.startsWith('after:-inset-y-')) ?? '')?.[1]);
    expect([heightStep, borderPx, insetStep].every(Number.isFinite)).toBe(true);
    const paddingBoxPx = heightStep * 4 - 2 * borderPx;
    expect(paddingBoxPx).toBe(20);
    expect(paddingBoxPx + 2 * insetStep * 4).toBe(44);
    await user.click(label);
    expect(onInterestedChange).toHaveBeenCalledExactlyOnceWith(true);
  });

  it('the title and description name the dialog', () => {
    render(<ComingSoonDialog {...comingSoonProps()} />);
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAccessibleName('More filters are coming soon');
    expect(dialog).toHaveAccessibleDescription('You will be able to save more filters.');
  });

  it('Close and Escape call onOpenChange(false); focus goes into the dialog and back to the opener', async () => {
    const user = userEvent.setup();
    const spy = vi.fn();
    render(<ComingSoonHarness onOpenChangeSpy={spy} />);
    const opener = screen.getByRole('button', { name: 'Open popup' });
    await user.click(opener);
    const dialog = await screen.findByRole('dialog');
    await vi.waitFor(() => expect(dialog).toContainElement(document.activeElement as HTMLElement));
    await user.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(spy).toHaveBeenLastCalledWith(false);
    expect(opener).toHaveFocus();
    await user.click(opener);
    await screen.findByRole('dialog');
    await user.keyboard('{Escape}');
    expect(spy).toHaveBeenCalledTimes(2);
    expect(opener).toHaveFocus();
  });

  it('an overlay click closes it', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(<ComingSoonDialog {...comingSoonProps({ onOpenChange })} />);
    await user.click(document.body.querySelector('.bg-black') as HTMLElement);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('when the opener is gone at close, focus goes to the main landmark', async () => {
    const user = userEvent.setup();
    function Gone() {
      const [open, setOpen] = React.useState(false);
      const [shown, setShown] = React.useState(true);
      return (
        <main data-testid="main">
          {shown && <button type="button" onClick={() => setOpen(true)}>Opener</button>}
          <ComingSoonDialog
            {...comingSoonProps()}
            open={open}
            onOpenChange={(next) => { setOpen(next); if (!next) setShown(false); }}
          />
        </main>
      );
    }
    render(<Gone />);
    await user.click(screen.getByRole('button', { name: 'Opener' }));
    await screen.findByRole('dialog');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Opener' })).not.toBeInTheDocument();
    expect(screen.getByTestId('main')).toHaveFocus();
  });

  it('a body-focused opener (Safari and Firefox on macOS do not focus a clicked button) sends focus to main, and main is not left focusable', async () => {
    const user = userEvent.setup();
    function Body() {
      const [open, setOpen] = React.useState(false);
      return (
        <main data-testid="main">
          <button type="button" onClick={() => { (document.activeElement as HTMLElement).blur(); setOpen(true); }}>Opener</button>
          <button type="button">Other</button>
          <ComingSoonDialog {...comingSoonProps()} open={open} onOpenChange={setOpen} />
        </main>
      );
    }
    render(<Body />);
    const main = screen.getByTestId('main');
    await user.click(screen.getByRole('button', { name: 'Opener' }));
    await screen.findByRole('dialog');
    expect(document.activeElement).not.toBe(document.body);
    await user.keyboard('{Escape}');
    expect(main).toHaveFocus();
    expect(main).toHaveAttribute('tabindex', '-1');
    await user.click(screen.getByRole('button', { name: 'Other' }));
    expect(main).not.toHaveAttribute('tabindex');
  });

  it('a `tabindex` the page set on main itself is kept', async () => {
    const user = userEvent.setup();
    function Own() {
      const [open, setOpen] = React.useState(true);
      return (
        <main data-testid="main" tabIndex={0}>
          <button type="button">Other</button>
          <ComingSoonDialog {...comingSoonProps()} open={open} onOpenChange={setOpen} />
        </main>
      );
    }
    render(<Own />);
    await screen.findByRole('dialog');
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Other' }));
    expect(screen.getByTestId('main')).toHaveAttribute('tabindex', '0');
  });

  it('focus goes back to `returnFocusTo` (the element asked from before a sign-in), not to what had focus when it opened', async () => {
    const user = userEvent.setup();
    function Wrapper() {
      const [open, setOpen] = React.useState(false);
      const target = React.useRef<HTMLButtonElement | null>(null);
      return (
        <div>
          <button type="button" ref={target}>Real opener</button>
          <button type="button" onClick={() => setOpen(true)}>Other</button>
          <ComingSoonDialog {...comingSoonProps()} open={open} onOpenChange={setOpen} returnFocusTo={target} />
        </div>
      );
    }
    render(<Wrapper />);
    await user.click(screen.getByRole('button', { name: 'Other' }));
    await screen.findByRole('dialog');
    await user.keyboard('{Escape}');
    expect(screen.getByRole('button', { name: 'Real opener' })).toHaveFocus();
  });

  it('honours prefers-reduced-motion on the switch', () => {
    render(<ComingSoonDialog {...comingSoonProps()} />);
    expect(screen.getByRole('switch').className).toContain('motion-reduce:transition-none');
  });
});
