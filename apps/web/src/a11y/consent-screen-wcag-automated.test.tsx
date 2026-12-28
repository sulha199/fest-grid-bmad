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
import { describeViolations, wcagViolations } from './axe-helper';
import { ConsentScreenHarness, SettingsConfirmHarness } from './consent-screen-support';

describe('WCAG automated ratchet: consent screen and Settings confirmation (Story 17.1a)', () => {
  afterEach(cleanup);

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

  it('the screen with the checkboxes ticked and the alert shown: zero axe violations', async () => {
    const user = userEvent.setup();
    render(<ConsentScreenHarness />);
    await user.click(await screen.findByRole('checkbox', { name: /I accept the Terms of Service/ }));
    await user.click(await screen.findByRole('checkbox', { name: /I am 18 or older/ }));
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
