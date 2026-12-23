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

  // The form reports one problem at a time (the first: the destination, then the reason), so each error state is its own case.
  it.each(['en', 'id'] as const)('the form with the inline error on the destination field, %s', async (locale) => {
    const { container } = renderLinkBlocks(locale);
    await userEvent.setup().click(screen.getAllByRole('button', { name: /^(Add block|Tambah blokir)$/ })[0]);
    expect(await screen.findAllByText(/./, { selector: 'p[id$="-error"]' })).toHaveLength(1);
    expect(container.querySelectorAll('[aria-invalid="true"]')).toHaveLength(1);
    await expectClean(container);
  });

  it.each(['en', 'id'] as const)('the form with the inline error on the reason field, %s', async (locale) => {
    const { container } = renderLinkBlocks(locale);
    const user = userEvent.setup();
    await user.type(container.querySelector('input[id$="-value"]') as HTMLInputElement, 'bad.example');
    await user.click(screen.getAllByRole('button', { name: /^(Add block|Tambah blokir)$/ })[0]);
    expect(await screen.findAllByText(/./, { selector: 'p[id$="-reason-error"]' })).toHaveLength(1);
    expect(container.querySelector('input[id$="-reason"]')).toHaveAttribute('aria-invalid', 'true');
    expect(container.querySelector('input[id$="-value"]')).not.toHaveAttribute('aria-invalid');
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
