import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  ContactSectionHarness,
  FIXTURE_MESSAGE,
  FIXTURE_NUMBER,
  contactLabelsEn,
  contactLabelsId,
  phoneOption,
  whatsAppOption,
} from '../../a11y/registration-contact-support';
import { orderRegistrationContacts } from './RegistrationContactSection';
import type { RevealResult } from './RegistrationContactTile.types';

afterEach(cleanup);

// The contact sheet is a dialog too: the message preview is found by its own name.
const PREVIEW = 'Preview your message';

const deferred = () => {
  let resolve!: (r: RevealResult) => void;
  const promise = new Promise<RevealResult>((res) => (resolve = res));
  return { promise, resolve };
};

describe('RegistrationContactSection / Tile', () => {
  it('renders nothing for an empty list', () => {
    const { container } = render(<ContactSectionHarness options={[]} />);
    expect(container.querySelector('section')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('shows the mask and no number before the reveal (text, attributes, names)', () => {
    const { container } = render(<ContactSectionHarness />);
    expect(container.innerHTML).not.toContain(FIXTURE_NUMBER);
    expect(container.innerHTML).not.toContain('62800000001');
    expect(screen.getAllByText('+62 8** **** 01')[0]).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getAllByText('Number hidden').length).toBeGreaterThan(0);
    expect(screen.getByRole('heading', { level: 2, name: 'Contact the organizer' })).toBeInTheDocument();
  });

  it('names the rows by position, never by the descriptor label, and marks only a first registration contact as main', () => {
    const { rerender } = render(<ContactSectionHarness labels={contactLabelsId} options={[phoneOption, whatsAppOption]} />);
    // A registration contact goes first even when it is a phone; the second row is "Kontak 2".
    const rows = screen.getAllByRole('listitem');
    expect(within(rows[0]).getByRole('heading', { level: 3, name: 'Pendaftaran via telepon' })).toBeInTheDocument();
    expect(within(rows[0]).getByText('Utama')).toBeInTheDocument();
    expect(within(rows[1]).getByRole('heading', { level: 3, name: 'Kontak 2' })).toBeInTheDocument();
    expect(screen.getAllByText('Utama')).toHaveLength(1);
    rerender(<ContactSectionHarness labels={contactLabelsId} options={[{ ...phoneOption, label: 'Something else' }]} />);
    expect(screen.queryByText('Something else')).toBeNull();
    expect(screen.queryByText('Utama')).toBeNull();
    expect(screen.getByRole('heading', { level: 3, name: 'Kontak 1' })).toBeInTheDocument();
  });

  it('puts a registration contact first and WhatsApp before phone (pure order, input untouched)', () => {
    const contact = { ...whatsAppOption, id: 'c', label: 'Contact' };
    const regPhone = { ...phoneOption, id: 'rp' };
    const regWa = { ...whatsAppOption, id: 'rw', label: 'Register' };
    const input = [contact, regPhone, regWa, { ...phoneOption, id: 'p', label: null }];
    expect(orderRegistrationContacts(input).map((o) => o.id)).toEqual(['rw', 'rp', 'c', 'p']);
    expect(input.map((o) => o.id)).toEqual(['c', 'rp', 'rw', 'p']);
  });

  it('shows the trust line and the count in the sheet, and the sheet is not in the page before the button is pressed', async () => {
    const user = userEvent.setup();
    render(<ContactSectionHarness open={false} />);
    const button = screen.getByRole('button', { name: 'Contacts (2)' });
    expect(button).toHaveAttribute('aria-haspopup', 'dialog');
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Show number' })).toBeNull();
    await user.click(button);
    const sheet = await screen.findByRole('dialog', { name: 'Contact the organizer' });
    expect(within(sheet).getByText('2 contacts available')).toBeInTheDocument();
    expect(within(sheet).getByText(/Numbers come from the organizer's public post\. Removed from FestDaily at most 30 days after the event\./)).toBeInTheDocument();
    expect(button).toHaveAttribute('aria-expanded', 'true');
  });

  it('closing the sheet clears a revealed number (it lives only in the row state) and returns focus to the button', async () => {
    const user = userEvent.setup();
    render(<ContactSectionHarness open={false} options={[phoneOption]} />);
    const button = screen.getByRole('button', { name: 'Contacts (1)' });
    await user.click(button);
    await user.click(await screen.findByRole('button', { name: 'Show number' }));
    await screen.findByText(FIXTURE_NUMBER);
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.queryByText(FIXTURE_NUMBER)).toBeNull();
    expect(button).toHaveFocus();
    await user.click(button);
    expect(await screen.findByRole('button', { name: 'Show number' })).toBeInTheDocument();
    expect(screen.queryByText(FIXTURE_NUMBER)).toBeNull();
  });

  it('marks square-bracket placeholders in the preview and keeps the message text byte for byte', async () => {
    const user = userEvent.setup();
    const message = 'Hello, my name is [Name], we are [Count] people.';
    render(<ContactSectionHarness options={[{ ...whatsAppOption, whatsAppMessage: message }]} />);
    await user.click(screen.getByRole('button', { name: 'Message on WhatsApp' }));
    const dialog = await screen.findByRole('dialog', { name: PREVIEW });
    const marks = Array.from(dialog.querySelectorAll('[data-message-placeholder]')).map((m) => m.textContent);
    expect(marks).toEqual(['[Name]', '[Count]']);
    expect(within(dialog).getByText((_, el) => el?.tagName === 'P' && el.getAttribute('lang') === 'en')).toHaveTextContent(message);
    expect(within(dialog).getByRole('button', { name: 'Close' })).toBeInTheDocument();
  });

  it('reveals a phone number once per press, focuses the block, and calls onRevealed with the type only', async () => {
    const user = userEvent.setup();
    const reveal = vi.fn(async (): Promise<RevealResult> => ({ outcome: 'REVEALED', phoneE164: FIXTURE_NUMBER }));
    const onRevealed = vi.fn();
    render(<ContactSectionHarness options={[phoneOption]} reveal={reveal} onRevealed={onRevealed} />);
    const button = screen.getByRole('button', { name: 'Show number' });
    await user.dblClick(button);
    await waitFor(() => expect(screen.getByRole('group', { name: 'Phone number' })).toHaveFocus());
    expect(reveal).toHaveBeenCalledTimes(1);
    expect(reveal).toHaveBeenCalledWith(phoneOption.id);
    expect(onRevealed).toHaveBeenCalledTimes(1);
    expect(onRevealed).toHaveBeenCalledWith('PHONE');
    expect(screen.getByText(FIXTURE_NUMBER)).toBeInTheDocument();
  });

  it('ignores a second press while busy and marks the control aria-busy', async () => {
    const user = userEvent.setup();
    const d = deferred();
    const reveal = vi.fn(() => d.promise);
    render(<ContactSectionHarness options={[phoneOption]} reveal={reveal} />);
    const button = screen.getByRole('button', { name: 'Show number' });
    await user.click(button);
    await user.click(button);
    expect(button).toHaveAttribute('aria-busy', 'true');
    expect(reveal).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Loading number...')).toBeInTheDocument();
    d.resolve({ outcome: 'REVEALED', phoneE164: FIXTURE_NUMBER });
    await waitFor(() => expect(screen.getByText(FIXTURE_NUMBER)).toBeInTheDocument());
  });

  it('keeps the number only inside the ph-no-capture block', async () => {
    const user = userEvent.setup();
    const container = document.body;
    render(<ContactSectionHarness options={[phoneOption]} />);
    await user.click(screen.getByRole('button', { name: 'Show number' }));
    const group = await screen.findByRole('group', { name: 'Phone number' });
    expect(group.className).toContain('ph-no-capture');
    expect(screen.getByText(FIXTURE_NUMBER).className).toContain('ph-no-capture');
    const holders = Array.from(container.querySelectorAll('*')).filter((el) => el.children.length === 0 && el.textContent?.includes(FIXTURE_NUMBER));
    expect(holders).toHaveLength(1);
    expect(holders[0].closest('.ph-no-capture')).not.toBeNull();
    const attrs = Array.from(container.querySelectorAll('*')).flatMap((el) => Array.from(el.attributes).map((a) => a.value));
    expect(attrs.some((v) => v.includes('62800000001') && !v.startsWith('tel:'))).toBe(false);
  });

  it('offers Copy number on a fine pointer, writes the exact number and announces without it', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    render(<ContactSectionHarness options={[phoneOption]} />);
    await user.click(screen.getByRole('button', { name: 'Show number' }));
    await user.click(await screen.findByRole('button', { name: 'Copy number' }));
    expect(writeText).toHaveBeenCalledWith(FIXTURE_NUMBER);
    const status = await screen.findByText('Number copied');
    expect(status).toHaveAttribute('role', 'status');
    expect(status.textContent).not.toContain('628');
    expect(screen.queryByRole('link', { name: 'Call' })).toBeNull();
  });

  it('shows a failure line when the clipboard rejects, number stays selectable', async () => {
    const user = userEvent.setup();
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn(async () => Promise.reject(new Error('no'))) }, configurable: true });
    render(<ContactSectionHarness options={[phoneOption]} />);
    await user.click(screen.getByRole('button', { name: 'Show number' }));
    await user.click(await screen.findByRole('button', { name: 'Copy number' }));
    expect(await screen.findByText(contactLabelsEn.copyFailed)).toBeInTheDocument();
    expect(screen.getByText(FIXTURE_NUMBER).className).toContain('select-all');
  });

  it('offers Call (a tel: anchor, only after the reveal) and no Copy on a coarse pointer', async () => {
    const user = userEvent.setup();
    const { container } = render(<ContactSectionHarness options={[phoneOption]} isCoarsePointer />);
    expect(container.querySelector('a[href^="tel:"]')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Show number' }));
    const call = await screen.findByRole('link', { name: 'Call' });
    expect(call).toHaveAttribute('href', `tel:${FIXTURE_NUMBER}`);
    expect(screen.queryByRole('button', { name: 'Copy number' })).toBeNull();
  });

  it('builds no tel: anchor for a malformed number', async () => {
    const user = userEvent.setup();
    const { container } = render(
      <ContactSectionHarness options={[phoneOption]} isCoarsePointer reveal={async () => ({ outcome: 'REVEALED', phoneE164: 'javascript:alert(1)' })} />
    );
    await user.click(screen.getByRole('button', { name: 'Show number' }));
    await screen.findByRole('alert');
    expect(container.querySelector('a')).toBeNull();
  });

  it('Hide clears the number and returns focus to the control that revealed it', async () => {
    const user = userEvent.setup();
    const { container } = render(<ContactSectionHarness options={[phoneOption]} />);
    await user.click(screen.getByRole('button', { name: 'Show number' }));
    await user.click(await screen.findByRole('button', { name: 'Hide number' }));
    expect(container.innerHTML).not.toContain('62800000001');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Show number' })).toHaveFocus());
  });

  it('removes the number from the DOM on unmount', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<ContactSectionHarness options={[phoneOption]} />);
    await user.click(screen.getByRole('button', { name: 'Show number' }));
    await screen.findByText(FIXTURE_NUMBER);
    unmount();
    expect(document.body.innerHTML).not.toContain('62800000001');
  });

  it('RATE_LIMITED: a status line, with a static wait when seconds are given, and the control stays usable', async () => {
    const user = userEvent.setup();
    const reveal = vi.fn(async (): Promise<RevealResult> => ({ outcome: 'RATE_LIMITED', retryAfterSeconds: 42 }));
    render(<ContactSectionHarness options={[phoneOption]} reveal={reveal} />);
    await user.click(screen.getByRole('button', { name: 'Show number' }));
    const line = await screen.findByText('Too many requests. Please try again in 42 seconds.');
    expect(line).toHaveAttribute('role', 'status');
    expect(screen.queryByRole('alert')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Show number' }));
    expect(reveal).toHaveBeenCalledTimes(2);
  });

  it('RATE_LIMITED with an unknown wait shows the generic line', async () => {
    const user = userEvent.setup();
    render(<ContactSectionHarness options={[phoneOption]} reveal={async () => ({ outcome: 'RATE_LIMITED', retryAfterSeconds: null })} />);
    await user.click(screen.getByRole('button', { name: 'Show number' }));
    expect(await screen.findByText(contactLabelsEn.rateLimited)).toBeInTheDocument();
  });

  it('UNAVAILABLE: shows the line and calls onUnavailable', async () => {
    const user = userEvent.setup();
    const onUnavailable = vi.fn();
    render(<ContactSectionHarness options={[phoneOption]} reveal={async () => ({ outcome: 'UNAVAILABLE' })} onUnavailable={onUnavailable} />);
    await user.click(screen.getByRole('button', { name: 'Show number' }));
    expect(await screen.findByText(contactLabelsEn.unavailable)).toBeInTheDocument();
    expect(onUnavailable).toHaveBeenCalledTimes(1);
  });

  it('ERROR: an alert line and a Try again control that sends one more request', async () => {
    const user = userEvent.setup();
    const reveal = vi
      .fn<(id: string) => Promise<RevealResult>>()
      .mockResolvedValueOnce({ outcome: 'ERROR' })
      .mockResolvedValueOnce({ outcome: 'REVEALED', phoneE164: FIXTURE_NUMBER });
    render(<ContactSectionHarness options={[phoneOption]} reveal={reveal} />);
    await user.click(screen.getByRole('button', { name: 'Show number' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(contactLabelsEn.revealError);
    const retry = screen.getByRole('button', { name: 'Try again' });
    await waitFor(() => expect(retry).toHaveFocus());
    await user.click(retry);
    expect(await screen.findByText(FIXTURE_NUMBER)).toBeInTheDocument();
    expect(reveal).toHaveBeenCalledTimes(2);
  });

  it('a rejecting reveal is read as ERROR', async () => {
    const user = userEvent.setup();
    render(<ContactSectionHarness options={[phoneOption]} reveal={() => Promise.reject(new Error('boom'))} />);
    await user.click(screen.getByRole('button', { name: 'Show number' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });

  describe('WhatsApp', () => {
    it('opens the preview with the message byte for byte and a plain /go/ anchor', async () => {
      const user = userEvent.setup();
      render(<ContactSectionHarness options={[whatsAppOption]} />);
      const trigger = screen.getByRole('button', { name: 'Message on WhatsApp' });
      await user.click(trigger);
      const dialog = await screen.findByRole('dialog', { name: 'Preview your message' });
      expect(within(dialog).getByText(FIXTURE_MESSAGE)).toBeInTheDocument();
      expect(within(dialog).getByText(FIXTURE_MESSAGE)).toHaveAttribute('lang', 'en');
      const open = within(dialog).getByRole('link', { name: /Open WhatsApp/ });
      expect(open).toHaveAttribute('href', `/go/${whatsAppOption.id}?lang=en`);
      expect(open).toHaveAttribute('target', '_blank');
      expect(open).toHaveAttribute('rel', 'noopener noreferrer');
      expect(open.getAttribute('href')).not.toMatch(/wa\.me|text=/);
    });

    it('Cancel and Escape close the dialog and return focus to the trigger; Open WhatsApp closes it', async () => {
      const user = userEvent.setup();
      render(<ContactSectionHarness options={[whatsAppOption]} />);
      const trigger = screen.getByRole('button', { name: 'Message on WhatsApp' });
      await user.click(trigger);
      await user.click(await screen.findByRole('button', { name: 'Cancel' }));
      await waitFor(() => expect(trigger).toHaveFocus());
      await user.click(trigger);
      await screen.findByRole('dialog', { name: PREVIEW });
      await user.keyboard('{Escape}');
      await waitFor(() => expect(screen.queryByRole('dialog', { name: PREVIEW })).toBeNull());
      expect(trigger).toHaveFocus();
      await user.click(trigger);
      const dialog = await screen.findByRole('dialog', { name: PREVIEW });
      dialog.querySelector('a')?.addEventListener('click', (e) => e.preventDefault());
      await user.click(within(dialog).getByRole('link', { name: /Open WhatsApp/ }));
      await waitFor(() => expect(screen.queryByRole('dialog', { name: PREVIEW })).toBeNull());
    });

    it('a secondary Show number exists on a fine pointer (tile and dialog), not on a coarse pointer', async () => {
      const user = userEvent.setup();
      const { unmount } = render(<ContactSectionHarness options={[whatsAppOption]} />);
      expect(screen.getByRole('button', { name: 'Show number' })).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Message on WhatsApp' }));
      const dialog = await screen.findByRole('dialog', { name: PREVIEW });
      await user.click(within(dialog).getByRole('button', { name: 'Show number' }));
      expect(await within(dialog).findByText(FIXTURE_NUMBER)).toBeInTheDocument();
      unmount();
      render(<ContactSectionHarness options={[whatsAppOption]} isCoarsePointer />);
      expect(screen.queryByRole('button', { name: 'Show number' })).toBeNull();
      await user.click(screen.getByRole('button', { name: 'Message on WhatsApp' }));
      const dialog2 = await screen.findByRole('dialog', { name: PREVIEW });
      expect(within(dialog2).queryByRole('button', { name: 'Show number' })).toBeNull();
    });

    it('shows the message in the Indonesian UI with lang id and the ?lang=id anchor', async () => {
      const user = userEvent.setup();
      render(
        <ContactSectionHarness
          options={[{ ...whatsAppOption, whatsAppMessage: 'Halo, saya ingin mendaftar untuk acara "Sample Night Market".' }]}
          labels={contactLabelsId}
          messageLang="id"
        />
      );
      await user.click(screen.getByRole('button', { name: 'Kirim pesan WhatsApp' }));
      const dialog = await screen.findByRole('dialog', { name: 'Pratinjau pesanmu' });
      expect(within(dialog).getByRole('link', { name: /Buka WhatsApp/ })).toHaveAttribute('href', `/go/${whatsAppOption.id}?lang=id`);
    });

    it('does not offer the preview when the message is missing', () => {
      render(<ContactSectionHarness options={[{ ...whatsAppOption, whatsAppMessage: null }]} />);
      expect(screen.queryByRole('button', { name: 'Message on WhatsApp' })).toBeNull();
    });
  });
});

// Story 12.10 part B, review round 1 patches (focus, scoping, no-message fallback, guards).
describe('RegistrationContactTile: review patches', () => {
  it('Show number is 13 px as a phone-only main action and in the preview dialog, 12 px only as the second action beside a primary', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<ContactSectionHarness options={[phoneOption]} />);
    expect(screen.getByRole('button', { name: 'Show number' }).className).toContain('text-[13px]');
    expect(screen.getByRole('button', { name: 'Show number' }).className).not.toContain('text-xs');
    unmount();
    render(<ContactSectionHarness options={[whatsAppOption]} />);
    const second = screen.getByRole('button', { name: 'Show number' });
    expect(second).toHaveAttribute('data-reveal-origin', 'secondary');
    expect(second.className).toContain('text-xs');
    expect(second.className).toContain('leading-normal');
    await user.click(screen.getByRole('button', { name: 'Message on WhatsApp' }));
    const inDialog = within(await screen.findByRole('dialog', { name: PREVIEW })).getByRole('button', { name: 'Show number' });
    expect(inDialog).toHaveAttribute('data-reveal-origin', 'dialog');
    expect(inDialog.className).toContain('text-[13px]');
    expect(inDialog.className).not.toContain('text-xs');
  });

  it('a harness started closed shows no sheet until a real click on "Contacts (N)" opens it', async () => {
    const user = userEvent.setup();
    render(<ContactSectionHarness open={false} options={[phoneOption]} />);
    expect(screen.queryByRole('dialog')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Contacts (1)' }));
    expect(await screen.findByRole('dialog', { name: 'Contact the organizer' })).toBeInTheDocument();
  });

  it('Escape on the preview closes the preview only: the contact sheet stays open and focus returns to the preview trigger', async () => {
    const user = userEvent.setup();
    render(<ContactSectionHarness options={[whatsAppOption]} />);
    const trigger = screen.getByRole('button', { name: 'Message on WhatsApp' });
    await user.click(trigger);
    await screen.findByRole('dialog', { name: PREVIEW });
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: PREVIEW })).toBeNull());
    expect(screen.getByRole('dialog', { name: 'Contact the organizer' })).toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('preview: Show number pressed, Tab to Close while the reveal is pending, the revealed number does not steal focus from Close', async () => {
    const user = userEvent.setup();
    let release: () => void = () => undefined;
    render(
      <ContactSectionHarness
        options={[whatsAppOption]}
        reveal={() => new Promise((resolve) => (release = () => resolve({ outcome: 'REVEALED', phoneE164: FIXTURE_NUMBER })))}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Message on WhatsApp' }));
    const dialog = await screen.findByRole('dialog', { name: PREVIEW });
    const close = within(dialog).getByRole('button', { name: 'Close' });
    expect(close).toHaveAttribute('data-dialog-initial-focus');
    const show = within(dialog).getByRole('button', { name: 'Show number' });
    show.focus();
    await user.keyboard('{Enter}');
    // Tab walks to Close while the answer is pending: the visitor's own move.
    for (let i = 0; i < 6 && document.activeElement !== close; i++) await user.tab();
    expect(close).toHaveFocus();
    await act(async () => release());
    await within(dialog).findByText(FIXTURE_NUMBER);
    expect(close).toHaveFocus();
    expect(within(dialog).getByRole('group', { name: 'Phone number' })).not.toHaveFocus();
  });

  it('a key press or a pointer press inside the preview clears the initial-focus marker of Close', async () => {
    const user = userEvent.setup();
    render(<ContactSectionHarness options={[whatsAppOption]} />);
    await user.click(screen.getByRole('button', { name: 'Message on WhatsApp' }));
    const dialog = await screen.findByRole('dialog', { name: PREVIEW });
    const close = within(dialog).getByRole('button', { name: 'Close' });
    expect(close).toHaveAttribute('data-dialog-initial-focus');
    await user.keyboard('{Tab}');
    expect(close).not.toHaveAttribute('data-dialog-initial-focus');
    cleanup();
    render(<ContactSectionHarness options={[whatsAppOption]} />);
    await user.click(screen.getByRole('button', { name: 'Message on WhatsApp' }));
    const dialog2 = await screen.findByRole('dialog', { name: PREVIEW });
    const close2 = within(dialog2).getByRole('button', { name: 'Close' });
    expect(close2).toHaveAttribute('data-dialog-initial-focus');
    await user.click(within(dialog2).getByText(/Hello, I would like/));
    expect(close2).not.toHaveAttribute('data-dialog-initial-focus');
  });

  it('Hide after the number was revealed in the dialog and the dialog was closed: focus goes to the secondary control, not <body>', async () => {
    const user = userEvent.setup();
    render(<ContactSectionHarness options={[whatsAppOption]} />);
    await user.click(screen.getByRole('button', { name: 'Message on WhatsApp' }));
    const dialog = await screen.findByRole('dialog', { name: 'Preview your message' });
    await user.click(within(dialog).getByRole('button', { name: 'Show number' }));
    await within(dialog).findByText(FIXTURE_NUMBER);
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: PREVIEW })).toBeNull());
    await user.click(await screen.findByRole('button', { name: 'Hide number' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Show number' })).toHaveFocus());
    expect(document.body).not.toHaveFocus();
  });

  it('Hide inside the dialog after revealing with the secondary control: focus goes to the dialog\'s own Show number', async () => {
    const user = userEvent.setup();
    render(<ContactSectionHarness options={[whatsAppOption]} />);
    await user.click(screen.getByRole('button', { name: 'Show number' }));
    await screen.findByText(FIXTURE_NUMBER);
    await user.click(screen.getByRole('button', { name: 'Message on WhatsApp' }));
    const dialog = await screen.findByRole('dialog', { name: 'Preview your message' });
    await user.click(await within(dialog).findByRole('button', { name: 'Hide number' }));
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Show number' })).toHaveFocus());
  });

  it('inside an ancestor role="dialog" (the event modal) the focus after a reveal in the preview dialog goes to the preview dialog\'s block', async () => {
    const user = userEvent.setup();
    render(
      <div role="dialog" aria-label="Event modal">
        <ContactSectionHarness options={[whatsAppOption]} />
      </div>
    );
    await user.click(screen.getByRole('button', { name: 'Message on WhatsApp' }));
    const preview = await screen.findByRole('dialog', { name: 'Preview your message' });
    await user.click(within(preview).getByRole('button', { name: 'Show number' }));
    const block = await within(preview).findByRole('group', { name: 'Phone number' });
    await waitFor(() => expect(block).toHaveFocus());
  });

  it('a WhatsApp option without a message offers the plain reveal on any pointer, so no tile is left without a control', async () => {
    const user = userEvent.setup();
    const noMessage = { ...whatsAppOption, whatsAppMessage: null };
    const { unmount } = render(<ContactSectionHarness options={[noMessage]} />);
    expect(screen.queryByRole('button', { name: 'Message on WhatsApp' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Show number' }));
    expect(await screen.findByText(FIXTURE_NUMBER)).toBeInTheDocument();
    unmount();
    render(<ContactSectionHarness options={[noMessage]} isCoarsePointer />);
    expect(screen.getByRole('button', { name: 'Show number' })).toBeInTheDocument();
  });

  it('an onRevealed that throws neither hides the number nor rejects', async () => {
    const user = userEvent.setup();
    const rejections: unknown[] = [];
    const onRejection = (event: PromiseRejectionEvent | Event) => rejections.push(event);
    window.addEventListener('unhandledrejection', onRejection);
    render(
      <ContactSectionHarness
        options={[phoneOption]}
        onRevealed={() => {
          throw new Error('analytics down');
        }}
      />
    );
    await user.click(screen.getByRole('button', { name: 'Show number' }));
    expect(await screen.findByText(FIXTURE_NUMBER)).toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 0));
    window.removeEventListener('unhandledrejection', onRejection);
    expect(rejections).toEqual([]);
  });

  it('a reveal that answers after the tile is gone shows nothing and calls onRevealed no more', async () => {
    const user = userEvent.setup();
    const pending = deferred();
    const onRevealed = vi.fn();
    const { unmount } = render(<ContactSectionHarness options={[phoneOption]} reveal={() => pending.promise} onRevealed={onRevealed} />);
    await user.click(screen.getByRole('button', { name: 'Show number' }));
    unmount();
    pending.resolve({ outcome: 'REVEALED', phoneE164: FIXTURE_NUMBER });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(onRevealed).not.toHaveBeenCalled();
    expect(document.body.innerHTML).not.toContain('62800000001');
  });
});

// Story 12.10 part B, review round 2, patch 5 (focus, where the control is rendered, pointer flip).
describe('RegistrationContactTile: review round 2 state holes', () => {
  it('does not steal focus when the visitor moved on while the reveal ran (REVEALED and ERROR)', async () => {
    const user = userEvent.setup();
    for (const outcome of [{ outcome: 'REVEALED', phoneE164: FIXTURE_NUMBER }, { outcome: 'ERROR' }] as RevealResult[]) {
      const d = deferred();
      const { unmount } = render(<ContactSectionHarness options={[phoneOption]} reveal={() => d.promise} />);
      await user.click(screen.getByRole('button', { name: 'Show number' }));
      // Inside the modal sheet the only other control is its close button: the visitor moved on to it while the reveal ran.
      const elsewhere = screen.getByRole('button', { name: 'Close' });
      elsewhere.focus();
      d.resolve(outcome);
      await waitFor(() => expect(screen.queryByRole('button', { name: 'Show number' }) === null || outcome.outcome === 'ERROR').toBe(true));
      await new Promise((r) => setTimeout(r, 20));
      expect(elsewhere).toHaveFocus();
      unmount();
    }
  });

  it('marks the dialog\'s own Show number busy when the dialog opened after a secondary press', async () => {
    const user = userEvent.setup();
    const d = deferred();
    render(<ContactSectionHarness options={[whatsAppOption]} reveal={() => d.promise} />);
    await user.click(screen.getByRole('button', { name: 'Show number' }));
    await user.click(screen.getByRole('button', { name: 'Message on WhatsApp' }));
    const dialog = await screen.findByRole('dialog', { name: 'Preview your message' });
    expect(within(dialog).getByRole('button', { name: 'Show number' })).toHaveAttribute('aria-busy', 'true');
    d.resolve({ outcome: 'REVEALED', phoneE164: FIXTURE_NUMBER });
    const block = await within(dialog).findByRole('group', { name: 'Phone number' });
    await waitFor(() => expect(block).toHaveFocus());
  });

  it('clears a held number when the pointer flips to coarse and the control that hosts it is gone', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<ContactSectionHarness options={[whatsAppOption]} />);
    await user.click(screen.getByRole('button', { name: 'Show number' }));
    await screen.findByText(FIXTURE_NUMBER);
    rerender(<ContactSectionHarness options={[whatsAppOption]} isCoarsePointer />);
    await waitFor(() => expect(screen.queryByText(FIXTURE_NUMBER)).toBeNull());
    rerender(<ContactSectionHarness options={[whatsAppOption]} />);
    expect(screen.queryByText(FIXTURE_NUMBER)).toBeNull();
  });
});

describe('RegistrationContactTile: review round 2, small items', () => {
  it('keeps ONE empty status region mounted before the press and fills that same node afterwards', async () => {
    const user = userEvent.setup();
    render(<ContactSectionHarness options={[phoneOption]} reveal={async () => ({ outcome: 'RATE_LIMITED', retryAfterSeconds: null })} />);
    const region = screen.getAllByRole('status').find((el) => el.textContent === '' && !el.className.includes('sr-only'));
    expect(region).toBeDefined();
    await user.click(screen.getByRole('button', { name: 'Show number' }));
    await waitFor(() => expect(region).toHaveTextContent(contactLabelsEn.rateLimited));
    expect(region?.isConnected).toBe(true);
  });

  it('a blank WhatsApp message offers no preview, only the plain reveal', () => {
    render(<ContactSectionHarness options={[{ ...whatsAppOption, whatsAppMessage: '   ' }]} />);
    expect(screen.queryByRole('button', { name: 'Message on WhatsApp' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Show number' })).toBeInTheDocument();
  });

  it('the preview dialog groups the message under its label with no aria-labelledby on the paragraph', async () => {
    const user = userEvent.setup();
    render(<ContactSectionHarness options={[whatsAppOption]} />);
    await user.click(screen.getByRole('button', { name: 'Message on WhatsApp' }));
    const dialog = await screen.findByRole('dialog', { name: 'Preview your message' });
    const paragraph = within(dialog).getByText(FIXTURE_MESSAGE);
    expect(paragraph.tagName).toBe('P');
    expect(paragraph).not.toHaveAttribute('aria-labelledby');
    expect(within(dialog).getByRole('group', { name: contactLabelsEn.previewMessageLabel })).toContainElement(paragraph);
  });
});
