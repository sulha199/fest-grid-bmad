/// <reference types="@testing-library/jest-dom" />
/**
 * Accessibility of the calendar choices sheet: axe, keyboard (user-event) and the Guidepup virtual screen reader, for the three
 * device variants. jsdom and a simulation: contrast, target size and a real screen reader are not proven here.
 */
import React from 'react';
import { render, screen, cleanup, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, afterEach } from 'vitest';
import { virtual } from '@guidepup/virtual-screen-reader';
import { describeViolations, wcagViolations } from './axe-helper';
import { CalendarSheetHarness, calendarSheetTitle } from './calendar-export-sheet-support';

class MockResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
global.ResizeObserver = MockResizeObserver;

afterEach(cleanup);

const linkNames = () => screen.getAllByRole('link').map((link) => link.getAttribute('aria-label'));

describe('calendar choices sheet (accessibility)', () => {
  it.each(['ios', 'android', 'desktop'] as const)('%s: zero axe violations', async (platform) => {
    render(<CalendarSheetHarness platform={platform} />);
    await screen.findByRole('dialog', { name: calendarSheetTitle });
    const violations = await wcagViolations(document.body);
    expect(violations, describeViolations(violations)).toEqual([]);
  });

  it('names every link with its visible words and its schedule, primary choice first', async () => {
    render(<CalendarSheetHarness platform="android" />);
    await screen.findByRole('dialog', { name: calendarSheetTitle });
    expect(linkNames()).toEqual([
      'Google Calendar: Morning, opens in a new tab',
      'Download file (.ics): Morning',
      'Google Calendar: Evening, opens in a new tab',
      'Download file (.ics): Evening',
      'Download all schedules (.ics)',
    ]);
  });

  it('keyboard: the sheet takes focus, Tab stays inside, Escape closes it and returns focus', async () => {
    const user = userEvent.setup();
    render(<CalendarSheetHarness platform="desktop" initiallyOpen={false} />);
    const opener = screen.getByRole('button', { name: 'Open calendar choices' });
    await user.click(opener);
    const dialog = await screen.findByRole('dialog', { name: calendarSheetTitle });
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
    for (let i = 0; i < 10; i++) {
      await user.tab();
      expect(dialog.contains(document.activeElement)).toBe(true);
    }
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(opener).toHaveFocus());
  });

  it('screen reader: speaks the dialog, its schedules and links, and no icon as a graphic', async () => {
    render(<CalendarSheetHarness platform="ios" />);
    const dialog = await screen.findByRole('dialog', { name: calendarSheetTitle });
    await virtual.start({ container: dialog });
    for (let i = 0; i < 60; i++) await virtual.next();
    const phrases = (await virtual.spokenPhraseLog()).join(' | ');
    await virtual.stop();
    expect(phrases).toContain(calendarSheetTitle);
    expect(phrases).toContain('link, Apple Calendar: Morning');
    expect(phrases).toContain('link, Google Calendar: Evening, opens in a new tab');
    expect(phrases).toContain('link, Add all to Apple Calendar');
    expect(phrases).not.toMatch(/graphics-document|image/);
  });
});
