import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { PullToRefreshIndicator } from './PullToRefreshIndicator';

const labels = { pullStart: 'Keep pulling to refresh', pullArmed: 'Release to refresh', pullCancelHint: 'Slide up to cancel', building: 'Building your list…' };

describe('PullToRefreshIndicator (Story 15.7 AC 7)', () => {
  afterEach(cleanup);

  it('is a polite live region and shows nothing while idle', () => {
    render(<PullToRefreshIndicator phase="idle" labels={labels} />);
    const status = screen.getByRole('status');
    expect(status).toHaveAttribute('aria-live', 'polite');
    expect(status).toBeEmptyDOMElement();
  });

  it('while pulling: the pull text, a progress bar and the card fill', () => {
    render(<PullToRefreshIndicator phase="pulling" progress={0.5} offsetPx={40} labels={labels} />);
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('Keep pulling to refresh');
    expect(status).not.toHaveTextContent('Slide up to cancel');
    expect(status.className).toContain('bg-card');
    expect(status.className).toContain('border-ink');
    expect(status.style.transform).toBe('translateY(40px)');
    expect(status.querySelector('[style*="width: 50%"]')).not.toBeNull();
  });

  it('armed: the release text with the cancel hint, brand fill', () => {
    render(<PullToRefreshIndicator phase="armed" progress={1} labels={labels} />);
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('Release to refresh');
    expect(status).toHaveTextContent('Slide up to cancel');
    expect(status.className).toContain('bg-brand');
  });

  it('building: the building text, brand fill, no progress bar and no offset', () => {
    render(<PullToRefreshIndicator phase="building" labels={labels} offsetPx={30} />);
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('Building your list…');
    expect(status.className).toContain('bg-brand');
    expect(status.style.transform).toBe('');
    expect(status.querySelector('[style*="width"]')).toBeNull();
  });

  it('every motion is motion-safe', () => {
    render(<PullToRefreshIndicator phase="pulling" labels={labels} />);
    const classes = screen.getByRole('status').className.split(' ');
    expect(classes.filter((c) => c.includes('transition') || c.includes('duration')).every((c) => c.startsWith('motion-safe:'))).toBe(true);
  });

  it('clamps the progress bar', () => {
    render(<PullToRefreshIndicator phase="pulling" progress={7} labels={labels} />);
    expect(screen.getByRole('status').querySelector('[style*="width: 100%"]')).not.toBeNull();
  });
});
