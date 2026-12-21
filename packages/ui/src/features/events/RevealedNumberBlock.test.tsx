import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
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
