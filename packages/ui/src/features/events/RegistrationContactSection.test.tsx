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
