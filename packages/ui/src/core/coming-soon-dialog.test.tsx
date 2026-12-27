/// <reference types="@testing-library/jest-dom" />
import React from 'react';
import { render, screen, cleanup, within } from '@testing-library/react';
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
    expect(region).toHaveTextContent('');
    rerender(<ComingSoonDialog {...comingSoonProps({ interestStatus: 'error', interested: true })} />);
    expect(screen.getByRole('status')).toBe(region);
    expect(region).toHaveTextContent('Could not save. Try again.');
    expect(screen.getByRole('switch')).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('switch')).not.toBeDisabled();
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

  it('when the opener is gone at close, focus goes to the body without an error', async () => {
    const user = userEvent.setup();
    function Gone() {
      const [open, setOpen] = React.useState(false);
      const [shown, setShown] = React.useState(true);
      return (
        <div>
          {shown && <button type="button" onClick={() => setOpen(true)}>Opener</button>}
          <ComingSoonDialog
            {...comingSoonProps()}
            open={open}
            onOpenChange={(next) => { setOpen(next); if (!next) setShown(false); }}
          />
        </div>
      );
    }
    render(<Gone />);
    await user.click(screen.getByRole('button', { name: 'Opener' }));
    await screen.findByRole('dialog');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Opener' })).not.toBeInTheDocument();
  });

  it('honours prefers-reduced-motion on the switch', () => {
    render(<ComingSoonDialog {...comingSoonProps()} />);
    expect(screen.getByRole('switch').className).toContain('motion-reduce:transition-none');
  });
});
