import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { RevealedNumberBlock } from './RevealedNumberBlock';
import { contactLabelsEn, FIXTURE_NUMBER } from '../../a11y/registration-contact-support';

afterEach(cleanup);

describe('RevealedNumberBlock', () => {
  it('shows Call and Copy on the call page (alwaysShowCall, fine pointer) and no Hide without onHide', () => {
    render(<RevealedNumberBlock phoneE164={FIXTURE_NUMBER} isCoarsePointer={false} alwaysShowCall labels={contactLabelsEn} />);
    expect(screen.getByRole('link', { name: 'Call' })).toHaveAttribute('href', `tel:${FIXTURE_NUMBER}`);
    expect(screen.getByRole('button', { name: 'Copy number' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Hide number' })).toBeNull();
  });

  it('puts ph-no-capture on the wrapper, the number, the Copy control and the Call anchor', () => {
    const { container } = render(<RevealedNumberBlock phoneE164={FIXTURE_NUMBER} isCoarsePointer={false} alwaysShowCall labels={contactLabelsEn} />);
    expect(container.querySelector('[data-revealed-number-block]')?.className).toContain('ph-no-capture');
    expect(screen.getByText(FIXTURE_NUMBER).className).toContain('ph-no-capture');
    expect(screen.getByRole('button', { name: 'Copy number' }).className).toContain('ph-no-capture');
    expect(screen.getByRole('link', { name: 'Call' }).className).toContain('ph-no-capture');
  });

  it('renders Hide only when onHide is given and calls it', () => {
    const onHide = vi.fn();
    render(<RevealedNumberBlock phoneE164={FIXTURE_NUMBER} isCoarsePointer onHide={onHide} labels={contactLabelsEn} />);
    screen.getByRole('button', { name: 'Hide number' }).click();
    expect(onHide).toHaveBeenCalledTimes(1);
  });

  it.each(['+0800000001', 'tel:+62800000001', '+62 800000001', '+6280000000123456'])('builds no anchor for %s', (value) => {
    const { container } = render(<RevealedNumberBlock phoneE164={value} isCoarsePointer alwaysShowCall labels={contactLabelsEn} />);
    expect(container.querySelector('a')).toBeNull();
  });
});

describe('RevealedNumberBlock (review round 2)', () => {
  it('shows the number left-to-right and isolated from the surrounding text direction', () => {
    render(<RevealedNumberBlock phoneE164={FIXTURE_NUMBER} isCoarsePointer={false} labels={contactLabelsEn} />);
    const number = screen.getByText(FIXTURE_NUMBER);
    expect(number.tagName).toBe('BDI');
    expect(number).toHaveAttribute('dir', 'ltr');
  });

  it('a second Copy press while the first clipboard call runs does not leave an orphaned timer that cuts the status short', async () => {
    vi.useFakeTimers();
    try {
      const resolvers: Array<() => void> = [];
      Object.assign(navigator, { clipboard: { writeText: vi.fn(() => new Promise<void>((r) => resolvers.push(r))) } });
      render(<RevealedNumberBlock phoneE164={FIXTURE_NUMBER} isCoarsePointer={false} labels={contactLabelsEn} />);
      const copy = screen.getByRole('button', { name: 'Copy number' });
      await act(async () => {
        copy.click();
        copy.click();
      });
      await act(async () => {
        resolvers[0]();
        await vi.advanceTimersByTimeAsync(2000);
        resolvers[1]();
        await vi.advanceTimersByTimeAsync(0);
      });
      expect(screen.getByRole('status')).toHaveTextContent(contactLabelsEn.copied);
      // 3 s after the SECOND answer (5 s after the first): the first timer would have fired at 4 s.
      await act(async () => {
        await vi.advanceTimersByTimeAsync(3000);
      });
      expect(screen.getByRole('status')).toHaveTextContent(contactLabelsEn.copied);
    } finally {
      vi.useRealTimers();
    }
  });
});
