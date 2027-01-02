/// <reference types="@testing-library/jest-dom" />
import React from "react";
import { vi } from "vitest";

vi.mock("@/i18n/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  Link: ({ children, href, ...rest }: any) => <a href={href} {...rest}>{children}</a>,
}));
vi.mock("@/lib/supabase/client", () => ({ getSupabaseBrowserClient: () => ({ auth: { signOut: vi.fn() } }) }));
vi.mock("@/lib/graphql-client", () => ({ graphqlClient: { request: vi.fn() } }));
class MockResizeObserver { observe() {} unobserve() {} disconnect() {} }
global.ResizeObserver = MockResizeObserver;

import { render, screen, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, afterEach } from 'vitest';
import { virtual } from '@guidepup/virtual-screen-reader';
import { graphqlClient } from '@/lib/graphql-client';
import { ConsentScreenHarness, SettingsConfirmHarness, driveAccept } from './consent-screen-support';

async function spoken(container: HTMLElement, maxSteps = 200): Promise<string[]> {
  await virtual.start({ container });
  let wrapAt = -1;
  let all: string[] = [];
  for (let i = 0; i < maxSteps && wrapAt === -1; i++) {
    await virtual.next();
    all = (await virtual.spokenPhraseLog()) as string[];
    wrapAt = all.indexOf(all[0], 1);
  }
  await virtual.stop();
  if (wrapAt === -1) throw new Error('the virtual cursor did not reach the end in ' + maxSteps + ' steps');
  return all.slice(0, wrapAt);
}
/** The virtual reader says the role (`alert`) and then the text as the next phrase. */
const speaksAlert = (log: string[], text: string) => log.some((phrase, i) => phrase === 'alert' && log[i + 1] === text);
const has = (log: string[], text: string) => log.some((phrase) => phrase.includes(text));

describe('screen reader: consent screen and Settings confirmation (Story 17.1a)', () => {
  afterEach(() => {
    cleanup();
    vi.mocked(graphqlClient.request).mockReset();
  });

  it('speaks the dialog name, heading, the required box, both links with the new-tab cue, the order question with its two options and help, and the buttons with Continue disabled', async () => {
    render(<ConsentScreenHarness />);
    await screen.findByRole('dialog');
    await screen.findByRole('radiogroup', { name: 'How should Discover be ordered?' });
    const log = await spoken(document.body);
    expect(has(log, 'Before you continue')).toBe(true);
    expect(has(log, 'Please accept our terms to use FestDaily.')).toBe(true);
    expect(log.some((p) => p.includes('checkbox') && p.includes('I accept the Terms of Service'))).toBe(true);
    expect(log.some((p) => p.includes('link') && p.includes('Terms of Service') && p.includes('(opens in a new tab)'))).toBe(true);
    expect(log.some((p) => p.includes('link') && p.includes('Privacy Policy') && p.includes('(opens in a new tab)'))).toBe(true);
    expect(log.some((p) => p.includes('radiogroup') && p.includes('How should Discover be ordered?'))).toBe(true);
    expect(log.some((p) => p.includes('radio') && p.includes('By my interests') && p.includes('I am 18 or older'))).toBe(true);
    expect(log.some((p) => p.includes('radio') && p.includes('General order'))).toBe(true);
    expect(has(log, 'You can change this later in Settings.')).toBe(true);
    expect(log.some((p) => p.includes('button') && p.includes('Continue') && /disabled|dimmed|unavailable/i.test(p))).toBe(true);
    expect(log.some((p) => p.includes('button') && p.includes('Sign out'))).toBe(true);
    expect(log.some((p) => /graphics-document/.test(p))).toBe(false);
  });

  it('speaks the error alert, the version notice and the "Saving..." status', async () => {
    const user = userEvent.setup();
    render(<ConsentScreenHarness />);
    await driveAccept(user, 'error', { personal: true });
    await screen.findByRole('alert');
    let log = await spoken(document.body);
    expect(speaksAlert(log, 'Could not save. Try again.')).toBe(true);
    cleanup();

    render(<ConsentScreenHarness />);
    await driveAccept(user, 'version-mismatch');
    await screen.findByRole('alert');
    log = await spoken(document.body);
    expect(speaksAlert(log, 'The terms were updated. Please read and accept them again.')).toBe(true);
    cleanup();

    render(<ConsentScreenHarness />);
    await driveAccept(user, 'saving');
    await screen.findByText('Saving...');
    log = await spoken(document.body);
    expect(log.some((p) => p.includes('Saving...'))).toBe(true);
  });

  it('the Settings confirmation speaks its title, body, the 18+ checkbox and a disabled Turn on', async () => {
    const user = userEvent.setup();
    render(<SettingsConfirmHarness />);
    await user.click(screen.getByRole('switch', { name: 'Personalize the Discover order' }));
    await screen.findByRole('alertdialog', { name: 'Turn on personalization?' });
    const log = await spoken(document.body);
    expect(has(log, 'Turn on personalization?')).toBe(true);
    expect(has(log, 'You can turn it off at any time.')).toBe(true);
    expect(log.some((p) => p.includes('checkbox') && p.includes('I am 18 or older'))).toBe(true);
    expect(log.some((p) => p.includes('button') && p.includes('Turn on') && /disabled|dimmed|unavailable/i.test(p))).toBe(true);
  });
});
