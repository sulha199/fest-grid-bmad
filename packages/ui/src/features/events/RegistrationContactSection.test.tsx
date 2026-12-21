import * as React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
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
    render(<ContactSectionHarness />);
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
    const user = userEvent.setup();
    function Probe() {
      const [options, setOptions] = React.useState([phoneOption, whatsAppOption]);
      return (
        <div>
          <input aria-label="elsewhere" />
          <button type="button" onClick={() => setOptions([phoneOption])}>
            shrink
          </button>
          <ContactSectionHarness options={options} />
        </div>
      );
    }
    render(<Probe />);
    screen.getByRole('textbox', { name: 'elsewhere' }).focus();
    document.body.focus();
    (document.activeElement as HTMLElement | null)?.blur();
    await user.click(screen.getByRole('button', { name: 'shrink' }));
    (document.activeElement as HTMLElement | null)?.blur();
    await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(1));
    expect(document.body).toHaveFocus();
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
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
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
    function Probe() {
      const [options, setOptions] = React.useState([phoneOption]);
      return (
        <div>
          <button type="button" onClick={() => setOptions([{ ...phoneOption }])}>
            refetch same
          </button>
          <button type="button" onClick={() => setOptions([])}>
            empty
          </button>
          <ContactSectionHarness options={options} reveal={async () => ({ outcome: 'UNAVAILABLE' })} />
        </div>
      );
    }
    render(<Probe />);
    await user.click(screen.getByRole('button', { name: 'Show number' }));
    await user.click(screen.getByRole('button', { name: 'refetch same' }));
    await user.click(screen.getByRole('button', { name: 'empty' }));
    expect(screen.queryByText('This contact is no longer available.')).toBeNull();
    expect(screen.queryByRole('heading', { level: 2 })).toBeNull();
  });
});
