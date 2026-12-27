import '@testing-library/jest-dom/vitest';
import React from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, renderHook, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { capturePostHogEvent } from '@festgrid/analytics';
import en from '../../../locales/en.json';
import { ComingSoon, type ComingSoonProps } from './ComingSoon';
import { useFeatureInterest } from './use-feature-interest';

vi.mock('@festgrid/analytics', () => ({ capturePostHogEvent: vi.fn() }));
const mockSession = vi.hoisted(() => ({ value: { user: { id: 'u1' } } as unknown }));
const mockRequestLogin = vi.hoisted(() => vi.fn());
vi.mock('@/components/providers/auth-session-provider', () => ({ useAuthSession: () => ({ session: mockSession.value, isLoading: false }) }));
vi.mock('@/components/providers/login-prompt-provider', () => ({ useLoginPrompt: () => ({ requestLogin: mockRequestLogin }) }));

const capture = vi.mocked(capturePostHogEvent);
const state = { stored: [] as string[], change: 'CREATED', fail: false, listFail: false, calls: [] as string[], delay: 0, listDelay: 0, getsDone: 0, setsDone: 0, setsAnswered: 0 };

const server = setupServer(
  http.post('*/api/graphql', async ({ request }) => {
    const body = (await request.json()) as { query: string; variables?: { featureId: string; interested: boolean } };
    if (body.query.includes('mutation setFeatureInterest')) {
      state.calls.push('set');
      if (state.delay) await new Promise((r) => setTimeout(r, state.delay));
      if (state.fail) {
        state.setsDone++;
        return HttpResponse.json({ errors: [{ message: 'nope' }], data: null });
      }
      const v = body.variables!;
      state.setsAnswered++;
      return HttpResponse.json({ data: { setFeatureInterest: { featureId: v.featureId, interested: v.interested, change: state.change } } });
    }
    state.calls.push('get');
    const stored = [...state.stored];
    if (state.listDelay) await new Promise((r) => setTimeout(r, state.listDelay));
    state.getsDone++;
    if (state.listFail) return HttpResponse.json({ errors: [{ message: 'nope' }], data: null });
    return HttpResponse.json({ data: { myFeatureInterests: stored } });
  }),
);
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterAll(() => server.close());

const base: ComingSoonProps = { featureId: 'scout_extra_filter', surface: 'scout_add_filter', open: true, onOpenChange: vi.fn(), title: 'T', description: 'D', showProBadge: true };

function renderWrapper(props: Partial<ComingSoonProps> = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const tree = (p: Partial<ComingSoonProps>) => (
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="en" messages={en as never}>
        <ComingSoon {...base} {...p} />
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
  const view = render(tree(props));
  return { client, rerender: (p: Partial<ComingSoonProps>) => view.rerender(tree({ ...props, ...p })) };
}

const events = () => capture.mock.calls.map(([name]) => name);

describe('ComingSoon wrapper (Story 16.5)', () => {
  beforeEach(() => {
    capture.mockClear();
    mockRequestLogin.mockReset();
    mockSession.value = { user: { id: 'u1' } };
    Object.assign(state, { stored: [], change: 'CREATED', fail: false, listFail: false, calls: [], delay: 0, listDelay: 0, getsDone: 0, setsDone: 0, setsAnswered: 0 });
  });
  afterEach(() => {
    cleanup();
    server.resetHandlers();
  });

  it('reads the stored entries, shows loading, then the server state; sends opened once with exactly three properties', async () => {
    state.stored = ['scout_extra_filter'];
    const { rerender } = renderWrapper();
    expect(screen.getByRole('switch')).toBeDisabled();
    await waitFor(() => expect(screen.getByRole('switch')).toBeChecked());
    expect(screen.getByRole('switch')).toBeEnabled();
    rerender({ title: 'Other title' });
    rerender({ description: 'Other' });
    expect(capture.mock.calls).toEqual([['coming_soon_opened', { featureId: 'scout_extra_filter', surface: 'scout_add_filter', interestScore: 1 }]]);
    expect(Object.keys(capture.mock.calls[0][1] as object).sort()).toEqual(['featureId', 'interestScore', 'surface']);
  });

  it('opened is sent again for a second opening', async () => {
    const { rerender } = renderWrapper();
    await waitFor(() => expect(screen.getByRole('switch')).toBeEnabled());
    rerender({ open: false });
    rerender({ open: true });
    expect(events()).toEqual(['coming_soon_opened', 'coming_soon_opened']);
  });

  it('CREATED: the switch follows the answer (no optimistic flip) and subscribed is sent', async () => {
    state.delay = 50;
    renderWrapper();
    await waitFor(() => expect(screen.getByRole('switch')).toBeEnabled());
    await userEvent.click(screen.getByRole('switch'));
    // saving: disabled, still the server value
    expect(screen.getByRole('switch')).toBeDisabled();
    expect(screen.getByRole('switch')).not.toBeChecked();
    await waitFor(() => expect(screen.getByRole('switch')).toBeChecked());
    expect(capture).toHaveBeenLastCalledWith('coming_soon_subscribed', { featureId: 'scout_extra_filter', surface: 'scout_add_filter', interestScore: 5 });
  });

  it('REMOVED sends unsubscribed with -5', async () => {
    state.stored = ['scout_extra_filter'];
    state.change = 'REMOVED';
    renderWrapper();
    await waitFor(() => expect(screen.getByRole('switch')).toBeChecked());
    await userEvent.click(screen.getByRole('switch'));
    await waitFor(() => expect(screen.getByRole('switch')).not.toBeChecked());
    expect(capture).toHaveBeenLastCalledWith('coming_soon_unsubscribed', { featureId: 'scout_extra_filter', surface: 'scout_add_filter', interestScore: -5 });
  });

  it('UNCHANGED sends nothing besides opened', async () => {
    state.change = 'UNCHANGED';
    renderWrapper();
    await waitFor(() => expect(screen.getByRole('switch')).toBeEnabled());
    await userEvent.click(screen.getByRole('switch'));
    await waitFor(() => expect(state.calls).toContain('set'));
    await waitFor(() => expect(screen.getByRole('switch')).toBeEnabled());
    expect(events()).toEqual(['coming_soon_opened']);
  });

  it('a failed save keeps the server value, shows the error and sends nothing', async () => {
    state.fail = true;
    renderWrapper();
    await waitFor(() => expect(screen.getByRole('switch')).toBeEnabled());
    await userEvent.click(screen.getByRole('switch'));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Could not save. Try again.'));
    expect(screen.getByRole('switch')).not.toBeChecked();
    expect(events()).toEqual(['coming_soon_opened']);
  });

  it('a repeated tap while saving sends one request', async () => {
    state.delay = 80;
    renderWrapper();
    await waitFor(() => expect(screen.getByRole('switch')).toBeEnabled());
    await userEvent.click(screen.getByRole('switch'));
    await userEvent.click(screen.getByRole('switch'));
    await waitFor(() => expect(screen.getByRole('switch')).toBeChecked());
    expect(state.calls.filter((c) => c === 'set')).toHaveLength(1);
    expect(events().filter((n) => n === 'coming_soon_subscribed')).toHaveLength(1);
  });

  it('a save still in flight when the dialog closes finishes, updates the cache and shows no error', async () => {
    state.delay = 80;
    state.fail = false;
    const { client, rerender } = renderWrapper();
    await waitFor(() => expect(screen.getByRole('switch')).toBeEnabled());
    await userEvent.click(screen.getByRole('switch'));
    rerender({ open: false });
    await waitFor(() => expect(client.getQueryData(['feature-interests'])).toEqual({ myFeatureInterests: ['scout_extra_filter'] }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(capture).toHaveBeenLastCalledWith('coming_soon_subscribed', expect.anything());
  });

  it('a save that fails after the dialog closed shows no error at the next opening', async () => {
    state.delay = 60;
    state.fail = true;
    const { client, rerender } = renderWrapper();
    await waitFor(() => expect(screen.getByRole('switch')).toBeEnabled());
    await userEvent.click(screen.getByRole('switch'));
    rerender({ open: false });
    await waitFor(() => expect(state.setsDone).toBe(1));
    await waitFor(() => expect(client.isMutating()).toBe(0));
    rerender({ open: true });
    await waitFor(() => expect(screen.getByRole('switch')).toBeEnabled());
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('with `interest` it shows that source and makes no network call', async () => {
    const set = vi.fn().mockResolvedValue('REMOVED');
    renderWrapper({ interest: { interested: true, status: 'ready', set } });
    expect(screen.getByRole('switch')).toBeChecked();
    await userEvent.click(screen.getByRole('switch'));
    expect(set).toHaveBeenCalledWith(false);
    await waitFor(() => expect(events()).toContain('coming_soon_unsubscribed'));
    expect(state.calls).toEqual([]);
  });

  it('closed: nothing is rendered or fetched', () => {
    renderWrapper({ open: false });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(state.calls).toEqual([]);
    expect(capture).not.toHaveBeenCalled();
  });

  it('signed out: the sign-in popup opens, nothing is fetched or sent; a refusal closes the popup', async () => {
    mockSession.value = null;
    mockRequestLogin.mockResolvedValue(false);
    const onOpenChange = vi.fn();
    renderWrapper({ onOpenChange });
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(mockRequestLogin).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(state.calls).toEqual([]);
    expect(capture).not.toHaveBeenCalled();
  });

  it('a failed read disables the switch, shows the load text (not the save text) and writes nothing into the cache', async () => {
    state.listFail = true;
    const { client } = renderWrapper();
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Could not load your choice. Close this and open it again.'));
    expect(screen.queryByText('Could not save. Try again.')).not.toBeInTheDocument();
    expect(screen.getByRole('switch')).toBeDisabled();
    await userEvent.click(screen.getByRole('switch'));
    expect(state.calls).not.toContain('set');
    expect(client.getQueryData(['feature-interests'])).toBeUndefined();
  });

  it('an answer never writes a partial list into an empty cache', async () => {
    state.listFail = true;
    const { client } = renderWrapper({ open: false });
    // the answer arrives while the list was never read: the cache stays empty
    const { result } = renderHook(() => useFeatureInterest('scout_extra_filter', false), {
      wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
    });
    await result.current.set(true);
    expect(client.getQueryData(['feature-interests'])).toBeUndefined();
  });

  it('a refetch that started before the answer cannot overwrite it', async () => {
    const { client } = renderWrapper();
    await waitFor(() => expect(screen.getByRole('switch')).toBeEnabled());
    state.listDelay = 120;
    void client.refetchQueries({ queryKey: ['feature-interests'] });
    await waitFor(() => expect(state.calls.filter((c) => c === 'get')).toHaveLength(2));
    state.listDelay = 0;
    await userEvent.click(screen.getByRole('switch'));
    await waitFor(() => expect(screen.getByRole('switch')).toBeChecked());
    await waitFor(() => expect(state.getsDone).toBe(2));
    await waitFor(() => expect(client.isFetching()).toBe(0));
    expect(client.getQueryData(['feature-interests'])).toEqual({ myFeatureInterests: ['scout_extra_filter'] });
    expect(screen.getByRole('switch')).toBeChecked();
  });

  it('a save that resolves after the session ended writes nothing into the cache and sends no event', async () => {
    state.delay = 80;
    const { client, rerender } = renderWrapper();
    await waitFor(() => expect(screen.getByRole('switch')).toBeEnabled());
    await userEvent.click(screen.getByRole('switch'));
    mockSession.value = null;
    rerender({});
    await waitFor(() => expect(state.calls).toContain('set'));
    await waitFor(() => expect(state.setsAnswered).toBe(1));
    await waitFor(() => expect(client.isMutating()).toBe(0));
    await act(async () => {});
    // the list read before the tap is still there, without the feature the old user's answer would have added
    expect(client.getQueryData(['feature-interests'])).toEqual({ myFeatureInterests: [] });
    expect(events()).toEqual(['coming_soon_opened']);
  });

  it('a session that ends while the popup is open closes it and raises no sign-in popup', async () => {
    const onOpenChange = vi.fn();
    const { rerender } = renderWrapper({ onOpenChange });
    await waitFor(() => expect(screen.getByRole('switch')).toBeEnabled());
    mockSession.value = null;
    rerender({});
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(mockRequestLogin).not.toHaveBeenCalled();
  });

  it('signed out, a sign-in that succeeds shows the popup and sends opened once', async () => {
    mockSession.value = null;
    mockRequestLogin.mockResolvedValue(true);
    const { rerender } = renderWrapper();
    await waitFor(() => expect(mockRequestLogin).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    mockSession.value = { user: { id: 'u1' } };
    rerender({});
    await screen.findByRole('dialog');
    await waitFor(() => expect(screen.getByRole('switch')).toBeEnabled());
    expect(events()).toEqual(['coming_soon_opened']);
    expect(mockRequestLogin).toHaveBeenCalledTimes(1);
  });

  it('focus goes back to the element that had it when the popup was asked for, before the sign-in', async () => {
    mockSession.value = null;
    mockRequestLogin.mockResolvedValue(true);
    const outer = document.createElement('button');
    document.body.appendChild(outer);
    outer.focus();
    const { rerender } = renderWrapper();
    await waitFor(() => expect(mockRequestLogin).toHaveBeenCalled());
    // the sign-in popup took focus somewhere else
    const login = document.createElement('button');
    document.body.appendChild(login);
    login.focus();
    mockSession.value = { user: { id: 'u1' } };
    rerender({});
    await screen.findByRole('dialog');
    login.remove();
    rerender({ open: false });
    await waitFor(() => expect(outer).toHaveFocus());
    outer.remove();
  });

  it('with `interest` a second tap while the first save is pending is ignored (the in-flight guard)', async () => {
    let finish: (v: 'CREATED') => void = () => {};
    const set = vi.fn().mockReturnValue(new Promise<'CREATED'>((r) => { finish = r; }));
    renderWrapper({ interest: { interested: false, status: 'ready', set } });
    await userEvent.click(screen.getByRole('switch'));
    await userEvent.click(screen.getByRole('switch'));
    expect(set).toHaveBeenCalledTimes(1);
    finish('CREATED');
    await waitFor(() => expect(events()).toContain('coming_soon_subscribed'));
    await userEvent.click(screen.getByRole('switch'));
    expect(set).toHaveBeenCalledTimes(2);
  });
});
