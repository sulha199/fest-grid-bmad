/// <reference types="@testing-library/jest-dom" />
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { RegistrationOptionRow, RegistrationOptionRowSkeleton } from './RegistrationOptionRow';
import type { RegistrationOptionRowProps } from './RegistrationOptionRow.types';

afterEach(cleanup);

const base: RegistrationOptionRowProps = {
  optionId: 'ro_abc',
  title: 'Early bird',
  chip: { text: 'until 20 Jul', tone: 'open' },
  hostText: 'Opens daftar.contoh.id',
  caution: null,
  lowConfidence: null,
  closed: false,
  closedText: 'Registration closed',
  actionLabel: 'Register',
  linkOpensNewTabLabel: 'opens in a new tab',
};

function renderRow(over: Partial<RegistrationOptionRowProps> = {}) {
  return render(
    <ul>
      <RegistrationOptionRow {...base} {...over} />
    </ul>,
  );
}

describe('RegistrationOptionRow', () => {
  it('a low-confidence row draws the frame\'s dashed box: the mark at the start, the post link at the end, a sibling of the /go/ action', () => {
    const { container } = renderRow({ lowConfidence: { markText: 'Read from an image', postHref: 'https://posts.example/p/1', postLinkLabel: 'View original post' } });
    const box = container.querySelector('[data-registration-lowconf-box]')!;
    expect(box).toHaveClass('border-dashed', 'border-ink', 'bg-background', 'justify-between');
    expect(box).toHaveTextContent('Read from an image');
    const post = screen.getByRole('link', { name: 'View original post' });
    expect(box.contains(post)).toBe(true);
    expect(post).toHaveAttribute('href', 'https://posts.example/p/1');
    const action = container.querySelector('a[href^="/go/"]')!;
    expect(action.contains(post)).toBe(false);
    expect(post.contains(action)).toBe(false);
  });

  it('a low-confidence mark without a post address shows the box and no link', () => {
    const { container } = renderRow({ lowConfidence: { markText: 'Read from an image', postHref: null, postLinkLabel: 'View original post' } });
    expect(container.querySelector('[data-registration-lowconf-box]')).not.toBeNull();
    expect(screen.queryByRole('link', { name: 'View original post' })).toBeNull();
  });

  it('a long unbroken title wraps anywhere, so the sheet never scrolls sideways', () => {
    renderRow({ title: 'x'.repeat(120) });
    expect(screen.getByRole('heading', { level: 3 })).toHaveClass('min-w-0', '[overflow-wrap:anywhere]');
  });

  it('a plain row: title, chip, host line and one /go/ anchor that opens a new tab safely', () => {
    const { container } = renderRow();
    expect(screen.getByRole('heading', { level: 3, name: 'Early bird' })).toBeInTheDocument();
    expect(screen.getByText('until 20 Jul')).toBeInTheDocument();
    expect(screen.getByText('Opens daftar.contoh.id')).toBeInTheDocument();
    const links = container.querySelectorAll('a');
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute('href', '/go/ro_abc');
    expect(links[0]).toHaveAttribute('target', '_blank');
    expect(links[0]).toHaveAttribute('rel', 'noopener noreferrer');
    expect(links[0]).toHaveAccessibleName('Register Early bird Opens daftar.contoh.id opens in a new tab');
    expect(container.querySelector('[data-closed]')).toBeNull();
  });

  it('the accessible name starts with the visible text and differs per row', () => {
    const { rerender } = renderRow();
    const first = screen.getByRole('link').getAttribute('aria-label');
    rerender(
      <ul>
        <RegistrationOptionRow {...base} optionId="ro_def" title="Regular" />
      </ul>,
    );
    const second = screen.getByRole('link').getAttribute('aria-label');
    expect(first).not.toBe(second);
    expect(first!.startsWith('Register')).toBe(true);
    expect(screen.getByRole('link').textContent).toBe('Register');
  });

  it('a row with no host shows no host line and a name without it; no chip shows none', () => {
    const { container } = renderRow({ hostText: null, chip: null });
    expect(container.querySelector('svg.lucide-globe')).toBeNull();
    expect(screen.getByRole('link')).toHaveAccessibleName('Register Early bird opens in a new tab');
    expect(container.querySelector('[data-chip]')).toBeNull();
  });

  it('a shortener row shows the caution text with the host line, never colour alone', () => {
    renderRow({ caution: { kind: 'SHORTENER', label: 'Opens another page via bit.ly' }, hostText: 'Opens bit.ly' });
    expect(screen.getByText('Opens another page via bit.ly')).toBeInTheDocument();
    expect(screen.getByText('Opens bit.ly')).toBeInTheDocument();
  });

  it('a low-confidence row: the mark and the post link are a sibling of the action, never nested in it', () => {
    const { container } = renderRow({ lowConfidence: { markText: 'Read from an image, please check', postHref: 'https://example.test/p/1', postLinkLabel: 'View original post' } });
    expect(screen.getByText(/Read from an image/)).toBeInTheDocument();
    const links = Array.from(container.querySelectorAll('a'));
    expect(links).toHaveLength(2);
    const action = links.find((a) => a.getAttribute('href') === '/go/ro_abc')!;
    const post = links.find((a) => a !== action)!;
    expect(action.contains(post)).toBe(false);
    expect(post.contains(action)).toBe(false);
    expect(links.map((a) => a.getAttribute('href'))).toEqual(expect.arrayContaining(['/go/ro_abc']));
  });

  it('a closed row is dimmed from tokens, says it is closed, is never hidden and keeps its /go/ link', () => {
    const { container } = renderRow({ closed: true, chip: { text: 'Closed', tone: 'closed' }, actionLabel: 'Open link anyway' });
    const li = container.querySelector('li')!;
    expect(li).toHaveAttribute('data-closed', 'true');
    expect(li).toHaveClass('bg-muted', 'text-muted-foreground');
    expect(container.innerHTML).not.toMatch(/opacity-/);
    expect(screen.getByText('Registration closed')).toBeInTheDocument();
    expect(screen.getByText('Closed')).toBeInTheDocument();
    const link = screen.getByRole('link');
    expect(link).toHaveAttribute('href', '/go/ro_abc');
    expect(link.textContent).toBe('Open link anyway');
    expect(link.getAttribute('aria-label')!.startsWith('Open link anyway')).toBe(true);
  });

  it('the only href is a /go/ address (never an organizer address)', () => {
    const { container } = renderRow();
    for (const a of Array.from(container.querySelectorAll('a'))) expect(a.getAttribute('href')).toMatch(/^\/go\//);
  });

  it('text is never below 11 px for a badge and 12 px for other text', () => {
    const { container } = renderRow({ lowConfidence: { markText: 'm', postHref: null, postLinkLabel: 'l' }, caution: { kind: 'LINK_HUB', label: 'c' } });
    expect(container.innerHTML).not.toMatch(/text-\[(8|9|10)px\]/);
  });
});

describe('RegistrationOptionRowSkeleton', () => {
  it('has the same box classes as a row and is hidden from assistive technology', () => {
    const { container } = render(
      <ul>
        <RegistrationOptionRow {...base} />
        <RegistrationOptionRowSkeleton />
      </ul>,
    );
    const [row, skeleton] = Array.from(container.querySelectorAll('li'));
    const box = ['flex', 'min-w-0', 'flex-col', 'gap-2.5', 'rounded-lg', 'border-2', 'border-ink', 'p-3.5', 'shadow'];
    for (const c of box) {
      expect(row).toHaveClass(c);
      expect(skeleton).toHaveClass(c);
    }
    expect(skeleton).toHaveAttribute('aria-hidden', 'true');
    expect(skeleton.querySelector('.h-11')).not.toBeNull();
  });
});
