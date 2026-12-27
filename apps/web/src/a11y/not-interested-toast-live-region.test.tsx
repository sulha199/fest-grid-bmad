/// <reference types="@testing-library/jest-dom" />
/**
 * Story 15.8 AC 18 (review round 2): the Undo toast of "Not interested" is announced. The app's real toaster (`SoftDeleteToaster`, sonner) draws
 * its toasts inside a polite live region; this checks that the toast made with the options of `useNotInterested` ends up in it with its action
 * reachable as a button. jsdom has no real screen reader: the announcement itself is a manual check (NVDA, VoiceOver) that stays open.
 */
import React from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { toast } from 'sonner';
import { SoftDeleteToaster } from '@festgrid/ui';
import { NOT_INTERESTED_TOAST_MS } from '@/features/discovery/use-not-interested';

afterEach(() => {
  act(() => { toast.dismiss(); });
  cleanup();
});

describe('Undo toast of Not interested: live region', () => {
  it('is drawn inside a polite live region, with a keyboard-reachable Undo button', async () => {
    render(<SoftDeleteToaster />);
    act(() => {
      toast('Hidden from Discovery', { duration: NOT_INTERESTED_TOAST_MS, action: { label: 'Undo', onClick: () => undefined } });
    });
    const message = await screen.findByText('Hidden from Discovery');
    const region = message.closest('[aria-live]');
    expect(region).not.toBeNull();
    expect(region).toHaveAttribute('aria-live', 'polite');
    const undo = await screen.findByRole('button', { name: 'Undo' });
    expect(undo).toBeEnabled();
  });
});
