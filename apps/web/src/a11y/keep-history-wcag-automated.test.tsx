/// <reference types="@testing-library/jest-dom" />
import React from 'react';
import { render, screen, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, afterEach } from 'vitest';
import { describeViolations, wcagViolations } from './axe-helper';
import { KeepHistoryHarness } from './keep-history-support';

describe('WCAG automated ratchet: keep-history dialog (Story 15.3)', () => {
  afterEach(cleanup);

  it('the switch and the open three-button dialog: zero axe violations', async () => {
    const user = userEvent.setup();
    render(<KeepHistoryHarness />);
    const closed = await wcagViolations(document.body);
    expect(closed, '\n' + describeViolations(closed)).toEqual([]);
    await user.click(screen.getByRole('switch', { name: 'Keep viewing history' }));
    await screen.findByRole('dialog', { name: 'Also delete the saved history?' });
    const open = await wcagViolations(document.body);
    expect(open, '\n' + describeViolations(open)).toEqual([]);
  });
});

