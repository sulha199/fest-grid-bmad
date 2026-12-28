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
import { graphqlClient } from '@/lib/graphql-client';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, afterEach } from 'vitest';
import { describeViolations, wcagViolations } from './axe-helper';
import { ConsentScreenHarness, SettingsConfirmHarness, driveAccept } from './consent-screen-support';

describe('WCAG automated ratchet: consent screen and Settings confirmation (Story 17.1a)', () => {
  afterEach(() => {
    cleanup();
    vi.mocked(graphqlClient.request).mockReset();
  });

  it.each([
    ['with the optional group', { optionalGroup: true }],
    ['without the optional group', { optionalGroup: false }],
    ['already consented (no optional group)', { personalizationConsented: true }],
    ['in Indonesian', { locale: 'id' as const }],
  ])('the screen %s: zero axe violations; required box, links, buttons named', async (_name, props) => {
    render(<ConsentScreenHarness {...props} />);
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveAccessibleName();
    expect(dialog).toHaveAccessibleDescription();
    const violations = await wcagViolations(document.body);
    expect(violations, '\n' + describeViolations(violations)).toEqual([]);
  });

  it('the screen with both checkboxes ticked: zero axe violations', async () => {
    const user = userEvent.setup();
    render(<ConsentScreenHarness />);
    await user.click(await screen.findByRole('checkbox', { name: /I accept the Terms of Service/ }));
    await user.click(await screen.findByRole('checkbox', { name: /I am 18 or older/ }));
    const violations = await wcagViolations(document.body);
    expect(violations, '\n' + describeViolations(violations)).toEqual([]);
  });

  it.each([
    ['the inline error alert after a failed save', 'error' as const, 'Could not save. Try again.'],
    ['the version notice after LEGAL_VERSION_MISMATCH', 'version-mismatch' as const, 'The terms were updated. Please read and accept them again.'],
  ])('%s: an alert is present and there are zero axe violations', async (_name, outcome, text) => {
    const user = userEvent.setup();
    render(<ConsentScreenHarness />);
    await driveAccept(user, outcome, { tickOptional: true });
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
    const violations = await wcagViolations(document.body);
    expect(violations, '\n' + describeViolations(violations)).toEqual([]);
  });

  it('the "Saving..." state (blocking loader over the screen): zero axe violations', async () => {
    const user = userEvent.setup();
    render(<ConsentScreenHarness />);
    await driveAccept(user, 'saving');
    expect(await screen.findByText('Saving...')).toBeInTheDocument();
    const violations = await wcagViolations(document.body);
    expect(violations, '\n' + describeViolations(violations)).toEqual([]);
  });

  it('the invisible group held while the settings answer is pending is out of the accessibility tree and axe is clean', async () => {
    vi.mocked(graphqlClient.request).mockReturnValue(new Promise(() => undefined) as never);
    render(<ConsentScreenHarness settingsPending />);
    await screen.findByRole('dialog');
    expect(screen.queryByRole('group')).toBeNull();
    expect(screen.queryByRole('checkbox', { name: /I am 18 or older/ })).toBeNull();
    const violations = await wcagViolations(document.body);
    expect(violations, '\n' + describeViolations(violations)).toEqual([]);
  });

  it('the Settings confirmation (the 18+ box in the shared confirm dialog): zero axe violations', async () => {
    const user = userEvent.setup();
    render(<SettingsConfirmHarness />);
    await user.click(screen.getByRole('switch', { name: 'Personalize the Discover order' }));
    await screen.findByRole('alertdialog', { name: 'Turn on personalization?' });
    const violations = await wcagViolations(document.body);
    expect(violations, '\n' + describeViolations(violations)).toEqual([]);
  });
});
