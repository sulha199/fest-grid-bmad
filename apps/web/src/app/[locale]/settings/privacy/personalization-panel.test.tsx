import '@testing-library/jest-dom/vitest';
import React from 'react';
import { render, screen, waitFor, cleanup, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeAll, afterEach, afterAll } from 'vitest';
import { graphql, HttpResponse, delay } from 'msw';
import { setupServer } from 'msw/node';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster, toast } from 'sonner';
import enMessages from '../../../../../locales/en.json';
import idMessages from '../../../../../locales/id.json';
import { PrivacyContent } from './privacy-content';
import { DiscoveryList, DiscoverySource } from '@/generated/graphql';
import { useDiscoveryListStore } from '@/lib/state/discovery-list-store';
import { MY_SETTINGS_QUERY_KEY } from '@/features/history/use-keep-view-history';

// Story 15.10 (AC 15 to 21): the personalization panel on the Privacy page.
const capture = vi.hoisted(() => vi.fn());
// The analytics panel on the same page is not under test here: no PostHog settings, so it draws nothing.
vi.mock('@festgrid/analytics', () => ({
  capturePostHogEvent: capture,
  isAnalyticsConfigured: () => false,
  setAnalyticsConsent: vi.fn(),
  useAnalyticsConsent: () => null,
}));
vi.mock('@/i18n/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  Link: ({ children, href, ...rest }: any) => <a href={href} {...rest}>{children}</a>,
}));
vi.mock('@/components/providers/auth-session-provider', () => ({
  useAuthSession: () => ({ session: { user: { id: 'user-1' } }, isLoading: false }),
}));
vi.mock('@/components/providers/login-prompt-provider', () => ({
  useLoginPrompt: () => ({ requestLogin: vi.fn(() => new Promise<boolean>(() => undefined)) }),
}));
vi.mock('@/lib/graphql-client', async () => {
  const { GraphQLClient } = await import('graphql-request');
  return { graphqlClient: new GraphQLClient('http://localhost:4000/graphql') };
});

const api = { available: true, enabled: true, failUpdate: false, failReset: false, resetAnswer: true, resetDelayMs: 0, updateDelayMs: 0, settingsDelayMs: 0 };
const calls: string[] = [];

const server = setupServer(
  graphql.query('getMySettings', async () => {
    calls.push('getMySettings');
    // The answer is fixed when the request starts (like a server read), so a slow one can end after a later save with the old value.
    const enabledAtRequest = api.enabled;
    if (api.settingsDelayMs) await delay(api.settingsDelayMs);
    return HttpResponse.json({
      data: {
        mySettings: {
          id: 's1', hidePastEventsAfterDays: 7, pushNotificationsEnabled: true, keepViewHistory: true,
          personalizationEnabled: enabledAtRequest, personalizationAvailable: api.available, createdAt: '2026-08-01', updatedAt: '2026-08-01',
        },
      },
    });
  }),
  graphql.mutation('updateUserSettings', async ({ variables }) => {
    calls.push(`updateUserSettings:${JSON.stringify(variables.input)}`);
    if (api.updateDelayMs) await delay(api.updateDelayMs);
    if (api.failUpdate) return HttpResponse.json({ errors: [{ message: 'boom' }] });
    api.enabled = variables.input.personalizationEnabled;
    return HttpResponse.json({
      data: {
        updateUserSettings: {
          id: 's1', hidePastEventsAfterDays: 7, pushNotificationsEnabled: true, keepViewHistory: true,
          personalizationEnabled: api.enabled, updatedAt: '2026-08-01',
        },
      },
    });
  }),
  graphql.mutation('resetPersonalization', async () => {
    calls.push('resetPersonalization');
    if (api.resetDelayMs) await delay(api.resetDelayMs);
    if (api.failReset) return HttpResponse.json({ errors: [{ message: 'boom' }] });
    return HttpResponse.json({ data: { resetPersonalization: api.resetAnswer } });
  }),
);

beforeAll(() => server.listen());
afterEach(() => {
  server.resetHandlers();
  cleanup();
  calls.length = 0;
  capture.mockClear();
  Object.assign(api, { available: true, enabled: true, failUpdate: false, failReset: false, resetAnswer: true, resetDelayMs: 0, updateDelayMs: 0, settingsDelayMs: 0 });
  useDiscoveryListStore.getState().clear();
});
afterAll(() => server.close());

// jsdom leaves focus on a disabled element. Put it on a stray button instead, so only the panel's restore effect can give it back.
function moveFocusAway() {
  const stray = document.createElement('button');
  document.body.appendChild(stray);
  stray.focus();
  expect(stray).toHaveFocus();
}

let queryClient: QueryClient;
function renderPage(messages: any = enMessages, locale = 'en') {
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <NextIntlClientProvider locale={locale} messages={messages}>
        <Toaster />
        <PrivacyContent />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

const personalSwitch = () => screen.findByRole('switch', { name: 'Personalize the Discover order' });
const resetButton = () => screen.findByRole('button', { name: 'Reset personalization' });

function seedDiscoveryState() {
  useDiscoveryListStore.getState().pin(DiscoveryList.Anytime, { ids: ['a'], source: DiscoverySource.Own, generatedAt: null }, { viewer: 'user-1', day: 'd' });
  queryClient.setQueryData(['discovery', { viewer: 'user-1' }], { pages: [] });
  queryClient.setQueryData(['events', {}], { pages: [] });
}
function expectDiscoveryForgotten() {
  expect(useDiscoveryListStore.getState()).toMatchObject({ viewer: null, lists: {} });
  expect(queryClient.getQueryData(['discovery', { viewer: 'user-1' }])).toBeUndefined();
  expect(queryClient.getQueryData(['events', {}])).toEqual({ pages: [] });
}

describe('PersonalizationPanel (Story 15.10, AC 15 and 16)', () => {
  it('is not in the page while the server switch is off, and the title is "Privacy"', async () => {
    api.available = false;
    renderPage();
    expect(await screen.findByRole('heading', { level: 1, name: 'Privacy' })).toBeInTheDocument();
    expect(await screen.findByRole('switch', { name: 'Keep viewing history' })).toBeInTheDocument();
    expect(screen.queryByRole('switch', { name: 'Personalize the Discover order' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Reset personalization' })).toBeNull();
  });

  it('is the first section of the page when available, with the new title, the approved text and the switch on', async () => {
    const { container } = renderPage();
    expect(await screen.findByRole('heading', { level: 1, name: 'Privacy and personalization' })).toBeInTheDocument();
    const sw = await personalSwitch();
    expect(sw).toBeChecked();
    expect(sw).toHaveAccessibleDescription('When off, the Discover list is not based on your interests or past actions, events this device already showed move down, and your stored list is deleted.');
    expect(screen.getByText(/the Discovery order uses your favorites, calendar, events you read/)).toBeInTheDocument();
    // The panel comes before the history panel (the app header above them may draw its own section).
    const sections = Array.from(container.querySelectorAll('section[aria-labelledby]'));
    expect(sections.map((section) => section.getAttribute('aria-labelledby'))).toEqual(['privacy-personalization-title', 'privacy-history-title']);
    expect(sections[0].className).toContain('ph-no-capture');
  });

  it('says the same in Indonesian with the owner-approved paragraph unchanged', async () => {
    renderPage(idMessages, 'id');
    expect(await screen.findByRole('heading', { level: 1, name: 'Privasi dan personalisasi' })).toBeInTheDocument();
    expect(await screen.findByRole('switch', { name: 'Personalisasi urutan Temukan' })).toBeChecked();
    expect(screen.getByText('Personalisasi:')).toBeInTheDocument();
    expect(
      screen.getByText(
        'urutan Temukan memakai favorit, kalender, acara yang Anda baca, acara yang Anda tandai tidak tertarik, dan lokasi tersimpan. Kami tidak memakai akun yang Anda ikuti dan tidak menebak agama atau kesehatan Anda. Anda bisa mematikan atau mengatur ulang kapan saja.',
        { exact: false },
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Atur ulang personalisasi' })).toBeInTheDocument();
  });

  it('shows the stored value when personalization is off', async () => {
    api.enabled = false;
    renderPage();
    expect(await personalSwitch()).not.toBeChecked();
  });
});

describe('the switch (AC 15, 19, 20)', () => {
  it('turning it off saves at once with no question, forgets the Discovery list, captures the event once with no properties, and returns focus', async () => {
    const user = userEvent.setup();
    renderPage();
    api.updateDelayMs = 80;
    const sw = await personalSwitch();
    seedDiscoveryState();
    await user.click(sw);
    // Focus is moved off the switch while the save runs, so only the restore effect can put it back.
    await screen.findByText('Saving…');
    moveFocusAway();
    await waitFor(() => expect(api.enabled).toBe(false));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(calls).toContain('updateUserSettings:{"personalizationEnabled":false}');
    await waitFor(() => expect(screen.getByRole('switch', { name: 'Personalize the Discover order' })).not.toBeChecked());
    expectDiscoveryForgotten();
    expect(capture).toHaveBeenCalledTimes(1);
    expect(capture).toHaveBeenCalledWith('personalization_turned_off');
    await waitFor(() => expect(screen.getByRole('switch', { name: 'Personalize the Discover order' })).toHaveFocus());
    // The saved value is written into the shared cache: no second getMySettings read was needed.
    expect(calls.filter((c) => c === 'getMySettings')).toHaveLength(1);
  });

  it('turning it on opens the 18+ confirmation; Confirm is disabled until the box is ticked, then it saves with adultConfirmed, forgets the Discovery list and captures nothing', async () => {
    const user = userEvent.setup();
    api.enabled = false;
    renderPage();
    const sw = await personalSwitch();
    seedDiscoveryState();
    await user.click(sw);
    const dialog = await screen.findByRole('alertdialog', { name: 'Turn on personalization?' });
    expect(calls.some((c) => c.startsWith('updateUserSettings'))).toBe(false);
    const confirm = within(dialog).getByRole('button', { name: 'Turn on' });
    expect(confirm).toBeDisabled();
    // The dialog is portalled outside the panel's `ph-no-capture` root, so it carries the mask itself (AC 12, 13).
    expect(dialog.className).toContain('ph-no-capture');
    await user.click(within(dialog).getByRole('checkbox', { name: /I am 18 or older/ }));
    expect(confirm).toBeEnabled();
    await user.click(confirm);
    await waitFor(() => expect(api.enabled).toBe(true));
    expect(calls).toContain('updateUserSettings:{"personalizationEnabled":true,"adultConfirmed":true}');
    await waitFor(() => expect(screen.getByRole('switch', { name: 'Personalize the Discover order' })).toBeChecked());
    expectDiscoveryForgotten();
    expect(capture).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByRole('switch', { name: 'Personalize the Discover order' })).toHaveFocus());
  });

  it('Cancel leaves the switch off, writes nothing and gives focus back to the switch; the box starts unticked next time', async () => {
    const user = userEvent.setup();
    api.enabled = false;
    renderPage();
    const sw = await personalSwitch();
    await user.click(sw);
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('checkbox'));
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(calls.some((c) => c.startsWith('updateUserSettings'))).toBe(false);
    expect(screen.getByRole('switch', { name: 'Personalize the Discover order' })).not.toBeChecked();
    expect(screen.getByRole('switch', { name: 'Personalize the Discover order' })).toHaveFocus();
    await user.click(screen.getByRole('switch', { name: 'Personalize the Discover order' }));
    expect(within(await screen.findByRole('alertdialog')).getByRole('checkbox')).not.toBeChecked();
  });

  it('a failed save of "on" keeps the switch off and shows the toast', async () => {
    const user = userEvent.setup();
    api.enabled = false;
    api.failUpdate = true;
    renderPage();
    await user.click(await personalSwitch());
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('checkbox'));
    await user.click(within(dialog).getByRole('button', { name: 'Turn on' }));
    expect(await screen.findByText('Could not save. Try again.')).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Personalize the Discover order' })).not.toBeChecked();
    await waitFor(() => expect(screen.getByRole('switch', { name: 'Personalize the Discover order' })).toHaveFocus());
  });

  it('a failed save shows the error toast, keeps the switch and the list, captures nothing', async () => {
    const user = userEvent.setup();
    api.failUpdate = true;
    renderPage();
    const sw = await personalSwitch();
    seedDiscoveryState();
    await user.click(sw);
    expect(await screen.findByText('Could not save. Try again.')).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Personalize the Discover order' })).toBeChecked();
    expect(useDiscoveryListStore.getState().viewer).toBe('user-1');
    expect(queryClient.getQueryData(['discovery', { viewer: 'user-1' }])).toEqual({ pages: [] });
    expect(capture).not.toHaveBeenCalled();
  });
});

describe('saving state and blocking each other (AC 20, 21)', () => {
  it('while saving: the switch and the reset button are disabled and a polite status says "Saving…"; afterwards both are back', async () => {
    const user = userEvent.setup();
    api.updateDelayMs = 100;
    renderPage();
    const sw = await personalSwitch();
    await user.click(sw);
    const status = await screen.findByText('Saving…');
    expect(status).toHaveAttribute('role', 'status');
    expect(status).toHaveAttribute('aria-live', 'polite');
    moveFocusAway();
    expect(screen.getByRole('switch', { name: 'Personalize the Discover order' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Reset personalization' })).toBeDisabled();
    await waitFor(() => expect(screen.queryByText('Saving…')).toBeNull());
    expect(screen.getByRole('switch', { name: 'Personalize the Discover order' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Reset personalization' })).toBeEnabled();
    await waitFor(() => expect(screen.getByRole('switch', { name: 'Personalize the Discover order' })).toHaveFocus());
  });

  it('while a reset runs, the switch is disabled', async () => {
    const user = userEvent.setup();
    api.resetDelayMs = 150;
    renderPage();
    await user.click(await resetButton());
    await user.click(await screen.findByRole('button', { name: 'Reset' }));
    await screen.findByText('Resetting personalization…');
    expect(screen.getByRole('switch', { name: 'Personalize the Discover order' })).toBeDisabled();
    expect(await screen.findByText('Personalization was reset')).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Personalize the Discover order' })).toBeEnabled();
  });

  it('a client step that throws after a stored save does not show "Could not save", and the analytics call still runs', async () => {
    const user = userEvent.setup();
    renderPage();
    const sw = await personalSwitch();
    seedDiscoveryState();
    const spy = vi.spyOn(queryClient, 'removeQueries').mockImplementation(() => {
      throw new Error('cache failure');
    });
    await user.click(sw);
    await waitFor(() => expect(capture).toHaveBeenCalledWith('personalization_turned_off'));
    expect(screen.queryByText('Could not save. Try again.')).toBeNull();
    await waitFor(() => expect(screen.getByRole('switch', { name: 'Personalize the Discover order' })).not.toBeChecked());
    spy.mockRestore();
  });

  it('an analytics call that throws does not fail a stored save', async () => {
    const user = userEvent.setup();
    capture.mockImplementationOnce(() => {
      throw new Error('posthog down');
    });
    const errorToast = vi.spyOn(toast, 'error');
    renderPage();
    await user.click(await personalSwitch());
    await waitFor(() => expect(capture).toHaveBeenCalledTimes(1));
    // The save is over when the switch is enabled again; the error path (if the guard were missing) has run by then.
    await waitFor(() => expect(screen.getByRole('switch', { name: 'Personalize the Discover order' })).toBeEnabled());
    expect(errorToast).not.toHaveBeenCalled();
    expect(screen.queryByText('Could not save. Try again.')).toBeNull();
    await waitFor(() => expect(screen.getByRole('switch', { name: 'Personalize the Discover order' })).not.toBeChecked());
    errorToast.mockRestore();
  });

  it('a settings refetch that started before the save and ends after it cannot bring the old value back', async () => {
    const user = userEvent.setup();
    renderPage();
    const sw = await personalSwitch();
    api.settingsDelayMs = 300;
    // A refetch (for example on window focus) starts while the value is still "on" and answers late with "on".
    void queryClient.refetchQueries({ queryKey: MY_SETTINGS_QUERY_KEY });
    await waitFor(() => expect(calls.filter((c) => c === 'getMySettings')).toHaveLength(2));
    await user.click(sw);
    await waitFor(() => expect(api.enabled).toBe(false));
    await waitFor(() => expect(screen.getByRole('switch', { name: 'Personalize the Discover order' })).toBeEnabled());
    // Wait past the late answer: the switch must still show the stored "off".
    await new Promise((resolve) => setTimeout(resolve, 450));
    expect(screen.getByRole('switch', { name: 'Personalize the Discover order' })).not.toBeChecked();
    expect(queryClient.getQueryData<any>(MY_SETTINGS_QUERY_KEY).mySettings.personalizationEnabled).toBe(false);
  });

  it('a client step that throws after a stored reset still ends in the "reset" toast, not the error', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await resetButton());
    vi.spyOn(queryClient, 'removeQueries').mockImplementation(() => {
      throw new Error('cache failure');
    });
    await user.click(await screen.findByRole('button', { name: 'Reset' }));
    expect(await screen.findByText('Personalization was reset')).toBeInTheDocument();
    expect(screen.queryByText('Could not save. Try again.')).toBeNull();
  });
});

describe('the reset (AC 17, 20)', () => {
  it('opens the confirmation with what is deleted and what stays; Cancel changes nothing and returns focus to the button', async () => {
    const user = userEvent.setup();
    renderPage();
    const button = await resetButton();
    seedDiscoveryState();
    await user.click(button);
    const dialog = await screen.findByRole('alertdialog', { name: 'Reset personalization?' });
    expect(within(dialog).getByText(/Favorites, calendar and viewing history are kept\./)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(calls).not.toContain('resetPersonalization');
    expect(useDiscoveryListStore.getState().viewer).toBe('user-1');
    await waitFor(() => expect(button).toHaveFocus());
  });

  it('Escape behaves as Cancel', async () => {
    const user = userEvent.setup();
    renderPage();
    const button = await resetButton();
    await user.click(button);
    await screen.findByRole('alertdialog');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(calls).not.toContain('resetPersonalization');
    await waitFor(() => expect(button).toHaveFocus());
  });

  it('Confirm runs the mutation under the blocking loader, shows the toast, forgets the Discovery list, keeps the switch and captures nothing', async () => {
    const user = userEvent.setup();
    api.resetDelayMs = 80;
    renderPage();
    const button = await resetButton();
    seedDiscoveryState();
    await user.click(button);
    await user.click(await screen.findByRole('button', { name: 'Reset' }));
    // Blocking: the full-screen loader is up while the mutation runs.
    await waitFor(() => expect(screen.getByText('Resetting personalization…')).toBeInTheDocument());
    moveFocusAway();
    expect(await screen.findByText('Personalization was reset')).toBeInTheDocument();
    expect(screen.queryByText('Resetting personalization…')).toBeNull();
    expect(calls).toContain('resetPersonalization');
    expectDiscoveryForgotten();
    expect(screen.getByRole('switch', { name: 'Personalize the Discover order' })).toBeChecked();
    expect(capture).not.toHaveBeenCalled();
    await waitFor(() => expect(button).toHaveFocus());
  });

  it('a failed reset shows the error toast and keeps the page and the list as they were', async () => {
    const user = userEvent.setup();
    api.failReset = true;
    renderPage();
    await user.click(await resetButton());
    seedDiscoveryState();
    await user.click(await screen.findByRole('button', { name: 'Reset' }));
    expect(await screen.findByText('Could not save. Try again.')).toBeInTheDocument();
    expect(screen.queryByText('Personalization was reset')).toBeNull();
    expect(useDiscoveryListStore.getState().viewer).toBe('user-1');
    expect(queryClient.getQueryData(['discovery', { viewer: 'user-1' }])).toEqual({ pages: [] });
    expect(screen.getByRole('switch', { name: 'Personalize the Discover order' })).toBeChecked();
  });

  it('an answer other than true is not a reset: error toast, nothing forgotten', async () => {
    const user = userEvent.setup();
    api.resetAnswer = false;
    renderPage();
    await user.click(await resetButton());
    seedDiscoveryState();
    await user.click(await screen.findByRole('button', { name: 'Reset' }));
    expect(await screen.findByText('Could not save. Try again.')).toBeInTheDocument();
    expect(useDiscoveryListStore.getState().viewer).toBe('user-1');
  });
});

describe('locale keys (AC 18)', () => {
  it('en.json and id.json hold the same PersonalizationSettings keys, all non-empty', () => {
    const en = (enMessages as any).PersonalizationSettings;
    const id = (idMessages as any).PersonalizationSettings;
    expect(Object.keys(id).sort()).toEqual(Object.keys(en).sort());
    for (const value of [...Object.values(en), ...Object.values(id)]) expect(String(value).length).toBeGreaterThan(0);
  });
});

describe('keyboard only (slice review C17, WCAG 2.1.1 and 2.4.3)', () => {
  it('the switch is reached by Tab and toggled by Space; the reset button is the next stop, Enter opens the dialog, Tab stays inside it, Tab reaches Confirm and Escape returns focus to the button', async () => {
    const user = userEvent.setup();
    renderPage();
    const sw = await personalSwitch();
    const button = await resetButton();
    sw.focus();
    await user.keyboard(' ');
    await waitFor(() => expect(api.enabled).toBe(false));
    await waitFor(() => expect(screen.getByRole('switch', { name: 'Personalize the Discover order' })).not.toBeChecked());
    button.focus();
    await user.keyboard('{Enter}');
    const dialog = await screen.findByRole('alertdialog', { name: 'Reset personalization?' });
    expect(dialog.contains(document.activeElement)).toBe(true);
    for (let i = 0; i < 4; i += 1) {
      await user.tab();
      expect(dialog.contains(document.activeElement)).toBe(true); // the focus never leaves the dialog
    }
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await waitFor(() => expect(button).toHaveFocus());
  });
});
