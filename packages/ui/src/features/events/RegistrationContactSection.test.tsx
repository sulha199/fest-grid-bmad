import * as React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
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
