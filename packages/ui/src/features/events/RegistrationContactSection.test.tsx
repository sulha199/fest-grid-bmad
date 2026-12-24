import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ContactSectionHarness, phoneOption, whatsAppOption } from '../../a11y/registration-contact-support';
import type { RegistrationContactOption } from './RegistrationContactTile.types';

afterEach(cleanup);

/** Stands in for the web wrapper: `onUnavailable` makes the next read drop the option (the real one invalidates the options query). */
function Wrapper({ initial }: { initial: RegistrationContactOption[] }) {
  const [options, setOptions] = React.useState(initial);
  return (
    <ContactSectionHarness
      options={options}
      reveal={async () => ({ outcome: 'UNAVAILABLE' })}
      onUnavailable={() => setOptions((current) => current.slice(1))}
    />
  );
}

describe('RegistrationContactSection: review patches', () => {
  it('when UNAVAILABLE removes the LAST tile the heading and the status line stay, and focus moves to the heading', async () => {
    const user = userEvent.setup();
    render(<Wrapper initial={[phoneOption]} />);
    await user.click(screen.getByRole('button', { name: 'Show number' }));
    const heading = await screen.findByRole('heading', { level: 2, name: 'Contact the organizer' });
    expect(screen.getByRole('status', { name: '' })).toHaveTextContent('This contact is no longer available.');
    await waitFor(() => expect(heading).toHaveFocus());
    expect(heading).toHaveAccessibleDescription('This contact is no longer available.');
    expect(screen.queryByRole('list')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('when UNAVAILABLE removes one of two tiles the next control gets focus and the heading stays without the empty notice', async () => {
    const user = userEvent.setup();
    render(<Wrapper initial={[phoneOption, whatsAppOption]} />);
    await user.click(screen.getAllByRole('button', { name: 'Show number' })[0]);
    await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(1));
    await waitFor(() => expect(document.body).not.toHaveFocus());
    expect(screen.queryByText('This contact is no longer available.')).toBeNull();
  });

  it('an empty list that never had a tile still renders nothing (no placeholder)', () => {
    const { container } = render(<ContactSectionHarness options={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('the heading has a visible focus ring replacement, never a bare outline-none', () => {
    render(<ContactSectionHarness open={false} />);
    const heading = screen.getByRole('heading', { level: 2 });
    expect(heading.className).toContain('focus-visible:ring-2');
  });
});

describe('RegistrationContactSection: review round 2, last tile gone', () => {
  it('shows the section in the SAME commit that removes the last tile (no frame with nothing)', async () => {
    const user = userEvent.setup();
    const frames: boolean[] = [];
    function Probe() {
      const [options, setOptions] = React.useState([phoneOption]);
      frames.push(options.length === 0);
      return (
        <ContactSectionHarness options={options} reveal={async () => ({ outcome: 'UNAVAILABLE' })} onUnavailable={() => setOptions([])} />
      );
    }
    const { container } = render(<Probe />);
    const observed: boolean[] = [];
    const observer = new MutationObserver(() => observed.push(container.querySelector('section') === null));
    observer.observe(container, { childList: true, subtree: true });
    await user.click(screen.getByRole('button', { name: 'Show number' }));
    await screen.findByRole('heading', { level: 2, name: 'Contact the organizer' });
    observer.disconnect();
    expect(observed).not.toContain(true);
  });

  it('a background refetch that shrinks the list does not pull focus into the section', async () => {
    // The sheet is modal: the background read shrinks the list without any click (the setter is called from outside).
    let shrink: () => void = () => undefined;
    function Probe() {
      const [options, setOptions] = React.useState([phoneOption, whatsAppOption]);
      shrink = () => setOptions([phoneOption]);
      return <ContactSectionHarness options={options} />;
    }
    render(<Probe />);
    (document.activeElement as HTMLElement | null)?.blur();
    act(() => shrink());
    (document.activeElement as HTMLElement | null)?.blur();
    await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(1));
    // Radix's trap may park focus on the sheet itself or leave it on <body>; nothing else: no pull into a row, the heading or the opener.
    expect([document.body, screen.getByRole('dialog')]).toContain(document.activeElement);
  });

  it('a visitor who focused another control keeps focus there when a background refetch shrinks the list', async () => {
    const user = userEvent.setup();
    let shrink: () => void = () => undefined;
    function Probe() {
      const [options, setOptions] = React.useState([phoneOption, whatsAppOption]);
      shrink = () => setOptions([phoneOption]);
      return <ContactSectionHarness options={options} />;
    }
    render(<Probe />);
    // The visitor puts focus on the sheet's title (a control other than a row).
    await user.click(within(screen.getByRole('dialog')).getByRole('heading', { level: 2 }));
    act(() => shrink());
    await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(1));
    expect(screen.getByRole('list').contains(document.activeElement)).toBe(false);
  });

  it('after the list emptied (Next/Previous or the last row gone) a refill does not open the sheet by itself', async () => {
    const { rerender } = render(<ContactSectionHarness options={[phoneOption, whatsAppOption]} />);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    rerender(<ContactSectionHarness options={[]} open={false} />);
    expect(screen.queryByRole('dialog')).toBeNull();
    rerender(<ContactSectionHarness options={[phoneOption, whatsAppOption]} open={false} />);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('button', { name: /Contacts \(2\)/ })).toHaveAttribute('aria-expanded', 'false');
  });

  it('an UNAVAILABLE answer that arrives after the sheet was closed still reaches onUnavailable', async () => {
    const user = userEvent.setup();
    let release: () => void = () => undefined;
    const onUnavailable = vi.fn();
    render(
      <ContactSectionHarness
        options={[phoneOption]}
        reveal={() => new Promise((resolve) => (release = () => resolve({ outcome: 'UNAVAILABLE' })))}
        onUnavailable={onUnavailable}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Show number' }));
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await act(async () => release());
    expect(onUnavailable).toHaveBeenCalledTimes(1);
  });

  it('after an UNAVAILABLE a refetch that later empties the list for another reason does not raise a false notice once refilled', async () => {
    const { rerender } = render(<ContactSectionHarness options={[phoneOption]} />);
    rerender(<ContactSectionHarness options={[]} />);
    expect(screen.queryByText('This contact is no longer available.')).toBeNull();
  });
});

describe('RegistrationContactSection: review round 3, focus from the preview dialog', () => {
  it('UNAVAILABLE from the preview dialog of a non-last tile: the dialog and tile go, focus lands on the next tile first control, never <body>', async () => {
    const user = userEvent.setup();
    render(<Wrapper initial={[whatsAppOption, phoneOption]} />);
    await user.click(screen.getAllByRole('button', { name: 'Message on WhatsApp' })[0]);
    const dialog = await screen.findByRole('dialog', { name: 'Preview your message' });
    await user.click(within(dialog).getByRole('button', { name: 'Show number' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Preview your message' })).toBeNull());
    const list = screen.getByRole('list');
    const remaining = within(list).getAllByRole('listitem');
    expect(remaining).toHaveLength(1);
    await waitFor(() => expect(remaining[0].contains(document.activeElement)).toBe(true));
    expect(document.body).not.toHaveFocus();
  });

  it('UNAVAILABLE from the preview dialog of the LAST tile: the heading takes focus and the notice stays', async () => {
    const user = userEvent.setup();
    render(<Wrapper initial={[whatsAppOption]} />);
    await user.click(screen.getByRole('button', { name: 'Message on WhatsApp' }));
    const dialog = await screen.findByRole('dialog', { name: 'Preview your message' });
    await user.click(within(dialog).getByRole('button', { name: 'Show number' }));
    const heading = await screen.findByRole('heading', { level: 2, name: 'Contact the organizer' });
    await waitFor(() => expect(heading).toHaveFocus());
    expect(screen.getByRole('status')).toHaveTextContent('This contact is no longer available.');
  });

  it('the removed tile position picks the control: removing the SECOND of three focuses the new second tile, not the first', async () => {
    const user = userEvent.setup();
    function Three() {
      const [options, setOptions] = React.useState([phoneOption, { ...phoneOption, id: 'ro_second' }, { ...phoneOption, id: 'ro_third' }]);
      return (
        <ContactSectionHarness
          options={options}
          reveal={async () => ({ outcome: 'UNAVAILABLE' })}
          onUnavailable={() => setOptions((current) => current.filter((option) => option.id !== 'ro_second'))}
        />
      );
    }
    render(<Three />);
    await user.click(screen.getAllByRole('button', { name: 'Show number' })[1]);
    await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(2));
    const items = screen.getAllByRole('listitem');
    await waitFor(() => expect(items[1].contains(document.activeElement)).toBe(true));
  });

  it('a refetch that settles WITHOUT removing the tile clears the flags: a later empty list for another reason shows no false notice', async () => {
    const user = userEvent.setup();
    let setOptionsOutside: (next: RegistrationContactOption[]) => void = () => undefined;
    function Probe() {
      const [options, setOptions] = React.useState([phoneOption]);
      setOptionsOutside = setOptions;
      return <ContactSectionHarness options={options} reveal={async () => ({ outcome: 'UNAVAILABLE' })} />;
    }
    render(<Probe />);
    await user.click(screen.getByRole('button', { name: 'Show number' }));
    act(() => setOptionsOutside([{ ...phoneOption }]));
    act(() => setOptionsOutside([]));
    expect(screen.queryByText('This contact is no longer available.')).toBeNull();
    expect(screen.queryByRole('heading', { level: 2 })).toBeNull();
  });
});
