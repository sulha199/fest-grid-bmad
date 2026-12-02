import { afterEach, describe, it, expect } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { ReextractOptionList, type ReextractOptionListItem } from './ReextractOptionList';

const labels = { heading: 'Registration options found', host: (h: string) => `to ${h}`, lowConfidence: 'Low confidence' };
const full: ReextractOptionListItem = {
  typeLabel: 'Link',
  label: 'Register now',
  host: 'tickets.example.test',
  maskedPhone: '+62 8** **** 12',
  lowConfidence: true,
};
const typeOnly: ReextractOptionListItem = { typeLabel: 'File', label: null, host: null, maskedPhone: null, lowConfidence: false };

afterEach(cleanup);

describe('ReextractOptionList', () => {
  it('renders nothing for an empty list (no heading, no list)', () => {
    const { container } = render(<ReextractOptionList options={[]} labels={labels} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows type, label, host line, masked phone and the mark in that order', () => {
    render(<ReextractOptionList options={[full]} labels={labels} />);
    const text = screen.getByRole('listitem').textContent ?? '';
    const order = ['Link', 'Register now', 'to tickets.example.test', '+62 8** **** 12', 'Low confidence'].map((s) => text.indexOf(s));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it('names the list by its visible heading', () => {
    render(<ReextractOptionList options={[full]} labels={labels} />);
    expect(screen.getByRole('list', { name: 'Registration options found' })).toBeInTheDocument();
  });

  it('leaves out a null label, a null host and a null masked phone, each alone', () => {
    render(
      <ReextractOptionList
        options={[
          { ...full, label: null },
          { ...full, host: null },
          { ...full, maskedPhone: null },
        ]}
        labels={labels}
      />,
    );
    const [a, b, c] = screen.getAllByRole('listitem').map((li) => li.textContent ?? '');
    expect(a).not.toContain('Register now');
    expect(a).toContain('to tickets.example.test');
    expect(b).not.toContain('to ');
    expect(b).toContain('Register now');
    expect(c).not.toContain('+62');
    expect(c).toContain('Low confidence');
    for (const t of [a, b, c]) expect(t).not.toMatch(/unknown|no label/i);
  });

  it('accepts a row with only a type and shows no separator or mark', () => {
    render(<ReextractOptionList options={[typeOnly]} labels={labels} />);
    expect(screen.getByRole('listitem').textContent).toBe('File');
    expect(screen.queryByText('Low confidence')).toBeNull();
  });

  it('keeps the order of several rows', () => {
    render(<ReextractOptionList options={[typeOnly, full]} labels={labels} />);
    const items = screen.getAllByRole('listitem');
    expect(items[0]).toHaveTextContent('File');
    expect(items[1]).toHaveTextContent('Link');
  });

  it('never renders a link or an href', () => {
    const { container } = render(<ReextractOptionList options={[full, typeOnly]} labels={labels} />);
    expect(container.querySelector('a, [href]')).toBeNull();
  });

  it('shows a long host in full and lets it wrap (no truncation, no fixed width)', () => {
    const host = `${'long-subdomain-'.repeat(4)}tickets.example.test`;
    const { container } = render(<ReextractOptionList options={[{ ...typeOnly, host }]} labels={labels} />);
    const el = screen.getByText(`to ${host}`);
    expect(el.className).toContain('break-all');
    expect(container.innerHTML).not.toMatch(/truncate|text-ellipsis|[\s"]w-(\d|\[)/);
  });

  it('lets a long unbroken label and masked phone wrap, and keeps the list role and name', () => {
    const label = 'Registration'.repeat(12);
    render(<ReextractOptionList options={[{ ...typeOnly, label, maskedPhone: '+62 *** **** 1234' }]} labels={labels} />);
    expect(screen.getByText(label).className).toContain('break-words');
    expect(screen.getByText('+62 *** **** 1234').className).toContain('break-words');
    expect(screen.getByRole('list', { name: labels.heading })).toBeInTheDocument();
  });

  it('renders Indonesian-length strings without a fixed width', () => {
    const id = { heading: 'Opsi pendaftaran yang ditemukan', host: (h: string) => `ke ${h}`, lowConfidence: 'Keyakinan rendah' };
    const { container } = render(<ReextractOptionList options={[{ ...full, typeLabel: 'Tautan' }]} labels={id} />);
    expect(screen.getByText('Keyakinan rendah')).toBeInTheDocument();
    expect(container.innerHTML).not.toMatch(/[\s"]w-(\d|\[)|truncate/);
  });
});
