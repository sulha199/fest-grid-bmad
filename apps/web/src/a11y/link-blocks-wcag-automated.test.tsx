/// <reference types="@testing-library/jest-dom" />
/**
 * Automated WCAG 2.2 A/AA ratchet (axe-core, jsdom) for the "Link blocks" tab of Moderator Tools (Story 12.4a): the idle form, the form with
 * inline errors, the list with a host, an event link and an option entry, the empty state, the skeleton, the load error and the open confirm
 * dialog, EN and ID. No rule is switched off beyond what `axe-helper` documents; contrast is covered by `token-contrast.test.ts` and the browser
 * axe run. A violation is a finding in the new code, never a loosened rule.
 */
import React from 'react';
import { screen, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { describeViolations, wcagViolations } from './axe-helper';
import { MockResizeObserver, renderLinkBlocks, resetLinkBlocks } from './link-blocks-support';

vi.mock('../app/[locale]/moderator/tools/link-blocks-hooks', async () => (await import('./link-blocks-mock-state')).linkBlocksHooksMock());
vi.mock('@/features/auth/use-require-moderator', () => ({ useRequireModerator: () => ({ status: 'authorized' }) }));
vi.mock('@festgrid/analytics', () => ({ usePostHog: () => ({ capture: vi.fn() }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/generated/graphql', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/generated/graphql')>()),
  useMeQuery: () => ({ data: { me: { id: 'user-me' } } }),
}));
(globalThis as any).ResizeObserver = MockResizeObserver;

beforeEach(() => resetLinkBlocks());
afterEach(cleanup);

const expectClean = async (container: Element) => {
  const violations = await wcagViolations(container);
  expect(violations, '\n' + describeViolations(violations)).toEqual([]);
};

describe('Link blocks tab: axe (Story 12.4a)', () => {
  it.each(['en', 'id'] as const)('form and list with a host, an event link and an option entry, %s', async (locale) => {
    const { container } = renderLinkBlocks(locale);
    expect(screen.getAllByRole('button', { name: /^(Remove|Hapus) / })).toHaveLength(3);
    await expectClean(container);
  });

  it.each(['en', 'id'] as const)('the form with inline errors on both fields, %s', async (locale) => {
    const { container } = renderLinkBlocks(locale);
    await userEvent.setup().click(screen.getAllByRole('button', { name: /^(Add block|Tambah blokir)$/ })[0]);
    expect(await screen.findAllByText(/./, { selector: 'p[id$="-error"]' })).not.toHaveLength(0);
    await expectClean(container);
  });

  it('the link kind with its hint', async () => {
    const { container } = renderLinkBlocks('en');
    await userEvent.setup().click(screen.getByRole('radio', { name: 'One link' }));
    await expectClean(container);
  });

  it.each(['en', 'id'] as const)('empty state, %s', async (locale) => {
    resetLinkBlocks({ entries: [] });
    const { container } = renderLinkBlocks(locale);
    await expectClean(container);
  });

  it('skeleton while loading', async () => {
    resetLinkBlocks({ isLoading: true });
    const { container } = renderLinkBlocks('en');
    expect(screen.getByRole('status', { name: 'Loading blocks' })).toHaveAttribute('aria-busy', 'true');
    await expectClean(container);
  });

  it('load error with Retry', async () => {
    resetLinkBlocks({ error: new Error('x') });
    const { container } = renderLinkBlocks('en');
    await expectClean(container);
  });

  it('the 500-entry notice', async () => {
    resetLinkBlocks({ entries: Array.from({ length: 500 }, (_, i) => ({ id: `b${i}`, kind: 'HOST', host: `h${i}.blocked.example`, targetId: null, reason: 'r', createdByUserId: 'u', createdAt: '2026-12-20T10:00:00.000Z', deletedAt: null })) });
    const { container } = renderLinkBlocks('en');
    await expectClean(container);
  });

  it.each(['en', 'id'] as const)('the open confirm dialog, %s', async (locale) => {
    renderLinkBlocks(locale);
    await userEvent.setup().click(screen.getByRole('button', { name: /^(Remove block|Hapus blokir) blocked.example$/ }));
    const dialog = await screen.findByRole('alertdialog');
    await expectClean(dialog);
  });
});
