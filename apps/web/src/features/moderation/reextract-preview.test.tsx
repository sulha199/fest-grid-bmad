import '@testing-library/jest-dom/vitest';
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import enMessages from '../../../locales/en.json';
import idMessages from '../../../locales/id.json';
import { ReextractionDedupTier, PostGroupingReason, RegistrationOptionType } from '@/generated/graphql';
import { ReextractPreviewResult } from './reextract-preview-result';
import type { ReextractionPreview } from './use-post-reextraction-preview';

vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...rest }: any) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const wrap = (ui: React.ReactElement) => (
  <NextIntlClientProvider locale="en" messages={enMessages as any}>
    {ui}
  </NextIntlClientProvider>
);

function makePreview(overrides: Partial<ReextractionPreview> = {}): ReextractionPreview {
  return {
    groupingReason: PostGroupingReason.SingleEvent,
    postStored: true,
    rescraped: false,
    imagesAvailable: 1,
    imagesSent: 1,
    applicable: false,
    applied: null,
    events: [
      {
        extractionOrdinal: 0,
        eventName: 'GembiRun Loka 2026',
        alreadyRepresentedBySlug: null,
        isStub: false,
        links: [{ url: 'http://www.gembirunloka.id', label: null }],
        registrationOptions: [],
        schedules: [{ title: 'Race day', startDate: '2026-11-08', endDate: null, isMain: true }],
        dedup: { tier: ReextractionDedupTier.Mid, score: 0.87, candidateSlug: 'ig_p_DeZE84tha0E', candidateName: 'GembiRun Loka 2026 (race day)' },
      },
    ],
    ...overrides,
  };
}

describe('ReextractPreviewResult (AD-40)', () => {
  afterEach(cleanup);

  it('shows the highlight, the highlight items and isDisplay of each schedule (Story 11.13 AC 20)', () => {
    const base = makePreview();
    const preview = makePreview({
      events: [
        {
          ...base.events[0],
          highlight: 'Pilihan (2): 5K, 10K',
          highlightItems: ['Pilihan (2): 5K, 10K', 'Diskon: 50%'],
          schedules: [
            { title: 'Race day', startDate: '2026-11-08', endDate: null, isMain: true, isDisplay: true },
            { title: 'Announcement', startDate: '2026-10-01', endDate: null, isMain: false, isDisplay: false },
          ],
        },
      ],
    });
    render(wrap(<ReextractPreviewResult preview={preview} />));
    expect(screen.getByTestId('reextract-preview-highlight')).toHaveTextContent('Pilihan (2): 5K, 10K');
    expect(screen.getByTestId('reextract-preview-highlight-items')).toHaveTextContent('Diskon: 50%');
    expect(screen.getByText(/Race day: 2026-11-08.*isDisplay: true/)).toBeInTheDocument();
    expect(screen.getByText(/Announcement: 2026-10-01.*isDisplay: false/)).toBeInTheDocument();
  });

  it('renders an older stored result without the new fields and shows no highlight block', () => {
    render(wrap(<ReextractPreviewResult preview={makePreview()} />));
    expect(screen.queryByTestId('reextract-preview-highlight')).not.toBeInTheDocument();
    expect(screen.queryByTestId('reextract-preview-highlight-items')).not.toBeInTheDocument();
    expect(screen.queryByText(/isDisplay/)).not.toBeInTheDocument();
  });

  describe('Apply (AD-40)', () => {
    const summary = {
      groupingReason: PostGroupingReason.Roundup,
      reused: [{ slug: 'ig_p_AAA', eventName: 'Kulon Progo Half Marathon', ordinal: 1 }],
      created: [{ slug: 'ig_p_AAA~2', eventName: 'Merapi Trail Run', ordinal: 2 }],
      linkedToExisting: [],
      queuedForReview: 1,
      skippedDeleted: 0,
      orphans: [{ slug: 'old-orphan', eventName: 'Left Alone Gala' }],
    };
    const applyState = (overrides: Record<string, unknown> = {}) =>
      ({ apply: vi.fn().mockResolvedValue(undefined), phase: 'idle', summary: null, errorMessage: null, retryable: true, ...overrides }) as any;

    it('offers Apply only when the server says the preview is applicable and an apply handler is given', () => {
      const { unmount } = render(wrap(<ReextractPreviewResult preview={makePreview({ applicable: true, groupingReason: PostGroupingReason.Roundup })} apply={applyState()} />));
      expect(screen.getByRole('button', { name: 'Apply as roundup' })).toBeInTheDocument();
      unmount();
      const { unmount: unmount2 } = render(wrap(<ReextractPreviewResult preview={makePreview({ applicable: false, groupingReason: PostGroupingReason.Roundup })} apply={applyState()} />));
      expect(screen.queryByRole('button', { name: 'Apply as roundup' })).not.toBeInTheDocument();
      unmount2();
      render(wrap(<ReextractPreviewResult preview={makePreview({ applicable: true, groupingReason: PostGroupingReason.Roundup })} />));
      expect(screen.queryByTestId('reextract-apply-panel')).not.toBeInTheDocument();
    });

    it('uses neutral wording, with no roundup claim, when the preview is not a roundup', () => {
      render(wrap(<ReextractPreviewResult preview={makePreview({ applicable: true, groupingReason: PostGroupingReason.SingleEvent })} apply={applyState()} />));
      expect(screen.getByRole('button', { name: 'Apply this preview' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Apply as roundup' })).not.toBeInTheDocument();
      expect(screen.getByTestId('reextract-apply-panel')).not.toHaveTextContent('roundup stubs');
    });

    it('tells the moderator truthfully what apply changes: nothing deleted, but stale schedules are removed', () => {
      render(wrap(<ReextractPreviewResult preview={makePreview({ applicable: true, groupingReason: PostGroupingReason.Roundup })} apply={applyState()} />));
      const panel = screen.getByTestId('reextract-apply-panel');
      expect(panel).toHaveTextContent('No event is deleted');
      expect(panel).toHaveTextContent('removed from a kept event unless someone\'s calendar uses it');
    });

    it('hides the button after a refusal no retry can fix (too old), keeping the message', () => {
      render(wrap(<ReextractPreviewResult preview={makePreview({ applicable: true, groupingReason: PostGroupingReason.Roundup })} apply={applyState({ phase: 'failed', retryable: false, errorMessage: 'This preview can no longer be applied.' })} />));
      expect(screen.getByRole('alert')).toHaveTextContent('can no longer be applied');
      expect(screen.queryByRole('button', { name: 'Apply as roundup' })).not.toBeInTheDocument();
    });

    it('lists an event once even when two lists of the summary name it', () => {
      const dup = { ...summary, linkedToExisting: [{ slug: 'ig_p_AAA', eventName: 'Kulon Progo Half Marathon' }] };
      render(wrap(<ReextractPreviewResult preview={makePreview({ applicable: false })} apply={applyState({ phase: 'done', summary: dup })} />));
      expect(screen.getAllByRole('link', { name: 'Kulon Progo Half Marathon' })).toHaveLength(1);
    });

    it('asks for confirmation first: cancel changes nothing, confirm applies once', async () => {
      const user = userEvent.setup();
      const state = applyState();
      render(wrap(<ReextractPreviewResult preview={makePreview({ applicable: true, groupingReason: PostGroupingReason.Roundup })} apply={state} />));

      await user.click(screen.getByRole('button', { name: 'Apply as roundup' }));
      expect(await screen.findByText('Apply this preview?')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Cancel' }));
      expect(state.apply).not.toHaveBeenCalled();

      await user.click(screen.getByRole('button', { name: 'Apply as roundup' }));
      await user.click(await screen.findByRole('button', { name: 'Apply' }));
      expect(state.apply).toHaveBeenCalledTimes(1);
    });

    it('shows what was applied, links the events, and lists the events it left alone', () => {
      render(wrap(<ReextractPreviewResult preview={makePreview({ applicable: false, groupingReason: PostGroupingReason.Roundup })} apply={applyState({ phase: 'done', summary })} />));
      const box = screen.getByTestId('reextract-apply-summary');
      expect(box).toHaveTextContent('1 existing event kept');
      expect(box).toHaveTextContent('1 new event created');
      expect(box).toHaveTextContent('1 possible duplicate queued for review');
      expect(screen.getByRole('link', { name: 'Kulon Progo Half Marathon' })).toHaveAttribute('href', '/events/ig_p_AAA');
      expect(screen.getByRole('link', { name: 'Merapi Trail Run' })).toHaveAttribute('href', '/events/ig_p_AAA~2');
      expect(screen.getByTestId('reextract-apply-orphans')).toHaveTextContent('Left Alone Gala');
      expect(screen.queryByRole('button', { name: 'Apply as roundup' })).not.toBeInTheDocument();
    });

    it('shows the failure and lets the moderator try again', () => {
      render(wrap(<ReextractPreviewResult preview={makePreview({ applicable: true, groupingReason: PostGroupingReason.Roundup })} apply={applyState({ phase: 'failed', errorMessage: 'This preview is too old to apply. Run the preview again.' })} />));
      expect(screen.getByRole('alert')).toHaveTextContent('too old to apply');
      expect(screen.getByRole('button', { name: 'Apply as roundup' })).toBeEnabled();
    });
  });

  it('draws the banner it is given where the old amber line was, and nothing of its own about images (Story 10.6a)', () => {
    const { unmount } = render(wrap(<ReextractPreviewResult preview={makePreview({ imagesAvailable: 6, imagesSent: 4 })} banner={<div data-testid="reextract-images-warning">banner</div>} />));
    const banner = screen.getByTestId('reextract-images-warning');
    expect(banner).toHaveTextContent('banner');
    // Same box position: after the grouping line, before the events.
    expect(screen.getByText(/Grouping: single event/).compareDocumentPosition(banner) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(banner.compareDocumentPosition(screen.getByText('GembiRun Loka 2026', { selector: 'span' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    unmount();
    render(wrap(<ReextractPreviewResult preview={makePreview({ imagesAvailable: 6, imagesSent: 4 })} />));
    expect(screen.queryByTestId('reextract-images-warning')).not.toBeInTheDocument();
    expect(screen.queryByText(/images were read/)).not.toBeInTheDocument();
  });

  it('shows grouping, the event, its dedup tier with score, and a link to the closest event', () => {
    render(wrap(<ReextractPreviewResult preview={makePreview()} />));
    expect(screen.getByText(/Grouping: single event/)).toBeInTheDocument();
    expect(screen.getByText('GembiRun Loka 2026', { selector: 'span' })).toBeInTheDocument();
    expect(screen.getByTestId('reextract-tier')).toHaveTextContent('Would queue for review 0.87');
    expect(screen.getByRole('link', { name: 'GembiRun Loka 2026 (race day)' })).toHaveAttribute('href', '/events/ig_p_DeZE84tha0E');
    expect(screen.getByText(/★ Race day: 2026-11-08/)).toBeInTheDocument();
    expect(screen.getByText(/Venue matching in this preview uses the location text only/)).toBeInTheDocument();
  });

  it('flags an item whose (post, ordinal) slot is already taken, and a stub', () => {
    const preview = makePreview();
    preview.events[0] = { ...preview.events[0], alreadyRepresentedBySlug: 'ig_p_Debx7_4FAhC', isStub: true };
    render(wrap(<ReextractPreviewResult preview={preview} />));
    expect(screen.getByRole('link', { name: 'ig_p_Debx7_4FAhC' })).toHaveAttribute('href', '/events/ig_p_Debx7_4FAhC');
    expect(screen.getByText('Stub')).toBeInTheDocument();
  });

  it('explains a post that is not an event, and an unstored/rescraped post', () => {
    render(wrap(<ReextractPreviewResult preview={makePreview({ events: [], postStored: false, rescraped: true })} />));
    expect(screen.getByText('The post was not recognized as describing an event.')).toBeInTheDocument();
    expect(screen.getByText(/caption re-fetched/)).toBeInTheDocument();
    expect(screen.getByText(/no account signal/)).toBeInTheDocument();
  });

  it('shows "no similar event" when no candidate passed', () => {
    const preview = makePreview();
    preview.events[0] = { ...preview.events[0], dedup: { tier: ReextractionDedupTier.None, score: null, candidateSlug: null, candidateName: null } };
    render(wrap(<ReextractPreviewResult preview={preview} />));
    expect(screen.getByTestId('reextract-tier')).toHaveTextContent('No similar event, new event');
    expect(screen.queryByText('Closest existing event:')).not.toBeInTheDocument();
  });
  describe('Registration options (Story 12.1a)', () => {
    type Option = ReextractionPreview['events'][number]['registrationOptions'][number];
    const option = (overrides: Partial<Option> = {}): Option => ({
      type: RegistrationOptionType.Link,
      label: 'Register now',
      destinationHost: 'tickets.example.test',
      maskedPhone: null,
      lowConfidence: false,
      ...overrides,
    });
    const previewWith = (options: Option[]) => {
      const base = makePreview();
      return makePreview({ events: [{ ...base.events[0], registrationOptions: options }] });
    };

    it('lists the option with the translated type, safe label, host line and low-confidence mark', () => {
      render(wrap(<ReextractPreviewResult preview={previewWith([option({ lowConfidence: true })])} />));
      const list = screen.getByRole('list', { name: 'Registration options found' });
      expect(list).toHaveTextContent('Link');
      expect(list).toHaveTextContent('Register now');
      expect(list).toHaveTextContent('to tickets.example.test');
      expect(list).toHaveTextContent('Low confidence');
    });

    it('shows nothing extra for an event without options', () => {
      render(wrap(<ReextractPreviewResult preview={previewWith([])} />));
      expect(screen.queryByText('Registration options found')).not.toBeInTheDocument();
      expect(screen.queryByRole('list', { name: 'Registration options found' })).not.toBeInTheDocument();
      expect(screen.getByTestId('reextract-preview-result')).toHaveTextContent('GembiRun Loka 2026');
    });

    it.each([
      ['a run of six digits', 'Call 081234567890'],
      ['a link-like token', 'www.tickets.example.test/join'],
    ])('does not render a label holding %s; the row keeps its type and host', (_name, label) => {
      render(wrap(<ReextractPreviewResult preview={previewWith([option({ label })])} />));
      const list = screen.getByRole('list', { name: 'Registration options found' });
      expect(list).not.toHaveTextContent(label);
      expect(list).not.toHaveTextContent('081234567890');
      expect(list).toHaveTextContent('Link');
      expect(list).toHaveTextContent('to tickets.example.test');
    });

    it('leaves a null label and a null host out without a placeholder', () => {
      render(wrap(<ReextractPreviewResult preview={previewWith([option({ label: null, destinationHost: null })])} />));
      const item = screen.getByRole('list', { name: 'Registration options found' }).querySelector('li')!;
      expect(item.textContent).toBe('Link');
    });

    it('renders the masked phone as served and no number of more than five digits anywhere', () => {
      render(wrap(<ReextractPreviewResult preview={previewWith([option({ type: RegistrationOptionType.Whatsapp, maskedPhone: '+62 8** **** 12' })])} />));
      const list = screen.getByRole('list', { name: 'Registration options found' });
      expect(list).toHaveTextContent('+62 8** **** 12');
      expect(screen.getByTestId('reextract-preview-result').textContent).not.toMatch(/\d{6,}/);
    });

    it('has no href in any option row, while the links line still prints the URL', () => {
      render(wrap(<ReextractPreviewResult preview={previewWith([option(), option({ label: null })])} />));
      const list = screen.getByRole('list', { name: 'Registration options found' });
      expect(list.querySelector('a, [href]')).toBeNull();
      expect(screen.getByTestId('reextract-preview-result')).toHaveTextContent('http://www.gembirunloka.id');
    });

    it('translates every option type', () => {
      render(
        wrap(
          <ReextractPreviewResult
            preview={previewWith([
              option({ type: RegistrationOptionType.Whatsapp }),
              option({ type: RegistrationOptionType.Phone }),
              option({ type: RegistrationOptionType.File }),
              option({ type: RegistrationOptionType.Contact }),
            ])}
          />,
        ),
      );
      const text = screen.getByRole('list', { name: 'Registration options found' }).textContent;
      for (const name of ['WhatsApp', 'Phone', 'File', 'Contact']) expect(text).toContain(name);
      expect(text).not.toMatch(/WHATSAPP|PHONE|CONTACT/);
    });

    it('renders the Indonesian strings for the id locale', () => {
      render(
        <NextIntlClientProvider locale="id" messages={idMessages as any}>
          <ReextractPreviewResult preview={previewWith([option({ lowConfidence: true })])} />
        </NextIntlClientProvider>,
      );
      const list = screen.getByRole('list', { name: 'Opsi pendaftaran yang ditemukan' });
      expect(list).toHaveTextContent('Tautan');
      expect(list).toHaveTextContent('ke tickets.example.test');
      expect(list).toHaveTextContent('Keyakinan rendah');
    });
  });
});
