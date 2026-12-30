/// <reference types="@testing-library/jest-dom" />
/**
 * Automated WCAG 2.2 A/AA ratchet (axe-core, jsdom) for the "Event groups" tab of Moderator Tools (Story 13.1 part B): the list, the detail of a
 * SERIES and of an ACTIVITY group, the inline rename error, the empty state, the skeleton, the load error and the open dissolve dialog, EN and ID.
 * No rule is switched off beyond what `axe-helper` documents. A violation is a finding in the new code, never a loosened rule.
 */
import React from 'react';
import { screen, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { describeViolations, wcagViolations } from './axe-helper';
import { ACTIVITY_DETAIL, FAILURE, renderEventGroups, resetEventGroups } from './event-groups-support';

vi.mock('../app/[locale]/moderator/tools/event-groups-hooks', async () => (await import('./event-groups-mock-state')).eventGroupsHooksMock());
vi.mock('@/features/auth/use-require-moderator', () => ({ useRequireModerator: () => ({ status: 'authorized' }) }));
vi.mock('@festgrid/analytics', () => ({ usePostHog: () => ({ capture: vi.fn() }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
(globalThis as any).ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };

beforeEach(() => resetEventGroups());
afterEach(cleanup);

const expectClean = async (container: Element) => {
  const violations = await wcagViolations(container);
  expect(violations, '\n' + describeViolations(violations)).toEqual([]);
};

describe('Event groups tab: axe (Story 13.1 part B)', () => {
  it.each(['en', 'id'] as const)('the list, %s', async (locale) => {
    const { container } = renderEventGroups(locale);
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    await expectClean(container);
  });

  it.each(['en', 'id'] as const)('the detail of a series with its members and actions, %s', async (locale) => {
    const { container } = renderEventGroups(locale, 'detail');
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    await expectClean(container);
  });

  it('the detail of an ACTIVITY group (main event link, no kind selector)', async () => {
    resetEventGroups({ detail: ACTIVITY_DETAIL });
    const { container } = renderEventGroups('en', 'detail');
    await expectClean(container);
  });

  it.each(['en', 'id'] as const)('the rename field with its inline error, %s', async (locale) => {
    const { container } = renderEventGroups(locale, 'detail');
    const user = userEvent.setup();
    await user.clear(container.querySelector('input') as HTMLInputElement);
    await user.click(container.querySelector('button[type="submit"]') as HTMLButtonElement);
    expect(container.querySelector('input[aria-invalid="true"]')).not.toBeNull();
    await expectClean(container);
  });

  it('the empty state', async () => {
    resetEventGroups({ list: [] });
    const { container } = renderEventGroups('en');
    await expectClean(container);
  });

  it('the skeleton is a labelled busy status', async () => {
    resetEventGroups({ isLoading: true });
    const { container } = renderEventGroups('en');
    expect(screen.getByRole('status', { name: 'Loading groups' })).toHaveAttribute('aria-busy', 'true');
    await expectClean(container);
  });

  it('the load error with Try again', async () => {
    resetEventGroups({ error: FAILURE });
    const { container } = renderEventGroups('en');
    await expectClean(container);
  });

  it('the group-not-found notice', async () => {
    resetEventGroups({ detail: null });
    const { container } = renderEventGroups('en', 'detail');
    await expectClean(container);
  });

  it.each(['en', 'id'] as const)('the open dissolve dialog, %s', async (locale) => {
    renderEventGroups(locale, 'detail');
    await userEvent.setup().click(screen.getByRole('button', { name: /^(Dissolve group|Bubarkan grup)$/ }));
    await expectClean(await screen.findByRole('alertdialog'));
  });
});
