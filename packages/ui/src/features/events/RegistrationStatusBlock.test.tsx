import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { RegistrationStatusBlock } from './RegistrationStatusBlock';

describe('RegistrationStatusBlock', () => {
  afterEach(cleanup);

  it('renders nothing visible but the host when there is no status, caution or mark', () => {
    const { container } = render(<RegistrationStatusBlock variant="bar" status={null} hostText={null} caution={null} lowConfidence={null} />);
    expect(container.textContent).toBe('');
  });

  it('caption hides below 360 px on the bar only; it is plain text, never a live region', () => {
    const { container } = render(
      <RegistrationStatusBlock variant="bar" status={{ caption: 'Registration status', text: 'Open' }} hostText="Opens a.example" caution={null} lowConfidence={null} />,
    );
    expect(screen.getByText('Registration status').className).toContain('max-[359px]:hidden');
    expect(container.querySelector('[aria-live],[role=status],[role=alert]')).toBeNull();
    cleanup();
    render(<RegistrationStatusBlock variant="aside" status={{ caption: 'Registration status', text: 'Open' }} hostText={null} caution={null} lowConfidence={null} />);
    expect(screen.getByText('Registration status').className).not.toContain('max-[359px]:hidden');
  });

  it('text is never below 12 px (no text-[10px] or text-[11px])', () => {
    const { container } = render(
      <RegistrationStatusBlock
        variant="bar"
        status={{ caption: 'C', text: 'T' }}
        hostText={null}
        caution={{ kind: 'LINK_HUB', label: 'Opens another page via hub.example' }}
        lowConfidence={{ markText: 'M', postHref: 'https://posts.example/p', postLinkLabel: 'L' }}
      />,
    );
    expect(container.innerHTML).not.toMatch(/text-\[(?:9|10|11)px\]/);
  });

  it('a caution on the bar uses the on-bar tone', () => {
    const { container } = render(
      <RegistrationStatusBlock variant="bar" status={null} hostText="x" caution={{ kind: 'SHORTENER', label: 'Opens another page via s.example' }} lowConfidence={null} />,
    );
    expect(container.querySelector('[data-destination-kind="SHORTENER"]')?.className).toContain('text-cta-bar-foreground');
    cleanup();
    const aside = render(
      <RegistrationStatusBlock variant="aside" status={null} hostText="x" caution={{ kind: 'SHORTENER', label: 'Opens another page via s.example' }} lowConfidence={null} />,
    );
    expect(aside.container.querySelector('[data-destination-kind="SHORTENER"]')?.className).toContain('text-muted-foreground');
  });
});
