/// <reference types="@testing-library/jest-dom" />
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RegistrationSheet } from './RegistrationSheet';
import type { RegistrationOptionRowProps } from './RegistrationOptionRow.types';
import type { RegistrationSheetLabels } from './RegistrationSheet.types';

afterEach(cleanup);

const labels: RegistrationSheetLabels = {
  registrationSheetTitle: 'Choose registration',
  registrationSheetDescription: 'Pick the way to register.',
  registrationSheetClose: 'Close',
  registrationSheetLoadingLabel: 'Loading registration options',
};
const row = (id: string, title: string): RegistrationOptionRowProps => ({
  optionId: id,
  title,
  chip: null,
  hostText: 'Opens daftar.contoh.id',
  caution: null,
  lowConfidence: null,
  closed: false,
  closedText: 'Registration closed',
  actionLabel: 'Register',
  linkOpensNewTabLabel: 'opens in a new tab',
});

describe('RegistrationSheet', () => {
  it('renders nothing while closed', () => {
    render(<RegistrationSheet open={false} onOpenChange={() => {}} rows={[row('a', 'A')]} labels={labels} />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('open: a titled dialog with one list item and one /go/ link per option, in the given order', () => {
    render(<RegistrationSheet open onOpenChange={() => {}} rows={[row('ro_1', 'First'), row('ro_2', 'Second')]} labels={labels} />);
    const dialog = screen.getByRole('dialog', { name: 'Choose registration' });
    const items = within(dialog).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(within(items[0]).getByRole('heading', { name: 'First' })).toBeInTheDocument();
    const hrefs = within(dialog).getAllByRole('link').map((a) => a.getAttribute('href'));
    expect(hrefs).toEqual(['/go/ro_1', '/go/ro_2']);
  });

  it('loading: a status with a localized label and three skeleton rows of a row\'s size, no links', () => {
    render(<RegistrationSheet open loading onOpenChange={() => {}} rows={[]} labels={labels} />);
    const status = screen.getByRole('status', { name: 'Loading registration options' });
    expect(status).toHaveAttribute('aria-busy', 'true');
    expect(status.querySelectorAll('[data-registration-option-row-skeleton]')).toHaveLength(3);
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('loading: the caption of frame sheet-phone-states is drawn, hidden from assistive tech (the container carries the one spoken name)', () => {
    render(<RegistrationSheet open loading onOpenChange={() => {}} rows={[]} labels={labels} />);
    const status = screen.getByRole('status', { name: 'Loading registration options' });
    const caption = status.querySelector('p');
    expect(caption).toHaveTextContent('Loading registration options');
    expect(caption).toHaveAttribute('aria-hidden', 'true');
  });

  it('Escape asks to close', async () => {
    const onOpenChange = vi.fn();
    render(<RegistrationSheet open onOpenChange={onOpenChange} rows={[row('a', 'A')]} labels={labels} />);
    await userEvent.setup().keyboard('{Escape}');
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('Part B: the "from" price is the line under the title; no line without it', () => {
    const { rerender } = render(<RegistrationSheet open onOpenChange={() => {}} rows={[row('a', 'A')]} fromPriceText="From Rp50.000" labels={labels} />);
    const dialog = screen.getByRole('dialog', { name: 'Choose registration' });
    expect(within(dialog).getByText('From Rp50.000')).toBeInTheDocument();
    // The parity anchor of the sheet header (`registration-sheet-phone-prototype-parity.ts`) selects this marker.
    expect(within(dialog).getByText('From Rp50.000')).toHaveAttribute('data-from-price');
    for (const link of within(dialog).getAllByRole('link')) expect(link.textContent).not.toContain('Rp');
    rerender(<RegistrationSheet open onOpenChange={() => {}} rows={[row('a', 'A')]} labels={labels} />);
    expect(screen.queryByText(/From/)).toBeNull();
  });
});
